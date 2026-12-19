package com.example.spendra.ui

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.spendra.data.*
import com.google.gson.reflect.TypeToken
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ScreenData(val expenses: List<Expense> = emptyList(), val budget: Budget? = null,
    val profile: Profile? = null, val cached: Boolean = false, val pending: List<Mutation> = emptyList(),
    val candidates: List<Candidate> = emptyList())

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
@HiltViewModel
class TrackerViewModel @Inject constructor(val repo: TrackerRepository,
    @ApplicationContext private val context: Context) : ViewModel() {
    val session = repo.store.sessions.asStateFlow()
    val month = MutableStateFlow(currentMonth())
    val busy = MutableStateFlow(false)
    val error = MutableStateFlow<String?>(null)
    val loadError = MutableStateFlow<String?>(null)
    val loadingMonth = MutableStateFlow(false)
    val online = MutableStateFlow(false)
    private val smsPrefs = context.getSharedPreferences("sms", Context.MODE_PRIVATE)
    val smsEnabled = MutableStateFlow(false)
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
                if (id != null && com.example.spendra.notifications.DailySpendingReminder.canNotify(context))
                    com.example.spendra.notifications.DailySpendingReminder.schedule(context)
                smsEnabled.value = id != null && smsPrefs.getBoolean("enabled:$id", false)
            }
        }
        viewModelScope.launch {
            combine(session.map { it?.user?.id }.distinctUntilChanged(), month, online) { id, m, network -> Triple(id, m, network) }
                .distinctUntilChanged().collectLatest { (id, m, network) ->
                    loadError.value = null
                    if (id != null && network) {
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
            session.map { it?.user?.id }.distinctUntilChanged().flatMapLatest { id ->
                if (id == null) emptyFlow() else repo.dao.observeMutations(id)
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
    val data = combine(session.map { it?.user?.id }.distinctUntilChanged(), month) { id, m -> id to m }
        .flatMapLatest { (id, m) ->
            if (id == null) flowOf(ScreenData())
            else combine(repo.dao.observeCache(id), repo.dao.observeMutations(id), repo.dao.candidates(id)) { rows, pending, candidates ->
                val map = rows.associate { it.key to it.json }
                fun <T> decode(key: String, type: java.lang.reflect.Type): T? =
                    map[key]?.let { runCatching { repo.gson.fromJson<T>(it, type) }.getOrNull() }
                ScreenData(decode<List<Expense>>("expenses:$m", listType) ?: emptyList(),
                    decode<Budget>("budget:$m", Budget::class.java), decode<Profile>("profile", Profile::class.java),
                    map.containsKey("loaded:$m"), pending, candidates)
            }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), ScreenData())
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
    override fun onCleared() { runCatching { connectivity.unregisterNetworkCallback(callback) }; super.onCleared() }
}
