package app.vercel.yourspendra.detection.upi

import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.time.LocalDateTime
import java.util.Locale

data class DetectedPayment(
    val providerId: String,
    val amountPaise: Long,
    val payee: String,
    val transactionDateTime: LocalDateTime,
    val providerReference: String?,
    val directionEvidence: String,
)

enum class PaymentCaptureOutcome { QUEUED_FOR_REVIEW, DUPLICATE, SIGNED_OUT, DETECTION_OFF }

/** Stable observation key used only to suppress repeated reads of the currently visible screen. */
fun DetectedPayment.fingerprint(): String {
    val reference = providerReference?.trim()?.uppercase(Locale.ROOT)?.takeIf(String::isNotEmpty)
    val identity = if (reference != null) {
        "$providerId:reference:$reference"
    } else {
        "$providerId:fallback:${payee.trim().lowercase(Locale.ROOT)}:$amountPaise:$transactionDateTime"
    }
    return identity.sha256()
}

/** Persistent deduplication is safe only when the provider exposes a transaction reference. */
fun DetectedPayment.referenceFingerprint(): String? {
    val reference = providerReference?.trim()?.uppercase(Locale.ROOT)?.takeIf(String::isNotEmpty) ?: return null
    return "$providerId:reference:$reference".sha256()
}

private fun String.sha256(): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(toByteArray(StandardCharsets.UTF_8))
    return digest.joinToString("") { "%02x".format(it) }
}

enum class PaymentParseReason {
    NOT_PAYMENT,
    NOT_OUTGOING,
    MISSING_AMOUNT,
    AMBIGUOUS_AMOUNT,
    MISSING_PAYEE,
    AMBIGUOUS_PAYEE,
    MISSING_DATE_TIME,
    AMBIGUOUS_DATE_TIME,
    INVALID_PAYMENT,
    TREE_LIMIT_REACHED,
}

sealed interface ProviderParseResult {
    data object NotPayment : ProviderParseResult
    data object NotOutgoing : ProviderParseResult
    data class Incomplete(val reason: PaymentParseReason) : ProviderParseResult
    data class Ambiguous(val reason: PaymentParseReason) : ProviderParseResult
    data class Detected(val payment: DetectedPayment) : ProviderParseResult
}

/** A short-lived, text-only copy of the supported payment screen hierarchy. */
data class PaymentScreenNode(
    val resourceId: String? = null,
    val text: String? = null,
    val contentDescription: String? = null,
    val children: List<PaymentScreenNode> = emptyList(),
)
