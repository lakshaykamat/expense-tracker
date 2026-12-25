package app.vercel.yourspendra.detection.upi.phonepe

import app.vercel.yourspendra.detection.upi.DetectedPayment
import app.vercel.yourspendra.detection.upi.PaymentParseReason
import app.vercel.yourspendra.detection.upi.PaymentScreenNode
import app.vercel.yourspendra.detection.upi.ProviderParseResult
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeFormatterBuilder
import java.util.Locale

/** Conservative PhonePe rules. Missing structure or direction is always a skip. */
class PhonePePaymentParser {
    private val success = Regex("\\bpayment\\s+successful\\b", RegexOption.IGNORE_CASE)
    private val outgoing = Regex(
        "\\b(?:you\\s+paid|paid\\s+to|sent\\s+to|payment\\s+sent\\s+to|debited\\s+from|split\\s+expense)\\b",
        RegexOption.IGNORE_CASE,
    )
    private val incoming = Regex("\\b(?:received|credited|refund(?:ed)?|cashback|reversed)\\b", RegexOption.IGNORE_CASE)
    private val amount = Regex("(?:₹|\\bINR\\b|\\bRs\\.?)(?:\\s*)([0-9][0-9,]*(?:\\.[0-9]{1,2})?)", RegexOption.IGNORE_CASE)
    private val upiAddress = Regex("[\\p{L}0-9.*•_+-]+@[\\p{L}0-9.-]+")
    private val action = Regex("^(?:split\\s+expense|view\\s+details|share\\s+receipt|done)$", RegexOption.IGNORE_CASE)
    private val payee = Regex(
        "\\b(?:paid\\s+to|sent\\s+to|payment\\s+sent\\s+to)\\s+([^₹,;|\\n]+?)(?=\\s+(?:on|at)\\s+\\d|\\s+₹|[·|,;]|$)",
        RegexOption.IGNORE_CASE,
    )
    private val reference = Regex("\\b(?:UPI\\s*)?(?:reference|ref(?:erence)?\\s*(?:no\\.?|number)?|UTR)\\s*[:#-]?\\s*([A-Z0-9]{8,30})\\b", RegexOption.IGNORE_CASE)
    private val dateTimeFormatters = listOf(
        formatter("uuuu-MM-dd HH:mm:ss"), formatter("uuuu-MM-dd HH:mm"),
        formatter("d/M/uuuu HH:mm:ss"), formatter("d/M/uuuu HH:mm"),
        formatter("d-M-uuuu HH:mm:ss"), formatter("d-M-uuuu HH:mm"),
        formatter("d MMMM uuuu 'at' h:mm a"),
        formatter("d MMM uuuu, h:mm a"), formatter("d MMM uuuu h:mm a"),
        formatter("d MMMM uuuu, h:mm a"), formatter("d MMMM uuuu h:mm a"),
        formatter("d MMM yy, h:mm a"), formatter("d MMM yy h:mm a"),
    )

