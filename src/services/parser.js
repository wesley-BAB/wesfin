// Interpreta mensagens rápidas do chat, por exemplo:
//   "Saida Futebol 50"          -> saída de 50, descrição "Futebol"
//   "Entrada Salário 3.500,00"  -> entrada de 3500
//   "Saida Luz 180 mensal pendente" -> conta mensal de 180, a pagar
//   "gastei 32,90 ifood ontem"  -> saída de 32,90 com data de ontem
//   "Saida Mercado 120 #Alimentação" -> força a categoria
//   "Investimento Tesouro 500"  -> investimento de 500
//   "eu gastei 50 no monster"   -> pronomes e palavras a mais são ignorados; o tipo pode vir no meio
// O vocabulário (que palavra significa o quê) e os textos vêm do banco; ver services/robo.js.

import { TEXTOS_PADRAO, VOCABULARIO_PADRAO } from './robo-padrao.js';

export const normalizar = (s) =>
  String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function lerValor(token) {
  let s = token.replace(/^r\$/i, '').replace(/^\$/, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,56
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.'); // 32,90
  else if (!/^\d+(\.\d{1,2})?$/.test(s)) return null; // 50 ou 50.5
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Ajustes para texto vindo de fala (ditado): pontuação no fim das palavras, "R$ 50",
// "50 reais", "2 mil". Também vale para o que é digitado.
const MOEDA = new Set(['r$', '$', 'rs']);
const UNIDADE = new Set(['reais', 'real', 'conto', 'contos', 'pila', 'pilas']);
function limparFala(tokens) {
  const limpos = tokens.map((t) => t.replace(/[.,!?;:…]+$/u, '')).filter(Boolean);
  const saida = [];
  for (const t of limpos) {
    const n = normalizar(t);
    const anterior = saida.length ? lerValor(saida.at(-1)) : null;
    if (MOEDA.has(n)) continue;
    if (anterior !== null && UNIDADE.has(n)) continue;
    if (anterior !== null && n === 'mil') { saida[saida.length - 1] = String(anterior * 1000); continue; }
    saida.push(t);
  }
  return saida;
}

// Palavras de ligação nas pontas da descrição ("gastei 50 no Monster" -> "Monster").
const LIGACAO = new Set(['de', 'do', 'da', 'dos', 'das', 'no', 'na', 'nos', 'nas', 'em', 'com', 'pro', 'pra', 'para', 'o', 'a', 'os', 'as', 'um', 'uma']);
function aparar(palavras) {
  while (palavras.length > 1 && LIGACAO.has(normalizar(palavras[0]))) palavras.shift();
  while (palavras.length > 1 && LIGACAO.has(normalizar(palavras.at(-1)))) palavras.pop();
  return palavras.length === 1 && LIGACAO.has(normalizar(palavras[0])) ? [] : palavras;
}

// Pronomes e palavras a mais ("eu", "meu", "registra"...) saem da frase antes de tudo.
function tirarIgnoradas(tokens, vocab) {
  const lista = vocab.ignorar ?? VOCABULARIO_PADRAO.ignorar;
  const normais = tokens.map(normalizar);
  const saida = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = casar(normais, i, lista);
    if (n) i += n - 1;
    else saida.push(tokens[i]);
  }
  return saida;
}

// Primeira palavra de tipo na frase. As de uma letra ou símbolo ("s", "e", "-") só
// valem no começo: no meio da frase são "e", "a"...
const TIPOS = ['saida', 'entrada', 'investimento'];
function acharTipo(tokens, vocab) {
  const normais = tokens.map(normalizar);
  for (let i = 0; i < tokens.length; i++) {
    for (const tipo of TIPOS) {
      const n = casar(normais, i, (vocab[`tipo_${tipo}`] ?? []).filter((p) => i === 0 || p.length > 1));
      if (n) return { tipo, inicio: i, tamanho: n };
    }
  }
  return null;
}

// Palavra de outro tipo no resto da frase ("paguei a entrada do carro"): ambígua.
// Devolve { tipo, palavra } da primeira encontrada (para explicar a dúvida) ou null.
function outroTipo(tokens, vocab, tipo) {
  const normais = tokens.map(normalizar);
  for (const t of TIPOS.filter((x) => x !== tipo)) {
    const lista = (vocab[`tipo_${t}`] ?? []).filter((p) => p.length > 1);
    for (let i = 0; i < normais.length; i++) {
      const n = casar(normais, i, lista);
      if (n) return { tipo: t, palavra: normais.slice(i, i + n).join(' ') };
    }
  }
  return null;
}

// Devolve { categoria, origem: 'tag' | 'nome' | 'padrao' | null, varias }.
function acharCategoria(palavras, descricao, tipo, categorias, tag) {
  const compativeis = categorias.filter((c) => c.tipo === tipo || c.tipo === 'ambos');
  if (tag) {
    const alvo = normalizar(tag);
    const categoria = categorias.find((c) => normalizar(c.nome) === alvo) ?? null;
    return { categoria, origem: categoria ? 'tag' : null, varias: false };
  }
  const descNorm = ` ${normalizar(descricao)} `;
  const normPalavras = new Set(palavras.map(normalizar));
  const naFrase = compativeis.filter((c) => normPalavras.has(normalizar(c.nome)) || descNorm.includes(` ${normalizar(c.nome)} `));
  const categoria = compativeis.find((c) => normPalavras.has(normalizar(c.nome))) ?? naFrase[0] ?? null;
  if (categoria) return { categoria, origem: 'nome', varias: naFrase.length > 1 };
  // Investimento sem categoria na frase cai na primeira categoria de investimento
  const padrao = tipo === 'investimento' ? categorias.find((c) => c.tipo === 'investimento') ?? null : null;
  return { categoria: padrao, origem: padrao ? 'padrao' : null, varias: false };
}

// ---------------------------------------------------------------------------
// Confiança (0-1) na leitura da frase. Alta grava direto; abaixo disso (ou com
// ambiguidade) a WESIA confirma antes de gravar. Pesos: tipo 0,35 + valor 0,30 +
// categoria 0,25 + data 0,10.
export const CONFIANCA_ALTA = 0.8;
// Acima disso o valor é possível, mas incomum para uma mensagem rápida: confirma.
export const VALOR_PLAUSIVEL = { saida: 10_000, entrada: 50_000, investimento: 50_000 };
export const PESO_TIPO = { inicio: 0.35, meio: 0.3, cartao: 0.25 };
// aprendida = o próprio usuário já escolheu essa categoria para o estabelecimento;
// classificador = sugestão estatística (fase 6), vale menos e costuma pedir confirmação.
export const PESO_CATEGORIA = { tag: 0.25, nome: 0.25, aprendida: 0.25, historico: 0.2, padrao: 0.15, classificador: 0.12 };

// `sinais`: { tipoOrigem, tipo, valor, categoriaOrigem, dataExplicita }
export function calcularConfianca({ tipoOrigem, tipo, valor, categoriaOrigem, dataExplicita } = {}) {
  const completo = Boolean(tipoOrigem) && valor > 0;
  let c = PESO_TIPO[tipoOrigem] ?? 0;
  if (valor > 0) c += valor <= (VALOR_PLAUSIVEL[tipo] ?? VALOR_PLAUSIVEL.saida) ? 0.3 : 0.1;
  c += PESO_CATEGORIA[categoriaOrigem] ?? (completo ? 0.05 : 0);
  c += dataExplicita ? 0.1 : completo ? 0.08 : 0;
  return Math.round(Math.min(1, c) * 100) / 100;
}

// Parcelas: "10x", "10 vezes", "3 parcelas", "parcelado em 3". Sai da frase antes do
// valor (senão o 3 viraria o valor). Devolve o número de parcelas (1 = à vista).
function tirarParcelas(tokens, vocab) {
  const palavras = vocab.parcelas ?? VOCABULARIO_PADRAO.parcelas;
  const inteiro = (t) => (/^\d{1,2}$/.test(t ?? '') ? Number(t) : null);
  let n = 1;
  for (let i = 0; i < tokens.length; i++) {
    const t = normalizar(tokens[i]);
    const junto = /^(\d{1,2})(\p{L}+)$/u.exec(t);
    if (junto && palavras.includes(junto[2])) { n = Number(junto[1]); tokens.splice(i--, 1); continue; }
    if (!palavras.includes(t)) continue;
    const antes = i > 0 ? inteiro(tokens[i - 1]) : null;
    if (antes) { n = antes; tokens.splice(i - 1, 2); i -= 2; continue; }
    const j = normalizar(tokens[i + 1] ?? '') === 'em' ? i + 2 : i + 1;
    const depois = inteiro(tokens[j]);
    if (depois > 1) { n = depois; tokens.splice(i, j - i + 1); i--; continue; }
    if (t.startsWith('parcelad')) tokens.splice(i--, 1); // "parcelado" sozinho sai; "parcela do carro" fica
  }
  return n >= 2 && n <= 48 ? n : 1;
}

// Cartão pelo nome ("no nubank") ou só "cartão"/"crédito". Tira as palavras da frase.
function tirarCartao(tokens, vocab, cartoes) {
  const normais = tokens.map(normalizar);
  const nomes = cartoes.map((c) => ({ c, partes: normalizar(c.nome).split(/\s+/) }));
  const genericas = vocab.cartao ?? VOCABULARIO_PADRAO.cartao;
  const tirar = [];
  let cartao = null;
  let generico = false;
  for (let i = 0; i < normais.length; i++) {
    const nome = nomes
      .filter(({ partes }) => partes.every((p, k) => normais[i + k] === p))
      .sort((a, b) => b.partes.length - a.partes.length)[0];
    const n = nome ? nome.partes.length : casar(normais, i, genericas);
    if (!n) continue;
    if (nome) cartao ??= nome.c;
    else generico = true;
    for (let k = 0; k < n; k++) tirar.push(i + k);
    i += n - 1;
  }
  for (const i of tirar.reverse()) tokens.splice(i, 1);
  if (cartao) return { cartao };
  if (!generico) return {};
  if (cartoes.length === 1) return { cartao: cartoes[0] };
  return cartoes.length ? { cartaoAmbiguo: true } : { semCartao: true };
}

// Meta cujo nome aparece na descrição ("guardei 200 viagem" -> meta Viagem).
function acharMeta(palavras, metas) {
  const normais = palavras.map(normalizar);
  return metas.find((m) => {
    const partes = normalizar(m.nome).split(/\s+/);
    return normais.some((_, i) => partes.every((p, k) => normais[i + k] === p));
  }) ?? null;
}

// Quantos tokens a partir de `i` formam uma das expressões da lista (a mais longa); 0 se nenhuma.
export function casar(normais, i, expressoes = []) {
  let melhor = 0;
  for (const e of expressoes) {
    const partes = e.split(' ');
    if (partes.length > melhor && partes.every((p, k) => normais[i + k] === p)) melhor = partes.length;
  }
  return melhor;
}

// `extras`: cartões e metas da conta ({ cartoes, metas }), para "no nubank em 3x" e "guardei 200 viagem".
export function interpretarMensagem(texto, categorias = [], vocab = VOCABULARIO_PADRAO, textos = TEXTOS_PADRAO, extras = {}) {
  const { cartoes = [], metas = [] } = extras;
  const tokens = tirarIgnoradas(limparFala(String(texto || '').trim().split(/\s+/).filter(Boolean)), vocab);
  if (!tokens.length) return { erro: 'Mensagem vazia', parcial: { tipo: null, valor: null, descricao: null } };

  // Palavras do vocabulário usadas na leitura ({ significado, palavra }): medem o acerto de cada regra.
  const regras = [];
  let tipo = null;
  let tipoOrigem = null;
  const achado = acharTipo(tokens, vocab);
  if (achado) {
    tipo = achado.tipo;
    tipoOrigem = achado.inicio === 0 ? 'inicio' : 'meio';
    regras.push({ significado: `tipo_${tipo}`, palavra: tokens.slice(achado.inicio, achado.inicio + achado.tamanho).map(normalizar).join(' ') });
    tokens.splice(achado.inicio, achado.tamanho);
  }
  const outro = tipo ? outroTipo(tokens, vocab, tipo) : null;
  const doisTipos = Boolean(outro);

  const parcelas = tirarParcelas(tokens, vocab);
  // Cartão na frase sem tipo ("netflix 55 no nubank"): é gasto.
  const noCartao = !tipo || tipo === 'saida' ? tirarCartao(tokens, vocab, cartoes) : {};
  if (!tipo && Object.keys(noCartao).length) {
    tipo = 'saida';
    tipoOrigem = 'cartao';
  }

  let valor = null;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const v = lerValor(tokens[i]);
    if (v !== null) {
      valor = v;
      tokens.splice(i, 1);
      break;
    }
  }

  let mensal = false;
  let pendente = false;
  let diasAtras = 0;
  let dataExplicita = false;
  let tag = null;
  let palavras = [];
  const normais = tokens.map(normalizar);
  const OPCOES = {
    mensal: () => { mensal = true; },
    pendente: () => { pendente = true; },
    ontem: () => { diasAtras = 1; },
    anteontem: () => { diasAtras = 2; },
    hoje: () => { diasAtras = 0; },
  };
  for (let i = 0; i < tokens.length; i++) {
    const opcao = Object.keys(OPCOES).map((k) => [k, casar(normais, i, vocab[k])]).find(([, n]) => n);
    if (opcao) {
      OPCOES[opcao[0]]();
      regras.push({ significado: opcao[0], palavra: normais.slice(i, i + opcao[1]).join(' ') });
      if (['ontem', 'anteontem', 'hoje'].includes(opcao[0])) dataExplicita = true;
      i += opcao[1] - 1;
    }
    else if (tokens[i].startsWith('#') && tokens[i].length > 1) tag = tokens[i].slice(1).replace(/_/g, ' ');
    else palavras.push(tokens[i]);
  }
  palavras = aparar(palavras);

  // Os três são obrigatórios: tipo + descrição + valor ("Saida Futebol 50").
  const faltando = [];
  if (!tipo) faltando.push(textos.faltou_tipo);
  if (!palavras.length) faltando.push(textos.faltou_descricao);
  if (!valor || valor <= 0) faltando.push(textos.faltou_valor);
  const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  if (faltando.length) {
    const itens = faltando.length > 1 ? `${faltando.slice(0, -1).join(', ')} e ${faltando.at(-1)}` : faltando[0];
    // `parcial`: o que deu para entender, para a WESIA perguntar só o que falta.
    const parcial = {
      tipo,
      valor: valor > 0 ? Math.round(valor * 100) / 100 : null,
      descricao: palavras.length ? maiuscula(palavras.join(' ').slice(0, 120)) : null,
    };
    return { erro: textos.faltou.replace('{itens}', itens), parcial, regras, confianca: calcularConfianca({ tipoOrigem, tipo, valor, dataExplicita }) };
  }

  let descricao = palavras.join(' ').slice(0, 120);
  const { categoria, origem: categoriaOrigem, varias } = acharCategoria(palavras, descricao, tipo, categorias, tag);
  descricao = maiuscula(descricao);

  // Outro número que também parece valor ("uber 99 25") deixa a frase ambígua.
  const outroValor = palavras.some((p) => {
    const n = lerValor(p);
    return n !== null && (/[.,]/.test(p) || n >= 10);
  });
  const ambiguidade = doisTipos ? 'dois_tipos' : outroValor ? 'dois_valores' : varias ? 'duas_categorias' : null;
  const sinais = { tipoOrigem, tipo, valor, categoriaOrigem, dataExplicita };

  // Sem categoria cadastrada que bata: sugere a #tag ou a primeira palavra da descrição
  let categoriaSugerida = null;
  if (!categoria) {
    const nome = (tag ?? palavras[0]).replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40) || 'Outros';
    categoriaSugerida = nome.charAt(0).toUpperCase() + nome.slice(1);
  }

  return {
    tipo,
    valor: Math.round(valor * 100) / 100,
    descricao,
    categoria_id: categoria?.id ?? null,
    categoriaSugerida,
    recorrencia: mensal ? 'mensal' : 'unica',
    status: pendente ? 'a_pagar' : 'pago',
    diasAtras,
    parcelas: mensal ? 1 : parcelas,
    cartao: noCartao.cartao ?? null,
    cartaoAmbiguo: Boolean(noCartao.cartaoAmbiguo),
    semCartao: Boolean(noCartao.semCartao),
    meta_id: tipo === 'investimento' ? acharMeta(palavras, metas)?.id ?? null : null,
    // Fase 2: o chat grava direto só com confiança alta e sem ambiguidade.
    confianca: calcularConfianca(sinais),
    ambiguidade,
    sinais,
    regras,
    conflito: outro,
  };
}

