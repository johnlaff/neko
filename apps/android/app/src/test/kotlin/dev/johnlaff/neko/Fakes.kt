package dev.johnlaff.neko

import dev.johnlaff.neko.data.Device
import dev.johnlaff.neko.data.HistoryPoint
import dev.johnlaff.neko.data.HistoryView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.data.BankAccount
import dev.johnlaff.neko.data.BankCard
import dev.johnlaff.neko.data.BankItem
import dev.johnlaff.neko.data.BanksView
import dev.johnlaff.neko.data.QueueItem
import dev.johnlaff.neko.data.QueueLine
import dev.johnlaff.neko.data.UsageCount
import dev.johnlaff.neko.data.UsageSummary
import dev.johnlaff.neko.ui.BanksList
import dev.johnlaff.neko.ui.DevicesList
import java.io.File
import kotlinx.serialization.json.jsonPrimitive

/** Invented answers for the reads that only add to a screen (history, devices, simulator). */
object Fakes {
    val history = HistoryView(listOf(HistoryPoint("2026-10-01", 18_200_00), HistoryPoint("2026-10-05", 18_434_04)), 234_04)

    val devices = DevicesList(
        listOf(
            Device("a", "Android", "2026-10-05T12:00:00Z", current = true),
            Device("b", "Chrome no Windows", "2026-10-04T12:00:00Z"),
            Device("c", "Safari no iPhone", "2026-09-20T12:00:00Z"),
        ),
    )

    /** A month of use, as the same invented numbers of the site's smoke test, Simular never opened. */
    val usage = UsageSummary(
        window = 30,
        days = 12,
        android = 10,
        web = 4,
        screens = listOf(
            UsageCount("hoje", "Hoje", 31),
            UsageCount("faturas", "Faturas", 6),
            UsageCount("mes", "Mês", 3),
            UsageCount("ajustes", "Ajustes", 2),
            UsageCount("mia", "Mia", 1),
        ),
        taps = listOf(
            UsageCount("lancar", "Lançar", 9),
            UsageCount("simular", "Simular", 0),
            UsageCount("calculo", "Como é calculado", 1),
            UsageCount("ler", "Ler a planilha de novo", 4),
        ),
        notices = listOf(
            UsageCount("notificacao_manha", "Contas e teto", 3),
            UsageCount("notificacao_noite", "Lançar o dia", 8),
            UsageCount("notificacao_aviso", "Avisos", 0),
        ),
    )

    /** Ajustes with everything a phone brings to it; [page] is the one open, "" the list. */
    @androidx.compose.runtime.Composable
    fun Ajustes(
        v: dev.johnlaff.neko.data.AjustesView,
        page: String = "",
        actions: dev.johnlaff.neko.ui.AjustesActions = dev.johnlaff.neko.ui.AjustesActions(),
        places: dev.johnlaff.neko.ui.AjustesPlaces = dev.johnlaff.neko.ui.rememberAjustesPlaces(page),
        banks: BanksList = Fakes.banks,
        devices: DevicesList = Fakes.devices,
        reminders: dev.johnlaff.neko.ui.RemindersSwitch = dev.johnlaff.neko.ui.RemindersSwitch(on = true),
        launcher: dev.johnlaff.neko.ui.Launcher = Fakes.launcher,
        onBack: () -> Unit = {},
    ) = dev.johnlaff.neko.ui.AjustesScreen(
        dev.johnlaff.neko.ui.ScreenState(v), {}, actions, places,
        reminders = reminders,
        devices = devices,
        lock = dev.johnlaff.neko.ui.LockSwitch(on = true),
        banks = banks,
        launcher = launcher,
        usage = dev.johnlaff.neko.ui.UsageList(usage),
        purchases = dev.johnlaff.neko.ui.PurchasesSwitch(on = true, last = "R$ 45,90 em Livraria Central"),
        onBack = onBack,
        onMia = {},
    )

    /** Mia on, nothing said yet: her mark shows in the head. */
    val miaEntry = dev.johnlaff.neko.ui.MiaEntry(onOpen = { _, _ -> }, talking = { false })

