import crypto from 'node:crypto';
import { config } from '../config.js';
import { buscarTodas, db, q, HttpError } from '../db.js';
import { competencia, mesAtual } from '../datas.js';
import { somarMeses } from './fatura.js';
import { mp } from './mercadopago.js';

// WESIA Plus. Pix é pagamento avulso por período (Orders API); cartão é assinatura
// com renovação automática (Assinaturas / preapproval). O Plus nunca é liberado pelo
// que o app manda: só pelo que a API do Mercado Pago confirma (webhook ou consulta).

export const LIMITE_GRATIS = 15; // comandos da WESIA por mês no plano grátis
export const PLANOS = {
  mensal: { valor: 14.9, meses: 1, nome: 'WESIA Plus mensal' },
  anual: { valor: 119.9, meses: 12, nome: 'WESIA Plus anual' },
};
// A renovação no cartão pode atrasar alguns dias (o Mercado Pago tenta de novo).
const TOLERANCIA_CARTAO_MS = 3 * 86_400_000;
const VALIDADE_PIX = 'PT30M';

const STATUS_ORDER = {
  processed: 'aprovado', action_required: 'pendente', created: 'pendente', processing: 'pendente',
  expired: 'expirado', canceled: 'cancelado', cancelled: 'cancelado', refunded: 'estornado',
  charged_back: 'estornado', failed: 'recusado',
};
const STATUS_ASSINATURA = { authorized: 'ativa', pending: 'pendente', paused: 'pausada', cancelled: 'cancelada' };
const STATUS_COBRANCA = {
  approved: 'aprovado', authorized: 'pendente', in_process: 'pendente', pending: 'pendente', rejected: 'recusado',
  cancelled: 'cancelado', refunded: 'estornado', charged_back: 'estornado',
};

// Soma meses a uma data sem pular mês (31/01 + 1 mês = 28 ou 29/02).
export function somarMesesData(data, meses) {
  const d = new Date(data);
  const dia = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + meses);
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimo));
  return d;
}

// Até quando os pagamentos aprovados liberam o Plus: um depois do outro, cada um
// começando quando o anterior termina (ou no dia em que foi pago, se já tinha acabado).
export function encadearPeriodos(aprovados) {
  let ate = null;
  const periodos = aprovados.map((p) => {
    const pagoEm = new Date(p.pago_em);
    ate = somarMesesData(ate && ate > pagoEm ? ate : pagoEm, PLANOS[p.plano].meses);
    return { id: p.id, periodo_ate: ate.toISOString() };
  });
  return { ate: ate?.toISOString() ?? null, periodos };
}

// Situação do plano a partir da linha de `assinaturas` (pura, sem banco).
export function situacaoDoPlano(a, agora = new Date()) {
  const renova = a?.forma === 'cartao' && a?.status === 'ativa';
  const pago = Boolean(a?.pago_ate) && new Date(a.pago_ate).getTime() + (renova ? TOLERANCIA_CARTAO_MS : 0) > agora.getTime();
  const cortesia = Boolean(a?.cortesia) && (!a.cortesia_ate || new Date(a.cortesia_ate) > agora);
  return {
    plus: pago || cortesia,
    motivo: pago ? 'pago' : cortesia ? 'cortesia' : null,
    plano: a?.plano ?? null,
    forma: a?.forma ?? null,
    status: a?.status ?? null,
    renova,
    pago_ate: a?.pago_ate ?? null,
    proxima_cobranca: renova ? a.proxima_cobranca : null,
    cortesia: Boolean(a?.cortesia),
    cortesia_ate: a?.cortesia_ate ?? null,
  };
}

export const assinaturaDe = (usuarioId) => q(db.from('assinaturas').select('*').eq('usuario_id', usuarioId).maybeSingle());
export const planoDoUsuario = async (usuarioId) => situacaoDoPlano(await assinaturaDe(usuarioId));

// --- WESIA no plano grátis ---

