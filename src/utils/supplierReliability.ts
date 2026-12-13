import { Order, Product, PurchaseOrder, Shipment, Supplier } from '../types/domain';
import { calculateUnitEconomics } from './businessLogic';

export type SupplierReliabilityGrade = 'S' | 'A' | 'B' | 'C';

export interface SupplierReliabilityReport {
  supplierId: string;
  supplierName: string;
  score: number;
  grade: SupplierReliabilityGrade;
  label: string;
  onTimeRatePercent: number;
  poCompletionRatePercent: number;
  defectAndComplaintRatePercent: number;
  totalPos: number;
  exceptionPos: number;
  deliveredShipments: number;
  summary: string;
}

export interface ProductSupplierComparisonRow {
  supplierId: string;
  supplierName: string;
  city: string;
  isPrimary: boolean;
  purchasePrice: number;
  stockAvailable: number;
  leadTimeHours: number;
  grossProfitPerUnit: number;
  netProfitPerUnit: number;
  netMarginPercent: number;
  reliability: SupplierReliabilityReport;
  isCheapest: boolean;
  isMostReliable: boolean;
  recommendedBadge: 'TERMURAH & PALING ANDAL' | 'TERMURAH' | 'PALING ANDAL' | null;
}

export function evaluateSupplierReliability(params: {
  supplier: Supplier;
  purchaseOrders?: PurchaseOrder[];
  shipments?: Shipment[];
  orders?: Order[];
}): SupplierReliabilityReport {
  const { supplier } = params;
  const supPos = (params.purchaseOrders || []).filter((po) => po.supplierId === supplier.id);
  const supShipments = (params.shipments || []).filter((sh) => sh.supplierId === supplier.id);
  const supOrders = (params.orders || []).filter((o) =>
    o.items.some((i) => i.supplierId === supplier.id)
  );

  const activePos = supPos.filter((po) => po.status !== 'DRAFT');
  const exceptionPos = activePos.filter(
    (po) =>
      po.status === 'REJECTED_BY_SUPPLIER' ||
      po.status === 'DELAYED' ||
      po.status === 'PRICE_CHANGED'
  ).length;
  const rejectedPos = activePos.filter((po) => po.status === 'REJECTED_BY_SUPPLIER').length;
  const delayedPos = activePos.filter((po) => po.status === 'DELAYED').length;

  const poCompletionRatePercent =
    activePos.length > 0
      ? Math.max(0, Math.round(((activePos.length - rejectedPos) / activePos.length) * 100))
      : 100;

  const deliveredShipments = supShipments.filter((sh) => sh.status === 'DELIVERED').length;
  const totalTrackedOperations = Math.max(
    supOrders.length,
    activePos.length,
    supShipments.length,
    5
  );

  const lateEvents = supplier.lateShipmentsCount + delayedPos;
  const onTimeRatePercent = Math.max(
    0,
    Math.min(100, Math.round(((totalTrackedOperations - lateEvents) / totalTrackedOperations) * 100))
  );

  const defectReturns = supOrders.filter(
    (o) =>
      o.fulfillmentStatus === 'RETURNED' &&
      (o.returnReasonCategory === 'PRODUCT_DEFECT' ||
        o.returnReasonCategory === 'SUPPLIER_ERROR')
  ).length;
  const defectEvents = supplier.complaintsCount + defectReturns;
  const defectAndComplaintRatePercent = Math.min(
    100,
    Math.round((defectEvents / totalTrackedOperations) * 1000) / 10
  );

  // Weighted reliability score (0-100):
  // - Rating component (25 pts)
  // - On-time fulfillment (30 pts)
  // - PO acceptance & fulfillment completion (25 pts)
  // - Low complaint/defect & fast processing SLA (20 pts)
  const ratingPts = Math.min(25, Math.max(0, (supplier.rating / 5) * 25));
  const onTimePts = (onTimeRatePercent / 100) * 30;
  const poPts = (poCompletionRatePercent / 100) * 25;
  const slaBonus = supplier.avgProcessingHours <= 12 ? 10 : supplier.avgProcessingHours <= 24 ? 7 : 3;
  const defectPts = Math.max(0, 10 - defectEvents * 2.5);

  const statusPenalty =
    supplier.status === 'BLACKLISTED' ? 35 : supplier.status === 'PAUSED' ? 12 : 0;
  const priceChangePenalty = Math.min(10, (exceptionPos - delayedPos - rejectedPos) * 3);

  const rawScore = Math.round(
    ratingPts + onTimePts + poPts + slaBonus + defectPts - statusPenalty - priceChangePenalty
  );
  const score = Math.max(0, Math.min(100, rawScore));

  const grade: SupplierReliabilityGrade =
    score >= 90 ? 'S' : score >= 78 ? 'A' : score >= 65 ? 'B' : 'C';
  const label =
    grade === 'S'
      ? 'Sangat Andal'
      : grade === 'A'
        ? 'Andal'
        : grade === 'B'
          ? 'Perlu Pantauan'
          : 'Risiko Tinggi';

  const summary = `On-time ${onTimeRatePercent}% · Komplain/Cacat ${defectAndComplaintRatePercent}% · Proses ${supplier.avgProcessingHours}j`;

  return {
    supplierId: supplier.id,
    supplierName: supplier.name,
    score,
    grade,
    label,
    onTimeRatePercent,
    poCompletionRatePercent,
    defectAndComplaintRatePercent,
    totalPos: activePos.length,
    exceptionPos,
    deliveredShipments,
    summary,
  };
}

