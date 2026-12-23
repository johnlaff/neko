import type { ReactNode } from "react";

/** Stroke icons drawn on a 24px grid; they inherit color and size from CSS. */
const Svg = ({ children }: { children: ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {children}
  </svg>
);

/** Mês' tab: the calendar page. */
export const IconMonth = () => (
  <Svg>
    <rect x="3.5" y="5" width="17" height="15" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </Svg>
);
/** The same page with its day marked: the Diário previsto of each day. */
export const IconToday = () => (
  <Svg>
    <rect x="3.5" y="5" width="17" height="15" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    <circle cx="12" cy="15" r="1.5" fill="currentColor" stroke="none" />
  </Svg>
);
export const IconCard = () => (
  <Svg>
    <rect x="2.5" y="5.5" width="19" height="13" rx="2.5" />
    <path d="M2.5 10h19M6.5 15h4" />
  </Svg>
);
/** Hoje's tab: the house, where the app opens. */
export const IconHome = () => (
  <Svg>
    <path d="M3.5 11 12 4.5l8.5 6.5v8.5a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z" />
  </Svg>
);
/** Ajustes: the gear, on Hoje's top. */
export const IconSettings = () => (
  <Svg>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Svg>
);
export const IconChevron = () => (
  <Svg>
    <path d="m9 6 6 6-6 6" />
  </Svg>
);
export const IconCheck = () => (
  <Svg>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Svg>
);
export const IconChevronLeft = () => (
  <Svg>
    <path d="m15 6-6 6 6 6" />
  </Svg>
);
export const IconExternal = () => (
  <Svg>
    <path d="M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
  </Svg>
);
export const IconRefresh = () => (
  <Svg>
    <path d="M20 12a8 8 0 1 1-2.34-5.66" />
    <path d="M20 4v5h-5" />
  </Svg>
);
/**
 * The sheet read again: a sheet with the refresh arrow in its corner, so the head's action is not
 * the same glyph as Para lançar's bank Atualizar. Only the arrow turns while it reads.
 */
export const IconSheetRefresh = () => (
  <Svg>
    <path d="M10.5 20H5.5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v4.5" />
    <path d="M3.5 9h15M9 9v11" />
    <g className="turn">
      <path d="M21.5 16.5a4.5 4.5 0 1 1-1.32-3.18" />
      <path d="M21.5 11.7v2.6h-2.6" />
    </g>
  </Svg>
);
/** The sheet, still: what is being read, or what stays as it is. */
export const IconSheet = () => (
  <Svg>
    <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
    <path d="M4 9h16M4 14.5h16M10 3.5v17" />
  </Svg>
);
/** How much still fits, the target's rings: the login and Mia's first question. */
export const IconTarget = () => (
  <Svg>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="0.8" fill="currentColor" stroke="none" />
  </Svg>
);
/** The device's own unlock, for the access key. */
export const IconFingerprint = () => (
  <Svg>
    <path d="M12 11v3.5a6 6 0 0 1-1.2 3.6" />
    <path d="M8.5 9.5a3.5 3.5 0 0 1 7 0v4a10 10 0 0 1-.8 3.9" />
    <path d="M5.8 15.5A12 12 0 0 0 6 13V9.5a6 6 0 0 1 10.6-3.8" />
    <path d="M18 9v3.5a14 14 0 0 1-.5 3.8" />
  </Svg>
);
export const IconPlus = () => (
  <Svg>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
export const IconClose = () => (
  <Svg>
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
  </Svg>
);
export const IconReceipt = () => (
  <Svg>
    <path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2z" />
    <path d="M9 8.5h6M9 12.5h4" />
  </Svg>
);
export const IconRepeat = () => (
  <Svg>
    <path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3" />
    <path d="M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3" />
  </Svg>
);
export const IconEye = () => (
  <Svg>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
);
export const IconEyeOff = () => (
  <Svg>
    <path d="M10.6 5.6A9.8 9.8 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.6 6.6C3.9 8.3 2.5 12 2.5 12S6 18.5 12 18.5c1.9 0 3.5-.6 4.9-1.5" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
  </Svg>
);
export const IconAlert = () => (
  <Svg>
    <path d="M12 4 2.8 19.5h18.4z" />
    <path d="M12 10v4.5M12 17.2v.3" />
  </Svg>
);
export const IconTrendUp = () => (
  <Svg>
    <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />
  </Svg>
);
export const IconTrendDown = () => (
  <Svg>
    <path d="m3 7 6 6 4-4 8 8M15 17h6v-6" />
  </Svg>
);
/** Hoje's streak: a day marked on the calendar (Lucide calendar-check, ISC). */
export const IconStreak = () => (
  <Svg>
    <rect x="3.5" y="5" width="17" height="15" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4" />
  </Svg>
);
/** Dia de guardar: the piggy bank (Lucide piggy-bank, ISC). */
export const IconPiggy = () => (
  <Svg>
    <path d="M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1zM16 10h.01M2 8v1a2 2 0 0 0 2 2h1" />
  </Svg>
);
export const IconIncome = () => (
  <Svg>
    <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />
  </Svg>
);
export const IconPhone = () => (
  <Svg>
    <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
    <path d="M10.5 18.5h3" />
  </Svg>
);
export const IconLaptop = () => (
  <Svg>
    <rect x="4.5" y="5" width="15" height="10.5" rx="1.5" />
    <path d="M2.5 19h19" />
  </Svg>
);
/** A month's story, to be played: the play sign, filled. */
export const IconPlay = () => (
  <Svg>
    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
  </Svg>
);
/** From what the sheet holds to what it will hold. */
export const IconArrow = () => (
  <Svg>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Svg>
);
/** The rest of what can be done with an item. */
export const IconMore = () => (
  <Svg>
    <g fill="currentColor">
      <circle cx="5" cy="12" r="1.3" />
      <circle cx="12" cy="12" r="1.3" />
      <circle cx="19" cy="12" r="1.3" />
    </g>
  </Svg>
);
/** A bank that stopped being read. */
export const IconClock = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Svg>
);
export const IconShare = () => (
  <Svg>
    <path d="M12 3.5v11M7.5 8 12 3.5 16.5 8M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5" />
  </Svg>
);
/** Simular: a spark (Lucide loader, ISC). */
export const IconSpark = () => (
  <Svg>
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.9 2.9M15.5 15.5l2.9 2.9M5.6 18.4l2.9-2.9M15.5 8.5l2.9-2.9" />
  </Svg>
);
/** Simular's three questions: a purchase (Lucide shopping-bag, ISC), money in, a bill out. */
export const IconBag = () => (
  <Svg>
    <path d="M6 2.5 3.5 6v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2V6L18 2.5zM3.5 6h17M16 10a4 4 0 0 1-8 0" />
  </Svg>
);
/** Pontos Livelo (Lucide car, gift and diff, ISC): a ride, an exchange, a difference. */
export const IconCar = () => (
  <Svg>
    <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2M9 17h6" />
    <circle cx="7" cy="17" r="2" />
    <circle cx="17" cy="17" r="2" />
  </Svg>
);
export const IconGift = () => (
  <Svg>
    <rect x="3" y="8" width="18" height="4" rx="1" />
    <path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" />
  </Svg>
);
export const IconDiff = () => (
  <Svg>
    <path d="M12 4v10M7 9h10M7 19h10" />
  </Svg>
);
/** VR and VA (Lucide utensils and shopping-cart, ISC): a meal, the groceries. */
export const IconMeal = () => (
  <Svg>
    <path d="M3 2v7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2zM21 15v7" />
  </Svg>
);
export const IconCart = () => (
  <Svg>
    <circle cx="8" cy="21" r="1" />
    <circle cx="19" cy="21" r="1" />
    <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
  </Svg>
);
export const IconOutgo = () => (
  <Svg>
    <path d="M12 20V8M7 13l5-5 5 5M5 4h14" />
  </Svg>
);
/** Pix, as a neutral diamond: not the Banco Central's own mark. */
export const IconPix = () => (
  <Svg>
    <path d="M12 3.5 20.5 12 12 20.5 3.5 12z" />
    <path d="M8.5 9.5 12 13l3.5-3.5" />
  </Svg>
);
export const IconBell = () => (
  <Svg>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4" />
  </Svg>
);
export const IconLock = () => (
  <Svg>
    <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
  </Svg>
);
export const IconBank = () => (
  <Svg>
    <path d="M3.5 9.5 12 4.5l8.5 5zM6 12.5v4.5M10 12.5v4.5M14 12.5v4.5M18 12.5v4.5M4 20h16" />
  </Svg>
);
export const IconHelp = () => (
  <Svg>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M9.7 9.6a2.4 2.4 0 1 1 3.5 2.3c-.8.4-1.2.9-1.2 1.7M12 16.6v.1" />
  </Svg>
);
export const IconInfo = () => (
  <Svg>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5M12 7.9v.1" />
  </Svg>
);
export const IconLogout = () => (
  <Svg>
    <path d="M10 5.5h6.5a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10M13.5 12H4.5M7.5 8.8 4.3 12l3.2 3.2" />
  </Svg>
);
export const IconUnlink = () => (
  <Svg>
    <path d="m9.5 7 1.8-1.8a4 4 0 0 1 5.6 0l1.9 1.9a4 4 0 0 1 0 5.6L17 14.5M14.5 17l-1.8 1.8a4 4 0 0 1-5.6 0l-1.9-1.9a4 4 0 0 1 0-5.6L7 9.5M4.5 4.5l15 15" />
  </Svg>
);
export const IconBars = () => (
  <Svg>
    <path d="M5 19.5v-6M12 19.5v-15M19 19.5V10" />
  </Svg>
);
export const IconPause = () => (
  <Svg>
    <path d="M9 6.5v11M15 6.5v11" strokeWidth={3} />
  </Svg>
);
export const IconStop = () => (
  <Svg>
    <rect x="7.5" y="7.5" width="9" height="9" rx="2" fill="currentColor" stroke="none" />
  </Svg>
);
export const IconMic = () => (
  <Svg>
    <rect x="9" y="3.5" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />
  </Svg>
);
export const IconClip = () => (
  <Svg>
    <path d="m19.5 11.5-7.6 7.6a4.6 4.6 0 0 1-6.5-6.5l8-8a3.1 3.1 0 0 1 4.4 4.4l-7.9 7.9a1.6 1.6 0 0 1-2.2-2.2l7.1-7.2" />
  </Svg>
);
export const IconImage = () => (
  <Svg>
    <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
    <circle cx="9" cy="10" r="1.5" />
    <path d="m4.5 17 4.5-4 3 2.5 3.5-3.5 4.5 4.5" />
  </Svg>
);
export const IconCamera = () => (
  <Svg>
    <path d="M4.5 8h3l1.5-2.5h6L16.5 8h3a1 1 0 0 1 1 1v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V9a1 1 0 0 1 1-1z" />
    <circle cx="12" cy="13.25" r="3.25" />
  </Svg>
);
export const IconFile = () => (
  <Svg>
    <path d="M13.5 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8.5zM13.5 3.5v5h5M9 13h6M9 16.5h4" />
  </Svg>
);
export const IconTrash = () => (
  <Svg>
    <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.5h6.4a1.5 1.5 0 0 0 1.5-1.5l.8-12M10 11v5.5M14 11v5.5" />
  </Svg>
);
export const IconThumbUp = () => (
  <Svg>
    <path d="M7.5 10.5 11 3.5a2.2 2.2 0 0 1 2.2 2.6l-.7 3.4h5a2 2 0 0 1 2 2.4l-1.2 6a2 2 0 0 1-2 1.6H7.5zM7.5 10.5H4.5v9h3" />
  </Svg>
);
export const IconThumbDown = () => (
  <Svg>
    <path d="M16.5 13.5 13 20.5a2.2 2.2 0 0 1-2.2-2.6l.7-3.4h-5a2 2 0 0 1-2-2.4l1.2-6a2 2 0 0 1 2-1.6h8.8zM16.5 13.5h3v-9h-3" />
  </Svg>
);
/** The sheet: a table. */
export const IconTable = () => (
  <Svg>
    <rect x="4" y="4.5" width="16" height="15" rx="2.5" />
    <path d="M4 9.5h16M4 14.5h16M10 4.5v15" />
  </Svg>
);
export const IconCloud = () => (
  <Svg>
    <path d="M7.5 18.5a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6 1.2 3.4 3.4 0 0 1-.7 6.8z" />
  </Svg>
);
/** Conversas: a balloon with its lines. */
export const IconTalks = () => (
  <Svg>
    <path d="M6 4.5h12A2.5 2.5 0 0 1 20.5 7v7a2.5 2.5 0 0 1-2.5 2.5h-6.5L7 20v-3.5H6A2.5 2.5 0 0 1 3.5 14V7A2.5 2.5 0 0 1 6 4.5zM8 9h8M8 12.5h5" />
  </Svg>
);
