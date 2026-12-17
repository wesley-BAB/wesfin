import { buscarTodas, db, q } from '../db.js';
import { competencia, indiceMes, intervaloMesAtual, mesAtual, mesDoIndice, partesLocais, pad } from '../datas.js';
import { resumoCartoes } from './cartoes.js';
import { diasNoMes } from './fatura.js';
import { lembretesDaConta } from './lembretes.js';
import { metasDaConta } from './metas.js';
import { gerarLancamentos } from './recorrencias.js';
import { lerValor, normalizar } from './parser.js';
import { VOCABULARIO_PADRAO } from './robo-padrao.js';
import { carregarConfig } from './wesia-config.js';
import { alertaFaturaRenda, alertasDeHabitos, atualizarHabitos } from './wesia-habitos.js';

// Previsão e alertas da WESIA: contas determinísticas e explicáveis, sem LLM e sem API.
// Cada resultado traz os números usados, para a tela e o chat mostrarem o porquê.
// Como no resumo do mês, compra no cartão conta como gasto no dia da compra (a fatura
// é só o pagamento dessas compras, não um gasto a mais).

const r2 = (n) => Math.round(n * 100) / 100;
const brl = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (n) => `${Math.round(n * 100)}%`;
const dataBr = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export const DIAS_HISTORICO = 90; // janela da média de gasto variável e do "fora do padrão"
export const MINIMO_DIAS_HISTORICO = 14; // menos que isso: sem média (pouco dado)
export const LIMITE_CARTAO_ALERTA = 0.8;
export const FATURA_ALTA = { fator: 1.25, minimo: 50 }; // 25% acima da média e pelo menos R$ 50
export const AUMENTO_CATEGORIA = { fator: 1.3, minimo: 50 };
export const FORA_DO_PADRAO = { vezes: 3, acima: 100, minimoLancamentos: 5 };

// Gasto variável: saída que não é conta mensal nem parcela de compra parcelada.
const variavel = (t) => t.tipo === 'saida' && !t.recorrencia_id && !t.compra_id;

// `mes`: lançamentos do mês atual { tipo, valor, status, dia, recorrencia_id, compra_id, ... }.
// `historico`: saídas dos últimos DIAS_HISTORICO dias antes de hoje { valor, dia_indice, ... };
// `diasComHistorico`: quantos desses dias têm dado (o usuário pode ser novo).
export function calcularFechamento({ mes, hoje, diasMes, historico, diasComHistorico }) {
  const soma = (f) => r2(mes.filter(f).reduce((s, t) => s + Number(t.valor), 0));
  const entradasRecebidas = soma((t) => t.tipo === 'entrada' && t.status === 'pago');
  const entradasAReceber = soma((t) => t.tipo === 'entrada' && t.status === 'a_pagar');
  const saidasPagas = soma((t) => t.tipo === 'saida' && t.status === 'pago');
  const saidasAPagar = soma((t) => t.tipo === 'saida' && t.status === 'a_pagar');
  const investimentos = soma((t) => t.tipo === 'investimento');
  const entradas = r2(entradasRecebidas + entradasAReceber);
  const saidas = r2(saidasPagas + saidasAPagar);
  const disponivel = r2(entradas - saidas - investimentos);

  const temMedia = diasComHistorico >= MINIMO_DIAS_HISTORICO;
  const mediaDiaria = temMedia ? r2(historico.filter(variavel).reduce((s, t) => s + Number(t.valor), 0) / diasComHistorico) : null;
  const diasDepoisDeHoje = diasMes - hoje.dia;
  // O que já foi lançado de gasto variável depois de hoje (raro) já está em "saídas".
  const projecaoVariavel = temMedia ? r2(mediaDiaria * diasDepoisDeHoje) : 0;
  const saldoPrevisto = r2(disponivel - projecaoVariavel);
  const diasComHoje = diasMes - hoje.dia + 1;
  const porDia = r2(Math.max(0, disponivel / diasComHoje));

  return {
    entradas, entradasRecebidas, entradasAReceber, saidas, saidasPagas, saidasAPagar, investimentos,
    disponivel, mediaDiaria, diasDepoisDeHoje, diasComHoje, projecaoVariavel, saldoPrevisto, porDia, temMedia, diasComHistorico,
  };
}

