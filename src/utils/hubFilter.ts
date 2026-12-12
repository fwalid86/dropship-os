import {
  FinanceTransaction,
  Order,
  Product,
  PurchaseOrder,
  Shipment,
  Supplier,
} from '../types/domain';

export const ALL_HUBS_VALUE = 'ALL';

export function isAllHubsFilter(supplierId: string): boolean {
  return !supplierId || supplierId === ALL_HUBS_VALUE;
}

export function orderBelongsToHub(order: Order, supplierId: string): boolean {
  if (isAllHubsFilter(supplierId)) return true;
  return order.items.some((item) => item.supplierId === supplierId);
}

export function productBelongsToHub(product: Product, supplierId: string): boolean {
  if (isAllHubsFilter(supplierId)) return true;
  return product.supplierLinks.some((link) => link.supplierId === supplierId);
}

export function poBelongsToHub(po: PurchaseOrder, supplierId: string): boolean {
  if (isAllHubsFilter(supplierId)) return true;
  return po.supplierId === supplierId;
}

export function shipmentBelongsToHub(shipment: Shipment, supplierId: string): boolean {
  if (isAllHubsFilter(supplierId)) return true;
  return shipment.supplierId === supplierId;
}

export function filterOrdersByHub(orders: Order[], supplierId: string): Order[] {
  if (isAllHubsFilter(supplierId)) return orders;
  return orders.filter((order) => orderBelongsToHub(order, supplierId));
}

export function filterProductsByHub(products: Product[], supplierId: string): Product[] {
  if (isAllHubsFilter(supplierId)) return products;
  return products.filter((product) => productBelongsToHub(product, supplierId));
}

export function filterPurchaseOrdersByHub(
  purchaseOrders: PurchaseOrder[],
  supplierId: string
): PurchaseOrder[] {
  if (isAllHubsFilter(supplierId)) return purchaseOrders;
  return purchaseOrders.filter((po) => poBelongsToHub(po, supplierId));
}

export function filterShipmentsByHub(shipments: Shipment[], supplierId: string): Shipment[] {
  if (isAllHubsFilter(supplierId)) return shipments;
  return shipments.filter((shipment) => shipmentBelongsToHub(shipment, supplierId));
}

export function filterTransactionsByHub(
  transactions: FinanceTransaction[],
  orders: Order[],
  purchaseOrders: PurchaseOrder[],
  supplierId: string
): FinanceTransaction[] {
  if (isAllHubsFilter(supplierId)) return transactions;
  const hubOrderIds = new Set(filterOrdersByHub(orders, supplierId).map((o) => o.id));
  const hubPoIds = new Set(filterPurchaseOrdersByHub(purchaseOrders, supplierId).map((p) => p.id));

  return transactions.filter((tx) => {
    if (tx.relatedOrderId && hubOrderIds.has(tx.relatedOrderId)) return true;
    if (tx.relatedPoId && hubPoIds.has(tx.relatedPoId)) return true;
    return false;
  });
}

export interface HubFilterOption {
  id: string;
  name: string;
  city: string;
  status: Supplier['status'];
  activeOrderCount: number;
}

export function buildHubFilterOptions(
  suppliers: Supplier[],
  orders: Order[]
): HubFilterOption[] {
  const activeCounts = new Map<string, number>();
  for (const order of orders) {
    if (order.fulfillmentStatus === 'CANCELLED' || order.fulfillmentStatus === 'REFUNDED') {
      continue;
    }
    const seenSuppliers = new Set<string>();
    for (const item of order.items) {
      if (!seenSuppliers.has(item.supplierId)) {
        seenSuppliers.add(item.supplierId);
        activeCounts.set(item.supplierId, (activeCounts.get(item.supplierId) || 0) + 1);
      }
    }
  }

  return suppliers.map((s) => ({
    id: s.id,
    name: s.name,
    city: s.city,
    status: s.status,
    activeOrderCount: activeCounts.get(s.id) || 0,
  }));
}

export function extractUniqueHubCities(suppliers: Supplier[]): string[] {
  const seen = new Set<string>();
  const cities: string[] = [];
  for (const s of suppliers) {
    const city = s.city.trim();
    if (city && !seen.has(city)) {
      seen.add(city);
      cities.push(city);
    }
  }
  return cities.sort((a, b) => a.localeCompare(b, 'id'));
}
