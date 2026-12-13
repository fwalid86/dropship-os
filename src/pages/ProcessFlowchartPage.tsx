import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  ExternalLink,
  GitBranch,
  Megaphone,
  MessageSquare,
  Package,
  Play,
  RotateCcw,
} from 'lucide-react';
import { EndToEndFlowDiagram } from '../components/flowchart/EndToEndFlowDiagram';
import { GrowthMarketingFlowDiagram } from '../components/flowchart/GrowthMarketingFlowDiagram';
import { Accordion, Button, SectionHeader, Surface } from '../components/ui/Primitives';
import { useAppStore } from '../stores/useAppStore';
import {
  buildConversationTracePath,
  buildOrderTracePath,
  computeFlowchartLiveCounts,
  DROPSHIP_FLOW_NODES,
  DROPSHIP_FLOW_PHASES,
  DropshipFlowNodeId,
  FLOWCHART_SCENARIOS,
  FlowchartFilterMode,
  FlowchartScenarioKey,
} from '../utils/dropshipFlowchart';
import {
  classifyCampaignNode,
  classifyContentNode,
  classifyProductResearchNode,
  classifySupplierCandidateNode,
  computeGrowthFlowLiveCounts,
  GROWTH_FLOW_NODES,
  GROWTH_FLOW_PHASES,
  GROWTH_FLOW_SCENARIOS,
  GrowthFlowchartFilterMode,
  GrowthFlowNodeId,
  GrowthFlowScenarioKey,
} from '../utils/growthFlowchart';
import { formatCompactIDR, formatDateID, formatIDR, ORDER_STATUS_META } from '../utils/formatters';
import {
  formatCampaignStatusLabel,
  formatContentStatusLabel,
} from '../utils/processFlow';

type TraceSelection =
  | { kind: 'NONE' }
  | { kind: 'ORDER'; orderId: string }
  | { kind: 'CONVERSATION'; conversationId: string }
  | { kind: 'SCENARIO'; scenarioKey: FlowchartScenarioKey };

type GrowthTraceSelection =
  | { kind: 'NONE' }
  | { kind: 'SCENARIO'; scenarioKey: GrowthFlowScenarioKey }
  | { kind: 'RESEARCH'; researchId: string }
  | { kind: 'CANDIDATE'; candidateId: string }
  | { kind: 'CONTENT'; contentId: string }
  | { kind: 'CAMPAIGN'; campaignId: string };

const FILTER_TABS: Array<{ id: FlowchartFilterMode; label: string }> = [
  { id: 'ALL', label: 'Semua Alur' },
  { id: 'WA_PRA_ORDER', label: 'Chat WA & Stok' },
  { id: 'PAYMENT_COD', label: 'Audit, Invoice & Bayar' },
  { id: 'PO_SHIPPING', label: 'PO & Kirim' },
  { id: 'EXCEPTIONS', label: 'Kendala & Retur' },
];

const GROWTH_FILTER_TABS: Array<{ id: GrowthFlowchartFilterMode; label: string }> = [
  { id: 'ALL', label: 'Semua Pilar' },
  { id: 'RISET', label: 'Riset Produk & Supplier' },
  { id: 'PEMASARAN', label: 'Pemasaran' },
  { id: 'KONTEN', label: 'Konten' },
  { id: 'IKLAN', label: 'Promosi & Iklan' },
];

