import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretarMensagem } from '../src/services/parser.js';
import { VOCABULARIO_PADRAO } from '../src/services/robo-padrao.js';
import { escoposDoVocabulario, montarVocabulario } from '../src/services/robo.js';
import { CONFIG_PADRAO, mesclarConfig, validarConfig } from '../src/services/wesia-config.js';
import {
  acertou, alteracoesDe, anonimizar, classificarSinais, esperadoDoEvento, eventosDeRevisao, faixaDe, montarEvento, parecePessoal,
} from '../src/services/wesia-eventos.js';
import { avaliarConfianca, calibracao, decidirAcao, explicarDuvida } from '../src/services/wesia-confianca.js';
import { avaliarCriterios, avaliarQuarentena, proximoEstado } from '../src/services/wesia-candidatos.js';
import { FRASES_DOURADAS } from '../src/services/wesia-dourado.js';
import { casosDeRegressao, interpretarFrase, pontuar, simular } from '../src/services/wesia-simulacao.js';
import { avaliarModelo, classificar, exemplosDeTipo, tokensDaFrase, treinar } from '../src/services/wesia-classificador.js';
import { detectarComando } from '../src/services/wesia-comandos.js';
import { alertaFaturaRenda, alertasDeHabitos, detectarHabitos } from '../src/services/wesia-habitos.js';

const V = VOCABULARIO_PADRAO;
const categorias = [
  { id: 'c1', nome: 'Alimentação', tipo: 'saida' },
  { id: 'c2', nome: 'Salário', tipo: 'entrada' },
  { id: 'c3', nome: 'Lazer', tipo: 'saida' },
  { id: 'c4', nome: 'Extra', tipo: 'entrada' },
];
const HOJE = { ano: 2026, mes: 12, dia: 17 };

// ---------- Fase 1: eventos, dados pessoais e sinais ----------

test('dado pessoal: nome, documento, telefone, e-mail, chave e link nunca vão para o global', () => {
  for (const frase of ['pix pro João 50', 'transferi para Carla 200', 'paguei 50 cpf 123.456.789-00', 'recebi 20 do 11 98765-4321',
    'mandei 30 pra ana', 'pix fulano@email.com 10', 'paguei 30 https://x.com', 'conta 12345678 deposito 40']) {
    assert.ok(parecePessoal(frase), frase);
    assert.equal(anonimizar(frase), null, frase);
  }
  for (const frase of ['gastei 50 no mercado', 'Saida Futebol 50', 'recebi 3.500 de salário', 'paguei boleto da luz 180']) {
    assert.ok(!parecePessoal(frase), frase);
  }
  assert.equal(anonimizar('Gastei R$ 32,90 no iFood!'), 'gastei r$ 32,90 no ifood');
});

test('evento: guarda o mínimo, sem frase global quando é pessoal, e com a faixa de confiança', () => {
  const lido = interpretarMensagem('gastei 50 no lazer', categorias);
  const e = montarEvento({ usuarioId: 'u1', frase: 'gastei 50 no lazer', lido, extra: { categoria: 'Lazer' }, acao: 'gravou' });
  assert.equal(e.frase_anonima, 'gastei 50 no lazer');
  assert.equal(e.pessoal, false);
  assert.deepEqual(e.interpretacao, { tipo: 'saida', valor: 50, dias_atras: 0, categoria_id: 'c3', categoria: 'Lazer', categoria_origem: 'nome', status: 'pago' });
  assert.equal(e.faixa, faixaDe(lido.confianca));
  const p = montarEvento({ usuarioId: 'u1', frase: 'pix pro João 50', acao: 'nao_entendeu' });
  assert.equal(p.pessoal, true);
  assert.equal(p.frase_anonima, null);
  assert.throws(() => montarEvento({ usuarioId: 'u1', acao: 'qualquer' }), /ação inválida/);
  assert.throws(() => montarEvento({ usuarioId: 'u1', origem: 'whatsapp', acao: 'gravou' }), /origem inválida/);
});