    /** The same invented reply as the site's smoke test (e2e/smoke.spec.ts). */
    val miaExchange = dev.johnlaff.neko.ui.MiaExchange(
        "Quanto saiu no mês passado?",
        dev.johnlaff.neko.data.MiaReply(
            "Em setembro saíram {{v1}}, e as saídas caíram {{v2}} desde agosto.",
            mapOf(
                "v1" to dev.johnlaff.neko.data.MiaValue("total", "Saídas de 2026-09", "mes", "2026-09", cents = 512_340),
                "v2" to dev.johnlaff.neko.data.MiaValue("diferenca", "Saídas: 2026-09 menos 2026-08", "mes", cents = -20_000),
            ),
        ),
    )

    /** Her calls, answered with invented data; a test overrides what it looks at. */
    open class Mia2Fake : dev.johnlaff.neko.ui.Mia2Talk {
        override fun ask(ask: dev.johnlaff.neko.data.Mia2Ask): kotlinx.coroutines.flow.Flow<dev.johnlaff.neko.data.Mia2Line> = kotlinx.coroutines.flow.emptyFlow()
        override suspend fun stop(sessao: String) = Unit
        override suspend fun routine(): dev.johnlaff.neko.data.Mia2Rotina? = null
        override fun routineShown(id: String) = Unit
        override fun ended(proposed: Boolean, rests: Boolean) = Unit
        override suspend fun talks() = mia2Telas.talks
        override suspend fun talk(id: String) = mia2Aberta
        override suspend fun deleteTalk(id: String) = Unit
        override suspend fun deleteTalks() = Unit
        override suspend fun rate(sessao: String, n: Int, boa: Boolean?, motivo: String?) = Unit
        override suspend fun hear(sessao: String, n: Int) = ByteArray(1)
        override suspend fun memories() = mia2Telas.memories
        override suspend fun deleteMemory(id: String) = Unit
        override suspend fun deleteMemories() = Unit
        override suspend fun undoMemory(texto: String, caminho: String) = Unit
        override suspend fun savePrefs(sobre: Boolean, memoria: Boolean?) = dev.johnlaff.neko.data.Mia2Prefs(sobre = true, memoria = memoria ?: true)
    }

    val mia2Talk = Mia2Fake()

    val mia2On = dev.johnlaff.neko.data.MiaStatus(ligada = true, versao = 2, sobre = true, memoria = true, voz = true)

    /** What the site's own pictures show (e2e/mia.ts), written by its tests: the same answers, talks and memories. */
    @kotlinx.serialization.Serializable
    data class Mia2Telas(
        val talks: dev.johnlaff.neko.data.Mia2Conversas,
        val memories: dev.johnlaff.neko.data.Mia2Lembrancas,
        val routine: dev.johnlaff.neko.data.Mia2Rotina,
        val answers: Map<String, List<dev.johnlaff.neko.data.Mia2Line>>,
    )

    val mia2Telas: Mia2Telas = json.decodeFromString(Mia2Telas.serializer(), File("src/test/resources/mia2-telas.json").readText())

    /** One conversation open again, as the Worker sends it. */
    val mia2Aberta: dev.johnlaff.neko.data.Mia2ConversaAberta =
        json.decodeFromString(dev.johnlaff.neko.data.Mia2ConversaAberta.serializer(), File("src/test/resources/mia2-conversa.json").readText())

    /** [pergunta] and her answer [name] as it streams; one with no end is still on its way. */
    fun mia2Answer(name: String, pergunta: String) = dev.johnlaff.neko.ui.Mia2Chat().apply {
        turns = listOf(dev.johnlaff.neko.ui.Mia2Turno(1, pergunta))
        val lines = mia2Telas.answers.getValue(name)
        val failed = lines.any { it.t == "erro" }
        lines.filter { it.t != "erro" }.forEach { take(1, it) }
        if (failed) turns = turns.map { it.copy(end = "falhou") }
        else if (lines.none { it.t == "fim" }) pending = 1
    }

