import { create } from 'zustand';
import { createSeedData } from '../data/seedData';
import { repository } from '../services/repository';
import {
  AiChatMessage,
  BuildingId,
  Campaign,
  ContentCalendarItem,
  Customer,
  DomainEvent,
  DomainEventType,
  DropshipStateData,
  FinanceTransaction,
  NavPage,
  Order,
  OrderStatus,
  Product,
  PurchaseOrder,
  SalesChannel,
  Supplier,
  TeamTask,
  ToastMessage,
  WorldConfiguration,
} from '../types/domain';
import {
  calculateLevelFromXp,
  canAwardXpForEvent,
  isValidOrderTransition,
} from '../utils/businessLogic';
import { formatIDR } from '../utils/formatters';

interface AppUiState {
  activePage: NavPage;
  selectedSupplierId: string | null;
  selectedOrderId: string | null;
  selectedCustomerId: string | null;
  selectedPoId: string | null;
  theme: 'dark' | 'light';
  sidebarCollapsed: boolean;
  commandPaletteOpen: boolean;
  quickCreateOrderOpen: boolean;
  toasts: ToastMessage[];
  active3DPulse: { buildingId: BuildingId; label: string; timestamp: number } | null;
}

interface AppStore extends DropshipStateData, AppUiState {
  setActivePage: (page: NavPage) => void;
  setSelectedSupplierId: (id: string | null) => void;
  setSelectedOrderId: (id: string | null) => void;
  setSelectedCustomerId: (id: string | null) => void;
  setSelectedPoId: (id: string | null) => void;
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
  toggleSidebar: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setQuickCreateOrderOpen: (open: boolean) => void;
  setActiveBusinessId: (businessId: string) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;

  // Supplier CRUD
  addSupplier: (input: Omit<Supplier, 'id' | 'businessId' | 'createdAt' | 'lateShipmentsCount' | 'complaintsCount'>) => void;
  updateSupplier: (id: string, patch: Partial<Supplier>) => void;
  deleteSupplier: (id: string) => void;

  // Product CRUD
  addProduct: (input: Omit<Product, 'id' | 'businessId' | 'createdAt' | 'updatedAt'>) => void;
  updateProduct: (id: string, patch: Partial<Product>) => void;
  deleteProduct: (id: string) => void;

  // Customer CRUD
  addCustomer: (input: Omit<Customer, 'id' | 'businessId' | 'createdAt'>) => void;
  updateCustomer: (id: string, patch: Partial<Customer>) => void;
  addCustomerNote: (customerId: string, content: string, type: 'NOTE' | 'COMPLAINT' | 'FOLLOW_UP') => void;

  // Order Lifecycle
  createOrder: (input: {
    customerId: string;
    channelId: string;
    productId: string;
    variantId: string;
    supplierId: string;
    quantity: number;
    discount?: number;
    shippingFeeCharged: number;
    shippingProvider: string;
    notes?: string;
    paymentStatus: Order['paymentStatus'];
  }) => Order | null;
  advanceOrderStatus: (orderId: string, nextStatus: OrderStatus, note?: string, trackingNumber?: string) => boolean;
  updateOrderNotes: (orderId: string, internalNotes: string) => void;

  // Fulfillment / PO
  generatePurchaseOrder: (supplierId: string, orderIds: string[], instructions?: string) => PurchaseOrder | null;
  updatePurchaseOrderStatus: (
    poId: string,
    status: PurchaseOrder['status'],
    actualCost?: number,
    trackingNumber?: string,
    courier?: string
  ) => void;
  markPurchaseOrderPaid: (poId: string) => void;

  // Finance
  recordTransaction: (input: Omit<FinanceTransaction, 'id' | 'businessId' | 'transactionCode'>) => void;

  // Channels
  updateChannel: (id: string, patch: Partial<SalesChannel>) => void;

  // Marketing
  addCampaign: (input: Omit<Campaign, 'id' | 'businessId'>) => void;
  toggleCampaignStatus: (id: string) => void;
  addContentItem: (input: Omit<ContentCalendarItem, 'id' | 'businessId'>) => void;

