package dev.johnlaff.neko.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

/**
 * What GET /api/today returns (apps/neko/src/shared/today.ts), already grouped and filtered.
 * Money is integer cents and dates are `yyyy-MM-dd` strings, exactly as the API sends them.
 */
@Serializable
data class TodayView(
    val today: String,
    val balanceToday: Long? = null,
    val todayLogged: Boolean = false,
    val todayUrl: String? = null,
    val canSpend: CanSpend? = null,
    val dailyForecast: Long = 0,
    val dailySource: String = "inferred",
    val upcoming: List<UpcomingDay> = emptyList(),
    val upcomingCount: Int = 0,
    val insights: List<Insight> = emptyList(),
    val saving: Saving? = null,
    /** What that saving does to the reserve's steps; null without it or past the last step. */
    val savingStep: SavingStep? = null,
    val issues: List<TodayIssue> = emptyList(),
    val issuesInWindow: Int = 0,
    val readAt: String = "",
    val habit: Habit? = null,
    /** Account movements the sheet does not have yet; null with no bank linked. */
    val bankMissing: List<MissingMovement>? = null,
    /** Para lançar (shared/queue.ts); null with no bank linked. */
    val queue: List<QueueItem>? = null,
    /** Para lançar items set aside with Ignorar, to bring back (shared/types.ts IgnoredItem). */
    val ignored: List<IgnoredItem> = emptyList(),
    /** Today's launches still in the sheet, to undo after the toast (Lançados hoje). */
    val launched: List<LaunchedItem> = emptyList(),
    /** When the banks were last read, beside Atualizar agora. */
    val bankSyncedAt: String? = null,
    /** Yesterday's Saldo against the accounts: the last card of Para lançar when they differ. */
    val saldo: SaldoView? = null,
    /** Para lançar says "Dia fechado": Hoje on screen counts the day in the streak. */
    val allLaunched: Boolean = false,
    /** Banks Meu Pluggy has not read for two days or more (engine bank.ts); empty from an older Worker. */
    val stalled: List<StalledBank> = emptyList(),
    /** Off in Ajustes, or no writer key yet: no launch buttons. */
    val writing: Boolean = false,
    /** Cards a purchase can be launched on: their closing day is known. */
    val entryCards: List<String> = emptyList(),
    /** The Diário previsto, for its review every 3 months; null from an older Worker. */
    val previsto: PrevistoView? = null,
    /** Mia's line at the top: what the daily watch found, or her routine; null when none. */
    val nota: MiaNote? = null,
    /** The day's moment, still to be told: opens by itself on the day's first opening, else a line. */
    val moment: Story? = null,
)

/**
 * Mia's line on top of Hoje (shared/types.ts MiaNote; specs/004-mia, "A linha da Mia em Hoje"):
 * one sentence written from the rules' own numbers. A tap asks her `pergunta` (her routine opens as it is) or, without
 * her, opens Faturas; tapped or set aside, it does not come back on any device.
 */
@Serializable
data class MiaNote(
    /** "vigia:<key>" or "rotina:<id>": what POST /api/mia/nota marks as seen. */
    val id: String,
    /** "vigia" or "rotina". */
    val tipo: String,
    val titulo: String,
    val texto: String,
    /** The fact alone, for Hoje's line; null when `texto` is all there is to say (or from an older Worker). */
    val curto: String? = null,
    val pergunta: String? = null,
    /** "mia" or "faturas". */
    val abre: String = "faturas",
)

/** The Diário previsto (specs/005-lancamentos, Fase 3): on or off, its value, the bank's suggestion. */
@Serializable
data class PrevistoView(
    val on: Boolean = false,
    /** Value per day; with it off, the Diário Neko uses for the pace. */
    val value: Long = 0,
    val since: String? = null,
    /** From the bank: what a usual day costs. Null with no bank, or too little of it. */
    val suggestion: DailySuggestion? = null,
    /** Every 3 months while on: the real cost of a day since `from`, beside the value. */
    val review: PrevistoReview? = null,
    /** The last year tab: the forecast fills the days up to its December. */
    val lastYear: Int = 0,
)

@Serializable
data class DailySuggestion(
    val cards: Long,
    val pix: Long,
    val total: Long,
    val perDay: Long,
    val from: String,
    val days: Int,
)

@Serializable
data class PrevistoReview(val real: Long, val from: String)

