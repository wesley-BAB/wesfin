import { Router } from 'express';
import { db, HttpError, q } from '../db.js';
import { registrarLog } from '../services/logs.js';
import { garantirCategoria } from '../services/transacoes.js';
import { atualizarHabitos } from '../services/wesia-habitos.js';
import { aprendizadoDoUsuario, alterarEstabelecimento, apagarEstabelecimento, apagarPalavra, resetarAprendizado } from '../services/wesia-usuario.js';
import * as v from '../validacao.js';

// "O que a WESIA aprendeu sobre você": palavras, estabelecimento -> categoria e hábitos.
// Tudo só do usuário logado; apagar aqui nunca mexe em lançamentos.
const router = Router();

router.get('/aprendizado', async (req, res) => {
  try {
    await atualizarHabitos(req.usuario.id, req.conta.id);
  } catch (e) {
    console.warn('[wesia] hábitos não atualizados:', e.message);
  }
  res.json(await aprendizadoDoUsuario(req.usuario.id, req.conta.id));
});

router.delete('/palavras/:id', async (req, res) => {
  await apagarPalavra(req.usuario.id, v.id(req.params.id));
  await registrarLog(req, 'wesia.esquecer_palavra', { entidade: 'wesia' });
  res.status(204).end();
});

router.patch('/estabelecimentos/:id', async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, 'Preferência inválida');
  const categoriaId = v.id(req.body?.categoria_id, 'categoria');
  await garantirCategoria(req, categoriaId);
  await alterarEstabelecimento(req.usuario.id, id, categoriaId);
  res.status(204).end();
});

router.delete('/estabelecimentos/:id', async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, 'Preferência inválida');
  await apagarEstabelecimento(req.usuario.id, id);
  res.status(204).end();
});

const idHabito = (valor) => {
  const id = Number.parseInt(valor, 10);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, 'Hábito inválido');
  return id;
};

// Liga/desliga o alerta de um hábito.
router.patch('/habitos/:id', async (req, res) => {
  const salvo = await q(
    db.from('wesia_habitos').update({ alertar: Boolean(req.body?.alertar) }).eq('id', idHabito(req.params.id)).eq('usuario_id', req.usuario.id).select('id').maybeSingle(),
  );
  if (!salvo) throw new HttpError(404, 'Hábito não encontrado');
  res.status(204).end();
});

// Apagar = esquecer: fica marcado para não ser detectado de novo.
router.delete('/habitos/:id', async (req, res) => {
  const salvo = await q(
    db.from('wesia_habitos').update({ ignorado: true, alertar: false, dados: {} }).eq('id', idHabito(req.params.id)).eq('usuario_id', req.usuario.id).select('id').maybeSingle(),
  );
  if (!salvo) throw new HttpError(404, 'Hábito não encontrado');
  res.status(204).end();
});

router.post('/resetar', async (req, res) => {
  const apagados = await resetarAprendizado(req.usuario.id);
  await registrarLog(req, 'wesia.resetar', { entidade: 'wesia', detalhes: apagados });
  res.json(apagados);
});

export default router;
