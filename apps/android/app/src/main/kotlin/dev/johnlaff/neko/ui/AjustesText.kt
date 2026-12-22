package dev.johnlaff.neko.ui

import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.BanksView
import dev.johnlaff.neko.data.PersonSetting
import dev.johnlaff.neko.ui.Format.money

/* How each part of Ajustes stands now, under its name in the list (web/ajustes/Index.tsx). */

internal fun personLine(p: PersonSetting): String = listOfNotNull(
    when (p.cards.size) {
        0 -> null
        1 -> cardText(p.cards.first())
        else -> "${p.cards.size} cartões"
    },
    if (p.splits > 0) countOf(p.splits, "compra dividida", "compras divididas") else null,
).joinToString(" · ").ifEmpty { "Nenhuma compra dividida" }

internal fun todayLine(v: AjustesView): String {
    val previsto = v.previsto?.takeIf { it.on }
    val ceiling = v.settings.cycleBudget
    return when {
        previsto != null -> "Diário previsto de ${money(previsto.value)} por dia"
        ceiling != null -> "Teto de ${money(ceiling)} · cartões e Pix"
        else -> "Fatura do cartão principal · ${v.settings.usualCard ?: v.autoCard ?: "automático"}"
    }
}

/** On unless the owner turned it off, also in a copy kept from before the switch existed. */
internal val AjustesView.writes get() = settings.writing ?: true

internal fun sheetLine(v: AjustesView): String = listOfNotNull(
    if (v.writes) "Você confirma cada um" else "Lançar está desligado",
    v.previsto?.let { "Diário previsto ${if (it.on) "ligado" else "desligado"}" },
).joinToString(" · ")

internal fun cardsLine(v: AjustesView): String {
    if (v.cards.isEmpty()) return "Nenhum cartão na planilha"
    val more = if (v.cards.any { it.closingEstimated }) listOf("fechamento estimado")
    else v.people.filter { it.cards.isNotEmpty() }.map { "${it.cards.size} de ${it.name}" }
    return (listOf(countOf(v.cards.size, "cartão", "cartões")) + more).joinToString(" · ")
}

internal fun banksLine(b: BanksView?): String {
    if (b == null) return "Só leitura, pelo Meu Pluggy"
    if (b.items.isEmpty()) return "Nenhum banco ligado"
    val failed = b.items.filter { it.error != null }
    if (failed.isNotEmpty()) return "${listed(failed.map { it.label })} não ${if (failed.size == 1) "leu" else "leram"} da última vez"
    val names = listed(b.items.map { it.label })
    // The oldest reading speaks for all of them; one never read leaves them all without.
    val at = b.items.map { it.syncedAt.orEmpty() }.min()
    return if (at.isEmpty()) "$names · ainda sem leitura"
    else "$names · ${if (b.items.size == 1) "lido" else "lidos"} ${readAtText(at)}"
}

internal fun devicesLine(n: Int): String =
    if (n > 0) "${countOf(n, "aparelho", "aparelhos")} com o Neko aberto" else "Aparelhos com o Neko aberto"

private const val PERSON = "pessoa:"

internal fun personPage(name: String) = PERSON + name

/** Whose page it is; null for someone new, and for every other page. */
internal fun personOf(page: String): String? = if (page.startsWith(PERSON)) page.removePrefix(PERSON) else null

/** A page's name on top of it (web/ajustes/search.ts). */
internal fun ajustesTitle(page: String): String = personOf(page) ?: when (page) {
    "voce" -> "Você"
    "pessoa" -> "Adicionar pessoa"
    "hoje" -> "Cálculo de Hoje"
    "planilha" -> "Planilha e lançamentos"
    "cartoes" -> "Cartões"
    "bancos" -> "Bancos e contas"
    "mia" -> "Mia"
    "avisos" -> "Notificações e atalhos"
    "seguranca" -> "Segurança e acesso"
    "uso" -> "Uso do Neko"
    "ajuda" -> "Ajuda"
    else -> "Ajustes"
}
