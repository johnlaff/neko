package dev.johnlaff.neko.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.snapping.SnapLayoutInfoProvider
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.offset
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.BankLine
import dev.johnlaff.neko.data.BuyGroup
import dev.johnlaff.neko.data.InvoiceMonth
import dev.johnlaff.neko.data.InvoiceRow
import dev.johnlaff.neko.data.InvoicesView
import dev.johnlaff.neko.data.Owed
import dev.johnlaff.neko.data.OwedItem
import dev.johnlaff.neko.data.ParcelPlan
import dev.johnlaff.neko.data.PointsMonth
import dev.johnlaff.neko.data.PointsRow
import dev.johnlaff.neko.data.SentReading
import dev.johnlaff.neko.data.SentVouchers
import dev.johnlaff.neko.data.Subscription
import dev.johnlaff.neko.data.SubscriptionMark
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.days
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.shortDate
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * What Faturas asks the Worker to change, each answering `after(true)` once saved and
 * `after(false)` when it did not save. The screenshots leave them all as no-ops that say saved.
 */
class FaturasActions(
    /** A subscription's decision (null leaves it), or "Não é assinatura" (hidden); then Faturas read again. */
    val subscription: (key: String, mark: SubscriptionMark?, hidden: Boolean?, after: (Boolean) -> Unit) -> Unit = { _, _, _, a -> a(true) },
    /** A decision in Revisar, saved without reading Faturas again. */
    val review: (key: String, mark: SubscriptionMark, after: (Boolean) -> Unit) -> Unit = { _, _, a -> a(true) },
    /** The review ended or was left: Faturas read again with its decisions. */
    val reviewed: () -> Unit = {},
    /** Whose a purchase is (person null: yours), and their part of each charge when split. */
    val owner: (key: String, person: String?, share: Long?, after: (Boolean) -> Unit) -> Unit = { _, _, _, a -> a(true) },
    /** When a person's part goes into the sheet: on the due day, or when their Pix lands. */
    val person: (person: String, onArrival: Boolean, after: (Boolean) -> Unit) -> Unit = { _, _, a -> a(true) },
    /** What was read on Livelo's own page, kept by the Worker. */
    val points: (read: SentReading, after: (Boolean) -> Unit) -> Unit = { _, a -> a(true) },
    /** What was read on Alelo's own site, kept by the Worker. */
    val vouchers: (read: SentVouchers, after: (Boolean) -> Unit) -> Unit = { _, a -> a(true) },
)

private const val PARCELAS = "parcelas"
private const val ASSINATURAS = "assinaturas"
private const val REVISAR = "revisar"
private const val PONTOS = "pontos"
private const val ALELO = "alelo"
private const val CARTAO = "cartao:"
private const val PESSOA = "pessoa:"

/**
 * Where Faturas is, as the site's URL says it: the month (null for the current one) and the page
 * open over it (`cartao:<card>`, `pessoa:<name>`, `parcelas`, `assinaturas`, `revisar`, `pontos`,
 * `alelo`), null for the month's bills.
 */
private data class Place(val month: String?, val page: String?)

/** The way back, step by step: each page goes back to the one that opened it. */
@Composable
private fun rememberPlaces(month: String?, page: String?): SnapshotStateList<Place> = rememberSaveable(
    saver = listSaver(
        save = { places -> places.flatMap { listOf(it.month, it.page) } },
        restore = { l -> mutableStateListOf<Place>().apply { l.chunked(2).forEach { (m, p) -> add(Place(m, p)) } } },
    ),
) {
    mutableStateListOf(Place(month, null)).apply {
        if (page == REVISAR) add(Place(month, ASSINATURAS))
        if (page != null) add(Place(month, page))
    }
}

/** What a page needs from the screen, beside its own month: where to go, and what to change. */
private class Faturas(
    val state: ScreenState<InvoicesView>,
    val onRefresh: () -> Unit,
    val onAjustes: (String) -> Unit,
    val onHoje: () -> Unit,
    val actions: FaturasActions,
    val statement: StatementRead?,
    val onStatement: (String) -> Unit,
    val open: (month: String?, page: String) -> Unit,
    val pick: (month: String) -> Unit,
    val back: () -> Unit,
    /** The page that just closed: what opened it takes the focus back. */
    val returned: String? = null,
) {
    /** The month a place is on: its own, the current one, or the last there is. */
    fun month(at: Place): InvoiceMonth? {
        val v = state.view ?: return null
        return v.months.firstOrNull { it.key == (at.month ?: v.current) } ?: v.months.lastOrNull()
    }
}

