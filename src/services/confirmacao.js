import { CONFIANCA_ALTA } from './parser.js';
import { significa } from './robo.js';

// Decisões do chat sobre perguntas Sim/Não (fase 2), separadas da rota para os testes.

// Grava direto só com categoria definida, confiança alta e sem ambiguidade. Não pergunta
// de novo se a pessoa já respondeu algo sobre esta frase (`confirmacao`) ou escolheu
// a categoria num botão (`categoriaId`). Sem categoria, a pergunta é a de criar categoria.
export function precisaConfirmar(lido, { confirmacao, categoriaId } = {}) {
  if (!lido.categoria_id || confirmacao || categoriaId) return false;
  return Boolean(lido.ambiguidade) || lido.confianca < CONFIANCA_ALTA;
}

// Resposta a uma pergunta da WESIA: botão (`resposta` booleano) ou digitada (sim/não do
// vocabulário). null = não é resposta; a mensagem segue como nova.
export function lerResposta(vocab, corpo, mensagem) {
  if (typeof corpo?.resposta === 'boolean') return corpo.resposta;
  if (significa(vocab, 'sim', mensagem)) return true;
  if (significa(vocab, 'nao', mensagem)) return false;
  return null;
}

// Em qual evento da fila de aprendizado o Sim/Não é registrado.
export function eventoDaPergunta(corpo) {
  if (corpo?.confirmar) return corpo.sugestao_id ? 'nao_entendi' : 'ambiguidade';
  return corpo?.correcao ? 'correcao_ortografica' : 'categoria_desconhecida';
}
