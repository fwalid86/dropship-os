import { StateCreator } from 'zustand';
import {
  AiAgentExecutionLog,
  CommunicationChannelId,
  CommunicationDispatchLog,
  CommunicationPartyType,
  Conversation,
  ConversationAgentSession,
  ForwardedMessageOrigin,
  NavPage,
  Order,
  OrderOperationalActionRecord,
  OrderPaymentMethod,
  WaIntentCategory,
  WhatsAppProviderId,
} from '../../types/domain';
import {
  AiChatClassificationResult,
  buildCustomerDataPromptReply,
  classifyInboundMessageDeterministic,
  DEFAULT_AI_CHAT_AGENT_CONFIG,
  ExtractedOrderDraft,
  isConversationAiActive,
} from '../../utils/aiChatAgent';
import { apiFetch } from '../../utils/apiAuthFetch';
import { buildForwardedMessageText } from '../../utils/chatForwarding';
import {
  buildBuyerInvoiceMessage,
  DEFAULT_COMMUNICATION_CONFIG,
  normalizeIndonesianPhone,
} from '../../utils/communicationTemplates';
import {
  buildSlaWatchAlerts,
  enqueueOutboxItem,
  markOutboxAttemptResult,
  selectDueOutboxItems,
} from '../../utils/outboxEngine';
import { computeStockConfirmationExpiryIso } from '../../utils/settlementLifecycle';
import { deriveChecklistFromEvidenceMap } from '../../utils/verificationChecklist';
import { appendAuditEntry, persistSlice } from './helpers';
import { AppStore } from './types';

export type CommunicationSlice = Pick<
  AppStore,
  | 'replyConversation'
  | 'sendCommunicationMessage'
  | 'forwardConversationMessage'
  | 'simulateOrIngestInboundMessage'
  | 'syncInboundWebhooks'
  | 'applyMessageAckEvent'
  | 'applyMessageDeletedEvent'
  | 'applyMessageEditedEvent'
  | 'applyMessageReactionEvent'
  | 'applyConversationPresenceEvent'
  | 'applyOpenWaSessionEvent'
  | 'markConversationRead'
  | 'editConversationMessage'
  | 'deleteConversationMessage'
  | 'reactConversationMessage'
  | 'sendConversationTyping'
  | 'startOrOpenPartyConversation'
  | 'updateCommunicationConfig'
  | 'updateAiAgentConfig'
  | 'toggleAiAgentGlobal'
  | 'toggleConversationAi'
  | 'updateConversationMeta'
  | 'enqueueOutboxMessage'
  | 'processOutboxQueue'
  | 'retryOutboxItem'
  | 'runSlaWatcherSweep'
>;

export const createCommunicationSlice: StateCreator<
  AppStore,
  [],
  [],
  CommunicationSlice
