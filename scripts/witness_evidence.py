"""Place reviewed lexical and disputed evidence in the static chapter appendices."""
import argparse
from html import escape
import json
from pathlib import Path
import re

SITE = Path(__file__).resolve().parents[1] / 'site'
CARD = re.compile(r'((?:<span id="[^"]+" aria-hidden="true"></span>)?)'
                  r'(<article class="fragment [^"]*" id="([^"]+)"[^>]*>.*?</article>)', re.S)
NOTE = re.compile(r'<p class="witness-evidence"[^>]*>.*?</p>', re.S)
START, END = '<!-- reviewed evidence begins -->', '<!-- reviewed evidence ends -->'
SUPPLEMENT = '<details class="original-edition-sources">'
LABELS = {'words': 'Words and expressions', 'testimony': 'Indirect and disputed evidence',
          'quotations': 'Additional quotations', 'sayings': 'Attributed sayings',
          'anacharsis': 'Anacharsis the Scythian', 'banquet': 'Anacharsis in Plutarch’s dialogue'}
INTRO = {
    'anacharsis': 'Ἀνάχαρσις · Sixth century BCE. Some lists include him among the Seven Sages. '
                  'His writings are lost. These sayings and anecdotes come from later authors.',
    'banquet': 'In the Dinner of the Seven Wise Men, Plutarch imagines Anacharsis in conversation '
               'with the sages, Aesop and their hosts.'
}
STATUS = {'uncertain': 'Uncertain attribution', 'spurious': 'Spurious attribution',
          'reassigned': 'Reassigned', 'indirect': 'Indirect testimony'}
FORMS = {'word': 'Isolated word', 'terms': 'Separate terms', 'expression': 'Expression',
         'report': 'Reported usage', 'quotation': 'Quotation'}


def group_for(entry):
    if entry['attribution'] != 'named' or entry['kind'] == 'report':
        return 'testimony'
    return 'passage' if entry['kind'] == 'quotation' else 'words'


def witness_note(entry, group):
    label = STATUS.get(entry['attribution']) or FORMS[entry['kind']]
    return (f'<p class="witness-evidence" data-group="{group}"><strong>{label}.</strong> '
            f'{escape(entry["note"])} <a href="{escape(entry["sourceUrl"], quote=True)}" '
            f'rel="external">{escape(entry["witness"])}</a></p>')


def group_cards(section, register, order, supplements):
    matches = list(CARD.finditer(section))
    if not matches or not any(m[3] in register or m[3] in supplements for m in matches) and START not in section:
        return section
    if START in section:
        start, end = section.index(START), section.index(END) + len(END)
    else:
        start, end = matches[0].start(), matches[-1].end()
        for first, second in zip(matches, matches[1:]):
            if section[first.end():second.start()].strip():
                raise ValueError(f'Unexpected markup between {first[3]} and {second[3]}')
    regular = []
    groups = {key: [] for key in LABELS}
    for match in sorted(matches, key=lambda match: order[match[3]]):
        alias, card, key = match.groups()
        card = NOTE.sub('', card)
        if key in supplements:
            groups[supplements[key]].append(alias + card)
        elif key in register:
            entry = register[key]
            group = group_for(entry)
            # Keep the attribution caveat ahead of any later illustration.
            cut = card.find('<figure class="argument-figure">')
            if cut < 0:
                cut = card.index('<div class="parallel-text">')
            destination = regular if group == 'passage' else groups[group]
            destination.append(alias + card[:cut] + witness_note(entry, group) + card[cut:])
        else:
            regular.append(alias + card)
    # Give long chapters a direct route to each appendix, including without JavaScript.
    toc = []
    for group, cards in groups.items():
        if cards:
            first = CARD.search(cards[0])[3]
            toc.append(f'<a href="#{escape(first)}">{LABELS[group]} ({len(cards)})</a>')
    prefix = section[:start]
    prefix = re.sub(r'<nav class="chapter-appendices"[^>]*>.*?</nav>', '', prefix, flags=re.S)
    if toc:
        navigation = '<nav class="chapter-appendices" aria-label="Chapter appendices">' + ''.join(toc) + '</nav>'
        if '<div class="coverage-line">' in prefix:
            prefix = re.sub(r'(<div class="coverage-line">.*?</div>)', lambda m: m[0] + navigation, prefix, count=1, flags=re.S)
        else:
            prefix += navigation
    output = list(regular)
    for group, cards in groups.items():
        if cards:
            opened = '' if regular else ' open'
            intro = f'<p class="reader-summary">{escape(INTRO[group])}</p>' if group in INTRO else ''
            output.extend([f'<details class="witness-section"{opened}><summary>{LABELS[group]} '
                           f'<span>({len(cards)})</span></summary>', intro, *cards, '</details>'])
    return prefix + START + ''.join(output) + END + section[end:]


def sync(check):
    data = SITE / 'data'
    register = json.loads((data / 'lexical-witnesses.json').read_text())['entries']
    records = [row for name in ('corpus', 'originals')
               for row in json.loads((data / (name + '.json')).read_text())['fragments']
               if not row.get('aliasOf')]
    order = {row['id']: index for index, row in enumerate(records)}
    supplements = {r['id']: r['supplement'] for r in records if r.get('supplement')}
    for row in records:
        if row.get('speaker') == 'Anacharsis':
            supplements[row['id']] = 'banquet' if row.get('literaryDialogue') else 'anacharsis'
    for key, entry in register.items():
        if (entry['kind'] not in FORMS or entry['attribution'] not in {'named', *STATUS}
                or not entry['witness'] or not entry['note'] or not entry['sourceUrl'].startswith('https://')):
            raise ValueError(f'Incomplete or unknown evidence for {key}')
    if not register.keys() <= order.keys():
        raise ValueError(f'Unmatched witness records: {register.keys() - order.keys()}')
    marked = set()
    for path in (SITE / 'read').glob('*/index.html'):
        page = path.read_text()
        revised = SUPPLEMENT.join(group_cards(part, register, order, supplements) for part in page.split(SUPPLEMENT))
        for card in CARD.finditer(revised):
            if NOTE.search(card[2]):
                marked.add(card[3])
        if revised != page:
            if check:
                raise ValueError(f'Run scripts/witness_evidence.py to update {path}')
            path.write_text(revised)
    if marked != register.keys():
        raise ValueError(f'Witness notes and chapter pages differ: {marked ^ register.keys()}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    sync(parser.parse_args().check)
