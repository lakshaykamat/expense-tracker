package app.vercel.yourspendra.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import app.vercel.yourspendra.data.*
import java.time.YearMonth
import java.text.DecimalFormat

@Composable fun AnalysisScreen(data: ScreenData, month: String, change: (String) -> Unit) {
    val analysis = remember(data.expenses) { analyze(data.expenses) }
    Page {
        PageHeader("Insights")
        MonthPicker(month, change)
        if (!data.localMode && !data.cached) Notice("Monthly data is incomplete. Connect to refresh.")
        if (data.localMode || data.cached || data.expenses.isNotEmpty()) {
            Summary(analysis.total, data.budget, showUsageColor = true, tintTrack = true)
            if (analysis.total > 0) {
                SectionTitle("Weekly spending")
                Panel(contentPadding = 16.dp, spacing = 12.dp) {
                    WeeklySpending(month, analysis.weekly)
                }
                SectionTitle("Category breakdown")
                Panel(contentPadding = 16.dp, spacing = 12.dp) {
                    analysis.category.forEach { (category, amount) ->
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                CategoryBadge(category)
                                Spacer(Modifier.width(10.dp))
                                Text(category, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                                Text(displayMoney(amount), style = MaterialTheme.typography.titleSmall)
                            }
                            SpendingProgress(amount, analysis.total)
                        }
                    }
                }
                SectionTitle("Largest expenses")
                Panel(contentPadding = 16.dp, spacing = 12.dp) {
                    analysis.largest.forEachIndexed { index, expense ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            CategoryBadge(expense.category)
                            Spacer(Modifier.width(10.dp))
                            Text(expense.title, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                            Text(displayMoney(expense.amount), style = MaterialTheme.typography.titleSmall)
                        }
                        if (index < analysis.largest.lastIndex) HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = .5f))
                    }
                }
            } else {
                Panel(contentPadding = 16.dp) { MutedText("No spending recorded for this month.") }
            }
        }
        Spacer(Modifier.height(16.dp))
    }
}

@Composable private fun WeeklySpending(month: String, weekly: Map<Int, Double>) {
    val selected = YearMonth.parse(month)
    val today = java.time.LocalDate.parse(app.vercel.yourspendra.data.today())
    val current = YearMonth.from(today)
    val firstMonday = selected.atDay(1).with(java.time.temporal.TemporalAdjusters.previousOrSame(java.time.DayOfWeek.MONDAY))
    fun weekIndex(date: java.time.LocalDate) = java.time.temporal.ChronoUnit.DAYS.between(firstMonday, date).toInt() / 7 + 1
    val weeks = when {
        selected < current -> weekIndex(selected.atEndOfMonth())
        selected == current -> weekIndex(today)
        else -> 0
    }
    if (weeks == 0) {
        MutedText("No weeks have started this month yet.")
        return
    }
    val max = (1..weeks).maxOfOrNull { weekly[it] ?: 0.0 }?.coerceAtLeast(1.0) ?: 1.0
    val line = MaterialTheme.colorScheme.primary
    val grid = MaterialTheme.colorScheme.outline.copy(alpha = .45f)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Canvas(Modifier.fillMaxWidth().height(120.dp)) {
            val inset = 8.dp.toPx()
            val height = size.height - inset * 2
            for (step in 0..3) {
                val y = inset + height * step / 3
                drawLine(grid, Offset(0f, y), Offset(size.width, y), strokeWidth = 1.dp.toPx())
            }
            val points = (1..weeks).map { week ->
                Offset(size.width * (week - .5f) / weeks,
                    inset + height * (1f - ((weekly[week] ?: 0.0) / max).toFloat().coerceIn(0f, 1f)))
            }
            val path = Path().apply {
                points.forEachIndexed { index, point ->
                    if (index == 0) moveTo(point.x, point.y) else lineTo(point.x, point.y)
                }
            }
            drawPath(path, line, style = Stroke(width = 2.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            points.forEach { drawCircle(line, radius = 4.dp.toPx(), center = it) }
        }
        Row(Modifier.fillMaxWidth()) {
            for (week in 1..weeks) {
                val amount = weekly[week] ?: 0.0
                val calendarWeek = firstMonday.plusWeeks((week - 1).toLong())
                    .get(java.time.temporal.WeekFields.ISO.weekOfWeekBasedYear())
                Column(Modifier.weight(1f).semantics { contentDescription = "Calendar week $calendarWeek, ${displayMoney(amount)}" },
                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("W$calendarWeek", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(compactAmount(amount), style = MaterialTheme.typography.labelSmall, maxLines = 1)
                }
            }
        }
    }
}

private fun compactAmount(value: Double): String {
    val format = DecimalFormat("0.#")
    return when {
        value >= 10_000_000 -> "₹${format.format(value / 10_000_000)}Cr"
        value >= 100_000 -> "₹${format.format(value / 100_000)}L"
        value >= 1_000 -> "₹${format.format(value / 1_000)}k"
        else -> "₹${format.format(value)}"
    }
}
