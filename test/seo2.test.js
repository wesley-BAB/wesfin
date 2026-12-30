import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GUIAS } from '../site/guias.mjs';
import { CALCULADORAS, PAGINAS_INTENCAO, ROTAS_SEO2 } from '../site/paginas-seo.mjs';
import { paginaCalculadora, paginaIntencao, paginaListaCalculadoras } from '../site/modelo-paginas.mjs';
import { paginaGuia, paginaListaGuias } from '../site/modelo-guia.mjs';
import { calcular503020, calcularJurosFatura, calcularMeta, calcularReserva } from '../site/calculadoras.js';
import { normalizarCaminho } from '../src/services/visitantes.js';

const ler = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), 'utf8');
const jsonLd = (html) => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];

test('SEO 2 cria cinco páginas de intenção e quatro calculadoras distintas', () => {
  assert.equal(PAGINAS_INTENCAO.length, 5);
  assert.equal(CALCULADORAS.length, 4);
  assert.equal(new Set(ROTAS_SEO2).size, 10);
  assert.ok(ROTAS_SEO2.includes('/calculadoras/'));
  for (const pagina of [...PAGINAS_INTENCAO, ...CALCULADORAS]) {
    assert.ok(pagina.titulo.length >= 25, pagina.slug);
    assert.ok(pagina.descricao.length >= 90 && pagina.descricao.length <= 180, pagina.slug);
    assert.equal(pagina.faq.length, 3, pagina.slug);
    assert.ok(pagina.relacionados.length >= 3, pagina.slug);
  }
});

test('páginas de intenção têm canonical sem www, H1 único, FAQ e breadcrumb', () => {
  for (const pagina of PAGINAS_INTENCAO) {
    const html = paginaIntencao(pagina);
    assert.match(html, new RegExp(`rel="canonical" href="https://wesfin\\.com\\.br/${pagina.slug}/"`));
    assert.equal((html.match(/<h1>/g) || []).length, 1, pagina.slug);
    assert.match(html, /property="og:title"/);
    assert.match(html, /name="twitter:description"/);
    assert.match(html, /href="\/login"/);
    assert.match(html, /src="\/visitantes\.js"/);
    assert.deepEqual(jsonLd(html).map((item) => item['@type']), ['WebPage', 'FAQPage', 'BreadcrumbList']);
  }
});

test('calculadoras têm formulário acessível, fórmula, aviso e dados estruturados', () => {
  for (const calculadora of CALCULADORAS) {
    const html = paginaCalculadora(calculadora);
    assert.match(html, new RegExp(`data-calculadora="${calculadora.slug}"`));
    assert.match(html, /aria-live="polite"/);
    assert.match(html, /não são enviados ao WESFIN/);
    assert.match(html, /não é aconselhamento financeiro personalizado/);
    assert.match(html, /src="\/calculadoras\.js\?v=20261230-mobile"/);
    assert.deepEqual(jsonLd(html).map((item) => item['@type']), ['WebApplication', 'FAQPage', 'BreadcrumbList']);
  }
  const lista = paginaListaCalculadoras();
  for (const rota of ROTAS_SEO2) assert.ok(lista.includes(`href="${rota}"`), rota);
});

test('cálculos das calculadoras e validações', () => {
  assert.deepEqual(calcular503020({ renda: 4000, necessidadesAtuais: 2100, desejosAtuais: 1100, objetivosAtuais: 800 }), {
    renda: 4000, necessidades: 2000, desejos: 1200, objetivos: 800,
    diferencaNecessidades: -100, diferencaDesejos: 100, diferencaObjetivos: 0,
  });
  assert.deepEqual(calcularReserva({ custoMensal: 3500, meses: 6, jaGuardado: 5000, aporteMensal: 700 }), {
    meta: 21000, falta: 16000, percentual: 23.81, mesesParaCompletar: 23,
  });
  assert.deepEqual(calcularJurosFatura({ fatura: 2000, pagamento: 300, taxaMensal: 12 }), {
    restante: 1700, jurosEstimados: 204, proximoSaldo: 1904, percentualPago: 15,
  });
  assert.deepEqual(calcularMeta({ objetivo: 12000, jaGuardado: 2000, meses: 10, aporteMensal: 800 }), {
    falta: 10000, aporteNecessario: 1000, projetado: 10000, diferencaProjetada: -2000, mesesComAporteAtual: 13,
  });
  assert.equal(calcular503020({ renda: 0 }), null);
  assert.equal(calcularReserva({ custoMensal: 1000, meses: 61 }), null);
  assert.equal(calcularJurosFatura({ fatura: 1000, pagamento: -1, taxaMensal: 10 }), null);
  assert.equal(calcularMeta({ objetivo: 1000, meses: 0 }), null);
});

test('links internos ligam home, guias, intenção e calculadoras sem rotas inventadas', () => {
  const conhecidas = new Set([
    '/', '/guias/', '/login', '/#recursos', '/#precos', '/#perguntas',
    ...GUIAS.map((g) => `/guias/${g.slug}/`),
    ...ROTAS_SEO2,
  ]);
  const htmls = [
    ler('site/index.html'),
    paginaListaGuias(GUIAS),
    paginaGuia(GUIAS[0], GUIAS),
    paginaListaCalculadoras(),
    ...PAGINAS_INTENCAO.map(paginaIntencao),
    ...CALCULADORAS.map(paginaCalculadora),
  ];
  for (const html of htmls) {
    for (const [, href] of html.matchAll(/href="(\/[^"#]*\/?(?:#[^"]*)?)"/g)) {
      if (/\.(png|svg|css|js|webmanifest)$/.test(href)) continue;
      assert.ok(conhecidas.has(href), `link interno desconhecido: ${href}`);
    }
  }
  assert.match(ler('site/index.html'), /href="\/calculadoras\/regra-50-30-20\/"/);
  assert.match(paginaListaGuias(GUIAS), /href="\/alternativa-a-planilha-de-gastos\/"/);
});

test('build inclui novas rotas no sitemap/robots e analytics aceita só páginas públicas', () => {
  const build = ler('scripts/site-publico.mjs');
  assert.match(build, /ROTAS_SEO2\.map\(\(r\) => `Allow: \$\{r\}`\)/);
  assert.match(build, /ROTAS_SEO2\.map\(\(r\) => \(\{ loc: `\$\{SITE\}\$\{r\}`/);
  assert.match(build, /copyFileSync\(raiz\('site\/calculadoras\.js'\)/);
  for (const rota of ROTAS_SEO2) assert.equal(normalizarCaminho(rota), rota);
  assert.equal(normalizarCaminho('/app-financeiro-para-casal'), '/app-financeiro-para-casal/');
  assert.equal(normalizarCaminho('/calculadoras/meta-mensal'), '/calculadoras/meta-mensal/');
  assert.equal(normalizarCaminho('/admin'), null);
  assert.equal(normalizarCaminho('/login'), null);
  assert.match(ler('site/visitantes.js'), /calculadoras/);
  assert.match(ler('site/visitantes.js'), /app-financeiro-para-casal/);
});
