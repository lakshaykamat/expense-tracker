package com.example.spendra.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.spendra.detection.SmsDiagnostics
import com.example.spendra.detection.SmsNotificationStatus
import com.example.spendra.detection.SmsOutcome
import java.text.DateFormat
import java.util.Date

private data class SmsPermissions(val sms: Boolean, val notifications: Boolean)

private fun smsPermissions(context: Context) = SmsPermissions(
    sms = ContextCompat.checkSelfPermission(context, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED,
    notifications = (Build.VERSION.SDK_INT < 33 ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
        NotificationManagerCompat.from(context).areNotificationsEnabled()
)

private fun SmsOutcome.description(): String = when (this) {
    SmsOutcome.RECEIVED -> "Processing"
    SmsOutcome.SMS_PERMISSION_MISSING -> "SMS permission missing"
    SmsOutcome.SMS_DISABLED -> "SMS detection unavailable"
    SmsOutcome.SIGNED_OUT -> "Skipped · Signed out"
    SmsOutcome.DETECTION_OFF -> "Skipped · Detection off"
    SmsOutcome.INVALID_TIMESTAMP -> "Skipped · Invalid SMS time"
    SmsOutcome.EXCLUDED_CONTENT -> "Skipped · Incoming, OTP or promo wording"
    SmsOutcome.NO_DEBIT -> "Skipped · No outgoing payment"
    SmsOutcome.NO_AMOUNT -> "Skipped · No amount"
    SmsOutcome.INVALID_AMOUNT -> "Skipped · Invalid amount"
    SmsOutcome.NO_MERCHANT -> "Skipped by an earlier version · No recipient"
    SmsOutcome.INVALID_DATE -> "Skipped · Invalid date"
    SmsOutcome.NO_MESSAGES -> "Empty SMS broadcast"
    SmsOutcome.DUPLICATE -> "Skipped by an earlier version · Duplicate"
    SmsOutcome.SAVED -> "Saved for review"
    SmsOutcome.SAVE_FAILED -> "Save failed"
    SmsOutcome.PROCESSING_FAILED -> "Processing failed"
}

private fun SmsNotificationStatus.description(): String = when (this) {
    SmsNotificationStatus.REQUESTED -> "Notification requested"
    SmsNotificationStatus.PERMISSION_MISSING -> "Notification permission missing"
    SmsNotificationStatus.DISABLED -> "Notifications off"
    SmsNotificationStatus.CHANNEL_DISABLED -> "Review alerts off"
    SmsNotificationStatus.FAILED -> "Notification failed"
}

@Composable fun SmsDiagnosticsScreen(vm: TrackerViewModel, back: () -> Unit) {
    val context = LocalContext.current.applicationContext
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val diagnostics = remember(context) { SmsDiagnostics.observe(context) }
    val last by diagnostics.collectAsStateWithLifecycle()
    val enabled by vm.smsEnabled.collectAsStateWithLifecycle()
    var permissions by remember(context) { mutableStateOf(smsPermissions(context)) }
    DisposableEffect(lifecycle, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) permissions = smsPermissions(context)
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    Page {
        PageHeader("SMS diagnostics", back = back)
        Panel {
            SectionTitle("Last result")
            val result = last
            if (result == null) {
                MutedText("No SMS received yet.")
            } else {
                val time = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.MEDIUM)
                    .format(Date(result.receivedAt))
                Text(result.outcome.description(), style = MaterialTheme.typography.bodyMedium)
                MutedText(time)
                result.notification?.let { MutedText(it.description()) }
                TextButton(onClick = { SmsDiagnostics.clear(context) }) { Text("Clear result") }
            }
        }
        MutedText(
            "Detection ${if (enabled) "on" else "off"} · " +
                "SMS ${if (permissions.sms) "allowed" else "blocked"} · " +
                "Alerts ${if (permissions.notifications) "allowed" else "blocked"}"
        )
        MutedText("SMS text and sender details are never stored in diagnostics.")
    }
}
