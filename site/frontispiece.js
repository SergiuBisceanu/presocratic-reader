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
  const bar = template.nextElementSibling;
  let previous;
  function show(node, announce = false) {
    const next = node.cloneNode(true);
    const focusIndex = [...figure.querySelectorAll('a')].indexOf(document.activeElement);
    const image = next.querySelector('img');
    image.loading = 'eager';
    if (node !== fallback) image.addEventListener('error', () => {
      if (next.isConnected) show(fallback, true);
    }, {once: true});
    figure.replaceWith(next);
    figure = next;
    if (focusIndex >= 0) next.querySelectorAll('a')[focusIndex].focus({preventScroll: true});
    previous = node.dataset.artwork;
    try { localStorage.setItem(key, previous); } catch { /* Keep it in memory. */ }
    const position = String(ids.indexOf(previous) + 1).padStart(2, '0') + ' / ' + ids.length;
    bar.querySelector('.gallery-index').textContent = position;
    if (announce) bar.querySelector('[role=status]').textContent = position + ' · ' + image.alt;
  }
  function advance() {
    let last = previous;
    try { last = localStorage.getItem(key) || previous; } catch { /* Storage is optional. */ }
    const selected = nextArtwork(ids, last);
    show(choices.get(selected));
  }
  configureMotion(bar.querySelector('.motion-control'));
  for (const button of bar.querySelectorAll('[data-art-step]')) {
    button.addEventListener('click', () => {
      const step = Number(button.dataset.artStep);
      show(choices.get(ids[(ids.indexOf(previous) + step + ids.length) % ids.length]), true);
    });
  }
  bar.querySelector('[data-expand-art]').addEventListener('click', () => {
    openArtwork(previous, id => show(choices.get(id)));
  });
  bar.hidden = false;
  advance();
  window.addEventListener('pageshow', event => { if (event.persisted) advance(); });
}

if (typeof document !== 'undefined') {
  const gallery = document.getElementById('frontispiece-options');
  if (gallery) bindFrontispiece(gallery.previousElementSibling, gallery);
  bindChapterArt();
}

export const escapeArt = text => String(text).replace(/[&<>"']/g, ch =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]);

export function chapterArtwork(art, creditHref) {
  const e = escapeArt;
  const position = art.focus ? ` style="object-position:${e(art.focus)}"` : '';
  return `<figure class="author-art" data-artwork="${e(art.id)}"><a href="${e(art.image)}" target="_blank" rel="noopener noreferrer" aria-label="View ${e(art.title)}, larger image (opens in a new tab)"><img src="${e(art.thumbnail)}" width="${art.width}" height="${art.height}" alt="${e(art.alt)}" decoding="async"${position}></a><figcaption><span>${e(art.featureCredit || art.artist + ' · ' + art.date)}</span><a href="${e(creditHref)}">Artwork &amp; source</a></figcaption></figure>`;
}

function configureMotion(button) {
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'presocratic.motion';
  const gallery = button.closest('.home-gallery');
  let choice;
  try { choice = localStorage.getItem(key); } catch { /* Optional preference */ }
  function update() {
    const play = choice ? choice === 'play' : !preference.matches;
    gallery.classList.toggle('in-motion', play);
    const label = play ? 'Pause background motion' : 'Play background motion';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${play ? 'M9 6v12m6-12v12' : 'M8 5l10 7-10 7Z'}"/></svg>`;
  }
  update();
  button.addEventListener('click', () => {
    choice = gallery.classList.contains('in-motion') ? 'pause' : 'play';
    try { localStorage.setItem(key, choice); } catch { /* Keep it for this page */ }
    update();
  });
  preference.addEventListener('change', () => {
    if (preference.matches) choice = 'pause';
    update();
  });
}

export function bindChapterArt() {
  const link = document.querySelector('.author-art > a');
  if (!link || link.hasAttribute('aria-haspopup')) return;
  link.setAttribute('aria-haspopup', 'dialog');
  link.setAttribute('aria-label', 'View artwork · ' + link.querySelector('img').alt);
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    openArtwork(link.parentElement.dataset.artwork);
  });
}

let catalogue;
function artworkData() {
  return catalogue ??= fetch(new URL('./data/artworks.json', import.meta.url)).then(async response => {
    if (!response.ok) throw new Error('Artwork catalogue unavailable');
    return (await response.json()).artworks;
  }).catch(error => { catalogue = null; throw error; });
}

// Load only the requested full-size image. Chapter thumbnails remain ordinary
// links without JavaScript and on modified clicks.
async function openArtwork(id, sync) {
  const dialog = document.createElement('dialog');
  dialog.className = 'art-view';
  dialog.setAttribute('aria-label', 'Artwork viewer');
  dialog.innerHTML = `<div class="art-bar">
    <button type="button" data-prev aria-label="Previous artwork" disabled>←</button>
    <span role="status">Opening…</span>
    <button type="button" data-next aria-label="Next artwork" disabled>→</button>
    <button type="button" data-dismiss aria-label="Close artwork" autofocus>×</button>
  </div><div class="art-content"></div>`;
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const content = find('.art-content');
  const status = find('[role=status]');
  dialog.addEventListener('close', () => dialog.remove(), {once: true});
  find('[data-dismiss]').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.showModal();
  const e = escapeArt;
  try {
    const artworks = await artworkData();
    if (!dialog.open) return;
    let at = artworks.findIndex(item => item.id === id);
    function paint(step) {
      at = (at + artworks.length + step) % artworks.length;
      const art = artworks[at];
      const chapter = new URL('./read/' + art.slug + '/', import.meta.url);
      const credit = new URL('./attribution/#art-' + art.id, import.meta.url);
      status.textContent = (at + 1) + ' / ' + artworks.length + ' · ' + art.subject;
      content.innerHTML = `<div class="art-stage"><img src="${e(art.image)}" alt="${e(art.alt)}"></div>
        <div class="art-label">
          <h2>${e(art.title)}</h2>
          <p>${e(art.artist)} · ${e(art.date)}</p>
          <p>${e(art.description)}</p>
          <p class="art-place">${e([art.medium, art.museum].filter(Boolean).join(' · '))}</p>
          <div class="art-links">
            <a href="${e(chapter.href)}">Read ${e(art.subject)} →</a>
            <a href="${e(art.image)}" target="_blank" rel="noopener noreferrer">Full size ↗</a>
            <a href="${e(credit.href)}">Source &amp; rights</a>
          </div>
        </div>`;
      find('img').onerror = event => {
        event.target.replaceWith('Image unavailable. ' + art.alt);
      };
      content.scrollTop = 0;
      if (step) sync?.(art.id);
    }
    paint(0);
    for (const [selector, n] of [['[data-prev]', -1], ['[data-next]', 1]]) {
      const button = find(selector);
      button.disabled = false;
      button.onclick = () => paint(n);
    }
    dialog.addEventListener('keydown', event => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
        event.preventDefault();
        paint(event.key === 'ArrowLeft' ? -1 : 1);
      }
    });
  } catch {
    status.textContent = 'Could not load the gallery';
    content.innerHTML = `<a class="art-label" href="${e(new URL('./attribution/#art-' + id, import.meta.url).href)}">View artwork credits →</a>`;
  }
}
