import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerConversao, lerPedidoCotacao } from '../src/services/moedas.js';
import { interpretarComLlm, validarSugestao } from '../src/services/llm.js';

// ---------- Cotações de outras moedas ----------

test('pedido de cotação de uma moeda específica', () => {
  assert.deepEqual(lerPedidoCotacao('cotação do bitcoin'), { moeda: 'BTC' });
  assert.deepEqual(lerPedidoCotacao('Libra hoje?'), { moeda: 'GBP' });
  assert.deepEqual(lerPedidoCotacao('quanto está o peso argentino'), { moeda: 'ARS' });
  assert.deepEqual(lerPedidoCotacao('cotação do dólar'), { moeda: 'USD' });
  assert.equal(lerPedidoCotacao('saida libra 50'), null);
  assert.equal(lerPedidoCotacao('cotação do real'), null);
});

test('conversão para reais em qualquer moeda suportada', () => {
  assert.deepEqual(lerConversao('100 dólares'), { valor: 100, moeda: 'USD' });
  assert.deepEqual(lerConversao('50 euros em reais'), { valor: 50, moeda: 'EUR' });
  assert.deepEqual(lerConversao('quanto é 0,5 bitcoin?'), { valor: 0.5, moeda: 'BTC' });
  assert.deepEqual(lerConversao('1.000 pesos argentinos'), { valor: 1000, moeda: 'ARS' });
  assert.equal(lerConversao('100 reais'), null);
});

// ---------- Fallback por LLM (só sugere) ----------

test('sugestão do LLM é validada e limpa', () => {
  const s = validarSugestao({ tipo: 'saida', valor: 400, descricao: 'compras <b>do mês</b>', categoria_sugerida: 'mercado', data: '2026-12-14', confianca: 0.9 }, '2026-12-15');
  assert.deepEqual(s, { tipo: 'saida', valor: 400, descricao: 'Compras bdo mês/b', categoria_sugerida: 'Mercado', data: '2026-12-14', diasAtras: 1, confianca: 0.9 });
  assert.equal(validarSugestao({ tipo: 'nenhum', valor: 0 }), null, 'não é lançamento');
  assert.equal(validarSugestao({ tipo: 'saida', valor: -5, categoria_sugerida: 'x' }), null);
  assert.equal(validarSugestao({ tipo: 'roubo', valor: 5 }), null);
  assert.equal(validarSugestao('texto solto'), null);
  // Data futura ou muito antiga vira hoje; confiança fica entre 0 e 1.
  const futura = validarSugestao({ tipo: 'entrada', valor: 10, descricao: '', categoria_sugerida: '', data: '2027-01-10', confianca: 7 }, '2026-12-15');
  assert.equal(futura.diasAtras, 0);
  assert.equal(futura.data, null);
  assert.equal(futura.confianca, 1);
  assert.equal(futura.categoria_sugerida, 'Outros');
});

test('LLM fora do ar ou com JSON inválido = sem sugestão (segue o registro guiado)', async () => {
  const falha = await interpretarComLlm('frase', [], { chamar: async () => { throw new Error('timeout'); } });
  assert.equal(falha, null);
  const ok = await interpretarComLlm('gastei uns quatrocentos no mercado', [{ nome: 'Mercado' }], {
    hoje: '2026-12-15',
    chamar: async ({ categorias }) => {
      assert.deepEqual(categorias, ['Mercado'], 'só os nomes das categorias vão para o LLM');
      return { tipo: 'saida', valor: 400, descricao: 'Mercado', categoria_sugerida: 'Mercado', data: '', confianca: 0.8 };
    },
  });
  assert.equal(ok.valor, 400);
  assert.equal(ok.diasAtras, 0);
});

test('sem a variável WESIA_LLM o fallback fica desligado', async () => {
  assert.equal(await interpretarComLlm('qualquer coisa'), null);
});
