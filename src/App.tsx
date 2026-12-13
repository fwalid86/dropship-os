import { useEffect, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AppShell } from './components/layout/AppShell';
import { CommandPalette } from './components/layout/CommandPalette';
import { CreateBusinessModal } from './components/business/CreateBusinessModal';
import { CreateOrderModal } from './components/orders/CreateOrderModal';
import { OrderDetailModal } from './components/orders/OrderDetailModal';
import { OrderProgressModal } from './components/orders/OrderProgressModal';
import { ShippingLabelModal } from './components/orders/ShippingLabelModal';
import { GlobalConfirmDialog } from './components/ui/GlobalConfirmDialog';
import { ToastContainer } from './components/ui/Primitives';
import { ExtensionBridgeListener } from './components/research/ExtensionBridgeListener';
import { auth, testFirestoreConnection } from './lib/firebase';
import { AchievementsPage } from './pages/AchievementsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AssistantPage } from './pages/AssistantPage';
import { BeginnerPlaybookPage } from './pages/BeginnerPlaybookPage';
import { ChannelsPage } from './pages/ChannelsPage';
import { CustomersPage } from './pages/CustomersPage';
import { FinancePage } from './pages/FinancePage';
import { FulfillmentPage } from './pages/FulfillmentPage';
import { InboxPage } from './pages/InboxPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { MarketingGuidePage } from './pages/MarketingGuidePage';
import { MarketingPage } from './pages/MarketingPage';
import { OrdersPage } from './pages/OrdersPage';
import { OverviewPage } from './pages/OverviewPage';
import { PaymentCodRiskPage } from './pages/PaymentCodRiskPage';
import { ProcessFlowchartPage } from './pages/ProcessFlowchartPage';
import { ProductsPage } from './pages/ProductsPage';
import { ResearchPage } from './pages/ResearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { TeamPage } from './pages/TeamPage';
import { UatChecklistPage } from './pages/UatChecklistPage';
import { WorldPage } from './pages/WorldPage';
import {
  ensureUserWorkspace,
  loadWorkspaceStateFromFirestore,
  subscribeWorkspaceRevision,
  syncWorkspaceStateToFirestore,
  type CloudWorkspaceSession,
} from './services/firestoreSync';
import { useAppStore } from './stores/useAppStore';
import type {
  DropshipStateData,
  MarketplaceInboundOrderPayload,
  WhatsAppProviderId,
} from './types/domain';
import { normalizeIndonesianPhone } from './utils/communicationTemplates';
import { mergeRemoteWorkspaceState } from './utils/firestoreMerge';

function extractPersistedDataSlice(s: DropshipStateData): DropshipStateData {
  return {
    activeBusinessId: s.activeBusinessId,
    businesses: s.businesses,
    suppliers: s.suppliers,
    priceHistory: s.priceHistory,
    products: s.products,
    channels: s.channels,
    customers: s.customers,
    orders: s.orders,
    purchaseOrders: s.purchaseOrders,
    shipments: s.shipments,
    transactions: s.transactions,
    campaigns: s.campaigns,
    contents: s.contents,
    conversations: s.conversations,
    teamMembers: s.teamMembers,
    tasks: s.tasks,
    events: s.events,
    player: s.player,
    world: s.world,
    aiMessages: s.aiMessages,
    notifications: s.notifications,
    paymentAutomation: s.paymentAutomation,
    automationLogs: s.automationLogs,
    communicationConfig: s.communicationConfig,
    communicationLogs: s.communicationLogs,
    aiAgentConfig: s.aiAgentConfig,
    aiAgentLogs: s.aiAgentLogs,
    marketplaceSkuMappings: s.marketplaceSkuMappings,
    marketplaceOrderQueue: s.marketplaceOrderQueue,
    marketplaceSettlements: s.marketplaceSettlements,
    marketplaceSyncLogs: s.marketplaceSyncLogs,
    marketingApiLogs: s.marketingApiLogs,
    productResearches: s.productResearches,
    supplierCandidates: s.supplierCandidates,
    extensionScrapes: s.extensionScrapes,
    auditLogs: s.auditLogs,
    approvalRequests: s.approvalRequests,
    outboxQueue: s.outboxQueue,
  };
}

