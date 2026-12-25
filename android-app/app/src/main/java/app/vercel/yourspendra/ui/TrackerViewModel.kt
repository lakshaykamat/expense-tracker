package app.vercel.yourspendra.ui

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.vercel.yourspendra.data.*
import app.vercel.yourspendra.detection.upi.PaymentAccessibilityService
import app.vercel.yourspendra.detection.upi.UpiDetectionSettings
import com.google.gson.reflect.TypeToken
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ScreenData(val expenses: List<Expense> = emptyList(), val budget: Budget? = null,
    val profile: Profile? = null, val cached: Boolean = false, val pending: List<Mutation> = emptyList(),
    val candidates: List<Candidate> = emptyList(), val localMode: Boolean = true)

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
@HiltViewModel
class TrackerViewModel @Inject constructor(val repo: TrackerRepository,
    @ApplicationContext private val context: Context) : ViewModel() {
    val session = repo.store.sessions.asStateFlow()
    val mode = repo.modeStore.mode
    val localMode = mode.map { it == AppMode.LOCAL }.stateIn(viewModelScope, SharingStarted.Eagerly, repo.modeStore.current() == AppMode.LOCAL)
    val month = MutableStateFlow(currentMonth())
    val busy = MutableStateFlow(false)
    val error = MutableStateFlow<String?>(null)
    val loadError = MutableStateFlow<String?>(null)
    val loadingMonth = MutableStateFlow(false)
    val online = MutableStateFlow(false)
    private val smsPrefs = context.getSharedPreferences("sms", Context.MODE_PRIVATE)
    val smsEnabled = MutableStateFlow(false)
    val upiEnabled = MutableStateFlow(false)
    val upiAccessibilityEnabled = MutableStateFlow(false)
    private val connectivity = context.getSystemService(ConnectivityManager::class.java)
    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) { online.value = true }
        override fun onLost(network: Network) { online.value = connectivity.activeNetwork != null }
    }
    private val listType = object : TypeToken<List<Expense>>() {}.type
    init {
        repo.store.restore()
        online.value = connectivity.activeNetwork != null
        connectivity.registerDefaultNetworkCallback(callback)
        viewModelScope.launch {
            session.map { it?.user?.id }.distinctUntilChanged().collect { id ->
                if (id != null && app.vercel.yourspendra.notifications.DailySpendingReminder.canNotify(context))
                    app.vercel.yourspendra.notifications.DailySpendingReminder.schedule(context)
                smsEnabled.value = id != null && smsPrefs.getBoolean("enabled:$id", false)
                refreshUpiSettings(id)
            }
        }
        viewModelScope.launch {
            combine(session.map { it?.user?.id }.distinctUntilChanged(), mode) { id, appMode -> id to appMode }
                .distinctUntilChanged().collect { (id, appMode) ->
                    if (id != null && appMode == AppMode.LOCAL) {
                        try {
                            if (repo.needsCloudDataDownload()) repo.requestSync()
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            loadError.value = e.message ?: "Unable to prepare account data for offline use."
                        }
                    }
                }
        }
        viewModelScope.launch {
            combine(session.map { it?.user?.id }.distinctUntilChanged(), month, online, mode) { id, m, network, appMode ->
                TrackerLoadState(id, m, network, appMode)
            }.distinctUntilChanged().collectLatest { (id, m, network, appMode) ->
                    loadError.value = null
                    if (id != null && appMode == AppMode.LOCAL) {
                        try { repo.loadMonth(m) }
                        catch (e: CancellationException) { throw e }
                        catch (e: Exception) { loadError.value = e.message ?: "Unable to load local data." }
                    } else if (id != null && network) {
                        repo.requestSync()
                        loadingMonth.value = true
                        try {
                            repo.loadMonth(m)
                            repo.profile()
                        }
                        catch (e: CancellationException) { throw e }
                        catch (e: Exception) { loadError.value = e.message ?: "Unable to refresh." }
                        finally { loadingMonth.value = false }
                    }
                }
        }
        viewModelScope.launch {
            combine(session.map { it?.user?.id }.distinctUntilChanged(), mode) { id, appMode -> id to appMode }
                .distinctUntilChanged().flatMapLatest { (id, appMode) ->
                if (id == null || appMode == AppMode.LOCAL) emptyFlow() else repo.dao.observeMutations(id)
                    .map { it.isEmpty() }.distinctUntilChanged().drop(1).filter { it }
            }.collect {
                if (online.value) {
                    try { repo.loadMonth(month.value); loadError.value = null }
                    catch (e: CancellationException) { throw e }
                    catch (e: Exception) { loadError.value = e.message ?: "Unable to refresh." }
                }
            }
        }
    }
    val data = combine(session.map { it?.user?.id }.distinctUntilChanged(), month, mode) { id, m, appMode -> Triple(id, m, appMode) }
        .flatMapLatest { (id, m, appMode) ->
            if (id == null) flowOf(ScreenData(localMode = appMode == AppMode.LOCAL))
            else {
                val workspace = repo.workspaceId(id, appMode)
                combine(repo.dao.observeCache(workspace), repo.dao.observeMutations(workspace), repo.dao.candidates(workspace)) { rows, pending, candidates ->
                val map = rows.associate { it.key to it.json }
                fun <T> decode(key: String, type: java.lang.reflect.Type): T? =
                    map[key]?.let { runCatching { repo.gson.fromJson<T>(it, type) }.getOrNull() }
                ScreenData(decode<List<Expense>>("expenses:$m", listType) ?: emptyList(),
                    decode<Budget>("budget:$m", Budget::class.java),
                    if (appMode == AppMode.LOCAL) null else decode<Profile>("profile", Profile::class.java),
                    map.containsKey("loaded:$m"), if (appMode == AppMode.LOCAL) emptyList() else pending,
                    candidates, appMode == AppMode.LOCAL)
                }
            }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000),
            ScreenData(localMode = repo.modeStore.current() == AppMode.LOCAL))

    fun action(block: suspend () -> Unit) {
        if (busy.value) return
        busy.value = true; error.value = null
        viewModelScope.launch {
            try { block() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error.value = e.message ?: "Something went wrong." }
            finally { busy.value = false }
        }
    }
    fun login(email: String, password: String, register: Boolean) = action {
        require(android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches()) { "Enter a valid email." }
        require(password.length >= 6) { "Password must contain at least 6 characters." }
        repo.authenticate(email, password, register)
    }
    fun refresh() = action {
        repo.sync()
        repo.loadMonth(month.value)
        repo.profile()
        loadError.value = null
    }
    fun configureSms(enabled: Boolean) {
        val id = session.value?.user?.id ?: return
        smsPrefs.edit().putBoolean("enabled:$id", enabled).remove("senders:$id").apply()
        smsEnabled.value = enabled
    }
    fun configureUpi(enabled: Boolean) {
        val id = session.value?.user?.id ?: return
        UpiDetectionSettings.setEnabled(context, id, enabled)
        upiEnabled.value = enabled
        upiAccessibilityEnabled.value = UpiDetectionSettings.isAccessibilityServiceEnabled(context)
    }
    fun refreshUpiSettings() = refreshUpiSettings(session.value?.user?.id)
    private fun refreshUpiSettings(id: String?) {
        upiEnabled.value = id != null && UpiDetectionSettings.isEnabled(context, id)
        upiAccessibilityEnabled.value = UpiDetectionSettings.isAccessibilityServiceEnabled(context)
        PaymentAccessibilityService.refreshEnabledProviders()
    }
    override fun onCleared() { runCatching { connectivity.unregisterNetworkCallback(callback) }; super.onCleared() }
}

private data class TrackerLoadState(val id: String?, val month: String, val online: Boolean, val mode: AppMode)
