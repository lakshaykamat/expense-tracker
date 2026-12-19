package com.example.spendra.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.example.spendra.MainActivity
import com.example.spendra.R
import com.example.spendra.data.RepositoryEntryPoint
import com.example.spendra.data.money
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
        fun render(context: Context, amount: Double?, signedIn: Boolean = false) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, SpendingWidget::class.java))
            if (ids.isEmpty()) return
            val views = RemoteViews(context.packageName, R.layout.spending_widget)
            views.setTextViewText(R.id.widget_amount, amount?.let(::money) ?: if (signedIn) "Open Spendra to sync" else "Sign in to Spendra")
            val intent = Intent(context, MainActivity::class.java)
            val click = PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            views.setOnClickPendingIntent(R.id.widget_root, click)
            manager.updateAppWidget(ids, views)
        }
    }
}
