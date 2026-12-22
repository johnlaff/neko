package dev.johnlaff.neko.ui

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.Device
import dev.johnlaff.neko.data.PhoneTrust
import dev.johnlaff.neko.data.UsageCount
import dev.johnlaff.neko.data.UsageSummary
import dev.johnlaff.neko.data.UserSettings
import dev.johnlaff.neko.reminders.ReminderClock
import dev.johnlaff.neko.tile.LancarTile
import dev.johnlaff.neko.widget.TodayWidgetReceiver
import kotlinx.serialization.json.JsonArray
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * The phone's own notifications: a setting of this device, not of the account. The evening hour
 * under it is the account's (the site's push follows it too).
 */
data class RemindersSwitch(
    val on: Boolean = false,
    /** Android refused notifications to the app; only its settings can undo that. */
    val blocked: Boolean = false,
    val hour: Int = 21,
    val onHour: (Int, (Throwable?) -> Unit) -> Unit = { _, _ -> },
    val onChange: (Boolean) -> Unit = {},
)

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

/** The phone's app lock, also a setting of this device only. */
data class LockSwitch(
    val on: Boolean = false,
    /** Why it can't be turned on here (no screen lock, old Android), or null. */
    val unavailable: String? = null,
    val onChange: (Boolean) -> Unit = {},
)

/** Where Neko is signed in, with a way to sign any other device out; null until read. */
data class DevicesList(
    val list: List<Device>? = null,
    /** The last reading of the list did not come. */
    val failed: Boolean = false,
    val onRetry: () -> Unit = {},
    val onEnd: (String, (Throwable?) -> Unit) -> Unit = { _, _ -> },
    val onEndOthers: ((Throwable?) -> Unit) -> Unit = {},
)

/** Uso do Neko; null until read, or from a Worker that predates it. */
data class UsageList(val summary: UsageSummary? = null, val failed: Boolean = false)

/** Ajustes › Notificações e atalhos (web/ajustes/Notices.tsx, with what only a phone has). */
@Composable
internal fun NoticesPage(v: AjustesView, a: Ajustes) {
    val r = a.reminders
    val hour = rememberChange<Int> { h, after -> r.onHour(h, after) }
    val save = rememberChange(a.actions.patch)
    val saved = v.settings.moments ?: true
    val moments = if (save.busy) !saved else saved
    SetGroup("Neste aparelho") {
        SetRows(
            {
                SwitchLine(
                    "Avisos do dia",
                    if (r.blocked) "Bloqueados no Android. Libere nos ajustes dele" else "Contas de manhã e Para lançar à noite",
                    r.on, r.onChange, lead = { SetTile(BellIcon, Tint.Amber) },
                )
            },
            rowIf(r.on) {
                SetLine(
                    "Lembrete da noite", "Se o dia não fechou. Lê os bancos meia hora antes",
                    // The phone's own reminder follows the hour at once; only the site's push waits for the Worker.
                    error = NOT_SAVED.takeIf { hour.failed != null }, lead = { SetTile(ClockIcon, Tint.Amber) },
                ) { SelectMenu(r.hour, ReminderClock.EVENING_HOURS.map { it to "${it}h" }, "Lembrete da noite", enabled = !hour.busy) { hour.run(it) } }
            },
            { PurchasesLine(a.purchases, v.phone) },
        )
    }
    Shortcuts()
    SetGroup("Ao abrir o Neko") {
        SetRows({
            SwitchLine(
                "Virada do mês e conquistas", if (moments) "No máximo uma por dia" else "Os resumos continuam em Mês",
                moments, { save.run(patch("moments", it)) }, enabled = !save.busy,
                error = NOT_SAVED.takeIf { save.failed != null }, lead = { SetTile(MonthIcon, Tint.Jade) },
            )
        })
    }
    Footnote("Nenhum aviso lança nada sozinho: tudo espera a sua confirmação em Para lançar.")
}

