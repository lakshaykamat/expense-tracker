package com.example.spendra.data

object SpendraCsv {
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
