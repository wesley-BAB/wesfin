import { db } from '../db.js';
import { normalizarFrase } from './aprendizado.js';
import { lerValor, normalizar } from './parser.js';

// Fase 1 da autonomia: cada frase processada vira um evento (wesia_eventos) com a leitura,
// a confiança, a ação tomada e, depois, a resposta do usuário. O desfecho vira `sinais`
// (+1 acerto / -1 erro por regra e categoria), que alimentam as métricas, a promoção e a
// quarentena. Gravar evento nunca pode atrapalhar a conversa: erro aqui só vai para o log,
// sem frase nem valores.

export const ORIGENS_EVENTO = ['chat', 'voz', 'guiado', 'importacao', 'ocr', 'pix', 'boleto', 'texto', 'outra'];
export const ACOES = ['gravou', 'confirmar', 'conflito', 'pedir_dado', 'nao_entendeu', 'sugeriu_correcao', 'consulta', 'revisao'];
export const RESPOSTAS = ['confirmou', 'editou', 'desfez', 'apagou', 'ignorou', 'corrigiu', 'negou'];
// Respostas que contam como acerto / erro da leitura (apagar depois da janela é neutro).
export const POSITIVAS = new Set(['confirmou', 'ignorou']);

export const chaveRegra = (significado, palavra) => `${significado}|${normalizar(palavra)}`;

// ---------------------------------------------------------------------------
// Dado pessoal: frase com documento, telefone, e-mail, chave Pix, link ou nome de pessoa
// não entra em nada global (regressão, modelo, promoção). Na dúvida, é pessoal.

// Nomes próprios comuns (para "pix pro João", "devolvi pra Maria").
const NOMES = new Set(`
  ana maria joao jose antonio francisco carlos paulo pedro lucas luiz luis marcos gabriel rafael daniel marcelo bruno eduardo
  felipe rodrigo manoel mateus matheus andre fernando fabio leonardo gustavo guilherme leandro tiago thiago ricardo diego
  vitor victor igor caio enzo arthur davi heitor bernardo samuel miguel wesley braga silva souza santos oliveira pereira
  lima ferreira costa rodrigues almeida nascimento carvalho gomes martins araujo barbosa ribeiro alves rocha dias moreira
  francisca antonia adriana juliana marcia fernanda patricia aline sandra camila amanda bruna jessica leticia julia luciana
  vanessa mariana gabriela beatriz larissa rafaela claudia simone renata debora carla bianca alice laura helena valentina
  sophia isabela manuela luiza giovanna yasmin livia tia tio vo vovo mae pai irmao irma primo prima sogra sogro cunhado cunhada
`.split(/\s+/).filter(Boolean));
// Verbos e palavras que costumam vir antes de um nome ("pix pro", "emprestei pra").
const ANTES_DE_NOME = new Set(['pix', 'transferi', 'transferencia', 'emprestei', 'emprestimo', 'devolvi', 'mandei', 'enviei', 'ted', 'doc', 'paguei', 'recebi', 'dei']);
const PREPOSICAO = new Set(['pro', 'pra', 'para', 'p/', 'ao', 'a', 'do', 'da', 'de', 'com']);

export function parecePessoal(frase) {
  const texto = String(frase ?? '');
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(texto)) return true; // e-mail
  if (/https?:\/\/|www\./i.test(texto)) return true; // link
  if (/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(texto)) return true; // CPF
  if (/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/.test(texto)) return true; // CNPJ
  if (/\(?\b\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/.test(texto)) return true; // telefone
  if (/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.test(texto)) return true; // chave aleatória
  if (/\d{6,}/.test(texto.replace(/[.,]/g, ''))) return true; // sequência longa de dígitos (conta, cartão, código)
  const tokens = texto.split(/\s+/).filter(Boolean);
  const normais = tokens.map((t) => normalizar(t).replace(/[^\p{L}\p{N}/]+/gu, ''));
  for (let i = 0; i < normais.length; i++) {
    if (NOMES.has(normais[i])) return true;
    // "pix pro Fulano": palavra com maiúscula depois de verbo + preposição.
    if (ANTES_DE_NOME.has(normais[i]) && PREPOSICAO.has(normais[i + 1]) && /^\p{Lu}/u.test(tokens[i + 2] ?? '')) return true;
  }
  return false;
}

