package dev.johnlaff.neko.ui

import dev.johnlaff.neko.data.Mia2Conversa
import dev.johnlaff.neko.data.Mia2Fonte
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.shortDate
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/**
 * The words of Mia's screens (specs/004-mia), one file so the web and the Android app say the same:
 * CopyContractTest compares them with web/mia/text.ts.
 */
object MiaWords {
    /** Her head, on every screen of hers. */
    const val ROLE = "Lê tudo no seu Neko"
    const val HELLO = "Oi, eu sou a Mia."
    const val HELLO_LINE = "Eu leio a sua planilha todo dia, pra você não precisar fazer conta de cabeça."

    /** Her own voice saying it (res/raw/mia_oi.mp3), in seconds. */
    const val HELLO_SECONDS = 6

    /** What a purchase's answer already says: not suggested after one. */
    private const val ROOM = "Quanto ainda cabe este mês?"

    /**
     * A question the owner finishes: the chip puts its start in the field, the cursor after it, for
     * what, how much and in how many times. Mia checks it against the teto (posso_comprar).
     */
    const val FILL = "Posso comprar…?"
    private const val FILL_TEXT = "Posso comprar "

    /** After "Não cabe" at once: the same purchase in parcels, how many finished in the field too. */
    private const val PARCEL = "E se eu parcelar…?"
    private const val PARCEL_TEXT = "E se eu parcelar em "

    /** What the method asks before parcels: in how many, and how long the thing lasts. */
    private const val PARCEL_HINT = "e quanto tempo dura. Ex.: em 5x, dura uns 8 anos."

    /** A question finished in the field: its start, and the line over the field saying what to write. */
    data class Fill(val text: String, val hint: String)

    /** The questions finished in the field, by their chip. */
    val FILLS = mapOf(
        FILL to Fill(FILL_TEXT, "O quê, quanto e como paga. Ex.: uma geladeira de R$\u00A03.000 no Pix ou em 5x"),
        PARCEL to Fill(PARCEL_TEXT, "Em quantas vezes, $PARCEL_HINT"),
    )

    private val TOPICS = mapOf(
        "hoje" to listOf(ROOM, "Como foram meus últimos 6 meses?"),
        "faturas" to listOf("Quanto vem nas próximas faturas?", "Mostra as faturas dos próximos meses", "Quanto tenho nos vales?"),
        "mes" to listOf("Este mês está melhor que o anterior?", "Quanto gastei com mercado este ano?"),
    )
    private val ALL = TOPICS.values.flatten()

    /** Four questions to start with: the first about the screen she was opened from, then a purchase. */
    fun starters(topic: String = "hoje"): List<String> {
        val mine = TOPICS[topic] ?: TOPICS.getValue("hoje")
        return (mine.take(1) + FILL + mine.drop(1) + ALL).distinct().take(4)
    }

    /** The picture on a starting question's card. */
    fun questionKind(q: String): String = when {
        q == ROOM -> "teto"
        q == FILL -> "compra"
        "fatura" in q || "vales" in q -> "fatura"
        else -> "meses"
    }

    /** A question as asked, whatever its case or closing mark, so a typed one is not suggested again. */
    private fun same(q: String) = q.lowercase().replace(Regex("""[\s?!.…]+$"""), "")

    fun notAsked(asked: List<String>): (String) -> Boolean = { q ->
        asked.none { if (q == FILL) same(it).startsWith(same(FILL_TEXT)) else same(it) == same(q) }
    }

    /** The field holds a question's start ("Posso comprar") and not yet the rest: nothing to send. */
    fun onlyStem(typed: String) = FILLS.values.any { same(typed) == same(it.text) }

    /** The question being finished: its hint stays until it is sent, so nothing jumps. */
    fun fillOf(typed: String): Fill? = FILLS.values.firstOrNull { same(typed).startsWith(same(it.text)) }

    /** The word and the tone ("pos", "warn", "neg") of each verdict on a purchase. */
    val VERDICT = mapOf("cabe" to ("Cabe" to "pos"), "aperta" to ("Aperta" to "warn"), "nao_cabe" to ("Não cabe" to "neg"))

    /** How long it lasts, in the words of the parcel hint; never rounded, so it reads as checked. */
    private fun lasts(months: Int): String = when {
        months == 0 -> "se consome logo"
        months == 1 -> "dura um mês"
        months % 12 != 0 -> "dura uns $months meses"
        months == 12 -> "dura um ano"
        else -> "dura uns ${months / 12} anos"
    }

