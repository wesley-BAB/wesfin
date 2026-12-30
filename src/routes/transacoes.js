import { Router } from 'express';
import { buscarTodas, db, q, HttpError } from '../db.js';
import { registrarLog } from '../services/logs.js';
import { gerarLancamentos } from '../services/recorrencias.js';
import { competencia } from '../datas.js';
import { config } from '../config.js';
import { csvDeLancamentos } from '../services/exportar.js';
import { faturaDe, garantirCartao } from '../services/cartoes.js';
import { garantirMeta } from '../services/metas.js';
import { SELECT_TRANSACAO, criarTransacao, garantirCategoria } from '../services/transacoes.js';
import * as v from '../validacao.js';
import { carregarConfig } from '../services/wesia-config.js';
import { registrarEdicao, registrarExclusao } from '../services/wesia-eventos.js';
import { verificarRegrasDoEvento } from '../services/wesia-candidatos.js';
import { aprenderCategoria } from '../services/wesia-usuario.js';

const router = Router();

export const TIPOS = ['entrada', 'saida', 'investimento'];

export function lerTransacao(corpo = {}) {
  return {
    tipo: v.umDe(corpo.tipo, TIPOS, 'Tipo'),
    valor: v.dinheiro(corpo.valor),
    descricao: v.texto(corpo.descricao, 'a descrição'),
    categoria_id: v.idOpcional(corpo.categoria_id, 'Categoria'),
    data: corpo.data ? v.data(corpo.data) : new Date(),
    status: v.umDe(corpo.status ?? 'pago', ['pago', 'a_pagar'], 'Status'),
    recorrencia: v.umDe(corpo.recorrencia ?? 'unica', ['unica', 'mensal'], 'Repetição'),
    cartao_id: v.idOpcional(corpo.cartao_id, 'Cartão'),
    parcelas: corpo.parcelas === undefined || corpo.parcelas === null ? 1 : v.parcelas(corpo.parcelas),
    meta_id: v.idOpcional(corpo.meta_id, 'Meta'),
  };
}

// Cartão e meta precisam ser da conta atual. Devolve os dados prontos para criarTransacao.
export async function completarTransacao(req, dados) {
  await garantirCategoria(req, dados.categoria_id);
  if (dados.cartao_id) {
    if (dados.tipo !== 'saida') throw new HttpError(400, 'Só gastos podem ser no cartão');
    dados.cartao = await garantirCartao(req, dados.cartao_id);
  }
  if (dados.meta_id) await garantirMeta(req, dados.meta_id);
  return dados;
}

async function buscar(req, id) {
  const t = await q(db.from('transacoes').select(SELECT_TRANSACAO).eq('id', id).eq('conta_id', req.conta.id).maybeSingle());
  if (!t) throw new HttpError(404, 'Lançamento não encontrado');
  return t;
}

// Lista lançamentos do período [inicio, fim).
router.get('/', async (req, res) => {
  const inicio = v.data(req.query.inicio, 'Data inicial');
  const fim = v.data(req.query.fim, 'Data final');
  if (fim <= inicio) throw new HttpError(400, 'Período inválido');
  await gerarLancamentos(req.conta.id, new Date(fim.getTime() - 1));
  const lista = await buscarTodas(() =>
    db.from('transacoes')
      .select(SELECT_TRANSACAO)
      .eq('conta_id', req.conta.id)
      .gte('data', inicio.toISOString())
      .lt('data', fim.toISOString())
      .order('data', { ascending: false })
      .order('id', { ascending: false }),
  );
  res.json(lista);
});

