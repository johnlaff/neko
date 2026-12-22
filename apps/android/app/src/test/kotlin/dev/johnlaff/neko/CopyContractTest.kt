package dev.johnlaff.neko

import dev.johnlaff.neko.data.BillAsk
import dev.johnlaff.neko.data.CanSpend
import dev.johnlaff.neko.data.Habit
import dev.johnlaff.neko.data.HealthIssue
import dev.johnlaff.neko.data.QueueGo
import dev.johnlaff.neko.data.ReserveSteps
import dev.johnlaff.neko.data.SavingStep
import dev.johnlaff.neko.data.Insight
import dev.johnlaff.neko.data.InvoiceRow
import dev.johnlaff.neko.data.SaldoWaiting
import dev.johnlaff.neko.data.StalledBank
import dev.johnlaff.neko.data.Win
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.Copy
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.Learn
import dev.johnlaff.neko.ui.answerOf
import dev.johnlaff.neko.ui.billOwner
import dev.johnlaff.neko.ui.boxOf
import dev.johnlaff.neko.ui.howOf
import dev.johnlaff.neko.ui.readAtText
import dev.johnlaff.neko.ui.readDayText
import java.io.File
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Every sentence and label the site and the app both show, as the site says it (written by
 * apps/neko/test/copy.test.ts): a word changed on one side only fails here.
 */
class CopyContractTest {
    private val c = json.parseToJsonElement(File("src/test/resources/copy.json").readText()).jsonObject

    private fun JsonObject.obj(key: String) = getValue(key).jsonObject
    private fun JsonObject.str(key: String) = getValue(key).jsonPrimitive.content
    private fun JsonObject.cases(key: String): List<JsonArray> = getValue(key).jsonArray.map { it.jsonArray }
    private val JsonElement.s get() = jsonPrimitive.content

    @Test fun learn() {
        val l = c.obj("learn")
        val hints = l.obj("hints")
        assertEquals(hints.str("mes"), Learn.MES)
        assertEquals(l.obj("topColour").str("pace"), Learn.TOP_COLOUR_PACE)
        assertEquals(l.obj("topColour").str("ceiling"), Learn.TOP_COLOUR_CEILING)
        assertEquals(l.str("intro"), Learn.INTRO)
        assertEquals(l.str("cardsComeFrom"), Learn.CARDS_COME_FROM)
        assertEquals(
            l.getValue("ideas").jsonArray.map { it.jsonObject.let { i -> Learn.Idea(i.str("title"), i.str("body")) } },
            Learn.IDEAS,
        )

        val habit = l.obj("habit")
        assertEquals(habit.str("rule"), Learn.HABIT_RULE)
        assertEquals(habit.str("atRisk"), Learn.HABIT_AT_RISK)
        assertEquals(habit.str("mended"), Learn.HABIT_MENDED)
        assertEquals(habit.str("checkedToday"), Learn.HABIT_CHECKED_TODAY)
        assertEquals(habit.str("editedToday"), Learn.HABIT_EDITED_TODAY)
        assertEquals(habit.str("best"), Learn.HABIT_BEST)
        assertEquals(habit.obj("legend").mapValues { it.value.s }.toList(), Learn.HABIT_LEGEND.toList())
        assertEquals(habit.obj("days").mapValues { it.value.s }, Learn.HABIT_DAYS)
        habit.obj("milestones").forEach { (m, text) -> assertEquals(text.s, Learn.milestone(m.toInt())) }

        val reserve = l.obj("reserve")
        assertEquals(reserve.str("title"), Learn.RESERVE_TITLE)
        assertEquals(reserve.str("more"), Learn.RESERVE_MORE)
        assertEquals(reserve.str("rule"), Learn.RESERVE_RULE)
        assertEquals(reserve.str("empty"), Learn.RESERVE_EMPTY)
        assertEquals(reserve.str("nothing"), Learn.RESERVE_NOTHING)
        assertEquals(reserve.str("done"), Learn.RESERVE_DONE)
        assertEquals(reserve.str("last"), Learn.RESERVE_LAST)
        assertEquals(reserve.str("minimum"), Learn.RESERVE_MINIMUM)

        val totals = l.obj("totals")
        assertEquals(totals.str("saved"), Learn.SAVED)
        assertEquals(totals.str("toSave"), Learn.TO_SAVE)
        assertEquals(totals.str("goal"), Learn.SAVE_GOAL)
        assertEquals(totals.str("daily"), Learn.DAILY)
        assertEquals(totals.str("dailyCaption"), Learn.DAILY_CAPTION)
        assertEquals(totals.str("cost"), Learn.COST)
        assertEquals(totals.str("costNote"), Learn.COST_NOTE)

        val launch = l.obj("launch")
        fun pair(k: String) = launch.getValue(k).jsonArray.let { (over, under) -> over.s to under.s }
        assertEquals(launch.str("off"), Learn.Launch.OFF)
        assertEquals(pair("bankMore"), Learn.Launch.BANK_MORE)
        assertEquals(pair("bankLess"), Learn.Launch.BANK_LESS)
        assertEquals(launch.str("even"), Learn.Launch.EVEN)
        assertEquals(launch.str("gapIgnored"), Learn.Launch.GAP_IGNORED)
        assertEquals(launch.str("checking"), Learn.Launch.CHECKING)
        assertEquals(launch.str("checkedLater"), Learn.Launch.CHECKED_LATER)
        assertEquals(launch.str("noBalance"), Learn.Launch.NO_BALANCE)
        assertEquals(launch.str("changed"), Learn.Launch.CHANGED)
        assertEquals(launch.str("undoThere"), Learn.Launch.UNDO_THERE)
        assertEquals(launch.str("bankSilent"), Learn.Launch.BANK_SILENT)
        assertEquals(launch.str("refreshFailed"), Learn.Launch.REFRESH_FAILED)
        assertEquals(launch.str("say"), Learn.Launch.SAY)
        assertEquals(launch.str("notUnderstood"), Learn.Launch.NOT_UNDERSTOOD)
        assertEquals(launch.str("resting"), Learn.Launch.RESTING)
        assertEquals(launch.str("silent"), Learn.Launch.SILENT)
    }

