"""Build the chronological reading mode from the same parallel texts as the chapters."""
from html import escape
import json
from pathlib import Path
import re

SITE = Path(__file__).resolve().parents[1] / 'site'
# Contemporary writers overlap. Within one voice the sequence is argumentative.
STOPS = [
    (21, 'Late 6th c. BCE', [23, 24, 25]),
    (22, 'c. 500 BCE', [10, 50, 8, 51, 60, 67, 90, 41, 32]),
    (28, 'Early 5th c. BCE', [8]),
    (29, 'Mid-5th c. BCE', [3]),
    (30, 'Mid-5th c. BCE', [6, 8, 9]),
    (31, 'Mid-5th c. BCE', [17, 20, 26, 27, 35]),
    (59, 'Mid-5th c. BCE', [1, 6, 11, 12]),
    (64, 'Late 5th c. BCE', [2, 5]),
    (44, 'Late 5th c. BCE', [1, 6, 7, 17]),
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
    greek, english = [escape(row[field]).replace(' …', '&nbsp;…').replace('… ', '…&nbsp;').replace('\n', '<br>') for field in ('original', 'english')]
    return f'''<article class="fragment thread-later" id="{key}" aria-label="{escape(row['name'])} · {label}">
{title}
<div class="fragment-top"><a class="fragment-ref" href="#{key}">{label}</a><div class="fragment-edition"></div></div>
<div class="parallel-text"><div class="original-text" lang="grc"><p>{greek}</p></div>
<div class="translation-text" lang="en"><p>{english}</p><span class="source-label">AI translation · from Greek</span></div></div>
<div class="fragment-details"><details class="fragment-notes"><summary>Notes &amp; source</summary>
<p>{escape(row['note'])}</p><p><a class="text-link" href="{escape(row['url'])}" rel="noreferrer">{escape(row['ref'])} ↗</a></p></details>
<div class="fragment-tools"></div></div></article>'''


def render(root=SITE, prefix='/'):
    template = (root / 'index.html').read_text()
    top = template.split('  <main id="main"', 1)[0]
    top = top.replace('home-page', 'reader-page thread-page')
    top = re.sub(r'  <script [^\n]+frontispiece.js"></script>\n', '', top)
    top = top.replace('The Presocratic Reader · Originals &amp; Translations',
                      'The One and the Many · The Presocratic Reader')
    top = re.sub(r'(<meta (?:name="description"|property="og:description") content=")[^"]+',
                 r'\1The One and the Many, from Xenophanes to Synesius. Read in Greek and translation.', top)
    top = re.sub(r'(<(?:link rel="canonical" href|meta property="og:url" content)="[^"]+/)"', r'\1one-and-many/"', top)
    top = top.replace('</head>', '  <link rel="stylesheet" href="./thread.css">\n</head>')
    bottom = template[template.index('  <div id="site-footer"'):]
    authors = {a['dk']: a for a in json.loads((root / 'data/catalogue.json').read_text())['entries']}
    later = json.loads((root / 'one-and-many/later.json').read_text())
    ids = early_ids() + [r['id'] for r in later]
    if len(set(ids)) != len(ids):
        raise ValueError('Duplicate reading in The One and the Many')
    links, cards = [], []
    for dk, date, numbers in STOPS:
        author = authors[dk]
        name, slug = author['name'], author['slug']
        page = (root / 'read' / slug / 'index.html').read_text()
        address = f'{prefix}read/{slug}/'
        for i, n in enumerate(numbers):
            key = f'{dk}-B-{n}'
            if not i:
                links.append((name, date, key))
            title = heading(name, date, not i, address + '#' + key)
            cards.append(early_card(page, address, key, title))
    for row in later:
        first = links[-1][0] != row['name']
        if first:
            links.append((row['name'], row['date'], row['id']))
        cards.append(later_card(row, first))
    timeline = '\n'.join(f'<a href="#{key}">{escape(name)}<small>{escape(date)}</small></a>'
                         for name, date, key in links)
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
<p>Dates are approximate. Contemporary authors overlap.</p>
<nav aria-label="Chronology">{timeline}</nav></details>
</header>
<div class="fragments">{readings}</div>
<nav class="reader-end" aria-label="Continue reading"><a href="#main">↑ Beginning</a><a href="{prefix}#collection">All thinkers →</a></nav>
</div></div></main>
''' + bottom


if __name__ == '__main__':
    (SITE / 'one-and-many/index.html').write_text(render())
