import {
  FinanceTransaction,
  Order,
  OrderStatus,
  Product,
  PurchaseOrder,
  Supplier,
  XpTransaction,
} from '../types/domain';

export interface UnitEconomicsResult {
  sellingPrice: number;
  purchaseCost: number;
  grossProfitPerUnit: number;
  grossMarginPercent: number;
  marketplaceFeeAmount: number;
  shippingSubsidy: number;
  adCostPerUnit: number;
  discountPerUnit: number;
  otherCostPerUnit: number;
  estimatedNetProfitPerUnit: number;
  estimatedNetMarginPercent: number;
}

export function calculateUnitEconomics(params: {
  sellingPrice: number;
  purchaseCost: number;
  marketplaceFeePercent: number;
  shippingSubsidy?: number;
  adCostPerUnit?: number;
  discountPerUnit?: number;
  otherCostPerUnit?: number;
}): UnitEconomicsResult {
  const {
    sellingPrice,
    purchaseCost,
    marketplaceFeePercent,
    shippingSubsidy = 0,
    adCostPerUnit = 0,
    discountPerUnit = 0,
    otherCostPerUnit = 0,
  } = params;

  const grossProfitPerUnit = sellingPrice - purchaseCost;
  const grossMarginPercent = sellingPrice > 0 ? (grossProfitPerUnit / sellingPrice) * 100 : 0;

  const marketplaceFeeAmount = Math.round((sellingPrice * marketplaceFeePercent) / 100);
  const estimatedNetProfitPerUnit =
    grossProfitPerUnit -
    marketplaceFeeAmount -
    shippingSubsidy -
    adCostPerUnit -
    discountPerUnit -
    otherCostPerUnit;

  const estimatedNetMarginPercent =
    sellingPrice > 0 ? (estimatedNetProfitPerUnit / sellingPrice) * 100 : 0;

  return {
    sellingPrice,
    purchaseCost,
    grossProfitPerUnit,
    grossMarginPercent,
    marketplaceFeeAmount,
    shippingSubsidy,
    adCostPerUnit,
    discountPerUnit,
    otherCostPerUnit,
    estimatedNetProfitPerUnit,
    estimatedNetMarginPercent,
  };
}

export const ORDER_WORKFLOW_SEQUENCE: OrderStatus[] = [
  'VERIFICATION',
  'VERIFIED',
  'WAITING FOR SUPPLIER',
  'SUPPLIER PROCESSING',
  'READY TO SHIP',
  'SHIPPED',
  'DELIVERED',
  'COMPLETED',
];

const EXTRA_STATES: OrderStatus[] = [
  'CANCELLED',
  'FAILED DELIVERY',
  'RETURNED',
  'REFUNDED',
  'DISPUTED',
];

export function getNextAllowedStatuses(current: OrderStatus): OrderStatus[] {
  const effective: OrderStatus = current === 'NEW' ? 'VERIFICATION' : current;
  const idx = ORDER_WORKFLOW_SEQUENCE.indexOf(effective);
  const allowed: OrderStatus[] = [];

  if (idx >= 0 && idx < ORDER_WORKFLOW_SEQUENCE.length - 1) {
    allowed.push(ORDER_WORKFLOW_SEQUENCE[idx + 1]);
  }

  if (effective === 'VERIFICATION' || effective === 'VERIFIED' || effective === 'WAITING FOR SUPPLIER') {
    allowed.push('CANCELLED');
  }
  if (effective === 'SHIPPED') {
    allowed.push('FAILED DELIVERY');
  }
  if (effective === 'DELIVERED' || effective === 'FAILED DELIVERY') {
    allowed.push('RETURNED', 'DISPUTED');
  }
  if (effective === 'RETURNED' || effective === 'DISPUTED' || effective === 'CANCELLED') {
    allowed.push('REFUNDED');
  }
  if (effective === 'FAILED DELIVERY') {
    allowed.push('SHIPPED');
  }

  return allowed;
}

