import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCopy,
  MessageCircle,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  Customer,
  Order,
  OrderStatus,
  PaymentAutomationRuleConfig,
  PaymentAutomationRunLog,
  Product,
  Supplier,
} from '../../types/domain';
import { formatDateID, formatIDR, ORDER_STATUS_META } from '../../utils/formatters';
import { formatPaymentStatusLabel } from '../../utils/processFlow';
import {
  COD_RISK_LEVEL_META,
  PAYMENT_METHOD_META,
  PaymentAndCodRiskEvaluation,
} from '../../utils/paymentCodRisk';
import {
  getDeterministicUniqueCode,
  getOrdersForVerificationProcess,
  OrderAutomationDecision,
  planBatchPaymentAutomation,
  VERIFICATION_PROCESS_LIST,
  VerificationProcessKey,
} from '../../utils/paymentValidationAutomation';
import { requestConfirm } from '../../stores/useConfirmStore';
import { Button, EmptyState, OrderStatusText, Surface } from '../ui/Primitives';

interface ProcessVerificationWorkbenchProps {
  activeProcess: VerificationProcessKey;
  onSelectProcess: (key: VerificationProcessKey) => void;
  orders: Order[];
  customers: Customer[];
  suppliers: Supplier[];
  products: Product[];
  evaluationMap: Map<string, PaymentAndCodRiskEvaluation>;
  automationConfig: PaymentAutomationRuleConfig;
  onUpdatePaymentValidation: (
    orderId: string,
    patch: {
      paymentStatus?: Order['paymentStatus'];
      paymentMethod?: Order['paymentMethod'];
      paymentReference?: string;
      downPaymentAmount?: number;
      codVerified?: boolean;
      note?: string;
      markPaymentCheckDone?: boolean;
      advanceToVerified?: boolean;
      shippingAddressNote?: string;
    }
  ) => void;
  onAdvanceOrderStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    note?: string,
    trackingNumber?: string
  ) => boolean;
  onRunProcessAutomation: (processKey: VerificationProcessKey) => PaymentAutomationRunLog | null;
  onCopyScript: (text: string) => void;
  onSendWa?: (order: Order, intent: 'MINTA_BUKTI_BAYAR' | 'KONFIRMASI_COD', scriptText: string) => void;
  onOpenFullAudit: (order: Order) => void;
}

interface MutationDraftState {
  bankAccount: string;
  reference: string;
  checkAmount: boolean;
  checkSender: boolean;
  checkRealMutation: boolean;
}

interface CodMediumDraftState {
  checkReplyReady: boolean;
  checkLandmark: boolean;
  landmarkNote: string;
}

