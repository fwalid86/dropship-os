import { useEffect } from 'react';
import { AppShell } from './components/layout/AppShell';
import { CommandPalette } from './components/layout/CommandPalette';
import { CreateBusinessModal } from './components/business/CreateBusinessModal';
import { CreateOrderModal } from './components/orders/CreateOrderModal';
import { OrderDetailModal } from './components/orders/OrderDetailModal';
import { OrderProgressModal } from './components/orders/OrderProgressModal';
import { ToastContainer } from './components/ui/Primitives';
import { AchievementsPage } from './pages/AchievementsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AssistantPage } from './pages/AssistantPage';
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
import { ProductsPage } from './pages/ProductsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { TeamPage } from './pages/TeamPage';
import { WorldPage } from './pages/WorldPage';
import { useAppStore } from './stores/useAppStore';

export default function App() {
  const activePage = useAppStore((s) => s.activePage);
  const theme = useAppStore((s) => s.theme);
  const setServerAiAvailable = useAppStore((s) => s.setServerAiAvailable);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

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
    return () => {
      active = false;
    };
  }, [setServerAiAvailable]);

  const renderPage = () => {
    switch (activePage) {
      case 'overview':
        return <OverviewPage />;
      case 'world':
        return <WorldPage />;
      case 'orders':
        return <OrdersPage />;
      case 'payment-validation':
        return <PaymentCodRiskPage />;
      case 'products':
        return <ProductsPage />;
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
      <CreateBusinessModal />
      <ToastContainer />
    </AppShell>
  );
}
