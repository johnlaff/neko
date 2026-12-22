/** Civil date with no time or zone, as `YYYY-MM-DD`. "Today" always comes in as a parameter. */
export type LocalDate = string & { readonly __brand: "LocalDate" };

export const TIME_ZONE = "America/Sao_Paulo";

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const localDate = (s: string): LocalDate => {
  const m = RE.exec(s);
  if (!m) throw new RangeError(`invalid date: ${s}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo))
    throw new RangeError(`invalid date: ${s}`);
  return s as LocalDate;
};

export const ymd = (year: number, month: number, day: number): LocalDate =>
  localDate(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);

export const parts = (d: LocalDate) => ({
  year: Number(d.slice(0, 4)),
  month: Number(d.slice(5, 7)),
  day: Number(d.slice(8, 10)),
});

export const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const toUtc = (d: LocalDate) => {
  const { year, month, day } = parts(d);
  return Date.UTC(year, month - 1, day);
};

const fromUtc = (ms: number): LocalDate => localDate(new Date(ms).toISOString().slice(0, 10));

export const addDays = (d: LocalDate, n: number): LocalDate => fromUtc(toUtc(d) + n * 86_400_000);

/** Whole days from `a` to `b` (positive when `b` is later). */
export const diffDays = (a: LocalDate, b: LocalDate): number =>
  Math.round((toUtc(b) - toUtc(a)) / 86_400_000);

/** Same day number in another month, clamped to that month's length (31 → 30 in April). */
export const clampedDay = (year: number, month: number, day: number): LocalDate => {
  const y = year + Math.floor((month - 1) / 12);
  const m = ((((month - 1) % 12) + 12) % 12) + 1;
  return ymd(y, m, Math.min(day, daysInMonth(y, m)));
};

/** Today's civil date in São Paulo for a given instant. Only the shell calls this. */
export const todayIn = (instant: Date, timeZone = TIME_ZONE): LocalDate =>
  localDate(new Intl.DateTimeFormat("en-CA", { timeZone }).format(instant));

/** The hour (0 to 23) and minute on São Paulo's clock at an instant. Only the shell calls this. */
export const clockIn = (instant: Date, timeZone = TIME_ZONE) => {
  const at = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const part = (type: "hour" | "minute") => Number(at.find((p) => p.type === type)?.value);
  return { hour: part("hour"), minute: part("minute") };
};

/** Day of the week, 0 = Sunday. */
export const weekday = (d: LocalDate): number => new Date(`${d}T00:00:00Z`).getUTCDay();

/** The Sunday that starts `d`'s week: the method's weeks, like the streak's, run Sunday to Saturday. */
export const weekStart = (d: LocalDate): LocalDate => addDays(d, -weekday(d));

/** Banking holidays that fall on the same day every year, as `MM-DD`. */
const HOLIDAYS = new Set([
  "01-01",
  "04-21",
  "05-01",
  "09-07",
  "10-12",
  "11-02",
  "11-15",
  "11-20",
  "12-25",
]);
/** The others, in days from Easter: Carnival's Monday and Tuesday, Good Friday, Corpus Christi. */
const FROM_EASTER = new Set([-48, -47, -2, 60]);

/** Easter Sunday (the anonymous Gregorian algorithm). */
const easter = (year: number): LocalDate => {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - (b >> 2) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return ymd(year, Math.floor(n / 31), (n % 31) + 1);
};

/** Whether banks work that day in Brazil: a weekday that is no national banking holiday. */
export const isBankDay = (d: LocalDate): boolean =>
  weekday(d) !== 0 &&
  weekday(d) !== 6 &&
  !HOLIDAYS.has(d.slice(5)) &&
  !FROM_EASTER.has(diffDays(easter(parts(d).year), d));
