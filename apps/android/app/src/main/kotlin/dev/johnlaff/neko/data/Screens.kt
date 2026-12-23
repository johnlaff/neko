package dev.johnlaff.neko.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * What GET /api/invoices, /api/months and /api/ajustes return (apps/neko/src/shared/screens.ts),
 * already filtered, grouped and sorted. Money is integer cents, dates `yyyy-MM-dd`.
 */
@Serializable
data class InvoicesView(
    val today: String,
    val readAt: String = "",
    val hasCards: Boolean = false,
    /** Oldest first, each with the cards due in it. */
    val months: List<InvoiceMonth> = emptyList(),
    /** The month to open on: the next bill still to pay. */
    val current: String? = null,
    /** Mean of the non-empty months before today's: the chart's dashed line. */
    val average: Long? = null,
    val buyToday: List<BuyGroup> = emptyList(),
    /** Last bank read; null with no bank linked. */
    val bank: BankRead? = null,
    /** Monthly charges found on the bank, with the marks to cancel; null with none left nor taken out. */
    val subscriptions: Subscriptions? = null,
    /** Names already used for someone else's purchases, most recent first, to pick again. */
    val people: List<String> = emptyList(),
    /** Colour and phone of each one, as Ajustes › Pessoas keeps them. */
    val profiles: List<Person> = emptyList(),
    /** People whose part goes into the sheet when their Pix lands, not on the due day. */
    val onArrival: List<String> = emptyList(),
    /** Every purchase in parcels (specs/008-parcelas); null with none. */
    val parcels: Parcels? = null,
    /** Pontos Livelo (specs/011-pontos); null before its first e-mail. */
    val points: PointsView? = null,
    /** VR and VA (specs/012-alelo), with no card before the first reading; null when they could not be read. */
    val vouchers: VouchersView? = null,
)

/** Faturas › Pontos Livelo (shared/points.ts): how many points there are and what moved them. */
@Serializable
data class PointsView(
    val balance: Long,
    /** Where the balance comes from and how fresh it is. */
    val source: String = "",
    /** What expires next, as last read on Livelo's page; null when that is not known. */
    val expiry: PointsExpiry? = null,
    /** Newest first, a year at most. */
    val months: List<PointsMonth> = emptyList(),
    /** `O histórico começa em 15 set.`, `Um ano de histórico, desde novembro de 2025.` */
    val footnote: String = "",
)

@Serializable
data class PointsExpiry(
    /** Those of the first month some do, or of the year when only the sum is known; 0 with none. */
    val points: Long,
    /** `Vencem em janeiro`, `Vencem a partir de 31 jan`, `Nenhum ponto a vencer`. */
    val title: String,
    /** `Dia 31 · lido hoje`, with the days left when they are few. */
    val note: String,
    /** Close enough to say so in Faturas too. */
    val soon: Boolean = false,
    /** `em janeiro`, to follow the points in a sentence. */
    @SerialName("when") val from: String = "",
    /** The year, month by month; null when only its sum is known, or there is nothing in it. */
    val detail: PointsLapses? = null,
)

@Serializable
data class PointsLapses(
    val points: Long,
    /** `Próximos 12 meses · lido na Livelo hoje`. */
    val note: String,
    val months: List<PointsLapseMonth> = emptyList(),
)

/** A month some points expire in. */
@Serializable
data class PointsLapseMonth(
    /** `yyyy-MM`. */
    val key: String,
    /** `Janeiro`, or `Outubro de 2027` when this month's name is a year away. */
    val name: String,
    /** `Dia 31`, `2 datas, 6 e 14`, `3 datas, de 2 a 14`. */
    val note: String,
    val points: Long,
    /** Each day of it, when there is more than one. */
    val days: List<PointsLapseDay> = emptyList(),
)

@Serializable
data class PointsLapseDay(
    /** `2 fev`. */
    val name: String,
    val points: Long,
)

@Serializable
data class PointsMonth(
    /** `yyyy-MM`. */
    val key: String,
    /** `Outubro`, or `Dezembro de 2025` outside today's year. */
    val name: String,
    @SerialName("in") val entered: Long = 0,
    @SerialName("out") val left: Long = 0,
    val rows: List<PointsRow> = emptyList(),
)

