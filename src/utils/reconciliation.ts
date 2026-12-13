import {
  BankMutationSource,
  MutationReconciliationMatch,
  Order,
  ParsedBankMutationLine,
} from '../types/domain';

function parseAmount(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/Rp\.?/gi, '').replace(/\s+/g, '').trim();
  if (!cleaned) return 0;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    const n = Number(cleaned.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n) : 0;
  }
  const n = Number(cleaned.replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function detectMutationSource(text: string): BankMutationSource {
  const lower = text.toLowerCase();
  if (lower.includes('shopee')) return 'SHOPEE_ESCROW';
  if (lower.includes('tokopedia')) return 'TOKOPEDIA_ESCROW';
  if (lower.includes('tiktok')) return 'TIKTOK_ESCROW';
  if (lower.includes('mandiri')) return 'MANDIRI';
  if (lower.includes('bri')) return 'BRI';
  if (lower.includes('bca')) return 'BCA';
  return 'GENERIC_CSV';
}

export function parseBankAndEscrowStatement(
  rawCsv: string,
  defaultSource: BankMutationSource = 'BCA'
): ParsedBankMutationLine[] {
  const lines = rawCsv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const parsed: ParsedBankMutationLine[] = [];
  lines.forEach((line, idx) => {
    const lower = line.toLowerCase();
    // Skip obvious headers
    if (
      idx === 0 &&
      (lower.includes('tanggal') || lower.includes('keterangan') || lower.includes('nominal') || lower.includes('amount'))
    ) {
      return;
    }

    const sep = line.includes(';') ? ';' : ',';
    const cols = line.split(sep).map((c) => c.replace(/^"|"$/g, '').trim());
    if (cols.length < 2) return;

    // Supported columns:
    // 2 cols: Description, Amount
    // 3+ cols: Date, Description, Amount, [MarketplaceFeeDeducted]
    let date = new Date().toISOString().slice(0, 10);
    let description = '';
    let amount = 0;
    let feeDeducted = 0;

    if (cols.length === 2) {
      description = cols[0];
      amount = parseAmount(cols[1]);
    } else {
      date = cols[0] || date;
      description = cols[1] || '';
      amount = parseAmount(cols[2]);
      if (cols[3]) {
        feeDeducted = Math.max(0, parseAmount(cols[3]));
      }
    }

    if (amount <= 0) return;

    const orderRefMatch = description.toUpperCase().match(/\b(ORD-[A-Z0-9-]+)\b/);
    const detectedSrc =
      defaultSource !== 'GENERIC_CSV' ? defaultSource : detectMutationSource(description);

    parsed.push({
      id: `mut-${idx + 1}-${Math.abs(amount)}`,
      date,
      description,
      amount,
      grossAmount: feeDeducted > 0 ? amount + feeDeducted : undefined,
      marketplaceFeeDeducted: feeDeducted > 0 ? feeDeducted : undefined,
      source: detectedSrc,
      orderNumberHint: orderRefMatch ? orderRefMatch[1] : undefined,
    });
  });

  return parsed;
}

export function matchBankMutationsToOrders(
  mutations: ParsedBankMutationLine[],
  orders: Order[]
): MutationReconciliationMatch[] {
  const candidateOrders = orders.filter(
    (o) =>
      o.fulfillmentStatus !== 'CANCELLED' &&
      o.fulfillmentStatus !== 'REFUNDED' &&
      (o.paymentStatus !== 'PAID' ||
        o.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' ||
        o.settlementStatus === 'SETTLEMENT_PENDING' ||
        o.settlementStatus === 'IN_TRANSIT')
  );

  const usedOrderIds = new Set<string>();
  const matches: MutationReconciliationMatch[] = [];

  for (const mut of mutations) {
    // 1) Exact Order Number reference match
    if (mut.orderNumberHint) {
      const refOrder = candidateOrders.find(
        (o) =>
          !usedOrderIds.has(o.id) &&
          o.orderNumber.toUpperCase() === mut.orderNumberHint?.toUpperCase()
      );
      if (refOrder) {
        usedOrderIds.add(refOrder.id);
        const expected = refOrder.totalOrderValue;
        const feeVariance =
          typeof mut.marketplaceFeeDeducted === 'number' && mut.marketplaceFeeDeducted > 0
            ? mut.marketplaceFeeDeducted
            : Math.max(0, expected - mut.amount);
        matches.push({
          mutationId: mut.id,
          mutationDate: mut.date,
          mutationDescription: mut.description,
          mutationSource: mut.source,
          receivedAmount: mut.amount,
          marketplaceFeeVariance: feeVariance,
          orderId: refOrder.id,
          orderNumber: refOrder.orderNumber,
          customerName: refOrder.customerName,
          expectedAmount: expected,
          confidence: 'EXACT_REF',
        });
        continue;
      }
    }

    // 2) Exact amount match (prefer CLAIMED_PENDING_ADMIN first)
    const prioritized = [...candidateOrders]
      .filter((o) => !usedOrderIds.has(o.id))
      .sort((a, b) => {
        const ac = a.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' ? 0 : 1;
        const bc = b.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' ? 0 : 1;
        return ac - bc;
      });

    const exactAmountOrder = prioritized.find((o) => o.totalOrderValue === mut.amount);
    if (exactAmountOrder) {
      usedOrderIds.add(exactAmountOrder.id);
      matches.push({
        mutationId: mut.id,
        mutationDate: mut.date,
        mutationDescription: mut.description,
        mutationSource: mut.source,
        receivedAmount: mut.amount,
        marketplaceFeeVariance: mut.marketplaceFeeDeducted || 0,
        orderId: exactAmountOrder.id,
        orderNumber: exactAmountOrder.orderNumber,
        customerName: exactAmountOrder.customerName,
        expectedAmount: exactAmountOrder.totalOrderValue,
        confidence: 'EXACT_AMOUNT',
      });
      continue;
    }

    // 3) Near amount match within typical 1-12% marketplace escrow admin fee deduction
    if (
      mut.source === 'SHOPEE_ESCROW' ||
      mut.source === 'TOKOPEDIA_ESCROW' ||
      mut.source === 'TIKTOK_ESCROW'
    ) {
      const nearOrder = prioritized.find((o) => {
        const diff = o.totalOrderValue - mut.amount;
        return diff > 0 && diff <= Math.round(o.totalOrderValue * 0.14);
      });
      if (nearOrder) {
        usedOrderIds.add(nearOrder.id);
        const variance = Math.max(0, nearOrder.totalOrderValue - mut.amount);
        matches.push({
          mutationId: mut.id,
          mutationDate: mut.date,
          mutationDescription: mut.description,
          mutationSource: mut.source,
          receivedAmount: mut.amount,
          marketplaceFeeVariance: mut.marketplaceFeeDeducted || variance,
          orderId: nearOrder.id,
          orderNumber: nearOrder.orderNumber,
          customerName: nearOrder.customerName,
          expectedAmount: nearOrder.totalOrderValue,
          confidence: 'NEAR_AMOUNT',
        });
      }
    }
  }

  return matches;
}

export function calculateRtsLossSummary(params: {
  returnShippingFee: number;
  damagedCogsLoss: number;
  refundAmount: number;
}): {
  returnShippingFee: number;
  damagedCogsLoss: number;
  refundAmount: number;
  totalCashLoss: number;
} {
  const returnShippingFee = Math.max(0, Math.round(params.returnShippingFee || 0));
  const damagedCogsLoss = Math.max(0, Math.round(params.damagedCogsLoss || 0));
  const refundAmount = Math.max(0, Math.round(params.refundAmount || 0));
  return {
    returnShippingFee,
    damagedCogsLoss,
    refundAmount,
    totalCashLoss: returnShippingFee + damagedCogsLoss + refundAmount,
  };
}
