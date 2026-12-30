import { Router } from 'express';
import { atualizarTempoVisita, montarVisita, registrarVisita } from '../services/visitantes.js';
import { lerToken } from '../services/sessoes.js';

const router = Router();

const origemPermitida = (req) => {
  const origem = String(req.headers.origin || '');
  return !origem
    || /^https:\/\/(www\.)?wesfin\.com\.br$/.test(origem)
    || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origem);
};

// Coleta pública das páginas abertas (home e guias). Não conta admin logado,
// bots conhecidos nem caminhos fora do site público. Responde 204 sempre que
// a visita é ignorada, para não quebrar a página se a migração ainda não rodou.
router.post('/', async (req, res) => {
  if (!origemPermitida(req)) return res.status(204).end();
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

// Tempo ativo na página (heartbeat/pagehide do site público). Atualiza a
// duração da visita pelo ID anônimo; admin logado e bots ficam fora.
router.post('/tempo', async (req, res) => {
  if (!origemPermitida(req)) return res.status(204).end();
  if (lerToken(req, 'admin')) return res.status(204).end();
  await atualizarTempoVisita({
    visitaId: req.body?.visita_id,
    duracaoSegundos: req.body?.duracao_segundos,
    userAgent: req.headers['user-agent'] || '',
  });
  return res.status(204).end();
});

export default router;
