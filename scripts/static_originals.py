"""Check the originals a reader sees on chapter pages without JavaScript."""
from collections import defaultdict
from html import escape
from html.parser import HTMLParser
import json
from unicodedata import normalize


class EditionText(HTMLParser):
    """Read inline typography without joining adjacent verses or paragraphs."""
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in ('br', 'p'):
            self.parts.append(' ')

    def handle_data(self, data):
        self.parts.append(data)


def validate_edition_texts(fragment):
    # Copy, search and collation use the plain fields. Readers see the HTML.
    editions = [(fragment['id'], fragment)]
    editions.extend((option['id'], option['reading']) for option in fragment['translations'])
    for edition, reading in editions:
        translated = reading.get('fallbackTranslation') or {}
        for field, text, markup in [('greek', reading.get('greek'), reading.get('greekHtml')),
                                     ('english', reading.get('english'), reading.get('englishHtml')),
                                     ('translation', translated.get('text'), translated.get('html'))]:
            if not markup:
                continue
            parser = EditionText()
            parser.feed(markup)
            parser.close()
            rendered = normalize('NFC', ''.join(parser.parts)).split()
            if rendered != normalize('NFC', text or '').split():
                raise ValueError(f'Plain and typeset {field} differ: {fragment["id"]} / {edition}')


class OriginalColumns(HTMLParser):
    void = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'}
    typography = {'p', 'br', 'i', 'em', 'b', 'strong', 'sub', 'sup'}
    captions = {'printed-witness', 'original-facsimile', 'facsimile-attribution', 'source-label', 'unavailable-text'}
    languages = {'mixed': 'mul', 'deu': 'de', 'ger': 'de', 'lat': 'la', 'eng': 'en', 'fra': 'fr', 'fre': 'fr'}

    def __init__(self):
        super().__init__()
        self.stack = [('', None, None, False, None, False)]
        self.columns = {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        _, passage, column, caption, _, parallel = self.stack[-1]
        classes = set(attrs.get('class', '').split())
        language = attrs.get('lang', '')
        language = self.languages.get(language, language)
        if tag == 'article':
            passage = attrs.get('id')
        marker = None
        if passage and 'original-text' in classes:
            if not parallel or self.stack[-2][0] != 'article':
                raise ValueError(f'Static original is outside the passage columns: {passage}')
            if passage in self.columns:
                raise ValueError(f'Multiple static original columns for {passage}')
            column = self.columns[passage] = dict(language=language, text=[], typography=[], images=[])
        elif column is not None:
            caption = caption or bool(classes & self.captions)
            if tag == 'img':
                column['images'].append(tuple(attrs.get(k) for k in ('src', 'alt', 'width', 'height')))
            if not caption:
                # Span classes distinguish quoted verse, witness labels and restored words.
                marker = (tag, language, tuple(sorted(classes))) if tag in self.typography or tag == 'span' else None
                if marker:
                    column['typography'].append(('start', marker))
                if tag in ('p', 'br'):
                    column['text'].append(' ')
        if tag not in self.void:
            self.stack.append((tag, passage, column, caption, marker, 'parallel-text' in classes))

    def handle_endtag(self, tag):
        if self.stack[-1][0] == tag:
            _, _, column, _, marker, _ = self.stack.pop()
            if marker:
                column['typography'].append(('end', marker))
                if tag == 'p':
                    column['text'].append(' ')

    def handle_data(self, data):
        _, _, column, caption, _, _ = self.stack[-1]
        if column is not None and not caption:
            column['text'].append(data)
            # Anchor markup to words, so a misplaced superscript or line break also fails.
            if data.strip():
                words = ''.join(normalize('NFC', data).split())
                if column['typography'] and isinstance(column['typography'][-1], str):
                    column['typography'][-1] += words
                else:
                    column['typography'].append(words)


def validate_static_originals(output, fragments):
    chapters = defaultdict(dict)
    for f in fragments:
        validate_edition_texts(f)
        if f.get('aliasOf'):
            continue
        lang = f.get('originalLanguage') or 'grc'
        markup = f.get('greekHtml') or '<p>' + escape(f.get('greek') or '') + '</p>'
        expected = OriginalColumns()
        text = markup if f.get('greek') else ''
        expected.feed(f'<article id="text"><div class="parallel-text"><div class="original-text" lang="{lang}">{text}</div></div></article>')
        column = expected.columns['text']
        plate = f.get('originalFacsimile') or {}
        for part in [*plate.get('parts', []), *plate.get('rubric', [])]:
            column['images'].append((part['image'], part['alt'], str(part['width']), str(part['height'])))
        chapters[f['chapter']][f['id']] = column

    catalogue = json.loads((output / 'data/catalogue.json').read_bytes())['entries']
    for author in catalogue:
        expected = chapters.pop(author['dk'], {})
        path = output / 'read' / author['slug'] / 'index.html'
        if not path.exists() and not expected:
            continue
        actual = OriginalColumns()
        actual.feed(path.read_text())
        if actual.columns.keys() != expected.keys():
            raise ValueError(f'Static original columns differ in {path}: {actual.columns.keys() ^ expected.keys()}')
        for key, original in expected.items():
            for field, value in original.items():
                rendered = actual.columns[key][field]
                if field == 'text':
                    value, rendered = (' '.join(normalize('NFC', ''.join(v)).split()) for v in (value, rendered))
                if rendered != value:
                    raise ValueError(f'Static original {field} differs from its source: {key} in {path}')
    if chapters:
        raise ValueError(f'Static reader chapters are missing for {list(chapters)}')
