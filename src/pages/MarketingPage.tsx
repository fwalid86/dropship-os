import { useMemo, useState } from 'react';
import { BookOpen, Calendar, Megaphone, Plus, Sparkles } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { formatIDR, formatPercent } from '../utils/formatters';
import {
  formatCampaignStatusLabel,
  formatContentStatusLabel,
  formatContentTypeLabel,
} from '../utils/processFlow';
import { Button, Modal, SectionHeader, Surface } from '../components/ui/Primitives';

export function MarketingPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const campaigns = useAppStore((s) => s.campaigns);
  const contents = useAppStore((s) => s.contents);
  const products = useAppStore((s) => s.products);
  const addCampaign = useAppStore((s) => s.addCampaign);
  const toggleCampaignStatus = useAppStore((s) => s.toggleCampaignStatus);
  const addContentItem = useAppStore((s) => s.addContentItem);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const pushToast = useAppStore((s) => s.pushToast);

  const [cmpModalOpen, setCmpModalOpen] = useState(false);
  const [cmpName, setCmpName] = useState('');
  const [cmpChannel, setCmpChannel] = useState<'Shopee' | 'TikTok Ads' | 'Instagram Ads'>('Shopee');
  const [cmpProductId, setCmpProductId] = useState('prod-1');
  const [cmpBudget, setCmpBudget] = useState(1000000);

  // AI Copy Generator state
  const [genMode, setGenMode] = useState<'caption' | 'description' | 'script'>('caption');
  const [genProductId, setGenProductId] = useState('prod-1');
  const [genChannel, setGenChannel] = useState('TikTok Shop / Reels');
  const [genTone, setGenTone] = useState('Informatif & Persuasif');
  const [genOutput, setGenOutput] = useState('');
  const [genSource, setGenSource] = useState<'gemini' | 'demo' | null>(null);
  const [genLoading, setGenLoading] = useState(false);

  const bizCampaigns = useMemo(
    () => campaigns.filter((c) => c.businessId === activeBusinessId),
    [campaigns, activeBusinessId]
  );
  const bizContents = useMemo(
    () => contents.filter((c) => c.businessId === activeBusinessId),
    [contents, activeBusinessId]
  );
  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );

  const totalSpent = bizCampaigns.reduce((s, c) => s + c.spent, 0);
  const totalAttributed = bizCampaigns.reduce((s, c) => s + c.attributedRevenue, 0);
  const blendedRoas = totalSpent > 0 ? totalAttributed / totalSpent : 0;

  const handleGenerateCopy = async () => {
    const product = bizProducts.find((p) => p.id === genProductId) || bizProducts[0];
    if (!product) return;
    setGenLoading(true);
    try {
      const res = await fetch('/api/ai/marketing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: genMode,
          productName: product.name,
          category: product.category,
          sellingPrice: product.sellingPrice,
          channel: genChannel,
          tone: genTone,
        }),
      });
      if (!res.ok) {
        throw new Error('SERVER_DEMO_FALLBACK');
      }
      const data = (await res.json()) as { source: 'gemini'; content: string };
      setGenOutput(data.content);
      setGenSource('gemini');
    } catch {
      // Clearly labeled Demo Mode fallback when server GEMINI_API_KEY is not configured
      const demoTemplates = {
        caption: `[MODE DEMO AI] Bikin aktivitas harian makin rapi dengan ${product.name}! Dirancang khusus untuk kebutuhan kategori ${product.category} dengan harga spesial ${formatIDR(product.sellingPrice)}. Stok terbatas—klik keranjang atau chat kami sekarang untuk pengiriman hari ini.`,
        description: `[MODE DEMO AI]\n${product.name}\n\nKeunggulan Produk:\n• Kategori: ${product.category}\n• Material pilihan & pengemasan aman dari supplier terverifikasi\n• Berat ringan (${product.weightGrams}g), hemat ongkos kirim\n\nHarga Promo: ${formatIDR(product.sellingPrice)}. Garansi tukar baru jika produk diterima cacat.`,
        script: `[MODE DEMO AI — Naskah Video 30 Detik]\n00-03s (Hook): "Masih sering ribet sama perlengkapan kerja yang berantakan?"\n03-18s (Solusi): Tunjukkan detail ${product.name} saat digunakan sehari-hari.\n18-25s (Penawaran): "Harganya cuma ${formatIDR(product.sellingPrice)} dan bisa kirim ke seluruh Indonesia."\n25-30s (CTA): "Cek keranjang sekarang sebelum stok batch ini habis!"`,
      };
      setGenOutput(demoTemplates[genMode]);
      setGenSource('demo');
    } finally {
      setGenLoading(false);
    }
  };

  const handleSaveToCalendar = () => {
    if (!genOutput.trim()) return;
    const prod = bizProducts.find((p) => p.id === genProductId);
    const title = `Materi ${genMode.toUpperCase()} — ${prod?.name || 'Produk'}`;
    const itemPayload = {
      title,
      platform: 'TikTok' as const,
      productId: genProductId,
      contentType:
        genMode === 'caption'
          ? ('CAPTION' as const)
          : genMode === 'description'
            ? ('DESCRIPTION' as const)
            : ('VIDEO_SCRIPT' as const),
      scheduledDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
      status: 'DRAFTED' as const,
      copyText: genOutput,
    };
    requestConfirm({
      title: 'Simpan Materi ke Kalender Konten',
      message: `Tambahkan "${title}" ke jadwal kalender konten?`,
      confirmLabel: 'Ya, Simpan ke Kalender',
      onConfirm: () => addContentItem(itemPayload),
    });
  };

  const handleCreateCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmpName.trim()) return;
    const campaignPayload = {
      name: cmpName.trim(),
      channelType: cmpChannel,
      productId: cmpProductId,
      budget: Number(cmpBudget),
      spent: 0,
      attributedRevenue: 0,
      clicks: 0,
      conversions: 0,
      status: 'ACTIVE' as const,
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
    };
    requestConfirm({
      title: 'Luncurkan Kampanye Iklan Baru',
      message: `Buat dan aktifkan kampanye "${campaignPayload.name}" di ${campaignPayload.channelType} dengan anggaran ${formatIDR(campaignPayload.budget)}?`,
      confirmLabel: 'Ya, Luncurkan Kampanye',
      onConfirm: () => {
        addCampaign(campaignPayload);
        setCmpModalOpen(false);
        setCmpName('');
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Pemasaran, Kampanye & Studio Konten
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pantau anggaran iklan, ROAS, kalender konten, serta generator materi promosi berbasis AI.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setActivePage('marketing-guide')}>
            <BookOpen className="w-3.5 h-3.5" />
            <span>Buka Panduan Pemasaran</span>
          </Button>
          <Button size="sm" onClick={() => setCmpModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            <span>Buat Kampanye</span>
          </Button>
        </div>
      </div>

      {/* Marketing KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Surface className="p-4">
          <div className="text-xs text-slate-400">Total Belanja Iklan</div>
          <div className="text-xl font-bold font-mono mt-1">{formatIDR(totalSpent)}</div>
        </Surface>
        <Surface className="p-4">
          <div className="text-xs text-slate-400">Omzet Teratribusi</div>
          <div className="text-xl font-bold font-mono mt-1 text-emerald-600 dark:text-emerald-400">
            {formatIDR(totalAttributed)}
          </div>
        </Surface>
        <Surface className="p-4">
          <div className="text-xs text-slate-400">Rata-rata ROAS</div>
          <div className="text-xl font-bold font-mono mt-1 text-blue-600 dark:text-blue-400">
            {blendedRoas.toFixed(2)}x
          </div>
        </Surface>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Campaigns Table */}
        <Surface className="xl:col-span-2 p-4 space-y-3">
          <SectionHeader title="Manajer Kampanye & ROI" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                  <th className="py-2 pr-3">Kampanye</th>
                  <th className="py-2 px-3">Kanal</th>
                  <th className="py-2 px-3 text-right">Terpakai / Budget</th>
                  <th className="py-2 px-3 text-right">ROI</th>
                  <th className="py-2 pl-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bizCampaigns.map((c) => {
                  const roi = c.spent > 0 ? ((c.attributedRevenue - c.spent) / c.spent) * 100 : 0;
                  return (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold">{c.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {c.clicks} klik · {c.conversions} konversi
                        </div>
                      </td>
                      <td className="py-2.5 px-3">{c.channelType}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatIDR(c.spent)} / {formatIDR(c.budget)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatPercent(roi)}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            requestConfirm({
                              title: 'Ubah Status Kampanye',
                              message: `Ubah status kampanye "${c.name}" dari ${formatCampaignStatusLabel(c.status)}?`,
                              confirmLabel: 'Ya, Ubah Status',
                              onConfirm: () => toggleCampaignStatus(c.id),
                            })
                          }
                        >
                          {formatCampaignStatusLabel(c.status)}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>

        {/* AI Content Generator */}
        <Surface className="p-4 space-y-3">
          <SectionHeader
            title="Generator Konten AI"
            subtitle={
              genSource === 'gemini'
                ? 'Terhubung ke Gemini AI Server'
                : genSource === 'demo'
                  ? 'Mode Demo (GEMINI_API_KEY belum aktif)'
                  : 'Caption, Deskripsi & Skrip Video'
            }
          />
          <div className="space-y-2.5 text-xs">
            <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
              {(
                [
                  ['caption', 'Caption'],
                  ['description', 'Deskripsi'],
                  ['script', 'Skrip Video'],
                ] as const
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setGenMode(m)}
                  className={`flex-1 py-1.5 rounded-md font-medium cursor-pointer ${
                    genMode === m
                      ? 'bg-white dark:bg-slate-800 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <select
              value={genProductId}
              onChange={(e) => setGenProductId(e.target.value)}
              aria-label="Pilih produk konten"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {bizProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={genChannel}
                onChange={(e) => setGenChannel(e.target.value)}
                placeholder="Kanal"
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
              <input
                type="text"
                value={genTone}
                onChange={(e) => setGenTone(e.target.value)}
                placeholder="Gaya bahasa"
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <Button
              size="sm"
              className="w-full"
              disabled={genLoading}
              onClick={handleGenerateCopy}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{genLoading ? 'Menyusun Materi...' : 'Buat Materi Promosi'}</span>
            </Button>

            {genOutput && (
              <div className="space-y-2 pt-1">
                <textarea
                  rows={5}
                  value={genOutput}
                  onChange={(e) => setGenOutput(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs leading-relaxed"
                />
                <div className="flex justify-between gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      navigator.clipboard?.writeText(genOutput);
                      pushToast({ title: 'Teks Disalin', variant: 'info' });
                    }}
                  >
                    Salin Teks
                  </Button>
                  <Button size="sm" onClick={handleSaveToCalendar}>
                    Simpan ke Kalender
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Surface>
      </div>

      {/* Content Calendar */}
      <Surface className="p-4 space-y-3">
        <SectionHeader title="Kalender Konten Terjadwal" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {bizContents.map((item) => (
            <div
              key={item.id}
              className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {item.scheduledDate}
                </span>
                <span>{formatContentStatusLabel(item.status)}</span>
              </div>
              <div className="font-semibold">{item.title}</div>
              <div className="text-[11px] text-slate-500">
                {item.platform} · {formatContentTypeLabel(item.contentType)}
              </div>
              <p className="text-slate-600 dark:text-slate-300 line-clamp-2">{item.copyText}</p>
            </div>
          ))}
        </div>
      </Surface>

      <Modal
        open={cmpModalOpen}
        onClose={() => setCmpModalOpen(false)}
        title="Buat Kampanye Iklan Baru"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateCampaign} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">Nama Kampanye</label>
            <input
              type="text"
              required
              value={cmpName}
              onChange={(e) => setCmpName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Kanal</label>
              <select
                value={cmpChannel}
                onChange={(e) => setCmpChannel(e.target.value as typeof cmpChannel)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="Shopee">Shopee Ads</option>
                <option value="TikTok Ads">TikTok Ads</option>
                <option value="Instagram Ads">Instagram Ads</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Anggaran (IDR)</label>
              <input
                type="number"
                min={50000}
                value={cmpBudget}
                onChange={(e) => setCmpBudget(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Produk Fokus</label>
            <select
              value={cmpProductId}
              onChange={(e) => setCmpProductId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {bizProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCmpModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">
              <Megaphone className="w-3.5 h-3.5" />
              <span>Luncurkan Kampanye</span>
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
