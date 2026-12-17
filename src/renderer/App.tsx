import React, { useState, useEffect } from 'react';
import {
  HomeIcon,
  ShoppingCartIcon,
  CubeIcon,
  DocumentTextIcon,
  UserGroupIcon,
  CogIcon,
  BarsArrowUpIcon,
  WifiIcon,
  XMarkIcon,
  BuildingOfficeIcon,
  UsersIcon,
  TruckIcon,
  ChartBarIcon,
  CurrencyDollarIcon,
  BanknotesIcon,
} from '@heroicons/react/24/outline';
import './App.css';
import { TAB_PERMISSIONS } from '../shared/permissions';

// Import components
import EnhancedPOSInterface from './components/POS/EnhancedPOSInterface';
import ProductManagement from './components/Inventory/ProductManagement';
import TransactionHistory from './components/Reports/TransactionHistory';
import CustomerManagement from './components/Customers/CustomerManagement';
import SettingsManagement from './components/Settings/SettingsManagement';
import StaffManagement from './components/Staff/StaffManagement';
import VendorManagement from './components/Vendors/VendorManagement';
import EggCollectionComponent from './components/EggCollection/EggCollection';
import FinancialDashboard from './components/Financial/FinancialDashboard';
import ExpenseManagement from './components/Expenses/ExpenseManagement';
import LoginPage from './components/Login/LoginPage';
import CustomerDetail from './components/Customers/CustomerDetail';
import PurchaseOrderList from './components/Inventory/PurchaseOrderList';
import ReceiveShipment from './components/Inventory/ReceiveShipment';
import VendorDetail from './components/Vendors/VendorDetail';
import { tr, trMessage, dateLocale } from './i18n';
import LanguageSwitch from './i18n/LanguageSwitch';

type TabType =
  | 'pos'
  | 'inventory'
  | 'purchaseOrders' // Add this
  | 'receiveShipment' // Add this
  | 'reports'
  | 'customers'
  | 'customerDetail'
  | 'vendors'
  | 'vendorDetail'
  | 'staff'
  | 'eggs'
  | 'financial'
  | 'expenses'
  | 'settings';

