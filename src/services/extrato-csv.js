import { normalizar } from './parser.js';
import { lerDataFlexivel, lerValorFlexivel, limparDescricao } from './extrato.js';

// Leitura de extratos e faturas em CSV, sem API de banco.
//   * separador vírgula, ponto e vírgula ou tab (detectado);
//   * valores "1.234,56" ou "1,234.56", datas "dd/mm/aaaa" ou "aaaa-mm-dd";
//   * com ou sem cabeçalho (sem cabeçalho, as colunas são deduzidas pelo conteúdo);
//   * perfis prontos para Nubank, Inter e C6; o resto cai no mapeamento genérico.
// Convenção de sinal: no extrato, negativo = saída; na fatura (cartão), positivo = compra.

// Divide o texto em linhas e campos, respeitando aspas ("a;b" é um campo só).
export function lerLinhasCsv(texto, separador) {
  const linhas = [];
  let campo = '';
  let linha = [];
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === separador) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = '';
    } else campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.map((l) => l.map((c) => c.trim())).filter((l) => l.some(Boolean));
}

// O separador que divide as primeiras linhas no mesmo número de campos (e em mais de um).
export function detectarSeparador(texto) {
  const amostra = texto.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20).join('\n');
  let melhor = ',';
  let pontos = -1;
  for (const sep of [';', ',', '\t', '|']) {
    const contagens = lerLinhasCsv(amostra, sep).map((l) => l.length).filter((n) => n > 1);
    if (!contagens.length) continue;
    // Moda das contagens: a forma da tabela (linhas de título antes dela não atrapalham).
    const freq = {};
    for (const n of contagens) freq[n] = (freq[n] ?? 0) + 1;
    const [colunas, vezes] = Object.entries(freq).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    const p = vezes * 10 + Number(colunas);
    if (p > pontos) { pontos = p; melhor = sep; }
  }
  return melhor;
}

// Papel de cada coluna pelo nome do cabeçalho.
const PAPEIS = [
  ['ignorar', /saldo|balance|us\$|usd|dolar|cotacao|nome no cartao|final do cartao|categoria|^tipo de transacao$/],
  ['data', /^(data|date|dt)( (de |da )?(lancamento|compra|movimento|transacao|operacao))?$|^data lancamento$|^data de compra$/],
  ['entrada', /^(entrada|entradas|credito|creditos|valor credito)( ?\(r\$\))?$/],
  ['saida', /^(saida|saidas|debito|debitos|valor debito)( ?\(r\$\))?$/],
  ['valor', /^(valor|amount|quantia|valor \(r\$\)|valor \(em r\$\)|valor r\$|valor em r\$)$/],
  ['id', /^(identificador|id|fitid|codigo|cod|numero do documento|documento)$/],
  ['tipo', /^(tipo|natureza|d\/c|c\/d|debito\/credito)$/],
  ['parcela', /^(parcela|parcelas)$/],
  ['descricao', /descricao|historico|title|titulo|estabelecimento|lancamento|memo|detalhe|description|favorecido|nome/],
];

const papelDe = (cabecalho) => {
  const n = normalizar(cabecalho).replace(/\s+/g, ' ');
  return PAPEIS.find(([, re]) => re.test(n))?.[0] ?? null;
};

// Perfis de bancos (layouts comuns de exportação). `assinatura`: cabeçalhos
// normalizados que precisam existir; `convencao`: como ler o sinal.
export const PERFIS = [
  { id: 'nubank_cartao', nome: 'Nubank (fatura do cartão)', assinatura: ['date', 'title', 'amount'], convencao: 'cartao' },
  { id: 'nubank_conta', nome: 'Nubank (conta)', assinatura: ['data', 'valor', 'identificador', 'descricao'], convencao: 'conta' },
  { id: 'inter_conta', nome: 'Inter (extrato)', assinatura: ['data lancamento', 'historico', 'descricao', 'valor'], convencao: 'conta' },
  { id: 'inter_cartao', nome: 'Inter (fatura do cartão)', assinatura: ['data', 'lancamento', 'categoria', 'tipo', 'valor'], convencao: 'cartao' },
  { id: 'c6_cartao', nome: 'C6 (fatura do cartão)', assinatura: ['data de compra', 'descricao', 'parcela', 'valor (em r$)'], convencao: 'cartao' },
  { id: 'c6_conta', nome: 'C6 (extrato)', assinatura: ['data lancamento', 'titulo', 'descricao', 'entrada(r$)', 'saida(r$)'], convencao: 'conta' },
];

