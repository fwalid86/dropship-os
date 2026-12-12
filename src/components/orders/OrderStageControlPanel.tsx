import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  MessageCircle,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import {
  Customer,
  Order,
  OrderStatus,
  Product,
  PurchaseOrder,
  Supplier,
  WaIntentCategory,
} from '../../types/domain';
import { getStageOperationalControlSpec } from '../../utils/orderOperationalControl';
import { countCompletedVerificationChecks, VERIFICATION_CHECK_KEYS } from '../../utils/verificationChecklist';
import { formatDateID, ORDER_STATUS_META } from '../../utils/formatters';
import { Button } from '../ui/Primitives';
import { WhatsAppQuickLaunchContext } from '../communication/WhatsAppQuickModal';

interface OrderStageControlPanelProps {
  order: Order;
  inspectedStage: OrderStatus;
  allBusinessOrders: Order[];
  customer?: Customer;
  suppliers: Supplier[];
  products: Product[];
  purchaseOrders: PurchaseOrder[];
  onAdvanceStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    note?: string,
    trackingNumber?: string
  ) => boolean;
  onGeneratePo?: (supplierId: string, orderIds: string[]) => void;
  onOpenDetail?: (orderId: string) => void;
  onOpenInvoice?: (order: Order) => void;
  onLaunchWa: (ctx: WhatsAppQuickLaunchContext) => void;
}