interface AppState {
  activeTab: TabType;
  isOnline: boolean;
  isSyncing: boolean;
  notifications: Array<{
    id: string;
    type: 'success' | 'warning' | 'error' | 'info';
    message: string;
    timestamp: Date;
  }>;
  currentUser: {
    id: string;
    name: string;
    role: string;
    permissions: string[];
  };
  selectedCustomerId?: string; // 👈 add this
  selectedPurchaseOrderId?: string;
  selectedVendorId?: string; // 👈 add this
}

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>({
    activeTab: 'pos',
    isOnline: navigator.onLine,
    isSyncing: false,
    notifications: [],
    currentUser: {
      id: '',
      name: '',
      role: '',
      permissions: [],
    },
  });
  const [user, setUser] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [salesSummary, setSalesSummary] = useState<any>(null);
  const [syncStatus, setSyncStatus] = useState<any>(null);

  const canOpen = (tabId: string, perms = appState.currentUser.permissions) =>
    perms.includes(TAB_PERMISSIONS[tabId]);

  const applyUser = (u: any) => {
    setUser(u);
    if (!u) return;
    const permissions: string[] = u.permissions || [];
    const order: TabType[] = ['pos', 'eggs', 'customers', 'inventory', 'reports'];
    const firstTab =
      order.find((t) => permissions.includes(TAB_PERMISSIONS[t])) || 'pos';
    setAppState((prev) => ({
      ...prev,
      activeTab: permissions.includes(TAB_PERMISSIONS[prev.activeTab])
        ? prev.activeTab
        : firstTab,
      currentUser: {
        id: u.id,
        name:
          `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.username,
        role: u.position,
        permissions,
      },
    }));
  };

  useEffect(() => {
    const checkSession = async () => {
      try {
        applyUser(await window.api.check());
      } finally {
        setLoading(false);
      }
    };
    checkSession();
  }, []);

  const fetchSalesSummary = async () => {
    try {
      const summary = await window.api.getTodaySalesSummary();
      setSalesSummary(summary);
    } catch (error) {
      console.error('Failed to fetch sales summary', error);
      // Don't leave the app stuck on "Loading dashboard..."
      setSalesSummary((prev: any) => prev || {});
    }
  };

  // Sidebar numbers: load after login, refresh on changes and every minute.
  useEffect(() => {
    if (!user) return undefined;
    fetchSalesSummary();
    const interval = setInterval(fetchSalesSummary, 60 * 1000);
    const offData = window.api.onDataChanged?.(fetchSalesSummary);
    return () => {
      clearInterval(interval);
      offData?.();
    };
  }, [user]);

  // Real sync status from the main process.
  useEffect(() => {
    if (!user) return undefined;
    window.api
      .getSyncStatus?.()
      .then(setSyncStatus)
      .catch(() => {});
    const off = window.api.onSyncStatus?.((status: any) => {
      setSyncStatus(status);
      if (status.state === 'idle' && status.lastSuccessAt) fetchSalesSummary();
    });
    return () => off?.();
  }, [user]);

  // Add notification helper
  const removeNotification = (id: string) => {
    setAppState((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== id),
    }));
  };

  const addNotification = (
    type: 'success' | 'warning' | 'error' | 'info',
    message: string,
  ) => {
    const notification = {
      id: `${Date.now()}-${Math.random()}`,
      type,
      message,
      timestamp: new Date(),
    };
    setAppState((prev) => ({
      ...prev,
      notifications: [...prev.notifications, notification],
    }));
    setTimeout(() => removeNotification(notification.id), 5000);
  };

  const syncNow = async () => {
    try {
      const status = await window.api.syncNow();
      if (status?.state === 'idle') {
        addNotification('success', tr("Data synchronized successfully"));
      } else if (status?.state === 'offline') {
        addNotification('warning', tr("Cloud not reachable - will retry later"));
      } else if (status?.state === 'error') {
        addNotification('error', tr("Sync failed: {0}", { 0: trMessage(status.lastError) }));
      }
    } catch (error) {
      console.error('Sync failed', error);
    }
  };

  // Monitor network status
  useEffect(() => {
    const handleOnline = () => {
      setAppState((prev) => ({ ...prev, isOnline: true }));
      addNotification('success', tr("Connection restored - syncing data..."));
      if (user) syncNow();
    };

    const handleOffline = () => {
      setAppState((prev) => ({ ...prev, isOnline: false }));
      addNotification(
        'warning',
        tr("Working offline - changes will sync when connection is restored"),
      );
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [user]);

  const tabs = [
    {
      id: 'pos',
      name: 'POS',
      icon: ShoppingCartIcon,
      shortcut: 'F1',
      color: 'text-blue-600',
    },
    {
      id: 'inventory',
      name: tr("Inventory"),
      icon: CubeIcon,
      shortcut: 'F2',
      color: 'text-green-600',
    },
    {
      id: 'customers',
      name: tr("Customers"),
      icon: UserGroupIcon,
      shortcut: 'F3',
      color: 'text-purple-600',
    },
    {
      id: 'vendors',
      name: tr("Vendors"),
      icon: BuildingOfficeIcon,
      shortcut: 'F4',
      color: 'text-orange-600',
    },
    {
      id: 'eggs',
      name: tr("Egg Collection"),
      icon: TruckIcon,
      shortcut: 'F5',
      color: 'text-yellow-600',
    },
    {
      id: 'financial',
      name: tr("Financial"),
      icon: ChartBarIcon,
      shortcut: 'F6',
      color: 'text-indigo-600',
    },
    {
      id: 'expenses',
      name: tr("Expenses"),
      icon: BanknotesIcon,
      shortcut: '',
      color: 'text-red-600',
    },
    {
      id: 'reports',
      name: tr("Reports"),
      icon: DocumentTextIcon,
      shortcut: 'F7',
      color: 'text-gray-600',
    },
    {
      id: 'staff',
      name: tr("Staff"),
      icon: UsersIcon,
      shortcut: 'F8',
      color: 'text-pink-600',
    },
    {
      id: 'settings',
      name: tr("Settings"),
      icon: CogIcon,
      shortcut: 'F9',
      color: 'text-gray-600',
    },
  ];

  const visibleTabs = tabs.filter((tab) => canOpen(tab.id));

  const renderActiveComponent = () => {
    if (!canOpen(appState.activeTab)) {
      return (
        <div className="p-10 text-center text-gray-600">
          {tr("You do not have access to this screen.")}
        </div>
      );
    }
    switch (appState.activeTab) {
      case 'pos':
        return <EnhancedPOSInterface onDataChanged={fetchSalesSummary} />;
      case 'inventory':
        return (
          <ProductManagement
            onNavigateToPurchaseOrders={() =>
              setAppState((prev) => ({ ...prev, activeTab: 'purchaseOrders' }))
            }
          />
        );
      case 'purchaseOrders':
        return (
          <PurchaseOrderList
            onNavigateToReceiveShipment={(orderId) =>
              setAppState((prev) => ({
                ...prev,
                activeTab: 'receiveShipment',
                selectedPurchaseOrderId: orderId,
              }))
            }
          />
        );
      case 'receiveShipment':
        return (
          <ReceiveShipment
            onBack={() =>
              setAppState((prev) => ({ ...prev, activeTab: 'purchaseOrders' }))
            }
            orderId={appState.selectedPurchaseOrderId!}
            onDataChanged={fetchSalesSummary}
          />
        );
      case 'customers':
        return (
          <CustomerManagement
            onViewCustomer={(id) =>
              setAppState((prev) => ({
                ...prev,
                activeTab: 'customerDetail',
                selectedCustomerId: id,
              }))
            }
          />
        );
      case 'customerDetail':
        return (
          <CustomerDetail
            customerId={appState.selectedCustomerId!}
            onBack={() =>
              setAppState((prev) => ({ ...prev, activeTab: 'customers' }))
            }
          />
        );
      case 'vendors':
        return (
          <VendorManagement
            onViewVendor={(id) =>
              setAppState((prev: any) => ({
                ...prev,
                activeTab: 'vendorDetail',
                selectedVendorId: id,
              }))
            }
          />
        );
      case 'vendorDetail':
        return (
          <VendorDetail
            vendorId={appState.selectedVendorId!}
            onBack={() =>
              setAppState((prev) => ({ ...prev, activeTab: 'vendors' }))
            }
          />
        );
      case 'eggs':
        return <EggCollectionComponent />;
      case 'financial':
        return <FinancialDashboard />;
      case 'expenses':
        return <ExpenseManagement currentUser={appState.currentUser} />;
      case 'reports':
        return <TransactionHistory />;
      case 'staff':
        return <StaffManagement />;
      case 'settings':
        return <SettingsManagement />;
      default:
        return <EnhancedPOSInterface onDataChanged={fetchSalesSummary} />;
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey) return; // Ignore Alt/Ctrl combinations

      const tabMap: Record<string, TabType> = {
        F1: 'pos',
        F2: 'inventory',
        F3: 'customers',
        F4: 'vendors',
        F5: 'eggs',
        F6: 'financial',
        F7: 'reports',
        F8: 'staff',
        F9: 'settings',
      };

      if (tabMap[event.key]) {
        event.preventDefault();
        setAppState((prev) =>
          prev.currentUser.permissions.includes(
            TAB_PERMISSIONS[tabMap[event.key]],
          )
            ? { ...prev, activeTab: tabMap[event.key] }
            : prev,
        );
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, []);

  const getTabDisplayName = (tabId: string): string => {
    const tabNames: Record<string, string> = {
      pos: tr("Point of Sale"),
      inventory: tr("Inventory Management"),
      purchaseOrders: tr("Purchase Orders"),
      receiveShipment: tr("Receive Shipment"),
      customers: tr("Customer Management"),
      customerDetail: tr("Customer Detail"),
      vendors: tr("Vendor Management"),
      vendorDetail: tr("Vendor Detail"),
      eggs: tr("Egg Collection"),
      financial: tr("Financial Dashboard"),
      expenses: tr("Expenses"),
      reports: tr("Transaction Reports"),
      staff: tr("Staff Management"),
      settings: tr("System Settings"),
    };
    return tabNames[tabId] || tabId;
  };

  const stat = (key: string) => Number(salesSummary?.[key]) || 0;
  const isSyncing = syncStatus?.state === 'syncing';
  let syncLabel = tr("Not synced yet");
  if (syncStatus?.state === 'disabled') syncLabel = tr("Auto-sync off");
  else if (syncStatus?.state === 'error') syncLabel = tr("Sync failed");
  else if (syncStatus?.lastSuccessAt)
    syncLabel = tr("Synced {0}", {
      0: new Date(syncStatus.lastSuccessAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-100">
        <div className="text-gray-600 animate-pulse">{tr("Checking session...")}</div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <div className="fixed top-3 right-3 z-50">
          <LanguageSwitch />
        </div>
        <LoginPage onLogin={applyUser} />
      </>
    );
  }

  if (!salesSummary) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-100">
        <div className="text-gray-600 animate-pulse">{tr("Loading dashboard...")}</div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-gray-100">
      {/* Sidebar */}
      <div className="w-64 bg-white shadow-lg flex flex-col">
        {/* Logo/Header */}
        <div className="p-6 border-b border-gray-200">
          <div className="flex items-center">
            <div className="w-10 h-10 bg-green-600 rounded-lg flex items-center justify-center">
              🚜
            </div>
            <div className="ml-3">
              <h1 className="text-xl font-bold text-gray-900">{tr("Infinity POS")}</h1>
              <p className="text-sm text-gray-600">{tr("Livestock Farm & Supply")}</p>
            </div>
          </div>
        </div>

        {/* Connection Status */}
        <div className="px-6 py-3 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <WifiIcon
                className={`w-5 h-5 mr-2 ${appState.isOnline ? 'text-green-600' : 'text-red-600'}`}
              />
              <span
                className={`text-sm font-medium ${appState.isOnline ? 'text-green-600' : 'text-red-600'}`}
              >
                {appState.isOnline ? tr("Online") : tr("Offline")}
              </span>
            </div>
            {isSyncing ? (
              <div className="flex items-center">
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600" />
                <span className="ml-2 text-xs text-gray-600">{tr("Syncing...")}</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={syncNow}
                title={trMessage(syncStatus?.lastError) || tr("Sync now")}
                className={`text-xs hover:underline ${
                  syncStatus?.state === 'error' ? 'text-red-600' : 'text-gray-500'
                }`}
              >
                {syncLabel}
              </button>
            )}
          </div>
        </div>

        {/* User Info */}
        <div className="px-6 py-3 border-b border-gray-200">
          <div className="flex items-center">
            <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
              <span className="text-sm font-medium text-blue-600">
                {appState.currentUser.name
                  .split(' ')
                  .map((n) => n[0])
                  .join('')}
              </span>
            </div>
            <div className="ml-3">
              <div className="text-sm font-medium text-gray-900">
                {appState.currentUser.name}
              </div>
              <div className="text-xs text-gray-600">
                {appState.currentUser.role}
              </div>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 mt-6 px-3">
          <div className="space-y-1">
            {visibleTabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() =>
                  setAppState((prev) => ({
                    ...prev,
                    activeTab: tab.id as TabType,
                  }))
                }
                className={`w-full flex items-center px-3 py-3 text-left rounded-lg mb-1 transition-colors ${
                  appState.activeTab === tab.id
                    ? 'bg-blue-100 text-blue-700 border-r-4 border-blue-600'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <tab.icon
                  className={`w-5 h-5 mr-3 ${appState.activeTab === tab.id ? 'text-blue-700' : tab.color}`}
                />
                <span className="font-medium flex-1">{tab.name}</span>
                <span className="text-xs text-gray-400">{tab.shortcut}</span>
              </button>
            ))}
          </div>
        </nav>

        {/* Quick Stats */}
        <div className="p-6 border-t border-gray-200 bg-gray-50">
          <div className="text-center mb-4">
            <div className="text-2xl font-bold text-gray-900">
              {Math.round(stat('totalSales')).toLocaleString()} MMK
            </div>
            <div className="text-sm text-gray-600">{tr("Today's Sales")}</div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="text-center">
              <div className="font-semibold text-gray-900">
                {stat('totalTransactions')}
              </div>
              <div className="text-gray-600">{tr("Transactions")}</div>
            </div>
            <div className="text-center">
              <div className="font-semibold text-gray-900">
                {stat('totalItemsSold')}
              </div>
              <div className="text-gray-600">{tr("Items Sold")}</div>
            </div>
            <div className="text-center">
              <div className="font-semibold text-yellow-600">
                {stat('eggsCollected').toLocaleString()}
              </div>
              <div className="text-gray-600">{tr("Eggs Today")}</div>
            </div>
            <div className="text-center">
              <div className="font-semibold text-red-600">
                {Math.round(stat('creditOutToday')).toLocaleString()} MMK
              </div>
              <div className="text-gray-600">{tr("Credit Given Today")}</div>
            </div>
          </div>

          {/* Quick Action Alerts */}
          {stat('creditOutstanding') > 0 && (
            <div className="mt-3 p-2 bg-red-50 border border-red-200 rounded-lg text-xs">
              <div className="font-medium text-red-800">
                {tr("Customers owe")}
              </div>
              <div className="text-red-700">
                {Math.round(stat('creditOutstanding')).toLocaleString()} MMK
              </div>
            </div>
          )}
          {stat('vendorPaymentsDue') > 0 && (
            <div className="mt-3 p-2 bg-yellow-100 border border-yellow-300 rounded-lg">
              <div className="flex items-center">
                <CurrencyDollarIcon className="w-4 h-4 text-yellow-600 mr-2" />
                <div className="text-xs">
                  <div className="font-medium text-yellow-800">
                    {tr("We owe vendors")}
                  </div>
                  <div className="text-yellow-700">
                    {Math.round(stat('vendorPaymentsDue')).toLocaleString()} MMK
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="bg-white shadow-sm border-b border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <h2 className="text-2xl font-semibold text-gray-900">
                {getTabDisplayName(appState.activeTab)}
              </h2>
              {appState.activeTab === 'pos' && (
                <div className="ml-4 flex items-center text-sm text-gray-600">
                  <div className="w-2 h-2 bg-green-500 rounded-full mr-2"></div>
                  {tr("System Ready")}
                </div>
              )}
              {appState.activeTab === 'eggs' && (
                <div className="ml-4 flex items-center text-sm text-gray-600">
                  <div className="w-2 h-2 bg-yellow-500 rounded-full mr-2"></div>
                  {tr("Collection Mode")}
                </div>
              )}
              {appState.activeTab === 'financial' && (
                <div className="ml-4 flex items-center text-sm text-gray-600">
                  <div className="w-2 h-2 bg-blue-500 rounded-full mr-2"></div>
                  {tr("Live Analytics")}
                </div>
              )}
            </div>

            <div className="flex items-center space-x-4">
              {/* Notifications Badge */}
              {appState.notifications.length > 0 && (
                <div className="relative">
                  <button className="p-2 text-gray-400 hover:text-gray-600">
                    <BarsArrowUpIcon className="w-5 h-5" />
                    <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center">
                      {appState.notifications.length}
                    </span>
                  </button>
                </div>
              )}

              {/* Current Date & Time */}
              <div className="text-sm text-gray-600">
                {new Date().toLocaleDateString(dateLocale(), {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </div>

              {/* Current Time */}
              <div className="text-sm font-mono text-gray-600">
                {new Date().toLocaleTimeString(dateLocale(), {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>

              <LanguageSwitch />

              {/* Logout */}
              <button
                onClick={async () => {
                  await window.api.logout();
                  window.location.reload();
                }}
                className="text-sm text-gray-500 hover:text-red-600"
              >
                {tr("Logout")}
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 overflow-auto">{renderActiveComponent()}</main>
      </div>

      {/* Notifications */}
      <div className="fixed top-4 right-4 z-50 space-y-2">
        {appState.notifications.map((notification) => (
          <div
            key={notification.id}
            className={`max-w-md p-4 rounded-lg shadow-lg transition-all transform ${
              notification.type === 'success'
                ? 'bg-green-100 border border-green-200'
                : notification.type === 'warning'
                  ? 'bg-yellow-100 border border-yellow-200'
                  : notification.type === 'error'
                    ? 'bg-red-100 border border-red-200'
                    : 'bg-blue-100 border border-blue-200'
            }`}
          >
            <div className="flex items-start">
              <div className="flex-shrink-0">
                {notification.type === 'success' && (
                  <div className="w-5 h-5 text-green-600">✓</div>
                )}
                {notification.type === 'warning' && (
                  <div className="w-5 h-5 text-yellow-600">⚠</div>
                )}
                {notification.type === 'error' && (
                  <div className="w-5 h-5 text-red-600">✕</div>
                )}
                {notification.type === 'info' && (
                  <div className="w-5 h-5 text-blue-600">ⓘ</div>
                )}
              </div>
              <div className="ml-3 flex-1">
                <p
                  className={`text-sm font-medium ${
                    notification.type === 'success'
                      ? 'text-green-800'
                      : notification.type === 'warning'
                        ? 'text-yellow-800'
                        : notification.type === 'error'
                          ? 'text-red-800'
                          : 'text-blue-800'
                  }`}
                >
                  {notification.message}
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  {notification.timestamp.toLocaleTimeString()}
                </p>
              </div>
              <button
                onClick={() => removeNotification(notification.id)}
                className="ml-3 flex-shrink-0"
              >
                <XMarkIcon className="w-4 h-4 text-gray-400 hover:text-gray-600" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Keyboard Shortcuts Help (can be toggled) */}
      <div className="hidden fixed bottom-4 right-4 bg-gray-800 text-white p-4 rounded-lg shadow-lg">
        <div className="text-sm">
          <div className="font-medium mb-2">{tr("Keyboard Shortcuts")}</div>
          <div className="space-y-1">
            {visibleTabs.filter((tab) => tab.shortcut).slice(0, 6).map((tab) => (
              <div key={tab.id} className="flex justify-between">
                <span>{tab.name}</span>
                <span className="text-gray-400">{tab.shortcut}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default App;
