import { Router } from 'express';
import { cotacoes } from '../services/cotacoes.js';

const router = Router();

router.get('/', async (req, res) => {
  res.json(await cotacoes());
});

export default router;
