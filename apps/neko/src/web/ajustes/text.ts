/** `Cartão Nubank`, and a card the sheet already calls "Cartão …" as it is. */
export const cardText = (name: string) => (/^cart[aã]o\b/i.test(name) ? name : `Cartão ${name}`);
