import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { deleteCache, getDatabase, listCacheKeys, readCache, readCacheEntry, writeCache } from '@/lib/storage/cache';
import {
  discardLocalExpenseMutations,
  enqueueMutation,
  getOutboxCount,
  markOutboxRetry,
  listOutbox,
  removeOutboxMutation,
  replaceOutboxTarget,
} from '@/lib/storage/outbox';
import type { Budget, BudgetAnalysis, EssentialItem } from '@/features/budgets/types';
import type { Expense, ExpenseInput } from './types';
import { buildLocalAnalysis } from './local-analysis';

export interface CachedResult<T> {
  value: T;
  pendingCount: number;
}

function isRetryable(error: unknown): boolean {
  return error instanceof ApiError && (
    error.statusCode === undefined || error.statusCode === 408 || error.statusCode === 429 || error.statusCode >= 500
  );
}

function localId() {
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function mutationId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 18)}`;
}

function sameEssentialItems(left: EssentialItem[], right: EssentialItem[]): boolean {
  const normalize = (items: EssentialItem[]) => items
    .map(({ name, amount }) => ({ name: name.trim(), ...(amount === undefined ? {} : { amount }) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}

async function updateCachedExpenses(update: (expenses: Expense[]) => Expense[]): Promise<void> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ cache_key: string; value: string }>("SELECT cache_key, value FROM cache WHERE cache_key LIKE 'expenses:%'");
  for (const row of rows) {
    try {
      const expenses = JSON.parse(row.value) as Expense[];
      const updated = update(expenses);
      await writeCache(row.cache_key, updated);
      if (JSON.stringify(updated) !== JSON.stringify(expenses)) {
        await deleteCache(`analysis:${row.cache_key.slice('expenses:'.length)}`);
      }
    } catch { /* A stale cache entry can be refreshed from the API. */ }
  }
}

async function putExpenseInCache(expense: Expense): Promise<void> {
  const key = `expenses:${expense.date.slice(0, 7)}`;
  const current = (await readCache<Expense[]>(key)) ?? [];
  const next = [expense, ...current.filter((item) => item._id !== expense._id)]
    .sort((a, b) => b.date.localeCompare(a.date));
  await writeCache(key, next);
  await deleteCache(`analysis:${expense.date.slice(0, 7)}`);
}

async function replaceCachedExpense(id: string, expense: Expense): Promise<void> {
  await updateCachedExpenses((expenses) => expenses.filter((item) => item._id !== id && item._id !== expense._id));
  await putExpenseInCache(expense);
}

let syncPromise: Promise<number> | null = null;
export function syncOutbox(): Promise<number> {
  if (syncPromise) return syncPromise;
  syncPromise = processOutbox().finally(() => { syncPromise = null; });
  return syncPromise;
}

async function processOutbox(): Promise<number> {
  for (const mutation of await listOutbox()) {
    if (mutation.nextAttemptAt > Date.now()) break;
    try {
      if (mutation.kind === 'create') {
        const expense = await apiClient.post<Expense>('/expenses', mutation.payload);
        await replaceCachedExpense(mutation.localId, expense);
        await deleteCache(`analysis:${expense.date.slice(0, 7)}`);
        await replaceOutboxTarget(mutation.localId, expense._id);
      } else if (mutation.kind === 'update') {
        const updated = await apiClient.patch<Expense>(`/expenses/${encodeURIComponent(mutation.targetId)}`, mutation.payload);
        await replaceCachedExpense(mutation.targetId, updated);
        await deleteCache(`analysis:${updated.date.slice(0, 7)}`);
      } else if (mutation.kind === 'delete') {
        try { await apiClient.delete(`/expenses/${encodeURIComponent(mutation.targetId)}`); }
        catch (error) { if (!(error instanceof ApiError && error.statusCode === 404)) throw error; }
        await deleteCache(`analysis:${mutation.month}`);
      } else if (mutation.kind === 'budget-save') {
        try {
          const path = mutation.budgetId
            ? `/budgets/${encodeURIComponent(mutation.budgetId)}`
            : '/budgets';
          if (mutation.budgetId) await apiClient.patch(path, mutation.payload);
          else await apiClient.post(path, mutation.payload);
        } catch (error) {
          if (mutation.budgetId || !(error instanceof ApiError && (error.statusCode === 400 || error.statusCode === 409))) throw error;
          const existing = await apiClient.get<Budget | null>(`/budgets/month/${encodeURIComponent(mutation.month)}`);
          const desired = mutation.payload.essentialItems as EssentialItem[];
          const same = sameEssentialItems(existing?.essentialItems ?? [], desired ?? []);
          if (!existing || !same) throw error;
        }
        const budget = await apiClient.get<Budget | null>(`/budgets/month/${encodeURIComponent(mutation.month)}`);
        await writeCache(`budget:${mutation.month}`, { budget });
        await deleteCache(`analysis:${mutation.month}`);
      } else if (mutation.kind === 'budget-delete') {
        if (mutation.budgetId) {
          try { await apiClient.delete(`/budgets/${encodeURIComponent(mutation.budgetId)}`); }
          catch (error) { if (!(error instanceof ApiError && error.statusCode === 404)) throw error; }
        }
        await writeCache(`budget:${mutation.month}`, { budget: null });
        await deleteCache(`analysis:${mutation.month}`);
      }
      await removeOutboxMutation(mutation.id);
    } catch {
      await markOutboxRetry(mutation.id).catch(() => undefined);
      break;
    }
  }
  return getOutboxCount();
}

export async function listExpenses(month: string): Promise<CachedResult<Expense[]>> {
  const key = `expenses:${month}`;
  const pendingCount = await getOutboxCount();
  const cached = await readCacheEntry<Expense[]>(key);
  if (cached) return { value: cached.value, pendingCount };
  try {
    const expenses = await apiClient.get<Expense[]>(`/expenses?month=${encodeURIComponent(month)}`);
    await writeCache(key, expenses);
    return { value: expenses, pendingCount };
  } catch (error) {
    const fallback = await readCacheEntry<Expense[]>(key);
    if (fallback && isRetryable(error)) return { value: fallback.value, pendingCount };
    throw error;
  }
}

export async function getExpense(id: string): Promise<Expense> {
  for (const key of await listCacheKeys()) {
    if (!key.startsWith('expenses:')) continue;
    const cached = await readCacheEntry<Expense[]>(key);
    const expense = cached?.value.find((item) => item._id === id);
    if (expense) return expense;
  }
  const expense = await apiClient.get<Expense>(`/expenses/${encodeURIComponent(id)}`);
  await putExpenseInCache(expense);
  return expense;
}

export async function saveExpense(input: ExpenseInput, id?: string, stableMutationId?: string): Promise<Expense> {
  if (id) {
    const payload = input as unknown as Record<string, unknown>;
    if (id.startsWith('local-')) {
      await enqueueMutation({ kind: 'update', targetId: id, payload, createdAt: Date.now() });
      const optimistic = { _id: id, ...input };
      await replaceCachedExpense(id, optimistic);
      return optimistic;
    }
    try {
      const updated = await apiClient.patch<Expense>(`/expenses/${encodeURIComponent(id)}`, input);
      await replaceCachedExpense(id, updated);
      await deleteCache(`analysis:${updated.date.slice(0, 7)}`);
      return updated;
    } catch (error) {
      if (!isRetryable(error)) throw error;
      await enqueueMutation({ kind: 'update', targetId: id, payload, createdAt: Date.now() });
      const optimistic: Expense = { _id: id, ...input };
      await replaceCachedExpense(id, optimistic);
      return optimistic;
    }
  }

  const clientMutationId = stableMutationId ?? mutationId();
  const createInput: ExpenseInput = {
    ...input,
    source: input.source ?? 'mobile_manual',
  };
  const key = `expenses:${createInput.date.slice(0, 7)}`;
  try {
    const created = await apiClient.post<Expense>('/expenses', { ...createInput, clientMutationId });
    await putExpenseInCache(created);
    await deleteCache(`analysis:${created.date.slice(0, 7)}`);
    return created;
  } catch (error) {
    if (!isRetryable(error)) throw error;
    const id = localId();
    const localExpense: Expense = { _id: id, ...createInput, createdAt: new Date().toISOString() };
    await enqueueMutation({ kind: 'create', localId: id, payload: { ...createInput, clientMutationId }, createdAt: Date.now() });
    const current = (await readCache<Expense[]>(key)) ?? [];
    await writeCache(key, [localExpense, ...current]);
    await deleteCache(`analysis:${input.date.slice(0, 7)}`);
    return localExpense;
  }
}

export async function deleteExpense(id: string, month: string): Promise<boolean> {
  if (id.startsWith('local-')) {
    await discardLocalExpenseMutations(id);
    await updateCachedExpenses((expenses) => expenses.filter((item) => item._id !== id));
    await deleteCache(`analysis:${month}`);
    return true;
  }
  try {
    await apiClient.delete(`/expenses/${encodeURIComponent(id)}`);
    await updateCachedExpenses((expenses) => expenses.filter((item) => item._id !== id));
    await deleteCache(`analysis:${month}`);
    return false;
  } catch (error) {
    if (!isRetryable(error)) throw error;
    await enqueueMutation({ kind: 'delete', targetId: id, month, createdAt: Date.now() });
    await updateCachedExpenses((expenses) => expenses.filter((item) => item._id !== id));
    await deleteCache(`analysis:${month}`);
    return true;
  }
}

export async function getBudget(month: string): Promise<CachedResult<Budget | null>> {
  const pendingCount = await getOutboxCount();
  const key = `budget:${month}`;
  const cached = await readCacheEntry<{ budget: Budget | null }>(key);
  if (cached) {
    const expenses = await readCacheEntry<Expense[]>(`expenses:${month}`);
    const budget = withLocalSpent(cached.value.budget, expenses?.value);
    if (budget !== cached.value.budget) await writeCache(key, { budget });
    return { value: budget, pendingCount };
  }
  try {
    const response = await apiClient.get<Budget | null>(`/budgets/month/${encodeURIComponent(month)}`);
    const expenses = await readCacheEntry<Expense[]>(`expenses:${month}`);
    const budget = withLocalSpent(response, expenses?.value);
    await writeCache(key, { budget });
  return { value: budget, pendingCount };
  } catch (error) {
    const fallback = await readCacheEntry<{ budget: Budget | null }>(key);
    if (fallback && isRetryable(error)) return { value: fallback.value.budget, pendingCount };
    throw error;
  }
}

function withLocalSpent(budget: Budget | null, expenses?: Expense[]): Budget | null {
  if (!budget || !expenses) return budget;
  return { ...budget, spentAmount: expenses.reduce((sum, expense) => sum + expense.amount, 0) };
}

export async function saveBudget(month: string, essentialItems: EssentialItem[], id?: string): Promise<Budget> {
  const payload = { month, essentialItems };
  const budgetId = id?.startsWith('local-budget-') ? undefined : id;
  let response: Budget;
  try {
    response = budgetId
      ? await apiClient.patch<Budget>(`/budgets/${encodeURIComponent(budgetId)}`, payload)
      : await apiClient.post<Budget>('/budgets', payload);
  } catch (error) {
    if (!isRetryable(error)) throw error;
    await enqueueMutation({ kind: 'budget-save', month, ...(budgetId ? { budgetId } : {}), payload, createdAt: Date.now() });
    const optimistic: Budget = {
      _id: budgetId ?? `local-budget-${month}`,
      month,
      essentialItems,
      totalBudget: essentialItems.reduce((sum, item) => sum + (item.amount ?? 0), 0),
      spentAmount: 0,
    };
    const previous = await readCache<{ budget: Budget | null }>(`budget:${month}`);
    const expenses = await readCache<Expense[]>(`expenses:${month}`);
    optimistic.spentAmount = expenses
      ? expenses.reduce((sum, expense) => sum + expense.amount, 0)
      : previous?.budget?.spentAmount ?? 0;
    await writeCache(`budget:${month}`, { budget: optimistic });
    await deleteCache(`analysis:${month}`);
    return optimistic;
  }
  const budget: Budget = {
    ...response,
    totalBudget: response.totalBudget ?? essentialItems.reduce((sum, item) => sum + (item.amount ?? 0), 0),
    spentAmount: response.spentAmount ?? 0,
  };
  await writeCache(`budget:${month}`, { budget });
  await deleteCache(`analysis:${month}`);
  return budget;
}

export async function deleteBudget(month: string, id: string): Promise<void> {
  const isLocal = id.startsWith('local-budget-');
  const pendingBudgetSave = (await listOutbox()).some((mutation) => mutation.kind === 'budget-save' && mutation.month === month);
  if (isLocal) {
    await enqueueMutation({ kind: 'budget-delete', month, createdAt: Date.now() });
  } else if (pendingBudgetSave) {
    await enqueueMutation({ kind: 'budget-delete', month, budgetId: id, createdAt: Date.now() });
  } else {
    try {
      await apiClient.delete(`/budgets/${encodeURIComponent(id)}`);
    } catch (error) {
      if (!isRetryable(error)) throw error;
      await enqueueMutation({ kind: 'budget-delete', month, budgetId: id, createdAt: Date.now() });
    }
  }
  await writeCache(`budget:${month}`, { budget: null });
  await deleteCache(`analysis:${month}`);
}

export async function getAnalysis(month: string): Promise<{ value: BudgetAnalysis | null }> {
  const key = `analysis:${month}`;
  const cached = await readCacheEntry<BudgetAnalysis | null>(key);
  if (cached) return { value: cached.value };
  const expenses = await readCacheEntry<Expense[]>(`expenses:${month}`);
  const cachedBudget = await readCacheEntry<{ budget: Budget | null }>(`budget:${month}`);
  if (expenses && cachedBudget) {
    const analysis = buildLocalAnalysis(month, expenses.value, cachedBudget.value.budget);
    await writeCache(key, analysis);
    return { value: analysis };
  }
  try {
    const analysis = await apiClient.get<BudgetAnalysis | null>(`/budgets/analysis/stats?month=${encodeURIComponent(month)}`);
    await writeCache(key, analysis);
    return { value: analysis };
  } catch (error) {
    const fallback = await readCacheEntry<BudgetAnalysis | null>(key);
    if (fallback && isRetryable(error)) return { value: fallback.value };
    const cachedExpenses = await readCacheEntry<Expense[]>(`expenses:${month}`);
    const fallbackBudget = await readCacheEntry<{ budget: Budget | null }>(`budget:${month}`);
    if (cachedExpenses && fallbackBudget && isRetryable(error)) {
      const local = buildLocalAnalysis(month, cachedExpenses.value, fallbackBudget.value.budget);
      await writeCache(key, local);
      return { value: local };
    }
    throw error;
  }
}

let cacheRefreshPromise: Promise<string[]> | null = null;
let lastCacheRefreshAt = 0;

export function refreshCachedData(force = false, onlyMonths?: readonly string[]): Promise<string[]> {
  if (cacheRefreshPromise) return cacheRefreshPromise;
  if (!force && Date.now() - lastCacheRefreshAt < 60_000) return Promise.resolve([]);
  lastCacheRefreshAt = Date.now();
  cacheRefreshPromise = refreshStoredMonths(onlyMonths).finally(() => { cacheRefreshPromise = null; });
  return cacheRefreshPromise;
}

async function refreshStoredMonths(onlyMonths?: readonly string[]): Promise<string[]> {
  if (await getOutboxCount() > 0) return [];
  const keys = await listCacheKeys();
  const cachedMonths = new Set(
    keys.flatMap((key) => {
      const match = /^(?:expenses|budget|analysis):(\d{4}-\d{2})$/.exec(key);
      return match ? [match[1]] : [];
    }),
  );
  const months = onlyMonths ? onlyMonths.filter((month) => cachedMonths.has(month)) : cachedMonths;
  const refreshed: string[] = [];

  for (const month of months) {
    const [expenseResult, budgetResult] = await Promise.allSettled([
      apiClient.get<Expense[]>(`/expenses?month=${encodeURIComponent(month)}`),
      apiClient.get<Budget | null>(`/budgets/month/${encodeURIComponent(month)}`),
    ]);
    if (expenseResult.status === 'fulfilled') await writeCache(`expenses:${month}`, expenseResult.value);
    if (budgetResult.status === 'fulfilled') await writeCache(`budget:${month}`, { budget: budgetResult.value });

    const expenses = await readCacheEntry<Expense[]>(`expenses:${month}`);
    const budget = await readCacheEntry<{ budget: Budget | null }>(`budget:${month}`);
    if (expenses && budget && (expenseResult.status === 'fulfilled' || budgetResult.status === 'fulfilled')) {
      const budgetWithSpend = withLocalSpent(budget.value.budget, expenses.value);
      if (budgetWithSpend !== budget.value.budget) await writeCache(`budget:${month}`, { budget: budgetWithSpend });
      const analysis = buildLocalAnalysis(month, expenses.value, budgetWithSpend);
      await writeCache(`analysis:${month}`, analysis);
    }
    if (expenseResult.status === 'fulfilled' || budgetResult.status === 'fulfilled') refreshed.push(month);
  }
  return refreshed;
}

export async function importExpenses(expenses: ExpenseInput[]): Promise<void> {
  await apiClient.post('/expenses/bulk', {
    expenses: expenses.map((expense) => ({ ...expense, source: 'mobile_manual' })),
  });
}

export { getOutboxCount };