    /** The purchase as checked, so what she assumed (the main card, at once, how long it lasts) is in sight. */
    fun purchaseLabel(v: Mia2Veredicto): String {
        val value = Format.money(Math.round(v.valor * 100))
        val card = v.cartao?.takeIf { it.isNotBlank() } ?: "cartão"
        return when {
            v.meio == "pix" -> "$value no Pix"
            v.parcelas == 1 -> "$value à vista no $card"
            v.dura == null -> "$value em ${v.parcelas}x no $card"
            else -> "$value em ${v.parcelas}x no $card, ${lasts(v.dura)}"
        }
    }

    /** The line over the field; splitting a purchase names it, so the question keeps its context. */
    fun hintFor(fill: Fill, purchase: Mia2Veredicto?): String =
        if (fill.text != PARCEL_TEXT || purchase == null) fill.hint
        else "Em quantas vezes os ${Format.money(Math.round(purchase.valor * 100))} no ${purchase.cartao?.takeIf { it.isNotBlank() } ?: "cartão"}, $PARCEL_HINT"

    /** After her routine, what one asks next about that week or that month. */
    private val ROUTINE_NEXT = mapOf(
        "semana" to listOf("Quanto vem nas próximas faturas?", "Este mês está melhor que o anterior?"),
        "mes" to listOf("Como guardo mais este mês?", "Quais foram as maiores saídas do mês passado?"),
    )

    /**
     * What to ask after a purchase checked. On the card: Pix first (the method's way), then in one
     * parcel. After "Não cabe" at once, the method's next step: parcel it, if it lasts (she asks in
     * how many times and what it is), and how to set more aside.
     */
    private fun purchaseNext(v: Mia2Veredicto): List<String> = when {
        v.veredito == "nao_cabe" -> listOfNotNull(PARCEL.takeIf { v.parcelas == 1 }, "Como guardo mais este mês?")
        v.meio == "pix" -> emptyList()
        else -> listOfNotNull("E no Pix?", "E em 1x no cartão?".takeIf { v.parcelas > 1 })
    }

    /**
     * After an answer, two questions not asked yet; after her routine, about its week or month first.
     * After a purchase: that purchase another way, or another purchase, never what its answer said.
     */
    fun nextQuestions(asked: List<String>, topic: String = "hoje", rotina: String? = null, compra: Mia2Veredicto? = null): List<String> {
        val after = compra?.let { purchaseNext(it) + FILL }.orEmpty()
        val fresh = notAsked(asked)
        return (ROUTINE_NEXT[rotina].orEmpty() + after + starters(topic) + ALL)
            .distinct().filter { it in after || (fresh(it) && !(compra != null && it == ROOM)) }.take(2)
    }

    /** "Ouvir · 0:11": how long her voice takes on it. */
    fun clock(seconds: Double): String = "${(seconds / 60).toInt()}:${(Math.round(seconds) % 60).toString().padStart(2, '0')}"

    private fun listed(xs: List<String>) = if (xs.size > 1) "${xs.dropLast(1).joinToString(", ")} e ${xs.last()}" else xs.firstOrNull().orEmpty()

    /** "Leu Faturas, Parcelas e Bancos". */
    fun readTitle(sources: List<Mia2Fonte>): String = "Leu ${listed(sources.map { it.nome })}"

    /** `2026-10-05`, `06:00`: a reading's moment in São Paulo. */
    data class When(val day: String, val time: String)

    fun whenOf(iso: String?): When? = runCatching {
        val t = java.time.Instant.parse(iso!!).atZone(java.time.ZoneId.of("America/Sao_Paulo"))
        When(t.toLocalDate().toString(), "%02d:%02d".format(t.hour, t.minute))
    }.getOrNull()

    /** "Nubank e Itaú, planilha lida hoje às 06:00". */
    fun sourceLine(s: Mia2Fonte, at: When?, today: String): String {
        if (at == null) return s.detalhe.orEmpty()
        val day = "${if (at.day == today) "hoje" else shortDate(at.day)} às ${at.time}"
        val read = if (s.de == "bancos") "lidos $day" else "planilha lida $day"
        return s.detalhe?.let { "$it, $read" } ?: capitalize(read)
    }

