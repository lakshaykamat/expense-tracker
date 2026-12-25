package app.vercel.yourspendra.data

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.security.MessageDigest
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

enum class AppMode { LOCAL, CLOUD }

@Singleton
class AppModeStore @Inject constructor(@ApplicationContext context: Context) {
    private val prefs = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    private val _mode = MutableStateFlow(readMode())
    val mode = _mode.asStateFlow()

    @Synchronized
    fun current(): AppMode = readMode()

    @Synchronized
    fun set(mode: AppMode) {
        check(prefs.edit().putString(KEY_MODE, mode.name).commit()) { "Unable to save workspace mode." }
        _mode.value = mode
    }

    @Synchronized
    fun localWorkspaceId(accountId: String): String {
        val key = "workspace:${hash(accountId)}"
        prefs.getString(key, null)?.let { return it }
        val id = "local-${UUID.randomUUID()}"
        check(prefs.edit().putString(key, id).commit()) { "Unable to create local workspace." }
        return id
    }

    private fun readMode(): AppMode {
        val saved = prefs.getString(KEY_MODE, null)
        if (saved == null) {
            prefs.edit().putString(KEY_MODE, AppMode.CLOUD.name).commit()
            return AppMode.CLOUD
        }
        return runCatching { AppMode.valueOf(saved) }.getOrDefault(AppMode.CLOUD)
    }

    private fun hash(value: String): String = MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    companion object {
        private const val PREFERENCES = "app_mode"
        private const val KEY_MODE = "mode"

        fun initialize(context: Context) {
            val prefs = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
            if (!prefs.contains(KEY_MODE)) prefs.edit().putString(KEY_MODE, AppMode.CLOUD.name).commit()
        }
    }
}
