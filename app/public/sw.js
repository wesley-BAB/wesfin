// Service worker do WESFIN (web/PWA). Só faz uma coisa: receber o que for compartilhado
// para o WESFIN pelo menu "Compartilhar" do celular (Web Share Target, ver
// site.webmanifest). Guarda o arquivo ou o texto num cache temporário e abre a tela
// de importação, que lê, apaga o cache e mostra a revisão. Nada fica guardado.
// Não guarda páginas nem respostas da API em cache.
const CACHE = 'wesfin-compartilhado';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (evento) => evento.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== '/receber') return;
  evento.respondWith((async () => {
    const dados = await evento.request.formData();
    const cache = await caches.open(CACHE);
    await Promise.all([cache.delete('/compartilhado/arquivo'), cache.delete('/compartilhado/texto')]);
    const arquivo = dados.getAll('arquivo').find((a) => a && a.size);
    const texto = ['title', 'text', 'url'].map((k) => dados.get(k)).filter(Boolean).join('\n');
    if (arquivo) {
      await cache.put('/compartilhado/arquivo', new Response(arquivo, {
        headers: { 'content-type': arquivo.type || 'application/octet-stream', 'x-nome': encodeURIComponent(arquivo.name || 'arquivo') },
      }));
    } else if (texto) {
      await cache.put('/compartilhado/texto', new Response(texto, { headers: { 'content-type': 'text/plain; charset=utf-8' } }));
    }
    return Response.redirect('/importar?compartilhado=1', 303);
  })());
});