// "posso gastar 200 hoje?"
export function avaliarGasto(valor, f) {
  const sobra = r2(f.disponivel - valor);
  const diasDepois = Math.max(1, f.diasDepoisDeHoje);
  const porDiaDepois = r2(Math.max(0, sobra / diasDepois));
  if (valor > f.disponivel) return { resposta: 'nao', sobra, porDiaDepois };
  if (valor <= f.porDia) return { resposta: 'sim', sobra, porDiaDepois };
  return { resposta: 'cuidado', sobra, porDiaDepois };
}

// Limite comprometido de cada cartão (`cartoes` = resumoCartoes).
export function limitesDosCartoes(cartoes) {
  return cartoes.filter((c) => c.limite).map((c) => ({
    id: c.id, nome: c.nome, cor: c.cor, limite: Number(c.limite), usado: c.usado,
    percentual: r2(c.usado / Number(c.limite)), alerta: c.usado / Number(c.limite) >= LIMITE_CARTAO_ALERTA,
  }));
}

// Fatura atual de cada cartão contra a média das 3 anteriores (com valor).
// `totais`: { [cartao_id]: { 'AAAA-MM-01': total } }.
export function avaliarFaturas(cartoes, totais) {
  return cartoes.map((c) => {
    const atual = c.atual?.total ?? 0;
    const anteriores = Object.entries(totais[c.id] ?? {})
      .filter(([comp, total]) => comp < c.atual.competencia && total > 0)
      .sort(([a], [b]) => b.localeCompare(a)).slice(0, 3);
    const media = anteriores.length ? r2(anteriores.reduce((s, [, t]) => s + t, 0) / anteriores.length) : null;
    const alta = media !== null && atual > media * FATURA_ALTA.fator && atual - media >= FATURA_ALTA.minimo;
    return {
      id: c.id, nome: c.nome, competencia: c.atual.competencia, vencimento: c.atual.vencimento, fechada: new Date() >= new Date(c.atual.fechamento),
      atual, media, meses: anteriores.length, alta, diferenca: media === null ? null : r2(atual - media),
    };
  });
}

// Metas: quanto falta, quanto precisa guardar por mês até o prazo e, no ritmo dos últimos
// 3 meses, quando chega. `guardadoRecente`: { [meta_id]: guardado nos últimos 3 meses }.
export function avaliarMetas(metas, guardadoRecente, hoje) {
  return metas.filter((m) => !m.concluida).map((m) => {
    const ritmo = r2(Math.max(0, (guardadoRecente[m.id] ?? 0) / 3));
    let mesesAtePrazo = null;
    let necessario = null;
    let prazoPassou = false;
    if (m.prazo) {
      const prazo = { ano: Number(m.prazo.slice(0, 4)), mes: Number(m.prazo.slice(5, 7)) };
      const hojeIso = `${hoje.ano}-${pad(hoje.mes)}-${pad(hoje.dia)}`;
      prazoPassou = m.prazo < hojeIso;
      // Meses de dezembro a junho = 6; prazo neste mês (ou já passado) = 1.
      mesesAtePrazo = Math.max(1, indiceMes(prazo) - indiceMes(hoje));
      necessario = r2(m.falta / mesesAtePrazo);
    }
    const mesesNoRitmo = ritmo > 0 ? Math.ceil(m.falta / ritmo) : null;
    const estimada = mesesNoRitmo === null ? null : competencia(mesDoIndice(indiceMes(hoje) + mesesNoRitmo)).slice(0, 7);
    const vaiBater = m.prazo ? !prazoPassou && ritmo > 0 && ritmo >= necessario : null;
    return { id: m.id, nome: m.nome, alvo: Number(m.valor_alvo), guardado: m.guardado, falta: m.falta, prazo: m.prazo, prazoPassou, mesesAtePrazo, necessario, ritmo, estimada, vaiBater };
  });
}

