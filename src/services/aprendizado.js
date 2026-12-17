import { db } from '../db.js';
import { lerValor, normalizar } from './parser.js';

// Fila de aprendizado (robo_fila, migração 014): o que a WESIA não entendeu ou
// precisou perguntar. O /admin revisa e transforma em vocabulário. Gravar na fila
// nunca pode atrapalhar a conversa: qualquer erro aqui só vai para o log.

export const TIPOS_EVENTO = [
  'nao_entendi', 'faltou_tipo', 'faltou_valor', 'faltou_descricao',
  'categoria_desconhecida', 'correcao_ortografica', 'ambiguidade',
];
export const STATUS_FILA = ['pendente', 'aprovada', 'rejeitada', 'promovida'];

// Chave da deduplicação: sem acento, minúsculas, sem pontuação nas pontas das palavras
// e números trocados por {n} ("gastei 50 xpto" e "Gastei 32,90 xpto!" são a mesma frase).
export function normalizarFrase(frase) {
  return normalizar(frase)
    .split(/\s+/)
    .map((t) => t.replace(/[.,!?;:…]+$/u, ''))
    .filter(Boolean)
    .map((t) => (lerValor(t) !== null ? '{n}' : t))
    .join(' ')
    .slice(0, 200);
}

// Qual evento é um "não entendi" do parser, pelo que ele conseguiu ler.
export function eventoDoErro({ tipo, valor, descricao } = {}) {
  if (!tipo && !valor) return 'nao_entendi';
  if (!tipo) return 'faltou_tipo';
  if (!valor) return 'faltou_valor';
  if (!descricao) return 'faltou_descricao';
  return 'nao_entendi';
}

// Só o que interessa para revisar: { tipo, valor, categoria, data, confianca, origem }.
const CAMPOS = ['tipo', 'valor', 'categoria', 'data', 'confianca', 'origem', 'motivo'];
function limparParcial(parcial) {
  if (!parcial) return null;
  const limpo = Object.fromEntries(CAMPOS.filter((k) => parcial[k] !== undefined && parcial[k] !== null).map((k) => [k, parcial[k]]));
  return Object.keys(limpo).length ? limpo : null;
}

// Parâmetros da função robo_fila_registrar.
export function montarItemFila({ usuarioId = null, frase, tipoEvento, parcial = null, significado = null, palavra = null }) {
  if (!TIPOS_EVENTO.includes(tipoEvento)) throw new Error(`tipo de evento inválido: ${tipoEvento}`);
  return {
    p_usuario: usuarioId,
    p_frase: String(frase).trim().slice(0, 200),
    p_normalizada: normalizarFrase(frase),
    p_tipo: tipoEvento,
    p_parcial: limparParcial(parcial),
    p_significado: significado,
    p_palavra: palavra ? normalizar(palavra).slice(0, 100) : null,
  };
}

export async function registrarNaFila(dados) {
  try {
    const item = montarItemFila(dados);
    if (!item.p_normalizada) return;
    const { error } = await db.rpc('robo_fila_registrar', item);
    if (error) throw new Error(error.message);
  } catch (e) {
    console.warn('[fila] não registrou:', e.message);
  }
}

// Sim/Não a uma pergunta da WESIA: soma em confirmacoes/negacoes do item pendente.
export async function registrarDesfecho(frase, tipoEvento, confirmou) {
  try {
    const { error } = await db.rpc('robo_fila_desfecho', { p_normalizada: normalizarFrase(frase), p_tipo: tipoEvento, p_confirmou: Boolean(confirmou) });
    if (error) throw new Error(error.message);
  } catch (e) {
    console.warn('[fila] não registrou o desfecho:', e.message);
  }
}