@Serializable
data class PointsRow(
    /** `cartao`, `viagem`, `compra`, `troca` or `ajuste`. */
    val icon: String = "",
    val title: String,
    val note: String,
    /** Signed: what it did to the balance. */
    val points: Long,
    /** A partner's credits of the month, one by one; null when there is only one. */
    val detail: PointsDetail? = null,
)

@Serializable
data class PointsDetail(val note: String, val each: List<PointsCredit> = emptyList())

@Serializable
data class PointsCredit(val date: String, val points: Long)

/** Faturas › Alelo (shared/vouchers.ts): what VR and VA have, the next benefit and the statement. */
@Serializable
data class VouchersView(
    /** `Lido na Alelo hoje, 08:20`; empty before the first reading. */
    val source: String = "",
    /** `lido em 28 set`, once a card's next benefit is overdue: Faturas says it. Empty while it holds. */
    val late: String = "",
    /** Refeição first; empty before the first reading. */
    val cards: List<VoucherCardView> = emptyList(),
    val benefits: List<VoucherBenefit> = emptyList(),
    val daily: List<VoucherDaily> = emptyList(),
    /** Newest first, a year at most. */
    val months: List<VoucherMonth> = emptyList(),
    /** `O histórico começa em 15 set.`, as in Pontos Livelo; empty with no movement. */
    val footnote: String = "",
)

@Serializable
data class VoucherCardView(
    /** `refeicao` or `alimentacao`. */
    val kind: String,
    /** `Refeição`, with the card's last digits when there are two of a kind. */
    val name: String,
    /** `VR`, `VA`, told apart as the names are. */
    val short: String,
    val balance: Long,
)

@Serializable
data class VoucherBenefit(
    /** `Próximo benefício em 30 out`. */
    val title: String,
    val note: String,
    /** What was read no longer holds: only a new reading tells. */
    val late: Boolean = false,
)

/** What Alelo suggests spending a day on a card. */
@Serializable
data class VoucherDaily(val name: String, val amount: Long, val note: String)

@Serializable
data class VoucherMonth(
    /** `yyyy-MM`. */
    val key: String,
    /** `Outubro`, or `Dezembro de 2025` outside today's year. */
    val name: String,
    val sums: VoucherFilterSums = VoucherFilterSums(),
    val rows: List<VoucherRow> = emptyList(),
)

/** What came in and went out in a month, for each thing the statement can show. */
@Serializable
data class VoucherFilterSums(
    val tudo: VoucherSums = VoucherSums(),
    val refeicao: VoucherSums = VoucherSums(),
    val alimentacao: VoucherSums = VoucherSums(),
)

@Serializable
data class VoucherSums(@SerialName("in") val entered: Long = 0, @SerialName("out") val left: Long = 0)

@Serializable
data class VoucherRow(
    val kind: String,
    val title: String,
    /** `5 out`. */
    val day: String,
    /** Signed: what it did to the card. */
    val amount: Long,
)

@Serializable
data class BankRead(val syncedAt: String? = null)

/** Faturas › Parcelas (shared/screens.ts ParcelsView): the next bills to pay and every plan. */
@Serializable
data class Parcels(
    /** The bills it is about, `yyyy-MM`. */
    val month: String,
    /** The owner's first, when there are any; then each person's. */
    val sides: List<ParcelSide> = emptyList(),
    /** Bills still to pay whose sheet amount is short of the parcels the bank has on them. */
    val short: List<ShortBill> = emptyList(),
    /** What the sheet lacks on all of those bills together. */
    val shortBy: Long = 0,
    /** The owner's cards with a bill in the month and nothing from the bank to read parcels from. */
    val leftOut: List<String> = emptyList(),
)

@Serializable
data class ShortBill(val card: String, val due: String, val missing: Long = 0)

