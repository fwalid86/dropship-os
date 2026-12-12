import { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Forward, Send } from 'lucide-react';
import {
  CommunicationPartyType,
  Conversation,
  ConversationMessage,
  Customer,
  Order,
  Supplier,
} from '../../types/domain';
import {
  buildForwardedMessageText,
  buildForwardTargetCandidates,
  getDefaultForwardTargetPartyType,
} from '../../utils/chatForwarding';
import { ORDER_STATUS_META } from '../../utils/formatters';
import { requestConfirm } from '../../stores/useConfirmStore';
import { Button, Modal } from '../ui/Primitives';

interface ForwardMessageModalProps {
  open: boolean;
  onClose: () => void;
  sourceConversation: Conversation | null;
  sourceMessage: ConversationMessage | null;
  suppliers: Supplier[];
  customers: Customer[];
  conversations: Conversation[];
  orders: Order[];
  onForward: (input: {
    sourceConversationId: string;
    sourceMessageId: string;
    targetPartyType: CommunicationPartyType;
    targetPartyId: string;
    targetConversationId?: string;
    editedText?: string;
    operatorNote?: string;
    includeOriginHeader?: boolean;
    orderId?: string;
    openTargetConversation?: boolean;
  }) => Promise<{ ok: boolean; targetConversationId: string }>;
}

