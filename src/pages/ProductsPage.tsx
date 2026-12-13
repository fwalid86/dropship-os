import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { Product } from '../types/domain';
import { calculateUnitEconomics } from '../utils/businessLogic';
import { productBelongsToHub } from '../utils/hubFilter';
import { formatDateID, formatIDR, formatPercent } from '../utils/formatters';
import { evaluateProductMarginStatus } from '../utils/priceAlert';
import { compareSuppliersForProduct } from '../utils/supplierReliability';
import { HubSupplierFilter } from '../components/logistics/HubSupplierFilter';
import { MarketplaceInventorySyncPanel } from '../components/marketplace/MarketplaceInventorySyncPanel';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Modal,
  ProductThumb,
  Surface,
} from '../components/ui/Primitives';

export function ProductsPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const orders = useAppStore((s) => s.orders);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const shipments = useAppStore((s) => s.shipments);
  const priceHistory = useAppStore((s) => s.priceHistory);
  const selectedHubSupplierId = useAppStore((s) => s.selectedHubSupplierId);
  const setSelectedHubSupplierId = useAppStore((s) => s.setSelectedHubSupplierId);
  const addProduct = useAppStore((s) => s.addProduct);
  const updateProduct = useAppStore((s) => s.updateProduct);
  const deleteProduct = useAppStore((s) => s.deleteProduct);
  const pushToast = useAppStore((s) => s.pushToast);

  const [pageMode, setPageMode] = useState<'catalog' | 'marketplace_sync'>('catalog');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DRAFT' | 'ARCHIVED'>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState('NL-NEW-99,Organiser Meja Bambu,Dekorasi Meja,145000,78000');

  // Form states
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Perlengkapan Rumah');
  const [description, setDescription] = useState('');
  const [sellingPrice, setSellingPrice] = useState(150000);
  const [supplierId, setSupplierId] = useState('');
  const [purchasePrice, setPurchasePrice] = useState(85000);
  const [supplierStock, setSupplierStock] = useState(40);
  const [altSupplierId, setAltSupplierId] = useState('');
  const [altPurchasePrice, setAltPurchasePrice] = useState(90000);
  const [weightGrams, setWeightGrams] = useState(350);
  const [dimensionsCm, setDimensionsCm] = useState('20x15x10');
  const [mpFeePct, setMpFeePct] = useState(6.5);
  const [shipSubsidy, setShipSubsidy] = useState(5000);
  const [adCost, setAdCost] = useState(12000);
  const [variantNames, setVariantNames] = useState('Standar, Hitam Matte');
  const [status, setStatus] = useState<Product['status']>('ACTIVE');

  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );
  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );

  const categories = useMemo(
    () => Array.from(new Set(bizProducts.map((p) => p.category))),
    [bizProducts]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bizProducts.filter((p) => {
      if (!productBelongsToHub(p, selectedHubSupplierId)) return false;
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [bizProducts, selectedHubSupplierId, search, categoryFilter, statusFilter]);

  const liveCalc = useMemo(
    () =>
      calculateUnitEconomics({
        sellingPrice: Number(sellingPrice) || 0,
        purchaseCost: Number(purchasePrice) || 0,
        marketplaceFeePercent: Number(mpFeePct) || 0,
        shippingSubsidy: Number(shipSubsidy) || 0,
        adCostPerUnit: Number(adCost) || 0,
      }),
    [sellingPrice, purchasePrice, mpFeePct, shipSubsidy, adCost]
  );

  const marginAlerts = useMemo(() => {
    return bizProducts
      .map((p) => {
        const cost = p.supplierLinks[0]?.purchasePrice ?? 0;
        const econ = calculateUnitEconomics({
          sellingPrice: p.sellingPrice,
          purchaseCost: cost,
          marketplaceFeePercent: p.estimatedMarketplaceFeePercent,
          shippingSubsidy: p.estimatedShippingSubsidy,
          adCostPerUnit: p.estimatedAdCostPerUnit,
        });
        const latestHike = priceHistory.find(
          (ph) =>
            ph.productId === p.id &&
            (ph.note.includes('+') ||
              ph.note.includes('NEGATIVE_MARGIN') ||
              ph.note.includes('THIN_MARGIN') ||
              ph.note.includes('PRICE_HIKE'))
        );
        return {
          product: p,
          econ,
          latestHike,
          isNegative: econ.estimatedNetProfitPerUnit <= 0,
          isThin: econ.estimatedNetMarginPercent < 12,
        };
      })
      .filter((x) => x.isNegative || x.isThin || Boolean(x.latestHike));
  }, [bizProducts, priceHistory]);

  const openCreateModal = () => {
    setEditingProduct(null);
    setSku(`NL-PRD-${String(bizProducts.length + 17).padStart(2, '0')}`);
    setName('');
    setCategory('Perlengkapan Rumah');
    setDescription('');
    setSellingPrice(165000);
    setSupplierId(bizSuppliers[0]?.id || suppliers[0]?.id || '');
    setPurchasePrice(90000);
    setSupplierStock(50);
    setAltSupplierId('');
    setAltPurchasePrice(95000);
    setWeightGrams(400);
    setDimensionsCm('22x15x10');
    setMpFeePct(6.5);
    setShipSubsidy(5000);
    setAdCost(12000);
    setVariantNames('Putih, Hitam');
    setStatus('ACTIVE');
    setFormOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setSku(p.sku);
    setName(p.name);
    setCategory(p.category);
    setDescription(p.description);
    setSellingPrice(p.sellingPrice);
    setSupplierId(p.supplierLinks[0]?.supplierId || '');
    setPurchasePrice(p.supplierLinks[0]?.purchasePrice || 0);
    setSupplierStock(p.supplierLinks[0]?.stockAvailable || 0);
    setAltSupplierId(p.supplierLinks[1]?.supplierId || '');
    setAltPurchasePrice(p.supplierLinks[1]?.purchasePrice || 0);
    setWeightGrams(p.weightGrams);
    setDimensionsCm(p.dimensionsCm);
    setMpFeePct(p.estimatedMarketplaceFeePercent);
    setShipSubsidy(p.estimatedShippingSubsidy);
    setAdCost(p.estimatedAdCostPerUnit);
    setVariantNames(p.variants.map((v) => v.name).join(', '));
    setStatus(p.status);
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sku.trim() || !supplierId) {
      pushToast({
        title: 'Lengkapi Field Wajib',
        description: 'SKU, Nama Produk, dan Supplier utama wajib diisi.',
        variant: 'error',
      });
      return;
    }

    const parsedVariants = variantNames
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const variantsList = (parsedVariants.length > 0 ? parsedVariants : ['Standar']).map(
      (vName, idx) => ({
        id: `${sku}-v${idx + 1}`,
        sku: `${sku}-V${idx + 1}`,
        name: vName,
        attributes: `Varian: ${vName}`,
        sellingPrice: Number(sellingPrice),
        supplierCost: Number(purchasePrice),
        supplierStock: Math.max(1, Math.floor(Number(supplierStock) / Math.max(1, parsedVariants.length))),
        minStockAlert: 10,
      })
    );

    const links = [
      {
        supplierId,
        supplierSku: `${sku}-S1`,
        purchasePrice: Number(purchasePrice),
        stockAvailable: Number(supplierStock),
        leadTimeHours: 16,
        isPrimary: true,
        lastUpdated: new Date().toISOString(),
      },
    ];
    if (altSupplierId && altSupplierId !== supplierId) {
      links.push({
        supplierId: altSupplierId,
        supplierSku: `${sku}-S2`,
        purchasePrice: Number(altPurchasePrice),
        stockAvailable: 25,
        leadTimeHours: 24,
        isPrimary: false,
        lastUpdated: new Date().toISOString(),
      });
    }

    const payload = {
      sku: sku.trim(),
      name: name.trim(),
      description: description.trim(),
      category,
      imageCode: sku.trim(),
      variants: variantsList,
      supplierLinks: links,
      sellingPrice: Number(sellingPrice),
      weightGrams: Number(weightGrams),
      dimensionsCm,
      estimatedMarketplaceFeePercent: Number(mpFeePct),
      estimatedShippingSubsidy: Number(shipSubsidy),
      estimatedAdCostPerUnit: Number(adCost),
      status,
    };

    const targetEditing = editingProduct;
    requestConfirm({
      title: targetEditing ? 'Simpan Perubahan Produk' : 'Tambah Produk Baru',
      message: targetEditing
        ? `Simpan perubahan data produk "${payload.name}" (${payload.sku}) dengan harga jual ${formatIDR(payload.sellingPrice)}?`
        : `Tambahkan produk baru "${payload.name}" (${payload.sku}) ke katalog aktif?`,
      confirmLabel: targetEditing ? 'Ya, Simpan Perubahan' : 'Ya, Tambah Produk',
      onConfirm: () => {
        if (targetEditing) {
          updateProduct(targetEditing.id, payload);
        } else {
          addProduct(payload);
        }
        setFormOpen(false);
      },
    });
  };

  const handleExportCsv = () => {
    const header = 'SKU,Nama,Kategori,HargaJual,ModalSupplier,LabaKotor,EstimasiLabaBersih,Status\n';
    const rows = filtered
      .map((p) => {
        const cost = p.supplierLinks[0]?.purchasePrice ?? 0;
        const econ = calculateUnitEconomics({
          sellingPrice: p.sellingPrice,
          purchaseCost: cost,
          marketplaceFeePercent: p.estimatedMarketplaceFeePercent,
          shippingSubsidy: p.estimatedShippingSubsidy,
          adCostPerUnit: p.estimatedAdCostPerUnit,
        });
        return `${p.sku},"${p.name}","${p.category}",${p.sellingPrice},${cost},${econ.grossProfitPerUnit},${econ.estimatedNetProfitPerUnit},${p.status}`;
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'katalog-produk-dropship-os.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = () => {
    const lines = csvText.split('\n').map((l) => l.trim()).filter(Boolean);
    const defaultSupplierId = bizSuppliers[0]?.id || suppliers[0]?.id || 'sup-1';
    const itemsToImport = lines
      .map((line) => {
        const [cSku, cName, cCat, cSell, cCost] = line.split(',').map((s) => s.trim());
        if (!cSku || !cName) return null;
        return {
          sku: cSku,
          name: cName,
          description: 'Produk impor dari CSV',
          category: cCat || 'Umum',
          imageCode: cSku,
          variants: [
            {
              id: `${cSku}-v1`,
              sku: `${cSku}-V1`,
              name: 'Standar',
              attributes: 'Default',
              sellingPrice: Number(cSell) || 100000,
              supplierCost: Number(cCost) || 60000,
              supplierStock: 30,
              minStockAlert: 10,
            },
          ],
          supplierLinks: [
            {
              supplierId: defaultSupplierId,
              supplierSku: `${cSku}-S1`,
              purchasePrice: Number(cCost) || 60000,
              stockAvailable: 30,
              leadTimeHours: 18,
              isPrimary: true,
              lastUpdated: new Date().toISOString(),
            },
          ],
          sellingPrice: Number(cSell) || 100000,
          weightGrams: 300,
          dimensionsCm: '20x15x10',
          estimatedMarketplaceFeePercent: 6.5,
          estimatedShippingSubsidy: 5000,
          estimatedAdCostPerUnit: 10000,
          status: 'ACTIVE' as const,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    if (itemsToImport.length === 0) {
      pushToast({
        title: 'Tidak ada baris CSV produk valid',
        description: 'Gunakan format: SKU,NamaProduk,Kategori,HargaJual,ModalSupplier',
        variant: 'warning',
      });
      return;
    }

    requestConfirm({
      title: `Impor ${itemsToImport.length} Produk CSV`,
      message: `Tambahkan ${itemsToImport.length} produk dari data CSV ke katalog aktif?`,
      confirmLabel: `Ya, Impor ${itemsToImport.length} Produk`,
      onConfirm: () => {
        for (const item of itemsToImport) {
          addProduct(item);
        }
        setImportOpen(false);
        pushToast({ title: `${itemsToImport.length} Produk Diimpor`, variant: 'success' });
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Katalog Produk, SKU & Margin
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola varian, pemetaan multi-supplier, serta pisahkan laba kotor dan estimasi laba bersih per unit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setPageMode('catalog')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                pageMode === 'catalog'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Katalog Master
            </button>
            <button
              type="button"
              data-testid="products-tab-marketplace-sync"
              onClick={() => setPageMode('marketplace_sync')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                pageMode === 'marketplace_sync'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <RefreshCw className="w-3 h-3" />
              <span>Sync Stok &amp; Harga API</span>
            </button>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="w-3.5 h-3.5" />
            <span>Impor CSV</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor CSV</span>
          </Button>
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Produk</span>
          </Button>
        </div>
      </div>

      {pageMode === 'marketplace_sync' ? (
        <MarketplaceInventorySyncPanel />
      ) : (
        <>
          {/* Filters */}
          <Surface className="p-3.5 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama produk, SKU, atau kategori..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
        </div>
        <HubSupplierFilter
          suppliers={bizSuppliers}
          value={selectedHubSupplierId}
          onChange={setSelectedHubSupplierId}
        />
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter kategori produk"
          className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
        >
          <option value="ALL">Semua Kategori</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          aria-label="Filter status produk"
          className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
        >
          <option value="ALL">Semua Status</option>
          <option value="ACTIVE">Aktif</option>
          <option value="DRAFT">Draf</option>
          <option value="ARCHIVED">Arsip</option>
        </select>
      </Surface>

      {/* Margin Erosion & Supplier Price Hike Alert Banner */}
      {marginAlerts.length > 0 && (
        <Surface
          data-testid="product-margin-alerts"
          className="p-3.5 border-amber-500/40 bg-amber-500/5 space-y-2 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Pantauan Harga Modal Supplier &amp; Margin Tipis ({marginAlerts.length} SKU)
              </span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Naikkan harga jual atau alihkan ke supplier cadangan agar tidak boncos.
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {marginAlerts.slice(0, 4).map(({ product, econ, latestHike, isNegative }) => (
              <div
                key={product.id}
                className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/90 border border-amber-500/30 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {product.name}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {isNegative ? (
                      <span className="text-red-500 font-semibold">
                        Margin Minus ({formatIDR(econ.estimatedNetProfitPerUnit)}/unit)
                      </span>
                    ) : (
                      <span>
                        Est. Laba Bersih {formatIDR(econ.estimatedNetProfitPerUnit)} (
                        {formatPercent(econ.estimatedNetMarginPercent)})
                      </span>
                    )}
                    {latestHike ? ` · ${latestHike.note}` : ''}
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => openEditModal(product)}>
                  Sesuaikan
                </Button>
              </div>
            ))}
          </div>
        </Surface>
      )}

      {/* Product Table */}
      <Surface className="overflow-hidden">
        {filtered.length === 0 ? (
          <EmptyState
            title="Produk tidak ditemukan"
            description="Tambahkan produk baru untuk mulai menghubungkannya dengan supplier dan pesanan."
            action={
              <Button size="sm" onClick={openCreateModal}>
                Tambah Produk Pertama
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/50">
                  <th className="py-2.5 px-4">Produk & SKU</th>
                  <th className="py-2.5 px-3">Supplier Utama</th>
                  <th className="py-2.5 px-3 text-right">Harga Beli</th>
                  <th className="py-2.5 px-3 text-right">Harga Jual</th>
                  <th className="py-2.5 px-3 text-right">Laba Kotor</th>
                  <th className="py-2.5 px-3 text-right">Est. Laba Bersih</th>
                  <th className="py-2.5 px-3 text-right">Stok</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filtered.map((p) => {
                  const primaryLink = p.supplierLinks[0];
                  const primarySup = suppliers.find((s) => s.id === primaryLink?.supplierId);
                  const cost = primaryLink?.purchasePrice ?? 0;
                  const econ = calculateUnitEconomics({
                    sellingPrice: p.sellingPrice,
                    purchaseCost: cost,
                    marketplaceFeePercent: p.estimatedMarketplaceFeePercent,
                    shippingSubsidy: p.estimatedShippingSubsidy,
                    adCostPerUnit: p.estimatedAdCostPerUnit,
                  });
                  const totalStock = p.variants.reduce((s, v) => s + v.supplierStock, 0);

                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <ProductThumb category={p.category} sku={p.sku} />
                          <div>
                            <button
                              type="button"
                              onClick={() => setDetailProduct(p)}
                              className="font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 text-left cursor-pointer"
                            >
                              {p.name}
                            </button>
                            <div className="text-[11px] text-slate-400 font-mono">
                              {p.sku} · {p.category} · {p.variants.length} varian
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium">{primarySup?.name || '-'}</div>
                        <div className="text-[11px] text-slate-400">
                          {p.supplierLinks.length > 1
                            ? `+${p.supplierLinks.length - 1} supplier cadangan`
                            : 'Supplier tunggal'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatIDR(cost)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                        {formatIDR(p.sellingPrice)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatIDR(econ.grossProfitPerUnit)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <div className="font-mono">
                          <span
                            className={`font-semibold ${
                              econ.estimatedNetProfitPerUnit <= 0
                                ? 'text-red-500'
                                : econ.estimatedNetMarginPercent < 12
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-blue-600 dark:text-blue-400'
                            }`}
                          >
                            {formatIDR(econ.estimatedNetProfitPerUnit)}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 flex items-center justify-end gap-1">
                          {econ.estimatedNetMarginPercent < 12 && (
                            <TrendingUp className="w-3 h-3 text-amber-500" />
                          )}
                          <span>{formatPercent(econ.estimatedNetMarginPercent)}</span>
                        </div>
                        {(() => {
                          const mHealth = evaluateProductMarginStatus(p);
                          if (mHealth.status === 'HEALTHY') return null;
                          return (
                            <div
                              className={`mt-0.5 text-[10px] font-semibold ${
                                mHealth.status === 'NEGATIVE_MARGIN'
                                  ? 'text-rose-500'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {mHealth.status === 'NEGATIVE_MARGIN' ? 'Margin Minus!' : 'Margin Tipis'}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            totalStock <= 15 ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''
                          }
                        >
                          {totalStock}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            aria-label={`Edit ${p.name}`}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            aria-label={`Hapus ${p.name}`}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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
        </>
      )}

      {/* Create/Edit Product Modal with Calculator */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingProduct ? `Edit Produk: ${editingProduct.name}` : 'Tambah Produk Baru'}
        subtitle="Hubungkan produk ke satu atau lebih supplier dengan kalkulator margin otomatis."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">SKU Induk</label>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Nama Produk</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Lampu Meja Minimalis"
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Kategori</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Varian (pisahkan koma)</label>
              <input
                type="text"
                value={variantNames}
                onChange={(e) => setVariantNames(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Product['status'])}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="ACTIVE">Aktif</option>
                <option value="DRAFT">Draf</option>
                <option value="ARCHIVED">Arsip</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Supplier Utama</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.city})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Harga Beli Supplier (IDR)</label>
              <input
                type="number"
                min={0}
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Stok Supplier</label>
              <input
                type="number"
                min={0}
                value={supplierStock}
                onChange={(e) => setSupplierStock(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                Supplier Cadangan (Opsional)
              </label>
              <select
                value={altSupplierId}
                onChange={(e) => setAltSupplierId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="">Tidak ada</option>
                {suppliers
                  .filter((s) => s.id !== supplierId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.city})
                    </option>
                  ))}
              </select>
            </div>
            {altSupplierId && (
              <div>
                <label className="block text-xs font-medium mb-1">
                  Harga Beli Supplier Cadangan (IDR)
                </label>
                <input
                  type="number"
                  min={0}
                  value={altPurchasePrice}
                  onChange={(e) => setAltPurchasePrice(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Harga Jual (IDR)</label>
              <input
                type="number"
                min={0}
                value={sellingPrice}
                onChange={(e) => setSellingPrice(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Komisi Kanal (%)</label>
              <input
                type="number"
                step="0.5"
                min={0}
                value={mpFeePct}
                onChange={(e) => setMpFeePct(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Subsidi Ongkir (IDR)</label>
              <input
                type="number"
                min={0}
                value={shipSubsidy}
                onChange={(e) => setShipSubsidy(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Biaya Iklan/Unit (IDR)</label>
              <input
                type="number"
                min={0}
                value={adCost}
                onChange={(e) => setAdCost(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Berat (gram)</label>
              <input
                type="number"
                min={1}
                value={weightGrams}
                onChange={(e) => setWeightGrams(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Dimensi (cm)</label>
              <input
                type="text"
                value={dimensionsCm}
                onChange={(e) => setDimensionsCm(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Deskripsi Produk</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>

          {/* Profit Calculator Summary */}
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Calculator className="w-3.5 h-3.5 text-blue-500" />
              <span>Kalkulator Margin Unit (Gross vs Estimasi Net)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-slate-400">Laba Kotor / Unit</div>
                <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatIDR(liveCalc.grossProfitPerUnit)}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Potongan Komisi</div>
                <div className="font-mono">{formatIDR(liveCalc.marketplaceFeeAmount)}</div>
              </div>
              <div>
                <div className="text-slate-400">Est. Laba Bersih / Unit</div>
                <div
                  className={`font-mono font-semibold ${
                    liveCalc.estimatedNetProfitPerUnit >= 0
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-red-500'
                  }`}
                >
                  {formatIDR(liveCalc.estimatedNetProfitPerUnit)}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Margin Bersih</div>
                <div className="font-mono font-semibold">
                  {formatPercent(liveCalc.estimatedNetMarginPercent)}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit">{editingProduct ? 'Simpan Perubahan' : 'Simpan Produk'}</Button>
          </div>
        </form>
      </Modal>

      {/* Product Detail & Supplier Comparison Modal */}
      <Modal
        open={Boolean(detailProduct)}
        onClose={() => setDetailProduct(null)}
        title={detailProduct ? detailProduct.name : ''}
        subtitle={detailProduct ? `${detailProduct.sku} · ${detailProduct.category}` : undefined}
        maxWidth="max-w-2xl"
      >
        {detailProduct && (
          <div className="space-y-4 text-xs">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {detailProduct.description}
            </p>
            <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-slate-400">Berat / Dimensi</div>
                <div className="font-mono font-medium">
                  {detailProduct.weightGrams}g · {detailProduct.dimensionsCm}cm
                </div>
              </div>
              <div>
                <div className="text-slate-400">Harga Jual</div>
                <div className="font-mono font-semibold">
                  {formatIDR(detailProduct.sellingPrice)}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Biaya Iklan & Komisi Est.</div>
                <div className="font-mono">
                  {detailProduct.estimatedMarketplaceFeePercent}% +{' '}
                  {formatIDR(detailProduct.estimatedAdCostPerUnit)}
                </div>
              </div>
            </div>

            <div>
              <h4 className="font-semibold mb-2">Perbandingan Harga &amp; Keandalan Supplier</h4>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                {compareSuppliersForProduct({
                  product: detailProduct,
                  suppliers,
                  purchaseOrders,
                  shipments,
                  orders,
                }).map((row) => (
                  <div key={row.supplierId} className="p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-semibold flex flex-wrap items-center gap-1.5">
                        <span>
                          {row.supplierName} {row.isPrimary ? '· Utama' : '· Alternatif'}
                        </span>
                        {row.recommendedBadge && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-300 text-[10px] font-semibold">
                            {row.recommendedBadge}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-400">
                        {row.city} · Lead time {row.leadTimeHours} jam · Stok {row.stockAvailable} · Andal{' '}
                        <strong className="text-slate-600 dark:text-slate-200">
                          Grade {row.reliability.grade} ({row.reliability.score}/100)
                        </strong>
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="font-semibold">{formatIDR(row.purchasePrice)}</div>
                      <div
                        className={
                          row.netProfitPerUnit > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-500'
                        }
                      >
                        Est. Net {formatIDR(row.netProfitPerUnit)} ({formatPercent(row.netMarginPercent)})
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="font-semibold mb-2">Daftar Varian</h4>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                {detailProduct.variants.map((v) => (
                  <div key={v.id} className="p-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-medium">{v.name}</span> ·{' '}
                      <span className="font-mono text-slate-400">{v.sku}</span>
                    </div>
                    <div className="font-mono">
                      {formatIDR(v.sellingPrice)} · Stok {v.supplierStock}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {priceHistory.some((ph) => ph.productId === detailProduct.id) && (
              <div>
                <h4 className="font-semibold mb-2">Riwayat Harga Modal Supplier</h4>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                  {priceHistory
                    .filter((ph) => ph.productId === detailProduct.id)
                    .slice(0, 8)
                    .map((ph) => (
                      <div key={ph.id} className="p-2.5 flex items-center justify-between gap-2">
                        <span className="text-slate-600 dark:text-slate-300">{ph.note}</span>
                        <span className="font-mono shrink-0">
                          {formatIDR(ph.price)} · {formatDateID(ph.recordedAt)}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteProduct(deleteTarget.id);
        }}
        title="Hapus Produk"
        message={`Yakin ingin menghapus "${deleteTarget?.name}" dari katalog? Pesanan lama tetap tersimpan di riwayat.`}
        confirmLabel="Hapus Produk"
        danger
      />

      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Impor Produk CSV"
        subtitle="Format: SKU,NamaProduk,Kategori,HargaJual,ModalSupplier"
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          <textarea
            rows={4}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full p-3 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleImportCsv}>Impor Produk</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
