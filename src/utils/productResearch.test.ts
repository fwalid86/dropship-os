import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSupplierOutreachMessage,
  calculateFirstHandScore,
  DEFAULT_FIRST_HAND_CHECKLIST,
  evaluateProductResearchScore,
  parseResearchCsvImport,
} from './productResearch';
import type { ProductResearchItem } from '../types/domain';

test('calculateFirstHandScore scores verified first-hand supplier vs unverified reseller accurately', () => {
  const emptyResult = calculateFirstHandScore(DEFAULT_FIRST_HAND_CHECKLIST);
  assert.equal(emptyResult.score, 0);
  assert.equal(emptyResult.verdict, 'INDIKASI_MAKELAR');

  const partialResult = calculateFirstHandScore({
    ...DEFAULT_FIRST_HAND_CHECKLIST,
    hasTieredWholesalePrice: true,
    locatedInProductionHub: true,
    providesOriginalWarehouseMedia: true,
  });
  assert.equal(partialResult.score, 55);
  assert.equal(partialResult.verdict, 'PERLU_VERIFIKASI');

  const fullResult = calculateFirstHandScore({
    hasTieredWholesalePrice: true,
    locatedInProductionHub: true,
    providesOriginalWarehouseMedia: true,
    supportsAutoAwbAndCod: true,
    fastResponseUnder2h: true,
    verifiedSampleQuality: true,
  });
  assert.equal(fullResult.score, 100);
  assert.equal(fullResult.verdict, 'TANGAN_PERTAMA_KUAT');
});

test('evaluateProductResearchScore computes net profit, break-even CPA, and winning verdict', () => {
  const winningItem: ProductResearchItem = {
    id: 'res-1',
    businessId: 'biz-1',
    name: 'Diffuser Kayu Minimalis',
    skuDraft: 'RES-DIF-01',
    category: 'Dekorasi Rumah',
    stage: 'SAMPLE_TEST',
    targetChannel: 'Shopee',
    competitorMinPrice: 135000,
    competitorMaxPrice: 185000,
    targetSellingPrice: 165000,
    estimatedMonthlySales: 620,
    competitionLevel: 'LOW',
    repeatOrderPotential: 'MEDIUM',
    weightGrams: 420,
    marketplaceFeePercent: 6.5,
    shippingSubsidy: 5000,
    estimatedAdCostPerUnit: 12000,
    estimatedCodRtsPercent: 5,
    supplierQuotes: [
      {
        id: 'q-1',
        supplierName: 'Pabrik Aroma Bandung',
        city: 'Bandung',
        wholesalePrice: 72000,
        moqUnits: 12,
        estimatedShippingToBuyer: 11000,
        leadTimeHours: 14,
        isFirstHandVerified: true,
      },
    ],
    selectedQuoteId: 'q-1',
    competitorReviewNotes: 'Sering dikeluhkan kabel USB pendek',
    notes: '',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };

  const evalWinning = evaluateProductResearchScore(winningItem);
  assert.equal(evalWinning.wholesaleCost, 72000);
  assert.ok(evalWinning.netProfitPerUnit > 50000);
  assert.ok(evalWinning.winningScore >= 80);
  assert.equal(evalWinning.verdict, 'WINNING_POTENTIAL');

  const losingItem: ProductResearchItem = {
    ...winningItem,
    targetSellingPrice: 80000,
    estimatedMonthlySales: 20,
    competitionLevel: 'HIGH',
    weightGrams: 2200,
    supplierQuotes: [
      {
        id: 'q-2',
        supplierName: 'Makelar',
        city: 'Jakarta',
        wholesalePrice: 68000,
        moqUnits: 1,
        estimatedShippingToBuyer: 22000,
        leadTimeHours: 48,
        isFirstHandVerified: false,
      },
    ],
    selectedQuoteId: 'q-2',
  };

  const evalLosing = evaluateProductResearchScore(losingItem);
  assert.ok(evalLosing.netProfitPerUnit < 0);
  assert.equal(evalLosing.verdict, 'RISIKO_TINGGI');
});

test('parseResearchCsvImport parses CSV with header and creates deduplicated supplier candidates', () => {
  const csv = [
    'Nama Produk,Kategori,Harga Jual,Harga Modal,Berat,Terjual,Persaingan,Supplier,Kota,WhatsApp',
    'Rak Bumbu Putar 360,Dapur,129000,58000,480,350,LOW,Pabrik Plastik Sidoarjo,Sidoarjo,6281234567890',
    'Botol Minyak Kaca 500ml,Dapur,65000,29000,350,420,MEDIUM,Pabrik Plastik Sidoarjo,Sidoarjo,6281234567890',
  ].join('\n');

  const res = parseResearchCsvImport(csv);
  assert.equal(res.items.length, 2);
  assert.equal(res.candidatesToCreate.length, 1);
  assert.equal(res.skippedRows, 0);
  assert.equal(res.items[0].name, 'Rak Bumbu Putar 360');
  assert.equal(res.items[0].supplierQuotes[0].wholesalePrice, 58000);
  assert.equal(res.candidatesToCreate[0].city, 'Sidoarjo');
});

test('buildSupplierOutreachMessage generates tailored Indonesian WhatsApp outreach copy', () => {
  const msg = buildSupplierOutreachMessage({
    template: 'CEK_TANGAN_PERTAMA',
    businessName: 'Nusantara Living Co.',
    candidate: { name: 'Konveksi Jaya', contactPerson: 'Bu Sari', city: 'Bandung' },
    productName: 'Tas Kanvas Minimalis',
  });
  assert.match(msg, /Bu Sari/);
  assert.match(msg, /Tas Kanvas Minimalis/);
  assert.match(msg, /Bandung/);
});
