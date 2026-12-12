import { Customer, Order, OrderStatus, Supplier } from '../types/domain';

export interface GeoCoord {
  lat: number;
  lon: number;
  island: string;
}

export interface ProjectedPoint {
  x: number;
  y: number;
}

export const MAP_BOUNDS = {
  minLon: 94.5,
  maxLon: 141.5,
  maxLat: 6.4,
  minLat: -11.4,
} as const;

export const MAP_VIEWBOX = {
  width: 960,
  height: 410,
  padX: 28,
  padY: 22,
} as const;

/**
 * Geographic coordinates (decimal degrees) for Indonesian operational hubs
 * and customer destination cities.
 */
export const INDONESIA_CITY_COORDS: Record<string, GeoCoord> = {
  'jakarta': { lat: -6.2088, lon: 106.8456, island: 'Jawa' },
  'jakarta pusat': { lat: -6.1805, lon: 106.8284, island: 'Jawa' },
  'jakarta selatan': { lat: -6.2615, lon: 106.8106, island: 'Jawa' },
  'jakarta utara': { lat: -6.1384, lon: 106.8639, island: 'Jawa' },
  'jakarta barat': { lat: -6.1674, lon: 106.7637, island: 'Jawa' },
  'jakarta timur': { lat: -6.225, lon: 106.9004, island: 'Jawa' },
  'tangerang': { lat: -6.1783, lon: 106.6319, island: 'Jawa' },
  'tangerang selatan': { lat: -6.2886, lon: 106.7179, island: 'Jawa' },
  'bekasi': { lat: -6.2383, lon: 106.9756, island: 'Jawa' },
  'depok': { lat: -6.4025, lon: 106.7942, island: 'Jawa' },
  'bogor': { lat: -6.5971, lon: 106.806, island: 'Jawa' },
  'bandung': { lat: -6.9175, lon: 107.6191, island: 'Jawa' },
  'cimahi': { lat: -6.8722, lon: 107.5425, island: 'Jawa' },
  'tasikmalaya': { lat: -7.3274, lon: 108.2207, island: 'Jawa' },
  'cirebon': { lat: -6.732, lon: 108.5523, island: 'Jawa' },
  'purwokerto': { lat: -7.4243, lon: 109.2303, island: 'Jawa' },
  'semarang': { lat: -6.9932, lon: 110.4203, island: 'Jawa' },
  'solo': { lat: -7.5755, lon: 110.8243, island: 'Jawa' },
  'surakarta': { lat: -7.5755, lon: 110.8243, island: 'Jawa' },
  'yogyakarta': { lat: -7.7956, lon: 110.3695, island: 'Jawa' },
  'surabaya': { lat: -7.2575, lon: 112.7521, island: 'Jawa' },
  'sidoarjo': { lat: -7.4478, lon: 112.7183, island: 'Jawa' },
  'malang': { lat: -7.9666, lon: 112.6326, island: 'Jawa' },
  'denpasar': { lat: -8.6705, lon: 115.2126, island: 'Bali & Nusa Tenggara' },
  'mataram': { lat: -8.5833, lon: 116.1167, island: 'Bali & Nusa Tenggara' },
  'kupang': { lat: -10.1772, lon: 123.607, island: 'Bali & Nusa Tenggara' },
  'medan': { lat: 3.5952, lon: 98.6722, island: 'Sumatra' },
  'batam': { lat: 1.0456, lon: 104.0305, island: 'Sumatra' },
  'pekanbaru': { lat: 0.5071, lon: 101.4478, island: 'Sumatra' },
  'padang': { lat: -0.9471, lon: 100.4172, island: 'Sumatra' },
  'palembang': { lat: -2.9761, lon: 104.7754, island: 'Sumatra' },
  'lampung': { lat: -5.4292, lon: 105.261, island: 'Sumatra' },
  'bandar lampung': { lat: -5.4292, lon: 105.261, island: 'Sumatra' },
  'pontianak': { lat: -0.0263, lon: 109.3425, island: 'Kalimantan' },
  'banjarmasin': { lat: -3.3186, lon: 114.5944, island: 'Kalimantan' },
  'balikpapan': { lat: -1.2379, lon: 116.8529, island: 'Kalimantan' },
  'samarinda': { lat: -0.5022, lon: 117.1536, island: 'Kalimantan' },
  'makassar': { lat: -5.1477, lon: 119.4327, island: 'Sulawesi' },
  'manado': { lat: 1.4748, lon: 124.8421, island: 'Sulawesi' },
  'ambon': { lat: -3.6954, lon: 128.1814, island: 'Maluku' },
  'jayapura': { lat: -2.5916, lon: 140.669, island: 'Papua' },
};

