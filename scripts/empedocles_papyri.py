"""Render the line-aligned papyrus readings from the public edition data."""
from html import escape
import json
from pathlib import Path
import re

from dictionary_dialog import dictionary_dialog


SITE = Path(__file__).resolve().parents[1] / 'site'
ROUTE = '/read/empedocles/papyri/'
EDITION = SITE / 'data/empedocles-papyri.json'


def links(sources):
    return ' · '.join(f'<a href="{escape(source["url"], quote=True)}">{escape(source["label"])}</a>'
                      for source in sources)


def marked_text(text):
    """Preserve transcription characters while making editorial brackets easier to see."""
    return re.sub(r'(\[[^\[\]]*\])', r'<span class="papyrus-brackets">\1</span>', escape(text))


def line_row(key, section, line):
    number = str(line['n'])
    if not re.fullmatch(r'[a-zA-Z0-9.-]+', number):
        raise ValueError(f'Unusable verse number in {key}: {number}')
    anchor = f'{key}-{number}'
    greek, english = line['grc'].strip(), line['en'].strip()
    if not greek or not english:
        raise ValueError(f'Empty text in {anchor}. Record an explicit gap or trace.')
    return (f'<li id="{anchor}" class="papyrus-line">'
            f'<a class="verse-number" href="#{anchor}" aria-label="{escape(section, quote=True)}, line {number}">{number}</a>'
            f'<span class="papyrus-greek" lang="grc">{marked_text(greek)}</span>'
            f'<span class="papyrus-english" lang="en">{marked_text(english)}</span></li>')


def witness_block(slug, witness):
    sections = []
    for section in witness['sections']:
        if not re.fullmatch(r'[a-z0-9-]+', section['id']):
            raise ValueError(f'Unusable section ID: {section["id"]}')
        key = slug + '-' + section['id']
        title = escape(section['title'])
        name = f'{slug.capitalize()}, {section["title"]}'
        body = '\n'.join(line_row(key, name, line) for line in section['lines'])
        note = f'<p class="piece-note">{escape(section["note"])}</p>' if section.get('note') else ''
        gap = f'<p class="lost-lines">{escape(section["gapBefore"])}</p>' if section.get('gapBefore') else ''
        refs = links([*section.get('related', []), *section.get('sources', [])])
        refs = f'<p class="piece-links">{refs}</p>' if refs else ''
        sections.append(f'''<section class="papyrus-piece" aria-labelledby="{key}">
{gap}<h3 id="{key}"><a href="#{key}">{title}</a></h3>
{note}<ol class="papyrus-lines" role="list" aria-label="{escape(name, quote=True)}">{body}</ol>
{refs}</section>''')
    contents = ' '.join(f'<a href="#{slug}-{s["id"]}">{escape(s["title"])}</a>'
                        for s in witness['sections'])
    review_notes = ''.join(f'<li>{escape(note)}</li>' for note in witness['review'])
    return f'''<section class="papyrus-witness" aria-labelledby="{slug}">
<h2 id="{slug}">{slug.capitalize()}</h2>
<p class="inventory">{escape(witness["inventory"])}</p>
<p>{escape(witness["description"])}</p><p>{escape(witness["orderNote"])}</p>
<nav class="pieces-nav" aria-label="{slug.capitalize()} sections">{contents}</nav>
{''.join(sections)}
<details class="witness-sources" id="{slug}-sources"><summary>Sources and translation checks · {slug.capitalize()}</summary>
<p>{links(witness['sources'])}</p><ul>{review_notes}</ul></details>
</section>'''


def chapter_with_parallels(markup):
    """Keep the chapter's credited quotations linked back to their papyrus parallels."""
    edition = json.loads(EDITION.read_text())
    refs = {}
    for slug, witness in edition.items():
        for section in witness['sections']:
            for source in section.get('related', []):
                if not source['url'].startswith('/read/empedocles/#'):
                    continue
                key = source['url'].split('#')[1]
                refs.setdefault(key, []).append({
                    'url': ROUTE + '#' + slug + '-' + section['id'],
                    'label': slug.capitalize() + ' · ' + section['title']
                })
    markup = re.sub(r'<p class="papyrus-parallels">.*?</p>', '', markup, flags=re.S)

    def annotate(match):
        passage_links = refs.pop(match[1], [])
        if not passage_links:
            return match[0]
        note = '<p class="papyrus-parallels">Parallel on papyrus · ' + links(passage_links) + '</p>'
        # Match the interactive reader. The plate stays beside the text
        # even when this passage also has a parallel on papyrus.
        figure = '<figure class="argument-figure">'
        anchor = figure if figure in match[0] else '<div class="parallel-text">'
        return match[0].replace(anchor, note + anchor, 1)

    markup = re.sub(r'<article [^>]*? id="([^"]+)"[^>]*>.*?</article>', annotate, markup, flags=re.S)
    if refs:
        raise ValueError(f'Chapter has no matching DK cards for {list(refs)}')
    return markup


