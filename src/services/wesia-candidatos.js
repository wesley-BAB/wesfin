import { buscarTodas, db, HttpError } from '../db.js';
import { CATEGORIAS_PADRAO } from './contas.js';
import { CONFIG_PADRAO, carregarConfig } from './wesia-config.js';
import { chaveRegra, parecePessoal, resolverIgnorados } from './wesia-eventos.js';
import { casosDeRegressao, simular } from './wesia-simulacao.js';
import { normalizar } from './parser.js';
import { VOCABULARIO_PADRAO } from './robo-padrao.js';
import { limparCacheRobo, montarVocabulario } from './robo.js';

// Fase 4: ciclo seguro para conhecimento novo virar global.
//   individual        -> aprendido por menos usuários que o mínimo; vale só para quem ensinou;
//   candidato_global  -> tem usuários suficientes, mas falhou algum critério: revisão no /admin;
//   promovido         -> passou em todos (ou o admin aprovou): entra em robo_palavras global;
//   quarentena        -> promovido que começou a errar: a global é desativada até revisão;
//   rejeitado         -> o admin rejeitou: não volta a ser global (as cópias individuais ficam).
// Toda mudança de estado vai para wesia_auditoria com as evidências.

export const ESTADOS = ['individual', 'candidato_global', 'promovido', 'quarentena', 'rejeitado'];

// Palavras comuns que podem "sequestrar" lançamentos: nunca viram regra global sozinhas.
export const PALAVRAS_COMUNS = new Set([
  'extra', 'extras', 'aposta', 'apostas', 'boleto', 'boletos', 'pix', 'conta', 'contas', 'casa', 'dia', 'mes', 'ano', 'valor', 'dinheiro',
  'coisa', 'coisas', 'loja', 'mercado', 'salario', 'presente', 'agua', 'luz', 'internet', 'cartao', 'banco', 'transferencia', 'parcela',
  'fatura', 'taxa', 'juros', 'servico', 'pagamento', 'deposito', 'saque', 'emprestimo', 'reembolso', 'freela', 'bonus', 'premio', 'venda',
  'aluguel', 'carro', 'comida', 'lanche', 'uber', 'ifood', 'netflix', 'gasolina', 'farmacia', 'escola', 'curso', 'viagem', 'roupa', 'roupas',
  'dele', 'dela', 'nosso', 'nossa', 'isso', 'aquilo', 'esse', 'essa', 'este', 'esta', 'mais', 'menos', 'muito', 'pouco', 'tudo', 'nada',
  'de', 'do', 'da', 'no', 'na', 'em', 'com', 'pro', 'pra', 'para', 'o', 'a', 'um', 'uma', 'e', 'que', 'por', 'sem',
]);
const GRUPO_TIPO = ['tipo_saida', 'tipo_entrada', 'tipo_investimento'];
const GRUPOS = [GRUPO_TIPO, ['sim', 'nao'], ['ontem', 'anteontem', 'hoje']];
const conflitam = (a, b) => a !== b && GRUPOS.some((g) => g.includes(a) && g.includes(b));
const singular = (p) => p.replace(/(oes|aes)$/, 'ao').replace(/s$/, '');

