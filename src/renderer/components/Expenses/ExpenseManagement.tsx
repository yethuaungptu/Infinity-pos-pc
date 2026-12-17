import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PlusIcon,
  PencilSquareIcon,
  XCircleIcon,
  ArrowDownTrayIcon,
  MagnifyingGlassIcon,
  BanknotesIcon,
  CalendarDaysIcon,
  ChartPieIcon,
  ReceiptPercentIcon,
} from '@heroicons/react/24/outline';
import { tr } from '../../i18n';
import { errorMessage } from '../../utils/errors';
import PdfExportButton from '../PdfExportButton';
import { PdfReport, money, dateText } from '../../utils/pdf';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  expenseCategoryLabel,
} from '../../../shared/expenses';

interface Expense {
  id: string;
  expenseDate: string;
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  paidTo?: string | null;
  referenceNumber?: string | null;
  notes?: string | null;
  staffId: string;
  staff?: { firstName: string; lastName: string } | null;
  voided: boolean;
  voidReason?: string | null;
  createdAt: string;
}

interface Props {
  currentUser: { id: string; role: string };
}

type Period = 'today' | 'week' | 'month' | 'lastMonth' | 'custom';

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function periodRange(period: Period): { from: string; to: string } {
  const now = new Date();
  const today = ymd(now);
  if (period === 'today') return { from: today, to: today };
  if (period === 'week') {
    const start = new Date(now);
    start.setDate(now.getDate() - 6);
    return { from: ymd(start), to: today };
  }
  if (period === 'lastMonth') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: ymd(start), to: ymd(end) };
  }
  return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
}

const fmt = (n: number) => Math.round(n || 0).toLocaleString();

const METHOD_LABELS: Record<string, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank Transfer',
  DIGITAL: 'Digital Payment',
  CHECK: 'Check',
};

const emptyForm = () => ({
  id: '',
  expenseDate: ymd(new Date()),
  category: 'UTILITIES',
  description: '',
  amount: '',
  paymentMethod: 'CASH',
  paidTo: '',
  referenceNumber: '',
  notes: '',
});

