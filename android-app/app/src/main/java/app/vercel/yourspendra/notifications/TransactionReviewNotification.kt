package app.vercel.yourspendra.notifications

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import app.vercel.yourspendra.MainActivity
import app.vercel.yourspendra.R
import app.vercel.yourspendra.data.money
import java.util.UUID

enum class ReviewNotificationStatus { REQUESTED, PERMISSION_MISSING, DISABLED, CHANNEL_DISABLED, FAILED }

/** Shared notification for SMS and payment detections waiting in Review. */
object TransactionReviewNotification {
    fun post(context: Context, amount: Double, title: String): ReviewNotificationStatus {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return ReviewNotificationStatus.PERMISSION_MISSING
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) {
            return ReviewNotificationStatus.DISABLED
        }

        return try {
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(
                NotificationChannel("review", "Transaction review", NotificationManager.IMPORTANCE_DEFAULT),
            )
            if (manager.getNotificationChannel("review")?.importance == NotificationManager.IMPORTANCE_NONE) {
                return ReviewNotificationStatus.CHANNEL_DISABLED
            }

            val intent = Intent(context, MainActivity::class.java).putExtra("review", true)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            val click = PendingIntent.getActivity(
                context,
                1,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val notification = NotificationCompat.Builder(context, "review")
                .setSmallIcon(R.drawable.ic_notification_spendra)
                .setContentTitle("${money(amount)} · ${title.trim()}")
                .setContentText("Transaction ready to review")
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(
                    NotificationCompat.Builder(context, "review")
                        .setSmallIcon(R.drawable.ic_notification_spendra)
                        .setContentTitle("Transaction ready to review")
                        .setContentText("Open Spendra to review a detected transaction.")
                        .build(),
                )
                .setContentIntent(click)
                .setAutoCancel(true)
                .build()
            manager.notify(UUID.randomUUID().toString(), 120, notification)
            ReviewNotificationStatus.REQUESTED
        } catch (_: SecurityException) {
            ReviewNotificationStatus.PERMISSION_MISSING
        } catch (_: Exception) {
            ReviewNotificationStatus.FAILED
        }
    }
}
