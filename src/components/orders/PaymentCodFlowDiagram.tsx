import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  FLOW_EDGES,
  FLOW_NODES,
  FlowEdgeSpec,
  FlowNodeId,
  FlowNodeSpec,
} from '../../utils/paymentCodRisk';

interface PaymentCodFlowDiagramProps {
  selectedNodeId: FlowNodeId;
  onSelectNode: (nodeId: FlowNodeId) => void;
  highlightedNodes?: FlowNodeId[];
  currentTracedNodeId?: FlowNodeId | null;
  nodeOrderCounts: Record<FlowNodeId, number>;
}

const VIEW_W = 1040;
const VIEW_H = 472;
const NODE_W = 136;
const NODE_H = 82;

function getNodeCenter(node: FlowNodeSpec): { x: number; y: number } {
  return {
    x: 74 + node.col * 178,
    y: 58 + node.row * 118,
  };
}

const SHORT_EDGE_LABELS: Record<string, string> = {
  'Escrow/VA/QRIS': 'Otomatis',
  'Transfer Manual': 'Transfer',
  'Mutasi Cocok': 'Cocok',
  'Belum Masuk': 'Pending',
  'Auto-Lolos': 'Lolos',
  'No Respon': 'Gagal',
  'DP / Lunas': 'DP / Paid',
  'Kirim Resi': 'Resi',
};

function buildEdgePath(fromNode: FlowNodeSpec, toNode: FlowNodeSpec): {
  d: string;
  labelX: number;
  labelY: number;
} {
  const start = getNodeCenter(fromNode);
  const end = getNodeCenter(toNode);
  const sx = start.x + NODE_W / 2;
  const sy = start.y;
  const ex = end.x - NODE_W / 2;
  const ey = end.y;

  // Curved bypass: auto_gateway (col 2, row 0) -> release_po (col 4, row 1)
  if (fromNode.id === 'auto_gateway' && toNode.id === 'release_po') {
    const c1x = sx + 95;
    const c1y = sy + 6;
    const c2x = ex - 55;
    const c2y = ey - 48;
    return {
      d: `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${ex} ${ey}`,
      labelX: (sx + ex) / 2 - 8,
      labelY: (sy + ey) / 2 - 14,
    };
  }

  // Vertical curve: payment_hold (col 4, row 0) -> cancel_safe (col 5, row 3)
  if (fromNode.id === 'payment_hold' && toNode.id === 'cancel_safe') {
    const bx = start.x + NODE_W / 2;
    const by = start.y + 12;
    const tx = end.x;
    const ty = end.y - NODE_H / 2;
    return {
      d: `M ${bx} ${by} C ${bx + 65} ${by + 35}, ${tx + 10} ${ty - 130}, ${tx} ${ty}`,
      labelX: tx - 6,
      labelY: start.y + 135,
    };
  }

  // Lower bypass: cod_medium (col 3, row 2) -> cancel_safe (col 5, row 3)
  if (fromNode.id === 'cod_medium' && toNode.id === 'cancel_safe') {
    const bx = start.x + NODE_W / 2;
    const by = start.y + 18;
    const tx = end.x - NODE_W / 2;
    const ty = end.y - 16;
    return {
      d: `M ${bx} ${by} C ${bx + 90} ${by + 45}, ${tx - 90} ${ty - 20}, ${tx} ${ty}`,
      labelX: (bx + tx) / 2 + 12,
      labelY: (by + ty) / 2 + 14,
    };
  }

  // Vertical upward link: require_dp (col 4, row 3) -> release_po (col 4, row 1)
  if (fromNode.id === 'require_dp' && toNode.id === 'release_po') {
    const sxTop = start.x;
    const syTop = start.y - NODE_H / 2;
    const exBot = end.x;
    const eyBot = end.y + NODE_H / 2;
    return {
      d: `M ${sxTop} ${syTop} C ${sxTop - 36} ${syTop - 50}, ${exBot - 36} ${eyBot + 50}, ${exBot} ${eyBot}`,
      labelX: sxTop - 28,
      labelY: (syTop + eyBot) / 2,
    };
  }

  const dx = Math.max(24, (ex - sx) * 0.5);
  return {
    d: `M ${sx} ${sy} C ${sx + dx} ${sy}, ${ex - dx} ${ey}, ${ex} ${ey}`,
    labelX: (sx + ex) / 2,
    labelY: (sy + ey) / 2 - 9,
  };
}

