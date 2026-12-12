import { CreateOrderLineInput, Order, Product, PurchaseOrder, Supplier } from '../types/domain';

export interface MultiSkuCartPreviewItem {
  productId: string;
  productName: string;
  variantId: string;
  variantName: string;
  sku: string;
  supplierId: string;
  supplierName: string;
  quantity: number;
  unitSellingPrice: number;
  unitPurchaseCost: number;
  lineSubtotal: number;
  lineCogs: number;
  lineWeightGrams: number;
}

export interface MultiSkuSupplierSplitGroup {
  supplierId: string;
  supplierName: string;
  supplierCity: string;
  itemsCount: number;
  totalQty: number;
  expectedPoCost: number;
  items: MultiSkuCartPreviewItem[];
}

export interface MultiSkuCartPreview {
  items: MultiSkuCartPreviewItem[];
  supplierGroups: MultiSkuSupplierSplitGroup[];
  willAutoSplitPo: boolean;
  subtotal: number;
  totalCogs: number;
  totalWeightGrams: number;
  estimatedMarginBeforeAds: number;
}

export function buildMultiSkuCartPreview(params: {
  lines: CreateOrderLineInput[];
  products: Product[];
  suppliers: Supplier[];
}): MultiSkuCartPreview {
  const productMap = new Map(params.products.map((p) => [p.id, p]));
  const supplierMap = new Map(params.suppliers.map((s) => [s.id, s]));

  const resolvedItems: MultiSkuCartPreviewItem[] = [];

  for (const line of params.lines) {
    const product = productMap.get(line.productId);
    if (!product) continue;
    const variant = product.variants.find((v) => v.id === line.variantId) || product.variants[0];
    if (!variant) continue;
    const link =
      product.supplierLinks.find((l) => l.supplierId === line.supplierId) ||
      product.supplierLinks.find((l) => l.isPrimary) ||
      product.supplierLinks[0];
    const supplierId = line.supplierId || link?.supplierId || '';
    const supplier = supplierMap.get(supplierId);
    const qty = Math.max(1, Math.floor(line.quantity || 1));
    const unitSellingPrice =
      typeof line.customSellingPrice === 'number' && line.customSellingPrice > 0
        ? line.customSellingPrice
        : variant.sellingPrice || product.sellingPrice;
    const unitPurchaseCost = link?.purchasePrice ?? variant.supplierCost;
    const unitWeight = product.weightGrams > 0 ? product.weightGrams : 350;

    resolvedItems.push({
      productId: product.id,
      productName: product.name,
      variantId: variant.id,
      variantName: variant.name,
      sku: variant.sku || product.sku,
      supplierId,
      supplierName: supplier?.name || 'Supplier Utama',
      quantity: qty,
      unitSellingPrice,
      unitPurchaseCost,
      lineSubtotal: unitSellingPrice * qty,
      lineCogs: unitPurchaseCost * qty,
      lineWeightGrams: unitWeight * qty,
    });
  }

  const groupMap = new Map<string, MultiSkuSupplierSplitGroup>();
  for (const item of resolvedItems) {
    if (!item.supplierId) continue;
    const sup = supplierMap.get(item.supplierId);
    const existing = groupMap.get(item.supplierId);
    if (existing) {
      existing.items.push(item);
      existing.itemsCount += 1;
      existing.totalQty += item.quantity;
      existing.expectedPoCost += item.lineCogs;
    } else {
      groupMap.set(item.supplierId, {
        supplierId: item.supplierId,
        supplierName: sup?.name || item.supplierName,
        supplierCity: sup?.city || 'Jakarta',
        itemsCount: 1,
        totalQty: item.quantity,
        expectedPoCost: item.lineCogs,
        items: [item],
      });
    }
  }

  const supplierGroups = Array.from(groupMap.values());
  const subtotal = resolvedItems.reduce((s, i) => s + i.lineSubtotal, 0);
  const totalCogs = resolvedItems.reduce((s, i) => s + i.lineCogs, 0);
  const totalWeightGrams = Math.max(200, resolvedItems.reduce((s, i) => s + i.lineWeightGrams, 0));

  return {
    items: resolvedItems,
    supplierGroups,
    willAutoSplitPo: supplierGroups.length > 1,
    subtotal,
    totalCogs,
    totalWeightGrams,
    estimatedMarginBeforeAds: subtotal - totalCogs,
  };
}

export function getOrderDistinctSupplierIds(order: Order): string[] {
  const ids = new Set<string>();
  for (const item of order.items) {
    if (item.supplierId) ids.add(item.supplierId);
  }
  return Array.from(ids);
}

export function getOrderPendingSupplierIdsForPo(
  order: Order,
  purchaseOrders: PurchaseOrder[]
): string[] {
  const coveredSuppliers = new Set<string>();
  for (const po of purchaseOrders) {
    if (po.items.some((i) => i.orderId === order.id)) {
      coveredSuppliers.add(po.supplierId);
    }
  }
  return getOrderDistinctSupplierIds(order).filter((sid) => !coveredSuppliers.has(sid));
}

export function hasAllSuppliersCoveredByPo(
  order: Order,
  purchaseOrders: PurchaseOrder[]
): boolean {
  const required = getOrderDistinctSupplierIds(order);
  if (required.length === 0) return false;
  return getOrderPendingSupplierIdsForPo(order, purchaseOrders).length === 0;
}
