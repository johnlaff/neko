package dev.johnlaff.neko

import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.data.SimulatedCycle
import dev.johnlaff.neko.ui.Copy
import dev.johnlaff.neko.ui.SimFigure
import dev.johnlaff.neko.ui.simFigure
import dev.johnlaff.neko.ui.HeroState
import dev.johnlaff.neko.widget.widgetText
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.assertNotNull
import org.junit.Test

/**
 * Reads the JSON the Worker's todayView produces for the site's e2e fixture (written by
 * apps/neko/test/android.test.ts), so a field renamed on one side fails here.
 */
class TodayViewTest {
    private val view: TodayView =
        json.decodeFromString(File("src/test/resources/today.json").readText())

    @Test fun parsesWhatTheWorkerSends() {
        assertEquals("2026-10-05", view.today)
        assertEquals("Cartão Azul", view.canSpend?.card)
        // The fixture has the Diário previsto on: the dial follows the month.
        assertEquals("month", view.canSpend?.mode)
        // What still fits of the month's Diário, never split by the days left.
        assertEquals(294_500L - 73_220L, view.canSpend?.left)
        assertEquals(4, view.canSpend?.daysBehind)
        // How much of it is used, and what that gives each day left, today counted.
        assertEquals(24, view.canSpend?.usedPercent)
        assertEquals(8_195L, view.canSpend?.perDay)
        assertEquals(10_000L, view.previsto?.review?.real)
        // Mia's line: a charge that came twice, a tap asks her.
        assertEquals("Cobrança repetida", view.nota?.titulo)
        // The fact alone, for the line; what to do about it is in the whole text.
        assertTrue(view.nota!!.texto.startsWith(view.nota!!.curto!!))
        assertEquals("mia", view.nota?.abre)
        assertTrue(view.nota?.id?.startsWith("vigia:") == true)
        assertEquals(2, view.upcoming.size)
        assertEquals(view.upcomingCount, view.upcoming.sumOf { it.items.size })
    }

    /** The usual card's cycle, past its plan. */
    private val over = view.canSpend!!.copy(mode = "cycle", pace = "over", left = 0, overBy = 30_000)

    @Test fun simulatorSaysWhatStillFitsNeverPerDay() {
        val cs = over
        // The card is over: before a value is typed the figure says by how much.
        val before = simFigure(cs, null)
        assertEquals("Passa do plano", before.label)
        assertEquals(cs.overBy, before.amount)
        assertTrue(before.over)
        val under = cs.copy(pace = "on-pace", left = 120_000, overBy = 0)
        assertEquals(SimFigure("Ainda cabem", 120_000, false), simFigure(under, null))
        assertEquals(30_000L, simFigure(cs, SimulatedCycle(-30_000, cs.due)).amount)
        assertEquals(SimFigure("Ainda cabem", 80_000, false), simFigure(cs, SimulatedCycle(80_000, cs.due)))
        // Under a ceiling for the cards, going past it is passing the ceiling.
        assertEquals("Passa do teto", simFigure(cs.copy(mode = "cards"), SimulatedCycle(-2_000, cs.due)).label)
    }

    @Test fun readsTheStreak() {
        val h = view.habit!!
        assertEquals(12, h.streak)
        assertEquals(7, h.week.size)
        assertEquals("today", h.week[1].state)
        // The last seven days, today last: the streak's sheet.
        assertEquals(7, h.recent.size)
        assertEquals(view.today to "today", h.recent.last().let { it.date to it.state })
        assertEquals(21, h.next)
    }

    @Test fun saysTheMonthsWinsAndSkipsUnknownOnes() {
        val wins = listOf(dev.johnlaff.neko.data.Win("blue", months = 3), dev.johnlaff.neko.data.Win("novo"))
        assertEquals(listOf("3 meses seguidos no azul"), wins.mapNotNull(dev.johnlaff.neko.ui.Copy::win))
        assertEquals(null, dev.johnlaff.neko.ui.Copy.win(dev.johnlaff.neko.data.Win("novo")))
        assertEquals("Mês no azul", dev.johnlaff.neko.ui.Copy.win(dev.johnlaff.neko.data.Win("blue", months = 1)))
        assertEquals(
            "Recorde: o mês que mais guardou até aqui",
            dev.johnlaff.neko.ui.Copy.winShare(dev.johnlaff.neko.data.Win("record", share = 34)),
        )
        assertEquals(
            "Faturas do cartão menores que as do mês anterior",
            dev.johnlaff.neko.ui.Copy.win(dev.johnlaff.neko.data.Win("cards-down")),
        )
        assertEquals(
            "Recorde: guardou 34% das entradas, o maior até aqui",
            dev.johnlaff.neko.ui.Copy.win(dev.johnlaff.neko.data.Win("record", share = 34)),
        )
    }

