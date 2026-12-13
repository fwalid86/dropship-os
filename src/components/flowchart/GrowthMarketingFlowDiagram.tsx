import React from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Calculator,
  Compass,
  Factory,
  Film,
  Flame,
  Megaphone,
  PackageCheck,
  SearchCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  GROWTH_FLOW_EDGES,
  GROWTH_FLOW_NODES,
  GROWTH_FLOW_PHASES,
  GrowthFlowBranch,
  GrowthFlowchartFilterMode,
  GrowthFlowEdgeSpec,
  GrowthFlowNodeId,
  GrowthFlowNodeSpec,
  isGrowthNodeInFilterMode,
} from '../../utils/growthFlowchart';

interface GrowthMarketingFlowDiagramProps {
  selectedNodeId: GrowthFlowNodeId;
  onSelectNode: (nodeId: GrowthFlowNodeId) => void;
  nodeCounts: Record<GrowthFlowNodeId, number>;
  highlightedPath?: GrowthFlowNodeId[];
  currentTracedNodeId?: GrowthFlowNodeId | null;
  filterMode?: GrowthFlowchartFilterMode;
}

const VIEW_W = 1180;
const VIEW_H = 540;
const NODE_W = 158;
const NODE_H = 86;

function getColX(col: number): number {
  return 102 + col * 195;
}

function getRowY(row: number): number {
  return 108 + row * 124;
}

function getNodeCenter(node: GrowthFlowNodeSpec): { x: number; y: number } {
  return {
    x: getColX(node.col),
    y: getRowY(node.row),
  };
}

function buildGrowthEdgePath(
  fromNode: GrowthFlowNodeSpec,
  toNode: GrowthFlowNodeSpec
): {
  d: string;
  labelX: number;
  labelY: number;
} {
  const start = getNodeCenter(fromNode);
  const end = getNodeCenter(toNode);

  // Return optimization loop: ik_cutloss_optimasi (col 4, row 2) -> kt_skrip_ai (col 3, row 0)
  if (fromNode.id === 'ik_cutloss_optimasi' && toNode.id === 'kt_skrip_ai') {
    const sx = start.x - NODE_W / 2;
    const sy = start.y + 18;
    const ex = end.x;
    const ey = end.y - NODE_H / 2;
    return {
      d: `M ${sx} ${sy} C ${sx - 90} ${sy + 95}, ${ex - 75} ${ey - 42}, ${ex} ${ey}`,
      labelX: sx - 32,
      labelY: sy + 52,
    };
  }

  // Same-column vertical edge (top -> bottom)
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

  let syOffset = 0;
  let eyOffset = 0;

  if (fromNode.id === 'kt_publikasi_organik' && toNode.id === 'ik_scaling_traffic') {
    syOffset = -18;
    eyOffset = -20;
  }
  if (fromNode.id === 'kt_publikasi_organik' && toNode.id === 'ik_uji_kampanye') {
    syOffset = 10;
    eyOffset = 10;
  }
  if (fromNode.id === 'ik_uji_kampanye' && toNode.id === 'ik_scaling_traffic') {
    syOffset = 12;
    eyOffset = 12;
  }

  const sx = start.x + NODE_W / 2;
  const sy = start.y + syOffset;
  const ex = end.x - NODE_W / 2;
  const ey = end.y + eyOffset;

  // Special non-overlapping arc for kt_publikasi_organik -> ik_scaling_traffic above col 4
  if (fromNode.id === 'kt_publikasi_organik' && toNode.id === 'ik_scaling_traffic') {
    const midY = getRowY(0) - 24;
    return {
      d: `M ${sx} ${sy} C ${sx + 48} ${midY}, ${ex - 48} ${midY}, ${ex} ${ey}`,
      labelX: (sx + ex) / 2,
      labelY: midY + 4,
    };
  }

  const dx = Math.max(18, (ex - sx) * 0.5);
  return {
    d: `M ${sx} ${sy} C ${sx + dx} ${sy}, ${ex - dx} ${ey}, ${ex} ${ey}`,
    labelX: (sx + ex) / 2,
    labelY: (sy + ey) / 2 - 2,
  };
}