test('sinais: confirmar é positivo; editar categoria é -1 na sugerida e +1 na escolhida; editar tipo é -1 nas palavras de tipo', () => {
  const evento = { interpretacao: { tipo: 'saida', categoria_id: 'c3' }, regras: [{ chave: 'tipo_saida|gastei' }, { chave: 'ontem|ontem' }] };
  assert.deepEqual(classificarSinais(evento, 'confirmou'), [
    { alvo: 'regra', chave: 'tipo_saida|gastei', sinal: 1 }, { alvo: 'regra', chave: 'ontem|ontem', sinal: 1 },
    { alvo: 'categoria', chave: 'c3', sinal: 1 }, { alvo: 'tipo', chave: 'saida', sinal: 1 },
  ]);
  const cat = classificarSinais(evento, 'editou', [{ campo: 'categoria_id', antes: 'c3', depois: 'c1' }]);
  assert.ok(cat.some((s) => s.alvo === 'categoria' && s.chave === 'c3' && s.sinal === -1));
  assert.ok(cat.some((s) => s.alvo === 'categoria' && s.chave === 'c1' && s.sinal === 1));
  assert.ok(cat.some((s) => s.chave === 'tipo_saida|gastei' && s.sinal === 1), 'tipo não mudou: a palavra de tipo acertou');
  const tipo = classificarSinais(evento, 'editou', [{ campo: 'tipo', antes: 'saida', depois: 'entrada' }]);
  assert.ok(tipo.some((s) => s.chave === 'tipo_saida|gastei' && s.sinal === -1));
  assert.ok(tipo.some((s) => s.alvo === 'tipo' && s.chave === 'saida' && s.sinal === -1));
  const data = classificarSinais(evento, 'editou', [{ campo: 'data', antes: 'x', depois: 'y' }]);
  assert.ok(data.some((s) => s.chave === 'ontem|ontem' && s.sinal === -1));
});

test('sinais: desfazer/apagar logo depois = provável erro (-0,5); apagar bem depois = neutro', () => {
  const evento = { interpretacao: { tipo: 'saida' }, regras: [{ chave: 'tipo_saida|gastei' }] };
  assert.deepEqual(classificarSinais(evento, 'desfez', [], { minutos: 1 }), [{ alvo: 'regra', chave: 'tipo_saida|gastei', sinal: -0.5 }, { alvo: 'tipo', chave: 'saida', sinal: -0.5 }]);
  assert.equal(classificarSinais(evento, 'apagou', [], { minutos: 3, janela: 10 }).length, 2);
  assert.deepEqual(classificarSinais(evento, 'apagou', [], { minutos: 60 * 24, janela: 10 }), []);
  assert.equal(acertou('apagou', [], { minutos: 600, janela: 10 }), null);
  assert.equal(acertou('apagou', [], { minutos: 2, janela: 10 }), false);
  assert.equal(acertou('editou', [{ campo: 'descricao' }]), true, 'só a descrição: a leitura acertou');
  assert.equal(acertou('editou', [{ campo: 'valor' }]), false);
  assert.equal(acertou('ignorou'), true);
  assert.equal(acertou('negou'), false);
});

test('alterações: antes/depois só onde ensina; descrição só como "mudou"', () => {
  const a = alteracoesDe({ descricao: { de: 'Padaria do João', para: 'Padaria' }, categoria_id: { de: 'c1', para: 'c3' }, atualizado_em: { de: 1, para: 2 } });
  assert.deepEqual(a, [{ campo: 'descricao' }, { campo: 'categoria_id', antes: 'c1', depois: 'c3' }]);
});

