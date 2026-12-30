import { buscarTodas, db, q, HttpError } from '../db.js';

// Metas (viagem, reserva de emergência...). O guardado não é digitado: é a soma
// dos investimentos ligados à meta menos as entradas de resgate, todos pagos.

export async function garantirMeta(req, id) {
  const meta = await q(db.from('metas').select('*').eq('id', id).eq('conta_id', req.conta.id).maybeSingle());
  if (!meta) throw new HttpError(400, 'Meta não encontrada');
  return meta;
}

export async function metasDaConta(contaId) {
  const metas = await buscarTodas(() => db.from('metas').select('*').eq('conta_id', contaId).order('criado_em').order('id'));
  if (!metas.length) return [];
  const movimentos = await buscarTodas(() =>
    db.from('transacoes').select('meta_id, tipo, valor').in('meta_id', metas.map((m) => m.id)).eq('status', 'pago').order('id'),
  );
  return metas.map((m) => {
    const guardado = movimentos
      .filter((t) => t.meta_id === m.id)
      .reduce((s, t) => s + (t.tipo === 'entrada' ? -1 : 1) * Number(t.valor), 0);
    const g = Math.round(Math.max(0, guardado) * 100) / 100;
    return { ...m, guardado: g, falta: Math.max(0, Math.round((m.valor_alvo - g) * 100) / 100), concluida: g >= Number(m.valor_alvo) };
  });
}
