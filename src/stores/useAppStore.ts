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
  ConversationAgentSession,
  CreateOrderLineInput,
  Customer,
  DomainEvent,
  DomainEventType,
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
  MarketplaceOrderQueueItem,
  MarketplaceProviderId,
  MarketplaceSettlementRecord,
  MarketplaceSkuMapping,
  MarketplaceSyncLog,
  MutationReconciliationMatch,
  NavPage,
  Order,
  OrderItem,
  OrderOperationalActionRecord,
  OrderPaymentMethod,
  OrderRajaOngkirCheck,
  OrderStatus,
  OrderVerificationEvidence,
  PaymentAutomationRuleConfig,
  PaymentAutomationRunLog,
  Product,
  ProductResearchAiAnalysis,
  ProductResearchItem,
  PurchaseOrder,
  RtsResolutionInput,
  SalesChannel,
  Supplier,
  SupplierCandidate,
  SupplierPriceHistory,
  TeamRole,
  TeamTask,
  ToastMessage,
  VerificationCheckKey,
  VerificationExecutionMethod,
  WaIntentCategory,
  WaybillTrackingResult,
  WhatsAppProviderId,
  WorldConfiguration,
  SocialPublishPlatform,
} from '../types/domain';
import {
  DEFAULT_FIRST_HAND_CHECKLIST,
  getActiveResearchQuote,
  parseResearchCsvImport,
} from '../utils/productResearch';
import {
  convertScrapeItemToResearchInput,
  convertScrapeItemToSupplierCandidate,
  mergeExtensionScrapeQueue,
  parseExtensionScrapeBatch,
} from '../utils/extensionScraper';
import {
  calculateLevelFromXp,
  canAwardXpForEvent,
  canCancelOrderAtStage,
  canRollbackOrderToStage,
  isValidOrderTransition,
  ORDER_WORKFLOW_SEQUENCE,
} from '../utils/businessLogic';
import { buildForwardedMessageText } from '../utils/chatForwarding';
import {
  getVerificationKeyForStepControl,
  StageStepControlType,
} from '../utils/orderOperationalControl';
import { ORDER_STATUS_META } from '../utils/formatters';
import {
  buildBuyerInvoiceMessage,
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
  buildCustomerDataPromptReply,
  classifyInboundMessageDeterministic,
  DEFAULT_AI_CHAT_AGENT_CONFIG,
  ExtractedOrderDraft,
  isConversationAiActive,
} from '../utils/aiChatAgent';
import { hasAllSuppliersCoveredByPo } from '../utils/multiSkuOrder';
import { detectSupplierPriceAndMarginChanges } from '../utils/priceAlert';
import { getRolePermissions } from '../utils/rbac';
import { calculateRtsLossSummary } from '../utils/reconciliation';
import {
  MARKETPLACE_PROVIDER_META,
  matchMarketplaceOrderItems,
} from '../utils/marketplaceSync';
import {
  createRemoteMarketingCampaignApi,
  fetchMarketingStatuses,
  mapChannelToMarketingProvider,
  mapSocialPlatformToMarketingProvider,
  mutateRemoteMarketingCampaignApi,
  publishSocialContentViaApi,
  syncMarketingMetricsApi,
} from '../utils/marketingApiClient';

interface AppUiState {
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

interface AppStore extends DropshipStateData, AppUiState {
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
  deleteProductResearch: (id: string) => void;
  setProductResearchAiAnalysis: (id: string, analysis: ProductResearchAiAnalysis) => void;
  addSupplierCandidate: (
    input: Omit<SupplierCandidate, 'id' | 'businessId' | 'createdAt' | 'updatedAt'>
  ) => SupplierCandidate;
  updateSupplierCandidate: (id: string, patch: Partial<SupplierCandidate>) => void;
  deleteSupplierCandidate: (id: string) => void;
  promoteSupplierCandidateToActive: (candidateId: string) => Supplier | null;
  promoteResearchToCatalog: (researchId: string) => Product | null;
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

