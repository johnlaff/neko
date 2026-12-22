package dev.johnlaff.neko.ui

import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchColors
import androidx.compose.material3.SwitchDefaults
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.role
import androidx.compose.foundation.layout.size
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.BankCard
import dev.johnlaff.neko.data.BankItem
import dev.johnlaff.neko.data.BankLink
import dev.johnlaff.neko.data.BanksView
import dev.johnlaff.neko.data.CardConfig
import dev.johnlaff.neko.data.CardDays
import dev.johnlaff.neko.data.Device
import dev.johnlaff.neko.data.PhoneTrust
import dev.johnlaff.neko.data.UsageSummary
import dev.johnlaff.neko.data.UserSettings
import dev.johnlaff.neko.ui.Format.fromCents
import dev.johnlaff.neko.ui.Format.toCents
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.stateDescription
import dev.johnlaff.neko.R
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** How long typing must pause before a typed field saves on its own, as on the site. */
private const val TYPING_PAUSE = 1200L

private fun badMoney(s: String) = s.isNotBlank() && toCents(s) == null

private fun badDay(s: String?) = !s.isNullOrBlank() && s.trim().toIntOrNull().let { it == null || it !in 1..31 }

/** What the fields hold, as typed. Lives above the list so scrolling never drops an edit. */
class AjustesForm(v: AjustesView) {
    var cards: List<CardConfig> by mutableStateOf(v.cards)
        private set
    private var reviewed = v.settings.reviewed
    var daily by mutableStateOf("")
    var budget by mutableStateOf("")
    var usual by mutableStateOf("")
    val closing = mutableStateMapOf<String, String>()
    val others = mutableStateListOf<String>()
    var writing by mutableStateOf(true)
    /** The writing switch as tapped here, sent until the Worker's settings show it. */
    var tapped by mutableStateOf<Boolean?>(null)
    /** The moments' switch, the same way. */
    var moments by mutableStateOf(true)
    var momentsTapped by mutableStateOf<Boolean?>(null)
    /** Fields left at least once: only those say they are wrong. */
    val left = mutableStateListOf<String>()
    /** Set by a switch, a picker or leaving a field: save without waiting for typing to stop. */
    var now by mutableStateOf(false)
    var lastSent: UserSettings? = null

    fun invalid() = badMoney(daily) || badMoney(budget) || cards.any { badDay(closing[it.name]) }

    /**
     * The settings to send, as the site builds them; null while a field is invalid. Writing only
     * once tapped here: left out, the Worker keeps it, so a stale form never turns it back on.
     */
    fun payload(): UserSettings? = if (invalid()) null else UserSettings(
        dailyForecast = toCents(daily),
        cycleBudget = toCents(budget),
        usualCard = usual.ifEmpty { null },
        othersCards = others.toList(),
        cards = cards.mapNotNull { c ->
            closing[c.name]?.trim()?.takeIf { it.isNotEmpty() }?.let { CardDays(c.name, it.toInt(), c.dueDay) }
        },
        // Checked Conferência points are set on Hoje; saving here keeps them.
        reviewed = reviewed,
        writing = tapped,
        moments = momentsTapped,
    )

    /** Nothing typed or picked waits to be sent. */
    fun idle() = !now && payload() == lastSent

    /** Takes the settings as read (cached, then fresh from the Worker); call only while [idle]. */
    fun load(v: AjustesView) {
        cards = v.cards
        reviewed = v.settings.reviewed
        daily = fromCents(v.settings.dailyForecast)
        budget = fromCents(v.settings.cycleBudget)
        usual = v.settings.usualCard ?: ""
        closing.clear()
        v.settings.cards.forEach { closing[it.name] = it.closingDay.toString() }
        others.clear()
        others.addAll(v.settings.othersCards)
        if (v.settings.writing == tapped) tapped = null
        writing = tapped ?: v.settings.writing ?: true
        if (v.settings.moments == momentsTapped) momentsTapped = null
        moments = momentsTapped ?: v.settings.moments ?: true
        lastSent = payload()
    }

    init {
        load(v)
    }
}

/**
 * The site's Ajustes (web/screens/Ajustes.tsx) as a grouped list that saves itself: a switch or a
 * picker at once, a typed field when it loses focus or a moment after typing stops.
 */
