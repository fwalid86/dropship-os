import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ShieldAlert,
  TrendingDown,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import {
  buildOperationalExceptions,
  OperationalExceptionItem,
  OperationalExceptionSeverity,
} from '../../utils/exceptionCenter';
import { Button, Surface } from '../ui/Primitives';

const SEVERITY_BADGE: Record<
  OperationalExceptionSeverity,
  { label: string; className: string }
> = {
  CRITICAL: {
    label: 'KRITIS',
    className: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
  },
  HIGH: {
    label: 'PRIORITAS',
    className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  MEDIUM: {
    label: 'PERLU CEK',
    className: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  },
};

export function ExceptionCenterPanel() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const orders = useAppStore((s) => s.orders);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const approvalRequests = useAppStore((s) => s.approvalRequests) || [];
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setSelectedPoId = useAppStore((s) => s.setSelectedPoId);

  const [severityFilter, setSeverityFilter] = useState<'ALL' | OperationalExceptionSeverity>('ALL');
  const [expanded, setExpanded] = useState(false);

  const exceptions = useMemo(
    () =>
      buildOperationalExceptions({
        orders: orders.filter((o) => o.businessId === activeBusinessId),
        products: products.filter((p) => p.businessId === activeBusinessId),
        suppliers: suppliers.filter((s) => s.businessId === activeBusinessId),
        purchaseOrders: purchaseOrders.filter((po) => po.businessId === activeBusinessId),
        approvalRequests: approvalRequests.filter((a) => a.businessId === activeBusinessId),
      }),
    [orders, products, suppliers, purchaseOrders, approvalRequests, activeBusinessId]
  );

  const filtered = useMemo(
    () =>
      severityFilter === 'ALL'
        ? exceptions
        : exceptions.filter((item) => item.severity === severityFilter),
    [exceptions, severityFilter]
  );

  const criticalCount = exceptions.filter((e) => e.severity === 'CRITICAL').length;
  const highCount = exceptions.filter((e) => e.severity === 'HIGH').length;
  const visibleItems = expanded ? filtered : filtered.slice(0, 4);

  const handleActionClick = (item: OperationalExceptionItem) => {
    if (item.orderId) {
      setSelectedOrderId(item.orderId);
    }
    if (item.poId) {
      setSelectedPoId(item.poId);
    }
    setActivePage(item.targetPage);
  };

  return (
    <Surface className="p-4 sm:p-5 space-y-3.5" data-testid="exception-center-panel">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          {exceptions.length > 0 ? (
            <ShieldAlert
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                criticalCount > 0 ? 'text-rose-500' : 'text-amber-500'
              }`}
            />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
          )}
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Pusat Eksepsi &amp; Tindakan Prioritas ({exceptions.length})
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {exceptions.length === 0
                ? 'Semua stok supplier, klaim pembayaran, SLA PO, settlement COD/Escrow, dan margin produk dalam kondisi aman.'
                : `${criticalCount} kritis · ${highCount} prioritas tinggi · Fokus selesaikan antrean kendala operasional terlebih dahulu.`}
            </p>
          </div>
        </div>

        {exceptions.length > 0 && (
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(
              [
                ['ALL', `Semua (${exceptions.length})`],
                ['CRITICAL', `Kritis (${criticalCount})`],
                ['HIGH', `Prioritas (${highCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSeverityFilter(key)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                  severityFilter === key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {visibleItems.length > 0 && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50/50 dark:bg-slate-950/30">
          {visibleItems.map((item) => {
            const badge = SEVERITY_BADGE[item.severity];
            const Icon =
              item.category === 'MARGIN_ALERT'
                ? TrendingDown
                : item.category === 'STOCK_EXPIRY' || item.category === 'SETTLEMENT_AGING'
                  ? Clock
                  : AlertTriangle;
            return (
              <div
                key={item.id}
                className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      item.severity === 'CRITICAL'
                        ? 'text-rose-500'
                        : item.severity === 'HIGH'
                          ? 'text-amber-500'
                          : 'text-blue-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold border rounded ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {item.title}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.detail}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleActionClick(item)}
                  className="shrink-0 self-start sm:self-center"
                >
                  <span>{item.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {filtered.length > 4 && (
        <div className="flex justify-end">
          <Button size="sm" variant="ghost" onClick={() => setExpanded((v) => !v)}>
            {expanded
              ? 'Tampilkan Ringkas'
              : `Lihat Semua (${filtered.length - 4} eksepsi lainnya)`}
          </Button>
        </div>
      )}
    </Surface>
  );
}
