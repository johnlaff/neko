import { normalizeName } from "@neko/engine";
import type { CSSProperties, ReactNode } from "react";
import { PERSON_COLORS, type Person, type PersonColor, peopleOf } from "../shared/people.ts";
import { OWN, usePhoto } from "./photos.ts";
import { useProjection } from "./useProjection.tsx";

/** The person's colour as the ground of their avatar and of their card. */
export const personStyle = (color: PersonColor) =>
  ({
    "--person-top": PERSON_COLORS[color].top,
    "--person-bottom": PERSON_COLORS[color].bottom,
  }) as CSSProperties;

/** Someone as Ajustes knows them (colour, phone), from the last reading; null for a new name. */
export const usePerson = (name: string): Person | null => {
  const { data } = useProjection();
  if (!data) return null;
  return peopleOf(data).find((p) => normalizeName(p.name) === normalizeName(name)) ?? null;
};

const Face = ({
  photo,
  className = "",
  style,
  children,
}: {
  photo: string | null;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  children: ReactNode;
}) => (
  <span className={`avatar person ${className}`.trim()} style={style} aria-hidden="true">
    {photo ? <img src={photo} alt="" /> : children}
  </span>
);

/** Someone the owner splits with: the photo kept on this device, else the initial on their colour. */
export const PersonAvatar = ({
  name,
  color,
  photo,
  className,
}: {
  name: string;
  /** Left out, the one chosen in Ajustes. */
  color?: PersonColor;
  /** Not saved yet (their page in Ajustes); left out, the one kept on the device. */
  photo?: string | null;
  className?: string;
}) => {
  const kept = usePhoto(name);
  const known = usePerson(name);
  return (
    <Face
      photo={photo === undefined ? kept : photo}
      className={className}
      style={personStyle(color ?? known?.color ?? "teal")}
    >
      {name.trim().slice(0, 1).toUpperCase() || "?"}
    </Face>
  );
};

/** The owner: no colour to choose, a warm neutral ground. */
export const OwnAvatar = ({
  name,
  photo,
  className = "",
}: {
  name: string;
  photo?: string | null;
  className?: string;
}) => {
  const kept = usePhoto(OWN);
  return (
    <Face photo={photo === undefined ? kept : photo} className={`own ${className}`.trim()}>
      {name.trim().slice(0, 1).toUpperCase() || "V"}
    </Face>
  );
};
