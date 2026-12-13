import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import {
  BankMutationSource,
  MutationReconciliationMatch,
  TransactionCategory,
} from '../types/domain';
import { calculateDashboardMetrics } from '../utils/businessLogic';
import { formatDateID, formatIDR, formatPercent } from '../utils/formatters';
import {
  formatPaymentStatusLabel,
  formatTxPaymentMethodLabel,
  formatTxSourceLabel,
} from '../utils/processFlow';
import {
  formatReturnReasonCategoryLabel,
  formatSettlementStatusLabel,
} from '../utils/settlementLifecycle';
import { getRolePermissions } from '../utils/rbac';
import {
  matchBankMutationsToOrders,
  parseBankAndEscrowStatement,
} from '../utils/reconciliation';
import { Button, Modal, SectionHeader, Surface } from '../components/ui/Primitives';
import { MarketplaceSettlementPanel } from '../components/marketplace/MarketplaceSettlementPanel';
import { AuditLogAndApprovalPanel } from '../components/operations/AuditLogAndApprovalPanel';

const CATEGORY_LABELS: Record<TransactionCategory, string> = {
  PENJUALAN_ORDER: 'Penjualan Order',
  PEMBAYARAN_SUPPLIER: 'Pembayaran Supplier (HPP)',
  BIAYA_MARKETPLACE: 'Biaya & Komisi Kanal',
  BIAYA_IKLAN: 'Biaya Iklan & Promosi',
  ONGKOS_KIRIM: 'Ongkos Kirim / Subsidi',
  OPERASIONAL: 'Biaya Operasional',
  REFUND_PELANGGAN: 'Refund Pelanggan',
  DISKON: 'Diskon Penjualan',
  LAINNYA: 'Pengeluaran Lainnya',
};

const MUTATION_SOURCES: Array<{ value: BankMutationSource; label: string }> = [
  { value: 'BCA', label: 'Mutasi Bank BCA' },
  { value: 'MANDIRI', label: 'Mutasi Bank Mandiri' },
  { value: 'BRI', label: 'Mutasi Bank BRI' },
  { value: 'SHOPEE_ESCROW', label: 'Pencairan Escrow Shopee' },
  { value: 'TOKOPEDIA_ESCROW', label: 'Pencairan Escrow Tokopedia' },
  { value: 'TIKTOK_ESCROW', label: 'Pencairan Escrow TikTok Shop' },
];