// Download dos lançamentos de um período (datas do dia, as duas inclusas) em CSV.
const MAX_DIAS_EXPORTAR = 366 * 5;
router.get('/exportar', async (req, res) => {
  const de = v.dataDoDia(req.query.inicio, 'Data inicial');
  const ate = v.dataDoDia(req.query.fim, 'Data final');
  if (!de || !ate) throw new HttpError(400, 'Informe a data inicial e a final');
  const inicio = new Date(`${de}T00:00:00${config.tzOffset}`);
  const fim = new Date(new Date(`${ate}T00:00:00${config.tzOffset}`).getTime() + 86_400_000);
  if (fim <= inicio) throw new HttpError(400, 'A data final precisa ser igual ou depois da inicial');
  if ((fim - inicio) / 86_400_000 > MAX_DIAS_EXPORTAR) throw new HttpError(400, 'Escolha um período de até 5 anos');
  await gerarLancamentos(req.conta.id, new Date(fim.getTime() - 1));
  const lista = await buscarTodas(() =>
    db.from('transacoes')
      .select(SELECT_TRANSACAO)
      .eq('conta_id', req.conta.id)
      .gte('data', inicio.toISOString())
      .lt('data', fim.toISOString())
      .order('data')
      .order('id'),
  );
  await registrarLog(req, 'transacao.exportar', { entidade: 'transacao', detalhes: { inicio: de, fim: ate, quantidade: lista.length } });
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="lancamentos_${de}_a_${ate}.csv"`,
    'X-Quantidade': String(lista.length),
  });
  res.send(csvDeLancamentos(lista));
});

// Lançamentos em aberto com vencimento já passado.
router.get('/vencidas', async (req, res) => {
  const agora = new Date();
  await gerarLancamentos(req.conta.id, agora);
  const lista = await buscarTodas(() =>
    db.from('transacoes')
      .select(SELECT_TRANSACAO)
      .eq('conta_id', req.conta.id)
      .eq('status', 'a_pagar')
      .lt('data', agora.toISOString())
      .order('data')
      .order('id'),
  );
  res.json(lista);
});

router.post('/', async (req, res) => {
  const dados = await completarTransacao(req, lerTransacao(req.body));
  res.status(201).json(await criarTransacao(req, dados));
});

router.patch('/:id', async (req, res) => {
  const id = v.id(req.params.id);
  const antes = await buscar(req, id);
  const corpo = req.body ?? {};
  const dados = { atualizado_em: new Date().toISOString() };
  if (corpo.tipo !== undefined) dados.tipo = v.umDe(corpo.tipo, TIPOS, 'Tipo');
  if (corpo.valor !== undefined) dados.valor = v.dinheiro(corpo.valor);
  if (corpo.descricao !== undefined) dados.descricao = v.texto(corpo.descricao, 'a descrição');
  if (corpo.categoria_id !== undefined) {
    dados.categoria_id = v.idOpcional(corpo.categoria_id, 'Categoria');
    // Manter a categoria de outro membro (lançamento compartilhado) é permitido.
    if (dados.categoria_id !== antes.categoria_id) await garantirCategoria(req, dados.categoria_id);
  }
  if (corpo.data !== undefined) {
    const data = v.data(corpo.data);
    dados.data = data.toISOString();
    // No cartão a data decide a fatura.
    const cartao = antes.cartao_id ? await q(db.from('cartoes').select('*').eq('id', antes.cartao_id).maybeSingle()) : null;
    if (cartao) dados.fatura = competencia(faturaDe(cartao, data));
  }
  // No cartão quem fica em aberto é a fatura, não a compra.
  if (corpo.status !== undefined && !antes.cartao_id) {
    dados.status = v.umDe(corpo.status, ['pago', 'a_pagar'], 'Status');
    if (dados.status !== antes.status) dados.pago_em = dados.status === 'pago' ? new Date().toISOString() : null;
  }
  const depois = await q(db.from('transacoes').update(dados).eq('id', id).eq('conta_id', req.conta.id).select(SELECT_TRANSACAO).single());
  const mudancas = Object.fromEntries(
    Object.keys(dados)
      .filter((k) => k !== 'atualizado_em' && k !== 'pago_em' && String(antes[k]) !== String(depois[k]))
      .map((k) => [k, { de: antes[k], para: depois[k] }]),
  );
  await registrarLog(req, 'transacao.editar', { entidade: 'transacao', entidadeId: id, detalhes: { descricao: depois.descricao, mudancas } });
  // WESIA: edição de lançamento que ela leu é sinal (tipo/categoria errados...); trocar a
  // categoria vira preferência só desta pessoa para o estabelecimento.
  const evento = await registrarEdicao(id, mudancas, await carregarConfig());
  if (evento) await verificarRegrasDoEvento(evento);
  if (mudancas.categoria_id && depois.categoria_id) await aprenderCategoria(req.usuario.id, depois.descricao, depois.tipo, depois.categoria_id);
  res.json(depois);
});

// Dar baixa (pago / recebido).
router.post('/:id/pagar', async (req, res) => {
  const id = v.id(req.params.id);
  const t = await buscar(req, id);
  const pagoEm = req.body?.pago_em ? v.data(req.body.pago_em, 'Data de pagamento') : new Date();
  const atualizado = await q(
    db.from('transacoes')
      .update({ status: 'pago', pago_em: pagoEm.toISOString(), atualizado_em: new Date().toISOString() })
      .eq('id', id)
      .select(SELECT_TRANSACAO)
      .single(),
  );
  await registrarLog(req, 'transacao.pagar', { entidade: 'transacao', entidadeId: id, detalhes: { descricao: t.descricao, valor: t.valor, tipo: t.tipo } });
  res.json(atualizado);
});

router.post('/:id/reabrir', async (req, res) => {
  const id = v.id(req.params.id);
  const t = await buscar(req, id);
  const atualizado = await q(
    db.from('transacoes')
      .update({ status: 'a_pagar', pago_em: null, atualizado_em: new Date().toISOString() })
      .eq('id', id)
      .select(SELECT_TRANSACAO)
      .single(),
  );
  await registrarLog(req, 'transacao.reabrir', { entidade: 'transacao', entidadeId: id, detalhes: { descricao: t.descricao, valor: t.valor, tipo: t.tipo } });
  res.json(atualizado);
});

router.delete('/:id', async (req, res) => {
  const id = v.id(req.params.id);
  const t = await buscar(req, id);
  // WESIA: desfazer (botão do chat) ou apagar logo depois = provável erro de leitura.
  // Antes do delete, que solta o vínculo do evento com o lançamento.
  const evento = await registrarExclusao(id, { desfazer: req.query.desfazer === '1', config: await carregarConfig() });
  if (evento) await verificarRegrasDoEvento(evento);
  // Parcela: apaga a compra inteira (todas as parcelas).
  if (t.compra_id) await q(db.from('transacoes').delete().eq('compra_id', t.compra_id).eq('conta_id', req.conta.id));
  else await q(db.from('transacoes').delete().eq('id', id).eq('conta_id', req.conta.id));
  await registrarLog(req, 'transacao.excluir', {
    entidade: 'transacao',
    entidadeId: id,
    detalhes: { descricao: t.descricao, valor: t.valor, tipo: t.tipo, data: t.data, ...(t.compra_id ? { parcelas: t.parcelas } : {}) },
  });
  res.status(204).end();
});

export default router;
