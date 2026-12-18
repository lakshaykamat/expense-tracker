import { EXPENSE_CATEGORIES, type ExpenseInput } from './types';

function parseRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index];
    if (quoted) {
      if (char === '"' && csv[index + 1] === '"') { cell += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.length === 0) quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += char;
  }
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  if (quoted) throw new Error('The CSV file contains an unclosed quoted field.');
  return rows;
}

export function parseExpensesCsv(csv: string): ExpenseInput[] {
  const rows = parseRows(csv);
  const sectionIndex = rows.findIndex((row) => row.length === 1 && row[0].trim().toUpperCase() === 'EXPENSES');
  if (sectionIndex < 0) throw new Error('This file does not contain an EXPENSES section.');

  const headers = rows[sectionIndex + 1]?.map((header) => header.trim());
  if (!headers?.includes('title') || !headers.includes('amount') || !headers.includes('date')) {
    throw new Error('The expense CSV needs title, amount, and date columns.');
  }

  const column = (name: string) => headers.indexOf(name);
  const expenses: ExpenseInput[] = [];
  for (const [offset, row] of rows.slice(sectionIndex + 2).entries()) {
    if (!row.length || row.every((value) => value.trim() === '')) continue;
    if (row.length === 1 && row[0].trim().toUpperCase() === 'BUDGETS') break;
    const title = (row[column('title')] ?? '').trim();
    const amount = Number(row[column('amount')]);
    const rawDate = (row[column('date')] ?? '').trim();
    const date = rawDate.slice(0, 10);
    if (title.length < 3 || title.length > 100) throw new Error(`Row ${offset + 1}: title must be between 3 and 100 characters.`);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error(`Row ${offset + 1}: amount must be greater than zero.`);
    const parsedDate = new Date(`${date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) throw new Error(`Row ${offset + 1}: date must use YYYY-MM-DD format.`);
    const rawCategory = (row[column('category')] ?? '').trim();
    const category = EXPENSE_CATEGORIES.find((item) => item.toLowerCase() === rawCategory.toLowerCase()) ?? 'Miscellaneous';
    const description = (row[column('description')] ?? '').trim();
    if (description.length > 500) throw new Error(`Row ${offset + 1}: description is longer than 500 characters.`);
    expenses.push({ title, amount, date, category, ...(description ? { description } : {}) });
  }

  if (expenses.length === 0) throw new Error('No expenses were found in this CSV file.');
  if (expenses.length > 100) throw new Error('Import up to 100 expenses at a time. Split this file and try again.');
  return expenses;
}