    object Rate {
        const val GOOD = "Gostei"
        const val BAD = "Não gostei"
        const val ASK = "O que não ficou bom?"
        val REASONS = mapOf("numero" to "Número errado", "entendeu" to "Não entendeu", "longa" to "Longa demais", "faltou" to "Faltou algo")
        const val NOTE = "Fica guardado o motivo e qual resposta foi, para revisar depois."
        const val THANKS = "Guardado para revisar depois."
    }

    /** What did not reach the Worker, in the voice of every switch of the Neko. */
    const val NOT_SAVED = "Não salvou. Tente de novo."

    /** How to pay, when the question did not say. */
    object Pay {
        const val HOW = "Como você vai pagar?"
        const val PIX = "Pix ou débito"
        const val TIMES = "Em quantas vezes?"
        const val OTHER = "Outro"
        const val OTHER_FIELD = "Quantas vezes"
        const val LIMIT = "De 1 a 48 vezes"
        const val GO = "Ver se cabe"
        val OPTIONS = listOf(1, 3, 6, 10, 12)
        const val MAX_TIMES = 48
    }

    fun creditLabel(card: String) = "Crédito $card"

    /** The pick, sent as the next message. */
    fun payAnswer(card: String?, times: Int?): String =
        if (card == null || times == null) "No Pix ou débito" else "No crédito $card, em ${times}x"

    /** Under what she proposes to launch, until it is launched or set aside. */
    const val LAUNCH_WAITS = "Se não lançar agora, ele fica em Para lançar."
    const val LAUNCH_GONE = "Já saiu de Para lançar."
    const val LAUNCH_LOADING = "Buscando em Para lançar…"

    /** "Lançado no Diário de 5 out", from the line it wrote. */
    fun launchedText(line: String?): String =
        if (line.isNullOrEmpty()) "Lançado na planilha" else "Lançado ${if (line.startsWith("Di")) "no" else "na"} $line"

    const val NOTED = "Anotei:"
    const val NOTE_UNDONE = "Desfeito. Não vou usar isso."
    const val NOTE_CHANGED = "Essa lembrança já mudou. Veja em O que a Mia lembra."

    /** How an answer that did not simply end ended: the title, the line under it and what to press. */
    data class Ended(val title: String, val line: String, val again: String)

    private const val STILL_HERE = "A pergunta continua aqui, é só tentar de novo."
    private const val NEW_ONE = "Ela continua em Conversas. Comece uma nova para continuar."
    const val NEW_TALK = "Nova conversa"
    val ENDED = mapOf(
        "falhou" to Ended("Não consegui terminar essa resposta", STILL_HERE, "Tentar de novo"),
        "rede" to Ended("A conexão caiu no meio da resposta", STILL_HERE, "Tentar de novo"),
        "parou" to Ended("Você parou esta resposta", "", "Perguntar de novo"),
        "cheia" to Ended("Esta conversa ficou longa demais", NEW_ONE, NEW_TALK),
        "lembrancas" to Ended("Esta conversa usa lembranças que você desligou ou apagou", NEW_ONE, NEW_TALK),
    )

    /** Stopped before the check: what she wrote stays, its values not looked at. */
    const val STOPPED_VALUES = "Os valores acima não foram conferidos."

    /** A failed question that had a picture, opened again later: the picture was never kept. */
    const val PHOTO_GONE = "A foto não fica guardada. Envie de novo para perguntar."
    const val RESTING = "A Mia descansa até o mês que vem. Os números seguem nas telas."
    const val HELD = "Sua pergunta vai quando ela terminar."
    const val VOICE_REST = "A voz da Mia volta no dia 1º."
    const val VOICE_FAILED = "O áudio não veio. Tente de novo."

    /** The clip beside the field. */
    object Attach {
        const val OPEN = "Enviar foto ou fatura"
        const val PHOTO = "Foto ou print"
        const val CAMERA = "Câmera"
        const val PDF = "PDF da fatura"
        const val PDF_LINE = "Abre em Faturas"
        const val REMOVE = "Tirar a foto"
        const val FAILED = "Essa foto não abriu. Tente outra."
        const val SENT = "Foto enviada"
    }

