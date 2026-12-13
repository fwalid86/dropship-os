import type { DropshipStateData, Order } from '../types/domain';

function extractEntityVersionMs(item: unknown): number {
  if (!item || typeof item !== 'object') return 0;
  const rec = item as Record<string, unknown>;
  const candidates = [
    rec.updatedAt,
    rec.lastMessageAt,
    rec.timestamp,
    rec.settledAt,
    rec.resolvedAt,
    rec.shippedAt,
    rec.createdAt,
    rec.orderDate,
  ];
  let maxMs = 0;
  for (const val of candidates) {
    if (typeof val === 'string' && val) {
      const ms = Date.parse(val);
      if (Number.isFinite(ms) && ms > maxMs) maxMs = ms;
    }
  }
  if (Array.isArray(rec.statusHistory) && rec.statusHistory.length > 0) {
    const lastHist = rec.statusHistory[rec.statusHistory.length - 1] as
      | { timestamp?: string }
      | undefined;
    if (lastHist?.timestamp) {
      const ms = Date.parse(lastHist.timestamp);
      if (Number.isFinite(ms) && ms > maxMs) maxMs = ms;
    }
  }
  return maxMs;
}

function getOrderRichnessScore(order: Order): number {
  const histCount = order.statusHistory?.length ?? 0;
  const logCount = order.operationalLogs?.length ?? 0;
  return histCount * 100 + logCount;
}

export function mergeEntityArraysById<T extends { id: string }>(
  localItems: T[] = [],
  remoteItems: T[] = [],
  options: { preferHigherOrderScore?: boolean } = {}
): T[] {
  if (remoteItems.length === 0) return localItems;
  if (localItems.length === 0) return remoteItems;

  const mergedMap = new Map<string, T>();
  for (const item of localItems) {
    if (item?.id) mergedMap.set(item.id, item);
  }

  for (const remoteItem of remoteItems) {
    if (!remoteItem?.id) continue;
    const localItem = mergedMap.get(remoteItem.id);
    if (!localItem) {
      mergedMap.set(remoteItem.id, remoteItem);
      continue;
    }

    const localMs = extractEntityVersionMs(localItem);
    const remoteMs = extractEntityVersionMs(remoteItem);

    if (remoteMs > localMs) {
      mergedMap.set(remoteItem.id, remoteItem);
    } else if (remoteMs === localMs && options.preferHigherOrderScore) {
      const localScore = getOrderRichnessScore(localItem as unknown as Order);
      const remoteScore = getOrderRichnessScore(remoteItem as unknown as Order);
      mergedMap.set(remoteItem.id, remoteScore >= localScore ? remoteItem : localItem);
    } else if (remoteMs === localMs) {
      // On equal timestamp, remote wins for canonical cloud sync consistency
      mergedMap.set(remoteItem.id, remoteItem);
    }
  }

  return Array.from(mergedMap.values());
}

/**
 * Per-entity optimistic concurrency merge for multi-device / multi-admin workspace sync.
 * Prevents an update on Order A in Device 1 from overwriting concurrent edits on Order B in Device 2.
 */
export function mergeRemoteWorkspaceState(
  local: DropshipStateData,
  remote: Partial<DropshipStateData>
): Partial<DropshipStateData> {
  return {
    ...remote,
    activeBusinessId: remote.activeBusinessId || local.activeBusinessId,
    orders: remote.orders
      ? mergeEntityArraysById(local.orders, remote.orders, { preferHigherOrderScore: true })
      : local.orders,
    products: remote.products
      ? mergeEntityArraysById(local.products, remote.products)
      : local.products,
    suppliers: remote.suppliers
      ? mergeEntityArraysById(local.suppliers, remote.suppliers)
      : local.suppliers,
    customers: remote.customers
      ? mergeEntityArraysById(local.customers, remote.customers)
      : local.customers,
    purchaseOrders: remote.purchaseOrders
      ? mergeEntityArraysById(local.purchaseOrders, remote.purchaseOrders)
      : local.purchaseOrders,
    shipments: remote.shipments
      ? mergeEntityArraysById(local.shipments, remote.shipments)
      : local.shipments,
    transactions: remote.transactions
      ? mergeEntityArraysById(local.transactions, remote.transactions)
      : local.transactions,
    conversations: remote.conversations
      ? mergeEntityArraysById(local.conversations, remote.conversations)
      : local.conversations,
    productResearches: remote.productResearches
      ? mergeEntityArraysById(local.productResearches || [], remote.productResearches)
      : local.productResearches,
    supplierCandidates: remote.supplierCandidates
      ? mergeEntityArraysById(local.supplierCandidates || [], remote.supplierCandidates)
      : local.supplierCandidates,
    marketplaceSettlements: remote.marketplaceSettlements
      ? mergeEntityArraysById(local.marketplaceSettlements || [], remote.marketplaceSettlements)
      : local.marketplaceSettlements,
    marketplaceSkuMappings: remote.marketplaceSkuMappings
      ? mergeEntityArraysById(local.marketplaceSkuMappings || [], remote.marketplaceSkuMappings)
      : local.marketplaceSkuMappings,
    marketplaceOrderQueue: remote.marketplaceOrderQueue
      ? mergeEntityArraysById(local.marketplaceOrderQueue || [], remote.marketplaceOrderQueue)
      : local.marketplaceOrderQueue,
    approvalRequests: remote.approvalRequests
      ? mergeEntityArraysById(local.approvalRequests || [], remote.approvalRequests)
      : local.approvalRequests,
    outboxQueue: remote.outboxQueue
      ? mergeEntityArraysById(local.outboxQueue || [], remote.outboxQueue)
      : local.outboxQueue,
    auditLogs: remote.auditLogs
      ? mergeEntityArraysById(local.auditLogs || [], remote.auditLogs).sort((a, b) =>
          b.timestamp.localeCompare(a.timestamp)
        )
      : local.auditLogs,
  };
}
