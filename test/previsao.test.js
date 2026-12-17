import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  avaliarFaturas, avaliarGasto, avaliarMetas, calcularFechamento, compararCategorias, foraDoPadrao, lerPergunta,
  limitesDosCartoes, montarAlertas, textoFechamento, textoPorDia, textoPossoGastar,
} from '../src/services/previsao.js';

// Cenário: 10/12/2026 (dezembro tem 31 dias, faltam 21 depois de hoje).
const HOJE = { ano: 2026, mes: 12, dia: 10 };
const MES = [
  { tipo: 'entrada', valor: 5000, status: 'pago' },
  { tipo: 'entrada', valor: 1000, status: 'a_pagar' },
  { tipo: 'saida', valor: 1200, status: 'pago', recorrencia_id: 'r1' }, // aluguel
  { tipo: 'saida', valor: 300, status: 'a_pagar', recorrencia_id: 'r2' }, // luz, dia 20
  { tipo: 'saida', valor: 400, status: 'pago' }, // mercado
  { tipo: 'investimento', valor: 500, status: 'pago' },
];
// 30 dias de histórico com R$ 50/dia de gasto variável (+ uma conta mensal que não entra na média).
const HISTORICO = [...Array.from({ length: 30 }, () => ({ tipo: 'saida', valor: 50 })), { tipo: 'saida', valor: 999, recorrencia_id: 'r1' }, { tipo: 'saida', valor: 777, compra_id: 'c1' }];

test('fechamento do mês: entradas previstas − saídas lançadas − investimentos − gasto variável previsto', () => {
  const f = calcularFechamento({ mes: MES, hoje: HOJE, diasMes: 31, historico: HISTORICO, diasComHistorico: 30 });
  assert.equal(f.entradas, 6000);
  assert.equal(f.saidas, 1900);
  assert.equal(f.investimentos, 500);
  assert.equal(f.disponivel, 3600);
  assert.equal(f.mediaDiaria, 50, 'conta mensal e parcela não entram na média');
  assert.equal(f.diasDepoisDeHoje, 21);
  assert.equal(f.projecaoVariavel, 1050);
  assert.equal(f.saldoPrevisto, 2550);
  assert.equal(f.porDia, 163.64, '3600 ÷ 22 dias (com hoje)');
  const texto = textoFechamento({ fechamento: f });
  assert.match(texto, /R\$\s2\.550,00/);
  assert.match(texto, /R\$\s50,00\/dia × 21 dias/);
});

test('pouco histórico: sem média, sem projeção, e o texto explica', () => {
  const f = calcularFechamento({ mes: MES, hoje: HOJE, diasMes: 31, historico: HISTORICO.slice(0, 5), diasComHistorico: 5 });
  assert.equal(f.mediaDiaria, null);
  assert.equal(f.projecaoVariavel, 0);
  assert.equal(f.saldoPrevisto, 3600);
  assert.match(textoFechamento({ fechamento: f }), /pelo menos 14 dias/);
  const vazio = calcularFechamento({ mes: [{ tipo: 'saida', valor: 100, status: 'pago' }], hoje: HOJE, diasMes: 31, historico: [], diasComHistorico: 0 });
  assert.equal(vazio.porDia, 0);
  assert.match(textoPorDia({ fechamento: vazio }), /não sobra nada/);
});

test('"posso gastar X hoje?": sim, com cuidado ou não, sempre com os números', () => {
  const f = calcularFechamento({ mes: MES, hoje: HOJE, diasMes: 31, historico: HISTORICO, diasComHistorico: 30 });
  assert.equal(avaliarGasto(100, f).resposta, 'sim');
  assert.equal(avaliarGasto(500, f).resposta, 'cuidado');
  assert.equal(avaliarGasto(4000, f).resposta, 'nao');
  assert.equal(avaliarGasto(500, f).porDiaDepois, 147.62, '(3600 − 500) ÷ 21');
  assert.match(textoPossoGastar(200, { fechamento: f }), /^Pode, mas com cuidado/);
  assert.match(textoPossoGastar(4000, { fechamento: f }), /^Melhor não.*-R\$\s400,00/s);
  assert.match(textoPossoGastar(100, { fechamento: f }), /seguro por dia: R\$\s163,64/);
});

test('perguntas do chat: com acento, pontuação e valor', () => {
  assert.deepEqual(lerPergunta('Como vou fechar o mês?'), { tipo: 'previsao' });
  assert.deepEqual(lerPergunta('quanto posso gastar por dia?'), { tipo: 'gasto_diario' });
  assert.deepEqual(lerPergunta('Minha fatura está alta?'), { tipo: 'fatura_alta' });
  assert.deepEqual(lerPergunta('vou bater minha meta?'), { tipo: 'meta_ritmo' });
  assert.deepEqual(lerPergunta('alertas'), { tipo: 'alertas' });
  assert.deepEqual(lerPergunta('Posso gastar R$ 200 hoje?'), { tipo: 'posso_gastar', valor: 200 });
  assert.deepEqual(lerPergunta('posso gastar 1.250,50 no mercado?'), { tipo: 'posso_gastar', valor: 1250.5 });
  assert.equal(lerPergunta('posso gastar?'), null);
  assert.equal(lerPergunta('Saida mercado 200'), null, 'lançamento continua sendo lançamento');
  assert.equal(lerPergunta('gastei 200 hoje'), null);
  // Vocabulário do banco manda (frase nova ensinada no /admin).
  assert.deepEqual(lerPergunta('sobra quanto?', { previsao: ['sobra quanto'] }), { tipo: 'previsao' });
});

