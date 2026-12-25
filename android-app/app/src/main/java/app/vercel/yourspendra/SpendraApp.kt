package app.vercel.yourspendra

import android.app.Application
import app.vercel.yourspendra.data.AppModeStore
import dagger.hilt.android.HiltAndroidApp

@HiltAndroidApp
class SpendraApp : Application() {
    override fun onCreate() {
        super.onCreate()
        AppModeStore.initialize(this)
    }
}
