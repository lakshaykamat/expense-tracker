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
import androidx.work.*
import app.vercel.yourspendra.MainActivity
import app.vercel.yourspendra.R
import app.vercel.yourspendra.data.RepositoryEntryPoint
import app.vercel.yourspendra.ui.displayMoney
import dagger.hilt.android.EntryPointAccessors
import java.time.Duration
import java.time.LocalTime
import java.time.ZonedDateTime
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

object DailySpendingReminder {
    private const val TAG = "daily-spending-reminder"
    private fun prefs(context: Context) = context.getSharedPreferences("reminders", Context.MODE_PRIVATE)
    fun enabled(context: Context) = prefs(context).getBoolean("daily", false)
    fun setEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean("daily", enabled).apply()
        if (enabled) schedule(context) else cancel(context)
    }
    fun canNotify(context: Context): Boolean =
        (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
            NotificationManagerCompat.from(context).areNotificationsEnabled()

    fun schedule(context: Context) {
        if (!enabled(context)) return
        val now = ZonedDateTime.now()
        val tonight = now.toLocalDate().atTime(LocalTime.of(22, 0)).atZone(now.zone)
        val next = if (tonight.isAfter(now)) tonight else tonight.plusDays(1)
        val delay = Duration.between(now, next).toMillis().coerceAtLeast(0)
        val work = OneTimeWorkRequestBuilder<DailySpendingWorker>()
            .setInitialDelay(delay, TimeUnit.MILLISECONDS).addTag(TAG).build()
        WorkManager.getInstance(context).enqueueUniqueWork("$TAG-${next.toLocalDate()}", ExistingWorkPolicy.KEEP, work)
    }
    fun cancel(context: Context) {
        WorkManager.getInstance(context).cancelAllWorkByTag(TAG)
        context.getSystemService(NotificationManager::class.java).cancel(121)
    }
    fun show(context: Context, amount: Double) {
        if (!canNotify(context)) return
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel("daily-spending", "Daily spending", NotificationManager.IMPORTANCE_DEFAULT))
        val intent = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val click = PendingIntent.getActivity(context, 2, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = NotificationCompat.Builder(context, "daily-spending")
            .setSmallIcon(R.drawable.ic_notification_spendra)
            .setContentTitle("Today's spending")
            .setContentText("You spent ${displayMoney(amount)} today.")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(click).setAutoCancel(true).build()
        try { manager.notify(121, notification) } catch (_: SecurityException) { /* Permission revoked. */ }
    }
}

class DailySpendingWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val context = applicationContext
        if (!DailySpendingReminder.enabled(context)) return Result.success()
        val repo = EntryPointAccessors.fromApplication(context, RepositoryEntryPoint::class.java).repository()
        if (repo.store.read() == null) return Result.success()
        try {
            repo.loadMonth(java.time.LocalDate.now().toString().take(7))
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* Use the local cache when offline. */ }
        val amount = repo.todayLocalSpending()
        currentCoroutineContext().ensureActive()
        if (DailySpendingReminder.enabled(context) && repo.store.read() != null) {
            if (amount != null) DailySpendingReminder.show(context, amount)
            DailySpendingReminder.schedule(context)
        }
        return Result.success()
    }
}
