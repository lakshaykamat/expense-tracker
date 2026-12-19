import * as SQLite from 'expo-sqlite';
import type { UserProfile } from '@/lib/api/types';

const databasePromise = SQLite.openDatabaseAsync('expense-tracker.db');
let initializationPromise: Promise<void> | null = null;

export async function getDatabase() {
  const db = await databasePromise;
  if (!initializationPromise) {
    initializationPromise = (async () => {
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS cache (
          cache_key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS local_metadata (
          metadata_key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS outbox (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          kind TEXT NOT NULL,
          payload TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          retry_attempts INTEGER NOT NULL DEFAULT 0,
          next_attempt_at INTEGER NOT NULL DEFAULT 0
        );
      `);
      const outboxColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(outbox)');
      if (!outboxColumns.some((column) => column.name === 'retry_attempts')) {
        await db.execAsync('ALTER TABLE outbox ADD COLUMN retry_attempts INTEGER NOT NULL DEFAULT 0');
      }
      if (!outboxColumns.some((column) => column.name === 'next_attempt_at')) {
        await db.execAsync('ALTER TABLE outbox ADD COLUMN next_attempt_at INTEGER NOT NULL DEFAULT 0');
      }
    })();
  }
  try { await initializationPromise; }
  catch (error) { initializationPromise = null; throw error; }
  return db;
}

export async function readCache<T>(key: string): Promise<T | null> {
  const entry = await readCacheEntry<T>(key);
  return entry?.value ?? null;
}

export async function readCacheEntry<T>(key: string): Promise<{ value: T } | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM cache WHERE cache_key = ?', key,
  );
  if (!row) return null;
  try {
    return { value: JSON.parse(row.value) as T };
  } catch {
    await db.runAsync('DELETE FROM cache WHERE cache_key = ?', key);
    return null;
  }
}

export async function listCacheKeys(): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ cache_key: string }>('SELECT cache_key FROM cache');
  return rows.map((row) => row.cache_key);
}

export async function writeCache(key: string, value: unknown): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'INSERT OR REPLACE INTO cache (cache_key, value, updated_at) VALUES (?, ?, ?)',
    key, JSON.stringify(value), Date.now(),
  );
}

export async function deleteCache(key: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM cache WHERE cache_key = ?', key);
}

export async function writeCachedUserProfile(profile: UserProfile): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    "INSERT OR REPLACE INTO local_metadata (metadata_key, value) VALUES ('user_profile', ?)",
    JSON.stringify(profile),
  );
}

export async function readCachedUserProfile(): Promise<UserProfile | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM local_metadata WHERE metadata_key = 'user_profile'");
  if (!row) return null;
  try {
    const profile = JSON.parse(row.value) as UserProfile;
    return typeof profile.id === 'string' && typeof profile.email === 'string' ? profile : null;
  } catch {
    await db.runAsync("DELETE FROM local_metadata WHERE metadata_key = 'user_profile'");
    return null;
  }
}

export async function readCacheOwner(): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM local_metadata WHERE metadata_key = 'owner'");
  return row?.value ?? null;
}

export async function ensureCacheOwner(userId: string): Promise<void> {
  const db = await getDatabase();
  await db.execAsync('CREATE TABLE IF NOT EXISTS local_metadata (metadata_key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);');
  const owner = await db.getFirstAsync<{ value: string }>("SELECT value FROM local_metadata WHERE metadata_key = 'owner'");
  if (owner?.value && owner.value !== userId) {
    const pending = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM outbox');
    if ((pending?.count ?? 0) > 0) {
      throw new Error('Pending changes belong to another account. Sign in to that account and sync before switching accounts.');
    }
    const smsQueueExists = await db.getFirstAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sms_review_queue'",
    );
    if (smsQueueExists) {
      const smsPending = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM sms_review_queue');
      if ((smsPending?.count ?? 0) > 0) {
        throw new Error('Transaction detections are waiting for review. Review or clear them before switching accounts.');
      }
    }
    await db.execAsync('DELETE FROM cache; DELETE FROM outbox;');
    await db.runAsync("DELETE FROM local_metadata WHERE metadata_key = 'user_profile'");
    if (smsQueueExists) {
      await db.execAsync('DELETE FROM sms_review_queue; DELETE FROM sms_fingerprints; DELETE FROM sms_ignored_senders;');
    }
  }
  await db.runAsync("INSERT OR REPLACE INTO local_metadata (metadata_key, value) VALUES ('owner', ?)", userId);
}

export async function clearLocalData(): Promise<void> {
  const db = await getDatabase();
  await db.execAsync('DELETE FROM cache; DELETE FROM outbox; DELETE FROM local_metadata;');
  const smsQueueExists = await db.getFirstAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sms_review_queue'",
  );
  if (smsQueueExists) {
    await db.execAsync('DELETE FROM sms_review_queue; DELETE FROM sms_fingerprints; DELETE FROM sms_ignored_senders;');
  }
}
