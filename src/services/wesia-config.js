import { db } from '../db.js';

// Critérios configuráveis da autonomia da WESIA (tabela wesia_config, editável no /admin).
// O padrão vale enquanto a chave não existir no banco; o banco só sobrescreve o que tiver.
export const CONFIG_PADRAO = {
  // Política de ação: >= alta grava direto (com desfazer); >= media confirma com um toque;
  // abaixo disso confirma explicando a dúvida. Conflito relevante nunca grava.
  confianca: { alta: 0.8, media: 0.55, voz: -0.05, regra_ruim: 0.8, minimo_eventos_regra: 5 },
  // Desfazer/apagar até `janela_minutos` depois de gravar = provável erro.
  sinais: { janela_minutos: 10, ignorado_horas: 24 },
  promocao: {
    automatica: true,
    minimo_usuarios: 3,
    minimo_acertos: 5,
    maximo_erros: 1,
    precisao_minima: 0.9,
    maxima_piora: 0.02, // simulação: no máximo 2% das frases podem piorar
  },
  quarentena: { precisao_minima: 0.8, minimo_eventos: 5 },
  // Classificador estatístico (fase 6): só apoio. Discordância forte -> pede confirmação.
  classificador: { ligado: true, minimo_exemplos: 20, discordancia: 0.8, concordancia: 0.7, bonus: 0.03 },
  // Gasto muito acima do padrão da categoria pede confirmação no chat.
  padrao: { vezes: 3, acima: 100, minimo_lancamentos: 5 },
  // Alerta de fatura comprometendo a renda.
  habitos: { fatura_renda: 0.3 },
};

// Limites aceitos por campo: [mínimo, máximo] para números; booleanos livres.
const LIMITES = {
  'confianca.alta': [0.5, 1], 'confianca.media': [0.2, 0.95], 'confianca.voz': [-0.3, 0], 'confianca.regra_ruim': [0.3, 1], 'confianca.minimo_eventos_regra': [1, 1000],
  'sinais.janela_minutos': [1, 1440], 'sinais.ignorado_horas': [1, 720],
  'promocao.minimo_usuarios': [2, 1000], 'promocao.minimo_acertos': [1, 10000], 'promocao.maximo_erros': [0, 1000],
  'promocao.precisao_minima': [0.5, 1], 'promocao.maxima_piora': [0, 0.5],
  'quarentena.precisao_minima': [0.3, 1], 'quarentena.minimo_eventos': [1, 10000],
  'classificador.minimo_exemplos': [5, 100000], 'classificador.discordancia': [0.5, 1], 'classificador.concordancia': [0.5, 1], 'classificador.bonus': [0, 0.2],
  'padrao.vezes': [1.5, 20], 'padrao.acima': [0, 100000], 'padrao.minimo_lancamentos': [2, 1000],
  'habitos.fatura_renda': [0.05, 2],
};

// Junta o padrão com o que veio do banco (só chaves conhecidas, com o tipo certo).
export function mesclarConfig(linhas = []) {
  const config = structuredClone(CONFIG_PADRAO);
  for (const { chave, valor } of linhas) {
    if (!config[chave] || !valor || typeof valor !== 'object') continue;
    for (const [k, v] of Object.entries(valor)) {
      if (typeof config[chave][k] === typeof v) config[chave][k] = v;
    }
  }
  return config;
}

// Valida uma alteração vinda do /admin: { grupo: { campo: valor } }. Lança com mensagem clara.
export function validarConfig(alteracao) {
  const limpo = {};
  for (const [grupo, campos] of Object.entries(alteracao ?? {})) {
    if (!CONFIG_PADRAO[grupo] || !campos || typeof campos !== 'object') throw new Error(`Grupo desconhecido: ${grupo}`);
    for (const [campo, valor] of Object.entries(campos)) {
      const padrao = CONFIG_PADRAO[grupo][campo];
      if (padrao === undefined) throw new Error(`Campo desconhecido: ${grupo}.${campo}`);
      if (typeof padrao === 'boolean') {
        if (typeof valor !== 'boolean') throw new Error(`${grupo}.${campo} precisa ser sim ou não`);
      } else {
        const n = Number(valor);
        const [min, max] = LIMITES[`${grupo}.${campo}`];
        if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${grupo}.${campo} precisa estar entre ${min} e ${max}`);
        (limpo[grupo] ??= {})[campo] = n;
        continue;
      }
      (limpo[grupo] ??= {})[campo] = valor;
    }
  }
  const final = mesclarConfig(Object.entries(limpo).map(([chave, valor]) => ({ chave, valor })));
  if (final.confianca.media >= final.confianca.alta) throw new Error('A confiança média precisa ser menor que a alta');
  return limpo;
}

const VALIDADE_MS = 60_000;
let cache = null;
export const limparCacheConfig = () => { cache = null; };

export async function carregarConfig() {
  if (cache && Date.now() - cache.em < VALIDADE_MS) return cache.config;
  try {
    const { data, error } = await db.from('wesia_config').select('chave, valor');
    if (error) throw new Error(error.message);
    cache = { em: Date.now(), config: mesclarConfig(data) };
  } catch (e) {
    console.warn('[wesia] configuração padrão:', e.message);
    cache = { em: Date.now(), config: mesclarConfig() };
  }
  return cache.config;
}
