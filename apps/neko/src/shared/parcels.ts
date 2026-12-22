import { installmentPlans, normalizeName } from "@neko/engine";
import { ownerOfCard, peopleOf } from "./people.ts";
import type { ProjectionResponse } from "./types.ts";

/** `2026-11` plus `n` months. */
export const monthPlus = (month: string, n: number) => {
  const [y = 0, m = 1] = month.split("-").map(Number);
  const at = y * 12 + (m - 1) + n;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
};

/** Every plan on the bills the bank listed, from `from` on; a card someone else pays is all theirs. */
export const plansOf = (r: ProjectionResponse, from: string) => {
  const people = peopleOf(r);
  return installmentPlans(
    (r.bank?.checks ?? []).flatMap((c) => c.lines),
    from,
    r.bank?.owners ?? [],
    new Map(
      r.projection.cards
        .filter((c) => c.others)
        .map((c) => [normalizeName(c.card.name), ownerOfCard(c.card.name, people) ?? c.card.name]),
    ),
  );
};
