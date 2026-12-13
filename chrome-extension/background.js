const STORAGE_CONFIG_KEY = 'dso_ext_config_v1';
const STORAGE_QUEUE_KEY = 'dso_ext_local_queue_v1';

const DEFAULT_CONFIG = {
  serverUrl: 'http://localhost:3000',
  pairingToken: '',
  businessId: 'biz-1',
  deliveryMode: 'auto', // 'auto' | 'tab_only'
};

async function getConfig() {
  const res = await chrome.storage.local.get(STORAGE_CONFIG_KEY);
  return { ...DEFAULT_CONFIG, ...(res[STORAGE_CONFIG_KEY] || {}) };
}

async function saveConfig(patch) {
  const current = await getConfig();
  const next = { ...current, ...patch };
  if (typeof next.serverUrl === 'string') {
    next.serverUrl = next.serverUrl.trim().replace(/\/+$/, '');
  }
  await chrome.storage.local.set({ [STORAGE_CONFIG_KEY]: next });
  return next;
}

async function appendLocalQueue(items) {
  const res = await chrome.storage.local.get(STORAGE_QUEUE_KEY);
  const existing = Array.isArray(res[STORAGE_QUEUE_KEY]) ? res[STORAGE_QUEUE_KEY] : [];
  const byUrl = new Map();

  for (const item of existing) {
    const key = `${item.channel || ''}::${String(item.productUrl || '').split('?')[0]}`;
    byUrl.set(key, item);
  }
  for (const item of items) {
    const key = `${item.channel || ''}::${String(item.productUrl || '').split('?')[0]}`;
    const prev = byUrl.get(key);
    byUrl.set(key, prev ? { ...prev, ...item } : item);
  }

  const merged = Array.from(byUrl.values()).slice(0, 120);
  await chrome.storage.local.set({ [STORAGE_QUEUE_KEY]: merged });
  return merged;
}

async function pushToDropshipTabBridge(items, config) {
  const tabs = await chrome.tabs.query({});
  const candidateTabs = tabs.filter((t) => {
    if (!t.id || !t.url) return false;
    try {
      const u = new URL(t.url);
      if (config.serverUrl) {
        try {
          if (new URL(config.serverUrl).origin === u.origin) return true;
        } catch {
          // ignore
        }
      }
      return (
        u.hostname === 'localhost' ||
        u.hostname === '127.0.0.1' ||
        u.hostname.endsWith('.run.app')
      );
    } catch {
      return false;
    }
  });

  let deliveredTabs = 0;
  for (const tab of candidateTabs) {
    try {
      const resp = await chrome.tabs.sendMessage(tab.id, {
        type: 'DSO_BRIDGE_PUSH',
        items,
      });
      if (resp && resp.ok) {
        deliveredTabs += 1;
      }
    } catch {
      // Tab might not have content script loaded yet; try scripting executeScript if allowed
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (payloadItems) => {
            if (document.title && document.title.toLowerCase().includes('dropship')) {
              window.postMessage(
                {
                  source: 'DROPSHIP_OS_EXTENSION',
                  type: 'SCRAPE_ITEMS',
                  items: payloadItems,
                },
                window.location.origin
              );
            }
          },
          args: [items],
        });
        deliveredTabs += 1;
      } catch {
        // Ignore inaccessible tab
      }
    }
  }
  return deliveredTabs;
}