// Critérios de promoção automática (puro, testado). `ctx`:
//   { usuarios, acertos, erros, globais: [{significado, palavra, ativo}], categorias: [nomes], casos, simulacao, config }
export function avaliarCriterios(candidato, ctx) {
  const config = ctx.config ?? CONFIG_PADRAO;
  const p = config.promocao;
  const palavra = normalizar(candidato.palavra);
  const ehTipo = GRUPO_TIPO.includes(candidato.significado);
  const n = ctx.acertos + ctx.erros;
  const precisao = n ? ctx.acertos / n : 0;
  const criterios = [];
  const criterio = (codigo, ok, texto) => criterios.push({ codigo, ok: Boolean(ok), texto });

  criterio('usuarios', ctx.usuarios >= p.minimo_usuarios, `${ctx.usuarios} usuário(s) diferente(s) confirmaram (mínimo ${p.minimo_usuarios})`);
  criterio('acertos', ctx.acertos >= p.minimo_acertos, `${fmt(ctx.acertos)} acerto(s) medido(s) (mínimo ${p.minimo_acertos})`);
  criterio('correcoes', ctx.erros <= p.maximo_erros, `${fmt(ctx.erros)} correção(ões) contrária(s) (máximo ${p.maximo_erros})`);
  criterio('precisao', n > 0 && precisao >= p.precisao_minima, `precisão ${n ? `${Math.round(precisao * 100)}%` : 'sem dados'} (mínimo ${Math.round(p.precisao_minima * 100)}%)`);

  const oposta = (ctx.globais ?? []).find((g) => normalizar(g.palavra) === palavra && conflitam(g.significado, candidato.significado));
  criterio('sem_conflito', !oposta, oposta ? `já existe global com significado oposto (${oposta.significado})` : 'nenhum significado oposto global');

  const pessoal = parecePessoal(candidato.palavra) || /\d/.test(palavra) || parecePessoal(palavra.replace(/^\p{L}/u, (c) => c.toUpperCase()));
  criterio('sem_dado_pessoal', !pessoal, pessoal ? 'parece nome, documento, telefone ou outro dado pessoal' : 'sem dado pessoal');

  const categorias = new Set((ctx.categorias ?? CATEGORIAS_PADRAO.map((c) => c.nome)).map((c) => singular(normalizar(c))));
  const ehCategoria = ehTipo && palavra.split(' ').some((w) => categorias.has(singular(w)));
  criterio('nao_categoria', !ehCategoria, ehCategoria ? 'substantivo de categoria não pode virar gatilho de tipo' : 'não é nome de categoria');

  // Distintiva: tamanho, fora da lista de palavras comuns/ligação e, para tipo, sem aparecer
  // em frases de regressão de outro tipo ("aposta" aparece em entrada e em saída).
  const ignorar = new Set(VOCABULARIO_PADRAO.ignorar);
  const comum = palavra.split(' ').every((w) => PALAVRAS_COMUNS.has(w) || ignorar.has(w));
  const curta = palavra.replace(/\s/g, '').length < (ehTipo ? 4 : 3);
  let misturada = false;
  if (ehTipo) {
    const tipo = candidato.significado.replace('tipo_', '');
    const tem = (frase) => ` ${normalizar(frase)} `.includes(` ${palavra} `);
    misturada = (ctx.casos ?? []).some((c) => c.esperado?.tipo && c.esperado.tipo !== tipo && tem(c.frase));
  }
  criterio('distintiva', !comum && !curta && !misturada,
    comum ? 'palavra comum demais (pode sequestrar lançamentos)' : curta ? 'curta demais' : misturada ? 'aparece em frases de outro tipo' : 'palavra distintiva');

  const sim = ctx.simulacao;
  criterio('simulacao', sim?.aprovado, sim ? (sim.aprovado ? `simulação: ${sim.melhoraram} melhoraram, ${sim.pioraram} pioraram de ${sim.total}` : `simulação bloqueou: ${sim.motivo}`) : 'simulação não rodou');

  return { criterios, aprovado: criterios.every((c) => c.ok), precisao: n ? Math.round(precisao * 1000) / 1000 : null };
}
const fmt = (n) => String(Math.round(n * 10) / 10).replace('.', ',');

// Para onde o candidato vai (sem contar promovido/quarentena/rejeitado, que têm regra própria).
export function proximoEstado(candidato, avaliacao, ctx) {
  const p = (ctx.config ?? CONFIG_PADRAO).promocao;
  if (ctx.usuarios < p.minimo_usuarios) return 'individual';
  if (avaliacao.aprovado && p.automatica && !candidato.bloqueado_auto) return 'promovido';
  return 'candidato_global';
}

// Promovido que começou a errar: precisão desde a promoção abaixo do limite, ou conflito.
export function avaliarQuarentena({ acertos, erros }, { conflito = null, config = CONFIG_PADRAO } = {}) {
  const q = config.quarentena;
  if (conflito) return `conflito: ${conflito}`;
  const n = acertos + erros;
  if (n < q.minimo_eventos) return null;
  const precisao = acertos / n;
  return precisao < q.precisao_minima ? `precisão caiu para ${Math.round(precisao * 100)}% em ${fmt(n)} usos desde a promoção (mínimo ${Math.round(q.precisao_minima * 100)}%)` : null;
}

// ---------------------------------------------------------------------------
// Banco.

async function consulta(c) {
  const { data, error } = await c;
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data;
}

async function auditar(candidato, acao, { de = candidato.estado, para, por, motivo = null, evidencias = null }) {
  await consulta(db.from('wesia_auditoria').insert({ candidato_id: candidato.id, acao, de, para, por, motivo, evidencias }));
}

