package dev.johnlaff.neko

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import com.github.takahirom.roborazzi.captureScreenRoboImage
import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.BuyGroup
import dev.johnlaff.neko.data.InvoicesView
import dev.johnlaff.neko.data.MonthsView
import dev.johnlaff.neko.data.StalledBank
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.PersonSetting
import dev.johnlaff.neko.data.PhoneTrust
import dev.johnlaff.neko.ui.FaturasScreen
import dev.johnlaff.neko.ui.HojeScreen
import dev.johnlaff.neko.ui.AleloPage
import dev.johnlaff.neko.ui.LiveloPage
import dev.johnlaff.neko.ui.SiteStep
import dev.johnlaff.neko.ui.MesScreen
import dev.johnlaff.neko.ui.ParaLancar
import dev.johnlaff.neko.ui.SimularScreen
import dev.johnlaff.neko.ui.ScreenState
import dev.johnlaff.neko.ui.Tab
import dev.johnlaff.neko.ui.rememberLaunches
import java.io.File
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The invented fixtures pushed to what real sheets have (long card names, many cards, every chip)
 * on a small phone with large text, the whole list and the dock in view. Long names hid a card in
 * the first release; these prints are where that shows before a phone ever sees it.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "xxhdpi", application = android.app.Application::class)
class StressScreensTest {
    @get:Rule val compose = createComposeRule()

    private fun res(name: String) = File("src/test/resources/$name")

    private val today = readJson(res("today.json"), TodayView.serializer())

    private val invoices = readJson(res("invoices.json"), InvoicesView.serializer()).let { v ->
        v.copy(
            // Long names and every chip on the month that opens.
            months = v.months.map { m ->
                if (m.key != v.current) m
                else m.copy(
                    cards = m.cards.map { it.copy(card = it.card.replace("Cartão Azul", "Bradesco Visa Infinite Prime")) } +
                        m.cards.first().copy(card = "Banco Exemplo Grafite da Lia", amount = 79_40, others = true, reimbursed = true),
                )
            },
            buyToday = listOf(
                BuyGroup(listOf("Bradesco Visa Infinite", "Inter Black", "Mercado Pago"), 36, "2026-11-12", "2026-11-06", true),
                BuyGroup(listOf("Amazon", "Itau Personnalité"), 34, "2026-11-10", "2026-11-04", true),
                BuyGroup(listOf("Nubank Ultravioleta"), 19, "2026-10-26", "2026-10-20", false),
            ),
        )
    }

    private val months = readJson(res("months.json"), MonthsView.serializer()).let { v ->
        v.copy(
            months = v.months.map { m ->
                if (m.key != v.current) m
                else m.copy(
                    outflows = m.outflows.mapIndexed { i, o ->
                        if (i == 1) o.copy(label = "Financiamento Carro Sedã Prata 07/48", others = true) else o
                    },
                )
            },
        )
    }

    private val ajustes = readJson(res("ajustes.json"), AjustesView.serializer())

    private fun path(name: String) = "screenshots/stress/$name.png"

    @Test fun hoje() = compose.shot(path("hoje"), night = true, Device.SmallLargeText, Tab.Hoje) {
        HojeScreen(ScreenState(today), {}, {}, launcher = Fakes.launcher)
    }

    // Para lançar with every action in view, on a small phone with large text: a bill that went up,
    // someone else's bill to check, a bank that stopped over an entry of its own, and the day closed.
    private fun deck(name: String, night: Boolean, device: Device, view: TodayView) = compose.shot(path(name), night, device) {
        Box(Modifier.padding(16.dp)) { ParaLancar(view, Fakes.launcher, rememberLaunches()) {} }
    }

    private val risen = today.copy(queue = today.queue.orEmpty().sortedByDescending { it.kind == "cartao" && it.ask == null })
    private val toCheck = today.copy(queue = today.queue.orEmpty().sortedByDescending { it.ask != null })

