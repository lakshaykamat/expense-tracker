export interface EssentialItem {
  name: string;
  amount?: number;
}

export interface Budget {
  _id: string;
  month: string;
  essentialItems: EssentialItem[];
  totalBudget: number;
  spentAmount: number;
}

export interface BudgetAnalysis {
  budget?: Budget;
  budgetExists: boolean;
  totalExpenses: number;
  totalBudget: number;
  remainingBudget: number;
  budgetUsedPercentage: number;
  dailyAverageSpend: number;
  topCategories: Array<{ category: string; amount: number }>;
  topExpenses: Array<{ title: string; amount: number }>;
  weeklyExpenses: Array<{ week: number; amount: number; startDate: string; endDate: string }>;
  dailySpending: Array<{ day: number; spending: number }>;
}
