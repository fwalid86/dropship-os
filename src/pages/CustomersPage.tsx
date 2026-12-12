import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  MessageCircle,
  Plus,
  Search,
  UserPlus,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { Customer } from '../types/domain';
import { calculateCustomerLtv } from '../utils/businessLogic';
import { formatDateID, formatIDR } from '../utils/formatters';
import {
  formatCustomerNoteTypeLabel,
  formatCustomerSegmentLabel,
} from '../utils/processFlow';
import {
  WhatsAppQuickLaunchContext,
  WhatsAppQuickModal,
} from '../components/communication/WhatsAppQuickModal';
import {
  Button,
  EmptyState,
  Modal,
  OrderStatusText,
  SectionHeader,
  Surface,
} from '../components/ui/Primitives';

export function CustomersPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const customers = useAppStore((s) => s.customers);
  const orders = useAppStore((s) => s.orders);
  const selectedCustomerId = useAppStore((s) => s.selectedCustomerId);
  const setSelectedCustomerId = useAppStore((s) => s.setSelectedCustomerId);
  const addCustomer = useAppStore((s) => s.addCustomer);
  const addCustomerNote = useAppStore((s) => s.addCustomerNote);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const [search, setSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<'ALL' | Customer['segment']>('ALL');
  const [formOpen, setFormOpen] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [street, setStreet] = useState('');
  const [province, setProvince] = useState('DKI Jakarta');
  const [segment, setSegment] = useState<Customer['segment']>('NEW');

  const [noteInput, setNoteInput] = useState('');
  const [noteType, setNoteType] = useState<'NOTE' | 'COMPLAINT' | 'FOLLOW_UP'>('NOTE');
  const [waModalCtx, setWaModalCtx] = useState<WhatsAppQuickLaunchContext | null>(null);

  const bizCustomers = useMemo(
    () => customers.filter((c) => c.businessId === activeBusinessId),
    [customers, activeBusinessId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bizCustomers.filter((c) => {
      if (segmentFilter !== 'ALL' && c.segment !== segmentFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [bizCustomers, search, segmentFilter]);

  const activeCustomer = useMemo(
    () => bizCustomers.find((c) => c.id === selectedCustomerId) || null,
    [bizCustomers, selectedCustomerId]
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    const customerPayload = {
      name: name.trim(),
      phone: phone.trim(),
      whatsapp: phone.replace(/[^0-9]/g, ''),
      email: email.trim() || 'pelanggan@mail.id',
      city: city.trim() || 'Jakarta',
      segment,
      tags: ['Pelanggan Baru'],
      addresses: [
        {
          id: `addr-${Date.now()}`,
          label: 'Alamat Utama',
          recipient: name.trim(),
          phone: phone.trim(),
          street: street.trim() || 'Alamat belum lengkap',
          city: city.trim() || 'Jakarta',
          province,
          postalCode: '12100',
          isDefault: true,
        },
      ],
      notes: [],
      followUpDate: null,
    };
    requestConfirm({
      title: 'Tambah Pelanggan Baru',
      message: `Simpan data pelanggan "${customerPayload.name}" (${customerPayload.phone}) ke direktori CRM?`,
      confirmLabel: 'Ya, Simpan Pelanggan',
      onConfirm: () => {
        addCustomer(customerPayload);
        setFormOpen(false);
        setName('');
        setPhone('');
        setEmail('');
        setStreet('');
      },
    });
  };

  if (activeCustomer) {
    const ltv = calculateCustomerLtv(orders, activeCustomer.id);
    const custOrders = orders.filter((o) => o.customerId === activeCustomer.id);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button variant="secondary" size="sm" onClick={() => setSelectedCustomerId(null)}>
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali</span>
            </Button>
            <div>
              <h1 className="text-xl font-bold">{activeCustomer.name}</h1>
              <p className="text-xs text-slate-500">
                {formatCustomerSegmentLabel(activeCustomer.segment)} · {activeCustomer.city} ·{' '}
                {activeCustomer.tags.join(' / ')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setWaModalCtx({
                  partyType: 'CUSTOMER',
                  partyId: activeCustomer.id,
                  partyName: activeCustomer.name,
                  phone: activeCustomer.whatsapp || activeCustomer.phone,
                  intent: 'KIRIM_STATUS_PESANAN',
                  orderId: custOrders[0]?.id,
                })
              }
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
              <span>Kirim Status Pesanan (WA)</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setWaModalCtx({
                  partyType: 'CUSTOMER',
                  partyId: activeCustomer.id,
                  partyName: activeCustomer.name,
                  phone: activeCustomer.whatsapp || activeCustomer.phone,
                  intent: 'KIRIM_STATUS_STOK',
                  orderId: custOrders[0]?.id,
                })
              }
            >
              <span>Kirim Status Stok (WA)</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <Surface className="p-4">
            <div className="text-xs text-slate-400">Customer Lifetime Value (Aktual)</div>
            <div className="text-xl font-bold font-mono mt-1 text-emerald-600 dark:text-emerald-400">
              {formatIDR(ltv.totalSpent)}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Dari {ltv.orderCount} pesanan tercatat
            </div>
          </Surface>
          <Surface className="p-4">
            <div className="text-xs text-slate-400">Frekuensi Belanja</div>
            <div className="text-xl font-bold font-mono mt-1">{ltv.orderCount}x Order</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {ltv.completedCount} selesai/terkirim
            </div>
          </Surface>
          <Surface className="p-4">
            <div className="text-xs text-slate-400">Kontak & Pengingat</div>
            <div className="text-sm font-mono font-semibold mt-1">{activeCustomer.phone}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Follow-up:{' '}
              {activeCustomer.followUpDate
                ? formatDateID(activeCustomer.followUpDate)
                : 'Tidak dijadwalkan'}
            </div>
          </Surface>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Surface className="p-4 space-y-4 text-xs">
            <div>
              <SectionHeader title="Buku Alamat" />
              <div className="mt-2 space-y-2">
                {activeCustomer.addresses.map((a) => (
                  <div
                    key={a.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="font-semibold">
                      {a.label} · {a.recipient}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {a.street}, {a.city}, {a.province} {a.postalCode}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <SectionHeader title="Catatan & Keluhan" />
              <div className="flex gap-2">
                <select
                  value={noteType}
                  onChange={(e) => setNoteType(e.target.value as typeof noteType)}
                  className="px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="NOTE">Catatan</option>
                  <option value="COMPLAINT">Komplain</option>
                  <option value="FOLLOW_UP">Tindak Lanjut</option>
                </select>
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Tulis catatan..."
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
                <Button
                  size="sm"
                  onClick={() => {
                    if (!noteInput.trim()) return;
                    const custId = activeCustomer.id;
                    const custName = activeCustomer.name;
                    const noteText = noteInput.trim();
                    const typeSelected = noteType;
                    requestConfirm({
                      title: 'Simpan Catatan Pelanggan',
                      message: `Tambahkan catatan ${formatCustomerNoteTypeLabel(typeSelected)} ke profil ${custName}?`,
                      confirmLabel: 'Ya, Simpan Catatan',
                      onConfirm: () => {
                        addCustomerNote(custId, noteText, typeSelected);
                        setNoteInput('');
                      },
                    });
                  }}
                >
                  Simpan
                </Button>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {activeCustomer.notes.map((n) => (
                  <div
                    key={n.id}
                    className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="font-semibold">
                      {formatCustomerNoteTypeLabel(n.type)} · {n.author}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 mt-0.5">{n.content}</div>
                  </div>
                ))}
              </div>
            </div>
          </Surface>

          <Surface className="lg:col-span-2 p-4">
            <SectionHeader title="Riwayat Pembelian Pelanggan" />
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {custOrders.map((o) => (
                <div key={o.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedOrderId(o.id);
                        setActivePage('orders');
                      }}
                      className="font-mono font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {o.orderNumber}
                    </button>
                    <div className="text-slate-400">
                      {o.items.map((i) => i.productName).join(', ')} · {formatDateID(o.orderDate)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-semibold">{formatIDR(o.totalOrderValue)}</div>
                    <OrderStatusText status={o.fulfillmentStatus} />
                  </div>
                </div>
              ))}
            </div>
          </Surface>
        </div>

        <WhatsAppQuickModal
          open={Boolean(waModalCtx)}
          onClose={() => setWaModalCtx(null)}
          context={waModalCtx}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">CRM & Direktori Pelanggan</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Nilai Lifetime Value (CLV) dihitung langsung dari riwayat transaksi aktual pelanggan.
          </p>
        </div>
        <Button size="sm" onClick={() => setFormOpen(true)}>
          <UserPlus className="w-3.5 h-3.5" />
          <span>Tambah Pelanggan</span>
        </Button>
      </div>

      <Surface className="p-3.5 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama pelanggan, kota, nomor telepon, atau tag..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
        </div>
        <select
          value={segmentFilter}
          onChange={(e) => setSegmentFilter(e.target.value as typeof segmentFilter)}
          aria-label="Filter segmen pelanggan"
          className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
        >
          <option value="ALL">Semua Segmen</option>
          <option value="VIP">Pelanggan VIP</option>
          <option value="REPEAT">Pelanggan Tetap</option>
          <option value="NEW">Pelanggan Baru</option>
          <option value="AT_RISK">Perlu Perhatian</option>
        </select>
      </Surface>

      <Surface className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            title="Tidak ada pelanggan cocok"
            description="Tambahkan pelanggan baru atau ubah kata kunci pencarian."
            action={
              <Button size="sm" onClick={() => setFormOpen(true)}>
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Pelanggan</span>
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/70 dark:bg-slate-900/50">
                  <th className="py-2.5 px-4">Pelanggan</th>
                  <th className="py-2.5 px-3">Kota</th>
                  <th className="py-2.5 px-3">Segmen</th>
                  <th className="py-2.5 px-3 text-right">Order</th>
                  <th className="py-2.5 px-3 text-right">Total Belanja (CLV)</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((c) => {
                  const ltv = calculateCustomerLtv(orders, c.id);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => setSelectedCustomerId(c.id)}
                          className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {c.name}
                        </button>
                        <div className="text-[11px] text-slate-400 font-mono">{c.phone}</div>
                      </td>
                      <td className="py-2.5 px-3">{c.city}</td>
                      <td className="py-2.5 px-3 font-medium">
                        {formatCustomerSegmentLabel(c.segment)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">{ltv.orderCount}x</td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                        {formatIDR(ltv.totalSpent)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              const latestCustOrder = orders.find((o) => o.customerId === c.id);
                              setWaModalCtx({
                                partyType: 'CUSTOMER',
                                partyId: c.id,
                                partyName: c.name,
                                phone: c.whatsapp || c.phone,
                                intent: 'KIRIM_STATUS_PESANAN',
                                orderId: latestCustOrder?.id,
                              });
                            }}
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                            <span>WA</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setSelectedCustomerId(c.id)}
                          >
                            Profil CRM
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Surface>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Tambah Pelanggan Baru"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Nama Lengkap</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">No. Telepon / WA</label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812-xxxx-xxxx"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Segmen</label>
              <select
                value={segment}
                onChange={(e) => setSegment(e.target.value as Customer['segment'])}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="NEW">Pelanggan Baru</option>
                <option value="REPEAT">Pelanggan Tetap</option>
                <option value="VIP">Pelanggan VIP</option>
                <option value="AT_RISK">Perlu Perhatian</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Kota</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Provinsi</label>
              <input
                type="text"
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Alamat Jalan</label>
            <input
              type="text"
              value={street}
              onChange={(e) => setStreet(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Pelanggan</Button>
          </div>
        </form>
      </Modal>

      <WhatsAppQuickModal
        open={Boolean(waModalCtx)}
        onClose={() => setWaModalCtx(null)}
        context={waModalCtx}
      />
    </div>
  );
}