export function ProcessFlowchartPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const flowchartMode = useAppStore((s) => s.flowchartMode);
  const setFlowchartMode = useAppStore((s) => s.setFlowchartMode);
  const uxMode = useAppStore((s) => s.uxMode);

  const orders = useAppStore((s) => s.orders);
  const conversations = useAppStore((s) => s.conversations);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const shipments = useAppStore((s) => s.shipments);

  const productResearches = useAppStore((s) => s.productResearches);
  const supplierCandidates = useAppStore((s) => s.supplierCandidates);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const contents = useAppStore((s) => s.contents);
  const campaigns = useAppStore((s) => s.campaigns);

  const setActivePage = useAppStore((s) => s.setActivePage);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setSelectedConversationId = useAppStore((s) => s.setSelectedConversationId);
  const setQuickCreateOrderOpen = useAppStore((s) => s.setQuickCreateOrderOpen);

  // Operations flowchart state
  const [selectedNodeId, setSelectedNodeId] = useState<DropshipFlowNodeId>('wa_inbound');
  const [filterMode, setFilterMode] = useState<FlowchartFilterMode>('ALL');
  const [trace, setTrace] = useState<TraceSelection>({ kind: 'NONE' });

  // Growth / Sourcing / Marketing / Content / Ads flowchart state
  const [selectedGrowthNodeId, setSelectedGrowthNodeId] =
    useState<GrowthFlowNodeId>('rp_radar');
  const [growthFilterMode, setGrowthFilterMode] =
    useState<GrowthFlowchartFilterMode>('ALL');
  const [growthTrace, setGrowthTrace] = useState<GrowthTraceSelection>({ kind: 'NONE' });

  // Scoped business data
  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );
  const bizConversations = useMemo(
    () => conversations.filter((c) => c.businessId === activeBusinessId),
    [conversations, activeBusinessId]
  );
  const bizPos = useMemo(
    () => purchaseOrders.filter((po) => po.businessId === activeBusinessId),
    [purchaseOrders, activeBusinessId]
  );
  const bizShipments = useMemo(
    () => shipments.filter((s) => s.businessId === activeBusinessId),
    [shipments, activeBusinessId]
  );

  const bizResearches = useMemo(
    () => (productResearches || []).filter((r) => r.businessId === activeBusinessId),
    [productResearches, activeBusinessId]
  );
  const bizCandidates = useMemo(
    () => (supplierCandidates || []).filter((c) => c.businessId === activeBusinessId),
    [supplierCandidates, activeBusinessId]
  );
  const bizProducts = useMemo(
    () => (products || []).filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );
  const bizSuppliers = useMemo(
    () => (suppliers || []).filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );
  const bizContents = useMemo(
    () => (contents || []).filter((c) => c.businessId === activeBusinessId),
    [contents, activeBusinessId]
  );
  const bizCampaigns = useMemo(
    () => (campaigns || []).filter((c) => c.businessId === activeBusinessId),
    [campaigns, activeBusinessId]
  );

  const liveCounts = useMemo(
    () =>
      computeFlowchartLiveCounts({
        orders: bizOrders,
        conversations: bizConversations,
        purchaseOrders: bizPos,
        shipments: bizShipments,
      }),
    [bizOrders, bizConversations, bizPos, bizShipments]
  );

  const growthLiveCounts = useMemo(
    () =>
      computeGrowthFlowLiveCounts({
        productResearches: bizResearches,
        supplierCandidates: bizCandidates,
        products: bizProducts,
        suppliers: bizSuppliers,
        contents: bizContents,
        campaigns: bizCampaigns,
      }),
    [bizResearches, bizCandidates, bizProducts, bizSuppliers, bizContents, bizCampaigns]
  );

  const nodeMap = useMemo(
    () => new Map(DROPSHIP_FLOW_NODES.map((n) => [n.id, n])),
    []
  );
  const phaseMap = useMemo(
    () => new Map(DROPSHIP_FLOW_PHASES.map((p) => [p.id, p])),
    []
  );

  const growthNodeMap = useMemo(
    () => new Map(GROWTH_FLOW_NODES.map((n) => [n.id, n])),
    []
  );
  const growthPhaseMap = useMemo(
    () => new Map(GROWTH_FLOW_PHASES.map((p) => [p.id, p])),
    []
  );

  const waConversations = useMemo(
    () =>
      bizConversations.filter(
        (c) => c.channel === 'WhatsApp' || c.followUpStatus !== 'RESOLVED'
      ),
    [bizConversations]
  );

  // Operations trace info
  const activeTraceInfo = useMemo<{
    path: DropshipFlowNodeId[];
    currentNodeId: DropshipFlowNodeId | null;
    label: string;
    description: string;
  }>(() => {
    if (trace.kind === 'ORDER') {
      const ord = bizOrders.find((o) => o.id === trace.orderId);
      if (ord) {
        const hasConv = bizConversations.some(
          (c) => c.relatedOrderId === ord.id || c.customerId === ord.customerId
        );
        const path = buildOrderTracePath(ord, bizPos, hasConv);
        const cur = path[path.length - 1] ?? null;
        return {
          path,
          currentNodeId: cur,
          label: `Jejak Pesanan ${ord.orderNumber} (${ord.customerName})`,
          description: `Status saat ini: ${ORDER_STATUS_META[ord.fulfillmentStatus].label} · ${formatIDR(ord.totalOrderValue)}`,
        };
      }
    }
    if (trace.kind === 'CONVERSATION') {
      const conv = bizConversations.find((c) => c.id === trace.conversationId);
      if (conv) {
        const path = buildConversationTracePath(conv);
        const cur = path[path.length - 1] ?? null;
        return {
          path,
          currentNodeId: cur,
          label: `Jejak Chat WA · ${conv.customerName}`,
          description: `${conv.label} · ${conv.messages.length} pesan tercatat`,
        };
      }
    }
    if (trace.kind === 'SCENARIO') {
      const spec = FLOWCHART_SCENARIOS[trace.scenarioKey];
      return {
        path: spec.path,
        currentNodeId: spec.focusNode,
        label: spec.label,
        description: spec.description,
      };
    }
    return { path: [], currentNodeId: null, label: '', description: '' };
  }, [trace, bizOrders, bizConversations, bizPos]);

  // Growth trace info
  const activeGrowthTraceInfo = useMemo<{
    path: GrowthFlowNodeId[];
    currentNodeId: GrowthFlowNodeId | null;
    label: string;
    description: string;
  }>(() => {
    if (growthTrace.kind === 'SCENARIO') {
      const spec = GROWTH_FLOW_SCENARIOS[growthTrace.scenarioKey];
      return {
        path: spec.path,
        currentNodeId: spec.focusNode,
        label: spec.label,
        description: spec.description,
      };
    }
    if (growthTrace.kind === 'RESEARCH') {
      const item = bizResearches.find((r) => r.id === growthTrace.researchId);
      if (item) {
        const target = classifyProductResearchNode(item);
        const path: GrowthFlowNodeId[] =
          target === 'rp_radar'
            ? ['rp_radar']
            : target === 'rp_margin_validasi'
              ? ['rp_radar', 'rp_margin_validasi']
              : target === 'rp_dropped'
                ? ['rp_radar', 'rp_margin_validasi', 'rp_dropped']
                : [
                    'rp_radar',
                    'rp_margin_validasi',
                    'rs_sourcing',
                    'rs_verifikasi_sampel',
                    'pm_katalog_penawaran',
                  ];
        return {
          path,
          currentNodeId: target,
          label: `Riset Produk · ${item.name}`,
          description: `${item.category} · Target jual ${formatIDR(item.targetSellingPrice)}`,
        };
      }
    }
    if (growthTrace.kind === 'CANDIDATE') {
      const cand = bizCandidates.find((c) => c.id === growthTrace.candidateId);
      if (cand) {
        const target = classifySupplierCandidateNode(cand);
        const path: GrowthFlowNodeId[] =
          target === 'rs_sourcing'
            ? ['rs_sourcing']
            : target === 'rs_rejected'
              ? ['rs_sourcing', 'rs_verifikasi_sampel', 'rs_rejected']
              : target === 'pm_katalog_penawaran'
                ? ['rs_sourcing', 'rs_verifikasi_sampel', 'pm_katalog_penawaran']
                : ['rs_sourcing', 'rs_verifikasi_sampel'];
        return {
          path,
          currentNodeId: target,
          label: `Kandidat Supplier · ${cand.name}`,
          description: `${cand.city} · Sumber: ${cand.sourcingSource}`,
        };
      }
    }
    if (growthTrace.kind === 'CONTENT') {
      const ct = bizContents.find((c) => c.id === growthTrace.contentId);
      if (ct) {
        const target = classifyContentNode(ct);
        const path: GrowthFlowNodeId[] =
          target === 'kt_skrip_ai'
            ? ['pm_strategi_kanal', 'kt_skrip_ai']
            : ['pm_strategi_kanal', 'kt_skrip_ai', 'kt_publikasi_organik'];
        return {
          path,
          currentNodeId: target,
          label: `Konten · ${ct.title}`,
          description: `${ct.platform} · Status: ${formatContentStatusLabel(ct.status)}`,
        };
      }
    }
    if (growthTrace.kind === 'CAMPAIGN') {
      const cmp = bizCampaigns.find((c) => c.id === growthTrace.campaignId);
      if (cmp) {
        const target = classifyCampaignNode(cmp);
        const roas = cmp.spent > 0 ? cmp.attributedRevenue / cmp.spent : 0;
        const path: GrowthFlowNodeId[] =
          target === 'ik_cutloss_optimasi'
            ? ['kt_publikasi_organik', 'ik_uji_kampanye', 'ik_cutloss_optimasi', 'kt_skrip_ai']
            : target === 'ik_scaling_traffic'
              ? ['kt_publikasi_organik', 'ik_uji_kampanye', 'ik_scaling_traffic']
              : ['kt_publikasi_organik', 'ik_uji_kampanye'];
        return {
          path,
          currentNodeId: target,
          label: `Kampanye Iklan · ${cmp.name}`,
          description: `${cmp.channelType} · Spend ${formatIDR(cmp.spent)} · ROAS ${roas.toFixed(2)}x`,
        };
      }
    }
    return { path: [], currentNodeId: null, label: '', description: '' };
  }, [growthTrace, bizResearches, bizCandidates, bizContents, bizCampaigns]);

  // Selected Operations node
  const selectedNode = nodeMap.get(selectedNodeId) || DROPSHIP_FLOW_NODES[0];
  const selectedPhase = phaseMap.get(selectedNode.phase);
  const selectedOrders = liveCounts.nodeOrderMap[selectedNode.id] || [];
  const selectedConversations = liveCounts.nodeConversationMap[selectedNode.id] || [];

  const currentNodeIndex = DROPSHIP_FLOW_NODES.findIndex((n) => n.id === selectedNode.id);
  const prevNode = currentNodeIndex > 0 ? DROPSHIP_FLOW_NODES[currentNodeIndex - 1] : null;
  const nextNode =
    currentNodeIndex < DROPSHIP_FLOW_NODES.length - 1
      ? DROPSHIP_FLOW_NODES[currentNodeIndex + 1]
      : null;

  // Selected Growth node
  const selectedGrowthNode =
    growthNodeMap.get(selectedGrowthNodeId) || GROWTH_FLOW_NODES[0];
  const selectedGrowthPhase = growthPhaseMap.get(selectedGrowthNode.phase);
  const selectedGrowthRecords = growthLiveCounts.nodeRecordsMap[selectedGrowthNode.id];
  const selectedGrowthCount = growthLiveCounts.nodeCountMap[selectedGrowthNode.id] || 0;

  const currentGrowthIndex = GROWTH_FLOW_NODES.findIndex(
    (n) => n.id === selectedGrowthNode.id
  );
  const prevGrowthNode =
    currentGrowthIndex > 0 ? GROWTH_FLOW_NODES[currentGrowthIndex - 1] : null;
  const nextGrowthNode =
    currentGrowthIndex < GROWTH_FLOW_NODES.length - 1
      ? GROWTH_FLOW_NODES[currentGrowthIndex + 1]
      : null;

  const traceSelectValue =
    trace.kind === 'ORDER'
      ? `order:${trace.orderId}`
      : trace.kind === 'CONVERSATION'
        ? `conv:${trace.conversationId}`
        : trace.kind === 'SCENARIO'
          ? `sim:${trace.scenarioKey}`
          : '';

  const growthTraceSelectValue =
    growthTrace.kind === 'SCENARIO'
      ? `sim:${growthTrace.scenarioKey}`
      : growthTrace.kind === 'RESEARCH'
        ? `res:${growthTrace.researchId}`
        : growthTrace.kind === 'CANDIDATE'
          ? `cand:${growthTrace.candidateId}`
          : growthTrace.kind === 'CONTENT'
            ? `cnt:${growthTrace.contentId}`
            : growthTrace.kind === 'CAMPAIGN'
              ? `cmp:${growthTrace.campaignId}`
              : '';

  const handleTraceSelectChange = (val: string) => {
    if (!val) {
      setTrace({ kind: 'NONE' });
      return;
    }
    if (val.startsWith('order:')) {
      const orderId = val.slice('order:'.length);
      const ord = bizOrders.find((o) => o.id === orderId);
      setTrace({ kind: 'ORDER', orderId });
      if (ord) {
        const hasConv = bizConversations.some(
          (c) => c.relatedOrderId === ord.id || c.customerId === ord.customerId
        );
        const path = buildOrderTracePath(ord, bizPos, hasConv);
        if (path.length > 0) setSelectedNodeId(path[path.length - 1]);
      }
      return;
    }
    if (val.startsWith('conv:')) {
      const conversationId = val.slice('conv:'.length);
      const conv = bizConversations.find((c) => c.id === conversationId);
      setTrace({ kind: 'CONVERSATION', conversationId });
      if (conv) {
        const path = buildConversationTracePath(conv);
        if (path.length > 0) setSelectedNodeId(path[path.length - 1]);
      }
      return;
    }
    if (val.startsWith('sim:')) {
      const scenarioKey = val.slice('sim:'.length) as FlowchartScenarioKey;
      setTrace({ kind: 'SCENARIO', scenarioKey });
      setFilterMode('ALL');
      setSelectedNodeId(FLOWCHART_SCENARIOS[scenarioKey].focusNode);
    }
  };

  const handleGrowthTraceSelectChange = (val: string) => {
    if (!val) {
      setGrowthTrace({ kind: 'NONE' });
      return;
    }
    if (val.startsWith('sim:')) {
      const scenarioKey = val.slice('sim:'.length) as GrowthFlowScenarioKey;
      setGrowthTrace({ kind: 'SCENARIO', scenarioKey });
      setGrowthFilterMode('ALL');
      setSelectedGrowthNodeId(GROWTH_FLOW_SCENARIOS[scenarioKey].focusNode);
      return;
    }
    if (val.startsWith('res:')) {
      const researchId = val.slice('res:'.length);
      const item = bizResearches.find((r) => r.id === researchId);
      setGrowthTrace({ kind: 'RESEARCH', researchId });
      setGrowthFilterMode('ALL');
      if (item) setSelectedGrowthNodeId(classifyProductResearchNode(item));
      return;
    }
    if (val.startsWith('cand:')) {
      const candidateId = val.slice('cand:'.length);
      const cand = bizCandidates.find((c) => c.id === candidateId);
      setGrowthTrace({ kind: 'CANDIDATE', candidateId });
      setGrowthFilterMode('ALL');
      if (cand) setSelectedGrowthNodeId(classifySupplierCandidateNode(cand));
      return;
    }
    if (val.startsWith('cnt:')) {
      const contentId = val.slice('cnt:'.length);
      const ct = bizContents.find((c) => c.id === contentId);
      setGrowthTrace({ kind: 'CONTENT', contentId });
      setGrowthFilterMode('ALL');
      if (ct) setSelectedGrowthNodeId(classifyContentNode(ct));
      return;
    }
    if (val.startsWith('cmp:')) {
      const campaignId = val.slice('cmp:'.length);
      const cmp = bizCampaigns.find((c) => c.id === campaignId);
      setGrowthTrace({ kind: 'CAMPAIGN', campaignId });
      setGrowthFilterMode('ALL');
      if (cmp) setSelectedGrowthNodeId(classifyCampaignNode(cmp));
    }
  };

  return (
    <div className="space-y-6" data-testid="process-flowchart-page">
      {/* Page Header + Diagram Mode Switcher */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {flowchartMode === 'growth'
              ? 'Diagram Alir Riset, Supplier, Pemasaran, Konten & Iklan'
              : 'Diagram Alir Proses Dropshipping (Chat WA → Closing)'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {flowchartMode === 'growth'
              ? 'Peta strategi mulai dari riset produk, cari supplier, produksi konten, hingga iklan.'
              : 'Peta alur order mulai dari chat WA masuk, cek bayar/COD, PO supplier, hingga selesai.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Pilih jenis diagram alir"
            className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
          >
            <button
              type="button"
              role="tab"
              data-testid="flowchart-tab-growth"
              aria-selected={flowchartMode === 'growth'}
              onClick={() => setFlowchartMode('growth')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                flowchartMode === 'growth'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Riset, Pemasaran, Konten &amp; Iklan
            </button>
            <button
              type="button"
              role="tab"
              data-testid="flowchart-tab-operations"
              aria-selected={flowchartMode === 'operations'}
              onClick={() => setFlowchartMode('operations')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                flowchartMode === 'operations'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Operasional Order (WA → Closing)
            </button>
          </div>

          {flowchartMode === 'growth' ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setActivePage('research')}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Buka Riset Produk</span>
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setActivePage('inbox')}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Buka Chat WA Masuk</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => setQuickCreateOrderOpen(true)}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Buat Pesanan Baru</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {flowchartMode === 'growth' ? (
        <>
          {/* 4-Column Live Growth Pipeline Summary Strip */}
          <Accordion
            key={`growth-kpi-${uxMode}`}
            defaultOpen={uxMode === 'advanced'}
            title="Ringkasan Angka per Fase Pemasaran"
            meta={`${growthLiveCounts.researchCount} riset · ${growthLiveCounts.verifiedFirstHandCount} supplier · ${growthLiveCounts.activeCampaignCount} iklan aktif`}
          >
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Surface className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Fase 1 · Riset Produk &amp; Kelayakan
              </div>
              <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                {growthLiveCounts.researchCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Kandidat produk di pipeline Radar Tren, uji margin &amp; CPA
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Fase 2 · Supplier Tangan Pertama
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  {growthLiveCounts.verifiedFirstHandCount}
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  / {bizCandidates.length} kandidat
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Pabrik/distributor terverifikasi siap grosir &amp; dropship
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Fase 3–4 · Katalog &amp; Kalender Konten
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono text-2xl font-bold tabular-nums text-sky-600 dark:text-sky-400">
                  {growthLiveCounts.contentPipelineCount}
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  konten · {growthLiveCounts.activeCatalogCount} SKU
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Materi hook AI, video pendek &amp; jadwal publikasi multi-kanal
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Fase 5 · Promosi &amp; Performa Iklan
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {growthLiveCounts.activeCampaignCount}
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  aktif · ROAS {growthLiveCounts.blendedRoas.toFixed(2)}x
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Kampanye berbayar aktif pengalir traffic ke Chat WA &amp; Order
              </div>
            </Surface>
          </div>
          </Accordion>

          {/* Main Growth Flowchart Surface */}
          <Surface className="p-4 space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div
                role="tablist"
                aria-label="Filter pilar riset, pemasaran, konten, dan iklan"
                className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto max-w-full"
              >
                {GROWTH_FILTER_TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={growthFilterMode === item.id}
                    onClick={() => setGrowthFilterMode(item.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      growthFilterMode === item.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="growth-flowchart-trace-select"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
                >
                  Lacak / Simulasi Jalur:
                </label>
                <select
                  id="growth-flowchart-trace-select"
                  value={growthTraceSelectValue}
                  onChange={(e) => handleGrowthTraceSelectChange(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 max-w-full sm:max-w-[340px] cursor-pointer"
                >
                  <option value="">Tampilkan Semua Alur (Tanpa Sorotan)</option>
                  <optgroup label="Simulasi Skenario Utama">
                    {(Object.keys(GROWTH_FLOW_SCENARIOS) as GrowthFlowScenarioKey[]).map((key) => (
                      <option key={key} value={`sim:${key}`}>
                        {GROWTH_FLOW_SCENARIOS[key].label}
                      </option>
                    ))}
                  </optgroup>
                  {bizResearches.length > 0 && (
                    <optgroup label="Pipeline Riset Produk">
                      {bizResearches.slice(0, 12).map((r) => (
                        <option key={r.id} value={`res:${r.id}`}>
                          Riset: {r.name} ({r.stage})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {bizCandidates.length > 0 && (
                    <optgroup label="Kandidat Supplier Tangan Pertama">
                      {bizCandidates.slice(0, 12).map((c) => (
                        <option key={c.id} value={`cand:${c.id}`}>
                          Supplier: {c.name} ({c.city})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {bizContents.length > 0 && (
                    <optgroup label="Kalender Konten">
                      {bizContents.slice(0, 12).map((ct) => (
                        <option key={ct.id} value={`cnt:${ct.id}`}>
                          Konten: {ct.title} ({ct.platform})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {bizCampaigns.length > 0 && (
                    <optgroup label="Kampanye Promosi & Iklan">
                      {bizCampaigns.slice(0, 12).map((cmp) => (
                        <option key={cmp.id} value={`cmp:${cmp.id}`}>
                          Iklan: {cmp.name} ({cmp.channelType})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>

                {growthTrace.kind !== 'NONE' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setGrowthTrace({ kind: 'NONE' })}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Sorotan</span>
                  </Button>
                )}
              </div>
            </div>

            {growthTrace.kind !== 'NONE' && activeGrowthTraceInfo.path.length > 0 && (
              <div className="pb-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                      {activeGrowthTraceInfo.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {activeGrowthTraceInfo.description}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    {activeGrowthTraceInfo.path.length} tahap terhubung
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {activeGrowthTraceInfo.path.map((nodeId, idx) => {
                    const n = growthNodeMap.get(nodeId);
                    if (!n) return null;
                    const isSelected = selectedGrowthNodeId === nodeId;
                    return (
                      <div key={`${nodeId}-${idx}`} className="inline-flex items-center gap-1.5">
                        {idx > 0 && (
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedGrowthNodeId(nodeId)}
                          className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            isSelected
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {n.stepCode}. {n.shortTitle}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <GrowthMarketingFlowDiagram
              selectedNodeId={selectedGrowthNodeId}
              onSelectNode={setSelectedGrowthNodeId}
              nodeCounts={growthLiveCounts.nodeCountMap}
              highlightedPath={activeGrowthTraceInfo.path}
              currentTracedNodeId={activeGrowthTraceInfo.currentNodeId}
              filterMode={growthFilterMode}
            />
          </Surface>

          {/* Bottom 2-Column Growth Stage Detail & Live Records Inspector */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            <Surface className="xl:col-span-7 p-5 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                        Tahap {selectedGrowthNode.stepCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {selectedGrowthNode.stageRef}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedGrowthPhase?.title}</span>
                      <span aria-hidden="true">·</span>
                      <span>PIC: {selectedGrowthNode.actorRole}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">Ritme: {selectedGrowthNode.sla}</span>
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      {selectedGrowthNode.title}
                    </h2>
                  </div>

                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => setActivePage(selectedGrowthNode.targetPage)}
                  >
                    <span>{selectedGrowthNode.ctaLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Pemicu Masuk (Input)
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {selectedGrowthNode.inputTrigger}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Syarat Lolos &amp; Output Tahap
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {selectedGrowthNode.gateOutput}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Langkah Eksekusi Standar (SOP)
                  </div>
                  <ol className="space-y-2">
                    {selectedGrowthNode.sopSteps.map((stepText, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                      >
                        <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5 shrink-0">
                          0{idx + 1}.
                        </span>
                        <span>{stepText}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!prevGrowthNode}
                  onClick={() => prevGrowthNode && setSelectedGrowthNodeId(prevGrowthNode.id)}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>
                    {prevGrowthNode
                      ? `${prevGrowthNode.stepCode}. ${prevGrowthNode.shortTitle}`
                      : 'Awal Alur'}
                  </span>
                </Button>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedGrowthNode.id === 'ik_scaling_traffic' && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setFlowchartMode('operations')}
                    >
                      <GitBranch className="w-3.5 h-3.5" />
                      <span>Lanjut ke Alur Order (WA → Closing)</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!nextGrowthNode}
                    onClick={() => nextGrowthNode && setSelectedGrowthNodeId(nextGrowthNode.id)}
                  >
                    <span>
                      {nextGrowthNode
                        ? `${nextGrowthNode.stepCode}. ${nextGrowthNode.shortTitle}`
                        : 'Akhir Alur Growth'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </Surface>

            {/* Right: Live Items Sitting at Selected Growth Stage */}
            <Surface className="xl:col-span-5 p-5 flex flex-col space-y-4">
              <SectionHeader
                title={`Data Aktif di Tahap ${selectedGrowthNode.stepCode}`}
                subtitle={`${selectedGrowthCount} item tercatat di tahap ini`}
                action={
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const scenarioKey: GrowthFlowScenarioKey =
                        selectedGrowthNode.phase === 'RISET_SUPPLIER'
                          ? 'SOURCING_SCRAPE'
                          : selectedGrowthNode.id === 'rp_dropped'
                            ? 'PRODUCT_DROPPED'
                            : selectedGrowthNode.id === 'ik_cutloss_optimasi' ||
                                selectedGrowthNode.phase === 'KONTEN'
                              ? 'CONTENT_TO_ADS_ITERATION'
                              : 'WINNING_LAUNCH';
                      setGrowthTrace({ kind: 'SCENARIO', scenarioKey });
                    }}
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Simulasikan Jalur</span>
                  </Button>
                }
              />

              <div className="flex-1 space-y-3 max-h-[420px] overflow-y-auto pr-1">
                {selectedGrowthCount === 0 ? (
                  <div className="py-10 text-center space-y-3 border-t border-slate-200 dark:border-slate-800">
                    <CheckCircle2 className="w-6 h-6 text-slate-400 mx-auto" />
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Belum ada item di tahap ini
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                        Tambahkan riset produk, scraping supplier, jadwal konten, atau kampanye iklan dari modul terkait untuk memantau progres otomatis.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setActivePage(selectedGrowthNode.targetPage)}
                    >
                      <span>{selectedGrowthNode.ctaLabel}</span>
                    </Button>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                    {selectedGrowthRecords.researches.map((res) => (
                      <div key={res.id} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {res.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            Riset Produk · {res.category} · Target {formatIDR(res.targetSellingPrice)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setGrowthTrace({ kind: 'RESEARCH', researchId: res.id })
                            }
                          >
                            <GitBranch className="w-3.5 h-3.5" />
                            <span>Lacak</span>
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setActivePage('research')}
                          >
                            <span>Buka</span>
                          </Button>
                        </div>
                      </div>
                    ))}

                    {selectedGrowthRecords.candidates.map((cand) => (
                      <div key={cand.id} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {cand.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Kandidat Supplier · {cand.city} · {cand.sourcingSource}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setGrowthTrace({ kind: 'CANDIDATE', candidateId: cand.id })
                            }
                          >
                            <GitBranch className="w-3.5 h-3.5" />
                            <span>Lacak</span>
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setActivePage('research')}
                          >
                            <span>Buka</span>
                          </Button>
                        </div>
                      </div>
                    ))}

                    {selectedGrowthRecords.products.map((prod) => (
                      <div key={prod.id} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {prod.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            Katalog Aktif · {prod.category} · Jual {formatIDR(prod.sellingPrice)}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setActivePage('products')}
                        >
                          <span>Katalog</span>
                        </Button>
                      </div>
                    ))}

                    {selectedGrowthRecords.suppliers.map((sup) => (
                      <div key={sup.id} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {sup.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Mitra Aktif · {sup.city} · SLA {sup.avgProcessingHours} jam
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setActivePage('suppliers')}
                        >
                          <span>Supplier</span>
                        </Button>
                      </div>
                    ))}

                    {selectedGrowthRecords.contents.map((ct) => (
                      <div key={ct.id} className="py-3 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {ct.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {ct.platform} · {formatContentStatusLabel(ct.status)} ·{' '}
                            {formatDateID(ct.scheduledDate)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setGrowthTrace({ kind: 'CONTENT', contentId: ct.id })
                            }
                          >
                            <GitBranch className="w-3.5 h-3.5" />
                            <span>Lacak</span>
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setActivePage('marketing')}
                          >
                            <span>Konten</span>
                          </Button>
                        </div>
                      </div>
                    ))}

                    {selectedGrowthRecords.campaigns.map((cmp) => {
                      const roas = cmp.spent > 0 ? cmp.attributedRevenue / cmp.spent : 0;
                      return (
                        <div key={cmp.id} className="py-3 flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {cmp.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                              {cmp.channelType} · {formatCampaignStatusLabel(cmp.status)} · ROAS{' '}
                              {roas.toFixed(2)}x
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setGrowthTrace({ kind: 'CAMPAIGN', campaignId: cmp.id })
                              }
                            >
                              <GitBranch className="w-3.5 h-3.5" />
                              <span>Lacak</span>
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => setActivePage('marketing')}
                            >
                              <Megaphone className="w-3.5 h-3.5" />
                              <span>Iklan</span>
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </Surface>
          </div>
        </>
      ) : (
        <>
          {/* 4-Column Live Pipeline Summary Strip */}
          <Accordion
            key={`ops-kpi-${uxMode}`}
            defaultOpen={uxMode === 'advanced'}
            title="Ringkasan Angka per Fase Operasional"
            meta={`${liveCounts.activeWaPraOrderCount} chat WA · ${liveCounts.validationStageCount} cek bayar · ${liveCounts.poAndShippingCount} PO & kirim · ${liveCounts.closingCount} selesai`}
          >
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Surface className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Fase 1 · Chat WA &amp; Pra-Order
              </div>
              <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                {liveCounts.activeWaPraOrderCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Chat aktif tanya produk, cek stok &amp; data kirim
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Fase 2–3 · Audit, Kirim Invoice &amp; Bayar/COD
              </div>
              <div className="font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                {liveCounts.validationStageCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Audit pra-bayar, kirim invoice ke pembeli, lalu validasi bayar/COD
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Fase 4–5 · PO &amp; Pengiriman
              </div>
              <div className="font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400 mt-1">
                {liveCounts.poAndShippingCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Terbit &amp; konfirmasi PO, kemas QC, input resi, hingga lacak kurir
              </div>
            </Surface>

            <Surface className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Closing Selesai &amp; Settlement
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {liveCounts.closingCount}
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  · {formatCompactIDR(liveCounts.closingValueTotal)}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Dana cair, PO supplier lunas, invoice lunas &amp; laba bersih tercatat
              </div>
            </Surface>
          </div>
          </Accordion>

          {/* Main Flowchart Surface */}
          <Surface className="p-4 space-y-4">
            {/* Toolbar: Segmented Phase Filters + Trace / Scenario Selector */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div
                role="tablist"
                aria-label="Filter fase alur dropshipping"
                className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto max-w-full"
              >
                {FILTER_TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={filterMode === item.id}
                    onClick={() => setFilterMode(item.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      filterMode === item.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="flowchart-trace-select"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
                >
                  Lacak / Simulasi Alur:
                </label>
                <select
                  id="flowchart-trace-select"
                  value={traceSelectValue}
                  onChange={(e) => handleTraceSelectChange(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 max-w-full sm:max-w-[320px] cursor-pointer"
                >
                  <option value="">Tampilkan Semua Jalur (Tanpa Sorotan)</option>
                  <optgroup label="Simulasi Skenario Alur">
                    {(Object.keys(FLOWCHART_SCENARIOS) as FlowchartScenarioKey[]).map((key) => (
                      <option key={key} value={`sim:${key}`}>
                        {FLOWCHART_SCENARIOS[key].label}
                      </option>
                    ))}
                  </optgroup>
                  {waConversations.length > 0 && (
                    <optgroup label="Chat WhatsApp Aktif">
                      {waConversations.slice(0, 12).map((conv) => (
                        <option key={conv.id} value={`conv:${conv.id}`}>
                          WA: {conv.customerName} ({conv.label})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {bizOrders.length > 0 && (
                    <optgroup label="Pesanan Bisnis Aktif">
                      {bizOrders.slice(0, 20).map((ord) => (
                        <option key={ord.id} value={`order:${ord.id}`}>
                          {ord.orderNumber} · {ord.customerName} (
                          {ORDER_STATUS_META[ord.fulfillmentStatus].label})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>

                {trace.kind !== 'NONE' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setTrace({ kind: 'NONE' })}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Sorotan</span>
                  </Button>
                )}
              </div>
            </div>

            {/* Active Trace Breadcrumb Strip */}
            {trace.kind !== 'NONE' && activeTraceInfo.path.length > 0 && (
              <div className="pb-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                      {activeTraceInfo.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {activeTraceInfo.description}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    {activeTraceInfo.path.length} tahap dilewati
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {activeTraceInfo.path.map((nodeId, idx) => {
                    const n = nodeMap.get(nodeId);
                    if (!n) return null;
                    const isSelected = selectedNodeId === nodeId;
                    return (
                      <div key={`${nodeId}-${idx}`} className="inline-flex items-center gap-1.5">
                        {idx > 0 && (
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedNodeId(nodeId)}
                          className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            isSelected
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {n.stepCode}. {n.shortTitle}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Interactive End-to-End Flowchart Canvas */}
            <EndToEndFlowDiagram
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
              nodeCounts={liveCounts.nodeCountMap}
              highlightedPath={activeTraceInfo.path}
              currentTracedNodeId={activeTraceInfo.currentNodeId}
              filterMode={filterMode}
            />
          </Surface>

          {/* Bottom 2-Column Stage Detail & Live Queue Inspector */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            {/* Left: SOP, Input Trigger, Gate & Sequential Controls */}
            <Surface className="xl:col-span-7 p-5 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                        Node {selectedNode.stepCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {selectedNode.workflowStageRef}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedPhase?.title}</span>
                      <span aria-hidden="true">·</span>
                      <span>PIC: {selectedNode.actorRole}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">SLA: {selectedNode.sla}</span>
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      {selectedNode.title}
                    </h2>
                  </div>

                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => setActivePage(selectedNode.targetPage)}
                  >
                    <span>{selectedNode.ctaLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Button>
                </div>

                {/* Input vs Gate Output */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Pemicu Masuk (Input)
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {selectedNode.inputTrigger}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Syarat Lolos &amp; Output Tahap
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {selectedNode.gateOutput}
                    </p>
                  </div>
                </div>

                {/* Numbered SOP Checklist */}
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Prosedur Operasional Standar (SOP)
                  </div>
                  <ol className="space-y-2">
                    {selectedNode.sopSteps.map((stepText, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                      >
                        <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5 shrink-0">
                          0{idx + 1}.
                        </span>
                        <span>{stepText}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              {/* Stepper Footer */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!prevNode}
                  onClick={() => prevNode && setSelectedNodeId(prevNode.id)}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>
                    {prevNode ? `${prevNode.stepCode}. ${prevNode.shortTitle}` : 'Awal Alur'}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!nextNode}
                  onClick={() => nextNode && setSelectedNodeId(nextNode.id)}
                >
                  <span>
                    {nextNode ? `${nextNode.stepCode}. ${nextNode.shortTitle}` : 'Akhir Alur'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </Surface>

            {/* Right: Live Conversations & Orders Sitting at Selected Node */}
            <Surface className="xl:col-span-5 p-5 flex flex-col space-y-4">
              <SectionHeader
                title={`Data Aktif di Tahap ${selectedNode.stepCode}`}
                subtitle={`${selectedConversations.length} chat WA · ${selectedOrders.length} pesanan tercatat saat ini`}
                action={
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const scenarioKey: FlowchartScenarioKey =
                        selectedNode.branch === 'cod'
                          ? 'COD_CLOSING'
                          : selectedNode.id === 'stock_alternative'
                            ? 'STOCK_EMPTY'
                            : selectedNode.id === 'rts_dispute_handling'
                              ? 'RTS_RETUR'
                              : 'PREPAID_CLOSING';
                      setTrace({ kind: 'SCENARIO', scenarioKey });
                    }}
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Simulasikan Jalur</span>
                  </Button>
                }
              />

              <div className="flex-1 space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {selectedConversations.length === 0 && selectedOrders.length === 0 ? (
                  <div className="py-10 text-center space-y-3 border-t border-slate-200 dark:border-slate-800">
                    <CheckCircle2 className="w-6 h-6 text-slate-400 mx-auto" />
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Tidak ada antrean tertahan di tahap ini
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                        Klik tahap lain yang memiliki angka di pojok kanan atas node, atau buka modul terkait untuk melihat seluruh riwayat.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setActivePage(selectedNode.targetPage)}
                    >
                      <span>{selectedNode.ctaLabel}</span>
                    </Button>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                    {selectedConversations.map((conv) => (
                      <div
                        key={conv.id}
                        className="py-3 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {conv.customerName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {conv.channel} · {conv.label} · {formatDateID(conv.lastMessageAt, true)}
                          </div>
                          {conv.messages[conv.messages.length - 1] && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-1 pt-0.5">
                              “{conv.messages[conv.messages.length - 1].text}”
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setTrace({ kind: 'CONVERSATION', conversationId: conv.id })
                            }
                          >
                            <GitBranch className="w-3.5 h-3.5" />
                            <span>Lacak</span>
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setSelectedConversationId(conv.id);
                              setActivePage('inbox');
                            }}
                          >
                            <span>Buka Chat</span>
                          </Button>
                        </div>
                      </div>
                    ))}

                    {selectedOrders.map((ord) => (
                      <div
                        key={ord.id}
                        className="py-3 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                              {ord.orderNumber}
                            </span>
                            <span className="text-xs text-slate-700 dark:text-slate-200 truncate">
                              {ord.customerName}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {formatIDR(ord.totalOrderValue)} ·{' '}
                            {ord.paymentMethod || 'TRANSFER_BANK'} ·{' '}
                            {ORDER_STATUS_META[ord.fulfillmentStatus].label}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setTrace({ kind: 'ORDER', orderId: ord.id })}
                          >
                            <GitBranch className="w-3.5 h-3.5" />
                            <span>Lacak</span>
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setSelectedOrderId(ord.id)}
                          >
                            <span>Detail</span>
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Surface>
          </div>
        </>
      )}
    </div>
  );
}
