import React, { useState, useEffect } from 'react';
import {
  MagnifyingGlassIcon,
  PrinterIcon,
  EyeIcon,
  ArrowDownTrayIcon,
  DocumentChartBarIcon,
  DocumentArrowDownIcon,
} from '@heroicons/react/24/outline';
import { errorMessage } from '../../utils/errors';
import { tr } from '../../i18n';
import PdfExportButton from '../PdfExportButton';
import { PdfReport, money, minus, dateText } from '../../utils/pdf';

const REFUND_PREFIX = 'REFUND_OF:';
const fmt = (n: number) => Math.round(n || 0).toLocaleString();
const csvCell = (v: any) => {
  const text = String(v ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

interface TransactionItem {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

interface Transaction {
  id: string;
  receiptNumber: string;
  type: string;
  items: TransactionItem[];
  subtotal: number;
  tax: number;
  total: number;
  discount?: number;
  paidAmount?: number;
  balanceAmount?: number;
  paymentMethod: string;
  customer?: any;
  vendor?: any;
  staff?: any;
  userId: string;
  userEmail: string;
  timestamp: Date;
  status: 'COMPLETED' | 'REFUNDED' | 'PARTIAL_REFUND' | 'PENDING' | 'CANCELLED';
  notes?: string;
  synced: boolean;
}

const TransactionHistory: React.FC = () => {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState({
    start: new Date(new Date().setDate(new Date().getDate() - 30))
      .toISOString()
      .split('T')[0],
    end: new Date().toISOString().split('T')[0],
  });
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [showDetails, setShowDetails] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(20);

  const [canRefund, setCanRefund] = useState(false);
  const [refundTarget, setRefundTarget] = useState<Transaction | null>(null);
  const [refundQty, setRefundQty] = useState<Record<string, number>>({});
  const [refundReason, setRefundReason] = useState('');
  const [refunding, setRefunding] = useState(false);
  const [report, setReport] = useState<any | null>(null);
  const [reportDate, setReportDate] = useState(
    new Date().toISOString().split('T')[0],
  );
  const [busyMessage, setBusyMessage] = useState<string | null>(null);

  const fetchTransactions = async () => {
    try {
      const data = await window.api.getTransactions();
      if (data && Array.isArray(data)) {
        setTransactions(
          data
            .map((t: any) => ({
              ...t,
              timestamp: new Date(t.timestamp),
            }))
            .sort(
              (a: any, b: any) => b.timestamp.getTime() - a.timestamp.getTime(),
            ),
        );
      } else {
        setTransactions([]);
      }
    } catch (error) {
      console.error('Failed to fetch transactions:', error);
      setTransactions([]);
    }
  };

  useEffect(() => {
    fetchTransactions();
    window.api
      .check()
      .then((u: any) => setCanRefund(!!u?.permissions?.includes('refund')))
      .catch(() => setCanRefund(false));
  }, []);

  // Quantity of each product already refunded for a sale.
  const refundedQty = (saleId: string) => {
    const map: Record<string, number> = {};
    transactions
      .filter(
        (t) => t.type === 'REFUND' && t.notes?.startsWith(`${REFUND_PREFIX}${saleId}`),
      )
      .forEach((r) =>
        r.items.forEach((i) => {
          map[i.productId] = (map[i.productId] || 0) + i.quantity;
        }),
      );
    return map;
  };

  const refundTotalFor = (saleId: string) =>
    transactions
      .filter(
        (t) => t.type === 'REFUND' && t.notes?.startsWith(`${REFUND_PREFIX}${saleId}`),
      )
      .reduce((sum, r) => sum + r.total, 0);

  const filteredTransactions = transactions.filter((transaction) => {
    const matchesSearch =
      transaction.receiptNumber
        .toLowerCase()
        .includes(searchTerm.toLowerCase()) ||
      transaction.customer?.contactPerson
        ?.toLowerCase()
        .includes(searchTerm.toLowerCase()) ||
      transaction.vendor?.contactPerson
        ?.toLowerCase()
        .includes(searchTerm.toLowerCase()) ||
      transaction.items.some((item) =>
        item.productName.toLowerCase().includes(searchTerm.toLowerCase()),
      );

    const transactionDate = new Date(transaction.timestamp);
    const startDate = new Date(dateRange.start);
    const endDate = new Date(dateRange.end + 'T23:59:59');
    const matchesDate =
      transactionDate >= startDate && transactionDate <= endDate;

    const matchesPayment =
      paymentFilter === 'all' || transaction.paymentMethod === paymentFilter;
    const matchesStatus =
      typeFilter === 'all' || transaction.type === typeFilter;

    return matchesSearch && matchesDate && matchesPayment && matchesStatus;
  });

  const totalPages = Math.ceil(filteredTransactions.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedTransactions = filteredTransactions.slice(
    startIndex,
    startIndex + itemsPerPage,
  );

  const calculateTotals = () => {
    const totalSale = filteredTransactions
      .filter((t) => t.type === 'SALE')
      .reduce((sum, t) => sum + t.total, 0);
    const totalPurchase = filteredTransactions
      .filter((t) => t.type === 'PURCHASE')
      .reduce((sum, t) => sum + t.total, 0);
    const totalSaleTransactions = filteredTransactions.filter(
      (t) => t.type === 'SALE',
    ).length;
    const totalPurchaseTransactions = filteredTransactions.filter(
      (t) => t.type === 'PURCHASE',
    ).length;
    const totalRefund = filteredTransactions
      .filter((t) => t.type === 'REFUND')
      .reduce((sum, t) => sum + t.total, 0);

    return {
      totalSale: totalSale - totalRefund,
      totalPurchase,
      totalSaleTransactions,
      totalPurchaseTransactions,
    };
  };

  const openRefund = (transaction: Transaction) => {
    const done = refundedQty(transaction.id);
    const qty: Record<string, number> = {};
    transaction.items.forEach((i) => {
      qty[i.id] = Math.max(i.quantity - (done[i.productId] || 0), 0);
    });
    setRefundQty(qty);
    setRefundReason('');
    setRefundTarget(transaction);
  };

  const submitRefund = async () => {
    if (!refundTarget) return;
    const items = Object.entries(refundQty)
      .filter(([, q]) => q > 0)
      .map(([itemId, quantity]) => ({ itemId, quantity }));
    if (!items.length) {
      alert(tr("Choose at least one item to refund."));
      return;
    }
    setRefunding(true);
    try {
      const result = await window.api.refundTransaction({
        transactionId: refundTarget.id,
        items,
        reason: refundReason || undefined,
      });
      setRefundTarget(null);
      await fetchTransactions();
      const parts = [`Refunded ${fmt(result.refundAmount)} MMK.`];
      if (result.cashOut > 0) parts.push(`Give back ${fmt(result.cashOut)} MMK.`);
      if (result.creditReduction > 0)
        parts.push(`${fmt(result.creditReduction)} MMK taken off the customer's balance.`);
      parts.push(tr("Stock has been returned."));
      alert(parts.join(' '));
    } catch (error) {
      alert(errorMessage(error, tr("Refund failed. Please try again.")));
    } finally {
      setRefunding(false);
    }
  };

  const saveVoucherPdf = async (transaction: Transaction) => {
    setBusyMessage(tr("Creating PDF..."));
    try {
      const result = await window.api.saveVoucherPdf(transaction.id);
      if (result?.ok && window.confirm(tr("Saved {0}. Open it now?", { 0: result.name }))) {
        await window.api.openLastPdf();
      }
    } catch (error) {
      alert(errorMessage(error, tr("Could not create the PDF.")));
    } finally {
      setBusyMessage(null);
    }
  };

  const printReceipt = async (transaction: Transaction) => {
    setBusyMessage(tr("Printing..."));
    try {
      await window.api.printReceipt(transaction.id, true);
    } catch (error) {
      alert(errorMessage(error, tr("Printing failed.")));
    } finally {
      setBusyMessage(null);
    }
  };

  const loadReport = async (date = reportDate) => {
    try {
      setReport(await window.api.getDailyReport(date));
    } catch (error) {
      alert(errorMessage(error, tr("Could not load the report.")));
    }
  };

  const printReport = async () => {
    if (!report) return;
    setBusyMessage(tr("Printing..."));
    try {
      await window.api.printDailyReport(report);
    } catch (error) {
      alert(errorMessage(error, tr("Printing failed.")));
    } finally {
      setBusyMessage(null);
    }
  };

  const exportTransactions = () => {
    const csvContent = [
      [
        'Receipt',
        'Date',
        'Type',
        'Customer/Vendor',
        'Items',
        'Total',
        'Payment',
        'Status',
      ].join(','),
      ...filteredTransactions.map((t) =>
        [
          t.receiptNumber,
          t.timestamp.toISOString(),
          t.type,
          t.customer
            ? t.customer.contactPerson
            : t.vendor
              ? t.vendor.companyName
              : tr("Unknown"),
          t.items.length,
          t.total,
          t.paymentMethod,
          t.status,
        ]
          .map(csvCell)
          .join(','),
      ),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transactions_${dateRange.start}_to_${dateRange.end}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const totals = calculateTotals();

  const typeLabel = (t: string) =>
    ({ SALE: tr("Sale"), PURCHASE: tr("Purchase"), REFUND: tr("Refund"), EGG_SALE: tr("Egg Sales"), EGG_COLLECTION: tr("Egg Collections"), ADJUSTMENT: tr("Adjustment") } as Record<string, string>)[t] || t;
  const methodLabel = (m: string) =>
    ({ CASH: tr("Cash"), CREDIT: tr("Credit"), BANK_TRANSFER: tr("Bank Transfer"), CHECK: tr("Check"), DIGITAL: tr("Digital Payment") } as Record<string, string>)[m] || m;

  const buildTransactionsPdf = (): PdfReport => ({
    title: tr("Transaction History"),
    subtitle: `${dateText(dateRange.start)} – ${dateText(dateRange.end)}${
      typeFilter !== 'all' ? ` · ${typeLabel(typeFilter)}` : ''
    }${paymentFilter !== 'all' ? ` · ${methodLabel(paymentFilter)}` : ''}${searchTerm ? ` · "${searchTerm}"` : ''}`,
    filename: `transactions_${dateRange.start}_to_${dateRange.end}`,
    landscape: true,
    summary: [
      { label: tr("Net Sales (after refunds)"), value: money(totals.totalSale) },
      { label: tr("Total Purchase"), value: money(totals.totalPurchase) },
      { label: tr("Total Sale Transactions"), value: totals.totalSaleTransactions },
      { label: tr("Total Purchase Transactions"), value: totals.totalPurchaseTransactions },
    ],
    sections: [
      {
        columns: [
          { label: tr("Receipt #") },
          { label: tr("Date & Time") },
          { label: tr("Type") },
          { label: tr("Customer / Vendor") },
          { label: tr("Items"), align: 'right' },
          { label: tr("Payment") },
          { label: tr("Status") },
          { label: tr("Total"), align: 'right' },
        ],
        rows: filteredTransactions.map((t) => [
          t.receiptNumber,
          new Date(t.timestamp).toLocaleString(),
          typeLabel(t.type),
          t.customer ? t.customer.contactPerson : t.vendor ? t.vendor.companyName : tr("Walk-in Customer"),
          t.items.length,
          methodLabel(t.paymentMethod),
          ({ COMPLETED: tr("Completed"), REFUNDED: tr("Refunded"), PARTIAL_REFUND: tr("Partially refunded"), PENDING: tr("Pending"), CANCELLED: tr("Cancelled") } as Record<string, string>)[t.status] || t.status,
          money(t.total),
        ]),
        note: tr("{0} transactions", { 0: filteredTransactions.length }),
      },
    ],
  });

  const buildDailyReportPdf = (): PdfReport => ({
    title: tr("End of Day Report"),
    subtitle: dateText(report.date),
    filename: `daily_report_${reportDate}`,
    summary: [
      { label: tr("Net sales"), value: money(report.netSales) },
      { label: tr("Sales"), value: report.salesCount },
      { label: tr("Items sold"), value: report.itemsSold },
      { label: tr("Expected cash in drawer:").replace(/:\s*$/, ''), value: money(report.expectedCash) },
    ],
    sections: [
      {
        title: tr("Summary"),
        pairs: [
          { label: tr("Gross sales"), value: money(report.grossSales) },
          { label: tr("Discounts"), value: minus(report.discounts) },
          { label: tr("Tax"), value: money(report.tax) },
          { label: tr("Refunds ({0})", { 0: report.refundsCount }), value: minus(report.refunds) },
          { label: tr("Net sales"), value: money(report.netSales) },
          { label: tr("Credit given"), value: money(report.creditGiven) },
          { label: tr("Debt payments in"), value: money(report.customerPayments) },
          { label: tr("Expenses ({0})", { 0: report.expensesCount || 0 }), value: minus(report.expenses) },
          { label: tr("Expenses paid in cash"), value: minus(report.cashExpenses) },
          { label: tr("Expected cash in drawer:").replace(/:\s*$/, ''), value: money(report.expectedCash) },
        ],
      },
      {
        title: tr("By payment method"),
        columns: [{ label: tr("Payment") }, { label: tr("Sales"), align: 'right' }, { label: tr("Total"), align: 'right' }],
        rows: Object.entries<any>(report.byPaymentMethod || {}).map(([m, v]) => [methodLabel(m), v.count, money(v.total)]),
      },
      {
        title: tr("By staff"),
        columns: [{ label: tr("Staff") }, { label: tr("Sales"), align: 'right' }, { label: tr("Total"), align: 'right' }],
        rows: (report.byStaff || []).map((st: any) => [st.name, st.count, money(st.total)]),
      },
      {
        title: tr("Top products"),
        columns: [{ label: tr("Product") }, { label: tr("Quantity"), align: 'right' }, { label: tr("Total"), align: 'right' }],
        rows: (report.topProducts || []).map((p: any) => [p.name, p.quantity, money(p.total)]),
      },
    ],
  });

  return (
    <div className="p-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">
              {tr("Transaction History")}
            </h1>
            <p className="text-gray-600">
              {tr("View and manage all sales transactions")}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => loadReport()}
              className="bg-indigo-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-indigo-700 flex items-center"
            >
              <DocumentChartBarIcon className="w-5 h-5 mr-2" />
              {tr("End of Day Report")}
            </button>
            <button
              type="button"
              onClick={exportTransactions}
              className="bg-green-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-green-700 flex items-center"
            >
              <ArrowDownTrayIcon className="w-5 h-5 mr-2" />
              {tr("Export CSV")}
            </button>
            <PdfExportButton build={buildTransactionsPdf} disabled={!filteredTransactions.length} />
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-4 gap-4 mb-6">
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-2xl font-bold text-green-600">
              {fmt(totals.totalSale)} MMK
            </h3>
            <p className="text-gray-600">{tr("Net Sales (after refunds)")}</p>
          </div>
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-2xl font-bold text-blue-600">
              {fmt(totals.totalPurchase)} MMK
            </h3>
            <p className="text-gray-600">{tr("Total Purchase")}</p>
          </div>
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-2xl font-bold text-purple-600">
              {totals.totalSaleTransactions}
            </h3>
            <p className="text-gray-600">{tr("Total Sale Transactions")}</p>
          </div>
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-2xl font-bold text-orange-600">
              {totals.totalPurchaseTransactions}
            </h3>
            <p className="text-gray-600">{tr("Total Purchase Transactions")}</p>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white p-4 rounded-lg shadow mb-6">
          <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {tr("Search")}
              </label>
              <div className="relative">
                <MagnifyingGlassIcon className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  placeholder={tr("Receipt, customer, product...")}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {tr("Start Date")}
              </label>
              <input
                type="date"
                value={dateRange.start}
                onChange={(e) =>
                  setDateRange((prev) => ({ ...prev, start: e.target.value }))
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {tr("End Date")}
              </label>
              <input
                type="date"
                value={dateRange.end}
                onChange={(e) =>
                  setDateRange((prev) => ({ ...prev, end: e.target.value }))
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {tr("Payment Method")}
              </label>
              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">{tr("All Methods")}</option>
                <option value="CASH">{tr("Cash")}</option>
                <option value="CREDIT">{tr("Credit")}</option>
                <option value="BANK_TRANSFER">{tr("Bank Transfer")}</option>
                <option value="DIGITAL">{tr("Mobile Pay")}</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {tr("Type")}
              </label>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">{tr("All Status")}</option>
                <option value="SALE">{tr("Sale")}</option>
                <option value="REFUND">{tr("Refund")}</option>
                <option value="PURCHASE">{tr("Purchase")}</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Transactions Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {tr("Receipt #")}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {tr("Date & Time")}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {tr("Type")}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {tr("Customer / Vendor")}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {tr("Items")}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {tr("Total")}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {tr("Payment")}
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {tr("Status")}
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  {tr("Actions")}
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {paginatedTransactions.map((transaction) => (
                <React.Fragment key={transaction.id}>
                  <tr
                    className={`hover:bg-gray-50 ${
                      transaction.vendor ? 'border-l-4 border-blue-500' : ''
                    }`}
                  >
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="text-sm font-medium text-gray-900">
                          {transaction.receiptNumber}
                        </div>
                        {!transaction.synced && (
                          <div
                            className="ml-2 w-2 h-2 bg-yellow-500 rounded-full"
                            title={tr("Not synced")}
                          ></div>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      <div>{transaction.timestamp.toLocaleDateString()}</div>
                      <div className="text-gray-500">
                        {transaction.timestamp.toLocaleTimeString()}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      <div>{transaction.type}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {transaction.customer
                        ? transaction.customer.contactPerson
                        : transaction.vendor
                          ? transaction.vendor.companyName
                          : tr("Unknown")}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {transaction.items.length} {tr("item")}
                      {transaction.items.length !== 1 ? tr("s") : ''}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      <div
                        className={`font-medium ${transaction.type === 'REFUND' ? 'text-red-600' : ''}`}
                      >
                        {transaction.type === 'REFUND' ? '-' : ''}
                        {fmt(transaction.total)} MMK
                      </div>
                      {(transaction.balanceAmount || 0) > 0 && (
                        <div className="text-xs text-red-600">
                          {fmt(transaction.balanceAmount || 0)} {tr("on credit")}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                          transaction.paymentMethod === 'CASH'
                            ? 'bg-green-100 text-green-800'
                            : transaction.paymentMethod === 'CREDIT'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-purple-100 text-purple-800'
                        }`}
                      >
                        {transaction.paymentMethod.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                          transaction.status === 'COMPLETED'
                            ? 'bg-green-100 text-green-800'
                            : transaction.status === 'REFUNDED'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-yellow-100 text-yellow-800'
                        }`}
                      >
                        {transaction.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex justify-end space-x-2">
                        <button
                          onClick={() =>
                            setShowDetails(
                              showDetails === transaction.id
                                ? null
                                : transaction.id,
                            )
                          }
                          className="text-blue-600 hover:text-blue-900"
                          title={tr("View Details")}
                        >
                          <EyeIcon className="h-4 w-4" />
                        </button>
                        {['SALE', 'REFUND'].includes(transaction.type) && (
                          <button
                            type="button"
                            onClick={() => printReceipt(transaction)}
                            className="text-green-600 hover:text-green-900"
                            title={tr("Reprint Receipt")}
                          >
                            <PrinterIcon className="h-4 w-4" />
                          </button>
                        )}
                        {['SALE', 'REFUND'].includes(transaction.type) && (
                          <button
                            type="button"
                            onClick={() => saveVoucherPdf(transaction)}
                            className="text-red-600 hover:text-red-800"
                            title={tr("Save voucher as PDF")}
                          >
                            <DocumentArrowDownIcon className="h-4 w-4" />
                          </button>
                        )}
                        {canRefund &&
                          transaction.type === 'SALE' &&
                          ['COMPLETED', 'PARTIAL_REFUND'].includes(
                            transaction.status,
                          ) && (
                          <button
                            type="button"
                            onClick={() => openRefund(transaction)}
                            className="text-red-600 hover:text-red-900"
                            title={tr("Process Refund")}
                          >
                            {tr("Refund")}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* Transaction Details Row */}
                  {showDetails === transaction.id && (
                    <tr>
                      <td colSpan={8} className="px-6 py-4 bg-gray-50">
                        <div className="space-y-4">
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <h4 className="font-medium text-gray-900 mb-2">
                                {tr("Transaction Details")}
                              </h4>
                              <dl className="space-y-1 text-sm">
                                <div className="flex justify-between">
                                  <dt className="text-gray-600">{tr("Cashier:")}</dt>
                                  <dd>{transaction.staff?.username || '-'}</dd>
                                </div>
                                <div className="flex justify-between">
                                  <dt className="text-gray-600">{tr("Subtotal:")}</dt>
                                  <dd>{fmt(transaction.subtotal)} MMK</dd>
                                </div>
                                {!!transaction.discount && (
                                  <div className="flex justify-between">
                                    <dt className="text-gray-600">{tr("Discount:")}</dt>
                                    <dd>-{fmt(transaction.discount)} MMK</dd>
                                  </div>
                                )}
                                {!!transaction.tax && (
                                  <div className="flex justify-between">
                                    <dt className="text-gray-600">{tr("Tax:")}</dt>
                                    <dd>{fmt(transaction.tax)} MMK</dd>
                                  </div>
                                )}
                                <div className="flex justify-between font-medium">
                                  <dt className="text-gray-900">{tr("Total:")}</dt>
                                  <dd>{fmt(transaction.total)} MMK</dd>
                                </div>
                                {transaction.type === 'SALE' && (
                                  <div className="flex justify-between">
                                    <dt className="text-gray-600">{tr("Paid:")}</dt>
                                    <dd>{fmt(transaction.paidAmount || 0)} MMK</dd>
                                  </div>
                                )}
                                {refundTotalFor(transaction.id) > 0 && (
                                  <div className="flex justify-between text-red-600">
                                    <dt>{tr("Refunded:")}</dt>
                                    <dd>-{fmt(refundTotalFor(transaction.id))} MMK</dd>
                                  </div>
                                )}
                              </dl>
                            </div>

                            <div>
                              <h4 className="font-medium text-gray-900 mb-2">
                                {tr("Items Purchased")}
                              </h4>
                              <div className="space-y-2 max-h-40 overflow-y-auto">
                                {transaction.items.map((item) => (
                                  <div
                                    key={item.id}
                                    className="flex justify-between text-sm"
                                  >
                                    <div>
                                      <div className="font-medium">
                                        {item.productName}
                                      </div>
                                      <div className="text-gray-600">
                                        {tr("SKU:")} {item.productSku}
                                      </div>
                                    </div>
                                    <div className="text-right">
                                      <div>
                                        {item.quantity} × {item.unitPrice} MMK
                                      </div>
                                      <div className="font-medium">
                                        {item.total} MMK
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>

                          {transaction.notes && (
                            <div>
                              <h4 className="font-medium text-gray-900 mb-1">
                                {tr("Notes")}
                              </h4>
                              <p className="text-sm text-gray-600">
                                {transaction.notes}
                              </p>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-6 py-3 border-t border-gray-200 bg-gray-50">
            <div className="flex items-center justify-between">
              <div className="text-sm text-gray-700">
                {tr("Showing {0} to {1} of {2} transactions", {
                  0: startIndex + 1,
                  1: Math.min(startIndex + itemsPerPage, filteredTransactions.length),
                  2: filteredTransactions.length,
                })}
              </div>
              <div className="flex space-x-2">
                <button
                  onClick={() =>
                    setCurrentPage((prev) => Math.max(1, prev - 1))
                  }
                  disabled={currentPage === 1}
                  className="px-3 py-1 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  {tr("Previous")}
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                  (page) => (
                    <button
                      key={page}
                      onClick={() => setCurrentPage(page)}
                      className={`px-3 py-1 border rounded-md ${
                        currentPage === page
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {page}
                    </button>
                  ),
                )}
                <button
                  onClick={() =>
                    setCurrentPage((prev) => Math.min(totalPages, prev + 1))
                  }
                  disabled={currentPage === totalPages}
                  className="px-3 py-1 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  {tr("Next")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {busyMessage && (
        <div className="fixed bottom-4 right-4 bg-gray-800 text-white px-4 py-2 rounded-lg shadow">
          {busyMessage}
        </div>
      )}

      {/* Refund modal */}
      {refundTarget && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-16 mx-auto p-5 border w-[640px] shadow-lg rounded-md bg-white">
            <h3 className="text-lg font-medium text-gray-900 mb-1">
              {tr("Refund")} {refundTarget.receiptNumber}
            </h3>
            <p className="text-sm text-gray-600 mb-4">
              {tr("Choose how many of each item are coming back. Stock is returned and the customer's balance is reduced first if the sale was on credit.")}
            </p>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {refundTarget.items.map((item) => {
                const done = refundedQty(refundTarget.id)[item.productId] || 0;
                const max = Math.max(item.quantity - done, 0);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-2 border rounded"
                  >
                    <div>
                      <div className="font-medium text-sm">{item.productName}</div>
                      <div className="text-xs text-gray-600">
                        {tr("Sold")} {item.quantity} × {fmt(item.unitPrice)} MMK
                        {done > 0 && tr(" • {0} already refunded", { 0: done })}
                      </div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={max}
                      disabled={max === 0}
                      value={refundQty[item.id] ?? 0}
                      onChange={(e) =>
                        setRefundQty((prev) => ({
                          ...prev,
                          [item.id]: Math.min(
                            Math.max(Math.floor(Number(e.target.value) || 0), 0),
                            max,
                          ),
                        }))
                      }
                      className="w-20 px-2 py-1 border border-gray-300 rounded text-center"
                    />
                  </div>
                );
              })}
            </div>
            <input
              type="text"
              placeholder={tr("Reason (optional)")}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              className="w-full mt-4 px-3 py-2 border border-gray-300 rounded-lg"
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
              >
                {tr("Cancel")}
              </button>
              <button
                type="button"
                onClick={submitRefund}
                disabled={refunding}
                className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:bg-gray-400"
              >
                {refunding ? tr("Processing...") : tr("Confirm Refund")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* End of day report modal */}
      {report && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-10 mx-auto p-5 border w-[720px] shadow-lg rounded-md bg-white">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-medium text-gray-900">
                {tr("End of Day Report")}
              </h3>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => {
                  setReportDate(e.target.value);
                  loadReport(e.target.value);
                }}
                className="px-3 py-1 border border-gray-300 rounded"
              />
            </div>
            <div className="grid grid-cols-3 gap-3 mb-4">
              {[
                [tr("Net sales"), `${fmt(report.netSales)} MMK`],
                [tr("Sales"), String(report.salesCount)],
                [tr("Items sold"), String(report.itemsSold)],
                [tr("Gross sales"), `${fmt(report.grossSales)} MMK`],
                [tr("Discounts"), `-${fmt(report.discounts)} MMK`],
                [tr("Tax"), `${fmt(report.tax)} MMK`],
                [tr("Refunds ({0})", { 0: report.refundsCount }), `-${fmt(report.refunds)} MMK`],
                [tr("Credit given"), `${fmt(report.creditGiven)} MMK`],
                [tr("Debt payments in"), `${fmt(report.customerPayments)} MMK`],
                [tr("Expenses ({0})", { 0: report.expensesCount || 0 }), `-${fmt(report.expenses || 0)} MMK`],
                [tr("Expenses paid in cash"), `-${fmt(report.cashExpenses || 0)} MMK`],
              ].map(([label, value]) => (
                <div key={label} className="bg-gray-50 p-3 rounded">
                  <div className="text-xs text-gray-600">{label}</div>
                  <div className="font-semibold">{value}</div>
                </div>
              ))}
            </div>
            <div className="p-3 bg-green-50 border border-green-200 rounded mb-4">
              <span className="text-sm text-green-900">
                {tr("Expected cash in drawer:")}{' '}
              </span>
              <span className="font-bold text-green-900">
                {fmt(report.expectedCash)} MMK
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <h4 className="font-medium mb-2">{tr("By payment method")}</h4>
                {Object.entries<any>(report.byPaymentMethod || {}).map(
                  ([method, m]) => (
                    <div key={method} className="flex justify-between">
                      <span>
                        {method.replace('_', ' ')} ({m.count})
                      </span>
                      <span>{fmt(m.total)} MMK</span>
                    </div>
                  ),
                )}
                <h4 className="font-medium mt-3 mb-2">{tr("By staff")}</h4>
                {(report.byStaff || []).map((st: any) => (
                  <div key={st.name} className="flex justify-between">
                    <span>
                      {st.name} ({st.count})
                    </span>
                    <span>{fmt(st.total)} MMK</span>
                  </div>
                ))}
              </div>
              <div>
                <h4 className="font-medium mb-2">{tr("Top products")}</h4>
                {(report.topProducts || []).map((p: any) => (
                  <div key={p.name} className="flex justify-between">
                    <span>
                      {p.name} × {p.quantity}
                    </span>
                    <span>{fmt(p.total)} MMK</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button
                type="button"
                onClick={() => setReport(null)}
                className="px-4 py-2 border border-gray-300 rounded-md text-gray-700 hover:bg-gray-50"
              >
                {tr("Close")}
              </button>
              <button
                type="button"
                onClick={printReport}
                className="px-4 py-2 bg-gray-700 text-white rounded-md hover:bg-gray-800 flex items-center"
              >
                <PrinterIcon className="w-4 h-4 mr-2" />
                {tr("Print")}
              </button>
              <PdfExportButton
                build={buildDailyReportPdf}
                label={tr("Save PDF")}
                className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 flex items-center disabled:opacity-50"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TransactionHistory;
