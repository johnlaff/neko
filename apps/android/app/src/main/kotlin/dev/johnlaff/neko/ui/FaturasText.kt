package dev.johnlaff.neko.ui

import dev.johnlaff.neko.data.BankLine
import dev.johnlaff.neko.data.InvoiceRow
import dev.johnlaff.neko.data.VouchersView
import dev.johnlaff.neko.data.VoucherDaily
import dev.johnlaff.neko.data.VoucherMonth
import dev.johnlaff.neko.data.VoucherRow
import dev.johnlaff.neko.data.VoucherSums
import dev.johnlaff.neko.ui.Format.bankText
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.monthName
import dev.johnlaff.neko.ui.Format.shortDate
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.abs

/** Faturas' words, as the site writes them (web/faturas/text.ts). */

/** `2026-11` → `novembro`. */
internal fun monthWord(key: String) = monthName(key.substring(5, 7).toInt())

/** `2026-11` → `Nov`, under a chart's column. */
internal fun shortMonthWord(key: String) = capitalize(monthWord(key).take(3))

/** `2027-06` → `jun/27`, the way a bill says when a plan ends. */
internal fun monthYear(key: String) = "${monthWord(key).take(3)}/${key.substring(2, 4)}"

/** `12/12`, the way a message writes a day. */
internal fun slashDate(iso: String) = "${iso.substring(8, 10)}/${iso.substring(5, 7)}"

/** A purchase's first letter, for its avatar when no category fits: the way banks show a store. */
internal fun initialOf(name: String) = name.firstOrNull { it.isLetterOrDigit() }?.uppercase() ?: ""

internal fun countOf(n: Int, one: String, many: String) = "$n ${if (n == 1) one else many}"

/** `vence hoje`, `vence amanhã`, `vence 12 nov`. */
internal fun dueText(due: String, today: String) = whole(
    when (daysTo(due, today)) {
        0 -> "vence hoje"
        1 -> "vence amanhã"
        else -> "vence ${shortDate(due)}"
    },
)

/** A bill the sheet has coming back: the day it does, and that it did only once that day passed. */
private fun paidBack(c: InvoiceRow, today: String): String {
    val payback = c.payback
    return when {
        payback == null -> "Com reembolso"
        payback < today -> "Reembolsada"
        payback == today -> "Reembolso hoje"
        payback.take(7) == c.due.take(7) -> whole("Reembolso dia ${payback.takeLast(2).toInt()}")
        else -> whole("Reembolso ${shortDate(payback)}")
    }
}

/** Whose bill it is, when not the owner's own; null for theirs. */
internal fun billOwner(c: InvoiceRow, today: String): String? = when {
    c.owner != null -> "De ${c.owner}"
    c.others -> "De outra pessoa"
    c.reimbursed -> paidBack(c, today)
    else -> null
}

private fun daysTo(date: String, today: String) = ChronoUnit.DAYS.between(LocalDate.parse(today), LocalDate.parse(date)).toInt()

/** Non-breaking: a wrap falls at the "·", never inside the date. */
private fun whole(text: String) = text.replace(' ', '\u00A0')

/**
 * The bill in one line on its card: whose it is when not the owner's, else where it stands; then
 * the day it is due, only the day since the month is the screen's.
 */
internal fun cardLine(c: InvoiceRow, today: String): String {
    val day = c.due.takeLast(2).toInt()
    val due = whole(
        when {
            c.state == "due" -> "venceu dia $day"
            daysTo(c.due, today) == 0 -> "vence hoje"
            daysTo(c.due, today) == 1 -> "vence amanhã"
            else -> "vence dia $day"
        },
    )
    val state = billOwner(c, today) ?: when {
        c.state == "due" || c.state == "future" -> null
        c.state == "closed" || c.bank?.closed == true -> "Fechada"
        c.bank?.onlyParcels == true -> "Só parcelas por enquanto"
        else -> Format.closesIn(c.closesInDays, c.closingEstimated)
    }
    return if (state != null) "$state · $due" else capitalize(due)
}

/** Where the bill's cycle stands, for the pill on its page: `Deve fechar 5 nov`, `Fechada`. */
internal fun closeText(c: InvoiceRow, today: String): String {
    if (c.state == "due" || c.state == "closed" || c.bank?.closed == true) return "Fechada"
    val verb = if (c.closingEstimated) "Deve fechar" else "Fecha"
    val day = when (daysTo(c.closing, today)) {
        0 -> "hoje"
        1 -> "amanhã"
        else -> shortDate(c.closing)
    }
    return whole("$verb $day")
}

/** Under the card's name on its page: `Fatura de novembro · vence 12 nov`. */
internal fun billTitle(c: InvoiceRow, today: String): String {
    val due = if (c.state == "due") whole("venceu ${shortDate(c.due)}") else dueText(c.due, today)
    return capitalize(listOfNotNull(billOwner(c, today), "fatura de ${monthWord(c.due.take(7))}", due).joinToString(" · "))
}

private val WEEKDAYS = listOf("Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo")

/** A purchase's day on its bill: `Hoje`, `Ontem, 19 nov`, `Segunda, 17 nov`. */
internal fun buyDay(date: String, today: String): String {
    val d = LocalDate.parse(date)
    return when (ChronoUnit.DAYS.between(d, LocalDate.parse(today))) {
        0L -> "Hoje"
        1L -> "Ontem, ${shortDate(date)}"
        else -> "${WEEKDAYS[d.dayOfWeek.value - 1]}, ${shortDate(date)}"
    }
}