export function isValidOrderTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return false;
  if (!ORDER_WORKFLOW_SEQUENCE.includes(to) && !EXTRA_STATES.includes(to)) {
    return false;
  }
  return getNextAllowedStatuses(from).includes(to);
}

const TERMINAL_LOCKED_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'COMPLETED',
  'CANCELLED',
  'REFUNDED',
]);

export function isTerminalLockedOrderStatus(status: OrderStatus): boolean {
  return TERMINAL_LOCKED_ORDER_STATUSES.has(status);
}

export function resolveLastSequentialStage(
  current: OrderStatus,
  statusHistory?: Order['statusHistory']
): OrderStatus {
  const effective: OrderStatus = current === 'NEW' ? 'VERIFICATION' : current;
  if (ORDER_WORKFLOW_SEQUENCE.includes(effective)) {
    return effective;
  }
  if (statusHistory && statusHistory.length > 0) {
    for (let i = statusHistory.length - 1; i >= 0; i -= 1) {
      const h = statusHistory[i];
      const toStatus = h.toStatus === 'NEW' ? 'VERIFICATION' : h.toStatus;
      if (ORDER_WORKFLOW_SEQUENCE.includes(toStatus)) return toStatus;
      const fromStatus = h.fromStatus === 'NEW' ? 'VERIFICATION' : h.fromStatus;
      if (fromStatus && ORDER_WORKFLOW_SEQUENCE.includes(fromStatus)) return fromStatus;
    }
  }
  if (effective === 'FAILED DELIVERY') return 'SHIPPED';
  if (effective === 'RETURNED' || effective === 'DISPUTED') return 'DELIVERED';
  return 'VERIFICATION';
}

export function getAllowedRollbackStages(
  current: OrderStatus,
  statusHistory?: Order['statusHistory']
): OrderStatus[] {
  const effective: OrderStatus = current === 'NEW' ? 'VERIFICATION' : current;
  if (isTerminalLockedOrderStatus(effective)) {
    return [];
  }
  const seqIdx = ORDER_WORKFLOW_SEQUENCE.indexOf(effective);
  if (seqIdx > 0) {
    return ORDER_WORKFLOW_SEQUENCE.slice(0, seqIdx);
  }
  if (seqIdx === 0) {
    return [];
  }
  // Non-terminal exception states (FAILED DELIVERY, RETURNED, DISPUTED)
  const anchor = resolveLastSequentialStage(effective, statusHistory);
  const anchorIdx = Math.max(0, ORDER_WORKFLOW_SEQUENCE.indexOf(anchor));
  return ORDER_WORKFLOW_SEQUENCE.slice(0, anchorIdx + 1);
}

export function getPreviousSequentialStage(
  current: OrderStatus,
  statusHistory?: Order['statusHistory']
): OrderStatus | null {
  const allowed = getAllowedRollbackStages(current, statusHistory);
  return allowed.length > 0 ? allowed[allowed.length - 1] : null;
}

export function canRollbackOrderToStage(
  current: OrderStatus,
  target: OrderStatus,
  statusHistory?: Order['statusHistory']
): boolean {
  return getAllowedRollbackStages(current, statusHistory).includes(target);
}

export function canCancelOrderAtStage(current: OrderStatus): boolean {
  return (
    current === 'NEW' ||
    current === 'VERIFICATION' ||
    current === 'VERIFIED' ||
    current === 'WAITING FOR SUPPLIER' ||
    current === 'SUPPLIER PROCESSING' ||
    current === 'READY TO SHIP'
  );
}

export function detectDuplicateOrder(
  orders: Order[],
  customerId: string,
  productIds: string[],
  referenceIsoDate: string
): Order | null {
  const refTime = new Date(referenceIsoDate).getTime();
  const windowMs = 24 * 60 * 60 * 1000;

  for (const order of orders) {
    if (order.fulfillmentStatus === 'CANCELLED' || order.fulfillmentStatus === 'REFUNDED') {
      continue;
    }
    if (order.customerId !== customerId) continue;
    const orderTime = new Date(order.orderDate).getTime();
    if (Math.abs(refTime - orderTime) > windowMs) continue;

    const orderProductIds = new Set(order.items.map((i) => i.productId));
    const hasOverlap = productIds.some((id) => orderProductIds.has(id));
    if (hasOverlap) {
      return order;
    }
  }
  return null;
}