/**
 * One line of the sheet a launch changes (shared/queue.ts QueueLine): "Saída de 12 nov", from
 * `before` to `after`. For the Economia tab, which Neko does not read, `before` is null and `after`
 * is the change, signed.
 */
@Serializable
data class QueueLine(
    /** The column and the day, when the line stands alone: "Saída de 12 nov". */
    val label: String,
    /** Only the column, under a heading that already says the day: "Saída", "Reembolso". */
    val what: String = "",
    /** The day in the heading: "12 nov"; null for the Economia and for many days in one line. */
    val day: String? = null,
    /** "edit", "new" (a new line in the note) or "economia" (a signed change to the month's Economia). */
    val change: String = "edit",
    val before: Long? = null,
    val after: Long,
)

/**
 * One way to launch an item. `draft` goes back to the Worker as is (only value, day and name may
 * change, with Ajustar); null for a question that writes nothing, answered by `answer`.
 */
@Serializable
data class QueueOption(
    val label: String,
    val draft: JsonObject? = null,
    val answer: String? = null,
    val lines: List<QueueLine> = emptyList(),
    /** What it launches, in "Lançado: …": the item's name, or the line it settles. */
    val name: String = "",
    /** The value beside that name; null for a question and the Diário previsto. */
    val amount: Long? = null,
    val go: QueueGo = QueueGo(),
)

@Serializable
data class BankMove(val date: String, val amount: Long, val description: String)

/** An item Ignorar set aside, to bring back (shared/types.ts IgnoredItem). */
@Serializable
data class IgnoredItem(
    val key: String,
    val date: String,
    val title: String,
    /** "2 out · Pix". */
    val where: String = "",
    val brand: String? = null,
)

/** One item of Para lançar, in words ready to show (shared/queue.ts QueueItemView). */
@Serializable
data class QueueItem(
    val key: String,
    val kind: String,
    val date: String,
    val title: String,
    /** Under the title: "Pix · 3 out", "De outra pessoa · vence 12 nov". */
    val sub: String = "",
    /** The same in the list of items, when it says more: "6 compras novas · vence 12 nov". */
    val hint: String = "",
    /** The bank or the card whose mark the item wears; null for Mia's and the Diário previsto. */
    val brand: String? = null,
    /** What the owner told Mia, in the owner's words. */
    val said: String? = null,
    val options: List<QueueOption>,
    val bank: List<BankMove> = emptyList(),
    /** The bank's own text and value, only when the title and the amount do not already say them. */
    val atBank: AtBank? = null,
    val adjustable: Boolean = false,
    /** Why the item is there, in one plain sentence. */
    val note: String? = null,
    /** For a card bill: how each bill moves and the purchases behind it (shared/queue.ts PurchasesView). */
    val purchases: List<BillPurchases> = emptyList(),
    /** The value in the list of items; null for a question and the Diário previsto. */
    val amount: Long? = null,
    /** A bill the bank sent without the purchases behind it: the question to answer first. */
    val ask: BillAsk? = null,
    /** Outro valor, on an open card bill the bank's purchases don't explain (shared/queue.ts adjust). */
    val adjust: QueueAdjust? = null,
    /** The day in the sheet, behind "Ver o dia na planilha". */
    val url: String? = null,
)

@Serializable
data class AtBank(val text: String, val amount: Long)

/** What Lançar says: "Lançar" and, when one value sums it up, that value. */
@Serializable
data class QueueGo(val text: String = "Lançar", val amount: Long? = null)

/** "No app do Itaú, a fatura é R$ 2.000,00?", and why it is asked (shared/queue.ts BillAsk). */
@Serializable
data class BillAsk(val app: String, val bill: String, val amount: Long, val why: String)

/** The bill Outro valor changes, what the bank said, and what came back ahead of it (shared/queue.ts). */
@Serializable
data class QueueAdjust(val due: String, val bank: Long, val ahead: Long = 0)

@Serializable
data class UndoFirst(val title: String, val amount: Long)

/** One launch of today still in the sheet, to undo after the toast (shared/queue.ts LaunchedView). */
@Serializable
data class LaunchedItem(
    val entryId: String,
    val title: String,
    val amount: Long,
    /** "12 nov · Saída", and "e mais 1 linha" when the launch wrote more. */
    val where: String,
    /** A cell no longer holds what Neko wrote (the owner or another launch changed it): no Desfazer. */
    val changed: Boolean = false,
    /** The later launch in the same cell to undo first; none when only the sheet can undo this one. */
    val undoFirst: UndoFirst? = null,
    val brand: String? = null,
    /** The day in the sheet, where a changed launch is undone. */
    val url: String? = null,
)

