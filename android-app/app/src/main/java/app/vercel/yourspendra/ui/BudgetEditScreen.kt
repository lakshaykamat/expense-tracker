package app.vercel.yourspendra.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import app.vercel.yourspendra.data.*
import java.util.UUID
import kotlinx.coroutines.launch

@Stable private class BudgetDraft(val id: String = UUID.randomUUID().toString(), name: String = "", amount: String = "", category: String = "") {
    var name by mutableStateOf(name)
    var amount by mutableStateOf(amount)
    var category by mutableStateOf(category)
}

private val draftSaver = listSaver<SnapshotStateList<BudgetDraft>, String>(
    save = { list -> list.flatMap { listOf(it.id, it.name, it.amount, it.category) } },
    restore = { values -> values.chunked(4).map { BudgetDraft(it[0], it[1], it[2], it[3]) }.toMutableStateList() }
)

@Composable fun BudgetEditScreen(
    budget: Budget?, dismiss: () -> Unit, saving: Boolean, saveError: String?,
    save: (List<EssentialItem>) -> Unit
) {
    val drafts = rememberSaveable(saver = draftSaver) {
        (budget?.essentialItems?.map { item ->
            BudgetDraft(name = item.name, amount = item.amount?.let {
                java.math.BigDecimal.valueOf(it).stripTrailingZeros().toPlainString()
            }.orEmpty(), category = item.category.orEmpty())
        }?.ifEmpty { listOf(BudgetDraft()) } ?: listOf(BudgetDraft())).toMutableStateList()
    }
    var submitted by rememberSaveable { mutableStateOf(false) }
    val duplicates by remember(drafts) { derivedStateOf {
        if (!submitted) emptySet() else drafts.groupingBy { it.name.trim().lowercase() }.eachCount().filterValues { it > 1 }.keys
    } }
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()
    BackHandler(enabled = saving) { }
    Column(Modifier.fillMaxSize().imePadding()) {
        Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
            PageHeader(if (budget == null) "Create budget" else "Edit budget", back = { if (!saving) dismiss() })
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = listState,
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)) {
            itemsIndexed(drafts, key = { _, item -> item.id }) { index, item ->
                Panel(contentPadding = 16.dp, spacing = 12.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        CategoryBadge(item.category.ifEmpty { null })
                        Spacer(Modifier.width(12.dp))
                        Text(item.name.ifBlank { "Item ${index + 1}" }, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                        IconButton(enabled = !saving, onClick = { drafts.remove(item) }) {
                            Icon(Icons.Default.Delete, "Remove item ${index + 1}", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    BudgetItemFields(item, submitted, { name -> name in duplicates }, saving)
                }
            }
            item {
                FilledTonalButton(enabled = !saving, onClick = {
                    drafts.add(BudgetDraft())
                    scope.launch { listState.scrollToItem(drafts.lastIndex) }
                }, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Default.Add, null)
                    Spacer(Modifier.width(8.dp))
                    Text("Add item")
                }
            }
        }
        HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = .4f))
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            saveError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            Button(enabled = !saving, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp), onClick = {
                submitted = true
                val names = drafts.groupingBy { it.name.trim().lowercase() }.eachCount()
                val invalid = drafts.indexOfFirst { it.name.trim().length !in 3..100 ||
                    (names[it.name.trim().lowercase()] ?: 0) > 1 || invalidAmount(it.amount) }
                if (invalid >= 0) scope.launch { listState.scrollToItem(invalid) }
                else save(drafts.map { EssentialItem(it.name.trim(), it.amount.toDoubleOrNull(), it.category.ifEmpty { null }) })
            }, shape = RoundedCornerShape(12.dp)) { Text(if (saving) "Saving…" else "Save budget", style = MaterialTheme.typography.titleMedium) }
        }
    }
}

private fun invalidAmount(value: String): Boolean = value.isNotBlank() &&
    (value.toDoubleOrNull()?.let { it.isFinite() && it >= .01 } != true)

@OptIn(ExperimentalMaterial3Api::class)
@Composable private fun BudgetItemFields(item: BudgetDraft, submitted: Boolean, duplicate: (String) -> Boolean, saving: Boolean) {
    val nameError = when {
        !submitted -> null
        item.name.trim().length !in 3..100 -> "Enter a name with 3–100 characters."
        duplicate(item.name.trim().lowercase()) -> "Use a unique item name."
        else -> null
    }
    val amountError = if (submitted && invalidAmount(item.amount)) "Enter an amount of at least 0.01." else null
    OutlinedTextField(item.name, { item.name = it }, Modifier.fillMaxWidth(), label = { Text("Item name") },
        singleLine = true, enabled = !saving, isError = nameError != null, supportingText = nameError?.let { { Text(it) } },
        shape = RoundedCornerShape(12.dp))
    var expanded by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { if (!saving) expanded = it }) {
        OutlinedTextField(value = item.category.ifEmpty { "Match by name" }, onValueChange = {}, readOnly = true,
            modifier = Modifier.fillMaxWidth().menuAnchor(), label = { Text("Category (optional)") },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded) }, shape = RoundedCornerShape(12.dp))
        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            (listOf("") + categories).forEach { category ->
                DropdownMenuItem(text = { Text(category.ifEmpty { "Match by name" }) },
                    onClick = { item.category = category; expanded = false })
            }
        }
    }
    OutlinedTextField(item.amount, { item.amount = it }, Modifier.fillMaxWidth(), label = { Text("Limit (optional)") },
        prefix = { Text("₹ ") }, singleLine = true, enabled = !saving,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
        isError = amountError != null, supportingText = amountError?.let { { Text(it) } }, shape = RoundedCornerShape(12.dp))
}
