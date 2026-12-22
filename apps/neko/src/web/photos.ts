import { normalizeName } from "@neko/engine";
import { useSyncExternalStore } from "react";

/**
 * The photos of the owner and of the people in Ajustes: kept on this device only, never sent
 * anywhere, and gone when it signs out. Small squares, so they fit beside the other device marks.
 */
const KEY = "neko.photos";
/** The owner's own photo. Names have no space around them, so no person's is this one. */
export const OWN = " own";
/** Enough for the largest avatar (88 px) on a dense screen. */
const SIDE = 264;

const read = (): Readonly<Record<string, string>> => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (typeof kept !== "object" || kept === null) return {};
    return Object.fromEntries(
      Object.entries(kept).filter(
        ([, v]) => typeof v === "string" && v.startsWith("data:image/jpeg;base64,"),
      ),
    );
  } catch {
    return {};
  }
};

let photos = read();
const listeners = new Set<() => void>();
const keyOf = (name: string) => (name === OWN ? OWN : normalizeName(name));

/** False when the device has no room for it (or keeps nothing): it shows until the page closes. */
const write = (next: Readonly<Record<string, string>>): boolean => {
  photos = next;
  let kept = true;
  try {
    if (Object.keys(next).length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    kept = false;
  }
  for (const l of listeners) l();
  return kept;
};

/** A person's photo as their page saved it; `was` is the name it was under before. */
export const setPhoto = (name: string, photo: string | null, was = name): boolean => {
  const { [keyOf(was)]: _, ...rest } = photos;
  return write(photo === null ? rest : { ...rest, [keyOf(name)]: photo });
};

export const clearPhotos = () => {
  write({});
};

export const photoOf = (name: string): string | null => photos[keyOf(name)] ?? null;

export const usePhoto = (name: string): string | null =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => photoOf(name),
  );

/** A picked picture as the square avatar draws, from its middle. Rejects what is not a picture. */
export const squareOf = async (file: Blob): Promise<string> => {
  const picture = await createImageBitmap(file);
  try {
    const side = Math.min(picture.width, picture.height);
    const canvas = document.createElement("canvas");
    canvas.width = SIDE;
    canvas.height = SIDE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      picture,
      (picture.width - side) / 2,
      (picture.height - side) / 2,
      side,
      side,
      0,
      0,
      SIDE,
      SIDE,
    );
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    picture.close();
  }
};
