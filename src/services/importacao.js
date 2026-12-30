import { buscarTodas, db, q, HttpError } from '../db.js';
import { config } from '../config.js';
import { competencia } from '../datas.js';
import { normalizar } from './parser.js';
import { faturaDe } from './cartoes.js';
import { registrarLog } from './logs.js';
import { TAMANHO_MAXIMO, chaveEstabelecimento, decodificarTexto, impressaoDigital, limparDescricao, numerarOcorrencias } from './extrato.js';
import { lerCsv } from './extrato-csv.js';
import { lerOfx, pareceOfx } from './extrato-ofx.js';
import { lerPdf, parecePdf } from './extrato-pdf.js';
import { registrarEventosDeRevisao } from './wesia-eventos.js';

// Importação com revisão: tudo que é lido de arquivo, Pix, boleto ou foto vira
// "item de revisão" e só é gravado quando a pessoa aprova na tela (POST /confirmar).
// O arquivo original não é guardado: só os metadados em `importacoes`.

export const ORIGENS = ['arquivo', 'pix', 'boleto', 'ocr', 'texto'];
// Origem do lançamento gravado (transacoes.origem) para cada origem de importação.
const ORIGEM_TRANSACAO = { arquivo: 'importacao', pix: 'pix', boleto: 'boleto', ocr: 'ocr', texto: 'ocr' };
export const MAX_ITENS = 2000;
// Abaixo disso o item não vem marcado: a pessoa precisa olhar e marcar.
export const CONFIANCA_MINIMA = 0.6;

// ---------------------------------------------------------------------------
// Sugestão de categoria (sem banco). Ordem: o que a pessoa já corrigiu para esse
// estabelecimento (só dela) -> o que ela usou antes com a mesma descrição -> nome
// de uma categoria dela na descrição (a regra da WESIA no chat) -> palavras comuns.

// Palavras de estabelecimentos comuns -> nomes de categoria que elas indicam.
// Só sugere se a pessoa tiver uma categoria com um desses nomes.
const REGRAS = [
  { tipo: 'saida', palavras: ['mercado', 'supermercado', 'atacadao', 'assai', 'carrefour', 'pao de acucar', 'hortifruti', 'sacolao', 'padaria', 'acougue', 'extra'], categorias: ['mercado', 'supermercado', 'alimentacao', 'compras'] },
  { tipo: 'saida', palavras: ['ifood', 'restaurante', 'lanchonete', 'burger', 'pizza', 'pizzaria', 'mcdonalds', 'subway', 'rappi', 'bar', 'cafe', 'cafeteria', 'sorveteria'], categorias: ['alimentacao', 'restaurante', 'restaurantes', 'delivery', 'lanche', 'lazer'] },
  { tipo: 'saida', palavras: ['uber', 'cabify', 'posto', 'shell', 'ipiranga', 'petrobras', 'combustivel', 'gasolina', 'estacionamento', 'sem parar', 'conectcar', 'veloe', 'metro', 'onibus', 'pedagio'], categorias: ['transporte', 'combustivel', 'carro', 'uber'] },
  { tipo: 'saida', palavras: ['farmacia', 'drogasil', 'droga raia', 'drogaria', 'pague menos', 'unimed', 'hospital', 'clinica', 'laboratorio', 'dentista'], categorias: ['saude', 'farmacia'] },
  { tipo: 'saida', palavras: ['netflix', 'spotify', 'amazon prime', 'prime video', 'disney', 'hbo', 'youtube', 'deezer', 'globoplay', 'apple com', 'google one'], categorias: ['assinaturas', 'streaming', 'lazer'] },
  { tipo: 'saida', palavras: ['enel', 'light', 'cemig', 'copel', 'coelba', 'celpe', 'energia', 'sabesp', 'cedae', 'copasa', 'saneamento', 'claro', 'vivo', 'tim', 'internet', 'condominio', 'aluguel', 'gas'], categorias: ['contas', 'moradia', 'casa', 'luz', 'agua', 'internet', 'telefone'] },
  { tipo: 'saida', palavras: ['escola', 'faculdade', 'curso', 'udemy', 'alura', 'livraria'], categorias: ['educacao', 'estudos'] },
  { tipo: 'entrada', palavras: ['salario', 'folha', 'proventos', 'vencimentos'], categorias: ['salario'] },
  { tipo: 'entrada', palavras: ['rendimento', 'rendimentos', 'juros', 'dividendos'], categorias: ['rendimentos', 'investimentos'] },
];

