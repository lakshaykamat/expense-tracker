package com.example.spendra.ui

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.*
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.content.Intent
import android.provider.Settings
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.example.spendra.notifications.DailySpendingReminder
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.spendra.BuildConfig
import com.example.spendra.data.*
import com.example.spendra.detection.upi.UpiDiagnostics
import java.text.DateFormat
import java.util.Date

@Composable fun SettingsScreen(
    vm: TrackerViewModel, data: ScreenData, user: Profile,
    review: () -> Unit, dataTools: () -> Unit, diagnostics: () -> Unit
) {
    val context = LocalContext.current
    val enabled by vm.smsEnabled.collectAsStateWithLifecycle()
    val upiEnabled by vm.upiEnabled.collectAsStateWithLifecycle()
    val upiAccessibilityEnabled by vm.upiAccessibilityEnabled.collectAsStateWithLifecycle()
    val upiDiagnostics = remember(context) { UpiDiagnostics.observe(context) }
    val lastUpiDiagnostic by upiDiagnostics.collectAsStateWithLifecycle()
    val syncing by vm.repo.syncing.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val actionError by vm.error.collectAsStateWithLifecycle()
    var smsDialog by remember { mutableStateOf(false) }
    var upiDialog by remember { mutableStateOf(false) }
    var openAccessibilityAfterNotificationPermission by remember { mutableStateOf(false) }
    var discard by remember { mutableStateOf(false) }
    var requestedMode by remember { mutableStateOf<AppMode?>(null) }

    var logout by remember { mutableStateOf(false) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) vm.refreshUpiSettings()
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    fun openAccessibilitySettings() {
        context.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
    }
    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (!granted) vm.error.value = "Detection is enabled. Review transactions in Spendra even with notifications off."
        if (openAccessibilityAfterNotificationPermission) {
            openAccessibilityAfterNotificationPermission = false
            openAccessibilitySettings()
        }
    }
    fun enableDetection() {
        vm.configureSms(true)
        smsDialog = false
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }
    val permissions = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            enableDetection()
        } else vm.error.value = "SMS permission was denied. Manual entry remains available."
    }
    var accountDetails by remember { mutableStateOf(false) }
    var syncDetails by remember { mutableStateOf(false) }
    Page {
        PageHeader("Settings")
        SettingsSection("Workspace") {
            Row(
                Modifier.fillMaxWidth().heightIn(min = 64.dp)
                    .toggleable(value = data.localMode, onValueChange = { enabled ->
                        requestedMode = if (enabled) AppMode.LOCAL else AppMode.CLOUD
                    }).padding(vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                SettingsIcon(Icons.Default.PhoneAndroid)
                Column(Modifier.weight(1f)) {
                    Text("Local Mode", style = MaterialTheme.typography.titleSmall)
                    MutedText(if (data.localMode) "Expenses and budgets stay on this device" else "Uses your cloud workspace and sync queue")
                }
                Switch(checked = data.localMode, onCheckedChange = null)
            }
        }
        SettingsSection("Account") {
            if (data.localMode) {
                SettingsItem(
                    icon = Icons.Default.PhoneAndroid,
                    title = "Local workspace",
                    subtitle = "Stored on this device",
                    onClick = {}
                )
            } else SettingsItem(
                    icon = Icons.Default.Person,
                    title = "Personal details",
                    subtitle = data.profile?.email ?: user.email,
                    onClick = { accountDetails = true }
                )
        }
        SettingsSection("Preferences") {
            DailyReminderSetting()
        }
        SettingsSection("Data") {
            if (!data.localMode) {
                SettingsItem(
                    icon = Icons.Default.Sync,
                    title = if (syncing) "Syncing" else "Synchronization",
                    onClick = { syncDetails = true }
                )
                SettingsDivider()
            }
            SettingsItem(
                icon = Icons.Default.ImportExport,
                title = "CSV import / export",
                onClick = dataTools
            )
        }
        SettingsSection("Transaction detection") {
            val toggleDetection = {
                if (enabled) vm.configureSms(false)
                else if (BuildConfig.SMS_ENABLED) smsDialog = true
                else vm.error.value = "SMS access is unavailable in this build."
                Unit
            }
            Row(
                Modifier.fillMaxWidth().heightIn(min = 64.dp)
                    .toggleable(value = enabled, onValueChange = { toggleDetection() })
                    .padding(vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                SettingsIcon(Icons.Default.Message)
                Column(Modifier.weight(1f)) {
                    Text("SMS detection", style = MaterialTheme.typography.titleSmall)
                }
                Switch(checked = enabled, onCheckedChange = null)
            }
            SettingsDivider()
            SettingsItem(
                icon = Icons.Default.Info,
                title = "SMS diagnostics",
                onClick = diagnostics
            )
            SettingsDivider()
            SettingsItem(
                icon = Icons.Default.NotificationsNone,
                title = "Review transactions",
                subtitle = "${data.candidates.size} pending review",
                onClick = review
            )
            SettingsDivider()
            Row(
                Modifier.fillMaxWidth().heightIn(min = 64.dp)
                    .toggleable(
                        value = upiEnabled,
                        onValueChange = { requested ->
                            if (requested) upiDialog = true else vm.configureUpi(false)
                        },
                    )
                    .padding(vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SettingsIcon(Icons.Default.AccountBalanceWallet)
                Column(Modifier.weight(1f)) {
                    Text("UPI payment detection", style = MaterialTheme.typography.titleSmall)
                    MutedText(when {
                        !upiEnabled -> "Detect supported outgoing PhonePe payments"
                        upiAccessibilityEnabled -> "PhonePe access is allowed"
                        else -> "Enable Spendra in Android accessibility settings"
                    })
                }
                Switch(
                    checked = upiEnabled,
                    onCheckedChange = null,
                )
            }
            SettingsItem(
                icon = Icons.Default.Accessibility,
                title = "Android accessibility settings",
                subtitle = if (upiAccessibilityEnabled) "Spendra is enabled" else "Spendra is not enabled",
                onClick = ::openAccessibilitySettings,
            )
            lastUpiDiagnostic?.let { diagnostic ->
                MutedText(
                    "Last UPI result · ${upiDiagnosticDescription(diagnostic.status)} · " +
                        DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(Date(diagnostic.recordedAt)),
                )
            }
        }
        OutlinedButton(
            onClick = { logout = true },
            modifier = Modifier.heightIn(min = 48.dp),
            shape = MaterialTheme.shapes.small,
            border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.error),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error)
        ) {
            Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = null, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
            Text("Sign out")
        }
    }
    if (accountDetails) AlertDialog(onDismissRequest = { accountDetails = false }, title = { Text("Personal details") },
        text = { Column {
            Text(data.profile?.email ?: user.email)
            data.profile?.createdAt?.let { Text("Joined ${it.take(10)}") }
            data.profile?.lastLoginAt?.let { Text("Last sign in ${it.take(10)}") }
        } }, confirmButton = { TextButton(onClick = { accountDetails = false }) { Text("Close") } })
    if (syncDetails && !data.localMode) AlertDialog(onDismissRequest = { syncDetails = false }, title = { Text("Synchronization") },
        text = { Column {
            Text(if (data.pending.isEmpty()) "No pending changes" else "${data.pending.size} pending changes")
            data.pending.filter { it.error != null }.forEach { Notice("${it.kind} · ${it.error}") }
        } }, confirmButton = { TextButton(onClick = {
            vm.action { vm.repo.retry(); vm.repo.sync(); vm.repo.loadMonth(vm.month.value) }; syncDetails = false
        }) { Text("Retry sync") } }, dismissButton = {
            if (data.pending.isNotEmpty()) TextButton(onClick = { syncDetails = false; discard = true }) { Text("Discard pending") }
            else TextButton(onClick = { syncDetails = false }) { Text("Close") }
        })

    if (smsDialog) AlertDialog(onDismissRequest = { smsDialog = false }, title = { Text("Enable SMS detection") }, text = {
        Text("Spendra checks incoming SMS on this device for debit alerts. Message text and sender IDs are never uploaded. You can pause detection anytime.")
    }, confirmButton = { TextButton(onClick = {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED) {
            enableDetection()
        } else {
            permissions.launch(Manifest.permission.RECEIVE_SMS)
        }
    }) { Text("Allow detection") } }, dismissButton = { TextButton(onClick = { smsDialog = false }) { Text("Cancel") } })
    if (upiDialog) AlertDialog(
        onDismissRequest = { upiDialog = false },
        title = { Text("Enable UPI payment detection") },
        text = {
            Text(
                "Android gives Spendra access to on-screen text in PhonePe while this service is enabled. " +
                "Spendra checks supported successful outgoing payment screens on this device and adds the payee, amount, and displayed date to Review. You choose whether to add it as an expense. " +
                    "Screen text is processed on-device and is not stored or uploaded. You can turn detection off in Spendra or Android settings.",
            )
        },
        confirmButton = {
            TextButton(onClick = {
                vm.configureUpi(true)
                upiDialog = false
                if (Build.VERSION.SDK_INT >= 33 &&
                    ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                ) {
                    openAccessibilityAfterNotificationPermission = true
                    notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                } else openAccessibilitySettings()
            }) { Text("Continue to Android settings") }
        },
        dismissButton = { TextButton(onClick = { upiDialog = false }) { Text("Cancel") } },
    )
    if (discard) Confirm("Discard pending changes?", "Local unsynced changes will be removed. This cannot undo changes already sent to the server.", { discard = false }) {
        vm.action { vm.repo.discard(); discard = false; vm.repo.loadMonth(vm.month.value) }
    }
    requestedMode?.let { next ->
        val enteringLocal = next == AppMode.LOCAL
        AlertDialog(
            onDismissRequest = { if (!busy) requestedMode = null },
            title = { Text(if (enteringLocal) "Turn on Local Mode?" else "Use cloud workspace?") },
            text = { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(if (enteringLocal)
                    "Spendra will download all expenses and budgets from your online account before switching. An internet connection is required. Your online account won’t change, and future Local Mode edits stay on this device."
                else
                    "Your online account and its pending changes will resume. Data created in Local Mode stays on this device and won’t be uploaded automatically. Cloud use may require an internet connection.")
                actionError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            } },
            confirmButton = { TextButton(enabled = !busy, onClick = {
                vm.action {
                    vm.repo.setMode(next)
                    requestedMode = null
                }
            }) { Text(if (busy) "Applying…" else if (enteringLocal) "Turn on Local Mode" else "Use cloud") } },
            dismissButton = { TextButton(enabled = !busy, onClick = { requestedMode = null }) { Text("Cancel") } }
        )
    }
    if (logout) Confirm("Sign out?", "Local data and cloud pending changes stay on this device. Signing in again requires an internet connection.", { logout = false }) {
        vm.action { vm.repo.logout(); logout = false }
    }

}

