"""Offline editorial tool. No models or Python dependencies ship to the browser.

Use Python 3.12 and spaCy 3.8.21. Give the paths to the two spaCy data
directories in the order below. Use node scripts/greek-passages.mjs on stdin,
and pass the resulting JSON to scripts/check-greek.py. Only the standard
spaCy components operate on the reader's pretokenized Greek. No model-specific
code, custom tokenizer, remote service or frequency-based lookup is needed.
"""
import json
import sys
import unicodedata
import spacy
from spacy.tokens import Doc
import numpy as np

models = [
    ('latincy/grc_dep_web_sm', '3.8.4', '71e9a957ed8b886eac874e4b54a159fe003cfb0b'),
    ('chcaa/grc_odycy_joint_sm', '0.7.0', '5737617d53b012a62f017a383b8469a6a5b9f5d9')
]


def tag(nlp, tokens):
    doc = nlp(Doc(nlp.vocab, words=tokens))
    scores = nlp.get_pipe('morphologizer').model.predict([doc])[0]
    # Compare top two scores within each model. These are not probabilities.
    top = np.partition(scores, -2, axis=1)
    return [[unicodedata.normalize('NFC', t.lemma_), t.pos_, t.morph.to_dict(),
             round(float(top[t.i, -1] - top[t.i, -2]), 2),
             t.dep_, t.head.i - t.i] for t in doc]


def sentences(tokens):
    start = 0
    for i, t in enumerate(tokens):
        if t == '.' or i - start >= 180 and t == ',':
            if i > start:
                yield start, tokens[start:i+1]
            start = i + 1
    if start < len(tokens):
        yield start, tokens[start:]


if __name__ == '__main__':
    passages = json.load(sys.stdin)
    if len(sys.argv) != 3:
        sys.exit('Supply the greCy and OdyCy spaCy directories.')
    for directory, (name, version, _) in zip(sys.argv[1:], models):
        nlp = spacy.load(directory, config={'nlp': {
            'after_creation': None, 'tokenizer': {'@tokenizers': 'spacy.Tokenizer.v1'}}},
            exclude=['tokenizer', 'lookup_lemmatizer', 'frequency_lemmatizer', 'senter'])
        if nlp.meta['version'] != version:
            sys.exit('Expected ' + name + ' ' + version)
        for passage in passages.values():
            tokens = passage['tokens']
            predicted = [None] * len(tokens)
            for i, sentence in sentences(tokens):
                if len(sentence) >= 2:
                    predicted[i:i+len(sentence)] = tag(nlp, sentence)
            passage.setdefault('predictions', []).append([predicted[i] for i in passage['positions']])
    json.dump({'models': models, 'passages': passages}, sys.stdout, ensure_ascii=False)