const ExpenseManagement: React.FC<Props> = ({ currentUser }) => {
  const [period, setPeriod] = useState<Period>('month');
  const [range, setRange] = useState(periodRange('month'));
  const [category, setCategory] = useState('');
  const [method, setMethod] = useState('');
  const [search, setSearch] = useState('');
  const [showVoided, setShowVoided] = useState(false);

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [form, setForm] = useState(emptyForm());
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [voiding, setVoiding] = useState<Expense | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const isManager = ['ADMIN', 'MANAGER'].includes(String(currentUser.role).toUpperCase());
  const canChange = (e: Expense) =>
    !e.voided &&
    (isManager ||
      (e.staffId === currentUser.id && ymd(new Date(e.createdAt)) === ymd(new Date())));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const filter = {
        from: range.from,
        to: range.to,
        category: category || undefined,
        paymentMethod: method || undefined,
        search: search.trim() || undefined,
        includeVoided: showVoided,
      };
      const [rows, sum] = await Promise.all([
        window.api.getExpenses(filter),
        window.api.getExpenseSummary({ from: range.from, to: range.to }),
      ]);
      setExpenses(rows || []);
      setSummary(sum);
    } catch (e) {
      setMessage({ ok: false, text: errorMessage(e, tr("Could not load expenses.")) });
    } finally {
      setLoading(false);
    }
  }, [range, category, method, search, showVoided]);

  useEffect(() => {
    const t = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  const choosePeriod = (p: Period) => {
    setPeriod(p);
    if (p !== 'custom') setRange(periodRange(p));
  };

  const shownTotal = useMemo(
    () => expenses.filter((e) => !e.voided).reduce((s, e) => s + e.amount, 0),
    [expenses],
  );

  const categoryRows = useMemo(() => {
    const by = summary?.byCategory || {};
    const total = summary?.total || 0;
    return Object.entries<number>(by)
      .sort((a, b) => b[1] - a[1])
      .map(([id, amount]) => ({ id, amount, percent: total ? (amount / total) * 100 : 0 }));
  }, [summary]);

  const openNew = () => {
    setForm(emptyForm());
    setFormError('');
    setShowForm(true);
  };

  const openEdit = (e: Expense) => {
    setForm({
      id: e.id,
      expenseDate: ymd(new Date(e.expenseDate)),
      category: e.category,
      description: e.description,
      amount: String(e.amount),
      paymentMethod: e.paymentMethod,
      paidTo: e.paidTo || '',
      referenceNumber: e.referenceNumber || '',
      notes: e.notes || '',
    });
    setFormError('');
    setShowForm(true);
  };

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const data = { ...form, amount: Number(form.amount) };
      if (form.id) {
        await window.api.updateExpense(data);
        setMessage({ ok: true, text: tr("Expense updated.") });
      } else {
        await window.api.createExpense(data);
        setMessage({ ok: true, text: tr("Expense recorded.") });
      }
      setShowForm(false);
      await load();
    } catch (e) {
      setFormError(errorMessage(e, tr("Could not save the expense.")));
    } finally {
      setSaving(false);
    }
  };

  const confirmVoid = async () => {
    if (!voiding) return;
    try {
      await window.api.voidExpense({ id: voiding.id, reason: voidReason });
      setMessage({ ok: true, text: tr("Expense voided.") });
      setVoiding(null);
      setVoidReason('');
      await load();
    } catch (e) {
      setMessage({ ok: false, text: errorMessage(e, tr("Could not void the expense.")) });
    }
  };

  const exportCsv = () => {
    const header = ['Date', 'Category', 'Description', 'Paid to', 'Reference', 'Payment method', 'Amount (MMK)', 'Recorded by', 'Status', 'Void reason', 'Notes'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = expenses.map((e) => [
      new Date(e.expenseDate).toLocaleDateString(),
      expenseCategoryLabel(e.category),
      e.description,
      e.paidTo,
      e.referenceNumber,
      METHOD_LABELS[e.paymentMethod] || e.paymentMethod,
      Math.round(e.amount),
      e.staff ? `${e.staff.firstName} ${e.staff.lastName}`.trim() : '',
      e.voided ? 'Voided' : 'OK',
      e.voidReason,
      e.notes,
    ]);
    const csv = [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `expenses_${range.from}_${range.to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const buildPdf = (): PdfReport => {
    const filters = [
      category && tr(expenseCategoryLabel(category)),
      method && tr(METHOD_LABELS[method]),
      search.trim() && `"${search.trim()}"`,
    ].filter(Boolean);
    const live = expenses.filter((e) => !e.voided);
    return {
      title: tr("Expense Report"),
      subtitle: `${dateText(range.from)} – ${dateText(range.to)}${filters.length ? ` · ${filters.join(' · ')}` : ''}`,
      filename: `expenses_${range.from}_${range.to}`,
      summary: [
        { label: tr("Total"), value: money(shownTotal) },
        { label: tr("Expenses"), value: String(live.length) },
        ...Object.entries(
          live.reduce<Record<string, number>>((acc, e) => {
            acc[e.paymentMethod] = (acc[e.paymentMethod] || 0) + e.amount;
            return acc;
          }, {}),
        ).map(([m, amount]) => ({ label: tr(METHOD_LABELS[m] || m), value: money(amount) })),
      ],
      sections: [
        {
          title: tr("By category"),
          columns: [
            { label: tr("Category") },
            { label: tr("Amount"), align: 'right' },
            { label: '%', align: 'right' },
          ],
          rows: Object.entries(
            live.reduce<Record<string, number>>((acc, e) => {
              acc[e.category] = (acc[e.category] || 0) + e.amount;
              return acc;
            }, {}),
          )
            .sort((a, b) => b[1] - a[1])
            .map(([id, amount]) => [
              tr(expenseCategoryLabel(id)),
              money(amount),
              shownTotal ? `${((amount / shownTotal) * 100).toFixed(1)}%` : '',
            ]),
          footer: [tr("Total"), money(shownTotal), shownTotal ? '100%' : ''],
        },
        {
          title: tr("Expenses"),
          columns: [
            { label: tr("Date") },
            { label: tr("Category") },
            { label: tr("Description") },
            { label: tr("Paid to") },
            { label: tr("Payment") },
            { label: tr("Amount"), align: 'right' },
          ],
          rows: expenses.map((e) => [
            dateText(e.expenseDate),
            tr(expenseCategoryLabel(e.category)),
            [e.description, e.referenceNumber && `#${e.referenceNumber}`, e.voided && `(${tr("Voided")}${e.voidReason ? `: ${e.voidReason}` : ''})`]
              .filter(Boolean)
              .join(' '),
            e.paidTo || '',
            tr(METHOD_LABELS[e.paymentMethod] || e.paymentMethod),
            e.voided ? `(${money(e.amount)})` : money(e.amount),
          ]),
          footer: ['', '', '', '', tr("Total"), money(shownTotal)],
          note: showVoided ? tr("Voided expenses are shown in brackets and not counted in the totals.") : undefined,
        },
      ],
    };
  };

  const periods: { id: Period; label: string }[] = [
    { id: 'today', label: tr("Today") },
    { id: 'week', label: tr("Last 7 days") },
    { id: 'month', label: tr("This month") },
    { id: 'lastMonth', label: tr("Last month") },
    { id: 'custom', label: tr("Custom") },
  ];

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{tr("Expenses")}</h1>
          <p className="text-gray-600">
            {tr("Record money spent on the farm and shop: wages, rent, electricity, fuel, repairs, vet services...")}
          </p>
        </div>
        <div className="flex gap-2 shrink-0 whitespace-nowrap">
          <button
            onClick={exportCsv}
            disabled={!expenses.length}
            className="flex items-center px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            <ArrowDownTrayIcon className="w-5 h-5 mr-2" />
            {tr("Export CSV")}
          </button>
          <PdfExportButton build={buildPdf} disabled={!expenses.length} />
          <button
            onClick={openNew}
            className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            <PlusIcon className="w-5 h-5 mr-2" />
            {tr("Add Expense")}
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`p-3 rounded-lg text-sm flex justify-between ${
            message.ok ? 'bg-green-50 text-green-800 border border-green-200' : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)} className="ml-4 font-semibold">
            ×
          </button>
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          { icon: BanknotesIcon, color: 'text-red-600 bg-red-50', label: tr("Spent today"), value: `${fmt(summary?.today)} MMK` },
          { icon: CalendarDaysIcon, color: 'text-orange-600 bg-orange-50', label: tr("Spent this month"), value: `${fmt(summary?.thisMonth)} MMK` },
          {
            icon: ReceiptPercentIcon,
            color: 'text-blue-600 bg-blue-50',
            label: tr("Selected period"),
            value: `${fmt(summary?.total)} MMK`,
            sub: tr("{0} expenses", { 0: summary?.count ?? 0 }),
          },
          {
            icon: ChartPieIcon,
            color: 'text-purple-600 bg-purple-50',
            label: tr("Biggest category"),
            value: categoryRows[0] ? tr(expenseCategoryLabel(categoryRows[0].id)) : '—',
            sub: categoryRows[0] ? `${fmt(categoryRows[0].amount)} MMK` : undefined,
          },
        ].map((card) => (
          <div key={card.label} className="bg-white rounded-lg shadow p-5 flex items-start">
            <div className={`p-2 rounded-lg mr-3 ${card.color}`}>
              <card.icon className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-gray-600">{card.label}</p>
              <p className="text-xl font-bold text-gray-900 break-words">{card.value}</p>
              {card.sub && <p className="text-xs text-gray-500">{card.sub}</p>}
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg shadow p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {periods.map((p) => (
            <button
              key={p.id}
              onClick={() => choosePeriod(p.id)}
              className={`px-3 py-1.5 rounded-lg text-sm border ${
                period === p.id ? 'bg-blue-600 text-white border-blue-600' : 'border-gray-300 text-gray-700 hover:bg-gray-50'
              }`}
            >
              {p.label}
            </button>
          ))}
          <div className="flex items-center gap-2 ml-auto text-sm">
            <input
              type="date"
              value={range.from}
              max={range.to}
              onChange={(e) => {
                setPeriod('custom');
                setRange((r) => ({ ...r, from: e.target.value }));
              }}
              className="px-2 py-1.5 border border-gray-300 rounded-lg"
            />
            <span className="text-gray-500">–</span>
            <input
              type="date"
              value={range.to}
              min={range.from}
              onChange={(e) => {
                setPeriod('custom');
                setRange((r) => ({ ...r, to: e.target.value }));
              }}
              className="px-2 py-1.5 border border-gray-300 rounded-lg"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="relative col-span-2">
            <MagnifyingGlassIcon className="w-5 h-5 text-gray-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr("Search description, paid to, reference...")}
              className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg">
            <option value="">{tr("All Categories")}</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {tr(c.label)}
              </option>
            ))}
          </select>
          <select value={method} onChange={(e) => setMethod(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg">
            <option value="">{tr("All Payment Methods")}</option>
            {EXPENSE_PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {tr(METHOD_LABELS[m])}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center text-sm text-gray-600">
          <input type="checkbox" checked={showVoided} onChange={(e) => setShowVoided(e.target.checked)} className="mr-2" />
          {tr("Show voided expenses")}
        </label>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* List */}
        <div className="xl:col-span-2 bg-white rounded-lg shadow overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 flex justify-between text-sm">
            <span className="text-gray-600">{tr("{0} expenses", { 0: expenses.filter((e) => !e.voided).length })}</span>
            <span className="font-semibold text-gray-900">
              {tr("Total")}: {fmt(shownTotal)} MMK
            </span>
          </div>
          {loading ? (
            <div className="p-10 text-center text-gray-500">{tr("Loading...")}</div>
          ) : expenses.length === 0 ? (
            <div className="p-10 text-center text-gray-500">
              <BanknotesIcon className="w-10 h-10 mx-auto mb-2 text-gray-300" />
              {tr("No expenses for this period.")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-2 text-left font-medium text-gray-500">{tr("Date")}</th>
                    <th className="px-4 py-2 text-left font-medium text-gray-500">{tr("Expense")}</th>
                    <th className="px-4 py-2 text-left font-medium text-gray-500">{tr("Payment")}</th>
                    <th className="px-4 py-2 text-right font-medium text-gray-500">{tr("Amount")}</th>
                    <th className="px-4 py-2 text-right font-medium text-gray-500">{tr("Actions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {expenses.map((e) => (
                    <tr key={e.id} className={e.voided ? 'bg-gray-50 text-gray-400' : 'hover:bg-gray-50'}>
                      <td className="px-4 py-3 whitespace-nowrap align-top">
                        {new Date(e.expenseDate).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className={`font-medium ${e.voided ? 'line-through' : 'text-gray-900'}`}>{e.description}</div>
                        <div className="text-xs text-gray-500">
                          <span className="inline-block px-2 py-0.5 mr-1 rounded-full bg-gray-100 text-gray-700">
                            {tr(expenseCategoryLabel(e.category))}
                          </span>
                          {e.paidTo && <span>{tr("Paid to {0}", { 0: e.paidTo })} · </span>}
                          {e.referenceNumber && <span>#{e.referenceNumber} · </span>}
                          {e.staff && <span>{tr("by {0}", { 0: `${e.staff.firstName} ${e.staff.lastName}`.trim() })}</span>}
                        </div>
                        {e.notes && <div className="text-xs text-gray-500 mt-0.5">{e.notes}</div>}
                        {e.voided && (
                          <div className="text-xs text-red-600 mt-0.5">
                            {tr("Voided")}
                            {e.voidReason ? `: ${e.voidReason}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap align-top">{tr(METHOD_LABELS[e.paymentMethod] || e.paymentMethod)}</td>
                      <td className={`px-4 py-3 text-right whitespace-nowrap align-top font-semibold ${e.voided ? 'line-through' : 'text-gray-900'}`}>
                        {fmt(e.amount)} MMK
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap align-top">
                        {canChange(e) && (
                          <>
                            <button onClick={() => openEdit(e)} title={tr("Edit")} className="p-1 text-blue-600 hover:text-blue-800">
                              <PencilSquareIcon className="w-5 h-5" />
                            </button>
                            <button
                              onClick={() => {
                                setVoiding(e);
                                setVoidReason('');
                              }}
                              title={tr("Void")}
                              className="p-1 text-red-600 hover:text-red-800"
                            >
                              <XCircleIcon className="w-5 h-5" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* By category */}
        <div className="bg-white rounded-lg shadow p-4">
          <h3 className="font-medium text-gray-900 mb-3">{tr("By category")}</h3>
          {categoryRows.length === 0 ? (
            <p className="text-sm text-gray-500">{tr("No expenses for this period.")}</p>
          ) : (
            <div className="space-y-3">
              {categoryRows.map((row) => (
                <button
                  key={row.id}
                  onClick={() => setCategory(category === row.id ? '' : row.id)}
                  className={`w-full text-left ${category === row.id ? 'opacity-100' : 'opacity-90 hover:opacity-100'}`}
                >
                  <div className="flex justify-between text-sm">
                    <span className={category === row.id ? 'font-semibold text-blue-700' : 'text-gray-700'}>
                      {tr(expenseCategoryLabel(row.id))}
                    </span>
                    <span className="text-gray-900">{fmt(row.amount)}</span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded mt-1">
                    <div className="h-2 bg-blue-500 rounded" style={{ width: `${Math.max(2, row.percent)}%` }} />
                  </div>
                </button>
              ))}
              <div className="pt-2 border-t border-gray-200 flex justify-between text-sm font-semibold">
                <span>{tr("Total")}</span>
                <span>{fmt(summary?.total)} MMK</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add / edit */}
      {showForm && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50 flex items-start justify-center pt-16">
          <form onSubmit={save} className="bg-white rounded-lg shadow-xl w-full max-w-lg p-6 space-y-4">
            <h3 className="text-lg font-semibold text-gray-900">{form.id ? tr("Edit Expense") : tr("Add Expense")}</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{tr("Date *")}</label>
                <input
                  type="date"
                  required
                  value={form.expenseDate}
                  max={ymd(new Date())}
                  onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{tr("Category *")}</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {tr(c.label)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{tr("Description *")}</label>
              <input
                required
                maxLength={200}
                autoFocus
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder={tr("e.g. Electricity bill for December")}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{tr("Amount (MMK) *")}</label>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{tr("Payment Method *")}</label>
                <select
                  value={form.paymentMethod}
                  onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                >
                  {EXPENSE_PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {tr(METHOD_LABELS[m])}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {form.paymentMethod === 'CASH' && (
              <p className="text-xs text-gray-500 -mt-2">{tr("Cash expenses are taken out of the expected cash in the daily report.")}</p>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{tr("Paid to")}</label>
                <input
                  maxLength={120}
                  value={form.paidTo}
                  onChange={(e) => setForm({ ...form, paidTo: e.target.value })}
                  placeholder={tr("Person or company")}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{tr("Bill / voucher no.")}</label>
                <input
                  maxLength={60}
                  value={form.referenceNumber}
                  onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{tr("Notes")}</label>
              <textarea
                rows={2}
                maxLength={500}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            {formError && <p className="text-sm text-red-600">{formError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50">
                {tr("Cancel")}
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
                {saving ? tr("Saving...") : tr("Save Expense")}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Void */}
      {voiding && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 h-full w-full z-50 flex items-start justify-center pt-24">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-semibold text-gray-900">{tr("Void this expense?")}</h3>
            <p className="text-sm text-gray-700">
              {voiding.description} — <b>{fmt(voiding.amount)} MMK</b>
            </p>
            <p className="text-xs text-gray-500">
              {tr("A voided expense stays in the list for the record but is no longer counted in totals and reports.")}
            </p>
            <textarea
              rows={2}
              autoFocus
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder={tr("Reason (required), e.g. entered twice")}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setVoiding(null)} className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50">
                {tr("Cancel")}
              </button>
              <button
                onClick={confirmVoid}
                disabled={!voidReason.trim()}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50"
              >
                {tr("Void Expense")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExpenseManagement;
