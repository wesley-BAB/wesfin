// Monta o HTML dos guias (lista em /guias/ e cada guia em /guias/<slug>/), com
// metadados, Open Graph e dados estruturados (Article, BreadcrumbList, ItemList).
export const SITE = 'https://wesfin.com.br';

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const json = (dados) => JSON.stringify(dados, null, 2).replace(/</g, '\\u003c');
const dataBr = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const ORGANIZACAO = { '@type': 'Organization', name: 'WESFIN', url: `${SITE}/`, logo: `${SITE}/apple-touch-icon.png` };

export function paginaPublica({ titulo, descricao, url, tipoOg = 'article', dadosEstruturados, conteudo, publicado, atualizado, scripts = '' }) {
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(titulo)}</title>
  <meta name="description" content="${esc(descricao)}">
  <meta name="keywords" content="app financeiro, app de finanças, controle financeiro, controle de gastos, finanças pessoais, WESFIN">
  <meta name="author" content="WESFIN">
  <meta name="application-name" content="WESFIN">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="WESFIN">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="default">
  <link rel="canonical" href="${url}">
  <link rel="alternate" hreflang="pt-BR" href="${url}">
  <link rel="alternate" hreflang="x-default" href="${url}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta name="theme-color" content="#2e9d4f">
  <link rel="icon" type="image/png" sizes="96x96" href="/favicon.png">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="stylesheet" href="/guias.css">
  <meta property="og:type" content="${tipoOg}">
  <meta property="og:locale" content="pt_BR">
  <meta property="og:site_name" content="WESFIN">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(titulo)}">
  <meta property="og:description" content="${esc(descricao)}">
  <meta property="og:image" content="${SITE}/og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:alt" content="WESFIN: controle financeiro com a assistente WESIA">
  ${publicado ? `<meta property="article:published_time" content="${publicado}">
  <meta property="article:modified_time" content="${atualizado}">
  <meta property="article:section" content="Finanças pessoais">
  <meta property="article:author" content="WESFIN">` : ''}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(titulo)}">
  <meta name="twitter:description" content="${esc(descricao)}">
  <meta name="twitter:image" content="${SITE}/og.png">
  <meta name="twitter:image:alt" content="WESFIN: controle financeiro com a assistente WESIA">
  <script type="application/ld+json">
${json({ '@context': 'https://schema.org', '@graph': dadosEstruturados })}
  </script>
</head>
<body>
  <a class="pular" href="#conteudo">Pular para o conteúdo</a>
  <header class="topo">
    <div class="largura">
      <a class="logo" href="/" aria-label="WESFIN, página inicial">
        <picture><source media="(prefers-color-scheme: dark)" srcset="/marca-fundo-escuro.svg"><img src="/marca-fundo-claro.svg" width="40" height="28" alt="" decoding="async" fetchpriority="high"></picture>
        <span>WES<b>FIN</b></span>
      </a>
      <nav aria-label="Seções">
        <a class="so-largo" href="/#recursos">Recursos</a>
        <a class="so-largo" href="/#precos">Preços</a>
        <a class="so-largo" href="/guias/">Guias</a>
        <a class="so-largo" href="/calculadoras/">Calculadoras</a>
        <a class="botao primario" href="/login">Entrar</a>
      </nav>
    </div>
  </header>
  <main id="conteudo">
${conteudo}
  </main>
  <footer>
    <div class="largura">
      <span>© WESFIN · Controle financeiro pessoal</span>
      <span><a href="/">Início</a> · <a href="/guias/">Guias</a> · <a href="/calculadoras/">Calculadoras</a> · <a href="/#precos">Preços</a> · <a href="/login">Entrar</a></span>
    </div>
  </footer>
  <script src="/visitantes.js" defer></script>
