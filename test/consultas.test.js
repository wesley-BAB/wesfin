import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretarConsulta } from '../src/services/consultas.js';
import { VOCABULARIO_PADRAO as V } from '../src/services/robo-padrao.js';

const hoje = { ano: 2026, mes: 12 };
const ler = (texto, h = hoje) => interpretarConsulta(texto, V, h);

test('relatório do mês pedido', () => {
  assert.deepEqual(ler('Gerar relatório de dezembro'), {
    acao: 'relatorio', tipo: null, periodo: { ano: 2026, mes: 12, meses: 1, rotulo: 'dezembro de 2026' },
  });
  assert.equal(ler('relatorio').periodo.mes, 12); // sem período: mês atual
  assert.equal(ler('resumo de março').periodo.mes, 3);
  assert.equal(ler('relatório do mês passado').periodo.mes, 11);
  // em janeiro, "dezembro" é o do ano passado
  assert.equal(ler('relatório de dezembro', { ano: 2027, mes: 1 }).periodo.ano, 2026);
  assert.equal(ler('relatorio de dezembro de 2024').periodo.ano, 2024);
});

test('relatório anual', () => {
  assert.deepEqual(ler('gerar relatório anual').periodo, { ano: 2026, mes: 1, meses: 12, rotulo: '2026 (até dezembro)' });
  assert.deepEqual(ler('relatório anual', { ano: 2026, mes: 4 }).periodo.meses, 4); // só até o mês atual
  assert.deepEqual(ler('relatorio de 2025').periodo, { ano: 2025, mes: 1, meses: 12, rotulo: '2025' });
  assert.equal(ler('relatório do ano passado').periodo.ano, 2025);
});

test('lista por tipo', () => {
  assert.deepEqual(ler('mostrar entradas de dezembro'), {
    acao: 'listar', tipo: 'entrada', periodo: { ano: 2026, mes: 12, meses: 1, rotulo: 'dezembro de 2026' },
  });
  assert.equal(ler('quais foram meus gastos de novembro').tipo, 'saida');
  assert.equal(ler('gastos do mês passado').acao, 'listar'); // tipo + período já basta
  assert.equal(ler('relatório de investimentos do ano').acao, 'listar');
  assert.equal(ler('mostrar dezembro').tipo, null);
});

test('escrito errado', () => {
  assert.equal(ler('relatorio de dezenbro').periodo.mes, 12);
  assert.equal(ler('relatoro de novembro').acao, 'relatorio');
  assert.equal(ler('mostar entradas de outubro').acao, 'listar');
});

test('lançamento não é consulta', () => {
  assert.equal(ler('gasto mercado 50'), null);
  assert.equal(ler('saida ver filme 30'), null);
  assert.equal(ler('gasto monster'), null);
  assert.equal(ler('Saida Futebol 50 dezembro'), null);
  assert.equal(ler('pão e leite'), null);
});
