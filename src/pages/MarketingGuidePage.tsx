import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  CalendarPlus,
  CheckCircle2,
  ClipboardCopy,
  Compass,
  FileText,
  GitBranch,
  Layers,
  RotateCcw,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { formatIDR } from '../utils/formatters';
import {
  calculateChecklistProgress,
  calculateMarketingBreakEven,
  CHANNEL_MARKETING_MATRIX,
  DROPSHIP_MARKETING_PHASES,
  MARKETING_COPY_TEMPLATES,
  renderMarketingTemplate,
} from '../utils/marketingPlaybook';
import { Button, SectionHeader, Surface } from '../components/ui/Primitives';

type GuideTabId = 'phases' | 'calculator' | 'channels' | 'templates';
type TrafficFilter = 'ALL' | 'Search / Intent' | 'Interruptive / Discovery' | 'Direct / Conversational';

const CHECKLIST_STORAGE_KEY = 'dropship_os_marketing_checklist_v1';

function loadChecklistState(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function MarketingGuidePage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const products = useAppStore((s) => s.products);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setFlowchartMode = useAppStore((s) => s.setFlowchartMode);
  const addContentItem = useAppStore((s) => s.addContentItem);
  const pushToast = useAppStore((s) => s.pushToast);

  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );

  const [activeTab, setActiveTab] = useState<GuideTabId>('phases');
  const [selectedPhaseId, setSelectedPhaseId] = useState<string>(DROPSHIP_MARKETING_PHASES[0].id);
  const [checklistMap, setChecklistMap] = useState<Record<string, boolean>>(loadChecklistState);

  // Calculator state
  const [calcProductId, setCalcProductId] = useState<string>('custom');
  const [sellingPrice, setSellingPrice] = useState<number>(179_000);
  const [supplierCost, setSupplierCost] = useState<number>(85_000);
  const [marketplaceFeePercent, setMarketplaceFeePercent] = useState<number>(8);
  const [shippingSubsidy, setShippingSubsidy] = useState<number>(5_000);
  const [codReturnRatePercent, setCodReturnRatePercent] = useState<number>(4);
  const [targetNetProfitPerUnit, setTargetNetProfitPerUnit] = useState<number>(25_000);

  // Channel filter
  const [trafficFilter, setTrafficFilter] = useState<TrafficFilter>('ALL');

  // Template preview state
  const [templateProductId, setTemplateProductId] = useState<string>(bizProducts[0]?.id || '');
  const [sampleCustomerName, setSampleCustomerName] = useState<string>('Rina');

  useEffect(() => {
    if (!templateProductId && bizProducts[0]) {
      setTemplateProductId(bizProducts[0].id);
    }
  }, [bizProducts, templateProductId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checklistMap));
    } catch {
      // ignore storage quota errors
    }
  }, [checklistMap]);

  const activePhaseIndex = useMemo(
    () => Math.max(0, DROPSHIP_MARKETING_PHASES.findIndex((p) => p.id === selectedPhaseId)),
    [selectedPhaseId]
  );
  const activePhase = DROPSHIP_MARKETING_PHASES[activePhaseIndex] || DROPSHIP_MARKETING_PHASES[0];

  const progress = useMemo(
    () => calculateChecklistProgress(DROPSHIP_MARKETING_PHASES, checklistMap),
    [checklistMap]
  );

  const breakEvenResult = useMemo(
    () =>
      calculateMarketingBreakEven({
        sellingPrice,
        supplierCost,
        marketplaceFeePercent,
        shippingSubsidy,
        codReturnRatePercent,
        targetNetProfitPerUnit,
      }),
    [
      sellingPrice,
      supplierCost,
      marketplaceFeePercent,
      shippingSubsidy,
      codReturnRatePercent,
      targetNetProfitPerUnit,
    ]
  );

  const filteredChannels = useMemo(
    () =>
      trafficFilter === 'ALL'
        ? CHANNEL_MARKETING_MATRIX
        : CHANNEL_MARKETING_MATRIX.filter((c) => c.trafficType === trafficFilter),
    [trafficFilter]
  );

  const selectedTemplateProduct = useMemo(
    () => bizProducts.find((p) => p.id === templateProductId) || bizProducts[0],
    [bizProducts, templateProductId]
  );

  const handleLoadProductIntoCalc = (productId: string) => {
    setCalcProductId(productId);
    if (productId === 'custom') return;
    const prod = bizProducts.find((p) => p.id === productId);
    if (!prod) return;
    const baseCost = prod.supplierLinks[0]?.purchasePrice ?? prod.variants[0]?.supplierCost ?? 0;
    setSellingPrice(prod.sellingPrice);
    setSupplierCost(baseCost);
    setMarketplaceFeePercent(prod.estimatedMarketplaceFeePercent);
    setShippingSubsidy(prod.estimatedShippingSubsidy);
  };

  const toggleChecklistItem = (id: string) => {
    setChecklistMap((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const resetChecklist = () => {
    requestConfirm({
      title: 'Reset Progres Checklist Panduan',
      message: 'Yakin ingin mereset seluruh progres checklist eksekusi panduan pemasaran ke awal?',
      confirmLabel: 'Ya, Reset Checklist',
      danger: true,
      onConfirm: () => {
        setChecklistMap({});
        pushToast({
          title: 'Checklist Direset',
          description: 'Seluruh progres eksekusi panduan dikembalikan ke awal.',
          variant: 'info',
        });
      },
    });
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      pushToast({
        title: `${label} Disalin`,
        description: 'Teks siap ditempel ke TikTok, Shopee, atau WhatsApp.',
        variant: 'success',
      });
    } catch {
      pushToast({
        title: 'Salin Teks Secara Manual',
        description: 'Browser membatasi akses clipboard otomatis.',
        variant: 'info',
      });
    }
  };

  const handleSendTemplateToCalendar = (tplTitle: string, channel: string, renderedCopy: string) => {
    const prod = selectedTemplateProduct;
    const platform =
      channel.includes('Shopee') || channel.includes('Tokopedia')
        ? ('Shopee Video' as const)
        : channel.includes('WhatsApp')
          ? ('WhatsApp Broadcast' as const)
          : ('TikTok' as const);

    const contentType = tplTitle.toLowerCase().includes('naskah')
      ? ('VIDEO_SCRIPT' as const)
      : tplTitle.toLowerCase().includes('deskripsi')
        ? ('DESCRIPTION' as const)
        : ('CAPTION' as const);

    const itemTitle = `${tplTitle.split('(')[0].trim()} — ${prod?.name || 'Produk Fokus'}`;
    const payload = {
      title: itemTitle,
      platform,
      productId: prod?.id || bizProducts[0]?.id || 'prod-1',
      contentType,
      scheduledDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
      status: 'DRAFTED' as const,
      copyText: renderedCopy,
    };

    requestConfirm({
      title: 'Simpan Template ke Kalender Konten',
      message: `Tambahkan "${itemTitle}" (${platform}) ke kalender konten?`,
      confirmLabel: 'Ya, Simpan ke Kalender',
      onConfirm: () => addContentItem(payload),
    });
  };

  const tabs: Array<{
    id: GuideTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'phases', label: 'Alur 8 Fase', icon: BookOpen },
    { id: 'calculator', label: 'Kalkulator Break-Even ROAS', icon: Calculator },
    { id: 'channels', label: 'Matriks Kanal Penjualan', icon: Compass },
    { id: 'templates', label: 'Template Skrip & Copy', icon: FileText },
  ];

  return (
    <div className="space-y-6" data-testid="marketing-guide-page">
      {/* Header & Execution Progress */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Playbook Operasional Dropship Indonesia</span>
            <span aria-hidden="true">·</span>
            <span>8 Fase Praktis</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums" data-testid="checklist-progress-summary">
              Progres {progress.completedCount}/{progress.totalCount} langkah ({progress.percent}%)
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Panduan Detail Cara Memasarkan Produk Dropship
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Ikuti urutan sistematis dari validasi produk dan perhitungan batas biaya iklan (Max CPA), hingga pembuatan konten 3-detik, iklan berbayar, mitigasi retur COD, dan repeat order.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setFlowchartMode('growth');
              setActivePage('process-flowchart');
            }}
          >
            <GitBranch className="w-3.5 h-3.5 text-blue-500" />
            <span>Diagram Alir</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setActiveTab('calculator')}>
            <Calculator className="w-3.5 h-3.5" />
            <span>Hitung Break-Even ROAS</span>
          </Button>
          <Button size="sm" onClick={() => setActivePage('marketing')}>
            <Layers className="w-3.5 h-3.5" />
            <span>Buka Studio Kampanye</span>
          </Button>
        </div>
      </div>

      {/* Linear Progress Strip */}
      <Surface className="p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs mb-2">
          <span className="font-medium text-slate-700 dark:text-slate-200">
            Progres Checklist Eksekusi Pemasaran Anda
          </span>
          <div className="flex items-center gap-3">
            <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
              {progress.completedCount} dari {progress.totalCount} selesai ({progress.percent}%)
            </span>
            {progress.completedCount > 0 && (
              <button
                type="button"
                onClick={resetChecklist}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-blue-600 transition-transform duration-200 origin-left"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      </Surface>

      {/* Segmented Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Bagian Panduan Pemasaran Dropship"
        className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`guide-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] ${
                active
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: 8-PHASE STEP-BY-STEP PLAYBOOK */}
      {activeTab === 'phases' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Phase Selector Rail */}
          <Surface className="lg:col-span-4 p-3 space-y-1">
            <div className="px-2.5 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Daftar Fase Pemasaran (01–08)
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {DROPSHIP_MARKETING_PHASES.map((phase) => {
                const isSelected = phase.id === activePhase.id;
                const doneInPhase = phase.checklist.filter((c) => checklistMap[c.id]).length;
                return (
                  <button
                    key={phase.id}
                    type="button"
                    data-testid={`phase-nav-${phase.id}`}
                    onClick={() => setSelectedPhaseId(phase.id)}
                    className={`w-full text-left px-3 py-3 transition-colors cursor-pointer flex items-start justify-between gap-3 rounded-lg ${
                      isSelected
                        ? 'bg-blue-50/90 dark:bg-blue-950/40 text-slate-900 dark:text-white'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span
                          className={`font-mono font-semibold ${
                            isSelected ? 'text-blue-600 dark:text-blue-400' : ''
                          }`}
                        >
                          {phase.number}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{phase.durationHint}</span>
                      </div>
                      <div className="text-xs font-semibold mt-0.5 leading-snug">
                        {phase.title}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums pt-0.5">
                      {doneInPhase}/{phase.checklist.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </Surface>

          {/* Active Phase Detail Content */}
          <Surface className="lg:col-span-8 p-5 sm:p-6 space-y-6" data-testid="phase-detail-panel">
            <div className="pb-4 border-b border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                    Fase {activePhase.number}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Estimasi Waktu: {activePhase.durationHint}</span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setActivePage(activePhase.relatedModule.page)}
                >
                  <span>{activePhase.relatedModule.label}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                {activePhase.number}. {activePhase.title}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {activePhase.summary}
              </p>
              <div className="pt-1 text-xs text-slate-700 dark:text-slate-200">
                <span className="font-semibold">Tujuan Utama: </span>
                <span>{activePhase.coreObjective}</span>
              </div>
            </div>

            {/* Tactical Steps */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Langkah Eksekusi Terperinci
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {activePhase.steps.map((step, idx) => (
                  <div key={step.title} className="py-4 first:pt-2 last:pb-2 space-y-2.5">
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400 shrink-0">
                        {activePhase.number}.{idx + 1}
                      </span>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {step.title}
                      </h4>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pl-7">
                      {step.action}
                    </p>
                    <div className="pl-7 grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Tolok Ukur Target</span>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-200 mt-1 leading-relaxed">
                          {step.metricTarget}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Kesalahan Umum yang Dihindari</span>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-200 mt-1 leading-relaxed">
                          {step.pitfallToAvoid}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Phase Checklist */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Checklist Kesiapan Fase {activePhase.number}
              </h3>
              <div className="space-y-2">
                {activePhase.checklist.map((item) => {
                  const checked = Boolean(checklistMap[item.id]);
                  return (
                    <label
                      key={item.id}
                      htmlFor={`chk-${item.id}`}
                      className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                    >
                      <input
                        id={`chk-${item.id}`}
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleChecklistItem(item.id)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 shrink-0"
                      />
                      <span
                        className={`text-xs leading-relaxed ${
                          checked
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {item.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Prev / Next Phase Controls */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <Button
                variant="secondary"
                size="sm"
                disabled={activePhaseIndex === 0}
                onClick={() =>
                  setSelectedPhaseId(DROPSHIP_MARKETING_PHASES[activePhaseIndex - 1].id)
                }
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Fase Sebelumnya</span>
              </Button>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {activePhaseIndex + 1} / {DROPSHIP_MARKETING_PHASES.length}
              </span>
              <Button
                size="sm"
                disabled={activePhaseIndex === DROPSHIP_MARKETING_PHASES.length - 1}
                onClick={() =>
                  setSelectedPhaseId(DROPSHIP_MARKETING_PHASES[activePhaseIndex + 1].id)
                }
              >
                <span>Fase Berikutnya</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </Surface>
        </div>
      )}

      {/* TAB 2: INTERACTIVE BREAK-EVEN ROAS & MAX CPA CALCULATOR */}
      {activeTab === 'calculator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start" data-testid="roas-calculator-panel">
          <Surface className="lg:col-span-5 p-5 space-y-4">
            <SectionHeader
              title="Parameter Harga & Biaya Produk"
              subtitle="Muat dari katalog produk aktif atau ubah angka secara manual."
            />

            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="calc-product-select" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Ambil Data dari Katalog Produk
                </label>
                <select
                  id="calc-product-select"
                  value={calcProductId}
                  onChange={(e) => handleLoadProductIntoCalc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="custom">Simulasi Manual (Kustom)</option>
                  {bizProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatIDR(p.sellingPrice)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="calc-selling-price" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Harga Jual (IDR)
                  </label>
                  <input
                    id="calc-selling-price"
                    type="number"
                    min={0}
                    step={1000}
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label htmlFor="calc-supplier-cost" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    HPP Supplier (IDR)
                  </label>
                  <input
                    id="calc-supplier-cost"
                    type="number"
                    min={0}
                    step={1000}
                    value={supplierCost}
                    onChange={(e) => setSupplierCost(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="calc-mp-fee" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Biaya Admin Kanal (%)
                  </label>
                  <input
                    id="calc-mp-fee"
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    value={marketplaceFeePercent}
                    onChange={(e) => setMarketplaceFeePercent(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label htmlFor="calc-shipping-subsidy" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Subsidi Ongkir / Packing (IDR)
                  </label>
                  <input
                    id="calc-shipping-subsidy"
                    type="number"
                    min={0}
                    step={1000}
                    value={shippingSubsidy}
                    onChange={(e) => setShippingSubsidy(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="calc-cod-rate" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cadangan Retur COD (%)
                  </label>
                  <input
                    id="calc-cod-rate"
                    type="number"
                    min={0}
                    max={40}
                    step={0.5}
                    value={codReturnRatePercent}
                    onChange={(e) => setCodReturnRatePercent(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label htmlFor="calc-target-profit" className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Target Laba Bersih / Unit (IDR)
                  </label>
                  <input
                    id="calc-target-profit"
                    type="number"
                    min={0}
                    step={1000}
                    value={targetNetProfitPerUnit}
                    onChange={(e) => setTargetNetProfitPerUnit(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>
            </div>
          </Surface>

          <Surface className="lg:col-span-7 p-5 space-y-5">
            <SectionHeader
              title="Hasil Batas Aman Iklan & ROAS"
              subtitle="Angka ini menjadi acuan kapan iklan harus dimatikan (cut loss) atau dinaikkan (scaling)."
            />

            {/* Viability Verdict */}
            <div
              data-testid="roas-viability-verdict"
              className={`p-4 rounded-xl border flex items-start gap-3 ${
                breakEvenResult.isViable
                  ? 'bg-emerald-500/5 border-emerald-500/30'
                  : 'bg-amber-500/5 border-amber-500/30'
              }`}
            >
              {breakEvenResult.isViable ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
              )}
              <div className="space-y-1 text-xs">
                <div
                  className={`font-semibold ${
                    breakEvenResult.isViable
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {breakEvenResult.isViable
                    ? 'Status: Layak Iklan Berbayar'
                    : 'Status: Ruang Margin Iklan Terlalu Sempit'}
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {breakEvenResult.viabilityReason}
                </p>
              </div>
            </div>

            {/* 4 Key Output Numbers */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Break-Even ROAS</div>
                <div
                  className="text-xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white"
                  data-testid="output-breakeven-roas"
                >
                  {breakEvenResult.breakEvenRoas > 0 ? `${breakEvenResult.breakEvenRoas.toFixed(2)}x` : '-'}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Target ROAS Aman</div>
                <div className="text-xl font-bold font-mono tabular-nums mt-1 text-blue-600 dark:text-blue-400">
                  {breakEvenResult.recommendedTargetRoas > 0
                    ? `${breakEvenResult.recommendedTargetRoas.toFixed(2)}x`
                    : '-'}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Max CPA (Target Laba)</div>
                <div
                  className="text-xl font-bold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400"
                  data-testid="output-max-cpa"
                >
                  {formatIDR(breakEvenResult.maxCpaWithTargetProfit)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Batas CPA Impas</div>
                <div className="text-xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                  {formatIDR(breakEvenResult.zeroProfitMaxCpa)}
                </div>
              </div>
            </div>

            {/* Deduction Breakdown Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                    <th className="py-2 text-left font-medium">Komponen Unit Economics</th>
                    <th className="py-2 text-right font-medium">Nilai per Unit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  <tr>
                    <td className="py-2 text-slate-700 dark:text-slate-300">Harga Jual Pembeli</td>
                    <td className="py-2 text-right font-mono tabular-nums font-semibold">
                      {formatIDR(breakEvenResult.sellingPrice)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 text-slate-600 dark:text-slate-400">(-) Harga Beli Supplier (HPP)</td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      -{formatIDR(breakEvenResult.supplierCost)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 text-slate-600 dark:text-slate-400">
                      (-) Biaya Admin / Komisi Kanal ({marketplaceFeePercent}%)
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      -{formatIDR(breakEvenResult.marketplaceFeeAmount)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 text-slate-600 dark:text-slate-400">(-) Subsidi Ongkir & Packing</td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      -{formatIDR(shippingSubsidy)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 text-slate-600 dark:text-slate-400">
                      (-) Cadangan Risiko Retur COD ({codReturnRatePercent}%)
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      -{formatIDR(breakEvenResult.codRiskBuffer)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-semibold text-slate-900 dark:text-white">
                      Margin Kotor Sebelum Biaya Iklan (Batas Impas)
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {formatIDR(breakEvenResult.grossMarginBeforeAds)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Surface>
        </div>
      )}

      {/* TAB 3: CHANNEL STRATEGY MATRIX */}
      {activeTab === 'channels' && (
        <div className="space-y-4" data-testid="channel-matrix-panel">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Matriks Pemilihan Kanal Pemasaran Indonesia
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pilih 1 kanal utama dan 1 kanal retensi terlebih dahulu sebelum menyebar ke banyak platform.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
              {(
                [
                  'ALL',
                  'Interruptive / Discovery',
                  'Search / Intent',
                  'Direct / Conversational',
                ] as const
              ).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTrafficFilter(tf)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    trafficFilter === tf
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tf === 'ALL' ? 'Semua Tipe' : tf}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredChannels.map((ch) => (
              <Surface key={ch.id} className="p-5 space-y-4">
                <div className="pb-3 border-b border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{ch.trafficType}</span>
                    <span className="font-mono tabular-nums">
                      Min Margin {formatIDR(ch.recommendedMinMarginIDR)}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {ch.name}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    <span className="font-semibold">Cocok untuk: </span>
                    {ch.bestFor}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-slate-400 mb-0.5">Modal Awal Disarankan</div>
                    <div className="font-medium text-slate-800 dark:text-slate-200">
                      {ch.initialBudgetHint}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 mb-0.5">Metrik Kunci Dipantau</div>
                    <div className="font-medium text-slate-800 dark:text-slate-200">
                      {ch.keyMetric}
                    </div>
                  </div>
                </div>

                <div className="text-xs space-y-2 pt-1">
                  <div>
                    <div className="font-semibold text-emerald-600 dark:text-emerald-400 mb-1">
                      Kelebihan Utama
                    </div>
                    <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                      {ch.strengths.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="font-semibold text-amber-600 dark:text-amber-400 mb-1">
                      Risiko yang Perlu Diwaspadai
                    </div>
                    <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                      {ch.risks.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    Alur Eksekusi:{' '}
                  </span>
                  <span className="text-slate-600 dark:text-slate-300">{ch.executionFlow}</span>
                </div>
              </Surface>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: READY-TO-USE TEMPLATES */}
      {activeTab === 'templates' && (
        <div className="space-y-4" data-testid="templates-panel">
          <Surface className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Personalisasi Template dengan Produk Anda
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pilih SKU dari katalog agar seluruh skrip video, deskripsi SEO, dan pesan WA otomatis terisi.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Pilih produk untuk template"
                value={templateProductId}
                onChange={(e) => setTemplateProductId(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                {bizProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatIDR(p.sellingPrice)})
                  </option>
                ))}
              </select>
              <input
                type="text"
                aria-label="Nama contoh pelanggan"
                value={sampleCustomerName}
                onChange={(e) => setSampleCustomerName(e.target.value)}
                placeholder="Nama pelanggan"
                className="w-36 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </Surface>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {MARKETING_COPY_TEMPLATES.map((tpl) => {
              const rendered = renderMarketingTemplate(tpl.template, {
                productName: selectedTemplateProduct?.name || 'Produk Unggulan',
                category: selectedTemplateProduct?.category || 'Perlengkapan Rumah',
                sellingPriceFormatted: formatIDR(selectedTemplateProduct?.sellingPrice || 149_000),
                customerName: sampleCustomerName.trim() || 'Kak',
              });
              return (
                <Surface key={tpl.id} className="p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{tpl.channel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tpl.framework}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {tpl.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{tpl.purpose}</p>
                    <pre className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">
                      {rendered}
                    </pre>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleCopyText(rendered, tpl.title)}
                    >
                      <ClipboardCopy className="w-3.5 h-3.5" />
                      <span>Salin Template</span>
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => handleSendTemplateToCalendar(tpl.title, tpl.channel, rendered)}
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span>Simpan ke Kalender</span>
                    </Button>
                  </div>
                </Surface>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