test('regressão: o esperado já vem corrigido pelas edições', () => {
  const e = { interpretacao: { tipo: 'saida', valor: 50, dias_atras: 0, categoria: 'Lazer', status: 'pago' } };
  assert.deepEqual(esperadoDoEvento(e), { tipo: 'saida', valor: 50, dias_atras: 0, status: 'pago', categoria: 'Lazer' });
  assert.deepEqual(esperadoDoEvento(e, [{ campo: 'tipo', antes: 'saida', depois: 'entrada' }, { campo: 'categoria_id' }]), { tipo: 'entrada', valor: 50, dias_atras: 0, status: 'pago' });
  assert.deepEqual(esperadoDoEvento({ interpretacao: { comando: 'saldo' } }), { comando: 'saldo' });
  assert.equal(esperadoDoEvento({ interpretacao: { tipo: 'saida' } }), null, 'incompleto não vira caso');
});

test('importação: um evento por item, confirmado ou editado, sem descrição', () => {
  const linhas = eventosDeRevisao({
    usuarioId: 'u1', contaId: 'k1', origem: 'arquivo', ids: ['t1', 't2'],
    itens: [
      { tipo: 'saida', valor: 10, data: '2026-12-01', descricao: 'Padaria', categoria_id: 'c1', categoria_sugerida_id: 'c1', confianca: 0.92, original: { tipo: 'saida', valor: 10, data: '2026-12-01', descricao: 'Padaria' } },
      { tipo: 'saida', valor: 25, data: '2026-12-02', descricao: 'Bar', categoria_id: 'c3', categoria_sugerida_id: 'c1', confianca: 0.6, original: { tipo: 'saida', valor: 25, data: '2026-12-02', descricao: 'Bar' } },
    ],
  });
  assert.equal(linhas[0].resposta, 'confirmou');
  assert.equal(linhas[0].origem, 'importacao');
  assert.equal(linhas[0].transacao_id, 't1');
  assert.equal(linhas[1].resposta, 'editou');
  assert.deepEqual(linhas[1].alteracoes, [{ campo: 'categoria_id', antes: 'c1', depois: 'c3' }]);
  assert.ok(!JSON.stringify(linhas).includes('Padaria') && !JSON.stringify(linhas).includes('Bar'));
});

// ---------- Fase 2: aprendizado por usuário ----------

test('isolamento: o que um usuário ensinou não muda a leitura de outro', () => {
  const globais = [{ significado: 'tipo_saida', palavra: 'gastei' }, { significado: 'tipo_entrada', palavra: 'recebi' }];
  const ana = [{ significado: 'tipo_saida', palavra: 'torrei' }];
  const vocabAna = montarVocabulario(globais, ana);
  const vocabBia = montarVocabulario(globais, []);
  assert.equal(interpretarMensagem('torrei 50 no bar', [], vocabAna).tipo, 'saida');
  assert.ok(interpretarMensagem('torrei 50 no bar', [], vocabBia).erro, 'para a Bia "torrei" continua desconhecida');
  assert.equal(escoposDoVocabulario(globais, ana).get('tipo_saida|torrei'), 'usuario');
  assert.equal(escoposDoVocabulario(globais, ana).get('tipo_saida|gastei'), 'global');
});

test('conflito entre global e individual: vale a preferência do usuário', () => {
  const globais = [{ significado: 'tipo_saida', palavra: 'pix' }, { significado: 'tipo_entrada', palavra: 'recebi' }];
  const vocab = montarVocabulario(globais, [{ significado: 'tipo_entrada', palavra: 'pix' }]);
  assert.ok(!vocab.tipo_saida?.includes('pix'));
  assert.ok(vocab.tipo_entrada.includes('pix'));
  assert.equal(interpretarMensagem('pix 50 aluguel', [], vocab).tipo, 'entrada');
  assert.equal(interpretarMensagem('pix 50 aluguel', [], montarVocabulario(globais)).tipo, 'saida', 'para os outros segue a global');
});

// ---------- Fase 3: confiança calibrada e política de ação ----------