const mesDoUso = () => competencia(mesAtual());

export async function usoDaWesia(usuarioId) {
  const linha = await q(db.from('uso_wesia').select('comandos').eq('usuario_id', usuarioId).eq('mes', mesDoUso()).maybeSingle());
  return { usados: linha?.comandos ?? 0, limite: LIMITE_GRATIS, renova: competencia(somarMeses(mesAtual(), 1)) };
}

// Gasta um comando; devolve o total usado, ou null se o limite já tinha acabado.
export async function usarComando(usuarioId) {
  const { data, error } = await db.rpc('usar_comando_wesia', { p_usuario: usuarioId, p_mes: mesDoUso(), p_limite: LIMITE_GRATIS });
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data < 0 ? null : data;
}

// O que o app precisa saber ao abrir: plano e, no grátis, o uso da WESIA.
export async function resumoDoPlano(usuarioId) {
  const plano = await planoDoUsuario(usuarioId);
  return { ...plano, uso: plano.plus ? null : await usoDaWesia(usuarioId) };
}

// --- Pagamentos ---

// Recalcula `pago_ate` a partir de todos os pagamentos aprovados (estorno tira o período).
export async function recalcularPlus(usuarioId) {
  const aprovados = await buscarTodas(() =>
    db.from('pagamentos').select('id, plano, pago_em, periodo_ate').eq('usuario_id', usuarioId).eq('status', 'aprovado').order('pago_em').order('id'),
  );
  const { ate, periodos } = encadearPeriodos(aprovados);
  for (const p of periodos) {
    const antes = aprovados.find((x) => x.id === p.id).periodo_ate;
    if (!antes || new Date(antes).getTime() !== new Date(p.periodo_ate).getTime()) {
      await q(db.from('pagamentos').update({ periodo_ate: p.periodo_ate }).eq('id', p.id));
    }
  }
  await q(db.from('assinaturas').upsert({ usuario_id: usuarioId, pago_ate: ate, atualizado_em: new Date().toISOString() }));
}

// Erro do Mercado Pago ao criar a cobrança: mensagem para a pessoa, detalhe no log.
function erroDePagamento(e, mensagem) {
  if (!e.mp || e.mp.status >= 500) throw e;
  console.warn('[pagamentos]', e.message);
  throw new HttpError(400, mensagem);
}

// Chave de idempotência do Pix: mesma pessoa + mesmo plano + mesmo último
// pagamento = mesma intenção de compra, então repetir a chamada (clique duplo,
// rede que caiu, duas abas) devolve a mesma order no Mercado Pago em vez de
// criar outra cobrança pagável. Depois que um pagamento existe (cancelado,
// expirado ou pago), o id dele muda a chave e uma compra nova é outra intenção.
export function chaveIdempotenciaPix(usuarioId, plano, ultimoPagamentoId = null) {
  return crypto.createHash('sha256').update(`wesfin-pix:${usuarioId}:${plano}:${ultimoPagamentoId ?? 'primeiro'}`).digest('hex');
}

