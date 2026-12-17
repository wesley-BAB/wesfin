import { CATEGORIAS_PADRAO } from './contas.js';
import { CONFIG_PADRAO } from './wesia-config.js';
import { detectarComando } from './wesia-comandos.js';
import { FRASES_DOURADAS } from './wesia-dourado.js';
import { interpretarMensagem, normalizar } from './parser.js';

// Fase 5: antes de uma palavra/regra virar global, simula o impacto. Cada frase de
// regressão (históricas confirmadas e anonimizadas + douradas) é lida duas vezes: com o
// vocabulário global atual e com o candidato. Compara tipo, valor, categoria, data,
// status e comando contra o esperado. Bloqueia se piorar acima do limite ou se piorar
// qualquer frase perigosa. O relatório só tem contagens e frases sintéticas.

export const CATEGORIAS_SIMULACAO = CATEGORIAS_PADRAO.map((c) => ({ id: c.nome, nome: c.nome, tipo: c.tipo }));
const HOJE_FIXO = { ano: 2026, mes: 6, dia: 15 };

// Leitura de uma frase do jeito que o chat faria, reduzida ao que se compara.
export function interpretarFrase(frase, vocab, { categorias = CATEGORIAS_SIMULACAO, hoje = HOJE_FIXO } = {}) {
  const comando = detectarComando(frase, vocab, hoje);
  if (comando) return { comando: comando.comando };
  const lido = interpretarMensagem(frase, categorias, vocab);
  if (lido.erro) return { incompleto: true, tipo: lido.parcial?.tipo ?? null };
  return {
    tipo: lido.tipo,
    valor: lido.valor,
    categoria: categorias.find((c) => c.id === lido.categoria_id)?.nome ?? null,
    status: lido.status,
    dias_atras: lido.diasAtras,
  };
}

// Quantos campos do esperado a leitura acertou.
export function pontuar(lido, esperado) {
  let acertos = 0;
  let total = 0;
  for (const [campo, valor] of Object.entries(esperado)) {
    total += 1;
    if (campo === 'incompleto') acertos += lido.incompleto === valor ? 1 : 0;
    else if (campo === 'categoria') acertos += normalizar(lido.categoria ?? '') === normalizar(valor) ? 1 : 0;
    else if (campo === 'valor') acertos += Math.abs((lido.valor ?? -1) - valor) < 0.005 ? 1 : 0;
    else acertos += lido[campo] === valor ? 1 : 0;
  }
  return { acertos, total };
}

// Vocabulário com o candidato a mais (ou trocado, se a palavra já tinha outro significado
// do mesmo grupo, como faria a preferência do usuário).
export function vocabComCandidato(vocab, { significado, palavra }) {
  const novo = Object.fromEntries(Object.entries(vocab).map(([k, v]) => [k, [...v]]));
  const p = normalizar(palavra);
  (novo[significado] ??= []);
  if (!novo[significado].includes(p)) novo[significado].push(p);
  return novo;
}

// casos: [{ frase, esperado, perigosa?, fonte: 'historico'|'sintetica' }]
export function simular(candidato, casos, vocabAtual, { maximaPiora = CONFIG_PADRAO.promocao.maxima_piora } = {}) {
  const vocabNovo = vocabComCandidato(vocabAtual, candidato);
  const r = { total: 0, melhoraram: 0, pioraram: 0, iguais: 0, alteradas: 0, perigosas_pioraram: 0, historicas: 0, sinteticas: 0, exemplos: [] };
  for (const caso of casos) {
    const antes = interpretarFrase(caso.frase, vocabAtual);
    const depois = interpretarFrase(caso.frase, vocabNovo);
    const a = pontuar(antes, caso.esperado);
    const d = pontuar(depois, caso.esperado);
    r.total += 1;
    r[caso.fonte === 'historico' ? 'historicas' : 'sinteticas'] += 1;
    if (JSON.stringify(antes) !== JSON.stringify(depois)) r.alteradas += 1;
    if (d.acertos > a.acertos) r.melhoraram += 1;
    else if (d.acertos < a.acertos) {
      r.pioraram += 1;
      if (caso.perigosa) r.perigosas_pioraram += 1;
      // Só frases sintéticas aparecem no relatório (as históricas são de usuários).
      if (caso.fonte !== 'historico' && r.exemplos.length < 5) r.exemplos.push({ frase: caso.frase, esperado: caso.esperado, antes, depois });
    } else r.iguais += 1;
  }
  r.taxa_piora = r.total ? Math.round((r.pioraram / r.total) * 1000) / 1000 : 0;
  r.maxima_piora = maximaPiora;
  r.aprovado = r.perigosas_pioraram === 0 && r.taxa_piora <= maximaPiora;
  r.motivo = r.perigosas_pioraram
    ? `piorou ${r.perigosas_pioraram} frase(s) perigosa(s) da suíte dourada`
    : r.taxa_piora > maximaPiora
      ? `piorou ${r.pioraram} de ${r.total} frases (${(r.taxa_piora * 100).toFixed(1)}%, limite ${(maximaPiora * 100).toFixed(1)}%)`
      : null;
  return r;
}

// Casos de regressão: douradas + históricas do banco (linhas de wesia_regressao).
export function casosDeRegressao(historicas = []) {
  return [
    ...FRASES_DOURADAS.map((f) => ({ ...f, fonte: 'sintetica' })),
    ...historicas.map((h) => ({ frase: h.frase, esperado: h.esperado, fonte: 'historico' })),
  ];
}
