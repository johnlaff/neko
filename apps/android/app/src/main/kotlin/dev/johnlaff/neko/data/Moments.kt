package dev.johnlaff.neko.data

import kotlinx.serialization.Serializable

/**
 * "Virar o mês" and the moments (shared/types.ts Story, specs/009-momentos): the Worker writes every
 * word and value, the app draws them. A kind of figure this version does not know is left out.
 */
@Serializable
data class Story(
    /** What it tells, once: `mes:2026-09`, `reserva:2026:3`. */
    val id: String,
    val kind: String = "",
    /** At the head of the screen: "Virar o mês". */
    val label: String = "",
    /** On the line that opens it: "Resumo de setembro". */
    val name: String = "",
    /** "good" or "neutral". */
    val tone: String = "good",
    val pages: List<StoryPage> = emptyList(),
)

@Serializable
data class StoryPage(
    val kicker: String = "",
    val title: String,
    val text: String = "",
    val figure: StoryFigure? = null,
    val rows: List<StoryRow> = emptyList(),
    /** What its picture says, with no amount; null when there is nothing to share. */
    val share: StoryShare? = null,
)

@Serializable
data class StoryRow(val label: String, val value: String)

@Serializable
data class StoryShare(val title: String, val lines: List<String> = emptyList(), val bars: Boolean = false)

/** One figure of any kind ("bars", "meter", "range"…): only its kind's fields come filled. */
@Serializable
data class StoryFigure(
    val kind: String,
    val title: String = "",
    val bars: List<StoryBar> = emptyList(),
    /** "meter": whole percent used. */
    val used: Int = 0,
    /** "range": the month's percent, the method's range and the end of the scale. */
    val value: Int = 0,
    val from: Int = 0,
    val to: Int = 0,
    val max: Int = 100,
    val steps: List<StoryStep> = emptyList(),
    val months: List<StoryMonth> = emptyList(),
    /** "card": the card, what ended on it and "12 de 12". */
    val card: String = "",
    val amount: String = "",
    val chip: String? = null,
    /** "ring": the number in the middle. */
    val count: Int = 0,
    val points: List<StoryPoint> = emptyList(),
)

@Serializable
data class StoryBar(val label: String, val name: String, val value: Long? = null, val text: String = "", val lit: Boolean = false)

@Serializable
data class StoryStep(val label: String, val on: Boolean = false)

@Serializable
data class StoryMonth(val label: String, val name: String, val on: Boolean = false)

@Serializable
data class StoryPoint(val label: String, val name: String, val value: Long, val text: String = "")