// Pix do plano. Um Pix pendente e ainda válido do mesmo plano é reusado (mesmo
// faltando pouco para expirar: gerar outro deixaria dois códigos pagáveis).
// Pix pendente de outro plano é cancelado antes, pelo mesmo motivo.
export async function criarPix(usuario, plano) {
  const p = PLANOS[plano];
  const agora = new Date().toISOString();
  const abertos = await buscarTodas(() =>
    db.from('pagamentos').select('*')
      .eq('usuario_id', usuario.id).eq('origem', 'order').eq('status', 'pendente')
      .gt('expira_em', agora)
      .order('criado_em', { ascending: false }).order('id'),
  );
  const mesmoPlano = abertos.find((a) => a.plano === plano);
  if (mesmoPlano) return mesmoPlano;
  for (const outro of abertos) await cancelarPix(usuario.id, outro.id);

  const ultimo = await q(
    db.from('pagamentos').select('id')
      .eq('usuario_id', usuario.id).eq('origem', 'order').eq('plano', plano)
      .order('criado_em', { ascending: false }).order('id').limit(1).maybeSingle(),
  );
  const valor = p.valor.toFixed(2);
  const order = await mp('POST', '/v1/orders', {
    type: 'online',
    processing_mode: 'automatic',
    total_amount: valor,
    external_reference: `${usuario.id}_${plano}`, // só letras, números, - e _
    payer: { email: usuario.email },
    transactions: { payments: [{ amount: valor, payment_method: { id: 'pix', type: 'bank_transfer' }, expiration_time: VALIDADE_PIX }] },
  }, { idempotencyKey: chaveIdempotenciaPix(usuario.id, plano, ultimo?.id) })
    .catch((e) => erroDePagamento(e, 'Não foi possível gerar o Pix agora. Tente de novo em instantes.'));
  const cobranca = order.transactions.payments[0];
  try {
    return await q(
      db.from('pagamentos').insert({
        usuario_id: usuario.id,
        mp_id: order.id,
        origem: 'order',
        forma: 'pix',
        plano,
        valor: p.valor,
        status: STATUS_ORDER[order.status] ?? 'pendente',
        status_detalhe: order.status_detail,
        pix_copia_cola: cobranca.payment_method.qr_code,
        pix_qr_base64: cobranca.payment_method.qr_code_base64,
        expira_em: cobranca.date_of_expiration,
      }).select().single(),
    );
  } catch (e) {
    // Corrida entre duas chamadas: a outra já gravou esta mesma order.
    if (e.status !== 409) throw e;
    const existente = await q(db.from('pagamentos').select('*').eq('mp_id', order.id).maybeSingle());
    if (!existente) throw e;
    return existente;
  }
}

// Confere no Mercado Pago a situação de um Pix (order) nosso e atualiza o Plus.
export async function sincronizarOrder(mpId) {
  const pagamento = await q(db.from('pagamentos').select('*').eq('mp_id', mpId).eq('origem', 'order').maybeSingle());
  if (!pagamento) return null; // não é uma cobrança do WESFIN
  const order = await mp('GET', `/v1/orders/${encodeURIComponent(mpId)}`);
  let status = STATUS_ORDER[order.status] ?? 'pendente';
  // Só libera se o valor pago cobre o plano.
  if (status === 'aprovado' && Number(order.total_paid_amount ?? order.total_amount) + 0.001 < Number(pagamento.valor)) status = 'pendente';
  const dados = { status, status_detalhe: order.status_detail, atualizado_em: new Date().toISOString() };
  if (status === 'aprovado' && !pagamento.pago_em) dados.pago_em = order.last_updated_date ?? new Date().toISOString();
  if (status !== 'pendente') dados.pix_qr_base64 = null; // a imagem só serve enquanto espera
  const atualizado = await q(db.from('pagamentos').update(dados).eq('id', pagamento.id).select().single());
  if (status !== pagamento.status) await recalcularPlus(pagamento.usuario_id);
  return atualizado;
}

// A pessoa desistiu de um Pix aberto: cancela o pedido no Mercado Pago (o código para
// de aceitar pagamento) e grava o que a API devolver. Se o Pix já tinha sido pago ou
// expirado, o cancelamento falha e fica valendo a situação real.
export async function cancelarPix(usuarioId, id) {
  const pagamento = await q(db.from('pagamentos').select('mp_id, status').eq('id', id).eq('usuario_id', usuarioId).eq('origem', 'order').maybeSingle());
  if (!pagamento) throw new HttpError(404, 'Pagamento não encontrado');
  if (pagamento.status === 'pendente') {
    await mp('POST', `/v1/orders/${encodeURIComponent(pagamento.mp_id)}/cancel`, null, { idempotencyKey: `wesfin-cancelar-${pagamento.mp_id}` }).catch((e) => {
      if (!e.mp || e.mp.status >= 500) throw e;
      console.warn('[pagamentos]', e.message); // segue para conferir a situação real
    });
  }
  const atual = await sincronizarOrder(pagamento.mp_id);
  if (atual.status === 'pendente') throw new HttpError(409, 'Não foi possível cancelar este Pix agora. Tente de novo em instantes.');
  return atual;
}

