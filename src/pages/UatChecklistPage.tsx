import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  Filter,
  MinusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { Button, EmptyState, SectionHeader, Surface } from '../components/ui/Primitives';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import {
  buildUatMarkdownReport,
  computeUatSummary,
  createInitialUatSession,
  UAT_CATEGORIES,
  UAT_STORAGE_KEY,
  UAT_TEST_CASES,
  UatCaseStatus,
  UatPriority,
  UatSessionState,
} from '../utils/uatChecklist';

interface LiveDiagnosticsSnapshot {
  checkedAt: string;
  apiHealthOk: boolean;
  aiConfigured: boolean;
  rajaongkirMode: 'LIVE' | 'SANDBOX' | 'UNKNOWN';
  communicationReadyCount: number;
  marketplaceConnectedCount: number;
  marketplaceTotalCount: number;
  marketingConnectedCount: number;
  marketingTotalCount: number;
  endpointsStatus: {
    label: string;
    path: string;
    ok: boolean;
    detail: string;
  }[];
  errorMessage?: string;
}

const STATUS_BUTTONS: {
  value: UatCaseStatus;
  label: string;
  activeClass: string;
}[] = [
  {
    value: 'PENDING',
    label: 'Belum Diuji',
    activeClass:
      'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-600',
  },
  {
    value: 'PASS',
    label: 'Lolos (PASS)',
    activeClass:
      'bg-emerald-600 text-white border-emerald-600 shadow-xs',
  },
  {
    value: 'FAIL',
    label: 'Gagal / Bug',
    activeClass: 'bg-red-600 text-white border-red-600 shadow-xs',
  },
  {
    value: 'SKIPPED',
    label: 'Dilewati',
    activeClass:
      'bg-amber-500 text-white border-amber-500 shadow-xs',
  },
];

function loadStoredUatSession(fallbackTesterName: string): UatSessionState {
  try {
    const raw = window.localStorage.getItem(UAT_STORAGE_KEY);
    if (!raw) return createInitialUatSession(fallbackTesterName);
    const parsed = JSON.parse(raw) as Partial<UatSessionState>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.records !== 'object') {
      return createInitialUatSession(fallbackTesterName);
    }
    return {
      testerName: typeof parsed.testerName === 'string' && parsed.testerName.trim()
        ? parsed.testerName
        : fallbackTesterName,
      environmentLabel:
        typeof parsed.environmentLabel === 'string' && parsed.environmentLabel.trim()
          ? parsed.environmentLabel
          : 'Development / Sandbox & Live Hybrid',
      appReleaseLabel:
        typeof parsed.appReleaseLabel === 'string' && parsed.appReleaseLabel.trim()
          ? parsed.appReleaseLabel
          : 'Dropship OS v1.0',
      startedAt:
        typeof parsed.startedAt === 'string' && parsed.startedAt
          ? parsed.startedAt
          : new Date().toISOString(),
      records: parsed.records || {},
    };
  } catch {
    return createInitialUatSession(fallbackTesterName);
  }
}

