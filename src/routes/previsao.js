import { Router } from 'express';
import { db, q } from '../db.js';
import { previsaoDaConta } from '../services/previsao.js';

// Previsão do mês, valor seguro por dia, limite dos cartões, metas, categorias e alertas
// (tela Previsão e alertas). Só leitura, calculado na hora a partir dos lançamentos.
const router = Router();

router.get('/', async (req, res) => {
  const { preferencias } = await q(db.from('usuarios').select('preferencias').eq('id', req.usuario.id).single());
  res.json(await previsaoDaConta(req.conta.id, { diasLembrete: preferencias?.lembrete_dias ?? 3, usuarioId: req.usuario.id }));
});

export default router;
