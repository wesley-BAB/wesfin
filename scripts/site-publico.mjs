// Depois do build web: monta a parte pública do site em app/dist.
//   index.html  -> app.html (o app, com noindex) e site/index.html vira a página inicial
//   404.html, og.png, logos, ícone e verificação do Search Console; robots.txt e sitemap.xml
//   _redirects: API, "/" com cookie de sessão -> app, telas do app -> app, resto -> 404
import { copyFileSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COOKIE_SESSAO, rotasDoApp } from '../src/siteRotas.js';

const SITE = 'https://wesfin.com.br';
const dist = (arquivo) => new URL(`../app/dist/${arquivo}`, import.meta.url);
const raiz = (arquivo) => new URL(`../${arquivo}`, import.meta.url);

// O app não deve aparecer no Google (é a área logada).
renameSync(dist('index.html'), dist('app.html'));
const app = readFileSync(dist('app.html'), 'utf8');
writeFileSync(dist('app.html'), app.replace('<head>', '<head><meta name="robots" content="noindex, nofollow" />'));

copyFileSync(raiz('site/index.html'), dist('index.html'));
copyFileSync(raiz('site/404.html'), dist('404.html'));
copyFileSync(raiz('site/og.png'), dist('og.png'));
// Verificação do Google Search Console (arquivo google<código>.html na raiz).
for (const arquivo of readdirSync(raiz('site'))) if (/^google[0-9a-f]+\.html$/.test(arquivo)) copyFileSync(raiz(`site/${arquivo}`), dist(arquivo));
copyFileSync(raiz('app/assets/marca/marca-fundo-claro.svg'), dist('marca-fundo-claro.svg'));
copyFileSync(raiz('app/assets/marca/marca-fundo-escuro.svg'), dist('marca-fundo-escuro.svg'));
copyFileSync(raiz('app/assets/icon.png'), dist('apple-touch-icon.png'));

const rotas = rotasDoApp(fileURLToPath(new URL('../app/src/app', import.meta.url)));

writeFileSync(dist('robots.txt'), [
  'User-agent: *',
  'Allow: /$',
  'Disallow: /api/',
  ...rotas.map((r) => `Disallow: ${r}`),
  '',
  `Sitemap: ${SITE}/sitemap.xml`,
  '',
].join('\n'));

const hoje = new Date().toISOString().slice(0, 10);
writeFileSync(dist('sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}/</loc><lastmod>${hoje}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>
</urlset>
`);

// Netlify: a primeira regra que bate vale; "!" força mesmo havendo arquivo.
writeFileSync(dist('_redirects'), [
  '/api/*  /.netlify/functions/api/:splat  200!',
  `/  /app.html  200!  Cookie=${COOKIE_SESSAO}`,
  ...rotas.map((r) => `${r}  /app.html  200!`),
  '/*  /404.html  404',
  '',
].join('\n'));

console.log(`app/dist: página pública, 404, robots.txt, sitemap.xml e _redirects (${rotas.length} telas do app)`);
