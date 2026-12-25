package app.vercel.yourspendra.detection.upi

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

data class UpiDiagnostic(val recordedAt: Long, val status: String)

object UpiDiagnostics {
    private const val PREFERENCES = "upi_diagnostics"
    private val state = MutableStateFlow<UpiDiagnostic?>(null)
    private var initialized = false

    @Synchronized
    fun observe(context: Context): kotlinx.coroutines.flow.StateFlow<UpiDiagnostic?> {
        if (!initialized) {
            val prefs = prefs(context)
            val status = prefs.getString("status", null)
            if (status != null) state.value = UpiDiagnostic(prefs.getLong("recordedAt", 0), status)
            initialized = true
        }
        return state.asStateFlow()
    }

    @Synchronized
    fun record(context: Context, status: String) {
        observe(context)
        val safeStatus = status.take(80).filter { it.isLetterOrDigit() || it == '_' }
        val diagnostic = UpiDiagnostic(System.currentTimeMillis(), safeStatus)
        prefs(context).edit().putLong("recordedAt", diagnostic.recordedAt).putString("status", safeStatus).apply()
        state.value = diagnostic
    }

    @Synchronized
    fun clear(context: Context) {
        observe(context)
        prefs(context).edit().clear().apply()
        state.value = null
    }

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
}