let cacheCasos = null;
export const limparCacheCasos = () => { cacheCasos = null; };
export async function casosAtuais() {
  if (cacheCasos && Date.now() - cacheCasos.em < 5 * 60_000) return cacheCasos.casos;
  const historicas = await buscarTodas(() => db.from('wesia_regressao').select('frase, esperado').order('id'));
  cacheCasos = { em: Date.now(), casos: casosDeRegressao(historicas) };
  return cacheCasos.casos;
}

const globaisAtivas = () => buscarTodas(() => db.from('robo_palavras').select('id, significado, palavra, ativo').is('usuario_id', null).order('id'));

async function estatisticaDaRegra(chave, desde = null) {
  const linhas = await consulta(db.rpc('wesia_estatisticas_regras', { p_desde: desde, p_chave: chave }));
  const l = linhas?.[0];
  return { acertos: Number(l?.acertos ?? 0), erros: Number(l?.erros ?? 0), eventos: Number(l?.eventos ?? 0) };
}

// Palavra aprendida no chat por um usuário: cria (ou reavalia) o candidato.
export async function registrarAprendizado(trocas) {
  try {
    for (const t of trocas.filter((x) => x.significado)) {
      const palavra = normalizar(t.palavra ?? t.de);
      await consulta(db.from('wesia_candidatos').upsert({ significado: t.significado, palavra }, { onConflict: 'significado,palavra', ignoreDuplicates: true }));
      const c = await consulta(db.from('wesia_candidatos').select('*').eq('significado', t.significado).eq('palavra', palavra).single());
      await reavaliarCandidato(c);
    }
  } catch (e) {
    console.warn('[wesia] candidato não avaliado:', e.message);
  }
}

// Simula o candidato contra a regressão (frases históricas + douradas).
export async function simularCandidato({ significado, palavra }, config) {
  const [casos, globais] = await Promise.all([casosAtuais(), globaisAtivas()]);
  const vocab = montarVocabulario(globais.filter((g) => g.ativo && !(g.significado === significado && g.palavra === normalizar(palavra))));
  return simular({ significado, palavra }, casos, vocab, { maximaPiora: config.promocao.maxima_piora });
}

export async function contextoDoCandidato(candidato, config) {
  const palavra = normalizar(candidato.palavra);
  const [usuarios, est, globais, categorias, casos, simulacao] = await Promise.all([
    db.from('robo_palavras').select('usuario_id', { count: 'exact', head: true }).eq('significado', candidato.significado).eq('palavra', palavra).not('usuario_id', 'is', null),
    estatisticaDaRegra(chaveRegra(candidato.significado, palavra)),
    globaisAtivas(),
    // Nomes de categoria de todos os usuários (só nomes distintos, sem dono).
    buscarTodas(() => db.from('categorias').select('nome').order('id')),
    casosAtuais(),
    simularCandidato(candidato, config),
  ]);
  return {
    usuarios: usuarios.count ?? 0,
    acertos: est.acertos,
    erros: est.erros,
    globais: globais.filter((g) => g.ativo),
    categorias: [...new Set([...categorias.map((c) => c.nome), ...CATEGORIAS_PADRAO.map((c) => c.nome)])],
    casos,
    simulacao,
    config,
  };
}

const resumoSimulacao = (s) => s && { total: s.total, melhoraram: s.melhoraram, pioraram: s.pioraram, iguais: s.iguais, alteradas: s.alteradas, perigosas_pioraram: s.perigosas_pioraram, taxa_piora: s.taxa_piora, aprovado: s.aprovado, motivo: s.motivo, historicas: s.historicas, sinteticas: s.sinteticas, exemplos: s.exemplos, em: new Date().toISOString() };

// Reavalia um candidato e aplica o próximo estado (promoção automática incluída).
export async function reavaliarCandidato(candidato, { config } = {}) {
  config ??= await carregarConfig();
  if (candidato.estado === 'rejeitado') return candidato;
  if (candidato.estado === 'promovido' || candidato.estado === 'quarentena') return verificarQuarentena(candidato, config);
  const ctx = await contextoDoCandidato(candidato, config);
  const avaliacao = avaliarCriterios(candidato, ctx);
  const estado = proximoEstado(candidato, avaliacao, ctx);
  const dados = {
    usuarios: ctx.usuarios, acertos: ctx.acertos, erros: ctx.erros,
    criterios: avaliacao.criterios, simulacao: resumoSimulacao(ctx.simulacao),
    motivo: avaliacao.aprovado ? null : avaliacao.criterios.filter((c) => !c.ok).map((c) => c.texto).join('; '),
    atualizado_em: new Date().toISOString(),
  };
  const atualizado = await consulta(db.from('wesia_candidatos').update(dados).eq('id', candidato.id).select().single());
  const evidencias = { usuarios: ctx.usuarios, acertos: ctx.acertos, erros: ctx.erros, precisao: avaliacao.precisao, simulacao: dados.simulacao && { total: dados.simulacao.total, melhoraram: dados.simulacao.melhoraram, pioraram: dados.simulacao.pioraram } };
  if (estado === 'promovido') return promover(atualizado, 'automatico', { evidencias });
  if (estado !== candidato.estado) {
    await consulta(db.from('wesia_candidatos').update({ estado }).eq('id', candidato.id));
    await auditar(candidato, 'avaliar', { para: estado, por: 'automatico', motivo: dados.motivo, evidencias });
    return { ...atualizado, estado };
  }
  return atualizado;
}

