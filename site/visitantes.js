// Contagem própria de visitantes das páginas públicas. Sem cookie, sem IP no
// navegador e sem serviço externo: manda caminho, referrer e UTM para a API.
(function () {
  try {
    if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
    var caminho = location.pathname;
    if (!(caminho === '/' || caminho === '/guias/' || /^\/guias\/[a-z0-9-]+\/$/.test(caminho))) return;
    var chave = 'wesfin-visita:' + caminho;
    var agora = Date.now();
    try {
      var ultima = Number(sessionStorage.getItem(chave) || 0);
      if (agora - ultima < 30000) return;
      sessionStorage.setItem(chave, String(agora));
    } catch (e) { /* sem sessionStorage, conta mesmo assim */ }
    var params = new URLSearchParams(location.search);
    var dados = JSON.stringify({
      caminho: caminho,
      referrer: document.referrer || '',
      utm_source: params.get('utm_source') || '',
      utm_medium: params.get('utm_medium') || '',
      utm_campaign: params.get('utm_campaign') || '',
    });
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/visitantes', new Blob([dados], { type: 'application/json' }));
    } else {
      fetch('/api/visitantes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: dados,
        keepalive: true,
        credentials: 'same-origin',
      }).catch(function () {});
    }
  } catch (e) { /* analytics nunca quebra a página */ }
})();
