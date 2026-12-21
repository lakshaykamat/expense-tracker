package com.example.spendra.detection

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Telephony
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.example.spendra.BuildConfig
import com.example.spendra.MainActivity
import com.example.spendra.R
import com.example.spendra.ui.displayMoney
import com.example.spendra.data.RepositoryEntryPoint
import dagger.hilt.android.EntryPointAccessors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!BuildConfig.SMS_ENABLED || intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        val started = System.nanoTime()
        val diagnosticId = SmsDiagnostics.begin(context)
        SmsDebugLog.event("RECEIVER_STARTED")
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECEIVE_SMS) != PackageManager.PERMISSION_GRANTED) {
            SmsDebugLog.event("SMS_PERMISSION_MISSING")
            SmsDiagnostics.outcome(context, diagnosticId, SmsOutcome.SMS_PERMISSION_MISSING)
            return
        }
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            var reported = false
            try {
                val repo = EntryPointAccessors.fromApplication(context.applicationContext, RepositoryEntryPoint::class.java).repository()
                val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent).groupBy { it.originatingAddress.orEmpty() }
                if (messages.isEmpty()) {
                    SmsDebugLog.event("NO_MESSAGES")
                    SmsDiagnostics.outcome(context, diagnosticId, SmsOutcome.NO_MESSAGES)
                }
                for ((sender, parts) in messages) {
                    val debit = repo.captureSms(sender, parts.joinToString("") { it.messageBody.orEmpty() }, parts.first().timestampMillis) {
                        reported = true
                        SmsDiagnostics.outcome(context, diagnosticId, it)
                    }
                    if (debit != null) {
                        SmsDebugLog.event("REVIEW_READY", SmsDebugLog.elapsedMs(started))
                        val status = try {
                            notifyReview(context, debit)
                        } catch (_: Exception) {
                            SmsNotificationStatus.FAILED
                        }
                        SmsDiagnostics.notification(context, diagnosticId, status)
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                SmsDebugLog.event("PROCESSING_FAILED", SmsDebugLog.elapsedMs(started))
                if (!reported) SmsDiagnostics.outcome(context, diagnosticId, SmsOutcome.PROCESSING_FAILED)
            } finally { pending.finish() }
        }
    }
    private fun notifyReview(context: Context, debit: Debit): SmsNotificationStatus {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            SmsDebugLog.event("NOTIFICATION_PERMISSION_MISSING")
            return SmsNotificationStatus.PERMISSION_MISSING
        }
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) {
            SmsDebugLog.event("NOTIFICATIONS_DISABLED")
            return SmsNotificationStatus.DISABLED
        }
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel("review", "Transaction review", NotificationManager.IMPORTANCE_DEFAULT))
        if (manager.getNotificationChannel("review")?.importance == NotificationManager.IMPORTANCE_NONE) {
            SmsDebugLog.event("NOTIFICATION_CHANNEL_DISABLED")
            return SmsNotificationStatus.CHANNEL_DISABLED
        }
        val intent = Intent(context, MainActivity::class.java).putExtra("review", true)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val click = PendingIntent.getActivity(context, 1, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, "review")
            .setSmallIcon(R.drawable.ic_notification_spendra)
            .setContentTitle("${displayMoney(debit.amount)} · ${debit.title}")
            .setContentText("Transaction ready to review")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(NotificationCompat.Builder(context, "review")
                .setSmallIcon(R.drawable.ic_notification_spendra)
                .setContentTitle("Transaction ready to review")
                .setContentText("Open Spendra to review a detected transaction.")
                .build())
            .setContentIntent(click).setAutoCancel(true).build()
        val notificationTag = java.util.UUID.randomUUID().toString()
        try {
            manager.notify(notificationTag, 120, notification)
            SmsDebugLog.event("NOTIFICATION_REQUESTED")
            return SmsNotificationStatus.REQUESTED
        } catch (_: SecurityException) {
            SmsDebugLog.event("NOTIFICATION_PERMISSION_MISSING")
            return SmsNotificationStatus.PERMISSION_MISSING
        }
    }
}