export function ProcessVerificationWorkbench({
  activeProcess,
  onSelectProcess,
  orders,
  customers,
  suppliers,
  products,
  evaluationMap,
  automationConfig,
  onUpdatePaymentValidation,
  onAdvanceOrderStatus,
  onRunProcessAutomation,
  onCopyScript,
  onSendWa,
  onOpenFullAudit,
}: ProcessVerificationWorkbenchProps) {
  const [mutationDrafts, setMutationDrafts] = useState<Record<string, MutationDraftState>>({});
  const [codMediumDrafts, setCodMediumDrafts] = useState<Record<string, CodMediumDraftState>>({});
  const [dpInputs, setDpInputs] = useState<Record<string, number>>({});
  const [validationErrorByOrder, setValidationErrorByOrder] = useState<Record<string, string>>({});

  const customerMap = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers]
  );

  const processCounts = useMemo(() => {
    const counts = {} as Record<VerificationProcessKey, number>;
    for (const proc of VERIFICATION_PROCESS_LIST) {
      counts[proc.key] = getOrdersForVerificationProcess({
        processKey: proc.key,
        orders,
        evaluations: evaluationMap,
      }).length;
    }
    return counts;
  }, [orders, evaluationMap]);

  const activeProcessMeta =
    VERIFICATION_PROCESS_LIST.find((p) => p.key === activeProcess) ||
    VERIFICATION_PROCESS_LIST[0];

  const activeOrders = useMemo(
    () =>
      getOrdersForVerificationProcess({
        processKey: activeProcess,
        orders,
        evaluations: evaluationMap,
      }),
    [activeProcess, orders, evaluationMap]
  );

  const eligibleAutoDecisions: OrderAutomationDecision[] = useMemo(
    () =>
      planBatchPaymentAutomation({
        orders,
        customers,
        suppliers,
        products,
        config: automationConfig,
        targetProcessKey: activeProcess,
      }),
    [orders, customers, suppliers, products, automationConfig, activeProcess]
  );

  const getMutationDraft = (order: Order): MutationDraftState =>
    mutationDrafts[order.id] ?? {
      bankAccount: 'BCA · 8820194410',
      reference: order.paymentReference || '',
      checkAmount: false,
      checkSender: false,
      checkRealMutation: false,
    };

  const setMutationDraft = (order: Order, patch: Partial<MutationDraftState>) => {
    const cur = getMutationDraft(order);
    setMutationDrafts((prev) => ({
      ...prev,
      [order.id]: { ...cur, ...patch },
    }));
    setValidationErrorByOrder((prev) => {
      if (!prev[order.id]) return prev;
      const copy = { ...prev };
      delete copy[order.id];
      return copy;
    });
  };

  const getCodMediumDraft = (order: Order): CodMediumDraftState =>
    codMediumDrafts[order.id] ?? {
      checkReplyReady: Boolean(order.codVerifiedAt),
      checkLandmark: Boolean(order.codVerifiedAt),
      landmarkNote: '',
    };

  const setCodMediumDraft = (order: Order, patch: Partial<CodMediumDraftState>) => {
    const cur = getCodMediumDraft(order);
    setCodMediumDrafts((prev) => ({
      ...prev,
      [order.id]: { ...cur, ...patch },
    }));
    setValidationErrorByOrder((prev) => {
      if (!prev[order.id]) return prev;
      const copy = { ...prev };
      delete copy[order.id];
      return copy;
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Rail: 7 Process Verification Steps */}
      <Surface className="lg:col-span-4 p-3 space-y-1.5" aria-label="Daftar Proses Verifikasi">
        <div className="px-2 py-1.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Pilih Tahap Proses Validasi
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Setiap tahap memiliki form & aturan verifikasi khusus.
          </p>
        </div>

        <div className="space-y-1" role="tablist" aria-label="Proses Verifikasi Pembayaran">
          {VERIFICATION_PROCESS_LIST.map((proc) => {
            const isSelected = proc.key === activeProcess;
            const count = processCounts[proc.key] ?? 0;
            return (
              <button
                key={proc.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => onSelectProcess(proc.key)}
                className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                  isSelected
                    ? 'bg-blue-50/80 dark:bg-blue-950/50 border-blue-500/50 text-slate-900 dark:text-white'
                    : 'bg-white dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                      {proc.stepCode}
                    </span>
                    <span className="truncate">{proc.shortLabel}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {proc.pic} · SLA {proc.sla}
                  </div>
                </div>
                <span
                  className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                    count > 0
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </Surface>

      {/* Right Workbench: Process-Specific Verification UI */}
      <Surface className="lg:col-span-8 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
              Tahap {activeProcessMeta.stepCode} · PIC: {activeProcessMeta.pic} · SLA:{' '}
              {activeProcessMeta.sla}
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
              Verifikasi: {activeProcessMeta.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {activeProcessMeta.verificationFocus}
            </p>
          </div>

          {activeProcessMeta.canBatchAutomate && (
            <Button
              size="sm"
              variant={eligibleAutoDecisions.length > 0 ? 'primary' : 'secondary'}
              disabled={eligibleAutoDecisions.length === 0}
              onClick={() =>
                requestConfirm({
                  title: 'Jalankan Otomasi Verifikasi',
                  message: `Jalankan otomasi tahap "${activeProcessMeta.shortLabel}" pada ${eligibleAutoDecisions.length} pesanan yang memenuhi syarat?`,
                  confirmLabel: 'Ya, Jalankan Otomasi',
                  onConfirm: () => onRunProcessAutomation(activeProcessMeta.key),
                })
              }
            >
              <Bot className="w-3.5 h-3.5" />
              <span>
                {activeProcessMeta.batchButtonLabel} ({eligibleAutoDecisions.length})
              </span>
            </Button>
          )}
        </div>

        {activeOrders.length === 0 ? (
          <EmptyState
            title={`Tidak ada antrean pada tahap ${activeProcessMeta.stepCode}`}
            description="Seluruh pesanan pada proses ini telah terverifikasi atau belum ada transaksi masuk di jalur ini."
          />
        ) : (
          <div className="space-y-3.5">
            {activeOrders.map((order) => {
              const ev = evaluationMap.get(order.id)!;
              const customer = customerMap.get(order.customerId);
              const riskMeta = COD_RISK_LEVEL_META[ev.riskLevel];
              const ageHours = Math.max(
                1,
                Math.round((Date.now() - new Date(order.orderDate).getTime()) / 3_600_000)
              );
              const uniqueCode = getDeterministicUniqueCode(order.orderNumber);
              const mutDraft = getMutationDraft(order);
              const medDraft = getCodMediumDraft(order);
              const dpValue = dpInputs[order.id] ?? (order.downPaymentAmount || ev.recommendedDpAmount);
              const errMsg = validationErrorByOrder[order.id];

              return (
                <div
                  key={order.id}
                  data-testid={`process-verify-card-${order.orderNumber}`}
                  className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
                >
                  {/* Shared Order Header Row */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-slate-800">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                          {order.orderNumber}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300 font-medium">
                          {order.customerName}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {order.channelType} · Segmen {customer?.segment || 'NEW'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {PAYMENT_METHOD_META[ev.paymentMethod].label} · Status:{' '}
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                          {order.paymentStatus}
                        </span>{' '}
                        · Fulfillment: <OrderStatusText status={order.fulfillmentStatus} /> ·{' '}
                        {formatDateID(order.orderDate, true)}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="text-[11px] text-slate-400">Total Tagihan</div>
                        <div className="font-mono font-bold text-sm tabular-nums text-slate-900 dark:text-white">
                          {formatIDR(order.totalOrderValue)}
                        </div>
                      </div>
                      <Button size="sm" variant="ghost" onClick={() => onOpenFullAudit(order)}>
                        Detail 6 Faktor
                      </Button>
                    </div>
                  </div>

                  {/* PROCESS 3A: GATEWAY OTOMATIS */}
                  {activeProcess === 'auto_gateway' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">ID Referensi Gateway</div>
                          <div className="font-mono font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                            {order.paymentReference || `GW-${order.orderNumber.slice(-4)}`}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">Status Callback Kanal</div>
                          <div className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                            {order.paymentStatus === 'PAID'
                              ? 'Lunas (Otomatis Terkonfirmasi)'
                              : `${formatPaymentStatusLabel(order.paymentStatus)} (Menunggu Konfirmasi)`}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">Kesiapan Stok & Margin</div>
                          <div className="font-medium text-slate-700 dark:text-slate-200 mt-0.5">
                            {order.items[0]?.productName} ({order.items[0]?.quantity}x)
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {order.paymentStatus === 'PAID' ? (
                          <Button
                            size="sm"
                            onClick={() =>
                              requestConfirm({
                                title: 'Verifikasi Gateway & Rilis PO',
                                message: `Konfirmasi pembayaran gateway pesanan ${order.orderNumber} sudah valid dan rilis pesanan ke antrean PO supplier?`,
                                confirmLabel: 'Ya, Rilis PO',
                                onConfirm: () =>
                                  onUpdatePaymentValidation(order.id, {
                                    paymentStatus: 'PAID',
                                    paymentReference:
                                      order.paymentReference || `GW-${order.orderNumber.slice(-4)}`,
                                    markPaymentCheckDone: true,
                                    advanceToVerified: true,
                                    note: `Verifikasi Gateway ${PAYMENT_METHOD_META[ev.paymentMethod].shortLabel} terkonfirmasi otomatis -> Rilis Terverifikasi`,
                                  }),
                              })
                            }
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Verifikasi Gateway & Rilis PO</span>
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() =>
                              requestConfirm({
                                title: 'Konfirmasi Status Lunas',
                                message: `Tandai pembayaran gateway pesanan ${order.orderNumber} sebagai LUNAS dan rilis ke tahap Terverifikasi?`,
                                confirmLabel: 'Ya, Konfirmasi Lunas',
                                onConfirm: () =>
                                  onUpdatePaymentValidation(order.id, {
                                    paymentStatus: 'PAID',
                                    paymentReference: `SYNC-GW-${order.orderNumber.slice(-4)}`,
                                    markPaymentCheckDone: true,
                                    advanceToVerified: true,
                                    note: 'Sinkronisasi gateway berhasil -> Status berubah menjadi PAID',
                                  }),
                              })
                            }
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Konfirmasi Status Lunas</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* PROCESS 3B: TRANSFER BANK MANUAL (MUTASI & KODE UNIK) */}
                  {activeProcess === 'manual_mutation' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">Nominal + Kode Unik Wajib</div>
                          <div className="font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
                            {formatIDR(order.totalOrderValue + uniqueCode)}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Pokok {formatIDR(order.totalOrderValue)} + kode {uniqueCode}
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor={`mut-bank-${order.id}`}
                            className="block text-[11px] font-medium text-slate-500 mb-1"
                          >
                            Rekening Penerima
                          </label>
                          <select
                            id={`mut-bank-${order.id}`}
                            value={mutDraft.bankAccount}
                            onChange={(e) => setMutationDraft(order, { bankAccount: e.target.value })}
                            className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          >
                            <option value="BCA · 8820194410">BCA · 8820194410</option>
                            <option value="Mandiri · 1240098821">Mandiri · 1240098821</option>
                            <option value="BRI · 034101004512">BRI · 034101004512</option>
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor={`mut-ref-${order.id}`}
                            className="block text-[11px] font-medium text-slate-500 mb-1"
                          >
                            Kode / ID Mutasi Bank
                          </label>
                          <input
                            id={`mut-ref-${order.id}`}
                            type="text"
                            value={mutDraft.reference}
                            onChange={(e) => setMutationDraft(order, { reference: e.target.value })}
                            placeholder={`Mis. MUT-${order.orderNumber.slice(-4)}`}
                            className="w-full px-2.5 py-2 font-mono rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                        <label className="flex items-center gap-2 cursor-pointer p-2 rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <input
                            type="checkbox"
                            checked={mutDraft.checkAmount}
                            onChange={(e) =>
                              setMutationDraft(order, { checkAmount: e.target.checked })
                            }
                            className="w-4 h-4 rounded border-slate-300 text-blue-600"
                          />
                          <span>Nominal + kode unik cocok</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer p-2 rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <input
                            type="checkbox"
                            checked={mutDraft.checkSender}
                            onChange={(e) =>
                              setMutationDraft(order, { checkSender: e.target.checked })
                            }
                            className="w-4 h-4 rounded border-slate-300 text-blue-600"
                          />
                          <span>Nama pengirim sesuai</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer p-2 rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <input
                            type="checkbox"
                            checked={mutDraft.checkRealMutation}
                            onChange={(e) =>
                              setMutationDraft(order, { checkRealMutation: e.target.checked })
                            }
                            className="w-4 h-4 rounded border-slate-300 text-blue-600"
                          />
                          <span>Cek m-Banking asli (bukan SS)</span>
                        </label>
                      </div>

                      {errMsg && (
                        <p className="text-[11px] text-red-600 dark:text-red-400 font-medium">
                          {errMsg}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onCopyScript(ev.waConfirmationScript)}
                          >
                            <ClipboardCopy className="w-3.5 h-3.5" />
                            <span>Salin WA Minta Bukti</span>
                          </Button>
                          {onSendWa && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => onSendWa(order, 'MINTA_BUKTI_BAYAR', ev.waConfirmationScript)}
                            >
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Kirim WA (Fonnte)</span>
                            </Button>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              requestConfirm({
                                title: 'Tolak & Batalkan Pesanan',
                                message: `Tolak bukti pembayaran dan batalkan pesanan ${order.orderNumber}?`,
                                confirmLabel: 'Ya, Tolak & Batalkan',
                                danger: true,
                                onConfirm: () =>
                                  onAdvanceOrderStatus(
                                    order.id,
                                    'CANCELLED',
                                    'Transfer belum masuk / bukti tidak valid setelah pemeriksaan mutasi'
                                  ),
                              })
                            }
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Tolak & Batalkan</span>
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => {
                              if (
                                !mutDraft.checkAmount ||
                                !mutDraft.checkSender ||
                                !mutDraft.checkRealMutation
                              ) {
                                setValidationErrorByOrder((prev) => ({
                                  ...prev,
                                  [order.id]:
                                    'Centang seluruh 3 verifikasi mutasi rekening sebelum mengonfirmasi lunas.',
                                }));
                                return;
                              }
                              const refCode =
                                mutDraft.reference.trim() ||
                                `${mutDraft.bankAccount.split(' ')[0]}-${order.orderNumber.slice(-4)}`;
                              const bankAcc = mutDraft.bankAccount;
                              requestConfirm({
                                title: 'Cocokkan Mutasi & Rilis Pesanan',
                                message: `Konfirmasi mutasi ${bankAcc} (${refCode}) untuk pesanan ${order.orderNumber} sudah masuk dan rilis ke PO?`,
                                confirmLabel: 'Ya, Sahkan Mutasi',
                                onConfirm: () =>
                                  onUpdatePaymentValidation(order.id, {
                                    paymentStatus: 'PAID',
                                    paymentMethod: 'TRANSFER_BANK',
                                    paymentReference: refCode,
                                    markPaymentCheckDone: true,
                                    advanceToVerified: true,
                                    note: `Mutasi ${bankAcc} cocok (${refCode}) -> Rilis Terverifikasi`,
                                  }),
                              });
                            }}
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            <span>Cocokkan Mutasi & Rilis</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* PROCESS C1: COD RISIKO RENDAH (0-29) */}
                  {activeProcess === 'cod_low' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">Skor Risiko COD</div>
                          <div className={`font-mono font-bold mt-0.5 ${riskMeta.textClass}`}>
                            {ev.riskScore}/100 · {riskMeta.label}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">Alamat & Kurir</div>
                          <div className="text-slate-700 dark:text-slate-200 truncate mt-0.5">
                            {order.shippingProvider} · {order.shippingAddress}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">Status Notifikasi WA</div>
                          <div className="font-medium text-slate-700 dark:text-slate-200 mt-0.5">
                            {order.codVerifiedAt ? 'Sudah Terkonfirmasi' : 'Siap Auto-Approve'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onCopyScript(ev.waConfirmationScript)}
                          >
                            <ClipboardCopy className="w-3.5 h-3.5" />
                            <span>Salin Pengingat WA</span>
                          </Button>
                          {onSendWa && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => onSendWa(order, 'KONFIRMASI_COD', ev.waConfirmationScript)}
                            >
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Kirim WA (Fonnte)</span>
                            </Button>
                          )}
                        </div>
                        <Button
                          size="sm"
                          onClick={() =>
                            requestConfirm({
                              title: 'Setujui COD Risiko Rendah',
                              message: `Setujui pengiriman COD pesanan ${order.orderNumber} (Skor ${ev.riskScore}/100) dan rilis ke tahap Terverifikasi?`,
                              confirmLabel: 'Ya, Setujui COD',
                              onConfirm: () =>
                                onUpdatePaymentValidation(order.id, {
                                  codVerified: true,
                                  markPaymentCheckDone: true,
                                  advanceToVerified: true,
                                  note: `Auto-Approve COD Risiko Rendah (${ev.riskScore}/100) + WA pengingat dikirim`,
                                }),
                            })
                          }
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Setujui COD Rendah & Rilis</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* PROCESS C2: COD RISIKO SEDANG (30-59) - WA & PATOKAN VERIFIER */}
                  {activeProcess === 'cod_medium' && (
                    <div className="space-y-3">
                      <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-amber-700 dark:text-amber-300">
                            Skor Risiko Sedang ({ev.riskScore}/100) · Eksposur RTS{' '}
                            {formatIDR(ev.estimatedTotalRtsExposure)}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                            Faktor pemicu:{' '}
                            {ev.riskFactors
                              .filter((f) => f.points > 0)
                              .map((f) => `${f.label} (+${f.points})`)
                              .join(', ')}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onCopyScript(ev.waConfirmationScript)}
                          >
                            <ClipboardCopy className="w-3.5 h-3.5" />
                            <span>Salin Skrip WA</span>
                          </Button>
                          {onSendWa && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => onSendWa(order, 'KONFIRMASI_COD', ev.waConfirmationScript)}
                            >
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Kirim WA</span>
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label className="flex items-center gap-2 cursor-pointer p-2.5 rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <input
                            type="checkbox"
                            checked={medDraft.checkReplyReady}
                            onChange={(e) =>
                              setCodMediumDraft(order, { checkReplyReady: e.target.checked })
                            }
                            className="w-4 h-4 rounded border-slate-300 text-blue-600"
                          />
                          <span>Pembeli membalas &ldquo;SIAP TERIMA&rdquo; + uang tunai siap</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer p-2.5 rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <input
                            type="checkbox"
                            checked={medDraft.checkLandmark}
                            onChange={(e) =>
                              setCodMediumDraft(order, { checkLandmark: e.target.checked })
                            }
                            className="w-4 h-4 rounded border-slate-300 text-blue-600"
                          />
                          <span>Patokan rumah / warna pagar & nomor aktif valid</span>
                        </label>
                      </div>

                      <div>
                        <label
                          htmlFor={`patokan-${order.id}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1"
                        >
                          Tambahkan Patokan Alamat dari Pembeli (opsional)
                        </label>
                        <input
                          id={`patokan-${order.id}`}
                          type="text"
                          value={medDraft.landmarkNote}
                          onChange={(e) =>
                            setCodMediumDraft(order, { landmarkNote: e.target.value })
                          }
                          placeholder="Mis. Sebelah Indomaret, pagar hitam RT 04 RW 02"
                          className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                        />
                      </div>

                      {errMsg && (
                        <p className="text-[11px] text-red-600 dark:text-red-400 font-medium">
                          {errMsg}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            requestConfirm({
                              title: 'Batalkan COD (No-Respon)',
                              message: `Batalkan pesanan ${order.orderNumber} karena pembeli COD Risiko Sedang tidak merespons konfirmasi WhatsApp?`,
                              confirmLabel: 'Ya, Batalkan Pesanan',
                              danger: true,
                              onConfirm: () =>
                                onAdvanceOrderStatus(
                                  order.id,
                                  'CANCELLED',
                                  'Pembeli COD Risiko Sedang tidak merespons konfirmasi WA dalam batas SLA'
                                ),
                            })
                          }
                        >
                          <span>No-Respon (&gt;12 Jam) · Batalkan</span>
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            if (!medDraft.checkReplyReady || !medDraft.checkLandmark) {
                              setValidationErrorByOrder((prev) => ({
                                ...prev,
                                [order.id]:
                                  'Pastikan kedua cek konfirmasi WA (SIAP TERIMA & patokan) sudah dicentang.',
                              }));
                              return;
                            }
                            const landmark = medDraft.landmarkNote;
                            requestConfirm({
                              title: 'Loloskan COD Risiko Sedang',
                              message: `Konfirmasi pembeli pesanan ${order.orderNumber} sudah siap terima dan rilis pesanan ke antrean PO?`,
                              confirmLabel: 'Ya, Loloskan COD',
                              onConfirm: () =>
                                onUpdatePaymentValidation(order.id, {
                                  codVerified: true,
                                  markPaymentCheckDone: true,
                                  advanceToVerified: true,
                                  shippingAddressNote: landmark,
                                  note: landmark.trim()
                                    ? `WA terkonfirmasi SIAP TERIMA + patokan: ${landmark.trim()}`
                                    : 'WA dua arah terkonfirmasi (SIAP TERIMA & patokan jelas)',
                                }),
                            });
                          }}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Loloskan COD (WA OK) & Rilis</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* PROCESS C3 / M1: COD RISIKO TINGGI & WAJIB DP */}
                  {activeProcess === 'cod_high' && (
                    <div className="space-y-3">
                      <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <ShieldAlert className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-semibold text-red-700 dark:text-red-300">
                              Skor Risiko Tinggi ({ev.riskScore}/100) · Eksposur RTS{' '}
                              {formatIDR(ev.estimatedTotalRtsExposure)}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                              {ev.riskFactors
                                .filter((f) => f.points > 0)
                                .map((f) => `${f.label} (+${f.points})`)
                                .join(' · ')}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onCopyScript(ev.waConfirmationScript)}
                          >
                            <ClipboardCopy className="w-3.5 h-3.5" />
                            <span>Salin Skrip Minta DP</span>
                          </Button>
                          {onSendWa && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => onSendWa(order, 'KONFIRMASI_COD', ev.waConfirmationScript)}
                            >
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Kirim WA</span>
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                        <div>
                          <label
                            htmlFor={`dp-high-${order.id}`}
                            className="block text-[11px] font-medium text-slate-500 mb-1"
                          >
                            Nominal DP Keamanan (Saran {formatIDR(ev.recommendedDpAmount)})
                          </label>
                          <input
                            id={`dp-high-${order.id}`}
                            type="number"
                            min={0}
                            step={5000}
                            value={dpValue}
                            onChange={(e) =>
                              setDpInputs((prev) => ({
                                ...prev,
                                [order.id]: Math.max(0, Number(e.target.value) || 0),
                              }))
                            }
                            className="w-full px-3 py-2 font-mono rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          />
                        </div>
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">Sisa Bayar ke Kurir</div>
                          <div className="font-mono font-semibold tabular-nums mt-0.5">
                            {formatIDR(Math.max(0, order.totalOrderValue - dpValue))}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">Sisa Risiko setelah DP</div>
                          <div className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                            {formatIDR(Math.max(0, ev.estimatedTotalRtsExposure - dpValue))}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            requestConfirm({
                              title: 'Batalkan COD Risiko Tinggi',
                              message: `Batalkan aman pesanan COD Risiko Tinggi ${order.orderNumber} karena pembeli menolak DP atau transfer?`,
                              confirmLabel: 'Ya, Batalkan Aman',
                              danger: true,
                              onConfirm: () =>
                                onAdvanceOrderStatus(
                                  order.id,
                                  'CANCELLED',
                                  'COD Risiko Tinggi dibatalkan aman karena pembeli menolak DP / transfer'
                                ),
                            })
                          }
                        >
                          <span>Batalkan Aman (0 Rugi)</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            requestConfirm({
                              title: 'Alihkan ke Pembayaran Non-COD',
                              message: `Alihkan pesanan ${order.orderNumber} menjadi Lunas Non-COD (QRIS) dan rilis ke PO?`,
                              confirmLabel: 'Ya, Alihkan & Rilis',
                              onConfirm: () =>
                                onUpdatePaymentValidation(order.id, {
                                  paymentStatus: 'PAID',
                                  paymentMethod: 'QRIS_EWALLET',
                                  paymentReference: `SWITCH-QRIS-${order.orderNumber.slice(-4)}`,
                                  markPaymentCheckDone: true,
                                  advanceToVerified: true,
                                  note: 'Berhasil dialihkan dari COD Risiko Tinggi ke lunas QRIS',
                                }),
                            })
                          }
                        >
                          <span>Alihkan Non-COD (Lunas)</span>
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            const dpAmount = dpValue;
                            requestConfirm({
                              title: 'Catat DP Keamanan & Rilis PO',
                              message: `Catat DP keamanan sebesar ${formatIDR(dpAmount)} untuk pesanan ${order.orderNumber} dan rilis ke PO?`,
                              confirmLabel: 'Ya, Catat DP & Rilis',
                              onConfirm: () =>
                                onUpdatePaymentValidation(order.id, {
                                  paymentStatus: 'PARTIAL',
                                  downPaymentAmount: dpAmount,
                                  codVerified: true,
                                  markPaymentCheckDone: true,
                                  advanceToVerified: true,
                                  note: `DP keamanan COD ${formatIDR(dpAmount)} masuk -> Lolos verifikasi`,
                                }),
                            });
                          }}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Catat DP & Rilis PO</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* PROCESS H1: TAHAN ORDER > 24 JAM */}
                  {activeProcess === 'payment_hold' && (
                    <div className="space-y-3">
                      <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>
                            Menunggu pembayaran selama{' '}
                            <strong className="font-mono">{ageHours} jam</strong> (batas SOP 24 jam).
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onCopyScript(ev.waConfirmationScript)}
                          >
                            <ClipboardCopy className="w-3.5 h-3.5" />
                            <span>Follow-up WA</span>
                          </Button>
                          {onSendWa && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => onSendWa(order, 'MINTA_BUKTI_BAYAR', ev.waConfirmationScript)}
                            >
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Kirim WA</span>
                            </Button>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            requestConfirm({
                              title: 'Batalkan Order Expired',
                              message: `Batalkan aman pesanan ${order.orderNumber} karena pembayaran telah melewati batas tahan (${ageHours} jam)?`,
                              confirmLabel: 'Ya, Batalkan Order',
                              danger: true,
                              onConfirm: () =>
                                onAdvanceOrderStatus(
                                  order.id,
                                  'CANCELLED',
                                  `Order expired melewati batas tahan pembayaran (${ageHours} jam)`
                                ),
                            })
                          }
                        >
                          <span>Batalkan Aman (Expired)</span>
                        </Button>
                        <Button
                          size="sm"
                          onClick={() =>
                            requestConfirm({
                              title: 'Konfirmasi Pembayaran Susulan Lunas',
                              message: `Tandai pesanan ${order.orderNumber} sudah lunas dan rilis ke antrean PO?`,
                              confirmLabel: 'Ya, Konfirmasi Lunas',
                              onConfirm: () =>
                                onUpdatePaymentValidation(order.id, {
                                  paymentStatus: 'PAID',
                                  markPaymentCheckDone: true,
                                  advanceToVerified: true,
                                  note: 'Pembayaran susulan terkonfirmasi sebelum kadaluarsa',
                                }),
                            })
                          }
                        >
                          <span>Konfirmasi Sudah Lunas</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* PROCESS 05: MONITORING KURIR, RTS & SETTLEMENT COD */}
                  {activeProcess === 'cod_monitoring' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">Kurir & Nomor Resi</div>
                          <div className="font-mono font-semibold text-slate-800 dark:text-slate-200 mt-0.5 flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                            <span className="truncate">
                              {order.shippingProvider} · {order.trackingNumber || 'Menunggu Resi'}
                            </span>
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">Estimasi Pencairan Bersih</div>
                          <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                            {formatIDR(Math.max(0, order.totalOrderValue - ev.estimatedCodFee))}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Potongan fee COD {formatIDR(ev.estimatedCodFee)}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <div className="text-[11px] text-slate-400">Status Remittance</div>
                          <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                            {order.paymentStatus === 'PAID'
                              ? 'Dana COD Sudah Cair'
                              : 'Menunggu Setoran Kurir'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {order.fulfillmentStatus === 'SHIPPED' && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              requestConfirm({
                                title: 'Laporkan Gagal Kirim / RTS',
                                message: `Ubah status pesanan ${order.orderNumber} menjadi Gagal Kirim (RTS)?`,
                                confirmLabel: 'Ya, Laporkan RTS',
                                danger: true,
                                onConfirm: () =>
                                  onAdvanceOrderStatus(
                                    order.id,
                                    'FAILED DELIVERY',
                                    'Kurir melaporkan penerima tidak di tempat / menolak paket COD'
                                  ),
                              })
                            }
                          >
                            <span>Laporkan Gagal Kirim / RTS</span>
                          </Button>
                        )}
                        {order.fulfillmentStatus === 'FAILED DELIVERY' && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              requestConfirm({
                                title: 'Tandai Paket Retur (RTS)',
                                message: `Ubah status pesanan ${order.orderNumber} menjadi Diretur ke gudang supplier?`,
                                confirmLabel: 'Ya, Tandai Retur',
                                danger: true,
                                onConfirm: () =>
                                  onAdvanceOrderStatus(
                                    order.id,
                                    'RETURNED',
                                    'Paket COD kembali ke gudang supplier (RTS final)'
                                  ),
                              })
                            }
                          >
                            <span>Tandai Paket Retur (RTS)</span>
                          </Button>
                        )}
                        {order.paymentStatus !== 'PAID' &&
                          order.fulfillmentStatus !== 'RETURNED' && (
                            <Button
                              size="sm"
                              onClick={() =>
                                requestConfirm({
                                  title: 'Catat Dana COD Cair (Settled)',
                                  message: `Konfirmasi pencairan dana COD pesanan ${order.orderNumber} sebesar ${formatIDR(order.totalOrderValue - ev.estimatedCodFee)} sudah diterima?`,
                                  confirmLabel: 'Ya, Catat Lunas',
                                  onConfirm: () =>
                                    onUpdatePaymentValidation(order.id, {
                                      paymentStatus: 'PAID',
                                      paymentReference: `REMIT-${order.trackingNumber || order.orderNumber.slice(-4)}`,
                                      markPaymentCheckDone: true,
                                      note: `Settlement COD cair dari ${order.shippingProvider} sebesar ${formatIDR(
                                        order.totalOrderValue - ev.estimatedCodFee
                                      )}`,
                                    }),
                                })
                              }
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              <span>Catat Dana COD Cair (Settled)</span>
                            </Button>
                          )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Surface>
    </div>
  );
}
