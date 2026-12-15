import { db, q, HttpError } from '../db.js';
import { MOEDAS_WESIA } from './moedas.js';

// Cotações (AwesomeAPI: pública, sem chave). A última de cada moeda fica no banco
// (tabela cotacoes): só busca de novo depois de VALIDADE_MS e, se a fonte cair,
// devolve a salva com `desatualizada: true`. A tela Câmbio usa MOEDAS (dólar e euro);
// a WESIA também cota as outras de MOEDAS_WESIA, uma de cada vez.
export const FONTE_NOME = 'AwesomeAPI';
const FONTE = 'https://economia.awesomeapi.com.br/json/last/';
const VALIDADE_MS = 5 * 60_000;
export const MOEDAS = ['USD', 'EUR'];

const numero = (x) => Math.round(Number(x) * 100_000_000) / 100_000_000;
const publica = (c, desatualizada = false) => ({
  moeda: c.moeda,
  compra: Number(c.compra),
  venda: Number(c.venda),
  variacao: Number(c.variacao),
  maxima: c.maxima === null ? null : Number(c.maxima),
  minima: c.minima === null ? null : Number(c.minima),
  cotado_em: c.cotado_em,
  desatualizada,
});

async function buscarNaFonte(moedas) {
  const resposta = await fetch(`${FONTE}${moedas.map((m) => `${m}-BRL`).join(',')}`, { signal: AbortSignal.timeout(5000) });
  if (!resposta.ok) throw new Error(`fonte respondeu ${resposta.status}`);
  const dados = await resposta.json();
  return moedas.map((moeda) => {
    const c = dados[`${moeda}BRL`];
    if (!c || !(Number(c.bid) > 0)) throw new Error(`sem cotação de ${moeda}`);
    return {
      moeda,
      compra: numero(c.bid),
      venda: numero(c.ask),
      variacao: numero(c.pctChange),
      maxima: numero(c.high),
      minima: numero(c.low),
      cotado_em: new Date(Number(c.timestamp) * 1000).toISOString(),
      atualizado_em: new Date().toISOString(),
    };
  });
}

// As cotações de `moedas`, do banco se ainda valem, senão da fonte.
async function cotar(moedas) {
  const salvas = await q(db.from('cotacoes').select('*').in('moeda', moedas));
  const frescas = salvas.length === moedas.length && salvas.every((c) => Date.now() - new Date(c.atualizado_em).getTime() < VALIDADE_MS);
  if (frescas) return moedas.map((m) => publica(salvas.find((c) => c.moeda === m)));
  try {
    const novas = await buscarNaFonte(moedas);
    await q(db.from('cotacoes').upsert(novas, { onConflict: 'moeda' }));
    return novas.map((c) => publica(c));
  } catch (e) {
    console.warn('[cotacoes] fonte indisponível:', e.message);
    if (!salvas.length) throw new HttpError(503, 'Cotação indisponível agora, tente em instantes');
    return moedas.filter((m) => salvas.some((c) => c.moeda === m)).map((m) => publica(salvas.find((c) => c.moeda === m), true));
  }
}

export const cotacoes = () => cotar(MOEDAS);

export async function cotacaoDe(moeda) {
  if (!MOEDAS_WESIA[moeda]) throw new HttpError(400, 'Moeda não suportada');
  return (await cotar([moeda]))[0];
}
