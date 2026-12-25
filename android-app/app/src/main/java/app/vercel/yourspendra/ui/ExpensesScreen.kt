package app.vercel.yourspendra.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import app.vercel.yourspendra.data.*
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.collect

@Composable fun ExpensesScreen(data: ScreenData, month: String, changeMonth: (String) -> Unit,
    review: () -> Unit, search: () -> Unit, edit: (Expense) -> Unit, delete: (Expense) -> Unit) {
    var expanded by rememberSaveable(month) { mutableStateOf(false) }
    var visibleCount by rememberSaveable(month) { mutableIntStateOf(20) }
    val listState = rememberLazyListState()
    val ordered = remember(data.expenses) { data.expenses.orderedExpenses() }
    val visible = remember(ordered, expanded, visibleCount) { ordered.take(if (expanded) visibleCount else 10) }
    LaunchedEffect(listState, expanded, visibleCount, ordered.size) {
        if (expanded && visibleCount < ordered.size) {
            snapshotFlow {
                val last = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: -1
                last >= visibleCount - 4
            }.distinctUntilChanged().collect { nearEnd ->
                if (nearEnd) visibleCount = (visibleCount + 20).coerceAtMost(ordered.size)
            }
        }
    }
    val spent = remember(data.expenses) { data.expenses.sumOf { it.amount } }
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
      LazyColumn(Modifier.widthIn(max = 640.dp).fillMaxSize(), state = listState,
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 88.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
       item {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
        Text(
            "Spendra",
            modifier = Modifier.weight(1f).heightIn(min = 48.dp).wrapContentHeight(Alignment.CenterVertically)
                .semantics { heading() },
            style = MaterialTheme.typography.headlineMedium.copy(
                brush = Brush.horizontalGradient(
                    listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.tertiary)
                )
            )
        )
        IconButton(onClick = search) { Icon(Icons.Default.Search, "Search expenses") }
        }
        MonthPicker(month, changeMonth)
        if (!data.localMode && !data.cached) Notice("Monthly data is incomplete. Connect to refresh.")
        if (data.localMode || data.cached || data.expenses.isNotEmpty()) Summary(spent, data.budget, showUsageColor = true, tintTrack = true)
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
            if (ordered.size > 10) TextButton(onClick = {
                expanded = !expanded
                if (!expanded) visibleCount = 20
            }) { Text(if (expanded) "See less" else "See all") }
        }
        if (ordered.isEmpty()) Empty("No expenses for this month.")
        }
       }
        items(visible, key = { it._id }) { e ->
            ExpenseRow(e, { edit(e) }, { delete(e) }, showActions = false)
        }
      }
    }
}