/**
 * The site's Faturas (web/screens/Faturas.tsx): what leaves the account in a month, each bill as
 * its bank's card, and the months. A card, a person, the parcels, the subscriptions, their review
 * Livelo's points and Alelo's cards open pages of their own over it, which back closes one by one; a
 * purchase, a plan and a subscription open a sheet.
 */
@Composable
fun FaturasScreen(
    state: ScreenState<InvoicesView>,
    onRefresh: () -> Unit,
    onAjustes: (String) -> Unit,
    /** Para lançar lives on Hoje: where a bill the bank disagrees with gets fixed. */
    onHoje: () -> Unit = {},
    actions: FaturasActions = FaturasActions(),
    /** The bank's bill PDF read, kept by the model so it outlives the screen; null keeps the option out. */
    statement: StatementRead? = null,
    /** Reads the bank's bill PDF (base64). */
    onStatement: (String) -> Unit = {},
    /** A review is open: its answers take the tabs' place at the bottom of a phone. */
    onReview: (Boolean) -> Unit = {},
    /** Where it opens: a month (`yyyy-MM`), and a page over it, as [Place] writes them. */
    startMonth: String? = null,
    startPage: String? = null,
    /** Goes up at each tap on Faturas' own tab while it is open: back to its start, as the site's link. */
    home: Int = 0,
    /** A bill Mia read asked for this month; taken once. */
    ask: MonthAsk? = null,
    onAsked: () -> Unit = {},
) {
    val places = rememberPlaces(startMonth, startPage)
    val saved = rememberSaveableStateHolder()
    val slot = { depth: Int, at: Place -> "$depth|${at.page}" }
    var returned by remember { mutableStateOf<String?>(null) }
    val back = {
        if (places.size > 1) {
            // What the page kept (its scroll, its filter) goes with it: opened again, it starts over.
            saved.removeState(slot(places.lastIndex, places.last()))
            returned = places.removeAt(places.lastIndex).page
        }
    }
    var homed by rememberSaveable { mutableIntStateOf(home) }
    LaunchedEffect(home) {
        if (home == homed) return@LaunchedEffect
        homed = home
        while (places.size > 1) back()
        returned = null
        places[0] = Place(null, null)
    }
    LaunchedEffect(ask) {
        if (ask == null) return@LaunchedEffect
        while (places.size > 1) back()
        returned = null
        places[0] = Place(ask.key, null)
        onAsked()
    }
    BackHandler(enabled = places.size > 1) { back() }
    val reviewing = places.last().page == REVISAR
    LaunchedEffect(reviewing) { onReview(reviewing) }
    val f = Faturas(
        state, onRefresh, onAjustes, onHoje, actions, statement, onStatement,
        open = { month, page ->
            returned = null
            places += Place(month, page)
        },
        pick = { month ->
            returned = null
            places[places.lastIndex] = places.last().copy(month = month)
        },
        back = back,
        returned = returned,
    )
    val shift = with(LocalDensity.current) { 24.dp.roundToPx() }
    AnimatedContent(
        places.lastIndex to places.last(),
        contentKey = { (depth, at) -> slot(depth, at) },
        transitionSpec = { pageChange(targetState.first > initialState.first, shift) },
        label = "place",
    ) { (depth, at) ->
        saved.SaveableStateProvider(slot(depth, at)) {
            when {
                at.page == null -> Bills(f, at)
                at.page == PARCELAS -> ParcelsPage(f, at)
                at.page == ASSINATURAS -> SubscriptionsPage(f, at)
                at.page == REVISAR -> ReviewPage(f)
                at.page == PONTOS -> PointsPage(f)
                at.page == ALELO -> VouchersPage(f)
                at.page.startsWith(CARTAO) -> CardPage(f, at, at.page.removePrefix(CARTAO))
                else -> PersonPage(f, at, at.page.removePrefix(PESSOA))
            }
        }
    }
}

