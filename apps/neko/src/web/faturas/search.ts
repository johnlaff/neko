// Kept apart from the screen, so the router reads Faturas' address without loading the screen.

/**
 * What Faturas shows: the month (`m`), and a page over it: a card's bill, a person, every parcel
 * (`parcelas`, with `cartao` when opened from that card's bill), the subscriptions or their review,
 * Livelo's points, or the VR and VA of Alelo.
 */
export interface FaturasSearch {
  m?: string;
  cartao?: string;
  pessoa?: string;
  assinaturas?: boolean;
  revisar?: boolean;
  parcelas?: boolean;
  pontos?: boolean;
  alelo?: boolean;
}

export const faturasSearch = (s: Record<string, unknown>): FaturasSearch => {
  const text = (v: unknown) =>
    typeof v === "string" && v.length > 0 && v.length <= 80 ? v : undefined;
  const out: FaturasSearch = {};
  if (typeof s.m === "string" && /^\d{4}-\d{2}$/.test(s.m)) out.m = s.m;
  const cartao = text(s.cartao);
  if (cartao) out.cartao = cartao;
  const pessoa = text(s.pessoa);
  if (pessoa) out.pessoa = pessoa;
  if (s.assinaturas === true || s.assinaturas === "true") out.assinaturas = true;
  if (s.revisar === true || s.revisar === "true") out.revisar = true;
  if (s.parcelas === true || s.parcelas === "true") out.parcelas = true;
  if (s.pontos === true || s.pontos === "true") out.pontos = true;
  if (s.alelo === true || s.alelo === "true") out.alelo = true;
  return out;
};

/** Whether a page is open over the month's bills: it draws its own head, with the way back. */
export const faturasPage = (s: FaturasSearch): boolean =>
  Boolean(s.cartao || s.pessoa || s.revisar || s.parcelas || s.assinaturas || s.pontos || s.alelo);
