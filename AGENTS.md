# AGENTS.md

Neko reads a personal Google Sheet (the source of truth, filled by hand) and computes views from
it, on the web and on Android. Read `ARCHITECTURE.md` for the code map, `specs/README.md` for
the feature specs and `DESIGN.md` (tokens and the 14 design rules) before changing anything a
person sees. Public repo: no real finances, names, sheet id or e-mails in code, tests or
docs (use invented data like `apps/neko/e2e/make-projection.ts`), and never commit keys.

## Hard rules

- The owner's real sheet copy lives outside Git; `NEKO_REAL_SHEET=<path> pnpm test` runs the
  real-sheet acceptance test against it. `SHEET_ID` and `ALLOWED_EMAILS` are Worker secrets.
- Neko writes to the sheet only through the entries feature (`specs/005-lancamentos`), only when the
  owner taps an action (Lançar, Desfazer), and only Entrada/Saída/Diário cells that `checkCell`
  fully understands, via `planCellEdit`, plus the month's Economia cell next to a reserve line
  (`checkEconomia`, `planEconomiaEdit`). Never Data, Saldo, headers or other tabs, and nothing
  automatic: the bank, e-mail, the phone and Mia only propose items in "Para lançar"
  (`packages/engine/src/queue.ts`); cron and webhooks never write. Writes go through `/api/entries`
  (`apps/neko/src/worker/entries.ts`), one at a time, and stop when writing is switched off in
  Ajustes. Reads use the read-only service account (`GOOGLE_SERVICE_ACCOUNT_JSON`); writes use the
  separate `neko-writer` account (`NEKO_WRITER_SERVICE_ACCOUNT_JSON`). Any other Google key never
  enters this repo or its secrets.
- Money is integer cents (`Cents`), dates are civil `LocalDate` strings, time zone
  `America/Sao_Paulo` lives in `packages/engine/src/date.ts` only. The engine never reads the clock.
- Finance rules live in `packages/engine` with tests (TDD). The Worker and UI only orchestrate and
  display; the UI does no finance math beyond formatting. Web and Android ship the same features.
- Neko makes no forecasts of its own: only what the method allows (Diário previsto) and Simular,
  which saves nothing.
- The sheet reader validates structure (`SHEET_MAP`) and fails loudly; unknown note lines become
  health issues, not guesses.
- Bump `PIPELINE_VERSION` in `apps/neko/src/worker/pipeline.ts` when engine or reader output changes,
  so cached projections are recomputed.

## Workflow

- `pnpm check` before pushing (Biome, TypeScript, Vitest). CI runs the same plus the build and e2e.
- D1 schema changes are new files in `apps/neko/migrations/`; never edit an applied migration.
  Applying them (or any other change to the remote database) needs the owner's written OK.
- A change in behavior updates its spec in the same PR; a new feature gets a new numbered spec.
  Update `ARCHITECTURE.md` when a module, flow or invariant changes.
- The API contract fixtures in `apps/android/app/src/test/resources/` are written by the
  TypeScript tests: `UPDATE_CONTRACT=1 pnpm test` after an intended change, then the Kotlin tests
  read them.
- A visual change follows `DESIGN.md`; a change to a rule or a token updates it in the same PR
  (`test/design-tokens.test.ts` keeps its tokens equal to `styles.css`, `Theme.kt` and
  `Motion.kt`; `npx @google/design.md lint DESIGN.md` checks its format and contrast).
- Commits and PR titles in pt-BR, describing what changed and why. The squash subject becomes the
  Play release note, so write it for the person using the app.

## Reviewing a PR, and when it is done

A review has to converge. PR #249 was built in half an hour and then went through eight rounds of
critique: the score went from 29 to 32, and the four bugs that blocked its merge were written by
the fixes. A reviewer asked for problems always finds some, so the PR is done when nothing blocks,
not when the report comes back empty.

1. **Checks before reviewers**: `pnpm check`, the e2e tests and the visual diff are green.
2. **Round one, on the first complete version** (web and Android). A model other than the author
   reads the whole diff for behavior: numbers, writes to the sheet, hidden values, errors, offline,
   focus. When a screen changes, the full Impeccable critique runs at the same time.
3. **Label every finding:**
   - *Blocks*: a wrong number, a wrong or repeated write to the sheet, a hidden value shown or
     spoken, a state with no way out, an Impeccable P0/P1, a WCAG 2.2 AA failure, web and Android
     that differ, a screen unlike the board the owner approved.
   - *Detail*: anything else the PR causes, P2/P3 included. Fix up to five; the others go in the PR
     body under "Fica para depois", each with the work that picks it up.
   - *Already there*: it is on main without the PR. Same list; if it blocks, it gets its own PR.
4. **Fix what blocks**, each with a test that fails without the fix.
5. **Round two reads only the diff since round one** and reports only what blocks.
6. **Round three only if something still blocks.** If it still does after that, the approach is the
   problem: simplify or undo that part instead of patching it again, and tell the owner.

The Impeccable score goes in the PR body to show the trend. It is not a target: its own rubric puts
most real interfaces between 20 and 32 of 40.

## Checking what a PR changes on screen

- Every PR gets a visual diff (`.github/workflows/visual.yml`): each screen of the site and, when
  the app or its API contract changes, of Android, drawn before and after the PR in the same run
  and compared pixel by pixel. The changes go to the PR's Artifacts tab as Antes | Depois |
  Diferença pictures, and the "Diff visual" status on the commit says how many screens changed.
  A PR that changes anything visual is reviewed through it before merging.
- A new screen or state goes into the pictures in the same PR: `apps/neko/e2e/visual.spec.ts`
  for the site, `ScreenshotTest`/`StressScreensTest` for Android.
- No phone needed: Roborazzi draws every Android screen on the JVM. CI also uploads them as the
  `android-screenshots` artifact on each Android run, including `stress/` (small phone, large
  text, long names). Nothing is committed: `app/screenshots/` is drawn again on each run.
- Real numbers, privately: `NEKO_REAL_SHEET=<path> apps/android/real-prints.sh <out-dir>` draws
  the screens from the owner's sheet copy into a folder outside Git. Never commit those prints.
