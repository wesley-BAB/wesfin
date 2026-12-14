import { Router } from 'express';
import { db } from '../db.js';
import { conferirAssinaturaWebhook } from '../services/mercadopago.js';
import { processarNotificacao } from '../services/assinaturas.js';

// Avisos do Mercado Pago (Webhooks): POST /api/pagamentos/webhook?type=order&data.id=...
// O aviso só diz "mudou alguma coisa no recurso X": a situação é sempre consultada na API
// com o nosso token, então um aviso falso não libera nada. A x-signature é conferida
// quando MP_WEBHOOK_SECRET está configurado.
const router = Router();

router.post('/', async (req, res) => {
  const tipo = req.body?.type ?? req.query.type ?? req.query.topic ?? null;
  const id = req.query['data.id'] ?? req.body?.data?.id ?? req.query.id ?? null;
  const assinaturaOk = conferirAssinaturaWebhook(req.headers, req.query['data.id'] ?? req.body?.data?.id);

  let erro = null;
  if (assinaturaOk === false) erro = 'assinatura inválida';
  else if (tipo && id) {
    try {
      await processarNotificacao(String(tipo), String(id));
    } catch (e) {
      erro = e.message.slice(0, 500);
      console.warn('[webhook mp]', erro);
    }
  }
  const { error } = await db.from('mp_notificacoes').insert({
    tipo, recurso_id: id ? String(id) : null, assinatura_ok: assinaturaOk, corpo: req.body ?? null, erro,
  });
  if (error) console.error('[webhook mp] falha ao registrar aviso:', error.message);

  if (assinaturaOk === false) return res.status(401).json({ erro: 'Assinatura inválida' });
  // Erro ao consultar: 500 faz o Mercado Pago tentar de novo mais tarde.
  res.status(erro ? 500 : 200).json({ ok: !erro });
});

export default router;