/** The owner's parcels (`person` null), or one person's. */
@Serializable
data class ParcelSide(
    val person: String? = null,
    val count: Int = 0,
    val now: Long = 0,
    val ofIncome: Int? = null,
    val ofCeiling: Int? = null,
    val previous: ParcelPrevious? = null,
    val left: Long = 0,
    /** Of `left`, what comes after the month's bills; a copy kept by an older version lacks it. */
    val after: Long = left - now,
    val last: String,
    val months: List<ParcelMonth> = emptyList(),
    val groups: List<ParcelGroup> = emptyList(),
    val ended: ParcelEnded? = null,
)

@Serializable
data class ParcelPrevious(val month: String, val amount: Long, val started: Int, val ended: Int)

/** One month ahead: only what was already bought. */
@Serializable
data class ParcelMonth(
    val key: String,
    val amount: Long,
    val ofIncome: Int? = null,
    val ofCeiling: Int? = null,
    val plans: Int = 0,
    val ending: List<String> = emptyList(),
)

/** Plans whose last parcel is on one month's bills, and what leaves the bills after it. */
@Serializable
data class ParcelGroup(val last: String, val frees: Long, val plans: List<ParcelPlan> = emptyList())

@Serializable
data class ParcelEnded(val month: String, val amount: Long, val plans: List<ParcelPlan> = emptyList())

/** One purchase in parcels, as one side sees it. */
@Serializable
data class ParcelPlan(
    /** What a mark of it holds on to; null on someone else's card or with no store. */
    val key: String? = null,
    val card: String,
    val description: String,
    val date: String? = null,
    val installments: Int,
    /** The parcel on the month's bills; 0 when its first one comes on a later bill. */
    val installment: Int,
    val first: String,
    val last: String,
    val amount: Long,
    /** This side's part of one parcel. */
    val part: Long,
    val paid: Long = 0,
    val left: Long = 0,
    val person: String? = null,
    /** Their part of each parcel, when split. */
    val share: Long? = null,
    val theirCard: Boolean = false,
)

/**
 * Charges of the same value back each month on the owner's cards, with his marks (engine
 * `subscriptionList`): what to cancel, what he kept, what he cut, what is not a subscription.
 */
@Serializable
data class Subscriptions(
    /** Biggest first. */
    val items: List<Subscription> = emptyList(),
    val total: Long = 0,
    /** One month of the ones marked to cancel. */
    val toCancel: Long = 0,
    /** Neither marked to cancel nor kept: what "Revisar uma a uma" goes through first. */
    val undecided: Int = 0,
    /** Marked to cancel and no longer charging. */
    val cut: CutSubscriptions = CutSubscriptions(),
    /** What the owner said is not a subscription, still charging. */
    val hidden: List<Subscription> = emptyList(),
)

@Serializable
data class CutSubscriptions(val items: List<CutSubscription> = emptyList(), val total: Long = 0)

@Serializable
data class CutSubscription(
    val key: String,
    val description: String,
    val amount: Long,
    /** The day it was marked to cancel; null for an old mark. */
    val on: String? = null,
)

@Serializable
data class Charge(val date: String, val amount: Long)

@Serializable
data class SubscriptionSplit(val person: String, val share: Long)

@Serializable
data class Subscription(
    val key: String,
    val description: String,
    val card: String,
    val amount: Long,
    val last: String,
    val charges: Int,
    val twin: Boolean = false,
    /** Its latest charges, oldest first. */
    val charged: List<Charge> = emptyList(),
    /** What it charged before it went up; null when it did not. */
    val before: Long? = null,
    /** How much more it charges than before; null when it did not go up. */
    val rise: Long? = null,
    val isNew: Boolean = false,
    val cancel: Boolean = false,
    val kept: Boolean = false,
    /** The day it charged again after the mark to cancel; null when it did not. */
    val again: String? = null,
    /** The key a split of it is saved under. */
    val splitKey: String? = null,
    /** Someone pays part of it each month. */
    val split: SubscriptionSplit? = null,
    /** Since when it charges and how many times, as far as the bank's records go. */
    val history: ChargeHistory? = null,
)

