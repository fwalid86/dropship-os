import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import type { DropshipStateData, Order, TeamRole } from '../types/domain';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getRolePermissions } from '../utils/rbac';

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || 'doc_default';
}

function hashPayload(raw: string): string {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${raw.length}:${(hash >>> 0).toString(36)}`;
}

export interface CloudWorkspaceSession {
  workspaceId: string;
  ownerId: string;
  memberRole: TeamRole;
  syncRevision: number;
}

const knownDocPaths = new Set<string>();
const syncedHashByPath = new Map<string, string>();

export function resetFirestoreSyncCache(): void {
  knownDocPaths.clear();
  syncedHashByPath.clear();
}

export async function ensureUserWorkspace(
  user: User,
  localState: DropshipStateData
): Promise<CloudWorkspaceSession> {
  const userRef = doc(db, 'users', user.uid);
  let workspaceId = user.uid;

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email?.split('@')[0] || 'Owner Toko',
        defaultWorkspaceId: workspaceId,
        photoURL: user.photoURL || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const uData = userSnap.data() as { defaultWorkspaceId?: string };
      if (uData.defaultWorkspaceId) {
        workspaceId = uData.defaultWorkspaceId;
      }
      await updateDoc(userRef, {
        displayName: user.displayName || user.email?.split('@')[0] || 'Owner Toko',
        photoURL: user.photoURL || '',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }

  const wsRef = doc(db, 'workspaces', workspaceId);
  let ownerId = user.uid;
  let syncRevision = 1;

  try {
    const wsSnap = await getDoc(wsRef);
    if (!wsSnap.exists()) {
      const bizName = localState.businesses[0]?.name || 'Dropship OS Workspace';
      await setDoc(wsRef, {
        id: workspaceId,
        ownerId: user.uid,
        ownerEmail: user.email || '',
        name: bizName.slice(0, 120),
        activeBusinessId: localState.activeBusinessId || 'biz-1',
        syncRevision: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const ownerMemberRef = doc(db, 'workspaces', workspaceId, 'members', user.uid);
      await setDoc(ownerMemberRef, {
        uid: user.uid,
        workspaceId,
        email: user.email || '',
        displayName: user.displayName || 'Owner',
        role: 'Owner',
        addedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const wsData = wsSnap.data() as { ownerId?: string; syncRevision?: number };
      ownerId = wsData.ownerId || user.uid;
      syncRevision = typeof wsData.syncRevision === 'number' ? wsData.syncRevision : 1;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceId}`);
  }

  let memberRole: TeamRole = ownerId === user.uid ? 'Owner' : 'CS & Order Admin';
  if (ownerId !== user.uid) {
    try {
      const memSnap = await getDoc(doc(db, 'workspaces', workspaceId, 'members', user.uid));
      if (memSnap.exists()) {
        const data = memSnap.data() as { role?: TeamRole };
        if (data.role) memberRole = data.role;
      }
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.GET,
        `workspaces/${workspaceId}/members/${user.uid}`
      );
    }
  }

  return {
    workspaceId,
    ownerId,
    memberRole,
    syncRevision,
  };
}

async function readAllPaginatedCollectionPayloads<T>(
  workspaceId: string,
  subcol: string,
  pageSize = 250
): Promise<T[]> {
  const colRef = collection(db, 'workspaces', workspaceId, subcol);
  const items: T[] = [];
  let lastDoc: QueryDocumentSnapshot | null = null;
  let pages = 0;

  while (pages < 40) {
    pages++;
    const q: Query = lastDoc
      ? query(
          colRef,
          where('workspaceId', '==', workspaceId),
          orderBy(documentId()),
          startAfter(lastDoc),
          limit(pageSize)
        )
      : query(
          colRef,
          where('workspaceId', '==', workspaceId),
          orderBy(documentId()),
          limit(pageSize)
        );

    const snap: QuerySnapshot = await getDocs(q);
    if (snap.empty) break;

    snap.forEach((docSnap: QueryDocumentSnapshot) => {
      const docPath = `workspaces/${workspaceId}/${subcol}/${docSnap.id}`;
      knownDocPaths.add(docPath);
      const d = docSnap.data() as { payloadJson?: string };
      if (d.payloadJson) {
        syncedHashByPath.set(docPath, hashPayload(d.payloadJson));
        try {
          items.push(JSON.parse(d.payloadJson) as T);
        } catch {
          // ignore corrupted payload
        }
      }
    });

    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }

  return items;
}

