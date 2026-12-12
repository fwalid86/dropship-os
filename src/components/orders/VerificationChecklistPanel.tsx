import { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  MessageCircle,
  Play,
  ShieldCheck,
} from 'lucide-react';
import {
  Customer,
  Order,
  Product,
  Supplier,
  VerificationCheckKey,
} from '../../types/domain';
import {
  countCompletedVerificationChecks,
  evaluateOrderVerificationChecks,
  getAutoPassingCheckKeys,
  isCheckProcessVerified,
  VERIFICATION_CHECK_KEYS,
} from '../../utils/verificationChecklist';
import { formatDateID } from '../../utils/formatters';
import { WhatsAppQuickLaunchContext } from '../communication/WhatsAppQuickModal';
import { Button } from '../ui/Primitives';

interface VerificationChecklistPanelProps {
  order: Order;
  allBusinessOrders: Order[];
  customer?: Customer;
  suppliers: Supplier[];
  products: Product[];
  onExecuteProcess: (
    orderId: string,
    targetKey: VerificationCheckKey | 'ALL_ELIGIBLE'
  ) => void;
  onJumpToPaymentValidation?: () => void;
  onLaunchWa?: (ctx: WhatsAppQuickLaunchContext) => void;
}

export function VerificationChecklistPanel({
  order,
  allBusinessOrders,
  customer,
  suppliers,
  products,
  onExecuteProcess,
  onJumpToPaymentValidation,
  onLaunchWa,
}: VerificationChecklistPanelProps) {
  const audits = useMemo(
    () =>
      evaluateOrderVerificationChecks({
        order,
        allBusinessOrders,
        customer,
        suppliers,
        products,
      }),
    [order, allBusinessOrders, customer, suppliers, products]
  );

  const primarySupplierId = order.items[0]?.supplierId;
  const primarySupplier = suppliers.find((s) => s.id === primarySupplierId);

  const verifiedCount = VERIFICATION_CHECK_KEYS.filter((k) =>
    isCheckProcessVerified({ order, key: k })
  ).length;
  const legacyCount = countCompletedVerificationChecks(order.verificationChecklist);
  const completedCount = Math.max(verifiedCount, legacyCount);
  const totalCount = VERIFICATION_CHECK_KEYS.length;
  const progressPercent = Math.round((completedCount / totalCount) * 100);

  const unverifiedPassingKeys = useMemo(
    () =>
      getAutoPassingCheckKeys(audits).filter((k) => !isCheckProcessVerified({ order, key: k })),
    [audits, order]
  );

  const isInVerificationStage = order.fulfillmentStatus === 'VERIFICATION';
  const isComplete = completedCount === totalCount;

  return (
    <div
      className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
      data-testid="verification-checklist-panel"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Checklist Verifikasi Berbasis Bukti Proses
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200">
                {completedCount}/{totalCount}
              </span>{' '}
              proses teraudit sah · Centang terkunci otomatis hingga proses pemeriksaan selesai diverifikasi.
            </p>
          </div>
        </div>

        {unverifiedPassingKeys.length > 0 && (
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => onExecuteProcess(order.id, 'ALL_ELIGIBLE')}
          >
            <Play className="w-3.5 h-3.5" />
            <span>Verifikasi Otomatis ({unverifiedPassingKeys.length})</span>
          </Button>
        )}
      </div>

      <div className="w-full h-1.5 rounded-sm bg-slate-200 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full transition-all duration-200 ${
            isComplete ? 'bg-emerald-500' : 'bg-blue-600'
          }`}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
        {audits.map((item) => {
          const proof = order.verificationEvidence?.[item.key];
          const isVerified =
            Boolean(proof?.verified) && isCheckProcessVerified({ order, key: item.key, audit: item });
          const isStaleCheck = Boolean(order.verificationChecklist?.[item.key]) && !isVerified;

          return (
            <div
              key={item.key}
              data-testid={`verify-row-${item.key}`}
              className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <div
                  aria-label={isVerified ? 'Terverifikasi oleh proses' : 'Belum terverifikasi'}
                  className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                    isVerified
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : item.autoPassed
                        ? 'bg-white dark:bg-slate-950 border-blue-400 text-blue-500'
                        : 'bg-slate-100 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-400'
                  }`}
                >
                  {isVerified ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : item.autoPassed ? (
                    <Play className="w-3 h-3" />
                  ) : (
                    <Lock className="w-3 h-3" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        isVerified
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {item.label}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      ·{' '}
                      {isVerified
                        ? `Terverifikasi (${proof?.method})`
                        : item.autoPassed
                          ? 'Siap Diaudit'
                          : 'Syarat Belum Terpenuhi'}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {isVerified && proof ? proof.summary : item.auditDetail}
                  </p>

                  {isVerified && proof && (
                    <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 mt-0.5">
                      Bukti {proof.evidenceRef} · {proof.executedBy} ·{' '}
                      {formatDateID(proof.executedAt, true)}
                    </div>
                  )}

                  {isStaleCheck && (
                    <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>Butuh eksekusi ulang karena data atau bukti proses belum tercatat sah.</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action buttons tied directly to real process execution */}
              {!isVerified && (
                <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                  {item.key === 'payment' && (
                    <>
                      {item.autoPassed ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onExecuteProcess(order.id, 'payment')}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>Sahkan Bukti (Selesai)</span>
                        </Button>
                      ) : (
                        <>
                          {onJumpToPaymentValidation && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={onJumpToPaymentValidation}
                            >
                              <span>Validasi Bayar / COD</span>
                            </Button>
                          )}
                          {onLaunchWa && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                onLaunchWa({
                                  partyType: 'CUSTOMER',
                                  partyId: customer?.id || order.customerId,
                                  partyName: customer?.name || order.customerName,
                                  phone: customer?.whatsapp || customer?.phone || '',
                                  intent:
                                    order.paymentMethod === 'COD'
                                      ? 'KONFIRMASI_COD'
                                      : 'MINTA_BUKTI_BAYAR',
                                  orderId: order.id,
                                  markWaVerification:
                                    order.paymentMethod === 'COD' ? 'COD_CONFIRM' : undefined,
                                })
                              }
                            >
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                              <span>
                                {order.paymentMethod === 'COD'
                                  ? 'Konfirmasi COD (WA)'
                                  : 'Minta Bukti (WA)'}
                              </span>
                            </Button>
                          )}
                        </>
                      )}
                    </>
                  )}

                  {item.key === 'supplier_stock' && (
                    <>
                      {item.autoPassed && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onExecuteProcess(order.id, 'supplier_stock')}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>Tandai Stok Katalog Selesai</span>
                        </Button>
                      )}
                      {onLaunchWa && primarySupplier && (
                        <Button
                          size="sm"
                          variant={item.autoPassed ? 'ghost' : 'secondary'}
                          onClick={() =>
                            onLaunchWa({
                              partyType: 'SUPPLIER',
                              partyId: primarySupplier.id,
                              partyName: primarySupplier.name,
                              phone: primarySupplier.whatsapp || primarySupplier.phone,
                              intent: 'TANYA_STOK',
                              orderId: order.id,
                              markWaVerification: 'SUPPLIER_STOCK',
                            })
                          }
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Tanya Stok Supplier (WA)</span>
                        </Button>
                      )}
                    </>
                  )}

                  {(item.key === 'duplicate_customer' ||
                    item.key === 'address_courier' ||
                    item.key === 'margin') && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onExecuteProcess(order.id, item.key)}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>Tandai Audit Selesai</span>
                      </Button>
                      {item.key === 'duplicate_customer' && !item.autoPassed && onLaunchWa && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            onLaunchWa({
                              partyType: 'CUSTOMER',
                              partyId: customer?.id || order.customerId,
                              partyName: customer?.name || order.customerName,
                              phone: customer?.whatsapp || customer?.phone || '',
                              intent: 'KONFIRMASI_COD',
                              orderId: order.id,
                            })
                          }
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Klarifikasi Pembeli (WA)</span>
                        </Button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {isInVerificationStage && !isComplete && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400 pt-1">
          Seluruh 5 poin wajib teraudit sah (bukan centang manual) sebelum status diubah ke Terverifikasi.
        </p>
      )}
    </div>
  );
}
