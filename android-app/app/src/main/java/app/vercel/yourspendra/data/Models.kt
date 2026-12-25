package app.vercel.yourspendra.data

import java.time.LocalDate
import java.time.YearMonth
import java.util.Locale

data class Profile(val id: String = "", val email: String = "", val createdAt: String? = null, val lastLoginAt: String? = null)
data class Session(val access_token: String, val refresh_token: String, val user: Profile)
data class Expense(val _id: String = "", val title: String = "", val amount: Double = 0.0,
    val description: String? = null, val category: String? = null, val date: String = "", val source: String? = null,
    val createdAt: String? = null)
fun List<Expense>.orderedExpenses(): List<Expense> = sortedWith(
    compareByDescending<Expense> { it.date.take(10) }
        .thenByDescending { runCatching { java.time.Instant.parse(it.createdAt) }.getOrNull() ?: java.time.Instant.MIN }
        .thenByDescending { it._id }
)
data class ExpenseInput(val title: String, val amount: Double, val description: String,
    val category: String, val date: String, val source: String = "mobile_manual", val clientMutationId: String? = null)
data class EssentialItem(val name: String, val amount: Double? = null, val category: String? = null)
data class Budget(val _id: String = "", val month: String = "", val essentialItems: List<EssentialItem> = emptyList(),
    val totalBudget: Double = 0.0, val spentAmount: Double = 0.0) {
    val limit get() = essentialItems.sumOf { it.amount ?: 0.0 }
}
data class BudgetInput(val month: String, val essentialItems: List<EssentialItem>)
val categories = listOf("Food", "Fast Food", "Health & Fitness", "Housing", "Transportation",
    "Financial", "Family", "Relationship", "Personal Care", "Electronics", "Clothing",
    "Entertainment", "Education", "Travel", "Miscellaneous")
fun currentMonth(): String = YearMonth.now(java.time.ZoneOffset.UTC).toString()
fun shiftMonth(month: String, delta: Long): String = YearMonth.parse(month).plusMonths(delta).toString()
fun today(): String = LocalDate.now(java.time.ZoneOffset.UTC).toString()
fun money(value: Double): String = java.text.NumberFormat.getCurrencyInstance(Locale("en", "IN")).format(value)
fun validateExpense(title: String, amount: Double?, date: String, category: String, description: String): String? = when {
    title.trim().length !in 3..100 -> "Title must be 3–100 characters."
    amount == null || !amount.isFinite() || amount < 0.01 -> "Enter an amount of at least 0.01."
    runCatching { LocalDate.parse(date) }.isFailure -> "Enter a valid date (YYYY-MM-DD)."
    category !in categories -> "Choose a category."
    description.length > 500 -> "Description must be at most 500 characters."
    else -> null
}
data class Analysis(val total: Double, val daily: Map<Int, Double>, val weekly: Map<Int, Double>,
    val category: Map<String, Double>, val largest: List<Expense>)
fun analyze(expenses: List<Expense>): Analysis {
    val dated = expenses.mapNotNull { e -> runCatching { LocalDate.parse(e.date.take(10)) }.getOrNull()?.let { it to e } }
    val largest = expenses.groupBy { it.title.trim().lowercase(Locale.ROOT) }.values.map { group ->
        group.first().copy(title = group.first().title.trim(), amount = group.sumOf { it.amount })
    }.sortedByDescending { it.amount }.take(5)
    return Analysis(expenses.sumOf { it.amount }, dated.groupBy { it.first.dayOfMonth }.mapValues { it.value.sumOf { p -> p.second.amount } }.toSortedMap(),
        dated.groupBy { (it.first.dayOfMonth - 1 + it.first.withDayOfMonth(1).dayOfWeek.value - 1) / 7 + 1 }
            .mapValues { it.value.sumOf { p -> p.second.amount } }.toSortedMap(),
        expenses.groupBy { it.category ?: "Miscellaneous" }.mapValues { it.value.sumOf { e -> e.amount } }.toList().sortedByDescending { it.second }.toMap(),
        largest)
}
