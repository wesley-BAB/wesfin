// Web/PWA: o que chegou pelo "Compartilhar" do celular (o service worker, app/public/sw.js,
// guardou num cache temporário). Lê uma vez e apaga.
import { lerArquivo } from './arquivos';

const CACHE = 'wesfin-compartilhado';

export async function pegarCompartilhado() {
  if (typeof caches === 'undefined') return null;
  const cache = await caches.open(CACHE);
  try {
    const arquivo = await cache.match('/compartilhado/arquivo');
    if (arquivo) {
      const blob = await arquivo.blob();
      const nome = decodeURIComponent(arquivo.headers.get('x-nome') ?? 'arquivo');
      return { arquivo: await lerArquivo(new File([blob], nome, { type: blob.type }), nome) };
    }
    const texto = await cache.match('/compartilhado/texto');
    return texto ? { texto: await texto.text() } : null;
  } finally {
    await Promise.all([cache.delete('/compartilhado/arquivo'), cache.delete('/compartilhado/texto')]);
  }
}

// Registra o service worker (só na web, uma vez, ao abrir o app).
export function registrarServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || typeof window === 'undefined') return;
  if (!['https:'].includes(window.location.protocol) && window.location.hostname !== 'localhost') return;
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
}
