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

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fallback MAIN world reader if window.__dsoGetCapturedState wasn't installed yet.
 */
function fallbackMainWorldExtract() {
  if (typeof window.__dsoGetCapturedState === 'function') {
    try {
      return window.__dsoGetCapturedState();
    } catch {
      // fall through
    }
  }
  const safeClone = (val, maxBytes = 450000) => {
    try {
      const json = JSON.stringify(val);
      if (!json || json.length > maxBytes) return null;
      return JSON.parse(json);
    } catch {
      return null;
    }
  };
  return {
    host: (window.location.hostname || '').toLowerCase(),
    href: window.location.href,
    nextData: window.__NEXT_DATA__ ? safeClone(window.__NEXT_DATA__, 450000) : null,
    apolloCache: window.__cache || window.__APOLLO_STATE__ ? safeClone(window.__cache || window.__APOLLO_STATE__, 450000) : null,
    modernRouterData: window.__MODERN_ROUTER_DATA__ ? safeClone(window.__MODERN_ROUTER_DATA__, 450000) : null,
    renderData: window.RENDER_DATA ? safeClone(window.RENDER_DATA, 450000) : null,
    lazadaModuleData: window.__moduleData__ || window.runParams ? safeClone(window.__moduleData__ || window.runParams, 450000) : null,
    initialState: window.__INITIAL_STATE__ || window.__PRELOADED_STATE__ ? safeClone(window.__INITIAL_STATE__ || window.__PRELOADED_STATE__, 450000) : null,
    reactProductState: null,
    networkCaptured: null,
  };
}

async function readMainWorldStateForTab(tabId) {
  if (!tabId) return null;
  try {
    const executions = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: fallbackMainWorldExtract,
    });
    return executions && executions[0] ? executions[0].result || null : null;
  } catch {
    return null;
  }
}

// Mutex so hidden background tabs execute cleanly one at a time
let backgroundTabQueue = Promise.resolve();

function waitForTabComplete(tabId, timeoutMs = 11000) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve(false);
      }
    }, timeoutMs);

    function onUpdated(updatedTabId, changeInfo) {
      if (updatedTabId === tabId && changeInfo.status === 'complete' && !settled) {
        settled = true;
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve(true);
      }
    }

    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs
      .get(tabId)
      .then((t) => {
        if (t && t.status === 'complete' && !settled) {
          settled = true;
          clearTimeout(timer);
          chrome.tabs.onUpdated.removeListener(onUpdated);
          resolve(true);
        }
      })
      .catch(() => {});
  });
}

async function sendScanToTabWithRetry(tabId) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const resp = await chrome.tabs.sendMessage(tabId, {
        type: 'DSO_SCAN_PAGE',
        deepWarmup: true,
      });
      if (resp && resp.ok && Array.isArray(resp.items) && resp.items[0]) {
        return resp.items[0];
      }
    } catch {
      if (attempt === 1) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId },
            files: ['content-marketplace.js'],
          });
        } catch {
          // ignore
        }
      }
    }
    await sleepMs(650);
  }
  return null;
}

function enrichViaBackgroundTabSerialized(productUrl) {
  const run = async () => {
    if (!productUrl || !/^https?:\/\//i.test(productUrl)) return null;
    let tab = null;
    try {
      tab = await chrome.tabs.create({
        url: productUrl,
        active: false,
      });
      if (!tab || !tab.id) return null;

      await waitForTabComplete(tab.id, 11000);
      // Allow SPA hydration & intercepted network responses to settle
      await sleepMs(1300);

      const scannedItem = await sendScanToTabWithRetry(tab.id);
      return scannedItem;
    } catch {
      return null;
    } finally {
      if (tab && tab.id) {
        chrome.tabs.remove(tab.id).catch(() => {});
      }
    }
  };

  const task = backgroundTabQueue.then(run, run);
  backgroundTabQueue = task.catch(() => {});
  return task;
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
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

  if (message.type === 'DSO_READ_MAIN_WORLD_STATE') {
    const targetTabId = message.tabId || (sender && sender.tab && sender.tab.id);
    readMainWorldStateForTab(targetTabId).then((state) => sendResponse({ ok: true, state }));
    return true;
  }

  if (message.type === 'DSO_ENRICH_VIA_BACKGROUND_TAB') {
    enrichViaBackgroundTabSerialized(message.productUrl).then((item) =>
      sendResponse({ ok: Boolean(item), item })
    );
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
