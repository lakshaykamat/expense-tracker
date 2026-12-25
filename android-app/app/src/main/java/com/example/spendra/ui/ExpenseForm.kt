package com.example.spendra.ui

import android.app.DatePickerDialog
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.luminance
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
    import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.example.spendra.data.*
import java.time.LocalDate

@Composable fun FormLabel(text: String) {
    Text(text, style = MaterialTheme.typography.titleSmall)
}
@Composable fun FormField(value: String, change: (String) -> Unit, hint: String, modifier: Modifier = Modifier,
    keyboard: KeyboardType = KeyboardType.Text, password: Boolean = false, error: String? = null) {
    OutlinedTextField(value, change, modifier.fillMaxWidth(), placeholder = { Text(hint) },
        singleLine = true, shape = RoundedCornerShape(7.dp),
        isError = error != null, supportingText = error?.let { { Text(it) } },
        visualTransformation = if (password) androidx.compose.ui.text.input.PasswordVisualTransformation()
            else androidx.compose.ui.text.input.VisualTransformation.None,
        keyboardOptions = KeyboardOptions(keyboardType = keyboard))
}
@Composable fun ExpenseDialog(
    expense: Expense?, candidate: Candidate?, dismiss: () -> Unit,
    saving: Boolean = false, saveError: String? = null, save: (ExpenseInput) -> Unit
) {
    var title by rememberSaveable { mutableStateOf(expense?.title ?: candidate?.title.orEmpty()) }
    var amount by rememberSaveable { mutableStateOf((expense?.amount ?: candidate?.amount)?.let {
        java.math.BigDecimal.valueOf(it).stripTrailingZeros().toPlainString()
    }.orEmpty()) }
    var date by rememberSaveable { mutableStateOf(expense?.date?.take(10) ?: candidate?.date ?: today()) }
    var description by rememberSaveable { mutableStateOf(expense?.description.orEmpty()) }
    var category by rememberSaveable { mutableStateOf(expense?.category?.takeIf { it in categories } ?: "Miscellaneous") }
    var submitted by rememberSaveable { mutableStateOf(false) }
    val amountFocus = remember { FocusRequester() }
    val titleFocus = remember { FocusRequester() }
    val descriptionFocus = remember { FocusRequester() }
    val value = amount.toDoubleOrNull()
    val titleError = if (submitted && title.trim().length !in 3..100) "Title must be 3–100 characters." else null
    val amountError = if (submitted && (value == null || !value.isFinite() || value < 0.01)) "Enter an amount of at least 0.01." else null
    val descriptionError = if (submitted && description.length > 500) "Description must be at most 500 characters." else null
    var otherError by remember { mutableStateOf<String?>(null) }
    val context = LocalContext.current
    fun submit() {
        submitted = true
        otherError = validateExpense(title, value, date, category, description)
        when {
            title.trim().length !in 3..100 -> { otherError = null; titleFocus.requestFocus() }
            value == null || !value.isFinite() || value < 0.01 -> { otherError = null; amountFocus.requestFocus() }
            description.length > 500 -> { otherError = null; descriptionFocus.requestFocus() }
            otherError == null -> save(ExpenseInput(title.trim(), value!!, description.trim(), category, date))
        }
    }
    Dialog(onDismissRequest = dismiss, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        val keyboard = LocalSoftwareKeyboardController.current
        LaunchedEffect(Unit) {
            if (expense == null && candidate == null) {
                withFrameNanos { }
                amountFocus.requestFocus()
                keyboard?.show()
            }
        }
        val view = LocalView.current
        val window = (view.parent as? DialogWindowProvider)?.window
        val lightBackground = MaterialTheme.colorScheme.background.luminance() > 0.5f
        SideEffect {
            if (window != null) {
                WindowCompat.getInsetsController(window, view).apply {
                    isAppearanceLightStatusBars = lightBackground
                    isAppearanceLightNavigationBars = lightBackground
                }
            }
        }
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            Column(Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal = 16.dp)) {
                Row(Modifier.fillMaxWidth().heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = dismiss) { Icon(Icons.Default.ArrowBack, "Back") }
                    Text(if (candidate != null) "Review transaction" else if (expense != null) "Edit expense" else "Add expense",
                        style = MaterialTheme.typography.titleLarge)
                }
                Column(Modifier.weight(1f).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (candidate != null) Notice(
                        if (candidate.source == "mobile_sms") "SMS detected · ${candidate.sender}"
                        else "Payment detected · ${candidate.sender}"
                    )
                    Column(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        MutedText("Amount")
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("₹", style = MaterialTheme.typography.headlineLarge)
                            BasicTextField(amount, { amount = it }, Modifier.focusRequester(amountFocus).widthIn(min = 32.dp, max = 220.dp).width(IntrinsicSize.Min),
                                singleLine = true, textStyle = MaterialTheme.typography.headlineLarge.copy(
                                    color = MaterialTheme.colorScheme.onSurface),
                                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                        }
                        amountError?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }

                    }
                    FormLabel("Merchant / title")
                    FormField(title, { title = it }, "Enter merchant or title", Modifier.focusRequester(titleFocus), error = titleError)
                    FormLabel("Category")
                    Box(Modifier.fillMaxWidth()) {
                        val columns = 2
                        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            categories.chunked(columns).forEach { row ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    row.forEach { c ->
                                        val active = category == c
                                        AssistChip(
                                            onClick = { category = c },
                                            modifier = Modifier.weight(1f).semantics { selected = active },
                                            label = { Text(c, style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp)) },
                                            leadingIcon = { Icon(categoryIcon(c), null, Modifier.size(16.dp)) },
                                            shape = RoundedCornerShape(6.dp),
                                            colors = AssistChipDefaults.assistChipColors(
                                                containerColor = if (active) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surface,
                                                labelColor = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                                leadingIconContentColor = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                                            ),
                                            border = BorderStroke(1.dp, if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline)
                                        )
                                    }
                                    repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
                                }
                            }
                        }
                    }
                    FormLabel("Date")
                    OutlinedButton(onClick = {
                        val d = runCatching { LocalDate.parse(date) }.getOrDefault(LocalDate.now())
                        DatePickerDialog(context, { _, y, m, day -> date = LocalDate.of(y, m + 1, day).toString() },
                            d.year, d.monthValue - 1, d.dayOfMonth).show()
                    }, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(7.dp)) {
                        Text(date, Modifier.weight(1f)); Icon(Icons.Default.DateRange, "Choose date", Modifier.size(20.dp))
                    }
                    FormLabel("Description (optional)")
                    OutlinedTextField(description, { description = it }, Modifier.fillMaxWidth().focusRequester(descriptionFocus), minLines = 2,
                        isError = descriptionError != null, supportingText = descriptionError?.let { { Text(it) } },
                        shape = RoundedCornerShape(7.dp), placeholder = { Text("Add a description") })
                    otherError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                }
                saveError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                Button(onClick = { submit() }, enabled = !saving, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                    shape = RoundedCornerShape(8.dp)) {
                    Text(if (saving) "Saving…" else if (candidate != null) "Confirm transaction" else if (expense != null) "Save changes" else "Save expense")
                }
            }
        }
    }
}
