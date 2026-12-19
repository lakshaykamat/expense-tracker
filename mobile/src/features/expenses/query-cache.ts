import type { useSWRConfig } from 'swr';

import type { Budget, BudgetAnalysis } from '@/features/budgets/types';
import { getOutboxCount } from '@/lib/storage/outbox';
import { listCacheKeys, readCacheEntry, writeCache } from '@/lib/storage/cache';
import type { CachedResult } from './api';
import type { Expense } from './types';
import { expenseQueryKeys } from './queryKeys';
import { getAnalysis } from './api';

type Mutate = ReturnType<typeof useSWRConfig>['mutate'];

export async function hydrateSWRFromSQLite(mutate: Mutate, userId: string, onlyMonths?: readonly string[]): Promise<void> {
  const cacheKeys = await listCacheKeys();
  const months = onlyMonths ?? [...new Set(cacheKeys.flatMap((key) => {
    const match = /^(?:expenses|budget|analysis):(\d{4}-\d{2})$/.exec(key);
    return match ? [match[1]] : [];
  }))];
  const pendingCount = await getOutboxCount();

  for (const month of months) {
    const [expenses, budget, analysis] = await Promise.all([
      readCacheEntry<Expense[]>(`expenses:${month}`),
      readCacheEntry<{ budget: Budget | null }>(`budget:${month}`),
      readCacheEntry<BudgetAnalysis | null>(`analysis:${month}`),
    ]);

    if (expenses) {
      const result: CachedResult<Expense[]> = { value: expenses.value, pendingCount };
      await mutate(expenseQueryKeys.expenses(userId, month), result, { revalidate: false });
    }
    if (budget) {
      const value = budget.value.budget && expenses
        ? { ...budget.value.budget, spentAmount: expenses.value.reduce((sum, expense) => sum + expense.amount, 0) }
        : budget.value.budget;
      if (value !== budget.value.budget) await writeCache(`budget:${month}`, { budget: value });
      const result: CachedResult<Budget | null> = { value, pendingCount };
      await mutate(expenseQueryKeys.budget(userId, month), result, { revalidate: false });
    }
    if (analysis || (expenses && budget)) {
      const result = analysis
        ? { value: analysis.value }
        : await getAnalysis(month);
      await mutate(expenseQueryKeys.analysis(userId, month), result, { revalidate: false });
    }
  }
}