export interface DashboardMetrics {
  totalOrderValue: number;
  recognizedRevenue: number;
  cashReceived: number;
  totalCogs: number;
  grossProfit: number;
  totalMarketplaceFees: number;
  totalAdCosts: number;
  totalShippingExpenses: number;
  totalOperationalExpenses: number;
  totalRefunds: number;
  netProfit: number;
  totalOrders: number;
  pendingOrders: number;
  completedOrders: number;
  averageOrderValue: number;
  profitMarginPercent: number;
  accountsReceivable: number;
  accountsPayable: number;
}

const EXCLUDED_ACTIVE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'CANCELLED',
  'REFUNDED',
  'RETURNED',
]);

export function calculateDashboardMetrics(
  orders: Order[],
  transactions: FinanceTransaction[],
  purchaseOrders: PurchaseOrder[]
): DashboardMetrics {
  const validOrders = orders.filter((o) => !EXCLUDED_ACTIVE_STATUSES.has(o.fulfillmentStatus));
  const completedSet = orders.filter(
    (o) => o.fulfillmentStatus === 'COMPLETED' || o.fulfillmentStatus === 'DELIVERED'
  );
  const pendingSet = orders.filter(
    (o) =>
      !EXCLUDED_ACTIVE_STATUSES.has(o.fulfillmentStatus) &&
      o.fulfillmentStatus !== 'COMPLETED' &&
      o.fulfillmentStatus !== 'DELIVERED'
  );

  const totalOrderValue = validOrders.reduce((sum, o) => sum + o.totalOrderValue, 0);

  // Revenue is recognized only upon DELIVERED or COMPLETED orders
  const recognizedRevenue = completedSet.reduce((sum, o) => sum + o.subtotal - o.discount, 0);

  const totalCogs = completedSet.reduce(
    (sum, o) => sum + o.items.reduce((iSum, item) => iSum + item.purchaseCost * item.quantity, 0),
    0
  );

  const grossProfit = recognizedRevenue - totalCogs;

  const totalMarketplaceFees = completedSet.reduce((sum, o) => sum + o.marketplaceFee, 0);
  const totalAdCostsFromTx = transactions
    .filter((t) => t.status === 'SETTLED' && t.category === 'BIAYA_IKLAN' && t.type === 'OUTFLOW')
    .reduce((sum, t) => sum + t.amount, 0);
  const totalShippingFromTx = transactions
    .filter((t) => t.status === 'SETTLED' && t.category === 'ONGKOS_KIRIM' && t.type === 'OUTFLOW')
    .reduce((sum, t) => sum + t.amount, 0);
  const totalOperationalExpenses = transactions
    .filter(
      (t) =>
        t.status === 'SETTLED' &&
        (t.category === 'OPERASIONAL' || t.category === 'LAINNYA') &&
        t.type === 'OUTFLOW'
    )
    .reduce((sum, t) => sum + t.amount, 0);
  const totalRefunds = transactions
    .filter((t) => t.status === 'SETTLED' && t.category === 'REFUND_PELANGGAN' && t.type === 'OUTFLOW')
    .reduce((sum, t) => sum + t.amount, 0);

  const cashReceived = transactions
    .filter((t) => t.status === 'SETTLED' && t.type === 'INFLOW')
    .reduce((sum, t) => sum + t.amount, 0);

  const netProfit =
    grossProfit -
    totalMarketplaceFees -
    totalAdCostsFromTx -
    totalShippingFromTx -
    totalOperationalExpenses -
    totalRefunds;

  const averageOrderValue = validOrders.length > 0 ? totalOrderValue / validOrders.length : 0;
  const profitMarginPercent = recognizedRevenue > 0 ? (netProfit / recognizedRevenue) * 100 : 0;

  // Accounts receivable: valid orders where payment is not yet PAID or escrow/COD settlement not settled
  const accountsReceivable = validOrders
    .filter(
      (o) =>
        o.paymentStatus !== 'PAID' ||
        o.settlementStatus === 'SETTLEMENT_PENDING' ||
        o.settlementStatus === 'IN_TRANSIT'
    )
    .reduce((sum, o) => sum + o.totalOrderValue, 0);

  // Accounts payable: unpaid Purchase Orders
  const accountsPayable = purchaseOrders
    .filter((po) => !po.isPaid)
    .reduce((sum, po) => sum + (po.totalActualCost || po.totalExpectedCost), 0);

  return {
    totalOrderValue,
    recognizedRevenue,
    cashReceived,
    totalCogs,
    grossProfit,
    totalMarketplaceFees,
    totalAdCosts: totalAdCostsFromTx,
    totalShippingExpenses: totalShippingFromTx,
    totalOperationalExpenses,
    totalRefunds,
    netProfit,
    totalOrders: orders.length,
    pendingOrders: pendingSet.length,
    completedOrders: completedSet.length,
    averageOrderValue,
    profitMarginPercent,
    accountsReceivable,
    accountsPayable,
  };
}