export function ForwardMessageModal({
  open,
  onClose,
  sourceConversation,
  sourceMessage,
  suppliers,
  customers,
  conversations,
  orders,
  onForward,
}: ForwardMessageModalProps) {
  const sourcePartyType: CommunicationPartyType = useMemo(() => {
    if (sourceMessage?.sender === 'SUPPLIER') return 'SUPPLIER';
    if (sourceMessage?.sender === 'CUSTOMER') return 'CUSTOMER';
    return sourceConversation?.partyType || 'CUSTOMER';
  }, [sourceMessage, sourceConversation]);

  const sourcePartyName = useMemo(() => {
    if (!sourceMessage || !sourceConversation) return '';
    return sourceMessage.sender === 'AGENT'
      ? `${sourceConversation.customerName} (Admin)`
      : sourceMessage.senderName || sourceConversation.customerName;
  }, [sourceMessage, sourceConversation]);

  const [targetPartyType, setTargetPartyType] = useState<CommunicationPartyType>('SUPPLIER');
  const [targetPartyId, setTargetPartyId] = useState<string>('');
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [operatorNote, setOperatorNote] = useState<string>('');
  const [includeOriginHeader, setIncludeOriginHeader] = useState<boolean>(true);
  const [openTargetConversation, setOpenTargetConversation] = useState<boolean>(true);
  const [editedText, setEditedText] = useState<string>('');
  const [hasCustomEdit, setHasCustomEdit] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!open || !sourceConversation || !sourceMessage) return;
    const defaultTarget = getDefaultForwardTargetPartyType(sourcePartyType);
    const matchedOrder =
      (sourceConversation.relatedOrderId
        ? orders.find((o) => o.id === sourceConversation.relatedOrderId)
        : undefined) ||
      (sourceMessage.relatedOrderNumber
        ? orders.find((o) => o.orderNumber === sourceMessage.relatedOrderNumber)
        : undefined);

    setTargetPartyType(defaultTarget);
    setSelectedOrderId(matchedOrder?.id || '');
    setOperatorNote('');
    setIncludeOriginHeader(true);
    setOpenTargetConversation(true);
    setHasCustomEdit(false);
    setTargetPartyId('');
  }, [open, sourceConversation, sourceMessage, sourcePartyType, orders]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const candidates = useMemo(
    () =>
      buildForwardTargetCandidates({
        targetPartyType,
        suppliers,
        customers,
        conversations,
        activeOrder: selectedOrder,
        excludeConversationId: sourceConversation?.id,
      }),
    [
      targetPartyType,
      suppliers,
      customers,
      conversations,
      selectedOrder,
      sourceConversation?.id,
    ]
  );

  useEffect(() => {
    if (!open) return;
    if (candidates.length === 0) {
      setTargetPartyId('');
      return;
    }
    const stillValid = candidates.some((c) => c.partyId === targetPartyId);
    if (!stillValid) {
      setTargetPartyId(candidates[0].partyId);
    }
  }, [open, candidates, targetPartyId]);

  const generatedPreview = useMemo(() => {
    if (!sourceMessage) return '';
    return buildForwardedMessageText({
      sourcePartyType,
      sourcePartyName,
      originalText: sourceMessage.text,
      orderNumber: selectedOrder?.orderNumber || sourceMessage.relatedOrderNumber,
      operatorNote,
      includeOriginHeader,
    });
  }, [
    sourceMessage,
    sourcePartyType,
    sourcePartyName,
    selectedOrder?.orderNumber,
    operatorNote,
    includeOriginHeader,
  ]);

  useEffect(() => {
    if (!hasCustomEdit) {
      setEditedText(generatedPreview);
    }
  }, [generatedPreview, hasCustomEdit]);

  const selectedCandidate = candidates.find((c) => c.partyId === targetPartyId) || candidates[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceConversation || !sourceMessage || !selectedCandidate || !editedText.trim()) return;
    const payload = {
      sourceConversationId: sourceConversation.id,
      sourceMessageId: sourceMessage.id,
      targetPartyType,
      targetPartyId: selectedCandidate.partyId,
      targetConversationId: selectedCandidate.existingConversationId,
      editedText: editedText.trim(),
      operatorNote: operatorNote.trim() || undefined,
      includeOriginHeader,
      orderId: selectedOrder?.id,
      openTargetConversation,
    };
    const targetLabel = `${selectedCandidate.displayName} (${
      targetPartyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli'
    })`;
    requestConfirm({
      title: 'Teruskan Pesan Sekarang?',
      message: `Pesan akan dikirim dan dicatat ke ruang chat ${targetLabel}.`,
      confirmLabel: 'Ya, Teruskan Pesan',
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const res = await onForward(payload);
          if (res.ok) {
            onClose();
          }
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Teruskan Pesan Antar Pembeli & Supplier"
      subtitle={
        sourceConversation
          ? `Asal chat: ${sourceConversation.customerName} (${
              sourcePartyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli'
            })`
          : undefined
      }
      maxWidth="max-w-lg"
    >
      {sourceMessage && sourceConversation && (
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs" data-testid="forward-message-form">
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Forward className="w-3.5 h-3.5 text-blue-500" />
              <span>Pesan Asli dari {sourcePartyName}</span>
            </div>
            <div className="text-slate-800 dark:text-slate-200 whitespace-pre-line line-clamp-3">
              {sourceMessage.text}
            </div>
          </div>

          <div>
            <div className="font-medium mb-1.5 flex items-center gap-1.5">
              <ArrowRightLeft className="w-3.5 h-3.5 text-blue-500" />
              <span>Arah Penerusan Pesan</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                data-testid="forward-target-supplier"
                variant={targetPartyType === 'SUPPLIER' ? 'primary' : 'secondary'}
                onClick={() => {
                  setTargetPartyType('SUPPLIER');
                  setTargetPartyId('');
                }}
              >
                <span>Teruskan ke Supplier</span>
              </Button>
              <Button
                type="button"
                size="sm"
                data-testid="forward-target-customer"
                variant={targetPartyType === 'CUSTOMER' ? 'primary' : 'secondary'}
                onClick={() => {
                  setTargetPartyType('CUSTOMER');
                  setTargetPartyId('');
                }}
              >
                <span>Teruskan ke Pembeli</span>
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="forward-target-party" className="block font-medium mb-1">
                {targetPartyType === 'SUPPLIER' ? 'Pilih Supplier Tujuan' : 'Pilih Pembeli Tujuan'}
              </label>
              <select
                id="forward-target-party"
                data-testid="forward-target-select"
                value={selectedCandidate?.partyId || ''}
                onChange={(e) => setTargetPartyId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                {candidates.length === 0 ? (
                  <option value="">Belum ada kontak tujuan tersedia</option>
                ) : (
                  candidates.map((cand) => (
                    <option key={cand.partyId} value={cand.partyId}>
                      {cand.isOrderMatch ? '[Sesuai Order] ' : cand.existingConversationId ? '[Chat Ada] ' : ''}
                      {cand.displayName} ({cand.phone || 'Tanpa nomor'})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="forward-order-ref" className="block font-medium mb-1">
                Tautkan Referensi Pesanan
              </label>
              <select
                id="forward-order-ref"
                value={selectedOrderId}
                onChange={(e) => setSelectedOrderId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="">Tanpa referensi pesanan</option>
                {orders.slice(0, 25).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} · {o.customerName} ({ORDER_STATUS_META[o.fulfillmentStatus].label})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="forward-operator-note" className="block font-medium mb-1">
              Catatan Tambahan Operator (Opsional)
            </label>
            <input
              id="forward-operator-note"
              type="text"
              value={operatorNote}
              onChange={(e) => setOperatorNote(e.target.value)}
              placeholder={
                targetPartyType === 'SUPPLIER'
                  ? 'Contoh: Mohon dicek stok & warna sesuai permintaan pembeli ini:'
                  : 'Contoh: Update langsung dari gudang supplier terkait pesanan Kakak:'
              }
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="forward-message-preview" className="font-medium">
                Isi Pesan yang Akan Diteruskan
              </label>
              {hasCustomEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setHasCustomEdit(false);
                    setEditedText(generatedPreview);
                  }}
                  className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Kembalikan ke Format Otomatis
                </button>
              )}
            </div>
            <textarea
              id="forward-message-preview"
              data-testid="forward-message-textarea"
              rows={4}
              value={editedText}
              onChange={(e) => {
                setHasCustomEdit(true);
                setEditedText(e.target.value);
              }}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 leading-relaxed"
            />
          </div>

          <div className="space-y-1.5 pt-1 text-[11px] text-slate-600 dark:text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer mr-4">
              <input
                type="checkbox"
                checked={includeOriginHeader}
                onChange={(e) => setIncludeOriginHeader(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Sertakan label sumber ([Diteruskan dari ...])</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={openTargetConversation}
                onChange={(e) => setOpenTargetConversation(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Buka chat tujuan setelah pesan diteruskan</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              data-testid="submit-forward-message"
              disabled={submitting || !selectedCandidate || !editedText.trim()}
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Meneruskan...' : 'Teruskan Pesan'}</span>
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