    @Test fun theTileCarriesTheStreak() {
        val tile = dev.johnlaff.neko.tile.tileText(view)
        assertEquals("Planilha em dia há 12 dias", tile.subtitle)
        assertEquals(true, tile.active)
        val logged = view.copy(habit = view.habit!!.copy(editedToday = true))
        assertEquals(false, dev.johnlaff.neko.tile.tileText(logged).active)
        assertEquals("Hoje já lançado", dev.johnlaff.neko.tile.tileText(logged).subtitle)
        // Para lançar said "Dia fechado": the day counts, and the widget marks it as logged.
        val h = view.habit!!
        val checked = view.copy(habit = h.copy(checkedToday = true, week = h.week.map { if (it.state == "today") it.copy(state = "checked") else it }))
        assertEquals(false, dev.johnlaff.neko.tile.tileText(checked).active)
        assertEquals("Hoje conferido", dev.johnlaff.neko.tile.tileText(checked).subtitle)
    }

    @Test fun everyWarningHasText() {
        view.insights.forEach { assertNotNull(it.kind, Copy.insight(it)) }
    }

    private val now = view.today
    private val ceiling = view.canSpend!!.copy(
        mode = "cards", budget = 250_000, accumulated = 60_050, bills = 45_000, pix = 15_050, left = 189_950, used = 0, usedPercent = 24,
        pace = "on-pace", paceGap = 0, daysBehind = 0, daysLeft = 27, closing = "2026-10-31", due = "2026-11-30",
    )
    private fun widget(cs: dev.johnlaff.neko.data.CanSpend, today: String = now) = widgetText(view.copy(canSpend = cs), today)

    @Test fun theWidgetSaysWhatHojesTopSays() {
        val t = widget(ceiling)
        assertEquals("Ainda cabem no teto", t.caption)
        assertEquals("R$\u00A01.899,50", t.figure)
        assertEquals("24% usado", t.used)
        assertEquals("faltam 26 dias", t.also)
        assertEquals(HeroState.Good, t.state)
        assertEquals(null, t.cue)
        // The small one never says more than there is, nor less than what went past.
        assertEquals("Cabem" to "R$\u00A01.899", t.short to t.round)
        val past = widget(ceiling.copy(accumulated = 290_050, left = 0, overBy = 40_050, used = 100, usedPercent = 116))
        assertEquals("Passou do teto", past.caption)
        assertEquals("Passou" to "R$\u00A0401", past.short to past.round)
        assertEquals(HeroState.Negative, past.state)
        assertEquals("falta 1 dia", widget(ceiling.copy(daysLeft = 2)).also)
        assertEquals("último dia", widget(ceiling.copy(daysLeft = 1)).also)
        assertEquals("fecha hoje", widget(ceiling.copy(daysLeft = 1, mode = "cycle")).also)
    }

    @Test fun amberNeverSpeaksByColourAlone() {
        val near = widget(ceiling.copy(used = 75, usedPercent = 78))
        assertEquals(HeroState.Attention to "78% usado", near.state to near.cue)
        val month = widgetText(view, now)
        assertEquals("Ainda cabem no Diário", month.caption)
        assertEquals("acima do previsto", month.also)
        assertEquals("acima do previsto", month.cue)
        assertEquals("acima do ritmo", widget(ceiling.copy(mode = "cycle", paceGap = -100)).cue)
    }

    @Test fun aWidgetKeptFromAnotherDayCountsNoDays() {
        // The sheet could not be read today: the figure stays, with the day it is from.
        val t = widget(ceiling, today = "2026-10-06")
        assertEquals("lido 5 out", t.read)
        assertEquals(null, t.also)
        // The amber keeps its words beside the day: neither takes the other's place.
        val ahead = widgetText(view, "2026-10-06")
        assertEquals("acima do previsto" to "lido 5 out", ahead.cue to ahead.read)
        assertEquals("acima do previsto", ahead.also)
        // The month is over: what fitted in it is no answer any more.
        val old = widget(ceiling, today = "2026-11-01")
        assertEquals(HeroState.Neutral, old.state)
        assertEquals("O mês virou" to "Abra o Neko", old.caption to old.figure)
        assertEquals(null, old.toLaunch)
        assertEquals("O ciclo fechou", widget(ceiling.copy(mode = "cycle"), today = "2026-11-01").caption)
    }

    @Test fun theWidgetCountsWhatParaLancarAsks() {
        // The Saldo that does not match is one of "1 de 6" on the deck, so it is one here.
        val n = view.queue!!.size
        assertNotNull(view.saldo!!.draft)
        assertEquals("${n + 1} para lançar", widgetText(view, now).toLaunch)
        assertEquals("$n para lançar", widgetText(view.copy(saldo = view.saldo!!.copy(draft = null)), now).toLaunch)
        assertEquals("1 para lançar", widgetText(view.copy(queue = emptyList()), now).toLaunch)
        assertEquals(null, widgetText(view.copy(queue = null, saldo = null), now).toLaunch)
    }

    @Test fun widgetAsksToSignInWithoutData() {
        assertEquals("Entrar", widgetText(null, now).figure)
        assertEquals(HeroState.Neutral, widgetText(null, now).state)
    }
}