test('confiança explicável: cada motivo com o efeito; a soma bate com o valor', () => {
  const lido = interpretarMensagem('gastei 50 no lazer ontem', categorias);
  const a = avaliarConfianca(lido);
  assert.ok(a.motivos.find((m) => m.codigo === 'tipo_inicio').texto.includes('"gastei"'));
  assert.ok(a.motivos.some((m) => m.codigo === 'categoria_nome'));
  assert.ok(a.motivos.some((m) => m.codigo === 'data'));
  assert.equal(a.valor, Math.min(1, Math.round(a.motivos.reduce((s, m) => s + m.efeito, 0) * 100) / 100));
  assert.equal(decidirAcao(a).acao, 'gravar');
});

test('política: alta grava, média confirma, baixa explica, conflito não grava (limites configuráveis)', () => {
  const config = CONFIG_PADRAO;
  assert.deepEqual(decidirAcao({ valor: 0.8, motivos: [] }, config), { acao: 'gravar', nivel: 'alta' });
  assert.deepEqual(decidirAcao({ valor: 0.79, motivos: [] }, config), { acao: 'confirmar', nivel: 'media', motivo: 'confianca_media' });
  assert.deepEqual(decidirAcao({ valor: 0.55, motivos: [] }, config), { acao: 'confirmar', nivel: 'media', motivo: 'confianca_media' });
  assert.deepEqual(decidirAcao({ valor: 0.54, motivos: [] }, config), { acao: 'confirmar', nivel: 'baixa', motivo: 'confianca_baixa' });
  assert.equal(decidirAcao({ valor: 0.99, conflito: 'x', motivos: [] }, config).acao, 'conflito');
  assert.equal(decidirAcao({ valor: 0.99, forcar: 'fora_do_padrao', motivos: [] }, config).motivo, 'fora_do_padrao');
  const exigente = mesclarConfig([{ chave: 'confianca', valor: { alta: 0.95 } }]);
  assert.equal(decidirAcao({ valor: 0.9, motivos: [] }, exigente).acao, 'confirmar');
});

test('conflito de tipos explica a dúvida com as duas palavras', () => {
  const lido = interpretarMensagem('paguei a entrada do carro 2000', categorias);
  const a = avaliarConfianca(lido);
  assert.equal(decidirAcao(a).acao, 'conflito');
  assert.match(explicarDuvida(a), /"paguei" \(saída\).*"entrada" \(entrada\)/);
});

test('histórico da palavra, voz e classificador mexem na confiança', () => {
  const lido = interpretarMensagem('gastei 50 no lazer', categorias);
  const base = avaliarConfianca(lido).valor;
  const ruim = avaliarConfianca(lido, { estatisticas: new Map([['tipo_saida|gastei', { acertos: 3, erros: 7 }]]) });
  assert.equal(ruim.forcar, 'regra_ruim');
  assert.ok(ruim.valor < base);
  assert.equal(decidirAcao(ruim).acao, 'confirmar');
  assert.ok(avaliarConfianca(lido, { origem: 'voz' }).valor < base);
  const discorda = avaliarConfianca(lido, { classificacao: { tipo: 'entrada', prob: 0.93 } });
  assert.equal(discorda.forcar, 'classificador');
  assert.equal(decidirAcao(discorda).acao, 'confirmar');
  const concorda = avaliarConfianca(lido, { classificacao: { tipo: 'saida', prob: 0.9 } });
  assert.ok(concorda.valor >= base);
  // Concordar não libera gravação direta: valor incomum continua pedindo confirmação.
  const grande = interpretarMensagem('gasto 15000 lazer', categorias);
  const comClassificador = avaliarConfianca(grande, { classificacao: { tipo: 'saida', prob: 0.99 } });
  assert.equal(comClassificador.valor, avaliarConfianca(grande).valor);
  assert.equal(decidirAcao(comClassificador).acao, 'confirmar');
  const fora = avaliarConfianca(lido, { foraDoPadrao: { media: 10, categoria: 'Lazer' } });
  assert.equal(decidirAcao(fora).motivo, 'fora_do_padrao');
});

