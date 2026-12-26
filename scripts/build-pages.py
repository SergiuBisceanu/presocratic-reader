"""Build the approved static assets for their configured Pages address."""
import argparse
import hashlib
import json
import os
import subprocess
import re
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, urljoin, unquote, parse_qs
import xml.etree.ElementTree as ET

from static_originals import validate_static_originals
import one_many
from parmenides_poem import render as parmenides_poem
from empedocles_papyri import render as empedocles_papyri, chapter_with_parallels
from witness_evidence import sync as sync_witness_evidence

TEXT_SUFFIXES = {'.html', '.js', '.css', '.json', '.xml', '.txt', '.csv', '.svg'}

ROOT_FILES = {'index.html', 'app.js', 'theme.js', 'lsj.js', 'research.js', 'research-core.js', 'research.css', 'discovery.css', 'meaning.js', 'meaning-core.js', 'meaning-worker.js', 'transmission.js', 'reader-edition.js', 'style.css', 'favicon.svg', 'robots.txt',
              'text-search.js', 'dialogue.js', 'reading-layout.js', 'reading-quotations.js', 'frontispiece.js', 'gallery.css',
              'study.js', 'study.css', 'anki.js', 'word-list.js', 'word-list.css', 'practice.js', 'practice.css', 'grammar.js', 'context.js', 'context.css', 'sitemap.xml', 'licences.txt'}

PUBLIC_DIRECTORIES = {'one-and-many', 'read', 'data', 'art', 'fonts', 'attribution', 'catalogue', 'coverage', 'concordance', 'find', 'sources', 'models', 'vendor'}

LOCAL_PREFIXES = ('/one-and-many/', '/read/', '/data/', '/art/', '/fonts/', '/attribution/', '/catalogue/', '/coverage/', '/concordance/', '/find/', '/sources/', '/models/', '/vendor/')

SITE_IDENTITY = re.compile(r'appg(?:prj|ver|dep)_[a-zA-Z0-9_~]+|git\.chatgpt-team\.site')

def settings(origin, base_path, cname=None):
    parsed = urlsplit(origin)
    if (parsed.scheme != 'https' or not parsed.hostname or parsed.port or
            parsed.username or parsed.password or parsed.query or parsed.fragment or
            parsed.path not in ('', '/') or
            not re.fullmatch(r'[a-zA-Z0-9.-]+', parsed.hostname)):
        raise ValueError('Use an HTTPS origin without a path, port, query or credentials.')
    origin = 'https://' + parsed.hostname.lower()
    if not re.fullmatch(r'/(?:[a-zA-Z0-9_-]+/)*', base_path):
        raise ValueError('The base path must be / or slash-delimited simple path segments ending in /.')
    if cname:
        if cname.lower() != parsed.hostname.lower() or base_path != '/':
            raise ValueError('CNAME must match the origin hostname and requires base path /.')
        if parsed.hostname.endswith('.github.io'):
            raise ValueError('Do not create CNAME for GitHub’s supplied github.io address.')
    return origin, base_path, cname.lower() if cname else None

class HomeOrigin(HTMLParser):
    origin = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'link' and attrs.get('rel') == 'canonical':
            parsed = urlsplit(attrs['href'])
            if parsed.path != '/':
                raise ValueError('Expected the original build to be hosted at its origin root.')
            self.origin = parsed.scheme + '://' + parsed.netloc

def local_url(value, base_path):
    if value == '/' or value.startswith(LOCAL_PREFIXES) or value.partition('?')[0] in (
            '/app.js', '/theme.js', '/lsj.js', '/research.js', '/research-core.js', '/research.css', '/discovery.css', '/meaning.js', '/meaning-core.js', '/meaning-worker.js', '/transmission.js', '/reader-edition.js', '/dialogue.js', '/reading-layout.js', '/reading-quotations.js', '/style.css', '/favicon.svg', '/licences.txt', '/sitemap.xml', '/robots.txt'):
        return base_path + value[1:]
    return value