def render():
    edition = json.loads(EDITION.read_text())
    if set(edition) != {'strasbourg', 'cairo'}:
        raise ValueError('Both named papyrus witnesses are required.')
    witnesses = '\n'.join(witness_block(key, edition[key]) for key in ('strasbourg', 'cairo'))
    description = 'Read the surviving Greek of the Strasbourg and Cairo papyri of Empedocles with line-by-line English, gaps and source notes.'
    return f'''<!doctype html>
<html lang="en" data-theme="paper">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <meta name="theme-color" content="#e4e7ea">
  <title>Empedocles · The Strasbourg and Cairo papyri · The Presocratic Reader</title>
  <meta name="description" content="{description}">
  <meta property="og:title" content="Empedocles · The Strasbourg and Cairo papyri">
  <meta property="og:description" content="{description}">
  <meta property="og:url" content="https://publication.invalid{ROUTE}">
  <link rel="canonical" href="https://publication.invalid{ROUTE}">
  <link rel="icon" href="/art/four-roots-tab.png?v=ionic-roots" type="image/png" sizes="32x32">
  <link rel="icon" href="/favicon.svg?v=ionic-roots" type="image/svg+xml" sizes="any">
  <link rel="stylesheet" href="/style.css?v=ionic-roots">
  <link rel="stylesheet" href="{ROUTE}papyri.css">
  <script src="/theme.js"></script>
  <script type="module" src="/lsj.js"></script>
</head>
<body class="papyrus-page">
<a class="skip" href="#main">Skip to text</a>
<header class="masthead">
  <a class="brand" href="/" aria-label="The Presocratic Reader, home"><span>The Presocratic Reader</span></a>
  <nav aria-label="Main navigation"><a href="/catalogue/">Thinkers</a><a href="/sources/">Ancient sources</a></nav>
</header>
<main id="main" tabindex="-1">
<header class="papyrus-heading">
  <a class="chapter-back" href="/read/empedocles/">← Empedocles</a>
  <h1>The Strasbourg and Cairo papyri</h1>
  <p>These pieces preserve Empedocles’ <i>On Nature</i> on papyrus. Read down each surviving column. The original distance between the Strasbourg and Cairo passages is unknown.</p>
</header>
<nav class="witness-nav" aria-label="Papyrus witnesses"><a href="#strasbourg">Strasbourg</a><a href="#cairo">Cairo</a><a href="#reading-marks">Reading the marks</a></nav>
<fieldset class="text-view"><legend>Read in</legend>
  <input id="view-both" type="radio" name="view" checked aria-controls="papyrus-text"><label for="view-both">Greek &amp; English</label>
  <input id="view-grc" type="radio" name="view" aria-controls="papyrus-text"><label for="view-grc">Greek</label>
  <input id="view-en" type="radio" name="view" aria-controls="papyrus-text"><label for="view-en">English</label>
</fieldset>
<p class="translation-credit">English · AI translation, checked against the Greek.</p>
<details id="reading-marks"><summary>Reading the marks</summary>
<p><b>[…]</b> marks missing text. Letters or words in square brackets supply a possible reading. A dot beneath a Greek letter marks an uncertain reading. Isolated dots stand for unreadable traces. Where too little survives for an English word, the translation shows a gap.</p>
</details>
<div id="papyrus-text">{witnesses}</div>
<nav class="return-nav" aria-label="Continue reading"><a href="/read/empedocles/">← Empedocles fragments</a><a href="/coverage/#extent-31">What survives</a></nav>
</main>
{dictionary_dialog(SITE)}
<footer class="site-footer"><nav aria-label="Reader resources"><a class="text-link" href="/catalogue/">Thinkers</a><a class="text-link" href="/sources/">Ancient sources</a><a class="text-link" href="/attribution/#mathematical-figures">Figures</a><a class="text-link" href="/attribution/">Texts &amp; licences</a><a class="text-link" href="/coverage/">Corpus coverage</a></nav><span class="site-credit">Site by Sergiu Alexandru Bîsceanu · <a class="text-link" href="https://github.com/SergiuBisceanu" rel="me">GitHub</a></span></footer>
</body>
</html>
'''


if __name__ == '__main__':
    (SITE / ROUTE.strip('/') / 'index.html').write_text(render())
    chapter = SITE / 'read/empedocles/index.html'
    chapter.write_text(chapter_with_parallels(chapter.read_text()))