    fun parse(root: PaymentScreenNode): ProviderParseResult {
        val allSuccessPaths = findSuccessPaths(root, emptyList())
        val successPaths = allSuccessPaths.filterNot { candidate ->
            allSuccessPaths.any { other -> other.size > candidate.size && other.take(candidate.size) == candidate }
        }
        if (successPaths.isEmpty()) return ProviderParseResult.NotPayment
        if (successPaths.size > 1) return ProviderParseResult.Ambiguous(PaymentParseReason.INVALID_PAYMENT)

        val successPath = successPaths.single()
        val branch = successPath.asReversed().firstOrNull { node ->
            texts(node).any { outgoing.containsMatchIn(it) || incoming.containsMatchIn(it) }
        } ?: return ProviderParseResult.NotOutgoing
        val branchTexts = texts(branch)
        if (branchTexts.any(incoming::containsMatchIn) || branchTexts.none(outgoing::containsMatchIn)) {
            return ProviderParseResult.NotOutgoing
        }
        val evidence = branchTexts.first(outgoing::containsMatchIn).trim().take(120)

        val amounts = branchTexts.flatMap { text -> amount.findAll(text).mapNotNull { match ->
            runCatching {
                BigDecimal(match.groupValues[1].replace(",", ""))
                    .movePointRight(2).setScale(0, RoundingMode.UNNECESSARY).longValueExact()
            }.getOrNull()
        } }.filter { it in 1..10_000_000_000L }
        if (amounts.isEmpty()) return ProviderParseResult.Incomplete(PaymentParseReason.MISSING_AMOUNT)
        if (amounts.size != 1) return ProviderParseResult.Ambiguous(PaymentParseReason.AMBIGUOUS_AMOUNT)

        val payees = branchTexts.flatMap { text -> payee.findAll(text).map { it.groupValues[1].trim() } }
            .map { it.replace(Regex("\\s+"), " ").trim(' ', '.', '-', '•') }
            .filter { it.length in 3..100 }
        val resolvedPayees = if (payees.isNotEmpty()) payees else findPayeeBesideUpiAddress(branchTexts)
        if (resolvedPayees.isEmpty()) return ProviderParseResult.Incomplete(PaymentParseReason.MISSING_PAYEE)
        if (resolvedPayees.size != 1) return ProviderParseResult.Ambiguous(PaymentParseReason.AMBIGUOUS_PAYEE)

        val dateTimes = branchTexts.mapNotNull(::parseDateTime)
        if (dateTimes.isEmpty()) return ProviderParseResult.Incomplete(PaymentParseReason.MISSING_DATE_TIME)
        if (dateTimes.size != 1) return ProviderParseResult.Ambiguous(PaymentParseReason.AMBIGUOUS_DATE_TIME)

        val references = branchTexts.flatMap { text -> reference.findAll(text).map { it.groupValues[1].uppercase(Locale.ROOT) } }
            .distinct()
        if (references.size > 1) return ProviderParseResult.Ambiguous(PaymentParseReason.INVALID_PAYMENT)

        return ProviderParseResult.Detected(
            DetectedPayment(
                providerId = PhonePeProvider.ID,
                amountPaise = amounts.single(),
                payee = resolvedPayees.single(),
                transactionDateTime = dateTimes.single(),
                providerReference = references.singleOrNull(),
                directionEvidence = evidence,
            ),
        )
    }

    private fun findSuccessPaths(node: PaymentScreenNode, path: List<PaymentScreenNode>): List<List<PaymentScreenNode>> {
        if (PhonePeProvider.shouldSkipResource(node.resourceId)) return emptyList()
        val nextPath = path + node
        val matches = listOfNotNull(node.text, node.contentDescription).any { success.containsMatchIn(it) }
        return (if (matches) listOf(nextPath) else emptyList()) + node.children.flatMap { findSuccessPaths(it, nextPath) }
    }

    private fun texts(root: PaymentScreenNode): List<String> {
        if (PhonePeProvider.shouldSkipResource(root.resourceId)) return emptyList()
        val ownTexts = listOfNotNull(root.text, root.contentDescription)
            .map(String::trim).filter(String::isNotEmpty).distinct()
        return ownTexts + root.children.flatMap(::texts)
    }

    /** PhonePe's confirmation card places the payee name immediately before its UPI ID. */
    private fun findPayeeBesideUpiAddress(branchTexts: List<String>): List<String> {
        val amountIndex = branchTexts.indexOfFirst { amount.containsMatchIn(it) }
        if (amountIndex <= 0) return emptyList()
        val upiIndex = branchTexts.subList(0, amountIndex).indexOfLast { upiAddress.containsMatchIn(it) }
        if (upiIndex <= 0) return emptyList()
        val candidate = branchTexts.subList(0, upiIndex).asReversed().firstOrNull { text ->
            text.length in 3..100 &&
                text.none(Char::isDigit) &&
                !text.contains('@') &&
                !amount.containsMatchIn(text) &&
                parseDateTime(text) == null &&
                !success.containsMatchIn(text) &&
                !incoming.containsMatchIn(text) &&
                !action.matches(text.trim()) &&
                text.matches(Regex("[\\p{L}][\\p{L} .’'-]{1,99}"))
        } ?: return emptyList()
        return listOf(candidate.trim())
    }

    private fun parseDateTime(text: String): LocalDateTime? {
        val normalized = text.replace(Regex("\\s+"), " ").trim()
        return dateTimeFormatters.firstNotNullOfOrNull { formatter ->
            runCatching { LocalDateTime.parse(normalized, formatter) }.getOrNull()
        }
    }

    private fun formatter(pattern: String): DateTimeFormatter = DateTimeFormatterBuilder()
        .parseCaseInsensitive().appendPattern(pattern).toFormatter(Locale.ENGLISH)
}
