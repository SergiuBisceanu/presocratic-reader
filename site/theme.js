// Apply the stored scheme before rendering. New readers follow their device.
window.applyReaderTheme = function (preference) {
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = ['night', 'paper'].includes(preference) ? preference : systemDark ? 'night' : 'paper';
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]').content = theme === 'night' ? '#14181e' : '#e4e7ea';
  return theme;
};

{
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem('presocratic.preferences'))?.theme;
  } catch {
    // The device preference also works when storage is unavailable.
  }
  window.applyReaderTheme(saved);
}