// Categorias: do dia 1 até hoje, contra o mesmo período do mês anterior.
export function compararCategorias(atual, anterior) {
  const somar = (lista) => {
    const s = {};
    for (const t of lista) {
      const k = t.categoria?.nome ?? 'Sem categoria';
      s[k] = r2((s[k] ?? 0) + Number(t.valor));
    }
    return s;
  };
  const a = somar(atual);
  const b = somar(anterior);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].map((nome) => {
    const agora = a[nome] ?? 0;
    const antes = b[nome] ?? 0;
    const aumento = antes > 0 && agora > antes * AUMENTO_CATEGORIA.fator && agora - antes >= AUMENTO_CATEGORIA.minimo;
    return { nome, agora, antes, diferenca: r2(agora - antes), variacao: antes > 0 ? r2(agora / antes - 1) : null, aumento };
  }).sort((x, y) => y.diferenca - x.diferenca);
}

// Gastos do mês muito acima do costume da categoria (média dos últimos 90 dias).
export function foraDoPadrao(mesSaidas, historico) {
  const base = {};
  for (const t of historico.filter(variavel)) {
    if (!t.categoria_id) continue;
    (base[t.categoria_id] ??= []).push(Number(t.valor));
  }
  return mesSaidas.filter(variavel).flatMap((t) => {
    const valores = base[t.categoria_id];
    if (!t.categoria_id || !valores || valores.length < FORA_DO_PADRAO.minimoLancamentos) return [];
    const media = r2(valores.reduce((s, v) => s + v, 0) / valores.length);
    const valor = Number(t.valor);
    if (valor <= media * FORA_DO_PADRAO.vezes || valor < media + FORA_DO_PADRAO.acima) return [];
    return [{ id: t.id, descricao: t.descricao, valor, data: t.data_local, categoria: t.categoria?.nome, media, vezes: r2(valor / media), lancamentos: valores.length }];
  });
}

// Lista de alertas, cada um com o motivo e os números.
// `extras`: alertas de hábitos e de fatura x renda (services/wesia-habitos.js).
export function montarAlertas({ fechamento, limites, faturas, categorias, fora, lembretes, extras = [] }) {
  const alertas = [...extras];
  for (const l of lembretes) {
    const quando = l.atrasado ? `venceu em ${dataBr(l.vencimento_local)}` : l.dias === 0 ? 'vence hoje' : l.dias === 1 ? 'vence amanhã' : `vence em ${l.dias} dias (${dataBr(l.vencimento_local)})`;
    alertas.push({
      tipo: 'vencimento', nivel: l.atrasado ? 'critico' : 'atencao',
      titulo: `${l.descricao} ${quando}`,
      motivo: `${l.tipo === 'receber' ? 'Valor a receber' : l.tipo === 'fatura' ? 'Fatura em aberto' : 'Conta em aberto'} de ${brl(l.valor)} com vencimento em ${dataBr(l.vencimento_local)}.`,
      numeros: { valor: l.valor, vencimento: l.vencimento_local },
    });
  }
  if (fechamento.saldoPrevisto < 0) {
    alertas.push({
      tipo: 'fechamento', nivel: 'critico',
      titulo: `Previsão de fechar o mês em ${brl(fechamento.saldoPrevisto)}`,
      motivo: `Entradas previstas ${brl(fechamento.entradas)} − saídas lançadas ${brl(fechamento.saidas)} − investimentos ${brl(fechamento.investimentos)}${fechamento.temMedia ? ` − gasto variável previsto ${brl(fechamento.projecaoVariavel)} (média de ${brl(fechamento.mediaDiaria)}/dia × ${fechamento.diasDepoisDeHoje} dias)` : ''}.`,
      numeros: { saldoPrevisto: fechamento.saldoPrevisto },
    });
  }
  for (const f of faturas.filter((x) => x.alta)) {
    alertas.push({
      tipo: 'fatura_alta', nivel: 'atencao',
      titulo: `Fatura do ${f.nome} ${pct(f.atual / f.media - 1)} acima do normal`,
      motivo: `Fatura atual ${brl(f.atual)}${f.fechada ? '' : ' (ainda aberta)'} contra média de ${brl(f.media)} nas últimas ${f.meses} faturas (+${brl(f.diferenca)}).`,
      numeros: { atual: f.atual, media: f.media },
    });
  }
  for (const c of limites.filter((x) => x.alerta)) {
    alertas.push({
      tipo: 'limite', nivel: c.percentual >= 1 ? 'critico' : 'atencao',
      titulo: `${pct(c.percentual)} do limite do ${c.nome} comprometido`,
      motivo: `${brl(c.usado)} em faturas abertas de um limite de ${brl(c.limite)} (sobram ${brl(Math.max(0, c.limite - c.usado))}).`,
      numeros: { usado: c.usado, limite: c.limite },
    });
  }
  for (const g of fora) {
    alertas.push({
      tipo: 'fora_do_padrao', nivel: 'atencao',
      titulo: `Gasto fora do padrão em ${g.categoria}: ${brl(g.valor)}`,
      motivo: `"${g.descricao}" em ${dataBr(g.data)} é ${String(g.vezes).replace('.', ',')}× a sua média nessa categoria (${brl(g.media)} em ${g.lancamentos} lançamentos nos últimos ${DIAS_HISTORICO} dias).`,
      numeros: { valor: g.valor, media: g.media },
    });
  }
  for (const c of categorias.filter((x) => x.aumento).slice(0, 3)) {
    alertas.push({
      tipo: 'categoria', nivel: 'info',
      titulo: `${c.nome}: +${pct(c.variacao)} em relação ao mês passado`,
      motivo: `${brl(c.agora)} até hoje, contra ${brl(c.antes)} no mesmo período do mês anterior (+${brl(c.diferenca)}).`,
      numeros: { agora: c.agora, antes: c.antes },
    });
  }
  const ordem = { critico: 0, atencao: 1, info: 2 };
  return alertas.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
}

