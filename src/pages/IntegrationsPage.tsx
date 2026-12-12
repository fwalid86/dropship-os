import { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ClipboardCopy,
  CreditCard,
  ExternalLink,
  MessageSquare,
  Plug,
  RefreshCw,
  ShieldCheck,
  Store,
  Truck,
  Wifi,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { RajaOngkirServiceRate } from '../types/domain';
import { DEFAULT_AI_CHAT_AGENT_CONFIG } from '../utils/aiChatAgent';
import { DEFAULT_COMMUNICATION_CONFIG } from '../utils/communicationTemplates';
import { formatIDR } from '../utils/formatters';
import {
  computeSandboxRajaOngkirRates,
  RAJAONGKIR_CITIES,
  SupportedCourierCode,
} from '../utils/rajaongkir';
import { Button, SectionHeader, Surface } from '../components/ui/Primitives';

type PlatformTabId =
  | 'fonnte'
  | 'whatsapp_cloud_api'
  | 'rajaongkir'
  | 'marketplace'
  | 'payment'
  | 'ai_agent';

interface ProviderHealth {
  configured: boolean;
  connected?: boolean;
  mode: 'LIVE' | 'SANDBOX';
  detail?: string;
  deviceLabel?: string;
}

interface RajaOngkirHealth {
  configured: boolean;
  accountType: 'starter' | 'basic' | 'pro';
  mode: 'LIVE' | 'SANDBOX';
  detail: string;
}

interface IntegrationGuide {
  title: string;
  subtitle: string;
  envVars: Array<{ name: string; description: string }>;
  endpoints: Array<{ method: string; path: string; note: string }>;
  steps: Array<{ title: string; detail: string }>;
}

const PLATFORM_GUIDES: Record<PlatformTabId, IntegrationGuide> = {
  fonnte: {
    title: 'Panduan Integrasi WhatsApp Gateway (Fonnte)',
    subtitle: 'Menghubungkan nomor WhatsApp operasional untuk kirim pesan & terima balasan supplier/pembeli 2 arah.',
    envVars: [
      {
        name: 'FONNTE_TOKEN',
        description: 'Token API Device dari dashboard Fonnte (Menu Device -> Token).',
      },
    ],
    endpoints: [
      { method: 'POST', path: '/api/communication/send', note: 'Dispatch pesan keluar ke Pembeli & Supplier' },
      { method: 'POST', path: '/api/webhooks/fonnte', note: 'Callback Webhook pesan masuk dari Fonnte' },
    ],
    steps: [
      {
        title: '1. Siapkan Perangkat WhatsApp di Dashboard Fonnte',
        detail: 'Masuk ke akun Fonnte, tambahkan perangkat baru, lalu scan QR WhatsApp bisnis Anda hingga status device menunjukkan Connected.',
      },
      {
        title: '2. Salin Token API Device ke Environment Server',
        detail: 'Buka menu Device -> Token di Fonnte dan simpan ke variabel lingkungan server FONNTE_TOKEN di file .env (tanpa memasukkan secret ke browser).',
      },
      {
        title: '3. Daftarkan Webhook Inbound untuk Alur 2 Arah',
        detail: 'Isi URL Webhook di pengaturan device Fonnte dengan domain aplikasi + /api/webhooks/fonnte agar balasan pembeli & stok supplier otomatis masuk ke Inbox.',
      },
      {
        title: '4. Aktifkan Provider Fonnte & Uji Koneksi',
        detail: 'Pilih Fonnte sebagai provider aktif di panel ini lalu klik "Uji Koneksi Server" untuk memverifikasi status LIVE atau SANDBOX.',
      },
      {
        title: '5. Uji Alur Cek Stok Supplier & Konfirmasi Pembeli',
        detail: 'Kirim pesan Tanya Stok dari Wizard Pesanan atau Inbox; status stok otomatis menunggu balasan supplier dan diproses oleh Agen AI Chat.',
      },
    ],
  },
  whatsapp_cloud_api: {
    title: 'Panduan Integrasi WhatsApp Business Cloud API (Meta)',
    subtitle: 'Koneksi resmi Graph API Meta v21.0 untuk skala tinggi dengan dukungan template Utility terverifikasi.',
    envVars: [
      {
        name: 'WA_CLOUD_ACCESS_TOKEN',
        description: 'Permanent System User Access Token dari Meta Business Suite.',
      },
      {
        name: 'WA_CLOUD_PHONE_NUMBER_ID',
        description: 'ID nomor telepon WhatsApp Business terdaftar pada aplikasi Meta.',
      },
      {
        name: 'WA_CLOUD_VERIFY_TOKEN',
        description: 'Token verifikasi webhook bebas untuk validasi handshake GET Meta.',
      },
    ],
    endpoints: [
      { method: 'GET', path: '/api/webhooks/whatsapp-cloud', note: 'Verifikasi Challenge Hub Meta' },
      { method: 'POST', path: '/api/webhooks/whatsapp-cloud', note: 'Penerima event chat masuk & status pengiriman' },
    ],
    steps: [
      {
        title: '1. Buat Aplikasi WhatsApp di Meta for Developers',
        detail: 'Buat App tipe Business di developers.facebook.com dan aktifkan produk WhatsApp pada dashboard aplikasi.',
      },
      {
        title: '2. Hubungkan Nomor Bisnis & Buat System User Token',
        detail: 'Tambahkan nomor resmi pada Meta Business Manager dan buat Permanent Token dengan permission whatsapp_business_messaging.',
      },
      {
        title: '3. Konfigurasi Variabel Environment Server',
        detail: 'Set WA_CLOUD_ACCESS_TOKEN, WA_CLOUD_PHONE_NUMBER_ID, dan WA_CLOUD_VERIFY_TOKEN di environment server Anda.',
      },
      {
        title: '4. Verifikasi Webhook Callback Meta',
        detail: 'Masukkan URL /api/webhooks/whatsapp-cloud serta Verify Token yang sama di panel Configuration -> Webhook Meta, lalu subscribe field messages.',
      },
      {
        title: '5. Sinkronkan Template UTILITY & Beralih Provider',
        detail: 'Pastikan template utility (status pesanan, invoice, konfirmasi COD, tanya stok) disetujui Meta lalu klik Aktifkan WA Cloud API.',
      },
    ],
  },
  rajaongkir: {
    title: 'Panduan Integrasi RajaOngkir (Cek Ongkir Otomatis)',
    subtitle: 'Hitung estimasi biaya kirim & ETD aktual dari kota gudang supplier ke kota pembeli sebelum rilis PO.',
    envVars: [
      {
        name: 'RAJAONGKIR_API_KEY',
        description: 'API Key resmi dari dashboard RajaOngkir / Komerce Ongkir.',
      },
      {
        name: 'RAJAONGKIR_ACCOUNT_TYPE',
        description: 'Tipe akun: starter (JNE/POS/TIKI), basic, atau pro.',
      },
    ],
    endpoints: [
      { method: 'GET', path: '/api/logistics/rajaongkir/status', note: 'Cek kesiapan API key & mode server' },
      { method: 'GET', path: '/api/logistics/rajaongkir/cities', note: 'Daftar kota asal & tujuan Indonesia' },
      { method: 'POST', path: '/api/logistics/rajaongkir/cost', note: 'Hitung ongkos kirim JNE, SiCepat, J&T, Anteraja' },
    ],
    steps: [
      {
        title: '1. Daftar Akun RajaOngkir & Dapatkan API Key',
        detail: 'Buat akun di RajaOngkir (Starter gratis atau Basic/Pro untuk multi-kurir) dan salin API Key dari halaman Panel Akun.',
      },
      {
        title: '2. Simpan Kredensial ke Server Environment',
        detail: 'Tambahkan RAJAONGKIR_API_KEY dan RAJAONGKIR_ACCOUNT_TYPE pada .env server. Jika belum disetel, aplikasi otomatis menjalankan kalkulasi simulasi deterministik.',
      },
      {
        title: '3. Gunakan Kalkulator Cek Ongkir di 3 Titik Strategis',
        detail: 'RajaOngkir terpasang di Modal Buat Pesanan (auto-isi ongkir tagihan), Modal Detail Pesanan, dan Wizard Tahap Audit Alamat & Kurir.',
      },
      {
        title: '4. Deteksi Selisih Ongkir (Margin Leakage Alert)',
        detail: 'Sistem membandingkan ongkir yang dibayar pembeli dengan tarif aktual RajaOngkir agar profit dropship tidak tergerus subsidi ongkir.',
      },
      {
        title: '5. Terapkan Pilihan Kurir ke Pesanan',
        detail: 'Klik Terapkan pada hasil cek ongkir di Detail atau Wizard untuk memperbarui kurir pengiriman dan mencatat log RajaOngkir di pesanan.',
      },
    ],
  },
  marketplace: {
    title: 'Panduan Integrasi Kanal Penjualan (Marketplace & Toko)',
    subtitle: 'Sinkronisasi pesanan masuk, potongan komisi marketplace, dan biaya layanan dari Shopee, Tokopedia, TikTok Shop, dan Lazada.',
    envVars: [
      {
        name: 'SHOPEE_PARTNER_KEY / TOKOPEDIA_FS_ID',
        description: 'Opsional saat menyambungkan Open Platform API marketplace secara langsung.',
      },
    ],
    endpoints: [
      { method: 'POST', path: '/api/orders/import-csv', note: 'Sinkronisasi cepat laporan ekspor seller center' },
    ],
    steps: [
      {
        title: '1. Daftarkan Toko pada Modul Kanal Penjualan',
        detail: 'Buka halaman Kanal Penjualan untuk memastikan setiap toko (Shopee, Tokopedia, TikTok Shop, Lazada, Website) sudah memiliki persentase komisi dan biaya admin akurat.',
      },
      {
        title: '2. Petakan SKU Produk Master dengan SKU Marketplace',
        detail: 'Samakan kode SKU varian produk di katalog agar pesanan yang masuk otomatis memicu hitungan HPP dan supplier yang tepat.',
      },
      {
        title: '3. Sinkronisasi Pesanan Masuk (API Webhook / Impor CSV)',
        detail: 'Gunakan sinkronisasi otomatis atau ekspor CSV harian dari Seller Center untuk memasukkan pesanan ke tabel 1. Pesanan Masuk.',
      },
      {
        title: '4. Aktifkan Filter Escrow Otomatis',
        detail: 'Pesanan marketplace bertipe MARKETPLACE_ESCROW otomatis ditandai lunas terverifikasi kanal namun tetap menunggu pengecekan stok supplier.',
      },
      {
        title: '5. Pantau Laba Bersih Setelah Komisi',
        detail: 'Setiap pesanan otomatis menghitung potongan komisi kanal sehingga laporan laba rugi tetap akurat.',
      },
    ],
  },
  payment: {
    title: 'Panduan Integrasi Payment Gateway & Mutasi Transfer',
    subtitle: 'Kelola verifikasi pembayaran otomatis Midtrans/Xendit maupun klaim transfer bank manual dengan pengesahan Admin.',
    envVars: [
      {
        name: 'PAYMENT_WEBHOOK_SECRET',
        description: 'Signature key untuk validasi callback server dari Midtrans / Xendit.',
      },
    ],
    endpoints: [
      { method: 'POST', path: '/api/payments/webhook', note: 'Callback status settlement VA / QRIS / E-Wallet' },
    ],
    steps: [
      {
        title: '1. Pisahkan Jalur Otomatis (VA/QRIS/Escrow) dan Manual Transfer',
        detail: 'Pembayaran via Virtual Account atau QRIS yang sudah terverifikasi gateway dapat langsung diloloskan, sedangkan Transfer Bank manual wajib dicek mutasinya.',
      },
      {
        title: '2. Atur Guard Klaim Pembayaran via Chat AI',
        detail: 'Saat pelanggan mengirim bukti/klaim transfer melalui WhatsApp, Agen AI Chat menandai pesanan sebagai CLAIMED_PENDING_ADMIN — tidak langsung lunas sebelum Admin mengesahkan.',
      },
      {
        title: '3. Validasi Mutasi oleh Admin',
        detail: 'Admin memeriksa notifikasi pada halaman 2. Cek Bayar & COD, Inbox Log AI, atau Detail Pesanan lalu klik "Sahkan Lunas (Admin)".',
      },
      {
        title: '4. Terapkan Mitigasi Risiko COD',
        detail: 'Pesanan COD melewati skor 6 faktor dan membutuhkan konfirmasi "SIAP TERIMA" via WhatsApp atau DP keamanan sebelum rilis PO.',
      },
      {
        title: '5. Kunci Rilis PO Sebelum Pembayaran Sah',
        detail: 'Wizard operasional menahan tombol Terbitkan PO ke Supplier sampai tahap verifikasi pembayaran dan stok supplier berstatus aman.',
      },
    ],
  },
  ai_agent: {
    title: 'Panduan Integrasi & Otomasi Agen AI Chat',
    subtitle: 'Otomasi pembacaan chat masuk pembeli & supplier memakai Gemini AI dengan fallback Rule Engine deterministik.',
    envVars: [
      {
        name: 'GEMINI_API_KEY',
        description: 'API Key Gemini di environment server untuk klasifikasi intent & penyusunan balasan cerdas.',
      },
    ],
    endpoints: [
      { method: 'POST', path: '/api/ai/agent-process', note: 'Klasifikasi intent chat masuk & rancangan aksi order' },
      { method: 'GET', path: '/api/health', note: 'Status kesiapan model Gemini AI pada server' },
    ],
    steps: [
      {
        title: '1. Pastikan GEMINI_API_KEY Tersedia di Server (Opsional)',
        detail: 'Jika GEMINI_API_KEY aktif, Agen AI menggunakan Gemini untuk memahami variasi bahasa pembeli dan supplier. Jika kosong, sistem memakai Rule Engine deterministik.',
      },
      {
        title: '2. Aktifkan / Nonaktifkan Agen AI Secara Global atau Per Chat',
        detail: 'Gunakan saklar Master Agen AI di halaman Integrasi atau Inbox. Anda juga dapat mematikan AI untuk percakapan tertentu jika ingin ditangani penuh oleh CS.',
      },
      {
        title: '3. Alur Klaim Bayar Pembeli -> Wajib Konfirmasi Admin',
        detail: 'Jika pembeli chat "sudah transfer", AI membalas sopan bahwa pembayaran sedang dicek tim Finance dan mengubah status klaim menjadi Menunggu Konfirmasi Admin.',
      },
      {
        title: '4. Alur Cek Stok WhatsApp -> Menunggu Respons Supplier',
        detail: 'Mengirim Tanya Stok ke supplier tidak langsung mencentang verifikasi stok; status order berubah menjadi Menunggu Respons Supplier hingga balasan WA tiba.',
      },
      {
        title: '5. Deteksi Stok Ready vs Kosong & Penyesuaian Wizard',
        detail: 'Jika supplier membalas Ready, AI meloloskan cek stok. Jika Kosong/Parsial, AI memblokir PO dan Wizard menampilkan opsi Alihkan ke Supplier Cadangan atau Kabari Pembeli.',
      },
    ],
  },
};

export function IntegrationsPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const channels = useAppStore((s) => s.channels);
  const orders = useAppStore((s) => s.orders);
  const communicationConfig =
    useAppStore((s) => s.communicationConfig) || DEFAULT_COMMUNICATION_CONFIG;
  const updateCommunicationConfig = useAppStore((s) => s.updateCommunicationConfig);
  const aiAgentConfig = useAppStore((s) => s.aiAgentConfig) || DEFAULT_AI_CHAT_AGENT_CONFIG;
  const toggleAiAgentGlobal = useAppStore((s) => s.toggleAiAgentGlobal);
  const updateAiAgentConfig = useAppStore((s) => s.updateAiAgentConfig);
  const serverAiAvailable = useAppStore((s) => s.serverAiAvailable);
  const setServerAiAvailable = useAppStore((s) => s.setServerAiAvailable);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const pushToast = useAppStore((s) => s.pushToast);

  const [activeTab, setActiveTab] = useState<PlatformTabId>('fonnte');

  const [waHealth, setWaHealth] = useState<{
    fonnte?: ProviderHealth;
    whatsapp_cloud_api?: ProviderHealth;
  }>({});
  const [rajaStatus, setRajaStatus] = useState<RajaOngkirHealth | null>(null);
  const [testingWa, setTestingWa] = useState(false);
  const [testingRaja, setTestingRaja] = useState(false);

  // RajaOngkir calculator state
  const [originId, setOriginId] = useState('23'); // Bandung
  const [destId, setDestId] = useState('153'); // Jakarta Selatan
  const [weightGrams, setWeightGrams] = useState(1000);
  const [courierCode, setCourierCode] = useState<SupportedCourierCode>('jne');
  const [calcRates, setCalcRates] = useState<RajaOngkirServiceRate[]>([]);
  const [calcMode, setCalcMode] = useState<'LIVE' | 'SANDBOX'>('SANDBOX');
  const [calculating, setCalculating] = useState(false);

  const bizChannels = useMemo(
    () => channels.filter((c) => c.businessId === activeBusinessId),
    [channels, activeBusinessId]
  );
  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );
  const pendingAdminClaimCount = useMemo(
    () =>
      bizOrders.filter(
        (o) => o.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' && o.paymentStatus !== 'PAID'
      ).length,
    [bizOrders]
  );

  const loadDiagnostics = async () => {
    try {
      const [commRes, rajaRes, healthRes] = await Promise.all([
        fetch('/api/communication/status'),
        fetch('/api/logistics/rajaongkir/status'),
        fetch('/api/health'),
      ]);
      if (commRes.ok) {
        const commJson = (await commRes.json()) as {
          health?: { fonnte?: ProviderHealth; whatsapp_cloud_api?: ProviderHealth };
        };
        if (commJson.health) setWaHealth(commJson.health);
      }
      if (rajaRes.ok) {
        const rajaJson = (await rajaRes.json()) as RajaOngkirHealth;
        setRajaStatus(rajaJson);
      }
      if (healthRes.ok) {
        const healthJson = (await healthRes.json()) as { aiConfigured?: boolean };
        setServerAiAvailable(Boolean(healthJson.aiConfigured));
      }
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    void loadDiagnostics();
  }, []);

  const handleTestWa = async (provider: 'fonnte' | 'whatsapp_cloud_api') => {
    setTestingWa(true);
    try {
      const res = await fetch('/api/communication/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
      const json = (await res.json()) as { mode?: string; detail?: string };
      await loadDiagnostics();
      pushToast({
        title: `Uji Koneksi ${provider === 'fonnte' ? 'Fonnte' : 'WA Cloud API'} (${json.mode || 'SANDBOX'})`,
        description: json.detail || 'Pemeriksaan server selesai.',
        variant: 'info',
      });
    } finally {
      setTestingWa(false);
    }
  };

  const handleTestRajaOngkir = async () => {
    setTestingRaja(true);
    try {
      const res = await fetch('/api/logistics/rajaongkir/status');
      if (res.ok) {
        const json = (await res.json()) as RajaOngkirHealth;
        setRajaStatus(json);
        pushToast({
          title: `Status RajaOngkir (${json.mode})`,
          description: json.detail,
          variant: json.configured ? 'success' : 'info',
        });
      }
    } finally {
      setTestingRaja(false);
    }
  };

  const handleCalculateRajaOngkir = async () => {
    setCalculating(true);
    try {
      const res = await fetch('/api/logistics/rajaongkir/cost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originCityId: originId,
          destinationCityId: destId,
          weightGrams,
          courier: courierCode,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          mode?: 'LIVE' | 'SANDBOX';
          rates?: RajaOngkirServiceRate[];
        };
        if (json.rates && json.rates.length > 0) {
          setCalcRates(json.rates);
          setCalcMode(json.mode || 'SANDBOX');
          return;
        }
      }
    } catch {
      // fallback
    } finally {
      setCalculating(false);
    }
    setCalcRates(
      computeSandboxRajaOngkirRates({
        originCityId: originId,
        destinationCityId: destId,
        weightGrams,
        courierCode,
      })
    );
    setCalcMode('SANDBOX');
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ title: `${label} Disalin`, description: text, variant: 'success' });
    } catch {
      pushToast({ title: 'Salin Manual', description: text, variant: 'info' });
    }
  };

  const guide = PLATFORM_GUIDES[activeTab];

  const platformCards: Array<{
    id: PlatformTabId;
    label: string;
    category: string;
    statusText: string;
    active: boolean;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'fonnte',
      label: 'Fonnte WA Gateway',
      category: 'WhatsApp 2 Arah',
      statusText:
        communicationConfig.activeWhatsappProvider === 'fonnte'
          ? waHealth.fonnte?.configured
            ? 'Aktif · LIVE'
            : 'Aktif · Sandbox'
          : 'Siap Pakai',
      active: communicationConfig.activeWhatsappProvider === 'fonnte',
      icon: MessageSquare,
    },
    {
      id: 'whatsapp_cloud_api',
      label: 'Meta WA Cloud API',
      category: 'Official Graph v21',
      statusText:
        communicationConfig.activeWhatsappProvider === 'whatsapp_cloud_api'
          ? waHealth.whatsapp_cloud_api?.configured
            ? 'Aktif · LIVE'
            : 'Aktif · Sandbox'
          : waHealth.whatsapp_cloud_api?.configured
            ? 'Terkonfigurasi'
            : 'Siap Ekspansi',
      active: communicationConfig.activeWhatsappProvider === 'whatsapp_cloud_api',
      icon: Wifi,
    },
    {
      id: 'rajaongkir',
      label: 'RajaOngkir',
      category: 'Tarif & ETD Kurir',
      statusText: rajaStatus?.configured
        ? `LIVE (${rajaStatus.accountType})`
        : 'Sandbox Siap Uji',
      active: true,
      icon: Truck,
    },
    {
      id: 'marketplace',
      label: 'Kanal Penjualan',
      category: 'Shopee / Tokopedia / TikTok',
      statusText: `${bizChannels.filter((c) => c.connectionStatus !== 'DISCONNECTED').length}/${bizChannels.length} Terhubung`,
      active: bizChannels.some((c) => c.connectionStatus !== 'DISCONNECTED'),
      icon: Store,
    },
    {
      id: 'payment',
      label: 'Pembayaran & Mutasi',
      category: 'VA / QRIS / Transfer',
      statusText:
        pendingAdminClaimCount > 0
          ? `${pendingAdminClaimCount} Klaim Cek Admin`
          : 'Siap Validasi',
      active: true,
      icon: CreditCard,
    },
    {
      id: 'ai_agent',
      label: 'Agen AI Chat',
      category: 'Otomasi Inbox & Stok',
      statusText: aiAgentConfig.enabled
        ? serverAiAvailable
          ? 'ON · Gemini + Rule'
          : 'ON · Rule Engine'
        : 'OFF (Manual)',
      active: aiAgentConfig.enabled,
      icon: Bot,
    },
  ];

  return (
    <div className="space-y-5" data-testid="integrations-page">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Plug className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Integrasi Platform &amp; Panduan Operasional</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Kelola koneksi WhatsApp Gateway, RajaOngkir, Kanal Penjualan, Pembayaran, dan Agen AI Chat beserta panduan konfigurasi server yang aman.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button size="sm" variant="secondary" onClick={() => void loadDiagnostics()}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Segarkan Status Server</span>
          </Button>
          <Button size="sm" onClick={() => setActivePage('inbox')}>
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Buka Chat &amp; Agen AI</span>
          </Button>
        </div>
      </div>

      {/* Platform Selector Strip */}
      <div
        role="tablist"
        aria-label="Pilih Platform Integrasi"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5"
      >
        {platformCards.map((p) => {
          const Icon = p.icon;
          const isSelected = activeTab === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              data-testid={`integration-tab-${p.id}`}
              onClick={() => setActiveTab(p.id)}
              className={`text-left p-3 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                isSelected
                  ? 'bg-blue-50/80 dark:bg-blue-950/40 border-blue-600'
                  : 'bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isSelected ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'
                  }`}
                />
                <span
                  className={`text-[10px] font-mono font-semibold ${
                    p.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                  }`}
                >
                  {p.statusText}
                </span>
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {p.label}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {p.category}
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Content Split: Live Controls + Step-by-Step Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Live Platform Control & Diagnostics */}
        <Surface className="lg:col-span-5 p-5 space-y-4 text-xs">
          <SectionHeader
            title={`Kontrol & Diagnostik · ${platformCards.find((x) => x.id === activeTab)?.label}`}
            subtitle="Kredensial API disimpan aman di environment server (.env) tanpa input kunci rahasia di browser."
          />

          {/* FONNTE CONTROLS */}
          {activeTab === 'fonnte' && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Status Koneksi Server</span>
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                    {waHealth.fonnte?.mode || 'SANDBOX'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {waHealth.fonnte?.detail || 'Server menggunakan simulasi sandbox bila FONNTE_TOKEN belum diisi.'}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={
                    communicationConfig.activeWhatsappProvider === 'fonnte'
                      ? 'primary'
                      : 'secondary'
                  }
                  onClick={() => {
                    if (communicationConfig.activeWhatsappProvider === 'fonnte') return;
                    requestConfirm({
                      title: 'Aktifkan Fonnte WA Gateway?',
                      message: 'Pengiriman WhatsApp operasional akan dialihkan ke Fonnte WA Gateway.',
                      confirmLabel: 'Ya, Aktifkan Fonnte',
                      onConfirm: () =>
                        updateCommunicationConfig({ activeWhatsappProvider: 'fonnte' }),
                    });
                  }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {communicationConfig.activeWhatsappProvider === 'fonnte'
                      ? 'Provider WhatsApp Aktif'
                      : 'Aktifkan Fonnte'}
                  </span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={testingWa}
                  onClick={() => void handleTestWa('fonnte')}
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>{testingWa ? 'Menguji...' : 'Uji Koneksi Fonnte'}</span>
                </Button>
              </div>
            </div>
          )}

          {/* META WA CLOUD API CONTROLS */}
          {activeTab === 'whatsapp_cloud_api' && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Status Koneksi Meta Cloud API</span>
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                    {waHealth.whatsapp_cloud_api?.mode || 'SANDBOX'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {waHealth.whatsapp_cloud_api?.detail ||
                    'Siap diaktifkan kapan saja setelah token Meta & Phone Number ID dipasang di .env.'}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={
                    communicationConfig.activeWhatsappProvider === 'whatsapp_cloud_api'
                      ? 'primary'
                      : 'secondary'
                  }
                  onClick={() => {
                    if (communicationConfig.activeWhatsappProvider === 'whatsapp_cloud_api') return;
                    requestConfirm({
                      title: 'Aktifkan WhatsApp Business Cloud API?',
                      message: 'Pengiriman WhatsApp operasional akan diarahkan ke Meta Cloud API.',
                      confirmLabel: 'Ya, Aktifkan WA Cloud API',
                      onConfirm: () =>
                        updateCommunicationConfig({ activeWhatsappProvider: 'whatsapp_cloud_api' }),
                    });
                  }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {communicationConfig.activeWhatsappProvider === 'whatsapp_cloud_api'
                      ? 'Provider WhatsApp Aktif'
                      : 'Aktifkan WA Cloud API'}
                  </span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={testingWa}
                  onClick={() => void handleTestWa('whatsapp_cloud_api')}
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>{testingWa ? 'Menguji...' : 'Uji Koneksi Meta'}</span>
                </Button>
              </div>
            </div>
          )}

          {/* RAJAONGKIR CONTROLS & SIMULATOR */}
          {activeTab === 'rajaongkir' && (
            <div className="space-y-3.5" data-testid="rajaongkir-integration-panel">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Status RajaOngkir Server</span>
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                    {rajaStatus?.mode || 'SANDBOX'} · {(rajaStatus?.accountType || 'starter').toUpperCase()}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {rajaStatus?.detail ||
                    'Menggunakan estimator tarif RajaOngkir sandbox jika RAJAONGKIR_API_KEY belum tersedia di server.'}
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={testingRaja}
                  onClick={() => void handleTestRajaOngkir()}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingRaja ? 'animate-spin' : ''}`} />
                  <span>Uji Koneksi RajaOngkir</span>
                </Button>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Kalkulator &amp; Uji Tarif Ongkir Langsung
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="raja-origin" className="block text-[11px] text-slate-500 mb-1">
                      Kota Asal (Gudang Supplier)
                    </label>
                    <select
                      id="raja-origin"
                      value={originId}
                      onChange={(e) => setOriginId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    >
                      {RAJAONGKIR_CITIES.map((c) => (
                        <option key={c.cityId} value={c.cityId}>
                          {c.cityName} ({c.province})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="raja-dest" className="block text-[11px] text-slate-500 mb-1">
                      Kota Tujuan (Pembeli)
                    </label>
                    <select
                      id="raja-dest"
                      value={destId}
                      onChange={(e) => setDestId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    >
                      {RAJAONGKIR_CITIES.map((c) => (
                        <option key={c.cityId} value={c.cityId}>
                          {c.cityName} ({c.province})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="raja-weight" className="block text-[11px] text-slate-500 mb-1">
                      Berat Paket (Gram)
                    </label>
                    <input
                      id="raja-weight"
                      type="number"
                      min={100}
                      step={100}
                      value={weightGrams}
                      onChange={(e) => setWeightGrams(Math.max(100, Number(e.target.value) || 500))}
                      className="w-full px-2.5 py-1.5 font-mono rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label htmlFor="raja-courier" className="block text-[11px] text-slate-500 mb-1">
                      Kurir
                    </label>
                    <select
                      id="raja-courier"
                      value={courierCode}
                      onChange={(e) => setCourierCode(e.target.value as SupportedCourierCode)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="jne">JNE</option>
                      <option value="sicepat">SiCepat</option>
                      <option value="jnt">J&amp;T Express</option>
                      <option value="anteraja">Anteraja</option>
                      <option value="tiki">TIKI</option>
                      <option value="pos">POS Indonesia</option>
                    </select>
                  </div>
                </div>

                <Button
                  size="sm"
                  data-testid="btn-rajaongkir-calc"
                  disabled={calculating}
                  onClick={() => void handleCalculateRajaOngkir()}
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>{calculating ? 'Menghitung...' : 'Hitung Ongkir Sekarang'}</span>
                </Button>

                {calcRates.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800" data-testid="rajaongkir-calc-results">
                    <div className="text-[11px] text-slate-500 font-mono">
                      Hasil Tarif ({calcMode}):
                    </div>
                    {calcRates.map((r) => (
                      <div
                        key={`${r.courierCode}-${r.service}`}
                        className="flex items-center justify-between gap-2 p-2 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                      >
                        <div>
                          <div className="font-semibold">
                            {r.courierName} · {r.service}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {r.description} · Estimasi {r.etd}
                          </div>
                        </div>
                        <span className="font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                          {formatIDR(r.cost)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MARKETPLACE CONTROLS */}
          {activeTab === 'marketplace' && (
            <div className="space-y-3">
              <div className="space-y-2">
                {bizChannels.map((ch) => (
                  <div
                    key={ch.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {ch.channelName}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Komisi {ch.commissionPercent}% · Admin {formatIDR(ch.adminFeeFlat)}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        ch.connectionStatus !== 'DISCONNECTED'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {ch.connectionStatus !== 'DISCONNECTED' ? 'Terhubung' : 'Nonaktif'}
                    </span>
                  </div>
                ))}
              </div>
              <Button size="sm" variant="secondary" onClick={() => setActivePage('channels')}>
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Kelola Kanal Penjualan</span>
              </Button>
            </div>
          )}

          {/* PAYMENT GATEWAY CONTROLS */}
          {activeTab === 'payment' && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-blue-500" />
                  <span>Ringkasan Kesiapan Validasi Pembayaran</span>
                </div>
                <div className="text-slate-500">
                  Klaim bayar via chat AI menunggu konfirmasi manual Admin:{' '}
                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                    {pendingAdminClaimCount} pesanan
                  </span>
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setActivePage('payment-validation')}>
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka 2. Cek Bayar &amp; COD</span>
              </Button>
            </div>
          )}

          {/* AI CHAT AGENT CONTROLS */}
          {activeTab === 'ai_agent' && (
            <div className="space-y-3.5" data-testid="ai-integration-panel">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      Status Agen AI Chat Operasional
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Engine: {serverAiAvailable ? 'Gemini AI + Rule Fallback' : 'Rule Engine Deterministik'}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={aiAgentConfig.enabled ? 'primary' : 'secondary'}
                    data-testid="toggle-ai-global-integrations"
                    onClick={() => {
                      const nextEnabled = !aiAgentConfig.enabled;
                      requestConfirm({
                        title: nextEnabled ? 'Aktifkan Agen AI Chat?' : 'Nonaktifkan Agen AI Chat?',
                        message: nextEnabled
                          ? 'Agen AI Chat akan aktif memproses pesan masuk pembeli & supplier.'
                          : 'Agen AI Chat akan dinonaktifkan di seluruh percakapan.',
                        confirmLabel: nextEnabled ? 'Ya, Aktifkan AI' : 'Ya, Nonaktifkan AI',
                        danger: !nextEnabled,
                        onConfirm: () => toggleAiAgentGlobal(nextEnabled),
                      });
                    }}
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>{aiAgentConfig.enabled ? 'Aktif (ON)' : 'Nonaktif (OFF)'}</span>
                  </Button>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={aiAgentConfig.autoReplyCustomer}
                      onChange={(e) => {
                        const next = e.target.checked;
                        requestConfirm({
                          title: 'Ubah Aturan Balas Otomatis Pembeli?',
                          message: `Balas otomatis chat pembeli akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                          confirmLabel: 'Ya, Simpan Aturan',
                          onConfirm: () => updateAiAgentConfig({ autoReplyCustomer: next }),
                        });
                      }}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Balas otomatis chat pembeli (klaim bayar, COD, cek resi)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={aiAgentConfig.autoProcessPaymentClaim}
                      onChange={(e) => {
                        const next = e.target.checked;
                        requestConfirm({
                          title: 'Ubah Aturan Deteksi Klaim Transfer?',
                          message: `Deteksi klaim transfer pembeli ke antrean Cek Admin akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                          confirmLabel: 'Ya, Simpan Aturan',
                          onConfirm: () => updateAiAgentConfig({ autoProcessPaymentClaim: next }),
                        });
                      }}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Tandai klaim transfer pembeli &rarr; Menunggu Konfirmasi Admin</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={aiAgentConfig.autoParseSupplierStock}
                      onChange={(e) => {
                        const next = e.target.checked;
                        requestConfirm({
                          title: 'Ubah Aturan Deteksi Stok Supplier?',
                          message: `Deteksi otomatis balasan stok supplier akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                          confirmLabel: 'Ya, Simpan Aturan',
                          onConfirm: () => updateAiAgentConfig({ autoParseSupplierStock: next }),
                        });
                      }}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Deteksi otomatis balasan stok supplier (Ready / Kosong / Parsial)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={aiAgentConfig.autoExtractTrackingNumber}
                      onChange={(e) => {
                        const next = e.target.checked;
                        requestConfirm({
                          title: 'Ubah Aturan Ekstrak Resi Otomatis?',
                          message: `Ekstraksi otomatis nomor resi dari WA supplier akan ${next ? 'diaktifkan' : 'dinonaktifkan'}.`,
                          confirmLabel: 'Ya, Simpan Aturan',
                          onConfirm: () => updateAiAgentConfig({ autoExtractTrackingNumber: next }),
                        });
                      }}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Ekstrak otomatis nomor resi dari balasan WA supplier</span>
                  </label>
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setActivePage('inbox')}>
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Uji Langsung di Kotak Masuk Chat</span>
              </Button>
            </div>
          )}

          {/* Shared Server Env & Endpoint Reference */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              Variabel Environment Server (.env)
            </div>
            <div className="space-y-1.5">
              {guide.envVars.map((env) => (
                <div
                  key={env.name}
                  className="p-2 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2"
                >
                  <div>
                    <div className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                      {env.name}
                    </div>
                    <div className="text-[11px] text-slate-500">{env.description}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(env.name, 'Nama Variabel')}
                    aria-label={`Salin ${env.name}`}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <ClipboardCopy className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="font-semibold text-slate-800 dark:text-slate-200 pt-1">
              Endpoint Backend Terpasang
            </div>
            <div className="space-y-1">
              {guide.endpoints.map((ep) => (
                <div
                  key={`${ep.method}-${ep.path}`}
                  className="p-2 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-slate-800 dark:text-slate-200 truncate">
                      <span className="font-bold text-blue-600 dark:text-blue-400">{ep.method}</span>{' '}
                      {ep.path}
                    </div>
                    <div className="text-[11px] text-slate-500">{ep.note}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(ep.path, 'Endpoint')}
                    aria-label={`Salin ${ep.path}`}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                  >
                    <ClipboardCopy className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </Surface>

        {/* Right: Step-by-Step Guide for Selected Platform */}
        <Surface className="lg:col-span-7 p-5 space-y-4">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{guide.title}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{guide.subtitle}</p>
          </div>

          <div className="space-y-3" data-testid={`guide-steps-${activeTab}`}>
            {guide.steps.map((st, idx) => (
              <div
                key={st.title}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start gap-3"
              >
                <div className="w-6 h-6 rounded-md bg-blue-600 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {st.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {st.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
}
