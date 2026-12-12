import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHubFilterOptions,
  extractUniqueHubCities,
  filterOrdersByHub,
  filterProductsByHub,
  filterPurchaseOrdersByHub,
  filterShipmentsByHub,
  filterTransactionsByHub,
  isAllHubsFilter,
} from './hubFilter';
import { createSeedData } from '../data/seedData';

test('isAllHubsFilter detects ALL and empty values', () => {
  assert.equal(isAllHubsFilter('ALL'), true);
  assert.equal(isAllHubsFilter(''), true);
  assert.equal(isAllHubsFilter('sup-1'), false);
});

test('hub filters isolate orders, products, POs, shipments, and linked transactions for a supplier hub', () => {
  const seed = createSeedData();
  const bizId = seed.activeBusinessId;
  const bizOrders = seed.orders.filter((o) => o.businessId === bizId);
  const bizProducts = seed.products.filter((p) => p.businessId === bizId);
  const bizPos = seed.purchaseOrders.filter((p) => p.businessId === bizId);
  const bizShipments = seed.shipments.filter((s) => s.businessId === bizId);
  const bizTx = seed.transactions.filter((t) => t.businessId === bizId);
  const bizSuppliers = seed.suppliers.filter((s) => s.businessId === bizId);

  assert.equal(filterOrdersByHub(bizOrders, 'ALL').length, bizOrders.length);

  const sup1Orders = filterOrdersByHub(bizOrders, 'sup-1');
  assert.ok(sup1Orders.length > 0 && sup1Orders.length < bizOrders.length);
  assert.ok(sup1Orders.every((o) => o.items.some((i) => i.supplierId === 'sup-1')));

  const sup1Products = filterProductsByHub(bizProducts, 'sup-1');
  assert.ok(sup1Products.length > 0 && sup1Products.length < bizProducts.length);
  assert.ok(sup1Products.every((p) => p.supplierLinks.some((l) => l.supplierId === 'sup-1')));

  const sup1Pos = filterPurchaseOrdersByHub(bizPos, 'sup-1');
  assert.ok(sup1Pos.every((po) => po.supplierId === 'sup-1'));

  const sup1Shipments = filterShipmentsByHub(bizShipments, 'sup-1');
  assert.ok(sup1Shipments.every((sh) => sh.supplierId === 'sup-1'));

  const sup1Tx = filterTransactionsByHub(bizTx, bizOrders, bizPos, 'sup-1');
  const sup1OrderIds = new Set(sup1Orders.map((o) => o.id));
  const sup1PoIds = new Set(sup1Pos.map((p) => p.id));
  assert.ok(
    sup1Tx.every(
      (tx) =>
        (tx.relatedOrderId && sup1OrderIds.has(tx.relatedOrderId)) ||
        (tx.relatedPoId && sup1PoIds.has(tx.relatedPoId))
    )
  );

  const options = buildHubFilterOptions(bizSuppliers, bizOrders);
  assert.equal(options.length, bizSuppliers.length);
  assert.ok(options.some((opt) => opt.id === 'sup-1' && opt.activeOrderCount > 0));

  const cities = extractUniqueHubCities(bizSuppliers);
  assert.ok(cities.includes('Bandung'));
  assert.ok(cities.includes('Surabaya'));
});
