import { db, q } from '../db.js';
import { resumoCartoes } from './cartoes.js';
import { gerarLancamentos } from './recorrencias.js';

// O que vence até `dias` dias à frente (e o que já venceu): contas em aberto
// e faturas de cartão não pagas. Usado no início do app, no chat e nas
// notificações do celular.
export async function lembretesDaConta(contaId, dias = 3) {
  const agora = new Date();
  const limite = new Date(agora.getTime() + (dias + 1) * 86_400_000);
  await gerarLancamentos(contaId, limite);

  const [contas, cartoes] = await Promise.all([
    q(
      db.from('transacoes')
        .select('id, tipo, descricao, valor, data')
        .eq('conta_id', contaId)
        .eq('status', 'a_pagar')
        .in('tipo', ['saida', 'entrada'])
        .lt('data', limite.toISOString())
        .order('data')
        .limit(50),
    ),
    resumoCartoes(contaId),
  ]);

  const itens = contas.map((t) => ({
    tipo: t.tipo === 'entrada' ? 'receber' : 'conta',
    id: t.id,
    descricao: t.descricao,
    valor: Number(t.valor),
    vencimento: t.data,
  }));
  for (const c of cartoes) {
    for (const f of c.abertas) {
      if (new Date(f.vencimento) >= limite) continue;
      itens.push({ tipo: 'fatura', id: `${c.id}|${f.competencia}`, cartao_id: c.id, descricao: `Fatura ${c.nome}`, valor: f.total, vencimento: f.vencimento });
    }
  }
  return itens
    .map((i) => ({ ...i, atrasado: new Date(i.vencimento) < agora }))
    .sort((a, b) => new Date(a.vencimento) - new Date(b.vencimento));
}
