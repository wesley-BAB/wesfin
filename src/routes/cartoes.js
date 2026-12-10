import { Router } from 'express';
import { db, q, HttpError } from '../db.js';
import { competencia } from '../datas.js';
import { detalharFatura, garantirCartao, resumoCartoes } from '../services/cartoes.js';
import { registrarLog } from '../services/logs.js';
import * as v from '../validacao.js';

const router = Router();

router.get('/', async (req, res) => {
  res.json(await resumoCartoes(req.conta.id));
});

function lerCartao(corpo = {}, parcial = false) {
  const dados = {};
  if (!parcial || corpo.nome !== undefined) dados.nome = v.texto(corpo.nome, 'o nome do cartão', { max: 40 });
  if (corpo.limite !== undefined) dados.limite = v.dinheiroOpcional(corpo.limite);
  if (!parcial || corpo.dia_fechamento !== undefined) dados.dia_fechamento = v.diaDoMes(corpo.dia_fechamento);
  if (!parcial || corpo.dia_vencimento !== undefined) dados.dia_vencimento = v.diaDoMes(corpo.dia_vencimento);
  if (corpo.cor !== undefined) dados.cor = v.cor(corpo.cor);
  return dados;
}

router.post('/', async (req, res) => {
  const cartao = await q(db.from('cartoes').insert({ ...lerCartao(req.body), conta_id: req.conta.id, criado_por: req.usuario.id }).select().single());
  await registrarLog(req, 'cartao.criar', { entidade: 'cartao', entidadeId: cartao.id, detalhes: { nome: cartao.nome } });
  res.status(201).json(cartao);
});

// Mudar fechamento/vencimento vale para as próximas compras; as já lançadas ficam na fatura em que caíram.
router.patch('/:id', async (req, res) => {
  const id = v.id(req.params.id);
  await garantirCartao(req, id);
  const cartao = await q(db.from('cartoes').update(lerCartao(req.body, true)).eq('id', id).eq('conta_id', req.conta.id).select().single());
  await registrarLog(req, 'cartao.editar', { entidade: 'cartao', entidadeId: id, detalhes: { nome: cartao.nome } });
  res.json(cartao);
});

// Excluir só desativa: compras e faturas antigas continuam no histórico.
router.delete('/:id', async (req, res) => {
  const id = v.id(req.params.id);
  const cartao = await garantirCartao(req, id);
  await q(db.from('cartoes').update({ ativo: false }).eq('id', id).eq('conta_id', req.conta.id));
  await registrarLog(req, 'cartao.excluir', { entidade: 'cartao', entidadeId: id, detalhes: { nome: cartao.nome } });
  res.status(204).end();
});

// GET /cartoes/:id/fatura?mes=2026-12 (mês do vencimento)
router.get('/:id/fatura', async (req, res) => {
  const cartao = await garantirCartao(req, v.id(req.params.id));
  res.json(await detalharFatura(cartao, v.mes(req.query.mes)));
});

router.post('/:id/fatura/pagar', async (req, res) => {
  const cartao = await garantirCartao(req, v.id(req.params.id));
  const mes = v.mes(req.body?.mes);
  const fatura = await detalharFatura(cartao, mes);
  if (!fatura.total) throw new HttpError(400, 'Esta fatura não tem compras');
  await q(
    db.from('faturas').upsert(
      { cartao_id: cartao.id, competencia: competencia(mes), pago_por: req.usuario.id, paga_em: new Date().toISOString() },
      { onConflict: 'cartao_id,competencia' },
    ),
  );
  await registrarLog(req, 'fatura.pagar', { entidade: 'cartao', entidadeId: cartao.id, detalhes: { cartao: cartao.nome, mes: competencia(mes), valor: fatura.total } });
  res.json(await detalharFatura(cartao, mes));
});

router.post('/:id/fatura/reabrir', async (req, res) => {
  const cartao = await garantirCartao(req, v.id(req.params.id));
  const mes = v.mes(req.body?.mes);
  await q(db.from('faturas').delete().eq('cartao_id', cartao.id).eq('competencia', competencia(mes)));
  await registrarLog(req, 'fatura.reabrir', { entidade: 'cartao', entidadeId: cartao.id, detalhes: { cartao: cartao.nome, mes: competencia(mes) } });
  res.json(await detalharFatura(cartao, mes));
});

export default router;
