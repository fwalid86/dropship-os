import { create } from 'zustand';
import { createCatalogSupplierSlice } from './slices/catalogSupplierSlice';
import { createCommunicationSlice } from './slices/communicationSlice';
import { createFinanceSettlementSlice } from './slices/financeSettlementSlice';
import { createInitialUiState, getInitialData } from './slices/helpers';
import { createMarketplaceMarketingSlice } from './slices/marketplaceMarketingSlice';
import { createOrderProcurementSlice } from './slices/orderProcurementSlice';
import { createResearchSlice } from './slices/researchSlice';
import { createSystemSlice } from './slices/systemSlice';
import { AppStore } from './slices/types';

export type { AppStore } from './slices/types';

const initialData = getInitialData();

export const useAppStore = create<AppStore>()((...a) => ({
  ...initialData,
  ...createInitialUiState(initialData),
  ...createSystemSlice(...a),
  ...createCatalogSupplierSlice(...a),
  ...createOrderProcurementSlice(...a),
  ...createFinanceSettlementSlice(...a),
  ...createCommunicationSlice(...a),
  ...createMarketplaceMarketingSlice(...a),
  ...createResearchSlice(...a),
}));