internal fun isParcel(l: BankLine) = (l.installments ?: 1) > 1

/** The bank writes the parcel into the text too ("LOJA PARC 03/06"); the line already says it. */
internal fun bankLineName(l: BankLine) = bankText(
    Format.merchantName(
        if (l.installment == null) l.description
        else l.description.replace(Regex("""\s*(parc(ela)?\.?\s*)?\d{1,2}\s*/\s*\d{1,2}\s*$""", RegexOption.IGNORE_CASE), ""),
    ),
)

/** Names in a sentence: `Fone`, `Fone e Sofá`, `Fone, Sofá e Curso`. */
internal fun listed(names: List<String>) =
    if (names.size < 2) names.firstOrNull().orEmpty() else "${names.dropLast(1).joinToString(", ")} e ${names.last()}"

/** A person's initial, for their avatar. */
internal fun personInitial(name: String) = name.take(1).uppercase()

/** `2026-11` plus `n` months. */
internal fun monthAfter(key: String, n: Int): String {
    val at = key.take(4).toInt() * 12 + key.substring(5, 7).toInt() - 1 + n
    return "${at / 12}-${(at % 12 + 1).toString().padStart(2, '0')}"
}

/** Points as the screen says them, `48.250`; they hide with the values, as an amount does. */
internal fun points(n: Long) =
    if (Format.hidden) Format.DOTS else (if (n < 0) "−" else "") + abs(n).toString().reversed().chunked(3).joinToString(".").reversed()

/** What a movement did to the balance: `+17`, `−2.000`. */
internal fun signedPoints(n: Long) = "${if (n < 0) "−" else "+"}${points(abs(n))}"

internal fun pointsWord(n: Long) = if (n == 1L && !Format.hidden) "ponto" else "pontos"

/** `48.250 pontos`, `1 ponto`. */
internal fun pointsText(n: Long) = "${points(n)} ${pointsWord(n)}"

/** Faturas' line when points are about to expire: `1.200 pontos vencem em 31 out`. */
internal fun pointsExpiring(points: Long, from: String) =
    "${pointsText(points)} ${if (pointsWord(points) == "ponto") "vence" else "vencem"} $from"

/** What expires, before it is read on the phone or once that reading no longer holds. */
internal const val EXPIRY = "Quando os pontos vencem"

/** The page with nothing to show: before Livelo's first balance, or when it could not be read. */
internal const val NO_POINTS = "Sem pontos para mostrar agora. Eles vêm dos e-mails da Livelo."

/** What a month did to the balance, for the older ones: `+1.803`, `−1.351`. */
internal fun pointsNet(entered: Long, left: Long) = signedPoints(entered - left)

/** A month's points beside its name: `Entraram 1.711 · saíram 2.000`. */
internal fun pointsSums(entered: Long, left: Long) = capitalize(
    listOfNotNull("entraram ${points(entered)}".takeIf { entered > 0 }, "saíram ${points(left)}".takeIf { left > 0 }).joinToString(" · "),
)

/** The page when VR and VA could not be read now. */
internal const val NO_VOUCHERS = "Sem VR e VA para mostrar agora. A última leitura continua guardada."

/**
 * Faturas' line: `VR R$ 802,00 · VA R$ 470,55`, with when they were read once that no longer holds,
 * or what the page is before the first reading.
 */
internal fun vouchersLine(v: VouchersView) = (v.cards.map { "${it.short}\u00A0${money(it.balance)}" } + v.late)
    .filter { it.isNotEmpty() }.joinToString(" · ").ifEmpty { "Saldo do seu VR e do seu VA" }

/** `R$ 32,08 por dia na Refeição`. */
internal fun voucherDaily(d: VoucherDaily) = "${money(d.amount)} por dia na ${d.name}"

/** A month's money beside its name: `Entraram R$ 880,00 · saíram R$ 101,40`. */
internal fun voucherSums(m: VoucherSums) = capitalize(
    listOfNotNull("entraram ${money(m.entered)}".takeIf { m.entered > 0 }, "saíram ${money(m.left)}".takeIf { m.left > 0 }).joinToString(" · "),
)

/** Which cards the statement shows: both, or one kind. */
internal enum class VoucherFilter(val key: String, val label: String) {
    Tudo("tudo", "Tudo"), Refeicao("refeicao", "Refeição"), Alimentacao("alimentacao", "Alimentação");

    fun shows(row: VoucherRow) = this == Tudo || row.kind == key

    fun sums(m: VoucherMonth) = when (this) {
        Tudo -> m.sums.tudo
        Refeicao -> m.sums.refeicao
        Alimentacao -> m.sums.alimentacao
    }
}

/** Under a movement: `5 out · Refeição`, or only the day while one card is on screen. */
internal fun voucherNote(r: VoucherRow, filter: VoucherFilter) =
    if (filter == VoucherFilter.Tudo) "${r.day} · ${VoucherFilter.entries.first { it.key == r.kind }.label}" else r.day

/** What a movement did to the card: `−R$ 18,50`, `+R$ 880,00`. */
internal fun voucherAmount(cents: Long) = Format.signed(cents, if (cents < 0) '−' else '+')

/** What still holds when Alelo's site did not answer, from the page's `Lido na Alelo em 28 set, 19:05`. */
internal fun vouchersStill(source: String) =
    if (source.isEmpty()) "Confira se o site da Alelo está abrindo e tente de novo."
    else "Continua valendo a leitura de ${source.removePrefix("Lido na Alelo ").removePrefix("em ")}."
