import { Router } from 'express';
import { config } from '../config.js';
import { db, q, HttpError } from '../db.js';
import {
  PLANOS, assinarCartao, cancelarAssinatura, cancelarPix, criarPix, historicoDePagamentos, resumoDoPlano,
  sincronizarOrder, sincronizarPendentes,
} from '../services/assinaturas.js';
import { registrarLog } from '../services/logs.js';
import * as v from '../validacao.js';

// WESIA Plus do usuário logado: plano, pagamento (Pix ou cartão), histórico e cancelamento.
const router = Router();

const plano = (valor) => v.umDe(valor, Object.keys(PLANOS), 'Plano');

// `?atualizar=1` confere no Mercado Pago o que ainda espera confirmação (a tela usa
// enquanto aguarda o Pix ou a primeira cobrança do cartão).
router.get('/', async (req, res) => {
  if (req.query.atualizar) await sincronizarPendentes(req.usuario.id);
  const [resumo, pagamentos, pixAberto] = await Promise.all([
    resumoDoPlano(req.usuario.id),
    historicoDePagamentos(req.usuario.id),
    q(
      db.from('pagamentos').select('*').eq('usuario_id', req.usuario.id).eq('origem', 'order').eq('status', 'pendente')
        .gt('expira_em', new Date().toISOString()).order('criado_em', { ascending: false }).limit(1).maybeSingle(),
    ),
  ]);
  res.json({ ...resumo, planos: PLANOS, public_key: config.mpPublicKey ?? null, pagamentos, pix_aberto: pixAberto });
});

router.post('/pix', async (req, res) => {
  const escolhido = plano(req.body?.plano);
  const pagamento = await criarPix(req.usuario, escolhido);
  await registrarLog(req, 'assinatura.pix', { entidade: 'pagamento', entidadeId: pagamento.id, detalhes: { plano: escolhido, valor: pagamento.valor } });
  res.status(201).json(pagamento);
});

// Situação de um Pix (a tela pergunta a cada poucos segundos enquanto o QR está aberto).
router.get('/pix/:id', async (req, res) => {
  const id = v.id(req.params.id);
  const pagamento = await q(db.from('pagamentos').select('mp_id, status').eq('id', id).eq('usuario_id', req.usuario.id).maybeSingle());
  if (!pagamento) throw new HttpError(404, 'Pagamento não encontrado');
  const atual = pagamento.status === 'pendente' ? await sincronizarOrder(pagamento.mp_id) : null;
  res.json({ status: atual?.status ?? pagamento.status, plano: await resumoDoPlano(req.usuario.id) });
});

// Desistir de um Pix aberto. Devolve a situação final (pode ser "aprovado" se já tinha caído).
router.post('/pix/:id/cancelar', async (req, res) => {
  const id = v.id(req.params.id);
  const atual = await cancelarPix(req.usuario.id, id);
  await registrarLog(req, 'assinatura.pix_cancelar', { entidade: 'pagamento', entidadeId: id, detalhes: { status: atual.status } });
  res.json({ status: atual.status, plano: await resumoDoPlano(req.usuario.id) });
});

router.post('/cartao', async (req, res) => {
  const escolhido = plano(req.body?.plano);
  const token = v.texto(req.body?.token, 'o cartão', { max: 200 });
  const email = req.body?.email ? v.email(req.body.email) : req.usuario.email;
  const situacao = await assinarCartao(req.usuario, escolhido, { token, email });
  await registrarLog(req, 'assinatura.cartao', { entidade: 'assinatura', detalhes: { plano: escolhido } });
  res.status(201).json(situacao);
});

router.post('/cancelar', async (req, res) => {
  const situacao = await cancelarAssinatura(req.usuario.id);
  await registrarLog(req, 'assinatura.cancelar', { entidade: 'assinatura' });
  res.json(situacao);
});

export default router;
