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
  if (caminho.startsWith('/guias/') && !caminho.endsWith('/')) caminho += '/';
  if (caminho === '/' || caminho === '/guias/' || /^\/guias\/[a-z0-9-]+\/$/.test(caminho)) return caminho;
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
  };
}

const tabelaAusente = (erro) => /visitantes_site|visitantes_resumo|schema cache|does not exist|not find/i.test(String(erro?.message || erro || ''));

export async function registrarVisita(visita) {
  if (!visita) return { registrado: false, motivo: 'ignorado' };
  const { error } = await db.from('visitantes_site').insert(visita);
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

function agrupar(linhas, chave, limite = 10) {
  const mapa = new Map();
  for (const linha of linhas) {
    const nome = linha[chave] || '—';
    const atual = mapa.get(nome) || { nome, visitas: 0, visitantes: new Set() };
    atual.visitas += 1;
    if (linha.visitante_hash) atual.visitantes.add(linha.visitante_hash);
    mapa.set(nome, atual);
  }
  return [...mapa.values()]
    .map(({ nome, visitas, visitantes }) => ({ nome, visitas, visitantes: visitantes.size }))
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
      .map(({ criado_em, dia, caminho, origem_nome, origem_tipo, dispositivo, navegador, pais, cidade }) => ({
        criado_em, dia, caminho, origem_nome, origem_tipo, dispositivo, navegador, pais, cidade,
      })),
  };
}

export async function resumoVisitantes() {
  const rpc = await db.rpc('visitantes_resumo');
  if (!rpc.error && rpc.data) return { disponivel: true, ...rpc.data };
  if (rpc.error && !tabelaAusente(rpc.error)) throw new Error(`Supabase: ${rpc.error.message}`);
  try {
    const linhas = await buscarTodas(() =>
      db.from('visitantes_site')
        .select('id, criado_em, dia, caminho, origem_tipo, origem_nome, utm_source, utm_campaign, dispositivo, navegador, pais, cidade, visitante_hash')
        .order('id'),
    );
    return resumirVisitas(linhas);
  } catch (erro) {
    if (tabelaAusente(erro)) {
      return {
        disponivel: false,
        migracao: 'supabase/migracao_020_visitantes.sql',
        hoje: { visitas: 0, visitantes: 0 },
        ultimos7: { visitas: 0, visitantes: 0 },
        ultimos30: { visitas: 0, visitantes: 0 },
        total: { visitas: 0, visitantes: 0 },
        serie: [], origens: [], tiposOrigem: [], paginas: [], campanhas: [],
        dispositivos: [], navegadores: [], paises: [], recentes: [],
      };
    }
    throw erro;
  }
}
