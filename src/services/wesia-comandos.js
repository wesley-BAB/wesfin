import { interpretarConsulta } from './consultas.js';
import { lerConversao, lerPedidoCotacao } from './moedas.js';
import { normalizar } from './parser.js';
import { lerPergunta } from './previsao.js';
import { VOCABULARIO_PADRAO } from './robo-padrao.js';
import { significa } from './robo.js';

// Qual comando a mensagem pede, na mesma ordem do chat (rota /api/chat). Puro: o chat e a
// simulação de regressão (fase 5) usam a mesma função, então simular = o que o chat faria.
// Devolve { comando, dados } ou null (a mensagem segue para o registro de lançamento).
const SIMPLES = ['ajuda', 'saldo', 'fatura', 'metas', 'cotacao'];

function lerComando(mensagem, vocab, hoje) {
  const pergunta = lerPergunta(mensagem, vocab);
  if (pergunta) return { comando: pergunta.tipo, dados: pergunta };
  const simples = SIMPLES.find((c) => significa(vocab, c, mensagem));
  if (simples) return { comando: simples };
  const moeda = lerPedidoCotacao(mensagem);
  if (moeda) return { comando: 'moeda', dados: moeda };
  const conversao = lerConversao(mensagem);
  if (conversao) return { comando: 'conversao', dados: conversao };
  const consulta = interpretarConsulta(mensagem, vocab, hoje);
  if (consulta) return { comando: 'consulta', dados: consulta };
  return null;
}

// Cumprimento ou "por favor" em volta do comando ("oi wesia, saldo por favor"): tenta de novo
// sem as palavras de `ignorar` das pontas. Só vale se sobrar um comando inteiro.
export function semPontasIgnoradas(mensagem, vocab) {
  const ignorar = vocab.ignorar ?? VOCABULARIO_PADRAO.ignorar;
  const tokens = String(mensagem).trim().split(/\s+/).map((t) => t.replace(/[.,!;:…]+$/u, '')).filter(Boolean);
  const ehIgnorada = (i, n) => ignorar.includes(tokens.slice(i, i + n).map(normalizar).join(' '));
  let mudou = true;
  while (mudou && tokens.length > 1) {
    mudou = false;
    for (const n of [2, 1]) {
      if (tokens.length > n && ehIgnorada(0, n)) { tokens.splice(0, n); mudou = true; break; }
      if (tokens.length > n && ehIgnorada(tokens.length - n, n)) { tokens.splice(tokens.length - n, n); mudou = true; break; }
    }
  }
  return tokens.join(' ');
}

export function detectarComando(mensagem, vocab, hoje) {
  const direto = lerComando(mensagem, vocab, hoje);
  if (direto) return direto;
  const limpa = semPontasIgnoradas(mensagem, vocab);
  return limpa && normalizar(limpa) !== normalizar(mensagem) ? lerComando(limpa, vocab, hoje) : null;
}
