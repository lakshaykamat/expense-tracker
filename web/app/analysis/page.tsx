"use client";

import { PageHeader } from "@/shared/components/page-header";
import { PageLayout } from "@/shared/components/page-layout";
import {
  useAnalysisStats,
  TopCategoriesCard,
  TopExpensesCard,
  WeeklyExpensesCard,
  SpendingPaceChart,
  AnalysisSkeleton,
} from "@/features/analysis";
import { BudgetOverviewCard } from "@/features/budgets";
import { useMonthSelection } from "@/shared/hooks/use-month-selection";
import { ErrorDisplay } from "@/shared/components/error-display";
import { EmptyState } from "@/shared/components/empty-state";

export const dynamic = "force-dynamic";

export default function AnalysisPage() {
  const { selectedMonth, setSelectedMonth, availableMonths } =
    useMonthSelection();
  const {
    analysisStats,
    loading: statsLoading,
    error: statsError,
    dailyAverageSpend,
    topCategories,
    topExpenses,
    weeklyExpenses,
    dailySpending,
    refetch,
  } = useAnalysisStats(selectedMonth);

  const loading = statsLoading;
  const error = statsError;

  if (loading) {
    return (
      <PageLayout>
        <AnalysisSkeleton />
      </PageLayout>
    );
  }

  if (error) {
    return (
      <PageLayout>
        <div className="space-y-8">
          <PageHeader
            availableMonths={availableMonths}
            selectedMonth={selectedMonth}
            onMonthChange={setSelectedMonth}
            showButton={false}
          />
          <ErrorDisplay
            error={error}
            title="Failed to load analysis data"
            onRetry={() => refetch()}
          />
        </div>
      </PageLayout>
    );
  }

  if (!analysisStats || !analysisStats.budgetExists) {
    return (
      <PageLayout>
        <div className="space-y-8">
          <PageHeader
            availableMonths={availableMonths}
            selectedMonth={selectedMonth}
            onMonthChange={setSelectedMonth}
            showButton={false}
          />
          <EmptyState
            title="No budget data"
            description="Create a budget to see your analysis"
            icon={
              <svg
                className="w-8 h-8 text-muted-foreground"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                />
              </svg>
            }
          />
        </div>
      </PageLayout>
    );
  }

  const {
    totalExpenses = 0,
    remainingBudget = 0,
    budgetUsedPercentage = 0,
  } = analysisStats;

  return (
    <PageLayout>
      <div className="space-y-8">
        <PageHeader
          availableMonths={availableMonths}
          selectedMonth={selectedMonth}
          onMonthChange={setSelectedMonth}
          showButton={false}
        />

        <BudgetOverviewCard
          budgetUsedPercentage={budgetUsedPercentage}
          totalExpenses={totalExpenses}
          remainingBudget={remainingBudget}
          dailyAverageSpend={dailyAverageSpend}
        />

        <SpendingPaceChart
          dailySpending={dailySpending}
          totalBudget={analysisStats.totalBudget}
          selectedMonth={selectedMonth}
        />

        <WeeklyExpensesCard
          weeklyExpenses={weeklyExpenses}
          selectedMonth={selectedMonth}
        />

        <TopCategoriesCard topCategories={topCategories} />

        <TopExpensesCard topExpenses={topExpenses} />
      </div>
    </PageLayout>
  );
}
