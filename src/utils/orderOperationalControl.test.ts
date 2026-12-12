import test from 'node:test';
import assert from 'node:assert/strict';
import { getStageOperationalControlSpec } from './orderOperationalControl';
import type { Order, Product, Supplier } from '../types/domain';

const supplier: Supplier = {
  id: 'sup-1',
  businessId: 'biz-1',
  code: 'SUP-01',
  name: 'Sentra Home Bandung',
  businessName: 'PT Sentra Home',
  contactPerson: 'Hendra',
  phone: '022-123456',
  whatsapp: '6281200001111',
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

const product: Product = {
  id: 'prod-1',
  businessId: 'biz-1',
  sku: 'LM-01',
  name: 'Lampu Meja',
  description: 'Lampu',
  category: 'Rumah',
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
      attributes: 'Putih',
      sellingPrice: 150_000,
      supplierCost: 80_000,
      supplierStock: 20,
      minStockAlert: 3,
    },
  ],
  supplierLinks: [
    {
      supplierId: 'sup-1',
      supplierSku: 'SUP-LM-01',
      purchasePrice: 80_000,
      stockAvailable: 20,
      leadTimeHours: 12,
      isPrimary: true,
      lastUpdated: '2026-12-01T00:00:00Z',
    },
  ],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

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
    shippingAddress: 'Jl. Melati No. 12, Jakarta Selatan',
    items: [
      {
        id: 'oi-1',
        productId: 'prod-1',
        productName: 'Lampu Meja',
        variantId: 'var-1',
        variantName: 'Putih',
        sku: 'LM-01',
        quantity: 1,
        sellingPrice: 150_000,
        purchaseCost: 80_000,
        supplierId: 'sup-1',
      },
    ],
    subtotal: 150_000,
    discount: 0,
    shippingFeeCharged: 15_000,
    marketplaceFee: 9_000,
    adCostAttributed: 10_000,
    totalOrderValue: 165_000,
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