@Composable
private fun PurchasesLine(p: PurchasesSwitch, trust: List<PhoneTrust>) {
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
    SwitchLine(
        "Aviso de compra",
        when {
            !p.on -> "O Neko aprende como cada banco avisa"
            p.last != null -> "Último lido: ${Format.maskMoney(p.last)}$banks"
            else -> "Esperando o próximo aviso de compra$banks"
        },
        p.on, { want -> if (want) asking = true else p.onOpen() }, lead = { SetTile(CardIcon, Tint.Purple) },
    )
    if (asking) AlertDialog(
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

/** What can be put outside the app, where this phone lets an app offer it. */
@Composable
private fun Shortcuts() {
    val context = LocalContext.current
    // Android asks to look again on every return: the launcher may have changed meanwhile.
    var pins by remember { mutableStateOf(canPin(context)) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { pins = canPin(context) }
    if (!LancarTile.canAsk && !pins) return
    SetGroup("Atalhos") {
        SetRows(
            rowIf(LancarTile.canAsk) {
                SetLine("Lançar nas configurações rápidas", "Um botão na barra de notificações", lead = { SetTile(PlusIcon, Tint.Neutral) }) {
                    SetAction("Adicionar", "Adicionar Lançar nas configurações rápidas") { LancarTile.ask(context) }
                }
            },
            rowIf(pins) {
                SetLine("Widget na tela inicial", "Quanto cabe, sem abrir o app", lead = { SetTile(HomeIcon, Tint.Neutral) }) {
                    SetAction("Adicionar", "Adicionar o widget na tela inicial") { pin(context) }
                }
            },
        )
    }
}

private fun canPin(context: Context) = runCatching { AppWidgetManager.getInstance(context).isRequestPinAppWidgetSupported }.getOrDefault(false)

/** The launcher shows its own dialog, and may refuse. */
private fun pin(context: Context) {
    runCatching { AppWidgetManager.getInstance(context).requestPinAppWidget(ComponentName(context, TodayWidgetReceiver::class.java), null, null) }
}

/** Ajustes › Segurança e acesso (web/ajustes/Security.tsx), the phone's lock first. */
@Composable
internal fun SecurityPage(a: Ajustes) {
    val s = a.lock
    SetRows({
        SwitchLine(
            "Bloqueio com digital", s.unavailable?.takeIf { !s.on } ?: "Ao abrir e depois de 5 min fora",
            s.on, s.onChange, enabled = s.on || s.unavailable == null, lead = { SetTile(FingerprintIcon, Tint.Blue) },
        )
    })
    SetGroup("Aparelhos com o Neko aberto") { Devices(a.devices) }
    SetGroup("Seu uso") {
        RowsPanel(listOf("uso"), id = { _, x -> x }, lead = 50.dp) { page ->
            NavRow(
                a.usage.summary?.let(::openedOn) ?: "Uso do Neko", "Telas e botões que você mais usa",
                { a.open(page) }, modifier = Modifier.takesFocus(a.returned == page),
            ) { SetTile(BarsIcon, Tint.Neutral) }
        }
    }
}

private val MOBILE = Regex("iPhone|iPad|Android")

@Composable
private fun Devices(d: DevicesList) {
    val l = LocalLedger.current
    val end = rememberChange<String> { id, after -> d.onEnd(id, after) }
    val endOthers = rememberChange<Unit> { _, after -> d.onEndOthers(after) }
    val list = d.list ?: return Panel { NotRead(if (d.failed) null else "Procurando os aparelhos…", "A lista de aparelhos não abriu.", d.onRetry) }
    if (list.isEmpty()) return Panel { Text("Nenhum aparelho na lista.", color = l.muted) }
    val others = list.count { !it.current }
    SetRows(
        *list.map<Device, @Composable () -> Unit> { x ->
            {
                SetLine(
                    x.device, if (x.current) "Este aparelho" else lastUsed(x.lastSeenAt),
                    lead = { PlainTile(if (MOBILE.containsMatchIn(x.device)) PhoneIcon else LaptopIcon) },
                ) {
                    if (x.current) Text("Agora", color = l.muted, style = MaterialTheme.typography.labelLarge)
                    else SetAction("Sair", "Sair do ${x.device}", enabled = !end.busy) { end.run(x.id) }
                }
            }
        }.toTypedArray(),
    )
    if (others > 1) DangerAction(
        "Sair dos outros $others aparelhos", "Sair dos outros $others aparelhos?",
        "Cada um precisará entrar de novo com a chave de acesso. Este continua aberto.",
        "Sair", LogoutIcon, busy = endOthers.busy,
    ) { endOthers.run(Unit) }
    (end.failed ?: endOthers.failed)?.let { Hint(reasonOf(it), bad = true) }
}

/** "Usado hoje", "Usado ontem", "Usado há 12 dias", from this phone's own clock. */
fun lastUsed(iso: String, now: LocalDate = LocalDate.now()): String {
    val day = runCatching { Instant.parse(iso).atZone(ZoneId.systemDefault()).toLocalDate() }.getOrNull() ?: return "Usado antes"
    val diff = ChronoUnit.DAYS.between(day, now)
    return when {
        diff <= 0 -> "Usado hoje"
        diff == 1L -> "Usado ontem"
        else -> "Usado há $diff dias"
    }
}

private fun openedOn(s: UsageSummary) =
    if (s.days == 0) "Sem uso nos últimos ${s.window} dias" else "Aberto em ${s.days} dos últimos ${s.window} dias"

private fun times(n: Int) = when (n) {
    0 -> "Nunca"
    1 -> "1 vez"
    else -> "$n vezes"
}

/**
 * What was opened in the last 30 days, counted on Neko's own server, so what to keep or cut is
 * decided with data, as on the site.
 */
@Composable
internal fun UsagePage(u: UsageList) {
    val l = LocalLedger.current
    val s = u.summary ?: return Text(if (u.failed) "O uso não abriu. Tente de novo daqui a pouco." else "Lendo o uso…", color = l.muted)
    SetGroup(openedOn(s)) {
        Panel(gap = 10.dp) {
            LedgerLine("No app Android", Format.days(s.android))
            LedgerLine("No site", Format.days(s.web))
        }
    }
    Counts("Telas", s.screens)
    Counts("Botões", s.taps)
    if (s.notices.isNotEmpty()) Counts("Notificações abertas", s.notices)
    Footnote("Só contagens de telas e botões, no servidor do Neko. Nenhum valor da planilha.")
}

@Composable
private fun Counts(title: String, items: List<UsageCount>) = SetGroup(title) {
    val l = LocalLedger.current
    Panel(gap = 10.dp) { items.forEach { LedgerLine(it.label, times(it.count), if (it.count == 0) l.muted else l.text) } }
}

/** Ajustes › Ajuda: every idea the tips teach, for whoever skipped a tip or wants it again. */
@Composable
internal fun HelpPage(s: UserSettings, a: Ajustes) {
    val l = LocalLedger.current
    val context = LocalContext.current
    var reset by rememberSaveable { mutableStateOf(false) }
    // Conferência points set aside on Hoje come back here, all at once, whenever wanted.
    val restore = rememberChange(a.actions.patch)
    var restored by rememberSaveable { mutableStateOf(false) }
    val hidden = s.reviewed.size
    SetGroup("Como o Neko calcula") {
        Panel(gap = 0.dp) {
            Text(Learn.INTRO, color = l.muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(bottom = 8.dp))
            Learn.IDEAS.forEach { idea ->
                var open by rememberSaveable(idea.title) { mutableStateOf(false) }
                Column {
                    TextAction(idea.title, { open = !open }, color = l.text, open = open)
                    Reveal(open) {
                        Text(idea.body, color = l.muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(bottom = 8.dp))
                    }
                }
            }
        }
    }
    SetGroup("Dicas") {
        SetRows(
            {
                SetLine("Dicas nas telas", if (reset) "Elas voltam, uma por visita" else "Aparecem uma vez e somem", spoken = true) {
                    SetAction("Rever dicas", enabled = !reset) {
                        Hints.reset(context)
                        reset = true
                    }
                }
            },
            rowIf(hidden > 0 || restored) {
                SetLine(
                    "Pontos conferidos",
                    if (restored) "Eles voltam em Hoje" else "${if (hidden == 1) "1 escondido" else "$hidden escondidos"} em Hoje",
                    error = NOT_SAVED.takeIf { restore.failed != null }, spoken = true,
                ) {
                    SetAction("Mostrar de novo", "Mostrar de novo os pontos conferidos", enabled = !restored && !restore.busy) {
                        restore.run(patch("reviewed", JsonArray(emptyList()))) { restored = true }
                    }
                }
            },
        )
    }
}
