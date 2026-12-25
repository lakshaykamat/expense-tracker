package app.vercel.yourspendra

import android.content.Intent
import android.os.Bundle
import android.net.Uri
import androidx.lifecycle.lifecycleScope
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import app.vercel.yourspendra.data.TrackerRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import javax.inject.Inject
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.activity.viewModels
import androidx.compose.runtime.*
import app.vercel.yourspendra.ui.TrackerViewModel
import app.vercel.yourspendra.ui.TrackerApp
import app.vercel.yourspendra.ui.theme.SpendraTheme
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    @Inject lateinit var repository: TrackerRepository
    private val vm: TrackerViewModel by viewModels()
    private var review by mutableStateOf(false)
    private var updateAvailable by mutableStateOf(false)
    private var updateUrl: String? by mutableStateOf(null)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        review = intent.getBooleanExtra("review", false)
        val lightBars = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = lightBars, navigationBarStyle = lightBars)
        lifecycleScope.launch {
            try {
                val policy = repository.checkForUpdate()?.asJsonObject ?: return@launch
                val latest = policy.get("latestVersionCode")?.asInt ?: return@launch
                updateUrl = policy.get("updateUrl")?.takeUnless { it.isJsonNull }?.asString
                updateAvailable = latest > BuildConfig.VERSION_CODE
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Version checks are optional when offline or the endpoint is unavailable.
            }
        }
        setContent {
            SpendraTheme {
                TrackerApp(vm, review) { review = false }
                if (updateAvailable) {
                    val link = updateUrl?.let { Uri.parse(it) }
                        ?.takeIf { it.scheme == "https" && !it.host.isNullOrBlank() }
                    AlertDialog(
                        onDismissRequest = { updateAvailable = false },
                        title = { Text("Update available") },
                        text = { Text("A newer version of Spendra is available. Please update for the latest improvements.") },
                        confirmButton = {
                            if (link != null) {
                                TextButton(onClick = {
                                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, link)) }
                                    updateAvailable = false
                                }) { Text("Update") }
                            } else {
                                TextButton(onClick = { updateAvailable = false }) { Text("OK") }
                            }
                        },
                        dismissButton = {
                            if (link != null) TextButton(onClick = { updateAvailable = false }) { Text("Later") }
                        }
                    )
                }
            }
        }
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        review = intent.getBooleanExtra("review", false)
    }
}
