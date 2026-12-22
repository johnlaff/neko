package dev.johnlaff.neko.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.ApiException
import dev.johnlaff.neko.data.Person
import dev.johnlaff.neko.data.Photos
import dev.johnlaff.neko.data.UserSettings
import dev.johnlaff.neko.data.normalizeName
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** The photo on top, in a round frame, and the way to choose, change or take it off. */
@Composable
private fun PhotoPicker(photo: String?, onPick: (String?) -> Unit, face: @Composable (ImageBitmap?) -> Unit) {
    val l = LocalLedger.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var failed by rememberSaveable { mutableStateOf(false) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (uri != null) scope.launch {
            failed = false
            try {
                onPick(squareOf(context, uri))
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                failed = true
            }
        }
    }
    val choose = { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        // The words under it do the same, so TalkBack is not told twice.
        Box(Modifier.clearAndSetSemantics {}.size(94.dp)) {
            Box(Modifier.clip(CircleShape).clickable(onClick = choose)) { face(remember(photo) { photo?.let(::photoOf) }) }
            Box(
                Modifier.align(Alignment.BottomEnd).background(l.bg, CircleShape).padding(3.dp).size(32.dp).background(l.text, CircleShape),
                contentAlignment = Alignment.Center,
            ) { Icon(CameraIcon, contentDescription = null, tint = l.bg, modifier = Modifier.size(16.dp)) }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(20.dp, Alignment.CenterHorizontally)) {
            TextAction(if (photo != null) "Trocar foto" else "Escolher foto", choose, color = l.text)
            if (photo != null) TextAction("Tirar foto", { onPick(null) }, color = l.text)
        }
        Hint(if (failed) "Não deu para abrir essa imagem. Escolha outra." else "A foto fica só neste aparelho.", bad = failed)
    }
}

private val NAME_KEYS = KeyboardOptions(capitalization = KeyboardCapitalization.Words, autoCorrectEnabled = false, imeAction = ImeAction.Done)

/** Ajustes › Você: what Neko and Mia call the owner, and the photo. */
@Composable
internal fun YouPage(s: UserSettings, a: Ajustes) {
    var name by rememberSaveable { mutableStateOf(s.ownName) }
    var photo by rememberSaveable { mutableStateOf(a.actions.photos[Photos.OWN]) }
    val save = rememberChange<String> { typed, after -> a.actions.saveOwner(typed, photo, after) }
    val submit = { save.run(name.trim(), a.back) }
    PhotoPicker(photo, { photo = it }) { OwnAvatar(name, size = 88, photo = it) }
    BoxField("Nome", name, { name = it }, placeholder = "Como o Neko chama você", keyboard = NAME_KEYS, onDone = submit)
    if (save.failed != null) Hint(NOT_SAVED, bad = true)
    SaveButton("Salvar", save.busy, onClick = submit)
}

private fun refusal(e: Throwable, name: String) = when ((e as? ApiException)?.code) {
    "person-exists" -> "Já existe $name em Pessoas. Use outro nome."
    "person-named" -> "$name está em compras divididas e não pode mudar de nome nem sair da lista."
    "person-full" -> "Pessoas já tem 20 nomes. Remova um para adicionar outro."
    else -> NOT_SAVED
}

private val strings = listSaver<List<String>, String>({ it }, { it })

