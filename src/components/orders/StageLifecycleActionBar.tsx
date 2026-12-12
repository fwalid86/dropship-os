import { XCircle } from 'lucide-react';
import { requestConfirm } from '../../stores/useConfirmStore';
import { Order, OrderStatus } from '../../types/domain';
import { ORDER_STATUS_META } from '../../utils/formatters';
import { OrderStageLifecycleControls } from '../../utils/orderOperationalControl';
import { Button } from '../ui/Primitives';

interface StageLifecycleActionBarProps {
  order: Order;
  inspectedStage: OrderStatus;
  lifecycle: OrderStageLifecycleControls;
  onCancelOrderStage: () => void;
}

export function StageLifecycleActionBar({
  order,
  lifecycle,
  onCancelOrderStage,
}: StageLifecycleActionBarProps) {
  if (!lifecycle.canCancelOrder) {
    return null;
  }

  const activeLabel = ORDER_STATUS_META[order.fulfillmentStatus].label;

  return (
    <div
      data-testid="stage-lifecycle-action-bar"
      className="p-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Pembatalan pesanan tersedia pada tahap {activeLabel}.
        </span>

        <Button
          size="sm"
          variant="ghost"
          data-testid="cancel-stage-open-btn"
          className="border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
          onClick={() =>
            requestConfirm({
              title: 'Konfirmasi Pembatalan Pesanan',
              message: `Yakin ingin membatalkan pesanan ${order.orderNumber} pada tahap ${activeLabel}? PO yang belum dibayar atau dikirim akan dilepas.`,
              confirmLabel: 'Ya, Batalkan Pesanan',
              danger: true,
              onConfirm: () => onCancelOrderStage(),
            })
          }
        >
          <XCircle className="w-3.5 h-3.5" />
          <span>Batalkan Pesanan</span>
        </Button>
      </div>
    </div>
  );
}

