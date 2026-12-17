/* eslint global-require: off, no-console: off, promise/always-return: off */

import 'dotenv/config';
import path from 'path';
import { app, BrowserWindow, shell, ipcMain } from 'electron';
import { autoUpdater } from 'electron-updater';
import log from 'electron-log';
import MenuBuilder from './menu';
import { resolveHtmlPath } from './util';

// ✅ Import our database service
import { databaseService } from './database';
import { InventoryService } from './services/inventoryService';
import { VendorService } from './services/vendorService';
import { CustomerService } from './services/customerService';
import { TransactionService } from './services/transactionService';
import { StaffService } from './services/staffService';
import { AuthService } from './services/authService';
import { PaymentRecordService } from './services/paymentService';
import { ExpenseService } from './services/expenseService';
import { PdfService } from './services/pdfService';
import { PurchaseService } from './services/purchaseService';
import { EggCollectionService } from './services/eggCollectionService';
import { FinancialService } from './services/financialService';
import { EggInventoryService } from './services/eggInventoryService.js';
import { SyncService } from './services/syncService.js';
import { LicenseService, getMachineCode } from './services/licenseService.js';
import { SalesService } from './services/salesService';
import { SetupService } from './services/setupService';
import { PrintService } from './services/printService';
import { BackupService } from './services/backupService';
import { AppSettingsService, audit } from './services/appSettingsService';
import { hasPermission, Permission } from '../shared/permissions';

class AppUpdater {
  constructor() {
    log.transports.file.level = 'info';
    autoUpdater.logger = log;
    autoUpdater.checkForUpdatesAndNotify();
  }
}

let mainWindow: BrowserWindow | null = null;

// Tell the renderer that sales/stock data changed (refreshes the sidebar).
const notifyDataChanged = () => {
  mainWindow?.webContents.send('app:dataChanged');
};

// ---------------------------
// Existing IPC test
// ---------------------------
ipcMain.on('ipc-example', async (event, arg) => {
  const msgTemplate = (pingPong: string) => `IPC test: ${pingPong}`;
  console.log(msgTemplate(arg));
  event.reply('ipc-example', msgTemplate('pong'));
});

// ---------------------------
// IPC handlers
// Every handler goes through `handle()`, which checks that someone is logged
// in and that their role allows the action (see src/shared/permissions.ts).
// ---------------------------
type Access = 'public' | 'auth' | Permission;

// Removes password hashes from anything sent to the renderer, including
// nested records such as transaction.staff or paymentRecord.staff.
const stripSecrets = (value: any, depth = 0): any => {
  if (value === null || typeof value !== 'object' || depth > 8) return value;
  if (value instanceof Date || Buffer.isBuffer(value)) return value;
  if (Array.isArray(value)) return value.map((v) => stripSecrets(v, depth + 1));
  const out: any = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === 'password') continue;
    out[k] = stripSecrets(v, depth + 1);
  }
  return out;
};

const handle = (
  channel: string,
  access: Access,
  fn: (data: any, staff: any) => any,
) => {
  ipcMain.handle(channel, async (_event, data) => {
    const staff = AuthService.getCurrentStaff();
    if (access !== 'public') {
      if (!staff) throw new Error('Your session has ended. Please log in again.');
      if (staff.mustChangePassword && !channel.startsWith('auth:')) {
        throw new Error('Please change your password first.');
      }
      if (access !== 'auth' && !hasPermission(staff.position, access)) {
        throw new Error('You do not have permission to do this.');
      }
    }
    return stripSecrets(await fn(data, staff));
  });
};

// --- Auth ---
handle('db:testConnection', 'public', () => databaseService.testConnection());
handle('auth:login', 'public', (data) => AuthService.login(data));
handle('auth:logout', 'public', () => AuthService.logout());
handle('auth:check', 'public', () => AuthService.checkAuth());
handle('auth:changePassword', 'auth', (data) => AuthService.changePassword(data));
handle('auth:resetWithCode', 'public', (data) => AuthService.resetWithCode(data));

// --- First-run setup (refuses to run once any staff account exists) ---
handle('setup:status', 'public', () => SetupService.getStatus());
handle('setup:testCloud', 'public', (data) => SetupService.testCloud(data));
handle('setup:createShop', 'public', (data) => SetupService.createShop(data));
handle('setup:chooseFile', 'public', () => SetupService.chooseSetupFile());
handle('setup:unlockFile', 'public', (pin: string) => SetupService.unlockSetupFile(pin));
handle('setup:joinShop', 'public', async (data) => {
  const result = await SetupService.joinShop(data);
  notifyDataChanged();
  return result;
});

