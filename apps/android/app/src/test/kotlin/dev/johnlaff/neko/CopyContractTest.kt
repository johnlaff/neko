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
import dev.johnlaff.neko.data.Mia2Fonte
import dev.johnlaff.neko.data.Win
import dev.johnlaff.neko.data.MonthFall
import dev.johnlaff.neko.data.MonthItem
import dev.johnlaff.neko.data.Outflow
import dev.johnlaff.neko.data.ScenarioCanSpend
import dev.johnlaff.neko.data.ScenarioChangeEffect
import dev.johnlaff.neko.data.ScenarioView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.Copy
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.Learn
import dev.johnlaff.neko.ui.MesText
import dev.johnlaff.neko.ui.Mia2Veredicto
import dev.johnlaff.neko.ui.MiaWords
import dev.johnlaff.neko.ui.EXPIRY
import dev.johnlaff.neko.ui.NO_POINTS
import dev.johnlaff.neko.ui.PersonColor
import dev.johnlaff.neko.ui.SimText
import dev.johnlaff.neko.ui.answerOf
import dev.johnlaff.neko.ui.billOwner
import dev.johnlaff.neko.ui.boxOf
import dev.johnlaff.neko.ui.cardText
import dev.johnlaff.neko.ui.howOf
import dev.johnlaff.neko.ui.phoneOf
import dev.johnlaff.neko.ui.phoneText
import dev.johnlaff.neko.ui.pointsExpiring
import dev.johnlaff.neko.ui.pointsNet
import dev.johnlaff.neko.ui.pointsSums
import dev.johnlaff.neko.ui.pointsText
import dev.johnlaff.neko.ui.readAtText
import dev.johnlaff.neko.ui.readDayText
import dev.johnlaff.neko.ui.signedPoints
import androidx.compose.ui.graphics.toArgb
import java.io.File
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import dev.johnlaff.neko.data.VoucherCardView
import dev.johnlaff.neko.data.VouchersView
import dev.johnlaff.neko.data.VoucherDaily
import dev.johnlaff.neko.data.VoucherRow
import dev.johnlaff.neko.data.VoucherSums
import dev.johnlaff.neko.ui.NO_VOUCHERS
import dev.johnlaff.neko.ui.VoucherFilter
import dev.johnlaff.neko.ui.voucherAmount
import dev.johnlaff.neko.ui.voucherDaily
import dev.johnlaff.neko.ui.voucherNote
import dev.johnlaff.neko.ui.voucherSums
import dev.johnlaff.neko.ui.vouchersLine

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

    @Test fun people() {
        val p = c.obj("people")
        fun hex(c: androidx.compose.ui.graphics.Color) = "#%06x".format(c.toArgb() and 0xFFFFFF)
        assertEquals(
            p.obj("colors").map { (k, v) -> v.jsonObject.let { listOf(k, it.str("name"), it.str("top"), it.str("bottom")) } },
            PersonColor.entries.map { listOf(it.key, it.label, hex(it.top), hex(it.bottom)) },
        )
        p.cases("phones").forEach { (typed, digits, shown) ->
            assertEquals(typed.s, digits.jsonPrimitive.contentOrNull, phoneOf(typed.s))
            shown.jsonPrimitive.contentOrNull?.let { assertEquals(it, phoneText(phoneOf(typed.s)!!)) }
        }
        p.cases("cards").forEach { (name, text) -> assertEquals(text.s, cardText(name.s)) }
    }

    @Test fun points() {
        val p = c.obj("points")
        assertEquals(p.str("none"), NO_POINTS)
        p.cases("balance").forEach { (n, text) -> assertEquals(text.s, pointsText(n.jsonPrimitive.long)) }
        p.cases("moves").forEach { (n, text) -> assertEquals(text.s, signedPoints(n.jsonPrimitive.long)) }
        p.cases("sums").forEach { (entered, left, text) -> assertEquals(text.s, pointsSums(entered.jsonPrimitive.long, left.jsonPrimitive.long)) }
        p.cases("net").forEach { (entered, left, text) -> assertEquals(text.s, pointsNet(entered.jsonPrimitive.long, left.jsonPrimitive.long)) }
        assertEquals(p.str("expiry"), EXPIRY)
        p.cases("expiring").forEach { (n, text) -> assertEquals(text.s, pointsExpiring(n.jsonPrimitive.long, "em 31 out")) }
    }

    @Test fun vouchers() {
        val v = c.obj("vouchers")
        assertEquals(v.str("none"), NO_VOUCHERS)
        v.cases("lines").forEach { (cards, late, text) ->
            val has = cards.jsonArray.map { it.jsonArray }.map { (short, balance) -> VoucherCardView("", "", short.s, balance.jsonPrimitive.long) }
            assertEquals(text.s, vouchersLine(VouchersView(late = late.s, cards = has)))
        }
        assertEquals(v.str("daily"), voucherDaily(VoucherDaily("Refeição", 32_08, "")))
        v.cases("sums").forEach { (entered, left, text) -> assertEquals(text.s, voucherSums(VoucherSums(entered.jsonPrimitive.long, left.jsonPrimitive.long))) }
        v.cases("notes").forEach { (filter, text) ->
            assertEquals(text.s, voucherNote(VoucherRow("refeicao", "", "5 out", 0), VoucherFilter.entries.first { it.key == filter.s }))
        }
        v.cases("moves").forEach { (cents, text) -> assertEquals(text.s, voucherAmount(cents.jsonPrimitive.long)) }
    }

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
        assertEquals(reserve.str("what"), Learn.RESERVE_WHAT)
        assertEquals(reserve.str("start"), Learn.RESERVE_START)
        assertEquals(reserve.str("empty"), Learn.RESERVE_EMPTY)
        assertEquals(reserve.str("nothing"), Learn.RESERVE_NOTHING)
        assertEquals(reserve.str("done"), Learn.RESERVE_DONE)
        assertEquals(reserve.str("kept"), Learn.RESERVE_KEPT)
        assertEquals(reserve.str("minimum"), Learn.RESERVE_MINIMUM)
        assertEquals(reserve.str("cost"), Learn.RESERVE_COST)

        val totals = l.obj("totals")
        assertEquals(totals.str("saved"), Learn.SAVED)
        assertEquals(totals.str("toSave"), Learn.TO_SAVE)
        assertEquals(totals.str("daily"), Learn.DAILY)
        assertEquals(totals.str("dailyCaption"), Learn.DAILY_CAPTION)
        assertEquals(totals.str("cost"), Learn.COST)
        assertEquals(totals.str("costNote"), Learn.COST_NOTE)

        val launch = l.obj("launch")
        fun pair(k: String) = launch.getValue(k).jsonArray.let { (over, under) -> over.s to under.s }
        assertEquals(launch.str("off"), Learn.Launch.OFF)
        assertEquals(launch.str("offLink"), Learn.Launch.OFF_LINK)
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
        f.cases("hideCountsIn").forEach { (t, want) -> assertEquals(want.s, Format.hideCountsIn(t.s)) }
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
            assertEquals(c[3].jsonObject.let { Learn.Left(it.str("before"), it.str("amount"), it.str("after")) }, Learn.stepLeft(s, k))
            assertEquals(c[4].jsonArray.map { it.s }, s.steps.map(Learn::goalName))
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

    /** The case, over a whole one: the site's cases carry only what the line reads. */
    private fun JsonElement.over(rest: String) = JsonObject(json.parseToJsonElement(rest).jsonObject + jsonObject)

    private fun JsonElement.month() = json.decodeFromJsonElement(
        MonthItem.serializer(),
        over(MONTH),
    )

    @Test fun mes() {
        val m = c.obj("mes")
        assertEquals(m.str("aheadKey"), MesText.AHEAD)
        assertEquals(m.obj("lineKey").str("until"), MesText.KEY_UNTIL)
        assertEquals(m.obj("lineKey").str("ahead"), MesText.KEY_AHEAD)
        m.cases("top").forEach { (month, top, start, below) ->
            val it = month.month()
            assertEquals(top.s, MesText.topLabel(it))
            assertEquals(start.s, MesText.startLabel(it.past))
            assertEquals(below.s, MesText.belowText(it.year, it.month, 9))
        }
        m.cases("result").forEach { (r, ahead, want) -> assertEquals(want.s, MesText.resultLabel(r.jsonPrimitive.long, ahead.jsonPrimitive.boolean)) }
        m.cases("tone").forEach { (tone, past, want) -> assertEquals(want.s, MesText.toneSaid(tone.s, past.jsonPrimitive.boolean)) }
        m.cases("kept").forEach { (share, want) -> assertEquals(want.s, MesText.keptNote(share.jsonPrimitive.intOrNull)) }
        m.cases("blue").forEach { (n, want) -> assertEquals(want.jsonObject.run { str("value") to str("note") }, MesText.blueRun(n.jsonPrimitive.int)) }
        m.cases("reached").forEach { (n, want) ->
            assertEquals(want.jsonObject.run { str("title") to str("detail") }, MesText.reserveReached(n.jsonPrimitive.int, 9))
        }
        m.cases("day").forEach { (day, now, ahead, want) ->
            assertEquals(want.s, MesText.dayLabelIn(2026, 10, day.jsonPrimitive.int, now.jsonPrimitive.intOrNull, ahead.jsonPrimitive.boolean))
        }
        m.cases("outflow").forEach { (o, want) ->
            val out = json.decodeFromJsonElement(Outflow.serializer(), o.over("""{"label":"","amount":0,"count":1}"""))
            assertEquals(want.jsonPrimitive.contentOrNull, MesText.outflowKind(out))
        }
        m.cases("change").forEach { (cents, want) -> assertEquals(want.jsonPrimitive.contentOrNull, MesText.changeText(cents.jsonPrimitive.longOrNull)) }
        m.cases("falls").forEach { (f, want) ->
            assertEquals(want.s, MesText.fallName(json.decodeFromJsonElement(MonthFall.serializer(), f.over("""{"day":1}"""))))
        }
        val months = m.getValue("aheadMonths").jsonArray.map { it.month() }
        m.cases("news").forEach { (i, want) ->
            val news = MesText.monthNews(json.decodeFromJsonElement(Insight.serializer(), i), months)
            val said = (want as? JsonObject)?.let { MesText.News(it.str("about"), it.str("title"), it.str("detail"), it.getValue("go").jsonPrimitive.contentOrNull) }
            assertEquals(i.toString(), said, news)
        }
    }

    /** Every sentence of Simular: the answer, its sheet's outcomes and the rows it leaves. */
    @Test fun simular() {
        val m = c.obj("sim")
        assertEquals(m.obj("paces").mapValues { it.value.s }, SimText.PACE_LABEL)
        assertEquals(m.obj("lines").mapValues { it.value.s }, SimText.PACE_LINE)
        assertEquals(m.cases("kinds").map { it[0].s }, SimText.KINDS)
        m.cases("kinds").forEach { (k, label, hint, ask, noun) ->
            assertEquals(label.s, SimText.KIND_LABEL[k.s])
            assertEquals(hint.s, SimText.KIND_HINT[k.s])
            assertEquals(ask.s, SimText.KIND_ASK[k.s])
            assertEquals(noun.s, SimText.KIND_NOUN[k.s])
        }
        m.cases("parcel").forEach { (n, want) -> assertEquals(want.s, SimText.parcelLabel(n.jsonPrimitive.int)) }
        m.cases("repeat").forEach { (n, want) -> assertEquals(want.s, SimText.repeatLabel(n.jsonPrimitive.int)) }
        m.cases("paceTitle").forEach { (d, want) -> assertEquals(want.s, SimText.paceTitle(d.s)) }
        m.cases("paceText").forEach { (k, monthly, want) -> assertEquals(want.s, SimText.paceText(k.s, monthly.jsonPrimitive.longOrNull)) }
        m.getValue("answers").jsonArray.map { it.jsonObject }.forEach { o ->
            val v = json.decodeFromJsonElement(ScenarioView.serializer(), o.getValue("r"))
            assertEquals(o.str("label"), SimText.lowestLabel(v.end, v.today))
            assertEquals(o.str("premise"), SimText.premiseText(v.pace, v.today, v.lowest, v.sheetLowest, v.firstNegative))
        }
        m.cases("effects").forEach { (r, single, want) ->
            val v = json.decodeFromJsonElement(ScenarioView.serializer(), r.over(DAYS))
            assertEquals(want.s, SimText.effectText(v.pace, v.effect, v.effects, single.jsonPrimitive.contentOrNull))
        }
        m.getValue("outcomes").jsonArray.map { it.jsonObject }.forEach { o ->
            val r = o.obj("r")
            val change = o.obj("change")
            val said = SimText.outcomes(
                r.str("today"),
                json.decodeFromJsonElement(ScenarioCanSpend.serializer(), r.getValue("canSpend")),
                change.str("kind"),
                change.getValue("count").jsonPrimitive.int,
                json.decodeFromJsonElement(ScenarioChangeEffect.serializer(), o.getValue("effect")),
            )
            assertEquals(
                o.getValue("said").jsonArray.map { it.jsonObject }.map { SimText.Outcome(it.str("kind"), it.str("title"), it.str("detail"), it.getValue("bad").jsonPrimitive.boolean, it.getValue("below").jsonPrimitive.boolean) },
                said,
            )
        }
        m.cases("when").forEach { (case, whenSaid, detail) ->
            val k = case.jsonObject
            val count = k.getValue("count").jsonPrimitive.int
            assertEquals(whenSaid.s, SimText.whenText(k.str("kind"), count, k.str("date"), k.getValue("due").jsonPrimitive.contentOrNull, "2026-10-05"))
            assertEquals(detail.s, SimText.changeDetail(k.str("kind"), count, k.str("date"), k.str("pay"), k.getValue("valid").jsonPrimitive.boolean, "2026-10-05"))
        }
        m.cases("cut").forEach { (k, want) ->
            assertEquals(want.s, SimText.cutText(k.s, ScenarioChangeEffect(0, 0, counted = 3, of = 12), "2026-12-31", "2026-10-05"))
        }
        m.cases("title").forEach { (a, want) -> assertEquals(want.s, SimText.changeTitle("compra", a.jsonPrimitive.longOrNull)) }
    }

    /** The strings of one group of the site's words, whatever else it holds. */
    private fun JsonObject.texts() = entries.mapNotNull { (k, v) -> (v as? kotlinx.serialization.json.JsonPrimitive)?.let { k to it.content } }.toMap()

    private fun JsonElement.purchase(): Mia2Veredicto? = (this as? JsonObject)?.let { v ->
        Mia2Veredicto(
            "v", v.str("veredito"), v.getValue("valor").jsonPrimitive.double, v.getValue("parcelas").jsonPrimitive.int, v.str("meio"),
            v["cartao"]?.jsonPrimitive?.contentOrNull, v["dura"]?.jsonPrimitive?.intOrNull,
        )
    }

    @Test fun mia() {
        val m = c.obj("mia")
        val w = MiaWords
        assertEquals(m.str("role"), w.ROLE)
        assertEquals(m.str("hello"), w.HELLO)
        assertEquals(m.str("helloLine"), w.HELLO_LINE)
        assertEquals(m.obj("fills").mapValues { (_, f) -> MiaWords.Fill(f.jsonObject.str("text"), f.jsonObject.str("hint")) }, w.FILLS)
        assertEquals(m.obj("verdict").mapValues { (_, v) -> v.jsonObject.str("word") to v.jsonObject.str("tone") }, w.VERDICT)
        val r = MiaWords.Rate
        assertEquals(m.obj("rate").texts(), mapOf("good" to r.GOOD, "bad" to r.BAD, "ask" to r.ASK, "note" to r.NOTE, "thanks" to r.THANKS))
        assertEquals(m.obj("rate").obj("reasons").texts(), r.REASONS)
        val p = MiaWords.Pay
        assertEquals(m.obj("pay").texts(), mapOf("how" to p.HOW, "pix" to p.PIX, "times" to p.TIMES, "other" to p.OTHER, "otherField" to p.OTHER_FIELD, "limit" to p.LIMIT, "go" to p.GO))
        assertEquals(m.obj("launch").texts(), mapOf("waits" to w.LAUNCH_WAITS, "gone" to w.LAUNCH_GONE, "loading" to w.LAUNCH_LOADING))
        assertEquals(m.obj("noted").texts(), mapOf("title" to w.NOTED, "undone" to w.NOTE_UNDONE, "changed" to w.NOTE_CHANGED))
        assertEquals(
            m.obj("ended").mapValues { (_, e) -> e.jsonObject.let { MiaWords.Ended(it.str("title"), it.str("line"), it.str("again")) } },
            w.ENDED,
        )
        assertEquals(
            m.obj("lines").texts(),
            mapOf(
                "stoppedValues" to w.STOPPED_VALUES, "photoGone" to w.PHOTO_GONE, "resting" to w.RESTING,
                "held" to w.HELD, "voiceRest" to w.VOICE_REST, "voiceFailed" to w.VOICE_FAILED,
            ),
        )
        val a = MiaWords.Attach
        assertEquals(
            m.obj("attach").texts(),
            mapOf(
                "open" to a.OPEN, "photo" to a.PHOTO, "camera" to a.CAMERA, "pdf" to a.PDF, "pdfLine" to a.PDF_LINE,
                "remove" to a.REMOVE, "failed" to a.FAILED, "sent" to a.SENT,
            ),
        )
        val s = MiaWords.Settings
        assertEquals(m.obj("settings").texts(), mapOf("title" to s.TITLE, "line" to s.LINE, "memory" to s.MEMORY, "talks" to s.TALKS, "about" to s.ABOUT))
        val about = m.obj("about")
        assertEquals(about.texts(), mapOf("title" to MiaWords.About.TITLE, "start" to MiaWords.About.START, "policy" to MiaWords.About.POLICY))
        assertEquals(
            about.getValue("rows").jsonArray.map { it.jsonObject }.map { MiaWords.About.Row(it.str("icon"), it.str("title"), it.str("text")) },
            MiaWords.About.ROWS,
        )
    }

    @Test fun miasPages() {
        val m = c.obj("mia")
        val t = MiaWords.Talks
        assertEquals(
            m.obj("talks").texts(),
            mapOf(
                "title" to t.TITLE, "week" to t.WEEK, "older" to t.OLDER, "empty" to t.EMPTY, "swipe" to t.SWIPE, "delete" to t.DELETE,
                "deleteAll" to t.DELETE_ALL, "askAll" to t.ASK_ALL, "askAllLine" to t.ASK_ALL_LINE, "ask" to t.ASK, "askLine" to t.ASK_LINE, "gone" to t.GONE,
            ),
        )
        val y = MiaWords.Memory
        assertEquals(
            m.obj("memory").texts(),
            mapOf(
                "title" to y.TITLE, "line" to y.LINE, "empty" to y.EMPTY, "switch" to y.SWITCH, "switchLine" to y.SWITCH_LINE, "noted" to y.NOTED,
                "forget" to y.FORGET, "ask" to y.ASK, "askLine" to y.ASK_LINE, "deleteAll" to y.DELETE_ALL, "askAll" to y.ASK_ALL, "askAllLine" to y.ASK_ALL_LINE,
            ),
        )
        m.cases("older").forEach { (n, want) -> assertEquals(want.s, MiaWords.olderTalks(n.jsonPrimitive.int)) }
        m.cases("day").forEach { (d, want) -> assertEquals(want.s, MiaWords.talkDay(d.s, "2026-10-05")) }
    }

    @Test fun miasSentences() {
        val m = c.obj("mia")
        m.cases("starters").forEach { (topic, qs) -> assertEquals(qs.jsonArray.map { it.s }, MiaWords.starters(topic.s)) }
        m.cases("purchase").forEach { (v, seen, hidden) ->
            assertEquals(seen.s, MiaWords.purchaseLabel(v.purchase()!!))
            Format.hidden = true
            try {
                assertEquals(hidden.s, MiaWords.purchaseLabel(v.purchase()!!))
            } finally {
                Format.hidden = false
            }
        }
        m.cases("hint").forEach { (chip, v, want) -> assertEquals(want.s, MiaWords.hintFor(MiaWords.FILLS.getValue(chip.s), v.purchase())) }
        m.cases("stem").forEach { (typed, only, hint) ->
            assertEquals(only.jsonPrimitive.boolean, MiaWords.onlyStem(typed.s))
            assertEquals(hint.jsonPrimitive.contentOrNull, MiaWords.fillOf(typed.s)?.hint)
        }
        m.cases("next").forEach { (asked, topic, rotina, v, want) ->
            assertEquals(
                want.jsonArray.map { it.s },
                MiaWords.nextQuestions(asked.jsonArray.map { it.s }, topic.s, rotina.jsonPrimitive.contentOrNull, v.purchase()),
            )
        }
        m.cases("clock").forEach { (n, want) -> assertEquals(want.s, MiaWords.clock(n.jsonPrimitive.double)) }
        m.cases("read").forEach { (fontes, want) ->
            assertEquals(want.s, MiaWords.readTitle(json.decodeFromJsonElement(ListSerializer(Mia2Fonte.serializer()), fontes)))
        }
        m.cases("source").forEach { (fonte, at, want) ->
            val whenRead = (at as? JsonObject)?.let { MiaWords.When(it.str("day"), it.str("time")) }
            assertEquals(want.s, MiaWords.sourceLine(json.decodeFromJsonElement(Mia2Fonte.serializer(), fonte), whenRead, "2026-10-05"))
        }
        assertEquals(m.str("credit"), MiaWords.creditLabel("Cartão Azul"))
        m.cases("answer").forEach { (card, times, want) ->
            assertEquals(want.s, MiaWords.payAnswer(card.jsonPrimitive.contentOrNull, times.jsonPrimitive.intOrNull))
        }
        m.cases("launched").forEach { (line, want) -> assertEquals(want.s, MiaWords.launchedText(line.jsonPrimitive.contentOrNull)) }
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

    private companion object {
        const val MONTH = """{"key":"m","year":2026,"month":1}"""
        const val DAYS = """{"today":"2026-10-05","end":"2026-12-31"}"""
    }
}
