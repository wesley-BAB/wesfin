import { Router } from 'express';
import { buscarTodas, db, HttpError } from '../db.js';
import { registrarLog } from '../services/logs.js';
import { normalizar } from '../services/parser.js';
import { MINIMO_PROMOCAO, SIGNIFICADOS, candidatasAPromocao, limparCacheRobo } from '../services/robo.js';
import { STATUS_FILA } from '../services/aprendizado.js';
import { DESCRICOES_PADRAO, TEXTOS_PADRAO } from '../services/robo-padrao.js';
import * as v from '../validacao.js';
import autonomia from './adminAutonomia.js';

// Treinamento da WESIA pelo /admin: vocabulário (robo_palavras) e textos (robo_respostas).
const router = Router();

// Como q(), mas avisa de forma clara se a migração 005 ainda não foi rodada.
async function consulta(c) {
  return (await consultaComTotal(c)).data;
}

// Igual, mas devolve também o `count` (listas paginadas).
async function consultaComTotal(c) {
  const { data, count, error } = await c;
  if (!error) return { data, count };
  if (error.code === '23505') throw new HttpError(409, 'Essa palavra já existe com esse significado');
  if (error.code === 'PGRST205' || error.code === '42P01') {
    throw new HttpError(503, 'Tabelas da WESIA não encontradas. Rode supabase/migracao_005_robo.sql no Supabase.');
  }
  throw new Error(`Supabase: ${error.message}`);
}

const significado = (valor) => v.umDe(valor, Object.keys(SIGNIFICADOS), 'Significado');
// Guardada já sem acento e em minúsculas, do jeito que a WESIA compara.
// Acima do limite dá erro claro (nada é cortado em silêncio).
export const LIMITE_PALAVRA = 100;
const palavra = (valor) => normalizar(v.texto(valor, 'a palavra', { max: LIMITE_PALAVRA })).replace(/\s+/g, ' ');

async function alterou(req, acao, detalhes) {
  limparCacheRobo();
  await registrarLog(req, `admin.robo.${acao}`, { entidade: 'robo', detalhes: { admin: req.admin.usuario, ...detalhes } });
}

// Vocabulário global (usuario_id null). As palavras que cada usuário ensinou no chat
// aparecem na fila, como sugestões de promoção.
router.get('/', async (req, res) => {
  const [palavras, respostas, total] = await Promise.all([
    buscarTodas(
      () => db.from('robo_palavras').select('id, significado, palavra, ativo, criado_em').is('usuario_id', null).order('significado').order('palavra').order('id'),
      { executar: consulta },
    ),
    buscarTodas(() => db.from('robo_respostas').select('chave, texto, descricao, atualizado_em').order('chave'), { executar: consulta }),
    db.from('robo_palavras').select('id', { count: 'exact', head: true }).is('usuario_id', null),
  ]);
  if (total.error) throw new Error(`Supabase: ${total.error.message}`);
  // Se um dia vier menos do que o banco tem, aparece no log em vez de sumir em silêncio.
  if (total.count !== palavras.length) console.warn(`[admin robo] ${palavras.length} palavras carregadas de ${total.count}`);
  // Textos que ainda não estão na tabela aparecem com o padrão (salvar cria a linha).
  const faltando = Object.keys(TEXTOS_PADRAO)
    .filter((chave) => !respostas.some((r) => r.chave === chave))
    .map((chave) => ({ chave, texto: TEXTOS_PADRAO[chave], descricao: DESCRICOES_PADRAO[chave] ?? null, atualizado_em: null }));
  res.json({ significados: SIGNIFICADOS, palavras, total_palavras: total.count, respostas: [...respostas, ...faltando] });
});

router.post('/palavras', async (req, res) => {
  const dados = { significado: significado(req.body?.significado), palavra: palavra(req.body?.palavra) };
  const criada = await consulta(db.from('robo_palavras').insert({ ...dados, usuario_id: null }).select().single());
  await alterou(req, 'adicionar_palavra', dados);
  res.status(201).json(criada);
});

