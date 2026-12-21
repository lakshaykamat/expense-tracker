package com.example.spendra.ui

import androidx.compose.foundation.*
import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.compose.*
import com.example.spendra.data.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch


private data class Tab(val route: String, val label: String, val icon: ImageVector)
private val tabs = listOf(
    Tab("expenses", "Expenses", Icons.Outlined.CurrencyRupee),
    Tab("budgets", "Budgets", Icons.Outlined.AccountBalanceWallet),
    Tab("insights", "Insights", Icons.Outlined.Insights),
    Tab("settings", "Settings", Icons.Outlined.Settings)
)

@Composable private fun ReviewTransactionPanel(
    candidate: Candidate,
    dismiss: () -> Unit,
    review: () -> Unit
) {
    Panel(contentPadding = 16.dp, spacing = 12.dp) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                candidate.title,
                style = MaterialTheme.typography.titleMedium,
                maxLines = 2,
                overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis
            )
            Text(displayMoney(candidate.amount), style = MaterialTheme.typography.titleLarge)
        }
        HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = .3f))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                onClick = dismiss,
                modifier = Modifier.weight(1f),
                shape = MaterialTheme.shapes.small
            ) { Text("Dismiss") }
            Button(
                onClick = review,
                modifier = Modifier.weight(1f),
                shape = MaterialTheme.shapes.small
            ) { Text("Review") }
        }
    }
}
@Composable private fun TrackerNavigation(route: String?, navigate: (String) -> Unit) {
    Surface(color = MaterialTheme.colorScheme.surface, tonalElevation = 0.dp) {
        Row(Modifier.fillMaxWidth().navigationBarsPadding().height(64.dp)) {
            tabs.forEach { tab ->
                val selected = route == tab.route ||
                    (route == "data-tools" && tab.route == "settings")
                val color by animateColorAsState(
                    if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                    animationSpec = tween(UI_MOTION_MS), label = "Tab color"
                )
                Column(Modifier.weight(1f).fillMaxHeight().selectable(selected = selected, role = Role.Tab,
                    onClick = { navigate(tab.route) }), horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center) {
                    Icon(tab.icon, null, Modifier.size(22.dp), tint = color)
                    Text(tab.label, style = MaterialTheme.typography.labelSmall, color = color, maxLines = 1)
                }
            }
        }
    }
}
@Composable fun TrackerApp(vm: TrackerViewModel, review: Boolean, consumeReview: () -> Unit) {
    val session by vm.session.collectAsStateWithLifecycle()
    val data by vm.data.collectAsStateWithLifecycle()
    val month by vm.month.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val error by vm.error.collectAsStateWithLifecycle()
    val loadError by vm.loadError.collectAsStateWithLifecycle()
    val syncFailure by vm.repo.syncFailure.collectAsStateWithLifecycle()
    val syncing by vm.repo.syncing.collectAsStateWithLifecycle()
    if (session == null) {
        AuthScreen(vm, busy, error)
        return
    }
    key(session!!.user.id) {
        val nav = rememberNavController()
        val entry by nav.currentBackStackEntryAsState()
        val route = entry?.destination?.route ?: "expenses"
        var edit by remember { mutableStateOf<Expense?>(null) }
        var form by remember { mutableStateOf(false) }
        var formSaving by remember { mutableStateOf(false) }
        var formError by remember { mutableStateOf<String?>(null) }
        val snackbar = remember { SnackbarHostState() }
        val scope = rememberCoroutineScope()
        var candidate by remember { mutableStateOf<Candidate?>(null) }
        var deleting by remember { mutableStateOf<Expense?>(null) }
        var budgetSaving by remember { mutableStateOf(false) }
        var budgetSaveError by remember { mutableStateOf<String?>(null) }
        fun add() { edit = null; candidate = null; form = true }
        fun editExpense(e: Expense) { edit = e; candidate = null; form = true }
        fun navigate(destination: String) {
            nav.navigate(destination) {
                popUpTo(nav.graph.startDestinationId) { saveState = true }
                launchSingleTop = true
                restoreState = true
            }
        }
        LaunchedEffect(review) {
            if (review) { nav.navigate("review") { launchSingleTop = true }; consumeReview() }
        }
        val showBar = route != "data-tools" && route != "review" && route != "budget-edit" &&
            route != "expense-search" && route != "sms-diagnostics"
        Scaffold(snackbarHost = { SnackbarHost(snackbar) }, bottomBar = { if (showBar) TrackerNavigation(route, ::navigate) },
            floatingActionButton = {
                if (route == "expenses") {
                    FloatingActionButton(onClick = ::add, shape = CircleShape,
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary) {
                        Icon(Icons.Default.Add, "Add expense")
                    }
                }
            }) { padding ->
            Column(Modifier.fillMaxSize().padding(padding)) {
                val localDataFailure = syncFailure?.takeIf { data.localMode && it.first == session?.user?.id }?.second
                if (data.localMode && syncing) {
                    Surface(color = MaterialTheme.colorScheme.secondaryContainer, modifier = Modifier.fillMaxWidth()) {
                        Text("Preparing your account data for offline use…", Modifier.padding(12.dp),
                            color = MaterialTheme.colorScheme.onSecondaryContainer)
                    }
                }
                if (localDataFailure != null) {
                    Surface(color = MaterialTheme.colorScheme.errorContainer, modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text("Couldn’t download account data · $localDataFailure", Modifier.weight(1f),
                                color = MaterialTheme.colorScheme.onErrorContainer)
                            TextButton(onClick = { vm.repo.requestSync() }) { Text("Retry") }
                        }
                    }
                }
                val syncError = if (data.localMode) null else (
                    data.pending.firstNotNullOfOrNull { it.error }
                        ?: syncFailure?.takeIf { it.first == session?.user?.id }?.second
                    )
                if (syncError != null) {
                    Surface(color = MaterialTheme.colorScheme.errorContainer, modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text("Sync failed · $syncError", Modifier.weight(1f), color = MaterialTheme.colorScheme.onErrorContainer)
                            TextButton(onClick = { vm.action { vm.repo.retry() } }) { Text("Retry") }
                        }
                    }
                }
                error?.let { ErrorNotice(it) { vm.error.value = null } }
                if (loadError != null && syncError == null) ErrorNotice(loadError!!) { vm.loadError.value = null }
                NavHost(nav, startDestination = "expenses", modifier = Modifier.weight(1f),
                    enterTransition = { fadeIn(tween(UI_MOTION_MS)) },
                    exitTransition = { fadeOut(tween(UI_MOTION_MS)) },
                    popEnterTransition = { fadeIn(tween(UI_MOTION_MS)) },
                    popExitTransition = { fadeOut(tween(UI_MOTION_MS)) }) {
                    composable("expenses") {
                        ExpensesScreen(data, month, { vm.month.value = it },
                            { nav.navigate("review") }, { nav.navigate("expense-search") }, ::editExpense, { deleting = it })
                    }
                    composable("expense-search") {
                        ExpenseSearchScreen(data, month, { vm.month.value = it }, { nav.popBackStack() },
                            ::editExpense, { deleting = it })
                    }
                    composable("budgets") {
                        BudgetsScreen(data, month, { vm.month.value = it }) {
                            budgetSaveError = null
                            nav.navigate("budget-edit")
                        }
                    }
                    composable("insights") {
                        AnalysisScreen(data, month) { vm.month.value = it }
                    }
                    composable("budget-edit") {
                        BudgetEditScreen(data.budget, { nav.popBackStack() }, budgetSaving, budgetSaveError) { items ->
                            if (!budgetSaving) {
                                budgetSaving = true
                                budgetSaveError = null
                                val budgetId = data.budget?._id
                                scope.launch {
                                    try {
                                        vm.repo.saveBudget(month, items, budgetId)
                                        nav.popBackStack()
                                        scope.launch { snackbar.showSnackbar("Budget saved") }
                                    } catch (e: CancellationException) {
                                        throw e
                                    } catch (e: Exception) {
                                        budgetSaveError = e.message ?: "Unable to save budget. Please try again."
                                    } finally {
                                        budgetSaving = false
                                    }
                                }
                            }
                        }
                    }
                    composable("review") {
                        val groups = remember(data.candidates) { data.candidates.groupBy { it.date }.toSortedMap(reverseOrder()) }
                        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            item { PageHeader("Review transactions", back = { nav.popBackStack() }) }
                            if (groups.isEmpty()) item { Empty("No transactions to review.") }
                            groups.forEach { (date, candidates) ->
                                val dateLabel = runCatching {
                                    java.time.LocalDate.parse(date).format(
                                        java.time.format.DateTimeFormatter.ofPattern("MMM d, yyyy", java.util.Locale.getDefault())
                                    )
                                }.getOrDefault(date)
                                item { Text(
                                    dateLabel,
                                    style = MaterialTheme.typography.titleSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                ) }
                                items(candidates, key = { it.fingerprint }) { c ->
                                    ReviewTransactionPanel(
                                        candidate = c,
                                        dismiss = { vm.action { vm.repo.dismissCandidate(c.fingerprint) } },
                                        review = { candidate = c; edit = null; form = true }
                                    )
                                }
                            }
                        }
                    }
                    composable("settings") {
                        SettingsScreen(vm, data, session!!.user, { nav.navigate("review") },
                            { nav.navigate("data-tools") }, { nav.navigate("sms-diagnostics") })
                    }
                    composable("sms-diagnostics") {
                        SmsDiagnosticsScreen(vm) { nav.popBackStack() }
                    }
                    composable("data-tools") { DataToolsScreen(vm, data) { nav.popBackStack() } }
                }
            }
        }
        if (form) ExpenseDialog(edit, candidate, { if (!formSaving) { form = false; formError = null } },
            saving = formSaving, saveError = formError) { input ->
            if (!formSaving) {
                formSaving = true
                formError = null
                val currentCandidate = candidate
                scope.launch {
                    try {
                        if (currentCandidate != null) vm.repo.approveCandidate(currentCandidate.fingerprint, input)
                        else vm.repo.saveExpense(input, edit?._id)
                        form = false
                        if (currentCandidate != null) {
                            vm.month.value = input.date.take(7)
                            navigate("expenses")
                        }
                        scope.launch { snackbar.showSnackbar(if (currentCandidate != null) "Transaction added" else "Expense saved") }
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        formError = e.message ?: "Unable to save. Please try again."
                    } finally {
                        formSaving = false
                    }
                }
            }
        }
        deleting?.let { e ->
            Confirm("Delete expense?", "Delete ${e.title} for ${displayMoney(e.amount)}?", { deleting = null }) {
                if (!busy) {
                    deleting = null
                    vm.action { vm.repo.deleteExpense(e) }
                }
            }
        }
    }
}
@Composable private fun AuthScreen(vm: TrackerViewModel, busy: Boolean, error: String?) {
    var register by rememberSaveable { mutableStateOf(false) }
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var show by remember { mutableStateOf(false) }
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding(), contentAlignment = Alignment.Center) {
            val minHeight = maxHeight
            Column(Modifier.widthIn(max = 440.dp).fillMaxWidth().verticalScroll(rememberScrollState()).heightIn(min = minHeight)
                .padding(start = 24.dp, end = 24.dp, top = 24.dp, bottom = 64.dp),
                verticalArrangement = Arrangement.Center) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.ReceiptLong, null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.primary)
                    Text("  Spendra", style = MaterialTheme.typography.titleLarge)
                }
                Spacer(Modifier.height(16.dp))
                Text(if (register) "Create account" else "Welcome back", style = MaterialTheme.typography.headlineLarge)
                Text(if (register) "Start tracking your spending today" else "Sign in to your account",
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(20.dp))
                FormLabel("Email address")
                Spacer(Modifier.height(4.dp))
                CompactField(email, { email = it }, "name@example.com", "Email address", KeyboardType.Email)
                Spacer(Modifier.height(10.dp))
                FormLabel("Password")
                Spacer(Modifier.height(4.dp))
                CompactField(password, { password = it }, if (register) "At least 6 characters" else "Enter password",
                    "Password", KeyboardType.Password, masked = !show, trailing = {
                        IconButton(onClick = { show = !show }) {
                            Icon(if (show) Icons.Default.VisibilityOff else Icons.Default.Visibility,
                                if (show) "Hide password" else "Show password")
                        }
                    })

                if (error != null) ErrorNotice(error) { vm.error.value = null }
                Spacer(Modifier.height(16.dp))
                Button(onClick = { vm.login(email, password, register) }, enabled = !busy,
                    modifier = Modifier.fillMaxWidth(), shape = MaterialTheme.shapes.small) {
                    Text(if (busy) "Please wait…" else if (register) "Create account" else "Sign in")
                }
                TextButton(onClick = { register = !register; vm.error.value = null },
                    modifier = Modifier.align(Alignment.CenterHorizontally)) {
                    Text(if (register) "Already have an account? Sign in" else "Don't have an account? Create account")
                }
            }
        }
    }
}