// Frase para uso global: sem acento, minúsculas, pontuação das pontas fora, números
// mantidos (o valor é parte do que se testa). null quando pode ter dado pessoal.
export function anonimizar(frase) {
  if (!frase || parecePessoal(frase)) return null;
  const limpa = normalizar(frase)
    .split(/\s+/)
    .map((t) => t.replace(/^[^\p{L}\p{N}#$+-]+|[^\p{L}\p{N}%$]+$/gu, ''))
    .filter(Boolean)
    .join(' ')
    .slice(0, 200);
  return limpa || null;
}

// Faixas de confiança das métricas de calibração.
export const FAIXAS = ['0-50', '50-60', '60-70', '70-80', '80-90', '90-100'];
export function faixaDe(confianca) {
  if (confianca === null || confianca === undefined || !Number.isFinite(Number(confianca))) return null;
  const c = Number(confianca);
  if (c < 0.5) return '0-50';
  if (c < 0.6) return '50-60';
  if (c < 0.7) return '60-70';
  if (c < 0.8) return '70-80';
  if (c < 0.9) return '80-90';
  return '90-100';
}

// ---------------------------------------------------------------------------
// Sinais: o que o desfecho ensina. Regras:
//   * confirmou / ignorou (gravou e ninguém mexeu): +1 em cada regra usada, na categoria e no tipo;
//   * editou tipo: -1 nas palavras de tipo e no tipo sugerido;
//   * editou categoria: -1 na categoria sugerida, +1 na escolhida;
//   * editou data: -1 nas palavras de data (ontem, anteontem, hoje); editou valor: -1 no valor;
//   * desfez/apagou dentro da janela: provável erro, -0,5 em tudo (sem apagar o que foi aprendido);
//   * apagou depois da janela: neutro (pode ser só arrumação);
//   * negou a confirmação: -1 em tudo; corrigiu a categoria escolhendo outra: como editar categoria.
const PALAVRAS_DE_DATA = new Set(['ontem', 'anteontem', 'hoje']);
const significadoDe = (chave) => String(chave).split('|')[0];

export function classificarSinais(evento = {}, resposta, alteracoes = [], { minutos = 0, janela = 10 } = {}) {
  const interpretacao = evento.interpretacao ?? {};
  const regras = evento.regras ?? [];
  const sinais = [];
  const regra = (filtro, sinal) => {
    for (const r of regras) if (filtro(significadoDe(r.chave))) sinais.push({ alvo: 'regra', chave: r.chave, sinal });
  };
  const tudo = () => true;
  const categoria = interpretacao.categoria_id ?? null;
  const tipo = interpretacao.tipo ?? null;

  if (resposta === 'confirmou' || resposta === 'ignorou') {
    regra(tudo, 1);
    if (categoria) sinais.push({ alvo: 'categoria', chave: categoria, sinal: 1 });
    if (tipo) sinais.push({ alvo: 'tipo', chave: tipo, sinal: 1 });
    return sinais;
  }
  if (resposta === 'negou') {
    regra(tudo, -1);
    if (categoria) sinais.push({ alvo: 'categoria', chave: categoria, sinal: -1 });
    if (tipo) sinais.push({ alvo: 'tipo', chave: tipo, sinal: -1 });
    return sinais;
  }
  if (resposta === 'desfez' || resposta === 'apagou') {
    if (resposta === 'apagou' && minutos > janela) return sinais;
    regra(tudo, -0.5);
    if (categoria) sinais.push({ alvo: 'categoria', chave: categoria, sinal: -0.5 });
    if (tipo) sinais.push({ alvo: 'tipo', chave: tipo, sinal: -0.5 });
    return sinais;
  }
  if (resposta === 'editou' || resposta === 'corrigiu') {
    const mudou = new Map(alteracoes.map((a) => [a.campo, a]));
    if (mudou.has('tipo')) {
      regra((s) => s.startsWith('tipo_'), -1);
      if (tipo) sinais.push({ alvo: 'tipo', chave: tipo, sinal: -1 });
    } else {
      regra((s) => s.startsWith('tipo_'), 1);
    }
    if (mudou.has('categoria_id')) {
      if (categoria) sinais.push({ alvo: 'categoria', chave: categoria, sinal: -1 });
      const nova = mudou.get('categoria_id').depois;
      if (nova) sinais.push({ alvo: 'categoria', chave: nova, sinal: 1 });
    }
    if (mudou.has('data')) regra((s) => PALAVRAS_DE_DATA.has(s), -1);
    if (mudou.has('valor')) sinais.push({ alvo: 'valor', chave: 'valor', sinal: -1 });
    return sinais;
  }
  return sinais;
}

// Acerto (true), erro (false) ou neutro (null) da leitura como um todo, para a calibração.
export function acertou(resposta, alteracoes = [], { minutos = 0, janela = 10 } = {}) {
  if (POSITIVAS.has(resposta)) return true;
  if (resposta === 'negou' || resposta === 'desfez' || resposta === 'corrigiu') return false;
  if (resposta === 'apagou') return minutos <= janela ? false : null;
  if (resposta === 'editou') {
    // Só mudar a descrição não é erro de leitura.
    return alteracoes.some((a) => ['tipo', 'valor', 'categoria_id', 'data'].includes(a.campo)) ? false : true;
  }
  return null;
}

// Campos que o usuário mudou num lançamento. Antes/depois só onde ensina algo
// (tipo, valor, categoria, data); a descrição entra só como "mudou".
export function alteracoesDe(mudancas = {}) {
  return Object.entries(mudancas)
    .filter(([campo]) => ['tipo', 'valor', 'categoria_id', 'data', 'descricao', 'status'].includes(campo))
    .map(([campo, { de, para }]) => (campo === 'descricao' ? { campo } : { campo, antes: de ?? null, depois: para ?? null }));
}

// ---------------------------------------------------------------------------
// Montagem do registro (puro, testado) e gravação no banco.

const r2 = (n) => Math.round(Number(n) * 100) / 100;

// `lido`: leitura do parser (ou parcial). Guarda só o que serve para aprender.
export function resumirLeitura(lido = {}, extra = {}) {
  const i = {
    tipo: lido.tipo ?? null,
    valor: lido.valor > 0 ? r2(lido.valor) : null,
    dias_atras: lido.diasAtras ?? null,
    categoria_id: lido.categoria_id ?? null,
    categoria: extra.categoria ?? null,
    categoria_origem: lido.categoriaOrigem ?? lido.sinais?.categoriaOrigem ?? null,
    cartao: lido.cartao ? true : null,
    parcelas: lido.parcelas > 1 ? lido.parcelas : null,
    recorrencia: lido.recorrencia === 'mensal' ? 'mensal' : null,
    status: lido.status ?? null,
    comando: extra.comando ?? null,
    incompleto: extra.incompleto ?? null,
  };
  return Object.fromEntries(Object.entries(i).filter(([, v]) => v !== null && v !== undefined));
}

export function montarEvento({ usuarioId, contaId = null, origem = 'chat', frase = null, lido = null, extra = {}, avaliacao = null, regras = [], classificador = null, acao, transacaoId = null }) {
  if (!ORIGENS_EVENTO.includes(origem)) throw new Error(`origem inválida: ${origem}`);
  if (!ACOES.includes(acao)) throw new Error(`ação inválida: ${acao}`);
  const texto = frase ? String(frase).trim().slice(0, 200) : null;
  const pessoal = texto ? parecePessoal(texto) : false;
  const confianca = avaliacao?.valor ?? lido?.confianca ?? null;
  return {
    usuario_id: usuarioId,
    conta_id: contaId,
    origem,
    frase: texto,
    frase_normalizada: texto ? normalizarFrase(texto) || null : null,
    frase_anonima: texto && !pessoal ? anonimizar(texto) : null,
    pessoal,
    interpretacao: lido || extra.comando ? resumirLeitura(lido ?? {}, extra) : null,
    confianca: confianca === null ? null : Math.max(0, Math.min(1, Number(confianca))),
    faixa: faixaDe(confianca),
    motivos: avaliacao?.motivos?.length ? avaliacao.motivos.slice(0, 10) : null,
    regras: regras.length ? regras.slice(0, 20) : null,
    classificador,
    acao,
    transacao_id: transacaoId,
  };
}

export async function registrarEvento(evento) {
  try {
    const { data, error } = await db.from('wesia_eventos').insert(evento).select('id').single();
    if (error) throw new Error(error.message);
    return data.id;
  } catch (e) {
    console.warn('[wesia] evento não registrado:', e.message);
    return null;
  }
}

// Fecha um evento com a resposta do usuário. Editar/desfazer/apagar podem substituir uma
// resposta positiva anterior (confirmou e depois mudou a categoria = a leitura errou).
export async function resolverEvento(evento, resposta, { alteracoes = [], transacaoId, config } = {}) {
  try {
    if (!RESPOSTAS.includes(resposta)) throw new Error(`resposta inválida: ${resposta}`);
    const janela = config?.sinais?.janela_minutos ?? 10;
    const minutos = (Date.now() - new Date(evento.criado_em ?? Date.now()).getTime()) / 60_000;
    const todas = [...(evento.alteracoes ?? []), ...(alteracoes ?? [])];
    const dados = {
      resposta,
      alteracoes: todas.length ? todas.slice(-20) : null,
      sinais: classificarSinais(evento, resposta, todas, { minutos, janela }),
      resolvido_em: new Date().toISOString(),
    };
    if (transacaoId !== undefined) dados.transacao_id = transacaoId;
    const { error } = await db.from('wesia_eventos').update(dados).eq('id', evento.id);
    if (error) throw new Error(error.message);
    if (POSITIVAS.has(resposta) || resposta === 'editou') await guardarParaRegressao(evento, todas);
    return true;
  } catch (e) {
    console.warn('[wesia] evento não resolvido:', e.message);
    return false;
  }
}

const COLUNAS = 'id, usuario_id, origem, frase_anonima, pessoal, interpretacao, regras, acao, resposta, alteracoes, criado_em';

// Pergunta aberta (confirmar, conflito, correção, categoria) desta frase, dos últimos 30 min.
export async function eventoPendente(usuarioId, frase) {
  const { data } = await db
    .from('wesia_eventos')
    .select(COLUNAS)
    .eq('usuario_id', usuarioId)
    .eq('frase', String(frase).trim().slice(0, 200))
    .is('resposta', null)
    .in('acao', ['confirmar', 'conflito', 'sugeriu_correcao', 'pedir_dado'])
    .gte('criado_em', new Date(Date.now() - 30 * 60_000).toISOString())
    .order('criado_em', { ascending: false })
    .limit(1);
  return data?.[0] ?? null;
}

export async function eventoDaTransacao(transacaoId) {
  const { data } = await db.from('wesia_eventos').select(COLUNAS).eq('transacao_id', transacaoId).order('criado_em', { ascending: false }).limit(1);
  return data?.[0] ?? null;
}

// Edição de um lançamento que veio da WESIA (chat, voz, importação...). Devolve o evento
// (para conferir as regras usadas) ou null.
export async function registrarEdicao(transacaoId, mudancas, config) {
  try {
    const alteracoes = alteracoesDe(mudancas);
    if (!alteracoes.length) return null;
    const evento = await eventoDaTransacao(transacaoId);
    if (evento) await resolverEvento(evento, 'editou', { alteracoes, config });
    return evento;
  } catch (e) {
    console.warn('[wesia] edição não registrada:', e.message);
    return null;
  }
}

// Desfazer (botão no chat) ou apagar. Antes do delete: o vínculo some com a transação.
export async function registrarExclusao(transacaoId, { desfazer = false, config } = {}) {
  try {
    const evento = await eventoDaTransacao(transacaoId);
    if (evento) await resolverEvento(evento, desfazer ? 'desfez' : 'apagou', { config });
    return evento;
  } catch (e) {
    console.warn('[wesia] exclusão não registrada:', e.message);
    return null;
  }
}

// Gravou direto e ninguém mexeu em `ignorado_horas`: conta como acerto (ignorou).
export async function resolverIgnorados(config, limite = 500) {
  const horas = config?.sinais?.ignorado_horas ?? 24;
  const { data, error } = await db
    .from('wesia_eventos')
    .select(COLUNAS)
    .eq('acao', 'gravou')
    .is('resposta', null)
    .not('transacao_id', 'is', null)
    .lt('criado_em', new Date(Date.now() - horas * 3_600_000).toISOString())
    .order('criado_em')
    .limit(limite);
  if (error) throw new Error(error.message);
  for (const e of data) await resolverEvento(e, 'ignorou', { config });
  return data.length;
}

// Frase confirmada (ou corrigida) e sem dado pessoal vira caso de regressão, com o esperado
// já corrigido. Categoria só pelo nome, e só se o nome também não for pessoal.
export function esperadoDoEvento(evento, alteracoes = []) {
  const i = evento.interpretacao ?? {};
  if (i.comando) return { comando: i.comando };
  if (!i.tipo || !i.valor) return null;
  const esperado = { tipo: i.tipo, valor: i.valor, dias_atras: i.dias_atras ?? 0, status: i.status ?? 'pago' };
  if (i.categoria && !parecePessoal(i.categoria)) esperado.categoria = i.categoria;
  for (const a of alteracoes) {
    if (a.campo === 'tipo') esperado.tipo = a.depois;
    if (a.campo === 'valor') esperado.valor = r2(a.depois);
    if (a.campo === 'status') esperado.status = a.depois;
    if (a.campo === 'categoria_id') delete esperado.categoria; // nome novo não vem no evento
    if (a.campo === 'data') delete esperado.dias_atras;
  }
  return esperado;
}

async function guardarParaRegressao(evento, alteracoes) {
  if (evento.pessoal || !evento.frase_anonima) return;
  const esperado = esperadoDoEvento(evento, alteracoes);
  if (!esperado) return;
  // Valor da frase precisa bater com o esperado: senão a frase anonimizada não reproduz o caso.
  if (esperado.valor !== undefined && !evento.frase_anonima.split(' ').some((t) => lerValor(t) === esperado.valor)) return;
  const { error } = await db.rpc('wesia_regressao_guardar', { p_frase: evento.frase_anonima, p_esperado: esperado });
  if (error) console.warn('[wesia] regressão não guardada:', error.message);
}

// Itens confirmados na revisão de importação (arquivo, Pix, boleto, foto, texto): um evento
// por item, já resolvido (confirmou ou editou), sem frase. Só alimentam calibração por
// origem e os sinais de categoria. `ids`: transações criadas, na mesma ordem dos itens.
const ORIGEM_DA_IMPORTACAO = { arquivo: 'importacao', pix: 'pix', boleto: 'boleto', ocr: 'ocr', texto: 'texto' };
export function eventosDeRevisao({ usuarioId, contaId, origem, itens, ids = [] }) {
  const agora = new Date().toISOString();
  return itens.map((i, k) => {
    const o = i.original ?? i;
    const alteracoes = [];
    if (o.tipo && o.tipo !== i.tipo) alteracoes.push({ campo: 'tipo', antes: o.tipo, depois: i.tipo });
    if (o.valor !== undefined && Math.abs(Number(o.valor) - Number(i.valor)) >= 0.005) alteracoes.push({ campo: 'valor', antes: o.valor, depois: i.valor });
    if (o.data && o.data !== i.data) alteracoes.push({ campo: 'data', antes: o.data, depois: i.data });
    if ((i.categoria_sugerida_id ?? null) !== (i.categoria_id ?? null)) alteracoes.push({ campo: 'categoria_id', antes: i.categoria_sugerida_id ?? null, depois: i.categoria_id ?? null });
    const resposta = alteracoes.length ? 'editou' : 'confirmou';
    const interpretacao = resumirLeitura({ tipo: o.tipo ?? i.tipo, valor: Number(o.valor ?? i.valor), categoria_id: i.categoria_sugerida_id ?? null, status: i.status });
    const confianca = typeof i.confianca === 'number' ? Math.max(0, Math.min(1, i.confianca)) : null;
    return {
      usuario_id: usuarioId,
      conta_id: contaId,
      origem: ORIGEM_DA_IMPORTACAO[origem] ?? 'importacao',
      interpretacao,
      confianca,
      faixa: faixaDe(confianca),
      acao: 'revisao',
      resposta,
      alteracoes: alteracoes.length ? alteracoes : null,
      sinais: classificarSinais({ interpretacao, regras: [] }, resposta, alteracoes),
      transacao_id: ids[k] ?? null,
      resolvido_em: agora,
    };
  });
}

export async function registrarEventosDeRevisao(dados) {
  try {
    const linhas = eventosDeRevisao(dados);
    for (let i = 0; i < linhas.length; i += 500) {
      const { error } = await db.from('wesia_eventos').insert(linhas.slice(i, i + 500));
      if (error) throw new Error(error.message);
    }
  } catch (e) {
    console.warn('[wesia] eventos da importação não registrados:', e.message);
  }
}