/** `older`: the bank's own records begin about then, so it may be older than they say. */
@Serializable
data class ChargeHistory(val since: String, val charges: Int, val older: Boolean = false)

/** Every card due in one month (shared/screens.ts InvoiceMonthView). */
@Serializable
data class InvoiceMonth(
    val key: String,
    val total: Long,
    val past: Boolean = false,
    val future: Boolean = false,
    val cards: List<InvoiceRow> = emptyList(),
    /** The month against the bank; null when the bank has none of its bills. */
    val bank: MonthBank? = null,
    /** Purchases on the month's bills marked as someone else's: what each will pay back. */
    val owed: List<Owed> = emptyList(),
)

/** One person's purchases on a month's bills (engine `Owed`); `later` is their parcels still to come. */
@Serializable
data class Owed(
    val person: String,
    val total: Long,
    val later: Long = 0,
    val lines: Int = 0,
    /** Biggest first, each with the bill it is on. */
    val items: List<OwedItem> = emptyList(),
    /** The bills of their own cards due that month. */
    val cards: List<OwedCard> = emptyList(),
    /** The only one a copy kept by an older app has. */
    private val card: OwedCard? = null,
    /** The last bill with a parcel of theirs, `yyyy-MM`, when parcels are still to come. */
    val until: String? = null,
    /** Their part goes into the sheet when their Pix lands, not on the due day. */
    val onArrival: Boolean = false,
) {
    val bills get() = cards.ifEmpty { listOfNotNull(card) }
}

@Serializable
data class OwedCard(val card: String, val amount: Long, val due: String)

/** One of someone else's purchases: its card, the due day of its bill, the parcels still to come. */
@Serializable
data class OwedItem(
    val card: String,
    val description: String,
    val amount: Long,
    val date: String? = null,
    val installment: Int? = null,
    val installments: Int? = null,
    /** What they pay of it: all of it, or their share when split. */
    val part: Long = amount,
    val later: Long = 0,
    val due: String? = null,
    /** Its mark, to change whose it is from here. */
    val key: String = "",
)

@Serializable
data class MonthBank(val disagree: Int = 0, val parcels: Long = 0, val fresh: Long = 0)

/** One card's bill in a month: the sheet's amount, where it stands, what the bank has on it. */
@Serializable
data class InvoiceRow(
    val card: String,
    /** The card's last four digits, as the bank says; null without a bank or with more than one. */
    val last4: String? = null,
    val due: String,
    val closing: String,
    val amount: Long,
    /** "due", "closed", "open" or "future". */
    val state: String,
    val closesInDays: Int = 0,
    val closingEstimated: Boolean = false,
    val others: Boolean = false,
    /** Whose card it is, for a card someone else pays, when a named person's name is in it. */
    val owner: String? = null,
    val reimbursed: Boolean = false,
    /** The day the sheet has the money coming back; null without one. */
    val payback: String? = null,
    /** Of the bank's lines, the owner's and each other person's part; null when all the owner's. */
    val split: BillSplit? = null,
    /** The bank's side of this bill; null while the bank has nothing on it. */
    val bank: RowBank? = null,
    val limit: CardLimit? = null,
    /**
     * One of the linked banks has this card, so its purchases can show up here. A copy kept by an
     * older version does not say it, but what the bank sent does.
     */
    val linked: Boolean = bank != null || limit != null,
    val history: List<MonthAmount> = emptyList(),
)

@Serializable
data class BillSplit(val mine: Long, val theirs: List<PersonAmount> = emptyList())

@Serializable
data class PersonAmount(val person: String, val amount: Long)

@Serializable
data class RowBank(
    val amount: Long,
    val parcels: Long = 0,
    val gap: Long = 0,
    val closed: Boolean = false,
    val disagrees: Boolean = false,
    val onlyParcels: Boolean = false,
    /** The last bill of the parcels on this one, `yyyy-MM`; null without parcels. */
    val parcelsUntil: String? = null,
    val lines: List<BankLine> = emptyList(),
)

