import { StateCreator } from 'zustand';
import {
  BuildingId,
  CreateOrderLineInput,
  DomainEventType,
  NavPage,
  Order,
  OrderItem,
  OrderOperationalActionRecord,
  OrderPaymentMethod,
  OrderStatus,
  OrderVerificationEvidence,
  PaymentAutomationRunLog,
  PurchaseOrder,
  VerificationExecutionMethod,
} from '../../types/domain';
import {
  canCancelOrderAtStage,
  canRollbackOrderToStage,
  isValidOrderTransition,
  ORDER_WORKFLOW_SEQUENCE,
} from '../../utils/businessLogic';
import { formatIDR, ORDER_STATUS_META } from '../../utils/formatters';
import { hasAllSuppliersCoveredByPo } from '../../utils/multiSkuOrder';
import { getVerificationKeyForStepControl } from '../../utils/orderOperationalControl';
import { evaluateOrderPaymentCodRisk } from '../../utils/paymentCodRisk';
import {
  DEFAULT_PAYMENT_AUTOMATION_CONFIG,
  evaluateSingleOrderAutomation,
  planBatchPaymentAutomation,
} from '../../utils/paymentValidationAutomation';
import { getRolePermissions } from '../../utils/rbac';
import {
  computeInitialSettlementStatus,
  computePurchaseOrderSlaDueAt,
  computeStockConfirmationExpiryIso,
  resolveOrderSettlementTransition,
} from '../../utils/settlementLifecycle';
import {
  deriveChecklistFromEvidenceMap,
  executeOrderVerificationProcess,
} from '../../utils/verificationChecklist';
import {
  appendAuditEntry,
  applyAutomationDecisionToOrder,
  applyDomainEvent,
  persistSlice,
} from './helpers';
import { AppStore } from './types';

export type OrderProcurementSlice = Pick<
  AppStore,
  | 'createOrder'
  | 'advanceOrderStatus'
  | 'rollbackOrderStage'
  | 'cancelOrderStage'
  | 'resetOrderStageWizard'
  | 'rerunOrderStageWizard'
  | 'resetWizardStep'
  | 'rerunWizardStep'
  | 'updateOrderNotes'
  | 'updateOrderLogistics'
  | 'updateOrderRajaOngkirCheck'
  | 'switchOrderSupplier'
  | 'updateOrderMarginEconomics'
  | 'confirmOrderInvoiceSent'
  | 'confirmCustomerPaymentClaim'
  | 'syncWaybillTracking'
  | 'executeVerificationProcess'
  | 'toggleOrderVerificationCheck'
  | 'setOrderVerificationChecks'
  | 'recordOrderOperationalAction'
  | 'updateOrderPaymentValidation'
  | 'updatePaymentAutomationConfig'
  | 'runPaymentAutomationBatch'
  | 'generatePurchaseOrder'
  | 'updatePurchaseOrderStatus'
  | 'reportPurchaseOrderException'
  | 'resolvePurchaseOrderException'
  | 'markPurchaseOrderPaid'
>;

export const createOrderProcurementSlice: StateCreator<
  AppStore,
  [],
  [],
  OrderProcurementSlice