// ---------------------------------------------------------------------------
// Banco: junta os dados da conta e calcula tudo.

const local = (iso) => {
  const p = partesLocais(new Date(iso));
  return `${p.ano}-${pad(p.mes)}-${pad(p.dia)}`;
};
const diaIndice = (isoDia) => Math.round(Date.parse(`${isoDia}T00:00:00Z`) / 86_400_000);

// `usuarioId`: com ele entram os hábitos da pessoa (fase 7) nos alertas.
export async function previsaoDaConta(contaId, { diasLembrete = 3, usuarioId = null } = {}) {
  const hoje = mesAtual();
  const hojeIso = `${hoje.ano}-${pad(hoje.mes)}-${pad(hoje.dia)}`;
  const { inicio, fim } = intervaloMesAtual();
  await gerarLancamentos(contaId, new Date(new Date(fim).getTime() - 1));
  const anterior = mesDoIndice(indiceMes(hoje) - 1);
  const inicioHistorico = new Date(Date.parse(`${hojeIso}T00:00:00Z`) - DIAS_HISTORICO * 86_400_000).toISOString();
  const inicioAnterior = `${competencia(anterior)}T00:00:00`;
  const desde = inicioHistorico < inicioAnterior ? inicioHistorico : inicioAnterior;
  const campos = 'id, tipo, valor, status, data, descricao, categoria_id, recorrencia_id, compra_id, cartao_id, meta_id, categoria:categorias(nome)';

  const [doMes, passados, cartoes, metas, lembretes] = await Promise.all([
    buscarTodas(() => db.from('transacoes').select(campos).eq('conta_id', contaId).gte('data', inicio).lt('data', fim).order('id')),
    buscarTodas(() => db.from('transacoes').select(campos).eq('conta_id', contaId).gte('data', new Date(desde).toISOString()).lt('data', inicio).order('id')),
    resumoCartoes(contaId),
    metasDaConta(contaId),
    lembretesDaConta(contaId, diasLembrete),
  ]);
  const comDia = (t) => ({ ...t, data_local: local(t.data) });
  const mes = doMes.map(comDia);
  const antes = passados.map(comDia);

  // Histórico de gasto variável: os 90 dias antes de hoje (inclui o começo deste mês).
  const diaHoje = diaIndice(hojeIso);
  const historico = [...antes, ...mes].filter((t) => t.tipo === 'saida' && diaIndice(t.data_local) < diaHoje && diaIndice(t.data_local) >= diaHoje - DIAS_HISTORICO);
  const primeiro = historico.length ? Math.min(...historico.map((t) => diaIndice(t.data_local))) : diaHoje;
  const diasComHistorico = Math.min(DIAS_HISTORICO, diaHoje - primeiro);

  const fechamento = calcularFechamento({ mes, hoje, diasMes: diasNoMes(hoje), historico, diasComHistorico });

  // Faturas anteriores de cada cartão (totais por mês da fatura).
  const ids = cartoes.map((c) => c.id);
  const totais = {};
  if (ids.length) {
    const desdeFatura = competencia(mesDoIndice(indiceMes(hoje) - 4));
    const compras = await buscarTodas(() => db.from('transacoes').select('cartao_id, fatura, valor').in('cartao_id', ids).gte('fatura', desdeFatura).order('id'));
    for (const t of compras) {
      const porMes = (totais[t.cartao_id] ??= {});
      porMes[t.fatura] = r2((porMes[t.fatura] ?? 0) + Number(t.valor));
    }
  }

  // Metas: guardado nos últimos 3 meses (investimentos ligados − resgates).
  const guardadoRecente = {};
  if (metas.length) {
    const tres = new Date(Date.parse(`${hojeIso}T00:00:00Z`) - 91 * 86_400_000).toISOString();
    const movimentos = await buscarTodas(() => db.from('transacoes').select('meta_id, tipo, valor').in('meta_id', metas.map((m) => m.id)).eq('status', 'pago').gte('data', tres).order('id'));
    for (const t of movimentos) guardadoRecente[t.meta_id] = r2((guardadoRecente[t.meta_id] ?? 0) + (t.tipo === 'entrada' ? -1 : 1) * Number(t.valor));
  }

  const ultimoDiaAnterior = Math.min(hoje.dia, diasNoMes(anterior));
  const saidasAteHoje = mes.filter((t) => t.tipo === 'saida' && Number(t.data_local.slice(8, 10)) <= hoje.dia);
  const saidasAnterior = antes.filter((t) => t.tipo === 'saida' && t.data_local.startsWith(competencia(anterior).slice(0, 7)) && Number(t.data_local.slice(8, 10)) <= ultimoDiaAnterior);
  const categorias = compararCategorias(saidasAteHoje, saidasAnterior);
  const limites = limitesDosCartoes(cartoes);
  const faturas = avaliarFaturas(cartoes, totais);
  const metasAvaliadas = avaliarMetas(metas, guardadoRecente, hoje);
  const fora = foraDoPadrao(mes.filter((t) => t.tipo === 'saida'), antes.filter((t) => diaIndice(t.data_local) >= diaHoje - DIAS_HISTORICO));
  const comDias = lembretes.map((l) => {
    const v = local(l.vencimento);
    return { ...l, vencimento_local: v, dias: diaIndice(v) - diaHoje };
  });
  // Renda média: entradas recebidas nos 90 dias antes deste mês, por mês.
  const inicioRenda = diaIndice(competencia(hoje)) - DIAS_HISTORICO;
  const rendaMedia = r2(antes.filter((t) => t.tipo === 'entrada' && t.status === 'pago' && diaIndice(t.data_local) >= inicioRenda).reduce((s, t) => s + Number(t.valor), 0) / 3);
  const extras = [];
  if (usuarioId) {
    try {
      const config = await carregarConfig();
      const habitos = await atualizarHabitos(usuarioId, contaId);
      extras.push(...alertasDeHabitos(habitos, hojeIso, mes), ...alertaFaturaRenda(faturas.filter((x) => x.atual > 0), rendaMedia, config.habitos.fatura_renda));
    } catch (e) {
      console.warn('[previsao] hábitos indisponíveis:', e.message);
    }
  }
  const alertas = montarAlertas({ fechamento, limites, faturas, categorias, fora, lembretes: comDias, extras });

  return { hoje: hojeIso, mes: competencia(hoje), fechamento, limites, faturas, metas: metasAvaliadas, categorias, fora_do_padrao: fora, alertas };
}