// Assinatura no cartão (renovação automática). O token vem do formulário do Mercado
// Pago no site: os dados do cartão nunca passam pelo WESFIN.
export async function assinarCartao(usuario, plano, { token, email }) {
  const atual = await assinaturaDe(usuario.id);
  if (atual?.mp_assinatura_id && ['ativa', 'pendente'].includes(atual.status)) {
    throw new HttpError(409, 'Você já tem uma assinatura no cartão. Cancele a atual antes de trocar de plano.');
  }
  const p = PLANOS[plano];
  const pre = await mp('POST', '/preapproval', {
    reason: p.nome,
    external_reference: usuario.id,
    payer_email: email,
    card_token_id: token,
    status: 'authorized',
    back_url: `${config.siteUrl}/assinatura`,
    auto_recurring: { frequency: p.meses, frequency_type: 'months', transaction_amount: p.valor, currency_id: 'BRL' },
  }, { idempotencyKey: crypto.createHash('sha256').update(`wesfin-cartao:${usuario.id}:${plano}:${token}`).digest('hex') })
    .catch((e) => erroDePagamento(e, 'O cartão não foi aceito. Confira os dados ou tente outro cartão.'));
  await q(
    db.from('assinaturas').upsert({
      usuario_id: usuario.id,
      plano,
      forma: 'cartao',
      mp_assinatura_id: pre.id,
      status: STATUS_ASSINATURA[pre.status] ?? 'pendente',
      proxima_cobranca: pre.next_payment_date ?? null,
      atualizado_em: new Date().toISOString(),
    }),
  );
  // A primeira cobrança é feita pelo Mercado Pago logo em seguida; o Plus sai quando ela for aprovada.
  await sincronizarAssinatura(pre.id).catch((e) => console.warn('[pagamentos]', e.message));
  return planoDoUsuario(usuario.id);
}

// Confere a assinatura e as cobranças dela no Mercado Pago e atualiza o Plus.
export async function sincronizarAssinatura(preId) {
  const pre = await mp('GET', `/preapproval/${encodeURIComponent(preId)}`);
  const usuario = await q(db.from('usuarios').select('id').eq('id', pre.external_reference ?? '').maybeSingle()).catch(() => null);
  if (!usuario) return null; // não é uma assinatura do WESFIN
  const plano = pre.auto_recurring?.frequency === 12 ? 'anual' : 'mensal';

  await q(
    db.from('assinaturas').update({
      status: STATUS_ASSINATURA[pre.status] ?? 'pendente',
      proxima_cobranca: pre.next_payment_date ?? null,
      atualizado_em: new Date().toISOString(),
    }).eq('usuario_id', usuario.id).eq('mp_assinatura_id', pre.id),
  );

  const busca = await mp('GET', `/authorized_payments/search?preapproval_id=${encodeURIComponent(pre.id)}&limit=100`);
  const linhas = (busca.results ?? [])
    .filter((c) => c.payment?.id || ['processed', 'recycling'].includes(c.status))
    .map((c) => {
      const status = STATUS_COBRANCA[c.payment?.status] ?? (c.status === 'recycling' ? 'recusado' : 'pendente');
      return {
        usuario_id: usuario.id,
        mp_id: String(c.id),
        origem: 'assinatura',
        forma: 'cartao',
        plano,
        valor: Number(c.transaction_amount),
        status,
        status_detalhe: c.payment?.status_detail ?? c.status,
        pago_em: status === 'aprovado' ? (c.debit_date ?? c.date_created) : null,
        atualizado_em: new Date().toISOString(),
      };
    });
  if (linhas.length) await q(db.from('pagamentos').upsert(linhas, { onConflict: 'mp_id' }));
  await recalcularPlus(usuario.id);
  return pre;
}

