"""Render Parmenides' collected verse from the reader's credited editions."""
from html import escape
import json
from pathlib import Path
import re

from dictionary_dialog import dictionary_dialog


SITE = Path(__file__).resolve().parents[1] / 'site'
CHAPTER = '/read/parmenides/'
ROUTE = CHAPTER + 'poem/'
NUMBERS = [str(n) for n in range(1, 16)] + ['15a', '16', '17', '18', '19']
LSJ = 'H. G. Liddell, R. Scott and H. S. Jones'


def link(url, label):
    return f'<a href="{escape(url, quote=True)}">{escape(label)}</a>'


def text_blocks(text):
    # Each excerpt opens independently, including excerpts from mid-sentence.
    # Capitalize the display only. The edition retains the translator's casing.
    text = text[0].upper() + text[1:]
    return ''.join(f'<p>{escape(p)}</p>' for p in text.split('\n\n'))


def paragraphs_at(text, starts):
    for start in starts:
        if text.count(' ' + start) != 1:
            raise ValueError(f'Recheck the verse division before {start}')
        text = text.replace(' ' + start, '\n\n' + start)
    return text


def reading_for(passage):
    number = passage['number']
    translator = {'1': 'Arthur Fairbanks', '15a': LSJ, '18': 'Arthur Fairbanks'}.get(number, 'John Burnet')
    choices = [option for option in passage['translations']
               if option['language'] == 'en' and option['reading'].get('translator') == translator
               and option['publicationRights'] == 'cleared-for-reader']
    if len(choices) != 1:
        raise ValueError(f'Check the complete {translator} translation for B{number}')
    reading = choices[0]['reading']
    # The dictionary gloss translates the whole quoted epithet in a longer scholion.
    if number == '15a' and reading['greek'] != 'ὑδατόριζον':
        raise ValueError('Recheck the word attributed to Parmenides in B15a')
    if reading.get('partialTranslation'):
        raise ValueError(f'Incomplete verse translation for B{number}')
    return choices[0]