// Vira global. `edicao`: o admin pode trocar a palavra/significado antes de aprovar.
export async function promover(candidato, por, { evidencias = null, edicao = null } = {}) {
  let c = candidato;
  if (edicao && (edicao.palavra !== c.palavra || edicao.significado !== c.significado)) {
    const conflito = await consulta(db.from('wesia_candidatos').select('id').eq('significado', edicao.significado).eq('palavra', edicao.palavra).neq('id', c.id).maybeSingle());
    if (conflito) throw new HttpError(409, 'Já existe outro candidato com essa palavra e significado');
    c = await consulta(db.from('wesia_candidatos').update({ ...edicao, atualizado_em: new Date().toISOString() }).eq('id', c.id).select().single());
    await auditar(candidato, 'editar', { para: candidato.estado, por, motivo: `${candidato.significado}|${candidato.palavra} -> ${edicao.significado}|${edicao.palavra}` });
  }
  await consulta(db.from('robo_palavras').upsert({ significado: c.significado, palavra: c.palavra, usuario_id: null, ativo: true }, { onConflict: 'significado,palavra,usuario_id' }));
  const agora = new Date().toISOString();
  const promovido = await consulta(
    db.from('wesia_candidatos').update({ estado: 'promovido', promovido_em: agora, promovido_por: por, motivo: null, atualizado_em: agora }).eq('id', c.id).select().single(),
  );
  await auditar(c, 'promover', { para: 'promovido', por, evidencias });
  limparCacheRobo();
  return promovido;
}

async function mudarEstado(candidato, acao, para, por, motivo, { ativoGlobal, removerGlobal = false, bloquear = true } = {}) {
  if (removerGlobal) await consulta(db.from('robo_palavras').delete().eq('significado', candidato.significado).eq('palavra', candidato.palavra).is('usuario_id', null));
  else if (ativoGlobal !== undefined) await consulta(db.from('robo_palavras').update({ ativo: ativoGlobal }).eq('significado', candidato.significado).eq('palavra', candidato.palavra).is('usuario_id', null));
  const dados = { estado: para, motivo, atualizado_em: new Date().toISOString() };
  if (bloquear !== null) dados.bloqueado_auto = bloquear;
  const novo = await consulta(db.from('wesia_candidatos').update(dados).eq('id', candidato.id).select().single());
  await auditar(candidato, acao, { para, por, motivo, evidencias: { acertos: candidato.acertos, erros: candidato.erros } });
  limparCacheRobo();
  return novo;
}

// Quarentena: para de valer globalmente (a linha global fica desativada para revisão).
export const quarentena = (c, por, motivo) => mudarEstado(c, 'quarentena', 'quarentena', por, motivo, { ativoGlobal: false });
// Reativar: volta a valer globalmente.
export const reativar = (c, por) => mudarEstado(c, 'reativar', 'promovido', por, 'reativado', { ativoGlobal: true, bloquear: null });
// Rejeitar: nunca global. As cópias individuais continuam valendo para quem ensinou.
export const rejeitar = (c, por, motivo) => mudarEstado(c, 'rejeitar', 'rejeitado', por, motivo ?? 'rejeitado no /admin', { removerGlobal: true });
// Reverter uma promoção: tira a global e volta a candidato (só promove de novo pelo /admin).
export const reverter = (c, por, motivo) => mudarEstado(c, 'reverter', 'candidato_global', por, motivo ?? 'promoção revertida', { removerGlobal: true });