export async function cancelarAssinatura(usuarioId) {
  const a = await assinaturaDe(usuarioId);
  if (!a?.mp_assinatura_id || a.status === 'cancelada') throw new HttpError(400, 'Nenhuma assinatura no cartão para cancelar');
  await mp('PUT', `/preapproval/${encodeURIComponent(a.mp_assinatura_id)}`, { status: 'cancelled' });
  // O que já foi pago continua valendo até o fim do período.
  await q(db.from('assinaturas').update({ status: 'cancelada', proxima_cobranca: null, atualizado_em: new Date().toISOString() }).eq('usuario_id', usuarioId));
  return planoDoUsuario(usuarioId);
}

// Ao abrir a tela da assinatura: confere o que ainda está esperando confirmação
// (Pix aberto e assinatura no cartão sem a primeira cobrança aprovada).
export async function sincronizarPendentes(usuarioId) {
  const [pix, a] = await Promise.all([
    q(
      db.from('pagamentos').select('mp_id').eq('usuario_id', usuarioId).eq('origem', 'order').eq('status', 'pendente')
        .gt('expira_em', new Date(Date.now() - 60 * 60_000).toISOString()).limit(3),
    ),
    assinaturaDe(usuarioId),
  ]);
  const tarefas = pix.map((p) => sincronizarOrder(p.mp_id));
  const esperandoCartao = a?.mp_assinatura_id && a.status !== 'cancelada' && !situacaoDoPlano(a).plus;
  if (esperandoCartao) tarefas.push(sincronizarAssinatura(a.mp_assinatura_id));
  const resultados = await Promise.allSettled(tarefas);
  for (const r of resultados) if (r.status === 'rejected') console.warn('[pagamentos]', r.reason?.message);
}

export const historicoDePagamentos = (usuarioId) =>
  buscarTodas(() =>
    db.from('pagamentos')
      .select('id, origem, forma, plano, valor, status, status_detalhe, expira_em, pago_em, periodo_ate, criado_em')
      .eq('usuario_id', usuarioId)
      .order('criado_em', { ascending: false })
      .order('id'),
  );

// Aviso do webhook: confere o recurso na API (o corpo do aviso não é confiável).
export async function processarNotificacao(tipo, id) {
  if (tipo === 'order') return sincronizarOrder(id);
  if (tipo === 'subscription_preapproval') return sincronizarAssinatura(id);
  if (tipo === 'subscription_authorized_payment') {
    const cobranca = await mp('GET', `/authorized_payments/${encodeURIComponent(id)}`);
    return cobranca.preapproval_id ? sincronizarAssinatura(cobranca.preapproval_id) : null;
  }
  if (tipo === 'payment') {
    const pagamento = await mp('GET', `/v1/payments/${encodeURIComponent(id)}`);
    const pre = pagamento.metadata?.preapproval_id ?? pagamento.point_of_interaction?.transaction_data?.subscription_id;
    return pre ? sincronizarAssinatura(pre) : null;
  }
  return null;
}

// --- /admin ---

export async function darCortesia(usuarioId, ate, admin) {
  await q(
    db.from('assinaturas').upsert({ usuario_id: usuarioId, cortesia: true, cortesia_ate: ate, cortesia_por: admin, atualizado_em: new Date().toISOString() }),
  );
}

export async function tirarCortesia(usuarioId) {
  await q(db.from('assinaturas').update({ cortesia: false, cortesia_ate: null, cortesia_por: null, atualizado_em: new Date().toISOString() }).eq('usuario_id', usuarioId));
}

export async function planosDosUsuarios() {
  const linhas = await buscarTodas(() => db.from('assinaturas').select('*').order('usuario_id'));
  return new Map(linhas.map((a) => [a.usuario_id, situacaoDoPlano(a)]));
}