  // Reset Demo & Restore Backup
  restoreBackupData: (data: DropshipStateData) => boolean;
  resetDemoData: () => void;
}

function upgradeHydratedOrder(order: Order): Order {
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

  return {
    ...order,
    fulfillmentStatus: normalizedFulfillmentStatus,
    statusHistory: normalizedHistory,
    verificationEvidence: evidence,
    verificationChecklist: deriveChecklistFromEvidenceMap(evidence),
    operationalLogs: order.operationalLogs || [],
  };
}

function getInitialData(): DropshipStateData {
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
    marketplaceSkuMappings: state.marketplaceSkuMappings ?? [],
    marketplaceOrderQueue: state.marketplaceOrderQueue ?? [],
    marketplaceSettlements: state.marketplaceSettlements ?? [],
    marketplaceSyncLogs: state.marketplaceSyncLogs ?? [],
    marketingApiLogs: state.marketingApiLogs ?? [],
    productResearches: state.productResearches ?? [],
    supplierCandidates: state.supplierCandidates ?? [],
    extensionScrapes: state.extensionScrapes ?? [],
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

  setActivePage: (page) => set({ activePage: page }),
  setFlowchartMode: (mode) => set({ flowchartMode: mode }),
  setSelectedSupplierId: (id) => set({ selectedSupplierId: id }),
  setSelectedOrderId: (id) => set({ selectedOrderId: id }),
  setSelectedProgressOrderId: (id) => set({ selectedProgressOrderId: id }),
  setSelectedLabelOrderId: (id) => set({ selectedLabelOrderId: id }),
  setSelectedCustomerId: (id) => set({ selectedCustomerId: id }),
  setSelectedPoId: (id) => set({ selectedPoId: id }),
  setSelectedHubSupplierId: (supplierId) =>
    set({ selectedHubSupplierId: supplierId || 'ALL' }),
  setSelectedConversationId: (id) => set({ selectedConversationId: id }),
  switchActiveRole: (role, operatorName) => {
    const matchedMember = get().teamMembers.find((m) => m.role === role);
    const resolvedName = operatorName || matchedMember?.name || role;
    set({ activeRole: role, activeOperatorName: resolvedName });
    get().pushToast({
      title: `Mode Peran: ${role}`,
      description: `Aktif sebagai ${resolvedName}. Hak akses UI & aksi sensitif disesuaikan otomatis.`,
      variant: 'info',
    });
  },
  setFirebaseSessionState: (patch) => set((s) => ({ ...s, ...patch })),
  hydrateFromCloudData: (data) => {
    set((s) => {
      const next = {
        ...s,
        ...data,
        orders: (data.orders || s.orders).map(upgradeHydratedOrder),
        productResearches: data.productResearches ?? s.productResearches ?? [],
        supplierCandidates: data.supplierCandidates ?? s.supplierCandidates ?? [],
        extensionScrapes: data.extensionScrapes ?? s.extensionScrapes ?? [],
      };
      persistSlice(next);
      return next;
    });
  },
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

  setUxMode: (uxMode) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('dropship_os_ux_mode_v1', uxMode);
      } catch {
        // ignore storage errors
      }
    }
    set({ uxMode });
    get().pushToast({
      title: uxMode === 'simple' ? 'Mode Simpel Aktif' : 'Mode Lengkap Aktif',
      description:
        uxMode === 'simple'
          ? 'Menu dan tampilan beranda diringkas untuk fokus harian pemula.'
          : 'Seluruh 23 menu dan analitik lanjutan ditampilkan.',
      variant: 'info',
    });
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
    const state = get();
    const prevProduct = state.products.find((p) => p.id === id);
    if (!prevProduct) return;

    const nowIso = new Date().toISOString();
    const updatedProduct: Product = {
      ...prevProduct,
      ...patch,
      updatedAt: nowIso,
    };

    const alerts = detectSupplierPriceAndMarginChanges({
      previousProduct: prevProduct,
      nextProduct: updatedProduct,
      suppliers: state.suppliers,
    });

    const newPriceHistory: SupplierPriceHistory[] = alerts.map((a, idx) => ({
      id: `ph-${Date.now()}-${idx}`,
      productId: updatedProduct.id,
      price: a.newCost,
      recordedAt: nowIso,
      note: `${a.supplierName}: ${a.deltaCost >= 0 ? '+' : ''}Rp ${a.deltaCost.toLocaleString('id-ID')} (${a.severity})`,
    }));

    const criticalAlerts = alerts.filter((a) => a.deltaCost > 0);

    set((s) => {
      const nextNotifs =
        criticalAlerts.length > 0
          ? [
              ...criticalAlerts.map((a, idx) => ({
                id: `notif-price-${Date.now()}-${idx}`,
                title:
                  a.severity === 'NEGATIVE_MARGIN'
                    ? `Alert Margin Minus: ${updatedProduct.name}`
                    : `Alert Harga Supplier Naik: ${updatedProduct.name}`,
                message: a.alertMessage,
                timestamp: nowIso,
                read: false,
                module: 'products' as NavPage,
              })),
              ...s.notifications,
            ]
          : s.notifications;

      const next = {
        ...s,
        products: s.products.map((p) => (p.id === id ? updatedProduct : p)),
        priceHistory:
          newPriceHistory.length > 0
            ? [...newPriceHistory, ...s.priceHistory]
            : s.priceHistory,
        notifications: nextNotifs,
      };
      persistSlice(next);
      return next;
    });

    if (criticalAlerts.length > 0) {
      get().pushToast({
        title:
          criticalAlerts[0].severity === 'NEGATIVE_MARGIN'
            ? 'Peringatan: Margin Produk Menjadi Minus!'
            : 'Peringatan Kenaikan Harga Supplier',
        description: criticalAlerts[0].alertMessage,
        variant: criticalAlerts[0].severity === 'NEGATIVE_MARGIN' ? 'error' : 'warning',
      });
    } else {
      get().pushToast({ title: 'Produk Diperbarui', variant: 'success' });
    }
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
    const id = `cust-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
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
    return newCustomer;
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
    if (!customer || !channel) return null;

    const lineInputs: CreateOrderLineInput[] =
      input.items && input.items.length > 0
        ? input.items
        : input.productId && input.variantId && input.supplierId
          ? [
              {
                productId: input.productId,
                variantId: input.variantId,
                supplierId: input.supplierId,
                quantity: input.quantity ?? 1,
              },
            ]
          : [];

    if (lineInputs.length === 0) return null;

    const now = new Date().toISOString();
    const orderItems: OrderItem[] = [];
    let adCostAttributed = 0;

    for (let idx = 0; idx < lineInputs.length; idx++) {
      const line = lineInputs[idx];
      const product = state.products.find((p) => p.id === line.productId);
      if (!product) continue;
      const variant = product.variants.find((v) => v.id === line.variantId) || product.variants[0];
      if (!variant) continue;
      const supplierLink =
        product.supplierLinks.find((l) => l.supplierId === line.supplierId) ||
        product.supplierLinks[0];
      const purchaseCost = supplierLink ? supplierLink.purchasePrice : variant.supplierCost;
      const qty = Math.max(1, Math.floor(line.quantity || 1));
      const unitSellingPrice =
        typeof line.customSellingPrice === 'number' && line.customSellingPrice > 0
          ? line.customSellingPrice
          : variant.sellingPrice || product.sellingPrice;

      orderItems.push({
        id: `oi-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        productId: product.id,
        productName: product.name,
        variantId: variant.id,
        variantName: variant.name,
        sku: variant.sku || product.sku,
        quantity: qty,
        sellingPrice: unitSellingPrice,
        purchaseCost,
        supplierId: line.supplierId || supplierLink?.supplierId || '',
      });
      adCostAttributed += (product.estimatedAdCostPerUnit || 0) * qty;
    }

    if (orderItems.length === 0) return null;

    const subtotal = orderItems.reduce((sum, item) => sum + item.sellingPrice * item.quantity, 0);
    const discount = input.discount ?? 0;
    const marketplaceFee =
      Math.round((Math.max(0, subtotal - discount) * channel.commissionPercent) / 100) +
      channel.adminFeeFlat;
    const totalOrderValue = Math.max(0, subtotal - discount + input.shippingFeeCharged);
    const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const orderNumber = `ORD-2612-${String(state.orders.length + 1001).padStart(4, '0')}`;

    const addr = customer.addresses[0];
    const shippingAddress =
      input.shippingAddressOverride ||
      (addr ? `${addr.street}, ${addr.city}, ${addr.province}` : customer.city);

    const distinctSuppliers = new Set(orderItems.map((i) => i.supplierId).filter(Boolean));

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
      items: orderItems,
      subtotal,
      discount,
      shippingFeeCharged: input.shippingFeeCharged,
      marketplaceFee,
      adCostAttributed,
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
      fulfillmentStatus: 'VERIFICATION',
      shippingProvider: input.shippingProvider,
      trackingNumber: '',
      rajaongkirCheck: input.rajaongkirCheck,
      marketplaceProvider: input.marketplaceProvider,
      externalOrderId: input.externalOrderId,
      externalShopId: input.externalShopId,
      marketplaceAwbSyncStatus: input.marketplaceProvider ? 'NOT_SYNCED' : undefined,
      notes: input.notes ?? '',
      internalNotes:
        distinctSuppliers.size > 1
          ? `Multi-SKU (${orderItems.length} SKU dari ${distinctSuppliers.size} supplier — auto-split PO saat pemenuhan).`
          : '',
      statusHistory: [
        {
          id: `osh-${Date.now()}`,
          fromStatus: null,
          toStatus: 'VERIFICATION',
          changedBy: state.activeOperatorName || state.player.ownerName,
          note:
            distinctSuppliers.size > 1
              ? `Pesanan multi-SKU dibuat melalui ${channel.channelName} (${distinctSuppliers.size} supplier)`
              : `Pesanan dibuat melalui ${channel.channelName}`,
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
              : `${customer.name} memesan ${orderItems.length} item (${formatIDR(totalOrderValue)})`,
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
      description:
        distinctSuppliers.size > 1
          ? `${orderItems.length} SKU · Auto-split ${distinctSuppliers.size} PO supplier · +25 XP`
          : autoLogEntry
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

        const nextResets = { ...(o.wizardStepResets || {}) };
        if (
          (patch.shippingAddress !== undefined || patch.shippingProvider !== undefined) &&
          nextAddress.trim().length >= 12 &&
          nextProvider.trim().length >= 2
        ) {
          delete nextResets['step-new-data'];
          delete nextResets['step-ver-addr'];
        }
        if (patch.trackingNumber !== undefined && nextTracking.trim().length >= 5) {
          delete nextResets['step-rts-resi'];
          delete nextResets['step-shp-resi'];
        }

        return {
          ...o,
          shippingAddress: nextAddress,
          shippingProvider: nextProvider,
          trackingNumber: nextTracking,
          wizardStepResets: nextResets,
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

  updateOrderMarginEconomics: (orderId, patch) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;

    const nowIso = new Date().toISOString();
    const nextItems = order.items.map((item) => {
      const nextPurchaseCost =
        patch.itemPurchaseCosts && patch.itemPurchaseCosts[item.id] !== undefined
          ? Math.max(0, Math.round(patch.itemPurchaseCosts[item.id]))
          : item.purchaseCost;
      const nextSellingPrice =
        patch.itemSellingPrices && patch.itemSellingPrices[item.id] !== undefined
          ? Math.max(0, Math.round(patch.itemSellingPrices[item.id]))
          : item.sellingPrice;
      return {
        ...item,
        purchaseCost: nextPurchaseCost,
        sellingPrice: nextSellingPrice,
      };
    });

    const nextSubtotal = nextItems.reduce(
      (sum, item) => sum + item.sellingPrice * item.quantity,
      0
    );
    const nextDiscount =
      patch.discount !== undefined ? Math.max(0, Math.round(patch.discount)) : order.discount;
    const nextShippingFee =
      patch.shippingFeeCharged !== undefined
        ? Math.max(0, Math.round(patch.shippingFeeCharged))
        : order.shippingFeeCharged;
    const nextMarketplaceFee =
      patch.marketplaceFee !== undefined
        ? Math.max(0, Math.round(patch.marketplaceFee))
        : order.marketplaceFee;
    const nextAdCost =
      patch.adCostAttributed !== undefined
        ? Math.max(0, Math.round(patch.adCostAttributed))
        : order.adCostAttributed;
    const nextTotalOrderValue = Math.max(0, nextSubtotal - nextDiscount + nextShippingFee);

    const nextCogs = nextItems.reduce(
      (sum, item) => sum + item.purchaseCost * item.quantity,
      0
    );
    const nextNetRevenue = nextSubtotal - nextDiscount;
    const nextNetProfit = nextNetRevenue - nextCogs - nextMarketplaceFee - nextAdCost;
    const nextMarginPct = nextNetRevenue > 0 ? (nextNetProfit / nextNetRevenue) * 100 : 0;

    set((s) => {
      const next = {
        ...s,
        orders: s.orders.map((o) => {
          if (o.id !== orderId) return o;
          const nextEvidence = { ...(o.verificationEvidence || {}) };
          delete nextEvidence.margin;
          const nextResets = { ...(o.wizardStepResets || {}) };
          delete nextResets['step-ver-margin'];
          return {
            ...o,
            items: nextItems,
            subtotal: nextSubtotal,
            discount: nextDiscount,
            shippingFeeCharged: nextShippingFee,
            marketplaceFee: nextMarketplaceFee,
            adCostAttributed: nextAdCost,
            totalOrderValue: nextTotalOrderValue,
            verificationEvidence: nextEvidence,
            verificationChecklist: deriveChecklistFromEvidenceMap(nextEvidence),
            wizardStepResets: nextResets,
            operationalLogs: [
              {
                id: `op-${Date.now()}-mrgfix`,
                stage: o.fulfillmentStatus,
                actionCode: 'MARGIN_REMEDIATION_APPLIED',
                label: 'Penanggulangan & Penyesuaian Margin',
                actor: s.player.ownerName,
                timestamp: nowIso,
                detail: `${patch.remediationNote ? `${patch.remediationNote} · ` : ''}Estimasi laba baru: ${nextNetProfit >= 0 ? '+' : ''}${formatIDR(nextNetProfit)} (${nextMarginPct.toFixed(1)}%).`,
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
      title: `Ekonomi Margin ${order.orderNumber} Diperbarui`,
      description: `Estimasi laba baru: ${nextNetProfit >= 0 ? '+' : ''}${formatIDR(nextNetProfit)} (${nextMarginPct.toFixed(1)}%).`,
      variant: nextNetProfit > 0 ? 'success' : 'warning',
    });
    return true;
  },

  confirmCustomerPaymentClaim: (orderId, approved, note) => {
    const state = get();
    const perms = getRolePermissions(state.activeRole);
    if (!perms.canConfirmPaymentClaim) {
      get().pushToast({
        title: 'Akses Ditolak (RBAC)',
        description: `Peran "${state.activeRole}" tidak diizinkan mengesahkan mutasi pembayaran. Alihkan ke Finance Officer atau Owner.`,
        variant: 'error',
      });
      return false;
    }

    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;
    const nowIso = new Date().toISOString();
    const actorName = state.activeOperatorName || state.player.ownerName;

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
              executedBy: actorName,
              executedAt: nowIso,
              evidenceRef: o.paymentReference || `ADM-CONF-${o.orderNumber.slice(-4)}`,
              summary: note || 'Mutasi pembayaran pelanggan disahkan manual oleh Finance/Owner',
            },
          };
          const nextResets = { ...(o.wizardStepResets || {}) };
          delete nextResets['step-ver-payment'];
          delete nextResets['step-del-pay'];
          delete nextResets['step-cmp-finance'];
          return {
            ...o,
            paymentStatus: 'PAID' as const,
            paymentClaimStatus: 'ADMIN_CONFIRMED' as const,
            paymentAdminConfirmedAt: nowIso,
            paymentAdminConfirmedBy: actorName,
            verificationEvidence: nextEvidence,
            verificationChecklist: deriveChecklistFromEvidenceMap(nextEvidence),
            wizardStepResets: nextResets,
            statusHistory: [
              ...o.statusHistory,
              {
                id: `osh-${Date.now()}-adm`,
                fromStatus: o.fulfillmentStatus,
                toStatus: o.fulfillmentStatus,
                changedBy: actorName,
                note: note || `Konfirmasi manual (${s.activeRole}): dana pembayaran sah diterima (PAID)`,
                timestamp: nowIso,
              },
            ],
            operationalLogs: [
              {
                id: `op-${Date.now()}-adm`,
                stage: o.fulfillmentStatus,
                actionCode: 'ADMIN_PAYMENT_CONFIRMED',
                label: 'Konfirmasi Pembayaran Manual oleh Finance/Owner',
                actor: actorName,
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
          title: `Pembayaran ${order.orderNumber} Disahkan`,
          description: `Klaim transfer disetujui manual oleh ${actorName} (${s.activeRole})`,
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
      return true;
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
      return true;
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
          const nextResets = { ...(o.wizardStepResets || {}) };
          for (const k of result.verifiedKeys) {
            if (k === 'payment') delete nextResets['step-ver-payment'];
            if (k === 'duplicate_customer') delete nextResets['step-ver-dup'];
            if (k === 'address_courier') delete nextResets['step-ver-addr'];
            if (k === 'supplier_stock') delete nextResets['step-ver-stock'];
            if (k === 'margin') delete nextResets['step-ver-margin'];
          }
          const supStockVerified =
            result.verifiedKeys.includes('supplier_stock') &&
            options?.explicitMethod === 'WA_SUPPLIER_STOCK';
          return {
            ...o,
            stockCheckStatus: supStockVerified ? ('STOCK_READY' as const) : o.stockCheckStatus,
            stockCheckRespondedAt: supStockVerified ? nowIso : o.stockCheckRespondedAt,
            stockCheckSummary: supStockVerified
              ? options?.explicitSummary || 'Stok dikonfirmasi READY dari supplier.'
              : o.stockCheckSummary,
            verificationEvidence: result.verificationEvidence,
            verificationChecklist: result.verificationChecklist,
            wizardStepResets: nextResets,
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

        const nextResets = { ...(o.wizardStepResets || {}) };
        delete nextResets['step-ver-payment'];
        if (patch.paymentStatus === 'PAID') {
          delete nextResets['step-del-pay'];
          delete nextResets['step-cmp-finance'];
        }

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
          wizardStepResets: nextResets,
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

    const alreadyHasSupplierPo = new Set(
      state.purchaseOrders
        .filter((po) => po.supplierId === supplierId)
        .flatMap((po) => po.items.map((item) => item.orderId))
    );

    const targetOrders = state.orders.filter(
      (o) => orderIds.includes(o.id) && !alreadyHasSupplierPo.has(o.id)
    );
    const poItems = targetOrders.flatMap((ord) =>
      ord.items
        .filter((item) => item.supplierId === supplierId)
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
    const poId = `po-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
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
      const nextPurchaseOrders = [newPo, ...s.purchaseOrders];
      const eventPatch = applyDomainEvent(s, {
        type: 'PURCHASE_ORDER_CREATED',
        title: `${poNumber} Diterbitkan`,
        description: `${poItems.length} item ke ${supplier.name}`,
        entityId: poId,
        xp: 35,
        eventKey: `PURCHASE_ORDER_CREATED:${poId}`,
        buildingId: 'warehouse',
      });

      const includedOrderIds = new Set(poItems.map((i) => i.orderId));
      const nextOrders = s.orders.map((o) => {
        if (!includedOrderIds.has(o.id)) return o;
        const nextResets = { ...(o.wizardStepResets || {}) };
        delete nextResets['step-vfd-po'];
        delete nextResets['step-wait-po'];
        if (
          o.fulfillmentStatus === 'NEW' ||
          o.fulfillmentStatus === 'VERIFICATION' ||
          o.fulfillmentStatus === 'VERIFIED' ||
          o.fulfillmentStatus === 'WAITING FOR SUPPLIER'
        ) {
          const allSuppliersReady = hasAllSuppliersCoveredByPo(o, nextPurchaseOrders);
          const nextStatus: OrderStatus = 'WAITING FOR SUPPLIER';
          return {
            ...o,
            fulfillmentStatus: nextStatus,
            wizardStepResets: nextResets,
            statusHistory: [
              ...o.statusHistory,
              {
                id: `osh-${Date.now()}-${o.id}`,
                fromStatus: o.fulfillmentStatus,
                toStatus: nextStatus,
                changedBy: s.activeOperatorName || s.player.ownerName,
                note: allSuppliersReady
                  ? `PO ${poNumber} (${supplier.name}) diterbitkan — siap kirim WA & konfirmasi antrean supplier`
                  : `PO parsial ${poNumber} (${supplier.name}) terbit — menunggu PO supplier lain`,
                timestamp: now,
              },
            ],
          };
        }
        return { ...o, wizardStepResets: nextResets };
      });

      const next = {
        ...s,
        ...eventPatch,
        purchaseOrders: nextPurchaseOrders,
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

      const nextOrders = s.orders.map((o) => {
        if (!affectedOrderIds.has(o.id)) return o;
        const nextResets = { ...(o.wizardStepResets || {}) };
        if (status === 'CONFIRMED') delete nextResets['step-wait-confirm'];
        if (status === 'PROCESSING') delete nextResets['step-proc-sup'];
        if (status === 'SHIPPED') {
          delete nextResets['step-rts-resi'];
          delete nextResets['step-shp-resi'];
          return {
            ...o,
            fulfillmentStatus: 'SHIPPED' as OrderStatus,
            trackingNumber: trackingNumber || o.trackingNumber,
            shippingProvider: courier || o.shippingProvider,
            wizardStepResets: nextResets,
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
          };
        }
        return { ...o, wizardStepResets: nextResets };
      });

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
        ...(input.forwardedFrom ? { forwardedFrom: input.forwardedFrom } : {}),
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
        ? s.orders.map((o) => {
            if (o.id !== order.id) return o;
            const nextResets = { ...(o.wizardStepResets || {}) };
            if (input.intent === 'KIRIM_INVOICE') {
              delete nextResets['step-ver-invoice'];
            }
            return {
              ...o,
              wizardStepResets: nextResets,
              operationalLogs: [
                {
                  id: `op-${Date.now()}-wa`,
                  stage: o.fulfillmentStatus,
                  actionCode: `WA_${input.intent}`,
                  label: `Kirim WA (${provider === 'openwa' ? 'OpenWA' : provider === 'fonnte' ? 'Fonnte' : 'WA Cloud'}) · ${input.intent}`,
                  actor: s.player.ownerName,
                  timestamp: now,
                  detail: `Ke ${input.partyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli'} ${input.partyName} (${normalizedPhone}) [${mode}] · ${gatewayMessageId}`,
                  channel: 'whatsapp' as const,
                  provider,
                  targetParty: input.partyType,
                },
                ...(o.operationalLogs || []),
              ].slice(0, 30),
            };
          })
        : s.orders;

      const next = {
        ...s,
        conversations: nextConversations,
        communicationLogs: [logEntry, ...(s.communicationLogs || [])].slice(0, 80),
        orders: nextOrders,
        selectedConversationId: input.preserveSelectedConversation
          ? s.selectedConversationId
          : resolvedConvId,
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

      if (!input.suppressToast) {
        get().pushToast({
          title: `Cek Stok Terkirim ke ${input.partyName}`,
          description: `Status pesanan menunggu balasan supplier (${mode}). AI Agent siap mendeteksi Ready/Kosong otomatis.`,
          variant: 'info',
        });
      }
    } else if (ok && order && (input.intent === 'KONFIRMASI_COD' || input.markWaVerification === 'COD_CONFIRM')) {
      set((s) => {
        const next = {
          ...s,
          orders: s.orders.map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  codVerificationNote: `Permintaan konfirmasi COD dikirim ke ${input.partyName} via WhatsApp (${gatewayMessageId}) — wajib menunggu balasan pembeli.`,
                }
              : o
          ),
        };
        persistSlice(next);
        return next;
      });
      if (!input.suppressToast) {
        get().pushToast({
          title: `Permintaan Konfirmasi COD Terkirim ke ${input.partyName}`,
          description: `Menunggu balasan konfirmasi pembeli di chat WhatsApp (${mode}) sebelum langkah COD dapat diselesaikan.`,
          variant: 'info',
        });
      }
    } else if (!input.suppressToast) {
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

  forwardConversationMessage: async (input) => {
    const state = get();
    const sourceConv = state.conversations.find((c) => c.id === input.sourceConversationId);
    const sourceMsg = sourceConv?.messages.find((m) => m.id === input.sourceMessageId);
    if (!sourceConv || !sourceMsg) {
      return { ok: false, targetConversationId: '' };
    }

    const isTargetSup = input.targetPartyType === 'SUPPLIER';
    const targetSupplier = isTargetSup
      ? state.suppliers.find((s) => s.id === input.targetPartyId)
      : undefined;
    const targetCustomer = !isTargetSup
      ? state.customers.find((c) => c.id === input.targetPartyId)
      : undefined;

    const targetConv = state.conversations.find(
      (c) =>
        (input.targetConversationId && c.id === input.targetConversationId) ||
        (c.businessId === state.activeBusinessId &&
          (c.partyType || 'CUSTOMER') === input.targetPartyType &&
          ((isTargetSup && c.supplierId === input.targetPartyId) ||
            (!isTargetSup && c.customerId === input.targetPartyId)))
    );

    const resolvedPartyName =
      targetSupplier?.name ||
      targetCustomer?.name ||
      targetConv?.customerName ||
      (isTargetSup ? 'Supplier Tujuan' : 'Pembeli Tujuan');

    const resolvedPhone =
      targetSupplier?.whatsapp ||
      targetSupplier?.phone ||
      targetCustomer?.whatsapp ||
      targetCustomer?.phone ||
      targetConv?.phone ||
      '';

    const order =
      (input.orderId ? state.orders.find((o) => o.id === input.orderId) : undefined) ||
      (sourceConv.relatedOrderId
        ? state.orders.find((o) => o.id === sourceConv.relatedOrderId)
        : undefined) ||
      (sourceMsg.relatedOrderNumber
        ? state.orders.find((o) => o.orderNumber === sourceMsg.relatedOrderNumber)
        : undefined);

    const sourcePartyType: CommunicationPartyType =
      sourceMsg.sender === 'SUPPLIER'
        ? 'SUPPLIER'
        : sourceMsg.sender === 'CUSTOMER'
          ? 'CUSTOMER'
          : sourceConv.partyType || 'CUSTOMER';

    const sourcePartyName =
      sourceMsg.sender === 'AGENT'
        ? `${sourceConv.customerName} (Admin)`
        : sourceMsg.senderName || sourceConv.customerName;

    const forwardedFrom: ForwardedMessageOrigin = {
      sourceConversationId: sourceConv.id,
      sourceMessageId: sourceMsg.id,
      sourcePartyType,
      sourcePartyName,
      sourceTimestamp: sourceMsg.timestamp,
      originalText: sourceMsg.text,
    };

    const text =
      input.editedText && input.editedText.trim().length > 0
        ? input.editedText.trim()
        : buildForwardedMessageText({
            sourcePartyType,
            sourcePartyName,
            originalText: sourceMsg.text,
            orderNumber: order?.orderNumber || sourceMsg.relatedOrderNumber,
            operatorNote: input.operatorNote,
            includeOriginHeader: input.includeOriginHeader ?? true,
          });

    // If target thread exists and is not WhatsApp (e.g., Website Chat / Instagram), append locally
    if (targetConv && targetConv.channel !== 'WhatsApp') {
      const nowIso = new Date().toISOString();
      const channelMap: Record<string, CommunicationChannelId> = {
        Instagram: 'instagram',
        'Facebook Messenger': 'facebook_messenger',
        Email: 'email',
        Telegram: 'telegram',
        'Website Chat': 'website_chat',
      };
      set((s) => {
        const next = {
          ...s,
          conversations: s.conversations.map((c) =>
            c.id === targetConv.id
              ? {
                  ...c,
                  lastMessageAt: nowIso,
                  relatedOrderId: order?.id || c.relatedOrderId,
                  relatedOrderNumber: order?.orderNumber || c.relatedOrderNumber,
                  followUpStatus: 'WAITING_CUSTOMER' as const,
                  messages: [
                    ...c.messages,
                    {
                      id: `msg-fwd-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                      sender: 'AGENT' as const,
                      senderName: s.activeOperatorName || s.player.ownerName,
                      channel: channelMap[c.channel] || 'website_chat',
                      relatedOrderNumber: order?.orderNumber,
                      text,
                      timestamp: nowIso,
                      forwardedFrom,
                    },
                  ],
                }
              : c
          ),
          selectedConversationId: input.openTargetConversation
            ? targetConv.id
            : s.selectedConversationId,
        };
        persistSlice(next);
        return next;
      });
      get().pushToast({
        title: `Pesan Diteruskan ke ${isTargetSup ? 'Supplier' : 'Pembeli'}`,
        description: `${resolvedPartyName} (${targetConv.channel})`,
        variant: 'success',
      });
      return { ok: true, targetConversationId: targetConv.id };
    }

    const res = await get().sendCommunicationMessage({
      partyType: input.targetPartyType,
      partyId: input.targetPartyId,
      partyName: resolvedPartyName,
      phone: resolvedPhone,
      intent: isTargetSup ? 'TANYA_STATUS_PROSES' : 'KIRIM_STATUS_PESANAN',
      text,
      channel: 'whatsapp',
      provider: state.communicationConfig?.activeWhatsappProvider,
      conversationId: targetConv?.id,
      orderId: order?.id,
      poId: targetConv?.relatedPoId,
      forwardedFrom,
      suppressToast: true,
      preserveSelectedConversation: !input.openTargetConversation,
    });

    get().pushToast({
      title: res.ok
        ? `Pesan Diteruskan ke ${isTargetSup ? 'Supplier' : 'Pembeli'}`
        : 'Gagal Meneruskan Pesan',
      description: res.ok
        ? `${resolvedPartyName} · ${order ? `Ref ${order.orderNumber}` : 'Tersimpan di ruang chat tujuan'}`
        : 'Periksa nomor kontak tujuan atau konfigurasi gateway.',
      variant: res.ok ? 'success' : 'error',
    });

    return { ok: res.ok, targetConversationId: res.conversationId };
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
    const isActivePreOrderSupplierCheck =
      input.partyType === 'SUPPLIER' &&
      existingConv?.agentSession?.stage === 'WAITING_SUPPLIER_STOCK' &&
      Boolean(existingConv?.agentSession?.linkedCustomerConversationId) &&
      !input.orderId;
    const isPreOrderCustomerMessage =
      input.partyType === 'CUSTOMER' &&
      !input.orderId &&
      (!existingConv?.relatedOrderId ||
        existingConv?.agentSession?.stage === 'WAITING_SUPPLIER_STOCK' ||
        existingConv?.agentSession?.stage === 'AWAITING_CUSTOMER_DATA_AND_PAYMENT') &&
      /(beli|pesan|order|mau\s+|invoice|alamat|jl\.|jalan|transfer|qris|cod)/i.test(input.text);

    const resolvedOrderId = isActivePreOrderSupplierCheck
      ? undefined
      : input.orderId || existingConv?.relatedOrderId;
    const linkedOrder = isActivePreOrderSupplierCheck
      ? undefined
      : resolvedOrderId
        ? state.orders.find((o) => o.id === resolvedOrderId)
        : isPreOrderCustomerMessage
          ? undefined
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
                  presenceStatus: 'ONLINE' as const,
                  presenceUpdatedAt: now,
                  unreadCount: (c.unreadCount || 0) + 1,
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
              presenceStatus: 'ONLINE' as const,
              presenceUpdatedAt: now,
              unreadCount: 1,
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

      const matchedOrderId = linkedOrder?.id || targetConv?.relatedOrderId;
      const nextOrders = matchedOrderId
        ? s.orders.map((o) =>
            o.id === matchedOrderId
              ? {
                  ...o,
                  operationalLogs: [
                    {
                      id: `op-in-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                      stage: o.fulfillmentStatus,
                      actionCode:
                        input.partyType === 'SUPPLIER' ? 'WA_REPLY_SUPPLIER' : 'WA_REPLY_CUSTOMER',
                      label:
                        input.partyType === 'SUPPLIER'
                          ? 'Balasan WA Supplier Diterima'
                          : 'Balasan WA Pembeli Diterima',
                      actor: input.senderName,
                      timestamp: now,
                      channel: 'whatsapp' as const,
                      provider,
                      targetParty: input.partyType,
                      detail: `Dari ${input.senderName}: "${input.text.slice(0, 120)}"`,
                    },
                    ...(o.operationalLogs || []),
                  ].slice(0, 30),
                }
              : o
          )
        : s.orders;

      const next = {
        ...s,
        conversations: nextConvs,
        communicationLogs: [inLog, ...(s.communicationLogs || [])].slice(0, 80),
        orders: nextOrders,
        selectedConversationId: input.preserveSelectedConversation
          ? s.selectedConversationId
          : resolvedConvId,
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
    const latestState = get();
    const convForAi = latestState.conversations.find((c) => c.id === resolvedConvId);
    const bizProducts = latestState.products.filter(
      (p) => p.businessId === latestState.activeBusinessId && p.status !== 'ARCHIVED'
    );
    const bizSuppliers = latestState.suppliers.filter(
      (s) => s.businessId === latestState.activeBusinessId
    );
    const matchedCustomerForAi =
      input.partyType === 'CUSTOMER'
        ? latestState.customers.find(
            (c) =>
              c.id === (input.partyId || convForAi?.customerId) ||
              normalizeIndonesianPhone(c.whatsapp || c.phone) === normalizedPhone
          )
        : undefined;

    const productName = orderForAi?.items[0]?.productName || convForAi?.agentSession?.productName;
    let engineUsed: 'GEMINI_AI' | 'RULE_ENGINE' = 'RULE_ENGINE';
    let result: AiChatClassificationResult = classifyInboundMessageDeterministic({
      text: input.text,
      partyType: input.partyType,
      partyName: input.senderName,
      order: orderForAi,
      productName,
      products: bizProducts,
      suppliers: bizSuppliers,
      customer: matchedCustomerForAi,
      conversationSession: convForAi?.agentSession,
      recentMessages: (convForAi?.messages || []).slice(-8),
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
            agentSession: convForAi?.agentSession,
            customerContext: matchedCustomerForAi
              ? {
                  name: matchedCustomerForAi.name,
                  city: matchedCustomerForAi.city,
                  segment: matchedCustomerForAi.segment,
                  defaultAddress: matchedCustomerForAi.addresses?.[0]
                    ? `${matchedCustomerForAi.addresses[0].street}, ${matchedCustomerForAi.addresses[0].city}`
                    : undefined,
                }
              : undefined,
            productsCatalog: bizProducts.slice(0, 15).map((p) => ({
              id: p.id,
              sku: p.sku,
              name: p.name,
              sellingPrice: p.sellingPrice,
              variants: p.variants.map((v) => ({ id: v.id, name: v.name })),
              primarySupplierId:
                p.supplierLinks.find((l) => l.isPrimary)?.supplierId ||
                p.supplierLinks[0]?.supplierId,
            })),
            recentMessages: (convForAi?.messages || []).slice(-6).map((m) => ({
              sender: m.sender,
              text: m.text,
            })),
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
              matchedProductId: gem.matchedProductId || result.matchedProductId,
              matchedVariantId: gem.matchedVariantId || result.matchedVariantId,
              matchedSupplierId: gem.matchedSupplierId || result.matchedSupplierId,
              requestedQuantity: gem.requestedQuantity || result.requestedQuantity,
              extractedOrderDraft: result.extractedOrderDraft,
              nextAgentSession: result.nextAgentSession,
              supplierStockCheckPrompt: result.supplierStockCheckPrompt,
              plannedActions: result.plannedActions,
            };
          }
        } else if (resp.status === 429 || resp.status === 403 || resp.status === 400) {
          const errBody = (await resp.json().catch(() => null)) as { message?: string } | null;
          if (errBody?.message) {
            get().pushToast({
              title: 'Agen Gemini AI Beralih ke Aturan Lokal',
              description: errBody.message,
              variant: 'warning',
            });
          }
        }
      } catch {
        // Keep deterministic classification result cleanly
      }
    }

    const actionsTaken: string[] = [];
    let effectiveOrderIdTarget = orderForAi?.id;
    let effectiveOrderForAi = orderForAi;
    const aiTime = new Date().toISOString();

    const activeBusiness =
      get().businesses.find((b) => b.id === get().activeBusinessId) || get().businesses[0];
    const businessName = activeBusiness?.name || 'Nusantara Living Co.';

    const createOrderAndInvoiceFromDraft = (
      targetConvId: string,
      draft: ExtractedOrderDraft,
      buyerName: string,
      buyerPhone: string,
      sessionSource?: ConversationAgentSession
    ): { order: Order; invoiceText: string } | null => {
      const st = get();
      const targetConvObj = st.conversations.find((c) => c.id === targetConvId);
      const inferredCity =
        draft.shippingAddress?.split(',').slice(-1)[0]?.trim() || 'Jakarta';

      let customerObj = st.customers.find(
        (c) =>
          c.id === (targetConvObj?.customerId || '') ||
          normalizeIndonesianPhone(c.whatsapp || c.phone) ===
            normalizeIndonesianPhone(buyerPhone)
      );

      if (!customerObj) {
        customerObj = st.addCustomer({
          name: draft.recipientName || buyerName || 'Pelanggan WhatsApp',
          phone: buyerPhone,
          whatsapp: normalizeIndonesianPhone(buyerPhone),
          email: '',
          city: inferredCity,
          segment: 'NEW',
          tags: ['Agen AI Chat'],
          addresses: [
            {
              id: `addr-ai-${Date.now()}`,
              label: 'Alamat Chat WA',
              recipient: draft.recipientName || buyerName,
              phone: normalizeIndonesianPhone(buyerPhone),
              street: draft.shippingAddress || inferredCity,
              city: inferredCity,
              province: 'Indonesia',
              postalCode: '',
              isDefault: true,
            },
          ],
          notes: [],
          followUpDate: null,
        });
      }

      const waChannel =
        st.channels.find(
          (ch) => ch.businessId === st.activeBusinessId && ch.type === 'WhatsApp'
        ) || st.channels.find((ch) => ch.businessId === st.activeBusinessId);
      if (!waChannel) return null;

      const payMethod: OrderPaymentMethod = draft.paymentMethod || 'TRANSFER_BANK';
      const created = st.createOrder({
        customerId: customerObj.id,
        channelId: waChannel.id,
        productId: draft.productId,
        variantId: draft.variantId,
        supplierId: draft.supplierId,
        quantity: draft.quantity,
        shippingFeeCharged: 15000,
        shippingProvider: draft.shippingProvider || 'JNE Reguler',
        shippingAddressOverride: draft.shippingAddress,
        paymentStatus: payMethod === 'COD' ? 'UNPAID' : 'PENDING',
        paymentMethod: payMethod,
        notes: 'Pesanan & invoice dibuat otomatis oleh Agen AI Chat.',
      });

      if (!created) return null;

      const invoiceText = buildBuyerInvoiceMessage({
        businessName,
        order: created,
        customer: customerObj,
      });

      const stockWasVerifiedByAi = Boolean(sessionSource?.stockVerifiedReady);

      set((s) => {
        const nextOrders = s.orders.map((o) => {
          if (o.id !== created.id) return o;
          const logs: OrderOperationalActionRecord[] = [
            {
              id: `op-ai-inv-${Date.now()}`,
              stage: o.fulfillmentStatus,
              actionCode: 'WA_KIRIM_INVOICE',
              label: 'Kirim Invoice Otomatis (Agen AI Chat)',
              actor: 'Agen AI Chat',
              timestamp: aiTime,
              channel: 'whatsapp',
              provider,
              targetParty: 'CUSTOMER',
              detail: `Pesanan & invoice otomatis diterbitkan dan dikirim ke ${customerObj!.name}`,
            },
          ];
          if (stockWasVerifiedByAi) {
            logs.push({
              id: `op-ai-stk-${Date.now()}`,
              stage: o.fulfillmentStatus,
              actionCode: 'WA_TANYA_STOK',
              label: 'Cek Stok Supplier Pra-Order (Agen AI)',
              actor: 'Agen AI Chat',
              timestamp: aiTime,
              channel: 'whatsapp',
              provider,
              targetParty: 'SUPPLIER',
              detail: `Stok ${draft.productName} dikonfirmasi READY oleh ${draft.supplierName}`,
            });
          }
          return {
            ...o,
            stockCheckStatus: stockWasVerifiedByAi
              ? ('STOCK_READY' as const)
              : o.stockCheckStatus,
            stockCheckRespondedAt: stockWasVerifiedByAi ? aiTime : o.stockCheckRespondedAt,
            stockCheckAvailableQty: stockWasVerifiedByAi
              ? sessionSource?.stockAvailableQty
              : o.stockCheckAvailableQty,
            stockCheckSummary: stockWasVerifiedByAi
              ? `Stok ${draft.productName} dikonfirmasi READY oleh ${draft.supplierName} via Agen AI`
              : o.stockCheckSummary,
            operationalLogs: [...logs, ...(o.operationalLogs || [])].slice(0, 30),
          };
        });

        const nextConvs = s.conversations.map((c) =>
          c.id === targetConvId
            ? {
                ...c,
                customerId: customerObj!.id,
                relatedOrderId: created.id,
                relatedOrderNumber: created.orderNumber,
                label: 'Order & Invoice' as const,
                agentSession: {
                  ...(c.agentSession || sessionSource || { stage: 'ORDER_CREATED' }),
                  stage: 'ORDER_CREATED' as const,
                  productId: draft.productId,
                  productName: draft.productName,
                  variantId: draft.variantId,
                  variantName: draft.variantName,
                  supplierId: draft.supplierId,
                  supplierName: draft.supplierName,
                  quantity: draft.quantity,
                  recipientName: draft.recipientName,
                  shippingAddress: draft.shippingAddress,
                  shippingProvider: draft.shippingProvider,
                  paymentMethod: payMethod,
                  missingFields: [],
                  updatedAt: aiTime,
                },
              }
            : c
        );

        const next = {
          ...s,
          orders: nextOrders,
          conversations: nextConvs,
        };
        persistSlice(next);
        return next;
      });

      const updatedOrder = get().orders.find((o) => o.id === created.id) || created;
      return { order: updatedOrder, invoiceText };
    };

    if (effectiveOrderIdTarget) {
      // 1. Customer Payment Confirmation -> Mark Claimed, Requires Manual Admin Confirmation
      if (result.markPaymentClaimPendingAdmin && aiConfig.autoProcessPaymentClaim) {
        set((s) => {
          const nextOrders = s.orders.map((o) =>
            o.id === effectiveOrderIdTarget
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
                title: `Konfirmasi Pembayaran Masuk (${effectiveOrderForAi?.orderNumber})`,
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
          `Order ${effectiveOrderForAi?.orderNumber} ditandai KLAIM SUDAH DIBAYAR (Menunggu Konfirmasi Admin)`
        );
      }

      // 2. Customer COD Ready
      if (result.markCodReady && aiConfig.autoApplyCodConfirm) {
        get().updateOrderPaymentValidation(effectiveOrderIdTarget, {
          codVerified: true,
          markPaymentCheckDone: true,
          paymentReference: inboundGatewayId,
          note: `Agen AI mendeteksi konfirmasi COD dari ${input.senderName}: "${input.text.slice(0, 60)}"`,
        });
        actionsTaken.push(
          `Konfirmasi COD (SIAP TERIMA) pada ${effectiveOrderForAi?.orderNumber} disahkan`
        );
      }

      // 3. Supplier Stock Response Detection (linked to an existing Order)
      if (input.partyType === 'SUPPLIER' && aiConfig.autoParseSupplierStock) {
        if (result.supplierStockOutcome === 'READY') {
          set((s) => {
            const next = {
              ...s,
              orders: s.orders.map((o) =>
                o.id === effectiveOrderIdTarget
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
          get().executeVerificationProcess(effectiveOrderIdTarget, 'supplier_stock', {
            explicitMethod: 'WA_SUPPLIER_STOCK',
            explicitEvidenceRef: inboundGatewayId,
            explicitSummary: `AI mendeteksi balasan READY dari ${input.senderName}: "${input.text.slice(0, 70)}"`,
          });
          actionsTaken.push(
            `Stok ${effectiveOrderForAi?.orderNumber} terdeteksi READY & terverifikasi`
          );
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
                if (o.id !== effectiveOrderIdTarget) return o;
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
                      ? `Stok Kosong: ${effectiveOrderForAi?.orderNumber}`
                      : `Stok Terbatas: ${effectiveOrderForAi?.orderNumber}`,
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
              ? `PO ${effectiveOrderForAi?.orderNumber} DITAHAN — stok supplier KOSONG`
              : `PO ${effectiveOrderForAi?.orderNumber} DITAHAN — stok supplier hanya ${result.supplierAvailableQty ?? 0}`
          );
        }
      }

      // 4. Supplier Tracking Number Extraction
      if (
        input.partyType === 'SUPPLIER' &&
        result.extractedTrackingNumber &&
        aiConfig.autoExtractTrackingNumber
      ) {
        get().updateOrderLogistics(effectiveOrderIdTarget, {
          trackingNumber: result.extractedTrackingNumber,
        });
        actionsTaken.push(
          `Resi ${result.extractedTrackingNumber} otomatis tersimpan ke ${effectiveOrderForAi?.orderNumber}`
        );
      }

      // 5. Supplier PO Confirmed
      if (input.partyType === 'SUPPLIER' && result.markPoConfirmed) {
        set((s) => {
          const nextPos = s.purchaseOrders.map((po) =>
            po.items.some((i) => i.orderId === effectiveOrderIdTarget) && !po.supplierConfirmedAt
              ? { ...po, supplierConfirmedAt: aiTime }
              : po
          );
          const next = { ...s, purchaseOrders: nextPos };
          persistSlice(next);
          return next;
        });
        actionsTaken.push(
          `Konfirmasi PO supplier dicatat pada ${effectiveOrderForAi?.orderNumber}`
        );
      }
    }

    // 6. PRE-ORDER CONVERSATIONAL WORKFLOWS (Outside `if (orderIdTarget)`)
    // 6A. Scenario B Turn 1: Buyer asks about/wants to buy product -> AI automatically messages Supplier WA to verify stock
    if (
      input.partyType === 'CUSTOMER' &&
      result.shouldCheckSupplierStockFirst &&
      result.matchedSupplierId &&
      aiConfig.autoCheckSupplierStockOnInquiry !== false
    ) {
      const targetSupplier = bizSuppliers.find((s) => s.id === result.matchedSupplierId);
      const targetProd = bizProducts.find((p) => p.id === result.matchedProductId);

      if (targetSupplier && targetProd) {
        const inquiryText =
          result.supplierStockCheckPrompt ||
          `Halo ${targetSupplier.contactPerson} (${targetSupplier.name}), mohon cek stok *${targetProd.name}* (${result.matchedVariantName || 'Standar'}) sebanyak *${result.requestedQuantity || 1} pcs* apakah READY kirim hari ini?`;

        const sentSup = await get().sendCommunicationMessage({
          partyType: 'SUPPLIER',
          partyId: targetSupplier.id,
          partyName: `${targetSupplier.name} (${targetSupplier.contactPerson})`,
          phone: targetSupplier.whatsapp,
          intent: 'TANYA_STOK',
          text: inquiryText,
          channel: 'whatsapp',
          provider,
          preserveSelectedConversation: true,
          suppressToast: true,
        });

        const baseSession: ConversationAgentSession = result.nextAgentSession || {
          stage: 'WAITING_SUPPLIER_STOCK',
          productId: targetProd.id,
          productName: targetProd.name,
          variantId: result.matchedVariantId,
          variantName: result.matchedVariantName,
          supplierId: targetSupplier.id,
          supplierName: targetSupplier.name,
          quantity: result.requestedQuantity || 1,
          updatedAt: aiTime,
        };

        set((s) => {
          const next = {
            ...s,
            conversations: s.conversations.map((c) => {
              if (c.id === resolvedConvId) {
                return {
                  ...c,
                  label: 'Tanya Produk' as const,
                  agentSession: {
                    ...baseSession,
                    linkedSupplierConversationId: sentSup.conversationId,
                    updatedAt: aiTime,
                  },
                };
              }
              if (c.id === sentSup.conversationId) {
                return {
                  ...c,
                  label: 'Supplier Stok' as const,
                  agentSession: {
                    stage: 'WAITING_SUPPLIER_STOCK' as const,
                    inquiryId: baseSession.inquiryId,
                    linkedCustomerConversationId: resolvedConvId,
                    productId: targetProd.id,
                    productName: targetProd.name,
                    variantId: result.matchedVariantId,
                    variantName: result.matchedVariantName,
                    supplierId: targetSupplier.id,
                    supplierName: targetSupplier.name,
                    quantity: baseSession.quantity || 1,
                    updatedAt: aiTime,
                  },
                };
              }
              return c;
            }),
          };
          persistSlice(next);
          return next;
        });

        actionsTaken.push(
          `Kirim WA TANYA_STOK otomatis ke ${targetSupplier.name} untuk ${targetProd.name} (${baseSession.quantity || 1}x)`
        );
      }
    }

    // 6B. Persist intermediate multi-turn agentSession updates on customer conversation (e.g. partial data)
    if (
      input.partyType === 'CUSTOMER' &&
      result.nextAgentSession &&
      !result.shouldCheckSupplierStockFirst &&
      !result.shouldCreateOrderAndInvoice
    ) {
      set((s) => {
        const next = {
          ...s,
          conversations: s.conversations.map((c) =>
            c.id === resolvedConvId
              ? {
                  ...c,
                  agentSession: result.nextAgentSession,
                }
              : c
          ),
        };
        persistSlice(next);
        return next;
      });
    }

    // 6C. Scenario B Turn 2: Supplier replies READY / EMPTY / PARTIAL to a pre-order inquiry -> notify Buyer proactively!
    const supConvSession = get().conversations.find((c) => c.id === resolvedConvId)?.agentSession;
    if (
      input.partyType === 'SUPPLIER' &&
      !effectiveOrderIdTarget &&
      supConvSession?.linkedCustomerConversationId &&
      supConvSession.stage === 'WAITING_SUPPLIER_STOCK' &&
      aiConfig.autoParseSupplierStock
    ) {
      const linkedBuyerConvId = supConvSession.linkedCustomerConversationId;
      const linkedBuyerConv = get().conversations.find((c) => c.id === linkedBuyerConvId);

      if (linkedBuyerConv) {
        const buyerSession = linkedBuyerConv.agentSession;
        const prodLabel = supConvSession.productName || buyerSession?.productName || 'produk pilihan Anda';
        const qtyNeeded = supConvSession.quantity || buyerSession?.quantity || 1;

        if (result.supplierStockOutcome === 'READY') {
          // Check if buyer already provided complete shipping address + payment method
          const buyerAlreadyHasCompleteData = Boolean(
            buyerSession?.shippingAddress &&
              buyerSession.shippingAddress.length >= 12 &&
              buyerSession.paymentMethod &&
              supConvSession.productId
          );

          if (buyerAlreadyHasCompleteData && aiConfig.autoCreateOrderOnConfirm !== false) {
            const draft: ExtractedOrderDraft = {
              productId: supConvSession.productId!,
              productName: prodLabel,
              variantId: supConvSession.variantId || buyerSession?.variantId || '',
              variantName: supConvSession.variantName || buyerSession?.variantName || 'Standar',
              supplierId: supConvSession.supplierId || buyerSession?.supplierId || '',
              supplierName: supConvSession.supplierName || input.senderName,
              quantity: qtyNeeded,
              recipientName: buyerSession?.recipientName || linkedBuyerConv.customerName,
              shippingAddress: buyerSession?.shippingAddress,
              shippingProvider: buyerSession?.shippingProvider || 'JNE Reguler',
              paymentMethod: buyerSession?.paymentMethod || 'TRANSFER_BANK',
            };
            const createdOutcome = createOrderAndInvoiceFromDraft(
              linkedBuyerConv.id,
              draft,
              linkedBuyerConv.customerName,
              linkedBuyerConv.phone || '',
              {
                ...buyerSession!,
                stockVerifiedReady: true,
                stockCheckOutcome: 'READY',
                stockAvailableQty: result.supplierAvailableQty,
              }
            );

            if (createdOutcome) {
              effectiveOrderIdTarget = createdOutcome.order.id;
              effectiveOrderForAi = createdOutcome.order;
              set((s) => {
                const next = {
                  ...s,
                  conversations: s.conversations.map((c) =>
                    c.id === resolvedConvId
                      ? {
                          ...c,
                          agentSession: {
                            ...supConvSession,
                            stage: 'ORDER_CREATED' as const,
                            stockVerifiedReady: true,
                            stockCheckOutcome: 'READY' as const,
                            stockAvailableQty: result.supplierAvailableQty,
                            updatedAt: aiTime,
                          },
                        }
                      : c
                  ),
                };
                persistSlice(next);
                return next;
              });
              const buyerNotifyText = `Kabar baik Kak ${linkedBuyerConv.customerName}! Stok *${prodLabel}* (${qtyNeeded}x) sudah kami konfirmasi *READY* di gudang.\nOk kita proses orderannya dan langsung buatkan invoicenya ya:\n\n${createdOutcome.invoiceText}`;
              await get().sendCommunicationMessage({
                partyType: 'CUSTOMER',
                partyId: linkedBuyerConv.customerId || linkedBuyerConv.id,
                partyName: linkedBuyerConv.customerName,
                phone: linkedBuyerConv.phone || '',
                intent: 'KIRIM_INVOICE',
                text: buyerNotifyText,
                channel: 'whatsapp',
                provider,
                conversationId: linkedBuyerConv.id,
                orderId: createdOutcome.order.id,
                preserveSelectedConversation: true,
                suppressToast: true,
              });
              actionsTaken.push(
                `Stok READY dari ${input.senderName} -> Pesanan ${createdOutcome.order.orderNumber} & Invoice otomatis dikirim ke ${linkedBuyerConv.customerName}`
              );
            }
          } else {
            const promptText = buildCustomerDataPromptReply({
              partyName: linkedBuyerConv.customerName,
              productName: prodLabel,
              quantity: qtyNeeded,
              knownAddress: buyerSession?.shippingAddress,
              knownProvider: buyerSession?.shippingProvider,
              knownPayment: buyerSession?.paymentMethod,
              confirmedStockReady: true,
            });

            set((s) => {
              const next = {
                ...s,
                conversations: s.conversations.map((c) => {
                  if (c.id === linkedBuyerConv.id) {
                    return {
                      ...c,
                      agentSession: {
                        ...(c.agentSession || {}),
                        stage: 'AWAITING_CUSTOMER_DATA_AND_PAYMENT' as const,
                        productId: supConvSession.productId || c.agentSession?.productId,
                        productName: prodLabel,
                        variantId: supConvSession.variantId || c.agentSession?.variantId,
                        variantName: supConvSession.variantName || c.agentSession?.variantName,
                        supplierId: supConvSession.supplierId || c.agentSession?.supplierId,
                        supplierName: supConvSession.supplierName || input.senderName,
                        quantity: qtyNeeded,
                        stockVerifiedReady: true,
                        stockCheckOutcome: 'READY' as const,
                        stockAvailableQty: result.supplierAvailableQty,
                        updatedAt: aiTime,
                      },
                    };
                  }
                  if (c.id === resolvedConvId) {
                    return {
                      ...c,
                      agentSession: {
                        ...supConvSession,
                        stage: 'AWAITING_CUSTOMER_DATA_AND_PAYMENT' as const,
                        stockVerifiedReady: true,
                        stockCheckOutcome: 'READY' as const,
                        stockAvailableQty: result.supplierAvailableQty,
                        updatedAt: aiTime,
                      },
                    };
                  }
                  return c;
                }),
              };
              persistSlice(next);
              return next;
            });

            await get().sendCommunicationMessage({
              partyType: 'CUSTOMER',
              partyId: linkedBuyerConv.customerId || linkedBuyerConv.id,
              partyName: linkedBuyerConv.customerName,
              phone: linkedBuyerConv.phone || '',
              intent: 'KIRIM_STATUS_STOK',
              text: promptText,
              channel: 'whatsapp',
              provider,
              conversationId: linkedBuyerConv.id,
              preserveSelectedConversation: true,
              suppressToast: true,
            });

            actionsTaken.push(
              `Kabar stok READY otomatis dikirim ke pembeli ${linkedBuyerConv.customerName} & meminta kelengkapan data + pembayaran`
            );
          }
        } else if (
          result.supplierStockOutcome === 'EMPTY' ||
          result.supplierStockOutcome === 'PARTIAL'
        ) {
          const buyerRejectText =
            result.supplierStockOutcome === 'EMPTY'
              ? `Mohon maaf Kak ${linkedBuyerConv.customerName}, setelah kami cek langsung ke gudang untuk *${prodLabel}*, stok saat ini sedang KOSONG / habis. Apakah kakak berkenan melihat alternatif varian atau produk serupa?`
              : `Halo Kak ${linkedBuyerConv.customerName}, setelah kami cek ke gudang untuk *${prodLabel}*, stok fisik saat ini hanya tersedia *${result.supplierAvailableQty ?? 0} pcs* (kebutuhan kakak ${qtyNeeded} pcs). Apakah berkenan disesuaikan jumlahnya?`;

          set((s) => {
            const next = {
              ...s,
              conversations: s.conversations.map((c) => {
                if (c.id === linkedBuyerConv.id) {
                  return {
                    ...c,
                    agentSession: {
                      ...(c.agentSession || {}),
                      stage: 'IDLE' as const,
                      stockVerifiedReady: false,
                      stockCheckOutcome: result.supplierStockOutcome,
                      stockAvailableQty: result.supplierAvailableQty ?? 0,
                      updatedAt: aiTime,
                    },
                  };
                }
                if (c.id === resolvedConvId) {
                  return {
                    ...c,
                    agentSession: {
                      ...supConvSession,
                      stage: 'IDLE' as const,
                      stockVerifiedReady: false,
                      stockCheckOutcome: result.supplierStockOutcome,
                      stockAvailableQty: result.supplierAvailableQty ?? 0,
                      updatedAt: aiTime,
                    },
                  };
                }
                return c;
              }),
            };
            persistSlice(next);
            return next;
          });

          await get().sendCommunicationMessage({
            partyType: 'CUSTOMER',
            partyId: linkedBuyerConv.customerId || linkedBuyerConv.id,
            partyName: linkedBuyerConv.customerName,
            phone: linkedBuyerConv.phone || '',
            intent: 'KIRIM_STATUS_STOK',
            text: buyerRejectText,
            channel: 'whatsapp',
            provider,
            conversationId: linkedBuyerConv.id,
            preserveSelectedConversation: true,
            suppressToast: true,
          });

          actionsTaken.push(
            `Kabari pembeli ${linkedBuyerConv.customerName}: stok ${prodLabel} ${result.supplierStockOutcome}`
          );
        }
      }
    }

    // 6D. Scenario A / Turn 4: Buyer confirmed & shipping+payment complete -> Create Real Order + Official Invoice!
    if (
      input.partyType === 'CUSTOMER' &&
      result.shouldCreateOrderAndInvoice &&
      result.extractedOrderDraft &&
      aiConfig.autoCreateOrderOnConfirm !== false
    ) {
      const currentSession = get().conversations.find((c) => c.id === resolvedConvId)?.agentSession;
      const createdOutcome = createOrderAndInvoiceFromDraft(
        resolvedConvId,
        result.extractedOrderDraft,
        input.senderName,
        normalizedPhone,
        currentSession
      );

      if (createdOutcome) {
        effectiveOrderIdTarget = createdOutcome.order.id;
        effectiveOrderForAi = createdOutcome.order;
        result = {
          ...result,
          suggestedAutoReply: `${result.suggestedAutoReply}\n\n${createdOutcome.invoiceText}`,
        };
        actionsTaken.push(
          `Pesanan baru ${createdOutcome.order.orderNumber} dibuat & invoice resmi dikirim ke chat ${input.senderName}`
        );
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
          intent: effectiveOrderForAi ? 'KIRIM_INVOICE' : 'UMUM',
          relatedOrderNumber: effectiveOrderForAi?.orderNumber,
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
          relatedOrderNumber: effectiveOrderForAi?.orderNumber,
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
          intent: result.shouldCreateOrderAndInvoice ? 'KIRIM_INVOICE' : 'UMUM',
          relatedOrderId: effectiveOrderIdTarget,
          relatedOrderNumber: effectiveOrderForAi?.orderNumber,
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
      relatedOrderId: effectiveOrderIdTarget,
      relatedOrderNumber: effectiveOrderForAi?.orderNumber,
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

      // Replay buffered OpenWA real-time mutation events (ack, delete, edit, reaction, session status)
      try {
        const evResp = await fetch('/api/communication/events');
        if (evResp.ok) {
          const evJson = (await evResp.json()) as {
            items?: Array<{
              type: string;
              gatewayMessageId?: string;
              phone?: string;
              status?: string;
              deletedBy?: 'AGENT' | 'CUSTOMER' | 'SUPPLIER';
              newText?: string;
              emoji?: string;
              sender?: 'AGENT' | 'CUSTOMER' | 'SUPPLIER';
              senderName?: string;
              sessionId?: string;
              qrDataUrl?: string;
              detail?: string;
              timestamp?: string;
            }>;
          };
          const bufferedEvents = [...(evJson.items || [])].reverse();
          for (const ev of bufferedEvents) {
            if (ev.type === 'message_ack' && ev.gatewayMessageId && ev.status) {
              get().applyMessageAckEvent({
                gatewayMessageId: ev.gatewayMessageId,
                phone: ev.phone,
                status: ev.status as 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'PLAYED' | 'FAILED',
                timestamp: ev.timestamp,
              });
            } else if (ev.type === 'message_deleted' && ev.gatewayMessageId) {
              get().applyMessageDeletedEvent({
                gatewayMessageId: ev.gatewayMessageId,
                phone: ev.phone,
                deletedBy: ev.deletedBy,
                timestamp: ev.timestamp,
              });
            } else if (ev.type === 'message_edited' && ev.gatewayMessageId && ev.newText) {
              get().applyMessageEditedEvent({
                gatewayMessageId: ev.gatewayMessageId,
                phone: ev.phone,
                newText: ev.newText,
                timestamp: ev.timestamp,
              });
            } else if (ev.type === 'message_reaction' && ev.gatewayMessageId) {
              get().applyMessageReactionEvent({
                gatewayMessageId: ev.gatewayMessageId,
                phone: ev.phone,
                emoji: ev.emoji || '',
                sender: ev.sender || 'CUSTOMER',
                senderName: ev.senderName,
                timestamp: ev.timestamp,
              });
            } else if (ev.type === 'session_status' && ev.sessionId && ev.status) {
              get().applyOpenWaSessionEvent({
                sessionId: ev.sessionId,
                status: ev.status,
                qrDataUrl: ev.qrDataUrl,
                detail: ev.detail,
                timestamp: ev.timestamp,
              });
            }
          }
        }
      } catch {
        // ignore optional realtime replay errors
      }

      return added;
    } catch {
      return 0;
    }
  },

  applyMessageAckEvent: (input) => {
    const rankMap: Record<string, number> = {
      FAILED: -1,
      QUEUED: 0,
      SENT: 1,
      DELIVERED: 2,
      READ: 3,
      PLAYED: 4,
    };
    const now = input.timestamp || new Date().toISOString();
    set((s) => {
      let changed = false;
      const nextConversations = s.conversations.map((conv) => {
        let convChanged = false;
        const nextMessages = conv.messages.map((msg) => {
          const matchesId =
            msg.gatewayMessageId === input.gatewayMessageId || msg.id === input.gatewayMessageId;
          if (!matchesId) return msg;
          const currentRank = rankMap[msg.deliveryStatus || 'SENT'] ?? 1;
          const nextRank = rankMap[input.status] ?? 1;
          if (input.status !== 'FAILED' && nextRank < currentRank) {
            return msg;
          }
          if (msg.deliveryStatus === input.status) return msg;
          convChanged = true;
          changed = true;
          return {
            ...msg,
            deliveryStatus: input.status,
            deliveredAt:
              input.status === 'DELIVERED' || input.status === 'READ' || input.status === 'PLAYED'
                ? msg.deliveredAt || now
                : msg.deliveredAt,
            readAt:
              input.status === 'READ' || input.status === 'PLAYED' ? msg.readAt || now : msg.readAt,
          };
        });
        return convChanged ? { ...conv, messages: nextMessages } : conv;
      });

      const nextLogs = (s.communicationLogs || []).map((log) => {
        if (log.gatewayMessageId !== input.gatewayMessageId) return log;
        const mappedStatus =
          input.status === 'READ' || input.status === 'PLAYED'
            ? ('READ' as const)
            : input.status === 'DELIVERED'
              ? ('DELIVERED' as const)
              : input.status === 'FAILED'
                ? ('FAILED' as const)
                : log.status;
        if (mappedStatus === log.status) return log;
        changed = true;
        return { ...log, status: mappedStatus };
      });

      if (!changed) return s;
      const next = {
        ...s,
        conversations: nextConversations,
        communicationLogs: nextLogs,
      };
      persistSlice(next);
      return next;
    });
  },

  applyMessageDeletedEvent: (input) => {
    const now = input.timestamp || new Date().toISOString();
    set((s) => {
      let changed = false;
      const nextConversations = s.conversations.map((conv) => {
        let convChanged = false;
        const nextMessages = conv.messages.map((msg) => {
          const matchesId =
            msg.gatewayMessageId === input.gatewayMessageId || msg.id === input.gatewayMessageId;
          if (!matchesId) return msg;
          if (msg.isDeleted) return msg;
          convChanged = true;
          changed = true;
          return {
            ...msg,
            isDeleted: true,
            deletedAt: now,
            deletedBy:
              input.deletedBy || (msg.sender === 'AGENT' ? 'AGENT' : conv.partyType || 'CUSTOMER'),
            originalText: msg.originalText || msg.text,
          };
        });
        return convChanged ? { ...conv, messages: nextMessages } : conv;
      });

      const nextLogs = (s.communicationLogs || []).map((log) => {
        if (log.gatewayMessageId !== input.gatewayMessageId) return log;
        if (log.status === 'DELETED') return log;
        changed = true;
        return { ...log, status: 'DELETED' as const };
      });

      if (!changed) return s;
      const next = {
        ...s,
        conversations: nextConversations,
        communicationLogs: nextLogs,
      };
      persistSlice(next);
      return next;
    });
  },

  applyMessageEditedEvent: (input) => {
    const cleanText = input.newText.trim();
    if (!cleanText) return;
    const now = input.timestamp || new Date().toISOString();
    set((s) => {
      let changed = false;
      const nextConversations = s.conversations.map((conv) => {
        let convChanged = false;
        const nextMessages = conv.messages.map((msg) => {
          const matchesId =
            msg.gatewayMessageId === input.gatewayMessageId || msg.id === input.gatewayMessageId;
          if (!matchesId || msg.isDeleted) return msg;
          if (msg.text === cleanText && msg.isEdited) return msg;
          convChanged = true;
          changed = true;
          return {
            ...msg,
            originalText: msg.originalText || msg.text,
            text: cleanText,
            isEdited: true,
            editedAt: now,
          };
        });
        return convChanged ? { ...conv, messages: nextMessages } : conv;
      });
      if (!changed) return s;
      const next = { ...s, conversations: nextConversations };
      persistSlice(next);
      return next;
    });
  },

  applyMessageReactionEvent: (input) => {
    const now = input.timestamp || new Date().toISOString();
    set((s) => {
      let changed = false;
      const nextConversations = s.conversations.map((conv) => {
        let convChanged = false;
        const nextMessages = conv.messages.map((msg) => {
          const matchesId =
            msg.gatewayMessageId === input.gatewayMessageId || msg.id === input.gatewayMessageId;
          if (!matchesId) return msg;
          const existing = msg.reactions || [];
          const resolvedSender =
            input.sender === 'AGENT'
              ? ('AGENT' as const)
              : conv.partyType === 'SUPPLIER'
                ? ('SUPPLIER' as const)
                : ('CUSTOMER' as const);
          const filtered = existing.filter((r) => r.sender !== resolvedSender);
          const nextReactions = input.emoji
            ? [
                ...filtered,
                {
                  emoji: input.emoji,
                  sender: resolvedSender,
                  senderName:
                    input.senderName ||
                    (resolvedSender === 'AGENT' ? s.activeOperatorName : conv.customerName),
                  timestamp: now,
                },
              ]
            : filtered;
          convChanged = true;
          changed = true;
          return { ...msg, reactions: nextReactions };
        });
        return convChanged ? { ...conv, messages: nextMessages } : conv;
      });
      if (!changed) return s;
      const next = { ...s, conversations: nextConversations };
      persistSlice(next);
      return next;
    });
  },

  applyConversationPresenceEvent: (input) => {
    const norm = normalizeIndonesianPhone(input.phone || '');
    if (!norm) return;
    const now = input.timestamp || new Date().toISOString();
    set((s) => {
      let changed = false;
      const nextConversations = s.conversations.map((conv) => {
        if (normalizeIndonesianPhone(conv.phone || '') !== norm) return conv;
        changed = true;
        return {
          ...conv,
          presenceStatus: input.status,
          presenceUpdatedAt: now,
        };
      });
      return changed ? { ...s, conversations: nextConversations } : s;
    });
  },

  applyOpenWaSessionEvent: (input) => {
    set((s) => ({
      ...s,
      openWaSessionState: {
        sessionId: input.sessionId,
        status: input.status,
        qrDataUrl: input.qrDataUrl ?? s.openWaSessionState?.qrDataUrl,
        detail: input.detail ?? s.openWaSessionState?.detail,
        realtimeConnected:
          input.realtimeConnected ?? s.openWaSessionState?.realtimeConnected ?? false,
        updatedAt: input.timestamp || new Date().toISOString(),
      },
    }));
  },

  markConversationRead: async (conversationId) => {
    const state = get();
    const conv = state.conversations.find((c) => c.id === conversationId);
    if (!conv) return;

    const unreadInbound = conv.messages.filter(
      (m) => m.sender !== 'AGENT' && m.deliveryStatus !== 'READ' && !m.isDeleted
    );
    const messageIds = unreadInbound.map((m) => m.gatewayMessageId || m.id);
    const now = new Date().toISOString();

    if ((conv.unreadCount || 0) > 0 || unreadInbound.length > 0) {
      set((s) => {
        const next = {
          ...s,
          conversations: s.conversations.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  unreadCount: 0,
                  messages: c.messages.map((m) =>
                    m.sender !== 'AGENT' && !m.isDeleted
                      ? { ...m, deliveryStatus: 'READ' as const, readAt: m.readAt || now }
                      : m
                  ),
                }
              : c
          ),
        };
        persistSlice(next);
        return next;
      });
    }

    if (!conv.phone) return;
    try {
      await fetch('/api/communication/openwa/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: conv.phone,
          messageIds,
        }),
      });
    } catch {
      // ignore offline preview error
    }
  },

  editConversationMessage: async (conversationId, messageId, newText) => {
    const trimmed = newText.trim();
    if (!trimmed) return false;
    const state = get();
    const conv = state.conversations.find((c) => c.id === conversationId);
    const msg = conv?.messages.find((m) => m.id === messageId);
    if (!conv || !msg || msg.isDeleted) return false;

    const targetGatewayId = msg.gatewayMessageId || msg.id;
    get().applyMessageEditedEvent({
      gatewayMessageId: targetGatewayId,
      phone: conv.phone,
      newText: trimmed,
    });

    try {
      const resp = await fetch('/api/communication/openwa/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: conv.phone || '',
          messageId: targetGatewayId,
          text: trimmed,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as { ok?: boolean; detail?: string };
      get().pushToast({
        title: 'Pesan Diperbarui',
        description: json.detail || 'Perubahan teks pesan tersinkronisasi secara real-time.',
        variant: resp.ok && json.ok !== false ? 'success' : 'warning',
      });
      return resp.ok && json.ok !== false;
    } catch {
      return true;
    }
  },

  deleteConversationMessage: async (conversationId, messageId, forEveryone = true) => {
    const state = get();
    const conv = state.conversations.find((c) => c.id === conversationId);
    const msg = conv?.messages.find((m) => m.id === messageId);
    if (!conv || !msg || msg.isDeleted) return false;

    const targetGatewayId = msg.gatewayMessageId || msg.id;
    get().applyMessageDeletedEvent({
      gatewayMessageId: targetGatewayId,
      phone: conv.phone,
      deletedBy: 'AGENT',
    });

    try {
      const resp = await fetch('/api/communication/openwa/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: conv.phone || '',
          messageId: targetGatewayId,
          forEveryone,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as { ok?: boolean; detail?: string };
      get().pushToast({
        title: forEveryone ? 'Pesan Dihapus untuk Semua' : 'Pesan Dihapus',
        description: json.detail || 'Status penghapusan pesan disinkronkan secara real-time.',
        variant: resp.ok && json.ok !== false ? 'info' : 'warning',
      });
      return resp.ok && json.ok !== false;
    } catch {
      return true;
    }
  },

  reactConversationMessage: async (conversationId, messageId, emoji) => {
    const state = get();
    const conv = state.conversations.find((c) => c.id === conversationId);
    const msg = conv?.messages.find((m) => m.id === messageId);
    if (!conv || !msg || msg.isDeleted) return false;

    const existingOwn = (msg.reactions || []).find((r) => r.sender === 'AGENT');
    const nextEmoji = existingOwn?.emoji === emoji ? '' : emoji;
    const targetGatewayId = msg.gatewayMessageId || msg.id;

    get().applyMessageReactionEvent({
      gatewayMessageId: targetGatewayId,
      phone: conv.phone,
      emoji: nextEmoji,
      sender: 'AGENT',
      senderName: state.activeOperatorName,
    });

    try {
      const resp = await fetch('/api/communication/openwa/react', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: conv.phone || '',
          messageId: targetGatewayId,
          reaction: nextEmoji,
        }),
      });
      return resp.ok;
    } catch {
      return true;
    }
  },

  sendConversationTyping: async (conversationId, typingState) => {
    const conv = get().conversations.find((c) => c.id === conversationId);
    if (!conv?.phone) return;
    try {
      await fetch('/api/communication/openwa/typing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: conv.phone,
          state: typingState,
        }),
      });
    } catch {
      // ignore typing network failure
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

  restoreBackupData: (data) => {
    const state = get();
    if (!getRolePermissions(state.activeRole).canRestoreBackup) {
      get().pushToast({
        title: 'Akses Ditolak (RBAC)',
        description: 'Hanya peran Owner yang diizinkan memulihkan seluruh cadangan toko JSON.',
        variant: 'error',
      });
      return false;
    }

    const hydrated: DropshipStateData = {
      ...data,
      orders: (data.orders || []).map(upgradeHydratedOrder),
    };
    repository.save(hydrated);
    set((s) => ({
      ...s,
      ...hydrated,
      selectedSupplierId: null,
      selectedOrderId: null,
      selectedProgressOrderId: null,
      selectedLabelOrderId: null,
      selectedCustomerId: null,
      selectedPoId: null,
      active3DPulse: null,
    }));
    get().pushToast({
      title: 'Cadangan JSON Berhasil Dipulihkan',
      description: `${hydrated.businesses.length} bisnis & ${hydrated.orders.length} pesanan telah dimuat.`,
      variant: 'success',
    });
    return true;
  },

  recordOrderRtsReturn: (orderId, input) => {
    const state = get();
    if (!getRolePermissions(state.activeRole).canRecordRtsLoss) {
      get().pushToast({
        title: 'Akses Ditolak (RBAC)',
        description: `Peran "${state.activeRole}" tidak memiliki izin mencatat beban RTS & retur.`,
        variant: 'error',
      });
      return false;
    }

    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;
    const nowIso = new Date().toISOString();
    const dateKey = nowIso.slice(0, 10);
    const loss = calculateRtsLossSummary(input);
    const actor = state.activeOperatorName || state.player.ownerName;

    set((s) => {
      const nextTxs: FinanceTransaction[] = [...s.transactions];
      if (loss.returnShippingFee > 0) {
        nextTxs.unshift({
          id: `tx-rts-ship-${Date.now()}`,
          businessId: s.activeBusinessId,
          transactionCode: `TRX-RTS-${String(nextTxs.length + 101).padStart(4, '0')}`,
          date: dateKey,
          category: 'ONGKOS_KIRIM',
          description: `Beban ongkir retur RTS ${order.orderNumber} (${order.shippingProvider})`,
          amount: loss.returnShippingFee,
          type: 'OUTFLOW',
          relatedOrderId: order.id,
          relatedOrderNumber: order.orderNumber,
          paymentMethod: 'KAS',
          status: 'SETTLED',
          sourceType: 'ACTUAL',
        });
      }
      if (loss.damagedCogsLoss > 0) {
        nextTxs.unshift({
          id: `tx-rts-dmg-${Date.now() + 1}`,
          businessId: s.activeBusinessId,
          transactionCode: `TRX-DMG-${String(nextTxs.length + 102).padStart(4, '0')}`,
          date: dateKey,
          category: 'OPERASIONAL',
          description: `Kerugian barang rusak/hilang RTS ${order.orderNumber}`,
          amount: loss.damagedCogsLoss,
          type: 'OUTFLOW',
          relatedOrderId: order.id,
          relatedOrderNumber: order.orderNumber,
          paymentMethod: 'KAS',
          status: 'SETTLED',
          sourceType: 'ACTUAL',
        });
      }
      if (loss.refundAmount > 0) {
        nextTxs.unshift({
          id: `tx-rts-ref-${Date.now() + 2}`,
          businessId: s.activeBusinessId,
          transactionCode: `TRX-REF-${String(nextTxs.length + 103).padStart(4, '0')}`,
          date: dateKey,
          category: 'REFUND_PELANGGAN',
          description: `Refund pembeli untuk ${order.orderNumber}`,
          amount: loss.refundAmount,
          type: 'OUTFLOW',
          relatedOrderId: order.id,
          relatedOrderNumber: order.orderNumber,
          paymentMethod: 'TRANSFER_BCA',
          status: 'SETTLED',
          sourceType: 'ACTUAL',
        });
      }

      const nextOrders = s.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              fulfillmentStatus: input.outcome,
              paymentStatus: input.outcome === 'REFUNDED' ? ('REFUNDED' as const) : o.paymentStatus,
              internalNotes: `${o.internalNotes ? o.internalNotes + ' | ' : ''}RTS/Retur dicatat: total beban ${formatIDR(loss.totalCashLoss)}. ${input.note || ''}`.trim(),
              statusHistory: [
                ...o.statusHistory,
                {
                  id: `osh-${Date.now()}-rts`,
                  fromStatus: o.fulfillmentStatus,
                  toStatus: input.outcome,
                  changedBy: actor,
                  note:
                    input.note ||
                    `Alur RTS/Retur (${input.outcome}): ongkir retur ${formatIDR(loss.returnShippingFee)}, kerusakan ${formatIDR(loss.damagedCogsLoss)}, refund ${formatIDR(loss.refundAmount)}`,
                  timestamp: nowIso,
                },
              ],
            }
          : o
      );

      const nextCustomers = s.customers.map((c) =>
        c.id === order.customerId
          ? {
              ...c,
              segment: c.segment === 'NEW' ? ('AT_RISK' as const) : c.segment,
              notes: [
                {
                  id: `cn-${Date.now()}-rts`,
                  author: actor,
                  content: `Paket ${order.orderNumber} ${input.outcome} (${order.shippingProvider}). Beban kerugian ${formatIDR(loss.totalCashLoss)}.`,
                  type: 'COMPLAINT' as const,
                  createdAt: nowIso,
                  resolved: false,
                },
                ...c.notes,
              ],
            }
          : c
      );

      const nextShipments = s.shipments.map((sh) =>
        sh.orderId === orderId ? { ...sh, status: 'FAILED' as const } : sh
      );

      const next = {
        ...s,
        orders: nextOrders,
        customers: nextCustomers,
        shipments: nextShipments,
        transactions: nextTxs,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `RTS / Retur ${order.orderNumber} Dicatat`,
      description: `Beban kerugian ${formatIDR(loss.totalCashLoss)} otomatis masuk ke Laba Rugi Keuangan.`,
      variant: 'warning',
    });
    return true;
  },

  reconcileBankMutations: (matches) => {
    const state = get();
    if (!getRolePermissions(state.activeRole).canReconcileMutations) {
      get().pushToast({
        title: 'Akses Ditolak (RBAC)',
        description: `Peran "${state.activeRole}" tidak diizinkan merekonsiliasi mutasi bank. Gunakan Finance Officer atau Owner.`,
        variant: 'error',
      });
      return 0;
    }

    if (matches.length === 0) return 0;
    const nowIso = new Date().toISOString();
    const actor = state.activeOperatorName || state.player.ownerName;
    const matchMap = new Map(matches.map((m) => [m.orderId, m]));

    set((s) => {
      const nextTxs = [...s.transactions];
      const nextOrders = s.orders.map((o) => {
        const m = matchMap.get(o.id);
        if (!m) return o;
        const nextEvidence: OrderVerificationEvidence = {
          ...(o.verificationEvidence || {}),
          payment: {
            key: 'payment',
            verified: true,
            method: m.mutationSource.includes('ESCROW') ? 'AUTO_GATEWAY' : 'MANUAL_MUTATION',
            executedBy: actor,
            executedAt: nowIso,
            evidenceRef: `${m.mutationSource}:${m.mutationId}`,
            summary: `Rekonsiliasi mutasi ${m.mutationSource} sebesar ${formatIDR(m.receivedAmount)}`,
          },
        };

        // Record inflow if not already recorded for this order
        const hasInflow = nextTxs.some(
          (t) => t.relatedOrderId === o.id && t.category === 'PENJUALAN_ORDER' && t.type === 'INFLOW'
        );
        if (!hasInflow) {
          nextTxs.unshift({
            id: `tx-rec-in-${Date.now()}-${o.id}`,
            businessId: s.activeBusinessId,
            transactionCode: `TRX-REC-${String(nextTxs.length + 101).padStart(4, '0')}`,
            date: m.mutationDate.slice(0, 10),
            category: 'PENJUALAN_ORDER',
            description: `Penerimaan ${m.mutationSource} ${o.orderNumber} (${o.customerName})`,
            amount: m.receivedAmount,
            type: 'INFLOW',
            relatedOrderId: o.id,
            relatedOrderNumber: o.orderNumber,
            paymentMethod: m.mutationSource.includes('ESCROW') ? 'MARKETPLACE_ESCROW' : 'TRANSFER_BCA',
            status: 'SETTLED',
            sourceType: 'ACTUAL',
          });
        }

        if (m.marketplaceFeeVariance > 0) {
          nextTxs.unshift({
            id: `tx-rec-fee-${Date.now()}-${o.id}`,
            businessId: s.activeBusinessId,
            transactionCode: `TRX-FEE-${String(nextTxs.length + 102).padStart(4, '0')}`,
            date: m.mutationDate.slice(0, 10),
            category: 'BIAYA_MARKETPLACE',
            description: `Potongan admin/afiliasi ${m.mutationSource} ${o.orderNumber}`,
            amount: m.marketplaceFeeVariance,
            type: 'OUTFLOW',
            relatedOrderId: o.id,
            relatedOrderNumber: o.orderNumber,
            paymentMethod: m.mutationSource.includes('ESCROW') ? 'MARKETPLACE_ESCROW' : 'TRANSFER_BCA',
            status: 'SETTLED',
            sourceType: 'ACTUAL',
          });
        }

        return {
          ...o,
          paymentStatus: 'PAID' as const,
          paymentClaimStatus: 'ADMIN_CONFIRMED' as const,
          paymentReference: `${m.mutationSource}:${m.mutationId}`,
          paymentAdminConfirmedAt: nowIso,
          paymentAdminConfirmedBy: actor,
          verificationEvidence: nextEvidence,
          verificationChecklist: deriveChecklistFromEvidenceMap(nextEvidence),
          statusHistory: [
            ...o.statusHistory,
            {
              id: `osh-${Date.now()}-rec-${o.id}`,
              fromStatus: o.fulfillmentStatus,
              toStatus: o.fulfillmentStatus,
              changedBy: actor,
              note: `Cocok mutasi ${m.mutationSource} (${formatIDR(m.receivedAmount)}${m.marketplaceFeeVariance > 0 ? `, selisih biaya ${formatIDR(m.marketplaceFeeVariance)}` : ''})`,
              timestamp: nowIso,
            },
          ],
        };
      });

      const next = {
        ...s,
        orders: nextOrders,
        transactions: nextTxs,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `${matches.length} Pesanan Berhasil Direkonsiliasi`,
      description: 'Status bayar disahkan lunas & selisih biaya marketplace tercatat di Keuangan.',
      variant: 'success',
    });
    return matches.length;
  },

  syncWaybillTracking: (orderId, result) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return;
    const nowIso = new Date().toISOString();
    const actor = state.activeOperatorName || state.player.ownerName;

    set((s) => {
      const nextShipments = s.shipments.map((sh) => {
        if (sh.orderId !== orderId) return sh;
        const mappedStatus =
          result.status === 'DELIVERED'
            ? ('DELIVERED' as const)
            : result.status === 'FAILED'
              ? ('FAILED' as const)
              : ('IN_TRANSIT' as const);
        return {
          ...sh,
          status: mappedStatus,
          deliveredAt: result.deliveredAt || sh.deliveredAt,
        };
      });

      const nextOrders = s.orders.map((o) => {
        if (o.id !== orderId) return o;
        let nextFulfillment = o.fulfillmentStatus;
        if (result.status === 'DELIVERED' && o.fulfillmentStatus === 'SHIPPED') {
          nextFulfillment = 'DELIVERED';
        } else if (result.status === 'FAILED' && o.fulfillmentStatus === 'SHIPPED') {
          nextFulfillment = 'FAILED DELIVERY';
        }
        return {
          ...o,
          fulfillmentStatus: nextFulfillment,
          statusHistory: [
            ...o.statusHistory,
            {
              id: `osh-${Date.now()}-wb`,
              fromStatus: o.fulfillmentStatus,
              toStatus: nextFulfillment,
              changedBy: actor,
              note: `Lacak Resi (${result.courierName} ${result.waybill}): ${result.summary}`,
              timestamp: nowIso,
            },
          ],
          operationalLogs: [
            {
              id: `op-${Date.now()}-wb`,
              stage: nextFulfillment,
              actionCode: `WAYBILL_${result.status}`,
              label: `Cek Resi Otomatis (${result.status})`,
              actor,
              timestamp: nowIso,
              detail: result.summary,
            },
            ...(o.operationalLogs || []),
          ].slice(0, 30),
        };
      });

      const nextNotifs = result.codRiskAlert
        ? [
            {
              id: `notif-wb-${Date.now()}`,
              title:
                result.status === 'FAILED'
                  ? `Peringatan Dini RTS: ${order.orderNumber}`
                  : `Paket COD Tertahan: ${order.orderNumber}`,
              message: result.summary,
              timestamp: nowIso,
              read: false,
              module: 'fulfillment' as NavPage,
            },
            ...s.notifications,
          ]
        : s.notifications;

      const next = {
        ...s,
        shipments: nextShipments,
        orders: nextOrders,
        notifications: nextNotifs,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Status Resi ${result.waybill}: ${result.status}`,
      description: result.summary,
      variant: result.codRiskAlert ? 'warning' : 'success',
    });
  },

  rollbackOrderStage: (orderId, targetStage, options) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;
    if (!canRollbackOrderToStage(order.fulfillmentStatus, targetStage, order.statusHistory)) {
      get().pushToast({
        title: 'Tidak Dapat Mundur ke Tahap Ini',
        description: `Status ${ORDER_STATUS_META[order.fulfillmentStatus].label} tidak dapat diatur ulang ke ${ORDER_STATUS_META[targetStage].label}.`,
        variant: 'warning',
      });
      return false;
    }

    const nowIso = new Date().toISOString();
    const actor = state.activeOperatorName || state.player.ownerName;
    const targetIdx = ORDER_WORKFLOW_SEQUENCE.indexOf(targetStage);
    const verIdx = ORDER_WORKFLOW_SEQUENCE.indexOf('VERIFICATION');
    const waitIdx = ORDER_WORKFLOW_SEQUENCE.indexOf('WAITING FOR SUPPLIER');
    const rtsIdx = ORDER_WORKFLOW_SEQUENCE.indexOf('READY TO SHIP');
    const isRerun = Boolean(options?.rerun);

    set((s) => {
      const nextStageResets: Partial<Record<OrderStatus, string>> = {
        ...(order.stageResetTimestamps || {}),
      };
      if (targetIdx >= 0) {
        for (let i = targetIdx; i < ORDER_WORKFLOW_SEQUENCE.length; i += 1) {
          nextStageResets[ORDER_WORKFLOW_SEQUENCE[i]] = nowIso;
        }
      }

      // Unlink/revert unshipped POs when rolling back before VERIFIED or WAITING FOR SUPPLIER
      const nextPurchaseOrders = s.purchaseOrders
        .map((po) => {
          const hasOrder = po.items.some((item) => item.orderId === orderId);
          if (!hasOrder) return po;

          if (targetIdx <= verIdx && !po.isPaid && po.status !== 'SHIPPED' && po.status !== 'COMPLETED') {
            const remainingItems = po.items.filter((item) => item.orderId !== orderId);
            const expectedCost = remainingItems.reduce((sum, i) => sum + i.expectedCost, 0);
            const actualCost = remainingItems.reduce((sum, i) => sum + i.actualCost, 0);
            return {
              ...po,
              items: remainingItems,
              totalExpectedCost: expectedCost,
              totalActualCost: actualCost,
            };
          }

          if (targetIdx <= waitIdx && po.status !== 'SHIPPED' && po.status !== 'COMPLETED') {
            return {
              ...po,
              status: 'SENT_TO_SUPPLIER' as const,
              supplierConfirmedAt: null,
            };
          }

          if (targetIdx <= rtsIdx && po.status === 'SHIPPED' && !po.isPaid) {
            return {
              ...po,
              status: 'PROCESSING' as const,
            };
          }

          return po;
        })
        .filter((po) => po.items.length > 0);

      const nextShipments =
        targetIdx <= rtsIdx
          ? s.shipments.map((sh) =>
              sh.orderId === orderId && sh.status !== 'DELIVERED'
                ? {
                    ...sh,
                    status: 'PREPARING' as const,
                    trackingNumber: targetIdx < rtsIdx || isRerun ? '' : sh.trackingNumber,
                  }
                : sh
            )
          : s.shipments;

      const clearVerification = targetIdx <= verIdx;
      const clearTracking = targetIdx < rtsIdx || (targetStage === 'READY TO SHIP' && isRerun);
      const nextOrders = s.orders.map((o) => {
        if (o.id !== orderId) return o;
        const noteText =
          options?.note ||
          (isRerun
            ? `Progress diproses ulang dari tahap ${ORDER_STATUS_META[targetStage].label}`
            : `Progress dibatalkan / diatur ulang ke tahap ${ORDER_STATUS_META[targetStage].label}`);

        return {
          ...o,
          fulfillmentStatus: targetStage,
          trackingNumber: clearTracking ? '' : o.trackingNumber,
          verificationEvidence: clearVerification ? {} : o.verificationEvidence,
          verificationChecklist: clearVerification
            ? deriveChecklistFromEvidenceMap({})
            : o.verificationChecklist,
          codVerifiedAt: clearVerification ? undefined : o.codVerifiedAt,
          codVerificationNote: clearVerification ? undefined : o.codVerificationNote,
          stockCheckStatus: clearVerification ? ('IDLE' as const) : o.stockCheckStatus,
          stockCheckAvailableQty: clearVerification ? undefined : o.stockCheckAvailableQty,
          stockCheckSummary: clearVerification ? undefined : o.stockCheckSummary,
          stageResetTimestamps: nextStageResets,
          wizardStepResets: {},
          statusHistory: [
            ...o.statusHistory,
            {
              id: `osh-${Date.now()}-rb`,
              fromStatus: o.fulfillmentStatus,
              toStatus: targetStage,
              changedBy: actor,
              note: noteText,
              timestamp: nowIso,
            },
          ],
          operationalLogs: [
            {
              id: `op-${Date.now()}-rb`,
              stage: targetStage,
              actionCode: isRerun ? 'STAGE_REPLAY' : 'STAGE_ROLLBACK',
              label: isRerun
                ? `Proses Ulang dari ${ORDER_STATUS_META[targetStage].label}`
                : `Atur Ulang Tahap ke ${ORDER_STATUS_META[targetStage].label}`,
              actor,
              timestamp: nowIso,
              detail: noteText,
            },
            ...(o.operationalLogs || []),
          ].slice(0, 30),
        };
      });

      const next = {
        ...s,
        orders: nextOrders,
        purchaseOrders: nextPurchaseOrders,
        shipments: nextShipments,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: isRerun
        ? `${order.orderNumber} Diproses Ulang dari ${ORDER_STATUS_META[targetStage].label}`
        : `${order.orderNumber} Diatur Ulang ke ${ORDER_STATUS_META[targetStage].label}`,
      description: isRerun
        ? 'Wizard tahap siap dieksekusi ulang dari Langkah 1.'
        : 'Tahap dikembalikan agar dapat diperiksa dan diproses kembali.',
      variant: 'info',
    });
    return true;
  },

  cancelOrderStage: (orderId, note) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;
    if (!canCancelOrderAtStage(order.fulfillmentStatus)) {
      get().pushToast({
        title: 'Pesanan Tidak Dapat Dibatalkan Langsung',
        description: `Tahap ${ORDER_STATUS_META[order.fulfillmentStatus].label} sudah melewati proses pengiriman atau berstatus final.`,
        variant: 'warning',
      });
      return false;
    }

    const nowIso = new Date().toISOString();
    const actor = state.activeOperatorName || state.player.ownerName;
    const cancelNote =
      note ||
      `Dibatalkan pada tahap ${ORDER_STATUS_META[order.fulfillmentStatus].label} oleh ${actor}`;

    set((s) => {
      const nextPurchaseOrders = s.purchaseOrders
        .map((po) => {
          if (po.isPaid || po.status === 'SHIPPED' || po.status === 'COMPLETED') return po;
          if (!po.items.some((i) => i.orderId === orderId)) return po;
          const remaining = po.items.filter((i) => i.orderId !== orderId);
          return {
            ...po,
            items: remaining,
            totalExpectedCost: remaining.reduce((sum, i) => sum + i.expectedCost, 0),
            totalActualCost: remaining.reduce((sum, i) => sum + i.actualCost, 0),
          };
        })
        .filter((po) => po.items.length > 0);

      const nextOrders = s.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              fulfillmentStatus: 'CANCELLED' as OrderStatus,
              statusHistory: [
                ...o.statusHistory,
                {
                  id: `osh-${Date.now()}-cxl`,
                  fromStatus: o.fulfillmentStatus,
                  toStatus: 'CANCELLED' as OrderStatus,
                  changedBy: actor,
                  note: cancelNote,
                  timestamp: nowIso,
                },
              ],
              operationalLogs: [
                {
                  id: `op-${Date.now()}-cxl`,
                  stage: 'CANCELLED' as OrderStatus,
                  actionCode: 'STAGE_CANCELLED',
                  label: 'Pembatalan Pesanan dari Kontrol Tahap',
                  actor,
                  timestamp: nowIso,
                  detail: cancelNote,
                },
                ...(o.operationalLogs || []),
              ].slice(0, 30),
            }
          : o
      );

      const next = {
        ...s,
        orders: nextOrders,
        purchaseOrders: nextPurchaseOrders,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Pesanan ${order.orderNumber} Dibatalkan`,
      description: cancelNote,
      variant: 'warning',
    });
    return true;
  },

  resetOrderStageWizard: (orderId, stage, options) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;
    const nowIso = new Date().toISOString();
    const actor = state.activeOperatorName || state.player.ownerName;

    set((s) => {
      const nextPurchaseOrders = s.purchaseOrders.map((po) => {
        if (!po.items.some((i) => i.orderId === orderId)) return po;
        if (stage === 'WAITING FOR SUPPLIER' && po.status !== 'SHIPPED' && po.status !== 'COMPLETED') {
          return { ...po, status: 'SENT_TO_SUPPLIER' as const, supplierConfirmedAt: null };
        }
        if (stage === 'SUPPLIER PROCESSING' && po.status === 'PROCESSING') {
          return { ...po, status: 'CONFIRMED' as const };
        }
        return po;
      });

      const nextOrders = s.orders.map((o) => {
        if (o.id !== orderId) return o;
        const nextResets = { ...(o.wizardStepResets || {}) };
        let nextEvidence = o.verificationEvidence;
        let nextChecklist = o.verificationChecklist;
        let nextTracking = o.trackingNumber;
        let nextPaymentStatus = o.paymentStatus;
        let nextCodAt = o.codVerifiedAt;
        let nextCodNote = o.codVerificationNote;
        let nextStockStatus = o.stockCheckStatus;
        let nextStockQty = o.stockCheckAvailableQty;
        let nextStockSummary = o.stockCheckSummary;

        if (stage === 'NEW' || stage === 'VERIFICATION') {
          nextEvidence = {};
          nextChecklist = deriveChecklistFromEvidenceMap({});
          nextCodAt = undefined;
          nextCodNote = undefined;
          nextStockStatus = 'IDLE';
          nextStockQty = undefined;
          nextStockSummary = undefined;
          delete nextResets['step-ver-invoice'];
          delete nextResets['step-ver-payment'];
          delete nextResets['step-ver-dup'];
          delete nextResets['step-ver-addr'];
          delete nextResets['step-ver-stock'];
          delete nextResets['step-ver-margin'];
        } else if (stage === 'VERIFIED') {
          nextResets['step-vfd-po'] = nowIso;
        } else if (stage === 'WAITING FOR SUPPLIER') {
          nextResets['step-wait-confirm'] = nowIso;
        } else if (stage === 'SUPPLIER PROCESSING') {
          nextResets['step-proc-sup'] = nowIso;
        } else if (stage === 'READY TO SHIP') {
          nextTracking = '';
          delete nextResets['step-rts-resi'];
        } else if (stage === 'SHIPPED') {
          nextResets['step-shp-resi'] = nowIso;
        } else if (stage === 'DELIVERED') {
          nextResets['step-del-pay'] = nowIso;
          if (o.paymentStatus === 'PAID') nextPaymentStatus = 'PENDING';
        } else if (stage === 'COMPLETED') {
          nextResets['step-cmp-finance'] = nowIso;
        }

        return {
          ...o,
          trackingNumber: nextTracking,
          paymentStatus: nextPaymentStatus,
          codVerifiedAt: nextCodAt,
          codVerificationNote: nextCodNote,
          stockCheckStatus: nextStockStatus,
          stockCheckAvailableQty: nextStockQty,
          stockCheckSummary: nextStockSummary,
          verificationEvidence: nextEvidence,
          verificationChecklist: nextChecklist,
          stageResetTimestamps: {
            ...(o.stageResetTimestamps || {}),
            [stage]: nowIso,
          },
          wizardStepResets: nextResets,
          operationalLogs: [
            {
              id: `op-${Date.now()}-wreset`,
              stage,
              actionCode: 'STAGE_WIZARD_RESET',
              label: `Atur Ulang Wizard Tahap ${ORDER_STATUS_META[stage].label}`,
              actor,
              timestamp: nowIso,
              detail:
                options?.note ||
                `Seluruh langkah wizard pada tahap ${ORDER_STATUS_META[stage].label} dikembalikan ke status awal.`,
            },
            ...(o.operationalLogs || []),
          ].slice(0, 30),
        };
      });

      const next = {
        ...s,
        orders: nextOrders,
        purchaseOrders: nextPurchaseOrders,
      };
      persistSlice(next);
      return next;
    });

    if (!options?.silentToast) {
      get().pushToast({
        title: `Wizard Tahap ${ORDER_STATUS_META[stage].label} Diatur Ulang`,
        description: 'Langkah kembali ke status awal dan dapat diproses ulang dari Langkah 1.',
        variant: 'info',
      });
    }
    return true;
  },

  rerunOrderStageWizard: (orderId, stage) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;

    if (order.fulfillmentStatus !== stage) {
      return get().rollbackOrderStage(orderId, stage, {
        rerun: true,
        note: `Memproses ulang progres & wizard tahap ${ORDER_STATUS_META[stage].label}`,
      });
    }

    const ok = get().resetOrderStageWizard(orderId, stage, {
      note: `Wizard tahap ${ORDER_STATUS_META[stage].label} diproses ulang.`,
      silentToast: true,
    });
    if (!ok) return false;

    get().pushToast({
      title: `Wizard Tahap ${ORDER_STATUS_META[stage].label} Siap Diproses Ulang`,
      description: 'Seluruh langkah dikembalikan ke awal — silakan proses ulang dari Langkah 1.',
      variant: 'info',
    });
    return true;
  },

  resetWizardStep: (orderId, stage, stepId, controlType) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;

    const nowIso = new Date().toISOString();
    const actor = state.activeOperatorName || state.player.ownerName;
    const verKey = getVerificationKeyForStepControl(controlType);

    set((s) => {
      let nextPurchaseOrders = s.purchaseOrders;

      if (controlType === 'CREATE_PO') {
        nextPurchaseOrders = s.purchaseOrders
          .map((po) => {
            if (po.isPaid || po.status === 'SHIPPED' || po.status === 'COMPLETED') return po;
            if (!po.items.some((i) => i.orderId === orderId)) return po;
            const remaining = po.items.filter((i) => i.orderId !== orderId);
            return {
              ...po,
              items: remaining,
              totalExpectedCost: remaining.reduce((sum, i) => sum + i.expectedCost, 0),
              totalActualCost: remaining.reduce((sum, i) => sum + i.actualCost, 0),
            };
          })
          .filter((po) => po.items.length > 0);
      } else if (controlType === 'CONFIRM_SUPPLIER_PO') {
        nextPurchaseOrders = s.purchaseOrders.map((po) =>
          po.items.some((i) => i.orderId === orderId) &&
          po.status !== 'SHIPPED' &&
          po.status !== 'COMPLETED'
            ? { ...po, status: 'SENT_TO_SUPPLIER' as const, supplierConfirmedAt: null }
            : po
        );
      } else if (controlType === 'MONITOR_PACKING') {
        nextPurchaseOrders = s.purchaseOrders.map((po) =>
          po.items.some((i) => i.orderId === orderId) && po.status === 'PROCESSING'
            ? { ...po, status: 'CONFIRMED' as const }
            : po
        );
      }

      const nextOrders = s.orders.map((o) => {
        if (o.id !== orderId) return o;
        const nextResets = { ...(o.wizardStepResets || {}), [stepId]: nowIso };
        const nextEvidence = { ...(o.verificationEvidence || {}) };
        let nextCodAt = o.codVerifiedAt;
        let nextCodNote = o.codVerificationNote;
        let nextClaimStatus = o.paymentClaimStatus;
        let nextStockStatus = o.stockCheckStatus;
        let nextStockQty = o.stockCheckAvailableQty;
        let nextStockSummary = o.stockCheckSummary;
        let nextTracking = o.trackingNumber;
        let nextPaymentStatus = o.paymentStatus;

        if (verKey) {
          delete nextEvidence[verKey];
          if (verKey === 'payment') {
            nextCodAt = undefined;
            nextCodNote = undefined;
            if (nextClaimStatus === 'ADMIN_CONFIRMED' || nextClaimStatus === 'ADMIN_REJECTED') {
              nextClaimStatus = 'NONE';
            }
          }
          if (verKey === 'supplier_stock') {
            nextStockStatus = 'IDLE';
            nextStockQty = undefined;
            nextStockSummary = undefined;
          }
        }

        if (controlType === 'INPUT_TRACKING') {
          nextTracking = '';
          delete nextResets[stepId];
        }

        if (controlType === 'SETTLE_PAYMENT' && o.paymentStatus === 'PAID') {
          nextPaymentStatus = 'PENDING';
        }

        return {
          ...o,
          trackingNumber: nextTracking,
          paymentStatus: nextPaymentStatus,
          codVerifiedAt: nextCodAt,
          codVerificationNote: nextCodNote,
          paymentClaimStatus: nextClaimStatus,
          stockCheckStatus: nextStockStatus,
          stockCheckAvailableQty: nextStockQty,
          stockCheckSummary: nextStockSummary,
          verificationEvidence: nextEvidence,
          verificationChecklist: deriveChecklistFromEvidenceMap(nextEvidence),
          wizardStepResets: nextResets,
          operationalLogs: [
            {
              id: `op-${Date.now()}-sreset`,
              stage,
              actionCode: `STEP_RESET_${controlType}`,
              label: `Atur Ulang Langkah (${controlType})`,
              actor,
              timestamp: nowIso,
              detail: `Langkah ${stepId} dibatalkan / diatur ulang untuk diproses kembali.`,
            },
            ...(o.operationalLogs || []),
          ].slice(0, 30),
        };
      });

      const next = {
        ...s,
        orders: nextOrders,
        purchaseOrders: nextPurchaseOrders,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: 'Langkah Wizard Diatur Ulang',
      description: 'Status langkah kembali ke belum selesai dan langkah setelahnya terkunci hingga diselesaikan ulang.',
      variant: 'info',
    });
    return true;
  },

  rerunWizardStep: (orderId, stage, stepId, controlType) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;
    const verKey = getVerificationKeyForStepControl(controlType);

    if (verKey) {
      const existingProof = order.verificationEvidence?.[verKey];
      const opts =
        verKey === 'supplier_stock' && existingProof?.method === 'WA_SUPPLIER_STOCK'
          ? {
              explicitMethod: 'WA_SUPPLIER_STOCK' as const,
              explicitEvidenceRef: existingProof.evidenceRef,
              explicitSummary: existingProof.summary,
            }
          : verKey === 'duplicate_customer' && existingProof?.evidenceRef?.startsWith('WA-')
            ? {
                explicitEvidenceRef: existingProof.evidenceRef,
                explicitSummary: existingProof.summary,
              }
            : undefined;
      const res = get().executeVerificationProcess(orderId, verKey, opts);
      return res.verifiedKeys.length > 0;
    }

    const nowIso = new Date().toISOString();
    const actor = state.activeOperatorName || state.player.ownerName;

    set((s) => {
      const nextOrders = s.orders.map((o) => {
        if (o.id !== orderId) return o;
        const nextResets = { ...(o.wizardStepResets || {}) };
        delete nextResets[stepId];
        return {
          ...o,
          wizardStepResets: nextResets,
          operationalLogs: [
            {
              id: `op-${Date.now()}-srerun`,
              stage,
              actionCode: `STEP_RERUN_${controlType}`,
              label: `Proses Ulang Langkah (${controlType})`,
              actor,
              timestamp: nowIso,
              detail: `Langkah ${stepId} dievaluasi & diproses ulang.`,
            },
            ...(o.operationalLogs || []),
          ].slice(0, 30),
        };
      });
      const next = { ...s, orders: nextOrders };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: 'Langkah Wizard Diproses Ulang',
      description: `Langkah pada tahap ${ORDER_STATUS_META[stage].label} telah diperbarui.`,
      variant: 'success',
    });
    return true;
  },

  confirmOrderInvoiceSent: (orderId, note) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;

    const nowIso = new Date().toISOString();
    const actor = state.activeOperatorName || state.player.ownerName;

    set((s) => {
      const nextOrders = s.orders.map((o) => {
        if (o.id !== orderId) return o;
        const nextResets = { ...(o.wizardStepResets || {}) };
        delete nextResets['step-ver-invoice'];
        return {
          ...o,
          wizardStepResets: nextResets,
          operationalLogs: [
            {
              id: `op-${Date.now()}-inv`,
              stage: o.fulfillmentStatus,
              actionCode: 'INVOICE_SENT_CONFIRMED',
              label: 'Konfirmasi Invoice Terkirim ke Pembeli',
              actor,
              timestamp: nowIso,
              detail:
                note?.trim() ||
                `Invoice resmi ${o.orderNumber} dikonfirmasi telah terkirim / diterbitkan ke pembeli.`,
              targetParty: 'CUSTOMER' as const,
            },
            ...(o.operationalLogs || []),
          ].slice(0, 30),
        };
      });
      const next = { ...s, orders: nextOrders };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: 'Invoice Dikonfirmasi Terkirim',
      description: `Langkah Kirim Invoice untuk ${order.orderNumber} selesai — lanjut ke langkah Validasi Pembayaran.`,
      variant: 'success',
    });
    return true;
  },

  setMarketplaceConnections: (connections) => set({ marketplaceConnections: connections }),

  refreshMarketplaceStatus: async () => {
    try {
      const resp = await fetch('/api/marketplace/status', { credentials: 'include' });
      if (!resp.ok) return get().marketplaceConnections;
      const json = (await resp.json()) as {
        connections?: MarketplaceConnectionSummary[];
      };
      if (Array.isArray(json.connections)) {
        set({ marketplaceConnections: json.connections });
        return json.connections;
      }
    } catch {
      // keep existing connections
    }
    return get().marketplaceConnections;
  },

  upsertMarketplaceSkuMapping: (input) => {
    const state = get();
    const cleanExternalSku = input.externalSku.trim();
    if (!cleanExternalSku) return null;
    const product = state.products.find((p) => p.id === input.localProductId);
    if (!product) return null;
    const variant =
      product.variants.find((v) => v.id === input.localVariantId) || product.variants[0];
    if (!variant) return null;

    const now = new Date().toISOString();
    const existing = (state.marketplaceSkuMappings || []).find(
      (m) =>
        m.businessId === state.activeBusinessId &&
        m.provider === input.provider &&
        m.externalSku.trim().toLowerCase() === cleanExternalSku.toLowerCase()
    );

    const record: MarketplaceSkuMapping = {
      id: existing?.id || `mp-sku-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId: state.activeBusinessId,
      provider: input.provider,
      externalSku: cleanExternalSku,
      externalProductId: input.externalProductId ?? existing?.externalProductId,
      externalVariantId: input.externalVariantId ?? existing?.externalVariantId,
      localProductId: product.id,
      localVariantId: variant.id,
      localSku: variant.sku || product.sku,
      priceMarkupPercent:
        typeof input.priceMarkupPercent === 'number'
          ? input.priceMarkupPercent
          : existing?.priceMarkupPercent ?? 0,
      fixedPriceOverride:
        typeof input.fixedPriceOverride === 'number' && input.fixedPriceOverride > 0
          ? input.fixedPriceOverride
          : undefined,
      pickupPointCode: input.pickupPointCode ?? existing?.pickupPointCode,
      updatedAt: now,
    };

    set((s) => {
      const list = s.marketplaceSkuMappings || [];
      const nextMappings = existing
        ? list.map((m) => (m.id === existing.id ? record : m))
        : [record, ...list];
      const next = { ...s, marketplaceSkuMappings: nextMappings };
      persistSlice(next);
      return next;
    });
    return record;
  },

  deleteMarketplaceSkuMapping: (mappingId) => {
    set((s) => {
      const next = {
        ...s,
        marketplaceSkuMappings: (s.marketplaceSkuMappings || []).filter((m) => m.id !== mappingId),
      };
      persistSlice(next);
      return next;
    });
  },

  ingestMarketplaceOrder: (payload, options) => {
    const state = get();
    const bizId = state.activeBusinessId;
    const extIdLower = payload.externalOrderId.trim().toLowerCase();

    // Idempotency guard: prevent duplicate orders or duplicate queue items
    const existingOrder = state.orders.find(
      (o) =>
        o.businessId === bizId &&
        o.externalOrderId &&
        o.externalOrderId.trim().toLowerCase() === extIdLower &&
        (!o.marketplaceProvider || o.marketplaceProvider === payload.provider)
    );
    if (existingOrder) {
      return {
        outcome: 'DUPLICATE_SKIPPED',
        orderId: existingOrder.id,
        orderNumber: existingOrder.orderNumber,
      };
    }
    const existingQueue = (state.marketplaceOrderQueue || []).find(
      (q) =>
        q.businessId === bizId &&
        q.provider === payload.provider &&
        q.externalOrderId.trim().toLowerCase() === extIdLower
    );
    if (existingQueue) {
      return {
        outcome: 'DUPLICATE_SKIPPED',
        queueItemId: existingQueue.id,
      };
    }

    const bizProducts = state.products.filter((p) => p.businessId === bizId);
    const bizMappings = (state.marketplaceSkuMappings || []).filter(
      (m) => m.businessId === bizId
    );
    const evaluation = matchMarketplaceOrderItems({
      provider: payload.provider,
      items: payload.items,
      products: bizProducts,
      skuMappings: bizMappings,
    });

    const now = new Date().toISOString();
    const providerMeta = MARKETPLACE_PROVIDER_META[payload.provider];

    // Helper: ensure matching SalesChannel exists (including Blibli)
    const ensureChannelId = (): string => {
      const curState = get();
      const found = curState.channels.find(
        (c) =>
          c.businessId === bizId &&
          c.type.toLowerCase() === payload.channelType.toLowerCase()
      );
      if (found) return found.id;
      const newChannel: SalesChannel = {
        id: `ch-${payload.provider}-${Date.now()}`,
        businessId: bizId,
        type: payload.channelType,
        channelName: `${payload.channelType} API`,
        storeName: payload.shopName || `${payload.channelType} Store`,
        connectionStatus: 'DEMO_CONNECTED',
        commissionPercent: payload.channelType === 'Blibli' ? 5 : 6,
        adminFeeFlat: 1000,
        lastSyncAt: now,
        storeUrl: '',
        notes: `Kanal otomatis dari integrasi ${providerMeta.label}`,
      };
      set((s) => {
        const next = { ...s, channels: [...s.channels, newChannel] };
        persistSlice(next);
        return next;
      });
      return newChannel.id;
    };

    // Helper: find or create customer
    const ensureCustomerId = (): string => {
      const curState = get();
      const normPhone = normalizeIndonesianPhone(payload.customerPhone || '6281200000000');
      const found = curState.customers.find(
        (c) =>
          c.businessId === bizId &&
          (c.name.trim().toLowerCase() === payload.customerName.trim().toLowerCase() ||
            normalizeIndonesianPhone(c.whatsapp || c.phone) === normPhone)
      );
      if (found) return found.id;
      const created = get().addCustomer({
        name: payload.customerName,
        phone: normPhone,
        whatsapp: normPhone,
        email: `${payload.customerName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@pelanggan.id`,
        city: payload.city || 'Jakarta Selatan',
        segment: 'NEW',
        tags: ['Marketplace API', payload.channelType],
        addresses: [
          {
            id: `addr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            label: 'Alamat Marketplace',
            recipient: payload.customerName,
            phone: normPhone,
            street: payload.shippingAddress,
            city: payload.city || 'Jakarta Selatan',
            province: 'Indonesia',
            postalCode: '12000',
            isDefault: true,
          },
        ],
        notes: [],
        followUpDate: null,
      });
      return created.id;
    };

    if (evaluation.allMatched) {
      const channelId = ensureChannelId();
      const customerId = ensureCustomerId();
      const createdOrder = get().createOrder({
        customerId,
        channelId,
        items: evaluation.resolvedItems.map((line) => ({
          productId: line.matchedProductId!,
          variantId: line.matchedVariantId!,
          supplierId: line.matchedSupplierId || 'sup-1',
          quantity: line.quantity,
          customSellingPrice: line.unitPrice,
        })),
        discount: payload.discount,
        shippingFeeCharged: payload.shippingFeeCharged,
        shippingProvider: payload.shippingProvider,
        shippingAddressOverride: payload.shippingAddress,
        paymentMethod: payload.paymentMethod,
        paymentStatus: payload.paymentStatus,
        marketplaceProvider: payload.provider,
        externalOrderId: payload.externalOrderId,
        externalShopId: payload.shopId,
        notes: `[${providerMeta.shortLabel} #${payload.externalOrderId}] ${payload.notes || ''}`.trim(),
      });

      get().appendMarketplaceSyncLog({
        provider: payload.provider,
        action: options?.source === 'WEBHOOK' ? 'WEBHOOK' : 'PULL_ORDERS',
        mode: 'SANDBOX',
        ok: Boolean(createdOrder),
        summary: createdOrder
          ? `Auto-Order ${createdOrder.orderNumber} dibuat dari ${providerMeta.shortLabel} (${payload.externalOrderId})`
          : `Gagal membuat Auto-Order dari ${payload.externalOrderId}`,
      });

      if (createdOrder) {
        return {
          outcome: 'AUTO_CREATED',
          orderId: createdOrder.id,
          orderNumber: createdOrder.orderNumber,
        };
      }
    }

    // Queue unmatched SKU order for manual SKU review & mapping
    const queueItem: MarketplaceOrderQueueItem = {
      ...payload,
      id: `mpq-${payload.provider}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId: bizId,
      receivedAt: now,
      status: 'PENDING_REVIEW',
      items: evaluation.resolvedItems.map((line) => ({
        externalSku: line.externalSku,
        externalProductId: line.externalProductId,
        externalVariantId: line.externalVariantId,
        productName: line.productName,
        variantName: line.variantName,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        isMatched: line.isMatched,
        matchedProductId: line.matchedProductId,
        matchedVariantId: line.matchedVariantId,
        matchedSku: line.matchedSku,
      })),
    };

    set((s) => {
      const next = {
        ...s,
        marketplaceOrderQueue: [queueItem, ...(s.marketplaceOrderQueue || [])].slice(0, 100),
        notifications: [
          {
            id: `notif-mpq-${Date.now()}`,
            title: `Antrean Review SKU (${providerMeta.shortLabel})`,
            message: `Pesanan ${payload.externalOrderId} (${payload.customerName}) memiliki ${evaluation.unmatchedCount} SKU yang perlu dipetakan.`,
            timestamp: now,
            read: false,
            module: 'orders' as const,
          },
          ...s.notifications,
        ],
      };
      persistSlice(next);
      return next;
    });

    get().appendMarketplaceSyncLog({
      provider: payload.provider,
      action: options?.source === 'WEBHOOK' ? 'WEBHOOK' : 'PULL_ORDERS',
      mode: 'SANDBOX',
      ok: true,
      summary: `Order ${payload.externalOrderId} masuk Antrean Review (${evaluation.unmatchedCount} SKU belum terpetakan).`,
    });

    if (!options?.silentToast) {
      get().pushToast({
        title: `Masuk Antrean Review SKU (${providerMeta.shortLabel})`,
        description: `Pesanan ${payload.externalOrderId} menunggu pemetaan ${evaluation.unmatchedCount} SKU.`,
        variant: 'warning',
      });
    }

    return {
      outcome: 'QUEUED_FOR_REVIEW',
      queueItemId: queueItem.id,
    };
  },

  approveMarketplaceQueueOrder: (queueItemId, lineSelections) => {
    const state = get();
    const queueItem = (state.marketplaceOrderQueue || []).find((q) => q.id === queueItemId);
    if (!queueItem || queueItem.status !== 'PENDING_REVIEW') return null;

    const bizId = state.activeBusinessId;
    const now = new Date().toISOString();
    const providerMeta = MARKETPLACE_PROVIDER_META[queueItem.provider];

    const orderLineInputs: CreateOrderLineInput[] = [];
    for (const item of queueItem.items) {
      const selection = lineSelections.find(
        (sel) => sel.externalSku.trim().toLowerCase() === item.externalSku.trim().toLowerCase()
      );
      const localProductId = selection?.localProductId || item.matchedProductId;
      const localVariantId = selection?.localVariantId || item.matchedVariantId;
      if (!localProductId) return null;

      const prod = get().products.find((p) => p.id === localProductId);
      if (!prod) return null;
      const variant = prod.variants.find((v) => v.id === localVariantId) || prod.variants[0];
      if (!variant) return null;

      if (selection?.savePermanentMapping) {
        get().upsertMarketplaceSkuMapping({
          provider: queueItem.provider,
          externalSku: item.externalSku,
          externalProductId: item.externalProductId,
          externalVariantId: item.externalVariantId,
          localProductId: prod.id,
          localVariantId: variant.id,
        });
      }

      orderLineInputs.push({
        productId: prod.id,
        variantId: variant.id,
        supplierId: prod.supplierLinks[0]?.supplierId || 'sup-1',
        quantity: item.quantity,
        customSellingPrice: item.unitPrice,
      });
    }

    if (orderLineInputs.length === 0) return null;

    // Ensure channel exists
    let channel = get().channels.find(
      (c) => c.businessId === bizId && c.type.toLowerCase() === queueItem.channelType.toLowerCase()
    );
    if (!channel) {
      const createdChannel: SalesChannel = {
        id: `ch-${queueItem.provider}-${Date.now()}`,
        businessId: bizId,
        type: queueItem.channelType,
        channelName: `${queueItem.channelType} API`,
        storeName: queueItem.shopName || `${queueItem.channelType} Store`,
        connectionStatus: 'DEMO_CONNECTED',
        commissionPercent: queueItem.channelType === 'Blibli' ? 5 : 6,
        adminFeeFlat: 1000,
        lastSyncAt: now,
        storeUrl: '',
        notes: `Kanal otomatis dari integrasi ${providerMeta.label}`,
      };
      set((s) => {
        const next = { ...s, channels: [...s.channels, createdChannel] };
        persistSlice(next);
        return next;
      });
      channel = createdChannel;
    }

    // Ensure customer exists
    const normPhone = normalizeIndonesianPhone(queueItem.customerPhone || '6281200000000');
    let customer = get().customers.find(
      (c) =>
        c.businessId === bizId &&
        (c.name.trim().toLowerCase() === queueItem.customerName.trim().toLowerCase() ||
          normalizeIndonesianPhone(c.whatsapp || c.phone) === normPhone)
    );
    if (!customer) {
      customer = get().addCustomer({
        name: queueItem.customerName,
        phone: normPhone,
        whatsapp: normPhone,
        email: `${queueItem.customerName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@pelanggan.id`,
        city: queueItem.city || 'Jakarta Selatan',
        segment: 'NEW',
        tags: ['Marketplace API', queueItem.channelType],
        addresses: [
          {
            id: `addr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            label: 'Alamat Marketplace',
            recipient: queueItem.customerName,
            phone: normPhone,
            street: queueItem.shippingAddress,
            city: queueItem.city || 'Jakarta Selatan',
            province: 'Indonesia',
            postalCode: '12000',
            isDefault: true,
          },
        ],
        notes: [],
        followUpDate: null,
      });
    }

    const createdOrder = get().createOrder({
      customerId: customer.id,
      channelId: channel.id,
      items: orderLineInputs,
      discount: queueItem.discount,
      shippingFeeCharged: queueItem.shippingFeeCharged,
      shippingProvider: queueItem.shippingProvider,
      shippingAddressOverride: queueItem.shippingAddress,
      paymentMethod: queueItem.paymentMethod,
      paymentStatus: queueItem.paymentStatus,
      marketplaceProvider: queueItem.provider,
      externalOrderId: queueItem.externalOrderId,
      externalShopId: queueItem.shopId,
      notes: `[${providerMeta.shortLabel} #${queueItem.externalOrderId}] Dipetakan dari Antrean SKU`,
    });

    if (!createdOrder) return null;

    set((s) => {
      const next = {
        ...s,
        marketplaceOrderQueue: (s.marketplaceOrderQueue || []).map((q) =>
          q.id === queueItemId
            ? {
                ...q,
                status: 'APPROVED' as const,
                promotedOrderId: createdOrder.id,
                promotedOrderNumber: createdOrder.orderNumber,
              }
            : q
        ),
      };
      persistSlice(next);
      return next;
    });

    get().appendMarketplaceSyncLog({
      provider: queueItem.provider,
      action: 'PULL_ORDERS',
      mode: 'SANDBOX',
      ok: true,
      summary: `Antrean ${queueItem.externalOrderId} disetujui -> Order ${createdOrder.orderNumber}.`,
    });

    return createdOrder;
  },

  ignoreMarketplaceQueueOrder: (queueItemId) => {
    set((s) => {
      const next = {
        ...s,
        marketplaceOrderQueue: (s.marketplaceOrderQueue || []).map((q) =>
          q.id === queueItemId ? { ...q, status: 'IGNORED' as const } : q
        ),
      };
      persistSlice(next);
      return next;
    });
  },

  markOrderMarketplaceAwbSynced: (orderId, result) => {
    const now = result.pushedAt || new Date().toISOString();
    const actor = get().activeOperatorName || get().player.ownerName;
    const providerLabel = MARKETPLACE_PROVIDER_META[result.provider].shortLabel;

    set((s) => {
      const nextOrders = s.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              marketplaceProvider: o.marketplaceProvider || result.provider,
              marketplaceAwbSyncedAt: result.ok ? now : o.marketplaceAwbSyncedAt,
              marketplaceAwbSyncStatus: result.ok ? ('SYNCED' as const) : ('FAILED' as const),
              marketplaceAwbSyncDetail: result.detail,
              operationalLogs: [
                {
                  id: `op-mpawb-${Date.now()}`,
                  stage: o.fulfillmentStatus,
                  actionCode: result.ok ? 'MARKETPLACE_AWB_PUSHED' : 'MARKETPLACE_AWB_FAILED',
                  label: `Dorong Resi ke ${providerLabel} (${result.mode})`,
                  actor,
                  timestamp: now,
                  detail: result.detail,
                },
                ...(o.operationalLogs || []),
              ].slice(0, 30),
            }
          : o
      );
      const next = { ...s, orders: nextOrders };
      persistSlice(next);
      return next;
    });

    get().appendMarketplaceSyncLog({
      provider: result.provider,
      action: 'PUSH_AWB',
      mode: result.mode,
      ok: result.ok,
      summary: result.detail,
    });
  },

  recordMarketplaceSettlements: (records) => {
    const state = get();
    const bizId = state.activeBusinessId;
    const existing = state.marketplaceSettlements || [];
    const existingById = new Map(existing.map((r) => [r.id, r]));
    let addedOrUpdated = 0;

    for (const rec of records) {
      const prev = existingById.get(rec.id);
      existingById.set(rec.id, {
        ...rec,
        businessId: bizId,
        reconciledToFinance: prev?.reconciledToFinance ?? false,
        reconciledAt: prev?.reconciledAt,
      });
      addedOrUpdated++;
    }

    const merged = Array.from(existingById.values())
      .sort((a, b) => new Date(b.settledAt).getTime() - new Date(a.settledAt).getTime())
      .slice(0, 150);

    set((s) => {
      const next = { ...s, marketplaceSettlements: merged };
      persistSlice(next);
      return next;
    });

    return addedOrUpdated;
  },

  reconcileMarketplaceSettlementsToFinance: (settlementIds) => {
    const state = get();
    const bizId = state.activeBusinessId;
    const targets = (state.marketplaceSettlements || []).filter(
      (st) =>
        st.businessId === bizId &&
        settlementIds.includes(st.id) &&
        !st.reconciledToFinance
    );
    if (targets.length === 0) return 0;

    const now = new Date().toISOString();
    const newTransactions: FinanceTransaction[] = [];
    let seq = state.transactions.length + 1;

    for (const st of targets) {
      const providerLabel = MARKETPLACE_PROVIDER_META[st.provider].shortLabel;
      const matchedOrder = state.orders.find(
        (o) =>
          o.businessId === bizId &&
          ((o.externalOrderId && o.externalOrderId === st.externalOrderId) ||
            (st.orderNumberHint && o.orderNumber === st.orderNumberHint))
      );

      // Inflow: Gross Payout / Escrow Settlement
      newTransactions.push({
        id: `tx-mpstl-in-${st.id}`,
        businessId: bizId,
        transactionCode: `TRX-STL-${String(seq++).padStart(4, '0')}`,
        date: st.settledAt || now,
        category: 'PENJUALAN_ORDER',
        description: `Pencairan Settlement ${providerLabel} (${st.externalOrderId})`,
        amount: st.grossAmount,
        type: 'INFLOW',
        relatedOrderId: matchedOrder?.id,
        relatedOrderNumber: matchedOrder?.orderNumber || st.externalOrderId,
        paymentMethod: 'MARKETPLACE_ESCROW',
        status: st.status === 'SETTLED' ? 'SETTLED' : 'PENDING',
        sourceType: 'ACTUAL',
      });

      // Outflow: Admin + Service Fees
      const totalChannelFees = st.adminFee + st.serviceFee;
      if (totalChannelFees > 0) {
        newTransactions.push({
          id: `tx-mpstl-fee-${st.id}`,
          businessId: bizId,
          transactionCode: `TRX-MPF-${String(seq++).padStart(4, '0')}`,
          date: st.settledAt || now,
          category: 'BIAYA_MARKETPLACE',
          description: `Potongan Admin & Layanan ${providerLabel} (${st.externalOrderId})`,
          amount: totalChannelFees,
          type: 'OUTFLOW',
          relatedOrderId: matchedOrder?.id,
          relatedOrderNumber: matchedOrder?.orderNumber || st.externalOrderId,
          paymentMethod: 'MARKETPLACE_ESCROW',
          status: 'SETTLED',
          sourceType: 'ACTUAL',
        });
      }

      // Outflow: Shipping Subsidy / Voucher Seller
      const totalSubsidy = st.shippingSubsidy + st.voucherDiscount;
      if (totalSubsidy > 0) {
        newTransactions.push({
          id: `tx-mpstl-sub-${st.id}`,
          businessId: bizId,
          transactionCode: `TRX-SUB-${String(seq++).padStart(4, '0')}`,
          date: st.settledAt || now,
          category: st.shippingSubsidy >= st.voucherDiscount ? 'ONGKOS_KIRIM' : 'DISKON',
          description: `Subsidi Ongkir & Voucher ${providerLabel} (${st.externalOrderId})`,
          amount: totalSubsidy,
          type: 'OUTFLOW',
          relatedOrderId: matchedOrder?.id,
          relatedOrderNumber: matchedOrder?.orderNumber || st.externalOrderId,
          paymentMethod: 'MARKETPLACE_ESCROW',
          status: 'SETTLED',
          sourceType: 'ACTUAL',
        });
      }
    }

    const reconciledIdSet = new Set(targets.map((t) => t.id));
    set((s) => {
      const existingTxIds = new Set(s.transactions.map((t) => t.id));
      const dedupedTx = newTransactions.filter((t) => !existingTxIds.has(t.id));
      const next = {
        ...s,
        transactions: [...dedupedTx, ...s.transactions],
        marketplaceSettlements: (s.marketplaceSettlements || []).map((st) =>
          reconciledIdSet.has(st.id)
            ? { ...st, reconciledToFinance: true, reconciledAt: now }
            : st
        ),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `${targets.length} Settlement Direkonsiliasi ke Keuangan`,
      description: 'Omzet kotor, potongan admin/layanan, dan subsidi ongkir tercatat di Buku Besar.',
      variant: 'success',
    });

    return targets.length;
  },

  appendMarketplaceSyncLog: (log) => {
    const entry: MarketplaceSyncLog = {
      ...log,
      id: `mplog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId: get().activeBusinessId,
      timestamp: new Date().toISOString(),
    };
    set((s) => {
      const next = {
        ...s,
        marketplaceSyncLogs: [entry, ...(s.marketplaceSyncLogs || [])].slice(0, 100),
      };
      persistSlice(next);
      return next;
    });
  },

  setMarketingConnections: (connections) => set({ marketingConnections: connections }),

  refreshMarketingStatus: async () => {
    try {
      const connections = await fetchMarketingStatuses();
      set({ marketingConnections: connections });
      return connections;
    } catch {
      return get().marketingConnections;
    }
  },

  appendMarketingApiLog: (log) => {
    const entry: MarketingApiLog = {
      ...log,
      id: `mktlog-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId: get().activeBusinessId,
      timestamp: new Date().toISOString(),
    };
    set((s) => {
      const next = {
        ...s,
        marketingApiLogs: [entry, ...(s.marketingApiLogs || [])].slice(0, 100),
      };
      persistSlice(next);
      return next;
    });
  },

  syncMarketingCampaignMetrics: async (providerId) => {
    try {
      const res = await syncMarketingMetricsApi(providerId);
      const bizId = get().activeBusinessId;
      const defaultProductId =
        get().products.find((p) => p.businessId === bizId)?.id || 'prod-1';

      set((s) => {
        const nextCampaigns = [...s.campaigns];
        for (const metric of res.campaigns) {
          const idx = nextCampaigns.findIndex(
            (c) =>
              c.businessId === bizId &&
              ((c.externalCampaignId &&
                c.externalCampaignId === metric.externalCampaignId) ||
                (c.channelType === metric.channelType &&
                  c.name.trim().toLowerCase() === metric.name.trim().toLowerCase()))
          );
          const syncSource: Campaign['syncSource'] =
            metric.mode === 'LIVE' ? 'API_LIVE' : 'API_SANDBOX';
          if (idx >= 0) {
            nextCampaigns[idx] = {
              ...nextCampaigns[idx],
              status: metric.status,
              budget: metric.budget,
              spent: metric.spent,
              impressions: metric.impressions,
              clicks: metric.clicks,
              conversions: metric.conversions,
              attributedRevenue: metric.attributedRevenue,
              providerId: metric.providerId,
              externalCampaignId: metric.externalCampaignId,
              syncSource,
              lastSyncedAt: metric.syncedAt,
            };
          } else {
            nextCampaigns.unshift({
              id: `cmp-api-${metric.externalCampaignId}`,
              businessId: bizId,
              name: metric.name,
              channelType: metric.channelType,
              productId: defaultProductId,
              budget: metric.budget,
              spent: metric.spent,
              impressions: metric.impressions,
              attributedRevenue: metric.attributedRevenue,
              clicks: metric.clicks,
              conversions: metric.conversions,
              status: metric.status,
              startDate: metric.startDate,
              endDate: metric.endDate,
              providerId: metric.providerId,
              externalCampaignId: metric.externalCampaignId,
              syncSource,
              lastSyncedAt: metric.syncedAt,
            });
          }
        }
        const next = {
          ...s,
          campaigns: nextCampaigns,
        };
        persistSlice(next);
        return next;
      });

      const loggedProvider: MarketingApiProviderId =
        providerId || res.campaigns[0]?.providerId || 'meta_ads';
      const loggedMode = res.campaigns[0]?.mode || 'SANDBOX';
      get().appendMarketingApiLog({
        provider: loggedProvider,
        action: 'SYNC_METRICS',
        mode: loggedMode,
        ok: true,
        summary: `Sinkronisasi ${res.campaigns.length} kampanye (${res.detail || 'berhasil'}).`,
      });
      await get().refreshMarketingStatus();
      get().pushToast({
        title: `Metrik Iklan Disinkronkan (${res.campaigns.length} Kampanye)`,
        description: res.detail,
        variant: 'success',
      });
      return { ok: true, syncedCount: res.campaigns.length, detail: res.detail };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menyinkronkan metrik kampanye.';
      get().pushToast({
        title: 'Sinkronisasi Metrik Gagal',
        description: msg,
        variant: 'warning',
      });
      return { ok: false, syncedCount: 0, detail: msg };
    }
  },

  createMarketingCampaignViaApi: async (input) => {
    const { syncWithApi = true, ...campaignInput } = input;
    const providerId = mapChannelToMarketingProvider(campaignInput.channelType);
    const conn = providerId
      ? get().marketingConnections.find((c) => c.providerId === providerId && c.connected)
      : undefined;

    if (syncWithApi && providerId && conn) {
      try {
        const prod = get().products.find((p) => p.id === campaignInput.productId);
        const apiRes = await createRemoteMarketingCampaignApi({
          provider: providerId,
          name: campaignInput.name,
          channelType: campaignInput.channelType,
          budget: campaignInput.budget,
          productId: campaignInput.productId,
          productName: prod?.name,
        });
        const created: Campaign = {
          ...campaignInput,
          id: `cmp-${Date.now()}`,
          businessId: get().activeBusinessId,
          providerId,
          externalCampaignId: apiRes.externalCampaignId,
          syncSource: apiRes.mode === 'LIVE' ? 'API_LIVE' : 'API_SANDBOX',
          lastSyncedAt: new Date().toISOString(),
        };
        set((s) => {
          const next = { ...s, campaigns: [created, ...s.campaigns] };
          persistSlice(next);
          return next;
        });
        get().appendMarketingApiLog({
          provider: providerId,
          action: 'CREATE_CAMPAIGN',
          mode: apiRes.mode,
          ok: true,
          summary: `Kampanye "${created.name}" diluncurkan (${apiRes.externalCampaignId}).`,
        });
        get().pushToast({
          title: `Kampanye Terbit di API (${apiRes.mode})`,
          description: apiRes.detail,
          variant: 'success',
        });
        return created;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Kesalahan API eksternal.';
        get().appendMarketingApiLog({
          provider: providerId,
          action: 'CREATE_CAMPAIGN',
          mode: conn.mode,
          ok: false,
          summary: `Gagal buat kampanye "${campaignInput.name}": ${msg}`,
        });
        get().pushToast({
          title: 'Kampanye Disimpan Lokal (API Gagal)',
          description: msg,
          variant: 'warning',
        });
      }
    }

    const localCreated: Campaign = {
      ...campaignInput,
      id: `cmp-${Date.now()}`,
      businessId: get().activeBusinessId,
      syncSource: 'LOCAL',
    };
    set((s) => {
      const next = { ...s, campaigns: [localCreated, ...s.campaigns] };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Kampanye Pemasaran Dibuat (Lokal)',
      description: conn
        ? 'Disimpan sebagai catatan lokal.'
        : 'Hubungkan akun di Integrasi -> Ads & Sosmed API untuk push ke platform iklan.',
      variant: 'success',
    });
    return localCreated;
  },

  mutateMarketingCampaignViaApi: async (id, patch) => {
    const campaign = get().campaigns.find((c) => c.id === id);
    if (!campaign) return false;
    const providerId =
      campaign.providerId || mapChannelToMarketingProvider(campaign.channelType);
    const conn = providerId
      ? get().marketingConnections.find((c) => c.providerId === providerId && c.connected)
      : undefined;

    const nextStatus =
      patch.status ||
      (campaign.status === 'ACTIVE' ? ('PAUSED' as const) : ('ACTIVE' as const));
    const nextBudget =
      typeof patch.budget === 'number' && patch.budget >= 50000
        ? patch.budget
        : campaign.budget;

    if (providerId && conn && campaign.externalCampaignId) {
      try {
        const res = await mutateRemoteMarketingCampaignApi({
          provider: providerId,
          externalCampaignId: campaign.externalCampaignId,
          status: patch.status ? nextStatus : undefined,
          budget: patch.budget !== undefined ? nextBudget : undefined,
        });
        const now = new Date().toISOString();
        set((s) => {
          const next = {
            ...s,
            campaigns: s.campaigns.map((c) =>
              c.id === id
                ? {
                    ...c,
                    status: patch.status ? res.status : c.status,
                    budget: patch.budget !== undefined ? res.budget : c.budget,
                    lastSyncedAt: now,
                  }
                : c
            ),
          };
          persistSlice(next);
          return next;
        });
        get().appendMarketingApiLog({
          provider: providerId,
          action: patch.budget !== undefined ? 'UPDATE_BUDGET' : 'TOGGLE_STATUS',
          mode: res.mode,
          ok: true,
          summary: `${campaign.name}: ${res.detail}`,
        });
        get().pushToast({
          title: `Kampanye Diperbarui (${res.mode})`,
          description: res.detail,
          variant: 'success',
        });
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal memperbarui API.';
        get().appendMarketingApiLog({
          provider: providerId,
          action: patch.budget !== undefined ? 'UPDATE_BUDGET' : 'TOGGLE_STATUS',
          mode: conn.mode,
          ok: false,
          summary: `${campaign.name}: ${msg}`,
        });
        get().pushToast({
          title: 'Pembaruan API Gagal',
          description: msg,
          variant: 'error',
        });
        return false;
      }
    }

    set((s) => {
      const next = {
        ...s,
        campaigns: s.campaigns.map((c) =>
          c.id === id
            ? {
                ...c,
                status: patch.status ? nextStatus : c.status,
                budget: patch.budget !== undefined ? nextBudget : c.budget,
              }
            : c
        ),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Kampanye Diperbarui (Lokal)',
      description: `${campaign.name} diperbarui.`,
      variant: 'info',
    });
    return true;
  },

  publishContentItemViaApi: async (input) => {
    const providerId = mapSocialPlatformToMarketingProvider(input.platform);
    const bizId = get().activeBusinessId;
    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    let targetId = input.contentId;
    if (!targetId) {
      targetId = `cnt-${Date.now()}`;
      const newItem: ContentCalendarItem = {
        id: targetId,
        businessId: bizId,
        title: input.title,
        platform: input.platform,
        productId: input.productId,
        contentType: input.contentType,
        scheduledDate: today,
        status: 'DRAFTED',
        copyText: input.copyText,
      };
      set((s) => {
        const next = { ...s, contents: [newItem, ...s.contents] };
        persistSlice(next);
        return next;
      });
    }

    if (!providerId) {
      const msg = `Platform ${input.platform} belum mendukung publish langsung via API sosial media.`;
      get().pushToast({
        title: 'Platform Belum Didukung Publish API',
        description: msg,
        variant: 'warning',
      });
      return { ok: false, itemId: targetId, detail: msg };
    }

    const conn = get().marketingConnections.find(
      (c) => c.providerId === providerId && c.connected
    );
    if (!conn) {
      const msg = `Akun ${providerId === 'meta_ads' ? 'Meta / Instagram' : 'TikTok Business'} belum terhubung di Integrasi -> Ads & Sosmed API.`;
      set((s) => {
        const next = {
          ...s,
          contents: s.contents.map((item) =>
            item.id === targetId
              ? {
                  ...item,
                  status: 'FAILED' as const,
                  publishChannelProvider: providerId,
                  publishError: msg,
                }
              : item
          ),
        };
        persistSlice(next);
        return next;
      });
      get().pushToast({
        title: 'Akun Sosmed Belum Terhubung',
        description: msg,
        variant: 'warning',
      });
      return { ok: false, itemId: targetId, detail: msg };
    }

    try {
      const res = await publishSocialContentViaApi({
        provider: providerId,
        contentId: targetId,
        platform: input.platform,
        title: input.title,
        copyText: input.copyText,
        mediaUrl: input.mediaUrl,
      });

      set((s) => {
        const next = {
          ...s,
          contents: s.contents.map((item) =>
            item.id === targetId
              ? {
                  ...item,
                  status: 'PUBLISHED' as const,
                  publishChannelProvider: providerId,
                  externalPostId: res.externalPostId,
                  publishedAt: res.publishedAt,
                  permalink: res.permalink,
                  publishError: undefined,
                }
              : item
          ),
        };
        persistSlice(next);
        return next;
      });

      get().appendMarketingApiLog({
        provider: providerId,
        action: 'PUBLISH_CONTENT',
        mode: res.mode,
        ok: true,
        summary: `${input.platform}: "${input.title}" tayang (${res.externalPostId}).`,
      });
      get().pushToast({
        title: `Konten Tayang di ${input.platform} (${res.mode})`,
        description: res.detail,
        variant: 'success',
      });
      return { ok: true, itemId: targetId, detail: res.detail };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menerbitkan konten via API.';
      set((s) => {
        const next = {
          ...s,
          contents: s.contents.map((item) =>
            item.id === targetId
              ? {
                  ...item,
                  status: 'FAILED' as const,
                  publishChannelProvider: providerId,
                  publishError: msg,
                }
              : item
          ),
        };
        persistSlice(next);
        return next;
      });
      get().appendMarketingApiLog({
        provider: providerId,
        action: 'PUBLISH_CONTENT',
        mode: conn.mode,
        ok: false,
        summary: `Gagal publish ke ${input.platform}: ${msg}`,
      });
      get().pushToast({
        title: `Gagal Publish ke ${input.platform}`,
        description: msg,
        variant: 'error',
      });
      return { ok: false, itemId: targetId, detail: msg };
    }
  },

  addProductResearch: (input) => {
    const now = new Date().toISOString();
    const newItem: ProductResearchItem = {
      ...input,
      id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId: get().activeBusinessId,
      createdAt: now,
      updatedAt: now,
    };
    set((s) => {
      const next = {
        ...s,
        productResearches: [newItem, ...(s.productResearches || [])],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Kandidat Riset Produk Disimpan',
      description: newItem.name,
      variant: 'success',
    });
    return newItem;
  },

  updateProductResearch: (id, patch) => {
    const now = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        productResearches: (s.productResearches || []).map((r) =>
          r.id === id ? { ...r, ...patch, updatedAt: now } : r
        ),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Riset Produk Diperbarui', variant: 'success' });
  },

  deleteProductResearch: (id) => {
    set((s) => {
      const next = {
        ...s,
        productResearches: (s.productResearches || []).filter((r) => r.id !== id),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Kandidat Riset Dihapus', variant: 'info' });
  },

  setProductResearchAiAnalysis: (id, analysis) => {
    const now = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        productResearches: (s.productResearches || []).map((r) =>
          r.id === id ? { ...r, aiAnalysis: analysis, updatedAt: now } : r
        ),
      };
      persistSlice(next);
      return next;
    });
  },

  addSupplierCandidate: (input) => {
    const now = new Date().toISOString();
    const newCandidate: SupplierCandidate = {
      ...input,
      checklist: input.checklist || { ...DEFAULT_FIRST_HAND_CHECKLIST },
      id: `supcand-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId: get().activeBusinessId,
      createdAt: now,
      updatedAt: now,
    };
    set((s) => {
      const next = {
        ...s,
        supplierCandidates: [newCandidate, ...(s.supplierCandidates || [])],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Kandidat Supplier Ditambahkan',
      description: `${newCandidate.name} (${newCandidate.city})`,
      variant: 'success',
    });
    return newCandidate;
  },

  updateSupplierCandidate: (id, patch) => {
    const now = new Date().toISOString();
    set((s) => {
      const updatedCandidate = (s.supplierCandidates || []).find((c) => c.id === id);
      const isNowVerified =
        patch.stage === 'VERIFIED_FIRST_HAND' ||
        (patch.stage === undefined && updatedCandidate?.stage === 'VERIFIED_FIRST_HAND');

      const next = {
        ...s,
        supplierCandidates: (s.supplierCandidates || []).map((c) =>
          c.id === id ? { ...c, ...patch, updatedAt: now } : c
        ),
        productResearches: (s.productResearches || []).map((r) => ({
          ...r,
          supplierQuotes: r.supplierQuotes.map((q) =>
            q.supplierCandidateId === id
              ? {
                  ...q,
                  isFirstHandVerified: isNowVerified,
                  supplierName: patch.name ?? q.supplierName,
                  city: patch.city ?? q.city,
                }
              : q
          ),
        })),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Kandidat Supplier Diperbarui', variant: 'success' });
  },

  deleteSupplierCandidate: (id) => {
    set((s) => {
      const next = {
        ...s,
        supplierCandidates: (s.supplierCandidates || []).filter((c) => c.id !== id),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Kandidat Supplier Dihapus', variant: 'info' });
  },

  promoteSupplierCandidateToActive: (candidateId) => {
    const state = get();
    const candidate = (state.supplierCandidates || []).find((c) => c.id === candidateId);
    if (!candidate) return null;

    if (candidate.convertedSupplierId) {
      const existing = state.suppliers.find((s) => s.id === candidate.convertedSupplierId);
      if (existing) {
        get().pushToast({
          title: 'Sudah Menjadi Mitra Aktif',
          description: `${existing.name} sudah terdaftar di Mitra Supplier.`,
          variant: 'info',
        });
        return existing;
      }
    }

    const now = new Date().toISOString();
    const supplierId = `sup-${Date.now()}`;
    const bizSuppliersCount = state.suppliers.filter(
      (s) => s.businessId === state.activeBusinessId
    ).length;

    const newSupplier: Supplier = {
      id: supplierId,
      businessId: state.activeBusinessId,
      code: `SUP-FH-${String(bizSuppliersCount + 1).padStart(2, '0')}`,
      name: candidate.name,
      businessName: candidate.businessName || candidate.name,
      contactPerson: candidate.contactPerson || 'Admin Gudang',
      phone: candidate.whatsapp,
      whatsapp: candidate.whatsapp,
      email: '',
      address: `${candidate.city} (${candidate.sourcingSource})`,
      city: candidate.city,
      categories: [candidate.category || 'Umum'],
      notes: `${candidate.wholesalePriceNote ? candidate.wholesalePriceNote + ' · ' : ''}${candidate.notes}`.trim(),
      status: 'ACTIVE',
      rating: candidate.stage === 'VERIFIED_FIRST_HAND' ? 4.8 : 4.5,
      paymentTerms: 'Transfer / Tempo Sesuai Kesepakatan',
      shippingTerms: 'JNE / SiCepat / J&T (Resi Otomatis)',
      avgProcessingHours: candidate.avgLeadTimeHours || 18,
      lateShipmentsCount: 0,
      complaintsCount: 0,
      createdAt: now,
    };

    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'SUPPLIER_CREATED',
        title: `Supplier Tangan Pertama Aktif: ${newSupplier.name}`,
        description: `Dipromosikan dari sourcing di ${newSupplier.city}`,
        entityId: supplierId,
        xp: 55,
        eventKey: `SUPPLIER_PROMOTED:${candidateId}`,
        buildingId: 'suppliers_hub',
      });
      const next = {
        ...s,
        ...eventPatch,
        suppliers: [newSupplier, ...s.suppliers],
        supplierCandidates: (s.supplierCandidates || []).map((c) =>
          c.id === candidateId
            ? {
                ...c,
                convertedSupplierId: supplierId,
                stage: 'VERIFIED_FIRST_HAND' as const,
                updatedAt: now,
              }
            : c
        ),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: 'Dipromosikan ke Mitra Supplier Aktif',
      description: `${newSupplier.name} kini siap ditautkan ke produk & PO.`,
      variant: 'success',
    });
    return newSupplier;
  },

  promoteResearchToCatalog: (researchId) => {
    const state = get();
    const research = (state.productResearches || []).find((r) => r.id === researchId);
    if (!research) return null;

    if (research.promotedProductId) {
      const existingProd = state.products.find((p) => p.id === research.promotedProductId);
      if (existingProd) {
        get().pushToast({
          title: 'Produk Sudah Ada di Katalog',
          description: `${existingProd.name} sudah dipromosikan sebelumnya.`,
          variant: 'info',
        });
        return existingProd;
      }
    }

    const activeQuote = getActiveResearchQuote(research);
    const bizSuppliers = state.suppliers.filter((s) => s.businessId === state.activeBusinessId);
    let linkedSupplierId = bizSuppliers[0]?.id || '';

    if (activeQuote?.supplierCandidateId) {
      const cand = (state.supplierCandidates || []).find(
        (c) => c.id === activeQuote.supplierCandidateId
      );
      if (cand?.convertedSupplierId) {
        linkedSupplierId = cand.convertedSupplierId;
      } else if (cand) {
        const promotedSup = get().promoteSupplierCandidateToActive(cand.id);
        if (promotedSup) linkedSupplierId = promotedSup.id;
      }
    }

    const now = new Date().toISOString();
    const prodId = `prod-${Date.now()}`;
    const skuCode =
      research.skuDraft?.trim() || `SKU-${String(state.products.length + 1).padStart(3, '0')}`;
    const purchaseCost = activeQuote?.wholesalePrice || Math.round(research.targetSellingPrice * 0.5);

    const newProduct: Product = {
      id: prodId,
      businessId: state.activeBusinessId,
      sku: skuCode,
      name: research.name,
      description:
        research.aiAnalysis?.marketDemandSummary ||
        research.notes ||
        `Produk hasil riset kategori ${research.category}.`,
      category: research.category || 'Umum',
      imageCode: skuCode.slice(0, 2).toUpperCase(),
      variants:
        research.variantsDraft && research.variantsDraft.length > 0
          ? research.variantsDraft.map((v, idx) => {
              const varPrice = v.price && v.price > 0 ? v.price : research.targetSellingPrice;
              const varCost =
                research.targetSellingPrice > 0 && varPrice !== research.targetSellingPrice
                  ? Math.max(1000, Math.round(purchaseCost * (varPrice / research.targetSellingPrice)))
                  : purchaseCost;
              const varSku = v.sku?.trim() || `${skuCode}-V${String(idx + 1).padStart(2, '0')}`;
              return {
                id: `var-${Date.now()}-${idx + 1}`,
                sku: varSku,
                name: v.name,
                attributes: v.attributes || v.name,
                sellingPrice: varPrice,
                supplierCost: varCost,
                supplierStock:
                  v.stock !== undefined ? v.stock : Math.max(25, activeQuote?.moqUnits || 25),
                minStockAlert: 10,
              };
            })
          : [
              {
                id: `var-${Date.now()}-1`,
                sku: `${skuCode}-STD`,
                name: 'Standar',
                attributes: 'Varian Utama',
                sellingPrice: research.targetSellingPrice,
                supplierCost: purchaseCost,
                supplierStock: Math.max(25, activeQuote?.moqUnits || 25),
                minStockAlert: 10,
              },
            ],
      supplierLinks: linkedSupplierId
        ? [
            {
              supplierId: linkedSupplierId,
              supplierSku: `SUP-${skuCode}`,
              purchasePrice: purchaseCost,
              stockAvailable: Math.max(25, activeQuote?.moqUnits || 25),
              leadTimeHours: activeQuote?.leadTimeHours || 18,
              isPrimary: true,
              lastUpdated: now,
            },
          ]
        : [],
      sellingPrice: research.targetSellingPrice,
      weightGrams: research.weightGrams || 400,
      dimensionsCm: '20x15x10',
      estimatedMarketplaceFeePercent: research.marketplaceFeePercent ?? 6.5,
      estimatedShippingSubsidy: research.shippingSubsidy ?? 5000,
      estimatedAdCostPerUnit: research.estimatedAdCostPerUnit ?? 12000,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };

    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'PRODUCT_CREATED',
        title: `Produk Riset Dipromosikan: ${newProduct.name}`,
        description: `SKU ${newProduct.sku} · Target Jual ${formatIDR(newProduct.sellingPrice)}`,
        entityId: prodId,
        xp: 60,
        eventKey: `RESEARCH_PROMOTED:${researchId}`,
        buildingId: 'showroom',
      });
      const next = {
        ...s,
        ...eventPatch,
        products: [newProduct, ...s.products],
        productResearches: (s.productResearches || []).map((r) =>
          r.id === researchId
            ? {
                ...r,
                stage: 'WINNING' as const,
                promotedProductId: prodId,
                updatedAt: now,
              }
            : r
        ),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: 'Produk Masuk Katalog Aktif',
      description: `${newProduct.name} siap dijual di Produk & Harga serta Pesanan.`,
      variant: 'success',
    });
    return newProduct;
  },

  importResearchCsv: (csvText) => {
    const state = get();
    const existingNames = (state.supplierCandidates || [])
      .filter((c) => c.businessId === state.activeBusinessId)
      .map((c) => c.name);
    const parsed = parseResearchCsvImport(csvText, existingNames);
    const now = new Date().toISOString();
    const bizId = state.activeBusinessId;

    const newCandidates: SupplierCandidate[] = parsed.candidatesToCreate.map((c, idx) => ({
      ...c,
      id: `supcand-csv-${Date.now()}-${idx}`,
      businessId: bizId,
      createdAt: now,
      updatedAt: now,
    }));

    const candidateByName = new Map(
      [...(state.supplierCandidates || []), ...newCandidates].map((c) => [
        c.name.trim().toLowerCase(),
        c.id,
      ])
    );

    const newItems: ProductResearchItem[] = parsed.items.map((item, idx) => ({
      ...item,
      id: `res-csv-${Date.now()}-${idx}`,
      businessId: bizId,
      supplierQuotes: item.supplierQuotes.map((q) => ({
        ...q,
        supplierCandidateId:
          candidateByName.get(q.supplierName.trim().toLowerCase()) || q.supplierCandidateId,
      })),
      createdAt: now,
      updatedAt: now,
    }));

    if (newItems.length > 0 || newCandidates.length > 0) {
      set((s) => {
        const next = {
          ...s,
          productResearches: [...newItems, ...(s.productResearches || [])],
          supplierCandidates: [...newCandidates, ...(s.supplierCandidates || [])],
        };
        persistSlice(next);
        return next;
      });
    }

    get().pushToast({
      title: `Impor CSV Riset: ${newItems.length} Produk`,
      description: `${newCandidates.length} kandidat supplier baru ditambahkan${parsed.skippedRows ? `, ${parsed.skippedRows} baris dilewati` : ''}.`,
      variant: newItems.length > 0 ? 'success' : 'warning',
    });

    return {
      importedCount: newItems.length,
      candidatesCreated: newCandidates.length,
      skippedRows: parsed.skippedRows,
    };
  },

  importSupplierCandidates: (candidates) => {
    const state = get();
    const bizId = state.activeBusinessId;
    const now = new Date().toISOString();
    const existingKeys = new Set(
      (state.supplierCandidates || [])
        .filter((c) => c.businessId === bizId)
        .map((c) => `${c.name.trim().toLowerCase()}::${c.city.trim().toLowerCase()}`)
    );

    const toAdd: SupplierCandidate[] = [];
    let skippedDuplicates = 0;

    candidates.forEach((cand, idx) => {
      const key = `${cand.name.trim().toLowerCase()}::${cand.city.trim().toLowerCase()}`;
      if (!cand.name.trim() || existingKeys.has(key)) {
        skippedDuplicates += 1;
        return;
      }
      existingKeys.add(key);
      toAdd.push({
        ...cand,
        id: `supcand-gmap-${Date.now()}-${idx}`,
        businessId: bizId,
        createdAt: now,
        updatedAt: now,
      });
    });

    if (toAdd.length > 0) {
      set((s) => {
        const next = {
          ...s,
          supplierCandidates: [...toAdd, ...(s.supplierCandidates || [])],
        };
        persistSlice(next);
        return next;
      });
    }

    get().pushToast({
      title: `Impor Google Maps Scraper: ${toAdd.length} Kandidat`,
      description:
        skippedDuplicates > 0
          ? `${skippedDuplicates} duplikat dilewati otomatis.`
          : 'Kandidat supplier siap dicek skor tangan pertama & dihubungi via WhatsApp.',
      variant: toAdd.length > 0 ? 'success' : 'warning',
    });

    return {
      createdCount: toAdd.length,
      skippedDuplicates,
    };
  },

  mergeIncomingExtensionScrapes: (items, options = {}) => {
    if (!Array.isArray(items) || items.length === 0) {
      return { createdCount: 0, updatedCount: 0 };
    }
    let result = { createdCount: 0, updatedCount: 0 };
    set((s) => {
      const merged = mergeExtensionScrapeQueue(s.extensionScrapes || [], items);
      result = { createdCount: merged.createdCount, updatedCount: merged.updatedCount };
      const next = {
        ...s,
        extensionScrapes: merged.items,
      };
      persistSlice(next);
      return next;
    });

    if (!options.silent && (result.createdCount > 0 || result.updatedCount > 0)) {
      get().pushToast({
        title: `Inbox Scrape Marketplace: ${result.createdCount + result.updatedCount} Produk`,
        description: `${result.createdCount} produk baru masuk${result.updatedCount > 0 ? `, ${result.updatedCount} diperbarui detailnya` : ''}.`,
        variant: 'success',
      });
    }
    return result;
  },

  importExtensionJson: (rawPayload, transport = 'JSON_IMPORT') => {
    const bizId = get().activeBusinessId;
    const parsed = parseExtensionScrapeBatch(rawPayload, {
      businessId: bizId,
      transport,
    });
    if (parsed.items.length === 0) {
      get().pushToast({
        title: 'Tidak Ada Produk Valid',
        description: 'Pastikan format JSON berasal dari Chrome Extension Dropship OS (Shopee/Tokopedia/TikTok/Lazada/Blibli).',
        variant: 'warning',
      });
      return { createdCount: 0, updatedCount: 0, skippedCount: parsed.skippedCount };
    }
    const merged = get().mergeIncomingExtensionScrapes(parsed.items, { silent: false });
    return {
      ...merged,
      skippedCount: parsed.skippedCount,
    };
  },

  updateExtensionScrapeStatus: (id, patch) => {
    const now = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        extensionScrapes: (s.extensionScrapes || []).map((item) =>
          item.id === id ? { ...item, ...patch, updatedAt: now } : item
        ),
      };
      persistSlice(next);
      return next;
    });
    if (typeof fetch !== 'undefined') {
      void fetch(`/api/research/extension-queue/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }).catch(() => {});
    }
  },

  deleteExtensionScrape: (id) => {
    set((s) => {
      const next = {
        ...s,
        extensionScrapes: (s.extensionScrapes || []).filter((item) => item.id !== id),
      };
      persistSlice(next);
      return next;
    });
    if (typeof fetch !== 'undefined') {
      void fetch(`/api/research/extension-queue/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  },

  clearExtensionScrapes: (businessId) => {
    const targetBiz = businessId || get().activeBusinessId;
    set((s) => {
      const next = {
        ...s,
        extensionScrapes: (s.extensionScrapes || []).filter(
          (item) => item.businessId !== targetBiz
        ),
      };
      persistSlice(next);
      return next;
    });
    if (typeof fetch !== 'undefined') {
      void fetch(
        `/api/research/extension-queue?businessId=${encodeURIComponent(targetBiz)}`,
        { method: 'DELETE' }
      ).catch(() => {});
    }
    get().pushToast({
      title: 'Inbox Scrape Dibersihkan',
      variant: 'info',
    });
  },

  promoteExtensionScrapeToResearch: (scrapeId, options = {}) => {
    const state = get();
    const scrapeItem = (state.extensionScrapes || []).find((x) => x.id === scrapeId);
    if (!scrapeItem) return null;

    if (scrapeItem.promotedResearchId) {
      const existing = (state.productResearches || []).find(
        (r) => r.id === scrapeItem.promotedResearchId
      );
      if (existing) {
        get().pushToast({
          title: 'Sudah Ada di Pipeline Riset',
          description: `${existing.name} sudah dimasukkan sebelumnya.`,
          variant: 'info',
        });
        return existing;
      }
    }

    const bizResearchCount = (state.productResearches || []).filter(
      (r) => r.businessId === state.activeBusinessId
    ).length;

    const draft = convertScrapeItemToResearchInput(scrapeItem, {
      skuIndex: bizResearchCount,
      estimatedWholesaleCost: options.estimatedWholesaleCost,
    });
    const created = get().addProductResearch(draft);
    get().updateExtensionScrapeStatus(scrapeId, {
      status: 'PROMOTED_RESEARCH' as ExtensionScrapeStatus,
      promotedResearchId: created.id,
    });
    return created;
  },

  promoteExtensionScrapeToSupplier: (scrapeId) => {
    const state = get();
    const scrapeItem = (state.extensionScrapes || []).find((x) => x.id === scrapeId);
    if (!scrapeItem) return null;

    const targetShopName =
      scrapeItem.shopName || (scrapeItem.shopHandle ? `@${scrapeItem.shopHandle}` : '');
    if (!targetShopName) {
      get().pushToast({
        title: 'Nama Toko Asli Belum Terbaca',
        description:
          'Buka halaman detail produk di marketplace lalu pindai ulang dengan ekstensi agar nama toko asli tercatat.',
        variant: 'warning',
      });
      return null;
    }

    const existing = (state.supplierCandidates || []).find(
      (c) =>
        c.businessId === state.activeBusinessId &&
        c.name.trim().toLowerCase() === targetShopName.trim().toLowerCase() &&
        c.city.trim().toLowerCase() === scrapeItem.shopCity.trim().toLowerCase()
    );
    if (existing) {
      get().updateExtensionScrapeStatus(scrapeId, {
        promotedSupplierCandidateId: existing.id,
      });
      get().pushToast({
        title: 'Toko Sudah Ada di Kandidat Supplier',
        description: `${existing.name} (${existing.city})`,
        variant: 'info',
      });
      return existing;
    }

    const candInput = convertScrapeItemToSupplierCandidate(scrapeItem);
    const created = get().addSupplierCandidate(candInput);
    get().updateExtensionScrapeStatus(scrapeId, {
      promotedSupplierCandidateId: created.id,
    });
    return created;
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
      selectedProgressOrderId: null,
      selectedLabelOrderId: null,
      selectedCustomerId: null,
      selectedPoId: null,
      active3DPulse: null,
      marketplaceSkuMappings: [],
      marketplaceOrderQueue: [],
      marketplaceSettlements: [],
      marketplaceSyncLogs: [],
      marketingApiLogs: [],
      extensionScrapes: [],
    }));
    get().pushToast({
      title: 'Data Demo Direset',
      description: 'Seluruh data awal Indonesia telah dipulihkan.',
      variant: 'info',
    });
  },
}));
