import MonthlySpendingWidget from '@/widgets/MonthlySpendingWidget';
import type { Expense } from '@/features/expenses/types';
import { currentUtcMonth, formatCurrency, formatMonth } from '@/lib/format';
import { initialMonthlySpendingWidgetProps } from '@/widgets/types';

export function updateMonthlySpendingWidget(
  expenses: readonly Expense[],
  month = currentUtcMonth(),
): void {
  const total = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  MonthlySpendingWidget.updateSnapshot({
    amount: formatCurrency(total),
    period: formatMonth(month),
  });
}

export function clearMonthlySpendingWidget(): void {
  MonthlySpendingWidget.updateSnapshot({
    ...initialMonthlySpendingWidgetProps,
    amount: '—',
    period: 'Sign in to see your total',
  });
}