def passage_html(passage, transmission, part=None):
    number = passage['number']
    option = reading_for(passage)
    reading = option['reading']
    original = [line.strip() for line in reading['greek'].splitlines() if line.strip()]
    english = reading['english']
    german_options = [o for o in passage['translations'] if o['language'] == 'de'
                      and o['reading']['fallbackTranslation']['translator'] == 'Hermann Diels'
                      and o['publicationRights'] == 'cleared-for-reader']
    if len(german_options) != 1:
        raise ValueError(f'Check the Diels edition for B{number}')
    de_option = german_options[0]
    diels = de_option['reading']['fallbackTranslation']
    if diels.get('partial') or de_option['reading'].get('partialTranslation'):
        raise ValueError(f'Incomplete Diels translation for B{number}')
    # Diels inserts verse numbers every five lines, sometimes within a sentence.
    # Limit removal to those markers; retain his substantive parentheses.
    german = re.sub(r'\((?:[1-6]0|[1-5]?5)\) ', '', diels['text'])
    anchor = 'b' + number
    title = 'B' + number
    divisions = ()
    if number == '1':
        # The gate at verse 11 and the goddess's reception at verse 22.
        divisions = (10, 21)
        english = paragraphs_at(english, ('There is the gate', 'The goddess received me'))
        german = paragraphs_at(german, ('Da steht das Tor', 'Da nahm mich die Göttin'))
    if number == '7':
        german = ' '.join(german.split())
    if number == '8':
        # Keep the transition at B8.50, itself part of the continuous quotation.
        transition = 'Here shall I close'
        if len(original) != 61 or not original[49].startswith('ἐν τῶι σοι παύω') or english.count(transition) != 1:
            raise ValueError('Recheck the verse and prose boundary at B8.50')
        before, after = english.split(transition)
        german_boundary = 'Damit beschließe ich'
        if german.count(german_boundary) != 1:
            raise ValueError('Recheck Diels’s translation of B8.50')
        de_before, de_after = german.split(german_boundary)
        if part == 'truth':
            title, original, english = 'B8.1–49', original[:49], before.rstrip()
            divisions = (21, 25, 33, 41)
            german = paragraphs_at(de_before.rstrip(), ('Auch teilbar', 'Aber unbeweglich',
                                                        'Denken und des', 'Aber da eine letzte Grenze'))
        elif part == 'opinions':
            anchor, title, original, english = 'b8-50', 'B8.50–61', original[49:], transition + after
            divisions = (3,)  # Verse 53 introduces the two forms.
            german = paragraphs_at(german_boundary + de_after, ('Denn sie haben ihre Ansichten',))
        else:
            raise ValueError('Both parts of B8 are required')
    source = transmission['options'][option['id']]['witnesses']
    witnesses = []
    for witness in source:
        work = witness['work'].replace('Commentary on On the Heavens', 'On Aristotle’s On the Heavens')
        citation = f"{witness['author']}, {work} {witness['locator']}"
        witnesses.append(link(witness['sourceUrl'], citation))
    if number == '1':
        witnesses.append(link('https://archive.org/details/inaristotelisdec07simp/page/557/mode/1up',
                              'Simplicius, On Aristotle’s On the Heavens 557.25–558.2'))
    if number == '8':
        # Simplicius quotes B8.1–52 and B8.50–61 in different places.
        page, locator = ('38', '38.28–39.9') if part == 'opinions' else ('144', '144.29–146.25')
        witnesses = [link(f'https://archive.org/details/simpliciiinarist09simp/page/{page}/mode/1up',
                          f'Simplicius, On Aristotle’s Physics {locator}')]
    notice = {
        '1': 'Sextus preserves lines 1–30. The final two lines survive in Simplicius.',
        '15a': 'A scholiast on Basil says Parmenides applied this word to the earth. The rest of the verse is lost.',
        '18': 'Caelius Aurelianus preserves these six verses in Latin. The Greek is lost.',
    }.get(number)
    if number == '8' and part == 'truth':
        notice = 'At line 4 the Greek reads “whole of limb.” Diels’s German follows the variant “whole, only-begotten.” The three stars at line 7 mark his proposed gap.'
    edition_anchor = passage['id'] if option['id'] == passage['defaultTranslationId'] else f"edition-{passage['id']}-{option['id']}"
    editions_link = link(f"{CHAPTER}?translation={option['id']}#{edition_anchor}", 'Editions & notes')
    de_edition = de_option['id']
    de_link = link(f"{CHAPTER}?translation={de_edition}#edition-{passage['id']}-{de_edition}", 'Editions & notes')
    translator = 'Liddell–Scott–Jones' if reading['translator'] == LSJ else reading['translator']
    credit = link(reading['translationSourceUrl'], translator)
    ancient_edition = link(reading['sourceUrl'], 'Latin edition' if reading['originalLanguage'] == 'la' else 'Greek edition')
    language = reading['originalLanguage']
    if any(len(text.split('\n\n')) != len(divisions) + 1 for text in (english, german)):
        raise ValueError(f'Recheck the translation paragraphs against the verse in {title}')
    ancient = ''.join('<p>' + '<br>'.join(escape(line) for line in original[start:stop]) + '</p>'
                      for start, stop in zip((0, *divisions), (*divisions, len(original))))
    return f'''<section class="poem-passage" aria-labelledby="{anchor}">
<h3 id="{anchor}"><a href="#{anchor}">{title}</a></h3>
<div class="poem-english" lang="en">{text_blocks(english)}</div>
<div class="poem-german" lang="de">{text_blocks(german)}</div>
<div class="poem-original" lang="{language}">{ancient}</div>
{f'<p class="poem-note">{escape(notice)}</p>' if notice else ''}
<details class="poem-citations"><summary>Sources &amp; editions<span class="visually-hidden"> for {title}</span></summary>
<p>{' · '.join(witnesses)}</p>
<p>{ancient_edition}</p>
<p class="credit-en">{credit} · {editions_link}</p>
<p class="credit-de">{link(diels['sourceUrl'], 'Hermann Diels · 1912')} · {de_link}</p></details>
</section>'''