const normCab = (c) => normalizar(c).replace(/\s+/g, ' ');

export function detectarPerfil(cabecalho) {
  const nomes = new Set(cabecalho.map(normCab));
  return PERFIS.find((p) => p.assinatura.every((a) => nomes.has(a))) ?? null;
}

// Mapeia colunas pelo cabeçalho. Devolve null se não achar data e valor.
export function mapearPorCabecalho(cabecalho) {
  const mapa = { data: null, valor: null, entrada: null, saida: null, id: null, tipo: null, parcela: null, descricao: [] };
  cabecalho.forEach((c, i) => {
    const papel = papelDe(c);
    if (!papel || papel === 'ignorar') return;
    if (papel === 'descricao') mapa.descricao.push(i);
    else if (mapa[papel] === null) mapa[papel] = i;
  });
  // Inter: "Lançamento" é a descrição na fatura; "Tipo" ali não é débito/crédito.
  const temValor = mapa.valor !== null || mapa.entrada !== null || mapa.saida !== null;
  if (mapa.data === null || !temValor) return null;
  return mapa;
}

// Sem cabeçalho: data = coluna com mais datas; valor = primeira coluna numérica
// (saldo costuma vir por último); descrição = texto mais longo.
export function mapearPorConteudo(linhas) {
  const colunas = Math.max(...linhas.map((l) => l.length));
  const taxa = (fn) => Array.from({ length: colunas }, (_, i) => linhas.filter((l) => fn(l[i] ?? '')).length / linhas.length);
  const datas = taxa((c) => lerDataFlexivel(c) !== null);
  const valores = taxa((c) => lerValorFlexivel(c) !== null && lerDataFlexivel(c) === null);
  const data = datas.indexOf(Math.max(...datas));
  if (datas[data] < 0.8) return null;
  const valor = valores.findIndex((t, i) => i !== data && t >= 0.8);
  if (valor < 0) return null;
  const tamanhos = Array.from({ length: colunas }, (_, i) =>
    i === data || valores[i] >= 0.8 ? -1 : linhas.reduce((s, l) => s + (/[a-z]/i.test(l[i] ?? '') ? (l[i] ?? '').length : 0), 0));
  const descricao = tamanhos.indexOf(Math.max(...tamanhos));
  return { data, valor, entrada: null, saida: null, id: null, tipo: null, parcela: null, descricao: descricao >= 0 && tamanhos[descricao] > 0 ? [descricao] : [] };
}

const TIPO_DEBITO = /^(d|deb|debito|saida|s|-)$/;
const TIPO_CREDITO = /^(c|cred|credito|entrada|e|\+)$/;

