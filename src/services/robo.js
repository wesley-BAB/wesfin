import { buscarTodas, db } from '../db.js';
import { normalizar } from './parser.js';
import { TEXTOS_PADRAO, VOCABULARIO_PADRAO } from './robo-padrao.js';

// O que o robô sabe vem das tabelas robo_palavras e robo_respostas.
// Fica em memória por 1 minuto para não consultar o banco a cada mensagem.
// Palavras com usuario_id (migração 015) valem só para aquele usuário e são
// mescladas às globais (usuario_id null) na conversa dele.
const VALIDADE_MS = 60_000;
let cache = null;
const cacheUsuarios = new Map();

// Chamado pelo /admin depois de alterar o treinamento: vale na próxima mensagem.
// Com `usuarioId`, limpa só as palavras daquele usuário.
export const limparCacheRobo = (usuarioId) => {
  if (usuarioId) return cacheUsuarios.delete(usuarioId);
  cache = null;
  cacheUsuarios.clear();
  return true;
};

// Significados aceitos em robo_palavras (mesma lista do check da migração 005).
export const SIGNIFICADOS = {
  tipo_saida: 'Tipo: saída (1ª palavra)',
  tipo_entrada: 'Tipo: entrada (1ª palavra)',
  tipo_investimento: 'Tipo: investimento (1ª palavra)',
  mensal: 'Conta mensal',
  pendente: 'A pagar / a receber',
  ontem: 'Data: ontem',
  anteontem: 'Data: anteontem',
  hoje: 'Data: hoje',
  sim: 'Resposta: sim',
  nao: 'Resposta: não',
  ajuda: 'Comando: ajuda',
  saldo: 'Comando: saldo',
  ignorar: 'Ignorar (pronomes e palavras a mais)',
  relatorio: 'Comando: relatório (mês ou ano)',
  listar: 'Comando: mostrar/listar lançamentos',
  periodo_ano: 'Período: ano atual',
  ano_passado: 'Período: ano passado',
  mes_atual: 'Período: este mês',
  mes_passado: 'Período: mês passado',
  cartao: 'Cartão de crédito (sem dizer qual)',
  parcelas: 'Parcelas ("3x", "3 vezes")',
  fatura: 'Comando: faturas dos cartões',
  metas: 'Comando: minhas metas',
  cotacao: 'Comando: cotação do dólar e do euro',
  previsao: 'Pergunta: como vou fechar o mês',
  gasto_diario: 'Pergunta: quanto posso gastar por dia',
  posso_gastar: 'Pergunta: posso gastar (início da frase + valor)',
  fatura_alta: 'Pergunta: minha fatura está alta',
  meta_ritmo: 'Pergunta: vou bater minha meta',
  alertas: 'Comando: alertas',
  ...Object.fromEntries(
    ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
      .map((nome, i) => [`mes_${String(i + 1).padStart(2, '0')}`, `Mês: ${nome}`]),
  ),
};

// Significados que se excluem: a mesma palavra não pode ser saída e entrada para a mesma pessoa.
const GRUPOS = [['tipo_saida', 'tipo_entrada', 'tipo_investimento'], ['sim', 'nao'], ['ontem', 'anteontem', 'hoje']];
const GRUPO = new Map(GRUPOS.flatMap((g, i) => g.map((s) => [s, i])));
const conflitam = (a, b) => a !== b && GRUPO.has(a) && GRUPO.get(a) === GRUPO.get(b);

// Vocabulário = globais + as do usuário (sem repetir). Linhas { significado, palavra }.
// Conflito (a pessoa ensinou "pix" como entrada e a global diz saída): vale a dela.
export function montarVocabulario(globais, doUsuario = []) {
  const vocab = {};
  const dela = new Map();
  for (const p of doUsuario) {
    const n = normalizar(p.palavra);
    dela.set(n, [...(dela.get(n) ?? []), p.significado]);
  }
  const vencida = ({ significado, palavra }) => (dela.get(normalizar(palavra)) ?? []).some((s) => conflitam(s, significado));
  for (const { significado, palavra } of [...globais.filter((g) => !vencida(g)), ...doUsuario]) {
    const lista = (vocab[significado] ??= []);
    const n = normalizar(palavra);
    if (!lista.includes(n)) lista.push(n);
  }
  return vocab;
}

// De onde vem cada palavra na conversa desta pessoa ('significado|palavra' -> 'usuario' | 'global').
export function escoposDoVocabulario(globais, doUsuario = []) {
  const escopos = new Map(globais.map((p) => [`${p.significado}|${normalizar(p.palavra)}`, 'global']));
  for (const p of doUsuario) escopos.set(`${p.significado}|${normalizar(p.palavra)}`, 'usuario');
  return escopos;
}

