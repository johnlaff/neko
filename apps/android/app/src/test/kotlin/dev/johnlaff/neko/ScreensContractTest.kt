package dev.johnlaff.neko

import dev.johnlaff.neko.ui.VoucherFilter
import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.PersonSetting
import dev.johnlaff.neko.data.InstallmentSimulation
import dev.johnlaff.neko.data.ScenarioView
import dev.johnlaff.neko.data.InvoicesView
import dev.johnlaff.neko.data.MiaReply
import dev.johnlaff.neko.data.MonthsView
import dev.johnlaff.neko.data.RemindersView
import dev.johnlaff.neko.data.UsageSummary
import dev.johnlaff.neko.data.json
import java.io.File
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Reads the JSON the Worker's Faturas, Mês and Ajustes views produce for the site's e2e fixture
 * (written by apps/neko/test/screens.test.ts), so a field renamed on one side fails here.
 */
class ScreensContractTest {
    private fun text(file: String) = File("src/test/resources/$file").readText()

    @Test fun invoices() {
        val v = json.decodeFromString<InvoicesView>(text("invoices.json"))
        val now = v.months.single { it.key == v.current }
        assertEquals(listOf("Cartão Azul", "Cartão Verde"), now.cards.map { it.card })
        assertEquals(now.cards.sumOf { it.amount }, now.total)
        assertTrue(now.cards.single { it.card == "Cartão Verde" }.others)
        assertTrue(v.months.first().past)
        // The bank's side rides on each card it knows, lines and all.
        val checked = v.months.flatMap { it.cards }.mapNotNull { it.bank }
        assertTrue(checked.isNotEmpty())
        assertTrue(checked.any { it.lines.isNotEmpty() })
        // Someone else's part: the bill's split, each line's part and plan, the person's month.
        val nov = v.months.single { it.key == "2026-11" }
        val azul = nov.cards.single { it.card == "Cartão Azul" }
        val split = azul.split!!
        assertEquals("Bia", split.theirs.single().person)
        val lines = azul.bank!!.lines
        val desk = lines.single { it.person == "Bia" && it.installments == 6 }
        assertEquals(desk.amount / 2, desk.part)
        assertEquals("2027-02", desk.endsIn)
        assertEquals(desk.amount - desk.part!!, desk.mine)
        assertEquals("4321", azul.last4)
        assertTrue(azul.linked)
        val bia = nov.owed.single()
        assertEquals(bia.items.sumOf { it.part }, bia.total)
        assertEquals("2027-02", bia.until)
        assertEquals(false, bia.onArrival)
        // Livelo's points: each month adds up to its rows, and a partner's line to its credits.
        val points = v.points!!
        assertEquals(48_250L, points.balance)
        assertEquals("Um ano de histórico, desde novembro de 2025.", points.footnote)
        assertEquals(12, points.months.size)
        points.months.forEach { m -> assertEquals(m.entered - m.left, m.rows.sumOf { it.points }) }
        val rides = points.months.flatMap { it.rows }.filter { it.icon == "viagem" }
        assertTrue(rides.isNotEmpty())
        rides.forEach { r -> assertEquals(r.points, r.detail!!.each.sumOf { it.points }) }
        // VR and VA: each month's sums are its rows', of the two and of each.
        val vouchers = v.vouchers!!
        assertEquals(listOf("refeicao" to 802_00L, "alimentacao" to 470_55L), vouchers.cards.map { it.kind to it.balance })
        assertEquals("O histórico começa em 15 jul.", vouchers.footnote)
        vouchers.months.forEach { m ->
            VoucherFilter.entries.forEach { f -> assertEquals(f.sums(m).run { entered - left }, m.rows.filter(f::shows).sumOf { it.amount }) }
        }
        // What expires: the row says the first month, and the months make the year, each one its days.
        val lapses = points.expiry!!.detail!!
        assertEquals(lapses.months.first().points, points.expiry.points)
        assertEquals(lapses.points, lapses.months.sumOf { it.points })
        assertEquals(emptyList<String>(), lapses.months.filter { m -> m.days.isNotEmpty() && m.days.sumOf { it.points } != m.points }.map { it.name })
        assertEquals(listOf("Bia"), v.people)
        assertEquals(emptyList<String>(), v.onArrival)
        // The subscriptions with the owner's marks: to cancel, kept, cut, split, charged again.
        val subs = v.subscriptions!!
        assertTrue(subs.undecided in 1 until subs.items.size)
        assertEquals(subs.items.filter { it.cancel }.sumOf { it.amount }, subs.toCancel)
        assertEquals(subs.cut.items.sumOf { it.amount }, subs.cut.total)
        assertTrue(subs.items.any { it.again != null && it.cancel })
        assertTrue(subs.items.any { it.kept })
        val up = subs.items.single { it.before != null }
        assertEquals(up.amount - up.before!!, up.rise)
        assertTrue(subs.items.all { it.history!!.charges >= 2 && it.history.since.isNotEmpty() })
        assertEquals("Bia", subs.items.single { it.split != null }.split!!.person)
        assertTrue(subs.items.all { it.splitKey?.endsWith("|mensal") == true && it.charged.isNotEmpty() })
        // Parcelas: the owner's half of the furniture apart from Bia's parcels, month by month.
        val parcels = v.parcels!!
        assertEquals(v.current, parcels.month)
        val (mine, theirs) = parcels.sides
        assertEquals(null, mine.person)
        assertEquals("Bia", theirs.person)
        assertEquals(mine.months.first().amount, mine.now)
        assertEquals(mine.groups.flatMap { it.plans }.sumOf { it.left }, mine.left)
        assertEquals(mine.left - mine.now, mine.after)
        val half = mine.groups.single().plans.single()
        assertEquals(half.amount - half.share!!, half.part)
        assertEquals("2027-02", azul.bank.parcelsUntil)
    }