private fun upiDiagnosticDescription(status: String): String = when (status) {
    "NOT_PAYMENT" -> "not a completed payment screen"
    "NOT_OUTGOING" -> "outgoing payment could not be confirmed"
    "MISSING_AMOUNT" -> "amount not found"
    "AMBIGUOUS_AMOUNT" -> "more than one amount found"
    "MISSING_PAYEE" -> "payee not found"
    "AMBIGUOUS_PAYEE" -> "payee was unclear"
    "MISSING_DATE_TIME" -> "transaction time not found"
    "AMBIGUOUS_DATE_TIME" -> "transaction time was unclear"
    "INVALID_PAYMENT" -> "payment details were unclear"
    "TREE_LIMIT_REACHED", "TREE_READ_FAILED" -> "screen could not be read safely"
    "NO_ACTIVE_WINDOW" -> "payment app screen is unavailable"
    "QUEUED_FOR_REVIEW" -> "payment added to Review"
    "QUEUED_FOR_REVIEW_REQUESTED" -> "payment added to Review · notification sent"
    "QUEUED_FOR_REVIEW_PERMISSION_MISSING" -> "payment added to Review · notification permission missing"
    "QUEUED_FOR_REVIEW_DISABLED" -> "payment added to Review · notifications off"
    "QUEUED_FOR_REVIEW_CHANNEL_DISABLED" -> "payment added to Review · review alerts off"
    "QUEUED_FOR_REVIEW_FAILED" -> "payment added to Review · notification failed"
    "DUPLICATE" -> "payment already in Review"
    "WAITING_FOR_NEW_PAYMENT" -> "waiting for a new payment screen"
    "SIGNED_OUT" -> "sign in to review payments"
    "DETECTION_OFF" -> "detection is off"
    "SAVE_FAILED" -> "save failed"
    else -> status.lowercase().replace('_', ' ')
}

