const currencyFormatters = new Map<number, Intl.NumberFormat>();
const expenseDateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Kolkata',
});
const monthFormatter = new Intl.DateTimeFormat('en-IN', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatCurrency(amount: number, maximumFractionDigits = 2): string {
  let formatter = currencyFormatters.get(maximumFractionDigits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits,
    });
    currencyFormatters.set(maximumFractionDigits, formatter);
  }
  return formatter.format(amount);
}

export function currentUtcMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export function formatExpenseDate(value: string): string {
  const date = value.slice(0, 10);
  return expenseDateFormatter.format(new Date(`${date}T00:00:00.000Z`));
}

export function formatMonth(value: string): string {
  const [year, month] = value.split('-').map(Number);
  return monthFormatter.format(new Date(Date.UTC(year, month - 1, 1)));
}
