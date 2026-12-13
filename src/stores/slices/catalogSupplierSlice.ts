import { StateCreator } from 'zustand';
import { Customer, NavPage, Product, Supplier, SupplierPriceHistory } from '../../types/domain';
import { formatIDR } from '../../utils/formatters';
import {
  detectSupplierPriceAndMarginChanges,
  evaluateProductMarginStatus,
} from '../../utils/priceAlert';
import { appendAuditEntry, applyDomainEvent, persistSlice } from './helpers';
import { AppStore } from './types';

export type CatalogSupplierSlice = Pick<
  AppStore,
  | 'addSupplier'
  | 'updateSupplier'
  | 'deleteSupplier'
  | 'addProduct'
  | 'updateProduct'
  | 'deleteProduct'
  | 'addCustomer'
  | 'updateCustomer'
  | 'addCustomerNote'
>;

export const createCatalogSupplierSlice: StateCreator<
  AppStore,
  [],
  [],
  CatalogSupplierSlice
> = (set, get) => ({
  addSupplier: (input) => {
    const id = `sup-${Date.now()}`;
    const newSupplier: Supplier = {
      ...input,
      id,
      businessId: get().activeBusinessId,
      lateShipmentsCount: 0,
      complaintsCount: 0,
      createdAt: new Date().toISOString(),
    };
    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'SUPPLIER_CREATED',
        title: `Supplier Baru: ${newSupplier.name}`,
        description: `Mitra pasok baru di ${newSupplier.city}`,
        entityId: id,
        xp: 45,
        eventKey: `SUPPLIER_CREATED:${id}`,
        buildingId: 'suppliers_hub',
      });
      const next = {
        ...s,
        ...eventPatch,
        suppliers: [newSupplier, ...s.suppliers],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Supplier Ditambahkan',
      description: `${newSupplier.name} siap ditautkan ke produk.`,
      variant: 'success',
    });
  },

  updateSupplier: (id, patch) => {
    set((s) => {
      const next = {
        ...s,
        suppliers: s.suppliers.map((sup) => (sup.id === id ? { ...sup, ...patch } : sup)),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Data Supplier Diperbarui', variant: 'success' });
  },

  deleteSupplier: (id) => {
    set((s) => {
      const next = {
        ...s,
        suppliers: s.suppliers.filter((sup) => sup.id !== id),
        selectedSupplierId: s.selectedSupplierId === id ? null : s.selectedSupplierId,
        selectedHubSupplierId: s.selectedHubSupplierId === id ? 'ALL' : s.selectedHubSupplierId,
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Supplier Dihapus', variant: 'info' });
  },

  addProduct: (input) => {
    const id = `prod-${Date.now()}`;
    const now = new Date().toISOString();
    const draftProduct: Product = {
      ...input,
      id,
      businessId: get().activeBusinessId,
      createdAt: now,
      updatedAt: now,
    };
    const marginHealth = evaluateProductMarginStatus(draftProduct);
    const newProduct: Product = {
      ...draftProduct,
      marginAlertStatus: marginHealth.status,
      marginAlertSummary: marginHealth.summary,
    };
    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'PRODUCT_CREATED',
        title: `Produk Baru: ${newProduct.name}`,
        description: `SKU ${newProduct.sku} · Harga ${formatIDR(newProduct.sellingPrice)}`,
        entityId: id,
        xp: 40,
        eventKey: `PRODUCT_CREATED:${id}`,
        buildingId: 'showroom',
      });
      const next = {
        ...s,
        ...eventPatch,
        products: [newProduct, ...s.products],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Produk Berhasil Disimpan',
      description: `${newProduct.name} tersedia di katalog & pembuatan pesanan.`,
      variant: 'success',
    });
  },

  updateProduct: (id, patch) => {
    const state = get();
    const prevProduct = state.products.find((p) => p.id === id);
    if (!prevProduct) return;

    const nowIso = new Date().toISOString();
    const candidateProduct: Product = {
      ...prevProduct,
      ...patch,
      updatedAt: nowIso,
    };

    const alerts = detectSupplierPriceAndMarginChanges({
      previousProduct: prevProduct,
      nextProduct: candidateProduct,
      suppliers: state.suppliers,
    });
    const marginHealth = evaluateProductMarginStatus(candidateProduct);
    const updatedProduct: Product = {
      ...candidateProduct,
      marginAlertStatus: marginHealth.status,
      marginAlertSummary: marginHealth.summary,
      lastCostChangeAt: alerts.length > 0 ? nowIso : candidateProduct.lastCostChangeAt,
    };

    const newPriceHistory: SupplierPriceHistory[] = alerts.map((a, idx) => ({
      id: `ph-${Date.now()}-${idx}`,
      productId: updatedProduct.id,
      price: a.newCost,
      recordedAt: nowIso,
      note: `${a.supplierName}: ${a.deltaCost >= 0 ? '+' : ''}Rp ${a.deltaCost.toLocaleString('id-ID')} (${a.severity})`,
    }));

    const criticalAlerts = alerts.filter((a) => a.deltaCost > 0);

    set((s) => {
      const nextNotifs =
        criticalAlerts.length > 0
          ? [
              ...criticalAlerts.map((a, idx) => ({
                id: `notif-price-${Date.now()}-${idx}`,
                title:
                  a.severity === 'NEGATIVE_MARGIN'
                    ? `Alert Margin Minus: ${updatedProduct.name}`
                    : `Alert Harga Supplier Naik: ${updatedProduct.name}`,
                message: a.alertMessage,
                timestamp: nowIso,
                read: false,
                module: 'products' as NavPage,
              })),
              ...s.notifications,
            ]
          : s.notifications;

      const next = {
        ...s,
        products: s.products.map((p) => (p.id === id ? updatedProduct : p)),
        priceHistory:
          newPriceHistory.length > 0
            ? [...newPriceHistory, ...s.priceHistory]
            : s.priceHistory,
        notifications: nextNotifs,
        auditLogs: appendAuditEntry(s, {
          actionType: 'PRODUCT_UPDATED',
          entityType: 'PRODUCT',
          entityId: updatedProduct.id,
          entityLabel: `${updatedProduct.sku} · ${updatedProduct.name}`,
          summary:
            criticalAlerts.length > 0
              ? criticalAlerts[0].alertMessage
              : `Pembaruan harga/stok katalog (${updatedProduct.name})`,
          beforeValue: `Jual ${formatIDR(prevProduct.sellingPrice)}`,
          afterValue: `Jual ${formatIDR(updatedProduct.sellingPrice)}`,
          timestamp: nowIso,
        }),
      };
      persistSlice(next);
      return next;
    });

    if (criticalAlerts.length > 0) {
      get().pushToast({
        title:
          criticalAlerts[0].severity === 'NEGATIVE_MARGIN'
            ? 'Peringatan: Margin Produk Menjadi Minus!'
            : 'Peringatan Kenaikan Harga Supplier',
        description: criticalAlerts[0].alertMessage,
        variant: criticalAlerts[0].severity === 'NEGATIVE_MARGIN' ? 'error' : 'warning',
      });
    } else {
      get().pushToast({ title: 'Produk Diperbarui', variant: 'success' });
    }
  },

  deleteProduct: (id) => {
    set((s) => {
      const next = {
        ...s,
        products: s.products.filter((p) => p.id !== id),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Produk Dihapus', variant: 'info' });
  },

  addCustomer: (input) => {
    const id = `cust-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const newCustomer: Customer = {
      ...input,
      id,
      businessId: get().activeBusinessId,
      createdAt: new Date().toISOString(),
    };
    set((s) => {
      const next = {
        ...s,
        customers: [newCustomer, ...s.customers],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Pelanggan Baru Ditambahkan',
      description: `${newCustomer.name} (${newCustomer.city})`,
      variant: 'success',
    });
    return newCustomer;
  },

  updateCustomer: (id, patch) => {
    set((s) => {
      const next = {
        ...s,
        customers: s.customers.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Profil Pelanggan Diperbarui', variant: 'success' });
  },

  addCustomerNote: (customerId, content, type) => {
    set((s) => {
      const next = {
        ...s,
        customers: s.customers.map((c) =>
          c.id === customerId
            ? {
                ...c,
                notes: [
                  {
                    id: `cn-${Date.now()}`,
                    author: s.player.ownerName,
                    content,
                    type,
                    createdAt: new Date().toISOString(),
                    resolved: type === 'COMPLAINT' ? false : undefined,
                  },
                  ...c.notes,
                ],
              }
            : c
        ),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Catatan Pelanggan Tersimpan', variant: 'success' });
  },
});