  // Inbox
  replyConversation: (conversationId: string, text: string) => void;
  updateConversationMeta: (
    conversationId: string,
    patch: Partial<{ priority: 'LOW' | 'MEDIUM' | 'HIGH'; followUpStatus: 'OPEN' | 'WAITING_CUSTOMER' | 'RESOLVED'; assignedTo: string }>
  ) => void;

  // Team & Tasks
  addTask: (input: Omit<TeamTask, 'id' | 'businessId'>) => void;
  updateTaskStatus: (taskId: string, status: TeamTask['status']) => void;

  // World & Settings
  updateWorldConfig: (patch: Partial<WorldConfiguration>) => void;
  updateBusinessSettings: (patch: Partial<{ name: string; city: string; taxRatePercent: number; defaultAdAllocationPercent: number }>) => void;

  // AI Chat
  appendAiMessage: (msg: AiChatMessage) => void;
  markAiActionExecuted: (msgId: string) => void;

  // Reset Demo
  resetDemoData: () => void;
}

function getInitialData(): DropshipStateData {
  const saved = repository.load();
  if (saved && Array.isArray(saved.orders) && saved.orders.length > 0) {
    return saved;
  }
  const seeded = createSeedData();
  repository.save(seeded);
  return seeded;
}

function persistSlice(state: DropshipStateData): void {
  const dataOnly: DropshipStateData = {
    activeBusinessId: state.activeBusinessId,
    businesses: state.businesses,
    suppliers: state.suppliers,
    priceHistory: state.priceHistory,
    products: state.products,
    channels: state.channels,
    customers: state.customers,
    orders: state.orders,
    purchaseOrders: state.purchaseOrders,
    shipments: state.shipments,
    transactions: state.transactions,
    campaigns: state.campaigns,
    contents: state.contents,
    conversations: state.conversations,
    teamMembers: state.teamMembers,
    tasks: state.tasks,
    events: state.events,
    player: state.player,
    world: state.world,
    aiMessages: state.aiMessages,
    notifications: state.notifications,
  };
  repository.save(dataOnly);
}

function applyDomainEvent(
  state: AppStore,
  params: {
    type: DomainEventType;
    title: string;
    description: string;
    entityId: string;
    xp: number;
    eventKey: string;
    buildingId: BuildingId;
  }
): Partial<AppStore> {
  const now = new Date().toISOString();
  const canReward = canAwardXpForEvent(state.player.xpLedger, params.eventKey);
  const xpAwarded = canReward ? params.xp : 0;

  const newEvent: DomainEvent = {
    id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    businessId: state.activeBusinessId,
    type: params.type,
    title: params.title,
    description: params.description,
    entityId: params.entityId,
    timestamp: now,
    xpAwarded,
  };

  let nextXp = state.player.xp + xpAwarded;
  const nextLedger = canReward
    ? [
        {
          id: `xp-${Date.now()}`,
          eventKey: params.eventKey,
          eventType: params.type,
          amount: xpAwarded,
          description: params.title,
          timestamp: now,
        },
        ...state.player.xpLedger,
      ]
    : state.player.xpLedger;

  // Update quests & check achievements
  const nextQuests = state.player.quests.map((q) => {
    if (q.completed) return q;
    let inc = 0;
    if (q.id === 'q-daily-1' && params.type === 'ORDER_VERIFIED') inc = 1;
    if (q.id === 'q-daily-2' && params.type === 'PURCHASE_ORDER_CREATED') inc = 1;
    if (q.id === 'q-weekly-1' && params.type === 'PRODUCT_CREATED') inc = 1;
    if (q.id === 'q-weekly-2' && params.type === 'ORDER_SHIPPED') inc = 1;
    if (inc === 0) return q;
    const updatedCount = Math.min(q.targetCount, q.currentCount + inc);
    const doneNow = updatedCount >= q.targetCount;
    if (doneNow) {
      nextXp += q.xpReward;
    }
    return { ...q, currentCount: updatedCount, completed: doneNow };
  });

  const lvlInfo = calculateLevelFromXp(nextXp);

  const updatedBuildings = state.world.buildings.map((b) =>
    b.id === params.buildingId
      ? {
          ...b,
          activePulseCount: b.activePulseCount + 1,
          lastEventText: params.title,
        }
      : b
  );

  return {
    events: [newEvent, ...state.events].slice(0, 60),
    player: {
      ...state.player,
      xp: nextXp,
      level: lvlInfo.level,
      title: lvlInfo.rankTitle,
      xpLedger: nextLedger,
      quests: nextQuests,
    },
    world: {
      ...state.world,
      buildings: updatedBuildings,
    },
    active3DPulse: {
      buildingId: params.buildingId,
      label: params.title,
      timestamp: Date.now(),
    },
  };
}

