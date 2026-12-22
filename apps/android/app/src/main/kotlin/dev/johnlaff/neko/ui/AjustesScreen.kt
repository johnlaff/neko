package dev.johnlaff.neko.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.Person
import dev.johnlaff.neko.data.PersonSetting
import dev.johnlaff.neko.data.UserSettings
import kotlinx.coroutines.CoroutineScope
import kotlinx.serialization.json.JsonObject

/** What Ajustes changes, each saved by itself and answered when it is (AppModel). */
class AjustesActions(
    val patch: (JsonObject, (Throwable?) -> Unit) -> Unit = { _, _ -> },
    /** The name they had (null when new), the person, their photo on this phone. */
    val savePerson: (PersonSetting?, Person, String?, (Throwable?) -> Unit) -> Unit = { _, _, _, _ -> },
    val removePerson: (String, (Throwable?) -> Unit) -> Unit = { _, _ -> },
    /** The owner's name and photo. */
    val saveOwner: (String, String?, (Throwable?) -> Unit) -> Unit = { _, _, _ -> },
    /** The photos as kept, by [dev.johnlaff.neko.data.normalizeName]. */
    val photos: Map<String, String> = emptyMap(),
    val logout: () -> Unit = {},
)

/**
 * Where Ajustes is: its list ("") or a page over it, the last one on screen. A way in from another
 * screen opens the page alone, so the way back returns there, as the site's history does.
 */
@Stable
class AjustesPlaces(start: List<String> = listOf("")) {
    internal val pages = mutableStateListOf<String>().apply { addAll(start) }

    /** The page that just closed: the row that opened it takes the focus back. */
    internal var returned by mutableStateOf<String?>(null)
        private set

    internal val now get() = pages.last()

    fun start(page: String = "") {
        returned = null
        pages.clear()
        pages += page
    }

    internal fun open(page: String) {
        returned = null
        pages += page
    }

    /** [to]: the row that takes the focus, when the one that opened the page has another name now. */
    internal fun close(to: String? = null) {
        val page = pages.removeAt(pages.lastIndex)
        returned = to ?: page
    }
}

@Composable
fun rememberAjustesPlaces(page: String = ""): AjustesPlaces =
    rememberSaveable(saver = listSaver({ it.pages.toList() }, { AjustesPlaces(it) })) { AjustesPlaces(listOf(page)) }

/** What a page of Ajustes works with, beside its own settings. */
internal class Ajustes(
    val actions: AjustesActions,
    val open: (String) -> Unit,
    val back: () -> Unit,
    /** Back, with the focus on that page's row: its person was just renamed, or is gone. */
    val leave: (String) -> Unit,
    /** The page that just closed. */
    val returned: String?,
    val reminders: RemindersSwitch,
    val devices: DevicesList,
    val lock: LockSwitch,
    val banks: BanksList,
    val usage: UsageList,
    val purchases: PurchasesSwitch,
    val launcher: Launcher?,
    /** The Diário previsto on its way to the sheet, whatever page is open meanwhile. */
    val filling: Action,
    val onMia: ((MiaPlace) -> Unit)?,
    /** The ceiling taken off in this visit, so choosing it again starts from it. */
    val lastCeiling: MutableState<Long?>,
    /** Says what was done to the sheet, with its Desfazer. */
    val say: (Toast) -> Unit,
)

/**
 * The site's Ajustes (web/ajustes/Index.tsx): who, then each part with how it stands now, and a
 * page for each. A switch or a choice saves as it is made; a name, a day and an amount have Salvar.
 */
