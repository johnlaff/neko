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
  <section className="group" aria-labelledby="g-mia">
    <h2 id="g-mia">{SETTINGS.title}</h2>
    <div className="panel list">
      {ROWS.map((r) => (
        <Link key={r.to} to={r.to} className="setting link">
          {r.label}
          <IconChevron />
        </Link>
      ))}
    </div>
  </section>
);
