"""Build the chronological reading mode from the same parallel texts as the chapters."""
from html import escape
import json
from pathlib import Path
import re

SITE = Path(__file__).resolve().parents[1] / 'site'
# Contemporary writers overlap. Within one voice the sequence is argumentative.
STOPS = [
    (21, 'Late 6th c. BCE', [23, 24, 25, 26]),
    (22, 'c. 500 BCE', [10, 50, 8, 51, 57, 59, 60, 62, 67, 103, 90, 2, 89, 114, 41, 32]),
    (23, 'Early 5th c. BCE · disputed', [2]),
    (28, 'Early 5th c. BCE', [8]),
    (29, 'Mid-5th c. BCE', [1, 2, 3]),
    (30, 'Mid-5th c. BCE', [5, 6, 7, 8, 9]),
    (31, 'Mid-5th c. BCE', [17, 20, 23, 26, 27, 28, 29, 35, 134]),
    (59, 'Mid-5th c. BCE', [1, 4, 6, 8, 11, 12]),
    (36, '5th c. BCE · disputed', [1]),
    (64, 'Late 5th c. BCE', [2, 5]),
    (44, 'Late 5th c. BCE', [1, 2, 4, 5, 6, 7, 17]),
    (82, 'Late 5th c. BCE · Sextus’ account', [3]),
    (68, 'c. 400 BCE · attributed', [124, '302a']),
    (58, 'Table in Aristotle · 4th c. BCE', [5]),
    (44, 'Disputed · date uncertain', [8, 10, 11, 20]),
    (58, 'Alexander Polyhistor · 1st c. BCE', ['1a']),
]


def early_ids():
    return [f'{dk}-B-{n}' for dk, _, numbers in STOPS for n in numbers]


def heading(name, date, first, link=''):
    name = escape(name)
    if link:
        name = f'<a href="{link}" title="Open the full chapter">{name}</a>'
    title = f'<h2>{name}</h2>' if first else f'<span class="thread-voice">{name}</span>'
    return f'<header class="thread-heading">{title}<span class="thread-date">{escape(date)}</span></header>'


def early_card(page, address, key, title):
    # The export runs this a second time after promoting preferred translations.
    # Standalone chapters retain the complete alternative editions and notes.
    card = re.search(r'<article [^<>]*id="' + key + r'"[^<>]*>.*?</article>', page, re.S)[0]
    opening, rest = card.split('>', 1)
    text = rest.split('<details class="transmission"', 1)[0]
    text = re.sub(r'<p class="available-translations".*?</p>', '', text, flags=re.S)
    text = text.replace('href="#', f'href="{address}#')
    if 'class="parallel-text"' not in text or 'class="translation-text"' not in text:
        raise ValueError(f'No parallel reading for {key}')
    return (opening + '>' + title + text + f'<a class="text-link thread-static" href="{address}#{key}">'
            'All translations and sources →</a></article>')


def later_card(row, first):
    key, label = row['id'], escape(row['short'])
    title = heading(row['name'], row['date'], first)
    def lines(text):
        return escape(text).replace(' …', '&nbsp;…').replace('… ', '…&nbsp;').replace('\n', '<br>')

    def translation(text):
        # Match the reader's initial capital after a lacuna, leaving the edition intact.
        return lines(re.sub(r'^([\s.…«»“”‘’"\'¿¡()\[\]⟨⟩—–<>]*)([a-z])',
                            lambda m: m[1] + m[2].upper(), text))

    greek = lines(row['original'])
    versions = row.get('humans', []) + [dict(key='ai', translator='AI translation', text=row['english'])]
    first, *others = versions
    option = f'en-{first["key"]}-{key}'
    english = translation(first['text'])

    def credit(h):
        if h['key'] == 'ai':
            return 'AI translation · from Greek'
        if not re.fullmatch('[a-z0-9-]+', h['key']) or not h['url'].startswith('https://'):
            raise ValueError(f'Invalid historical edition for {key}')
        return f'<a href="{escape(h["url"])}">{escape(h["translator"])} · {escape(h["edition"])}</a>'

    if len(set(row['checks'])) != 3 or not all(row['checks']):
        raise ValueError(f'Incomplete review for {key}')
    review = ''.join(f'<li>{escape(note)}</li>' for note in row['checks'])
    def edition_note(h):
        return f'<p>{escape(h["note"])}</p>' if h.get('note') else ''

    links = [f'<a href="{escape(e["url"])}" rel="noreferrer">{escape(e["translator"])} · {e["year"]} · {escape(e["locator"])} ↗</a>'
             for e in row.get('externalEnglishEditions', [])]
    external = '<p class="external-english"><strong>English in other editions</strong> · ' + ' · '.join(links) + '</p>' if links else ''
    alternatives = ''.join(f'<details><summary>{credit(h)}</summary><p>{translation(h["text"])}</p>{edition_note(h)}</details>'
                           for h in others)
    return f'''<article class="fragment thread-later" id="{key}" data-default-translation-id="{option}" aria-label="{escape(row['name'])} · {label}">
{title}
<div class="fragment-top"><a class="fragment-ref" href="#{key}">{label}</a><div class="fragment-edition"></div></div>
<div class="parallel-text"><div class="original-text" lang="grc"><p>{greek}</p></div>
<div class="translation-text" lang="en"><p>{english}</p><span class="source-label">{credit(first)}</span></div></div>
<div class="fragment-details"><details class="fragment-notes"><summary>Notes &amp; source</summary>
{external}{edition_note(first)}{alternatives}<details><summary>Three AI translation checks</summary><ol>{review}</ol></details><p>{escape(row['note'])}</p><p><a class="text-link" href="{escape(row['url'])}" rel="noreferrer">{escape(row['ref'])} ↗</a></p></details>
<div class="fragment-tools"></div></div></article>'''


