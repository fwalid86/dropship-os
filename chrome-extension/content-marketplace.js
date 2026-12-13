(function () {
  'use strict';

  const CLEAN_TEXT = (val, max = 300) =>
    String(val || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);

  const SAFE_URL = (raw) => {
    if (!raw || typeof raw !== 'string') return '';
    try {
      const u = new URL(raw, window.location.origin);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : '';
    } catch {
      return '';
    }
  };

  function sleepMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isGenericShopName(raw) {
    const cleaned = CLEAN_TEXT(raw, 120);
    if (!cleaned) return true;
    if (/^(?:seller|toko|penjual|merchant)\s+(?:shopee|tokopedia|tiktok\s*shop|lazada|blibli)(?:\s+(?:mall|star\+?))?$/i.test(cleaned)) {
      return true;
    }
    if (/^(?:toko\s+tidak\s+diketahui|nama\s+toko\s+belum\s+terbaca|unknown\s*(?:seller|shop)|admin\s*toko|kunjungi\s*toko|lihat\s*toko|chat\s*sekarang)$/i.test(cleaned)) {
      return true;
    }
    return false;
  }

  function cleanShopName(raw) {
    const cleaned = CLEAN_TEXT(raw, 120);
    return isGenericShopName(cleaned) ? '' : cleaned;
  }

  function formatRupiah(num) {
    const val = Math.round(Number(num) || 0);
    return val > 0 ? `Rp ${val.toLocaleString('id-ID')}` : '';
  }

  function parseShopeeApiPrice(raw) {
    const num = Number(raw) || 0;
    if (num <= 0) return 0;
    if (num >= 10000000 || (num >= 100000 && num % 1000 === 0)) {
      return Math.round(num / 100000);
    }
    return Math.round(num);
  }

  function shopeeImgUrl(hashOrUrl) {
    if (!hashOrUrl || typeof hashOrUrl !== 'string') return '';
    if (/^https?:\/\//i.test(hashOrUrl)) {
      return SAFE_URL(hashOrUrl.replace(/_tn$/i, ''));
    }
    return SAFE_URL(`https://down-id.img.susercontent.com/file/${hashOrUrl.replace(/^\/+/, '')}`);
  }

  function detectMarketplaceContext(urlInput = window.location.href, doc = document) {
    let parsedUrl;
    try {
      parsedUrl = new URL(urlInput, window.location.origin);
    } catch {
      return null;
    }
    const host = parsedUrl.hostname.toLowerCase();
    const path = parsedUrl.pathname.toLowerCase();
    const href = parsedUrl.toString();

    if (host.includes('shopee.co.id')) {
      const isDetail = /-i\.\d+\.\d+/.test(path) || /\/product\/\d+\/\d+/.test(path);
      return { channel: 'Shopee', pageType: isDetail ? 'detail' : 'search', url: href };
    }

    if (host === 'shop-id.tokopedia.com' || host.includes('tiktok.com')) {
      const isDetail =
        /\/pdp\//.test(path) ||
        /\/view\/product\//.test(path) ||
        /\/product\/\d+/.test(path) ||
        Boolean(doc.querySelector('[data-testid*="pdp-product-title"]'));
      return { channel: 'TikTok Shop', pageType: isDetail ? 'detail' : 'search', url: href };
    }

    if (host.includes('tokopedia.com')) {
      const reserved = ['search', 'find', 'p', 'discovery', 'promo', 'official-store', 'cart', 'checkout', 'wishlist', 'help', 'blog'];
      const segments = path.split('/').filter(Boolean);
      const hasPdpNode = Boolean(doc.querySelector('[data-testid="lblPDPDetailProductName"]'));
      const isDetail =
        hasPdpNode ||
        (segments.length >= 2 && !reserved.includes(segments[0]) && !path.includes('/search'));
      return { channel: 'Tokopedia', pageType: isDetail ? 'detail' : 'search', url: href };
    }

    if (host.includes('lazada.co.id')) {
      const isDetail = /-i\d+(?:-s\d+)?\.html/.test(path) || path.includes('/products/');
      return { channel: 'Lazada', pageType: isDetail ? 'detail' : 'search', url: href };
    }

    if (host.includes('blibli.com')) {
      const isDetail = path.includes('/p/') || /\/ps--/i.test(path);
      return { channel: 'Blibli', pageType: isDetail ? 'detail' : 'search', url: href };
    }

    return null;
  }

  function extractJsonLdProducts(doc = document) {
    const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
    const products = [];
    const breadcrumbs = [];
    for (const s of scripts) {
      try {
        const parsed = JSON.parse(s.textContent || '{}');
        const list = Array.isArray(parsed)
          ? parsed
          : parsed['@graph'] && Array.isArray(parsed['@graph'])
            ? parsed['@graph']
            : [parsed];
        for (const node of list) {
          if (!node || typeof node !== 'object') continue;
          const t = String(node['@type'] || '');
          if (t === 'Product' || t.includes('Product')) {
            products.push(node);
          } else if (t === 'BreadcrumbList' && Array.isArray(node.itemListElement)) {
            for (const el of node.itemListElement) {
              const name = CLEAN_TEXT((el && (el.name || (el.item && el.item.name))) || '', 80);
              if (name && !/^(beranda|home|shopee|tokopedia|lazada|blibli)$/i.test(name)) {
                breadcrumbs.push(name);
              }
            }
          }
        }
      } catch {
        // ignore invalid JSON-LD
      }
    }
    return { products, breadcrumbs };
  }

  function parseInlineHydrationScripts(doc = document) {
    const state = {
      nextData: null,
      apolloCache: null,
      modernRouterData: null,
      renderData: null,
      lazadaModuleData: null,
    };

    const nextEl = doc.getElementById('__NEXT_DATA__');
    if (nextEl && nextEl.textContent) {
      try {
        state.nextData = JSON.parse(nextEl.textContent);
      } catch {
        // ignore
      }
    }

    const modernEl = doc.getElementById('__MODERN_ROUTER_DATA__');
    if (modernEl && modernEl.textContent) {
      try {
        state.modernRouterData = JSON.parse(modernEl.textContent);
      } catch {
        // ignore
      }
    }

    const renderEl = doc.getElementById('RENDER_DATA');
    if (renderEl && renderEl.textContent) {
      try {
        state.renderData = JSON.parse(decodeURIComponent(renderEl.textContent));
      } catch {
        try {
          state.renderData = JSON.parse(renderEl.textContent);
        } catch {
          // ignore
        }
      }
    }

    const scripts = Array.from(doc.querySelectorAll('script:not([src])'));
    for (const sc of scripts) {
      const txt = sc.textContent || '';
      if (!txt || txt.length < 40) continue;

      if (!state.apolloCache && (txt.includes('window.__cache=') || txt.includes('window.__cache ='))) {
        const m = txt.match(/window\.__cache\s*=\s*(\{[\s\S]+?\});?\s*(?:window\.|<\/script>|$)/);
        if (m) {
          try {
            state.apolloCache = JSON.parse(m[1]);
          } catch {
            // ignore
          }
        }
      }

      if (!state.lazadaModuleData && (txt.includes('app.run(') || txt.includes('__moduleData__'))) {
        const m =
          txt.match(/app\.run\(\s*(\{[\s\S]+\})\s*\)\s*;?/) ||
          txt.match(/__moduleData__\s*=\s*(\{[\s\S]+?\})\s*;/);
        if (m) {
          try {
            state.lazadaModuleData = JSON.parse(m[1]);
          } catch {
            // ignore
          }
        }
      }
    }

    return state;
  }

  function firstText(selectors, root = document) {
    for (const sel of selectors) {
      const el = root.querySelector(sel);
      if (el) {
        const txt = CLEAN_TEXT(el.textContent || el.getAttribute('content') || '', 300);
        if (txt) return txt;
      }
    }
    return '';
  }

  function parsePriceText(raw) {
    const text = String(raw || '').trim();
    if (!text) return '';
    const m = text.match(/rp\s*[\d.,]+(?:\s*[-–~]\s*rp\s*[\d.,]+)?/i);
    if (m) return CLEAN_TEXT(m[0], 60);
    const num = text.match(/\d{1,3}(?:[.,]\d{3})+/);
    return num ? `Rp ${num[0]}` : '';
  }

  function findSoldText(text) {
    const m = String(text || '').match(/(\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|k)?\+?\s*(?:terjual|sold))/i);
    return m ? CLEAN_TEXT(m[1], 40) : '';
  }

  function findRatingValue(text) {
    const m = String(text || '').match(/\b([1-4](?:[.,]\d)|5(?:[.,]0)?)\b/);
    if (!m) return undefined;
    const val = Number(m[1].replace(',', '.'));
    return val >= 1 && val <= 5 ? val : undefined;
  }

  function findCityFromText(text) {
    const clean = CLEAN_TEXT(text, 200);
    if (!clean) return '';
    const shippedMatch = clean.match(/(?:dikirim\s+dari|asal\s+pengiriman|kota\s+pengiriman)[:\s]+([^|\n•]+)/i);
    if (shippedMatch) return CLEAN_TEXT(shippedMatch[1], 60);
    const cityPrefix = clean.match(/\b((?:Kota|Kab\.?|Kabupaten)\s+[A-Za-z\s]{3,30}|Jakarta\s+(?:Barat|Pusat|Utara|Timur|Selatan)|Bandung|Surabaya|Tangerang\s*(?:Selatan)?|Bekasi|Depok|Bogor|Solo|Surakarta|Semarang|Sidoarjo|Yogyakarta|Medan|Makassar|Malang|Denpasar|Palembang|Batam)\b/i);
    return cityPrefix ? CLEAN_TEXT(cityPrefix[1], 50) : '';
  }

  function dedupeVariants(list) {
    const out = [];
    const seen = new Set();
    for (const v of list || []) {
      if (!v || !v.name) continue;
      const name = CLEAN_TEXT(v.name, 100);
      if (!name) continue;
      const sku = CLEAN_TEXT(v.sku || '', 80);
      const key = `${name.toLowerCase()}::${sku.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        name,
        ...(sku ? { sku } : {}),
        ...(v.attributes ? { attributes: CLEAN_TEXT(v.attributes, 140) } : {}),
        ...(v.price && Number(v.price) > 0 ? { price: Math.round(Number(v.price)) } : {}),
        ...(v.originalPrice && Number(v.originalPrice) > 0 ? { originalPrice: Math.round(Number(v.originalPrice)) } : {}),
        ...(v.stock !== undefined && v.stock !== null && Number.isFinite(Number(v.stock))
          ? { stock: Math.max(0, Math.round(Number(v.stock))) }
          : {}),
        ...(v.imageUrl ? { imageUrl: SAFE_URL(v.imageUrl) } : {}),
      });
      if (out.length >= 60) break;
    }
    return out;
  }

  function dedupeImages(list) {
    const seen = new Set();
    const out = [];
    for (const raw of list || []) {
      const safe = SAFE_URL(raw);
      if (safe && !seen.has(safe)) {
        seen.add(safe);
        out.push(safe);
        if (out.length >= 12) break;
      }
    }
    return out;
  }

  // =========================================================================
  // SEARCH RESULT SCRAPERS (DOM + NETWORK SEARCH API MERGE)
  // =========================================================================

  function extractShopeeCard(cardEl, networkSearchMap = null) {
    const linkEl = cardEl.tagName === 'A' ? cardEl : cardEl.querySelector('a[href*="-i."], a[href*="/product/"]');
    const productUrl = SAFE_URL(linkEl ? linkEl.getAttribute('href') : '');
    if (!productUrl) return null;

    const fullText = CLEAN_TEXT(cardEl.innerText || cardEl.textContent, 800);
    const title =
      firstText(['[data-sqe="name"]', '.line-clamp-2', '[class*="line-clamp"]', 'div[style*="-webkit-line-clamp"]'], cardEl) ||
      CLEAN_TEXT((linkEl && linkEl.getAttribute('title')) || '', 200);
    const imgEl = cardEl.querySelector('img[src], img[data-src]');
    const imageUrl = SAFE_URL(imgEl ? imgEl.getAttribute('src') || imgEl.getAttribute('data-src') : '');
    const price = parsePriceText(fullText);
    if (!title || !price) return null;

    const soldText = findSoldText(fullText);
    const rating = findRatingValue(fullText);
    const cityMatches = fullText.match(/\b(Kota\s+[A-Za-z\s]+|Kab\.\s+[A-Za-z\s]+|Jakarta\s+(?:Barat|Pusat|Utara|Timur|Selatan)|Bandung|Surabaya|Tangerang(?:\s+Selatan)?|Bekasi|Solo|Semarang|Depok|Bogor|Sidoarjo|Yogyakarta|Medan)\b/i);
    const badge = /\bMall\b/.test(fullText) ? 'Mall' : /Star\+/i.test(fullText) ? 'Star+' : /\bStar\b/.test(fullText) ? 'Star' : '';
    const shopName = cleanShopName(
      firstText(['[data-sqe="shop"]', '[class*="shop-name"]', '[class*="seller-name"]', 'a[href*="/shop/"]'], cardEl)
    );
    const shopLinkEl = cardEl.querySelector('a[href*="/shop/"]');
    const shopUrl = SAFE_URL(shopLinkEl ? shopLinkEl.getAttribute('href') : '');

    let base = {
      channel: 'Shopee',
      pageType: 'search',
      title,
      productUrl,
      imageUrl,
      price,
      soldText,
      rating,
      shopBadge: badge,
      shopCity: cityMatches ? CLEAN_TEXT(cityMatches[1], 50) : '',
      shopName,
      ...(shopUrl ? { shopUrl } : {}),
    };

    if (networkSearchMap) {
      const m = productUrl.match(/-i\.(\d+)\.(\d+)/) || productUrl.match(/\/product\/(\d+)\/(\d+)/);
      const netItem = m ? networkSearchMap[`${m[1]}.${m[2]}`] : null;
      if (netItem) {
        base = mergeFieldPreferRich(base, extractFromShopeeRawItem(netItem, null, productUrl));
        base.pageType = 'search';
      }
    }

    return base;
  }

  function extractTokopediaCard(cardEl, networkSearchMap = null) {
    const linkEl = cardEl.tagName === 'A' ? cardEl : cardEl.querySelector('a[href*="tokopedia.com/"], a[href^="/"]');
    const productUrl = SAFE_URL(linkEl ? linkEl.getAttribute('href') : '');
    if (!productUrl || productUrl.includes('/search')) return null;

    const title =
      firstText(['[data-testid="spnSRPProdName"]', '[data-testid="lblProductName"]', '.prd_link-product-name', 'span[class*="name"]'], cardEl) ||
      CLEAN_TEXT(linkEl && linkEl.getAttribute('title'), 200);
    const priceRaw =
      firstText(['[data-testid="spnSRPProdPrice"]', '[data-testid="lblProductPrice"]', '.prd_link-product-price'], cardEl) ||
      parsePriceText(cardEl.textContent);
    const price = parsePriceText(priceRaw);
    if (!title || !price) return null;

    const originalPrice = parsePriceText(
      firstText(['[data-testid="spnSRPProdSlashPrice"]', '.prd_label-product-slash-price'], cardEl)
    );
    const shopLocation = firstText(
      ['[data-testid="spnSRPProdTabShopLoc"]', '.prd_link-shop-loc', '[class*="shop-loc"]', 'span[class*="location"]'],
      cardEl
    );
    let shopName = cleanShopName(
      firstText(
        [
          '[data-testid="spnSRPProdTabShopName"]',
          '[data-testid*="ShopName"]',
          '.prd_link-shop-name',
          'span[class*="shopName"]',
          'span[class*="shop-name"]',
        ],
        cardEl
      )
    );

    if (!shopName) {
      const shopSpans = Array.from(cardEl.querySelectorAll('span'))
        .map((sp) => CLEAN_TEXT(sp.textContent, 80))
        .filter((t) => t && !t.includes('Rp') && !/terjual/i.test(t) && t !== title);
      if (shopSpans.length >= 2) {
        const last = shopSpans[shopSpans.length - 1];
        const prev = shopSpans[shopSpans.length - 2];
        if (findCityFromText(last) && !findCityFromText(prev)) {
          shopName = cleanShopName(prev);
        }
      }
    }

    let shopUrl = '';
    try {
      const u = new URL(productUrl);
      const segs = u.pathname.split('/').filter(Boolean);
      if (segs.length >= 2 && !['search', 'find', 'p', 'promo', 'discovery'].includes(segs[0].toLowerCase())) {
        shopUrl = `https://www.tokopedia.com/${segs[0]}`;
      }
    } catch {
      // ignore
    }

    const soldText = findSoldText(cardEl.textContent);
    const rating = findRatingValue(firstText(['[data-testid="spnSRPProdRating"]', '.prd_rating-average-text'], cardEl) || '');
    const imgEl = cardEl.querySelector('img[src]');
    const imageUrl = SAFE_URL(imgEl ? imgEl.getAttribute('src') : '');

    let base = {
      channel: 'Tokopedia',
      pageType: 'search',
      title,
      productUrl,
      imageUrl,
      price,
      originalPrice,
      soldText,
      rating,
      shopName,
      ...(shopUrl ? { shopUrl } : {}),
      shopCity: findCityFromText(shopLocation || cardEl.textContent) || shopLocation,
    };

    if (networkSearchMap) {
      try {
        const pathKey = new URL(productUrl).pathname.replace(/\/+$/, '').toLowerCase();
        const netItem = networkSearchMap[pathKey];
        if (netItem) {
          const shopObj = netItem.shop || {};
          base = mergeFieldPreferRich(base, {
            title: CLEAN_TEXT(netItem.name || '', 220),
            price: netItem.price ? parsePriceText(String(netItem.price)) : '',
            originalPrice: netItem.originalPrice ? parsePriceText(String(netItem.originalPrice)) : '',
            rating: netItem.rating ? Number(netItem.rating) : undefined,
            soldText: netItem.countSold ? CLEAN_TEXT(String(netItem.countSold), 40) : '',
            shopName: cleanShopName(shopObj.name || ''),
            shopCity: findCityFromText(shopObj.city || '') || CLEAN_TEXT(shopObj.city || '', 50),
            shopUrl: SAFE_URL(shopObj.url || ''),
            shopBadge: shopObj.isOfficial ? 'Official Store' : shopObj.isPowerBadge ? 'Power Merchant' : '',
          });
        }
      } catch {
        // ignore
      }
    }

    return base;
  }

  function extractTikTokCard(cardEl) {
    const linkEl = cardEl.tagName === 'A' ? cardEl : cardEl.querySelector('a[href*="/pdp/"], a[href*="/product/"], a[href*="/view/product"]');
    const productUrl = SAFE_URL(linkEl ? linkEl.getAttribute('href') : '');
    if (!productUrl) return null;

    const fullText = CLEAN_TEXT(cardEl.innerText || cardEl.textContent, 800);
    const title =
      firstText(['h3', 'h2', '[data-testid*="title"]', '[class*="title"]'], cardEl) ||
      CLEAN_TEXT((linkEl && linkEl.getAttribute('title')) || '', 200);
    const price = parsePriceText(fullText);
    if (!title || !price) return null;

    const imgEl = cardEl.querySelector('img[src]');
    const imageUrl = SAFE_URL(imgEl ? imgEl.getAttribute('src') : '');
    const shopName = cleanShopName(
      firstText(['[data-testid*="shop-name"]', '[class*="shop-name"]', '[class*="seller"]'], cardEl)
    );

    return {
      channel: 'TikTok Shop',
      pageType: 'search',
      title,
      productUrl,
      imageUrl,
      price,
      soldText: findSoldText(fullText),
      rating: findRatingValue(fullText),
      shopBadge: /\bMall\b/i.test(fullText) ? 'Mall' : '',
      shopCity: findCityFromText(fullText),
      shopName,
    };
  }

  function extractLazadaCard(cardEl) {
    const linkEl = cardEl.tagName === 'A' ? cardEl : cardEl.querySelector('a[href*="/products/"], a[href*="-i"]');
    const productUrl = SAFE_URL(linkEl ? linkEl.getAttribute('href') : '');
    if (!productUrl) return null;

    const fullText = CLEAN_TEXT(cardEl.innerText || cardEl.textContent, 800);
    const title =
      firstText(['[title]', '.RfADt a', 'a[title]', '[class*="title"]'], cardEl) ||
      CLEAN_TEXT((linkEl && linkEl.getAttribute('title')) || '', 200);
    const price = parsePriceText(firstText(['.ooOxS', '[class*="price"]'], cardEl) || fullText);
    if (!title || !price) return null;

    const imgEl = cardEl.querySelector('img[src]');
    const imageUrl = SAFE_URL(imgEl ? imgEl.getAttribute('src') : '');
    const shopLocation = firstText(['.oa6ri', '[class*="location"]'], cardEl);
    const shopName = cleanShopName(
      firstText(['[class*="seller"]', '[class*="store"]', 'a[href*="/shop/"]'], cardEl)
    );

    return {
      channel: 'Lazada',
      pageType: 'search',
      title,
      productUrl,
      imageUrl,
      price,
      soldText: findSoldText(fullText),
      rating: findRatingValue(fullText),
      shopBadge: /LazMall/i.test(fullText) ? 'LazMall' : '',
      shopCity: findCityFromText(shopLocation || fullText) || shopLocation,
      shopName,
    };
  }

  function extractBlibliCard(cardEl) {
    const linkEl = cardEl.tagName === 'A' ? cardEl : cardEl.querySelector('a[href*="/p/"], a[href*="ps--"]');
    const productUrl = SAFE_URL(linkEl ? linkEl.getAttribute('href') : '');
    if (!productUrl) return null;

    const fullText = CLEAN_TEXT(cardEl.innerText || cardEl.textContent, 800);
    const title =
      firstText(['.blu-product__name', '[class*="product__title"]', '[class*="product__name"]', 'span[title]'], cardEl) ||
      CLEAN_TEXT((linkEl && linkEl.getAttribute('title')) || '', 200);
    const price = parsePriceText(firstText(['.blu-product__price', '[class*="price"]'], cardEl) || fullText);
    if (!title || !price) return null;

    const imgEl = cardEl.querySelector('img[src]');
    const imageUrl = SAFE_URL(imgEl ? imgEl.getAttribute('src') : '');
    const shopLocation = firstText(['.blu-product__location', '[class*="location"]'], cardEl);
    const shopName = cleanShopName(
      firstText(['.blu-product__merchant', '[class*="merchant"]', '[class*="store-name"]', 'a[href*="/merchant/"]'], cardEl)
    );

    return {
      channel: 'Blibli',
      pageType: 'search',
      title,
      productUrl,
      imageUrl,
      price,
      soldText: findSoldText(fullText),
      rating: findRatingValue(fullText),
      shopBadge: /Official Store/i.test(fullText) ? 'Official Store' : '',
      shopCity: findCityFromText(shopLocation || fullText) || shopLocation,
      shopName,
    };
  }

  function getSearchCardNodes(channel) {
    if (channel === 'Shopee') {
      const sqe = Array.from(document.querySelectorAll('[data-sqe="item"], li.shopee-search-item-result__item'));
      if (sqe.length > 0) return sqe;
      return Array.from(document.querySelectorAll('a[href*="-i."]')).slice(0, 60);
    }
    if (channel === 'Tokopedia') {
      const cards = Array.from(
        document.querySelectorAll('[data-testid="master-product-card"], [data-testid="divProductWrapper"], [data-testid="lnkProductContainer"]')
      );
      if (cards.length > 0) return cards;
      return Array.from(document.querySelectorAll('a[href*="tokopedia.com/"]')).filter((a) => !a.href.includes('/search')).slice(0, 60);
    }
    if (channel === 'TikTok Shop') {
      const cards = Array.from(document.querySelectorAll('[data-testid*="product-card"], a[href*="/pdp/"], a[href*="/view/product/"]'));
      return cards.slice(0, 60);
    }
    if (channel === 'Lazada') {
      const cards = Array.from(document.querySelectorAll('[data-qa-locator="product-item"], .Bm3ON'));
      if (cards.length > 0) return cards;
      return Array.from(document.querySelectorAll('a[href*="-i"][href*=".html"]')).slice(0, 60);
    }
    if (channel === 'Blibli') {
      const cards = Array.from(document.querySelectorAll('.blu-product, [class*="product__card"], a[href*="/p/"]'));
      return cards.slice(0, 60);
    }
    return [];
  }

  function extractSingleCardItem(channel, cardEl, networkSearchMap = null) {
    if (channel === 'Shopee') return extractShopeeCard(cardEl, networkSearchMap);
    if (channel === 'Tokopedia') return extractTokopediaCard(cardEl, networkSearchMap);
    if (channel === 'TikTok Shop') return extractTikTokCard(cardEl);
    if (channel === 'Lazada') return extractLazadaCard(cardEl);
    if (channel === 'Blibli') return extractBlibliCard(cardEl);
    return null;
  }

  // =========================================================================
  // STRUCTURED STATE PARSERS (SHOPEE / TOKOPEDIA / TIKTOK / LAZADA / BLIBLI)
  // =========================================================================

  function extractFromShopeeRawItem(itemObj, shopObj, productUrl) {
    if (!itemObj && !shopObj) return null;
    const out = {};
    if (itemObj) {
      out.title = CLEAN_TEXT(itemObj.name || itemObj.title || '', 220);
      out.brand = CLEAN_TEXT(itemObj.brand || '', 80);
      out.sku = CLEAN_TEXT(itemObj.item_sku || itemObj.sku || itemObj.itemid || '', 80);
      out.description = CLEAN_TEXT(itemObj.description || itemObj.rich_text_description || '', 2500);
      out.shopCity = findCityFromText(itemObj.shop_location || '');
      if (itemObj.weight) {
        const w = Number(itemObj.weight);
        if (w > 0) out.weightText = `${w} gr`;
      }
      const sold = Number(itemObj.historical_sold || itemObj.sold || 0);
      if (sold > 0) {
        out.soldCount = sold;
        out.soldText = `${sold.toLocaleString('id-ID')} terjual`;
      }
      const explicitStock = itemObj.stock !== undefined ? Number(itemObj.stock) : itemObj.normal_stock !== undefined ? Number(itemObj.normal_stock) : undefined;
      if (explicitStock !== undefined && Number.isFinite(explicitStock)) {
        out.stock = explicitStock;
      }
      if (itemObj.item_rating) {
        const r = Number(itemObj.item_rating.rating_star || 0);
        if (r > 0) out.rating = Number(r.toFixed(1));
        const rc = Array.isArray(itemObj.item_rating.rating_count)
          ? Number(itemObj.item_rating.rating_count[0] || 0)
          : Number(itemObj.item_rating.total_rating_count || 0);
        if (rc > 0) out.reviewCount = rc;
      }
      if (Array.isArray(itemObj.categories) && itemObj.categories.length > 0) {
        out.category = itemObj.categories
          .map((c) => CLEAN_TEXT(c.display_name || c.name || '', 50))
          .filter(Boolean)
          .join(' > ');
      }
      if (Array.isArray(itemObj.attributes) && itemObj.attributes.length > 0) {
        out.specifications = itemObj.attributes
          .map((a) => ({
            label: CLEAN_TEXT(a.name || a.label || '', 60),
            value: CLEAN_TEXT(a.value || '', 150),
          }))
          .filter((a) => a.label && a.value);
        for (const sp of out.specifications) {
          if (!out.brand && /^merek|brand$/i.test(sp.label) && sp.value !== '-') {
            out.brand = CLEAN_TEXT(sp.value, 80);
          }
          if (!out.weightText && /^berat/i.test(sp.label)) {
            out.weightText = CLEAN_TEXT(sp.value, 40);
          }
        }
      }
      if (Array.isArray(itemObj.images) && itemObj.images.length > 0) {
        out.images = dedupeImages(itemObj.images.map(shopeeImgUrl));
        out.imageUrl = out.images[0] || '';
      } else if (itemObj.image) {
        out.imageUrl = shopeeImgUrl(itemObj.image);
      }

      if (itemObj.shop_name) {
        out.shopName = cleanShopName(itemObj.shop_name);
      }
      if (itemObj.is_official_shop) out.shopBadge = 'Shopee Mall';
      else if (itemObj.is_preferred_plus_seller) out.shopBadge = 'Star+';
      else if (itemObj.is_shopee_verified) out.shopBadge = 'Star';

      const tierImageMap = new Map();
      if (Array.isArray(itemObj.tier_variations)) {
        out.variantGroups = itemObj.tier_variations
          .map((tv) => {
            const groupName = CLEAN_TEXT(tv.name || '', 60);
            const opts = Array.isArray(tv.options) ? tv.options.map((o) => CLEAN_TEXT(o, 60)).filter(Boolean) : [];
            if (Array.isArray(tv.images) && opts.length > 0) {
              opts.forEach((optName, idx) => {
                if (tv.images[idx]) tierImageMap.set(optName, shopeeImgUrl(tv.images[idx]));
              });
            }
            return groupName && opts.length > 0 ? { name: groupName, options: opts } : null;
          })
          .filter(Boolean);
      }

      if (Array.isArray(itemObj.models) && itemObj.models.length > 0) {
        const models = itemObj.models
          .filter((m) => m && (m.name || m.extinfo))
          .map((m) => {
            const mName = CLEAN_TEXT(m.name || '', 100);
            const firstPart = mName.split(',')[0]?.trim();
            const vPrice = parseShopeeApiPrice(m.price);
            const vOrig = parseShopeeApiPrice(m.price_before_discount);
            const vImg =
              (m.extinfo && m.extinfo.tier_index && itemObj.tier_variations?.[0]?.images?.[m.extinfo.tier_index[0]]
                ? shopeeImgUrl(itemObj.tier_variations[0].images[m.extinfo.tier_index[0]])
                : '') ||
              tierImageMap.get(firstPart) ||
              '';
            return {
              name: mName,
              sku: CLEAN_TEXT((m.extinfo && m.extinfo.seller_sku) || m.modelid || '', 80),
              attributes:
                out.variantGroups && out.variantGroups.length > 0
                  ? mName
                      .split(',')
                      .map((val, idx) =>
                        out.variantGroups[idx]
                          ? `${out.variantGroups[idx].name}: ${val.trim()}`
                          : val.trim()
                      )
                      .join(' · ')
                  : mName,
              price: vPrice,
              originalPrice: vOrig > vPrice ? vOrig : undefined,
              stock: m.stock !== undefined ? Number(m.stock) : m.normal_stock !== undefined ? Number(m.normal_stock) : undefined,
              imageUrl: vImg,
            };
          });
        out.variants = dedupeVariants(models);
      } else if (out.variantGroups && out.variantGroups.length > 0) {
        const flat = [];
        out.variantGroups.forEach((g) => {
          g.options.forEach((opt) => {
            flat.push({
              name: opt,
              attributes: `${g.name}: ${opt}`,
              imageUrl: tierImageMap.get(opt) || '',
            });
          });
        });
        out.variants = dedupeVariants(flat);
      }

      const pMin = parseShopeeApiPrice(itemObj.price_min || itemObj.price);
      const pMax = parseShopeeApiPrice(itemObj.price_max || itemObj.price);
      const pOrig = parseShopeeApiPrice(itemObj.price_before_discount);
      if (pMin > 0) {
        out.price = pMax > pMin ? `${formatRupiah(pMin)} - ${formatRupiah(pMax)}` : formatRupiah(pMin);
        out.priceMin = pMin;
        out.priceMax = pMax > 0 ? pMax : pMin;
      }
      if (pOrig > pMin) out.originalPrice = formatRupiah(pOrig);
    }

    if (shopObj) {
      const sName = cleanShopName(shopObj.name || shopObj.shop_name || '');
      if (sName) out.shopName = sName;
      const username = CLEAN_TEXT(shopObj.username || (shopObj.account && shopObj.account.username) || '', 80);
      if (username) {
        out.shopHandle = username;
        out.shopUrl = `https://shopee.co.id/${username}`;
      } else if (shopObj.shopid) {
        out.shopUrl = `https://shopee.co.id/shop/${shopObj.shopid}`;
      }
      if (!out.shopCity && shopObj.place) {
        out.shopCity = findCityFromText(shopObj.place) || CLEAN_TEXT(shopObj.place, 60);
      }
      if (shopObj.is_official_shop) out.shopBadge = 'Shopee Mall';
      else if (shopObj.is_preferred_plus_seller) out.shopBadge = 'Star+';
      else if (shopObj.is_shopee_verified) out.shopBadge = 'Star';
      if (shopObj.rating_star) out.shopRating = Number(Number(shopObj.rating_star).toFixed(1));
      if (shopObj.follower_count) {
        out.shopFollowers = Number(shopObj.follower_count).toLocaleString('id-ID');
      }
    } else if (productUrl && !out.shopUrl) {
      const m = productUrl.match(/-i\.(\d+)\.(\d+)/);
      if (m?.[1]) out.shopUrl = `https://shopee.co.id/shop/${m[1]}`;
    }

    return out;
  }

  function extractFromTokopediaApolloLayout(layoutObj, apolloCache, productUrl) {
    if (!layoutObj && !apolloCache) return null;
    const out = {};
    const keys = apolloCache ? Object.keys(apolloCache) : [];

    let resolvedLayout = layoutObj;
    if (!resolvedLayout && apolloCache) {
      for (const k of keys) {
        const val = apolloCache[k];
        if (!val || typeof val !== 'object') continue;
        if (val.basicInfo || (val.components && Array.isArray(val.components))) {
          resolvedLayout = val;
          break;
        }
      }
      if (!resolvedLayout && apolloCache.ROOT_QUERY && typeof apolloCache.ROOT_QUERY === 'object') {
        for (const rk of Object.keys(apolloCache.ROOT_QUERY)) {
          if (rk.includes('pdpGetLayout')) {
            const val = apolloCache.ROOT_QUERY[rk];
            if (val && typeof val === 'object') {
              resolvedLayout = val;
              break;
            }
          }
        }
      }
    }

    const resolveRef = (maybeRef) => {
      if (!maybeRef || typeof maybeRef !== 'object' || !apolloCache) return maybeRef;
      if (maybeRef.__ref && apolloCache[maybeRef.__ref]) return apolloCache[maybeRef.__ref];
      if (maybeRef.id && apolloCache[maybeRef.id]) return apolloCache[maybeRef.id];
      return maybeRef;
    };

    if (resolvedLayout) {
      const basic = resolveRef(resolvedLayout.basicInfo) || {};
      if (basic.alias || basic.shopName || basic.id) {
        if (basic.shopName) out.shopName = cleanShopName(basic.shopName);
        if (basic.weight) out.weightText = `${basic.weight} ${basic.weightUnit || 'gr'}`;
        if (basic.category && basic.category.detail) {
          out.category = basic.category.detail.map((d) => d.name).filter(Boolean).join(' > ');
        }
        if (basic.txStats && basic.txStats.countSold) {
          out.soldCount = Number(basic.txStats.countSold);
          out.soldText = `${out.soldCount.toLocaleString('id-ID')} terjual`;
        }
        if (basic.stats && basic.stats.rating) out.rating = Number(basic.stats.rating);
        if (basic.stats && basic.stats.countReview) out.reviewCount = Number(basic.stats.countReview);
      }

      const components = Array.isArray(resolvedLayout.components) ? resolvedLayout.components : [];
      for (const compRef of components) {
        const comp = resolveRef(compRef);
        if (!comp || !Array.isArray(comp.data)) continue;
        for (const dRef of comp.data) {
          const d = resolveRef(dRef);
          if (!d || typeof d !== 'object') continue;

          if (d.name && !out.title) out.title = CLEAN_TEXT(d.name, 220);
          if (d.price && d.price.value && !out.price) {
            out.price = formatRupiah(d.price.value);
            if (d.price.slashPriceFmt) out.originalPrice = parsePriceText(d.price.slashPriceFmt);
          }
          if (d.stock && d.stock.value !== undefined && out.stock === undefined) {
            out.stock = Number(d.stock.value);
          }
          if (Array.isArray(d.media) && d.media.length > 0 && !out.images) {
            out.images = dedupeImages(d.media.map((m) => m.urlOriginal || m.URLOriginal || m.urlThumbnail));
            out.imageUrl = out.images[0] || '';
          }
          if (Array.isArray(d.content) && d.content.length > 0) {
            const specs = [];
            for (const row of d.content) {
              const r = resolveRef(row);
              if (!r) continue;
              if (r.title === 'Deskripsi' || /deskripsi/i.test(r.title || '')) {
                out.description = CLEAN_TEXT(r.subtitle || '', 2500);
              } else if (r.title && r.subtitle) {
                specs.push({ label: CLEAN_TEXT(r.title, 60), value: CLEAN_TEXT(r.subtitle, 160) });
                if (/merek|brand/i.test(r.title) && !out.brand) out.brand = CLEAN_TEXT(r.subtitle, 80);
                if (/berat/i.test(r.title) && !out.weightText) out.weightText = CLEAN_TEXT(r.subtitle, 40);
              }
            }
            if (specs.length > 0) out.specifications = specs;
          }

          if (Array.isArray(d.variants) && Array.isArray(d.children)) {
            const groups = [];
            const optionLookup = new Map();
            for (const vg of d.variants) {
              const g = resolveRef(vg);
              if (!g || !Array.isArray(g.option)) continue;
              const opts = [];
              for (const oRef of g.option) {
                const o = resolveRef(oRef);
                if (o && o.value) {
                  opts.push(CLEAN_TEXT(o.value, 60));
                  if (o.productVariantOptionID) {
                    optionLookup.set(String(o.productVariantOptionID), {
                      group: CLEAN_TEXT(g.name || '', 50),
                      value: CLEAN_TEXT(o.value, 60),
                      img: o.picture && (o.picture.urlOriginal || o.picture.url100),
                    });
                  }
                }
              }
              if (g.name && opts.length > 0) groups.push({ name: CLEAN_TEXT(g.name, 50), options: opts });
            }
            if (groups.length > 0) out.variantGroups = groups;

            const vList = [];
            for (const cRef of d.children) {
              const c = resolveRef(cRef);
              if (!c) continue;
              const optIds = Array.isArray(c.optionID) ? c.optionID : [];
              const optEntries = optIds.map((id) => optionLookup.get(String(id))).filter(Boolean);
              const vName =
                optEntries.map((e) => e.value).join(', ') ||
                CLEAN_TEXT(c.optionName ? c.optionName.join(', ') : c.productName || '', 100);
              const vImg = optEntries.find((e) => e.img)?.img || (c.picture && c.picture.urlOriginal) || '';
              if (vName) {
                vList.push({
                  name: vName,
                  sku: CLEAN_TEXT(c.sku || c.productID || '', 80),
                  attributes: optEntries.map((e) => `${e.group}: ${e.value}`).join(' · ') || vName,
                  price: Number((c.price && c.price.price) || c.price || 0),
                  stock: c.stock && c.stock.stock !== undefined ? Number(c.stock.stock) : undefined,
                  imageUrl: vImg,
                });
              }
            }
            if (vList.length > 0) out.variants = dedupeVariants(vList);
          }

          if (d.shopInfo || d.shopName || d.shopCore) {
            const si = resolveRef(d.shopInfo || d);
            const sc = resolveRef(si.shopCore || si);
            if (sc && sc.name) out.shopName = cleanShopName(sc.name);
            if (sc && sc.domain) {
              out.shopHandle = CLEAN_TEXT(sc.domain, 80);
              out.shopUrl = `https://www.tokopedia.com/${out.shopHandle}`;
            }
            if (si.location) out.shopCity = findCityFromText(si.location) || CLEAN_TEXT(si.location, 60);
            if (si.badgeOS || /official/i.test(String(si.shopType || ''))) out.shopBadge = 'Official Store';
            else if (si.isPM || /power/i.test(String(si.shopType || ''))) out.shopBadge = 'Power Merchant';
            if (si.shopRating || (si.favoriteData && si.favoriteData.totalFavorite)) {
              if (si.shopRating) out.shopRating = Number(Number(si.shopRating).toFixed(1));
              if (si.favoriteData && si.favoriteData.totalFavorite) {
                out.shopFollowers = Number(si.favoriteData.totalFavorite).toLocaleString('id-ID');
              }
            }
          }
        }
      }
    }

    if (!out.shopName && apolloCache) {
      for (const k of keys) {
        if (k.startsWith('ShopInfoCore') || k.startsWith('pdpShopInfo')) {
          const val = apolloCache[k];
          if (val && val.name) {
            out.shopName = cleanShopName(val.name);
            if (val.domain) {
              out.shopHandle = CLEAN_TEXT(val.domain, 80);
              out.shopUrl = `https://www.tokopedia.com/${out.shopHandle}`;
            }
            break;
          }
        }
      }
    }

    if (!out.shopUrl && productUrl) {
      try {
        const segs = new URL(productUrl).pathname.split('/').filter(Boolean);
        if (segs.length >= 2) {
          out.shopHandle = out.shopHandle || segs[0];
          out.shopUrl = `https://www.tokopedia.com/${segs[0]}`;
        }
      } catch {
        // ignore
      }
    }

    return Object.keys(out).length > 0 ? out : null;
  }

  function extractFromLazadaModuleData(mod) {
    const fields =
      (mod && mod.data && mod.data.root && mod.data.root.fields) ||
      (mod && mod.root && mod.root.fields) ||
      null;
    if (!fields) return null;

    const out = {};
    if (fields.product) {
      out.title = CLEAN_TEXT(fields.product.title || '', 220);
      out.brand = CLEAN_TEXT((fields.product.brand && fields.product.brand.name) || '', 80);
      out.description = CLEAN_TEXT(fields.product.desc || '', 2500);
      if (fields.product.rating && fields.product.rating.score) {
        out.rating = Number(fields.product.rating.score);
      }
      if (fields.product.rating && fields.product.rating.total) {
        out.reviewCount = Number(fields.product.rating.total);
      }
    }

    if (fields.seller) {
      out.shopName = cleanShopName(fields.seller.name || '');
      if (fields.seller.url) out.shopUrl = SAFE_URL(fields.seller.url);
      if (fields.seller.isMall || /lazmall/i.test(fields.seller.badge || '')) out.shopBadge = 'LazMall';
      if (fields.seller.positiveSellerRating) {
        const pct = parseFloat(String(fields.seller.positiveSellerRating));
        if (pct > 0 && pct <= 100) out.shopRating = Number((pct / 20).toFixed(1));
      }
    }

    if (fields.skuGalleries && typeof fields.skuGalleries === 'object') {
      const imgs = [];
      Object.values(fields.skuGalleries).forEach((arr) => {
        if (Array.isArray(arr)) {
          arr.forEach((g) => {
            if (g && g.src) imgs.push(g.src);
          });
        }
      });
      if (imgs.length > 0) {
        out.images = dedupeImages(imgs);
        out.imageUrl = out.images[0] || '';
      }
    }

    const propValueMap = new Map();
    const groups = [];
    if (fields.productOption && fields.productOption.skuBase && Array.isArray(fields.productOption.skuBase.properties)) {
      for (const prop of fields.productOption.skuBase.properties) {
        const gName = CLEAN_TEXT(prop.name || '', 50);
        const opts = [];
        for (const v of prop.values || []) {
          const valName = CLEAN_TEXT(v.name || '', 60);
          if (valName) {
            opts.push(valName);
            propValueMap.set(`${prop.pid}:${v.vid}`, { group: gName, value: valName, img: v.image || '' });
          }
        }
        if (gName && opts.length > 0) groups.push({ name: gName, options: opts });
      }
    }
    if (groups.length > 0) out.variantGroups = groups;

    if (fields.skuInfos && typeof fields.skuInfos === 'object') {
      const variants = [];
      for (const [skuId, info] of Object.entries(fields.skuInfos)) {
        if (skuId === '0' || !info || typeof info !== 'object') continue;
        const propTokens = String(info.propPath || '').split(';').filter(Boolean);
        const mapped = propTokens.map((t) => propValueMap.get(t)).filter(Boolean);
        const vName = mapped.map((m) => m.value).join(', ') || CLEAN_TEXT(info.skuTitle || skuId, 80);
        const vPrice = Number((info.price && info.price.salePrice && info.price.salePrice.value) || 0);
        const vOrig = Number((info.price && info.price.originalPrice && info.price.originalPrice.value) || 0);
        variants.push({
          name: vName,
          sku: skuId,
          attributes: mapped.map((m) => `${m.group}: ${m.value}`).join(' · ') || vName,
          price: vPrice,
          originalPrice: vOrig > vPrice ? vOrig : undefined,
          stock: info.stock !== undefined ? Number(info.stock) : undefined,
          imageUrl: mapped.find((m) => m.img)?.img || info.image || '',
        });
      }
      if (variants.length > 0) out.variants = dedupeVariants(variants);
    }

    if (fields.specifications && typeof fields.specifications === 'object') {
      const specs = [];
      Object.values(fields.specifications).forEach((box) => {
        if (box && box.features && typeof box.features === 'object') {
          Object.entries(box.features).forEach(([k, v]) => {
            specs.push({ label: CLEAN_TEXT(k, 60), value: CLEAN_TEXT(v, 160) });
          });
        }
      });
      if (specs.length > 0) out.specifications = specs;
    }

    return Object.keys(out).length > 0 ? out : null;
  }

  function extractFromDeepJsonSearch(rootObj) {
    if (!rootObj || typeof rootObj !== 'object') return null;
    const out = {};
    const visited = new Set();
    const queue = [rootObj];
    let steps = 0;

    while (queue.length > 0 && steps < 1200) {
      const cur = queue.shift();
      steps += 1;
      if (!cur || typeof cur !== 'object' || visited.has(cur)) continue;
      visited.add(cur);

      if (!out.shopName) {
        const candidateSeller = cur.seller || cur.sellerInfo || cur.shopInfo || cur.merchant || cur.shop;
        if (candidateSeller && typeof candidateSeller === 'object') {
          const nm = cleanShopName(candidateSeller.name || candidateSeller.shopName || candidateSeller.merchantName || '');
          if (nm) {
            out.shopName = nm;
            if (candidateSeller.url || candidateSeller.shopUrl) {
              out.shopUrl = SAFE_URL(candidateSeller.url || candidateSeller.shopUrl);
            }
            if (candidateSeller.city || candidateSeller.location) {
              out.shopCity = findCityFromText(candidateSeller.city || candidateSeller.location) || CLEAN_TEXT(candidateSeller.city || candidateSeller.location, 60);
            }
            if (candidateSeller.rating) out.shopRating = Number(Number(candidateSeller.rating).toFixed(1));
          }
        }
      }

      if (!out.variants && Array.isArray(cur.skus || cur.sku_list || cur.variants) && (cur.skus || cur.sku_list || cur.variants).length > 0) {
        const rawList = cur.skus || cur.sku_list || cur.variants;
        const mapped = rawList
          .map((s) => {
            if (!s || typeof s !== 'object') return null;
            const props = Array.isArray(s.sku_sale_props)
              ? s.sku_sale_props.map((p) => p.prop_value_name || p.value).filter(Boolean).join(', ')
              : '';
            const vName = CLEAN_TEXT(props || s.name || s.title || s.skuName || '', 100);
            if (!vName) return null;
            const pObj = s.price || {};
            const priceVal = Number(pObj.sale_price_decimal || pObj.real_price || pObj.offerPrice || pObj.salePrice || s.price || 0);
            return {
              name: vName,
              sku: CLEAN_TEXT(s.sku_id || s.sku || s.itemSku || '', 80),
              attributes: props || vName,
              price: priceVal > 0 ? priceVal : undefined,
              stock: s.stock !== undefined ? Number(s.stock) : s.quantity !== undefined ? Number(s.quantity) : undefined,
              imageUrl: s.img || s.imageUrl || (s.image && s.image.url_list && s.image.url_list[0]) || '',
            };
          })
          .filter(Boolean);
        if (mapped.length > 0) out.variants = dedupeVariants(mapped);
      }

      if (!out.variantGroups && Array.isArray(cur.sale_props) && cur.sale_props.length > 0) {
        const groups = cur.sale_props
          .map((sp) => {
            const gName = CLEAN_TEXT(sp.prop_name || sp.name || '', 50);
            const opts = Array.isArray(sp.sale_prop_values)
              ? sp.sale_prop_values.map((v) => CLEAN_TEXT(v.prop_value || v.value || '', 60)).filter(Boolean)
              : [];
            return gName && opts.length > 0 ? { name: gName, options: opts } : null;
          })
          .filter(Boolean);
        if (groups.length > 0) out.variantGroups = groups;
      }

      if (!out.title && typeof cur.productName === 'string') out.title = CLEAN_TEXT(cur.productName, 220);
      if (!out.brand && typeof cur.brandName === 'string') out.brand = CLEAN_TEXT(cur.brandName, 80);
      if (!out.weightText && (cur.weight || cur.productWeight)) {
        out.weightText = typeof cur.weight === 'number' ? `${cur.weight} gr` : CLEAN_TEXT(cur.weight || cur.productWeight, 40);
      }
      if (!out.description && typeof cur.description === 'string' && cur.description.length > 30) {
        out.description = CLEAN_TEXT(cur.description, 2500);
      }

      if (Array.isArray(cur)) {
        for (let i = 0; i < Math.min(cur.length, 25); i += 1) queue.push(cur[i]);
      } else {
        const ks = Object.keys(cur);
        for (let i = 0; i < Math.min(ks.length, 40); i += 1) queue.push(cur[ks[i]]);
      }
    }

    return Object.keys(out).length > 0 ? out : null;
  }

  // =========================================================================
  // RESILIENT SEMANTIC DOM EXTRACTORS (PDP)
  // =========================================================================

  function extractDomReviewHighlights(doc = document) {
    const selectors = [
      '.shopee-product-rating__content',
      '[class*="product-rating__content"]',
      '[data-testid="lblItemUlasan"]',
      '[data-testid*="review-content"]',
      '.item-reviews .content',
    ];
    const snippets = [];
    for (const sel of selectors) {
      const nodes = Array.from(doc.querySelectorAll(sel));
      for (const n of nodes.slice(0, 6)) {
        const txt = CLEAN_TEXT(n.textContent, 120);
        if (txt && txt.length >= 12 && !snippets.includes(txt)) {
          snippets.push(txt);
        }
        if (snippets.length >= 4) break;
      }
      if (snippets.length >= 4) break;
    }
    return snippets.length > 0 ? snippets.join(' | ').slice(0, 500) : '';
  }

  function extractShopeeShopFromDom(doc = document) {
    let shopName = '';
    let shopUrl = '';
    let shopHandle = '';
    let shopBadge = '';

    const anchors = Array.from(doc.querySelectorAll('a[href^="/"], a[href*="shopee.co.id/"]'));
    const visitShopAnchor = anchors.find((a) => {
      const txt = CLEAN_TEXT(a.textContent, 60).toLowerCase();
      const href = a.getAttribute('href') || '';
      return (
        /(kunjungi toko|lihat toko|visit shop)/i.test(txt) &&
        !/-i\.\d+\.\d+/.test(href) &&
        !/\/product\//.test(href)
      );
    });

    if (visitShopAnchor) {
      shopUrl = SAFE_URL(visitShopAnchor.getAttribute('href') || '');
      if (shopUrl) {
        try {
          const segs = new URL(shopUrl).pathname.split('/').filter(Boolean);
          if (segs[0] && segs[0] !== 'shop') shopHandle = segs[0];
        } catch {
          // ignore
        }
      }

      let container = visitShopAnchor.parentElement;
      for (let i = 0; i < 6 && container; i += 1) {
        const containerText = CLEAN_TEXT(container.innerText || container.textContent, 600);
        if (/penilaian|produk|bergabung|aktif|pengikut/i.test(containerText)) break;
        container = container.parentElement;
      }

      if (container) {
        const cText = CLEAN_TEXT(container.innerText || container.textContent, 600);
        if (/shopee mall|\bmall\b/i.test(cText)) shopBadge = 'Shopee Mall';
        else if (/star\+/i.test(cText)) shopBadge = 'Star+';
        else if (/\bstar\b/i.test(cText)) shopBadge = 'Star';

        const lines = (container.innerText || '')
          .split('\n')
          .map((l) => CLEAN_TEXT(l, 100))
          .filter(Boolean);
        for (const line of lines) {
          if (
            /^(chat sekarang|kunjungi toko|lihat toko|mall|shopee mall|star\+?|\d|aktif|online|penilaian|persentase|produk|bergabung|pengikut)/i.test(line)
          ) {
            continue;
          }
          if (line.length >= 2 && line.length <= 70 && !isGenericShopName(line)) {
            shopName = line;
            break;
          }
        }
      }
    }

    if (!shopName) {
      shopName = cleanShopName(
        firstText(['.VlDReK', '[class*="page-product__shop"] [class*="name"]', '[data-sqe="shop"]'], doc)
      );
    }

    return { shopName, shopUrl, shopHandle, shopBadge };
  }

  function extractShopeeDomDetails(doc = document) {
    const shopInfo = extractShopeeShopFromDom(doc);
    const bodyText = CLEAN_TEXT(doc.body ? doc.body.innerText : '', 10000);

    const variantGroups = [];
    const variants = [];
    const seenButtons = new Set();

    const skipBtnRegex = /^(beli sekarang|masukkan keranjang|chat sekarang|kunjungi toko|lihat toko|bagikan|favorit|laporkan|pilih|cek ongkir|voucher|\+|-|\d+)$/i;
    const radioGroups = Array.from(doc.querySelectorAll('[role="radiogroup"]'));
    for (const rg of radioGroups) {
      const parent = rg.parentElement;
      let groupLabel = '';
      if (parent) {
        const labelEl = Array.from(parent.children).find((c) => c !== rg && CLEAN_TEXT(c.textContent, 40).length > 0 && CLEAN_TEXT(c.textContent, 40).length <= 35);
        if (labelEl) groupLabel = CLEAN_TEXT(labelEl.textContent, 40).replace(/:$/, '');
      }
      const btns = Array.from(rg.querySelectorAll('button, [role="radio"]'));
      const opts = [];
      for (const b of btns) {
        const txt = CLEAN_TEXT(b.getAttribute('aria-label') || b.textContent, 60);
        if (!txt || skipBtnRegex.test(txt)) continue;
        seenButtons.add(b);
        opts.push(txt);
        const img = b.querySelector('img[src]');
        const isDisabled = b.disabled || b.getAttribute('aria-disabled') === 'true' || /disabled/i.test(b.className || '');
        variants.push({
          name: txt,
          attributes: groupLabel ? `${groupLabel}: ${txt}` : txt,
          ...(isDisabled ? { stock: 0 } : {}),
          ...(img ? { imageUrl: SAFE_URL(img.getAttribute('src')) } : {}),
        });
      }
      if (groupLabel && opts.length > 0) {
        variantGroups.push({ name: groupLabel, options: opts });
      }
    }

    if (variants.length === 0) {
      const legacyBtns = Array.from(doc.querySelectorAll('button.product-variation, [class*="product-briefing"] button[aria-label]'));
      for (const b of legacyBtns) {
        if (seenButtons.has(b)) continue;
        const txt = CLEAN_TEXT(b.getAttribute('aria-label') || b.textContent, 60);
        if (!txt || txt.length > 45 || skipBtnRegex.test(txt)) continue;
        const img = b.querySelector('img[src]');
        const isDisabled = b.disabled || b.getAttribute('aria-disabled') === 'true';
        variants.push({
          name: txt,
          ...(isDisabled ? { stock: 0 } : {}),
          ...(img ? { imageUrl: SAFE_URL(img.getAttribute('src')) } : {}),
        });
      }
    }

    const specifications = [];
    let description = '';
    let brand = '';
    let weightText = '';
    let specCity = '';
    let specStock = '';

    const headings = Array.from(doc.querySelectorAll('h2, h3, div'));
    const specHeading = headings.find((el) => el.children.length === 0 && /^spesifikasi produk$/i.test(CLEAN_TEXT(el.textContent, 40)));
    if (specHeading && specHeading.parentElement) {
      const specBox = specHeading.parentElement;
      const rows = Array.from(specBox.querySelectorAll('div')).filter((d) => d.children.length === 2);
      for (const row of rows.slice(0, 20)) {
        const label = CLEAN_TEXT(row.children[0].textContent, 60);
        const value = CLEAN_TEXT(row.children[1].textContent, 160);
        if (!label || !value || label === value || label.length > 40) continue;
        specifications.push({ label, value });
        if (/^merek$/i.test(label) && value !== '-') brand = value;
        if (/^berat/i.test(label)) weightText = value;
        if (/^dikirim dari$/i.test(label)) specCity = findCityFromText(value) || value;
        if (/^stok$/i.test(label)) specStock = value.replace(/\D/g, '');
      }
    }

    const descHeading = headings.find((el) => el.children.length === 0 && /^deskripsi produk$/i.test(CLEAN_TEXT(el.textContent, 40)));
    if (descHeading && descHeading.parentElement) {
      const rawDesc = CLEAN_TEXT(descHeading.parentElement.innerText || descHeading.parentElement.textContent, 2500);
      description = rawDesc.replace(/^deskripsi produk\s*/i, '').trim();
    }

    const galleryImgs = dedupeImages(
      Array.from(doc.querySelectorAll('[class*="product-briefing"] img[src], img[src*="susercontent.com/file/"]'))
        .map((img) => shopeeImgUrl(img.getAttribute('src') || ''))
    );

    const catLinks = Array.from(doc.querySelectorAll('a[href*="-cat."]'))
      .map((a) => CLEAN_TEXT(a.textContent, 50))
      .filter((t) => t && !/^shopee$/i.test(t));

    return {
      ...shopInfo,
      variants: dedupeVariants(variants),
      variantGroups,
      specifications,
      description,
      brand,
      weightText,
      shopCity: specCity || findCityFromText(bodyText),
      stock: specStock,
      images: galleryImgs,
      category: catLinks.join(' > '),
      reviewHighlights: extractDomReviewHighlights(doc),
    };
  }

  function mergeFieldPreferRich(base, patch) {
    if (!patch || typeof patch !== 'object') return base;
    const out = { ...base };
    if (!out.title && patch.title) out.title = patch.title;
    if (!out.price && patch.price) out.price = patch.price;
    if (!out.originalPrice && patch.originalPrice) out.originalPrice = patch.originalPrice;
    if (patch.priceMin && !out.priceMin) out.priceMin = patch.priceMin;
    if (patch.priceMax && !out.priceMax) out.priceMax = patch.priceMax;
    if (!out.soldText && patch.soldText) out.soldText = patch.soldText;
    if (patch.soldCount && (!out.soldCount || patch.soldCount > out.soldCount)) out.soldCount = patch.soldCount;
    if (!out.rating && patch.rating) out.rating = patch.rating;
    if (patch.reviewCount && (!out.reviewCount || patch.reviewCount > out.reviewCount)) out.reviewCount = patch.reviewCount;
    if (out.stock === undefined || out.stock === '') {
      if (patch.stock !== undefined && patch.stock !== '') out.stock = patch.stock;
    }
    if (!out.weightText && patch.weightText) out.weightText = patch.weightText;
    if (!out.category && patch.category) out.category = patch.category;
    if (!out.brand && patch.brand) out.brand = patch.brand;
    if (!out.sku && patch.sku) out.sku = patch.sku;
    if ((!out.description || (patch.description && patch.description.length > out.description.length)) && patch.description) {
      out.description = patch.description;
    }
    if ((!out.reviewHighlights || (patch.reviewHighlights && patch.reviewHighlights.length > out.reviewHighlights.length)) && patch.reviewHighlights) {
      out.reviewHighlights = patch.reviewHighlights;
    }
    if (!out.shopName && patch.shopName && !isGenericShopName(patch.shopName)) out.shopName = patch.shopName;
    if (!out.shopHandle && patch.shopHandle) out.shopHandle = patch.shopHandle;
    if (!out.shopUrl && patch.shopUrl) out.shopUrl = patch.shopUrl;
    if (!out.shopBadge && patch.shopBadge) out.shopBadge = patch.shopBadge;
    if ((!out.shopCity || out.shopCity === 'Indonesia') && patch.shopCity) out.shopCity = patch.shopCity;
    if (!out.shopRating && patch.shopRating) out.shopRating = patch.shopRating;
    if (!out.shopFollowers && patch.shopFollowers) out.shopFollowers = patch.shopFollowers;
    if (!out.imageUrl && patch.imageUrl) out.imageUrl = patch.imageUrl;
    if (Array.isArray(patch.images) && patch.images.length > (out.images ? out.images.length : 0)) {
      out.images = patch.images;
    }
    if (Array.isArray(patch.variants) && patch.variants.length > 0) {
      const existingHasPrice = Array.isArray(out.variants) && out.variants.some((v) => v.price > 0);
      const patchHasPrice = patch.variants.some((v) => v.price > 0);
      if (!out.variants || out.variants.length === 0 || (patchHasPrice && !existingHasPrice) || patch.variants.length > out.variants.length) {
        out.variants = patch.variants;
      }
    }
    if (Array.isArray(patch.variantGroups) && patch.variantGroups.length > (out.variantGroups ? out.variantGroups.length : 0)) {
      out.variantGroups = patch.variantGroups;
    }
    if (Array.isArray(patch.specifications) && patch.specifications.length > (out.specifications ? out.specifications.length : 0)) {
      out.specifications = patch.specifications;
    }
    return out;
  }

  function extractFromDocument(channel, doc, pageUrl, mainWorldState = null) {
    const { products: ldNodes, breadcrumbs } = extractJsonLdProducts(doc);
    const ld = ldNodes[0] || {};
    const ldOffersArr = Array.isArray(ld.offers) ? ld.offers : ld.offers ? [ld.offers] : [];
    const ldOffer = ldOffersArr[0] || {};
    const bodyText = CLEAN_TEXT(doc.body ? doc.body.innerText : '', 8000);
    const inlineState = parseInlineHydrationScripts(doc);
    const mergedState = {
      nextData: (mainWorldState && mainWorldState.nextData) || inlineState.nextData,
      apolloCache: (mainWorldState && mainWorldState.apolloCache) || inlineState.apolloCache,
      modernRouterData: (mainWorldState && mainWorldState.modernRouterData) || inlineState.modernRouterData,
      renderData: (mainWorldState && mainWorldState.renderData) || inlineState.renderData,
      lazadaModuleData: (mainWorldState && mainWorldState.lazadaModuleData) || inlineState.lazadaModuleData,
      initialState: mainWorldState && mainWorldState.initialState,
      reactProductState: mainWorldState && mainWorldState.reactProductState,
      networkCaptured: mainWorldState && mainWorldState.networkCaptured,
    };

    const ldImages = Array.isArray(ld.image) ? ld.image : ld.image ? [ld.image] : [];
    const ogImg = firstText(['meta[property="og:image"]'], doc);
    const ldBrand = ld.brand && typeof ld.brand === 'object' ? ld.brand.name : ld.brand;
    const ldSellerName = cleanShopName((ldOffer.seller && ldOffer.seller.name) || '');
    const ldSellerUrl = SAFE_URL((ldOffer.seller && ldOffer.seller.url) || '');

    let data = {
      channel,
      pageType: 'detail',
      title: CLEAN_TEXT(ld.name || '', 220),
      productUrl: pageUrl,
      imageUrl: SAFE_URL(ldImages[0] || ogImg),
      images: dedupeImages([...ldImages, ogImg]),
      category: CLEAN_TEXT(ld.category || breadcrumbs.join(' > '), 120),
      brand: CLEAN_TEXT(ldBrand || '', 80),
      sku: CLEAN_TEXT(ld.sku || '', 80),
      price: ldOffer.price
        ? formatRupiah(ldOffer.price)
        : ldOffer.lowPrice
          ? ldOffer.highPrice && Number(ldOffer.highPrice) > Number(ldOffer.lowPrice)
            ? `${formatRupiah(ldOffer.lowPrice)} - ${formatRupiah(ldOffer.highPrice)}`
            : formatRupiah(ldOffer.lowPrice)
          : '',
      originalPrice: '',
      soldText: '',
      rating: ld.aggregateRating && ld.aggregateRating.ratingValue ? Number(ld.aggregateRating.ratingValue) : undefined,
      reviewCount: ld.aggregateRating && ld.aggregateRating.reviewCount ? Number(ld.aggregateRating.reviewCount) : undefined,
      stock: '',
      weightText: '',
      variants:
        ldOffersArr.length > 1
          ? dedupeVariants(
              ldOffersArr
                .filter((o) => o && (o.name || o.sku))
                .map((o) => ({
                  name: CLEAN_TEXT(o.name || o.sku || '', 90),
                  sku: CLEAN_TEXT(o.sku || '', 60),
                  price: Number(o.price || 0),
                }))
            )
          : [],
      variantGroups: [],
      specifications: [],
      description: CLEAN_TEXT(ld.description || '', 2500),
      reviewHighlights: '',
      shopName: ldSellerName,
      shopUrl: ldSellerUrl,
      shopBadge: '',
      shopCity: '',
    };

    const net = mergedState.networkCaptured || null;

    // 1. Captured network payloads & hydration/memory state per marketplace
    if (channel === 'Shopee') {
      const m = String(pageUrl || '').match(/-i\.(\d+)\.(\d+)/) || String(pageUrl || '').match(/\/product\/(\d+)\/(\d+)/);
      const shopId = m ? m[1] : '';
      const itemId = m ? m[2] : '';

      if (net) {
        const netEntry =
          (shopId && itemId && net.detailsByKey && net.detailsByKey[`${shopId}.${itemId}`]) ||
          (itemId && net.detailsByKey && net.detailsByKey[itemId]) ||
          net.latestDetail;
        const netShop = (shopId && net.shopsByKey && net.shopsByKey[shopId]) || (netEntry && netEntry.shop) || null;
        if (netEntry && (netEntry.item || netShop)) {
          data = mergeFieldPreferRich(
            data,
            extractFromShopeeRawItem(netEntry.item, netShop, pageUrl)
          );
        }
        const netRating =
          (itemId && net.ratingsByKey && net.ratingsByKey[itemId]) ||
          (net.ratingsByKey && net.ratingsByKey.latest) ||
          null;
        if (netRating && netRating.summaryText) {
          data.reviewHighlights = netRating.summaryText;
        }
      }

      if (mergedState.reactProductState) {
        data = mergeFieldPreferRich(
          data,
          extractFromShopeeRawItem(
            mergedState.reactProductState.item,
            mergedState.reactProductState.shop,
            pageUrl
          )
        );
      }

      const nextProps = mergedState.nextData && mergedState.nextData.props && mergedState.nextData.props.pageProps;
      if (nextProps) {
        data = mergeFieldPreferRich(
          data,
          extractFromShopeeRawItem(nextProps.item || nextProps.product, nextProps.shop, pageUrl)
        );
      }
    } else if (channel === 'Tokopedia') {
      if (net && net.latestDetail && net.latestDetail.apolloLayout) {
        data = mergeFieldPreferRich(
          data,
          extractFromTokopediaApolloLayout(net.latestDetail.apolloLayout, mergedState.apolloCache, pageUrl)
        );
      }
      if (mergedState.apolloCache) {
        data = mergeFieldPreferRich(
          data,
          extractFromTokopediaApolloLayout(null, mergedState.apolloCache, pageUrl)
        );
      }
      if (net && net.ratingsByKey && net.ratingsByKey.latest && net.ratingsByKey.latest.summaryText) {
        data.reviewHighlights = net.ratingsByKey.latest.summaryText;
      }
    } else if (channel === 'Lazada') {
      if (mergedState.lazadaModuleData) {
        data = mergeFieldPreferRich(data, extractFromLazadaModuleData(mergedState.lazadaModuleData));
      }
      if (net && net.latestDetail && net.latestDetail.genericPayload) {
        data = mergeFieldPreferRich(data, extractFromLazadaModuleData(net.latestDetail.genericPayload));
        data = mergeFieldPreferRich(data, extractFromDeepJsonSearch(net.latestDetail.genericPayload));
      }
    } else {
      if (net && net.latestDetail && net.latestDetail.genericPayload) {
        data = mergeFieldPreferRich(data, extractFromDeepJsonSearch(net.latestDetail.genericPayload));
      }
      const candidateObj =
        mergedState.modernRouterData ||
        mergedState.renderData ||
        mergedState.nextData ||
        mergedState.initialState;
      if (candidateObj) {
        data = mergeFieldPreferRich(data, extractFromDeepJsonSearch(candidateObj));
      }
    }

    // 2. Semantic DOM extraction (handles live rendered page cleanly)
    if (channel === 'Shopee') {
      const domShopee = extractShopeeDomDetails(doc);
      data = mergeFieldPreferRich(data, {
        title: firstText(['h1', '[data-sqe="name"]', '[class*="product-briefing"] h1'], doc),
        price: parsePriceText(firstText(['.pqTWkA', '.G27FPf', '[class*="product-briefing"] [class*="price"]'], doc)),
        originalPrice: parsePriceText(firstText(['.Y3DvsN', '[class*="original-price"]'], doc)),
        soldText: findSoldText(firstText(['.e9sAa2', '.P3C5N3', '[class*="sold"]'], doc) || bodyText),
        ...domShopee,
      });
    } else if (channel === 'Tokopedia') {
      const domShopAnchor = doc.querySelector('[data-testid="lblPDPFooterShopName"] a, a[data-testid*="ShopName"]');
      const domShopHref = SAFE_URL(domShopAnchor ? domShopAnchor.getAttribute('href') : '');
      const tokVariants = Array.from(
        doc.querySelectorAll('[data-testid*="lblPDPProductVariant"] button, [data-testid*="Variant"] button')
      )
        .map((b) => ({
          name: CLEAN_TEXT(b.textContent, 70),
          ...(b.disabled || b.getAttribute('aria-disabled') === 'true' ? { stock: 0 } : {}),
        }))
        .filter((v) => v.name);

      data = mergeFieldPreferRich(data, {
        title: firstText(['[data-testid="lblPDPDetailProductName"]', 'h1'], doc),
        price: parsePriceText(firstText(['[data-testid="lblPDPDetailProductPrice"]', '.price'], doc)),
        originalPrice: parsePriceText(firstText(['[data-testid="lblPDPDetailOriginalPrice"]'], doc)),
        soldText: findSoldText(firstText(['[data-testid="lblPDPDetailProductSoldCounter"]'], doc) || bodyText),
        rating: findRatingValue(firstText(['[data-testid="lblPDPDetailProductRatingNumber"]'], doc)),
        reviewCount: Number((firstText(['[data-testid="lblPDPDetailProductRatingCounter"]'], doc) || '').replace(/\D/g, '')) || undefined,
        weightText: firstText(['[data-testid="lblPDPInfoWeight"]'], doc),
        description: firstText(['[data-testid="lblPDPDescriptionProduk"]'], doc),
        shopName: cleanShopName(
          firstText(['[data-testid="lblPDPFooterShopName"] h2', '[data-testid="lblPDPFooterShopName"]', '[data-testid*="ShopName"]'], doc)
        ),
        shopUrl: domShopHref,
        shopCity: findCityFromText(firstText(['[data-testid="lblPDPInfoShipment"]'], doc) || bodyText),
        variants: dedupeVariants(tokVariants),
        reviewHighlights: extractDomReviewHighlights(doc),
        shopBadge: /Official Store/i.test(bodyText)
          ? 'Official Store'
          : /Power Merchant/i.test(bodyText)
            ? 'Power Merchant'
            : '',
      });
    } else if (channel === 'TikTok Shop') {
      const shopAnchor = doc.querySelector('a[href*="/shop/"]');
      const ttVariants = Array.from(
        doc.querySelectorAll('[data-testid*="sku"] button, [data-testid*="variant"] button, [role="radiogroup"] button')
      )
        .map((b) => ({ name: CLEAN_TEXT(b.textContent, 70) }))
        .filter((v) => v.name && v.name.length <= 50);

      data = mergeFieldPreferRich(data, {
        title: firstText(['h1', '[data-testid*="pdp-product-title"]'], doc),
        price: parsePriceText(firstText(['[data-testid*="pdp-price"]', '[class*="price"]'], doc) || bodyText),
        soldText: findSoldText(bodyText),
        shopName: cleanShopName(
          firstText(['[data-testid*="shop-name"]', '[class*="seller-name"]', 'a[href*="/shop/"]'], doc)
        ),
        shopUrl: SAFE_URL(shopAnchor ? shopAnchor.getAttribute('href') : ''),
        shopCity: findCityFromText(bodyText),
        variants: dedupeVariants(ttVariants),
        reviewHighlights: extractDomReviewHighlights(doc),
        shopBadge: /\bMall\b/i.test(bodyText) ? 'Mall' : '',
      });
    } else if (channel === 'Lazada') {
      const lazShopAnchor = doc.querySelector('.seller-name__detail-name, .pdp-seller-info-pc a, a[href*="lazada.co.id/shop/"]');
      const lazVariants = Array.from(
        doc.querySelectorAll('.sku-prop-content .sku-variable-name-text, .sku-prop-content button, .sku-prop-content span[title]')
      )
        .map((el) => ({ name: CLEAN_TEXT(el.getAttribute('title') || el.textContent, 70) }))
        .filter((v) => v.name);
      const lazSpecs = Array.from(doc.querySelectorAll('.pdp-mod-specification .key-li'))
        .map((li) => ({
          label: CLEAN_TEXT(li.querySelector('.key-title')?.textContent || '', 60),
          value: CLEAN_TEXT(li.querySelector('.key-value')?.textContent || '', 150),
        }))
        .filter((s) => s.label && s.value);

      data = mergeFieldPreferRich(data, {
        title: firstText(['h1.pdp-mod-product-badge-title', 'h1'], doc),
        price: parsePriceText(firstText(['.pdp-price_type_normal', '.pdp-price'], doc)),
        originalPrice: parsePriceText(firstText(['.pdp-price_type_deleted'], doc)),
        soldText: findSoldText(bodyText),
        shopName: cleanShopName(lazShopAnchor ? lazShopAnchor.textContent : ''),
        shopUrl: SAFE_URL(lazShopAnchor ? lazShopAnchor.getAttribute('href') : ''),
        shopCity: findCityFromText(firstText(['.delivery__location', '.location__address'], doc) || bodyText),
        variants: dedupeVariants(lazVariants),
        specifications: lazSpecs,
        description: firstText(['.pdp-product-desc'], doc),
        reviewHighlights: extractDomReviewHighlights(doc),
        shopBadge: /LazMall/i.test(bodyText) ? 'LazMall' : '',
      });
    } else if (channel === 'Blibli') {
      const bliShopAnchor = doc.querySelector('a[href*="/merchant/"], .merchant-info__name, [class*="merchant-name"]');
      const bliVariants = Array.from(
        doc.querySelectorAll('[class*="variant"] button, [class*="variant-item"]')
      )
        .map((el) => ({ name: CLEAN_TEXT(el.textContent, 70) }))
        .filter((v) => v.name);

      data = mergeFieldPreferRich(data, {
        title: firstText(['h1', '.product-name', '[class*="product-title"]'], doc),
        price: parsePriceText(
          firstText(['.product-price__after-discount', '.product-price', '[class*="price"]'], doc) || bodyText
        ),
        originalPrice: parsePriceText(firstText(['.product-price__before-discount'], doc)),
        soldText: findSoldText(bodyText),
        shopName: cleanShopName(bliShopAnchor ? bliShopAnchor.textContent : ''),
        shopUrl: SAFE_URL(bliShopAnchor ? bliShopAnchor.getAttribute('href') : ''),
        shopCity: findCityFromText(bodyText),
        variants: dedupeVariants(bliVariants),
        reviewHighlights: extractDomReviewHighlights(doc),
        shopBadge: /Official Store/i.test(bodyText) ? 'Official Store' : '',
      });
    }

    if (!data.title) {
      data.title = CLEAN_TEXT((doc.title || '').split('|')[0].split('-')[0], 200);
    }
    if (!data.price) {
      data.price = parsePriceText(bodyText);
    }

    const weightMatchFallback =
      data.weightText || (bodyText.match(/(?:berat(?:\s+produk)?|weight)[:\s]*(\d+(?:[.,]\d+)?\s*(?:kg|gr|gram))\b/i)?.[1] || '');
    const stockMatchFallback =
      data.stock !== '' && data.stock !== undefined
        ? String(data.stock)
        : bodyText.match(/(?:stok|tersedia|tersisa)[:\s]*(\d+)/i)?.[1] || '';

    data.weightText = weightMatchFallback;
    data.stock = stockMatchFallback;
    data.shopCity = data.shopCity || 'Indonesia';
    return data;
  }

  // =========================================================================
  // MAIN WORLD BRIDGE (POSTMESSAGE + BACKGROUND SCRIPTING FALLBACK)
  // =========================================================================

  function requestMainCapturedViaPostMessage(timeoutMs = 200) {
    return new Promise((resolve) => {
      const requestId = `dso_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          window.removeEventListener('message', onMsg);
          resolve(null);
        }
      }, timeoutMs);

      function onMsg(event) {
        if (event.source !== window) return;
        const msg = event.data;
        if (
          msg &&
          msg.source === 'DROPSHIP_OS_MAIN_HOOK' &&
          msg.type === 'DSO_MAIN_CAPTURED_RESULT' &&
          msg.requestId === requestId
        ) {
          settled = true;
          clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          resolve(msg.state || null);
        }
      }

      window.addEventListener('message', onMsg);
      try {
        window.postMessage(
          {
            source: 'DROPSHIP_OS_CONTENT',
            type: 'DSO_READ_MAIN_CAPTURED',
            requestId,
          },
          window.location.origin
        );
      } catch {
        settled = true;
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        resolve(null);
      }
    });
  }

  async function requestMainWorldState() {
    const viaPost = await requestMainCapturedViaPostMessage(220);
    if (viaPost) return viaPost;
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'DSO_READ_MAIN_WORLD_STATE' }, (resp) => {
          if (chrome.runtime.lastError || !resp || !resp.ok) {
            resolve(null);
          } else {
            resolve(resp.state || null);
          }
        });
      } catch {
        resolve(null);
      }
    });
  }

  // =========================================================================
  // SAME-ORIGIN + HIDDEN BACKGROUND TAB ENRICHMENT
  // =========================================================================

  function isScrapeItemRichEnough(item) {
    if (!item) return false;
    const hasShop = Boolean((item.shopName && !isGenericShopName(item.shopName)) || item.shopHandle);
    const hasDetails = Boolean(
      (item.description && item.description.length > 20) ||
      (Array.isArray(item.specifications) && item.specifications.length > 0) ||
      item.weightText
    );
    const hasVariantsOrSingle = item.pageType === 'detail' && (Boolean(item.variants && item.variants.length > 0) || hasDetails);
    return hasShop && hasDetails && hasVariantsOrSingle;
  }

  async function fetchJsonWithTimeout(url, timeoutMs = 4000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        credentials: 'include',
        signal: ctrl.signal,
        headers: { Accept: 'application/json' },
      });
      if (!resp.ok) return null;
      return await resp.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchHtmlDocWithTimeout(url, timeoutMs = 4500) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        credentials: 'include',
        signal: ctrl.signal,
        headers: { Accept: 'text/html,application/xhtml+xml' },
      });
      if (!resp.ok) return null;
      const html = await resp.text();
      if (!html || html.length < 300) return null;
      return new DOMParser().parseFromString(html, 'text/html');
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function enrichShopeeFromSameOriginApi(baseData, productUrl) {
    const match = String(productUrl || '').match(/-i\.(\d+)\.(\d+)/) || String(productUrl || '').match(/\/product\/(\d+)\/(\d+)/);
    if (!match) return baseData;
    const shopId = match[1];
    const itemId = match[2];

    let data = { ...baseData };
    const needsItemRichness =
      !data.variants ||
      data.variants.length === 0 ||
      !data.variants.some((v) => v.price > 0) ||
      !data.description;

    if (needsItemRichness) {
      const pdpRes =
        (await fetchJsonWithTimeout(`/api/v4/pdp/get_pc?shop_id=${shopId}&item_id=${itemId}`)) ||
        (await fetchJsonWithTimeout(`/api/v4/pdp/get_rw?shop_id=${shopId}&item_id=${itemId}`));
      const pdpData = pdpRes && pdpRes.data;
      if (pdpData && (pdpData.item || pdpData.shop_detailed)) {
        data = mergeFieldPreferRich(
          data,
          extractFromShopeeRawItem(pdpData.item, pdpData.shop_detailed, productUrl)
        );
      } else {
        const itemRes = await fetchJsonWithTimeout(`/api/v4/item/get?itemid=${itemId}&shopid=${shopId}`);
        const itemObj = itemRes && (itemRes.data || itemRes.item);
        if (itemObj) {
          data = mergeFieldPreferRich(data, extractFromShopeeRawItem(itemObj, null, productUrl));
        }
      }
    }

    if (!data.shopName || !data.shopHandle) {
      const shopRes = await fetchJsonWithTimeout(`/api/v4/shop/get_shop_base?shop_id=${shopId}`);
      const shopObj = shopRes && shopRes.data;
      if (shopObj && shopObj.name) {
        data = mergeFieldPreferRich(data, extractFromShopeeRawItem(null, shopObj, productUrl));
      }
    }

    return data;
  }

  function enrichViaBackgroundTab(productUrl) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          { type: 'DSO_ENRICH_VIA_BACKGROUND_TAB', productUrl },
          (resp) => {
            if (chrome.runtime.lastError || !resp || !resp.ok || !resp.item) {
              resolve(null);
            } else {
              resolve(resp.item);
            }
          }
        );
      } catch {
        resolve(null);
      }
    });
  }

  async function enrichSingleItemFromMarketplace(item, options = {}) {
    if (!item || !item.productUrl) return item;
    const allowBackgroundTab = options.allowBackgroundTab !== false;

    let current = { ...item };

    // 1. Check if main-world-hook already captured this detail payload
    const mainState = await requestMainWorldState();
    const net = mainState && mainState.networkCaptured;
    if (net && current.channel === 'Shopee') {
      const m = current.productUrl.match(/-i\.(\d+)\.(\d+)/) || current.productUrl.match(/\/product\/(\d+)\/(\d+)/);
      if (m) {
        const key = `${m[1]}.${m[2]}`;
        const capDetail = net.detailsByKey && net.detailsByKey[key];
        const capShop = net.shopsByKey && net.shopsByKey[m[1]];
        if (capDetail || capShop) {
          current = mergeFieldPreferRich(
            current,
            extractFromShopeeRawItem(capDetail && capDetail.item, (capDetail && capDetail.shop) || capShop, current.productUrl)
          );
          if (capDetail && capDetail.item) current.pageType = 'detail';
        }
      }
    }

    if (isScrapeItemRichEnough(current)) {
      return current;
    }

    // 2. Fast same-origin API or HTML fetch
    try {
      if (current.channel === 'Shopee') {
        const apiEnriched = await enrichShopeeFromSameOriginApi(current, current.productUrl);
        current = mergeFieldPreferRich(current, apiEnriched);
        if (current.variants && current.variants.length > 0 && current.description) {
          current.pageType = 'detail';
        }
      } else if (current.channel === 'Blibli') {
        const skuMatch = current.productUrl.match(/\/(ps--[a-z0-9-]+)/i);
        if (skuMatch) {
          const sumJson = await fetchJsonWithTimeout(`/backend/product-detail/products/${skuMatch[1]}/_summary`);
          if (sumJson && sumJson.data) {
            const parsedDeep = extractFromDeepJsonSearch(sumJson.data);
            if (parsedDeep) {
              current = { ...mergeFieldPreferRich(current, parsedDeep), pageType: 'detail' };
            }
          }
        }
      }

      if (!isScrapeItemRichEnough(current) && current.channel !== 'Shopee') {
        const doc = await fetchHtmlDocWithTimeout(current.productUrl);
        if (doc) {
          const parsedHtml = extractFromDocument(current.channel, doc, current.productUrl, null);
          current = mergeFieldPreferRich(current, parsedHtml);
          if (parsedHtml.variants && parsedHtml.variants.length > 0) {
            current.pageType = 'detail';
          }
        }
      }
    } catch {
      // fall through to background tab enrichment
    }

    // 3. Guaranteed real-browser background tab enrichment if fast path lacked data (anti-bot / SPA)
    if (!isScrapeItemRichEnough(current) && allowBackgroundTab) {
      const bgItem = await enrichViaBackgroundTab(current.productUrl);
      if (bgItem) {
        current = {
          ...mergeFieldPreferRich(current, bgItem),
          pageType: 'detail',
        };
      }
    }

    return current;
  }

  async function enrichItemsBatch(items, options = {}) {
    if (!Array.isArray(items) || items.length === 0) return [];
    const allowBackgroundTab = options.allowBackgroundTab !== false;
    const results = new Array(items.length);

    // First pass: fast parallel API/HTML check (concurrency 3)
    let cursor = 0;
    async function fastWorker() {
      while (cursor < items.length) {
        const idx = cursor;
        cursor += 1;
        results[idx] = await enrichSingleItemFromMarketplace(items[idx], { allowBackgroundTab: false });
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, items.length) }, () => fastWorker()));

    // Second pass: background real-tab fallback only for items still missing rich details (cap 10 per batch)
    if (allowBackgroundTab) {
      let tabCount = 0;
      for (let i = 0; i < results.length; i += 1) {
        if (tabCount >= 10) break;
        if (!isScrapeItemRichEnough(results[i])) {
          tabCount += 1;
          const bgItem = await enrichViaBackgroundTab(results[i].productUrl);
          if (bgItem) {
            results[i] = {
              ...mergeFieldPreferRich(results[i], bgItem),
              pageType: 'detail',
            };
          }
        }
      }
    }

    return results;
  }

  // =========================================================================
  // ACTIVE PDP LAZY-LOAD WARMUP & PAGE SCANNER
  // =========================================================================

  async function warmupLazyPdpSections(restoreScroll) {
    const origY = window.scrollY || 0;
    try {
      const h = Math.max(document.body ? document.body.scrollHeight : 0, 1800);
      window.scrollTo({ top: Math.round(h * 0.42), behavior: 'instant' });
      await sleepMs(280);
      window.scrollTo({ top: Math.round(h * 0.78), behavior: 'instant' });
      await sleepMs(320);
    } catch {
      // ignore scroll restrictions
    } finally {
      if (restoreScroll) {
        try {
          window.scrollTo({ top: origY, behavior: 'instant' });
        } catch {
          // ignore
        }
      }
    }
  }

  async function scanCurrentMarketplacePageAsync(options = {}) {
    const ctx = detectMarketplaceContext();
    if (!ctx) {
      return { ok: false, supported: false, items: [] };
    }

    let mainWorldState = await requestMainWorldState();

    if (ctx.pageType === 'detail') {
      let detail = extractFromDocument(ctx.channel, document, window.location.href, mainWorldState);

      if (ctx.channel === 'Shopee') {
        detail = await enrichShopeeFromSameOriginApi(detail, window.location.href);
      }

      // If key lazy sections (description, specs, shopName, or reviews) are still missing, warm up scroll & re-extract
      if (
        options.deepWarmup ||
        !detail.description ||
        !detail.shopName ||
        (detail.specifications && detail.specifications.length === 0)
      ) {
        await warmupLazyPdpSections(!options.deepWarmup);
        mainWorldState = await requestMainWorldState();
        const afterWarmup = extractFromDocument(ctx.channel, document, window.location.href, mainWorldState);
        detail = mergeFieldPreferRich(detail, afterWarmup);
      }

      return {
        ok: true,
        supported: true,
        channel: ctx.channel,
        pageType: 'detail',
        pageUrl: ctx.url,
        items: detail && detail.price && detail.price !== 'Rp 0' ? [detail] : [],
      };
    }

    const netSearchMap =
      mainWorldState &&
      mainWorldState.networkCaptured &&
      mainWorldState.networkCaptured.searchItemsByKey
        ? mainWorldState.networkCaptured.searchItemsByKey
        : null;

    const cards = getSearchCardNodes(ctx.channel);
    const items = [];
    const seenUrls = new Set();

    for (const card of cards) {
      const extracted = extractSingleCardItem(ctx.channel, card, netSearchMap);
      if (!extracted) continue;
      const cleanUrl = extracted.productUrl.split('?')[0];
      if (seenUrls.has(cleanUrl)) continue;
      seenUrls.add(cleanUrl);
      items.push(extracted);
    }

    return {
      ok: true,
      supported: true,
      channel: ctx.channel,
      pageType: 'search',
      pageUrl: ctx.url,
      items,
    };
  }

  // =========================================================================
  // PER-CARD SAVE BUTTON INJECTION ON SEARCH RESULT PAGES
  // =========================================================================

  function injectCardQuickButtons() {
    const ctx = detectMarketplaceContext();
    if (!ctx || ctx.pageType !== 'search') return;

    const cards = getSearchCardNodes(ctx.channel);
    for (const card of cards) {
      if (!(card instanceof HTMLElement)) continue;
      if (card.querySelector('[data-dso-card-btn="1"]')) continue;

      const preview = extractSingleCardItem(ctx.channel, card);
      if (!preview) continue;

      if (getComputedStyle(card).position === 'static') {
        card.style.position = 'relative';
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-dso-card-btn', '1');
      btn.textContent = '+ Dropship OS';
      Object.assign(btn.style, {
        position: 'absolute',
        top: '8px',
        right: '8px',
        zIndex: '9999',
        padding: '4px 8px',
        fontSize: '11px',
        fontWeight: '600',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        color: '#ffffff',
        backgroundColor: '#2563eb',
        border: '1px solid rgba(255,255,255,0.28)',
        borderRadius: '6px',
        cursor: 'pointer',
        boxShadow: '0 2px 6px rgba(15,23,42,0.25)',
      });

      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const mainState = await requestMainWorldState();
        const netMap = mainState?.networkCaptured?.searchItemsByKey || null;
        const latest = extractSingleCardItem(ctx.channel, card, netMap) || preview;
        btn.textContent = 'Mengambil detail...';
        btn.disabled = true;

        const enriched = await enrichSingleItemFromMarketplace(latest, { allowBackgroundTab: true });
        btn.textContent = 'Menyimpan...';

        chrome.runtime.sendMessage({ type: 'DSO_SAVE_SCRAPES', items: [enriched] }, (resp) => {
          btn.disabled = false;
          if (resp && resp.ok) {
            const fullOk = Boolean(enriched.shopName && (enriched.variants?.length || enriched.description));
            btn.textContent = fullOk ? '✓ Detail Lengkap' : enriched.shopName ? '✓ Toko & Produk' : '✓ Tersimpan';
            btn.style.backgroundColor = '#059669';
          } else {
            btn.textContent = '! Antrean Lokal';
            btn.style.backgroundColor = '#d97706';
          }
        });
      });

      card.appendChild(btn);
    }
  }

  let injectTimer = null;
  function scheduleButtonInjection() {
    if (injectTimer) clearTimeout(injectTimer);
    injectTimer = setTimeout(() => {
      injectCardQuickButtons();
    }, 650);
  }

  const observer = new MutationObserver(() => {
    scheduleButtonInjection();
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
    scheduleButtonInjection();
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message !== 'object') return false;

    if (message.type === 'DSO_SCAN_PAGE') {
      scanCurrentMarketplacePageAsync({ deepWarmup: Boolean(message.deepWarmup) })
        .then(sendResponse)
        .catch(() => sendResponse({ ok: false, supported: false, items: [] }));
      return true;
    }

    if (message.type === 'DSO_ENRICH_ITEMS') {
      enrichItemsBatch(message.items || [], { allowBackgroundTab: message.allowBackgroundTab !== false })
        .then((items) => sendResponse({ ok: true, items }))
        .catch(() => sendResponse({ ok: false, items: message.items || [] }));
      return true;
    }

    return false;
  });
})();
