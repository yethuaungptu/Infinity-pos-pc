import React, { useState, useEffect } from 'react';
import {
  CogIcon,
  PrinterIcon,
  CreditCardIcon,
  CloudIcon,
  ShieldCheckIcon,
  BellIcon,
  GlobeAltIcon,
  DevicePhoneMobileIcon,
  CheckIcon,
  CurrencyDollarIcon,
  ComputerDesktopIcon,
  AdjustmentsHorizontalIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline';
import { errorMessage } from '../../utils/errors';
import { tr, trMessage } from '../../i18n';
import DisplayPanel from './DisplayPanel';
import VoucherPanel from './VoucherPanel';

interface StoreSettings {
  name: string;
  address: string;
  phone: string;
  email: string;
  website?: string;
  taxRate: number;
  currency: string;
  timezone: string;
  receiptHeader: string;
  receiptFooter: string;
  // A5 voucher heading (Settings > Voucher)
  ownerNames?: string;
  shopTagline?: string;
  voucherBlessings?: string;
  voucherNote?: string;
  voucherThanks?: string;
}

interface PaymentSettings {
  stripeEnabled: boolean;
  stripePublishableKey: string;
  stripeSecretKey: string;
  squareEnabled: boolean;
  squareApplicationId: string;
  squareAccessToken: string;
  paypalEnabled: boolean;
  paypalClientId: string;
  paypalClientSecret: string;
  cashEnabled: boolean;
}

interface PrinterSettings {
  thermalPrinterEnabled: boolean;
  printerIpAddress: string;
  printerPort: string;
  paperWidth: number;
  printLogo: boolean;
  autoOpenDrawer: boolean;
  printDuplicates: boolean;
  systemPrinterName: string;
  silentPrint: boolean;
  receiptFormat?: '' | 'voucher' | 'thermal';
}

interface SyncSettings {
  autoSync: boolean;
  syncInterval: number; // minutes
  cloudBackup: boolean;
  offlineMode: boolean;
  conflictResolution: 'server_wins' | 'local_wins' | 'manual';
  localAutoBackup: boolean;
  backupRetentionDays: number;
}

interface NotificationSettings {
  lowStockAlerts: boolean;
  lowStockThreshold: number;
  dailyReports: boolean;
  errorNotifications: boolean;
  customerBirthdays: boolean;
  salesTargets: boolean;
}

interface MarketPriceSettings {
  henEggs: {
    small: number;
    medium: number;
    large: number;
    extraLarge: number;
  };
  duckEggs: {
    small: number;
    medium: number;
    large: number;
  };
}

const SettingsManagement: React.FC = () => {
  const [activeTab, setActiveTab] = useState<
    | 'store'
    | 'display'
    | 'voucher'
    | 'payment'
    | 'printer'
    | 'sync'
    | 'computers'
    | 'notifications'
    | 'market'
  >('store');
  const [saveStatus, setSaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [marketStatus, setMarketStatus] = useState<
    'idle' | 'loading' | 'saving' | 'saved' | 'error'
  >('idle');
  const [marketStatusMessage, setMarketStatusMessage] = useState<string | null>(
    null,
  );

  // Store Settings
  const [storeSettings, setStoreSettings] = useState<StoreSettings>({
    name: '',
    address: '',
    phone: '',
    email: '',
    website: '',
    taxRate: 0,
    currency: 'MMK',
    timezone: 'Asia/Yangon',
    receiptHeader: 'Thank you for your purchase!',
    receiptFooter: 'Please come again.',
  });

  // Payment Settings
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>({
    stripeEnabled: false,
    stripePublishableKey: '',
    stripeSecretKey: '',
    squareEnabled: false,
    squareApplicationId: '',
    squareAccessToken: '',
    paypalEnabled: false,
    paypalClientId: '',
    paypalClientSecret: '',
    cashEnabled: true,
  });

  // Printer Settings
  const [printerSettings, setPrinterSettings] = useState<PrinterSettings>({
    thermalPrinterEnabled: false,
    printerIpAddress: '',
    printerPort: '9100',
    paperWidth: 80, // mm
    printLogo: false,
    autoOpenDrawer: false,
    printDuplicates: false,
    systemPrinterName: '',
    silentPrint: true,
  });
  const [printers, setPrinters] = useState<{ name: string; displayName: string }[]>([]);
  const [backups, setBackups] = useState<any[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [cloud, setCloud] = useState<{
    configured: boolean;
    host: string | null;
    dbName: string;
    source: string | null;
  } | null>(null);
  const [cloudUri, setCloudUri] = useState('');
  const [cloudDb, setCloudDb] = useState('infinity_pos');
  const [cloudMsg, setCloudMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [licenseStatus, setLicenseStatus] = useState<any>(null);
  const [devices, setDevices] = useState<{ shop: any; devices: any[] } | null>(null);
  const [devicesError, setDevicesError] = useState('');
  const [devicesBusy, setDevicesBusy] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadComputers = async () => {
    setDevicesError('');
    try {
      const status = await window.api.getLicenseStatus();
      setLicenseStatus(status);
      if (status?.shop) setDevices(await window.api.getShopDevices());
      else setDevices(null);
    } catch (error) {
      setDevicesError(errorMessage(error, tr("Could not load the computers.")));
    }
  };

  const setRemoved = async (device: any, removed: boolean) => {
    if (
      removed &&
      !window.confirm(
        tr("Remove \"{0}\" from the shop license? It will stop working at its next sync and its place becomes free.", { 0: device.name || device.id }),
      )
    )
      return;
    setDevicesBusy(true);
    setDevicesError('');
    try {
      setDevices(await window.api.setShopDeviceRemoved(device.id, removed));
    } catch (error) {
      setDevicesError(errorMessage(error, tr("Could not update the computer.")));
    } finally {
      setDevicesBusy(false);
    }
  };

  const activateNewKey = async () => {
    setKeyMsg(null);
    setDevicesBusy(true);
    try {
      const res = await window.api.activateLicense(newKey.trim());
      setKeyMsg({ ok: res.ok, text: trMessage(res.message) });
      if (res.ok) {
        setNewKey('');
        await loadComputers();
      }
    } catch (error) {
      setKeyMsg({ ok: false, text: errorMessage(error, tr("Activation failed.")) });
    } finally {
      setDevicesBusy(false);
    }
  };

  // Sync Settings
  const [syncSettings, setSyncSettings] = useState<SyncSettings>({
    autoSync: true,
    syncInterval: 5,
    cloudBackup: true,
    offlineMode: false,
    conflictResolution: 'server_wins',
    localAutoBackup: true,
    backupRetentionDays: 14,
  });
  const [syncLogs, setSyncLogs] = useState<any[]>([]);
  const [showSyncLogs, setShowSyncLogs] = useState(false);
  const [syncStatusMessage, setSyncStatusMessage] = useState<string | null>(
    null,
  );
  const [syncStatusType, setSyncStatusType] = useState<
    'idle' | 'success' | 'error'
  >('idle');

  // Notification Settings
  const [notificationSettings, setNotificationSettings] =
    useState<NotificationSettings>({
      lowStockAlerts: true,
      lowStockThreshold: 10,
      dailyReports: true,
      errorNotifications: true,
      customerBirthdays: false,
      salesTargets: false,
    });

  const [marketPrices, setMarketPrices] = useState<MarketPriceSettings>({
    henEggs: {
      small: 2.0,
      medium: 2.25,
      large: 2.5,
      extraLarge: 3.0,
    },
    duckEggs: {
      small: 3.2,
      medium: 4.0,
      large: 4.8,
    },
  });

  const [marketPricesUpdatedAt, setMarketPricesUpdatedAt] =
    useState<Date | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadMarketPrices = async () => {
      setMarketStatus('loading');
      setMarketStatusMessage(null);
      try {
        const prices = await window.api.getMarketPrices();
        if (!isMounted) return;
        setMarketPrices({
          henEggs: prices.henEggs,
          duckEggs: prices.duckEggs,
        });
        setMarketPricesUpdatedAt(new Date(prices.lastUpdated));
        setMarketStatus('idle');
      } catch (error) {
        console.error('Failed to load market prices:', error);
        if (isMounted) {
          setMarketStatus('error');
          setMarketStatusMessage(tr("Failed to load market prices."));
        }
      }
    };

    loadMarketPrices();

    return () => {
      isMounted = false;
    };
  }, []);

  // Load saved settings (each group falls back to the defaults above).
  useEffect(() => {
    window.api
      .getAppSettings()
      .then((saved: any) => {
        if (saved?.store) setStoreSettings((p) => ({ ...p, ...saved.store }));
        if (saved?.payment)
          setPaymentSettings((p) => ({ ...p, ...saved.payment }));
        if (saved?.printer)
          setPrinterSettings((p) => ({ ...p, ...saved.printer }));
        if (saved?.sync) setSyncSettings((p) => ({ ...p, ...saved.sync }));
        if (saved?.notifications)
          setNotificationSettings((p) => ({ ...p, ...saved.notifications }));
      })
      .catch((error: unknown) => console.error('Failed to load settings', error));
    window.api
      .getPrinters()
      .then(setPrinters)
      .catch(() => setPrinters([]));
    window.api
      .listBackups()
      .then(setBackups)
      .catch(() => setBackups([]));
    window.api
      .getCloudSettings()
      .then((c: any) => {
        setCloud(c);
        if (c?.dbName) setCloudDb(c.dbName);
      })
      .catch(() => setCloud(null));
  }, []);

  const testCloud = async () => {
    setCloudBusy(true);
    setCloudMsg(null);
    try {
      const res = await window.api.testCloudConnection({
        uri: cloudUri || undefined,
        dbName: cloudDb || undefined,
      });
      setCloudMsg({ ok: res.ok, text: trMessage(res.message) });
    } catch (error) {
      setCloudMsg({ ok: false, text: errorMessage(error, tr("Connection failed.")) });
    } finally {
      setCloudBusy(false);
    }
  };

  const saveCloud = async () => {
    setCloudBusy(true);
    setCloudMsg(null);
    try {
      const saved = await window.api.saveCloudSettings({
        uri: cloudUri || undefined,
        dbName: cloudDb,
      });
      setCloud(saved);
      setCloudUri('');
      setCloudMsg({ ok: true, text: tr("Cloud connection saved.") });
    } catch (error) {
      setCloudMsg({ ok: false, text: errorMessage(error, tr("Could not save.")) });
    } finally {
      setCloudBusy(false);
    }
  };

  const restoreFromCloud = async () => {
    if (
      !window.confirm(
        tr("Download all data from MongoDB Atlas into this computer? A record already on this computer is only replaced when the cloud copy is newer."),
      )
    )
      return;
    setCloudBusy(true);
    setCloudMsg({ ok: true, text: tr("Downloading from the cloud...") });
    try {
      await window.api.restoreFromCloudSettings();
      setCloudMsg({ ok: true, text: tr("Restore from cloud completed.") });
    } catch (error) {
      setCloudMsg({ ok: false, text: errorMessage(error, tr("Restore failed.")) });
    } finally {
      setCloudBusy(false);
    }
  };

  const createBackup = async () => {
    setBackupBusy(true);
    try {
      const res = await window.api.createBackup();
      if (res?.ok) {
        alert(tr("Backup saved to:\n{0}", { 0: res.path }));
        setBackups(await window.api.listBackups());
      }
    } catch (error) {
      alert(errorMessage(error, tr("Backup failed.")));
    } finally {
      setBackupBusy(false);
    }
  };

  const restoreBackup = async () => {
    setBackupBusy(true);
    try {
      // The main process asks for confirmation and restarts the app.
      await window.api.restoreBackup();
    } catch (error) {
      alert(errorMessage(error, tr("Restore failed.")));
    } finally {
      setBackupBusy(false);
    }
  };

  const saveMarketPrices = async () => {
    setMarketStatus('saving');
    setMarketStatusMessage(null);
    try {
      const updated = await window.api.updateMarketPrices({
        ...marketPrices,
        lastUpdated: new Date(),
      });
      setMarketPricesUpdatedAt(new Date(updated.lastUpdated));
      setMarketStatus('saved');
      setTimeout(() => setMarketStatus('idle'), 2000);
    } catch (error) {
      console.error('Failed to update market prices:', error);
      setMarketStatus('error');
      setMarketStatusMessage(tr("Failed to update market prices."));
      setTimeout(() => setMarketStatus('idle'), 3000);
    }
  };

  const saveSettings = async () => {
    setSaveStatus('saving');

    try {
      // Card-gateway secrets are not used by the app; never store them.
      const {
        stripeSecretKey,
        squareAccessToken,
        paypalClientSecret,
        ...safePayment
      } = paymentSettings;
      await window.api.saveAppSettings({
        store: { ...storeSettings, taxRate: Number(storeSettings.taxRate) || 0 },
        payment: safePayment,
        printer: printerSettings,
        sync: {
          ...syncSettings,
          // Offline mode simply turns automatic sync off.
          autoSync: syncSettings.autoSync && !syncSettings.offlineMode,
        },
        notifications: notificationSettings,
      });

      await window.api.updateMarketPrices({
        ...marketPrices,
        lastUpdated: new Date(),
      });
      setMarketPricesUpdatedAt(new Date());

      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 2000);
    } catch (error) {
      console.error('Error saving settings:', error);
      alert(errorMessage(error, tr("Could not save settings.")));
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 3000);
    }
  };

  // Saves the printer settings first so the test uses what is on screen.
  const testPrinter = async () => {
    try {
      await window.api.saveAppSettings({ printer: printerSettings });
      await window.api.testPrint();
      alert(tr("Test page sent to the printer."));
    } catch (error) {
      console.error('Printer test failed:', error);
      alert(errorMessage(error, tr("Printer test failed. Please check your settings.")));
    }
  };

  const testPayment = async (provider: string) => {
    try {
      alert(
        tr("{0} is not connected to checkout yet. Card payments are not processed by this app.", { 0: provider }),
      );
    } catch (error) {
      console.error(`${provider} test failed:`, error);
      alert(
        tr("{0} connection test failed. Please check your credentials.", { 0: provider }),
      );
    }
  };

  const exportSettings = () => {
    const settings = {
      store: storeSettings,
      payment: {
        ...paymentSettings,
        stripeSecretKey: '[HIDDEN]',
        squareAccessToken: '[HIDDEN]',
        paypalClientSecret: '[HIDDEN]',
      },
      printer: printerSettings,
      sync: syncSettings,
      notifications: notificationSettings,
      marketPrices,
    };

    const blob = new Blob([JSON.stringify(settings, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pos_settings.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const importSettings = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const importedSettings = JSON.parse(e.target?.result as string);

        if (importedSettings.store) setStoreSettings(importedSettings.store);
        if (importedSettings.printer)
          setPrinterSettings(importedSettings.printer);
        if (importedSettings.sync) setSyncSettings(importedSettings.sync);
        if (importedSettings.notifications)
          setNotificationSettings(importedSettings.notifications);
        if (importedSettings.marketPrices)
          setMarketPrices(importedSettings.marketPrices);

        alert(tr("Settings imported successfully!"));
      } catch (error) {
        alert(tr("Failed to import settings. Please check the file format."));
      }
    };
    reader.readAsText(file);
  };

  const tabs = [
    { id: 'store', name: tr("Store Info"), icon: CogIcon },
    { id: 'display', name: tr("Display"), icon: AdjustmentsHorizontalIcon },
    { id: 'voucher', name: tr("Voucher"), icon: DocumentTextIcon },
    { id: 'payment', name: tr("Payments"), icon: CreditCardIcon },
    { id: 'printer', name: tr("Printer"), icon: PrinterIcon },
    { id: 'sync', name: tr("Sync & Backup"), icon: CloudIcon },
    { id: 'computers', name: tr("License & Computers"), icon: ComputerDesktopIcon },
    { id: 'notifications', name: tr("Notifications"), icon: BellIcon },
    { id: 'market', name: tr("Market Prices"), icon: CurrencyDollarIcon },
  ];

  return (
    <div className="p-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">{tr("Settings")}</h1>
            <p className="text-gray-600">
              {tr("Configure your POS system preferences")}
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="file"
              accept=".json"
              onChange={importSettings}
              className="hidden"
              id="import-settings"
            />
            <label
              htmlFor="import-settings"
              className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              {tr("Import Settings")}
            </label>
            <button
              onClick={exportSettings}
              className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
            >
              {tr("Export Settings")}
            </button>
            <button
              onClick={saveSettings}
              disabled={saveStatus === 'saving'}
              className={`px-4 py-2 rounded-lg font-medium flex items-center ${
                saveStatus === 'saved'
                  ? 'bg-green-600 text-white'
                  : 'bg-blue-600 text-white hover:bg-blue-700'
              } disabled:opacity-50`}
            >
              {saveStatus === 'saving' && (
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
              )}
              {saveStatus === 'saved' && <CheckIcon className="w-4 h-4 mr-2" />}
              {saveStatus === 'saving'
                ? tr("Saving...")
                : saveStatus === 'saved'
                  ? tr("Saved!")
                  : tr("Save Settings")}
            </button>
          </div>
        </div>
      </div>

      <div className="flex gap-6">
        {/* Sidebar */}
        <div className="w-64">
          <nav className="bg-white rounded-lg shadow p-4">
            <ul className="space-y-2">
              {tabs.map((tab) => (
                <li key={tab.id}>
                  <button
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`w-full flex items-center px-4 py-2 text-left rounded-lg ${
                      activeTab === tab.id
                        ? 'bg-blue-100 text-blue-700 border-r-2 border-blue-600'
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    <tab.icon className="w-5 h-5 mr-3" />
                    {tab.name}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* Main Content */}
        <div className="flex-1">
          <div className="bg-white rounded-lg shadow p-6">
            {/* Store Settings */}
            {activeTab === 'store' && (
              <div>
                <h2 className="text-xl font-semibold mb-6 flex items-center">
                  <CogIcon className="w-6 h-6 mr-2" />
                  {tr("Store Information")}
                </h2>
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {tr("Store Name *")}
                      </label>
                      <input
                        type="text"
                        value={storeSettings.name}
                        onChange={(e) =>
                          setStoreSettings((prev) => ({
                            ...prev,
                            name: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {tr("Phone")}
                      </label>
                      <input
                        type="tel"
                        value={storeSettings.phone}
                        onChange={(e) =>
                          setStoreSettings((prev) => ({
                            ...prev,
                            phone: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      {tr("Address")}
                    </label>
                    <textarea
                      value={storeSettings.address}
                      onChange={(e) =>
                        setStoreSettings((prev) => ({
                          ...prev,
                          address: e.target.value,
                        }))
                      }
                      rows={3}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {tr("Email")}
                      </label>
                      <input
                        type="email"
                        value={storeSettings.email}
                        onChange={(e) =>
                          setStoreSettings((prev) => ({
                            ...prev,
                            email: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {tr("Website")}
                      </label>
                      <input
                        type="url"
                        value={storeSettings.website}
                        onChange={(e) =>
                          setStoreSettings((prev) => ({
                            ...prev,
                            website: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {tr("Tax Rate (%)")}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={storeSettings.taxRate}
                        onChange={(e) =>
                          setStoreSettings((prev) => ({
                            ...prev,
                            taxRate: parseFloat(e.target.value),
                          }))
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {tr("Currency")}
                      </label>
                      <select
                        value={storeSettings.currency}
                        onChange={(e) =>
                          setStoreSettings((prev) => ({
                            ...prev,
                            currency: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="MMK">{tr("MMK (Kyat)")}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {tr("Timezone")}
                      </label>
                      <select
                        value={storeSettings.timezone}
                        onChange={(e) =>
                          setStoreSettings((prev) => ({
                            ...prev,
                            timezone: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="America/New_York">{tr("Eastern Time")}</option>
                        <option value="America/Chicago">{tr("Central Time")}</option>
                        <option value="America/Denver">{tr("Mountain Time")}</option>
                        <option value="America/Los_Angeles">
                          {tr("Pacific Time")}
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {tr("Receipt Header")}
                      </label>
                      <input
                        type="text"
                        value={storeSettings.receiptHeader}
                        onChange={(e) =>
                          setStoreSettings((prev) => ({
                            ...prev,
                            receiptHeader: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {tr("Receipt Footer")}
                      </label>
                      <input
                        type="text"
                        value={storeSettings.receiptFooter}
                        onChange={(e) =>
                          setStoreSettings((prev) => ({
                            ...prev,
                            receiptFooter: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Payment Settings */}
            {activeTab === 'payment' && (
              <div>
                <h2 className="text-xl font-semibold mb-6 flex items-center">
                  <CreditCardIcon className="w-6 h-6 mr-2" />
                  {tr("Payment Methods")}
                </h2>
                <div className="space-y-8">
                  {/* Cash */}
                  <div className="border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center">
                        <div className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center mr-3">
                          💵
                        </div>
                        <div>
                          <h3 className="font-medium">{tr("Cash Payments")}</h3>
                          <p className="text-sm text-gray-600">
                            {tr("Accept cash payments")}
                          </p>
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={paymentSettings.cashEnabled}
                          onChange={(e) =>
                            setPaymentSettings((prev) => ({
                              ...prev,
                              cashEnabled: e.target.checked,
                            }))
                          }
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                      </label>
                    </div>
                  </div>

                  {/* Stripe */}
                  <div className="border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center">
                        <div className="w-8 h-8 bg-purple-100 rounded-full flex items-center justify-center mr-3">
                          💳
                        </div>
                        <div>
                          <h3 className="font-medium">{tr("Stripe")}</h3>
                          <p className="text-sm text-gray-600">
                            {tr("Accept credit and debit cards")}
                          </p>
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={paymentSettings.stripeEnabled}
                          onChange={(e) =>
                            setPaymentSettings((prev) => ({
                              ...prev,
                              stripeEnabled: e.target.checked,
                            }))
                          }
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                      </label>
                    </div>

                    {paymentSettings.stripeEnabled && (
                      <div className="space-y-4 mt-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            {tr("Publishable Key")}
                          </label>
                          <input
                            type="text"
                            value={paymentSettings.stripePublishableKey}
                            onChange={(e) =>
                              setPaymentSettings((prev) => ({
                                ...prev,
                                stripePublishableKey: e.target.value,
                              }))
                            }
                            placeholder="pk_test_..."
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            {tr("Secret Key")}
                          </label>
                          <input
                            type="password"
                            value={paymentSettings.stripeSecretKey}
                            onChange={(e) =>
                              setPaymentSettings((prev) => ({
                                ...prev,
                                stripeSecretKey: e.target.value,
                              }))
                            }
                            placeholder="sk_test_..."
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <button
                          onClick={() => testPayment('Stripe')}
                          className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700"
                        >
                          {tr("Test Connection")}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Square */}
                  <div className="border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center">
                        <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center mr-3">
                          ⬜
                        </div>
                        <div>
                          <h3 className="font-medium">{tr("Square")}</h3>
                          <p className="text-sm text-gray-600">
                            {tr("Square payment processing")}
                          </p>
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={paymentSettings.squareEnabled}
                          onChange={(e) =>
                            setPaymentSettings((prev) => ({
                              ...prev,
                              squareEnabled: e.target.checked,
                            }))
                          }
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                      </label>
                    </div>

                    {paymentSettings.squareEnabled && (
                      <div className="space-y-4 mt-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            {tr("Application ID")}
                          </label>
                          <input
                            type="text"
                            value={paymentSettings.squareApplicationId}
                            onChange={(e) =>
                              setPaymentSettings((prev) => ({
                                ...prev,
                                squareApplicationId: e.target.value,
                              }))
                            }
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            {tr("Access Token")}
                          </label>
                          <input
                            type="password"
                            value={paymentSettings.squareAccessToken}
                            onChange={(e) =>
                              setPaymentSettings((prev) => ({
                                ...prev,
                                squareAccessToken: e.target.value,
                              }))
                            }
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <button
                          onClick={() => testPayment('Square')}
                          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                        >
                          {tr("Test Connection")}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Printer Settings */}
            {activeTab === 'printer' && (
              <div>
                <h2 className="text-xl font-semibold mb-6 flex items-center">
                  <PrinterIcon className="w-6 h-6 mr-2" />
                  {tr("Printer Configuration")}
                </h2>
                <div className="space-y-6">
                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">{tr("Thermal Printer")}</h3>
                      <p className="text-sm text-gray-600">
                        {tr("Enable thermal receipt printing")}
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={printerSettings.thermalPrinterEnabled}
                        onChange={(e) =>
                          setPrinterSettings((prev) => ({
                            ...prev,
                            thermalPrinterEnabled: e.target.checked,
                          }))
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>

                  {printerSettings.thermalPrinterEnabled && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">
                            {tr("Printer IP Address")}
                          </label>
                          <input
                            type="text"
                            value={printerSettings.printerIpAddress}
                            onChange={(e) =>
                              setPrinterSettings((prev) => ({
                                ...prev,
                                printerIpAddress: e.target.value,
                              }))
                            }
                            placeholder="192.168.1.100"
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-2">
                            {tr("Port")}
                          </label>
                          <input
                            type="text"
                            value={printerSettings.printerPort}
                            onChange={(e) =>
                              setPrinterSettings((prev) => ({
                                ...prev,
                                printerPort: e.target.value,
                              }))
                            }
                            placeholder="9100"
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          {tr("Paper Width (mm)")}
                        </label>
                        <select
                          value={printerSettings.paperWidth}
                          onChange={(e) =>
                            setPrinterSettings((prev) => ({
                              ...prev,
                              paperWidth: parseInt(e.target.value),
                            }))
                          }
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        >
                          <option value={58}>58mm</option>
                          <option value={80}>80mm</option>
                        </select>
                      </div>

                      <div className="space-y-3">
                        <div className="flex items-center">
                          <input
                            type="checkbox"
                            id="printLogo"
                            checked={printerSettings.printLogo}
                            onChange={(e) =>
                              setPrinterSettings((prev) => ({
                                ...prev,
                                printLogo: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                          />
                          <label
                            htmlFor="printLogo"
                            className="ml-2 block text-sm text-gray-900"
                          >
                            {tr("Print store logo on receipts")}
                          </label>
                        </div>

                        <div className="flex items-center">
                          <input
                            type="checkbox"
                            id="autoOpenDrawer"
                            checked={printerSettings.autoOpenDrawer}
                            onChange={(e) =>
                              setPrinterSettings((prev) => ({
                                ...prev,
                                autoOpenDrawer: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                          />
                          <label
                            htmlFor="autoOpenDrawer"
                            className="ml-2 block text-sm text-gray-900"
                          >
                            {tr("Automatically open cash drawer")}
                          </label>
                        </div>

                        <div className="flex items-center">
                          <input
                            type="checkbox"
                            id="printDuplicates"
                            checked={printerSettings.printDuplicates}
                            onChange={(e) =>
                              setPrinterSettings((prev) => ({
                                ...prev,
                                printDuplicates: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                          />
                          <label
                            htmlFor="printDuplicates"
                            className="ml-2 block text-sm text-gray-900"
                          >
                            {tr("Print duplicate receipts (customer + merchant copy)")}
                          </label>
                        </div>
                      </div>

                      <button
                        onClick={testPrinter}
                        className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                      >
                        {tr("Test Printer")}
                      </button>
                    </div>
                  )}

                  {!printerSettings.thermalPrinterEnabled && (
                    <div className="p-4 border border-gray-200 rounded-lg space-y-4">
                      <div>
                        <h3 className="font-medium">{tr("System printer")}</h3>
                        <p className="text-sm text-gray-600">
                          {tr("Used when the network thermal printer is off. Works with USB receipt printers installed in the operating system.")}
                        </p>
                      </div>
                      <select
                        value={printerSettings.systemPrinterName}
                        onChange={(e) =>
                          setPrinterSettings((prev) => ({
                            ...prev,
                            systemPrinterName: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                      >
                        <option value="">{tr("Default printer")}</option>
                        {printers.map((pr) => (
                          <option key={pr.name} value={pr.name}>
                            {pr.displayName || pr.name}
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-4">
                        <label className="text-sm text-gray-700">
                          {tr("Paper width")}
                          <select
                            value={printerSettings.paperWidth}
                            onChange={(e) =>
                              setPrinterSettings((prev) => ({
                                ...prev,
                                paperWidth: Number(e.target.value),
                              }))
                            }
                            className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg"
                          >
                            <option value={58}>58 mm</option>
                            <option value={80}>80 mm</option>
                          </select>
                        </label>
                        <label className="flex items-center text-sm text-gray-700 mt-6">
                          <input
                            type="checkbox"
                            checked={printerSettings.silentPrint}
                            onChange={(e) =>
                              setPrinterSettings((prev) => ({
                                ...prev,
                                silentPrint: e.target.checked,
                              }))
                            }
                            className="h-4 w-4 mr-2"
                          />
                          {tr("Print without dialog")}
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={testPrinter}
                        className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                      >
                        {tr("Test Printer")}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'computers' && (
              <ComputersPanel
                status={licenseStatus}
                data={devices}
                error={devicesError}
                busy={devicesBusy}
                onLoad={loadComputers}
                onSetRemoved={setRemoved}
                newKey={newKey}
                setNewKey={setNewKey}
                keyMsg={keyMsg}
                onActivate={activateNewKey}
              />
            )}

            {/* Sync Settings */}
            {activeTab === 'sync' && (
              <div>
                <h2 className="text-xl font-semibold mb-6 flex items-center">
                  <CloudIcon className="w-6 h-6 mr-2" />
                  {tr("Sync & Backup Settings")}
                </h2>
                <div className="space-y-6">
                  <div className="p-4 border border-gray-200 rounded-lg space-y-3">
                    <div>
                      <h3 className="font-medium">{tr("Cloud database (MongoDB Atlas)")}</h3>
                      <p className="text-sm text-gray-600">
                        {cloud?.configured
                          ? tr("Connected to {0} / {1}{2}", { 0: cloud.host, 1: cloud.dbName, 2: cloud.source === 'env' ? ' (from .env file)' : '' })
                          : tr("Not set up. Sales still work offline; data stays on this computer.")}
                      </p>
                    </div>
                    <label className="block text-sm text-gray-700">
                      {tr("Connection string")}
                      <input
                        type="password"
                        autoComplete="off"
                        value={cloudUri}
                        onChange={(e) => setCloudUri(e.target.value)}
                        placeholder={
                          cloud?.configured
                            ? tr("Saved (enter a new one to replace it)")
                            : 'mongodb+srv://user:password@cluster0.xxxxx.mongodb.net/'
                        }
                        className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg font-mono text-xs"
                      />
                    </label>
                    <label className="block text-sm text-gray-700">
                      {tr("Database name")}
                      <input
                        type="text"
                        value={cloudDb}
                        onChange={(e) => setCloudDb(e.target.value)}
                        className="mt-1 w-64 block px-3 py-2 border border-gray-300 rounded-lg"
                      />
                    </label>
                    <p className="text-xs text-gray-500">
                      {tr("Use a database user with read/write access to this database only. The connection string is stored encrypted on this computer.")}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={testCloud}
                        disabled={cloudBusy}
                        className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
                      >
                        {tr("Test connection")}
                      </button>
                      <button
                        type="button"
                        onClick={saveCloud}
                        disabled={cloudBusy}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
                      >
                        {tr("Save connection")}
                      </button>
                      <button
                        type="button"
                        onClick={restoreFromCloud}
                        disabled={cloudBusy || !cloud?.configured}
                        className="px-4 py-2 border border-orange-300 text-orange-700 rounded-lg hover:bg-orange-50 disabled:opacity-50"
                      >
                        {tr("Restore everything from cloud")}
                      </button>
                    </div>
                    {cloudMsg && (
                      <div
                        className={`text-sm p-2 rounded ${
                          cloudMsg.ok
                            ? 'bg-green-50 text-green-800'
                            : 'bg-red-50 text-red-800'
                        }`}
                      >
                        {cloudMsg.text}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">{tr("Auto Sync")}</h3>
                      <p className="text-sm text-gray-600">
                        {tr("Automatically sync data with cloud")}
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncSettings.autoSync}
                        onChange={(e) =>
                          setSyncSettings((prev) => ({
                            ...prev,
                            autoSync: e.target.checked,
                          }))
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>

                  {syncSettings.autoSync && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {tr("Sync Interval (minutes)")}
                      </label>
                      <select
                        value={syncSettings.syncInterval}
                        onChange={(e) =>
                          setSyncSettings((prev) => ({
                            ...prev,
                            syncInterval: parseInt(e.target.value),
                          }))
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      >
                        <option value={1}>{tr("Every minute")}</option>
                        <option value={5}>{tr("Every 5 minutes")}</option>
                        <option value={15}>{tr("Every 15 minutes")}</option>
                        <option value={30}>{tr("Every 30 minutes")}</option>
                        <option value={60}>{tr("Every hour")}</option>
                      </select>
                    </div>
                  )}

                  <div className="p-4 border border-gray-200 rounded-lg space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-medium">{tr("Local backup")}</h3>
                        <p className="text-sm text-gray-600">
                          {tr("Automatic daily copy of the database on this computer, plus manual backup and restore.")}
                        </p>
                      </div>
                      <label className="flex items-center text-sm">
                        <input
                          type="checkbox"
                          checked={syncSettings.localAutoBackup}
                          onChange={(e) =>
                            setSyncSettings((prev) => ({
                              ...prev,
                              localAutoBackup: e.target.checked,
                            }))
                          }
                          className="h-4 w-4 mr-2"
                        />
                        {tr("Daily auto backup")}
                      </label>
                    </div>
                    <label className="block text-sm text-gray-700">
                      {tr("Keep automatic backups for (days)")}
                      <input
                        type="number"
                        min={1}
                        value={syncSettings.backupRetentionDays}
                        onChange={(e) =>
                          setSyncSettings((prev) => ({
                            ...prev,
                            backupRetentionDays: Number(e.target.value) || 14,
                          }))
                        }
                        className="mt-1 w-32 px-3 py-2 border border-gray-300 rounded-lg block"
                      />
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={createBackup}
                        disabled={backupBusy}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
                      >
                        {tr("Back up now...")}
                      </button>
                      <button
                        type="button"
                        onClick={restoreBackup}
                        disabled={backupBusy}
                        className="px-4 py-2 border border-red-300 text-red-700 rounded-lg hover:bg-red-50 disabled:opacity-50"
                      >
                        {tr("Restore from backup...")}
                      </button>
                    </div>
                    {backups.length > 0 && (
                      <div className="text-xs text-gray-600">
                        {tr("Latest automatic backup:")}{' '}
                        {new Date(backups[0].createdAt).toLocaleString()} (
                        {backups.length} {tr("kept)")}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">{tr("Offline Mode")}</h3>
                      <p className="text-sm text-gray-600">
                        {tr("Work offline only (turns automatic cloud sync off)")}
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncSettings.offlineMode}
                        onChange={(e) =>
                          setSyncSettings((prev) => ({
                            ...prev,
                            offlineMode: e.target.checked,
                          }))
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      {tr("Conflict Resolution")}
                    </label>
                    <p className="text-sm text-gray-600 mb-3">
                      {tr("Sync currently keeps the most recently changed copy of each record (last change wins).")}
                    </p>
                  </div>

                  <div className="border-t border-gray-200 pt-4">
                    <h3 className="font-medium mb-3">{tr("Sync Status")}</h3>
                    <div
                      className={`border rounded-lg p-3 ${
                        syncStatusType === 'error'
                          ? 'bg-red-50 border-red-200'
                          : 'bg-green-50 border-green-200'
                      }`}
                    >
                      <div className="flex items-center">
                        <CheckIcon
                          className={`w-5 h-5 mr-2 ${
                            syncStatusType === 'error'
                              ? 'text-red-600'
                              : 'text-green-600'
                          }`}
                        />
                        <span
                          className={`${
                            syncStatusType === 'error'
                              ? 'text-red-800'
                              : 'text-green-800'
                          }`}
                        >
                          {syncStatusMessage || tr("Sync status ready")}
                        </span>
                      </div>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                        onClick={async () => {
                          try {
                            setSyncStatusMessage(tr("Syncing now..."));
                            setSyncStatusType('idle');
                            await window.api.syncNow();
                            setSyncStatusMessage(
                              tr("Sync completed successfully."),
                            );
                            setSyncStatusType('success');
                          } catch (error) {
                            console.error('Sync now failed:', error);
                            setSyncStatusMessage(tr("Sync failed. Check logs."));
                            setSyncStatusType('error');
                          }
                        }}
                      >
                        {tr("Sync Now")}
                      </button>
                      <button
                        className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700"
                        onClick={async () => {
                          try {
                            const logs = await window.api.getSyncLogs?.(50);
                            setSyncLogs(logs || []);
                            setShowSyncLogs(true);
                          } catch (error) {
                            console.error('Failed to load sync logs:', error);
                            setSyncStatusMessage(tr("Failed to load sync logs."));
                            setSyncStatusType('error');
                          }
                        }}
                      >
                        {tr("View Sync Log")}
                      </button>
                    </div>
                    {showSyncLogs && (
                      <div className="mt-4 border rounded-lg bg-white">
                        <div className="flex items-center justify-between px-4 py-2 border-b">
                          <h4 className="font-medium">{tr("Sync Logs")}</h4>
                          <div className="flex gap-2">
                            <button
                              className="text-sm text-red-500 hover:text-red-700"
                              onClick={async () => {
                                await window.api.clearSyncLogs();
                                setSyncLogs([]);
                              }}
                            >
                              {tr("Clear")}
                            </button>
                            <button
                              className="text-sm text-gray-500 hover:text-gray-700"
                              onClick={() => setShowSyncLogs(false)}
                            >
                              {tr("Close")}
                            </button>
                          </div>
                        </div>
                        <div className="max-h-64 overflow-auto">
                          {syncLogs.length === 0 ? (
                            <div className="px-4 py-3 text-sm text-gray-500">
                              {tr("No sync logs yet.")}
                            </div>
                          ) : (
                            <table className="min-w-full text-sm">
                              <thead className="bg-gray-50">
                                <tr>
                                  <th className="text-left px-4 py-2">
                                    {tr("Time")}
                                  </th>
                                  <th className="text-left px-4 py-2">
                                    {tr("Status")}
                                  </th>
                                  <th className="text-left px-4 py-2">
                                    {tr("Error")}
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {syncLogs.map((log) => (
                                  <tr
                                    key={log.id}
                                    className="border-t border-gray-100"
                                  >
                                    <td className="px-4 py-2">
                                      {log.syncedAt
                                        ? new Date(log.syncedAt).toLocaleString()
                                        : '-'}
                                    </td>
                                    <td className="px-4 py-2">
                                      {log.success ? (
                                        <span className="text-green-600">
                                          {tr("Success")}
                                        </span>
                                      ) : (
                                        <span className="text-red-600">
                                          {tr("Failed")}
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-4 py-2 text-gray-600">
                                      {log.error || '-'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Display: language and text size (this computer only) */}
            {activeTab === 'display' && <DisplayPanel />}

            {/* A5 sale voucher: heading and receipt format */}
            {activeTab === 'voucher' && (
              <VoucherPanel
                store={storeSettings}
                onStoreChange={(patch) => setStoreSettings((prev) => ({ ...prev, ...patch }))}
                receiptFormat={
                  printerSettings.receiptFormat === 'thermal' ||
                  (!printerSettings.receiptFormat &&
                    printerSettings.thermalPrinterEnabled &&
                    printerSettings.printerIpAddress)
                    ? 'thermal'
                    : 'voucher'
                }
                onReceiptFormatChange={(receiptFormat) =>
                  setPrinterSettings((prev) => ({ ...prev, receiptFormat }))
                }
                onSaveFirst={async () => {
                  await window.api.saveAppSettings({
                    store: { ...storeSettings, taxRate: Number(storeSettings.taxRate) || 0 },
                    printer: printerSettings,
                  });
                }}
              />
            )}

            {/* Notifications Settings */}
            {activeTab === 'notifications' && (
              <div>
                <h2 className="text-xl font-semibold mb-6 flex items-center">
                  <BellIcon className="w-6 h-6 mr-2" />
                  {tr("Notification Settings")}
                </h2>
                <div className="space-y-6">
                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">{tr("Low Stock Alerts")}</h3>
                      <p className="text-sm text-gray-600">
                        {tr("Get notified when products are running low")}
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notificationSettings.lowStockAlerts}
                        onChange={(e) =>
                          setNotificationSettings((prev) => ({
                            ...prev,
                            lowStockAlerts: e.target.checked,
                          }))
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>

                  {notificationSettings.lowStockAlerts && (
                    <div className="ml-4">
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {tr("Alert Threshold (units)")}
                      </label>
                      <input
                        type="number"
                        value={notificationSettings.lowStockThreshold}
                        onChange={(e) =>
                          setNotificationSettings((prev) => ({
                            ...prev,
                            lowStockThreshold: parseInt(e.target.value),
                          }))
                        }
                        className="w-32 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                      <p className="text-sm text-gray-500 mt-1">
                        {tr("Alert when stock falls below this number")}
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">{tr("Daily Reports")}</h3>
                      <p className="text-sm text-gray-600">
                        {tr("Receive daily sales and inventory reports")}
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notificationSettings.dailyReports}
                        onChange={(e) =>
                          setNotificationSettings((prev) => ({
                            ...prev,
                            dailyReports: e.target.checked,
                          }))
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">{tr("Error Notifications")}</h3>
                      <p className="text-sm text-gray-600">
                        {tr("Get alerted about system errors and issues")}
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notificationSettings.errorNotifications}
                        onChange={(e) =>
                          setNotificationSettings((prev) => ({
                            ...prev,
                            errorNotifications: e.target.checked,
                          }))
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">{tr("Customer Birthdays")}</h3>
                      <p className="text-sm text-gray-600">
                        {tr("Get reminders about customer birthdays")}
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notificationSettings.customerBirthdays}
                        onChange={(e) =>
                          setNotificationSettings((prev) => ({
                            ...prev,
                            customerBirthdays: e.target.checked,
                          }))
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">{tr("Sales Targets")}</h3>
                      <p className="text-sm text-gray-600">
                        {tr("Track progress towards daily/monthly sales goals")}
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notificationSettings.salesTargets}
                        onChange={(e) =>
                          setNotificationSettings((prev) => ({
                            ...prev,
                            salesTargets: e.target.checked,
                          }))
                        }
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* Market Prices Settings */}
            {activeTab === 'market' && (
              <div>
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-semibold flex items-center">
                    <CurrencyDollarIcon className="w-6 h-6 mr-2" />
                    {tr("Market Prices")}
                  </h2>
                  <button
                    onClick={saveMarketPrices}
                    disabled={marketStatus === 'saving'}
                    className={`px-4 py-2 rounded-lg font-medium flex items-center ${
                      marketStatus === 'saved'
                        ? 'bg-green-600 text-white'
                        : 'bg-blue-600 text-white hover:bg-blue-700'
                    } disabled:opacity-50`}
                  >
                    {marketStatus === 'saving' && (
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    )}
                    {marketStatus === 'saved' && (
                      <CheckIcon className="w-4 h-4 mr-2" />
                    )}
                    {marketStatus === 'saving'
                      ? tr("Saving...")
                      : marketStatus === 'saved'
                        ? tr("Saved!")
                        : tr("Save Market Prices")}
                  </button>
                </div>

                {marketStatusMessage && (
                  <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {marketStatusMessage}
                  </div>
                )}

                {marketStatus === 'loading' && (
                  <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
                    {tr("Loading market prices...")}
                  </div>
                )}

                {marketPricesUpdatedAt && (
                  <div className="mb-4 text-sm text-gray-600">
                    {tr("Last updated:")} {marketPricesUpdatedAt.toLocaleString()}
                  </div>
                )}

                <div className="space-y-6">
                  <div className="border border-gray-200 rounded-lg p-4">
                    <h3 className="font-medium text-gray-900 mb-3">
                      {tr("Hen Eggs (per dozen)")}
                    </h3>
                    <div className="grid grid-cols-4 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          {tr("Small")}
                        </label>
                        <input
                          type="number"
                          step="1"
                          value={marketPrices.henEggs.small}
                          onChange={(e) =>
                            setMarketPrices((prev) => ({
                              ...prev,
                              henEggs: {
                                ...prev.henEggs,
                                small:
                                  Math.round(parseFloat(e.target.value)) || 0,
                              },
                            }))
                          }
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          {tr("Medium")}
                        </label>
                        <input
                          type="number"
                          step="1"
                          value={marketPrices.henEggs.medium}
                          onChange={(e) =>
                            setMarketPrices((prev) => ({
                              ...prev,
                              henEggs: {
                                ...prev.henEggs,
                                medium:
                                  Math.round(parseFloat(e.target.value)) || 0,
                              },
                            }))
                          }
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          {tr("Large")}
                        </label>
                        <input
                          type="number"
                          step="1"
                          value={marketPrices.henEggs.large}
                          onChange={(e) =>
                            setMarketPrices((prev) => ({
                              ...prev,
                              henEggs: {
                                ...prev.henEggs,
                                large:
                                  Math.round(parseFloat(e.target.value)) || 0,
                              },
                            }))
                          }
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          {tr("Extra Large")}
                        </label>
                        <input
                          type="number"
                          step="1"
                          value={marketPrices.henEggs.extraLarge}
                          onChange={(e) =>
                            setMarketPrices((prev) => ({
                              ...prev,
                              henEggs: {
                                ...prev.henEggs,
                                extraLarge:
                                  Math.round(parseFloat(e.target.value)) || 0,
                              },
                            }))
                          }
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="border border-gray-200 rounded-lg p-4">
                    <h3 className="font-medium text-gray-900 mb-3">
                      {tr("Duck Eggs (per dozen)")}
                    </h3>
                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          {tr("Small")}
                        </label>
                        <input
                          type="number"
                          step="1"
                          value={marketPrices.duckEggs.small}
                          onChange={(e) =>
                            setMarketPrices((prev) => ({
                              ...prev,
                              duckEggs: {
                                ...prev.duckEggs,
                                small:
                                  Math.round(parseFloat(e.target.value)) || 0,
                              },
                            }))
                          }
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          {tr("Medium")}
                        </label>
                        <input
                          type="number"
                          step="1"
                          value={marketPrices.duckEggs.medium}
                          onChange={(e) =>
                            setMarketPrices((prev) => ({
                              ...prev,
                              duckEggs: {
                                ...prev.duckEggs,
                                medium:
                                  Math.round(parseFloat(e.target.value)) || 0,
                              },
                            }))
                          }
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          {tr("Large")}
                        </label>
                        <input
                          type="number"
                          step="1"
                          value={marketPrices.duckEggs.large}
                          onChange={(e) =>
                            setMarketPrices((prev) => ({
                              ...prev,
                              duckEggs: {
                                ...prev.duckEggs,
                                large:
                                  Math.round(parseFloat(e.target.value)) || 0,
                              },
                            }))
                          }
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};


const fmtDate = (d: any) => (d ? new Date(d).toLocaleString() : '-');

// Settings > License & Computers: this computer's license and, for a shop
// license, every computer of the shop with a Remove / Add back button.
const ComputersPanel: React.FC<{
  status: any;
  data: { shop: any; devices: any[] } | null;
  error: string;
  busy: boolean;
  onLoad: () => void;
  onSetRemoved: (device: any, removed: boolean) => void;
  newKey: string;
  setNewKey: (v: string) => void;
  keyMsg: { ok: boolean; text: string } | null;
  onActivate: () => void;
}> = ({ status, data, error, busy, onLoad, onSetRemoved, newKey, setNewKey, keyMsg, onActivate }) => {
  useEffect(() => {
    onLoad();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const inUse = data ? data.devices.filter((d) => !d.removed).length : 0;
  let summary = tr("Loading...");
  if (status) {
    const until = status.expiresAt
      ? tr("until {0}", { 0: new Date(status.expiresAt).toLocaleDateString() })
      : tr("no end date");
    if (status.shop) {
      summary = tr("Shop license for {0}: {1} computers, {2}.", {
        0: status.shop.name,
        1: status.shop.seats,
        2: until,
      });
    } else if (status.activated) {
      summary = status.licensedTo
        ? tr("Single-computer license for {0}, {1}.", { 0: status.licensedTo, 1: until })
        : tr("Single-computer license, {0}.", { 0: until });
    } else {
      summary = tr("Trial: {0} days left.", { 0: status.trialDaysRemaining });
    }
  }
  return (
    <div>
      <h2 className="text-xl font-semibold mb-6 flex items-center">
        <ComputerDesktopIcon className="w-6 h-6 mr-2" />
        {tr("License & Computers")}
      </h2>
      <div className="space-y-6">
        <div className="p-4 border border-gray-200 rounded-lg">
          <p className="font-medium">{summary}</p>
          {status?.message && <p className="text-sm text-orange-700 mt-1">{trMessage(status.message)}</p>}
          <p className="text-sm text-gray-600 mt-1">
            {tr("This computer's Device ID:")} <span className="font-mono">{status?.machineCode}</span>
          </p>
        </div>

        {status?.shop && (
          <div className="p-4 border border-gray-200 rounded-lg">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-medium">
                {tr("Computers ({0} of {1} in use)", { 0: inUse, 1: status.shop.seats })}
              </h3>
              <button
                type="button"
                onClick={onLoad}
                disabled={busy}
                className="text-sm text-blue-600 hover:text-blue-800"
              >
                {tr("Refresh")}
              </button>
            </div>
            {error && <div className="mb-3 text-sm text-red-700 bg-red-50 p-2 rounded">{error}</div>}
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-600 border-b">
                  <th className="py-2">{tr("Computer")}</th>
                  <th>{tr("Device ID")}</th>
                  <th>{tr("Last seen")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(data?.devices || []).map((d) => (
                  <tr key={d.id} className={`border-b ${d.removed ? 'text-gray-400' : ''}`}>
                    <td className="py-2">
                      {d.name || '-'}
                      {d.thisComputer && <span className="ml-2 text-xs text-green-700">{tr("(this computer)")}</span>}
                      {d.removed && <span className="ml-2 text-xs">{tr("(removed)")}</span>}
                    </td>
                    <td className="font-mono text-xs">{d.id}</td>
                    <td>{fmtDate(d.lastSeen)}</td>
                    <td className="text-right">
                      {!d.thisComputer && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onSetRemoved(d, !d.removed)}
                          className={`text-sm ${d.removed ? 'text-blue-600' : 'text-red-600'} hover:underline disabled:opacity-50`}
                        >
                          {d.removed ? tr("Add back") : tr("Remove")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-gray-500 mt-3">
              {tr("A removed computer stops working at its next sync, and its place becomes free for another computer.")}
            </p>
          </div>
        )}

        <div className="p-4 border border-gray-200 rounded-lg space-y-3">
          <h3 className="font-medium">{tr("Enter a new license key")}</h3>
          <p className="text-sm text-gray-600">
            {tr("For a renewal or more computers. A shop key entered here reaches the shop's other computers at their next sync.")}
          </p>
          <input
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            placeholder="IPOSS1... or IPOS1..."
            className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono text-xs"
          />
          {keyMsg && (
            <div className={`text-sm p-2 rounded ${keyMsg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>
              {keyMsg.text}
            </div>
          )}
          <button
            type="button"
            onClick={onActivate}
            disabled={busy || !newKey.trim()}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
          >
            {tr("Activate")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SettingsManagement;