// --- Dashboard / sales ---
handle('db:getTodaySalesSummary', 'auth', () => SalesService.getDashboardStats());
handle('sales:checkout', 'pos', async (data, staff) => {
  const sale = await SalesService.checkout(data, staff);
  notifyDataChanged();
  return sale;
});
handle('sales:refund', 'refund', async (data, staff) => {
  const result = await SalesService.refund(data, staff);
  notifyDataChanged();
  return result;
});
handle('sales:dailyReport', 'reports', (date) => SalesService.getDailyReport(date));
handle('print:receipt', 'auth', (data) =>
  PrintService.printReceipt(data?.id ?? data, { reprint: !!data?.reprint }),
);
handle('print:dailyReport', 'reports', (report) => PrintService.printDailyReport(report));
handle('print:voucherPdf', 'auth', (id) => PrintService.saveVoucherPdf(id, mainWindow));
handle('print:voucherPreview', 'auth', (header) => PrintService.voucherPreview(header));
handle('print:testVoucher', 'settings', () => PrintService.testVoucher());
handle('print:test', 'settings', () => PrintService.testPrint());
handle('print:getPrinters', 'settings', () => PrintService.getPrinters());

// --- Products ---
handle('db:getProducts', 'auth', () => InventoryService.getAllProduct());
handle('db:getProductDetail', 'auth', (id) => InventoryService.getProductDetail(id));
handle('db:createProductData', 'inventory', (data) => InventoryService.createProduct(data));
handle('db:updateProductData', 'inventory', (data) => InventoryService.updateProduct(data));

// --- Vendors ---
handle('db:createVendorData', 'inventory', (data) => VendorService.createVendor(data));
handle('db:getVendors', 'auth', () => VendorService.getVendors());
handle('db:getVendorDetail', 'auth', (id) => VendorService.getVendorDetail(id));
handle('db:incrementVendorCredit', 'inventory', (data) =>
  VendorService.incrementVendorCredit(data.id, data.amount),
);
handle('db:updateVendor', 'inventory', (data) => VendorService.updateVendor(data));

// --- Customers ---
handle('db:createCustomerData', 'customers', (data) => CustomerService.createCustomer(data));
handle('db:getCustomers', 'auth', () => CustomerService.getCustomers());
handle('db:getCustomerByType', 'auth', (type) => CustomerService.getCustomerByType(type));
handle('db:getCustomerDetail', 'auth', (id) => CustomerService.getCustomerById(id));
handle('db:getCustomerTransactions', 'auth', (id) =>
  CustomerService.getCustomerTransactions(id),
);
handle('db:updateCustomer', 'customers', (data) => CustomerService.updateCustomer(data));
handle('db:recordCustomerPayment', 'customers', (data, staff) =>
  PaymentRecordService.recordCustomerPayment(data, staff),
);

// --- Transactions ---
// Sales go through sales:checkout. This stays for purchase/receiving records.
handle('db:createTransactionData', 'inventory', (data) =>
  TransactionService.createTransaction(data),
);
handle('db:getTransactions', 'reports', () => TransactionService.getTransactions());
handle('db:updateTransaction', 'refund', (data) => TransactionService.updateTransaction(data));

// --- Staff ---
handle('db:createStaffData', 'staff', (data, staff) => StaffService.createStaff(data, staff.id));
handle('db:getStaffs', 'auth', () => StaffService.getStaffs());
handle('db:updateStaff', 'staff', async (data, staff) => {
  const updated = await StaffService.updateStaff(data, staff.id);
  AuthService.refreshIfCurrent(updated);
  return updated;
});

// --- Payment records ---
handle('db:createPaymentRecordData', 'auth', (data) =>
  PaymentRecordService.createPaymentRecord(data),
);
handle('db:getPaymentRecords', 'auth', () => PaymentRecordService.getPaymentRecords());
handle('db:getPaymentRecordsWithCustomerId', 'auth', (id) =>
  PaymentRecordService.getPaymentRecordsWithCustomerId(id),
);
handle('db:getPaymentRecordsWithVendorId', 'auth', (id) =>
  PaymentRecordService.getPaymentRecordsWithVendorId(id),
);
handle('db:updatePaymentRecord', 'financial', (data) =>
  PaymentRecordService.updatePaymentRecord(data),
);

