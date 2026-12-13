import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMarginRemediationPlan,
  countCompletedVerificationChecks,
  evaluateOrderMarginSafety,
  evaluateOrderVerificationChecks,
  executeOrderVerificationProcess,
  getAutoPassingCheckKeys,
  isVerificationChecklistComplete,
  syncChecklistFromEvidence,
} from './verificationChecklist';
import type { Customer, Order, Product, Supplier } from '../types/domain';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord-1',
    businessId: 'biz-1',
    orderNumber: 'ORD-001',
    orderDate: '2026-12-12T09:00:00.000Z',
    channelId: 'ch-1',
    channelType: 'Shopee',
    customerId: 'cust-1',
    customerName: 'Budi Santoso',
    shippingAddress: 'Jl. Melati No. 12, Kec. Kebayoran Baru, Jakarta Selatan',
    items: [
      {
        id: 'oi-1',
        productId: 'prod-1',
        productName: 'Lampu Meja Minimalis',
        variantId: 'var-1',
        variantName: 'Putih',
        sku: 'LM-01',
        quantity: 2,
        sellingPrice: 150_000,
        purchaseCost: 80_000,
        supplierId: 'sup-1',
      },
    ],
    subtotal: 300_000,
    discount: 0,
    shippingFeeCharged: 15_000,
    marketplaceFee: 18_000,
    adCostAttributed: 20_000,
    totalOrderValue: 315_000,
    paymentStatus: 'PAID',
    fulfillmentStatus: 'VERIFICATION',
    shippingProvider: 'JNE Reguler',
    trackingNumber: '',
    notes: '',
    internalNotes: '',
    statusHistory: [],
    isDemoData: false,
    ...overrides,
  };
}

const customerOk: Customer = {
  id: 'cust-1',
  businessId: 'biz-1',
  name: 'Budi Santoso',
  phone: '081234567890',
  whatsapp: '081234567890',
  email: 'budi@example.com',
  city: 'Jakarta Selatan',
  segment: 'REPEAT',
  tags: [],
  addresses: [],
  notes: [],
  followUpDate: null,
  createdAt: '2026-01-01T00:00:00Z',
};

const supplierOk: Supplier = {
  id: 'sup-1',
  businessId: 'biz-1',
  code: 'SUP-01',
  name: 'Sentra Home Bandung',
  businessName: 'PT Sentra Home',
  contactPerson: 'Hendra',
  phone: '022-123456',
  whatsapp: '081200001111',
  email: 'sup@example.com',
  address: 'Bandung',
  city: 'Bandung',
  categories: ['Rumah'],
  notes: '',
  status: 'ACTIVE',
  rating: 4.8,
  paymentTerms: 'Transfer',
  shippingTerms: 'Same day',
  avgProcessingHours: 12,
  lateShipmentsCount: 0,
  complaintsCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
};

