import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeedData } from '../data/seedData';
import {
  buildOrderTracePath,
  classifyConversationFlowNode,
  classifyOrderFlowNode,
  computeFlowchartLiveCounts,
  DROPSHIP_FLOW_EDGES,
  DROPSHIP_FLOW_NODES,
} from './dropshipFlowchart';

const seedData = createSeedData();

test('all flowchart edges reference valid node IDs and every node maps to a workflowStageRef', () => {
  const ids = new Set(DROPSHIP_FLOW_NODES.map((n) => n.id));
  for (const edge of DROPSHIP_FLOW_EDGES) {
    assert.ok(ids.has(edge.from), `Missing edge source: ${edge.from}`);
    assert.ok(ids.has(edge.to), `Missing edge target: ${edge.to}`);
  }
  for (const node of DROPSHIP_FLOW_NODES) {
    assert.ok(node.workflowStageRef.trim().length > 0, `Missing workflowStageRef on ${node.id}`);
  }
});

test('classifyOrderFlowNode routes VERIFICATION through 4-pt pre-pay audit before payment/COD, and keeps WAITING FOR SUPPLIER on issue_po_supplier', () => {
  const sampleCompleted = seedData.orders.find((o) => o.fulfillmentStatus === 'COMPLETED');
  assert.ok(sampleCompleted);
  assert.equal(classifyOrderFlowNode(sampleCompleted, seedData.purchaseOrders), 'closing_completed');

  const sampleReturned = seedData.orders.find((o) => o.fulfillmentStatus === 'RETURNED');
  if (sampleReturned) {
    assert.equal(
      classifyOrderFlowNode(sampleReturned, seedData.purchaseOrders),
      'rts_dispute_handling'
    );
  }

  const baseOrder = { ...sampleCompleted, fulfillmentStatus: 'VERIFICATION' as const, paymentStatus: 'UNPAID' as const, paymentMethod: 'COD' as const };
  const unAuditedOrder = {
    ...baseOrder,
    verificationChecklist: {
      supplier_stock: false,
      address_courier: false,
      duplicate_customer: false,
      margin: false,
      payment: false,
    },
    verificationEvidence: {},
  };
  assert.equal(classifyOrderFlowNode(unAuditedOrder, []), 'order_audit_5pt');

  const auditedPrePayCodOrder = {
    ...baseOrder,
    codVerifiedAt: undefined,
    operationalLogs: [],
    verificationChecklist: {
      supplier_stock: true,
      address_courier: true,
      duplicate_customer: true,
      margin: true,
      payment: false,
    },
    verificationEvidence: {},
  };
  assert.equal(classifyOrderFlowNode(auditedPrePayCodOrder, []), 'send_invoice');

  const auditedInvoicedCodOrder = {
    ...auditedPrePayCodOrder,
    operationalLogs: [
      {
        id: 'op-inv-cod',
        stage: 'VERIFICATION' as const,
        actionCode: 'WA_KIRIM_INVOICE',
        label: 'Kirim Invoice COD (WA)',
        actor: 'Admin',
        timestamp: '2026-12-12T09:10:00.000Z',
        detail: 'Invoice COD terkirim',
        targetParty: 'CUSTOMER' as const,
      },
    ],
  };
  assert.equal(classifyOrderFlowNode(auditedInvoicedCodOrder, []), 'pay_cod_scoring');

  const waitingSupplierOrder = {
    ...sampleCompleted,
    fulfillmentStatus: 'WAITING FOR SUPPLIER' as const,
  };
  assert.equal(
    classifyOrderFlowNode(waitingSupplierOrder, seedData.purchaseOrders),
    'issue_po_supplier'
  );
});

test('buildOrderTracePath starts at wa_inbound when linked conversation exists, includes send_invoice, and ends at closing_completed', () => {
  const sampleCompleted = seedData.orders.find((o) => o.fulfillmentStatus === 'COMPLETED');
  assert.ok(sampleCompleted);
  const path = buildOrderTracePath(sampleCompleted, seedData.purchaseOrders, true);
  assert.equal(path[0], 'wa_inbound');
  assert.ok(path.includes('send_invoice'));
  assert.equal(path[path.length - 1], 'closing_completed');
});

test('computeFlowchartLiveCounts aggregates seed orders and conversations without dropping items', () => {
  const bizOrders = seedData.orders.filter((o) => o.businessId === seedData.activeBusinessId);
  const bizConvs = seedData.conversations.filter(
    (c) => c.businessId === seedData.activeBusinessId
  );
  const bizPos = seedData.purchaseOrders.filter(
    (po) => po.businessId === seedData.activeBusinessId
  );

  const counts = computeFlowchartLiveCounts({
    orders: bizOrders,
    conversations: bizConvs,
    purchaseOrders: bizPos,
  });

  const totalMappedOrders = Object.values(counts.nodeOrderMap).reduce(
    (sum, list) => sum + list.length,
    0
  );
  assert.equal(totalMappedOrders, bizOrders.length);
  assert.ok(counts.closingCount >= 1);

  const firstOpenConv = bizConvs.find((c) => c.followUpStatus !== 'RESOLVED' && !c.relatedOrderId);
  if (firstOpenConv) {
    assert.ok(classifyConversationFlowNode(firstOpenConv) !== null);
  }
});