export function calculateLevelFromXp(xp: number): {
  level: number;
  currentLevelMinXp: number;
  nextLevelXp: number;
  progressPercent: number;
  rankTitle: string;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = Math.floor(Math.sqrt(safeXp / 120)) + 1;
  const currentLevelMinXp = Math.pow(level - 1, 2) * 120;
  const nextLevelXp = Math.pow(level, 2) * 120;
  const span = Math.max(1, nextLevelXp - currentLevelMinXp);
  const progressPercent = Math.min(100, Math.round(((safeXp - currentLevelMinXp) / span) * 100));

  const rankTitles = [
    'Perintis Toko',
    'Kurator Produk',
    'Operator Andal',
    'Manajer Rantai Pasok',
    'Direktur E-Commerce',
    'Taipan Nusantara',
  ];
  const rankTitle = rankTitles[Math.min(rankTitles.length - 1, Math.floor((level - 1) / 2))];

  return {
    level,
    currentLevelMinXp,
    nextLevelXp,
    progressPercent,
    rankTitle,
  };
}

export function canAwardXpForEvent(ledger: XpTransaction[], eventKey: string): boolean {
  return !ledger.some((entry) => entry.eventKey === eventKey);
}

export function calculateCustomerLtv(orders: Order[], customerId: string): {
  totalSpent: number;
  orderCount: number;
  completedCount: number;
} {
  const customerOrders = orders.filter((o) => o.customerId === customerId);
  const valid = customerOrders.filter((o) => !EXCLUDED_ACTIVE_STATUSES.has(o.fulfillmentStatus));
  const completed = customerOrders.filter(
    (o) => o.fulfillmentStatus === 'COMPLETED' || o.fulfillmentStatus === 'DELIVERED'
  );
  return {
    totalSpent: valid.reduce((sum, o) => sum + o.totalOrderValue, 0),
    orderCount: customerOrders.length,
    completedCount: completed.length,
  };
}

export function getPrimarySupplierForProduct(
  product: Product,
  suppliers: Supplier[]
): { supplier: Supplier | undefined; cost: number; stock: number } {
  const primaryLink =
    product.supplierLinks.find((l) => l.isPrimary) || product.supplierLinks[0];
  if (!primaryLink) {
    return { supplier: undefined, cost: 0, stock: 0 };
  }
  const supplier = suppliers.find((s) => s.id === primaryLink.supplierId);
  return {
    supplier,
    cost: primaryLink.purchasePrice,
    stock: primaryLink.stockAvailable,
  };
}