    @Test fun filaFatura() = deck("fila-fatura", night = true, Device.SmallLargeText, risen)
    @Test fun filaNaoBate() = deck("fila-nao-bate", night = false, Device.SmallLargeText, toCheck)
    @Test fun filaNaoBateHugeText() = deck("fila-nao-bate-200", night = false, Device.HugeText, toCheck)
    @Test fun filaParado() = deck("fila-parado", night = true, Device.SmallLargeText, today.copy(stalled = listOf(StalledBank("Banco Muito Comprido do Brasil", "2026-10-02"))))
    @Test fun filaFechado() = deck("fila-fechado", night = false, Device.SmallLargeText, today.copy(queue = emptyList(), saldo = null, allLaunched = true))

    @Test fun entrar() = compose.shot(path("entrar"), night = true, Device.SmallLargeText) {
        dev.johnlaff.neko.ui.LoginContent(busy = false, error = "Sem conexão. Confere a internet e tenta de novo.", onEnter = {})
    }

    @Test fun entrarHugeText() = compose.shot(path("entrar-200"), night = false, Device.HugeText) {
        dev.johnlaff.neko.ui.LoginContent(busy = false, error = null, onEnter = {})
    }

    @Test fun entrarTablet() = compose.shot(path("entrar-tablet"), night = true, Device.Tablet) {
        dev.johnlaff.neko.ui.LoginContent(busy = false, error = null, onEnter = {})
    }

    @Test fun bloqueadoHugeText() = compose.shot(path("bloqueado-200"), night = true, Device.HugeText) {
        dev.johnlaff.neko.ui.LockScreen {}
    }

    @Test fun hojeHugeText() = compose.shot(path("hoje-200"), night = false, Device.HugeText, Tab.Hoje) {
        HojeScreen(ScreenState(today), {}, {}, launcher = Fakes.launcher)
    }

    /** Long names, everything on: what each page has to hold. */
    private val full = ajustes.copy(
        settings = ajustes.settings.copy(cycleBudget = 1_234_567, ownName = "Maria Fernanda de Albuquerque", reviewed = listOf("a", "b")),
        previsto = ajustes.previsto?.copy(on = false),
        people = listOf(PersonSetting("Maria Eduarda Cavalcanti", "rose", "5511987654321", listOf("Cartão Verde"), splits = 12, named = true), PersonSetting("Davi")),
        phone = listOf(PhoneTrust("Mercado Pago", judged = 2, matched = 1), PhoneTrust("Bradesco", judged = 4, matched = 4)),
    )

    private fun ajustesPage(page: String, device: Device, name: String = page.ifEmpty { "lista" }) =
        compose.shot(path("ajustes-$name-${if (device == Device.HugeText) "200" else if (device == Device.Tablet) "tablet" else "small"}"), night = device == Device.HugeText, device, Tab.Ajustes) {
            Fakes.Ajustes(full, page)
        }

    @Test fun ajustesHugeText() = ajustesPage("", Device.HugeText)
    @Test fun ajustesHojeHugeText() = ajustesPage("hoje", Device.HugeText)
    @Test fun ajustesPlanilhaHugeText() = ajustesPage("planilha", Device.HugeText)
    @Test fun ajustesCartoesHugeText() = ajustesPage("cartoes", Device.HugeText)
    @Test fun ajustesBancosHugeText() = ajustesPage("bancos", Device.HugeText)
    @Test fun ajustesAvisosHugeText() = ajustesPage("avisos", Device.HugeText)
    @Test fun ajustesSegurancaHugeText() = ajustesPage("seguranca", Device.HugeText)
    @Test fun ajustesPessoaHugeText() = ajustesPage("pessoa:Maria Eduarda Cavalcanti", Device.HugeText, "pessoa")
    @Test fun ajustesTablet() = ajustesPage("", Device.Tablet)
    @Test fun ajustesCartoesTablet() = ajustesPage("cartoes", Device.Tablet)
    @Test fun ajustesBancosSmall() = ajustesPage("bancos", Device.SmallLargeText)
    @Test fun ajustesPessoaSmall() = ajustesPage("pessoa:Maria Eduarda Cavalcanti", Device.SmallLargeText, "pessoa")