// --- Purchases ---
handle('db:createPurchaseData', 'inventory', (data) => PurchaseService.createPurchase(data));
handle('db:getPurchases', 'auth', () => PurchaseService.getPurchases());
handle('db:getPurchaseByVendor', 'auth', (id) => PurchaseService.getPurchaseByVendor(id));
handle('db:getPurchaseDetail', 'auth', (id) => PurchaseService.getPurchaseDetail(id));
handle('db:updatePurchase', 'inventory', (data) => PurchaseService.updatePurchase(data));

// --- Eggs ---
handle('db:getCollectionRoutes', 'auth', () => EggCollectionService.getCollectionRoutes());
handle('db:getMarketPrices', 'auth', () => EggCollectionService.getMarketPrices());
handle('db:updateMarketPrices', 'settings', (data) =>
  EggCollectionService.updateMarketPrices(data),
);
handle('db:getEggCollections', 'auth', (data) => EggCollectionService.getEggCollections(data));
handle('db:createEggCollection', 'eggs', (data) => EggCollectionService.createEggCollection(data));
handle('db:updateEggCollection', 'eggs', (data) => EggCollectionService.updateEggCollection(data));
handle('db:markEggCollectionPaid', 'eggs', (data) =>
  EggCollectionService.markCollectionPaid(data.id, data.staffId),
);
handle('db:createCollectionRoute', 'eggs', (data) =>
  EggCollectionService.createCollectionRoute(data),
);
handle('db:updateCollectionRoute', 'eggs', (data) =>
  EggCollectionService.updateCollectionRoute(data),
);
handle('db:deleteCollectionRoute', 'eggs', (id) => EggCollectionService.deleteCollectionRoute(id));
handle('db:getEggInventory', 'auth', () => EggInventoryService.getEggInventory());
handle('db:adjustEggInventory', 'eggs', (data) => EggInventoryService.adjustEggInventory(data));
handle('db:getEggDeliveries', 'auth', (data) => EggInventoryService.getEggDeliveries(data));
handle('db:createEggDelivery', 'eggs', (data) => EggInventoryService.createEggDelivery(data));
handle('db:updateEggDelivery', 'eggs', (data) => EggInventoryService.updateEggDelivery(data));
handle('db:deleteEggDelivery', 'eggs', (id) => EggInventoryService.deleteEggDelivery(id));

// --- Financial ---
// --- PDF export (any logged-in user: a report holds only what their screen shows) ---
handle('pdf:save', 'auth', (report, staff) => PdfService.save(report, staff, mainWindow));
handle('pdf:openLast', 'auth', () => PdfService.openLast());

// --- Expenses ---
handle('expenses:list', 'expenses', (filter) => ExpenseService.list(filter));
handle('expenses:summary', 'expenses', (filter) => ExpenseService.summary(filter));
handle('expenses:create', 'expenses', (data, staff) => ExpenseService.create(data, staff));
handle('expenses:update', 'expenses', (data, staff) => ExpenseService.update(data, staff));
handle('expenses:void', 'expenses', (data, staff) => ExpenseService.void(data, staff));

handle('db:getFinancialDashboardData', 'financial', (data) =>
  FinancialService.getFinancialDashboardData(data.period, data.date),
);

// --- Sync ---
handle('db:syncNow', 'auth', async () => {
  await SyncService.syncNow();
  return SyncService.getStatus();
});
handle('sync:status', 'auth', () => SyncService.getStatus());
handle('db:getSyncLogs', 'auth', (limit?: number) => SyncService.getSyncLogs(limit));
handle('sync:getCloudSettings', 'settings', () => SyncService.getCloudSettings());
handle('sync:saveCloudSettings', 'settings', async (data, staff) => {
  const saved = await SyncService.saveCloudSettings(data);
  await audit('system_settings', 'cloud', 'UPDATE', staff.id, {
    host: saved.host,
    dbName: saved.dbName,
  });
  return saved;
});
handle('sync:testCloud', 'settings', (data) => SyncService.testCloudConnection(data));
handle('sync:restoreFromCloud', 'settings', async (_d, staff) => {
  await SyncService.restoreAllFromCloud();
  await audit('database', 'cloud-restore', 'SYNC', staff.id);
  notifyDataChanged();
  return { ok: true };
});
handle('db:clearSyncLogs', 'settings', async () => {
  await SyncService.clearSyncLogs();
  return { ok: true };
});