function getEdgeStyle(
  branch: GrowthFlowBranch,
  isHighlighted: boolean,
  isDimmed: boolean
): { stroke: string; opacity: number; width: number; marker: string } {
  const baseOpacity = isHighlighted ? 1 : isDimmed ? 0.16 : 0.62;
  const width = isHighlighted ? 2.4 : 1.5;

  switch (branch) {
    case 'exception':
      return {
        stroke: '#ef4444',
        opacity: baseOpacity,
        width,
        marker: 'url(#growth-arrow-red)',
      };
    case 'marketing':
      return {
        stroke: '#6366f1',
        opacity: baseOpacity,
        width,
        marker: 'url(#growth-arrow-indigo)',
      };
    case 'content':
      return {
        stroke: '#0ea5e9',
        opacity: baseOpacity,
        width,
        marker: 'url(#growth-arrow-sky)',
      };
    case 'ads':
      return {
        stroke: '#10b981',
        opacity: baseOpacity,
        width,
        marker: 'url(#growth-arrow-emerald)',
      };
    case 'research':
    default:
      return {
        stroke: '#2563eb',
        opacity: baseOpacity,
        width,
        marker: 'url(#growth-arrow-blue)',
      };
  }
}

function getNodeIcon(id: GrowthFlowNodeId): React.ReactNode {
  switch (id) {
    case 'rp_radar':
      return <Compass className="w-3.5 h-3.5 shrink-0" />;
    case 'rp_margin_validasi':
      return <Calculator className="w-3.5 h-3.5 shrink-0" />;
    case 'rs_sourcing':
      return <Factory className="w-3.5 h-3.5 shrink-0" />;
    case 'rs_verifikasi_sampel':
      return <SearchCheck className="w-3.5 h-3.5 shrink-0" />;
    case 'pm_katalog_penawaran':
      return <PackageCheck className="w-3.5 h-3.5 shrink-0" />;
    case 'pm_strategi_kanal':
      return <BookOpen className="w-3.5 h-3.5 shrink-0" />;
    case 'kt_skrip_ai':
      return <Sparkles className="w-3.5 h-3.5 shrink-0" />;
    case 'kt_publikasi_organik':
      return <Film className="w-3.5 h-3.5 shrink-0" />;
    case 'ik_uji_kampanye':
      return <Megaphone className="w-3.5 h-3.5 shrink-0" />;
    case 'ik_scaling_traffic':
      return <TrendingUp className="w-3.5 h-3.5 shrink-0" />;
    case 'rp_dropped':
    case 'rs_rejected':
    case 'ik_cutloss_optimasi':
      return <AlertTriangle className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <BarChart3 className="w-3.5 h-3.5 shrink-0" />;
  }
}

function isEdgeInPath(edge: GrowthFlowEdgeSpec, path: GrowthFlowNodeId[]): boolean {
  if (path.length < 2) return false;
  for (let i = 0; i < path.length - 1; i++) {
    if (path[i] === edge.from && path[i + 1] === edge.to) {
      return true;
    }
  }
  return false;
}