export interface OrderStageStepInfo {
  status: OrderStatus;
  stepNumber: number;
  state: 'completed' | 'current' | 'upcoming';
  historyEntry: Order['statusHistory'][number] | null;
}

export interface OrderProgressSummary {
  currentStepNumber: number;
  totalSteps: number;
  progressPercent: number;
  isException: boolean;
  exceptionStatus: OrderStatus | null;
  ownerRole: 'Admin' | 'Supplier' | 'Kurir' | 'Selesai' | 'Perlu Tindakan';
  steps: OrderStageStepInfo[];
}

export function getOrderStageOwnerRole(
  status: OrderStatus
): 'Admin' | 'Supplier' | 'Kurir' | 'Selesai' | 'Perlu Tindakan' {
  if (status === 'NEW' || status === 'VERIFICATION' || status === 'VERIFIED') {
    return 'Admin';
  }
  if (
    status === 'WAITING FOR SUPPLIER' ||
    status === 'SUPPLIER PROCESSING' ||
    status === 'READY TO SHIP'
  ) {
    return 'Supplier';
  }
  if (status === 'SHIPPED') {
    return 'Kurir';
  }
  if (status === 'DELIVERED' || status === 'COMPLETED') {
    return 'Selesai';
  }
  return 'Perlu Tindakan';
}

export function calculateOrderProgressSummary(order: Order): OrderProgressSummary {
  const totalSteps = ORDER_WORKFLOW_SEQUENCE.length;
  const normalizedStatus: OrderStatus =
    order.fulfillmentStatus === 'NEW' ? 'VERIFICATION' : order.fulfillmentStatus;
  const directIdx = ORDER_WORKFLOW_SEQUENCE.indexOf(normalizedStatus);
  const isException = directIdx === -1;

  // Map latest history entry per sequential status
  const historyMap = new Map<OrderStatus, Order['statusHistory'][number]>();
  for (const h of order.statusHistory) {
    const normalizedTo: OrderStatus = h.toStatus === 'NEW' ? 'VERIFICATION' : h.toStatus;
    historyMap.set(normalizedTo, h);
  }

  let reachedIdx = directIdx;
  if (isException) {
    // Infer highest sequential stage reached before branching to exception
    reachedIdx = 0;
    for (const h of order.statusHistory) {
      const normalizedTo: OrderStatus = h.toStatus === 'NEW' ? 'VERIFICATION' : h.toStatus;
      const seqIdx = ORDER_WORKFLOW_SEQUENCE.indexOf(normalizedTo);
      if (seqIdx > reachedIdx) {
        reachedIdx = seqIdx;
      }
      if (h.fromStatus) {
        const normalizedFrom: OrderStatus = h.fromStatus === 'NEW' ? 'VERIFICATION' : h.fromStatus;
        const fromIdx = ORDER_WORKFLOW_SEQUENCE.indexOf(normalizedFrom);
        if (fromIdx > reachedIdx) {
          reachedIdx = fromIdx;
        }
      }
    }
  }

  const currentStepNumber = Math.max(1, reachedIdx + 1);
  const progressPercent = isException
    ? Math.round(((reachedIdx + 1) / totalSteps) * 100)
    : Math.round(((directIdx + 1) / totalSteps) * 100);

  const steps: OrderStageStepInfo[] = ORDER_WORKFLOW_SEQUENCE.map((st, idx) => {
    let state: 'completed' | 'current' | 'upcoming' = 'upcoming';
    if (isException) {
      state = idx <= reachedIdx ? 'completed' : 'upcoming';
    } else if (idx < directIdx) {
      state = 'completed';
    } else if (idx === directIdx) {
      state = 'current';
    }
    return {
      status: st,
      stepNumber: idx + 1,
      state,
      historyEntry: historyMap.get(st) ?? null,
    };
  });

  return {
    currentStepNumber,
    totalSteps,
    progressPercent,
    isException,
    exceptionStatus: isException ? order.fulfillmentStatus : null,
    ownerRole: getOrderStageOwnerRole(order.fulfillmentStatus),
    steps,
  };
}

