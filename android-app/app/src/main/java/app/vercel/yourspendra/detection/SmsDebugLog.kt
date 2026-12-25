package app.vercel.yourspendra.detection

import android.util.Log
import app.vercel.yourspendra.BuildConfig

/** Only fixed status codes and elapsed times belong here. Never pass SMS data. */
object SmsDebugLog {
    fun event(status: String, elapsedMs: Long? = null) {
        if (BuildConfig.DEBUG) {
            Log.d("SpendraSms", if (elapsedMs == null) status else "$status ${elapsedMs}ms")
        }
    }

    fun elapsedMs(startNanos: Long): Long = (System.nanoTime() - startNanos) / 1_000_000
}
