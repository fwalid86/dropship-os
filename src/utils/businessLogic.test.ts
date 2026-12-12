import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDashboardMetrics,
  calculateLevelFromXp,
  calculateOrderPhaseProgress,
  calculateOrderProgressSummary,
  calculateOverallOrderPhasePipeline,
  calculateOverallOrderPipeline,
  calculateUnitEconomics,
  canAwardXpForEvent,
  canCancelOrderAtStage,
  canRollbackOrderToStage,
  detectDuplicateOrder,
  getAllowedRollbackStages,
  getPhaseForOrderStatus,
  getPreviousSequentialStage,
  isValidOrderTransition,
  ORDER_PROGRESS_PHASES,
} from './businessLogic';
import type { FinanceTransaction, Order, PurchaseOrder } from '../types/domain';

test('calculateUnitEconomics separates gross profit from net profit accurately', () => {
  const res = calculateUnitEconomics({
    sellingPrice: 200_000,
    purchaseCost: 110_000,
    marketplaceFeePercent: 6,
    shippingSubsidy: 10_000,
    adCostPerUnit: 15_000,
    discountPerUnit: 5_000,
  });

  assert.equal(res.grossProfitPerUnit, 90_000);
  assert.equal(res.marketplaceFeeAmount, 12_000);
  assert.equal(res.estimatedNetProfitPerUnit, 90_000 - 12_000 - 10_000 - 15_000 - 5_000);
  assert.equal(res.estimatedNetProfitPerUnit, 48_000);
});

test('order status state machine enforces sequential flow and valid branches', () => {
  assert.equal(isValidOrderTransition('VERIFICATION', 'VERIFIED'), true);
  assert.equal(isValidOrderTransition('NEW', 'VERIFIED'), true);
  assert.equal(isValidOrderTransition('VERIFICATION', 'COMPLETED'), false);
  assert.equal(isValidOrderTransition('SHIPPED', 'DELIVERED'), true);
  assert.equal(isValidOrderTransition('SHIPPED', 'FAILED DELIVERY'), true);
  assert.equal(isValidOrderTransition('COMPLETED', 'CANCELLED'), false);
});

test('detectDuplicateOrder flags matching customer and product within 24h', () => {
  const baseOrder: Order = {
    id: 'ord-1',
    businessId: 'biz-1',
    orderNumber: 'ORD-001',
    orderDate: '2026-12-10T10:00:00.000Z',
    channelId: 'ch-1',
    channelType: 'Shopee',
    customerId: 'cust-1',
    customerName: 'Budi Santoso',
    shippingAddress: 'Jakarta',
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
        purchaseCost: 90_000,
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
    fulfillmentStatus: 'NEW',
    shippingProvider: 'JNE',
    trackingNumber: '',
    notes: '',
    internalNotes: '',
    statusHistory: [],
    isDemoData: true,
  };

  const dup = detectDuplicateOrder([baseOrder], 'cust-1', ['prod-1'], '2026-12-10T16:00:00.000Z');
  assert.equal(dup?.id, 'ord-1');

  const notDupLater = detectDuplicateOrder([baseOrder], 'cust-1', ['prod-1'], '2026-12-13T10:00:00.000Z');
  assert.equal(notDupLater, null);
});

