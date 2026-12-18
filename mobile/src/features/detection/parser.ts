/** Data emitted by a future on-device SMS adapter. Raw message text must never be persisted. */
export interface SmsCandidateInput {
  sender: string;
  body: string;
  receivedAt: number;
}

export interface ParsedTransaction {
  amount: number;
  title: string;
  date: string;
  direction: 'debit';
  confidence: number;
}

const promotionalPattern = /\b(otp|one[ -]?time password|verification code|offer|cashback|reward|win|winner|unsubscribe|sale)\b/i;
const creditPattern = /\b(credited|received|refund(?:ed)?|reversed|deposited|added to your account)\b/i;
const debitPattern = /\b(debited|spent|purchase|paid|payment|txn|transaction|sent|withdrawn)\b/i;
const amountPattern = /(?:\bINR\b\s*|\bRs\.?\s*|₹\s*)([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
const monthNumbers: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const merchantPatterns = [
  /\b(?:at|to|towards|for|via)\s+([A-Z0-9][A-Z0-9 &'._-]{1,39}?)(?=\s+(?:on|using|via|ref(?:no)?|txn|available|bal| Avl|dated)\b|[.,;]|$)/i,
  /\b(?:UPI|POS|ECOM)\s*(?:txn|payment)?\s*(?:to|at)\s+([A-Z0-9][A-Z0-9 &'._-]{1,39}?)(?=\s+(?:on|using|via|ref(?:no)?|txn|available|bal)\b|[.,;]|$)/i,
];

/**
 * Conservative parser for common bank alerts. It intentionally accepts only explicit
 * debit language plus an INR amount; uncertain messages stay out of the review queue.
 */
export function parseDebitSms(input: SmsCandidateInput): ParsedTransaction | null {
  const body = input.body.replace(/\s+/g, ' ').trim();
  if (!body || !Number.isFinite(input.receivedAt) || input.receivedAt <= 0) return null;
  if (promotionalPattern.test(body) || creditPattern.test(body) || !debitPattern.test(body)) return null;

  const amountMatch = amountPattern.exec(body) ?? body.match(/\bdebited\s+by\s+([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  if (!amountMatch) return null;
  const amount = Number(amountMatch[1].replaceAll(',', ''));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return null;

  const merchant = merchantPatterns
    .map((pattern) => pattern.exec(body)?.[1]?.trim())
    .find((value) => value && value.length >= 2);
  if (!merchant) return null;

  const title = merchant
    .replace(/\s{2,}/g, ' ')
    .replace(/^[*#-]+|[*#-]+$/g, '')
    .trim()
    .slice(0, 100);
  if (title.length < 2) return null;

  const date = parseTransactionDate(body, input.receivedAt);
  if (!date) return null;

  // Amount + explicit debit + merchant yields a reviewable candidate, never an auto-created expense.
  const hasReference = /\b(?:a\/c|account|card|upi|ref|txn|transaction)\b/i.test(body);
  return {
    amount,
    title,
    date: date.toISOString().slice(0, 10),
    direction: 'debit',
    confidence: hasReference ? 0.92 : 0.84,
  };
}

function parseTransactionDate(body: string, receivedAt: number): Date | null {
  const numericDate = body.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  const namedDate = body.match(/\b(\d{1,2})\s*[-/]?\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s*[-/,]?\s*(\d{2,4})\b/i);
  const day = Number(numericDate?.[1] ?? namedDate?.[1]);
  const month = numericDate ? Number(numericDate[2]) : monthNumbers[(namedDate?.[2] ?? '').slice(0, 3).toLowerCase()];
  const yearValue = Number(numericDate?.[3] ?? namedDate?.[3]);

  if (!numericDate && !namedDate) return new Date(receivedAt);
  const year = yearValue < 100 ? 2000 + yearValue : yearValue;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
  return parsed;
}

