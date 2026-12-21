---
version: alpha
name: Warm Ledger
description: >-
  Neko's design system, for the web (apps/neko/src/web/styles.css) and Android
  (apps/android/.../ui/Theme.kt, Motion.kt), which ship the same screens. A warm ledger read at
  night: ink on warm paper or warm near-black, a book serif for the answer, colour only where it
  informs. The tokens below are the normative values; DesignTokensTest checks them against both
  platforms.
colors:
  dark:
    primary: "#fafaf9"
    page: "#0f0e0d"
    surface: "#161514"
    surface-2: "#201e1c"
    border: "#2a2826"
    border-input: "#736e67"
    muted: "#bab5ad"
    faint: "#938e86"
    good: "#7cbf96"
    attention: "#e7b765"
    negative: "#f08f78"
    mia-eyes: "#e0a85a"
    series-1: "#3f9e6a"
    series-2: "#7b8ae6"
    series-3: "#d26a2e"
  light:
    primary: "#1c1a17"
    page: "#f6f5f1"
    surface: "#fffefc"
    surface-2: "#eeece7"
    border: "#e2dfd8"
    border-input: "#8a857d"
    muted: "#57534e"
    faint: "#6d6861"
    good: "#2a6b47"
    attention: "#96580b"
    negative: "#b0412b"
    mia-eyes: "#a8661a"
    series-1: "#2e8b57"
    series-2: "#4a63c9"
    series-3: "#c4571c"
typography:
  screen-title:
    fontFamily: Faustina
    fontSize: 30px
    fontWeight: 400
    lineHeight: 1.15
    letterSpacing: -0.01em
  answer:
    fontFamily: Faustina
    fontSize: 22px
    fontWeight: 400
    lineHeight: 1.2
  money-int:
    fontFamily: Geist
    fontSize: 52px
    fontWeight: 500
    lineHeight: 1
    letterSpacing: -0.04em
    fontFeature: '"tnum" 1'
  money-medium:
    fontFamily: Geist
    fontSize: 24px
    fontWeight: 500
    lineHeight: 1.1
    fontFeature: '"tnum" 1'
  money-small:
    fontFamily: Geist
    fontSize: 20px
    fontWeight: 500
    lineHeight: 1
    fontFeature: '"tnum" 1'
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
  sheet: 20px
  dock: 16px
  panel: 12px
  button: 10px
  inner: 8px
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
  chart-series-1-light:
    backgroundColor: "{colors.light.series-1}"
  chart-series-2-light:
    backgroundColor: "{colors.light.series-2}"
  chart-series-3-light:
    backgroundColor: "{colors.light.series-3}"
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
and the light theme follows the system. The feel is a warm paper ledger: calm, exact, a little
bookish, never playful. No mascots, no 3D, no confetti. The brand mark E2.7 is one balance line that
starts low, ends higher and turns into a cat's head; its eyes are jade. Mia, the assistant, is the
same mark with amber eyes and always appears with her name.

## Colors

Ink on paper. Text, links, selection, the text cursor, the current tab, focus rings, a switch that
is on and the filled button are **ink** (`primary`): "where you are" and "what you can press" never
borrow a status colour.

