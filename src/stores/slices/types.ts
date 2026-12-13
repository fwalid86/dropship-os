import {
  AiAgentExecutionLog,
  AiChatAgentConfig,
  AiChatMessage,
  ApprovalRequest,
  ApprovalRequestType,
  AuditEntityType,
  BuildingId,
  Business,
  Campaign,
  CommunicationChannelId,
  CommunicationGatewayConfig,
  CommunicationPartyType,
  ContentCalendarItem,
  Conversation,
  CreateOrderLineInput,
  Customer,
  DropshipStateData,
  ExtensionScrapeItem,
  ExtensionScrapeStatus,
  FinanceTransaction,
  ForwardedMessageOrigin,
  MarketingApiLog,
  MarketingApiProviderId,
  MarketingConnectionSummary,
  MarketplaceConnectionSummary,
  MarketplaceInboundOrderPayload,
  MarketplaceProviderId,
  MarketplaceSettlementRecord,
  MarketplaceSkuMapping,
  MarketplaceSyncLog,
  MutationReconciliationMatch,
  NavPage,
  Order,
  OrderOperationalActionRecord,
  OrderPaymentMethod,
  OrderRajaOngkirCheck,
  OrderStatus,
  OutboxMessageItem,
  PaymentAutomationRuleConfig,
  PaymentAutomationRunLog,
  Product,
  ProductResearchAiAnalysis,
  ProductResearchItem,
  PurchaseOrder,
  RtsResolutionInput,
  SalesChannel,
  SampleTestLog,
  SocialPublishPlatform,
  Supplier,
  SupplierCandidate,
  TeamRole,
  TeamTask,
  ToastMessage,
  VerificationCheckKey,
  VerificationExecutionMethod,
  WaIntentCategory,
  WaybillTrackingResult,
  WhatsAppProviderId,
  WorldConfiguration,
} from '../../types/domain';
import { BusinessUnitInput } from '../../utils/businessUnit';
import { StageStepControlType } from '../../utils/orderOperationalControl';
import { EnqueueOutboxInput } from '../../utils/outboxEngine';
import { VerificationProcessKey } from '../../utils/paymentValidationAutomation';

export interface AppUiState {
  activePage: NavPage;
  flowchartMode: 'growth' | 'operations';
  selectedSupplierId: string | null;
  selectedOrderId: string | null;
  selectedProgressOrderId: string | null;
  selectedLabelOrderId: string | null;
  selectedCustomerId: string | null;
  selectedPoId: string | null;
  selectedHubSupplierId: string;
  selectedConversationId: string | null;
  activeRole: TeamRole;
  activeOperatorName: string;
  firebaseUserInfo: {
    uid: string;
    email: string;
    displayName: string;
    photoURL?: string;
  } | null;
  firebaseWorkspaceId: string | null;
  firebaseSyncStatus: 'OFFLINE' | 'SYNCING' | 'SYNCED' | 'ERROR';
  firebaseLastSyncedAt: string | null;
  serverAiAvailable: boolean;
  theme: 'dark' | 'light';
  uxMode: 'simple' | 'advanced';
  sidebarCollapsed: boolean;
  commandPaletteOpen: boolean;
  quickCreateOrderOpen: boolean;
  createBusinessOpen: boolean;
  toasts: ToastMessage[];
  active3DPulse: { buildingId: BuildingId; label: string; timestamp: number } | null;
  openWaSessionState: {
    sessionId: string;
    status: string;
    qrDataUrl?: string;
    detail?: string;
    realtimeConnected: boolean;
    updatedAt?: string;
  } | null;
  marketplaceConnections: MarketplaceConnectionSummary[];
  marketingConnections: MarketingConnectionSummary[];
}

export interface AppStore extends DropshipStateData, AppUiState {
  setActivePage: (page: NavPage) => void;
  setFlowchartMode: (mode: 'growth' | 'operations') => void;
  setSelectedSupplierId: (id: string | null) => void;
  setSelectedOrderId: (id: string | null) => void;
  setSelectedProgressOrderId: (id: string | null) => void;
  setSelectedLabelOrderId: (id: string | null) => void;
  setSelectedCustomerId: (id: string | null) => void;
  setSelectedPoId: (id: string | null) => void;
  setSelectedHubSupplierId: (supplierId: string) => void;
  setSelectedConversationId: (id: string | null) => void;
  switchActiveRole: (role: TeamRole, operatorName?: string) => void;
  setFirebaseSessionState: (patch: {
    firebaseUserInfo?: AppUiState['firebaseUserInfo'];
    firebaseWorkspaceId?: string | null;
    firebaseSyncStatus?: AppUiState['firebaseSyncStatus'];
    firebaseLastSyncedAt?: string | null;
  }) => void;
  hydrateFromCloudData: (data: Partial<DropshipStateData>) => void;
  setServerAiAvailable: (available: boolean) => void;
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
  setUxMode: (mode: 'simple' | 'advanced') => void;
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
  addCustomer: (input: Omit<Customer, 'id' | 'businessId' | 'createdAt'>) => Customer;
  updateCustomer: (id: string, patch: Partial<Customer>) => void;
  addCustomerNote: (customerId: string, content: string, type: 'NOTE' | 'COMPLAINT' | 'FOLLOW_UP') => void;

