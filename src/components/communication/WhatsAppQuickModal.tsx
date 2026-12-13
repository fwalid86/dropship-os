import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Inbox,
  MessageCircle,
  RefreshCw,
  Send,
  UserCheck,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { requestConfirm } from '../../stores/useConfirmStore';
import {
  CommunicationPartyType,
  Conversation,
  Customer,
  Order,
  PurchaseOrder,
  Supplier,
  WaIntentCategory,
  WhatsAppProviderId,
} from '../../types/domain';
import {
  buildBuyerInvoiceMessage,
  buildBuyerOrderStatusMessage,
  buildBuyerStockStatusMessage,
  buildSupplierPoDispatchMessage,
  buildSupplierProcessStatusMessage,
  buildSupplierStockInquiryMessage,
  buildSupplierStockSyncMessage,
  buildWhatsAppCloudTemplatePayload,
  DEFAULT_COMMUNICATION_CONFIG,
  normalizeIndonesianPhone,
  WA_INTENT_OPTIONS,
} from '../../utils/communicationTemplates';
import { formatDateID, formatIDR } from '../../utils/formatters';
import { Button, Modal } from '../ui/Primitives';

export interface WhatsAppQuickLaunchContext {
  partyType: CommunicationPartyType;
  partyId: string;
  partyName: string;
  phone: string;
  intent: WaIntentCategory;
  orderId?: string;
  poId?: string;
  initialMessage?: string;
  markWaVerification?: 'COD_CONFIRM' | 'SUPPLIER_STOCK';
}

interface WhatsAppQuickModalProps {
  open: boolean;
  onClose: () => void;
  context: WhatsAppQuickLaunchContext | null;
}

