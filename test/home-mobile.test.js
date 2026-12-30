import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), 'utf8');
const home = ler('site/index.html');
const js = ler('site/calculadoras.js');

// Elemento falso mínimo para exercitar o wiring real da calculadora da home
// sem navegador: listeners, classList, style e dataset.
function elemento(extra = {}) {
  const ouvintes = new Map();
  return {
    value: '', textContent: '', dataset: {}, atributos: {},
    classList: { add() {}, remove() {} },
    style: { props: {}, setProperty(k, v) { this.props[k] = v; } },
    addEventListener(tipo, fn) { ouvintes.set(tipo, [...(ouvintes.get(tipo) || []), fn]); },
    disparar(tipo) { (ouvintes.get(tipo) || []).forEach((fn) => fn({ preventDefault() {} })); },
    setAttribute(k, v) { this.atributos[k] = v; },
    removeAttribute(k) { delete this.atributos[k]; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    ...extra,
  };
}

test('slider da home atualiza campo e valores em input e change (regressão mobile)', async () => {
  const campo = elemento({ value: '4.000' });
  const faixa = elemento({ value: '4000', min: '1000', max: '15000' });
  const erro = elemento();
  const resumo = elemento();
  const resultado = elemento();
  const valores = { necessidades: elemento(), desejos: elemento(), objetivos: elemento() };
  const barras = { necessidades: elemento(), desejos: elemento(), objetivos: elemento() };
  const pilhas = { necessidades: elemento(), desejos: elemento(), objetivos: elemento() };
  const exemplos = ['2500', '4000', '7000'].map((v) => elemento({ dataset: { rendaExemplo: v } }));

  // Estrutura igual à da home: resultado/valores FORA do <form>, dentro do card.
  const escopo = elemento({
    querySelector(sel) {
      if (sel === '[data-resultado-home]') return resultado;
      if (sel === '[data-resumo-home]') return resumo;
      const m = sel.match(/\[data-(valor|barra|pilha)="(\w+)"\]/);
      if (m) return { valor: valores, barra: barras, pilha: pilhas }[m[1]][m[2]];
      return null;
    },
  });
  const formulario = elemento({
    closest: () => escopo,
    querySelector(sel) {
      return { '[data-renda]': campo, '[data-renda-faixa]': faixa, '[data-erro-home]': erro }[sel] || null;
    },
    querySelectorAll(sel) { return sel === '[data-renda-exemplo]' ? exemplos : []; },
  });

  globalThis.document = {
    querySelectorAll(sel) {
      if (sel === '[data-calculadora-home]') return [formulario];
      return [];
    },
  };
  try {
    await import('../site/calculadoras.js?teste-mobile=1');
  } finally {
    delete globalThis.document;
  }

  // Estado inicial (renda 4.000) já calculado pelo wiring.
  assert.equal(valores.necessidades.textContent, 'R$ 2.000,00');

  // Arrastar a barra (input, como no Android) atualiza tudo na hora.
  faixa.value = '7000';
  faixa.disparar('input');
  assert.equal(campo.value, '7.000');
  assert.equal(valores.necessidades.textContent, 'R$ 3.500,00');
  assert.equal(valores.desejos.textContent, 'R$ 2.100,00');
  assert.equal(valores.objetivos.textContent, 'R$ 1.400,00');
  assert.equal(barras.necessidades.style.props['--largura'], '50%');
  assert.equal(pilhas.objetivos.style.props['--largura'], '20%');
  assert.equal(exemplos[2].atributos['aria-pressed'], 'true');

  // Soltar a barra / teclado (change) também atualiza.
  faixa.value = '2500';
  faixa.disparar('change');
  assert.equal(campo.value, '2.500');
  assert.equal(valores.necessidades.textContent, 'R$ 1.250,00');

  // Digitar no campo atualiza valores e sincroniza o slider.
  campo.value = '6.000';
  campo.disparar('input');
  assert.equal(valores.desejos.textContent, 'R$ 1.800,00');
  assert.equal(faixa.value, '6000');

  // Exemplo rápido continua funcionando.
  exemplos[0].disparar('click');
  assert.equal(campo.value, '2.500');
  assert.equal(valores.objetivos.textContent, 'R$ 500,00');
});

test('home não gera scroll horizontal no celular (320–430px)', () => {
  // Trava de segurança + correção nas fontes do overflow.
  assert.match(home, /html, body \{ max-width: 100%; overflow-x: clip; \}/);
  assert.match(home, /img, svg, picture \{ max-width: 100%; \}/);
  // Filhos de grid podem encolher abaixo do conteúdo.
  assert.match(home, /\.calc-grade > \*[^}]*min-width: 0/);
  assert.match(home, /@media \(max-width: 640px\)/);
  assert.match(home, /\.abertura \.largura \{ grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(home, /\.grade, \.passos, \.planos, \.confianca, \.guias \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  // H1 e cards flutuantes cabem em 320px.
  assert.match(home, /h1 \{ font-size: clamp\(34px, 10\.5vw, 44px\); \}/);
  assert.match(home, /h1 \.destaque \{ white-space: normal; \}/);
  assert.match(home, /\.flutuante \{ max-width: calc\(100% - 4px\); \}/);
  assert.match(home, /\.flutuante\.meta \{ min-width: 0; \}/);
  // Vitrine/categorias/resultados com colunas que encolhem.
  assert.match(home, /grid-template-columns: 74px minmax\(0, 1fr\) 54px/);
  assert.match(home, /\.calc-linha \.topo-linha \{ flex-wrap: wrap;/);
  // Slider fácil de arrastar no toque sem travar a rolagem vertical.
  assert.match(home, /\.calc-faixa input\[type="range"\] \{ touch-action: pan-y; \}/);
  // JS versionado: celular não fica com o calculadoras.js velho em cache.
  assert.match(home, /src="\/calculadoras\.js\?v=20261230-mobile"/);
  assert.match(ler('site/modelo-paginas.mjs'), /calculadoras\.js\?v=20261230-mobile/);
  // Causa raiz registrada no código: resultado fora do form.
  assert.match(js, /formulario\.closest\('\.calc-card'\)/);
  assert.match(js, /faixa\.addEventListener\('change'/);
});
