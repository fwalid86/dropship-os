import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  ClipboardList,
  ExternalLink,
  MapPin,
  RotateCcw,
  Truck,
} from 'lucide-react';
import { Customer, Order, OrderStatus, PurchaseOrder, Supplier } from '../../types/domain';
import {
  buildLogisticsCorridors,
  CorridorCategory,
  DestinationCityNode,
  INDONESIA_ISLAND_POLYGONS,
  LogisticsCorridor,
  MAP_VIEWBOX,
  ProjectedPoint,
  projectIndonesiaCoord,
  resolveOrderDestination,
  SupplierHubNode,
} from '../../utils/logisticsMap';
import {
  ALL_HUBS_VALUE,
  isAllHubsFilter,
  orderBelongsToHub,
} from '../../utils/hubFilter';
import { calculateOrderProgressSummary, getNextAllowedStatuses } from '../../utils/businessLogic';
import { formatCompactIDR, formatIDR, ORDER_STATUS_META } from '../../utils/formatters';
import { requestConfirm } from '../../stores/useConfirmStore';
import { Button, OrderStatusText, Surface } from '../ui/Primitives';

interface IndonesiaLogisticsMapProps {
  orders: Order[];
  suppliers: Supplier[];
  customers: Customer[];
  purchaseOrders: PurchaseOrder[];
  selectedHubSupplierId?: string;
  onSelectHubSupplier?: (supplierId: string) => void;
  onAdvanceStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    note?: string,
    trackingNumber?: string
  ) => boolean;
  onGeneratePo: (supplierId: string, orderIds: string[]) => void;
  onOpenOrderDetail: (orderId: string) => void;
}

type SelectionState =
  | { type: 'corridor'; id: string }
  | { type: 'city'; cityKey: string }
  | { type: 'hub'; supplierId: string }
  | null;

type MapZoomRegion = 'NUSANTARA' | 'JAWA_BALI';

const CATEGORY_COLORS: Record<CorridorCategory, { stroke: string; fill: string; label: string }> = {
  SHIPPED: { stroke: '#2563EB', fill: '#3B82F6', label: 'Dalam Pengiriman' },
  QUEUE: { stroke: '#D97706', fill: '#F59E0B', label: 'Perlu Diproses' },
  ISSUE: { stroke: '#DC2626', fill: '#EF4444', label: 'Kendala / Retur' },
  COMPLETED: { stroke: '#16A34A', fill: '#22C55E', label: 'Selesai' },
};

const FILTER_BUTTONS: Array<{ id: 'ALL' | CorridorCategory; label: string }> = [
  { id: 'ALL', label: 'Semua Rute' },
  { id: 'SHIPPED', label: 'Dalam Pengiriman' },
  { id: 'QUEUE', label: 'Perlu Diproses' },
  { id: 'ISSUE', label: 'Kendala / Retur' },
  { id: 'COMPLETED', label: 'Selesai' },
];

function buildCurvedPath(from: ProjectedPoint, to: ProjectedPoint): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) {
    return `M ${from.x} ${from.y} L ${to.x + 2} ${to.y - 2}`;
  }
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  const arcLift = Math.min(72, Math.max(14, dist * 0.24));
  // Offset control point slightly perpendicular/upward for crisp route separation
  const cx = midX - (dy / dist) * (arcLift * 0.22);
  const cy = midY - arcLift;
  return `M ${from.x} ${from.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x} ${to.y}`;
}

