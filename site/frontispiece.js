// A new visitor starts anywhere in the gallery, then sees every chapter once per cycle.
export function nextArtwork(ids, previous, random = Math.random) {
  const index = ids.indexOf(previous);
  return ids[index < 0 ? Math.floor(random() * ids.length) : (index + 1) % ids.length];
}

function bindFrontispiece(figure, template) {
  const fallback = figure.cloneNode(true);
  const choices = new Map([fallback, ...template.content.children].map(node => [node.dataset.artwork, node]));
  const ids = [...choices.keys()];
  const key = 'presocratic.frontispiece';
  let previous;
  function show(node) {
    const next = node.cloneNode(true);
    const focusIndex = [...figure.querySelectorAll('a')].indexOf(document.activeElement);
    const image = next.querySelector('img');
    image.loading = 'eager';
    if (node !== fallback) image.addEventListener('error', () => {
      if (next.isConnected) show(fallback);
    }, {once: true});
    figure.replaceWith(next);
    figure = next;
    if (focusIndex >= 0) next.querySelectorAll('a')[focusIndex].focus({preventScroll: true});
  }
  function advance() {
    let last = previous;
    try { last = localStorage.getItem(key) || previous; } catch { /* Storage is optional. */ }
    const selected = nextArtwork(ids, last);
    show(choices.get(selected));
    previous = selected;
    try { localStorage.setItem(key, selected); } catch { /* Keep the last visit in memory. */ }
  }
  advance();
  window.addEventListener('pageshow', event => { if (event.persisted) advance(); });
}

if (typeof document !== 'undefined') {
  const gallery = document.getElementById('frontispiece-options');
  if (gallery) bindFrontispiece(gallery.previousElementSibling, gallery);
}

export const escapeArt = text => String(text).replace(/[&<>"']/g, ch =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]);

export function chapterArtwork(art, creditHref) {
  const e = escapeArt;
  const position = art.focus ? ` style="object-position:${e(art.focus)}"` : '';
  return `<figure class="author-art" data-artwork="${e(art.id)}"><a href="${e(art.image)}" target="_blank" rel="noopener noreferrer" aria-label="View ${e(art.title)}, larger image (opens in a new tab)"><img src="${e(art.thumbnail)}" width="${art.width}" height="${art.height}" alt="${e(art.alt)}" decoding="async"${position}></a><figcaption><span>${e(art.featureCredit || art.artist + ' · ' + art.date)}</span><a href="${e(creditHref)}">Artwork &amp; source</a></figcaption></figure>`;
}