export function OrderStageControlPanel({
  order,
  inspectedStage,
  allBusinessOrders,
  customer,
  suppliers,
  products,
  purchaseOrders,
  onAdvanceStatus,
  onGeneratePo,
  onOpenDetail,
  onOpenInvoice,
  onLaunchWa,
}: OrderStageControlPanelProps) {
  const executeVerificationProcess = useAppStore((s) => s.executeVerificationProcess);
  const updatePurchaseOrderStatus = useAppStore((s) => s.updatePurchaseOrderStatus);
  const [trackingDraft, setTrackingDraft] = useState(order.trackingNumber || '');
  const [courierDraft, setCourierDraft] = useState(order.shippingProvider || 'JNE Reguler');

  const primarySupplierId = order.items[0]?.supplierId;
  const supplier = suppliers.find((s) => s.id === primarySupplierId);
  const linkedPo = purchaseOrders.find((po) =>
    po.items.some((item) => item.orderId === order.id)
  );

  const spec = useMemo(
    () =>
      getStageOperationalControlSpec({
        order,
        stage: inspectedStage,
        allBusinessOrders,
        customer,
        suppliers,
        products,
        purchaseOrders,
      }),
    [order, inspectedStage, allBusinessOrders, customer, suppliers, products, purchaseOrders]
  );

  const isViewingActiveStage = inspectedStage === order.fulfillmentStatus;
  const checklistDoneCount = countCompletedVerificationChecks(order.verificationChecklist);
  const recentLogs = (order.operationalLogs || []).slice(0, 4);

  const handleQuickWaTrigger = (
    party: 'CUSTOMER' | 'SUPPLIER',
    intent: WaIntentCategory
  ) => {
    if (party === 'SUPPLIER') {
      if (!supplier) return;
      onLaunchWa({
        partyType: 'SUPPLIER',
        partyId: supplier.id,
        partyName: supplier.name,
        phone: supplier.whatsapp || supplier.phone,
        intent,
        orderId: order.id,
        poId: linkedPo?.id,
        markWaVerification: intent === 'TANYA_STOK' ? 'SUPPLIER_STOCK' : undefined,
      });
    } else {
      onLaunchWa({
        partyType: 'CUSTOMER',
        partyId: customer?.id || order.customerId,
        partyName: customer?.name || order.customerName,
        phone: customer?.whatsapp || customer?.phone || '',
        intent,
        orderId: order.id,
        markWaVerification: intent === 'KONFIRMASI_COD' ? 'COD_CONFIRM' : undefined,
      });
    }
  };

  return (
    <div
      className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
      data-testid="order-stage-control-panel"
    >
      {/* Stage Control Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-white">
              Kontrol Operasional Tahap: {spec.stageLabel}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
              PIC {spec.ownerRole}
            </span>
            <span className="text-slate-400">·</span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
              <Clock className="w-3 h-3" />
              SLA {spec.slaTarget}
            </span>
            {!isViewingActiveStage && (
              <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                · Pratinjau Tahap (Status Aktif: {ORDER_STATUS_META[order.fulfillmentStatus].label})
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {spec.controlObjective}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenInvoice && (
            <Button size="sm" variant="ghost" onClick={() => onOpenInvoice(order)}>
              <FileText className="w-3.5 h-3.5" />
              <span>Invoice</span>
            </Button>
          )}
          {onOpenDetail && (
            <Button size="sm" variant="secondary" onClick={() => onOpenDetail(order.id)}>
              <span>Detail & Audit</span>
            </Button>
          )}
        </div>
      </div>

      {/* Operational Gates for this Stage */}
      <div className="space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Syarat & Kontrol Verifikasi Tahap ({spec.gates.filter((g) => g.satisfied).length}/
          {spec.gates.length} Terpenuhi)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {spec.gates.map((gate) => (
            <div
              key={gate.id}
              className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-xs"
            >
              {gate.satisfied ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="font-medium text-slate-900 dark:text-slate-100">{gate.label}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {gate.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Stage-Specific Operational Actions + Primary Transition */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          {/* Verification Stage Quick Execution */}
          {(inspectedStage === 'NEW' || inspectedStage === 'VERIFICATION') &&
            isViewingActiveStage && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => executeVerificationProcess(order.id, 'ALL_ELIGIBLE')}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  Jalankan Audit Proses ({checklistDoneCount}/{VERIFICATION_CHECK_KEYS.length})
                </span>
              </Button>
            )}

          {/* Create PO Trigger */}
          {(inspectedStage === 'VERIFIED' || inspectedStage === 'WAITING FOR SUPPLIER') &&
            !linkedPo &&
            onGeneratePo &&
            primarySupplierId && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onGeneratePo(primarySupplierId, [order.id])}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>Terbitkan PO Supplier</span>
              </Button>
            )}

          {/* Tracking Input & Dispatch Trigger */}
          {(inspectedStage === 'READY TO SHIP' ||
            inspectedStage === 'SUPPLIER PROCESSING') &&
            isViewingActiveStage && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={courierDraft}
                  onChange={(e) => setCourierDraft(e.target.value)}
                  placeholder="Kurir"
                  aria-label="Ekspedisi pengiriman"
                  className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 w-32"
                />
                <input
                  type="text"
                  value={trackingDraft}
                  onChange={(e) => setTrackingDraft(e.target.value)}
                  placeholder="Nomor resi kurir..."
                  aria-label="Nomor resi pengiriman"
                  className="px-2.5 py-1.5 text-xs font-mono rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 w-44"
                />
                {linkedPo && trackingDraft.trim() && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      updatePurchaseOrderStatus(
                        linkedPo.id,
                        'SHIPPED',
                        linkedPo.totalActualCost,
                        trackingDraft.trim(),
                        courierDraft
                      )
                    }
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Simpan Resi & Kirim PO</span>
                  </Button>
                )}
              </div>
            )}
        </div>

        {/* Primary Next Stage Transition */}
        {isViewingActiveStage && spec.primaryNextStatus && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {spec.blockReason && (
              <span className="text-[11px] text-amber-600 dark:text-amber-400">
                {spec.blockReason}
              </span>
            )}
            <Button
              size="sm"
              disabled={!spec.canAdvancePrimary}
              onClick={() => {
                onAdvanceStatus(
                  order.id,
                  spec.primaryNextStatus!,
                  `Diproses dari kontrol operasional tahap ${spec.stageLabel}`,
                  trackingDraft.trim() || undefined
                );
              }}
            >
              <span>Lanjut ke {ORDER_STATUS_META[spec.primaryNextStatus].label}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        )}
      </div>

      {/* Stage-Contextual WhatsApp Communication Hub (Buyer & Supplier) */}
      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Komunikasi WhatsApp Terpusat untuk Tahap Ini (Pembeli & Supplier)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {spec.waActions.map((act) => (
            <Button
              key={act.id}
              size="sm"
              variant="secondary"
              disabled={act.partyType === 'SUPPLIER' && !supplier}
              onClick={() => handleQuickWaTrigger(act.partyType, act.intent)}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>{act.label}</span>
            </Button>
          ))}
        </div>
      </div>

      {/* Recent Operational Activity Log for Order */}
      {recentLogs.length > 0 && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Jejak Aktivitas Operasional & Komunikasi Terbaru
          </div>
          <div className="space-y-1 text-[11px]">
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-slate-600 dark:text-slate-300"
              >
                <div className="truncate">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {log.label}
                  </span>{' '}
                  · {log.detail}
                </div>
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                  {log.actor} · {formatDateID(log.timestamp, true)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
