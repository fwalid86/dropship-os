import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { NAV_GROUPS } from './AppShell';
import { formatIDR } from '../../utils/formatters';

export function CommandPalette() {
  const open = useAppStore((s) => s.commandPaletteOpen);
  const setOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setSelectedSupplierId = useAppStore((s) => s.setSelectedSupplierId);
  const setSelectedCustomerId = useAppStore((s) => s.setSelectedCustomerId);
  const orders = useAppStore((s) => s.orders);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const customers = useAppStore((s) => s.customers);
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);

  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  const allNavItems = useMemo(() => NAV_GROUPS.flatMap((g) => g.items), []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const navMatches = allNavItems
      .filter((i) => !q || i.label.toLowerCase().includes(q))
      .slice(0, 6);

    if (!q) {
      return { navMatches, orderMatches: [], productMatches: [], supplierMatches: [], customerMatches: [] };
    }

    const orderMatches = orders
      .filter(
        (o) =>
          o.businessId === activeBusinessId &&
          (o.orderNumber.toLowerCase().includes(q) || o.customerName.toLowerCase().includes(q))
      )
      .slice(0, 4);

    const productMatches = products
      .filter(
        (p) =>
          p.businessId === activeBusinessId &&
          (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
      )
      .slice(0, 4);

    const supplierMatches = suppliers
      .filter(
        (s) =>
          s.businessId === activeBusinessId &&
          (s.name.toLowerCase().includes(q) || s.city.toLowerCase().includes(q))
      )
      .slice(0, 3);

    const customerMatches = customers
      .filter(
        (c) =>
          c.businessId === activeBusinessId &&
          (c.name.toLowerCase().includes(q) || c.city.toLowerCase().includes(q))
      )
      .slice(0, 3);

    return { navMatches, orderMatches, productMatches, supplierMatches, customerMatches };
  }, [query, allNavItems, orders, products, suppliers, customers, activeBusinessId]);

  if (!open) return null;

  const closeAndReset = () => {
    setOpen(false);
    setQuery('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-slate-950/70"
      role="dialog"
      aria-modal="true"
      aria-label="Palet Perintah dan Pencarian"
      onClick={closeAndReset}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari modul, nomor pesanan, SKU produk, supplier, atau pelanggan..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={closeAndReset}
            className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-3">
          {results.navMatches.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-slate-400">Navigasi Modul</div>
              {results.navMatches.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActivePage(item.id);
                      closeAndReset();
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 text-slate-400" />
                      <span>{item.label}</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                );
              })}
            </div>
          )}

          {results.orderMatches.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-slate-400">Pesanan</div>
              {results.orderMatches.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    setSelectedOrderId(o.id);
                    setActivePage('orders');
                    closeAndReset();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <span>
                    <span className="font-mono font-semibold">{o.orderNumber}</span> · {o.customerName}
                  </span>
                  <span className="font-mono text-slate-500">{formatIDR(o.totalOrderValue)}</span>
                </button>
              ))}
            </div>
          )}

          {results.productMatches.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-slate-400">Produk</div>
              {results.productMatches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setActivePage('products');
                    closeAndReset();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <span>
                    <span className="font-mono text-slate-400">{p.sku}</span> · {p.name}
                  </span>
                  <span className="font-mono text-slate-500">{formatIDR(p.sellingPrice)}</span>
                </button>
              ))}
            </div>
          )}

          {results.supplierMatches.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-slate-400">Supplier</div>
              {results.supplierMatches.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedSupplierId(s.id);
                    setActivePage('suppliers');
                    closeAndReset();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <span>{s.name}</span>
                  <span className="text-slate-400">{s.city}</span>
                </button>
              ))}
            </div>
          )}

          {results.customerMatches.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-slate-400">Pelanggan</div>
              {results.customerMatches.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCustomerId(c.id);
                    setActivePage('customers');
                    closeAndReset();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <span>{c.name}</span>
                  <span className="text-slate-400">{c.city}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
