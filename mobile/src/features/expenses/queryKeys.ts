export const expenseQueryKeys = {
  expenses: (userId: string, month: string) => ['expenses', userId, month] as const,
  budget: (userId: string, month: string) => ['budget', userId, month] as const,
  analysis: (userId: string, month: string) => ['analysis', userId, month] as const,
  expense: (userId: string, expenseId: string) => ['expense', userId, expenseId] as const,
};

export function isUserQuery(key: unknown, userId: string, resource?: string): boolean {
  return Array.isArray(key) && key[1] === userId && (!resource || key[0] === resource);
}
