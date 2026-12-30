import { createHash } from 'node:crypto';
import { buscarTodas, db } from '../db.js';
import { config } from '../config.js';
import { partesLocais, pad } from '../datas.js';

// Visitantes do site público, sem serviço externo e sem guardar IP bruto.
// O identificador é um hash que muda todo dia (IP + navegador + sal do servidor):
// serve para estimar visitantes únicos do dia, não para seguir a pessoa.
const BUSCAS = [
  ['google.', 'Google'], ['bing.com', 'Bing'], ['duckduckgo.com', 'DuckDuckGo'],
  ['search.yahoo.', 'Yahoo'], ['ecosia.org', 'Ecosia'], ['brave.com', 'Brave'],
];
const REDES = [
  ['instagram.com', 'Instagram'], ['facebook.com', 'Facebook'], ['fb.com', 'Facebook'],
  ['tiktok.com', 'TikTok'], ['youtube.com', 'YouTube'], ['youtu.be', 'YouTube'],
  ['linkedin.com', 'LinkedIn'], ['twitter.com', 'X'], ['x.com', 'X'],
  ['threads.net', 'Threads'], ['whatsapp.com', 'WhatsApp'], ['wa.me', 'WhatsApp'],
  ['telegram.org', 'Telegram'], ['t.me', 'Telegram'], ['pinterest.', 'Pinterest'],
];
const BOTS = /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegrambot|discordbot|slackbot|linkedinbot|twitterbot|pinterest|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|monitor|preview|curl|wget|python-requests|axios|node-fetch/i;

export const ehBot = (ua = '') => !String(ua).trim() || BOTS.test(String(ua));

export const DURACAO_MAX_SEGUNDOS = 3600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const visitaIdValido = (valor) => UUID.test(String(valor || ''));

// Duração ativa na página, em segundos inteiros. Fora do intervalo ou
// não numérica vira null (não entra na média); acima do teto é cortada.
export function validarDuracao(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero < 0) return null;
  return Math.min(DURACAO_MAX_SEGUNDOS, Math.floor(numero));
}

export function estatisticasTempo(linhas = []) {
  const duracoes = linhas
    .map((l) => validarDuracao(l?.duracao_segundos))
    .filter((d) => d !== null)
    .sort((a, b) => a - b);
  if (!duracoes.length) {
    return { visitasComTempo: 0, tempoTotalSegundos: 0, tempoMedioSegundos: null, tempoMedianaSegundos: null };
  }
  const total = duracoes.reduce((soma, d) => soma + d, 0);
  const meio = Math.floor(duracoes.length / 2);
  const mediana = duracoes.length % 2
    ? duracoes[meio]
    : Math.round((duracoes[meio - 1] + duracoes[meio]) / 2);
  return {
    visitasComTempo: duracoes.length,
    tempoTotalSegundos: total,
    tempoMedioSegundos: Math.round(total / duracoes.length),
    tempoMedianaSegundos: mediana,
  };
}

const limpar = (valor, max = 80) => {
  const texto = String(valor ?? '').trim().toLowerCase().replace(/[^a-z0-9._\- ]+/g, '').slice(0, max);
  return texto || null;
};

export function normalizarCaminho(valor) {
  let caminho;
  try { caminho = new URL(String(valor || '/'), 'https://wesfin.com.br').pathname; }
  catch { return null; }
  try { caminho = decodeURIComponent(caminho); } catch { return null; }
  caminho = caminho.replace(/\/{2,}/g, '/').toLowerCase();
  if (caminho !== '/' && caminho.endsWith('/')) caminho = caminho.slice(0, -1);
  if (caminho === '/guias') caminho = '/guias/';
  if (caminho === '/calculadoras') caminho = '/calculadoras/';
  if ((caminho.startsWith('/guias/') || caminho.startsWith('/calculadoras/')) && !caminho.endsWith('/')) caminho += '/';
  const paginasIntencao = new Set([
    '/app-para-controlar-gastos-pelo-celular/',
    '/app-financeiro-para-casal/',
    '/controle-financeiro-por-voz/',
    '/alternativa-a-planilha-de-gastos/',
    '/controlar-fatura-do-cartao-pelo-app/',
  ]);
  if (paginasIntencao.has(`${caminho}/`)) caminho += '/';
  if (caminho === '/' || caminho === '/guias/' || caminho === '/calculadoras/' || paginasIntencao.has(caminho) || /^\/(guias|calculadoras)\/[a-z0-9-]+\/$/.test(caminho)) return caminho;
  return null;
}