// Lê o CSV inteiro. Devolve { itens, perfil, convencao, avisos, descartadas } ou lança Error com
// mensagem para a pessoa.
export function lerCsv(texto, { hoje } = {}) {
  const linhas = lerLinhasCsv(texto, detectarSeparador(texto));
  if (!linhas.length) throw new Error('O arquivo está vazio.');

  // Cabeçalho: entre as primeiras linhas, a que mapeia data e valor (o Inter põe
  // título, conta e período antes da tabela).
  let inicio = 0;
  let mapa = null;
  let perfil = null;
  for (let i = 0; i < Math.min(15, linhas.length); i++) {
    const m = mapearPorCabecalho(linhas[i]);
    if (m && !linhas[i].some((c) => lerValorFlexivel(c) !== null && lerDataFlexivel(c, { hoje }) === null && /\d/.test(c))) {
      mapa = m;
      perfil = detectarPerfil(linhas[i]);
      inicio = i + 1;
      break;
    }
  }
  const avisos = [];
  if (!mapa) {
    mapa = mapearPorConteudo(linhas);
    if (!mapa) throw new Error('Não encontrei as colunas de data e valor neste CSV. Confira se é o extrato ou a fatura exportada pelo banco.');
    avisos.push('Arquivo sem cabeçalho: deduzi as colunas pelo conteúdo. Confira data, valor e descrição.');
  }

  const dados = linhas.slice(inicio);
  const tipoValido = mapa.tipo !== null && dados.every((l) => {
    const t = normalizar(l[mapa.tipo] ?? '');
    return !t || TIPO_DEBITO.test(t) || TIPO_CREDITO.test(t);
  });

  const brutos = [];
  let descartadas = 0;
  for (const l of dados) {
    const data = lerDataFlexivel(l[mapa.data], { hoje });
    let valor = null;
    if (mapa.valor !== null) valor = lerValorFlexivel(l[mapa.valor]);
    if ((valor === null || valor === 0) && (mapa.entrada !== null || mapa.saida !== null)) {
      const e = mapa.entrada !== null ? lerValorFlexivel(l[mapa.entrada]) : null;
      const s = mapa.saida !== null ? lerValorFlexivel(l[mapa.saida]) : null;
      if (s) valor = -Math.abs(s);
      else if (e) valor = Math.abs(e);
    }
    let descricao = limparDescricao(mapa.descricao.map((i) => l[i]).filter(Boolean).filter((d, k, a) => a.indexOf(d) === k).join(' - '));
    if (mapa.parcela !== null && l[mapa.parcela] && !/^(unica|-|0)$/i.test(normalizar(l[mapa.parcela]))) descricao = limparDescricao(`${descricao} (parcela ${l[mapa.parcela]})`);
    if (!data || valor === null || valor === 0) { descartadas++; continue; }
    if (tipoValido) {
      const t = normalizar(l[mapa.tipo] ?? '');
      if (TIPO_DEBITO.test(t)) valor = -Math.abs(valor);
      else if (TIPO_CREDITO.test(t)) valor = Math.abs(valor);
    }
    brutos.push({ data, valor, descricao: descricao || 'Sem descrição', id_externo: mapa.id !== null ? (l[mapa.id] || null) : null });
  }
  if (!brutos.length) throw new Error('Não encontrei nenhum lançamento com data e valor neste CSV.');

  // Convenção do sinal: perfil conhecido decide; senão, extrato (negativo = saída).
  // Tudo positivo, sem coluna de tipo nem entrada/saída separadas: trata como gastos e avisa.
  let convencao = perfil?.convencao ?? 'conta';
  const separadas = mapa.entrada !== null || mapa.saida !== null;
  if (!perfil && !separadas && !tipoValido && brutos.every((b) => b.valor > 0)) {
    convencao = 'cartao';
    avisos.push('Todos os valores vieram positivos: tratei como gastos. Confira o tipo de cada item na revisão.');
  }
  const itens = brutos.map((b) => ({
    data: b.data,
    valor: Math.abs(b.valor),
    movimento: (convencao === 'cartao' ? b.valor > 0 : b.valor < 0) ? 'debito' : 'credito',
    descricao: b.descricao,
    id_externo: b.id_externo ? String(b.id_externo).slice(0, 80) : null,
  }));
  if (descartadas) avisos.push(`${descartadas} linha${descartadas === 1 ? '' : 's'} sem data ou valor ficaram de fora (títulos, totais ou saldo).`);
  return { itens, perfil: perfil?.id ?? null, perfil_nome: perfil?.nome ?? null, convencao, avisos, descartadas };
}
