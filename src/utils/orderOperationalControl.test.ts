import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWizardStageSummary,
  canAdvanceWizardStep,
  canRerunWizardStep,
  canResetWizardStep,
  getMaxUnlockedWizardStepIndex,
  getOrderStageLifecycleControls,
  getStageOperationalControlSpec,
  isWizardStepLocked,
} from './orderOperationalControl';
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

test('NEW stage returns ordered workflowSteps requiring complete data, buyer WA, and supplier WA before VERIFICATION', () => {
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

  // Even when address/courier data is complete, WA buyer & WA supplier steps cannot be skipped
  const dataOnlyOrder = makeOrder({ fulfillmentStatus: 'NEW' });
  const specDataOnly = getStageOperationalControlSpec({
    order: dataOnlyOrder,
    allBusinessOrders: [dataOnlyOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specDataOnly.canAdvancePrimary, false);
  assert.equal(specDataOnly.workflowSteps[0].status, 'done');
  assert.equal(specDataOnly.workflowSteps[1].status, 'pending');
  assert.equal(specDataOnly.workflowSteps[2].status, 'pending');
  assert.equal(specDataOnly.workflowSteps[3].status, 'blocked');
  assert.equal(canAdvanceWizardStep(specDataOnly.workflowSteps[1]), false);
  assert.equal(isWizardStepLocked(specDataOnly.workflowSteps, 2), true);
  assert.equal(isWizardStepLocked(specDataOnly.workflowSteps, 3), true);

  // Only once all 3 steps are done does ADVANCE_STAGE unlock
  const completeOrder = makeOrder({
    fulfillmentStatus: 'NEW',
    operationalLogs: [
      {
        id: 'op-b',
        stage: 'NEW',
        actionCode: 'WA_KIRIM_INVOICE',
        label: 'WA Buyer',
        actor: 'Admin',
        timestamp: '2026-12-12T09:05:00.000Z',
        detail: 'OK',
        targetParty: 'CUSTOMER',
      },
      {
        id: 'op-s',
        stage: 'NEW',
        actionCode: 'WA_TANYA_STOK',
        label: 'WA Supplier',
        actor: 'Admin',
        timestamp: '2026-12-12T09:06:00.000Z',
        detail: 'OK',
        targetParty: 'SUPPLIER',
      },
    ],
  });
  const specComplete = getStageOperationalControlSpec({
    order: completeOrder,
    allBusinessOrders: [completeOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specComplete.canAdvancePrimary, true);
  assert.equal(specComplete.workflowSteps[0].status, 'done');
  assert.equal(specComplete.workflowSteps[1].status, 'done');
  assert.equal(specComplete.workflowSteps[2].status, 'done');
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

  const orderWithResiAndWa = makeOrder({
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
  const spec3 = getStageOperationalControlSpec({
    order: orderWithResiAndWa,
    allBusinessOrders: [orderWithResiAndWa],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(spec3.canAdvancePrimary, true);
  assert.equal(spec3.primaryNextStatus, 'SHIPPED');
  assert.equal(spec3.workflowSteps[0].status, 'done');
  assert.equal(spec3.workflowSteps[1].status, 'done');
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
  const incompleteNew = makeOrder({
    fulfillmentStatus: 'NEW',
    shippingAddress: 'Jakarta',
    shippingProvider: '',
  });
  const newSpec = getStageOperationalControlSpec({
    order: incompleteNew,
    allBusinessOrders: [incompleteNew],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(canAdvanceWizardStep(newSpec.workflowSteps[0]), false);
  assert.equal(getMaxUnlockedWizardStepIndex(newSpec.workflowSteps), 0);
  assert.equal(isWizardStepLocked(newSpec.workflowSteps, 0), false);
  assert.equal(isWizardStepLocked(newSpec.workflowSteps, 1), true);
  assert.equal(isWizardStepLocked(newSpec.workflowSteps, 3), true);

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
      payment: true,
      duplicate_customer: false,
      address_courier: false,
      supplier_stock: false,
      margin: false,
    },
    verificationEvidence: {
      payment: {
        key: 'payment',
        verified: true,
        method: 'AUTO_GATEWAY',
        executedBy: 'Admin',
        executedAt: '2026-12-12T09:10:00Z',
        evidenceRef: 'PAY-001',
        summary: 'Lunas',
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

  // Previously-optional steps are strictly non-skippable and lock downstream steps until done
  const dataOnlyNew = makeOrder({ fulfillmentStatus: 'NEW' });
  const dataOnlyNewSpec = getStageOperationalControlSpec({
    order: dataOnlyNew,
    allBusinessOrders: [dataOnlyNew],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(canAdvanceWizardStep(dataOnlyNewSpec.workflowSteps[0]), true);
  assert.equal(canAdvanceWizardStep(dataOnlyNewSpec.workflowSteps[1]), false);
  assert.equal(dataOnlyNewSpec.workflowSteps[1].status, 'pending');
  assert.equal(getMaxUnlockedWizardStepIndex(dataOnlyNewSpec.workflowSteps), 1);
  assert.equal(isWizardStepLocked(dataOnlyNewSpec.workflowSteps, 1), false);
  assert.equal(isWizardStepLocked(dataOnlyNewSpec.workflowSteps, 2), true);
  assert.equal(isWizardStepLocked(dataOnlyNewSpec.workflowSteps, 3), true);

  const completeNew = makeOrder({
    fulfillmentStatus: 'NEW',
    operationalLogs: [
      {
        id: 'op-b2',
        stage: 'NEW',
        actionCode: 'WA_KIRIM_INVOICE',
        label: 'WA Buyer',
        actor: 'Admin',
        timestamp: '2026-12-12T09:05:00.000Z',
        detail: 'OK',
        targetParty: 'CUSTOMER',
      },
      {
        id: 'op-s2',
        stage: 'NEW',
        actionCode: 'WA_TANYA_STOK',
        label: 'WA Supplier',
        actor: 'Admin',
        timestamp: '2026-12-12T09:06:00.000Z',
        detail: 'OK',
        targetParty: 'SUPPLIER',
      },
    ],
  });
  const completeNewSpec = getStageOperationalControlSpec({
    order: completeNew,
    allBusinessOrders: [completeNew],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(getMaxUnlockedWizardStepIndex(completeNewSpec.workflowSteps), 3);
  assert.equal(isWizardStepLocked(completeNewSpec.workflowSteps, 3), false);
});

test('wizardStepResets and stageResetTimestamps revert done steps to pending and re-lock downstream steps', () => {
  const verifiedNewOrder = makeOrder({
    fulfillmentStatus: 'NEW',
    wizardStepResets: {
      'step-new-data': '2026-12-12T10:00:00.000Z',
    },
    operationalLogs: [
      {
        id: 'op-1',
        stage: 'NEW',
        actionCode: 'WA_KIRIM_INVOICE',
        label: 'Kirim WA Invoice',
        actor: 'Owner',
        timestamp: '2026-12-12T09:30:00.000Z',
        detail: 'Terkirim',
        targetParty: 'CUSTOMER',
      },
    ],
  });

  const specAfterReset = getStageOperationalControlSpec({
    order: verifiedNewOrder,
    allBusinessOrders: [verifiedNewOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });

  assert.equal(specAfterReset.workflowSteps[0].status, 'pending');
  assert.equal(specAfterReset.canAdvancePrimary, false);
  assert.equal(isWizardStepLocked(specAfterReset.workflowSteps, 1), true);
  assert.equal(isWizardStepLocked(specAfterReset.workflowSteps, 3), true);

  // Stage-level reset invalidates prior WA logs until a newer log arrives after reset timestamp
  const stageResetOrder = makeOrder({
    fulfillmentStatus: 'NEW',
    stageResetTimestamps: {
      NEW: '2026-12-12T10:00:00.000Z',
    },
    operationalLogs: [
      {
        id: 'op-old',
        stage: 'NEW',
        actionCode: 'WA_KIRIM_INVOICE',
        label: 'Kirim WA Invoice',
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
  assert.equal(stageResetSpec.workflowSteps[1].status, 'pending');

  const reExecutedOrder = makeOrder({
    ...stageResetOrder,
    operationalLogs: [
      {
        id: 'op-new',
        stage: 'NEW',
        actionCode: 'WA_KIRIM_INVOICE',
        label: 'Kirim WA Invoice',
        actor: 'Owner',
        timestamp: '2026-12-12T10:05:00.000Z',
        detail: 'Baru',
        targetParty: 'CUSTOMER',
      },
      ...(stageResetOrder.operationalLogs || []),
    ],
  });
  const reExecutedSpec = getStageOperationalControlSpec({
    order: reExecutedOrder,
    allBusinessOrders: [reExecutedOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(reExecutedSpec.workflowSteps[1].status, 'done');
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
  assert.ok(activeCtrl.allowedRollbackStages.includes('NEW'));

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
    inspectedStage: 'NEW',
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

  const afterWaOrder = makeOrder({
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
  const specAfterWa = getStageOperationalControlSpec({
    order: afterWaOrder,
    allBusinessOrders: [afterWaOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });
  assert.equal(specAfterWa.workflowSteps[0].status, 'done');
});

test('buildWizardStageSummary summarizes completed steps, operational snapshot, and next-stage transition impact', () => {
  const readyNewOrder = makeOrder({
    fulfillmentStatus: 'NEW',
    stockCheckStatus: 'STOCK_READY',
    stockCheckAvailableQty: 15,
    stockCheckRespondedAt: '2026-12-12T09:06:00.000Z',
    operationalLogs: [
      {
        id: 'op-sum-1',
        stage: 'NEW',
        actionCode: 'WA_KIRIM_INVOICE',
        label: 'WA Buyer',
        actor: 'Admin',
        timestamp: '2026-12-12T09:05:00.000Z',
        detail: 'OK',
        targetParty: 'CUSTOMER',
      },
      {
        id: 'op-sum-2',
        stage: 'NEW',
        actionCode: 'WA_TANYA_STOK',
        label: 'WA Supplier',
        actor: 'Admin',
        timestamp: '2026-12-12T09:06:00.000Z',
        detail: 'OK',
        targetParty: 'SUPPLIER',
      },
    ],
  });

  const newSpec = getStageOperationalControlSpec({
    order: readyNewOrder,
    allBusinessOrders: [readyNewOrder],
    suppliers: [supplier],
    products: [product],
    purchaseOrders: [],
  });

  const newSummary = buildWizardStageSummary({
    order: readyNewOrder,
    spec: newSpec,
    supplier,
  });

  assert.equal(newSummary.stage, 'NEW');
  assert.equal(newSummary.nextStage, 'VERIFICATION');
  assert.equal(newSummary.nextStageLabel, 'Verifikasi');
  assert.equal(newSummary.nextStageOwnerRole, 'Admin');
  assert.equal(newSummary.readyToAdvance, true);
  assert.equal(newSummary.completedStepsCount, 3);
  assert.equal(newSummary.totalActionStepsCount, 3);
  assert.equal(newSummary.stepSummaries.length, 3);
  assert.ok(newSummary.stepSummaries.every((s) => s.status === 'done'));
  assert.ok(newSummary.operationalSnapshot.some((m) => m.label === 'Status Cek Stok Supplier' && m.value.includes('READY')));
  assert.ok(newSummary.transitionImpactNote.includes('Verifikasi'));

  const rtsOrder = makeOrder({
    fulfillmentStatus: 'READY TO SHIP',
    trackingNumber: 'JNE77889900',
    operationalLogs: [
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
  assert.ok(rtsSummary.operationalSnapshot.some((m) => m.label === 'Nomor Resi Ekspedisi' && m.value.includes('JNE77889900')));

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
});

