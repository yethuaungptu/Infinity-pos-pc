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
} from '@heroicons/react/24/outline';
import { errorMessage } from '../../utils/errors';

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
    'store' | 'payment' | 'printer' | 'sync' | 'notifications' | 'market'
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
          setMarketStatusMessage('Failed to load market prices.');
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
      setCloudMsg({ ok: res.ok, text: res.message });
    } catch (error) {
      setCloudMsg({ ok: false, text: errorMessage(error, 'Connection failed.') });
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
      setCloudMsg({ ok: true, text: 'Cloud connection saved.' });
    } catch (error) {
      setCloudMsg({ ok: false, text: errorMessage(error, 'Could not save.') });
    } finally {
      setCloudBusy(false);
    }
  };

  const restoreFromCloud = async () => {
    if (
      !window.confirm(
        'Download all data from MongoDB Atlas into this computer? A record already on this computer is only replaced when the cloud copy is newer.',
      )
    )
      return;
    setCloudBusy(true);
    setCloudMsg({ ok: true, text: 'Downloading from the cloud...' });
    try {
      await window.api.restoreFromCloudSettings();
      setCloudMsg({ ok: true, text: 'Restore from cloud completed.' });
    } catch (error) {
      setCloudMsg({ ok: false, text: errorMessage(error, 'Restore failed.') });
    } finally {
      setCloudBusy(false);
    }
  };

  const createBackup = async () => {
    setBackupBusy(true);
    try {
      const res = await window.api.createBackup();
      if (res?.ok) {
        alert(`Backup saved to:\n${res.path}`);
        setBackups(await window.api.listBackups());
      }
    } catch (error) {
      alert(errorMessage(error, 'Backup failed.'));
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
      alert(errorMessage(error, 'Restore failed.'));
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
      setMarketStatusMessage('Failed to update market prices.');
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
      alert(errorMessage(error, 'Could not save settings.'));
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 3000);
    }
  };

  // Saves the printer settings first so the test uses what is on screen.
  const testPrinter = async () => {
    try {
      await window.api.saveAppSettings({ printer: printerSettings });
      await window.api.testPrint();
      alert('Test page sent to the printer.');
    } catch (error) {
      console.error('Printer test failed:', error);
      alert(errorMessage(error, 'Printer test failed. Please check your settings.'));
    }
  };

  const testPayment = async (provider: string) => {
    try {
      alert(
        `${provider} is not connected to checkout yet. Card payments are not processed by this app.`,
      );
    } catch (error) {
      console.error(`${provider} test failed:`, error);
      alert(
        `${provider} connection test failed. Please check your credentials.`,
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

        alert('Settings imported successfully!');
      } catch (error) {
        alert('Failed to import settings. Please check the file format.');
      }
    };
    reader.readAsText(file);
  };

  const tabs = [
    { id: 'store', name: 'Store Info', icon: CogIcon },
    { id: 'payment', name: 'Payments', icon: CreditCardIcon },
    { id: 'printer', name: 'Printer', icon: PrinterIcon },
    { id: 'sync', name: 'Sync & Backup', icon: CloudIcon },
    { id: 'notifications', name: 'Notifications', icon: BellIcon },
    { id: 'market', name: 'Market Prices', icon: CurrencyDollarIcon },
  ];

  return (
    <div className="p-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Settings</h1>
            <p className="text-gray-600">
              Configure your POS system preferences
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
              Import Settings
            </label>
            <button
              onClick={exportSettings}
              className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
            >
              Export Settings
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
                ? 'Saving...'
                : saveStatus === 'saved'
                  ? 'Saved!'
                  : 'Save Settings'}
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
                  Store Information
                </h2>
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Store Name *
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
                        Phone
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
                      Address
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
                        Email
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
                        Website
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
                        Tax Rate (%)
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
                        Currency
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
                        <option value="MMK">MMK (Kyat)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Timezone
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
                        <option value="America/New_York">Eastern Time</option>
                        <option value="America/Chicago">Central Time</option>
                        <option value="America/Denver">Mountain Time</option>
                        <option value="America/Los_Angeles">
                          Pacific Time
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Receipt Header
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
                        Receipt Footer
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
                  Payment Methods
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
                          <h3 className="font-medium">Cash Payments</h3>
                          <p className="text-sm text-gray-600">
                            Accept cash payments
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
                          <h3 className="font-medium">Stripe</h3>
                          <p className="text-sm text-gray-600">
                            Accept credit and debit cards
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
                            Publishable Key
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
                            Secret Key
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
                          Test Connection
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
                          <h3 className="font-medium">Square</h3>
                          <p className="text-sm text-gray-600">
                            Square payment processing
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
                            Application ID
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
                            Access Token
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
                          Test Connection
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
                  Printer Configuration
                </h2>
                <div className="space-y-6">
                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">Thermal Printer</h3>
                      <p className="text-sm text-gray-600">
                        Enable thermal receipt printing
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
                            Printer IP Address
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
                            Port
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
                          Paper Width (mm)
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
                            Print store logo on receipts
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
                            Automatically open cash drawer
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
                            Print duplicate receipts (customer + merchant copy)
                          </label>
                        </div>
                      </div>

                      <button
                        onClick={testPrinter}
                        className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                      >
                        Test Printer
                      </button>
                    </div>
                  )}

                  {!printerSettings.thermalPrinterEnabled && (
                    <div className="p-4 border border-gray-200 rounded-lg space-y-4">
                      <div>
                        <h3 className="font-medium">System printer</h3>
                        <p className="text-sm text-gray-600">
                          Used when the network thermal printer is off. Works
                          with USB receipt printers installed in the
                          operating system.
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
                        <option value="">Default printer</option>
                        {printers.map((pr) => (
                          <option key={pr.name} value={pr.name}>
                            {pr.displayName || pr.name}
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-4">
                        <label className="text-sm text-gray-700">
                          Paper width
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
                          Print without dialog
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={testPrinter}
                        className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                      >
                        Test Printer
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Sync Settings */}
            {activeTab === 'sync' && (
              <div>
                <h2 className="text-xl font-semibold mb-6 flex items-center">
                  <CloudIcon className="w-6 h-6 mr-2" />
                  Sync & Backup Settings
                </h2>
                <div className="space-y-6">
                  <div className="p-4 border border-gray-200 rounded-lg space-y-3">
                    <div>
                      <h3 className="font-medium">Cloud database (MongoDB Atlas)</h3>
                      <p className="text-sm text-gray-600">
                        {cloud?.configured
                          ? `Connected to ${cloud.host} / ${cloud.dbName}${
                              cloud.source === 'env' ? ' (from .env file)' : ''
                            }`
                          : 'Not set up. Sales still work offline; data stays on this computer.'}
                      </p>
                    </div>
                    <label className="block text-sm text-gray-700">
                      Connection string
                      <input
                        type="password"
                        autoComplete="off"
                        value={cloudUri}
                        onChange={(e) => setCloudUri(e.target.value)}
                        placeholder={
                          cloud?.configured
                            ? 'Saved (enter a new one to replace it)'
                            : 'mongodb+srv://user:password@cluster0.xxxxx.mongodb.net/'
                        }
                        className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg font-mono text-xs"
                      />
                    </label>
                    <label className="block text-sm text-gray-700">
                      Database name
                      <input
                        type="text"
                        value={cloudDb}
                        onChange={(e) => setCloudDb(e.target.value)}
                        className="mt-1 w-64 block px-3 py-2 border border-gray-300 rounded-lg"
                      />
                    </label>
                    <p className="text-xs text-gray-500">
                      Use a database user with read/write access to this
                      database only. The connection string is stored
                      encrypted on this computer.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={testCloud}
                        disabled={cloudBusy}
                        className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
                      >
                        Test connection
                      </button>
                      <button
                        type="button"
                        onClick={saveCloud}
                        disabled={cloudBusy}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
                      >
                        Save connection
                      </button>
                      <button
                        type="button"
                        onClick={restoreFromCloud}
                        disabled={cloudBusy || !cloud?.configured}
                        className="px-4 py-2 border border-orange-300 text-orange-700 rounded-lg hover:bg-orange-50 disabled:opacity-50"
                      >
                        Restore everything from cloud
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
                      <h3 className="font-medium">Auto Sync</h3>
                      <p className="text-sm text-gray-600">
                        Automatically sync data with cloud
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
                        Sync Interval (minutes)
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
                        <option value={1}>Every minute</option>
                        <option value={5}>Every 5 minutes</option>
                        <option value={15}>Every 15 minutes</option>
                        <option value={30}>Every 30 minutes</option>
                        <option value={60}>Every hour</option>
                      </select>
                    </div>
                  )}

                  <div className="p-4 border border-gray-200 rounded-lg space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-medium">Local backup</h3>
                        <p className="text-sm text-gray-600">
                          Automatic daily copy of the database on this
                          computer, plus manual backup and restore.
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
                        Daily auto backup
                      </label>
                    </div>
                    <label className="block text-sm text-gray-700">
                      Keep automatic backups for (days)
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
                        Back up now...
                      </button>
                      <button
                        type="button"
                        onClick={restoreBackup}
                        disabled={backupBusy}
                        className="px-4 py-2 border border-red-300 text-red-700 rounded-lg hover:bg-red-50 disabled:opacity-50"
                      >
                        Restore from backup...
                      </button>
                    </div>
                    {backups.length > 0 && (
                      <div className="text-xs text-gray-600">
                        Latest automatic backup:{' '}
                        {new Date(backups[0].createdAt).toLocaleString()} (
                        {backups.length} kept)
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">Offline Mode</h3>
                      <p className="text-sm text-gray-600">
                        Work offline only (turns automatic cloud sync off)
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
                      Conflict Resolution
                    </label>
                    <p className="text-sm text-gray-600 mb-3">
                      Sync currently keeps the most recently changed copy of
                      each record (last change wins).
                    </p>
                  </div>

                  <div className="border-t border-gray-200 pt-4">
                    <h3 className="font-medium mb-3">Sync Status</h3>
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
                          {syncStatusMessage || 'Sync status ready'}
                        </span>
                      </div>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <button
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                        onClick={async () => {
                          try {
                            setSyncStatusMessage('Syncing now...');
                            setSyncStatusType('idle');
                            await window.api.syncNow();
                            setSyncStatusMessage(
                              'Sync completed successfully.',
                            );
                            setSyncStatusType('success');
                          } catch (error) {
                            console.error('Sync now failed:', error);
                            setSyncStatusMessage('Sync failed. Check logs.');
                            setSyncStatusType('error');
                          }
                        }}
                      >
                        Sync Now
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
                            setSyncStatusMessage('Failed to load sync logs.');
                            setSyncStatusType('error');
                          }
                        }}
                      >
                        View Sync Log
                      </button>
                    </div>
                    {showSyncLogs && (
                      <div className="mt-4 border rounded-lg bg-white">
                        <div className="flex items-center justify-between px-4 py-2 border-b">
                          <h4 className="font-medium">Sync Logs</h4>
                          <div className="flex gap-2">
                            <button
                              className="text-sm text-red-500 hover:text-red-700"
                              onClick={async () => {
                                await window.api.clearSyncLogs();
                                setSyncLogs([]);
                              }}
                            >
                              Clear
                            </button>
                            <button
                              className="text-sm text-gray-500 hover:text-gray-700"
                              onClick={() => setShowSyncLogs(false)}
                            >
                              Close
                            </button>
                          </div>
                        </div>
                        <div className="max-h-64 overflow-auto">
                          {syncLogs.length === 0 ? (
                            <div className="px-4 py-3 text-sm text-gray-500">
                              No sync logs yet.
                            </div>
                          ) : (
                            <table className="min-w-full text-sm">
                              <thead className="bg-gray-50">
                                <tr>
                                  <th className="text-left px-4 py-2">
                                    Time
                                  </th>
                                  <th className="text-left px-4 py-2">
                                    Status
                                  </th>
                                  <th className="text-left px-4 py-2">
                                    Error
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
                                          Success
                                        </span>
                                      ) : (
                                        <span className="text-red-600">
                                          Failed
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

            {/* Notifications Settings */}
            {activeTab === 'notifications' && (
              <div>
                <h2 className="text-xl font-semibold mb-6 flex items-center">
                  <BellIcon className="w-6 h-6 mr-2" />
                  Notification Settings
                </h2>
                <div className="space-y-6">
                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">Low Stock Alerts</h3>
                      <p className="text-sm text-gray-600">
                        Get notified when products are running low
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
                        Alert Threshold (units)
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
                        Alert when stock falls below this number
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-between p-4 border border-gray-200 rounded-lg">
                    <div>
                      <h3 className="font-medium">Daily Reports</h3>
                      <p className="text-sm text-gray-600">
                        Receive daily sales and inventory reports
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
                      <h3 className="font-medium">Error Notifications</h3>
                      <p className="text-sm text-gray-600">
                        Get alerted about system errors and issues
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
                      <h3 className="font-medium">Customer Birthdays</h3>
                      <p className="text-sm text-gray-600">
                        Get reminders about customer birthdays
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
                      <h3 className="font-medium">Sales Targets</h3>
                      <p className="text-sm text-gray-600">
                        Track progress towards daily/monthly sales goals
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
                    Market Prices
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
                      ? 'Saving...'
                      : marketStatus === 'saved'
                        ? 'Saved!'
                        : 'Save Market Prices'}
                  </button>
                </div>

                {marketStatusMessage && (
                  <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {marketStatusMessage}
                  </div>
                )}

                {marketStatus === 'loading' && (
                  <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
                    Loading market prices...
                  </div>
                )}

                {marketPricesUpdatedAt && (
                  <div className="mb-4 text-sm text-gray-600">
                    Last updated: {marketPricesUpdatedAt.toLocaleString()}
                  </div>
                )}

                <div className="space-y-6">
                  <div className="border border-gray-200 rounded-lg p-4">
                    <h3 className="font-medium text-gray-900 mb-3">
                      Hen Eggs (per dozen)
                    </h3>
                    <div className="grid grid-cols-4 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Small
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
                          Medium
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
                          Large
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
                          Extra Large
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
                      Duck Eggs (per dozen)
                    </h3>
                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Small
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
                          Medium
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
                          Large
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

export default SettingsManagement;