/**
 * How one bill moves and why (shared/queue.ts PurchasesView). When `exact`, the first `shown`
 * lines (the biggest first) and `rest` add up to `change`; `rest` holds the other lines, the
 * parcels shown on an earlier bill (`repeated`) and the bank's `rounding`. Otherwise the lines are
 * only the newest on the bill.
 */
@Serializable
data class BillPurchases(
    val due: String,
    val exact: Boolean,
    val lines: List<BankLine>,
    val bill: Long = 0,
    val change: Long = 0,
    val repeated: Long = 0,
    val rounding: Long = 0,
    val shown: Int = 0,
    /** Over the figure: "6 compras novas na fatura"; null when no purchase explains it. */
    val head: String? = null,
    val rest: BillRest? = null,
)

/** The row that opens the rest, with all it is worth: "Mais 3 compras e um ajuste". */
@Serializable
data class BillRest(val text: String, val amount: Long)

/**
 * `diff` is bank − sheet, less what the items still in Para lançar will move (`launching`); `draft`
 * launches it on `date`, named by the owner. `waiting`: the planned lines that are the whole
 * difference, when the bank only has not moved them yet (no draft then).
 */
@Serializable
data class SaldoView(
    val date: String,
    val sheet: Long,
    val bank: Long,
    val diff: Long,
    val key: String = "saldo",
    /** "Saldo do Nubank", over "No fim de 4 out". */
    val title: String = "Saldo",
    val sub: String = "",
    val brand: String? = null,
    val launching: Long = 0,
    val stale: List<String> = emptyList(),
    val waiting: List<SaldoWaiting> = emptyList(),
    val draft: JsonObject? = null,
)

/** A bank Meu Pluggy stopped reading, and the last day it did (engine bank.ts). */
@Serializable
data class StalledBank(val label: String, val since: String)

/** A planned Entrada or Saída the sheet already counts and the bank has not moved yet (engine queue.ts). */
@Serializable
data class SaldoWaiting(val date: String, val column: String, val description: String, val amount: Long)

/** What POST /api/entries/lines answers: the lines a typed draft would change. */
@Serializable
data class TypedLines(val lines: List<QueueLine>)

/** What a launch or an undo did (worker/writer.ts CommitResult). */
@Serializable
data class LaunchResult(val entryId: String, val state: String, val error: String? = null)

/** A bank movement with no sheet line (engine bank.ts), and the line to paste into the note. */
@Serializable
data class MissingMovement(
    val date: String,
    val amount: Long,
    val description: String,
    val line: String,
)

/** What a closed month achieved (engine recap.ts `Win`): kind "blue", "kept" or "reserve". */
@Serializable
data class Win(val kind: String, val months: Int? = null, val share: Int? = null)

/**
 * Days the sheet changed or Para lançar said "Dia fechado", as a streak (engine habit.ts); a lone
 * missed day the next day mends keeps it.
 */
@Serializable
data class Habit(
    val streak: Int,
    val best: Int,
    val editedToday: Boolean,
    /** Para lançar was checked today with nothing left to launch; false from an older Worker. */
    val checkedToday: Boolean = false,
    /** Yesterday did not count: only today counting keeps the run. */
    val atRisk: Boolean = false,
    /** Today's edit mended yesterday: the day the repair is worth saying. */
    val mended: Boolean = false,
    /** Sunday to Saturday of this week: the widget's marks. */
    val week: List<HabitDay>,
    /** The last seven days, today last; empty on a copy kept before it existed. */
    val recent: List<HabitDay> = emptyList(),
    val milestone: Int? = null,
    /** The best run before this one, the day this run passed it and the day after. */
    val record: Int? = null,
    val next: Int? = null,
    val since: String? = null,
    /** Days logged last week; null until a whole week was watched. */
    val lastWeek: Int? = null,
)

/** `state` is "edited", "checked", "rest", "missed", "today" or "future". */
@Serializable
data class HabitDay(val date: String, val state: String)

/** What POST /habit/check answers: whether today now counts in the streak. */
@Serializable
data class HabitCheck(val counted: Boolean)

