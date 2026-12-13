import test from 'node:test';
import assert from 'node:assert/strict';
import { Order, Product, PurchaseOrder, Supplier } from '../types/domain';
import {
  compareSuppliersForProduct,
  evaluateSupplierReliability,
} from './supplierReliability';

test('evaluateSupplierReliability differentiates reliable Grade S/A supplier vs high-risk delayed/rejected supplier', () => {
  const starSup = {
    id: 'sup-star',
    name: 'Sentra Home Jakarta',
    rating: 4.9,
    status: 'ACTIVE',
    avgProcessingHours: 10,
    lateShipmentsCount: 0,
    complaintsCount: 0,
  } as unknown as Supplier;

  const riskySup = {
    id: 'sup-risk',
    name: 'Supplier Sering Telat',
    rating: 3.1,
    status: 'PAUSED',
    avgProcessingHours: 36,
    lateShipmentsCount: 4,
    complaintsCount: 3,
  } as unknown as Supplier;

  const pos = [
    { id: 'po-1', supplierId: 'sup-star', status: 'COMPLETED' },
    { id: 'po-2', supplierId: 'sup-star', status: 'SHIPPED' },
    { id: 'po-3', supplierId: 'sup-risk', status: 'REJECTED_BY_SUPPLIER' },
    { id: 'po-4', supplierId: 'sup-risk', status: 'DELAYED' },
  ] as unknown as PurchaseOrder[];

  const orders = [
    {
      id: 'ord-r1',
      status: 'RETURNED',
      returnReasonCategory: 'DEFECTIVE_OR_WRONG_ITEM',
      items: [{ supplierId: 'sup-risk' }],
    },
  ] as unknown as Order[];

  const starRep = evaluateSupplierReliability({ supplier: starSup, purchaseOrders: pos });
  const riskRep = evaluateSupplierReliability({
    supplier: riskySup,
    purchaseOrders: pos,
    orders,
  });

  assert.ok(starRep.score >= 90);
  assert.equal(starRep.grade, 'S');
  assert.ok(riskRep.score < 65);
  assert.equal(riskRep.grade, 'C');
});

test('compareSuppliersForProduct tags TERMURAH vs PALING ANDAL across linked suppliers', () => {
  const cheapSup = {
    id: 'sup-cheap',
    name: 'Grosir Murah',
    city: 'Surabaya',
    rating: 3.8,
    status: 'ACTIVE',
    avgProcessingHours: 30,
    lateShipmentsCount: 3,
    complaintsCount: 2,
  } as unknown as Supplier;

  const reliableSup = {
    id: 'sup-rel',
    name: 'Pabrik Cepat',
    city: 'Bandung',
    rating: 4.9,
    status: 'ACTIVE',
    avgProcessingHours: 8,
    lateShipmentsCount: 0,
    complaintsCount: 0,
  } as unknown as Supplier;

  const product = {
    id: 'prod-1',
    businessId: 'biz-1',
    sellingPrice: 150000,
    estimatedMarketplaceFeePercent: 6.5,
    estimatedShippingSubsidy: 5000,
    estimatedAdCostPerUnit: 12000,
    createdAt: '2026-12-01T00:00:00Z',
    supplierLinks: [
      { supplierId: 'sup-cheap', purchasePrice: 65000, stockAvailable: 20, leadTimeHours: 30, isPrimary: false },
      { supplierId: 'sup-rel', purchasePrice: 74000, stockAvailable: 50, leadTimeHours: 8, isPrimary: true },
    ],
  } as unknown as Product;

  const rows = compareSuppliersForProduct({
    product,
    suppliers: [cheapSup, reliableSup],
  });

  assert.equal(rows.length, 2);
  const cheapRow = rows.find((r) => r.supplierId === 'sup-cheap')!;
  const relRow = rows.find((r) => r.supplierId === 'sup-rel')!;

  assert.equal(cheapRow.isCheapest, true);
  assert.equal(cheapRow.recommendedBadge, 'TERMURAH');
  assert.equal(relRow.isMostReliable, true);
  assert.equal(relRow.recommendedBadge, 'PALING ANDAL');
});
