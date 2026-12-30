import { Router } from 'express';
import { buscarTodas, db, HttpError, q } from '../db.js';
import { registrarLog } from '../services/logs.js';
import { aprendizadoDoUsuario, alterarEstabelecimento, apagarEstabelecimento, apagarPalavra, resetarAprendizado } from '../services/wesia-usuario.js';
import * as v from '../validacao.js';

// /admin > Usuários > "WESIA aprendeu": o que a WESIA aprendeu sobre UM usuário (palavras,
// estabelecimento -> categoria e hábitos). Só o admin vê; o usuário não tem essa tela.
// Apagar aqui nunca mexe em lançamentos.
const router = Router({ mergeParams: true });

const idNumero = (valor, nome) => {
  const id = Number.parseInt(valor, 10);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, `${nome} inválido`);
  return id;
};

async function usuario(req) {
  const id = v.id(req.params.id, 'Usuário');
  const u = await q(db.from('usuarios').select('id').eq('id', id).maybeSingle());
  if (!u) throw new HttpError(404, 'Usuário não encontrado');
  return id;
}

const log = (req, acao, usuarioId, detalhes = {}) =>
  registrarLog(req, `admin.wesia.${acao}`, { entidade: 'usuario', entidadeId: usuarioId, detalhes: { admin: req.admin.usuario, ...detalhes } });

router.get('/', async (req, res) => {
  const id = await usuario(req);
  const [dados, categorias] = await Promise.all([
    aprendizadoDoUsuario(id),
    buscarTodas(() => db.from('categorias').select('id, nome, tipo, cor').eq('usuario_id', id).order('nome').order('id')),
  ]);
  res.json({ ...dados, categorias });
});

router.delete('/palavras/:palavra', async (req, res) => {
  const id = await usuario(req);
  await apagarPalavra(id, v.id(req.params.palavra));
  await log(req, 'esquecer_palavra', id);
  res.status(204).end();
});

router.patch('/estabelecimentos/:item', async (req, res) => {
  const id = await usuario(req);
  const categoriaId = v.id(req.body?.categoria_id, 'categoria');
  const dela = await q(db.from('categorias').select('id').eq('id', categoriaId).eq('usuario_id', id).maybeSingle());
  if (!dela) throw new HttpError(400, 'Categoria não encontrada');
  await alterarEstabelecimento(id, idNumero(req.params.item, 'Preferência'), categoriaId);
  await log(req, 'trocar_estabelecimento', id);
  res.status(204).end();
});

router.delete('/estabelecimentos/:item', async (req, res) => {
  const id = await usuario(req);
  await apagarEstabelecimento(id, idNumero(req.params.item, 'Preferência'));
  await log(req, 'esquecer_estabelecimento', id);
  res.status(204).end();
});

// Liga/desliga o alerta de um hábito.
router.patch('/habitos/:item', async (req, res) => {
  const id = await usuario(req);
  const salvo = await q(
    db.from('wesia_habitos').update({ alertar: Boolean(req.body?.alertar) }).eq('id', idNumero(req.params.item, 'Hábito')).eq('usuario_id', id).select('id').maybeSingle(),
  );
  if (!salvo) throw new HttpError(404, 'Hábito não encontrado');
  res.status(204).end();
});

// Apagar = esquecer: fica marcado para não ser detectado de novo.
router.delete('/habitos/:item', async (req, res) => {
  const id = await usuario(req);
  const salvo = await q(
    db.from('wesia_habitos').update({ ignorado: true, alertar: false, dados: {} }).eq('id', idNumero(req.params.item, 'Hábito')).eq('usuario_id', id).select('id').maybeSingle(),
  );
  if (!salvo) throw new HttpError(404, 'Hábito não encontrado');
  await log(req, 'esquecer_habito', id);
  res.status(204).end();
});

router.post('/resetar', async (req, res) => {
  const id = await usuario(req);
  const apagados = await resetarAprendizado(id);
  await log(req, 'resetar', id, apagados);
  res.json(apagados);
});

export default router;