const initialData = getInitialData();

export const useAppStore = create<AppStore>((set, get) => ({
  ...initialData,
  activePage: 'overview',
  selectedSupplierId: null,
  selectedOrderId: null,
  selectedCustomerId: null,
  selectedPoId: null,
  theme: 'dark',
  sidebarCollapsed: false,
  commandPaletteOpen: false,
  quickCreateOrderOpen: false,
  toasts: [],
  active3DPulse: null,

  setActivePage: (page) => set({ activePage: page }),
  setSelectedSupplierId: (id) => set({ selectedSupplierId: id }),
  setSelectedOrderId: (id) => set({ selectedOrderId: id }),
  setSelectedCustomerId: (id) => set({ selectedCustomerId: id }),
  setSelectedPoId: (id) => set({ selectedPoId: id }),

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  setTheme: (theme) => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
    set({ theme });
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setQuickCreateOrderOpen: (open) => set({ quickCreateOrderOpen: open }),

  setActiveBusinessId: (businessId) => {
    set((s) => {
      const next = {
        ...s,
        activeBusinessId: businessId,
        selectedOrderId: null,
        selectedSupplierId: null,
        selectedCustomerId: null,
        selectedPoId: null,
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Profil Bisnis Dialihkan',
      description: 'Menampilkan data operasional bisnis terpilih.',
      variant: 'info',
    });
  },

  pushToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        get().dismissToast(id);
      }, 4200);
    }
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  markNotificationRead: (id) =>
    set((s) => {
      const next = {
        ...s,
        notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
      };
      persistSlice(next);
      return next;
    }),

  markAllNotificationsRead: () =>
    set((s) => {
      const next = {
        ...s,
        notifications: s.notifications.map((n) => ({ ...n, read: true })),
      };
      persistSlice(next);
      return next;
    }),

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
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Supplier Dihapus', variant: 'info' });
  },

  addProduct: (input) => {
    const id = `prod-${Date.now()}`;
    const now = new Date().toISOString();
    const newProduct: Product = {
      ...input,
      id,
      businessId: get().activeBusinessId,
      createdAt: now,
      updatedAt: now,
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
    set((s) => {
      const next = {
        ...s,
        products: s.products.map((p) =>
          p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p
        ),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Produk Diperbarui', variant: 'success' });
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
    const id = `cust-${Date.now()}`;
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

  createOrder: (input) => {
    const state = get();
    const customer = state.customers.find((c) => c.id === input.customerId);
    const channel = state.channels.find((c) => c.id === input.channelId);
    const product = state.products.find((p) => p.id === input.productId);
    if (!customer || !channel || !product) return null;

    const variant = product.variants.find((v) => v.id === input.variantId) || product.variants[0];
    const supplierLink =
      product.supplierLinks.find((l) => l.supplierId === input.supplierId) ||
      product.supplierLinks[0];
    const purchaseCost = supplierLink ? supplierLink.purchasePrice : variant.supplierCost;

    const subtotal = variant.sellingPrice * input.quantity;
    const discount = input.discount ?? 0;
    const marketplaceFee =
      Math.round(((subtotal - discount) * channel.commissionPercent) / 100) + channel.adminFeeFlat;
    const totalOrderValue = Math.max(0, subtotal - discount + input.shippingFeeCharged);
    const now = new Date().toISOString();
    const orderId = `ord-${Date.now()}`;
    const orderNumber = `ORD-2612-${String(state.orders.length + 1001).padStart(4, '0')}`;

    const addr = customer.addresses[0];
    const shippingAddress = addr
      ? `${addr.street}, ${addr.city}, ${addr.province}`
      : customer.city;

    const newOrder: Order = {
      id: orderId,
      businessId: state.activeBusinessId,
      orderNumber,
      orderDate: now,
      channelId: channel.id,
      channelType: channel.type,
      customerId: customer.id,
      customerName: customer.name,
      shippingAddress,
      items: [
        {
          id: `oi-${Date.now()}`,
          productId: product.id,
          productName: product.name,
          variantId: variant.id,
          variantName: variant.name,
          sku: variant.sku,
          quantity: input.quantity,
          sellingPrice: variant.sellingPrice,
          purchaseCost,
          supplierId: input.supplierId,
        },
      ],
      subtotal,
      discount,
      shippingFeeCharged: input.shippingFeeCharged,
      marketplaceFee,
      adCostAttributed: product.estimatedAdCostPerUnit * input.quantity,
      totalOrderValue,
      paymentStatus: input.paymentStatus,
      fulfillmentStatus: 'NEW',
      shippingProvider: input.shippingProvider,
      trackingNumber: '',
      notes: input.notes ?? '',
      internalNotes: '',
      statusHistory: [
        {
          id: `osh-${Date.now()}`,
          fromStatus: null,
          toStatus: 'NEW',
          changedBy: state.player.ownerName,
          note: `Pesanan dibuat melalui ${channel.channelName}`,
          timestamp: now,
        },
      ],
      isDemoData: false,
    };

    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'ORDER_CREATED',
        title: `Pesanan Baru ${orderNumber}`,
        description: `${customer.name} · ${formatIDR(totalOrderValue)}`,
        entityId: orderId,
        xp: 25,
        eventKey: `ORDER_CREATED:${orderId}`,
        buildingId: 'headquarters',
      });

      const next = {
        ...s,
        ...eventPatch,
        orders: [newOrder, ...s.orders],
        notifications: [
          {
            id: `notif-${Date.now()}`,
            title: `Pesanan Baru ${orderNumber}`,
            message: `${customer.name} memesan ${product.name} (${input.quantity}x)`,
            timestamp: now,
            read: false,
            module: 'orders' as NavPage,
          },
          ...s.notifications,
        ],
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Pesanan ${orderNumber} Dibuat`,
      description: `Total ${formatIDR(totalOrderValue)} · +25 XP`,
      variant: 'success',
    });

    return newOrder;
  },

  advanceOrderStatus: (orderId, nextStatus, note, trackingNumber) => {
    const state = get();
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return false;
    if (!isValidOrderTransition(order.fulfillmentStatus, nextStatus)) {
      get().pushToast({
        title: 'Transisi Status Tidak Valid',
        description: `Tidak dapat mengubah langsung dari ${order.fulfillmentStatus} ke ${nextStatus}.`,
        variant: 'error',
      });
      return false;
    }

    const now = new Date().toISOString();
    set((s) => {
      let extraTx: FinanceTransaction[] = [];
      let eventType: DomainEventType = 'ORDER_VERIFIED';
      let buildingId: BuildingId = 'headquarters';
      let xp = 15;

      if (nextStatus === 'SHIPPED') {
        eventType = 'ORDER_SHIPPED';
        buildingId = 'delivery';
        xp = 30;
      } else if (nextStatus === 'COMPLETED') {
        eventType = 'ORDER_COMPLETED';
        buildingId = 'finance';
        xp = 50;

        // Avoid double counting if transaction already exists for this order
        const alreadyRecognized = s.transactions.some(
          (t) => t.relatedOrderId === order.id && t.category === 'PENJUALAN_ORDER'
        );
        if (!alreadyRecognized) {
          const baseSeq = s.transactions.length + 1;
          extraTx.push({
            id: `tx-${Date.now()}-in`,
            businessId: s.activeBusinessId,
            transactionCode: `TRX-${String(baseSeq).padStart(4, '0')}`,
            date: now,
            category: 'PENJUALAN_ORDER',
            description: `Pengakuan pendapatan ${order.orderNumber} (${order.channelType})`,
            amount: order.subtotal - order.discount,
            type: 'INFLOW',
            relatedOrderId: order.id,
            relatedOrderNumber: order.orderNumber,
            paymentMethod: 'MARKETPLACE_ESCROW',
            status: 'SETTLED',
            sourceType: order.isDemoData ? 'DEMO' : 'ACTUAL',
          });
          if (order.marketplaceFee > 0) {
            extraTx.push({
              id: `tx-${Date.now()}-fee`,
              businessId: s.activeBusinessId,
              transactionCode: `TRX-${String(baseSeq + 1).padStart(4, '0')}`,
              date: now,
              category: 'BIAYA_MARKETPLACE',
              description: `Biaya komisi ${order.channelType} (${order.orderNumber})`,
              amount: order.marketplaceFee,
              type: 'OUTFLOW',
              relatedOrderId: order.id,
              relatedOrderNumber: order.orderNumber,
              paymentMethod: 'MARKETPLACE_ESCROW',
              status: 'SETTLED',
              sourceType: order.isDemoData ? 'DEMO' : 'ACTUAL',
            });
          }
        }
      } else if (nextStatus === 'REFUNDED') {
        eventType = 'PAYMENT_RECORDED';
        buildingId = 'finance';
        xp = 5;
        extraTx.push({
          id: `tx-${Date.now()}-ref`,
          businessId: s.activeBusinessId,
          transactionCode: `TRX-${String(s.transactions.length + 1).padStart(4, '0')}`,
          date: now,
          category: 'REFUND_PELANGGAN',
          description: `Refund pesanan ${order.orderNumber}`,
          amount: order.totalOrderValue,
          type: 'OUTFLOW',
          relatedOrderId: order.id,
          relatedOrderNumber: order.orderNumber,
          paymentMethod: 'TRANSFER_BCA',
          status: 'SETTLED',
          sourceType: order.isDemoData ? 'DEMO' : 'ACTUAL',
        });
      }

      const eventPatch = applyDomainEvent(s, {
        type: eventType,
        title: `${order.orderNumber} -> ${nextStatus}`,
        description: note || `Status diperbarui oleh ${s.player.ownerName}`,
        entityId: order.id,
        xp,
        eventKey: `${eventType}:${order.id}:${nextStatus}`,
        buildingId,
      });

      const updatedOrders = s.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              fulfillmentStatus: nextStatus,
              paymentStatus:
                nextStatus === 'COMPLETED'
                  ? ('PAID' as const)
                  : nextStatus === 'REFUNDED'
                    ? ('REFUNDED' as const)
                    : o.paymentStatus,
              trackingNumber: trackingNumber || o.trackingNumber,
              statusHistory: [
                ...o.statusHistory,
                {
                  id: `osh-${Date.now()}`,
                  fromStatus: o.fulfillmentStatus,
                  toStatus: nextStatus,
                  changedBy: s.player.ownerName,
                  note: note || `Diubah ke ${nextStatus}`,
                  timestamp: now,
                },
              ],
            }
          : o
      );

      const next = {
        ...s,
        ...eventPatch,
        orders: updatedOrders,
        transactions: [...extraTx, ...s.transactions],
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Status ${order.orderNumber} Diperbarui`,
      description: `Sekarang berstatus ${nextStatus}`,
      variant: 'success',
    });
    return true;
  },

  updateOrderNotes: (orderId, internalNotes) => {
    set((s) => {
      const next = {
        ...s,
        orders: s.orders.map((o) => (o.id === orderId ? { ...o, internalNotes } : o)),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Catatan Internal Tersimpan', variant: 'success' });
  },

  generatePurchaseOrder: (supplierId, orderIds, instructions) => {
    const state = get();
    const supplier = state.suppliers.find((s) => s.id === supplierId);
    if (!supplier || orderIds.length === 0) return null;

    const targetOrders = state.orders.filter((o) => orderIds.includes(o.id));
    const poItems = targetOrders.flatMap((ord) =>
      ord.items
        .filter((item) => item.supplierId === supplierId || targetOrders.length > 0)
        .map((item) => ({
          id: `poi-${Date.now()}-${item.id}`,
          orderId: ord.id,
          orderNumber: ord.orderNumber,
          productId: item.productId,
          productName: item.productName,
          variantName: item.variantName,
          quantity: item.quantity,
          expectedCost: item.purchaseCost * item.quantity,
          actualCost: item.purchaseCost * item.quantity,
          fulfilledQty: 0,
        }))
    );

    if (poItems.length === 0) return null;

    const totalExpected = poItems.reduce((s, i) => s + i.expectedCost, 0);
    const poId = `po-${Date.now()}`;
    const poNumber = `PO-2612-${String(state.purchaseOrders.length + 101).padStart(4, '0')}`;
    const now = new Date().toISOString();
    const due = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

    const newPo: PurchaseOrder = {
      id: poId,
      businessId: state.activeBusinessId,
      poNumber,
      supplierId: supplier.id,
      supplierName: supplier.name,
      status: 'SENT_TO_SUPPLIER',
      items: poItems,
      totalExpectedCost: totalExpected,
      totalActualCost: totalExpected,
      supplierConfirmedAt: null,
      instructions:
        instructions ||
        `Kirim menggunakan label pengirim ${state.businesses.find((b) => b.id === state.activeBusinessId)?.name || 'Dropship OS'}. Pastikan QC fisik sebelum dikemas.`,
      paymentDueDate: due,
      isPaid: false,
      createdAt: now,
    };

    set((s) => {
      const eventPatch = applyDomainEvent(s, {
        type: 'PURCHASE_ORDER_CREATED',
        title: `${poNumber} Diterbitkan`,
        description: `${poItems.length} item ke ${supplier.name}`,
        entityId: poId,
        xp: 35,
        eventKey: `PURCHASE_ORDER_CREATED:${poId}`,
        buildingId: 'warehouse',
      });

      const nextOrders = s.orders.map((o) => {
        if (!orderIds.includes(o.id)) return o;
        if (o.fulfillmentStatus === 'NEW' || o.fulfillmentStatus === 'VERIFICATION' || o.fulfillmentStatus === 'VERIFIED' || o.fulfillmentStatus === 'WAITING FOR SUPPLIER') {
          return {
            ...o,
            fulfillmentStatus: 'SUPPLIER PROCESSING' as OrderStatus,
            statusHistory: [
              ...o.statusHistory,
              {
                id: `osh-${Date.now()}-${o.id}`,
                fromStatus: o.fulfillmentStatus,
                toStatus: 'SUPPLIER PROCESSING' as OrderStatus,
                changedBy: s.player.ownerName,
                note: `Diteruskan via ${poNumber} (${supplier.name})`,
                timestamp: now,
              },
            ],
          };
        }
        return o;
      });

      const next = {
        ...s,
        ...eventPatch,
        purchaseOrders: [newPo, ...s.purchaseOrders],
        orders: nextOrders,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Purchase Order ${poNumber} Dibuat`,
      description: `Total nilai modal ${formatIDR(totalExpected)} (+35 XP)`,
      variant: 'success',
    });
    return newPo;
  },

  updatePurchaseOrderStatus: (poId, status, actualCost, trackingNumber, courier) => {
    const state = get();
    const po = state.purchaseOrders.find((p) => p.id === poId);
    if (!po) return;
    const now = new Date().toISOString();

    set((s) => {
      const nextShipments = [...s.shipments];
      const affectedOrderIds = new Set(po.items.map((i) => i.orderId));

      if (status === 'SHIPPED' && trackingNumber) {
        for (const ordId of affectedOrderIds) {
          const ord = s.orders.find((o) => o.id === ordId);
          if (ord && !nextShipments.some((sh) => sh.orderId === ordId && sh.trackingNumber === trackingNumber)) {
            nextShipments.unshift({
              id: `ship-${Date.now()}-${ordId}`,
              businessId: s.activeBusinessId,
              shipmentNumber: `SHP-${String(nextShipments.length + 101).padStart(4, '0')}`,
              orderId: ord.id,
              orderNumber: ord.orderNumber,
              purchaseOrderId: po.id,
              supplierId: po.supplierId,
              courier: courier || ord.shippingProvider,
              trackingNumber,
              shippingCostActual: ord.shippingFeeCharged,
              status: 'IN_TRANSIT',
              shippedAt: now,
              deliveredAt: null,
            });
          }
        }
      }

      const nextPos = s.purchaseOrders.map((item) =>
        item.id === poId
          ? {
              ...item,
              status,
              totalActualCost: actualCost ?? item.totalActualCost,
              supplierConfirmedAt:
                status === 'CONFIRMED' && !item.supplierConfirmedAt ? now : item.supplierConfirmedAt,
              items:
                status === 'SHIPPED' || status === 'COMPLETED'
                  ? item.items.map((pi) => ({ ...pi, fulfilledQty: pi.quantity }))
                  : item.items,
            }
          : item
      );

      const nextOrders =
        status === 'SHIPPED'
          ? s.orders.map((o) =>
              affectedOrderIds.has(o.id)
                ? {
                    ...o,
                    fulfillmentStatus: 'SHIPPED' as OrderStatus,
                    trackingNumber: trackingNumber || o.trackingNumber,
                    shippingProvider: courier || o.shippingProvider,
                    statusHistory: [
                      ...o.statusHistory,
                      {
                        id: `osh-${Date.now()}-${o.id}`,
                        fromStatus: o.fulfillmentStatus,
                        toStatus: 'SHIPPED' as OrderStatus,
                        changedBy: s.player.ownerName,
                        note: `Resi ${trackingNumber || '-'} diinput dari ${po.poNumber}`,
                        timestamp: now,
                      },
                    ],
                  }
                : o
            )
          : s.orders;

      const eventPatch =
        status === 'SHIPPED'
          ? applyDomainEvent(s, {
              type: 'ORDER_SHIPPED',
              title: `${po.poNumber} Dikirim`,
              description: `Resi ${trackingNumber || 'tercatat'} · Armada bergerak`,
              entityId: po.id,
              xp: 30,
              eventKey: `PO_SHIPPED:${po.id}`,
              buildingId: 'delivery',
            })
          : {};

      const next = {
        ...s,
        ...eventPatch,
        purchaseOrders: nextPos,
        shipments: nextShipments,
        orders: nextOrders,
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `${po.poNumber} -> ${status}`,
      description: trackingNumber ? `Resi ${trackingNumber} terhubung ke pesanan.` : undefined,
      variant: 'success',
    });
  },

  markPurchaseOrderPaid: (poId) => {
    const po = get().purchaseOrders.find((p) => p.id === poId);
    if (!po || po.isPaid) return;
    const now = new Date().toISOString();

    set((s) => {
      const amount = po.totalActualCost || po.totalExpectedCost;
      const newTx: FinanceTransaction = {
        id: `tx-${Date.now()}`,
        businessId: s.activeBusinessId,
        transactionCode: `TRX-${String(s.transactions.length + 1).padStart(4, '0')}`,
        date: now,
        category: 'PEMBAYARAN_SUPPLIER',
        description: `Pembayaran ${po.poNumber} ke ${po.supplierName}`,
        amount,
        type: 'OUTFLOW',
        relatedPoId: po.id,
        paymentMethod: 'TRANSFER_BCA',
        status: 'SETTLED',
        sourceType: 'ACTUAL',
      };
      const eventPatch = applyDomainEvent(s, {
        type: 'PAYMENT_RECORDED',
        title: `Pembayaran ${po.poNumber}`,
        description: formatIDR(amount),
        entityId: po.id,
        xp: 20,
        eventKey: `PO_PAID:${po.id}`,
        buildingId: 'finance',
      });
      const next = {
        ...s,
        ...eventPatch,
        purchaseOrders: s.purchaseOrders.map((p) => (p.id === poId ? { ...p, isPaid: true } : p)),
        transactions: [newTx, ...s.transactions],
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({ title: `Hutang ${po.poNumber} Lunas`, variant: 'success' });
  },

  recordTransaction: (input) => {
    set((s) => {
      const newTx: FinanceTransaction = {
        ...input,
        id: `tx-${Date.now()}`,
        businessId: s.activeBusinessId,
        transactionCode: `TRX-${String(s.transactions.length + 1).padStart(4, '0')}`,
      };
      const eventPatch = applyDomainEvent(s, {
        type: 'PAYMENT_RECORDED',
        title: `Transaksi: ${input.description}`,
        description: formatIDR(input.amount),
        entityId: newTx.id,
        xp: 15,
        eventKey: `TX:${newTx.id}`,
        buildingId: 'finance',
      });
      const next = {
        ...s,
        ...eventPatch,
        transactions: [newTx, ...s.transactions],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Transaksi Keuangan Tercatat', variant: 'success' });
  },

  updateChannel: (id, patch) => {
    set((s) => {
      const next = {
        ...s,
        channels: s.channels.map((ch) => (ch.id === id ? { ...ch, ...patch } : ch)),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Konfigurasi Kanal Diperbarui', variant: 'success' });
  },

  addCampaign: (input) => {
    set((s) => {
      const cmp: Campaign = {
        ...input,
        id: `cmp-${Date.now()}`,
        businessId: s.activeBusinessId,
      };
      const next = {
        ...s,
        campaigns: [cmp, ...s.campaigns],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Kampanye Pemasaran Dibuat', variant: 'success' });
  },

  toggleCampaignStatus: (id) => {
    set((s) => {
      const next = {
        ...s,
        campaigns: s.campaigns.map((c) =>
          c.id === id ? { ...c, status: c.status === 'ACTIVE' ? ('PAUSED' as const) : ('ACTIVE' as const) } : c
        ),
      };
      persistSlice(next);
      return next;
    });
  },

  addContentItem: (input) => {
    set((s) => {
      const item: ContentCalendarItem = {
        ...input,
        id: `cnt-${Date.now()}`,
        businessId: s.activeBusinessId,
      };
      const next = {
        ...s,
        contents: [item, ...s.contents],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Jadwal Konten Ditambahkan', variant: 'success' });
  },

  replyConversation: (conversationId, text) => {
    const now = new Date().toISOString();
    set((s) => {
      const next = {
        ...s,
        conversations: s.conversations.map((conv) =>
          conv.id === conversationId
            ? {
                ...conv,
                lastMessageAt: now,
                followUpStatus: 'WAITING_CUSTOMER' as const,
                messages: [
                  ...conv.messages,
                  {
                    id: `msg-${Date.now()}`,
                    sender: 'AGENT' as const,
                    senderName: s.player.ownerName,
                    text,
                    timestamp: now,
                  },
                ],
              }
            : conv
        ),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({
      title: 'Draf Balasan Tercatat',
      description: 'Tersimpan di log lokal (konektor API kanal belum dihubungkan).',
      variant: 'info',
    });
  },

  updateConversationMeta: (conversationId, patch) => {
    set((s) => {
      const next = {
        ...s,
        conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, ...patch } : c)),
      };
      persistSlice(next);
      return next;
    });
  },

  addTask: (input) => {
    set((s) => {
      const t: TeamTask = {
        ...input,
        id: `tsk-${Date.now()}`,
        businessId: s.activeBusinessId,
      };
      const next = {
        ...s,
        tasks: [t, ...s.tasks],
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Tugas Tim Ditambahkan', variant: 'success' });
  },

  updateTaskStatus: (taskId, status) => {
    set((s) => {
      const next = {
        ...s,
        tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, status } : t)),
      };
      persistSlice(next);
      return next;
    });
  },

  updateWorldConfig: (patch) => {
    set((s) => {
      const next = {
        ...s,
        world: { ...s.world, ...patch },
      };
      persistSlice(next);
      return next;
    });
  },

  updateBusinessSettings: (patch) => {
    set((s) => {
      const next = {
        ...s,
        businesses: s.businesses.map((b) =>
          b.id === s.activeBusinessId ? { ...b, ...patch } : b
        ),
      };
      persistSlice(next);
      return next;
    });
    get().pushToast({ title: 'Pengaturan Bisnis Disimpan', variant: 'success' });
  },

  appendAiMessage: (msg) => {
    set((s) => {
      const next = {
        ...s,
        aiMessages: [...s.aiMessages, msg],
      };
      persistSlice(next);
      return next;
    });
  },

  markAiActionExecuted: (msgId) => {
    set((s) => {
      const next = {
        ...s,
        aiMessages: s.aiMessages.map((m) =>
          m.id === msgId && m.suggestedAction
            ? { ...m, suggestedAction: { ...m.suggestedAction, executed: true } }
            : m
        ),
      };
      persistSlice(next);
      return next;
    });
  },

  resetDemoData: () => {
    repository.clear();
    const fresh = createSeedData();
    repository.save(fresh);
    set((s) => ({
      ...s,
      ...fresh,
      selectedSupplierId: null,
      selectedOrderId: null,
      selectedCustomerId: null,
      selectedPoId: null,
      active3DPulse: null,
    }));
    get().pushToast({
      title: 'Data Demo Direset',
      description: 'Seluruh data awal Indonesia telah dipulihkan.',
      variant: 'info',
    });
  },
}));
