import { useCallback, useEffect, useMemo } from 'react';
import useSWR, { useSWRConfig } from 'swr';

import type { Budget, BudgetAnalysis, EssentialItem } from '@/features/budgets/types';
import { apiClient } from '@/lib/api/client';
import { getOutboxCount, getBudget, getAnalysis, listExpenses, saveBudget, saveExpense, deleteExpense, importExpenses } from './api';
import { deleteCache, readCache } from '@/lib/storage/cache';
import type { CachedResult } from './api';
import type { Expense, ExpenseInput } from './types';
import { expenseQueryKeys, isUserQuery } from './queryKeys';

function useSqliteFallback<T>(
  key: readonly unknown[] | null,
  cacheKey: string | null,
  read: () => Promise<T | null>,
) {
  const { mutate } = useSWRConfig();
  useEffect(() => {
    if (!key || !cacheKey) return;
    let active = true;
    void read().then(async (cached) => {
      if (!active || cached === null) return;
      await mutate(key, (current: T | undefined) => current ?? cached, { revalidate: false });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [cacheKey, key, mutate, read]);
}

export function useExpenses(userId: string | null, month: string) {
  const key = useMemo(() => userId ? expenseQueryKeys.expenses(userId, month) : null, [month, userId]);
  const cacheKey = `expenses:${month}`;
  const readFallback = useCallback(async () => {
    const value = await readCache<Expense[]>(cacheKey);
    if (value === null) return null;
    return { value, isOffline: true, pendingCount: await getOutboxCount() } satisfies CachedResult<Expense[]>;
  }, [cacheKey]);
  useSqliteFallback(key, key ? cacheKey : null, readFallback);
  const query = useSWR(key, () => listExpenses(month), { keepPreviousData: false });
  return { ...query, isOffline: query.data?.isOffline ?? false, pendingCount: query.data?.pendingCount ?? 0 };
}

export function useBudget(userId: string | null, month: string) {
  const key = useMemo(() => userId ? expenseQueryKeys.budget(userId, month) : null, [month, userId]);
  const cacheKey = `budget:${month}`;
  const readFallback = useCallback(async () => {
    const cached = await readCache<{ budget: Budget | null }>(cacheKey);
    if (cached === null) return null;
    return { value: cached.budget, isOffline: true, pendingCount: await getOutboxCount() } satisfies CachedResult<Budget | null>;
  }, [cacheKey]);
  useSqliteFallback(key, key ? cacheKey : null, readFallback);
  const query = useSWR(key, () => getBudget(month), { keepPreviousData: false });
  return { ...query, isOffline: query.data?.isOffline ?? false, pendingCount: query.data?.pendingCount ?? 0 };
}

export function useAnalysis(userId: string | null, month: string) {
  const key = useMemo(() => userId ? expenseQueryKeys.analysis(userId, month) : null, [month, userId]);
  const cacheKey = `analysis:${month}`;
  const readFallback = useCallback(async () => {
    const value = await readCache<BudgetAnalysis | null>(cacheKey);
    return value === null ? null : { value, isOffline: true };
  }, [cacheKey]);
  useSqliteFallback(key, key ? cacheKey : null, readFallback);
  const query = useSWR(key, () => getAnalysis(month), { keepPreviousData: false });
  return { ...query, isOffline: query.data?.isOffline ?? false };
}

export function useExpense(userId: string | null, id: string | null) {
  const key = useMemo(() => userId && id ? expenseQueryKeys.expense(userId, id) : null, [id, userId]);
  return useSWR(key, () => apiClient.get<Expense>(`/expenses/${encodeURIComponent(id!)}`));
}

export function useExpenseActions(userId: string) {
  const { mutate } = useSWRConfig();
  const invalidateExpenses = useCallback(async () => {
    await mutate((key) => isUserQuery(key, userId, 'expenses'));
    await mutate((key) => isUserQuery(key, userId, 'expense'));
    await mutate((key) => isUserQuery(key, userId, 'budget'));
    await mutate((key) => isUserQuery(key, userId, 'analysis'));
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
        if (!current) return current;
        return {
          ...current,
          value: current.value.filter((expense) => expense._id !== id),
          pendingCount: await getOutboxCount(),
        };
      },
      {
        optimisticData: (current: CachedResult<Expense[]> | undefined) => current
          ? { ...current, value: current.value.filter((expense) => expense._id !== id) }
          : current,
        rollbackOnError: true,
        revalidate: false,
      },
    );
    await invalidateExpenses();
    return queuedForSync;
  }, [invalidateExpenses, mutate, userId]);

  const importMany = useCallback(async (expenses: ExpenseInput[]) => {
    await importExpenses(expenses);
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
    await mutate(expenseQueryKeys.budget(userId, month));
    await mutate(expenseQueryKeys.analysis(userId, month));
  }, [mutate, userId]);

  const save = useCallback(async (month: string, items: EssentialItem[], id?: string) => {
    const result = await saveBudget(month, items, id);
    await invalidate(month);
    return result;
  }, [invalidate]);

  const remove = useCallback(async (month: string, id: string) => {
    await apiClient.delete(`/budgets/${encodeURIComponent(id)}`);
    await deleteCache(`budget:${month}`);
    await mutate(expenseQueryKeys.budget(userId, month), {
      value: null,
      isOffline: false,
      pendingCount: 0,
    } satisfies CachedResult<Budget | null>, { revalidate: false });
    await invalidate(month);
  }, [invalidate, mutate, userId]);

  return useMemo(() => ({ save, remove, invalidate }), [invalidate, remove, save]);
}

export { expenseQueryKeys };
