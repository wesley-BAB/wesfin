import crypto from 'node:crypto';
import { config } from '../config.js';
import { HttpError } from '../db.js';

// Cliente mínimo da API do Mercado Pago (Orders para o Pix, Assinaturas para o cartão).
// O Access Token fica só aqui no backend.
const BASE = 'https://api.mercadopago.com';

export const mpConfigurado = () => Boolean(config.mpAccessToken);

export async function mp(metodo, caminho, corpo, { idempotencyKey } = {}) {
  if (!mpConfigurado()) throw new HttpError(503, 'Pagamentos ainda não configurados');
  const resposta = await fetch(BASE + caminho, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${config.mpAccessToken}`,
      'Content-Type': 'application/json',
      // Repetir a mesma chamada (rede caiu no meio) não cobra duas vezes. Quem
      // cria cobrança passa uma chave determinística (mesma intenção = mesma
      // chave); sem ela, cada POST ganha uma chave nova.
      ...(metodo === 'POST' ? { 'X-Idempotency-Key': idempotencyKey ?? crypto.randomUUID() } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const texto = await resposta.text();
  let dados;
  try { dados = texto ? JSON.parse(texto) : null; } catch { dados = { message: texto }; }
  if (!resposta.ok) {
    const erro = new Error(`Mercado Pago ${resposta.status} em ${metodo} ${caminho}: ${dados?.message ?? texto}`);
    erro.mp = { status: resposta.status, dados };
    throw erro;
  }
  return dados;
}

// Webhook: x-signature = "ts=...,v1=<hmac>". O texto assinado é
// "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" (data.id alfanumérico em minúsculas).
// Sem MP_WEBHOOK_SECRET devolve null (não dá para conferir).
export function conferirAssinaturaWebhook(cabecalhos, dataId) {
  if (!config.mpWebhookSecret) return null;
  const partes = Object.fromEntries(
    String(cabecalhos['x-signature'] ?? '').split(',').map((p) => p.split('=').map((s) => s.trim())),
  );
  if (!partes.ts || !partes.v1) return false;
  const id = /^[a-z0-9]+$/i.test(String(dataId ?? '')) ? String(dataId).toLowerCase() : dataId;
  const manifesto = [
    id ? `id:${id};` : '',
    cabecalhos['x-request-id'] ? `request-id:${cabecalhos['x-request-id']};` : '',
    `ts:${partes.ts};`,
  ].join('');
  const esperado = crypto.createHmac('sha256', config.mpWebhookSecret).update(manifesto).digest('hex');
  return esperado.length === partes.v1.length && crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(partes.v1));
}