export function compareSuppliersForProduct(params: {
  product: Product;
  suppliers: Supplier[];
  purchaseOrders?: PurchaseOrder[];
  shipments?: Shipment[];
  orders?: Order[];
}): ProductSupplierComparisonRow[] {
  const { product, suppliers, purchaseOrders, shipments, orders } = params;
  if (!product.supplierLinks || product.supplierLinks.length === 0) return [];

  const rows = product.supplierLinks.map((link) => {
    const sup =
      suppliers.find((s) => s.id === link.supplierId) ||
      ({
        id: link.supplierId,
        businessId: product.businessId,
        code: link.supplierId,
        name: link.supplierId,
        businessName: link.supplierId,
        contactPerson: '-',
        phone: '',
        whatsapp: '',
        email: '',
        address: '',
        city: '-',
        categories: [],
        notes: '',
        status: 'ACTIVE',
        rating: 4.0,
        paymentTerms: '-',
        shippingTerms: '-',
        avgProcessingHours: link.leadTimeHours || 24,
        lateShipmentsCount: 0,
        complaintsCount: 0,
        createdAt: product.createdAt,
      } satisfies Supplier);

    const econ = calculateUnitEconomics({
      sellingPrice: product.sellingPrice,
      purchaseCost: link.purchasePrice,
      marketplaceFeePercent: product.estimatedMarketplaceFeePercent,
      shippingSubsidy: product.estimatedShippingSubsidy,
      adCostPerUnit: product.estimatedAdCostPerUnit,
    });

    const reliability = evaluateSupplierReliability({
      supplier: sup,
      purchaseOrders,
      shipments,
      orders,
    });

    return {
      supplierId: link.supplierId,
      supplierName: sup.name,
      city: sup.city,
      isPrimary: link.isPrimary,
      purchasePrice: link.purchasePrice,
      stockAvailable: link.stockAvailable,
      leadTimeHours: link.leadTimeHours,
      grossProfitPerUnit: Math.round(econ.grossProfitPerUnit),
      netProfitPerUnit: Math.round(econ.estimatedNetProfitPerUnit),
      netMarginPercent: econ.estimatedNetMarginPercent,
      reliability,
      isCheapest: false,
      isMostReliable: false,
      recommendedBadge: null as ProductSupplierComparisonRow['recommendedBadge'],
    };
  });

  const minCost = Math.min(...rows.map((r) => r.purchasePrice));
  const maxRel = Math.max(...rows.map((r) => r.reliability.score));

  return rows.map((r) => {
    const isCheapest = r.purchasePrice === minCost;
    const isMostReliable = r.reliability.score === maxRel;
    const recommendedBadge: ProductSupplierComparisonRow['recommendedBadge'] =
      isCheapest && isMostReliable
        ? 'TERMURAH & PALING ANDAL'
        : isCheapest
          ? 'TERMURAH'
          : isMostReliable
            ? 'PALING ANDAL'
            : null;
    return {
      ...r,
      isCheapest,
      isMostReliable,
      recommendedBadge,
    };
  });
}
