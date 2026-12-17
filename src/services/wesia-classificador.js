import { buscarTodas, db } from '../db.js';
import { carregarConfig } from './wesia-config.js';
import { FRASES_DOURADAS } from './wesia-dourado.js';
import { normalizar } from './parser.js';
import { VOCABULARIO_PADRAO } from './robo-padrao.js';

// Fase 6: classificador estatístico leve (Naive Bayes multinomial, em JavaScript, sem
// serviço externo). Só apoio: as regras continuam mandando em valor, data, Pix, boleto,
// parcelas e comandos. Dois usos:
//   * tipo (saída/entrada/investimento), modelo GLOBAL treinado só com frases anonimizadas
//     (wesia_regressao) + frases sintéticas; versionado em wesia_modelos;
//   * categoria, modelo INDIVIDUAL treinado com as frases confirmadas do próprio usuário,
//     calculado na hora e nunca gravado nem misturado com o de outra pessoa.
// Liga/desliga em wesia_config (classificador.ligado).

export const ALGORITMO = 'naive-bayes-multinomial-1';
const LIGACAO = new Set(['de', 'do', 'da', 'dos', 'das', 'no', 'na', 'nos', 'nas', 'em', 'com', 'pro', 'pra', 'para', 'o', 'a', 'os', 'as', 'um', 'uma', 'e', 'que']);
const IGNORAR = new Set(VOCABULARIO_PADRAO.ignorar);

// Palavras da frase sem número, símbolo, pronome e ligação.
export function tokensDaFrase(frase) {
  return normalizar(frase)
    .split(/\s+/)
    .map((t) => t.replace(/[^\p{L}]+/gu, ''))
    .filter((t) => t.length >= 2 && !LIGACAO.has(t) && !IGNORAR.has(t));
}

// exemplos: [{ frase, classe }]
export function treinar(exemplos, { alfa = 1 } = {}) {
  const classes = {};
  const vocab = new Set();
  let docs = 0;
  for (const { frase, classe } of exemplos) {
    const tokens = tokensDaFrase(frase);
    if (!tokens.length || !classe) continue;
    const c = (classes[classe] ??= { docs: 0, total: 0, palavras: {} });
    c.docs += 1;
    docs += 1;
    for (const t of tokens) {
      c.palavras[t] = (c.palavras[t] ?? 0) + 1;
      c.total += 1;
      vocab.add(t);
    }
  }
  return { algoritmo: ALGORITMO, alfa, docs, vocabulario: vocab.size, classes };
}

// { classe, prob, probs } ou null (modelo vazio ou nenhuma palavra conhecida).
export function classificar(modelo, frase) {
  if (!modelo?.docs) return null;
  const tokens = tokensDaFrase(frase);
  const conhecidas = tokens.filter((t) => Object.values(modelo.classes).some((c) => c.palavras[t]));
  if (!conhecidas.length) return null;
  const v = Math.max(1, modelo.vocabulario);
  const logs = Object.entries(modelo.classes).map(([classe, c]) => {
    let l = Math.log(c.docs / modelo.docs);
    for (const t of conhecidas) l += Math.log(((c.palavras[t] ?? 0) + modelo.alfa) / (c.total + modelo.alfa * v));
    return [classe, l];
  });
  const max = Math.max(...logs.map(([, l]) => l));
  const exp = logs.map(([classe, l]) => [classe, Math.exp(l - max)]);
  const soma = exp.reduce((s, [, e]) => s + e, 0);
  const probs = Object.fromEntries(exp.map(([classe, e]) => [classe, Math.round((e / soma) * 1000) / 1000]));
  const [classe, prob] = Object.entries(probs).sort((a, b) => b[1] - a[1])[0];
  return { classe, prob, probs };
}

// Separação determinística treino/teste (1 em 5 vai para teste), para a métrica não mudar
// entre execuções com os mesmos dados.
function hash(texto) {
  let h = 0;
  for (const ch of texto) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}
export function avaliarModelo(exemplos) {
  const teste = exemplos.filter((e) => hash(e.frase) % 5 === 0);
  const treino = exemplos.filter((e) => hash(e.frase) % 5 !== 0);
  const modelo = treinar(treino);
  let acertos = 0;
  let respondidas = 0;
  for (const e of teste) {
    const r = classificar(modelo, e.frase);
    if (!r) continue;
    respondidas += 1;
    if (r.classe === e.classe) acertos += 1;
  }
  return {
    treino: treino.length,
    teste: teste.length,
    respondidas,
    acuracia: respondidas ? Math.round((acertos / respondidas) * 1000) / 1000 : null,
    cobertura: teste.length ? Math.round((respondidas / teste.length) * 1000) / 1000 : null,
  };
}

// ---------------------------------------------------------------------------
// Banco: modelo global de tipo.

