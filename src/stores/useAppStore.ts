import { create } from 'zustand';
import { createSeedData } from '../data/seedData';
import { repository } from '../services/repository';
import {
  AiAgentExecutionLog,
  AiChatAgentConfig,
  AiChatMessage,
  BuildingId,
  Business,
  Campaign,
  CommunicationChannelId,
  CommunicationDispatchLog,
  CommunicationGatewayConfig,
  CommunicationPartyType,
  ContentCalendarItem,
  Conversation,
  Customer,
  DomainEvent,
  DomainEventType,
  DropshipStateData,
  FinanceTransaction,
  NavPage,
  Order,
  OrderOperationalActionRecord,
  OrderPaymentMethod,
  OrderRajaOngkirCheck,
  OrderStatus,
  OrderVerificationEvidence,
  PaymentAutomationRuleConfig,
  PaymentAutomationRunLog,
  Product,
  PurchaseOrder,
  SalesChannel,
  Supplier,
  TeamTask,
  ToastMessage,
  VerificationCheckKey,
  VerificationExecutionMethod,
  WaIntentCategory,
  WhatsAppProviderId,
  WorldConfiguration,
} from '../types/domain';
import {
  calculateLevelFromXp,
  canAwardXpForEvent,
  isValidOrderTransition,
} from '../utils/businessLogic';
import {
  DEFAULT_COMMUNICATION_CONFIG,
  normalizeIndonesianPhone,
} from '../utils/communicationTemplates';
import {
  DEFAULT_PAYMENT_AUTOMATION_CONFIG,
  evaluateSingleOrderAutomation,
  OrderAutomationDecision,
  planBatchPaymentAutomation,
  VerificationProcessKey,
} from '../utils/paymentValidationAutomation';
import {
  deriveChecklistFromEvidenceMap,
  executeOrderVerificationProcess,
} from '../utils/verificationChecklist';
import {
  buildNewBusinessUnit,
  buildStarterChannelsForBusiness,
  BusinessUnitInput,
  validateBusinessUnitInput,
} from '../utils/businessUnit';
import { formatIDR } from '../utils/formatters';
import {
  AiChatClassificationResult,
  classifyInboundMessageDeterministic,
  DEFAULT_AI_CHAT_AGENT_CONFIG,
  isConversationAiActive,
} from '../utils/aiChatAgent';

interface AppUiState {
  activePage: NavPage;
  selectedSupplierId: string | null;
  selectedOrderId: string | null;
  selectedProgressOrderId: string | null;
  selectedCustomerId: string | null;
  selectedPoId: string | null;
  selectedHubSupplierId: string;
  selectedConversationId: string | null;
  serverAiAvailable: boolean;
  theme: 'dark' | 'light';
  sidebarCollapsed: boolean;
  commandPaletteOpen: boolean;
  quickCreateOrderOpen: boolean;
  createBusinessOpen: boolean;
  toasts: ToastMessage[];
  active3DPulse: { buildingId: BuildingId; label: string; timestamp: number } | null;
}

interface AppStore extends DropshipStateData, AppUiState {
  setActivePage: (page: NavPage) => void;
  setSelectedSupplierId: (id: string | null) => void;
  setSelectedOrderId: (id: string | null) => void;
  setSelectedProgressOrderId: (id: string | null) => void;
  setSelectedCustomerId: (id: string | null) => void;
  setSelectedPoId: (id: string | null) => void;
  setSelectedHubSupplierId: (supplierId: string) => void;
  setSelectedConversationId: (id: string | null) => void;
  setServerAiAvailable: (available: boolean) => void;
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
  toggleSidebar: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setQuickCreateOrderOpen: (open: boolean) => void;
  setCreateBusinessOpen: (open: boolean) => void;
  setActiveBusinessId: (businessId: string) => void;
  addBusiness: (input: BusinessUnitInput) => Business | null;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;

  // Supplier CRUD
  addSupplier: (input: Omit<Supplier, 'id' | 'businessId' | 'createdAt' | 'lateShipmentsCount' | 'complaintsCount'>) => void;
  updateSupplier: (id: string, patch: Partial<Supplier>) => void;
  deleteSupplier: (id: string) => void;

  // Product CRUD
  addProduct: (input: Omit<Product, 'id' | 'businessId' | 'createdAt' | 'updatedAt'>) => void;
  updateProduct: (id: string, patch: Partial<Product>) => void;
  deleteProduct: (id: string) => void;

  // Customer CRUD
  addCustomer: (input: Omit<Customer, 'id' | 'businessId' | 'createdAt'>) => void;
  updateCustomer: (id: string, patch: Partial<Customer>) => void;
  addCustomerNote: (customerId: string, content: string, type: 'NOTE' | 'COMPLAINT' | 'FOLLOW_UP') => void;

  // Order Lifecycle
  createOrder: (input: {
    customerId: string;
    channelId: string;
    productId: string;
    variantId: string;
    supplierId: string;
    quantity: number;
    discount?: number;
    shippingFeeCharged: number;
    shippingProvider: string;
    notes?: string;
    paymentStatus: Order['paymentStatus'];
    paymentMethod?: OrderPaymentMethod;
    rajaongkirCheck?: OrderRajaOngkirCheck;
  }) => Order | null;
  advanceOrderStatus: (orderId: string, nextStatus: OrderStatus, note?: string, trackingNumber?: string) => boolean;
  updateOrderNotes: (orderId: string, internalNotes: string) => void;
  updateOrderLogistics: (
    orderId: string,
    patch: {
      shippingAddress?: string;
      shippingProvider?: string;
      trackingNumber?: string;
    }
  ) => void;
  updateOrderRajaOngkirCheck: (
    orderId: string,
    check: OrderRajaOngkirCheck,
    applyToOrderShipping?: boolean
  ) => void;
  switchOrderSupplier: (orderId: string, newSupplierId: string) => boolean;
  confirmCustomerPaymentClaim: (orderId: string, approved: boolean, note?: string) => void;
  executeVerificationProcess: (
    orderId: string,
    targetKey: VerificationCheckKey | 'ALL_ELIGIBLE',
    options?: {
      explicitMethod?: VerificationExecutionMethod;
      explicitEvidenceRef?: string;
      explicitSummary?: string;
      allowWaConfirmedPayment?: boolean;
    }
  ) => { verifiedKeys: VerificationCheckKey[]; blockedReasons: string[] };
  toggleOrderVerificationCheck: (orderId: string, key: VerificationCheckKey) => void;
  setOrderVerificationChecks: (orderId: string, keys: VerificationCheckKey[]) => void;
  recordOrderOperationalAction: (
    orderId: string,
    action: Omit<OrderOperationalActionRecord, 'id' | 'timestamp'>
  ) => void;
  updateOrderPaymentValidation: (
    orderId: string,
    patch: {
      paymentStatus?: Order['paymentStatus'];
      paymentMethod?: OrderPaymentMethod;
      paymentReference?: string;
      downPaymentAmount?: number;
      codVerified?: boolean;
      note?: string;
      markPaymentCheckDone?: boolean;
      advanceToVerified?: boolean;
      shippingAddressNote?: string;
    }
  ) => void;
  updatePaymentAutomationConfig: (patch: Partial<PaymentAutomationRuleConfig>) => void;
  runPaymentAutomationBatch: (targetProcessKey?: VerificationProcessKey) => PaymentAutomationRunLog | null;

  // Fulfillment / PO
  generatePurchaseOrder: (supplierId: string, orderIds: string[], instructions?: string) => PurchaseOrder | null;
  updatePurchaseOrderStatus: (
    poId: string,
    status: PurchaseOrder['status'],
    actualCost?: number,
    trackingNumber?: string,
    courier?: string
  ) => void;
  markPurchaseOrderPaid: (poId: string) => void;

  // Finance
  recordTransaction: (input: Omit<FinanceTransaction, 'id' | 'businessId' | 'transactionCode'>) => void;

  // Channels
  updateChannel: (id: string, patch: Partial<SalesChannel>) => void;

  // Marketing
  addCampaign: (input: Omit<Campaign, 'id' | 'businessId'>) => void;
  toggleCampaignStatus: (id: string) => void;
  addContentItem: (input: Omit<ContentCalendarItem, 'id' | 'businessId'>) => void;

  // Centralized Communication (WhatsApp Fonnte, WA Business Cloud Ready & Multi-Channel)
  replyConversation: (conversationId: string, text: string) => void;
  sendCommunicationMessage: (input: {
    partyType: CommunicationPartyType;
    partyId: string;
    partyName: string;
    phone: string;
    intent: WaIntentCategory;
    text: string;
    channel?: CommunicationChannelId;
    provider?: WhatsAppProviderId;
    conversationId?: string;
    orderId?: string;
    poId?: string;
    templateName?: string;
    templateVariables?: string[];
    markWaVerification?: 'COD_CONFIRM' | 'SUPPLIER_STOCK';
  }) => Promise<{ ok: boolean; mode: 'LIVE' | 'SANDBOX'; gatewayMessageId?: string; conversationId: string }>;
  simulateOrIngestInboundMessage: (input: {
    partyType: CommunicationPartyType;
    partyId?: string;
    conversationId?: string;
    senderName: string;
    phone: string;
    text: string;
    orderId?: string;
    intent?: WaIntentCategory;
    provider?: WhatsAppProviderId;
    gatewayMessageId?: string;
  }) => Promise<AiAgentExecutionLog | null>;
  syncInboundWebhooks: () => Promise<number>;
  startOrOpenPartyConversation: (input: {
    partyType: CommunicationPartyType;
    partyId: string;
    orderId?: string;
    poId?: string;
    label?: Conversation['label'];
    navigateToInbox?: boolean;
  }) => string;
  updateCommunicationConfig: (patch: Partial<CommunicationGatewayConfig>) => void;
  updateAiAgentConfig: (patch: Partial<AiChatAgentConfig>) => void;
  toggleAiAgentGlobal: (enabled?: boolean) => void;
  toggleConversationAi: (conversationId: string) => void;
  updateConversationMeta: (
    conversationId: string,
    patch: Partial<{ priority: 'LOW' | 'MEDIUM' | 'HIGH'; followUpStatus: 'OPEN' | 'WAITING_CUSTOMER' | 'RESOLVED'; assignedTo: string }>
  ) => void;

  // Team & Tasks
  addTask: (input: Omit<TeamTask, 'id' | 'businessId'>) => void;
  updateTaskStatus: (taskId: string, status: TeamTask['status']) => void;

  // World & Settings
  updateWorldConfig: (patch: Partial<WorldConfiguration>) => void;
  updateBusinessSettings: (patch: Partial<{ name: string; city: string; taxRatePercent: number; defaultAdAllocationPercent: number }>) => void;

  // AI Chat
  appendAiMessage: (msg: AiChatMessage) => void;
  markAiActionExecuted: (msgId: string) => void;

  // Reset Demo
  resetDemoData: () => void;
}

function upgradeHydratedOrder(order: Order): Order {
  const isBeyondVerification =
    order.fulfillmentStatus === 'VERIFIED' ||
    order.fulfillmentStatus === 'WAITING FOR SUPPLIER' ||
    order.fulfillmentStatus === 'SUPPLIER PROCESSING' ||
    order.fulfillmentStatus === 'READY TO SHIP' ||
    order.fulfillmentStatus === 'SHIPPED' ||
    order.fulfillmentStatus === 'DELIVERED' ||
    order.fulfillmentStatus === 'COMPLETED';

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

  return {
    ...order,
    verificationEvidence: evidence,
    verificationChecklist: deriveChecklistFromEvidenceMap(evidence),
    operationalLogs: order.operationalLogs || [],
  };
}

function getInitialData(): DropshipStateData {
  const saved = repository.load();
  if (saved && Array.isArray(saved.orders) && saved.orders.length > 0) {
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
    };
  }
  const seeded: DropshipStateData = {
    ...createSeedData(),
    paymentAutomation: DEFAULT_PAYMENT_AUTOMATION_CONFIG,
    automationLogs: [],
    aiAgentConfig: DEFAULT_AI_CHAT_AGENT_CONFIG,
    aiAgentLogs: [],
  };
  repository.save(seeded);
  return seeded;
}

function applyAutomationDecisionToOrder(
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

function persistSlice(state: DropshipStateData): void {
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
  };
  repository.save(dataOnly);
}

