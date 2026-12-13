import { useMemo, useState } from 'react';
import { CheckCircle2, History, Lock, Search, ShieldCheck, XCircle } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { requestConfirm } from '../../stores/useConfirmStore';
import { ApprovalRequestType, AuditEntityType } from '../../types/domain';
import { formatDateID } from '../../utils/formatters';
import { getRolePermissions } from '../../utils/rbac';
import { Button, SectionHeader, Surface } from '../ui/Primitives';

const APPROVAL_TYPE_LABELS: Record<ApprovalRequestType, string> = {
  REFUND_HIGH_VALUE: 'Refund Nominal Besar (>= Rp 500rb)',
  COD_HIGH_RISK_RELEASE: 'Loloskan COD Risiko Tinggi Tanpa DP',
  LOW_MARGIN_OVERRIDE: 'Override Margin Tipis / Defisit',
  HIGH_RISK_RESEARCH_PROMOTE: 'Promosi Riset Produk Risiko Tinggi',
};

const ENTITY_TYPE_LABELS: Record<AuditEntityType, string> = {
  ORDER: 'Pesanan',
  PURCHASE_ORDER: 'Purchase Order',
  TRANSACTION: 'Keuangan',
  PRODUCT: 'Produk & Harga',
  SUPPLIER: 'Supplier',
  RESEARCH: 'Riset Produk',
  APPROVAL: 'Persetujuan',
  OUTBOX: 'Outbox WA',
  SYSTEM: 'Sistem',
};

export function AuditLogAndApprovalPanel() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const activeRole = useAppStore((s) => s.activeRole);
  const auditLogs = useAppStore((s) => s.auditLogs) || [];
  const approvalRequests = useAppStore((s) => s.approvalRequests) || [];
  const resolveApprovalRequest = useAppStore((s) => s.resolveApprovalRequest);

  const perms = getRolePermissions(activeRole);
  const canApprove = perms.canConfirmPaymentClaim || activeRole === 'Owner';

  const [entityFilter, setEntityFilter] = useState<'ALL' | AuditEntityType>('ALL');
  const [search, setSearch] = useState('');

  const bizApprovals = useMemo(
    () =>
      approvalRequests
        .filter((r) => r.businessId === activeBusinessId)
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)),
    [approvalRequests, activeBusinessId]
  );

  const bizLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (log.businessId !== activeBusinessId) return false;
      if (entityFilter !== 'ALL' && log.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        log.entityLabel.toLowerCase().includes(q) ||
        log.actionType.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, activeBusinessId, entityFilter, search]);

  const pendingApprovals = bizApprovals.filter((a) => a.status === 'PENDING');

  return (
    <div className="space-y-4" data-testid="audit-approval-panel">
      {/* Approval Gate Queue */}
      <Surface className="p-4 sm:p-5 space-y-3">
        <SectionHeader
          title={`Gerbang Persetujuan Otorisasi (${pendingApprovals.length} Menunggu)`}
          subtitle="Permintaan sensitif (refund nominal besar, COD risiko tinggi tanpa DP, promosi riset berisiko) wajib disetujui Owner atau Finance Officer."
        />

        {!canApprove && pendingApprovals.length > 0 && (
          <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Peran aktif ({activeRole}) hanya dapat melihat status. Pengesahan approval hanya bisa dilakukan oleh Owner atau Finance Officer.
            </span>
          </div>
        )}

        {bizApprovals.length === 0 ? (
          <p className="text-xs text-slate-400 py-3">
            Belum ada permintaan approval sensitif yang tercatat pada sesi bisnis ini.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {bizApprovals.slice(0, 12).map((req) => (
              <div
                key={req.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border ${
                        req.status === 'PENDING'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                          : req.status === 'APPROVED'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                      }`}
                    >
                      {req.status}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {APPROVAL_TYPE_LABELS[req.requestType]} · {req.entityLabel}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{req.reason}</div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    Diajukan oleh {req.requestedBy} ({req.requestedRole}) ·{' '}
                    {formatDateID(req.requestedAt, true)}
                    {req.resolvedBy
                      ? ` · Diputuskan ${req.resolvedBy} (${formatDateID(req.resolvedAt || req.requestedAt, true)})`
                      : ''}
                  </div>
                </div>

                {req.status === 'PENDING' && canApprove && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      data-testid={`approve-req-${req.id}`}
                      onClick={() =>
                        requestConfirm({
                          title: 'Setujui Permintaan Otorisasi',
                          message: `Setujui permintaan "${APPROVAL_TYPE_LABELS[req.requestType]}" untuk ${req.entityLabel}?`,
                          confirmLabel: 'Ya, Setujui',
                          onConfirm: () =>
                            resolveApprovalRequest(req.id, 'APPROVED', 'Disetujui via Panel Approval'),
                        })
                      }
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Setujui</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      data-testid={`reject-req-${req.id}`}
                      onClick={() =>
                        requestConfirm({
                          title: 'Tolak Permintaan Otorisasi',
                          message: `Tolak permintaan "${APPROVAL_TYPE_LABELS[req.requestType]}" untuk ${req.entityLabel}?`,
                          confirmLabel: 'Ya, Tolak',
                          danger: true,
                          onConfirm: () =>
                            resolveApprovalRequest(req.id, 'REJECTED', 'Ditolak oleh penanggung jawab'),
                        })
                      }
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Tolak</span>
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Surface>

      {/* Immutable Audit Log */}
      <Surface className="p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-500 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Audit Log Imutabel ({bizLogs.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Jejak perubahan status order, pelunasan, harga produk, PO, RTS, dan keputusan approval.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Append-Only Ledger</span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor order, SKU, aktor, atau deskripsi..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value as 'ALL' | AuditEntityType)}
            aria-label="Filter entitas audit log"
            className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          >
            <option value="ALL">Semua Entitas</option>
            {Object.entries(ENTITY_TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {bizLogs.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            Belum ada catatan audit pada filter saat ini. Aktivitas perubahan data akan terekam otomatis di sini.
          </p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-96 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/70 dark:bg-slate-900/50">
                  <th className="py-2 px-3">Waktu</th>
                  <th className="py-2 px-3">Aktor &amp; Peran</th>
                  <th className="py-2 px-3">Aksi &amp; Entitas</th>
                  <th className="py-2 px-3">Ringkasan Perubahan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bizLogs.slice(0, 80).map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {formatDateID(log.timestamp, true)}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {log.actorName}
                      </div>
                      <div className="text-[10px] text-slate-400">{log.actorRole}</div>
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        {log.actionType}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ENTITY_TYPE_LABELS[log.entityType]} · {log.entityLabel}
                      </div>
                    </td>
                    <td className="py-2 px-3">
                      <div>{log.summary}</div>
                      {(log.beforeValue || log.afterValue) && (
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {log.beforeValue ? `${log.beforeValue} -> ` : ''}
                          {log.afterValue || ''}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>
    </div>
  );
}
