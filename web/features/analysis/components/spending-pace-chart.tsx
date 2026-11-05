"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltipContent,
  type ChartConfig,
} from "@/shared/components/ui/chart";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { formatCurrency } from "@/utils/currency.utils";
import type { DailySpending } from "@/types";

interface SpendingPaceChartProps {
  dailySpending: DailySpending[];
  totalBudget: number;
  selectedMonth: string;
}

interface SpendingPacePoint {
  day: number;
  dateLabel: string;
  cumulativeSpend: number;
  monthlyBudget: number;
}

const chartConfig = {
  cumulativeSpend: {
    label: "Actual spend",
    color: "var(--chart-2)",
  },
  monthlyBudget: {
    label: "Monthly budget",
    color: "var(--chart-1)",
  },
} satisfies ChartConfig;

const compactCurrency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 1,
});

function getMonthDayCount(month: string): number {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
}

function formatDateLabel(month: string, day: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber - 1, day)).toLocaleDateString(
    "en-IN",
    { day: "numeric", month: "short", timeZone: "UTC" },
  );
}

export function SpendingPaceChart({
  dailySpending,
  totalBudget,
  selectedMonth,
}: SpendingPaceChartProps) {
  const daysInMonth = getMonthDayCount(selectedMonth);
  const currentMonth = new Date().toISOString().slice(0, 7);
  const lastDay =
    selectedMonth === currentMonth ? new Date().getUTCDate() : daysInMonth;
  const spendingByDay = new Map<number, number>(
    dailySpending.map(({ day, spending }) => [day, spending] as const),
  );
  let cumulativeSpend = 0;

  const chartData: SpendingPacePoint[] = Array.from(
    { length: lastDay },
    (_, index) => {
      const day = index + 1;
      cumulativeSpend += spendingByDay.get(day) ?? 0;
      return {
        day,
        dateLabel: formatDateLabel(selectedMonth, day),
        cumulativeSpend,
        monthlyBudget: totalBudget,
      };
    },
  );

  const axisTicks = chartData
    .filter(
      ({ day }) =>
        lastDay <= 7 || day === 1 || day % 5 === 0 || day === lastDay,
    )
    .map(({ day }) => day);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle>Cumulative spending</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <ChartContainer
          config={chartConfig}
          className="aspect-auto h-56 w-full sm:h-72"
        >
          <LineChart
            data={chartData}
            margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
          >
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey="day"
              ticks={axisTicks}
              tickLine={false}
              axisLine={false}
              tickMargin={6}
              tickFormatter={(day: number) => String(day)}
            />
            <YAxis
              width={52}
              tickLine={false}
              axisLine={false}
              tickMargin={4}
              tickFormatter={(value: number) => compactCurrency.format(value)}
            />
            <RechartsTooltip
              cursor={{ strokeDasharray: "3 3" }}
              content={
                <ChartTooltipContent
                  labelFormatter={(_label, payload) => {
                    const dateLabel = payload?.[0]?.payload?.dateLabel;
                    return typeof dateLabel === "string"
                      ? dateLabel
                      : "Day " + _label;
                  }}
                  formatter={(value, name) => (
                    <div className="flex min-w-44 items-center justify-between gap-4">
                      <span className="text-muted-foreground">{name}</span>
                      <span className="font-mono font-medium">
                        {formatCurrency(Number(value))}
                      </span>
                    </div>
                  )}
                />
              }
            />
            <ChartLegend
              verticalAlign="top"
              content={
                <ChartLegendContent className="w-full flex-wrap justify-start gap-x-4 gap-y-2 pb-3 pt-0 sm:justify-end" />
              }
            />
            <Line
              type="linear"
              dataKey="monthlyBudget"
              name="Monthly budget"
              stroke="var(--color-monthlyBudget)"
              strokeDasharray="6 4"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
            <Line
              type="monotone"
              dataKey="cumulativeSpend"
              name="Actual spend"
              stroke="var(--color-cumulativeSpend)"
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
