import { Router } from 'express';
import { buscarTodas, db, HttpError } from '../db.js';
import { registrarLog } from '../services/logs.js';
import { normalizar } from '../services/parser.js';
import { SIGNIFICADOS, limparCacheRobo } from '../services/robo.js';
import { CONFIG_PADRAO, carregarConfig, limparCacheConfig, validarConfig } from '../services/wesia-config.js';
import { parecePessoal } from '../services/wesia-eventos.js';
import { calibracao } from '../services/wesia-confianca.js';
import {
  ESTADOS, cicloDeAutonomia, promover, quarentena, reativar, reavaliarCandidato, rejeitar, reverter, simularCandidato,
} from '../services/wesia-candidatos.js';
import { limparCacheModelo, treinarModeloGlobal } from '../services/wesia-classificador.js';
import * as v from '../validacao.js';

// /admin > Treinamento da IA > Autonomia: métricas, calibração, candidatos, quarentena,
// simulação, configuração e o classificador. Nada aqui mostra usuário, frase de usuário
// ou valores: só contagens, palavras do vocabulário e frases sintéticas.
const router = Router();

async function consulta(c) {
  const { data, error } = await c;
  if (error) {
    if (error.code === 'PGRST205' || error.code === '42P01' || error.code === 'PGRST202') {
      throw new HttpError(503, 'Tabelas da autonomia não encontradas. Rode supabase/migracao_019_wesia_autonomia.sql (npm run migrar).');
    }
    throw new Error(`Supabase: ${error.message}`);
  }
  return data;
}

const LIMITE_PALAVRA = 100;
const significado = (valor) => v.umDe(valor, Object.keys(SIGNIFICADOS), 'Significado');
const palavra = (valor) => normalizar(v.texto(valor, 'a palavra', { max: LIMITE_PALAVRA })).replace(/\s+/g, ' ');
const motivo = (valor) => (typeof valor === 'string' && valor.trim() ? v.texto(valor, 'o motivo', { max: 300 }) : null);
const dias = (valor) => Math.max(1, Math.min(365, Number.parseInt(valor, 10) || 30));
const idCandidato = (valor) => {
  const id = Number.parseInt(valor, 10);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, 'Candidato inválido');
  return id;
};
// Palavra que parece dado pessoal aparece mascarada nas listas agregadas.
const mascarar = (p) => (parecePessoal(p) || parecePessoal(p.replace(/^\p{L}/u, (c) => c.toUpperCase())) ? '•••• (possível dado pessoal)' : p);

async function log(req, acao, detalhes = {}) {
  await registrarLog(req, `admin.wesia.${acao}`, { entidade: 'wesia', detalhes: { admin: req.admin.usuario, ...detalhes } });
}

// ---------- Visão geral ----------