test('limite do cartão comprometido e fatura alta contra a média das 3 anteriores', () => {
  const limites = limitesDosCartoes([
    { id: 'a', nome: 'Nubank', limite: 2000, usado: 1700 },
    { id: 'b', nome: 'Inter', limite: 5000, usado: 1000 },
    { id: 'c', nome: 'Sem limite', limite: null, usado: 300 },
  ]);
  assert.deepEqual(limites.map((l) => [l.nome, l.percentual, l.alerta]), [['Nubank', 0.85, true], ['Inter', 0.2, false]]);

  const cartao = (id, total) => ({ id, nome: id, atual: { competencia: '2026-12-01', total, vencimento: '2026-12-15T12:00:00-03:00', fechamento: '2026-12-08T12:00:00-03:00' } });
  const totais = { alta: { '2026-09-01': 500, '2026-10-01': 600, '2026-11-01': 700, '2026-08-01': 5000 }, normal: { '2026-11-01': 600 } };
  const [alta, normal, nova] = avaliarFaturas([cartao('alta', 900), cartao('normal', 650), cartao('nova', 300)], totais);
  assert.deepEqual([alta.media, alta.meses, alta.alta, alta.diferenca], [600, 3, true, 300], 'agosto (4ª anterior) fica de fora');
  assert.equal(normal.alta, false, '650 contra 600: dentro do normal');
  assert.equal(nova.media, null);
});

test('metas: ritmo necessário até o prazo e data estimada no ritmo atual', () => {
  const metas = [
    { id: 'm1', nome: 'Viagem', valor_alvo: 10000, guardado: 4000, falta: 6000, prazo: '2027-06-30', concluida: false },
    { id: 'm2', nome: 'Reserva', valor_alvo: 3000, guardado: 0, falta: 3000, prazo: null, concluida: false },
    { id: 'm3', nome: 'Antiga', valor_alvo: 1000, guardado: 100, falta: 900, prazo: '2026-11-30', concluida: false },
    { id: 'm4', nome: 'Pronta', valor_alvo: 100, guardado: 100, falta: 0, prazo: null, concluida: true },
  ];
  const [viagem, reserva, antiga, ...resto] = avaliarMetas(metas, { m1: 2400, m2: 3600 }, HOJE);
  assert.equal(resto.length, 0, 'meta concluída não entra');
  assert.deepEqual([viagem.mesesAtePrazo, viagem.necessario, viagem.ritmo, viagem.vaiBater, viagem.estimada], [6, 1000, 800, false, '2027-08']);
  assert.deepEqual([reserva.ritmo, reserva.vaiBater, reserva.estimada], [1200, null, '2027-03']);
  assert.equal(antiga.prazoPassou, true);
  assert.equal(antiga.vaiBater, false);
  assert.equal(avaliarMetas([metas[0]], { m1: 3600 }, HOJE)[0].vaiBater, true, 'R$ 1.200/mês bate R$ 1.000/mês');
});

test('categorias contra o mesmo período do mês anterior e gasto fora do padrão', () => {
  const cat = (nome) => ({ nome });
  const cats = compararCategorias(
    [{ valor: 600, categoria: cat('Mercado') }, { valor: 110, categoria: cat('Lazer') }, { valor: 80, categoria: null }],
    [{ valor: 400, categoria: cat('Mercado') }, { valor: 100, categoria: cat('Lazer') }],
  );
  assert.deepEqual(cats.map((c) => [c.nome, c.diferenca, c.aumento]), [['Mercado', 200, true], ['Sem categoria', 80, false], ['Lazer', 10, false]]);

  const historico = [90, 100, 110, 95, 105, 100].map((valor) => ({ tipo: 'saida', valor, categoria_id: 'rest' }));
  const mes = [
    { id: 't1', tipo: 'saida', valor: 480, categoria_id: 'rest', categoria: cat('Restaurantes'), descricao: 'Churrascaria', data_local: '2026-12-05' },
    { id: 't2', tipo: 'saida', valor: 250, categoria_id: 'rest', categoria: cat('Restaurantes'), descricao: 'Pizza', data_local: '2026-12-06' },
    { id: 't3', tipo: 'saida', valor: 900, categoria_id: 'rest', recorrencia_id: 'r', categoria: cat('Restaurantes'), descricao: 'Mensal', data_local: '2026-12-07' },
    { id: 't4', tipo: 'saida', valor: 900, categoria_id: 'nova', categoria: cat('Nova'), descricao: 'Sem histórico', data_local: '2026-12-07' },
  ];
  const fora = foraDoPadrao(mes, historico);
  assert.deepEqual(fora.map((g) => [g.id, g.media, g.vezes, g.lancamentos]), [['t1', 100, 4.8, 6]]);

  const fechamento = calcularFechamento({ mes: [{ tipo: 'saida', valor: 5000, status: 'pago' }], hoje: HOJE, diasMes: 31, historico: [], diasComHistorico: 0 });
  const alertas = montarAlertas({
    fechamento,
    limites: [{ nome: 'Nubank', percentual: 1.05, usado: 2100, limite: 2000, alerta: true }],
    faturas: [],
    categorias: cats,
    fora,
    lembretes: [{ tipo: 'conta', descricao: 'Luz', valor: 180, vencimento_local: '2026-12-11', dias: 1, atrasado: false }],
  });
  assert.deepEqual(alertas.map((a) => a.tipo), ['fechamento', 'limite', 'vencimento', 'fora_do_padrao', 'categoria']);
  assert.match(alertas.find((a) => a.tipo === 'fora_do_padrao').motivo, /4,8× a sua média.*R\$\s100,00 em 6 lançamentos/);
  assert.match(alertas.find((a) => a.tipo === 'vencimento').titulo, /Luz vence amanhã/);
  assert.ok(alertas.every((a) => /\d/.test(a.motivo)), 'todo alerta mostra números');
});