const compativel = (c, tipo) => c.tipo === tipo || c.tipo === 'ambos';

// `ctx`: { categorias, aprendidas: Map('tipo|chave' -> categoria_id), historico: Map(idem) }
export function sugerirCategoria({ tipo, descricao }, ctx) {
  const chave = chaveEstabelecimento(descricao);
  const existe = (id) => ctx.categorias.some((c) => c.id === id);
  const aprendida = chave && ctx.aprendidas?.get(`${tipo}|${chave}`);
  if (aprendida && existe(aprendida)) return { categoria_id: aprendida, origem: 'aprendida' };
  const anterior = chave && ctx.historico?.get(`${tipo}|${chave}`);
  if (anterior && existe(anterior)) return { categoria_id: anterior, origem: 'historico' };

  const desc = ` ${normalizar(descricao).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ')} `;
  const compativeis = ctx.categorias.filter((c) => compativel(c, tipo));
  const pelaDescricao = compativeis.find((c) => desc.includes(` ${normalizar(c.nome)} `));
  if (pelaDescricao) return { categoria_id: pelaDescricao.id, origem: 'nome' };
  for (const regra of REGRAS) {
    if (regra.tipo !== tipo || !regra.palavras.some((p) => desc.includes(` ${p} `))) continue;
    const categoria = compativeis.find((c) => regra.categorias.includes(normalizar(c.nome)));
    if (categoria) return { categoria_id: categoria.id, origem: 'regra' };
  }
  return { categoria_id: null, origem: null };
}

// Confiança do item (0-1): quão certo é o que foi lido + se a categoria tem base.
const BASE = { ofx: 0.95, csv_perfil: 0.92, csv: 0.85, pdf: 0.7, pix: 0.9, boleto: 0.9 };
const AJUSTE_CATEGORIA = { aprendida: 0, historico: 0, nome: -0.03, regra: -0.05 };
export function confiancaDoItem({ fonte, base, categoriaOrigem, incerto = false }) {
  let c = base ?? BASE[fonte] ?? 0.6;
  c += categoriaOrigem ? AJUSTE_CATEGORIA[categoriaOrigem] ?? 0 : -0.15;
  if (incerto) c -= 0.15;
  return Math.max(0, Math.min(1, Math.round(c * 100) / 100));
}

// ---------------------------------------------------------------------------
// Banco: contexto de sugestão e duplicidade.

const dataLocal = (iso) => new Date(new Date(iso).getTime() + offsetMs()).toISOString().slice(0, 10);
function offsetMs() {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(config.tzOffset);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 60_000 : 0;
}

export async function contextoDeSugestao(req) {
  const [categorias, aprendidas, recentes] = await Promise.all([
    buscarTodas(() => db.from('categorias').select('id, nome, tipo, cor').eq('usuario_id', req.usuario.id).order('id')),
    buscarTodas(() => db.from('categorias_aprendidas').select('chave, tipo, categoria_id').eq('usuario_id', req.usuario.id).order('id')),
    // Últimos lançamentos com categoria que a própria pessoa fez: a categoria mais usada por estabelecimento.
    q(
      db.from('transacoes').select('descricao, tipo, categoria_id')
        .eq('conta_id', req.conta.id).eq('criado_por', req.usuario.id).not('categoria_id', 'is', null)
        .order('criado_em', { ascending: false }).limit(1000),
    ),
  ]);
  const contagem = new Map();
  for (const t of recentes) {
    const chave = chaveEstabelecimento(t.descricao);
    if (!chave) continue;
    const k = `${t.tipo}|${chave}`;
    const porCategoria = contagem.get(k) ?? new Map();
    porCategoria.set(t.categoria_id, (porCategoria.get(t.categoria_id) ?? 0) + 1);
    contagem.set(k, porCategoria);
  }
  const historico = new Map([...contagem].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
  return {
    categorias,
    aprendidas: new Map(aprendidas.map((a) => [`${a.tipo}|${a.chave}`, a.categoria_id])),
    historico,
  };
}

const lotes = (lista, n) => Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, i * n + n));

// Digitais que já existem na conta.
async function digitaisExistentes(contaId, digitais) {
  const achadas = new Set();
  for (const lote of lotes([...new Set(digitais)], 150)) {
    const linhas = await buscarTodas(() => db.from('transacoes').select('digital').eq('conta_id', contaId).in('digital', lote).order('id'));
    for (const l of linhas) achadas.add(l.digital);
  }
  return achadas;
}