export function GrowthMarketingFlowDiagram({
  selectedNodeId,
  onSelectNode,
  nodeCounts,
  highlightedPath = [],
  currentTracedNodeId = null,
  filterMode = 'ALL',
}: GrowthMarketingFlowDiagramProps) {
  const nodeMap = new Map(GROWTH_FLOW_NODES.map((n) => [n.id, n]));
  const pathSet = new Set(highlightedPath);
  const hasTrace = highlightedPath.length > 0;

  return (
    <div className="space-y-3" data-testid="growth-marketing-flowchart">
      {/* Legend Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" aria-hidden="true" />
            <span>Riset Produk &amp; Supplier</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500 inline-block" aria-hidden="true" />
            <span>Strategi Pemasaran</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-sky-500 inline-block" aria-hidden="true" />
            <span>Produksi &amp; Jadwal Konten</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" aria-hidden="true" />
            <span>Promosi, Iklan &amp; Scale Traffic</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-500 inline-block" aria-hidden="true" />
            <span>Saring Gugur / Tolak / Cut-Loss ROAS</span>
          </span>
        </div>
        <span className="text-[11px] text-slate-400">
          Klik tahap mana saja untuk membaca SOP, syarat lolos, dan daftar item aktif di database Anda.
        </span>
      </div>

      {/* Scrollable SVG + Node Canvas */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1220] p-3">
        <div
          className="relative mx-auto w-full min-w-[1040px] max-w-[1180px]"
          style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}
        >
          {/* Phase Column Headers */}
          {GROWTH_FLOW_PHASES.map((phase) => {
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
                  height: `${(44 / VIEW_H) * 100}%`,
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
                ['growth-arrow-blue', '#2563eb'],
                ['growth-arrow-indigo', '#6366f1'],
                ['growth-arrow-sky', '#0ea5e9'],
                ['growth-arrow-emerald', '#10b981'],
                ['growth-arrow-red', '#ef4444'],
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

            {GROWTH_FLOW_EDGES.map((edge) => {
              const fromNode = nodeMap.get(edge.from);
              const toNode = nodeMap.get(edge.to);
              if (!fromNode || !toNode) return null;

              const inFilter =
                isGrowthNodeInFilterMode(fromNode, filterMode) &&
                isGrowthNodeInFilterMode(toNode, filterMode);
              const inTrace = hasTrace && isEdgeInPath(edge, highlightedPath);
              const isDimmed = (hasTrace && !inTrace) || (!hasTrace && !inFilter);

              const { d, labelX, labelY } = buildGrowthEdgePath(fromNode, toNode);
              const style = getEdgeStyle(edge.branch, inTrace, isDimmed);
              const boxW = Math.max(40, edge.label.length * 5.2 + 12);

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
          {GROWTH_FLOW_NODES.map((node) => {
            const center = getNodeCenter(node);
            const isSelected = selectedNodeId === node.id;
            const isCurrentTraced = currentTracedNodeId === node.id;
            const isInTracedPath = pathSet.has(node.id);
            const inFilter = isGrowthNodeInFilterMode(node, filterMode);
            const count = nodeCounts[node.id] || 0;

            const isDimmed =
              (hasTrace && !isInTracedPath && !isSelected) ||
              (!hasTrace && !inFilter && !isSelected);

            const branchBorder =
              node.branch === 'exception'
                ? 'border-red-500/35'
                : node.branch === 'marketing'
                  ? 'border-indigo-500/40'
                  : node.branch === 'content'
                    ? 'border-sky-500/40'
                    : node.branch === 'ads'
                      ? 'border-emerald-500/40'
                      : 'border-blue-500/35';

            const codeColor =
              node.branch === 'exception'
                ? 'text-red-600 dark:text-red-400'
                : node.branch === 'marketing'
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : node.branch === 'content'
                    ? 'text-sky-600 dark:text-sky-400'
                    : node.branch === 'ads'
                      ? 'text-emerald-600 dark:text-emerald-400'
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

          {/* Hand-off indicator note from Growth into Order Operations */}
          <div
            style={{
              left: `${((getColX(5) - NODE_W / 2) / VIEW_W) * 100}%`,
              top: `${((getRowY(2) - 18) / VIEW_H) * 100}%`,
              width: `${(NODE_W / VIEW_W) * 100}%`,
            }}
            className="absolute px-2.5 py-2 rounded-lg border border-dashed border-emerald-500/45 bg-emerald-500/5 text-[10px] text-slate-600 dark:text-slate-300 leading-snug"
          >
            <div className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
              <Flame className="w-3 h-3 shrink-0" />
              <span>Handoff Operasional</span>
            </div>
            <div className="mt-0.5">
              Klik tab Operasional Order di atas untuk lacak Chat WA → Closing.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
