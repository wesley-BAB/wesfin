// Cabeçalhos de segurança HTTP. Fonte única: a API (src/app.js), o servidor local
// (src/server.js) e o Netlify (app/dist/_headers, gerado por scripts/cabecalhos-netlify.mjs).

// O site (build web do Expo). Origens externas: o login do Google (script, botão em
// iframe e estilo), as fotos de perfil do Google e o formulário de cartão do Mercado Pago
// (SDK, campos seguros em iframe, antifraude e imagens das bandeiras).
// style-src precisa de 'unsafe-inline': o react-native-web cria os estilos em <style> na hora.
const MP = 'https://*.mercadopago.com https://*.mercadolibre.com https://*.mercadolivre.com https://*.mlstatic.com';
const CSP_SITE = [
  "default-src 'self'",
  // 'wasm-unsafe-eval': só compila WebAssembly (o leitor de fotos, servido pelo próprio site em /ocr).
  `script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client https://sdk.mercadopago.com ${MP}`,  `style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style ${MP}`,
  `img-src 'self' data: blob: https://*.googleusercontent.com ${MP}`,
  `font-src 'self' data: ${MP}`,
  `connect-src 'self' https://accounts.google.com/gsi/ ${MP}`,
  `frame-src https://accounts.google.com/gsi/ ${MP}`,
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
  // Microfone para o ditado da WESIA e câmera para ler QR Code de Pix/boleto; o resto desligado.
  'Permissions-Policy': 'microphone=(self), camera=(self), geolocation=(), payment=(), usb=()',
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
