package com.example.spendra.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.example.spendra.data.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable fun DataToolsScreen(vm: TrackerViewModel, data: ScreenData, back: () -> Unit) {
    val context = LocalContext.current
    var preview by remember { mutableStateOf<List<ExpenseInput>?>(null) }
    val export = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { uri ->
        if (uri != null) vm.action {
            val csv = vm.repo.export()
            withContext(Dispatchers.IO) {
                context.contentResolver.openOutputStream(uri)?.bufferedWriter()?.use { it.write(csv) }
                    ?: error("Unable to open destination.")
            }
        }
    }
    val import = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) vm.action {
            val content = withContext(Dispatchers.IO) {
                context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { reader ->
                    val buffer = CharArray(4096)
                    val text = StringBuilder()
                    while (true) {
                        val read = reader.read(buffer)
                        if (read < 0) break
                        text.append(buffer, 0, read)
                        require(text.length <= 5_000_000) { "CSV file is too large." }
                    }
                    text.toString()
                } ?: error("Unable to open file.")
            }
            preview = SpendraCsv.parse(content)
        }
    }
    Page {
        PageHeader("Data tools", back = back)
        Column(Modifier.fillMaxWidth()) {
            SettingsItem(
                icon = Icons.Default.UploadFile,
                title = "Import CSV",
                onClick = { import.launch(arrayOf("text/*", "application/csv", "application/vnd.ms-excel")) }
            )
            SettingsDivider()
            SettingsItem(
                icon = Icons.Default.Download,
                title = "Export CSV",
                onClick = { export.launch("spendra-export.csv") }
            )
        }
    }
    preview?.let { list ->
        AlertDialog(onDismissRequest = { preview = null }, title = { Text("Import expenses?") },
            text = { Text("${list.size} validated expenses will be added to your account.") },
            confirmButton = { TextButton(onClick = { vm.action { vm.repo.importExpenses(list); preview = null } }) { Text("Import") } },
            dismissButton = { TextButton(onClick = { preview = null }) { Text("Cancel") } })
    }
}
