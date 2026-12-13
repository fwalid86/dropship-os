export type NavPage =
  | 'overview'
  | 'beginner-guide'
  | 'process-flowchart'
  | 'world'
  | 'orders'
  | 'payment-validation'
  | 'products'
  | 'suppliers'
  | 'research'
  | 'fulfillment'
  | 'customers'
  | 'channels'
  | 'marketing'
  | 'marketing-guide'
  | 'inbox'
  | 'integrations'
  | 'analytics'
  | 'finance'
  | 'team'
  | 'assistant'
  | 'achievements'
  | 'uat-checklist'
  | 'settings';

export type OrderStatus =
  | 'NEW'
  | 'VERIFICATION'
  | 'VERIFIED'
  | 'WAITING FOR SUPPLIER'
  | 'SUPPLIER PROCESSING'
  | 'READY TO SHIP'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FAILED DELIVERY'
  | 'RETURNED'
  | 'REFUNDED'
  | 'DISPUTED';

export type PaymentStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'REFUNDED' | 'PARTIAL';

export type OrderPaymentMethod =
  | 'COD'
  | 'TRANSFER_BANK'
  | 'VIRTUAL_ACCOUNT'
  | 'QRIS_EWALLET'
  | 'MARKETPLACE_ESCROW';

export type ChannelType =
  | 'Shopee'
  | 'Tokopedia'
  | 'TikTok Shop'
  | 'Lazada'
  | 'Blibli'
  | 'Website'
  | 'WhatsApp'
  | 'Manual Sales';

export type DataSourceType = 'ACTUAL' | 'ESTIMATED' | 'DEMO';

export interface Business {
  id: string;
  name: string;
  legalName: string;
  city: string;
  currency: 'IDR';
  timezone: 'Asia/Jakarta';
  locale: 'id-ID';
  taxRatePercent: number;
  defaultAdAllocationPercent: number;
  createdAt: string;
}

export interface SupplierPriceHistory {
  id: string;
  productId: string;
  price: number;
  recordedAt: string;
  note: string;
}

export interface Supplier {
  id: string;
  businessId: string;
  code: string;
  name: string;
  businessName: string;
  contactPerson: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  city: string;
  categories: string[];
  notes: string;
  status: 'ACTIVE' | 'PAUSED' | 'BLACKLISTED';
  rating: number;
  paymentTerms: string;
  shippingTerms: string;
  avgProcessingHours: number;
  lateShipmentsCount: number;
  complaintsCount: number;
  createdAt: string;
}

export interface ProductVariant {
  id: string;
  sku: string;
  name: string;
  attributes: string;
  sellingPrice: number;
  supplierCost: number;
  supplierStock: number;
  minStockAlert: number;
}

export interface ProductSupplierLink {
  supplierId: string;
  supplierSku: string;
  purchasePrice: number;
  stockAvailable: number;
  leadTimeHours: number;
  isPrimary: boolean;
  lastUpdated: string;
}

export interface Product {
  id: string;
  businessId: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  imageCode: string;
  variants: ProductVariant[];
  supplierLinks: ProductSupplierLink[];
  sellingPrice: number;
  weightGrams: number;
  dimensionsCm: string;
  estimatedMarketplaceFeePercent: number;
  estimatedShippingSubsidy: number;
  estimatedAdCostPerUnit: number;
  marginAlertStatus?: 'HEALTHY' | 'THIN_MARGIN' | 'NEGATIVE_MARGIN';
  marginAlertSummary?: string;
  lastCostChangeAt?: string;
  status: 'ACTIVE' | 'DRAFT' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

export interface SalesChannel {
  id: string;
  businessId: string;
  type: ChannelType;
  channelName: string;
  storeName: string;
  connectionStatus: 'DEMO_CONNECTED' | 'DISCONNECTED' | 'NEEDS_CREDENTIALS';
  commissionPercent: number;
  adminFeeFlat: number;
  lastSyncAt: string | null;
  storeUrl: string;
  notes: string;
}

export interface CustomerAddress {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  street: string;
  city: string;
  province: string;
  postalCode: string;
  isDefault: boolean;
}

export interface CustomerNote {
  id: string;
  author: string;
  content: string;
  type: 'NOTE' | 'COMPLAINT' | 'FOLLOW_UP';
  createdAt: string;
  resolved?: boolean;
}

export interface Customer {
  id: string;
  businessId: string;
  name: string;
  phone: string;
  whatsapp: string;
  email: string;
  city: string;
  segment: 'VIP' | 'REPEAT' | 'NEW' | 'AT_RISK';
  tags: string[];
  addresses: CustomerAddress[];
  notes: CustomerNote[];
  followUpDate: string | null;
  createdAt: string;
}

export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  variantId: string;
  variantName: string;
  sku: string;
  quantity: number;
  sellingPrice: number;
  purchaseCost: number;
  supplierId: string;
}

export type VerificationCheckKey =
  | 'payment'
  | 'duplicate_customer'
  | 'address_courier'
  | 'supplier_stock'
  | 'margin';

export type VerificationExecutionMethod =
  | 'AUTO_GATEWAY'
  | 'MANUAL_MUTATION'
  | 'COD_RISK_ENGINE'
  | 'COD_WA_CONFIRM'
  | 'COD_DP_SECURITY'
  | 'WA_SUPPLIER_STOCK'
  | 'CATALOG_STOCK_AUDIT'
  | 'DUPLICATE_CUSTOMER_AUDIT'
  | 'ADDRESS_COURIER_AUDIT'
  | 'MARGIN_AUDIT';

