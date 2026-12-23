---
version: alpha
name: Warm Ledger
description: >-
  Neko's design system, for the web (apps/neko/src/web/styles.css) and Android
  (apps/android/.../ui/Theme.kt, Motion.kt), which ship the same screens. Direction A (December
  2026): a warm near-black page or warm paper, the top of a screen in the colour of the month's
  state, round cards, Geist alone, a floating tab bar with Mia beside it, colour only where it
  informs. The tokens below are the normative values; apps/neko/test/design-tokens.test.ts checks
  them against both platforms.
colors:
  dark:
    primary: "#f7f5f0"
    page: "#0b0a09"
    surface: "#171513"
    surface-2: "#211f1c"
    surface-3: "#2d2a26"
    border: "#24211e"
    border-input: "#736e67"
    muted: "#a49e95"
    faint: "#8d877d"
    good: "#6fcf98"
    attention: "#ecb75c"
    negative: "#f18a76"
    mia-eyes: "#e8b062"
    person: "#7fd6cb"
    person-top: "#1d6a63"
    person-bottom: "#11433f"
    own-top: "#4a4237"
    own-bottom: "#2a251f"
    tint-purple: "#b98cf5"
    tint-blue: "#7fb2f0"
    series-1: "#3f9e6a"
    series-2: "#7b8ae6"
    series-3: "#d26a2e"
    hero-good-glow: "#1f7a50"
    hero-good-side: "#146b5e"
    hero-good-top: "#10402b"
    hero-good-bottom: "#0c1f16"
    hero-attention-glow: "#8a5a16"
    hero-attention-side: "#7f421b"
    hero-attention-top: "#34230c"
    hero-attention-bottom: "#1d1409"
    hero-attention-past: "#ffcf7a"
    hero-negative-glow: "#a3402c"
    hero-negative-side: "#87293a"
    hero-negative-top: "#3d1712"
    hero-negative-bottom: "#21100c"
    hero-negative-past: "#ffb4a3"
    hero-neutral-glow: "#4a3a24"
    hero-neutral-side: "#3a322a"
    hero-neutral-top: "#1e1a15"
    hero-neutral-bottom: "#141210"
  light:
    primary: "#191714"
    page: "#f3f1ec"
    surface: "#ffffff"
    surface-2: "#f0ede7"
    surface-3: "#e5e1d9"
    border: "#e6e2da"
    border-input: "#8a857d"
    muted: "#5f5a52"
    faint: "#6b665e"
    good: "#1f7a4c"
    attention: "#93560c"
    negative: "#b13e29"
    mia-eyes: "#a8661a"
    person: "#1d6a63"
    person-top: "#1d6a63"
    person-bottom: "#11433f"
    own-top: "#6b5f50"
    own-bottom: "#4a4237"
    tint-purple: "#6a32b8"
    tint-blue: "#2a5fa8"
    series-1: "#2e8b57"
    series-2: "#4a63c9"
    series-3: "#c4571c"
    hero-good-glow: "#20774d"
    hero-good-side: "#1c6c47"
    hero-good-top: "#1c6c47"
    hero-good-bottom: "#14543a"
    hero-attention-glow: "#8f5d13"
    hero-attention-side: "#7f5214"
    hero-attention-top: "#7f5214"
    hero-attention-bottom: "#5e3c0e"
    hero-attention-past: "#ffcf7a"
    hero-negative-glow: "#a33f2b"
    hero-negative-side: "#93351f"
    hero-negative-top: "#93351f"
    hero-negative-bottom: "#722316"
    hero-negative-past: "#ffb4a3"
    hero-neutral-glow: "#5e4c35"
    hero-neutral-side: "#4d4134"
    hero-neutral-top: "#4d4134"
    hero-neutral-bottom: "#3a3129"
typography:
  screen-title:
    fontFamily: Geist
    fontSize: 26px
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: -0.025em
  answer:
    fontFamily: Geist
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.01em
  money-int:
    fontFamily: Geist
    fontSize: 58px
    fontWeight: 600
    lineHeight: 1
    letterSpacing: -0.045em
    fontFeature: '"tnum" 1'
  money-medium:
    fontFamily: Geist
    fontSize: 26px
    fontWeight: 500
    lineHeight: 1.1
    fontFeature: '"tnum" 1'
  money-small:
    fontFamily: Geist
    fontSize: 20px
    fontWeight: 500
    lineHeight: 1
    fontFeature: '"tnum" 1'
  panel-title:
    fontFamily: Geist
    fontSize: 15px
    fontWeight: 600
    lineHeight: 1.2
  heading:
    fontFamily: Geist
    fontSize: 18px
    fontWeight: 500
    lineHeight: 1.3
    fontFeature: '"tnum" 1'
  title:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.4
    fontFeature: '"tnum" 1'
  body:
    fontFamily: Geist
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: '"tnum" 1'
  body-small:
    fontFamily: Geist
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: '"tnum" 1'
  secondary:
    fontFamily: Geist
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: '"tnum" 1'
  label:
    fontFamily: Geist
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.35
    fontFeature: '"tnum" 1'
rounded:
  hero: 32px
  sheet: 28px
  panel: 24px
  inner: 16px
  icon: 14px
  button: 999px
  dock: 999px
  pill: 999px
spacing:
  gutter: 16px
  gap: 12px
  column-max: 34rem
  dock-max: 26rem
motion:
  change:
    duration: 250ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  enter:
    duration: 280ms
    timingFunction: cubic-bezier(0.2, 0.8, 0.2, 1)
  exit:
    duration: 200ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
  replot:
    duration: 360ms
    timingFunction: cubic-bezier(0.2, 0.7, 0.2, 1)