@Composable private fun DailyReminderSetting() {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var enabled by remember { mutableStateOf(DailySpendingReminder.enabled(context) && DailySpendingReminder.canNotify(context)) }
    var showSettings by remember { mutableStateOf(false) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted && DailySpendingReminder.canNotify(context)) {
            DailySpendingReminder.setEnabled(context, true)
            enabled = true
        } else showSettings = true
    }
    DisposableEffect(lifecycle, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                enabled = DailySpendingReminder.enabled(context) && DailySpendingReminder.canNotify(context)
                if (!enabled && DailySpendingReminder.enabled(context)) DailySpendingReminder.setEnabled(context, false)
            }
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).toggleable(value = enabled, onValueChange = { value ->
        if (!value) {
            DailySpendingReminder.setEnabled(context, false)
            enabled = false
        } else if (DailySpendingReminder.canNotify(context)) {
            DailySpendingReminder.setEnabled(context, true)
            enabled = true
        } else if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            permission.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else showSettings = true
    }).padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        SettingsIcon(Icons.Default.Notifications)
        Column(Modifier.weight(1f)) {
            Text("Daily spending reminder", style = MaterialTheme.typography.titleSmall)
        }
        Switch(checked = enabled, onCheckedChange = null)
    }
    if (showSettings) AlertDialog(onDismissRequest = { showSettings = false },
        title = { Text("Allow notifications") },
        text = { Text("Enable notifications in Android settings to receive your daily spending reminder.") },
        confirmButton = { TextButton(onClick = {
            showSettings = false
            context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
        }) { Text("Open settings") } },
        dismissButton = { TextButton(onClick = { showSettings = false }) { Text("Cancel") } })
}

@Composable private fun SettingsSection(
    title: String,
    content: @Composable ColumnScope.() -> Unit
) {
    Column(Modifier.fillMaxWidth()) {
        Text(
            title,
            modifier = Modifier.padding(top = 8.dp, bottom = 4.dp),
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.primary
        )
        content()
    }
}

@Composable private fun SettingsIcon(icon: ImageVector) {
    Icon(
        icon, contentDescription = null, modifier = Modifier.size(22.dp),
        tint = MaterialTheme.colorScheme.onSurfaceVariant
    )
    Spacer(Modifier.width(16.dp))
}

@Composable internal fun SettingsDivider() {
    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = .3f))
}

@Composable internal fun SettingsItem(
    icon: ImageVector,
    title: String,
    subtitle: String? = null,
    trailingAction: @Composable () -> Unit = {},
    onClick: () -> Unit
) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable(onClick = onClick)
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        SettingsIcon(icon)
        Column(Modifier.weight(1f)) {
            Text(
                title, style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurface
            )
            if (subtitle != null) MutedText(subtitle)
        }
        trailingAction()
        Icon(
            Icons.Default.ChevronRight, contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}