@Composable
fun AjustesScreen(
    state: ScreenState<AjustesView>,
    save: SaveState,
    onRefresh: () -> Unit,
    onSave: (UserSettings) -> Unit,
    onLogout: () -> Unit,
    reminders: RemindersSwitch = RemindersSwitch(),
    devices: DevicesList = DevicesList(),
    lock: LockSwitch = LockSwitch(),
    banks: BanksList = BanksList(),
    restoreReviewed: (suspend () -> Boolean)? = null,
    /** The Diário previsto's fill, and its Desfazer. */
    launcher: Launcher? = null,
    usage: UsageSummary? = null,
    purchases: PurchasesSwitch = PurchasesSwitch(),
    /** Back to Hoje, where Ajustes is opened from; null in the prints of the page alone. */
    onBack: (() -> Unit)? = null,
    /** Opens one of Mia's pages; null while she is off, when there is nothing of hers to set. */
    onMia: ((MiaPlace) -> Unit)? = null,
) {
    var undo by remember { mutableStateOf<Toast?>(null) }
    Box(Modifier.fillMaxSize()) {
    val v = state.view
    val form = remember(v != null) { v?.let(::AjustesForm) }
    // Fresh settings (after the cached ones, or changed on the site) replace the form's, unless an
    // edit still waits to be sent.
    LaunchedEffect(v) {
        if (v != null && form != null && form.idle()) form.load(v)
    }
    val payload = form?.payload()
    LaunchedEffect(payload, form?.now) {
        val f = form ?: return@LaunchedEffect
        val send = payload?.takeIf { it != f.lastSent }
        if (send == null) {
            f.now = false
            return@LaunchedEffect
        }
        if (!f.now) delay(TYPING_PAUSE)
        f.now = false
        f.lastSent = send
        onSave(send)
    }
    ScreenFrame(
        "Ajustes",
        state,
        { "" },
        onRefresh,
        // A page reached from Hoje's top: the way back before the title, no tabs under it on a phone.
        onBack = onBack,
        trailing = {
            // TalkBack says "Salvo" / "Não salvou" without moving focus, as the autosave has no button.
            Box(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
                when (save) {
                    SaveState.Idle -> Unit
                    SaveState.Saving -> Chip("Salvando…", ChipTone.Plain)
                    SaveState.Saved -> Chip("Salvo", ChipTone.Ok)
                    SaveState.Failed -> Chip("Não salvou. Tente de novo", ChipTone.Bad)
                }
            }
        },
    ) { view ->
        val f = form ?: return@ScreenFrame
        // With the Diário previsto on, its value lives in Planilha and the month sets the pace.
        item { Group("Ritmo") { Pace(f, view.dailyAuto, view.previsto?.takeIf { it.on }?.value) } }
        if (f.cards.isNotEmpty()) item { Group("Cartões") { Cards(f) } }
        item {
            Group("Planilha") {
                Writing(f)
                view.previsto?.let { p -> Previsto(p, f.writing, launcher) { id, text -> undo = Toast(text, id) } }
            }
        }
        item { Group("Momentos") { Moments(f) } }
        onMia?.let { open ->
            item {
                Group(MiaWords.Settings.TITLE) {
                    PageRow(MiaWords.Settings.MEMORY) { open(MiaPlace.Memories) }
                    HorizontalDivider(color = LocalLedger.current.border)
                    PageRow(MiaWords.Settings.TALKS) { open(MiaPlace.Talks) }
                    HorizontalDivider(color = LocalLedger.current.border)
                    PageRow(MiaWords.Settings.ABOUT) { open(MiaPlace.About) }
                }
            }
        }
        column()
        banks.view?.takeIf { it.configured || it.items.isNotEmpty() }?.let { b ->
            item {
                Column {
                Group("Bancos") { Banks(b, f.cards.map { it.name }, banks) }
                if (banks.failed) ChangeFailed()
                Text(
                    "O banco só sugere itens em Para lançar; nada vai para a planilha sem você escolher Lançar. O código da conexão fica no Meu Pluggy, na lista das suas conexões.",
                    color = LocalLedger.current.faint,
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.padding(horizontal = 4.dp, vertical = 6.dp),
                )
                }
            }
        }
        item {
            Group("Neste aparelho") {
                Reminders(reminders)
                Purchases(purchases, view.phone)
                Lock(lock)
                if (dev.johnlaff.neko.tile.LancarTile.canAsk) QuickTile()
            }
        }
        devices.list?.takeIf { it.isNotEmpty() }?.let { item { Group("Aparelhos conectados") { Devices(devices) } } }
        usage?.let { item { Group("Uso do Neko") { Usage(it) } } }
        item { Group("Como funciona") { HowItWorks(view.settings.reviewed.size, restoreReviewed) } }
        item {
            Panel {
                Privacy()
                HorizontalDivider(color = LocalLedger.current.border)
                ConfirmAction(
                    "Sair deste aparelho",
                    "Sair deste aparelho?",
                    "Para voltar, entre de novo com a passkey.",
                    onLogout,
                )
            }
        }
    }
    UndoBar(
        undo, launcher, { undo = it },
        // No tab bar under the page on a phone: Desfazer sits at the bottom.
        Modifier.align(Alignment.BottomCenter).navigationBarsPadding()
            .padding(start = 16.dp, end = 16.dp, bottom = if (LocalRail.current) 24.dp else if (onBack != null) 16.dp else 90.dp),
    )
    }
}

/**
 * The phone's own notifications: a setting of this device, not of the account, so it is not saved
 * with the form. The evening hour under it is the account's (the site's push follows it too).
 */
data class RemindersSwitch(
    val on: Boolean = false,
    /** Android refused notifications to the app; only its settings can undo that. */
    val blocked: Boolean = false,
    val hour: Int = 21,
    val onHour: (Int) -> Unit = {},
    val onChange: (Boolean) -> Unit = {},
)

@Composable
private fun Reminders(r: RemindersSwitch) {
    Setting(
        "Notificações",
        when {
            r.blocked -> "Permita as notificações do Neko no Android"
            else -> "Contas de manhã, Para lançar à noite"
        },
        r.blocked,
        // The whole row is the switch: a bigger target, and TalkBack reads the label with the state.
        Modifier.toggleable(r.on, role = Role.Switch, onValueChange = toggled(r.onChange)),
    ) {
        Switch(
            checked = r.on,
            onCheckedChange = null,
            colors = switchColors(),
        )
    }
    if (r.on) Setting("Lembrete da noite", "Os bancos são lidos meia hora antes") { HourPicker(r.hour, r.onHour) }
}

