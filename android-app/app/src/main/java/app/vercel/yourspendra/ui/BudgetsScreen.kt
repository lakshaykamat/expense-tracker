package app.vercel.yourspendra.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.vercel.yourspendra.data.*

@Composable fun BudgetsScreen(data: ScreenData, month: String, changeMonth: (String) -> Unit, edit: () -> Unit) {
    val budget = data.budget
    val spent = remember(data.expenses) { data.expenses.sumOf { it.amount } }
    val itemSpending = remember(data.expenses, budget?.essentialItems) {
        val items = budget?.essentialItems.orEmpty()
        val counts = items.mapNotNull { it.category?.lowercase() }.groupingBy { it }.eachCount()
        val totals = DoubleArray(items.size)
        data.expenses.forEach { expense ->
            val title = expense.title.trim().lowercase()
            val category = expense.category?.trim()?.lowercase()
            val categoryIndex = if (category == null) -1 else items.indexOfFirst { item ->
                item.category?.lowercase() == category &&
                    ((counts[category] ?: 0) == 1 || item.name.trim().lowercase() == title)
            }
            val index = if (categoryIndex >= 0) categoryIndex else items.indexOfFirst {
                it.category == null && it.name.trim().lowercase() == title
            }
            if (index >= 0) totals[index] += expense.amount
        }
        totals.toList()
    }
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
      LazyColumn(Modifier.widthIn(max = 640.dp).fillMaxSize(), contentPadding = PaddingValues(16.dp),
          verticalArrangement = Arrangement.spacedBy(12.dp)) {
       item {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        PageHeader("Budgets")
        MonthPicker(month, changeMonth)
        if (!data.localMode && !data.cached) Notice("Monthly data is incomplete. Connect to refresh.")
        if (budget == null) {
            Panel(contentPadding = 20.dp, spacing = 12.dp) {
                SectionTitle("Monthly budget")
                MutedText("No budget for this month.")
                Button(onClick = edit) { Text("Create budget") }
            }
        } else {
            val remaining = budget.limit - spent
            Panel(contentPadding = 20.dp, spacing = 12.dp) {
                Text(displayMoney(budget.limit), style = MaterialTheme.typography.headlineLarge)
                SpendingProgress(spent, budget.limit)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    MutedText("Spent · ${displayMoney(spent)}")
                    Text(if (remaining < 0) "${displayMoney(-remaining)} over budget" else "${displayMoney(remaining)} remaining",
                        style = MaterialTheme.typography.bodySmall,
                        color = if (remaining < 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("Essential items", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                TextButton(onClick = edit) {
                    Icon(Icons.Default.Edit, null, Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Edit budget")
                }
            }
            if (budget.essentialItems.isEmpty()) Empty("No essential items yet.")
        }
        }
       }
       if (budget != null) itemsIndexed(budget.essentialItems) { index, item ->
           BudgetItemCard(item, itemSpending[index])
       }
      }
    }
}

@Composable private fun BudgetItemCard(item: EssentialItem, spent: Double) {
    Panel(contentPadding = 12.dp, spacing = 8.dp) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            CategoryBadge(item.category ?: categories.firstOrNull { it.equals(item.name, ignoreCase = true) } ?: item.name)
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(item.name, style = MaterialTheme.typography.titleSmall)
                MutedText("${displayMoney(spent)} spent")
            }
            Text(item.amount?.let { displayMoney(it) } ?: "No limit", style = MaterialTheme.typography.titleSmall)
        }
        item.amount?.let { limit ->
            SpendingProgress(spent, limit)
            val remaining = limit - spent
            if (remaining < 0) MutedText("${displayMoney(-remaining)} over limit")
        }
    }
}
