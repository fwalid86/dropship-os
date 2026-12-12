import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, MessageCircle, Send } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { requestConfirm } from '../../stores/useConfirmStore';
import {
  CommunicationPartyType,
  Customer,
  Order,
  PurchaseOrder,
  Supplier,
  WaIntentCategory,
  WhatsAppProviderId,
} from '../../types/domain';
import {
  buildBuyerInvoiceMessage,
  buildBuyerOrderStatusMessage,
  buildBuyerStockStatusMessage,
  buildSupplierPoDispatchMessage,
  buildSupplierProcessStatusMessage,
  buildSupplierStockInquiryMessage,
  buildSupplierStockSyncMessage,
  buildWhatsAppCloudTemplatePayload,
  DEFAULT_COMMUNICATION_CONFIG,
  normalizeIndonesianPhone,
  WA_INTENT_OPTIONS,
} from '../../utils/communicationTemplates';
import { formatIDR } from '../../utils/formatters';
import { Button, Modal } from '../ui/Primitives';

export interface WhatsAppQuickLaunchContext {
  partyType: CommunicationPartyType;
  partyId: string;
  partyName: string;
  phone: string;
  intent: WaIntentCategory;
  orderId?: string;
  poId?: string;
  initialMessage?: string;
  markWaVerification?: 'COD_CONFIRM' | 'SUPPLIER_STOCK';
}

interface WhatsAppQuickModalProps {
  open: boolean;
  onClose: () => void;
  context: WhatsAppQuickLaunchContext | null;
}

