import { db, q, HttpError } from '../db.js';
import { competencia, mesAtual, partesLocais, vencimento } from '../datas.js';
import { diasDaFatura, faturaDaCompra, somarMeses } from './fatura.js';

// Cartões de crédito da conta. A fatura de um mês é a soma das compras com
// `fatura` naquele mês; paga = existe a linha em `faturas`.

const POR_PAGINA = 1000;
const MESES_HISTORICO = 24; // faturas mais antigas que isso não entram no limite usado

export const cartoesDaConta = (contaId) =>
  q(db.from('cartoes').select('*').eq('conta_id', contaId).eq('ativo', true).order('nome'));

export async function garantirCartao(req, id) {
  const cartao = await q(db.from('cartoes').select('*').eq('id', id).eq('conta_id', req.conta.id).eq('ativo', true).maybeSingle());
  if (!cartao) throw new HttpError(400, 'Cartão não encontrado');
  return cartao;
}

// Mês da fatura de uma compra feita em `data` (Date).
export const faturaDe = (cartao, data) => faturaDaCompra(partesLocais(data), cartao);

// Fechamento e vencimento (ISO) da fatura do mês `mes` ({ ano, mes }).
export function datasDaFatura(cartao, mes) {
  const { fechamento, vencimento: venc } = diasDaFatura(mes, cartao);
  return { fechamento: vencimento(fechamento, fechamento.dia), vencimento: vencimento(venc, venc.dia) };
}

const mesDeCompetencia = (texto) => ({ ano: Number(texto.slice(0, 4)), mes: Number(texto.slice(5, 7)) });

async function comprasDosCartoes(ids, desde) {
  const todas = [];
  for (let de = 0; ; de += POR_PAGINA) {
    const pagina = await q(
      db.from('transacoes')
        .select('cartao_id, fatura, valor')
        .in('cartao_id', ids)
        .gte('fatura', desde)
        .range(de, de + POR_PAGINA - 1),
    );
    todas.push(...pagina);
    if (pagina.length < POR_PAGINA) return todas;
  }
}

// Cada cartão com o limite usado (faturas em aberto), a fatura atual e as faturas em aberto.
export async function resumoCartoes(contaId) {
  const cartoes = await cartoesDaConta(contaId);
  if (!cartoes.length) return [];
  const ids = cartoes.map((c) => c.id);
  const desde = competencia(somarMeses(mesAtual(), -MESES_HISTORICO));
  const [compras, pagas] = await Promise.all([
    comprasDosCartoes(ids, desde),
    q(db.from('faturas').select('cartao_id, competencia, paga_em').in('cartao_id', ids).gte('competencia', desde)),
  ]);
  const paga = new Set(pagas.map((f) => `${f.cartao_id}|${f.competencia}`));
  const agora = new Date();

  return cartoes.map((c) => {
    const totais = {};
    for (const t of compras) if (t.cartao_id === c.id) totais[t.fatura] = (totais[t.fatura] ?? 0) + Number(t.valor);
    const montar = (comp) => ({
      competencia: comp,
      total: Math.round((totais[comp] ?? 0) * 100) / 100,
      paga: paga.has(`${c.id}|${comp}`),
      ...datasDaFatura(c, mesDeCompetencia(comp)),
    });
    const abertas = Object.keys(totais).sort().map(montar).filter((f) => !f.paga && f.total > 0);
    const usado = abertas.reduce((s, f) => s + f.total, 0);
    return {
      ...c,
      usado: Math.round(usado * 100) / 100,
      disponivel: c.limite ? Math.round((c.limite - usado) * 100) / 100 : null,
      atual: montar(competencia(faturaDe(c, agora))),
      abertas,
    };
  });
}

// Uma fatura com as compras.
export async function detalharFatura(cartao, mes) {
  const comp = competencia(mes);
  const [itens, paga] = await Promise.all([
    q(
      db.from('transacoes')
        .select('id, descricao, valor, data, parcela, parcelas, categoria:categorias(id, nome, cor)')
        .eq('cartao_id', cartao.id)
        .eq('fatura', comp)
        .order('data')
        .limit(2000),
    ),
    q(db.from('faturas').select('paga_em').eq('cartao_id', cartao.id).eq('competencia', comp).maybeSingle()),
  ]);
  const datas = datasDaFatura(cartao, mes);
  return {
    competencia: comp,
    itens,
    total: Math.round(itens.reduce((s, t) => s + Number(t.valor), 0) * 100) / 100,
    paga: Boolean(paga),
    paga_em: paga?.paga_em ?? null,
    fechada: new Date() >= new Date(datas.fechamento),
    ...datas,
  };
}