async function carregarGlobal() {
  if (cache && Date.now() - cache.em < VALIDADE_MS) return cache.dados;
  const [palavras, respostas] = await Promise.all([
    buscarTodas(() => db.from('robo_palavras').select('significado, palavra').eq('ativo', true).is('usuario_id', null).order('id')),
    buscarTodas(() => db.from('robo_respostas').select('chave, texto').order('chave')),
  ]);
  // Vocabulário: só o do banco (desativar uma palavra lá tira ela do robô).
  // Textos: o padrão cobre apenas chaves que não existirem na tabela.
  const dados = { palavras, textos: { ...TEXTOS_PADRAO, ...Object.fromEntries(respostas.map((r) => [r.chave, r.texto])) } };
  cache = { em: Date.now(), dados };
  return dados;
}

async function palavrasDoUsuario(usuarioId) {
  const salvo = cacheUsuarios.get(usuarioId);
  if (salvo && Date.now() - salvo.em < VALIDADE_MS) return salvo.palavras;
  const palavras = await buscarTodas(() =>
    db.from('robo_palavras').select('significado, palavra').eq('ativo', true).eq('usuario_id', usuarioId).order('id'),
  );
  cacheUsuarios.set(usuarioId, { em: Date.now(), palavras });
  return palavras;
}

export async function carregarRobo(usuarioId = null) {
  try {
    const { palavras, textos } = await carregarGlobal();
    const doUsuario = usuarioId ? await palavrasDoUsuario(usuarioId) : [];
    return { vocab: montarVocabulario(palavras, doUsuario), textos, escopos: escoposDoVocabulario(palavras, doUsuario), globais: palavras };
  } catch (e) {
    // Tabelas ainda não criadas (migração 005): segue com o padrão.
    console.warn('[robo] usando conhecimento padrão:', e.message);
    return { vocab: VOCABULARIO_PADRAO, textos: TEXTOS_PADRAO, escopos: new Map(), globais: [] };
  }
}

// Palavras aprendidas no chat: a pessoa confirmou que "gatei" queria dizer "gastei",
// então "gatei" entra no vocabulário DELA com o mesmo significado (as globais só pelo
// /admin, revisando a fila ou promovendo). Devolve as que entraram.
export async function aprenderPalavras(trocas, usuarioId) {
  const novas = trocas.filter((t) => t.significado).map(({ significado, de }) => ({ significado, palavra: de, usuario_id: usuarioId }));
  if (!novas.length) return [];
  const { error } = await db.from('robo_palavras').upsert(novas, { onConflict: 'significado,palavra,usuario_id', ignoreDuplicates: true });
  if (error) {
    console.warn('[robo] não foi possível aprender palavras:', error.message);
    return [];
  }
  limparCacheRobo(usuarioId);
  return novas;
}

// Promoção: palavras que MINIMO_PROMOCAO+ usuários diferentes aprenderam com o mesmo
// significado e que ainda não são globais. O /admin decide se promove.
export const MINIMO_PROMOCAO = 3;
export function candidatasAPromocao(doUsuarios, globais = [], minimo = MINIMO_PROMOCAO) {
  const chave = (p) => `${p.significado}|${normalizar(p.palavra)}`;
  const jaGlobais = new Set(globais.map(chave));
  const grupos = new Map();
  for (const p of doUsuarios) {
    if (!p.usuario_id || jaGlobais.has(chave(p))) continue;
    const g = grupos.get(chave(p)) ?? { significado: p.significado, palavra: normalizar(p.palavra), usuarios: new Set() };
    g.usuarios.add(p.usuario_id);
    grupos.set(chave(p), g);
  }
  return [...grupos.values()]
    .filter((g) => g.usuarios.size >= minimo)
    .map((g) => ({ significado: g.significado, palavra: g.palavra, usuarios: g.usuarios.size }))
    .sort((a, b) => b.usuarios - a.usuarios || a.palavra.localeCompare(b.palavra));
}

// A mensagem inteira é uma das palavras de `significado`? (sim, nao, ajuda, saldo)
// Aceita ponto no fim, como vem do ditado por voz ("Sim.").
export function significa(vocab, significado, mensagem) {
  const lista = vocab[significado] ?? VOCABULARIO_PADRAO[significado] ?? [];
  const m = normalizar(mensagem);
  return lista.includes(m) || lista.includes(m.replace(/[.!?…]+$/u, ''));
}

// Troca {campo} pelos valores.
export const preencher = (texto, dados = {}) => texto.replace(/\{(\w+)\}/g, (_, k) => dados[k] ?? '');