/**
 * Simplified geographic lat/lon polygons for the Indonesian archipelago,
 * projected through the exact same projection as cities and corridors.
 */
export const INDONESIA_ISLAND_POLYGONS: Array<{ name: string; coords: Array<[number, number]> }> = [
  {
    name: 'Sumatra',
    coords: [
      [5.55, 95.32],
      [5.1, 97.4],
      [3.7, 98.7],
      [2.5, 99.9],
      [1.3, 101.7],
      [0.3, 103.5],
      [-1.0, 104.4],
      [-2.3, 104.9],
      [-3.5, 105.9],
      [-5.85, 105.85],
      [-5.6, 104.5],
      [-4.2, 102.5],
      [-2.1, 100.8],
      [-0.5, 100.1],
      [1.2, 98.7],
      [3.1, 97.3],
      [4.7, 95.6],
    ],
  },
  {
    name: 'Batam & Bintan',
    coords: [
      [1.2, 103.9],
      [1.25, 104.65],
      [0.85, 104.6],
      [0.9, 103.85],
    ],
  },
  {
    name: 'Bangka Belitung',
    coords: [
      [-1.5, 105.3],
      [-1.6, 106.2],
      [-2.9, 106.8],
      [-2.8, 105.9],
    ],
  },
  {
    name: 'Jawa',
    coords: [
      [-5.95, 105.9],
      [-6.05, 106.95],
      [-6.25, 108.3],
      [-6.85, 109.2],
      [-6.85, 110.5],
      [-6.65, 111.5],
      [-7.05, 112.75],
      [-7.75, 114.4],
      [-8.55, 114.4],
      [-8.35, 112.9],
      [-8.2, 111.2],
      [-7.9, 110.1],
      [-7.75, 108.8],
      [-7.45, 107.4],
      [-7.0, 106.4],
      [-6.45, 105.85],
    ],
  },
  {
    name: 'Madura',
    coords: [
      [-6.9, 112.75],
      [-6.9, 113.95],
      [-7.18, 113.95],
      [-7.18, 112.75],
    ],
  },
  {
    name: 'Bali',
    coords: [
      [-8.1, 114.45],
      [-8.2, 115.65],
      [-8.85, 115.4],
      [-8.65, 114.55],
    ],
  },
  {
    name: 'Lombok & Sumbawa',
    coords: [
      [-8.35, 116.05],
      [-8.4, 117.1],
      [-8.2, 118.95],
      [-8.9, 118.9],
      [-8.95, 117.0],
      [-8.9, 116.0],
    ],
  },
  {
    name: 'Flores & Timor',
    coords: [
      [-8.35, 119.85],
      [-8.3, 122.9],
      [-8.65, 122.8],
      [-8.9, 120.2],
    ],
  },
  {
    name: 'Timor Barat',
    coords: [
      [-9.1, 124.2],
      [-9.1, 125.1],
      [-10.3, 124.2],
      [-10.25, 123.5],
    ],
  },
  {
    name: 'Kalimantan',
    coords: [
      [1.55, 109.0],
      [1.2, 111.5],
      [2.4, 114.8],
      [4.2, 117.6],
      [1.8, 118.1],
      [0.6, 117.6],
      [-1.3, 116.9],
      [-3.7, 116.1],
      [-4.1, 114.6],
      [-3.1, 113.2],
      [-3.4, 111.6],
      [-2.8, 110.1],
      [-1.0, 109.3],
      [0.2, 108.9],
    ],
  },
  {
    name: 'Sulawesi',
    coords: [
      [1.65, 125.1],
      [1.3, 123.5],
      [0.9, 121.2],
      [1.2, 120.7],
      [-0.6, 119.7],
      [-2.5, 118.9],
      [-5.6, 119.45],
      [-5.55, 120.4],
      [-4.1, 120.4],
      [-2.8, 121.0],
      [-4.6, 122.5],
      [-4.2, 123.1],
      [-2.2, 122.3],
      [-1.0, 123.4],
      [0.4, 121.3],
      [0.5, 123.6],
      [1.0, 124.9],
    ],
  },
  {
    name: 'Halmahera',
    coords: [
      [2.1, 127.8],
      [1.3, 128.7],
      [-0.4, 128.3],
      [0.4, 127.4],
    ],
  },
  {
    name: 'Seram & Buru',
    coords: [
      [-2.8, 128.0],
      [-3.1, 130.8],
      [-3.7, 130.7],
      [-3.5, 127.9],
    ],
  },
  {
    name: 'Papua',
    coords: [
      [-0.8, 131.0],
      [-1.2, 133.9],
      [-2.5, 134.5],
      [-1.8, 136.4],
      [-2.3, 139.2],
      [-2.6, 141.0],
      [-8.9, 141.0],
      [-8.3, 138.2],
      [-6.1, 138.0],
      [-4.6, 135.7],
      [-3.5, 133.5],
      [-2.6, 132.2],
      [-1.8, 131.2],
    ],
  },
];

