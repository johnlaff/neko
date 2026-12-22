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

/** Simular: a spark, what the balance could be. */
internal val SparkIcon = stroke("spark", "M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.9 2.9M15.5 15.5l2.9 2.9M5.6 18.4l2.9-2.9M15.5 8.5l2.9-2.9")
internal val PlayIcon = filled("play", "M8 5.5v13l10.5-6.5z")

/** The three changes Simular tries, and the Pix a purchase can go on. */
internal val BagIcon = stroke("bag", "M6 2.5 3.5 6v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2V6L18 2.5zM3.5 6h17M16 10a4 4 0 0 1-8 0")
internal val IncomeIcon = stroke("income", "M12 4v12M7 11l5 5 5-5M5 20h14")
internal val OutgoIcon = stroke("outgo", "M12 20V8M7 13l5-5 5 5M5 4h14")

/** The sheet, still: what is being read, or what stays as it is. */
internal val SheetIcon = stroke("sheet", "M6.5 3.5h11a2.5 2.5 0 0 1 2.5 2.5v12a2.5 2.5 0 0 1-2.5 2.5h-11a2.5 2.5 0 0 1-2.5-2.5V6a2.5 2.5 0 0 1 2.5-2.5zM4 9h16M4 14.5h16M10 3.5v17")

/** The login: how much still fits, the target's rings. */
internal val TargetIcon = stroke(
    "target", "M3.5 12a8.5 8.5 0 1 1 17 0a8.5 8.5 0 1 1-17 0M7.5 12a4.5 4.5 0 1 1 9 0a4.5 4.5 0 1 1-9 0",
    dots = "M11.2 12a.8 .8 0 1 1 1.6 0a.8 .8 0 1 1-1.6 0",
)

/** The phone's own unlock, for the access key and the lock. */
internal val FingerprintIcon = stroke(
    "fingerprint",
    "M12 11v3.5a6 6 0 0 1-1.2 3.6M8.5 9.5a3.5 3.5 0 0 1 7 0v4a10 10 0 0 1-.8 3.9M5.8 15.5A12 12 0 0 0 6 13V9.5a6 6 0 0 1 10.6-3.8M18 9v3.5a14 14 0 0 1-.5 3.8",
)