test('calibração: previsto x acerto por faixa, ação e origem; só calibrada com eventos suficientes', () => {
  const ev = (confianca, resposta, extra = {}) => ({ confianca, resposta, acao: 'gravou', origem: 'chat', criado_em: '2026-12-01T10:00:00Z', resolvido_em: '2026-12-01T10:01:00Z', ...extra });
  const eventos = [
    ...Array.from({ length: 30 }, (_, i) => ev(0.92, i < 27 ? 'confirmou' : 'editou', i >= 27 ? { alteracoes: [{ campo: 'valor' }] } : {})),
    ev(0.65, 'negou', { acao: 'confirmar' }), ev(0.62, 'confirmou', { acao: 'confirmar', origem: 'voz' }),
    ev(0.9, 'apagou', { resolvido_em: '2026-12-03T10:00:00Z' }), // apagou dias depois: neutro, fica de fora
  ];
  const c = calibracao(eventos);
  const alta = c.por_faixa.find((f) => f.chave === '90-100');
  assert.deepEqual(alta, { chave: '90-100', eventos: 30, previsto: 0.92, acerto: 0.9, calibrada: true });
  const media = c.por_faixa.find((f) => f.chave === '60-70');
  assert.equal(media.eventos, 2);
  assert.equal(media.calibrada, false, 'poucos eventos: é só estimativa');
  assert.equal(c.por_origem.find((o) => o.chave === 'voz').eventos, 1);
  assert.equal(c.por_acao.find((o) => o.chave === 'confirmar').acerto, 0.5);
});

test('configuração: valida limites e não aceita média acima da alta', () => {
  assert.deepEqual(validarConfig({ confianca: { alta: 0.85 } }), { confianca: { alta: 0.85 } });
  assert.throws(() => validarConfig({ confianca: { alta: 2 } }), /entre/);
  assert.throws(() => validarConfig({ confianca: { media: 0.9, alta: 0.85 } }), /menor que a alta/);
  assert.throws(() => validarConfig({ promocao: { automatica: 'sim' } }), /sim ou não/);
  assert.throws(() => validarConfig({ hacker: { x: 1 } }), /Grupo desconhecido/);
  assert.equal(mesclarConfig([{ chave: 'promocao', valor: { minimo_usuarios: 5, inventado: 1 } }]).promocao.minimo_usuarios, 5);
});

// ---------- Fase 5: frases douradas e simulação ----------

test('suíte dourada: o parser atual acerta todas as frases (inclusive as perigosas)', () => {
  for (const f of FRASES_DOURADAS) {
    const lido = interpretarFrase(f.frase, V);
    const p = pontuar(lido, f.esperado);
    assert.equal(p.acertos, p.total, `${f.frase} -> ${JSON.stringify(lido)} esperado ${JSON.stringify(f.esperado)}`);
  }
  assert.ok(FRASES_DOURADAS.filter((f) => f.perigosa).length >= 20);
});

test('casos perigosos pedidos', () => {
  assert.equal(interpretarFrase('recebi um extra de 500', V).tipo, 'entrada');
  assert.equal(interpretarFrase('paguei o boleto de 400', V).status, 'pago');
  assert.equal(interpretarFrase('gastei 40', V).incompleto, true);
  assert.equal(interpretarFrase('oi, gastei 50 no mercado', V).tipo, 'saida');
  assert.equal(interpretarFrase('oi wesia, saldo por favor', V).comando, 'saldo');
  assert.equal(interpretarFrase('apliquei 2000 no tesouro direto', V).tipo, 'investimento', '2000 é valor, não ano');
  assert.equal(detectarComando('gastos de 2025', V, HOJE).comando, 'consulta');
  assert.equal(detectarComando('oi', V, HOJE).comando, 'ajuda', 'cumprimento sozinho continua sendo ajuda');
});

