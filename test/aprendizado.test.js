import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { eventoDoErro, montarItemFila, normalizarFrase } from '../src/services/aprendizado.js';
import { candidatasAPromocao, montarVocabulario } from '../src/services/robo.js';
import { interpretarMensagem } from '../src/services/parser.js';
import { VOCABULARIO_PADRAO } from '../src/services/robo-padrao.js';

// ---------- Fase 1: fila ----------

test('fila: frases iguais a menos de acento, maiúsculas, pontuação e números viram a mesma chave', () => {
  const chave = normalizarFrase('Gastei 50 no XPTO!');
  assert.equal(chave, 'gastei {n} no xpto');
  assert.equal(normalizarFrase('gastei 32,90 no xptó'), chave);
  assert.equal(normalizarFrase('  GASTEI   R$1.200,50  no xpto. '), chave);
  assert.notEqual(normalizarFrase('recebi 50 no xpto'), chave);
});

test('fila: evento escolhido pelo que o parser conseguiu ler', () => {
  assert.equal(eventoDoErro({ tipo: null, valor: null }), 'nao_entendi');
  assert.equal(eventoDoErro({ tipo: null, valor: 50 }), 'faltou_tipo');
  assert.equal(eventoDoErro({ tipo: 'saida', valor: null }), 'faltou_valor');
  assert.equal(eventoDoErro({ tipo: 'saida', valor: 50, descricao: null }), 'faltou_descricao');
});

test('fila: item montado limpa a interpretação e recusa evento desconhecido', () => {
  const item = montarItemFila({ frase: ' gatei 50 pizza ', tipoEvento: 'correcao_ortografica', parcial: { tipo: 'saida', valor: 50, lixo: 1, data: null }, significado: 'tipo_saida', palavra: 'Gatei' });
  assert.deepEqual(item.p_parcial, { tipo: 'saida', valor: 50 });
  assert.equal(item.p_frase, 'gatei 50 pizza');
  assert.equal(item.p_normalizada, 'gatei {n} pizza');
  assert.equal(item.p_palavra, 'gatei');
  assert.throws(() => montarItemFila({ frase: 'x', tipoEvento: 'qualquer' }));
});

// Usa a função do banco de verdade, numa transação desfeita no fim (nada fica gravado).
test('fila no banco: deduplica pendentes, soma ocorrências e desfechos', { skip: !process.env.DATABASE_URL && 'sem DATABASE_URL' }, async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await db.connect();
  try {
    await db.query('begin');
    const registrar = (frase) => {
      const i = montarItemFila({ frase, tipoEvento: 'nao_entendi', parcial: { valor: 50 } });
      return db.query('select public.robo_fila_registrar($1, $2, $3, $4, $5, $6, $7) as id', [i.p_usuario, i.p_frase, i.p_normalizada, i.p_tipo, i.p_parcial, i.p_significado, i.p_palavra]);
    };
    const frase = `teste fila ${Date.now()} 50`;
    const a = (await registrar(frase)).rows[0].id;
    const b = (await registrar(frase.replace(' 50', ' 70,00').toUpperCase())).rows[0].id;
    assert.equal(a, b, 'mesma frase normalizada = mesmo item');
    let linha = (await db.query('select * from public.robo_fila where id = $1', [a])).rows[0];
    assert.equal(linha.ocorrencias, 2);
    assert.equal(linha.frase_original, frase, 'guarda a primeira forma');

    await db.query('select public.robo_fila_desfecho($1, $2, true)', [normalizarFrase(frase), 'nao_entendi']);
    await db.query('select public.robo_fila_desfecho($1, $2, false)', [normalizarFrase(frase), 'nao_entendi']);
    linha = (await db.query('select * from public.robo_fila where id = $1', [a])).rows[0];
    assert.equal(linha.confirmacoes, 1);
    assert.equal(linha.negacoes, 1);

    // Revisada, a frase volta como item novo (a deduplicação vale só para pendentes).
    await db.query(`update public.robo_fila set status = 'rejeitada' where id = $1`, [a]);
    const c = (await registrar(frase)).rows[0].id;
    assert.notEqual(c, a);
  } finally {
    await db.query('rollback');
    await db.end();
  }
});

// ---------- Fase 3: vocabulário por usuário e promoção ----------

test('vocabulário: mescla globais com as do usuário, sem repetir', () => {
  const globais = [{ significado: 'tipo_saida', palavra: 'gastei' }, { significado: 'sim', palavra: 'sim' }];
  const doUsuario = [{ significado: 'tipo_saida', palavra: 'Torrei' }, { significado: 'tipo_saida', palavra: 'gastei' }];
  const vocab = montarVocabulario(globais, doUsuario);
  assert.deepEqual(vocab.tipo_saida, ['gastei', 'torrei']);
  assert.deepEqual(montarVocabulario(globais).tipo_saida, ['gastei'], 'outro usuário não vê "torrei"');

  const comUsuario = { ...VOCABULARIO_PADRAO, tipo_saida: [...VOCABULARIO_PADRAO.tipo_saida, 'torrei'] };
  assert.equal(interpretarMensagem('torrei pizza 50', [], comUsuario).tipo, 'saida');
  assert.ok(interpretarMensagem('torrei pizza 50', [], VOCABULARIO_PADRAO).erro);
});

test('promoção: 3+ usuários distintos com o mesmo significado, e só se ainda não for global', () => {
  const p = (usuario_id, palavra, significado = 'tipo_saida') => ({ usuario_id, palavra, significado });
  const doUsuarios = [
    p('u1', 'torrei'), p('u2', 'torrei'), p('u3', 'Torrei'), p('u3', 'torrei'),
    p('u1', 'gatei'), p('u2', 'gatei'),
    p('u1', 'xis', 'tipo_entrada'), p('u2', 'xis', 'tipo_entrada'), p('u3', 'xis', 'tipo_saida'),
    p('u1', 'paguei'), p('u2', 'paguei'), p('u3', 'paguei'),
  ];
  const globais = [{ significado: 'tipo_saida', palavra: 'paguei' }];
  assert.deepEqual(candidatasAPromocao(doUsuarios, globais), [{ significado: 'tipo_saida', palavra: 'torrei', usuarios: 3 }]);
  assert.equal(candidatasAPromocao(doUsuarios, globais, 2).length, 3);
});