  // Order Lifecycle
  createOrder: (input: {
    customerId: string;
    channelId: string;
    productId?: string;
    variantId?: string;
    supplierId?: string;
    quantity?: number;
    items?: CreateOrderLineInput[];
    discount?: number;
    shippingFeeCharged: number;
    shippingProvider: string;
    notes?: string;
    shippingAddressOverride?: string;
    paymentStatus: Order['paymentStatus'];
    paymentMethod?: OrderPaymentMethod;
    rajaongkirCheck?: OrderRajaOngkirCheck;
    marketplaceProvider?: MarketplaceProviderId;
    externalOrderId?: string;
    externalShopId?: string;
  }) => Order | null;
  advanceOrderStatus: (orderId: string, nextStatus: OrderStatus, note?: string, trackingNumber?: string) => boolean;
  rollbackOrderStage: (
    orderId: string,
    targetStage: OrderStatus,
    options?: { rerun?: boolean; note?: string }
  ) => boolean;
  cancelOrderStage: (orderId: string, note?: string) => boolean;
  resetOrderStageWizard: (
    orderId: string,
    stage: OrderStatus,
    options?: { note?: string; silentToast?: boolean }
  ) => boolean;
  rerunOrderStageWizard: (orderId: string, stage: OrderStatus) => boolean;
  resetWizardStep: (
    orderId: string,
    stage: OrderStatus,
    stepId: string,
    controlType: StageStepControlType
  ) => boolean;
  rerunWizardStep: (
    orderId: string,
    stage: OrderStatus,
    stepId: string,
    controlType: StageStepControlType
  ) => boolean;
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
  updateOrderMarginEconomics: (
    orderId: string,
    patch: {
      discount?: number;
      shippingFeeCharged?: number;
      marketplaceFee?: number;
      adCostAttributed?: number;
      itemPurchaseCosts?: Record<string, number>;
      itemSellingPrices?: Record<string, number>;
      remediationNote?: string;
    }
  ) => boolean;
  confirmOrderInvoiceSent: (orderId: string, note?: string) => boolean;
  confirmCustomerPaymentClaim: (orderId: string, approved: boolean, note?: string) => boolean;
  recordOrderRtsReturn: (orderId: string, input: RtsResolutionInput) => boolean;
  settleOrderPayment: (
    orderId: string,
    reference: string,
    receivedAmount?: number,
    note?: string
  ) => boolean;
  reconcileBankMutations: (matches: MutationReconciliationMatch[]) => number;
  syncWaybillTracking: (orderId: string, result: WaybillTrackingResult) => void;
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
  reportPurchaseOrderException: (
    poId: string,
    exceptionType: 'REJECTED_BY_SUPPLIER' | 'PRICE_CHANGED' | 'DELAYED',
    detail: { reason?: string; adjustedTotalCost?: number; newSlaHours?: number }
  ) => boolean;
  resolvePurchaseOrderException: (poId: string, resolutionNote?: string) => boolean;
  markPurchaseOrderPaid: (poId: string) => void;

  // Finance
  recordTransaction: (input: Omit<FinanceTransaction, 'id' | 'businessId' | 'transactionCode'>) => void;

  // Channels
  updateChannel: (id: string, patch: Partial<SalesChannel>) => void;

