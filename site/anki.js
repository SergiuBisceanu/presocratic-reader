// Basic notes in Anki's UTF-8 text import format (Anki 2.1.54+).
// https://docs.ankiweb.net/importing/text-files.html#file-headers
const headers = ['#separator:Tab', '#html:true', '#notetype:Basic', '#columns:Front\tBack'];
const present = value => typeof value === 'string' && !!value.trim();

export function canExportAnki(card) {
  const {fit, anchor} = card || {};
  if (!card?.ready || card.uncertain || card.caution || !fit || fit.caution) return false;
  if (![card.form, anchor?.id, card.source?.title, fit.headword, fit.parse, fit.reason].every(present)) return false;
  if (!Number.isSafeInteger(anchor.index) || anchor.index < 0) return false;
  // Only an occurrence-specific note, never fallback senses or a guessed parse.
  // Middle/passive is a single Greek inflectional category.
  if (/[/?]|\b(or|uncertain|ambiguous)\b/i.test(fit.parse.replace('middle/passive',''))) return false;
  return fit.index === anchor.index && fit.words?.[anchor.index] === card.form.normalize('NFC');
}

// Keep one physical line per note. The printed context can come from saved
// vocabulary, so escape both HTML and Anki directives like [sound:...].
const escapeText = text => text.normalize('NFC').replace(/[\s\u0000]+/gu,' ').replace(/[&<>"'\[]/g,
  ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;', '[':'&#91;'})[ch]);

function row({form, printed, source, anchor, contextBefore, contextAfter, fit, glosses}) {
  // Anki compares first fields after removing markup. A visible word number
  // keeps two occurrences distinct even if their snippets are identical.
  const front = '<div lang="grc">' + escapeText(contextBefore || '') +
    '<b>' + escapeText(printed || form) + '</b>' + escapeText(contextAfter || '') +
    '</div><small>' + escapeText(source.title) + ' · word ' + (anchor.index + 1) + '</small>';
  const back = ['<b lang="grc">' + escapeText(fit.headword) + '</b>', escapeText(fit.parse),
    '<small>AI note</small> · ' + escapeText(fit.reason)];
  const meanings = (glosses || []).filter(value => present(value) && value.length <= 120).slice(0,3);
  if (meanings.length) back.push(meanings.map(escapeText).join(' · ') +
    ' <small>(LSJ selections via Perseus · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>)</small>');
  return front + '\t' + back.join('<br>');
}

export function ankiExport(cards) {
  const notes = new Map();
  for (const card of cards) {
    if (!canExportAnki(card)) continue;
    notes.set(card.anchor.id + ':' + card.anchor.index, row(card));
  }
  const text = notes.size ? [...headers,...notes.values()].join('\n') + '\n' : '';
  return {text, count:notes.size};
}

export function downloadAnki(cards) {
  const {text, count} = ankiExport(cards);
  if (!count) return 0;
  const link = document.createElement('a');
  link.download = 'presocratic-greek.txt';
  link.href = URL.createObjectURL(new Blob([text], {type:'text/plain;charset=utf-8'}));
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return count;
}
