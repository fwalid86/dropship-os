import { useMemo, useState } from 'react';
import { CheckCircle2, DownloadCloud, Receipt, Wallet } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { requestConfirm } from '../../stores/useConfirmStore';
import type { MarketplaceProviderId } from '../../types/domain';
import { fetchMarketplaceSettlements } from '../../utils/marketplaceApiClient';
import {
  computeSettlementSummary,
  MARKETPLACE_PROVIDER_LIST,
  MARKETPLACE_PROVIDER_META,
} from '../../utils/marketplaceSync';
import { formatDateID, formatIDR, formatPercent } from '../../utils/formatters';
import { Button, EmptyState, Surface } from '../ui/Primitives';

export function MarketplaceSettlementPanel() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const marketplaceSettlements = useAppStore((s) => s.marketplaceSettlements) || [];
  const recordMarketplaceSettlements = useAppStore((s) => s.recordMarketplaceSettlements);
  const reconcileMarketplaceSettlementsToFinance = useAppStore(
    (s) => s.reconcileMarketplaceSettlementsToFinance
  );
  const appendMarketplaceSyncLog = useAppStore((s) => s.appendMarketplaceSyncLog);
  const pushToast = useAppStore((s) => s.pushToast);

  const [providerFilter, setProviderFilter] = useState<'ALL' | MarketplaceProviderId>('ALL');
  const [pulling, setPulling] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const bizSettlements = useMemo(
    () =>
      marketplaceSettlements.filter(
        (s) =>
          s.businessId === activeBusinessId &&
          (providerFilter === 'ALL' || s.provider === providerFilter)
      ),
    [marketplaceSettlements, activeBusinessId, providerFilter]
  );

  const summary = useMemo(() => computeSettlementSummary(bizSettlements), [bizSettlements]);

  const unreconciledVisibleIds = useMemo(
    () => bizSettlements.filter((s) => !s.reconciledToFinance).map((s) => s.id),
    [bizSettlements]
  );

  const handlePullSettlements = async () => {
    setPulling(true);
    const targets: MarketplaceProviderId[] =
      providerFilter === 'ALL' ? MARKETPLACE_PROVIDER_LIST : [providerFilter];
    let totalImported = 0;

    try {
      for (const pid of targets) {
        try {
          const res = await fetchMarketplaceSettlements(pid);
          if (res.settlements && res.settlements.length > 0) {
            totalImported += recordMarketplaceSettlements(res.settlements);
          }
          appendMarketplaceSyncLog({
            provider: pid,
            action: 'FETCH_SETTLEMENTS',
            mode: res.mode,
            ok: res.ok,
            summary: `${res.settlements.length} data settlement ditarik (${res.detail})`,
          });
        } catch (err) {
          appendMarketplaceSyncLog({
            provider: pid,
            action: 'FETCH_SETTLEMENTS',
            mode: 'SANDBOX',
            ok: false,
            summary: err instanceof Error ? err.message : 'Gagal menarik settlement',
          });
        }
      }

      pushToast({
        title: `Settlement Marketplace Diperbarui`,
        description: `${totalImported} rincian biaya admin & pencairan dana berhasil ditarik dari API.`,
        variant: 'success',
      });
    } finally {
      setPulling(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleReconcile = (idsToReconcile: string[]) => {
    if (idsToReconcile.length === 0) return;
    requestConfirm({
      title: `Rekonsiliasi ${idsToReconcile.length} Settlement ke Buku Kas`,
      message: `Catat omzet kotor, potongan admin/layanan, dan subsidi ongkir dari ${idsToReconcile.length} settlement marketplace ke Buku Besar Keuangan?`,
      confirmLabel: `Ya, Rekonsiliasi (${idsToReconcile.length})`,
      onConfirm: () => {
        const count = reconcileMarketplaceSettlementsToFinance(idsToReconcile);
        if (count > 0) {
          setSelectedIds([]);
        }
      },
    });
  };

  return (
    <div className="space-y-4" data-testid="marketplace-settlement-panel">
      {/* Control Header */}
      <Surface className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-xs">
        <div>
          <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Receipt className="w-4 h-4 text-blue-500" />
            <span>Settlement, Potongan Admin &amp; Pencairan Dana Marketplace (API)</span>
          </div>
          <p className="text-slate-500 dark:text-slate-400 mt-0.5">
            Tarik rincian biaya admin, biaya layanan, subsidi ongkir, dan dana bersih dari 5 marketplace lalu rekonsiliasi langsung ke Buku Besar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value as 'ALL' | MarketplaceProviderId)}
            aria-label="Filter marketplace settlement"
            className="px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          >
            <option value="ALL">Semua 5 Marketplace</option>
            {MARKETPLACE_PROVIDER_LIST.map((pid) => (
              <option key={pid} value={pid}>
                {MARKETPLACE_PROVIDER_META[pid].shortLabel}
              </option>
            ))}
          </select>

          <Button
            size="sm"
            data-testid="btn-pull-settlements"
            disabled={pulling}
            onClick={() => void handlePullSettlements()}
          >
            <DownloadCloud className="w-3.5 h-3.5" />
            <span>{pulling ? 'Menarik API...' : 'Tarik Settlement API'}</span>
          </Button>

          {unreconciledVisibleIds.length > 0 && (
            <Button
              size="sm"
              variant="secondary"
              data-testid="btn-reconcile-settlements"
              onClick={() =>
                handleReconcile(selectedIds.length > 0 ? selectedIds : unreconciledVisibleIds)
              }
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>
                Rekonsiliasi ke Kas (
                {selectedIds.length > 0 ? selectedIds.length : unreconciledVisibleIds.length})
              </span>
            </Button>
          )}
        </div>
      </Surface>

      {/* Summary Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <Surface className="p-3.5">
          <div className="text-[11px] text-slate-400">Omzet Kotor Settlement</div>
          <div className="text-base font-bold font-mono tabular-nums mt-1">
            {formatIDR(summary.totalGross)}
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] text-slate-400">Potongan Admin &amp; Layanan</div>
          <div className="text-base font-bold font-mono tabular-nums mt-1 text-rose-600 dark:text-rose-400">
            -{formatIDR(summary.totalAdminFees + summary.totalServiceFees)}
          </div>
          <div className="text-[10px] font-mono text-slate-400">
            Efektif {formatPercent(summary.effectiveFeePercent)}
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] text-slate-400">Subsidi Ongkir &amp; Voucher</div>
          <div className="text-base font-bold font-mono tabular-nums mt-1 text-amber-600 dark:text-amber-400">
            -{formatIDR(summary.totalSubsidiesAndVouchers)}
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] text-slate-400">Total Dana Cair Bersih</div>
          <div className="text-base font-bold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            {formatIDR(summary.totalNetPayout)}
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] text-slate-400">Belum Direkonsiliasi</div>
          <div className="text-base font-bold font-mono tabular-nums mt-1">
            {summary.unreconciledCount} / {summary.totalCount}
          </div>
        </Surface>
      </div>

      {/* Settlement Ledger Table */}
      <Surface className="overflow-hidden">
        {bizSettlements.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Belum Ada Data Settlement API"
              description='Klik "Tarik Settlement API" untuk mengambil rincian potongan komisi, biaya layanan, subsidi ongkir, dan dana pencairan dari marketplace.'
              action={
                <Button size="sm" onClick={() => void handlePullSettlements()}>
                  Tarik Settlement Sekarang
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] text-slate-500">
                  <th className="py-2.5 px-3 w-8">
                    <span className="sr-only">Pilih</span>
                  </th>
                  <th className="py-2.5 px-3">Marketplace &amp; ID Order</th>
                  <th className="py-2.5 px-3">Tanggal Cair</th>
                  <th className="py-2.5 px-3 text-right">Omzet Kotor</th>
                  <th className="py-2.5 px-3 text-right">Admin + Layanan</th>
                  <th className="py-2.5 px-3 text-right">Subsidi / Voucher</th>
                  <th className="py-2.5 px-3 text-right">Dana Bersih</th>
                  <th className="py-2.5 px-3 text-right">Status Buku Kas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {bizSettlements.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        disabled={st.reconciledToFinance}
                        checked={selectedIds.includes(st.id)}
                        onChange={() => toggleSelect(st.id)}
                        aria-label={`Pilih settlement ${st.externalOrderId}`}
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {MARKETPLACE_PROVIDER_META[st.provider]?.shortLabel || st.provider}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        #{st.externalOrderId} · {st.status}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                      {formatDateID(st.settledAt)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatIDR(st.grossAmount)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      -{formatIDR(st.adminFee + st.serviceFee)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      -{formatIDR(st.shippingSubsidy + st.voucherDiscount)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatIDR(st.netPayout)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      {st.reconciledToFinance ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Tercatat di Kas</span>
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleReconcile([st.id])}
                        >
                          Rekonsiliasi
                        </Button>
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
