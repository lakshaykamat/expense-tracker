import * as Crypto from 'expo-crypto';

import { getDatabase } from '@/lib/storage/cache';
import { parseDebitSms, type ParsedTransaction } from './parser';
import {
  acknowledgeNativeSmsCandidates,
  clearNativeSmsCandidates,
  setNativeCaptureEnabled,
  takeNativeSmsCandidates,
} from './nativeCapture';

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export interface ReviewTransaction extends ParsedTransaction {
  fingerprint: string;
  mutationId: string;
  sender: string;
  receivedAt: number;
}

async function ensureTables() {
  const db = await getDatabase();
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS sms_review_queue (
      fingerprint TEXT PRIMARY KEY NOT NULL,
      sender TEXT NOT NULL,
      mutation_id TEXT NOT NULL,
      amount REAL NOT NULL,
      title TEXT NOT NULL,
      date TEXT NOT NULL,
      confidence REAL NOT NULL,
      received_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sms_fingerprints (
      fingerprint TEXT PRIMARY KEY NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sms_ignored_senders (
      sender TEXT PRIMARY KEY NOT NULL
    );
  `);
  const queueColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(sms_review_queue)');
  if (!queueColumns.some((column) => column.name === 'sender')) {
    await db.execAsync("ALTER TABLE sms_review_queue ADD COLUMN sender TEXT NOT NULL DEFAULT '';");
  }
  if (!queueColumns.some((column) => column.name === 'mutation_id')) {
    await db.execAsync('ALTER TABLE sms_review_queue ADD COLUMN mutation_id TEXT;');
  }
  const legacyItems = await db.getAllAsync<{ fingerprint: string }>(
    "SELECT fingerprint FROM sms_review_queue WHERE mutation_id IS NULL OR mutation_id = ''",
  );
  for (const item of legacyItems) {
    await db.runAsync('UPDATE sms_review_queue SET mutation_id = ? WHERE fingerprint = ?', Crypto.randomUUID(), item.fingerprint);
  }
  return db;
}

function normalize(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase('en-IN').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function normalizeSender(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase('en-IN').replace(/[^\p{L}\p{N}]+/gu, '');
}

async function makeFingerprint(sender: string, amount: number, receivedAt: number, body: string): Promise<string> {
  const contentHash = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    normalize(body),
  );
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${normalize(sender)}|${amount.toFixed(2)}|${receivedAt}|${contentHash}`,
  );
}

/** Call only with a transient message delivered by the Android adapter. The body is never stored. */
export async function stageSmsCandidate(sender: string, body: string, receivedAt: number): Promise<boolean> {
  const db = await ensureTables();
  const normalizedSender = normalizeSender(sender);
  const paused = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM local_metadata WHERE metadata_key = 'sms_capture_paused'",
  );
  if (paused?.value !== 'false') return false;

  const parsed = parseDebitSms({ sender, body, receivedAt });
  if (!parsed || parsed.confidence < 0.8) return false;

  const fingerprint = await makeFingerprint(sender, parsed.amount, receivedAt, body);
  const mutationId = Crypto.randomUUID();
  const now = Date.now();
  await db.runAsync('DELETE FROM sms_fingerprints WHERE expires_at <= ?', now);
  let queued = false;
  await db.withTransactionAsync(async () => {
    const fingerprintRow = await db.runAsync(
      'INSERT OR IGNORE INTO sms_fingerprints (fingerprint, expires_at) VALUES (?, ?)',
      fingerprint, now + RETENTION_MS,
    );
    if (fingerprintRow.changes === 0) return;
    const queueRow = await db.runAsync(
      'INSERT OR IGNORE INTO sms_review_queue (fingerprint, sender, mutation_id, amount, title, date, confidence, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      fingerprint, normalizedSender, mutationId, parsed.amount, parsed.title, parsed.date, parsed.confidence, receivedAt,
    );
    queued = queueRow.changes > 0;
  });
  return queued;
}