router.patch('/palavras/:id', async (req, res) => {
  const id = v.id(req.params.id);
  const dados = {};
  if (req.body?.significado !== undefined) dados.significado = significado(req.body.significado);
  if (req.body?.palavra !== undefined) dados.palavra = palavra(req.body.palavra);
  if (req.body?.ativo !== undefined) dados.ativo = Boolean(req.body.ativo);
  const atualizada = await consulta(db.from('robo_palavras').update(dados).eq('id', id).select().maybeSingle());
  if (!atualizada) throw new HttpError(404, 'Palavra não encontrada');
  await alterou(req, 'alterar_palavra', { id, ...dados });
  res.json(atualizada);
});

router.delete('/palavras/:id', async (req, res) => {
  const id = v.id(req.params.id);
  const removida = await consulta(db.from('robo_palavras').delete().eq('id', id).select().maybeSingle());
  if (!removida) throw new HttpError(404, 'Palavra não encontrada');
  await alterou(req, 'excluir_palavra', { significado: removida.significado, palavra: removida.palavra });
  res.status(204).end();
});

// Respostas: as chaves são as que a WESIA usa no código; aqui só se altera o texto
// (ou volta ao texto original).
router.patch('/respostas/:chave', async (req, res) => {
  const chave = v.umDe(req.params.chave, Object.keys(TEXTOS_PADRAO), 'Resposta');
  const texto = req.body?.restaurar ? TEXTOS_PADRAO[chave] : v.texto(req.body?.texto, 'o texto', { max: 2000 });
  const salva = await consulta(
    db.from('robo_respostas')
      .upsert({ chave, texto, descricao: DESCRICOES_PADRAO[chave], atualizado_em: new Date().toISOString() }, { defaultToNull: false })
      .select()
      .single(),
  );
  await alterou(req, 'alterar_resposta', { chave });
  res.json(salva);
});

// ---------- Fila de aprendizado (robo_fila, migração 014) ----------

const POR_PAGINA = 30;
const revisao = (req) => ({ revisado_por: req.admin.usuario, revisado_em: new Date().toISOString() });

// Palavra passa a valer para todos. As cópias por usuário ficam (reverter a promoção não
// tira de quem ensinou), e o candidato registra a promoção manual na auditoria.
async function tornarGlobal(dados, req) {
  await consulta(db.from('robo_palavras').upsert({ ...dados, usuario_id: null, ativo: true }, { onConflict: 'significado,palavra,usuario_id' }));
  await consulta(db.from('wesia_candidatos').upsert({ ...dados }, { onConflict: 'significado,palavra', ignoreDuplicates: true }));
  const c = await consulta(db.from('wesia_candidatos').select('*').eq('significado', dados.significado).eq('palavra', dados.palavra).single());
  if (c.estado !== 'promovido') {
    const agora = new Date().toISOString();
    await consulta(db.from('wesia_candidatos').update({ estado: 'promovido', promovido_em: agora, promovido_por: req.admin.usuario, motivo: null, atualizado_em: agora }).eq('id', c.id));
    await consulta(db.from('wesia_auditoria').insert({ candidato_id: c.id, acao: 'promover', de: c.estado, para: 'promovido', por: req.admin.usuario, motivo: 'aprovado na fila/promoção manual' }));
  }
  limparCacheRobo();
}

// Totais por status e, das pendentes, por tipo de evento.
router.get('/fila/resumo', async (req, res) => {
  const linhas = await consulta(db.rpc('robo_fila_resumo'));
  const porStatus = Object.fromEntries(STATUS_FILA.map((s) => [s, 0]));
  const porTipo = {};
  let ocorrenciasPendentes = 0;
  for (const l of linhas) {
    porStatus[l.status] += Number(l.itens);
    if (l.status === 'pendente') {
      porTipo[l.tipo_evento] = Number(l.itens);
      ocorrenciasPendentes += Number(l.ocorrencias);
    }
  }
  res.json({ por_status: porStatus, pendentes_por_tipo: porTipo, ocorrencias_pendentes: ocorrenciasPendentes });
});