/**
 * Avisos de compra (purchases/Purchases.kt): Android's own permission is the switch, so turning it
 * on or off opens Android's page for it, after saying plainly what is read and what is sent.
 */
data class PurchasesSwitch(
    val on: Boolean = false,
    /** The last purchase read, as sent: "R$ 45,90 em Livraria". */
    val last: String? = null,
    val onOpen: () -> Unit = {},
)

@Composable
private fun Purchases(p: PurchasesSwitch, trust: List<PhoneTrust>) {
    val l = LocalLedger.current
    var asking by remember { mutableStateOf(false) }
    // For now the reads only learn: each bank app's, checked against what its bank brings.
    val banks = trust.joinToString("") { t ->
        "\n${t.bank}: " + when {
            t.trusted -> "conta no teto"
            t.judged == 0 -> "esperando o banco conferir"
            else -> "${t.matched} de ${t.judged} bateram com o banco"
        }
    }
    Setting(
        "Avisos de compra",
        when {
            !p.on -> "O Neko aprende como cada banco avisa"
            p.last != null -> "Último lido: ${Format.maskMoney(p.last)}$banks"
            else -> "Esperando o próximo aviso de compra$banks"
        },
        modifier = Modifier.toggleable(
            p.on,
            role = Role.Switch,
            onValueChange = toggled { want -> if (want) asking = true else p.onOpen() },
        ),
    ) {
        Switch(checked = p.on, onCheckedChange = null, colors = switchColors())
    }
    if (asking) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { asking = false },
            title = { Text("Ler os avisos de compra?", style = MaterialTheme.typography.headlineSmall) },
            text = {
                Text(
                    "O Neko lê só os avisos de compra e de cartão dos apps Bradesco, Itaú, Inter e Mercado Pago, " +
                        "os de pagamento da Carteira do Google e da Samsung Wallet, e os do app Meu Alelo. " +
                        "Manda ao seu Neko o valor, a loja, o final do cartão e o texto do aviso, guardado 15 dias. " +
                        "Avisos de outros apps, de Pix e de cashback são ignorados.\n\n" +
                        "Por enquanto é só para aprender: o Neko confere cada aviso com o banco, e o teto não muda " +
                        "com eles.\n\nNa próxima tela, ative o Neko.",
                    color = l.muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    asking = false
                    p.onOpen()
                }) { Text("Continuar", color = l.text) }
            },
            dismissButton = { TextButton(onClick = { asking = false }) { Text("Agora não", color = l.text) } },
            containerColor = l.surface,
        )
    }
}

/** The evening hours the Worker accepts (worker/notices.ts EVENING_HOURS). */
@Composable
private fun HourPicker(hour: Int, onPick: (Int) -> Unit) {
    val l = LocalLedger.current
    var open by remember { mutableStateOf(false) }
    Box {
        TextButton(
            onClick = { open = true },
            modifier = Modifier.semantics { role = androidx.compose.ui.semantics.Role.DropdownList },
        ) {
            Text("${hour}h", color = l.text)
            Spacer(Modifier.width(4.dp))
            androidx.compose.material3.Icon(
                androidx.compose.ui.res.painterResource(dev.johnlaff.neko.R.drawable.ic_chevron_down),
                contentDescription = null,
                tint = l.muted,
                modifier = Modifier.size(18.dp),
            )
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            dev.johnlaff.neko.reminders.ReminderClock.EVENING_HOURS.forEach { h ->
                DropdownMenuItem(
                    text = { Text("${h}h") },
                    onClick = {
                        open = false
                        onPick(h)
                    },
                )
            }
        }
    }
}

/** The moments' only switch (specs/009-momentos): off, none opens or waits in Hoje. */
@Composable
private fun Moments(f: AjustesForm) {
    Setting(
        "Virada do mês e conquistas",
        if (f.moments) "No máximo uma por dia, ao abrir o Neko" else "Desligado, os resumos continuam em Mês",
        modifier = Modifier.toggleable(f.moments, role = Role.Switch, onValueChange = toggled {
            f.moments = it
            f.momentsTapped = it
            f.now = true
        }),
    ) {
        Switch(checked = f.moments, onCheckedChange = null, colors = switchColors())
    }
}

/** The writing kill switch (specs/005-lancamentos): off, Neko only shows; nothing is written. */
@Composable
private fun Writing(f: AjustesForm) {
    Setting(
        "Lançar pelo Neko",
        if (f.writing) "Grava só quando você escolhe Lançar" else "Desligado, o Neko só mostra e não grava",
        modifier = Modifier.toggleable(f.writing, role = Role.Switch, onValueChange = toggled {
            f.writing = it
            f.tapped = it
            f.now = true
        }),
    ) {
        Switch(checked = f.writing, onCheckedChange = null, colors = switchColors())
    }
}

