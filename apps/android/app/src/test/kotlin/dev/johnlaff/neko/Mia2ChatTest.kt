package dev.johnlaff.neko

import dev.johnlaff.neko.data.Mia2Ask
import dev.johnlaff.neko.data.Mia2Line
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.Mia2Block
import dev.johnlaff.neko.ui.Mia2Chat
import dev.johnlaff.neko.ui.Mia2Desenho
import dev.johnlaff.neko.ui.MiaWords
import dev.johnlaff.neko.ui.Mia2Texto
import dev.johnlaff.neko.ui.lastPurchase
import dev.johnlaff.neko.ui.mia2Blocks
import dev.johnlaff.neko.ui.waysOut
import java.io.File
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.job
import kotlinx.coroutines.flow.asFlow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Mia 2's conversation as the app keeps it, fed with the lines the Worker sends: the file is
 * written by the site's tests (apps/neko/test/mia2.test.ts), so a renamed field fails here.
 */
class Mia2ChatTest {
    private fun lines(file: String) =
        File("src/test/resources/$file").readLines().filter { it.isNotBlank() }.map { json.decodeFromString(Mia2Line.serializer(), it) }

    private class Talk(val answer: (Mia2Ask) -> Flow<Mia2Line>) : Fakes.Mia2Fake() {
        val asked = mutableListOf<Mia2Ask>()
        val stopped = mutableListOf<String>()
        override fun ask(ask: Mia2Ask): Flow<Mia2Line> = answer(ask).also { asked += ask }
        override suspend fun stop(sessao: String) {
            stopped += sessao
        }
    }

    @Test fun readsTheWorkersAnswer() = runBlocking {
        val chat = Mia2Chat()
        val talk = Talk { lines("mia2.ndjson").asFlow() }
        chat.ask("Como foram os últimos meses?", this, talk)
        // runBlocking waits for the answer to be read.
        coroutineContext.job.children.forEach { it.join() }
        assertNull(chat.pending)
        assertEquals("sesn_0000000001", chat.sessao)
        val t = chat.turns.single()
        assertNull(t.end)
        val text = t.parts[0] as Mia2Texto
        assertTrue(text.valores!!.getValue("R$ 4.180,40").conferido)
        assertEquals("2026-10", text.valores!!.getValue("R$ 4.180,40").mes)
        val chart = (t.parts[1] as Mia2Desenho).grafico
        assertEquals(listOf(4630.55, 4180.4), chart.series.single().valores)
        val board = (t.parts[2] as dev.johnlaff.neko.ui.Mia2Numeros).numeros
        assertEquals(listOf("Saídas de outubro", "Saídas de setembro"), board.map { it.rotulo })
        assertEquals("o mês mais caro", board[1].nota)
        assertEquals(listOf("Ver outubro", "Ver setembro"), waysOut(t).map { it.label })
        // The next question goes to the same conversation.
        chat.ask("E setembro?", this, talk)
        coroutineContext.job.children.forEach { it.join() }
        assertEquals("sesn_0000000001", talk.asked.last().sessao)
    }

    /** GET /api/mia2/rotina, as the site's tests write it (apps/neko/test/mia2.test.ts). */
    @Test fun herRoutineBecomesTheConversation() = runBlocking {
        val view = json.decodeFromString(
            dev.johnlaff.neko.data.Mia2RotinaView.serializer(),
            File("src/test/resources/mia2-rotina.json").readText(),
        )
        val r = view.rotina!!
        val chat = Mia2Chat()
        val talk = Talk { flowOf(Mia2Line("fim")) }
        chat.ask("Quanto vem nas faturas?", this, talk)
        coroutineContext.job.children.forEach { it.join() }
        assertTrue(chat.takeRoutine(r))
        val t = chat.turns.single()
        assertEquals("Semana de 8 a 14 nov", t.pergunta)
        assertEquals("semana", t.rotina)
        // What one asks next is about that week first.
        assertEquals(
            listOf("Quanto vem nas próximas faturas?", "Este mês está melhor que o anterior?"),
            MiaWords.nextQuestions(listOf(t.pergunta), rotina = t.rotina),
        )
        assertTrue((t.parts[0] as Mia2Texto).valores!!.getValue("R$ 812,40").conferido)
        assertEquals(listOf("Na semana", "Cabe no teto"), (t.parts[1] as dev.johnlaff.neko.ui.Mia2Numeros).numeros.map { it.rotulo })
        // The conversation that was open stays in Conversas, and the next question goes on in hers.
        chat.ask("E a fatura de dezembro?", this, talk)
        coroutineContext.job.children.forEach { it.join() }
        assertEquals("sesn_0000000001", talk.asked.last().sessao)
        assertEquals(listOf(1, 2), chat.turns.map { it.n })
    }

