import { type ReactNode, useId } from "react";

/**
 * One of two or three answers side by side on a track, the picked one filled in ink: whose the
 * parcels are, whose a purchase is, when a person's part enters. Native radios: one Tab stop, the
 * arrows move inside it.
 */
export const Segments = <K extends string>({
  legend,
  options,
  value,
  onChange,
  busy = false,
  headed = false,
}: {
  legend: string;
  options: readonly { key: K; label: string; icon?: ReactNode }[];
  value: K;
  onChange: (key: K) => void;
  /** Being saved: another pick waits, without dropping the keyboard's focus. */
  busy?: boolean;
  /** The legend is the heading on screen, not only for screen readers. */
  headed?: boolean;
}) => {
  const id = useId();
  return (
    <fieldset className="segments">
      <legend className={headed ? undefined : "sr-only"}>{legend}</legend>
      <div className="segments-track">
        {options.map((o) => (
          <label key={o.key}>
            <input
              type="radio"
              name={id}
              checked={value === o.key}
              aria-disabled={busy || undefined}
              onChange={() => {
                if (!busy) onChange(o.key);
              }}
            />
            {o.icon}
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
};
