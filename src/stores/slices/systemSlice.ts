import { StateCreator } from 'zustand';
import { createSeedData } from '../../data/seedData';
import { repository } from '../../services/repository';
import { ApprovalRequest, DropshipStateData, TeamTask } from '../../types/domain';
import { buildNewBusinessUnit, buildStarterChannelsForBusiness, validateBusinessUnitInput } from '../../utils/businessUnit';
import { getRolePermissions } from '../../utils/rbac';
import { appendAuditEntry, persistSlice, upgradeHydratedOrder } from './helpers';
import { AppStore } from './types';

export type SystemSlice = Pick<
  AppStore,
  | 'setActivePage'
  | 'setFlowchartMode'
  | 'setSelectedSupplierId'
  | 'setSelectedOrderId'
  | 'setSelectedProgressOrderId'
  | 'setSelectedLabelOrderId'
  | 'setSelectedCustomerId'
  | 'setSelectedPoId'
  | 'setSelectedHubSupplierId'
  | 'setSelectedConversationId'
  | 'switchActiveRole'
  | 'setFirebaseSessionState'
  | 'hydrateFromCloudData'
  | 'setServerAiAvailable'
  | 'toggleTheme'
  | 'setTheme'
  | 'setUxMode'
  | 'toggleSidebar'
  | 'setCommandPaletteOpen'
  | 'setQuickCreateOrderOpen'
  | 'setCreateBusinessOpen'
  | 'setActiveBusinessId'
  | 'addBusiness'
  | 'pushToast'
  | 'dismissToast'
  | 'markNotificationRead'
  | 'markAllNotificationsRead'
  | 'addTask'
  | 'updateTaskStatus'
  | 'updateWorldConfig'
  | 'updateBusinessSettings'
  | 'appendAiMessage'
  | 'markAiActionExecuted'
  | 'recordAuditLog'
  | 'requestApproval'
  | 'resolveApprovalRequest'
  | 'restoreBackupData'
  | 'resetDemoData'
>;