// Lançamentos já existentes no período dos itens (para "parecido": mesmo dia, valor e tipo,
// lançado à mão ou pelo chat, sem digital).
async function existentesNoPeriodo(contaId, datas) {
  if (!datas.length) return [];
  const ordenadas = [...datas].sort();
  const inicio = new Date(`${ordenadas[0]}T00:00:00${config.tzOffset}`);
  const fim = new Date(new Date(`${ordenadas.at(-1)}T00:00:00${config.tzOffset}`).getTime() + 2 * 86_400_000);
  if ((fim - inicio) / 86_400_000 > 800) return []; // arquivo de anos: só a digital vale
  return buscarTodas(() =>
    db.from('transacoes').select('id, data, valor, tipo, descricao, cartao_id, digital')
      .eq('conta_id', contaId).gte('data', inicio.toISOString()).lt('data', fim.toISOString()).order('id'),
  );
}

// Tipo do lançamento a partir do movimento lido (débito = saída, crédito = entrada).
const tipoDoMovimento = (m) => (m === 'credito' ? 'entrada' : 'saida');

// Monta os itens de revisão: tipo, categoria sugerida, confiança, digital e duplicidade.
// `itens`: [{ data, valor, movimento | tipo, descricao, id_externo, incerto, status, sugestao }]
// `cartao`: registro do cartão de destino (ou null = conta).
export async function prepararItens(req, itens, { fonte, cartao = null, ctx = null } = {}) {
  ctx ??= await contextoDeSugestao(req);
  const base = itens.map((i) => {
    const tipo = i.tipo ?? tipoDoMovimento(i.movimento);
    return { ...i, tipo, descricao: limparDescricao(i.descricao) || 'Sem descrição' };
  });
  const chaveDoItem = (i) => [i.data, Number(i.valor).toFixed(2), i.tipo, chaveEstabelecimento(i.descricao) || normalizar(i.descricao), i.id_externo ?? ''].join('|');
  const ocorrencias = numerarOcorrencias(base, chaveDoItem);
  const preparados = base.map((i, k) => {
    const digital = impressaoDigital({ contaId: req.conta.id, cartaoId: cartao?.id, data: i.data, valor: i.valor, tipo: i.tipo, descricao: i.descricao, idExterno: i.id_externo, ocorrencia: ocorrencias[k] });
    const sugestao = i.categoria_id ? { categoria_id: i.categoria_id, origem: i.categoria_origem ?? 'aprendida' } : sugerirCategoria(i, ctx);
    return {
      indice: k,
      data: i.data,
      valor: Math.round(Number(i.valor) * 100) / 100,
      tipo: i.tipo,
      descricao: i.descricao,
      id_externo: i.id_externo ?? null,
      ocorrencia: ocorrencias[k],
      status: i.status ?? 'pago',
      categoria_id: sugestao.categoria_id,
      categoria_sugerida_id: sugestao.categoria_id,
      categoria_origem: sugestao.origem,
      confianca: confiancaDoItem({ fonte, base: i.confianca, categoriaOrigem: sugestao.origem, incerto: i.incerto }),
      incerto: Boolean(i.incerto),
      confianca_base: typeof i.confianca === 'number' ? i.confianca : null,
      digital,
      detalhes: i.detalhes ?? null,
    };
  });

  const [existentes, periodo] = await Promise.all([
    digitaisExistentes(req.conta.id, preparados.map((p) => p.digital)),
    existentesNoPeriodo(req.conta.id, preparados.map((p) => p.data)),
  ]);
  // Lançamentos sem digital (feitos à mão) por dia+valor+tipo+cartão.
  const parecidos = new Map();
  for (const t of periodo) {
    if (t.digital) continue;
    const k = `${dataLocal(t.data)}|${Number(t.valor).toFixed(2)}|${t.tipo}|${t.cartao_id ?? '-'}`;
    if (!parecidos.has(k)) parecidos.set(k, t);
  }
  return preparados.map((p) => {
    const duplicado = existentes.has(p.digital);
    const parecido = !duplicado ? parecidos.get(`${p.data}|${p.valor.toFixed(2)}|${p.tipo}|${cartao?.id ?? '-'}`) : null;
    let aviso = null;
    if (duplicado) aviso = 'Já importado antes (mesma data, valor e descrição).';
    else if (parecido) aviso = `Parece repetido: já existe "${parecido.descricao}" de mesmo valor nesse dia.`;
    else if (cartao && p.tipo !== 'saida') aviso = 'Crédito na fatura (pagamento ou estorno): no cartão o WESFIN só registra gastos.';
    const bloqueado = Boolean(cartao && p.tipo !== 'saida');
    return {
      ...p,
      duplicado,
      parecido: Boolean(parecido),
      bloqueado,
      aviso,
      selecionado: !duplicado && !parecido && !bloqueado && p.confianca >= CONFIANCA_MINIMA,
    };
  });
}