export function UatChecklistPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const businesses = useAppStore((s) => s.businesses);
  const orders = useAppStore((s) => s.orders);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const customers = useAppStore((s) => s.customers);
  const channels = useAppStore((s) => s.channels);
  const campaigns = useAppStore((s) => s.campaigns);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const financeTransactions = useAppStore((s) => s.transactions);
  const conversations = useAppStore((s) => s.conversations);
  const activeRole = useAppStore((s) => s.activeRole);
  const activeOperatorName = useAppStore((s) => s.activeOperatorName);
  const firebaseSyncStatus = useAppStore((s) => s.firebaseSyncStatus);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const pushToast = useAppStore((s) => s.pushToast);

  const [session, setSession] = useState<UatSessionState>(() =>
    loadStoredUatSession(`${activeOperatorName} (${activeRole})`)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | UatCaseStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | UatPriority>('ALL');
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(UAT_CATEGORIES.map((c) => [c.id, true]))
  );
  const [diagnostics, setDiagnostics] = useState<LiveDiagnosticsSnapshot | null>(null);
  const [checkingDiagnostics, setCheckingDiagnostics] = useState(false);

  const importJsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(UAT_STORAGE_KEY, JSON.stringify(session));
    } catch {
      // Ignore storage quota errors silently
    }
  }, [session]);

  const activeBusiness = useMemo(
    () => businesses.find((b) => b.id === activeBusinessId) || businesses[0],
    [businesses, activeBusinessId]
  );

  const activeDataStats = useMemo(() => {
    const filterBiz = <T extends { businessId: string }>(arr: T[]) =>
      arr.filter((item) => item.businessId === activeBusinessId);
    return {
      orders: filterBiz(orders).length,
      products: filterBiz(products).length,
      suppliers: filterBiz(suppliers).length,
      customers: filterBiz(customers).length,
      channels: filterBiz(channels).length,
      campaigns: filterBiz(campaigns).length,
      purchaseOrders: filterBiz(purchaseOrders).length,
      financeTransactions: filterBiz(financeTransactions).length,
      conversations: filterBiz(conversations).length,
    };
  }, [
    activeBusinessId,
    orders,
    products,
    suppliers,
    customers,
    channels,
    campaigns,
    purchaseOrders,
    financeTransactions,
    conversations,
  ]);

  const summary = useMemo(() => computeUatSummary(session.records), [session.records]);

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return UAT_TEST_CASES.filter((tc) => {
      if (categoryFilter !== 'ALL' && tc.categoryId !== categoryFilter) return false;
      if (priorityFilter !== 'ALL' && tc.priority !== priorityFilter) return false;
      const recStatus = session.records[tc.id]?.status || 'PENDING';
      if (statusFilter !== 'ALL' && recStatus !== statusFilter) return false;
      if (!q) return true;
      const notes = session.records[tc.id]?.notes || '';
      return (
        tc.code.toLowerCase().includes(q) ||
        tc.title.toLowerCase().includes(q) ||
        tc.targetPageLabel.toLowerCase().includes(q) ||
        tc.precondition.toLowerCase().includes(q) ||
        tc.expectedResult.toLowerCase().includes(q) ||
        tc.steps.some((step) => step.toLowerCase().includes(q)) ||
        notes.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, priorityFilter, statusFilter, searchQuery, session.records]);

  const visibleCategories = useMemo(() => {
    return UAT_CATEGORIES.map((cat) => {
      const allCatCases = UAT_TEST_CASES.filter((tc) => tc.categoryId === cat.id);
      const matchingCases = filteredCases.filter((tc) => tc.categoryId === cat.id);
      const passedCount = allCatCases.filter(
        (tc) => session.records[tc.id]?.status === 'PASS'
      ).length;
      const failedCount = allCatCases.filter(
        (tc) => session.records[tc.id]?.status === 'FAIL'
      ).length;
      return {
        category: cat,
        allCount: allCatCases.length,
        passedCount,
        failedCount,
        cases: matchingCases,
      };
    }).filter((group) => group.cases.length > 0);
  }, [filteredCases, session.records]);

  const updateCaseStatus = (caseId: string, status: UatCaseStatus) => {
    setSession((prev) => {
      const existing = prev.records[caseId] || { status: 'PENDING', notes: '', evidenceRef: '' };
      return {
        ...prev,
        records: {
          ...prev.records,
          [caseId]: {
            ...existing,
            status,
            updatedAt: new Date().toISOString(),
            updatedBy: prev.testerName || activeOperatorName,
          },
        },
      };
    });
  };

  const updateCaseField = (caseId: string, field: 'notes' | 'evidenceRef', value: string) => {
    setSession((prev) => {
      const existing = prev.records[caseId] || { status: 'PENDING', notes: '', evidenceRef: '' };
      return {
        ...prev,
        records: {
          ...prev.records,
          [caseId]: {
            ...existing,
            [field]: value,
            updatedAt: new Date().toISOString(),
            updatedBy: prev.testerName || activeOperatorName,
          },
        },
      };
    });
  };

  const markCategoryAllStatus = (categoryId: string, status: UatCaseStatus) => {
    const catCases = UAT_TEST_CASES.filter((tc) => tc.categoryId === categoryId);
    const now = new Date().toISOString();
    setSession((prev) => {
      const nextRecords = { ...prev.records };
      for (const tc of catCases) {
        const existing = nextRecords[tc.id] || { status: 'PENDING', notes: '', evidenceRef: '' };
        nextRecords[tc.id] = {
          ...existing,
          status,
          updatedAt: now,
          updatedBy: prev.testerName || activeOperatorName,
        };
      }
      return { ...prev, records: nextRecords };
    });
    pushToast({
      variant: status === 'PASS' ? 'success' : 'info',
      title: `${catCases.length} skenario kategori diperbarui ke ${status}`,
    });
  };

  const toggleAllCategories = (open: boolean) => {
    setExpandedCategories(Object.fromEntries(UAT_CATEGORIES.map((c) => [c.id, open])));
  };

  const handleCopyMarkdown = async () => {
    const md = buildUatMarkdownReport(session);
    try {
      await navigator.clipboard.writeText(md);
      pushToast({
        variant: 'success',
        title: 'Laporan UAT Markdown disalin ke clipboard',
        description: `${summary.passed}/${summary.total} skenario lolos.`,
      });
    } catch {
      pushToast({
        variant: 'warning',
        title: 'Gagal menyalin otomatis, gunakan tombol Unduh (.md)',
      });
    }
  };

  const handleDownloadMarkdown = () => {
    const md = buildUatMarkdownReport(session);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `laporan-uat-dropship-os-${new Date().toISOString().slice(0, 10)}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
    pushToast({
      variant: 'success',
      title: 'Laporan UAT (.md) diunduh',
    });
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(session, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `uat-session-dropship-os-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    pushToast({
      variant: 'success',
      title: 'Sesi checklist UAT (.json) diekspor',
    });
  };

  const handleImportJson = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<UatSessionState>;
      if (!parsed || typeof parsed !== 'object' || typeof parsed.records !== 'object') {
        throw new Error('Struktur JSON sesi UAT tidak valid.');
      }
      setSession({
        testerName: parsed.testerName || session.testerName,
        environmentLabel: parsed.environmentLabel || session.environmentLabel,
        appReleaseLabel: parsed.appReleaseLabel || session.appReleaseLabel,
        startedAt: parsed.startedAt || new Date().toISOString(),
        records: parsed.records || {},
      });
      pushToast({
        variant: 'success',
        title: 'Sesi UAT berhasil dimuat dari JSON',
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Gagal mengimpor sesi UAT',
        description: err instanceof Error ? err.message : 'Pastikan file berasal dari ekspor UAT.',
      });
    }
  };

  const handleResetChecklist = () => {
    requestConfirm({
      title: 'Reset Seluruh Checklist UAT?',
      message:
        'Seluruh status PASS/FAIL/SKIPPED, catatan bug, dan referensi bukti pada checklist UAT E2E akan dikosongkan ulang ke Belum Diuji.',
      confirmLabel: 'Reset Checklist',
      danger: true,
      onConfirm: () => {
        setSession(createInitialUatSession(`${activeOperatorName} (${activeRole})`));
        pushToast({
          variant: 'info',
          title: 'Checklist UAT E2E direset bersih',
        });
      },
    });
  };

  const runLiveDiagnostics = async () => {
    setCheckingDiagnostics(true);
    try {
      const endpoints = [
        { label: 'Core Health', path: '/api/health' },
        { label: 'WhatsApp Gateway', path: '/api/communication/status' },
        { label: 'RajaOngkir Logistics', path: '/api/logistics/rajaongkir/status' },
        { label: 'Marketplace Open API', path: '/api/marketplace/status' },
        { label: 'Marketing & Paid Ads API', path: '/api/marketing/status' },
      ];

      const results = await Promise.all(
        endpoints.map(async (ep) => {
          try {
            const res = await fetch(ep.path, { credentials: 'include' });
            const json = await res.json().catch(() => null);
            return { ...ep, ok: res.ok, json };
          } catch (err) {
            return {
              ...ep,
              ok: false,
              json: null,
              error: err instanceof Error ? err.message : 'Network error',
            };
          }
        })
      );

      const healthJson = results[0].json as Record<string, unknown> | null;
      const commJson = results[1].json as {
        health?: Record<string, { configured?: boolean; mode?: string }>;
      } | null;
      const rajaJson = results[2].json as { configured?: boolean; mode?: string } | null;
      const mpJson = results[3].json as {
        connections?: { connected?: boolean }[];
      } | null;
      const mktJson = results[4].json as {
        connections?: { connected?: boolean }[];
      } | null;

      const commReadyCount = commJson?.health
        ? Object.values(commJson.health).filter((h) => h?.configured).length
        : 0;
      const mpConns = Array.isArray(mpJson?.connections) ? mpJson.connections : [];
      const mktConns = Array.isArray(mktJson?.connections) ? mktJson.connections : [];

      const snapshot: LiveDiagnosticsSnapshot = {
        checkedAt: new Date().toLocaleTimeString('id-ID'),
        apiHealthOk: Boolean(results[0].ok && healthJson?.['ok']),
        aiConfigured: Boolean(healthJson?.['aiConfigured']),
        rajaongkirMode:
          rajaJson?.mode === 'LIVE'
            ? 'LIVE'
            : rajaJson?.mode === 'SANDBOX'
              ? 'SANDBOX'
              : 'UNKNOWN',
        communicationReadyCount: commReadyCount,
        marketplaceConnectedCount: mpConns.filter((c) => c.connected).length,
        marketplaceTotalCount: mpConns.length || 6,
        marketingConnectedCount: mktConns.filter((c) => c.connected).length,
        marketingTotalCount: mktConns.length || 5,
        endpointsStatus: results.map((r, idx) => {
          let detail = r.ok ? 'HTTP 200 OK' : 'Gagal terhubung';
          if (idx === 0 && healthJson) {
            detail = `AI: ${healthJson['aiConfigured'] ? 'LIVE' : 'Fallback'}, TZ: ${String(healthJson['timezone'] || 'Asia/Jakarta')}`;
          } else if (idx === 1 && commJson?.health) {
            detail = `${commReadyCount}/3 adapter WA berkonfigurasi Live`;
          } else if (idx === 2 && rajaJson) {
            detail = `Mode ${rajaJson.mode || 'SANDBOX'}`;
          } else if (idx === 3) {
            detail = `${mpConns.filter((c) => c.connected).length}/${mpConns.length || 6} marketplace terhubung`;
          } else if (idx === 4) {
            detail = `${mktConns.filter((c) => c.connected).length}/${mktConns.length || 5} kanal ads terhubung`;
          }
          return {
            label: r.label,
            path: r.path,
            ok: r.ok,
            detail,
          };
        }),
      };

      setDiagnostics(snapshot);
      pushToast({
        variant: snapshot.apiHealthOk ? 'success' : 'warning',
        title: snapshot.apiHealthOk
          ? 'Cek kesiapan sistem selesai (Backend sehat)'
          : 'Sebagian endpoint backend perlu perhatian',
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Gagal menjalankan cek kesiapan sistem',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCheckingDiagnostics(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <SectionHeader
        title="Checklist Pengetesan User Acceptance (UAT) End-to-End"
        subtitle="Daftar uji penerimaan pengguna menyeluruh untuk seluruh 14 modul, alur 8 fase dropship, RBAC 5 peran, integrasi API/OAuth, keuangan, dan keamanan Dropship OS."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleCopyMarkdown}>
              <Copy className="w-3.5 h-3.5" />
              Salin Laporan (.md)
            </Button>
            <Button variant="secondary" size="sm" onClick={handleDownloadMarkdown}>
              <Download className="w-3.5 h-3.5" />
              Unduh (.md)
            </Button>
            <Button variant="secondary" size="sm" onClick={handleExportJson}>
              <FileJson className="w-3.5 h-3.5" />
              Ekspor JSON
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => importJsonInputRef.current?.click()}
            >
              <Upload className="w-3.5 h-3.5" />
              Impor JSON
            </Button>
            <input
              ref={importJsonInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleImportJson}
            />
            <Button variant="danger" size="sm" onClick={handleResetChecklist}>
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </Button>
          </div>
        }
      />

      {/* Release Readiness Gate + Tester Metadata */}
      <Surface className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                summary.readyForRelease
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : summary.failed > 0
                    ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                    : 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
              }`}
            >
              {summary.readyForRelease ? (
                <ShieldCheck className="w-6 h-6" />
              ) : summary.failed > 0 ? (
                <ShieldAlert className="w-6 h-6" />
              ) : (
                <ClipboardCheck className="w-6 h-6" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {summary.readyForRelease
                    ? 'Keputusan Rilis: SIAP RILIS (APPROVED)'
                    : summary.failed > 0
                      ? `Perlu Perbaikan: ${summary.failed} Skenario Gagal (${summary.p0Failed} P0 Kritis)`
                      : `Pengujian Berjalan: ${summary.executedCount}/${summary.total} Skenario Dieksekusi`}
                </h3>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  Bisnis Aktif: {activeBusiness?.name || '-'}
                </span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  Peran Aktif: {activeRole}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Syarat kelulusan rilis penuh: seluruh {summary.total} skenario dieksekusi, 0 temuan FAIL, dan {summary.p0Total}/{summary.p0Total} skenario prioritas P0 berstatus Lolos (PASS). Progres tersimpan otomatis di browser Anda.
              </p>
            </div>
          </div>

          <div className="w-full lg:w-64 shrink-0 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-slate-500 dark:text-slate-400">Kelulusan E2E</span>
              <span className="font-mono text-slate-900 dark:text-slate-100">
                {summary.passed}/{summary.total} ({summary.passRatePercent}%)
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              <div
                className="bg-emerald-500 transition-all duration-300"
                style={{ width: `${(summary.passed / Math.max(1, summary.total)) * 100}%` }}
              />
              <div
                className="bg-red-500 transition-all duration-300"
                style={{ width: `${(summary.failed / Math.max(1, summary.total)) * 100}%` }}
              />
              <div
                className="bg-amber-400 transition-all duration-300"
                style={{ width: `${(summary.skipped / Math.max(1, summary.total)) * 100}%` }}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Nama Tester / QA PIC
            </label>
            <input
              type="text"
              value={session.testerName}
              onChange={(e) =>
                setSession((prev) => ({ ...prev, testerName: e.target.value }))
              }
              placeholder="Mis. Budi Santoso (Owner)"
              className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Lingkungan Pengujian
            </label>
            <input
              type="text"
              value={session.environmentLabel}
              onChange={(e) =>
                setSession((prev) => ({ ...prev, environmentLabel: e.target.value }))
              }
              placeholder="Staging / Production / Sandbox Hybrid"
              className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Versi / Tag Rilis
            </label>
            <input
              type="text"
              value={session.appReleaseLabel}
              onChange={(e) =>
                setSession((prev) => ({ ...prev, appReleaseLabel: e.target.value }))
              }
              placeholder="Dropship OS v1.0"
              className="w-full px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
      </Surface>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Surface className="p-4">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Total Skenario E2E
          </p>
          <p className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
            {summary.total}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {UAT_CATEGORIES.length} kategori modul lengkap
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            Lolos (PASS)
          </p>
          <p className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">
            {summary.passed}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {summary.passRatePercent}% dari total skenario
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
            Gagal / Bug (FAIL)
          </p>
          <p className="text-2xl font-bold font-mono text-red-600 dark:text-red-400 mt-1">
            {summary.failed}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {summary.p0Failed} temuan pada skenario P0
          </p>
        </Surface>
        <Surface className="p-4">
          <p className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
            Kritis P0 Lolos
          </p>
          <p className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
            {summary.p0Passed}/{summary.p0Total}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Wajib 100% lolos sebelum rilis
          </p>
        </Surface>
        <Surface className="p-4 col-span-2 lg:col-span-1">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Belum Diuji / Dilewati
          </p>
          <p className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
            {summary.pending}
            <span className="text-sm font-normal text-slate-400"> / {summary.skipped} skip</span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Tereksekusi: {summary.executedCount}/{summary.total}
          </p>
        </Surface>
      </div>

      {/* Live System & Data Readiness Diagnostics */}
      <Surface className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Activity className="w-5 h-5 text-blue-500 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pra-Pemeriksaan Kesehatan Backend & Kesiapan Data Uji
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Verifikasi endpoint server real-time (/api/health, WA, RajaOngkir, Marketplace, Marketing Ads) serta kelengkapan entitas pada bisnis aktif sebelum memulai eksekusi UAT.
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={runLiveDiagnostics}
            disabled={checkingDiagnostics}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingDiagnostics ? 'animate-spin' : ''}`} />
            {checkingDiagnostics ? 'Memeriksa...' : 'Jalankan Cek Kesiapan Sistem'}
          </Button>
        </div>

        {/* Store Data Footprint */}
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-10 gap-2 text-center">
          {[
            { label: 'Order', count: activeDataStats.orders },
            { label: 'Produk', count: activeDataStats.products },
            { label: 'Supplier', count: activeDataStats.suppliers },
            { label: 'Pelanggan', count: activeDataStats.customers },
            { label: 'Kanal', count: activeDataStats.channels },
            { label: 'PO', count: activeDataStats.purchaseOrders },
            { label: 'Chat', count: activeDataStats.conversations },
            { label: 'Kampanye', count: activeDataStats.campaigns },
            { label: 'Kas Ledger', count: activeDataStats.financeTransactions },
            { label: 'Cloud Sync', count: firebaseSyncStatus },
          ].map((stat) => (
            <div
              key={stat.label}
              className="px-2 py-2 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800"
            >
              <p className="text-[10px] text-slate-500 dark:text-slate-400">{stat.label}</p>
              <p className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                {stat.count}
              </p>
            </div>
          ))}
        </div>

        {diagnostics && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Hasil Diagnostik Live ({diagnostics.checkedAt})
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                RajaOngkir: <strong className="font-mono">{diagnostics.rajaongkirMode}</strong> ·
                Gemini AI: <strong className="font-mono">{diagnostics.aiConfigured ? 'LIVE' : 'FALLBACK'}</strong> ·
                Marketplace: <strong className="font-mono">{diagnostics.marketplaceConnectedCount}/{diagnostics.marketplaceTotalCount}</strong> ·
                Ads API: <strong className="font-mono">{diagnostics.marketingConnectedCount}/{diagnostics.marketingTotalCount}</strong>
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2">
              {diagnostics.endpointsStatus.map((ep) => (
                <div
                  key={ep.path}
                  className={`p-2.5 rounded-lg border text-xs ${
                    ep.ok
                      ? 'bg-emerald-500/5 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-red-500/5 border-red-500/30 text-red-700 dark:text-red-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-semibold">
                    <span className="truncate">{ep.label}</span>
                    {ep.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] opacity-85 mt-0.5 truncate">{ep.detail}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Surface>

      {/* Filters & Search */}
      <Surface className="p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode (mis. UAT-D06), modul, langkah uji, margin, RajaOngkir, atau catatan bug..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter kategori UAT"
                className="px-2.5 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">Semua Kategori ({UAT_CATEGORIES.length})</option>
                {UAT_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.code}. {cat.title}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | UatPriority)}
              aria-label="Filter prioritas UAT"
              className="px-2.5 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              <option value="ALL">Semua Prioritas</option>
              <option value="P0">Hanya P0 (Kritis)</option>
              <option value="P1">Hanya P1 (Tinggi)</option>
              <option value="P2">Hanya P2 (Pendukung)</option>
            </select>

            <Button variant="secondary" size="sm" onClick={() => toggleAllCategories(true)}>
              Buka Semua
            </Button>
            <Button variant="secondary" size="sm" onClick={() => toggleAllCategories(false)}>
              Tutup Semua
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'ALL', label: `Semua (${UAT_TEST_CASES.length})` },
              { id: 'PENDING', label: `Belum Diuji (${summary.pending})` },
              { id: 'PASS', label: `Lolos (${summary.passed})` },
              { id: 'FAIL', label: `Gagal / Bug (${summary.failed})` },
              { id: 'SKIPPED', label: `Dilewati (${summary.skipped})` },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                statusFilter === pill.id
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </Surface>

      {/* Categories & Cases */}
      {visibleCategories.length === 0 ? (
        <Surface>
          <EmptyState
            title="Tidak ada skenario UAT yang cocok"
            description="Ubah kata kunci pencarian atau setel ulang filter status/kategori untuk melihat skenario pengujian."
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setCategoryFilter('ALL');
                  setStatusFilter('ALL');
                  setPriorityFilter('ALL');
                }}
              >
                Tampilkan Semua Skenario
              </Button>
            }
          />
        </Surface>
      ) : (
        <div className="space-y-4">
          {visibleCategories.map(({ category, allCount, passedCount, failedCount, cases }) => {
            const isOpen = expandedCategories[category.id] ?? true;
            return (
              <Surface key={category.id} className="overflow-hidden">
                <div className="p-4 sm:px-5 bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCategories((prev) => ({
                        ...prev,
                        [category.id]: !isOpen,
                      }))
                    }
                    className="flex items-start gap-3 text-left cursor-pointer flex-1 min-w-0"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 mt-1 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-blue-600 text-white">
                          {category.code}
                        </span>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {category.title}
                        </h3>
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          ({passedCount}/{allCount} Lolos)
                        </span>
                        {failedCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-red-500/15 text-red-600 dark:text-red-400">
                            <AlertTriangle className="w-3 h-3" />
                            {failedCount} Gagal
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {category.description}
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 lg:pl-0">
                    {category.targetPage !== 'uat-checklist' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setActivePage(category.targetPage)}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Buka Modul
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => markCategoryAllStatus(category.id, 'PASS')}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      Tandai Semua Lolos
                    </Button>
                  </div>
                </div>

                {isOpen && (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {cases.map((tc) => {
                      const rec = session.records[tc.id] || {
                        status: 'PENDING' as UatCaseStatus,
                        notes: '',
                        evidenceRef: '',
                      };

                      const priorityClass =
                        tc.priority === 'P0'
                          ? 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30'
                          : tc.priority === 'P1'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                            : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';

                      return (
                        <div key={tc.id} className="p-4 sm:p-5 space-y-3">
                          <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-3">
                            <div className="space-y-1.5 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                                  {tc.code}
                                </span>
                                <span
                                  className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${priorityClass}`}
                                >
                                  {tc.priority}
                                </span>
                                <span className="text-[11px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 font-medium">
                                  Peran Uji: {tc.roleScope}
                                </span>
                                {tc.targetPage !== 'uat-checklist' && (
                                  <button
                                    type="button"
                                    onClick={() => setActivePage(tc.targetPage)}
                                    className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    {tc.targetPageLabel}
                                  </button>
                                )}
                              </div>
                              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {tc.title}
                              </h4>
                            </div>

                            {/* Status Selector Buttons */}
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {STATUS_BUTTONS.map((btn) => {
                                const isActive = rec.status === btn.value;
                                return (
                                  <button
                                    key={btn.value}
                                    type="button"
                                    onClick={() => updateCaseStatus(tc.id, btn.value)}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                                      isActive
                                        ? btn.activeClass
                                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                                    }`}
                                  >
                                    {btn.value === 'PASS' && <CheckCircle2 className="w-3.5 h-3.5" />}
                                    {btn.value === 'FAIL' && <XCircle className="w-3.5 h-3.5" />}
                                    {btn.value === 'SKIPPED' && <MinusCircle className="w-3.5 h-3.5" />}
                                    {btn.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Precondition, Steps, Expected Result */}
                          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
                            <div className="lg:col-span-4 p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 space-y-2">
                              <div>
                                <p className="font-semibold text-slate-700 dark:text-slate-200">
                                  Prasyarat Data & Kondisi:
                                </p>
                                <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                                  {tc.precondition}
                                </p>
                              </div>
                              <div>
                                <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                                  Ekspektasi Hasil Lulus:
                                </p>
                                <p className="text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                                  {tc.expectedResult}
                                </p>
                              </div>
                            </div>

                            <div className="lg:col-span-5 p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
                              <p className="font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                                Langkah Pengujian End-to-End:
                              </p>
                              <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                                {tc.steps.map((step, index) => (
                                  <li key={index}>{step}</li>
                                ))}
                              </ol>
                            </div>

                            <div className="lg:col-span-3 space-y-2">
                              <div>
                                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                  Referensi Bukti (ID Order / Screenshot)
                                </label>
                                <input
                                  type="text"
                                  value={rec.evidenceRef}
                                  onChange={(e) =>
                                    updateCaseField(tc.id, 'evidenceRef', e.target.value)
                                  }
                                  placeholder="Mis. ORD-2026-004 / PO-101"
                                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                  Catatan Tester / Detail Temuan Bug
                                </label>
                                <textarea
                                  rows={3}
                                  value={rec.notes}
                                  onChange={(e) =>
                                    updateCaseField(tc.id, 'notes', e.target.value)
                                  }
                                  placeholder="Catat hasil observasi, error console, atau penyesuaian..."
                                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                                />
                              </div>
                              {rec.updatedAt && (
                                <p className="text-[10px] text-slate-400">
                                  Diperbarui: {new Date(rec.updatedAt).toLocaleString('id-ID')}
                                  {rec.updatedBy ? ` oleh ${rec.updatedBy}` : ''}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Surface>
            );
          })}
        </div>
      )}
    </div>
  );
}
