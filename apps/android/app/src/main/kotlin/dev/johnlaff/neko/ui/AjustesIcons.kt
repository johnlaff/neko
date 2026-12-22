package dev.johnlaff.neko.ui

/* The icons only Ajustes draws, as the site's (web/icons.tsx). */

private const val RING = "M3.5 12a8.5 8.5 0 1 1 17 0a8.5 8.5 0 1 1-17 0"

internal val BellIcon = stroke("bell", "M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4")
internal val LockIcon = stroke(
    "lock",
    "M7.5 10.5h9a2.5 2.5 0 0 1 2.5 2.5v4.5a2.5 2.5 0 0 1-2.5 2.5h-9a2.5 2.5 0 0 1-2.5-2.5V13a2.5 2.5 0 0 1 2.5-2.5z" +
        "M8 10.5V8a4 4 0 0 1 8 0v2.5",
)
internal val BankIcon = stroke("bank", "M3.5 9.5 12 4.5l8.5 5zM6 12.5v4.5M10 12.5v4.5M14 12.5v4.5M18 12.5v4.5M4 20h16")
internal val HelpIcon = stroke("help", "${RING}M9.7 9.6a2.4 2.4 0 1 1 3.5 2.3c-.8 .4-1.2 .9-1.2 1.7M12 16.6v.1")
internal val InfoIcon = stroke("info", "${RING}M12 11v5M12 7.9v.1")
internal val LogoutIcon = stroke("logout", "M10 5.5h6.5a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10M13.5 12H4.5M7.5 8.8 4.3 12l3.2 3.2")
internal val UnlinkIcon = stroke(
    "unlink",
    "m9.5 7 1.8-1.8a4 4 0 0 1 5.6 0l1.9 1.9a4 4 0 0 1 0 5.6L17 14.5" +
        "M14.5 17l-1.8 1.8a4 4 0 0 1-5.6 0l-1.9-1.9a4 4 0 0 1 0-5.6L7 9.5M4.5 4.5l15 15",
)
internal val PhoneIcon = stroke(
    "phone",
    "M9 2.5h6a2.5 2.5 0 0 1 2.5 2.5v14a2.5 2.5 0 0 1-2.5 2.5H9A2.5 2.5 0 0 1 6.5 19V5A2.5 2.5 0 0 1 9 2.5zM10.5 18.5h3",
)
internal val LaptopIcon = stroke("laptop", "M6 5h12a1.5 1.5 0 0 1 1.5 1.5V14a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 14V6.5A1.5 1.5 0 0 1 6 5zM2.5 19h19")
internal val HomeIcon = stroke("home", "M4 11 12 4.5 20 11v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM9.5 20v-5.5h5V20")
