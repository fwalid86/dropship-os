import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  Bot,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  FileText,
  Forward,
  GitBranch,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Smile,
  Trash2,
  UserCheck,
  Wifi,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import {
  AiAgentDetectedIntent,
  CommunicationChannelId,
  CommunicationPartyType,
  ConversationAgentWorkflowStage,
  ConversationMessage,
  Order,
  WaIntentCategory,
  WhatsAppProviderId,
} from '../types/domain';
import { OrderInvoicePreviewModal } from '../components/orders/OrderDetailModal';
import { FormattedAiText } from '../components/common/FormattedAiText';
import { apiFetch } from '../utils/apiAuthFetch';
import {
  DEFAULT_AI_CHAT_AGENT_CONFIG,
  isConversationAiActive,
} from '../utils/aiChatAgent';
import {
  buildBuyerInvoiceMessage,
  buildBuyerOrderStatusMessage,
  buildBuyerStockStatusMessage,
  buildSupplierPoDispatchMessage,
  buildSupplierProcessStatusMessage,
  buildSupplierStockInquiryMessage,
  buildSupplierStockSyncMessage,
  DEFAULT_COMMUNICATION_CONFIG,
  EXTENSIBLE_CHANNEL_CATALOG,
  normalizeIndonesianPhone,
} from '../utils/communicationTemplates';
import { formatDateID, formatIDR, ORDER_STATUS_META } from '../utils/formatters';
import {
  formatCustomerSegmentLabel,
  formatPriorityLabel,
  formatWaIntentLabel,
} from '../utils/processFlow';
import { getRolePermissions } from '../utils/rbac';
import { buildSlaWatchAlerts } from '../utils/outboxEngine';
import { ForwardMessageModal } from '../components/communication/ForwardMessageModal';
import { Button, Modal, Surface } from '../components/ui/Primitives';

interface ProviderHealthItem {
  provider: string;
  configured: boolean;
  connected: boolean;
  mode: 'LIVE' | 'SANDBOX';
  detail: string;
  deviceLabel?: string;
  sessionStatus?: string;
  realtimeConnected?: boolean;
}

interface GatewayRuntimeStatus {
  adapters: Array<{
    channelId: CommunicationChannelId;
    providerId: string;
    displayName: string;
    description: string;
    readiness: string;
    configured: boolean;
  }>;
  health: {
    fonnte?: ProviderHealthItem;
    openwa?: ProviderHealthItem;
    whatsapp_cloud_api?: ProviderHealthItem;
  };
  webhookEndpoints: {
    fonnte: string;
    openwa?: string;
    whatsappCloud: string;
  };
  realtimeStreamEndpoint?: string;
  openwaSession?: {
    sessionId: string;
    configured: boolean;
    realtimeConnected: boolean;
    status: string;
    qrDataUrl?: string;
  };
  recentInboundCount: number;
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '🙏', '✅'] as const;

function getProviderLabel(provider?: string): string {
  if (provider === 'openwa') return 'OpenWA Gateway (Self-Hosted)';
  if (provider === 'fonnte') return 'Fonnte WA Gateway';
  return 'WhatsApp Business Cloud API';
}

function getProviderShortLabel(provider?: string): string {
  if (provider === 'openwa') return 'OpenWA';
  if (provider === 'fonnte') return 'Fonnte';
  return 'WA Cloud';
}