test('simulação bloqueia "boleto" como a pagar e "gastei" como palavra a ignorar; aprova uma gíria nova', () => {
  const casos = casosDeRegressao([]);
  const boleto = simular({ significado: 'pendente', palavra: 'boleto' }, casos, V);
  assert.equal(boleto.aprovado, false);
  assert.ok(boleto.perigosas_pioraram >= 1);
  assert.match(boleto.motivo, /perigosa/);
  assert.ok(boleto.exemplos.some((e) => e.frase === 'paguei o boleto de 400'));
  const gastei = simular({ significado: 'ignorar', palavra: 'gastei' }, casos, V);
  assert.equal(gastei.aprovado, false);
  const torrei = simular({ significado: 'tipo_saida', palavra: 'torrei' }, casos, V);
  assert.equal(torrei.aprovado, true);
  assert.equal(torrei.pioraram, 0);
  assert.equal(torrei.total, FRASES_DOURADAS.length);
});

test('simulação: limite de piora configurável e frases históricas só como contagem', () => {
  const historicas = [{ frase: 'torrei 50 no bar', esperado: { tipo: 'entrada', valor: 50 } }];
  const r = simular({ significado: 'tipo_saida', palavra: 'torrei' }, casosDeRegressao(historicas), V, { maximaPiora: 0 });
  assert.equal(r.historicas, 1);
  assert.equal(r.pioraram, 0, 'antes era incompleto (0 de 2), depois saída (1 de 2): melhorou');
  assert.equal(r.melhoraram, 1);
  assert.ok(!r.exemplos.some((e) => e.frase === 'torrei 50 no bar'), 'frase histórica não aparece no relatório');
});

// ---------- Fase 4: candidatos, promoção e quarentena ----------

const ctxBom = (extra = {}) => ({ usuarios: 3, acertos: 9, erros: 0, globais: [], categorias: ['Alimentação', 'Lazer', 'Extra', 'Apostas'], casos: casosDeRegressao([]), simulacao: { aprovado: true, melhoraram: 0, pioraram: 0, total: 60 }, ...extra });

test('promoção automática só com todos os critérios', () => {
  const c = { significado: 'tipo_saida', palavra: 'torrei' };
  const ok = avaliarCriterios(c, ctxBom());
  assert.equal(ok.aprovado, true, JSON.stringify(ok.criterios.filter((x) => !x.ok)));
  assert.equal(proximoEstado(c, ok, ctxBom()), 'promovido');
  assert.equal(proximoEstado({ ...c, bloqueado_auto: true }, ok, ctxBom()), 'candidato_global', 'revertida à mão: só pelo /admin');
  const poucos = avaliarCriterios(c, ctxBom({ usuarios: 2 }));
  assert.equal(proximoEstado(c, poucos, ctxBom({ usuarios: 2 })), 'individual');
  const correcoes = avaliarCriterios(c, ctxBom({ acertos: 9, erros: 2 }));
  assert.equal(correcoes.aprovado, false);
  assert.equal(proximoEstado(c, correcoes, ctxBom()), 'candidato_global');
  const semAuto = { ...ctxBom(), config: mesclarConfig([{ chave: 'promocao', valor: { automatica: false } }]) };
  assert.equal(proximoEstado(c, avaliarCriterios(c, semAuto), semAuto), 'candidato_global');
});

test('nunca promove: nome de pessoa, categoria como gatilho de tipo, palavra comum, oposto já global, simulação reprovada', () => {
  const falha = (c, ctx = ctxBom()) => avaliarCriterios(c, ctx).criterios.filter((x) => !x.ok).map((x) => x.codigo);
  assert.ok(falha({ significado: 'tipo_saida', palavra: 'joao' }).includes('sem_dado_pessoal'));
  assert.ok(falha({ significado: 'tipo_saida', palavra: '11987654321' }).includes('sem_dado_pessoal'));
  assert.ok(falha({ significado: 'tipo_saida', palavra: 'lazer' }).includes('nao_categoria'));
  assert.ok(falha({ significado: 'tipo_entrada', palavra: 'aposta' }).includes('nao_categoria'), '"Apostas" é categoria de alguém');
  assert.ok(falha({ significado: 'tipo_entrada', palavra: 'aposta' }, ctxBom({ categorias: [] })).includes('distintiva'), 'aposta aparece em frase de entrada e de saída');
  assert.ok(falha({ significado: 'tipo_saida', palavra: 'extra' }).includes('distintiva'));
  assert.ok(falha({ significado: 'tipo_entrada', palavra: 'torrei' }, ctxBom({ globais: [{ significado: 'tipo_saida', palavra: 'torrei' }] })).includes('sem_conflito'));
  assert.ok(falha({ significado: 'pendente', palavra: 'boleto' }, ctxBom({ simulacao: simular({ significado: 'pendente', palavra: 'boleto' }, casosDeRegressao([]), V) })).includes('simulacao'));
});