function hostDe(valor) {
  try {
    const url = new URL(String(valor || ''));
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return url.hostname.toLowerCase().replace(/^www\./, '').slice(0, 120);
  } catch { return null; }
}

export function classificarOrigem({ referrer, utmSource, utmMedium } = {}) {
  const fonte = limpar(utmSource, 60);
  const meio = limpar(utmMedium, 60);
  if (fonte) {
    const tipo = /cpc|ppc|paid|ads/.test(meio || '') ? 'campanha' : /social/.test(meio || '') ? 'rede_social' : 'campanha';
    return { origem_tipo: tipo, origem_nome: fonte, referrer_host: hostDe(referrer) };
  }
  const host = hostDe(referrer);
  if (!host || host === 'wesfin.com.br') return { origem_tipo: 'direto', origem_nome: 'Direto', referrer_host: null };
  const busca = BUSCAS.find(([trecho]) => host.includes(trecho));
  if (busca) return { origem_tipo: 'busca', origem_nome: busca[1], referrer_host: host };
  const rede = REDES.find(([trecho]) => host === trecho || host.endsWith(`.${trecho}`) || host.includes(trecho));
  if (rede) return { origem_tipo: 'rede_social', origem_nome: rede[1], referrer_host: host };
  return { origem_tipo: 'site', origem_nome: host, referrer_host: host };
}

export function dispositivoENavegador(ua = '') {
  const texto = String(ua);
  const dispositivo = /ipad|tablet/i.test(texto) ? 'tablet' : /mobi|android|iphone/i.test(texto) ? 'celular' : 'computador';
  const navegador = /edg\//i.test(texto) ? 'Edge'
    : /opr\/|opera/i.test(texto) ? 'Opera'
    : /firefox\//i.test(texto) ? 'Firefox'
    : /chrome\/|crios\//i.test(texto) ? 'Chrome'
    : /safari\//i.test(texto) ? 'Safari' : 'Outro';
  return { dispositivo, navegador };
}

export const diaLocal = (data = new Date()) => {
  const p = partesLocais(data);
  return `${p.ano}-${pad(p.mes)}-${pad(p.dia)}`;
};

export function montarVisita({ corpo = {}, ip = '', userAgent = '', cabecalhos = {}, agora = new Date() } = {}) {
  const caminho = normalizarCaminho(corpo.caminho);
  if (!caminho || ehBot(userAgent)) return null;
  const origem = classificarOrigem({
    referrer: corpo.referrer,
    utmSource: corpo.utm_source,
    utmMedium: corpo.utm_medium,
  });
  const dia = diaLocal(agora);
  const sal = process.env.VISITANTES_SALT || config.supabaseKey;
  const visitante_hash = createHash('sha256')
    .update(`${dia}|${ip || 'sem-ip'}|${String(userAgent).slice(0, 300)}|${sal}`)
    .digest('hex');
  const paisBruto = cabecalhos['cf-ipcountry'] || cabecalhos['x-vercel-ip-country'] || cabecalhos['x-nf-country'] || cabecalhos['x-country-code'];
  const pais = /^[a-z]{2}$/i.test(String(paisBruto || '')) ? String(paisBruto).toUpperCase() : null;
  const cidadeBruta = cabecalhos['x-vercel-ip-city'] || cabecalhos['x-nf-city'];
  let cidade = null;
  try { cidade = cidadeBruta ? decodeURIComponent(String(cidadeBruta)).slice(0, 80) : null; } catch { cidade = null; }
  return {
    dia,
    caminho,
    ...origem,
    utm_source: limpar(corpo.utm_source, 60),
    utm_medium: limpar(corpo.utm_medium, 60),
    utm_campaign: limpar(corpo.utm_campaign, 80),
    ...dispositivoENavegador(userAgent),
    pais,
    cidade,
    visitante_hash,
    visita_id: visitaIdValido(corpo.visita_id) ? String(corpo.visita_id).toLowerCase() : null,
  };
}