/** A page's frame: its own head, and what to say when what it was about is not there any more. */
@Composable
private fun Over(
    f: Faturas,
    title: String,
    sub: String? = null,
    right: String? = null,
    dock: Boolean = true,
    /** Set when there is nothing to show (the month moved on, the mark was taken off). */
    gone: String? = null,
    content: Panels.(InvoicesView) -> Unit,
) = ScreenFrame("Faturas", f.state, { it.readAt }, f.onRefresh, page = Page(title, sub, right, dock, onBack = f.back)) { v ->
    if (gone == null) content(v)
    else item { Panel { Text(gone, color = LocalLedger.current.muted) } }
}

/** An open sheet stays open when the phone turns or the app is put away for a while. */
private inline fun <reified T : Any> sheetSaver() = Saver<T?, String>(
    save = { it?.let { v -> Json.encodeToString(v) } },
    restore = { Json.decodeFromString<T>(it) },
)

/** A purchase whose owner is being picked in the "De quem é?" sheet. */
@Serializable
private data class OwnerTarget(
    val key: String,
    /** The bank's text, for its icon. */
    val description: String,
    /** Its name as the rows write it. */
    val name: String,
    val amount: Long,
    /** Under its name: the card and the parcel or the day. */
    val meta: String,
    val current: OwnerNow?,
    val installment: Int?,
    val installments: Int?,
    val monthly: Boolean,
)

/** A purchase on a card's page, for "De quem é?". */
private fun cardTarget(c: InvoiceRow, x: BankLine) = OwnerTarget(
    key = x.key.orEmpty(),
    description = x.description,
    name = bankLineName(x),
    amount = x.amount,
    meta = listOfNotNull(c.card, if (isParcel(x)) "parcela ${x.installment} de ${x.installments}" else x.date?.let(::shortDate)).joinToString(" · "),
    current = x.person?.let { OwnerNow(it, x.part) },
    installment = x.installment,
    installments = x.installments,
    monthly = x.key?.endsWith("|mensal") == true,
)

/** One of a person's purchases, for "De quem é?" from their page. */
private fun personTarget(o: Owed, i: OwedItem) = OwnerTarget(
    key = i.key,
    description = i.description,
    name = itemName(i),
    amount = i.amount,
    meta = listOfNotNull(i.card, itemWhen(i), "valor inteiro".takeIf { i.part < i.amount }).joinToString(" · "),
    current = OwnerNow(o.person, i.part.takeIf { it < i.amount }),
    installment = i.installment,
    installments = i.installments,
    monthly = i.key.endsWith("|mensal"),
)

/** The "De quem é?" sheet, opened by a purchase on a card's or a person's page. */
@Composable
private fun OwnerSheet(t: OwnerTarget?, people: List<String>, actions: FaturasActions, onClose: () -> Unit) {
    if (t == null) return
    Sheet("De quem é?", onClose, item = { ItemHead(t.description, t.name, t.meta, t.amount) }) {
        OwnerForm(
            amount = t.amount,
            current = t.current,
            installment = t.installment,
            installments = t.installments,
            monthly = t.monthly,
            people = people,
            onSave = { person, share, after -> actions.owner(t.key, person, share, after) },
            onDone = onClose,
        )
    }
}

@Composable
private fun CardPage(f: Faturas, at: Place, name: String) {
    val v = f.state.view
    val m = f.month(at)
    val c = m?.cards?.firstOrNull { it.card.equals(name, ignoreCase = true) }
    var owner by rememberSaveable(stateSaver = sheetSaver<OwnerTarget>()) { mutableStateOf(null) }
    Over(
        f, c?.card ?: name, sub = if (c != null && v != null) billTitle(c, v.today) else null,
        gone = if (c == null) "$name não tem fatura em ${m?.let { monthWord(it.key) }.orEmpty()}." else null,
    ) { view ->
        if (c == null) return@Over
        item { key(c.card, m.key) { CardHead(c, view.today, f.onHoje) } }
        column()
        item {
            key(c.card, m.key) {
                val upload: (@Composable () -> Unit)? = f.statement?.takeIf { view.bank != null }?.let { s -> { StatementUpload(s, m.key, f.onStatement, f.pick) } }
                CardLines(c, view.today, view.bank?.syncedAt, { f.open(m.key, PARCELAS) }, upload) { owner = cardTarget(c, it) }
            }
        }
    }
    OwnerSheet(owner, v?.people.orEmpty(), f.actions) { owner = null }
}

