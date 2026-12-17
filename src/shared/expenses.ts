// Expense categories for a livestock farm and its supply shop. Shared by the
// main process (validation, reports) and the Expenses screen. The id is what is
// stored; the label is English screen text (translated with tr()).
//
// To add a category, add a line here (and its Burmese in i18n/my.ts). Stock
// bought for resale is not an expense: record it as a purchase order.

export const EXPENSE_CATEGORIES = [
  { id: 'SALARY', label: 'Salaries & wages' },
  { id: 'DAILY_LABOR', label: 'Daily labour' },
  { id: 'RENT', label: 'Rent' },
  { id: 'UTILITIES', label: 'Electricity & water' },
  { id: 'FUEL_TRANSPORT', label: 'Fuel & transport' },
  { id: 'REPAIRS', label: 'Repairs & maintenance' },
  { id: 'VET_SERVICES', label: 'Vet services & vaccination' },
  { id: 'FARM_SUPPLIES', label: 'Farm use supplies' },
  { id: 'PHONE_INTERNET', label: 'Phone & internet' },
  { id: 'TAX_LICENSE', label: 'Taxes & licences' },
  { id: 'OFFICE', label: 'Shop & office supplies' },
  { id: 'MEALS', label: 'Meals & hospitality' },
  { id: 'BANK_FEES', label: 'Bank fees' },
  { id: 'OTHER', label: 'Other' },
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]['id'];

export const EXPENSE_PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'DIGITAL', 'CHECK'] as const;

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return EXPENSE_CATEGORIES.some((c) => c.id === value);
}

export function expenseCategoryLabel(id: string): string {
  return EXPENSE_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

/** Wages count as salaries in the financial dashboard; the rest is operating cost. */
export function isSalaryCategory(id: string): boolean {
  return id === 'SALARY' || id === 'DAILY_LABOR';
}