/** The Diário previsto's switch (specs/005-lancamentos, Fase 3); the form opens below it. */
@Composable
private fun Previsto(
    p: dev.johnlaff.neko.data.PrevistoView,
    writing: Boolean,
    launcher: Launcher?,
    onDone: (String, String) -> Unit,
) {
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val can = writing && launcher != null && !busy
    // Closing the form puts focus back on the switch, not at the top of the screen.
    val switch = remember { FocusRequester() }
    Setting(
        "Diário previsto",
        when {
            !writing -> "Ligue Lançar pelo Neko para usar"
            open == "off" -> "Confirme abaixo para desligar"
            p.on -> "${Format.money(p.value)} por dia nos dias que vêm"
            else -> "Desligado"
        },
        modifier = Modifier
            .focusRequester(switch)
            .toggleable(p.on, enabled = can, role = Role.Switch, onValueChange = toggled {
                open = if (it) "on" else "off"
            })
            // TalkBack hears the new value per day, or that it waits for the confirmation.
            .semantics { liveRegion = LiveRegionMode.Polite },
    ) {
        Switch(checked = p.on, onCheckedChange = null, enabled = can, colors = switchColors())
    }
    if (p.on && can && open == null) TextAction("Trocar o valor", { open = "on" }, color = LocalLedger.current.text)
    val go = launcher ?: return
    open?.let { mode ->
        PrevistoForm(
            p, mode == "off",
            { value ->
                val id = go.previsto(value)
                onDone(id, if (value > 0) "Diário previsto: ${Format.money(value)} por dia" else "Diário previsto desligado")
            },
            onBusy = { busy = it },
        ) {
            // The form leaves before it can report it is done writing.
            busy = false
            open = null
            runCatching { switch.requestFocus() }
        }
    }
}

/** Offers "Lançar" in Quick Settings; Android shows its own dialog and says if it is already there. */
@Composable
private fun QuickTile() {
    val l = LocalLedger.current
    val context = androidx.compose.ui.platform.LocalContext.current
    Setting(
        "Lançar nas configurações rápidas",
        "Um atalho na barra de notificações",
        modifier = Modifier.clickable(onClickLabel = "adicionar") { dev.johnlaff.neko.tile.LancarTile.ask(context) },
    ) { RuledText("Adicionar", l.text, MaterialTheme.typography.labelLarge) }
}

/** The phone's app lock, also a setting of this device only. */
data class LockSwitch(
    val on: Boolean = false,
    /** Why it can't be turned on here (no screen lock, old Android), or null. */
    val unavailable: String? = null,
    val onChange: (Boolean) -> Unit = {},
)

@Composable
private fun Lock(s: LockSwitch) {
    val l = LocalLedger.current
    Setting(
        "Bloqueio",
        when {
            s.on -> "Pede a digital ao abrir e após 5 min fora"
            s.unavailable != null -> s.unavailable
            else -> "Digital ou senha do aparelho para abrir"
        },
        modifier = Modifier.toggleable(
            s.on,
            enabled = s.on || s.unavailable == null,
            role = Role.Switch,
            onValueChange = toggled(s.onChange),
        ),
    ) {
        Switch(
            checked = s.on,
            onCheckedChange = null,
            enabled = s.on || s.unavailable == null,
            colors = switchColors(),
        )
    }
}

/** Ajustes › Bancos (specs/003-open-finance); hidden until read and until Pluggy is set up. */
data class BanksList(
    val view: BanksView? = null,
    val onSaveItems: (List<BankLink>) -> Unit = {},
    val onSaveCards: (List<BankCard>) -> Unit = {},
    val onAccountUse: (String, String) -> Unit = { _, _ -> },
    /** The last change here failed: said under the group, as on the site. */
    val failed: Boolean = false,
)

private const val MAX_BANKS = 5
private val UUID = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

private fun bankStatus(i: BankItem) = when {
    i.error != null -> "Não leu da última vez"
    i.syncedAt != null -> "Lido ${readDayText(i.syncedAt)}"
    else -> "Ainda não lido"
}

