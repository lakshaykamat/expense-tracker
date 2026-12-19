import type { Budget, BudgetAnalysis } from '@/features/budgets/types';
import type { Expense } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

export function buildLocalAnalysis(month: string, expenses: Expense[], budget: Budget | null): BudgetAnalysis {
  const [year, monthNumber] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const now = new Date();
  const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const daysToInclude = month === currentMonth ? now.getUTCDate() : daysInMonth;
  const totalExpenses = expenses.reduce((sum, expense) => sum + expense.amount, 0);
  const totalBudget = budget?.totalBudget ?? budget?.essentialItems.reduce((sum, item) => sum + (item.amount ?? 0), 0) ?? 0;

  const categories = new Map<string, number>();
  const titles = new Map<string, number>();
  const daily = new Map<number, number>();
  const weekly = new Map<number, number>();
  for (const expense of expenses) {
    const dayDate = new Date(`${expense.date.slice(0, 10)}T00:00:00.000Z`);
    if (!Number.isFinite(dayDate.getTime())) continue;
    const day = dayDate.getUTCDate();
    daily.set(day, (daily.get(day) ?? 0) + expense.amount);
    const week = isoWeekNumber(dayDate);
    weekly.set(week, (weekly.get(week) ?? 0) + expense.amount);
    const category = expense.category?.trim() || 'Uncategorized';
    categories.set(category, (categories.get(category) ?? 0) + expense.amount);
    const title = expense.title.trim();
    titles.set(title, (titles.get(title) ?? 0) + expense.amount);
  }

  const weekRanges = new Map<number, { startDate: string; endDate: string }>();
  const firstDay = new Date(Date.UTC(year, monthNumber - 1, 1));
  const lastDay = new Date(Date.UTC(year, monthNumber - 1, daysInMonth));
  for (let cursor = firstDay.getTime(); cursor <= lastDay.getTime(); cursor += DAY_MS) {
    const date = new Date(cursor);
    const week = isoWeekNumber(date);
    if (!weekRanges.has(week)) {
      const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
      const weekday = monday.getUTCDay() || 7;
      monday.setUTCDate(monday.getUTCDate() - weekday + 1);
      const sunday = new Date(monday.getTime() + 6 * DAY_MS);
      weekRanges.set(week, { startDate: dateOnly(monday), endDate: dateOnly(sunday) });
    }
  }

  const budgetExists = budget !== null;
  return {
    ...(budget ? { budget: { ...budget, totalBudget, spentAmount: totalExpenses } } : {}),
    budgetExists,
    totalExpenses,
    totalBudget: budgetExists ? totalBudget : 0,
    remainingBudget: budgetExists ? totalBudget - totalExpenses : 0,
    budgetUsedPercentage: budgetExists && totalBudget > 0 ? (totalExpenses / totalBudget) * 100 : 0,
    dailyAverageSpend: daysToInclude > 0 ? totalExpenses / daysToInclude : 0,
    topCategories: [...categories.entries()]
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5),
    topExpenses: [...titles.entries()]
      .map(([title, amount]) => ({ title, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5),
    weeklyExpenses: [...weekRanges.entries()]
      .map(([week, range]) => ({ week, amount: weekly.get(week) ?? 0, ...range }))
      .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    dailySpending: Array.from({ length: daysToInclude }, (_, index) => ({
      day: index + 1,
      spending: daily.get(index + 1) ?? 0,
    })),
  };
}

function isoWeekNumber(date: Date): number {
  const thursday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  return Math.ceil(((thursday.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}