export async function loadWorkspaceStateFromFirestore(
  workspaceId: string
): Promise<Partial<DropshipStateData> | null> {
  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
    if (!wsSnap.exists()) return null;
    const wsMeta = wsSnap.data() as { activeBusinessId?: string };

    const safeRead = async <T>(subcol: string): Promise<T[]> => {
      try {
        return await readAllPaginatedCollectionPayloads<T>(workspaceId, subcol);
      } catch {
        return [];
      }
    };

    const [
      orders,
      products,
      suppliers,
      customers,
      purchaseOrders,
      shipments,
      transactions,
      buckets,
      productResearches,
      supplierCandidates,
      marketplaceSettlements,
      marketplaceSkuMappings,
      marketplaceOrderQueue,
      outboxQueue,
      approvalRequests,
      auditLogs,
    ] = await Promise.all([
      safeRead<Order>('orders'),
      safeRead<DropshipStateData['products'][number]>('products'),
      safeRead<DropshipStateData['suppliers'][number]>('suppliers'),
      safeRead<DropshipStateData['customers'][number]>('customers'),
      safeRead<DropshipStateData['purchaseOrders'][number]>('purchaseOrders'),
      safeRead<DropshipStateData['shipments'][number]>('shipments'),
      safeRead<DropshipStateData['transactions'][number]>('transactions'),
      safeRead<Record<string, unknown>>('buckets'),
      safeRead<NonNullable<DropshipStateData['productResearches']>[number]>('productResearches'),
      safeRead<NonNullable<DropshipStateData['supplierCandidates']>[number]>('supplierCandidates'),
      safeRead<NonNullable<DropshipStateData['marketplaceSettlements']>[number]>('marketplaceSettlements'),
      safeRead<NonNullable<DropshipStateData['marketplaceSkuMappings']>[number]>('marketplaceSkuMappings'),
      safeRead<NonNullable<DropshipStateData['marketplaceOrderQueue']>[number]>('marketplaceOrderQueue'),
      safeRead<NonNullable<DropshipStateData['outboxQueue']>[number]>('outboxQueue'),
      safeRead<NonNullable<DropshipStateData['approvalRequests']>[number]>('approvalRequests'),
      safeRead<NonNullable<DropshipStateData['auditLogs']>[number]>('auditLogs'),
    ]);

    const merged: Partial<DropshipStateData> = {
      activeBusinessId: wsMeta.activeBusinessId,
    };

    for (const bucket of buckets) {
      Object.assign(merged, bucket);
    }

    if (orders.length > 0) merged.orders = orders;
    if (products.length > 0) merged.products = products;
    if (suppliers.length > 0) merged.suppliers = suppliers;
    if (customers.length > 0) merged.customers = customers;
    if (purchaseOrders.length > 0) merged.purchaseOrders = purchaseOrders;
    if (shipments.length > 0) merged.shipments = shipments;
    if (transactions.length > 0) merged.transactions = transactions;

    // Dedicated V2 subcollections supersede legacy bucket arrays when present
    if (productResearches.length > 0) merged.productResearches = productResearches;
    if (supplierCandidates.length > 0) merged.supplierCandidates = supplierCandidates;
    if (marketplaceSettlements.length > 0) merged.marketplaceSettlements = marketplaceSettlements;
    if (marketplaceSkuMappings.length > 0) merged.marketplaceSkuMappings = marketplaceSkuMappings;
    if (marketplaceOrderQueue.length > 0) merged.marketplaceOrderQueue = marketplaceOrderQueue;
    if (outboxQueue.length > 0) merged.outboxQueue = outboxQueue;
    if (approvalRequests.length > 0) merged.approvalRequests = approvalRequests;
    if (auditLogs.length > 0) {
      merged.auditLogs = [...auditLogs].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    }

    const hasAnyCloudData =
      orders.length > 0 ||
      products.length > 0 ||
      buckets.length > 0 ||
      productResearches.length > 0 ||
      auditLogs.length > 0;
    return hasAnyCloudData ? merged : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}`);
  }
}

export async function syncWorkspaceStateToFirestore(params: {
  session: CloudWorkspaceSession;
  user: User;
  state: DropshipStateData;
}): Promise<number> {
  const { session, state } = params;
  const { workspaceId, ownerId, memberRole } = session;
  const perms = getRolePermissions(memberRole);

  try {
    let batch: WriteBatch = writeBatch(db);
    let opCount = 0;
    let totalCommittedOps = 0;

    const flushBatchIfNeeded = async (force = false) => {
      if (opCount === 0) return;
      if (force || opCount >= 380) {
        await batch.commit();
        totalCommittedOps += opCount;
        batch = writeBatch(db);
        opCount = 0;
      }
    };

    const stageEntityDoc = async (
      subcol: string,
      rawId: string,
      businessId: string,
      entityType: string,
      payload: unknown,
      options: { appendOnly?: boolean } = {}
    ) => {
      const docId = sanitizeDocId(rawId);
      const docPath = `workspaces/${workspaceId}/${subcol}/${docId}`;
      const payloadJson = JSON.stringify(payload);
      if (payloadJson.length > 440000) return;

      const payloadHash = hashPayload(payloadJson);
      if (syncedHashByPath.get(docPath) === payloadHash) {
        return; // Dirty-tracking: skip unchanged entities
      }

      const ref = doc(db, 'workspaces', workspaceId, subcol, docId);
      let exists = knownDocPaths.has(docPath);
      if (!exists) {
        const snap = await getDoc(ref);
        exists = snap.exists();
        if (exists) knownDocPaths.add(docPath);
      }

      if (exists && options.appendOnly) {
        syncedHashByPath.set(docPath, payloadHash);
        return;
      }

      await flushBatchIfNeeded(false);

      if (exists) {
        batch.update(ref, {
          businessId,
          payloadJson,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          id: docId,
          workspaceId,
          ownerId,
          businessId,
          entityType,
          payloadJson,
          updatedAt: serverTimestamp(),
        });
        knownDocPaths.add(docPath);
      }
      syncedHashByPath.set(docPath, payloadHash);
      opCount++;
    };

    const stageOrderDoc = async (order: Order) => {
      const docId = sanitizeDocId(order.id);
      const docPath = `workspaces/${workspaceId}/orders/${docId}`;
      const payloadJson = JSON.stringify(order);
      if (payloadJson.length > 195000) return;

      const payloadHash = hashPayload(payloadJson);
      if (syncedHashByPath.get(docPath) === payloadHash) {
        return;
      }

      const ref = doc(db, 'workspaces', workspaceId, 'orders', docId);
      let exists = knownDocPaths.has(docPath);
      if (!exists) {
        const snap = await getDoc(ref);
        exists = snap.exists();
        if (exists) knownDocPaths.add(docPath);
      }

      await flushBatchIfNeeded(false);

      if (exists) {
        batch.update(ref, {
          businessId: order.businessId,
          orderNumber: order.orderNumber,
          fulfillmentStatus: order.fulfillmentStatus,
          totalOrderValue: order.totalOrderValue,
          payloadJson,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(ref, {
          id: docId,
          workspaceId,
          ownerId,
          businessId: order.businessId,
          orderNumber: order.orderNumber,
          fulfillmentStatus: order.fulfillmentStatus,
          totalOrderValue: order.totalOrderValue,
          payloadJson,
          updatedAt: serverTimestamp(),
        });
        knownDocPaths.add(docPath);
      }
      syncedHashByPath.set(docPath, payloadHash);
      opCount++;
    };

    if (perms.canManageFulfillment || perms.canConfirmPaymentClaim) {
      for (const order of state.orders) {
        await stageOrderDoc(order);
      }
      for (const po of state.purchaseOrders) {
        await stageEntityDoc('purchaseOrders', po.id, po.businessId, 'purchaseOrder', po);
      }
      for (const ship of state.shipments) {
        await stageEntityDoc('shipments', ship.id, ship.businessId, 'shipment', ship);
      }
      for (const cust of state.customers) {
        await stageEntityDoc('customers', cust.id, cust.businessId, 'customer', cust);
      }
      for (const qItem of state.marketplaceOrderQueue || []) {
        await stageEntityDoc(
          'marketplaceOrderQueue',
          qItem.id,
          qItem.businessId,
          'marketplaceOrderQueue',
          qItem
        );
      }
    }

    if (perms.canEditProductsAndPricing) {
      for (const prod of state.products) {
        await stageEntityDoc('products', prod.id, prod.businessId, 'product', prod);
      }
      for (const sup of state.suppliers) {
        await stageEntityDoc('suppliers', sup.id, sup.businessId, 'supplier', sup);
      }
      for (const research of state.productResearches || []) {
        await stageEntityDoc(
          'productResearches',
          research.id,
          research.businessId,
          'productResearch',
          research
        );
      }
      for (const cand of state.supplierCandidates || []) {
        await stageEntityDoc(
          'supplierCandidates',
          cand.id,
          cand.businessId,
          'supplierCandidate',
          cand
        );
      }
      for (const skuMap of state.marketplaceSkuMappings || []) {
        await stageEntityDoc(
          'marketplaceSkuMappings',
          skuMap.id,
          skuMap.businessId,
          'marketplaceSkuMapping',
          skuMap
        );
      }
    }

    if (perms.canManageFinanceTransactions) {
      for (const tx of state.transactions) {
        await stageEntityDoc('transactions', tx.id, tx.businessId, 'transaction', tx);
      }
      for (const stl of state.marketplaceSettlements || []) {
        await stageEntityDoc(
          'marketplaceSettlements',
          stl.id,
          stl.businessId,
          'marketplaceSettlement',
          stl
        );
      }
    }

    for (const outbox of state.outboxQueue || []) {
      await stageEntityDoc('outboxQueue', outbox.id, outbox.businessId, 'outbox', outbox);
    }

    for (const reqItem of state.approvalRequests || []) {
      await stageEntityDoc(
        'approvalRequests',
        reqItem.id,
        reqItem.businessId,
        'approval',
        reqItem
      );
    }

    for (const audit of state.auditLogs || []) {
      await stageEntityDoc('auditLogs', audit.id, audit.businessId, 'auditLog', audit, {
        appendOnly: true,
      });
    }

    await stageEntityDoc('buckets', 'core', state.activeBusinessId, 'bucket', {
      businesses: state.businesses,
      priceHistory: state.priceHistory,
      channels: state.channels,
      campaigns: state.campaigns,
      contents: state.contents,
      teamMembers: state.teamMembers,
      tasks: state.tasks,
      player: state.player,
      world: state.world,
      paymentAutomation: state.paymentAutomation,
      communicationConfig: state.communicationConfig,
      aiAgentConfig: state.aiAgentConfig,
    });

    await stageEntityDoc('buckets', 'conversations', state.activeBusinessId, 'bucket', {
      conversations: state.conversations,
      notifications: state.notifications.slice(0, 100),
      events: state.events.slice(0, 100),
      aiMessages: state.aiMessages.slice(-40),
    });

    await stageEntityDoc('buckets', 'marketplace_logs', state.activeBusinessId, 'bucket', {
      marketplaceSyncLogs: (state.marketplaceSyncLogs || []).slice(0, 100),
      marketingApiLogs: (state.marketingApiLogs || []).slice(0, 100),
    });

    let nextRevision = session.syncRevision || 1;
    if (opCount > 0 || totalCommittedOps > 0) {
      nextRevision += 1;
      if (ownerId === params.user.uid) {
        await flushBatchIfNeeded(false);
        batch.update(doc(db, 'workspaces', workspaceId), {
          activeBusinessId: state.activeBusinessId,
          syncRevision: nextRevision,
          updatedAt: serverTimestamp(),
        });
        opCount++;
      }
      await flushBatchIfNeeded(true);
    }

    return nextRevision;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceId}`);
  }
}

export function subscribeWorkspaceRevision(
  workspaceId: string,
  onRevisionChange: (revision: number) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'workspaces', workspaceId),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as { syncRevision?: number };
      if (typeof data.syncRevision === 'number') {
        onRevisionChange(data.syncRevision);
      }
    },
    (error) => {
      console.warn('Firestore workspace listener notice:', error.message);
    }
  );
}