/** The banks linked in Meu Pluggy, when each was read, and which sheet card each bank card is. */
@Composable
private fun Banks(b: BanksView, sheetCards: List<String>, list: BanksList) {
    val l = LocalLedger.current
    val linked = b.items.map { BankLink(it.itemId, it.label) }
    fun tied(accountId: String, number: String?) = b.cards.find { it.accountId == accountId && it.cardNumber == number }?.card ?: ""
    fun tie(accountId: String, number: String?, card: String) = list.onSaveCards(
        b.cards.filterNot { it.accountId == accountId && it.cardNumber == number } +
            (if (card.isEmpty()) emptyList() else listOf(BankCard(accountId, number, card))),
    )
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        b.items.forEach { i ->
            Setting(i.label, bankStatus(i), error = i.error != null) {
                // Unlinking asks once more: getting the bank back means finding its code again (as on the site).
                var asking by remember { mutableStateOf(false) }
                TextButton(
                    onClick = { asking = true },
                    modifier = Modifier.semantics { contentDescription = "Desligar ${i.label}" },
                ) { RuledText("Desligar", l.muted, MaterialTheme.typography.labelLarge) }
                if (asking) {
                    androidx.compose.material3.AlertDialog(
                        onDismissRequest = { asking = false },
                        title = { Text("Desligar ${i.label}?", style = MaterialTheme.typography.headlineSmall) },
                        text = { Text("Para ligar de novo, cole o código outra vez.", color = l.muted) },
                        confirmButton = {
                            TextButton(onClick = {
                                asking = false
                                list.onSaveItems(linked.filterNot { it.itemId == i.itemId })
                            }) { Text("Desligar", color = l.neg) }
                        },
                        dismissButton = { TextButton(onClick = { asking = false }) { Text("Cancelar", color = l.text) } },
                        containerColor = l.surface,
                    )
                }
            }
            i.accounts.filterNot { it.card }.forEach { a ->
                // The answer to "guarda ou dia a dia", changeable here after Para lançar asked it.
                Setting(
                    a.name,
                    if (a.use == "guardado") "O que vai para ela entra na Economia" else "Conta do banco",
                    modifier = Modifier.padding(start = 12.dp),
                ) {
                    Choice(
                        value = ACCOUNT_USES.entries.find { it.value == a.use }?.key ?: "",
                        empty = "Não respondido",
                        options = ACCOUNT_USES.keys.toList(),
                        description = "Uso da conta ${a.name}",
                    ) { picked -> ACCOUNT_USES[picked]?.let { list.onAccountUse(a.id, it) } }
                }
            }
            i.accounts.filter { it.card }.forEach { a ->
                // One line for the card account, and one per physical card when it has more.
                (listOf<String?>(null) + if (a.cardNumbers.size > 1) a.cardNumbers else emptyList()).forEach { n ->
                    Setting(
                        if (n != null) "Final $n" else a.name,
                        if (n != null) "Cartão adicional ou titular" else "Cartão na planilha",
                        modifier = Modifier.padding(start = 12.dp),
                    ) {
                        Picker(
                            tied(a.id, n),
                            if (n != null) follows(tied(a.id, null)) else "Não ligar",
                            sheetCards,
                            "Cartão da planilha para ${if (n != null) "o final $n" else a.name}",
                        ) { tie(a.id, n, it) }
                    }
                }
            }
            HorizontalDivider(color = l.border)
        }
        if (b.items.size < MAX_BANKS) {
            var label by rememberSaveable { mutableStateOf("") }
            var itemId by rememberSaveable { mutableStateOf("") }
            val valid = label.isNotBlank() && UUID.matches(itemId.trim())
            // What the two fields are for, before them: one more bank for Neko to read (as on the site).
            Text("Ligar outro banco", fontWeight = FontWeight.Medium, modifier = Modifier.padding(top = 8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(
                    label, { label = it.take(40) },
                    label = { Text("Banco") }, singleLine = true,
                    // An example in each field, as on the site: what goes where, before the first try.
                    placeholder = { Text("Ex.: Nubank", color = l.faint) },
                    modifier = Modifier.weight(1f).semantics { contentDescription = "Nome do banco" },
                )
                OutlinedTextField(
                    itemId, { itemId = it },
                    label = { Text("Código") }, singleLine = true,
                    placeholder = { Text("Do Meu Pluggy", color = l.faint) },
                    isError = itemId.isNotBlank() && !UUID.matches(itemId.trim()),
                    modifier = Modifier.weight(1.4f).semantics { contentDescription = "Código da conexão no Meu Pluggy" },
                )
            }
            // One line saying why Ligar waits, as the Lançar form and the site do.
            val why = when {
                itemId.isNotBlank() && !UUID.matches(itemId.trim()) ->
                    "Esse código não parece o da conexão. Copie do Meu Pluggy, na lista das suas conexões."
                UUID.matches(itemId.trim()) && label.isBlank() -> "Falta o nome do banco"
                label.isNotBlank() && itemId.isBlank() -> "Falta o código da conexão, que fica no Meu Pluggy"
                else -> null
            }
            why?.let {
                Text(
                    it,
                    color = l.muted,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(top = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            TextButton(
                enabled = valid,
                onClick = {
                    list.onSaveItems(linked + BankLink(itemId.trim(), label.trim()))
                    label = ""
                    itemId = ""
                },
            ) { Text("Ligar banco", color = LocalLedger.current.text) }
        }
    }
}

private val ACCOUNT_USES = linkedMapOf("Dia a dia" to "corrente", "Guarda dinheiro" to "guardado")

/** A physical card left untied counts as its card account does: say which sheet card that is (web follows). */
private fun follows(account: String) = if (account.isNotEmpty()) "Conta como $account" else "Não ligar"

/** A dropdown like the usual card's picker, with its own empty choice. */
@Composable
private fun Picker(value: String, empty: String, options: List<String>, description: String, onPick: (String) -> Unit) =
    Choice(value, empty, listOf("") + options, description, onPick)

/** A dropdown of these options; "" shows as [empty]. */
@Composable
private fun Choice(value: String, empty: String, options: List<String>, description: String, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    var open by remember { mutableStateOf(false) }
    Box {
        TextButton(
            onClick = { open = true },
            modifier = Modifier.semantics {
                role = androidx.compose.ui.semantics.Role.DropdownList
                contentDescription = description
            },
        ) {
            Text(value.ifEmpty { empty }, color = l.text)
            Spacer(Modifier.width(4.dp))
            Icon(painterResource(R.drawable.ic_chevron_down), contentDescription = null, tint = l.muted, modifier = Modifier.size(18.dp))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { name ->
                DropdownMenuItem(
                    text = { Text(name.ifEmpty { empty }) },
                    onClick = {
                        open = false
                        if (name != value) onPick(name)
                    },
                )
            }
        }
    }
}

/** Where Neko is signed in, with a way to sign any other device out; null until read. */
data class DevicesList(
    val list: List<Device>? = null,
    val onEnd: (String) -> Unit = {},
    val onEndOthers: () -> Unit = {},
    val failed: Boolean = false,
)

/** "Usado hoje", "Usado ontem", "Usado há 12 dias", from this phone's own clock. */
fun lastUsed(iso: String, now: java.time.LocalDate = java.time.LocalDate.now()): String {
    val day = runCatching { java.time.Instant.parse(iso).atZone(java.time.ZoneId.systemDefault()).toLocalDate() }
        .getOrNull() ?: return "Usado antes"
    val diff = java.time.temporal.ChronoUnit.DAYS.between(day, now)
    return when {
        diff <= 0 -> "Usado hoje"
        diff == 1L -> "Usado ontem"
        else -> "Usado há $diff dias"
    }
}

@Composable
private fun Devices(d: DevicesList) {
    val l = LocalLedger.current
    val list = d.list ?: return
    val others = list.count { !it.current }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        list.forEach { device ->
            Setting(device.device, if (device.current) "Este aparelho" else lastUsed(device.lastSeenAt)) {
                if (!device.current) {
                    TextButton(
                        onClick = { d.onEnd(device.id) },
                        modifier = Modifier.semantics { contentDescription = "Sair do ${device.device}" },
                    ) { RuledText("Sair", l.muted, MaterialTheme.typography.labelLarge) }
                }
            }
        }
        if (others > 1) {
            ConfirmAction(
                "Sair dos outros $others aparelhos",
                "Sair dos outros $others aparelhos?",
                "Cada um precisará entrar de novo com a passkey. Este continua conectado.",
                d.onEndOthers,
            )
        }
        if (d.failed) ChangeFailed()
    }
}

private fun times(n: Int) = when (n) {
    0 -> "Nunca"
    1 -> "1 vez"
    else -> "$n vezes"
}

/**
 * What was opened in the last 30 days, counted on Neko's own server, so what to keep or cut is
 * decided with data, as on the site. Folded: one line until asked.
 */
@Composable
private fun Usage(s: UsageSummary) {
    val l = LocalLedger.current
    var open by rememberSaveable { mutableStateOf(false) }
    Column {
        Fold(if (s.days == 0) "Sem uso nos últimos ${s.window} dias" else "Aberto em ${s.days} dos últimos ${s.window} dias", open) { open = !open }
        Reveal(open) {
            Column(Modifier.padding(bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                UsageHead("Onde")
                LedgerLine("No app Android", Format.days(s.android))
                LedgerLine("No site", Format.days(s.web))
                UsageHead("Telas")
                s.screens.forEach { e -> LedgerLine(e.label, times(e.count), if (e.count == 0) l.muted else l.text) }
                UsageHead("Botões")
                s.taps.forEach { e -> LedgerLine(e.label, times(e.count), if (e.count == 0) l.muted else l.text) }
                if (s.notices.isNotEmpty()) {
                    UsageHead("Notificações tocadas")
                    s.notices.forEach { e -> LedgerLine(e.label, times(e.count), if (e.count == 0) l.muted else l.text) }
                }
                Text(
                    "Só contagens de telas e botões, no servidor do Neko. Nenhum valor da planilha.",
                    color = l.muted,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
        }
    }
}

/** A folded line in Ajustes: the words, then the chevron that turns up as it opens, as on the site. */
@Composable
private fun Fold(text: String, open: Boolean, onToggle: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClickLabel = if (open) "fechar" else "abrir", onClick = onToggle)
            .semantics { stateDescription = if (open) "Aberto" else "Fechado" }
            .heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(text, Modifier.weight(1f, fill = false))
        Disclosure(open, LocalLedger.current.faint)
    }
}

/** Uso do Neko's small heads: where, which screens, which buttons, as on the site. */
@Composable
private fun UsageHead(text: String) = Text(
    text,
    color = LocalLedger.current.faint,
    style = MaterialTheme.typography.labelMedium,
    modifier = Modifier.padding(top = 10.dp).semantics { heading() },
)

/** A change in Ajustes that did not go through, in the site's words. */
@Composable
private fun ChangeFailed() {
    Text(
        "Algo falhou no Neko. Tente de novo daqui a pouco.",
        color = LocalLedger.current.neg,
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.padding(horizontal = 4.dp, vertical = 6.dp).semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** A switch's change with the system's on/off tick, as Android's own settings do. */
@Composable
internal fun toggled(onChange: (Boolean) -> Unit): (Boolean) -> Unit {
    val haptics = LocalHapticFeedback.current
    return { on ->
        haptics.performHapticFeedback(if (on) HapticFeedbackType.ToggleOn else HapticFeedbackType.ToggleOff)
        onChange(on)
    }
}

@Composable
private fun Group(title: String, content: @Composable () -> Unit) {
    val l = LocalLedger.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, color = l.muted, style = MaterialTheme.typography.labelLarge, modifier = Modifier.semantics { heading() })
        Panel { content() }
    }
}

@Composable
internal fun Setting(
    label: String,
    sub: String,
    error: Boolean = false,
    modifier: Modifier = Modifier,
    control: @Composable () -> Unit,
) {
    val l = LocalLedger.current
    val words: @Composable () -> Unit = {
        Text(label)
        Text(sub, color = if (error) l.neg else l.faint, style = MaterialTheme.typography.labelMedium)
    }
    // With large text the label and its field no longer fit side by side: the field goes below.
    if (stacked()) {
        Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            words()
            control()
        }
        return
    }
    // A list row's height (56dp), so switch rows breathe like the rows with a field.
    Row(modifier.fillMaxWidth().heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) { words() }
        Spacer(Modifier.width(12.dp))
        control()
    }
}

@Composable
private fun stacked() = androidx.compose.ui.platform.LocalDensity.current.fontScale >= 1.3f

@Composable
private fun Field(
    value: String,
    onChange: (String) -> Unit,
    onLeave: () -> Unit,
    placeholder: String,
    description: String,
    money: Boolean,
    error: Boolean,
    width: Int,
) {
    val l = LocalLedger.current
    var focused by remember { mutableStateOf(false) }
    val cover = amountCover()
    OutlinedTextField(
        visualTransformation = if (money) cover.shown else androidx.compose.ui.text.input.VisualTransformation.None,
        value = value,
        onValueChange = onChange,
        singleLine = true,
        isError = error,
        prefix = if (money) ({ Text("R$ ", color = l.faint) }) else null,
        placeholder = { Text(placeholder, color = l.faint) },
        keyboardOptions = KeyboardOptions(
            keyboardType = if (money) KeyboardType.Decimal else KeyboardType.Number,
            imeAction = ImeAction.Done,
        ),
        colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = l.text, unfocusedBorderColor = l.borderInput),
        modifier = Modifier
            .then(if (stacked() && money) Modifier.fillMaxWidth() else Modifier.width(width.dp))
            .semantics { contentDescription = description }
            .then(cover.watch)
            .onFocusChanged {
                if (focused && !it.isFocused) onLeave()
                focused = it.isFocused
            },
    )
}