def transform_html(text, old_origin, new_origin, base_path):
    # Attribute-only rewriting preserves the source text and translation markup.
    # Replace the exact own origin once, before processing relative attributes.
    text = text.replace(old_origin + '/', new_origin + base_path)
    attribute = re.compile(r'(\b(?:href|src|action|poster)\s*=\s*)([\'\"])(.*?)\2', re.I | re.S)
    def replace(match):
        value = local_url(match[3], base_path)
        return match[1] + match[2] + value + match[2]
    text = attribute.sub(replace, text)
    return text

def transform_js(text, base_path):
    # Local source previews use the full corpus. Production can read the smaller
    # search projection unless a chapter is still loading or needs recovery.
    text = text.replace("const searchFile = '/data/corpus.json';",
                        "const searchFile = '/data/word-search.json';")
    if base_path == '/':
        return text
    pathname = "location.pathname.replace(/^\\/|\\/$/g,'')"
    if text.count(pathname) != 1:
        raise ValueError('Reader route parser changed; review the GitHub base-path adapter.')
    root_redirect = ":'/';location.replace(target);"
    if text.count(root_redirect) != 1:
        raise ValueError('Legacy home redirect changed; review the GitHub base-path adapter.')
    text = text.replace(pathname, "readerPathname().replace(/^\\/|\\/$/g,'')")
    text = text.replace(root_redirect, ':' + json.dumps(base_path) + ';location.replace(target);')
    # Only string/template URL prefixes are changed. Slash keyboard shortcuts,
    # regular expressions, separators and legacy #/ routes are left untouched.
    text = re.sub(r'([\'\"`])/(?=(?:one-and-many|read|data|art|fonts|attribution|catalogue|coverage|concordance|find|sources)/)',
                  lambda m: m[1] + base_path, text)
    adapter = (
        '// GitHub Pages project path; generated by export-github.py.\n'
        'const READER_BASE_PATH = ' + json.dumps(base_path) + ';\n'
        'function readerPathname(){\n'
        ' const path=location.pathname;\n'
        ' if(path===READER_BASE_PATH.slice(0,-1))return "/";\n'
        ' return path.startsWith(READER_BASE_PATH)?"/"+path.slice(READER_BASE_PATH.length):path;\n'
        '}\n'
    )
    return adapter + text

def transform_json(value, old_origin, new_origin, base_path):
    if isinstance(value, list):
        return [transform_json(v, old_origin, new_origin, base_path) for v in value]
    if isinstance(value, dict):
        return {k: transform_json(v, old_origin, new_origin, base_path) for k, v in value.items()}
    if isinstance(value, str):
        if value.startswith(old_origin + '/'):
            return new_origin + base_path + value[len(old_origin) + 1:]
        if value.startswith(LOCAL_PREFIXES):
            return local_url(value, base_path)
    return value

def transform_file(relative, data, old_origin, origin, base_path):
    # Pinned model/runtime assets use relative URLs and integrity manifests.
    # Preserve their exact bytes, including upstream JSON configuration.
    if relative.parts[0] in {'models', 'vendor'}:
        return data
    if relative.suffix not in TEXT_SUFFIXES:
        return data
    text = data.decode('utf-8')
    if relative.suffix == '.html':
        text = transform_html(text, old_origin, origin, base_path)
    elif str(relative) == 'app.js':
        text = transform_js(text, base_path)
    elif relative.suffix == '.css':
        text = re.sub(r'(url\(\s*[\'\"]?)(/[^\s\)\'\"]+)',
                      lambda m: m[1] + local_url(m[2], base_path), text)
    elif relative.suffix == '.json':
        text = json.dumps(transform_json(json.loads(text), old_origin, origin, base_path),
                          ensure_ascii=False, separators=(',', ':'))
    else:
        text = text.replace(old_origin + '/', origin + base_path)
    if str(relative) == 'robots.txt':
        text = f'User-agent: *\nAllow: {base_path}\nSitemap: {origin}{base_path}sitemap.xml\n'
    if old_origin != origin and old_origin in text:
        raise ValueError('Old hosting origin remains in ' + str(relative))
    if SITE_IDENTITY.search(text):
        raise ValueError('Hosting repository identity appears in delivered asset ' + str(relative))
    return text.encode('utf-8')