@Composable
fun AjustesScreen(
    state: ScreenState<AjustesView>,
    onRefresh: () -> Unit,
    actions: AjustesActions = AjustesActions(),
    places: AjustesPlaces = rememberAjustesPlaces(),
    reminders: RemindersSwitch = RemindersSwitch(),
    devices: DevicesList = DevicesList(),
    lock: LockSwitch = LockSwitch(),
    banks: BanksList = BanksList(),
    /** The Diário previsto's fill, and its Desfazer. */
    launcher: Launcher? = null,
    /** What the bar at the bottom says, here and on Hoje. */
    launches: Launches = rememberLaunches(),
    /** Where a write to the sheet runs: one that outlives Ajustes still says how it went. */
    scope: CoroutineScope = rememberCoroutineScope(),
    usage: UsageList = UsageList(),
    purchases: PurchasesSwitch = PurchasesSwitch(),
    /** Back to where Ajustes was opened from. */
    onBack: () -> Unit = {},
    /** Opens one of Mia's pages; null while she is off, when there is nothing of hers to set. */
    onMia: ((MiaPlace) -> Unit)? = null,
) {
    val lastCeiling = remember { mutableStateOf<Long?>(null) }
    val saved = rememberSaveableStateHolder()
    val slot = { depth: Int, page: String -> "$depth|$page" }
    val leave = { to: String? ->
        if (places.pages.size > 1) {
            // What the page kept (what was typed, its scroll) goes with it: opened again, it starts over.
            saved.removeState(slot(places.pages.lastIndex, places.now))
            places.close(to)
        } else onBack()
    }
    val back = { leave(null) }
    BackHandler(enabled = places.pages.size > 1) { back() }
    val filling = remember { Action(scope) }
    val a = Ajustes(
        actions, places::open, back, leave, places.returned, reminders, devices, lock, banks, usage, purchases, launcher, filling, onMia,
        lastCeiling, launches::say,
    )
    val shift = with(LocalDensity.current) { 24.dp.roundToPx() }
    Box(Modifier.fillMaxSize()) {
        AnimatedContent(
            places.pages.lastIndex to places.now,
            contentKey = { (depth, page) -> slot(depth, page) },
            transitionSpec = { pageChange(targetState.first > initialState.first, shift) },
            label = "ajustes",
        ) { (depth, page) ->
            saved.SaveableStateProvider(slot(depth, page)) {
                ScreenFrame(
                    "Ajustes", state, { "" }, onRefresh,
                    // A page reached from Hoje's top: the way back before the title, no tabs under it on a phone.
                    onBack = back,
                    page = if (page.isEmpty()) null else Page(ajustesTitle(page), dock = false, long = true, onBack = back),
                ) { v ->
                    when (page) {
                        "" -> index(v, a)
                        "voce" -> page { YouPage(v.settings, a) }
                        "hoje" -> page { TodayPage(v, a) }
                        "planilha" -> page { SheetPage(v, a) }
                        "cartoes" -> cards(v, a)
                        "bancos" -> banks(v.cards.map { it.name }, a)
                        "mia" -> page { MiaRows(a) }
                        "avisos" -> page { NoticesPage(v, a) }
                        "seguranca" -> page { SecurityPage(a) }
                        "uso" -> page { UsagePage(a.usage) }
                        "ajuda" -> page { HelpPage(v.settings, a) }
                        else -> page { PersonForm(v, personOf(page), a) }
                    }
                }
            }
        }
        UndoBar(
            launches.toast, launcher, launches::say,
            // No tab bar under the page on a phone: Desfazer sits at the bottom.
            Modifier.align(Alignment.BottomCenter).navigationBarsPadding()
                .padding(start = 16.dp, end = 16.dp, bottom = if (LocalRail.current) 24.dp else 16.dp),
        )
    }
}

/** A row of the list: what it opens is also what gives it the focus back. */
private class Row(val page: String, val title: String, val sub: String, val ask: String? = null, val icon: @Composable () -> Unit)

@Composable
private fun PageRows(rows: List<Row>, a: Ajustes, lead: androidx.compose.ui.unit.Dp = 50.dp) = RowsPanel(rows, id = { _, r -> r.page }, lead = lead) { r ->
    NavRow(r.title, r.sub, { a.open(r.page) }, modifier = Modifier.takesFocus(a.returned == r.page), ask = r.ask, icon = r.icon)
}

