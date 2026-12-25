package app.vercel.yourspendra.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.unit.dp
import app.vercel.yourspendra.data.*

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun ExpenseSearchScreen(
    data: ScreenData, month: String, changeMonth: (String) -> Unit, back: () -> Unit,
    edit: (Expense) -> Unit, delete: (Expense) -> Unit
) {
    var query by rememberSaveable { mutableStateOf("") }
    var category by rememberSaveable { mutableStateOf("") }
    var expanded by remember { mutableStateOf(false) }
    val searchFocus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    val ordered = remember(data.expenses) { data.expenses.orderedExpenses() }
    val results = remember(ordered, query, category) {
        val term = query.trim()
        ordered.filter { expense ->
            (category.isEmpty() || expense.category == category) &&
                (term.isEmpty() || expense.title.contains(term, ignoreCase = true) ||
                    expense.description?.contains(term, ignoreCase = true) == true ||
                    expense.category?.contains(term, ignoreCase = true) == true)
        }
    }
    Box(Modifier.fillMaxSize(), contentAlignment = androidx.compose.ui.Alignment.TopCenter) {
        LazyColumn(Modifier.widthIn(max = 640.dp).fillMaxSize(),
            contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    PageHeader("Search expenses", back)
                    MonthPicker(month, changeMonth)
                    OutlinedTextField(query, { query = it }, Modifier.fillMaxWidth().focusRequester(searchFocus), singleLine = true,
                        placeholder = { Text("Search expenses") },
                        leadingIcon = { Icon(Icons.Default.Search, null) },
                        trailingIcon = if (query.isNotEmpty()) { { IconButton(onClick = { query = "" }) {
                            Icon(Icons.Default.Close, "Clear search")
                        } } } else null)
                    ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { expanded = it }) {
                        OutlinedTextField(category.ifEmpty { "All categories" }, {}, readOnly = true,
                            modifier = Modifier.fillMaxWidth().menuAnchor(), label = { Text("Category") },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded) })
                        ExposedDropdownMenu(expanded, onDismissRequest = { expanded = false }) {
                            (listOf("") + categories).forEach { option ->
                                DropdownMenuItem(text = { Text(option.ifEmpty { "All categories" }) },
                                    onClick = { category = option; expanded = false })
                            }
                        }
                    }
                    SectionTitle("Results")
                    if (results.isEmpty()) Empty("No matching expenses.")
                }
            }
            items(results, key = { it._id }) { expense ->
                ExpenseRow(expense, { edit(expense) }, { delete(expense) }, showActions = false)
            }
        }
    }
    LaunchedEffect(searchFocus) {
        searchFocus.requestFocus()
        keyboard?.show()
    }
}