async function sendScrapeBatch(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, message: 'Tidak ada item untuk dikirim.' };
  }

  const config = await getConfig();
  await appendLocalQueue(items);

  let apiResult = null;
  let apiError = null;

  if (config.deliveryMode !== 'tab_only' && config.serverUrl && config.pairingToken) {
    try {
      const resp = await fetch(`${config.serverUrl}/api/research/extension-ingest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.pairingToken}`,
        },
        body: JSON.stringify({
          businessId: config.businessId || 'biz-1',
          items,
        }),
      });
      const text = await resp.text();
      let data = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        apiError = `Server mengembalikan respons non-JSON (HTTP ${resp.status}).`;
      }
      if (resp.ok && data.ok) {
        apiResult = data;
      } else if (!apiError) {
        apiError = data.message || `Server menolak kiriman (HTTP ${resp.status}).`;
      }
    } catch (err) {
      apiError = err instanceof Error ? err.message : 'Gagal menghubungi server Dropship OS.';
    }
  }

  // Always attempt Tab Bridge delivery as well so open app tab updates instantaneously
  const bridgeTabs = await pushToDropshipTabBridge(items, config);

  if (apiResult) {
    return {
      ok: true,
      transport: 'API',
      createdCount: apiResult.createdCount || 0,
      updatedCount: apiResult.updatedCount || 0,
      bridgeTabs,
      message: `Terkirim ke server Dropship OS (${apiResult.createdCount || 0} baru, ${apiResult.updatedCount || 0} diperbarui).`,
    };
  }

  if (bridgeTabs > 0) {
    return {
      ok: true,
      transport: 'TAB_BRIDGE',
      createdCount: items.length,
      updatedCount: 0,
      bridgeTabs,
      message: `Terkirim langsung ke tab Dropship OS (${items.length} produk via Tab Bridge).`,
    };
  }

  return {
    ok: false,
    transport: 'LOCAL_ONLY',
    error: apiError || 'Belum terhubung ke server maupun tab Dropship OS yang terbuka.',
    message:
      apiError ||
      'Simpan lokal berhasil, namun server belum dikonfigurasi dan tab Dropship OS belum terbuka. Buka Dropship OS atau salin JSON.',
  };
}

async function verifyServerConnection(serverUrl, pairingToken) {
  const cleanUrl = String(serverUrl || '').trim().replace(/\/+$/, '');
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
    return { ok: false, message: 'URL server harus diawali http:// atau https://' };
  }
  if (!pairingToken || String(pairingToken).trim().length < 12) {
    return { ok: false, message: 'Token pairing belum diisi atau terlalu pendek.' };
  }

  try {
    const resp = await fetch(`${cleanUrl}/api/research/extension-pairing/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${String(pairingToken).trim()}`,
      },
      body: JSON.stringify({}),
    });
    const text = await resp.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      return {
        ok: false,
        message:
          'Server merespons halaman non-JSON (kemungkinan preview butuh sesi browser). Gunakan mode Tab Bridge dengan membuka tab Dropship OS.',
      };
    }
    if (!resp.ok || !data.ok) {
      return { ok: false, message: data.message || `Gagal verifikasi (HTTP ${resp.status}).` };
    }
    return {
      ok: true,
      message: `Terhubung ke ${data.app || 'Dropship OS'} (${data.queueCount || 0} item di antrean).`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal menghubungi server.',
    };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'DSO_GET_CONFIG') {
    getConfig().then((config) => sendResponse({ ok: true, config }));
    return true;
  }

  if (message.type === 'DSO_SAVE_CONFIG') {
    saveConfig(message.patch || {}).then((config) => sendResponse({ ok: true, config }));
    return true;
  }

  if (message.type === 'DSO_TEST_CONNECTION') {
    verifyServerConnection(message.serverUrl, message.pairingToken).then(sendResponse);
    return true;
  }

  if (message.type === 'DSO_SAVE_SCRAPES') {
    sendScrapeBatch(message.items || []).then(sendResponse);
    return true;
  }

  if (message.type === 'DSO_GET_LOCAL_QUEUE') {
    chrome.storage.local.get(STORAGE_QUEUE_KEY).then((res) => {
      sendResponse({
        ok: true,
        items: Array.isArray(res[STORAGE_QUEUE_KEY]) ? res[STORAGE_QUEUE_KEY] : [],
      });
    });
    return true;
  }

  if (message.type === 'DSO_CLEAR_LOCAL_QUEUE') {
    chrome.storage.local.set({ [STORAGE_QUEUE_KEY]: [] }).then(() => sendResponse({ ok: true }));
    return true;
  }

  return false;
});
