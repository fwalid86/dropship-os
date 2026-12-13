import { createSeedData } from '../../data/seedData';
import { repository } from '../../services/repository';
import {
  AuditEntityType,
  AuditLogEntry,
  BuildingId,
  DomainEvent,
  DomainEventType,
  DropshipStateData,
  Order,
  OrderOperationalActionRecord,
  OrderStatus,
  OrderVerificationEvidence,
  VerificationExecutionMethod,
} from '../../types/domain';
import { DEFAULT_AI_CHAT_AGENT_CONFIG } from '../../utils/aiChatAgent';
import { calculateLevelFromXp, canAwardXpForEvent } from '../../utils/businessLogic';
import { DEFAULT_COMMUNICATION_CONFIG } from '../../utils/communicationTemplates';
import {
  DEFAULT_PAYMENT_AUTOMATION_CONFIG,
  OrderAutomationDecision,
} from '../../utils/paymentValidationAutomation';
import { normalizeLegacyOrderV2 } from '../../utils/settlementLifecycle';
import { deriveChecklistFromEvidenceMap } from '../../utils/verificationChecklist';
import { AppStore, AppUiState } from './types';

export function upgradeHydratedOrder(order: Order): Order {
  const normalizedFulfillmentStatus: OrderStatus =
    order.fulfillmentStatus === 'NEW' ? 'VERIFICATION' : order.fulfillmentStatus;
  const normalizedHistory = order.statusHistory.map((h) => ({
    ...h,
    fromStatus: h.fromStatus === 'NEW' ? ('VERIFICATION' as OrderStatus) : h.fromStatus,
    toStatus: h.toStatus === 'NEW' ? ('VERIFICATION' as OrderStatus) : h.toStatus,
  }));

  const isBeyondVerification =
    normalizedFulfillmentStatus === 'VERIFIED' ||
    normalizedFulfillmentStatus === 'WAITING FOR SUPPLIER' ||
    normalizedFulfillmentStatus === 'SUPPLIER PROCESSING' ||
    normalizedFulfillmentStatus === 'READY TO SHIP' ||
    normalizedFulfillmentStatus === 'SHIPPED' ||
    normalizedFulfillmentStatus === 'DELIVERED' ||
    normalizedFulfillmentStatus === 'COMPLETED';

  let evidence: OrderVerificationEvidence | undefined = order.verificationEvidence;

  // If upgrading older persisted storage for already-progressed orders, backfill verifiable proof
  if (!evidence && isBeyondVerification) {
    const ts = order.orderDate;
    evidence = {
      payment: {
        key: 'payment',
        verified: true,
        method: order.paymentMethod === 'COD' ? 'COD_RISK_ENGINE' : 'AUTO_GATEWAY',
        executedBy: 'Migrasi Data Terverifikasi',
        executedAt: ts,
        evidenceRef: order.paymentReference || `MIG-${order.orderNumber.slice(-4)}`,
        summary: 'Pesanan sudah melewati tahap verifikasi sebelumnya',
      },
      duplicate_customer: {
        key: 'duplicate_customer',
        verified: true,
        method: 'DUPLICATE_CUSTOMER_AUDIT',
        executedBy: 'Migrasi Data Terverifikasi',
        executedAt: ts,
        evidenceRef: `MIG-DUP-${order.orderNumber.slice(-4)}`,
        summary: 'Lolos pemeriksaan pelanggan & duplikasi',
      },
      address_courier: {
        key: 'address_courier',
        verified: true,
        method: 'ADDRESS_COURIER_AUDIT',
        executedBy: 'Migrasi Data Terverifikasi',
        executedAt: ts,
        evidenceRef: `MIG-ADDR-${order.orderNumber.slice(-4)}`,
        summary: 'Alamat & kurir tervalidasi',
      },
      supplier_stock: {
        key: 'supplier_stock',
        verified: true,
        method: 'CATALOG_STOCK_AUDIT',
        executedBy: 'Migrasi Data Terverifikasi',
        executedAt: ts,
        evidenceRef: `MIG-STK-${order.orderNumber.slice(-4)}`,
        summary: 'Stok supplier tervalidasi',
      },
      margin: {
        key: 'margin',
        verified: true,
        method: 'MARGIN_AUDIT',
        executedBy: 'Migrasi Data Terverifikasi',
        executedAt: ts,
        evidenceRef: `MIG-MRG-${order.orderNumber.slice(-4)}`,
        summary: 'Margin bersih aman',
      },
    };
  }

  return normalizeLegacyOrderV2({
    ...order,
    fulfillmentStatus: normalizedFulfillmentStatus,
    statusHistory: normalizedHistory,
    verificationEvidence: evidence,
    verificationChecklist: deriveChecklistFromEvidenceMap(evidence),
    operationalLogs: order.operationalLogs || [],
  });
}

