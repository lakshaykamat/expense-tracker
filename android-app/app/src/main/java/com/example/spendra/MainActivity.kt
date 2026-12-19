package com.example.spendra

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.activity.viewModels
import androidx.compose.runtime.*
import com.example.spendra.ui.TrackerViewModel
import com.example.spendra.ui.TrackerApp
import com.example.spendra.ui.theme.SpendraTheme
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    private val vm: TrackerViewModel by viewModels()
    private var review by mutableStateOf(false)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        review = intent.getBooleanExtra("review", false)
        val lightBars = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = lightBars, navigationBarStyle = lightBars)
        setContent {
            SpendraTheme { TrackerApp(vm, review) { review = false } }
        }
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        review = intent.getBooleanExtra("review", false)
    }
}
