import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { config } from '../src/config.js';
import { chaveIdempotenciaPix, encadearPeriodos, situacaoDoPlano, somarMesesData } from '../src/services/assinaturas.js';
import { conferirAssinaturaWebhook } from '../src/services/mercadopago.js';

const agora = new Date('2026-12-14T12:00:00Z');
const dias = (n) => new Date(agora.getTime() + n * 86_400_000).toISOString();

test('somar meses não pula mês', () => {
  assert.equal(somarMesesData('2027-01-31T10:00:00Z', 1).toISOString(), '2027-02-28T10:00:00.000Z');
  assert.equal(somarMesesData('2028-01-31T10:00:00Z', 1).toISOString(), '2028-02-29T10:00:00.000Z');
  assert.equal(somarMesesData('2026-12-14T10:00:00Z', 12).toISOString(), '2027-12-14T10:00:00.000Z');
});

test('pagamentos aprovados se encadeiam', () => {
  // pagou o mensal em 01/12 e, ainda dentro do período, o anual em 20/12: o anual começa em 01/01
  const { ate, periodos } = encadearPeriodos([
    { id: 'a', plano: 'mensal', pago_em: '2026-12-01T12:00:00Z' },
    { id: 'b', plano: 'anual', pago_em: '2026-12-20T12:00:00Z' },
  ]);
  assert.equal(periodos[0].periodo_ate, '2027-01-01T12:00:00.000Z');
  assert.equal(ate, '2028-01-01T12:00:00.000Z');
  // pagou depois de vencer: começa no dia do pagamento
  assert.equal(encadearPeriodos([
    { id: 'a', plano: 'mensal', pago_em: '2026-01-10T12:00:00Z' },
    { id: 'b', plano: 'mensal', pago_em: '2026-05-05T12:00:00Z' },
  ]).ate, '2026-06-05T12:00:00.000Z');
  assert.equal(encadearPeriodos([]).ate, null);
});

test('situação do plano', () => {
  assert.equal(situacaoDoPlano(null, agora).plus, false);
  assert.equal(situacaoDoPlano({ pago_ate: dias(5) }, agora).motivo, 'pago');
  assert.equal(situacaoDoPlano({ pago_ate: dias(-1), forma: 'pix' }, agora).plus, false);
  // cartão com renovação ativa tem 3 dias de tolerância para a cobrança atrasada
  assert.equal(situacaoDoPlano({ pago_ate: dias(-2), forma: 'cartao', status: 'ativa' }, agora).plus, true);
  assert.equal(situacaoDoPlano({ pago_ate: dias(-4), forma: 'cartao', status: 'ativa' }, agora).plus, false);
  assert.equal(situacaoDoPlano({ pago_ate: dias(-2), forma: 'cartao', status: 'cancelada' }, agora).plus, false);
  // cortesia do admin: sem prazo ou até a data
  assert.equal(situacaoDoPlano({ cortesia: true, cortesia_ate: null }, agora).motivo, 'cortesia');
  assert.equal(situacaoDoPlano({ cortesia: true, cortesia_ate: dias(-1) }, agora).plus, false);
});

test('assinatura do webhook', () => {
  const antes = config.mpWebhookSecret;
  try {
    config.mpWebhookSecret = 'segredo-teste';
    const ts = '1765700000';
    const v1 = crypto.createHmac('sha256', 'segredo-teste').update(`id:ordtst01abc;request-id:req-1;ts:${ts};`).digest('hex');
    const cabecalhos = { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'req-1' };
    assert.equal(conferirAssinaturaWebhook(cabecalhos, 'ORDTST01ABC'), true);
    assert.equal(conferirAssinaturaWebhook(cabecalhos, 'ORDTST01XYZ'), false);
    assert.equal(conferirAssinaturaWebhook({}, 'ORDTST01ABC'), false);
    config.mpWebhookSecret = undefined;
    assert.equal(conferirAssinaturaWebhook(cabecalhos, 'ORDTST01ABC'), null);
  } finally {
    config.mpWebhookSecret = antes;
  }
});

test('chave de idempotência do Pix é determinística por intenção de compra', () => {
  const a = chaveIdempotenciaPix('usuario-1', 'anual', null);
  // Repetir a mesma chamada (clique duplo, retry) usa a mesma chave.
  assert.equal(chaveIdempotenciaPix('usuario-1', 'anual', null), a);
  // Outra pessoa, outro plano ou uma compra depois de um pagamento anterior
  // são intenções diferentes e ganham chaves diferentes.
  assert.notEqual(chaveIdempotenciaPix('usuario-2', 'anual', null), a);
  assert.notEqual(chaveIdempotenciaPix('usuario-1', 'mensal', null), a);
  assert.notEqual(chaveIdempotenciaPix('usuario-1', 'anual', 'pagamento-1'), a);
  assert.notEqual(
    chaveIdempotenciaPix('usuario-1', 'anual', 'pagamento-2'),
    chaveIdempotenciaPix('usuario-1', 'anual', 'pagamento-1'),
  );
});