components:
  page-dark:
    backgroundColor: "{colors.dark.page}"
    textColor: "{colors.dark.primary}"
  panel-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.primary}"
    rounded: "{rounded.panel}"
  panel-secondary-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.muted}"
  panel-faint-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.faint}"
  field-dark:
    backgroundColor: "{colors.dark.surface-2}"
    textColor: "{colors.dark.primary}"
  button-filled-dark:
    backgroundColor: "{colors.dark.primary}"
    textColor: "{colors.dark.page}"
    rounded: "{rounded.button}"
  figure-good-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.good}"
  figure-attention-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.attention}"
  figure-negative-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.negative}"
  divider-dark:
    backgroundColor: "{colors.dark.border}"
  field-outline-dark:
    backgroundColor: "{colors.dark.border-input}"
  mia-mark-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.mia-eyes}"
  person-part-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.person}"
  person-card-top-dark:
    backgroundColor: "{colors.dark.person-top}"
    textColor: "#ffffff"
    rounded: "{rounded.panel}"
  person-card-bottom-dark:
    backgroundColor: "{colors.dark.person-bottom}"
    textColor: "#ffffff"
  own-initial-top-dark:
    backgroundColor: "{colors.dark.own-top}"
    textColor: "#ffffff"
  own-initial-bottom-dark:
    backgroundColor: "{colors.dark.own-bottom}"
    textColor: "#ffffff"
  set-tile-cards-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.tint-purple}"
  set-tile-banks-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.tint-blue}"
  chart-series-1-dark:
    backgroundColor: "{colors.dark.series-1}"
  chart-series-2-dark:
    backgroundColor: "{colors.dark.series-2}"
  chart-series-3-dark:
    backgroundColor: "{colors.dark.series-3}"
  page-light:
    backgroundColor: "{colors.light.page}"
    textColor: "{colors.light.primary}"
  panel-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.primary}"
    rounded: "{rounded.panel}"
  panel-secondary-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.muted}"
  panel-faint-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.faint}"
  field-light:
    backgroundColor: "{colors.light.surface-2}"
    textColor: "{colors.light.primary}"
  button-filled-light:
    backgroundColor: "{colors.light.primary}"
    textColor: "{colors.light.page}"
    rounded: "{rounded.button}"
  figure-good-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.good}"
  figure-attention-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.attention}"
  figure-negative-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.negative}"
  divider-light:
    backgroundColor: "{colors.light.border}"
  field-outline-light:
    backgroundColor: "{colors.light.border-input}"
  mia-mark-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.mia-eyes}"
  person-part-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.person}"
  person-card-top-light:
    backgroundColor: "{colors.light.person-top}"
    textColor: "#ffffff"
    rounded: "{rounded.panel}"
  person-card-bottom-light:
    backgroundColor: "{colors.light.person-bottom}"
    textColor: "#ffffff"
  own-initial-top-light:
    backgroundColor: "{colors.light.own-top}"
    textColor: "#ffffff"
  own-initial-bottom-light:
    backgroundColor: "{colors.light.own-bottom}"
    textColor: "#ffffff"
  set-tile-cards-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.tint-purple}"
  set-tile-banks-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.tint-blue}"
  chart-series-1-light:
    backgroundColor: "{colors.light.series-1}"
  chart-series-2-light:
    backgroundColor: "{colors.light.series-2}"
  chart-series-3-light:
    backgroundColor: "{colors.light.series-3}"
  top-good-glow-dark:
    backgroundColor: "{colors.dark.hero-good-glow}"
    textColor: "#ffffff"
    rounded: "{rounded.hero}"
  top-good-side-dark:
    backgroundColor: "{colors.dark.hero-good-side}"
    textColor: "#ffffff"
  top-good-top-dark:
    backgroundColor: "{colors.dark.hero-good-top}"
    textColor: "#ffffff"
  top-good-bottom-dark:
    backgroundColor: "{colors.dark.hero-good-bottom}"
    textColor: "#ffffff"
  top-attention-glow-dark:
    backgroundColor: "{colors.dark.hero-attention-glow}"
    textColor: "#ffffff"
    rounded: "{rounded.hero}"
  top-attention-side-dark:
    backgroundColor: "{colors.dark.hero-attention-side}"
    textColor: "#ffffff"
  top-attention-top-dark:
    backgroundColor: "{colors.dark.hero-attention-top}"
    textColor: "#ffffff"
  top-attention-bottom-dark:
    backgroundColor: "{colors.dark.hero-attention-bottom}"
    textColor: "#ffffff"
  top-attention-past-dark:
    backgroundColor: "{colors.dark.hero-attention-bottom}"
    textColor: "{colors.dark.hero-attention-past}"
  top-negative-glow-dark:
    backgroundColor: "{colors.dark.hero-negative-glow}"
    textColor: "#ffffff"
    rounded: "{rounded.hero}"
  top-negative-side-dark:
    backgroundColor: "{colors.dark.hero-negative-side}"
    textColor: "#ffffff"
  top-negative-top-dark:
    backgroundColor: "{colors.dark.hero-negative-top}"
    textColor: "#ffffff"
  top-negative-bottom-dark:
    backgroundColor: "{colors.dark.hero-negative-bottom}"
    textColor: "#ffffff"
  top-negative-past-dark:
    backgroundColor: "{colors.dark.hero-negative-bottom}"
    textColor: "{colors.dark.hero-negative-past}"
  top-neutral-glow-dark:
    backgroundColor: "{colors.dark.hero-neutral-glow}"
    textColor: "#ffffff"
    rounded: "{rounded.hero}"
  top-neutral-side-dark:
    backgroundColor: "{colors.dark.hero-neutral-side}"
    textColor: "#ffffff"
  top-neutral-top-dark:
    backgroundColor: "{colors.dark.hero-neutral-top}"
    textColor: "#ffffff"
  top-neutral-bottom-dark:
    backgroundColor: "{colors.dark.hero-neutral-bottom}"
    textColor: "#ffffff"
  top-good-glow-light:
    backgroundColor: "{colors.light.hero-good-glow}"
    textColor: "#ffffff"
    rounded: "{rounded.hero}"
  top-good-side-light:
    backgroundColor: "{colors.light.hero-good-side}"
    textColor: "#ffffff"
  top-good-top-light:
    backgroundColor: "{colors.light.hero-good-top}"
    textColor: "#ffffff"
  top-good-bottom-light:
    backgroundColor: "{colors.light.hero-good-bottom}"
    textColor: "#ffffff"
  top-attention-glow-light:
    backgroundColor: "{colors.light.hero-attention-glow}"
    textColor: "#ffffff"
    rounded: "{rounded.hero}"
  top-attention-side-light:
    backgroundColor: "{colors.light.hero-attention-side}"
    textColor: "#ffffff"
  top-attention-top-light:
    backgroundColor: "{colors.light.hero-attention-top}"
    textColor: "#ffffff"
  top-attention-bottom-light:
    backgroundColor: "{colors.light.hero-attention-bottom}"
    textColor: "#ffffff"
  top-attention-past-light:
    backgroundColor: "{colors.light.hero-attention-bottom}"
    textColor: "{colors.light.hero-attention-past}"
  top-negative-glow-light:
    backgroundColor: "{colors.light.hero-negative-glow}"
    textColor: "#ffffff"
    rounded: "{rounded.hero}"
  top-negative-side-light:
    backgroundColor: "{colors.light.hero-negative-side}"
    textColor: "#ffffff"
  top-negative-top-light:
    backgroundColor: "{colors.light.hero-negative-top}"
    textColor: "#ffffff"
  top-negative-bottom-light:
    backgroundColor: "{colors.light.hero-negative-bottom}"
    textColor: "#ffffff"
  top-negative-past-light:
    backgroundColor: "{colors.light.hero-negative-bottom}"
    textColor: "{colors.light.hero-negative-past}"
  top-neutral-glow-light:
    backgroundColor: "{colors.light.hero-neutral-glow}"
    textColor: "#ffffff"
    rounded: "{rounded.hero}"
  top-neutral-side-light:
    backgroundColor: "{colors.light.hero-neutral-side}"
    textColor: "#ffffff"
  top-neutral-top-light:
    backgroundColor: "{colors.light.hero-neutral-top}"
    textColor: "#ffffff"
  top-neutral-bottom-light:
    backgroundColor: "{colors.light.hero-neutral-bottom}"
    textColor: "#ffffff"
  tab-bar-dark:
    backgroundColor: "{colors.dark.surface}"
    textColor: "{colors.dark.muted}"
    rounded: "{rounded.dock}"
  tab-current-dark:
    backgroundColor: "{colors.dark.surface-3}"
    textColor: "{colors.dark.primary}"
    rounded: "{rounded.pill}"
  tab-bar-light:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.muted}"
    rounded: "{rounded.dock}"
  tab-current-light:
    backgroundColor: "{colors.light.surface-3}"
    textColor: "{colors.light.primary}"
    rounded: "{rounded.pill}"
  chip:
    rounded: "{rounded.pill}"
