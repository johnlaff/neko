/*
 * Runs on Alelo's first page (AleloLogin.kt), a welcome with "ENTRAR" and "QUERO ME CADASTRAR": taps
 * ENTRAR as a finger would, which is what leads to the sign-in. It says nothing back.
 */
(() => {
  if (window.nekoEntrar) return;
  window.nekoEntrar = true;
  const end = Date.now() + 20_000;
  const look = () => {
    const button = [...document.querySelectorAll('button, a, [role=button]')].find(
      (e) => /^entrar$/i.test((e.innerText || '').trim()) && e.getClientRects().length > 0,
    );
    if (button) button.click();
    // Drawn before it works, the button takes the first tap for nothing: once more if the page stays.
    if (Date.now() < end) setTimeout(look, button ? 2_000 : 250);
  };
  look();
})();
