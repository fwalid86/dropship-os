import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeedData } from '../data/seedData';
import { mergeRemoteWorkspaceState } from './firestoreMerge';

test('mergeRemoteWorkspaceState preserves newer local entity edits while absorbing newer remote edits', () => {
  const seed = createSeedData();
  const baseOrder1 = seed.orders[0];
  const baseOrder2 = seed.orders[1];

  const localState = {
    ...seed,
    orders: [
      {
        ...baseOrder1,
        fulfillmentStatus: 'SHIPPED' as const,
        trackingNumber: 'LOCAL-RESI-001',
        updatedAt: '2026-12-12T10:05:00.000Z',
      },
      {
        ...baseOrder2,
        updatedAt: '2026-12-12T09:00:00.000Z',
      },
    ],
    auditLogs: [
      {
        id: 'audit-local-1',
        businessId: seed.activeBusinessId,
        timestamp: '2026-12-12T10:05:00.000Z',
        actorName: 'Admin Lokal',
        actorRole: 'Owner' as const,
        actionType: 'ORDER_SHIPPED',
        entityType: 'ORDER' as const,
        entityId: baseOrder1.id,
        entityLabel: baseOrder1.orderNumber,
        summary: 'Input resi lokal',
      },
    ],
  };

  const remotePayload = {
    orders: [
      {
        ...baseOrder1,
        fulfillmentStatus: 'SUPPLIER PROCESSING' as const,
        trackingNumber: '',
        updatedAt: '2026-12-12T09:30:00.000Z',
      },
      {
        ...baseOrder2,
        fulfillmentStatus: 'COMPLETED' as const,
        updatedAt: '2026-12-12T10:10:00.000Z',
      },
    ],
    auditLogs: [
      {
        id: 'audit-remote-1',
        businessId: seed.activeBusinessId,
        timestamp: '2026-12-12T10:10:00.000Z',
        actorName: 'Finance Officer',
        actorRole: 'Finance Officer' as const,
        actionType: 'ORDER_COMPLETED',
        entityType: 'ORDER' as const,
        entityId: baseOrder2.id,
        entityLabel: baseOrder2.orderNumber,
        summary: 'Order 2 selesai di device lain',
      },
    ],
  };

  const merged = mergeRemoteWorkspaceState(localState, remotePayload);
  const o1 = merged.orders?.find((o) => o.id === baseOrder1.id);
  const o2 = merged.orders?.find((o) => o.id === baseOrder2.id);

  assert.equal(o1?.fulfillmentStatus, 'SHIPPED');
  assert.equal(o1?.trackingNumber, 'LOCAL-RESI-001');
  assert.equal(o2?.fulfillmentStatus, 'COMPLETED');
  assert.equal(merged.auditLogs?.length, 2);
});
