export interface Expense {
  _id: string;
  title: string;
  amount: number;
  description?: string;
  category?: string;
  source?: 'web' | 'mobile_manual' | 'mobile_sms';
  date: string;
  createdAt?: string;
}

export interface ExpenseInput {
  title: string;
  amount: number;
  description?: string;
  category: string;
  date: string;
  source?: 'web' | 'mobile_manual' | 'mobile_sms';
}

export const EXPENSE_CATEGORIES = [
  'Food', 'Fast Food', 'Health & Fitness', 'Housing', 'Transportation',
  'Financial', 'Family', 'Relationship', 'Personal Care', 'Electronics',
  'Clothing', 'Entertainment', 'Education', 'Travel', 'Miscellaneous',
] as const;