const productOk: Product = {
  id: 'prod-1',
  businessId: 'biz-1',
  sku: 'LM-01',
  name: 'Lampu Meja Minimalis',
  description: 'Lampu meja LED',
  category: 'Perlengkapan Rumah',
  imageCode: 'LMP',
  sellingPrice: 150_000,
  estimatedMarketplaceFeePercent: 6,
  estimatedShippingSubsidy: 0,
  estimatedAdCostPerUnit: 10_000,
  weightGrams: 500,
  dimensionsCm: '20x15x30',
  status: 'ACTIVE',
  variants: [
    {
      id: 'var-1',
      sku: 'LM-01-WHT',
      name: 'Putih',
      attributes: 'Warna: Putih',
      sellingPrice: 150_000,
      supplierCost: 80_000,
      supplierStock: 10,
      minStockAlert: 3,
    },
  ],
  supplierLinks: [
    {
      supplierId: 'sup-1',
      supplierSku: 'SUP-LM-01',
      purchasePrice: 80_000,
      stockAvailable: 10,
      leadTimeHours: 12,
      isPrimary: true,
      lastUpdated: '2026-12-01T00:00:00Z',
    },
  ],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

test('evaluateOrderVerificationChecks passes all 5 checks for clean paid order', () => {
  const order = makeOrder();
  const audits = evaluateOrderVerificationChecks({
    order,
    allBusinessOrders: [order],
    customer: customerOk,
    suppliers: [supplierOk],
    products: [productOk],
  });

  assert.equal(audits.length, 5);
  assert.ok(audits.every((a) => a.autoPassed));
  assert.equal(getAutoPassingCheckKeys(audits).length, 5);
});

test('evaluateOrderVerificationChecks flags unpaid order, duplicate order, insufficient stock, and negative margin', () => {
  const order = makeOrder({
    paymentStatus: 'UNPAID',
    shippingAddress: 'Jl. A',
    discount: 200_000,
    items: [
      {
        id: 'oi-1',
        productId: 'prod-1',
        productName: 'Lampu Meja Minimalis',
        variantId: 'var-1',
        variantName: 'Putih',
        sku: 'LM-01',
        quantity: 25,
        sellingPrice: 150_000,
        purchaseCost: 80_000,
        supplierId: 'sup-1',
      },
    ],
    subtotal: 250_000,
  });
  const duplicate = makeOrder({
    id: 'ord-2',
    orderNumber: 'ORD-002',
    orderDate: '2026-12-12T06:00:00.000Z',
  });

  const audits = evaluateOrderVerificationChecks({
    order,
    allBusinessOrders: [order, duplicate],
    customer: customerOk,
    suppliers: [supplierOk],
    products: [productOk],
  });

  const byKey = new Map(audits.map((a) => [a.key, a]));
  assert.equal(byKey.get('payment')?.autoPassed, false);
  assert.equal(byKey.get('duplicate_customer')?.autoPassed, false);
  assert.equal(byKey.get('address_courier')?.autoPassed, false);
  assert.equal(byKey.get('supplier_stock')?.autoPassed, false);
  assert.equal(byKey.get('margin')?.autoPassed, false);
});

test('countCompletedVerificationChecks and isVerificationChecklistComplete track 5-step completion', () => {
  assert.equal(countCompletedVerificationChecks(undefined), 0);
  assert.equal(isVerificationChecklistComplete({ payment: true, margin: true }), false);
  assert.equal(
    isVerificationChecklistComplete({
      payment: true,
      duplicate_customer: true,
      address_courier: true,
      supplier_stock: true,
      margin: true,
    }),
    true
  );
});

test('syncChecklistFromEvidence never checks items without verified process execution proof', () => {
  const order = makeOrder({
    verificationChecklist: { payment: true, margin: true }, // unverified raw flags
    verificationEvidence: undefined,
  });
  const audits = evaluateOrderVerificationChecks({
    order,
    allBusinessOrders: [order],
    customer: customerOk,
    suppliers: [supplierOk],
    products: [productOk],
  });

  const synced = syncChecklistFromEvidence({ order, audits });
  assert.equal(countCompletedVerificationChecks(synced), 0);
});

test('executeOrderVerificationProcess auto-checks only genuinely passing processes and rejects failing ones', () => {
  const unpaidOrder = makeOrder({
    paymentStatus: 'PENDING',
    paymentMethod: 'TRANSFER_BANK',
  });
  const res = executeOrderVerificationProcess({
    order: unpaidOrder,
    targetKey: 'ALL_ELIGIBLE',
    actorName: 'Admin',
    allBusinessOrders: [unpaidOrder],
    customer: customerOk,
    suppliers: [supplierOk],
    products: [productOk],
  });

  assert.equal(res.verificationChecklist.payment, false);
  assert.equal(res.verificationChecklist.duplicate_customer, true);
  assert.equal(res.verificationChecklist.address_courier, true);
  assert.equal(res.verificationChecklist.supplier_stock, true);
  assert.equal(res.verificationChecklist.margin, true);
  assert.equal(res.rejectedKeys.length, 1);
  assert.equal(res.rejectedKeys[0].key, 'payment');
});

test('executeOrderVerificationProcess accepts WhatsApp supplier stock confirmation proof', () => {
  const lowCatalogOrder = makeOrder({
    items: [
      {
        id: 'oi-1',
        productId: 'prod-1',
        productName: 'Lampu Meja Minimalis',
        variantId: 'var-1',
        variantName: 'Putih',
        sku: 'LM-01',
        quantity: 25,
        sellingPrice: 150_000,
        purchaseCost: 80_000,
        supplierId: 'sup-1',
      },
    ],
  });

  const res = executeOrderVerificationProcess({
    order: lowCatalogOrder,
    targetKey: 'supplier_stock',
    actorName: 'Admin',
    allBusinessOrders: [lowCatalogOrder],
    customer: customerOk,
    suppliers: [supplierOk],
    products: [productOk],
    explicitMethod: 'WA_SUPPLIER_STOCK',
    explicitEvidenceRef: 'WA-FNT-9001',
    explicitSummary: 'Supplier balas READY 30 unit via Fonnte',
  });

  assert.equal(res.verificationChecklist.supplier_stock, true);
  assert.equal(res.verificationEvidence.supplier_stock?.evidenceRef, 'WA-FNT-9001');
});

test('evaluateOrderVerificationChecks blocks supplier_stock while waiting for supplier WA reply or when stock is empty', () => {
  const waitingOrder = makeOrder({
    stockCheckStatus: 'WAITING_SUPPLIER',
    stockCheckRequestedAt: '2026-12-12T09:10:00.000Z',
  });
  const waitingAudits = evaluateOrderVerificationChecks({
    order: waitingOrder,
    allBusinessOrders: [waitingOrder],
    customer: customerOk,
    suppliers: [supplierOk],
    products: [productOk],
  });
  const waitingStock = waitingAudits.find((a) => a.key === 'supplier_stock');
  assert.equal(waitingStock?.autoPassed, false);
  assert.match(waitingStock?.auditDetail || '', /menunggu/i);

  const emptyOrder = makeOrder({
    stockCheckStatus: 'STOCK_EMPTY',
    stockCheckRespondedAt: '2026-12-12T09:15:00.000Z',
    stockCheckSummary: 'Supplier membalas stok sedang kosong.',
  });
  const emptyAudits = evaluateOrderVerificationChecks({
    order: emptyOrder,
    allBusinessOrders: [emptyOrder],
    customer: customerOk,
    suppliers: [supplierOk],
    products: [productOk],
  });
  const emptyStock = emptyAudits.find((a) => a.key === 'supplier_stock');
  assert.equal(emptyStock?.autoPassed, false);
  assert.match(emptyStock?.auditDetail || '', /kosong/i);
});

test('evaluateOrderMarginSafety classifies SAFE, THIN, and UNSAFE margins accurately', () => {
  const safeOrder = makeOrder(); // 300k net, 160k cogs, 18k fee, 20k ads => +102k (34%)
  const safeEval = evaluateOrderMarginSafety(safeOrder);
  assert.equal(safeEval.isSafe, true);
  assert.equal(safeEval.safetyLevel, 'SAFE');
  assert.match(safeEval.statusLabel, /Aman/i);

  const thinOrder = makeOrder({
    adCostAttributed: 105_000, // +17k net => ~5.7% (<10%)
  });
  const thinEval = evaluateOrderMarginSafety(thinOrder);
  assert.equal(thinEval.isSafe, false);
  assert.equal(thinEval.safetyLevel, 'THIN');
  assert.match(thinEval.statusLabel, /Kurang Aman/i);

  const zeroMarginOrder = makeOrder({
    adCostAttributed: 122_000, // 300k - 160k - 18k - 122k = 0
  });
  const zeroEval = evaluateOrderMarginSafety(zeroMarginOrder);
  assert.equal(zeroEval.isSafe, false);
  assert.equal(zeroEval.safetyLevel, 'UNSAFE');
  assert.match(zeroEval.statusLabel, /Rp 0/i);

  const unsafeOrder = makeOrder({
    adCostAttributed: 140_000, // -18k net
  });
  const unsafeEval = evaluateOrderMarginSafety(unsafeOrder);
  assert.equal(unsafeEval.isSafe, false);
  assert.equal(unsafeEval.safetyLevel, 'UNSAFE');
  assert.match(unsafeEval.statusLabel, /Tidak Aman/i);
});

test('buildMarginRemediationPlan computes recovery gaps, cheaper supplier options, and 4-step SOP when margin <= 0', () => {
  const cheaperSupplier: Supplier = {
    ...supplierOk,
    id: 'sup-2',
    code: 'SUP-02',
    name: 'Grosir Jaya Jakarta',
    city: 'Jakarta Barat',
  };
  const prodWithCheaperAlt: Product = {
    ...productOk,
    supplierLinks: [
      ...productOk.supplierLinks,
      {
        supplierId: 'sup-2',
        supplierSku: 'SUP2-LM-01',
        purchasePrice: 55_000, // saves 25k/unit => 50k total
        stockAvailable: 20,
        leadTimeHours: 12,
        isPrimary: false,
        lastUpdated: '2026-12-01T00:00:00Z',
      },
    ],
  };

  const zeroOrder = makeOrder({
    adCostAttributed: 122_000, // estNetProfit = 0
  });
  const plan = buildMarginRemediationPlan({
    order: zeroOrder,
    suppliers: [supplierOk, cheaperSupplier],
    products: [prodWithCheaperAlt],
  });

  assert.equal(plan.isRemediationRequired, true);
  assert.equal(plan.isZeroOrNegative, true);
  assert.equal(plan.breakEvenGapRp, 1);
  assert.equal(plan.safeMarginGapRp, 30_000); // 10% of 300k
  assert.equal(plan.cheaperSupplierOptions.length, 1);
  assert.equal(plan.cheaperSupplierOptions[0].supplierId, 'sup-2');
  assert.equal(plan.cheaperSupplierOptions[0].cogsSavings, 50_000);
  assert.equal(plan.cheaperSupplierOptions[0].projectedSafetyLevel, 'SAFE');
  assert.equal(plan.steps.length, 4);
  assert.equal(plan.steps[1].code, 'SWITCH_OR_NEGOTIATE_SUPPLIER');
});

