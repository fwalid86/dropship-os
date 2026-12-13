import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  FileText,
  Flag,
  MessageSquare,
  Package,
  RefreshCw,
  SearchCheck,
  ShieldAlert,
  Truck,
  Wallet,
} from 'lucide-react';
import {
  DROPSHIP_FLOW_EDGES,
  DROPSHIP_FLOW_NODES,
  DROPSHIP_FLOW_PHASES,
  DropshipFlowBranch,
  DropshipFlowEdgeSpec,
  DropshipFlowNodeId,
  DropshipFlowNodeSpec,
  FlowchartFilterMode,
  isNodeInFilterMode,
} from '../../utils/dropshipFlowchart';

interface EndToEndFlowDiagramProps {
  selectedNodeId: DropshipFlowNodeId;
  onSelectNode: (nodeId: DropshipFlowNodeId) => void;
  nodeCounts: Record<DropshipFlowNodeId, number>;
  highlightedPath?: DropshipFlowNodeId[];
  currentTracedNodeId?: DropshipFlowNodeId | null;
  filterMode?: FlowchartFilterMode;
}

const VIEW_W = 1180;
const VIEW_H = 540;
const NODE_W = 158;
const NODE_H = 86;

function getColX(col: number): number {
  return 102 + col * 195;
}

function getRowY(row: number): number {
  return 104 + row * 118;
}

function getNodeCenter(node: DropshipFlowNodeSpec): { x: number; y: number } {
  return {
    x: getColX(node.col),
    y: getRowY(node.row),
  };
}

function buildEdgePath(
  fromNode: DropshipFlowNodeSpec,
  toNode: DropshipFlowNodeSpec
): {
  d: string;
  labelX: number;
  labelY: number;
} {
  const start = getNodeCenter(fromNode);
  const end = getNodeCenter(toNode);

  // Special non-overlapping curve: pay_manual_transfer (col 2, row 1) -> hold_or_cancel (col 2, row 3)
  if (fromNode.id === 'pay_manual_transfer' && toNode.id === 'hold_or_cancel') {
    const sx = start.x + NODE_W / 2;
    const sy = start.y + 22;
    const ex = end.x + NODE_W / 2;
    const ey = end.y - 6;
    return {
      d: `M ${sx} ${sy} C ${sx + 34} ${sy + 42}, ${ex + 34} ${ey - 42}, ${ex} ${ey}`,
      labelX: sx + 18,
      labelY: (sy + ey) / 2 + 12,
    };
  }

  // Same column vertical flow (top-to-bottom)
  if (fromNode.col === toNode.col && toNode.row > fromNode.row) {
    const sx = start.x;
    const sy = start.y + NODE_H / 2;
    const ex = end.x;
    const ey = end.y - NODE_H / 2;
    return {
      d: `M ${sx} ${sy} L ${ex} ${ey}`,
      labelX: sx,
      labelY: (sy + ey) / 2,
    };
  }

  // Cross-column left-to-right flow
  let syOffset = 0;
  let eyOffset = 0;

  if (fromNode.id === 'send_invoice') {
    if (toNode.id === 'pay_prepaid_auto') syOffset = -20;
    if (toNode.id === 'pay_cod_scoring') syOffset = 18;
  }
  if (toNode.id === 'issue_po_supplier') {
    if (fromNode.id === 'pay_prepaid_auto') eyOffset = -18;
    if (fromNode.id === 'pay_cod_scoring') eyOffset = 18;
  }
  if (fromNode.id === 'stock_alternative' && toNode.id === 'collect_order_data') {
    eyOffset = 20;
  }

  const sx = start.x + NODE_W / 2;
  const sy = start.y + syOffset;
  const ex = end.x - NODE_W / 2;
  const ey = end.y + eyOffset;
  const dx = Math.max(18, (ex - sx) * 0.52);

  return {
    d: `M ${sx} ${sy} C ${sx + dx} ${sy}, ${ex - dx} ${ey}, ${ex} ${ey}`,
    labelX: (sx + ex) / 2,
    labelY: (sy + ey) / 2 - 2,
  };
}

function getEdgeStyle(
  branch: DropshipFlowBranch,
  isHighlighted: boolean,
  isDimmed: boolean
): { stroke: string; opacity: number; width: number; marker: string } {
  const baseOpacity = isHighlighted ? 1 : isDimmed ? 0.16 : 0.58;
  const width = isHighlighted ? 2.4 : 1.5;

  switch (branch) {
    case 'exception':
      return {
        stroke: '#ef4444',
        opacity: baseOpacity,
        width,
        marker: 'url(#flow-arrow-red)',
      };
    case 'cod':
      return {
        stroke: '#f59e0b',
        opacity: baseOpacity,
        width,
        marker: 'url(#flow-arrow-amber)',
      };
    case 'closing':
      return {
        stroke: '#10b981',
        opacity: baseOpacity,
        width,
        marker: 'url(#flow-arrow-emerald)',
      };
    case 'prepaid':
      return {
        stroke: '#0ea5e9',
        opacity: baseOpacity,
        width,
        marker: 'url(#flow-arrow-sky)',
      };
    case 'main':
    default:
      return {
        stroke: '#2563eb',
        opacity: baseOpacity,
        width,
        marker: 'url(#flow-arrow-blue)',
      };
  }
}