export interface PipelineStageBucket {
  status: OrderStatus;
  count: number;
  totalValue: number;
  sharePercent: number;
  orders: Order[];
}

export interface OverallOrderPipelineSummary {
  totalCount: number;
  completedCount: number;
  activeCount: number;
  exceptionCount: number;
  completionRatePercent: number;
  attentionCount: number;
  bottleneckStage: OrderStatus | null;
  stages: PipelineStageBucket[];
  exceptions: PipelineStageBucket[];
}

export function calculateOverallOrderPipeline(orders: Order[]): OverallOrderPipelineSummary {
  const totalCount = orders.length;
  const stageMap = new Map<OrderStatus, Order[]>();
  for (const st of ORDER_WORKFLOW_SEQUENCE) stageMap.set(st, []);
  for (const st of EXTRA_STATES) stageMap.set(st, []);

  for (const ord of orders) {
    const normalizedStatus: OrderStatus =
      ord.fulfillmentStatus === 'NEW' ? 'VERIFICATION' : ord.fulfillmentStatus;
    const bucket = stageMap.get(normalizedStatus);
    if (bucket) bucket.push(ord);
  }

  const stages: PipelineStageBucket[] = ORDER_WORKFLOW_SEQUENCE.map((st) => {
    const list = stageMap.get(st) || [];
    return {
      status: st,
      count: list.length,
      totalValue: list.reduce((s, o) => s + o.totalOrderValue, 0),
      sharePercent: totalCount > 0 ? Math.round((list.length / totalCount) * 100) : 0,
      orders: list,
    };
  });

  const exceptions: PipelineStageBucket[] = EXTRA_STATES.map((st) => {
    const list = stageMap.get(st) || [];
    return {
      status: st,
      count: list.length,
      totalValue: list.reduce((s, o) => s + o.totalOrderValue, 0),
      sharePercent: totalCount > 0 ? Math.round((list.length / totalCount) * 100) : 0,
      orders: list,
    };
  });

  const completedCount =
    (stageMap.get('DELIVERED')?.length || 0) + (stageMap.get('COMPLETED')?.length || 0);
  const exceptionCount = exceptions.reduce((s, e) => s + e.count, 0);
  const activeCount = Math.max(0, totalCount - completedCount - exceptionCount);
  const completionRatePercent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const attentionCount =
    (stageMap.get('VERIFICATION')?.length || 0) +
    (stageMap.get('WAITING FOR SUPPLIER')?.length || 0) +
    (stageMap.get('FAILED DELIVERY')?.length || 0) +
    (stageMap.get('DISPUTED')?.length || 0);

  const activeStages = stages.filter(
    (s) => s.status !== 'DELIVERED' && s.status !== 'COMPLETED' && s.count > 0
  );
  activeStages.sort((a, b) => b.count - a.count);
  const bottleneckStage = activeStages[0]?.status ?? null;

  return {
    totalCount,
    completedCount,
    activeCount,
    exceptionCount,
    completionRatePercent,
    attentionCount,
    bottleneckStage,
    stages,
    exceptions,
  };
}

export type OrderProgressPhaseId =
  | 'VERIFICATION_PHASE'
  | 'SUPPLIER_PO_PHASE'
  | 'SHIPPING_PHASE'
  | 'SETTLEMENT_PHASE';

export interface OrderProgressPhaseDefinition {
  id: OrderProgressPhaseId;
  phaseNumber: number;
  label: string;
  shortDescription: string;
  ownerRole: string;
  stages: OrderStatus[];
}