test('quarentena: precisão caiu ou conflito; poucos usos ainda não decidem', () => {
  assert.equal(avaliarQuarentena({ acertos: 2, erros: 1 }), null);
  assert.match(avaliarQuarentena({ acertos: 3, erros: 3 }), /precisão caiu para 50%/);
  assert.equal(avaliarQuarentena({ acertos: 9, erros: 1 }), null);
  assert.match(avaliarQuarentena({ acertos: 9, erros: 0 }, { conflito: '"x" também é tipo_entrada' }), /conflito/);
});

// ---------- Fase 6: classificador estatístico ----------

test('classificador: treina e classifica tipo; ignora números e palavras de ligação', () => {
  assert.deepEqual(tokensDaFrase('Gastei R$ 32,90 no iFood ontem!'), ['gastei', 'ifood', 'ontem']);
  const modelo = treinar(exemplosDeTipo([]));
  assert.ok(modelo.docs >= 40);
  assert.equal(classificar(modelo, 'gastei 30 com lanche').classe, 'saida');
  assert.equal(classificar(modelo, 'recebi uma grana do freela').classe, 'entrada');
  assert.equal(classificar(modelo, 'apliquei no cdb').classe, 'investimento');
  assert.equal(classificar(modelo, 'xyzw'), null, 'nenhuma palavra conhecida');
  const m = avaliarModelo(exemplosDeTipo([]));
  assert.ok(m.teste > 0 && m.treino > m.teste);
});

test('classificador global nunca treina com frase pessoal (só regressão anonimizada)', () => {
  const pessoal = 'pix pro João 50';
  assert.equal(anonimizar(pessoal), null);
  const exemplos = exemplosDeTipo([{ frase: 'torrei 50 no bar', esperado: { tipo: 'saida', valor: 50 } }]);
  assert.ok(exemplos.some((e) => e.frase === 'torrei 50 no bar'));
  assert.ok(!exemplos.some((e) => /joao/i.test(e.frase)));
});

test('parser x classificador x combinação na suíte dourada', () => {
  const comTipo = FRASES_DOURADAS.filter((f) => f.esperado.tipo);
  // Validação cruzada: cada frase é classificada por um modelo treinado sem ela.
  let parser = 0;
  let sozinho = 0;
  let combinado = 0;
  for (const f of comTipo) {
    const modelo = treinar(exemplosDeTipo([]).filter((e) => e.frase !== f.frase));
    const p = interpretarFrase(f.frase, V).tipo;
    const c = classificar(modelo, f.frase);
    if (p === f.esperado.tipo) parser += 1;
    if (c?.classe === f.esperado.tipo) sozinho += 1;
    // Combinação: regras mandam; classificador só força confirmação quando discorda forte.
    const lido = interpretarMensagem(f.frase, [], V);
    const a = avaliarConfianca(lido, { classificacao: c && { tipo: c.classe, prob: c.prob } });
    const gravariaErrado = decidirAcao(a).acao === 'gravar' && p !== f.esperado.tipo;
    if (!gravariaErrado && p === f.esperado.tipo) combinado += 1;
  }
  assert.equal(parser, comTipo.length, 'regras acertam todas as douradas');
  assert.ok(sozinho >= comTipo.length * 0.6, `classificador sozinho: ${sozinho}/${comTipo.length}`);
  assert.ok(sozinho < parser, 'sozinho o classificador acerta menos: por isso é só apoio');
  assert.equal(combinado, comTipo.length, 'a combinação não perde nenhum acerto das regras');
});