    @Test fun months() {
        val v = json.decodeFromString<MonthsView>(text("months.json"))
        val now = v.months.single { it.key == v.current }
        assertEquals("2026-10", now.key)
        assertTrue(now.outflows.isNotEmpty())
        assertTrue(v.months.first().past)
        assertTrue(now.days.isNotEmpty())
        assertTrue(now.days.all { it.band in setOf("negative", "attention", "healthy", "surplus") })
        // What the month kept, and what it cost without that (nor what someone else pays back).
        assertTrue(now.saved > 0)
        assertTrue(now.livingCost in 1..(now.saida + now.diario - now.saved))
        assertTrue(now.savedShare != null)
        // The fixture's deposit is on the 20th: the month still has it to keep.
        assertTrue(now.savedToDate < now.saved)
        // The emergency reserve and the Economia tab, from the same months.
        val r = v.reserve!!
        assertEquals(r.cost * 6, r.min)
        assertEquals(r.cost * 12, r.max)
        assertEquals((r.kept * 10 / r.cost).toInt(), r.coveredTenths)
        // The year counts only what is dated up to today: the fixture's deposit on the 20th is still ahead.
        assertEquals(v.months.filter { it.year == 2026 && it.past }.sumOf { it.saved }, v.years.single { it.year == 2026 }.saved)
        // The warnings Hoje leaves to Mês come with it: a month ahead, a fixed bill that went up.
        assertEquals(listOf("month-negative"), v.warnings.map { it.kind })
        assertTrue(v.warnings.all { dev.johnlaff.neko.ui.Copy.insight(it) != null })
        // A month that closed carries its story, to see again; the current one has none.
        assertEquals(null, now.story)
        val told = v.months.mapNotNull { it.story }
        assertTrue(told.isNotEmpty())
        assertTrue(told.all { it.kind == "mes" && it.pages.isNotEmpty() })
    }

    /** Every story and every kind of figure the Worker writes. */
    @Test fun stories() {
        val all = json.decodeFromString<Map<String, dev.johnlaff.neko.data.Story>>(text("stories.json"))
        assertEquals(setOf("mes", "economia", "ano", "reserva", "parcela", "parcelas", "dias"), all.keys)
        val figures = all.values.flatMap { s -> s.pages.mapNotNull { it.figure } }
        assertEquals(setOf("line", "bars", "meter", "range", "steps", "months", "card", "ring"), figures.map { it.kind }.toSet())
        assertTrue(all.values.all { s -> s.name.isNotEmpty() && s.label.isNotEmpty() && s.pages.all { it.title.isNotEmpty() && it.kicker.isNotEmpty() } })
    }

    private fun paint(p: JsonObject): dev.johnlaff.neko.ui.BankPaint {
        val color = { e: JsonElement -> e.jsonPrimitive.content.drop(1).toLong(16) or 0xFF000000 }
        val bar = p.getValue("bar").jsonObject
        return dev.johnlaff.neko.ui.BankPaint(
            card = p.getValue("card").jsonArray.map(color),
            dark = bar.getValue("dark").jsonArray.map(color),
            light = bar.getValue("light").jsonArray.map(color),
        )
    }

