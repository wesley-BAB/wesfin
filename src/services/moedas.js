import { lerValor, normalizar } from './parser.js';

// Moedas que a WESIA cota no chat ("cotação do bitcoin", "libra hoje", "100 pesos
// argentinos"). Fonte: AwesomeAPI (par MOEDA-BRL). A tela Câmbio usa só USD e EUR.
export const MOEDAS_WESIA = {
  USD: { nome: 'Dólar', simbolo: 'US$', apelidos: ['dolar', 'dolares', 'usd', 'dolar americano', 'dolares americanos'] },
  EUR: { nome: 'Euro', simbolo: '€', apelidos: ['euro', 'euros', 'eur'] },
  GBP: { nome: 'Libra esterlina', simbolo: '£', apelidos: ['libra', 'libras', 'gbp', 'libra esterlina', 'libras esterlinas'] },
  ARS: { nome: 'Peso argentino', simbolo: 'ARS', apelidos: ['peso argentino', 'pesos argentinos', 'ars'] },
  BTC: { nome: 'Bitcoin', simbolo: 'BTC', apelidos: ['bitcoin', 'bitcoins', 'btc'] },
  ETH: { nome: 'Ethereum', simbolo: 'ETH', apelidos: ['ethereum', 'eth'] },
  JPY: { nome: 'Iene', simbolo: '¥', apelidos: ['iene', 'ienes', 'jpy'] },
  CAD: { nome: 'Dólar canadense', simbolo: 'C$', apelidos: ['dolar canadense', 'dolares canadenses', 'cad'] },
  CHF: { nome: 'Franco suíço', simbolo: 'CHF', apelidos: ['franco suico', 'francos suicos', 'chf'] },
  AUD: { nome: 'Dólar australiano', simbolo: 'A$', apelidos: ['dolar australiano', 'dolares australianos', 'aud'] },
  CNY: { nome: 'Yuan', simbolo: 'CN¥', apelidos: ['yuan', 'yuans', 'iuane', 'cny'] },
};

const APELIDOS = new Map(Object.entries(MOEDAS_WESIA).flatMap(([moeda, m]) => m.apelidos.map((a) => [a, moeda])));
// Palavras em volta do nome da moeda que não mudam o pedido.
const SOBRAS = new Set(['cotacao', 'cotacoes', 'cambio', 'do', 'da', 'de', 'o', 'a', 'hoje', 'agora', 'quanto', 'qual', 'e', 'esta', 'ta', 'vale', 'valor', 'preco', 'ao', 'em', 'reais', 'real']);
const palavras = (mensagem) => normalizar(mensagem).replace(/[?!.…]+$/u, '').split(/\s+/).filter(Boolean);

// "cotação do bitcoin", "libra hoje", "quanto está o peso argentino?" -> { moeda: 'BTC' }.
// Só reconhece se, tirando as SOBRAS, sobra exatamente o nome de uma moeda.
export function lerPedidoCotacao(mensagem) {
  const resto = palavras(mensagem).filter((p) => !SOBRAS.has(p)).join(' ');
  const moeda = APELIDOS.get(resto);
  return moeda ? { moeda } : null;
}

// "100 dólares", "50 euros em reais", "quanto é 0,5 bitcoin?" -> { valor, moeda }.
export function lerConversao(mensagem) {
  const m = /^(?:quanto (?:e|da|sao|custa|vale) )?r?\$?\s*([\d.,]+)\s*(.+?)(?: em reais)?$/.exec(palavras(mensagem).join(' '));
  if (!m) return null;
  const moeda = APELIDOS.get(m[2]);
  const valor = moeda ? lerValor(m[1]) : null;
  return valor ? { valor, moeda } : null;
}
