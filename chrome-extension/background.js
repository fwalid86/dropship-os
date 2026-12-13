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

/**
 * Executed in the marketplace page's MAIN world (read-only) to extract
 * hydration JSON / Redux / Apollo / React Fiber state that content scripts
 * running in an ISOLATED world cannot read directly from `window`.
 */
function mainWorldExtractMarketplaceState() {
  const safeClone = (val, maxBytes = 350000) => {
    try {
      const json = JSON.stringify(val);
      if (!json || json.length > maxBytes) return null;
      return JSON.parse(json);
    } catch {
      return null;
    }
  };

  const host = (window.location.hostname || '').toLowerCase();
  const result = {
    host,
    nextData: null,
    apolloCache: null,
    modernRouterData: null,
    renderData: null,
    lazadaModuleData: null,
    initialState: null,
    reactProductState: null,
  };

  try {
    if (window.__NEXT_DATA__) {
      result.nextData = safeClone(window.__NEXT_DATA__, 450000);
    }
  } catch {
    // ignore
  }

  try {
    const cacheObj = window.__cache || window.__APOLLO_STATE__;
    if (cacheObj && typeof cacheObj === 'object') {
      const picked = {};
      let count = 0;
      for (const k of Object.keys(cacheObj)) {
        if (
          k.includes('pdp') ||
          k.includes('Product') ||
          k.includes('Shop') ||
          k.includes('Variant') ||
          k.includes('ROOT_QUERY')
        ) {
          picked[k] = cacheObj[k];
          count += 1;
          if (count >= 120) break;
        }
      }
      result.apolloCache = safeClone(picked, 450000);
    }
  } catch {
    // ignore
  }

  try {
    if (window.__MODERN_ROUTER_DATA__) {
      result.modernRouterData = safeClone(window.__MODERN_ROUTER_DATA__, 450000);
    }
    if (window.RENDER_DATA) {
      result.renderData = safeClone(window.RENDER_DATA, 450000);
    }
  } catch {
    // ignore
  }

  try {
    if (window.__moduleData__) {
      result.lazadaModuleData = safeClone(window.__moduleData__, 450000);
    } else if (window.runParams) {
      result.lazadaModuleData = safeClone(window.runParams, 450000);
    }
  } catch {
    // ignore
  }

  try {
    const init = window.__INITIAL_STATE__ || window.__PRELOADED_STATE__;
    if (init && typeof init === 'object') {
      result.initialState = safeClone(init, 450000);
    }
  } catch {
    // ignore
  }

  // Shopee / React SPA fiber state inspection for live item + shop + models
  if (host.includes('shopee.co.id')) {
    try {
      const roots = [
        document.querySelector('h1'),
        document.querySelector('[class*="product-briefing"]'),
        document.querySelector('#main'),
        document.querySelector('#app'),
      ].filter(Boolean);

      const seen = new Set();
      let foundItem = null;
      let foundShop = null;

      const scanObj = (obj, depth = 0) => {
        if (!obj || typeof obj !== 'object' || depth > 4 || seen.has(obj)) return;
        seen.add(obj);
        if (seen.size > 400) return;

        if (!foundItem && obj.itemid && (obj.models || obj.tier_variations || obj.name)) {
          foundItem = safeClone({
            itemid: obj.itemid,
            shopid: obj.shopid,
            name: obj.name,
            price: obj.price,
            price_min: obj.price_min,
            price_max: obj.price_max,
            price_before_discount: obj.price_before_discount,
            stock: obj.stock,
            historical_sold: obj.historical_sold,
            sold: obj.sold,
            brand: obj.brand,
            description: obj.description,
            images: obj.images,
            categories: obj.categories,
            attributes: obj.attributes,
            tier_variations: obj.tier_variations,
            models: obj.models,
            item_rating: obj.item_rating,
            shop_location: obj.shop_location,
            weight: obj.weight,
          }, 280000);
        }

        if (!foundShop && (obj.shopid || obj.shop_id) && (obj.name || obj.account)) {
          if (obj.account || obj.is_official_shop !== undefined || obj.follower_count !== undefined) {
            foundShop = safeClone({
              shopid: obj.shopid || obj.shop_id,
              name: obj.name,
              place: obj.place || obj.shop_location,
              username: obj.account && obj.account.username,
              is_official_shop: obj.is_official_shop,
              is_shopee_verified: obj.is_shopee_verified,
              is_preferred_plus_seller: obj.is_preferred_plus_seller,
              rating_star: obj.rating_star,
              follower_count: obj.follower_count,
            }, 40000);
          }
        }

        if (foundItem && foundShop) return;
        if (Array.isArray(obj)) {
          for (let i = 0; i < Math.min(obj.length, 15); i += 1) {
            scanObj(obj[i], depth + 1);
          }
        } else {
          const keys = Object.keys(obj);
          for (let i = 0; i < Math.min(keys.length, 35); i += 1) {
            const k = keys[i];
            if (k === 'children' || k === '_owner' || k === 'stateNode') continue;
            scanObj(obj[k], depth + 1);
          }
        }
      };

      for (const el of roots) {
        const fiberKey = Object.keys(el).find(
          (k) =>
            k.startsWith('__reactFiber$') ||
            k.startsWith('__reactInternalInstance$') ||
            k.startsWith('__reactProps$') ||
            k.startsWith('__reactContainer$')
        );
        if (!fiberKey) continue;
        let node = el[fiberKey];
        let steps = 0;
        while (node && steps < 45 && !(foundItem && foundShop)) {
          if (node.memoizedProps) scanObj(node.memoizedProps, 0);
          if (node.memoizedState) scanObj(node.memoizedState, 0);
          node = node.return;
          steps += 1;
        }
        if (foundItem && foundShop) break;
      }

      if (foundItem || foundShop) {
        result.reactProductState = { item: foundItem, shop: foundShop };
      }
    } catch {
      // ignore fiber inspection errors
    }
  }

  return result;
}

async function readMainWorldStateForTab(tabId) {
  if (!tabId) return null;
  try {
    const executions = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: mainWorldExtractMarketplaceState,
    });
    return executions && executions[0] ? executions[0].result || null : null;
  } catch {
    return null;
  }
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
