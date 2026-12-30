// Depois do build web: monta a parte pública do site em app/dist.
//   index.html  -> app.html (o app, com noindex) e site/index.html vira a página inicial
//   guias (site/guias.mjs), 404.html, og.png, logos, ícone, manifest e verificação do Search Console;
//   robots.txt e sitemap.xml
//   _redirects: API, "/" com cookie de sessão -> app, telas do app -> app, resto -> 404
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COOKIE_SESSAO, rotasDoApp } from '../src/siteRotas.js';
import { GUIAS } from '../site/guias.mjs';
import { paginaGuia, paginaListaGuias } from '../site/modelo-guia.mjs';
import { CALCULADORAS, PAGINAS_INTENCAO, PUBLICADO_SEO2, ROTAS_SEO2 } from '../site/paginas-seo.mjs';
import { paginaCalculadora, paginaIntencao, paginaListaCalculadoras } from '../site/modelo-paginas.mjs';

const SITE = 'https://wesfin.com.br';
const dist = (arquivo) => new URL(`../app/dist/${arquivo}`, import.meta.url);
const raiz = (arquivo) => new URL(`../${arquivo}`, import.meta.url);

// O app não deve aparecer no Google (é a área logada).
renameSync(dist('index.html'), dist('app.html'));
const app = readFileSync(dist('app.html'), 'utf8');
writeFileSync(dist('app.html'), app.replace('<head>', '<head><meta name="robots" content="noindex, nofollow" />'));

// Página inicial com os 3 guias mais recentes.
const recentes = [...GUIAS].sort((a, b) => b.publicado.localeCompare(a.publicado)).slice(0, 3);
const cartoesGuias = recentes
  .map((g) => `          <a class="guia" href="/guias/${g.slug}/"><strong>${g.titulo}</strong><span>${g.resumo}</span><em>Ler guia →</em></a>`)
  .join('\n');
writeFileSync(dist('index.html'), readFileSync(raiz('site/index.html'), 'utf8').replace('<!-- GUIAS -->', cartoesGuias));

// Guias: /guias/ e /guias/<slug>/
mkdirSync(dist('guias'), { recursive: true });
writeFileSync(dist('guias/index.html'), paginaListaGuias(GUIAS));
for (const guia of GUIAS) {
  mkdirSync(dist(`guias/${guia.slug}`), { recursive: true });
  writeFileSync(dist(`guias/${guia.slug}/index.html`), paginaGuia(guia, GUIAS));
}
copyFileSync(raiz('site/guias.css'), dist('guias.css'));
copyFileSync(raiz('site/visitantes.js'), dist('visitantes.js'));
copyFileSync(raiz('site/calculadoras.js'), dist('calculadoras.js'));

// Páginas de intenção: /<slug>/; calculadoras: /calculadoras/ e /calculadoras/<slug>/
for (const pagina of PAGINAS_INTENCAO) {
  mkdirSync(dist(pagina.slug), { recursive: true });
  writeFileSync(dist(`${pagina.slug}/index.html`), paginaIntencao(pagina));
}
mkdirSync(dist('calculadoras'), { recursive: true });
writeFileSync(dist('calculadoras/index.html'), paginaListaCalculadoras());
for (const calculadora of CALCULADORAS) {
  mkdirSync(dist(`calculadoras/${calculadora.slug}`), { recursive: true });
  writeFileSync(dist(`calculadoras/${calculadora.slug}/index.html`), paginaCalculadora(calculadora));
}

writeFileSync(dist('site.webmanifest'), JSON.stringify({
  id: '/',
  name: 'WESFIN – Controle financeiro',
  short_name: 'WESFIN',
  description: 'App financeiro para controle de gastos, cartões, faturas e metas com a assistente WESIA.',
  lang: 'pt-BR',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  categories: ['finance', 'productivity'],
  background_color: '#f6f6f3',
  theme_color: '#2e9d4f',
  icons: [
    { src: '/favicon.png', sizes: '96x96', type: 'image/png', purpose: 'any' },
    { src: '/apple-touch-icon.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' },
  ],
  screenshots: [{ src: '/og.png', sizes: '1200x630', type: 'image/png', form_factor: 'wide', label: 'WESFIN: controle financeiro com a assistente WESIA' }],
  // "Compartilhar com o WESFIN" (PWA instalado no Android): app/public/sw.js recebe e abre /importar.
  share_target: {
    action: '/receber',
    method: 'POST',
    enctype: 'multipart/form-data',
    params: {
      title: 'title',
      text: 'text',
      url: 'url',
      files: [{ name: 'arquivo', accept: ['image/*', 'application/pdf', 'text/csv', 'text/comma-separated-values', 'text/plain', 'application/x-ofx', '.csv', '.ofx', '.pdf'] }],
    },
  },
}, null, 2));
copyFileSync(raiz('site/404.html'), dist('404.html'));
copyFileSync(raiz('site/og.png'), dist('og.png'));
// Verificação do Google Search Console (arquivo google<código>.html na raiz).
for (const arquivo of readdirSync(raiz('site'))) if (/^google[0-9a-f]+\.html$/.test(arquivo)) copyFileSync(raiz(`site/${arquivo}`), dist(arquivo));
copyFileSync(raiz('app/assets/marca/marca-fundo-claro.svg'), dist('marca-fundo-claro.svg'));
copyFileSync(raiz('app/assets/marca/marca-fundo-escuro.svg'), dist('marca-fundo-escuro.svg'));
copyFileSync(raiz('app/assets/icon.png'), dist('apple-touch-icon.png'));
copyFileSync(raiz('app/assets/favicon.png'), dist('favicon.png'));

const rotas = rotasDoApp(fileURLToPath(new URL('../app/src/app', import.meta.url)));

writeFileSync(dist('robots.txt'), [
  'User-agent: *',
  'Allow: /$',
  'Allow: /guias/',
  ...ROTAS_SEO2.map((r) => `Allow: ${r}`),
  'Disallow: /api/',
  'Disallow: /app.html',
  'Disallow: /404.html',
  ...rotas.map((r) => `Disallow: ${r}`),
  '',
  `Sitemap: ${SITE}/sitemap.xml`,
  '',
].join('\n'));

const ultimoGuia = GUIAS.map((g) => g.atualizado).sort().at(-1);
// Sem lastmod inventado na home: ela muda com o código, não com a data do build.
const enderecos = [
  { loc: `${SITE}/` },
  { loc: `${SITE}/guias/`, lastmod: ultimoGuia },
  ...GUIAS.map((g) => ({ loc: `${SITE}/guias/${g.slug}/`, lastmod: g.atualizado })),
  ...ROTAS_SEO2.map((r) => ({ loc: `${SITE}${r}`, lastmod: PUBLICADO_SEO2 })),
];
writeFileSync(dist('sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${enderecos.map((e) => `  <url><loc>${e.loc}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`).join('\n')}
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

console.log(`app/dist: página pública, ${GUIAS.length} guias, ${PAGINAS_INTENCAO.length} páginas de intenção, ${CALCULADORAS.length} calculadoras, 404, robots.txt, sitemap.xml e _redirects (${rotas.length} telas do app)`);