test('calculateDashboardMetrics recognizes revenue only for delivered/completed orders without double counting', () => {
  const orders: Order[] = [
    {
      id: 'o1',
      businessId: 'b1',
      orderNumber: 'ORD-1',
      orderDate: '2026-12-10T08:00:00Z',
      channelId: 'c1',
      channelType: 'Shopee',
      customerId: 'cu1',
      customerName: 'Siti',
      shippingAddress: 'Bandung',
      items: [
        {
          id: 'i1',
          productId: 'p1',
          productName: 'Botol',
          variantId: 'v1',
          variantName: 'Hitam',
          sku: 'B-1',
          quantity: 2,
          sellingPrice: 100_000,
          purchaseCost: 55_000,
          supplierId: 's1',
        },
      ],
      subtotal: 200_000,
      discount: 10_000,
      shippingFeeCharged: 15_000,
      marketplaceFee: 12_000,
      adCostAttributed: 15_000,
      totalOrderValue: 205_000,
      paymentStatus: 'PAID',
      fulfillmentStatus: 'COMPLETED',
      shippingProvider: 'SiCepat',
      trackingNumber: 'SC123',
      notes: '',
      internalNotes: '',
      statusHistory: [],
      isDemoData: true,
    },
    {
      id: 'o2',
      businessId: 'b1',
      orderNumber: 'ORD-2',
      orderDate: '2026-12-11T08:00:00Z',
      channelId: 'c1',
      channelType: 'Tokopedia',
      customerId: 'cu2',
      customerName: 'Andi',
      shippingAddress: 'Surabaya',
      items: [
        {
          id: 'i2',
          productId: 'p1',
          productName: 'Botol',
          variantId: 'v1',
          variantName: 'Hitam',
          sku: 'B-1',
          quantity: 1,
          sellingPrice: 100_000,
          purchaseCost: 55_000,
          supplierId: 's1',
        },
      ],
      subtotal: 100_000,
      discount: 0,
      shippingFeeCharged: 12_000,
      marketplaceFee: 6_000,
      adCostAttributed: 0,
      totalOrderValue: 112_000,
      paymentStatus: 'UNPAID',
      fulfillmentStatus: 'NEW',
      shippingProvider: 'JNE',
      trackingNumber: '',
      notes: '',
      internalNotes: '',
      statusHistory: [],
      isDemoData: true,
    },
  ];

  const tx: FinanceTransaction[] = [
    {
      id: 't1',
      businessId: 'b1',
      transactionCode: 'TX-1',
      date: '2026-12-10T09:00:00Z',
      category: 'PENJUALAN_ORDER',
      description: 'Settlement ORD-1',
      amount: 205_000,
      type: 'INFLOW',
      paymentMethod: 'MARKETPLACE_ESCROW',
      status: 'SETTLED',
      sourceType: 'DEMO',
    },
    {
      id: 't2',
      businessId: 'b1',
      transactionCode: 'TX-2',
      date: '2026-12-10T10:00:00Z',
      category: 'BIAYA_IKLAN',
      description: 'Iklan Shopee',
      amount: 20_000,
      type: 'OUTFLOW',
      paymentMethod: 'TRANSFER_BCA',
      status: 'SETTLED',
      sourceType: 'DEMO',
    },
  ];

  const pos: PurchaseOrder[] = [
    {
      id: 'po1',
      businessId: 'b1',
      poNumber: 'PO-1',
      supplierId: 's1',
      supplierName: 'Supplier A',
      status: 'CONFIRMED',
      items: [],
      totalExpectedCost: 55_000,
      totalActualCost: 55_000,
      supplierConfirmedAt: '2026-12-11T09:00:00Z',
      instructions: '',
      paymentDueDate: '2026-12-18',
      isPaid: false,
      createdAt: '2026-12-11T09:00:00Z',
    },
  ];

  const metrics = calculateDashboardMetrics(orders, tx, pos);
  assert.equal(metrics.recognizedRevenue, 190_000);
  assert.equal(metrics.totalCogs, 110_000);
  assert.equal(metrics.grossProfit, 80_000);
  assert.equal(metrics.netProfit, 80_000 - 12_000 - 20_000);
  assert.equal(metrics.accountsReceivable, 112_000);
  assert.equal(metrics.accountsPayable, 55_000);
});

test('XP ledger prevents duplicate XP rewards for same business event', () => {
  const ledger = [
    {
      id: 'xp-1',
      eventKey: 'ORDER_COMPLETED:ord-1',
      eventType: 'ORDER_COMPLETED' as const,
      amount: 50,
      description: 'Order selesai',
      timestamp: '2026-12-10T10:00:00Z',
    },
  ];

  assert.equal(canAwardXpForEvent(ledger, 'ORDER_COMPLETED:ord-1'), false);
  assert.equal(canAwardXpForEvent(ledger, 'ORDER_COMPLETED:ord-2'), true);

  const lvl = calculateLevelFromXp(480);
  assert.equal(lvl.level, 3);
});

