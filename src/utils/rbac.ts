import { NavPage, TeamRole } from '../types/domain';

export interface RolePermissions {
  role: TeamRole;
  label: string;
  description: string;
  canConfirmPaymentClaim: boolean;
  canApproveHighRiskActions: boolean;
  canViewNetProfit: boolean;
  canManageFinanceTransactions: boolean;
  canReconcileMutations: boolean;
  canRecordRtsLoss: boolean;
  canManageFulfillment: boolean;
  canRestoreBackup: boolean;
  canManageTeamRoles: boolean;
  canEditProductsAndPricing: boolean;
  canManageMarketing: boolean;
}

export const ROLE_PERMISSION_MATRIX: Record<TeamRole, RolePermissions> = {
  Owner: {
    role: 'Owner',
    label: 'Owner (Akses Penuh)',
    description: 'Kendali penuh: pengesahan transfer, laba bersih P&L, restore cadangan, & manajemen peran tim.',
    canConfirmPaymentClaim: true,
    canApproveHighRiskActions: true,
    canViewNetProfit: true,
    canManageFinanceTransactions: true,
    canReconcileMutations: true,
    canRecordRtsLoss: true,
    canManageFulfillment: true,
    canRestoreBackup: true,
    canManageTeamRoles: true,
    canEditProductsAndPricing: true,
    canManageMarketing: true,
  },
  'Finance Officer': {
    role: 'Finance Officer',
    label: 'Finance Officer',
    description: 'Berwenang mengesahkan mutasi transfer, rekonsiliasi escrow, laporan P&L laba bersih, & beban RTS.',
    canConfirmPaymentClaim: true,
    canApproveHighRiskActions: true,
    canViewNetProfit: true,
    canManageFinanceTransactions: true,
    canReconcileMutations: true,
    canRecordRtsLoss: true,
    canManageFulfillment: false,
    canRestoreBackup: false,
    canManageTeamRoles: false,
    canEditProductsAndPricing: false,
    canManageMarketing: false,
  },
  'Operations Lead': {
    role: 'Operations Lead',
    label: 'Operations Lead',
    description: 'Mengelola katalog, supplier, PO otomatis, resi & pelacakan, serta penanganan retur logistik.',
    canConfirmPaymentClaim: false,
    canApproveHighRiskActions: false,
    canViewNetProfit: false,
    canManageFinanceTransactions: false,
    canReconcileMutations: false,
    canRecordRtsLoss: true,
    canManageFulfillment: true,
    canRestoreBackup: false,
    canManageTeamRoles: false,
    canEditProductsAndPricing: true,
    canManageMarketing: false,
  },
  'CS & Order Admin': {
    role: 'CS & Order Admin',
    label: 'CS & Order Admin',
    description: 'Input pesanan, follow-up COD, kotak masuk WA & klaim transfer (tidak dapat mengesahkan mutasi final).',
    canConfirmPaymentClaim: false,
    canApproveHighRiskActions: false,
    canViewNetProfit: false,
    canManageFinanceTransactions: false,
    canReconcileMutations: false,
    canRecordRtsLoss: false,
    canManageFulfillment: true,
    canRestoreBackup: false,
    canManageTeamRoles: false,
    canEditProductsAndPricing: false,
    canManageMarketing: false,
  },
  'Marketing Specialist': {
    role: 'Marketing Specialist',
    label: 'Marketing Specialist',
    description: 'Mengelola kampanye iklan, kalender konten, kanal jualan, dan copywriting AI.',
    canConfirmPaymentClaim: false,
    canApproveHighRiskActions: false,
    canViewNetProfit: false,
    canManageFinanceTransactions: false,
    canReconcileMutations: false,
    canRecordRtsLoss: false,
    canManageFulfillment: false,
    canRestoreBackup: false,
    canManageTeamRoles: false,
    canEditProductsAndPricing: true,
    canManageMarketing: true,
  },
};

export function getRolePermissions(role: TeamRole | undefined): RolePermissions {
  return ROLE_PERMISSION_MATRIX[role || 'Owner'] || ROLE_PERMISSION_MATRIX.Owner;
}

export function canAccessSensitivePageAction(role: TeamRole, page: NavPage): boolean {
  const perms = getRolePermissions(role);
  if (page === 'finance') return perms.canViewNetProfit;
  if (page === 'settings') return perms.canRestoreBackup;
  if (page === 'team') return perms.canManageTeamRoles;
  return true;
}
