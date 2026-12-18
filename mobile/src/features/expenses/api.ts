import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { deleteCache, getDatabase, readCache, writeCache } from '@/lib/storage/cache';
import {
  discardLocalExpenseMutations,
  enqueueMutation,
  getOutboxCount,
  markOutboxRetry,
  listOutbox,
  removeOutboxMutation,
  replaceOutboxTarget,
} from '@/lib/storage/outbox';
import type { Budget, EssentialItem } from '@/features/budgets/types';
import type { BudgetAnalysis } from '@/features/budgets/types';
import type { Expense, ExpenseInput } from './types';

export interface CachedResult<T> {
  value: T;
  isOffline: boolean;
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
      await writeCache(row.cache_key, update(expenses));
    } catch { /* A stale cache entry can be refreshed from the API. */ }
  }
}

async function putExpenseInCache(expense: Expense): Promise<void> {
  const key = `expenses:${expense.date.slice(0, 7)}`;
  const current = (await readCache<Expense[]>(key)) ?? [];
  const next = [expense, ...current.filter((item) => item._id !== expense._id)]
    .sort((a, b) => b.date.localeCompare(a.date));
  await writeCache(key, next);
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
  await syncOutbox().catch(() => undefined);
  const key = `expenses:${month}`;
  try {
    const expenses = await apiClient.get<Expense[]>(`/expenses?month=${encodeURIComponent(month)}`);
    await writeCache(key, expenses);
    return { value: expenses, isOffline: false, pendingCount: await getOutboxCount() };
  } catch (error) {
    const cached = await readCache<Expense[]>(key);
    if (cached && isRetryable(error)) return { value: cached, isOffline: true, pendingCount: await getOutboxCount() };
    throw error;
  }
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
  await syncOutbox().catch(() => undefined);
  const pendingCount = await getOutboxCount();
  const key = `budget:${month}`;
  try {
    const budget = await apiClient.get<Budget | null>(`/budgets/month/${encodeURIComponent(month)}`);
    await writeCache(key, { budget });
    return { value: budget, isOffline: false, pendingCount };
  } catch (error) {
    const cached = await readCache<{ budget: Budget | null }>(key);
    if (cached && isRetryable(error)) return { value: cached.budget, isOffline: true, pendingCount };
    throw error;
  }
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
    optimistic.spentAmount = previous?.budget?.spentAmount ?? 0;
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

export async function getAnalysis(month: string): Promise<{ value: BudgetAnalysis | null; isOffline: boolean }> {
  await syncOutbox().catch(() => undefined);
  const key = `analysis:${month}`;
  try {
    const analysis = await apiClient.get<BudgetAnalysis | null>(`/budgets/analysis/stats?month=${encodeURIComponent(month)}`);
    await writeCache(key, analysis);
    return { value: analysis, isOffline: false };
  } catch (error) {
    const cached = await readCache<BudgetAnalysis | null>(key);
    if (cached && isRetryable(error)) return { value: cached, isOffline: true };
    throw error;
  }
}

export async function importExpenses(expenses: ExpenseInput[]): Promise<void> {
  await apiClient.post('/expenses/bulk', {
    expenses: expenses.map((expense) => ({ ...expense, source: 'mobile_manual' })),
  });
}

export { getOutboxCount };
