import React, { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Box,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Cloud,
  Compass,
  GitBranch,
  GraduationCap,
  LayoutDashboard,
  Lock,
  Map as MapIcon,
  Megaphone,
  Menu,
  MessageSquare,
  Moon,
  Package,
  Plug,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShoppingCart,
  Store,
  Sun,
  Truck,
  Users,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { requestConfirm } from '../../stores/useConfirmStore';
import { NavPage, TeamRole } from '../../types/domain';
import { calculateLevelFromXp } from '../../utils/businessLogic';
import { formatDateID } from '../../utils/formatters';
import { getRolePermissions } from '../../utils/rbac';

import { buildDailyWorkflowStages } from '../../utils/processFlow';

const ROLE_OPTIONS: TeamRole[] = [
  'Owner',
  'Finance Officer',
  'Operations Lead',
  'CS & Order Admin',
  'Marketing Specialist',
];

interface NavGroup {
  label: string;
  items: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

export const SIMPLE_NAV_GROUPS: NavGroup[] = [
  {
    label: 'Mulai',
    items: [
      { id: 'overview', label: 'Beranda', icon: LayoutDashboard },
      { id: 'beginner-guide', label: 'Panduan Pemula', icon: GraduationCap },
    ],
  },
  {
    label: 'Alur Harian',
    items: [
      { id: 'orders', label: '1. Pesanan Masuk', icon: ShoppingCart },
      { id: 'payment-validation', label: '2. Cek Bayar & COD', icon: ShieldAlert },
      { id: 'fulfillment', label: '3. Pesan ke Supplier', icon: Truck },
      { id: 'world', label: '4. Lacak Pengiriman', icon: MapIcon },
    ],
  },
  {
    label: 'Toko & Keuangan',
    items: [
      { id: 'research', label: 'Riset Produk', icon: Compass },
      { id: 'products', label: 'Produk & Harga', icon: Package },
      { id: 'suppliers', label: 'Mitra Supplier', icon: Building2 },
      { id: 'inbox', label: 'Chat Pembeli', icon: MessageSquare },
      { id: 'finance', label: 'Keuangan', icon: Wallet },
      { id: 'settings', label: 'Pengaturan', icon: Settings },
    ],
  },
];

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Mulai Hari Ini',
    items: [
      { id: 'overview', label: 'Ringkasan & Alur Kerja', icon: LayoutDashboard },
      { id: 'beginner-guide', label: 'Panduan Pemula & Jadwal', icon: GraduationCap },
      { id: 'process-flowchart', label: 'Diagram Alir Lengkap', icon: GitBranch },
    ],
  },
  {
    label: 'Alur Pesanan Harian',
    items: [
      { id: 'orders', label: '1. Pesanan Masuk', icon: ShoppingCart },
      { id: 'payment-validation', label: '2. Cek Bayar & COD', icon: ShieldAlert },
      { id: 'fulfillment', label: '3. Pesan ke Supplier (PO)', icon: Truck },
      { id: 'world', label: '4. Lacak Pengiriman', icon: MapIcon },
    ],
  },
  {
    label: 'Persiapan Toko & Mitra',
    items: [
      { id: 'research', label: 'Riset Produk & Supplier', icon: Compass },
      { id: 'suppliers', label: 'Mitra Supplier', icon: Building2 },
      { id: 'products', label: 'Produk & Harga', icon: Package },
      { id: 'channels', label: 'Kanal Penjualan', icon: Store },
    ],
  },
  {
    label: 'Pelanggan & Promosi',
    items: [
      { id: 'inbox', label: 'Chat Pembeli & Supplier', icon: MessageSquare },
      { id: 'customers', label: 'Data Pelanggan', icon: Users },
      { id: 'marketing-guide', label: 'Panduan Pemasaran', icon: BookOpen },
      { id: 'marketing', label: 'Promosi & Konten', icon: Megaphone },
    ],
  },
  {
    label: 'Keuangan & Laporan',
    items: [
      { id: 'finance', label: 'Keuangan & Laba Rugi', icon: Wallet },
      { id: 'analytics', label: 'Laporan Analitik', icon: BarChart3 },
    ],
  },
  {
    label: 'Tim & Pengaturan',
    items: [
      { id: 'team', label: 'Tim & Tugas', icon: UserCheck },
      { id: 'assistant', label: 'Asisten Bisnis', icon: Bot },
      { id: 'achievements', label: 'Target & Level', icon: Award },
      { id: 'integrations', label: 'Integrasi Platform', icon: Plug },
      { id: 'uat-checklist', label: 'Checklist UAT E2E', icon: ClipboardCheck },
      { id: 'settings', label: 'Pengaturan', icon: Settings },
    ],
  },
];