export function getInitialData(): DropshipStateData {
  const saved = repository.load();
  if (saved && Array.isArray(saved.orders) && saved.orders.length > 0) {
    const seedFallback =
      saved.productResearches === undefined || saved.supplierCandidates === undefined
        ? createSeedData()
        : null;
    return {
      ...saved,
      orders: saved.orders.map(upgradeHydratedOrder),
      paymentAutomation: {
        ...DEFAULT_PAYMENT_AUTOMATION_CONFIG,
        ...(saved.paymentAutomation || {}),
      },
      automationLogs: saved.automationLogs || [],
      communicationConfig: {
        ...DEFAULT_COMMUNICATION_CONFIG,
        ...(saved.communicationConfig || {}),
        whatsappBusinessTemplates:
          saved.communicationConfig?.whatsappBusinessTemplates?.length
            ? saved.communicationConfig.whatsappBusinessTemplates
            : DEFAULT_COMMUNICATION_CONFIG.whatsappBusinessTemplates,
        enabledChannels:
          saved.communicationConfig?.enabledChannels?.length
            ? saved.communicationConfig.enabledChannels
            : DEFAULT_COMMUNICATION_CONFIG.enabledChannels,
      },
      communicationLogs: saved.communicationLogs || [],
      aiAgentConfig: {
        ...DEFAULT_AI_CHAT_AGENT_CONFIG,
        ...(saved.aiAgentConfig || {}),
        disabledConversationIds: saved.aiAgentConfig?.disabledConversationIds || [],
      },
      aiAgentLogs: saved.aiAgentLogs || [],
      marketplaceSkuMappings: saved.marketplaceSkuMappings || [],
      marketplaceOrderQueue: saved.marketplaceOrderQueue || [],
      marketplaceSettlements: saved.marketplaceSettlements || [],
      marketplaceSyncLogs: saved.marketplaceSyncLogs || [],
      productResearches:
        saved.productResearches ?? seedFallback?.productResearches ?? [],
      supplierCandidates:
        saved.supplierCandidates ?? seedFallback?.supplierCandidates ?? [],
      extensionScrapes: saved.extensionScrapes ?? [],
      auditLogs: saved.auditLogs ?? [],
      approvalRequests: saved.approvalRequests ?? [],
      outboxQueue: saved.outboxQueue ?? [],
    };
  }
  const seeded: DropshipStateData = {
    ...createSeedData(),
    paymentAutomation: DEFAULT_PAYMENT_AUTOMATION_CONFIG,
    automationLogs: [],
    aiAgentConfig: DEFAULT_AI_CHAT_AGENT_CONFIG,
    aiAgentLogs: [],
    marketplaceSkuMappings: [],
    marketplaceOrderQueue: [],
    marketplaceSettlements: [],
    marketplaceSyncLogs: [],
    extensionScrapes: [],
    auditLogs: [],
    approvalRequests: [],
    outboxQueue: [],
  };
  repository.save(seeded);
  return seeded;
}

export function createInitialUiState(initialData: DropshipStateData): AppUiState {
  return {
    activePage: 'overview',
    flowchartMode: 'growth',
    selectedSupplierId: null,
    selectedOrderId: null,
    selectedProgressOrderId: null,
    selectedLabelOrderId: null,
    selectedCustomerId: null,
    selectedPoId: null,
    selectedHubSupplierId: 'ALL',
    selectedConversationId: initialData.conversations[0]?.id || null,
    activeRole: 'Owner',
    activeOperatorName: initialData.player.ownerName || 'Owner Toko',
    firebaseUserInfo: null,
    firebaseWorkspaceId: null,
    firebaseSyncStatus: 'OFFLINE',
    firebaseLastSyncedAt: null,
    serverAiAvailable: false,
    theme: 'dark',
    uxMode: (() => {
      if (typeof window === 'undefined') return 'simple';
      try {
        const saved = window.localStorage.getItem('dropship_os_ux_mode_v1');
        return saved === 'advanced' ? 'advanced' : 'simple';
      } catch {
        return 'simple';
      }
    })(),
    sidebarCollapsed: false,
    commandPaletteOpen: false,
    quickCreateOrderOpen: false,
    createBusinessOpen: false,
    toasts: [],
    active3DPulse: null,
    openWaSessionState: null,
    marketplaceConnections: [],
    marketingConnections: [],
  };
}

