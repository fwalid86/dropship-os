import { useMemo, useState } from 'react';
import { FileText } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { formatDateID } from '../../utils/formatters';
import {
  WhatsAppQuickLaunchContext,
  WhatsAppQuickModal,
} from '../communication/WhatsAppQuickModal';
import { Button, Modal } from '../ui/Primitives';
import { SingleOrderProgress2D } from './OrderProgress2D';
import { OrderInvoicePreviewModal } from './OrderDetailModal';

export function OrderProgressModal() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const orders = useAppStore((s) => s.orders);
  const suppliers = useAppStore((s) => s.suppliers);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const selectedProgressOrderId = useAppStore((s) => s.selectedProgressOrderId);
  const setSelectedProgressOrderId = useAppStore((s) => s.setSelectedProgressOrderId);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const advanceOrderStatus = useAppStore((s) => s.advanceOrderStatus);
  const generatePurchaseOrder = useAppStore((s) => s.generatePurchaseOrder);

  const [waModalCtx, setWaModalCtx] = useState<WhatsAppQuickLaunchContext | null>(null);
  const [invoiceOpen, setInvoiceOpen] = useState(false);

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === selectedProgressOrderId) || null,
    [orders, selectedProgressOrderId]
  );

  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );
  const bizPos = useMemo(
    () => purchaseOrders.filter((p) => p.businessId === activeBusinessId),
    [purchaseOrders, activeBusinessId]
  );

  return (
    <>
      <Modal
        open={Boolean(activeOrder)}
        onClose={() => setSelectedProgressOrderId(null)}
        title={activeOrder ? `Progress & Wizard Pesanan ${activeOrder.orderNumber}` : ''}
        subtitle={
          activeOrder
            ? `${activeOrder.channelType} · ${activeOrder.customerName} · ${formatDateID(activeOrder.orderDate, true)}`
            : undefined
        }
        maxWidth="max-w-4xl"
      >
        {activeOrder && (
          <div className="space-y-4" data-testid="order-progress-modal">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Pantau progres 9 tahap pesanan dan jalankan kontrol operasional langkah demi langkah pada Wizard.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setInvoiceOpen(true)}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Invoice</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  data-testid="open-detail-from-progress"
                  onClick={() => {
                    const id = activeOrder.id;
                    setSelectedProgressOrderId(null);
                    setSelectedOrderId(id);
                  }}
                >
                  <span>Lihat Detail Pesanan</span>
                </Button>
              </div>
            </div>

            <SingleOrderProgress2D
              order={activeOrder}
              suppliers={bizSuppliers}
              purchaseOrders={bizPos}
              onAdvanceStatus={advanceOrderStatus}
              onGeneratePo={(supplierId, ordIds) => generatePurchaseOrder(supplierId, ordIds)}
              onOpenDetail={(ordId) => {
                setSelectedProgressOrderId(null);
                setSelectedOrderId(ordId);
              }}
              onOpenInvoice={() => setInvoiceOpen(true)}
              onLaunchWa={(ctx) => setWaModalCtx(ctx)}
            />
          </div>
        )}
      </Modal>

      <WhatsAppQuickModal
        open={Boolean(waModalCtx)}
        onClose={() => setWaModalCtx(null)}
        context={waModalCtx}
      />

      <OrderInvoicePreviewModal
        order={invoiceOpen ? activeOrder : null}
        onClose={() => setInvoiceOpen(false)}
      />
    </>
  );
}