export function projectIndonesiaCoord(
  lat: number,
  lon: number,
  width = MAP_VIEWBOX.width,
  height = MAP_VIEWBOX.height
): ProjectedPoint {
  const usableW = width - MAP_VIEWBOX.padX * 2;
  const usableH = height - MAP_VIEWBOX.padY * 2;
  const xRatio = (lon - MAP_BOUNDS.minLon) / (MAP_BOUNDS.maxLon - MAP_BOUNDS.minLon);
  const yRatio = (MAP_BOUNDS.maxLat - lat) / (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat);

  return {
    x: Number((MAP_VIEWBOX.padX + xRatio * usableW).toFixed(2)),
    y: Number((MAP_VIEWBOX.padY + yRatio * usableH).toFixed(2)),
  };
}

export function getIndonesiaCityCoords(cityName: string): GeoCoord {
  const key = cityName.trim().toLowerCase();
  if (INDONESIA_CITY_COORDS[key]) {
    return INDONESIA_CITY_COORDS[key];
  }
  for (const [knownKey, coord] of Object.entries(INDONESIA_CITY_COORDS)) {
    if (key.includes(knownKey) || knownKey.includes(key)) {
      return coord;
    }
  }
  return INDONESIA_CITY_COORDS['jakarta pusat'];
}

export type CorridorCategory = 'SHIPPED' | 'QUEUE' | 'ISSUE' | 'COMPLETED';

export interface LogisticsCorridor {
  id: string;
  supplierId: string;
  supplierName: string;
  fromCity: string;
  toCity: string;
  fromPoint: ProjectedPoint;
  toPoint: ProjectedPoint;
  fromIsland: string;
  toIsland: string;
  totalOrders: number;
  totalValue: number;
  shippedCount: number;
  queueCount: number;
  issueCount: number;
  completedCount: number;
  dominantCategory: CorridorCategory;
  orderIds: string[];
  couriers: string[];
}

export interface DestinationCityNode {
  city: string;
  province: string;
  island: string;
  point: ProjectedPoint;
  totalOrders: number;
  totalValue: number;
  shippedCount: number;
  queueCount: number;
  issueCount: number;
  completedCount: number;
  orderIds: string[];
}

export interface SupplierHubNode {
  supplierId: string;
  supplierName: string;
  city: string;
  island: string;
  point: ProjectedPoint;
  avgProcessingHours: number;
  rating: number;
  activeOrdersCount: number;
  issueOrdersCount: number;
  totalValue: number;
  status: Supplier['status'];
}

export interface CourierPerformanceSummary {
  provider: string;
  totalOrders: number;
  inTransitCount: number;
  deliveredCount: number;
  issueCount: number;
  issueRatePercent: number;
}