router.get('/resumo', async (req, res) => {
  const periodo = dias(req.query.dias);
  const desde = new Date(Date.now() - periodo * 86_400_000).toISOString();
  const [linhas, resolvidos, candidatos, modelo, config] = await Promise.all([
    consulta(db.rpc('wesia_resumo_eventos', { p_desde: desde })),
    buscarTodas(() =>
      db.from('wesia_eventos').select('confianca, faixa, resposta, alteracoes, origem, acao, criado_em, resolvido_em').gte('criado_em', desde).not('resposta', 'is', null).order('id'),
      { executar: consulta },
    ),
    buscarTodas(() => db.from('wesia_candidatos').select('estado').order('id'), { executar: consulta }),
    consulta(db.from('wesia_modelos').select('versao, metricas, criado_em, criado_por').eq('escopo', 'global').eq('ativo', true).order('versao', { ascending: false }).limit(1)),
    carregarConfig(),
  ]);
  const soma = (f) => linhas.filter(f).reduce((s, l) => s + Number(l.eventos), 0);
  const doChat = (l) => ['chat', 'voz', 'guiado'].includes(l.origem);
  const totais = {
    processadas: soma(doChat),
    gravadas_direto: soma((l) => doChat(l) && l.acao === 'gravou'),
    pediu_confirmacao: soma((l) => doChat(l) && (l.acao === 'confirmar' || l.acao === 'conflito')),
    conflitos: soma((l) => l.acao === 'conflito'),
    confirmadas: soma((l) => l.resposta === 'confirmou'),
    corrigidas: soma((l) => l.resposta === 'editou' || l.resposta === 'corrigiu'),
    negadas: soma((l) => l.resposta === 'negou'),
    desfeitas: soma((l) => l.resposta === 'desfez' || l.resposta === 'apagou'),
    nao_entendidas: soma((l) => l.acao === 'nao_entendeu'),
    pediu_dado: soma((l) => l.acao === 'pedir_dado'),
    consultas: soma((l) => l.acao === 'consulta'),
    importacoes: soma((l) => l.acao === 'revisao'),
  };
  const porOrigem = {};
  for (const l of linhas) porOrigem[l.origem] = (porOrigem[l.origem] ?? 0) + Number(l.eventos);
  const porEstado = Object.fromEntries(ESTADOS.map((e) => [e, candidatos.filter((c) => c.estado === e).length]));
  res.json({
    dias: periodo,
    totais,
    por_origem: porOrigem,
    calibracao: calibracao(resolvidos, { janela: config.sinais.janela_minutos }),
    candidatos: porEstado,
    modelo: modelo[0] ?? null,
    classificador_ligado: config.classificador.ligado,
  });
});

// Palavras/regras com maior acerto e maior erro (sinais somados).
router.get('/regras', async (req, res) => {
  const [linhas, globais] = await Promise.all([
    consulta(db.rpc('wesia_estatisticas_regras', { p_desde: null, p_chave: null })),
    buscarTodas(() => db.from('robo_palavras').select('significado, palavra').is('usuario_id', null).order('id'), { executar: consulta }),
  ]);
  const ehGlobal = new Set(globais.map((g) => `${g.significado}|${g.palavra}`));
  const regras = linhas
    .map((l) => {
      const [sig, pal] = l.chave.split('|');
      const acertos = Number(l.acertos);
      const erros = Number(l.erros);
      // Palavra individual usada por menos de 2 pessoas não aparece com o texto.
      const visivel = ehGlobal.has(l.chave) || Number(l.usuarios) >= 2;
      return {
        significado: sig, significado_nome: SIGNIFICADOS[sig] ?? sig, palavra: visivel ? mascarar(pal) : '•••• (individual)', global: ehGlobal.has(l.chave),
        acertos, erros, usos: acertos + erros, usuarios: Number(l.usuarios), precisao: acertos + erros ? Math.round((acertos / (acertos + erros)) * 1000) / 1000 : null,
      };
    })
    .filter((r) => r.usos > 0);
  res.json({
    mais_acertos: [...regras].sort((a, b) => b.acertos - a.acertos).slice(0, 15),
    mais_erros: [...regras].filter((r) => r.erros > 0).sort((a, b) => b.erros - a.erros || (a.precisao ?? 1) - (b.precisao ?? 1)).slice(0, 15),
  });
});

// Aprendizados individuais agregados: quantas palavras e preferências, sem usuário.
router.get('/aprendizados', async (req, res) => {
  const [palavras, estabelecimentos] = await Promise.all([
    buscarTodas(() => db.from('robo_palavras').select('significado, palavra, usuario_id').not('usuario_id', 'is', null).order('id'), { executar: consulta }),
    buscarTodas(() => db.from('categorias_aprendidas').select('chave, usuario_id').order('id'), { executar: consulta }),
  ]);
  const porSignificado = {};
  for (const p of palavras) {
    const g = (porSignificado[p.significado] ??= { significado: p.significado, nome: SIGNIFICADOS[p.significado] ?? p.significado, palavras: new Set(), usuarios: new Set() });
    g.palavras.add(p.palavra);
    g.usuarios.add(p.usuario_id);
  }
  // Estabelecimentos aprendidos por 3+ pessoas (k-anonimato): só a chave e quantas pessoas.
  const porChave = new Map();
  for (const e of estabelecimentos) porChave.set(e.chave, (porChave.get(e.chave) ?? new Set()).add(e.usuario_id));
  res.json({
    palavras_individuais: palavras.length,
    pessoas_com_palavras: new Set(palavras.map((p) => p.usuario_id)).size,
    por_significado: Object.values(porSignificado).map((g) => ({ significado: g.significado, nome: g.nome, palavras: g.palavras.size, usuarios: g.usuarios.size })).sort((a, b) => b.palavras - a.palavras),
    preferencias_de_categoria: estabelecimentos.length,
    pessoas_com_preferencias: new Set(estabelecimentos.map((e) => e.usuario_id)).size,
    estabelecimentos_comuns: [...porChave].filter(([chave, u]) => u.size >= 3 && !parecePessoal(chave)).map(([chave, u]) => ({ chave, usuarios: u.size })).sort((a, b) => b.usuarios - a.usuarios).slice(0, 20),
  });
});

