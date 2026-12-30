import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscarTodas } from '../src/db.js';

// O PostgREST corta cada consulta em 1.000 linhas: buscarTodas precisa pedir
// página por página (com .range) até vir uma página incompleta, sem perder
// nem repetir linhas na fronteira.
test('buscarTodas pagina até esgotar, inclusive em múltiplo exato da página', async () => {
  const total = 2500;
  const faixas = [];
  const montar = () => ({
    range(inicio, fim) {
      faixas.push([inicio, fim]);
      return { inicio, fim };
    },
  });
  const executar = async ({ inicio, fim }) =>
    Array.from({ length: Math.max(0, Math.min(fim, total - 1) - inicio + 1) }, (_, i) => inicio + i);

  const linhas = await buscarTodas(montar, { porPagina: 1000, executar });
  assert.equal(linhas.length, total);
  assert.equal(linhas[0], 0);
  assert.equal(linhas.at(-1), total - 1);
  assert.deepEqual(faixas, [[0, 999], [1000, 1999], [2000, 2999]]);

  // Múltiplo exato: pede uma página a mais (vazia) e para, sem duplicar.
  faixas.length = 0;
  const executar2000 = async ({ inicio, fim }) =>
    Array.from({ length: Math.max(0, Math.min(fim, 1999) - inicio + 1) }, (_, i) => inicio + i);
  const linhas2000 = await buscarTodas(montar, { porPagina: 1000, executar: executar2000 });
  assert.equal(linhas2000.length, 2000);
  assert.deepEqual(faixas, [[0, 999], [1000, 1999], [2000, 2999]]);
});
