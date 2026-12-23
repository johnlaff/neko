# Architecture

How Neko is put together, for someone (or some agent) about to change it. It names files and
types instead of linking them, and covers only what changes rarely; the behavior of each feature
lives in `specs/`.

## Bird's eye view

The owner keeps a Google Sheet by hand, in the "gasto diário" method: one row per day, with
Entrada, Saída, Diário and Saldo columns, and each amount explained in the cell's note
(`R$ 12,34 - Mercado`). The sheet is the source of truth. Neko reads it, computes what the sheet
does not show on its own (what still fits this month, each card's bill before it arrives, the
months ahead, the reserve), and checks it against the banks.

```
            Google Sheet ──read (Viewer)──┐        ┌── Meu Pluggy (Open Finance, read only)
                 ▲                        ▼        ▼
   write on tap  │     ┌──────────── Cloudflare Worker ────────────┐   fatura@ e-mail
   (neko-writer) └─────┤ Hono API /api · React SPA · D1 · crons    │◄── (bills, sign-in links)
                       │ sheet-reader → engine → views             │
                       └──────┬─────────────────────────┬──────────┘
                              │ same JSON               │ MCP (read only + propose)
                    web (SPA) │ Android (thin client)   ▼
                                              Mia 2 (Anthropic managed agent)
```

One Worker serves everything: the API under `/api`, the web app as static assets, a D1 database,
scheduled jobs and an e-mail handler. The Android app is a thin client of the same API.

## Code map

A pnpm workspace with two pure packages and two apps.

### `packages/engine`

Every finance rule, as pure functions over integer cents (`Cents`, `money.ts`) and civil dates
(`LocalDate`, `date.ts`). "Today" is always a parameter; nothing here reads the clock, the network
or the database. The entry point is `project` (`projection.ts`), which turns a ledger plus settings
into the `Projection` every screen reads. Around it:

- Method rules: `balance.ts` (saldo chain), `cards.ts` (card cycles), `installments.ts` (a
  purchase in parcels and every plan on the bills, `installmentPlans`),
  `savings.ts` (how much can be kept on payday), `reserve.ts` (the reserve's goals),
  `month.ts` (the state a month's top is painted in, and the falls named on its line),
  `thermometer.ts`, `habit.ts` (the streak), `recap.ts`, `breakdown.ts` and `trend.ts`
  (where the money went), `health.ts` and `insights.ts` (what needs a look), `moments.ts` (what a
  month, a year, the reserve, a purchase in parcels or the days in order have to tell, and when).
- Bank side: `bank.ts` (bank vs sheet), `statement.ts` (the bank's PDF bill), `transfers.ts`,
  `subscriptions.ts`, `watch.ts` (the daily watch: a charge that came twice, a refund),
  `owners.ts` (purchases that are someone else's), `phone.ts` (purchase notices read by the phone).
- Entries: `entries.ts` (`EntryInput`, `placeEntry`), `queue.ts` ("Para lançar"), `yields.ts`
  (yields the bank does not list), `forecast.ts` (Diário previsto), `mia-entry.ts`.
- Points: `points.ts` (Livelo's balance from what its e-mails said; never money).
- Vouchers: `vouchers.ts` (VR and VA: a reading joined to what was kept, and which cards count).
- What-ifs: `scenario.ts` (Simular), `purchase.ts` ("Posso comprar?").
- `mia.ts`: Mia 1's tools and the answer check.

### `packages/sheet-reader`

The only code that knows the sheet's layout. `SHEET_MAP` (`grid.ts`) says where everything lives
in a year tab; `readSpreadsheet` (`ledger.ts`) turns a `spreadsheets.get` response into a ledger
and throws `SheetStructureError` on anything unexpected. `note.ts` holds the note grammar.
`edit.ts` plans writes: `checkCell` accepts only a cell it fully understands, and `planCellEdit`
returns the new formula and note exactly as the owner would type them.

### `apps/neko` (the Worker and the web app)

- `src/worker/index.ts`: the Hono router, the `scheduled` handler (crons) and the `email`
  handler. Every route that reads or changes data requires a session; the exceptions are sign-in,
  a few public config routes, the Pluggy webhook (shared secret) and the token-guarded MCP and
  inbox endpoints.
- `src/worker/pipeline.ts`: sheet → projection, cached in D1 (see "Reading the sheet" below).
  `PIPELINE_VERSION` lives here.
- `src/worker/d1.ts`: `retryD1`, which tries a query again when D1 fails for a moment; used by the
  bank sync and the Pluggy webhook, by the settings the crons read (`notices.ts`) and by the
  session check every signed-in request makes (`auth.ts`).
- Sign-in: `auth.ts` (sessions), `passkey.ts` (WebAuthn), `android.ts` (`assetlinks.json`).
- Banks: `pluggy.ts` (API client, webhook, sync), `meupluggy.ts` (refresh through the owner's
  Meu Pluggy session), `bank.ts` (rows to engine types).
- Writing: `writer.ts` (the only code that writes to the sheet), `entries.ts` (`/api/entries`
  and `/api/queue`), `google.ts` (the two service accounts; a read that Google answers with 429
  or 5xx is tried again after 0.5, 1.5 and 3 s, a write never is).
- E-mail: `inbox.ts` (`fatura@`: bills, and what Livelo says about the points), `statement.ts` and
  `pdf.ts` (the bank's PDF bill).
- Points: `points.ts` reads Livelo's e-mails from D1 for each answer, after the cached projection,
  so a new e-mail needs no recompute and a failure hides only the points. `POST /points/reading`
  keeps what the owner's phone read on Livelo's own page (`LiveloLogin.kt`): the balance and what
  expires on each day, never the session.
- Vouchers: `vouchers.ts` keeps what the phone read of each card on Alelo's site
  (`POST /vouchers/reading`) and adds the page to each answer, as `points.ts` does. Mia's tools
  `vales` and `pontos` read the same tables through `readVouchers` and `readPoints`.
- Messages: `push.ts` (what to say), `notices.ts` (getting it to the browser and the phone).
- Moments: `moments.ts` (which one waits today, and what was already seen, kept in `setting`).
- Mia: `mia.ts` (Mia 1, Messages API), `mia2.ts` (Mia 2, managed agent), `mcp.ts` (her tools),
  `mcp-screens.ts` (`tela`, every screen from the views the clients draw, and `compras`: a new number
  on a screen or a new route fails the check until it reaches her) with `guide.ts` (the app's map),
  `grounding.ts` (her number check), `routines.ts` (Sunday and month-end summaries),
  `proposals.ts` (entries she leaves in Para lançar), `note.ts` (Mia's line on Hoje: what was
  tapped or set aside). Around the agent: `mia2-routes.ts` (her routes), `conversations.ts`
  (previous conversations and the marks on an answer), `sources.ts` ("Leu Faturas e Bancos"),
  `memory.ts` (what she remembers), `voice.ts` (Ouvir) and `prefs.ts` (her two switches).
- `src/shared/`: the API contract. `screens.ts`, `today.ts` and `queue.ts` build the views both
  clients draw; `note.ts` writes Mia's line from the watch's and her routine's own numbers;
  `stories.ts` writes every page of a moment (words, values and figures), so the clients only draw;
  `types.ts` holds the response types. `institutions.ts` has each bank's name, logo and colours and
  `categories.ts` the icon a purchase gets from its text; Android draws both from the same lists.
  `people.ts` has who the owner splits with: the six colours, whose a card is, and the phone.
  `points.ts` writes the page of Livelo's points, month by month, and `vouchers.ts` the one of
  Alelo's cards.
- `src/web/`: React 19 SPA with TanStack Router and Query. Screens in `web/screens/` (Hoje,
  Faturas, Mês, Simular, Ajustes) plus Mia: `Mia.tsx` (Mia 1 and what
  both share) and `web/mia/` (the conversation, its cards, Conversas, O que a Mia lembra, and every
  word of hers in `text.ts`). Faturas' pages
  live in `web/faturas/` (a card's bill, a person's month, the subscriptions and their review,
  every parcel, Livelo's points, Alelo's cards, the "De quem é?" form), opened through the URL's search
  (`?cartao=`, `?pessoa=`, `?assinaturas=true`, `?revisar=true`, `?parcelas=true`, `?pontos=true`,
  `?alelo=true`), with the parts they share beside them
  (`BankCard.tsx`, `Row.tsx`, `SplitBar.tsx`, `Segments.tsx`); what a tap opens over a page is a
  `Sheet.tsx` (a native `<dialog>`). Para lançar lives in `web/lancar/`: the deck (`Deck.tsx`), a
  card per kind of item (`Item.tsx`, `Bill.tsx`, `Saldo.tsx`), the entry form behind Lançar à mão,
  Ajustar and the payday's tip (`EntryForm.tsx`), what was answered today (`History.tsx`) and the
  reading of the banks (`Refresh.tsx`). Ajustes is a list (`web/ajustes/Index.tsx`) and a page per
  part beside it, opened through `?p=`; each change goes alone to `PATCH /api/settings`, which applies
  it over the settings as they are then (`updateSettings`), so two devices never undo each other. The top of a screen in the colour of its state is
  `StateTop.tsx`, with the one-line strip it leaves on a phone's edge; what Hoje says in it is
  `Answer.tsx`, and the lines under it are `SaveTip.tsx`, `Alerts.tsx` and `Streak.tsx`.
  Mês' parts live in `web/mes/` (`MonthTop.tsx`, `DayLine.tsx`, `News.tsx`, `Outflows.tsx`,
  `ReservePanel.tsx`), its words in `mesText.ts`; Simular's sheet for one what-if is
  `sim/ChangeSheet.tsx`, its words in `simText.ts`. `App.tsx` decides between the screens and
  `Login.tsx`: a device that was signed in (`signedIn.ts`) opens on its screen while `/api/me` is
  asked, and an ended session puts the login back.
  The moments live in `web/moments/`: the screen in pages (`Story.tsx`, its figures and its picture
  to share), the line in Hoje and what counts as the day's first opening (`arrival.ts`).
- `migrations/`: D1 schema, one numbered file per change.
- `test/` (Vitest, with an in-memory D1 in `test/d1.ts`) and `e2e/` (Playwright on a projection
  built from invented data by `e2e/make-projection.ts`; `visual.spec.ts` draws every screen for
  the PR's visual diff, compared by `tools/visual-diff`).

### `apps/android`

Kotlin, Jetpack Compose and Glance, package `dev.johnlaff.neko`. `data/` talks to the API and
keeps an encrypted cache, `ui/` has one file per screen (Faturas' pages in `CardBill.kt`,
`PersonPage.kt`, `Subscriptions.kt`, `Review.kt`, `Parcels.kt`, `Points.kt`, `Vouchers.kt` and `OwnerForm.kt`,
over the parts in `BankCard.kt` and `FaturasParts.kt`; a visit to another company's site, signed in by the
owner, in `SiteLogin.kt`, with what is Livelo's in `LiveloLogin.kt` and `res/raw/livelo.js` and what is
Alelo's in `AleloLogin.kt` and `res/raw/alelo*.js`; Para lançar's parts in the `Launch*.kt` files, one for each
of the site's; Hoje's top in `Answer.kt`, its lines in `SaveTip.kt`, `Alerts.kt` and `Streak.kt`; Mês' in
`MesTop.kt`, `DayLine.kt` and `MesText.kt`; Simular's in `SimChart.kt`, `ChangeSheet.kt` and `SimText.kt`; the
coloured top and its strip in `Frame.kt`; the moments in `StoryScreen.kt`, `StoryFigures.kt` and
`Moment.kt`), and `widget/` (one widget class, `TodayWidget.kt`, behind
the picker's two entries, large and small; `WidgetRefresh.kt` redraws both), `tile/`, `shortcuts/`,
`reminders/`, `purchases/` (purchase notices), `security/` (app lock, hidden values) and `share/` hold the
Android-only parts. The app formats and draws; any figure it shows comes ready from the API.

The contract between the two apps is checked on both sides: TypeScript tests write JSON fixtures
into `apps/android/app/src/test/resources/` (`UPDATE_CONTRACT=1` rewrites them after an intended
change) and the Kotlin tests parse and draw them. Roborazzi turns those drawings into screenshots.

### `tools/visual-diff`

The PR's visual diff (`.github/workflows/visual.yml`). Both sides of the PR are drawn in the same
run (the site by `apps/neko/e2e/visual.spec.ts` against the base branch's build and the PR's, Android
by Roborazzi on each checkout); this tool pairs the pictures, compares them with pixelmatch at
threshold 0 (same machine, so any pixel that differs is the PR's) and writes the PR artifact: one
Antes | Depois | Diferença picture per changed screen, cut around the change on tall pages.

## Main flows

**Reading the sheet.** One Drive call returns the file's version. If the version, the day, the
settings and the bank data are the same as a cached snapshot, the snapshot is served (a D1 read).
Otherwise `spreadsheets.get` fetches last year's, this year's and next year's tabs with a field
mask (values, formulas, notes), `readSpreadsheet` validates them, `project` computes, and the
result is stored in `snapshot`. `PIPELINE_VERSION` is part of the cache key.

**Banks.** Meu Pluggy reads the owner's banks through regulated Open Finance; Neko reads Meu
Pluggy through the Pluggy API. A webhook only says "look at item X"; the Worker then fetches the
data itself. A daily sync at 06:00 re-reads the last weeks as a safety net. The bank never changes
a balance or a bill: it feeds checks and proposals only.

**Para lançar → the sheet.** `buildQueue` compares bank and sheet and proposes items already in
the method's shape. The owner taps Lançar (or launches by hand, or accepts a sentence parsed by
Mia). The client sends a draft, never cells; the Worker turns it into placements, previews them,
and `writer.ts` writes one entry at a time: re-read, journal in `entry_op`, one `batchUpdate`,
read back, roll back on any mismatch. The before → after on a card comes with the item (`lines`);
for an entry still being typed the site works it out with the engine and the app asks
`POST /api/entries/lines`, which writes nothing. Desfazer restores the cells if they are still as
Neko left them, so the launches of one cell go back the last one first. It works from the toast or
later from "N lançados hoje" (`launchedView` over today's `entry_op`, which names the one to undo
first).
Outro valor on a card bill that doesn't add up sends the bank app's figure beside the draft; the
Worker re-reads the queue, rebuilds the draft with that figure (`adjustCardDraft`) and keeps the
bank's gap quiet with a decision tied to the launch (`adjustKey`).

**Someone else's part.** Marks in `setting` (Faturas › De quem é) say whose a purchase on the
owner's card is, all of it or a share of each charge; a parcel's mark holds its whole plan and a
subscription's every month. Only the owner's part counts in the ceiling. `buildQueue` plans the
other part as an Entrada on each due day (a `parte` draft in Para lançar, written only on the
owner's tap), or nothing for a person whose part goes in when their Pix lands. Parcelas
(specs/008-parcelas) reads the same marks: each plan's part goes to the owner's side or the
person's, and a plan on someone else's own card is all theirs.

**E-mail.** Cloudflare Email Routing delivers `fatura@` on the Neko domain to the Worker. It keeps
only mail from the owner's own forwarding and from known senders: the bank's PDF bill (read by
Claude and kept only if every sum closes), a card's "bill closed" e-mail, billers' e-mails (light,
phone). Nothing from e-mail reaches the sheet directly. (Meu Pluggy's sign-in moved to the
Android app's WebView in 12/2026: specs/003-open-finance.)

**Notifications.** At most a morning message (08:00) and an evening message (at the owner's hour),
each only when there is something to do, plus rare alerts. Browsers get Web Push; the Android app
has no push service and asks the API at those hours and every 3 hours with the widget.

**Mia 2.** The Worker creates an Anthropic managed agent once and opens a session per
conversation. The agent reads Neko through the MCP endpoint `/api/mcp` (bearer token), does sums
in its sandbox and draws charts and number boards through custom tools. The Worker relays her
events to the client as NDJSON, checks every R$ she writes against tool and code output, and every
count of points against Livelo's alone (`grounding.ts`), and books the cost against a monthly cap.
Her only non-read tool, `propor_lancamento`, leaves an item in Para lançar, and the conversation shows that item with the
same card and the same Lançar as Hoje. Each answer is kept in D1 as it was shown, so a conversation
opens again; deleting one, or a memory, goes to Anthropic first and only then here. Mia 1 (Haiku, then Sonnet, over the Messages
API) still answers when Mia 2 is not configured, and parses the sentence in Lançar à mão.

## Invariants

These are mostly things that are absent, so they are easy to break without noticing.

- **Nothing writes to the sheet without the owner's tap.** Only `writer.ts` writes, only from
  `/api/entries`, only Entrada/Saída/Diário cells that `checkCell` accepts and the month's cell of
  the Economia tab. Crons, webhooks, e-mail, the phone and Mia only propose. Writing can be
  switched off in Ajustes.
- **Two Google identities.** Reads use a Viewer account with read-only scopes; writes use the
  separate `neko-writer` account. No other Google key enters the repository or its secrets.
- **No forecasts of Neko's own.** Numbers come from the sheet and the bank. The only look ahead is
  what the method itself allows (Diário previsto) and Simular, which saves nothing.
- **The engine is pure.** No clock, no I/O, no floats for money, one time zone
  (`America/Sao_Paulo`, in `date.ts` only).
- **Clients do no finance math.** Web and Android draw what the API computed; a new figure is a new
  API field with a TypeScript test. Web and Android ship the same features (Android adds the
  widgets, tile, shortcuts, app lock and purchase notices).
- **The reader fails loudly.** An unexpected sheet structure stops the read; an unreadable note
  line becomes a health issue, never a guess.
- **Untrusted input is parsed at the boundary.** Zod on every request body, webhook and external
  API response; webhooks carry no data that is trusted.
- **No personal data in the repository.** The sheet id, allowed e-mails, bank passwords and
  biller domains are secrets; tests and screenshots use invented data.

## Where state lives

| Store | What |
|---|---|
| Google Sheet | The money. Everything else can be rebuilt from it and the banks. |
| D1 `snapshot`, `setting` | Cached projections and month-end history; settings edited in Ajustes (the people among them, never their photos: those stay on each device), and the moments already seen. |
| D1 `session`, `passkey`, `passkey_invite`, `webauthn_challenge`, `push_subscription` | Devices and sign-in. Tokens are stored only as SHA-256. |
| D1 `bank_*`, `meu_pluggy`, `statement*`, `mailed_*`, `livelo_event`, `alelo_card` | What banks, e-mails and Alelo's site said. Only fields a screen uses. |
| D1 `entry_op`, `queue_decision`, `mia_proposal` | The write journal and what the owner decided in Para lançar. |
| D1 `notice`, `phone_purchase`, `bank_notice`, `usage_day` | Pending notices, phone reads (15 days), usage counts (no amounts). |
| D1 `mia_usage`, `mia2_setup` | Mia's spending and the Anthropic objects the Worker created. |
| D1 `mia2_session`, `mia2_turn`, `mia2_rating`, `mia2_voice` | Her conversations as shown (a photo is never kept), the marks on an answer (no words or amounts) and the audio already paid for. |
| D1 `mia2_hold` | What each question being answered may still spend, held against the month's cap until its cost is booked. |
| Anthropic | Mia 2's agent, sessions and memory store. |

## External services

| Service | Used for | If missing |
|---|---|---|
| Google Sheets and Drive API | Reading (and, on tap, writing) the sheet | Neko does not work |
| Meu Pluggy / Pluggy API | Bank data | Bank checks and Para lançar stay empty |
| Anthropic API | Mia, PDF bill reading | Mia is hidden; PDFs are not read |
| ElevenLabs | Mia's voice (Ouvir), only on a tap | The button is not shown |
| Cloudflare Email Routing | `fatura@` | Bills come only through the Faturas button |
| Web Push (VAPID) | Browser notifications | The Android app still checks in |
| Sentry | Error reports | Errors stay in Workers logs |
| Google Play | Android distribution (internal testing) | Install the APK by hand |