> = (set, get) => ({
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
      const resp = await apiFetch('/api/communication/send', {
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

    if (!ok) {
      const idempKey = `WA_RETRY:${input.intent}:${input.partyId}:${input.orderId || input.poId || Date.now()}`;
      set((s) => {
        const enq = enqueueOutboxItem(s.outboxQueue || [], {
          businessId: s.activeBusinessId,
          idempotencyKey: idempKey,
          eventType:
            input.intent === 'KIRIM_INVOICE'
              ? 'ORDER_CREATED_WA'
              : input.intent === 'KIRIM_PO'
                ? 'PO_CREATED_WA'
                : input.intent === 'KIRIM_STATUS_PESANAN'
                  ? 'ORDER_SHIPPED_WA'
                  : 'CUSTOM_WA',
          channel,
          provider,
          partyType: input.partyType,
          partyId: input.partyId,
          partyName: input.partyName,
          recipientPhone: normalizedPhone,
          message: input.text,
          intent: input.intent,
          relatedOrderId: order?.id,
          relatedPoId: input.poId,
          nowIso: now,
        });
        const marked = markOutboxAttemptResult(enq.queue, enq.item.id, {
          ok: false,
          error: errorReason || 'Pengiriman gateway gagal',
          nowIso: now,
        });
        const next = {
          ...s,
          outboxQueue: marked.queue,
        };
        persistSlice(next);
        return next;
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
        const resp = await apiFetch('/api/ai/agent-process', {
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
            stockConfirmedExpiresAt: stockWasVerifiedByAi
              ? computeStockConfirmationExpiryIso(aiTime)
              : o.stockConfirmedExpiresAt,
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
                      stockConfirmedExpiresAt: computeStockConfirmationExpiryIso(aiTime),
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
      apiFetch('/api/communication/send', {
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
      const resp = await apiFetch('/api/communication/inbound');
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
        const evResp = await apiFetch('/api/communication/events');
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
      await apiFetch('/api/communication/openwa/read', {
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
      const resp = await apiFetch('/api/communication/openwa/edit', {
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
      const resp = await apiFetch('/api/communication/openwa/delete', {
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
      const resp = await apiFetch('/api/communication/openwa/react', {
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
      await apiFetch('/api/communication/openwa/typing', {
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

  enqueueOutboxMessage: (input) => {
    const state = get();
    const res = enqueueOutboxItem(state.outboxQueue || [], {
      ...input,
      businessId: state.activeBusinessId,
    });
    if (!res.deduplicated) {
      set((s) => {
        const next = {
          ...s,
          outboxQueue: res.queue,
          auditLogs: appendAuditEntry(s, {
            actionType: 'OUTBOX_ENQUEUED',
            entityType: 'OUTBOX',
            entityId: res.item.id,
            entityLabel: `${input.partyName} · ${input.intent}`,
            summary: `Pesan antrean outbox (${input.idempotencyKey})`,
            afterValue: 'QUEUED',
          }),
        };
        persistSlice(next);
        return next;
      });
    }
    return { item: res.item, deduplicated: res.deduplicated };
  },

  processOutboxQueue: async () => {
    const state = get();
    const nowIso = new Date().toISOString();
    const due = selectDueOutboxItems(state.outboxQueue || [], state.activeBusinessId, nowIso);
    let sent = 0;
    let failed = 0;
    let deadLetter = 0;

    for (const item of due) {
      const dispatch = await get().sendCommunicationMessage({
        partyType: item.partyType,
        partyId: item.partyId,
        partyName: item.partyName,
        phone: item.recipientPhone,
        intent: item.intent,
        text: item.message,
        channel: item.channel,
        provider: item.provider,
        orderId: item.relatedOrderId,
        poId: item.relatedPoId,
        suppressToast: true,
        preserveSelectedConversation: true,
      });

      const attemptNow = new Date().toISOString();
      set((s) => {
        const res = markOutboxAttemptResult(s.outboxQueue || [], item.id, {
          ok: dispatch.ok,
          error: dispatch.ok ? undefined : 'Gagal kirim saat pemrosesan antrean',
          nowIso: attemptNow,
        });
        if (res.updatedItem?.status === 'SENT') sent += 1;
        else if (res.updatedItem?.status === 'DEAD_LETTER') deadLetter += 1;
        else failed += 1;

        const next = {
          ...s,
          outboxQueue: res.queue,
          auditLogs: appendAuditEntry(s, {
            actionType: `OUTBOX_${res.updatedItem?.status || 'ATTEMPT'}`,
            entityType: 'OUTBOX',
            entityId: item.id,
            entityLabel: `${item.partyName} · ${item.intent}`,
            summary: dispatch.ok
              ? `Outbox terkirim ke ${item.partyName} (${dispatch.mode})`
              : `Outbox gagal (percobaan ${res.updatedItem?.attempts}/${item.maxAttempts})`,
            afterValue: res.updatedItem?.status,
            timestamp: attemptNow,
          }),
        };
        persistSlice(next);
        return next;
      });
    }

    get().pushToast({
      title: 'Pemrosesan Antrean Outbox Selesai',
      description:
        due.length === 0
          ? 'Tidak ada pesan antrean yang jatuh tempo.'
          : `${sent} terkirim, ${failed} jadwal ulang, ${deadLetter} dead-letter.`,
      variant: deadLetter > 0 ? 'warning' : 'success',
    });

    return { sent, failed, deadLetter };
  },

  retryOutboxItem: async (outboxId) => {
    const item = (get().outboxQueue || []).find((x) => x.id === outboxId);
    if (!item) return false;
    const dispatch = await get().sendCommunicationMessage({
      partyType: item.partyType,
      partyId: item.partyId,
      partyName: item.partyName,
      phone: item.recipientPhone,
      intent: item.intent,
      text: item.message,
      channel: item.channel,
      provider: item.provider,
      orderId: item.relatedOrderId,
      poId: item.relatedPoId,
      suppressToast: true,
      preserveSelectedConversation: true,
    });
    const attemptNow = new Date().toISOString();
    set((s) => {
      const res = markOutboxAttemptResult(s.outboxQueue || [], item.id, {
        ok: dispatch.ok,
        error: dispatch.ok ? undefined : 'Retry manual gagal',
        nowIso: attemptNow,
      });
      const next = {
        ...s,
        outboxQueue: res.queue,
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: dispatch.ok ? 'Kirim Ulang Outbox Berhasil' : 'Kirim Ulang Outbox Gagal',
      description: item.partyName,
      variant: dispatch.ok ? 'success' : 'warning',
    });
    return dispatch.ok;
  },

  runSlaWatcherSweep: () => {
    const state = get();
    const nowIso = new Date().toISOString();
    const bizOrders = state.orders.filter((o) => o.businessId === state.activeBusinessId);
    const bizPos = state.purchaseOrders.filter((p) => p.businessId === state.activeBusinessId);
    const alerts = buildSlaWatchAlerts({
      orders: bizOrders,
      purchaseOrders: bizPos,
      nowIso,
    });

    const existingKeys = new Set(
      state.notifications.map((n) => `${n.module}:${n.title}`)
    );
    const freshAlerts = alerts.filter(
      (a) => !existingKeys.has(`${a.module}:${a.title}`)
    );

    if (freshAlerts.length > 0) {
      set((s) => {
        const nextNotifs = [
          ...freshAlerts.map((a, idx) => ({
            id: `notif-sla-${Date.now()}-${idx}`,
            title: a.title,
            message: a.message,
            timestamp: nowIso,
            read: false,
            module: a.module as NavPage,
          })),
          ...s.notifications,
        ].slice(0, 60);

        const next = {
          ...s,
          notifications: nextNotifs,
          auditLogs: appendAuditEntry(s, {
            actionType: 'SLA_WATCHER_SWEEP',
            entityType: 'SYSTEM',
            entityId: s.activeBusinessId,
            entityLabel: 'SLA Watcher Sweep',
            summary: `Deteksi SLA otomatis menemukan ${alerts.length} isu (${freshAlerts.length} notifikasi baru).`,
            afterValue: String(alerts.length),
            timestamp: nowIso,
          }),
        };
        persistSlice(next);
        return next;
      });
    }

    get().pushToast({
      title: `SLA Watcher: ${alerts.length} Peringatan Terdeteksi`,
      description:
        freshAlerts.length > 0
          ? `${freshAlerts.length} peringatan SLA baru ditambahkan ke notifikasi.`
          : 'Semua pelanggaran SLA saat ini sudah tercatat.',
      variant: alerts.length > 0 ? 'warning' : 'success',
    });

    return alerts.length;
  },
});