export const createSystemSlice: StateCreator<AppStore, [], [], SystemSlice> = (set, get) => ({
  setActivePage: (page) => set({ activePage: page }),
  setFlowchartMode: (mode) => set({ flowchartMode: mode }),
  setSelectedSupplierId: (id) => set({ selectedSupplierId: id }),
  setSelectedOrderId: (id) => set({ selectedOrderId: id }),
  setSelectedProgressOrderId: (id) => set({ selectedProgressOrderId: id }),
  setSelectedLabelOrderId: (id) => set({ selectedLabelOrderId: id }),
  setSelectedCustomerId: (id) => set({ selectedCustomerId: id }),
  setSelectedPoId: (id) => set({ selectedPoId: id }),
  setSelectedHubSupplierId: (supplierId) =>
    set({ selectedHubSupplierId: supplierId || 'ALL' }),
  setSelectedConversationId: (id) => set({ selectedConversationId: id }),

  switchActiveRole: (role, operatorName) => {
    const matchedMember = get().teamMembers.find((m) => m.role === role);
    const resolvedName = operatorName || matchedMember?.name || role;
    set({ activeRole: role, activeOperatorName: resolvedName });
    get().pushToast({
      title: `Mode Peran: ${role}`,
      description: `Aktif sebagai ${resolvedName}. Hak akses UI & aksi sensitif disesuaikan otomatis.`,
      variant: 'info',
    });
  },

  setFirebaseSessionState: (patch) => set((s) => ({ ...s, ...patch })),

  hydrateFromCloudData: (data) => {
    set((s) => {
      const next = {
        ...s,
        ...data,
        orders: (data.orders || s.orders).map(upgradeHydratedOrder),
        productResearches: data.productResearches ?? s.productResearches ?? [],
        supplierCandidates: data.supplierCandidates ?? s.supplierCandidates ?? [],
        extensionScrapes: data.extensionScrapes ?? s.extensionScrapes ?? [],
      };
      persistSlice(next);
      return next;
    });
  },

  setServerAiAvailable: (available) => set({ serverAiAvailable: available }),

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

  setUxMode: (uxMode) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('dropship_os_ux_mode_v1', uxMode);
      } catch {
        // ignore storage errors
      }
    }
    set({ uxMode });
    get().pushToast({
      title: uxMode === 'simple' ? 'Mode Simpel Aktif' : 'Mode Lengkap Aktif',
      description:
        uxMode === 'simple'
          ? 'Menu dan tampilan beranda diringkas untuk fokus harian pemula.'
          : 'Seluruh 23 menu dan analitik lanjutan ditampilkan.',
      variant: 'info',
    });
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setQuickCreateOrderOpen: (open) => set({ quickCreateOrderOpen: open }),
  setCreateBusinessOpen: (open) => set({ createBusinessOpen: open }),

  setActiveBusinessId: (businessId) => {
    set((s) => {
      const next = {
        ...s,
        activeBusinessId: businessId,
        selectedOrderId: null,
        selectedSupplierId: null,
        selectedCustomerId: null,
        selectedPoId: null,
        selectedHubSupplierId: 'ALL',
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

  addBusiness: (input) => {
    const state = get();
    const errors = validateBusinessUnitInput(input, state.businesses);
    if (Object.keys(errors).length > 0) {
      return null;
    }

    const nowIso = new Date().toISOString();
    const newBiz = buildNewBusinessUnit(input, state.businesses, nowIso);
    const starterChannels = buildStarterChannelsForBusiness(newBiz, nowIso);

    set((s) => {
      const next = {
        ...s,
        businesses: [...s.businesses, newBiz],
        channels: [...s.channels, ...starterChannels],
        activeBusinessId: newBiz.id,
        selectedOrderId: null,
        selectedSupplierId: null,
        selectedCustomerId: null,
        selectedPoId: null,
        selectedHubSupplierId: 'ALL',
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: 'Unit Bisnis Ditambahkan',
      description: `${newBiz.name} (${newBiz.city}) aktif beserta ${starterChannels.length} kanal penjualan awal.`,
      variant: 'success',
    });

    return newBiz;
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

  recordAuditLog: (input) => {
    set((s) => {
      const next = {
        ...s,
        auditLogs: appendAuditEntry(s, input),
      };
      persistSlice(next);
      return next;
    });
  },

  requestApproval: (input) => {
    const state = get();
    const existing = (state.approvalRequests || []).find(
      (r) =>
        r.businessId === state.activeBusinessId &&
        r.requestType === input.requestType &&
        r.entityId === input.entityId &&
        r.status === 'PENDING'
    );
    if (existing) return existing;

    const nowIso = new Date().toISOString();
    const req: ApprovalRequest = {
      id: `apr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      businessId: state.activeBusinessId,
      requestType: input.requestType,
      entityId: input.entityId,
      entityLabel: input.entityLabel,
      requestedBy: state.activeOperatorName || state.player.ownerName,
      requestedRole: state.activeRole,
      requestedAt: nowIso,
      reason: input.reason,
      payload: input.payload,
      status: 'PENDING',
      updatedAt: nowIso,
    };

    set((s) => {
      const next = {
        ...s,
        approvalRequests: [req, ...(s.approvalRequests || [])].slice(0, 100),
        auditLogs: appendAuditEntry(s, {
          actionType: `APPROVAL_REQUESTED_${input.requestType}`,
          entityType: 'APPROVAL',
          entityId: req.id,
          entityLabel: input.entityLabel,
          summary: input.reason,
          afterValue: 'PENDING',
          timestamp: nowIso,
        }),
      };
      persistSlice(next);
      return next;
    });
    return req;
  },

  resolveApprovalRequest: (requestId, decision, resolutionNote) => {
    const state = get();
    const perms = getRolePermissions(state.activeRole);
    if (!perms.canConfirmPaymentClaim && state.activeRole !== 'Owner') {
      get().pushToast({
        title: 'Akses Ditolak (RBAC)',
        description: 'Hanya Owner atau Finance Officer yang dapat menyetujui atau menolak permintaan approval.',
        variant: 'error',
      });
      return false;
    }

    const req = (state.approvalRequests || []).find((r) => r.id === requestId);
    if (!req) return false;
    const nowIso = new Date().toISOString();
    const actor = state.activeOperatorName || state.player.ownerName;

    set((s) => {
      const next = {
        ...s,
        approvalRequests: (s.approvalRequests || []).map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: decision,
                resolvedBy: actor,
                resolvedAt: nowIso,
                resolutionNote,
                updatedAt: nowIso,
              }
            : r
        ),
        auditLogs: appendAuditEntry(s, {
          actionType: `APPROVAL_${decision}`,
          entityType: 'APPROVAL',
          entityId: req.id,
          entityLabel: req.entityLabel,
          summary: resolutionNote || `${req.requestType} diputuskan ${decision}`,
          beforeValue: req.status,
          afterValue: decision,
          timestamp: nowIso,
        }),
      };
      persistSlice(next);
      return next;
    });

    get().pushToast({
      title: `Approval ${req.entityLabel}: ${decision === 'APPROVED' ? 'Disetujui' : 'Ditolak'}`,
      description: resolutionNote || 'Keputusan otorisasi tercatat di Audit Log.',
      variant: decision === 'APPROVED' ? 'success' : 'warning',
    });
    return true;
  },

  restoreBackupData: (data) => {
    const state = get();
    if (!getRolePermissions(state.activeRole).canRestoreBackup) {
      get().pushToast({
        title: 'Akses Ditolak (RBAC)',
        description: 'Hanya peran Owner yang diizinkan memulihkan seluruh cadangan toko JSON.',
        variant: 'error',
      });
      return false;
    }

    const hydrated: DropshipStateData = {
      ...data,
      orders: (data.orders || []).map(upgradeHydratedOrder),
      auditLogs: data.auditLogs ?? [],
      approvalRequests: data.approvalRequests ?? [],
      outboxQueue: data.outboxQueue ?? [],
    };
    repository.save(hydrated);
    set((s) => ({
      ...s,
      ...hydrated,
      selectedSupplierId: null,
      selectedOrderId: null,
      selectedProgressOrderId: null,
      selectedLabelOrderId: null,
      selectedCustomerId: null,
      selectedPoId: null,
      active3DPulse: null,
    }));
    get().pushToast({
      title: 'Cadangan JSON Berhasil Dipulihkan',
      description: `${hydrated.businesses.length} bisnis & ${hydrated.orders.length} pesanan telah dimuat.`,
      variant: 'success',
    });
    return true;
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
      selectedProgressOrderId: null,
      selectedLabelOrderId: null,
      selectedCustomerId: null,
      selectedPoId: null,
      active3DPulse: null,
      marketplaceSkuMappings: [],
      marketplaceOrderQueue: [],
      marketplaceSettlements: [],
      marketplaceSyncLogs: [],
      marketingApiLogs: [],
      extensionScrapes: [],
      auditLogs: [],
      approvalRequests: [],
      outboxQueue: [],
    }));
    get().pushToast({
      title: 'Data Demo Direset',
      description: 'Seluruh data awal Indonesia telah dipulihkan.',
      variant: 'info',
    });
  },
});