test('NEW stage returns ordered workflowSteps requiring complete address/courier before VERIFICATION', () => {
  const incompleteOrder = makeOrder({
    fulfillmentStatus: 'NEW',
    shippingAddress: 'Jakarta',
    shippingProvider: '',
  });
  const specIncomplete = getStageOperationalControlSpec({
    order: incompleteOrder,
    allBusinessOrders: [incompleteOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specIncomplete.canAdvancePrimary, false);
  assert.equal(specIncomplete.primaryNextStatus, 'VERIFICATION');
  assert.equal(specIncomplete.workflowSteps.length, 4);
  assert.equal(specIncomplete.workflowSteps[0].controlType, 'CONFIRM_ORDER_DATA');
  assert.equal(specIncomplete.workflowSteps[0].status, 'pending');
  assert.equal(specIncomplete.workflowSteps[3].controlType, 'ADVANCE_STAGE');
  assert.equal(specIncomplete.workflowSteps[3].status, 'blocked');

  const completeOrder = makeOrder({ fulfillmentStatus: 'NEW' });
  const specComplete = getStageOperationalControlSpec({
    order: completeOrder,
    allBusinessOrders: [completeOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specComplete.canAdvancePrimary, true);
  assert.equal(specComplete.workflowSteps[0].status, 'done');
  assert.equal(specComplete.workflowSteps[3].status, 'pending');
});

test('VERIFICATION stage blocks advance until 5/5 checklist is complete and exposes embedded step controls', () => {
  const order = makeOrder({ fulfillmentStatus: 'VERIFICATION' });
  const spec = getStageOperationalControlSpec({
    order,
    allBusinessOrders: [order],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(spec.canAdvancePrimary, false);
  assert.ok(spec.blockReason);
  assert.equal(spec.workflowSteps.length, 6);
  assert.deepEqual(
    spec.workflowSteps.map((s) => s.controlType),
    [
      'VERIFY_PAYMENT_OR_COD',
      'AUDIT_DUPLICATE_CUSTOMER',
      'AUDIT_ADDRESS_COURIER',
      'AUDIT_SUPPLIER_STOCK',
      'AUDIT_MARGIN',
      'ADVANCE_STAGE',
    ]
  );
  assert.equal(spec.workflowSteps[5].status, 'blocked');
  assert.ok(spec.waActions.some((a) => a.partyType === 'SUPPLIER' && a.intent === 'TANYA_STOK'));
});

test('VERIFICATION stage handles Prepaid pending, COD Medium, and COD High payment evaluations', () => {
  const prepaidPending = makeOrder({
    fulfillmentStatus: 'VERIFICATION',
    paymentStatus: 'UNPAID',
    paymentMethod: 'TRANSFER_BANK',
  });
  const prepaidSpec = getStageOperationalControlSpec({
    order: prepaidPending,
    allBusinessOrders: [prepaidPending],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(prepaidSpec.paymentEvaluation.paymentPath, 'MANUAL_TRANSFER');
  assert.equal(prepaidSpec.workflowSteps[0].status, 'pending');

  const codHigh = makeOrder({
    fulfillmentStatus: 'VERIFICATION',
    paymentStatus: 'UNPAID',
    paymentMethod: 'COD',
    channelType: 'WhatsApp',
    totalOrderValue: 950_000,
    subtotal: 935_000,
    shippingFeeCharged: 15_000,
    shippingAddress: 'Jl Mawar',
  });
  const codHighSpec = getStageOperationalControlSpec({
    order: codHigh,
    allBusinessOrders: [codHigh],
    customer: {
      id: 'cust-1',
      businessId: 'biz-1',
      name: 'Budi Santoso',
      phone: '08120001111',
      whatsapp: '628120001111',
      email: 'budi@example.com',
      city: 'Jakarta',
      segment: 'AT_RISK',
      tags: [],
      addresses: [],
      notes: [],
      followUpDate: null,
      createdAt: '2026-01-01T00:00:00Z',
    },
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(codHighSpec.paymentEvaluation.paymentPath, 'COD');
  assert.equal(codHighSpec.paymentEvaluation.riskLevel, 'HIGH');
  assert.ok(codHighSpec.workflowSteps[0].description.includes('Skor Risiko'));
});

test('VERIFIED, WAITING FOR SUPPLIER, and SUPPLIER PROCESSING expose inline PO and packing workflow steps', () => {
  const verifiedOrder = makeOrder({ fulfillmentStatus: 'VERIFIED' });
  const verifiedSpec = getStageOperationalControlSpec({
    order: verifiedOrder,
    allBusinessOrders: [verifiedOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(verifiedSpec.primaryNextStatus, 'WAITING FOR SUPPLIER');
  assert.ok(verifiedSpec.workflowSteps.some((s) => s.controlType === 'CREATE_PO'));

  const waitingOrder = makeOrder({ fulfillmentStatus: 'WAITING FOR SUPPLIER' });
  const waitingSpec = getStageOperationalControlSpec({
    order: waitingOrder,
    allBusinessOrders: [waitingOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(waitingSpec.primaryNextStatus, 'SUPPLIER PROCESSING');
  assert.ok(waitingSpec.workflowSteps.some((s) => s.controlType === 'WA_SEND_PO'));
  assert.ok(waitingSpec.workflowSteps.some((s) => s.controlType === 'CONFIRM_SUPPLIER_PO'));

  const processingOrder = makeOrder({ fulfillmentStatus: 'SUPPLIER PROCESSING' });
  const processingSpec = getStageOperationalControlSpec({
    order: processingOrder,
    allBusinessOrders: [processingOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(processingSpec.primaryNextStatus, 'READY TO SHIP');
  assert.ok(processingSpec.workflowSteps.some((s) => s.controlType === 'MONITOR_PACKING'));
});

test('READY TO SHIP stage blocks SHIPPED until tracking number is provided and embeds INPUT_TRACKING step', () => {
  const orderNoResi = makeOrder({ fulfillmentStatus: 'READY TO SHIP', trackingNumber: '' });
  const spec1 = getStageOperationalControlSpec({
    order: orderNoResi,
    allBusinessOrders: [orderNoResi],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(spec1.canAdvancePrimary, false);
  assert.equal(spec1.workflowSteps[0].controlType, 'INPUT_TRACKING');
  assert.equal(spec1.workflowSteps[0].status, 'pending');
  assert.equal(spec1.workflowSteps[2].status, 'blocked');

  const orderWithResi = makeOrder({
    fulfillmentStatus: 'READY TO SHIP',
    trackingNumber: 'JNE882910023',
  });
  const spec2 = getStageOperationalControlSpec({
    order: orderWithResi,
    allBusinessOrders: [orderWithResi],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(spec2.canAdvancePrimary, true);
  assert.equal(spec2.primaryNextStatus, 'SHIPPED');
  assert.equal(spec2.workflowSteps[0].status, 'done');
  assert.equal(spec2.workflowSteps[2].status, 'pending');
});

test('SHIPPED, DELIVERED, COMPLETED, and FAILED DELIVERY return tailored workflowSteps and allowedNextStatuses', () => {
  const shipped = makeOrder({ fulfillmentStatus: 'SHIPPED', trackingNumber: 'JNE123456' });
  const shippedSpec = getStageOperationalControlSpec({
    order: shipped,
    allBusinessOrders: [shipped],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(shippedSpec.primaryNextStatus, 'DELIVERED');
  assert.ok(shippedSpec.allowedNextStatuses.includes('FAILED DELIVERY'));

  const deliveredCod = makeOrder({
    fulfillmentStatus: 'DELIVERED',
    paymentStatus: 'UNPAID',
    paymentMethod: 'COD',
  });
  const deliveredSpec = getStageOperationalControlSpec({
    order: deliveredCod,
    allBusinessOrders: [deliveredCod],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(deliveredSpec.primaryNextStatus, 'COMPLETED');
  assert.equal(deliveredSpec.workflowSteps[0].controlType, 'SETTLE_PAYMENT');
  assert.equal(deliveredSpec.workflowSteps[0].status, 'pending');

  const completed = makeOrder({ fulfillmentStatus: 'COMPLETED', paymentStatus: 'PAID' });
  const completedSpec = getStageOperationalControlSpec({
    order: completed,
    allBusinessOrders: [completed],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(completedSpec.primaryNextStatus, null);
  assert.equal(completedSpec.workflowSteps[1].controlType, 'WA_RETENTION');

  const failed = makeOrder({ fulfillmentStatus: 'FAILED DELIVERY' });
  const failedSpec = getStageOperationalControlSpec({
    order: failed,
    allBusinessOrders: [failed],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(failedSpec.primaryNextStatus, 'SHIPPED');
  assert.equal(failedSpec.workflowSteps[0].controlType, 'EXCEPTION_COORDINATION');
  assert.ok(failedSpec.allowedNextStatuses.includes('RETURNED'));
});

