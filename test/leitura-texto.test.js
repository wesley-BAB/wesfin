import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acharCodigo, extrairDeTexto } from '../src/services/leitura-texto.js';

// Textos como o OCR devolve (fictícios): cupom fiscal, comprovante de Pix e prints.
const HOJE = { hoje: '2026-12-15' };

test('cupom fiscal (NFC-e): valor a pagar, data de emissão, loja e cartão de crédito', () => {
  const r = extrairDeTexto(`SUPERMERCADO BOM PRECO LTDA
CNPJ: 12.345.678/0001-90
RUA DAS FLORES, 100 - CENTRO
DOCUMENTO AUXILIAR DA NOTA FISCAL DE CONSUMIDOR ELETRONICA
ARROZ 5KG 1 UN 27,90
FEIJAO 1KG 2 UN 8,50 17,00
QTD. TOTAL DE ITENS 3
VALOR TOTAL R$ 44,90
Desconto R$ 0,00
VALOR A PAGAR R$ 44,90
FORMA DE PAGAMENTO
Cartao de Credito 44,90
Tributos aprox. Lei 12.741 R$ 9,87
EMISSAO: 14/12/2026 18:32:10`, HOJE);
  assert.equal(r.valor, 44.9);
  assert.equal(r.data, '2026-12-14');
  assert.equal(r.estabelecimento, 'SUPERMERCADO BOM PRECO LTDA');
  assert.equal(r.forma_pagamento, 'Crédito');
  assert.equal(r.tipo, 'saida');
  assert.ok(r.confianca >= 0.7 && r.confianca <= 0.8, `confiança ${r.confianca}`);
});

test('comprovante de Pix enviado: valor na linha de baixo e recebedor depois de "Para"', () => {
  const r = extrairDeTexto(`Comprovante de transferência
Pix enviado
15/12/2026 - 10:21
Valor
R$ 120,00
Para
Maria Fictícia de Souza
CPF ***.456.789-**
Instituição
Banco Exemplo`, HOJE);
  assert.deepEqual({ valor: r.valor, data: r.data, estabelecimento: r.estabelecimento, forma: r.forma_pagamento, tipo: r.tipo }, {
    valor: 120, data: '2026-12-15', estabelecimento: 'Maria Fictícia de Souza', forma: 'Pix', tipo: 'saida',
  });
});

test('Pix recebido vira entrada; "Favorecido: nome" na mesma linha', () => {
  const r = extrairDeTexto('Você recebeu um Pix\nValor recebido: R$ 350,00\nFavorecido: Cliente Teste\nData: 10/12/2026', HOJE);
  assert.equal(r.tipo, 'entrada');
  assert.equal(r.valor, 350);
  assert.equal(r.estabelecimento, 'Cliente Teste');
});

test('erros de OCR em números ("1O,5O") e valor maior como último recurso', () => {
  assert.equal(extrairDeTexto('PADARIA SAO JOAO\nTOTAL R$ 1O,5O\nDEBITO', HOJE).valor, 10.5);
  const solto = extrairDeTexto('Lanchonete Central\nCafe 6,50\nPao de queijo 8,00\n13/12/2026', HOJE);
  assert.equal(solto.valor, 8);
  assert.ok(solto.sinais.includes('valor_maior'));
  assert.ok(solto.confianca < 0.6, 'sem rótulo de total a confiança fica baixa');
  assert.deepEqual(solto.candidatos.valores, [8, 6.5]);
});

test('sem valor, data no futuro e troco/tributos não entram', () => {
  const r = extrairDeTexto('Obrigado pela preferência\nVolte sempre\nTroco R$ 5,00\n20/01/2027', HOJE);
  assert.equal(r.valor, null);
  assert.equal(r.data, null, 'data no futuro é ignorada');
  assert.ok(r.confianca <= 0.3);
});

test('acha Pix copia e cola ou linha digitável dentro de um texto', () => {
  const pix = '00020126330014br.gov.bcb.pix0111123456789015204000053039865802BR5905TESTE6009SAO PAULO62070503***6304ABCD';
  assert.equal(acharCodigo(`Segue o Pix:\n${pix}\nObrigado`), pix);
  const linha = '23793.38128 60000.000003 00000.000400 1 84340000010000';
  assert.equal(acharCodigo(`Boleto da escola: ${linha}`), linha);
  assert.equal(acharCodigo('gastei 50 no mercado'), null);
});
