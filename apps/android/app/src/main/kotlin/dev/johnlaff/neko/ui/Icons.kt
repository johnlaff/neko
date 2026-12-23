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

/** Pontos Livelo (Lucide car, gift and diff, ISC): a ride, an exchange, a difference. */
internal val CarIcon = stroke(
    "car",
    "M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2M9 17h6" +
        "M5 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0M15 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
)
internal val GiftIcon = stroke(
    "gift",
    "M4 8h16a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" +
        "M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5",
)
internal val DiffIcon = stroke("diff", "M12 4v10M7 9h10M7 19h10")

/** Alelo (Lucide utensils and shopping-cart, ISC): the meal card, the groceries card. */
internal val MealIcon = stroke("meal", "M3 2v7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2zM21 15v7")
internal val CartIcon = stroke(
    "cart",
    "M7 21a1 1 0 1 0 2 0a1 1 0 1 0-2 0M18 21a1 1 0 1 0 2 0a1 1 0 1 0-2 0" +
        "M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12",
)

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
