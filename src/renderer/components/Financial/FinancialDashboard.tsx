import React, { useState, useEffect } from 'react';
import {
  CurrencyDollarIcon,
  ArrowTrendingUpIcon,
  ArrowTrendingDownIcon,
  ChartBarIcon,
  CalendarIcon,
  DocumentArrowDownIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
} from '@heroicons/react/24/outline';

import { ProfitLossData, CashFlowForecast } from '../../types/core';
import { tr } from '../../i18n';
import PdfExportButton from '../PdfExportButton';
import { PdfReport, money, minus, dateText } from '../../utils/pdf';

interface FinancialSummary {
  period: 'weekly' | 'monthly';
  startDate: Date;
  endDate: Date;
  revenue: {
    farmerSales: number;
    regularSales: number;
    eggSales: number;
    total: number;
  };
  costs: {
    feedPurchases: number;
    medicinePurchases: number;
    eggPurchases: number;
    salaries: number;
    operating: number;
    total: number;
  };
  profit: {
    gross: number;
    net: number;
    margin: number;
  };
  comparison: {
    revenueChange: number;
    profitChange: number;
  };
}

const FinancialDashboard: React.FC = () => {
  const [selectedPeriod, setSelectedPeriod] = useState<'weekly' | 'monthly'>(
    'weekly',
  );
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [financialData, setFinancialData] = useState<FinancialSummary | null>(
    null,
  );
  const [cashFlowData, setCashFlowData] = useState<CashFlowForecast | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const response = await window.api.getFinancialDashboardData({
          period: selectedPeriod,
          date: selectedDate.toISOString(),
        });
        if (!isMounted) return;
        setFinancialData({
          ...response.summary,
          startDate: new Date(response.summary.startDate),
          endDate: new Date(response.summary.endDate),
        });
        setCashFlowData({
          ...response.cashFlow,
          startDate: new Date(response.cashFlow.startDate),
          endDate: new Date(response.cashFlow.endDate),
        });
      } catch (error) {
        console.error('Failed to load financial dashboard:', error);
        if (isMounted) {
          setErrorMessage(tr("Failed to load financial dashboard data."));
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadData();

    return () => {
      isMounted = false;
    };
  }, [selectedPeriod, selectedDate]);

  const exportReport = () => {
    if (!financialData) return;

    const reportData = {
      period: `${financialData.period} Report`,
      dateRange: `${financialData.startDate.toLocaleDateString()} - ${financialData.endDate.toLocaleDateString()}`,
      revenue: financialData.revenue,
      costs: financialData.costs,
      profit: financialData.profit,
      generatedAt: new Date().toISOString(),
    };

    const blob = new Blob([JSON.stringify(reportData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `financial_report_${financialData.period}_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const buildPdf = (): PdfReport => {
    const f = financialData as FinancialSummary;
    const c = cashFlowData as any;
    const pct = (part: number, whole: number) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : '');
    const periodName = f.period === 'weekly' ? tr("Weekly") : tr("Monthly");
    return {
      title: tr("Financial Report"),
      subtitle: `${periodName} · ${dateText(f.startDate)} – ${dateText(f.endDate)}`,
      filename: `financial_report_${f.period}_${new Date(f.startDate).toISOString().slice(0, 10)}`,
      summary: [
        { label: tr("Total Revenue"), value: money(f.revenue.total) },
        { label: tr("Gross Profit"), value: money(f.profit.gross) },
        { label: tr("Net Profit"), value: money(f.profit.net) },
        { label: tr("Profit Margin"), value: `${f.profit.margin}%` },
      ],
      sections: [
        {
          title: tr("Revenue Breakdown"),
          columns: [{ label: '' }, { label: tr("Amount"), align: 'right' }, { label: '%', align: 'right' }],
          rows: [
            [tr("Farmer Sales"), money(f.revenue.farmerSales), pct(f.revenue.farmerSales, f.revenue.total)],
            [tr("Regular Customer Sales"), money(f.revenue.regularSales), pct(f.revenue.regularSales, f.revenue.total)],
            [tr("Egg Sales"), money(f.revenue.eggSales), pct(f.revenue.eggSales, f.revenue.total)],
          ],
          footer: [tr("Total Revenue"), money(f.revenue.total), ''],
        },
        {
          title: tr("Cost Breakdown"),
          columns: [{ label: '' }, { label: tr("Amount"), align: 'right' }, { label: '%', align: 'right' }],
          rows: [
            [tr("Feed Purchases"), money(f.costs.feedPurchases), pct(f.costs.feedPurchases, f.costs.total)],
            [tr("Medicine Purchases"), money(f.costs.medicinePurchases), pct(f.costs.medicinePurchases, f.costs.total)],
            [tr("Egg Purchases"), money(f.costs.eggPurchases), pct(f.costs.eggPurchases, f.costs.total)],
            [tr("Salaries"), money(f.costs.salaries), pct(f.costs.salaries, f.costs.total)],
            [tr("Operating Expenses"), money(f.costs.operating), pct(f.costs.operating, f.costs.total)],
          ],
          footer: [tr("Total"), money(f.costs.total), ''],
        },
        {
          title: tr("Profit"),
          pairs: [
            { label: tr("Total Revenue"), value: money(f.revenue.total) },
            { label: tr("Gross Profit"), value: money(f.profit.gross) },
            { label: tr("Net Profit"), value: money(f.profit.net) },
            { label: tr("Profit Margin"), value: `${f.profit.margin}%` },
            { label: tr("Revenue change vs previous period"), value: `${f.comparison.revenueChange}%` },
          ],
        },
        {
          title: tr("Cash Flow"),
          columns: [{ label: '' }, { label: tr("Amount"), align: 'right' }],
          rows: [
            [tr("Customer Payments"), money(c.expectedInflows.customerPayments)],
            [tr("Egg Sales"), money(c.expectedInflows.eggSales)],
            [tr("Cash Sales"), money(c.expectedInflows.cashSales)],
            [tr("Total Inflows"), money(c.expectedInflows.total)],
            [tr("Vendor Payments"), minus(c.expectedOutflows.vendorPayments)],
            [tr("Egg Purchases"), minus(c.expectedOutflows.eggPurchases)],
            [tr("Salaries"), minus(c.expectedOutflows.salaries)],
            [tr("Operating Expenses"), minus(c.expectedOutflows.operatingExpenses)],
            [tr("Total Outflows"), minus(c.expectedOutflows.total)],
          ],
          footer: [tr("Net Cash Flow"), money(c.netCashFlow)],
        },
      ],
    };
  };

  if (errorMessage && !loading) {
    return (
      <div className="p-6 bg-gray-50 min-h-screen">
        <div className="max-w-xl mx-auto bg-white rounded-lg shadow p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-2">
            {tr("Financial Dashboard")}
          </h2>
          <p className="text-red-600">{errorMessage}</p>
        </div>
      </div>
    );
  }

  if (loading || !financialData || !cashFlowData) {
    return (
      <div className="p-6 bg-gray-50 min-h-screen">
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          <span className="ml-4 text-gray-600">{tr("Loading financial data...")}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 bg-gray-50 min-h-screen">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">
              {tr("Financial Dashboard")}
            </h1>
            <p className="text-gray-600">
              {tr("Profit & Loss Analysis and Cash Flow Forecasting")}
            </p>
          </div>
          <div className="flex items-center space-x-4">
            <button
              onClick={exportReport}
              className="bg-green-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-green-700 flex items-center"
            >
              <DocumentArrowDownIcon className="w-5 h-5 mr-2" />
              {tr("Export Report")}
            </button>
            <PdfExportButton build={buildPdf} />
          </div>
        </div>

        {errorMessage && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {errorMessage}
          </div>
        )}

        {/* Period and Date Selection */}
        <div className="flex items-center space-x-4 mb-6">
          <div className="flex bg-white rounded-lg border border-gray-300">
            <button
              onClick={() => setSelectedPeriod('weekly')}
              className={`px-4 py-2 rounded-l-lg font-medium ${
                selectedPeriod === 'weekly'
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              {tr("Weekly")}
            </button>
            <button
              onClick={() => setSelectedPeriod('monthly')}
              className={`px-4 py-2 rounded-r-lg font-medium ${
                selectedPeriod === 'monthly'
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-700 hover:bg-gray-100'
              }`}
            >
              {tr("Monthly")}
            </button>
          </div>

          <input
            type={selectedPeriod === 'weekly' ? 'date' : 'month'}
            value={
              selectedPeriod === 'weekly'
                ? selectedDate.toISOString().split('T')[0]
                : selectedDate.toISOString().slice(0, 7)
            }
            onChange={(e) => setSelectedDate(new Date(e.target.value))}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
          />

          <div className="text-sm text-gray-600">
            {financialData.startDate.toLocaleDateString()} -{' '}
            {financialData.endDate.toLocaleDateString()}
          </div>
        </div>
      </div>

      {/* Key Metrics Cards */}
      <div className="grid grid-cols-4 gap-6 mb-8">
        <div className="bg-white p-6 rounded-lg shadow">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <CurrencyDollarIcon className="h-8 w-8 text-green-600" />
            </div>
            <div className="ml-4 flex-1">
              <p className="text-sm font-medium text-gray-600">{tr("Total Revenue")}</p>
              <p className="text-2xl font-bold text-gray-900">
                {financialData.revenue.total.toLocaleString()} MMK
              </p>
              <div className="flex items-center mt-1">
                {financialData.comparison.revenueChange > 0 ? (
                  <ArrowTrendingUpIcon className="h-4 w-4 text-green-500" />
                ) : (
                  <ArrowTrendingDownIcon className="h-4 w-4 text-red-500" />
                )}
                <span
                  className={`ml-1 text-sm ${
                    financialData.comparison.revenueChange > 0
                      ? 'text-green-600'
                      : 'text-red-600'
                  }`}
                >
                  {Math.abs(financialData.comparison.revenueChange)}{tr("% vs last")}{' '}
                  {selectedPeriod}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <ChartBarIcon className="h-8 w-8 text-blue-600" />
            </div>
            <div className="ml-4 flex-1">
              <p className="text-sm font-medium text-gray-600">{tr("Gross Profit")}</p>
              <p className="text-2xl font-bold text-gray-900">
                {financialData.profit.gross.toLocaleString()} MMK
              </p>
              <p className="text-sm text-gray-500 mt-1">
                {(
                  (financialData.profit.gross / (financialData.revenue.total || 1)) *
                  100
                ).toFixed(1)}
                {tr("% margin")}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <ArrowTrendingUpIcon className="h-8 w-8 text-purple-600" />
            </div>
            <div className="ml-4 flex-1">
              <p className="text-sm font-medium text-gray-600">{tr("Net Profit")}</p>
              <p className="text-2xl font-bold text-gray-900">
                {financialData.profit.net.toLocaleString()} MMK
              </p>
              <div className="flex items-center mt-1">
                <ArrowTrendingUpIcon className="h-4 w-4 text-green-500" />
                <span className="ml-1 text-sm text-green-600">
                  {financialData.comparison.profitChange}{tr("% vs last")}{' '}
                  {selectedPeriod}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <ClockIcon className="h-8 w-8 text-orange-600" />
            </div>
            <div className="ml-4 flex-1">
              <p className="text-sm font-medium text-gray-600">{tr("Profit Margin")}</p>
              <p className="text-2xl font-bold text-gray-900">
                {financialData.profit.margin}%
              </p>
              <p className="text-sm text-gray-500 mt-1">{tr("Target: 20%")}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6">
        {/* Revenue Breakdown */}
        <div className="bg-white rounded-lg shadow">
          <div className="px-6 py-4 border-b border-gray-200">
            <h3 className="text-lg font-medium text-gray-900">
              {tr("Revenue Breakdown")}
            </h3>
          </div>
          <div className="p-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <div className="w-4 h-4 bg-green-500 rounded mr-3"></div>
                  <span className="text-gray-700">{tr("Farmer Sales")}</span>
                </div>
                <div className="text-right">
                  <div className="font-medium">
                    {financialData.revenue.farmerSales.toLocaleString()} MMK
                  </div>
                  <div className="text-sm text-gray-500">
                    {(
                      (financialData.revenue.farmerSales /
                        (financialData.revenue.total || 1)) *
                      100
                    ).toFixed(1)}
                    %
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <div className="w-4 h-4 bg-blue-500 rounded mr-3"></div>
                  <span className="text-gray-700">{tr("Regular Customer Sales")}</span>
                </div>
                <div className="text-right">
                  <div className="font-medium">
                    {financialData.revenue.regularSales.toLocaleString()} MMK
                  </div>
                  <div className="text-sm text-gray-500">
                    {(
                      (financialData.revenue.regularSales /
                        (financialData.revenue.total || 1)) *
                      100
                    ).toFixed(1)}
                    %
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <div className="w-4 h-4 bg-yellow-500 rounded mr-3"></div>
                  <span className="text-gray-700">{tr("Egg Sales")}</span>
                </div>
                <div className="text-right">
                  <div className="font-medium">
                    {financialData.revenue.eggSales.toLocaleString()} MMK
                  </div>
                  <div className="text-sm text-gray-500">
                    {(
                      (financialData.revenue.eggSales /
                        (financialData.revenue.total || 1)) *
                      100
                    ).toFixed(1)}
                    %
                  </div>
                </div>
              </div>
            </div>

            {/* Revenue Chart Placeholder */}
            <div className="mt-6 h-32 bg-gray-100 rounded-lg flex items-center justify-center">
              <span className="text-gray-500">{tr("Revenue Chart Visualization")}</span>
            </div>
          </div>
        </div>

        {/* Cost Breakdown */}
        <div className="bg-white rounded-lg shadow">
          <div className="px-6 py-4 border-b border-gray-200">
            <h3 className="text-lg font-medium text-gray-900">
              {tr("Cost Breakdown")}
            </h3>
          </div>
          <div className="p-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <div className="w-4 h-4 bg-red-500 rounded mr-3"></div>
                  <span className="text-gray-700">{tr("Feed Purchases")}</span>
                </div>
                <div className="text-right">
                  <div className="font-medium">
                    {financialData.costs.feedPurchases.toLocaleString()} MMK
                  </div>
                  <div className="text-sm text-gray-500">
                    {(
                      (financialData.costs.feedPurchases /
                        (financialData.costs.total || 1)) *
                      100
                    ).toFixed(1)}
                    %
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <div className="w-4 h-4 bg-purple-500 rounded mr-3"></div>
                  <span className="text-gray-700">{tr("Medicine Purchases")}</span>
                </div>
                <div className="text-right">
                  <div className="font-medium">
                    {financialData.costs.medicinePurchases.toLocaleString()} MMK
                  </div>
                  <div className="text-sm text-gray-500">
                    {(
                      (financialData.costs.medicinePurchases /
                        (financialData.costs.total || 1)) *
                      100
                    ).toFixed(1)}
                    %
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <div className="w-4 h-4 bg-orange-500 rounded mr-3"></div>
                  <span className="text-gray-700">{tr("Egg Purchases")}</span>
                </div>
                <div className="text-right">
                  <div className="font-medium">
                    {financialData.costs.eggPurchases.toLocaleString()} MMK
                  </div>
                  <div className="text-sm text-gray-500">
                    {(
                      (financialData.costs.eggPurchases /
                        (financialData.costs.total || 1)) *
                      100
                    ).toFixed(1)}
                    %
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <div className="w-4 h-4 bg-gray-500 rounded mr-3"></div>
                  <span className="text-gray-700">{tr("Operating Expenses")}</span>
                </div>
                <div className="text-right">
                  <div className="font-medium">
                    {(
                      financialData.costs.salaries +
                      financialData.costs.operating
                    ).toLocaleString()} MMK
                  </div>
                  <div className="text-sm text-gray-500">
                    {(
                      ((financialData.costs.salaries +
                        financialData.costs.operating) /
                        (financialData.costs.total || 1)) *
                      100
                    ).toFixed(1)}
                    %
                  </div>
                </div>
              </div>
            </div>

            {/* Cost Chart Placeholder */}
            <div className="mt-6 h-32 bg-gray-100 rounded-lg flex items-center justify-center">
              <span className="text-gray-500">{tr("Cost Chart Visualization")}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Cash Flow Forecast */}
      <div className="mt-6 bg-white rounded-lg shadow">
        <div className="px-6 py-4 border-b border-gray-200">
          <h3 className="text-lg font-medium text-gray-900">
            {selectedPeriod === 'weekly'
              ? tr("Cash Flow Forecast - Next Week")
              : tr("Cash Flow Forecast - Next Month")}
          </h3>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-3 gap-6">
            {/* Expected Inflows */}
            <div>
              <h4 className="font-medium text-gray-900 mb-4 flex items-center">
                <ArrowTrendingUpIcon className="w-5 h-5 text-green-600 mr-2" />
                {tr("Expected Inflows")}
              </h4>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-600">{tr("Customer Payments")}</span>
                  <span className="font-medium text-green-600">
                    {cashFlowData.expectedInflows.customerPayments.toLocaleString()}{' '}
                    MMK
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">{tr("Egg Sales")}</span>
                  <span className="font-medium text-green-600">
                    {cashFlowData.expectedInflows.eggSales.toLocaleString()} MMK
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">{tr("Cash Sales")}</span>
                  <span className="font-medium text-green-600">
                    {cashFlowData.expectedInflows.cashSales.toLocaleString()} MMK
                  </span>
                </div>
                <hr className="border-gray-200" />
                <div className="flex justify-between font-bold">
                  <span>{tr("Total Inflows")}</span>
                  <span className="text-green-600">
                    {cashFlowData.expectedInflows.total.toLocaleString()} MMK
                  </span>
                </div>
              </div>
            </div>

            {/* Expected Outflows */}
            <div>
              <h4 className="font-medium text-gray-900 mb-4 flex items-center">
                <ArrowTrendingDownIcon className="w-5 h-5 text-red-600 mr-2" />
                {tr("Expected Outflows")}
              </h4>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-600">{tr("Vendor Payments")}</span>
                  <span className="font-medium text-red-600">
                    {cashFlowData.expectedOutflows.vendorPayments.toLocaleString()}{' '}
                    MMK
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">{tr("Egg Purchases")}</span>
                  <span className="font-medium text-red-600">
                    {cashFlowData.expectedOutflows.eggPurchases.toLocaleString()}{' '}
                    MMK
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">{tr("Salaries")}</span>
                  <span className="font-medium text-red-600">
                    {cashFlowData.expectedOutflows.salaries.toLocaleString()} MMK
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">{tr("Operating Expenses")}</span>
                  <span className="font-medium text-red-600">
                    {cashFlowData.expectedOutflows.operatingExpenses.toLocaleString()}{' '}
                    MMK
                  </span>
                </div>
                <hr className="border-gray-200" />
                <div className="flex justify-between font-bold">
                  <span>{tr("Total Outflows")}</span>
                  <span className="text-red-600">
                    {cashFlowData.expectedOutflows.total.toLocaleString()} MMK
                  </span>
                </div>
              </div>
            </div>

            {/* Net Position */}
            <div>
              <h4 className="font-medium text-gray-900 mb-4 flex items-center">
                <CurrencyDollarIcon className="w-5 h-5 text-blue-600 mr-2" />
                {tr("Cash Position")}
              </h4>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-600">{tr("Opening Balance")}</span>
                  <span className="font-medium">
                    {cashFlowData.openingBalance.toLocaleString()} MMK
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">{tr("Net Cash Flow")}</span>
                  <span
                    className={`font-medium ${
                      cashFlowData.netCashFlow >= 0
                        ? 'text-green-600'
                        : 'text-red-600'
                    }`}
                  >
                    {cashFlowData.netCashFlow.toLocaleString()} MMK
                  </span>
                </div>
                <hr className="border-gray-200" />
                <div className="flex justify-between font-bold text-lg">
                  <span>{tr("Projected Balance")}</span>
                  <span
                    className={
                      cashFlowData.closingBalance >= 0
                        ? 'text-green-600'
                        : 'text-red-600'
                    }
                  >
                    {cashFlowData.closingBalance.toLocaleString()} MMK
                  </span>
                </div>

                {cashFlowData.closingBalance < 5000 && (
                  <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                    <div className="flex items-center">
                      <ExclamationTriangleIcon className="w-5 h-5 text-yellow-600 mr-2" />
                      <span className="text-yellow-800 text-sm font-medium">
                        {tr("Low cash balance warning")}
                      </span>
                    </div>
                  </div>
                )}

                {cashFlowData.closingBalance < 0 && (
                  <div className="mt-2 p-3 bg-red-50 border border-red-200 rounded-lg">
                    <div className="flex items-center">
                      <ExclamationTriangleIcon className="w-5 h-5 text-red-600 mr-2" />
                      <span className="text-red-800 text-sm font-medium">
                        {tr("Negative cash flow - immediate attention required")}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="mt-6 bg-white rounded-lg shadow">
        <div className="px-6 py-4 border-b border-gray-200">
          <h3 className="text-lg font-medium text-gray-900">
            {tr("Recommended Actions")}
          </h3>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-2 gap-4">
            {financialData.profit.margin < 15 && (
              <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                <div className="flex items-center">
                  <ExclamationTriangleIcon className="w-5 h-5 text-yellow-600 mr-2" />
                  <span className="text-yellow-800 font-medium">
                    {tr("Low Profit Margin")}
                  </span>
                </div>
                <p className="text-yellow-700 text-sm mt-1">
                  {tr("Consider reviewing pricing strategy or reducing costs")}
                </p>
              </div>
            )}

            {cashFlowData.netCashFlow < 0 && (
              <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
                <div className="flex items-center">
                  <ExclamationTriangleIcon className="w-5 h-5 text-red-600 mr-2" />
                  <span className="text-red-800 font-medium">
                    {tr("Negative Cash Flow")}
                  </span>
                </div>
                <p className="text-red-700 text-sm mt-1">
                  {tr("Focus on collecting receivables and managing payables")}
                </p>
              </div>
            )}

            {financialData.comparison.revenueChange > 20 && (
              <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                <div className="flex items-center">
                  <CheckCircleIcon className="w-5 h-5 text-green-600 mr-2" />
                  <span className="text-green-800 font-medium">
                    {tr("Strong Revenue Growth")}
                  </span>
                </div>
                <p className="text-green-700 text-sm mt-1">
                  {tr("Consider expanding inventory to meet increased demand")}
                </p>
              </div>
            )}

            <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <div className="flex items-center">
                <ChartBarIcon className="w-5 h-5 text-blue-600 mr-2" />
                <span className="text-blue-800 font-medium">
                  {tr("Regular Review")}
                </span>
              </div>
              <p className="text-blue-700 text-sm mt-1">
                {tr("Schedule weekly financial reviews to track performance")}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FinancialDashboard;