${scripts}
</body>
</html>
`;
}

const chamada = `
      <aside class="chamada">
        <h2>Organize seu dinheiro conversando</h2>
        <p>No WESFIN você registra gastos por texto ou voz com a WESIA, acompanha cartões, faturas, contas do mês e metas. Grátis para começar.</p>
        <a class="botao branco" href="/login">Começar grátis</a>
      </aside>`;

export function paginaGuia(guia, todos) {
  const url = `${SITE}/guias/${guia.slug}/`;
  const outros = todos.filter((g) => g.slug !== guia.slug).slice(0, 3);
  return paginaPublica({
    titulo: `${guia.titulo} | WESFIN`,
    descricao: guia.resumo,
    url,
    publicado: guia.publicado,
    atualizado: guia.atualizado,
    dadosEstruturados: [
      {
        '@type': 'Article',
        headline: guia.titulo,
        description: guia.resumo,
        inLanguage: 'pt-BR',
        datePublished: guia.publicado,
        dateModified: guia.atualizado,
        image: `${SITE}/og.png`,
        mainEntityOfPage: url,
        author: ORGANIZACAO,
        publisher: ORGANIZACAO,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Guias', item: `${SITE}/guias/` },
          { '@type': 'ListItem', position: 3, name: guia.titulo, item: url },
        ],
      },
    ],
    conteudo: `
    <article class="largura texto">
      <nav class="trilha" aria-label="Você está em"><a href="/">Início</a> › <a href="/guias/">Guias</a></nav>
      <h1>${esc(guia.titulo)}</h1>
      <p class="resumo">${esc(guia.resumo)}</p>
      <p class="meta">Atualizado em <time datetime="${guia.atualizado}">${dataBr(guia.atualizado)}</time> · ${guia.leitura} min de leitura</p>
${guia.corpo}
${chamada}
      <section class="relacionados" aria-labelledby="ferramentas-relacionadas">
        <h2 id="ferramentas-relacionadas">Ferramentas e próximos passos</h2>
        <div class="cartoes">
          <a class="cartao" href="/calculadoras/"><strong>Calculadoras financeiras gratuitas</strong><span>Regra 50-30-20, reserva de emergência, juros da fatura e meta mensal.</span></a>
          <a class="cartao" href="/app-para-controlar-gastos-pelo-celular/"><strong>App para controlar gastos pelo celular</strong><span>Registre por texto ou voz e acompanhe o mês sem planilha.</span></a>
          <a class="cartao" href="/controle-financeiro-por-voz/"><strong>Controle financeiro por voz</strong><span>Anote gastos falando frases simples para a WESIA.</span></a>
        </div>
      </section>
      <section class="relacionados" aria-labelledby="relacionados">
        <h2 id="relacionados">Continue lendo</h2>
        <div class="cartoes">
${outros.map((g) => `          <a class="cartao" href="/guias/${g.slug}/"><strong>${esc(g.titulo)}</strong><span>${esc(g.resumo)}</span></a>`).join('\n')}
        </div>
      </section>
    </article>`,
  });
}

export function paginaListaGuias(todos) {
  const url = `${SITE}/guias/`;
  return paginaPublica({
    titulo: 'Guias de finanças pessoais: gastos, cartão e metas | WESFIN',
    descricao: 'Guias práticos e gratuitos para controlar gastos, organizar a fatura do cartão, montar a reserva de emergência e cuidar do dinheiro a dois.',
    url,
    tipoOg: 'website',
    dadosEstruturados: [
      {
        '@type': 'CollectionPage',
        name: 'Guias de finanças pessoais',
        url,
        inLanguage: 'pt-BR',
        publisher: ORGANIZACAO,
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: todos.map((g, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/guias/${g.slug}/`, name: g.titulo })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Guias', item: url },
        ],
      },
    ],
    conteudo: `
    <div class="largura">
      <nav class="trilha" aria-label="Você está em"><a href="/">Início</a> › Guias</nav>
      <h1>Guias de finanças pessoais</h1>
      <p class="resumo">Conteúdo prático para organizar o dinheiro no dia a dia: gastos do mês, cartão de crédito, reserva de emergência, metas e finanças a dois.</p>
      <div class="cartoes lista">
${todos.map((g) => `        <a class="cartao" href="/guias/${g.slug}/"><strong>${esc(g.titulo)}</strong><span>${esc(g.resumo)}</span><em>${g.leitura} min de leitura</em></a>`).join('\n')}
      </div>
      <section class="relacionados" aria-labelledby="ferramentas-guias">
        <h2 id="ferramentas-guias">Calculadoras e páginas práticas</h2>
        <div class="cartoes lista">
          <a class="cartao" href="/calculadoras/"><strong>Calculadoras financeiras gratuitas</strong><span>Faça as contas no navegador, sem enviar seus valores.</span></a>
          <a class="cartao" href="/app-financeiro-para-casal/"><strong>App financeiro para casal</strong><span>Contas da casa, faturas e metas visíveis para os dois.</span></a>
          <a class="cartao" href="/alternativa-a-planilha-de-gastos/"><strong>Alternativa à planilha de gastos</strong><span>Controle diário sem fórmulas e sem reconstruir o passado.</span></a>
          <a class="cartao" href="/controlar-fatura-do-cartao-pelo-app/"><strong>Controlar a fatura do cartão pelo app</strong><span>Parcelas futuras e limite usado antes do vencimento.</span></a>
        </div>
      </section>
${chamada}
    </div>`,
  });
}
