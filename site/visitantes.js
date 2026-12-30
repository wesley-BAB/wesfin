// Contagem própria de visitantes das páginas públicas. Sem cookie, sem IP no
// navegador e sem serviço externo: manda caminho, referrer, UTM e o tempo
// ativo/visível na página para a API.
(function () {
  try {
    if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
    var caminho = location.pathname;
    if (!(caminho === '/' || caminho === '/guias/' || caminho === '/calculadoras/' || /^\/(guias|calculadoras)\/[a-z0-9-]+\/$/.test(caminho) || /^\/(app-para-controlar-gastos-pelo-celular|app-financeiro-para-casal|controle-financeiro-por-voz|alternativa-a-planilha-de-gastos|controlar-fatura-do-cartao-pelo-app)\/$/.test(caminho))) return;
    var chave = 'wesfin-visita:' + caminho;
    var agora = Date.now();
    try {
      var ultima = Number(sessionStorage.getItem(chave) || 0);
      if (agora - ultima < 30000) return;
      sessionStorage.setItem(chave, String(agora));
    } catch (e) { /* sem sessionStorage, conta mesmo assim */ }

    var visitaId = '';
    try {
      visitaId = crypto.randomUUID ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
            var r = Math.random() * 16 | 0;
            return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
          });
    } catch (e) { visitaId = ''; }

    function enviar(url, objeto) {
      var dados = JSON.stringify(objeto);
      try {
        if (navigator.sendBeacon) {
          navigator.sendBeacon(url, new Blob([dados], { type: 'application/json' }));
        } else {
          fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: dados,
            keepalive: true,
            credentials: 'same-origin',
          }).catch(function () {});
        }
      } catch (e) { /* analytics nunca quebra a página */ }
    }

    var params = new URLSearchParams(location.search);
    enviar('/api/visitantes', {
      caminho: caminho,
      visita_id: visitaId,
      referrer: document.referrer || '',
      utm_source: params.get('utm_source') || '',
      utm_medium: params.get('utm_medium') || '',
      utm_campaign: params.get('utm_campaign') || '',
    });
    if (!visitaId) return;

    // Tempo ativo: só acumula com a aba visível. Heartbeat leve a cada 15s
    // para não perder a duração se a página fechar sem disparar pagehide.
    var acumuladoMs = 0;
    var visivelDesde = document.visibilityState === 'visible' ? performance.now() : null;
    var ultimoEnvioSeg = -1;
    function segundosAtivos() {
      var total = acumuladoMs + (visivelDesde === null ? 0 : performance.now() - visivelDesde);
      return Math.min(3600, Math.floor(total / 1000));
    }
    function enviarTempo(forcar) {
      var seg = segundosAtivos();
      if (!forcar && seg === ultimoEnvioSeg) return;
      if (seg <= 0 && !forcar) return;
      ultimoEnvioSeg = seg;
      enviar('/api/visitantes/tempo', { visita_id: visitaId, duracao_segundos: seg });
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        visivelDesde = performance.now();
      } else {
        if (visivelDesde !== null) acumuladoMs += performance.now() - visivelDesde;
        visivelDesde = null;
        enviarTempo(true);
      }
    });
    window.addEventListener('pagehide', function () { enviarTempo(true); });
    setInterval(function () {
      if (document.visibilityState === 'visible') enviarTempo(false);
    }, 15000);
  } catch (e) { /* analytics nunca quebra a página */ }
})();