// ---------------------------------------------------------------------------
// Palavras parecidas: quem escreve ou fala errado ("gatei monster 50") recebe a
// pergunta "Você quis dizer...?". Se confirmar, a palavra errada vai para o
// vocabulário (robo_palavras) e da próxima vez é entendida direto.

// Distância entre duas palavras: letras trocadas, a mais, a menos ou invertidas.
export function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// Só palavras de 4+ letras; aceita 1 erro (2 nas palavras de 8+ letras).
const MINIMO = 4;
const tolerancia = (alvo) => (alvo.length >= 8 ? 2 : 1);

// A candidata mais próxima de `palavra`. Empate entre opções diferentes = dúvida, nenhuma.
export function maisParecida(palavra, candidatas) {
  let melhor = null;
  let empate = false;
  for (const c of candidatas) {
    if (c.alvo.length < MINIMO || Math.abs(c.alvo.length - palavra.length) > tolerancia(c.alvo)) continue;
    const d = distancia(palavra, c.alvo);
    if (d > tolerancia(c.alvo)) continue;
    if (!melhor || d < melhor.d) { melhor = { ...c, d }; empate = false; }
    else if (d === melhor.d && (c.significado !== melhor.significado || c.para !== melhor.para)) empate = true;
  }
  return empate ? null : melhor;
}