    @Test fun aFailureKeepsTheQuestionAndAsksItAgainInPlace() = runBlocking {
        var fail = true
        val chat = Mia2Chat()
        val talk = Talk {
            flow {
                emit(Mia2Line("parcial", id = "m1", texto = "Outubro"))
                if (fail) emit(Mia2Line("erro", motivo = "falha")) else emit(Mia2Line("fim"))
            }
        }
        chat.ask("Quanto vem nas faturas?", this, talk)
        coroutineContext.job.children.forEach { it.join() }
        val t = chat.turns.single()
        assertEquals("falhou", t.end)
        assertTrue(t.parts.isEmpty())
        fail = false
        chat.retry(this, talk)
        coroutineContext.job.children.forEach { it.join() }
        assertEquals(listOf("Quanto vem nas faturas?"), chat.turns.map { it.pergunta })
        assertNull(chat.turns.single().end)
    }

    @Test fun stopKeepsWhatSheWrote() {
        val chat = Mia2Chat()
        val talk = Talk { flow { kotlinx.coroutines.awaitCancellation() } }
        runBlocking {
            chat.ask("Oi", this, talk)
            chat.take(1, Mia2Line("sessao", id = "sesn_0000000009"))
            chat.take(1, Mia2Line("parcial", id = "m1", texto = "Você tem"))
            chat.stop(this, talk)
        }
        assertEquals("parou", chat.turns.single().end)
        assertEquals("Você tem", (chat.turns.single().parts.single() as Mia2Texto).texto)
        assertEquals(listOf("sesn_0000000009"), talk.stopped)
        assertNull(chat.pending)
    }

    @Test fun aQuestionSentWhileSheAnswersGoesWhenSheIsDone() = runBlocking {
        val chat = Mia2Chat()
        val talk = Talk { listOf(Mia2Line("mensagem", id = "m1", texto = "Pronto.", valores = emptyMap()), Mia2Line("fim")).asFlow() }
        chat.ask("Oi", this, talk)
        // Typed and sent before she starts: it waits.
        chat.typed = "E setembro?"
        chat.held = true
        coroutineContext.job.children.forEach { it.join() }
        coroutineContext.job.children.forEach { it.join() }
        assertEquals(listOf("Oi", "E setembro?"), chat.turns.map { it.pergunta })
        assertEquals(false, chat.held)
    }

    @Test fun parouKeepsAHeldQuestionInTheFieldUnsent() {
        val chat = Mia2Chat()
        val talk = Talk { flow { kotlinx.coroutines.awaitCancellation() } }
        runBlocking {
            chat.ask("Quanto ainda cabe?", this, talk)
            // She has started answering.
            kotlinx.coroutines.yield()
            chat.typed = "E a fatura de dezembro?"
            chat.held = true
            chat.stop(this, talk)
        }
        assertEquals(listOf("Quanto ainda cabe?"), talk.asked.map { it.pergunta })
        assertEquals("E a fatura de dezembro?", chat.typed)
        assertEquals(false, chat.held)
        assertEquals("parou", chat.turns.single().end)
    }

    @Test fun aStoppedAnswerIsAskedAgainInPlace() = runBlocking {
        val chat = Mia2Chat()
        chat.turns = listOf(dev.johnlaff.neko.ui.Mia2Turno(1, "Oi", listOf(Mia2Texto("m1", "Ainda cabem R$ 1.240", null)), "parou"))
        assertTrue(dev.johnlaff.neko.ui.stoppedValues(chat.turns.single()))
        chat.retry(this, Talk { listOf(Mia2Line("fim")).asFlow() })
        coroutineContext.job.children.forEach { it.join() }
        assertEquals(listOf("Oi"), chat.turns.map { it.pergunta })
        assertNull(chat.turns.single().end)
    }