    /** Her routines, invented: Sunday's week with her board, and the 1st's month with a chart. */
    fun mia2Rotina(tipo: String = "semana") = dev.johnlaff.neko.ui.Mia2Chat().apply {
        val ok = dev.johnlaff.neko.data.Mia2Valor(true, "hoje")
        val n = { rotulo: String, valor: Double, nota: String?, tela: String ->
            dev.johnlaff.neko.data.Mia2Numero(rotulo, valor, nota, tela)
        }
        val line = { t: String, id: String -> dev.johnlaff.neko.data.Mia2Line(t, id = id) }
        val r = if (tipo == "semana") dev.johnlaff.neko.data.Mia2Rotina(
            "semana:2026-11-15", "semana", "Semana de 8 a 14 nov", "2026-11-15", "sesn_0000000001",
            listOf(
                line("mensagem", "m1").copy(
                    texto = "A semana levou **R$ 812,40** em cartões e Pix, R$ 207,60 a menos que a anterior.",
                    valores = mapOf("R$ 812,40" to ok, "R$ 207,60" to ok),
                ),
                line("numeros", "n1").copy(
                    numeros = listOf(
                        n("Cabe no teto", 1460.1, "até 30/11", "hoje"),
                        n("Próxima fatura", 2915.4, "vence 12/12", "faturas"),
                    ),
                ),
            ),
        ) else dev.johnlaff.neko.data.Mia2Rotina(
            "mes:2026-11-01", "mes", "Fechamento de outubro", "2026-11-01", "sesn_0000000002",
            listOf(
                line("mensagem", "m1").copy(
                    texto = "Outubro fechou **R$ 1.180,40 no vermelho**. Guardou 9% das entradas, abaixo da meta de 20% a 30%.",
                    valores = mapOf("R$ 1.180,40" to dev.johnlaff.neko.data.Mia2Valor(true, "mes", "2026-10")),
                ),
                line("numeros", "n1").copy(
                    numeros = listOf(
                        dev.johnlaff.neko.data.Mia2Numero("Guardado", 640.15, null, "mes", "2026-10"),
                        dev.johnlaff.neko.data.Mia2Numero("Diário médio", 92.3, null, "mes", "2026-10"),
                    ),
                ),
                line("grafico", "g1").copy(
                    grafico = dev.johnlaff.neko.data.Mia2Grafico(
                        "Guardado por mês", "barras", listOf("mai", "jun", "jul", "ago", "set", "out"),
                        listOf(dev.johnlaff.neko.data.Mia2Serie("Guardado", listOf(1200.0, 450.0, 0.0, 820.5, 300.0, 640.15))),
                    ),
                ),
            ),
        )
        takeRoutine(r)
    }

    /** A summary as she gives it now: one sentence with the main number, then her board. */
    fun mia2Resumo() = dev.johnlaff.neko.ui.Mia2Chat().apply {
        val n = { rotulo: String, valor: Double, nota: String?, tela: String?, mes: String? ->
            dev.johnlaff.neko.data.Mia2Numero(rotulo, valor, nota, tela, mes)
        }
        turns = listOf(
            dev.johnlaff.neko.ui.Mia2Turno(
                1,
                "Me fala um resumo da minha situação",
                listOf(
                    dev.johnlaff.neko.ui.Mia2Texto(
                        "m1",
                        "Novembro está no vermelho: o mês deve fechar em **−R$ 640,15**, e a reserva ainda está zerada.",
                        mapOf("−R$ 640,15" to dev.johnlaff.neko.data.Mia2Valor(true, "mes", "2026-11")),
                    ),
                    dev.johnlaff.neko.ui.Mia2Numeros(
                        "n1",
                        listOf(
                            n("Saldo hoje", 2480.35, null, "hoje", null),
                            n("Cabe no teto", 412.9, "até 26/11", "hoje", null),
                            n("Faturas abertas", 2915.4, "vencem 12/12", "faturas", null),
                            n("Reserva", 0.0, "meta: R$ 3.000", "hoje", null),
                        ),
                    ),
                ),
            ),
        )
    }

    /** "Posso comprar?" answered: the Neko's verdict, her reason and her board (what posso_comprar gives on the e2e fixture). */
    fun mia2Compra() = dev.johnlaff.neko.ui.Mia2Chat().apply {
        turns = listOf(
            dev.johnlaff.neko.ui.Mia2Turno(
                1,
                "Posso comprar uma cadeira de R$ 600 em 3x?",
                listOf(
                    dev.johnlaff.neko.ui.Mia2Veredicto("r-u1", "aperta", 600.0, 3, "cartao", "Azul", dura = 60),
                    dev.johnlaff.neko.ui.Mia2Texto(
                        "m1",
                        "Em dezembro, as faturas com a parcela passam do teto de **R$ 3.600**.",
                        mapOf("R$ 3.600" to dev.johnlaff.neko.data.Mia2Valor(true, "simular", null)),
                    ),
                    dev.johnlaff.neko.ui.Mia2Numeros(
                        "n1",
                        listOf(
                            dev.johnlaff.neko.data.Mia2Numero("Faturas de dez", 3904.32, "com a parcela", "simular", "2026-12"),
                            dev.johnlaff.neko.data.Mia2Numero("Parcela", 200.0, "3x, última em dez", "simular"),
                            dev.johnlaff.neko.data.Mia2Numero("Ainda cabem", 2012.8, "este mês, com a compra", "simular"),
                        ),
                    ),
                ),
            ),
        )
    }