@Composable
private fun PersonPage(f: Faturas, at: Place, name: String) {
    val m = f.month(at)
    val o = m?.owed?.firstOrNull { it.person.equals(name, ignoreCase = true) }
    var owner by rememberSaveable(stateSaver = sheetSaver<OwnerTarget>()) { mutableStateOf(null) }
    Over(f, o?.person ?: name, gone = if (o == null) "Nada de $name nas faturas de ${m?.let { monthWord(it.key) }.orEmpty()}." else null) {
        if (o == null) return@Over
        item { key(o.person, m.key) { PersonHead(o, m.key) } }
        column()
        if (o.bills.isNotEmpty() || o.items.isNotEmpty()) {
            item { PersonLines(o, onCard = { f.open(m.key, CARTAO + it) }) { owner = personTarget(o, it) } }
        }
        item { PersonEnters(o, f.actions) }
    }
    OwnerSheet(owner, f.state.view?.people.orEmpty(), f.actions) { owner = null }
}

@Composable
private fun ParcelsPage(f: Faturas, at: Place) {
    val v = f.state.view
    val view = v?.parcels
    // Whose: "" for the owner's.
    var whose by rememberSaveable { mutableStateOf("") }
    var plan by rememberSaveable(stateSaver = sheetSaver<ParcelPlan>()) { mutableStateOf(null) }
    val side = view?.sides?.firstOrNull { it.person.orEmpty() == whose } ?: view?.sides?.firstOrNull()
    Over(f, "Parcelas", gone = if (side == null) "Nenhuma parcela nas faturas." else null) {
        if (view == null || side == null) return@Over
        item {
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                if (view.sides.size > 1) ParcelsSides(view, side) { whose = it }
                ParcelsHero(side, view, f.onHoje)
            }
        }
        column()
        item { key(side.person) { ParcelsList(side, view) { plan = it } } }
        item { key(side.person) { ParcelsEnds(side) } }
    }
    val p = plan
    if (p != null && view != null) {
        Sheet(planName(p.description), { plan = null }, item = { ItemHead(p.description, planName(p.description), planMeta(p), p.amount) }) {
            ParcelDetail(
                p = p,
                side = side?.person,
                month = view.month,
                people = v.people,
                onSave = { person, share, after -> p.key?.let { f.actions.owner(it, person, share, after) } ?: after(false) },
                onCard = {
                    plan = null
                    f.open(view.month, CARTAO + p.card)
                },
                onDone = { plan = null },
            )
        }
    }
}

@Composable
private fun SubscriptionsPage(f: Faturas, at: Place) {
    val subs = f.state.view?.subscriptions
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    var gone by remember { mutableStateOf<Subscription?>(null) }
    Over(f, "Assinaturas", gone = if (subs == null) "Nenhuma assinatura nos seus cartões." else null) {
        if (subs == null) return@Over
        item { SubscriptionsHead(subs) { open = it } }
        column()
        item {
            SubscriptionsList(subs, gone, f.actions, onOpen = { open = it }, onUndone = { gone = null }) {
                f.open(at.month, REVISAR)
            }
        }
    }
    subs?.items?.firstOrNull { it.key == open }?.let { r ->
        val name = subName(r.description)
        Sheet(name, { open = null }, item = { ItemHead(r.description, name, subMeta(r), r.amount, R.drawable.ic_repeat) }) {
            SubscriptionDetail(r, f.state.view.people, f.actions) {
                gone = r
                open = null
            }
        }
    }
}

@Composable
private fun ReviewPage(f: Faturas) {
    val subs = f.state.view?.subscriptions
    if (subs == null || subs.items.isEmpty()) {
        Over(f, "Revisar", gone = "Nenhuma assinatura para revisar.") {}
        return
    }
    val review = rememberReview(subs)
    val going = review.now != null
    Over(f, "Revisar", right = if (going) "${review.at + 1} de ${review.rows.size}" else null, dock = false) {
        item { Review(review, subs, f.actions, f.back) }
        if (going) foot { ReviewFoot(review, f.actions) }
    }
}

