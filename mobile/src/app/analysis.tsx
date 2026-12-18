import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { LayoutChangeEvent, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Line, Path, Text as SvgText } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingScreen } from '@/components/LoadingScreen';
import { MonthNavigator } from '@/components/MonthNavigator';
import { SkeletonBlock } from '@/components/SkeletonBlock';
import { useAuth } from '@/features/auth/AuthContext';
import { getAnalysis } from '@/features/expenses/api';
import type { BudgetAnalysis } from '@/features/budgets/types';
import { getErrorMessage } from '@/lib/api/errors';
import { currentUtcMonth, formatCurrency } from '@/lib/format';
import { useAppColors } from '@/theme/useAppColors';
import type { AppColors } from '@/theme/colors';
import { radii } from '@/theme/radii';

export default function AnalysisScreen() {
  const colors = useAppColors();
  const { state } = useAuth();
  const [month, setMonth] = useState(currentUtcMonth);
  const [data, setData] = useState<BudgetAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getAnalysis(month).then((result) => {
      if (active) {
        setData(result.value);
        setOffline(result.isOffline);
      }
    }).catch((reason: unknown) => {
      if (active) setError(getErrorMessage(reason));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [month]);

  if (state.status === 'loading') return <LoadingScreen />;
  if (state.status === 'signed-out') return <Redirect href="/sign-in" />;
  if (state.status === 'restore-error') return <Redirect href="/" />;

  const categories = data?.topCategories ?? [];
  const topExpenses = data?.topExpenses ?? [];
  const weekly = data?.weeklyExpenses ?? [];

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.pageTitle, { color: colors.text }]}>Insights</Text>
        <MonthNavigator month={month} onChange={setMonth} />
        {offline ? <Text style={[styles.offline, { color: colors.secondaryText }]}>Offline · showing saved analysis</Text> : null}
        {loading ? (
          <View accessibilityRole="progressbar" accessibilityLabel="Loading analysis">
            <SkeletonBlock style={{ width: '100%', height: 360, borderRadius: radii.card }} />
          </View>
        ) : error ? (
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>{error}</Text>
        ) : data ? (
          <>
            <View style={[styles.overview, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.overviewHeader}>
                <View style={styles.spendingSummary}>
                  <Text style={[styles.overviewLabel, { color: colors.secondaryText }]}>SPENT THIS MONTH</Text>
                  <Text style={[styles.totalSpent, { color: colors.text }]}>{formatCurrency(data.totalExpenses, 0)}</Text>
                </View>
                <View style={styles.percentSummary}>
                  <Text style={[styles.percent, { color: data.budgetUsedPercentage > 100 ? colors.error : colors.primary }]}>{data.budgetExists ? `${data.budgetUsedPercentage.toFixed(1)}%` : '—'}</Text>
                  <Text style={[styles.percentCaption, { color: colors.secondaryText }]}>{data.budgetExists ? 'budget used' : 'no budget'}</Text>
                </View>
              </View>
              {data.budgetExists ? <View style={[styles.progressTrack, { backgroundColor: colors.border }]}><View style={[styles.progressFill, { width: `${Math.max(0, Math.min(data.budgetUsedPercentage, 100))}%`, backgroundColor: colors.accent }]} /></View> : null}
              <View style={[styles.metrics, { borderTopColor: colors.border }]}>
                <MetricTile label="Remaining" value={data.budgetExists ? formatCurrency(data.remainingBudget, 0) : '—'} colors={colors} />
                <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />
                <MetricTile label="Daily Average" value={formatCurrency(data.dailyAverageSpend, 0)} colors={colors} />
              </View>
            </View>

            <CumulativeSpendingChart dailySpending={data.dailySpending ?? []} month={month} totalBudget={data.totalBudget} colors={colors} />

            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Weekly Expenses</Text>
              {weekly.length ? weekly.map((item) => (
                <View key={`${item.week}-${item.startDate}`} style={styles.listRow}>
                  <View style={styles.listLabel}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>Week {item.week}</Text>
                    <Text numberOfLines={1} style={[styles.dateRange, { color: colors.secondaryText }]}>{formatDateRange(item.startDate, item.endDate)}</Text>
                  </View>
                  <Text style={[styles.rowAmount, { color: colors.text }]}>{formatCurrency(item.amount, 0)}</Text>
                </View>
              )) : <Text style={[styles.emptyText, { color: colors.secondaryText }]}>No expenses</Text>}
            </View>

            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Top Categories</Text>
              {categories.length ? categories.map((item) => (
                <View key={item.category} style={styles.listRow}>
                  <View style={styles.listLabel}>
                    <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.text }]}>{item.category}</Text>
                  </View>
                  <Text style={[styles.rowAmount, { color: colors.text }]}>{formatCurrency(item.amount, 0)}</Text>
                </View>
              )) : <Text style={[styles.emptyText, { color: colors.secondaryText }]}>No spending categories</Text>}
            </View>

            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>Top Expenses</Text>
              {topExpenses.length ? topExpenses.map((item, index) => (
                <View key={`${item.title}-${index}`} style={styles.listRow}>
                  <View style={styles.listLabel}>
                    <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.text }]}>{item.title}</Text>
                  </View>
                  <Text style={[styles.rowAmount, { color: colors.text }]}>{formatCurrency(item.amount, 0)}</Text>
                </View>
              )) : <Text style={[styles.emptyText, { color: colors.secondaryText }]}>No expenses</Text>}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function MetricTile({ label, value, colors }: { label: string; value: string; colors: AppColors }) {
  return (
    <View style={styles.metric}>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.metricValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.metricLabel, { color: colors.secondaryText }]}>{label}</Text>
    </View>
  );
}

