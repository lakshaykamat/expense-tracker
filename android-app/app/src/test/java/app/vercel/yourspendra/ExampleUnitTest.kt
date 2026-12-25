package app.vercel.yourspendra

import app.vercel.yourspendra.data.*
import app.vercel.yourspendra.detection.SmsParser
import org.junit.Assert.*
import org.junit.Test

class TrackerLogicTest {
    @Test fun acceptsOutgoingPaymentsWithoutRecipient() {
        val time = 1769904000000L
        assertEquals(
            app.vercel.yourspendra.detection.Debit("Payment", 1000.0, "2026-12-21"),
            SmsParser.parse("Sent Rs.1000.00 from Kotak Bank A/c X1234 on 21-12-26.", time)
        )
        assertEquals(250.0, SmsParser.parse("Your account debited by 250", time)?.amount ?: 0.0, 0.0)
        assertNull(SmsParser.parse("Received Rs.1000.00 in your account", time))
        assertNull(SmsParser.parse("OTP for payment Rs.1000.00", time))
    }
    @Test fun parsesKotakSentWithNamedRecipient() {
        val message = "Sent Rs.1.00 from Kotak Bank A/c X1234 to TEST KAMAT on 21-12-26. UPI Ref 123456789012. Not done by you? Tap https\\://kotak.bank.in/KBANKT/Fraud"
        assertEquals(
            app.vercel.yourspendra.detection.Debit("TEST KAMAT", 1.0, "2026-12-21"),
            SmsParser.parse(message, 1769904000000L)
        )
    }
    @Test fun parsesKotakSentAndSkipsReceived() {
        val time = 1769904000000L
        val sent = "Sent Rs.1000.00 from Kotak Bank A/c X1234 to 9999999999@ptyes on 21-12-26. UPI Ref 123456789012. Not done by you? Tap https\\://kotak.bank.in/KBANKT/Fraud"
        val received = "Received Rs.1.00 from TEST USER in your Kotak811 a/c XX1234 on 21-Dec-26. UPI ref no. 123456789012. View balance: https\\://kotk.in/example -Kotak"
        assertEquals(
            app.vercel.yourspendra.detection.Debit("9999999999@ptyes", 1000.0, "2026-12-21"),
            SmsParser.parse(sent, time)
        )
        assertNull(SmsParser.parse(received, time))
    }