export function FinancePage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const activeRole = useAppStore((s) => s.activeRole);
  const orders = useAppStore((s) => s.orders);
  const transactions = useAppStore((s) => s.transactions);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const recordTransaction = useAppStore((s) => s.recordTransaction);
  const markPurchaseOrderPaid = useAppStore((s) => s.markPurchaseOrderPaid);
  const settleOrderPayment = useAppStore((s) => s.settleOrderPayment);
  const reconcileBankMutations = useAppStore((s) => s.reconcileBankMutations);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const pushToast = useAppStore((s) => s.pushToast);

  const perms = getRolePermissions(activeRole);

  const [tab, setTab] = useState<'ledger' | 'pnl' | 'ap_ar' | 'reconcile' | 'settlements' | 'audit'>('ledger');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'INFLOW' | 'OUTFLOW'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);

  const [category, setCategory] = useState<TransactionCategory>('OPERASIONAL');
  const [txType, setTxType] = useState<'INFLOW' | 'OUTFLOW'>('OUTFLOW');
  const [amount, setAmount] = useState(250000);
  const [description, setDescription] = useState('');
  const [paymentMethod, setPaymentMethod] =
    useState<'TRANSFER_BCA' | 'QRIS' | 'MARKETPLACE_ESCROW' | 'VIRTUAL_ACCOUNT' | 'KAS'>(
      'TRANSFER_BCA'
    );

  // Bank & Escrow Mutation Reconciliation state
  const [mutationSource, setMutationSource] = useState<BankMutationSource>('BCA');
  const [mutationCsv, setMutationCsv] = useState('');
  const [excludedMatchIds, setExcludedMatchIds] = useState<Record<string, boolean>>({});
  const statementInputRef = useRef<HTMLInputElement | null>(null);

  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );
  const bizTx = useMemo(
    () => transactions.filter((t) => t.businessId === activeBusinessId),
    [transactions, activeBusinessId]
  );
  const bizPos = useMemo(
    () => purchaseOrders.filter((p) => p.businessId === activeBusinessId),
    [purchaseOrders, activeBusinessId]
  );

  const metrics = useMemo(
    () => calculateDashboardMetrics(bizOrders, bizTx, bizPos),
    [bizOrders, bizTx, bizPos]
  );

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bizTx.filter((t) => {
      if (typeFilter !== 'ALL' && t.type !== typeFilter) return false;
      if (!q) return true;
      return (
        t.description.toLowerCase().includes(q) ||
        t.transactionCode.toLowerCase().includes(q) ||
        (t.relatedOrderNumber || '').toLowerCase().includes(q)
      );
    });
  }, [bizTx, search, typeFilter]);

  const unpaidPos = useMemo(() => bizPos.filter((p) => !p.isPaid), [bizPos]);
  const unpaidOrders = useMemo(
    () =>
      bizOrders.filter(
        (o) =>
          o.fulfillmentStatus !== 'CANCELLED' &&
          o.fulfillmentStatus !== 'REFUNDED' &&
          (o.paymentStatus !== 'PAID' ||
            o.settlementStatus === 'SETTLEMENT_PENDING' ||
            o.settlementStatus === 'IN_TRANSIT')
      ),
    [bizOrders]
  );

  const rtsOrders = useMemo(
    () =>
      bizOrders.filter(
        (o) =>
          o.fulfillmentStatus === 'FAILED DELIVERY' ||
          o.fulfillmentStatus === 'RETURNED' ||
          o.fulfillmentStatus === 'REFUNDED'
      ),
    [bizOrders]
  );

  const rtsTransactions = useMemo(
    () =>
      bizTx.filter(
        (t) =>
          t.type === 'OUTFLOW' &&
          (t.transactionCode.startsWith('TRX-RTS') ||
            t.transactionCode.startsWith('TRX-DMG') ||
            t.transactionCode.startsWith('TRX-REF') ||
            t.description.toLowerCase().includes('rts') ||
            t.category === 'REFUND_PELANGGAN')
      ),
    [bizTx]
  );

  const totalRtsLossAmount = useMemo(
    () => rtsTransactions.reduce((sum, t) => sum + t.amount, 0),
    [rtsTransactions]
  );

  const parsedMutations = useMemo(
    () => parseBankAndEscrowStatement(mutationCsv, mutationSource),
    [mutationCsv, mutationSource]
  );

  const mutationMatches = useMemo(
    () => matchBankMutationsToOrders(parsedMutations, bizOrders),
    [parsedMutations, bizOrders]
  );

  const selectedMatches: MutationReconciliationMatch[] = useMemo(
    () => mutationMatches.filter((m) => !excludedMatchIds[m.mutationId]),
    [mutationMatches, excludedMatchIds]
  );

  const handleLoadSampleStatement = () => {
    const candidates = bizOrders.filter(
      (o) =>
        o.fulfillmentStatus !== 'CANCELLED' &&
        o.fulfillmentStatus !== 'REFUNDED' &&
        (o.paymentStatus !== 'PAID' || o.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN')
    );
    const today = new Date().toISOString().slice(0, 10);
    const first = candidates[0] || bizOrders[0];
    const second = candidates[1] || first;

    if (!first) {
      pushToast({
        title: 'Belum Ada Pesanan Kandidat',
        description: 'Buat pesanan terlebih dahulu untuk menguji pencocokan mutasi.',
        variant: 'info',
      });
      return;
    }

    const lines = ['Tanggal,Keterangan Mutasi,Nominal Bersih,Potongan Admin Marketplace'];
    lines.push(
      `${today},TRSF E-BANKING ${first.orderNumber} ${first.customerName.toUpperCase()},${first.totalOrderValue},0`
    );
    if (second && second.id !== first.id) {
      const fee = Math.round(second.totalOrderValue * 0.05);
      const net = Math.max(1000, second.totalOrderValue - fee);
      lines.push(
        `${today},SHOPEE ESCROW PAYOUT ${second.orderNumber},${net},${fee}`
      );
    }
    setMutationCsv(lines.join('\n'));
    setExcludedMatchIds({});
  };

  const handleUploadStatementFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    setMutationCsv(text);
    setExcludedMatchIds({});
  };

  const handleConfirmReconciliation = () => {
    if (selectedMatches.length === 0) return;
    const matchesToReconcile = [...selectedMatches];
    requestConfirm({
      title: 'Sahkan & Rekonsiliasi Mutasi',
      message: `Cocokkan dan sahkan ${matchesToReconcile.length} mutasi pembayaran ke pesanan terkait dan catat ke buku kas?`,
      confirmLabel: `Ya, Rekonsiliasi (${matchesToReconcile.length})`,
      onConfirm: () => {
        const count = reconcileBankMutations(matchesToReconcile);
        if (count > 0) {
          setMutationCsv('');
          setExcludedMatchIds({});
        }
      },
    });
  };

  const handleRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || amount <= 0) return;
    const txPayload = {
      date: new Date().toISOString(),
      category,
      description: description.trim(),
      amount: Number(amount),
      type: txType,
      paymentMethod,
      status: 'SETTLED' as const,
      sourceType: 'ACTUAL' as const,
    };
    requestConfirm({
      title: 'Simpan Transaksi Keuangan',
      message: `Catat transaksi ${txPayload.type === 'INFLOW' ? 'pemasukan' : 'pengeluaran'} "${txPayload.description}" senilai ${formatIDR(txPayload.amount)} ke buku besar?`,
      confirmLabel: 'Ya, Simpan Transaksi',
      onConfirm: () => {
        recordTransaction(txPayload);
        setModalOpen(false);
        setDescription('');
        setAmount(250000);
      },
    });
  };

  if (!perms.canViewNetProfit) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Keuangan, Arus Kas &amp; Laba Rugi
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Laporan laba bersih, buku besar, dan rekonsiliasi mutasi dilindungi hak akses berbasis peran (RBAC).
          </p>
        </div>

        <Surface data-testid="finance-rbac-locked" className="p-6 max-w-xl space-y-3">
          <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400 font-semibold text-sm">
            <Lock className="w-5 h-5 shrink-0" />
            <span>Akses Laporan Keuangan &amp; Laba Bersih Terbatas</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Peran aktif Anda saat ini adalah <strong>{activeRole}</strong>. Untuk menjaga kerahasiaan margin bersih, mutasi bank, dan pengesahan dana masuk, hanya peran <strong>Owner</strong> atau <strong>Finance Officer</strong> yang dapat mengakses modul Keuangan.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" onClick={() => setActivePage('team')}>
              Ubah Peran Operator di Tim
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setActivePage('orders')}>
              Kembali ke Pesanan Masuk
            </Button>
          </div>
        </Surface>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Keuangan, Arus Kas &amp; Laba Rugi
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Memisahkan Nilai Pesanan, Kas Diterima, Pendapatan Diakui, Beban RTS, Rekonsiliasi Mutasi, dan Laba Bersih Aktual.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setTab('reconcile')}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Rekonsiliasi Mutasi</span>
          </Button>
          <Button
            size="sm"
            disabled={!perms.canManageFinanceTransactions}
            onClick={() => setModalOpen(true)}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Transaksi</span>
          </Button>
        </div>
      </div>

      {/* Distinction Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-3">
        <Surface className="p-3.5">
          <div className="text-[11px] text-slate-400">Nilai Order Total</div>
          <div className="text-base font-bold font-mono mt-1 tabular-nums">
            {formatIDR(metrics.totalOrderValue)}
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] text-slate-400">Kas Masuk Tercatat</div>
          <div className="text-base font-bold font-mono mt-1 tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatIDR(metrics.cashReceived)}
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] text-slate-400">Pendapatan Diakui</div>
          <div className="text-base font-bold font-mono mt-1 tabular-nums">
            {formatIDR(metrics.recognizedRevenue)}
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] text-slate-400">Laba Bersih Aktual</div>
          <div className="text-base font-bold font-mono mt-1 tabular-nums text-blue-600 dark:text-blue-400">
            {formatIDR(metrics.netProfit)}
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] text-slate-400">Piutang Pembeli</div>
          <div className="text-base font-bold font-mono mt-1 tabular-nums text-amber-600 dark:text-amber-400">
            {formatIDR(metrics.accountsReceivable)}
          </div>
        </Surface>
        <Surface className="p-3.5">
          <div className="text-[11px] text-slate-400">Hutang ke Supplier</div>
          <div className="text-base font-bold font-mono mt-1 tabular-nums text-red-500">
            {formatIDR(metrics.accountsPayable)}
          </div>
        </Surface>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="inline-flex flex-wrap p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 gap-1">
        {(
          [
            ['ledger', 'Buku Besar Transaksi'],
            ['pnl', 'Laporan Laba Rugi & Beban RTS'],
            ['ap_ar', 'Hutang & Piutang'],
            ['reconcile', 'Rekonsiliasi Mutasi & Escrow'],
            ['settlements', 'Settlement & Biaya Marketplace (API)'],
            ['audit', 'Audit Log & Approval'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            data-testid={`finance-tab-${k}`}
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === k
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'ledger' && (
        <Surface className="overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kode transaksi, deskripsi, atau nomor order..."
                className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
              aria-label="Filter jenis transaksi"
              className="px-3 py-1.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              <option value="ALL">Semua Arus Kas</option>
              <option value="INFLOW">Uang Masuk (Inflow)</option>
              <option value="OUTFLOW">Uang Keluar (Outflow)</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/70 dark:bg-slate-900/50">
                  <th className="py-2.5 px-4">ID Transaksi</th>
                  <th className="py-2.5 px-3">Tanggal</th>
                  <th className="py-2.5 px-3">Kategori</th>
                  <th className="py-2.5 px-3">Deskripsi &amp; Referensi</th>
                  <th className="py-2.5 px-3">Metode</th>
                  <th className="py-2.5 px-4 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTx.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-semibold">{t.transactionCode}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-400">
                      {formatDateID(t.date)}
                    </td>
                    <td className="py-2.5 px-3">{CATEGORY_LABELS[t.category]}</td>
                    <td className="py-2.5 px-3">
                      <div>{t.description}</div>
                      <div className="text-[11px] text-slate-400">
                        {t.relatedOrderNumber ? `Order ${t.relatedOrderNumber} · ` : ''}
                        Sumber: {formatTxSourceLabel(t.sourceType)}
                        {t.status === 'PENDING' && (
                          <span className="ml-1.5 font-semibold text-amber-600 dark:text-amber-400">
                            · PENDING (Belum Cair)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">
                      {formatTxPaymentMethodLabel(t.paymentMethod)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                        t.status === 'PENDING'
                          ? 'text-amber-600 dark:text-amber-400'
                          : t.type === 'INFLOW'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {t.type === 'INFLOW' ? '+' : '-'}
                      {formatIDR(t.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      )}

      {tab === 'pnl' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Surface className="lg:col-span-7 p-5 space-y-3 text-xs">
            <SectionHeader
              title="Laporan Laba Rugi (Profit & Loss)"
              subtitle="Dihitung dari pesanan yang sudah diterima pembeli atau selesai beserta beban retur RTS"
            />
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="py-2.5 flex justify-between font-semibold">
                <span>Pendapatan Penjualan Diakui (Net of Discount)</span>
                <span className="font-mono">{formatIDR(metrics.recognizedRevenue)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-slate-600 dark:text-slate-300">
                <span>Harga Pokok Penjualan (HPP Supplier)</span>
                <span className="font-mono">-{formatIDR(metrics.totalCogs)}</span>
              </div>
              <div className="py-2.5 flex justify-between font-semibold text-emerald-600 dark:text-emerald-400">
                <span>Laba Kotor (Gross Profit)</span>
                <span className="font-mono">{formatIDR(metrics.grossProfit)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-slate-600 dark:text-slate-300">
                <span>Biaya Komisi &amp; Admin Marketplace</span>
                <span className="font-mono">-{formatIDR(metrics.totalMarketplaceFees)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-slate-600 dark:text-slate-300">
                <span>Biaya Iklan &amp; Promosi</span>
                <span className="font-mono">-{formatIDR(metrics.totalAdCosts)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-slate-600 dark:text-slate-300">
                <span>Subsidi &amp; Beban Ongkos Kirim (Termasuk Ongkir Retur RTS)</span>
                <span className="font-mono">-{formatIDR(metrics.totalShippingExpenses)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-slate-600 dark:text-slate-300">
                <span>Biaya Operasional, Kerusakan RTS &amp; Lainnya</span>
                <span className="font-mono">-{formatIDR(metrics.totalOperationalExpenses)}</span>
              </div>
              <div className="py-2.5 flex justify-between text-slate-600 dark:text-slate-300">
                <span>Refund Pelanggan</span>
                <span className="font-mono">-{formatIDR(metrics.totalRefunds)}</span>
              </div>
              <div className="py-3 flex justify-between text-sm font-bold text-blue-600 dark:text-blue-400">
                <span>Laba Bersih (Net Profit · {formatPercent(metrics.profitMarginPercent)})</span>
                <span className="font-mono">{formatIDR(metrics.netProfit)}</span>
              </div>
            </div>
          </Surface>

          <Surface data-testid="finance-rts-summary" className="lg:col-span-5 p-5 space-y-3 text-xs">
            <SectionHeader
              title="Beban Retur & Paket Gagal Kirim (RTS)"
              subtitle="Akumulasi ongkir retur COD, kerugian barang rusak, dan refund"
              action={
                <Button size="sm" variant="secondary" onClick={() => setActivePage('orders')}>
                  Kelola RTS Order
                </Button>
              }
            />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-400">Order RTS / Retur / Refund</div>
                <div className="text-lg font-bold font-mono mt-0.5">{rtsOrders.length}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-400">Total Beban Kerugian RTS</div>
                <div className="text-lg font-bold font-mono mt-0.5 text-red-500">
                  {formatIDR(totalRtsLossAmount)}
                </div>
              </div>
            </div>

            {rtsTransactions.length === 0 && rtsOrders.length === 0 ? (
              <p className="text-slate-400 py-4 text-center">
                Belum ada pencatatan beban RTS. Gunakan tombol RTS pada pesanan gagal kirim di modul Pesanan.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                {rtsTransactions.map((tx) => (
                  <div key={tx.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{tx.description}</div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {tx.transactionCode} · {formatDateID(tx.date)}
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-red-500 shrink-0">
                      -{formatIDR(tx.amount)}
                    </span>
                  </div>
                ))}
                {rtsOrders
                  .filter((o) => !rtsTransactions.some((t) => t.relatedOrderId === o.id))
                  .map((o) => (
                    <div key={o.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-semibold">{o.orderNumber}</div>
                        <div className="text-[11px] text-slate-400">
                          {o.customerName} · {o.fulfillmentStatus}
                          {o.returnReasonCategory
                            ? ` · ${formatReturnReasonCategoryLabel(o.returnReasonCategory)}`
                            : ''}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setSelectedOrderId(o.id)}
                      >
                        Catat Beban
                      </Button>
                    </div>
                  ))}
              </div>
            )}
          </Surface>
        </div>
      )}

      {tab === 'ap_ar' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Surface className="p-4 space-y-3">
            <SectionHeader
              title="Hutang Supplier (Accounts Payable)"
              subtitle={`Total belum lunas: ${formatIDR(metrics.accountsPayable)}`}
            />
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {unpaidPos.length === 0 ? (
                <p className="py-4 text-slate-400">Seluruh PO telah dilunasi.</p>
              ) : (
                unpaidPos.map((po) => (
                  <div key={po.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-mono font-semibold">{po.poNumber}</div>
                      <div className="text-slate-400">
                        {po.supplierName} · Tempo {po.paymentDueDate}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold">
                        {formatIDR(po.totalActualCost || po.totalExpectedCost)}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          requestConfirm({
                            title: 'Lunasi Hutang Supplier (AP)',
                            message: `Tandai PO ${po.poNumber} (${po.supplierName}) senilai ${formatIDR(po.totalActualCost || po.totalExpectedCost)} sebagai lunas dan catat kas keluar?`,
                            confirmLabel: 'Ya, Lunasi PO',
                            onConfirm: () => markPurchaseOrderPaid(po.id),
                          })
                        }
                      >
                        Lunasi
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Surface>

          <Surface className="p-4 space-y-3">
            <SectionHeader
              title="Piutang Pesanan (Accounts Receivable)"
              subtitle={`Total tertunda: ${formatIDR(metrics.accountsReceivable)}`}
            />
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {unpaidOrders.length === 0 ? (
                <p className="py-4 text-slate-400">Tidak ada piutang tertunda.</p>
              ) : (
                unpaidOrders.map((o) => (
                  <div key={o.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-mono font-semibold">{o.orderNumber}</div>
                      <div className="text-slate-400">
                        {o.customerName} · {formatPaymentStatusLabel(o.paymentStatus)}
                        {o.settlementStatus
                          ? ` · ${formatSettlementStatusLabel(o.settlementStatus)}`
                          : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold">
                        {formatIDR(o.totalOrderValue)}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        data-testid={`settle-ar-${o.orderNumber}`}
                        onClick={() =>
                          requestConfirm({
                            title: 'Cairkan Piutang / Settlement Order',
                            message: `Konfirmasi pencairan dana pesanan ${o.orderNumber} (${o.customerName}) senilai ${formatIDR(o.totalOrderValue)} masuk ke kas toko?`,
                            confirmLabel: 'Ya, Cairkan Dana',
                            onConfirm: () =>
                              settleOrderPayment(
                                o.id,
                                `AR-${o.orderNumber.slice(-5)}`,
                                o.totalOrderValue,
                                'Pelunasan / pencairan piutang melalui modul Hutang & Piutang'
                              ),
                          })
                        }
                      >
                        Cairkan Dana
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Surface>
        </div>
      )}

      {tab === 'reconcile' && (
        <div data-testid="finance-reconcile-panel" className="space-y-4">
          <Surface className="p-5 space-y-4 text-xs">
            <SectionHeader
              title="Rekonsiliasi Mutasi Bank & Pencairan Escrow Marketplace"
              subtitle="Unggah CSV mutasi BCA/Mandiri/BRI atau laporan pencairan Shopee/Tokopedia/TikTok untuk mencocokkan pembayaran tertunda (termasuk klaim WA pembeli) serta potongan admin marketplace."
            />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <div>
                <label htmlFor="mut-source" className="block font-medium mb-1">
                  Sumber Mutasi / Escrow
                </label>
                <select
                  id="mut-source"
                  value={mutationSource}
                  onChange={(e) => setMutationSource(e.target.value as BankMutationSource)}
                  className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  {MUTATION_SOURCES.map((src) => (
                    <option key={src.value} value={src.value}>
                      {src.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-2 md:col-span-2">
                <input
                  ref={statementInputRef}
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleUploadStatementFile}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => statementInputRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Unggah CSV Mutasi</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  data-testid="load-sample-mutation-btn"
                  onClick={handleLoadSampleStatement}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Muat Contoh Mutasi</span>
                </Button>
              </div>
            </div>

            <div>
              <label htmlFor="mut-csv-text" className="block font-medium mb-1">
                Data Mutasi CSV (Format: Tanggal,Keterangan,NominalBersih,[PotonganMarketplace])
              </label>
              <textarea
                id="mut-csv-text"
                rows={4}
                value={mutationCsv}
                onChange={(e) => {
                  setMutationCsv(e.target.value);
                  setExcludedMatchIds({});
                }}
                placeholder="2026-12-12,TRSF BCA ORD-2612-1001 BUDI,250000,0"
                className="w-full p-3 rounded-lg font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>

            {parsedMutations.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Hasil Pencocokan Otomatis ({mutationMatches.length} cocok dari {parsedMutations.length} baris mutasi)
                  </div>
                  <Button
                    size="sm"
                    disabled={!perms.canReconcileMutations || selectedMatches.length === 0}
                    data-testid="confirm-reconcile-btn"
                    onClick={handleConfirmReconciliation}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Sahkan &amp; Rekonsiliasi ({selectedMatches.length})</span>
                  </Button>
                </div>

                {mutationMatches.length === 0 ? (
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Belum ada baris mutasi yang cocok dengan pesanan tertunda. Pastikan keterangan memuat nomor order atau nominal tagihan persis.
                    </span>
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 bg-slate-50/70 dark:bg-slate-900/50">
                          <th className="py-2 px-3">Pilih</th>
                          <th className="py-2 px-3">Mutasi &amp; Tanggal</th>
                          <th className="py-2 px-3">Pesanan Cocok</th>
                          <th className="py-2 px-3 text-right">Tagihan</th>
                          <th className="py-2 px-3 text-right">Masuk Bersih</th>
                          <th className="py-2 px-3 text-right">Potongan Kanal</th>
                          <th className="py-2 px-3">Akurasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {mutationMatches.map((m) => {
                          const checked = !excludedMatchIds[m.mutationId];
                          return (
                            <tr key={m.mutationId}>
                              <td className="py-2 px-3">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setExcludedMatchIds((prev) => ({
                                      ...prev,
                                      [m.mutationId]: !e.target.checked,
                                    }))
                                  }
                                  aria-label={`Pilih rekonsiliasi ${m.orderNumber}`}
                                />
                              </td>
                              <td className="py-2 px-3">
                                <div className="font-medium truncate max-w-[220px]">
                                  {m.mutationDescription}
                                </div>
                                <div className="text-[10px] font-mono text-slate-400">
                                  {m.mutationDate} · {m.mutationSource}
                                </div>
                              </td>
                              <td className="py-2 px-3">
                                <div className="font-mono font-semibold">{m.orderNumber}</div>
                                <div className="text-[11px] text-slate-400">{m.customerName}</div>
                              </td>
                              <td className="py-2 px-3 text-right font-mono">
                                {formatIDR(m.expectedAmount)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                                {formatIDR(m.receivedAmount)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-amber-600 dark:text-amber-400">
                                {m.marketplaceFeeVariance > 0
                                  ? `-${formatIDR(m.marketplaceFeeVariance)}`
                                  : '-'}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px]">{m.confidence}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </Surface>
        </div>
      )}

      {tab === 'settlements' && <MarketplaceSettlementPanel />}

      {tab === 'audit' && <AuditLogAndApprovalPanel />}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Catat Transaksi Keuangan Manual"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRecord} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Arus Kas</label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as 'INFLOW' | 'OUTFLOW')}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="OUTFLOW">Pengeluaran (Outflow)</option>
                <option value="INFLOW">Pemasukan (Inflow)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Kategori</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TransactionCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Nominal (IDR)</label>
              <input
                type="number"
                min={1000}
                required
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Metode</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="TRANSFER_BCA">Transfer BCA</option>
                <option value="QRIS">QRIS</option>
                <option value="MARKETPLACE_ESCROW">Escrow Marketplace</option>
                <option value="KAS">Kas Tunai</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Deskripsi</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Top-up Iklan TikTok Ads"
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Transaksi</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
