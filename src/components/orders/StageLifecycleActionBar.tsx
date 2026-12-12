import { useEffect, useState } from 'react';
import { Play, RotateCcw, Undo2, XCircle } from 'lucide-react';
import { Order, OrderStatus } from '../../types/domain';
import { ORDER_STATUS_META } from '../../utils/formatters';
import { OrderStageLifecycleControls } from '../../utils/orderOperationalControl';
import { Button } from '../ui/Primitives';

interface StageLifecycleActionBarProps {
  order: Order;
  inspectedStage: OrderStatus;
  lifecycle: OrderStageLifecycleControls;
  onRollbackStage: (targetStage: OrderStatus, rerun: boolean) => void;
  onRerunStageWizard: (stage: OrderStatus) => void;
  onResetStageWizard: (stage: OrderStatus) => void;
  onCancelOrderStage: () => void;
}

export function StageLifecycleActionBar({
  order,
  inspectedStage,
  lifecycle,
  onRollbackStage,
  onRerunStageWizard,
  onResetStageWizard,
  onCancelOrderStage,
}: StageLifecycleActionBarProps) {
  const defaultTarget =
    lifecycle.previousStage ||
    lifecycle.allowedRollbackStages[lifecycle.allowedRollbackStages.length - 1] ||
    'NEW';

  const [selectedTarget, setSelectedTarget] = useState<OrderStatus>(defaultTarget);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    setSelectedTarget(defaultTarget);
    setConfirmCancel(false);
  }, [order.id, order.fulfillmentStatus, inspectedStage, defaultTarget]);

  const inspectedLabel = ORDER_STATUS_META[inspectedStage].label;
  const activeLabel = ORDER_STATUS_META[order.fulfillmentStatus].label;

  return (
    <div
      data-testid="stage-lifecycle-action-bar"
      className="p-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs"
    >
      {lifecycle.canRollbackToInspectedStage ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-600 dark:text-slate-300">
            Meninjau tahap terdahulu <strong className="text-slate-900 dark:text-white">{inspectedLabel}</strong>{' '}
            (status aktif saat ini: <span className="font-semibold">{activeLabel}</span>). Anda dapat mengembalikan atau menjalankan ulang progress dari tahap ini.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              data-testid="rollback-to-inspected-stage-btn"
              onClick={() => onRollbackStage(inspectedStage, false)}
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Atur Ulang ke Tahap {inspectedLabel}</span>
            </Button>
            <Button
              size="sm"
              data-testid="rerun-from-inspected-stage-btn"
              onClick={() => onRerunStageWizard(inspectedStage)}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Jalankan Ulang Progress dari Tahap Ini</span>
            </Button>
          </div>
        </div>
      ) : !lifecycle.isViewingActiveStage ? (
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          {lifecycle.isTerminalLocked
            ? `Pesanan berstatus final (${activeLabel}). Mundur ke tahap terdahulu terkunci; pilih tahap aktif (${activeLabel}) pada diagram untuk mengatur ulang wizard tahap tersebut.`
            : `Tahap ${inspectedLabel} belum dicapai (status aktif saat ini: ${activeLabel}).`}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                data-testid="rerun-stage-wizard-btn"
                onClick={() => onRerunStageWizard(inspectedStage)}
              >
                <Play className="w-3.5 h-3.5 text-blue-500" />
                <span>Jalankan Ulang Wizard Tahap</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                data-testid="reset-stage-wizard-btn"
                onClick={() => onResetStageWizard(inspectedStage)}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Atur Ulang Wizard Tahap</span>
              </Button>
            </div>

            {lifecycle.canCancelOrder && !confirmCancel && (
              <Button
                size="sm"
                variant="ghost"
                data-testid="cancel-stage-open-btn"
                className="border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                onClick={() => setConfirmCancel(true)}
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Batalkan Pesanan</span>
              </Button>
            )}
          </div>

          {confirmCancel && (
            <div
              data-testid="cancel-stage-confirm-box"
              className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 flex flex-wrap items-center justify-between gap-2"
            >
              <span className="text-[11px] font-medium text-rose-700 dark:text-rose-300">
                Konfirmasi pembatalan pesanan {order.orderNumber} pada tahap {activeLabel}? PO yang belum dibayar/dikirim akan dilepas.
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  data-testid="confirm-cancel-stage-btn"
                  onClick={() => {
                    onCancelOrderStage();
                    setConfirmCancel(false);
                  }}
                >
                  <span>Ya, Batalkan Pesanan</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  data-testid="abort-cancel-stage-btn"
                  onClick={() => setConfirmCancel(false)}
                >
                  <span>Tidak</span>
                </Button>
              </div>
            </div>
          )}

          {lifecycle.allowedRollbackStages.length > 0 ? (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor={`rollback-select-${order.id}`}
                  className="text-[11px] font-medium text-slate-600 dark:text-slate-300"
                >
                  Atur Ulang / Jalankan Ulang Progress dari Tahap:
                </label>
                <select
                  id={`rollback-select-${order.id}`}
                  data-testid="rollback-stage-select"
                  value={selectedTarget}
                  onChange={(e) => setSelectedTarget(e.target.value as OrderStatus)}
                  className="px-2.5 py-1 text-[11px] rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  {lifecycle.allowedRollbackStages.map((st) => (
                    <option key={st} value={st}>
                      {ORDER_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  data-testid="rollback-stage-btn"
                  onClick={() => onRollbackStage(selectedTarget, false)}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Mundurkan ke Tahap Ini</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  data-testid="rerun-from-selected-stage-btn"
                  onClick={() => onRollbackStage(selectedTarget, true)}
                >
                  <Play className="w-3.5 h-3.5 text-blue-500" />
                  <span>Jalankan Ulang dari Tahap Ini</span>
                </Button>
              </div>
            </div>
          ) : lifecycle.isTerminalLocked ? (
            <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
              Status final ({activeLabel}) — mundur ke tahap sebelumnya terkunci, namun wizard tahap ini tetap dapat diatur ulang atau dijalankan ulang.
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