def render(root=SITE, prefix='/'):
    template = (root / 'index.html').read_text()
    top = template.split('  <main id="main"', 1)[0]
    top = top.replace('home-page', 'reader-page thread-page')
    top = re.sub(r'  <script [^\n]+frontispiece.js"></script>\n', '', top)
    top = top.replace('The Presocratic Reader · Originals &amp; Translations',
                      'The One and the Many · The Presocratic Reader')
    top = re.sub(r'(<meta (?:name="description"|property="og:description") content=")[^"]+',
                 r'\1The One and the Many, from Xenophanes to Sallustius. Read in Greek and translation.', top)
    top = re.sub(r'(<(?:link rel="canonical" href|meta property="og:url" content)="[^"]+/)"', r'\1one-and-many/"', top)
    top = top.replace('</head>', '  <link rel="stylesheet" href="./thread.css">\n</head>')
    bottom = template[template.index('  <div id="site-footer"'):]
    authors = {a['dk']: a for a in json.loads((root / 'data/catalogue.json').read_text())['entries']}
    later = json.loads((root / 'one-and-many/later.json').read_text())
    ids = early_ids() + [r['id'] for r in later]
    if len(set(ids)) != len(ids):
        raise ValueError('Duplicate reading in The One and the Many')
    links, cards = [], []
    # Keep the first thirteen groups in editorial order. Interleave the other
    # witnesses by period. The sort keys are not proposed dates.
    positions = {(58, 5): -340, (44, 8): -330, (58, '1a'): -60}
    groups = [(positions.get((dk, numbers[0]), -400), (dk, date, numbers))
              for dk, date, numbers in STOPS]
    groups.extend((row['year'], row) for row in later)
    for _, group in sorted(groups, key=lambda pair: pair[0]):
        if isinstance(group, dict):
            first = not links or links[-1][0] != group['name']
            if first:
                links.append((group['name'], group['date'], group['id'], len(cards) + 1))
            cards.append(later_card(group, first))
            continue
        dk, date, numbers = group
        author = authors[dk]
        name, slug = author['name'], author['slug']
        if dk == 44 and numbers[0] == 8:
            name = 'Attributed to Philolaus'
        if dk == 58 and numbers[0] == '1a':
            name = 'Pythagorean Memoirs'
        page = (root / 'read' / slug / 'index.html').read_text()
        address = f'{prefix}read/{slug}/'
        for i, n in enumerate(numbers):
            key = f'{dk}-B-{n}'
            if not i:
                links.append((name, date, key, len(cards) + 1))
            title = heading(name, date, not i, address + '#' + key)
            cards.append(early_card(page, address, key, title))
    entries = []
    for i, (name, date, key, start) in enumerate(links):
        end = links[i+1][3] - 1 if i+1 < len(links) else len(cards)
        span = str(start) if start == end else f'{start}–{end}'
        entries.append(f'<a href="#{key}"><span class="thread-range">{span}</span>'
                       f'<span>{escape(name)}</span><small>{escape(date)}</small></a>')
    timeline = '\n'.join(entries)
    readings = '\n'.join(line.rstrip() for card in cards for line in card.split('\n'))
    return top + f'''  <main id="main" tabindex="-1">
<div class="reader-layout"><div class="reader-body view-both">
<header class="thread-intro">
<h1>The One and the Many</h1>
<figure>
<blockquote>“What would emerge from the dissolution of myth was the birth of philosophy—and its first great topic was Oneness.”</blockquote>
<figcaption>Thomas McEvilley, <a href="https://www.themathesontrust.org/publications-files/MTexcerpt-PhilosophyRebirth.pdf#page=51" rel="noreferrer" title="Philosophy as a Rite of Rebirth, p. 31, note 42">quoted by Algis Uždavinys</a></figcaption>
</figure>
<details class="thread-index"><summary>Contents</summary>
<p>{len(ids)} passages · Dates are approximate.</p>
<nav aria-label="Chronology">{timeline}</nav></details>
</header>
<div class="fragments">{readings}</div>
<nav class="reader-end" aria-label="Continue reading"><a href="#main">↑ Beginning</a><a href="{prefix}#collection">All thinkers →</a></nav>
</div></div></main>
''' + bottom


if __name__ == '__main__':
    (SITE / 'one-and-many/index.html').write_text(render())
