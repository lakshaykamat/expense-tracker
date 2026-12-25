package app.vercel.yourspendra.detection

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

data class Debit(val title: String, val amount: Double, val date: String)

object SmsParser {
    private val excluded = Regex("""\b(otp|one[ -]?time password|verification code|offer|cashback|reward|win|winner|unsubscribe|sale|credited|received|refund(?:ed)?|reversed|deposited|added to your account)\b""", RegexOption.IGNORE_CASE)
    private val debit = Regex("""\b(debited|spent|purchase|paid|payment|txn|transaction|sent|withdrawn)\b""", RegexOption.IGNORE_CASE)
    private val amount = Regex("""(?:\bINR\b\s*|\bRs\.?\s*|₹\s*)([0-9][0-9,]*(?:\.[0-9]{1,2})?)""", RegexOption.IGNORE_CASE)
    private val debitedBy = Regex("""\bdebited\s+by\s+([0-9][0-9,]*(?:\.[0-9]{1,2})?)""", RegexOption.IGNORE_CASE)
    private val upiRecipient = Regex("""\b(?:to|at)\s+([a-z0-9][a-z0-9._-]*@[a-z0-9][a-z0-9.-]*)(?=\s|[,;]|$)""", RegexOption.IGNORE_CASE)
    private val merchants = listOf(
        Regex("""\b(?:at|to|towards|for|via)\s+([A-Z0-9][A-Z0-9 &'._-]{1,39}?)(?=\s+(?:on|using|via|ref(?:no)?|txn|available|bal|avl|dated)\b|[.,;]|$)""", RegexOption.IGNORE_CASE),
        Regex("""\b(?:UPI|POS|ECOM)\s*(?:txn|payment)?\s*(?:to|at)\s+([A-Z0-9][A-Z0-9 &'._-]{1,39}?)(?=\s+(?:on|using|via|ref(?:no)?|txn|available|bal)\b|[.,;]|$)""", RegexOption.IGNORE_CASE)
    )
    private val date = Regex("""\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b""")
    private val namedDate = Regex("""\b(\d{1,2})\s*[-/]?\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s*[-/,]?\s*(\d{2,4})\b""", RegexOption.IGNORE_CASE)
    private val months = listOf("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")

    fun parse(body: String, receivedAt: Long, onRejected: ((String) -> Unit)? = null): Debit? {
        fun reject(reason: String): Debit? {
            onRejected?.invoke(reason)
            return null
        }
        if (receivedAt <= 0) return reject("INVALID_TIMESTAMP")
        val text = body.replace(Regex("""\s+"""), " ").trim()
        if (excluded.containsMatchIn(text)) return reject("EXCLUDED_CONTENT")
        if (!debit.containsMatchIn(text)) return reject("NO_DEBIT")
        val value = (amount.find(text) ?: debitedBy.find(text))?.groupValues?.get(1)
            ?.replace(",", "")?.toDoubleOrNull() ?: return reject("NO_AMOUNT")
        if (!value.isFinite() || value <= 0 || value > 100_000_000) return reject("INVALID_AMOUNT")
        val merchant = upiRecipient.find(text)?.groupValues?.get(1)
            ?: merchants.asSequence().mapNotNull { it.find(text)?.groupValues?.get(1)?.trim() }
            .firstOrNull { it.length >= 2 }
        val title = merchant?.replace(Regex("""\s{2,}"""), " ")?.trim('*', '#', '-')?.trim()?.take(100)
            ?.takeIf { it.length >= 2 } ?: "Payment"
        val numeric = date.find(text)
        val named = namedDate.find(text)
        val day = runCatching {
            val match = numeric ?: named
            if (match == null) Instant.ofEpochMilli(receivedAt).atZone(ZoneOffset.UTC).toLocalDate()
            else {
                val (d, m, y) = match.destructured
                val year = y.toInt().let { if (it < 100) it + 2000 else it }
                val month = if (numeric != null) m.toInt() else months.indexOf(m.lowercase()) + 1
                LocalDate.of(year, month, d.toInt())
            }
        }.getOrNull() ?: return reject("INVALID_DATE")
        return Debit(title, value, day.toString())
    }
}
