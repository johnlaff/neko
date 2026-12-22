import { money } from "../format.ts";

interface Part {
  label: string;
  amount: number;
}

/**
 * The owner's part and each other person's, as one bar with its key under it: his in ink, theirs
 * in the person's teal. The key says the amounts, so the bar is only for the eye.
 */
export const SplitBar = ({ mine, theirs }: { mine: Part; theirs: readonly Part[] }) => (
  <div className="split">
    <div className="split-bar" aria-hidden="true">
      {mine.amount > 0 && <i style={{ flexGrow: mine.amount }} />}
      {theirs.map((t) => (
        <i key={t.label} className="them" style={{ flexGrow: t.amount }} />
      ))}
    </div>
    <p className="split-key">
      <span>
        {mine.label}: {money(mine.amount)}
      </span>
      {theirs.map((t) => (
        <span key={t.label} className="them">
          {t.label}: {money(t.amount)}
        </span>
      ))}
    </p>
  </div>
);