const tabelaAusente = (erro) => /visitantes_site|visitantes_resumo|schema cache|does not exist|not find/i.test(String(erro?.message || erro || ''));

const colunaTempoAusente = (erro) =>
  /visita_id|duracao_segundos/.test(String(erro?.message || erro || '')) &&
  /column|schema cache|does not exist|not find/i.test(String(erro?.message || erro || ''));

export async function registrarVisita(visita) {
  if (!visita) return { registrado: false, motivo: 'ignorado' };
  let { error } = await db.from('visitantes_site').insert(visita);
  if (error && colunaTempoAusente(error)) {
    // Migração 021 ainda não aplicada: conta a visita sem o ID de duração.
    const { visita_id, ...semTempo } = visita;
    ({ error } = await db.from('visitantes_site').insert(semTempo));
  }
  if (error) {
    if (tabelaAusente(error)) return { registrado: false, motivo: 'migracao_pendente' };
    throw new Error(`Supabase: ${error.message}`);
  }
  // Retenção simples: no dia 1, apaga o que passou de 400 dias. Falha aqui não afeta a visita.
  if (visita.dia.endsWith('-01')) {
    const limite = new Date(Date.now() - 400 * 86400_000).toISOString().slice(0, 10);
    await db.from('visitantes_site').delete().lt('dia', limite);
  }
  return { registrado: true };
}

// Atualiza a duração da visita pelo ID anônimo gerado no cliente. Só sobe
// (heartbeat atrasado não reduz), com teto de 1h. Sem migração 021, ignora.
export async function atualizarTempoVisita({ visitaId, duracaoSegundos, userAgent = '' } = {}) {
  const duracao = validarDuracao(duracaoSegundos);
  if (!visitaIdValido(visitaId) || duracao === null || ehBot(userAgent)) {
    return { atualizado: false, motivo: 'ignorado' };
  }
  const { data, error } = await db.from('visitantes_site')
    .update({ duracao_segundos: duracao })
    .eq('visita_id', String(visitaId).toLowerCase())
    .or(`duracao_segundos.is.null,duracao_segundos.lt.${duracao}`)
    .select('id');
  if (error) {
    if (colunaTempoAusente(error) || tabelaAusente(error)) {
      return { atualizado: false, motivo: 'migracao_pendente' };
    }
    throw new Error(`Supabase: ${error.message}`);
  }
  return { atualizado: Boolean(data?.length) };
}

function agrupar(linhas, chave, limite = 10) {
  const mapa = new Map();
  for (const linha of linhas) {
    const nome = linha[chave] || '—';
    const atual = mapa.get(nome) || { nome, visitas: 0, visitantes: new Set(), linhas: [] };
    atual.visitas += 1;
    atual.linhas.push(linha);
    if (linha.visitante_hash) atual.visitantes.add(linha.visitante_hash);
    mapa.set(nome, atual);
  }
  return [...mapa.values()]
    .map(({ nome, visitas, visitantes, linhas: grupo }) => ({
      nome, visitas, visitantes: visitantes.size, ...estatisticasTempo(grupo),
    }))
    .sort((a, b) => b.visitas - a.visitas || a.nome.localeCompare(b.nome))
    .slice(0, limite);
}

