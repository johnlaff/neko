package dev.johnlaff.neko.ui

/* The icons of Mia's screens, as the site's (web/icons.tsx). */

internal val BarsIcon = stroke("bars", "M5 19.5v-6M12 19.5v-15M19 19.5V10")
internal val PauseIcon = stroke("pause", "M9 6.5v11M15 6.5v11", width = 3f)
internal val StopIcon = filled("stop", "M9.5 7.5h5a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2z")
internal val MicIcon = stroke(
    "mic",
    "M12 3.5a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5",
)
internal val ClipIcon = stroke(
    "clip",
    "m19.5 11.5-7.6 7.6a4.6 4.6 0 0 1-6.5-6.5l8-8a3.1 3.1 0 0 1 4.4 4.4l-7.9 7.9a1.6 1.6 0 0 1-2.2-2.2l7.1-7.2",
)
internal val ImageIcon = stroke(
    "image",
    "M6.5 4.5h11a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3z" +
        "M7.5 9a1.5 1.5 0 1 1 3 0a1.5 1.5 0 1 1-3 0M4.5 17l4.5-4 3 2.5 3.5-3.5 4.5 4.5",
)
internal val CameraIcon = stroke(
    "camera",
    "M4.5 8h3l1.5-2.5h6L16.5 8h3a1 1 0 0 1 1 1v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V9a1 1 0 0 1 1-1z" +
        "M8.75 13.25a3.25 3.25 0 1 1 6.5 0a3.25 3.25 0 1 1-6.5 0",
)
internal val FileIcon = stroke(
    "file",
    "M13.5 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8.5zM13.5 3.5v5h5M9 13h6M9 16.5h4",
)
internal val TrashIcon = stroke(
    "trash",
    "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.5h6.4a1.5 1.5 0 0 0 1.5-1.5l.8-12M10 11v5.5M14 11v5.5",
)
internal val ThumbUpIcon = stroke(
    "thumb up",
    "M7.5 10.5 11 3.5a2.2 2.2 0 0 1 2.2 2.6l-.7 3.4h5a2 2 0 0 1 2 2.4l-1.2 6a2 2 0 0 1-2 1.6H7.5zM7.5 10.5H4.5v9h3",
)
internal val ThumbDownIcon = stroke(
    "thumb down",
    "M16.5 13.5 13 20.5a2.2 2.2 0 0 1-2.2-2.6l.7-3.4h-5a2 2 0 0 1-2-2.4l1.2-6a2 2 0 0 1 2-1.6h8.8zM16.5 13.5h3v-9h-3",
)
internal val TableIcon = stroke(
    "table",
    "M6.5 4.5h11a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1-2.5 2.5h-11a2.5 2.5 0 0 1-2.5-2.5v-10a2.5 2.5 0 0 1 2.5-2.5z" +
        "M4 9.5h16M4 14.5h16M10 4.5v15",
)
internal val CloudIcon = stroke("cloud", "M7.5 18.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.2 3.4 3.4 0 0 1-.7 6.8z")
internal val TalksIcon = stroke(
    "talks",
    "M6 4.5h12A2.5 2.5 0 0 1 20.5 7v7a2.5 2.5 0 0 1-2.5 2.5h-6.5L7 20v-3.5H6A2.5 2.5 0 0 1 3.5 14V7A2.5 2.5 0 0 1 6 4.5zM8 9h8M8 12.5h5",
)
/** The warning triangle, also on a bill nothing explains (Launch.kt BillGroup). */
internal val AlertIcon = stroke("alert", "M12 4 2.8 19.5h18.4zM12 10v4.5M12 17.2v.3")
internal val CloseIcon = stroke("close", "M6.5 6.5l11 11M17.5 6.5l-11 11")
