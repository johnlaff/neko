package dev.johnlaff.neko

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.click
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import dev.johnlaff.neko.data.Saving
import dev.johnlaff.neko.data.PointsExpiry
import dev.johnlaff.neko.data.PointsRow
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.UndoFirst
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.BuyGroup
import dev.johnlaff.neko.data.InvoicesView
import dev.johnlaff.neko.data.MonthsView
import dev.johnlaff.neko.data.StatementAnswer
import dev.johnlaff.neko.data.StatementLine
import dev.johnlaff.neko.data.PersonSetting
import dev.johnlaff.neko.data.PhoneTrust
import dev.johnlaff.neko.data.VoucherBenefit
import dev.johnlaff.neko.data.VoucherSums
import dev.johnlaff.neko.data.VouchersView
import dev.johnlaff.neko.ui.AleloPage
import dev.johnlaff.neko.ui.LiveloPage
import dev.johnlaff.neko.ui.SiteStep
import dev.johnlaff.neko.ui.LockScreen
import dev.johnlaff.neko.ui.BankCard
import dev.johnlaff.neko.ui.CardMark
import dev.johnlaff.neko.ui.cardLine
import dev.johnlaff.neko.ui.FaturasScreen
import dev.johnlaff.neko.ui.INSTITUTIONS
import dev.johnlaff.neko.ui.HojeScreen
import dev.johnlaff.neko.ui.MesScreen
import dev.johnlaff.neko.ui.MiaChat
import dev.johnlaff.neko.ui.MiaScreen
import dev.johnlaff.neko.ui.StatementRead
import dev.johnlaff.neko.ui.SimularScreen
import dev.johnlaff.neko.ui.ScreenState
import dev.johnlaff.neko.ui.LoginContent
import dev.johnlaff.neko.ui.LoginScreen
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.TodayState
import java.io.File
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.RobolectricTestRunner

