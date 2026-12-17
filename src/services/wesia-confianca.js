import { CONFIG_PADRAO } from './wesia-config.js';
import { FAIXAS, acertou, chaveRegra, faixaDe } from './wesia-eventos.js';
import { PESO_CATEGORIA, PESO_TIPO, VALOR_PLAUSIVEL, calcularConfianca } from './parser.js';

// Fase 3: confiança explicável. Parte da conta do parser (tipo + valor + categoria + data)
// e ajusta com o que se sabe: conflitos, histórico de acerto de cada palavra, o que o
// usuário ensinou, a origem (voz erra mais), o classificador estatístico e o padrão de
// gasto. Cada ajuste vira um motivo { codigo, texto, efeito } para o evento e o /admin.

const TIPO = { saida: 'saída', entrada: 'entrada', investimento: 'investimento' };
const ORIGEM_CATEGORIA = {
  tag: 'categoria escrita com #',
  nome: 'nome da categoria na frase',
  aprendida: 'categoria que você já escolheu para esse estabelecimento',
  historico: 'categoria de um lançamento anterior igual',
  padrao: 'categoria padrão de investimento',
  classificador: 'categoria sugerida pelo classificador',
};
const r2 = (n) => Math.round(n * 100) / 100;

// `contexto`: { origem, config, estatisticas: Map(chave -> { acertos, erros }), escopos: Map(chave -> 'usuario'|'global'),
//               classificacao: { tipo, prob } | null, foraDoPadrao: { media, categoria } | null }
export function avaliarConfianca(lido, contexto = {}) {
  const { origem = 'chat', config = CONFIG_PADRAO, estatisticas = new Map(), escopos = new Map(), classificacao = null, foraDoPadrao = null } = contexto;
  const s = lido.sinais ?? {};
  const base = calcularConfianca(s);
  const motivos = [];
  const motivo = (codigo, texto, efeito = 0) => motivos.push({ codigo, texto, efeito: r2(efeito) });

  // Por que a base é essa (os mesmos pesos do parser).
  const tipoRegra = (lido.regras ?? []).find((r) => r.significado.startsWith('tipo_'));
  if (s.tipoOrigem === 'inicio') motivo('tipo_inicio', `"${tipoRegra?.palavra}" no começo da frase indica ${TIPO[lido.tipo]}`, PESO_TIPO.inicio);
  else if (s.tipoOrigem === 'meio') motivo('tipo_meio', `"${tipoRegra?.palavra}" no meio da frase indica ${TIPO[lido.tipo]}`, PESO_TIPO.meio);
  else if (s.tipoOrigem === 'cartao') motivo('tipo_cartao', 'cartão na frase: tratado como gasto', PESO_TIPO.cartao);
  if (lido.valor > 0) {
    const comum = lido.valor <= (VALOR_PLAUSIVEL[lido.tipo] ?? VALOR_PLAUSIVEL.saida);
    motivo(comum ? 'valor' : 'valor_incomum', comum ? 'valor encontrado' : 'valor acima do comum para uma mensagem rápida', comum ? 0.3 : 0.1);
  }
  if (s.categoriaOrigem) motivo(`categoria_${s.categoriaOrigem}`, ORIGEM_CATEGORIA[s.categoriaOrigem], PESO_CATEGORIA[s.categoriaOrigem]);
  else motivo('sem_categoria', 'nenhuma categoria reconhecida', 0.05);
  motivo(s.dataExplicita ? 'data' : 'data_hoje', s.dataExplicita ? 'data dita na frase' : 'sem data: hoje', s.dataExplicita ? 0.1 : 0.08);

  let ajuste = 0;
  const ajustar = (codigo, texto, efeito) => { ajuste += efeito; motivo(codigo, texto, efeito); };
  let conflito = null;
  let forcar = null;

  // Conflitos e ambiguidades.
  if (lido.ambiguidade === 'dois_tipos') {
    const outra = lido.conflito ? `"${lido.conflito.palavra}" (${TIPO[lido.conflito.tipo]})` : 'outra palavra de tipo';
    conflito = `a frase tem "${tipoRegra?.palavra}" (${TIPO[lido.tipo]}) e também ${outra}`;
    ajustar('dois_tipos', conflito, -0.2);
  } else if (lido.ambiguidade === 'dois_valores') {
    forcar ??= 'dois_valores';
    ajustar('dois_valores', 'mais de um número que parece valor', -0.15);
  } else if (lido.ambiguidade === 'duas_categorias') {
    forcar ??= 'duas_categorias';
    ajustar('duas_categorias', 'mais de uma categoria na frase', -0.1);
  }
  if (tipoRegra && tipoRegra.palavra.length <= 2) ajustar('abreviacao', `tipo por abreviação ("${tipoRegra.palavra}")`, -0.05);

  // Histórico de acerto de cada palavra usada (sinais dos desfechos).
  const c = config.confianca;
  for (const r of lido.regras ?? []) {
    const chave = chaveRegra(r.significado, r.palavra);
    const st = estatisticas.get(chave);
    const n = st ? st.acertos + st.erros : 0;
    if (escopos.get(chave) === 'usuario') ajustar('palavra_sua', `"${r.palavra}" é uma palavra que você ensinou`, 0.02);
    if (n < c.minimo_eventos_regra) continue;
    const precisao = st.acertos / n;
    if (precisao < c.regra_ruim) {
      forcar ??= 'regra_ruim';
      ajustar('regra_ruim', `"${r.palavra}" acertou ${Math.round(precisao * 100)}% de ${Math.round(n)} vezes`, -0.15);
    } else if (precisao >= 0.95) {
      ajustar('regra_boa', `"${r.palavra}" acertou ${Math.round(precisao * 100)}% de ${Math.round(n)} vezes`, 0.02);
    }
  }

  // Origem: o ditado troca palavras com mais frequência.
  if (origem === 'voz' && c.voz) ajustar('voz', 'veio por voz', c.voz);

  // Classificador estatístico: só apoio. Discordância forte pede confirmação; concordância
  // só reforça o que as regras já liberaram (ele não lê valor nem data, então nunca é ele
  // que transforma uma confirmação em gravação direta).
  const k = config.classificador;
  if (classificacao?.tipo && lido.tipo) {
    if (classificacao.tipo !== lido.tipo && classificacao.prob >= k.discordancia) {
      forcar ??= 'classificador';
      ajustar('classificador_discorda', `o classificador acha que é ${TIPO[classificacao.tipo]} (${Math.round(classificacao.prob * 100)}%)`, -0.1);
    } else if (classificacao.tipo === lido.tipo && classificacao.prob >= k.concordancia) {
      if (base + ajuste >= c.alta) ajustar('classificador_concorda', 'o classificador concorda com o tipo', k.bonus);
      else motivo('classificador_concorda', 'o classificador concorda com o tipo (não basta para gravar direto)', 0);
    }
  }

  if (foraDoPadrao) {
    forcar = 'fora_do_padrao';
    motivo('fora_do_padrao', `valor muito acima da média em ${foraDoPadrao.categoria}`, 0);
  }

  const valor = r2(Math.max(0, Math.min(1, base + ajuste)));
  return { valor, base, motivos, faixa: faixaDe(valor), conflito, forcar };
}

