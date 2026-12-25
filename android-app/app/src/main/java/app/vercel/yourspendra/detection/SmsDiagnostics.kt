package app.vercel.yourspendra.detection

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.UUID

enum class SmsOutcome {
    RECEIVED, SMS_PERMISSION_MISSING, SMS_DISABLED, SIGNED_OUT, DETECTION_OFF,
    INVALID_TIMESTAMP, EXCLUDED_CONTENT, NO_DEBIT, NO_AMOUNT, INVALID_AMOUNT,
    NO_MERCHANT, INVALID_DATE, NO_MESSAGES, DUPLICATE, SAVED, SAVE_FAILED, PROCESSING_FAILED
}

enum class SmsNotificationStatus {
    REQUESTED, PERMISSION_MISSING, DISABLED, CHANNEL_DISABLED, FAILED
}

data class SmsDiagnostic(
    val receivedAt: Long,
    val outcome: SmsOutcome,
    val notification: SmsNotificationStatus? = null
)

/** Stores only the latest status and time. Never stores SMS bodies or senders. */
object SmsDiagnostics {
    private const val PREFS = "sms_diagnostics"
    private val state = MutableStateFlow<SmsDiagnostic?>(null)
    private var initialized = false
    private var currentId: String? = null

    @Synchronized
    fun observe(context: Context): kotlinx.coroutines.flow.StateFlow<SmsDiagnostic?> {
        if (!initialized) {
            val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            currentId = prefs.getString("id", null)
            val outcome = prefs.getString("outcome", null)?.let { runCatching { SmsOutcome.valueOf(it) }.getOrNull() }
            val notification = prefs.getString("notification", null)?.let {
                runCatching { SmsNotificationStatus.valueOf(it) }.getOrNull()
            }
            if (outcome != null) state.value = SmsDiagnostic(prefs.getLong("receivedAt", 0), outcome, notification)
            initialized = true
        }
        return state.asStateFlow()
    }

    @Synchronized
    fun begin(context: Context): String {
        observe(context)
        val id = UUID.randomUUID().toString()
        currentId = id
        save(context, SmsDiagnostic(System.currentTimeMillis(), SmsOutcome.RECEIVED))
        return id
    }

    @Synchronized
    fun outcome(context: Context, id: String, outcome: SmsOutcome) {
        if (currentId != id) return
        val previous = state.value ?: return
        save(context, previous.copy(outcome = outcome, notification = null))
    }

    @Synchronized
    fun notification(context: Context, id: String, status: SmsNotificationStatus) {
        if (currentId != id) return
        val previous = state.value ?: return
        save(context, previous.copy(notification = status))
    }

    @Synchronized
    fun clear(context: Context) {
        observe(context)
        currentId = null
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
        state.value = null
    }

    private fun save(context: Context, value: SmsDiagnostic) {
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("id", currentId)
            .putLong("receivedAt", value.receivedAt)
            .putString("outcome", value.outcome.name)
            .putString("notification", value.notification?.name)
            .apply()
        state.value = value
    }
}