def render():
    fragments = json.loads((SITE / 'data/corpus.json').read_text())['fragments']
    transmission = json.loads((SITE / 'data/transmission.json').read_text())['entries']
    by_number = {f['number']: f for f in fragments if f['chapter'] == 28}

    def passage(number, part=None):
        record = by_number[number]
        return passage_html(record, transmission[record['id']], part)

    proem = passage('1')
    truth = '\n'.join([*(passage(str(n)) for n in range(2, 8)), passage('8', 'truth')])
    opinions = '\n'.join([passage('8', 'opinions'), *(passage(n) for n in NUMBERS[8:])])
    canonical = 'https://publication.invalid' + ROUTE
    description = 'Read the surviving poem of Parmenides in English or Hermann Diels’s German, with the Greek and Latin witnesses, in Diels–Kranz order.'
    return f'''<!doctype html>
<html lang="en" data-theme="paper">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <meta name="theme-color" content="#e4e7ea">
  <title>Parmenides · The surviving poem · The Presocratic Reader</title>
  <meta name="description" content="{description}">
  <meta property="og:title" content="Parmenides · The surviving poem">
  <meta property="og:description" content="{description}">
  <meta property="og:url" content="{canonical}">
  <link rel="canonical" href="{canonical}">
  <link rel="icon" href="/art/four-roots-tab.png?v=ionic-roots" type="image/png" sizes="32x32">
  <link rel="icon" href="/favicon.svg?v=ionic-roots" type="image/svg+xml" sizes="any">
  <link rel="stylesheet" href="/style.css?v=ionic-roots">
  <link rel="stylesheet" href="{ROUTE}poem.css">
  <script src="/theme.js"></script>
  <script type="module" src="/lsj.js"></script>
</head>
<body class="poem-page">
<a class="skip" href="#main">Skip to poem</a>
<header class="masthead">
  <a class="brand" href="/" aria-label="The Presocratic Reader, home"><span>The Presocratic Reader</span></a>
  <nav aria-label="Main navigation"><a href="/catalogue/">Thinkers</a><a href="/sources/">Ancient sources</a></nav>
</header>
<main id="main" tabindex="-1">
<header class="poem-heading">
  <a class="poem-back" href="{CHAPTER}">← Parmenides</a>
  <h1>The surviving poem</h1>
  <p>The poem survives in quotations by later authors. The numbers follow Diels–Kranz. Each new fragment marks a separate extract, and its original place in the poem is often uncertain.</p>
</header>
<nav class="poem-nav" aria-label="Sections of the poem"><a href="#proem">Proem</a><a href="#truth">Truth</a><a href="#opinions">Mortal opinions</a><a href="#text-note">About the text</a></nav>
<div class="poem-controls">
<fieldset class="poem-language"><legend>Translation</legend>
<input type="radio" name="poem-language" id="poem-en" aria-controls="poem-text" checked>
<label for="poem-en">English</label>
<input type="radio" name="poem-language" id="poem-de" aria-controls="poem-text">
<label for="poem-de"><span lang="de">Deutsch</span> · Diels</label>
</fieldset>
<label><input type="checkbox" id="show-originals" aria-controls="poem-text"> Show Greek and Latin</label>
</div>
<div id="poem-text">
<section aria-labelledby="proem"><h2 id="proem">Proem</h2>
{proem}
</section>
<section aria-labelledby="truth"><h2 id="truth">Truth</h2>
{truth}
</section>
<section aria-labelledby="opinions"><h2 id="opinions">Mortal opinions</h2>
{opinions}
</section>
</div>
<aside id="text-note" class="poem-end" aria-labelledby="text-heading">
<h2 id="text-heading">About the text</h2>
<p>This reading gathers DK 28 B1–B19, including the single word B15a. The turn from truth to mortal opinions comes within B8 itself. John Burnet supplies the English, with Arthur Fairbanks for B1 and B18 and the Liddell–Scott–Jones lexicon for B15a.</p>
<p>Hermann Diels’s German follows his 1912 edition. The ancient text stays fixed. At B1.29 Fairbanks prints “persuasive truth” and Diels reads “well-rounded truth”. B18 also has variant Latin readings. Each translation links to its edition in the {link(CHAPTER, 'fragment reader')}.</p>
<p>Diels prints doubtful and spurious attributions after B19. A further quotation in Proclus overlaps verses attributed to both Parmenides and Empedocles. {link('https://doi.org/10.1515/apeiron-2016-0078', 'Kurfess’s proposed reading')} · {link('/coverage/#extent-28', 'Parmenides coverage')}</p>
</aside>
</main>
{dictionary_dialog(SITE)}
<footer class="site-footer"><nav aria-label="Reader resources"><a class="text-link" href="/catalogue/">Thinkers</a><a class="text-link" href="/sources/">Ancient sources</a><a class="text-link" href="/attribution/#mathematical-figures">Figures</a><a class="text-link" href="/attribution/">Texts &amp; licences</a><a class="text-link" href="/coverage/">Corpus coverage</a></nav><span class="site-credit">Site by Sergiu Alexandru Bîsceanu · <a class="text-link" href="https://github.com/SergiuBisceanu" rel="me">GitHub</a></span></footer>
</body>
</html>
'''


if __name__ == '__main__':
    (SITE / ROUTE.strip('/') / 'index.html').write_text(render())