function CumulativeSpendingChart({ dailySpending, month, totalBudget, colors }: { dailySpending: Array<{ day: number; spending: number }>; month: string; totalBudget: number; colors: AppColors }) {
  const [width, setWidth] = useState(0);
  const daysInMonth = getMonthDayCount(month);
  const currentMonth = currentUtcMonth();
  const lastDay = month === currentMonth ? new Date().getUTCDate() : daysInMonth;
  const byDay = new Map(dailySpending.map(({ day, spending }) => [day, spending] as const));
  let runningTotal = 0;
  const points = Array.from({ length: lastDay }, (_, index) => {
    const day = index + 1;
    runningTotal += byDay.get(day) ?? 0;
    return { day, amount: runningTotal };
  });
  const maxValue = Math.max(totalBudget, ...points.map((point) => point.amount), 1);
  const tickStep = maxValue / 4;
  const chartHeight = 240;
  const plotLeft = 54;
  const plotRight = 10;
  const plotTop = 18;
  const plotBottom = 30;
  const plotWidth = Math.max(width - plotLeft - plotRight, 1);
  const plotHeight = chartHeight - plotTop - plotBottom;
  const x = (day: number) => plotLeft + ((day - 1) / Math.max(lastDay - 1, 1)) * plotWidth;
  const y = (amount: number) => plotTop + plotHeight - (amount / (maxValue * 1.08)) * plotHeight;
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(point.day)} ${y(point.amount)}`).join(' ');
  const tickDays = [...new Set([1, 5, 10, 15, 20, 25, lastDay].filter((day) => day <= lastDay))];

  function onLayout(event: LayoutChangeEvent) {
    setWidth(event.nativeEvent.layout.width);
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>Cumulative spending</Text>
      <View style={styles.legend}>
        <LegendItem label="Monthly budget" color={colors.secondaryText} colors={colors} dashed />
        <LegendItem label="Actual spend" color={colors.primary} colors={colors} />
      </View>
      <View onLayout={onLayout} style={styles.chart} accessible accessibilityRole="image" accessibilityLabel={`Cumulative spending chart. Current spending is ${formatCurrency(points[points.length - 1]?.amount ?? 0, 0)} against a budget of ${formatCurrency(totalBudget, 0)}.`}>
        {width > 0 ? (
          <Svg width={width} height={chartHeight}>
            {Array.from({ length: 5 }, (_, index) => {
              const amount = (maxValue * index) / 4;
              const tickY = y(amount);
              return (
                <G key={`tick-${index}`}>
                  <Line x1={plotLeft} x2={width - plotRight} y1={tickY} y2={tickY} stroke={colors.border} strokeDasharray="3 4" strokeWidth={1} />
                  <SvgText x={plotLeft - 6} y={tickY + 4} fill={colors.secondaryText} fontSize={10} textAnchor="end">{compactCurrency(amount)}</SvgText>
                </G>
              );
            })}
            {totalBudget > 0 ? <Line x1={plotLeft} x2={width - plotRight} y1={y(totalBudget)} y2={y(totalBudget)} stroke={colors.secondaryText} strokeDasharray="7 5" strokeWidth={2} /> : null}
            {points.length > 1 ? <Path d={path} fill="none" stroke={colors.primary} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" /> : null}
            {tickDays.map((day) => <SvgText key={day} x={x(day)} y={chartHeight - 7} fill={colors.secondaryText} fontSize={10} textAnchor="middle">{day}</SvgText>)}
          </Svg>
        ) : null}
      </View>
    </View>
  );
}

function LegendItem({ label, color, colors, dashed = false }: { label: string; color: string; colors: AppColors; dashed?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendLine, { borderColor: color, borderStyle: dashed ? 'dashed' : 'solid' }]} />
      <Text style={[styles.legendText, { color: colors.secondaryText }]}>{label}</Text>
    </View>
  );
}

function compactCurrency(value: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

function getMonthDayCount(month: string) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
}

function formatDateRange(start: string, end: string) {
  const format = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${format(start)} – ${format(end)}`;
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 20, paddingTop: 12, paddingBottom: 36, gap: 16, width: '100%', maxWidth: 600, alignSelf: 'center' },
  pageTitle: { fontSize: 27, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 },
  offline: { fontSize: 13 },
  overview: { padding: 18, borderRadius: radii.card, borderWidth: 1, gap: 14 },
  overviewHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 },
  spendingSummary: { flex: 1, gap: 3 },
  overviewLabel: { fontSize: 11, lineHeight: 16, letterSpacing: 0.7, fontWeight: '700' },
  totalSpent: { fontSize: 28, lineHeight: 36, fontWeight: '700', fontVariant: ['tabular-nums'] },
  percentSummary: { alignItems: 'flex-end', paddingBottom: 3, gap: 1 },
  percent: { fontSize: 19, lineHeight: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
  percentCaption: { fontSize: 11, lineHeight: 15 },
  progressTrack: { height: 8, borderRadius: radii.full, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: radii.full },
  metrics: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, gap: 14 },
  metric: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 3 },
  metricValue: { fontSize: 16, lineHeight: 21, fontWeight: '700', fontVariant: ['tabular-nums'] },
  metricLabel: { fontSize: 12, lineHeight: 17 },
  metricDivider: { width: StyleSheet.hairlineWidth, height: 34 },
  card: { borderWidth: 1, borderRadius: radii.card, padding: 16, gap: 14 },
  sectionTitle: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  legendLine: { width: 18, borderTopWidth: 2 },
  legendText: { fontSize: 12, lineHeight: 16 },
  chart: { width: '100%', height: 240 },
  listRow: { minHeight: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  listLabel: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowTitle: { flexShrink: 1, fontSize: 14, lineHeight: 20 },
  dateRange: { flexShrink: 1, fontSize: 12, lineHeight: 18 },
  rowAmount: { flexShrink: 0, fontSize: 14, lineHeight: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  emptyText: { fontSize: 14, lineHeight: 20 },
  error: { fontSize: 14, lineHeight: 20 },
});