    @Test fun simular() = compose.shot(path("simular"), night = true, Device.SmallLargeText) {
        SimularScreen(Fakes.askScenarios, {}, start = Fakes.scenario, startRows = Fakes.scenarioRows)
    }

    @Test fun simularHugeText() = compose.shot(path("simular-200"), night = false, Device.HugeText) {
        SimularScreen(Fakes.askScenarios, {}, start = Fakes.scenario, startRows = Fakes.scenarioRows)
    }

    @Test fun faturas() = compose.shot(path("faturas"), night = true, Device.SmallLargeText, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {})
    }

    @Test fun faturasHugeText() = compose.shot(path("faturas-200"), night = false, Device.HugeText, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {})
    }

    @Test fun cartao() = compose.shot(path("cartao"), night = true, Device.SmallLargeText, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startMonth = "2026-11", startPage = "cartao:Cartão Azul")
    }

    @Test fun cartaoHugeText() = compose.shot(path("cartao-200"), night = true, Device.HugeText, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startMonth = "2026-11", startPage = "cartao:Cartão Azul")
    }

    @Test fun pessoa() = compose.shot(path("pessoa"), night = false, Device.SmallLargeText, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startMonth = "2026-11", startPage = "pessoa:Bia")
    }

    @Test fun parcelas() = compose.shot(path("parcelas"), night = true, Device.SmallLargeText, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "parcelas")
    }

    @Test fun parcelasHugeText() = compose.shot(path("parcelas-200"), night = false, Device.HugeText, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "parcelas")
    }

    @Test fun parcelasTablet() = compose.shot(path("parcelas-tablet"), night = true, Device.Tablet, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "parcelas")
    }

    @Test fun pontos() = compose.shot(path("pontos"), night = true, Device.SmallLargeText, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos")
    }

    @Test fun pontosHugeText() = compose.shot(path("pontos-200"), night = false, Device.HugeText, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos")
    }

    /** Before the first reading: the button on a small phone, and Livelo's sign-in with huge text. */
    @Test fun pontosSemLeitura() = compose.shot(path("pontos-sem-leitura"), night = false, Device.SmallLargeText, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices.copy(points = invoices.points!!.copy(expiry = null))), {}, {}, startPage = "pontos")
    }

    @Test fun liveloFalhou() = compose.shot(path("livelo-falhou-200"), night = true, Device.HugeText) {
        LiveloPage(SiteStep.Unread, "acesso.livelo.com.br", {}, {}) {}
    }

    /** The two cards beside each other while they fit, and one under the other with huge text. */
    @Test fun alelo() = compose.shot(path("alelo"), night = true, Device.SmallLargeText, Tab.Faturas) {
        FaturasScreen(ScreenState(longAlelo), {}, {}, startPage = "alelo")
    }

    @Test fun aleloHugeText() = compose.shot(path("alelo-200"), night = false, Device.HugeText, Tab.Faturas) {
        FaturasScreen(ScreenState(longAlelo), {}, {}, startPage = "alelo")
    }

    @Test fun aleloFalhou() = compose.shot(path("alelo-falhou-200"), night = true, Device.HugeText) {
        AleloPage(SiteStep.Unread, "www.meualelo.com.br", "Lido na Alelo em 28 set, 19:05", {}, {}, {}) {}
    }

    @Test fun aleloTablet() = compose.shot(path("alelo-tablet"), night = true, Device.Tablet, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "alelo")
    }

    /** A store with a long name, and thousands on a card. */
    private val longAlelo get() = invoices.copy(vouchers = invoices.vouchers!!.let { v ->
        val now = v.months.first()
        v.copy(
            cards = v.cards.map { it.copy(balance = it.balance + 12_000_00) },
            months = listOf(now.copy(rows = listOf(now.rows.first().copy(title = "Supermercado Atacadista Bela Vista do Sul", amount = -1_214_30)) + now.rows)) + v.months.drop(1),
        )
    })

    /** The sheet over that page, which is a window of its own: the whole screen is drawn. */
    @Test fun pontosAVencer() {
        compose.shot(path("pontos-a-vencer-200"), night = true, Device.HugeText) { FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos") }
        compose.onNodeWithText("Vencem em janeiro").performClick()
        compose.onNode(hasText("Fevereiro") and hasText("3 datas, de 2 a 14")).performScrollTo().performClick()
        compose.waitForIdle()
        captureScreenRoboImage(path("pontos-a-vencer-200"))
    }

    @Test fun pontosTablet() = compose.shot(path("pontos-tablet"), night = true, Device.Tablet, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos")
    }

    @Test fun assinaturas() = compose.shot(path("assinaturas"), night = false, Device.SmallLargeText, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "assinaturas")
    }

    // No tabs under a review on a phone: its answers sit there.
    @Test fun revisar() = compose.shot(path("revisar"), night = true, Device.SmallLargeText) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "revisar")
    }

    @Test fun revisarHugeText() = compose.shot(path("revisar-200"), night = false, Device.HugeText) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "revisar")
    }

    @Test fun revisarTablet() = compose.shot(path("revisar-tablet"), night = false, Device.Tablet, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startPage = "revisar")
    }

    // The sheet at 200%: the chips go to more rows and the amount keeps its line.
    @Test fun simularCompraHugeText() = compose.shot(path("simular-compra-200"), night = true, Device.HugeText) {
        dev.johnlaff.neko.ui.ChangeSheet(
            0, Fakes.scenarioRows.take(1), Fakes.purchase, { Fakes.purchase.effects.first() },
            room = true, onAdd = {}, onEdit = { _, _ -> }, onRemove = {}, onClose = {},
        )
    }

    @Test fun cartaoTablet() = compose.shot(path("cartao-tablet"), night = true, Device.Tablet, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {}, startMonth = "2026-11", startPage = "cartao:Cartão Azul")
    }

    @Test fun mes() = compose.shot(path("mes"), night = false, Device.SmallLargeText, Tab.Mes) {
        MesScreen(ScreenState(months), Fakes.history, onSimular = {}) {}
    }

    // At 200% the top's figure, its chips and the tiles keep every word whole.
    @Test fun mesHugeText() = compose.shot(path("mes-200"), night = true, Device.HugeText, Tab.Mes) {
        MesScreen(ScreenState(months), Fakes.history, onSimular = {}) {}
    }

    // A wide window: the rail level with the title and the panels in two columns, as on the site.
    @Test fun hojeTablet() = compose.shot(path("hoje-tablet"), night = true, Device.Tablet, Tab.Hoje) {
        HojeScreen(ScreenState(today), {}, {}, launcher = Fakes.launcher)
    }

    // The first reading on a wide window: the top already in place with the answer's rows, in two columns.
    @Test fun carregandoTablet() = compose.shot(path("carregando-tablet"), night = true, Device.Tablet, Tab.Hoje) {
        HojeScreen(ScreenState<TodayView>(loading = true), {}, {}, launcher = Fakes.launcher)
    }

    @Test fun faturasTablet() = compose.shot(path("faturas-tablet"), night = true, Device.Tablet, Tab.Faturas) {
        FaturasScreen(ScreenState(invoices), {}, {})
    }

    @Test fun mesTablet() = compose.shot(path("mes-tablet"), night = false, Device.Tablet, Tab.Mes) {
        MesScreen(ScreenState(months), Fakes.history, onSimular = {}) {}
    }

    @Test fun ajustesSmall() = ajustesPage("", Device.SmallLargeText)

    // Hoje with Mia on: her round button beside the tabs.
    @Test fun hojeMia() = compose.shot(path("hoje-mia"), night = false, Device.SmallLargeText, Tab.Hoje) {
        androidx.compose.runtime.CompositionLocalProvider(dev.johnlaff.neko.ui.LocalMia provides Fakes.miaEntry) {
            HojeScreen(ScreenState(today), {}, {}, launcher = Fakes.launcher)
        }
    }

    // A small phone with large text: the bar and the field must leave room for the answer.
    @Test fun miaSmall() = compose.shot(path("mia"), night = false, Device.SmallLargeText) {
        dev.johnlaff.neko.ui.MiaScreen(
            dev.johnlaff.neko.data.MiaStatus(ligada = true),
            { error("no network in screenshots") },
            dev.johnlaff.neko.ui.MiaChat(listOf(Fakes.miaExchange)),
            androidx.compose.runtime.rememberCoroutineScope(),
            onBack = {},
            onScreen = {},
        )
    }

    @Test fun miaHugeText() = compose.shot(path("mia-200"), night = true, Device.HugeText) {
        dev.johnlaff.neko.ui.MiaScreen(
            dev.johnlaff.neko.data.MiaStatus(ligada = true),
            { error("no network in screenshots") },
            dev.johnlaff.neko.ui.MiaChat(listOf(Fakes.miaExchange)),
            androidx.compose.runtime.rememberCoroutineScope(),
            onBack = {},
            onScreen = {},
        )
    }

    // Mia 2 on a small phone and at 200% text: values, chart labels and the field must fit.
    @org.junit.Before fun dictation() = canDictate()

    @Test fun mia2Small() = compose.shot(path("mia2"), night = false, Device.SmallLargeText) {
        dev.johnlaff.neko.ui.Mia2Screen(
            Fakes.mia2On,
            Fakes.mia2Talk,
            Fakes.mia2Chat(),
            androidx.compose.runtime.rememberCoroutineScope(),
            onBack = {},
            onScreen = {},
        )
    }

    // "Posso comprar?" at 200% text: the verdict, the purchase and the chips must fit.
    @Test fun mia2CompraHugeText() = compose.shot(path("mia2-compra-200"), night = false, Device.HugeText) {
        dev.johnlaff.neko.ui.Mia2Screen(
            Fakes.mia2On,
            Fakes.mia2Talk,
            Fakes.mia2Compra(),
            androidx.compose.runtime.rememberCoroutineScope(),
            onBack = {},
            onScreen = {},
        )
    }

    @Test fun mia2HugeText() = compose.shot(path("mia2-200"), night = true, Device.HugeText) {
        dev.johnlaff.neko.ui.Mia2Screen(
            Fakes.mia2On,
            Fakes.mia2Talk,
            Fakes.mia2Chat(),
            androidx.compose.runtime.rememberCoroutineScope(),
            onBack = {},
            onScreen = {},
        )
    }

    // How to pay, with the most choices of any card of hers, and the pages of what she keeps.
    @Test fun mia2EscolhaHugeText() = compose.shot(path("mia2-escolha-200"), night = false, Device.HugeText) {
        dev.johnlaff.neko.ui.Mia2Screen(
            Fakes.mia2On,
            Fakes.mia2Talk,
            Fakes.mia2Answer("escolha", "Posso comprar um celular de R$ 1.800?"),
            androidx.compose.runtime.rememberCoroutineScope(),
            onBack = {},
            onScreen = {},
        )
    }

    @Test fun miaConversasHugeText() = compose.shot(path("mia-conversas-200"), night = true, Device.HugeText) {
        dev.johnlaff.neko.ui.MiaTalks(dev.johnlaff.neko.ui.Mia2Chat(), Fakes.mia2Talk, {}, {}, today = "2026-10-05")
    }

    @Test fun miaLembrancasSmall() = compose.shot(path("mia-lembrancas"), night = false, Device.SmallLargeText) {
        dev.johnlaff.neko.ui.MiaMemories(dev.johnlaff.neko.ui.Mia2Chat(), Fakes.mia2Talk, {}, today = "2026-10-05")
    }

    @Test fun miaDadosHugeText() = compose.shot(path("mia-dados-200"), night = false, Device.HugeText) {
        dev.johnlaff.neko.ui.MiaAbout({}, onStart = {})
    }

    @Test fun mia2Tablet() = compose.shot(path("mia2-tablet"), night = true, Device.Tablet) {
        dev.johnlaff.neko.ui.Mia2Screen(
            Fakes.mia2On, Fakes.mia2Talk, Fakes.mia2Chat(), androidx.compose.runtime.rememberCoroutineScope(), onBack = {}, onScreen = {},
        )
    }
}
