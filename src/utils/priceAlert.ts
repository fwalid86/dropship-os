import { Product, Supplier } from '../types/domain';
import { calculateUnitEconomics } from './businessLogic';

export interface SupplierPriceChangeDetection {
  supplierId: string;
  supplierName: string;
  previousCost: number;
  newCost: number;
  deltaCost: number;
  deltaPercent: number;
  netProfitBefore: number;
  netProfitAfter: number;
  netMarginPercentAfter: number;
  severity: 'NEGATIVE_MARGIN' | 'THIN_MARGIN' | 'PRICE_HIKE' | 'PRICE_DROP';
  alertMessage: string;
}

export function detectSupplierPriceAndMarginChanges(params: {
  previousProduct: Product;
  nextProduct: Product;
  suppliers: Supplier[];
  thinMarginThresholdPercent?: number;
}): SupplierPriceChangeDetection[] {
  const threshold = params.thinMarginThresholdPercent ?? 12;
  const prevLinks = new Map(params.previousProduct.supplierLinks.map((l) => [l.supplierId, l]));
  const supplierMap = new Map(params.suppliers.map((s) => [s.id, s]));
  const detections: SupplierPriceChangeDetection[] = [];

  for (const nextLink of params.nextProduct.supplierLinks) {
    const prevLink = prevLinks.get(nextLink.supplierId);
    if (!prevLink || prevLink.purchasePrice === nextLink.purchasePrice) continue;

    const prevEcon = calculateUnitEconomics({
      sellingPrice: params.previousProduct.sellingPrice,
      purchaseCost: prevLink.purchasePrice,
      marketplaceFeePercent: params.previousProduct.estimatedMarketplaceFeePercent,
      shippingSubsidy: params.previousProduct.estimatedShippingSubsidy,
      adCostPerUnit: params.previousProduct.estimatedAdCostPerUnit,
    });

    const nextEcon = calculateUnitEconomics({
      sellingPrice: params.nextProduct.sellingPrice,
      purchaseCost: nextLink.purchasePrice,
      marketplaceFeePercent: params.nextProduct.estimatedMarketplaceFeePercent,
      shippingSubsidy: params.nextProduct.estimatedShippingSubsidy,
      adCostPerUnit: params.nextProduct.estimatedAdCostPerUnit,
    });

    const deltaCost = nextLink.purchasePrice - prevLink.purchasePrice;
    const deltaPercent =
      prevLink.purchasePrice > 0 ? Math.round((deltaCost / prevLink.purchasePrice) * 1000) / 10 : 0;
    const supplierName = supplierMap.get(nextLink.supplierId)?.name || nextLink.supplierId;

    let severity: SupplierPriceChangeDetection['severity'] =
      deltaCost < 0 ? 'PRICE_DROP' : 'PRICE_HIKE';
    if (deltaCost > 0) {
      if (nextEcon.estimatedNetProfitPerUnit <= 0) {
        severity = 'NEGATIVE_MARGIN';
      } else if (nextEcon.estimatedNetMarginPercent < threshold) {
        severity = 'THIN_MARGIN';
      }
    }

    const alertMessage =
      severity === 'NEGATIVE_MARGIN'
        ? `Harga modal ${supplierName} naik +Rp ${deltaCost.toLocaleString('id-ID')} (+${deltaPercent}%) — margin bersih produk ${params.nextProduct.name} menjadi MINUS (Rp ${nextEcon.estimatedNetProfitPerUnit.toLocaleString('id-ID')}/unit). Segera naikkan harga jual atau alihkan supplier!`
        : severity === 'THIN_MARGIN'
          ? `Harga modal ${supplierName} naik +Rp ${deltaCost.toLocaleString('id-ID')} (+${deltaPercent}%) — margin bersih menipis ke ${nextEcon.estimatedNetMarginPercent.toFixed(1)}%.`
          : deltaCost > 0
            ? `Harga modal ${supplierName} naik +Rp ${deltaCost.toLocaleString('id-ID')} (+${deltaPercent}%). Sisa margin bersih ${nextEcon.estimatedNetMarginPercent.toFixed(1)}%.`
            : `Harga modal ${supplierName} turun Rp ${Math.abs(deltaCost).toLocaleString('id-ID')}.`;

    detections.push({
      supplierId: nextLink.supplierId,
      supplierName,
      previousCost: prevLink.purchasePrice,
      newCost: nextLink.purchasePrice,
      deltaCost,
      deltaPercent,
      netProfitBefore: prevEcon.estimatedNetProfitPerUnit,
      netProfitAfter: nextEcon.estimatedNetProfitPerUnit,
      netMarginPercentAfter: nextEcon.estimatedNetMarginPercent,
      severity,
      alertMessage,
    });
  }

  return detections;
}

export interface ProductMarginHealthSummary {
  status: 'HEALTHY' | 'THIN_MARGIN' | 'NEGATIVE_MARGIN';
  netProfitPerUnit: number;
  netMarginPercent: number;
  summary: string;
}

export function evaluateProductMarginStatus(
  product: Product,
  thinMarginThresholdPercent = 12
): ProductMarginHealthSummary {
  const primaryCost = product.supplierLinks[0]?.purchasePrice ?? 0;
  const econ = calculateUnitEconomics({
    sellingPrice: product.sellingPrice,
    purchaseCost: primaryCost,
    marketplaceFeePercent: product.estimatedMarketplaceFeePercent,
    shippingSubsidy: product.estimatedShippingSubsidy,
    adCostPerUnit: product.estimatedAdCostPerUnit,
  });

  if (econ.estimatedNetProfitPerUnit <= 0) {
    return {
      status: 'NEGATIVE_MARGIN',
      netProfitPerUnit: Math.round(econ.estimatedNetProfitPerUnit),
      netMarginPercent: econ.estimatedNetMarginPercent,
      summary: `Margin minus Rp ${Math.round(econ.estimatedNetProfitPerUnit).toLocaleString('id-ID')}/unit (${econ.estimatedNetMarginPercent.toFixed(1)}%) — naikkan harga jual atau alihkan supplier.`,
    };
  }

  if (econ.estimatedNetMarginPercent < thinMarginThresholdPercent) {
    return {
      status: 'THIN_MARGIN',
      netProfitPerUnit: Math.round(econ.estimatedNetProfitPerUnit),
      netMarginPercent: econ.estimatedNetMarginPercent,
      summary: `Margin tipis ${econ.estimatedNetMarginPercent.toFixed(1)}% (Rp ${Math.round(econ.estimatedNetProfitPerUnit).toLocaleString('id-ID')}/unit).`,
    };
  }

  return {
    status: 'HEALTHY',
    netProfitPerUnit: Math.round(econ.estimatedNetProfitPerUnit),
    netMarginPercent: econ.estimatedNetMarginPercent,
    summary: `Margin sehat ${econ.estimatedNetMarginPercent.toFixed(1)}% (Rp ${Math.round(econ.estimatedNetProfitPerUnit).toLocaleString('id-ID')}/unit).`,
  };
}