    @Test fun anOlderConversationOpensAgainAndGoesOn() = runBlocking {
        val chat = Mia2Chat()
        val talk = Talk { flowOf(Mia2Line("fim", turno = 3)) }
        chat.openTalk(Fakes.mia2Aberta, this, talk)
        assertEquals("sesn_0000000001", chat.sessao)
        val (first, last) = chat.turns
        assertEquals("Faturas", first.fontes.single().nome)
        assertEquals("longa", first.nota?.motivo)
        assertEquals(1, first.turno)
        // The one that failed can be asked again, in its place and in the same conversation.
        assertTrue(last.canRetry)
        chat.retry(this, talk)
        coroutineContext.job.children.forEach { it.join() }
        assertEquals(dev.johnlaff.neko.data.Mia2Ask("E em 6x?", "sesn_0000000001"), talk.asked.single())
        assertEquals(3, chat.turns.last().turno)
        // Deleted, it leaves the screen; another one deleted changes nothing here.
        chat.forgetTalk("sesn_outra", this, talk)
        assertEquals(2, chat.turns.size)
        chat.forgetTalk("sesn_0000000001", this, talk)
        assertTrue(chat.turns.isEmpty())
        assertNull(chat.sessao)
    }

    /** What she proposed is read into Para lançar once her answer ends, or is stopped. */
    @Test fun whatSheLeavesInParaLancarIsReadWhenSheIsDone() = runBlocking {
        val ends = mutableListOf<Pair<Boolean, Boolean>>()
        val lines = lines("mia2-lancar.ndjson")
        val talk = object : Fakes.Mia2Fake() {
            override fun ask(ask: Mia2Ask) = lines.asFlow()
            override fun ended(proposed: Boolean, rests: Boolean) {
                ends += proposed to rests
            }
        }
        val chat = Mia2Chat()
        chat.ask("Paguei o almoço, R$ 38 no Pix", this, talk)
        coroutineContext.job.children.forEach { it.join() }
        assertEquals(listOf(true to false), ends)
        val parts = chat.turns.single().parts
        // Done again after a value that did not match: each piece shows once.
        assertEquals(listOf("mia:p1"), parts.filterIsInstance<dev.johnlaff.neko.ui.Mia2Lancamento>().map { it.chave })
        assertEquals("/almoco.md", parts.filterIsInstance<dev.johnlaff.neko.ui.Mia2Anotei>().single().caminho)
    }

    @Test fun asksHowToPayWhenTheQuestionDidNotSay() = runBlocking {
        val chat = Mia2Chat()
        chat.ask("Posso comprar um celular?", this, Talk { lines("mia2-escolha.ndjson").asFlow() })
        coroutineContext.job.children.forEach { it.join() }
        assertEquals("Azul", (chat.turns.single().parts[1] as dev.johnlaff.neko.ui.Mia2Escolha).cartao)
    }

    /** A picture goes with its question once; opened again later it is gone, and so is the way to ask again. */
    @Test fun aPictureGoesWithItsQuestion() = runBlocking {
        val chat = Mia2Chat().apply { photo = "AAAA" }
        val talk = Talk { flowOf(Mia2Line("erro", motivo = "falha")) }
        chat.ask("O que é isto?", this, talk, chat.photo)
        coroutineContext.job.children.forEach { it.join() }
        assertEquals("AAAA", talk.asked.single().foto?.dados)
        assertNull(chat.photo)
        assertTrue(chat.turns.single().canRetry)
        chat.retry(this, talk)
        coroutineContext.job.children.forEach { it.join() }
        assertEquals("AAAA", talk.asked.last().foto?.dados)
        assertEquals(false, chat.turns.single().copy(foto = dev.johnlaff.neko.ui.SentPhoto(null)).canRetry)
    }

    @Test fun whatSheReadIsDoneWhenSheMovesOn() {
        val chat = Mia2Chat()
        chat.turns = listOf(dev.johnlaff.neko.ui.Mia2Turno(1, "E dezembro?"))
        Fakes.mia2Telas.answers.getValue("pensando").forEach { chat.take(1, it) }
        assertEquals(listOf("Planilha" to true, "Parcelas" to true, "Faturas" to false), chat.steps.map { it.nome to it.done })
        assertEquals("Lendo as faturas…", chat.status)
    }