export function classifyOrderCorridorCategory(status: OrderStatus): CorridorCategory {
  if (status === 'SHIPPED') return 'SHIPPED';
  if (
    status === 'FAILED DELIVERY' ||
    status === 'DISPUTED' ||
    status === 'RETURNED'
  ) {
    return 'ISSUE';
  }
  if (status === 'DELIVERED' || status === 'COMPLETED') {
    return 'COMPLETED';
  }
  return 'QUEUE';
}

export function resolveOrderDestination(
  order: Order,
  customerById: Map<string, Customer>
): { city: string; province: string } {
  const customer = customerById.get(order.customerId);
  if (customer) {
    const primaryAddr = customer.addresses.find((a) => a.isDefault) || customer.addresses[0];
    return {
      city: customer.city || primaryAddr?.city || 'Jakarta Selatan',
      province: primaryAddr?.province || '',
    };
  }

  const addrLower = order.shippingAddress.toLowerCase();
  for (const key of Object.keys(INDONESIA_CITY_COORDS)) {
    if (addrLower.includes(key)) {
      const formatted = key
        .split(' ')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      return { city: formatted, province: '' };
    }
  }
  return { city: 'Jakarta Selatan', province: 'DKI Jakarta' };
}

export function buildLogisticsCorridors(
  orders: Order[],
  suppliers: Supplier[],
  statusFilter: 'ALL' | CorridorCategory = 'ALL',
  customers: Customer[] = [],
  supplierFilter: string = 'ALL'
): {
  corridors: LogisticsCorridor[];
  destinationNodes: DestinationCityNode[];
  supplierHubs: SupplierHubNode[];
  courierStats: CourierPerformanceSummary[];
} {
  const supplierById = new Map<string, Supplier>();
  suppliers.forEach((s) => supplierById.set(s.id, s));

  const customerById = new Map<string, Customer>();
  customers.forEach((c) => customerById.set(c.id, c));

  const filteredOrders = orders.filter((o) => {
    if (o.fulfillmentStatus === 'CANCELLED' || o.fulfillmentStatus === 'REFUNDED') {
      return false;
    }
    if (
      supplierFilter &&
      supplierFilter !== 'ALL' &&
      !o.items.some((i) => i.supplierId === supplierFilter)
    ) {
      return false;
    }
    if (statusFilter === 'ALL') return true;
    return classifyOrderCorridorCategory(o.fulfillmentStatus) === statusFilter;
  });

  const corridorMap = new Map<string, LogisticsCorridor>();
  const destMap = new Map<string, DestinationCityNode>();
  const hubStats = new Map<
    string,
    { active: number; issue: number; totalValue: number }
  >();
  const courierMap = new Map<
    string,
    { total: number; transit: number; delivered: number; issue: number }
  >();

  for (const order of filteredOrders) {
    const primaryItem = order.items[0];
    const supplier = primaryItem ? supplierById.get(primaryItem.supplierId) : undefined;
    const supplierId = supplier?.id || primaryItem?.supplierId || 'unknown-supplier';
    const supplierName = supplier?.name || 'Supplier Umum';
    const fromCity = supplier?.city || 'Jakarta Utara';
    const resolvedDest = resolveOrderDestination(order, customerById);
    const toCity = resolvedDest.city;
    const province = resolvedDest.province;

    const fromGeo = getIndonesiaCityCoords(fromCity);
    const toGeo = getIndonesiaCityCoords(toCity);
    const fromPoint = projectIndonesiaCoord(fromGeo.lat, fromGeo.lon);
    const toPoint = projectIndonesiaCoord(toGeo.lat, toGeo.lon);

    const cat = classifyOrderCorridorCategory(order.fulfillmentStatus);
    const corridorKey = `${supplierId}::${toCity.toLowerCase()}`;

    let corridor = corridorMap.get(corridorKey);
    if (!corridor) {
      corridor = {
        id: corridorKey,
        supplierId,
        supplierName,
        fromCity,
        toCity,
        fromPoint,
        toPoint,
        fromIsland: fromGeo.island,
        toIsland: toGeo.island,
        totalOrders: 0,
        totalValue: 0,
        shippedCount: 0,
        queueCount: 0,
        issueCount: 0,
        completedCount: 0,
        dominantCategory: 'COMPLETED',
        orderIds: [],
        couriers: [],
      };
      corridorMap.set(corridorKey, corridor);
    }

    corridor.totalOrders += 1;
    corridor.totalValue += order.totalOrderValue;
    corridor.orderIds.push(order.id);
    if (order.shippingProvider && !corridor.couriers.includes(order.shippingProvider)) {
      corridor.couriers.push(order.shippingProvider);
    }
    if (cat === 'SHIPPED') corridor.shippedCount += 1;
    else if (cat === 'ISSUE') corridor.issueCount += 1;
    else if (cat === 'QUEUE') corridor.queueCount += 1;
    else corridor.completedCount += 1;

    // Destination node aggregation
    const destKey = toCity.toLowerCase();
    let dest = destMap.get(destKey);
    if (!dest) {
      dest = {
        city: toCity,
        province,
        island: toGeo.island,
        point: toPoint,
        totalOrders: 0,
        totalValue: 0,
        shippedCount: 0,
        queueCount: 0,
        issueCount: 0,
        completedCount: 0,
        orderIds: [],
      };
      destMap.set(destKey, dest);
    }
    dest.totalOrders += 1;
    dest.totalValue += order.totalOrderValue;
    dest.orderIds.push(order.id);
    if (cat === 'SHIPPED') dest.shippedCount += 1;
    else if (cat === 'ISSUE') dest.issueCount += 1;
    else if (cat === 'QUEUE') dest.queueCount += 1;
    else dest.completedCount += 1;

    // Hub counts
    const hub = hubStats.get(supplierId) || { active: 0, issue: 0, totalValue: 0 };
    if (cat === 'SHIPPED' || cat === 'QUEUE') hub.active += 1;
    if (cat === 'ISSUE') hub.issue += 1;
    hub.totalValue += order.totalOrderValue;
    hubStats.set(supplierId, hub);

    // Courier breakdown
    const provider = order.shippingProvider || 'Kurir Lainnya';
    const cStat = courierMap.get(provider) || { total: 0, transit: 0, delivered: 0, issue: 0 };
    cStat.total += 1;
    if (cat === 'SHIPPED') cStat.transit += 1;
    else if (cat === 'ISSUE') cStat.issue += 1;
    else if (cat === 'COMPLETED') cStat.delivered += 1;
    courierMap.set(provider, cStat);
  }

  // Finalize dominant category for each corridor (Issue > Shipped > Queue > Completed)
  for (const corridor of corridorMap.values()) {
    if (corridor.issueCount > 0) corridor.dominantCategory = 'ISSUE';
    else if (corridor.shippedCount > 0) corridor.dominantCategory = 'SHIPPED';
    else if (corridor.queueCount > 0) corridor.dominantCategory = 'QUEUE';
    else corridor.dominantCategory = 'COMPLETED';
  }

  const corridors = Array.from(corridorMap.values()).sort(
    (a, b) => b.issueCount - a.issueCount || b.shippedCount - a.shippedCount || b.totalOrders - a.totalOrders
  );

  const destinationNodes = Array.from(destMap.values()).sort(
    (a, b) => b.totalOrders - a.totalOrders || b.totalValue - a.totalValue
  );

  const supplierHubs: SupplierHubNode[] = suppliers.map((s) => {
    const geo = getIndonesiaCityCoords(s.city);
    const point = projectIndonesiaCoord(geo.lat, geo.lon);
    const stats = hubStats.get(s.id) || { active: 0, issue: 0, totalValue: 0 };
    return {
      supplierId: s.id,
      supplierName: s.name,
      city: s.city,
      island: geo.island,
      point,
      avgProcessingHours: s.avgProcessingHours,
      rating: s.rating,
      activeOrdersCount: stats.active,
      issueOrdersCount: stats.issue,
      totalValue: stats.totalValue,
      status: s.status,
    };
  });

  const courierStats: CourierPerformanceSummary[] = Array.from(courierMap.entries())
    .map(([provider, st]) => ({
      provider,
      totalOrders: st.total,
      inTransitCount: st.transit,
      deliveredCount: st.delivered,
      issueCount: st.issue,
      issueRatePercent: st.total > 0 ? Math.round((st.issue / st.total) * 100) : 0,
    }))
    .sort((a, b) => b.totalOrders - a.totalOrders);

  return { corridors, destinationNodes, supplierHubs, courierStats };
}
