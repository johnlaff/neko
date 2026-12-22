import type { Habit, HabitDayState } from "@neko/engine";
import { useState } from "react";
import { IconCheck, IconChevron, IconStreak } from "./icons.tsx";
import { HABIT, streakLabel, streakNote } from "./learn.ts";
import { Sheet } from "./Sheet.tsx";

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"] as const;
const WEEKDAY_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const dayOfWeek = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/** A day checked with nothing to launch is in order too, so it draws as a day the sheet changed. */
const drawn = (s: HabitDayState) => (s === "checked" ? "edited" : s);

/** The marks the seven days use, in the legend's order: nothing explained that is not there. */
const LEGEND = ["edited", "rest", "missed", "today"] as const;

const Mark = ({ state }: { state: string }) => (
  <span className={`mark ${state}`} aria-hidden="true">
    {(state === "edited" || state === "rest") && <IconCheck />}
  </span>
);

/**
 * The habit the method asks for, in one loose line outside the cards (nothing here asks for
 * attention): the run and, under it, what is worth saying of it today. The last seven days, their
 * marks and the rule open in a sheet.
 */
export const Streak = ({ habit }: { habit: Habit }) => {
  const [open, setOpen] = useState(false);
  const title = streakLabel(habit.streak, habit.atRisk === true);
  const note = streakNote(habit);
  // Missing on a copy kept before it existed: then the sheet has only the words.
  const recent = habit.recent ?? [];
  const states = new Set(recent.map((d) => drawn(d.state)));
  return (
    <>
      <button
        type="button"
        className="streak-line"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span className="row-icon pos" aria-hidden="true">
          <IconStreak />
        </span>
        <span className="alert-text">
          <strong>{title}</strong>
          {note && <span>{note}</span>}
        </span>
        <IconChevron />
      </button>
      <Sheet open={open} title={title} named onClose={() => setOpen(false)}>
        <div className="streak-sheet">
          {note && <p className="muted">{note}</p>}
          {recent.length > 0 && (
            <ol className="week" aria-label="Últimos 7 dias">
              {recent.map((d) => (
                <li key={d.date} className={d === recent.at(-1) ? "now" : undefined}>
                  <Mark state={drawn(d.state)} />
                  <span aria-hidden="true">{WEEKDAYS[dayOfWeek(d.date)]}</span>
                  <span className="sr-only">
                    {WEEKDAY_NAMES[dayOfWeek(d.date)]}: {HABIT.days[d.state]}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <ul className="week-legend" aria-hidden="true">
            {LEGEND.filter((s) => states.has(s)).map((s) => (
              <li key={s}>
                <Mark state={s} />
                {HABIT.legend[s]}
              </li>
            ))}
          </ul>
          <p className="box">{HABIT.rule}</p>
        </div>
      </Sheet>
    </>
  );
};