export interface VerificationExecutionProof {
  key: VerificationCheckKey;
  verified: boolean;
  method: VerificationExecutionMethod;
  executedBy: string;
  executedAt: string;
  evidenceRef: string;
  summary: string;
}

export type OrderVerificationChecklist = Partial<Record<VerificationCheckKey, boolean>>;
export type OrderVerificationEvidence = Partial<
  Record<VerificationCheckKey, VerificationExecutionProof>
>;

export type CommunicationChannelId =
  | 'whatsapp'
  | 'instagram'
  | 'facebook_messenger'
  | 'email'
  | 'website_chat'
  | 'telegram';

export type WhatsAppProviderId = 'fonnte' | 'openwa' | 'whatsapp_cloud_api';

export type CommunicationPartyType = 'CUSTOMER' | 'SUPPLIER';

export type WaIntentCategory =
  | 'TANYA_STOK'
  | 'TANYA_STATUS_PROSES'
  | 'KIRIM_INVOICE'
  | 'KIRIM_STATUS_PESANAN'
  | 'KIRIM_STATUS_STOK'
  | 'KONFIRMASI_COD'
  | 'MINTA_BUKTI_BAYAR'
  | 'KIRIM_PO'
  | 'MINTA_RESI'
  | 'UMUM';

export interface OrderOperationalActionRecord {
  id: string;
  stage: OrderStatus;
  actionCode: string;
  label: string;
  actor: string;
  timestamp: string;
  channel?: CommunicationChannelId;
  provider?: WhatsAppProviderId;
  targetParty?: CommunicationPartyType;
  detail: string;
}

export interface OrderStatusHistory {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedBy: string;
  note: string;
  timestamp: string;
}

export interface RajaOngkirCity {
  cityId: string;
  cityName: string;
  province: string;
  type: 'Kota' | 'Kabupaten';
  postalCode?: string;
}

export interface RajaOngkirServiceRate {
  courierCode: 'jne' | 'sicepat' | 'jnt' | 'pos' | 'tiki' | 'anteraja';
  courierName: string;
  service: string;
  description: string;
  cost: number;
  etd: string;
}

export interface OrderRajaOngkirCheck {
  originCityId: string;
  originCityName: string;
  destinationCityId: string;
  destinationCityName: string;
  weightGrams: number;
  courierCode: string;
  serviceName: string;
  estimatedCost: number;
  etd: string;
  mode: 'LIVE' | 'SANDBOX';
  checkedAt: string;
}

export type SupplierStockCheckStatus =
  | 'IDLE'
  | 'WAITING_SUPPLIER'
  | 'STOCK_READY'
  | 'STOCK_EMPTY'
  | 'STOCK_PARTIAL';

export type CustomerPaymentClaimStatus =
  | 'NONE'
  | 'CLAIMED_PENDING_ADMIN'
  | 'ADMIN_CONFIRMED'
  | 'ADMIN_REJECTED';

export type SettlementStatus =
  | 'NOT_DUE'
  | 'IN_TRANSIT'
  | 'SETTLEMENT_PENDING'
  | 'SETTLED'
  | 'DISPUTED';

export type ReturnReasonCategory =
  | 'BUYER_CANCEL_RTS'
  | 'SUPPLIER_ERROR'
  | 'COURIER_DAMAGE_LOST'
  | 'PRODUCT_DEFECT';

export interface Order {
  id: string;
  businessId: string;
  orderNumber: string;
  orderDate: string;
  channelId: string;
  channelType: ChannelType;
  customerId: string;
  customerName: string;
  shippingAddress: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  shippingFeeCharged: number;
  marketplaceFee: number;
  adCostAttributed: number;
  totalOrderValue: number;
  paymentStatus: PaymentStatus;
  settlementStatus?: SettlementStatus;
  settledAt?: string;
  settlementReference?: string;
  settledAmount?: number;
  paymentMethod?: OrderPaymentMethod;
  paymentReference?: string;
  downPaymentAmount?: number;
  codVerifiedAt?: string;
  codVerificationNote?: string;
  paymentClaimStatus?: CustomerPaymentClaimStatus;
  paymentClaimedAt?: string;
  paymentClaimNote?: string;
  paymentAdminConfirmedAt?: string;
  paymentAdminConfirmedBy?: string;
  stockCheckStatus?: SupplierStockCheckStatus;
  stockCheckRequestedAt?: string;
  stockCheckRespondedAt?: string;
  stockConfirmedExpiresAt?: string;
  stockCheckAvailableQty?: number;
  stockCheckSummary?: string;
  rajaongkirCheck?: OrderRajaOngkirCheck;
  fulfillmentStatus: OrderStatus;
  shippingProvider: string;
  trackingNumber: string;
  notes: string;
  internalNotes: string;
  returnReasonCategory?: ReturnReasonCategory;
  returnClaimAmount?: number;
  returnEvidenceNote?: string;
  statusHistory: OrderStatusHistory[];
  verificationChecklist?: OrderVerificationChecklist;
  verificationEvidence?: OrderVerificationEvidence;
  operationalLogs?: OrderOperationalActionRecord[];
  stageResetTimestamps?: Partial<Record<OrderStatus, string>>;
  wizardStepResets?: Record<string, string>;
  marketplaceProvider?: MarketplaceProviderId;
  externalOrderId?: string;
  externalShopId?: string;
  marketplaceAwbSyncedAt?: string;
  marketplaceAwbSyncStatus?: 'NOT_SYNCED' | 'SYNCED' | 'FAILED';
  marketplaceAwbSyncDetail?: string;
  updatedAt?: string;
  isDemoData: boolean;
}

