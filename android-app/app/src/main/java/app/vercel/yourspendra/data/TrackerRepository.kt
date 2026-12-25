package app.vercel.yourspendra.data

import android.content.Context
import androidx.room.withTransaction
import androidx.work.*
import app.vercel.yourspendra.widget.SpendingWidget
import app.vercel.yourspendra.detection.SmsDebugLog
import app.vercel.yourspendra.detection.SmsOutcome
import app.vercel.yourspendra.detection.SmsDiagnostics
import app.vercel.yourspendra.detection.upi.DetectedPayment
import app.vercel.yourspendra.detection.upi.referenceFingerprint
import app.vercel.yourspendra.detection.upi.PaymentCaptureOutcome
import app.vercel.yourspendra.detection.upi.UpiDetectionSettings
import app.vercel.yourspendra.detection.upi.UpiDiagnostics
import com.google.gson.Gson
import com.google.gson.JsonElement
import com.google.gson.reflect.TypeToken
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class TrackerRepository @Inject constructor(
    @ApplicationContext private val context: Context, private val db: SpendraDb,
    val dao: SpendraDao, val store: SessionStore, val modeStore: AppModeStore,
    private val remote: Remote, val gson: Gson
) {
    private val mutex = Mutex()
    private val _syncFailure = MutableStateFlow<Pair<String, String>?>(null)
    val syncFailure = _syncFailure.asStateFlow()
    private val _syncing = MutableStateFlow(false)
    val syncing = _syncing.asStateFlow()
    private suspend fun <T> locked(block: suspend () -> T): T = withContext(Dispatchers.IO) { mutex.withLock { block() } }
    private fun accountId() = store.read()?.user?.id ?: throw ApiFailure(401, "Sign in to continue.")
    fun workspaceId(accountId: String, mode: AppMode = modeStore.current()): String =
        if (mode == AppMode.LOCAL) modeStore.localWorkspaceId(accountId) else accountId
    private fun activeWorkspaceId() = workspaceId(accountId())
    private fun isLocal() = modeStore.current() == AppMode.LOCAL
    private suspend fun <T> cached(account: String, key: String, type: java.lang.reflect.Type): T? =
        dao.cache(account, key)?.let { gson.fromJson<T>(it.json, type) }
    private suspend fun put(account: String, key: String, value: Any?) = dao.put(CacheRow(account, key, gson.toJson(value)))
    private val expenseListType = object : TypeToken<List<Expense>>() {}.type
    private suspend fun expenses(account: String, month: String): List<Expense> =
        cached<List<Expense>>(account, "expenses:$month", expenseListType) ?: emptyList()
    private suspend fun budget(account: String, month: String): Budget? =
        cached<Budget>(account, "budget:$month", Budget::class.java)
    suspend fun todayLocalSpending(): Double? = locked {
        val id = runCatching { activeWorkspaceId() }.getOrNull() ?: return@locked null
        val today = today()
        if (isLocal()) ensureLocalMonth(id, today.take(7))
        if (dao.cache(id, "loaded:${today.take(7)}") == null) return@locked null
        expenses(id, today.take(7)).filter { it.date.take(10) == today }.sumOf { it.amount }
    }
    suspend fun authenticate(email: String, password: String, register: Boolean) = locked {
        val response = remote.post(if (register) "auth/register" else "auth/login",
            mapOf("email" to email.trim(), "password" to password))
        val session = gson.fromJson(response, Session::class.java)
        require(session.user.id.isNotBlank() && session.access_token.isNotBlank() && session.refresh_token.isNotBlank())
        put(session.user.id, "profile", session.user)
        if (register && isLocal()) {
            put(workspaceId(session.user.id, AppMode.LOCAL), "cloud:snapshot:v1", true)
        }
        store.write(session)
        if (!isLocal()) schedule()
        updateWidget(session.user.id)
    }
    suspend fun logout() = locked {
        val id = store.read()?.user?.id
        if (id != null) {
            dao.clearCandidates(id)
            dao.clearSeen(id)
            dao.clearSeenPayments(id)
            context.getSharedPreferences("sms", Context.MODE_PRIVATE).edit().remove("enabled:$id").remove("senders:$id").apply()
            UpiDiagnostics.clear(context)
            if (dao.mutations(id).isEmpty()) dao.clearCache(id)
        }
        store.clear()
        SmsDiagnostics.clear(context)
        app.vercel.yourspendra.notifications.DailySpendingReminder.cancel(context)
        _syncFailure.value = null
        SpendingWidget.render(context, null)
    }
    private suspend fun updateWidget(id: String) {
        try {
            if (store.read()?.user?.id == id) {
                val workspace = workspaceId(id)
                val month = currentMonth()
                if (isLocal()) ensureLocalMonth(workspace, month)
                val loaded = dao.cache(workspace, "loaded:$month") != null
                SpendingWidget.render(context, if (loaded) expenses(workspace, month).sumOf { it.amount } else null,
                    signedIn = true, budgetLimit = if (loaded) budget(workspace, month)?.limit else null,
                    localMode = isLocal())
            }
        }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* Widget updates must not fail a saved change. */ }
    }
    private suspend fun ensureLocalMonth(id: String, month: String) {
        if (dao.cache(id, "loaded:$month") == null) put(id, "loaded:$month", true)
    }
    suspend fun loadMonth(month: String) = locked {
        val id = accountId()
        if (isLocal()) {
            val workspace = workspaceId(id)
            ensureLocalMonth(workspace, month)
            updateWidget(id)
        } else if (dao.mutations(id).isEmpty()) refreshMonth(id, month)
    }
    private suspend fun refreshMonth(id: String, month: String) {
        val list = remote.get("expenses?month=$month")
        val b = remote.get("budgets/month/$month")
        db.withTransaction {
            put(id, "expenses:$month", list)
            put(id, "budget:$month", b)
            put(id, "loaded:$month", true)
            dao.removeCache(id, "refresh:$month")
        }
        updateWidget(id)
    }
    suspend fun profile() = locked {
        if (isLocal()) return@locked
        val id = accountId()
        val p = gson.fromJson(remote.get("auth/me"), Profile::class.java)
        put(id, "profile", p)
    }

    suspend fun checkForUpdate(): JsonElement? = locked {
        if (isLocal()) null else remote.get("mobile-version/android")
    }

    suspend fun setMode(next: AppMode) = locked {
        val id = accountId()
        if (modeStore.current() == next) return@locked
        if (next == AppMode.LOCAL) {
            downloadCloudSnapshot(id)
            modeStore.set(next)
            _syncFailure.value = null
            WorkManager.getInstance(context).cancelUniqueWork("spendra-sync")
            updateWidget(id)
        } else {
            modeStore.set(next)
            schedule()
        }
    }
    suspend fun needsCloudDataDownload(): Boolean = locked {
        if (!isLocal()) return@locked false
        dao.cache(workspaceId(accountId()), "cloud:snapshot:v1") == null
    }
    private suspend fun downloadCloudSnapshot(accountId: String) {
        val snapshot = SpendraCsv.parseExport(remote.export())
        val workspace = workspaceId(accountId, AppMode.LOCAL)
        val cloudRows = dao.caches(accountId).associateBy { it.key }
        val cloudMutations = dao.mutations(accountId)
        val refreshMonths = cloudRows.keys.filter { it.startsWith("refresh:") }
            .map { it.removePrefix("refresh:") }.toSet() + cloudMutations.map { it.month }
        val cloudExpenseMonths = snapshot.expenses.groupBy { it.date.take(7) }.toMutableMap()
        val cloudBudgets = snapshot.budgets.associateBy { it.month }.toMutableMap()
        for (month in refreshMonths) {
            cloudRows["expenses:$month"]?.let { row ->
                cloudExpenseMonths[month] = gson.fromJson<List<Expense>>(row.json, expenseListType)
            }
            cloudRows["budget:$month"]?.let { row ->
                gson.fromJson<Budget>(row.json, Budget::class.java)?.let { cloudBudgets[month] = it }
            }
        }

        val existingRows = dao.caches(workspace)
        val existingExpenses = existingRows.filter { it.key.startsWith("expenses:") }
            .flatMap { gson.fromJson<List<Expense>>(it.json, expenseListType) }
        val existingBudgets = existingRows.filter { it.key.startsWith("budget:") }
            .mapNotNull { gson.fromJson<Budget>(it.json, Budget::class.java) }
            .associateBy { it.month }
        val hadCachedCloudCopy = existingRows.any { it.key == "copy:cloud" }
        fun sameExpense(left: Expense, right: Expense) = left.date.take(10) == right.date.take(10) &&
            left.title.trim() == right.title.trim() && left.amount == right.amount &&
            left.description.orEmpty() == right.description.orEmpty() && left.category.orEmpty() == right.category.orEmpty()

        val unmatchedExisting = existingExpenses.toMutableList()
        val missingCloudExpenses = cloudExpenseMonths.values.flatten().filter { expense ->
            if (existingExpenses.any { it._id == expense._id }) false
            else if (hadCachedCloudCopy) {
                val match = unmatchedExisting.indexOfFirst { sameExpense(it, expense) }
                if (match >= 0) { unmatchedExisting.removeAt(match); false } else true
            } else true
        }
        val allExpenses = (existingExpenses + missingCloudExpenses).distinctBy { it._id }
        val allBudgets = existingBudgets.toMutableMap()
        cloudBudgets.forEach { (month, cloudBudget) ->
            val current = allBudgets[month]
            if (current == null) allBudgets[month] = cloudBudget
            else {
                val items = (current.essentialItems + cloudBudget.essentialItems)
                    .distinctBy { it.name.trim().lowercase(java.util.Locale.ROOT) }
                allBudgets[month] = current.copy(
                    essentialItems = items,
                    totalBudget = items.sumOf { it.amount ?: 0.0 },
                    spentAmount = allExpenses.filter { it.date.take(7) == month }.sumOf { it.amount }
                )
            }
        }
        allBudgets.replaceAll { month, budget ->
            budget.copy(spentAmount = allExpenses.filter { it.date.take(7) == month }.sumOf { it.amount })
        }

        db.withTransaction {
            allExpenses.groupBy { it.date.take(7) }.forEach { (month, expenses) ->
                put(workspace, "expenses:$month", expenses.orderedExpenses())
            }
            allBudgets.forEach { (month, budget) -> put(workspace, "budget:$month", budget) }
            (allExpenses.map { it.date.take(7) } + allBudgets.keys + currentMonth()).distinct().forEach { month ->
                put(workspace, "loaded:$month", true)
            }
            put(workspace, "cloud:snapshot:v1", true)
        }
        updateWidget(accountId)
    }
    private suspend fun enqueue(id: String, kind: String, target: String, month: String, payload: Any) {
        val last = dao.mutations(id).lastOrNull()?.order ?: 0
        dao.put(Mutation(UUID.randomUUID().toString(), id, kind, target, month, gson.toJson(payload),
            maxOf(System.currentTimeMillis(), last + 1)))
        put(id, "refresh:$month", true)
    }
    private suspend fun replaceExpense(id: String, target: String, next: Expense?) {
        for (row in dao.caches(id).filter { it.key.startsWith("expenses:") }) {
            val old = gson.fromJson<List<Expense>>(row.json, expenseListType)
            if (old.any { it._id == target }) {
                put(id, row.key, old.filterNot { it._id == target })
                put(id, "refresh:${row.key.removePrefix("expenses:")}", true)
            }
        }
        if (next != null) {
            val month = next.date.take(7)
            put(id, "expenses:$month", (expenses(id, month).filterNot { it._id == next._id } + next).orderedExpenses())
        }
    }
    private suspend fun replaceLocalExpense(id: String, target: String, next: Expense?) {
        for (row in dao.caches(id).filter { it.key.startsWith("expenses:") }) {
            val old = gson.fromJson<List<Expense>>(row.json, expenseListType)
            if (old.any { it._id == target }) put(id, row.key, old.filterNot { it._id == target })
        }
        if (next != null) {
            val month = next.date.take(7)
            put(id, "expenses:$month", (expenses(id, month).filterNot { it._id == next._id } + next).orderedExpenses())
            put(id, "loaded:$month", true)
        }
    }
    suspend fun saveExpense(input: ExpenseInput, target: String? = null) = locked {
        validateExpense(input.title, input.amount, input.date, input.category, input.description)?.let { error(it) }
        val accountId = accountId()
        val localMode = isLocal()
        val id = workspaceId(accountId)
        val local = target ?: "local-${UUID.randomUUID()}"
        val body = if (localMode) input else if (target == null) input.copy(clientMutationId = UUID.randomUUID().toString()) else input
        val createdAt = if (target == null) java.time.Instant.now().toString()
            else dao.caches(id).filter { it.key.startsWith("expenses:") }
                .flatMap { gson.fromJson<List<Expense>>(it.json, expenseListType) }
                .firstOrNull { it._id == target }?.createdAt
        db.withTransaction {
            if (!localMode) enqueue(id, if (target == null) "expense-create" else "expense-update", local, input.date.take(7), body)
            val expense = Expense(local, input.title.trim(), input.amount, input.description,
                input.category, input.date, input.source, createdAt)
            if (localMode) replaceLocalExpense(id, local, expense) else replaceExpense(id, local, expense)
        }
        updateWidget(accountId)
        if (!localMode) schedule()
    }
    suspend fun deleteExpense(expense: Expense) = locked {
        val accountId = accountId()
        val localMode = isLocal()
        val id = workspaceId(accountId)
        db.withTransaction {
            if (localMode) replaceLocalExpense(id, expense._id, null)
            else {
                enqueue(id, "expense-delete", expense._id, expense.date.take(7), emptyMap<String, String>())
                replaceExpense(id, expense._id, null)
            }
        }
        updateWidget(accountId)
        if (!localMode) schedule()
    }
    suspend fun saveBudget(month: String, items: List<EssentialItem>, target: String?) = locked {
        require(items.all { it.name.trim().length in 3..100 && (it.amount == null || it.amount.isFinite() && it.amount >= 0.01) })
        require(items.map { it.name.trim().lowercase() }.distinct().size == items.size) { "Item names must be unique." }
        val accountId = accountId()
        val localMode = isLocal()
        val id = workspaceId(accountId)
        val local = target ?: "local-budget-$month"
        val previous = budget(id, month)
        db.withTransaction {
            if (!localMode) enqueue(id, if (target == null) "budget-create" else "budget-update", local, month, BudgetInput(month, items))
            put(id, "budget:$month", Budget(local, month, items, items.sumOf { it.amount ?: 0.0 },
                previous?.spentAmount ?: expenses(id, month).sumOf { it.amount }))
            if (localMode) put(id, "loaded:$month", true)
        }
        updateWidget(accountId)
        if (!localMode) schedule()
    }
    suspend fun export(): String = locked {
        val accountId = accountId()
        if (isLocal()) {
            val rows = dao.caches(workspaceId(accountId))
            val allExpenses = rows.filter { it.key.startsWith("expenses:") }
                .flatMap { gson.fromJson<List<Expense>>(it.json, expenseListType) }
                .distinctBy { it._id }.orderedExpenses()
            val budgets = rows.filter { it.key.startsWith("budget:") }
                .mapNotNull { gson.fromJson<Budget>(it.json, Budget::class.java) }
                .distinctBy { it.month }.sortedBy { it.month }
            SpendraCsv.export(allExpenses, budgets)
        } else remote.export()
    }
    suspend fun importExpenses(inputs: List<ExpenseInput>) = locked {
        require(inputs.size in 1..100) { "Import 1–100 expenses at a time." }
        inputs.forEach { validateExpense(it.title, it.amount, it.date, it.category, it.description)?.let { msg -> error(msg) } }
        val accountId = accountId()
        val localMode = isLocal()
        val id = workspaceId(accountId)
        db.withTransaction {
            for (input in inputs) {
                val local = "local-${UUID.randomUUID()}"
                if (!localMode) enqueue(id, "expense-create", local, input.date.take(7), input.copy(clientMutationId = UUID.randomUUID().toString()))
                val expense = Expense(local, input.title, input.amount, input.description, input.category, input.date, input.source, java.time.Instant.now().toString())
                if (localMode) replaceLocalExpense(id, local, expense) else replaceExpense(id, local, expense)
            }
        }
        updateWidget(accountId)
        if (!localMode) schedule()
    }
    suspend fun retry() = locked {
        require(!isLocal()) { "Cloud synchronization is off in Local Mode." }
        val id = accountId()
        dao.mutations(id).filter { it.error != null }.forEach { dao.put(it.copy(error = null)) }
        schedule()
    }
    suspend fun discard() = locked {
        require(!isLocal()) { "Cloud synchronization is off in Local Mode." }
        val id = accountId()
        db.withTransaction { dao.clearMutations(id); dao.clearCache(id); put(id, "profile", store.read()!!.user) }
        updateWidget(id)
    }
    private suspend fun syncLocalSnapshot(): Boolean {
        val id = store.read()?.user?.id ?: return true
        if (dao.cache(workspaceId(id, AppMode.LOCAL), "cloud:snapshot:v1") != null) return true
        _syncing.value = true
        _syncFailure.value = null
        try {
            downloadCloudSnapshot(id)
            return true
        } catch (e: CancellationException) {
            throw e
        } catch (e: ApiFailure) {
            _syncFailure.value = id to (e.message ?: "Account data download failed.")
            return e.status == 408 || e.status == 429 || e.status >= 500
        } catch (e: IOException) {
            _syncFailure.value = id to (e.message ?: "Account data download failed. Will retry automatically.")
            return false
        } catch (e: Exception) {
            _syncFailure.value = id to (e.message ?: "Unable to prepare account data for offline use.")
            return true
        } finally {
            _syncing.value = false
        }
    }

    suspend fun sync(): Boolean = locked {
        if (isLocal()) return@locked syncLocalSnapshot()
        _syncing.value = true
        try {
        val id = store.read()?.user?.id ?: return@locked true
        _syncFailure.value = null
        while (true) {
            val mutation = dao.mutations(id).firstOrNull() ?: break
            if (mutation.error != null) return@locked true
            try {
                val body = gson.fromJson(mutation.payload, JsonElement::class.java)
                var newId: String? = null
                when (mutation.kind) {
                    "expense-create" -> newId = remote.post("expenses", body).asJsonObject.get("_id").asString
                    "expense-update" -> remote.patch("expenses/${mutation.target}", body.asJsonObject.apply {
                        remove("clientMutationId"); remove("source")
                    })
                    "expense-delete" -> try { remote.delete("expenses/${mutation.target}") } catch (e: ApiFailure) { if (e.status != 404) throw e }
                    "budget-create" -> {
                        try { newId = remote.post("budgets", body).asJsonObject.get("_id").asString }
                        catch (e: ApiFailure) {
                            if (e.status != 400 && e.status != 409) throw e
                            val existing = gson.fromJson(remote.get("budgets/month/${mutation.month}"), Budget::class.java)
                            val desired = gson.fromJson(body, BudgetInput::class.java)
                            if (existing == null || existing.essentialItems.map { it.copy() } != desired.essentialItems) throw e
                            newId = existing._id
                        }
                    }
                    "budget-update" -> remote.patch("budgets/${mutation.target}", body)
                    else -> error("Unknown operation")
                }
                db.withTransaction {
                    // Older queued changes may predate the refresh marker.
                    put(id, "refresh:${mutation.month}", true)
                    if (newId != null) {
                        dao.retarget(id, mutation.target, newId!!)
                        for (row in dao.caches(id)) {
                            if (row.key.startsWith("expenses:")) {
                                val list = gson.fromJson<List<Expense>>(row.json, expenseListType)
                                if (list.any { it._id == mutation.target })
                                    put(id, row.key, list.map { if (it._id == mutation.target) it.copy(_id = newId!!) else it })
                            } else if (row.key.startsWith("budget:")) {
                                val b = gson.fromJson(row.json, Budget::class.java)
                                if (b != null && b._id == mutation.target) put(id, row.key, b.copy(_id = newId!!))
                            }
                        }
                    }
                    dao.remove(id, mutation.id)
                }
            } catch (e: ApiFailure) {
                // An expired session must be restored before the queue can run.
                // Signing in schedules it again for this account.
                if (e.status == 401 && store.read() == null) return@locked true
                if (e.status == 408 || e.status == 429 || e.status >= 500) {
                    _syncFailure.value = id to (e.message ?: "Sync failed. Will retry automatically.")
                    return@locked false
                }
                dao.put(mutation.copy(error = e.message ?: "Sync failed"))
                return@locked true
            } catch (_: IOException) {
                _syncFailure.value = id to "Unable to sync. Will retry automatically."
                return@locked false
            }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                dao.put(mutation.copy(error = e.message ?: "Sync failed")); return@locked true
            }
        }
        // Keep refresh markers until both requests succeed, including across
        // process death or a connection loss immediately after a write.
        val months = dao.caches(id).filter { it.key.startsWith("refresh:") }
            .map { it.key.removePrefix("refresh:") }
        for (month in months) {
            try { refreshMonth(id, month) }
            catch (e: CancellationException) { throw e }
            catch (e: ApiFailure) {
                if (e.status == 401 && store.read() == null) return@locked true
                _syncFailure.value = id to (e.message ?: "Unable to refresh.")
                return@locked e.status != 408 && e.status != 429 && e.status < 500
            }
            catch (_: IOException) {
                _syncFailure.value = id to "Unable to refresh. Will retry automatically."
                return@locked false
            }
        }
        updateWidget(id)
        true
        } finally {
            _syncing.value = false
        }
    }
    private fun schedule() {
        val work = OneTimeWorkRequestBuilder<SyncWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS).build()
        WorkManager.getInstance(context).enqueueUniqueWork("spendra-sync", ExistingWorkPolicy.APPEND_OR_REPLACE, work)
    }
    fun requestSync() = schedule()

    suspend fun refreshWidget() = locked {
        val id = store.read()?.user?.id
        if (id == null) SpendingWidget.render(context, null) else updateWidget(id)
    }
    suspend fun captureSms(
        sender: String, body: String, receivedAt: Long, onOutcome: (SmsOutcome) -> Unit
    ): app.vercel.yourspendra.detection.Debit? {
        fun report(outcome: SmsOutcome) {
            SmsDebugLog.event(outcome.name)
            onOutcome(outcome)
        }
        val started = System.nanoTime()
        return locked {
            SmsDebugLog.event("REPOSITORY_LOCK_ACQUIRED", SmsDebugLog.elapsedMs(started))
            if (!app.vercel.yourspendra.BuildConfig.SMS_ENABLED) {
                report(SmsOutcome.SMS_DISABLED)
                return@locked null
            }
            val accountId = store.read()?.user?.id ?: run {
                report(SmsOutcome.SIGNED_OUT)
                return@locked null
            }
            val prefs = context.getSharedPreferences("sms", Context.MODE_PRIVATE)
            if (!prefs.getBoolean("enabled:$accountId", false)) {
                report(SmsOutcome.DETECTION_OFF)
                return@locked null
            }
            val id = workspaceId(accountId)
            val debit = app.vercel.yourspendra.detection.SmsParser.parse(body, receivedAt) {
                report(SmsOutcome.valueOf(it))
            } ?: return@locked null
            // Each received SMS gets its own review item, even if its text repeats.
            val candidateId = UUID.randomUUID().toString()
            val saveStarted = System.nanoTime()
            try {
                db.withTransaction {
                    check(dao.insertCandidate(Candidate(id, candidateId, debit.title, debit.amount, debit.date, sender)) != -1L) {
                        "Unable to create SMS review item."
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                report(SmsOutcome.SAVE_FAILED)
                throw e
            }
            report(SmsOutcome.SAVED)
            SmsDebugLog.event("DATABASE_FINISHED", SmsDebugLog.elapsedMs(saveStarted))
            debit
        }
    }
    suspend fun dismissCandidate(fingerprint: String) = locked {
        dao.removeCandidate(activeWorkspaceId(), fingerprint)
    }
    suspend fun approveCandidate(fingerprint: String, input: ExpenseInput) = locked {
        validateExpense(input.title, input.amount, input.date, input.category, input.description)?.let { error(it) }
        val accountId = accountId()
        val localMode = isLocal()
        val id = workspaceId(accountId)
        db.withTransaction {
            val candidate = requireNotNull(dao.candidate(id, fingerprint)) { "This transaction has already been reviewed." }
            val local = "local-${UUID.randomUUID()}"
            val body = input.copy(source = candidate.source, clientMutationId = if (localMode) null else UUID.randomUUID().toString())
            if (!localMode) enqueue(id, "expense-create", local, input.date.take(7), body)
            val expense = Expense(local, input.title.trim(), input.amount, input.description,
                input.category, input.date, candidate.source, java.time.Instant.now().toString())
            if (localMode) replaceLocalExpense(id, local, expense) else replaceExpense(id, local, expense)
            dao.removeCandidate(id, fingerprint)
        }
        // The expense is already saved locally. A widget refresh must not make
        // the confirmation appear to have failed.
        if (!localMode) schedule()
        try { updateWidget(accountId) }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* Widget refresh can be retried independently. */ }
    }

    suspend fun queueDetectedPaymentForReview(payment: DetectedPayment): PaymentCaptureOutcome = locked {
        val accountId = store.read()?.user?.id ?: return@locked PaymentCaptureOutcome.SIGNED_OUT
        if (!UpiDetectionSettings.isEnabled(context, accountId, payment.providerId)) {
            return@locked PaymentCaptureOutcome.DETECTION_OFF
        }
        require(payment.providerId.matches(Regex("[a-z0-9_]{2,40}"))) { "Invalid payment provider." }
        require(payment.directionEvidence.isNotBlank()) { "Outgoing payment evidence is required." }
        require(payment.amountPaise in 1..10_000_000_000L) { "Invalid payment amount." }
        val title = payment.payee.trim()
        val amount = payment.amountPaise / 100.0
        val date = payment.transactionDateTime.toLocalDate().toString()
        validateExpense(title, amount, date, "Miscellaneous", "")?.let { error(it) }
        val workspace = workspaceId(accountId)
        val referenceFingerprint = payment.referenceFingerprint()
        val candidateFingerprint = referenceFingerprint ?: UUID.randomUUID().toString()
        val source = "mobile_upi_${payment.providerId}"
        val inserted = db.withTransaction {
            val inserted = referenceFingerprint?.let { fingerprint ->
                dao.insertSeenPayment(
                    SeenPayment(workspace, payment.providerId, fingerprint, System.currentTimeMillis()),
                ) != -1L
            } ?: true
            inserted && dao.insertCandidate(
                Candidate(workspace, candidateFingerprint, title, amount, date, "UPI", source),
            ) != -1L
        }
        if (!inserted) return@locked PaymentCaptureOutcome.DUPLICATE
        PaymentCaptureOutcome.QUEUED_FOR_REVIEW
    }
}

@EntryPoint @InstallIn(SingletonComponent::class)
interface RepositoryEntryPoint { fun repository(): TrackerRepository }
class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val repo = EntryPointAccessors.fromApplication(applicationContext, RepositoryEntryPoint::class.java).repository()
        return if (repo.sync()) Result.success() else Result.retry()
    }
}