export const ORDER_PROGRESS_PHASES: OrderProgressPhaseDefinition[] = [
  {
    id: 'VERIFICATION_PHASE',
    phaseNumber: 1,
    label: 'Verifikasi & Validasi',
    shortDescription: 'Audit stok, alamat, duplikat, margin & validasi bayar/COD',
    ownerRole: 'Admin',
    stages: ['VERIFICATION'],
  },
  {
    id: 'SUPPLIER_PO_PHASE',
    phaseNumber: 2,
    label: 'PO & Proses Supplier',
    shortDescription: 'Terbitkan PO, kirim ke supplier, konfirmasi & QC packing',
    ownerRole: 'Admin / Fulfillment',
    stages: ['VERIFIED', 'WAITING FOR SUPPLIER', 'SUPPLIER PROCESSING'],
  },
  {
    id: 'SHIPPING_PHASE',
    phaseNumber: 3,
    label: 'Pengiriman',
    shortDescription: 'Input resi, serah kurir & pantau pengiriman hingga tiba',
    ownerRole: 'Fulfillment / Logistik',
    stages: ['READY TO SHIP', 'SHIPPED'],
  },
  {
    id: 'SETTLEMENT_PHASE',
    phaseNumber: 4,
    label: 'Settlement & Selesai',
    shortDescription: 'Pelunasan COD/escrow, invoice lunas, tutup order & retensi',
    ownerRole: 'Finance & CS',
    stages: ['DELIVERED', 'COMPLETED'],
  },
];

export function getPhaseForOrderStatus(
  status: OrderStatus,
  statusHistory?: Order['statusHistory']
): OrderProgressPhaseDefinition {
  const sequentialStage = resolveLastSequentialStage(status, statusHistory);
  return (
    ORDER_PROGRESS_PHASES.find((phase) => phase.stages.includes(sequentialStage)) ||
    ORDER_PROGRESS_PHASES[0]
  );
}

export interface OrderPhaseStepInfo {
  phase: OrderProgressPhaseDefinition;
  phaseNumber: number;
  state: 'completed' | 'current' | 'upcoming';
  activeSubStage: OrderStatus | null;
  subStagesCompletedCount: number;
  subStagesTotalCount: number;
  historyEntry: Order['statusHistory'][number] | null;
}

export interface OrderPhaseProgressSummary {
  currentPhase: OrderProgressPhaseDefinition;
  currentPhaseNumber: number;
  totalPhases: number;
  activeSubStage: OrderStatus;
  activeSubStageNumber: number;
  totalSubStages: number;
  progressPercent: number;
  isException: boolean;
  exceptionStatus: OrderStatus | null;
  ownerRole: ReturnType<typeof getOrderStageOwnerRole>;
  phases: OrderPhaseStepInfo[];
}

export function calculateOrderPhaseProgress(order: Order): OrderPhaseProgressSummary {
  const base = calculateOrderProgressSummary(order);
  const activeSubStage =
    base.steps[Math.max(0, base.currentStepNumber - 1)]?.status || 'VERIFICATION';
  const currentPhase = getPhaseForOrderStatus(activeSubStage, order.statusHistory);
  const currentPhaseNumber = currentPhase.phaseNumber;

  const historyMap = new Map<OrderStatus, Order['statusHistory'][number]>();
  for (const h of order.statusHistory) {
    const normalizedTo: OrderStatus = h.toStatus === 'NEW' ? 'VERIFICATION' : h.toStatus;
    historyMap.set(normalizedTo, h);
  }

  const phases: OrderPhaseStepInfo[] = ORDER_PROGRESS_PHASES.map((phase) => {
    let state: 'completed' | 'current' | 'upcoming' = 'upcoming';
    if (base.isException) {
      state =
        phase.phaseNumber < currentPhaseNumber
          ? 'completed'
          : phase.phaseNumber === currentPhaseNumber
            ? 'current'
            : 'upcoming';
    } else if (phase.phaseNumber < currentPhaseNumber) {
      state = 'completed';
    } else if (phase.phaseNumber === currentPhaseNumber) {
      state = order.fulfillmentStatus === 'COMPLETED' ? 'completed' : 'current';
    }

    let subStagesCompletedCount = 0;
    for (const sub of phase.stages) {
      const seqIdx = ORDER_WORKFLOW_SEQUENCE.indexOf(sub);
      if (seqIdx < base.currentStepNumber - 1) {
        subStagesCompletedCount += 1;
      } else if (
        seqIdx === base.currentStepNumber - 1 &&
        (order.fulfillmentStatus === 'COMPLETED' || base.isException)
      ) {
        subStagesCompletedCount += 1;
      }
    }

    let latestHistory: Order['statusHistory'][number] | null = null;
    for (const sub of phase.stages) {
      const entry = historyMap.get(sub);
      if (entry && (!latestHistory || entry.timestamp >= latestHistory.timestamp)) {
        latestHistory = entry;
      }
    }

    return {
      phase,
      phaseNumber: phase.phaseNumber,
      state,
      activeSubStage: phase.stages.includes(activeSubStage) ? activeSubStage : null,
      subStagesCompletedCount,
      subStagesTotalCount: phase.stages.length,
      historyEntry: latestHistory,
    };
  });

  return {
    currentPhase,
    currentPhaseNumber,
    totalPhases: ORDER_PROGRESS_PHASES.length,
    activeSubStage,
    activeSubStageNumber: base.currentStepNumber,
    totalSubStages: base.totalSteps,
    progressPercent: base.progressPercent,
    isException: base.isException,
    exceptionStatus: base.exceptionStatus,
    ownerRole: base.ownerRole,
    phases,
  };
}

