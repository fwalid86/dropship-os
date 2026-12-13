(function () {
  'use strict';
  if (window.__dsoMainHookInstalled) return;
  window.__dsoMainHookInstalled = true;

  const MAX_DETAIL_ENTRIES = 60;
  const MAX_SEARCH_ENTRIES = 250;
  const MAX_SHOP_ENTRIES = 80;
  const MAX_RATING_ENTRIES = 60;

  const store = {
    detailsByKey: Object.create(null), // e.g. shopee::shopid.itemid or url path
    latestDetail: null,
    shopsByKey: Object.create(null),
    searchItemsByKey: Object.create(null),
    ratingsByKey: Object.create(null),
  };

  function safeClone(val, maxBytes = 650000) {
    try {
      const str = JSON.stringify(val);
      if (!str) return null;
      if (str.length > maxBytes) return null;
      return JSON.parse(str);
    } catch {
      return null;
    }
  }

  function trimStoreMap(mapObj, limit) {
    const keys = Object.keys(mapObj);
    if (keys.length <= limit) return;
    const removeCount = keys.length - limit;
    for (let i = 0; i < removeCount; i += 1) {
      delete mapObj[keys[i]];
    }
  }

  function compactShopeeItem(item) {
    if (!item || typeof item !== 'object') return null;
    return safeClone(
      {
        itemid: item.itemid || item.item_id,
        shopid: item.shopid || item.shop_id,
        name: item.name || item.title,
        title: item.title,
        price: item.price,
        price_min: item.price_min,
        price_max: item.price_max,
        price_before_discount: item.price_before_discount,
        stock: item.stock,
        normal_stock: item.normal_stock,
        historical_sold: item.historical_sold,
        sold: item.sold,
        brand: item.brand,
        item_sku: item.item_sku,
        sku: item.sku,
        description: item.description,
        rich_text_description: item.rich_text_description,
        images: item.images,
        image: item.image,
        categories: item.categories,
        attributes: item.attributes,
        tier_variations: item.tier_variations,
        models: item.models,
        item_rating: item.item_rating,
        shop_location: item.shop_location,
        weight: item.weight,
        shop_name: item.shop_name,
        is_official_shop: item.is_official_shop,
        is_preferred_plus_seller: item.is_preferred_plus_seller,
        is_shopee_verified: item.is_shopee_verified,
      },
      450000
    );
  }

  function compactShopeeShop(shop) {
    if (!shop || typeof shop !== 'object') return null;
    return safeClone(
      {
        shopid: shop.shopid || shop.shop_id,
        name: shop.name || shop.shop_name,
        place: shop.place || shop.shop_location,
        username: shop.username || (shop.account && shop.account.username),
        account: shop.account ? { username: shop.account.username } : undefined,
        is_official_shop: shop.is_official_shop,
        is_preferred_plus_seller: shop.is_preferred_plus_seller,
        is_shopee_verified: shop.is_shopee_verified,
        rating_star: shop.rating_star,
        follower_count: shop.follower_count,
        response_rate: shop.response_rate,
        item_count: shop.item_count,
      },
      60000
    );
  }

  function extractShopeeRatingsSummary(json) {
    const data = json && json.data;
    if (!data) return null;
    const ratings = Array.isArray(data.ratings) ? data.ratings : [];
    const snippets = [];
    for (const r of ratings.slice(0, 8)) {
      if (!r || !r.comment) continue;
      const star = r.rating_star ? `★${r.rating_star}` : '';
      const cleanComment = String(r.comment).replace(/\s+/g, ' ').trim().slice(0, 110);
      if (cleanComment) {
        snippets.push(star ? `[${star}] ${cleanComment}` : cleanComment);
      }
      if (snippets.length >= 4) break;
    }
    const itemSummary = data.item_rating_summary || null;
    if (snippets.length === 0 && !itemSummary) return null;
    return {
      snippets,
      summaryText: snippets.join(' | ').slice(0, 500),
      ratingTotal: itemSummary && itemSummary.rating_total,
      rcountWithContext: itemSummary && itemSummary.rcount_with_context,
    };
  }

  function recordShopeePayload(url, json) {
    if (!json || typeof json !== 'object') return;
    const lowerUrl = String(url || '').toLowerCase();

    // PDP get_pc / get_rw / item/get
    if (
      lowerUrl.includes('/pdp/get_pc') ||
      lowerUrl.includes('/pdp/get_rw') ||
      lowerUrl.includes('/item/get')
    ) {
      const data = json.data || json;
      const itemObj =
        data.item ||
        (data.product_info && data.product_info.item) ||
        (data.pdp_data && data.pdp_data.item) ||
        (data.itemid ? data : null);
      const shopObj =
        data.shop_detailed ||
        data.shop_info ||
        data.shop ||
        (data.product_info && data.product_info.shop_detailed) ||
        null;

      // Capture rich description if placed inside product_info / cached_item
      const richDesc =
        (itemObj && itemObj.description) ||
        (data.product_info && data.product_info.description) ||
        (data.item_basic && data.item_basic.description) ||
        '';
      const richAttrs =
        (itemObj && Array.isArray(itemObj.attributes) && itemObj.attributes.length > 0
          ? itemObj.attributes
          : null) ||
        (data.product_attributes && data.product_attributes.attrs) ||
        null;

      if (itemObj) {
        const mergedRawItem = {
          ...itemObj,
          ...(richDesc && !itemObj.description ? { description: richDesc } : {}),
          ...(richAttrs && !itemObj.attributes ? { attributes: richAttrs } : {}),
        };
        const compactItem = compactShopeeItem(mergedRawItem);
        const compactShop = compactShopeeShop(shopObj);
        if (compactItem) {
          const shopId = compactItem.shopid || (compactShop && compactShop.shopid) || '';
          const itemId = compactItem.itemid || '';
          const key = shopId && itemId ? `${shopId}.${itemId}` : itemId ? String(itemId) : 'latest';
          const entry = { item: compactItem, shop: compactShop, capturedAt: Date.now() };
          store.detailsByKey[key] = entry;
          store.latestDetail = entry;
          trimStoreMap(store.detailsByKey, MAX_DETAIL_ENTRIES);
          if (compactShop && compactShop.shopid) {
            store.shopsByKey[String(compactShop.shopid)] = compactShop;
            trimStoreMap(store.shopsByKey, MAX_SHOP_ENTRIES);
          }
        }
      }
      return;
    }

    // Shop info endpoint
    if (lowerUrl.includes('/shop/get_shop_base') || lowerUrl.includes('/get_shop_info')) {
      const shopData = json.data || json;
      const compactShop = compactShopeeShop(shopData);
      if (compactShop && compactShop.shopid) {
        store.shopsByKey[String(compactShop.shopid)] = compactShop;
        trimStoreMap(store.shopsByKey, MAX_SHOP_ENTRIES);
      }
      return;
    }

    // Ratings endpoint
    if (lowerUrl.includes('/item/get_ratings')) {
      const urlMatch = lowerUrl.match(/itemid=(\d+)/);
      const itemId = urlMatch ? urlMatch[1] : 'latest';
      const summary = extractShopeeRatingsSummary(json);
      if (summary) {
        store.ratingsByKey[itemId] = summary;
        trimStoreMap(store.ratingsByKey, MAX_RATING_ENTRIES);
      }
      return;
    }

    // Search & recommend items
    if (
      lowerUrl.includes('/search/search_items') ||
      lowerUrl.includes('/recommend/recommend')
    ) {
      const list = Array.isArray(json.items)
        ? json.items
        : json.data && Array.isArray(json.data.items)
          ? json.data.items
          : json.data && Array.isArray(json.data.sections)
            ? json.data.sections.flatMap((s) => (s && s.data && Array.isArray(s.data.item) ? s.data.item : []))
            : [];
      for (const entry of list.slice(0, 80)) {
        const basic = (entry && (entry.item_basic || entry)) || null;
        if (!basic || !basic.itemid || !basic.shopid) continue;
        const compact = compactShopeeItem(basic);
        if (compact) {
          store.searchItemsByKey[`${basic.shopid}.${basic.itemid}`] = compact;
        }
      }
      trimStoreMap(store.searchItemsByKey, MAX_SEARCH_ENTRIES);
    }
  }

  function recordTokopediaGraphqlEntry(opName, data) {
    if (!data || typeof data !== 'object') return;
    if (data.pdpGetLayout || opName.includes('pdpGetLayout')) {
      const layout = data.pdpGetLayout || data;
      const cloned = safeClone(layout, 480000);
      if (cloned) {
        const pid = (cloned.basicInfo && cloned.basicInfo.id) || 'latest';
        store.detailsByKey[`toko_pdp_${pid}`] = { apolloLayout: cloned, capturedAt: Date.now() };
        store.latestDetail = { apolloLayout: cloned, capturedAt: Date.now() };
        trimStoreMap(store.detailsByKey, MAX_DETAIL_ENTRIES);
      }
    }

    const searchData =
      (data.ace_search_product_v4 && data.ace_search_product_v4.data && data.ace_search_product_v4.data.products) ||
      (data.SearchProductV5 && data.SearchProductV5.data && data.SearchProductV5.data.products) ||
      null;
    if (Array.isArray(searchData)) {
      for (const p of searchData.slice(0, 80)) {
        if (!p || !p.url) continue;
        const cleanPath = (() => {
          try {
            return new URL(p.url).pathname.replace(/\/+$/, '').toLowerCase();
          } catch {
            return String(p.url).toLowerCase();
          }
        })();
        store.searchItemsByKey[cleanPath] = safeClone(
          {
            id: p.id,
            name: p.name,
            url: p.url,
            imageUrl: p.imageUrl || (p.mediaURL && p.mediaURL.image),
            price: p.price && (p.price.text || p.price.number),
            originalPrice: p.price && p.price.original,
            rating: p.ratingAverage || p.rating,
            countSold: p.countSold || (p.labelGroups && p.labelGroups.find((l) => /terjual/i.test(l.title || ''))?.title),
            shop: p.shop,
            badge: p.badge,
          },
          8000
        );
      }
      trimStoreMap(store.searchItemsByKey, MAX_SEARCH_ENTRIES);
    }

    const revList =
      data.productrevGetProductReviewList &&
      Array.isArray(data.productrevGetProductReviewList.list)
        ? data.productrevGetProductReviewList.list
        : null;
    if (revList) {
      const snippets = revList
        .slice(0, 4)
        .map((r) => {
          const msg = String((r && r.message) || '').replace(/\s+/g, ' ').trim().slice(0, 110);
          const star = r && r.productRating ? `★${r.productRating}` : '';
          return msg ? (star ? `[${star}] ${msg}` : msg) : '';
        })
        .filter(Boolean);
      if (snippets.length > 0) {
        store.ratingsByKey.latest = {
          snippets,
          summaryText: snippets.join(' | ').slice(0, 500),
        };
      }
    }
  }

  function inspectNetworkPayload(url, json) {
    if (!json || typeof json !== 'object') return;
    const host = (window.location.hostname || '').toLowerCase();
    const lowerUrl = String(url || '').toLowerCase();

    if (host.includes('shopee.co.id')) {
      recordShopeePayload(url, json);
      return;
    }

    if (host.includes('tokopedia.com') && !host.includes('shop-id.tokopedia.com')) {
      const list = Array.isArray(json) ? json : [json];
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        const opName = String(entry.operationName || lowerUrl);
        if (entry.data) {
          recordTokopediaGraphqlEntry(opName, entry.data);
        }
      }
      return;
    }

    // TikTok Shop / Lazada / Blibli generic structured capture
    if (
      lowerUrl.includes('product') ||
      lowerUrl.includes('pdp') ||
      lowerUrl.includes('detail') ||
      lowerUrl.includes('_summary') ||
      lowerUrl.includes('_info')
    ) {
      const serialized = safeClone(json, 450000);
      if (serialized) {
        store.latestDetail = {
          genericPayload: serialized,
          url,
          capturedAt: Date.now(),
        };
        store.detailsByKey[lowerUrl.slice(0, 140)] = store.latestDetail;
        trimStoreMap(store.detailsByKey, MAX_DETAIL_ENTRIES);
      }
    }
  }

  // Wrap fetch passively
  try {
    const origFetch = window.fetch;
    if (typeof origFetch === 'function') {
      window.fetch = function (...args) {
        const promise = origFetch.apply(this, args);
        try {
          const reqUrl =
            typeof args[0] === 'string'
              ? args[0]
              : args[0] && typeof args[0].url === 'string'
                ? args[0].url
                : '';
          if (
            reqUrl &&
            /pdp|item\/get|get_shop|get_ratings|search_items|graphql|product|detail|_summary|_info/i.test(
              reqUrl
            )
          ) {
            promise
              .then((resp) => {
                if (!resp || !resp.ok || typeof resp.clone !== 'function') return;
                const ct = (resp.headers && resp.headers.get && resp.headers.get('content-type')) || '';
                if (!ct.includes('json')) return;
                return resp
                  .clone()
                  .json()
                  .then((data) => inspectNetworkPayload(reqUrl, data))
                  .catch(() => {});
              })
              .catch(() => {});
          }
        } catch {
          // Never interfere with host page fetch
        }
        return promise;
      };
    }
  } catch {
    // ignore
  }

  // Wrap XMLHttpRequest passively
  try {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      try {
        this.__dsoReqUrl = typeof url === 'string' ? url : String(url || '');
      } catch {
        // ignore
      }
      return origOpen.call(this, method, url, ...rest);
    };
    XMLHttpRequest.prototype.send = function (...args) {
      try {
        const reqUrl = this.__dsoReqUrl || '';
        if (
          reqUrl &&
          /pdp|item\/get|get_shop|get_ratings|search_items|graphql|product|detail|_summary|_info/i.test(
            reqUrl
          )
        ) {
          this.addEventListener('load', () => {
            try {
              if (this.status < 200 || this.status >= 300) return;
              const ct = (this.getResponseHeader && this.getResponseHeader('content-type')) || '';
              if (!ct.includes('json') && this.responseType !== 'json') return;
              const data =
                typeof this.response === 'object' && this.response !== null
                  ? this.response
                  : typeof this.responseText === 'string' && this.responseText.trim().startsWith('{')
                    ? JSON.parse(this.responseText)
                    : typeof this.responseText === 'string' && this.responseText.trim().startsWith('[')
                      ? JSON.parse(this.responseText)
                      : null;
              if (data) inspectNetworkPayload(reqUrl, data);
            } catch {
              // ignore
            }
          });
        }
      } catch {
        // ignore
      }
      return origSend.apply(this, args);
    };
  } catch {
    // ignore
  }

  // Targeted framework state extractor (avoids dropping large >450KB __NEXT_DATA__ / __cache)
  function extractTargetedApolloPdp(cacheObj) {
    if (!cacheObj || typeof cacheObj !== 'object') return null;
    const keys = Object.keys(cacheObj);
    const out = {};
    let count = 0;
    for (const k of keys) {
      if (
        k.includes('pdp') ||
        k.includes('Product') ||
        k.includes('Shop') ||
        k.includes('Variant') ||
        k.includes('ROOT_QUERY')
      ) {
        const clonedVal = safeClone(cacheObj[k], 280000);
        if (clonedVal !== null) {
          out[k] = clonedVal;
          count += 1;
          if (count >= 160) break;
        }
      }
    }
    return count > 0 ? out : null;
  }

  function extractTargetedNextProps(nextObj) {
    if (!nextObj || typeof nextObj !== 'object') return null;
    const pageProps = nextObj.props && nextObj.props.pageProps;
    if (pageProps) {
      const cloned = safeClone(pageProps, 450000);
      if (cloned) return { props: { pageProps: cloned } };
    }
    return safeClone(nextObj, 450000);
  }

  function extractShopeeFiberState() {
    const roots = [
      document.querySelector('h1'),
      document.querySelector('[class*="product-briefing"]'),
      document.querySelector('#main'),
      document.querySelector('#app'),
      document.body && document.body.firstElementChild,
    ].filter(Boolean);

    const seen = new Set();
    let foundItem = null;
    let foundShop = null;

    const scanObj = (obj, depth = 0) => {
      if (!obj || typeof obj !== 'object' || depth > 10 || seen.has(obj)) return;
      seen.add(obj);
      if (seen.size > 2400) return;

      if (!foundItem && (obj.itemid || obj.item_id) && (obj.models || obj.tier_variations || obj.attributes || obj.name)) {
        if (obj.models || obj.tier_variations || (obj.price !== undefined && obj.shopid)) {
          foundItem = compactShopeeItem(obj);
        }
      }

      if (!foundShop && (obj.shopid || obj.shop_id) && (obj.name || obj.shop_name || obj.account)) {
        if (obj.account || obj.is_official_shop !== undefined || obj.follower_count !== undefined || obj.shop_name) {
          foundShop = compactShopeeShop(obj);
        }
      }

      if (foundItem && foundShop) return;
      if (Array.isArray(obj)) {
        for (let i = 0; i < Math.min(obj.length, 20); i += 1) {
          scanObj(obj[i], depth + 1);
        }
      } else {
        const keys = Object.keys(obj);
        for (let i = 0; i < Math.min(keys.length, 45); i += 1) {
          const k = keys[i];
          if (k === 'children' || k === '_owner' || k === 'stateNode' || k === 'window' || k === 'document') continue;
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
      while (node && steps < 80 && !(foundItem && foundShop)) {
        if (node.memoizedProps) scanObj(node.memoizedProps, 0);
        if (node.memoizedState) scanObj(node.memoizedState, 0);
        node = node.return;
        steps += 1;
      }
      if (foundItem && foundShop) break;
    }

    return foundItem || foundShop ? { item: foundItem, shop: foundShop } : null;
  }

  function buildMainWorldSnapshot() {
    const host = (window.location.hostname || '').toLowerCase();
    const snapshot = {
      host,
      href: window.location.href,
      nextData: null,
      apolloCache: null,
      modernRouterData: null,
      renderData: null,
      lazadaModuleData: null,
      initialState: null,
      reactProductState: null,
      networkCaptured: {
        latestDetail: store.latestDetail,
        detailsByKey: store.detailsByKey,
        shopsByKey: store.shopsByKey,
        searchItemsByKey: store.searchItemsByKey,
        ratingsByKey: store.ratingsByKey,
      },
    };

    try {
      if (window.__NEXT_DATA__) {
        snapshot.nextData = extractTargetedNextProps(window.__NEXT_DATA__);
      }
    } catch {
      // ignore
    }

    try {
      const cacheObj = window.__cache || window.__APOLLO_STATE__;
      if (cacheObj && typeof cacheObj === 'object') {
        snapshot.apolloCache = extractTargetedApolloPdp(cacheObj);
      }
    } catch {
      // ignore
    }

    try {
      if (window.__MODERN_ROUTER_DATA__) {
        snapshot.modernRouterData = safeClone(window.__MODERN_ROUTER_DATA__, 480000);
      }
      if (window.RENDER_DATA) {
        snapshot.renderData = safeClone(window.RENDER_DATA, 480000);
      }
    } catch {
      // ignore
    }

    try {
      if (window.__moduleData__) {
        snapshot.lazadaModuleData = safeClone(window.__moduleData__, 480000);
      } else if (window.runParams) {
        snapshot.lazadaModuleData = safeClone(window.runParams, 480000);
      }
    } catch {
      // ignore
    }

    try {
      const init = window.__INITIAL_STATE__ || window.__PRELOADED_STATE__ || window.__NUXT__;
      if (init && typeof init === 'object') {
        snapshot.initialState = safeClone(init, 450000);
      }
    } catch {
      // ignore
    }

    if (host.includes('shopee.co.id')) {
      try {
        snapshot.reactProductState = extractShopeeFiberState();
      } catch {
        // ignore
      }
    }

    return snapshot;
  }

  window.__dsoGetCapturedState = buildMainWorldSnapshot;

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== 'DROPSHIP_OS_CONTENT' || msg.type !== 'DSO_READ_MAIN_CAPTURED') {
      return;
    }
    try {
      const state = buildMainWorldSnapshot();
      window.postMessage(
        {
          source: 'DROPSHIP_OS_MAIN_HOOK',
          type: 'DSO_MAIN_CAPTURED_RESULT',
          requestId: msg.requestId,
          state,
        },
        window.location.origin
      );
    } catch {
      window.postMessage(
        {
          source: 'DROPSHIP_OS_MAIN_HOOK',
          type: 'DSO_MAIN_CAPTURED_RESULT',
          requestId: msg.requestId,
          state: null,
        },
        window.location.origin
      );
    }
  });
})();
