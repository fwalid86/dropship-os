import test from 'node:test';
import assert from 'node:assert/strict';
import { Order, Product, PurchaseOrder, Supplier } from '../types/domain';
import {
  buildMultiSkuCartPreview,
  getOrderPendingSupplierIdsForPo,
  hasAllSuppliersCoveredByPo,
} from './multiSkuOrder';

test('buildMultiSkuCartPreview calculates totals and detects auto-split across distinct suppliers', () => {
  const suppliers: Supplier[] = [
    { id: 'sup-1', name: 'Supplier Jakarta', city: 'Jakarta Selatan' } as Supplier,
    { id: 'sup-2', name: 'Supplier Bandung', city: 'Bandung' } as Supplier,
  ];
  const products: Product[] = [
    {
      id: 'p-1',
      sku: 'SKU-1',
      name: 'Earbuds',
      sellingPrice: 150000,
      weightGrams: 250,
      variants: [{ id: 'v-1', sku: 'SKU-1A', name: 'Hitam', sellingPrice: 150000, supplierCost: 80000, supplierStock: 10, minStockAlert: 3, attributes: '' }],
      supplierLinks: [{ supplierId: 'sup-1', supplierSku: 'S1', purchasePrice: 80000, stockAvailable: 10, leadTimeHours: 12, isPrimary: true, lastUpdated: '' }],
    } as Product,
    {
      id: 'p-2',
      sku: 'SKU-2',
      name: 'Smart Lamp',
      sellingPrice: 200000,
      weightGrams: 600,
      variants: [{ id: 'v-2', sku: 'SKU-2A', name: 'RGB', sellingPrice: 200000, supplierCost: 110000, supplierStock: 5, minStockAlert: 2, attributes: '' }],
      supplierLinks: [{ supplierId: 'sup-2', supplierSku: 'S2', purchasePrice: 110000, stockAvailable: 5, leadTimeHours: 24, isPrimary: true, lastUpdated: '' }],
    } as Product,
  ];

  const preview = buildMultiSkuCartPreview({
    lines: [
      { productId: 'p-1', variantId: 'v-1', supplierId: 'sup-1', quantity: 2 },
      { productId: 'p-2', variantId: 'v-2', supplierId: 'sup-2', quantity: 1 },
    ],
    products,
    suppliers,
  });

  assert.equal(preview.willAutoSplitPo, true);
  assert.equal(preview.supplierGroups.length, 2);
  assert.equal(preview.subtotal, 500000);
  assert.equal(preview.totalCogs, 270000);
  assert.equal(preview.totalWeightGrams, 1100);
});

test('getOrderPendingSupplierIdsForPo tracks partial PO generation on multi-supplier orders', () => {
  const order = {
    id: 'ord-multi',
    items: [
      { id: 'i1', supplierId: 'sup-1' },
      { id: 'i2', supplierId: 'sup-2' },
    ],
  } as unknown as Order;

  const po1 = {
    id: 'po-1',
    supplierId: 'sup-1',
    items: [{ id: 'pi-1', orderId: 'ord-multi' }],
  } as unknown as PurchaseOrder;

  assert.deepEqual(getOrderPendingSupplierIdsForPo(order, [po1]), ['sup-2']);
  assert.equal(hasAllSuppliersCoveredByPo(order, [po1]), false);

  const po2 = {
    id: 'po-2',
    supplierId: 'sup-2',
    items: [{ id: 'pi-2', orderId: 'ord-multi' }],
  } as unknown as PurchaseOrder;

  assert.deepEqual(getOrderPendingSupplierIdsForPo(order, [po1, po2]), []);
  assert.equal(hasAllSuppliersCoveredByPo(order, [po1, po2]), true);
});