@Composable
private fun PointsPage(f: Faturas) {
    val v = f.state.view
    val points = v?.points
    // By name, so a credit that arrives while the sheet is open enters it too.
    var month by rememberSaveable { mutableStateOf<String?>(null) }
    var title by rememberSaveable { mutableStateOf<String?>(null) }
    var expiring by rememberSaveable { mutableStateOf(false) }
    // Saved: turning the phone starts Livelo's page again, and does not close it without a word.
    var signingIn by rememberSaveable { mutableStateOf(false) }
    if (signingIn) LiveloLogin(f.actions.points) { signingIn = false }
    Over(f, "Pontos Livelo", gone = if (points == null) NO_POINTS else null) {
        if (points == null) return@Over
        val pick = { m: PointsMonth, row: PointsRow ->
            month = m.key
            title = row.title
        }
        item { PointsCard(points) }
        item { PointsExpiryCard(points.expiry, onOpen = { expiring = true }, onSee = { signingIn = true }) }
        column()
        points.months.take(OPEN_MONTHS).forEach { m -> item { key(m.key) { PointsMonthRows(m) { pick(m, it) } } } }
        points.months.drop(OPEN_MONTHS).let { if (it.isNotEmpty()) item { PointsOlder(it, pick) } }
        if (points.footnote.isNotEmpty()) item { HistoryFoot(points.footnote) }
    }
    val lapses = points?.expiry?.detail
    if (expiring && lapses != null) PointsLapsesSheet(lapses, { expiring = false }) {
        expiring = false
        signingIn = true
    }
    val p = points?.months?.firstOrNull { it.key == month }?.rows?.firstOrNull { it.detail != null && it.title == title }
    if (p?.detail != null) {
        Sheet(p.title, { title = null }, item = { ItemHead(p.title, p.detail.note, signedPoints(p.points)) { PointsIcon(p.icon, size = 40) } }) {
            PointsCredits(p.detail, v.today)
        }
    }
}

@Composable
private fun VouchersPage(f: Faturas) {
    val vouchers = f.state.view?.vouchers
    var picked by rememberSaveable { mutableStateOf(VoucherFilter.Tudo) }
    // Saved: turning the phone starts Alelo's site again, and does not close it without a word.
    var signingIn by rememberSaveable { mutableStateOf(false) }
    if (signingIn) AleloLogin(vouchers?.source.orEmpty(), f.actions.vouchers) { signingIn = false }
    Over(f, "Alelo", gone = if (vouchers == null) NO_VOUCHERS else null) {
        if (vouchers == null) return@Over
        if (vouchers.cards.isEmpty()) return@Over item { VouchersUnread { signingIn = true } }
        item { VoucherCards(vouchers) { signingIn = true } }
        item { VoucherNext(vouchers) }
        column()
        val both = vouchers.cards.distinctBy { it.kind }.size > 1
        // A new reading may leave one card, and then there is nothing to choose.
        val filter = if (both) picked else VoucherFilter.Tudo
        if (both && vouchers.months.isNotEmpty()) item {
            Segments("O que mostrar no extrato", VoucherFilter.entries.map { Segment(it, it.label) }, filter, { picked = it })
        }
        val months = vouchers.months.filter { m -> m.rows.any(filter::shows) }
        months.take(OPEN_MONTHS).forEach { m -> item { key(m.key) { VoucherMonthRows(m, filter) } } }
        months.drop(OPEN_MONTHS).let { if (it.isNotEmpty()) item { VouchersOlder(it, filter) } }
        item { HistoryFoot(if (months.isEmpty()) "Nenhum movimento no extrato." else vouchers.footnote) }
    }
}

