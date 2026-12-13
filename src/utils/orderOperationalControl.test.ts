import test from 'node:test';
import assert from 'node:assert/strict';
import { ORDER_PROGRESS_PHASES } from './businessLogic';
import {
  buildWizardStageSummary,
  canAdvanceWizardStep,
  canRerunWizardStep,
  canResetWizardStep,
  getMaxUnlockedWizardStepIndex,
  getOrderStageLifecycleControls,
  getPhaseOperationalControlSpec,
  getStageOperationalControlSpec,
  isWizardStepLocked,
} from './orderOperationalControl';
import type { Conversation, Order, Product, Supplier } from '../types/domain';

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

test('legacy NEW status normalizes seamlessly to VERIFICATION as the first pipeline stage', () => {
  const legacyOrder = makeOrder({
    fulfillmentStatus: 'NEW',
    shippingAddress: 'Jakarta',
    shippingProvider: '',
  });
  const spec = getStageOperationalControlSpec({
    order: legacyOrder,
    allBusinessOrders: [legacyOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(spec.stage, 'VERIFICATION');
  assert.equal(spec.primaryNextStatus, 'VERIFIED');
  assert.equal(spec.canAdvancePrimary, false);
  assert.equal(spec.workflowSteps.length, 7);
  assert.equal(spec.workflowSteps[0].controlType, 'AUDIT_DUPLICATE_CUSTOMER');
  assert.equal(spec.workflowSteps[1].controlType, 'AUDIT_ADDRESS_COURIER');
  assert.equal(spec.workflowSteps[2].controlType, 'AUDIT_SUPPLIER_STOCK');
  assert.equal(spec.workflowSteps[3].controlType, 'AUDIT_MARGIN');
  assert.equal(spec.workflowSteps[4].controlType, 'WA_BUYER_INVOICE');
  assert.equal(spec.workflowSteps[5].controlType, 'VERIFY_PAYMENT_OR_COD');
  assert.equal(spec.workflowSteps[6].controlType, 'ADVANCE_STAGE');
  assert.equal(spec.workflowSteps[6].status, 'blocked');
});

test('VERIFICATION stage blocks advance until audit, invoice, and payment are complete and exposes separated invoice & payment controls', () => {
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
  assert.equal(spec.workflowSteps.length, 7);
  assert.deepEqual(
    spec.workflowSteps.map((s) => s.controlType),
    [
      'AUDIT_DUPLICATE_CUSTOMER',
      'AUDIT_ADDRESS_COURIER',
      'AUDIT_SUPPLIER_STOCK',
      'AUDIT_MARGIN',
      'WA_BUYER_INVOICE',
      'VERIFY_PAYMENT_OR_COD',
      'ADVANCE_STAGE',
    ]
  );
  assert.equal(spec.workflowSteps[6].status, 'blocked');
  assert.ok(spec.waActions.some((a) => a.partyType === 'SUPPLIER' && a.intent === 'TANYA_STOK'));
});

test('VERIFICATION separates Kirim Invoice (Step 5) from Validasi Pembayaran/COD (Step 6) with locking and reset support', () => {
  const auditedPrePayOrder = makeOrder({
    fulfillmentStatus: 'VERIFICATION',
    paymentStatus: 'UNPAID',
    paymentMethod: 'TRANSFER_BANK',
    verificationChecklist: {
      supplier_stock: true,
      address_courier: true,
      duplicate_customer: true,
      margin: true,
      payment: false,
    },
    verificationEvidence: {
      supplier_stock: {
        key: 'supplier_stock',
        verified: true,
        method: 'WA_SUPPLIER_STOCK',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:01:00.000Z',
        evidenceRef: 'STK-01',
        summary: 'Ready',
      },
      address_courier: {
        key: 'address_courier',
        verified: true,
        method: 'ADDRESS_COURIER_AUDIT',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:02:00.000Z',
        evidenceRef: 'ADR-01',
        summary: 'Lengkap',
      },
      duplicate_customer: {
        key: 'duplicate_customer',
        verified: true,
        method: 'DUPLICATE_CUSTOMER_AUDIT',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:03:00.000Z',
        evidenceRef: 'DUP-01',
        summary: 'Aman',
      },
      margin: {
        key: 'margin',
        verified: true,
        method: 'MARGIN_AUDIT',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:04:00.000Z',
        evidenceRef: 'MRG-01',
        summary: 'Positif',
      },
    },
  });

  // Before invoice sent: Step 5 (invoice) is unlocked & pending, Step 6 (payment) is locked
  const specBeforeInvoice = getStageOperationalControlSpec({
    order: auditedPrePayOrder,
    allBusinessOrders: [auditedPrePayOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specBeforeInvoice.workflowSteps[4].id, 'step-ver-invoice');
  assert.equal(specBeforeInvoice.workflowSteps[4].status, 'pending');
  assert.equal(specBeforeInvoice.workflowSteps[5].id, 'step-ver-payment');
  assert.equal(specBeforeInvoice.workflowSteps[5].status, 'pending');
  assert.equal(isWizardStepLocked(specBeforeInvoice.workflowSteps, 4), false);
  assert.equal(isWizardStepLocked(specBeforeInvoice.workflowSteps, 5), true);

  // After sending invoice via WA: Step 5 becomes done and Step 6 unlocks, without marking payment done
  const afterInvoiceOrder = makeOrder({
    ...auditedPrePayOrder,
    operationalLogs: [
      {
        id: 'op-inv-1',
        stage: 'VERIFICATION',
        actionCode: 'WA_KIRIM_INVOICE',
        label: 'Kirim Invoice WA',
        actor: 'Admin',
        timestamp: '2026-12-12T09:10:00.000Z',
        detail: 'Invoice dikirim ke pembeli',
        targetParty: 'CUSTOMER',
      },
    ],
  });
  const specAfterInvoice = getStageOperationalControlSpec({
    order: afterInvoiceOrder,
    allBusinessOrders: [afterInvoiceOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specAfterInvoice.workflowSteps[4].status, 'done');
  assert.equal(specAfterInvoice.workflowSteps[4].waExchange?.state, 'WAITING_REPLY');
  assert.equal(specAfterInvoice.workflowSteps[5].status, 'pending');
  assert.equal(specAfterInvoice.workflowSteps[5].waExchange?.state, 'NOT_SENT');
  assert.equal(isWizardStepLocked(specAfterInvoice.workflowSteps, 5), false);
  assert.equal(isWizardStepLocked(specAfterInvoice.workflowSteps, 6), true);

  // Resetting step-ver-invoice reverts Step 5 to pending and re-locks Step 6 & Step 7 even if payment was verified
  const resetInvoiceOrder = makeOrder({
    ...afterInvoiceOrder,
    paymentStatus: 'PAID',
    verificationChecklist: {
      ...auditedPrePayOrder.verificationChecklist!,
      payment: true,
    },
    verificationEvidence: {
      ...auditedPrePayOrder.verificationEvidence,
      payment: {
        key: 'payment',
        verified: true,
        method: 'AUTO_GATEWAY',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:15:00.000Z',
        evidenceRef: 'MUT-001',
        summary: 'Lunas',
      },
    },
    wizardStepResets: {
      'step-ver-invoice': '2026-12-12T09:20:00.000Z',
    },
  });
  const specResetInvoice = getStageOperationalControlSpec({
    order: resetInvoiceOrder,
    allBusinessOrders: [resetInvoiceOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specResetInvoice.workflowSteps[4].status, 'pending');
  assert.equal(specResetInvoice.canAdvancePrimary, false);
  assert.equal(isWizardStepLocked(specResetInvoice.workflowSteps, 5), true);
  assert.equal(isWizardStepLocked(specResetInvoice.workflowSteps, 6), true);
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
  const prepaidPayStep = prepaidSpec.workflowSteps.find(
    (s) => s.controlType === 'VERIFY_PAYMENT_OR_COD'
  )!;
  assert.equal(prepaidPayStep.status, 'pending');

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
  const codPayStep = codHighSpec.workflowSteps.find(
    (s) => s.controlType === 'VERIFY_PAYMENT_OR_COD'
  )!;
  assert.ok(codPayStep.description.includes('Skor Risiko'));
  assert.ok(codPayStep.processResult?.rows.some((r) => r.label === 'Status Chat WA Pembeli'));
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

test('READY TO SHIP stage blocks SHIPPED until tracking number AND buyer WA notification are done', () => {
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

  const orderWithResiOnly = makeOrder({
    fulfillmentStatus: 'READY TO SHIP',
    trackingNumber: 'JNE882910023',
  });
  const spec2 = getStageOperationalControlSpec({
    order: orderWithResiOnly,
    allBusinessOrders: [orderWithResiOnly],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(spec2.canAdvancePrimary, false);
  assert.equal(spec2.workflowSteps[0].status, 'done');
  assert.equal(spec2.workflowSteps[1].status, 'pending');
  assert.equal(spec2.workflowSteps[2].status, 'blocked');
  assert.equal(isWizardStepLocked(spec2.workflowSteps, 2), true);

  const orderWithResiAndOutboundOnly = makeOrder({
    fulfillmentStatus: 'READY TO SHIP',
    trackingNumber: 'JNE882910023',
    operationalLogs: [
      {
        id: 'op-rts-wa',
        stage: 'READY TO SHIP',
        actionCode: 'WA_KIRIM_STATUS_PESANAN',
        label: 'WA Resi Pembeli',
        actor: 'Admin',
        timestamp: '2026-12-12T09:20:00.000Z',
        detail: 'OK',
        targetParty: 'CUSTOMER',
      },
    ],
  });
  const specWaitingReply = getStageOperationalControlSpec({
    order: orderWithResiAndOutboundOnly,
    allBusinessOrders: [orderWithResiAndOutboundOnly],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specWaitingReply.canAdvancePrimary, false);
  assert.equal(specWaitingReply.workflowSteps[1].status, 'pending');
  assert.equal(specWaitingReply.workflowSteps[1].waExchange?.state, 'WAITING_REPLY');
  assert.equal(specWaitingReply.workflowSteps[2].status, 'blocked');

  const orderWithResiAndWaReply = makeOrder({
    ...orderWithResiAndOutboundOnly,
    operationalLogs: [
      {
        id: 'op-rts-wa-reply',
        stage: 'READY TO SHIP',
        actionCode: 'WA_REPLY_CUSTOMER',
        label: 'Balasan WA Pembeli Diterima',
        actor: 'Budi Santoso',
        timestamp: '2026-12-12T09:22:00.000Z',
        detail: 'Siap kak, resi diterima',
        targetParty: 'CUSTOMER',
      },
      ...(orderWithResiAndOutboundOnly.operationalLogs || []),
    ],
  });
  const spec3 = getStageOperationalControlSpec({
    order: orderWithResiAndWaReply,
    allBusinessOrders: [orderWithResiAndWaReply],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(spec3.canAdvancePrimary, true);
  assert.equal(spec3.primaryNextStatus, 'SHIPPED');
  assert.equal(spec3.workflowSteps[0].status, 'done');
  assert.equal(spec3.workflowSteps[1].status, 'done');
  assert.equal(spec3.workflowSteps[1].waExchange?.state, 'REPLIED');
  assert.equal(spec3.workflowSteps[2].status, 'pending');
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

test('wizard step progression blocks advancing past pending or blocked steps until done', () => {
  const verOrder = makeOrder({ fulfillmentStatus: 'VERIFICATION' });
  const verSpec1 = getStageOperationalControlSpec({
    order: verOrder,
    allBusinessOrders: [verOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(getMaxUnlockedWizardStepIndex(verSpec1.workflowSteps), 0);
  assert.equal(isWizardStepLocked(verSpec1.workflowSteps, 1), true);

  const verAfterStep1 = makeOrder({
    fulfillmentStatus: 'VERIFICATION',
    verificationChecklist: {
      payment: false,
      duplicate_customer: true,
      address_courier: false,
      supplier_stock: false,
      margin: false,
    },
    verificationEvidence: {
      duplicate_customer: {
        key: 'duplicate_customer',
        verified: true,
        method: 'DUPLICATE_CUSTOMER_AUDIT',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:10:00Z',
        evidenceRef: 'DUP-001',
        summary: 'Bebas duplikat',
      },
    },
  });
  const verSpec2 = getStageOperationalControlSpec({
    order: verAfterStep1,
    allBusinessOrders: [verAfterStep1],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(canAdvanceWizardStep(verSpec2.workflowSteps[0]), true);
  assert.equal(canAdvanceWizardStep(verSpec2.workflowSteps[1]), false);
  assert.equal(getMaxUnlockedWizardStepIndex(verSpec2.workflowSteps), 1);
  assert.equal(isWizardStepLocked(verSpec2.workflowSteps, 0), false);
  assert.equal(isWizardStepLocked(verSpec2.workflowSteps, 1), false);
  assert.equal(isWizardStepLocked(verSpec2.workflowSteps, 2), true);
  assert.equal(isWizardStepLocked(verSpec2.workflowSteps, 5), true);

  // Operational stages also enforce non-skippable step ordering
  const rtsTrackingOnly = makeOrder({
    fulfillmentStatus: 'READY TO SHIP',
    trackingNumber: 'JNE99001122',
  });
  const rtsSpec = getStageOperationalControlSpec({
    order: rtsTrackingOnly,
    allBusinessOrders: [rtsTrackingOnly],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(canAdvanceWizardStep(rtsSpec.workflowSteps[0]), true);
  assert.equal(canAdvanceWizardStep(rtsSpec.workflowSteps[1]), false);
  assert.equal(getMaxUnlockedWizardStepIndex(rtsSpec.workflowSteps), 1);
  assert.equal(isWizardStepLocked(rtsSpec.workflowSteps, 2), true);
});

test('wizardStepResets and stageResetTimestamps revert done steps to pending and re-lock downstream steps', () => {
  const verifiedResetOrder = makeOrder({
    fulfillmentStatus: 'VERIFIED',
    verificationChecklist: {
      payment: true,
      duplicate_customer: true,
      address_courier: true,
      supplier_stock: true,
      margin: true,
    },
    wizardStepResets: {
      'step-vfd-buyer': '2026-12-12T10:00:00.000Z',
    },
    operationalLogs: [
      {
        id: 'op-1-reply',
        stage: 'VERIFIED',
        actionCode: 'WA_REPLY_CUSTOMER',
        label: 'Balasan WA Pembeli',
        actor: 'Budi Santoso',
        timestamp: '2026-12-12T09:32:00.000Z',
        detail: 'Baik kak',
        targetParty: 'CUSTOMER',
      },
      {
        id: 'op-1',
        stage: 'VERIFIED',
        actionCode: 'WA_KIRIM_STATUS_PESANAN',
        label: 'Kirim Status WA',
        actor: 'Owner',
        timestamp: '2026-12-12T09:30:00.000Z',
        detail: 'Terkirim',
        targetParty: 'CUSTOMER',
      },
    ],
  });

  const specAfterReset = getStageOperationalControlSpec({
    order: verifiedResetOrder,
    allBusinessOrders: [verifiedResetOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });

  assert.equal(specAfterReset.workflowSteps[0].status, 'pending');
  assert.equal(specAfterReset.canAdvancePrimary, false);
  assert.equal(isWizardStepLocked(specAfterReset.workflowSteps, 1), true);
  assert.equal(isWizardStepLocked(specAfterReset.workflowSteps, 2), true);

  // Stage-level reset invalidates prior WA logs until a newer outbound + reply arrives after reset timestamp
  const stageResetOrder = makeOrder({
    fulfillmentStatus: 'VERIFIED',
    verificationChecklist: {
      payment: true,
      duplicate_customer: true,
      address_courier: true,
      supplier_stock: true,
      margin: true,
    },
    stageResetTimestamps: {
      VERIFIED: '2026-12-12T10:00:00.000Z',
    },
    operationalLogs: [
      {
        id: 'op-old-reply',
        stage: 'VERIFIED',
        actionCode: 'WA_REPLY_CUSTOMER',
        label: 'Balasan WA Lama',
        actor: 'Budi Santoso',
        timestamp: '2026-12-12T09:32:00.000Z',
        detail: 'Lama',
        targetParty: 'CUSTOMER',
      },
      {
        id: 'op-old',
        stage: 'VERIFIED',
        actionCode: 'WA_KIRIM_STATUS_PESANAN',
        label: 'Kirim Status WA',
        actor: 'Owner',
        timestamp: '2026-12-12T09:30:00.000Z',
        detail: 'Lama',
        targetParty: 'CUSTOMER',
      },
    ],
  });
  const stageResetSpec = getStageOperationalControlSpec({
    order: stageResetOrder,
    allBusinessOrders: [stageResetOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(stageResetSpec.workflowSteps[0].status, 'pending');

  const reSentOnlyOrder = makeOrder({
    ...stageResetOrder,
    operationalLogs: [
      {
        id: 'op-new',
        stage: 'VERIFIED',
        actionCode: 'WA_KIRIM_STATUS_PESANAN',
        label: 'Kirim Status WA',
        actor: 'Owner',
        timestamp: '2026-12-12T10:05:00.000Z',
        detail: 'Baru',
        targetParty: 'CUSTOMER',
      },
      ...(stageResetOrder.operationalLogs || []),
    ],
  });
  const reSentSpec = getStageOperationalControlSpec({
    order: reSentOnlyOrder,
    allBusinessOrders: [reSentOnlyOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(reSentSpec.workflowSteps[0].status, 'pending');
  assert.equal(reSentSpec.workflowSteps[0].waExchange?.state, 'WAITING_REPLY');

  const reExecutedOrder = makeOrder({
    ...reSentOnlyOrder,
    operationalLogs: [
      {
        id: 'op-new-reply',
        stage: 'VERIFIED',
        actionCode: 'WA_REPLY_CUSTOMER',
        label: 'Balasan WA Pembeli Baru',
        actor: 'Budi Santoso',
        timestamp: '2026-12-12T10:07:00.000Z',
        detail: 'Siap kak',
        targetParty: 'CUSTOMER',
      },
      ...(reSentOnlyOrder.operationalLogs || []),
    ],
  });
  const reExecutedSpec = getStageOperationalControlSpec({
    order: reExecutedOrder,
    allBusinessOrders: [reExecutedOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(reExecutedSpec.workflowSteps[0].status, 'done');
  assert.equal(reExecutedSpec.workflowSteps[0].waExchange?.state, 'REPLIED');
});

test('canResetWizardStep, canRerunWizardStep, and getOrderStageLifecycleControls enforce stage and step rules', () => {
  const readyOrder = makeOrder({
    fulfillmentStatus: 'READY TO SHIP',
    trackingNumber: 'JNE99887766',
  });
  const rtsSpec = getStageOperationalControlSpec({
    order: readyOrder,
    allBusinessOrders: [readyOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });

  // Done tracking step can be reset and re-run; advance step cannot
  assert.equal(canResetWizardStep(readyOrder, rtsSpec.workflowSteps[0]), true);
  assert.equal(canRerunWizardStep(readyOrder, rtsSpec.workflowSteps[0]), true);
  assert.equal(canResetWizardStep(readyOrder, rtsSpec.workflowSteps[2]), false);
  assert.equal(canRerunWizardStep(readyOrder, rtsSpec.workflowSteps[2]), false);

  // Blocked margin verification step can also be re-run
  const negativeMarginOrder = makeOrder({
    fulfillmentStatus: 'VERIFICATION',
    adCostAttributed: 100_000,
  });
  const negSpec = getStageOperationalControlSpec({
    order: negativeMarginOrder,
    allBusinessOrders: [negativeMarginOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  const marginStep = negSpec.workflowSteps.find((s) => s.controlType === 'AUDIT_MARGIN')!;
  assert.equal(marginStep.status, 'blocked');
  assert.match(marginStep.blockReason || '', /Prosedur Penanggulangan Margin/i);
  assert.ok(
    marginStep.processResult?.rows.some((r) => r.label.includes('Perbaikan Min.'))
  );
  assert.equal(canRerunWizardStep(negativeMarginOrder, marginStep), true);

  // Lifecycle controls on active stage vs inspecting earlier stage
  const activeCtrl = getOrderStageLifecycleControls({
    order: readyOrder,
    inspectedStage: 'READY TO SHIP',
  });
  assert.equal(activeCtrl.isViewingActiveStage, true);
  assert.equal(activeCtrl.canRollbackToInspectedStage, false);
  assert.equal(activeCtrl.canRerunInspectedStage, true);
  assert.equal(activeCtrl.canResetActiveStageWizard, true);
  assert.equal(activeCtrl.canCancelOrder, true);
  assert.equal(activeCtrl.previousStage, 'SUPPLIER PROCESSING');
  assert.ok(activeCtrl.allowedRollbackStages.includes('VERIFICATION'));
  assert.equal(activeCtrl.allowedRollbackStages.includes('NEW'), false);

  const previewEarlierCtrl = getOrderStageLifecycleControls({
    order: readyOrder,
    inspectedStage: 'VERIFICATION',
  });
  assert.equal(previewEarlierCtrl.isViewingActiveStage, false);
  assert.equal(previewEarlierCtrl.canRollbackToInspectedStage, true);
  assert.equal(previewEarlierCtrl.canRerunInspectedStage, true);
  assert.equal(previewEarlierCtrl.canResetActiveStageWizard, false);

  // Completed terminal order cannot roll back to earlier stages, but its active stage wizard can still be reset/rerun
  const completedOrder = makeOrder({ fulfillmentStatus: 'COMPLETED' });
  const cmpEarlierCtrl = getOrderStageLifecycleControls({
    order: completedOrder,
    inspectedStage: 'VERIFICATION',
  });
  assert.equal(cmpEarlierCtrl.isTerminalLocked, true);
  assert.equal(cmpEarlierCtrl.canRollbackToInspectedStage, false);
  assert.equal(cmpEarlierCtrl.canRerunInspectedStage, false);
  assert.equal(cmpEarlierCtrl.canCancelOrder, false);

  const cmpActiveCtrl = getOrderStageLifecycleControls({
    order: completedOrder,
    inspectedStage: 'COMPLETED',
  });
  assert.equal(cmpActiveCtrl.canRerunInspectedStage, true);
  assert.equal(cmpActiveCtrl.canResetActiveStageWizard, true);
});

test('freshly cancelled order begins exception wizard at Step 1 pending until coordination occurs', () => {
  const cancelledOrder = makeOrder({
    fulfillmentStatus: 'CANCELLED',
    operationalLogs: [
      {
        id: 'op-cxl',
        stage: 'CANCELLED',
        actionCode: 'STAGE_CANCELLED',
        label: 'Pembatalan Pesanan dari Kontrol Tahap',
        actor: 'Owner',
        timestamp: '2026-12-12T10:00:00.000Z',
        detail: 'Dibatalkan',
      },
    ],
  });
  const specBeforeWa = getStageOperationalControlSpec({
    order: cancelledOrder,
    allBusinessOrders: [cancelledOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specBeforeWa.workflowSteps[0].controlType, 'EXCEPTION_COORDINATION');
  assert.equal(specBeforeWa.workflowSteps[0].status, 'pending');

  const afterWaOutboundOnlyOrder = makeOrder({
    ...cancelledOrder,
    operationalLogs: [
      {
        id: 'op-wa',
        stage: 'CANCELLED',
        actionCode: 'WA_KIRIM_STATUS_PESANAN',
        label: 'Hubungi Pembeli (WA)',
        actor: 'Owner',
        timestamp: '2026-12-12T10:05:00.000Z',
        detail: 'Terkirim',
        targetParty: 'CUSTOMER',
      },
      ...(cancelledOrder.operationalLogs || []),
    ],
  });
  const specWaitingWa = getStageOperationalControlSpec({
    order: afterWaOutboundOnlyOrder,
    allBusinessOrders: [afterWaOutboundOnlyOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specWaitingWa.workflowSteps[0].status, 'pending');
  assert.equal(specWaitingWa.workflowSteps[0].waExchange?.state, 'WAITING_REPLY');

  const afterWaOrder = makeOrder({
    ...afterWaOutboundOnlyOrder,
    operationalLogs: [
      {
        id: 'op-wa-reply',
        stage: 'CANCELLED',
        actionCode: 'WA_REPLY_CUSTOMER',
        label: 'Balasan Pembeli',
        actor: 'Budi Santoso',
        timestamp: '2026-12-12T10:07:00.000Z',
        detail: 'Baik kak, refund diterima',
        targetParty: 'CUSTOMER',
      },
      ...(afterWaOutboundOnlyOrder.operationalLogs || []),
    ],
  });
  const specAfterWa = getStageOperationalControlSpec({
    order: afterWaOrder,
    allBusinessOrders: [afterWaOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specAfterWa.workflowSteps[0].status, 'done');
});

test('buildWizardStageSummary summarizes completed steps, operational snapshot, previous stage results, and next-stage transition impact', () => {
  const readyVerOrder = makeOrder({
    fulfillmentStatus: 'VERIFICATION',
    stockCheckStatus: 'STOCK_READY',
    stockCheckAvailableQty: 15,
    stockCheckRespondedAt: '2026-12-12T09:06:00.000Z',
    verificationChecklist: {
      payment: true,
      duplicate_customer: true,
      address_courier: true,
      supplier_stock: true,
      margin: true,
    },
    verificationEvidence: {
      payment: {
        key: 'payment',
        verified: true,
        method: 'AUTO_GATEWAY',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:05:00.000Z',
        evidenceRef: 'GW-001',
        summary: 'Lunas',
      },
      duplicate_customer: {
        key: 'duplicate_customer',
        verified: true,
        method: 'DUPLICATE_CUSTOMER_AUDIT',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:05:00.000Z',
        evidenceRef: 'DUP-001',
        summary: 'Aman',
      },
      address_courier: {
        key: 'address_courier',
        verified: true,
        method: 'ADDRESS_COURIER_AUDIT',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:05:00.000Z',
        evidenceRef: 'ADDR-001',
        summary: 'Lengkap',
      },
      supplier_stock: {
        key: 'supplier_stock',
        verified: true,
        method: 'WA_SUPPLIER_STOCK',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:06:00.000Z',
        evidenceRef: 'WA-SUP-001',
        summary: 'Stok READY 15 unit',
      },
      margin: {
        key: 'margin',
        verified: true,
        method: 'MARGIN_AUDIT',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:06:00.000Z',
        evidenceRef: 'MRG-001',
        summary: 'Margin positif',
      },
    },
  });

  const verSpec = getStageOperationalControlSpec({
    order: readyVerOrder,
    allBusinessOrders: [readyVerOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });

  const verSummary = buildWizardStageSummary({
    order: readyVerOrder,
    spec: verSpec,
    supplier,
  });

  assert.equal(verSummary.stage, 'VERIFICATION');
  assert.equal(verSummary.nextStage, 'VERIFIED');
  assert.equal(verSummary.nextStageLabel, 'Terverifikasi');
  assert.equal(verSummary.nextStageOwnerRole, 'Admin');
  assert.equal(verSummary.readyToAdvance, true);
  assert.equal(verSummary.completedStepsCount, 6);
  assert.equal(verSummary.totalActionStepsCount, 6);
  assert.equal(verSummary.stepSummaries.length, 6);
  assert.ok(verSummary.stepSummaries.every((s) => s.status === 'done'));
  assert.equal(verSummary.previousStageResults.length, 0);
  assert.ok(
    verSummary.operationalSnapshot.some(
      (m) => m.label === 'Audit Verifikasi 5 Poin' && m.value.includes('5/5')
    )
  );
  assert.ok(verSummary.transitionImpactNote.includes('Purchase Order'));

  // Margin processResult carries itemized calculation rows and arithmetic formula
  const marginStep = verSpec.workflowSteps.find((s) => s.controlType === 'AUDIT_MARGIN');
  assert.ok(marginStep?.processResult);
  assert.ok(marginStep!.processResult!.formulaSummary?.includes('Net'));
  assert.ok(marginStep!.processResult!.formulaSummary?.includes('HPP'));
  assert.ok(marginStep!.processResult!.rows.some((r) => r.label.includes('Laba Kotor')));
  assert.ok(marginStep!.processResult!.rows.some((r) => r.label.includes('Laba Bersih')));
  assert.ok(
    marginStep!.processResult!.rows.some(
      (r) => r.label === 'Status Keamanan Margin' && /Aman/i.test(r.value)
    )
  );
  assert.ok(marginStep!.processResult!.note?.includes('Lampu Meja'));

  const rtsOrder = makeOrder({
    fulfillmentStatus: 'READY TO SHIP',
    trackingNumber: 'JNE77889900',
    verificationChecklist: readyVerOrder.verificationChecklist,
    verificationEvidence: readyVerOrder.verificationEvidence,
    operationalLogs: [
      {
        id: 'op-rts-sum-reply',
        stage: 'READY TO SHIP',
        actionCode: 'WA_REPLY_CUSTOMER',
        label: 'Balasan Resi',
        actor: 'Budi Santoso',
        timestamp: '2026-12-12T10:02:00.000Z',
        detail: 'Siap kak',
        targetParty: 'CUSTOMER',
      },
      {
        id: 'op-rts-sum',
        stage: 'READY TO SHIP',
        actionCode: 'WA_KIRIM_STATUS_PESANAN',
        label: 'WA Resi',
        actor: 'Admin',
        timestamp: '2026-12-12T10:00:00.000Z',
        detail: 'OK',
        targetParty: 'CUSTOMER',
      },
    ],
  });
  const rtsSpec = getStageOperationalControlSpec({
    order: rtsOrder,
    allBusinessOrders: [rtsOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  const rtsSummary = buildWizardStageSummary({ order: rtsOrder, spec: rtsSpec, supplier });
  assert.equal(rtsSummary.nextStage, 'SHIPPED');
  assert.ok(
    rtsSummary.operationalSnapshot.some(
      (m) => m.label === 'Nomor Resi Ekspedisi' && m.value.includes('JNE77889900')
    )
  );
  assert.deepEqual(
    rtsSummary.previousStageResults.map((p) => p.stage),
    ['VERIFICATION', 'VERIFIED', 'WAITING FOR SUPPLIER', 'SUPPLIER PROCESSING']
  );
  assert.ok(rtsSummary.previousStageResults[0].highlight.includes('5/5'));
  assert.ok(rtsSpec.workflowSteps[0].processResult?.rows.some((r) => r.value === 'JNE77889900'));

  const cmpOrder = makeOrder({ fulfillmentStatus: 'COMPLETED', paymentStatus: 'PAID' });
  const cmpSpec = getStageOperationalControlSpec({
    order: cmpOrder,
    allBusinessOrders: [cmpOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  const cmpSummary = buildWizardStageSummary({ order: cmpOrder, spec: cmpSpec, supplier });
  assert.equal(cmpSummary.nextStage, null);
  assert.equal(cmpSummary.totalActionStepsCount, 2);
  assert.equal(cmpSummary.previousStageResults.length, 7);
  assert.ok(cmpSpec.workflowSteps[0].processResult?.formulaSummary?.includes('Net'));
});

test('strictly requires inbound WA confirmation reply in logs or conversations and ignores handledByAi auto-replies', () => {
  const po = {
    id: 'po-1',
    poNumber: 'PO-001',
    businessId: 'biz-1',
    supplierId: 'sup-1',
    supplierName: supplier.name,
    items: [
      {
        id: 'poi-1',
        orderId: 'ord-1',
        orderNumber: 'ORD-001',
        productId: 'prod-1',
        productName: product.name,
        variantName: 'Putih',
        sku: 'LM-01',
        quantity: 1,
        fulfilledQty: 0,
        expectedCost: 80_000,
        actualCost: 80_000,
      },
    ],
    status: 'SENT_TO_SUPPLIER' as const,
    totalExpectedCost: 80_000,
    totalActualCost: 80_000,
    createdAt: '2026-12-12T09:05:00.000Z',
    supplierConfirmedAt: '',
    instructions: 'Kemas white-label',
    paymentDueDate: '2026-12-19',
    isPaid: false,
  };

  // Scenario 1: WAITING FOR SUPPLIER PO sent via WA without reply -> stays WAITING_REPLY
  const waitingPoSentOnly = makeOrder({
    fulfillmentStatus: 'WAITING FOR SUPPLIER',
    operationalLogs: [
      {
        id: 'op-po-sent',
        stage: 'WAITING FOR SUPPLIER',
        actionCode: 'WA_KIRIM_PO',
        label: 'Kirim PO via WA',
        actor: 'Admin',
        timestamp: '2026-12-12T09:10:00.000Z',
        detail: 'PO-001 dikirim ke supplier',
        targetParty: 'SUPPLIER',
      },
    ],
  });
  const waitSpec1 = getStageOperationalControlSpec({
    order: waitingPoSentOnly,
    allBusinessOrders: [waitingPoSentOnly],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [po],
  });
  assert.equal(waitSpec1.workflowSteps[0].status, 'pending');
  assert.equal(waitSpec1.workflowSteps[0].waExchange?.state, 'WAITING_REPLY');
  assert.equal(isWizardStepLocked(waitSpec1.workflowSteps, 1), true);

  // Scenario 2: Supplier replies in Conversation (even with AI auto-reply after it) -> becomes REPLIED and unlocks step 2
  const supConv: Conversation = {
    id: 'conv-sup-1',
    businessId: 'biz-1',
    partyType: 'SUPPLIER',
    customerId: '',
    supplierId: 'sup-1',
    customerName: supplier.name,
    phone: supplier.whatsapp,
    channel: 'WhatsApp',
    relatedOrderId: 'ord-1',
    relatedOrderNumber: 'ORD-001',
    label: 'Supplier PO',
    priority: 'HIGH',
    assignedTo: 'Admin',
    followUpStatus: 'OPEN',
    lastMessageAt: '2026-12-12T09:15:00.000Z',
    messages: [
      {
        id: 'm-1',
        sender: 'AGENT',
        senderName: 'Admin',
        intent: 'KIRIM_PO',
        relatedOrderNumber: 'ORD-001',
        text: 'Mohon proses PO-001 ya Pak',
        timestamp: '2026-12-12T09:10:00.000Z',
      },
      {
        id: 'm-2',
        sender: 'SUPPLIER',
        senderName: supplier.name,
        relatedOrderNumber: 'ORD-001',
        text: 'Siap Admin, PO-001 kami proses packing hari ini',
        timestamp: '2026-12-12T09:14:00.000Z',
      },
      {
        id: 'm-3-ai',
        sender: 'AGENT',
        senderName: 'Agen AI Chat',
        handledByAi: true,
        relatedOrderNumber: 'ORD-001',
        text: 'Terima kasih konfirmasinya Pak, status PO sudah dicatat.',
        timestamp: '2026-12-12T09:15:00.000Z',
      },
    ],
  };

  const waitSpec2 = getStageOperationalControlSpec({
    order: waitingPoSentOnly,
    allBusinessOrders: [waitingPoSentOnly],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [po],
    conversations: [supConv],
  });
  assert.equal(waitSpec2.workflowSteps[0].waExchange?.state, 'REPLIED');
  assert.equal(waitSpec2.workflowSteps[0].status, 'done');
  assert.equal(isWizardStepLocked(waitSpec2.workflowSteps, 1), false);

  // Scenario 3: Stale inbound reply before a NEW outbound follow-up WA puts step back in WAITING_REPLY
  const convWithNewFollowUp: Conversation = {
    ...supConv,
    messages: [
      ...supConv.messages,
      {
        id: 'm-4-followup',
        sender: 'AGENT',
        senderName: 'Admin',
        intent: 'KIRIM_PO',
        relatedOrderNumber: 'ORD-001',
        text: 'Mohon konfirmasi ulang revisi alamat pada PO-001',
        timestamp: '2026-12-12T09:20:00.000Z',
      },
    ],
  };
  const waitSpec3 = getStageOperationalControlSpec({
    order: waitingPoSentOnly,
    allBusinessOrders: [waitingPoSentOnly],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [po],
    conversations: [convWithNewFollowUp],
  });
  assert.equal(waitSpec3.workflowSteps[0].waExchange?.state, 'WAITING_REPLY');
  assert.equal(waitSpec3.workflowSteps[0].status, 'pending');
});

test('getPhaseOperationalControlSpec preserves every wizard step across merged sub-stages without locking active steps behind past sub-stages', () => {
  const poPhase = ORDER_PROGRESS_PHASES[1]; // PO & Proses Supplier (VERIFIED, WAITING FOR SUPPLIER, SUPPLIER PROCESSING)
  const shippingPhase = ORDER_PROGRESS_PHASES[2]; // Pengiriman (READY TO SHIP, SHIPPED)

  // Order currently on SUPPLIER PROCESSING (3rd sub-stage of Phase 2) without historical WA reply logs for earlier sub-stages
  const processingOrder = makeOrder({
    fulfillmentStatus: 'SUPPLIER PROCESSING',
    trackingNumber: '',
  });
  const poPhaseSpec = getPhaseOperationalControlSpec({
    order: processingOrder,
    phase: poPhase,
    allBusinessOrders: [processingOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
    conversations: [],
  });

  // 3 steps (VERIFIED) + 3 steps (WAITING FOR SUPPLIER) + 3 steps (SUPPLIER PROCESSING) = 9 total steps, none omitted
  assert.equal(poPhaseSpec.workflowSteps.length, 9);
  assert.equal(poPhaseSpec.workflowSteps[0].stepNumber, 1);
  assert.equal(poPhaseSpec.workflowSteps[8].stepNumber, 9);
  // Steps 1-6 belong to past sub-stages and normalize to done so step 7 (index 6) is unlocked and active
  for (let i = 0; i < 6; i += 1) {
    assert.equal(poPhaseSpec.workflowSteps[i].status, 'done');
  }
  assert.equal(poPhaseSpec.workflowSteps[6].id, 'step-proc-sup');
  assert.equal(poPhaseSpec.workflowSteps[6].ownerStage, 'SUPPLIER PROCESSING');
  assert.equal(isWizardStepLocked(poPhaseSpec.workflowSteps, 6), false);

  // Order on READY TO SHIP (1st sub-stage of Pengiriman) keeps SHIPPED steps visible and locked until READY TO SHIP completes
  const rtsOrder = makeOrder({
    fulfillmentStatus: 'READY TO SHIP',
    trackingNumber: '',
  });
  const shippingPhaseRts = getPhaseOperationalControlSpec({
    order: rtsOrder,
    phase: shippingPhase,
    allBusinessOrders: [rtsOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
    conversations: [],
  });
  // 3 steps (READY TO SHIP) + 3 steps (SHIPPED) = 6 total steps inside Pengiriman
  assert.equal(shippingPhaseRts.workflowSteps.length, 6);
  assert.equal(shippingPhaseRts.workflowSteps[0].ownerStage, 'READY TO SHIP');
  assert.equal(shippingPhaseRts.workflowSteps[3].ownerStage, 'SHIPPED');
  assert.equal(isWizardStepLocked(shippingPhaseRts.workflowSteps, 0), false);
  assert.equal(isWizardStepLocked(shippingPhaseRts.workflowSteps, 3), true);

  // Once order reaches SHIPPED (2nd sub-stage of Pengiriman), READY TO SHIP steps are done and step-shp-resi is unlocked
  const shippedOrder = makeOrder({
    fulfillmentStatus: 'SHIPPED',
    trackingNumber: 'JNE998877',
  });
  const shippingPhaseShipped = getPhaseOperationalControlSpec({
    order: shippedOrder,
    phase: shippingPhase,
    allBusinessOrders: [shippedOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
    conversations: [],
  });
  assert.equal(shippingPhaseShipped.workflowSteps[0].status, 'done');
  assert.equal(shippingPhaseShipped.workflowSteps[1].status, 'done');
  assert.equal(shippingPhaseShipped.workflowSteps[2].status, 'done');
  assert.equal(shippingPhaseShipped.workflowSteps[3].id, 'step-shp-resi');
  assert.equal(shippingPhaseShipped.workflowSteps[3].status, 'done');
  assert.equal(shippingPhaseShipped.workflowSteps[4].id, 'step-shp-wa');
  assert.equal(isWizardStepLocked(shippingPhaseShipped.workflowSteps, 4), false);
});