@Serializable
data class CanSpend(
    val card: String,
    val budget: Long,
    val budgetSource: String,
    val accumulated: Long,
    val daysLeft: Int,
    val closing: String,
    val due: String,
    val cycleDays: Int,
    val paceExpected: Long,
    val paceGap: Long,
    val overBy: Long,
    /** "over", "on-pace" or "ahead". */
    val pace: String,
    /**
     * "cycle": the usual card's bill. "month": with the Diário previsto on, cards and Pix against it.
     * "cards": next month's bills on all the owner's cards and this month's Pix against the ceiling.
     */
    val mode: String = "cycle",
    /** In month mode, how many days without spending bring the month back to the Diário. */
    val daysBehind: Int = 0,
    /**
     * What still fits: the budget minus what was spent, zero once past it. Never split by the days
     * left. Required: a Hoje cached by 0.73 or older lacks it and is dropped, never shown as zero.
     */
    val left: Long,
    /** In cards mode, the last mark of the ceiling reached: 0, 50, 75 or 100. */
    val used: Int = 0,
    /** How much of the budget is used, whole and rounded down; past 100 once over. Null without a budget. */
    val usedPercent: Int? = null,
    /** In month mode, what is left over the days left, today counted; null from an older Worker. */
    val perDay: Long? = null,
    /** In cards mode, `accumulated` in its two parts: next month's bills and this month's Pix. */
    val bills: Long = 0,
    val pix: Long = 0,
    /** In cycle mode, the usual card's closing day is a guess (due day − 7): its date is marked. */
    val closingEstimated: Boolean = false,
)

@Serializable
data class UpcomingItem(
    val date: String,
    val description: String,
    val amount: Long,
    /** "card", "bill" or "income". */
    val kind: String,
)

@Serializable
data class UpcomingDay(val date: String, val items: List<UpcomingItem>, val net: Long)

/** One warning; which fields are set depends on `kind`, as in the engine's Insight union. */
@Serializable
data class Insight(
    val kind: String,
    val start: String? = null,
    val deepest: Long? = null,
    val deepestDate: String? = null,
    val card: String? = null,
    val over: Long? = null,
    val label: String? = null,
    val amount: Long? = null,
    val change: Long? = null,
    val closing: String? = null,
    val already: Boolean? = null,
    val until: String? = null,
    val year: Int? = null,
    val month: Int? = null,
    /** Bills and card bills over the month's own income, in percent. */
    val share: Int? = null,
)

@Serializable
data class Saving(
    val date: String,
    val income: Long,
    val amount: Long,
    val until: String,
    val leftAtLowest: Long,
)

@Serializable
data class CellRef(val tab: String, val a1: String)

/** A Conferência point; which fields are set depends on `kind`, as in the engine's HealthIssue. */
@Serializable
data class HealthIssue(
    val kind: String,
    val date: String,
    val ref: CellRef,
    val column: String? = null,
    val notes: Long? = null,
    val cell: Long? = null,
    val sheet: Long? = null,
    val computed: Long? = null,
    val card: String? = null,
    val lines: List<String> = emptyList(),
)

@Serializable
data class TodayIssue(val issue: HealthIssue, val url: String)

@Serializable
data class Me(val email: String? = null)

/**
 * One message as GET /api/reminders sends it (worker/push.ts): `url` "/" opens Hoje,
 * "/#para-lancar" its Para lançar, "/faturas" Faturas, and a full address the sheet.
 */
@Serializable
data class Reminder(val title: String, val body: String, val url: String, val tag: String)

/** An alert born on the server (worker/notices.ts), shown once per `id`. */
@Serializable
data class Notice(
    val id: String,
    val title: String,
    val body: String,
    val url: String = "/",
    /** "ceiling" for the ceiling crossing a mark, which goes with the bills; "alert" otherwise. */
    val tag: String = "alert",
)

/** Today's two messages, the evening hour chosen in Ajustes, and the alerts still standing. */
@Serializable
data class RemindersView(
    val morning: Reminder? = null,
    val evening: Reminder? = null,
    /** Absent from a Worker that predates the choice: the old fixed 21:00. */
    val eveningHour: Int = 21,
    val notices: List<Notice> = emptyList(),
)

@Serializable
data class NoticesView(val notices: List<Notice> = emptyList())

@Serializable
data class EveningHourView(val eveningHour: Int)

/**
 * A card purchase read from a bank app's notification (purchases/PurchaseText.kt), as POST
 * /api/purchases takes it: nothing of the notice but these.
 */