/** Faturas itself: what leaves the account in a month, each bill as its card, and the months. */
@Composable
private fun Bills(f: Faturas, at: Place) {
    var buying by rememberSaveable { mutableStateOf(false) }
    ScreenFrame("Faturas", f.state, { it.readAt }, f.onRefresh) { v ->
        val m = f.month(at)
        if (!v.hasCards || m == null) {
            item {
                Panel {
                    QuietMark(64.dp)
                    Text("Nenhuma fatura", style = MaterialTheme.typography.headlineSmall)
                    Text(Learn.CARDS_COME_FROM, color = LocalLedger.current.muted)
                }
            }
            return@ScreenFrame
        }
        item { MonthHead(m, v.today, f.returned, f.onHoje) { f.open(m.key, CARTAO + it) } }
        column()
        item { MonthsPanel(v, m, f.pick) }
        val links = linksOf(v, m, f.returned, { f.open(m.key, it) }) { buying = true }
        if (links.isNotEmpty()) item { RowsPanel(links, id = { _, x -> x.key }) { it.row() } }
    }
    val groups = f.state.view?.buyToday.orEmpty()
    if (buying && groups.isNotEmpty()) Sheet("Comprar hoje", { buying = false }) {
        Text("O cartão com mais prazo para pagar vem primeiro.", color = LocalLedger.current.muted)
        Rows(groups, id = { _, g -> "${g.due}-${g.cards}" }) { BuyLine(it) }
        if (groups.any { it.estimated }) Column {
            Text("Dias com ≈ são estimados.", color = LocalLedger.current.muted, style = MaterialTheme.typography.bodySmall)
            TextAction("Corrigir em Ajustes", {
                buying = false
                f.onAjustes("cartoes")
            }, color = LocalLedger.current.text)
        }
    }
}

/** The month's total, how much of it each bank takes, and each bill as its card. */
@Composable
private fun MonthHead(m: InvoiceMonth, today: String, returned: String?, onHoje: () -> Unit, onOpen: (String) -> Unit) {
    val l = LocalLedger.current
    val dark = l.bg.luminance() < 0.5f
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Column(Modifier.padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                "${if (m.past) "Saíram da conta" else "Saem da conta"} em ${monthWord(m.key)}",
                color = l.muted,
                style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.semantics { heading() },
            )
            BigMoney(m.total)
        }
        val billed = m.cards.filter { it.amount > 0 }
        // How much of the month each bank takes; the cards under it say the amounts.
        if (billed.size > 1) Row(
            Modifier.fillMaxWidth().padding(horizontal = 4.dp).height(8.dp).clearAndSetSemantics {},
            horizontalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            billed.forEach { c -> Box(Modifier.weight(c.amount.toFloat()).fillMaxHeight().background(barColor(c.card, dark, picked = true), RoundedCornerShape(4.dp))) }
        }
        if (m.cards.isEmpty()) Text("Nenhuma fatura neste mês.", color = l.muted, modifier = Modifier.padding(horizontal = 4.dp))
        else key(m.key) { Wallet(m, today, returned, onOpen) }
        val wrong = m.cards.filter { it.bank?.disagrees == true }
        wrong.firstOrNull()?.let { first ->
            val gap = first.bank?.gap ?: 0
            // Para lançar has the change for each one: nothing is written without a tap.
            NavNotice(
                if (wrong.size == 1) "${first.card}: o banco tem ${money(kotlin.math.abs(gap))} a ${if (gap > 0) "mais" else "menos"}"
                else "${wrong.size} cartões não batem com o banco",
                "Corrigir em Para lançar",
                onClick = onHoje,
            )
        }
    }
}

private fun barColor(card: String, dark: Boolean, picked: Boolean) =
    Color(paintOf(card).let { if (dark) it.dark else it.light }[if (picked) 1 else 0])

/** One card at a time: a flick goes to the next one, a slow drag to the nearest. */
private class CardSnap(val state: ScrollState, val step: Float, val count: Int, val flick: Float) : SnapLayoutInfoProvider {
    override fun calculateSnapOffset(velocity: Float): Float {
        // The end of the row is the last card's, whatever still peeks beside it.
        val stops = (0 until count).map { minOf(it * step, state.maxValue.toFloat()) }
        val at = state.value.toFloat()
        val to = when {
            velocity > flick -> stops.firstOrNull { it > at + 1 } ?: stops.last()
            velocity < -flick -> stops.lastOrNull { it < at - 1 } ?: 0f
            else -> stops.minBy { kotlin.math.abs(it - at) }
        }
        return to - at
    }

    override fun calculateApproachOffset(velocity: Float, decayOffset: Float) = 0f
}

/** Out to the screen's edges, over the 16 of the page on each side. */
private fun Modifier.bleed(side: Dp) = layout { measurable, c ->
    val px = side.roundToPx()
    val p = measurable.measure(c.offset(horizontal = px * 2).copy(minWidth = 0))
    layout(c.maxWidth, p.height) { p.place(-px, 0) }
}

