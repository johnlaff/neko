/**
 * The moments already told on this device (specs/009-momentos). The Worker keeps them for every
 * device; this copy holds until it does, so a reading asked before, the site opened offline or a
 * mark that did not get there never brings one back.
 */

const KEY = "neko.momentsTold";
/** The Worker keeps the rest. */
const KEEP = 20;

const read = (): string[] => {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(ids) ? ids.map(String) : [];
  } catch {
    return [];
  }
};

/** Private mode, or no room: held while the page is open. */
let told = read();

export const wasTold = (id: string) => told.includes(id);

export const tell = (id: string) => {
  told = [...new Set([...read(), ...told, id])].slice(-KEEP);
  try {
    localStorage.setItem(KEY, JSON.stringify(told));
  } catch {
    // Only this page remembers it.
  }
};
