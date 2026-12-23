/*
 * Runs on Alelo's own site, where the owner has just signed in (AleloLogin.kt): goes over the cards as
 * a finger would, opening each statement and asking for the longest one, and leaves in `window.neko`
 * the words of each, for data/Alelo.kt to read. It looks only at what the page shows, and at when the
 * site has heard back of the movements it asked for: no field, no cookie, no answer of the site.
 */
(() => {
  if (window.neko) return;
  const neko = { cards: [], done: false };
  window.neko = neko;

  const DAY = /^\d\d\/\d\d\/\d{4}$/;
  const MONEY = /R\$\s*[\d.]+,\d\d$/;
  const STATEMENT = /^extrato$/i;
  const MORE = /^(ver|mostrar|carregar|exibir) mais( transações| lançamentos)?$/i;

  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const until = async (asked, ms) => {
    for (const end = Date.now() + ms; Date.now() < end; await wait(250)) {
      const said = asked();
      if (said) return said;
    }
    return null;
  };
  /** The page fills in pieces: it is done once it says the same for a while. */
  const settled = async () => {
    let last = '';
    let same = 0;
    await until(() => {
      const now = document.body.innerText;
      same = now === last ? same + 1 : 0;
      last = now;
      return same === 6;
    }, 20_000);
  };
  const shown = (e) => e.getClientRects().length > 0;
  /** What is on screen with exactly these words, the innermost of each, in the page's order. */
  const saying = (words) => {
    const all = [...document.querySelectorAll('button, a, [role=button], span, p, div, li')].filter(
      (e) => words.test((e.innerText || '').trim()) && shown(e),
    );
    return all.filter((e) => !all.some((inner) => inner !== e && e.contains(inner)));
  };
  const lines = () => document.body.innerText.split('\n').map((l) => l.trim()).filter(Boolean);

  /** The statement on screen, from the card's number to the site's footer; empty before its balance. */
  const statement = () => {
    const all = lines();
    const from = all.findIndex((l) => /[•*]{4}\s*\d{4}$/.test(l));
    if (from < 0) return '';
    const to = all.findIndex((l, i) => i > from && /^central de atendimento$/i.test(l));
    const said = all.slice(from, to < 0 ? undefined : to);
    const at = said.findIndex((l) => /^pr[oó]ximo benef[ií]cio$/i.test(l));
    return at < 0 || !said.slice(0, at).some((l) => MONEY.test(l)) ? '' : said.join('\n');
  };
  const count = () => lines().filter((l) => DAY.test(l)).length;

  /** When the site asked for a card's movements, of the times it heard back; an error brings none. */
  const asks = [];
  const answered = (e) => {
    const asked = new URL(e.name);
    if (!/\/cards\/[^/]+\/transactions$/i.test(asked.pathname)) return false;
    // An older WebView does not say how it went. Another host may keep that to itself, and then it says
    // 0, as a connection that dropped does.
    const how = e.responseStatus ?? 200;
    return (how >= 200 && how < 400) || (how === 0 && asked.origin !== location.origin);
  };
  new PerformanceObserver((list) => {
    asks.push(...list.getEntries().filter(answered).map((e) => e.startTime));
  }).observe({ type: 'resource' });
  /** Heard back of what was asked from [then] on: an answer to an earlier question is not this one's. */
  const heard = (then) => asks.some((at) => at >= then);

  /** The longest period the site offers: `Últimos 4 meses`, today. */
  const longest = async () => {
    const months = (o) => (/m[eê]s/i.test(o.text) ? Number(o.text.match(/\d+/)?.[0] ?? 1) : 0);
    const list = [...document.querySelectorAll('select')].find((s) => [...s.options].some(months));
    if (!list) throw new Error('no period');
    const best = [...list.options].reduce((a, b) => (months(b) > months(a) ? b : a));
    if (list.value === best.value) return;
    const [before, now] = [count(), performance.now()];
    // Past the page's own copy of the value, or it takes the choice for the one it already had.
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(list, best.value);
    list.dispatchEvent(new Event('change', { bubbles: true }));
    // Either the movements asked for came, or there are more of them than the short period had: a page
    // still waiting, or one that took no notice, has only those, and would pass for the whole list.
    if (!(await until(() => heard(now) || count() > before, 20_000))) throw new Error('no answer');
    await settled();
  };

  /** The button under the last movement, while the site holds some back. */
  const more = () => {
    const last = saying(DAY).at(-1);
    return last && saying(MORE).find((e) => last.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
  };
  const wholeList = async () => {
    // The button can go while the page draws what it brought: it is gone when it stays so. After a
    // page as full as the first there may well be another, and the wait is longer.
    const full = count();
    for (let button = more(); button; button = await until(more, count() % full ? 1_500 : 6_000)) {
      const before = count();
      button.click();
      if (!(await until(() => count() > before, 10_000))) throw new Error('no more');
    }
  };

  const visit = async () => {
    if (!(await until(() => saying(STATEMENT).length, 30_000))) throw new Error('no cards');
    await settled();
    const cards = saying(STATEMENT).length;
    const seen = new Set();
    for (let i = 0; i < cards; i++) {
      const button = await until(() => saying(STATEMENT)[i], 15_000);
      if (!button) throw new Error('no card');
      const now = performance.now();
      button.click();
      if (!(await until(() => location.pathname.startsWith('/extrato') && statement(), 20_000))) throw new Error('no statement');
      // The cards are taken by their order: in another one, a card would be read twice, and one missed.
      const card = `${location.pathname} ${statement().split('\n')[0]}`;
      if (seen.has(card)) throw new Error('same card');
      seen.add(card);
      if (!(await until(() => heard(now) || count() > 0, 20_000))) throw new Error('no movements');
      await settled();
      await longest();
      await wholeList();
      neko.cards.push(statement());
      history.back();
      if (!(await until(() => location.pathname.startsWith('/home') && saying(STATEMENT).length === cards, 15_000)))
        throw new Error('no way back');
    }
  };
  visit()
    .catch((e) => {
      neko.failed = e.message;
    })
    .finally(() => {
      neko.done = true;
    });
})();
