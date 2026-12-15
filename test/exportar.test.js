import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLUNAS, csvDeLancamentos } from '../src/services/exportar.js';

test('CSV dos lançamentos no padrão brasileiro', () => {
  const csv = csvDeLancamentos([
    {
      data: '2026-12-02T15:00:00Z', tipo: 'saida', descricao: 'Mercado; "promoção"', valor: '1234.5', status: 'pago', pago_em: '2026-12-02T15:00:00Z',
      categoria: { nome: 'Alimentação' }, cartao: { nome: 'Nubank' }, fatura: '2027-01-01', parcela: 1, parcelas: 10, autor: { nome: 'Wesley' },
    },
    { data: '2026-12-31T23:30:00-03:00', tipo: 'entrada', descricao: '=HYPERLINK("x")', valor: 50, status: 'a_pagar', recorrencia_id: 'r1' },
  ]);
  assert.ok(csv.startsWith('﻿'), 'BOM para o Excel ler os acentos');
  const linhas = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(linhas.length, 3);
  assert.equal(linhas[0], COLUNAS.join(';'));
  assert.equal(
    linhas[1],
    '02/12/2026;Saída;"Mercado; ""promoção""";Alimentação;1234,50;-1234,50;Pago;02/12/2026;Nubank;01/2027;1/10;;;Wesley',
  );
  // data local (-03:00), fórmula vira texto, a receber e conta mensal
  assert.equal(linhas[2], '31/12/2026;Entrada;"\'=HYPERLINK(""x"")";;50,00;50,00;A receber;;;;;;Sim;');
});