- **Good (jade):** only means "good": money left, the answer is fine, money that comes back to you
  (another person's share of a bill). Never a link, a selection, a focus ring, a switch or a "new"
  chip.
- **Attention (amber):** ahead of the pace, something to check. Mia's amber lives only in her eyes,
  never in a title, so it is never read as a warning.
- **Negative (coral):** below zero, past the ceiling, money charged that should not have been (a
  subscription charged after you marked it to cancel, said first in its panel). Outside money, only
  the second tap of something hard to get back (Sair, Desligar, Sair e apagar) is coral; the action
  that asks for it ("Sair deste aparelho") stays ink.
- **Series 1-3:** Mia's charts, at most three series, always in this order; any two stay at least
  CIE ΔE 19 apart under protan, deutan and tritan simulation, and each is named (at the end of its
  line, or in the legend).
- Muted and faint are for secondary text; both pass 4.5:1 on the page and on panels in both themes
  (`ContrastTest` on Android). Marks that carry meaning (strokes, outlines, rings) stay at 3:1 or
  more; nothing important is told by a pale fill.
- Nothing essential depends on colour alone or on motion alone: a forecast is told by shape (an
  outline in bars, a dashed stroke in the calendar), a band by its label too, and forced colours
  (Windows high contrast) bring every mark back in system colours: fills in CanvasText, what is
  past a mark (amber or coral) striped, the chosen chip, day, segment, current tab and the item in
  front in Highlight, a filled button filled in ButtonText (so Lançar never reads like the outlined
  Outro valor beside it), every other button and every chip with a ButtonText or CanvasText
  border. The visual diff draws Hoje, Faturas, Mês and a bill's choice in Para lançar this way.

## Typography

Faustina (serif) only for the screen title, for answers (the sentence that answers a screen's or a
panel's question: Simular's, Mia's verdict, Para lançar's "Faltam R$ … na planilha") and for the
name of the one thing a sheet or a review card is about, both at the `answer` size. Geist for
everything that is scanned: one serif title per screen, so the month switcher in Mês is a Geist
`heading`. Sizes come from the ramp above: `body` 15 for reading, `body-small` 14 for rows and
actions, `secondary` 13, `label` 12 at the smallest (never 11). Above the ramp only what stands
alone: `money-medium` 24 for an amount being typed or kept and for cents beside the large figure,
the large figure itself (`money-int`: 52, 64 on a desk from 48rem, smaller on a secondary panel;
its tracking sits on the digits, so it reads the same on every screen) and Mia's opening answer line 19
(a long answer read in the serif). A page reached from a screen (Mia, Simular) has a bar title at
the `answer` size, under the screen titles. Tabular figures everywhere, so amounts line up and never
jiggle; the serif keeps proportional figures inside sentences.

Money (`BigMoney`) is a small `R$`, a large integer and small cents. Cents show on every value that
decides something (what fits, what was spent, what to launch); axes, summaries, goals ("Faltam R$
1.746") and Simular, which is an estimate, round to whole reais, but never lose the sign: a minus,
or a word beside the figure that says it ("Saldo desceu", "Faltam"), never both. The large figure is
capped by the screen width so large system text cannot push it off the edge; every screen is checked
at 200% text.

## Layout

One column up to `column-max` on a phone, with a `gutter` of 16 px; the dock floats at the bottom
(web) or is the bottom bar (Android). Wide screens get columns (three on a desk, rail on the left),
never a stretched phone. Each screen answers one question: the answer and the start of the most used
action fit in the first screen of a phone, in the order of real use. Detail sits behind one tap
("Como é calculado", "Ver todas").

## Elevation & Depth

Flat. Panels are `surface` on the `page` with a hairline `border`; depth comes from tone, not from
shadows. Only what floats over the content (the web dock, Mia's field on a desk, the "5 de 6" list,
sheets) carries one soft shadow; a panel never does. Sheets (bottom on a phone, side on a desk) sit
over a dimmed backdrop. Never a card inside a card.

## Shapes

Panels round 12, buttons round 10, pills only for chips, chip rows used as segmented choices and the
year chart's bars. Inner boxes inside a panel, icon buttons and focus rings round 8; bars, ticks,
swatches and keycaps round 1 to 4. A part set flush inside a rounded box takes the box's radius
minus the inset, so the corners stay concentric: Para lançar's choice inside a decision is a track
round 12 with segments round 9 (12 − 1 border − 2 padding), and Mia's line on Hoje opens from a
button round 11 inside its panel. A sheet rounds its top corners 20 (its free edge on a desk), the web dock 16,
and Mia's question bubble and her field on a desk 18 (the bubble with a 4 px corner toward you). One
filled button per block of decisions (usually "Lançar"); the rest are outlined or text actions,
underlined like links ("Entendi" too).

## Motion & Micro-interaction

Motion only shows cause and continuity. A screen opens with its values in place: nothing counts up,
grows or cascades on open, not the first tab, not an answer already read. After a tap of yours:

- `change` (250 ms): a value you changed moves to its new place (the odometer figure, the ruler).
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
scolds and never invents a daily target. "≈" marks an estimated date.

## Components

- **Ruler (Hoje):** spent in ink, the stretch ahead of the pace in amber, the overflow in coral past
  the ceiling tick; its legend is always visible.
- **Calendar (Mês):** one mark per day; the read day is filled in ink, today is ringed only when
  another day is open, days ahead are dashed ("Previsão da planilha").
- **Year chart (Mês):** months ahead are outlined pills, named "Previsão da planilha" too.
- **Simular:** the simulation is the solid line; the sheet's own line beside it is dashed, and
  alone it is the answer, solid.
- **Para lançar:** a deck, one item in front, "5 de 6" to jump; Lançar is the filled button. When
  the bank's purchases don't add up to a bill, or a bank has not been read for days, no button is
  filled: the total to check sits outlined beside Outro valor.
- **Chips and choices:** a chip that picks (filters, Simular's premise) is filled in ink when
  chosen; a segmented choice inside a decision (what to launch) raises the chosen part a step above
  its outlined track (`surface-2` in light, a lighter grey in dark) with an ink edge, so it never
  reads as a second filled button.
- **Sheet:** one per task, enters from its edge, leaves quicker, keeps its content while leaving.
- **Mia's line (Hoje):** her mark, "Mia ·" and her title in ink, at most three lines.

## Do's and Don'ts

The 14 rules (December 2026). A change that breaks one updates this file in the same PR, with why.

1. **Warm Ledger.** Warm paper or warm near-black; follows the system theme, dark by default.
2. **Shapes.** Hairline panels round 12, buttons round 10, pills only for chips (chip rows used as
   segmented choices too) and the year chart's bars; a part flush inside a box stays concentric.
   One filled button per block of decisions.
3. **Type.** Faustina only for the screen title, the answers and the name a sheet is about; Geist
   for the rest, from the ramp (12 px at the smallest); tabular figures.
4. **Money.** Small `R$` and cents. Cents on values that decide something; axes and summaries may
   round but never lose the sign (a minus, or a word beside it such as "desceu").
5. **Colour informs.** Jade is good, amber is attention, coral is negative; links, selection, focus
   and the current place are ink. Nothing essential depends on colour or motion alone.
6. **One question per screen.** The answer and the start of the most used action fit in the first
   screen, in the order of real use. First-time hints close with "Entendi"; never a card in a card.
7. **Words.** No lowercase start (a caption continuing the figure excepted), plain pt-BR, no first
   person, no method catchphrases, no "Toque" on the web. Past the ceiling: the size and one step,
   never blame.
8. **Brand.** Mark E2.7, the balance line that becomes a cat; Mia is the same mark with amber eyes,
   always with her name. No mascots. On the launcher tile the line may run past the edges, but the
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