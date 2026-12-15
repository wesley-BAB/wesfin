import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIANCA_ALTA, calcularConfianca, interpretarMensagem } from '../src/services/parser.js';
import { eventoDaPergunta, lerResposta, precisaConfirmar } from '../src/services/confirmacao.js';
import { VOCABULARIO_PADRAO } from '../src/services/robo-padrao.js';

const categorias = [
  { id: 'c1', nome: 'Mercado', tipo: 'saida' },
  { id: 'c2', nome: 'Salário', tipo: 'entrada' },
  { id: 'c3', nome: 'Lazer', tipo: 'saida' },
  { id: 'c4', nome: 'Investimentos', tipo: 'investimento' },
];

// ---------- Fase 2: confiança ----------

test('confiança alta: tipo no início, valor plausível, categoria conhecida', () => {
  const r = interpretarMensagem('Saida Mercado 120', categorias);
  assert.ok(r.confianca >= CONFIANCA_ALTA, `${r.confianca}`);
  assert.equal(r.ambiguidade, null);
  assert.ok(interpretarMensagem('Saida Mercado 120 ontem', categorias).confianca > r.confianca, 'data explícita soma');
  assert.equal(interpretarMensagem('Entrada Salário 3500', categorias).confianca >= CONFIANCA_ALTA, true);
});

test('confiança cai com valor fora do comum e com categoria desconhecida', () => {
  const grande = interpretarMensagem('Saida Mercado 15000', categorias);
  assert.ok(grande.confianca < CONFIANCA_ALTA, `${grande.confianca}`);
  const semCategoria = interpretarMensagem('Saida Pizzaria 60', categorias);
  assert.ok(semCategoria.confianca < interpretarMensagem('Saida Mercado 60', categorias).confianca);
  // Salário alto é comum: o limite de entrada é maior.
  assert.ok(interpretarMensagem('Entrada Salário 15000', categorias).confianca >= CONFIANCA_ALTA);
});

test('categoria pelo histórico vale menos que pelo nome', () => {
  const sinais = interpretarMensagem('Saida Pizzaria 60', categorias).sinais;
  const historico = calcularConfianca({ ...sinais, categoriaOrigem: 'historico' });
  const nome = calcularConfianca({ ...sinais, categoriaOrigem: 'nome' });
  assert.ok(historico < nome && historico >= CONFIANCA_ALTA);
});

test('ambiguidade: dois valores, dois tipos ou duas categorias', () => {
  assert.equal(interpretarMensagem('Saida uber 99 25', categorias).ambiguidade, 'dois_valores');
  assert.equal(interpretarMensagem('Saida 2 pizzas 60', categorias).ambiguidade, null, 'quantidade pequena não é valor');
  assert.equal(interpretarMensagem('paguei a entrada do carro 5000', categorias).ambiguidade, 'dois_tipos');
  assert.equal(interpretarMensagem('Saida mercado lazer 50', categorias).ambiguidade, 'duas_categorias');
});

test('frase incompleta também tem confiança (vai para a fila)', () => {
  const r = interpretarMensagem('pizza 50', categorias);
  assert.ok(r.erro);
  assert.ok(r.confianca > 0 && r.confianca < 0.5);
});

// ---------- Fase 2: confirmação Sim/Não ----------

test('confirma antes de gravar só quando precisa', () => {
  const alta = interpretarMensagem('Saida Mercado 120', categorias);
  assert.equal(precisaConfirmar(alta), false, 'alta grava direto');
  const grande = interpretarMensagem('Saida Mercado 15000', categorias);
  assert.equal(precisaConfirmar(grande), true, 'média pergunta');
  assert.equal(precisaConfirmar(interpretarMensagem('Saida mercado lazer 50', categorias)), true, 'ambígua pergunta');
  assert.equal(precisaConfirmar(grande, { confirmacao: 'sim' }), false, 'depois do Sim grava');
  assert.equal(precisaConfirmar(grande, { categoriaId: 'c1' }), false, 'categoria escolhida no botão grava');
  assert.equal(precisaConfirmar({ ...grande, categoria_id: null }), false, 'sem categoria, a pergunta é a de criar');
});

test('lê Sim/Não do botão ou digitado; outra coisa não é resposta', () => {
  assert.equal(lerResposta(VOCABULARIO_PADRAO, { resposta: true }, 'qualquer'), true);
  assert.equal(lerResposta(VOCABULARIO_PADRAO, { resposta: false }, 'sim'), false, 'o botão manda');
  assert.equal(lerResposta(VOCABULARIO_PADRAO, {}, 'Sim.'), true);
  assert.equal(lerResposta(VOCABULARIO_PADRAO, {}, 'não'), false);
  assert.equal(lerResposta(VOCABULARIO_PADRAO, {}, 'saida pizza 50'), null);
});

test('o desfecho vai para o evento certo da fila', () => {
  assert.equal(eventoDaPergunta({ confirmar: true }), 'ambiguidade');
  assert.equal(eventoDaPergunta({ confirmar: true, sugestao_id: 'x' }), 'nao_entendi');
  assert.equal(eventoDaPergunta({ correcao: true }), 'correcao_ortografica');
  assert.equal(eventoDaPergunta({}), 'categoria_desconhecida');
});
