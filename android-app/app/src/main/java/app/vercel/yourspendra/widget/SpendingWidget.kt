package app.vercel.yourspendra.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import android.view.View
import app.vercel.yourspendra.MainActivity
import app.vercel.yourspendra.R
import app.vercel.yourspendra.data.RepositoryEntryPoint
import dagger.hilt.android.EntryPointAccessors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class SpendingWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val repo = EntryPointAccessors.fromApplication(context.applicationContext, RepositoryEntryPoint::class.java).repository()
                repo.refreshWidget()
            } finally { pending.finish() }
        }
    }
    companion object {
        private fun displayMoney(value: Double): String = java.text.NumberFormat.getCurrencyInstance(java.util.Locale("en", "IN")).apply {
            minimumFractionDigits = 0
            maximumFractionDigits = 2
        }.format(value)

        fun render(context: Context, amount: Double?, signedIn: Boolean = false, budgetLimit: Double? = null,
                   localMode: Boolean = false) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, SpendingWidget::class.java))
            if (ids.isEmpty()) return
            val views = RemoteViews(context.packageName, R.layout.spending_widget)
            views.setViewVisibility(R.id.widget_heading, if (amount != null) View.GONE else View.VISIBLE)
            views.setTextViewText(R.id.widget_amount, amount?.let(::displayMoney) ?: when {
                !signedIn -> "Sign in to Spendra"
                localMode -> "Open Spendra to view"
                else -> "Open Spendra to sync"
            })
            views.setTextViewTextSize(R.id.widget_amount, android.util.TypedValue.COMPLEX_UNIT_SP, if (amount == null) 16f else 24f)
            val hasBudget = amount != null && budgetLimit != null
            views.setViewVisibility(R.id.widget_progress, if (hasBudget) View.VISIBLE else View.GONE)
            views.setViewVisibility(R.id.widget_budget_row, if (hasBudget) View.VISIBLE else View.GONE)
            views.setViewVisibility(R.id.widget_no_budget, if (amount != null && budgetLimit == null) View.VISIBLE else View.GONE)
            if (amount != null && budgetLimit != null) {
                val progress = if (budgetLimit > 0) ((amount / budgetLimit).coerceIn(0.0, 1.0) * 1000).toInt() else 0
                views.setProgressBar(R.id.widget_progress, 1000, progress, false)
                views.setTextViewText(R.id.widget_remaining, "${displayMoney(budgetLimit - amount)} remaining")
                views.setTextViewText(R.id.widget_budget, "Budget · ${displayMoney(budgetLimit)}")
            }
            val intent = Intent(context, MainActivity::class.java)
            val click = PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            views.setOnClickPendingIntent(R.id.widget_root, click)
            manager.updateAppWidget(ids, views)
        }
    }
}