@Composable
private fun Pace(f: AjustesForm, dailyAuto: Long, previsto: Long?) {
    val dailyBad = "daily" in f.left && badMoney(f.daily)
    // With the Diário previsto on, its value lives in one place: Planilha › Diário previsto (as on the site).
    if (previsto == null) Setting("Diário", if (dailyBad) "Use um valor como 177,00" else "Em branco, vem da planilha", dailyBad) {
        Field(
            f.daily, { f.daily = it }, { f.left += "daily"; f.now = true },
            placeholder = if (Format.hidden) Format.DOTS else fromCents(dailyAuto), description = "Diário", money = true, error = dailyBad, width = 150,
        )
    }
    // With the Diário previsto on, Hoje shows the month: the card only counts once it is off.
    Setting("Cartão principal", if (previsto == null) "O que aparece em Hoje" else "Usado em Hoje quando o Diário previsto está desligado") { CardPicker(f) }
    if (previsto != null) return
    val budgetBad = "budget" in f.left && badMoney(f.budget)
    Setting("Teto do mês", if (budgetBad) "Use um valor como 2.500,00" else "Cartões e Pix, sem as contas da planilha", budgetBad) {
        Field(
            f.budget, { f.budget = it }, { f.left += "budget"; f.now = true },
            placeholder = "Sem teto", description = "Teto do mês", money = true, error = budgetBad, width = 150,
        )
    }
}