// --- Settings & backup ---
handle('settings:get', 'auth', () => AppSettingsService.getAppSettings());
handle('settings:save', 'settings', async (data, staff) => {
  const saved = await AppSettingsService.saveAppSettings(data, staff.id);
  await audit('system_settings', 'app', 'UPDATE', staff.id, Object.keys(data || {}));
  const minutes = Number(saved?.sync?.syncInterval);
  SyncService.configure({
    enabled: saved?.sync?.autoSync !== false,
    intervalMinutes: Number.isFinite(minutes) && minutes > 0 ? minutes : undefined,
  });
  return saved;
});
handle('backup:create', 'settings', (_d, staff) => BackupService.backupWithDialog(staff.id));
handle('backup:restore', 'settings', (_d, staff) => BackupService.restoreWithDialog(staff.id));
handle('backup:list', 'settings', () => BackupService.listBackups());

// --- License (available before login) ---
handle('license:status', 'public', () => LicenseService.getLicenseStatus());
handle('license:activate', 'public', (key: string) => LicenseService.activate(key));
// Shop license: the shop's computers (Settings > License & Computers).
handle('license:devices', 'settings', () => LicenseService.listDevices());
handle('license:setDeviceRemoved', 'settings', (data) =>
  LicenseService.setDeviceRemoved(data.id, !!data.removed),
);
// Device ID only (no database access), so the login screen can always show it.
handle('license:machineCode', 'public', () => getMachineCode());

// ---------------------------
// Error handling & Debugging
// ---------------------------
if (process.env.NODE_ENV === 'production') {
  const sourceMapSupport = require('source-map-support');
  sourceMapSupport.install();
}

const isDebug =
  process.env.NODE_ENV === 'development' || process.env.DEBUG_PROD === 'true';

if (isDebug) {
  require('electron-debug').default();
}

const installExtensions = async () => {
  const installer = require('electron-devtools-installer');
  const forceDownload = !!process.env.UPGRADE_EXTENSIONS;
  const extensions = ['REACT_DEVELOPER_TOOLS'];

  return installer
    .default(
      extensions.map((name) => installer[name]),
      forceDownload,
    )
    .catch(console.log);
};

// ---------------------------
// Create Main Window
// ---------------------------
const createWindow = async () => {
  if (isDebug) {
    await installExtensions();
  }

  const RESOURCES_PATH = app.isPackaged
    ? path.join(process.resourcesPath, 'assets')
    : path.join(__dirname, '../../assets');

  const getAssetPath = (...paths: string[]): string => {
    return path.join(RESOURCES_PATH, ...paths);
  };

  mainWindow = new BrowserWindow({
    show: false,
    width: 1024,
    height: 728,
    icon: getAssetPath('icon.png'),
    webPreferences: {
      preload: app.isPackaged
        ? path.join(__dirname, 'preload.cjs')
        : path.join(__dirname, '../../.erb/dll/preload.cjs'),
    },
  });

  mainWindow.loadURL(resolveHtmlPath('index.html'));

  mainWindow.on('ready-to-show', () => {
    if (!mainWindow) {
      throw new Error('"mainWindow" is not defined');
    }
    if (process.env.START_MINIMIZED) {
      mainWindow.minimize();
    } else {
      mainWindow.show();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const menuBuilder = new MenuBuilder(mainWindow);
  menuBuilder.buildMenu();

  // Open external links in user’s default browser
  mainWindow.webContents.setWindowOpenHandler((edata) => {
    shell.openExternal(edata.url);
    return { action: 'deny' };
  });

  // Auto updater
  // eslint-disable-next-line
  new AppUpdater();
};

// ---------------------------
// App lifecycle
// ---------------------------
app.on('before-quit', () => {
  SyncService.close().catch(() => {});
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app
  .whenReady()
  .then(() => {
    createWindow();
    // After each sync, refresh this computer's place in the shop license.
    SyncService.onSynced(() => LicenseService.checkSeat());
    SyncService.onStatusChange((status) => {
      mainWindow?.webContents.send('sync:statusChanged', status);
    });
    AppSettingsService.getGroup('sync', { autoSync: true, syncInterval: 0 } as any)
      .then((sync: any) => {
        const minutes =
          Number(sync.syncInterval) || Number(process.env.SYNC_INTERVAL_MINUTES) || 5;
        SyncService.configure({ enabled: sync.autoSync !== false, intervalMinutes: minutes });
      })
      .catch(() => SyncService.start(Number(process.env.SYNC_INTERVAL_MINUTES) || 5));
    BackupService.start();
    app.on('activate', () => {
      if (mainWindow === null) createWindow();
    });
  })
  .catch(console.log);
