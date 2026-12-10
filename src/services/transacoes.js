import { randomUUID } from 'node:crypto';
import { db, q, HttpError } from '../db.js';
import { competencia, partesLocais, vencimento } from '../datas.js';
import { faturaDe } from './cartoes.js';
import { dividirParcelas, somarMeses } from './fatura.js';
import { gerarLancamentos } from './recorrencias.js';
import { registrarLog } from './logs.js';

export const SELECT_TRANSACAO =
  '*, categoria:categorias(id, nome, cor), autor:usuarios(nome, email), cartao:cartoes(id, nome, cor), meta:metas(id, nome)';

// Só é possível escolher uma categoria própria (categorias são por usuário).
export async function garantirCategoria(req, categoriaId) {
  if (!categoriaId) return;
  const existe = await q(db.from('categorias').select('id').eq('id', categoriaId).eq('usuario_id', req.usuario.id).maybeSingle());
  if (!existe) throw new HttpError(400, 'Categoria não encontrada');
}

// Cria um lançamento. Se `recorrencia === 'mensal'`, cria a conta mensal e
// devolve o lançamento do primeiro mês. Com `parcelas` > 1, cria uma parcela por
// mês (ligadas por compra_id) e devolve a primeira.
// No cartão (`cartao`, o registro do cartão) o gasto já conta como feito; o que
// fica em aberto é a fatura, paga pela tela de cartões.
export async function criarTransacao(req, dados, origem = 'manual') {
  const contaId = req.conta.id;
  const cartao = dados.cartao ?? null;
  const base = {
    conta_id: contaId,
    tipo: dados.tipo,
    descricao: dados.descricao,
    valor: dados.valor,
    categoria_id: dados.categoria_id,
    meta_id: dados.meta_id ?? null,
    criado_por: req.usuario.id,
  };
  const status = cartao ? 'pago' : dados.status;
  const pagoEm = status === 'pago' && !cartao ? new Date().toISOString() : null;
  const parcelas = dados.parcelas ?? 1;
  let transacao;

  if (dados.recorrencia === 'mensal') {
    if (parcelas > 1) throw new HttpError(400, 'Conta mensal não pode ser parcelada');
    const partes = partesLocais(dados.data);
    const { meta_id, ...semMeta } = base;
    const recorrencia = await q(
      db.from('recorrencias')
        .insert({ ...semMeta, cartao_id: cartao?.id ?? null, dia_vencimento: partes.dia, inicio: competencia(partes) })
        .select()
        .single(),
    );
    await gerarLancamentos(contaId, dados.data);
    transacao = await q(
      db.from('transacoes')
        .update({ status, pago_em: pagoEm, origem })
        .eq('recorrencia_id', recorrencia.id)
        .eq('competencia', recorrencia.inicio)
        .select(SELECT_TRANSACAO)
        .maybeSingle(),
    );
    if (!transacao) throw new HttpError(400, 'Conta mensal criada, mas a data inicial está mais de 12 meses à frente');
    await registrarLog(req, 'recorrencia.criar', {
      entidade: 'recorrencia',
      entidadeId: recorrencia.id,
      detalhes: { descricao: base.descricao, valor: base.valor, tipo: base.tipo, dia: partes.dia, cartao: cartao?.nome },
    });
  } else {
    const partes = partesLocais(dados.data);
    const compraId = parcelas > 1 ? randomUUID() : null;
    const linhas = dividirParcelas(dados.valor, parcelas).map((valor, k) => {
      // Parcela k: mesmo dia, k meses depois. Sem cartão, só a primeira segue a situação escolhida.
      const data = k === 0 ? dados.data.toISOString() : vencimento(somarMeses(partes, k), partes.dia);
      const statusParcela = k === 0 || cartao ? status : 'a_pagar';
      return {
        ...base,
        valor,
        data,
        status: statusParcela,
        pago_em: statusParcela === 'pago' ? pagoEm : null,
        origem,
        cartao_id: cartao?.id ?? null,
        fatura: cartao ? competencia(faturaDe(cartao, new Date(data))) : null,
        compra_id: compraId,
        parcela: compraId ? k + 1 : null,
        parcelas: compraId ? parcelas : null,
      };
    });
    const criadas = await q(db.from('transacoes').insert(linhas).select(SELECT_TRANSACAO));
    transacao = criadas.find((t) => (t.parcela ?? 1) === 1) ?? criadas[0];
  }

  await registrarLog(req, 'transacao.criar', {
    entidade: 'transacao',
    entidadeId: transacao.id,
    detalhes: {
      descricao: transacao.descricao,
      valor: dados.valor,
      tipo: transacao.tipo,
      status: transacao.status,
      origem,
      ...(cartao ? { cartao: cartao.nome } : {}),
      ...(parcelas > 1 ? { parcelas } : {}),
    },
  });
  return transacao;
}