/** Persist only the native receiver's parsed fields. SMS bodies never cross the native bridge. */
export async function stageParsedSmsCandidate(candidate: Omit<ReviewTransaction, 'mutationId'>): Promise<boolean> {
  const db = await ensureTables();
  if (await isSmsCapturePaused()) return false;
  const normalizedSender = normalizeSender(candidate.sender);
  await db.runAsync('DELETE FROM sms_fingerprints WHERE expires_at <= ?', Date.now());
  let added = false;
  await db.withTransactionAsync(async () => {
    const now = Date.now();
    const fingerprintRow = await db.runAsync(
      'INSERT OR IGNORE INTO sms_fingerprints (fingerprint, expires_at) VALUES (?, ?)',
      candidate.fingerprint, now + RETENTION_MS,
    );
    if (fingerprintRow.changes === 0) return;
    const queueRow = await db.runAsync(
      'INSERT OR IGNORE INTO sms_review_queue (fingerprint, sender, mutation_id, amount, title, date, confidence, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      candidate.fingerprint, normalizedSender, Crypto.randomUUID(), candidate.amount, candidate.title, candidate.date, candidate.confidence, candidate.receivedAt,
    );
    added = queueRow.changes > 0;
  });
  return added;
}

export async function syncNativeSmsSettings(): Promise<void> {
  await setNativeCaptureEnabled(!(await isSmsCapturePaused()));
}

/** Move already parsed, body-free candidates from Android's durable receiver queue into SQLite. */
export async function syncNativeSmsCandidates(): Promise<number> {
  if (await isSmsCapturePaused()) return 0;
  const candidates = await takeNativeSmsCandidates();
  if (candidates.length === 0) return 0;
  const acknowledged: string[] = [];
  let added = 0;
  for (const candidate of candidates) {
    if (!candidate.fingerprint || !Number.isFinite(candidate.amount) || candidate.amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(candidate.date)) continue;
    if (await stageParsedSmsCandidate({ ...candidate, direction: 'debit' })) added += 1;
    acknowledged.push(candidate.fingerprint);
  }
  await acknowledgeNativeSmsCandidates(acknowledged);
  return added;
}

export async function listSmsReviewQueue(): Promise<ReviewTransaction[]> {
  const db = await ensureTables();
  const rows = await db.getAllAsync<ReviewTransaction>(
    'SELECT fingerprint, sender, mutation_id AS mutationId, amount, title, date, confidence, received_at AS receivedAt FROM sms_review_queue ORDER BY received_at DESC',
  );
  return rows.map((row) => ({ ...row, direction: 'debit' }));
}

export async function getSmsReviewCount(): Promise<number> {
  const db = await ensureTables();
  const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM sms_review_queue');
  return row?.count ?? 0;
}

export async function removeSmsReviewItem(fingerprint: string): Promise<void> {
  const db = await ensureTables();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM sms_review_queue WHERE fingerprint = ?', fingerprint);
    await db.runAsync('UPDATE sms_fingerprints SET expires_at = ? WHERE fingerprint = ?', Date.now() + RETENTION_MS, fingerprint);
  });
}

export async function isSmsCapturePaused(): Promise<boolean> {
  const db = await ensureTables();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM local_metadata WHERE metadata_key = 'sms_capture_paused'",
  );
  return row ? row.value !== 'false' : true;
}

export async function setSmsCapturePaused(paused: boolean): Promise<void> {
  const db = await ensureTables();
  await db.runAsync(
    "INSERT OR REPLACE INTO local_metadata (metadata_key, value) VALUES ('sms_capture_paused', ?)",
    String(paused),
  );
  await setNativeCaptureEnabled(!paused);
}

export async function clearSmsDetectionData(): Promise<void> {
  const db = await ensureTables();
  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM sms_review_queue; DELETE FROM sms_fingerprints; DELETE FROM sms_ignored_senders;');
  });
  await clearNativeSmsCandidates();
}