function getNodeIcon(id: DropshipFlowNodeId): React.ReactNode {
  switch (id) {
    case 'wa_inbound':
      return <MessageSquare className="w-3.5 h-3.5 shrink-0" />;
    case 'supplier_stock_check':
      return <SearchCheck className="w-3.5 h-3.5 shrink-0" />;
    case 'stock_alternative':
      return <RefreshCw className="w-3.5 h-3.5 shrink-0" />;
    case 'collect_order_data':
      return <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />;
    case 'order_audit_5pt':
      return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
    case 'send_invoice':
      return <FileText className="w-3.5 h-3.5 shrink-0" />;
    case 'pay_prepaid_auto':
      return <CreditCard className="w-3.5 h-3.5 shrink-0" />;
    case 'pay_manual_transfer':
      return <Wallet className="w-3.5 h-3.5 shrink-0" />;
    case 'pay_cod_scoring':
      return <ShieldAlert className="w-3.5 h-3.5 shrink-0" />;
    case 'hold_or_cancel':
    case 'rts_dispute_handling':
      return <AlertTriangle className="w-3.5 h-3.5 shrink-0" />;
    case 'issue_po_supplier':
    case 'supplier_packing':
      return <Package className="w-3.5 h-3.5 shrink-0" />;
    case 'tracking_and_ship':
    case 'in_transit_tracking':
      return <Truck className="w-3.5 h-3.5 shrink-0" />;
    case 'delivered_settlement':
      return <Wallet className="w-3.5 h-3.5 shrink-0" />;
    case 'closing_completed':
    default:
      return <Flag className="w-3.5 h-3.5 shrink-0" />;
  }
}

function isEdgeInPath(edge: DropshipFlowEdgeSpec, path: DropshipFlowNodeId[]): boolean {
  if (path.length < 2) return false;
  for (let i = 0; i < path.length - 1; i++) {
    if (path[i] === edge.from && path[i + 1] === edge.to) {
      return true;
    }
  }
  return false;
}

