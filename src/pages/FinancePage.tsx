import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { TransactionCategory } from '../types/domain';
import { calculateDashboardMetrics } from '../utils/businessLogic';
import { formatDateID, formatIDR, formatPercent } from '../utils/formatters';
import {
  formatPaymentStatusLabel,
  formatTxPaymentMethodLabel,
  formatTxSourceLabel,
} from '../utils/processFlow';
import { Button, Modal, SectionHeader, Surface } from '../components/ui/Primitives';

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

export function FinancePage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const orders = useAppStore((s) => s.orders);
  const transactions = useAppStore((s) => s.transactions);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const recordTransaction = useAppStore((s) => s.recordTransaction);
  const markPurchaseOrderPaid = useAppStore((s) => s.markPurchaseOrderPaid);

  const [tab, setTab] = useState<'ledger' | 'pnl' | 'ap_ar'>('ledger');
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
          o.paymentStatus !== 'PAID' &&
          o.fulfillmentStatus !== 'CANCELLED' &&
          o.fulfillmentStatus !== 'REFUNDED'
      ),
    [bizOrders]
  );

  const handleRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || amount <= 0) return;
    recordTransaction({
      date: new Date().toISOString(),
      category,
      description: description.trim(),
      amount: Number(amount),
      type: txType,
      paymentMethod,
      status: 'SETTLED',
      sourceType: 'ACTUAL',
    });
    setModalOpen(false);
    setDescription('');
    setAmount(250000);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Keuangan, Arus Kas & Laba Rugi
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Memisahkan Nilai Pesanan, Kas Diterima, Pendapatan Diakui, Piutang, Hutang Supplier, dan Laba Bersih Aktual.
          </p>
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="w-3.5 h-3.5" />
          <span>Catat Transaksi</span>
        </Button>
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
      <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        {(
          [
            ['ledger', 'Buku Besar Transaksi'],
            ['pnl', 'Laporan Laba Rugi (P&L)'],
            ['ap_ar', 'Hutang & Piutang'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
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
                  <th className="py-2.5 px-3">Deskripsi & Referensi</th>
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
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">
                      {formatTxPaymentMethodLabel(t.paymentMethod)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                        t.type === 'INFLOW'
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
        <Surface className="p-5 max-w-2xl space-y-3 text-xs">
          <SectionHeader
            title="Laporan Laba Rugi (Profit & Loss)"
            subtitle="Dihitung dari pesanan yang sudah diterima pembeli atau selesai"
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
              <span>Biaya Komisi & Admin Marketplace</span>
              <span className="font-mono">-{formatIDR(metrics.totalMarketplaceFees)}</span>
            </div>
            <div className="py-2.5 flex justify-between text-slate-600 dark:text-slate-300">
              <span>Biaya Iklan & Promosi</span>
              <span className="font-mono">-{formatIDR(metrics.totalAdCosts)}</span>
            </div>
            <div className="py-2.5 flex justify-between text-slate-600 dark:text-slate-300">
              <span>Subsidi Ongkos Kirim</span>
              <span className="font-mono">-{formatIDR(metrics.totalShippingExpenses)}</span>
            </div>
            <div className="py-2.5 flex justify-between text-slate-600 dark:text-slate-300">
              <span>Biaya Operasional & Lainnya</span>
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
                      <Button size="sm" variant="secondary" onClick={() => markPurchaseOrderPaid(po.id)}>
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
                      </div>
                    </div>
                    <div className="font-mono font-semibold">
                      {formatIDR(o.totalOrderValue)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Surface>
        </div>
      )}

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