test('calculateOrderProgressSummary computes sequential steps and exception branches', () => {
  const mkOrder = (
    status: Order['fulfillmentStatus'],
    history: Order['statusHistory'] = []
  ): Order => ({
    id: 'o-prog',
    businessId: 'b1',
    orderNumber: 'ORD-PROG',
    orderDate: '2026-12-10T08:00:00Z',
    channelId: 'c1',
    channelType: 'Shopee',
    customerId: 'cu1',
    customerName: 'Rina',
    shippingAddress: 'Jakarta',
    items: [],
    subtotal: 100_000,
    discount: 0,
    shippingFeeCharged: 10_000,
    marketplaceFee: 5_000,
    adCostAttributed: 0,
    totalOrderValue: 110_000,
    paymentStatus: 'PAID',
    fulfillmentStatus: status,
    shippingProvider: 'JNE',
    trackingNumber: 'JNE-001',
    notes: '',
    internalNotes: '',
    statusHistory: history,
    isDemoData: false,
  });

  const shippedSummary = calculateOrderProgressSummary(mkOrder('SHIPPED'));
  assert.equal(shippedSummary.currentStepNumber, 6);
  assert.equal(shippedSummary.totalSteps, 8);
  assert.equal(shippedSummary.progressPercent, 75);
  assert.equal(shippedSummary.isException, false);
  assert.equal(shippedSummary.ownerRole, 'Kurir');
  assert.equal(shippedSummary.steps[5].state, 'current');
  assert.equal(shippedSummary.steps[0].state, 'completed');
  assert.equal(shippedSummary.steps[7].state, 'upcoming');

  const failedSummary = calculateOrderProgressSummary(
    mkOrder('FAILED DELIVERY', [
      {
        id: 'h1',
        fromStatus: 'READY TO SHIP',
        toStatus: 'SHIPPED',
        changedBy: 'Admin',
        note: 'Kirim',
        timestamp: '2026-12-10T10:00:00Z',
      },
      {
        id: 'h2',
        fromStatus: 'SHIPPED',
        toStatus: 'FAILED DELIVERY',
        changedBy: 'Kurir',
        note: 'Alamat tidak ditemukan',
        timestamp: '2026-12-11T10:00:00Z',
      },
    ])
  );
  assert.equal(failedSummary.isException, true);
  assert.equal(failedSummary.exceptionStatus, 'FAILED DELIVERY');
  assert.equal(failedSummary.currentStepNumber, 6);
  assert.equal(failedSummary.ownerRole, 'Perlu Tindakan');
});

test('calculateOverallOrderPipeline aggregates stage counts, values, and bottlenecks', () => {
  const makeOrd = (id: string, status: Order['fulfillmentStatus'], value: number): Order => ({
    id,
    businessId: 'b1',
    orderNumber: id,
    orderDate: '2026-12-10T08:00:00Z',
    channelId: 'c1',
    channelType: 'Shopee',
    customerId: 'cu1',
    customerName: 'User',
    shippingAddress: 'Jakarta',
    items: [],
    subtotal: value,
    discount: 0,
    shippingFeeCharged: 0,
    marketplaceFee: 0,
    adCostAttributed: 0,
    totalOrderValue: value,
    paymentStatus: 'PAID',
    fulfillmentStatus: status,
    shippingProvider: 'JNE',
    trackingNumber: '',
    notes: '',
    internalNotes: '',
    statusHistory: [],
    isDemoData: false,
  });

  const pipeline = calculateOverallOrderPipeline([
    makeOrd('1', 'NEW', 100_000),
    makeOrd('2', 'WAITING FOR SUPPLIER', 200_000),
    makeOrd('3', 'WAITING FOR SUPPLIER', 150_000),
    makeOrd('4', 'COMPLETED', 300_000),
    makeOrd('5', 'CANCELLED', 50_000),
  ]);

  assert.equal(pipeline.totalCount, 5);
  assert.equal(pipeline.completedCount, 1);
  assert.equal(pipeline.activeCount, 3);
  assert.equal(pipeline.exceptionCount, 1);
  assert.equal(pipeline.attentionCount, 3);
  assert.equal(pipeline.bottleneckStage, 'WAITING FOR SUPPLIER');
  const waitBucket = pipeline.stages.find((s) => s.status === 'WAITING FOR SUPPLIER');
  assert.equal(waitBucket?.count, 2);
  assert.equal(waitBucket?.totalValue, 350_000);
});

