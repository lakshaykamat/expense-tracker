package com.example.spendra.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.example.spendra.data.*
import java.time.YearMonth

@Composable fun AnalysisScreen(data: ScreenData, month: String, change: (String) -> Unit) {
    val analysis = remember(data.expenses) { analyze(data.expenses) }
    val current = currentMonth()
    val previous = shiftMonth(current, -1)
    Page {
        PageHeader("Insights")
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("This month" to current, "Last month" to previous).forEach { (label, value) ->
                FilterChip(selected = month == value, onClick = { change(value) }, label = { Text(label) })
            }
        }
        MonthPicker(month, change)
        if (!data.cached) Notice("Monthly data is incomplete. Connect to refresh.")
        Panel {
            SectionTitle("Total: ${displayMoney(analysis.total)}")
            data.budget?.let { b ->
                if (b.limit > 0) MutedText("Budget progress: ${(analysis.total / b.limit * 100).toInt()}% used")
            }
            if (analysis.total == 0.0) Empty("No spending recorded.")
            else {
                val weeks = (YearMonth.parse(month).lengthOfMonth() + 6) / 7
                val max = analysis.weekly.values.maxOrNull()?.coerceAtLeast(1.0) ?: 1.0
                val palette = listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.onSurfaceVariant,
                    MaterialTheme.colorScheme.primary.copy(alpha = .65f), MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .5f))
                val groups = remember(data.expenses, weeks) {
                    (1..weeks).associateWith { week ->
                        data.expenses.filter { e ->
                            val day = e.date.take(10).substringAfterLast('-').toIntOrNull()
                            day != null && (day - 1) / 7 + 1 == week
                        }.groupBy { it.category ?: "Miscellaneous" }.mapValues { it.value.sumOf { e -> e.amount } }
                    }
                }
                val categories = analysis.category.keys.toList()
                Canvas(Modifier.fillMaxWidth().height(130.dp).semantics {
                    contentDescription = "Weekly spending. " + analysis.weekly.entries.joinToString { "Week ${it.key}: ${displayMoney(it.value)}" }
                }) {
                    val width = size.width / weeks
                    for (week in 1..weeks) {
                        var bottom = size.height
                        val group = groups[week].orEmpty()
                        categories.forEachIndexed { index, category ->
                            val height = ((group[category] ?: 0.0) / max * size.height).toFloat()
                            if (height > 0) {
                                bottom -= height
                                drawRect(palette[index % palette.size], Offset((week - 1) * width + width * .22f, bottom),
                                    Size(width * .56f, height))
                            }
                        }
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceAround) {
                    for (week in 1..weeks) MutedText("W$week")
                }
            }
        }
        SectionTitle("Category breakdown")
        if (analysis.category.isEmpty()) Empty("No categories yet.")
        analysis.category.forEach { (category, amount) ->
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                ItemLine(category, "${(amount / analysis.total * 100).toInt()}% · ${displayMoney(amount)}")
                SpendingProgress(amount, analysis.total)
            }
        }
        SectionTitle("Largest expenses")
        if (analysis.largest.isEmpty()) Empty("No expenses yet.")
        analysis.largest.forEach { ItemLine(it.title, displayMoney(it.amount)) }
        SectionTitle("Weekly totals")
        analysis.weekly.forEach { (week, amount) -> ItemLine("Week $week", displayMoney(amount)) }
    }
}
