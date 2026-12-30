import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calcular503020, formatarMoeda } from '../site/calculadoras.js';
import { CALCULADORAS } from '../site/paginas-seo.mjs';
import { paginaCalculadora, paginaListaCalculadoras } from '../site/modelo-paginas.mjs';

const ler = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), 'utf8');
const home = ler('site/index.html');
const calculadorasJs = ler('site/calculadoras.js');

test('home tem calculadora 50-30-20 funcional com um campo, slider e exemplos', () => {
  assert.match(home, /data-calculadora-home/);
  assert.match(home, /id="titulo-calculadora">Para onde vai seu salário\?</);
  // Um campo principal rotulado, com ajuda e erro associados.
  assert.match(home, /<label class="rotulo-renda" for="renda-home">Sua renda líquida mensal<\/label>/);
  assert.match(home, /id="renda-home"[^>]*inputmode="decimal"[^>]*data-renda/);
  assert.match(home, /aria-describedby="ajuda-renda erro-renda"/);
  assert.match(home, /id="erro-renda" data-erro-home role="alert"/);
  // Slider sincronizado e exemplos rápidos.
  assert.match(home, /<input id="renda-faixa" type="range" min="1000" max="15000" step="100" value="4000" data-renda-faixa>/);
  for (const exemplo of ['2500', '4000', '7000']) {
    assert.match(home, new RegExp(`data-renda-exemplo="${exemplo}" aria-pressed=`));
  }
  // Resultado instantâneo visual + resumo para leitor de tela.
  for (const parte of ['necessidades', 'desejos', 'objetivos']) {
    assert.match(home, new RegExp(`data-valor="${parte}"`));
    assert.match(home, new RegExp(`data-barra="${parte}"`));
    assert.match(home, new RegExp(`data-pilha="${parte}"`));
  }
  assert.match(home, /aria-live="polite" data-resumo-home/);
  // Valores padrão (renda de R$ 4.000) já no HTML: funciona sem JavaScript.
  assert.match(home, /data-valor="necessidades">R\$ 2\.000,00</);
  assert.match(home, /data-valor="desejos">R\$ 1\.200,00</);
  assert.match(home, /data-valor="objetivos">R\$ 800,00</);
  // CTA grátis, calculadora completa e privacidade.
  assert.match(home, /href="\/login">Começar grátis e acompanhar de verdade</);
  assert.match(home, /href="\/calculadoras\/regra-50-30-20\/">Comparar com meus gastos atuais/);
  assert.match(home, /href="\/calculadoras\/">Todas as calculadoras</);
  assert.match(home, /Nenhum valor é enviado ao WESFIN/);
});

test('home reaproveita calcular503020 via calculadoras.js, sem duplicar a conta', () => {
  assert.match(home, /<script type="module" src="\/calculadoras\.js\?v=20261230-mobile"><\/script>/);
  assert.match(calculadorasJs, /\[data-calculadora-home\]/);
  assert.match(calculadorasJs, /calcular503020\(\{ renda: campo\.value \}\)/);
  // O formulário das páginas completas continua ligado do mesmo jeito.
  assert.match(calculadorasJs, /querySelectorAll\('\[data-calculadora\]'\)/);
  // Analytics e placeholder dos guias preservados.
  assert.match(home, /<script src="\/visitantes\.js" defer><\/script>/);
  assert.match(home, /<!-- GUIAS -->/);
  assert.match(home, /rel="canonical" href="https:\/\/wesfin\.com\.br\/"/);
});

test('cálculo da home aceita digitação brasileira e rejeita valor inválido', () => {
  assert.deepEqual(
    (({ necessidades, desejos, objetivos }) => ({ necessidades, desejos, objetivos }))(calcular503020({ renda: '4.000' })),
    { necessidades: 2000, desejos: 1200, objetivos: 800 },
  );
  assert.equal(calcular503020({ renda: '2.500,50' }).necessidades, 1250.25);
  assert.equal(calcular503020({ renda: 'R$ 7.000' }).objetivos, 1400);
  assert.equal(calcular503020({ renda: '' }), null);
  assert.equal(calcular503020({ renda: 'abc' }), null);
  assert.equal(calcular503020({ renda: '-100' }), null);
  assert.equal(formatarMoeda(2000), 'R$ 2.000,00');
});

test('hub e páginas de calculadoras usam o novo padrão visual com barras', () => {
  const lista = paginaListaCalculadoras();
  assert.match(lista, /class="selo-pagina"/);
  assert.equal((lista.match(/icone-cartao/g) || []).length, CALCULADORAS.length + 5);
  for (const calculadora of CALCULADORAS) {
    const html = paginaCalculadora(calculadora);
    assert.match(html, /class="selo-pagina">Calculadora gratuita</);
    assert.match(html, /class="calculadora-cabecalho"/);
    assert.match(html, /aria-live="polite"/);
  }
  // As barras de resultado são geradas pela lógica compartilhada.
  assert.match(calculadorasJs, /barra-resultado/);
  assert.match(ler('site/guias.css'), /\.barra-resultado span/);
  assert.match(ler('site/guias.css'), /prefers-color-scheme: dark/);
  assert.match(ler('site/guias.css'), /prefers-reduced-motion: reduce/);
});