function applyDomainEvent(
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

const initialData = getInitialData();

export const useAppStore = create<AppStore>((set, get) => ({
  ...initialData,
  activePage: 'marketing-guide',
  selectedSupplierId: null,
  selectedOrderId: null,
  selectedProgressOrderId: null,
  selectedCustomerId: null,
  selectedPoId: null,
  selectedHubSupplierId: 'ALL',
  selectedConversationId: initialData.conversations[0]?.id || null,
  serverAiAvailable: false,
  theme: 'dark',
  sidebarCollapsed: false,
  commandPaletteOpen: false,
  quickCreateOrderOpen: false,
  createBusinessOpen: false,
  toasts: [],
  active3DPulse: null,

  setActivePage: (page) => set({ activePage: page }),
  setSelectedSupplierId: (id) => set({ selectedSupplierId: id }),
  setSelectedOrderId: (id) => set({ selectedOrderId: id }),
  setSelectedProgressOrderId: (id) => set({ selectedProgressOrderId: id }),
  setSelectedCustomerId: (id) => set({ selectedCustomerId: id }),
  setSelectedPoId: (id) => set({ selectedPoId: id }),
  setSelectedHubSupplierId: (supplierId) =>
    set({ selectedHubSupplierId: supplierId || 'ALL' }),
  setSelectedConversationId: (id) => set({ selectedConversationId: id }),
  setServerAiAvailable: (available) => set({ serverAiAvailable: available }),

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  setTheme: (theme) => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
    set({ theme });
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setQuickCreateOrderOpen: (open) => set({ quickCreateOrderOpen: open }),
  setCreateBusinessOpen: (open) => set({ createBusinessOpen: open }),

  setActiveBusinessId: (businessId) => {
    set((s) => {
      const next = {
        ...s,
        activeBusinessId: businessId,
        selectedOrderId: null,
        selectedSupplierId: null,
        selectedCustomerId: null,
        selectedPoId: null,
        selectedHubSupplierId: 'ALL',
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Profil Bisnis Dialihkan',
      description: 'Menampilkan data operasional bisnis terpilih.',
      variant: 'info',
    });
  },

  addBusiness: (input) => {
    const state = get();
    const errors = validateBusinessUnitInput(input, state.businesses);
    if (Object.keys(errors).length > 0) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const newBiz = buildNewBusinessUnit(input, state.businesses, nowIso);
    const starterChannels = buildStarterChannelsForBusiness(newBiz, nowIso);

    set((s) => {
      const next = {
        ...s,
        businesses: [...s.businesses, newBiz],
        channels: [...s.channels, ...starterChannels],
        activeBusinessId: newBiz.id,
        selectedOrderId: null,
        selectedSupplierId: null,
        selectedCustomerId: null,
        selectedPoId: null,
        selectedHubSupplierId: 'ALL',
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: 'Unit Bisnis Ditambahkan',
      description: `${newBiz.name} (${newBiz.city}) aktif beserta ${starterChannels.length} kanal penjualan awal.`,
      variant: 'success',
    });

    return newBiz;
  },

  pushToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        get().dismissToast(id);
      }, 4200);
    }
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  markNotificationRead: (id) =>
    set((s) => {
      const next = {
        ...s,
        notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
      };
      persistSlice(next);
      return next;
    }),

  markAllNotificationsRead: () =>
    set((s) => {
      const next = {
        ...s,
        notifications: s.notifications.map((n) => ({ ...n, read: true })),
      };
      persistSlice(next);
      return next;
    }),

  addSupplier: (input) => {
    const id = `sup-${Date.now()}`;
    const newSupplier: Supplier = {
      ...input,
      id,
      businessId: get().activeBusinessId,
      lateShipmentsCount: 0,
      complaintsCount: 0,
      createdAt: new Date().toISOString(),
    };
    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'SUPPLIER_CREATED',
        title: `Supplier Baru: ${newSupplier.name}`,
        description: `Mitra pasok baru di ${newSupplier.city}`,
        entityId: id,
        xp: 45,
        eventKey: `SUPPLIER_CREATED:${id}`,
        buildingId: 'suppliers_hub',
      });
      const next = {
        ...s,
        ...eventPatch,
        suppliers: [newSupplier, ...s.suppliers],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Supplier Ditambahkan',
      description: `${newSupplier.name} siap ditautkan ke produk.`,
      variant: 'success',
    });
  },

  updateSupplier: (id, patch) => {
    set((s) => {
      const next = {
        ...s,
        suppliers: s.suppliers.map((sup) => (sup.id === id ? { ...sup, ...patch } : sup)),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Data Supplier Diperbarui', variant: 'success' });
  },

  deleteSupplier: (id) => {
    set((s) => {
      const next = {
        ...s,
        suppliers: s.suppliers.filter((sup) => sup.id !== id),
        selectedSupplierId: s.selectedSupplierId === id ? null : s.selectedSupplierId,
        selectedHubSupplierId: s.selectedHubSupplierId === id ? 'ALL' : s.selectedHubSupplierId,
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Supplier Dihapus', variant: 'info' });
  },

  addProduct: (input) => {
    const id = `prod-${Date.now()}`;
    const now = new Date().toISOString();
    const newProduct: Product = {
      ...input,
      id,
      businessId: get().activeBusinessId,
      createdAt: now,
      updatedAt: now,
    };
    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'PRODUCT_CREATED',
        title: `Produk Baru: ${newProduct.name}`,
        description: `SKU ${newProduct.sku} · Harga ${formatIDR(newProduct.sellingPrice)}`,
        entityId: id,
        xp: 40,
        eventKey: `PRODUCT_CREATED:${id}`,
        buildingId: 'showroom',
      });
      const next = {
        ...s,
        ...eventPatch,
        products: [newProduct, ...s.products],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Produk Berhasil Disimpan',
      description: `${newProduct.name} tersedia di katalog & pembuatan pesanan.`,
      variant: 'success',
    });
  },

  updateProduct: (id, patch) => {
    set((s) => {
      const next = {
        ...s,
        products: s.products.map((p) =>
          p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p
        ),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Produk Diperbarui', variant: 'success' });
  },

  deleteProduct: (id) => {
    set((s) => {
      const next = {
        ...s,
        products: s.products.filter((p) => p.id !== id),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Produk Dihapus', variant: 'info' });
  },

  addCustomer: (input) => {
    const id = `cust-${Date.now()}`;
    const newCustomer: Customer = {
      ...input,
      id,
      businessId: get().activeBusinessId,
      createdAt: new Date().toISOString(),
    };
    set((s) => {
      const next = {
        ...s,
        customers: [newCustomer, ...s.customers],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Pelanggan Baru Ditambahkan',
      description: `${newCustomer.name} (${newCustomer.city})`,
      variant: 'success',
    });
  },

  updateCustomer: (id, patch) => {
    set((s) => {
      const next = {
        ...s,
        customers: s.customers.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Profil Pelanggan Diperbarui', variant: 'success' });
  },

  addCustomerNote: (customerId, content, type) => {
    set((s) => {
      const next = {
        ...s,
        customers: s.customers.map((c) =>
          c.id === customerId
            ? {
                ...c,
                notes: [
                  {
                    id: `cn-${Date.now()}`,
                    author: s.player.ownerName,
                    content,
                    type,
                    createdAt: new Date().toISOString(),
                    resolved: type === 'COMPLAINT' ? false : undefined,
                  },
                  ...c.notes,
                ],
              }
            : c
        ),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Catatan Pelanggan Tersimpan', variant: 'success' });
  },

  createOrder: (input) => {
    const state = get();
    const customer = state.customers.find((c) => c.id === input.customerId);
    const channel = state.channels.find((c) => c.id === input.channelId);
    const product = state.products.find((p) => p.id === input.productId);
    if (!customer || !channel || !product) return null;

    const variant = product.variants.find((v) => v.id === input.variantId) || product.variants[0];
    const supplierLink =
      product.supplierLinks.find((l) => l.supplierId === input.supplierId) ||
      product.supplierLinks[0];
    const purchaseCost = supplierLink ? supplierLink.purchasePrice : variant.supplierCost;

    const subtotal = variant.sellingPrice * input.quantity;
    const discount = input.discount ?? 0;
    const marketplaceFee =
      Math.round(((subtotal - discount) * channel.commissionPercent) / 100) + channel.adminFeeFlat;
    const totalOrderValue = Math.max(0, subtotal - discount + input.shippingFeeCharged);
    const now = new Date().toISOString();
    const orderId = `ord-${Date.now()}`;
    const orderNumber = `ORD-2612-${String(state.orders.length + 1001).padStart(4, '0')}`;

    const addr = customer.addresses[0];
    const shippingAddress = addr
      ? `${addr.street}, ${addr.city}, ${addr.province}`
      : customer.city;

    const newOrder: Order = {
      id: orderId,
      businessId: state.activeBusinessId,
      orderNumber,
      orderDate: now,
      channelId: channel.id,
      channelType: channel.type,
      customerId: customer.id,
      customerName: customer.name,
      shippingAddress,
      items: [
        {
          id: `oi-${Date.now()}`,
          productId: product.id,
          productName: product.name,
          variantId: variant.id,
          variantName: variant.name,
          sku: variant.sku,
          quantity: input.quantity,
          sellingPrice: variant.sellingPrice,
          purchaseCost,
          supplierId: input.supplierId,
        },
      ],
      subtotal,
      discount,
      shippingFeeCharged: input.shippingFeeCharged,
      marketplaceFee,
      adCostAttributed: product.estimatedAdCostPerUnit * input.quantity,
      totalOrderValue,
      paymentStatus: input.paymentStatus,
      paymentMethod:
        input.paymentMethod ??
        (input.paymentStatus === 'UNPAID'
          ? 'COD'
          : channel.type === 'Website'
            ? 'VIRTUAL_ACCOUNT'
            : channel.type === 'WhatsApp' || channel.type === 'Manual Sales'
              ? 'QRIS_EWALLET'
              : 'MARKETPLACE_ESCROW'),
      fulfillmentStatus: 'NEW',
      shippingProvider: input.shippingProvider,
      trackingNumber: '',
      rajaongkirCheck: input.rajaongkirCheck,
      notes: input.notes ?? '',
      internalNotes: '',
      statusHistory: [
        {
          id: `osh-${Date.now()}`,
          fromStatus: null,
          toStatus: 'NEW',
          changedBy: state.player.ownerName,
          note: `Pesanan dibuat melalui ${channel.channelName}`,
          timestamp: now,
        },
      ],
      isDemoData: false,
    };

    const autoConfig = state.paymentAutomation ?? DEFAULT_PAYMENT_AUTOMATION_CONFIG;
    let finalOrder = newOrder;
    let autoLogEntry: PaymentAutomationRunLog | null = null;

    if (autoConfig.enabledOnOrderCreate) {
      const bizOrders = state.orders.filter((o) => o.businessId === state.activeBusinessId);
      const decision = evaluateSingleOrderAutomation({
        order: newOrder,
        allBusinessOrders: [newOrder, ...bizOrders],
        customer,
        suppliers: state.suppliers.filter((sup) => sup.businessId === state.activeBusinessId),
        products: state.products.filter((p) => p.businessId === state.activeBusinessId),
        config: autoConfig,
        nowIso: now,
      });
      if (decision) {
        finalOrder = applyAutomationDecisionToOrder(newOrder, decision, state.player.ownerName, now);
        autoLogEntry = {
          id: `autolog-${Date.now()}`,
          businessId: state.activeBusinessId,
          timestamp: now,
          trigger: 'ORDER_CREATED',
          processLabel: 'Otomasi Order Masuk',
          processedCount: 1,
          autoReleasedCount: decision.actionKind === 'AUTO_PREPAID_RELEASE' ? 1 : 0,
          codAutoApprovedCount: decision.actionKind === 'AUTO_COD_LOW_APPROVE' ? 1 : 0,
          highRiskHeldCount: decision.actionKind === 'AUTO_COD_HIGH_HOLD' ? 1 : 0,
          expiredCancelledCount: 0,
          details: [`${finalOrder.orderNumber}: ${decision.historyNote}`],
        };
      }
    }

    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'ORDER_CREATED',
        title: `Pesanan Baru ${orderNumber}`,
        description: `${customer.name} · ${formatIDR(totalOrderValue)}`,
        entityId: orderId,
        xp: 25,
        eventKey: `ORDER_CREATED:${orderId}`,
        buildingId: 'headquarters',
      });

      const next = {
        ...s,
        ...eventPatch,
        orders: [finalOrder, ...s.orders],
        automationLogs: autoLogEntry
          ? [autoLogEntry, ...(s.automationLogs || [])].slice(0, 20)
          : s.automationLogs || [],
        notifications: [
          {
            id: `notif-${Date.now()}`,
            title: `Pesanan Baru ${orderNumber}`,
            message: autoLogEntry
              ? `${customer.name} (${formatIDR(totalOrderValue)}) · ${autoLogEntry.details[0]}`
              : `${customer.name} memesan ${product.name} (${input.quantity}x)`,
            timestamp: now,
            read: false,
            module: 'orders' as NavPage,
          },
          ...s.notifications,
        ],
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Pesanan ${orderNumber} Dibuat`,
      description: autoLogEntry
        ? `Auto-Pilot Validasi: ${finalOrder.fulfillmentStatus} · +25 XP`
        : `Total ${formatIDR(totalOrderValue)} · +25 XP`,
      variant: 'success',
    });

    return finalOrder;
  },

  advanceOrderStatus: (orderId, nextStatus, note, trackingNumber) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;
    if (!isValidOrderTransition(order.fulfillmentStatus, nextStatus)) {
      get().pushToast({
        title: 'Transisi Status Tidak Valid',
        description: `Tidak dapat mengubah langsung dari ${order.fulfillmentStatus} ke ${nextStatus}.`,
        variant: 'error',
      });
      return false;
    }

    const now = new Date().toISOString();
    set((s) => {
      let extraTx: FinanceTransaction[] = [];
      let eventType: DomainEventType = 'ORDER_VERIFIED';
      let buildingId: BuildingId = 'headquarters';
      let xp = 15;

      if (nextStatus === 'SHIPPED') {
        eventType = 'ORDER_SHIPPED';
        buildingId = 'delivery';
        xp = 30;
      } else if (nextStatus === 'COMPLETED') {
        eventType = 'ORDER_COMPLETED';
        buildingId = 'finance';
        xp = 50;

        // Avoid double counting if transaction already exists for this order
        const alreadyRecognized = s.transactions.some(
          (t) => t.relatedOrderId === order.id && t.category === 'PENJUALAN_ORDER'
        );
        if (!alreadyRecognized) {
          const baseSeq = s.transactions.length + 1;
          extraTx.push({
            id: `tx-${Date.now()}-in`,
            businessId: s.activeBusinessId,
            transactionCode: `TRX-${String(baseSeq).padStart(4, '0')}`,
            date: now,
            category: 'PENJUALAN_ORDER',
            description: `Pengakuan pendapatan ${order.orderNumber} (${order.channelType})`,
            amount: order.subtotal - order.discount,
            type: 'INFLOW',
            relatedOrderId: order.id,
            relatedOrderNumber: order.orderNumber,
            paymentMethod: 'MARKETPLACE_ESCROW',
            status: 'SETTLED',
            sourceType: order.isDemoData ? 'DEMO' : 'ACTUAL',
          });
          if (order.marketplaceFee > 0) {
            extraTx.push({
              id: `tx-${Date.now()}-fee`,
              businessId: s.activeBusinessId,
              transactionCode: `TRX-${String(baseSeq + 1).padStart(4, '0')}`,
              date: now,
              category: 'BIAYA_MARKETPLACE',
              description: `Biaya komisi ${order.channelType} (${order.orderNumber})`,
              amount: order.marketplaceFee,
              type: 'OUTFLOW',
              relatedOrderId: order.id,
              relatedOrderNumber: order.orderNumber,
              paymentMethod: 'MARKETPLACE_ESCROW',
              status: 'SETTLED',
              sourceType: order.isDemoData ? 'DEMO' : 'ACTUAL',
            });
          }
        }
      } else if (nextStatus === 'REFUNDED') {
        eventType = 'PAYMENT_RECORDED';
        buildingId = 'finance';
        xp = 5;
        extraTx.push({
          id: `tx-${Date.now()}-ref`,
          businessId: s.activeBusinessId,
          transactionCode: `TRX-${String(s.transactions.length + 1).padStart(4, '0')}`,
          date: now,
          category: 'REFUND_PELANGGAN',
          description: `Refund pesanan ${order.orderNumber}`,
          amount: order.totalOrderValue,
          type: 'OUTFLOW',
          relatedOrderId: order.id,
          relatedOrderNumber: order.orderNumber,
          paymentMethod: 'TRANSFER_BCA',
          status: 'SETTLED',
          sourceType: order.isDemoData ? 'DEMO' : 'ACTUAL',
        });
      }

      const eventPatch = applyDomainEvent(s, {
        type: eventType,
        title: `${order.orderNumber} -> ${nextStatus}`,
        description: note || `Status diperbarui oleh ${s.player.ownerName}`,
        entityId: order.id,
        xp,
        eventKey: `${eventType}:${order.id}:${nextStatus}`,
        buildingId,
      });

      const updatedOrders = s.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              fulfillmentStatus: nextStatus,
              paymentStatus:
                nextStatus === 'COMPLETED'
                  ? ('PAID' as const)
                  : nextStatus === 'REFUNDED'
                    ? ('REFUNDED' as const)
                    : o.paymentStatus,
              trackingNumber: trackingNumber || o.trackingNumber,
              statusHistory: [
                ...o.statusHistory,
                {
                  id: `osh-${Date.now()}`,
                  fromStatus: o.fulfillmentStatus,
                  toStatus: nextStatus,
                  changedBy: s.player.ownerName,
                  note: note || `Diubah ke ${nextStatus}`,
                  timestamp: now,
                },
              ],
              operationalLogs: [
                {
                  id: `op-${Date.now()}`,
                  stage: nextStatus,
                  actionCode: `STAGE_${nextStatus}`,
                  label: `Transisi Tahap ke ${nextStatus}`,
                  actor: s.player.ownerName,
                  timestamp: now,
                  detail: note || `Status dipindahkan dari ${o.fulfillmentStatus} ke ${nextStatus}`,
                },
                ...(o.operationalLogs || []),
              ].slice(0, 30),
            }
          : o
      );

      const next = {
        ...s,
        ...eventPatch,
        orders: updatedOrders,
        transactions: [...extraTx, ...s.transactions],
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Status ${order.orderNumber} Diperbarui`,
      description: `Sekarang berstatus ${nextStatus}`,
      variant: 'success',
    });
    return true;
  },

  updateOrderNotes: (orderId, internalNotes) => {
    set((s) => {
      const next = {
        ...s,
        orders: s.orders.map((o) => (o.id === orderId ? { ...o, internalNotes } : o)),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Catatan Internal Tersimpan', variant: 'success' });
  },

  updateOrderLogistics: (orderId, patch) => {
    const nowIso = new Date().toISOString();
    const target = get().orders.find((o) => o.id === orderId);
    if (!target) return;

    const nextAddress =
      patch.shippingAddress !== undefined ? patch.shippingAddress.trim() : target.shippingAddress;
    const nextProvider =
      patch.shippingProvider !== undefined ? patch.shippingProvider.trim() : target.shippingProvider;
    const nextTracking =
      patch.trackingNumber !== undefined ? patch.trackingNumber.trim() : target.trackingNumber;

    set((s) => {
      const nextOrders = s.orders.map((o) => {
        if (o.id !== orderId) return o;
        const changes: string[] = [];
        if (patch.shippingAddress !== undefined && nextAddress !== o.shippingAddress) {
          changes.push('alamat pengiriman');
        }
        if (patch.shippingProvider !== undefined && nextProvider !== o.shippingProvider) {
          changes.push(`kurir (${nextProvider})`);
        }
        if (patch.trackingNumber !== undefined && nextTracking !== o.trackingNumber) {
          changes.push(`resi (${nextTracking || '-'})`);
        }

        const nextLogs: OrderOperationalActionRecord[] =
          changes.length > 0
            ? [
                {
                  id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  stage: o.fulfillmentStatus,
                  actionCode: 'LOGISTICS_UPDATED',
                  label: 'Pembaruan Data Pengiriman / Resi',
                  actor: s.player.ownerName,
                  timestamp: nowIso,
                  detail: `Diperbarui: ${changes.join(', ')}`,
                },
                ...(o.operationalLogs || []),
              ].slice(0, 30)
            : o.operationalLogs || [];

        return {
          ...o,
          shippingAddress: nextAddress,
          shippingProvider: nextProvider,
          trackingNumber: nextTracking,
          operationalLogs: nextLogs,
        };
      });

      const nextShipments =
        nextTracking || nextProvider !== target.shippingProvider
          ? s.shipments.map((sh) =>
              sh.orderId === orderId
                ? {
                    ...sh,
                    courier: nextProvider || sh.courier,
                    trackingNumber: nextTracking || sh.trackingNumber,
                  }
                : sh
            )
          : s.shipments;

      const next = {
        ...s,
        orders: nextOrders,
        shipments: nextShipments,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Data Pengiriman ${target.orderNumber} Disimpan`,
      description: nextTracking
        ? `${nextProvider} · Resi ${nextTracking}`
        : `${nextProvider || 'Kurir diperbarui'}`,
      variant: 'success',
    });
  },

  updateOrderRajaOngkirCheck: (orderId, check, applyToOrderShipping = false) => {
    const nowIso = new Date().toISOString();
    const target = get().orders.find((o) => o.id === orderId);
    if (!target) return;

    set((s) => {
      const next = {
        ...s,
        orders: s.orders.map((o) => {
          if (o.id !== orderId) return o;
          const nextProvider = applyToOrderShipping
            ? `${check.courierCode.toUpperCase()} ${check.serviceName}`
            : o.shippingProvider;
          const nextShippingFee = applyToOrderShipping
            ? check.estimatedCost
            : o.shippingFeeCharged;
          const nextTotal = applyToOrderShipping
            ? Math.max(0, o.subtotal - o.discount + nextShippingFee)
            : o.totalOrderValue;

          return {
            ...o,
            rajaongkirCheck: check,
            shippingProvider: nextProvider,
            shippingFeeCharged: nextShippingFee,
            totalOrderValue: nextTotal,
            operationalLogs: [
              {
                id: `op-${Date.now()}-ongkir`,
                stage: o.fulfillmentStatus,
                actionCode: 'RAJAONGKIR_CHECK',
                label: `Cek Ongkir RajaOngkir (${check.courierCode.toUpperCase()} ${check.serviceName})`,
                actor: s.player.ownerName,
                timestamp: nowIso,
                detail: `${check.originCityName} -> ${check.destinationCityName} (${check.weightGrams}g): ${formatIDR(check.estimatedCost)} (${check.etd})`,
              },
              ...(o.operationalLogs || []),
            ].slice(0, 30),
          };
        }),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Tarif RajaOngkir ${target.orderNumber} Diperbarui`,
      description: `${check.courierCode.toUpperCase()} ${check.serviceName}: ${formatIDR(check.estimatedCost)} (${check.etd})`,
      variant: 'success',
    });
  },

  switchOrderSupplier: (orderId, newSupplierId) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    const newSup = state.suppliers.find((s) => s.id === newSupplierId);
    if (!order || !newSup) return false;

    const nowIso = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        orders: s.orders.map((o) => {
          if (o.id !== orderId) return o;
          const nextItems = o.items.map((item) => {
            const prod = s.products.find((p) => p.id === item.productId);
            const altLink = prod?.supplierLinks.find((l) => l.supplierId === newSupplierId);
            return {
              ...item,
              supplierId: newSupplierId,
              purchaseCost: altLink ? altLink.purchasePrice : item.purchaseCost,
            };
          });
          const nextEvidence = { ...(o.verificationEvidence || {}) };
          delete nextEvidence.supplier_stock;
          delete nextEvidence.margin;
          return {
            ...o,
            items: nextItems,
            stockCheckStatus: 'IDLE' as const,
            stockCheckAvailableQty: undefined,
            stockCheckSummary: `Dialihkan ke supplier ${newSup.name}. Silakan cek stok via WA atau audit ulang.`,
            verificationEvidence: nextEvidence,
            verificationChecklist: deriveChecklistFromEvidenceMap(nextEvidence),
            statusHistory: [
              ...o.statusHistory,
              {
                id: `osh-${Date.now()}-sw`,
                fromStatus: o.fulfillmentStatus,
                toStatus: o.fulfillmentStatus,
                changedBy: s.player.ownerName,
                note: `Alih supplier ke ${newSup.name} (${newSup.city}) setelah stok supplier sebelumnya tidak tersedia`,
                timestamp: nowIso,
              },
            ],
            operationalLogs: [
              {
                id: `op-${Date.now()}-sw`,
                stage: o.fulfillmentStatus,
                actionCode: 'SWITCH_SUPPLIER',
                label: `Alih Supplier ke ${newSup.name}`,
                actor: s.player.ownerName,
                timestamp: nowIso,
                detail: `Supplier dialihkan ke ${newSup.name} (${newSup.city}). Siap cek stok ulang.`,
              },
              ...(o.operationalLogs || []),
            ].slice(0, 30),
          };
        }),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Supplier ${order.orderNumber} Dialihkan`,
      description: `Sekarang menggunakan ${newSup.name}. Silakan kirim cek stok WA atau audit ulang.`,
      variant: 'success',
    });
    return true;
  },

  confirmCustomerPaymentClaim: (orderId, approved, note) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return;
    const nowIso = new Date().toISOString();

    if (approved) {
      set((s) => {
        const nextOrders = s.orders.map((o) => {
          if (o.id !== orderId) return o;
          const nextEvidence: OrderVerificationEvidence = {
            ...(o.verificationEvidence || {}),
            payment: {
              key: 'payment',
              verified: true,
              method: o.paymentMethod === 'TRANSFER_BANK' ? 'MANUAL_MUTATION' : 'AUTO_GATEWAY',
              executedBy: s.player.ownerName,
              executedAt: nowIso,
              evidenceRef: o.paymentReference || `ADM-CONF-${o.orderNumber.slice(-4)}`,
              summary: note || 'Mutasi pembayaran pelanggan disahkan manual oleh Admin setelah klaim chat AI',
            },
          };
          return {
            ...o,
            paymentStatus: 'PAID' as const,
            paymentClaimStatus: 'ADMIN_CONFIRMED' as const,
            paymentAdminConfirmedAt: nowIso,
            paymentAdminConfirmedBy: s.player.ownerName,
            verificationEvidence: nextEvidence,
            verificationChecklist: deriveChecklistFromEvidenceMap(nextEvidence),
            statusHistory: [
              ...o.statusHistory,
              {
                id: `osh-${Date.now()}-adm`,
                fromStatus: o.fulfillmentStatus,
                toStatus: o.fulfillmentStatus,
                changedBy: s.player.ownerName,
                note: note || 'Konfirmasi manual Admin: dana pembayaran pelanggan sah diterima (PAID)',
                timestamp: nowIso,
              },
            ],
            operationalLogs: [
              {
                id: `op-${Date.now()}-adm`,
                stage: o.fulfillmentStatus,
                actionCode: 'ADMIN_PAYMENT_CONFIRMED',
                label: 'Konfirmasi Pembayaran Manual oleh Admin',
                actor: s.player.ownerName,
                timestamp: nowIso,
                detail: note || 'Dana klaim pelanggan diverifikasi pada mutasi dan disahkan lunas.',
              },
              ...(o.operationalLogs || []),
            ].slice(0, 30),
          };
        });

        const nextAgentLogs = (s.aiAgentLogs || []).map((log) =>
          log.relatedOrderId === orderId && log.requiresAdminConfirm
            ? { ...log, adminConfirmResolved: true }
            : log
        );

        const eventPatch = applyDomainEvent(s, {
          type: 'PAYMENT_RECORDED',
          title: `Pembayaran ${order.orderNumber} Disahkan Admin`,
          description: `Klaim transfer pelanggan disetujui manual oleh ${s.player.ownerName}`,
          entityId: order.id,
          xp: 20,
          eventKey: `ADMIN_PAY_CONFIRM:${order.id}`,
          buildingId: 'finance',
        });

        const next = {
          ...s,
          ...eventPatch,
          orders: nextOrders,
          aiAgentLogs: nextAgentLogs,
        };
        persistSlice(next);
        return next;
      });

      get().pushToast({
        title: `Pembayaran ${order.orderNumber} Disahkan Lunas`,
        description: 'Status bayar menjadi PAID dan poin pembayaran verifikasi otomatis tercentang.',
        variant: 'success',
      });
    } else {
      set((s) => {
        const nextOrders = s.orders.map((o) => {
          if (o.id !== orderId) return o;
          const nextEvidence = { ...(o.verificationEvidence || {}) };
          delete nextEvidence.payment;
          return {
            ...o,
            paymentClaimStatus: 'ADMIN_REJECTED' as const,
            verificationEvidence: nextEvidence,
            verificationChecklist: deriveChecklistFromEvidenceMap(nextEvidence),
            operationalLogs: [
              {
                id: `op-${Date.now()}-admrej`,
                stage: o.fulfillmentStatus,
                actionCode: 'ADMIN_PAYMENT_REJECTED',
                label: 'Klaim Pembayaran Ditolak Admin',
                actor: s.player.ownerName,
                timestamp: nowIso,
                detail: note || 'Mutasi tidak ditemukan — butuh bukti ulang dari pembeli.',
              },
              ...(o.operationalLogs || []),
            ].slice(0, 30),
          };
        });
        const nextAgentLogs = (s.aiAgentLogs || []).map((log) =>
          log.relatedOrderId === orderId && log.requiresAdminConfirm
            ? { ...log, adminConfirmResolved: true }
            : log
        );
        const next = { ...s, orders: nextOrders, aiAgentLogs: nextAgentLogs };
        persistSlice(next);
        return next;
      });

      get().pushToast({
        title: `Klaim Bayar ${order.orderNumber} Ditolak`,
        description: note || 'Minta pembeli mengirim ulang bukti transfer yang valid.',
        variant: 'warning',
      });
    }
  },

  executeVerificationProcess: (orderId, targetKey, options) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return { verifiedKeys: [], blockedReasons: ['Order tidak ditemukan'] };

    const nowIso = new Date().toISOString();
    const customer = state.customers.find((c) => c.id === order.customerId);
    const bizOrders = state.orders.filter((o) => o.businessId === order.businessId);
    const bizSuppliers = state.suppliers.filter((sup) => sup.businessId === order.businessId);
    const bizProducts = state.products.filter((p) => p.businessId === order.businessId);

    const result = executeOrderVerificationProcess({
      order,
      allBusinessOrders: bizOrders,
      customer,
      suppliers: bizSuppliers,
      products: bizProducts,
      targetKey,
      actorName: state.player.ownerName,
      nowIso,
      ...options,
    });

    const blockedReasons = result.rejectedKeys.map((r) => r.reason);

    set((s) => {
      const next = {
        ...s,
        orders: s.orders.map((o) => {
          if (o.id !== orderId) return o;
          const nextLogs: OrderOperationalActionRecord[] = [...(o.operationalLogs || [])];
          if (result.verifiedKeys.length > 0) {
            nextLogs.unshift({
              id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              stage: o.fulfillmentStatus,
              actionCode: `AUDIT_${targetKey}`,
              label:
                targetKey === 'ALL_ELIGIBLE'
                  ? `Eksekusi Audit Otomatis (${result.verifiedKeys.length} poin)`
                  : `Verifikasi Proses: ${targetKey}`,
              actor: s.player.ownerName,
              timestamp: nowIso,
              detail: result.verifiedKeys
                .map((k) => result.verificationEvidence[k]?.summary || k)
                .join(' · '),
            });
          }
          return {
            ...o,
            verificationEvidence: result.verificationEvidence,
            verificationChecklist: result.verificationChecklist,
            operationalLogs: nextLogs.slice(0, 30),
          };
        }),
      };
      persistSlice(next);
      return next;
    });

    if (result.verifiedKeys.length > 0) {
      get().pushToast({
        title: `${result.verifiedKeys.length} Proses Verifikasi Terbukti Sah`,
        description:
          blockedReasons.length > 0
            ? `Sebagian poin masih tertahan: ${blockedReasons[0]}`
            : 'Bukti audit tersimpan dan checklist tercentang otomatis.',
        variant: blockedReasons.length > 0 ? 'info' : 'success',
      });
    } else if (blockedReasons.length > 0) {
      get().pushToast({
        title: 'Proses Verifikasi Tidak Dapat Dicentang',
        description: blockedReasons[0],
        variant: 'warning',
      });
    }

    return {
      verifiedKeys: result.verifiedKeys,
      blockedReasons,
    };
  },

  toggleOrderVerificationCheck: (orderId, key) => {
    // Redirect any legacy caller to genuine evidence-backed process execution
    get().executeVerificationProcess(orderId, key);
  },

  setOrderVerificationChecks: (orderId, _keys) => {
    // Enforce real audit before marking any checks
    get().executeVerificationProcess(orderId, 'ALL_ELIGIBLE');
  },

  recordOrderOperationalAction: (orderId, action) => {
    const nowIso = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        orders: s.orders.map((o) =>
          o.id === orderId
            ? {
                ...o,
                operationalLogs: [
                  {
                    id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                    timestamp: nowIso,
                    ...action,
                  },
                  ...(o.operationalLogs || []),
                ].slice(0, 30),
              }
            : o
        ),
      };
      persistSlice(next);
      return next;
    });
  },

  updateOrderPaymentValidation: (orderId, patch) => {
    const now = new Date().toISOString();
    const state = get();
    const target = state.orders.find((o) => o.id === orderId);
    if (!target) return;

    set((s) => {
      const updatedOrders = s.orders.map((o) => {
        if (o.id !== orderId) return o;
        const nextEvidence: OrderVerificationEvidence = { ...(o.verificationEvidence || {}) };
        const historyNote =
          patch.note ||
          (patch.paymentStatus === 'PAID'
            ? `Pembayaran dikonfirmasi lunas (${patch.paymentMethod || o.paymentMethod || 'TRANSFER'})`
            : patch.codVerified
              ? 'Verifikasi kesiapan COD & alamat pembeli disetujui'
              : patch.downPaymentAmount
                ? `DP keamanan COD tercatat sebesar ${formatIDR(patch.downPaymentAmount)}`
                : 'Pembaruan validasi pembayaran');

        if (
          patch.markPaymentCheckDone ||
          patch.paymentStatus === 'PAID' ||
          patch.codVerified ||
          (patch.downPaymentAmount && patch.downPaymentAmount > 0)
        ) {
          const method: VerificationExecutionMethod =
            patch.paymentStatus === 'PAID'
              ? (patch.paymentMethod || o.paymentMethod) === 'TRANSFER_BANK'
                ? 'MANUAL_MUTATION'
                : 'AUTO_GATEWAY'
              : patch.downPaymentAmount && patch.downPaymentAmount > 0
                ? 'COD_DP_SECURITY'
                : 'COD_WA_CONFIRM';

          nextEvidence.payment = {
            key: 'payment',
            verified: true,
            method,
            executedBy: s.player.ownerName,
            executedAt: now,
            evidenceRef:
              patch.paymentReference ||
              o.paymentReference ||
              (patch.downPaymentAmount ? `DP-${o.orderNumber.slice(-4)}` : `PAY-${o.orderNumber.slice(-4)}`),
            summary: historyNote,
          };
        }

        const nextChecklist = deriveChecklistFromEvidenceMap(nextEvidence);

        let nextStatus = o.fulfillmentStatus;
        const nextHistory = [...o.statusHistory];

        if (
          patch.advanceToVerified &&
          (o.fulfillmentStatus === 'NEW' || o.fulfillmentStatus === 'VERIFICATION')
        ) {
          if (o.fulfillmentStatus === 'NEW') {
            nextHistory.push({
              id: `osh-${Date.now()}-v1`,
              fromStatus: 'NEW',
              toStatus: 'VERIFICATION',
              changedBy: s.player.ownerName,
              note: 'Proses verifikasi pembayaran selesai',
              timestamp: now,
            });
          }
          nextStatus = 'VERIFIED';
          nextHistory.push({
            id: `osh-${Date.now()}-v2`,
            fromStatus: o.fulfillmentStatus === 'NEW' ? 'VERIFICATION' : o.fulfillmentStatus,
            toStatus: 'VERIFIED',
            changedBy: s.player.ownerName,
            note: historyNote,
            timestamp: now,
          });
        } else {
          nextHistory.push({
            id: `osh-${Date.now()}`,
            fromStatus: o.fulfillmentStatus,
            toStatus: o.fulfillmentStatus,
            changedBy: s.player.ownerName,
            note: historyNote,
            timestamp: now,
          });
        }

        const nextAddress =
          patch.shippingAddressNote && patch.shippingAddressNote.trim().length > 0
            ? `${o.shippingAddress} (Patokan: ${patch.shippingAddressNote.trim()})`
            : o.shippingAddress;

        const opRecord: OrderOperationalActionRecord = {
          id: `op-${Date.now()}-pay`,
          stage: nextStatus,
          actionCode: 'PAYMENT_VALIDATION',
          label: 'Validasi Pembayaran & Risiko COD',
          actor: s.player.ownerName,
          timestamp: now,
          detail: historyNote,
        };

        return {
          ...o,
          fulfillmentStatus: nextStatus,
          shippingAddress: nextAddress,
          paymentStatus: patch.paymentStatus ?? o.paymentStatus,
          paymentMethod: patch.paymentMethod ?? o.paymentMethod,
          paymentReference: patch.paymentReference ?? o.paymentReference,
          downPaymentAmount: patch.downPaymentAmount ?? o.downPaymentAmount,
          codVerifiedAt: patch.codVerified ? now : o.codVerifiedAt,
          codVerificationNote: patch.codVerified ? historyNote : o.codVerificationNote,
          verificationEvidence: nextEvidence,
          verificationChecklist: nextChecklist,
          statusHistory: nextHistory,
          operationalLogs: [opRecord, ...(o.operationalLogs || [])].slice(0, 30),
        };
      });

      const eventPatch = applyDomainEvent(s, {
        type: 'PAYMENT_RECORDED',
        title: `Validasi Bayar ${target.orderNumber}`,
        description: patch.note || 'Status pembayaran & risiko COD diperbarui',
        entityId: target.id,
        xp: 15,
        eventKey: `PAYMENT_VALIDATED:${target.id}:${patch.paymentStatus || (patch.codVerified ? 'COD_OK' : 'DP')}`,
        buildingId: 'finance',
      });

      const next = {
        ...s,
        ...eventPatch,
        orders: updatedOrders,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Validasi ${target.orderNumber} Tersimpan`,
      description: patch.note || 'Data pembayaran & mitigasi risiko COD berhasil diperbarui.',
      variant: 'success',
    });
  },

  updatePaymentAutomationConfig: (patch) => {
    set((s) => {
      const next = {
        ...s,
        paymentAutomation: {
          ...DEFAULT_PAYMENT_AUTOMATION_CONFIG,
          ...(s.paymentAutomation || {}),
          ...patch,
        },
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Aturan Otomasi Validasi Diperbarui',
      variant: 'info',
    });
  },

  runPaymentAutomationBatch: (targetProcessKey) => {
    const state = get();
    const now = new Date().toISOString();
    const config = state.paymentAutomation ?? DEFAULT_PAYMENT_AUTOMATION_CONFIG;
    const bizOrders = state.orders.filter((o) => o.businessId === state.activeBusinessId);
    const bizCustomers = state.customers.filter((c) => c.businessId === state.activeBusinessId);
    const bizSuppliers = state.suppliers.filter((sup) => sup.businessId === state.activeBusinessId);
    const bizProducts = state.products.filter((p) => p.businessId === state.activeBusinessId);

    const decisions = planBatchPaymentAutomation({
      orders: bizOrders,
      customers: bizCustomers,
      suppliers: bizSuppliers,
      products: bizProducts,
      config,
      targetProcessKey,
      nowIso: now,
    });

    if (decisions.length === 0) {
      get().pushToast({
        title: 'Tidak Ada Order Memenuhi Otomasi',
        description: 'Semua order pada aturan aktif sudah diproses atau membutuhkan aksi manual.',
        variant: 'info',
      });
      return null;
    }

    const decisionMap = new Map(decisions.map((d) => [d.orderId, d]));
    const logEntry: PaymentAutomationRunLog = {
      id: `autolog-${Date.now()}`,
      businessId: state.activeBusinessId,
      timestamp: now,
      trigger: targetProcessKey ? 'PROCESS_BATCH' : 'MANUAL_BATCH',
      processLabel: targetProcessKey ? `Proses ${targetProcessKey}` : 'Seluruh Alur Validasi',
      processedCount: decisions.length,
      autoReleasedCount: decisions.filter((d) => d.actionKind === 'AUTO_PREPAID_RELEASE').length,
      codAutoApprovedCount: decisions.filter((d) => d.actionKind === 'AUTO_COD_LOW_APPROVE').length,
      highRiskHeldCount: decisions.filter((d) => d.actionKind === 'AUTO_COD_HIGH_HOLD').length,
      expiredCancelledCount: decisions.filter((d) => d.actionKind === 'AUTO_HOLD_EXPIRED_CANCEL').length,
      details: decisions.slice(0, 6).map((d) => `${d.orderNumber}: ${d.historyNote}`),
    };

    set((s) => {
      const updatedOrders = s.orders.map((o) => {
        const dec = decisionMap.get(o.id);
        return dec ? applyAutomationDecisionToOrder(o, dec, s.player.ownerName, now) : o;
      });

      const eventPatch = applyDomainEvent(s, {
        type: 'ORDER_VERIFIED',
        title: `Otomasi Validasi (${decisions.length} order)`,
        description: `${logEntry.autoReleasedCount} Prepaid · ${logEntry.codAutoApprovedCount} COD Rendah · ${logEntry.highRiskHeldCount} COD Tinggi ditahan`,
        entityId: logEntry.id,
        xp: Math.min(60, decisions.length * 10),
        eventKey: `PAYMENT_AUTOMATION:${logEntry.id}`,
        buildingId: 'finance',
      });

      const next = {
        ...s,
        ...eventPatch,
        orders: updatedOrders,
        automationLogs: [logEntry, ...(s.automationLogs || [])].slice(0, 20),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Otomasi Memproses ${decisions.length} Order`,
      description: `${logEntry.autoReleasedCount} Prepaid lolos · ${logEntry.codAutoApprovedCount} COD rendah disetujui · ${logEntry.highRiskHeldCount} COD tinggi ditahan`,
      variant: 'success',
    });

    return logEntry;
  },

  generatePurchaseOrder: (supplierId, orderIds, instructions) => {
    const state = get();
    const supplier = state.suppliers.find((s) => s.id === supplierId);
    if (!supplier || orderIds.length === 0) return null;

    const targetOrders = state.orders.filter((o) => orderIds.includes(o.id));
    const poItems = targetOrders.flatMap((ord) =>
      ord.items
        .filter((item) => item.supplierId === supplierId || targetOrders.length > 0)
        .map((item) => ({
          id: `poi-${Date.now()}-${item.id}`,
          orderId: ord.id,
          orderNumber: ord.orderNumber,
          productId: item.productId,
          productName: item.productName,
          variantName: item.variantName,
          quantity: item.quantity,
          expectedCost: item.purchaseCost * item.quantity,
          actualCost: item.purchaseCost * item.quantity,
          fulfilledQty: 0,
        }))
    );

    if (poItems.length === 0) return null;

    const totalExpected = poItems.reduce((s, i) => s + i.expectedCost, 0);
    const poId = `po-${Date.now()}`;
    const poNumber = `PO-2612-${String(state.purchaseOrders.length + 101).padStart(4, '0')}`;
    const now = new Date().toISOString();
    const due = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

    const newPo: PurchaseOrder = {
      id: poId,
      businessId: state.activeBusinessId,
      poNumber,
      supplierId: supplier.id,
      supplierName: supplier.name,
      status: 'SENT_TO_SUPPLIER',
      items: poItems,
      totalExpectedCost: totalExpected,
      totalActualCost: totalExpected,
      supplierConfirmedAt: null,
      instructions:
        instructions ||
        `Kirim menggunakan label pengirim ${state.businesses.find((b) => b.id === state.activeBusinessId)?.name || 'Dropship OS'}. Pastikan QC fisik sebelum dikemas.`,
      paymentDueDate: due,
      isPaid: false,
      createdAt: now,
    };

    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'PURCHASE_ORDER_CREATED',
        title: `${poNumber} Diterbitkan`,
        description: `${poItems.length} item ke ${supplier.name}`,
        entityId: poId,
        xp: 35,
        eventKey: `PURCHASE_ORDER_CREATED:${poId}`,
        buildingId: 'warehouse',
      });

      const nextOrders = s.orders.map((o) => {
        if (!orderIds.includes(o.id)) return o;
        if (o.fulfillmentStatus === 'NEW' || o.fulfillmentStatus === 'VERIFICATION' || o.fulfillmentStatus === 'VERIFIED' || o.fulfillmentStatus === 'WAITING FOR SUPPLIER') {
          return {
            ...o,
            fulfillmentStatus: 'SUPPLIER PROCESSING' as OrderStatus,
            statusHistory: [
              ...o.statusHistory,
              {
                id: `osh-${Date.now()}-${o.id}`,
                fromStatus: o.fulfillmentStatus,
                toStatus: 'SUPPLIER PROCESSING' as OrderStatus,
                changedBy: s.player.ownerName,
                note: `Diteruskan via ${poNumber} (${supplier.name})`,
                timestamp: now,
              },
            ],
          };
        }
        return o;
      });

      const next = {
        ...s,
        ...eventPatch,
        purchaseOrders: [newPo, ...s.purchaseOrders],
        orders: nextOrders,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Purchase Order ${poNumber} Dibuat`,
      description: `Total nilai modal ${formatIDR(totalExpected)} (+35 XP)`,
      variant: 'success',
    });
    return newPo;
  },

  updatePurchaseOrderStatus: (poId, status, actualCost, trackingNumber, courier) => {
    const state = get();
    const po = state.purchaseOrders.find((p) => p.id === poId);
    if (!po) return;
    const now = new Date().toISOString();

    set((s) => {
      const nextShipments = [...s.shipments];
      const affectedOrderIds = new Set(po.items.map((i) => i.orderId));

      if (status === 'SHIPPED' && trackingNumber) {
        for (const ordId of affectedOrderIds) {
          const ord = s.orders.find((o) => o.id === ordId);
          if (ord && !nextShipments.some((sh) => sh.orderId === ordId && sh.trackingNumber === trackingNumber)) {
            nextShipments.unshift({
              id: `ship-${Date.now()}-${ordId}`,
              businessId: s.activeBusinessId,
              shipmentNumber: `SHP-${String(nextShipments.length + 101).padStart(4, '0')}`,
              orderId: ord.id,
              orderNumber: ord.orderNumber,
              purchaseOrderId: po.id,
              supplierId: po.supplierId,
              courier: courier || ord.shippingProvider,
              trackingNumber,
              shippingCostActual: ord.shippingFeeCharged,
              status: 'IN_TRANSIT',
              shippedAt: now,
              deliveredAt: null,
            });
          }
        }
      }

      const nextPos = s.purchaseOrders.map((item) =>
        item.id === poId
          ? {
              ...item,
              status,
              totalActualCost: actualCost ?? item.totalActualCost,
              supplierConfirmedAt:
                status === 'CONFIRMED' && !item.supplierConfirmedAt ? now : item.supplierConfirmedAt,
              items:
                status === 'SHIPPED' || status === 'COMPLETED'
                  ? item.items.map((pi) => ({ ...pi, fulfilledQty: pi.quantity }))
                  : item.items,
            }
          : item
      );

      const nextOrders =
        status === 'SHIPPED'
          ? s.orders.map((o) =>
              affectedOrderIds.has(o.id)
                ? {
                    ...o,
                    fulfillmentStatus: 'SHIPPED' as OrderStatus,
                    trackingNumber: trackingNumber || o.trackingNumber,
                    shippingProvider: courier || o.shippingProvider,
                    statusHistory: [
                      ...o.statusHistory,
                      {
                        id: `osh-${Date.now()}-${o.id}`,
                        fromStatus: o.fulfillmentStatus,
                        toStatus: 'SHIPPED' as OrderStatus,
                        changedBy: s.player.ownerName,
                        note: `Resi ${trackingNumber || '-'} diinput dari ${po.poNumber}`,
                        timestamp: now,
                      },
                    ],
                  }
                : o
            )
          : s.orders;

      const eventPatch =
        status === 'SHIPPED'
          ? applyDomainEvent(s, {
              type: 'ORDER_SHIPPED',
              title: `${po.poNumber} Dikirim`,
              description: `Resi ${trackingNumber || 'tercatat'} · Armada bergerak`,
              entityId: po.id,
              xp: 30,
              eventKey: `PO_SHIPPED:${po.id}`,
              buildingId: 'delivery',
            })
          : {};

      const next = {
        ...s,
        ...eventPatch,
        purchaseOrders: nextPos,
        shipments: nextShipments,
        orders: nextOrders,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `${po.poNumber} -> ${status}`,
      description: trackingNumber ? `Resi ${trackingNumber} terhubung ke pesanan.` : undefined,
      variant: 'success',
    });
  },

  markPurchaseOrderPaid: (poId) => {
    const po = get().purchaseOrders.find((p) => p.id === poId);
    if (!po || po.isPaid) return;
    const now = new Date().toISOString();

    set((s) => {
      const amount = po.totalActualCost || po.totalExpectedCost;
      const newTx: FinanceTransaction = {
        id: `tx-${Date.now()}`,
        businessId: s.activeBusinessId,
        transactionCode: `TRX-${String(s.transactions.length + 1).padStart(4, '0')}`,
        date: now,
        category: 'PEMBAYARAN_SUPPLIER',
        description: `Pembayaran ${po.poNumber} ke ${po.supplierName}`,
        amount,
        type: 'OUTFLOW',
        relatedPoId: po.id,
        paymentMethod: 'TRANSFER_BCA',
        status: 'SETTLED',
        sourceType: 'ACTUAL',
      };
      const eventPatch = applyDomainEvent(s, {
        type: 'PAYMENT_RECORDED',
        title: `Pembayaran ${po.poNumber}`,
        description: formatIDR(amount),
        entityId: po.id,
        xp: 20,
        eventKey: `PO_PAID:${po.id}`,
        buildingId: 'finance',
      });
      const next = {
        ...s,
        ...eventPatch,
        purchaseOrders: s.purchaseOrders.map((p) => (p.id === poId ? { ...p, isPaid: true } : p)),
        transactions: [newTx, ...s.transactions],
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({ title: `Hutang ${po.poNumber} Lunas`, variant: 'success' });
  },

  recordTransaction: (input) => {
    set((s) => {
      const newTx: FinanceTransaction = {
        ...input,
        id: `tx-${Date.now()}`,
        businessId: s.activeBusinessId,
        transactionCode: `TRX-${String(s.transactions.length + 1).padStart(4, '0')}`,
      };
      const eventPatch = applyDomainEvent(s, {
        type: 'PAYMENT_RECORDED',
        title: `Transaksi: ${input.description}`,
        description: formatIDR(input.amount),
        entityId: newTx.id,
        xp: 15,
        eventKey: `TX:${newTx.id}`,
        buildingId: 'finance',
      });
      const next = {
        ...s,
        ...eventPatch,
        transactions: [newTx, ...s.transactions],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Transaksi Keuangan Tercatat', variant: 'success' });
  },

  updateChannel: (id, patch) => {
    set((s) => {
      const next = {
        ...s,
        channels: s.channels.map((ch) => (ch.id === id ? { ...ch, ...patch } : ch)),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Konfigurasi Kanal Diperbarui', variant: 'success' });
  },

  addCampaign: (input) => {
    set((s) => {
      const cmp: Campaign = {
        ...input,
        id: `cmp-${Date.now()}`,
        businessId: s.activeBusinessId,
      };
      const next = {
        ...s,
        campaigns: [cmp, ...s.campaigns],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Kampanye Pemasaran Dibuat', variant: 'success' });
  },

  toggleCampaignStatus: (id) => {
    set((s) => {
      const next = {
        ...s,
        campaigns: s.campaigns.map((c) =>
          c.id === id ? { ...c, status: c.status === 'ACTIVE' ? ('PAUSED' as const) : ('ACTIVE' as const) } : c
        ),
      };
      persistSlice(next);
      return next;
    });
  },

  addContentItem: (input) => {
    set((s) => {
      const item: ContentCalendarItem = {
        ...input,
        id: `cnt-${Date.now()}`,
        businessId: s.activeBusinessId,
      };
      const next = {
        ...s,
        contents: [item, ...s.contents],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Jadwal Konten Ditambahkan', variant: 'success' });
  },

  replyConversation: (conversationId, text) => {
    const state = get();
    const conv = state.conversations.find((c) => c.id === conversationId);
    if (!conv) return;
    const isWa = conv.channel === 'WhatsApp';
    if (isWa) {
      const partyId = conv.partyType === 'SUPPLIER' ? conv.supplierId || conv.id : conv.customerId || conv.id;
      const resolvedProvider: WhatsAppProviderId =
        conv.provider === 'whatsapp_cloud_api'
          ? 'whatsapp_cloud_api'
          : state.communicationConfig?.activeWhatsappProvider || 'fonnte';
      void get().sendCommunicationMessage({
        partyType: conv.partyType || 'CUSTOMER',
        partyId,
        partyName: conv.customerName,
        phone: conv.phone || '',
        intent: conv.partyType === 'SUPPLIER' ? 'TANYA_STATUS_PROSES' : 'KIRIM_STATUS_PESANAN',
        text,
        channel: 'whatsapp',
        provider: resolvedProvider,
        conversationId: conv.id,
        orderId: conv.relatedOrderId,
        poId: conv.relatedPoId,
      });
      return;
    }

    const mappedChannel: CommunicationChannelId =
      conv.channel === 'Instagram'
        ? 'instagram'
        : conv.channel === 'Facebook Messenger'
          ? 'facebook_messenger'
          : conv.channel === 'Email'
            ? 'email'
            : conv.channel === 'Telegram'
              ? 'telegram'
              : 'website_chat';

    const now = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        conversations: s.conversations.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                lastMessageAt: now,
                followUpStatus: 'WAITING_CUSTOMER' as const,
                messages: [
                  ...c.messages,
                  {
                    id: `msg-${Date.now()}`,
                    sender: 'AGENT' as const,
                    senderName: s.player.ownerName,
                    channel: mappedChannel,
                    text,
                    timestamp: now,
                  },
                ],
              }
            : c
        ),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: `Pesan ${conv.channel} Tercatat`,
      description: 'Tersimpan di pusat komunikasi terpadu.',
      variant: 'info',
    });
  },

  sendCommunicationMessage: async (input) => {
    const state = get();
    const commConfig = state.communicationConfig || DEFAULT_COMMUNICATION_CONFIG;
    const channel: CommunicationChannelId = input.channel || 'whatsapp';
    const provider: WhatsAppProviderId =
      input.provider || commConfig.activeWhatsappProvider || 'fonnte';
    const normalizedPhone = normalizeIndonesianPhone(
      input.phone,
      commConfig.defaultCountryCode || '62'
    );
    const now = new Date().toISOString();
    const order = input.orderId ? state.orders.find((o) => o.id === input.orderId) : undefined;

    let ok = true;
    let mode: 'LIVE' | 'SANDBOX' = 'SANDBOX';
    let gatewayMessageId = `LOC-${Date.now()}`;
    let errorReason: string | undefined;

    try {
      const resp = await fetch('/api/communication/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel,
          provider,
          recipientPhone: normalizedPhone,
          recipientName: input.partyName,
          message: input.text,
          partyType: input.partyType,
          intent: input.intent,
          orderId: input.orderId,
          relatedOrderNumber: order?.orderNumber,
          poId: input.poId,
          templatePayload: input.templateName
            ? { name: input.templateName, variables: input.templateVariables || {} }
            : undefined,
          countryCode: commConfig.defaultCountryCode || '62',
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        mode?: 'LIVE' | 'SANDBOX';
        gatewayMessageId?: string;
        detail?: string;
        message?: string;
        error?: string;
      };
      ok = Boolean(resp.ok && json.ok !== false);
      mode = json.mode || 'SANDBOX';
      if (json.gatewayMessageId) gatewayMessageId = json.gatewayMessageId;
      if (!ok) errorReason = json.detail || json.message || json.error || 'Gagal mengirim pesan via gateway';
    } catch (err) {
      // Fall back safely in offline/local preview environments
      mode = 'SANDBOX';
      errorReason = err instanceof Error ? err.message : undefined;
    }

    const labelMap: Record<WaIntentCategory, Conversation['label']> = {
      TANYA_STOK: 'Supplier Stok',
      TANYA_STATUS_PROSES: 'Supplier PO',
      KIRIM_INVOICE: 'Order & Invoice',
      KIRIM_STATUS_PESANAN: 'Order & Invoice',
      KIRIM_STATUS_STOK: 'Tanya Produk',
      KIRIM_PO: 'Supplier PO',
      MINTA_RESI: 'Cek Resi',
      KONFIRMASI_COD: 'Order & Invoice',
      MINTA_BUKTI_BAYAR: 'Order & Invoice',
      UMUM: 'Tanya Produk',
    };

    let resolvedConvId = input.conversationId || '';
    set((s) => {
      const existing = s.conversations.find(
        (c) =>
          c.id === input.conversationId ||
          (c.businessId === s.activeBusinessId &&
            c.channel === 'WhatsApp' &&
            ((input.partyType === 'SUPPLIER' && c.supplierId === input.partyId) ||
              (input.partyType === 'CUSTOMER' && c.customerId === input.partyId)))
      );

      const newMsg = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        sender: 'AGENT' as const,
        senderName: s.player.ownerName,
        channel: 'whatsapp' as const,
        provider,
        gatewayMessageId,
        deliveryStatus: ok ? ('SENT' as const) : ('FAILED' as const),
        intent: input.intent,
        relatedOrderNumber: order?.orderNumber,
        text: input.text,
        timestamp: now,
      };

      let nextConversations: Conversation[];
      if (existing) {
        resolvedConvId = existing.id;
        nextConversations = s.conversations.map((c) =>
          c.id === existing.id
            ? {
                ...c,
                phone: normalizedPhone || c.phone,
                provider,
                relatedOrderId: order?.id || c.relatedOrderId,
                relatedOrderNumber: order?.orderNumber || c.relatedOrderNumber,
                relatedPoId: input.poId || c.relatedPoId,
                label: labelMap[input.intent] || c.label,
                lastMessageAt: now,
                followUpStatus: 'WAITING_CUSTOMER' as const,
                messages: [...c.messages, newMsg],
              }
            : c
        );
      } else {
        resolvedConvId = `conv-${Date.now()}`;
        const created: Conversation = {
          id: resolvedConvId,
          businessId: s.activeBusinessId,
          partyType: input.partyType,
          customerId: input.partyType === 'CUSTOMER' ? input.partyId : '',
          supplierId: input.partyType === 'SUPPLIER' ? input.partyId : undefined,
          customerName: input.partyName,
          phone: normalizedPhone,
          channel: 'WhatsApp',
          provider,
          relatedOrderId: order?.id,
          relatedOrderNumber: order?.orderNumber,
          relatedPoId: input.poId,
          label: labelMap[input.intent] || 'Order & Invoice',
          priority: input.partyType === 'SUPPLIER' ? 'HIGH' : 'MEDIUM',
          assignedTo: s.player.ownerName,
          followUpStatus: 'WAITING_CUSTOMER',
          lastMessageAt: now,
          messages: [newMsg],
        };
        nextConversations = [created, ...s.conversations];
      }

      const logEntry: CommunicationDispatchLog = {
        id: `comlog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        businessId: s.activeBusinessId,
        direction: 'OUTBOUND',
        channel,
        provider,
        partyType: input.partyType,
        partyId: input.partyId,
        partyName: input.partyName,
        recipientPhone: normalizedPhone,
        intent: input.intent,
        relatedOrderId: order?.id,
        relatedOrderNumber: order?.orderNumber,
        relatedPoId: input.poId,
        messagePreview: input.text.slice(0, 140),
        status: ok ? 'SENT' : 'FAILED',
        mode,
        gatewayMessageId,
        errorDetail: errorReason,
        timestamp: now,
      };

      const nextOrders = order
        ? s.orders.map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  operationalLogs: [
                    {
                      id: `op-${Date.now()}-wa`,
                      stage: o.fulfillmentStatus,
                      actionCode: `WA_${input.intent}`,
                      label: `Kirim WA (${provider === 'fonnte' ? 'Fonnte' : 'WA Cloud'}) · ${input.intent}`,
                      actor: s.player.ownerName,
                      timestamp: now,
                      detail: `Ke ${input.partyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli'} ${input.partyName} (${normalizedPhone}) [${mode}] · ${gatewayMessageId}`,
                      channel: 'whatsapp' as const,
                      provider,
                      targetParty: input.partyType,
                    },
                    ...(o.operationalLogs || []),
                  ].slice(0, 30),
                }
              : o
          )
        : s.orders;

      const next = {
        ...s,
        conversations: nextConversations,
        communicationLogs: [logEntry, ...(s.communicationLogs || [])].slice(0, 80),
        orders: nextOrders,
        selectedConversationId: resolvedConvId,
      };
      persistSlice(next);
      return next;
    });

    // Supplier stock inquiries MUST wait for supplier response instead of auto-verifying
    if (ok && order && (input.intent === 'TANYA_STOK' || input.markWaVerification === 'SUPPLIER_STOCK')) {
      set((s) => {
        const next = {
          ...s,
          orders: s.orders.map((o) => {
            if (o.id !== order.id) return o;
            const nextEvidence = { ...(o.verificationEvidence || {}) };
            delete nextEvidence.supplier_stock;
            return {
              ...o,
              stockCheckStatus: 'WAITING_SUPPLIER' as const,
              stockCheckRequestedAt: now,
              stockCheckAvailableQty: undefined,
              stockCheckSummary: `Menunggu respons cek stok dari ${input.partyName} via WhatsApp (${gatewayMessageId}).`,
              verificationEvidence: nextEvidence,
              verificationChecklist: deriveChecklistFromEvidenceMap(nextEvidence),
            };
          }),
        };
        persistSlice(next);
        return next;
      });

      get().pushToast({
        title: `Cek Stok Terkirim ke ${input.partyName}`,
        description: `Status pesanan menunggu balasan supplier (${mode}). AI Agent siap mendeteksi Ready/Kosong otomatis.`,
        variant: 'info',
      });
    } else if (ok && order && input.markWaVerification === 'COD_CONFIRM') {
      get().updateOrderPaymentValidation(order.id, {
        codVerified: true,
        markPaymentCheckDone: true,
        paymentReference: gatewayMessageId,
        note: `Konfirmasi COD dikirim ke ${input.partyName} via WhatsApp (${gatewayMessageId})`,
      });
    } else {
      get().pushToast({
        title: ok
          ? `WhatsApp Terkirim (${provider === 'fonnte' ? 'Fonnte' : 'WA Cloud'} · ${mode})`
          : 'Gagal Mengirim WhatsApp',
        description: ok
          ? `Kepada ${input.partyName} (${normalizedPhone})`
          : errorReason || 'Periksa konfigurasi gateway pada tab Gateway & Channel.',
        variant: ok ? 'success' : 'error',
      });
    }

    return { ok, mode, gatewayMessageId, conversationId: resolvedConvId };
  },

  simulateOrIngestInboundMessage: async (input) => {
    const state = get();
    const now = new Date().toISOString();
    const provider =
      input.provider || state.communicationConfig?.activeWhatsappProvider || 'fonnte';
    const normalizedPhone = normalizeIndonesianPhone(
      input.phone,
      state.communicationConfig?.defaultCountryCode || '62'
    );

    const existingConv = state.conversations.find(
      (c) =>
        c.id === input.conversationId ||
        (c.businessId === state.activeBusinessId &&
          ((input.partyId &&
            ((input.partyType === 'SUPPLIER' && c.supplierId === input.partyId) ||
              (input.partyType === 'CUSTOMER' && c.customerId === input.partyId))) ||
            normalizeIndonesianPhone(c.phone || '') === normalizedPhone))
    );

    const resolvedConvId = existingConv?.id || `conv-${Date.now()}`;
    const resolvedOrderId = input.orderId || existingConv?.relatedOrderId;
    const linkedOrder = resolvedOrderId
      ? state.orders.find((o) => o.id === resolvedOrderId)
      : state.orders.find(
          (o) =>
            o.businessId === state.activeBusinessId &&
            ((input.partyType === 'CUSTOMER' && input.partyId && o.customerId === input.partyId) ||
              (input.partyType === 'SUPPLIER' &&
                input.partyId &&
                o.items.some((i) => i.supplierId === input.partyId))) &&
            o.fulfillmentStatus !== 'COMPLETED' &&
            o.fulfillmentStatus !== 'CANCELLED'
        );

    const inboundGatewayId = input.gatewayMessageId || `INB-${Date.now()}`;

    set((s) => {
      const targetConv = s.conversations.find((c) => c.id === resolvedConvId);

      const inboundMsg = {
        id: `msg-in-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        sender: input.partyType === 'SUPPLIER' ? ('SUPPLIER' as const) : ('CUSTOMER' as const),
        senderName: input.senderName,
        channel: 'whatsapp' as const,
        provider,
        gatewayMessageId: inboundGatewayId,
        deliveryStatus: 'DELIVERED' as const,
        intent: input.intent,
        relatedOrderNumber: linkedOrder?.orderNumber || targetConv?.relatedOrderNumber,
        text: input.text,
        timestamp: now,
      };

      const nextConvs = targetConv
        ? s.conversations.map((c) =>
            c.id === targetConv.id
              ? {
                  ...c,
                  relatedOrderId: linkedOrder?.id || c.relatedOrderId,
                  relatedOrderNumber: linkedOrder?.orderNumber || c.relatedOrderNumber,
                  lastMessageAt: now,
                  followUpStatus: 'OPEN' as const,
                  messages: [...c.messages, inboundMsg],
                }
              : c
          )
        : [
            {
              id: resolvedConvId,
              businessId: s.activeBusinessId,
              partyType: input.partyType,
              customerId: input.partyType === 'CUSTOMER' ? input.partyId || '' : '',
              supplierId: input.partyType === 'SUPPLIER' ? input.partyId : undefined,
              customerName: input.senderName,
              phone: normalizedPhone,
              channel: 'WhatsApp' as const,
              provider,
              relatedOrderId: linkedOrder?.id,
              relatedOrderNumber: linkedOrder?.orderNumber,
              label: (input.partyType === 'SUPPLIER' ? 'Supplier Stok' : 'Order & Invoice') as Conversation['label'],
              priority: 'HIGH' as const,
              assignedTo: s.player.ownerName,
              followUpStatus: 'OPEN' as const,
              lastMessageAt: now,
              messages: [inboundMsg],
            },
            ...s.conversations,
          ];

      const inLog: CommunicationDispatchLog = {
        id: `comlog-in-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        businessId: s.activeBusinessId,
        direction: 'INBOUND',
        channel: 'whatsapp',
        provider,
        partyType: input.partyType,
        partyId: input.partyId || targetConv?.supplierId || targetConv?.customerId || 'inbound',
        partyName: input.senderName,
        recipientPhone: normalizedPhone,
        intent: input.intent || 'UMUM',
        relatedOrderId: linkedOrder?.id || targetConv?.relatedOrderId,
        relatedOrderNumber: linkedOrder?.orderNumber || targetConv?.relatedOrderNumber,
        messagePreview: input.text.slice(0, 140),
        status: 'RECEIVED',
        mode: 'SANDBOX',
        gatewayMessageId: inboundGatewayId,
        timestamp: now,
      };

      const next = {
        ...s,
        conversations: nextConvs,
        communicationLogs: [inLog, ...(s.communicationLogs || [])].slice(0, 80),
        selectedConversationId: resolvedConvId,
      };
      persistSlice(next);
      return next;
    });

    const aiConfig = get().aiAgentConfig || DEFAULT_AI_CHAT_AGENT_CONFIG;
    const aiActive = isConversationAiActive(aiConfig, resolvedConvId);

    if (!aiActive) {
      get().pushToast({
        title: `Pesan Masuk (${input.partyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli'})`,
        description: `Agen AI nonaktif — perlu respons & tindak lanjut manual untuk ${input.senderName}.`,
        variant: 'info',
      });
      return null;
    }

    const orderForAi = linkedOrder ? get().orders.find((o) => o.id === linkedOrder.id) : undefined;
    const productName = orderForAi?.items[0]?.productName;
    let engineUsed: 'GEMINI_AI' | 'RULE_ENGINE' = 'RULE_ENGINE';
    let result: AiChatClassificationResult = classifyInboundMessageDeterministic({
      text: input.text,
      partyType: input.partyType,
      partyName: input.senderName,
      order: orderForAi,
      productName,
    });

    if (get().serverAiAvailable && aiConfig.preferredEngine !== 'RULE_ENGINE') {
      try {
        const resp = await fetch('/api/ai/agent-process', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: input.text,
            partyType: input.partyType,
            partyName: input.senderName,
            orderContext: orderForAi
              ? {
                  orderNumber: orderForAi.orderNumber,
                  fulfillmentStatus: orderForAi.fulfillmentStatus,
                  paymentStatus: orderForAi.paymentStatus,
                  paymentMethod: orderForAi.paymentMethod,
                  totalOrderValue: orderForAi.totalOrderValue,
                  shippingProvider: orderForAi.shippingProvider,
                  trackingNumber: orderForAi.trackingNumber,
                  items: orderForAi.items.map((i) => ({
                    name: i.productName,
                    variant: i.variantName,
                    quantity: i.quantity,
                  })),
                }
              : undefined,
          }),
        });
        if (resp.ok) {
          const gem = (await resp.json()) as Partial<AiChatClassificationResult>;
          if (gem.detectedIntent && gem.suggestedAutoReply) {
            engineUsed = 'GEMINI_AI';
            result = {
              ...result,
              ...gem,
              plannedActions: result.plannedActions,
            };
          }
        }
      } catch {
        // Keep deterministic classification result cleanly
      }
    }

    const actionsTaken: string[] = [];
    const orderIdTarget = orderForAi?.id;
    const aiTime = new Date().toISOString();

    if (orderIdTarget) {
      // 1. Customer Payment Confirmation -> Mark Claimed, Requires Manual Admin Confirmation
      if (result.markPaymentClaimPendingAdmin && aiConfig.autoProcessPaymentClaim) {
        set((s) => {
          const nextOrders = s.orders.map((o) =>
            o.id === orderIdTarget
              ? {
                  ...o,
                  paymentStatus: o.paymentStatus === 'UNPAID' ? ('PENDING' as const) : o.paymentStatus,
                  paymentClaimStatus: 'CLAIMED_PENDING_ADMIN' as const,
                  paymentClaimedAt: aiTime,
                  paymentClaimNote:
                    result.paymentClaimNote || `Klaim pembayaran chat: "${input.text.slice(0, 120)}"`,
                  statusHistory: [
                    ...o.statusHistory,
                    {
                      id: `osh-${Date.now()}-claim`,
                      fromStatus: o.fulfillmentStatus,
                      toStatus: o.fulfillmentStatus,
                      changedBy: 'Agen AI Chat',
                      note: 'Pelanggan mengklaim sudah membayar via chat — menunggu konfirmasi manual Admin',
                      timestamp: aiTime,
                    },
                  ],
                  operationalLogs: [
                    {
                      id: `op-${Date.now()}-claim`,
                      stage: o.fulfillmentStatus,
                      actionCode: 'AI_PAYMENT_CLAIM',
                      label: 'Klaim Pembayaran Terdeteksi Agen AI (Butuh Konfirmasi Admin)',
                      actor: 'Agen AI Chat',
                      timestamp: aiTime,
                      detail: `"${input.text.slice(0, 120)}"`,
                    },
                    ...(o.operationalLogs || []),
                  ].slice(0, 30),
                }
              : o
          );
          const next = {
            ...s,
            orders: nextOrders,
            notifications: [
              {
                id: `notif-${Date.now()}-payclaim`,
                title: `Konfirmasi Pembayaran Masuk (${orderForAi?.orderNumber})`,
                message: `${input.senderName} mengirim konfirmasi transfer. Wajib cek mutasi & konfirmasi manual oleh Admin.`,
                timestamp: aiTime,
                read: false,
                module: 'payment-validation' as NavPage,
              },
              ...s.notifications,
            ].slice(0, 40),
          };
          persistSlice(next);
          return next;
        });
        actionsTaken.push(
          `Order ${orderForAi?.orderNumber} ditandai KLAIM SUDAH DIBAYAR (Menunggu Konfirmasi Admin)`
        );
      }

      // 2. Customer COD Ready
      if (result.markCodReady && aiConfig.autoApplyCodConfirm) {
        get().updateOrderPaymentValidation(orderIdTarget, {
          codVerified: true,
          markPaymentCheckDone: true,
          paymentReference: inboundGatewayId,
          note: `Agen AI mendeteksi konfirmasi COD dari ${input.senderName}: "${input.text.slice(0, 60)}"`,
        });
        actionsTaken.push(`Konfirmasi COD (SIAP TERIMA) pada ${orderForAi?.orderNumber} disahkan`);
      }

      // 3. Supplier Stock Response Detection
      if (input.partyType === 'SUPPLIER' && aiConfig.autoParseSupplierStock) {
        if (result.supplierStockOutcome === 'READY') {
          set((s) => {
            const next = {
              ...s,
              orders: s.orders.map((o) =>
                o.id === orderIdTarget
                  ? {
                      ...o,
                      stockCheckStatus: 'STOCK_READY' as const,
                      stockCheckRespondedAt: aiTime,
                      stockCheckAvailableQty: result.supplierAvailableQty,
                      stockCheckSummary: result.summary,
                    }
                  : o
              ),
            };
            persistSlice(next);
            return next;
          });
          get().executeVerificationProcess(orderIdTarget, 'supplier_stock', {
            explicitMethod: 'WA_SUPPLIER_STOCK',
            explicitEvidenceRef: inboundGatewayId,
            explicitSummary: `AI mendeteksi balasan READY dari ${input.senderName}: "${input.text.slice(0, 70)}"`,
          });
          actionsTaken.push(`Stok ${orderForAi?.orderNumber} terdeteksi READY & terverifikasi`);
        } else if (
          result.supplierStockOutcome === 'EMPTY' ||
          result.supplierStockOutcome === 'PARTIAL'
        ) {
          const nextStockState =
            result.supplierStockOutcome === 'EMPTY'
              ? ('STOCK_EMPTY' as const)
              : ('STOCK_PARTIAL' as const);

          set((s) => {
            const next = {
              ...s,
              orders: s.orders.map((o) => {
                if (o.id !== orderIdTarget) return o;
                const nextEvidence = { ...(o.verificationEvidence || {}) };
                delete nextEvidence.supplier_stock;
                return {
                  ...o,
                  stockCheckStatus: nextStockState,
                  stockCheckRespondedAt: aiTime,
                  stockCheckAvailableQty: result.supplierAvailableQty ?? 0,
                  stockCheckSummary: result.summary,
                  verificationEvidence: nextEvidence,
                  verificationChecklist: deriveChecklistFromEvidenceMap(nextEvidence),
                  statusHistory: [
                    ...o.statusHistory,
                    {
                      id: `osh-${Date.now()}-stk`,
                      fromStatus: o.fulfillmentStatus,
                      toStatus: o.fulfillmentStatus,
                      changedBy: 'Agen AI Chat',
                      note: result.summary,
                      timestamp: aiTime,
                    },
                  ],
                  operationalLogs: [
                    {
                      id: `op-${Date.now()}-stk`,
                      stage: o.fulfillmentStatus,
                      actionCode:
                        nextStockState === 'STOCK_EMPTY' ? 'AI_STOCK_EMPTY' : 'AI_STOCK_PARTIAL',
                      label:
                        nextStockState === 'STOCK_EMPTY'
                          ? 'AI Deteksi Stok Supplier KOSONG (PO Ditahan)'
                          : 'AI Deteksi Stok Supplier PARSIAL',
                      actor: 'Agen AI Chat',
                      timestamp: aiTime,
                      detail: `${input.senderName}: "${input.text.slice(0, 100)}"`,
                    },
                    ...(o.operationalLogs || []),
                  ].slice(0, 30),
                };
              }),
              notifications: [
                {
                  id: `notif-${Date.now()}-stk`,
                  title:
                    nextStockState === 'STOCK_EMPTY'
                      ? `Stok Kosong: ${orderForAi?.orderNumber}`
                      : `Stok Terbatas: ${orderForAi?.orderNumber}`,
                  message: `${input.senderName} membalas stok tidak cukup. Buka Wizard Pesanan untuk alih supplier cadangan atau hubungi pembeli.`,
                  timestamp: aiTime,
                  read: false,
                  module: 'orders' as NavPage,
                },
                ...s.notifications,
              ].slice(0, 40),
            };
            persistSlice(next);
            return next;
          });
          actionsTaken.push(
            nextStockState === 'STOCK_EMPTY'
              ? `PO ${orderForAi?.orderNumber} DITAHAN — stok supplier KOSONG`
              : `PO ${orderForAi?.orderNumber} DITAHAN — stok supplier hanya ${result.supplierAvailableQty ?? 0}`
          );
        }
      }

      // 4. Supplier Tracking Number Extraction
      if (
        input.partyType === 'SUPPLIER' &&
        result.extractedTrackingNumber &&
        aiConfig.autoExtractTrackingNumber
      ) {
        get().updateOrderLogistics(orderIdTarget, {
          trackingNumber: result.extractedTrackingNumber,
        });
        actionsTaken.push(
          `Resi ${result.extractedTrackingNumber} otomatis tersimpan ke ${orderForAi?.orderNumber}`
        );
      }

      // 5. Supplier PO Confirmed
      if (input.partyType === 'SUPPLIER' && result.markPoConfirmed) {
        set((s) => {
          const nextPos = s.purchaseOrders.map((po) =>
            po.items.some((i) => i.orderId === orderIdTarget) && !po.supplierConfirmedAt
              ? { ...po, supplierConfirmedAt: aiTime }
              : po
          );
          const next = { ...s, purchaseOrders: nextPos };
          persistSlice(next);
          return next;
        });
        actionsTaken.push(`Konfirmasi PO supplier dicatat pada ${orderForAi?.orderNumber}`);
      }
    }

    // Auto-reply if configured for this party type
    const shouldAutoReply =
      (input.partyType === 'CUSTOMER' && aiConfig.autoReplyCustomer) ||
      (input.partyType === 'SUPPLIER' && aiConfig.autoReplySupplier);

    let autoReplySent: string | undefined;
    if (shouldAutoReply && result.suggestedAutoReply) {
      autoReplySent = result.suggestedAutoReply;
      const replyId = `msg-ai-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

      // Dispatch via backend communication route asynchronously if available (non-blocking)
      fetch('/api/communication/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: 'whatsapp',
          provider,
          recipientPhone: normalizedPhone,
          recipientName: input.senderName,
          message: autoReplySent,
          intent: 'UMUM',
          relatedOrderNumber: orderForAi?.orderNumber,
        }),
      }).catch(() => undefined);

      set((s) => {
        const aiMsg = {
          id: replyId,
          sender: 'AGENT' as const,
          senderName: `Agen AI (${engineUsed === 'GEMINI_AI' ? 'Gemini' : 'Auto-Flow'})`,
          channel: 'whatsapp' as const,
          provider,
          gatewayMessageId: `AI-${Date.now().toString().slice(-6)}`,
          deliveryStatus: 'SENT' as const,
          relatedOrderNumber: orderForAi?.orderNumber,
          handledByAi: true,
          aiIntent: result.detectedIntent,
          aiConfidence: result.confidence,
          text: autoReplySent!,
          timestamp: aiTime,
        };
        const outLog: CommunicationDispatchLog = {
          id: `comlog-ai-${Date.now()}`,
          businessId: s.activeBusinessId,
          direction: 'OUTBOUND',
          channel: 'whatsapp',
          provider,
          partyType: input.partyType,
          partyId: input.partyId || resolvedConvId,
          partyName: input.senderName,
          recipientPhone: normalizedPhone,
          intent: 'UMUM',
          relatedOrderId: orderIdTarget,
          relatedOrderNumber: orderForAi?.orderNumber,
          messagePreview: autoReplySent!.slice(0, 140),
          status: 'SENT',
          mode: 'SANDBOX',
          gatewayMessageId: aiMsg.gatewayMessageId!,
          timestamp: aiTime,
        };
        const next = {
          ...s,
          conversations: s.conversations.map((c) =>
            c.id === resolvedConvId
              ? {
                  ...c,
                  lastMessageAt: aiTime,
                  followUpStatus: result.requiresAdminConfirm
                    ? ('OPEN' as const)
                    : ('WAITING_CUSTOMER' as const),
                  priority: result.requiresAdminConfirm ? ('HIGH' as const) : c.priority,
                  messages: [...c.messages, aiMsg],
                }
              : c
          ),
          communicationLogs: [outLog, ...(s.communicationLogs || [])].slice(0, 80),
        };
        persistSlice(next);
        return next;
      });
    }

    const aiLog: AiAgentExecutionLog = {
      id: `ailog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId: get().activeBusinessId,
      timestamp: aiTime,
      conversationId: resolvedConvId,
      partyType: input.partyType,
      partyName: input.senderName,
      relatedOrderId: orderIdTarget,
      relatedOrderNumber: orderForAi?.orderNumber,
      inboundText: input.text,
      detectedIntent: result.detectedIntent,
      confidence: result.confidence,
      engine: engineUsed,
      actionsTaken: actionsTaken.length > 0 ? actionsTaken : result.plannedActions,
      autoReplySent,
      requiresAdminConfirm: result.requiresAdminConfirm,
      adminConfirmResolved: false,
    };

    set((s) => {
      const next = {
        ...s,
        aiAgentLogs: [aiLog, ...(s.aiAgentLogs || [])].slice(0, 60),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Agen AI Memproses Chat (${result.detectedIntent})`,
      description: result.summary,
      variant: result.requiresAdminConfirm ? 'warning' : 'success',
    });

    return aiLog;
  },

  syncInboundWebhooks: async () => {
    try {
      const resp = await fetch('/api/communication/inbound');
      if (!resp.ok) return 0;
      const data = (await resp.json()) as {
        items?: Array<{
          id: string;
          provider: WhatsAppProviderId;
          senderPhone?: string;
          from?: string;
          senderName: string;
          text: string;
          timestamp?: string;
          receivedAt?: string;
        }>;
        events?: Array<{
          id: string;
          provider: WhatsAppProviderId;
          senderPhone?: string;
          from?: string;
          senderName: string;
          text: string;
          timestamp?: string;
          receivedAt?: string;
        }>;
      };
      const events = data.items || data.events || [];
      if (events.length === 0) return 0;

      const state = get();
      const seenIds = new Set(
        (state.communicationLogs || []).map((l) => l.gatewayMessageId).filter(Boolean)
      );
      let added = 0;

      for (const ev of events) {
        if (seenIds.has(ev.id)) continue;
        const rawPhone = ev.senderPhone || ev.from || '';
        const phoneNorm = normalizeIndonesianPhone(rawPhone);
        const matchedSupplier = state.suppliers.find(
          (sup) => normalizeIndonesianPhone(sup.whatsapp) === phoneNorm
        );
        const matchedCustomer = state.customers.find(
          (cust) => normalizeIndonesianPhone(cust.whatsapp || cust.phone) === phoneNorm
        );
        get().simulateOrIngestInboundMessage({
          partyType: matchedSupplier ? 'SUPPLIER' : 'CUSTOMER',
          partyId: matchedSupplier?.id || matchedCustomer?.id,
          senderName: matchedSupplier?.name || matchedCustomer?.name || ev.senderName || rawPhone,
          phone: phoneNorm,
          text: ev.text,
          provider: ev.provider,
          gatewayMessageId: ev.id,
        });
        added++;
      }
      return added;
    } catch {
      return 0;
    }
  },

  startOrOpenPartyConversation: (input) => {
    const state = get();
    const isSup = input.partyType === 'SUPPLIER';
    const supplier = isSup ? state.suppliers.find((s) => s.id === input.partyId) : undefined;
    const customer = !isSup ? state.customers.find((c) => c.id === input.partyId) : undefined;
    const order = input.orderId ? state.orders.find((o) => o.id === input.orderId) : undefined;

    const existing = state.conversations.find(
      (c) =>
        c.businessId === state.activeBusinessId &&
        c.channel === 'WhatsApp' &&
        ((isSup && c.supplierId === input.partyId) || (!isSup && c.customerId === input.partyId))
    );

    if (existing) {
      set({
        selectedConversationId: existing.id,
        ...(input.navigateToInbox ? { activePage: 'inbox' as const } : {}),
      });
      return existing.id;
    }

    const convId = `conv-${Date.now()}`;
    const now = new Date().toISOString();
    const phone = normalizeIndonesianPhone(
      supplier?.whatsapp || customer?.whatsapp || customer?.phone || '',
      state.communicationConfig?.defaultCountryCode || '62'
    );
    const created: Conversation = {
      id: convId,
      businessId: state.activeBusinessId,
      partyType: input.partyType,
      supplierId: isSup ? input.partyId : undefined,
      customerId: !isSup ? input.partyId : '',
      customerName: supplier
        ? `${supplier.name} (${supplier.contactPerson})`
        : customer?.name || 'Kontak Baru',
      phone,
      channel: 'WhatsApp',
      provider: state.communicationConfig?.activeWhatsappProvider || 'fonnte',
      relatedOrderId: order?.id,
      relatedOrderNumber: order?.orderNumber,
      relatedPoId: input.poId,
      label: input.label || (isSup ? 'Supplier Stok' : 'Order & Invoice'),
      priority: isSup ? 'HIGH' : 'MEDIUM',
      assignedTo: state.player.ownerName,
      followUpStatus: 'OPEN',
      lastMessageAt: now,
      messages: [],
    };

    set((s) => {
      const next = {
        ...s,
        conversations: [created, ...s.conversations],
        selectedConversationId: convId,
        ...(input.navigateToInbox ? { activePage: 'inbox' as const } : {}),
      };
      persistSlice(next);
      return next;
    });
    return convId;
  },

  updateCommunicationConfig: (patch) => {
    set((s) => {
      const next = {
        ...s,
        communicationConfig: {
          ...DEFAULT_COMMUNICATION_CONFIG,
          ...(s.communicationConfig || {}),
          ...patch,
        },
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Konfigurasi Gateway Komunikasi Disimpan',
      variant: 'success',
    });
  },

  updateAiAgentConfig: (patch) => {
    set((s) => {
      const next = {
        ...s,
        aiAgentConfig: {
          ...DEFAULT_AI_CHAT_AGENT_CONFIG,
          ...(s.aiAgentConfig || {}),
          ...patch,
        },
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Konfigurasi Agen AI Chat Diperbarui',
      variant: 'info',
    });
  },

  toggleAiAgentGlobal: (enabled) => {
    const current = get().aiAgentConfig || DEFAULT_AI_CHAT_AGENT_CONFIG;
    const nextEnabled = enabled !== undefined ? enabled : !current.enabled;
    set((s) => {
      const next = {
        ...s,
        aiAgentConfig: {
          ...DEFAULT_AI_CHAT_AGENT_CONFIG,
          ...(s.aiAgentConfig || {}),
          enabled: nextEnabled,
        },
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: nextEnabled ? 'Agen AI Chat Diaktifkan' : 'Agen AI Chat Dinonaktifkan',
      description: nextEnabled
        ? 'Chat pelanggan & supplier akan diproses otomatis oleh Agen AI.'
        : 'Seluruh chat masuk kini menunggu balasan & proses manual admin.',
      variant: nextEnabled ? 'success' : 'warning',
    });
  },

  toggleConversationAi: (conversationId) => {
    const current = get().aiAgentConfig || DEFAULT_AI_CHAT_AGENT_CONFIG;
    const disabledList = current.disabledConversationIds || [];
    const isCurrentlyDisabled = disabledList.includes(conversationId);
    const nextDisabled = isCurrentlyDisabled
      ? disabledList.filter((id) => id !== conversationId)
      : [...disabledList, conversationId];

    set((s) => {
      const next = {
        ...s,
        aiAgentConfig: {
          ...DEFAULT_AI_CHAT_AGENT_CONFIG,
          ...(s.aiAgentConfig || {}),
          disabledConversationIds: nextDisabled,
        },
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: isCurrentlyDisabled
        ? 'Agen AI Aktif untuk Percakapan Ini'
        : 'Agen AI Dijeda untuk Percakapan Ini',
      variant: 'info',
    });
  },

  updateConversationMeta: (conversationId, patch) => {
    set((s) => {
      const next = {
        ...s,
        conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, ...patch } : c)),
      };
      persistSlice(next);
      return next;
    });
  },

  addTask: (input) => {
    set((s) => {
      const t: TeamTask = {
        ...input,
        id: `tsk-${Date.now()}`,
        businessId: s.activeBusinessId,
      };
      const next = {
        ...s,
        tasks: [t, ...s.tasks],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Tugas Tim Ditambahkan', variant: 'success' });
  },

  updateTaskStatus: (taskId, status) => {
    set((s) => {
      const next = {
        ...s,
        tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, status } : t)),
      };
      persistSlice(next);
      return next;
    });
  },

  updateWorldConfig: (patch) => {
    set((s) => {
      const next = {
        ...s,
        world: { ...s.world, ...patch },
      };
      persistSlice(next);
      return next;
    });
  },

  updateBusinessSettings: (patch) => {
    set((s) => {
      const next = {
        ...s,
        businesses: s.businesses.map((b) =>
          b.id === s.activeBusinessId ? { ...b, ...patch } : b
        ),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Pengaturan Bisnis Disimpan', variant: 'success' });
  },

  appendAiMessage: (msg) => {
    set((s) => {
      const next = {
        ...s,
        aiMessages: [...s.aiMessages, msg],
      };
      persistSlice(next);
      return next;
    });
  },

  markAiActionExecuted: (msgId) => {
    set((s) => {
      const next = {
        ...s,
        aiMessages: s.aiMessages.map((m) =>
          m.id === msgId && m.suggestedAction
            ? { ...m, suggestedAction: { ...m.suggestedAction, executed: true } }
            : m
        ),
      };
      persistSlice(next);
      return next;
    });
  },

  resetDemoData: () => {
    repository.clear();
    const fresh = createSeedData();
    repository.save(fresh);
    set((s) => ({
      ...s,
      ...fresh,
      selectedSupplierId: null,
      selectedOrderId: null,
      selectedCustomerId: null,
      selectedPoId: null,
      active3DPulse: null,
    }));
    get().pushToast({
      title: 'Data Demo Direset',
      description: 'Seluruh data awal Indonesia telah dipulihkan.',
      variant: 'info',
    });
  },
}));