/** In place of a page whose person left the list. */
@Composable
private fun Gone(name: String) = Panel {
    Text(
        "$name não está mais em Pessoas.", color = LocalLedger.current.muted,
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** Someone the owner splits purchases with: how they look, which cards are theirs, their phone (web/ajustes/Person.tsx). */
@Composable
internal fun PersonForm(v: AjustesView, was: String?, a: Ajustes) {
    // As the page opened: saving under a new name changes the list before the page is gone.
    val before = remember { v.people.firstOrNull { it.name == was } }
    if (was != null && before == null) return Gone(was)
    var name by rememberSaveable { mutableStateOf(before?.name.orEmpty()) }
    var photo by rememberSaveable { mutableStateOf(before?.let { a.actions.photos[normalizeName(it.name)] }) }
    var color by rememberSaveable {
        // Someone new starts on a colour nobody has yet.
        mutableStateOf(PersonColor.of(before?.color ?: PersonColor.entries.firstOrNull { c -> v.people.none { it.color == c.key } }?.key))
    }
    var cards by rememberSaveable(stateSaver = strings) { mutableStateOf(before?.cards.orEmpty()) }
    // As the page opened, through a rotation too: what is switched here is told against it.
    val had by rememberSaveable(stateSaver = strings) { mutableStateOf(before?.cards.orEmpty()) }
    var phone by rememberSaveable { mutableStateOf(before?.phone?.let(::phoneText).orEmpty()) }
    var tried by rememberSaveable { mutableStateOf(false) }
    var phoneLeft by rememberSaveable { mutableStateOf(false) }
    val who = name.trim()
    val digits = if (phone.isBlank()) null else phoneOf(phone)
    val phoneBad = phone.isNotBlank() && digits == null
    val nameBad = tried && who.isEmpty()
    val save = rememberChange<Person> { p, after -> a.actions.savePerson(before?.copy(cards = had), p, photo, after) }
    val remove = rememberChange<String> { n, after -> a.actions.removePerson(n, after) }
    // Renamed or removed on another device since the page opened.
    if (was != null && (save.failed as? ApiException)?.code == "person-gone") return Gone(was)
    val nameField = remember { FocusRequester() }
    val phoneField = remember { FocusRequester() }
    val submit = {
        tried = true
        phoneLeft = true
        // The first one to fix takes the keyboard, and is brought into view with it.
        if (who.isEmpty()) nameField.requestFocus()
        else if (phoneBad) phoneField.requestFocus()
        else save.run(Person(who, color.key, digits, cards)) { a.leave(personPage(who)) }
        Unit
    }
    PhotoPicker(photo, { photo = it }) { PersonAvatar(who, size = 88, color = color, photo = it) }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        BoxField(
            "Nome", name, { name = it }, Modifier.focusRequester(nameField), bad = "Falta o nome".takeIf { nameBad }, readOnly = before?.named == true,
            keyboard = NAME_KEYS,
        )
        if (nameBad) Hint("Falta o nome", bad = true)
        else if (before?.named == true) Hint("O nome já está em linhas da planilha, por isso não muda nem sai da lista.")
    }
    Swatches(if (who.isEmpty()) "Cor" else "Cor de $who", color) { color = it }
    if (v.cards.isNotEmpty()) SetRows(
        *v.cards.map<_, @Composable () -> Unit> { c ->
            {
                val on = c.name in cards
                val other = v.people.firstOrNull { it.name != before?.name && c.name in it.cards }
                SwitchLine(
                    "${cardText(c.name)} é ${if (who.isEmpty()) "dessa pessoa" else "de $who"}",
                    if (on) "Fica fora do seu teto. A fatura vira reembolso." else other?.let { "Hoje é de ${it.name}" },
                    on, { x -> cards = if (x) cards + c.name else cards - c.name }, lead = { CardMark(c.name) },
                )
            }
        }.toTypedArray(),
    )
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        val bad = phoneLeft && phoneBad
        BoxField(
            "Celular, para mandar a conta", phone, { phone = it }, Modifier.focusRequester(phoneField), placeholder = "Opcional",
            bad = "Use o DDD e o número, como (11) 98765-4321".takeIf { bad },
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Done), onLeave = { phoneLeft = true },
        )
        if (bad) Hint("Use o DDD e o número, como (11) 98765-4321", bad = true)
        else if (digits != null) Hint("Mandar a conta abre o WhatsApp com a mensagem pronta.")
    }
    save.failed?.let { Hint(refusal(it, who), bad = true) }
    SaveButton("Salvar", save.busy, onClick = submit)
    if (before != null && !before.named && before.cards.isNotEmpty())
        Hint("Para remover ${before.name}, desligue antes ${if (before.cards.size == 1) "o cartão" else "os cartões"} e salve.")
    if (before != null && !before.named && before.cards.isEmpty()) {
        DangerAction(
            "Remover ${before.name}", "Remover ${before.name}?", "Sai da lista de pessoas. A planilha não muda.",
            "Remover", busy = remove.busy, centred = true,
        ) { remove.run(before.name) { a.leave("pessoa") } }
        remove.failed?.let { Hint(refusal(it, before.name), bad = true) }
    }
}

/** The six colours, each a round choice with its name for TalkBack. */
@Composable
private fun Swatches(title: String, chosen: PersonColor, onPick: (PersonColor) -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
    val l = LocalLedger.current
    Text(
        title, color = l.muted, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(horizontal = 4.dp),
    )
    FlowRow(Modifier.widthIn(max = 384.dp).fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.SpaceBetween) {
        PersonColor.entries.forEach { c ->
            val on = c == chosen
            Box(
                Modifier.size(48.dp).clip(CircleShape).selectable(on, role = Role.RadioButton) { onPick(c) }.semantics { contentDescription = c.label },
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    Modifier.size(38.dp).then(if (on) Modifier.border(2.dp, l.text, CircleShape) else Modifier).padding(4.dp).background(c.ground, CircleShape)
                        // The darkest ones nearly meet the dark page: this edge holds 3:1.
                        .border(1.dp, l.borderInput, CircleShape),
                    contentAlignment = Alignment.Center,
                ) { if (on) Icon(CheckIcon, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp)) }
            }
        }
    }
}
