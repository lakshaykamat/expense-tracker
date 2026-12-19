package com.example.spendra.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.example.spendra.data.*

@Composable fun ExpensesScreen(data: ScreenData, month: String, changeMonth: (String) -> Unit,
    review: () -> Unit, seeAll: () -> Unit, edit: (Expense) -> Unit, delete: (Expense) -> Unit) {
    Page {
        Text(
            "Spendra",
            modifier = Modifier.heightIn(min = 48.dp).wrapContentHeight(Alignment.CenterVertically)
                .semantics { heading() },
            style = MaterialTheme.typography.headlineMedium.copy(
                brush = Brush.horizontalGradient(
                    listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.tertiary)
                )
            )
        )
        MonthPicker(month, changeMonth)
        if (!data.cached) Notice("Monthly data is incomplete. Connect to refresh.")
        if (data.cached || data.expenses.isNotEmpty()) Summary(data.expenses.sumOf { it.amount }, data.budget)
        if (data.candidates.isNotEmpty()) {
            Surface(Modifier.fillMaxWidth().clickable(onClick = review),
                color = MaterialTheme.colorScheme.secondaryContainer, shape = MaterialTheme.shapes.small) {
                Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.NotificationsNone, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                    Text(if (data.candidates.size == 1) "  1 transaction to review" else "  ${data.candidates.size} transactions to review", Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
                    Icon(Icons.Default.ChevronRight, null)
                }
            }
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Recent expenses", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
            TextButton(onClick = seeAll) { Text("See all") }
        }
        if (data.expenses.isEmpty()) Empty("No expenses for this month.")
        data.expenses.orderedExpenses().take(5).forEach { e ->
            ExpenseRow(e, { edit(e) }, { delete(e) }, showActions = false)
        }
        Spacer(Modifier.height(64.dp))
    }
}
