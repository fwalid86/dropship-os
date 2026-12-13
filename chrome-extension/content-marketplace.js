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

  function detectMarketplaceContext() {
    const host = window.location.hostname.toLowerCase();
    const path = window.location.pathname.toLowerCase();
    const href = window.location.href;

    if (host.includes('shopee.co.id')) {
      const isDetail = /-i\.\d+\.\d+/.test(path) || /\/product\/\d+\/\d+/.test(path);
      return { channel: 'Shopee', pageType: isDetail ? 'detail' : 'search', url: href };
    }

    if (host === 'shop-id.tokopedia.com' || host.includes('tiktok.com')) {
      const isDetail =
        /\/pdp\//.test(path) ||
        /\/view\/product\//.test(path) ||
        /\/product\/\d+/.test(path) ||
        Boolean(document.querySelector('[data-testid*="pdp-product-title"]'));
      return { channel: 'TikTok Shop', pageType: isDetail ? 'detail' : 'search', url: href };
    }

    if (host.includes('tokopedia.com')) {
      const reserved = ['search', 'find', 'p', 'discovery', 'promo', 'official-store', 'cart', 'checkout', 'wishlist'];
      const segments = path.split('/').filter(Boolean);
      const hasPdpNode = Boolean(document.querySelector('[data-testid="lblPDPDetailProductName"]'));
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

  function extractJsonLdProducts() {
    const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
    const products = [];
    for (const s of scripts) {
      try {
        const parsed = JSON.parse(s.textContent || '{}');
        const list = Array.isArray(parsed)
          ? parsed
          : parsed['@graph'] && Array.isArray(parsed['@graph'])
            ? parsed['@graph']
            : [parsed];
        for (const node of list) {
          if (node && (node['@type'] === 'Product' || String(node['@type'] || '').includes('Product'))) {
            products.push(node);
          }
        }
      } catch {
        // ignore invalid JSON-LD
      }
    }
    return products;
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
    const clean = CLEAN_TEXT(text, 120);
    if (!clean) return '';
    const shippedMatch = clean.match(/(?:dikirim\s+dari|asal\s+pengiriman|kota\s+pengiriman)[:\s]+([^|\n•]+)/i);
    if (shippedMatch) return CLEAN_TEXT(shippedMatch[1], 60);
    const cityPrefix = clean.match(/\b((?:Kota|Kab\.?|Kabupaten)\s+[A-Za-z\s]{3,30}|Jakarta\s+(?:Barat|Pusat|Utara|Timur|Selatan)|Bandung|Surabaya|Tangerang|Bekasi|Depok|Bogor|Solo|Surakarta|Semarang|Sidoarjo|Yogyakarta|Medan|Makassar|Malang)\b/i);
    return cityPrefix ? CLEAN_TEXT(cityPrefix[1], 50) : '';
  }

  // =========================================================================
  // SEARCH RESULT SCRAPERS (PER CARD)
  // =========================================================================

  function extractShopeeCard(cardEl) {
    const linkEl = cardEl.tagName === 'A' ? cardEl : cardEl.querySelector('a[href*="-i."], a[href*="/product/"]');
    const productUrl = SAFE_URL(linkEl ? linkEl.getAttribute('href') : '');
    if (!productUrl) return null;

    const fullText = CLEAN_TEXT(cardEl.innerText || cardEl.textContent, 800);
    const title =
      firstText(['[data-sqe="name"]', '.line-clamp-2', '[class*="line-clamp"]', 'div[style*="-webkit-line-clamp"]'], cardEl) ||
      CLEAN_TEXT((linkEl && linkEl.getAttribute('title')) || '', 200);
    const imgEl = cardEl.querySelector('img');
    const imageUrl = SAFE_URL(imgEl ? imgEl.getAttribute('src') || imgEl.getAttribute('data-src') : '');
    const price = parsePriceText(fullText);
    if (!title || !price) return null;

    const soldText = findSoldText(fullText);
    const rating = findRatingValue(fullText);
    const cityMatches = fullText.match(/\b(Kota\s+[A-Za-z\s]+|Kab\.\s+[A-Za-z\s]+|Jakarta\s+(?:Barat|Pusat|Utara|Timur|Selatan)|Bandung|Surabaya|Tangerang|Bekasi|Solo|Semarang|Depok|Bogor)\b/i);
    const badge = /\bMall\b/.test(fullText) ? 'Mall' : /Star\+/i.test(fullText) ? 'Star+' : /\bStar\b/.test(fullText) ? 'Star' : '';

    return {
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
      shopName: badge ? `Seller Shopee ${badge}` : 'Seller Shopee',
    };
  }

  function extractTokopediaCard(cardEl) {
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
    const shopLocation = firstText(['[data-testid="spnSRPProdTabShopLoc"]', '.prd_link-shop-loc'], cardEl);
    const shopName = firstText(['[data-testid="spnSRPProdTabShopName"]', '.prd_link-shop-name'], cardEl);
    const soldText = findSoldText(cardEl.textContent);
    const rating = findRatingValue(firstText(['[data-testid="spnSRPProdRating"]', '.prd_rating-average-text'], cardEl) || '');
    const imgEl = cardEl.querySelector('img');
    const imageUrl = SAFE_URL(imgEl ? imgEl.getAttribute('src') : '');

    return {
      channel: 'Tokopedia',
      pageType: 'search',
      title,
      productUrl,
      imageUrl,
      price,
      originalPrice,
      soldText,
      rating,
      shopName: shopName || 'Seller Tokopedia',
      shopCity: findCityFromText(shopLocation) || shopLocation,
    };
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

    const imgEl = cardEl.querySelector('img');
    const imageUrl = SAFE_URL(imgEl ? imgEl.getAttribute('src') : '');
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
      shopName: 'Seller TikTok Shop',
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

    const imgEl = cardEl.querySelector('img');
    const imageUrl = SAFE_URL(imgEl ? imgEl.getAttribute('src') : '');
    const shopLocation = firstText(['.oa6ri', '[class*="location"]'], cardEl);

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
      shopName: 'Seller Lazada',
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

    const imgEl = cardEl.querySelector('img');
    const imageUrl = SAFE_URL(imgEl ? imgEl.getAttribute('src') : '');
    const shopLocation = firstText(['.blu-product__location', '[class*="location"]'], cardEl);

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
      shopName: 'Seller Blibli',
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

  function extractSingleCardItem(channel, cardEl) {
    if (channel === 'Shopee') return extractShopeeCard(cardEl);
    if (channel === 'Tokopedia') return extractTokopediaCard(cardEl);
    if (channel === 'TikTok Shop') return extractTikTokCard(cardEl);
    if (channel === 'Lazada') return extractLazadaCard(cardEl);
    if (channel === 'Blibli') return extractBlibliCard(cardEl);
    return null;
  }

  // =========================================================================
  // DETAIL PAGE SCRAPER (ALL 5 MARKETPLACES + JSON-LD ENRICHMENT)
  // =========================================================================

  function extractDetailPageItem(channel) {
    const ldNodes = extractJsonLdProducts();
    const ld = ldNodes[0] || {};
    const ldOffers = Array.isArray(ld.offers) ? ld.offers[0] : ld.offers || {};
    const bodyText = CLEAN_TEXT(document.body ? document.body.innerText : '', 6000);

    let title = CLEAN_TEXT(ld.name || '', 220);
    let price = ldOffers.price ? `Rp ${Number(ldOffers.price).toLocaleString('id-ID')}` : '';
    let originalPrice = '';
    let soldText = '';
    let rating = ld.aggregateRating && ld.aggregateRating.ratingValue ? Number(ld.aggregateRating.ratingValue) : undefined;
    let reviewCount = ld.aggregateRating && ld.aggregateRating.reviewCount ? Number(ld.aggregateRating.reviewCount) : undefined;
    let weightText = '';
    let stock = '';
    let description = CLEAN_TEXT(ld.description || '', 1200);
    let shopName = CLEAN_TEXT((ldOffers.seller && ldOffers.seller.name) || '', 120);
    let shopBadge = '';
    let shopCity = '';
    let variants = [];
    const imageUrl = SAFE_URL(
      Array.isArray(ld.image) ? ld.image[0] : ld.image || firstText(['meta[property="og:image"]'])
    );

    if (channel === 'Shopee') {
      title = title || firstText(['h1', '[data-sqe="name"]', '.attM6y span', '[class*="product-briefing"] h1']);
      price = price || parsePriceText(firstText(['.pqTWkA', '.G27FPf', '[class*="price"]']));
      originalPrice = parsePriceText(firstText(['.Y3DvsN', '[class*="original-price"]']));
      soldText = findSoldText(firstText(['.e9sAa2', '.P3C5N3', '[class*="sold"]']) || bodyText);
      variants = Array.from(document.querySelectorAll('.product-variation, button[aria-label]'))
        .map((b) => CLEAN_TEXT(b.textContent, 60))
        .filter((t) => t && t.length <= 45)
        .slice(0, 20)
        .map((name) => ({ name }));
      shopName = shopName || firstText(['.VlDReK', '[class*="page-product__shop"] [class*="name"]']);
      shopCity = findCityFromText(bodyText);
      const specWeight = bodyText.match(/(?:berat\s*(?:produk)?|weight)[:\s]+(\d+(?:[.,]\d+)?\s*(?:kg|gr|gram|g))/i);
      if (specWeight) weightText = specWeight[1];
      const stockMatch = bodyText.match(/(?:tersisa|stok)[:\s]+(\d+)\s*(?:buah|pcs)?/i);
      if (stockMatch) stock = stockMatch[1];
      if (/\bShopee Mall\b/i.test(bodyText)) shopBadge = 'Shopee Mall';
      else if (/\bStar\+/i.test(bodyText)) shopBadge = 'Star+';
    } else if (channel === 'Tokopedia') {
      title = title || firstText(['[data-testid="lblPDPDetailProductName"]', 'h1']);
      price = price || parsePriceText(firstText(['[data-testid="lblPDPDetailProductPrice"]', '.price']));
      originalPrice = parsePriceText(firstText(['[data-testid="lblPDPDetailOriginalPrice"]']));
      soldText = findSoldText(firstText(['[data-testid="lblPDPDetailProductSoldCounter"]']) || bodyText);
      const rTxt = firstText(['[data-testid="lblPDPDetailProductRatingNumber"]']);
      if (rTxt) rating = findRatingValue(rTxt) || rating;
      const rcTxt = firstText(['[data-testid="lblPDPDetailProductRatingCounter"]']);
      if (rcTxt) reviewCount = Number(rcTxt.replace(/\D/g, '')) || reviewCount;
      weightText = firstText(['[data-testid="lblPDPInfoWeight"]']);
      description = description || firstText(['[data-testid="lblPDPDescriptionProduk"]']);
      shopName = shopName || firstText(['[data-testid="lblPDPFooterShopName"] h2', '[data-testid="lblPDPFooterShopName"]']);
      shopCity = findCityFromText(firstText(['[data-testid="lblPDPInfoShipment"]']) || bodyText);
      variants = Array.from(document.querySelectorAll('[data-testid*="lblPDPProductVariant"] button, [data-testid*="Variant"] button'))
        .map((b) => CLEAN_TEXT(b.textContent, 60))
        .filter(Boolean)
        .slice(0, 20)
        .map((name) => ({ name }));
      if (/Official Store/i.test(bodyText)) shopBadge = 'Official Store';
      else if (/Power Merchant/i.test(bodyText)) shopBadge = 'Power Merchant';
    } else if (channel === 'TikTok Shop') {
      title = title || firstText(['h1', '[data-testid*="pdp-product-title"]']);
      price = price || parsePriceText(firstText(['[data-testid*="pdp-price"]', '[class*="price"]']) || bodyText);
      soldText = findSoldText(bodyText);
      shopName = shopName || firstText(['[data-testid*="shop-name"]', '[class*="seller-name"]']);
      shopCity = findCityFromText(bodyText);
      if (/\bMall\b/i.test(bodyText)) shopBadge = 'Mall';
    } else if (channel === 'Lazada') {
      title = title || firstText(['h1.pdp-mod-product-badge-title', 'h1']);
      price = price || parsePriceText(firstText(['.pdp-price_type_normal', '.pdp-price']));
      originalPrice = parsePriceText(firstText(['.pdp-price_type_deleted']));
      soldText = findSoldText(bodyText);
      shopName = shopName || firstText(['.seller-name__detail-name', '.pdp-seller-info-pc a']);
      shopCity = findCityFromText(firstText(['.delivery__location', '.location__address']) || bodyText);
      variants = Array.from(document.querySelectorAll('.sku-prop-content .sku-variable-name-text, .sku-prop-content button'))
        .map((el) => CLEAN_TEXT(el.textContent, 60))
        .filter(Boolean)
        .slice(0, 20)
        .map((name) => ({ name }));
      if (/LazMall/i.test(bodyText)) shopBadge = 'LazMall';
    } else if (channel === 'Blibli') {
      title = title || firstText(['h1', '.product-name', '[class*="product-title"]']);
      price = price || parsePriceText(firstText(['.product-price__after-discount', '.product-price', '[class*="price"]']) || bodyText);
      originalPrice = parsePriceText(firstText(['.product-price__before-discount']));
      soldText = findSoldText(bodyText);
      shopName = shopName || firstText(['.merchant-info__name', '[class*="merchant-name"]']);
      shopCity = findCityFromText(bodyText);
      variants = Array.from(document.querySelectorAll('[class*="variant"] button, [class*="variant-item"]'))
        .map((el) => CLEAN_TEXT(el.textContent, 60))
        .filter(Boolean)
        .slice(0, 20)
        .map((name) => ({ name }));
      if (/Official Store/i.test(bodyText)) shopBadge = 'Official Store';
    }

    if (!title) {
      title = CLEAN_TEXT(document.title.split('|')[0].split('-')[0], 200);
    }
    if (!price) {
      price = parsePriceText(bodyText);
    }

    const weightMatchFallback = weightText || (bodyText.match(/(\d+(?:[.,]\d+)?\s*(?:kg|gr|gram))\b/i)?.[1] || '');
    const stockMatchFallback = stock || (bodyText.match(/(?:stok|tersedia|tersisa)[:\s]*(\d+)/i)?.[1] || '');

    return {
      channel,
      pageType: 'detail',
      title,
      productUrl: window.location.href,
      imageUrl,
      category: CLEAN_TEXT(ld.category || '', 80) || undefined,
      price: price || 'Rp 0',
      originalPrice,
      soldText,
      rating,
      reviewCount,
      stock: stockMatchFallback,
      weightText: weightMatchFallback,
      variants,
      description,
      shopName: shopName || `Seller ${channel}`,
      shopBadge,
      shopCity: shopCity || 'Indonesia',
    };
  }

  function scanCurrentMarketplacePage() {
    const ctx = detectMarketplaceContext();
    if (!ctx) {
      return { ok: false, supported: false, items: [] };
    }

    if (ctx.pageType === 'detail') {
      const detail = extractDetailPageItem(ctx.channel);
      return {
        ok: true,
        supported: true,
        channel: ctx.channel,
        pageType: 'detail',
        pageUrl: ctx.url,
        items: detail && detail.price !== 'Rp 0' ? [detail] : [],
      };
    }

    const cards = getSearchCardNodes(ctx.channel);
    const items = [];
    const seenUrls = new Set();

    for (const card of cards) {
      const extracted = extractSingleCardItem(ctx.channel, card);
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

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const latest = extractSingleCardItem(ctx.channel, card) || preview;
        btn.textContent = 'Menyimpan...';
        btn.disabled = true;

        chrome.runtime.sendMessage({ type: 'DSO_SAVE_SCRAPES', items: [latest] }, (resp) => {
          btn.disabled = false;
          if (resp && resp.ok) {
            btn.textContent = '✓ Tersimpan';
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
      sendResponse(scanCurrentMarketplacePage());
      return true;
    }
    return false;
  });
})();