function buildDataSignature(d: DropshipStateData): string {
  return JSON.stringify({
    activeBusinessId: d.activeBusinessId,
    b: d.businesses.length,
    o: d.orders.map(
      (x) =>
        `${x.id}:${x.fulfillmentStatus}:${x.paymentStatus}:${x.settlementStatus || ''}:${x.stockConfirmedExpiresAt || ''}:${x.trackingNumber}:${x.statusHistory.length}:${x.updatedAt || ''}`
    ),
    po: d.purchaseOrders.map((x) => `${x.id}:${x.status}:${x.isPaid}:${x.updatedAt || ''}`),
    sh: d.shipments.map((x) => `${x.id}:${x.status}:${x.trackingNumber}`),
    pr: d.products.map((x) => `${x.id}:${x.updatedAt}:${x.sellingPrice}:${x.marginAlertStatus || ''}`),
    sup: d.suppliers.length,
    cust: d.customers.length,
    tx: d.transactions.map((x) => `${x.id}:${x.status}:${x.amount}`),
    conv: d.conversations.map(
      (x) =>
        `${x.id}:${x.messages.length}:${x.unreadCount || 0}:${x.messages
          .slice(-5)
          .map(
            (m) =>
              `${m.id}:${m.deliveryStatus || ''}:${m.isDeleted ? 1 : 0}:${m.isEdited ? 1 : 0}:${(m.reactions || []).length}`
          )
          .join(',')}`
    ),
    ph: d.priceHistory.length,
    ai: d.aiMessages.length,
    tsk: d.tasks.map((x) => `${x.id}:${x.status}`),
    cmp: d.campaigns.map((x) => `${x.id}:${x.status}:${x.budget}:${x.spent}:${x.clicks}`),
    cnt: d.contents.map((x) => `${x.id}:${x.status}:${x.externalPostId || ''}`),
    mpSku: (d.marketplaceSkuMappings || []).length,
    mpQ: (d.marketplaceOrderQueue || []).map((x) => `${x.id}:${x.status}`),
    mpStl: (d.marketplaceSettlements || []).map((x) => `${x.id}:${x.reconciledToFinance ? 1 : 0}`),
    mktLogs: (d.marketingApiLogs || []).length,
    resP: (d.productResearches || []).map(
      (x) => `${x.id}:${x.stage}:${x.updatedAt}:${x.promotedProductId || ''}:${x.sampleTestLog?.verdict || ''}`
    ),
    supC: (d.supplierCandidates || []).map((x) => `${x.id}:${x.stage}:${x.updatedAt}:${x.convertedSupplierId || ''}`),
    aud: (d.auditLogs || []).length,
    apr: (d.approvalRequests || []).map((x) => `${x.id}:${x.status}:${x.resolvedAt || ''}`),
    obx: (d.outboxQueue || []).map((x) => `${x.id}:${x.status}:${x.attempts}`),
  });
}

