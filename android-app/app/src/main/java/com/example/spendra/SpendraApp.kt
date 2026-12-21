package com.example.spendra

import android.app.Application
import com.example.spendra.data.AppModeStore
import dagger.hilt.android.HiltAndroidApp

@HiltAndroidApp
class SpendraApp : Application() {
    override fun onCreate() {
        super.onCreate()
        AppModeStore.initialize(this)
    }
}
