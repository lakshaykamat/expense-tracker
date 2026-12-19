package com.example.spendra.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.example.spendra.data.*
import java.time.YearMonth
import java.text.DecimalFormat

@Composable fun AnalysisScreen(data: ScreenData, month: String, change: (String) -> Unit) {
    val analysis = remember(data.expenses) { analyze(data.expenses) }
    Page {
        PageHeader("Insights")
        MonthPicker(month, change)
        if (!data.cached) Notice("Monthly data is incomplete. Connect to refresh.")
        if (data.cached || data.expenses.isNotEmpty()) {
            Summary(analysis.total, data.budget)
            if (analysis.total > 0) {
                SectionTitle("Weekly spending")
                Panel(contentPadding = 16.dp, spacing = 10.dp) {
                    WeeklySpending(month, analysis.weekly)
                }
                SectionTitle("Category breakdown")
                Panel(contentPadding = 16.dp, spacing = 14.dp) {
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
                Panel(contentPadding = 16.dp, spacing = 8.dp) {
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
    val weeks = (YearMonth.parse(month).lengthOfMonth() + 6) / 7
    val max = weekly.values.maxOrNull()?.coerceAtLeast(1.0) ?: 1.0
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for (week in 1..weeks) {
            val amount = weekly[week] ?: 0.0
            Column(Modifier.weight(1f).semantics { contentDescription = "Week $week, ${displayMoney(amount)}" },
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Box(Modifier.fillMaxWidth().height(100.dp), contentAlignment = Alignment.BottomCenter) {
                    if (amount > 0) Box(Modifier.fillMaxWidth(.65f).fillMaxHeight((amount / max).toFloat().coerceIn(0f, 1f))
                        .clip(RoundedCornerShape(topStart = 5.dp, topEnd = 5.dp)).background(MaterialTheme.colorScheme.primary))
                }
                Text("W$week", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(compactAmount(amount), style = MaterialTheme.typography.labelSmall, maxLines = 1)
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
