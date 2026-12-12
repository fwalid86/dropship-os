import { useMemo } from 'react';
import { ClipboardCopy, Printer, ShieldCheck, Tag } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { Order } from '../../types/domain';
import { formatDateID, formatIDR } from '../../utils/formatters';
import { calculateOrderWeightGrams } from '../../utils/rajaongkir';
import { Button, Modal } from '../ui/Primitives';

interface BarcodeBar {
  x: number;
  width: number;
}

function buildDeterministicBarcode(value: string): { bars: BarcodeBar[]; totalWidth: number } {
  const input = (value || 'DROPSHIP-OS').toUpperCase();
  const bars: BarcodeBar[] = [];
  let cursor = 6;

  // Start guard bars
  bars.push({ x: cursor, width: 2 });
  cursor += 4;
  bars.push({ x: cursor, width: 1 });
  cursor += 3;
  bars.push({ x: cursor, width: 3 });
  cursor += 5;

  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    const pattern = [
      ((code >> 0) & 1) + 1,
      ((code >> 1) & 1) + 1,
      ((code >> 2) & 1) + 2,
      ((code >> 3) & 1) + 1,
      ((code >> 4) & 1) + 1,
      ((code >> 5) & 1) + 1,
    ];
    for (let p = 0; p < pattern.length; p++) {
      const w = pattern[p];
      if (p % 2 === 0) {
        bars.push({ x: cursor, width: w });
      }
      cursor += w;
    }
    cursor += 1;
  }

  // Stop guard bars
  bars.push({ x: cursor, width: 3 });
  cursor += 4;
  bars.push({ x: cursor, width: 1 });
  cursor += 2;
  bars.push({ x: cursor, width: 2 });
  cursor += 8;

  return { bars, totalWidth: Math.max(180, cursor) };
}

