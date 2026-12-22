import { cardOwner, normalizeName } from "@neko/engine";
import { z } from "zod";
import type { ProjectionResponse } from "./types.ts";

/**
 * The people the owner shares purchases with (Ajustes › Pessoas): a name, a colour, the cards that
 * are theirs and a phone to send the bill to. The photo is never here: it stays on the device.
 */

/**
 * The ground of each person's initial, top and bottom of its wash: white holds 4.5:1 over both.
 * The first is the teal every person had before there was a choice (DESIGN.md, `person-top`).
 */
export const PERSON_COLORS = {
  teal: { name: "Verde-azulado", top: "#1d6a63", bottom: "#11433f" },
  indigo: { name: "Azul", top: "#3b4a9e", bottom: "#262f66" },
  rose: { name: "Rosa", top: "#9e3b6a", bottom: "#662544" },
  olive: { name: "Oliva", top: "#5e6b2a", bottom: "#3c451a" },
  brown: { name: "Marrom", top: "#7a4f2a", bottom: "#4e321a" },
  slate: { name: "Cinza", top: "#4a5568", bottom: "#2f3643" },
} as const;
export type PersonColor = keyof typeof PERSON_COLORS;
const COLORS = Object.keys(PERSON_COLORS) as [PersonColor, ...PersonColor[]];

export const PersonName = z.string().trim().min(1).max(40);
/** Digits only, with the country's: what a WhatsApp link takes. */
export const PersonPhone = z.string().regex(/^\d{12,15}$/);

export const Person = z.object({
  name: PersonName,
  color: z.enum(COLORS).default("teal"),
  phone: PersonPhone.nullable().default(null),
  /** Their cards, by the name in the sheet; each one is also in `othersCards`. */
  cards: z.array(z.string().min(1).max(60)).max(10).default([]),
});
export type Person = z.infer<typeof Person>;

/** Digits a person typed as a phone, with Brazil's code when they left it out; null when not one. */
export const phoneOf = (typed: string): string | null => {
  const digits = typed.replace(/\D/g, "").replace(/^0+/, "");
  // An area code and a number are 10 or 11 digits; "+" says the country is already there.
  const full =
    !typed.trim().startsWith("+") && (digits.length === 10 || digits.length === 11)
      ? `55${digits}`
      : digits;
  return full.length >= 12 && full.length <= 15 ? full : null;
};

/** `5511987654321` → `(11) 98765-4321`; another country's stays as `+351 912345678`. */
export const phoneText = (phone: string): string => {
  const br = phone.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
  return br ? `(${br[1]}) ${br[2]}-${br[3]}` : `+${phone}`;
};

/** Everyone Neko knows: the ones in Ajustes first, then names that are only on a purchase's mark. */
export const allPeople = (
  saved: readonly Person[],
  marks: readonly { readonly person: string }[],
): Person[] => {
  const seen = new Set(saved.map((p) => normalizeName(p.name)));
  const out = [...saved];
  for (const { person } of marks.toReversed()) {
    if (seen.has(normalizeName(person))) continue;
    seen.add(normalizeName(person));
    out.push({ name: person, color: "teal", phone: null, cards: [] });
  }
  return out;
};

/** The same, from a projection; a copy kept on the device from before `people` has only the marks. */
export const peopleOf = (r: ProjectionResponse): Person[] =>
  allPeople(r.people ?? [], r.bank?.owners ?? []);

/** Whose a card someone else pays is: as Ajustes says, else by a name inside the card's. */
export const ownerOfCard = (card: string, people: readonly Person[]): string | null =>
  people.find((p) => p.cards.some((c) => normalizeName(c) === normalizeName(card)))?.name ??
  cardOwner(
    card,
    people.map((p) => p.name),
  );