@Composable
private fun CardPicker(f: AjustesForm) {
    val l = LocalLedger.current
    var open by remember { mutableStateOf(false) }
    Box {
        TextButton(
            onClick = { open = true },
            modifier = Modifier.semantics { role = androidx.compose.ui.semantics.Role.DropdownList },
        ) {
            Text(f.usual.ifEmpty { "Automático" }, color = l.text)
            Spacer(Modifier.width(4.dp))
            androidx.compose.material3.Icon(
                androidx.compose.ui.res.painterResource(dev.johnlaff.neko.R.drawable.ic_chevron_down),
                contentDescription = null,
                tint = l.muted,
                modifier = Modifier.size(18.dp),
            )
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            (listOf("") + f.cards.map { it.name }).forEach { name ->
                DropdownMenuItem(
                    text = { Text(name.ifEmpty { "Automático" }) },
                    onClick = {
                        open = false
                        f.usual = name
                        f.now = true
                    },
                )
            }
        }
    }
}

/** One switch look on every row, as the site's: off is a small muted thumb on a soft track. */
@Composable
internal fun switchColors(): SwitchColors {
    val l = LocalLedger.current
    return SwitchDefaults.colors(
        checkedTrackColor = l.text,
        checkedThumbColor = l.bg,
        uncheckedTrackColor = l.surface2,
        uncheckedThumbColor = l.muted,
        uncheckedBorderColor = l.faint,
    )
}

/** The switch column is as wide as its header, "Outra pessoa", so both line up. */
private val OTHER_COLUMN = 84.dp
private const val CLOSING_WIDTH = 76

