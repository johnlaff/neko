package dev.johnlaff.neko.ui

/** The site's stroke icons (web/icons.tsx) that Hoje and its rows draw, one path each. */

private const val PAGE = "M6.5 5h11a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3.5 10h17M8 3v4M16 3v4"

/** Mês: the calendar page. */
internal val MonthIcon = stroke("month", PAGE)

/** The streak: a day marked on the calendar (Lucide calendar-check, ISC). */
internal val StreakIcon = stroke("streak", "${PAGE}M9 15l2 2 4-4")
internal val CardIcon = stroke("card", "M5 5.5h14a2.5 2.5 0 0 1 2.5 2.5v8a2.5 2.5 0 0 1-2.5 2.5h-14a2.5 2.5 0 0 1-2.5-2.5v-8a2.5 2.5 0 0 1 2.5-2.5zM2.5 10h19M6.5 15h4")
internal val ReceiptIcon = stroke("receipt", "M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9 8.5h6M9 12.5h4")
internal val TrendUpIcon = stroke("trend-up", "M3 17l6-6 4 4 8-8M15 7h6v6")
internal val TrendDownIcon = stroke("trend-down", "m3 7 6 6 4-4 8 8M15 17h6v-6")

/** The payday's tip: the piggy bank (Lucide piggy-bank, ISC). */
internal val PiggyIcon = stroke(
    "piggy",
    "M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1zM16 10h.01M2 8v1a2 2 0 0 0 2 2h1",
)