// ---------------------------------------------------------------------------
// Perguntas no chat. As frases vêm do vocabulário (robo_palavras, editável no /admin):
//   previsao      "como vou fechar o mês?"        gasto_diario  "quanto posso gastar por dia?"
//   fatura_alta   "minha fatura está alta?"       meta_ritmo    "vou bater minha meta?"
//   alertas       "alertas"                       posso_gastar  "posso gastar 200 hoje?" (prefixo + valor)
const PERGUNTAS = ['previsao', 'gasto_diario', 'fatura_alta', 'meta_ritmo', 'alertas'];
const SOBRA_NA_PERGUNTA = new Set(['r$', 'rs', 'hoje', 'agora', 'reais', 'real', 'conto', 'contos']);

export function lerPergunta(mensagem, vocab = {}) {
  const lista = (s) => vocab[s] ?? VOCABULARIO_PADRAO[s] ?? [];
  const m = normalizar(mensagem).replace(/[?!.…]+$/u, '').replace(/\s+/g, ' ').trim();
  const tipo = PERGUNTAS.find((s) => lista(s).includes(m));
  if (tipo) return { tipo };
  for (const prefixo of lista('posso_gastar')) {
    if (!m.startsWith(`${prefixo} `)) continue;
    const [primeiro] = m.slice(prefixo.length).trim().split(' ').filter((t) => !SOBRA_NA_PERGUNTA.has(t));
    const valor = primeiro ? lerValor(primeiro) : null;
    if (valor > 0) return { tipo: 'posso_gastar', valor };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Respostas da WESIA (texto do chat), a partir de previsaoDaConta.

export function textoFechamento(p) {
  const f = p.fechamento;
  const linhas = [
    `Previsão para o fim do mês: ${brl(f.saldoPrevisto)}`,
    `• Entradas: ${brl(f.entradas)} (${brl(f.entradasRecebidas)} recebidas${f.entradasAReceber ? `, ${brl(f.entradasAReceber)} a receber` : ''})`,
    `• Saídas lançadas: ${brl(f.saidas)} (${brl(f.saidasPagas)} pagas${f.saidasAPagar ? `, ${brl(f.saidasAPagar)} a pagar` : ''})`,
  ];
  if (f.investimentos) linhas.push(`• Investimentos: ${brl(f.investimentos)}`);
  if (f.temMedia) linhas.push(`• Gasto do dia a dia previsto: ${brl(f.projecaoVariavel)} (sua média de ${brl(f.mediaDiaria)}/dia × ${f.diasDepoisDeHoje} dias que faltam)`);
  else linhas.push(`• Sem gasto do dia a dia previsto: preciso de pelo menos ${MINIMO_DIAS_HISTORICO} dias de histórico para calcular sua média.`);
  linhas.push(f.saldoPrevisto < 0 ? 'Nesse ritmo o mês fecha no vermelho.' : 'Nesse ritmo o mês fecha no azul.');
  return linhas.join('\n');
}

export function textoPorDia(p) {
  const f = p.fechamento;
  if (f.disponivel <= 0) return `Hoje não sobra nada para gastar: entradas previstas ${brl(f.entradas)} − saídas lançadas ${brl(f.saidas)} − investimentos ${brl(f.investimentos)} = ${brl(f.disponivel)}.`;
  return [
    `Você pode gastar até ${brl(f.porDia)} por dia até o fim do mês.`,
    `Conta: ${brl(f.disponivel)} livres (entradas previstas ${brl(f.entradas)} − saídas lançadas ${brl(f.saidas)} − investimentos ${brl(f.investimentos)}) ÷ ${f.diasComHoje} dia${f.diasComHoje === 1 ? '' : 's'} (com hoje).`,
    ...(f.temMedia ? [`Sua média de gasto do dia a dia é ${brl(f.mediaDiaria)}/dia.`] : []),
  ].join('\n');
}

export function textoPossoGastar(valor, p) {
  const f = p.fechamento;
  const a = avaliarGasto(valor, f);
  const base = `Livre no mês: ${brl(f.disponivel)}; seguro por dia: ${brl(f.porDia)}.`;
  if (a.resposta === 'nao') return `Melhor não: ${brl(valor)} passa do que sobra no mês e deixa ${brl(a.sobra)}.\n${base}`;
  if (a.resposta === 'sim') return `Pode sim: ${brl(valor)} cabe no seu valor seguro de hoje.\n${base}\nDepois disso sobram ${brl(a.sobra)} (${brl(a.porDiaDepois)}/dia até o fim do mês).`;
  return `Pode, mas com cuidado: ${brl(valor)} passa do seguro por dia (${brl(f.porDia)}).\n${base}\nDepois disso sobram ${brl(a.sobra)}, ou ${brl(a.porDiaDepois)}/dia até o fim do mês.`;
}

export function textoFaturas(p) {
  if (!p.faturas.length) return 'Você ainda não tem cartão cadastrado. Cadastre em Cartões, no menu.';
  return p.faturas.map((f) => {
    if (f.media === null) return `${f.nome}: fatura atual ${brl(f.atual)}. Ainda não há faturas anteriores para comparar.`;
    const como = f.alta ? `está alta: ${Math.round((f.atual / f.media - 1) * 100)}% acima` : f.atual >= f.media ? 'está um pouco acima, mas dentro do normal' : 'está abaixo';
    return `${f.nome}: fatura atual ${brl(f.atual)}${f.fechada ? '' : ' (ainda aberta)'} ${como} da média de ${brl(f.media)} (últimas ${f.meses}).`;
  }).concat(p.limites.map((c) => `Limite do ${c.nome}: ${pct(c.percentual)} comprometido (${brl(c.usado)} de ${brl(c.limite)}).`)).join('\n');
}

export function textoMetas(p) {
  if (!p.metas.length) return 'Nenhuma meta em andamento. Crie em Metas, no menu.';
  return p.metas.map((m) => {
    const ritmo = m.ritmo > 0 ? `No seu ritmo dos últimos 3 meses (${brl(m.ritmo)}/mês)` : 'Você não guardou nada para ela nos últimos 3 meses';
    if (!m.prazo) return `${m.nome}: faltam ${brl(m.falta)}. ${ritmo}${m.estimada ? `, chega em ${m.estimada.slice(5, 7)}/${m.estimada.slice(0, 4)}` : ''}.`;
    const prazo = `${m.prazo.slice(8, 10)}/${m.prazo.slice(5, 7)}/${m.prazo.slice(0, 4)}`;
    if (m.prazoPassou) return `${m.nome}: o prazo (${prazo}) já passou e faltam ${brl(m.falta)}. Ajuste o prazo em Metas. ${ritmo}${m.estimada ? `, chega em ${m.estimada.slice(5, 7)}/${m.estimada.slice(0, 4)}` : ''}.`;
    if (m.vaiBater) return `${m.nome}: vai bater. Faltam ${brl(m.falta)} até ${prazo}; precisa de ${brl(m.necessario)}/mês. ${ritmo}${m.estimada ? `, chega em ${m.estimada.slice(5, 7)}/${m.estimada.slice(0, 4)}` : ''}.`;
    return `${m.nome}: nesse ritmo não bate. Faltam ${brl(m.falta)} até ${prazo}: precisa guardar ${brl(m.necessario)}/mês. ${ritmo}${m.estimada ? `, chegaria em ${m.estimada.slice(5, 7)}/${m.estimada.slice(0, 4)}` : ''}.`;
  }).join('\n');
}

export function textoAlertas(p) {
  if (!p.alertas.length) return 'Nenhum alerta agora: contas em dia, faturas e gastos dentro do seu padrão.';
  return ['Alertas', ...p.alertas.slice(0, 8).map((a) => `• ${a.titulo}\n  ${a.motivo}`)].join('\n');
}
