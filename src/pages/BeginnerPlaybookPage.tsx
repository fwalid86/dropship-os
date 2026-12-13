import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Database,
  ExternalLink,
  GitBranch,
  GraduationCap,
  Lightbulb,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { Accordion, Button, SectionHeader, Surface } from '../components/ui/Primitives';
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
  EXTERNAL_DATA_ACQUISITION_GUIDES,
  getActiveDailyScheduleBlockId,
  PROVEN_RESEARCH_INSIGHTS,
} from '../utils/beginnerPlaybook';

type PlaybookSectionFilter = 'ROADMAP' | 'SOURCES' | 'DAILY' | 'RULES';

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
  const uxMode = useAppStore((s) => s.uxMode);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setFlowchartMode = useAppStore((s) => s.setFlowchartMode);
  const pushToast = useAppStore((s) => s.pushToast);

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const dailyStorageKey = useMemo(() => getDailyStorageKey(todayKey), [todayKey]);

  const [sectionFilter, setSectionFilter] = useState<PlaybookSectionFilter>('ROADMAP');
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

  const roadmapProgress = useMemo(
    () => calculateBeginnerChecklistProgress(BEGINNER_START_TO_CLOSING_STEPS, roadmapChecks),
    [roadmapChecks]
  );

  const dailyProgress = useMemo(
    () => calculateDailyScheduleProgress(DAILY_DROPSHIP_SCHEDULE_BLOCKS, dailyChecks),
    [dailyChecks]
  );

  const firstIncompleteStepId = useMemo(() => {
    const firstPending = BEGINNER_START_TO_CLOSING_STEPS.find((step) =>
      step.completionChecklist.some((c) => !roadmapChecks[c.id])
    );
    return firstPending?.id || BEGINNER_START_TO_CLOSING_STEPS[0]?.id;
  }, [roadmapChecks]);

  const [openStepId, setOpenStepId] = useState<string | null>(() => {
    const initial = loadBoolMap(ROADMAP_STORAGE_KEY);
    const firstPending = BEGINNER_START_TO_CLOSING_STEPS.find((step) =>
      step.completionChecklist.some((c) => !initial[c.id])
    );
    return firstPending?.id || BEGINNER_START_TO_CLOSING_STEPS[0]?.id || null;
  });

  const [openScheduleId, setOpenScheduleId] = useState<string | null>(activeTimeBlockId);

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
        setOpenStepId(BEGINNER_START_TO_CLOSING_STEPS[0]?.id || null);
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
    <div className="space-y-5 max-w-5xl" data-testid="beginner-playbook-page">
      {/* Concise Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Panduan Pemula &amp; Jadwal Harian
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Klik satu langkah untuk membuka detailnya, lalu praktikkan langsung di menu terkait.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {uxMode === 'advanced' && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => handleOpenModule('process-flowchart', 'growth')}
            >
              <GitBranch className="w-3.5 h-3.5 text-blue-500" />
              <span>Diagram Alir</span>
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => handleOpenModule('research')}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Mulai Riset Produk</span>
          </Button>
        </div>
      </div>

      {/* Compact 2-Card Progress Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <Surface className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Progres Langkah Pemula</span>
            <span className="font-mono tabular-nums">
              {roadmapProgress.completedCount}/{roadmapProgress.totalCount} ceklis ({roadmapProgress.percent}%)
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${roadmapProgress.percent}%` }}
            />
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Rutinitas Hari Ini ({activeTimeBlock.timeRangeLabel})</span>
            <span className="font-mono tabular-nums">
              {dailyProgress.completedCount}/{dailyProgress.totalCount} tugas ({dailyProgress.percent}%)
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${dailyProgress.percent}%` }}
            />
          </div>
        </Surface>
      </div>

      {/* Focused Section Tabs (No overwhelming "ALL" dump) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Bagian panduan pemula"
          className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto max-w-full"
        >
          {(
            [
              ['ROADMAP', '1. Langkah Mulai (11)'],
              ['SOURCES', '2. Metode Riset & Sumber'],
              ['DAILY', '3. Jadwal Harian'],
              ['RULES', '4. 6 Aturan Anti-Rugi'],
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
          {sectionFilter === 'ROADMAP' && roadmapProgress.completedCount > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={handleResetRoadmap}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Progres</span>
            </Button>
          )}
          {sectionFilter === 'DAILY' && dailyProgress.completedCount > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={handleResetDaily}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Hari Ini</span>
            </Button>
          )}
        </div>
      </div>

      {/* TAB 1: ACCORDION 11-STEP ROADMAP */}
      {sectionFilter === 'ROADMAP' && (
        <section className="space-y-4" aria-label="Panduan Lengkap Start sampai Closing">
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

          <div className="space-y-5">
            {visiblePhases.map((phase) => {
              const phaseSteps = BEGINNER_START_TO_CLOSING_STEPS.filter(
                (s) => s.phase === phase.id
              );
              return (
                <div key={phase.id} className="space-y-2.5">
                  <div className="px-1">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      {phase.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{phase.subtitle}</p>
                  </div>

                  <div className="space-y-2">
                    {phaseSteps.map((step) => {
                      const doneCount = step.completionChecklist.filter(
                        (c) => roadmapChecks[c.id]
                      ).length;
                      const allDone = doneCount === step.completionChecklist.length;
                      const isNextPriority = step.id === firstIncompleteStepId;
                      const isExpanded = openStepId === step.id;

                      return (
                        <Accordion
                          key={step.id}
                          open={isExpanded}
                          onToggle={(next) => setOpenStepId(next ? step.id : null)}
                          meta={
                            <>
                              <span
                                className={`font-mono font-semibold ${
                                  allDone
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : isNextPriority
                                      ? 'text-blue-600 dark:text-blue-400'
                                      : ''
                                }`}
                              >
                                Langkah {step.stepNumber}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{step.estimatedTime}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {doneCount}/{step.completionChecklist.length} selesai
                              </span>
                              {isNextPriority && !allDone && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                                    Langkah berikutnya
                                  </span>
                                </>
                              )}
                            </>
                          }
                          title={step.title}
                          action={
                            <Button
                              type="button"
                              variant={isNextPriority && !allDone ? 'primary' : 'secondary'}
                              size="sm"
                              onClick={() =>
                                handleOpenModule(step.targetPage, step.flowchartModeHint)
                              }
                            >
                              <span>Buka {step.menuLabel}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </Button>
                          }
                        >
                          <div className="space-y-4">
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                              <strong className="font-semibold text-slate-800 dark:text-slate-100">
                                Tujuan:
                              </strong>{' '}
                              {step.goal}
                            </p>

                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                              <div className="lg:col-span-7 space-y-2">
                                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                  Cara Eksekusi
                                </div>
                                <ol className="space-y-1.5">
                                  {step.howToExecute.map((line, i) => (
                                    <li
                                      key={i}
                                      className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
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
                                <div className="space-y-1.5">
                                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                    Checklist Praktik
                                  </div>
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

                                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                                  <span>
                                    <strong className="font-semibold">Wajib Dijaga:</strong>{' '}
                                    {step.guardrailRule}
                                  </span>
                                </div>

                                {(step.id === 'step-02-riset-produk' ||
                                  step.id === 'step-03-riset-supplier') && (
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => setSectionFilter('SOURCES')}
                                  >
                                    <Database className="w-3.5 h-3.5 text-blue-500" />
                                    <span>Metode Riset &amp; Ambil Data</span>
                                  </Button>
                                )}

                                {step.id === 'step-11-po-resi-closing' && (
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => handleOpenModule('finance')}
                                  >
                                    <span>Buka Keuangan</span>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </Button>
                                )}
                              </div>
                            </div>
                          </div>
                        </Accordion>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 2: EXTERNAL DATA ACQUISITION GUIDE (PRODUCT & SUPPLIER) */}
      {sectionFilter === 'SOURCES' && (
        <section
          className="space-y-5"
          aria-label="Panduan Mengambil Data Produk dan Supplier dari Aplikasi Eksternal"
        >
          <SectionHeader
            title="Ilmu Teruji Riset Lapangan &amp; Cara Ambil Data Eksternal"
            subtitle="Pelajari metode teruji mencari produk winning dan supplier tangan pertama di pasar, lalu pilih cara memasukkannya ke aplikasi."
            action={
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => handleOpenModule('research')}
              >
                <span>Buka Riset Produk &amp; Supplier</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            }
          />

          {/* Proven Field Research Methodology (General Industry Knowledge) */}
          <div className="space-y-6">
            {PROVEN_RESEARCH_INSIGHTS.map((group) => (
              <div key={group.id} className="space-y-3">
                <div className="px-1">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {group.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{group.subtitle}</p>
                </div>

                <div className="space-y-2.5">
                  {group.methods.map((method, idx) => (
                    <Accordion
                      key={method.id}
                      defaultOpen={idx === 0}
                      meta={
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          {method.badge}
                        </span>
                      }
                      title={method.title}
                    >
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                          <div className="lg:col-span-7 space-y-2">
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              Cara Mencari di Lapangan
                            </div>
                            <ol className="space-y-1.5">
                              {method.howToFind.map((stepText, stepIdx) => (
                                <li
                                  key={stepIdx}
                                  className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                                >
                                  <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5 shrink-0">
                                    0{stepIdx + 1}.
                                  </span>
                                  <span>{stepText}</span>
                                </li>
                              ))}
                            </ol>
                          </div>

                          <div className="lg:col-span-5 space-y-3">
                            <div className="space-y-1.5">
                              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                Data yang Wajib Dicatat
                              </div>
                              <ul className="space-y-1">
                                {method.whatDataToCollect.map((itemText, itemIdx) => (
                                  <li
                                    key={itemIdx}
                                    className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                                    <span>{itemText}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>

                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
                              <Lightbulb className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                              <span>
                                <strong className="font-semibold">Prinsip Kunci:</strong>{' '}
                                {method.decisionRule}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </Accordion>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* App-specific external data import/automation workflows */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-6">
            {EXTERNAL_DATA_ACQUISITION_GUIDES.map((group) => (
              <div key={group.id} className="space-y-3">
                <div className="px-1">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {group.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{group.subtitle}</p>
                </div>

                <div className="space-y-2.5">
                  {group.methods.map((method, idx) => {
                    const modeTone =
                      method.mode === 'OTOMATIS'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : method.mode === 'SEMI_OTOMATIS'
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-amber-600 dark:text-amber-400';

                    return (
                      <Accordion
                        key={method.id}
                        defaultOpen={idx === 0}
                        meta={
                          <>
                            <span className={`font-semibold ${modeTone}`}>{method.modeLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span>{method.externalSource}</span>
                          </>
                        }
                        title={method.title}
                        action={
                          <Button
                            type="button"
                            variant={method.mode === 'OTOMATIS' ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={() => handleOpenModule(method.targetPage)}
                          >
                            <span>{method.actionLabel}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Button>
                        }
                      >
                        <div className="space-y-3">
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {method.summary}
                          </p>
                          <ol className="space-y-1.5">
                            {method.steps.map((stepText, stepIdx) => (
                              <li
                                key={stepIdx}
                                className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                              >
                                <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5 shrink-0">
                                  0{stepIdx + 1}.
                                </span>
                                <span>{stepText}</span>
                              </li>
                            ))}
                          </ol>
                        </div>
                      </Accordion>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: ACCORDION DAILY DROPSHIPPING SCHEDULE */}
      {sectionFilter === 'DAILY' && (
        <section className="space-y-3" aria-label="Jadwal Harian Kegiatan Dropshipping">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Klik sesi waktu untuk membuka daftar tugas hari ini ({todayKey}).</span>
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums shrink-0">
              <CalendarClock className="w-3.5 h-3.5 text-blue-500" />
              <span>
                {dailyProgress.completedCount}/{dailyProgress.totalCount} tuntas
              </span>
            </span>
          </div>

          <div className="space-y-2.5">
            {DAILY_DROPSHIP_SCHEDULE_BLOCKS.map((block) => {
              const isCurrentSession = block.id === activeTimeBlockId;
              const blockDone = block.tasks.filter((t) => dailyChecks[t.id]).length;
              const isBlockComplete = blockDone === block.tasks.length;
              const isExpanded = openScheduleId === block.id;

              return (
                <Accordion
                  key={block.id}
                  open={isExpanded}
                  onToggle={(next) => setOpenScheduleId(next ? block.id : null)}
                  meta={
                    <>
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-blue-600 dark:text-blue-400">
                        <Clock className="w-3 h-3" />
                        <span>{block.timeRangeLabel}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{block.focusArea}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {blockDone}/{block.tasks.length} selesai
                      </span>
                      {isCurrentSession && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            Sesi Aktif
                          </span>
                        </>
                      )}
                    </>
                  }
                  title={block.sessionTitle}
                  action={
                    <Button
                      type="button"
                      variant={isCurrentSession && !isBlockComplete ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => handleOpenModule(block.targetPage)}
                    >
                      <span>Buka {block.targetMenuLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  }
                >
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {block.summary} · Target SLA: <span className="font-mono">{block.slaTarget}</span>
                    </p>

                    <div className="space-y-2">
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

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-start gap-2">
                        <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        <span>
                          <strong className="font-semibold">Catatan:</strong> {block.avoidMistakeNote}
                        </span>
                      </span>
                      {block.secondaryPage && block.secondaryMenuLabel && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenModule(block.secondaryPage!)}
                        >
                          <span>{block.secondaryMenuLabel}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </Accordion>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 3: 6 GOLDEN ANTI-LOSS RULES (COLLAPSIBLE) */}
      {sectionFilter === 'RULES' && (
        <section className="space-y-3" aria-label="6 Aturan Emas Anti Rugi Pemula">
          <SectionHeader
            title="6 Aturan Emas Anti-Rugi"
            subtitle="Pegang prinsip ini sebelum beriklan atau menerbitkan PO ke supplier."
          />

          <div className="space-y-2.5">
            {BEGINNER_GOLDEN_RULES.map((rule, idx) => (
              <Accordion
                key={rule.id}
                defaultOpen={idx === 0}
                meta={
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                    Aturan {rule.number}
                  </span>
                }
                title={rule.title}
                action={
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleOpenModule(rule.relatedPage)}
                  >
                    <span>Buka {rule.relatedMenuLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                }
              >
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {rule.explanation}
                </p>
              </Accordion>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
