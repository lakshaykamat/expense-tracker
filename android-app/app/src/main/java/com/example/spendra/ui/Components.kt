package com.example.spendra.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Dp
import com.example.spendra.data.*
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

internal const val UI_MOTION_MS = 140
private val pageInset = 16.dp
private val pageGap = 12.dp

@Composable fun Page(scrollable: Boolean = true, content: @Composable ColumnScope.() -> Unit) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        val scroll = rememberScrollState()
        Column(Modifier.widthIn(max = 640.dp).fillMaxSize()
            .then(if (scrollable) Modifier.verticalScroll(scroll) else Modifier)
            .padding(horizontal = pageInset, vertical = pageGap),
            verticalArrangement = Arrangement.spacedBy(pageGap), content = content)
    }
}
@Composable fun PageHeader(title: String, back: (() -> Unit)? = null, action: @Composable () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
        if (back != null) IconButton(onClick = back) { Icon(Icons.Default.ArrowBack, "Back") }
        Box(Modifier.weight(1f)) { ScreenTitle(title) }
        action()
    }
}
@Composable fun ScreenTitle(title: String) {
    Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineMedium)
}
@Composable fun SectionTitle(title: String) {
    Text(title, style = MaterialTheme.typography.titleMedium)
}
@Composable fun MutedText(text: String) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}
@Composable fun Panel(
    contentPadding: Dp = 12.dp,
    spacing: Dp = 6.dp,
    content: @Composable ColumnScope.() -> Unit
) {
    Surface(Modifier.fillMaxWidth(), shape = RoundedCornerShape(10.dp),
        color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)) {
        Column(Modifier.padding(contentPadding), verticalArrangement = Arrangement.spacedBy(spacing), content = content)
    }
}
@Composable fun Notice(message: String) {
    Surface(color = MaterialTheme.colorScheme.secondaryContainer, shape = RoundedCornerShape(8.dp), modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.NotificationsNone, null, Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text(message, style = MaterialTheme.typography.bodySmall)
        }
    }
}
@Composable fun ErrorNotice(message: String, dismiss: () -> Unit) {
    Surface(color = MaterialTheme.colorScheme.errorContainer, modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(message, Modifier.weight(1f), color = MaterialTheme.colorScheme.onErrorContainer)
            TextButton(onClick = dismiss) { Text("Dismiss") }
        }
    }
}
@Composable fun Empty(message: String) { MutedText(message) }
@Composable fun MonthPicker(month: String, change: (String) -> Unit) {
    val label = runCatching { YearMonth.parse(month).format(DateTimeFormatter.ofPattern("MMMM yyyy", Locale.getDefault())) }.getOrDefault(month)
    Surface(shape = RoundedCornerShape(8.dp), border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        color = MaterialTheme.colorScheme.surface, modifier = Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { change(shiftMonth(month, -1)) }) { Icon(Icons.Default.ChevronLeft, "Previous month") }
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.DateRange, null, Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Crossfade(label, animationSpec = tween(UI_MOTION_MS), label = "Month") { value ->
                    Text(value, style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center)
                }
            }
            IconButton(onClick = { change(shiftMonth(month, 1)) }) { Icon(Icons.Default.ChevronRight, "Next month") }
        }
    }
}
@Composable fun SpendingProgress(spent: Double, limit: Double) {
    val progress = if (limit > 0) (spent / limit).coerceIn(0.0, 1.0).toFloat() else 0f
    Box(Modifier.fillMaxWidth().height(5.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceVariant)) {
        Box(Modifier.fillMaxWidth(progress).fillMaxHeight().background(MaterialTheme.colorScheme.primary))
    }
}
@OptIn(ExperimentalLayoutApi::class)
@Composable fun Summary(spent: Double, budget: Budget?, budgetPage: Boolean = false) {
    Panel(contentPadding = if (budgetPage) 12.dp else 20.dp, spacing = if (budgetPage) 6.dp else 12.dp) {
        if (budgetPage) MutedText("Monthly budget")
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(if (budgetPage && budget != null) displayMoney(budget.limit) else displayMoney(spent),
                style = if (budgetPage) MaterialTheme.typography.headlineMedium else MaterialTheme.typography.headlineLarge,
                modifier = Modifier.weight(1f, fill = false))
            if (budgetPage && budget != null) {
                Spacer(Modifier.width(6.dp)); MutedText("spent ${displayMoney(spent)}")
            }
        }
        if (budget != null) {
            SpendingProgress(spent, budget.limit)
            FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
                verticalArrangement = Arrangement.spacedBy(4.dp)) {
                MutedText("${displayMoney(budget.limit - spent)} remaining")
                if (!budgetPage) MutedText("Budget · ${displayMoney(budget.limit)}")
            }
        } else MutedText("No monthly budget")
    }
}
@Composable fun ItemLine(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
        Text(value, style = MaterialTheme.typography.titleSmall)
    }
}
internal fun categoryIcon(category: String?): ImageVector = when (category) {
    "Food" -> Icons.Default.Restaurant
    "Fast Food" -> Icons.Default.LocalPizza
    "Housing" -> Icons.Default.Home
    "Transportation" -> Icons.Default.DirectionsCar
    "Travel" -> Icons.Default.Flight
    "Health & Fitness" -> Icons.Default.FitnessCenter
    "Financial" -> Icons.Default.AccountBalanceWallet
    "Family" -> Icons.Default.Groups
    "Relationship" -> Icons.Default.FavoriteBorder
    "Personal Care" -> Icons.Default.PersonOutline
    "Electronics" -> Icons.Default.Devices
    "Clothing" -> Icons.Default.Checkroom
    "Entertainment" -> Icons.Default.Movie
    "Education" -> Icons.Default.School
    else -> Icons.Default.ReceiptLong
}
@Composable fun CategoryBadge(category: String?) {
    Box(Modifier.size(36.dp).background(MaterialTheme.colorScheme.surfaceVariant, CircleShape), contentAlignment = Alignment.Center) {
        Icon(categoryIcon(category), null, Modifier.size(19.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
@Composable internal fun ExpenseRowContent(e: Expense, edit: () -> Unit, delete: () -> Unit, showActions: Boolean) {
    var menu by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().clickable(onClick = edit).padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically) {
        CategoryBadge(e.category)
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text(e.title, style = MaterialTheme.typography.titleSmall)
            MutedText("${expenseDateLabel(e.date)} · ${e.category ?: "Miscellaneous"}")
        }
        Text("−${displayMoney(e.amount)}", style = MaterialTheme.typography.titleSmall)
        if (showActions) Box {
            IconButton(onClick = { menu = true }, modifier = Modifier.size(40.dp)) { Icon(Icons.Default.MoreVert, "Expense actions", Modifier.size(18.dp)) }
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                DropdownMenuItem(text = { Text("Edit") }, onClick = { menu = false; edit() })
                DropdownMenuItem(text = { Text("Delete") }, onClick = { menu = false; delete() })
            }
        }
    }
}
@Composable fun Confirm(title: String, message: String, dismiss: () -> Unit, confirm: () -> Unit) {
    AlertDialog(onDismissRequest = dismiss, title = { Text(title) }, text = { Text(message) },
        confirmButton = { TextButton(onClick = confirm) { Text("Confirm", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton(onClick = dismiss) { Text("Cancel") } })
}



fun displayMoney(value: Double): String = java.text.NumberFormat.getCurrencyInstance(java.util.Locale("en", "IN")).apply {
    minimumFractionDigits = 0
    maximumFractionDigits = 2
}.format(value)



fun expenseDateLabel(value: String): String {
    val date = runCatching { java.time.LocalDate.parse(value.take(10)) }.getOrNull() ?: return value.take(10)
    val current = java.time.LocalDate.parse(today())
    return when (date) {
        current -> "Today"
        current.minusDays(1) -> "Yesterday"
        else -> date.format(DateTimeFormatter.ofPattern("MMM d", Locale.getDefault()))
    }
}
