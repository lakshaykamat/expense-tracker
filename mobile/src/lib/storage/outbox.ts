import { getDatabase } from './cache';

export type OutboxMutation =
  | { id: number; retryAttempts: number; nextAttemptAt: number; kind: 'create'; localId: string; payload: Record<string, unknown>; createdAt: number }
  | { id: number; retryAttempts: number; nextAttemptAt: number; kind: 'update'; targetId: string; payload: Record<string, unknown>; createdAt: number }
  | { id: number; retryAttempts: number; nextAttemptAt: number; kind: 'delete'; targetId: string; month: string; createdAt: number }
  | { id: number; retryAttempts: number; nextAttemptAt: number; kind: 'budget-save'; month: string; budgetId?: string; payload: Record<string, unknown>; createdAt: number }
  | { id: number; retryAttempts: number; nextAttemptAt: number; kind: 'budget-delete'; month: string; budgetId?: string; createdAt: number };

type NewOutboxMutation =
  | { kind: 'create'; localId: string; payload: Record<string, unknown>; createdAt: number }
  | { kind: 'update'; targetId: string; payload: Record<string, unknown>; createdAt: number }
  | { kind: 'delete'; targetId: string; month: string; createdAt: number }
  | { kind: 'budget-save'; month: string; budgetId?: string; payload: Record<string, unknown>; createdAt: number }
  | { kind: 'budget-delete'; month: string; budgetId?: string; createdAt: number };

export async function enqueueMutation(mutation: NewOutboxMutation): Promise<void> {
  const db = await getDatabase();
  let nextMutation = mutation;
  if (nextMutation.kind === 'budget-save') {
    const month = nextMutation.month;
    const deletes = await db.getAllAsync<{ id: number; payload: string }>("SELECT id, payload FROM outbox WHERE kind = 'budget-delete' ORDER BY id DESC");
    const pendingDelete = deletes.find((row) => {
      try { return (JSON.parse(row.payload) as { month?: string }).month === month; }
      catch { return false; }
    });
    if (pendingDelete) {
      const prior = JSON.parse(pendingDelete.payload) as { budgetId?: string };
      await db.runAsync('DELETE FROM outbox WHERE id = ?', pendingDelete.id);
      nextMutation = { ...nextMutation, budgetId: nextMutation.budgetId ?? prior.budgetId };
    }
  }
  if (nextMutation.kind === 'budget-save') {
    const month = nextMutation.month;
    const rows = await db.getAllAsync<{ id: number; payload: string }>("SELECT id, payload FROM outbox WHERE kind = 'budget-save' ORDER BY id DESC");
    const pending = rows.find((row) => {
      try { return (JSON.parse(row.payload) as { month?: string }).month === month; }
      catch { return false; }
    });
    if (pending) {
      const prior = JSON.parse(pending.payload) as Record<string, unknown>;
      await db.runAsync('UPDATE outbox SET payload = ?, created_at = ?, retry_attempts = 0, next_attempt_at = 0 WHERE id = ?', JSON.stringify({ ...prior, ...nextMutation, ...(prior.budgetId ? { budgetId: prior.budgetId } : {}) }), nextMutation.createdAt, pending.id);
      return;
    }
  }
  if (nextMutation.kind === 'budget-delete') {
    const month = nextMutation.month;
    const rows = await db.getAllAsync<{ id: number; payload: string }>("SELECT id, payload FROM outbox WHERE kind = 'budget-save' ORDER BY id DESC");
    const pendingSave = rows.find((row) => {
      try { return (JSON.parse(row.payload) as { month?: string }).month === month; }
      catch { return false; }
    });
    if (pendingSave) {
      const prior = JSON.parse(pendingSave.payload) as { budgetId?: string };
      await db.runAsync('DELETE FROM outbox WHERE id = ?', pendingSave.id);
      if (!nextMutation.budgetId && !prior.budgetId) return;
      nextMutation = { ...nextMutation, budgetId: nextMutation.budgetId ?? prior.budgetId };
    }
    const pendingDeletes = await db.getAllAsync<{ id: number; payload: string }>("SELECT id, payload FROM outbox WHERE kind = 'budget-delete'");
    if (pendingDeletes.some((row) => {
      try { return (JSON.parse(row.payload) as { month?: string }).month === month; }
      catch { return false; }
    })) return;
    if (!nextMutation.budgetId) return;
  }
  await db.runAsync('INSERT INTO outbox (kind, payload, created_at) VALUES (?, ?, ?)', nextMutation.kind, JSON.stringify(nextMutation), nextMutation.createdAt);
}

export async function listOutbox(): Promise<OutboxMutation[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: number; payload: string; retry_attempts: number; next_attempt_at: number }>('SELECT id, payload, retry_attempts, next_attempt_at FROM outbox ORDER BY id');
  return rows.flatMap((row) => {
    try { return [{ ...(JSON.parse(row.payload) as Omit<OutboxMutation, 'id' | 'retryAttempts' | 'nextAttemptAt'>), id: row.id, retryAttempts: row.retry_attempts, nextAttemptAt: row.next_attempt_at } as OutboxMutation]; }
    catch { return []; }
  });
}

export async function markOutboxRetry(id: number): Promise<void> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ retry_attempts: number }>('SELECT retry_attempts FROM outbox WHERE id = ?', id);
  if (!row) return;
  const attempts = row.retry_attempts + 1;
  const maxDelay = 6 * 60 * 60 * 1000;
  const baseDelay = Math.min(60_000 * (2 ** Math.min(attempts - 1, 10)), maxDelay);
  const jitter = 0.8 + Math.random() * 0.4;
  await db.runAsync('UPDATE outbox SET retry_attempts = ?, next_attempt_at = ? WHERE id = ?', attempts, Date.now() + Math.min(Math.round(baseDelay * jitter), maxDelay), id);
}

export async function getNextOutboxRetryAt(): Promise<number | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ next_attempt_at: number }>(
    'SELECT next_attempt_at FROM outbox WHERE retry_attempts > 0 ORDER BY id LIMIT 1',
  );
  return row?.next_attempt_at ?? null;
}

export async function removeOutboxMutation(id: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM outbox WHERE id = ?', id);
}

export async function replaceOutboxTarget(localId: string, remoteId: string): Promise<void> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: number; payload: string }>('SELECT id, payload FROM outbox');
  for (const row of rows) {
    try {
      const payload = JSON.parse(row.payload) as Record<string, unknown>;
      if (payload.targetId === localId) {
        payload.targetId = remoteId;
        await db.runAsync('UPDATE outbox SET payload = ? WHERE id = ?', JSON.stringify(payload), row.id);
      }
    } catch { /* Ignore a malformed queue row and keep other mutations available. */ }
  }
}

export async function discardLocalExpenseMutations(localId: string): Promise<void> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: number; payload: string }>('SELECT id, payload FROM outbox');
  for (const row of rows) {
    try {
      const payload = JSON.parse(row.payload) as Record<string, unknown>;
      if (payload.localId === localId || payload.targetId === localId) {
        await db.runAsync('DELETE FROM outbox WHERE id = ?', row.id);
      }
    } catch { /* Keep the queue usable if a row was interrupted during a previous write. */ }
  }
}

export async function getOutboxCount(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM outbox');
  return row?.count ?? 0;
}