export function ShippingLabelModal({
  order: propOrder,
  onClose: propOnClose,
}: {
  order?: Order | null;
  onClose?: () => void;
}) {
  const orders = useAppStore((s) => s.orders);
  const customers = useAppStore((s) => s.customers);
  const businesses = useAppStore((s) => s.businesses);
  const products = useAppStore((s) => s.products);
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const selectedLabelOrderId = useAppStore((s) => s.selectedLabelOrderId);
  const setSelectedLabelOrderId = useAppStore((s) => s.setSelectedLabelOrderId);
  const pushToast = useAppStore((s) => s.pushToast);

  const activeOrder = useMemo(() => {
    if (propOrder) return propOrder;
    if (!selectedLabelOrderId) return null;
    return orders.find((o) => o.id === selectedLabelOrderId) || null;
  }, [propOrder, selectedLabelOrderId, orders]);

  const handleClose = () => {
    if (propOnClose) propOnClose();
    setSelectedLabelOrderId(null);
  };

  const activeBiz = businesses.find((b) => b.id === (activeOrder?.businessId || activeBusinessId)) || businesses[0];
  const customer = activeOrder ? customers.find((c) => c.id === activeOrder.customerId) : undefined;
  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === (activeOrder?.businessId || activeBusinessId)),
    [products, activeOrder?.businessId, activeBusinessId]
  );

  const barcodeCode = activeOrder
    ? activeOrder.trackingNumber?.trim() || activeOrder.orderNumber
    : 'DROPSHIP';
  const barcode = useMemo(() => buildDeterministicBarcode(barcodeCode), [barcodeCode]);

  const totalWeightGrams = activeOrder
    ? calculateOrderWeightGrams(activeOrder.items, bizProducts)
    : 500;
  const totalQty = activeOrder ? activeOrder.items.reduce((s, i) => s + i.quantity, 0) : 0;
  const isCod = activeOrder?.paymentMethod === 'COD';

  const copyLabelSummaryForSupplier = () => {
    if (!activeOrder) return;
    const text = [
      `LABEL PENGIRIMAN WHITE-LABEL (${activeOrder.orderNumber})`,
      `Pengirim (Dropshipper): ${activeBiz?.name || 'Toko Anda'} (${activeBiz?.city || 'Jakarta Selatan'})`,
      `Penerima: ${activeOrder.customerName} (${customer?.whatsapp || customer?.phone || '-'})`,
      `Alamat: ${activeOrder.shippingAddress}`,
      `Ekspedisi: ${activeOrder.shippingProvider}`,
      `No. Resi: ${activeOrder.trackingNumber || 'Menunggu input resi'}`,
      `Metode: ${isCod ? `COD TAGIH ${formatIDR(activeOrder.totalOrderValue)}` : 'NON-COD (Sudah Lunas)'}`,
      `Item (${totalQty} pcs · ${totalWeightGrams}g):`,
      ...activeOrder.items.map((i) => `- [${i.sku}] ${i.productName} (${i.variantName}) x${i.quantity}`),
      activeOrder.notes ? `Catatan Pembeli: ${activeOrder.notes}` : '',
      'CATATAN SUPPLIER: Jangan sertakan nota/nama gudang supplier di dalam paket.',
    ]
      .filter(Boolean)
      .join('\n');

    navigator.clipboard?.writeText(text);
    pushToast({
      title: 'Teks Label White-Label Disalin',
      description: 'Identitas supplier disembunyikan. Siap ditempel ke WhatsApp supplier.',
      variant: 'success',
    });
  };

  return (
    <Modal
      open={Boolean(activeOrder)}
      onClose={handleClose}
      title={activeOrder ? `Label Pengiriman Thermal A6 · ${activeOrder.orderNumber}` : ''}
      subtitle="Mode White-Label: identitas pengirim menggunakan toko Anda (nama supplier disembunyikan)."
      maxWidth="max-w-xl"
    >
      {activeOrder && (
        <div className="space-y-4 text-xs" data-testid="shipping-label-modal">
          {/* Privacy / White-label confirmation banner */}
          <div className="print:hidden p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                Pengirim tercetak sebagai <strong>{activeBiz?.name || 'Toko Dropship'}</strong> — data supplier tidak ditampilkan di label.
              </span>
            </div>
            <span className="font-mono text-[11px] shrink-0">A6 (100×150mm)</span>
          </div>

          {/* Printable Thermal A6 Label Sheet */}
          <div
            data-testid="shipping-label-sheet"
            className="mx-auto max-w-[420px] bg-white text-slate-950 border-2 border-slate-900 rounded-md p-4 space-y-3 shadow-sm print:shadow-none print:border-black"
          >
            {/* Header: Store Brand & Courier */}
            <div className="flex items-start justify-between gap-3 border-b-2 border-slate-900 pb-2.5">
              <div>
                <div className="text-[10px] uppercase tracking-wider font-bold text-slate-500">
                  PENGIRIM (WHITE-LABEL)
                </div>
                <div className="text-sm font-extrabold tracking-tight text-slate-950">
                  {activeBiz?.name || 'Nusantara Living Co.'}
                </div>
                <div className="text-[11px] text-slate-700">
                  {activeBiz?.city || 'Jakarta Selatan'} · Indonesia
                </div>
              </div>
              <div className="text-right">
                <div className="inline-flex items-center gap-1 px-2 py-0.5 border border-slate-900 rounded font-bold text-[11px] uppercase">
                  <Tag className="w-3 h-3" />
                  <span>{activeOrder.shippingProvider}</span>
                </div>
                <div className="text-[10px] font-mono text-slate-600 mt-1">
                  {formatDateID(activeOrder.orderDate)} · {totalWeightGrams}g
                </div>
              </div>
            </div>

            {/* Barcode & Waybill */}
            <div className="border-b border-dashed border-slate-400 pb-2.5 text-center space-y-1">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500">
                {activeOrder.trackingNumber ? 'Nomor Resi Pengiriman' : 'Referensi Order (Belum Ada Resi)'}
              </div>
              <div className="flex justify-center">
                <svg
                  viewBox={`0 0 ${barcode.totalWidth} 44`}
                  className="w-full max-w-[300px] h-12"
                  role="img"
                  aria-label={`Barcode ${barcodeCode}`}
                >
                  <rect x={0} y={0} width={barcode.totalWidth} height={44} fill="#ffffff" />
                  {barcode.bars.map((bar, idx) => (
                    <rect
                      key={`${bar.x}-${idx}`}
                      x={bar.x}
                      y={4}
                      width={bar.width}
                      height={36}
                      fill="#0f172a"
                    />
                  ))}
                </svg>
              </div>
              <div className="font-mono font-bold text-sm tracking-widest text-slate-950">
                {barcodeCode}
              </div>
            </div>

            {/* COD vs Non-COD Highlight Box */}
            <div
              className={`p-2 rounded border-2 flex items-center justify-between ${
                isCod
                  ? 'border-slate-900 bg-slate-100'
                  : 'border-slate-400 bg-white'
              }`}
            >
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-600">
                  Metode Pembayaran Kurir
                </div>
                <div className="text-xs font-extrabold text-slate-950">
                  {isCod ? 'COD — TAGIH KE PEMBELI' : 'NON-COD (TIDAK PERLU TAGIH)'}
                </div>
              </div>
              <div className="text-right font-mono font-extrabold text-sm tabular-nums text-slate-950">
                {isCod ? formatIDR(activeOrder.totalOrderValue) : 'Rp 0'}
              </div>
            </div>

            {/* Recipient Box */}
            <div className="border border-slate-900 rounded p-2.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-slate-500">
                  KEPADA PENERIMA
                </span>
                <span className="font-mono text-[10px] font-semibold text-slate-700">
                  {activeOrder.orderNumber} · {activeOrder.channelType}
                </span>
              </div>
              <div className="text-sm font-bold text-slate-950">{activeOrder.customerName}</div>
              <div className="text-[11px] font-mono text-slate-800">
                Telp/WA: {customer?.whatsapp || customer?.phone || '-'}
              </div>
              <div className="text-[11px] leading-snug text-slate-900 pt-0.5">
                {activeOrder.shippingAddress}
              </div>
            </div>

            {/* Items & Buyer Notes */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] uppercase font-bold text-slate-500">
                <span>Rincian Paket ({activeOrder.items.length} SKU / {totalQty} pcs)</span>
                <span>Qty</span>
              </div>
              <div className="border border-slate-300 rounded divide-y divide-slate-200">
                {activeOrder.items.map((item) => (
                  <div key={item.id} className="px-2 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{item.productName}</div>
                      <div className="font-mono text-[10px] text-slate-600 truncate">
                        {item.sku} · {item.variantName}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-slate-950 shrink-0">
                      x{item.quantity}
                    </span>
                  </div>
                ))}
              </div>
              {activeOrder.notes && (
                <div className="p-2 rounded bg-slate-100 border border-slate-300 text-[11px] text-slate-900">
                  <span className="font-bold">Catatan Pembeli:</span> {activeOrder.notes}
                </div>
              )}
            </div>

            <div className="pt-1 border-t border-slate-300 text-[10px] text-slate-600 flex items-center justify-between">
              <span>Mohon rekam video unboxing sebelum membuka paket.</span>
              <span className="font-mono font-semibold">WL-A6</span>
            </div>
          </div>

          {/* Actions */}
          <div className="print:hidden flex flex-wrap items-center justify-end gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={copyLabelSummaryForSupplier}>
              <ClipboardCopy className="w-3.5 h-3.5" />
              <span>Salin Label untuk WA Supplier</span>
            </Button>
            <Button size="sm" onClick={() => window.print()} data-testid="print-label-a6-btn">
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Label A6 (PDF)</span>
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
