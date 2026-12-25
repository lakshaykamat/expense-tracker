package app.vercel.yourspendra.data

import com.google.gson.Gson
import com.google.gson.reflect.TypeToken
import java.time.LocalDate
import java.time.YearMonth

data class SpendraCsvExport(val expenses: List<Expense>, val budgets: List<Budget>)

object SpendraCsv {
    private val gson = Gson()
    private val essentialItemsType = object : TypeToken<List<EssentialItem>>() {}.type

    fun export(expenses: List<Expense>, budgets: List<Budget>): String {
        fun encode(value: Any?): String {
            val text = when (value) {
                null -> ""
                is List<*> -> com.google.gson.Gson().toJson(value)
                else -> value.toString()
            }
            return if (text.any { it == ',' || it == '"' || it == '\n' || it == '\r' })
                "\"${text.replace("\"", "\"\"")}\"" else text
        }
        fun table(headers: List<String>, rows: List<List<Any?>>): String =
            (listOf(headers.joinToString(",")) + rows.map { row -> row.joinToString(",", transform = ::encode) }).joinToString("\n")

        val expenseHeaders = listOf("_id", "title", "amount", "description", "category", "date", "createdAt")
        val expenseRows = expenses.map { listOf(it._id, it.title, it.amount, it.description, it.category, it.date, it.createdAt) }
        val budgetHeaders = listOf("_id", "month", "essentialItems", "totalBudget")
        val budgetRows = budgets.map { listOf(it._id, it.month, it.essentialItems, it.totalBudget) }
        val expenseSection = if (expenseRows.isEmpty()) "EXPENSES\nNo expenses found." else "EXPENSES\n${table(expenseHeaders, expenseRows)}"
        val budgetSection = if (budgetRows.isEmpty()) "BUDGETS\nNo budgets found." else "BUDGETS\n${table(budgetHeaders, budgetRows)}"
        return "$expenseSection\n\n$budgetSection"
    }

    private fun rows(text: String): List<List<String>> {
        val rows = mutableListOf<List<String>>()
        var row = mutableListOf<String>()
        val cell = StringBuilder()
        var quoted = false
        var i = 0
        val input = text.removePrefix("\uFEFF")
        while (i < input.length) {
            val c = input[i]
            if (quoted) {
                if (c == '"' && i + 1 < input.length && input[i + 1] == '"') { cell.append('"'); i++ }
                else if (c == '"') quoted = false else cell.append(c)
            } else when (c) {
                '"' -> if (cell.isEmpty()) quoted = true else cell.append(c)
                ',' -> { row.add(cell.toString()); cell.clear() }
                '\n' -> { row.add(cell.toString().removeSuffix("\r")); rows.add(row); row = mutableListOf(); cell.clear() }
                else -> cell.append(c)
            }
            i++
        }
        require(!quoted) { "CSV contains an unclosed quoted field." }
        if (cell.isNotEmpty() || row.isNotEmpty()) { row.add(cell.toString().removeSuffix("\r")); rows.add(row) }
        return rows
    }

    private fun section(rows: List<List<String>>, name: String): Pair<List<String>, List<List<String>>>? {
        val heading = rows.indexOfFirst { it.size == 1 && it[0].trim().equals(name, true) }
        if (heading < 0 || heading + 1 >= rows.size) return null
        val headers = rows[heading + 1].map { it.trim() }
        if (headers.size == 1 && headers[0].startsWith("No ", true)) return headers to emptyList()
        val end = (heading + 2 until rows.size).firstOrNull { index ->
            rows[index].size == 1 && rows[index][0].trim().uppercase() in setOf("EXPENSES", "BUDGETS")
        } ?: rows.size
        return headers to rows.subList(heading + 2, end).filterNot { row -> row.all(String::isBlank) }
    }

    fun parseExport(text: String): SpendraCsvExport {
        val csvRows = rows(text)
        val expenseSection = requireNotNull(section(csvRows, "EXPENSES")) { "Missing EXPENSES section." }
        val budgetSection = requireNotNull(section(csvRows, "BUDGETS")) { "Missing BUDGETS section." }

        fun field(headers: List<String>, row: List<String>, name: String) =
            row.getOrNull(headers.indexOf(name)).orEmpty().trim()

        val expenses = expenseSection.second.mapIndexed { index, row ->
            val title = field(expenseSection.first, row, "title")
            val amount = field(expenseSection.first, row, "amount").toDoubleOrNull()
            val date = field(expenseSection.first, row, "date").take(10)
            require(title.isNotBlank()) { "Expense row ${index + 1} has no title." }
            require(amount != null && amount.isFinite() && amount >= 0.01) { "Expense row ${index + 1} has an invalid amount." }
            require(runCatching { LocalDate.parse(date) }.isSuccess) { "Expense row ${index + 1} has an invalid date." }
            val id = field(expenseSection.first, row, "_id")
            require(id.isNotBlank()) { "Expense row ${index + 1} has no ID." }
            Expense(
                _id = id,
                title = title,
                amount = amount,
                description = field(expenseSection.first, row, "description").ifBlank { null },
                category = field(expenseSection.first, row, "category").ifBlank { null },
                date = date,
                createdAt = field(expenseSection.first, row, "createdAt").ifBlank { null }
            )
        }

        val budgets = budgetSection.second.mapIndexed { index, row ->
            val month = field(budgetSection.first, row, "month")
            require(runCatching { YearMonth.parse(month) }.isSuccess) { "Budget row ${index + 1} has an invalid month." }
            val rawItems = field(budgetSection.first, row, "essentialItems")
            val items = if (rawItems.isBlank()) emptyList() else try { gson.fromJson<List<EssentialItem>>(rawItems, essentialItemsType) ?: emptyList() }
                catch (_: Exception) { error("Budget row ${index + 1} has invalid essential items.") }
            val total = field(budgetSection.first, row, "totalBudget").toDoubleOrNull() ?: items.sumOf { it.amount ?: 0.0 }
            require(total.isFinite() && total >= 0.0) { "Budget row ${index + 1} has an invalid total." }
            Budget(
                _id = field(budgetSection.first, row, "_id").ifBlank { "cloud-budget-$month" },
                month = month,
                essentialItems = items,
                totalBudget = total,
                spentAmount = expenses.filter { it.date.take(7) == month }.sumOf { it.amount }
            )
        }
        return SpendraCsvExport(expenses.orderedExpenses(), budgets.sortedBy { it.month })
    }

    fun parse(text: String): List<ExpenseInput> {
        val rows = rows(text)
        val section = rows.indexOfFirst { it.size == 1 && it[0].trim().equals("EXPENSES", true) }
        require(section >= 0 && section + 1 < rows.size) { "Missing EXPENSES section." }
        val headers = rows[section + 1].map { it.trim() }
        require(listOf("title", "amount", "date").all { it in headers }) { "Missing title, amount or date column." }
        val result = mutableListOf<ExpenseInput>()
        for ((index, row) in rows.drop(section + 2).withIndex()) {
            if (row.size == 1 && row[0].trim().equals("BUDGETS", true)) break
            if (row.all { it.isBlank() }) continue
            fun field(name: String) = row.getOrNull(headers.indexOf(name)).orEmpty().trim()
            val category = categories.find { it.equals(field("category"), true) } ?: "Miscellaneous"
            val date = field("date").take(10)
            val amount = field("amount").toDoubleOrNull()
            val error = validateExpense(field("title"), amount, date, category, field("description"))
            require(error == null) { "Row ${index + 1} · $error" }
            result.add(ExpenseInput(field("title"), amount!!, field("description"), category, date))
            require(result.size <= 100) { "Import at most 100 expenses at a time." }
        }
        require(result.isNotEmpty()) { "No expenses found." }
        return result
    }
}
