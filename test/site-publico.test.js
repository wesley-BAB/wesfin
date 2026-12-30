import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GUIAS } from '../site/guias.mjs';
import { paginaGuia, paginaListaGuias } from '../site/modelo-guia.mjs';

const ler = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), 'utf8');

test('página inicial tem SEO, tipografia padrão e acessibilidade básica', () => {
  const html = ler('site/index.html');
  assert.match(html, /<html lang="pt-BR">/);
  assert.match(html, /app financeiro para controlar gastos/);
  assert.match(html, /app de finanças/);
  assert.match(html, /rel="canonical" href="https:\/\/wesfin\.com\.br\/"/);
  assert.match(html, /property="og:image:alt"/);
  assert.match(html, /name="twitter:image:alt"/);
  assert.match(html, /--fonte-base: 1rem/);
  assert.match(html, /--linha-texto: 1\.6/);
  assert.match(html, /--espaco-secao:/);
  assert.match(html, /class="pular" href="#conteudo"/);
  assert.match(html, /<picture><source media="\(prefers-color-scheme: dark\)"/);
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const dados = JSON.parse(json);
  const tipos = dados['@graph'].map((item) => item['@type']);
  assert.deepEqual(tipos, ['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage']);
});

test('guias geram metadados sociais e dados estruturados válidos', () => {
  const guia = paginaGuia(GUIAS[0], GUIAS);
  assert.match(guia, /property="article:published_time"/);
  assert.match(guia, /name="twitter:title"/);
  assert.match(guia, /rel="alternate" hreflang="pt-BR"/);
  const json = guia.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  assert.equal(JSON.parse(json)['@graph'][0]['@type'], 'Article');

  const lista = paginaListaGuias(GUIAS);
  assert.match(lista, /Guias de finanças pessoais/);
  assert.match(lista, /class="pular" href="#conteudo"/);
});

test('404 fica fora do índice e scripts públicos geram robots/sitemap coerentes', () => {
  assert.match(ler('site/404.html'), /name="robots" content="noindex, follow"/);
  const script = ler('scripts/site-publico.mjs');
  assert.match(script, /Allow: \/guias\//);
  assert.match(script, /Disallow: \/app\.html/);
  assert.match(script, /Sitemap: \$\{SITE\}\/sitemap\.xml/);
  assert.match(script, /categories: \['finance', 'productivity'\]/);
});