@Serializable
data class BankLine(
    val description: String,
    val amount: Long,
    val date: String? = null,
    val installment: Int? = null,
    val installments: Int? = null,
    /** What a mark of someone else's holds on to; null for a refund or an old line. */
    val key: String? = null,
    /** Whose it is, when marked as someone else's; null for yours. */
    val person: String? = null,
    /** What that person pays of it: all of it, or their share when split; null for yours. */
    val part: Long? = null,
    /** What is left of it for the owner, when split; null for a purchase that is all one person's. */
    val mine: Long? = null,
    /** A parcel's last bill, `yyyy-MM`; null for anything else. */
    val endsIn: String? = null,
    /** Only on the bank's bill PDF: Open Finance left it out (or put it on another bill). */
    val fromStatement: Boolean = false,
)

@Serializable
data class CardLimit(val limit: Long, val available: Long)

@Serializable
data class MonthAmount(val month: String, val amount: Long)

/** GET /api/banks (shared/types.ts BanksResponse): Ajustes › Bancos e contas. */
@Serializable
data class BanksView(
    val configured: Boolean = false,
    val cards: List<BankCard> = emptyList(),
    val items: List<BankItem> = emptyList(),
)

@Serializable
data class BankCard(val accountId: String, val cardNumber: String?, val card: String)

@Serializable
data class BankItem(
    val itemId: String,
    val label: String,
    val syncedAt: String? = null,
    val error: String? = null,
    val accounts: List<BankAccount> = emptyList(),
)

@Serializable
data class BankAccount(
    val id: String,
    val name: String,
    val card: Boolean = false,
    val last4: String? = null,
    val balance: Long = 0,
    val cardNumbers: List<String> = emptyList(),
    /** For an account (not a card): "guardado" or "corrente", as the owner said; null unanswered. */
    val use: String? = null,
)

@Serializable
data class BankLink(val itemId: String, val label: String)

@Serializable
data class BuyGroup(
    val cards: List<String>,
    val payInDays: Int,
    val due: String,
    val bestDate: String,
    val estimated: Boolean = false,
)

@Serializable
data class MonthsView(
    val today: String,
    val readAt: String = "",
    val current: String? = null,
    val months: List<MonthItem> = emptyList(),
    /** Next payday's saving: the termômetro marks its day in that month. */
    val saving: Saving? = null,
    /** The emergency reserve; null before a month closed. */
    val reserve: Reserve? = null,
    /** The reserve in steps, up to the method's 6 and 12 months; null without a reserve. */
    val steps: ReserveSteps? = null,
    /** The sheet's Economia tab, one entry per year. */
    val years: List<YearTotals> = emptyList(),
    /** Warnings that live here, not on Hoje: all on today's month, each also on its own. */
    val warnings: List<Insight> = emptyList(),
    /** Moments told in the last seven days, to see again. */
    val moments: List<Story> = emptyList(),
)

/** The method's emergency reserve: cost of living times 6 to 12 months, against what was kept. */
@Serializable
data class Reserve(
    val cost: Long,
    val costMonths: Int,
    val min: Long,
    val max: Long,
    val kept: Long,
    val coveredTenths: Int,
)

/** A step on the way to the reserve: `months` is null for the first one, a plain amount. */
@Serializable
data class ReserveStep(val amount: Long, val months: Int? = null)

/** The steps (engine reserve.ts): how many are kept, the next one and what it still needs. */
@Serializable
data class ReserveSteps(
    val steps: List<ReserveStep>,
    val reached: Int,
    val next: ReserveStep? = null,
    val missing: Long,
)

/** What the payday saving does to the steps: the step reached, or the next one and what it needs. */
@Serializable
data class SavingStep(val step: ReserveStep, val index: Int, val missing: Long)

@Serializable
data class YearTotals(val year: Int, val entrada: Long, val saved: Long, val savedShare: Int? = null)

