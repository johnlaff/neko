/*
 * Runs on Alelo's own site, where the owner has just signed in (AleloLogin.kt): goes over the cards as
 * a finger would, opening each statement and asking for the longest one, and leaves in `window.neko`
 * the words of each, for data/Alelo.kt to read. It looks only at what the page shows, and at when the
 * site was given the movements it asked for: no field, no cookie, nothing of what was answered. When
 * it stops half way, `window.neko.where` says at what: only counts and answers' codes, which the owner
 * can copy (AleloVisit.details).
 */
(() => {
  if (window.neko) return;
  const neko = { cards: [], done: false, where: 'cards' };
  window.neko = neko;

  const DAY = /^\d\d\/\d\d\/\d{4}$/;
  const MONEY = /R\$\s*[\d.]+,\d\d$/;
  const NEXT = /^pr[oó]ximo benef[ií]cio$/i;
  const STATEMENT = /^extrato$/i;
  const ENTER = /^entrar$/i;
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
    const at = said.findIndex((l) => NEXT.test(l));
    return at < 0 || !said.slice(0, at).some((l) => MONEY.test(l)) ? '' : said.join('\n');
  };
  /** How many movements are on screen: every day after the next benefit's, which may be one too. */
  const count = () => {
    const all = lines();
    return all.slice(all.findLastIndex((l) => NEXT.test(l)) + 2).filter((l) => DAY.test(l)).length;
  };

  /** The site's requests for a card's movements: when it asked, and the code of the answer. */
  const asks = [];
  new PerformanceObserver((list) => {
    for (const { name, startTime, responseStatus } of list.getEntries())
      if (/\/cards\/[^/]+\/transactions([?#]|$)/i.test(name)) asks.push({ at: startTime, code: responseStatus });
  }).observe({ type: 'resource' });
  /**
   * Waits for the movements the site asks for from [since] on. Only their answer says that they came: a
   * page still waiting, or whose request failed, shows a shorter list as if it were the whole one. If
   * the browser never tells of an answer, [drawn] says whether the page itself shows that they came.
   * Either way the site takes this sign-in, which `window.neko.served` tells the app.
   */
  const movements = async (since, drawn) => {
    const heard = () => asks.filter(({ at }) => at >= since);
    const given = () => heard().some(({ code }) => code >= 200 && code < 400);
    // Where one answer was not heard the others will not be either, and the visit has an end.
    if (!(await until(given, neko.deaf ? 5_000 : 20_000))) {
      if (heard().length || !drawn()) throw new Error('no answer');
      neko.deaf = true;
    }
    neko.served = true;
    await settled();
  };

  /** The longest period the site offers: `Últimos 4 meses`, today. */
  const longest = async () => {
    const months = (o) => (/m[eê]s/i.test(o.text) ? Number(o.text.match(/\d+/)?.[0] ?? 1) : 0);
    const list = [...document.querySelectorAll('select')].find((s) => [...s.options].some(months));
    if (!list) throw new Error('no period');
    const best = [...list.options].reduce((a, b) => (months(b) > months(a) ? b : a));
    if (list.value === best.value) return;
    const now = performance.now();
    const before = count();
    // Past the page's own copy of the value, or it takes the choice for the one it already had.
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(list, best.value);
    list.dispatchEvent(new Event('change', { bubbles: true }));
    await movements(now, () => before > 0 && count() > before);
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

  /** The number of the card whose statement is on screen. */
  const number = () => statement().split('\n')[0];
  /** Back from the sign-in, the site can stay on its welcome: signed in, its button leads to the cards. */
  const enter = async () => {
    if (await until(() => location.pathname !== '/', 10_000)) return;
    saying(ENTER)[0]?.click();
  };

  const visit = async () => {
    enter();
    if (!(await until(() => saying(STATEMENT).length, 30_000))) throw new Error('no cards');
    await settled();
    const cards = saying(STATEMENT).length;
    const seen = new Set();
    for (let i = 0; i < cards; i++) {
      neko.where = `card ${i + 1} of ${cards}`;
      const button = await until(() => saying(STATEMENT)[i], 15_000);
      if (!button) throw new Error('no card');
      const now = performance.now();
      button.click();
      // The page may still show the card before it. The cards are taken by their order: in another one,
      // a card would be read twice, and one missed.
      if (!(await until(() => location.pathname.startsWith('/extrato') && number() && !seen.has(number()), 20_000)))
        throw new Error(number() ? 'same card' : 'no statement');
      seen.add(number());
      await movements(now, () => count() > 0);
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
      const codes = asks.map(({ code }) => code).join(' ');
      neko.where += `, movements ${count()}, answers ${codes || 'none'}, buttons ${saying(STATEMENT).length}, page /${location.pathname.split('/')[1]}`;
    })
    .finally(() => {
      neko.done = true;
    });
})();
