// Cabeçalhos de segurança HTTP. Fonte única: a API (src/app.js), o servidor local
// (src/server.js) e o Netlify (app/dist/_headers, gerado por scripts/cabecalhos-netlify.mjs).

// O site (build web do Expo). Origens externas: só o login do Google (script, botão em
// iframe e estilo) e as fotos de perfil do Google.
// style-src precisa de 'unsafe-inline': o react-native-web cria os estilos em <style> na hora.
const CSP_SITE = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: blob: https://*.googleusercontent.com",
  "font-src 'self' data:",
  "connect-src 'self' https://accounts.google.com/gsi/",
  'frame-src https://accounts.google.com/gsi/',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const COMUNS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  // O login do Google confere a origem pelo Referer: não usar no-referrer/same-origin.
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Microfone só para o ditado da WESIA; o resto desligado.
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=(), payment=(), usb=()',
};

export const CABECALHOS_SITE = {
  ...COMUNS,
  'Content-Security-Policy': CSP_SITE,
  // O popup do login do Google precisa conversar com a página que o abriu.
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};

// A API só devolve JSON: nada pode ser carregado nem embutido a partir dela.
export const CABECALHOS_API = {
  ...COMUNS,
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
};