// ---------------------------------------------------------------------------
// Arquivo: detecta o formato, lê e prepara.

export function lerArquivo(bytes, nome = '', { hoje } = {}) {
  if (!bytes?.length) throw new HttpError(400, 'O arquivo está vazio.');
  if (bytes.length > TAMANHO_MAXIMO) throw new HttpError(400, 'Arquivo muito grande (máximo 4 MB). Exporte um período menor.');
  if (parecePdf(bytes)) return { formato: 'pdf', pdf: true };
  const texto = decodificarTexto(bytes);
  if (pareceOfx(texto)) return { formato: 'ofx', ...lerOfx(texto) };
  if (/\.(xlsx?|ods|numbers)$/i.test(nome) || bytes[0] === 0x50 && bytes[1] === 0x4b) {
    throw new HttpError(400, 'Planilha do Excel não é lida direto. No Excel ou Google Planilhas, salve como CSV e importe de novo.');
  }
  if (/\0/.test(texto.slice(0, 1000))) throw new HttpError(400, 'Formato não reconhecido. Use CSV, OFX ou PDF.');
  return { formato: 'csv', ...lerCsv(texto, { hoje }) };
}

export async function analisarArquivo(req, { bytes, nome, cartao }) {
  const hoje = dataLocal(new Date().toISOString());
  let lido;
  try {
    lido = lerArquivo(bytes, nome, { hoje });
    if (lido.pdf) lido = { formato: 'pdf', ...(await lerPdf(bytes, { hoje })) };
  } catch (e) {
    const mensagem = e instanceof HttpError ? e.message : e?.message && !e.mp ? e.message : 'Não consegui ler este arquivo.';
    await registrarImportacao(req, { origem: 'arquivo', formato: null, status: 'falhou', erro: mensagem.slice(0, 200) });
    throw new HttpError(422, mensagem);
  }
  if (lido.itens.length > MAX_ITENS) throw new HttpError(400, `O arquivo tem ${lido.itens.length} lançamentos; o limite é ${MAX_ITENS} por vez. Exporte um período menor.`);
  const fonte = lido.formato === 'csv' ? (lido.perfil ? 'csv_perfil' : 'csv') : lido.formato;
  const itens = await prepararItens(req, lido.itens, { fonte, cartao });
  const importacao = await registrarImportacao(req, { origem: 'arquivo', formato: lido.formato, perfil: lido.perfil, itensLidos: itens.length });
  return {
    importacao_id: importacao.id,
    formato: lido.formato,
    perfil: lido.perfil,
    perfil_nome: lido.perfil_nome,
    convencao: lido.convencao,
    avisos: lido.avisos,
    fonte,
    itens,
  };
}

async function registrarImportacao(req, { origem, formato = null, perfil = null, itensLidos = 0, status = 'analisada', erro = null }) {
  return q(
    db.from('importacoes')
      .insert({ conta_id: req.conta.id, usuario_id: req.usuario.id, origem, formato, perfil, itens_lidos: itensLidos, status, erro })
      .select('id')
      .single(),
  );
}

export const novaImportacao = (req, origem, itensLidos) => registrarImportacao(req, { origem, itensLidos });

// ---------------------------------------------------------------------------
// Confirmação: grava os itens aprovados. Digital e duplicidade são recalculadas aqui
// (o que veio do app não é confiado); repetido só entra com `permitir_duplicado`.

