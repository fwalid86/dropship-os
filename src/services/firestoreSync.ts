import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { DropshipStateData, Order, TeamRole } from '../types/domain';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getRolePermissions } from '../utils/rbac';

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || 'doc_default';
}

export interface CloudWorkspaceSession {
  workspaceId: string;
  ownerId: string;
  memberRole: TeamRole;
  syncRevision: number;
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
      // Ensure owner member doc also exists for team RBAC visibility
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

export async function loadWorkspaceStateFromFirestore(
  workspaceId: string
): Promise<Partial<DropshipStateData> | null> {
  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
    if (!wsSnap.exists()) return null;
    const wsMeta = wsSnap.data() as { activeBusinessId?: string };

    const readCollectionPayloads = async <T>(subcol: string, maxRows = 250): Promise<T[]> => {
      const q = query(
        collection(db, 'workspaces', workspaceId, subcol),
        where('workspaceId', '==', workspaceId),
        limit(maxRows)
      );
      const snap = await getDocs(q);
      const items: T[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as { payloadJson?: string };
        if (d.payloadJson) {
          try {
            items.push(JSON.parse(d.payloadJson) as T);
          } catch {
            // ignore corrupted entry
          }
        }
      });
      return items;
    };

    const [orders, products, suppliers, customers, purchaseOrders, shipments, transactions, buckets] =
      await Promise.all([
        readCollectionPayloads<Order>('orders', 300),
        readCollectionPayloads<DropshipStateData['products'][number]>('products', 200),
        readCollectionPayloads<DropshipStateData['suppliers'][number]>('suppliers', 100),
        readCollectionPayloads<DropshipStateData['customers'][number]>('customers', 300),
        readCollectionPayloads<DropshipStateData['purchaseOrders'][number]>('purchaseOrders', 200),
        readCollectionPayloads<DropshipStateData['shipments'][number]>('shipments', 200),
        readCollectionPayloads<DropshipStateData['transactions'][number]>('transactions', 300).catch(
          () => [] as DropshipStateData['transactions']
        ),
        readCollectionPayloads<Record<string, unknown>>('buckets', 20),
      ]);

    const merged: Partial<DropshipStateData> = {
      activeBusinessId: wsMeta.activeBusinessId,
    };

    if (orders.length > 0) merged.orders = orders;
    if (products.length > 0) merged.products = products;
    if (suppliers.length > 0) merged.suppliers = suppliers;
    if (customers.length > 0) merged.customers = customers;
    if (purchaseOrders.length > 0) merged.purchaseOrders = purchaseOrders;
    if (shipments.length > 0) merged.shipments = shipments;
    if (transactions.length > 0) merged.transactions = transactions;

    for (const bucket of buckets) {
      Object.assign(merged, bucket);
    }

    const hasAnyCloudData =
      orders.length > 0 || products.length > 0 || buckets.length > 0;
    return hasAnyCloudData ? merged : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}`);
  }
}

const knownDocPaths = new Set<string>();

export async function syncWorkspaceStateToFirestore(params: {
  session: CloudWorkspaceSession;
  user: User;
  state: DropshipStateData;
}): Promise<number> {
  const { session, state } = params;
  const { workspaceId, ownerId, memberRole } = session;
  const perms = getRolePermissions(memberRole);

  try {
    const batch = writeBatch(db);
    let opCount = 0;

    const stageEntityDoc = async (
      subcol: string,
      rawId: string,
      businessId: string,
      entityType: string,
      payload: unknown
    ) => {
      if (opCount >= 420) return;
      const docId = sanitizeDocId(rawId);
      const path = `workspaces/${workspaceId}/${subcol}/${docId}`;
      const payloadJson = JSON.stringify(payload);
      if (payloadJson.length > 440000) return;

      const ref = doc(db, 'workspaces', workspaceId, subcol, docId);
      let exists = knownDocPaths.has(path);
      if (!exists) {
        const snap = await getDoc(ref);
        exists = snap.exists();
        if (exists) knownDocPaths.add(path);
      }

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
        knownDocPaths.add(path);
      }
      opCount++;
    };

    const stageOrderDoc = async (order: Order) => {
      if (opCount >= 420) return;
      const docId = sanitizeDocId(order.id);
      const path = `workspaces/${workspaceId}/orders/${docId}`;
      const payloadJson = JSON.stringify(order);
      if (payloadJson.length > 195000) return;

      const ref = doc(db, 'workspaces', workspaceId, 'orders', docId);
      let exists = knownDocPaths.has(path);
      if (!exists) {
        const snap = await getDoc(ref);
        exists = snap.exists();
        if (exists) knownDocPaths.add(path);
      }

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
        knownDocPaths.add(path);
      }
      opCount++;
    };

    if (perms.canManageFulfillment || perms.canConfirmPaymentClaim) {
      for (const order of state.orders.slice(0, 120)) {
        await stageOrderDoc(order);
      }
      for (const po of state.purchaseOrders.slice(0, 80)) {
        await stageEntityDoc('purchaseOrders', po.id, po.businessId, 'purchaseOrder', po);
      }
      for (const ship of state.shipments.slice(0, 80)) {
        await stageEntityDoc('shipments', ship.id, ship.businessId, 'shipment', ship);
      }
      for (const cust of state.customers.slice(0, 80)) {
        await stageEntityDoc('customers', cust.id, cust.businessId, 'customer', cust);
      }
    }

    if (perms.canEditProductsAndPricing) {
      for (const prod of state.products.slice(0, 60)) {
        await stageEntityDoc('products', prod.id, prod.businessId, 'product', prod);
      }
      for (const sup of state.suppliers.slice(0, 40)) {
        await stageEntityDoc('suppliers', sup.id, sup.businessId, 'supplier', sup);
      }
    }

    if (perms.canManageFinanceTransactions) {
      for (const tx of state.transactions.slice(0, 120)) {
        await stageEntityDoc('transactions', tx.id, tx.businessId, 'transaction', tx);
      }
    }

    await stageEntityDoc('buckets', 'core', state.activeBusinessId, 'bucket', {
      businesses: state.businesses,
      priceHistory: state.priceHistory.slice(0, 150),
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
      conversations: state.conversations.slice(0, 60),
      notifications: state.notifications.slice(0, 60),
      events: state.events.slice(0, 60),
      aiMessages: state.aiMessages.slice(-25),
    });

    await stageEntityDoc('buckets', 'marketplace', state.activeBusinessId, 'bucket', {
      marketplaceSkuMappings: (state.marketplaceSkuMappings || []).slice(0, 200),
      marketplaceOrderQueue: (state.marketplaceOrderQueue || []).slice(0, 80),
      marketplaceSettlements: (state.marketplaceSettlements || []).slice(0, 120),
      marketplaceSyncLogs: (state.marketplaceSyncLogs || []).slice(0, 80),
      marketingApiLogs: (state.marketingApiLogs || []).slice(0, 80),
    });

    await stageEntityDoc('buckets', 'research', state.activeBusinessId, 'bucket', {
      productResearches: (state.productResearches || []).slice(0, 120),
      supplierCandidates: (state.supplierCandidates || []).slice(0, 120),
    });

    const nextRevision = (session.syncRevision || 1) + 1;
    if (ownerId === params.user.uid) {
      batch.update(doc(db, 'workspaces', workspaceId), {
        activeBusinessId: state.activeBusinessId,
        syncRevision: nextRevision,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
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