    /** Conversas: the previous ones. */
    object Talks {
        const val TITLE = "Conversas"
        const val WEEK = "Esta semana"
        const val OLDER = "Mais antigas"
        const val EMPTY = "Suas conversas com a Mia ficam aqui."
        const val SWIPE = "Arraste uma conversa para o lado para apagar."
        const val DELETE = "Apagar"
        const val DELETE_ALL = "Apagar todas as conversas"
        const val ASK_ALL = "Apagar todas as conversas?"
        const val ASK_ALL_LINE = "Elas saem do Neko e da Anthropic. Não dá para desfazer."
        const val ASK = "Apagar esta conversa?"
        const val ASK_LINE = "Ela sai do Neko e da Anthropic. Não dá para desfazer."
        const val GONE = "Esta conversa não existe mais."
    }

    /** Conversations from before their words were kept: they only have a way out. */
    fun olderTalks(n: Int): String =
        if (n == 1) "Mais 1 conversa anterior, sem o texto guardado, sai junto."
        else "Mais $n conversas anteriores, sem o texto guardado, saem junto."

    private val WEEKDAYS = listOf("Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom")

    private fun ago(day: String, today: String) = ChronoUnit.DAYS.between(LocalDate.parse(day), LocalDate.parse(today))

    /** "Hoje", "Ontem", "Sáb" in the last seven days, then "1 out". */
    fun talkDay(day: String, today: String): String {
        val ago = ago(day, today)
        return when {
            ago <= 0 -> "Hoje"
            ago == 1L -> "Ontem"
            ago < 7 -> WEEKDAYS[LocalDate.parse(day).dayOfWeek.value - 1]
            else -> Format.dayLabel(day, today)
        }
    }

    /** The last seven days, and what came before. */
    fun talkGroups(talks: List<Mia2Conversa>, today: String): List<Pair<String, List<Mia2Conversa>>> {
        val (recent, older) = talks.partition { ago(whenOf(it.em)?.day ?: today, today) < 7 }
        return listOf(Talks.WEEK to recent, Talks.OLDER to older).filter { it.second.isNotEmpty() }
    }

    /** O que a Mia lembra, in Ajustes. */
    object Memory {
        const val TITLE = "O que a Mia lembra"
        const val LINE =
            "Coisas que você contou e que ela usa nas respostas. Valores ela sempre lê da planilha e dos bancos, nunca daqui."
        const val EMPTY = "Ela ainda não anotou nada. Conte algo numa conversa e aparece aqui."
        const val SWITCH = "Lembrar entre conversas"
        const val SWITCH_LINE = "Desligado, a Mia não usa nem anota lembranças"
        const val NOTED = "Anotado em"
        const val FORGET = "Apagar"
        const val ASK = "Apagar esta lembrança?"
        const val ASK_LINE = "Ela sai do Neko e da Anthropic. Não dá para desfazer."
        const val DELETE_ALL = "Apagar todas as lembranças"
        const val ASK_ALL = "Apagar todas as lembranças?"
        const val ASK_ALL_LINE = "Elas saem do Neko e da Anthropic. Não dá para desfazer."
    }

    /** Before the first conversation, and in Ajustes later. */
    object About {
        data class Row(val icon: String, val title: String, val text: String)

        const val TITLE = "Antes de conversar com a Mia"
        val ROWS = listOf(
            Row(
                "planilha", "O que ela lê",
                "Tudo o que você vê no Neko: a planilha, os bancos que você ligou, os vales da Alelo, os pontos da Livelo, seus ajustes e o uso do app. E as fotos que enviar. O celular das pessoas não vai. Ela sugere lançamentos, mas só você confirma o que entra na planilha.",
            ),
            Row(
                "nuvem", "Quem recebe",
                "A Anthropic, que faz o Claude, recebe suas mensagens, fotos e os dados que a Mia consultar. Essa empresa não usa isso para treinar o modelo. Se você usar o Ouvir, a ElevenLabs recebe o texto daquela resposta.",
            ),
            Row(
                "relogio", "O que fica guardado",
                "Conversas e lembranças ficam no Neko e na Anthropic até você apagar. O Neko não guarda as fotos.",
            ),
            Row(
                "certo", "Valores conferidos pelo Neko",
                "O Neko compara cada valor da resposta com o que a Mia leu e marca quando não acha a origem.",
            ),
        )
        const val START = "Começar"
        const val POLICY = "Ler a política de privacidade"
    }

    /** Mia's group in Ajustes. */
    object Settings {
        const val TITLE = "Mia"
        const val LINE = "O que ela lembra, as conversas e seus dados"
        const val MEMORY = Memory.TITLE
        const val TALKS = Talks.TITLE
        const val ABOUT = "Como a Mia usa seus dados"
    }
}
