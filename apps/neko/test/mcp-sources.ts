import { cents } from "@neko/engine";
import { type ProjectionResponse, UserSettings } from "../src/shared/types.ts";
import type { ScreenSources } from "../src/worker/mcp-screens.ts";

/** What Mia's screens read besides the projection, invented, for the tests of her tools. */
export const screenSources = (
  data: ProjectionResponse,
  settings: Partial<UserSettings> = {},
): ScreenSources => ({
  load: async () => ({ data, settings: UserSettings.parse(settings) }),
  withNews: async (d) => d,
  history: async () => ({
    points: [
      { at: "2026-10-01T09:00:00.000Z", today: "2026-10-01", monthEndProjected: cents(1_000_00) },
      { at: "2026-10-05T09:00:00.000Z", today: "2026-10-05", monthEndProjected: cents(1_250_00) },
    ],
    delta: cents(250_00),
  }),
  banks: async () => ({
    configured: true,
    cards: [
      { accountId: "acc-card", cardNumber: null, card: "Cartão Azul" },
      { accountId: "acc-card", cardNumber: "4321", card: "Cartão Azul Bia" },
    ],
    items: [
      {
        itemId: "item-secret",
        label: "Banco Azul",
        syncedAt: "2026-10-05T11:20:00.000Z",
        error: "Pluggy /items/item-secret: 500",
        accounts: [
          {
            id: "acc-check",
            name: "Conta corrente",
            card: false,
            last4: "0001",
            balance: cents(2_345_67),
            cardNumbers: [],
            use: "corrente",
          },
          {
            id: "acc-card",
            name: "Azul Platinum",
            card: true,
            last4: "1234",
            balance: cents(900_00),
            cardNumbers: ["1234", "4321"],
            use: null,
          },
        ],
      },
    ],
  }),
  messages: async () => ({
    morning: null,
    evening: { title: "Lançar o dia", body: "Faltam 2 itens", url: "/", tag: "evening" },
    eveningHour: 21,
    notices: [
      {
        id: "teto-75:2026-10-04",
        title: "75% do teto",
        body: "Ainda cabem R$ 812,34",
        url: "/",
        tag: "ceiling",
      },
    ],
  }),
  usage: async () => ({
    window: 30,
    days: 12,
    android: 11,
    web: 3,
    screens: [{ event: "hoje", label: "Hoje", count: 40 }],
    taps: [],
    notices: [],
  }),
  talks: async () => ({
    conversas: [
      {
        id: "sesn_1",
        titulo: "Fone em 3x",
        linha: "Cabe: sobram R$ 99,99.",
        em: "2026-10-04T12:00:00.000Z",
        tipo: null,
        tom: null,
      },
    ],
    antigas: 0,
  }),
});