export async function confirmarItens(req, { importacaoId, cartao, itens }) {
  const importacao = await q(db.from('importacoes').select('id, status, origem').eq('id', importacaoId).eq('conta_id', req.conta.id).maybeSingle());
  if (!importacao) throw new HttpError(404, 'Importação não encontrada');
  if (importacao.status === 'concluida') throw new HttpError(409, 'Esta importação já foi salva.');
  if (cartao && itens.some((i) => i.tipo !== 'saida')) throw new HttpError(400, 'No cartão só entram gastos. Desmarque os créditos.');

  const categorias = await buscarTodas(() => db.from('categorias').select('id').eq('usuario_id', req.usuario.id).order('id'));
  const minhas = new Set(categorias.map((c) => c.id));
  for (const i of itens) if (i.categoria_id && !minhas.has(i.categoria_id)) throw new HttpError(400, 'Categoria não encontrada');

  // A digital usa o que foi lido (`original`), não o que a pessoa editou: assim a mesma
  // linha do banco continua sendo reconhecida numa próxima importação.
  const comDigital = itens.map((i) => {
    const o = i.original ?? i;
    return { ...i, digital: impressaoDigital({ contaId: req.conta.id, cartaoId: cartao?.id, data: o.data, valor: o.valor, tipo: o.tipo, descricao: o.descricao, idExterno: i.id_externo, ocorrencia: i.ocorrencia }) };
  });
  const existentes = await digitaisExistentes(req.conta.id, comDigital.map((i) => i.digital));
  const vistos = new Set();
  const gravar = [];
  let duplicados = 0;
  for (const i of comDigital) {
    if ((existentes.has(i.digital) || vistos.has(i.digital)) && !i.permitir_duplicado) { duplicados++; continue; }
    vistos.add(i.digital);
    gravar.push(i);
  }

  const agora = new Date().toISOString();
  const origemTransacao = ORIGEM_TRANSACAO[importacao.origem] ?? 'importacao';
  // Repetido aceito de propósito fica sem digital (a original continua valendo).
  const comDigitalGravada = new Set();
  const linhas = gravar.map((i) => {
    const digital = existentes.has(i.digital) || comDigitalGravada.has(i.digital) ? null : i.digital;
    if (digital) comDigitalGravada.add(digital);
    const data = `${i.data}T12:00:00${config.tzOffset}`;
    const status = cartao ? 'pago' : i.status;
    return {
      conta_id: req.conta.id,
      tipo: i.tipo,
      descricao: i.descricao,
      valor: i.valor,
      categoria_id: i.categoria_id,
      data,
      status,
      pago_em: status === 'pago' && !cartao ? agora : null,
      origem: origemTransacao,
      criado_por: req.usuario.id,
      cartao_id: cartao?.id ?? null,
      fatura: cartao ? competencia(faturaDe(cartao, new Date(data))) : null,
      digital,
      id_externo: i.id_externo,
      importacao_id: importacao.id,
    };
  });
  const ids = [];
  for (const lote of lotes(linhas, 500)) ids.push(...(await q(db.from('transacoes').insert(lote).select('id'))).map((t) => t.id));
  // WESIA: cada item revisado é um evento (confirmou ou editou), sem a descrição.
  await registrarEventosDeRevisao({ usuarioId: req.usuario.id, contaId: req.conta.id, origem: importacao.origem, itens: gravar, ids });

  // Correções de categoria viram preferência só desta pessoa, por estabelecimento.
  const correcoes = new Map();
  for (const i of gravar) {
    const chave = chaveEstabelecimento((i.original ?? i).descricao);
    if (!chave || !i.categoria_id || i.categoria_id === i.categoria_sugerida_id) continue;
    correcoes.set(`${i.tipo}|${chave}`, { usuario_id: req.usuario.id, chave, tipo: i.tipo, categoria_id: i.categoria_id, atualizado_em: agora });
  }
  if (correcoes.size) await q(db.from('categorias_aprendidas').upsert([...correcoes.values()], { onConflict: 'usuario_id,chave,tipo' }));

  const soma = (tipo) => Math.round(gravar.filter((i) => i.tipo === tipo).reduce((s, i) => s + i.valor, 0) * 100) / 100;
  const resumo = {
    criados: gravar.length,
    duplicados,
    total_entradas: soma('entrada'),
    total_saidas: soma('saida'),
    total_investimentos: soma('investimento'),
    aprendidas: correcoes.size,
  };
  await q(db.from('importacoes').update({ status: 'concluida', criados: resumo.criados, duplicados, concluida_em: agora }).eq('id', importacao.id));
  // Log sem valores nem descrições: só quantidades.
  await registrarLog(req, 'importacao.confirmar', { entidade: 'importacao', entidadeId: importacao.id, detalhes: { origem: importacao.origem, criados: resumo.criados, duplicados, aprendidas: correcoes.size } });
  return resumo;
}
