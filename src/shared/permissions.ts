// Role-based access shared by the main process (enforcement) and the
// renderer (hiding screens). Positions come from the StaffPosition enum.

export type Permission =
  | 'pos' // make sales, take customer payments
  | 'refund' // refund / void sales
  | 'inventory' // products, purchase orders, receiving, vendors
  | 'customers'
  | 'eggs'
  | 'financial'
  | 'expenses' // record and view expenses; managers can edit/void any
  | 'reports'
  | 'staff'
  | 'settings'; // settings, market prices, backup/restore, sync logs

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  ADMIN: [
    'pos',
    'refund',
    'inventory',
    'customers',
    'eggs',
    'financial',
    'expenses',
    'reports',
    'staff',
    'settings',
  ],
  MANAGER: [
    'pos',
    'refund',
    'inventory',
    'customers',
    'eggs',
    'financial',
    'expenses',
    'reports',
    'staff',
    'settings',
  ],
  SUPERVISOR: [
    'pos',
    'refund',
    'inventory',
    'customers',
    'eggs',
    'financial',
    'expenses',
    'reports',
  ],
  CASHIER: ['pos', 'customers', 'reports'],
  COLLECTOR: ['eggs', 'customers'],
};

export function permissionsFor(position?: string | null): Permission[] {
  if (!position) return [];
  return ROLE_PERMISSIONS[String(position).toUpperCase()] || [];
}

export function hasPermission(
  position: string | null | undefined,
  permission: Permission,
): boolean {
  return permissionsFor(position).includes(permission);
}

// Which permission each screen (tab) needs.
export const TAB_PERMISSIONS: Record<string, Permission> = {
  pos: 'pos',
  inventory: 'inventory',
  purchaseOrders: 'inventory',
  receiveShipment: 'inventory',
  customers: 'customers',
  customerDetail: 'customers',
  vendors: 'inventory',
  vendorDetail: 'inventory',
  eggs: 'eggs',
  financial: 'financial',
  expenses: 'expenses',
  reports: 'reports',
  staff: 'staff',
  settings: 'settings',
};