---

# Neko design

Read this before changing anything a person sees, on the web or on Android. The numbered rules at
the end are the short version; the sections explain them. `AGENTS.md` has the code rules, `specs/`
what each screen does.

## Overview

Neko mirrors one person's budget sheet (the Escola do Breno method) and answers, at a glance, "how
am I doing this month?". It is checked at night, after dinner, on a phone, so dark is the default
and the light theme follows the system. The feel is a warm ledger: calm, exact, never playful. No
mascots, no 3D, no confetti. Since December 2026 it follows direction A (approved by the owner on
the design canvas, after studying Visor, Pierre, Dinzo and the Breno app): the screen's answer sits
in a top painted in the colour of the month's state, the rest are round cards on a warm near-black
page, Geist is the only face, and a floating tab bar carries Hoje, Faturas and Mês with Mia's
round button beside it. The brand mark E2.7 is one balance line that starts low, ends higher and
turns into a cat's head; its eyes are jade. Mia, the assistant, is the same mark with amber eyes and
always appears with her name (on her round button, as its label).

## Colors

Ink on paper. Text, links, selection, the text cursor, the current tab, focus rings and the filled
button are **ink** (`primary`): "where you are" and "what you can press" never borrow a status
colour. The one exception is Ajustes, on the board the owner approved: a switch that is on and the
way Hoje is counted are jade, as every phone's settings show "on".

- **Good (jade):** only means "good": money left, the answer is fine, a step already done (an
  installment paid, a subscription reviewed). A track of steps fills up to the one in front: this
  month's parcel, the subscription on screen. And "on": a switch, and the way of counting picked in
  Ajustes (its outline, its dot and a 7% wash). Never a link, another selection, a focus ring or a
  "new" chip.
- **Person:** someone else's part of a purchase is teal in every bar, apart from jade, so "Bia's
  part" never reads as "good". Their round initial and their card take the colour the owner picked
  for them in Ajustes (six of them, `shared/people.ts` and `PersonColor`: teal, indigo, rose, olive,
  brown, slate; teal until picked), or their photo, which stays on the device. White holds 4.5:1 over
  both stops of each. The owner's own initial sits on a warm neutral (`own-*`).
- **A bank's own colours** live only on that bank's things: its bill card, its logo tile and its
  stretch in a bar or column (`institutions.ts`, the same list on Android). On a bill card the logo
  and the words are always white, in both themes: each brand ground is deepened until white holds
  4.5:1 over all of it, never the words darkened instead. Banco do Brasil's yellow cannot get there,
  so its card and bars take its blue. The logo tile keeps a pair of the brand's own colours; Mercado
  Pago's is its blue under the white logo, because the navy one read as black. A bank Neko does not
  know gets a neutral card with its name. A brand colour never means a state, and nothing is told by
  it alone: each card and each stretch is named in words beside it or for screen readers. Livelo's
  magenta follows the same rule, only on the card with its points. Alelo's two cards keep the
  colours of the plastic: Refeição is the lime one (`#cbe267` to `#aecb42`), with its words in
  `#00382a` instead of white, and Alimentação the dark green one (`#0b6b51` to `#003a2b`).