/** The month's bills as cards, one beside the other; the dots say how many and which is in front. */
@Composable
private fun Wallet(m: InvoiceMonth, today: String, returned: String?, onOpen: (String) -> Unit) {
    val grid = LocalRail.current
    val scale = LocalDensity.current.fontScale
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val room = maxWidth
        if (grid || m.cards.size == 1) {
            // A wide window has room for all of them, in as many columns as fit.
            val gap = 16.dp
            val each = minOf(240.dp * scale, room)
            val across = ((room + gap) / (each + gap)).toInt().coerceAtLeast(1).takeIf { grid } ?: 1
            Column(Modifier.padding(bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(gap)) {
                m.cards.chunked(across).forEach { line ->
                    Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(gap)) {
                        line.forEach { c -> BankCard(c, cardLine(c, today), Modifier.weight(1f).fillMaxHeight().takesFocus(returned == CARTAO + c.card)) { onOpen(c.card) } }
                        repeat(across - line.size) { Box(Modifier.weight(1f)) }
                    }
                }
            }
            return@BoxWithConstraints
        }
        val width = minOf(286.dp * scale, room - 44.dp)
        val gap = 12.dp
        val scroll = rememberScrollState()
        val density = LocalDensity.current
        val step = with(density) { (width + gap).toPx() }
        val flick = with(density) { 400.dp.toPx() }
        val snap = remember(scroll, step, m.cards.size) { CardSnap(scroll, step, m.cards.size, flick) }
        val front by remember(scroll, step, m.cards.size) {
            derivedStateOf {
                if (scroll.maxValue in 1..scroll.value) m.cards.lastIndex
                else Math.round(scroll.value / minOf(step, maxOf(1f, scroll.maxValue / (m.cards.size - 1f)))).coerceIn(0, m.cards.lastIndex)
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            // The room under the cards is their shadows', which a scroller would cut.
            Row(
                Modifier.bleed(16.dp).horizontalScroll(scroll, flingBehavior = rememberSnapFlingBehavior(snap))
                    .padding(start = 16.dp, end = 16.dp, bottom = 12.dp).height(IntrinsicSize.Min),
                horizontalArrangement = Arrangement.spacedBy(gap),
            ) {
                m.cards.forEach { c -> key(c.card) { BankCard(c, cardLine(c, today), Modifier.width(width).fillMaxHeight().takesFocus(returned == CARTAO + c.card)) { onOpen(c.card) } } }
            }
            Dots(m.cards.size, front)
        }
    }
}

/** Which card is in front: a wider dot in ink, the others quiet. */
@Composable
private fun Dots(count: Int, front: Int) {
    val l = LocalLedger.current
    Row(Modifier.fillMaxWidth().clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally)) {
        repeat(count) { i ->
            val on = i == front
            val width by animateDpAsState(if (on) 16.dp else 6.dp, tween(Motion.CHANGE_MS, easing = Motion.Standard), label = "dot")
            val color by animateColorAsState(if (on) l.text else l.borderInput, tween(Motion.CHANGE_MS, easing = Motion.Standard), label = "ink")
            Box(Modifier.width(width).height(6.dp).background(color, CircleShape))
        }
    }
}

/** Every month's bills, split by bank; the months ahead are what the sheet already has. */
@Composable
private fun MonthsPanel(v: InvoicesView, m: InvoiceMonth, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    val dark = l.bg.luminance() < 0.5f
    Panel {
        PanelHead("Por mês") {
            v.average?.let { Text("Média ${money(it)}", color = l.muted, style = MaterialTheme.typography.labelMedium) }
        }
        Columns(
            items = v.months.map { x ->
                val picked = x.key == m.key
                Bar(
                    key = x.key,
                    label = shortMonthWord(x.key),
                    value = x.total,
                    description = "${capitalize(monthWord(x.key))}: ${money(x.total)}${if (x.future) ", já na planilha" else ""}",
                    picked = picked,
                    faint = x.future,
                    parts = if (x.future) emptyList() else x.cards.filter { it.amount > 0 }.map { BarPart(it.amount, barColor(it.card, dark, picked)) },
                )
            },
            onSelect = onPick,
            guide = v.average,
            bills = true,
            description = "Faturas de todos os cartões, por mês de vencimento",
        )
        if (v.months.any { it.future }) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Canvas(Modifier.size(8.dp, 13.dp)) {
                val line = 1.5.dp.toPx()
                drawRoundRect(
                    l.faint, Offset(line / 2, line / 2), Size(size.width - line, size.height - line), CornerRadius(3.dp.toPx()),
                    style = Stroke(line, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 2.dp.toPx()))),
                )
            }
            Text("Meses à frente: o que a planilha já tem", color = l.muted, style = MaterialTheme.typography.labelMedium)
        }
    }
}