export function WhatsAppQuickModal({
  open,
  onClose,
  context,
}: WhatsAppQuickModalProps) {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const businesses = useAppStore((s) => s.businesses);
  const orders = useAppStore((s) => s.orders);
  const customers = useAppStore((s) => s.customers);
  const suppliers = useAppStore((s) => s.suppliers);
  const products = useAppStore((s) => s.products);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const communicationConfig =
    useAppStore((s) => s.communicationConfig) || DEFAULT_COMMUNICATION_CONFIG;
  const sendCommunicationMessage = useAppStore((s) => s.sendCommunicationMessage);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const activeBiz = businesses.find((b) => b.id === activeBusinessId) || businesses[0];
  const businessName = activeBiz?.name || 'Nusantara Living Co.';

  const [intent, setIntent] = useState<WaIntentCategory>('UMUM');
  const [provider, setProvider] = useState<WhatsAppProviderId>(
    communicationConfig.activeWhatsappProvider || 'fonnte'
  );
  const [phone, setPhone] = useState('');
  const [messageText, setMessageText] = useState('');
  const [stockNote, setStockNote] = useState('Ready Stok & Siap Kirim');
  const [markVerifiedAfterSend, setMarkVerifiedAfterSend] = useState(false);
  const [sending, setSending] = useState(false);

  const order: Order | undefined = useMemo(
    () => (context?.orderId ? orders.find((o) => o.id === context.orderId) : undefined),
    [orders, context?.orderId]
  );

  const po: PurchaseOrder | undefined = useMemo(
    () => (context?.poId ? purchaseOrders.find((p) => p.id === context.poId) : undefined),
    [purchaseOrders, context?.poId]
  );

  const customer: Customer | undefined = useMemo(
    () =>
      context?.partyType === 'CUSTOMER'
        ? customers.find((c) => c.id === context.partyId)
        : order
          ? customers.find((c) => c.id === order.customerId)
          : undefined,
    [customers, context, order]
  );

  const supplier: Supplier | undefined = useMemo(
    () =>
      context?.partyType === 'SUPPLIER'
        ? suppliers.find((s) => s.id === context.partyId)
        : order?.items[0]?.supplierId
          ? suppliers.find((s) => s.id === order.items[0].supplierId)
          : undefined,
    [suppliers, context, order]
  );

  const product = useMemo(() => {
    const prodId = order?.items[0]?.productId || products.find((p) => p.businessId === activeBusinessId)?.id;
    return products.find((p) => p.id === prodId);
  }, [products, order, activeBusinessId]);

  const buildDraftForIntent = (targetIntent: WaIntentCategory, stockStatusLabel: string): string => {
    if (!context) return '';
    if (targetIntent === 'KIRIM_INVOICE' && order) {
      return buildBuyerInvoiceMessage({ businessName, order, customer });
    }
    if (targetIntent === 'KIRIM_STATUS_PESANAN' && order) {
      return buildBuyerOrderStatusMessage({ businessName, order });
    }
    if (targetIntent === 'KIRIM_STATUS_STOK') {
      if (context.partyType === 'SUPPLIER' && supplier) {
        return buildSupplierStockSyncMessage({
          businessName,
          supplier,
          product,
        });
      }
      return buildBuyerStockStatusMessage({
        businessName,
        customerName: context.partyName,
        product,
        order,
      });
    }
    if (targetIntent === 'TANYA_STOK' && supplier) {
      return buildSupplierStockInquiryMessage({
        businessName,
        supplier,
        order,
        product,
      });
    }
    if (
      (targetIntent === 'TANYA_STATUS_PROSES' || targetIntent === 'MINTA_RESI') &&
      supplier
    ) {
      const base = buildSupplierProcessStatusMessage({
        businessName,
        supplier,
        order,
        po,
      });
      return targetIntent === 'MINTA_RESI'
        ? `${base}\n\nMohon balas dengan nomor resi kurir ${order?.shippingProvider || ''} apabila paket sudah di-pickup.`
        : base;
    }
    if (targetIntent === 'KIRIM_PO' && supplier) {
      if (po) {
        return buildSupplierPoDispatchMessage({ businessName, supplier, po, orders });
      }
      if (order) {
        return `Halo ${supplier.contactPerson || supplier.name}, mohon diproses pesanan dropship ${order.orderNumber} (${order.items
          .map((i) => `${i.productName} x${i.quantity}`)
          .join(', ')}) tujuan ${order.customerName} - ${order.shippingAddress} via ${order.shippingProvider}. Pengirim atas nama ${businessName}. Terima kasih.`;
      }
    }
    if (targetIntent === 'KONFIRMASI_COD' && order) {
      return `Halo Kak ${order.customerName}, kami dari ${businessName} ingin mengonfirmasi pesanan COD ${order.orderNumber} senilai ${formatIDR(
        order.totalOrderValue
      )} tujuan ${order.shippingAddress} via ${order.shippingProvider}. Mohon balas "SIAP TERIMA" beserta patokan rumah agar paket segera kami proses ya kak.`;
    }
    if (targetIntent === 'MINTA_BUKTI_BAYAR' && order) {
      return `Halo Kak ${order.customerName}, pesanan ${order.orderNumber} senilai ${formatIDR(
        order.totalOrderValue
      )} masih menunggu verifikasi pembayaran. Mohon kirimkan bukti transfer pada chat ini agar pesanan segera kami lanjutkan ke gudang ya kak.`;
    }
    return context.initialMessage || `Halo ${context.partyName}, kami dari tim operasional ${businessName} ingin mengonfirmasi ${stockStatusLabel}.`;
  };

  useEffect(() => {
    if (!open || !context) return;
    setIntent(context.intent);
    setProvider(communicationConfig.activeWhatsappProvider || 'fonnte');
    setPhone(
      normalizeIndonesianPhone(context.phone, communicationConfig.defaultCountryCode || '62')
    );
    setMarkVerifiedAfterSend(Boolean(context.markWaVerification));
    setMessageText(context.initialMessage || buildDraftForIntent(context.intent, stockNote));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, context]);

  const intentOptions = useMemo(() => {
    if (!context) return WA_INTENT_OPTIONS;
    return WA_INTENT_OPTIONS.filter(
      (opt) => opt.party === context.partyType || opt.party === 'BOTH'
    );
  }, [context]);

  const cloudPreview = useMemo(() => {
    if (!context) return null;
    const params = [
      context.partyName,
      order?.orderNumber || po?.poNumber || '-',
      order ? formatIDR(order.totalOrderValue) : stockNote,
    ];
    const payload = buildWhatsAppCloudTemplatePayload({
      recipientPhone: phone,
      intent,
      config: communicationConfig,
      parameters: params,
    });
    const tpl = payload.template as
      | { name?: string; language?: { code?: string } }
      | undefined;
    return {
      templateName: tpl?.name || 'dropship_operational_update',
      languageCode: tpl?.language?.code || 'id',
      variables: params,
    };
  }, [context, phone, intent, communicationConfig, order, po, stockNote]);

  if (!context) return null;

  const isSupplierStockInquiry =
    Boolean(order) &&
    context.partyType === 'SUPPLIER' &&
    intent === 'TANYA_STOK';

  const canMarkCodConfirm =
    Boolean(order) &&
    context.partyType === 'CUSTOMER' &&
    order?.paymentMethod === 'COD' &&
    intent === 'KONFIRMASI_COD';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedText = messageText.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedText || !trimmedPhone) return;
    const providerLabel = provider === 'fonnte' ? 'Fonnte WA Gateway' : 'WhatsApp Cloud API';
    requestConfirm({
      title: `Kirim Pesan WhatsApp ke ${context.partyName}?`,
      message: `Pesan akan dikirim ke nomor ${trimmedPhone} melalui ${providerLabel} dan dicatat ke log komunikasi.`,
      confirmLabel: 'Ya, Kirim Pesan',
      onConfirm: async () => {
        setSending(true);
        try {
          await sendCommunicationMessage({
            partyType: context.partyType,
            partyId: context.partyId,
            partyName: context.partyName,
            phone: trimmedPhone,
            intent,
            text: trimmedText,
            channel: 'whatsapp',
            provider,
            orderId: context.orderId,
            poId: context.poId,
            templateName: cloudPreview?.templateName,
            templateVariables: cloudPreview?.variables,
            markWaVerification:
              markVerifiedAfterSend && canMarkCodConfirm ? 'COD_CONFIRM' : undefined,
          });
          onClose();
        } finally {
          setSending(false);
        }
      },
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Kirim WhatsApp ke ${context.partyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli'}`}
      subtitle={`${context.partyName}${order ? ` · ${order.orderNumber}` : ''}${po ? ` · ${po.poNumber}` : ''}`}
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs" data-testid="wa-quick-modal">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="wa-modal-intent" className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              Keperluan Pesan
            </label>
            <select
              id="wa-modal-intent"
              value={intent}
              onChange={(e) => {
                const nextIntent = e.target.value as WaIntentCategory;
                setIntent(nextIntent);
                setMessageText(buildDraftForIntent(nextIntent, stockNote));
              }}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {intentOptions.map((opt) => (
                <option key={opt.intent} value={opt.intent}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="wa-modal-provider" className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              Provider Gateway
            </label>
            <select
              id="wa-modal-provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as WhatsAppProviderId)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              <option value="fonnte">Fonnte WA Gateway (Aktif)</option>
              <option value="whatsapp_cloud_api">WhatsApp Business Cloud API (Meta Ready)</option>
            </select>
          </div>

          <div>
            <label htmlFor="wa-modal-phone" className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              Nomor WhatsApp (62...)
            </label>
            <input
              id="wa-modal-phone"
              type="text"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="62812xxxxxxxx"
              className="w-full px-2.5 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
        </div>

        {intent === 'KIRIM_STATUS_STOK' && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500">Isi cepat status stok:</span>
            {['Ready Stok & Siap Kirim', 'Stok Terbatas (Sisa < 5)', 'Pre-Order 2 Hari Kerja', 'Stok Kosong Sementara'].map(
              (lbl) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => {
                    setStockNote(lbl);
                    setMessageText(buildDraftForIntent('KIRIM_STATUS_STOK', lbl));
                  }}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-blue-500 cursor-pointer whitespace-nowrap"
                >
                  {lbl}
                </button>
              )
            )}
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="wa-modal-text" className="font-medium text-slate-600 dark:text-slate-300">
              Isi Pesan WhatsApp
            </label>
            <button
              type="button"
              onClick={() => setMessageText(buildDraftForIntent(intent, stockNote))}
              className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Muat Ulang Template
            </button>
          </div>
          <textarea
            id="wa-modal-text"
            rows={7}
            required
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            className="w-full p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 leading-relaxed"
          />
        </div>

        {provider === 'whatsapp_cloud_api' && cloudPreview && (
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="font-semibold text-slate-700 dark:text-slate-200">
              Pemetaan Template Resmi Meta WhatsApp Business Cloud API
            </div>
            <div className="font-mono text-[11px] text-slate-500">
              template: {cloudPreview.templateName} · lang: {cloudPreview.languageCode} · params:{' '}
              {cloudPreview.variables.join(' | ')}
            </div>
          </div>
        )}

        {isSupplierStockInquiry && (
          <div className="p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/30 space-y-1">
            <div className="font-semibold text-blue-700 dark:text-blue-300">
              Alur Cek Stok 2 Arah (Menunggu Respons Supplier)
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              Setelah pesan terkirim, pesanan otomatis berstatus Menunggu Supplier. Saat supplier membalas via WhatsApp, Agen AI Chat mendeteksi apakah stok Ready, Kurang, atau Kosong sebelum PO dapat diterbitkan.
            </div>
          </div>
        )}

        {canMarkCodConfirm && (
          <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 cursor-pointer">
            <input
              type="checkbox"
              checked={markVerifiedAfterSend}
              onChange={(e) => setMarkVerifiedAfterSend(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-600"
            />
            <div>
              <div className="font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Catat bukti konfirmasi COD WhatsApp ke Validasi Pembayaran</span>
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                Setelah pesan terkirim, ID pengiriman gateway otomatis disimpan sebagai bukti audit proses pesanan.
              </div>
            </div>
          </label>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              onClose();
              setActivePage('inbox');
            }}
            className="inline-flex items-center gap-1.5 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Buka di Pusat Komunikasi</span>
          </button>

          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={sending || !messageText.trim()}>
              <Send className="w-3.5 h-3.5" />
              <span>
                {sending
                  ? 'Mengirim...'
                  : provider === 'fonnte'
                    ? 'Kirim via Fonnte WA'
                    : 'Kirim via WA Cloud API'}
              </span>
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
