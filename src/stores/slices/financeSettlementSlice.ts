import { StateCreator } from 'zustand';
import { FinanceTransaction, OrderVerificationEvidence } from '../../types/domain';
import { formatIDR } from '../../utils/formatters';
import { getRolePermissions } from '../../utils/rbac';
import { calculateRtsLossSummary } from '../../utils/reconciliation';
import { formatReturnReasonCategoryLabel } from '../../utils/settlementLifecycle';
import { deriveChecklistFromEvidenceMap } from '../../utils/verificationChecklist';
import { appendAuditEntry, applyDomainEvent, persistSlice } from './helpers';
import { AppStore } from './types';

export type FinanceSettlementSlice = Pick<
  AppStore,
  | 'recordTransaction'
  | 'recordOrderRtsReturn'
  | 'settleOrderPayment'
  | 'reconcileBankMutations'
>;

export const createFinanceSettlementSlice: StateCreator<
  AppStore,
  [],
  [],
  FinanceSettlementSlice
> = (set, get) => ({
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

    const isPrivilegedApprover =
      state.activeRole === 'Owner' || state.activeRole === 'Finance Officer';
    if (input.refundAmount >= 500_000 && !isPrivilegedApprover) {
      const hasApproved = (state.approvalRequests || []).some(
        (r) =>
          r.requestType === 'REFUND_HIGH_VALUE' &&
          r.entityId === order.id &&
          r.status === 'APPROVED'
      );
      if (!hasApproved) {
        get().requestApproval({
          requestType: 'REFUND_HIGH_VALUE',
          entityId: order.id,
          entityLabel: order.orderNumber,
          reason: `Refund nilai besar (${formatIDR(input.refundAmount)}) memerlukan persetujuan Owner / Finance Officer.`,
          payload: { refundAmount: input.refundAmount, outcome: input.outcome },
        });
        get().pushToast({
          title: 'Butuh Persetujuan Owner / Finance',
          description: `Refund ${formatIDR(input.refundAmount)} pada ${order.orderNumber} masuk antrean Approval Gate.`,
          variant: 'warning',
        });
        return false;
      }
    }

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

      const reasonCategory = input.reasonCategory || 'BUYER_CANCEL_RTS';
      const reasonLabel = formatReturnReasonCategoryLabel(reasonCategory);
      const nextOrders = s.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              fulfillmentStatus: input.outcome,
              paymentStatus: input.outcome === 'REFUNDED' ? ('REFUNDED' as const) : o.paymentStatus,
              settlementStatus:
                input.outcome === 'REFUNDED' ? ('NOT_DUE' as const) : ('DISPUTED' as const),
              returnReasonCategory: reasonCategory,
              returnClaimAmount: input.claimAmount ?? 0,
              returnEvidenceNote: input.evidenceRef || input.note || undefined,
              updatedAt: nowIso,
              internalNotes: `${o.internalNotes ? o.internalNotes + ' | ' : ''}[${reasonLabel}] Total beban ${formatIDR(loss.totalCashLoss)}. ${input.note || ''}`.trim(),
              statusHistory: [
                ...o.statusHistory,
                {
                  id: `osh-${Date.now()}-rts`,
                  fromStatus: o.fulfillmentStatus,
                  toStatus: input.outcome,
                  changedBy: actor,
                  note:
                    input.note ||
                    `${reasonLabel} (${input.outcome}): ongkir retur ${formatIDR(loss.returnShippingFee)}, kerusakan ${formatIDR(loss.damagedCogsLoss)}, refund ${formatIDR(loss.refundAmount)}`,
                  timestamp: nowIso,
                },
              ],
            }
          : o
      );

      const affectedSupplierIds = new Set(order.items.map((it) => it.supplierId));
      const isSupplierFault =
        reasonCategory === 'SUPPLIER_ERROR' || reasonCategory === 'PRODUCT_DEFECT';
      const nextSuppliers = isSupplierFault
        ? s.suppliers.map((sup) =>
            affectedSupplierIds.has(sup.id)
              ? { ...sup, complaintsCount: sup.complaintsCount + 1 }
              : sup
          )
        : s.suppliers;

      const nextCustomers = s.customers.map((c) =>
        c.id === order.customerId
          ? {
              ...c,
              segment: c.segment === 'NEW' ? ('AT_RISK' as const) : c.segment,
              notes: [
                {
                  id: `cn-${Date.now()}-rts`,
                  author: actor,
                  content: `Paket ${order.orderNumber} ${input.outcome} (${reasonLabel}). Beban kerugian ${formatIDR(loss.totalCashLoss)}.`,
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
        suppliers: nextSuppliers,
        customers: nextCustomers,
        shipments: nextShipments,
        transactions: nextTxs,
        auditLogs: appendAuditEntry(s, {
          actionType: 'ORDER_RTS_RECORDED',
          entityType: 'ORDER',
          entityId: order.id,
          entityLabel: order.orderNumber,
          summary: `${reasonLabel} (${input.outcome}) · Total beban ${formatIDR(loss.totalCashLoss)}`,
          beforeValue: order.fulfillmentStatus,
          afterValue: input.outcome,
          timestamp: nowIso,
        }),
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

  settleOrderPayment: (orderId, reference, receivedAmount, note) => {
    const state = get();
    const perms = getRolePermissions(state.activeRole);
    if (!perms.canReconcileMutations && !perms.canConfirmPaymentClaim) {
      get().pushToast({
        title: 'Akses Ditolak (RBAC)',
        description: `Peran "${state.activeRole}" tidak diizinkan mengesahkan pencairan settlement dana.`,
        variant: 'error',
      });
      return false;
    }

    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;
    const nowIso = new Date().toISOString();
    const actor = state.activeOperatorName || state.player.ownerName;
    const settledNominal = Math.max(0, Math.round(receivedAmount ?? order.totalOrderValue));
    const refText = reference.trim() || `STL-${order.orderNumber.slice(-6)}`;

    set((s) => {
      const nextTxs = [...s.transactions];
      const pendingIdx = nextTxs.findIndex(
        (t) =>
          t.relatedOrderId === orderId &&
          t.category === 'PENJUALAN_ORDER' &&
          t.type === 'INFLOW' &&
          t.status === 'PENDING'
      );
      const settledExists = nextTxs.some(
        (t) =>
          t.relatedOrderId === orderId &&
          t.category === 'PENJUALAN_ORDER' &&
          t.type === 'INFLOW' &&
          t.status === 'SETTLED'
      );

      if (pendingIdx >= 0) {
        nextTxs[pendingIdx] = {
          ...nextTxs[pendingIdx],
          status: 'SETTLED',
          date: nowIso.slice(0, 10),
          description: `Pencairan Settlement ${order.orderNumber} (Ref: ${refText})`,
        };
      } else if (!settledExists) {
        nextTxs.unshift({
          id: `tx-stl-${Date.now()}`,
          businessId: s.activeBusinessId,
          transactionCode: `TRX-STL-${String(nextTxs.length + 101).padStart(4, '0')}`,
          date: nowIso.slice(0, 10),
          category: 'PENJUALAN_ORDER',
          description: `Pencairan Settlement ${order.orderNumber} (Ref: ${refText})`,
          amount: settledNominal,
          type: 'INFLOW',
          relatedOrderId: order.id,
          relatedOrderNumber: order.orderNumber,
          paymentMethod: order.paymentMethod === 'MARKETPLACE_ESCROW' ? 'MARKETPLACE_ESCROW' : 'TRANSFER_BCA',
          status: 'SETTLED',
          sourceType: order.isDemoData ? 'DEMO' : 'ACTUAL',
        });
      }

      const nextOrders = s.orders.map((o) => {
        if (o.id !== orderId) return o;
        const nextEvidence: OrderVerificationEvidence = {
          ...(o.verificationEvidence || {}),
          payment: {
            key: 'payment',
            verified: true,
            method: o.paymentMethod === 'MARKETPLACE_ESCROW' ? 'AUTO_GATEWAY' : 'MANUAL_MUTATION',
            executedBy: actor,
            executedAt: nowIso,
            evidenceRef: refText,
            summary: note || `Dana settled (${formatIDR(settledNominal)})`,
          },
        };
        return {
          ...o,
          paymentStatus: 'PAID' as const,
          settlementStatus: 'SETTLED' as const,
          settledAt: nowIso,
          settlementReference: refText,
          settledAmount: settledNominal,
          paymentReference: o.paymentReference || refText,
          verificationEvidence: nextEvidence,
          verificationChecklist: deriveChecklistFromEvidenceMap(nextEvidence),
          updatedAt: nowIso,
          statusHistory: [
            ...o.statusHistory,
            {
              id: `osh-${Date.now()}-stl`,
              fromStatus: o.fulfillmentStatus,
              toStatus: o.fulfillmentStatus,
              changedBy: actor,
              note: note || `Settlement dana cair ${formatIDR(settledNominal)} (Ref: ${refText})`,
              timestamp: nowIso,
            },
          ],
          operationalLogs: [
            {
              id: `op-${Date.now()}-stl`,
              stage: o.fulfillmentStatus,
              actionCode: 'ORDER_SETTLED',
              label: 'Pencairan / Settlement Dana Disahkan',
              actor,
              timestamp: nowIso,
              detail: `${formatIDR(settledNominal)} · Ref ${refText}`,
            },
            ...(o.operationalLogs || []),
          ].slice(0, 30),
        };
      });

      const eventPatch = applyDomainEvent(s, {
        type: 'PAYMENT_RECORDED',
        title: `Settlement ${order.orderNumber} Cair`,
        description: `${formatIDR(settledNominal)} · Ref ${refText}`,
        entityId: order.id,
        xp: 20,
        eventKey: `ORDER_SETTLED:${order.id}`,
        buildingId: 'finance',
      });

      const next = {
        ...s,
        ...eventPatch,
        orders: nextOrders,
        transactions: nextTxs,
        auditLogs: appendAuditEntry(s, {
          actionType: 'ORDER_SETTLEMENT_SETTLED',
          entityType: 'ORDER',
          entityId: order.id,
          entityLabel: order.orderNumber,
          summary: note || `Dana settlement ${formatIDR(settledNominal)} cair (Ref: ${refText})`,
          beforeValue: order.settlementStatus || order.paymentStatus,
          afterValue: 'SETTLED',
          timestamp: nowIso,
        }),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Dana ${order.orderNumber} Cair (Settled)`,
      description: `${formatIDR(settledNominal)} tercatat di Buku Besar Keuangan.`,
      variant: 'success',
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

        // Promote existing PENDING receivable or insert SETTLED inflow if absent
        const pendingIdx = nextTxs.findIndex(
          (t) =>
            t.relatedOrderId === o.id &&
            t.category === 'PENJUALAN_ORDER' &&
            t.type === 'INFLOW' &&
            t.status === 'PENDING'
        );
        const hasSettledInflow = nextTxs.some(
          (t) =>
            t.relatedOrderId === o.id &&
            t.category === 'PENJUALAN_ORDER' &&
            t.type === 'INFLOW' &&
            t.status === 'SETTLED'
        );

        if (pendingIdx >= 0) {
          nextTxs[pendingIdx] = {
            ...nextTxs[pendingIdx],
            status: 'SETTLED',
            date: m.mutationDate.slice(0, 10),
            amount: m.receivedAmount,
            description: `Penerimaan ${m.mutationSource} ${o.orderNumber} (${o.customerName})`,
          };
        } else if (!hasSettledInflow) {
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
          settlementStatus: 'SETTLED' as const,
          settledAt: nowIso,
          settlementReference: `${m.mutationSource}:${m.mutationId}`,
          settledAmount: m.receivedAmount,
          paymentClaimStatus: 'ADMIN_CONFIRMED' as const,
          paymentReference: `${m.mutationSource}:${m.mutationId}`,
          paymentAdminConfirmedAt: nowIso,
          paymentAdminConfirmedBy: actor,
          verificationEvidence: nextEvidence,
          verificationChecklist: deriveChecklistFromEvidenceMap(nextEvidence),
          updatedAt: nowIso,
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
      description: 'Status bayar & settlement disahkan cair dan tercatat di Keuangan.',
      variant: 'success',
    });
    return matches.length;
  },
});
