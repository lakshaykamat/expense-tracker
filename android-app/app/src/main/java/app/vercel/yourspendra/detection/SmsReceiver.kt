package app.vercel.yourspendra.detection

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Telephony
import androidx.core.content.ContextCompat
import app.vercel.yourspendra.BuildConfig
import app.vercel.yourspendra.data.RepositoryEntryPoint
import app.vercel.yourspendra.notifications.ReviewNotificationStatus
import app.vercel.yourspendra.notifications.TransactionReviewNotification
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
        val status = TransactionReviewNotification.post(context, debit.amount, debit.title)
        val (smsStatus, diagnosticEvent) = when (status) {
            ReviewNotificationStatus.REQUESTED -> SmsNotificationStatus.REQUESTED to "NOTIFICATION_REQUESTED"
            ReviewNotificationStatus.PERMISSION_MISSING -> SmsNotificationStatus.PERMISSION_MISSING to "NOTIFICATION_PERMISSION_MISSING"
            ReviewNotificationStatus.DISABLED -> SmsNotificationStatus.DISABLED to "NOTIFICATIONS_DISABLED"
            ReviewNotificationStatus.CHANNEL_DISABLED -> SmsNotificationStatus.CHANNEL_DISABLED to "NOTIFICATION_CHANNEL_DISABLED"
            ReviewNotificationStatus.FAILED -> SmsNotificationStatus.FAILED to "NOTIFICATION_FAILED"
        }
        SmsDebugLog.event(diagnosticEvent)
        return smsStatus
    }
}