export function WhatsAppQuickModal({
  open,
  onClose,
  context,
}: WhatsAppQuickModalProps) {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const businesses = useAppStore((s) => s.businesses);
  const orders = useAppStore((s) => s.orders);
  const customers = useAppStore((s) => s.customers);
  const suppliers = useAppStore((s) => s.suppliers);
  const products = useAppStore((s) => s.products);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const conversations = useAppStore((s) => s.conversations);
  const player = useAppStore((s) => s.player);
  const communicationConfig =
    useAppStore((s) => s.communicationConfig) || DEFAULT_COMMUNICATION_CONFIG;
  const sendCommunicationMessage = useAppStore((s) => s.sendCommunicationMessage);
  const simulateOrIngestInboundMessage = useAppStore(
    (s) => s.simulateOrIngestInboundMessage
  );
  const syncInboundWebhooks = useAppStore((s) => s.syncInboundWebhooks);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const activeBiz = businesses.find((b) => b.id === activeBusinessId) || businesses[0];
  const businessName = activeBiz?.name || 'Nusantara Living Co.';

  const [intent, setIntent] = useState<WaIntentCategory>('UMUM');
  const [provider, setProvider] = useState<WhatsAppProviderId>(
    communicationConfig.activeWhatsappProvider || 'fonnte'
  );
  const [phone, setPhone] = useState('');
  const [messageText, setMessageText] = useState('');
  const [stockNote, setStockNote] = useState('Ready Stok & Siap Kirim');
  const [sending, setSending] = useState(false);

  const [activeTab, setActiveTab] = useState<'OUTBOUND' | 'INBOUND'>('OUTBOUND');
  const [inboundReplyText, setInboundReplyText] = useState('');
  const [recordingReply, setRecordingReply] = useState(false);
  const [syncingWebhook, setSyncingWebhook] = useState(false);

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const order: Order | undefined = useMemo(
    () => (context?.orderId ? orders.find((o) => o.id === context.orderId) : undefined),
    [orders, context?.orderId]
  );

  const po: PurchaseOrder | undefined = useMemo(
    () => (context?.poId ? purchaseOrders.find((p) => p.id === context.poId) : undefined),
    [purchaseOrders, context?.poId]
  );

  const customer: Customer | undefined = useMemo(
    () =>
      context?.partyType === 'CUSTOMER'
        ? customers.find((c) => c.id === context.partyId)
        : order
          ? customers.find((c) => c.id === order.customerId)
          : undefined,
    [customers, context, order]
  );

  const supplier: Supplier | undefined = useMemo(
    () =>
      context?.partyType === 'SUPPLIER'
        ? suppliers.find((s) => s.id === context.partyId)
        : order?.items[0]?.supplierId
          ? suppliers.find((s) => s.id === order.items[0].supplierId)
          : undefined,
    [suppliers, context, order]
  );

  const product = useMemo(() => {
    const prodId =
      order?.items[0]?.productId ||
      products.find((p) => p.businessId === activeBusinessId)?.id;
    return products.find((p) => p.id === prodId);
  }, [products, order, activeBusinessId]);

  const matchedConversation: Conversation | undefined = useMemo(() => {
    if (!context) return undefined;
    const targetPhone = normalizeIndonesianPhone(
      phone || context.phone,
      communicationConfig.defaultCountryCode || '62'
    );
    return conversations.find((c) => {
      if (c.businessId !== activeBusinessId || c.channel !== 'WhatsApp') return false;
      if ((c.partyType || 'CUSTOMER') !== context.partyType) return false;
      if (context.partyType === 'CUSTOMER') {
        if (c.customerId && c.customerId === context.partyId) return true;
      } else if (c.supplierId && c.supplierId === context.partyId) {
        return true;
      }
      return Boolean(targetPhone && normalizeIndonesianPhone(c.phone || '') === targetPhone);
    });
  }, [
    conversations,
    context,
    activeBusinessId,
    phone,
    communicationConfig.defaultCountryCode,
  ]);

  const threadMessages = useMemo(() => {
    if (!matchedConversation || !context) return [];
    const targetParty = context.partyType;
    return matchedConversation.messages.filter(
      (m) => m.sender === 'AGENT' || m.sender === targetParty
    );
  }, [matchedConversation, context]);

  const replyStatus = useMemo(() => {
    if (!context) {
      return {
        state: 'NOT_SENT' as const,
        outboundAt: undefined as string | undefined,
        replyAt: undefined as string | undefined,
      };
    }
    const orderNum = order?.orderNumber;
    const relevantMsgs = threadMessages.filter(
      (m) => !orderNum || !m.relatedOrderNumber || m.relatedOrderNumber === orderNum
    );
    const lastOutbound = [...relevantMsgs]
      .reverse()
      .find((m) => m.sender === 'AGENT' && !m.handledByAi);
    if (!lastOutbound) {
      return {
        state: 'NOT_SENT' as const,
        outboundAt: undefined,
        replyAt: undefined,
      };
    }
    const lastReply = [...relevantMsgs]
      .reverse()
      .find(
        (m) => m.sender === context.partyType && m.timestamp >= lastOutbound.timestamp
      );
    if (lastReply) {
      return {
        state: 'REPLIED' as const,
        outboundAt: lastOutbound.timestamp,
        replyAt: lastReply.timestamp,
      };
    }
    return {
      state: 'WAITING_REPLY' as const,
      outboundAt: lastOutbound.timestamp,
      replyAt: undefined,
    };
  }, [threadMessages, context, order?.orderNumber]);

  const buildDraftForIntent = (
    targetIntent: WaIntentCategory,
    stockStatusLabel: string
  ): string => {
    if (!context) return '';
    if (targetIntent === 'KIRIM_INVOICE' && order) {
      return buildBuyerInvoiceMessage({ businessName, order, customer });
    }
    if (targetIntent === 'KIRIM_STATUS_PESANAN' && order) {
      return buildBuyerOrderStatusMessage({ businessName, order });
    }
    if (targetIntent === 'KIRIM_STATUS_STOK') {
      if (context.partyType === 'SUPPLIER' && supplier) {
        return buildSupplierStockSyncMessage({
          businessName,
          supplier,
          product,
        });
      }
      return buildBuyerStockStatusMessage({
        businessName,
        customerName: context.partyName,
        product,
        order,
      });
    }
    if (targetIntent === 'TANYA_STOK' && supplier) {
      return buildSupplierStockInquiryMessage({
        businessName,
        supplier,
        order,
        product,
      });
    }
    if (
      (targetIntent === 'TANYA_STATUS_PROSES' || targetIntent === 'MINTA_RESI') &&
      supplier
    ) {
      const base = buildSupplierProcessStatusMessage({
        businessName,
        supplier,
        order,
        po,
      });
      return targetIntent === 'MINTA_RESI'
        ? `${base}\n\nMohon balas dengan nomor resi kurir ${order?.shippingProvider || ''} apabila paket sudah di-pickup.`
        : base;
    }
    if (targetIntent === 'KIRIM_PO' && supplier) {
      if (po) {
        return buildSupplierPoDispatchMessage({ businessName, supplier, po, orders });
      }
      if (order) {
        return `Halo ${supplier.contactPerson || supplier.name}, mohon diproses pesanan dropship ${order.orderNumber} (${order.items
          .map((i) => `${i.productName} x${i.quantity}`)
          .join(', ')}) tujuan ${order.customerName} - ${order.shippingAddress} via ${order.shippingProvider}. Pengirim atas nama ${businessName}. Mohon balas konfirmasi jika PO diterima. Terima kasih.`;
      }
    }
    if (targetIntent === 'KONFIRMASI_COD' && order) {
      return `Halo Kak ${order.customerName}, kami dari ${businessName} ingin mengonfirmasi pesanan COD ${order.orderNumber} senilai ${formatIDR(
        order.totalOrderValue
      )} tujuan ${order.shippingAddress} via ${order.shippingProvider}. Mohon balas "SIAP TERIMA" beserta patokan rumah agar paket segera kami proses ya kak.`;
    }
    if (targetIntent === 'MINTA_BUKTI_BAYAR' && order) {
      return `Halo Kak ${order.customerName}, pesanan ${order.orderNumber} senilai ${formatIDR(
        order.totalOrderValue
      )} masih menunggu verifikasi pembayaran. Mohon kirimkan bukti transfer pada chat ini agar pesanan segera kami lanjutkan ke gudang ya kak.`;
    }
    return (
      context.initialMessage ||
      `Halo ${context.partyName}, kami dari tim operasional ${businessName} ingin mengonfirmasi ${stockStatusLabel}.`
    );
  };

  useEffect(() => {
    if (!open || !context) return;
    setIntent(context.intent);
    setProvider(communicationConfig.activeWhatsappProvider || 'fonnte');
    setPhone(
      normalizeIndonesianPhone(context.phone, communicationConfig.defaultCountryCode || '62')
    );
    setMessageText(context.initialMessage || buildDraftForIntent(context.intent, stockNote));
    setInboundReplyText('');
    setActiveTab('OUTBOUND');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, context]);

  useEffect(() => {
    if (open && threadEndRef.current) {
      threadEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, threadMessages.length]);

  const intentOptions = useMemo(() => {
    if (!context) return WA_INTENT_OPTIONS;
    return WA_INTENT_OPTIONS.filter(
      (opt) => opt.party === context.partyType || opt.party === 'BOTH'
    );
  }, [context]);

  const quickInboundSuggestions = useMemo(() => {
    if (!context) return [];
    const prodName = product?.name || order?.items[0]?.productName || 'produk pesanan';
    const qty = order?.items.reduce((sum, i) => sum + i.quantity, 0) || 1;
    if (context.partyType === 'SUPPLIER') {
      return [
        {
          label: 'Stok Ready',
          text: `Halo Admin, stok ${prodName} READY 25 pcs dan siap kirim hari ini.`,
        },
        {
          label: 'PO Diterima & Antrean Packing',
          text: `Siap Admin, PO ${po?.poNumber || order?.orderNumber || ''} sudah kami terima dan masuk jadwal packing gudang hari ini.`,
        },
        {
          label: 'Packing & QC Selesai',
          text: `Pesanan ${order?.orderNumber || ''} (${qty} pcs) sudah selesai QC dan sedang dikemas white-label untuk pickup kurir.`,
        },
        {
          label: 'Kirim Nomor Resi',
          text: `Paket ${order?.orderNumber || ''} sudah pickup ${order?.shippingProvider || 'JNE'}. Nomor Resi: JNE882910023.`,
        },
      ];
    }
    if (intent === 'KONFIRMASI_COD') {
      return [
        {
          label: 'Pembeli Siap Terima COD',
          text: `SIAP TERIMA kak, alamat sudah sesuai. Patokan rumah pagar hitam sebelah minimarket.`,
        },
        {
          label: 'Klarifikasi Data Sesuai',
          text: `Betul kak, pesanan ${order?.orderNumber || ''} memang saya pesan sendiri dan data penerima sudah sesuai.`,
        },
      ];
    }
    if (intent === 'KIRIM_INVOICE' || intent === 'MINTA_BUKTI_BAYAR') {
      return [
        {
          label: 'Sudah Transfer + Bukti',
          text: `Sudah saya transfer untuk pesanan ${order?.orderNumber || ''} ya kak, bukti transfer terlampir.`,
        },
        {
          label: 'Invoice Diterima OK',
          text: `Terima kasih kak, invoice ${order?.orderNumber || ''} sudah saya terima dan sesuai.`,
        },
      ];
    }
    if (order?.fulfillmentStatus === 'DELIVERED') {
      return [
        {
          label: 'Paket Diterima Baik',
          text: `Paket ${order?.orderNumber || ''} sudah saya terima dengan baik dan lengkap, terima kasih kak!`,
        },
      ];
    }
    return [
      {
        label: 'Konfirmasi OK',
        text: `Siap kak, informasi pesanan ${order?.orderNumber || ''} sudah diterima dan sesuai. Ditunggu ya!`,
      },
      {
        label: 'Tertarik Repeat Order',
        text: `Terima kasih infonya kak, stoknya bagus — nanti kabari kalau ada promo paket lagi ya.`,
      },
    ];
  }, [context, intent, order, po?.poNumber, product?.name]);

  const cloudPreview = useMemo(() => {
    if (!context) return null;
    const params = [
      context.partyName,
      order?.orderNumber || po?.poNumber || '-',
      order ? formatIDR(order.totalOrderValue) : stockNote,
    ];
    const payload = buildWhatsAppCloudTemplatePayload({
      recipientPhone: phone,
      intent,
      config: communicationConfig,
      parameters: params,
    });
    const tpl = payload.template as
      | { name?: string; language?: { code?: string } }
      | undefined;
    return {
      templateName: tpl?.name || 'dropship_operational_update',
      languageCode: tpl?.language?.code || 'id',
      variables: params,
    };
  }, [context, phone, intent, communicationConfig, order, po, stockNote]);

  if (!context) return null;

  const partyLabel = context.partyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli';

  const isSupplierStockInquiry =
    Boolean(order) && context.partyType === 'SUPPLIER' && intent === 'TANYA_STOK';

  const canCodConfirmWait =
    Boolean(order) &&
    context.partyType === 'CUSTOMER' &&
    order?.paymentMethod === 'COD' &&
    intent === 'KONFIRMASI_COD';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedText = messageText.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedText || !trimmedPhone) return;
    const providerLabel =
      provider === 'openwa'
        ? 'OpenWA Gateway (Self-Hosted)'
        : provider === 'fonnte'
          ? 'Fonnte WA Gateway'
          : 'WhatsApp Cloud API';
    requestConfirm({
      title: `Kirim Pesan WhatsApp ke ${context.partyName}?`,
      message: `Pesan akan dikirim ke nomor ${trimmedPhone} melalui ${providerLabel} dan status langkah akan menunggu balasan konfirmasi ${partyLabel.toLowerCase()}.`,
      confirmLabel: 'Ya, Kirim Pesan',
      onConfirm: async () => {
        setSending(true);
        try {
          await sendCommunicationMessage({
            partyType: context.partyType,
            partyId: context.partyId,
            partyName: context.partyName,
            phone: trimmedPhone,
            intent,
            text: trimmedText,
            channel: 'whatsapp',
            provider,
            conversationId: matchedConversation?.id,
            orderId: context.orderId,
            poId: context.poId,
            templateName: cloudPreview?.templateName,
            templateVariables: cloudPreview?.variables,
            markWaVerification: context.markWaVerification,
            preserveSelectedConversation: true,
          });
          setActiveTab('INBOUND');
        } finally {
          setSending(false);
        }
      },
    });
  };

  const handleRecordInboundReply = (replyBody?: string) => {
    const textToIngest = (replyBody ?? inboundReplyText).trim();
    if (!textToIngest) return;
    const trimmedPhone = phone.trim() || context.phone;
    requestConfirm({
      title: `Catat Balasan Konfirmasi dari ${context.partyName}?`,
      message: `Balasan WhatsApp "${textToIngest.slice(0, 90)}" akan dimasukkan ke chat khusus Admin ↔ ${context.partyName} dan membuka kunci proses langkah terkait.`,
      confirmLabel: 'Ya, Catat Balasan',
      onConfirm: async () => {
        setRecordingReply(true);
        try {
          await simulateOrIngestInboundMessage({
            partyType: context.partyType,
            partyId: context.partyId,
            conversationId: matchedConversation?.id,
            senderName: context.partyName,
            phone: trimmedPhone,
            text: textToIngest,
            orderId: context.orderId,
            intent,
            provider,
            preserveSelectedConversation: true,
          });
          setInboundReplyText('');
        } finally {
          setRecordingReply(false);
        }
      },
    });
  };

  const handleSyncWebhook = async () => {
    setSyncingWebhook(true);
    try {
      await syncInboundWebhooks();
    } finally {
      setSyncingWebhook(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Chat WhatsApp Khusus: ${player.ownerName} (Admin) ↔ ${context.partyName} (${partyLabel})`}
      subtitle={`${phone || context.phone}${order ? ` · ${order.orderNumber}` : ''}${po ? ` · ${po.poNumber}` : ''}`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-3.5 text-xs" data-testid="wa-quick-modal">
        {/* Live Reply Confirmation Banner */}
        <div
          data-testid="wa-modal-reply-status-banner"
          className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
            replyStatus.state === 'REPLIED'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : replyStatus.state === 'WAITING_REPLY'
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {replyStatus.state === 'REPLIED' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
            ) : replyStatus.state === 'WAITING_REPLY' ? (
              <Clock className="w-4 h-4 shrink-0 text-amber-500" />
            ) : (
              <MessageCircle className="w-4 h-4 shrink-0 text-blue-500" />
            )}
            <span>
              {replyStatus.state === 'REPLIED'
                ? `Balasan konfirmasi ${partyLabel.toLowerCase()} sudah diterima (${formatDateID(replyStatus.replyAt || '', true)}).`
                : replyStatus.state === 'WAITING_REPLY'
                  ? `Menunggu balasan konfirmasi ${partyLabel.toLowerCase()} sebelum langkah ini dapat lanjut ke langkah berikutnya.`
                  : `Kirim pesan WhatsApp ke ${context.partyName}, lalu tunggu balasan konfirmasinya di ruang chat ini.`}
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={syncingWebhook}
            onClick={handleSyncWebhook}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingWebhook ? 'animate-spin' : ''}`} />
            <span>{syncingWebhook ? 'Menyinkron...' : 'Sinkron Webhook Masuk'}</span>
          </Button>
        </div>

        {/* Dedicated 1-on-1 Chat Thread between Admin and Target Party */}
        <div
          data-testid="wa-modal-chat-thread"
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2 max-h-64 overflow-y-auto"
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400 pb-1.5 border-b border-slate-200/80 dark:border-slate-800">
            <span>
              Riwayat Chat 1-on-1 · {player.ownerName} (Admin) &harr; {context.partyName}
            </span>
            <span className="font-mono text-[10px]">{threadMessages.length} pesan</span>
          </div>

          {threadMessages.length === 0 ? (
            <div className="py-6 text-center text-slate-500 dark:text-slate-400 text-[11px]">
              Belum ada riwayat chat WhatsApp dengan {context.partyName}. Kirim pesan pertama di bawah ini.
            </div>
          ) : (
            <div className="space-y-2">
              {threadMessages.map((msg) => {
                const isAgent = msg.sender === 'AGENT';
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isAgent ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-lg px-3 py-2 border space-y-1 ${
                        isAgent
                          ? 'bg-blue-600 text-white border-blue-700'
                          : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div
                        className={`flex flex-wrap items-center gap-1.5 text-[10px] ${
                          isAgent
                            ? 'text-blue-100'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <span className="font-semibold">
                          {isAgent
                            ? msg.handledByAi
                              ? 'Agen AI (Admin)'
                              : msg.senderName || 'Admin'
                            : `${msg.senderName || context.partyName} (${partyLabel})`}
                        </span>
                        {msg.intent && (
                          <span className="font-mono opacity-85">· {msg.intent}</span>
                        )}
                        {msg.relatedOrderNumber && (
                          <span className="font-mono opacity-85">
                            · {msg.relatedOrderNumber}
                          </span>
                        )}
                      </div>
                      <div className="text-xs whitespace-pre-wrap leading-relaxed">
                        {msg.isDeleted ? (
                          <span className="inline-flex items-center gap-1 italic opacity-80">
                            <Ban className="w-3 h-3" />
                            <span>Pesan ini telah dihapus</span>
                          </span>
                        ) : (
                          <>
                            {msg.text}
                            {msg.isEdited && (
                              <span className="ml-1 text-[10px] italic opacity-75">(diedit)</span>
                            )}
                          </>
                        )}
                      </div>
                      {msg.reactions && msg.reactions.length > 0 && !msg.isDeleted && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {msg.reactions.map((r, rIdx) => (
                            <span
                              key={`${r.sender}-${rIdx}`}
                              className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/90 text-slate-800 border border-slate-200/70"
                            >
                              {r.emoji}
                            </span>
                          ))}
                        </div>
                      )}
                      <div
                        className={`text-[10px] font-mono flex items-center justify-end gap-1 ${
                          isAgent
                            ? 'text-blue-100/90'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        <span>{formatDateID(msg.timestamp, true)}</span>
                        {isAgent && !msg.isDeleted && (
                          <span className="inline-flex items-center gap-0.5">
                            {msg.deliveryStatus === 'READ' || msg.deliveryStatus === 'PLAYED' ? (
                              <CheckCheck className="w-3.5 h-3.5 text-sky-300" />
                            ) : msg.deliveryStatus === 'DELIVERED' ? (
                              <CheckCheck className="w-3.5 h-3.5 opacity-80" />
                            ) : (
                              <Check className="w-3.5 h-3.5 opacity-80" />
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={threadEndRef} />
            </div>
          )}
        </div>

        {/* Mode Switcher: Outbound Admin Composer vs Inbound Reply Panel */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab('OUTBOUND')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'OUTBOUND'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Kirim Pesan (Admin)</span>
          </button>
          <button
            type="button"
            data-testid="wa-modal-tab-inbound"
            onClick={() => setActiveTab('INBOUND')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'INBOUND'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Balasan Masuk ({partyLabel})</span>
          </button>
        </div>

        {activeTab === 'OUTBOUND' ? (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="wa-modal-intent"
                  className="block font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  Keperluan Pesan
                </label>
                <select
                  id="wa-modal-intent"
                  value={intent}
                  onChange={(e) => {
                    const nextIntent = e.target.value as WaIntentCategory;
                    setIntent(nextIntent);
                    setMessageText(buildDraftForIntent(nextIntent, stockNote));
                  }}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  {intentOptions.map((opt) => (
                    <option key={opt.intent} value={opt.intent}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="wa-modal-provider"
                  className="block font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  Provider Gateway
                </label>
                <select
                  id="wa-modal-provider"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as WhatsAppProviderId)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="fonnte">Fonnte WA Gateway</option>
                  <option value="openwa">OpenWA Gateway (Self-Hosted Realtime)</option>
                  <option value="whatsapp_cloud_api">
                    WhatsApp Business Cloud API (Meta Ready)
                  </option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="wa-modal-phone"
                  className="block font-medium text-slate-600 dark:text-slate-300 mb-1"
                >
                  Nomor WhatsApp (62...)
                </label>
                <input
                  id="wa-modal-phone"
                  type="text"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="62812xxxxxxxx"
                  className="w-full px-2.5 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
            </div>

            {intent === 'KIRIM_STATUS_STOK' && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-500">Isi cepat status stok:</span>
                {[
                  'Ready Stok & Siap Kirim',
                  'Stok Terbatas (Sisa < 5)',
                  'Pre-Order 2 Hari Kerja',
                  'Stok Kosong Sementara',
                ].map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => {
                      setStockNote(lbl);
                      setMessageText(buildDraftForIntent('KIRIM_STATUS_STOK', lbl));
                    }}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-blue-500 cursor-pointer whitespace-nowrap"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="wa-modal-text"
                  className="font-medium text-slate-600 dark:text-slate-300"
                >
                  Isi Pesan WhatsApp Admin
                </label>
                <button
                  type="button"
                  onClick={() => setMessageText(buildDraftForIntent(intent, stockNote))}
                  className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Muat Ulang Template
                </button>
              </div>
              <textarea
                id="wa-modal-text"
                rows={4}
                required
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                className="w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 leading-relaxed"
              />
            </div>

            {provider === 'whatsapp_cloud_api' && cloudPreview && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  Pemetaan Template Resmi Meta WhatsApp Business Cloud API
                </div>
                <div className="font-mono text-[11px] text-slate-500">
                  template: {cloudPreview.templateName} · lang: {cloudPreview.languageCode}{' '}
                  · params: {cloudPreview.variables.join(' | ')}
                </div>
              </div>
            )}

            {(isSupplierStockInquiry || canCodConfirmWait) && (
              <div className="p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/30 space-y-1">
                <div className="font-semibold text-blue-700 dark:text-blue-300">
                  {isSupplierStockInquiry
                    ? 'Wajib Menunggu Balasan Stok Supplier'
                    : 'Wajib Menunggu Balasan Konfirmasi "SIAP TERIMA" Pembeli'}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  {isSupplierStockInquiry
                    ? 'Setelah pesan terkirim, langkah verifikasi stok akan menunggu balasan supplier di chat ini sebelum dinyatakan selesai.'
                    : 'Setelah pesan terkirim, verifikasi COD tidak langsung sah—langkah akan menunggu balasan konfirmasi pembeli pada chat ini.'}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button type="submit" size="sm" disabled={sending || !messageText.trim()}>
                <Send className="w-3.5 h-3.5" />
                <span>
                  {sending
                    ? 'Mengirim...'
                    : provider === 'openwa'
                      ? 'Kirim via OpenWA'
                      : provider === 'fonnte'
                        ? 'Kirim via Fonnte WA'
                        : 'Kirim via WA Cloud API'}
                </span>
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-3" data-testid="wa-modal-inbound-panel">
            {quickInboundSuggestions.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Template cepat isi balasan {partyLabel.toLowerCase()}:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {quickInboundSuggestions.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setInboundReplyText(chip.text)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-emerald-500 text-[11px] cursor-pointer"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="wa-modal-inbound-text"
                className="block font-medium text-slate-600 dark:text-slate-300 mb-1"
              >
                Teks Balasan Masuk dari {context.partyName} ({partyLabel})
              </label>
              <textarea
                id="wa-modal-inbound-text"
                rows={3}
                value={inboundReplyText}
                onChange={(e) => setInboundReplyText(e.target.value)}
                placeholder={`Tempel / ketik balasan WA dari ${context.partyName} untuk mencatat konfirmasi...`}
                className="w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                data-testid="wa-modal-record-inbound-btn"
                disabled={recordingReply || !inboundReplyText.trim()}
                onClick={() => handleRecordInboundReply()}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>
                  {recordingReply
                    ? 'Memproses...'
                    : `Terima / Catat Balasan ${partyLabel}`}
                </span>
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              onClose();
              setActivePage('inbox');
            }}
            className="inline-flex items-center gap-1.5 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Buka di Pusat Komunikasi</span>
          </button>

          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
}
