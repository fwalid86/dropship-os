// Bridge script running on Dropship OS tabs to relay extension scrapes and extension presence.
(function () {
  function isDropshipOsPage() {
    const title = (document.title || '').toLowerCase();
    return title.includes('dropship') || Boolean(document.getElementById('root'));
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'DSO_BRIDGE_PUSH') return false;
    if (!isDropshipOsPage()) {
      sendResponse({ ok: false });
      return false;
    }
    window.postMessage(
      {
        source: 'DROPSHIP_OS_EXTENSION',
        type: 'SCRAPE_ITEMS',
        items: Array.isArray(message.items) ? message.items : [],
      },
      window.location.origin
    );
    sendResponse({ ok: true });
    return true;
  });

  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.source !== 'DROPSHIP_OS_WEB') return;

    if (data.type === 'PING_EXTENSION') {
      window.postMessage(
        {
          source: 'DROPSHIP_OS_EXTENSION',
          type: 'PONG_EXTENSION',
          version: '1.0.0',
        },
        window.location.origin
      );
    }
  });
})();
