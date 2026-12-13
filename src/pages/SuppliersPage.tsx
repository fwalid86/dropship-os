import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Edit3,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { Supplier } from '../types/domain';
import { extractUniqueHubCities } from '../utils/hubFilter';
import { formatDateID, formatIDR } from '../utils/formatters';
import { formatSupplierStatusLabel } from '../utils/processFlow';
import { evaluateSupplierReliability } from '../utils/supplierReliability';
import {
  WhatsAppQuickLaunchContext,
  WhatsAppQuickModal,
} from '../components/communication/WhatsAppQuickModal';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
  Surface,
} from '../components/ui/Primitives';

export function SuppliersPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const suppliers = useAppStore((s) => s.suppliers);
  const products = useAppStore((s) => s.products);
  const orders = useAppStore((s) => s.orders);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const shipments = useAppStore((s) => s.shipments);
  const priceHistory = useAppStore((s) => s.priceHistory);
  const selectedSupplierId = useAppStore((s) => s.selectedSupplierId);
  const setSelectedSupplierId = useAppStore((s) => s.setSelectedSupplierId);
  const addSupplier = useAppStore((s) => s.addSupplier);
  const updateSupplier = useAppStore((s) => s.updateSupplier);
  const deleteSupplier = useAppStore((s) => s.deleteSupplier);

  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | Supplier['status']>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [waModalCtx, setWaModalCtx] = useState<WhatsAppQuickLaunchContext | null>(null);

  // Form fields
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [categoriesStr, setCategoriesStr] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('Tempo 7 Hari');
  const [shippingTerms, setShippingTerms] = useState('JNE / SiCepat');
  const [avgProcessingHours, setAvgProcessingHours] = useState(16);
  const [rating, setRating] = useState(4.6);
  const [status, setStatus] = useState<Supplier['status']>('ACTIVE');
  const [notes, setNotes] = useState('');

  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );

  const hubCities = useMemo(
    () => extractUniqueHubCities(bizSuppliers),
    [bizSuppliers]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bizSuppliers.filter((s) => {
      if (cityFilter !== 'ALL' && s.city.trim() !== cityFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q)
      );
    });
  }, [bizSuppliers, search, cityFilter, statusFilter]);

  const activeSupplier = useMemo(
    () => bizSuppliers.find((s) => s.id === selectedSupplierId) || null,
    [bizSuppliers, selectedSupplierId]
  );

  const openCreate = () => {
    setEditing(null);
    setCode(`SUP-ID-${String(bizSuppliers.length + 7).padStart(2, '0')}`);
    setName('');
    setBusinessName('');
    setContactPerson('');
    setPhone('');
    setWhatsapp('62812');
    setEmail('');
    setCity('Jakarta');
    setAddress('');
    setCategoriesStr('Perlengkapan Rumah');
    setPaymentTerms('Tempo 7 Hari');
    setShippingTerms('JNE / SiCepat');
    setAvgProcessingHours(18);
    setRating(4.5);
    setStatus('ACTIVE');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (sup: Supplier) => {
    setEditing(sup);
    setCode(sup.code);
    setName(sup.name);
    setBusinessName(sup.businessName);
    setContactPerson(sup.contactPerson);
    setPhone(sup.phone);
    setWhatsapp(sup.whatsapp);
    setEmail(sup.email);
    setCity(sup.city);
    setAddress(sup.address);
    setCategoriesStr(sup.categories.join(', '));
    setPaymentTerms(sup.paymentTerms);
    setShippingTerms(sup.shippingTerms);
    setAvgProcessingHours(sup.avgProcessingHours);
    setRating(sup.rating);
    setStatus(sup.status);
    setNotes(sup.notes);
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      code: code.trim(),
      name: name.trim(),
      businessName: businessName.trim() || name.trim(),
      contactPerson: contactPerson.trim(),
      phone: phone.trim(),
      whatsapp: whatsapp.trim(),
      email: email.trim(),
      city: city.trim(),
      address: address.trim(),
      categories: categoriesStr
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      paymentTerms,
      shippingTerms,
      avgProcessingHours: Number(avgProcessingHours),
      rating: Number(rating),
      status,
      notes,
    };

    const targetEditing = editing;
    requestConfirm({
      title: targetEditing ? 'Simpan Perubahan Supplier' : 'Tambah Supplier Baru',
      message: targetEditing
        ? `Simpan perubahan profil dan ketentuan untuk supplier "${payload.name}" (${payload.city})?`
        : `Tambahkan mitra supplier baru "${payload.name}" (${payload.city}) ke jaringan supplier?`,
      confirmLabel: targetEditing ? 'Ya, Simpan Perubahan' : 'Ya, Tambah Supplier',
      onConfirm: () => {
        if (targetEditing) {
          updateSupplier(targetEditing.id, payload);
        } else {
          addSupplier(payload);
        }
        setFormOpen(false);
      },
    });
  };

  // Detail view for a selected supplier
  if (activeSupplier) {
    const suppliedProducts = products.filter((p) =>
      p.supplierLinks.some((l) => l.supplierId === activeSupplier.id)
    );
    const supplierOrders = orders.filter((o) =>
      o.items.some((i) => i.supplierId === activeSupplier.id)
    );
    const prodIds = new Set(suppliedProducts.map((p) => p.id));
    const relevantPrices = priceHistory.filter((ph) => prodIds.has(ph.productId));

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button variant="secondary" size="sm" onClick={() => setSelectedSupplierId(null)}>
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali</span>
            </Button>
            <div>
              <h1 className="text-xl font-bold">{activeSupplier.name}</h1>
              <p className="text-xs text-slate-500">
                {activeSupplier.code} · {activeSupplier.businessName} · {activeSupplier.city}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setWaModalCtx({
                  partyType: 'SUPPLIER',
                  partyId: activeSupplier.id,
                  partyName: activeSupplier.name,
                  phone: activeSupplier.whatsapp || activeSupplier.phone,
                  intent: 'TANYA_STOK',
                })
              }
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
              <span>Tanya Stok (WA)</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setWaModalCtx({
                  partyType: 'SUPPLIER',
                  partyId: activeSupplier.id,
                  partyName: activeSupplier.name,
                  phone: activeSupplier.whatsapp || activeSupplier.phone,
                  intent: 'TANYA_STATUS_PROSES',
                })
              }
            >
              <span>Cek Proses (WA)</span>
            </Button>
            <Button size="sm" variant="secondary" onClick={() => openEdit(activeSupplier)}>
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Profil</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3.5">
          {(() => {
            const rel = evaluateSupplierReliability({
              supplier: activeSupplier,
              purchaseOrders,
              shipments,
              orders,
            });
            return (
              <Surface className="p-4 border-blue-500/30 bg-blue-500/5">
                <div className="text-xs text-slate-400">Skor Keandalan (SLA)</div>
                <div className="text-xl font-bold font-mono mt-1 text-blue-600 dark:text-blue-400">
                  Grade {rel.grade} · {rel.score}/100
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {rel.label} · On-Time {rel.onTimeRatePercent}%
                </div>
              </Surface>
            );
          })()}
          <Surface className="p-4">
            <div className="text-xs text-slate-400">Rating Mitra</div>
            <div className="text-xl font-bold font-mono mt-1">{activeSupplier.rating.toFixed(1)} / 5.0</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Status: {formatSupplierStatusLabel(activeSupplier.status)}
            </div>
          </Surface>
          <Surface className="p-4">
            <div className="text-xs text-slate-400">Rata-rata Proses</div>
            <div className="text-xl font-bold font-mono mt-1">{activeSupplier.avgProcessingHours} jam</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Dari PO terbit ke resi</div>
          </Surface>
          <Surface className="p-4">
            <div className="text-xs text-slate-400">Keterlambatan</div>
            <div className="text-xl font-bold font-mono mt-1">{activeSupplier.lateShipmentsCount}x</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Komplain: {activeSupplier.complaintsCount} kasus</div>
          </Surface>
          <Surface className="p-4">
            <div className="text-xs text-slate-400">Pesanan Terkait</div>
            <div className="text-xl font-bold font-mono mt-1">{supplierOrders.length}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{suppliedProducts.length} SKU dipasok</div>
          </Surface>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Surface className="p-4 space-y-2.5 text-xs">
            <SectionHeader title="Profil & Ketentuan" />
            <div>
              <span className="text-slate-400">PIC:</span> {activeSupplier.contactPerson}
            </div>
            <div>
              <span className="text-slate-400">Telepon / WA:</span> {activeSupplier.phone} ·{' '}
              {activeSupplier.whatsapp}
            </div>
            <div>
              <span className="text-slate-400">Email:</span> {activeSupplier.email}
            </div>
            <div>
              <span className="text-slate-400">Alamat:</span> {activeSupplier.address}
            </div>
            <div>
              <span className="text-slate-400">Pembayaran:</span> {activeSupplier.paymentTerms}
            </div>
            <div>
              <span className="text-slate-400">Pengiriman:</span> {activeSupplier.shippingTerms}
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-slate-400 mb-1">Catatan Internal:</div>
              <p className="text-slate-700 dark:text-slate-300">{activeSupplier.notes || '-'}</p>
            </div>
          </Surface>

          <Surface className="lg:col-span-2 p-4 space-y-4">
            <SectionHeader title="Produk & Harga Saat Ini" />
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {suppliedProducts.map((p) => {
                const link = p.supplierLinks.find((l) => l.supplierId === activeSupplier.id)!;
                return (
                  <div key={p.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{p.name}</div>
                      <div className="text-slate-400 font-mono">
                        {p.sku} · Stok tersedia: {link.stockAvailable}
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="font-semibold">{formatIDR(link.purchasePrice)}</div>
                      <div className="text-[11px] text-slate-400">
                        Harga jual: {formatIDR(p.sellingPrice)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {relevantPrices.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                <h4 className="text-xs font-semibold mb-2">Riwayat Perubahan Harga Beli</h4>
                <div className="space-y-1.5 text-xs">
                  {relevantPrices.map((ph) => (
                    <div key={ph.id} className="flex items-center justify-between">
                      <span>{ph.note}</span>
                      <span className="font-mono">
                        {formatIDR(ph.price)} · {formatDateID(ph.recordedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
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
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Manajemen & Jaringan Supplier
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pantau SLA pemrosesan, harga beli, stok supplier, dan bandingkan alternatif pemasok.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setCompareOpen(true)}>
            Bandingkan Supplier
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Supplier</span>
          </Button>
        </div>
      </div>

      {/* Search & Filter */}
      <Surface className="p-3.5 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama supplier, kota, PIC, atau kode..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
        </div>
        <select
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          aria-label="Filter kota hub supplier"
          className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
        >
          <option value="ALL">Semua Kota Hub</option>
          {hubCities.map((c) => (
            <option key={c} value={c}>
              Hub {c}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          aria-label="Filter status supplier"
          className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
        >
          <option value="ALL">Semua Status</option>
          <option value="ACTIVE">Aktif</option>
          <option value="PAUSED">Dijeda</option>
          <option value="BLACKLISTED">Nonaktif</option>
        </select>
      </Surface>

      {/* Supplier Cards Grid */}
      {filtered.length === 0 ? (
        <Surface>
          <EmptyState
            icon={<Building2 className="w-5 h-5" />}
            title="Supplier tidak ditemukan"
            description="Tambahkan mitra supplier baru untuk mulai memasok produk."
            action={
              <Button size="sm" onClick={openCreate}>
                Tambah Supplier
              </Button>
            }
          />
        </Surface>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((sup) => {
            const suppliedProds = products.filter((p) =>
              p.supplierLinks.some((l) => l.supplierId === sup.id)
            );
            const skuCount = suppliedProds.length;
            const supProdIds = new Set(suppliedProds.map((p) => p.id));
            const supPriceChanges = priceHistory.filter((ph) => supProdIds.has(ph.productId));
            const reliability = evaluateSupplierReliability({
              supplier: sup,
              purchaseOrders,
              shipments,
              orders,
            });
            const relColor =
              reliability.grade === 'S' || reliability.grade === 'A'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : reliability.grade === 'B'
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300';
            return (
              <Surface key={sup.id} className="p-4 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <button
                        type="button"
                        onClick={() => setSelectedSupplierId(sup.id)}
                        className="text-sm font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 text-left cursor-pointer"
                      >
                        {sup.name}
                      </button>
                      <div className="text-[11px] font-mono text-slate-400">
                        {sup.code} · {formatSupplierStatusLabel(sup.status)}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold ${relColor}`}>
                        Grade {reliability.grade} · {reliability.score}/100
                      </span>
                      <div className="flex items-center gap-1 text-xs font-mono font-semibold text-amber-500">
                        <Star className="w-3 h-3 fill-current" />
                        <span>{sup.rating.toFixed(1)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{sup.city}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {sup.contactPerson} · {sup.whatsapp}
                      </span>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-500">
                    {sup.categories.join(' · ')}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    On-time {reliability.onTimeRatePercent}% · PO Selesai {reliability.poCompletionRatePercent}%
                  </div>
                  {supPriceChanges.length > 0 && (
                    <div className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                      {supPriceChanges.length} riwayat perubahan harga modal tercatat
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <div className="font-mono text-slate-500">
                    {skuCount} SKU · {sup.avgProcessingHours}j proses
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setWaModalCtx({
                          partyType: 'SUPPLIER',
                          partyId: sup.id,
                          partyName: sup.name,
                          phone: sup.whatsapp || sup.phone,
                          intent: 'TANYA_STOK',
                        })
                      }
                      aria-label={`WhatsApp ${sup.name}`}
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                      <span>WA</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setSelectedSupplierId(sup.id)}
                    >
                      Detail
                    </Button>
                    <button
                      type="button"
                      onClick={() => openEdit(sup)}
                      aria-label={`Edit ${sup.name}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(sup)}
                      aria-label={`Hapus ${sup.name}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </Surface>
            );
          })}
        </div>
      )}

      {/* Supplier Comparison Modal */}
      <Modal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Perbandingan Performa & Harga Supplier"
        maxWidth="max-w-3xl"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                <th className="py-2 pr-3">Supplier</th>
                <th className="py-2 px-3">Kota</th>
                <th className="py-2 px-3 text-right">Skor Andal</th>
                <th className="py-2 px-3 text-right">On-Time</th>
                <th className="py-2 px-3 text-right">Proses</th>
                <th className="py-2 px-3 text-right">Rating</th>
                <th className="py-2 pl-3">Termin Bayar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {bizSuppliers
                .map((s) => ({
                  supplier: s,
                  rel: evaluateSupplierReliability({
                    supplier: s,
                    purchaseOrders,
                    shipments,
                    orders,
                  }),
                }))
                .sort((a, b) => b.rel.score - a.rel.score)
                .map(({ supplier: s, rel }) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-3 font-semibold">{s.name}</td>
                    <td className="py-2.5 px-3">{s.city}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-blue-600 dark:text-blue-400">
                      {rel.grade} · {rel.score}/100
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{rel.onTimeRatePercent}%</td>
                    <td className="py-2.5 px-3 text-right font-mono">{s.avgProcessingHours} jam</td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold">{s.rating.toFixed(1)}</td>
                    <td className="py-2.5 pl-3 text-slate-500">{s.paymentTerms}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Modal>

      {/* Add/Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Supplier: ${editing.name}` : 'Tambah Supplier Baru'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Kode Supplier</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Nama Toko / Supplier</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Sentra Home Jakarta"
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Badan Usaha</label>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="PT / CV..."
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Nama Kontak (PIC)</label>
              <input
                type="text"
                required
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">WhatsApp</label>
              <input
                type="text"
                required
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Kota</label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Alamat Lengkap</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Kategori Produk (koma)</label>
              <input
                type="text"
                value={categoriesStr}
                onChange={(e) => setCategoriesStr(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Termin Bayar</label>
              <input
                type="text"
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Proses (Jam)</label>
              <input
                type="number"
                min={1}
                value={avgProcessingHours}
                onChange={(e) => setAvgProcessingHours(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Rating</label>
              <input
                type="number"
                step="0.1"
                min={1}
                max={5}
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Supplier['status'])}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="ACTIVE">Aktif</option>
                <option value="PAUSED">Dijeda</option>
                <option value="BLACKLISTED">Nonaktif</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Catatan</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Supplier</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteSupplier(deleteTarget.id);
        }}
        title="Hapus Supplier"
        message={`Hapus mitra "${deleteTarget?.name}" dari daftar supplier aktif?`}
        confirmLabel="Hapus Supplier"
        danger
      />

      <WhatsAppQuickModal
        open={Boolean(waModalCtx)}
        onClose={() => setWaModalCtx(null)}
        context={waModalCtx}
      />
    </div>
  );
}
