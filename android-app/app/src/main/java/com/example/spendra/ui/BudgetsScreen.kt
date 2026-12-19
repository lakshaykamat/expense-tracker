package com.example.spendra.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.example.spendra.data.*

@Composable fun BudgetsScreen(data: ScreenData, month: String, changeMonth: (String) -> Unit, edit: () -> Unit) {
    Page {
        PageHeader("Budgets")
        MonthPicker(month, changeMonth)
        val budget = data.budget
        if (!data.cached) Notice("Monthly data is incomplete. Connect to refresh.")
        if (budget == null) {
            Panel(contentPadding = 20.dp, spacing = 12.dp) {
                SectionTitle("Monthly budget")
                MutedText("No budget for this month.")
                Button(onClick = edit) { Text("Create budget") }
            }
        } else {
            val spent = data.expenses.sumOf { it.amount }
            val remaining = budget.limit - spent
            Panel(contentPadding = 20.dp, spacing = 12.dp) {
                MutedText("Monthly budget")
                Text(displayMoney(budget.limit), style = MaterialTheme.typography.headlineLarge)
                SpendingProgress(spent, budget.limit)
                ItemLine("Spent", displayMoney(spent))
                if (remaining < 0) ItemLine("Over budget", displayMoney(-remaining))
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
            budget.essentialItems.forEach { item ->
                val itemSpent = data.expenses.filter { it.category?.equals(item.name, ignoreCase = true) == true }.sumOf { it.amount }
                BudgetItemCard(item, itemSpent)
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable private fun BudgetItemCard(item: EssentialItem, spent: Double) {
    Panel(contentPadding = 12.dp, spacing = 8.dp) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            CategoryBadge(categories.firstOrNull { it.equals(item.name, ignoreCase = true) } ?: item.name)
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