    @Test fun format() {
        val f = c.obj("format")
        f.cases("money").forEach { (cents, want) -> assertEquals(want.s, Format.money(cents.jsonPrimitive.long)) }
        f.cases("signed").forEach { (cents, sign, want) ->
            assertEquals(want.s, Format.signed(cents.jsonPrimitive.long, sign.s.single()))
        }
        f.cases("shortDate").forEach { (d, want) -> assertEquals(want.s, Format.shortDate(d.s)) }
        f.cases("longDay").forEach { (d, want) -> assertEquals(want.s, Format.longDay(d.s)) }
        f.cases("relativeDay").forEach { (d, today, want) -> assertEquals(want.s, Format.relativeDay(d.s, today.s)) }
        f.cases("days").forEach { (n, want) -> assertEquals(want.s, Format.days(n.jsonPrimitive.int)) }
        f.cases("waiting").forEach { (w, want) ->
            assertEquals(want.s, Format.waitingText(json.decodeFromJsonElement(ListSerializer(SaldoWaiting.serializer()), w)))
        }
        f.cases("closed").forEach { (diff, w, want) ->
            assertEquals(want.s, Learn.closedText(diff.jsonPrimitive.long, json.decodeFromJsonElement(ListSerializer(SaldoWaiting.serializer()), w)))
        }
        f.cases("stalled").forEach { (b, title, text) ->
            val stalled = json.decodeFromJsonElement(ListSerializer(StalledBank.serializer()), b)
            assertEquals(title.s, Format.stalledTitle(stalled))
            assertEquals(text.s, Format.stalledText(stalled))
        }
        f.cases("closesIn").forEach { (n, want) -> assertEquals(want.s, Format.closesIn(n.jsonPrimitive.int)) }
        f.cases("closesInEstimated").forEach { (n, want) -> assertEquals(want.s, Format.closesIn(n.jsonPrimitive.int, true)) }
        f.cases("paidBack").forEach { (payback, today, want) ->
            val bill = InvoiceRow(
                card = "Nubank", due = "2027-01-02", closing = "2026-12-25", amount = 100_00, state = "open",
                reimbursed = true, payback = payback.jsonPrimitive.contentOrNull,
            )
            assertEquals(want.s, billOwner(bill, today.s))
        }
        f.cases("roundMoney").forEach { (cents, want) -> assertEquals(want.s, Format.roundMoney(cents.jsonPrimitive.long)) }
        f.cases("hideMoneyIn").forEach { (t, want) -> assertEquals(want.s, Format.hideMoneyIn(t.s)) }
        f.cases("readDay").forEach { (iso, want) -> assertEquals(want.s, readDayText(iso.s)) }
        f.cases("readAt").forEach { (iso, want) -> assertEquals(want.s, readAtText(iso.s)) }
        f.cases("bankText").forEach { (t, want) -> assertEquals(want.s, Format.bankText(t.s)) }
        f.cases("merchantName").forEach { (t, want) -> assertEquals(want.s, Format.merchantName(t.s)) }
        f.cases("billGap").forEach { (c, want) -> assertEquals(want.s, Format.billGap(c.jsonPrimitive.long)) }
        f.cases("billQuestion").forEach { (ask, want) ->
            assertEquals(want.s, Format.billQuestion(json.decodeFromJsonElement(BillAsk.serializer(), ask)))
        }
        f.cases("saidText").forEach { (said, want) -> assertEquals(want.s, Format.saidText(said.s)) }
        f.cases("goText").forEach { (go, want) ->
            val g = json.decodeFromJsonElement(QueueGo.serializer(), go)
            assertEquals(want.s, Format.goText(g.text, g.amount))
        }
        f.cases("banksRead").forEach { (at, today, want) ->
            assertEquals(want.s, Format.banksRead(at.jsonPrimitive.contentOrNull, today.s))
        }
        f.cases("paybackFollows").forEach { (ahead, want) -> assertEquals(want.s, Format.paybackFollows(ahead.jsonPrimitive.long)) }
        f.cases("historyCount").forEach { (launched, ignored, want) ->
            assertEquals(want.s, Format.historyCount(launched.jsonPrimitive.int, ignored.jsonPrimitive.int))
        }
        f.cases("undoneText").forEach { (said, undone, not) ->
            assertEquals(undone.s, Format.undoneText(said.jsonPrimitive.content))
            assertEquals(not.s, Format.notUndoneText(said.jsonPrimitive.content))
        }
        f.cases("undoFirstText").forEach { (title, amount, want) ->
            assertEquals(want.s, Format.undoFirstText(title.jsonPrimitive.content, amount.jsonPrimitive.long))
        }
        f.cases("toCents").forEach { (typed, want) ->
            assertEquals(typed.toString(), want.jsonPrimitive.longOrNull, Format.toCents(typed.jsonPrimitive.content))
        }
        f.cases("jumpLabel").forEach { (at, total, want) ->
            assertEquals(want.s, Format.jumpLabel(at.jsonPrimitive.int, total.jsonPrimitive.int))
        }
    }