export function InboxPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const businesses = useAppStore((s) => s.businesses);
  const conversations = useAppStore((s) => s.conversations);
  const customers = useAppStore((s) => s.customers);
  const suppliers = useAppStore((s) => s.suppliers);
  const orders = useAppStore((s) => s.orders);
  const products = useAppStore((s) => s.products);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const teamMembers = useAppStore((s) => s.teamMembers);
  const communicationConfig =
    useAppStore((s) => s.communicationConfig) || DEFAULT_COMMUNICATION_CONFIG;
  const communicationLogs = useAppStore((s) => s.communicationLogs) || [];
  const selectedConversationId = useAppStore((s) => s.selectedConversationId);
  const setSelectedConversationId = useAppStore((s) => s.setSelectedConversationId);
  const replyConversation = useAppStore((s) => s.replyConversation);
  const sendCommunicationMessage = useAppStore((s) => s.sendCommunicationMessage);
  const forwardConversationMessage = useAppStore((s) => s.forwardConversationMessage);
  const simulateOrIngestInboundMessage = useAppStore((s) => s.simulateOrIngestInboundMessage);
  const syncInboundWebhooks = useAppStore((s) => s.syncInboundWebhooks);
  const startOrOpenPartyConversation = useAppStore((s) => s.startOrOpenPartyConversation);
  const updateCommunicationConfig = useAppStore((s) => s.updateCommunicationConfig);
  const updateConversationMeta = useAppStore((s) => s.updateConversationMeta);
  const markConversationRead = useAppStore((s) => s.markConversationRead);
  const editConversationMessage = useAppStore((s) => s.editConversationMessage);
  const deleteConversationMessage = useAppStore((s) => s.deleteConversationMessage);
  const reactConversationMessage = useAppStore((s) => s.reactConversationMessage);
  const sendConversationTyping = useAppStore((s) => s.sendConversationTyping);
  const openWaSessionState = useAppStore((s) => s.openWaSessionState);
  const aiAgentConfig = useAppStore((s) => s.aiAgentConfig) || DEFAULT_AI_CHAT_AGENT_CONFIG;
  const aiAgentLogs = useAppStore((s) => s.aiAgentLogs) || [];
  const serverAiAvailable = useAppStore((s) => s.serverAiAvailable);
  const toggleAiAgentGlobal = useAppStore((s) => s.toggleAiAgentGlobal);
  const toggleConversationAi = useAppStore((s) => s.toggleConversationAi);
  const updateAiAgentConfig = useAppStore((s) => s.updateAiAgentConfig);
  const confirmCustomerPaymentClaim = useAppStore((s) => s.confirmCustomerPaymentClaim);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setSelectedProgressOrderId = useAppStore((s) => s.setSelectedProgressOrderId);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const pushToast = useAppStore((s) => s.pushToast);
  const activeRole = useAppStore((s) => s.activeRole);
  const outboxQueue = useAppStore((s) => s.outboxQueue) || [];
  const processOutboxQueue = useAppStore((s) => s.processOutboxQueue);
  const retryOutboxItem = useAppStore((s) => s.retryOutboxItem);
  const runSlaWatcherSweep = useAppStore((s) => s.runSlaWatcherSweep);

  const perms = getRolePermissions(activeRole);
  const activeBiz = businesses.find((b) => b.id === activeBusinessId) || businesses[0];
  const businessName = activeBiz?.name || 'Nusantara Living Co.';

  const bizConvs = useMemo(
    () =>
      conversations
        .filter((c) => c.businessId === activeBusinessId)
        .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()),
    [conversations, activeBusinessId]
  );
  const bizCustomers = useMemo(
    () => customers.filter((c) => c.businessId === activeBusinessId),
    [customers, activeBusinessId]
  );
  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );
  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );
  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );
  const bizPos = useMemo(
    () => purchaseOrders.filter((p) => p.businessId === activeBusinessId),
    [purchaseOrders, activeBusinessId]
  );
  const bizLogs = useMemo(
    () => communicationLogs.filter((l) => l.businessId === activeBusinessId),
    [communicationLogs, activeBusinessId]
  );
  const bizAiLogs = useMemo(
    () => aiAgentLogs.filter((l) => l.businessId === activeBusinessId),
    [aiAgentLogs, activeBusinessId]
  );
  const bizOutbox = useMemo(
    () => outboxQueue.filter((item) => item.businessId === activeBusinessId),
    [outboxQueue, activeBusinessId]
  );
  const slaPreviewAlerts = useMemo(
    () => buildSlaWatchAlerts({ orders: bizOrders, purchaseOrders: bizPos }),
    [bizOrders, bizPos]
  );

  const [tab, setTab] = useState<'inbox' | 'ai-logs' | 'logs' | 'outbox' | 'gateway'>('inbox');
  const [partyFilter, setPartyFilter] = useState<'ALL' | CommunicationPartyType>('ALL');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [replyText, setReplyText] = useState('');
  const [selectedIntent, setSelectedIntent] = useState<WaIntentCategory>('KIRIM_STATUS_PESANAN');
  const [contextOrderId, setContextOrderId] = useState<string>('');
  const [sending, setSending] = useState(false);
  const [simScenario, setSimScenario] = useState<string>('AUTO');
  const [customInboundText, setCustomInboundText] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [invoicePreviewOrder, setInvoicePreviewOrder] = useState<Order | null>(null);

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatPartyType, setNewChatPartyType] = useState<CommunicationPartyType>('SUPPLIER');
  const [newChatPartyId, setNewChatPartyId] = useState<string>('');
  const [newChatOrderId, setNewChatOrderId] = useState<string>('');
  const [forwardSourceMessage, setForwardSourceMessage] = useState<ConversationMessage | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingMessageText, setEditingMessageText] = useState('');
  const [reactingMessageId, setReactingMessageId] = useState<string | null>(null);
  const lastTypingPingRef = useRef<number>(0);

  const [runtimeStatus, setRuntimeStatus] = useState<GatewayRuntimeStatus | null>(null);
  const [checkingConn, setCheckingConn] = useState(false);
  const [connTestResult, setConnTestResult] = useState<{
    provider: string;
    mode: string;
    message: string;
  } | null>(null);

  const filteredConvs = useMemo(
    () =>
      bizConvs.filter((c) => {
        const pType = c.partyType || 'CUSTOMER';
        if (partyFilter !== 'ALL' && pType !== partyFilter) return false;
        if (channelFilter !== 'ALL' && c.channel !== channelFilter) return false;
        return true;
      }),
    [bizConvs, partyFilter, channelFilter]
  );

  const activeConv =
    filteredConvs.find((c) => c.id === selectedConversationId) || filteredConvs[0] || null;
  const activePartyType: CommunicationPartyType = activeConv?.partyType || 'CUSTOMER';

  const activeCustomer =
    activePartyType === 'CUSTOMER'
      ? bizCustomers.find((c) => c.id === activeConv?.customerId) || null
      : null;
  const activeSupplier =
    activePartyType === 'SUPPLIER'
      ? bizSuppliers.find((s) => s.id === activeConv?.supplierId) || null
      : null;

  const activeOrder = useMemo(() => {
    const id = contextOrderId || activeConv?.relatedOrderId;
    return id ? bizOrders.find((o) => o.id === id) : undefined;
  }, [contextOrderId, activeConv?.relatedOrderId, bizOrders]);

  const templateReferenceOrder = activeOrder || bizOrders[0];

  useEffect(() => {
    setContextOrderId(activeConv?.relatedOrderId || '');
    setSelectedIntent(activePartyType === 'SUPPLIER' ? 'TANYA_STOK' : 'KIRIM_STATUS_PESANAN');
    setEditingMessageId(null);
    setReactingMessageId(null);
  }, [activeConv?.id, activeConv?.relatedOrderId, activePartyType]);

  // Auto-send OpenWA read receipt when opening a conversation with unread inbound messages
  useEffect(() => {
    if (!activeConv?.id) return;
    if ((activeConv.unreadCount || 0) > 0) {
      void markConversationRead(activeConv.id);
    }
  }, [activeConv?.id, activeConv?.unreadCount, markConversationRead]);

  const loadGatewayStatus = async () => {
    try {
      const resp = await apiFetch('/api/communication/status');
      if (resp.ok) {
        const json = (await resp.json()) as GatewayRuntimeStatus;
        setRuntimeStatus(json);
      }
    } catch {
      // ignore in offline unit context
    }
  };

  useEffect(() => {
    void loadGatewayStatus();
  }, []);

  const handleTestConnection = async (providerId: WhatsAppProviderId) => {
    setCheckingConn(true);
    try {
      const resp = await apiFetch('/api/communication/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: providerId }),
      });
      const json = (await resp.json()) as {
        provider: string;
        mode: string;
        detail?: string;
        message?: string;
        deviceLabel?: string;
      };
      const resolvedMessage =
        json.detail || json.message || 'Status gateway berhasil diverifikasi.';
      setConnTestResult({
        provider: json.provider || providerId,
        mode: json.mode || 'SANDBOX',
        message: json.deviceLabel ? `${resolvedMessage} (${json.deviceLabel})` : resolvedMessage,
      });
      await loadGatewayStatus();
      pushToast({
        title: `Uji Koneksi ${getProviderShortLabel(providerId)} (${json.mode || 'SANDBOX'})`,
        description: resolvedMessage,
        variant: 'info',
      });
    } finally {
      setCheckingConn(false);
    }
  };

  const handleSimulateOpenWaWebhookEvent = async (
    eventType: 'read_last_agent' | 'typing_peer' | 'edit_last_peer' | 'revoke_last_peer' | 'react_last_agent'
  ) => {
    if (!activeConv) return;
    const peerPhone = normalizeIndonesianPhone(
      activeConv.phone ||
        activeSupplier?.whatsapp ||
        activeCustomer?.whatsapp ||
        activeCustomer?.phone ||
        ''
    );
    if (!peerPhone) return;
    const chatId = `${peerPhone}@c.us`;
    const lastAgentMsg = [...activeConv.messages]
      .reverse()
      .find((m) => m.sender === 'AGENT' && !m.isDeleted);
    const lastPeerMsg = [...activeConv.messages]
      .reverse()
      .find((m) => m.sender !== 'AGENT' && !m.isDeleted);

    let payload: Record<string, unknown> | null = null;
    if (eventType === 'read_last_agent') {
      if (!lastAgentMsg) {
        pushToast({ title: 'Belum ada pesan agen untuk ditandai dibaca', variant: 'warning' });
        return;
      }
      payload = {
        event: 'message.ack',
        sessionId: runtimeStatus?.openwaSession?.sessionId || 'default',
        data: {
          messageId: lastAgentMsg.gatewayMessageId || lastAgentMsg.id,
          chatId,
          ack: 3,
          status: 'READ',
        },
      };
    } else if (eventType === 'typing_peer') {
      const nextState = activeConv.presenceStatus === 'TYPING' ? 'paused' : 'composing';
      payload = {
        event: 'presence.update',
        sessionId: runtimeStatus?.openwaSession?.sessionId || 'default',
        data: { chatId, state: nextState },
      };
    } else if (eventType === 'edit_last_peer') {
      if (!lastPeerMsg) {
        pushToast({ title: 'Belum ada pesan masuk untuk uji edit', variant: 'warning' });
        return;
      }
      payload = {
        event: 'message.edited',
        sessionId: runtimeStatus?.openwaSession?.sessionId || 'default',
        data: {
          messageId: lastPeerMsg.gatewayMessageId || lastPeerMsg.id,
          chatId,
          newBody: `${lastPeerMsg.text} (revisi dikonfirmasi)`,
        },
      };
    } else if (eventType === 'revoke_last_peer') {
      if (!lastPeerMsg) {
        pushToast({ title: 'Belum ada pesan masuk untuk uji hapus', variant: 'warning' });
        return;
      }
      payload = {
        event: 'message.revoked',
        sessionId: runtimeStatus?.openwaSession?.sessionId || 'default',
        data: {
          messageId: lastPeerMsg.gatewayMessageId || lastPeerMsg.id,
          chatId,
          fromMe: false,
          forEveryone: true,
        },
      };
    } else if (eventType === 'react_last_agent') {
      if (!lastAgentMsg) {
        pushToast({ title: 'Belum ada pesan agen untuk diberi reaksi', variant: 'warning' });
        return;
      }
      payload = {
        event: 'message.reaction',
        sessionId: runtimeStatus?.openwaSession?.sessionId || 'default',
        data: {
          messageId: lastAgentMsg.gatewayMessageId || lastAgentMsg.id,
          chatId,
          reaction: '👍',
          fromMe: false,
          senderName: activeConv.customerName,
        },
      };
    }

    if (!payload) return;
    try {
      const resp = await apiFetch('/api/webhooks/openwa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        pushToast({
          title: 'Webhook OpenWA Ditolak',
          description: 'Pastikan OPENWA_WEBHOOK_SECRET tidak menolak payload uji lokal tanpa signature.',
          variant: 'warning',
        });
      }
    } catch {
      pushToast({ title: 'Gagal mengirim event uji OpenWA', variant: 'error' });
    }
  };

  const applyTemplateToComposer = (intent: WaIntentCategory) => {
    setSelectedIntent(intent);
    if (!activeConv) return;

    if (activePartyType === 'SUPPLIER') {
      const sup = activeSupplier || bizSuppliers[0];
      if (!sup) return;
      const linkedPo =
        bizPos.find((po) => po.id === activeConv.relatedPoId) ||
        bizPos.find((po) => po.supplierId === sup.id);
      if (intent === 'TANYA_STOK') {
        const prod = bizProducts.find((p) => p.supplierLinks.some((l) => l.supplierId === sup.id));
        setReplyText(
          buildSupplierStockInquiryMessage({
            businessName,
            supplier: sup,
            order: templateReferenceOrder,
            product: prod,
          })
        );
        return;
      }
      if (intent === 'TANYA_STATUS_PROSES' || intent === 'MINTA_RESI') {
        const base = buildSupplierProcessStatusMessage({
          businessName,
          supplier: sup,
          order: templateReferenceOrder,
          po: linkedPo,
        });
        setReplyText(
          intent === 'MINTA_RESI'
            ? `${base}\n\nMohon balas dengan nomor resi kurir ${templateReferenceOrder?.shippingProvider || ''} apabila paket sudah di-pickup.`
            : base
        );
        return;
      }
      if (intent === 'KIRIM_PO' && linkedPo) {
        setReplyText(
          buildSupplierPoDispatchMessage({
            businessName,
            supplier: sup,
            po: linkedPo,
            orders: bizOrders,
          })
        );
        return;
      }
      if (intent === 'KIRIM_STATUS_STOK') {
        const prod = bizProducts.find((p) => p.supplierLinks.some((l) => l.supplierId === sup.id));
        setReplyText(
          buildSupplierStockSyncMessage({
            businessName,
            supplier: sup,
            product: prod,
          })
        );
        return;
      }
    } else {
      if (intent === 'KIRIM_INVOICE' && templateReferenceOrder) {
        setReplyText(
          buildBuyerInvoiceMessage({
            businessName,
            order: templateReferenceOrder,
            customer: activeCustomer || undefined,
          })
        );
        return;
      }
      if (intent === 'KIRIM_STATUS_PESANAN' && templateReferenceOrder) {
        setReplyText(buildBuyerOrderStatusMessage({ businessName, order: templateReferenceOrder }));
        return;
      }
      if (intent === 'KIRIM_STATUS_STOK') {
        const prod =
          bizProducts.find((p) => p.id === templateReferenceOrder?.items[0]?.productId) || bizProducts[0];
        setReplyText(
          buildBuyerStockStatusMessage({
            businessName,
            customerName: activeConv.customerName,
            product: prod,
            order: templateReferenceOrder,
          })
        );
        return;
      }
      if (intent === 'KONFIRMASI_COD' && templateReferenceOrder) {
        setReplyText(
          `Halo Kak ${activeConv.customerName}, kami dari ${businessName} mengonfirmasi pesanan COD ${templateReferenceOrder.orderNumber} senilai ${formatIDR(
            templateReferenceOrder.totalOrderValue
          )}. Mohon balas "SIAP TERIMA" beserta patokan rumah ya kak.`
        );
        return;
      }
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !replyText.trim()) return;
    const conv = activeConv;
    const partyType = activePartyType;
    const text = replyText.trim();
    const phone =
      conv.phone ||
      activeSupplier?.whatsapp ||
      activeCustomer?.whatsapp ||
      activeCustomer?.phone ||
      '';
    const orderId = activeOrder?.id;
    const intent = selectedIntent;
    const provider = communicationConfig.activeWhatsappProvider;

    requestConfirm({
      title: `Kirim Pesan ke ${conv.customerName}?`,
      message:
        conv.channel !== 'WhatsApp'
          ? `Balasan akan dikirim via ${conv.channel} dan disimpan ke riwayat percakapan.`
          : `Pesan WhatsApp akan dikirim ke ${conv.customerName} melalui ${getProviderLabel(provider)}.`,
      confirmLabel: 'Ya, Kirim Pesan',
      onConfirm: async () => {
        if (conv.channel !== 'WhatsApp') {
          replyConversation(conv.id, text);
          setReplyText('');
          return;
        }
        setSending(true);
        try {
          await sendCommunicationMessage({
            partyType,
            partyId:
              partyType === 'SUPPLIER'
                ? conv.supplierId || conv.id
                : conv.customerId || conv.id,
            partyName: conv.customerName,
            phone,
            intent,
            text,
            channel: 'whatsapp',
            provider,
            conversationId: conv.id,
            orderId,
            poId: conv.relatedPoId,
          });
          setReplyText('');
        } finally {
          setSending(false);
        }
      },
    });
  };

  const handleSimulateInboundReply = () => {
    if (!activeConv) return;
    const conv = activeConv;
    const partyType = activePartyType;
    const isSup = partyType === 'SUPPLIER';
    const orderCode = activeOrder?.orderNumber || 'pesanan ini';
    let sampleReply = isSup
      ? `READY STOK AMAN 20 unit untuk ${conv.agentSession?.productName || orderCode}, siap packing hari ini sebelum jam 15.00 WIB.`
      : `SIAP TERIMA kak, uang tunai sudah disiapkan di rumah (${orderCode}).`;

    if (customInboundText.trim()) {
      sampleReply = customInboundText.trim();
    } else if (simScenario === 'CUST_BUY_INQUIRY') {
      sampleReply = `Kak saya mau beli Tumbler Vakum Stainless 750ml 2 pcs, stoknya ada gak?`;
    } else if (simScenario === 'CUST_CONFIRM_BUY') {
      sampleReply = `Iya kak saya mau beli Lampu Meja Minimalis Rechargeable 1 pcs`;
    } else if (simScenario === 'CUST_COMPLETE_DATA') {
      sampleReply = `Atas nama ${conv.customerName}, Jl. Sudirman No. 25 Jakarta Selatan, kurir JNE Reguler, bayar Transfer Bank BCA`;
    } else if (simScenario === 'CUST_PAYMENT_CLAIM') {
      sampleReply = `Kak saya sudah transfer pembayaran untuk ${orderCode} ke rekening BCA barusan, mohon dicek & diproses ya.`;
    } else if (simScenario === 'CUST_COD_READY') {
      sampleReply = `SIAP TERIMA kak, nanti kurir kabari saja kalau sudah dekat (${orderCode}).`;
    } else if (simScenario === 'CUST_STATUS_INQUIRY') {
      sampleReply = `Halo kak, pesanan ${orderCode} saya sudah dikirim belum ya? Boleh minta nomor resinya?`;
    } else if (simScenario === 'SUP_STOCK_READY') {
      sampleReply = `Stok READY aman 25 unit untuk ${conv.agentSession?.productName || orderCode}, siap diproses dan dikirim hari ini.`;
    } else if (simScenario === 'SUP_STOCK_EMPTY') {
      sampleReply = `Maaf kak, untuk ${conv.agentSession?.productName || orderCode} stok sedang KOSONG / habis semua di gudang hari ini.`;
    } else if (simScenario === 'SUP_STOCK_PARTIAL') {
      sampleReply = `Stok kurang kak, untuk ${conv.agentSession?.productName || orderCode} saat ini cuma sisa 1 unit saja.`;
    } else if (simScenario === 'SUP_TRACKING') {
      sampleReply = `Sudah di-pickup kurir JNE untuk ${orderCode}, nomor resi JNE8829100234 ya kak.`;
    }

    const isPreOrderFlow =
      (isSup &&
        conv.agentSession?.stage === 'WAITING_SUPPLIER_STOCK' &&
        Boolean(conv.agentSession?.linkedCustomerConversationId)) ||
      (!isSup &&
        (simScenario === 'CUST_BUY_INQUIRY' ||
          simScenario === 'CUST_CONFIRM_BUY' ||
          simScenario === 'CUST_COMPLETE_DATA' ||
          Boolean(customInboundText.trim() && !conv.relatedOrderId)));

    const payload = {
      partyType,
      partyId: isSup ? conv.supplierId : conv.customerId,
      conversationId: conv.id,
      senderName: conv.customerName,
      phone:
        conv.phone ||
        activeSupplier?.whatsapp ||
        activeCustomer?.whatsapp ||
        activeCustomer?.phone ||
        '628120000000',
      text: sampleReply,
      orderId: isPreOrderFlow ? undefined : activeOrder?.id,
      intent: selectedIntent,
      provider: communicationConfig.activeWhatsappProvider,
    };
    const shouldClearCustom = Boolean(customInboundText.trim());

    requestConfirm({
      title: `Simulasikan Balasan ${isSup ? 'Supplier' : 'Pembeli'}?`,
      message: `Pesan simulasi "${sampleReply.slice(0, 90)}${sampleReply.length > 90 ? '...' : ''}" akan diproses dan memicu pembaruan status Agen AI / pesanan terkait.`,
      confirmLabel: 'Ya, Proses Simulasi',
      onConfirm: async () => {
        setSimulating(true);
        try {
          await simulateOrIngestInboundMessage(payload);
          if (shouldClearCustom) {
            setCustomInboundText('');
          }
        } finally {
          setSimulating(false);
        }
      },
    });
  };

  const handleStartNewChat = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId =
      newChatPartyId ||
      (newChatPartyType === 'SUPPLIER' ? bizSuppliers[0]?.id : bizCustomers[0]?.id);
    if (!targetId) return;
    const partyType = newChatPartyType;
    const orderId = newChatOrderId || undefined;
    requestConfirm({
      title: 'Buka Ruang Percakapan Baru?',
      message: `Percakapan WhatsApp baru dengan ${partyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli'} terpilih akan dibuat atau dibuka ke daftar kotak masuk.`,
      confirmLabel: 'Ya, Buka Chat',
      onConfirm: () => {
        startOrOpenPartyConversation({
          partyType,
          partyId: targetId,
          orderId,
        });
        setNewChatOpen(false);
      },
    });
  };

  const activeProviderLabel = getProviderLabel(communicationConfig.activeWhatsappProvider);

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Pusat Komunikasi Terpusat (WhatsApp Hub)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Komunikasi 2 arah dengan Pembeli & Supplier via{' '}
            <strong className="text-slate-800 dark:text-slate-200">{activeProviderLabel}</strong>{' '}
            · Siap ekspansi ke WA Business Cloud API & channel lain.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Navigasi Pusat Komunikasi"
            className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
          >
            {(
              [
                ['inbox', `Kotak Masuk (${bizConvs.length})`, MessageSquare],
                ['ai-logs', `Log Agen AI (${bizAiLogs.length})`, Bot],
                ['logs', `Log Kirim (${bizLogs.length})`, Activity],
                [
                  'outbox',
                  `Outbox & SLA (${bizOutbox.filter((o) => o.status !== 'SENT').length + slaPreviewAlerts.length})`,
                  Clock,
                ],
                ['gateway', 'Gateway & Channel', Settings2],
              ] as const
            ).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                data-testid={`inbox-tab-${k}`}
                onClick={() => setTab(k)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                  tab === k
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <Button
            size="sm"
            onClick={() => {
              setNewChatPartyType('SUPPLIER');
              setNewChatPartyId(bizSuppliers[0]?.id || '');
              setNewChatOrderId(bizOrders[0]?.id || '');
              setNewChatOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Chat Baru (Supplier / Pembeli)</span>
          </Button>
        </div>
      </div>

      {/* TAB 1: CENTRALIZED CONVERSATIONS */}
      {tab === 'inbox' && (
        <div className="space-y-3">
          {/* AI Chat Agent Infrastructure Control Bar */}
          <Surface className="p-3.5 space-y-2.5" data-testid="ai-agent-control-bar">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
                    <span>Agen AI Chat Pembeli &amp; Supplier</span>
                    <span
                      className={`font-mono text-[11px] ${
                        aiAgentConfig.enabled
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400'
                      }`}
                    >
                      · {aiAgentConfig.enabled ? 'AKTIF' : 'NONAKTIF'} (
                      {serverAiAvailable ? 'Gemini + Rule' : 'Rule Engine'})
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Klaim bayar pembeli ditandai Menunggu Konfirmasi Admin; balasan stok supplier otomatis memperbarui alur PO.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant={aiAgentConfig.enabled ? 'primary' : 'secondary'}
                  data-testid="toggle-ai-global-inbox"
                  onClick={() => {
                    const nextEnabled = !aiAgentConfig.enabled;
                    requestConfirm({
                      title: nextEnabled ? 'Aktifkan Agen AI Chat Global?' : 'Nonaktifkan Agen AI Chat Global?',
                      message: nextEnabled
                        ? 'Agen AI akan memproses pesan masuk pembeli & supplier sesuai aturan aktif.'
                        : 'Balasan otomatis & deteksi intent Agen AI di seluruh percakapan akan dihentikan.',
                      confirmLabel: nextEnabled ? 'Ya, Aktifkan AI' : 'Ya, Nonaktifkan AI',
                      danger: !nextEnabled,
                      onConfirm: () => toggleAiAgentGlobal(nextEnabled),
                    });
                  }}
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>{aiAgentConfig.enabled ? 'Agen AI: ON' : 'Agen AI: OFF'}</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setActivePage('integrations')}
                >
                  <span>Panduan Integrasi</span>
                </Button>
              </div>
            </div>

            {aiAgentConfig.enabled && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiAgentConfig.autoReplyCustomer}
                    onChange={(e) => {
                      const next = e.target.checked;
                      requestConfirm({
                        title: 'Ubah Aturan Balas Otomatis Pembeli?',
                        message: `Balas otomatis chat pembeli akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                        confirmLabel: 'Ya, Simpan Aturan',
                        onConfirm: () => updateAiAgentConfig({ autoReplyCustomer: next }),
                      });
                    }}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>Balas otomatis pembeli</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiAgentConfig.autoProcessPaymentClaim}
                    onChange={(e) => {
                      const next = e.target.checked;
                      requestConfirm({
                        title: 'Ubah Aturan Deteksi Klaim Bayar?',
                        message: `Deteksi klaim transfer pembeli akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                        confirmLabel: 'Ya, Simpan Aturan',
                        onConfirm: () => updateAiAgentConfig({ autoProcessPaymentClaim: next }),
                      });
                    }}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>Deteksi klaim bayar (Cek Admin)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiAgentConfig.autoParseSupplierStock}
                    onChange={(e) => {
                      const next = e.target.checked;
                      requestConfirm({
                        title: 'Ubah Aturan Deteksi Stok Supplier?',
                        message: `Deteksi otomatis balasan stok supplier akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                        confirmLabel: 'Ya, Simpan Aturan',
                        onConfirm: () => updateAiAgentConfig({ autoParseSupplierStock: next }),
                      });
                    }}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>Deteksi stok supplier</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiAgentConfig.autoExtractTrackingNumber}
                    onChange={(e) => {
                      const next = e.target.checked;
                      requestConfirm({
                        title: 'Ubah Aturan Ekstrak Resi?',
                        message: `Ekstraksi otomatis nomor resi dari WA supplier akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                        confirmLabel: 'Ya, Simpan Aturan',
                        onConfirm: () => updateAiAgentConfig({ autoExtractTrackingNumber: next }),
                      });
                    }}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>Ekstrak resi supplier</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiAgentConfig.autoCheckSupplierStockOnInquiry !== false}
                    onChange={(e) => {
                      const next = e.target.checked;
                      requestConfirm({
                        title: 'Ubah Aturan Cek Stok Otomatis?',
                        message: `Cek stok supplier otomatis via WA saat pembeli bertanya produk akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                        confirmLabel: 'Ya, Simpan Aturan',
                        onConfirm: () =>
                          updateAiAgentConfig({ autoCheckSupplierStockOnInquiry: next }),
                      });
                    }}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>Cek stok supplier otomatis via WA saat tanya produk</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiAgentConfig.autoCreateOrderOnConfirm !== false}
                    onChange={(e) => {
                      const next = e.target.checked;
                      requestConfirm({
                        title: 'Ubah Aturan Buat Pesanan Otomatis?',
                        message: `Pembuatan pesanan & invoice otomatis saat pembeli konfirmasi akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                        confirmLabel: 'Ya, Simpan Aturan',
                        onConfirm: () => updateAiAgentConfig({ autoCreateOrderOnConfirm: next }),
                      });
                    }}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>Buat pesanan &amp; invoice otomatis saat konfirmasi</span>
                </label>
              </div>
            )}
          </Surface>

          {/* Filter Bar */}
          <Surface className="p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['ALL', 'Semua Pihak'],
                  ['CUSTOMER', 'Pembeli'],
                  ['SUPPLIER', 'Supplier'],
                ] as const
              ).map(([pKey, pLabel]) => (
                <button
                  key={pKey}
                  type="button"
                  onClick={() => setPartyFilter(pKey)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                    partyFilter === pKey
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {pLabel}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="inbox-sse-status"
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
              >
                <Wifi className="w-3.5 h-3.5" />
                <span>Live Webhook Stream (SSE)</span>
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  requestConfirm({
                    title: 'Tarik & Sinkronkan Webhook Masuk?',
                    message: 'Pesan webhook masuk terbaru dari gateway akan ditarik ke kotak masuk dan diproses Agen AI jika aktif.',
                    confirmLabel: 'Ya, Tarik Webhook',
                    onConfirm: async () => {
                      const synced = await syncInboundWebhooks();
                      pushToast({
                        title: synced > 0 ? `${synced} Pesan Masuk Disinkronkan` : 'Belum Ada Webhook Baru',
                        variant: 'info',
                      });
                    },
                  })
                }
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Tarik Webhook Masuk</span>
              </Button>
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                aria-label="Filter kanal komunikasi"
                className="px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="ALL">Semua Kanal</option>
                <option value="WhatsApp">WhatsApp</option>
                <option value="Instagram">Instagram</option>
                <option value="Facebook Messenger">Facebook Messenger</option>
                <option value="Email">Email</option>
                <option value="Telegram">Telegram</option>
                <option value="Website Chat">Website Chat</option>
              </select>
            </div>
          </Surface>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[580px]">
            {/* Left Conversation List */}
            <Surface className="lg:col-span-3 min-w-0 overflow-hidden flex flex-col">
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
                Daftar Percakapan ({filteredConvs.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto flex-1 max-h-[580px]">
                {filteredConvs.map((conv) => {
                  const isSup = conv.partyType === 'SUPPLIER';
                  const lastMsg = conv.messages[conv.messages.length - 1];
                  const lastPreview = lastMsg
                    ? lastMsg.isDeleted
                      ? 'Pesan ini telah dihapus'
                      : lastMsg.text
                    : 'Belum ada pesan';
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setSelectedConversationId(conv.id)}
                      className={`w-full text-left p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${
                        activeConv?.id === conv.id ? 'bg-blue-600/10' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold truncate text-slate-900 dark:text-white">
                          {conv.customerName}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {(conv.unreadCount || 0) > 0 && (
                            <span
                              data-testid={`unread-badge-${conv.id}`}
                              className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white font-mono text-[10px] font-bold leading-none"
                            >
                              {conv.unreadCount}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-400">
                            {formatPriorityLabel(conv.priority).replace('Prioritas ', '')}
                          </span>
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                        <span
                          className={`font-semibold ${
                            isSup
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {isSup ? 'Supplier' : 'Pembeli'}
                        </span>
                        <span>·</span>
                        <span className="truncate">
                          {conv.channel} · {conv.label}
                        </span>
                      </div>
                      <div className="text-xs truncate mt-1">
                        {conv.presenceStatus === 'TYPING' ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium italic">
                            Sedang mengetik...
                          </span>
                        ) : conv.presenceStatus === 'RECORDING' ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium italic">
                            Merekam pesan suara...
                          </span>
                        ) : (
                          <span
                            className={
                              lastMsg?.isDeleted
                                ? 'italic text-slate-400'
                                : 'text-slate-600 dark:text-slate-300'
                            }
                          >
                            {lastPreview}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </Surface>

            {/* Center Chat Area */}
            <Surface className="lg:col-span-6 flex flex-col min-w-0 overflow-hidden">
              {activeConv ? (
                <>
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                          <span>{activeConv.customerName}</span>
                          <span className="text-[11px] font-mono font-normal text-slate-500">
                            ({activePartyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli'})
                          </span>
                          {activeConv.presenceStatus === 'TYPING' && (
                            <span
                              data-testid="conv-presence-typing"
                              className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 italic"
                            >
                              · Sedang mengetik...
                            </span>
                          )}
                          {activeConv.presenceStatus === 'RECORDING' && (
                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 italic">
                              · Merekam audio...
                            </span>
                          )}
                          {activeConv.presenceStatus === 'ONLINE' && (
                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              · Online
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {activeConv.channel} ({activeProviderLabel}) ·{' '}
                          <span className="font-mono">
                            {normalizeIndonesianPhone(
                              activeConv.phone ||
                                activeSupplier?.whatsapp ||
                                activeCustomer?.whatsapp ||
                                activeCustomer?.phone ||
                                ''
                            ) || '-'}
                          </span>{' '}
                          · {activeConv.label}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          data-testid="btn-mark-conv-read"
                          onClick={() => {
                            void markConversationRead(activeConv.id);
                            pushToast({
                              title: 'Read Receipt Dikirim',
                              description: `Pesan masuk dari ${activeConv.customerName} ditandai sudah dibaca.`,
                              variant: 'info',
                            });
                          }}
                        >
                          <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                          <span>Tandai Dibaca</span>
                        </Button>
                        <Button
                          size="sm"
                          variant={isConversationAiActive(aiAgentConfig, activeConv.id) ? 'secondary' : 'ghost'}
                          data-testid="toggle-ai-conv"
                          disabled={!aiAgentConfig.enabled}
                          onClick={() => {
                            const convId = activeConv.id;
                            const currentlyActive = isConversationAiActive(aiAgentConfig, convId);
                            requestConfirm({
                              title: currentlyActive
                                ? `Matikan AI untuk Chat ${activeConv.customerName}?`
                                : `Aktifkan AI untuk Chat ${activeConv.customerName}?`,
                              message: currentlyActive
                                ? 'Percakapan ini akan ditangani secara manual tanpa balasan otomatis AI.'
                                : 'Agen AI akan kembali aktif merespons pesan masuk pada percakapan ini.',
                              confirmLabel: currentlyActive ? 'Ya, Matikan AI Chat' : 'Ya, Aktifkan AI Chat',
                              onConfirm: () => toggleConversationAi(convId),
                            });
                          }}
                        >
                          <Bot className="w-3.5 h-3.5 text-blue-500" />
                          <span>
                            {!aiAgentConfig.enabled
                              ? 'AI Global Mati'
                              : isConversationAiActive(aiAgentConfig, activeConv.id)
                                ? 'AI Chat Ini: Aktif'
                                : 'AI Chat Ini: Mati'}
                          </span>
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-2 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={simScenario}
                          onChange={(e) => setSimScenario(e.target.value)}
                          aria-label="Pilih skenario simulasi chat masuk"
                          data-testid="sim-inbound-scenario"
                          className="flex-1 min-w-[200px] px-2.5 py-1.5 text-[11px] rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        >
                          <option value="AUTO">
                            Skenario Otomatis ({activePartyType === 'SUPPLIER' ? 'Supplier Stok Ready' : 'Pembeli SIAP TERIMA COD'})
                          </option>
                          {activePartyType === 'CUSTOMER' ? (
                            <>
                              <option value="CUST_BUY_INQUIRY">
                                Pembeli: Tanya Beli Produk Baru (Auto Cek Stok Supplier)
                              </option>
                              <option value="CUST_CONFIRM_BUY">
                                Pembeli: Konfirmasi Langsung Beli (&quot;Iya kak mau beli...&quot;)
                              </option>
                              <option value="CUST_COMPLETE_DATA">
                                Pembeli: Lengkapi Alamat &amp; Metode Bayar (Buat Invoice)
                              </option>
                              <option value="CUST_PAYMENT_CLAIM">
                                Pembeli: Klaim Sudah Transfer (Butuh Konfirmasi Admin)
                              </option>
                              <option value="CUST_COD_READY">Pembeli: Balas SIAP TERIMA COD</option>
                              <option value="CUST_STATUS_INQUIRY">Pembeli: Tanya Status / Resi</option>
                            </>
                          ) : (
                            <>
                              <option value="SUP_STOCK_READY">Supplier: Balas Stok READY Aman</option>
                              <option value="SUP_STOCK_EMPTY">Supplier: Balas Stok KOSONG / Habis</option>
                              <option value="SUP_STOCK_PARTIAL">Supplier: Balas Stok Kurang / Parsial</option>
                              <option value="SUP_TRACKING">Supplier: Kirim Nomor Resi JNE</option>
                            </>
                          )}
                        </select>

                        <Button
                          size="sm"
                          variant="secondary"
                          data-testid="btn-simulate-inbound"
                          disabled={simulating}
                          onClick={() => void handleSimulateInboundReply()}
                        >
                          <UserCheck className="w-3.5 h-3.5 text-emerald-500" />
                          <span>
                            {simulating
                              ? 'Memproses...'
                              : `Simulasikan Balasan ${activePartyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli'}`}
                          </span>
                        </Button>
                      </div>

                      <input
                        type="text"
                        value={customInboundText}
                        onChange={(e) => setCustomInboundText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSimulateInboundReply();
                          }
                        }}
                        data-testid="custom-inbound-input"
                        placeholder={
                          activePartyType === 'SUPPLIER'
                            ? 'Atau ketik balasan kustom supplier (mis. "Ready stok aman 20 pcs")...'
                            : 'Atau ketik pesan kustom pembeli (mis. "kak saya mau beli Tumbler 2 pcs")...'
                        }
                        className="w-full px-2.5 py-1.5 text-[11px] rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
                      />

                      {/* Real-Time OpenWA Event Tester (sends real webhook events to /api/webhooks/openwa -> SSE) */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                        <span className="text-slate-400 font-medium">Uji Event Realtime OpenWA:</span>
                        <button
                          type="button"
                          data-testid="btn-openwa-test-read"
                          onClick={() => void handleSimulateOpenWaWebhookEvent('read_last_agent')}
                          className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20 cursor-pointer transition-colors"
                        >
                          Centang Biru (Read)
                        </button>
                        <button
                          type="button"
                          data-testid="btn-openwa-test-typing"
                          onClick={() => void handleSimulateOpenWaWebhookEvent('typing_peer')}
                          className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 cursor-pointer transition-colors"
                        >
                          {activeConv.presenceStatus === 'TYPING' ? 'Stop Mengetik' : 'Lawan Mengetik'}
                        </button>
                        <button
                          type="button"
                          data-testid="btn-openwa-test-react"
                          onClick={() => void handleSimulateOpenWaWebhookEvent('react_last_agent')}
                          className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 cursor-pointer transition-colors"
                        >
                          Reaksi 👍
                        </button>
                        <button
                          type="button"
                          data-testid="btn-openwa-test-edit"
                          onClick={() => void handleSimulateOpenWaWebhookEvent('edit_last_peer')}
                          className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 cursor-pointer transition-colors"
                        >
                          Edit Pesan Masuk
                        </button>
                        <button
                          type="button"
                          data-testid="btn-openwa-test-revoke"
                          onClick={() => void handleSimulateOpenWaWebhookEvent('revoke_last_peer')}
                          className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer transition-colors"
                        >
                          Tarik/Hapus Pesan Masuk
                        </button>
                      </div>
                    </div>

                    {activeConv.agentSession && activeConv.agentSession.stage !== 'IDLE' && (
                      <div
                        data-testid="agent-session-banner"
                        className="p-2.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-semibold text-blue-800 dark:text-blue-200 flex items-center gap-1.5">
                            <Bot className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Alur Agen AI:{' '}
                              {(
                                {
                                  IDLE: 'Siap',
                                  WAITING_SUPPLIER_STOCK: 'Menunggu Jawaban Cek Stok Supplier',
                                  AWAITING_ORDER_CONFIRMATION: 'Menunggu Konfirmasi Order Pembeli',
                                  AWAITING_CUSTOMER_DATA_AND_PAYMENT:
                                    'Stok Ready · Menunggu Alamat & Pembayaran Pembeli',
                                  ORDER_CREATED: 'Pesanan & Invoice Otomatis Terbuat',
                                } as Record<ConversationAgentWorkflowStage, string>
                              )[activeConv.agentSession.stage]}
                            </span>
                          </div>
                          <div className="text-slate-600 dark:text-slate-300">
                            {activeConv.agentSession.productName && (
                              <span>
                                {activeConv.agentSession.productName} ({activeConv.agentSession.quantity || 1}x)
                              </span>
                            )}
                            {activeConv.agentSession.supplierName && (
                              <span> · Supplier: {activeConv.agentSession.supplierName}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {activeConv.agentSession.linkedSupplierConversationId && (
                            <Button
                              size="sm"
                              variant="secondary"
                              data-testid="jump-linked-supplier-chat"
                              onClick={() =>
                                setSelectedConversationId(
                                  activeConv.agentSession!.linkedSupplierConversationId!
                                )
                              }
                            >
                              Buka Chat Supplier
                            </Button>
                          )}
                          {activeConv.agentSession.linkedCustomerConversationId && (
                            <Button
                              size="sm"
                              variant="secondary"
                              data-testid="jump-linked-customer-chat"
                              onClick={() =>
                                setSelectedConversationId(
                                  activeConv.agentSession!.linkedCustomerConversationId!
                                )
                              }
                            >
                              Buka Chat Pembeli
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Messages Thread */}
                  <div className="flex-1 p-4 space-y-3 overflow-y-auto overflow-x-hidden max-h-[380px]">
                    {activeConv.messages.length === 0 ? (
                      <div className="py-12 text-center text-xs text-slate-400">
                        Pilih template pesan cepat di bawah untuk memulai percakapan WhatsApp.
                      </div>
                    ) : (
                      activeConv.messages.map((m) => {
                        const isAgent = m.sender === 'AGENT';
                        const isEditing = editingMessageId === m.id;
                        const isReacting = reactingMessageId === m.id;
                        return (
                          <div
                            key={m.id}
                            data-testid={`chat-msg-${m.id}`}
                            className={`flex flex-col min-w-0 w-full ${isAgent ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`w-fit max-w-[82%] min-w-0 overflow-hidden break-words px-3.5 py-2.5 rounded-xl text-xs leading-relaxed ${
                                m.isDeleted
                                  ? 'bg-slate-100/80 dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 italic'
                                  : isAgent
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {m.forwardedFrom && !m.isDeleted && (
                                <div
                                  className={`mb-1.5 pb-1 border-b text-[10px] font-medium flex items-center gap-1 ${
                                    isAgent
                                      ? 'border-blue-400/40 text-blue-100'
                                      : 'border-slate-300/70 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  <Forward className="w-3 h-3 shrink-0" />
                                  <span>
                                    Diteruskan dari{' '}
                                    {m.forwardedFrom.sourcePartyType === 'SUPPLIER'
                                      ? 'Supplier'
                                      : 'Pembeli'}{' '}
                                    · {m.forwardedFrom.sourcePartyName}
                                  </span>
                                </div>
                              )}

                              {m.isDeleted ? (
                                <div className="flex items-center gap-1.5">
                                  <Ban className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    Pesan ini telah dihapus
                                    {m.deletedBy === 'AGENT' ? ' oleh admin' : ' oleh pengirim'}
                                  </span>
                                </div>
                              ) : isEditing ? (
                                <div className="space-y-2 min-w-[220px]">
                                  <textarea
                                    rows={2}
                                    value={editingMessageText}
                                    onChange={(e) => setEditingMessageText(e.target.value)}
                                    className="w-full px-2 py-1.5 rounded bg-white text-slate-900 text-xs border border-blue-300"
                                  />
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMessageId(null);
                                        setEditingMessageText('');
                                      }}
                                      className="px-2 py-0.5 rounded bg-blue-700/60 text-white text-[11px] cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (!editingMessageText.trim()) return;
                                        await editConversationMessage(
                                          activeConv.id,
                                          m.id,
                                          editingMessageText
                                        );
                                        setEditingMessageId(null);
                                        setEditingMessageText('');
                                      }}
                                      className="px-2 py-0.5 rounded bg-white text-blue-700 font-semibold text-[11px] cursor-pointer"
                                    >
                                      Simpan Edit
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <FormattedAiText
                                    text={m.text}
                                    mode="chat"
                                    inverted={isAgent}
                                  />
                                  {m.isEdited && (
                                    <span
                                      className={`mt-1 inline-block text-[10px] italic ${
                                        isAgent ? 'text-blue-100/80' : 'text-slate-400'
                                      }`}
                                    >
                                      (diedit)
                                    </span>
                                  )}
                                </>
                              )}
                            </div>

                            {/* Reactions Row */}
                            {m.reactions && m.reactions.length > 0 && !m.isDeleted && (
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                {m.reactions.map((r, idx) => (
                                  <button
                                    key={`${r.sender}-${idx}`}
                                    type="button"
                                    title={`${r.senderName || r.sender} · ${formatDateID(r.timestamp, true)}`}
                                    onClick={() => {
                                      if (r.sender === 'AGENT') {
                                        void reactConversationMessage(activeConv.id, m.id, r.emoji);
                                      }
                                    }}
                                    className="px-1.5 py-0.5 rounded-full text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xs cursor-pointer"
                                  >
                                    {r.emoji}
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* Quick Emoji Picker Bar */}
                            {isReacting && !m.isDeleted && (
                              <div className="flex items-center gap-1 mt-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm">
                                {QUICK_REACTIONS.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => {
                                      void reactConversationMessage(activeConv.id, m.id, emoji);
                                      setReactingMessageId(null);
                                    }}
                                    className="px-1 py-0.5 hover:scale-125 transition-transform cursor-pointer text-sm"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* Metadata, Read Receipts & Per-Message Actions */}
                            <div
                              className={`flex flex-wrap items-center gap-2 mt-1 min-w-0 max-w-full ${
                                isAgent ? 'justify-end' : 'justify-start'
                              }`}
                            >
                              <span className="text-[10px] text-slate-400 font-mono inline-flex flex-wrap items-center gap-1 min-w-0 max-w-full break-words">
                                <span className="break-all">
                                  {m.senderName}
                                  {m.handledByAi ? ` · Agen AI (${m.aiIntent || 'AUTO'})` : ''}
                                  {m.intent ? ` · ${formatWaIntentLabel(m.intent)}` : ''}
                                  {m.gatewayMessageId ? ` · ${m.gatewayMessageId}` : ''} ·{' '}
                                  {formatDateID(m.timestamp, true)}
                                </span>

                                {isAgent && !m.isDeleted && (
                                  <span
                                    data-testid={`msg-ack-${m.id}`}
                                    title={
                                      m.deliveryStatus === 'READ' || m.deliveryStatus === 'PLAYED'
                                        ? `Dibaca${m.readAt ? ` (${formatDateID(m.readAt, true)})` : ''}`
                                        : m.deliveryStatus === 'DELIVERED'
                                          ? `Terkirim ke perangkat${m.deliveredAt ? ` (${formatDateID(m.deliveredAt, true)})` : ''}`
                                          : m.deliveryStatus === 'FAILED'
                                            ? 'Gagal terkirim'
                                            : m.deliveryStatus === 'QUEUED'
                                              ? 'Dalam antrean'
                                              : 'Terkirim ke server'
                                    }
                                    className="inline-flex items-center gap-0.5 ml-0.5"
                                  >
                                    {m.deliveryStatus === 'READ' || m.deliveryStatus === 'PLAYED' ? (
                                      <>
                                        <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                                        <span className="text-sky-500 font-semibold">Dibaca</span>
                                      </>
                                    ) : m.deliveryStatus === 'DELIVERED' ? (
                                      <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
                                    ) : m.deliveryStatus === 'FAILED' ? (
                                      <AlertTriangle className="w-3 h-3 text-rose-500" />
                                    ) : m.deliveryStatus === 'QUEUED' ? (
                                      <Clock className="w-3 h-3 text-slate-400" />
                                    ) : (
                                      <Check className="w-3.5 h-3.5 text-slate-400" />
                                    )}
                                  </span>
                                )}
                              </span>

                              {!m.isDeleted && (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    title="Beri reaksi emoji"
                                    onClick={() =>
                                      setReactingMessageId(isReacting ? null : m.id)
                                    }
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium text-slate-500 hover:text-amber-500 hover:bg-amber-500/10 cursor-pointer transition-colors"
                                  >
                                    <Smile className="w-3 h-3" />
                                  </button>

                                  {isAgent && (
                                    <button
                                      type="button"
                                      data-testid={`edit-msg-${m.id}`}
                                      title="Edit pesan"
                                      onClick={() => {
                                        setEditingMessageId(m.id);
                                        setEditingMessageText(m.text);
                                      }}
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium text-slate-500 hover:text-indigo-500 hover:bg-indigo-500/10 cursor-pointer transition-colors"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      <span>Edit</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    data-testid={`delete-msg-${m.id}`}
                                    title="Hapus pesan"
                                    onClick={() =>
                                      requestConfirm({
                                        title: 'Hapus Pesan Ini?',
                                        message: isAgent
                                          ? 'Pesan akan ditarik / dihapus untuk semua orang via OpenWA dan ditandai "Pesan ini telah dihapus" di riwayat chat.'
                                          : 'Pesan ini akan ditandai sebagai dihapus di riwayat percakapan.',
                                        confirmLabel: 'Ya, Hapus Pesan',
                                        danger: true,
                                        onConfirm: () =>
                                          deleteConversationMessage(activeConv.id, m.id, isAgent),
                                      })
                                    }
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Hapus</span>
                                  </button>

                                  <button
                                    type="button"
                                    data-testid={`forward-msg-${m.id}`}
                                    aria-label={`Teruskan pesan dari ${m.senderName}: ${m.text.slice(0, 32)}`}
                                    onClick={() => setForwardSourceMessage(m)}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 cursor-pointer transition-colors"
                                  >
                                    <Forward className="w-3 h-3" />
                                    <span>Teruskan</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Intent & Order Context Quick Templates */}
                  <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(activePartyType === 'SUPPLIER'
                          ? ([
                              ['TANYA_STOK', 'Tanya Stok'],
                              ['TANYA_STATUS_PROSES', 'Tanya Status Proses'],
                              ['MINTA_RESI', 'Minta Resi'],
                              ['KIRIM_PO', 'Kirim PO'],
                              ['KIRIM_STATUS_STOK', 'Sinkron Status Stok'],
                            ] as Array<[WaIntentCategory, string]>)
                          : ([
                              ['KIRIM_INVOICE', 'Kirim Invoice'],
                              ['KIRIM_STATUS_PESANAN', 'Kirim Status Pesanan'],
                              ['KIRIM_STATUS_STOK', 'Kirim Status Stok'],
                              ['KONFIRMASI_COD', 'Konfirmasi COD'],
                            ] as Array<[WaIntentCategory, string]>)
                        ).map(([iKey, iLabel]) => (
                          <button
                            key={iKey}
                            type="button"
                            onClick={() => applyTemplateToComposer(iKey)}
                            className={`px-2.5 py-1 rounded-md whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                              selectedIntent === iKey
                                ? 'bg-blue-600/15 border-blue-500 text-blue-600 dark:text-blue-400 font-semibold'
                                : 'bg-slate-100 dark:bg-slate-800 border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            {iLabel}
                          </button>
                        ))}
                      </div>

                      <select
                        value={activeOrder?.id || ''}
                        onChange={(e) => setContextOrderId(e.target.value)}
                        aria-label="Pesanan referensi template"
                        className="max-w-full min-w-0 px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px]"
                      >
                        {bizOrders.slice(0, 15).map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.orderNumber} · {o.customerName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <form onSubmit={handleSend} className="flex gap-2 items-end">
                      <textarea
                        rows={2}
                        value={replyText}
                        onChange={(e) => {
                          setReplyText(e.target.value);
                          if (
                            activeConv &&
                            communicationConfig.activeWhatsappProvider === 'openwa' &&
                            Date.now() - lastTypingPingRef.current > 4000
                          ) {
                            lastTypingPingRef.current = Date.now();
                            void sendConversationTyping(activeConv.id, 'composing');
                          }
                        }}
                        onBlur={() => {
                          if (
                            activeConv &&
                            communicationConfig.activeWhatsappProvider === 'openwa' &&
                            lastTypingPingRef.current > 0
                          ) {
                            lastTypingPingRef.current = 0;
                            void sendConversationTyping(activeConv.id, 'paused');
                          }
                        }}
                        placeholder={`Tulis pesan ${activeConv.channel} ke ${activeConv.customerName}...`}
                        className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      />
                      <Button type="submit" size="sm" disabled={sending || !replyText.trim()}>
                        <Send className="w-3.5 h-3.5" />
                        <span>{sending ? 'Mengirim...' : 'Kirim WA'}</span>
                      </Button>
                    </form>
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-xs text-slate-400 p-8">
                  <MessageSquare className="w-6 h-6 mb-2" />
                  <span>Pilih percakapan atau buat chat baru dengan Pembeli / Supplier.</span>
                </div>
              )}
            </Surface>

            {/* Right Context & Assignment Panel */}
            <Surface className="lg:col-span-3 min-w-0 p-4 space-y-4 text-xs">
              <div className="font-semibold text-sm">Panel Konteks & Penugasan</div>
              {activeConv && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Prioritas</label>
                    <select
                      value={activeConv.priority}
                      onChange={(e) => {
                        const convId = activeConv.id;
                        const nextPriority = e.target.value as 'LOW' | 'MEDIUM' | 'HIGH';
                        if (nextPriority === activeConv.priority) return;
                        requestConfirm({
                          title: 'Ubah Prioritas Percakapan?',
                          message: `Prioritas chat ${activeConv.customerName} akan diubah menjadi ${formatPriorityLabel(nextPriority)}.`,
                          confirmLabel: 'Ya, Ubah Prioritas',
                          onConfirm: () => updateConversationMeta(convId, { priority: nextPriority }),
                        });
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="LOW">Rendah</option>
                      <option value="MEDIUM">Sedang</option>
                      <option value="HIGH">Tinggi</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Penanggung Jawab</label>
                    <select
                      value={activeConv.assignedTo}
                      onChange={(e) => {
                        const convId = activeConv.id;
                        const nextAssignee = e.target.value;
                        if (nextAssignee === activeConv.assignedTo) return;
                        requestConfirm({
                          title: 'Ubah Penanggung Jawab Chat?',
                          message: `Penanggung jawab chat ${activeConv.customerName} akan dialihkan ke ${nextAssignee}.`,
                          confirmLabel: 'Ya, Alihkan PIC',
                          onConfirm: () =>
                            updateConversationMeta(convId, { assignedTo: nextAssignee }),
                        });
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      {teamMembers.map((tm) => (
                        <option key={tm.id} value={tm.name}>
                          {tm.name} ({tm.role})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Status Follow-Up</label>
                    <select
                      value={activeConv.followUpStatus}
                      onChange={(e) => {
                        const convId = activeConv.id;
                        const nextFollowUp = e.target.value as 'OPEN' | 'WAITING_CUSTOMER' | 'RESOLVED';
                        if (nextFollowUp === activeConv.followUpStatus) return;
                        requestConfirm({
                          title: 'Ubah Status Follow-Up?',
                          message: `Status tindak lanjut percakapan ${activeConv.customerName} akan diperbarui.`,
                          confirmLabel: 'Ya, Ubah Status',
                          onConfirm: () =>
                            updateConversationMeta(convId, { followUpStatus: nextFollowUp }),
                        });
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="OPEN">Perlu Dibalas</option>
                      <option value="WAITING_CUSTOMER">Menunggu Balasan</option>
                      <option value="RESOLVED">Selesai</option>
                    </select>
                  </div>

                  {activeCustomer && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="font-semibold">Profil Pembeli</div>
                      <div>{activeCustomer.name}</div>
                      <div className="text-slate-400">{activeCustomer.city}</div>
                      <div className="font-mono text-slate-400">{activeCustomer.whatsapp}</div>
                      <div className="text-slate-400">
                        {formatCustomerSegmentLabel(activeCustomer.segment)}
                      </div>
                    </div>
                  )}

                  {activeSupplier && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="font-semibold">Profil Mitra Supplier</div>
                      <div>{activeSupplier.name}</div>
                      <div className="text-slate-400">PIC: {activeSupplier.contactPerson}</div>
                      <div className="text-slate-400">{activeSupplier.city}</div>
                      <div className="font-mono text-slate-400">{activeSupplier.whatsapp}</div>
                      <div className="text-slate-400">SLA Proses: {activeSupplier.avgProcessingHours} jam</div>
                    </div>
                  )}

                  {activeOrder && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                      <div className="font-semibold">Referensi Pesanan</div>
                      <div className="text-slate-700 dark:text-slate-200">
                        <span className="font-mono" data-testid="inbox-active-order-number">
                          {activeOrder.orderNumber}
                        </span>{' '}
                        · {ORDER_STATUS_META[activeOrder.fulfillmentStatus].label}
                      </div>
                      <div className="font-mono text-slate-500 tabular-nums">
                        {formatIDR(activeOrder.totalOrderValue)}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Button
                          size="sm"
                          variant="secondary"
                          data-testid="inbox-open-invoice-btn"
                          onClick={() => setInvoicePreviewOrder(activeOrder)}
                        >
                          <FileText className="w-3 h-3" />
                          <span>Lihat Invoice</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setSelectedOrderId(activeOrder.id)}
                        >
                          Detail Pesanan
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelectedProgressOrderId(activeOrder.id)}
                        >
                          <GitBranch className="w-3 h-3" />
                          <span>Wizard</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {activeConv.agentSession && activeConv.agentSession.stage !== 'IDLE' && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="font-semibold">Sesi Alur AI Chat</div>
                      <div className="text-slate-700 dark:text-slate-200 font-medium">
                        {activeConv.agentSession.productName || '-'} (
                        {activeConv.agentSession.quantity || 1}x)
                      </div>
                      {activeConv.agentSession.supplierName && (
                        <div className="text-slate-400">
                          Supplier: {activeConv.agentSession.supplierName}
                        </div>
                      )}
                      <div className="text-slate-400">
                        Stok Supplier:{' '}
                        {activeConv.agentSession.stockVerifiedReady
                          ? 'READY Terkonfirmasi'
                          : activeConv.agentSession.stockCheckOutcome === 'EMPTY'
                            ? 'KOSONG'
                            : activeConv.agentSession.stockCheckOutcome === 'PARTIAL'
                              ? 'PARSIAL'
                              : 'Menunggu Cek'}
                      </div>
                      {activeConv.agentSession.shippingAddress && (
                        <div className="text-slate-500 truncate">
                          Alamat: {activeConv.agentSession.shippingAddress}
                        </div>
                      )}
                      {activeConv.agentSession.paymentMethod && (
                        <div className="text-slate-500 font-mono">
                          Bayar: {activeConv.agentSession.paymentMethod}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </Surface>
          </div>
        </div>
      )}

      {/* TAB: AI AGENT EXECUTION LOGS & ADMIN CONFIRMATIONS */}
      {tab === 'ai-logs' && (
        <Surface className="overflow-hidden" data-testid="ai-logs-panel">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Log Eksekusi Agen AI Chat &amp; Antrean Konfirmasi Admin
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Riwayat deteksi intent otomatis dari pesan masuk pembeli &amp; supplier beserta aksi yang membutuhkan pengesahan Admin.
              </p>
            </div>
            <Button
              size="sm"
              variant={aiAgentConfig.enabled ? 'primary' : 'secondary'}
              onClick={() => {
                const nextEnabled = !aiAgentConfig.enabled;
                requestConfirm({
                  title: nextEnabled ? 'Aktifkan Agen AI Chat Global?' : 'Nonaktifkan Agen AI Chat Global?',
                  message: nextEnabled
                    ? 'Agen AI akan memproses pesan masuk pembeli & supplier sesuai aturan aktif.'
                    : 'Balasan otomatis & deteksi intent Agen AI di seluruh percakapan akan dihentikan.',
                  confirmLabel: nextEnabled ? 'Ya, Aktifkan AI' : 'Ya, Nonaktifkan AI',
                  danger: !nextEnabled,
                  onConfirm: () => toggleAiAgentGlobal(nextEnabled),
                });
              }}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>{aiAgentConfig.enabled ? 'Agen AI Aktif' : 'Agen AI Nonaktif'}</span>
            </Button>
          </div>

          {bizAiLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Belum ada aktivitas Agen AI Chat. Simulasikan balasan pembeli/supplier di Kotak Masuk saat Agen AI aktif.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {bizAiLogs.map((log) => {
                const linkedOrder = log.relatedOrderId
                  ? bizOrders.find((o) => o.id === log.relatedOrderId)
                  : undefined;
                const needsAdminConfirm =
                  Boolean(log.requiresAdminConfirm) &&
                  linkedOrder?.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' &&
                  linkedOrder.paymentStatus !== 'PAID';

                const intentLabels: Record<AiAgentDetectedIntent, string> = {
                  CUSTOMER_PRODUCT_INQUIRY: 'Tanya / Beli Produk Baru (Cek Stok Supplier)',
                  CUSTOMER_ORDER_CONFIRMATION: 'Konfirmasi Pembelian (Auto Order & Invoice)',
                  CUSTOMER_ORDER_DETAILS_PROVIDED: 'Kelengkapan Data & Bayar (Buat Invoice)',
                  CUSTOMER_PAYMENT_CONFIRMATION: 'Klaim Pembayaran Pembeli',
                  CUSTOMER_COD_READY: 'Konfirmasi Siap Terima COD',
                  CUSTOMER_ORDER_STATUS: 'Pertanyaan Status / Resi',
                  CUSTOMER_STOCK_INQUIRY: 'Pertanyaan Stok Pembeli',
                  CUSTOMER_CANCEL_OR_COMPLAINT: 'Komplain / Batal Pembeli',
                  SUPPLIER_STOCK_READY: 'Supplier: Stok Ready',
                  SUPPLIER_STOCK_EMPTY: 'Supplier: Stok Kosong',
                  SUPPLIER_STOCK_PARTIAL: 'Supplier: Stok Kurang',
                  SUPPLIER_TRACKING_NUMBER: 'Supplier: Kirim Nomor Resi',
                  SUPPLIER_PO_CONFIRMED: 'Supplier: Konfirmasi PO',
                  GENERAL: 'Pesan Umum',
                };

                return (
                  <div key={log.id} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                          <span>{log.partyName}</span>
                          <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                            {intentLabels[log.detectedIntent] || log.detectedIntent}
                          </span>
                          {log.relatedOrderNumber && (
                            <span className="font-mono text-[11px] text-slate-500">
                              · {log.relatedOrderNumber}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {formatDateID(log.timestamp, true)} · {log.engine} · Akurasi{' '}
                          {Math.round(log.confidence * 100)}%
                        </div>
                      </div>

                      {linkedOrder && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {needsAdminConfirm && (
                            <>
                              <Button
                                size="sm"
                                disabled={!perms.canConfirmPaymentClaim}
                                data-testid={`ai-log-confirm-${linkedOrder.orderNumber}`}
                                onClick={() =>
                                  requestConfirm({
                                    title: `Sahkan Lunas ${linkedOrder.orderNumber}?`,
                                    message: `Klaim pembayaran senilai ${formatIDR(linkedOrder.totalOrderValue)} atas nama ${linkedOrder.customerName} akan disahkan lunas dan dicatat ke mutasi keuangan.`,
                                    confirmLabel: 'Ya, Sahkan Lunas',
                                    onConfirm: () =>
                                      confirmCustomerPaymentClaim(
                                        linkedOrder.id,
                                        true,
                                        'Mutasi pembayaran disahkan Admin melalui Log Agen AI.'
                                      ),
                                  })
                                }
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {perms.canConfirmPaymentClaim
                                    ? 'Sahkan Lunas (Admin)'
                                    : 'Terkunci (Finance/Owner)'}
                                </span>
                              </Button>
                              {perms.canConfirmPaymentClaim && (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() =>
                                    requestConfirm({
                                      title: `Tolak Klaim Pembayaran ${linkedOrder.orderNumber}?`,
                                      message: `Klaim transfer untuk pesanan ${linkedOrder.orderNumber} akan ditolak dan ditandai belum terverifikasi.`,
                                      confirmLabel: 'Ya, Tolak Klaim',
                                      danger: true,
                                      onConfirm: () =>
                                        confirmCustomerPaymentClaim(
                                          linkedOrder.id,
                                          false,
                                          'Klaim pembayaran ditolak Admin.'
                                        ),
                                    })
                                  }
                                >
                                  <span>Tolak Klaim</span>
                                </Button>
                              )}
                            </>
                          )}
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setSelectedProgressOrderId(linkedOrder.id)}
                          >
                            <GitBranch className="w-3 h-3" />
                            <span>Buka Wizard</span>
                          </Button>
                        </div>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="text-slate-700 dark:text-slate-200">
                        <span className="font-semibold">Pesan Masuk:</span> &ldquo;{log.inboundText}&rdquo;
                      </div>
                      {log.autoReplySent && (
                        <div className="text-slate-500 dark:text-slate-400">
                          <span className="font-semibold">Balasan Otomatis AI:</span> {log.autoReplySent}
                        </div>
                      )}
                      {log.actionsTaken.length > 0 && (
                        <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                          Aksi: {log.actionsTaken.join(' | ')}
                        </div>
                      )}
                      {needsAdminConfirm && (
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400 pt-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Menunggu konfirmasi manual Admin sebelum pesanan dinyatakan lunas.
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Surface>
      )}

      {/* TAB 2: DISPATCH & WEBHOOK LOGS */}
      {tab === 'logs' && (
        <Surface className="overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Riwayat Pengiriman Gateway & Webhook Masuk
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Audit menyeluruh pesan keluar & masuk ke Pembeli dan Supplier beserta ID transaksi gateway.
              </p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                requestConfirm({
                  title: 'Sinkronkan Webhook Masuk?',
                  message: 'Webhook pesan masuk terbaru akan ditarik ke riwayat komunikasi dan diproses bila relevan.',
                  confirmLabel: 'Ya, Sinkronkan',
                  onConfirm: async () => {
                    const count = await syncInboundWebhooks();
                    pushToast({
                      title: count > 0 ? `${count} Balasan Webhook Ditarik` : 'Semua Webhook Sudah Terbaru',
                      variant: 'info',
                    });
                  },
                })
              }
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sinkronkan Webhook</span>
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/50">
                  <th className="py-2.5 px-3">Waktu</th>
                  <th className="py-2.5 px-3">Arah</th>
                  <th className="py-2.5 px-3">Penerima / Pengirim</th>
                  <th className="py-2.5 px-3">Keperluan</th>
                  <th className="py-2.5 px-3">Order Ref</th>
                  <th className="py-2.5 px-3">Provider & Mode</th>
                  <th className="py-2.5 px-3">Ringkasan Pesan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bizLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDateID(log.timestamp, true)}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold">
                      {log.direction === 'OUTBOUND' ? 'KELUAR' : 'MASUK'}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium">{log.partyName}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {log.partyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli'} · {log.recipientPhone}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px]">{formatWaIntentLabel(log.intent)}</td>
                    <td className="py-2.5 px-3 font-mono">{log.relatedOrderNumber || '-'}</td>
                    <td className="py-2.5 px-3 text-[11px]">
                      {getProviderShortLabel(log.provider)} ·{' '}
                      {log.mode === 'LIVE' ? 'Langsung' : 'Simulasi'} ·{' '}
                      {log.status === 'SENT'
                        ? 'Terkirim'
                        : log.status === 'DELIVERED'
                          ? 'Diterima Perangkat'
                          : log.status === 'READ'
                            ? 'Dibaca'
                            : log.status === 'DELETED'
                              ? 'Dihapus'
                              : log.status === 'RECEIVED'
                                ? 'Masuk'
                                : log.status}
                    </td>
                    <td className="py-2.5 px-3 max-w-xs truncate text-slate-600 dark:text-slate-300">
                      {log.messagePreview}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      )}

      {/* TAB 2B: OUTBOX RETRY QUEUE & SLA WATCHER */}
      {tab === 'outbox' && (
        <div className="space-y-4">
          <Surface className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Antrean Outbox Idempotent &amp; SLA Watcher Engine
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Menjamin pesan WhatsApp gagal terkirim dijadwalkan ulang dengan exponential backoff, dan mendeteksi otomatis pelanggaran SLA stok/PO/klaim bayar.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => runSlaWatcherSweep()}>
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                <span>Jalankan SLA Watcher ({slaPreviewAlerts.length})</span>
              </Button>
              <Button size="sm" onClick={() => void processOutboxQueue()}>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Proses Antrean Outbox</span>
              </Button>
            </div>
          </Surface>

          {slaPreviewAlerts.length > 0 && (
            <Surface className="p-4 space-y-2 border-amber-500/30 bg-amber-500/5 text-xs">
              <div className="font-semibold text-amber-700 dark:text-amber-300">
                Peringatan SLA Aktif ({slaPreviewAlerts.length})
              </div>
              <div className="space-y-1.5">
                {slaPreviewAlerts.map((al) => (
                  <div
                    key={al.idempotencyKey}
                    className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-amber-500/20 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold">{al.title}</div>
                      <div className="text-slate-500">{al.message}</div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setActivePage(al.module)}
                    >
                      Buka
                    </Button>
                  </div>
                ))}
              </div>
            </Surface>
          )}

          <Surface className="overflow-hidden">
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
              Daftar Pesan Outbox ({bizOutbox.length})
            </div>
            {bizOutbox.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Belum ada pesan yang masuk antrean ulang Outbox. Pesan gagal gateway otomatis masuk ke sini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 bg-slate-50/70 dark:bg-slate-900/50">
                      <th className="py-2 px-3">Penerima</th>
                      <th className="py-2 px-3">Intent &amp; Kanal</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Percobaan</th>
                      <th className="py-2 px-3">Jadwal Ulang</th>
                      <th className="py-2 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {bizOutbox.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold">{item.partyName}</div>
                          <div className="text-[11px] font-mono text-slate-400">{item.recipientPhone}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div>{formatWaIntentLabel(item.intent)}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-xs">{item.message}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold">
                          <span
                            className={
                              item.status === 'SENT'
                                ? 'text-emerald-600'
                                : item.status === 'DEAD_LETTER'
                                  ? 'text-rose-500'
                                  : 'text-amber-600'
                            }
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {item.attempts}/{item.maxAttempts}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                          {formatDateID(item.nextRetryAt, true)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {item.status !== 'SENT' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => void retryOutboxItem(item.id)}
                            >
                              Kirim Ulang
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Surface>
        </div>
      )}

      {/* TAB 3: GATEWAY, WA BUSINESS CLOUD READINESS & EXTENSIBLE CHANNELS */}
      {tab === 'gateway' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Active Provider & Auto Notifications */}
            <Surface className="p-5 space-y-4 text-xs">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Provider Gateway WhatsApp Aktif
                  </h2>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Pilih mesin pengiriman aktif: Fonnte WA Gateway, OpenWA Gateway self-hosted (real-time read receipt, edit, hapus, reaksi &amp; typing), atau Meta WA Business Cloud API.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-blue-500">
                  <input
                    type="radio"
                    name="wa-provider"
                    checked={communicationConfig.activeWhatsappProvider === 'fonnte'}
                    onChange={() => {
                      if (communicationConfig.activeWhatsappProvider === 'fonnte') return;
                      requestConfirm({
                        title: 'Ganti Provider ke Fonnte WA Gateway?',
                        message: 'Semua pengiriman pesan WhatsApp berikutnya akan dialihkan ke Fonnte WA Gateway.',
                        confirmLabel: 'Ya, Aktifkan Fonnte',
                        onConfirm: () =>
                          updateCommunicationConfig({ activeWhatsappProvider: 'fonnte' }),
                      });
                    }}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Fonnte WA Gateway
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Integrasi endpoint server <span className="font-mono">api.fonnte.com/send</span> · Mendukung kirim pesan teks ke Pembeli &amp; Supplier tanpa approval template.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-emerald-500">
                  <input
                    type="radio"
                    name="wa-provider"
                    checked={communicationConfig.activeWhatsappProvider === 'openwa'}
                    onChange={() => {
                      if (communicationConfig.activeWhatsappProvider === 'openwa') return;
                      requestConfirm({
                        title: 'Ganti Provider ke OpenWA Gateway (Self-Hosted)?',
                        message: 'Semua pengiriman & sinkronisasi real-time WhatsApp berikutnya akan menggunakan OpenWA (rmyndharis/OpenWA).',
                        confirmLabel: 'Ya, Aktifkan OpenWA',
                        onConfirm: () =>
                          updateCommunicationConfig({ activeWhatsappProvider: 'openwa' }),
                      });
                    }}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      OpenWA Gateway (Self-Hosted · Alternatif Fonnte Realtime)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Mendukung REST API <span className="font-mono">/api/sessions/:id/*</span>, Socket.IO <span className="font-mono">/events</span> &amp; webhook HMAC-SHA256 untuk status baca (read receipt), edit pesan, hapus pesan, reaksi emoji, dan indikator mengetik.
                    </div>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-blue-500">
                  <input
                    type="radio"
                    name="wa-provider"
                    checked={communicationConfig.activeWhatsappProvider === 'whatsapp_cloud_api'}
                    onChange={() => {
                      if (communicationConfig.activeWhatsappProvider === 'whatsapp_cloud_api') return;
                      requestConfirm({
                        title: 'Ganti Provider ke WhatsApp Business Cloud API?',
                        message: 'Semua pengiriman pesan WhatsApp berikutnya akan diarahkan ke Meta Cloud API.',
                        confirmLabel: 'Ya, Aktifkan WA Cloud API',
                        onConfirm: () =>
                          updateCommunicationConfig({
                            activeWhatsappProvider: 'whatsapp_cloud_api',
                          }),
                      });
                    }}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      WhatsApp Business Cloud API (Meta Graph v21.0 · Siap Ekspansi)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Adapter resmi Meta Cloud API lengkap dengan pemetaan Utility Template dan endpoint verifikasi webhook GET/POST.
                    </div>
                  </div>
                </label>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Otomasi & Format Nomor Operasional
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={communicationConfig.autoNotifyBuyerOnShipped}
                    onChange={(e) => {
                      const next = e.target.checked;
                      requestConfirm({
                        title: 'Ubah Pengaturan Notifikasi Resi?',
                        message: `Persiapan notifikasi WA otomatis saat resi terbit akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                        confirmLabel: 'Ya, Simpan Pengaturan',
                        onConfirm: () =>
                          updateCommunicationConfig({ autoNotifyBuyerOnShipped: next }),
                      });
                    }}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>Siapkan notifikasi WhatsApp otomatis saat resi pengiriman diterbitkan</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={communicationConfig.autoNotifyBuyerOnOrderCreated}
                    onChange={(e) => {
                      const next = e.target.checked;
                      requestConfirm({
                        title: 'Ubah Pengaturan Invoice Awal?',
                        message: `Persiapan kirim invoice awal ke pembeli saat pesanan masuk akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                        confirmLabel: 'Ya, Simpan Pengaturan',
                        onConfirm: () =>
                          updateCommunicationConfig({ autoNotifyBuyerOnOrderCreated: next }),
                      });
                    }}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>Siapkan kirim invoice awal ke pembeli saat pesanan baru masuk</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={communicationConfig.autoNotifySupplierOnPoCreated}
                    onChange={(e) => {
                      const next = e.target.checked;
                      requestConfirm({
                        title: 'Ubah Pengaturan Template PO Supplier?',
                        message: `Template kirim PO & label dropship ke WhatsApp Supplier akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                        confirmLabel: 'Ya, Simpan Pengaturan',
                        onConfirm: () =>
                          updateCommunicationConfig({ autoNotifySupplierOnPoCreated: next }),
                      });
                    }}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>Aktifkan template kirim PO & label dropship ke WhatsApp Supplier</span>
                </label>
              </div>
            </Surface>

            {/* Server Env Readiness & Connection Diagnostic (No API Key Inputs in UI) */}
            <Surface className="p-5 space-y-4 text-xs">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Status Koneksi Server & Webhook Endpoint
                  </h2>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Kredensial token disimpan aman di environment server (<span className="font-mono">.env</span>) dan tidak pernah diekspos di browser.
                  </p>
                </div>
                <Wifi className="w-4 h-4 text-blue-500 shrink-0" />
              </div>

              <div className="space-y-2.5">
                {[
                  {
                    id: 'fonnte' as const,
                    label: 'Fonnte WA Gateway',
                    health: runtimeStatus?.health?.fonnte,
                  },
                  {
                    id: 'openwa' as const,
                    label: 'OpenWA Gateway (Self-Hosted)',
                    health: runtimeStatus?.health?.openwa,
                  },
                  {
                    id: 'whatsapp_cloud_api' as const,
                    label: 'WhatsApp Business Cloud API',
                    health: runtimeStatus?.health?.whatsapp_cloud_api,
                  },
                ].map((p) => {
                  const mode = p.health?.mode || 'SANDBOX';
                  const configured = Boolean(p.health?.configured);
                  return (
                    <div
                      key={p.id}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                          <span>{p.label}</span>
                          {p.health?.deviceLabel && (
                            <span className="text-[11px] font-mono font-normal text-slate-500">
                              · {p.health.deviceLabel}
                            </span>
                          )}
                          {p.id === 'openwa' && (openWaSessionState?.status || p.health?.sessionStatus) && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                              {openWaSessionState?.status || p.health?.sessionStatus}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          Mode Server: {mode} ·{' '}
                          {configured
                            ? 'Token Environment Aktif'
                            : 'Simulasi Sandbox (Tambahkan env server untuk Live)'}
                        </div>
                        {p.health?.detail && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            {p.health.detail}
                          </div>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={checkingConn}
                        onClick={() => handleTestConnection(p.id)}
                      >
                        Uji Koneksi
                      </Button>
                    </div>
                  );
                })}
              </div>

              {connTestResult && (
                <div className="p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/30 text-[11px]">
                  <span className="font-semibold">{connTestResult.provider}</span> ({connTestResult.mode}):{' '}
                  {connTestResult.message}
                </div>
              )}

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1 font-mono text-[11px]">
                <div className="font-sans font-semibold text-slate-700 dark:text-slate-200">
                  Endpoint Webhook &amp; Realtime Stream 2 Arah:
                </div>
                <div className="text-slate-500">
                  Fonnte Inbound: POST {runtimeStatus?.webhookEndpoints.fonnte || '/api/webhooks/fonnte'}
                </div>
                <div className="text-emerald-600 dark:text-emerald-400">
                  OpenWA Webhook (HMAC-SHA256): POST{' '}
                  {runtimeStatus?.webhookEndpoints.openwa || '/api/webhooks/openwa'}
                </div>
                <div className="text-slate-500">
                  Meta Cloud API: GET/POST{' '}
                  {runtimeStatus?.webhookEndpoints.whatsappCloud || '/api/webhooks/whatsapp-cloud'}
                </div>
                <div className="text-blue-600 dark:text-blue-400">
                  Browser Realtime Stream (SSE): GET{' '}
                  {runtimeStatus?.realtimeStreamEndpoint || '/api/communication/stream'}
                </div>
              </div>
            </Surface>
          </div>

          {/* Meta WA Business Cloud API Template Mapping */}
          <Surface className="p-4 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Kesiapan Template Resmi WhatsApp Business Cloud API (Meta)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pemetaan otomatis pesan operasional ke template kategori UTILITY Meta agar transisi dari Fonnte ke WA Business API berjalan mulus.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500">
                    <th className="py-2 px-3">Keperluan (Intent)</th>
                    <th className="py-2 px-3">Nama Template Meta</th>
                    <th className="py-2 px-3">Kategori</th>
                    <th className="py-2 px-3">Pratinjau Isi Template</th>
                    <th className="py-2 px-3">Status Kesiapan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {communicationConfig.whatsappBusinessTemplates.map((tpl) => (
                    <tr key={tpl.id}>
                      <td className="py-2.5 px-3 font-semibold">{formatWaIntentLabel(tpl.intent)}</td>
                      <td className="py-2.5 px-3 font-mono text-blue-600 dark:text-blue-400">
                        {tpl.templateName}
                      </td>
                      <td className="py-2.5 px-3">{tpl.category}</td>
                      <td className="py-2.5 px-3 text-slate-500 max-w-md truncate">
                        {tpl.bodyPreview}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Siap Meta ({tpl.languageCode})</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Surface>

          {/* Extensible Multi-Channel Architecture */}
          <Surface className="p-4 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Arsitektur Channel Komunikasi Fleksibel (Multi-Channel Registry)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Selain WhatsApp (Fonnte & WA Cloud), adapter backend dan registry siap ditambahkan channel komunikasi lain tanpa mengubah alur pesanan.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              {EXTENSIBLE_CHANNEL_CATALOG.map((ch) => {
                const isEnabled = communicationConfig.enabledChannels.includes(ch.id);
                return (
                  <div
                    key={ch.id}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">{ch.label}</div>
                      <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400 mt-0.5">
                        {ch.providerName}
                      </div>
                    </div>
                    <div className="text-[11px] font-medium text-slate-500 pt-2 border-t border-slate-200 dark:border-slate-800">
                      {isEnabled ? ch.readinessLabel : 'Siap Ekspansi Adapter'}
                    </div>
                  </div>
                );
              })}
            </div>
          </Surface>
        </div>
      )}

      {/* New Chat Picker Modal */}
      <Modal
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        title="Mulai Percakapan WhatsApp Baru"
        subtitle="Pilih Pembeli atau Mitra Supplier dan kaitkan dengan pesanan terkait jika ada."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleStartNewChat} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-medium mb-1">Pihak Tujuan</label>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={newChatPartyType === 'SUPPLIER' ? 'primary' : 'secondary'}
                onClick={() => {
                  setNewChatPartyType('SUPPLIER');
                  setNewChatPartyId(bizSuppliers[0]?.id || '');
                }}
              >
                Supplier
              </Button>
              <Button
                type="button"
                size="sm"
                variant={newChatPartyType === 'CUSTOMER' ? 'primary' : 'secondary'}
                onClick={() => {
                  setNewChatPartyType('CUSTOMER');
                  setNewChatPartyId(bizCustomers[0]?.id || '');
                }}
              >
                Pembeli
              </Button>
            </div>
          </div>

          <div>
            <label htmlFor="new-chat-party" className="block font-medium mb-1">
              {newChatPartyType === 'SUPPLIER' ? 'Pilih Supplier' : 'Pilih Pembeli'}
            </label>
            <select
              id="new-chat-party"
              value={newChatPartyId}
              onChange={(e) => setNewChatPartyId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {newChatPartyType === 'SUPPLIER'
                ? bizSuppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.name} ({sup.contactPerson}) · {sup.whatsapp}
                    </option>
                  ))
                : bizCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.city}) · {c.whatsapp}
                    </option>
                  ))}
            </select>
          </div>

          <div>
            <label htmlFor="new-chat-order" className="block font-medium mb-1">
              Tautkan Pesanan (Opsional)
            </label>
            <select
              id="new-chat-order"
              value={newChatOrderId}
              onChange={(e) => setNewChatOrderId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              <option value="">Tanpa tautan pesanan spesifik</option>
              {bizOrders.slice(0, 20).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} · {o.customerName} ({ORDER_STATUS_META[o.fulfillmentStatus].label})
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setNewChatOpen(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm">
              Buka Ruang Chat
            </Button>
          </div>
        </form>
      </Modal>

      {/* Bidirectional Forward Message Modal */}
      <ForwardMessageModal
        open={Boolean(forwardSourceMessage && activeConv)}
        onClose={() => setForwardSourceMessage(null)}
        sourceConversation={activeConv}
        sourceMessage={forwardSourceMessage}
        suppliers={bizSuppliers}
        customers={bizCustomers}
        conversations={bizConvs}
        orders={bizOrders}
        onForward={forwardConversationMessage}
      />

      {/* Order Invoice Preview Modal */}
      <OrderInvoicePreviewModal
        order={invoicePreviewOrder}
        onClose={() => setInvoicePreviewOrder(null)}
      />
    </div>
  );
}