TEXT_SUFFIXES.add('.bib')


class PageLinks(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.path = path
        self.links, self.ids, self.canonical = [], set(), None

    def handle_data(self, text):
        if '\ufffd' in text:
            raise ValueError(f'Invalid text character in {self.path}, line {self.getpos()[0]}')

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id'):
            if attrs['id'] in self.ids:
                raise ValueError(f'Duplicate anchor {attrs["id"]!r} in {self.path}')
            self.ids.add(attrs['id'])
        for field in ('href', 'src', 'poster', 'action', 'data-chapter-src'):
            if attrs.get(field):
                self.links.append(attrs[field])
        if tag == 'link' and attrs.get('rel') == 'canonical':
            self.canonical = attrs.get('href')


def validate_reader_data(output, base_path='/'):
    data = output / 'data'
    corpus = (data / 'corpus.json').read_bytes()
    fragments = json.loads(corpus)['fragments']
    originals = json.loads((data / 'originals.json').read_bytes())['fragments']
    validate_static_originals(output, fragments + originals)
    source_register = json.loads((data / 'transmission.json').read_bytes())
    transmission = source_register['entries']
    credits = json.loads((data / 'attribution.json').read_bytes())['translations']
    index = json.loads((data / 'meaning-index.json').read_bytes())
    vectors = (data / 'meaning-vectors.bin').read_bytes()

    for passage in fragments + originals:
        facsimile = passage.get('originalFacsimile')
        if facsimile:
            parts = facsimile.get('parts', [])
            if not parts or not facsimile.get('sourceUrl') or not facsimile.get('credit'):
                raise ValueError('Incomplete witness facsimile for ' + passage['id'])
            for part in parts + facsimile.get('rubric', []):
                image = part.get('image', '')
                target = (output / image.removeprefix(base_path)).resolve()
                if (not image.startswith(base_path + 'art/') or output.resolve() not in target.parents
                        or not target.is_file() or not part.get('alt')
                        or part.get('width', 0) <= 0 or part.get('height', 0) <= 0):
                    raise ValueError('Invalid witness image for ' + passage['id'] + ': ' + image)
        record = transmission.get(passage['id'], {})
        options = {option['id'] for option in passage['translations']}
        if options != set(record.get('options', {})) or passage['defaultTranslationId'] != record.get('defaultTranslationId'):
            raise ValueError('Source records disagree with the editions for ' + passage['id'])

        public_ids = set()
        for option in passage['translations']:
            key = passage['id'] + ' / ' + option['id']
            identifiers = [option['id'], *option.get('aliases', [])]
            if any(not identifier or identifier in public_ids for identifier in identifiers) or len(set(identifiers)) != len(identifiers):
                raise ValueError('Ambiguous edition link for ' + key)
            public_ids.update(identifiers)
            reading = option['reading']
            fallback = reading.get('fallbackTranslation') or {}
            language = 'en' if reading.get('english') else fallback.get('language')
            if language != option['language'] or not (reading.get('english') or fallback.get('text') or '').strip():
                raise ValueError('Translation text and language disagree for ' + key)
            if fallback and bool(fallback.get('partial')) != bool(reading.get('partialTranslation')):
                raise ValueError('Inconsistent excerpt label for ' + key)
            witnesses = record['options'][option['id']].get('witnesses', [])
            if not any(w.get('authorId') and w.get('sourceUrl') and w.get('citation') for w in witnesses):
                raise ValueError('Missing ancient-source citation for ' + key)

    edition_sources = {(witness['authorId'], key, option_id)
                       for key, entry in transmission.items()
                       for option_id, option in entry['options'].items()
                       for witness in option['witnesses']}
    directory_sources = {(source['id'], passage['id'], passage['translationId'])
                         for source in source_register['sources'] for passage in source['passages']}
    if edition_sources != directory_sources:
        raise ValueError('The ancient-source directory disagrees with the individual editions.')
    linked_entries = {key for _, key, _ in edition_sources}
    if len(linked_entries) != source_register['summary']['identifiedEntries']:
        raise ValueError('The number of entries with identified sources disagrees with the directory.')

    for passage in fragments + originals:
        options_by_id = {o['id']: o for o in passage['translations']}
        for option in passage['translations']:
            reading = option['reading']
            fallback = reading.get('fallbackTranslation') or {}
            ai = reading.get('translationKind') == 'ai'
            credited = (fallback.get('translator') or reading.get('translator')) == 'AI translation'
            if ai != credited or (ai and (option['language'] != 'en' or fallback)):
                raise ValueError('AI translations must be labelled and English only for ' + passage['id'])
            if not ai:
                continue
            review = reading.get('translationReview', {})
            comparison = options_by_id.get(review.get('comparisonId'), {})
            compared = comparison.get('reading', {})
            historical = compared.get('fallbackTranslation') or {
                'sourceUrl': compared.get('translationSourceUrl'), 'text': compared.get('english')
            }
            if review.get('basis') == 'source edition':
                source_matches = (bool(reading.get('greek')) and bool(review.get('edition'))
                                  and review.get('url') == reading.get('sourceUrl')
                                  and review.get('language') == reading.get('originalLanguage')
                                  and bool(transmission[passage['id']]['options'][option['id']].get('witnesses')))
            else:
                source_matches = (bool(historical.get('text')) and compared.get('translationKind') != 'ai'
                                  and review.get('url') == historical.get('sourceUrl')
                                  and review.get('language') == comparison.get('language'))
            checks = review.get('checks', [])
            if (not reading.get('english') or not review.get('revision')
                    or not reading.get('sourceUrl')
                    or not source_matches
                    or len(checks) != 3 or not all(isinstance(note, str) and note.strip() for note in checks)
                    or len(set(checks)) != 3):
                raise ValueError('Incomplete AI translation provenance for ' + passage['id'])

    coverage = json.loads((data / 'coverage.json').read_bytes())
    counts = Counter(language for passage in fragments
                     for language in {option['language'] for option in passage['translations']})
    summary = coverage['summary']
    if counts != Counter(summary['availableTranslationEntries']):
        raise ValueError('Language coverage disagrees with the editions in the reader.')
    english_units = sum(any(option['language'] == 'en' for option in passage['translations'])
                        for passage in originals)
    if english_units != summary['sourceEditionUnitsWithEnglish']:
        raise ValueError('English coverage disagrees with the Diels source selection.')
    inventory = json.loads((data / 'untranslated-fragments.json').read_bytes())
    all_ids = {f['id'] for f in fragments}
    included = {f['id'] for f in fragments if not f.get('supplement')}
    supplements = all_ids - included
    for f in fragments:
        if f['id'] not in supplements:
            continue
        if (f['supplement'] not in ('quotations', 'sayings')
                or f['id'] != f"{f['chapter']}-X-{f['number'][1:]}"
                or not re.fullmatch(r'X[1-9][0-9]*', f['number'])
                or transmission[f['id']]['kind'] != 'supplement'
                or not f.get('greek') or not f.get('displayReference')
                or not all(o['reading'].get('editionScopeNote') for o in f['translations'])):
            raise ValueError('Incomplete supplementary quotation ' + f['id'])
    separate = {r['id'] for r in inventory['entries']}
    editorial = json.loads((data / 'non-fragments.json').read_bytes())['entries']
    excluded = {r['id'] for r in editorial if r['collection'] == 'DK'}
    excluded_sources = {r['id'] for r in editorial if r['collection'] == 'Diels 1922'}
    expected = {i for chapter in coverage['chapters'] for i in chapter['expectedIds']}
    if (len(all_ids) != len(fragments) or supplements & expected
            or len(supplements) != summary['supplementaryEntries']
            or len(included) != summary['translatedEntries']
            or len(separate) != len(inventory['entries'])
            or included & separate or excluded & (included | separate)
            or included | separate | excluded != expected
            or inventory['entries'] != coverage['untranslatedEntries']
            or set(coverage['missingEnglishIds']) != separate):
        raise ValueError('The reader and inventory do not account for the expected DK references.')
    retired = excluded | excluded_sources
    if (len(retired) != len(editorial) or retired & {f['id'] for f in originals}
            or set(transmission) != all_ids | {f['id'] for f in originals}
            or summary['excludedReferences'] != len(excluded)
            or summary['excludedSourceUnits'] != len(excluded_sources)):
        raise ValueError('Excluded records disagree with the corpus or source directory.')
    for row in editorial:
        if (not row['category'] or not row['reason'].strip() or not row['reference']
                or not row['originalSourceUrl'].startswith(('https://', 'http://'))):
            raise ValueError('Missing inventory evidence for ' + row['id'])
    for row in inventory['entries']:
        if not row.get('reason') or not row.get('originalSourceUrl') or (row.get('targetId') and row['targetId'] not in included):
            raise ValueError('Incomplete evidence for separate reference ' + row['id'])
    for chapter in coverage['chapters']:
        ids = set(chapter['expectedIds'])
        if (set(chapter['excludedIds']) != ids & excluded
                or set(chapter['excludedSourceIds']) != {r['id'] for r in editorial if r['chapter'] == chapter['chapter'] and r['id'] in excluded_sources}
                or set(chapter['includedIds']) != ids & included or set(chapter['withheldIds']) != ids & separate
                or chapter['includedCount'] != len(ids & included) or chapter['withheldCount'] != len(ids & separate)):
            raise ValueError('Chapter coverage disagrees with the reader for ' + str(chapter['chapter']))

    historical_review = json.loads((data / 'historical-english-review.json').read_bytes())
    reviews = historical_review['entries']
    if len({r['id'] for r in reviews}) != len(reviews) or len(reviews) != historical_review['summary']['references']:
        raise ValueError('Duplicate or missing references in the historical English review.')
    passages = {f['id']: f for f in fragments}
    for row in reviews:
        passage = passages[row['id']]
        english = {o['id']: o['reading'] for o in passage['translations'] if o['language'] == 'en'}
        if not any(r.get('translationKind') == 'ai' for r in english.values()):
            raise ValueError('Missing original AI edition for ' + row['id'])
        for edition in row['editions']:
            reading = english[edition['optionId']]
            if (reading.get('translationKind') != 'published' or not reading.get('translationNotes')
                    or edition['sourceUrl'] != reading.get('translationSourceUrl')
                    or (edition['extent'] == 'excerpt') != bool(reading.get('partialTranslation'))):
                raise ValueError('Historical English review disagrees with ' + row['id'])
        if row['externalEditions'] != passage.get('externalEnglishEditions', []):
            raise ValueError('Historical English links disagree with ' + row['id'])

    readings = {(f['id'], t['id']): t['reading'] for f in fragments for t in f['translations']}
    editions = set(readings)
    if editions != {(row['fragmentId'], row['optionId']) for row in credits} or len(credits) != len(editions):
        raise ValueError('The attribution register does not match the reading editions.')
    for row in credits:
        reading = readings[row['fragmentId'], row['optionId']]
        fallback = reading.get('fallbackTranslation') or {}
        if (row['translator'] != (fallback.get('translator') or reading.get('translator'))
                or row['edition'] != (fallback.get('edition') or reading.get('translationEdition'))
                or row['sourceUrl'] != (fallback.get('sourceUrl') or reading.get('translationSourceUrl'))
                or row['originalSourceUrl'] != reading.get('sourceUrl')):
            raise ValueError('Edition credit differs from the text for ' + row['fragmentId'] + ' / ' + row['optionId'])

    english = {(f['id'], t['id']): t['reading']['english'] for f in fragments if not f.get('aliasOf')
               for t in f['translations'] if t['language'] == 'en'}
    indexed = set()
    for chunk in index['chunks']:
        key = (chunk['id'], chunk['translationId'])
        text = english.get(key)
        # The browser records offsets in UTF-16 code units.
        start, end = 2 * chunk['start'], 2 * chunk['end']
        if text is None or text.encode('utf-16-le')[start:end] != chunk['text'].encode('utf-16-le'):
            raise ValueError('An English search excerpt differs from its edition: ' + chunk['id'])
        indexed.add(key)
    if indexed != set(english):
        raise ValueError('The English paraphrase index is missing translations.')
    if (index['corpusSha256'] != hashlib.sha256(corpus).hexdigest()
            or index['vectorSha256'] != hashlib.sha256(vectors).hexdigest()
            or len(vectors) != len(index['chunks']) * index['dimensions'] * 4):
        raise ValueError('Rebuild the English search index for this corpus.')


def build_search_collection(output, fragments):
    """Keep every searchable text and credit, omitting plates, HTML and review records."""
    def subset(row, fields):
        return {key: row[key] for key in fields.split() if key in row}

    def reading(row, parent=None):
        out = subset(row, 'english translator englishCredit translationEdition translationKind '
                          'translationForm partialTranslation greek originalLanguage')
        fields = [('fallbackTranslation', 'text language translator edition partial'),
                  ('witnessEnglish', 'text language')]
        if parent is None:
            fields += [('translationIntermediary', 'text language'),
                       ('witnessContext', 'greek originalLanguage'),
                       ('sourceDossier', 'greek originalLanguage'),
                       ('lexicalGloss', 'englishGloss')]
        elif out.get('greek') == parent.get('greek'):
            # Only a genuinely different edition witness has its own search field.
            out.pop('greek', None)
            out.pop('originalLanguage', None)
        for field, keys in fields:
            if row.get(field):
                out[field] = subset(row[field], keys)
        return out

    passages = []
    for row in fragments:
        if row.get('aliasOf'):
            continue
        passage = subset(row, 'id chapter number dk displayReference supplement speaker aliases '
                              'contextEditions defaultTranslationId')
        passage.update(reading(row))
        passage['translations'] = [
            dict(subset(option, 'id aliases language'), reading=reading(option['reading'], row))
            for option in row['translations']]
        passages.append(passage)
    target = output / 'data/word-search.json'
    target.write_text(json.dumps({'fragments': passages}, ensure_ascii=False, separators=(',', ':')))


def build_concordance_collection(output):
    collection = json.loads((output / 'data/corpus.json').read_bytes())['fragments']
    build_search_collection(output, collection)
    fields = ('id', 'chapter', 'number', 'dk', 'displayReference', 'supplement', 'defaultTranslationId', 'greek')
    originals = [{key: passage[key] for key in fields if key in passage}
                 for passage in collection if not passage.get('aliasOf') and not passage.get('originalEdition')]
    target = output / 'data/concordance.json'
    target.write_text(json.dumps({'fragments': originals}, ensure_ascii=False, separators=(',', ':')))
    page = output / 'concordance/index.html'
    html = page.read_text()
    collection_attr = 'data-collection="./data/corpus.json"'
    if html.count(collection_attr) != 1:
        raise ValueError('Missing concordance collection on the published page.')
    page.write_text(html.replace(collection_attr, 'data-collection="./data/concordance.json"'))


def validate_output(output, origin, base_path):
    if (output / 'app.js').is_file():
        validate_reader_data(output, base_path)
    pages = {}
    for path in output.rglob('*.html'):
        page = PageLinks(path.relative_to(output))
        page.feed(path.read_text())
        pages[path.relative_to(output)] = page
    checked = 0
    for relative, page in pages.items():
        address = origin + base_path + str(relative).removesuffix('index.html')
        if page.canonical != address:
            raise ValueError('Incorrect canonical address: ' + str(relative))
        for value in page.links:
            url = urlsplit(urljoin(address, value))
            if url.scheme not in ('http', 'https') or url.netloc != urlsplit(origin).netloc:
                continue
            if not url.path.startswith(base_path):
                raise ValueError('Local link escapes the project path: ' + value)
            destination = output / unquote(url.path[len(base_path):])
            if destination.is_dir():
                destination /= 'index.html'
            if not destination.is_file() or output not in destination.resolve().parents:
                raise ValueError('Missing or unsafe local link: ' + value)
            if url.fragment and destination.suffix == '.html':
                anchors = pages[destination.relative_to(output)].ids
                fragment = unquote(url.fragment)
                if fragment not in anchors:
                    raise ValueError('Missing fragment anchor: ' + value)
                for edition in parse_qs(url.query).get('translation', []):
                    if f'edition-{fragment}-{edition}' in anchors:
                        raise ValueError('Link the static translation in its own disclosure: ' + value)
            checked += 1
    locations = [node.text for node in ET.parse(output / 'sitemap.xml').iter('{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
    expected = {origin + base_path + str(page).removesuffix('index.html') for page in pages}
    if not (output / 'app.js').is_file():
        expected.update(origin + base_path + str(path.relative_to(output)) for path in output.rglob('*.pdf'))
    if set(locations) != expected or len(locations) != len(expected):
        raise ValueError('The sitemap does not match the published pages.')
    for stylesheet in output.rglob('*.css'):
        address = origin + base_path + str(stylesheet.relative_to(output))
        for value in re.findall(r'url\(\s*[\'\"]?([^\s\)\'\"]+)', stylesheet.read_text()):
            url = urlsplit(urljoin(address, value))
            if url.scheme not in ('http', 'https') or url.netloc != urlsplit(origin).netloc:
                continue
            if not url.path.startswith(base_path):
                raise ValueError('Stylesheet asset escapes the project path: ' + value)
            target = output / unquote(url.path[len(base_path):])
            if not target.is_file() or output not in target.resolve().parents:
                raise ValueError('Missing stylesheet asset: ' + value)
            checked += 1
    for source in output.rglob('*'):
        if source.is_file() and source.suffix in TEXT_SUFFIXES:
            if 'publication.invalid' in source.read_text():
                raise ValueError('Unconfigured publication address: ' + str(source))
    print(json.dumps(dict(pages=len(pages), internalLinks=checked, url=origin + base_path)))


def write_chapter_files(output, base_path):
    """Include the citations needed to link out of a chapter without loading the corpus."""
    data = output / 'data'
    chapters = {}
    citations = {}
    for source, field in [('corpus', 'fragments'), ('originals', 'originals')]:
        for passage in json.loads((data / (source + '.json')).read_bytes())['fragments']:
            if passage.get('aliasOf'):
                continue
            chapter = chapters.setdefault(passage['chapter'], {'fragments': [], 'originals': []})
            chapter[field].append(passage)
            citations[passage['id']] = {k: passage[k] for k in ('id', 'chapter', 'dk', 'displayReference') if k in passage}
    sizes = {key: len(rows['fragments']) or len(rows['originals']) for key, rows in chapters.items()}
    (data / 'chapters').mkdir()
    catalogue = json.loads((data / 'catalogue.json').read_bytes())['entries']
    thread = one_many.early_ids()
    early = {f['id']: f for c in chapters.values() for f in c['fragments'] if f['id'] in thread}
    references = {ref: citations[ref] for f in early.values() for ref in f.get('crossReferences', [])}
    payload = dict(fragments=[early[key] for key in thread], originals=[], sizes=sizes, related=references)
    (data / 'one-and-many.json').write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')))
    for thinker in catalogue:
        chapter = chapters.get(thinker['dk'])
        if chapter is None:
            continue
        slug = thinker['slug']
        filename = 'data/chapters/' + slug + '.json'
        related = {}
        for passage in chapter['fragments'] + chapter['originals']:
            for target in passage.get('crossReferences', []):
                if target not in citations:
                    raise ValueError(f"{passage['id']} links to missing passage {target}")
                if citations[target]['chapter'] != thinker['dk']:
                    related[target] = citations[target]
        payload = dict(chapter, chapter=thinker['dk'], sizes=sizes, related=related,
                       thread=[key for key in thread if early[key]['chapter'] == thinker['dk']])
        (output / filename).write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')))
        page = output / 'read' / slug / 'index.html'
        markup = page.read_text()
        body = '<body class="reader-page">'
        if markup.count(body) != 1:
            raise ValueError('Missing chapter page body for ' + slug)
        page.write_text(markup.replace(body, '<body class="reader-page" data-chapter-src="' + base_path + filename + '">'))


def build(base_url, destination):
    if not base_url or base_url.strip() != base_url:
        raise ValueError('PAGES_BASE_URL must be supplied by the configured GitHub Pages environment.')
    url = urlsplit(base_url)
    if url.query or url.fragment or not url.hostname or url.hostname.endswith('.invalid'):
        raise ValueError('Use the actual configured HTTPS Pages address.')
    origin, base_path, _ = settings(url.scheme + '://' + url.netloc, (url.path.rstrip('/') + '/') or '/')
    root = Path(__file__).resolve().parents[1]
    source = root / 'site'
    destination = Path(destination).resolve()
    if (source / 'app.js').is_file():
        sync_witness_evidence(check=True)
        if (source / 'one-and-many/index.html').read_text() != one_many.render():
            raise ValueError('Run scripts/one_many.py to refresh The One and the Many.')
        chapter = (source / 'read/empedocles/index.html').read_text()
        if (chapter != chapter_with_parallels(chapter)
                or (source / 'read/empedocles/papyri/index.html').read_text() != empedocles_papyri()):
            raise ValueError('Run scripts/empedocles_papyri.py to refresh the papyrus reader.')
        if (source / 'read/parmenides/poem/index.html').read_text() != parmenides_poem():
            raise ValueError('Run scripts/parmenides_poem.py to refresh the collected poem.')
    if destination == root or destination == source or source in destination.parents or destination in source.parents:
        raise ValueError('Build output must be separate from the source site.')
    if destination.exists() and (not destination.is_dir() or any(destination.iterdir())):
        raise ValueError('Build output must be new or empty; existing files are never overwritten.')
    parser = HomeOrigin()
    parser.feed((source / 'index.html').read_text())
    if parser.origin != 'https://publication.invalid':
        raise ValueError('Expected an unconfigured root-layout publication source.')
    files = []
    is_reader = (source / 'app.js').is_file()
    for path in sorted(source.rglob('*')):
        if path.is_symlink():
            raise ValueError('Symlinks are not publication assets.')
        if not path.is_file():
            continue
        relative = path.relative_to(source)
        if str(relative) == '.nojekyll':
            continue
        if any(part.startswith('.') for part in relative.parts):
            raise ValueError('Unexpected hidden publication asset: ' + str(relative))
        allowed = ((len(relative.parts) == 1 and (str(relative) in ROOT_FILES or (not is_reader and relative.suffix in {'.pdf', '.bib'}))) or
                   (len(relative.parts) > 1 and relative.parts[0] in PUBLIC_DIRECTORIES))
        if not allowed:
            raise ValueError('Unexpected publication asset: ' + str(relative))
        data = transform_file(relative, path.read_bytes(), parser.origin, origin, base_path)
        files.append((relative, data))
    destination.mkdir(parents=True, exist_ok=True)
    for relative, data in files:
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    if is_reader:
        write_chapter_files(destination, base_path)
        subprocess.run(["node", root / "scripts/initial-readings.mjs", destination, base_path], check=True)
        # Reuse the published, preferred editions for readers without JavaScript too.
        mode = one_many.render(destination, base_path).replace(
            '<body class="reader-page thread-page">',
            f'<body class="reader-page thread-page" data-chapter-src="{base_path}data/one-and-many.json">')
        (destination / 'one-and-many/index.html').write_text(mode)
        # Local facsimile paths acquire the Pages project prefix during export.
        corpus_path = Path('data/corpus.json')
        index_path = Path('data/meaning-index.json')
        source_hash = hashlib.sha256((source / corpus_path).read_bytes()).hexdigest()
        index = json.loads((destination / index_path).read_bytes())
        if index['corpusSha256'] != source_hash:
            raise ValueError('Rebuild the English search index for this source corpus.')
        release_hash = hashlib.sha256((destination / corpus_path).read_bytes()).hexdigest()
        if release_hash != source_hash:
            index['corpusSha256'] = release_hash
            (destination / index_path).write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')))
    (destination / '.nojekyll').write_text('')
    if is_reader:
        build_concordance_collection(destination)
    validate_output(destination, origin, base_path)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Build the static publication for the configured GitHub Pages address.')
    parser.add_argument('--base-url', default=os.environ.get('PAGES_BASE_URL'))
    parser.add_argument('--output', default='_site')
    args = parser.parse_args()
    try:
        build(args.base_url, args.output)
    except (ValueError, OSError, ET.ParseError) as error:
        parser.exit(1, str(error) + '\n')