export function EndToEndFlowDiagram({
  selectedNodeId,
  onSelectNode,
  nodeCounts,
  highlightedPath = [],
  currentTracedNodeId = null,
  filterMode = 'ALL',
}: EndToEndFlowDiagramProps) {
  const nodeMap = new Map(DROPSHIP_FLOW_NODES.map((n) => [n.id, n]));
  const pathSet = new Set(highlightedPath);
  const hasTrace = highlightedPath.length > 0;

  return (
    <div className="space-y-3" data-testid="end-to-end-flowchart">
      {/* Legend Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" aria-hidden="true" />
            <span>Alur Utama (WA → PO → Kirim)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" aria-hidden="true" />
            <span>Prepaid &amp; Transfer Bank</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" aria-hidden="true" />
            <span>Jalur COD</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" aria-hidden="true" />
            <span>Diterima &amp; Closing</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-500 inline-block" aria-hidden="true" />
            <span>Stok Kosong / Tahan / RTS</span>
          </span>
        </div>
        <span className="text-[11px] text-slate-400">
          Klik kotak tahap mana saja untuk melihat SOP, syarat lolos, dan daftar transaksi aktif.
        </span>
      </div>

      {/* Scrollable SVG + Node Canvas */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1220] p-3">
        <div
          className="relative mx-auto w-full min-w-[1040px] max-w-[1180px]"
          style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}
        >
          {/* Phase Column Headers */}
          {DROPSHIP_FLOW_PHASES.map((phase) => {
            const leftPx = getColX(phase.colStart) - NODE_W / 2;
            const widthPx =
              phase.colSpan === 1
                ? NODE_W
                : getColX(phase.colStart + phase.colSpan - 1) -
                  getColX(phase.colStart) +
                  NODE_W;
            return (
              <div
                key={phase.id}
                style={{
                  left: `${(leftPx / VIEW_W) * 100}%`,
                  top: `${(6 / VIEW_H) * 100}%`,
                  width: `${(widthPx / VIEW_W) * 100}%`,
                  height: `${(42 / VIEW_H) * 100}%`,
                }}
                className="absolute px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#111827]/90 flex flex-col justify-center"
              >
                <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {phase.title}
                </div>
                <div className="text-[9.5px] text-slate-500 dark:text-slate-400 truncate">
                  {phase.subtitle}
                </div>
              </div>
            );
          })}

          {/* Connector Arrows SVG */}
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            <defs>
              {[
                ['flow-arrow-blue', '#2563eb'],
                ['flow-arrow-sky', '#0ea5e9'],
                ['flow-arrow-amber', '#f59e0b'],
                ['flow-arrow-emerald', '#10b981'],
                ['flow-arrow-red', '#ef4444'],
              ].map(([id, color]) => (
                <marker
                  key={id}
                  id={id}
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill={color} />
                </marker>
              ))}
            </defs>

            {DROPSHIP_FLOW_EDGES.map((edge) => {
              const fromNode = nodeMap.get(edge.from);
              const toNode = nodeMap.get(edge.to);
              if (!fromNode || !toNode) return null;

              const inFilter =
                isNodeInFilterMode(fromNode, filterMode) &&
                isNodeInFilterMode(toNode, filterMode);
              const inTrace = hasTrace && isEdgeInPath(edge, highlightedPath);
              const isDimmed = (hasTrace && !inTrace) || (!hasTrace && !inFilter);

              const { d, labelX, labelY } = buildEdgePath(fromNode, toNode);
              const style = getEdgeStyle(edge.branch, inTrace, isDimmed);
              const boxW = Math.max(36, edge.label.length * 5.2 + 10);

              return (
                <g key={`${edge.from}->${edge.to}`}>
                  <path
                    d={d}
                    fill="none"
                    stroke={style.stroke}
                    strokeOpacity={style.opacity}
                    strokeWidth={style.width}
                    strokeDasharray={edge.branch === 'exception' ? '4 3' : undefined}
                    markerEnd={style.marker}
                  />
                  {edge.label && (
                    <g transform={`translate(${labelX}, ${labelY})`} opacity={isDimmed ? 0.25 : 1}>
                      <rect
                        x={-boxW / 2}
                        y={-7.5}
                        width={boxW}
                        height={14}
                        rx={3}
                        className="fill-white dark:fill-[#0B1220] stroke-slate-200 dark:stroke-slate-700"
                        strokeWidth={0.75}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="fill-slate-600 dark:fill-slate-300 text-[8.5px] font-medium"
                      >
                        {edge.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Interactive Flow Nodes */}
          {DROPSHIP_FLOW_NODES.map((node) => {
            const center = getNodeCenter(node);
            const isSelected = selectedNodeId === node.id;
            const isCurrentTraced = currentTracedNodeId === node.id;
            const isInTracedPath = pathSet.has(node.id);
            const inFilter = isNodeInFilterMode(node, filterMode);
            const count = nodeCounts[node.id] || 0;

            const isDimmed =
              (hasTrace && !isInTracedPath && !isSelected) ||
              (!hasTrace && !inFilter && !isSelected);

            const branchBorder =
              node.branch === 'exception'
                ? 'border-red-500/35'
                : node.branch === 'cod'
                  ? 'border-amber-500/40'
                  : node.branch === 'closing'
                    ? 'border-emerald-500/40'
                    : node.branch === 'prepaid'
                      ? 'border-sky-500/35'
                      : 'border-blue-500/35';

            const codeColor =
              node.branch === 'exception'
                ? 'text-red-600 dark:text-red-400'
                : node.branch === 'cod'
                  ? 'text-amber-600 dark:text-amber-400'
                  : node.branch === 'closing'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : node.branch === 'prepaid'
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-blue-600 dark:text-blue-400';

            const stateRing = isSelected
              ? 'ring-2 ring-blue-500 border-blue-600 dark:border-blue-400 shadow-md'
              : isCurrentTraced
                ? 'ring-2 ring-amber-500 border-amber-500 shadow-md'
                : isInTracedPath
                  ? 'border-blue-500 dark:border-blue-400 bg-blue-50/40 dark:bg-blue-950/25'
                  : 'hover:border-slate-400 dark:hover:border-slate-500';

            const leftPct = ((center.x - NODE_W / 2) / VIEW_W) * 100;
            const topPct = ((center.y - NODE_H / 2) / VIEW_H) * 100;
            const widthPct = (NODE_W / VIEW_W) * 100;
            const heightPct = (NODE_H / VIEW_H) * 100;

            return (
              <button
                key={node.id}
                type="button"
                onClick={() => onSelectNode(node.id)}
                aria-pressed={isSelected}
                aria-label={`${node.stepCode}. ${node.title}`}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  width: `${widthPct}%`,
                  height: `${heightPct}%`,
                }}
                className={`absolute z-10 p-2 rounded-lg border text-left transition-all duration-150 flex flex-col justify-between bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${branchBorder} ${stateRing} ${
                  isDimmed ? 'opacity-35' : 'opacity-100'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className={`inline-flex items-center gap-1 font-mono text-[10px] font-bold ${codeColor}`}>
                    {getNodeIcon(node.id)}
                    <span>{node.stepCode}</span>
                  </span>
                  {count > 0 && (
                    <span className="font-mono text-[10px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                      {count}
                    </span>
                  )}
                </div>

                <div className="text-[11px] font-semibold leading-tight line-clamp-2">
                  {node.shortTitle}
                </div>

                <div className="text-[9.5px] text-slate-500 dark:text-slate-400 truncate">
                  {node.sla}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