export function resumirVisitas(linhas = [], agora = new Date()) {
  const hoje = diaLocal(agora);
  const diaMenos = (n) => diaLocal(new Date(agora.getTime() - n * 86400_000));
  const periodo = (desde) => {
    const parte = desde ? linhas.filter((l) => l.dia >= desde) : linhas;
    return {
      visitas: parte.length,
      visitantes: new Set(parte.map((l) => l.visitante_hash).filter(Boolean)).size,
      ...estatisticasTempo(parte),
    };
  };
  const ultimos30 = linhas.filter((l) => l.dia >= diaMenos(29));
  const serie = Array.from({ length: 30 }, (_, i) => {
    const dia = diaMenos(29 - i);
    const parte = ultimos30.filter((l) => l.dia === dia);
    return { dia, visitas: parte.length, visitantes: new Set(parte.map((l) => l.visitante_hash).filter(Boolean)).size };
  });
  return {
    disponivel: true,
    hoje: periodo(hoje),
    ultimos7: periodo(diaMenos(6)),
    ultimos30: periodo(diaMenos(29)),
    total: periodo(null),
    serie,
    origens: agrupar(ultimos30, 'origem_nome'),
    tiposOrigem: agrupar(ultimos30, 'origem_tipo'),
    paginas: agrupar(ultimos30, 'caminho'),
    campanhas: agrupar(ultimos30.filter((l) => l.utm_campaign || l.utm_source), 'utm_campaign'),
    dispositivos: agrupar(ultimos30, 'dispositivo'),
    navegadores: agrupar(ultimos30, 'navegador'),
    paises: agrupar(ultimos30.filter((l) => l.pais), 'pais'),
    recentes: [...linhas]
      .sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)))
      .slice(0, 20)
      .map(({ criado_em, dia, caminho, origem_nome, origem_tipo, dispositivo, navegador, pais, cidade, duracao_segundos }) => ({
        criado_em, dia, caminho, origem_nome, origem_tipo, dispositivo, navegador, pais, cidade,
        duracao_segundos: validarDuracao(duracao_segundos),
      })),
  };
}

export async function resumoVisitantes() {
  const rpc = await db.rpc('visitantes_resumo');
  if (!rpc.error && rpc.data) return { disponivel: true, ...rpc.data };
  if (rpc.error && !tabelaAusente(rpc.error)) throw new Error(`Supabase: ${rpc.error.message}`);
  try {
    let linhas;
    try {
      linhas = await buscarTodas(() =>
        db.from('visitantes_site')
          .select('id, criado_em, dia, caminho, origem_tipo, origem_nome, utm_source, utm_campaign, dispositivo, navegador, pais, cidade, visitante_hash, duracao_segundos')
          .order('id'),
      );
    } catch (erro) {
      if (!colunaTempoAusente(erro)) throw erro;
      linhas = await buscarTodas(() =>
        db.from('visitantes_site')
          .select('id, criado_em, dia, caminho, origem_tipo, origem_nome, utm_source, utm_campaign, dispositivo, navegador, pais, cidade, visitante_hash')
          .order('id'),
      );
    }
    return resumirVisitas(linhas);
  } catch (erro) {
    if (tabelaAusente(erro)) {
      return {
        disponivel: false,
        migracao: 'supabase/migracao_020_visitantes.sql',
        hoje: { visitas: 0, visitantes: 0, ...estatisticasTempo([]) },
        ultimos7: { visitas: 0, visitantes: 0, ...estatisticasTempo([]) },
        ultimos30: { visitas: 0, visitantes: 0, ...estatisticasTempo([]) },
        total: { visitas: 0, visitantes: 0, ...estatisticasTempo([]) },
        serie: [], origens: [], tiposOrigem: [], paginas: [], campanhas: [],
        dispositivos: [], navegadores: [], paises: [], recentes: [],
      };
    }
    throw erro;
  }
}
