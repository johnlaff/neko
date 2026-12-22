/** Link that opens the whole sheet. */
export const sheetUrl = (sheetId: string) =>
  `https://docs.google.com/spreadsheets/d/${sheetId}/edit`;

/** Link that opens the sheet with one cell selected (used by the web and the reminders). */
export const sheetCellUrl = (sheetId: string, gid: number | undefined, a1: string) =>
  `${sheetUrl(sheetId)}#gid=${gid ?? 0}&range=${a1}`;
