import { StateCreator } from 'zustand';
import {
  Campaign,
  ContentCalendarItem,
  CreateOrderLineInput,
  FinanceTransaction,
  MarketingApiLog,
  MarketingApiProviderId,
  MarketplaceOrderQueueItem,
  MarketplaceSkuMapping,
  MarketplaceSyncLog,
  SalesChannel,
} from '../../types/domain';
import { apiFetch } from '../../utils/apiAuthFetch';
import { normalizeIndonesianPhone } from '../../utils/communicationTemplates';
import {
  createRemoteMarketingCampaignApi,
  fetchMarketingStatuses,
  mapChannelToMarketingProvider,
  mapSocialPlatformToMarketingProvider,
  mutateRemoteMarketingCampaignApi,
  publishSocialContentViaApi,
  syncMarketingMetricsApi,
} from '../../utils/marketingApiClient';
import { MARKETPLACE_PROVIDER_META, matchMarketplaceOrderItems } from '../../utils/marketplaceSync';
import { persistSlice } from './helpers';
import { AppStore } from './types';

export type MarketplaceMarketingSlice = Pick<
  AppStore,
  | 'updateChannel'
  | 'addCampaign'
  | 'toggleCampaignStatus'
  | 'addContentItem'
  | 'setMarketplaceConnections'
  | 'refreshMarketplaceStatus'
  | 'upsertMarketplaceSkuMapping'
  | 'deleteMarketplaceSkuMapping'
  | 'ingestMarketplaceOrder'
  | 'approveMarketplaceQueueOrder'
  | 'ignoreMarketplaceQueueOrder'
  | 'markOrderMarketplaceAwbSynced'
  | 'recordMarketplaceSettlements'
  | 'reconcileMarketplaceSettlementsToFinance'
  | 'appendMarketplaceSyncLog'
  | 'setMarketingConnections'
  | 'refreshMarketingStatus'
  | 'appendMarketingApiLog'
  | 'syncMarketingCampaignMetrics'
  | 'createMarketingCampaignViaApi'
  | 'mutateMarketingCampaignViaApi'
  | 'publishContentItemViaApi'
>;

export const createMarketplaceMarketingSlice: StateCreator<
  AppStore,
  [],
  [],
  MarketplaceMarketingSlice
> = (set, get) => ({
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
          c.id === id
            ? { ...c, status: c.status === 'ACTIVE' ? ('PAUSED' as const) : ('ACTIVE' as const) }
            : c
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

  setMarketplaceConnections: (connections) => set({ marketplaceConnections: connections }),

  refreshMarketplaceStatus: async () => {
    try {
      const resp = await apiFetch('/api/marketplace/status', { credentials: 'include' });
      if (!resp.ok) return get().marketplaceConnections;
      const json = (await resp.json()) as {
        connections?: AppStore['marketplaceConnections'];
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
    const settledOrderUpdates = new Map<
      string,
      { isSettled: boolean; settledAt: string; ref: string; netPayout: number }
    >();
    const promotePendingOrderIds = new Set<string>();
    let seq = state.transactions.length + 1;

    for (const st of targets) {
      const providerLabel = MARKETPLACE_PROVIDER_META[st.provider].shortLabel;
      const matchedOrder = state.orders.find(
        (o) =>
          o.businessId === bizId &&
          ((o.externalOrderId && o.externalOrderId === st.externalOrderId) ||
            (st.orderNumberHint && o.orderNumber === st.orderNumberHint))
      );

      if (matchedOrder) {
        settledOrderUpdates.set(matchedOrder.id, {
          isSettled: st.status === 'SETTLED',
          settledAt: st.settledAt || now,
          ref: st.externalOrderId,
          netPayout: st.netPayout,
        });
      }

      const existingPendingTx = matchedOrder
        ? state.transactions.find(
            (t) =>
              t.relatedOrderId === matchedOrder.id &&
              t.category === 'PENJUALAN_ORDER' &&
              t.type === 'INFLOW' &&
              t.status === 'PENDING'
          )
        : undefined;
      const existingSettledTx = matchedOrder
        ? state.transactions.find(
            (t) =>
              t.relatedOrderId === matchedOrder.id &&
              t.category === 'PENJUALAN_ORDER' &&
              t.type === 'INFLOW' &&
              t.status === 'SETTLED'
          )
        : undefined;

      if (existingPendingTx && st.status === 'SETTLED') {
        promotePendingOrderIds.add(matchedOrder!.id);
      } else if (!existingSettledTx) {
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
      }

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
      const updatedExistingTxs = s.transactions.map((t) =>
        t.relatedOrderId &&
        promotePendingOrderIds.has(t.relatedOrderId) &&
        t.category === 'PENJUALAN_ORDER' &&
        t.status === 'PENDING'
          ? { ...t, status: 'SETTLED' as const, date: now.slice(0, 10) }
          : t
      );
      const nextOrders = s.orders.map((o) => {
        const upd = settledOrderUpdates.get(o.id);
        if (!upd) return o;
        return {
          ...o,
          paymentStatus: upd.isSettled ? ('PAID' as const) : o.paymentStatus,
          settlementStatus: upd.isSettled ? ('SETTLED' as const) : ('SETTLEMENT_PENDING' as const),
          settledAt: upd.isSettled ? upd.settledAt : o.settledAt,
          settlementReference: upd.ref,
          settledAmount: upd.isSettled ? upd.netPayout : o.settledAmount,
          updatedAt: now,
        };
      });
      const next = {
        ...s,
        orders: nextOrders,
        transactions: [...dedupedTx, ...updatedExistingTxs],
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
      description: 'Omzet kotor, status settlement order, dan potongan biaya tercatat di Buku Besar.',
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
});
