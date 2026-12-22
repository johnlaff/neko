/** The rows that opened the pages one is in, the outermost first: each way back goes to its own. */
let opened: string[] = [];

export const opens = (id: string) => ({
  id,
  onClick: () => {
    opened.push(id);
  },
});

/** A row that is no longer there (its person has another name, or is gone): this one takes its place. */
export const moveOpened = (from: string, to: string) => {
  opened = opened.map((id) => (id === from ? to : id));
};

/** Back on a list: the keys return to the row that left it, unless they are already somewhere. */
export const focusOpened = () => {
  const at = opened.findLastIndex((id) => document.getElementById(id) !== null);
  const id = opened[at];
  if (id === undefined) return;
  opened = opened.slice(0, at);
  if (!document.activeElement || document.activeElement === document.body)
    document.getElementById(id)?.focus({ preventScroll: true });
};
