import { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ClipboardCopy,
  CreditCard,
  ExternalLink,
  Megaphone,
  MessageSquare,
  Plug,
  QrCode,
  Radio,
  RefreshCw,
  ShieldCheck,
  Store,
  Truck,
  Wifi,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { RajaOngkirServiceRate, WhatsAppProviderId } from '../types/domain';
import { apiFetch } from '../utils/apiAuthFetch';
import { DEFAULT_AI_CHAT_AGENT_CONFIG } from '../utils/aiChatAgent';
import { DEFAULT_COMMUNICATION_CONFIG } from '../utils/communicationTemplates';
import { formatIDR } from '../utils/formatters';
import {
  computeSandboxRajaOngkirRates,
  RAJAONGKIR_CITIES,
  SupportedCourierCode,
} from '../utils/rajaongkir';
import { Button, SectionHeader, Surface } from '../components/ui/Primitives';
import { MarketplaceHubPanel } from '../components/marketplace/MarketplaceHubPanel';
import { MarketplaceSkuQueuePanel } from '../components/marketplace/MarketplaceSkuQueuePanel';
import { MarketingApiHubPanel } from '../components/marketing/MarketingApiHubPanel';

type PlatformTabId =
  | 'fonnte'
  | 'openwa'
  | 'whatsapp_cloud_api'
  | 'rajaongkir'
  | 'marketplace'
  | 'marketing_api'
  | 'payment'
  | 'ai_agent';

interface ProviderHealth {
  configured: boolean;
  connected?: boolean;
  mode: 'LIVE' | 'SANDBOX';
  detail?: string;
  deviceLabel?: string;
  sessionStatus?: string;
  realtimeConnected?: boolean;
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
  openwa: {
    title: 'Panduan Integrasi OpenWA Gateway (Self-Hosted Realtime · Alternatif Fonnte)',
    subtitle: 'Integrasi penuh rmyndharis/OpenWA dengan sinkronisasi real-time Socket.IO /events & webhook HMAC-SHA256 untuk read receipt (centang biru), edit pesan, hapus pesan, reaksi emoji, dan status mengetik.',
    envVars: [
      {
        name: 'OPENWA_BASE_URL',
        description: 'URL server OpenWA self-hosted Anda (misal http://localhost:2785 atau https://wa.domainanda.com).',
      },
      {
        name: 'OPENWA_API_KEY',
        description: 'API Key Operator/Admin dari OpenWA (format owa_k1_...) yang dikirim lewat header X-API-Key.',
      },
      {
        name: 'OPENWA_SESSION_ID',
        description: 'ID sesi WhatsApp di OpenWA (default: default).',
      },
      {
        name: 'OPENWA_WEBHOOK_SECRET',
        description: 'Secret untuk verifikasi tanda tangan HMAC-SHA256 header X-OpenWA-Signature pada webhook masuk.',
      },
    ],
    endpoints: [
      { method: 'POST', path: '/api/communication/send', note: 'Kirim pesan teks ke OpenWA (/api/sessions/:id/messages/send-text)' },
      { method: 'POST', path: '/api/webhooks/openwa', note: 'Webhook masuk terverifikasi HMAC-SHA256 (ack, revoked, edited, reaction, presence, qr)' },
      { method: 'GET', path: '/api/communication/stream', note: 'Stream SSE real-time dari jembatan Socket.IO OpenWA ke browser' },
      { method: 'POST', path: '/api/communication/openwa/read', note: 'Kirim status dibaca (read receipt) ke chat & messageIds' },
      { method: 'POST', path: '/api/communication/openwa/edit', note: 'Edit pesan terkirim secara langsung di WhatsApp' },
      { method: 'POST', path: '/api/communication/openwa/delete', note: 'Hapus / tarik pesan untuk semua orang (forEveryone)' },
      { method: 'POST', path: '/api/communication/openwa/react', note: 'Kirim atau hapus reaksi emoji pada pesan' },
    ],
    steps: [
      {
        title: '1. Jalankan Server OpenWA (rmyndharis/OpenWA)',
        detail: 'Deploy OpenWA di VPS/Docker (port default 2785) dan buat API Key dengan role Operator/Admin.',
      },
      {
        title: '2. Isi Variabel Lingkungan di Server (.env)',
        detail: 'Tambahkan OPENWA_BASE_URL, OPENWA_API_KEY, OPENWA_SESSION_ID, dan OPENWA_WEBHOOK_SECRET di server tanpa pernah mengekspos secret ke browser.',
      },
      {
        title: '3. Pairing QR Code WhatsApp & Cek Status Sesi',
        detail: 'Klik "Muat QR Pairing" di panel kontrol kiri untuk menautkan WhatsApp melalui Perangkat Tertaut hingga sesi berstatus ready.',
      },
      {
        title: '4. Aktifkan Sinkronisasi Real-Time (Socket.IO + Webhook)',
        detail: 'Server otomatis menyambung ke namespace Socket.IO /events OpenWA saat env terpasang. Anda juga dapat klik "Daftarkan Webhook" agar OpenWA mendorong semua event ke /api/webhooks/openwa.',
      },
      {
        title: '5. Jadikan OpenWA sebagai Provider Aktif Pengganti Fonnte',
        detail: 'Klik "Aktifkan OpenWA" di panel kiri. Semua chat di Inbox dan Wizard Pesanan langsung mendukung centang biru read receipt, edit, hapus pesan, reaksi, dan indikator mengetik.',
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
    title: 'Panduan Integrasi Resmi 5 Marketplace Open API (Shopee, TikTok Shop, Tokopedia, Lazada, Blibli)',
    subtitle: 'Sinkronisasi pesanan real-time (Webhook SSE + Hybrid SKU Queue), dorong resi AWB, sinkronisasi stok & harga, serta tarik settlement biaya admin. Mendukung dual-mode Tokopedia (Shop | Tokopedia TikTok v2 & Tokopedia Legacy FS).',
    envVars: [
      {
        name: 'APP_URL',
        description: 'Base URL aplikasi aktif untuk OAuth Redirect URI & Webhook Endpoint (Dev atau Shared URL).',
      },
      {
        name: 'SHOPEE_PARTNER_ID / SHOPEE_PARTNER_KEY',
        description: 'Kredensial Shopee Open Platform v2 (OAuth 2.0 Popup + tanda tangan HMAC-SHA256).',
      },
      {
        name: 'TIKTOK_APP_KEY / TIKTOK_APP_SECRET / TIKTOK_SERVICE_ID',
        description: 'Kredensial TikTok Shop Partner API v2 (dipakai bersama oleh TikTok Shop & Shop | Tokopedia).',
      },
      {
        name: 'TOKOPEDIA_CLIENT_ID / TOKOPEDIA_CLIENT_SECRET / TOKOPEDIA_FS_ID',
        description: 'Kredensial Tokopedia Open API Legacy untuk akun lama berbasis Fulfillment Service ID.',
      },
      {
        name: 'LAZADA_APP_KEY / LAZADA_APP_SECRET',
        description: 'Kredensial Lazada Open Platform ID (OAuth 2.0 Popup + tanda tangan HMAC-SHA256 Uppercase).',
      },
      {
        name: 'BLIBLI_API_CLIENT_ID / BLIBLI_API_CLIENT_KEY / BLIBLI_MERCHANT_CODE / BLIBLI_SELLER_KEY',
        description: 'Kredensial Blibli Seller API MTA (Basic Auth API Client + Merchant Code + Seller Key).',
      },
    ],
    endpoints: [
      { method: 'GET', path: '/api/marketplace/status', note: 'Status koneksi, callback URL & webhook URL 6 adapter' },
      { method: 'GET', path: '/api/marketplace/:provider/auth-url', note: 'Bangun tautan OAuth 2.0 aman + cookie CSRF SameSite=None' },
      { method: 'GET', path: '/auth/marketplace/:provider/callback', note: 'Callback OAuth 2.0 resmi yang menukar token di sisi server' },
      { method: 'POST', path: '/api/marketplace/:provider/orders/pull', note: 'Tarik pesanan masuk & jalankan Hybrid SKU Auto-Match' },
      { method: 'POST', path: '/api/marketplace/:provider/fulfillment/push-awb', note: 'Dorong nomor resi AWB & atur pengiriman (Pickup / Dropoff)' },
      { method: 'POST', path: '/api/marketplace/:provider/inventory/sync', note: 'Sinkronisasi stok & harga produk ke marketplace terpilih' },
      { method: 'POST', path: '/api/marketplace/:provider/finance/settlements', note: 'Tarik rincian biaya admin, layanan, subsidi & pencairan dana' },
      { method: 'POST', path: '/api/marketplace/webhooks/:provider', note: 'Penerima webhook real-time terverifikasi HMAC-SHA256 -> SSE' },
    ],
    steps: [
      {
        title: '1. Uji Langsung di Mode Sandbox (Tanpa Kredensial)',
        detail: 'Saat variabel .env belum diisi, keenam adapter otomatis beroperasi dalam Mode Sandbox penuh: Anda dapat menguji popup OAuth, tarik pesanan, simulasi webhook SSE real-time, dorong resi, sinkron stok/harga, dan settlement.',
      },
      {
        title: '2. Daftarkan Redirect URI & Webhook di Developer Portal',
        detail: 'Klik "Lihat URL Callback & Webhook" pada setiap kartu marketplace di atas lalu daftarkan URL resmi APP_URL ke Shopee Open Platform, TikTok Shop Partner Center, Tokopedia Dev Console, Lazada Open Platform, dan Blibli Seller API.',
      },
      {
        title: '3. Simpan Kredensial Rahasia Hanya di Server (.env)',
        detail: 'Masukkan Partner Key, App Secret, dan Seller Key di environment server (.env). Kunci rahasia dan token OAuth tidak pernah dikirim ke browser maupun Firestore.',
      },
      {
        title: '4. Gunakan Dual-Mode Tokopedia Sesuai Tipe Akun',
        detail: 'Akun yang sudah bermigrasi ke Shop | Tokopedia menggunakan adapter "Shop | Tokopedia (TikTok v2)" via OAuth Popup, sedangkan akun seller lama tetap didukung penuh lewat adapter "Tokopedia Legacy (FS_ID)".',
      },
      {
        title: '5. Kelola Hybrid Auto-Order & Antrean Review SKU',
        detail: 'Pesanan masuk yang semua SKU-nya cocok otomatis menjadi Pesanan Masuk. Jika ada SKU baru/promo, pesanan masuk Antrean Review SKU agar operator dapat memetakan produk master sekaligus menyimpan pemetaan permanen.',
      },
    ],
  },
  marketing_api: {
    title: 'Panduan Integrasi Kanal Promosi Sosmed & Paid Ads API (Meta, TikTok, Shopee, Tokopedia, Google)',
    subtitle: 'Hubungkan akun iklan dan media sosial via OAuth 2.0 Popup (otomatis Sandbox jika tanpa kredensial .env) untuk tarik metrik ROAS real-time, kontrol budget/status kampanye, dan terbitkan konten organik langsung dari Pemasaran.',
    envVars: [
      {
        name: 'APP_URL',
        description: 'Base URL aplikasi aktif untuk mencocokkan OAuth Redirect URI secara persis.',
      },
      {
        name: 'META_APP_ID / META_APP_SECRET',
        description: 'Kredensial Meta for Developers (Graph API v21) untuk Meta Ads, Instagram Business, & Facebook Page.',
      },
      {
        name: 'TIKTOK_ADS_APP_ID / TIKTOK_ADS_SECRET',
        description: 'Kredensial TikTok Marketing API v1.3 & Content Posting untuk metrik iklan dan publish video/caption.',
      },
      {
        name: 'GOOGLE_ADS_CLIENT_ID / GOOGLE_ADS_CLIENT_SECRET / GOOGLE_ADS_DEVELOPER_TOKEN',
        description: 'Kredensial OAuth Google Ads API v18 & YouTube Ads beserta Customer ID akun pengiklan.',
      },
      {
        name: 'SHOPEE_PARTNER_ID / SHOPEE_PARTNER_KEY / SHOPEE_ADS_ENABLED',
        description: 'Kredensial Shopee Open Platform v2 untuk laporan & kontrol kampanye Shopee Ads.',
      },
      {
        name: 'TOKOPEDIA_ADS_CLIENT_ID / TOKOPEDIA_ADS_CLIENT_SECRET',
        description: 'Kredensial OAuth TopAds / Tokopedia Ads untuk sinkronisasi performa iklan toko.',
      },
    ],
    endpoints: [
      { method: 'GET', path: '/api/marketing/status', note: 'Status koneksi OAuth & Redirect URI 5 platform Ads/Sosmed' },
      { method: 'GET', path: '/api/marketing/:provider/auth-url', note: 'Buat URL otorisasi OAuth + cookie CSRF SameSite=None' },
      { method: 'GET', path: '/auth/marketing/:provider/callback', note: 'Callback OAuth 2.0 untuk pertukaran token di server' },
      { method: 'POST', path: '/api/marketing/metrics/sync', note: 'Sinkronisasi metrik spend, klik, konversi & ROAS kampanye' },
      { method: 'POST', path: '/api/marketing/:provider/campaigns', note: 'Luncurkan kampanye baru langsung ke platform iklan terhubung' },
      { method: 'PATCH', path: '/api/marketing/:provider/campaigns/:campaignId', note: 'Jeda/aktifkan kampanye atau ubah anggaran harian/total' },
      { method: 'POST', path: '/api/marketing/:provider/content/publish', note: 'Terbitkan materi promosi ke Instagram, Facebook Page, atau TikTok' },
    ],
    steps: [
      {
        title: '1. Uji OAuth & Kontrol Kampanye di Mode Sandbox',
        detail: 'Klik Hubungkan via OAuth pada kartu platform di atas. Selama variabel .env belum diisi, server menjalankan flow OAuth Sandbox lengkap agar Anda bisa menguji sinkronisasi metrik, kontrol budget, dan publish konten secara aman.',
      },
      {
        title: '2. Daftarkan Callback Redirect URI di Konsol Developer',
        detail: 'Buka "Lihat URL Callback OAuth" pada kartu masing-masing platform lalu tempel URL callback (/auth/marketing/<provider>/callback) ke Meta Developers, TikTok Marketing Portal, Google Cloud Console, Shopee Open Platform, dan Tokopedia Developer.',
      },
      {
        title: '3. Simpan Rahasia OAuth & Developer Token di Server (.env)',
        detail: 'Masukkan App Secret, Client Secret, dan Google Developer Token hanya pada environment server (.env). Token akses dikelola di brankas server lokal dan tidak pernah dikirim ke browser.',
      },
      {
        title: '4. Pantau ROAS & Kontrol Budget dari Halaman Pemasaran',
        detail: 'Setelah terhubung, buka Pemasaran untuk menarik metrik terbaru, meluncurkan kampanye baru, menjeda kampanye boros, atau menaikkan budget kampanye berkinerja tinggi langsung ke API.',
      },
      {
        title: '5. Terbitkan Materi Studio Konten AI ke Media Sosial',
        detail: 'Buat caption atau skrip di Generator Konten AI, pilih target Instagram / Facebook Page / TikTok, lalu klik Terbitkan Sekarang via API. Untuk Instagram Live API, sertakan URL gambar/video publik.',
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
  const openWaSessionState = useAppStore((s) => s.openWaSessionState);
  const marketplaceConnections = useAppStore((s) => s.marketplaceConnections);
  const marketplaceOrderQueue = useAppStore((s) => s.marketplaceOrderQueue) || [];
  const refreshMarketplaceStatus = useAppStore((s) => s.refreshMarketplaceStatus);
  const marketingConnections = useAppStore((s) => s.marketingConnections);
  const refreshMarketingStatus = useAppStore((s) => s.refreshMarketingStatus);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const pushToast = useAppStore((s) => s.pushToast);

  const [activeTab, setActiveTab] = useState<PlatformTabId>('marketplace');
  const [marketplaceSubView, setMarketplaceSubView] = useState<'hub' | 'queue'>('hub');

  const [waHealth, setWaHealth] = useState<{
    fonnte?: ProviderHealth;
    openwa?: ProviderHealth;
    whatsapp_cloud_api?: ProviderHealth;
  }>({});
  const [openWaQr, setOpenWaQr] = useState<{
    status?: string;
    qrDataUrl?: string;
    qrRaw?: string;
    detail?: string;
  } | null>(null);
  const [loadingQr, setLoadingQr] = useState(false);
  const [registeringWebhook, setRegisteringWebhook] = useState(false);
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
        apiFetch('/api/communication/status'),
        apiFetch('/api/logistics/rajaongkir/status'),
        apiFetch('/api/health'),
      ]);
      if (commRes.ok) {
        const commJson = (await commRes.json()) as {
          health?: {
            fonnte?: ProviderHealth;
            openwa?: ProviderHealth;
            whatsapp_cloud_api?: ProviderHealth;
          };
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

  const handleTestWa = async (provider: WhatsAppProviderId) => {
    setTestingWa(true);
    try {
      const res = await apiFetch('/api/communication/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
      const json = (await res.json()) as { mode?: string; detail?: string };
      await loadDiagnostics();
      const label =
        provider === 'openwa'
          ? 'OpenWA'
          : provider === 'fonnte'
            ? 'Fonnte'
            : 'WA Cloud API';
      pushToast({
        title: `Uji Koneksi ${label} (${json.mode || 'SANDBOX'})`,
        description: json.detail || 'Pemeriksaan server selesai.',
        variant: 'info',
      });
    } finally {
      setTestingWa(false);
    }
  };

  const handleLoadOpenWaQr = async () => {
    setLoadingQr(true);
    try {
      const res = await apiFetch('/api/communication/openwa/qr');
      const json = (await res.json()) as {
        ok?: boolean;
        status?: string;
        qrDataUrl?: string;
        qrRaw?: string;
        detail?: string;
      };
      setOpenWaQr(json);
      pushToast({
        title: json.qrDataUrl ? 'QR Pairing OpenWA Siap' : 'Status Sesi OpenWA',
        description: json.detail || 'Pemeriksaan QR sesi OpenWA selesai.',
        variant: json.ok ? 'success' : 'info',
      });
    } finally {
      setLoadingQr(false);
    }
  };

  const handleRegisterOpenWaWebhook = async () => {
    setRegisteringWebhook(true);
    try {
      const targetUrl = `${window.location.origin}/api/webhooks/openwa`;
      const res = await apiFetch('/api/communication/openwa/webhook/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webhookUrl: targetUrl }),
      });
      const json = (await res.json()) as { ok?: boolean; detail?: string };
      pushToast({
        title: json.ok ? 'Webhook OpenWA Terdaftar' : 'Registrasi Webhook Gagal',
        description: json.detail || targetUrl,
        variant: json.ok ? 'success' : 'warning',
      });
    } finally {
      setRegisteringWebhook(false);
    }
  };

  const handleTestRajaOngkir = async () => {
    setTestingRaja(true);
    try {
      const res = await apiFetch('/api/logistics/rajaongkir/status');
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
      const res = await apiFetch('/api/logistics/rajaongkir/cost', {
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
      id: 'openwa',
      label: 'OpenWA Self-Hosted',
      category: 'Alternatif Fonnte Realtime',
      statusText:
        communicationConfig.activeWhatsappProvider === 'openwa'
          ? waHealth.openwa?.configured
            ? 'Aktif · LIVE'
            : 'Aktif · Sandbox'
          : waHealth.openwa?.configured
            ? 'Terkonfigurasi'
            : 'Siap Pakai',
      active: communicationConfig.activeWhatsappProvider === 'openwa',
      icon: Radio,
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
      label: '5 Marketplace API',
      category: 'Shopee · TikTok · Tokped · Lazada · Blibli',
      statusText: `${marketplaceConnections.filter((c) => c.connected).length}/6 Aktif`,
      active: marketplaceConnections.some((c) => c.connected),
      icon: Store,
    },
    {
      id: 'marketing_api',
      label: 'Ads & Sosmed API',
      category: 'Meta · TikTok · Shopee · Tokped · Google',
      statusText: `${marketingConnections.filter((c) => c.connected).length}/5 Aktif`,
      active: marketingConnections.some((c) => c.connected),
      icon: Megaphone,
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
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              void loadDiagnostics();
              void refreshMarketplaceStatus();
              void refreshMarketingStatus();
            }}
          >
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
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-4 gap-2.5"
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

      {/* Full-Width 5-Marketplace Open API Workspace */}
      {activeTab === 'marketplace' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setMarketplaceSubView('hub')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  marketplaceSubView === 'hub'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Koneksi 6 Adapter Open API
              </button>
              <button
                type="button"
                onClick={() => setMarketplaceSubView('queue')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  marketplaceSubView === 'queue'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Antrean Review &amp; Pemetaan SKU (
                {
                  marketplaceOrderQueue.filter(
                    (q) => q.businessId === activeBusinessId && q.status === 'PENDING_REVIEW'
                  ).length
                }
                )
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setActivePage('products')}>
                <span>Sync Stok &amp; Harga</span>
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setActivePage('finance')}>
                <span>Settlement &amp; Biaya Admin</span>
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setActivePage('channels')}>
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Kelola Tarif Komisi</span>
              </Button>
            </div>
          </div>

          {marketplaceSubView === 'hub' ? (
            <MarketplaceHubPanel onOpenQueueTab={() => setMarketplaceSubView('queue')} />
          ) : (
            <MarketplaceSkuQueuePanel />
          )}
        </div>
      )}

      {/* Full-Width Ads & Social Media API Hub */}
      {activeTab === 'marketing_api' && <MarketingApiHubPanel />}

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

          {/* OPENWA SELF-HOSTED CONTROLS */}
          {activeTab === 'openwa' && (
            <div className="space-y-3" data-testid="openwa-integration-panel">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">Status Server OpenWA</span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {waHealth.openwa?.mode || 'SANDBOX'} ·{' '}
                    {(openWaSessionState?.status || waHealth.openwa?.sessionStatus || 'sandbox_ready').toUpperCase()}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {waHealth.openwa?.detail ||
                    'Mode Sandbox OpenWA aktif. Tambahkan OPENWA_BASE_URL & OPENWA_API_KEY di .env server untuk menghubungkan instance self-hosted.'}
                </div>
                <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <span>
                    Socket.IO /events:{' '}
                    {openWaSessionState?.realtimeConnected || waHealth.openwa?.realtimeConnected
                      ? 'TERHUBUNG'
                      : 'SIAGA (SSE + WEBHOOK)'}
                  </span>
                  {waHealth.openwa?.deviceLabel && <span>· {waHealth.openwa.deviceLabel}</span>}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  data-testid="btn-activate-openwa"
                  variant={
                    communicationConfig.activeWhatsappProvider === 'openwa'
                      ? 'primary'
                      : 'secondary'
                  }
                  onClick={() => {
                    if (communicationConfig.activeWhatsappProvider === 'openwa') return;
                    requestConfirm({
                      title: 'Aktifkan OpenWA sebagai Pengganti Fonnte?',
                      message:
                        'Semua pengiriman & sinkronisasi real-time WhatsApp (read receipt, edit, hapus, reaksi, typing) akan menggunakan OpenWA Gateway.',
                      confirmLabel: 'Ya, Aktifkan OpenWA',
                      onConfirm: () =>
                        updateCommunicationConfig({ activeWhatsappProvider: 'openwa' }),
                    });
                  }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {communicationConfig.activeWhatsappProvider === 'openwa'
                      ? 'Provider WhatsApp Aktif'
                      : 'Aktifkan OpenWA'}
                  </span>
                </Button>

                <Button
                  size="sm"
                  variant="secondary"
                  disabled={testingWa}
                  onClick={() => void handleTestWa('openwa')}
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>{testingWa ? 'Menguji...' : 'Uji Koneksi OpenWA'}</span>
                </Button>

                <Button
                  size="sm"
                  variant="secondary"
                  disabled={loadingQr}
                  onClick={() => void handleLoadOpenWaQr()}
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>{loadingQr ? 'Memuat QR...' : 'Muat QR Pairing'}</span>
                </Button>

                <Button
                  size="sm"
                  variant="ghost"
                  disabled={registeringWebhook}
                  onClick={() => void handleRegisterOpenWaWebhook()}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>{registeringWebhook ? 'Mendaftarkan...' : 'Daftarkan Webhook'}</span>
                </Button>
              </div>

              {(openWaQr || openWaSessionState?.qrDataUrl) && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Pairing Perangkat WhatsApp (OpenWA QR)
                  </div>
                  {(openWaQr?.qrDataUrl || openWaSessionState?.qrDataUrl) ? (
                    <div className="flex flex-col items-center gap-2 p-2 bg-white rounded-lg border border-slate-200">
                      <img
                        src={openWaQr?.qrDataUrl || openWaSessionState?.qrDataUrl}
                        alt="OpenWA QR Pairing Code"
                        className="w-48 h-48 object-contain"
                      />
                      <span className="text-[11px] text-slate-600">
                        Scan lewat WhatsApp → Perangkat Tertaut
                      </span>
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-500">
                      {openWaQr?.detail || 'QR pairing belum tersedia untuk sesi saat ini.'}
                    </div>
                  )}
                </div>
              )}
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