    /** "Não cabe": a TV at once on the card goes past what is left of the month's ceiling (the e2e fixture's numbers). */
    fun mia2NaoCabe() = dev.johnlaff.neko.ui.Mia2Chat().apply {
        turns = listOf(
            dev.johnlaff.neko.ui.Mia2Turno(
                1,
                "Posso comprar uma TV de R$ 2.500?",
                listOf(
                    dev.johnlaff.neko.ui.Mia2Veredicto("r-u1", "nao_cabe", 2500.0, 1, "cartao", "Azul"),
                    dev.johnlaff.neko.ui.Mia2Texto(
                        "m1",
                        "Passa em **R$ 287,20** do que ainda cabe neste mês.",
                        mapOf("R$ 287,20" to dev.johnlaff.neko.data.Mia2Valor(true, "simular", null)),
                    ),
                    dev.johnlaff.neko.ui.Mia2Numeros(
                        "n1",
                        listOf(
                            dev.johnlaff.neko.data.Mia2Numero("Ainda cabem", 2212.8, "este mês, sem a compra", "simular"),
                            dev.johnlaff.neko.data.Mia2Numero("Teto do mês", 3600.0, "cartões e Pix", "simular"),
                        ),
                    ),
                ),
            ),
        )
    }

    /** Two questions of one conversation: a bar chart, then a two-line one. */
    fun mia2Chat() = dev.johnlaff.neko.ui.Mia2Chat().apply {
        val ok = { tela: String, mes: String? -> dev.johnlaff.neko.data.Mia2Valor(true, tela, mes) }
        val months = listOf("jun", "jul", "ago", "set", "out", "nov")
        val saidas = listOf(3950.2, 4410.8, 3720.0, 4630.55, 4180.4, 2140.0)
        turns = listOf(
            dev.johnlaff.neko.ui.Mia2Turno(
                1,
                "Como foram meus últimos 6 meses?",
                listOf(
                    dev.johnlaff.neko.ui.Mia2Texto(
                        "m1",
                        "Outubro fechou em **R$ 4.180,40** de saídas, R$ 580 acima do teto de R$ 3.600.\n\n- Faturas: R$ 3.020,15\n- Pix e débito: R$ 1.160,25\n\nNovembro vai melhor: R$ 2.140 em 12 dias.",
                        mapOf(
                            "R$ 4.180,40" to ok("mes", "2026-10"),
                            "R$ 580" to ok("mes", "2026-10"),
                            "R$ 3.600" to ok("hoje", null),
                            "R$ 3.020,15" to ok("faturas", null),
                            "R$ 1.160,25" to ok("mes", "2026-10"),
                            "R$ 2.140" to dev.johnlaff.neko.data.Mia2Valor(false),
                        ),
                    ),
                    dev.johnlaff.neko.ui.Mia2Desenho(
                        "g1",
                        dev.johnlaff.neko.data.Mia2Grafico(
                            "Saídas por mês", "barras", months,
                            listOf(dev.johnlaff.neko.data.Mia2Serie("Saídas", saidas)),
                            "Novembro vai até o dia 12.",
                        ),
                    ),
                ),
            ),
            dev.johnlaff.neko.ui.Mia2Turno(
                2,
                "E o saldo, como ficou?",
                listOf(
                    dev.johnlaff.neko.ui.Mia2Desenho(
                        "g2",
                        dev.johnlaff.neko.data.Mia2Grafico(
                            "Entradas e saídas", "linha", months,
                            listOf(
                                dev.johnlaff.neko.data.Mia2Serie("Entradas", listOf(5600.0, 5600.0, 5700.0, 3918.25, 6250.0, 6250.0)),
                                dev.johnlaff.neko.data.Mia2Serie("Saídas", saidas),
                            ),
                        ),
                    ),
                    dev.johnlaff.neko.ui.Mia2Texto(
                        "m2",
                        "As entradas ficaram acima das saídas em 4 dos 6 meses. O pior foi setembro, com **R$ 712,30** a menos.",
                        mapOf("R$ 712,30" to ok("mes", "2026-09")),
                    ),
                ),
            ),
        )
    }