@Serializable
data class MonthItem(
    val key: String,
    val year: Int,
    val month: Int,
    val past: Boolean = false,
    val future: Boolean = false,
    val startBalance: Long = 0,
    val entrada: Long = 0,
    val saida: Long = 0,
    val diario: Long = 0,
    val endSheet: Long = 0,
    val result: Long? = null,
    val outflows: List<Outflow> = emptyList(),
    val fixed: List<Fixed> = emptyList(),
    val fixedTotal: Long = 0,
    /** Each day's balance and band, with what moved it: the line of "Saldo dia a dia". */
    val days: List<ThermoDay> = emptyList(),
    /** Saída under a "Reserva:" header, and its whole-percent share of entradas. */
    val saved: Long = 0,
    val savedShare: Int? = null,
    /** The part of `saved` dated up to today: less than it while Reserva lines are still ahead. */
    val savedToDate: Long = 0,
    /** Saída plus diário minus what was saved. */
    val livingCost: Long = 0,
    /** The diário médio real: what a day cost, card bills included; null on a month ahead. */
    val dailyAverage: Long? = null,
    /** What a closed month achieved, as its recap showed it; empty for the others. */
    val wins: List<Win> = emptyList(),
    /** A closed month's own story, for "Ver o resumo"; null when it ended below zero or has none. */
    val story: Story? = null,
    /** What the top's colour says of the month (engine month.ts monthState). */
    val state: MonthState = MonthState(),
    /** The month's largest falls, named on the balance's line. */
    val falls: List<MonthFall> = emptyList(),
)

/** `tone` is "good", "attention", "negative" or "neutral". */
@Serializable
data class MonthState(
    val tone: String = "neutral",
    /** The first day from today on that ends below zero, on a month not closed; null without one. */
    val below: Int? = null,
)

/** A day the balance fell by a lot, and what took most of it: "cards", "bill" or "diario". */
@Serializable
data class MonthFall(
    val day: Int = 0,
    val kind: String,
    /** How many card bills, when they are what it is. */
    val cards: Int = 0,
    /** The line's own words in the sheet; empty when it has none, and for the card bills. */
    val label: String = "",
)

@Serializable
data class Outflow(
    val label: String,
    val amount: Long,
    val count: Int = 1,
    /** "card" or "bill". */
    val kind: String = "bill",
    val change: Long? = null,
    val others: Boolean = false,
    /** The last months of this destination, oldest first, opened by a tap on its line. */
    val trend: List<TrendPoint> = emptyList(),
    /** Its bill that comes back every month or its installment; null for the others. */
    val fixed: Fixed? = null,
)

@Serializable
data class TrendPoint(val year: Int, val month: Int, val amount: Long)

@Serializable
data class Fixed(val label: String, val amount: Long, val installment: Installment? = null)

@Serializable
data class Installment(val paid: Int, val total: Int, val ends: YearMonth, val left: Long)

@Serializable
data class YearMonth(val year: Int, val month: Int)

@Serializable
data class AjustesView(
    val settings: UserSettings,
    val cards: List<CardConfig> = emptyList(),
    val dailyAuto: Long = 0,
    /** The Diário previsto; null from a Worker that predates it. */
    val previsto: PrevistoView? = null,
    /** Avisos de compra: how each bank app's reads fared against the bank. */
    val phone: List<PhoneTrust> = emptyList(),
    /** Everyone the owner splits with, the ones named only on a purchase included. */
    val people: List<PersonSetting> = emptyList(),
    /** Hoje's figure, for the picture of its top; null when Hoje has none. */
    val canSpend: CanSpend? = null,
    /** The card Neko follows while the owner picked none; null when they did, or with no card. */
    val autoCard: String? = null,
)

/** Someone the owner shares purchases with (shared/people.ts Person); the photo is only on the device. */
@Serializable
data class Person(
    val name: String,
    /** A key of `PERSON_COLORS` (ui/People.kt). */
    val color: String = "teal",
    /** Digits with the country's, as a WhatsApp link takes them. */
    val phone: String? = null,
    /** Their cards, by the name in the sheet. */
    val cards: List<String> = emptyList(),
)

/** A person as Ajustes › Pessoas lists them (shared/screens.ts PersonSetting). */
@Serializable
data class PersonSetting(
    val name: String,
    val color: String = "teal",
    val phone: String? = null,
    val cards: List<String> = emptyList(),
    /** Purchases marked as theirs, or split with them. */
    val splits: Int = 0,
    /** Their name is on purchases, so on lines of the sheet too: it no longer changes. */
    val named: Boolean = false,
)