const PAGE_TITLES: Record<NavPage, { group: string; title: string }> = {
  overview: { group: 'Mulai Hari Ini', title: 'Ringkasan & Alur Kerja' },
  'beginner-guide': { group: 'Mulai Hari Ini', title: 'Panduan Pemula & Jadwal Harian' },
  'process-flowchart': { group: 'Mulai Hari Ini', title: 'Diagram Alir Dropshipping' },
  orders: { group: 'Alur Pesanan Harian', title: '1. Pesanan Masuk' },
  'payment-validation': { group: 'Alur Pesanan Harian', title: '2. Cek Bayar & COD' },
  fulfillment: { group: 'Alur Pesanan Harian', title: '3. Pesan ke Supplier (PO)' },
  world: { group: 'Alur Pesanan Harian', title: '4. Lacak Pengiriman' },
  research: { group: 'Persiapan Toko & Mitra', title: 'Riset Produk & Supplier Tangan Pertama' },
  suppliers: { group: 'Persiapan Toko & Mitra', title: 'Mitra Supplier' },
  products: { group: 'Persiapan Toko & Mitra', title: 'Produk & Harga' },
  channels: { group: 'Persiapan Toko & Mitra', title: 'Kanal Penjualan' },
  inbox: { group: 'Pelanggan & Promosi', title: 'Chat Pembeli & Supplier' },
  customers: { group: 'Pelanggan & Promosi', title: 'Data Pelanggan' },
  'marketing-guide': { group: 'Pelanggan & Promosi', title: 'Panduan Pemasaran Dropship' },
  marketing: { group: 'Pelanggan & Promosi', title: 'Promosi & Konten' },
  finance: { group: 'Keuangan & Laporan', title: 'Keuangan & Laba Rugi' },
  analytics: { group: 'Keuangan & Laporan', title: 'Laporan Analitik' },
  team: { group: 'Tim & Pengaturan', title: 'Tim & Tugas' },
  assistant: { group: 'Tim & Pengaturan', title: 'Asisten Bisnis' },
  achievements: { group: 'Tim & Pengaturan', title: 'Target & Level' },
  integrations: { group: 'Tim & Pengaturan', title: 'Integrasi Platform & Panduan' },
  'uat-checklist': { group: 'Tim & Pengaturan', title: 'Checklist User Acceptance Testing (UAT E2E)' },
  settings: { group: 'Tim & Pengaturan', title: 'Pengaturan Sistem' },
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const uxMode = useAppStore((s) => s.uxMode);
  const setUxMode = useAppStore((s) => s.setUxMode);
  const businesses = useAppStore((s) => s.businesses);
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const setActiveBusinessId = useAppStore((s) => s.setActiveBusinessId);
  const notifications = useAppStore((s) => s.notifications);
  const markNotificationRead = useAppStore((s) => s.markNotificationRead);
  const markAllNotificationsRead = useAppStore((s) => s.markAllNotificationsRead);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const setQuickCreateOrderOpen = useAppStore((s) => s.setQuickCreateOrderOpen);
  const setCreateBusinessOpen = useAppStore((s) => s.setCreateBusinessOpen);
  const player = useAppStore((s) => s.player);
  const orders = useAppStore((s) => s.orders);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const activeRole = useAppStore((s) => s.activeRole);
  const activeOperatorName = useAppStore((s) => s.activeOperatorName);
  const switchActiveRole = useAppStore((s) => s.switchActiveRole);
  const firebaseSyncStatus = useAppStore((s) => s.firebaseSyncStatus);
  const firebaseUserInfo = useAppStore((s) => s.firebaseUserInfo);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [bizMenuOpen, setBizMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const visibleNavGroups = uxMode === 'simple' ? SIMPLE_NAV_GROUPS : NAV_GROUPS;

  const perms = getRolePermissions(activeRole);
  const activeBiz = businesses.find((b) => b.id === activeBusinessId) || businesses[0];
  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const bizOrders = orders.filter((o) => o.businessId === activeBusinessId);
  const bizPos = purchaseOrders.filter((po) => po.businessId === activeBusinessId);
  const workflowStages = buildDailyWorkflowStages(bizOrders, bizPos);
  const stepCounts: Partial<Record<NavPage, number>> = {
    orders: workflowStages[0]?.count || 0,
    'payment-validation': workflowStages[1]?.count || 0,
    fulfillment: (workflowStages[2]?.count || 0) + (workflowStages[3]?.count || 0),
    world: workflowStages[4]?.count || 0,
  };
  const levelInfo = calculateLevelFromXp(player.xp);
  const crumb = PAGE_TITLES[activePage];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCommandPaletteOpen]);

  const handleNavClick = (page: NavPage) => {
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar */}
      <aside
        aria-label="Navigasi Utama"
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen flex flex-col bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-slate-800 transition-all duration-200 ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-[248px]'
        } ${mobileMenuOpen ? 'translate-x-0 w-[260px]' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand Row */}
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('overview')}
            className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Box className="w-4 h-4" />
            </div>
            {!sidebarCollapsed && (
              <span className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                Dropship OS
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup menu navigasi"
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
          {visibleNavGroups.map((group) => (
            <div key={group.label}>
              {!sidebarCollapsed && (
                <div className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wide text-slate-400 dark:text-slate-500">
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {!sidebarCollapsed && (
                        <>
                          <span className="flex-1 text-left truncate">{item.label}</span>
                          {item.id === 'finance' && !perms.canViewNetProfit && (
                            <Lock
                              className="w-3 h-3 text-slate-400 shrink-0"
                              aria-label="Akses terbatas peran"
                            />
                          )}
                          {(stepCounts[item.id] ?? 0) > 0 && (
                            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400 tabular-nums">
                              {stepCounts[item.id]}
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* UX Mode Toggle (Simpel / Lengkap) & Collapse */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0 space-y-2">
          {!sidebarCollapsed ? (
            <div className="space-y-1">
              <div
                role="group"
                aria-label="Mode tampilan menu"
                className="grid grid-cols-2 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              >
                <button
                  type="button"
                  onClick={() => setUxMode('simple')}
                  data-testid="ux-mode-simple"
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    uxMode === 'simple'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Simpel
                </button>
                <button
                  type="button"
                  onClick={() => setUxMode('advanced')}
                  data-testid="ux-mode-advanced"
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    uxMode === 'advanced'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Lengkap
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setUxMode(uxMode === 'simple' ? 'advanced' : 'simple')}
              title={uxMode === 'simple' ? 'Mode Simpel (klik untuk Lengkap)' : 'Mode Lengkap (klik untuk Simpel)'}
              className="hidden lg:flex w-full items-center justify-center py-1.5 rounded-lg text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400 bg-blue-600/10 hover:bg-blue-600/15 cursor-pointer"
            >
              {uxMode === 'simple' ? 'SMP' : 'LKP'}
            </button>
          )}

          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className="hidden lg:flex w-full items-center justify-center gap-2 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <>
                <ChevronLeft className="w-4 h-4" />
                <span>Ciutkan Menu</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-14 px-3 sm:px-4 lg:px-6 bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
          {/* Left: Mobile trigger + Breadcrumb + Business Switcher */}
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <span>{crumb.group}</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">{crumb.title}</span>
            </div>

            <div className="relative min-w-0">
              <button
                type="button"
                onClick={() => setBizMenuOpen((v) => !v)}
                aria-label={`Pilih unit bisnis (${activeBiz.name})`}
                aria-expanded={bizMenuOpen}
                className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap max-w-full"
              >
                <span className="truncate max-w-[96px] sm:max-w-[150px]">{activeBiz.name}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
              {bizMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setBizMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute left-0 mt-1.5 w-64 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-1.5 z-50">
                    <div className="px-2.5 py-1 text-[11px] font-medium text-slate-400">
                      Pilih Unit Bisnis
                    </div>
                    <div className="max-h-60 overflow-y-auto space-y-0.5">
                      {businesses.map((biz) => (
                        <button
                          key={biz.id}
                          type="button"
                          onClick={() => {
                            if (biz.id === activeBusinessId) {
                              setBizMenuOpen(false);
                              return;
                            }
                            setBizMenuOpen(false);
                            requestConfirm({
                              title: `Beralih ke Unit "${biz.name}"?`,
                              message: `Tampilan pesanan, produk, keuangan, dan laporan akan dialihkan ke unit bisnis ${biz.name}.`,
                              confirmLabel: 'Ya, Beralih Unit',
                              onConfirm: () => setActiveBusinessId(biz.id),
                            });
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                            biz.id === activeBusinessId
                              ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <div className="truncate">{biz.name}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {biz.city} · IDR
                          </div>
                        </button>
                      ))}
                    </div>
                    <div className="mt-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setBizMenuOpen(false);
                          setCreateBusinessOpen(true);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>Tambah Unit Bisnis</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right: Search, Quick Action, Theme, Notifications, Profile */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">

            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Pencarian cepat dan navigasi"
              className="flex items-center gap-2 p-1.5 sm:px-3 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Cari cepat...</span>
              <kbd className="hidden md:inline font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setQuickCreateOrderOpen(true)}
              aria-label="Buat Pesanan"
              className="inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Buat Pesanan</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Beralih ke tema terang' : 'Beralih ke tema gelap'}
              className="p-1.5 sm:p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifikasi bisnis"
                className="relative p-1.5 sm:p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute top-1 right-1 min-w-[14px] h-[14px] px-1 rounded-sm bg-blue-600 text-white font-mono text-[9px] leading-[14px] text-center">
                    {unreadNotifs}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-1.5 w-80 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-xs font-semibold">Notifikasi Operasional</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (unreadNotifs === 0) return;
                        requestConfirm({
                          title: 'Tandai Semua Notifikasi Dibaca?',
                          message: `Sebanyak ${unreadNotifs} notifikasi operasional belum dibaca akan ditandai sudah dibaca.`,
                          confirmLabel: 'Ya, Tandai Dibaca',
                          onConfirm: () => markAllNotificationsRead(),
                        });
                      }}
                      className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Tandai semua dibaca
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.slice(0, 8).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          markNotificationRead(n.id);
                          setActivePage(n.module);
                          setNotifOpen(false);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                          n.read ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {n.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {n.message}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 mt-1">
                          {formatDateID(n.timestamp, true)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-label="Menu profil pengguna"
                className="flex items-center gap-2 pl-2 pr-1 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 flex items-center justify-center font-semibold text-xs">
                  PP
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
              </button>
              {profileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setProfileMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 mt-1.5 w-64 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl p-2 z-50 space-y-1.5">
                    <div className="px-2 py-1.5 border-b border-slate-100 dark:border-slate-800 space-y-0.5">
                      <div className="text-xs font-semibold truncate">
                        {firebaseUserInfo?.displayName || activeOperatorName || player.ownerName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {activeRole} · Lv {levelInfo.level}
                      </div>
                    </div>

                    {/* Cloud Sync & Role controls moved out of topbar */}
                    <div className="px-2 py-1.5 space-y-2 border-b border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setActivePage('settings');
                          setProfileMenuOpen(false);
                        }}
                        className="w-full flex items-center justify-between gap-2 text-left text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Cloud
                            className={`w-3.5 h-3.5 ${
                              firebaseSyncStatus === 'SYNCED'
                                ? 'text-emerald-500'
                                : firebaseSyncStatus === 'SYNCING'
                                  ? 'text-blue-500'
                                  : firebaseSyncStatus === 'ERROR'
                                    ? 'text-red-500'
                                    : 'text-slate-400'
                            }`}
                          />
                          <span>
                            {firebaseSyncStatus === 'SYNCED'
                              ? 'Cloud Tersinkron'
                              : firebaseSyncStatus === 'SYNCING'
                                ? 'Menyinkronkan...'
                                : 'Penyimpanan Lokal'}
                          </span>
                        </span>
                        <span className="text-blue-600 dark:text-blue-400 font-medium">Atur</span>
                      </button>

                      <div>
                        <label
                          htmlFor="profile-role-select"
                          className="block text-[10px] text-slate-400 mb-1"
                        >
                          Peran Operator Aktif
                        </label>
                        <select
                          id="profile-role-select"
                          value={activeRole}
                          onChange={(e) => {
                            const nextRole = e.target.value as TeamRole;
                            if (nextRole === activeRole) return;
                            setProfileMenuOpen(false);
                            requestConfirm({
                              title: `Ubah Peran ke ${nextRole}?`,
                              message: `Hak akses antarmuka dan otorisasi tindakan akan berubah mengikuti peran ${nextRole}.`,
                              confirmLabel: 'Ya, Ubah Peran',
                              onConfirm: () => switchActiveRole(nextRole),
                            });
                          }}
                          aria-label="Peran operator aktif"
                          data-testid="topbar-role-select"
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          {ROLE_OPTIONS.map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActivePage('achievements');
                          setProfileMenuOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Profil & Pencapaian
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActivePage('world');
                          setProfileMenuOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Lacak Pengiriman
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActivePage('settings');
                          setProfileMenuOpen(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Pengaturan Bisnis
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