@Serializable
data class PhonePurchase(
    /** The phone's key for the notice, so the same one is kept once. */
    val id: String,
    val bank: String,
    val amount: Long,
    val last4: String?,
    val merchant: String,
    /** When the bank notified, as an ISO instant. */
    val at: String,
)

/**
 * A bank app's notice of a purchase or a card, word for word (PurchaseText.keep), as POST
 * /api/purchases/notice takes it: read or not, it shows how the bank words its notices.
 */
@Serializable
data class BankNotice(
    /** The phone's key for the notice, so the same one is kept once. */
    val id: String,
    /** The bank app's package. */
    val app: String,
    val bank: String,
    val title: String,
    val text: String,
    /** When the bank notified, as an ISO instant. */
    val at: String,
    /** Whether a purchase was taken from it. */
    val read: Boolean,
)

/**
 * POST /api/statement: the bank's bill PDF read and kept, with the lines it added to what Open
 * Finance sent; or why it was not kept (`mismatch`, `unreadable`, `account`, `paused`).
 */
@Serializable
data class StatementAnswer(
    val read: Boolean,
    val due: String? = null,
    val cards: Int = 0,
    val lines: Int = 0,
    val added: List<StatementLine> = emptyList(),
    val reason: String? = null,
    val problems: List<StatementProblem> = emptyList(),
    val pausedUntil: String? = null,
)

@Serializable
data class StatementLine(val card: String, val description: String, val amount: Long)

@Serializable
data class StatementProblem(val card: String? = null, val printed: Long, val read: Long)

/** GET /api/mia: whether Mia is on and how much of the month's cap is spent (specs/004-mia). */
@Serializable
data class MiaStatus(
    val ligada: Boolean = false,
    val usadoPct: Int = 0,
    val pausadaAte: String? = null,
    /** 2 when her agent (Mia 2) answers: text as it comes, charts, every R$ checked. */
    val versao: Int = 1,
    /** False until the owner read what she uses and who gets it; null from a Worker that does not say. */
    val sobre: Boolean? = null,
    /** She keeps notes between conversations. */
    val memoria: Boolean = false,
    /** Her voice can say an answer (Ouvir). */
    val voz: Boolean = false,
)

/** Mia 2: where a value she wrote came from; not `conferido` when it came from nowhere. */
@Serializable
data class Mia2Valor(val conferido: Boolean, val tela: String? = null, val mes: String? = null)

@Serializable
data class Mia2Serie(val nome: String, val valores: List<Double>)

/** A chart she drew, values in reais, every one checked by the Worker before it is sent. */
@Serializable
data class Mia2Grafico(
    val titulo: String,
    val tipo: String,
    val rotulos: List<String>,
    val series: List<Mia2Serie>,
    val nota: String? = null,
    /** The label of the bar the answer is about, in ink; the others step back. */
    val destaque: String? = null,
    /** A line across the bars, as the teto. */
    val limite: Mia2Limite? = null,
)

@Serializable
data class Mia2Limite(val nome: String, val valor: Double)

/** Something she read to answer, and when it was read; `de` is "planilha" or "bancos". */
@Serializable
data class Mia2Fonte(val nome: String, val detalhe: String? = null, val de: String? = null, val lida: String? = null)

/** What the owner thought of an answer. */
@Serializable
data class Mia2Nota(val boa: Boolean, val motivo: String? = null)

/** A number of her board: a short label, the value in reais, checked, and where it came from. */
@Serializable
data class Mia2Numero(
    val rotulo: String,
    val valor: Double,
    val nota: String? = null,
    val tela: String? = null,
    val mes: String? = null,
)

/** One line of her answer as it streams (the site's Mia2Line); `t` says which fields it carries. */
@Serializable
data class Mia2Line(
    val t: String,
    val id: String? = null,
    val texto: String? = null,
    val valores: Map<String, Mia2Valor>? = null,
    val grafico: Mia2Grafico? = null,
    val numeros: List<Mia2Numero>? = null,
    val motivo: String? = null,
    /** `veredito`: the Neko's verdict on a purchase ("cabe", "aperta", "nao_cabe") and the purchase it checked. */
    val veredito: String? = null,
    val valor: Double? = null,
    val parcelas: Int? = null,
    val meio: String? = null,
    /** The card it went on, the main one when she was not told; none in Pix. */
    val cartao: String? = null,
    /** Split, the months the thing lasts, as said or as she guessed; 0 when used up at once. */
    val dura: Int? = null,
    /** `status`: what she is reading, a step of its own in the list. */
    val passo: String? = null,
    /** `leu`: everything the answer came from. */
    val fontes: List<Mia2Fonte>? = null,
    /** `fim`: the answer's place in the conversation, and how long her voice takes on it. */
    val turno: Int? = null,
    val segundos: Double? = null,
    /** `lancamento`: the item she left in Para lançar. */
    val chave: String? = null,
    val nome: String? = null,
    /** `anotei`: where the note is kept, for Desfazer. */
    val caminho: String? = null,
)

