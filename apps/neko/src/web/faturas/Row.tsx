import type { ReactNode } from "react";
import { IconChevron } from "../icons.tsx";

/**
 * What a row of Faturas holds, the same on every page: a tile, the name with its value, and a
 * quieter line under both. Each line breaks on its own, so a long note under the value never
 * takes the name's room. The chevron says the row opens something.
 */
export const RowBody = ({
  icon = null,
  name,
  value,
  meta = "",
  valueMeta = null,
  quiet = false,
  chevron = true,
  children,
}: {
  icon?: ReactNode;
  name: string;
  value: string;
  /** The quieter line under both; empty, there is none. */
  meta?: string;
  /** Under the value: the owner's part, the last parcel, how much it went up. */
  valueMeta?: ReactNode;
  /** The value in muted ink: it is someone else's. */
  quiet?: boolean;
  chevron?: boolean;
  children?: ReactNode;
}) => (
  <>
    {icon}
    <span className="row-lines">
      <span className="row-line">
        <span className="name">{name}</span>
        {value && <span className={quiet ? "value theirs" : "value"}>{value}</span>}
      </span>
      {(meta || valueMeta !== null) && (
        <span className="row-line">
          <span className="meta">{meta}</span>
          {valueMeta !== null && <span className="value-meta">{valueMeta}</span>}
        </span>
      )}
      {children}
    </span>
    {chevron && <IconChevron />}
  </>
);