@Composable
private fun Cards(f: AjustesForm) {
    val l = LocalLedger.current
    // Column names over the controls, as on the site; with large text the controls stack and go without.
    if (!stacked()) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Cartão", Modifier.weight(1f), color = l.faint, style = MaterialTheme.typography.labelMedium)
            Text("Outra pessoa", Modifier.width(OTHER_COLUMN), color = l.faint, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.Center)
            Spacer(Modifier.width(10.dp))
            Text("Fecha dia", Modifier.width(CLOSING_WIDTH.dp), color = l.faint, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.Center)
        }
    }
    f.cards.forEach { c ->
        val key = "closing-${c.name}"
        val bad = key in f.left && badDay(f.closing[c.name])
        val other = c.name in f.others
        val words: @Composable () -> Unit = {
            Text(c.name)
            Text(
                if (bad) "Dia de 1 a 31" else "Vence dia ${c.dueDay}",
                color = if (bad) l.neg else l.faint,
                style = MaterialTheme.typography.labelMedium,
            )
        }
        val controls: @Composable () -> Unit = {
            Box(Modifier.width(OTHER_COLUMN), contentAlignment = Alignment.Center) {
            Switch(
                checked = other,
                onCheckedChange = toggled { on ->
                    if (on) f.others += c.name else f.others -= c.name
                    f.now = true
                },
                colors = switchColors(),
                modifier = Modifier.semantics { contentDescription = "${c.name} é de outra pessoa" },
            )
            }
            Spacer(Modifier.width(10.dp))
            Field(
                f.closing[c.name] ?: "", { f.closing[c.name] = it }, { f.left += key; f.now = true },
                placeholder = "≈ ${c.closingDay}", description = "Dia de fechamento do ${c.name}",
                money = false, error = bad, width = CLOSING_WIDTH,
            )
        }
        // With large text the name gets the whole width, and its controls go below it.
        if (stacked()) {
            Column(Modifier.fillMaxWidth()) { words() }
            Row(verticalAlignment = Alignment.CenterVertically) { controls() }
        } else {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) { words() }
                controls()
            }
        }
    }
    Text(
        // Stacked, the controls have no column names above them, so the sentence says what each one is.
        if (stacked()) {
            "Ligue a chave nos cartões de outra pessoa: eles ficam fora do seu ritmo. O número é o dia em que a " +
                "fatura fecha. Com ≈, é estimado: confira na fatura."
        } else {
            "Cartões de outra pessoa ficam fora do seu ritmo. Dias com ≈ são estimados: confira na fatura."
        },
        color = l.faint,
        style = MaterialTheme.typography.labelMedium,
    )
}

/** The privacy policy the Worker serves next to the site, opened in the browser. */
@Composable
private fun Privacy() {
    val context = LocalContext.current
    PageRow("Política de privacidade", "abrir no navegador") { context.open(PRIVACY_URL) }
}

/** A row that opens a page. */
@Composable
private fun PageRow(text: String, opens: String = "abrir", onClick: () -> Unit) = Row(
    Modifier.fillMaxWidth().clickable(onClickLabel = opens, role = Role.Button, onClick = onClick).heightIn(min = 56.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp),
) {
    Text(text, modifier = Modifier.weight(1f))
    Icon(painterResource(R.drawable.ic_chevron_right), contentDescription = null, tint = LocalLedger.current.faint, modifier = Modifier.size(16.dp))
}

internal val PRIVACY_URL = "${dev.johnlaff.neko.BuildConfig.NEKO_URL}/privacidade"

/** A sign-out text action that asks first: undoing it means signing in again on that phone. */
@Composable
private fun ConfirmAction(action: String, question: String, detail: String, onConfirm: () -> Unit) {
    val l = LocalLedger.current
    var asking by remember { mutableStateOf(false) }
    // Ink, as any text action: coral is for money, and the dialog already guards it.
    TextAction(action, { asking = true }, l.text)
    if (asking) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { asking = false },
            title = { Text(question, style = MaterialTheme.typography.headlineSmall) },
            text = { Text(detail, color = l.muted) },
            confirmButton = {
                TextButton(onClick = {
                    asking = false
                    onConfirm()
                }) { Text("Sair", color = l.neg) }
            },
            dismissButton = { TextButton(onClick = { asking = false }) { Text("Cancelar", color = l.text) } },
            containerColor = l.surface,
        )
    }
}

/** Every idea the tips teach, one tap each, for whoever skipped a tip or wants it again. */
@Composable
private fun HowItWorks(reviewed: Int, restore: (suspend () -> Boolean)?) {
    val l = LocalLedger.current
    val context = LocalContext.current
    Text(Learn.INTRO, color = l.muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 14.dp, bottom = 4.dp))
    Learn.IDEAS.forEach { idea ->
        var open by rememberSaveable(idea.title) { mutableStateOf(false) }
        Column {
            Fold(idea.title, open) { open = !open }
            Reveal(open) {
                Text(idea.body, color = l.muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(bottom = 8.dp))
            }
        }
    }
    var reset by remember { mutableStateOf(false) }
    HorizontalDivider(color = l.border)
    TextAction(if (reset) "As dicas voltam, uma por visita" else "Rever dicas", {
        if (!reset) {
            Hints.reset(context)
            reset = true
        }
    }, color = if (reset) l.muted else l.text)
    // Conferência points set aside on Hoje come back here, all at once, whenever wanted.
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    // Once back, the row stays and says so, as "Rever dicas" does; a second tap has nothing to do.
    var restored by remember { mutableStateOf(false) }
    if (restore != null && (reviewed > 0 || restored)) {
        TextAction(
            when {
                restored -> "Os pontos voltam em Hoje"
                busy -> "Trazendo de volta…"
                else -> "Mostrar de novo os pontos conferidos"
            },
            {
                if (!busy && !restored) {
                    busy = true
                    scope.launch {
                        failed = !restore()
                        restored = !failed
                        busy = false
                    }
                }
            },
            // Ink like Rever dicas above it, as the site's quiet setting buttons.
            color = LocalLedger.current.text,
            enabled = !restored,
        )
    }
    if (failed) SaveFailed()
}