// Política de ação (configurável): conflito nunca grava; confirmação forçada (ambiguidade,
// palavra que costuma errar, classificador discordando, fora do padrão) pergunta; senão,
// alta grava direto (com desfazer), média confirma com um toque, baixa confirma explicando.
export function decidirAcao(avaliacao, config = CONFIG_PADRAO) {
  const { alta, media } = config.confianca;
  const nivel = avaliacao.valor >= alta ? 'alta' : avaliacao.valor >= media ? 'media' : 'baixa';
  if (avaliacao.conflito) return { acao: 'conflito', nivel };
  if (avaliacao.forcar) return { acao: 'confirmar', nivel, motivo: avaliacao.forcar };
  if (nivel === 'alta') return { acao: 'gravar', nivel };
  return { acao: 'confirmar', nivel, motivo: nivel === 'media' ? 'confianca_media' : 'confianca_baixa' };
}

// Texto curto da dúvida para o usuário (sem percentual: a confiança não é certeza).
export function explicarDuvida(avaliacao) {
  if (avaliacao.conflito) return avaliacao.conflito;
  const negativos = avaliacao.motivos.filter((m) => m.efeito < 0 || m.codigo === 'fora_do_padrao' || m.codigo === 'sem_categoria');
  return negativos.length ? negativos.map((m) => m.texto).slice(0, 2).join('; ') : 'quero ter certeza antes de gravar';
}

// ---------------------------------------------------------------------------
// Métricas de calibração: confiança prevista x acerto real, por faixa, ação e origem.
// Linhas de wesia_eventos com resposta. Uma faixa só é "calibrada" com eventos suficientes
// e diferença pequena entre o previsto e o acerto; senão o número é só uma estimativa.
export const MINIMO_CALIBRACAO = 30;
export const TOLERANCIA_CALIBRACAO = 0.1;

export function calibracao(eventos, { janela = 10 } = {}) {
  const grupos = { faixa: new Map(), acao: new Map(), origem: new Map() };
  for (const e of eventos) {
    const minutos = e.resolvido_em ? (new Date(e.resolvido_em) - new Date(e.criado_em)) / 60_000 : 0;
    const ok = acertou(e.resposta, e.alteracoes ?? [], { minutos, janela });
    if (ok === null || e.confianca === null || e.confianca === undefined) continue;
    for (const [grupo, chave] of [['faixa', e.faixa ?? faixaDe(e.confianca)], ['acao', e.acao], ['origem', e.origem]]) {
      const g = grupos[grupo].get(chave) ?? { chave, eventos: 0, acertos: 0, soma: 0 };
      g.eventos += 1;
      g.acertos += ok ? 1 : 0;
      g.soma += Number(e.confianca);
      grupos[grupo].set(chave, g);
    }
  }
  const fechar = (g) => {
    const previsto = r2(g.soma / g.eventos);
    const acerto = r2(g.acertos / g.eventos);
    return { chave: g.chave, eventos: g.eventos, previsto, acerto, calibrada: g.eventos >= MINIMO_CALIBRACAO && Math.abs(previsto - acerto) <= TOLERANCIA_CALIBRACAO };
  };
  return {
    por_faixa: FAIXAS.map((f) => grupos.faixa.get(f)).filter(Boolean).map(fechar),
    por_acao: [...grupos.acao.values()].map(fechar),
    por_origem: [...grupos.origem.values()].map(fechar),
  };
}