  // Marketing & Ads/Social API
  addCampaign: (input: Omit<Campaign, 'id' | 'businessId'>) => void;
  toggleCampaignStatus: (id: string) => void;
  addContentItem: (input: Omit<ContentCalendarItem, 'id' | 'businessId'>) => void;
  setMarketingConnections: (connections: MarketingConnectionSummary[]) => void;
  refreshMarketingStatus: () => Promise<MarketingConnectionSummary[]>;
  appendMarketingApiLog: (
    log: Omit<MarketingApiLog, 'id' | 'businessId' | 'timestamp'>
  ) => void;
  syncMarketingCampaignMetrics: (
    providerId?: MarketingApiProviderId
  ) => Promise<{ ok: boolean; syncedCount: number; detail: string }>;
  createMarketingCampaignViaApi: (
    input: Omit<Campaign, 'id' | 'businessId'> & { syncWithApi?: boolean }
  ) => Promise<Campaign>;
  mutateMarketingCampaignViaApi: (
    id: string,
    patch: { status?: Campaign['status']; budget?: number }
  ) => Promise<boolean>;
  publishContentItemViaApi: (input: {
    contentId?: string;
    platform: SocialPublishPlatform;
    title: string;
    copyText: string;
    productId: string;
    contentType: ContentCalendarItem['contentType'];
    mediaUrl?: string;
  }) => Promise<{ ok: boolean; itemId: string; detail: string }>;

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
    forwardedFrom?: ForwardedMessageOrigin;
    suppressToast?: boolean;
    preserveSelectedConversation?: boolean;
  }) => Promise<{ ok: boolean; mode: 'LIVE' | 'SANDBOX'; gatewayMessageId?: string; conversationId: string }>;
  forwardConversationMessage: (input: {
    sourceConversationId: string;
    sourceMessageId: string;
    targetPartyType: CommunicationPartyType;
    targetPartyId: string;
    targetConversationId?: string;
    editedText?: string;
    operatorNote?: string;
    includeOriginHeader?: boolean;
    orderId?: string;
    openTargetConversation?: boolean;
  }) => Promise<{ ok: boolean; targetConversationId: string }>;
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
    preserveSelectedConversation?: boolean;
  }) => Promise<AiAgentExecutionLog | null>;
  syncInboundWebhooks: () => Promise<number>;
  applyMessageAckEvent: (input: {
    gatewayMessageId: string;
    phone?: string;
    status: 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'PLAYED' | 'FAILED';
    timestamp?: string;
  }) => void;
  applyMessageDeletedEvent: (input: {
    gatewayMessageId: string;
    phone?: string;
    deletedBy?: 'AGENT' | 'CUSTOMER' | 'SUPPLIER';
    timestamp?: string;
  }) => void;
  applyMessageEditedEvent: (input: {
    gatewayMessageId: string;
    phone?: string;
    newText: string;
    timestamp?: string;
  }) => void;
  applyMessageReactionEvent: (input: {
    gatewayMessageId: string;
    phone?: string;
    emoji: string;
    sender: 'AGENT' | 'CUSTOMER' | 'SUPPLIER';
    senderName?: string;
    timestamp?: string;
  }) => void;
  applyConversationPresenceEvent: (input: {
    phone: string;
    status: 'ONLINE' | 'TYPING' | 'RECORDING' | 'OFFLINE';
    timestamp?: string;
  }) => void;
  applyOpenWaSessionEvent: (input: {
    sessionId: string;
    status: string;
    qrDataUrl?: string;
    detail?: string;
    realtimeConnected?: boolean;
    timestamp?: string;
  }) => void;
  markConversationRead: (conversationId: string) => Promise<void>;
  editConversationMessage: (
    conversationId: string,
    messageId: string,
    newText: string
  ) => Promise<boolean>;
  deleteConversationMessage: (
    conversationId: string,
    messageId: string,
    forEveryone?: boolean
  ) => Promise<boolean>;
  reactConversationMessage: (
    conversationId: string,
    messageId: string,
    emoji: string
  ) => Promise<boolean>;
  sendConversationTyping: (
    conversationId: string,
    state: 'composing' | 'paused' | 'recording'
  ) => Promise<void>;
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

  // Marketplace Open API (Shopee, TikTok Shop, Tokopedia Dual-Mode, Lazada, Blibli)
  setMarketplaceConnections: (connections: MarketplaceConnectionSummary[]) => void;
  refreshMarketplaceStatus: () => Promise<MarketplaceConnectionSummary[]>;
  upsertMarketplaceSkuMapping: (input: {
    provider: MarketplaceProviderId;
    externalSku: string;
    externalProductId?: string;
    externalVariantId?: string;
    localProductId: string;
    localVariantId: string;
    priceMarkupPercent?: number;
    fixedPriceOverride?: number;
    pickupPointCode?: string;
  }) => MarketplaceSkuMapping | null;
  deleteMarketplaceSkuMapping: (mappingId: string) => void;
  ingestMarketplaceOrder: (
    payload: MarketplaceInboundOrderPayload,
    options?: { source?: 'WEBHOOK' | 'PULL_ORDERS'; silentToast?: boolean }
  ) => {
    outcome: 'AUTO_CREATED' | 'QUEUED_FOR_REVIEW' | 'DUPLICATE_SKIPPED';
    orderId?: string;
    orderNumber?: string;
    queueItemId?: string;
  };
  approveMarketplaceQueueOrder: (
    queueItemId: string,
    lineSelections: Array<{
      externalSku: string;
      localProductId: string;
      localVariantId: string;
      savePermanentMapping: boolean;
    }>
  ) => Order | null;
  ignoreMarketplaceQueueOrder: (queueItemId: string) => void;
  markOrderMarketplaceAwbSynced: (
    orderId: string,
    result: {
      ok: boolean;
      provider: MarketplaceProviderId;
      mode: 'LIVE' | 'SANDBOX';
      trackingNumber: string;
      detail: string;
      pushedAt?: string;
    }
  ) => void;
  recordMarketplaceSettlements: (
    records: Array<Omit<MarketplaceSettlementRecord, 'businessId' | 'reconciledToFinance'>>
  ) => number;
  reconcileMarketplaceSettlementsToFinance: (settlementIds: string[]) => number;
  appendMarketplaceSyncLog: (
    log: Omit<MarketplaceSyncLog, 'id' | 'businessId' | 'timestamp'>
  ) => void;

  // Product Research & First-Hand Supplier Sourcing
  addProductResearch: (
    input: Omit<ProductResearchItem, 'id' | 'businessId' | 'createdAt' | 'updatedAt'>
  ) => ProductResearchItem;
  updateProductResearch: (id: string, patch: Partial<ProductResearchItem>) => void;
  updateResearchSampleTest: (researchId: string, sampleTest: SampleTestLog) => boolean;
  deleteProductResearch: (id: string) => void;
  setProductResearchAiAnalysis: (id: string, analysis: ProductResearchAiAnalysis) => void;
  addSupplierCandidate: (
    input: Omit<SupplierCandidate, 'id' | 'businessId' | 'createdAt' | 'updatedAt'>
  ) => SupplierCandidate;
  updateSupplierCandidate: (id: string, patch: Partial<SupplierCandidate>) => void;
  deleteSupplierCandidate: (id: string) => void;
  promoteSupplierCandidateToActive: (candidateId: string) => Supplier | null;
  promoteResearchToCatalog: (
    researchId: string,
    options?: { forceHighRiskOverride?: boolean }
  ) => Product | null;
  importResearchCsv: (csvText: string) => {
    importedCount: number;
    candidatesCreated: number;
    skippedRows: number;
  };
  importSupplierCandidates: (
    candidates: Array<Omit<SupplierCandidate, 'id' | 'businessId' | 'createdAt' | 'updatedAt'>>
  ) => {
    createdCount: number;
    skippedDuplicates: number;
  };
  mergeIncomingExtensionScrapes: (
    items: ExtensionScrapeItem[],
    options?: { silent?: boolean }
  ) => { createdCount: number; updatedCount: number };
  importExtensionJson: (
    rawPayload: unknown,
    transport?: ExtensionScrapeItem['sourceTransport']
  ) => { createdCount: number; updatedCount: number; skippedCount: number };
  updateExtensionScrapeStatus: (
    id: string,
    patch: Partial<
      Pick<
        ExtensionScrapeItem,
        'status' | 'promotedResearchId' | 'promotedSupplierCandidateId'
      >
    >
  ) => void;
  deleteExtensionScrape: (id: string) => void;
  clearExtensionScrapes: (businessId?: string) => void;
  promoteExtensionScrapeToResearch: (
    scrapeId: string,
    options?: { estimatedWholesaleCost?: number }
  ) => ProductResearchItem | null;
  promoteExtensionScrapeToSupplier: (scrapeId: string) => SupplierCandidate | null;

  // Governance: Audit Log & Approval Gate
  recordAuditLog: (input: {
    actionType: string;
    entityType: AuditEntityType;
    entityId: string;
    entityLabel: string;
    summary: string;
    beforeValue?: string;
    afterValue?: string;
  }) => void;
  requestApproval: (input: {
    requestType: ApprovalRequestType;
    entityId: string;
    entityLabel: string;
    reason: string;
    payload?: Record<string, unknown>;
  }) => ApprovalRequest;
  resolveApprovalRequest: (
    requestId: string,
    decision: 'APPROVED' | 'REJECTED',
    resolutionNote?: string
  ) => boolean;

  // Outbox & SLA Automation Engine
  enqueueOutboxMessage: (
    input: Omit<EnqueueOutboxInput, 'businessId'>
  ) => { item: OutboxMessageItem; deduplicated: boolean };
  processOutboxQueue: () => Promise<{ sent: number; failed: number; deadLetter: number }>;
  retryOutboxItem: (outboxId: string) => Promise<boolean>;
  runSlaWatcherSweep: () => number;

  // Reset Demo & Restore Backup
  restoreBackupData: (data: DropshipStateData) => boolean;
  resetDemoData: () => void;
}