export function IndonesiaLogisticsMap({
  orders,
  suppliers,
  customers,
  purchaseOrders,
  selectedHubSupplierId = ALL_HUBS_VALUE,
  onSelectHubSupplier,
  onAdvanceStatus,
  onGeneratePo,
  onOpenOrderDetail,
}: IndonesiaLogisticsMapProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | CorridorCategory>('ALL');
  const [zoomRegion, setZoomRegion] = useState<MapZoomRegion>('NUSANTARA');
  const [showHubs, setShowHubs] = useState(true);
  const [showCityLabels, setShowCityLabels] = useState(true);
  const [selection, setSelection] = useState<SelectionState>(null);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});

  const customerById = useMemo(() => {
    const map = new Map<string, Customer>();
    customers.forEach((c) => map.set(c.id, c));
    return map;
  }, [customers]);

  const { corridors, destinationNodes, supplierHubs, courierStats } = useMemo(
    () =>
      buildLogisticsCorridors(
        orders,
        suppliers,
        statusFilter,
        customers,
        selectedHubSupplierId
      ),
    [orders, suppliers, statusFilter, customers, selectedHubSupplierId]
  );

  const activeHubSupplier = useMemo(
    () =>
      isAllHubsFilter(selectedHubSupplierId)
        ? null
        : suppliers.find((s) => s.id === selectedHubSupplierId) || null,
    [suppliers, selectedHubSupplierId]
  );

  const handleToggleHub = (supplierId: string) => {
    if (onSelectHubSupplier) {
      setSelection(null);
      onSelectHubSupplier(selectedHubSupplierId === supplierId ? ALL_HUBS_VALUE : supplierId);
    } else {
      setSelection({ type: 'hub', supplierId });
    }
  };

  const islandPolygons = useMemo(
    () =>
      INDONESIA_ISLAND_POLYGONS.map((island) => ({
        name: island.name,
        points: island.coords
          .map(([lat, lon]) => {
            const p = projectIndonesiaCoord(lat, lon);
            return `${p.x},${p.y}`;
          })
          .join(' '),
      })),
    []
  );

  const poOrderIds = useMemo(
    () => new Set(purchaseOrders.flatMap((po) => po.items.map((item) => item.orderId))),
    [purchaseOrders]
  );

  const effectiveSelection: SelectionState = selection;

  const inspectorData = useMemo(() => {
    const orderById = new Map<string, Order>();
    orders.forEach((o) => orderById.set(o.id, o));

    if (!effectiveSelection) {
      const priorityRank = (st: Order['fulfillmentStatus']): number => {
        if (st === 'FAILED DELIVERY' || st === 'DISPUTED' || st === 'RETURNED') return 0;
        if (st === 'READY TO SHIP') return 1;
        if (st === 'NEW' || st === 'VERIFICATION') return 2;
        if (st === 'VERIFIED' || st === 'WAITING FOR SUPPLIER' || st === 'SUPPLIER PROCESSING') return 3;
        if (st === 'SHIPPED') return 4;
        return 5;
      };

      const matching = orders
        .filter((o) => {
          if (!orderBelongsToHub(o, selectedHubSupplierId)) return false;
          if (o.fulfillmentStatus === 'CANCELLED' || o.fulfillmentStatus === 'REFUNDED') return false;
          if (statusFilter === 'ALL') return o.fulfillmentStatus !== 'COMPLETED' && o.fulfillmentStatus !== 'DELIVERED';
          if (statusFilter === 'SHIPPED') return o.fulfillmentStatus === 'SHIPPED';
          if (statusFilter === 'ISSUE') {
            return (
              o.fulfillmentStatus === 'FAILED DELIVERY' ||
              o.fulfillmentStatus === 'DISPUTED' ||
              o.fulfillmentStatus === 'RETURNED'
            );
          }
          if (statusFilter === 'COMPLETED') {
            return o.fulfillmentStatus === 'DELIVERED' || o.fulfillmentStatus === 'COMPLETED';
          }
          return (
            o.fulfillmentStatus !== 'SHIPPED' &&
            o.fulfillmentStatus !== 'DELIVERED' &&
            o.fulfillmentStatus !== 'COMPLETED' &&
            o.fulfillmentStatus !== 'FAILED DELIVERY' &&
            o.fulfillmentStatus !== 'DISPUTED' &&
            o.fulfillmentStatus !== 'RETURNED'
          );
        })
        .sort((a, b) => priorityRank(a.fulfillmentStatus) - priorityRank(b.fulfillmentStatus));

      const statusLabel = FILTER_BUTTONS.find((b) => b.id === statusFilter)?.label || 'Rute';
      return {
        title: activeHubSupplier
          ? `Hub: ${activeHubSupplier.name}`
          : statusFilter === 'ALL'
            ? 'Prioritas Tindakan Nusantara'
            : `Filter: ${statusLabel}`,
        subtitle: activeHubSupplier
          ? `${activeHubSupplier.city} · ${matching.length} pesanan cocok (${statusLabel})`
          : `${matching.length} pesanan aktif · Klik rute/kota di peta untuk fokus`,
        matchedOrders: matching.slice(0, 12),
      };
    }

    if (effectiveSelection.type === 'corridor') {
      const corridor = corridors.find((c) => c.id === effectiveSelection.id);
      if (!corridor) {
        return {
          title: 'Rute Tidak Ditemukan',
          subtitle: 'Pilih rute atau kota di peta.',
          matchedOrders: [] as Order[],
        };
      }
      const matched = corridor.orderIds
        .map((id) => orderById.get(id))
        .filter((o): o is Order => Boolean(o));
      return {
        title: `${corridor.fromCity} → ${corridor.toCity}`,
        subtitle: `${corridor.supplierName} · ${corridor.totalOrders} pesanan · ${formatCompactIDR(corridor.totalValue)}`,
        matchedOrders: matched,
      };
    }

    if (effectiveSelection.type === 'city') {
      const cityNode = destinationNodes.find(
        (d) => d.city.toLowerCase() === effectiveSelection.cityKey
      );
      if (!cityNode) {
        return {
          title: 'Kota Tujuan',
          subtitle: 'Tidak ada pesanan pada filter aktif.',
          matchedOrders: [] as Order[],
        };
      }
      const matched = cityNode.orderIds
        .map((id) => orderById.get(id))
        .filter((o): o is Order => Boolean(o));
      return {
        title: `Tujuan: ${cityNode.city}`,
        subtitle: `${cityNode.province || cityNode.island} · ${cityNode.totalOrders} pesanan · ${formatCompactIDR(cityNode.totalValue)}`,
        matchedOrders: matched,
      };
    }

    const hub = supplierHubs.find((h) => h.supplierId === effectiveSelection.supplierId);
    if (!hub) {
      return {
        title: 'Hub Supplier',
        subtitle: 'Tidak ditemukan.',
        matchedOrders: [] as Order[],
      };
    }
    const matched = orders.filter(
      (o) =>
        o.items.some((i) => i.supplierId === hub.supplierId) &&
        o.fulfillmentStatus !== 'CANCELLED' &&
        o.fulfillmentStatus !== 'REFUNDED'
    );
    return {
      title: `Hub: ${hub.supplierName}`,
      subtitle: `${hub.city} · Proses ${hub.avgProcessingHours} jam · Rating ${hub.rating.toFixed(1)}/5`,
      matchedOrders: matched,
    };
  }, [
    effectiveSelection,
    statusFilter,
    orders,
    corridors,
    destinationNodes,
    supplierHubs,
    selectedHubSupplierId,
    activeHubSupplier,
  ]);

  // ViewBox zoom: Nusantara full vs Jawa-Bali corridor close-up
  const viewBox =
    zoomRegion === 'JAWA_BALI' ? '195 222 255 130' : `0 0 ${MAP_VIEWBOX.width} ${MAP_VIEWBOX.height}`;

  const getCityStatusCategory = (node: DestinationCityNode): CorridorCategory => {
    if (node.issueCount > 0) return 'ISSUE';
    if (node.shippedCount > 0) return 'SHIPPED';
    if (node.queueCount > 0) return 'QUEUE';
    return 'COMPLETED';
  };

  return (
    <div className="space-y-4" data-testid="indonesia-logistics-map">
      {/* Toolbar */}
      <Surface className="p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {FILTER_BUTTONS.map((btn) => {
            const active = statusFilter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  setStatusFilter(btn.id);
                  setSelection(null);
                }}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setZoomRegion('NUSANTARA')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                zoomRegion === 'NUSANTARA'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Seluruh Nusantara
            </button>
            <button
              type="button"
              onClick={() => setZoomRegion('JAWA_BALI')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                zoomRegion === 'JAWA_BALI'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Fokus Jawa & Bali
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowHubs((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              showHubs
                ? 'bg-blue-600/10 border-blue-500/40 text-blue-600 dark:text-blue-400'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500'
            }`}
          >
            Hub Supplier
          </button>

          <button
            type="button"
            onClick={() => setShowCityLabels((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              showCityLabels
                ? 'bg-blue-600/10 border-blue-500/40 text-blue-600 dark:text-blue-400'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500'
            }`}
          >
            Label Kota
          </button>

          {selection && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelection(null)}
              title="Reset pilihan rute"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </Button>
          )}
        </div>
      </Surface>

      {/* Main Split: Left Map (8 cols) + Right Route/Order Inspector (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <Surface className="xl:col-span-8 p-4 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Peta Rute Logistik & Pengiriman Indonesia
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Klik jalur pengiriman, kota tujuan, atau hub supplier untuk memproses pesanan langsung.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
              {(['SHIPPED', 'QUEUE', 'ISSUE', 'COMPLETED'] as CorridorCategory[]).map((cat) => (
                <span key={cat} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-xs"
                    style={{ backgroundColor: CATEGORY_COLORS[cat].fill }}
                  />
                  <span>{CATEGORY_COLORS[cat].label}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Interactive SVG Map */}
          <div className="relative my-3 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-[#08101E]">
            <svg
              viewBox={viewBox}
              role="img"
              aria-label="Peta rute pengiriman dropshipping Indonesia"
              className="w-full aspect-[960/410] max-h-[420px] select-none transition-all duration-200"
            >
              {/* Subtle geographic graticule lines */}
              <g stroke="currentColor" className="text-slate-300/60 dark:text-slate-800/80" strokeWidth="0.6">
                {[100, 110, 120, 130, 140].map((lon) => {
                  const top = projectIndonesiaCoord(6, lon);
                  const bot = projectIndonesiaCoord(-11, lon);
                  return (
                    <line key={`lon-${lon}`} x1={top.x} y1={top.y} x2={bot.x} y2={bot.y} strokeDasharray="3 4" />
                  );
                })}
                {[4, 0, -4, -8].map((lat) => {
                  const left = projectIndonesiaCoord(lat, 95);
                  const right = projectIndonesiaCoord(lat, 141);
                  return (
                    <line
                      key={`lat-${lat}`}
                      x1={left.x}
                      y1={left.y}
                      x2={right.x}
                      y2={right.y}
                      strokeDasharray={lat === 0 ? undefined : '3 4'}
                    />
                  );
                })}
              </g>

              {/* Island Polygons */}
              <g>
                {islandPolygons.map((island) => (
                  <polygon
                    key={island.name}
                    points={island.points}
                    className="fill-slate-200 dark:fill-slate-800/90 stroke-slate-300 dark:stroke-slate-700"
                    strokeWidth={zoomRegion === 'JAWA_BALI' ? 0.55 : 0.9}
                    strokeLinejoin="round"
                  />
                ))}
              </g>

              {/* Shipping Corridors */}
              <g>
                {corridors.map((corridor: LogisticsCorridor) => {
                  const color = CATEGORY_COLORS[corridor.dominantCategory].stroke;
                  const isSelected =
                    effectiveSelection?.type === 'corridor' &&
                    effectiveSelection.id === corridor.id;
                  const pathD = buildCurvedPath(corridor.fromPoint, corridor.toPoint);
                  const strokeBase = zoomRegion === 'JAWA_BALI' ? 0.95 : 1.5;
                  const strokeWidth = isSelected
                    ? strokeBase * 1.9
                    : Math.min(strokeBase * 1.7, strokeBase + corridor.totalOrders * 0.22);

                  return (
                    <g
                      key={corridor.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Rute ${corridor.fromCity} ke ${corridor.toCity}, ${corridor.totalOrders} pesanan`}
                      className="cursor-pointer focus:outline-none"
                      onClick={() => setSelection({ type: 'corridor', id: corridor.id })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelection({ type: 'corridor', id: corridor.id });
                        }
                      }}
                      onMouseEnter={() =>
                        setHoveredLabel(
                          `${corridor.fromCity} → ${corridor.toCity} · ${corridor.totalOrders} order · ${formatCompactIDR(corridor.totalValue)}`
                        )
                      }
                      onMouseLeave={() => setHoveredLabel(null)}
                    >
                      {/* Invisible wider hit target for easy clicking */}
                      <path
                        d={pathD}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={zoomRegion === 'JAWA_BALI' ? 6 : 10}
                      />
                      <path
                        d={pathD}
                        fill="none"
                        stroke={color}
                        strokeWidth={strokeWidth}
                        strokeOpacity={isSelected ? 0.98 : 0.62}
                        strokeDasharray={
                          corridor.dominantCategory === 'SHIPPED'
                            ? zoomRegion === 'JAWA_BALI'
                              ? '3 2'
                              : '5 3'
                            : undefined
                        }
                        strokeLinecap="round"
                      />
                    </g>
                  );
                })}
              </g>

              {/* Destination City Nodes */}
              <g>
                {destinationNodes.map((node) => {
                  const cat = getCityStatusCategory(node);
                  const fill = CATEGORY_COLORS[cat].fill;
                  const isSelected =
                    effectiveSelection?.type === 'city' &&
                    effectiveSelection.cityKey === node.city.toLowerCase();
                  const radius =
                    (zoomRegion === 'JAWA_BALI' ? 2.4 : 4.2) + Math.min(3.5, node.totalOrders * 0.65);

                  return (
                    <g
                      key={node.city}
                      role="button"
                      tabIndex={0}
                      aria-label={`Kota tujuan ${node.city}, ${node.totalOrders} pesanan`}
                      className="cursor-pointer focus:outline-none"
                      onClick={() =>
                        setSelection({ type: 'city', cityKey: node.city.toLowerCase() })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelection({ type: 'city', cityKey: node.city.toLowerCase() });
                        }
                      }}
                      onMouseEnter={() =>
                        setHoveredLabel(
                          `Tujuan ${node.city} (${node.province || node.island}) · ${node.totalOrders} order · ${node.issueCount} kendala`
                        )
                      }
                      onMouseLeave={() => setHoveredLabel(null)}
                    >
                      {isSelected && (
                        <circle
                          cx={node.point.x}
                          cy={node.point.y}
                          r={radius + (zoomRegion === 'JAWA_BALI' ? 2.2 : 3.5)}
                          fill="none"
                          stroke="#3B82F6"
                          strokeWidth={zoomRegion === 'JAWA_BALI' ? 1 : 1.6}
                        />
                      )}
                      <circle
                        cx={node.point.x}
                        cy={node.point.y}
                        r={radius}
                        fill={fill}
                        stroke="#0F172A"
                        strokeWidth={zoomRegion === 'JAWA_BALI' ? 0.6 : 1}
                      />
                      {showCityLabels &&
                        (isSelected ||
                          (zoomRegion === 'JAWA_BALI'
                            ? node.totalOrders >= 2 || node.issueCount > 0
                            : node.island !== 'Jawa'
                              ? node.totalOrders >= 1
                              : node.city === 'Jakarta Selatan' || node.city === 'Surabaya')) && (
                          <text
                            x={node.point.x}
                            y={node.point.y - radius - (zoomRegion === 'JAWA_BALI' ? 2.4 : 4.5)}
                            textAnchor="middle"
                            fontSize={zoomRegion === 'JAWA_BALI' ? 5.2 : 9.5}
                            fontWeight="600"
                            style={{ paintOrder: 'stroke' }}
                            className="fill-slate-800 dark:fill-slate-100 stroke-slate-100/90 dark:stroke-[#08101E]/95 pointer-events-none"
                            strokeWidth={zoomRegion === 'JAWA_BALI' ? 1.8 : 3}
                            strokeLinejoin="round"
                          >
                            {node.city === 'Jakarta Selatan' ? 'Jabodetabek' : node.city}
                          </text>
                        )}
                    </g>
                  );
                })}
              </g>

              {/* Supplier Hub Markers (Squares) */}
              {showHubs && (
                <g>
                  {supplierHubs.map((hub: SupplierHubNode) => {
                    const isHubFiltered = !isAllHubsFilter(selectedHubSupplierId);
                    const isActiveGlobalHub = selectedHubSupplierId === hub.supplierId;
                    const isSelected =
                      isActiveGlobalHub ||
                      (effectiveSelection?.type === 'hub' &&
                        effectiveSelection.supplierId === hub.supplierId);
                    const size = zoomRegion === 'JAWA_BALI' ? 4.4 : 7.5;
                    return (
                      <g
                        key={hub.supplierId}
                        role="button"
                        tabIndex={0}
                        aria-label={`Hub supplier ${hub.supplierName} di ${hub.city}`}
                        className="cursor-pointer focus:outline-none"
                        opacity={isHubFiltered && !isActiveGlobalHub ? 0.32 : 1}
                        onClick={() => handleToggleHub(hub.supplierId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleToggleHub(hub.supplierId);
                          }
                        }}
                        onMouseEnter={() =>
                          setHoveredLabel(
                            `Hub ${hub.supplierName} (${hub.city}) · ${hub.activeOrdersCount} aktif · Proses ${hub.avgProcessingHours} jam`
                          )
                        }
                        onMouseLeave={() => setHoveredLabel(null)}
                      >
                        <rect
                          x={hub.point.x - size / 2}
                          y={hub.point.y - size / 2}
                          width={size}
                          height={size}
                          rx={zoomRegion === 'JAWA_BALI' ? 0.9 : 1.5}
                          fill={isSelected ? '#2563EB' : '#0F172A'}
                          stroke="#38BDF8"
                          strokeWidth={isSelected ? (zoomRegion === 'JAWA_BALI' ? 1.2 : 2) : (zoomRegion === 'JAWA_BALI' ? 0.8 : 1.2)}
                        />
                      </g>
                    );
                  })}
                </g>
              )}
            </svg>

            {/* Bottom-left live hover readout */}
            <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0F172A]/90 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                {hoveredLabel ||
                  (activeHubSupplier
                    ? `Hub ${activeHubSupplier.name} (${activeHubSupplier.city}): ${corridors.length} koridor ke ${destinationNodes.length} kota tujuan.`
                    : `Menampilkan ${corridors.length} koridor pengiriman ke ${destinationNodes.length} kota tujuan Indonesia.`)}
              </span>
              <span className="text-[11px] text-slate-400">
                Kotak biru = Hub Supplier · Lingkaran = Kota Pelanggan
              </span>
            </div>
          </div>
        </Surface>

        {/* Right: Corridor / City / Hub Action Inspector */}
        <Surface className="xl:col-span-4 p-4 flex flex-col justify-between space-y-3">
          <div className="space-y-3">
            <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                Inspektor Rute & Aksi Cepat
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                {inspectorData.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {inspectorData.subtitle}
              </p>
            </div>

            <div className="space-y-2.5 max-h-[370px] overflow-y-auto pr-1">
              {inspectorData.matchedOrders.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada pesanan pada rute atau filter yang dipilih.
                </div>
              ) : (
                inspectorData.matchedOrders.map((order) => {
                  const prog = calculateOrderProgressSummary(order);
                  const nextAllowed = getNextAllowedStatuses(order.fulfillmentStatus);
                  const primarySupId = order.items[0]?.supplierId;
                  const canCreatePo =
                    !poOrderIds.has(order.id) &&
                    Boolean(primarySupId) &&
                    (order.fulfillmentStatus === 'VERIFIED' ||
                      order.fulfillmentStatus === 'WAITING FOR SUPPLIER');
                  const needsTracking = nextAllowed.includes('SHIPPED');
                  const nextForward = nextAllowed.find(
                    (st) =>
                      st !== 'CANCELLED' &&
                      st !== 'REFUNDED' &&
                      st !== 'FAILED DELIVERY'
                  );

                  return (
                    <div
                      key={order.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                              {order.orderNumber}
                            </span>
                            <OrderStatusText status={order.fulfillmentStatus} />
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                            {order.customerName} · {resolveOrderDestination(order, customerById).city}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenOrderDetail(order.id)}
                          aria-label={`Buka detail ${order.orderNumber}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="truncate">
                          {order.shippingProvider}{' '}
                          {order.trackingNumber ? (
                            <span className="font-mono text-slate-700 dark:text-slate-200">
                              · {order.trackingNumber}
                            </span>
                          ) : (
                            '· Belum ada resi'
                          )}
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200 shrink-0">
                          {formatIDR(order.totalOrderValue)}
                        </span>
                      </div>

                      {/* Mini progress bar */}
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full ${
                              prog.isException
                                ? 'bg-red-500'
                                : order.fulfillmentStatus === 'COMPLETED' ||
                                    order.fulfillmentStatus === 'DELIVERED'
                                  ? 'bg-emerald-500'
                                  : 'bg-blue-600'
                            }`}
                            style={{ width: `${prog.progressPercent}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] tabular-nums text-slate-500">
                          {prog.progressPercent}%
                        </span>
                      </div>

                      {/* Quick Operational Actions */}
                      {(canCreatePo || nextForward) && (
                        <div className="pt-1 flex flex-wrap items-center gap-1.5">
                          {needsTracking && (
                            <input
                              type="text"
                              value={trackingDrafts[order.id] ?? order.trackingNumber ?? ''}
                              onChange={(e) =>
                                setTrackingDrafts((prev) => ({
                                  ...prev,
                                  [order.id]: e.target.value,
                                }))
                              }
                              placeholder="No. Resi"
                              className="flex-1 min-w-[110px] px-2 py-1 text-[11px] font-mono rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                            />
                          )}
                          {canCreatePo && primarySupId && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                requestConfirm({
                                  title: 'Buat Purchase Order',
                                  message: `Terbitkan Purchase Order supplier untuk pesanan ${order.orderNumber} (${order.customerName})?`,
                                  confirmLabel: 'Ya, Buat PO',
                                  onConfirm: () => onGeneratePo(primarySupId, [order.id]),
                                })
                              }
                            >
                              <ClipboardList className="w-3 h-3" />
                              <span>Buat PO</span>
                            </Button>
                          )}
                          {nextForward && (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                const draft = (
                                  trackingDrafts[order.id] ??
                                  order.trackingNumber ??
                                  ''
                                ).trim();
                                const targetLabel = ORDER_STATUS_META[nextForward].label;
                                requestConfirm({
                                  title: `Ubah Status Pesanan ${order.orderNumber}`,
                                  message: `Perbarui status pesanan ${order.orderNumber} ke "${targetLabel}"${draft ? ` dengan resi ${draft}` : ''}?`,
                                  confirmLabel: `Ya, ${targetLabel}`,
                                  onConfirm: () =>
                                    onAdvanceStatus(
                                      order.id,
                                      nextForward,
                                      `Diperbarui dari Pelacakan Pengiriman ke ${targetLabel}`,
                                      draft || undefined
                                    ),
                                });
                              }}
                            >
                              <span>{ORDER_STATUS_META[nextForward].label}</span>
                              <ArrowRight className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </Surface>
      </div>

      {/* Bottom Operational Insights: Top Cities & Courier Reliability */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Surface className="lg:col-span-7 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Sebaran Kota Tujuan & Titik Kemacetan
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Klik kota untuk memfokuskan inspektor pada pesanan di wilayah tersebut.
              </p>
            </div>
            <MapPin className="w-4 h-4 text-slate-400" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Kota Tujuan</th>
                  <th className="py-2 px-3 font-medium">Wilayah</th>
                  <th className="py-2 px-3 font-medium text-right">Order</th>
                  <th className="py-2 px-3 font-medium text-right">Transit</th>
                  <th className="py-2 px-3 font-medium text-right">Kendala</th>
                  <th className="py-2 pl-3 font-medium text-right">Total Nilai</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {destinationNodes.slice(0, 8).map((city) => {
                  const isActive =
                    effectiveSelection?.type === 'city' &&
                    effectiveSelection.cityKey === city.city.toLowerCase();
                  return (
                    <tr
                      key={city.city}
                      onClick={() =>
                        setSelection({ type: 'city', cityKey: city.city.toLowerCase() })
                      }
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                      }`}
                    >
                      <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white">
                        {city.city}
                      </td>
                      <td className="py-2 px-3 text-slate-500 dark:text-slate-400">
                        {city.island}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                        {city.totalOrders}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400">
                        {city.shippedCount}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                          city.issueCount > 0 ? 'text-red-500' : 'text-slate-400'
                        }`}
                      >
                        {city.issueCount}
                      </td>
                      <td className="py-2 pl-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {formatCompactIDR(city.totalValue)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>

        <Surface className="lg:col-span-5 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Performa Ekspedisi & Hub Supplier
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pantau rasio kendala kurir dan beban kerja masing-masing supplier.
              </p>
            </div>
            <Truck className="w-4 h-4 text-slate-400" />
          </div>

          <div className="space-y-2">
            {courierStats.map((c) => (
              <div
                key={c.provider}
                className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/70 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{c.provider}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {c.inTransitCount} transit · {c.deliveredCount} selesai
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {c.totalOrders} paket
                  </div>
                  <div
                    className={`text-[11px] ${
                      c.issueRatePercent >= 15
                        ? 'text-red-500 font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    Kendala {c.issueRatePercent}%
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">
              Hub Supplier Aktif (Klik untuk filter rute)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {supplierHubs.map((hub) => {
                const isSelected =
                  selectedHubSupplierId === hub.supplierId ||
                  (effectiveSelection?.type === 'hub' &&
                    effectiveSelection.supplierId === hub.supplierId);
                return (
                  <button
                    key={hub.supplierId}
                    type="button"
                    onClick={() => handleToggleHub(hub.supplierId)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-600/15 border-blue-500 text-blue-600 dark:text-blue-400 font-semibold'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <Building2 className="w-3 h-3 shrink-0" />
                    <span className="truncate max-w-[140px]">{hub.city}</span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      ({hub.activeOrdersCount})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </Surface>
      </div>
    </div>
  );
}