function getEdgeStroke(
  edge: FlowEdgeSpec,
  isHighlighted: boolean
): { stroke: string; opacity: number; width: number } {
  if (isHighlighted) {
    if (edge.branch === 'danger') {
      return { stroke: '#ef4444', opacity: 1, width: 2.5 };
    }
    if (edge.branch === 'cod') {
      return { stroke: '#f59e0b', opacity: 1, width: 2.5 };
    }
    return { stroke: '#2563eb', opacity: 1, width: 2.5 };
  }
  if (edge.branch === 'danger') {
    return { stroke: '#dc2626', opacity: 0.4, width: 1.5 };
  }
  if (edge.branch === 'cod') {
    return { stroke: '#d97706', opacity: 0.45, width: 1.5 };
  }
  if (edge.branch === 'non_cod') {
    return { stroke: '#2563eb', opacity: 0.45, width: 1.5 };
  }
  return { stroke: '#64748b', opacity: 0.5, width: 1.5 };
}

function getNodeIcon(node: FlowNodeSpec): React.ReactNode {
  switch (node.id) {
    case 'cod_scoring':
    case 'cod_medium':
      return <ShieldAlert className="w-3.5 h-3.5 shrink-0" />;
    case 'cod_high':
    case 'require_dp':
    case 'payment_hold':
    case 'cancel_safe':
      return <AlertTriangle className="w-3.5 h-3.5 shrink-0" />;
    case 'auto_gateway':
    case 'release_po':
    case 'cod_low':
      return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
    case 'manual_mutation':
    case 'classify_payment':
      return <Wallet className="w-3.5 h-3.5 shrink-0" />;
    case 'cod_monitoring':
      return <ShieldCheck className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <Clock className="w-3.5 h-3.5 shrink-0" />;
  }
}

