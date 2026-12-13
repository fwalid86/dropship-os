import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  GitBranch,
  GraduationCap,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { Button, SectionHeader, Surface } from '../components/ui/Primitives';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import {
  BEGINNER_GOLDEN_RULES,
  BEGINNER_PHASES_META,
  BEGINNER_START_TO_CLOSING_STEPS,
  BeginnerPhaseId,
  calculateBeginnerChecklistProgress,
  calculateDailyScheduleProgress,
  DAILY_DROPSHIP_SCHEDULE_BLOCKS,
  getActiveDailyScheduleBlockId,
} from '../utils/beginnerPlaybook';

type PlaybookSectionFilter = 'ALL' | 'ROADMAP' | 'DAILY' | 'RULES';

const ROADMAP_STORAGE_KEY = 'dropship_os_beginner_roadmap_v1';

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDailyStorageKey(dateKey: string): string {
  return `dropship_os_daily_schedule_${dateKey}`;
}

function loadBoolMap(key: string): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function BeginnerPlaybookPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const productResearches = useAppStore((s) => s.productResearches) || [];
  const supplierCandidates = useAppStore((s) => s.supplierCandidates) || [];
  const products = useAppStore((s) => s.products) || [];
  const conversations = useAppStore((s) => s.conversations) || [];
  const orders = useAppStore((s) => s.orders) || [];
  const campaigns = useAppStore((s) => s.campaigns) || [];
  const contents = useAppStore((s) => s.contents) || [];

  const setActivePage = useAppStore((s) => s.setActivePage);
  const setFlowchartMode = useAppStore((s) => s.setFlowchartMode);
  const pushToast = useAppStore((s) => s.pushToast);

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const dailyStorageKey = useMemo(() => getDailyStorageKey(todayKey), [todayKey]);

  const [sectionFilter, setSectionFilter] = useState<PlaybookSectionFilter>('ALL');
  const [phaseFilter, setPhaseFilter] = useState<'ALL' | BeginnerPhaseId>('ALL');
  const [roadmapChecks, setRoadmapChecks] = useState<Record<string, boolean>>(() =>
    loadBoolMap(ROADMAP_STORAGE_KEY)
  );
  const [dailyChecks, setDailyChecks] = useState<Record<string, boolean>>(() =>
    loadBoolMap(dailyStorageKey)
  );

  const currentHour = useMemo(() => new Date().getHours(), []);
  const activeTimeBlockId = useMemo(
    () => getActiveDailyScheduleBlockId(currentHour),
    [currentHour]
  );
  const activeTimeBlock = useMemo(
    () =>
      DAILY_DROPSHIP_SCHEDULE_BLOCKS.find((b) => b.id === activeTimeBlockId) ||
      DAILY_DROPSHIP_SCHEDULE_BLOCKS[0],
    [activeTimeBlockId]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(ROADMAP_STORAGE_KEY, JSON.stringify(roadmapChecks));
    } catch {
      // ignore storage quota errors
    }
  }, [roadmapChecks]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(dailyStorageKey, JSON.stringify(dailyChecks));
    } catch {
      // ignore storage quota errors
    }
  }, [dailyStorageKey, dailyChecks]);

  const bizMetrics = useMemo(() => {
    const bizRes = productResearches.filter((r) => r.businessId === activeBusinessId).length;
    const bizCand = supplierCandidates.filter((c) => c.businessId === activeBusinessId).length;
    const bizProd = products.filter((p) => p.businessId === activeBusinessId).length;
    const bizOpenChats = conversations.filter(
      (c) => c.businessId === activeBusinessId && c.followUpStatus !== 'RESOLVED'
    ).length;
    const bizOrders = orders.filter((o) => o.businessId === activeBusinessId);
    const pendingVerifyOrders = bizOrders.filter(
      (o) => o.fulfillmentStatus === 'NEW' || o.fulfillmentStatus === 'VERIFICATION'
    ).length;
    const readyPoOrders = bizOrders.filter(
      (o) =>
        o.fulfillmentStatus === 'VERIFIED' ||
        o.fulfillmentStatus === 'WAITING FOR SUPPLIER' ||
        o.fulfillmentStatus === 'SUPPLIER PROCESSING'
    ).length;
    const bizContents = contents.filter((c) => c.businessId === activeBusinessId).length;
    const bizActiveAds = campaigns.filter(
      (c) => c.businessId === activeBusinessId && c.status === 'ACTIVE'
    ).length;
    return {
      bizRes,
      bizCand,
      bizProd,
      bizOpenChats,
      pendingVerifyOrders,
      readyPoOrders,
      bizContents,
      bizActiveAds,
    };
  }, [
    activeBusinessId,
    productResearches,
    supplierCandidates,
    products,
    conversations,
    orders,
    contents,
    campaigns,
  ]);

  const roadmapProgress = useMemo(
    () => calculateBeginnerChecklistProgress(BEGINNER_START_TO_CLOSING_STEPS, roadmapChecks),
    [roadmapChecks]
  );

  const dailyProgress = useMemo(
    () => calculateDailyScheduleProgress(DAILY_DROPSHIP_SCHEDULE_BLOCKS, dailyChecks),
    [dailyChecks]
  );

  const visiblePhases = useMemo(
    () =>
      phaseFilter === 'ALL'
        ? BEGINNER_PHASES_META
        : BEGINNER_PHASES_META.filter((p) => p.id === phaseFilter),
    [phaseFilter]
  );

  const toggleRoadmapCheck = (id: string) => {
    setRoadmapChecks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleDailyCheck = (id: string) => {
    setDailyChecks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleOpenModule = (
    page: typeof BEGINNER_START_TO_CLOSING_STEPS[number]['targetPage'],
    flowchartHint?: 'growth' | 'operations'
  ) => {
    if (page === 'process-flowchart' && flowchartHint) {
      setFlowchartMode(flowchartHint);
    }
    setActivePage(page);
  };

  const handleResetRoadmap = () => {
    requestConfirm({
      title: 'Reset Checklist Panduan Pemula?',
      message: 'Seluruh progres 11 langkah mulai dari nol sampai closing akan dikembalikan ke awal.',
      confirmLabel: 'Ya, Reset Panduan',
      danger: true,
      onConfirm: () => {
        setRoadmapChecks({});
        pushToast({
          title: 'Progres Panduan Direset',
          description: 'Checklist langkah pemula kembali ke 0%.',
          variant: 'info',
        });
      },
    });
  };

  const handleResetDaily = () => {
    requestConfirm({
      title: 'Reset Checklist Jadwal Hari Ini?',
      message: 'Seluruh tugas rutinitas harian untuk tanggal hari ini akan dikosongkan kembali.',
      confirmLabel: 'Ya, Reset Jadwal Hari Ini',
      danger: true,
      onConfirm: () => {
        setDailyChecks({});
        pushToast({
          title: 'Jadwal Hari Ini Direset',
          description: 'Anda dapat mencentang ulang rutinitas harian dari sesi pagi.',
          variant: 'info',
        });
      },
    });
  };

  return (
    <div className="space-y-6" data-testid="beginner-playbook-page">
      {/* Page Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Pusat Belajar &amp; Eksekusi Pemula</span>
            <span aria-hidden="true">·</span>
            <span>4 Fase · 11 Langkah Start → Closing</span>
            <span aria-hidden="true">·</span>
            <span>5 Blok Jadwal Harian (08:00–21:00 WIB)</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Panduan Lengkap Pemula &amp; Jadwal Harian Dropshipping
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Ikuti panduan berurutan dari mencari produk winning, verifikasi supplier tangan pertama, pemasaran dan konten, layanan chat WA, audit pra-bayar, hingga closing laba bersih—lengkap dengan rutinitas jadwal harian agar toko tetap rapi setiap hari.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => handleOpenModule('process-flowchart', 'growth')}
          >
            <GitBranch className="w-3.5 h-3.5 text-blue-500" />
            <span className="whitespace-nowrap">Buka Diagram Alir</span>
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => handleOpenModule('research')}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span className="whitespace-nowrap">Mulai dari Riset Produk</span>
          </Button>
        </div>
      </div>

      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Surface className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Progres Panduan Start → Closing
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {roadmapProgress.percent}%
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              · {roadmapProgress.completedCount}/{roadmapProgress.totalCount} ceklis
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${roadmapProgress.percent}%` }}
            />
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Checklist Rutinitas Hari Ini ({todayKey})
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {dailyProgress.percent}%
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              · {dailyProgress.completedCount}/{dailyProgress.totalCount} tugas
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${dailyProgress.percent}%` }}
            />
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Sesi Jadwal Saat Ini
          </div>
          <div className="font-mono text-sm font-bold text-slate-900 dark:text-white mt-1.5">
            {activeTimeBlock.timeRangeLabel}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
            {activeTimeBlock.focusArea} · {activeTimeBlock.targetMenuLabel}
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Snapshot Antrean Toko Aktif
          </div>
          <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white mt-1.5">
            {bizMetrics.bizOpenChats} Chat · {bizMetrics.pendingVerifyOrders} Audit ·{' '}
            {bizMetrics.readyPoOrders} PO
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {bizMetrics.bizRes} riset · {bizMetrics.bizProd} produk · {bizMetrics.bizActiveAds} iklan aktif
          </div>
        </Surface>
      </div>

      {/* Section View Filter Toolbar */}
      <Surface className="p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter bagian panduan pemula"
          className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto max-w-full"
        >
          {(
            [
              ['ALL', 'Semua di Satu Halaman'],
              ['ROADMAP', '1. Panduan 11 Langkah (Start → Closing)'],
              ['DAILY', '2. Jadwal Harian (08:00–21:00)'],
              ['RULES', '3. 6 Aturan Emas Anti-Rugi'],
            ] as Array<[PlaybookSectionFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={sectionFilter === id}
              onClick={() => setSectionFilter(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                sectionFilter === id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {roadmapProgress.completedCount > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={handleResetRoadmap}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="whitespace-nowrap">Reset Panduan</span>
            </Button>
          )}
          {dailyProgress.completedCount > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={handleResetDaily}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="whitespace-nowrap">Reset Jadwal Hari Ini</span>
            </Button>
          )}
        </div>
      </Surface>

      {/* SECTION 1: COMPLETE 11-STEP START TO CLOSING GUIDE */}
      {(sectionFilter === 'ALL' || sectionFilter === 'ROADMAP') && (
        <section className="space-y-4" aria-label="Panduan Lengkap Start sampai Closing">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Bagian 1 · Panduan Lengkap Dari Nol Sampai Closing (11 Langkah)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ikuti langkah berurutan dari 01 hingga 11. Centang setiap ceklis setelah selesai mempraktikkannya di menu aplikasi terkait.
              </p>
            </div>

            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setPhaseFilter('ALL')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                  phaseFilter === 'ALL'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Semua Fase
              </button>
              {BEGINNER_PHASES_META.map((ph, idx) => (
                <button
                  key={ph.id}
                  type="button"
                  onClick={() => setPhaseFilter(ph.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                    phaseFilter === ph.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Fase {idx + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-5">
            {visiblePhases.map((phase) => {
              const phaseSteps = BEGINNER_START_TO_CLOSING_STEPS.filter(
                (s) => s.phase === phase.id
              );
              return (
                <Surface key={phase.id} className="p-5 space-y-5">
                  <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {phase.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {phase.subtitle}
                    </p>
                  </div>

                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {phaseSteps.map((step, sIdx) => {
                      const doneCount = step.completionChecklist.filter(
                        (c) => roadmapChecks[c.id]
                      ).length;
                      const allDone = doneCount === step.completionChecklist.length;

                      return (
                        <div
                          key={step.id}
                          className={`${sIdx === 0 ? 'pb-6' : 'py-6'} last:pb-0 space-y-4`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                <span
                                  className={`font-mono font-bold ${
                                    allDone
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-blue-600 dark:text-blue-400'
                                  }`}
                                >
                                  Langkah {step.stepNumber}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>Menu: {step.menuLabel}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">Estimasi: {step.estimatedTime}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  Ceklis {doneCount}/{step.completionChecklist.length}
                                </span>
                              </div>
                              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                                {step.title}
                              </h4>
                              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                <strong className="font-semibold text-slate-800 dark:text-slate-100">
                                  Tujuan:
                                </strong>{' '}
                                {step.goal}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {step.id === 'step-11-po-resi-closing' && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => handleOpenModule('finance')}
                                >
                                  <span className="whitespace-nowrap">Buka Keuangan</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant={allDone ? 'secondary' : 'primary'}
                                size="sm"
                                onClick={() =>
                                  handleOpenModule(step.targetPage, step.flowchartModeHint)
                                }
                              >
                                <span className="whitespace-nowrap">Buka {step.menuLabel}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                            <div className="lg:col-span-7 space-y-2">
                              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                Cara Eksekusi di Aplikasi
                              </div>
                              <ol className="space-y-2">
                                {step.howToExecute.map((line, i) => (
                                  <li
                                    key={i}
                                    className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                                  >
                                    <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5 shrink-0">
                                      0{i + 1}.
                                    </span>
                                    <span>{line}</span>
                                  </li>
                                ))}
                              </ol>
                            </div>

                            <div className="lg:col-span-5 space-y-3">
                              <div className="space-y-2">
                                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                  Checklist Praktik Langkah Ini
                                </div>
                                <div className="space-y-1.5">
                                  {step.completionChecklist.map((chk) => {
                                    const checked = Boolean(roadmapChecks[chk.id]);
                                    return (
                                      <button
                                        key={chk.id}
                                        type="button"
                                        onClick={() => toggleRoadmapCheck(chk.id)}
                                        className={`w-full text-left flex items-start gap-2.5 px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                                          checked
                                            ? 'border-emerald-500/40 bg-emerald-500/5 text-slate-900 dark:text-white'
                                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                                        }`}
                                      >
                                        {checked ? (
                                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                                        ) : (
                                          <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                                        )}
                                        <span className={checked ? 'line-through opacity-80' : ''}>
                                          {chk.label}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                                <span>
                                  <strong className="font-semibold">Wajib Dijaga:</strong>{' '}
                                  {step.guardrailRule}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Surface>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 2: DAILY DROPSHIPPING SCHEDULE */}
      {(sectionFilter === 'ALL' || sectionFilter === 'DAILY') && (
        <section className="space-y-4" aria-label="Jadwal Harian Kegiatan Dropshipping">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Bagian 2 · Jadwal Harian Kegiatan Dropshipping &amp; Panduannya (WIB)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pola kerja terstruktur dari jam 08:00 pagi hingga 21:00 malam agar layanan chat cepat, pengiriman lolos cut-off kurir 15:00 WIB, iklan terkontrol, dan keuangan selalu seimbang.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              <CalendarClock className="w-4 h-4 text-blue-500" />
              <span>
                Hari Ini: {dailyProgress.completedCount}/{dailyProgress.totalCount} tugas tuntas
              </span>
            </div>
          </div>

          <Surface className="p-5 divide-y divide-slate-200 dark:divide-slate-800">
            {DAILY_DROPSHIP_SCHEDULE_BLOCKS.map((block, bIdx) => {
              const isCurrentSession = block.id === activeTimeBlockId;
              const blockDone = block.tasks.filter((t) => dailyChecks[t.id]).length;
              const isBlockComplete = blockDone === block.tasks.length;

              return (
                <div
                  key={block.id}
                  className={`${bIdx === 0 ? 'pb-6' : 'py-6'} last:pb-0 space-y-4`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1.5 font-mono font-bold text-blue-600 dark:text-blue-400">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{block.timeRangeLabel}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{block.focusArea}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">SLA: {block.slaTarget}</span>
                        {isCurrentSession && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                              Sesi Aktif Saat Ini
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {block.sessionTitle}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                        {block.summary}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {block.secondaryPage && block.secondaryMenuLabel && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => handleOpenModule(block.secondaryPage!)}
                        >
                          <span className="whitespace-nowrap">{block.secondaryMenuLabel}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant={isCurrentSession && !isBlockComplete ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={() => handleOpenModule(block.targetPage)}
                      >
                        <span className="whitespace-nowrap">Buka {block.targetMenuLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    <div className="lg:col-span-8 space-y-2">
                      {block.tasks.map((task) => {
                        const checked = Boolean(dailyChecks[task.id]);
                        return (
                          <button
                            key={task.id}
                            type="button"
                            onClick={() => toggleDailyCheck(task.id)}
                            className={`w-full text-left flex items-start gap-3 p-3 rounded-lg border transition-colors cursor-pointer ${
                              checked
                                ? 'border-emerald-500/40 bg-emerald-500/5'
                                : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                            }`}
                          >
                            {checked ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                            ) : (
                              <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0 space-y-0.5">
                              <div
                                className={`text-xs font-semibold text-slate-900 dark:text-white ${
                                  checked ? 'line-through opacity-75' : ''
                                }`}
                              >
                                {task.label}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                                {task.detail}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="lg:col-span-4 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          Status Sesi Ini
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                          {blockDone}/{block.tasks.length} selesai
                        </span>
                      </div>
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        <span>
                          <strong className="font-semibold text-slate-800 dark:text-slate-100">
                            Catatan Penting:
                          </strong>{' '}
                          {block.avoidMistakeNote}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </Surface>
        </section>
      )}

      {/* SECTION 3: 6 GOLDEN ANTI-LOSS RULES FOR BEGINNERS */}
      {(sectionFilter === 'ALL' || sectionFilter === 'RULES') && (
        <section className="space-y-4" aria-label="6 Aturan Emas Anti Rugi Pemula">
          <SectionHeader
            title="Bagian 3 · 6 Aturan Emas Anti-Boncos untuk Dropshipper Pemula"
            subtitle="Pegang prinsip operasional ini sebelum mengeluarkan modal iklan atau menerbitkan PO ke supplier."
          />

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {BEGINNER_GOLDEN_RULES.map((rule) => (
              <Surface key={rule.id} className="p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-1.5">
                  <div className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                    Aturan {rule.number}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {rule.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {rule.explanation}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Menu: {rule.relatedMenuLabel}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleOpenModule(rule.relatedPage)}
                  >
                    <span>Buka</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </Surface>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
