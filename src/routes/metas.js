import { Router } from 'express';
import { db, q, HttpError } from '../db.js';
import { registrarLog } from '../services/logs.js';
import { garantirMeta, metasDaConta } from '../services/metas.js';
import { criarTransacao } from '../services/transacoes.js';
import * as v from '../validacao.js';

const router = Router();

router.get('/', async (req, res) => {
  res.json(await metasDaConta(req.conta.id));
});

function lerMeta(corpo = {}, parcial = false) {
  const dados = {};
  if (!parcial || corpo.nome !== undefined) dados.nome = v.texto(corpo.nome, 'o nome da meta', { max: 40 });
  if (!parcial || corpo.valor_alvo !== undefined) dados.valor_alvo = v.dinheiro(corpo.valor_alvo);
  if (corpo.prazo !== undefined) dados.prazo = v.dataDoDia(corpo.prazo, 'Prazo');
  if (corpo.cor !== undefined) dados.cor = v.cor(corpo.cor);
  return dados;
}

router.post('/', async (req, res) => {
  const meta = await q(db.from('metas').insert({ ...lerMeta(req.body), conta_id: req.conta.id, criado_por: req.usuario.id }).select().single());
  await registrarLog(req, 'meta.criar', { entidade: 'meta', entidadeId: meta.id, detalhes: { nome: meta.nome, valor_alvo: meta.valor_alvo } });
  res.status(201).json(meta);
});

router.patch('/:id', async (req, res) => {
  const id = v.id(req.params.id);
  const meta = await q(db.from('metas').update(lerMeta(req.body, true)).eq('id', id).eq('conta_id', req.conta.id).select().maybeSingle());
  if (!meta) throw new HttpError(404, 'Meta não encontrada');
  await registrarLog(req, 'meta.editar', { entidade: 'meta', entidadeId: id, detalhes: { nome: meta.nome, valor_alvo: meta.valor_alvo } });
  res.json(meta);
});

// Excluir a meta não apaga o dinheiro: os lançamentos ficam, só sem a meta.
router.delete('/:id', async (req, res) => {
  const id = v.id(req.params.id);
  const meta = await garantirMeta(req, id);
  await q(db.from('metas').delete().eq('id', id).eq('conta_id', req.conta.id));
  await registrarLog(req, 'meta.excluir', { entidade: 'meta', entidadeId: id, detalhes: { nome: meta.nome } });
  res.status(204).end();
});

// Guardar = investimento ligado à meta; resgatar = entrada ligada à meta.
async function movimentar(req, res, tipo) {
  const meta = await garantirMeta(req, v.id(req.params.id));
  const valor = v.dinheiro(req.body?.valor);
  if (tipo === 'entrada') {
    const atual = (await metasDaConta(req.conta.id)).find((m) => m.id === meta.id);
    if (valor > atual.guardado) throw new HttpError(400, 'Valor maior que o guardado na meta');
  }
  const categoria = tipo === 'investimento'
    ? await q(db.from('categorias').select('id').eq('usuario_id', req.usuario.id).eq('tipo', 'investimento').limit(1).maybeSingle())
    : null;
  const transacao = await criarTransacao(req, {
    tipo,
    valor,
    descricao: `${tipo === 'entrada' ? 'Resgate' : 'Meta'}: ${meta.nome}`,
    categoria_id: categoria?.id ?? null,
    meta_id: meta.id,
    data: new Date(),
    status: 'pago',
    recorrencia: 'unica',
  });
  res.status(201).json(transacao);
}

router.post('/:id/guardar', (req, res) => movimentar(req, res, 'investimento'));
router.post('/:id/resgatar', (req, res) => movimentar(req, res, 'entrada'));

export default router;
