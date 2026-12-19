package com.example.spendra.ui

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.spendra.data.*
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

private data class ItemDraft(val name: String = "", val amount: String = "")
@Composable fun BudgetDialog(month: String, budget: Budget?, dismiss: () -> Unit, save: (List<EssentialItem>) -> Unit) {
    val drafts = remember { mutableStateListOf<ItemDraft>().apply {
        addAll(budget?.essentialItems?.map { ItemDraft(it.name, it.amount?.toString().orEmpty()) } ?: emptyList())
        if (isEmpty()) add(ItemDraft())
    } }
    var error by remember { mutableStateOf<String?>(null) }
    AlertDialog(onDismissRequest = dismiss, title = { Text("Budget · $month") }, text = {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            drafts.forEachIndexed { index, item ->
                OutlinedTextField(item.name, { drafts[index] = item.copy(name = it) }, label = { Text("Item name") }, singleLine = true)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(item.amount, { drafts[index] = item.copy(amount = it) }, Modifier.weight(1f),
                        label = { Text("Amount") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                    IconButton(onClick = { drafts.removeAt(index) }) { Icon(Icons.Default.Delete, "Remove item") }
                }
            }
            TextButton(onClick = { drafts.add(ItemDraft()) }) { Text("Add essential item") }
            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
    }, confirmButton = { TextButton(onClick = {
        val valid = drafts.all { it.name.trim().length in 3..100 && (it.amount.isBlank() || (it.amount.toDoubleOrNull()?.let { v -> v.isFinite() && v >= .01 } == true)) }
        if (!valid) error = "Enter valid names and positive amounts."
        else if (drafts.map { it.name.trim().lowercase() }.distinct().size != drafts.size) error = "Item names must be unique."
        else save(drafts.map { EssentialItem(it.name.trim(), it.amount.toDoubleOrNull()) })
    }) { Text("Save") } }, dismissButton = { TextButton(onClick = dismiss) { Text("Cancel") } })
}