    /** The bank table and the card names the Worker's tests match (test/institutions.test.ts). */
    @Test fun institutions() {
        val c = json.parseToJsonElement(text("institutions.json")).jsonObject
        val table = c.getValue("institutions").jsonArray.map { it.jsonObject }
        assertEquals(table.map { it.getValue("slug").jsonPrimitive.content }, dev.johnlaff.neko.ui.INSTITUTIONS.map { it.slug })
        table.zip(dev.johnlaff.neko.ui.INSTITUTIONS).forEach { (t, i) ->
            assertEquals(t.getValue("words").jsonArray.map { it.jsonPrimitive.content }, i.words)
            assertEquals(t.getValue("bg").jsonPrimitive.content.drop(1).toLong(16) or 0xFF000000, i.bg)
            assertEquals(t.getValue("fg").jsonPrimitive.content.drop(1).toLong(16) or 0xFF000000, i.fg)
            assertEquals(i.slug, paint(t.getValue("paint").jsonObject), i.paint)
        }
        assertEquals(paint(c.getValue("neutral").jsonObject), dev.johnlaff.neko.ui.NEUTRAL_PAINT)
        c.getValue("named").jsonObject.forEach { (name, says) ->
            assertEquals(name, says.jsonPrimitive.boolean, dev.johnlaff.neko.ui.needsName(name))
        }
        c.getValue("cases").jsonObject.forEach { (name, slug) ->
            val want = (slug as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull
            assertEquals(name, want, dev.johnlaff.neko.ui.institutionOf(name)?.slug)
        }
    }

    /** The category table and the descriptions the Worker's tests match (shared/categories.ts). */
    @Test fun categories() {
        val c = json.parseToJsonElement(text("categories.json")).jsonObject
        val table = c.getValue("categories").jsonArray.map { it.jsonObject }
        assertEquals(table.map { it.getValue("slug").jsonPrimitive.content }, dev.johnlaff.neko.ui.CATEGORIES.map { it.slug })
        table.zip(dev.johnlaff.neko.ui.CATEGORIES).forEach { (t, k) ->
            assertEquals(t.getValue("words").jsonArray.map { it.jsonPrimitive.content }, k.words)
            assertEquals(t.getValue("icon").jsonPrimitive.content, k.icon)
        }
        c.getValue("cases").jsonObject.forEach { (text, slug) ->
            val want = (slug as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull
            assertEquals(text, want, dev.johnlaff.neko.ui.categoryOf(text)?.slug)
        }
        // Every icon parses into a path Compose can draw.
        dev.johnlaff.neko.ui.CATEGORIES.forEach { k ->
            assertTrue(k.slug, androidx.compose.ui.graphics.vector.PathParser().parsePathString(k.icon).toNodes().isNotEmpty())
        }
    }

    /** Lançar com a Mia (apps/neko/test/mia.test.ts): the fields a sentence gave. */
    @Test fun miaEntry() {
        val e = json.decodeFromString<dev.johnlaff.neko.data.MiaEntryReply>(text("mia-lancamento.json")).lancamento!!
        assertEquals("diario", e.kind)
        assertEquals(4590L, e.amount)
        assertEquals("Padaria", e.description)
        assertEquals(null, e.card)
    }

    /** A Mia reply (apps/neko/test/mia.test.ts): a total, a difference and a percent. */
    @Test fun mia() {
        val v = json.decodeFromString<MiaReply>(text("mia.json"))
        assertEquals(setOf("v2", "v3", "v4"), v.valores.keys)
        assertEquals("diferenca", v.valores.getValue("v3").tipo)
        assertEquals(4, v.valores.getValue("v4").pct)
        assertEquals("mes", v.valores.getValue("v2").tela)
        assertEquals("4%", dev.johnlaff.neko.ui.miaShown(v.valores.getValue("v4")))
        // A difference shows its size; the words around it say which way.
        assertEquals(
            dev.johnlaff.neko.ui.miaShown(v.valores.getValue("v3").copy(cents = -32_471)),
            dev.johnlaff.neko.ui.miaShown(v.valores.getValue("v3")),
        )
    }

    @Test fun simulate() {
        val v = json.decodeFromString<InstallmentSimulation>(text("simulate.json"))
        assertEquals(3, v.parcels.size)
        assertEquals(60_000L, v.parcels.sumOf { it.amount })
        assertEquals(null, v.firstNegative)
    }

    @Test fun scenario() {
        val v = json.decodeFromString<ScenarioView>(text("scenario.json"))
        assertEquals("teto", v.pace)
        assertEquals(listOf("planilha", "teto", "media"), v.paces)
        assertEquals("Cartão Azul", v.card)
        assertEquals(v.days.last().date, v.end)
        assertEquals(v.months.last().endSim, v.days.last().sim)
        assertEquals(null, v.firstNegative)
        // What the changes did, against the same pace without them, and what each pace spends.
        assertEquals(true, v.effect != null && v.effect.end < 0)
        // Each change on its own: the purchase's parcels the ceiling holds, the dates the sheet reaches.
        assertEquals(2, v.effects.size)
        assertEquals(true, v.effects[0].inPace != null && v.effects[0].counted == v.effects[0].of)
        assertEquals("2026-11-01", v.paceFrom)
        assertEquals(emptyList<Int>(), v.refused)
        assertEquals(listOf("2026-11", "2026-12"), v.full)
        // A best case (bills take the whole ceiling) offers nothing to save.
        assertEquals(null, v.saving)
        assertEquals(true, v.canSpend?.due?.isNotEmpty())
        assertEquals(300_000L, v.spends.teto)
        assertEquals(true, v.readAt.isNotEmpty())
    }

    @Test fun ajustes() {
        val v = json.decodeFromString<AjustesView>(text("ajustes.json"))
        assertEquals(15_000L, v.settings.dailyForecast)
        assertEquals(listOf("Cartão Verde"), v.settings.othersCards)
        assertEquals(2, v.cards.size)
        assertEquals("Rafa", v.settings.ownName)
        assertEquals(PersonSetting("Bia", "rose", "5511987654321", listOf("Cartão Verde")), v.people.single())
        assertEquals(true, v.canSpend != null)
    }

    @Test fun usage() {
        val v = json.decodeFromString<UsageSummary>(text("usage.json"))
        assertEquals(30, v.window)
        assertEquals(2, v.days)
        // Every screen and tap is listed, the ones never used with zero.
        assertEquals(listOf("hoje", "faturas", "mes", "ajustes", "mia"), v.screens.map { it.event })
        assertEquals(6, v.taps.size)
        assertEquals("Hoje", v.screens.first().label)
        assertEquals(0, v.taps.single { it.event == "simular" }.count)
        assertEquals(listOf("notificacao_manha", "notificacao_noite", "notificacao_aviso", "notificacao_mia"), v.notices.map { it.event })
    }

    /** GET /api/reminders, as apps/neko/test/notices.test.ts writes it. */
    @Test fun reminders() {
        val v = json.decodeFromString<RemindersView>(text("reminders.json"))
        assertEquals("Vencem hoje 2 contas: R$ 1.504,00", v.morning?.title)
        assertEquals("/#para-lancar", v.evening?.url)
        assertEquals(22, v.eveningHour)
        assertEquals(listOf("meu-pluggy:2026-11-10", "teto-75:2026-11-10"), v.notices.map { it.id })
        // The ceiling's goes with the bills; the rest are alerts.
        assertEquals(listOf("alert", "ceiling"), v.notices.map { it.tag })
    }

    /** Someone with two cards is sent both bills; a copy kept by an older app has only the first one. */
    @Test fun theMessageListsEveryCardOfAPerson() {
        val o = json.decodeFromString<dev.johnlaff.neko.data.Owed>(
            """{"person":"Lia","total":30000,"cards":[{"card":"Cartão Verde","amount":10000,"due":"2026-11-12"},{"card":"Cartão Roxo","amount":20000,"due":"2026-11-20"}]}""",
        )
        val text = dev.johnlaff.neko.ui.messageOf(o, "2026-11").lines()
        assertEquals(listOf("• Cartão Verde:", "• Cartão Roxo:"), text.filter { it.startsWith("•") }.map { it.substringBefore(": ") + ":" })
        val old = json.decodeFromString<dev.johnlaff.neko.data.Owed>("""{"person":"Lia","total":10000,"card":{"card":"Cartão Verde","amount":10000,"due":"2026-11-12"}}""")
        assertEquals("Cartão Verde", old.bills.single().card)
    }
}
