import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalizeMarketplaceProductUrl,
  convertScrapeItemToResearchInput,
  convertScrapeItemToSupplierCandidate,
  mergeExtensionScrapeQueue,
  normalizeExtensionScrapeInput,
  parseExtensionScrapeBatch,
  parseIndonesianCompactNumber,
  parsePriceRangeFromRaw,
  parseWeightToGrams,
} from './extensionScraper';

test('parseIndonesianCompactNumber parses Indonesian currency, rb, jt, and dot-separated integers', () => {
  assert.equal(parseIndonesianCompactNumber('Rp 129.000'), 129000);
  assert.equal(parseIndonesianCompactNumber('Rp45.500'), 45500);
  assert.equal(parseIndonesianCompactNumber('1,4rb+ terjual'), 1400);
  assert.equal(parseIndonesianCompactNumber('10RB+ Terjual'), 10000);
  assert.equal(parseIndonesianCompactNumber('2,5 jt+ terjual'), 2500000);
  assert.equal(parseIndonesianCompactNumber('342 terjual'), 342);
  assert.equal(parseIndonesianCompactNumber('1.250 terjual'), 1250);
});

test('parsePriceRangeFromRaw extracts min, max, and original prices cleanly', () => {
  const ranged = parsePriceRangeFromRaw({
    price: 'Rp 65.000 - Rp 119.000',
    originalPrice: 'Rp 149.000',
  });
  assert.deepEqual(ranged, {
    price: 65000,
    priceMin: 65000,
    priceMax: 119000,
    originalPrice: 149000,
  });
});

test('parseWeightToGrams handles kg and gram formats safely', () => {
  assert.equal(parseWeightToGrams('450 gr'), 450);
  assert.equal(parseWeightToGrams('0.5 kg'), 500);
  assert.equal(parseWeightToGrams('1,2 kg'), 1200);
  assert.equal(parseWeightToGrams(850), 850);
});

test('canonicalizeMarketplaceProductUrl strips tracking params and rejects unsafe schemes or unrelated hosts', () => {
  const shopeeSearch = canonicalizeMarketplaceProductUrl(
    'https://shopee.co.id/Dispenser-Sabun-Otomatis-i.112233.445566?sp_atk=xyz&xptdk=123',
    'Shopee'
  );
  const shopeeDetail = canonicalizeMarketplaceProductUrl(
    'https://shopee.co.id/Dispenser-Sabun-Otomatis-i.112233.445566',
    'Shopee'
  );
  assert.ok(shopeeSearch && shopeeDetail);
  assert.equal(shopeeSearch.canonicalKey, 'Shopee::112233.445566');
  assert.equal(shopeeSearch.canonicalKey, shopeeDetail.canonicalKey);

  assert.equal(
    canonicalizeMarketplaceProductUrl('javascript:alert(1)', 'Tokopedia'),
    null
  );
  assert.equal(
    canonicalizeMarketplaceProductUrl('https://evil.example.com/product', 'Shopee'),
    null
  );
});

test('normalizeExtensionScrapeInput normalizes all 5 Indonesian marketplaces and strips HTML tags', () => {
  const cases = [
    {
      channel: 'Shopee',
      title: '<b>Dispenser Sabun Sensor</b>',
      productUrl: 'https://shopee.co.id/Dispenser-Sabun-i.111.222',
      price: 'Rp 99.000',
      soldText: '1,2rb+ terjual',
      shopName: 'Homeware Official',
      shopLocation: 'Kota Jakarta Barat',
    },
    {
      channel: 'Tokopedia',
      title: 'Rak Bumbu Dapur Stainless',
      productUrl: 'https://www.tokopedia.com/grosirid/rak-bumbu-dapur?extParam=ivf',
      price: 'Rp 85.000',
      soldText: '500+ terjual',
      shopName: 'Grosir Dapur Bandung',
      shopLocation: 'Kota Bandung',
    },
    {
      channel: 'TikTok Shop',
      title: 'Botol Minum Olahraga 1L',
      productUrl: 'https://shop-id.tokopedia.com/pdp/botol-minum-1l/1730001122',
      price: 'Rp 59.000',
      soldText: '3,5rb terjual',
      shopName: 'FitGear Tangerang',
      shopLocation: 'Kab. Tangerang',
    },
    {
      channel: 'Lazada',
      title: 'Lampu Meja LED Lipat',
      productUrl: 'https://www.lazada.co.id/products/lampu-meja-i987654-s12345.html',
      price: 'Rp 74.500',
      soldText: '420 terjual',
      shopName: 'Lampu Jaya',
      shopLocation: 'Kota Surabaya',
    },
    {
      channel: 'Blibli',
      title: 'Tas Ransel Laptop Waterproof',
      productUrl: 'https://www.blibli.com/p/tas-ransel-laptop/ps--TAS-70001-00012',
      price: 'Rp 145.000',
      soldText: '180 terjual',
      shopName: 'Tas Bandung Store',
      shopLocation: 'Bandung',
    },
  ];

  const normalized = cases.map((c) => normalizeExtensionScrapeInput(c));
  assert.equal(normalized.filter(Boolean).length, 5);
  assert.equal(normalized[0]?.title, 'Dispenser Sabun Sensor');
  assert.equal(normalized[0]?.shopCity, 'Jakarta Barat');
  assert.equal(normalized[0]?.soldCount, 1200);
  assert.equal(normalized[2]?.channel, 'TikTok Shop');
  assert.equal(normalized[2]?.shopCity, 'Tangerang');
  assert.equal(normalized[3]?.canonicalKey, 'Lazada::987654');
  assert.equal(normalized[4]?.canonicalKey, 'Blibli::ps--tas-70001-00012');
});

