package app.vercel.yourspendra.detection.upi

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.ComponentName
import android.content.Context
import android.view.accessibility.AccessibilityManager

object UpiDetectionSettings {
    private const val PREFERENCES = "upi_detection"

    fun isEnabled(context: Context, accountId: String): Boolean =
        enabledProviders(context, accountId).isNotEmpty()

    fun isEnabled(context: Context, accountId: String, providerId: String): Boolean =
        preferences(context).getBoolean(key(accountId, providerId), false)

    fun setEnabled(context: Context, accountId: String, enabled: Boolean) {
        val editor = preferences(context).edit()
        PaymentProviderRegistry.providers.forEach { provider ->
            editor.putBoolean(key(accountId, provider.id), enabled)
        }
        editor.apply()
        PaymentAccessibilityService.refreshEnabledProviders()
    }

    fun setEnabled(context: Context, accountId: String, providerId: String, enabled: Boolean) {
        preferences(context).edit().putBoolean(key(accountId, providerId), enabled).apply()
        PaymentAccessibilityService.refreshEnabledProviders()
    }

    fun enabledProviders(context: Context, accountId: String): List<String> =
        PaymentProviderRegistry.providers.mapNotNull { provider ->
            provider.id.takeIf { preferences(context).getBoolean(key(accountId, provider.id), false) }
        }

    fun isAccessibilityServiceEnabled(context: Context): Boolean {
        val manager = context.getSystemService(AccessibilityManager::class.java) ?: return false
        val expected = ComponentName(context, PaymentAccessibilityService::class.java)
        return manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
            .any { info ->
                val resolved = info.resolveInfo?.serviceInfo
                resolved?.packageName == expected.packageName && resolved.name == expected.className
            }
    }

    private fun preferences(context: Context) = context.applicationContext.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    private fun key(accountId: String, providerId: String) = "enabled:$accountId:$providerId"
}