    @Test fun labels() {
        val l = c.obj("labels")
        l.cases("streak").forEach { (n, atRisk, want) ->
            assertEquals(want.s, Learn.streakLabel(n.jsonPrimitive.int, atRisk.jsonPrimitive.boolean))
        }
        l.cases("streakNote").forEach { (h, want) ->
            // The case carries only what the line reads: this week's marks are not among it.
            val habit = json.decodeFromJsonElement(Habit.serializer(), JsonObject(h.jsonObject + ("week" to JsonArray(emptyList()))))
            assertEquals(h.toString(), want.jsonPrimitive.contentOrNull, Learn.streakNote(habit))
        }
        l.cases("steps").forEach { c ->
            val s = json.decodeFromJsonElement(ReserveSteps.serializer(), c[0])
            val k = c[1].jsonPrimitive.long
            assertEquals(c[2].s, Learn.stepsMeta(s, k))
            assertEquals(c[3].s, Learn.stepLine(s, k))
            assertEquals(c[4].jsonPrimitive.contentOrNull, Learn.stepHint(s, k))
            assertEquals(c[5].s, Learn.stepsRule(s))
        }
        l.cases("saveStep").forEach { (step, want) ->
            assertEquals(want.s, Learn.saveStepText(json.decodeFromJsonElement(SavingStep.serializer(), step)))
        }
        l.cases("cost").forEach { (m, want) -> assertEquals(want.s, Learn.costLabel(m.jsonPrimitive.int)) }
        l.cases("result").forEach { (down, want) -> assertEquals(want.s, Learn.resultNote(down.jsonPrimitive.boolean)) }
        l.cases("dailySource").forEach { (s, want) -> assertEquals(want.s, Copy.dailySource(s.s)) }
    }

    /** Hoje's top in every way of following the month: its words, its colour, its box and how it is counted. */
    @Test fun answers() {
        val cases = c.getValue("answers").jsonArray.map { it.jsonObject }
        assertTrue(cases.size > 10)
        cases.forEach { o ->
            val cs = json.decodeFromJsonElement(CanSpend.serializer(), o.getValue("canSpend"))
            val a = answerOf(cs)
            assertEquals(o.getValue("over").jsonPrimitive.boolean, a.over)
            assertEquals(o.getValue("ahead").jsonPrimitive.boolean, a.ahead)
            assertEquals(o.str("title"), a.title)
            assertEquals(o.getValue("amount").jsonPrimitive.long, a.amount)
            assertEquals(o.getValue("used").jsonPrimitive.contentOrNull, a.used)
            assertEquals(o.str("tone"), a.tone.name.lowercase())
            assertEquals(o.str("said"), a.said)
            assertEquals((o.getValue("box") as? JsonObject)?.let { it.str("title") to it.str("text") }, boxOf(cs, 95_00)?.let { it.title to it.text })
            assertEquals(o.getValue("how").jsonArray.map { it.s }, howOf(cs, 95_00, "inferred"))
        }
    }

    @Test fun warnings() {
        c.getValue("insights").jsonArray.map { it.jsonObject }.forEach { o ->
            val line = Copy.insight(json.decodeFromJsonElement(Insight.serializer(), o.getValue("insight")))
            assertEquals(o.str("title"), line?.title)
            assertEquals(o.str("detail"), line?.detail)
        }
        c.getValue("issues").jsonArray.map { it.jsonObject }.forEach { o ->
            val line = Copy.issue(json.decodeFromJsonElement(HealthIssue.serializer(), o.getValue("issue")))
            assertEquals(o.str("title"), line.title)
            assertEquals(o.str("detail"), line.detail)
        }
    }

    @Test fun wins() {
        c.getValue("wins").jsonArray.map { it.jsonObject }.forEach { o ->
            val win = json.decodeFromJsonElement(Win.serializer(), o.getValue("win"))
            assertEquals(o.str("text"), Copy.win(win))
            assertEquals(o.str("share"), Copy.winShare(win))
        }
    }
}