// ---------- Fase 7: hábitos ----------

const t = (data, descricao, valor, tipo = 'saida', extra = {}) => ({ data, descricao, valor, tipo, categoria: 'Lazer', ...extra });

test('hábitos: assinatura, salário, gasto semanal e estabelecimento frequente', () => {
  const lista = [
    t('2026-09-18', 'Netflix', 55.9), t('2026-10-18', 'Netflix', 55.9), t('2026-11-18', 'Netflix', 55.9),
    t('2026-10-05', 'Salário Empresa', 5000, 'entrada'), t('2026-11-05', 'Salário Empresa', 5000, 'entrada'),
    ...[1, 8, 15, 22, 29].map((d) => t(`2026-11-${String(d).padStart(2, '0')}`, 'Feira do bairro', 40 + d)),
    t('2026-12-01', 'Padaria Central', 12), t('2026-12-05', 'Padaria Central', 15), t('2026-12-10', 'Padaria Central', 9),
    t('2026-12-02', 'Compra única', 300),
  ];
  const h = detectarHabitos(lista, '2026-12-17');
  const de = (tipo) => h.find((x) => x.tipo === tipo);
  assert.deepEqual(de('assinatura').dados, { nome: 'Netflix', dia: 18, valor: 55.9, meses: 3, ultimo: '2026-11-18', categoria: 'Lazer' });
  assert.equal(de('entrada_recorrente').dados.dia, 5);
  assert.equal(de('semanal').dados.semanas >= 4, true);
  assert.equal(de('estabelecimento').dados.vezes, 3);
  assert.ok(!h.some((x) => x.chave.includes('compra unica')));
  // Recorrência configurada pelo usuário não vira "assinatura detectada".
  assert.ok(!detectarHabitos(lista.map((x) => (x.descricao === 'Netflix' ? { ...x, recorrencia_id: 'r1' } : x)), '2026-12-17').some((x) => x.tipo === 'assinatura'));
});

test('antecipação: assinatura renova amanhã, salário atrasado, fatura x renda', () => {
  const habitos = [
    { tipo: 'assinatura', chave: 'netflix', dados: { nome: 'Netflix', dia: 18, valor: 55.9, meses: 3 } },
    { tipo: 'entrada_recorrente', chave: 'salario empresa', dados: { nome: 'Salário Empresa', dia: 5, valor: 5000, meses: 2 } },
    { tipo: 'assinatura', chave: 'spotify', alertar: false, dados: { nome: 'Spotify', dia: 18, valor: 21.9, meses: 4 } },
  ];
  const a = alertasDeHabitos(habitos, '2026-12-17', []);
  assert.equal(a.find((x) => x.tipo === 'habito_assinatura').titulo, 'Sua assinatura Netflix costuma renovar amanhã');
  assert.ok(!a.some((x) => x.tipo === 'habito_entrada'), 'salário 12 dias atrasado: fora da janela de aviso');
  assert.match(alertasDeHabitos(habitos, '2026-12-09', []).find((x) => x.tipo === 'habito_entrada').motivo, /dia 5/);
  assert.equal(a.filter((x) => x.tipo === 'habito_assinatura').length, 1, 'alerta desligado pelo usuário não aparece');
  assert.equal(alertasDeHabitos(habitos, '2026-12-17', [{ descricao: 'NETFLIX.COM' }]).filter((x) => x.tipo === 'habito_assinatura').length, 0, 'já lançada no mês');
  const f = alertaFaturaRenda([{ nome: 'Nubank', atual: 2000 }, { nome: 'Inter', atual: 300 }], 5000, 0.3);
  assert.equal(f.length, 1);
  assert.match(f[0].titulo, /40% da sua renda/);
});