/** One bank app's reads against the bank (engine phone.ts PhoneTrust). */
@Serializable
data class PhoneTrust(
    val bank: String,
    /** Reads the bank already judged: it brought them, or never did. */
    val judged: Int = 0,
    /** Of those, the ones the bank brought: same card, same amount. */
    val matched: Int = 0,
    /** The ceiling counts this bank app's reads (released by hand on the Worker). */
    val trusted: Boolean = false,
)

/** The Worker's UserSettings (apps/neko/src/shared/types.ts), the part the app shows. */
@Serializable
data class UserSettings(
    val dailyForecast: Long? = null,
    val usualCard: String? = null,
    val cycleBudget: Long? = null,
    val cards: List<CardDays> = emptyList(),
    val othersCards: List<String> = emptyList(),
    val reviewed: List<String> = emptyList(),
    /** Lançar pelo Neko. */
    val writing: Boolean? = null,
    /** The moments' switch. */
    val moments: Boolean? = null,
    /** What Neko and Mia call the owner; empty until they say. */
    val ownName: String = "",
)

@Serializable
data class CardDays(val name: String, val closingDay: Int, val dueDay: Int)

@Serializable
data class CardConfig(
    val name: String,
    val dueDay: Int,
    val closingDay: Int,
    val closingEstimated: Boolean = false,
)

/** One day of the termômetro; `band` is "negative", "attention", "healthy" or "surplus". */
@Serializable
data class ThermoDay(
    val day: Int,
    val balance: Long,
    val band: String,
    /** After today: a forecast, not what happened. */
    val future: Boolean = false,
    val moves: List<DayMove> = emptyList(),
)

/** What moved a day's balance; `kind` is "income", "bill", "card" or "diario". */
@Serializable
data class DayMove(val kind: String, val description: String = "", val amount: Long)

/** GET /api/history: this month's end as read along the month; `delta` is how much it moved. */
@Serializable
data class HistoryView(val points: List<HistoryPoint> = emptyList(), val delta: Long? = null)

@Serializable
data class HistoryPoint(val today: String, val monthEndProjected: Long)

/** One signed-in device, as GET /api/sessions lists them (the current one first). */
@Serializable
data class Device(
    val id: String,
    val device: String,
    val lastSeenAt: String = "",
    val current: Boolean = false,
)

/**
 * GET /api/usage: how often each screen and tap was used in the last [window] days, counted on
 * Neko's own server. Only counts: nothing of what the screens showed.
 */
@Serializable
data class UsageSummary(
    val window: Int,
    /** Days with any use, on either app. */
    val days: Int,
    val android: Int,
    val web: Int,
    /** Every screen, then every button, then every kind of notification, the ones never used with zero. */
    val screens: List<UsageCount>,
    val taps: List<UsageCount>,
    /** Taps on each kind of notification; absent from a Worker that predates them. */
    val notices: List<UsageCount> = emptyList(),
)

@Serializable
data class UsageCount(val event: String, val label: String, val count: Int)

/** GET /api/simulate: a purchase today on the usual card, in parcels (engine/installments.ts). */
@Serializable
data class InstallmentSimulation(
    val cycle: SimulatedCycle,
    val parcels: List<Parcel> = emptyList(),
    val lowest: MonthEnd? = null,
    val firstNegative: MonthEnd? = null,
)

@Serializable
data class SimulatedCycle(val remaining: Long, val due: String)

@Serializable
data class Parcel(val due: String, val amount: Long)

@Serializable
data class MonthEnd(val year: Int, val month: Int, val end: Long, val date: String? = null)

/**
 * POST /api/scenario: Simular (shared/screens.ts scenarioView). The sheet's balances under a pace
 * for the day to day and a few what-ifs; nothing is saved, and every answer is asked again.
 */
