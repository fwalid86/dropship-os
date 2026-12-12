import { DropshipStateData } from '../types/domain';

export interface BusinessRepository {
  readonly mode: 'LOCAL_STORAGE' | 'SUPABASE_READY';
  load(): DropshipStateData | null;
  save(state: DropshipStateData): void;
  clear(): void;
}

const STORAGE_KEY = 'dropship_os_state_v1';

export class LocalStorageRepository implements BusinessRepository {
  readonly mode = 'LOCAL_STORAGE' as const;

  load(): DropshipStateData | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as DropshipStateData;
    } catch (err) {
      console.warn('Gagal memuat data lokal:', err);
      return null;
    }
  }

  save(state: DropshipStateData): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Gagal menyimpan data lokal:', err);
    }
  }

  clear(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
      console.warn('Gagal menghapus data lokal:', err);
    }
  }
}

export const POSTGRES_SCHEMA_BLUEPRINT = `
-- Dropship OS — PostgreSQL / Supabase Compatible Schema Blueprint
-- Entities: businesses, suppliers, products, product_variants, supplier_products,
-- sales_channels, customers, orders, order_items, order_status_history,
-- purchase_orders, purchase_order_items, shipments, transactions,
-- campaigns, contents, conversations, team_members, tasks,
-- player_profiles, xp_transactions, user_achievements, world_configurations
`;

export const repository: BusinessRepository = new LocalStorageRepository();
