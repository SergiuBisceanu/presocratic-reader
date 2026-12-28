// Apply the stored scheme before rendering. New readers follow their device.
window.applyReaderTheme = function (preference) {
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = ['night', 'paper'].includes(preference) ? preference : systemDark ? 'night' : 'paper';
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]').content = theme === 'night' ? '#14181e' : '#e4e7ea';
  const toggle = document.querySelector('.masthead [data-action=theme]');
  if (toggle) {
    toggle.setAttribute('aria-label', theme === 'night' ? 'Switch to light theme' : 'Switch to dark theme');
    toggle.innerHTML = theme === 'night'
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 13A8.6 8.6 0 0 1 11 3.5 8.6 8.6 0 1 0 20.5 13Z"/></svg>';
  }
  return theme;
};

// The poem and papyri use the same preferences without loading the chapter router.
function savedAppearance() {
  try {
    const prefs = JSON.parse(localStorage.getItem('presocratic.preferences'));
    if (prefs && typeof prefs === 'object' && !Array.isArray(prefs)) return prefs;
  } catch {}
  return {};
}
window.applyReaderTheme(savedAppearance().theme);

document.addEventListener('DOMContentLoaded', () => {
  if (!document.body.matches('.poem-page,.papyrus-page')) return;
  const nav = document.querySelector('.masthead nav');
  nav.insertAdjacentHTML('beforeend', `<div class="text-controls">
    <button data-action="smaller" aria-label="Decrease text size">A−</button>
    <button data-action="larger" aria-label="Increase text size">A+</button>
    <button class="icon" data-action="theme" aria-label="Change color theme"></button>
  </div>`);
  const controls = nav.querySelector('.text-controls');
  let size, preference;
  function render() {
    window.applyReaderTheme(preference);
    document.documentElement.style.setProperty('--reading-scale',size / 22);
    controls.querySelector('[data-action=smaller]').disabled = size <= 17;
    controls.querySelector('[data-action=larger]').disabled = size >= 32;
  }
  function restore() {
    const prefs = savedAppearance();
    preference = prefs.theme;
    size = Number.isFinite(prefs.size) ? Math.min(32,Math.max(17,prefs.size)) : 22;
    if ((prefs.typographyVersion || 0) < 3 && [18,20,23].includes(size)) size = 22;
    render();
  }
  restore();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',render);
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
  window.addEventListener('storage', event => {
    if (!event.key || event.key === 'presocratic.preferences') restore();
  });
  controls.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.action === 'theme') {
      preference = document.documentElement.dataset.theme === 'night' ? 'paper' : 'night';
      render();
    } else {
      const top = document.querySelector('.masthead').getBoundingClientRect().bottom;
      const line = [...document.querySelectorAll('.papyrus-line,.poem-passage p')].find(el => {
        const box = el.getBoundingClientRect();
        return box.bottom > top && box.top < innerHeight;
      });
      const y = line?.getBoundingClientRect().top;
      size += button.dataset.action === 'larger' ? 1 : -1;
      render();
      if (line && scrollY > 0) window.scrollBy({top:line.getBoundingClientRect().top-y,behavior:'instant'});
    }
    try {
      const prefs = {...savedAppearance(),size,theme:preference,typographyVersion:3};
      localStorage.setItem('presocratic.preferences', JSON.stringify(prefs));
    } catch {} // Controls remain usable without persistent storage.
  });
});