/** Ajustes' own list: who, the money, this phone, and the rest. */
private fun Panels.index(v: AjustesView, a: Ajustes) {
    item { YouCard(v.settings, a) }
    item {
        SetGroup("Pessoas") {
            PageRows(
                v.people.map { p -> Row(personPage(p.name), p.name, personLine(p)) { PersonAvatar(p.name, color = PersonColor.of(p.color)) } } +
                    Row("pessoa", "Adicionar pessoa", "Para dividir compras e mandar a conta") { RoundGlyph(PlusIcon) },
                a, lead = 48.dp,
            )
        }
    }
    item {
        val b = a.banks.view
        PageRows(
            listOfNotNull(
                Row("hoje", "Cálculo de Hoje", todayLine(v)) { SetTile(TargetIcon, Tint.Jade) },
                Row("planilha", "Planilha e lançamentos", sheetLine(v)) { SetTile(TableIcon, Tint.Amber) },
                Row("cartoes", "Cartões", cardsLine(v), "Confirmar".takeIf { v.cards.any { it.closingEstimated } }) { SetTile(CardIcon, Tint.Purple) },
                Row("bancos", "Bancos e contas", banksLine(b)) { SetTile(BankIcon, Tint.Blue) }
                    .takeIf { b == null || b.configured || b.items.isNotEmpty() },
            ),
            a,
        )
    }
    column()
    item {
        PageRows(
            listOfNotNull(
                Row("mia", MiaWords.Settings.TITLE, MiaWords.Settings.LINE) { SetTile(TalksIcon, Tint.Neutral) }.takeIf { a.onMia != null },
                Row(
                    "avisos", "Notificações e atalhos",
                    if (a.reminders.on) "Lembrete às ${a.reminders.hour}h neste aparelho" else "Desligadas neste aparelho",
                ) { SetTile(BellIcon, Tint.Neutral) },
                Row("seguranca", "Segurança e acesso", securityLine(a)) { SetTile(LockIcon, Tint.Neutral) },
            ),
            a,
        )
    }
    item { About(a) }
    item {
        var leaving by remember { mutableStateOf(false) }
        Box(Modifier.padding(top = 4.dp)) {
            DangerAction(
                "Sair deste aparelho", "Sair deste aparelho?",
                "Para voltar, entre de novo com a chave de acesso. As fotos guardadas aqui são apagadas.",
                "Sair", LogoutIcon, busy = leaving, centred = true,
            ) {
                leaving = true
                a.actions.logout()
            }
        }
    }
}

/** The lock is of this phone only, so it leads; without it, the same line as the site. */
private fun securityLine(a: Ajustes): String {
    val n = a.devices.list?.size ?: 0
    return if (!a.lock.on) devicesLine(n) else if (n > 0) "Bloqueio com digital · ${countOf(n, "aparelho", "aparelhos")}" else "Bloqueio com digital"
}

@Composable
private fun YouCard(s: UserSettings, a: Ajustes) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(Radii.panel)
    Row(
        Modifier.fillMaxWidth().clip(shape).background(l.surface).border(1.dp, l.border, shape).takesFocus(a.returned == "voce")
            .clickable(role = Role.Button) { a.open("voce") }.padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        OwnAvatar(s.ownName)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(s.ownName.ifEmpty { "Você" }, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
            Text("Nome e foto", color = l.muted, style = MaterialTheme.typography.labelMedium)
        }
        Onward()
    }
}

/** A row's icon on the quiet circle, the size of a person's initial beside it. */
@Composable
private fun RoundGlyph(icon: androidx.compose.ui.graphics.vector.ImageVector) {
    val l = LocalLedger.current
    Box(Modifier.size(36.dp).background(l.surface2, CircleShape), contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, tint = l.text, modifier = Modifier.size(18.dp))
    }
}

@Composable
private fun About(a: Ajustes) {
    val context = LocalContext.current
    RowsPanel(listOf("ajuda", "privacidade"), id = { _, x -> x }, lead = 50.dp) { x ->
        if (x == "ajuda") NavRow(
            "Ajuda", "Como o Neko calcula e as dicas", { a.open("ajuda") }, modifier = Modifier.takesFocus(a.returned == "ajuda"),
        ) { SetTile(HelpIcon, Tint.Neutral) }
        else NavRow("Privacidade", "O que o Neko guarda e por quanto tempo", { context.open(PRIVACY_URL) }) { SetTile(InfoIcon, Tint.Neutral) }
    }
}

internal val PRIVACY_URL = "${dev.johnlaff.neko.BuildConfig.NEKO_URL}/privacidade"

/** Ajustes › Mia: her pages, as the site lists them. */
@Composable
private fun MiaRows(a: Ajustes) {
    RowsPanel(
        listOf(
            MiaPlace.Memories to MiaWords.Settings.MEMORY,
            MiaPlace.Talks to MiaWords.Settings.TALKS,
            MiaPlace.About to MiaWords.Settings.ABOUT,
        ),
        id = { _, (place, _) -> place }, lead = 0.dp,
    ) { (place, title) ->
        SetLine(title, null, Modifier.clickable(role = Role.Button) { a.onMia?.invoke(place) }) { Onward() }
    }
}