// Opções que podem ser corrigidas (as de uma palavra só).
const OPCOES_CORRIGIVEIS = ['mensal', 'pendente', 'ontem', 'anteontem', 'hoje'];

// Procura palavras desconhecidas parecidas com o vocabulário (tipo e opções) e, depois,
// com o nome de uma categoria. Devolve { texto, trocas: [{ de, para, significado }] }
// só se a frase corrigida vira um lançamento completo; senão null.
// `significado` null = nome de categoria: corrige a frase, mas não entra no vocabulário.
export function sugerirCorrecoes(texto, categorias = [], vocab = VOCABULARIO_PADRAO, extras = {}) {
  const tokens = tirarIgnoradas(limparFala(String(texto || '').trim().split(/\s+/).filter(Boolean)), vocab);
  const normais = tokens.map(normalizar);
  const conhecidas = new Set([
    ...Object.values(vocab).flat(),
    ...(vocab.ignorar ?? VOCABULARIO_PADRAO.ignorar),
    ...(vocab.parcelas ?? VOCABULARIO_PADRAO.parcelas),
    ...(vocab.cartao ?? VOCABULARIO_PADRAO.cartao),
    ...LIGACAO,
    ...[...categorias, ...(extras.cartoes ?? []), ...(extras.metas ?? [])].flatMap((c) => normalizar(c.nome).split(/\s+/)),
  ]);
  const desconhecida = (i) =>
    normais[i].length >= MINIMO && !conhecidas.has(normais[i]) && lerValor(tokens[i]) === null && !tokens[i].startsWith('#');

  const palavrasDe = (significado) =>
    (vocab[significado] ?? []).filter((p) => !p.includes(' ')).map((alvo) => ({ alvo, para: alvo, significado }));
  const opcoes = OPCOES_CORRIGIVEIS.flatMap(palavrasDe);
  const tipos = TIPOS.flatMap((t) => palavrasDe(`tipo_${t}`));
  let temTipo = Boolean(acharTipo(tokens, vocab));

  const trocas = new Map(); // índice do token -> troca
  for (let i = 0; i < tokens.length; i++) {
    if (!desconhecida(i)) continue;
    const achada = maisParecida(normais[i], temTipo ? opcoes : [...tipos, ...opcoes]);
    if (!achada) continue;
    trocas.set(i, { de: normais[i], para: achada.para, significado: achada.significado });
    if (achada.significado.startsWith('tipo_')) temTipo = true;
  }

  const montar = () => tokens.map((t, i) => trocas.get(i)?.para ?? t).join(' ');
  const lido = interpretarMensagem(montar(), categorias, vocab, undefined, extras);
  if (lido.erro) return null;

  // Categoria escrita errada ("alimetacao" -> Alimentação), se nenhuma bateu.
  if (!lido.categoria_id) {
    const nomes = categorias
      .filter((c) => (c.tipo === lido.tipo || c.tipo === 'ambos') && !c.nome.trim().includes(' '))
      .map((c) => ({ alvo: normalizar(c.nome), para: c.nome, significado: null }));
    for (let i = 0; i < tokens.length; i++) {
      if (trocas.has(i) || !desconhecida(i)) continue;
      const achada = maisParecida(normais[i], nomes);
      if (achada) {
        trocas.set(i, { de: normais[i], para: achada.para, significado: null });
        break;
      }
    }
  }

  if (!trocas.size) return null;
  const corrigido = montar();
  if (interpretarMensagem(corrigido, categorias, vocab, undefined, extras).erro) return null;
  const unicas = [...new Map([...trocas.values()].map((t) => [t.de, t])).values()];
  return { texto: corrigido, trocas: unicas };
}
