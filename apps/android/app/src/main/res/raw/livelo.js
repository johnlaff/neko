/*
 * Runs on Livelo's own statement, where the owner has just signed in (LiveloLogin.kt): taps "Ver
 * detalhes" under "Pontos a expirar", as a finger would, and says the days of the list it opens, one a
 * line, for data/Livelo.kt to read. The card hands that list, whole, to the part of the page that shows
 * it a page at a time, and it is heard there: on the page itself, Livelo's "next" goes from the second
 * page back to the first (December 2026).
 */
(() => {
  const card = document.getElementById('pointsDetailsTitletrue');
  let days = '';
  const heard = (e) => {
    days = e.detail.map((day) => `${day.expirationDate} - ${day.amount}`).join('\n');
  };
  document.addEventListener('TO_EXPIRE', heard);
  card?.parentElement.parentElement.querySelector('button')?.click();
  document.removeEventListener('TO_EXPIRE', heard);
  return days;
})()