export function PaymentCodFlowDiagram({
  selectedNodeId,
  onSelectNode,
  highlightedNodes = [],
  currentTracedNodeId = null,
  nodeOrderCounts,
}: PaymentCodFlowDiagramProps) {
  const nodeMap = new Map(FLOW_NODES.map((n) => [n.id, n]));
  const highlightedSet = new Set(highlightedNodes);

  return (
    <div className="space-y-3" data-testid="payment-cod-flowchart">
      {/* Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" aria-hidden="true" />
            <span>Jalur Non-COD (Prepaid / Mutasi)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" aria-hidden="true" />
            <span>Jalur COD (Skoring & Konfirmasi)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-500 inline-block" aria-hidden="true" />
            <span>Tahan / Wajib DP / Batal Aman</span>
          </span>
        </div>
        <span className="text-[11px] text-slate-400">
          Klik tahap mana saja untuk melihat aturan SOP dan daftar pesanan di tahap tersebut.
        </span>
      </div>

      {/* Responsive Diagram Canvas — fits 1040px container cleanly on 1440px desktop */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1220] p-2.5">
        <div
          className="relative mx-auto w-full min-w-[920px] max-w-[1040px]"
          style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}
        >
          {/* Connector SVG */}
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            <defs>
              <marker
                id="arrow-neutral"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
              </marker>
              <marker
                id="arrow-blue"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb" />
              </marker>
              <marker
                id="arrow-amber"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
              </marker>
              <marker
                id="arrow-red"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#ef4444" />
              </marker>
            </defs>

            {FLOW_EDGES.map((edge) => {
              const fromNode = nodeMap.get(edge.from);
              const toNode = nodeMap.get(edge.to);
              if (!fromNode || !toNode) return null;

              const isHighlighted =
                highlightedSet.size > 0 &&
                highlightedSet.has(edge.from) &&
                highlightedSet.has(edge.to);
              const { d, labelX, labelY } = buildEdgePath(fromNode, toNode);
              const style = getEdgeStroke(edge, isHighlighted);
              const markerId =
                edge.branch === 'danger'
                  ? 'url(#arrow-red)'
                  : edge.branch === 'cod'
                    ? 'url(#arrow-amber)'
                    : edge.branch === 'non_cod'
                      ? 'url(#arrow-blue)'
                      : 'url(#arrow-neutral)';

              const shortText = edge.label ? SHORT_EDGE_LABELS[edge.label] || edge.label : '';
              const boxW = Math.max(34, shortText.length * 5.6 + 10);

              return (
                <g key={`${edge.from}->${edge.to}`}>
                  <path
                    d={d}
                    fill="none"
                    stroke={style.stroke}
                    strokeOpacity={style.opacity}
                    strokeWidth={style.width}
                    strokeDasharray={edge.branch === 'danger' ? '4 3' : undefined}
                    markerEnd={markerId}
                  />
                  {shortText && (
                    <g transform={`translate(${labelX}, ${labelY})`}>
                      <rect
                        x={-boxW / 2}
                        y={-8}
                        width={boxW}
                        height={15}
                        rx={3}
                        className="fill-white dark:fill-[#0B1220] stroke-slate-200 dark:stroke-slate-700"
                        strokeWidth={0.75}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="fill-slate-600 dark:fill-slate-300 text-[9px] font-medium"
                      >
                        {shortText}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Interactive Flow Nodes */}
          {FLOW_NODES.map((node) => {
            const center = getNodeCenter(node);
            const isSelected = selectedNodeId === node.id;
            const isInTracedPath = highlightedSet.has(node.id);
            const isCurrentTraced = currentTracedNodeId === node.id;
            const count = nodeOrderCounts[node.id] || 0;

            let accentClasses =
              'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100';
            if (node.branch === 'non_cod') {
              accentClasses =
                'border-blue-500/35 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100';
            } else if (node.branch === 'cod') {
              accentClasses =
                'border-amber-500/35 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100';
            }
            if (
              node.id === 'cod_high' ||
              node.id === 'require_dp' ||
              node.id === 'payment_hold' ||
              node.id === 'cancel_safe'
            ) {
              accentClasses =
                'border-red-500/35 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100';
            }

            const selectedRing = isSelected
              ? 'ring-2 ring-blue-500 border-blue-600 dark:border-blue-400 shadow-md'
              : isCurrentTraced
                ? 'ring-2 ring-amber-500 border-amber-500 shadow-md'
                : isInTracedPath
                  ? 'border-blue-500 dark:border-blue-400 bg-blue-50/40 dark:bg-blue-950/20'
                  : 'hover:border-slate-400 dark:hover:border-slate-500';

            const dimmed =
              highlightedSet.size > 0 && !isInTracedPath && !isSelected
                ? 'opacity-45'
                : 'opacity-100';

            const codeColor =
              node.id === 'cod_high' ||
              node.id === 'require_dp' ||
              node.id === 'payment_hold' ||
              node.id === 'cancel_safe'
                ? 'text-red-600 dark:text-red-400'
                : node.branch === 'cod'
                  ? 'text-amber-600 dark:text-amber-400'
                  : node.branch === 'non_cod'
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-emerald-600 dark:text-emerald-400';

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
                className={`absolute z-10 p-2 rounded-lg border text-left transition-all duration-150 flex flex-col justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${accentClasses} ${selectedRing} ${dimmed}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className={`inline-flex items-center gap-1 font-mono text-[10px] font-bold ${codeColor}`}>
                    {getNodeIcon(node)}
                    <span>{node.stepCode}</span>
                  </span>
                  {count > 0 && (
                    <span className="font-mono text-[10px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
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
