import { Link } from "@tanstack/react-router";
import { IconChevron } from "../icons.tsx";
import { SETTINGS } from "./text.ts";

const ROWS = [
  { to: "/mia/lembrancas", label: SETTINGS.memory },
  { to: "/mia/conversas", label: SETTINGS.talks },
  { to: "/mia/sobre", label: SETTINGS.about },
] as const;

/** Mia in Ajustes: what she keeps and how the owner's data is used. */
export const MiaSettings = () => (
  <div className="set-page">
    <ul className="panel nav-rows">
      {ROWS.map((r) => (
        <li key={r.to}>
          <Link to={r.to} className="nav-row">
            <span className="nav-row-text">
              <b>{r.label}</b>
            </span>
            <IconChevron />
          </Link>
        </li>
      ))}
    </ul>
  </div>
);
