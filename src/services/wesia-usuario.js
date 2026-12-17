import { buscarTodas, db, HttpError, q } from '../db.js';
import { limparModeloDoUsuario } from './wesia-classificador.js';
import { chaveEstabelecimento } from './extrato.js';
import { SIGNIFICADOS, limparCacheRobo } from './robo.js';

// Fase 2: o que a WESIA aprendeu sobre UMA pessoa (consultado e editado só pelo /admin,
// em Usuários > "WESIA aprendeu"). Nada daqui vale para outro usuário:
//   * palavras (robo_palavras com usuario_id), ensinadas no "Você quis dizer...?";
//   * estabelecimento -> categoria (categorias_aprendidas), quando ela corrige a categoria
//     no chat, na revisão de importação ou editando um lançamento;
//   * hábitos (wesia_habitos, fase 7).
// Na leitura, a preferência dela vence a regra global (ver robo.montarVocabulario e o chat).

// Categoria que a pessoa já escolheu para este estabelecimento (ou null).
export async function categoriaAprendida(usuarioId, descricao, tipo) {
  const chave = chaveEstabelecimento(descricao);
  if (!chave) return null;
  const { data } = await db.from('categorias_aprendidas').select('categoria_id').eq('usuario_id', usuarioId).eq('chave', chave).eq('tipo', tipo).maybeSingle();
  return data?.categoria_id ?? null;
}

// Correção de categoria vira preferência só dela, para esse estabelecimento.
export async function aprenderCategoria(usuarioId, descricao, tipo, categoriaId) {
  const chave = chaveEstabelecimento(descricao);
  if (!chave || !categoriaId || !tipo) return false;
  const { error } = await db.from('categorias_aprendidas').upsert(
    { usuario_id: usuarioId, chave, tipo, categoria_id: categoriaId, atualizado_em: new Date().toISOString() },
    { onConflict: 'usuario_id,chave,tipo' },
  );
  if (error) {
    console.warn('[wesia] preferência de categoria não salva:', error.message);
    return false;
  }
  limparModeloDoUsuario(usuarioId);
  return true;
}

// Sem `contaId`: hábitos de todas as contas da pessoa (visão do /admin).
export async function aprendizadoDoUsuario(usuarioId, contaId = null) {
  const [palavras, estabelecimentos, habitos] = await Promise.all([
    buscarTodas(() => db.from('robo_palavras').select('id, significado, palavra, ativo, criado_em').eq('usuario_id', usuarioId).order('id')),
    buscarTodas(() => db.from('categorias_aprendidas').select('id, chave, tipo, categoria_id, atualizado_em, categoria:categorias(nome, cor)').eq('usuario_id', usuarioId).order('id')),
    buscarTodas(() => {
      const c = db.from('wesia_habitos').select('id, tipo, chave, dados, alertar, atualizado_em').eq('usuario_id', usuarioId).eq('ignorado', false);
      return (contaId ? c.eq('conta_id', contaId) : c).order('id');
    }),
  ]);
  return {
    significados: SIGNIFICADOS,
    palavras: palavras.map((p) => ({ ...p, significado_nome: SIGNIFICADOS[p.significado] ?? p.significado })),
    estabelecimentos,
    habitos,
  };
}

export async function apagarPalavra(usuarioId, id) {
  const removida = await q(db.from('robo_palavras').delete().eq('id', id).eq('usuario_id', usuarioId).select('id').maybeSingle());
  if (!removida) throw new HttpError(404, 'Palavra não encontrada');
  limparCacheRobo(usuarioId);
}

export async function alterarEstabelecimento(usuarioId, id, categoriaId) {
  const salvo = await q(
    db.from('categorias_aprendidas').update({ categoria_id: categoriaId, atualizado_em: new Date().toISOString() }).eq('id', id).eq('usuario_id', usuarioId).select('id').maybeSingle(),
  );
  if (!salvo) throw new HttpError(404, 'Preferência não encontrada');
  limparModeloDoUsuario(usuarioId);
}

export async function apagarEstabelecimento(usuarioId, id) {
  const removida = await q(db.from('categorias_aprendidas').delete().eq('id', id).eq('usuario_id', usuarioId).select('id').maybeSingle());
  if (!removida) throw new HttpError(404, 'Preferência não encontrada');
  limparModeloDoUsuario(usuarioId);
}

// Esquece tudo que a WESIA aprendeu sobre a pessoa. Lançamentos e eventos (histórico de
// auditoria) ficam; o classificador individual passa a ignorar eventos anteriores ao reset.
export async function resetarAprendizado(usuarioId) {
  const [palavras, estabelecimentos, habitos] = await Promise.all([
    q(db.from('robo_palavras').delete().eq('usuario_id', usuarioId).select('id')),
    q(db.from('categorias_aprendidas').delete().eq('usuario_id', usuarioId).select('id')),
    q(db.from('wesia_habitos').delete().eq('usuario_id', usuarioId).select('id')),
  ]);
  const { preferencias } = await q(db.from('usuarios').select('preferencias').eq('id', usuarioId).single());
  await q(db.from('usuarios').update({ preferencias: { ...(preferencias ?? {}), wesia_resetada_em: new Date().toISOString() } }).eq('id', usuarioId));
  limparCacheRobo(usuarioId);
  limparModeloDoUsuario(usuarioId);
  return { palavras: palavras.length, estabelecimentos: estabelecimentos.length, habitos: habitos.length };
}
