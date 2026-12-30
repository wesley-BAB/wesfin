// HTML das páginas de intenção e calculadoras públicas.
import { SITE, paginaPublica } from './modelo-guia.mjs';
import { CALCULADORAS, PAGINAS_INTENCAO, PUBLICADO_SEO2 } from './paginas-seo.mjs';

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ORGANIZACAO = { '@type': 'Organization', name: 'WESFIN', url: `${SITE}/`, logo: `${SITE}/apple-touch-icon.png` };

const chamada = `
      <aside class="chamada">
        <h2>Organize seu dinheiro conversando</h2>
        <p>No WESFIN você registra gastos por texto ou voz com a WESIA, acompanha cartões, faturas, contas do mês e metas. Grátis para começar.</p>
        <a class="botao branco" href="/login">Começar grátis</a>
      </aside>`;

function faqHtml(faq) {
  return `
      <section class="faq" aria-labelledby="perguntas-frequentes">
        <h2 id="perguntas-frequentes">Perguntas frequentes</h2>
        ${faq.map(([pergunta, resposta]) => `<details><summary>${esc(pergunta)}</summary><p>${esc(resposta)}</p></details>`).join('\n        ')}
      </section>`;
}

function faqSchema(faq) {
  return {
    '@type': 'FAQPage',
    mainEntity: faq.map(([pergunta, resposta]) => ({
      '@type': 'Question',
      name: pergunta,
      acceptedAnswer: { '@type': 'Answer', text: resposta },
    })),
  };
}

function relacionadosHtml(relacionados) {
  return `
      <section class="relacionados" aria-labelledby="continue-explorando">
        <h2 id="continue-explorando">Continue explorando</h2>
        <div class="cartoes">
          ${relacionados.map(([url, titulo]) => `<a class="cartao" href="${url}"><strong>${esc(titulo)}</strong></a>`).join('\n          ')}
        </div>
      </section>`;
}

function breadcrumb(itens) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: itens.map(([nome, item], i) => ({ '@type': 'ListItem', position: i + 1, name: nome, item })),
  };
}

export function paginaIntencao(pagina) {
  const url = `${SITE}/${pagina.slug}/`;
  return paginaPublica({
    titulo: `${pagina.titulo} | WESFIN`,
    descricao: pagina.descricao,
    url,
    tipoOg: 'website',
    publicado: PUBLICADO_SEO2,
    atualizado: PUBLICADO_SEO2,
    dadosEstruturados: [
      {
        '@type': 'WebPage',
        name: pagina.titulo,
        description: pagina.descricao,
        url,
        inLanguage: 'pt-BR',
        datePublished: PUBLICADO_SEO2,
        dateModified: PUBLICADO_SEO2,
        isPartOf: { '@type': 'WebSite', name: 'WESFIN', url: `${SITE}/` },
        about: {
          '@type': 'SoftwareApplication',
          name: 'WESFIN',
          applicationCategory: 'FinanceApplication',
          operatingSystem: 'Web, Android, iOS',
          url: `${SITE}/`,
          publisher: ORGANIZACAO,
        },
      },
      faqSchema(pagina.faq),
      breadcrumb([['Início', `${SITE}/`], [pagina.titulo, url]]),
    ],
    conteudo: `
    <article class="largura texto">
      <nav class="trilha" aria-label="Você está em"><a href="/">Início</a> › ${esc(pagina.titulo)}</nav>
      <h1>${esc(pagina.titulo)}</h1>
      <p class="resumo">${esc(pagina.resumo)}</p>
      <section class="exemplos" aria-labelledby="exemplos-wesia">
        <h2 id="exemplos-wesia">Exemplos do que você pode dizer à WESIA</h2>
        <ul>${pagina.exemplos.map((exemplo) => `<li><code>${esc(exemplo)}</code></li>`).join('')}</ul>
      </section>
      ${pagina.secoes.map(([titulo, paragrafos]) => `<section><h2>${esc(titulo)}</h2>${paragrafos.map((p) => `<p>${esc(p)}</p>`).join('')}</section>`).join('\n      ')}
${chamada}
${faqHtml(pagina.faq)}
${relacionadosHtml(pagina.relacionados)}
    </article>`,
  });
}

