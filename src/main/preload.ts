// Disable no-unused-vars, broken for spread args
/* eslint no-unused-vars: off */
import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron';
import {
  Vendor,
  Product,
  Customer,
  Transaction,
  Staff,
  PaymentRecord,
} from '../generated/prisma';

export type Channels = 'ipc-example';

const electronHandler = {
  ipcRenderer: {
    sendMessage(channel: Channels, ...args: unknown[]) {
      ipcRenderer.send(channel, ...args);
    },
    on(channel: Channels, func: (...args: unknown[]) => void) {
      const subscription = (_event: IpcRendererEvent, ...args: unknown[]) =>
        func(...args);
      ipcRenderer.on(channel, subscription);

      return () => {
        ipcRenderer.removeListener(channel, subscription);
      };
    },
    once(channel: Channels, func: (...args: unknown[]) => void) {
      ipcRenderer.once(channel, (_event, ...args) => func(...args));
    },
  },
};

contextBridge.exposeInMainWorld('electron', electronHandler);
contextBridge.exposeInMainWorld('api', {
  testConnection: () => ipcRenderer.invoke('db:testConnection'),
  login: (data: any) => ipcRenderer.invoke('auth:login', data),
  logout: () => ipcRenderer.invoke('auth:logout'),
  check: () => ipcRenderer.invoke('auth:check'),
  getProducts: () => ipcRenderer.invoke('db:getProducts'),
  getProductDetail: (id: string) =>
    ipcRenderer.invoke('db:getProductDetail', id),
  getTodaySalesSummary: () => ipcRenderer.invoke('db:getTodaySalesSummary'),
  createProductData: (product: Product) =>
    ipcRenderer.invoke('db:createProductData', product),
  updateProductData: (product: Product) =>
    ipcRenderer.invoke('db:updateProductData', product),
  createVendorData: (vendor: Vendor) =>
    ipcRenderer.invoke('db:createVendorData', vendor),
  getVendors: () => ipcRenderer.invoke('db:getVendors'),
  getVendorDetail: (id: string) => ipcRenderer.invoke('db:getVendorDetail', id),
  updateVendor: (vendor: Vendor) =>
    ipcRenderer.invoke('db:updateVendor', vendor),
  incrementVendorCredit: (id: string, amount: number) =>
    ipcRenderer.invoke('db:incrementVendorCredit', { id, amount }),
  createCustomerData: (customer: Customer) =>
    ipcRenderer.invoke('db:createCustomerData', customer),
  getCustomers: () => ipcRenderer.invoke('db:getCustomers'),
  getCustomerDetail: (id: string) =>
    ipcRenderer.invoke('db:getCustomerDetail', id),
  getCustomerByType: (type: string) =>
    ipcRenderer.invoke('db:getCustomerByType', type),
  getCustomerTransactions: (id: string) =>
    ipcRenderer.invoke('db:getCustomerTransactions', id),
  updateCustomer: (customer: Customer) =>
    ipcRenderer.invoke('db:updateCustomer', customer),
  createTransactionData: (transaction: Transaction) =>
    ipcRenderer.invoke('db:createTransactionData', transaction),
  getTransactions: () => ipcRenderer.invoke('db:getTransactions'),
  updateTransaction: (transaction: Transaction) =>
    ipcRenderer.invoke('db:updateTransaction', transaction),
  createStaffData: (staff: Staff) =>
    ipcRenderer.invoke('db:createStaffData', staff),
  getStaffs: () => ipcRenderer.invoke('db:getStaffs'),
  updateStaff: (staff: Staff) => ipcRenderer.invoke('db:updateStaff', staff),
  createPaymentRecordData: (paymentRecord: PaymentRecord) =>
    ipcRenderer.invoke('db:createPaymentRecordData', paymentRecord),
  getPaymentRecords: () => ipcRenderer.invoke('db:getPaymentRecords'),
  getPaymentRecordsWithCustomerId: (id: string) =>
    ipcRenderer.invoke('db:getPaymentRecordsWithCustomerId', id),
  getPaymentRecordsWithVendorId: (id: string) =>
    ipcRenderer.invoke('db:getPaymentRecordsWithVendorId', id),
  updatePaymentRecord: (paymentRecord: PaymentRecord) =>
    ipcRenderer.invoke('db:updatePaymentRecord', paymentRecord),
  createPurchaseData: (purchase: any) =>
    ipcRenderer.invoke('db:createPurchaseData', purchase),
  getPurchases: () => ipcRenderer.invoke('db:getPurchases'),
  getPurchaseByVendor: (id: string) =>
    ipcRenderer.invoke('db:getPurchaseByVendor', id),
  getPurchaseDetail: (id: string) =>
    ipcRenderer.invoke('db:getPurchaseDetail', id),
  updatePurchase: (purchase: any) =>
    ipcRenderer.invoke('db:updatePurchase', purchase),
  getCollectionRoutes: () => ipcRenderer.invoke('db:getCollectionRoutes'),
  getMarketPrices: () => ipcRenderer.invoke('db:getMarketPrices'),
  updateMarketPrices: (data: any) =>
    ipcRenderer.invoke('db:updateMarketPrices', data),
  getEggCollections: (query: any) =>
    ipcRenderer.invoke('db:getEggCollections', query),
  createEggCollection: (data: any) =>
    ipcRenderer.invoke('db:createEggCollection', data),
  updateEggCollection: (data: any) =>
    ipcRenderer.invoke('db:updateEggCollection', data),
  markEggCollectionPaid: (data: { id: string; staffId: string }) =>
    ipcRenderer.invoke('db:markEggCollectionPaid', data),
  createCollectionRoute: (data: any) =>
    ipcRenderer.invoke('db:createCollectionRoute', data),
  updateCollectionRoute: (data: any) =>
    ipcRenderer.invoke('db:updateCollectionRoute', data),
  deleteCollectionRoute: (id: string) =>
    ipcRenderer.invoke('db:deleteCollectionRoute', id),
  getFinancialDashboardData: (data: { period: string; date: string }) =>
    ipcRenderer.invoke('db:getFinancialDashboardData', data),
  getEggInventory: () => ipcRenderer.invoke('db:getEggInventory'),
  adjustEggInventory: (data: any) =>
    ipcRenderer.invoke('db:adjustEggInventory', data),
  getEggDeliveries: (query?: any) =>
    ipcRenderer.invoke('db:getEggDeliveries', query),
  createEggDelivery: (data: any) =>
    ipcRenderer.invoke('db:createEggDelivery', data),
  updateEggDelivery: (data: any) =>
    ipcRenderer.invoke('db:updateEggDelivery', data),
  deleteEggDelivery: (id: string) =>
    ipcRenderer.invoke('db:deleteEggDelivery', id),
  syncNow: () => ipcRenderer.invoke('db:syncNow'),
  getSyncLogs: (limit?: number) => ipcRenderer.invoke('db:getSyncLogs', limit),
  clearSyncLogs: () => ipcRenderer.invoke('db:clearSyncLogs'),
  getLicenseStatus: () => ipcRenderer.invoke('license:status'),
  activateLicense: (key: string) => ipcRenderer.invoke('license:activate', key),
  resetPasswordWithCode: (data: {
    code: string;
    username: string;
    newPassword: string;
  }) => ipcRenderer.invoke('auth:resetWithCode', data),

  // First-run setup
  getSetupStatus: () => ipcRenderer.invoke('setup:status'),
  setupTestCloud: (data: { uri: string; dbName?: string }) =>
    ipcRenderer.invoke('setup:testCloud', data),
  setupCreateShop: (data: any) => ipcRenderer.invoke('setup:createShop', data),
  setupChooseFile: () => ipcRenderer.invoke('setup:chooseFile'),
  setupUnlockFile: (pin: string) => ipcRenderer.invoke('setup:unlockFile', pin),
  getShopDevices: () => ipcRenderer.invoke('license:devices'),
  setShopDeviceRemoved: (id: string, removed: boolean) =>
    ipcRenderer.invoke('license:setDeviceRemoved', { id, removed }),
  setupJoinShop: (data: { uri?: string; dbName?: string; fromFile?: boolean }) =>
    ipcRenderer.invoke('setup:joinShop', data),
  getMachineCode: () => ipcRenderer.invoke('license:machineCode'),

  // Auth
  changePassword: (data: { currentPassword: string; newPassword: string }) =>
    ipcRenderer.invoke('auth:changePassword', data),

  // Sales
  checkout: (data: any) => ipcRenderer.invoke('sales:checkout', data),
  refundTransaction: (data: {
    transactionId: string;
    items?: { itemId: string; quantity: number }[];
    reason?: string;
  }) => ipcRenderer.invoke('sales:refund', data),
  getDailyReport: (date?: string) => ipcRenderer.invoke('sales:dailyReport', date),
  // A5 voucher
  saveVoucherPdf: (id: string) => ipcRenderer.invoke('print:voucherPdf', id),
  getVoucherPreview: (header?: any) => ipcRenderer.invoke('print:voucherPreview', header),
  testVoucher: () => ipcRenderer.invoke('print:testVoucher'),
  // PDF export
  savePdf: (report: any) => ipcRenderer.invoke('pdf:save', report),
  openLastPdf: () => ipcRenderer.invoke('pdf:openLast'),
  // Expenses
  getExpenses: (filter?: any) => ipcRenderer.invoke('expenses:list', filter),
  getExpenseSummary: (filter?: any) => ipcRenderer.invoke('expenses:summary', filter),
  createExpense: (data: any) => ipcRenderer.invoke('expenses:create', data),
  updateExpense: (data: any) => ipcRenderer.invoke('expenses:update', data),
  voidExpense: (data: { id: string; reason: string }) => ipcRenderer.invoke('expenses:void', data),
  recordCustomerPayment: (data: any) =>
    ipcRenderer.invoke('db:recordCustomerPayment', data),

  // Printing
  printReceipt: (id: string, reprint = false) =>
    ipcRenderer.invoke('print:receipt', { id, reprint }),
  printDailyReport: (report: any) =>
    ipcRenderer.invoke('print:dailyReport', report),
  testPrint: () => ipcRenderer.invoke('print:test'),
  getPrinters: () => ipcRenderer.invoke('print:getPrinters'),

  // Settings & backup
  getAppSettings: () => ipcRenderer.invoke('settings:get'),
  saveAppSettings: (settings: any) =>
    ipcRenderer.invoke('settings:save', settings),
  createBackup: () => ipcRenderer.invoke('backup:create'),
  restoreBackup: () => ipcRenderer.invoke('backup:restore'),
  listBackups: () => ipcRenderer.invoke('backup:list'),

  // Cloud (MongoDB Atlas)
  getCloudSettings: () => ipcRenderer.invoke('sync:getCloudSettings'),
  saveCloudSettings: (data: { uri?: string; dbName?: string }) =>
    ipcRenderer.invoke('sync:saveCloudSettings', data),
  testCloudConnection: (data?: { uri?: string; dbName?: string }) =>
    ipcRenderer.invoke('sync:testCloud', data),
  restoreFromCloudSettings: () => ipcRenderer.invoke('sync:restoreFromCloud'),

  // Sync status
  getSyncStatus: () => ipcRenderer.invoke('sync:status'),
  onSyncStatus: (callback: (status: any) => void) => {
    const listener = (_e: IpcRendererEvent, status: any) => callback(status);
    ipcRenderer.on('sync:statusChanged', listener);
    return () => ipcRenderer.removeListener('sync:statusChanged', listener);
  },
  onDataChanged: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('app:dataChanged', listener);
    return () => ipcRenderer.removeListener('app:dataChanged', listener);
  },
});

export type ElectronHandler = typeof electronHandler;