/**
 * What she left by herself (the site's Mia2Rotina): Sunday's week or the month just closed, the
 * start of a conversation the owner can go on with. `partes` are her answer's lines, as streamed.
 */
@Serializable
data class Mia2Rotina(
    val id: String,
    val tipo: String,
    val titulo: String,
    val dia: String,
    val sessao: String,
    val partes: List<Mia2Line>,
    /** "neg" when it brings bad news: the dot beside its name. */
    val tom: String? = null,
    val fontes: List<Mia2Fonte> = emptyList(),
    val segundos: Double? = null,
)

/** GET /api/mia2/rotina: her latest routine while it is news. */
@Serializable
data class Mia2RotinaView(val rotina: Mia2Rotina? = null)

/** A question to Mia 2, in the conversation she opened (`sessao`) or in a new one. */
@Serializable
data class Mia2Ask(val pergunta: String, val sessao: String? = null, val foto: Mia2Foto? = null)

/** The picture sent with a question, already small, in base64; the Neko never keeps it. */
@Serializable
data class Mia2Foto(val tipo: String, val dados: String)

/** A conversation the Neko keeps; `tipo` when her routine opened it. */
@Serializable
data class Mia2Conversa(
    val id: String,
    val titulo: String,
    val linha: String? = null,
    val em: String,
    val tipo: String? = null,
    val tom: String? = null,
)

/** GET /api/mia2/conversas; `antigas` counts those from before their words were kept. */
@Serializable
data class Mia2Conversas(val conversas: List<Mia2Conversa>, val antigas: Int = 0)

/** A question of a kept conversation and her answer; `foto` when it had a picture, which was not kept. */
@Serializable
data class Mia2TurnoGuardado(
    val n: Int,
    val pergunta: String,
    val foto: Boolean = false,
    val partes: List<Mia2Line> = emptyList(),
    val fontes: List<Mia2Fonte> = emptyList(),
    val fim: String? = null,
    val nota: Mia2Nota? = null,
    val segundos: Double? = null,
)

/** GET /api/mia2/conversas/:id. */
@Serializable
data class Mia2ConversaAberta(val conversa: Mia2Conversa, val turnos: List<Mia2TurnoGuardado>)

@Serializable
data class Mia2Restam(val restam: Int)

/** Something she noted of what the owner told her. */
@Serializable
data class Mia2Lembranca(val id: String, val texto: String, val em: String)

@Serializable
data class Mia2Lembrancas(val ligada: Boolean, val lembrancas: List<Mia2Lembranca>)

@Serializable
data class Mia2Prefs(val sobre: Boolean, val memoria: Boolean)

/** Lançar com a Mia: the fields a sentence gave; each one only when the engine trusted it. */
@Serializable
data class MiaEntry(
    val kind: String? = null,
    val amount: Long? = null,
    val date: String? = null,
    val description: String? = null,
    val card: String? = null,
    val installments: Int? = null,
)

@Serializable
data class MiaEntryReply(val lancamento: MiaEntry? = null)

/** A value the engine handed out: money in `cents`, or a whole percent in `pct`. */
@Serializable
data class MiaValue(
    val tipo: String,
    val rotulo: String,
    val tela: String,
    val mes: String? = null,
    val cents: Long? = null,
    val pct: Int? = null,
)

/** One answer: `{{vN}}` in the text, each one's value beside it. */
@Serializable
data class MiaReply(val texto: String, val valores: Map<String, MiaValue> = emptyMap(), val modelo: String? = null)

@Serializable
data class MiaTurn(val pergunta: String, val resposta: String)

/** What Mia gets with a question: the last exchanges and the values they showed. */
@Serializable
data class MiaAsk(val pergunta: String, val historico: List<MiaTurn>, val valores: Map<String, MiaValue>)