    @Test fun theMonthsCapKeepsTheQuestionForWhenSheIsBack() = runBlocking {
        val chat = Mia2Chat()
        chat.ask("Oi", this, Talk { listOf(Mia2Line("erro", motivo = "limite_mes")).asFlow() })
        coroutineContext.job.children.forEach { it.join() }
        assertTrue(chat.limited)
        assertEquals("descansa", chat.turns.single().end)
    }

    @Test fun aDroppedConnectionIsNotHerFailure() = runBlocking {
        val chat = Mia2Chat()
        chat.ask("Oi", this, Talk { flow { emit(Mia2Line("parcial", id = "m1", texto = "Ou")); throw java.io.IOException("reset") } })
        coroutineContext.job.children.forEach { it.join() }
        assertEquals("rede", chat.turns.single().end)
    }

    @Test fun aRedoStartsTheAnswerOver() {
        val chat = Mia2Chat()
        chat.turns = listOf(dev.johnlaff.neko.ui.Mia2Turno(1, "Oi", listOf(Mia2Texto("m1", "R$ 320", emptyMap()))))
        chat.take(1, Mia2Line("refazendo"))
        assertTrue(chat.turns.single().parts.isEmpty())
    }

    /** Too long, or with a memory that was turned off: what she wrote stays, and the way on is a new one. */
    @Test fun aConversationThatCannotGoOnSaysWhy() = runBlocking {
        for ((motivo, end) in listOf("limite_conversa" to "cheia", "lembrancas" to "lembrancas")) {
            val chat = Mia2Chat()
            chat.ask("Oi", this, Talk { flowOf(Mia2Line("erro", motivo = motivo)) })
            coroutineContext.job.children.forEach { it.join() }
            assertEquals(end, chat.turns.single().end)
            assertEquals(false, chat.turns.single().canRetry)
        }
    }

    @Test fun herTextIsParagraphsAndListsOnly() {
        assertEquals(
            listOf(
                Mia2Block(false, listOf("Outubro fechou em **R$ 4.180,40**.")),
                Mia2Block(true, listOf("Faturas: R$ 3.020,15", "Pix: R$ 1.160,25")),
                Mia2Block(false, listOf("Resumo", "Novembro vai melhor.")),
            ),
            mia2Blocks("Outubro fechou em **R$ 4.180,40**.\n\n- Faturas: R$ 3.020,15\n* Pix: R$ 1.160,25\n\n## Resumo\nNovembro vai melhor."),
        )
        // A bold still being written shows plain until it closes.
        assertEquals(listOf(Mia2Block(false, listOf("Você tem R$ 1."))), mia2Blocks("Você tem **R$ 1."))
    }

    @Test fun aTypedQuestionIsNotSuggestedAgain() {
        assertTrue(MiaWords.nextQuestions(listOf("como foram meus últimos 6 meses")).none { it.startsWith("Como foram") })
    }