/** A way into a page or a sheet, under the months. */
private class LinkRow(val key: String, val row: @Composable () -> Unit)

/** What else there is about the month's bills: the parcels, the subscriptions, the points, VR and VA, each person, where to buy today. */
private fun linksOf(v: InvoicesView, m: InvoiceMonth, returned: String?, open: (String) -> Unit, onBuy: () -> Unit): List<LinkRow> = buildList {
    v.parcels?.let { p ->
        val own = p.sides.firstOrNull { it.person == null }
        add(LinkRow(PARCELAS) {
            NavRow(
                "Parcelas",
                // What its page says on top: the next bills to pay, whatever month is on screen.
                if (own != null) "${countOf(own.count, "compra", "compras")} · ${money(own.now)} em ${monthWord(p.month)}"
                else "${countOf(p.sides.sumOf { it.count }, "compra", "compras")} de outra pessoa",
                { open(PARCELAS) },
                modifier = Modifier.takesFocus(returned == PARCELAS),
            ) { RoundIcon(R.drawable.tab_mes) }
        })
    }
    v.subscriptions?.let { subs ->
        val again = subs.items.firstOrNull { it.again != null }
        add(LinkRow(ASSINATURAS) {
            NavRow(
                "Assinaturas",
                if (again != null) "${subName(again.description)} cobrou de novo"
                else if (subs.items.isEmpty()) "Nenhuma na lista"
                else "${countOf(subs.items.size, "ativa", "ativas")} · ${money(subs.total)} por mês",
                { open(ASSINATURAS) },
                modifier = Modifier.takesFocus(returned == ASSINATURAS),
            ) { RoundIcon(R.drawable.ic_repeat, warn = again != null) }
        })
    }
    v.points?.let { p ->
        add(LinkRow(PONTOS) {
            val soon = p.expiry?.takeIf { it.soon }
            NavRow(
                "Pontos Livelo",
                if (soon != null) pointsExpiring(soon.points, soon.from) else pointsText(p.balance),
                { open(PONTOS) },
                modifier = Modifier.takesFocus(returned == PONTOS),
            ) { PointsIcon("troca", warn = soon != null) }
        })
    }
    v.vouchers?.let { a ->
        add(LinkRow(ALELO) {
            NavRow("Alelo", vouchersLine(a), { open(ALELO) }, modifier = Modifier.takesFocus(returned == ALELO)) {
                RoundIcon(rememberVectorPainter(MealIcon), warn = a.late.isNotEmpty())
            }
        })
    }
    m.owed.forEach { o ->
        add(LinkRow(PESSOA + o.person) {
            NavRow(
                o.person, "${money(o.total)} nas faturas de ${monthWord(m.key)}", { open(PESSOA + o.person) },
                modifier = Modifier.takesFocus(returned == PESSOA + o.person),
            ) { PersonAvatar(o.person) }
        })
    }
    v.buyToday.firstOrNull()?.let { best ->
        add(LinkRow("comprar") {
            NavRow("Comprar hoje", "${best.cards.joinToString(", ")}: paga em ${days(best.payInDays)}", onBuy) { RoundIcon(R.drawable.ic_card) }
        })
    }
}

/** Cards to buy with today: how long each gives to pay, longest first. */
@Composable
private fun BuyLine(g: BuyGroup) = BuyRow(
    name = g.cards.joinToString(", "),
    value = "Paga em ${days(g.payInDays)}",
    meta = "Vence ${shortDate(g.due)} · Melhor dia ${if (g.estimated) "≈ " else ""}${shortDate(g.bestDate)}",
) { CardMark(g.cards.first()) }
