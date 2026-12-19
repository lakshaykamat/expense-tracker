import { useCallback, useMemo } from 'react';
import useSWR, { useSWRConfig } from 'swr';

import type { EssentialItem } from '@/features/budgets/types';
import { getOutboxCount, getBudget, getAnalysis, getExpense, listExpenses, saveBudget, saveExpense, deleteExpense, deleteBudget, importExpenses, refreshCachedData } from './api';
import type { CachedResult } from './api';
import type { Expense, ExpenseInput } from './types';
import { expenseQueryKeys } from './queryKeys';
import { hydrateSWRFromSQLite } from './query-cache';

export function useExpenses(userId: string | null, month: string) {
  const key = useMemo(() => userId ? expenseQueryKeys.expenses(userId, month) : null, [month, userId]);
  const query = useSWR(key, () => listExpenses(month), { keepPreviousData: false });
  return { ...query, pendingCount: query.data?.pendingCount ?? 0 };
}

export function useBudget(userId: string | null, month: string) {
  const key = useMemo(() => userId ? expenseQueryKeys.budget(userId, month) : null, [month, userId]);
  const query = useSWR(key, () => getBudget(month), { keepPreviousData: false });
  return { ...query, pendingCount: query.data?.pendingCount ?? 0 };
}

export function useAnalysis(userId: string | null, month: string) {
  const key = useMemo(() => userId ? expenseQueryKeys.analysis(userId, month) : null, [month, userId]);
  const query = useSWR(key, () => getAnalysis(month), { keepPreviousData: false });
  return query;
}

export function useExpense(userId: string | null, id: string | null) {
  const key = useMemo(() => userId && id ? expenseQueryKeys.expense(userId, id) : null, [id, userId]);
  return useSWR(key, () => getExpense(id!));
}

export function useExpenseActions(userId: string) {
  const { mutate } = useSWRConfig();
  const invalidateExpenses = useCallback(async () => {
    await hydrateSWRFromSQLite(mutate, userId);
  }, [mutate, userId]);

  const save = useCallback(async (input: ExpenseInput, id?: string, stableMutationId?: string) => {
    const result = await saveExpense(input, id, stableMutationId);
    await invalidateExpenses();
    return result;
  }, [invalidateExpenses]);

  const remove = useCallback(async (id: string, month: string) => {
    const key = expenseQueryKeys.expenses(userId, month);
    let queuedForSync = false;
    await mutate(
      key,
      async (current: CachedResult<Expense[]> | undefined) => {
        queuedForSync = await deleteExpense(id, month);
        if (!current) {
          return {
            value: [],
            pendingCount: await getOutboxCount(),
          } satisfies CachedResult<Expense[]>;
        }
        return {
          ...current,
          value: current.value.filter((expense) => expense._id !== id),
          pendingCount: await getOutboxCount(),
        };
      },
      {
        optimisticData: (current: CachedResult<Expense[]> | undefined) => current
          ? { ...current, value: current.value.filter((expense) => expense._id !== id) }
          : { value: [], pendingCount: 0 },
        rollbackOnError: true,
        revalidate: false,
      },
    );
    await invalidateExpenses();
    return queuedForSync;
  }, [invalidateExpenses, mutate, userId]);

  const importMany = useCallback(async (expenses: ExpenseInput[]) => {
    await importExpenses(expenses);
    await refreshCachedData(true);
    await invalidateExpenses();
  }, [invalidateExpenses]);

  return useMemo(
    () => ({ save, remove, importMany, invalidate: invalidateExpenses }),
    [importMany, invalidateExpenses, remove, save],
  );
}

export function useBudgetActions(userId: string) {
  const { mutate } = useSWRConfig();
  const invalidate = useCallback(async (month: string) => {
    await hydrateSWRFromSQLite(mutate, userId, [month]);
  }, [mutate, userId]);

  const save = useCallback(async (month: string, items: EssentialItem[], id?: string) => {
    const result = await saveBudget(month, items, id);
    await invalidate(month);
    return result;
  }, [invalidate]);

  const remove = useCallback(async (month: string, id: string) => {
    await deleteBudget(month, id);
    await invalidate(month);
  }, [invalidate]);

  return useMemo(() => ({ save, remove, invalidate }), [invalidate, remove, save]);
}

export { expenseQueryKeys };