test('order stage rollback and cancellation rules allow non-terminal rewind and protect terminal states', () => {
  assert.deepEqual(getAllowedRollbackStages('VERIFICATION'), []);
  assert.deepEqual(getAllowedRollbackStages('NEW'), []);
  assert.deepEqual(getAllowedRollbackStages('VERIFIED'), ['VERIFICATION']);
  assert.equal(getPreviousSequentialStage('VERIFIED'), 'VERIFICATION');
  assert.equal(canRollbackOrderToStage('SUPPLIER PROCESSING', 'VERIFICATION'), true);
  assert.equal(canRollbackOrderToStage('VERIFICATION', 'SHIPPED'), false);

  // Terminal states cannot revert backward
  assert.deepEqual(getAllowedRollbackStages('COMPLETED'), []);
  assert.deepEqual(getAllowedRollbackStages('CANCELLED'), []);
  assert.deepEqual(getAllowedRollbackStages('REFUNDED'), []);

  // Exception recovery resolves previous sequential stage
  assert.equal(getPreviousSequentialStage('FAILED DELIVERY'), 'SHIPPED');
  assert.equal(canRollbackOrderToStage('FAILED DELIVERY', 'READY TO SHIP'), true);

  // Pre-shipped stages allow order cancellation
  assert.equal(canCancelOrderAtStage('VERIFICATION'), true);
  assert.equal(canCancelOrderAtStage('NEW'), true);
  assert.equal(canCancelOrderAtStage('READY TO SHIP'), true);
  assert.equal(canCancelOrderAtStage('SHIPPED'), false);
  assert.equal(canCancelOrderAtStage('COMPLETED'), false);
});

test('4-phase progress merges Siap Kirim & Dalam Pengiriman into Pengiriman without losing sub-stage granularity', () => {
  assert.equal(ORDER_PROGRESS_PHASES.length, 4);
  assert.equal(ORDER_PROGRESS_PHASES[2].label, 'Pengiriman');
  assert.deepEqual(ORDER_PROGRESS_PHASES[2].stages, ['READY TO SHIP', 'SHIPPED']);
  assert.deepEqual(ORDER_PROGRESS_PHASES[1].stages, [
    'VERIFIED',
    'WAITING FOR SUPPLIER',
    'SUPPLIER PROCESSING',
  ]);

  assert.equal(getPhaseForOrderStatus('READY TO SHIP').id, 'SHIPPING_PHASE');
  assert.equal(getPhaseForOrderStatus('SHIPPED').id, 'SHIPPING_PHASE');

  const mkOrder = (status: Order['fulfillmentStatus'], value = 100_000): Order => ({
    id: `ord-${status}`,
    businessId: 'b1',
    orderNumber: `ORD-${status}`,
    orderDate: '2026-12-10T08:00:00Z',
    channelId: 'c1',
    channelType: 'Shopee',
    customerId: 'cu1',
    customerName: 'User',
    shippingAddress: 'Jakarta',
    items: [],
    subtotal: value,
    discount: 0,
    shippingFeeCharged: 0,
    marketplaceFee: 0,
    adCostAttributed: 0,
    totalOrderValue: value,
    paymentStatus: 'PAID',
    fulfillmentStatus: status,
    shippingProvider: 'JNE',
    trackingNumber: 'JNE001',
    notes: '',
    internalNotes: '',
    statusHistory: [],
    isDemoData: false,
  });

  const readyProg = calculateOrderPhaseProgress(mkOrder('READY TO SHIP'));
  assert.equal(readyProg.currentPhaseNumber, 3);
  assert.equal(readyProg.totalPhases, 4);
  assert.equal(readyProg.activeSubStage, 'READY TO SHIP');
  assert.equal(readyProg.phases[0].state, 'completed');
  assert.equal(readyProg.phases[1].state, 'completed');
  assert.equal(readyProg.phases[2].state, 'current');
  assert.equal(readyProg.phases[2].subStagesCompletedCount, 0);
  assert.equal(readyProg.phases[2].subStagesTotalCount, 2);

  const shippedProg = calculateOrderPhaseProgress(mkOrder('SHIPPED'));
  assert.equal(shippedProg.currentPhaseNumber, 3);
  assert.equal(shippedProg.activeSubStage, 'SHIPPED');
  assert.equal(shippedProg.phases[2].subStagesCompletedCount, 1);

  const phasePipeline = calculateOverallOrderPhasePipeline([
    mkOrder('READY TO SHIP', 120_000),
    mkOrder('SHIPPED', 200_000),
    mkOrder('COMPLETED', 300_000),
  ]);
  assert.equal(phasePipeline.phases.length, 4);
  const shippingBucket = phasePipeline.phases[2];
  assert.equal(shippingBucket.phase.label, 'Pengiriman');
  assert.equal(shippingBucket.count, 2);
  assert.equal(shippingBucket.totalValue, 320_000);
  assert.equal(phasePipeline.bottleneckPhaseId, 'SHIPPING_PHASE');
});

