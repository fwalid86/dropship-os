import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  MessageSquare,
  Package,
  Play,
  RotateCcw,
} from 'lucide-react';
import { EndToEndFlowDiagram } from '../components/flowchart/EndToEndFlowDiagram';
import { Button, SectionHeader, Surface } from '../components/ui/Primitives';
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
import { formatCompactIDR, formatDateID, formatIDR, ORDER_STATUS_META } from '../utils/formatters';

type TraceSelection =
  | { kind: 'NONE' }
  | { kind: 'ORDER'; orderId: string }
  | { kind: 'CONVERSATION'; conversationId: string }
  | { kind: 'SCENARIO'; scenarioKey: FlowchartScenarioKey };

const FILTER_TABS: Array<{ id: FlowchartFilterMode; label: string }> = [
  { id: 'ALL', label: 'Semua Alur' },
  { id: 'WA_PRA_ORDER', label: 'Chat WA & Stok' },
  { id: 'PAYMENT_COD', label: 'Audit, Invoice & Bayar' },
  { id: 'PO_SHIPPING', label: 'PO & Kirim' },
  { id: 'EXCEPTIONS', label: 'Kendala & Retur' },
];

export function ProcessFlowchartPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const orders = useAppStore((s) => s.orders);
  const conversations = useAppStore((s) => s.conversations);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const shipments = useAppStore((s) => s.shipments);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setSelectedConversationId = useAppStore((s) => s.setSelectedConversationId);
  const setQuickCreateOrderOpen = useAppStore((s) => s.setQuickCreateOrderOpen);

  const [selectedNodeId, setSelectedNodeId] = useState<DropshipFlowNodeId>('wa_inbound');
  const [filterMode, setFilterMode] = useState<FlowchartFilterMode>('ALL');
  const [trace, setTrace] = useState<TraceSelection>({ kind: 'NONE' });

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

  const nodeMap = useMemo(
    () => new Map(DROPSHIP_FLOW_NODES.map((n) => [n.id, n])),
    []
  );
  const phaseMap = useMemo(
    () => new Map(DROPSHIP_FLOW_PHASES.map((p) => [p.id, p])),
    []
  );

  const waConversations = useMemo(
    () =>
      bizConversations.filter(
        (c) => c.channel === 'WhatsApp' || c.followUpStatus !== 'RESOLVED'
      ),
    [bizConversations]
  );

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

  const traceSelectValue =
    trace.kind === 'ORDER'
      ? `order:${trace.orderId}`
      : trace.kind === 'CONVERSATION'
        ? `conv:${trace.conversationId}`
        : trace.kind === 'SCENARIO'
          ? `sim:${trace.scenarioKey}`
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

  return (
    <div className="space-y-6" data-testid="process-flowchart-page">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Diagram Alir Proses Dropshipping (Chat WA → Closing)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Peta alur operasional lengkap mulai dari pesan WhatsApp pembeli masuk, cek stok supplier, validasi bayar/COD, PO supplier, pelacakan resi, hingga pencatatan laba bersih.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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
        </div>
      </div>

      {/* 4-Column Live Pipeline Summary Strip */}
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
                      {ord.orderNumber} · {ord.customerName} ({ORDER_STATUS_META[ord.fulfillmentStatus].label})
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
              <span>{prevNode ? `${prevNode.stepCode}. ${prevNode.shortTitle}` : 'Awal Alur'}</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!nextNode}
              onClick={() => nextNode && setSelectedNodeId(nextNode.id)}
            >
              <span>{nextNode ? `${nextNode.stepCode}. ${nextNode.shortTitle}` : 'Akhir Alur'}</span>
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
                        onClick={() => setTrace({ kind: 'CONVERSATION', conversationId: conv.id })}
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
                        {formatIDR(ord.totalOrderValue)} · {ord.paymentMethod || 'TRANSFER_BANK'} ·{' '}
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
    </div>
  );
}