    @Test fun reportsWhySmsWasSkipped() {
        val time = 1769904000000L
        val reasons = mutableListOf<String>()
        assertNull(SmsParser.parse("Received Rs.1.00 from TEST USER", time) { reasons.add(it) })
        assertNull(SmsParser.parse("Sent to TEST USER", time) { reasons.add(it) })
        assertNull(SmsParser.parse("Rs.10 debited at Cafe on 31/02/2026", time) { reasons.add(it) })
        assertEquals(listOf("EXCLUDED_CONTENT", "NO_AMOUNT", "INVALID_DATE"), reasons)
    }
    @Test fun parsesKotakUpiIdRecipient() {
        val message = "Sent Rs.60.00 from Kotak Bank A/c X7905 to 9319360277@ptyes on 20-12-26. UPI Ref 672004399760. Not done by you? Tap https://kotak.bank.in/KBANKT/Fraud"
        assertEquals(
            app.vercel.yourspendra.detection.Debit("9319360277@ptyes", 60.0, "2026-12-20"),
            SmsParser.parse(message, 1769904000000L)
        )
    }
    @Test fun parsesKotakSentUpiMessages() {
        val samples = listOf(
            "Sent Rs.700.00 from Kotak Bank A/c X3608 to MONIKA KUMARI on 17-12-26. UPI Ref 037286208506. Not done by you? Tap https\\://kotak.bank.in/KBANKT/Fraud" to
                app.vercel.yourspendra.detection.Debit("MONIKA KUMARI", 700.0, "2026-12-17"),
            "Sent Rs.35.00 from Kotak Bank A/c X3608 to Aman  Kumar on 10-12-26. UPI Ref 377028992112. Not done by you? Tap https\\://kotak.bank.in/KBANKT/Fraud" to
                app.vercel.yourspendra.detection.Debit("Aman Kumar", 35.0, "2026-12-10"),
            "Sent Rs.316.50 from Kotak Bank A/c X3608 to Innovative Retail Co on 11-12-26. UPI Ref 813095060155. Not done by you? Tap https\\://kotak.bank.in/KBANKT/Fraud" to
                app.vercel.yourspendra.detection.Debit("Innovative Retail Co", 316.5, "2026-12-11")
        )
        samples.forEach { (message, expected) ->
            assertEquals(expected, SmsParser.parse(message, 1769904000000L))
        }
    }
    @Test fun expensesKeepSameOrderForLocalAndServerDates() {
        val older = Expense("a", date = "2026-02-01T00:00:00.000Z", createdAt = "2026-02-01T10:00:00.100Z")
        val newer = Expense("b", date = "2026-02-01", createdAt = "2026-02-01T10:00:00.120Z")
        val nextDay = Expense("c", date = "2026-02-02")
        assertEquals(listOf("c", "b", "a"), listOf(older, nextDay, newer).orderedExpenses().map { it._id })
        assertEquals(listOf("c", "b", "a"), listOf(newer, older, nextDay).orderedExpenses().map { it._id })
    }
    @Test fun parsesKotakDebitAlert() {
        val debit = SmsParser.parse(
            "Rs.6.00 debited from A/C XXX7905 via Kotak Bank PG ref no.0258088492 on 17-DEC-26 .Not you? Click https://kotak.bank.in/KBANKT/fraud",
            1769904000000L
        )!!
        assertEquals(6.0, debit.amount, 0.0)
        assertEquals("Kotak Bank PG", debit.title)
        assertEquals("2026-12-17", debit.date)
    }
    @Test fun expenseValidationRejectsInvalidDatesAndAmounts() {
        assertNull(validateExpense("Lunch", 20.0, "2026-02-28", "Food", ""))
        assertNotNull(validateExpense("Lunch", 20.0, "2026-02-30", "Food", ""))
        assertNotNull(validateExpense("Lunch", Double.NaN, "2026-02-28", "Food", ""))
        assertNotNull(validateExpense("Lunch", 0.0, "2026-02-28", "Food", ""))
    }
    @Test fun monthAndAnalysis() {
        assertEquals("2025-12", shiftMonth("2026-01", -1))
        val result = analyze(listOf(Expense("1", "Lunch", 50.0, category = "Food", date = "2026-02-01"),
            Expense("2", "Bus", 20.0, category = "Transportation", date = "2026-02-08")))
        assertEquals(70.0, result.total, 0.0)
        assertEquals(50.0, result.weekly[1]!!, 0.0)
        assertEquals("1", result.largest.first()._id)
    }
    @Test fun csvHandlesQuotedFieldsAndRejectsInvalidRows() {
        val csv = "EXPENSES\n_id,title,amount,description,category,date\n1,\"Lunch, tea\",50,\"a \"\"quote\"\"\",Food,2026-02-01\n\nBUDGETS\nNo budgets found."
        val parsed = SpendraCsv.parse(csv)
        assertEquals("Lunch, tea", parsed.single().title)
        assertEquals("a \"quote\"", parsed.single().description)
        assertThrows(IllegalArgumentException::class.java) {
            SpendraCsv.parse("EXPENSES\ntitle,amount,date\nLunch,-1,2026-02-01")
        }
    }
    @Test fun csvLimitsImport() {
        val csv = "EXPENSES\ntitle,amount,date\n" + (1..101).joinToString("\n") { "Lunch,10,2026-02-01" }
        assertThrows(IllegalArgumentException::class.java) { SpendraCsv.parse(csv) }
    }
    @Test fun parsesFullAccountExportIncludingQuotedBudgetItems() {
        val csv = """EXPENSES
_id,title,amount,description,category,date,createdAt,updatedAt
expense-1,Coffee,100,,Food,2026-02-01,2026-02-01,2026-02-01

BUDGETS
_id,month,essentialItems,totalBudget,userId,createdAt,updatedAt
budget-1,2026-02,"[{""name"":""Food"",""amount"":500}]",500,user-1,2026-02-01,2026-02-01"""
        val parsed = SpendraCsv.parseExport(csv)
        assertEquals("expense-1", parsed.expenses.single()._id)
        assertEquals("budget-1", parsed.budgets.single()._id)
        assertEquals("Food", parsed.budgets.single().essentialItems.single().name)
        assertEquals(500.0, parsed.budgets.single().limit, 0.0)
        assertEquals(100.0, parsed.budgets.single().spentAmount, 0.0)
    }
    @Test fun smsRequiresDebitAndRejectsPromotionsAndCredits() {
        val time = 1769904000000L
        val debit = SmsParser.parse("INR 1,250.50 debited at Cafe on 01/02/2026", time)
        assertEquals(1250.50, debit!!.amount, 0.0)
        assertEquals("2026-02-01", debit.date)
        assertEquals("2026-02-01", SmsParser.parse("INR 50 paid at Cafe on 01 Feb 2026", time)?.date)
        assertNull(SmsParser.parse("INR 10 credited at Cafe", time))
        assertNull(SmsParser.parse("OTP 1234 payment INR 10 at Cafe", time))
        assertNull(SmsParser.parse("INR 10 debited at Cafe on 31/02/2026", time))
    }
    @Test fun smsMatchesMobileDebitRules() {
        val time = 1769904000000L
        val reference = SmsParser.parse("Your card debited by 250 at Cafe on 01/02/2026", time)!!
        assertEquals(250.0, reference.amount, 0.0)
        assertEquals("Cafe", reference.title)
        assertEquals("AB", SmsParser.parse("Rs. 10 paid at AB", time)!!.title)
        assertNull(SmsParser.parse("INR 0 paid at Cafe", time))
        assertNull(SmsParser.parse("INR 10 payment offer at Cafe", time))
        assertNull(SmsParser.parse("INR 10 received at Cafe", time))
    }
}
