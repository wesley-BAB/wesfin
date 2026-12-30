import { Router } from 'express';
import { montarVisita, registrarVisita } from '../services/visitantes.js';
import { lerToken } from '../services/sessoes.js';

const router = Router();

// Coleta pública das páginas abertas (home e guias). Não conta admin logado,
// bots conhecidos nem caminhos fora do site público. Responde 204 sempre que
// a visita é ignorada, para não quebrar a página se a migração ainda não rodou.
router.post('/', async (req, res) => {
  const origem = String(req.headers.origin || '');
  if (origem && !/^https:\/\/(www\.)?wesfin\.com\.br$/.test(origem) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origem)) {
    return res.status(204).end();
  }
  if (lerToken(req, 'admin')) return res.status(204).end();
  const visita = montarVisita({
    corpo: req.body || {},
    ip: req.ip,
    userAgent: req.headers['user-agent'] || '',
    cabecalhos: req.headers,
  });
  await registrarVisita(visita);
  return res.status(204).end();
});

export default router;