test('mergeExtensionScrapeQueue deduplicates search + detail scrapes and enriches fields', () => {
  const searchItem = normalizeExtensionScrapeInput(
    {
      channel: 'Shopee',
      pageType: 'search',
      title: 'Dispenser Sabun Otomatis',
      productUrl: 'https://shopee.co.id/Dispenser-Sabun-i.555.999?sp_atk=abc',
      price: 'Rp 95.000',
      soldText: '2,1rb terjual',
      shopName: 'Toko Jaya',
      shopCity: 'Jakarta Barat',
    },
    { businessId: 'biz-1', transport: 'API' }
  )!;

  const detailItem = normalizeExtensionScrapeInput(
    {
      channel: 'Shopee',
      pageType: 'detail',
      title: 'Dispenser Sabun Otomatis Touchless USB Rechargeable',
      productUrl: 'https://shopee.co.id/Dispenser-Sabun-Otomatis-i.555.999',
      price: 'Rp 92.000 - Rp 115.000',
      stock: '340',
      weightText: '420 gr',
      rating: 4.9,
      reviewCount: 680,
      variants: [
        { name: 'Putih USB', price: 92000 },
        { name: 'Hitam Matte + Bracket', price: 115000 },
      ],
      description: 'Kapasitas 350ml sensor inframerah cepat 0.25 detik.',
      shopName: 'Toko Jaya Official',
      shopBadge: 'Mall',
      shopCity: 'Jakarta Barat',
    },
    { businessId: 'biz-1', transport: 'TAB_BRIDGE' }
  )!;

  const merged = mergeExtensionScrapeQueue([searchItem], [detailItem]);
  assert.equal(merged.createdCount, 0);
  assert.equal(merged.updatedCount, 1);
  assert.equal(merged.items.length, 1);

  const enriched = merged.items[0];
  assert.equal(enriched.pageType, 'detail');
  assert.equal(enriched.weightGrams, 420);
  assert.equal(enriched.variants.length, 2);
  assert.equal(enriched.soldCount, 2100);
  assert.equal(enriched.shopBadge, 'Mall');
  assert.equal(enriched.stock, 340);

  const researchDraft = convertScrapeItemToResearchInput(enriched, {
    skuIndex: 0,
    estimatedWholesaleCost: 48000,
  });
  assert.equal(researchDraft.targetChannel, 'Shopee');
  assert.equal(researchDraft.weightGrams, 420);
  assert.equal(researchDraft.supplierQuotes.length, 1);
  assert.equal(researchDraft.supplierQuotes[0].wholesalePrice, 48000);

  const supplierCand = convertScrapeItemToSupplierCandidate(enriched);
  assert.equal(supplierCand.city, 'Jakarta Barat');
  assert.equal(supplierCand.checklist.locatedInProductionHub, true);
});

test('parseExtensionScrapeBatch parses JSON string arrays and skips invalid entries safely', () => {
  const res = parseExtensionScrapeBatch(
    JSON.stringify([
      {
        channel: 'Tokopedia',
        title: 'Valid Produk',
        productUrl: 'https://www.tokopedia.com/toko/produk-1',
        price: 50000,
      },
      {
        channel: 'UnknownMarket',
        title: 'Invalid Marketplace',
        productUrl: 'https://example.com/item',
        price: 50000,
      },
    ]),
    { businessId: 'biz-1', transport: 'JSON_IMPORT' }
  );

  assert.equal(res.items.length, 1);
  assert.equal(res.skippedCount, 1);
});
