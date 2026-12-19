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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class   SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!BuildConfig.SMS_ENABLED || intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECEIVE_SMS) != PackageManager.PERMISSION_GRANTED) return
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val repo = EntryPointAccessors.fromApplication(context.applicationContext, RepositoryEntryPoint::class.java).repository()
                val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent).groupBy { it.originatingAddress.orEmpty() }
                for ((sender, parts) in messages) {
                    val debit = repo.captureSms(sender, parts.joinToString("") { it.messageBody.orEmpty() }, parts.first().timestampMillis)
                    if (debit != null) notifyReview(context, debit)
                }
            } finally { pending.finish() }
        }
    }
    private fun notifyReview(context: Context, debit: Debit) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel("review", "Transaction review", NotificationManager.IMPORTANCE_DEFAULT))
        val intent = Intent(context, MainActivity::class.java).putExtra("review", true)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val click = PendingIntent.getActivity(context, 1, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, "review")
            .setSmallIcon(R.drawable.ic_notification_spending)
            .setContentTitle("${displayMoney(debit.amount)} · ${debit.title}")
            .setContentText("Transaction ready to review")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(NotificationCompat.Builder(context, "review")
                .setSmallIcon(R.drawable.ic_notification_spending)
                .setContentTitle("Transaction ready to review")
                .setContentText("Open Spendra to review a detected transaction.")
                .build())
            .setContentIntent(click).setAutoCancel(true).build()
        val notificationTag = java.util.UUID.randomUUID().toString()
        try { manager.notify(notificationTag, 120, notification) } catch (_: SecurityException) { /* Permission revoked. */ }
    }
}