- **Attention (amber):** above the pace, something to check, a subscription charged after it was
  marked to cancel (the amber only on its icon). Mia's amber lives only in her eyes,
  never in a title, so it is never read as a warning.
- **Negative (coral):** below zero, past the ceiling. Outside money, only
  what takes something away is coral: the action that asks ("Sair deste aparelho", "Desconectar o
  Banco Azul", "Remover Bia") and the answer that does it, with Cancelar in ink before it.
- **Series 1-3:** Mia's charts, at most three series, always in this order; any two stay at least
  CIE ΔE 19 apart under protan, deutan and tritan simulation, and each is named (at the end of its
  line, or in the legend).
- **The top (`hero-*`):** Hoje's answer sits on a ground in the colour of the month's state: jade
  on the pace, amber above it (or from 75% of the month's ceiling, which has no pace), coral past
  the plan or the ceiling, a quiet brown when there is no figure. A glow at the top left
  (`glow`), a second at the top right (`side`), over a wash from `top` to `bottom`; it bleeds to
  the screen's edges and under the status bar on a phone, round 32 at its free edge (the status
  bar's icons turn white while it is under them, and the browser's own bar takes the top's colour
  there), and stands as a round card once the column no longer reaches the screen's edges (from
  34rem on the site, past 640 on Android) and on a desk. As it scrolls up, the ground behind the
  status bar is the top's own, moving with it: no band of another colour, and its words fade out in
  the 16 before the clock. Once it is gone, a phone at least 480 tall keeps the answer in one line
  on the edge, the **strip**: the words, the figure and "24% usado" on the same ground, with the
  same round corners. Screen readers skip it, because it only repeats the top, and a tap on it goes
  back up there: never through to what passes under it. What the keyboard reaches stops under it,
  however tall its text; on a narrow phone with large text (under 16rem of room) it drops the chip,
  so the amount has the line. On a desk (72rem, 1152 dp) the top takes two
  columns, the answer on the left and the bar with its words on the right, level in the middle.
  Before the first reading the top is already there, neutral, its head on the day (and its read
  button turning), and the answer's own rows (title and chip, figure, bar) are white glass shapes in
  lines of the same height; where the bar's ends will be it says what is happening, "Lendo a
  planilha…" beside a small sheet (past 8 seconds, "Ainda lendo a planilha…"). The top is as tall as
  the last answer on that width, so the reading brings only the colour and the numbers, at once, and
  the keyboard stays on the head's button it was on. Under it wait as many panels as the window has
  columns, the first in the shape of Para lançar's card. A change of colour after a launch or
  an undo travels in 250 ms and is said to screen readers in words ("Passou do teto em
  R$ …", "No ritmo"); the first colour is not. A read again that fails keeps the last reading on
  screen and says "Falha ao ler · Lida …" in the head's offline pattern; only with nothing read yet
  (or a sheet out of its format) the error takes the answer's place, under the neutral top and its
  head ("Falha ao ler" or "Sem conexão"), and asks the sheet no more than once again; "Tentar de
  novo" stays, saying "Tentando…", until the answer comes, and keeps the keyboard, which then goes to
  the figure. A sheet out of its format stays so until a reading lands: a later failure never brings
  the old figures back. The error block is centred with the outlined pill on both platforms. Hiding
  the values changes only the amounts, in place: the keyboard, what is open and what is under way
  stay, and nothing said aloud keeps an amount. A field with an amount in it is one of them: hidden, it
  reads as dots until the owner goes into it to type. In dark
  a white hairline at 8% draws its edge, where the wash nearly meets the page's black.
  In light the grounds are mid-tones of the same hues, so white still holds 4.5:1 and no state
  turns into a black slab on a light page. Everything inside is white, secondary text white at 88%; status colours
  turn white too, because the ground already says the state. A box with words inside it is a dark
  glass (black at 18%, 28% raised): white on a white glass over the brightest glow is under 4.5:1.
  The one colour inside it is `past`, the state's light tint (amber or coral): the bar's part past
  the pace or the ceiling, and the icon of the box that says what to do about it. It holds 3:1 on
  the track, a gap of 3 parts it from the white one, and the title says it in words.
- **No tinted boxes or badges.** A notice is a neutral surface (`surface-2`) or a hairline, with the
  colour only on its icon or a small dot; a chip is a neutral pill with a dot. The one tinted ground
  outside a chart is the icon tile of a row in Ajustes (38, round 12, the icon on 18% of its own
  colour), as phones mark each part of their settings: jade what counts for Hoje, amber the sheet and
  the reminders, purple cards, blue banks and the lock, neutral the rest. A check that needs an
  answer becomes a question whose answers are the buttons. Tinted grounds stay only inside charts
  (Simular's area below zero).
- Muted and faint are for secondary text; both pass 4.5:1 on the page and on panels in both themes
  (`ContrastTest` on Android). Faint never sits on `surface-3` (4.0:1 in dark); the current tab's
  name there is ink. Marks that carry meaning (strokes, outlines, rings) stay at 3:1 or
  more; nothing important is told by a pale fill.
- Nothing essential depends on colour alone or on motion alone: a forecast is told by shape (an
  outline in bars, a dashed line day by day), a band by its label too, and forced colours
  (Windows high contrast) bring every mark back in system colours: fills in CanvasText, what is
  past a mark (amber or coral) striped, the chosen chip, day, segment, current tab and the item in
  front in Highlight, a filled button filled in ButtonText (so Lançar never reads like the quiet
  Ajustar beside it), every other button and every chip with a ButtonText or CanvasText
  border. The visual diff draws Hoje, Faturas, Mês and a bill's choice in Para lançar this way.

## Typography

Geist alone, the screen title and the answers semibold and tight. The screen title is
`screen-title` (26, 600, −0.025em); answers (the sentence that answers a screen's or a panel's
question: Simular's, Mia's verdict, Para lançar's "Faltam R$ … na planilha") and the name of the one
thing a sheet or a review card is about are `answer` (20, 600). One screen title per screen, so the
month switcher in Mês is a `heading`. A card's title is `panel-title` (15, 600): the body's size,
set apart by weight. Sizes come from the ramp above: `body` 15 for reading, `body-small` 14 for rows and
actions, `secondary` 13, `label` 12 at the smallest (never 11). Above the ramp only what stands
alone: `money-medium` 26 for an amount being typed or kept and for cents beside the large figure,
the large figure itself (`money-int`: 58 semibold, 64 on a desk from 48rem, 40 on a secondary panel;
its tracking sits on the digits, so it reads the same on every screen) and Mia's opening answer line
19 (medium). A page reached from a screen (Mia, Simular, Ajustes) has a bar title at the `answer`
size or the screen title, under the screen titles. Tabular figures everywhere, so amounts line up
and never jiggle.

Money (`BigMoney`) is a small `R$`, a large integer and small cents. Cents show on every value that
decides something (what fits, what was spent, what to launch); axes, summaries, goals ("Faltam R$
1.746") round to whole reais, but never lose the sign: a minus,
or a word beside the figure that says it ("Saldo desceu", "Faltam"), never both. The large figure is
capped by the screen width so large system text cannot push it off the edge; every screen is checked
at 200% text.

## Layout

One column up to `column-max` on a phone, with a `gutter` of 16 px. The tab bar floats at the
bottom on both platforms, 16 above the safe area, up to `dock-max` wide: a pill with Hoje, Faturas
and Mês (the current one with its name on a raised `surface-3` pill, the others by their icon,
named for screen readers) and Mia's round button beside it when she is on. Ajustes is not a tab: a
gear in Hoje's top opens it as a page with a way back before its title and no tab bar under it on a
phone. Wide screens get columns (three on a desk), never a stretched phone, and the tab bar stands
on the left as a rail, each tab its icon over its name, Mia under them. Each screen answers one question: the answer and the start of the most used
action fit in the first screen of a phone, in the order of real use. Detail sits behind one tap
("Como é calculado", "Ver todas").

## Elevation & Depth

Flat. Panels are `surface` on the `page` with a hairline `border`; depth comes from tone, not from
shadows. Only what floats over the content (the tab bar and Mia's button, Mia's field on a desk, the
"5 de 6" list, sheets) carries one soft shadow; a panel never does, and neither does the top. A bill
card (Faturas) is the one exception: a bank card lying on the page, with a soft shadow of its own
colour. Sheets (bottom on a phone, side on a desk) sit
over a dimmed backdrop. Never a card inside a card.

## Shapes

Cards (panels) round 24, inner boxes inside a card 16, logo and avatar tiles 14 (a person's alone
is round; Ajustes' icon tiles 12), sheets 28 at their free edge, the top 32 at its free edge. Buttons, chips, chip rows used as segmented choices, the
tab bar and the round head buttons (values, Ajustes, the way back, a 44 tile on a glass or
`surface-2`; Android's touch is 48 around it) are pills or circles. Material's own parts on Android
(fields, menus, dialogs) take the same corners: 16, and 28 for dialogs and sheets. Bars, ticks, swatches and keycaps round 1 to 4. A part set flush inside a
rounded box takes the box's radius minus the inset, so the corners stay concentric: Para lançar's
choice inside a decision is a track round 24 with pills inside, and Mia's line on Hoje opens from a button round 15 inside its box. Mia's question bubble and her
field on a desk round 18 (the bubble with a 4 px corner toward you); what you told her, quoted on a
card of Para lançar, is an inner box with a 6 px corner. One
filled button per block of decisions (usually "Lançar"); the rest are outlined or text actions,
underlined like links ("Entendi" too).

## Motion & Micro-interaction

Motion only shows cause and continuity. A screen opens with its values in place: nothing counts up,
grows or cascades on open, not the first tab, not an answer already read. After a tap of yours:

- `change` (250 ms): a value you changed moves to its new place (the odometer figure, the bar).
- `enter` (280 ms, slowing down): what you open or bring comes in (a sheet, the next item to launch,
  a tab).
- `exit` (200 ms, speeding up): what you dismiss leaves, quicker than it came.
- `replot` (360 ms): Simular's chart and figures move to a new answer.

Reduced motion (web) and "Remove animations" (Android) show the final state. The launch shows the
mark drawing itself once (web boot screen after 200 ms, Android 12+ splash), never holding the app.
Web: `--t-*` and `--ease-*` in `styles.css`; Android: `Motion.kt`.

## Voice & Content Strategy

Plain Brazilian Portuguese, short, no AI voice. Nothing starts with a lowercase letter. Neko never
speaks in the first person and never quotes the method's catchphrases; Mia speaks as herself. No
"Toque" on the web: you choose an action ("escolhe Lançar"), words that fit both platforms. No
English where Portuguese has the word ("chave de acesso", not passkey). A caption that continues the
figure's sentence keeps its lowercase start: "de R$ 3.800,00 de teto" under "Ainda cabem R$
2.212,80". A month alone, as a label or an axis, starts with a capital ("Nov"); inside a sentence it
stays lowercase ("em 5 nov"). A source's time reads the same everywhere: "Planilha lida 5 out,
08:00", "Bancos lidos …". A hint names a place or a shape, never only a colour. Numbers, charts and
chips before sentences; never a wall of text. A first-time hint closes with "Entendi" and does not
come back. Past the ceiling the app shows how much and offers one step ("Ver as faturas"); it never
scolds and never invents a daily target. The one amount per day it shows is the method's own: with
the Diário previsto on and the month above it, what is left of the Diário over the days left, beside
what it was ("R$ 81,95 por dia até o fim do mês. Eram R$ 95,00"). "≈" marks an estimated date.

## Components

- **Top (Hoje):** the head (when the sheet was read, leading the row; the values (key V), read
  again and Ajustes buttons, read again being the pull and a screen-reader action on an Android
  phone and a named button beside the others on a wide window; the screen's name for screen readers
  only; under 96 of room for its words, or under its longest word with large text, the buttons
  take a row of their own, together (on Android they stay beside the words, which wrap); there a reading keeps room for the second line its day and
  time will take; the read button turns and says "Lendo a planilha" while it reads, on Android's
  wide window too) and the answer on the ground of the month's state, all white. The head leads with
  the day ("Segunda, 5 de outubro"); the time of the reading takes its place when a reading was
  asked for or failed, or while the copy kept on the device is on screen, and is always in "Como é calculado". The answer is four things: what
  still fits or by how much it went past ("Ainda cabem no Diário"), the figure, the bar with its two
  ends in words (with the ceiling, also the two sums it adds up, bills and Pix), and one box at
  most: with the Diário above its pace the amount per day until the month ends, with a card's cycle
  the day it closes, a press to Faturas, otherwise Mia's line. On a phone under 704 tall the figure takes 48 and the
  gaps 10, so Lançar stays above the tab bar.
- **"24% usado" (Hoje):** a neutral chip at the answer's right, 28 tall in a full target. It opens
  "Como é calculado" in a sheet: the sum in words, what the bar and the colour say, when the sheet
  was read, and past the ceiling the one next step ("Ver as faturas").
- **Tab bar:** three tabs and Mia's round button, floating; on a wide window, a rail 72 wide whose
  tabs are pills 60 by 68, 8 apart (the name on their straight sides, so a ring never crosses it)
  and whose names grow with the text up to 108% (2 clear of the ring). In a very narrow window (a phone at 200% zoom) the
  tabs and Mia shrink to 44 and 52, and narrower still Mia rises over the tabs' right end, the fade
  is 16, and the bar steps down while the page scrolls down and comes back as it scrolls up or the
  keyboard reaches it (Material's bottom app bar). Mia's button is there from the first frame, as
  last known, so the tabs never move aside for her. A tab's key pressed from a control of the
  screen lands the keyboard on the next screen's name. What scrolls under it fades into the page in the 32 above
  it, and from the bar's top down the page's ground hides the rest. The fade and the ground take a
  press and do nothing, so nothing half hidden there can be pressed; a drag that starts on them
  still scrolls the page. A bar too narrow for the current tab's name beside two icons (under
  15rem: a small phone or large text) keeps the icon and the pill, ringed in `muted` so where you
  are still holds 3:1, and the name for screen readers; the rail rings its current tab (and Mia's
  button on her screen) the same way. On Mia's own screen her button only marks
  where you are: it says "Mia", has no shortcut and does nothing.
- **Bar (Hoje):** smooth, 10 tall, no ticks: white is what was spent, white at 70% the Pix beside
  the bills (3:1 on the track; the same order and shades as the two sums under it, which wear one
  shade past the ceiling, where the bar splits another way), `past` what went past the pace or the
  ceiling. A part of any size shows at least 6 wide. Its ends are words: "Gasto" or "Usado" on
  the left, the whole ("Teto", "Mês", "Plano do ciclo") on the right.
- **Tip (Hoje):** at most one at a time, a card with an icon, a title with the value ("Dá pra
  guardar R$ … hoje"), one sentence and one soft button; the form opens inside it. The
  sentence is about the amount it offers: past it, the form says so instead. Its × puts it away
  until the next payday, on that device; never a carousel.
- **Alerts (Hoje):** one card, a row each: a neutral icon tile with the colour on the icon, the
  subject on top, the amount under it, the same words never twice. Hoje shows two and "Mais N
  avisos" opens the rest in place.
- **Streak (Hoje):** one loose line, no card: "Planilha em dia há 12 dias" and one fact under it
  (the best, a mark reached, or what keeps it going). It opens a sheet with the last seven days,
  their marks named, and the rule.
- **Next 7 days (Hoje):** a day is a small heading with what leaves in it; a row is the subject over
  its kind, the amount at the right, or under the subject with large text (19rem or less of
  window: a phone at 130%). Whole days show up to about four rows, "Ver mais N dias" opens the rest.
- **Top (Mês):** the same coloured top, for the month on screen: jade when no day from today on is
  below zero, amber when it ends above zero but some day is not ("Fica negativo em 18 out" under the
  figure), coral when it ends below zero, neutral with no lines. A closed month is jade or coral by
  what its balance did. The month sits between its arrows in one glass pill; the figure is the balance
  on its last day, and says whose ("Saldo em 31 out, pela planilha"). One chip under it: "Simular uma
  compra" on a month still open, what the balance did on a closed one, whose year chart is then in the
  top too. On a phone it leaves the same one-line strip as Hoje's.
- **Balance line (Mês):** the month day by day, 2 thick: solid until today, dashed ahead ("Próximos
  dias, pela planilha"), coral and with a zero line only where it goes below. At most two falls carry a
  name; today is a dot with its word, the last day a ring. A drag, the mouse or the arrow keys read a
  day over the line; letting go opens that day's lines under it.
- **Year chart (Mês):** months ahead are outlined bars ("Meses à frente: o que a planilha já tem"). In
  the coloured top the bars are white: the open month full, the others at 50% (3:1).
- **Totals (Mês):** small cards, a label, a value and one line at most, jade only for a goal met.
- **Month's news (Mês):** the alerts' card with whose month it is over the title and the way there
  under it ("Ver novembro").
- **Goals (Reserva):** five short bars named R$ 3 mil, 1, 3, 6 and 12 months, filled up to the last one
  met, the next one outlined; with no room for five names only the next keeps its own.
- **Simular:** nothing here takes a coloured top, because the colour belongs to what the sheet
  says: the answer is a card with a dashed border and the word "Simulação". The simulation is the solid
  line; the sheet's own line beside it is dashed, and alone it is the answer, solid.
- **What-if (Simular):** a sheet that asks one thing ("E se eu comprar…") and answers under the amount as
  it is typed: a row per effect, icon, title and one line, the icon amber when it takes and coral when
  the balance goes below zero. Its choices are chips, its one filled button
  "Ver a simulação". A filled amount waits for a tap, so a hidden value is never shown by opening it.
- **Para lançar:** a deck, one item in front, its title and "5 de 6" over the card; the count opens
  the list of what is left, in a sheet. After an answer the next item's name stays in sight, under
  the head and clear of Desfazer; a card taller than the screen gives the focus to the title instead
  of its Lançar. Every card reads the same way: whose it is (logo 44, name,
  where it came from), how much, a quiet box with the sheet's cells before → after, and its answers:
  Lançar filled, with the value, then Ajustar and "···". When the bank's purchases don't add up to a
  bill, the card asks a yes/no question and its two answers are equal and quiet; with a bank not
  read for days (a card of its own, above) the Saldo's button is quiet too. Nothing left: "Dia
  fechado", a jade tick over what was launched today.
- **Bill card (Faturas):** each bill is a card in its bank's colours with the logo, when it closes
  and is due, the amount and the last four digits, in a row that moves sideways and shows the edge
  of the next one, with dots under it; on a wide window they stand side by side. The card opens its
  bill. The name stands beside the logo only when two cards share a bank. A bill the sheet has
  coming back says the day ("Reembolso dia 12"), and "Reembolsada" only once that day passed. A bill
  that does not match the bank says so in a neutral notice under the row, with the way to Para
  lançar.
- **Points card (Faturas › Pontos Livelo):** the balance is drawn as a bill card, in Livelo's magenta
  (`#df0979` to `#8a0a4c`, white at 4.5:1 on all of it) with its white logo: "Seu saldo", the points
  at 46 with "pontos" small beside them, and where the number comes from with its time. Under it each
  month's name says what came in and what went out, over its rows. A partner's credits of the month
  are one row that opens them one by one. Points are never shown in reais, and the eye hides them.
  What expires is a row of its own under the card, amber only on its clock from thirty days before;
  it says the first month and opens a sheet with the year, a month a line. The last two months are
  open on the page, and the ones before them take a line each, which opens under itself.
- **Vale cards (Faturas › Alelo):** VR and VA side by side, two short bill cards with the mark, the
  thing each pays for (a fork and knife, a cart), the name and the balance; they stack when the text
  is large. The two are never added up. Under them, when it was read, then the next benefit and
  Alelo's daily amount as rows, and the statement by month, filtered by card, its older months folded
  as the points' are. The calendar of the next benefit is amber only once that day has passed, and
  then so is the icon of its line in Faturas, which says when it was read.
- **Someone else's page (Entrar na Livelo, Entrar na Alelo, Android):** one line of what Neko does
  with it, then the site on a white sheet round 24 at the top, in both themes, whose bar shows a lock
  and the address that is open. What Neko does after the sign-in covers the page with its own ground: the brand's
  mark, a bar and one sentence, or what failed with "Tentar de novo" and "Agora não".
- **Months (Faturas):** one column per month, a stretch per bank in a quieter shade of its colour,
  the open month in the full one; months ahead are dashed outlines ("Meses à frente: o que a
  planilha já tem") and a dashed line marks the average.
- **Split bar:** a bill's owner's part in ink and each person's in teal, always with both named and
  priced under it.
- **Row:** what lists share (purchases, installments, subscriptions): a tile (the bank's logo or
  what the thing is), the name, one line of facts, the amount on the right and an arrow when it
  opens something. A change in price is a small amber icon beside its words, never a tinted tag.
- **Pages over a tab (Faturas):** a card, a person, Parcelas, Assinaturas and the review open as
  pages with the way back before their title, and each way back returns to where it was opened from,
  with the keyboard on what opened it and the filter that was picked. On a phone the values button is
  the only one that stays beside the title.
- **Settings (Ajustes):** a list of rows, each with its tile, its name and how it stands now ("Teto
  de R$ 3.000,00 · cartões e Pix"), and a page behind each. A switch and a choice save as they are
  made and show what was asked at once; when it does not save, the control goes back and "Não salvou.
  Tente de novo" takes the place of the line under its name. A name, a day and an amount have a filled Salvar or
  Confirmar. An amount is asked in a sheet, large, with what it is per beside it. What is hard to get
  back asks in its own place, saying what it takes. A page is one column (34rem) on any window; the
  list, Cartões and Bancos take two.
- **Fields (Ajustes):** the name inside the box over what is typed, round 18, on `surface-2`; what is
  wrong is said under it once the field is left.
- **Entrar:** Hoje's top over the whole window, always jade: the mark, the name (44, 600), one line,
  three things Neko does, each with an icon, and one white pill, "Entrar com digital ou rosto". An
  error is a dark glass box right over the button, with what to do, and moves nothing. A device that
  was signed in never sees it, nor a wait, on opening. The mark's eyes stay the dark theme's jade in
  both themes.
- **Lock (Android):** the page's ground, no colour: the mark with its eyes closed, "Seus números estão
  protegidos" and a round 88 fingerprint button named under it, at the thumb.
- **Widgets (Android):** Hoje's top in small, on the same four grounds (`WidgetShotTest` keeps them
  equal to `Theme.kt`), round as the system's widgets, in the phone's font: a widget cannot carry
  Geist. The large one (4x2) has the title, the figure with cents, the bar, how much is used with the
  days left, and "6 para lançar"; the small one (2x2) the figure alone, in whole reais, down when it
  fits and up when it went past. Amber always comes with words. On a short
  widget a part goes (the bar, then what waits) before the words shrink under 12. A figure from another day says so
  ("lido 5 out") at every size, in the caption if nowhere else ("Cabem · 5 out"); once its month is over it leaves. Where
  one short row has no room for what the amber means, the ground goes neutral.
- **Review (Revisar):** one subscription in front of the deck with its price a month and a year;
  Manter filled, Vou cancelar beside it, dragging left cancels and right keeps, "Pular esta"
  decides nothing. On a phone the tab bar steps aside while it lasts.
- **Chips and choices:** a chip that picks (filters, Simular's premise) is filled in ink when
  chosen, and so is the part of a segmented choice: one that changes what a page shows or how it
  works (Parcelas' "Suas" and "De Bia", when a person's part goes in, "De quem é?" in its sheet), or
  what a card of Para lançar launches, on a `surface-2` track with its name over it. Inside a card it
  never stands beside a filled button: the answers under such a choice are quiet.
- **Plan's months (Parcelas):** up to eight, one dot each with its month under it: paid in jade, this
  month's in ink, the ones ahead hollow. A longer plan is one track in the same colours, with its
  first and last month under it.
- **Sheet:** one per task, enters from its edge, leaves quicker, keeps its content while leaving. A
  title stays on top as the content scrolls; the head of a sheet about one purchase, plan or
  subscription goes up with it, and only Fechar stays, so it never covers what has the focus.
- **Mia's line (Hoje):** her mark (which says who speaks), the title in semibold and what she found
  in at most three lines (all of it with large text); the row opens it in Mia, the × puts it away.
  It is the top's one box when the month has none of its own and the window has room (760 tall, or
  nothing to launch). Otherwise it is a card: first under the top, or under Para lançar on a visit
  that opens with something to launch, so Lançar fits the first screen.
- **Mia's conversation:** her words sit on the page with no bubble; only your question has one. In
  order: the verdict pill (a neutral pill with a dot and one word) with the purchase beside it, one
  sentence with the number in semibold, then at most one card (her board of numbers, a chart, how to
  pay, or the item to launch, which is Para lançar's own card). Under it, quiet: Ouvir, Ver em tabela
  and the way to the screen; then "Leu Faturas e Bancos", closed, and the two thumbs. A value with no
  origin is underlined in amber dots and said in a line below, never by colour alone. While she
  works, the places she already read are ticked one by one; she never shows a bare spinner.
  Her charts: bars in the muted ink with the one she talks about in full ink, the limit a dashed line
  named under it.
- **Mia's pages:** Conversas, O que a Mia lembra and Antes de conversar are lists on the page's own
  ground under a round Voltar and the title. What deletes for good is a quiet button in the negative
  ink that asks in its own place, Cancelar first; a row of Conversas also slides aside to show Apagar
  (on a wide window the button is there on hover and focus).
- **Moment (Virar o mês, Seu 2026, a goal, a last parcel):** the only full screen of colour, in the
  good state's ground (neutral when there is nothing to celebrate): one fact a page, its title at up
  to 36 and 10% of the screen's width, one sentence, one figure in white on dark glass and at most
  five rows. On a wide window it is a card in the middle. Nothing moves on its own: Seguir, the
  sides, a swipe or the arrows turn the page, and only the last button or the × closes it. A range is
  a bracket under its bar, never a paler fill, and resting bars are half white (3:1 on the glass). No confetti, no
  sound, no points. It opens by itself once a day at most, before any tap; after that it is one line
  in Hoje's top (a card under it in a low window) with its own ×, and takes the place of Mia's line
  there. Its picture says the fact without amounts, unless the switch in the sheet lets them in.

## Do's and Don'ts

The 14 rules (December 2026). A change that breaks one updates this file in the same PR, with why.

1. **Warm Ledger, direction A.** Warm paper or warm near-black; follows the system theme, dark by
   default. The screen's answer sits in a top in the colour of the month's state, all white.
2. **Shapes.** Hairline cards round 24, inner boxes 16, sheets 28, the top 32; buttons, chips and
   the tab bar are pills; a part flush inside a box stays concentric, and a focus ring follows its
   element's corners (a pill stays a pill). One filled button per block of decisions.
3. **Type.** Geist alone: the screen title 26 and the answers 20 semibold, the rest from the ramp
   (12 px at the smallest); tabular figures.
4. **Money.** Small `R$` and cents. Cents on values that decide something; axes and summaries may
   round but never lose the sign (a minus, or a word beside it such as "desceu").
5. **Colour informs.** Jade is good (and "on" in a switch), amber is attention, coral is negative;
   links, selection, focus and the current place are ink. No tinted boxes or badges: colour on an icon
   or a dot, and on the icon tiles of Ajustes. Nothing
   essential depends on colour or motion alone.
6. **One question per screen.** The answer and the start of the most used action fit in the first
   screen, in the order of real use. First-time hints close with "Entendi"; never a card in a card.
7. **Words.** No lowercase start (a caption continuing the figure excepted), plain pt-BR, no first
   person, no method catchphrases, no "Toque" on the web as an instruction ("sem o seu toque", in the
   login the owner approved, is the promise, not one). Past the ceiling: the size and one step,
   never blame.
8. **Brand.** Mark E2.7, the balance line that becomes a cat, with jade eyes; Mia is the same mark
   with amber eyes, always with her name (her round button's label beside the tabs). No mascots. On the launcher tile the line may run past the edges, but the
   cat stays inside the 66 dp safe circle; every one-colour use (themed icon, status bar, web badge)
   is the contained mark.
9. **No forecasts of Neko's own.** Only what the method allows; Simular saves nothing. Actual,
   forecast by the sheet and simulated always look different; "≈" where a date is estimated.
10. **Web and Android 1:1.** The same information, behaviour and words, with each platform's
    gestures; columns on wide screens.
11. **Show the source.** Every number that decides something says where it comes from, its period
    and its reference; the source's time sits next to it, in São Paulo time.
12. **Research, then the gate.** Every visual change starts with market and state-of-the-art
    research and ships with no P0/P1 in the full Impeccable critique, WCAG 2.2 AA and the 5-second
    test passed on both platforms; how many rounds and what blocks are in `AGENTS.md`, "Reviewing a
    PR". The PR shows the visual diff, and store and README pictures follow.
13. **Motion for cause only.** Values in place on open; after your tap, the four motion tokens;
    reduced motion shows the final state.
14. **Measure without money.** The result (months inside the ceiling) is measured apart from app
    use, and usage records never hold amounts in reais.