import test from 'node:test';
import assert from 'node:assert/strict';
import { Product, Supplier } from '../types/domain';
import { detectSupplierPriceAndMarginChanges } from './priceAlert';

test('detectSupplierPriceAndMarginChanges flags margin erosion and negative margin alerts', () => {
  const suppliers = [{ id: 'sup-1', name: 'Gudang Barat' } as Supplier];
  const prev = {
    id: 'p-1',
    name: 'Lampu Meja',
    sellingPrice: 120000,
    estimatedMarketplaceFeePercent: 10,
    estimatedShippingSubsidy: 5000,
    estimatedAdCostPerUnit: 15000,
    supplierLinks: [{ supplierId: 'sup-1', purchasePrice: 65000 }],
  } as unknown as Product;

  const nextNegative = {
    ...prev,
    supplierLinks: [{ supplierId: 'sup-1', purchasePrice: 95000 }],
  } as unknown as Product;

  const alerts = detectSupplierPriceAndMarginChanges({
    previousProduct: prev,
    nextProduct: nextNegative,
    suppliers,
  });

  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].severity, 'NEGATIVE_MARGIN');
  assert.equal(alerts[0].deltaCost, 30000);
  assert.ok(alerts[0].netProfitAfter < 0);
  assert.match(alerts[0].alertMessage, /MINUS/);
});