// Exemplos globais: só frases anonimizadas (sem dado pessoal) + sintéticas das douradas.
export function exemplosDeTipo(regressao) {
  const sinteticas = FRASES_DOURADAS.filter((f) => f.esperado.tipo).map((f) => ({ frase: f.frase, classe: f.esperado.tipo }));
  const historicas = regressao.filter((r) => r.esperado?.tipo).map((r) => ({ frase: r.frase, classe: r.esperado.tipo }));
  return [...historicas, ...sinteticas];
}

export async function treinarModeloGlobal(por = 'automatico') {
  const regressao = await buscarTodas(() => db.from('wesia_regressao').select('frase, esperado').order('id'));
  const exemplos = exemplosDeTipo(regressao);
  const modelo = treinar(exemplos);
  const metricas = { ...avaliarModelo(exemplos), exemplos: exemplos.length, historicas: regressao.length, classes: Object.fromEntries(Object.entries(modelo.classes).map(([k, c]) => [k, c.docs])) };
  const { data: ultimo } = await db.from('wesia_modelos').select('versao').eq('escopo', 'global').order('versao', { ascending: false }).limit(1);
  const versao = (ultimo?.[0]?.versao ?? 0) + 1;
  const { error } = await db.from('wesia_modelos').insert({ versao, escopo: 'global', modelo, metricas, ativo: true, criado_por: por });
  if (error) throw new Error(`Supabase: ${error.message}`);
  await db.from('wesia_modelos').update({ ativo: false }).eq('escopo', 'global').neq('versao', versao);
  cacheModelo = null;
  return { versao, metricas };
}

const VALIDADE_MS = 5 * 60_000;
let cacheModelo = null;
export const limparCacheModelo = () => { cacheModelo = null; };

async function modeloGlobal() {
  if (cacheModelo && Date.now() - cacheModelo.em < VALIDADE_MS) return cacheModelo.dados;
  const { data } = await db.from('wesia_modelos').select('versao, modelo').eq('escopo', 'global').eq('ativo', true).order('versao', { ascending: false }).limit(1);
  // Sem modelo salvo ainda: usa um treinado só com as frases sintéticas (versão 0).
  const dados = data?.[0] ?? { versao: 0, modelo: treinar(exemplosDeTipo([])) };
  cacheModelo = { em: Date.now(), dados };
  return dados;
}

// Tipo provável da frase pelo modelo global, ou null (desligado, pouco treino, sem palavra conhecida).
export async function classificarTipo(frase) {
  try {
    const config = await carregarConfig();
    if (!config.classificador.ligado) return null;
    const { versao, modelo } = await modeloGlobal();
    if (modelo.docs < config.classificador.minimo_exemplos) return null;
    const r = classificar(modelo, frase);
    return r ? { versao, tipo: r.classe, prob: r.prob } : null;
  } catch (e) {
    console.warn('[wesia] classificador indisponível:', e.message);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Modelo individual de categoria (só do próprio usuário, em memória por 10 minutos).
const cacheUsuarios = new Map();
export const limparModeloDoUsuario = (usuarioId) => cacheUsuarios.delete(usuarioId);

// `desde`: data do último "resetar aprendizados" (eventos anteriores não contam).
export async function classificarCategoria(usuarioId, frase, tipo, { desde = null } = {}) {
  try {
    const config = await carregarConfig();
    if (!config.classificador.ligado) return null;
    let salvo = cacheUsuarios.get(usuarioId);
    if (!salvo || Date.now() - salvo.em > 10 * 60_000) {
      let consulta = db
        .from('wesia_eventos')
        .select('frase, interpretacao, alteracoes')
        .eq('usuario_id', usuarioId)
        .in('resposta', ['confirmou', 'ignorou', 'editou'])
        .not('frase', 'is', null);
      if (desde) consulta = consulta.gte('criado_em', desde);
      const { data } = await consulta.order('criado_em', { ascending: false }).limit(500);
      const porTipo = {};
      for (const e of data ?? []) {
        const mudou = (e.alteracoes ?? []).find((a) => a.campo === 'categoria_id');
        const categoria = mudou ? mudou.depois : e.interpretacao?.categoria_id;
        const t = e.interpretacao?.tipo;
        if (!categoria || !t || (e.alteracoes ?? []).some((a) => a.campo === 'tipo')) continue;
        (porTipo[t] ??= []).push({ frase: e.frase, classe: categoria });
      }
      salvo = { em: Date.now(), modelos: Object.fromEntries(Object.entries(porTipo).map(([t, ex]) => [t, treinar(ex)])) };
      cacheUsuarios.set(usuarioId, salvo);
    }
    const modelo = salvo.modelos[tipo];
    if (!modelo || modelo.docs < 5) return null;
    const r = classificar(modelo, frase);
    return r && r.prob >= 0.75 ? { categoria_id: r.classe, prob: r.prob } : null;
  } catch (e) {
    console.warn('[wesia] classificador de categoria indisponível:', e.message);
    return null;
  }
}