export interface PipelinePhaseBucket {
  phase: OrderProgressPhaseDefinition;
  count: number;
  activeNonCompletedCount: number;
  totalValue: number;
  sharePercent: number;
  orders: Order[];
  subStageCounts: { status: OrderStatus; count: number }[];
}

export interface OverallOrderPhasePipelineSummary {
  totalCount: number;
  completedCount: number;
  activeCount: number;
  exceptionCount: number;
  completionRatePercent: number;
  attentionCount: number;
  bottleneckPhaseId: OrderProgressPhaseId | null;
  bottleneckPhaseLabel: string | null;
  phases: PipelinePhaseBucket[];
  exceptions: PipelineStageBucket[];
}

export function calculateOverallOrderPhasePipeline(
  orders: Order[]
): OverallOrderPhasePipelineSummary {
  const base = calculateOverallOrderPipeline(orders);
  const stageBucketByStatus = new Map<OrderStatus, PipelineStageBucket>(
    base.stages.map((s) => [s.status, s])
  );

  const phases: PipelinePhaseBucket[] = ORDER_PROGRESS_PHASES.map((phase) => {
    const phaseOrders: Order[] = [];
    const subStageCounts = phase.stages.map((st) => {
      const bucket = stageBucketByStatus.get(st);
      const count = bucket?.count || 0;
      if (bucket?.orders.length) {
        phaseOrders.push(...bucket.orders);
      }
      return { status: st, count };
    });

    const activeNonCompletedCount = phaseOrders.filter(
      (o) => o.fulfillmentStatus !== 'COMPLETED'
    ).length;

    return {
      phase,
      count: phaseOrders.length,
      activeNonCompletedCount,
      totalValue: phaseOrders.reduce((s, o) => s + o.totalOrderValue, 0),
      sharePercent:
        base.totalCount > 0 ? Math.round((phaseOrders.length / base.totalCount) * 100) : 0,
      orders: phaseOrders,
      subStageCounts,
    };
  });

  const activePhases = phases
    .filter((p) => p.activeNonCompletedCount > 0)
    .sort((a, b) => b.activeNonCompletedCount - a.activeNonCompletedCount);
  const bottleneck = activePhases[0] || null;

  return {
    totalCount: base.totalCount,
    completedCount: base.completedCount,
    activeCount: base.activeCount,
    exceptionCount: base.exceptionCount,
    completionRatePercent: base.completionRatePercent,
    attentionCount: base.attentionCount,
    bottleneckPhaseId: bottleneck ? bottleneck.phase.id : null,
    bottleneckPhaseLabel: bottleneck ? bottleneck.phase.label : null,
    phases,
    exceptions: base.exceptions,
  };
}