    /** posso_comprar's verdict, as the site's tests write it: it comes before her words, and what to ask next follows it. */
    @Test fun readsThePurchaseVerdict() = runBlocking {
        val chat = Mia2Chat()
        chat.ask("Posso comprar uma cadeira de R$ 600 em 3x?", this, Talk { lines("mia2-compra.ndjson").asFlow() })
        coroutineContext.job.children.forEach { it.join() }
        val t = chat.turns.single()
        val v = t.parts[0] as dev.johnlaff.neko.ui.Mia2Veredicto
        assertEquals("aperta", v.veredito)
        assertEquals(600.0, v.valor, 0.0)
        assertEquals(3, v.parcelas)
        assertEquals("cartao", v.meio)
        assertTrue(t.parts[1] is Mia2Texto)
        assertEquals("Azul", v.cartao)
        assertEquals(60, v.dura)
        assertEquals("R$\u00A0600,00 em 3x no Azul, dura uns 5 anos", MiaWords.purchaseLabel(v))
        assertEquals("R$\u00A0600,00 em 3x no Azul, se consome logo", MiaWords.purchaseLabel(v.copy(dura = 0)))
        assertEquals("R$\u00A0600,00 em 3x no Azul, dura uns 6 meses", MiaWords.purchaseLabel(v.copy(dura = 6)))
        assertEquals("R$\u00A0600,00 em 3x no Azul, dura um ano", MiaWords.purchaseLabel(v.copy(dura = 12)))
        // Never rounded: 18 months is not "2 anos", or a split in 20x would seem to break the rule it shows.
        assertEquals("R$\u00A0600,00 em 3x no Azul, dura uns 18 meses", MiaWords.purchaseLabel(v.copy(dura = 18)))
        assertEquals("R$\u00A0600,00 em 3x no Azul", MiaWords.purchaseLabel(v.copy(dura = null)))
        assertEquals("R$\u00A0600,00 à vista no cartão", MiaWords.purchaseLabel(v.copy(parcelas = 1, cartao = null)))
        val asked = chat.turns.map { it.pergunta }
        // Pix first, the method's way, then in one parcel.
        assertEquals(listOf("E no Pix?", "E em 1x no cartão?"), MiaWords.nextQuestions(asked, compra = lastPurchase(chat.turns)))
        // A follow-up that failed keeps the purchase's ways on; one that ended well without a purchase does not.
        val failed = dev.johnlaff.neko.ui.Mia2Turno(2, "E no Pix?", end = "falhou")
        assertEquals(v, lastPurchase(chat.turns + failed))
        assertNull(lastPurchase(chat.turns + failed.copy(end = null)))
        // Splitting it names the purchase over the field.
        val parcel = MiaWords.FILLS.getValue("E se eu parcelar…?")
        assertEquals(
            "Em quantas vezes os R$\u00A0600,00 no Azul, e quanto tempo dura. Ex.: em 5x, dura uns 8 anos.",
            MiaWords.hintFor(parcel, v),
        )
        assertEquals("E no Pix?", MiaWords.nextQuestions(asked, compra = v.copy(parcelas = 1)).first())
        // "Não cabe" at once: parcel it (if it lasts), or set more aside; in parcels, only the latter.
        val no = v.copy(veredito = "nao_cabe", parcelas = 1)
        assertEquals(listOf("E se eu parcelar…?", "Como guardo mais este mês?"), MiaWords.nextQuestions(asked, compra = no))
        // After a Pix that fits: another purchase, never what its answer just said.
        val pix = MiaWords.nextQuestions(asked, compra = v.copy(veredito = "cabe", meio = "pix", parcelas = 1))
        assertEquals(MiaWords.FILL, pix.first())
        assertTrue("Quanto ainda cabe este mês?" !in pix)
        assertEquals("Como guardo mais este mês?", MiaWords.nextQuestions(asked, compra = no.copy(parcelas = 3)).first())
        assertEquals("R$\u00A0600,00 no Pix", MiaWords.purchaseLabel(v.copy(meio = "pix", parcelas = 1)))
    }

    @Test fun theStartOfAPurchaseIsNotAQuestion() {
        assertTrue(MiaWords.onlyStem("Posso comprar "))
        assertTrue(!MiaWords.onlyStem("Posso comprar um tênis"))
        assertTrue(MiaWords.onlyStem("E se eu parcelar em "))
        // The hint stays while the question is written, so nothing jumps under the thumb.
        assertEquals(MiaWords.FILLS.getValue(MiaWords.FILL).hint, MiaWords.fillOf("Posso comprar um tênis de 400")?.hint)
        assertTrue(MiaWords.fillOf("E se eu parcelar em 5x")!!.hint.startsWith("Em quantas vezes"))
        assertNull(MiaWords.fillOf("Quanto ainda cabe?"))
    }

    @Test fun possoComprarIsOfferedUntilAPurchaseIsAsked() {
        assertEquals(MiaWords.FILL, MiaWords.starters()[1])
        assertTrue(MiaWords.FILL in MiaWords.nextQuestions(listOf("Quanto ainda cabe este mês?")))
        assertTrue(MiaWords.FILL !in MiaWords.nextQuestions(listOf("posso comprar um tênis de R$ 400 em 2x?")))
    }
}