    /** An invented bank, the same one the site's smoke test uses (e2e/smoke.spec.ts). */
    val banks = BanksList(
        BanksView(
            configured = true,
            cards = listOf(BankCard("cartao-azul", null, "Cartão Azul")),
            items = listOf(
                BankItem(
                    "11111111-1111-4111-8111-111111111111",
                    "Banco Azul",
                    syncedAt = "2026-10-05T09:00:00.000Z",
                    accounts = listOf(
                        BankAccount("conta", "Conta corrente", last4 = "0001", balance = 2_353_747, use = "corrente"),
                        BankAccount("cartao-azul", "Azul Platinum", card = true, last4 = "4321", balance = 1_640_00, cardNumbers = listOf("4321", "8765")),
                    ),
                ),
            ),
        ),
    )

    /**
     * What the Worker answers Simular on the e2e fixture at a R$ 3.000 ceiling, with R$ 600,00 in
     * 3x and R$ 1.500 out on the 20th for two months (written by screens.test.ts).
     */
    val scenario: dev.johnlaff.neko.data.ScenarioView =
        json.decodeFromString(dev.johnlaff.neko.data.ScenarioView.serializer(), File("src/test/resources/scenario.json").readText())

    /** The lines that answer is for, as typed on the screen. */
    val scenarioRows = listOf(
        dev.johnlaff.neko.ui.SimRow(0, "compra", "600,00", 3, pay = "Cartão Azul"),
        // A count the chips offer (3 meses), so the note and the chosen chip agree.
        dev.johnlaff.neko.ui.SimRow(1, "saida", "1.500,00", 3, "20/10/2026"),
    )

    /** The same answer with the purchase alone, for its sheet. */
    val purchase = scenario.copy(effects = scenario.effects.take(1), effect = scenario.effects.first().let { dev.johnlaff.neko.data.ScenarioEffect(it.lowest, it.end) })

    val askScenarios: dev.johnlaff.neko.ui.AskScenarios = { listOf(scenario) }

    /**
     * Launches nothing: the prints only draw Para lançar and Lançar à mão. A draft being typed adds
     * to the R$ 20,00 of its day, and Outro valor sets the bill and its payback, as the Worker would.
     */
    val launcher = object : dev.johnlaff.neko.ui.Launcher {
        override suspend fun launch(draft: kotlinx.serialization.json.JsonObject, key: String?, adjust: Pair<String, Long>?) = "e"
        override suspend fun lines(draft: kotlinx.serialization.json.JsonObject, key: String?, adjust: Pair<String, Long>?): List<QueueLine> {
            if (adjust != null) return listOf("Saída", "Reembolso").map { QueueLine("$it de 12 nov", it, "12 nov", "edit", 36_219, adjust.second) }
            fun held(name: String) = draft[name]?.jsonPrimitive?.content
            val day = dev.johnlaff.neko.ui.Format.shortDate(held("date")!!)
            val column = when (held("kind")) { "entrada" -> "Entrada"; "conta", "cartao" -> "Saída"; else -> "Diário" }
            return listOf(QueueLine("$column de $day", column, day, "new", 2_000, 2_000 + held("amount")!!.toLong()))
        }
        override suspend fun refreshBanks() = dev.johnlaff.neko.ui.Banks.Done
        override suspend fun undo(id: String) = true
        override suspend fun ignore(key: String) = Unit
        override suspend fun account(account: String, use: String) = Unit
        override suspend fun previsto(value: Long) = "e"
        override suspend fun keepPrevisto() = Unit
    }

    /** Same, with Mia on: Lançar à mão opens with the sentence, and she reads one of them. */
    val miaLauncher = object : dev.johnlaff.neko.ui.Launcher by launcher {
        override val fill: (suspend (String, List<String>) -> dev.johnlaff.neko.data.MiaEntry?) = { said, _ ->
            dev.johnlaff.neko.data.MiaEntry("diario", 1_250, "2026-10-05", "Padaria").takeIf { said.startsWith("Padaria") }
        }
    }

    /** The items the site's prints use too (e2e/queue-states.json): a question about an account, and one from Mia. */
    val queueStates: Map<String, QueueItem> = json.decodeFromString(File("../../neko/e2e/queue-states.json").readText())
}