/**
 * Screens drawn from the contract fixture, light and dark, into app/screenshots (not in Git) with
 * `./gradlew testDebugUnitTest -Proborazzi.test.record=true`. The PR's visual diff
 * (.github/workflows/visual.yml) draws them before and after the PR and compares them.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w412dp-h915dp-xxhdpi", application = android.app.Application::class)
@OptIn(com.github.takahirom.roborazzi.ExperimentalRoborazziApi::class)
class ScreenshotTest {
    @get:Rule val compose = createComposeRule()

    private val view: TodayView = json.decodeFromString(File("src/test/resources/today.json").readText())

    /** The title of the payday's tip, as the fixture fills it. */
    private val tip = "Dá pra guardar ${dev.johnlaff.neko.ui.Format.money(view.saving!!.amount)} hoje"

    /** The month's ceiling, a quarter used. */
    private val ceiling = view.canSpend!!.copy(
        mode = "cards", pace = "on-pace", budget = 250_000, budgetSource = "configured", paceExpected = 0, paceGap = 0, daysBehind = 0,
        accumulated = 60_000, bills = 45_000, pix = 15_000, left = 190_000, overBy = 0, used = 0, usedPercent = 24, due = "2026-11-30",
    )

    /** The usual card's cycle, under its pace. */
    private val cycle = view.canSpend!!.copy(
        mode = "cycle", pace = "on-pace", budget = 300_000, budgetSource = "configured", accumulated = 120_000, left = 180_000,
        paceExpected = 150_000, paceGap = 30_000, daysBehind = 0, usedPercent = 40, daysLeft = 16, closing = "2026-10-20", due = "2026-10-27",
    )

    @Test fun hojeDark() = shot("hoje-dark", night = true) { HojeScreen(TodayState(view), {}, {}, launcher = Fakes.launcher) }

    @Test fun hojeLight() = shot("hoje-light", night = false) { HojeScreen(TodayState(view), {}, {}, launcher = Fakes.launcher) }

    /** Mia's line with her routine instead: Sunday's week, a tap opens it as it is. */
    @Test fun hojeRotinaLight() = shot("hoje-rotina-light", night = false) {
        val rotina = dev.johnlaff.neko.data.MiaNote(
            id = "rotina:semana:2026-10-05", tipo = "rotina", titulo = "Semana de 28 set a 4 out",
            texto = "Cartões e Pix levaram R$ 812,40 na semana, R$ 96,10 a menos que na anterior.", abre = "mia",
        )
        HojeScreen(TodayState(view.copy(nota = rotina)), {}, {}, launcher = Fakes.launcher)
    }

    /** Payday: how much fits, with the way to launch it. */
    @Test fun hojeGuardar() = shot("hoje-guardar-dark", night = true, scrollTo = tip) {
        HojeScreen(TodayState(view), {}, {}, launcher = Fakes.launcher)
    }

    /** Lançar na Economia opens the form in the tip, filled, with what the reserve gets to. */
    @Test fun hojeGuardarLancar() = shot("hoje-guardar-lancar-light", night = false, scrollTo = "Mais 1 aviso", tap = "Lançar na Economia") {
        HojeScreen(TodayState(view), {}, {}, launcher = Fakes.launcher)
    }

    /** The top scrolled away: its answer stays in one line on the edge, in the same colour. */
    @Test fun hojeFaixaDark() = shot("hoje-faixa-dark", night = true, scrollTo = "Próximos 7 dias") {
        HojeScreen(TodayState(view.copy(canSpend = ceiling, previsto = null)), {}, {}, launcher = Fakes.launcher)
    }

    /** "24% usado" opens how it is counted, in a sheet. */
    @Test fun hojeCalculoLight() = shot("hoje-calculo-light", night = false, tap = "24% usado, como é calculado", screen = true) {
        HojeScreen(TodayState(view), {}, {}, launcher = Fakes.launcher)
    }

    /** The streak's line opens its last seven days, their marks and the rule. */
    @Test fun hojeSequenciaDark() = shot("hoje-sequencia-dark", night = true, scrollTo = "Planilha em dia há 12 dias", tap = "Planilha em dia há 12 dias", screen = true) {
        HojeScreen(TodayState(view), {}, {}, launcher = Fakes.launcher)
    }

    /** A short phone: the figure and the gaps give way, so Para lançar's button stays over the tabs. */
    @Test fun hojeCelularBaixoLight() {
        org.robolectric.RuntimeEnvironment.setQualifiers("+w360dp-h664dp")
        shot("hoje-celular-baixo-light", night = false) {
            Box {
                HojeScreen(TodayState(view), {}, {}, launcher = Fakes.launcher)
                dev.johnlaff.neko.ui.Dock(dev.johnlaff.neko.ui.Tab.Hoje, {}, Modifier.align(androidx.compose.ui.Alignment.BottomCenter))
            }
        }
    }

    /** The day the run reaches 21: the mark, said under the run. */
    @Test fun hojeMarco() = shot("hoje-marco-dark", night = true, scrollTo = "Planilha em dia há 21 dias") {
        val h = view.habit!!
        val reached = h.copy(streak = 21, milestone = 21, next = 66, editedToday = true, week = h.week.mapIndexed { i, d -> if (i == 1) d.copy(state = "edited") else d })
        HojeScreen(TodayState(view.copy(habit = reached)), {}, {}, launcher = Fakes.launcher)
    }

    /** Yesterday went without a change: the run waits for today's edit, and Hoje says so. */
    @Test fun hojeEmRisco() = shot("hoje-em-risco-light", night = false, scrollTo = "Sequência de 12 dias") {
        val h = view.habit!!
        val waiting = h.copy(atRisk = true, milestone = null, record = null, week = h.week.mapIndexed { i, d -> if (i == 0) d.copy(state = "missed") else d })
        HojeScreen(TodayState(view.copy(habit = waiting)), {}, {}, launcher = Fakes.launcher)
    }

    /** The day the run passes its best before: the longest so far, said under it. */
    @Test fun hojeRecorde() = shot("hoje-recorde-light", night = false, scrollTo = "Planilha em dia há 11 dias") {
        val h = view.habit!!
        HojeScreen(TodayState(view.copy(habit = h.copy(streak = 11, best = 11, milestone = null, record = 10, editedToday = true))), {}, {}, launcher = Fakes.launcher)
    }

    private fun <T> read(file: String, s: kotlinx.serialization.KSerializer<T>): T =
        json.decodeFromString(s, File("src/test/resources/$file").readText())

    private val invoices = read("invoices.json", InvoicesView.serializer())
    private val months = read("months.json", MonthsView.serializer())
    private val ajustes = read("ajustes.json", AjustesView.serializer())

    /** The fixture's invented cards renamed to banks the app knows, to show their marks. */
    private fun banked(file: String) =
        File("src/test/resources/$file").readText().replace("Cartão Azul", "Nubank").replace("Cartão Verde", "Itaú")

    private val bankedInvoices = json.decodeFromString(InvoicesView.serializer(), banked("invoices.json"))

    /** Each bill in its bank's colours, and the months split by them. */
    @Test fun logosFaturasLight() = shot("logos-faturas-light", night = false) { FaturasScreen(ScreenState(bankedInvoices), {}, {}) }

    /** Every bank the app knows: its bill card, Nubank's coming back later in the month, and its logo tile. */
    @Test @Config(qualifiers = "w800dp-h1280dp-xxhdpi") fun todosOsBancosDark() = shot("todos-os-bancos-dark", night = true) {
        val one = bankedInvoices.months.first { it.key == bankedInvoices.current }.cards.first()
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            INSTITUTIONS.chunked(3).forEach { banks ->
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    banks.forEach {
                        val back = it.slug == "nubank"
                        val c = one.copy(card = it.words.first(), reimbursed = back, payback = if (back) one.due.take(8) + "28" else null)
                        BankCard(c, cardLine(c, bankedInvoices.today), Modifier.weight(1f))
                    }
                    repeat(3 - banks.size) { Spacer(Modifier.weight(1f)) }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { INSTITUTIONS.forEach { CardMark(it.words.first()) } }
        }
    }

    /** The bank's bill PDF option under a card's purchases, after a read that brought two lines. */
    @Test fun cartaoPdfLight() = shot("cartao-pdf-light", night = false, scrollTo = "Compras no banco") {
        val read = StatementAnswer(
            read = true, due = "2026-10-12", cards = 2, lines = 23,
            added = listOf(StatementLine("Nubank", "AJUSTE A CREDITO", -8990), StatementLine("Itaú", "PET SHOP CENTRO", 6480)),
        )
        FaturasScreen(ScreenState(bankedInvoices), {}, {}, statement = StatementRead(read), startMonth = "2026-11", startPage = "cartao:Nubank")
    }

    @Test fun logosMesDark() = shot("logos-mes-dark", night = true, scrollTo = "Para onde foi") {
        MesScreen(ScreenState(json.decodeFromString(MonthsView.serializer(), banked("months.json"))), null) {}
    }

    @Test fun faturasDark() = shot("faturas-dark", night = true) { FaturasScreen(ScreenState(invoices), {}, {}) }

    @Test fun faturasLight() = shot("faturas-light", night = false) { FaturasScreen(ScreenState(invoices), {}, {}) }

    /** The whole page: the top, the balance's line, what came of the month and where it went. */
    @Test fun mesDark() = shot("mes-dark", night = true, tall = 3000) { MesScreen(ScreenState(months), Fakes.history, onSimular = {}) {} }

    @Test fun mesLight() = shot("mes-light", night = false, tall = 3000) { MesScreen(ScreenState(months), Fakes.history, onSimular = {}) {} }

    /** Before the first reading: the top in place, neutral, with the panels' shapes. */
    @Test fun mesCarregando() = shot("mes-carregando-dark", night = true) { MesScreen(ScreenState(loading = true), null, onSimular = {}) {} }

    /** A closed month: how it ended, its year inside the top, and what it achieved. */
    @Test fun mesFechado() = shot("mes-fechado-light", night = false, tall = 1700) {
        MesScreen(ScreenState(months.copy(current = "2025-09"))) {}
    }

    /** A month ahead: only what the sheet has, said as such. */
    @Test fun mesAFrente() = shot("mes-a-frente-dark", night = true, tall = 1700) {
        MesScreen(ScreenState(months), Fakes.history, open = dev.johnlaff.neko.ui.MonthAsk("2026-11"), onSimular = {}) {}
    }

    /** The balance ends below zero, and nothing is kept yet: the red top, the reserve's way in. */
    @Test fun mesNegativo() = shot("mes-negativo-light", night = false, tall = 2400) {
        val by = 1_600_000L
        val s = months.steps!!
        MesScreen(
            ScreenState(
                months.copy(
                    reserve = months.reserve!!.copy(kept = 0, coveredTenths = 0),
                    steps = s.copy(reached = 0, next = s.steps.first(), missing = s.steps.first().amount),
                    months = months.months.map { m ->
                        if (m.key != "2026-11") m
                        else m.copy(
                            startBalance = m.startBalance - by, endSheet = m.endSheet - by,
                            days = m.days.map { it.copy(balance = it.balance - by) },
                            state = dev.johnlaff.neko.data.MonthState("negative", 12),
                        )
                    },
                ),
            ),
            Fakes.history, open = dev.johnlaff.neko.ui.MonthAsk("2026-11"), onSimular = {},
        ) {}
    }

    /** A day ahead read on the line: its balance over it and what moves it under it. */
    @Test fun mesDiaAFrente() = shot(
        "mes-dia-a-frente-dark", night = true, tall = 1700,
        then = {
            compose.onNode(androidx.compose.ui.test.hasContentDescription("Saldo de cada dia de outubro"))
                .performSemanticsAction(androidx.compose.ui.semantics.SemanticsActions.SetProgress) { it(12f) }
        },
    ) { MesScreen(ScreenState(months), Fakes.history, onSimular = {}) {} }

    @Test fun mesExtrato() = shot("mes-extrato-light", night = false, tall = 3000, then = {
        compose.onNodeWithText("Ver extrato").performClick()
    }) { MesScreen(ScreenState(months), Fakes.history, onSimular = {}) {} }

    /** Values hidden: dots in the top, on the line and in every row. */
    @Test fun mesValoresEscondidos() {
        dev.johnlaff.neko.ui.Format.hidden = true
        try {
            shot("mes-valores-escondidos-dark", night = true, tall = 3000) { MesScreen(ScreenState(months), Fakes.history, onSimular = {}) {} }
        } finally {
            dev.johnlaff.neko.ui.Format.hidden = false
        }
    }

    /** The top scrolled away: one line with the balance and the month. */
    @Test fun mesFaixa() = shot("mes-faixa-light", night = false, scrollTo = "Para onde foi") {
        MesScreen(ScreenState(months), Fakes.history, onSimular = {}) {}
    }

    /** On the way, "Como funciona" opened: the goals, the cost of living and the method's rule. */
    @Test fun mesReserva() = shot("mes-reserva-dark", night = true, tap = "Como funciona") {
        dev.johnlaff.neko.ui.ReservePanel(months.reserve!!, months.steps!!, months.years.lastOrNull())
    }

    /** Nothing kept yet: the first goal and where the panel reads what is kept. */
    @Test fun mesReservaVazia() = shot("mes-reserva-vazia-light", night = false) {
        val s = months.steps!!
        val first = s.steps.first()
        dev.johnlaff.neko.ui.ReservePanel(
            months.reserve!!.copy(kept = 0, coveredTenths = 0),
            s.copy(reached = 0, next = first, missing = first.amount),
            null,
        )
    }

    /** Past the method's 6 months: the last goal, and what is still missing to it. */
    @Test fun mesReservaSeis() = shot("mes-reserva-seis-light", night = false) {
        val s = months.steps!!
        val six = s.steps[s.steps.size - 2]
        val twelve = s.steps.last()
        dev.johnlaff.neko.ui.ReservePanel(
            months.reserve!!.copy(kept = six.amount),
            s.copy(reached = s.steps.size - 1, next = twelve, missing = twelve.amount - six.amount),
            null,
        )
    }

    /** "Como funciona" takes a touch near its top edge too. */
    @Test fun reservaToggleTop() {
        org.robolectric.RuntimeEnvironment.setQualifiers("+notnight")
        compose.setContent {
            NekoTheme { dev.johnlaff.neko.ui.ReservePanel(months.reserve!!, months.steps!!, null) }
        }
        compose.onNodeWithText(dev.johnlaff.neko.ui.Learn.RESERVE_MORE)
            .performTouchInput { click(androidx.compose.ui.geometry.Offset(centerX, 2f)) }
        compose.onNodeWithText(dev.johnlaff.neko.ui.Learn.RESERVE_RULE).assertExists()
    }

    /** A destination of "Para onde foi" opened: its last six months. */
    @Test fun mesDestino() = shot("mes-destino-light", night = false) {
        dev.johnlaff.neko.ui.Trend(months.months.first { it.key == "2025-09" }.outflows.first().trend)
    }

    /** Opened, before any what-if: the sheet as it is, or with the pace the owner uses. */
    @Test fun simularDark() = shot("simular-dark", night = true, tall = 1500) {
        SimularScreen(
            Fakes.askScenarios, {},
            start = Fakes.scenario.copy(
                effect = null, effects = emptyList(), full = emptyList(),
                saving = Saving("2026-10-05", 5_600_00, 6_100_00, "2026-12-31", 510_48),
            ),
        )
    }

    /** Two what-ifs in the answer: what they take, their rows, and the months the bills fill. */
    @Test fun simularLight() = shot("simular-light", night = false, tall = 1700) {
        SimularScreen(Fakes.askScenarios, {}, start = Fakes.scenario, startRows = Fakes.scenarioRows)
    }

    /** Scrolled down to the chart: the answer stays in one line under the bar. */
    @Test fun simularPeekDark() = shot("simular-peek-dark", night = true, scrollTo = "Mês a mês") {
        SimularScreen(Fakes.askScenarios, {}, start = Fakes.scenario, startRows = Fakes.scenarioRows)
    }

    @Test fun simularMesesDark() = shot("simular-meses-dark", night = true, scrollTo = "Mês a mês", tap = "Mês a mês") {
        SimularScreen(Fakes.askScenarios, {}, start = Fakes.scenario, startRows = Fakes.scenarioRows)
    }

    /** The purchase in its sheet: how it is paid, and what it does right under. */
    @Test fun simularCompraDark() = shot("simular-compra-dark", night = true, screen = true) {
        SimularScreen(Fakes.askScenarios, {}, start = Fakes.purchase, startRows = Fakes.scenarioRows.take(1), startOpen = 0)
    }

    @Test fun simularCompraLight() = shot("simular-compra-light", night = false, screen = true) {
        SimularScreen(Fakes.askScenarios, {}, start = Fakes.purchase, startRows = Fakes.scenarioRows.take(1), startOpen = 0)
    }

    /** Two what-ifs at once, one mistyped, stacked in the same sheet. */
    @Test fun simularVariasLight() = shot("simular-varias-light", night = false, screen = true, tall = 1700) {
        val (compra, saida) = Fakes.scenarioRows
        SimularScreen(Fakes.askScenarios, {}, start = Fakes.purchase, startRows = listOf(saida.copy(typed = "1,500.50"), compra), startOpen = 1)
    }

    /** A change that takes the balance below zero: when, how deep, and the way to undo it. */
    @Test fun simularNegativoDark() = shot("simular-negativo-dark", night = true, tall = 1500) {
        val by = 5_000_000L
        val s = Fakes.scenario
        val low = s.lowest!!.copy(balance = s.lowest.balance - by)
        SimularScreen(
            Fakes.askScenarios, {},
            start = s.copy(
                days = s.days.map { if (it.date < "2026-10-20") it else it.copy(sim = it.sim - by) },
                months = s.months.map { it.copy(endSim = it.endSim - by) },
                lowest = low, firstNegative = low.copy(date = "2026-10-20"), saving = null,
                effect = dev.johnlaff.neko.data.ScenarioEffect(-by, -by), effects = s.effects.takeLast(1),
            ),
            startRows = listOf(dev.johnlaff.neko.ui.SimRow(0, "saida", "50.000,00", 1, "20/10/2026")),
        )
    }

    /** The list and each of its pages (specs/002-telas), Hoje's ceiling chosen and two people to split with. */
    private val set = ajustes.copy(
        settings = ajustes.settings.copy(cycleBudget = 300_000, dailyForecast = null, reviewed = listOf("a", "b", "c")),
        previsto = ajustes.previsto?.copy(on = false),
        cards = ajustes.cards.mapIndexed { i, c -> c.copy(closingEstimated = i > 0) },
        people = listOf(PersonSetting("Bia", "rose", "5511987654321", listOf("Cartão Verde"), splits = 2, named = true), PersonSetting("Davi", "olive")),
        phone = listOf(PhoneTrust("Bradesco", judged = 3, matched = 3), PhoneTrust("Inter")),
    )

    private fun ajustesPage(page: String, night: Boolean, name: String = page, tall: Int? = null, tap: String? = null, v: AjustesView = set, screen: Boolean = false) =
        shot("ajustes-$name-${if (night) "dark" else "light"}", night, tall = tall, tap = tap, screen = screen) { Fakes.Ajustes(v, page) }

    @Test fun ajustesDark() = ajustesPage("", night = true, name = "lista", tall = 1500)
    @Test fun ajustesLight() = ajustesPage("", night = false, name = "lista", tall = 1500)
    @Test fun ajustesHojeDark() = ajustesPage("hoje", night = true)
    @Test fun ajustesHojePrevistoLight() = ajustesPage("hoje", night = false, name = "hoje-previsto", v = ajustes)
    @Test fun ajustesTetoDark() = ajustesPage("hoje", night = true, name = "teto", tap = "Trocar o teto", screen = true)
    @Test fun ajustesPlanilhaDark() = ajustesPage("planilha", night = true, v = ajustes)
    @Test fun ajustesPrevistoLight() = ajustesPage("planilha", night = false, name = "previsto", tap = "Diário previsto", screen = true)
    @Test fun ajustesCartoesDark() = ajustesPage("cartoes", night = true)
    @Test fun ajustesBancosLight() = ajustesPage("bancos", night = false)
    @Test fun ajustesBancosDark() = ajustesPage("bancos", night = true, name = "bancos-desconectar", tap = "Desconectar o Banco Azul")
    @Test fun ajustesLigarDark() = ajustesPage("bancos", night = true, name = "ligar", tap = "Ligar outro banco", screen = true)
    @Test fun ajustesAvisosDark() = ajustesPage("avisos", night = true)
    @Test fun ajustesSegurancaDark() = ajustesPage("seguranca", night = true)
    @Test fun ajustesUsoLight() = ajustesPage("uso", night = false, tall = 1100)
    @Test fun ajustesAjudaDark() = ajustesPage("ajuda", night = true, tall = 1100)
    @Test fun ajustesMiaDark() = ajustesPage("mia", night = true)
    @Test fun ajustesVoceDark() = ajustesPage("voce", night = true)
    @Test fun ajustesPessoaDark() = ajustesPage("pessoa:Bia", night = true, name = "pessoa")
    @Test fun ajustesPessoaNovaLight() = ajustesPage("pessoa", night = false, name = "pessoa-nova")

    @Test fun previstoHojeLight() = shot("previsto-hoje-light", night = false, scrollTo = "Diário previsto · a cada 3 meses") {
        HojeScreen(TodayState(view), {}, {}, launcher = Fakes.launcher)
    }

    /** The month past its Diário previsto: the bar's second part is what went past it. */
    @Test fun diarioPassouHojeDark() = shot("diario-passou-hoje-dark", night = true) {
        val cs = view.canSpend!!
        val spent = cs.budget + 5_500
        val past = cs.copy(pace = "over", accumulated = spent, left = 0, overBy = 5_500, paceGap = cs.paceExpected - spent, usedPercent = 101, perDay = 0)
        HojeScreen(TodayState(view.copy(canSpend = past, previsto = null)), {}, {}, launcher = Fakes.launcher)
    }

    /** The usual card's cycle on its pace: when it closes and which bill it goes to, a tap to Faturas. */
    @Test fun cicloHojeLight() = shot("ciclo-hoje-light", night = false) {
        HojeScreen(TodayState(view.copy(canSpend = cycle.copy(card = "Nubank"), previsto = null)), {}, {}, launcher = Fakes.launcher)
    }

    /** The open bill past its plan: what goes past from here lands on that bill. */
    @Test fun cicloHojeDark() = shot("ciclo-hoje-dark", night = true) {
        val spent = cycle.budget + 30_000
        val past = cycle.copy(pace = "over", accumulated = spent, left = 0, overBy = 30_000, paceGap = cycle.paceExpected - spent, usedPercent = 110)
        HojeScreen(TodayState(view.copy(canSpend = past, previsto = null)), {}, {}, launcher = Fakes.launcher)
    }

    /** Past the month's ceiling: by how much, and what it adds up. */
    @Test fun tetoPassouHojeDark() = shot("teto-passou-hoje-dark", night = true) {
        val past = ceiling.copy(pace = "over", accumulated = 290_000, bills = 230_000, pix = 60_000, left = 0, overBy = 40_000, used = 100, usedPercent = 116)
        HojeScreen(TodayState(view.copy(canSpend = past, previsto = null)), {}, {}, launcher = Fakes.launcher)
    }

    /** Most of the month's ceiling used: the top turns amber from 75%. */
    @Test fun teto75HojeDark() = shot("teto-75-hoje-dark", night = true) {
        val most = ceiling.copy(accumulated = 200_000, bills = 150_000, pix = 50_000, left = 50_000, used = 75, usedPercent = 80)
        HojeScreen(TodayState(view.copy(canSpend = most, previsto = null)), {}, {}, launcher = Fakes.launcher)
    }

    /** The month's ceiling: next month's bills and this month's Pix under the bar, and Mia's line in the top. */
    @Test fun tetoHojeLight() = shot("teto-hoje-light", night = false) {
        HojeScreen(TodayState(view.copy(canSpend = ceiling, previsto = null)), {}, {}, launcher = Fakes.launcher)
    }

    // No figure for the month yet (no ceiling or plan): the top in the neutral colour.
    @Test fun hojeSemTetoDark() = shot("hoje-sem-teto-dark", night = true) {
        HojeScreen(TodayState(view.copy(canSpend = null, previsto = null)), {}, {}, launcher = Fakes.launcher)
    }

    // Values hidden: dots in the figure's place, the eye crossed out, the top keeps its colour.
    @Test fun hojeEscondidoLight() {
        dev.johnlaff.neko.ui.Format.hidden = true
        try {
            shot("hoje-escondido-light", night = false) { HojeScreen(TodayState(view), {}, {}, launcher = Fakes.launcher) }
        } finally {
            dev.johnlaff.neko.ui.Format.hidden = false
        }
    }

    // Offline with the last read on screen: the head's solid dot and its words, on the top.
    @Test fun hojeSemConexaoDark() = shot("hoje-sem-conexao-dark", night = true) {
        HojeScreen(TodayState(view, error = dev.johnlaff.neko.ui.ReadError.Offline), {}, {}, launcher = Fakes.launcher)
    }

    // A read again that failed: the last reading stays, and the head says so with its dot.
    @Test fun hojeLeituraFalhouLight() = shot("hoje-leitura-falhou-light", night = false) {
        HojeScreen(TodayState(view, error = dev.johnlaff.neko.ui.ReadError.Other), {}, {}, launcher = Fakes.launcher)
    }

    // A first reading that failed: the neutral top keeps its head, the error under it.
    @Test fun hojeErroDark() = shot("hoje-erro-dark", night = true) {
        HojeScreen(TodayState(null, error = dev.johnlaff.neko.ui.ReadError.SheetStructure), {}, {}, launcher = Fakes.launcher)
    }

    @Test fun proximosDark() = shot("proximos-dark", night = true, scrollTo = "Próximos 7 dias") {
        HojeScreen(TodayState(view), {}, {}, launcher = Fakes.launcher)
    }

    // The bank's parts, scrolled to as the owner would.
    @Test fun bancoHojeLight() = shot("banco-hoje-light", night = false, scrollTo = "Para lançar") {
        HojeScreen(TodayState(view), {}, {}, launcher = Fakes.launcher)
    }

    /** Para lançar by itself: the card in front and what is around it. */
    private fun deck(
        name: String,
        night: Boolean,
        view: TodayView = this.view,
        launcher: dev.johnlaff.neko.ui.Launcher = Fakes.launcher,
        tap: String? = null,
        screen: Boolean = false,
        then: (() -> Unit)? = null,
    ) = shot(name, night, tap = tap, screen = screen, then = then) {
        Box(Modifier.padding(16.dp)) { dev.johnlaff.neko.ui.ParaLancar(view, launcher, dev.johnlaff.neko.ui.rememberLaunches()) {} }
    }

    private fun first(which: (dev.johnlaff.neko.data.QueueItem) -> Boolean) = view.copy(queue = view.queue.orEmpty().sortedByDescending(which))
    private val risen = first { it.kind == "cartao" && it.ask == null }
    private val toCheck = first { it.ask != null }

    // Para lançar: one item at a time, the count over it, launching by hand and what was answered under it.
    @Test fun filaLight() = deck("fila-light", night = false)

    // A bill that went up: how much on top, the biggest purchases, the rest in one row with its
    // sum, so what is in sight always adds up to the rise.
    @Test fun filaFaturaDark() = deck("fila-fatura-dark", night = true, risen)
    @Test fun filaFaturaAbertaLight() = deck("fila-fatura-aberta-light", night = false, risen, tap = "Mais 3 compras e um ajuste")

    // A bill whose purchases don't add up, on someone else's card: the bank's total as a question,
    // and what goes to the sheet, the bill with the payback or by itself.
    @Test fun filaNaoBateDark() = deck("fila-nao-bate-dark", night = true, toCheck)
    @Test fun filaEscolhaDark() = deck("fila-escolha-dark", night = true, toCheck, tap = "Só a fatura")

    // The same with values hidden: nothing to answer before they are seen.
    @Test fun filaNaoBateOcultaLight() {
        dev.johnlaff.neko.ui.Format.hidden = true
        try {
            deck("fila-nao-bate-oculta-light", night = false, toCheck)
        } finally {
            dev.johnlaff.neko.ui.Format.hidden = false
        }
    }

    // Outro valor takes the value the bank's app shows, and the box says what it writes.
    @Test fun filaOutroValorLight() = deck("fila-outro-valor-light", night = false, toCheck, tap = "Não, outro valor") {
        compose.onNode(hasSetTextAction()).performTextInput("1.874,30")
        compose.mainClock.advanceTimeBy(1_000)
    }

    // "1 de 6" opens the list of what's left, to go straight to one item.
    @Test fun filaIrDiretoDark() = deck("fila-ir-direto-dark", night = true, tap = "1 de 6", screen = true)

    // Today's launches and the ignored, behind one tap, each with its way back.
    @Test fun filaLancadosLight() = deck("fila-lancados-light", night = false, tap = "2 lançados hoje · 1 ignorado", screen = true)

    // What Mia proposed in a conversation, with the words it came from, and a question Neko asks about an account.
    @Test fun filaMiaDark() = deck("fila-mia-dark", night = true, view.copy(queue = listOf(Fakes.queueStates.getValue("mia"))))
    @Test fun filaReembolsosLight() = deck("fila-reembolsos-light", night = false, view.copy(queue = listOf(Fakes.queueStates.getValue("payback"))))
    @Test fun filaPerguntaLight() = deck("fila-pergunta-light", night = false, view.copy(queue = listOf(Fakes.queueStates.getValue("question"))))

    // Ajustar: the item's own value, name and day over the card.
    @Test fun filaAjustarLight() = deck("fila-ajustar-light", night = false, tap = "Ajustar", screen = true) {
        compose.mainClock.advanceTimeBy(1_000)
    }

    @Test fun saldoHojeDark() = deck("saldo-hoje-dark", night = true, view.copy(queue = emptyList()))

    // Everything answered: the day is closed, with what was answered open under it, one launch
    // behind a later one of the same day.
    private val earlier = view.launched.first().let {
        it.copy(entryId = "padaria", title = "Padaria", amount = 1280, changed = true, undoFirst = UndoFirst(it.title, it.amount))
    }
    private val closed = view.copy(queue = emptyList(), launched = view.launched.take(1) + earlier + view.launched.drop(1), saldo = view.saldo!!.let { it.copy(bank = it.sheet, diff = 0, draft = null) }, allLaunched = true)
    @Test fun diaFechadoDark() = deck("dia-fechado-dark", night = true, closed)

    // A class the sheet planned and the bank has not paid yet: nothing to launch, the line named.
    @Test fun saldoEsperandoLight() = shot("saldo-esperando-light", night = false, scrollTo = "Dia fechado") {
        val saldo = closed.saldo!!.let {
            it.copy(
                bank = it.sheet + 19_900, diff = 19_900,
                waiting = listOf(dev.johnlaff.neko.data.SaldoWaiting("2026-10-04", "saida", "Aulas de inglês", 19_900)),
            )
        }
        HojeScreen(TodayState(closed.copy(saldo = saldo)), {}, {}, launcher = Fakes.launcher)
    }

    // Reading the banks again while Neko itself is down: the longest notice of the foot, off the line above it.
    @Test fun bancosSemRespostaDark() = deck(
        "bancos-sem-resposta-dark", night = true, closed,
        object : dev.johnlaff.neko.ui.Launcher by Fakes.launcher {
            override suspend fun refreshBanks(): dev.johnlaff.neko.ui.Banks = error("no network in screenshots")
        },
        tap = "Bancos lidos às 06:00",
    )

    // A bank Meu Pluggy stopped reading: its own card says what Para lançar may be missing.
    @Test fun bancoParadoLight() = deck("banco-parado-light", night = false, view.copy(queue = view.queue.orEmpty().take(1), stalled = listOf(dev.johnlaff.neko.data.StalledBank("Nubank", "2026-10-02"))))

    @Test fun lancarDark() = shot("lancar-dark", night = true, screen = true, then = ::byHand) {
        HojeScreen(TodayState(view.copy(entryCards = listOf("Cartão Azul"))), {}, {}, launcher = Fakes.launcher, launchOpen = true)
    }

    private fun byHand() {
        compose.onAllNodes(hasSetTextAction())[0].performTextInput("12,50")
        compose.onAllNodes(hasSetTextAction())[1].performTextInput("Padaria")
        compose.mainClock.advanceTimeBy(1_000)
    }

    // Lançar com a Mia: the sentence above the fields it fills.
    @Test fun lancarMiaLight() = shot("lancar-mia-light", night = false, screen = true, then = {
        compose.onAllNodes(hasSetTextAction())[0].performTextInput("Padaria 12,50 no Pix")
        compose.onAllNodes(hasSetTextAction())[0].performImeAction()
        compose.mainClock.advanceTimeBy(1_000)
    }) {
        HojeScreen(TodayState(view.copy(entryCards = listOf("Cartão Azul"))), {}, {}, launcher = Fakes.miaLauncher, launchOpen = true)
    }

    // Mia's own screen: a conversation, and the first look with the questions she answers well.
    @Test fun miaConversaLight() = shot("mia-conversa-light", night = false) {
        MiaScreen(
            dev.johnlaff.neko.data.MiaStatus(ligada = true),
            { error("no network in screenshots") },
            MiaChat(listOf(Fakes.miaExchange)),
            androidx.compose.runtime.rememberCoroutineScope(),
            onBack = {},
            onScreen = {},
        )
    }

    @Test fun miaVaziaDark() = shot("mia-vazia-dark", night = true) {
        MiaScreen(
            dev.johnlaff.neko.data.MiaStatus(ligada = true),
            { error("no network in screenshots") },
            MiaChat(),
            androidx.compose.runtime.rememberCoroutineScope(),
            onBack = {},
            onScreen = {},
        )
    }

    /** Her screen on her agent (specs/004-mia), as the site's pictures have it (e2e/visual.spec.ts). */
    private fun mia2(
        name: String,
        night: Boolean,
        chat: dev.johnlaff.neko.ui.Mia2Chat = dev.johnlaff.neko.ui.Mia2Chat(),
        status: dev.johnlaff.neko.data.MiaStatus = Fakes.mia2On,
        tap: String? = null,
        then: (() -> Unit)? = null,
    ) {
        canDictate()
        shot("mia2-$name", night, tap = tap, then = then) {
            val item = Fakes.queueStates.getValue("mia")
            dev.johnlaff.neko.ui.Mia2Screen(
                status, Fakes.mia2Talk, chat, androidx.compose.runtime.rememberCoroutineScope(),
                onBack = {}, onScreen = {},
                queue = dev.johnlaff.neko.ui.MiaQueue(
                    TodayState(view.copy(queue = listOf(item))), reading = false, Fakes.miaLauncher, dev.johnlaff.neko.ui.rememberLaunches(), onHoje = {},
                ),
                today = "2026-10-05",
            )
        }
    }

    private val chair = "Posso comprar uma cadeira de R$ 600 em 3x?"
    private val phone = "Posso comprar um celular de R$ 1.800?"
    private val december = "Quanto vem nas faturas de dezembro?"
    private val vouchers = "Quanto tenho nos vales e na Livelo?"
    private val sixMonths = "Como foram meus últimos 6 meses?"

    @Test fun mia2VaziaLight() = mia2("vazia-light", night = false)
    @Test fun mia2VaziaDark() = mia2("vazia-dark", night = true)
    @Test fun mia2AntesLight() = mia2("antes-light", night = false, status = Fakes.mia2On.copy(sobre = false))
    @Test fun mia2AntesDark() = mia2("antes-dark", night = true, status = Fakes.mia2On.copy(sobre = false))

    // "Posso comprar?": the verdict in bold first, her reason and her board.
    @Test fun mia2ApertaLight() = mia2("aperta-light", night = false, Fakes.mia2Answer("aperta", chair))
    @Test fun mia2ApertaDark() = mia2("aperta-dark", night = true, Fakes.mia2Answer("aperta", chair))
    @Test fun mia2NaoCabeDark() = mia2("nao-cabe-dark", night = true, Fakes.mia2NaoCabe())

    @Test fun mia2GraficoLight() = mia2("grafico-light", night = false, Fakes.mia2Answer("grafico", sixMonths))
    @Test fun mia2GraficoDark() = mia2("grafico-dark", night = true, Fakes.mia2Answer("grafico", sixMonths))
    // A long question, whole in the field before it goes.
    @Test fun mia2PerguntaLongaLight() = mia2("pergunta-longa-light", night = false, dev.johnlaff.neko.ui.Mia2Chat().apply { typed = "Posso comprar uma geladeira de R$ 3.000 no Pix ou em 5x no cartão, sem passar do teto?" })
    @Test fun mia2TabelaLight() = mia2("tabela-light", night = false, Fakes.mia2Answer("grafico", sixMonths), tap = "Ver em tabela")

    // Two questions, the last with two lines on its chart; typed and ready, Enviar reads in its ink.
    @Test fun mia2ConversaDark() = mia2("conversa-dark", night = true, Fakes.mia2Chat())
    @Test fun mia2ResumoDark() = mia2("resumo-dark", night = true, Fakes.mia2Resumo().apply { typed = "E a fatura de dezembro?" })

    // What she read, open, and what was not good about it.
    @Test fun mia2LeuLight() = mia2("leu-light", night = false, Fakes.mia2Answer("leu", december), tap = "Leu Faturas, Parcelas e Bancos") {
        compose.onNode(hasContentDescription("Não gostei")).performClick()
    }

    // The vouchers and the points: beside the sheet's money, never in it.
    @Test fun mia2ValesLight() = mia2("vales-light", night = false, Fakes.mia2Answer("vales", vouchers), tap = "Leu Alelo e Pontos Livelo")
    @Test fun mia2ValesEscondidosDark() {
        dev.johnlaff.neko.ui.Format.hidden = true
        try {
            mia2("vales-escondidos-dark", night = true, Fakes.mia2Answer("vales", vouchers))
        } finally {
            dev.johnlaff.neko.ui.Format.hidden = false
        }
    }

    @Test fun mia2EscolhaLight() = mia2("escolha-light", night = false, Fakes.mia2Answer("escolha", phone), tap = "6x")
    @Test fun mia2EscolhaDark() = mia2("escolha-dark", night = true, Fakes.mia2Answer("escolha", phone), tap = "6x")
    @Test fun mia2LancarLight() = mia2("lancar-light", night = false, Fakes.mia2Answer("lancar", "Paguei R$ 18 na padaria no Pix, lança aí"))
    @Test fun mia2LancarDark() = mia2("lancar-dark", night = true, Fakes.mia2Answer("lancar", "Paguei R$ 18 na padaria no Pix, lança aí"))
    @Test fun mia2PensandoDark() = mia2("pensando-dark", night = true, Fakes.mia2Answer("pensando", "E dezembro?"))
    @Test fun mia2FalhouLight() = mia2("falhou-light", night = false, Fakes.mia2Answer("falhou", december))

    @Test fun mia2ParouLight() = mia2(
        "parou-light", night = false,
        dev.johnlaff.neko.ui.Mia2Chat().apply {
            val half = dev.johnlaff.neko.ui.Mia2Texto("m1", "Ainda cabem **R$ 1.240,60** no teto até o dia 26, uns R$ 88 por di", null)
            turns = listOf(dev.johnlaff.neko.ui.Mia2Turno(1, "Quanto ainda cabe este mês?", listOf(half), "parou"))
        },
    )

    // Her routines: what she left by herself, where a question would be, ready to go on from.
    @Test fun mia2FechamentoLight() = mia2("fechamento-light", night = false, dev.johnlaff.neko.ui.Mia2Chat().apply { takeRoutine(Fakes.mia2Telas.routine) })
    @Test fun mia2SemanaDark() = mia2("semana-dark", night = true, Fakes.mia2Rotina())

    @Test fun mia2ValoresEscondidosLight() {
        dev.johnlaff.neko.ui.Format.hidden = true
        try {
            mia2("valores-escondidos-light", night = false, dev.johnlaff.neko.ui.Mia2Chat().apply { takeRoutine(Fakes.mia2Telas.routine) })
        } finally {
            dev.johnlaff.neko.ui.Format.hidden = false
        }
    }

    // A purchase started from its chip, and a picture waiting for the question that goes with it.
    @Test fun mia2ComprarLight() = mia2("comprar-light", night = false, dev.johnlaff.neko.ui.Mia2Chat().apply { typed = "Posso comprar " })
    @Test fun mia2FotoLight() = mia2(
        "foto-light", night = false,
        dev.johnlaff.neko.ui.Mia2Chat().apply {
            photo = java.util.Base64.getEncoder().encodeToString(File("../../neko/public/icon-512.png").readBytes())
        },
    )

    @Test fun miaConversasLight() = shot("mia-conversas-light", night = false) { Talks() }
    @Test fun miaConversasDark() = shot("mia-conversas-dark", night = true) { Talks() }
    @Test fun miaConversasApagarLight() = shot("mia-conversas-apagar-light", night = false, tap = "Apagar todas as conversas") { Talks() }
    @Test fun miaConversaAoLadoDark() = shot("mia-conversa-ao-lado-dark", night = true, then = {
        compose.onNode(hasText("Resumo da semana")).performTouchInput { swipeLeft() }
        compose.waitForIdle()
    }) { Talks() }

    @androidx.compose.runtime.Composable
    private fun Talks() = dev.johnlaff.neko.ui.MiaTalks(dev.johnlaff.neko.ui.Mia2Chat(), Fakes.mia2Talk, {}, {}, today = "2026-10-05")

    @Test fun miaLembrancasLight() = shot("mia-lembrancas-light", night = false) { Memories() }
    @Test fun miaLembrancasDark() = shot("mia-lembrancas-dark", night = true) { Memories() }

    @androidx.compose.runtime.Composable
    private fun Memories() = dev.johnlaff.neko.ui.MiaMemories(dev.johnlaff.neko.ui.Mia2Chat(), Fakes.mia2Talk, {}, today = "2026-10-05")

    @Test fun miaDadosLight() = shot("mia-dados-light", night = false) { dev.johnlaff.neko.ui.MiaAbout({}) }

    // The tab bar with Mia's round button beside it, and her screen opened from it.
    @Test fun miaTopoDark() = shot("mia-topo-dark", night = true) {
        androidx.compose.runtime.CompositionLocalProvider(dev.johnlaff.neko.ui.LocalMia provides Fakes.miaEntry) {
            Box(Modifier.fillMaxSize()) {
                FaturasScreen(ScreenState(invoices), {}, {})
                dev.johnlaff.neko.ui.Dock(dev.johnlaff.neko.ui.Tab.Faturas, {}, Modifier.align(androidx.compose.ui.Alignment.BottomCenter))
            }
        }
    }

    @Test fun miaFaturasLight() = shot("mia-faturas-light", night = false) {
        MiaScreen(
            dev.johnlaff.neko.data.MiaStatus(ligada = true),
            { error("no network in screenshots") },
            MiaChat(),
            androidx.compose.runtime.rememberCoroutineScope(),
            onBack = {},
            onScreen = {},
            topic = "faturas",
        )
    }

    /** A month whose bill the bank disagrees with: the way to fix it, under the cards. */
    @Test fun bancoFaturasDark() = shot("banco-faturas-dark", night = true) {
        val v = bankedInvoices
        FaturasScreen(
            ScreenState(
                v.copy(
                    current = "2026-11",
                    months = v.months.map { m ->
                        if (m.key != "2026-11") m
                        else m.copy(cards = m.cards.map { c -> c.copy(bank = c.bank?.copy(disagrees = c.card == "Nubank", gap = 45_00)) })
                    },
                ),
            ),
            {}, {},
        )
    }

    /** Where to buy today, longest to pay first. */
    @Test fun comprarHojeLight() = shot("comprar-hoje-light", night = false, scrollTo = "Comprar hoje", tap = "Comprar hoje", screen = true) {
        val groups = listOf(
            BuyGroup(listOf("Nubank"), 36, "2026-11-12", "2026-11-06", true),
            BuyGroup(listOf("Itaú", "Bradesco"), 7, "2026-10-12", "2026-10-05", false),
        )
        FaturasScreen(ScreenState(bankedInvoices.copy(buyToday = groups)), {}, {})
    }

    /** Assinaturas: what they take a month, the one that charged after the mark, what asks for a look first. */
    @Test fun assinaturasDark() = shot("assinaturas-dark", night = true) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "assinaturas")
    }

    /** Its foot: the way to review them, what the marked ones take off and what was cancelled. */
    @Test fun assinaturasFimLight() = shot("assinaturas-fim-light", night = false, scrollTo = "Revisar 5 assinaturas") {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "assinaturas")
    }

    /** A subscription's sheet: what it costs, its last charges, keep or cancel, split it. */
    @Test fun assinaturaLight() = shot("assinatura-light", night = false, tap = "Assistente Virtual", screen = true) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "assinaturas")
    }

    /** Revisar: one subscription at a time, Manter or Vou cancelar. */
    @Test fun revisarDark() = shot("revisar-dark", night = true) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "revisar")
    }

    /** The review's end, the five without a decision marked to cancel. */
    @Test fun revisadoLight() = shot("revisado-light", night = false, tap = "Vou cancelar", taps = 5) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "revisar")
    }

    /** A card's page: what the sheet and the bank have, whose part is whose, and the bank's purchases. */
    @Test fun cartaoDark() = shot("cartao-dark", night = true) {
        FaturasScreen(ScreenState(bankedInvoices), {}, {}, startMonth = "2026-11", startPage = "cartao:Nubank")
    }

    /** A card with no bank the app knows, in the neutral colours, with its name. */
    @Test fun cartaoComprasLight() = shot("cartao-compras-light", night = false) {
        FaturasScreen(ScreenState(invoices), {}, {}, startMonth = "2026-11", startPage = "cartao:Cartão Azul")
    }

    /** "De quem é?" over a parcel split in half with Bia. */
    @Test fun deQuemEDark() = shot("de-quem-e-dark", night = true, scrollTo = "Compras no banco", tap = "Loja de Móveis", screen = true) {
        FaturasScreen(ScreenState(bankedInvoices), {}, {}, startMonth = "2026-11", startPage = "cartao:Nubank")
    }

    /** A person's page: their month, the parcels to come, the message to send and when it enters. */
    @Test fun pessoaLight() = shot("pessoa-light", night = false) {
        FaturasScreen(ScreenState(bankedInvoices), {}, {}, startMonth = "2026-11", startPage = "pessoa:Bia")
    }

    @Test fun pessoaDark() = shot("pessoa-dark", night = true) {
        FaturasScreen(ScreenState(bankedInvoices), {}, {}, startMonth = "2026-11", startPage = "pessoa:Bia")
    }

    /** Parcelas: the month's weight, what comes after, and when each plan ends. */
    @Test fun parcelasDark() = shot("parcelas-dark", night = true) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "parcelas")
    }

    /** Bia's side: out of the income and the ceiling, her plans month by month. */
    @Test fun parcelasBiaLight() = shot("parcelas-bia-light", night = false, tap = "De Bia · 2") {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "parcelas")
    }

    /** A plan's sheet: its timeline, what was paid and what is left, and whose it is. */
    @Test fun parcelaDark() = shot("parcela-dark", night = true, tap = "Loja de Móveis", screen = true) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "parcelas")
    }

    /** A card's Parcelas filter: their total on the bill and the way to all of them. */
    @Test fun parcelaLongaLight() = shot("parcela-longa-light", night = false, tap = "Loja de Móveis", screen = true) {
        val long = { p: dev.johnlaff.neko.data.ParcelPlan -> p.copy(installments = 18, last = "2028-02") }
        val parcels = invoices.parcels!!
        val sides = parcels.sides.map { s -> s.copy(groups = s.groups.map { g -> g.copy(plans = g.plans.map(long)) }) }
        FaturasScreen(ScreenState(invoices.copy(parcels = parcels.copy(sides = sides))), {}, {}, startPage = "parcelas")
    }

    /** The last one taken out of the list: still there to put back, and nothing to review. */
    @Test fun assinaturasVaziaDark() = shot("assinaturas-vazia-dark", night = true) {
        val subs = invoices.subscriptions!!
        val none = subs.copy(items = emptyList(), hidden = subs.items.take(1), total = 0, toCancel = 0, undecided = 0)
        FaturasScreen(ScreenState(invoices.copy(subscriptions = none)), {}, {}, startPage = "assinaturas")
    }

    /** Pontos Livelo: the balance on its card, and what moved it month by month. */
    @Test fun pontosDark() = shot("pontos-dark", night = true, tall = 1560) { FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos") }

    @Test fun pontosLight() = shot("pontos-light", night = false, tall = 1560) { FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos") }

    /** An older month open under its line. */
    @Test fun pontosMesAbertoDark() = shot("pontos-mes-aberto-dark", night = true, tall = 1760, tap = "Junho") {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos")
    }

    /** What expires in the year ahead, with the days of one month open. */
    @Test fun pontosAVencerDark() = shot("pontos-a-vencer-dark", night = true, tall = 1000, tap = "Vencem em janeiro", screen = true, then = openFebruary) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos")
    }

    @Test fun pontosAVencerLight() = shot("pontos-a-vencer-light", night = false, tall = 1000, tap = "Vencem em janeiro", screen = true, then = openFebruary) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos")
    }

    // The sheet's, the last one: Fevereiro is an older month of the page too.
    private val openFebruary: () -> Unit = { compose.onNode(hasText("Fevereiro") and hasText("3 datas, de 2 a 14")).performClick() }

    /** What a phone that read no list knows: the sum of the year and its first day. */
    @Test fun pontosSomaLight() = shot("pontos-soma-light", night = false, tall = 1000) {
        val sum = PointsExpiry(14_799, "Vencem a partir de 31 jan", "Soma de 12 meses · lido na Livelo em 2 out")
        FaturasScreen(ScreenState(invoices.copy(points = invoices.points!!.copy(expiry = sum))), {}, {}, startPage = "pontos")
    }

    /** What expires, before it was ever read on Livelo's page. */
    @Test fun pontosSemLeituraDark() = shot("pontos-sem-leitura-dark", night = true, tall = 1000) {
        FaturasScreen(ScreenState(invoices.copy(points = invoices.points!!.copy(expiry = null))), {}, {}, startPage = "pontos")
    }

    /** Points about to expire: the amber clock and the days left, and Faturas with them in the balance's place. */
    @Test fun pontosVencendoLight() = shot("pontos-vencendo-light", night = false, tall = 1000) { FaturasScreen(ScreenState(expiring), {}, {}, startPage = "pontos") }

    @Test fun faturasVencendoDark() = shot("faturas-vencendo-dark", night = true, tall = 1300) { FaturasScreen(ScreenState(expiring), {}, {}) }

    private val expiring = invoices.copy(
        points = invoices.points!!.copy(
            expiry = invoices.points!!.expiry!!.copy(title = "Vencem em 31 out", note = "Faltam 26 dias · lido em 2 out", soon = true, from = "em 31 out"),
        ),
    )

    /** Ver na Livelo: Livelo's own page in the middle, then what the app says once the owner is in. */
    @Test fun liveloEntrarDark() = shot("livelo-entrar-dark", night = true) { Livelo(SiteStep.SignIn) }

    @Test fun liveloEntrarLight() = shot("livelo-entrar-light", night = false) { Livelo(SiteStep.SignIn) }

    @Test fun liveloAbrindoDark() = shot("livelo-abrindo-dark", night = true) { Livelo(SiteStep.Opening) }

    @Test fun liveloLendoDark() = shot("livelo-lendo-dark", night = true) { Livelo(SiteStep.Reading) }

    @Test fun liveloLendoLight() = shot("livelo-lendo-light", night = false) { Livelo(SiteStep.Reading) }

    @Test fun liveloFalhouDark() = shot("livelo-falhou-dark", night = true) { Livelo(SiteStep.Unread) }

    @Test fun liveloNaoAbriuLight() = shot("livelo-nao-abriu-light", night = false) { Livelo(SiteStep.Unopened) }

    @Test fun liveloNaoGuardouLight() = shot("livelo-nao-guardou-light", night = false) { Livelo(SiteStep.Unsaved) }

    @Composable
    private fun Livelo(step: SiteStep) = LiveloPage(step, if (step == SiteStep.Opening) "www.livelo.com.br" else "acesso.livelo.com.br", {}, {}) {
        Text("Aqui fica a página de login da Livelo.", Modifier.padding(24.dp), color = Color.DarkGray)
    }

    /** Alelo: the two cards, the next benefit and the statement. */
    @Test fun aleloDark() = shot("alelo-dark", night = true, tall = 1300) { FaturasScreen(ScreenState(invoices), {}, {}, startPage = "alelo") }

    @Test fun aleloLight() = shot("alelo-light", night = false, tall = 1300) { FaturasScreen(ScreenState(invoices), {}, {}, startPage = "alelo") }

    @Test fun aleloRefeicaoDark() = shot("alelo-refeicao-dark", night = true, then = {
        compose.onNode(hasText("Refeição") and isSelectable()).performClick()
    }) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "alelo")
    }

    @Test fun aleloSemLeituraDark() = shot("alelo-sem-leitura-dark", night = true) {
        FaturasScreen(ScreenState(invoices.copy(vouchers = VouchersView())), {}, {}, startPage = "alelo")
    }

    /** The day Alelo expected went by, and a card whose next benefit has no day yet. */
    @Test fun aleloVencidaLight() = shot("alelo-vencida-light", night = false) {
        val late = listOf(
            VoucherBenefit("Refeição: era previsto para 30 set", "Leia de novo para ver se já caiu", late = true),
            VoucherBenefit("Alimentação: próximo ainda sem data", "Esperando a Alelo informar · último em 30 ago"),
        )
        // Nothing after the day it was read.
        val (september, august) = invoices.vouchers!!.months.drop(1)
        val before = september.copy(
            sums = september.sums.copy(tudo = VoucherSums(0, 178_95)),
            rows = september.rows.filterNot { it.day == "30 set" || it.day == "29 set" },
        )
        val old = invoices.vouchers!!.copy(source = "Lido na Alelo em 28 set, 19:05", late = "lido em 28 set", benefits = late, daily = emptyList(), months = listOf(before, august))
        FaturasScreen(ScreenState(invoices.copy(vouchers = old)), {}, {}, startPage = "alelo")
    }

    @Test fun aleloEscondidosDark() {
        dev.johnlaff.neko.ui.Format.hidden = true
        try {
            shot("alelo-escondidos-dark", night = true) { FaturasScreen(ScreenState(invoices), {}, {}, startPage = "alelo") }
        } finally {
            dev.johnlaff.neko.ui.Format.hidden = false
        }
    }

    /** Ver na Alelo: Alelo's own page in the middle, then what the app says once the owner is in. */
    @Test fun aleloEntrarDark() = shot("alelo-entrar-dark", night = true) { Alelo(SiteStep.SignIn) }

    @Test fun aleloLendoDark() = shot("alelo-lendo-dark", night = true) { Alelo(SiteStep.Reading) }

    @Test fun aleloLendoLight() = shot("alelo-lendo-light", night = false) { Alelo(SiteStep.Reading) }

    @Test fun aleloFalhouDark() = shot("alelo-falhou-dark", night = true) { Alelo(SiteStep.Unread) }

    @Test fun aleloDetalhesLight() = shot("alelo-detalhes-light", night = false, tap = "Copiar detalhes do erro") { Alelo(SiteStep.Unread) }

    @Composable
    private fun Alelo(step: SiteStep) = AleloPage(step, "login.alelo.com.br", "Lido na Alelo em 28 set, 19:05", {}, {}, {}) {
        Text("Aqui fica a página de login da Alelo.", Modifier.padding(24.dp), color = Color.DarkGray)
    }

    /** One partner's month: each credit it gave. */
    @Test fun pontosCorridasDark() = shot("pontos-corridas-dark", night = true, tap = "3 viagens, até 5 out", screen = true) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos")
    }

    /** What Livelo changed with no e-mail about it, and points that came back from an exchange. */
    @Test fun pontosAjusteLight() = shot("pontos-ajuste-light", night = false, tall = 1100) {
        val points = invoices.points!!
        val now = points.months.first()
        val more = listOf(
            PointsRow("ajuste", "Ajuste da Livelo", "5 out · saiu sem e-mail", -10),
            PointsRow("troca", "Pontos devolvidos", "2 out · PagStix", 2_000),
        )
        val month = now.copy(entered = now.entered + 2_000, left = 10, rows = more + now.rows)
        val none = PointsExpiry(0, "Nenhum ponto a vencer", "Em 12 meses · lido na Livelo hoje")
        val changed = points.copy(balance = points.balance + 1_990, source = "Conferido na Livelo hoje, 08:20", expiry = none, months = listOf(month) + points.months.drop(1))
        FaturasScreen(ScreenState(invoices.copy(points = changed)), {}, {}, startPage = "pontos")
    }

    /** The points hide with the amounts, on the card and in each row. */
    @Test fun pontosEscondidosDark() {
        dev.johnlaff.neko.ui.Format.hidden = true
        try {
            shot("pontos-escondidos-dark", night = true, tall = 1000) { FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos") }
        } finally {
            dev.johnlaff.neko.ui.Format.hidden = false
        }
    }

    @Test fun cartaoParcelasLight() = shot("cartao-parcelas-light", night = false, scrollTo = "Compras no banco", tap = "Parcelas") {
        FaturasScreen(ScreenState(bankedInvoices), {}, {}, startMonth = "2026-11", startPage = "cartao:Nubank")
    }

    @Test fun loadingDark() = shot("carregando-dark", night = true) { HojeScreen(TodayState(loading = true), {}, {}, launcher = Fakes.launcher, now = view.today) }

    @Test fun lockLight() = shot("lock-light", night = false) { LockScreen {} }
    @Test fun lockDark() = shot("lock-dark", night = true) { LockScreen {} }

    @Test fun loginDark() = shot("login-dark", night = true) { LoginScreen {} }
    @Test fun loginLight() = shot("login-light", night = false) { LoginScreen {} }

    // The phone has no key yet: said over the button, with what to do.
    @Test fun loginErroDark() = shot("login-erro-dark", night = true) {
        LoginContent(busy = false, "Nenhuma chave de acesso do Neko neste aparelho. Crie uma no site com o convite e volte aqui.") {}
    }

    private fun shot(
        name: String,
        night: Boolean,
        scrollTo: String? = null,
        /** A text to tap before the picture, to show what it opens. */
        tap: String? = null,
        taps: Int = 1,
        /** The whole screen with its windows, for what opens over it (a sheet). */
        screen: Boolean = false,
        /** A taller phone, to show a whole page at once. */
        tall: Int? = null,
        /** What to do before the picture, after `tap`: text to type, time to pass. */
        then: (() -> Unit)? = null,
        content: @androidx.compose.runtime.Composable () -> Unit,
    ) {
        // Each screen shows its own first-time tip, whatever the test before it showed.
        dev.johnlaff.neko.ui.Hints.reset(org.robolectric.RuntimeEnvironment.getApplication())
        org.robolectric.RuntimeEnvironment.setQualifiers("+${tall?.let { "h${it}dp-" } ?: ""}${if (night) "night" else "notnight"}")
        // The app's window paints the background; a bare composition here would be transparent.
        compose.setContent {
            NekoTheme { Box(Modifier.background(MaterialTheme.colorScheme.background)) { content() } }
        }
        // The screen's list, not a row that slides sideways inside it (Mia's suggestions).
        scrollTo?.let { compose.onNode(hasScrollToIndexAction()).performScrollToNode(hasText(it)) }
        // The first one on screen, when a name shows twice (a list and the sheet it opens).
        tap?.let { repeat(taps) { _ -> compose.onAllNodes(hasText(it) or hasContentDescription(it)).onFirst().performClick() } }
        then?.invoke()
        if (screen) {
            compose.waitForIdle()
            captureScreenRoboImage("screenshots/$name.png")
        } else compose.onRoot().captureRoboImage("screenshots/$name.png")
    }
}