export function paginaCalculadora(calculadora) {
  const url = `${SITE}/calculadoras/${calculadora.slug}/`;
  const campos = calculadora.campos.map(([nome, rotulo, exemplo, obrigatorio]) => `
          <label>${esc(rotulo)}
            <input name="${nome}" type="number" inputmode="decimal" min="0" step="any" value="${exemplo}" ${obrigatorio ? 'required' : ''}>
          </label>`).join('');
  return paginaPublica({
    titulo: `${calculadora.titulo} | WESFIN`,
    descricao: calculadora.descricao,
    url,
    tipoOg: 'website',
    publicado: PUBLICADO_SEO2,
    atualizado: PUBLICADO_SEO2,
    scripts: '  <script type="module" src="/calculadoras.js"></script>',
    dadosEstruturados: [
      {
        '@type': 'WebApplication',
        name: calculadora.titulo,
        description: calculadora.descricao,
        url,
        inLanguage: 'pt-BR',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Web',
        browserRequirements: 'Requer JavaScript para calcular no navegador',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL' },
        publisher: ORGANIZACAO,
      },
      faqSchema(calculadora.faq),
      breadcrumb([['Início', `${SITE}/`], ['Calculadoras', `${SITE}/calculadoras/`], [calculadora.titulo, url]]),
    ],
    conteudo: `
    <article class="largura texto">
      <nav class="trilha" aria-label="Você está em"><a href="/">Início</a> › <a href="/calculadoras/">Calculadoras</a> › ${esc(calculadora.titulo)}</nav>
      <h1>${esc(calculadora.titulo)}</h1>
      <p class="resumo">${esc(calculadora.resumo)}</p>
      <form class="calculadora" data-calculadora="${calculadora.slug}">
        <div class="campos">${campos}
        </div>
        <p class="privacidade">Os valores são calculados só no seu navegador e não são enviados ao WESFIN.</p>
        <button class="botao primario" type="submit">Calcular</button>
        <p class="erro" data-erro role="alert"></p>
        <section class="resultado" aria-labelledby="resultado-calculo">
          <h2 id="resultado-calculo">Resultado</h2>
          <dl data-resultado aria-live="polite"></dl>
        </section>
      </form>
      <section>
        <h2>Como a conta é feita</h2>
        <p class="formula">${esc(calculadora.formula)}</p>
        ${calculadora.explicacao.map((p) => `<p>${esc(p)}</p>`).join('\n        ')}
        <p><strong>Importante:</strong> resultado educacional e aproximado, não é aconselhamento financeiro personalizado nem substitui as condições do seu banco ou contrato.</p>
      </section>
${chamada}
${faqHtml(calculadora.faq)}
${relacionadosHtml(calculadora.relacionados)}
    </article>`,
  });
}

export function paginaListaCalculadoras() {
  const url = `${SITE}/calculadoras/`;
  return paginaPublica({
    titulo: 'Calculadoras financeiras gratuitas | WESFIN',
    descricao: 'Calculadoras gratuitas da regra 50-30-20, reserva de emergência, juros da fatura e meta mensal. Calcule no navegador, sem enviar seus valores.',
    url,
    tipoOg: 'website',
    dadosEstruturados: [
      {
        '@type': 'CollectionPage',
        name: 'Calculadoras financeiras gratuitas',
        url,
        inLanguage: 'pt-BR',
        publisher: ORGANIZACAO,
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: CALCULADORAS.map((c, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/calculadoras/${c.slug}/`, name: c.titulo })),
        },
      },
      breadcrumb([['Início', `${SITE}/`], ['Calculadoras', url]]),
    ],
    conteudo: `
    <div class="largura">
      <nav class="trilha" aria-label="Você está em"><a href="/">Início</a> › Calculadoras</nav>
      <h1>Calculadoras financeiras gratuitas</h1>
      <p class="resumo">Faça contas práticas de orçamento, reserva, fatura e metas. Os valores ficam no seu navegador; nada é enviado ao servidor.</p>
      <div class="cartoes lista">
        ${CALCULADORAS.map((c) => `<a class="cartao" href="/calculadoras/${c.slug}/"><strong>${esc(c.titulo)}</strong><span>${esc(c.resumo)}</span><em>Calcular grátis →</em></a>`).join('\n        ')}
      </div>
      <section class="relacionados" aria-labelledby="paginas-praticas">
        <h2 id="paginas-praticas">Páginas práticas do WESFIN</h2>
        <div class="cartoes lista">
          ${PAGINAS_INTENCAO.map((p) => `<a class="cartao" href="/${p.slug}/"><strong>${esc(p.titulo)}</strong><span>${esc(p.resumo)}</span></a>`).join('\n          ')}
        </div>
      </section>
${chamada}
    </div>`,
  });
}
