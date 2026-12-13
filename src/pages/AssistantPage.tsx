import { useMemo, useState } from 'react';
import { Bot, Check, CheckCircle2, Copy, Send, ShieldAlert } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { AiChatMessage } from '../types/domain';
import {
  buildAssistantDemoGroundedReply,
  buildEnrichedAssistantContext,
} from '../utils/assistantContext';
import { calculateDashboardMetrics, calculateUnitEconomics } from '../utils/businessLogic';
import { formatDateID, formatIDR } from '../utils/formatters';
import { FormattedAiText } from '../components/common/FormattedAiText';
import { Button, ConfirmDialog, SectionHeader, Surface } from '../components/ui/Primitives';

const SUGGESTED_QUESTIONS = [
  'Analisis ROAS kampanye iklan per kanal & iklan yang perlu dijeda.',
  'Kota & ekspedisi mana yang paling tinggi retur COD (RTS)?',
  'Varian produk mana yang stoknya menipis di supplier?',
  'Sarankan produk bermargin tipis yang perlu penyesuaian harga jual.',
  'Pesanan apa saja yang belum diproses oleh supplier?',
  'Supplier mana yang memiliki performa fulfillment paling lambat?',
];

export function AssistantPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const businesses = useAppStore((s) => s.businesses);
  const orders = useAppStore((s) => s.orders);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const transactions = useAppStore((s) => s.transactions);
  const campaigns = useAppStore((s) => s.campaigns);
  const aiMessages = useAppStore((s) => s.aiMessages);
  const appendAiMessage = useAppStore((s) => s.appendAiMessage);
  const markAiActionExecuted = useAppStore((s) => s.markAiActionExecuted);
  const updateProduct = useAppStore((s) => s.updateProduct);
  const advanceOrderStatus = useAppStore((s) => s.advanceOrderStatus);
  const recordTransaction = useAppStore((s) => s.recordTransaction);
  const pushToast = useAppStore((s) => s.pushToast);

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [pendingConfirmMsg, setPendingConfirmMsg] = useState<AiChatMessage | null>(null);

  const activeBiz = businesses.find((b) => b.id === activeBusinessId) || businesses[0];
  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );
  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );
  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );
  const bizPos = useMemo(
    () => purchaseOrders.filter((p) => p.businessId === activeBusinessId),
    [purchaseOrders, activeBusinessId]
  );
  const bizTx = useMemo(
    () => transactions.filter((t) => t.businessId === activeBusinessId),
    [transactions, activeBusinessId]
  );
  const bizCampaigns = useMemo(
    () => campaigns.filter((c) => c.businessId === activeBusinessId),
    [campaigns, activeBusinessId]
  );

  const metrics = useMemo(
    () => calculateDashboardMetrics(bizOrders, bizTx, bizPos),
    [bizOrders, bizTx, bizPos]
  );

  const enriched = useMemo(
    () =>
      buildEnrichedAssistantContext({
        orders: bizOrders,
        products: bizProducts,
        campaigns: bizCampaigns,
      }),
    [bizOrders, bizProducts, bizCampaigns]
  );

  const unprocessedOrders = useMemo(
    () =>
      bizOrders.filter(
        (o) =>
          o.fulfillmentStatus === 'NEW' ||
          o.fulfillmentStatus === 'VERIFICATION' ||
          o.fulfillmentStatus === 'VERIFIED' ||
          o.fulfillmentStatus === 'WAITING FOR SUPPLIER'
      ),
    [bizOrders]
  );

  const productMargins = useMemo(
    () =>
      bizProducts
        .map((p) => {
          const cost = p.supplierLinks[0]?.purchasePrice ?? 0;
          const econ = calculateUnitEconomics({
            sellingPrice: p.sellingPrice,
            purchaseCost: cost,
            marketplaceFeePercent: p.estimatedMarketplaceFeePercent,
            shippingSubsidy: p.estimatedShippingSubsidy,
            adCostPerUnit: p.estimatedAdCostPerUnit,
          });
          return { product: p, econ };
        })
        .sort((a, b) => b.econ.estimatedNetProfitPerUnit - a.econ.estimatedNetProfitPerUnit),
    [bizProducts]
  );

  const slowestSupplier = useMemo(
    () => [...bizSuppliers].sort((a, b) => b.avgProcessingHours - a.avgProcessingHours)[0],
    [bizSuppliers]
  );

  const buildDemoGroundedReply = (question: string): Omit<AiChatMessage, 'id' | 'timestamp'> => {
    const q = question.toLowerCase();

    if (q.includes('belum diproses') || (q.includes('supplier') && q.includes('pesanan'))) {
      const sample = unprocessedOrders.slice(0, 4);
      return {
        role: 'assistant',
        source: 'demo',
        content: `[Mode Demo Analisis Lokal] Terdapat ${unprocessedOrders.length} pesanan yang belum diproses supplier (${sample.map((o) => o.orderNumber).join(', ') || 'nihil'}). Segera terbitkan Purchase Order di modul Fulfillment agar tidak melewati batas waktu pengiriman marketplace.`,
        highlights: [
          `Total antrean belum diproses: ${unprocessedOrders.length} pesanan`,
          `Nilai pesanan tertunda: ${formatIDR(unprocessedOrders.reduce((s, o) => s + o.totalOrderValue, 0))}`,
        ],
      };
    }

    if (q.includes('terburuk') || q.includes('lambat') || q.includes('performa')) {
      return {
        role: 'assistant',
        source: 'demo',
        content: `[Mode Demo Analisis Lokal] Supplier dengan waktu pemrosesan terlama saat ini adalah ${slowestSupplier?.name} (${slowestSupplier?.city}) dengan rata-rata ${slowestSupplier?.avgProcessingHours} jam dan ${slowestSupplier?.lateShipmentsCount} kali keterlambatan pengiriman.`,
        highlights: [
          `Rata-rata proses: ${slowestSupplier?.avgProcessingHours} jam`,
          `Rating saat ini: ${slowestSupplier?.rating}/5 · Komplain: ${slowestSupplier?.complaintsCount}`,
        ],
        suggestedAction: slowestSupplier
          ? {
              type: 'SEND_SUPPLIER_REMINDER',
              title: `Kirim Pengingat SLA ke ${slowestSupplier.name}`,
              description: `Catat log pengingat evaluasi waktu pemrosesan ke ${slowestSupplier.name}.`,
              requiresConfirmation: true,
              targetId: slowestSupplier.id,
            }
          : undefined,
      };
    }

    const lowMargin = productMargins[productMargins.length - 1]?.product;
    const grounded = buildAssistantDemoGroundedReply({
      question,
      enriched,
      metrics,
      businessName: activeBiz?.name || 'Toko Utama',
      topProduct: lowMargin
        ? { id: lowMargin.id, name: lowMargin.name, sellingPrice: lowMargin.sellingPrice }
        : undefined,
    });

    return {
      role: 'assistant',
      source: 'demo',
      content: grounded.reply,
      highlights: grounded.highlights,
      nextSteps: grounded.nextSteps,
      suggestedAction: grounded.suggestedAction,
    };
  };

  const sendQuestion = async (text: string) => {
    if (!text.trim()) return;
    const now = new Date().toISOString();
    const userMsg: AiChatMessage = {
      id: `ai-u-${Date.now()}`,
      role: 'user',
      content: text.trim(),
      timestamp: now,
    };
    appendAiMessage(userMsg);
    setInput('');
    setLoading(true);

    try {
      const businessContext = {
        metrics,
        ...enriched,
        unprocessedOrderNumbers: unprocessedOrders.slice(0, 8).map((o) => ({
          orderNumber: o.orderNumber,
          status: o.fulfillmentStatus,
          customer: o.customerName,
          total: o.totalOrderValue,
        })),
        topProductsByNetProfit: productMargins.slice(0, 5).map((m) => ({
          id: m.product.id,
          name: m.product.name,
          sellingPrice: m.product.sellingPrice,
          grossProfitPerUnit: m.econ.grossProfitPerUnit,
          estimatedNetProfitPerUnit: m.econ.estimatedNetProfitPerUnit,
        })),
        lowestMarginProduct: productMargins[productMargins.length - 1]
          ? {
              id: productMargins[productMargins.length - 1].product.id,
              name: productMargins[productMargins.length - 1].product.name,
              sellingPrice: productMargins[productMargins.length - 1].product.sellingPrice,
              estimatedNetProfitPerUnit:
                productMargins[productMargins.length - 1].econ.estimatedNetProfitPerUnit,
            }
          : null,
        suppliers: bizSuppliers.map((s) => ({
          id: s.id,
          name: s.name,
          avgProcessingHours: s.avgProcessingHours,
          lateShipments: s.lateShipmentsCount,
          rating: s.rating,
        })),
      };

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text.trim(),
          businessContext,
          history: aiMessages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok) throw new Error('DEMO_FALLBACK');
      const data = await res.json();
      appendAiMessage({
        id: `ai-a-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        highlights: Array.isArray(data.highlights) ? data.highlights : undefined,
        nextSteps: Array.isArray(data.nextSteps) ? data.nextSteps : undefined,
        source: 'gemini',
        suggestedAction:
          data.suggestedAction && data.suggestedAction.type !== 'NONE'
            ? data.suggestedAction
            : undefined,
        timestamp: new Date().toISOString(),
      });
    } catch {
      const demo = buildDemoGroundedReply(text.trim());
      appendAiMessage({
        id: `ai-a-${Date.now()}`,
        ...demo,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setLoading(false);
    }
  };

  const executeConfirmedAction = (msg: AiChatMessage) => {
    const act = msg.suggestedAction;
    if (!act) return;

    if (act.type === 'ADJUST_PRICE' && act.targetId && act.payloadValue) {
      const targetProd = bizProducts.find((p) => p.id === act.targetId);
      const nextSellingPrice =
        targetProd && act.payloadValue < targetProd.sellingPrice * 0.5
          ? targetProd.sellingPrice + act.payloadValue
          : act.payloadValue;
      updateProduct(act.targetId, { sellingPrice: nextSellingPrice });
    } else if (act.type === 'CANCEL_ORDER' && act.targetId) {
      advanceOrderStatus(act.targetId, 'CANCELLED', 'Dibatalkan melalui konfirmasi Asisten AI');
    } else if (act.type === 'RECORD_EXPENSE' && act.payloadValue) {
      recordTransaction({
        date: new Date().toISOString(),
        category: 'OPERASIONAL',
        description: act.title,
        amount: act.payloadValue,
        type: 'OUTFLOW',
        paymentMethod: 'TRANSFER_BCA',
        status: 'SETTLED',
        sourceType: 'ACTUAL',
      });
    } else {
      pushToast({
        title: `Aksi "${act.title}" Dicatat`,
        description: 'Tindakan disetujui dan disimpan ke log operasional.',
        variant: 'info',
      });
    }
    markAiActionExecuted(msg.id);
  };

  const topChannelRoas = enriched.campaignRoasByChannel[0];
  const topRtsCity = enriched.codRtsByCity[0];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Asisten Bisnis AI</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Terhubung dengan metrik ROAS kampanye, tingkat retur COD per kota/kurir, stok supplier menipis, dan margin produk aktual.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[560px]">
        {/* Chat Interface */}
        <Surface className="lg:col-span-8 flex flex-col min-w-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold">
              <Bot className="w-4 h-4 text-blue-500 shrink-0" />
              <span>Asisten Analitik Dropship OS</span>
            </span>
            <span className="text-slate-400">
              Konteks: {bizOrders.length} Order · {bizProducts.length} Produk · {bizCampaigns.length} Kampanye
            </span>
          </div>

          <div className="flex-1 p-4 space-y-4 overflow-y-auto overflow-x-hidden max-h-[520px]">
            {aiMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col min-w-0 w-full ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`w-fit max-w-[85%] min-w-0 overflow-hidden break-words rounded-xl px-4 py-3 text-xs leading-relaxed space-y-2.5 ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700/70'
                  }`}
                >
                  <FormattedAiText
                    text={msg.content}
                    mode="markdown"
                    inverted={msg.role === 'user'}
                  />

                  {msg.highlights && msg.highlights.length > 0 && (
                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/70 space-y-1.5 min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Angka Kunci
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] min-w-0">
                        {msg.highlights.map((h, i) => {
                          const colonIdx = h.indexOf(':');
                          if (colonIdx > 0 && colonIdx < 36) {
                            const label = h.slice(0, colonIdx).trim();
                            const val = h.slice(colonIdx + 1).trim();
                            return (
                              <div
                                key={i}
                                className="px-2.5 py-1.5 rounded-lg bg-white/75 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/60 flex flex-col gap-0.5 min-w-0"
                              >
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 break-words">
                                  {label}
                                </span>
                                <span className="font-semibold text-slate-900 dark:text-white break-words [overflow-wrap:anywhere]">
                                  {val}
                                </span>
                              </div>
                            );
                          }
                          return (
                            <div
                              key={i}
                              className="px-2.5 py-1.5 rounded-lg bg-white/75 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/60 min-w-0"
                            >
                              <FormattedAiText text={h} mode="chat" />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {msg.nextSteps && msg.nextSteps.length > 0 && (
                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/70 space-y-1 text-[11px] min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                        Langkah Disarankan
                      </div>
                      <ol className="space-y-1 min-w-0">
                        {msg.nextSteps.map((step, sIdx) => (
                          <li key={sIdx} className="flex items-start gap-1.5 min-w-0">
                            <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                              {sIdx + 1}.
                            </span>
                            <div className="flex-1 min-w-0 break-words">
                              <FormattedAiText text={step} mode="chat" />
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {msg.suggestedAction && (
                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span className="break-words">{msg.suggestedAction.title}</span>
                      </div>
                      {msg.suggestedAction.executed ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-500 font-semibold shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Dijalankan
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => setPendingConfirmMsg(msg)}
                        >
                          Konfirmasi &amp; Jalankan
                        </Button>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400 mt-1">
                  <span>
                    {msg.role === 'assistant'
                      ? msg.source === 'gemini'
                        ? 'Gemini AI'
                        : 'Analisis Data Lokal'
                      : 'Anda'}{' '}
                    · {formatDateID(msg.timestamp, true)}
                  </span>
                  {msg.role === 'assistant' && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(msg.content);
                        setCopiedMsgId(msg.id);
                        setTimeout(() => setCopiedMsgId(null), 1500);
                      }}
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-blue-500 cursor-pointer"
                    >
                      {copiedMsgId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-500" />
                          <span className="text-emerald-500">Disalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(input);
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tanyakan ROAS iklan, RTS COD kota, stok menipis, atau strategi margin..."
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
            <Button type="submit" size="sm" disabled={loading}>
              <Send className="w-3.5 h-3.5" />
              <span>{loading ? 'Menganalisis...' : 'Kirim'}</span>
            </Button>
          </form>
        </Surface>

        {/* Right Sidebar: Suggested Prompts & Enriched Insight Cards */}
        <div className="lg:col-span-4 min-w-0 space-y-4">
          <Surface className="p-4 space-y-3">
            <SectionHeader title="Pertanyaan Cepat" />
            <div className="space-y-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendQuestion(q)}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </Surface>

          <Surface data-testid="assistant-enriched-context" className="p-4 space-y-2.5 text-xs">
            <SectionHeader title="Sinyal Konteks Bisnis Live" />
            <div className="flex justify-between">
              <span className="text-slate-400">Pesanan Belum Diproses</span>
              <span className="font-mono font-semibold">{unprocessedOrders.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Laba Bersih Aktual</span>
              <span className="font-mono font-semibold text-emerald-500">
                {formatIDR(metrics.netProfit)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">ROAS Kanal Terbaik</span>
              <span className="font-mono font-semibold">
                {topChannelRoas ? `${topChannelRoas.channel} (${topChannelRoas.roas}x)` : '-'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Kota RTS COD Tertinggi</span>
              <span className="font-mono font-semibold text-amber-500">
                {topRtsCity ? `${topRtsCity.city} (${topRtsCity.rtsRatePercent}%)` : '-'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Varian Stok Menipis</span>
              <span className="font-mono font-semibold text-red-500">
                {enriched.lowStockVariants.length} varian
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Produk Margin Tipis (&lt;15%)</span>
              <span className="font-mono font-semibold">
                {enriched.thinOrNegativeMarginProducts.length} SKU
              </span>
            </div>
          </Surface>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingConfirmMsg)}
        onClose={() => setPendingConfirmMsg(null)}
        onConfirm={() => {
          if (pendingConfirmMsg) executeConfirmedAction(pendingConfirmMsg);
        }}
        title="Konfirmasi Aksi Asisten AI"
        message={
          pendingConfirmMsg?.suggestedAction?.description ||
          'Konfirmasi untuk mengeksekusi tindakan bisnis ini.'
        }
        confirmLabel="Ya, Eksekusi Aksi"
      />
    </div>
  );
}
