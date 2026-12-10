import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diasDaFatura, dividirParcelas, faturaDaCompra } from '../src/services/fatura.js';
import { interpretarMensagem } from '../src/services/parser.js';

const nubank = { id: 'k1', nome: 'Nubank', dia_fechamento: 3, dia_vencimento: 10 };
const itau = { id: 'k2', nome: 'Itaú Black', dia_fechamento: 25, dia_vencimento: 5 };
const categorias = [{ id: 'c1', nome: 'Eletrônicos', tipo: 'saida' }, { id: 'c2', nome: 'Investimentos', tipo: 'investimento' }];

test('compra cai na fatura certa', () => {
  // fecha 3, vence 10: antes do fechamento é a deste mês; no dia do fechamento ou depois, a do próximo
  assert.deepEqual(faturaDaCompra({ ano: 2026, mes: 12, dia: 2 }, nubank), { ano: 2026, mes: 12 });
  assert.deepEqual(faturaDaCompra({ ano: 2026, mes: 12, dia: 3 }, nubank), { ano: 2027, mes: 1 });
  // fecha 25, vence 5: a fatura que fecha em dezembro vence em janeiro
  assert.deepEqual(faturaDaCompra({ ano: 2026, mes: 12, dia: 20 }, itau), { ano: 2027, mes: 1 });
  assert.deepEqual(faturaDaCompra({ ano: 2026, mes: 12, dia: 26 }, itau), { ano: 2027, mes: 2 });
  // fechamento 31 em fevereiro vira o último dia do mês
  const fim = { dia_fechamento: 31, dia_vencimento: 10 };
  assert.deepEqual(faturaDaCompra({ ano: 2027, mes: 2, dia: 28 }, fim), { ano: 2027, mes: 4 });
});

test('datas de fechamento e vencimento da fatura', () => {
  assert.deepEqual(diasDaFatura({ ano: 2027, mes: 1 }, itau), {
    fechamento: { ano: 2026, mes: 12, dia: 25 },
    vencimento: { ano: 2027, mes: 1, dia: 5 },
  });
  assert.deepEqual(diasDaFatura({ ano: 2027, mes: 2 }, { dia_fechamento: 31, dia_vencimento: 31 }).vencimento, { ano: 2027, mes: 2, dia: 28 });
});

test('parcelas somam o total, centavos na primeira', () => {
  assert.deepEqual(dividirParcelas(100, 3), [33.34, 33.33, 33.33]);
  assert.deepEqual(dividirParcelas(1200, 10), Array(10).fill(120));
  assert.equal(dividirParcelas(99.99, 7).reduce((s, v) => Math.round((s + v) * 100) / 100, 0), 99.99);
});

test('chat: compra parcelada no cartão', () => {
  const r = interpretarMensagem('gastei 1200 celular no nubank em 10x', categorias, undefined, undefined, { cartoes: [nubank, itau] });
  assert.equal(r.tipo, 'saida');
  assert.equal(r.valor, 1200);
  assert.equal(r.descricao, 'Celular');
  assert.equal(r.parcelas, 10);
  assert.equal(r.cartao.id, 'k1');

  const s = interpretarMensagem('comprei tv 3000 no itau black parcelado em 5', categorias, undefined, undefined, { cartoes: [nubank, itau] });
  assert.equal(s.cartao.id, 'k2');
  assert.equal(s.parcelas, 5);
  assert.equal(s.valor, 3000);
  assert.equal(s.descricao, 'Tv');

  assert.equal(interpretarMensagem('gastei fone 300 em 3 vezes', categorias).parcelas, 3);
  assert.equal(interpretarMensagem('gastei fone 300 em 3 vezes', categorias).valor, 300);
  // "parcela" sem número é descrição (pagando a parcela de algo)
  const p = interpretarMensagem('paguei parcela carro 500', categorias);
  assert.equal(p.descricao, 'Parcela carro');
  assert.equal(p.parcelas, 1);
});

test('chat: "no cartão" sem dizer qual', () => {
  const um = interpretarMensagem('gastei mercado 50 no cartao', categorias, undefined, undefined, { cartoes: [nubank] });
  assert.equal(um.cartao.id, 'k1');
  assert.equal(um.descricao, 'Mercado');
  assert.ok(interpretarMensagem('gastei mercado 50 no credito', categorias, undefined, undefined, { cartoes: [nubank, itau] }).cartaoAmbiguo);
  assert.ok(interpretarMensagem('gastei mercado 50 no cartao', categorias).semCartao);
  // Cartão sem tipo: é gasto
  const net = interpretarMensagem('netflix 55 mensal no nubank', categorias, undefined, undefined, { cartoes: [nubank, itau] });
  assert.equal(net.tipo, 'saida');
  assert.equal(net.cartao.id, 'k1');
  assert.equal(net.recorrencia, 'mensal');
  assert.equal(net.descricao, 'Netflix');
  // Fora de gasto, o nome do cartão é só descrição
  assert.equal(interpretarMensagem('entrada nubank 50', categorias, undefined, undefined, { cartoes: [nubank] }).cartao, null);
});

test('chat: guardar dinheiro na meta', () => {
  const metas = [{ id: 'm1', nome: 'Viagem Japão' }];
  const r = interpretarMensagem('guardei 200 viagem japao', categorias, undefined, undefined, { metas });
  assert.equal(r.tipo, 'investimento');
  assert.equal(r.meta_id, 'm1');
  assert.equal(interpretarMensagem('investi 200 tesouro', categorias, undefined, undefined, { metas }).meta_id, null);
});