> = (set, get) => ({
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
      settlementStatus: computeInitialSettlementStatus(
        input.paymentMethod ??
          (input.paymentStatus === 'UNPAID'
            ? 'COD'
            : channel.type === 'Website'
              ? 'VIRTUAL_ACCOUNT'
              : channel.type === 'WhatsApp' || channel.type === 'Manual Sales'
                ? 'QRIS_EWALLET'
                : 'MARKETPLACE_ESCROW'),
        input.paymentStatus
      ),
      settledAt:
        input.paymentStatus === 'PAID' &&
        (input.paymentMethod ?? (channel.type === 'Website' ? 'VIRTUAL_ACCOUNT' : 'MARKETPLACE_ESCROW')) !== 'MARKETPLACE_ESCROW'
          ? now
          : undefined,
      updatedAt: now,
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
    const settlementPlan = resolveOrderSettlementTransition(order, nextStatus, now);

    set((s) => {
      const nextTxs = [...s.transactions];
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

        // Avoid double counting if inflow transaction already exists for this order
        const alreadyRecognized = nextTxs.some(
          (t) => t.relatedOrderId === order.id && t.category === 'PENJUALAN_ORDER'
        );
        if (!alreadyRecognized && (settlementPlan.shouldCreateSettledInflowTx || settlementPlan.shouldCreatePendingReceivableTx)) {
          const baseSeq = nextTxs.length + 1;
          const isPendingSettlement = settlementPlan.shouldCreatePendingReceivableTx;
          nextTxs.unshift({
            id: `tx-${Date.now()}-in`,
            businessId: s.activeBusinessId,
            transactionCode: `TRX-${String(baseSeq).padStart(4, '0')}`,
            date: now,
            category: 'PENJUALAN_ORDER',
            description: isPendingSettlement
              ? `Piutang penyelesaian ${order.orderNumber} (${order.channelType} · Menunggu Cair)`
              : `Pengakuan pendapatan ${order.orderNumber} (${order.channelType})`,
            amount: order.subtotal - order.discount,
            type: 'INFLOW',
            relatedOrderId: order.id,
            relatedOrderNumber: order.orderNumber,
            paymentMethod: order.paymentMethod === 'MARKETPLACE_ESCROW' ? 'MARKETPLACE_ESCROW' : 'TRANSFER_BCA',
            status: isPendingSettlement ? 'PENDING' : 'SETTLED',
            sourceType: order.isDemoData ? 'DEMO' : 'ACTUAL',
          });
          if (order.marketplaceFee > 0) {
            nextTxs.unshift({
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
        nextTxs.unshift({
          id: `tx-${Date.now()}-ref`,
          businessId: s.activeBusinessId,
          transactionCode: `TRX-${String(nextTxs.length + 1).padStart(4, '0')}`,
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
              paymentStatus: settlementPlan.paymentStatus,
              settlementStatus: settlementPlan.settlementStatus,
              settledAt: settlementPlan.settledAt ?? o.settledAt,
              trackingNumber: trackingNumber || o.trackingNumber,
              updatedAt: now,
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
        transactions: nextTxs,
        auditLogs: appendAuditEntry(s, {
          actionType: 'ORDER_STATUS_ADVANCED',
          entityType: 'ORDER',
          entityId: order.id,
          entityLabel: order.orderNumber,
          summary: note || `Status pesanan berubah dari ${order.fulfillmentStatus} ke ${nextStatus}`,
          beforeValue: order.fulfillmentStatus,
          afterValue: nextStatus,
          timestamp: now,
        }),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Status ${order.orderNumber} Diperbarui`,
      description:
        nextStatus === 'COMPLETED' && settlementPlan.settlementStatus === 'SETTLEMENT_PENDING'
          ? 'Status fulfillment Selesai, dana COD/escrow tetap Menunggu Pencairan (Settlement Pending).'
          : `Sekarang berstatus ${nextStatus}`,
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
          auditLogs: appendAuditEntry(s, {
            actionType: 'PAYMENT_CLAIM_APPROVED',
            entityType: 'ORDER',
            entityId: order.id,
            entityLabel: order.orderNumber,
            summary: note || `Klaim pembayaran ${order.customerName} disahkan lunas`,
            beforeValue: order.paymentStatus,
            afterValue: 'PAID',
            timestamp: nowIso,
          }),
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
            stockConfirmedExpiresAt: supStockVerified
              ? computeStockConfirmationExpiryIso(nowIso)
              : o.stockConfirmedExpiresAt,
            stockCheckSummary: supStockVerified
              ? options?.explicitSummary || 'Stok dikonfirmasi READY dari supplier.'
              : o.stockCheckSummary,
            verificationEvidence: result.verificationEvidence,
            verificationChecklist: result.verificationChecklist,
            wizardStepResets: nextResets,
            operationalLogs: nextLogs.slice(0, 30),
            updatedAt: nowIso,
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

    const isPrivilegedApprover =
      state.activeRole === 'Owner' || state.activeRole === 'Finance Officer';
    if (
      patch.codVerified &&
      target.paymentMethod === 'COD' &&
      (patch.downPaymentAmount ?? target.downPaymentAmount ?? 0) === 0 &&
      !isPrivilegedApprover
    ) {
      const targetCustomer = state.customers.find((c) => c.id === target.customerId);
      const allBusinessOrders = state.orders.filter(
        (o) => o.businessId === target.businessId && o.id !== target.id
      );
      const riskEval = evaluateOrderPaymentCodRisk({
        order: target,
        customer: targetCustomer,
        allBusinessOrders,
      });
      if (riskEval.riskLevel === 'HIGH') {
        const hasApproved = (state.approvalRequests || []).some(
          (r) =>
            r.requestType === 'COD_HIGH_RISK_RELEASE' &&
            r.entityId === target.id &&
            r.status === 'APPROVED'
        );
        if (!hasApproved) {
          get().requestApproval({
            requestType: 'COD_HIGH_RISK_RELEASE',
            entityId: target.id,
            entityLabel: target.orderNumber,
            reason: `COD risiko ${riskEval.riskLevel} (skor ${riskEval.riskScore}) tanpa DP memerlukan persetujuan Owner / Finance Officer.`,
          });
          get().pushToast({
            title: 'Butuh Persetujuan Owner / Finance',
            description: `COD risiko ${riskEval.riskLevel} tanpa DP pada ${target.orderNumber} telah diajukan ke Antrean Approval.`,
            variant: 'warning',
          });
          return;
        }
      }
    }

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
      slaDueAt: computePurchaseOrderSlaDueAt(now, supplier.avgProcessingHours),
      isPaid: false,
      createdAt: now,
      updatedAt: now,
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
        auditLogs: appendAuditEntry(s, {
          actionType: 'PO_GENERATED',
          entityType: 'PURCHASE_ORDER',
          entityId: poId,
          entityLabel: poNumber,
          summary: `PO diterbitkan ke ${supplier.name} untuk ${poItems.length} baris order`,
          afterValue: formatIDR(totalExpected),
          timestamp: now,
        }),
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
              updatedAt: now,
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
          const shipSettlement = resolveOrderSettlementTransition(o, 'SHIPPED', now);
          return {
            ...o,
            fulfillmentStatus: 'SHIPPED' as OrderStatus,
            settlementStatus: shipSettlement.settlementStatus,
            trackingNumber: trackingNumber || o.trackingNumber,
            shippingProvider: courier || o.shippingProvider,
            wizardStepResets: nextResets,
            updatedAt: now,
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
        return { ...o, wizardStepResets: nextResets, updatedAt: now };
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

  reportPurchaseOrderException: (poId, exceptionType, detail) => {
    const po = get().purchaseOrders.find((p) => p.id === poId);
    if (!po) return false;
    const nowIso = new Date().toISOString();

    set((s) => {
      const nextPos = s.purchaseOrders.map((p) => {
        if (p.id !== poId) return p;
        return {
          ...p,
          status: exceptionType,
          totalActualCost:
            exceptionType === 'PRICE_CHANGED' && typeof detail.adjustedTotalCost === 'number'
              ? Math.max(0, detail.adjustedTotalCost)
              : p.totalActualCost,
          rejectionReason:
            exceptionType === 'REJECTED_BY_SUPPLIER'
              ? detail.reason || 'Supplier menolak PO (stok habis / tidak sanggup memenuhi)'
              : p.rejectionReason,
          priceAdjustmentNote:
            exceptionType === 'PRICE_CHANGED'
              ? detail.reason || `Harga modal berubah menjadi ${formatIDR(detail.adjustedTotalCost ?? p.totalActualCost)}`
              : p.priceAdjustmentNote,
          slaDueAt:
            exceptionType === 'DELAYED' && detail.newSlaHours
              ? computePurchaseOrderSlaDueAt(nowIso, detail.newSlaHours)
              : p.slaDueAt,
          supplierFeedbackAt: nowIso,
          updatedAt: nowIso,
        };
      });

      const nextSuppliers =
        exceptionType === 'REJECTED_BY_SUPPLIER' || exceptionType === 'DELAYED'
          ? s.suppliers.map((sup) =>
              sup.id === po.supplierId
                ? {
                    ...sup,
                    complaintsCount:
                      exceptionType === 'REJECTED_BY_SUPPLIER' ? sup.complaintsCount + 1 : sup.complaintsCount,
                    lateShipmentsCount:
                      exceptionType === 'DELAYED' ? sup.lateShipmentsCount + 1 : sup.lateShipmentsCount,
                  }
                : sup
            )
          : s.suppliers;

      const notifTitle =
        exceptionType === 'REJECTED_BY_SUPPLIER'
          ? `PO ${po.poNumber} Ditolak Supplier`
          : exceptionType === 'PRICE_CHANGED'
            ? `Perubahan Harga PO ${po.poNumber}`
            : `PO ${po.poNumber} Terlambat (SLA)`;

      const next = {
        ...s,
        purchaseOrders: nextPos,
        suppliers: nextSuppliers,
        auditLogs: appendAuditEntry(s, {
          actionType: 'PO_EXCEPTION_REPORTED',
          entityType: 'PURCHASE_ORDER',
          entityId: po.id,
          entityLabel: `${po.poNumber} · ${po.supplierName}`,
          summary: `${notifTitle}: ${detail.reason || exceptionType}`,
          beforeValue: po.status,
          afterValue: exceptionType,
        }),
        notifications: [
          {
            id: `notif-${Date.now()}-poex`,
            title: notifTitle,
            message: detail.reason || `Periksa tindak lanjut PO ${po.poNumber} (${po.supplierName}).`,
            timestamp: nowIso,
            read: false,
            module: 'fulfillment' as NavPage,
          },
          ...s.notifications,
        ].slice(0, 40),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Kendala PO ${po.poNumber} Dicatat`,
      description: detail.reason || `Status PO diubah menjadi ${exceptionType}.`,
      variant: 'warning',
    });
    return true;
  },

  resolvePurchaseOrderException: (poId, resolutionNote) => {
    const po = get().purchaseOrders.find((p) => p.id === poId);
    if (!po) return false;
    const nowIso = new Date().toISOString();

    set((s) => {
      const next = {
        ...s,
        purchaseOrders: s.purchaseOrders.map((p) =>
          p.id === poId
            ? {
                ...p,
                status: 'CONFIRMED' as const,
                supplierConfirmedAt: p.supplierConfirmedAt || nowIso,
                instructions: resolutionNote
                  ? `${p.instructions} | Resolusi: ${resolutionNote}`
                  : p.instructions,
                updatedAt: nowIso,
              }
            : p
        ),
        auditLogs: appendAuditEntry(s, {
          actionType: 'PO_EXCEPTION_RESOLVED',
          entityType: 'PURCHASE_ORDER',
          entityId: po.id,
          entityLabel: `${po.poNumber} · ${po.supplierName}`,
          summary: resolutionNote
            ? `Kendala PO diselesaikan: ${resolutionNote}`
            : `Kendala PO ${po.poNumber} diselesaikan -> CONFIRMED`,
          beforeValue: po.status,
          afterValue: 'CONFIRMED',
        }),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Kendala PO ${po.poNumber} Diselesaikan`,
      description: 'Status PO kembali Dikonfirmasi Supplier.',
      variant: 'success',
    });
    return true;
  },

  markPurchaseOrderPaid: (poId) => {
    const po = get().purchaseOrders.find((p) => p.id === poId);
    if (!po || po.isPaid) return;
    const now = new Date().toISOString();

    set((s) => {
      const amount = po.totalActualCost || po.totalExpectedCost;
      const newTx = {
        id: `tx-${Date.now()}`,
        businessId: s.activeBusinessId,
        transactionCode: `TRX-${String(s.transactions.length + 1).padStart(4, '0')}`,
        date: now,
        category: 'PEMBAYARAN_SUPPLIER' as const,
        description: `Pembayaran ${po.poNumber} ke ${po.supplierName}`,
        amount,
        type: 'OUTFLOW' as const,
        relatedPoId: po.id,
        paymentMethod: 'TRANSFER_BCA' as const,
        status: 'SETTLED' as const,
        sourceType: 'ACTUAL' as const,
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
});