export async function verificarQuarentena(candidato, config) {
  if (candidato.estado !== 'promovido') return candidato;
  const est = await estatisticaDaRegra(chaveRegra(candidato.significado, candidato.palavra), candidato.promovido_em);
  const globais = await globaisAtivas();
  const oposta = globais.find((g) => g.ativo && g.palavra === candidato.palavra && conflitam(g.significado, candidato.significado));
  const motivo = avaliarQuarentena(est, { conflito: oposta ? `"${oposta.palavra}" também é ${oposta.significado}` : null, config });
  await consulta(db.from('wesia_candidatos').update({ acertos: est.acertos, erros: est.erros, atualizado_em: new Date().toISOString() }).eq('id', candidato.id));
  if (!motivo) return { ...candidato, acertos: est.acertos, erros: est.erros };
  return quarentena({ ...candidato, acertos: est.acertos, erros: est.erros }, 'automatico', motivo);
}

// Ciclo completo: fecha os "ignorados", reavalia candidatos e confere os promovidos.
// Roda no máximo a cada 10 minutos por processo (chamado pelo chat) ou pelo /admin.
let ultimoCiclo = 0;
export async function cicloDeAutonomia({ forcar = false } = {}) {
  if (!forcar && Date.now() - ultimoCiclo < 10 * 60_000) return null;
  ultimoCiclo = Date.now();
  const config = await carregarConfig();
  const resultado = { ignorados: 0, reavaliados: 0, promovidos: 0, quarentena: 0 };
  resultado.ignorados = await resolverIgnorados(config);
  limparCacheCasos();
  const candidatos = await consulta(db.from('wesia_candidatos').select('*').in('estado', ['individual', 'candidato_global', 'promovido']).order('atualizado_em').limit(200));
  for (const c of candidatos) {
    const novo = await reavaliarCandidato(c, { config });
    resultado.reavaliados += 1;
    if (novo.estado === 'promovido' && c.estado !== 'promovido') resultado.promovidos += 1;
    if (novo.estado === 'quarentena') resultado.quarentena += 1;
  }
  return resultado;
}

export function cicloEmSegundoPlano() {
  cicloDeAutonomia().catch((e) => console.warn('[wesia] ciclo de autonomia falhou:', e.message));
}

// Acertos/erros de todas as regras (Map 'significado|palavra' -> { acertos, erros }), para a
// confiança do chat. Em memória por 5 minutos; sem a tabela (migração 019), mapa vazio.
let cacheEstatisticas = null;
export async function estatisticasDasRegras() {
  if (cacheEstatisticas && Date.now() - cacheEstatisticas.em < 5 * 60_000) return cacheEstatisticas.mapa;
  try {
    const linhas = await consulta(db.rpc('wesia_estatisticas_regras', { p_desde: null, p_chave: null }));
    cacheEstatisticas = { em: Date.now(), mapa: new Map(linhas.map((l) => [l.chave, { acertos: Number(l.acertos), erros: Number(l.erros) }])) };
  } catch (e) {
    console.warn('[wesia] estatísticas das regras indisponíveis:', e.message);
    cacheEstatisticas = { em: Date.now(), mapa: new Map() };
  }
  return cacheEstatisticas.mapa;
}

// Acertos/erros só desta pessoa (últimos 1.000 eventos com sinais), para as palavras dela.
export async function estatisticasDoUsuario(usuarioId) {
  const mapa = new Map();
  try {
    const linhas = await consulta(
      db.from('wesia_eventos').select('sinais').eq('usuario_id', usuarioId).not('sinais', 'is', null).order('criado_em', { ascending: false }).limit(1000),
    );
    for (const l of linhas) {
      for (const s of l.sinais) {
        if (s.alvo !== 'regra') continue;
        const e = mapa.get(s.chave) ?? { acertos: 0, erros: 0 };
        if (s.sinal > 0) e.acertos += s.sinal;
        else e.erros -= s.sinal;
        mapa.set(s.chave, e);
      }
    }
  } catch (e) {
    console.warn('[wesia] estatísticas do usuário indisponíveis:', e.message);
  }
  return mapa;
}

// Depois de um desfecho negativo: as regras globais promovidas usadas na leitura são
// conferidas na hora (quarentena automática se a precisão caiu).
export async function verificarRegrasDoEvento(evento) {
  try {
    const globais = (evento.regras ?? []).filter((r) => r.escopo === 'global');
    if (!globais.length) return;
    cacheEstatisticas = null;
    const config = await carregarConfig();
    for (const r of globais) {
      const [significado, palavra] = r.chave.split('|');
      const c = await consulta(db.from('wesia_candidatos').select('*').eq('significado', significado).eq('palavra', palavra).eq('estado', 'promovido').maybeSingle());
      if (c) await verificarQuarentena(c, config);
    }
  } catch (e) {
    console.warn('[wesia] quarentena não verificada:', e.message);
  }
}
