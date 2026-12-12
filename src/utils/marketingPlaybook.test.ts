import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateChecklistProgress,
  calculateMarketingBreakEven,
  DROPSHIP_MARKETING_PHASES,
  renderMarketingTemplate,
} from './marketingPlaybook';

test('calculateMarketingBreakEven computes viable unit economics, Max CPA, and Break-Even ROAS accurately', () => {
  const result = calculateMarketingBreakEven({
    sellingPrice: 200_000,
    supplierCost: 90_000,
    marketplaceFeePercent: 8,
    shippingSubsidy: 5_000,
    codReturnRatePercent: 4,
    targetNetProfitPerUnit: 25_000,
  });

  assert.equal(result.marketplaceFeeAmount, 16_000);
  assert.equal(result.codRiskBuffer, 8_000);
  assert.equal(result.grossMarginBeforeAds, 200_000 - 90_000 - 16_000 - 5_000 - 8_000);
  assert.equal(result.zeroProfitMaxCpa, 81_000);
  assert.equal(result.maxCpaWithTargetProfit, 56_000);
  assert.equal(result.breakEvenRoas, 2.47);
  assert.equal(result.recommendedTargetRoas, 3.57);
  assert.equal(result.isViable, true);
});

test('calculateMarketingBreakEven flags thin-margin products as non-viable for paid ads', () => {
  const result = calculateMarketingBreakEven({
    sellingPrice: 50_000,
    supplierCost: 35_000,
    marketplaceFeePercent: 10,
    shippingSubsidy: 5_000,
    codReturnRatePercent: 4,
    targetNetProfitPerUnit: 10_000,
  });

  assert.equal(result.grossMarginBeforeAds, 3_000);
  assert.equal(result.maxCpaWithTargetProfit, 0);
  assert.equal(result.isViable, false);
});

test('renderMarketingTemplate replaces product and customer placeholders cleanly', () => {
  const output = renderMarketingTemplate(
    'Promo {productName} kategori {category} hanya {sellingPrice} untuk Kak {customerName}.',
    {
      productName: 'Lampu Meja LED Lipat',
      category: 'Elektronik Meja',
      sellingPriceFormatted: 'Rp 149.000',
      customerName: 'Siti',
    }
  );

  assert.equal(
    output,
    'Promo Lampu Meja LED Lipat kategori Elektronik Meja hanya Rp 149.000 untuk Kak Siti.'
  );
});

test('calculateChecklistProgress calculates completion totals and percentage across phases', () => {
  const totalItems = DROPSHIP_MARKETING_PHASES.flatMap((p) => p.checklist).length;
  const firstTwo = DROPSHIP_MARKETING_PHASES.flatMap((p) => p.checklist).slice(0, 2);

  const progress = calculateChecklistProgress(DROPSHIP_MARKETING_PHASES, {
    [firstTwo[0].id]: true,
    [firstTwo[1].id]: true,
  });

  assert.equal(progress.totalCount, totalItems);
  assert.equal(progress.completedCount, 2);
  assert.equal(progress.percent, Math.round((2 / totalItems) * 100));
});
