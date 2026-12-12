import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Customer, Order, Product, Supplier, VerificationCheckKey } from '../../types/domain';
import {
  countCompletedVerificationChecks,
  evaluateOrderVerificationChecks,
  getAutoPassingCheckKeys,
  VERIFICATION_CHECK_KEYS,
} from '../../utils/verificationChecklist';
import { Button } from '../ui/Primitives';

interface VerificationChecklistPanelProps {
  order: Order;
  allBusinessOrders: Order[];
  customer?: Customer;
  suppliers: Supplier[];
  products: Product[];
  onToggleCheck: (orderId: string, key: VerificationCheckKey) => void;
  onApplyChecks: (orderId: string, keys: VerificationCheckKey[]) => void;
}

export function VerificationChecklistPanel({
  order,
  allBusinessOrders,
  customer,
  suppliers,
  products,
  onToggleCheck,
  onApplyChecks,
}: VerificationChecklistPanelProps) {
  const audits = useMemo(
    () =>
      evaluateOrderVerificationChecks({
        order,
        allBusinessOrders,
        customer,
        suppliers,
        products,
      }),
    [order, allBusinessOrders, customer, suppliers, products]
  );

  const checklist = order.verificationChecklist || {};
  const completedCount = countCompletedVerificationChecks(checklist);
  const totalCount = VERIFICATION_CHECK_KEYS.length;
  const progressPercent = Math.round((completedCount / totalCount) * 100);
  const uncheckedPassingKeys = useMemo(
    () => getAutoPassingCheckKeys(audits).filter((k) => !checklist[k]),
    [audits, checklist]
  );

  const isInVerificationStage = order.fulfillmentStatus === 'VERIFICATION';
  const isComplete = completedCount === totalCount;

  return (
    <div
      className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
      data-testid="verification-checklist-panel"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Checklist Verifikasi Pesanan
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
                {completedCount}/{totalCount}
              </span>{' '}
              poin terverifikasi
              {isComplete ? ' · Siap diteruskan ke Terverifikasi / PO' : ' · Audit otomatis dari data pesanan'}
            </p>
          </div>
        </div>

        {uncheckedPassingKeys.length > 0 && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onApplyChecks(order.id, uncheckedPassingKeys)}
          >
            Centang yang Memenuhi ({uncheckedPassingKeys.length})
          </Button>
        )}
      </div>

      <div className="w-full h-1.5 rounded-sm bg-slate-200 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full transition-all duration-200 ${
            isComplete ? 'bg-emerald-500' : 'bg-blue-600'
          }`}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
        {audits.map((item) => {
          const checked = checklist[item.key] === true;
          const inputId = `verify-${order.id}-${item.key}`;
          return (
            <label
              key={item.key}
              htmlFor={inputId}
              className="py-2.5 first:pt-1 last:pb-1 flex items-start gap-3 cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/40 rounded-md px-1.5 -mx-1.5 transition-colors"
            >
              <input
                id={inputId}
                type="checkbox"
                checked={checked}
                onChange={() => onToggleCheck(order.id, item.key)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                  <span
                    className={`text-xs font-medium ${
                      checked
                        ? 'text-slate-500 dark:text-slate-400 line-through'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {item.label}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-medium shrink-0 ${
                      item.autoPassed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {item.autoPassed ? (
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                    )}
                    <span>{item.autoPassed ? 'Memenuhi' : 'Perlu Cek'}</span>
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {item.auditDetail}
                </p>
              </div>
            </label>
          );
        })}
      </div>

      {isInVerificationStage && !isComplete && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400 pt-1">
          Selesaikan seluruh 5 poin checklist sebelum mengubah status pesanan ke Terverifikasi.
        </p>
      )}
    </div>
  );
}