// ---------- Candidatos ----------

router.get('/candidatos', async (req, res) => {
  const estado = req.query.estado ? v.umDe(req.query.estado, ESTADOS, 'Estado') : null;
  let c = db.from('wesia_candidatos').select('*').order('atualizado_em', { ascending: false }).limit(200);
  if (estado) c = c.eq('estado', estado);
  const candidatos = await consulta(c);
  const ids = candidatos.map((x) => x.id);
  const auditoria = ids.length
    ? await consulta(db.from('wesia_auditoria').select('candidato_id, acao, de, para, por, motivo, evidencias, criado_em').in('candidato_id', ids).order('criado_em', { ascending: false }).limit(1000))
    : [];
  res.json({
    significados: SIGNIFICADOS,
    limite_palavra: LIMITE_PALAVRA,
    candidatos: candidatos.map((x) => ({
      ...x,
      // Individual com 1 pessoa: a palavra pode ser algo dela; mascarada se parecer pessoal.
      palavra: x.estado === 'individual' ? mascarar(x.palavra) : x.palavra,
      significado_nome: SIGNIFICADOS[x.significado] ?? x.significado,
      historico: auditoria.filter((a) => a.candidato_id === x.id).slice(0, 10),
    })),
  });
});

async function candidato(id) {
  const c = await consulta(db.from('wesia_candidatos').select('*').eq('id', id).maybeSingle());
  if (!c) throw new HttpError(404, 'Candidato não encontrado');
  return c;
}

// Simula qualquer palavra/significado (antes de aprovar ou para testar uma ideia).
router.post('/simular', async (req, res) => {
  const dados = { significado: significado(req.body?.significado), palavra: palavra(req.body?.palavra) };
  res.json(await simularCandidato(dados, await carregarConfig()));
});

// Aprovar/promover: mostra e permite editar exatamente o que será ensinado. Se a simulação
// reprovar, só promove com `forcar: true` (o admin viu o relatório e assumiu).
router.post('/candidatos/:id/promover', async (req, res) => {
  const c = await candidato(idCandidato(req.params.id));
  if (c.estado === 'promovido') throw new HttpError(409, 'Já está promovido');
  const edicao = { significado: significado(req.body?.significado ?? c.significado), palavra: palavra(req.body?.palavra ?? c.palavra) };
  const simulacao = await simularCandidato(edicao, await carregarConfig());
  if (!simulacao.aprovado && req.body?.forcar !== true) {
    return res.status(409).json({ erro: `A simulação bloqueou: ${simulacao.motivo}`, simulacao });
  }
  const promovido = await promover(c, req.admin.usuario, {
    edicao,
    evidencias: { usuarios: c.usuarios, acertos: c.acertos, erros: c.erros, simulacao: { total: simulacao.total, melhoraram: simulacao.melhoraram, pioraram: simulacao.pioraram, aprovado: simulacao.aprovado }, forcado: !simulacao.aprovado },
  });
  await log(req, 'promover', { candidato: c.id, ...edicao, forcado: !simulacao.aprovado });
  res.json(promovido);
});

