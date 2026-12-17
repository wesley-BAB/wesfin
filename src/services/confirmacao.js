import { significa } from './robo.js';
import { avaliarConfianca, decidirAcao } from './wesia-confianca.js';

// Decisões do chat sobre perguntas Sim/Não (fase 2), separadas da rota para os testes.

// Pergunta antes de gravar? Segue a política da fase 3 (`decisao` de decidirAcao): conflito
// sempre pergunta; as outras confirmações precisam da categoria (sem ela, a pergunta é a de
// criar a categoria, que já confirma). Não pergunta de novo se a pessoa já respondeu algo
// sobre esta frase (`confirmacao`) ou escolheu a categoria num botão (`categoriaId`).
export function precisaConfirmar(lido, { confirmacao, categoriaId, decisao } = {}) {
  if (confirmacao || categoriaId) return false;
  const d = decisao ?? decidirAcao(avaliarConfianca(lido));
  return d.acao === 'conflito' || (d.acao === 'confirmar' && Boolean(lido.categoria_id));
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
