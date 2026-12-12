import type {
  CommunicationPartyType,
  Conversation,
  Customer,
  Order,
  Supplier,
} from '../types/domain';

export interface ForwardTargetCandidate {
  partyType: CommunicationPartyType;
  partyId: string;
  displayName: string;
  subtitle: string;
  phone: string;
  existingConversationId?: string;
  isOrderMatch: boolean;
}

export function getDefaultForwardTargetPartyType(
  sourcePartyType: CommunicationPartyType
): CommunicationPartyType {
  return sourcePartyType === 'SUPPLIER' ? 'CUSTOMER' : 'SUPPLIER';
}

export function buildForwardedMessageText(params: {
  sourcePartyType: CommunicationPartyType;
  sourcePartyName: string;
  originalText: string;
  orderNumber?: string;
  operatorNote?: string;
  includeOriginHeader?: boolean;
}): string {
  const {
    sourcePartyType,
    sourcePartyName,
    originalText,
    orderNumber,
    operatorNote,
    includeOriginHeader = true,
  } = params;

  const trimmedOriginal = originalText.trim();
  const trimmedNote = (operatorNote || '').trim();
  const partyLabel = sourcePartyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli';
  const refSuffix = orderNumber ? ` | Ref: ${orderNumber}` : '';
  const originLine = includeOriginHeader
    ? `[Diteruskan dari ${partyLabel} · ${sourcePartyName}${refSuffix}]`
    : orderNumber
      ? `[Ref: ${orderNumber}]`
      : '';

  const parts: string[] = [];
  if (trimmedNote) parts.push(trimmedNote);
  if (originLine) parts.push(originLine);
  if (trimmedOriginal) parts.push(trimmedOriginal);

  return parts.join('\n\n');
}

export function buildForwardTargetCandidates(params: {
  targetPartyType: CommunicationPartyType;
  suppliers: Supplier[];
  customers: Customer[];
  conversations: Conversation[];
  activeOrder?: Order | null;
  excludeConversationId?: string;
}): ForwardTargetCandidate[] {
  const {
    targetPartyType,
    suppliers,
    customers,
    conversations,
    activeOrder,
    excludeConversationId,
  } = params;

  const orderSupplierIds = new Set(
    (activeOrder?.items || []).map((i) => i.supplierId).filter(Boolean)
  );
  const orderCustomerId = activeOrder?.customerId || '';

  const existingByPartyKey = new Map<string, Conversation>();
  for (const conv of conversations) {
    if (conv.id === excludeConversationId) continue;
    const pType: CommunicationPartyType = conv.partyType || 'CUSTOMER';
    if (pType !== targetPartyType) continue;
    const pId = pType === 'SUPPLIER' ? conv.supplierId : conv.customerId;
    if (pId && !existingByPartyKey.has(pId)) {
      existingByPartyKey.set(pId, conv);
    }
  }

  const candidates: ForwardTargetCandidate[] = [];

  if (targetPartyType === 'SUPPLIER') {
    for (const sup of suppliers) {
      if (sup.status === 'BLACKLISTED') continue;
      const existing = existingByPartyKey.get(sup.id);
      candidates.push({
        partyType: 'SUPPLIER',
        partyId: sup.id,
        displayName: `${sup.name} (${sup.contactPerson})`,
        subtitle: `${sup.city} · SLA ${sup.avgProcessingHours} jam`,
        phone: sup.whatsapp || sup.phone,
        existingConversationId: existing?.id,
        isOrderMatch: orderSupplierIds.has(sup.id),
      });
    }
  } else {
    for (const cust of customers) {
      const existing = existingByPartyKey.get(cust.id);
      candidates.push({
        partyType: 'CUSTOMER',
        partyId: cust.id,
        displayName: cust.name,
        subtitle: `${cust.city} · ${cust.segment}`,
        phone: cust.whatsapp || cust.phone,
        existingConversationId: existing?.id,
        isOrderMatch: orderCustomerId === cust.id,
      });
    }
  }

  // Also include any conversation-only target not tied to master entity
  for (const conv of conversations) {
    if (conv.id === excludeConversationId) continue;
    const pType: CommunicationPartyType = conv.partyType || 'CUSTOMER';
    if (pType !== targetPartyType) continue;
    const pId = pType === 'SUPPLIER' ? conv.supplierId : conv.customerId;
    if (pId && candidates.some((c) => c.partyId === pId)) continue;

    candidates.push({
      partyType: targetPartyType,
      partyId: pId || conv.id,
      displayName: conv.customerName,
      subtitle: `${conv.channel} · ${conv.label}`,
      phone: conv.phone || '',
      existingConversationId: conv.id,
      isOrderMatch: Boolean(activeOrder && conv.relatedOrderId === activeOrder.id),
    });
  }

  return candidates.sort((a, b) => {
    if (a.isOrderMatch !== b.isOrderMatch) return a.isOrderMatch ? -1 : 1;
    if (Boolean(a.existingConversationId) !== Boolean(b.existingConversationId)) {
      return a.existingConversationId ? -1 : 1;
    }
    return a.displayName.localeCompare(b.displayName, 'id');
  });
}