const acoes = {
  quarentena: (c, req) => {
    if (c.estado !== 'promovido') throw new HttpError(409, 'Só um item promovido vai para a quarentena');
    return quarentena(c, req.admin.usuario, motivo(req.body?.motivo) ?? 'colocado em quarentena no /admin');
  },
  reativar: (c, req) => {
    if (c.estado !== 'quarentena') throw new HttpError(409, 'Só um item em quarentena pode ser reativado');
    return reativar(c, req.admin.usuario);
  },
  rejeitar: (c, req) => {
    if (c.estado === 'rejeitado') throw new HttpError(409, 'Já está rejeitado');
    return rejeitar(c, req.admin.usuario, motivo(req.body?.motivo));
  },
  reverter: (c, req) => {
    if (c.estado !== 'promovido' && c.estado !== 'quarentena') throw new HttpError(409, 'Só dá para reverter o que foi promovido');
    return reverter(c, req.admin.usuario, motivo(req.body?.motivo));
  },
  reavaliar: (c) => reavaliarCandidato(c),
};
for (const [acao, executar] of Object.entries(acoes)) {
  router.post(`/candidatos/:id/${acao}`, async (req, res) => {
    const c = await candidato(idCandidato(req.params.id));
    const novo = await executar(c, req);
    await log(req, acao, { candidato: c.id, significado: c.significado, palavra: c.palavra });
    res.json(novo);
  });
}

// Roda o ciclo agora: fecha os "ignorados", reavalia candidatos e confere quarentenas.
router.post('/ciclo', async (req, res) => {
  const r = await cicloDeAutonomia({ forcar: true });
  await log(req, 'ciclo', r);
  res.json(r);
});

// ---------- Configuração ----------

router.get('/config', async (req, res) => {
  limparCacheConfig();
  res.json({ padrao: CONFIG_PADRAO, atual: await carregarConfig() });
});

// Valida o grupo inteiro (o que já está salvo + a mudança) antes de gravar qualquer coisa.
router.patch('/config', async (req, res) => {
  limparCacheConfig();
  const atual = await carregarConfig();
  const mudanca = req.body && typeof req.body === 'object' ? req.body : {};
  const combinado = Object.fromEntries(Object.entries(mudanca).map(([grupo, campos]) => [grupo, { ...(atual[grupo] ?? {}), ...(campos ?? {}) }]));
  let limpo;
  try {
    limpo = validarConfig(combinado);
  } catch (e) {
    throw new HttpError(400, e.message);
  }
  const agora = new Date().toISOString();
  for (const [chave, valor] of Object.entries(limpo)) {
    await consulta(db.from('wesia_config').upsert({ chave, valor, atualizado_em: agora, atualizado_por: req.admin.usuario }));
  }
  limparCacheConfig();
  limparCacheModelo();
  limparCacheRobo();
  await log(req, 'config', mudanca);
  res.json({ padrao: CONFIG_PADRAO, atual: await carregarConfig() });
});

// ---------- Classificador ----------

router.get('/modelos', async (req, res) => {
  res.json(await consulta(db.from('wesia_modelos').select('versao, metricas, ativo, criado_por, criado_em').eq('escopo', 'global').order('versao', { ascending: false }).limit(20)));
});

router.post('/modelos/treinar', async (req, res) => {
  const r = await treinarModeloGlobal(req.admin.usuario);
  await log(req, 'treinar_modelo', { versao: r.versao, acuracia: r.metricas.acuracia });
  res.json(r);
});

// Volta para uma versão anterior do modelo.
router.post('/modelos/:versao/ativar', async (req, res) => {
  const versao = Number.parseInt(req.params.versao, 10);
  const existe = await consulta(db.from('wesia_modelos').select('versao').eq('escopo', 'global').eq('versao', versao).maybeSingle());
  if (!existe) throw new HttpError(404, 'Versão não encontrada');
  await consulta(db.from('wesia_modelos').update({ ativo: false }).eq('escopo', 'global'));
  await consulta(db.from('wesia_modelos').update({ ativo: true }).eq('escopo', 'global').eq('versao', versao));
  limparCacheModelo();
  await log(req, 'ativar_modelo', { versao });
  res.json({ versao });
});

export default router;
