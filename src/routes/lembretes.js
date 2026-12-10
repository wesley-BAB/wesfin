import { Router } from 'express';
import { db, q } from '../db.js';
import { lembretesDaConta } from '../services/lembretes.js';
import * as v from '../validacao.js';

const router = Router();

// Quantos dias antes avisar fica nas preferências do usuário (banco).
// `?ate=30`: janela maior, para o celular agendar as notificações com antecedência.
router.get('/', async (req, res) => {
  const { preferencias } = await q(db.from('usuarios').select('preferencias').eq('id', req.usuario.id).single());
  const dias = preferencias?.lembrete_dias ?? 3;
  const ate = req.query.ate === undefined ? dias : v.umDe(Number(req.query.ate), [30], 'Período');
  res.json({ dias, itens: await lembretesDaConta(req.conta.id, ate) });
});

export default router;