@Serializable
data class ScenarioView(
    /** "planilha", "teto" or "media": the one this answer used. */
    val pace: String,
    /** What each month ahead spends in the scenario; null for the sheet as it is. */
    val monthly: Long? = null,
    val days: List<ScenarioDay> = emptyList(),
    val months: List<ScenarioMonth> = emptyList(),
    val lowest: ScenarioPoint? = null,
    /** The lowest balance of the sheet as it is, on the same days. */
    val sheetLowest: ScenarioPoint? = null,
    val firstNegative: ScenarioPoint? = null,
    val saving: Saving? = null,
    /**
     * The months from next on (`YYYY-MM`) whose own bills already take the whole pace: there the
     * answer counts nothing else spent, a premise said out loud.
     */
    val full: List<String> = emptyList(),
    /** What the changes take from (negative) or add to the lowest balance and the end; null without changes. */
    val effect: ScenarioEffect? = null,
    /** Each change on its own, in the order asked, without the refused ones. */
    val effects: List<ScenarioChangeEffect> = emptyList(),
    val today: String,
    /** When the sheet was read: the answer is only as fresh as that. */
    val readAt: String = "",
    /** The sheet's last day: nothing past it to simulate on. */
    val end: String,
    /** The usual card a purchase goes on, and the bill its first parcel lands on. */
    val card: String? = null,
    val due: String? = null,
    /** The cards a purchase can go on, the usual one first, each with the bill it would land on. */
    val cards: List<ScenarioCard> = emptyList(),
    /** The paces this sheet and Ajustes allow, in order. */
    val paces: List<String> = listOf("planilha"),
    /** What the ceiling and the last months' average spend a month; null without one. */
    val spends: ScenarioSpends = ScenarioSpends(),
    /** The first day the pace counts (next month's first); null for the sheet as it is. */
    val paceFrom: String? = null,
    /** The changes the engine refused, by their place in the ask; the answer leaves them out. */
    val refused: List<Int> = emptyList(),
    val canSpend: ScenarioCanSpend? = null,
)

@Serializable
data class ScenarioCard(val name: String, val due: String)

@Serializable
data class ScenarioEffect(val lowest: Long, val end: Long)

/** One change on its own: its effect, the parcels the pace holds, and the dates the sheet reaches. */
@Serializable
data class ScenarioChangeEffect(
    val lowest: Long,
    val end: Long,
    /** The lowest balance with this change alone. */
    val lowestBalance: Long = 0,
    val inPace: ScenarioHeld? = null,
    /** "Ainda cabem" with this change alone on it; null when the plan does not measure it. */
    val cycle: SimulatedCycle? = null,
    val counted: Int = 0,
    val of: Int = 0,
)

/** A purchase's parcels inside the pace: they move no balance and leave less of each month. */
@Serializable
data class ScenarioHeld(val count: Int, val amount: Long, val perMonth: Long, val until: String)

@Serializable
data class ScenarioSpends(val teto: Long? = null, val media: Long? = null)

@Serializable
data class ScenarioDay(val date: String, val sheet: Long, val sim: Long)

@Serializable
data class ScenarioMonth(val year: Int, val month: Int, val endSheet: Long, val endSim: Long)

@Serializable
data class ScenarioPoint(val date: String, val balance: Long)

/** Hoje's "Ainda cabem" as a purchase's own figure reads it. */
@Serializable
data class ScenarioCanSpend(val mode: String, val left: Long, val overBy: Long, val due: String = "")

/** What Simular asks: a pace (null for the default) and the what-ifs typed so far. */
@Serializable
data class ScenarioBody(val pace: String? = null, val changes: List<ScenarioChange> = emptyList())

/** A purchase (`count` parcels on `card`, or "pix", which goes out today) or money in or out (`date`, repeated `months` months). */
@Serializable
data class ScenarioChange(
    val kind: String,
    val amount: Long,
    val count: Int? = null,
    val date: String? = null,
    val months: Int? = null,
    val card: String? = null,
)

/** A decision about a subscription, as PUT /banks/subscription takes it; `None` takes it off. */
enum class SubscriptionMark(val wire: String?) { Cancel("cancel"), Keep("keep"), None(null) }