// ?status=pendente&pagina=1 — as que mais se repetem primeiro.
router.get('/fila', async (req, res) => {
  const status = v.umDe(req.query.status ?? 'pendente', STATUS_FILA, 'Status');
  const pagina = Math.max(1, Math.min(10_000, Number.parseInt(req.query.pagina, 10) || 1));
  const inicio = (pagina - 1) * POR_PAGINA;
  const { data, count } = await consultaComTotal(
    db
      .from('robo_fila')
      .select('*', { count: 'exact' })
      .eq('status', status)
      .order('ocorrencias', { ascending: false })
      .order('criado_em', { ascending: true })
      .order('id')
      .range(inicio, inicio + POR_PAGINA - 1),
  );
  res.json({ itens: data, total: count ?? 0, pagina, por_pagina: POR_PAGINA });
});

async function itemPendente(id) {
  const item = await consulta(db.from('robo_fila').select('*').eq('id', id).maybeSingle());
  if (!item) throw new HttpError(404, 'Item não encontrado');
  if (item.status !== 'pendente') throw new HttpError(409, 'Este item já foi revisado');
  return item;
}

// Aprovar = a palavra entra no vocabulário global com o significado escolhido.
router.post('/fila/:id/aprovar', async (req, res) => {
  const id = v.id(req.params.id);
  const dados = { significado: significado(req.body?.significado), palavra: palavra(req.body?.palavra) };
  await itemPendente(id);
  await tornarGlobal(dados, req);
  const item = await consulta(
    db.from('robo_fila')
      .update({ status: 'aprovada', sugestao_significado: dados.significado, sugestao_palavra: dados.palavra, ...revisao(req) })
      .eq('id', id)
      .eq('status', 'pendente')
      .select()
      .maybeSingle(),
  );
  if (!item) throw new HttpError(409, 'Este item já foi revisado');
  await alterou(req, 'aprovar_fila', { id, ...dados });
  res.json(item);
});

router.post('/fila/:id/rejeitar', async (req, res) => {
  const id = v.id(req.params.id);
  const observacao = typeof req.body?.observacao === 'string' && req.body.observacao.trim()
    ? v.texto(req.body.observacao, 'a observação', { max: 300 })
    : null;
  await itemPendente(id);
  const item = await consulta(
    db.from('robo_fila').update({ status: 'rejeitada', observacao, ...revisao(req) }).eq('id', id).eq('status', 'pendente').select().maybeSingle(),
  );
  if (!item) throw new HttpError(409, 'Este item já foi revisado');
  await registrarLog(req, 'admin.robo.rejeitar_fila', { entidade: 'robo', detalhes: { admin: req.admin.usuario, id } });
  res.json(item);
});

// ---------- Promoção: palavras aprendidas por vários usuários ----------

async function candidatas() {
  const [doUsuarios, globais] = await Promise.all([
    buscarTodas(() => db.from('robo_palavras').select('significado, palavra, usuario_id').eq('ativo', true).not('usuario_id', 'is', null).order('id'), { executar: consulta }),
    buscarTodas(() => db.from('robo_palavras').select('significado, palavra').is('usuario_id', null).order('id'), { executar: consulta }),
  ]);
  return candidatasAPromocao(doUsuarios, globais);
}

router.get('/promocoes', async (req, res) => {
  res.json({ minimo: MINIMO_PROMOCAO, significados: SIGNIFICADOS, candidatas: await candidatas() });
});

// Sempre manual nesta versão: o admin aprova uma candidata por vez.
router.post('/promocoes', async (req, res) => {
  const dados = { significado: significado(req.body?.significado), palavra: palavra(req.body?.palavra) };
  const candidata = (await candidatas()).find((c) => c.significado === dados.significado && c.palavra === dados.palavra);
  if (!candidata) throw new HttpError(409, `Essa palavra não tem ${MINIMO_PROMOCAO}+ usuários ou já é global`);
  await tornarGlobal(dados, req);
  // Itens da fila que pediam a mesma palavra saem como promovidos.
  await consulta(
    db.from('robo_fila')
      .update({ status: 'promovida', ...revisao(req) })
      .eq('status', 'pendente')
      .eq('sugestao_significado', dados.significado)
      .eq('sugestao_palavra', dados.palavra),
  );
  await alterou(req, 'promover_palavra', { ...dados, usuarios: candidata.usuarios });
  res.json({ ...dados, usuarios: candidata.usuarios });
});

router.use('/autonomia', autonomia);

export default router;