export interface PurchaseOrderItem {
  id: string;
  orderId: string;
  orderNumber: string;
  productId: string;
  productName: string;
  variantName: string;
  quantity: number;
  expectedCost: number;
  actualCost: number;
  fulfilledQty: number;
}

export type PurchaseOrderStatus =
  | 'DRAFT'
  | 'SENT_TO_SUPPLIER'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'PARTIAL'
  | 'SHIPPED'
  | 'COMPLETED'
  | 'REJECTED_BY_SUPPLIER'
  | 'PRICE_CHANGED'
  | 'DELAYED';

export interface PurchaseOrder {
  id: string;
  businessId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  items: PurchaseOrderItem[];
  totalExpectedCost: number;
  totalActualCost: number;
  supplierConfirmedAt: string | null;
  instructions: string;
  paymentDueDate: string;
  slaDueAt?: string;
  rejectionReason?: string;
  priceAdjustmentNote?: string;
  supplierFeedbackAt?: string;
  isPaid: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface Shipment {
  id: string;
  businessId: string;
  shipmentNumber: string;
  orderId: string;
  orderNumber: string;
  purchaseOrderId: string;
  supplierId: string;
  courier: string;
  trackingNumber: string;
  shippingCostActual: number;
  status: 'PREPARING' | 'IN_TRANSIT' | 'DELIVERED' | 'FAILED';
  shippedAt: string;
  deliveredAt: string | null;
}

export type TransactionCategory =
  | 'PENJUALAN_ORDER'
  | 'PEMBAYARAN_SUPPLIER'
  | 'BIAYA_MARKETPLACE'
  | 'BIAYA_IKLAN'
  | 'ONGKOS_KIRIM'
  | 'OPERASIONAL'
  | 'REFUND_PELANGGAN'
  | 'DISKON'
  | 'LAINNYA';

export interface FinanceTransaction {
  id: string;
  businessId: string;
  transactionCode: string;
  date: string;
  category: TransactionCategory;
  description: string;
  amount: number;
  type: 'INFLOW' | 'OUTFLOW';
  relatedOrderId?: string;
  relatedOrderNumber?: string;
  relatedPoId?: string;
  paymentMethod: 'TRANSFER_BCA' | 'QRIS' | 'MARKETPLACE_ESCROW' | 'VIRTUAL_ACCOUNT' | 'KAS';
  status: 'SETTLED' | 'PENDING' | 'VOID';
  sourceType: DataSourceType;
}

export type MarketingApiProviderId =
  | 'meta_ads'
  | 'tiktok_ads'
  | 'shopee_ads'
  | 'tokopedia_ads'
  | 'google_ads';

export type SocialPublishPlatform =
  | 'Instagram'
  | 'Instagram Reels'
  | 'Facebook Page'
  | 'TikTok';

export interface Campaign {
  id: string;
  businessId: string;
  name: string;
  channelType: ChannelType | 'Instagram Ads' | 'TikTok Ads' | 'Google Ads';
  productId: string;
  budget: number;
  spent: number;
  impressions?: number;
  attributedRevenue: number;
  clicks: number;
  conversions: number;
  status: 'ACTIVE' | 'PAUSED' | 'ENDED';
  startDate: string;
  endDate: string;
  providerId?: MarketingApiProviderId;
  externalCampaignId?: string;
  syncSource?: 'API_LIVE' | 'API_SANDBOX' | 'LOCAL';
  lastSyncedAt?: string;
}

export interface ContentCalendarItem {
  id: string;
  businessId: string;
  title: string;
  platform:
    | 'TikTok'
    | 'Instagram'
    | 'Instagram Reels'
    | 'Facebook Page'
    | 'Shopee Video'
    | 'WhatsApp Broadcast';
  productId: string;
  contentType: 'CAPTION' | 'DESCRIPTION' | 'VIDEO_SCRIPT';
  scheduledDate: string;
  status: 'IDEA' | 'DRAFTED' | 'SCHEDULED' | 'PUBLISHED' | 'FAILED';
  copyText: string;
  publishChannelProvider?: MarketingApiProviderId;
  externalPostId?: string;
  publishedAt?: string;
  permalink?: string;
  publishError?: string;
}

export type AiAgentDetectedIntent =
  | 'CUSTOMER_PRODUCT_INQUIRY'
  | 'CUSTOMER_ORDER_CONFIRMATION'
  | 'CUSTOMER_ORDER_DETAILS_PROVIDED'
  | 'CUSTOMER_PAYMENT_CONFIRMATION'
  | 'CUSTOMER_COD_READY'
  | 'CUSTOMER_ORDER_STATUS'
  | 'CUSTOMER_STOCK_INQUIRY'
  | 'CUSTOMER_CANCEL_OR_COMPLAINT'
  | 'SUPPLIER_STOCK_READY'
  | 'SUPPLIER_STOCK_EMPTY'
  | 'SUPPLIER_STOCK_PARTIAL'
  | 'SUPPLIER_TRACKING_NUMBER'
  | 'SUPPLIER_PO_CONFIRMED'
  | 'GENERAL';

export type ConversationAgentWorkflowStage =
  | 'IDLE'
  | 'WAITING_SUPPLIER_STOCK'
  | 'AWAITING_ORDER_CONFIRMATION'
  | 'AWAITING_CUSTOMER_DATA_AND_PAYMENT'
  | 'ORDER_CREATED';

export interface ConversationAgentSession {
  stage: ConversationAgentWorkflowStage;
  inquiryId?: string;
  linkedSupplierConversationId?: string;
  linkedCustomerConversationId?: string;
  productId?: string;
  productName?: string;
  variantId?: string;
  variantName?: string;
  supplierId?: string;
  supplierName?: string;
  quantity?: number;
  stockVerifiedReady?: boolean;
  stockCheckOutcome?: 'NONE' | 'READY' | 'EMPTY' | 'PARTIAL';
  stockAvailableQty?: number;
  customerAgreedToOrder?: boolean;
  recipientName?: string;
  shippingAddress?: string;
  shippingProvider?: string;
  paymentMethod?: OrderPaymentMethod;
  missingFields?: string[];
  updatedAt: string;
}

export interface AiChatAgentConfig {
  enabled: boolean;
  autoReplyCustomer: boolean;
  autoReplySupplier: boolean;
  autoProcessPaymentClaim: boolean;
  autoParseSupplierStock: boolean;
  autoApplyCodConfirm: boolean;
  autoExtractTrackingNumber: boolean;
  autoCheckSupplierStockOnInquiry?: boolean;
  autoCreateOrderOnConfirm?: boolean;
  preferredEngine: 'AUTO' | 'GEMINI_AI' | 'RULE_ENGINE';
  disabledConversationIds: string[];
}

export interface AiAgentExecutionLog {
  id: string;
  businessId: string;
  timestamp: string;
  conversationId: string;
  partyType: CommunicationPartyType;
  partyName: string;
  relatedOrderId?: string;
  relatedOrderNumber?: string;
  inboundText: string;
  detectedIntent: AiAgentDetectedIntent;
  confidence: number;
  engine: 'GEMINI_AI' | 'RULE_ENGINE';
  actionsTaken: string[];
  autoReplySent?: string;
  requiresAdminConfirm?: boolean;
  adminConfirmResolved?: boolean;
}

export interface ForwardedMessageOrigin {
  sourceConversationId: string;
  sourceMessageId: string;
  sourcePartyType: CommunicationPartyType;
  sourcePartyName: string;
  sourceTimestamp: string;
  originalText: string;
}

export interface MessageReaction {
  emoji: string;
  sender: 'AGENT' | 'CUSTOMER' | 'SUPPLIER';
  senderName?: string;
  timestamp: string;
}

export interface ConversationMessage {
  id: string;
  sender: 'CUSTOMER' | 'SUPPLIER' | 'AGENT';
  senderName: string;
  text: string;
  timestamp: string;
  channel?: CommunicationChannelId;
  provider?: WhatsAppProviderId | 'internal_demo';
  gatewayMessageId?: string;
  deliveryStatus?: 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'PLAYED' | 'FAILED';
  deliveredAt?: string;
  readAt?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: 'AGENT' | 'CUSTOMER' | 'SUPPLIER';
  isEdited?: boolean;
  editedAt?: string;
  originalText?: string;
  reactions?: MessageReaction[];
  intent?: WaIntentCategory;
  relatedOrderNumber?: string;
  handledByAi?: boolean;
  aiIntent?: AiAgentDetectedIntent;
  aiConfidence?: number;
  forwardedFrom?: ForwardedMessageOrigin;
}

export interface Conversation {
  id: string;
  businessId: string;
  partyType?: CommunicationPartyType;
  customerId: string;
  supplierId?: string;
  customerName: string;
  phone?: string;
  channel: 'WhatsApp' | 'Instagram' | 'Facebook Messenger' | 'Email' | 'Website Chat' | 'Telegram';
  provider?: WhatsAppProviderId | 'internal_demo';
  label:
    | 'Tanya Produk'
    | 'Komplain'
    | 'Cek Resi'
    | 'Reseller'
    | 'VIP'
    | 'Supplier Stok'
    | 'Supplier PO'
    | 'Order & Invoice';
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  assignedTo: string;
  followUpStatus: 'OPEN' | 'WAITING_CUSTOMER' | 'RESOLVED';
  relatedOrderId?: string;
  relatedOrderNumber?: string;
  relatedPoId?: string;
  agentSession?: ConversationAgentSession;
  presenceStatus?: 'ONLINE' | 'TYPING' | 'RECORDING' | 'OFFLINE';
  presenceUpdatedAt?: string;
  unreadCount?: number;
  lastMessageAt: string;
  messages: ConversationMessage[];
}

export interface TeamMember {
  id: string;
  businessId: string;
  name: string;
  role: 'Owner' | 'Operations Lead' | 'CS & Order Admin' | 'Marketing Specialist' | 'Finance Officer';
  email: string;
  phone: string;
  status: 'ACTIVE' | 'OFFLINE';
  assignedTasksCount: number;
}

export interface TeamTask {
  id: string;
  businessId: string;
  title: string;
  description: string;
  assigneeId: string;
  assigneeName: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  dueDate: string;
  relatedModule: NavPage;
}

export type DomainEventType =
  | 'ORDER_CREATED'
  | 'ORDER_VERIFIED'
  | 'SUPPLIER_ASSIGNED'
  | 'PURCHASE_ORDER_CREATED'
  | 'ORDER_SHIPPED'
  | 'ORDER_COMPLETED'
  | 'PRODUCT_CREATED'
  | 'SUPPLIER_CREATED'
  | 'PAYMENT_RECORDED'
  | 'BUSINESS_MILESTONE_REACHED';

export interface DomainEvent {
  id: string;
  businessId: string;
  type: DomainEventType;
  title: string;
  description: string;
  entityId: string;
  timestamp: string;
  xpAwarded: number;
}

export interface XpTransaction {
  id: string;
  eventKey: string;
  eventType: DomainEventType | 'QUEST_COMPLETED' | 'ACHIEVEMENT_UNLOCKED';
  amount: number;
  description: string;
  timestamp: string;
}

export interface Achievement {
  id: string;
  code:
    | 'FIRST_SALE'
    | 'SUPPLIER_HUNTER'
    | 'ORDER_MASTER'
    | 'PROFIT_MAKER'
    | 'CUSTOMER_KEEPER'
    | 'AUTOMATION_EXPERT';
  title: string;
  description: string;
  xpReward: number;
  targetValue: number;
  currentValue: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface QuestItem {
  id: string;
  period: 'DAILY' | 'WEEKLY';
  title: string;
  description: string;
  xpReward: number;
  targetCount: number;
  currentCount: number;
  completed: boolean;
}

export interface PlayerProfile {
  ownerName: string;
  title: string;
  xp: number;
  level: number;
  reputationScore: number;
  streakDays: number;
  xpLedger: XpTransaction[];
  achievements: Achievement[];
  quests: QuestItem[];
}

export type BuildingId =
  | 'headquarters'
  | 'warehouse'
  | 'showroom'
  | 'delivery'
  | 'finance'
  | 'marketing'
  | 'staff'
  | 'suppliers_hub';

export interface BuildingState {
  id: BuildingId;
  name: string;
  module: NavPage;
  level: number;
  activePulseCount: number;
  lastEventText: string;
}

export interface WorldConfiguration {
  graphicsQuality: 'HIGH' | 'LOW';
  showSupplierNetwork: boolean;
  showVehicles: boolean;
  cameraPreset: 'OVERVIEW' | 'HQ' | 'LOGISTICS' | 'COMMERCE';
  buildings: BuildingState[];
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  highlights?: string[];
  nextSteps?: string[];
  source?: 'gemini' | 'demo';
  timestamp: string;
  suggestedAction?: {
    type: string;
    title: string;
    description: string;
    requiresConfirmation: boolean;
    targetId?: string;
    payloadValue?: number;
    executed?: boolean;
  };
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  module: NavPage;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'info' | 'warning' | 'error';
}

export interface PaymentAutomationRuleConfig {
  enabledOnOrderCreate: boolean;
  autoVerifyPaidPrepaid: boolean;
  autoApproveLowRiskCod: boolean;
  autoHoldHighRiskCod: boolean;
  autoCancelExpiredHold24h: boolean;
}

export interface PaymentAutomationRunLog {
  id: string;
  businessId: string;
  timestamp: string;
  trigger: 'MANUAL_BATCH' | 'PROCESS_BATCH' | 'ORDER_CREATED';
  processLabel: string;
  processedCount: number;
  autoReleasedCount: number;
  codAutoApprovedCount: number;
  highRiskHeldCount: number;
  expiredCancelledCount: number;
  details: string[];
}

export interface WhatsAppBusinessTemplateSpec {
  id: string;
  intent: WaIntentCategory;
  templateName: string;
  category: 'UTILITY' | 'MARKETING';
  languageCode: string;
  bodyPreview: string;
}

export interface CommunicationGatewayConfig {
  activeWhatsappProvider: WhatsAppProviderId;
  defaultCountryCode: string;
  autoNotifyBuyerOnOrderCreated: boolean;
  autoNotifyBuyerOnShipped: boolean;
  autoNotifySupplierOnPoCreated: boolean;
  enabledChannels: CommunicationChannelId[];
  whatsappBusinessTemplates: WhatsAppBusinessTemplateSpec[];
}

export interface CommunicationDispatchLog {
  id: string;
  businessId: string;
  timestamp: string;
  channel: CommunicationChannelId;
  provider: string;
  mode: 'LIVE' | 'SANDBOX';
  direction: 'OUTBOUND' | 'INBOUND';
  partyType: CommunicationPartyType;
  partyId: string;
  partyName: string;
  recipientPhone: string;
  intent: WaIntentCategory;
  relatedOrderId?: string;
  relatedOrderNumber?: string;
  relatedPoId?: string;
  messagePreview: string;
  gatewayMessageId: string;
  status: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'RECEIVED' | 'DELETED';
  errorDetail?: string;
}

export interface DropshipStateData {
  activeBusinessId: string;
  businesses: Business[];
  suppliers: Supplier[];
  priceHistory: SupplierPriceHistory[];
  products: Product[];
  channels: SalesChannel[];
  customers: Customer[];
  orders: Order[];
  purchaseOrders: PurchaseOrder[];
  shipments: Shipment[];
  transactions: FinanceTransaction[];
  campaigns: Campaign[];
  contents: ContentCalendarItem[];
  conversations: Conversation[];
  teamMembers: TeamMember[];
  tasks: TeamTask[];
  events: DomainEvent[];
  player: PlayerProfile;
  world: WorldConfiguration;
  aiMessages: AiChatMessage[];
  notifications: AppNotification[];
  paymentAutomation?: PaymentAutomationRuleConfig;
  automationLogs?: PaymentAutomationRunLog[];
  communicationConfig?: CommunicationGatewayConfig;
  communicationLogs?: CommunicationDispatchLog[];
  aiAgentConfig?: AiChatAgentConfig;
  aiAgentLogs?: AiAgentExecutionLog[];
  marketplaceSkuMappings?: MarketplaceSkuMapping[];
  marketplaceOrderQueue?: MarketplaceOrderQueueItem[];
  marketplaceSettlements?: MarketplaceSettlementRecord[];
  marketplaceSyncLogs?: MarketplaceSyncLog[];
  marketingApiLogs?: MarketingApiLog[];
  productResearches?: ProductResearchItem[];
  supplierCandidates?: SupplierCandidate[];
  extensionScrapes?: ExtensionScrapeItem[];
  auditLogs?: AuditLogEntry[];
  approvalRequests?: ApprovalRequest[];
  outboxQueue?: OutboxMessageItem[];
}

export type TeamRole = TeamMember['role'];

export type AuditEntityType =
  | 'ORDER'
  | 'PURCHASE_ORDER'
  | 'TRANSACTION'
  | 'PRODUCT'
  | 'SUPPLIER'
  | 'RESEARCH'
  | 'APPROVAL'
  | 'OUTBOX'
  | 'SYSTEM';

export interface AuditLogEntry {
  id: string;
  businessId: string;
  timestamp: string;
  actorName: string;
  actorRole: TeamRole;
  actionType: string;
  entityType: AuditEntityType;
  entityId: string;
  entityLabel: string;
  summary: string;
  beforeValue?: string;
  afterValue?: string;
}

export type ApprovalRequestType =
  | 'REFUND_HIGH_VALUE'
  | 'COD_HIGH_RISK_RELEASE'
  | 'LOW_MARGIN_OVERRIDE'
  | 'HIGH_RISK_RESEARCH_PROMOTE';

export interface ApprovalRequest {
  id: string;
  businessId: string;
  requestType: ApprovalRequestType;
  entityId: string;
  entityLabel: string;
  requestedBy: string;
  requestedRole: TeamRole;
  requestedAt: string;
  reason: string;
  payload?: Record<string, unknown>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  resolvedBy?: string;
  resolvedAt?: string;
  resolutionNote?: string;
  updatedAt?: string;
}

export type OutboxEventType =
  | 'ORDER_CREATED_WA'
  | 'PO_CREATED_WA'
  | 'ORDER_SHIPPED_WA'
  | 'PAYMENT_REMINDER_WA'
  | 'STOCK_EXPIRY_ALERT'
  | 'CUSTOM_WA';

export interface OutboxMessageItem {
  id: string;
  businessId: string;
  idempotencyKey: string;
  eventType: OutboxEventType;
  channel: CommunicationChannelId;
  provider: WhatsAppProviderId;
  partyType: CommunicationPartyType;
  partyId: string;
  partyName: string;
  recipientPhone: string;
  message: string;
  intent: WaIntentCategory;
  relatedOrderId?: string;
  relatedPoId?: string;
  status: 'QUEUED' | 'SENT' | 'FAILED' | 'DEAD_LETTER';
  attempts: number;
  maxAttempts: number;
  nextRetryAt: string;
  lastAttemptAt?: string;
  lastError?: string;
  createdAt: string;
  sentAt?: string;
  updatedAt?: string;
}

export interface CreateOrderLineInput {
  productId: string;
  variantId: string;
  supplierId: string;
  quantity: number;
  customSellingPrice?: number;
}

export interface RtsResolutionInput {
  outcome: 'FAILED DELIVERY' | 'RETURNED' | 'REFUNDED';
  returnShippingFee: number;
  damagedCogsLoss: number;
  refundAmount: number;
  reasonCategory?: ReturnReasonCategory;
  claimAmount?: number;
  evidenceRef?: string;
  note?: string;
}

export interface WaybillCheckpoint {
  date: string;
  description: string;
  city: string;
}

export interface WaybillTrackingResult {
  ok: boolean;
  mode: 'LIVE' | 'SANDBOX';
  waybill: string;
  courier: string;
  courierName: string;
  status: 'IN_TRANSIT' | 'DELIVERED' | 'COD_HOLD' | 'FAILED';
  summary: string;
  deliveredAt?: string | null;
  codRiskAlert?: boolean;
  checkpoints: WaybillCheckpoint[];
  note?: string;
}

export type BankMutationSource =
  | 'BCA'
  | 'MANDIRI'
  | 'BRI'
  | 'SHOPEE_ESCROW'
  | 'TOKOPEDIA_ESCROW'
  | 'TIKTOK_ESCROW'
  | 'GENERIC_CSV';

export interface ParsedBankMutationLine {
  id: string;
  date: string;
  description: string;
  amount: number;
  grossAmount?: number;
  marketplaceFeeDeducted?: number;
  source: BankMutationSource;
  orderNumberHint?: string;
}

export interface MutationReconciliationMatch {
  mutationId: string;
  mutationDate: string;
  mutationDescription: string;
  mutationSource: BankMutationSource;
  receivedAmount: number;
  marketplaceFeeVariance: number;
  orderId: string;
  orderNumber: string;
  customerName: string;
  expectedAmount: number;
  confidence: 'EXACT_REF' | 'EXACT_AMOUNT' | 'NEAR_AMOUNT';
}

export type MarketplaceProviderId =
  | 'shopee'
  | 'tiktok_shop'
  | 'tokopedia_shop'
  | 'tokopedia_legacy'
  | 'lazada'
  | 'blibli';

export type MarketplaceAuthType = 'oauth_popup' | 'client_credentials' | 'api_key';

export interface MarketplaceConnectionSummary {
  providerId: MarketplaceProviderId;
  displayName: string;
  shortLabel: string;
  channelType: 'Shopee' | 'TikTok Shop' | 'Tokopedia' | 'Lazada' | 'Blibli';
  authType: MarketplaceAuthType;
  configured: boolean;
  mode: 'LIVE' | 'SANDBOX';
  connected: boolean;
  shopId?: string;
  shopName?: string;
  merchantCode?: string;
  fsId?: string;
  tokenExpiresAt?: string;
  connectedAt?: string;
  lastSyncAt?: string;
  callbackUrl: string;
  webhookUrl: string;
  apiProtocolSummary: string;
  envVars: string[];
  detail: string;
}

export interface MarketplaceSkuMapping {
  id: string;
  businessId: string;
  provider: MarketplaceProviderId;
  externalSku: string;
  externalProductId?: string;
  externalVariantId?: string;
  localProductId: string;
  localVariantId: string;
  localSku: string;
  priceMarkupPercent: number;
  fixedPriceOverride?: number;
  pickupPointCode?: string;
  updatedAt: string;
}

export interface MarketplaceInboundOrderItem {
  externalSku: string;
  externalProductId?: string;
  externalVariantId?: string;
  productName: string;
  variantName: string;
  quantity: number;
  unitPrice: number;
  isMatched?: boolean;
  matchedProductId?: string;
  matchedVariantId?: string;
  matchedSku?: string;
}

export interface MarketplaceInboundOrderPayload {
  provider: MarketplaceProviderId;
  channelType: 'Shopee' | 'TikTok Shop' | 'Tokopedia' | 'Lazada' | 'Blibli';
  externalOrderId: string;
  shopId: string;
  shopName: string;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  city: string;
  shippingProvider: string;
  shippingFeeCharged: number;
  discount: number;
  marketplaceFee: number;
  totalOrderValue: number;
  paymentMethod: 'COD' | 'MARKETPLACE_ESCROW';
  paymentStatus: 'PAID' | 'PENDING';
  externalStatus: string;
  items: MarketplaceInboundOrderItem[];
  notes?: string;
}

export interface MarketplaceOrderQueueItem extends MarketplaceInboundOrderPayload {
  id: string;
  businessId: string;
  receivedAt: string;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'IGNORED';
  promotedOrderId?: string;
  promotedOrderNumber?: string;
}

export interface MarketplaceSettlementRecord {
  id: string;
  businessId: string;
  provider: MarketplaceProviderId;
  channelType: 'Shopee' | 'TikTok Shop' | 'Tokopedia' | 'Lazada' | 'Blibli';
  externalOrderId: string;
  orderNumberHint?: string;
  settledAt: string;
  status: 'ESCROW_HELD' | 'SETTLED';
  grossAmount: number;
  adminFee: number;
  serviceFee: number;
  shippingSubsidy: number;
  voucherDiscount: number;
  netPayout: number;
  currency: 'IDR';
  note: string;
  reconciledToFinance: boolean;
  reconciledAt?: string;
}

export interface MarketplaceSyncLog {
  id: string;
  businessId: string;
  provider: MarketplaceProviderId;
  action:
    | 'CONNECT'
    | 'DISCONNECT'
    | 'PULL_ORDERS'
    | 'WEBHOOK'
    | 'PUSH_AWB'
    | 'SYNC_INVENTORY'
    | 'FETCH_SETTLEMENTS';
  mode: 'LIVE' | 'SANDBOX';
  ok: boolean;
  summary: string;
  timestamp: string;
}

export interface MarketingConnectionSummary {
  providerId: MarketingApiProviderId;
  displayName: string;
  shortLabel: string;
  platformCategory: 'SOCIAL_AND_ADS' | 'MARKETPLACE_ADS' | 'SEARCH_AND_VIDEO_ADS';
  supportsOrganicPublish: boolean;
  configured: boolean;
  mode: 'LIVE' | 'SANDBOX';
  connected: boolean;
  adAccountId?: string;
  adAccountName?: string;
  socialPageName?: string;
  tokenExpiresAt?: string;
  connectedAt?: string;
  lastSyncAt?: string;
  callbackUrl: string;
  scopes: string[];
  apiProtocolSummary: string;
  envVars: string[];
  supportedChannels: Array<'Instagram Ads' | 'TikTok Ads' | 'Shopee' | 'Tokopedia' | 'Google Ads'>;
  detail: string;
}

export interface SyncedAdCampaignMetric {
  externalCampaignId: string;
  providerId: MarketingApiProviderId;
  channelType: 'Instagram Ads' | 'TikTok Ads' | 'Shopee' | 'Tokopedia' | 'Google Ads';
  name: string;
  status: 'ACTIVE' | 'PAUSED' | 'ENDED';
  budget: number;
  spent: number;
  impressions: number;
  clicks: number;
  conversions: number;
  attributedRevenue: number;
  startDate: string;
  endDate: string;
  mode: 'LIVE' | 'SANDBOX';
  syncedAt: string;
}

export interface MarketingApiLog {
  id: string;
  businessId: string;
  provider: MarketingApiProviderId;
  action:
    | 'CONNECT'
    | 'DISCONNECT'
    | 'SYNC_METRICS'
    | 'CREATE_CAMPAIGN'
    | 'TOGGLE_STATUS'
    | 'UPDATE_BUDGET'
    | 'PUBLISH_CONTENT';
  mode: 'LIVE' | 'SANDBOX';
  ok: boolean;
  summary: string;
  timestamp: string;
}

export type ProductResearchStage =
  | 'IDEA'
  | 'MARGIN_CHECK'
  | 'SAMPLE_TEST'
  | 'WINNING'
  | 'DROPPED';

export type SupplierSourcingStage =
  | 'LEAD'
  | 'CONTACTED'
  | 'SAMPLE_ORDERED'
  | 'VERIFIED_FIRST_HAND'
  | 'REJECTED';

export type SupplierSourcingSource =
  | 'Sentra Industri Lokal'
  | 'Pabrik / Konveksi'
  | 'Distributor Utama'
  | 'Importir Langsung / 1688'
  | 'Marketplace Grosir'
  | 'Google Maps Scraper'
  | 'Referensi Komunitas';

export interface FirstHandChecklist {
  hasTieredWholesalePrice: boolean;
  locatedInProductionHub: boolean;
  providesOriginalWarehouseMedia: boolean;
  supportsAutoAwbAndCod: boolean;
  fastResponseUnder2h: boolean;
  verifiedSampleQuality: boolean;
}

export interface SupplierCandidate {
  id: string;
  businessId: string;
  name: string;
  businessName: string;
  contactPerson: string;
  whatsapp: string;
  city: string;
  originCityId?: string;
  address?: string;
  website?: string;
  email?: string;
  googleMapsUrl?: string;
  googleRating?: number;
  googleReviewCount?: number;
  externalPlaceId?: string;
  category: string;
  sourcingSource: SupplierSourcingSource;
  stage: SupplierSourcingStage;
  moqUnits: number;
  wholesalePriceNote: string;
  avgLeadTimeHours: number;
  checklist: FirstHandChecklist;
  notes: string;
  convertedSupplierId?: string;
  lastContactedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchSupplierQuote {
  id: string;
  supplierCandidateId?: string;
  supplierName: string;
  city: string;
  originCityId?: string;
  wholesalePrice: number;
  moqUnits: number;
  estimatedShippingToBuyer: number;
  leadTimeHours: number;
  isFirstHandVerified: boolean;
  notes?: string;
}

export interface ProductResearchAiAnalysis {
  analyzedAt: string;
  source: 'gemini' | 'fallback';
  marketDemandSummary: string;
  targetAudience: string;
  painPoints: string[];
  winningAngles: string[];
  riskWarnings: string[];
  suggestedSellingPrice: number;
  suggestedBundlingIdea: string;
  groundingSources?: Array<{ title: string; uri: string }>;
}

export type SampleTestVerdict = 'BELUM_DIUJI' | 'LOLOS_UJI' | 'REVISI' | 'DITOLAK';

export interface SampleTestLog {
  testedAt?: string;
  testerName?: string;
  packagingScore: number;
  photoMatchScore: number;
  shippingSpeedHours: number;
  defectFound: boolean;
  notes: string;
  verdict: SampleTestVerdict;
}

export interface ProductResearchItem {
  id: string;
  businessId: string;
  name: string;
  skuDraft: string;
  category: string;
  brand?: string;
  stage: ProductResearchStage;
  targetChannel: ChannelType;
  referenceUrl?: string;
  competitorMinPrice: number;
  competitorMaxPrice: number;
  targetSellingPrice: number;
  estimatedMonthlySales: number;
  competitionLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  repeatOrderPotential: 'LOW' | 'MEDIUM' | 'HIGH';
  weightGrams: number;
  marketplaceFeePercent: number;
  shippingSubsidy: number;
  estimatedAdCostPerUnit: number;
  estimatedCodRtsPercent: number;
  supplierQuotes: ResearchSupplierQuote[];
  selectedQuoteId?: string;
  variantsDraft?: ExtensionScrapeVariant[];
  specifications?: Array<{ label: string; value: string }>;
  competitorReviewNotes: string;
  notes: string;
  sampleTestLog?: SampleTestLog;
  aiAnalysis?: ProductResearchAiAnalysis;
  promotedProductId?: string;
  createdAt: string;
  updatedAt: string;
}

export type ExtensionMarketplaceChannel =
  | 'Shopee'
  | 'Tokopedia'
  | 'TikTok Shop'
  | 'Lazada'
  | 'Blibli';

export type ExtensionScrapePageType = 'search' | 'detail';

export type ExtensionScrapeStatus = 'NEW' | 'PROMOTED_RESEARCH' | 'DISMISSED';

export interface ExtensionScrapeVariant {
  name: string;
  sku?: string;
  attributes?: string;
  price?: number;
  originalPrice?: number;
  stock?: number;
  imageUrl?: string;
}

export interface ExtensionScrapeVariantGroup {
  name: string;
  options: string[];
}

export interface ExtensionScrapeSpecification {
  label: string;
  value: string;
}

export interface ExtensionScrapeItem {
  id: string;
  businessId: string;
  canonicalKey: string;
  channel: ExtensionMarketplaceChannel;
  pageType: ExtensionScrapePageType;
  title: string;
  productUrl: string;
  imageUrl?: string;
  images?: string[];
  category?: string;
  brand?: string;
  sku?: string;
  price: number;
  originalPrice?: number;
  priceMin?: number;
  priceMax?: number;
  discountPercent?: number;
  soldCount: number;
  soldText?: string;
  rating?: number;
  reviewCount?: number;
  stock?: number;
  weightGrams?: number;
  variants: ExtensionScrapeVariant[];
  variantGroups?: ExtensionScrapeVariantGroup[];
  specifications?: ExtensionScrapeSpecification[];
  description?: string;
  reviewHighlights?: string;
  shopName: string;
  shopHandle?: string;
  shopBadge?: string;
  shopCity: string;
  shopUrl?: string;
  shopRating?: number;
  shopFollowers?: string;
  scrapedAt: string;
  updatedAt: string;
  sourceTransport: 'API' | 'TAB_BRIDGE' | 'JSON_IMPORT';
  status: ExtensionScrapeStatus;
  promotedResearchId?: string;
  promotedSupplierCandidateId?: string;
}