export function applyAutomationDecisionToOrder(
  order: Order,
  decision: OrderAutomationDecision,
  actorName: string,
  nowIso: string
): Order {
  const nextEvidence: OrderVerificationEvidence = { ...(order.verificationEvidence || {}) };
  for (const key of decision.markChecks) {
    const method: VerificationExecutionMethod =
      key === 'payment'
        ? decision.actionKind === 'AUTO_COD_LOW_APPROVE'
          ? 'COD_RISK_ENGINE'
          : 'AUTO_GATEWAY'
        : key === 'duplicate_customer'
          ? 'DUPLICATE_CUSTOMER_AUDIT'
          : key === 'address_courier'
            ? 'ADDRESS_COURIER_AUDIT'
            : key === 'supplier_stock'
              ? 'CATALOG_STOCK_AUDIT'
              : 'MARGIN_AUDIT';

    nextEvidence[key] = {
      key,
      verified: true,
      method,
      executedBy: `${actorName} (Auto-Pilot)`,
      executedAt: nowIso,
      evidenceRef: decision.paymentReference || `AUTO-${order.orderNumber.slice(-4)}`,
      summary: decision.historyNote,
    };
  }

  const nextChecklist = deriveChecklistFromEvidenceMap(nextEvidence);

  const nextHistory = [...order.statusHistory];
  let currentStatus = order.fulfillmentStatus;

  if (decision.intermediateStatus && currentStatus !== decision.intermediateStatus) {
    nextHistory.push({
      id: `osh-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      fromStatus: currentStatus,
      toStatus: decision.intermediateStatus,
      changedBy: `${actorName} (Auto-Pilot)`,
      note: 'Masuk antrean verifikasi otomatis',
      timestamp: nowIso,
    });
    currentStatus = decision.intermediateStatus;
  }

  if (currentStatus !== decision.nextStatus) {
    nextHistory.push({
      id: `osh-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      fromStatus: currentStatus,
      toStatus: decision.nextStatus,
      changedBy: `${actorName} (Auto-Pilot)`,
      note: decision.historyNote,
      timestamp: nowIso,
    });
  } else {
    nextHistory.push({
      id: `osh-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      fromStatus: currentStatus,
      toStatus: currentStatus,
      changedBy: `${actorName} (Auto-Pilot)`,
      note: decision.historyNote,
      timestamp: nowIso,
    });
  }

  const nextInternalNotes =
    decision.actionKind === 'AUTO_COD_HIGH_HOLD' &&
    !order.internalNotes.includes('[AUTO-GUARD COD TINGGI]')
      ? `${order.internalNotes ? `${order.internalNotes}\n` : ''}${decision.historyNote}`
      : order.internalNotes;

  const opRecord: OrderOperationalActionRecord = {
    id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    stage: decision.nextStatus,
    actionCode: decision.actionKind,
    label: `Auto-Pilot Validasi (${decision.actionKind})`,
    actor: `${actorName} (Auto-Pilot)`,
    timestamp: nowIso,
    detail: decision.historyNote,
  };

  return {
    ...order,
    fulfillmentStatus: decision.nextStatus,
    paymentReference: decision.paymentReference ?? order.paymentReference,
    codVerifiedAt: decision.setCodVerified ? nowIso : order.codVerifiedAt,
    codVerificationNote: decision.codNote ?? order.codVerificationNote,
    verificationEvidence: nextEvidence,
    verificationChecklist: nextChecklist,
    internalNotes: nextInternalNotes,
    statusHistory: nextHistory,
    operationalLogs: [opRecord, ...(order.operationalLogs || [])].slice(0, 30),
  };
}

export function persistSlice(state: DropshipStateData): void {
  const dataOnly: DropshipStateData = {
    activeBusinessId: state.activeBusinessId,
    businesses: state.businesses,
    suppliers: state.suppliers,
    priceHistory: state.priceHistory,
    products: state.products,
    channels: state.channels,
    customers: state.customers,
    orders: state.orders,
    purchaseOrders: state.purchaseOrders,
    shipments: state.shipments,
    transactions: state.transactions,
    campaigns: state.campaigns,
    contents: state.contents,
    conversations: state.conversations,
    teamMembers: state.teamMembers,
    tasks: state.tasks,
    events: state.events,
    player: state.player,
    world: state.world,
    aiMessages: state.aiMessages,
    notifications: state.notifications,
    paymentAutomation: state.paymentAutomation ?? DEFAULT_PAYMENT_AUTOMATION_CONFIG,
    automationLogs: state.automationLogs ?? [],
    communicationConfig: state.communicationConfig ?? DEFAULT_COMMUNICATION_CONFIG,
    communicationLogs: state.communicationLogs ?? [],
    aiAgentConfig: state.aiAgentConfig ?? DEFAULT_AI_CHAT_AGENT_CONFIG,
    aiAgentLogs: state.aiAgentLogs ?? [],
    marketplaceSkuMappings: state.marketplaceSkuMappings ?? [],
    marketplaceOrderQueue: state.marketplaceOrderQueue ?? [],
    marketplaceSettlements: state.marketplaceSettlements ?? [],
    marketplaceSyncLogs: state.marketplaceSyncLogs ?? [],
    marketingApiLogs: state.marketingApiLogs ?? [],
    productResearches: state.productResearches ?? [],
    supplierCandidates: state.supplierCandidates ?? [],
    extensionScrapes: state.extensionScrapes ?? [],
    auditLogs: state.auditLogs ?? [],
    approvalRequests: state.approvalRequests ?? [],
    outboxQueue: state.outboxQueue ?? [],
  };
  repository.save(dataOnly);
}

export function appendAuditEntry(
  state: AppStore,
  input: {
    actionType: string;
    entityType: AuditEntityType;
    entityId: string;
    entityLabel: string;
    summary: string;
    beforeValue?: string;
    afterValue?: string;
    timestamp?: string;
  }
): AuditLogEntry[] {
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    businessId: state.activeBusinessId,
    timestamp: input.timestamp || new Date().toISOString(),
    actorName: state.activeOperatorName || state.player.ownerName || 'Operator',
    actorRole: state.activeRole,
    actionType: input.actionType,
    entityType: input.entityType,
    entityId: input.entityId,
    entityLabel: input.entityLabel,
    summary: input.summary,
    beforeValue: input.beforeValue,
    afterValue: input.afterValue,
  };
  return [entry, ...(state.auditLogs || [])].slice(0, 500);
}

export function applyDomainEvent(
  state: AppStore,
  params: {
    type: DomainEventType;
    title: string;
    description: string;
    entityId: string;
    xp: number;
    eventKey: string;
    buildingId: BuildingId;
  }
): Partial<AppStore> {
  const now = new Date().toISOString();
  const canReward = canAwardXpForEvent(state.player.xpLedger, params.eventKey);
  const xpAwarded = canReward ? params.xp : 0;

  const newEvent: DomainEvent = {
    id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    businessId: state.activeBusinessId,
    type: params.type,
    title: params.title,
    description: params.description,
    entityId: params.entityId,
    timestamp: now,
    xpAwarded,
  };

  let nextXp = state.player.xp + xpAwarded;
  const nextLedger = canReward
    ? [
        {
          id: `xp-${Date.now()}`,
          eventKey: params.eventKey,
          eventType: params.type,
          amount: xpAwarded,
          description: params.title,
          timestamp: now,
        },
        ...state.player.xpLedger,
      ]
    : state.player.xpLedger;

  // Update quests & check achievements
  const nextQuests = state.player.quests.map((q) => {
    if (q.completed) return q;
    let inc = 0;
    if (q.id === 'q-daily-1' && params.type === 'ORDER_VERIFIED') inc = 1;
    if (q.id === 'q-daily-2' && params.type === 'PURCHASE_ORDER_CREATED') inc = 1;
    if (q.id === 'q-weekly-1' && params.type === 'PRODUCT_CREATED') inc = 1;
    if (q.id === 'q-weekly-2' && params.type === 'ORDER_SHIPPED') inc = 1;
    if (inc === 0) return q;
    const updatedCount = Math.min(q.targetCount, q.currentCount + inc);
    const doneNow = updatedCount >= q.targetCount;
    if (doneNow) {
      nextXp += q.xpReward;
    }
    return { ...q, currentCount: updatedCount, completed: doneNow };
  });

  const lvlInfo = calculateLevelFromXp(nextXp);

  const updatedBuildings = state.world.buildings.map((b) =>
    b.id === params.buildingId
      ? {
          ...b,
          activePulseCount: b.activePulseCount + 1,
          lastEventText: params.title,
        }
      : b
  );

  return {
    events: [newEvent, ...state.events].slice(0, 60),
    player: {
      ...state.player,
      xp: nextXp,
      level: lvlInfo.level,
      title: lvlInfo.rankTitle,
      xpLedger: nextLedger,
      quests: nextQuests,
    },
    world: {
      ...state.world,
      buildings: updatedBuildings,
    },
    active3DPulse: {
      buildingId: params.buildingId,
      label: params.title,
      timestamp: Date.now(),
    },
  };
}