export default function App() {
  const activePage = useAppStore((s) => s.activePage);
  const theme = useAppStore((s) => s.theme);
  const setServerAiAvailable = useAppStore((s) => s.setServerAiAvailable);
  const syncInboundWebhooks = useAppStore((s) => s.syncInboundWebhooks);
  const simulateOrIngestInboundMessage = useAppStore((s) => s.simulateOrIngestInboundMessage);
  const setFirebaseSessionState = useAppStore((s) => s.setFirebaseSessionState);
  const hydrateFromCloudData = useAppStore((s) => s.hydrateFromCloudData);
  const switchActiveRole = useAppStore((s) => s.switchActiveRole);

  const cloudSessionRef = useRef<CloudWorkspaceSession | null>(null);
  const suppressCloudPushRef = useRef(false);
  const lastPushedSignatureRef = useRef('');
  const syncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Health check + Real-time SSE Webhook Stream
  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { aiConfigured?: boolean } | null) => {
        if (active && json) {
          setServerAiAvailable(Boolean(json.aiConfigured));
        }
      })
      .catch(() => {
        // offline or unit mode
      });

    void syncInboundWebhooks();

    let evtSource: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      evtSource = new EventSource('/api/communication/stream');

      evtSource.addEventListener('connected', (event) => {
        if (!active) return;
        try {
          const payload = JSON.parse((event as MessageEvent<string>).data) as {
            openwaRealtimeConnected?: boolean;
          };
          if (typeof payload.openwaRealtimeConnected === 'boolean') {
            const cur = useAppStore.getState();
            cur.applyOpenWaSessionEvent({
              sessionId: cur.openWaSessionState?.sessionId || 'default',
              status: cur.openWaSessionState?.status || 'connected',
              realtimeConnected: payload.openwaRealtimeConnected,
            });
          }
          // Re-sync any missed events on reconnect
          void syncInboundWebhooks();
        } catch {
          // ignore
        }
      });

      evtSource.addEventListener('inbound', (event) => {
        if (!active) return;
        try {
          const ev = JSON.parse((event as MessageEvent<string>).data) as {
            id: string;
            provider: WhatsAppProviderId;
            senderPhone?: string;
            from?: string;
            senderName?: string;
            text: string;
          };
          if (!ev?.id || !ev?.text) return;
          const cur = useAppStore.getState();
          const alreadyLogged = (cur.communicationLogs || []).some(
            (l) => l.gatewayMessageId === ev.id
          );
          if (alreadyLogged) return;

          const rawPhone = ev.senderPhone || ev.from || '';
          const phoneNorm = normalizeIndonesianPhone(rawPhone);
          const matchedSupplier = cur.suppliers.find(
            (sup) => normalizeIndonesianPhone(sup.whatsapp) === phoneNorm
          );
          const matchedCustomer = cur.customers.find(
            (cust) => normalizeIndonesianPhone(cust.whatsapp || cust.phone) === phoneNorm
          );
          void simulateOrIngestInboundMessage({
            partyType: matchedSupplier ? 'SUPPLIER' : 'CUSTOMER',
            partyId: matchedSupplier?.id || matchedCustomer?.id,
            senderName: matchedSupplier?.name || matchedCustomer?.name || ev.senderName || rawPhone,
            phone: phoneNorm,
            text: ev.text,
            provider: ev.provider || 'fonnte',
            gatewayMessageId: ev.id,
          });
        } catch {
          // ignore malformed SSE event
        }
      });

      evtSource.addEventListener('message_ack', (event) => {
        if (!active) return;
        try {
          const ev = JSON.parse((event as MessageEvent<string>).data) as {
            gatewayMessageId?: string;
            phone?: string;
            status?: 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'PLAYED' | 'FAILED';
            timestamp?: string;
          };
          if (!ev?.gatewayMessageId || !ev?.status) return;
          useAppStore.getState().applyMessageAckEvent({
            gatewayMessageId: ev.gatewayMessageId,
            phone: ev.phone,
            status: ev.status,
            timestamp: ev.timestamp,
          });
        } catch {
          // ignore
        }
      });

      evtSource.addEventListener('message_deleted', (event) => {
        if (!active) return;
        try {
          const ev = JSON.parse((event as MessageEvent<string>).data) as {
            gatewayMessageId?: string;
            phone?: string;
            deletedBy?: 'AGENT' | 'CUSTOMER' | 'SUPPLIER';
            timestamp?: string;
          };
          if (!ev?.gatewayMessageId) return;
          useAppStore.getState().applyMessageDeletedEvent({
            gatewayMessageId: ev.gatewayMessageId,
            phone: ev.phone,
            deletedBy: ev.deletedBy,
            timestamp: ev.timestamp,
          });
        } catch {
          // ignore
        }
      });

      evtSource.addEventListener('message_edited', (event) => {
        if (!active) return;
        try {
          const ev = JSON.parse((event as MessageEvent<string>).data) as {
            gatewayMessageId?: string;
            phone?: string;
            newText?: string;
            timestamp?: string;
          };
          if (!ev?.gatewayMessageId || !ev?.newText) return;
          useAppStore.getState().applyMessageEditedEvent({
            gatewayMessageId: ev.gatewayMessageId,
            phone: ev.phone,
            newText: ev.newText,
            timestamp: ev.timestamp,
          });
        } catch {
          // ignore
        }
      });

      evtSource.addEventListener('message_reaction', (event) => {
        if (!active) return;
        try {
          const ev = JSON.parse((event as MessageEvent<string>).data) as {
            gatewayMessageId?: string;
            phone?: string;
            emoji?: string;
            sender?: 'AGENT' | 'CUSTOMER' | 'SUPPLIER';
            senderName?: string;
            timestamp?: string;
          };
          if (!ev?.gatewayMessageId) return;
          useAppStore.getState().applyMessageReactionEvent({
            gatewayMessageId: ev.gatewayMessageId,
            phone: ev.phone,
            emoji: ev.emoji || '',
            sender: ev.sender || 'CUSTOMER',
            senderName: ev.senderName,
            timestamp: ev.timestamp,
          });
        } catch {
          // ignore
        }
      });

      evtSource.addEventListener('presence', (event) => {
        if (!active) return;
        try {
          const ev = JSON.parse((event as MessageEvent<string>).data) as {
            phone?: string;
            status?: 'ONLINE' | 'TYPING' | 'RECORDING' | 'OFFLINE';
            timestamp?: string;
          };
          if (!ev?.phone || !ev?.status) return;
          useAppStore.getState().applyConversationPresenceEvent({
            phone: ev.phone,
            status: ev.status,
            timestamp: ev.timestamp,
          });
        } catch {
          // ignore
        }
      });

      evtSource.addEventListener('session_status', (event) => {
        if (!active) return;
        try {
          const ev = JSON.parse((event as MessageEvent<string>).data) as {
            sessionId?: string;
            status?: string;
            qrDataUrl?: string;
            detail?: string;
            timestamp?: string;
          };
          if (!ev?.sessionId || !ev?.status) return;
          useAppStore.getState().applyOpenWaSessionEvent({
            sessionId: ev.sessionId,
            status: ev.status,
            qrDataUrl: ev.qrDataUrl,
            detail: ev.detail,
            realtimeConnected: true,
            timestamp: ev.timestamp,
          });
        } catch {
          // ignore
        }
      });
    }

    let mpEvtSource: EventSource | null = null;
    void useAppStore.getState().refreshMarketplaceStatus();
    if (typeof EventSource !== 'undefined') {
      mpEvtSource = new EventSource('/api/marketplace/stream');

      mpEvtSource.addEventListener('marketplace_connection', () => {
        if (!active) return;
        void useAppStore.getState().refreshMarketplaceStatus();
      });

      mpEvtSource.addEventListener('marketplace_webhook', (event) => {
        if (!active) return;
        try {
          const ev = JSON.parse((event as MessageEvent<string>).data) as {
            eventType?: string;
            order?: MarketplaceInboundOrderPayload;
            summary?: string;
          };
          if (ev.eventType === 'ORDER_CREATED' && ev.order) {
            useAppStore.getState().ingestMarketplaceOrder(ev.order, { source: 'WEBHOOK' });
          } else if (ev.summary) {
            useAppStore.getState().pushToast({
              title: 'Event Webhook Marketplace',
              description: ev.summary,
              variant: 'info',
            });
          }
        } catch {
          // ignore malformed SSE payload
        }
      });
    }

    let mktEvtSource: EventSource | null = null;
    void useAppStore.getState().refreshMarketingStatus();
    if (typeof EventSource !== 'undefined') {
      mktEvtSource = new EventSource('/api/marketing/stream');

      mktEvtSource.addEventListener('marketing_connection', () => {
        if (!active) return;
        void useAppStore.getState().refreshMarketingStatus();
      });

      mktEvtSource.addEventListener('marketing_sync', () => {
        if (!active) return;
        void useAppStore.getState().refreshMarketingStatus();
      });
    }

    return () => {
      active = false;
      evtSource?.close();
      mpEvtSource?.close();
      mktEvtSource?.close();
    };
  }, [setServerAiAvailable, syncInboundWebhooks, simulateOrIngestInboundMessage]);

  // Firebase Auth + Real-Time Firestore Multi-Device Sync
  useEffect(() => {
    let unsubRevision: (() => void) | null = null;
    let active = true;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubRevision) {
        unsubRevision();
        unsubRevision = null;
      }
      if (!active) return;

      if (!user) {
        cloudSessionRef.current = null;
        lastPushedSignatureRef.current = '';
        setFirebaseSessionState({
          firebaseUserInfo: null,
          firebaseWorkspaceId: null,
          firebaseSyncStatus: 'OFFLINE',
        });
        return;
      }

      setFirebaseSessionState({
        firebaseUserInfo: {
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email?.split('@')[0] || 'Pengguna Toko',
          photoURL: user.photoURL || undefined,
        },
        firebaseSyncStatus: 'SYNCING',
      });

      try {
        const conn = await testFirestoreConnection();
        if (!conn.ok && conn.offline) {
          setFirebaseSessionState({ firebaseSyncStatus: 'ERROR' });
          return;
        }

        const localSlice = extractPersistedDataSlice(useAppStore.getState());
        const session = await ensureUserWorkspace(user, localSlice);
        if (!active) return;
        cloudSessionRef.current = session;
        setFirebaseSessionState({
          firebaseWorkspaceId: session.workspaceId,
          firebaseSyncStatus: 'SYNCING',
        });

        if (session.ownerId !== user.uid && session.memberRole) {
          switchActiveRole(session.memberRole, user.displayName || session.memberRole);
        }

        const cloudData = await loadWorkspaceStateFromFirestore(session.workspaceId);
        if (!active) return;

        if (cloudData) {
          suppressCloudPushRef.current = true;
          const mergedInitial = mergeRemoteWorkspaceState(
            extractPersistedDataSlice(useAppStore.getState()),
            cloudData
          );
          hydrateFromCloudData(mergedInitial);
          lastPushedSignatureRef.current = buildDataSignature(
            extractPersistedDataSlice(useAppStore.getState())
          );
          window.setTimeout(() => {
            suppressCloudPushRef.current = false;
          }, 200);
        } else {
          const freshSlice = extractPersistedDataSlice(useAppStore.getState());
          lastPushedSignatureRef.current = buildDataSignature(freshSlice);
          const nextRev = await syncWorkspaceStateToFirestore({
            session,
            user,
            state: freshSlice,
          });
          if (cloudSessionRef.current) cloudSessionRef.current.syncRevision = nextRev;
        }

        setFirebaseSessionState({
          firebaseSyncStatus: 'SYNCED',
          firebaseLastSyncedAt: new Date().toISOString(),
        });

        unsubRevision = subscribeWorkspaceRevision(session.workspaceId, async (rev) => {
          if (!cloudSessionRef.current || rev <= cloudSessionRef.current.syncRevision) return;
          cloudSessionRef.current.syncRevision = rev;
          try {
            const remoteData = await loadWorkspaceStateFromFirestore(session.workspaceId);
            if (remoteData && active) {
              suppressCloudPushRef.current = true;
              const mergedRemote = mergeRemoteWorkspaceState(
                extractPersistedDataSlice(useAppStore.getState()),
                remoteData
              );
              hydrateFromCloudData(mergedRemote);
              lastPushedSignatureRef.current = buildDataSignature(
                extractPersistedDataSlice(useAppStore.getState())
              );
              setFirebaseSessionState({
                firebaseSyncStatus: 'SYNCED',
                firebaseLastSyncedAt: new Date().toISOString(),
              });
              window.setTimeout(() => {
                suppressCloudPushRef.current = false;
              }, 200);
            }
          } catch {
            // keep local state intact
          }
        });
      } catch (err) {
        console.warn('Sinkronisasi cloud gagal:', err);
        if (active) {
          setFirebaseSessionState({ firebaseSyncStatus: 'ERROR' });
        }
      }
    });

    const unsubStore = useAppStore.subscribe((state) => {
      const session = cloudSessionRef.current;
      const user = auth.currentUser;
      if (!session || !user || suppressCloudPushRef.current) return;

      const slice = extractPersistedDataSlice(state);
      const nextSig = buildDataSignature(slice);
      if (nextSig === lastPushedSignatureRef.current) return;

      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(async () => {
        const curSession = cloudSessionRef.current;
        const curUser = auth.currentUser;
        if (!curSession || !curUser || suppressCloudPushRef.current) return;
        const latestSlice = extractPersistedDataSlice(useAppStore.getState());
        const latestSig = buildDataSignature(latestSlice);
        if (latestSig === lastPushedSignatureRef.current) return;

        lastPushedSignatureRef.current = latestSig;
        useAppStore.getState().setFirebaseSessionState({ firebaseSyncStatus: 'SYNCING' });
        try {
          const nextRev = await syncWorkspaceStateToFirestore({
            session: curSession,
            user: curUser,
            state: latestSlice,
          });
          if (cloudSessionRef.current) cloudSessionRef.current.syncRevision = nextRev;
          useAppStore.getState().setFirebaseSessionState({
            firebaseSyncStatus: 'SYNCED',
            firebaseLastSyncedAt: new Date().toISOString(),
          });
        } catch {
          useAppStore.getState().setFirebaseSessionState({ firebaseSyncStatus: 'ERROR' });
        }
      }, 1800);
    });

    return () => {
      active = false;
      unsubAuth();
      unsubStore();
      if (unsubRevision) unsubRevision();
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, [setFirebaseSessionState, hydrateFromCloudData, switchActiveRole]);

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return <OverviewPage />;
      case 'beginner-guide':
        return <BeginnerPlaybookPage />;
      case 'process-flowchart':
        return <ProcessFlowchartPage />;
      case 'world':
        return <WorldPage />;
      case 'orders':
        return <OrdersPage />;
      case 'payment-validation':
        return <PaymentCodRiskPage />;
      case 'products':
        return <ProductsPage />;
      case 'research':
        return <ResearchPage />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'fulfillment':
        return <FulfillmentPage />;
      case 'customers':
        return <CustomersPage />;
      case 'channels':
        return <ChannelsPage />;
      case 'marketing':
        return <MarketingPage />;
      case 'marketing-guide':
        return <MarketingGuidePage />;
      case 'inbox':
        return <InboxPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'finance':
        return <FinancePage />;
      case 'team':
        return <TeamPage />;
      case 'assistant':
        return <AssistantPage />;
      case 'achievements':
        return <AchievementsPage />;
      case 'integrations':
        return <IntegrationsPage />;
      case 'uat-checklist':
        return <UatChecklistPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <OverviewPage />;
    }
  };

  return (
    <AppShell>
      {renderPage()}
      <CommandPalette />
      <CreateOrderModal />
      <OrderDetailModal />
      <OrderProgressModal />
      <ShippingLabelModal />
      <CreateBusinessModal />
      <GlobalConfirmDialog />
      <ToastContainer />
      <ExtensionBridgeListener />
    </AppShell>
  );
}
