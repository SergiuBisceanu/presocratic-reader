"""Cross-check greCy and OdyCy with Stanza's Perseus model, offline.

Python 3.12, stanza 1.15.1, torch 2.9.1, resources 1.15.0, grc/default_fast.
Supply tag-greek.py's JSON on stdin. All three analyses use identical
word positions, including punctuation, with no learned retokenization.
"""
import json
import sys
import unicodedata

import stanza
import torch


def check(passages, directory):
    torch.set_num_threads(3)
    pipe = stanza.Pipeline('grc', dir=directory, package='default_fast',
                           processors='tokenize,pos,lemma,depparse',
                           tokenize_pretokenized=True, use_gpu=False,
                           download_method=None)
    batch = []
    destinations = []
    for passage in passages.values():
        tokens = passage['tokens']
        target = [None] * len(tokens)
        passage['check'] = target
        start = 0
        for i, t in enumerate(tokens):
            if t == '.' or (i - start >= 180 and t == ',') or i == len(tokens) - 1:
                if i > start:
                    batch.append(tokens[start:i+1])
                    destinations.append((target, start))
                start = i + 1

    for offset in range(0, len(batch), 64):
        texts = batch[offset:offset+64]
        doc = pipe(texts)
        assert len(texts) == len(doc.sentences)
        for i, sentence in enumerate(doc.sentences):
            target, start = destinations[offset+i]
            assert [w.text for w in sentence.words] == texts[i]
            for w in sentence.words:
                feats = dict(part.split('=', 1) for part in (w.feats or '').split('|') if part)
                target[start+w.id-1] = [
                    unicodedata.normalize('NFC', w.lemma or ''), w.upos, feats, None,
                    w.deprel if w.head else 'ROOT', w.head - w.id if w.head else 0
                ]

    for passage in passages.values():
        raw = passage.pop('check')
        passage['predictions'].append([raw[i] for i in passage['positions']])


if __name__ == '__main__':
    data = json.load(sys.stdin)
    check(data['passages'], sys.argv[1])
    data['models'].append(['stanfordnlp/stanza-grc', '1.15.0', 'perseus_nocharlm'])
    json.dump(data, sys.stdout, ensure_ascii=False)
