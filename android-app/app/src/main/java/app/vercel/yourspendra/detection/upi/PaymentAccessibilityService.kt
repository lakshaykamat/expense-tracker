package app.vercel.yourspendra.detection.upi

import android.accessibilityservice.AccessibilityService
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import app.vercel.yourspendra.data.RepositoryEntryPoint
import app.vercel.yourspendra.data.TrackerRepository
import app.vercel.yourspendra.notifications.TransactionReviewNotification
import dagger.hilt.android.EntryPointAccessors
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class PaymentAccessibilityService : AccessibilityService() {
    private val handler = Handler(Looper.getMainLooper())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var repository: TrackerRepository? = null
    private var pendingRead: Runnable? = null
    private var pendingRetry: Runnable? = null

    private var pendingSource: AccessibilityNodeInfo? = null
    private val captureGate = PaymentScreenObservationGate()

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        repository = EntryPointAccessors.fromApplication(applicationContext, RepositoryEntryPoint::class.java).repository()
        repository?.store?.restore()
        refreshServiceInfo()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val current = event ?: return
        if (current.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
            current.eventType != AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) return
        val packageName = current.packageName?.toString() ?: run {
            cancelPendingRead()
            return
        }
        val provider = PaymentProviderRegistry.forPackage(packageName) ?: run {
            cancelPendingRead()
            return
        }
        val accountId = repository?.store?.sessions?.value?.user?.id ?: return
        if (!UpiDetectionSettings.isEnabled(this, accountId, provider.id)) return

        // Content-change events are often coalesced and some arrive without a source.
        // Keep the most recent usable node, but don't restart the timer for every event:
        // animated content can otherwise postpone inspection forever.
        current.source?.let { source ->
            try {
                val copy = runCatching { AccessibilityNodeInfo.obtain(source) }.getOrNull()
                if (copy != null) {
                    recycle(pendingSource)
                    pendingSource = copy
                }
            } finally {
                recycle(source)
            }
        }
        if (pendingRead == null) {
            val readAfterQuiet = Runnable {
                pendingRead = null
                val source = pendingSource
                pendingSource = null
                inspectActiveWindow(provider, accountId, source)
            }
            pendingRead = readAfterQuiet
            handler.postDelayed(readAfterQuiet, SCREEN_READ_DELAY_MS)
        }
    }

    override fun onInterrupt() {
        cancelPendingRead()
    }

    override fun onDestroy() {
        onInterrupt()
        scope.cancel()
        if (instance === this) instance = null
        super.onDestroy()
    }

    private fun inspectActiveWindow(
        provider: PaymentAppProvider,
        accountId: String,
        eventSource: AccessibilityNodeInfo?,
        allowRetry: Boolean = true,
    ) {
        pendingRead = null
        if (!hasActiveProviderWindow(provider.packageName)) {
            recycle(eventSource)
            return
        }
        if (!UpiDetectionSettings.isEnabled(this, accountId, provider.id)) {
            recycle(eventSource)
            return
        }
        val roots = rootsForPackage(provider.packageName)
        eventSource?.let { source -> rootFromSource(source, provider.packageName)?.let(roots::add) }
        if (roots.isEmpty()) {
            UpiDiagnostics.record(this, "NO_ACTIVE_WINDOW")
            return
        }
        var best: ProviderParseResult = ProviderParseResult.NotPayment
        var bestScore = 0
        var treeReadFailed = false
        val detected = linkedMapOf<String, DetectedPayment>()
        for (root in roots) {
            val snapshot = try {
                snapshot(root, provider)
            } catch (_: TreeLimitReached) {
                val limited = ProviderParseResult.Incomplete(PaymentParseReason.TREE_LIMIT_REACHED)
                if (parseScore(limited) > bestScore) {
                    best = limited
                    bestScore = parseScore(limited)
                }
                continue
            } catch (_: RuntimeException) {
                treeReadFailed = true
                continue
            } finally {
                recycle(root)
            }
            when (val parsed = provider.parseOutgoingPayment(snapshot)) {
                is ProviderParseResult.Detected -> detected[parsed.payment.fingerprint()] = parsed.payment
                else -> if (parseScore(parsed) > bestScore) {
                    best = parsed
                    bestScore = parseScore(parsed)
                }
            }
        }
        val result = when {
            detected.size > 1 -> ProviderParseResult.Ambiguous(PaymentParseReason.INVALID_PAYMENT)
            detected.size == 1 -> ProviderParseResult.Detected(detected.values.single())
            best === ProviderParseResult.NotPayment && treeReadFailed -> {
                UpiDiagnostics.record(this, "TREE_READ_FAILED")
                return
            }
            else -> best
        }

        if (result !is ProviderParseResult.Incomplete) cancelPendingRetry()

        when (result) {
            ProviderParseResult.NotPayment -> {
                captureGate.observeNonPayment()
                UpiDiagnostics.record(this, PaymentParseReason.NOT_PAYMENT.name)
            }
            ProviderParseResult.NotOutgoing -> {
                captureGate.observeNonPayment()
                UpiDiagnostics.record(this, PaymentParseReason.NOT_OUTGOING.name)
            }
            is ProviderParseResult.Incomplete -> {
                UpiDiagnostics.record(this, result.reason.name)
                if (allowRetry && pendingRetry == null) {
                    val retry = Runnable {
                        pendingRetry = null
                        inspectActiveWindow(provider, accountId, null, allowRetry = false)
                    }
                    pendingRetry = retry
                    handler.postDelayed(retry, INCOMPLETE_RETRY_DELAY_MS)
                }
            }
            is ProviderParseResult.Ambiguous -> UpiDiagnostics.record(this, result.reason.name)
            is ProviderParseResult.Detected -> {
                val observation = result.payment.fingerprint()
                if (!captureGate.accept(observation)) {
                    val status = if (captureGate.waitingForNewPayment()) {
                        "WAITING_FOR_NEW_PAYMENT"
                    } else PaymentCaptureOutcome.DUPLICATE.name
                    UpiDiagnostics.record(this, status)
                    return
                }
                scope.launch {
                    try {
                        if (!isProviderForeground(provider.packageName)) return@launch
                        if (!UpiDetectionSettings.isEnabled(this@PaymentAccessibilityService, accountId, provider.id)) return@launch
                        val outcome = (repository ?: return@launch).queueDetectedPaymentForReview(result.payment)
                        var diagnostic = outcome.name
                        if (outcome == PaymentCaptureOutcome.QUEUED_FOR_REVIEW && isProviderForeground(provider.packageName)) {
                            val notificationStatus = TransactionReviewNotification.post(
                                this@PaymentAccessibilityService,
                                result.payment.amountPaise / 100.0,
                                result.payment.payee,
                            )
                            diagnostic = "${outcome.name}_${notificationStatus.name}"
                        }
                        UpiDiagnostics.record(this@PaymentAccessibilityService, diagnostic)
                        if (outcome == PaymentCaptureOutcome.DETECTION_OFF || outcome == PaymentCaptureOutcome.SIGNED_OUT) {
                            handler.post {
                                if (hasActiveProviderWindow(provider.packageName)) captureGate.resetIfCurrent(observation)
                            }
                        }
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Exception) {
                        handler.post {
                            if (hasActiveProviderWindow(provider.packageName)) captureGate.resetIfCurrent(observation)
                        }
                        UpiDiagnostics.record(this@PaymentAccessibilityService, "SAVE_FAILED")
                    }
                }
            }
        }
    }

    private fun snapshot(root: AccessibilityNodeInfo, provider: PaymentAppProvider): PaymentScreenNode {
        var visited = 0
        fun copy(node: AccessibilityNodeInfo, depth: Int): PaymentScreenNode {
            if (depth > MAX_DEPTH || ++visited > MAX_NODES) throw TreeLimitReached()
            val resourceId = runCatching { node.viewIdResourceName }.getOrNull()
            if (provider.shouldSkipNode(resourceId)) {
                return PaymentScreenNode(resourceId = resourceId)
            }
            val children = buildList {
                for (index in 0 until node.childCount) {
                    val child = node.getChild(index) ?: continue
                    try {
                        add(copy(child, depth + 1))
                    } finally {
                        recycle(child)
                    }
                }
            }
            return PaymentScreenNode(
                resourceId = resourceId,
                text = node.text?.toString(),
                contentDescription = node.contentDescription?.toString(),
                children = children,
            )
        }
        return copy(root, 0)
    }

    private fun parseScore(result: ProviderParseResult): Int = when (result) {
        ProviderParseResult.NotPayment -> 0
        ProviderParseResult.NotOutgoing -> 1
        is ProviderParseResult.Incomplete, is ProviderParseResult.Ambiguous -> 2
        is ProviderParseResult.Detected -> 3
    }

    private fun rootFromSource(source: AccessibilityNodeInfo, packageName: String): AccessibilityNodeInfo? {
        if (source.packageName?.toString() != packageName) {
            recycle(source)
            return null
        }
        var root = source
        repeat(MAX_DEPTH) {
            val parent = runCatching { root.parent }.getOrNull() ?: return root
            if (parent.packageName?.toString() != packageName) {
                recycle(parent)
                return root
            }
            recycle(root)
            root = parent
        }
        return root
    }

    /** Traverses only windows belonging to the configured provider. */
    private fun rootsForPackage(packageName: String): MutableList<AccessibilityNodeInfo> {
        val roots = mutableListOf<AccessibilityNodeInfo>()
        val activeRoot = rootInActiveWindow
        if (activeRoot?.packageName?.toString() == packageName) roots.add(activeRoot) else recycle(activeRoot)

        val visibleWindows = runCatching { windows }.getOrNull().orEmpty()
        val orderedWindows = runCatching { visibleWindows.sortedByDescending { it.isActive } }.getOrElse { visibleWindows }
        for ((index, window) in orderedWindows.withIndex()) {
            try {
                if (index >= MAX_WINDOWS) continue
                val root = runCatching { window.root }.getOrNull() ?: continue
                if (root.packageName?.toString() == packageName) roots.add(root) else recycle(root)
            } finally {
                recycle(window)
            }
        }
        return roots
    }

    private fun cancelPendingRead() {
        pendingRead?.let(handler::removeCallbacks)
        pendingRead = null
        cancelPendingRetry()
        recycle(pendingSource)
        pendingSource = null
    }

    private fun cancelPendingRetry() {
        pendingRetry?.let(handler::removeCallbacks)
        pendingRetry = null
    }

    private fun hasActiveProviderWindow(packageName: String): Boolean {
        val activeRoot = rootInActiveWindow ?: return false
        return try {
            activeRoot.packageName?.toString() == packageName
        } finally {
            recycle(activeRoot)
        }
    }

    private suspend fun isProviderForeground(packageName: String): Boolean =
        withContext(Dispatchers.Main.immediate) { hasActiveProviderWindow(packageName) }

    @Suppress("DEPRECATION")
    private fun recycle(node: AccessibilityNodeInfo?) {
        node?.recycle()
    }

    @Suppress("DEPRECATION")
    private fun recycle(window: AccessibilityWindowInfo?) {
        window?.recycle()
    }

    private fun refreshServiceInfo() {
        captureGate.reset()
        cancelPendingRead()
        val info = serviceInfo ?: return
        val accountId = repository?.store?.sessions?.value?.user?.id
        val enabledProviders = accountId?.let { UpiDetectionSettings.enabledProviders(this, it) }.orEmpty()
        val enabledPackageNames = PaymentProviderRegistry.providers
            .filter { it.id in enabledProviders }
            .map { it.packageName }
            .toTypedArray()
        info.eventTypes = if (enabledPackageNames.isEmpty()) 0 else
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED or AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED
        info.packageNames = enabledPackageNames
        info.notificationTimeout = EVENT_COALESCE_MS
        setServiceInfo(info)
    }

    private class TreeLimitReached : RuntimeException()

    companion object {
        // Read promptly, then give an incomplete payment screen one more chance
        // to finish rendering even if PhonePe sends no further content events.
        private const val EVENT_COALESCE_MS = 100L
        private const val SCREEN_READ_DELAY_MS = 200L
        private const val INCOMPLETE_RETRY_DELAY_MS = 300L
        private const val MAX_NODES = 1_500
        private const val MAX_DEPTH = 50
        private const val MAX_WINDOWS = 12
        @Volatile private var instance: PaymentAccessibilityService? = null

        fun refreshEnabledProviders() {
            instance?.refreshServiceInfo()
        }
    }
}
