/*
 * Runs on Alelo's first page (AleloLogin.kt), a welcome with "ENTRAR" and "QUERO ME CADASTRAR": taps
 * ENTRAR as a finger would, which is what leads to the sign-in. It says nothing back.
 */
(() => {
  if (window.nekoEntrar) return;
  window.nekoEntrar = true;
  const end = Date.now() + 20_000;
  let mine = true;
  addEventListener('pointerdown', () => (mine = false), true);
  const look = () => {
    // The owner is tapping by hand, or the site is already at the cards.
    if (!mine || /^\/(home|extrato)/.test(location.pathname) || Date.now() > end) return;
    const button = [...document.querySelectorAll('button, a, [role=button]')].find(
      (e) => /^entrar$/i.test((e.innerText || '').trim()) && e.getClientRects().length > 0,
    );
    if (button) button.click();
    // Drawn before it works, the button takes the first tap for nothing: once more if the page stays.
    setTimeout(look, button ? 2_000 : 250);
  };
  look();
})();
