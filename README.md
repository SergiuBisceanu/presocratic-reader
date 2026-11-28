# The Presocratic Reader

By Sergiu Alexandru Bîsceanu.

Read the early Greek philosophers in Diels–Kranz order. Switching translations keeps the passage’s original text in place. Where an edition used a different witness or translated an excerpt, its source is available in the notes. Search English translations by wording or paraphrase, compare editions, or select a Greek word for its LSJ entry. The ancient-source directory connects passages to the authors and works that preserve them.

Every included DK reference has English. Complete historical English editions appear first when available. A complete reading opens ahead of a historical excerpt. AI translations are labelled, with the source edition and three per-passage checks in the notes. The coverage register links editorial referrals and documents rejected attributions. German, French, Italian and Spanish editions remain selectable. Corrections and source enquiries are welcome through this repository’s Issues.

[Read the site](https://sergiubisceanu.github.io/presocratic-reader/) · [Texts and licences](site/attribution/index.html) · [Third-party notices](site/licences.txt)

## Local preview

From the repository root, run `python3 -m http.server --directory site` and open [localhost:8000](http://localhost:8000/). The reading pages also include the texts, alternate editions and source notes as static HTML.

To check a release, build into a new or empty directory. The build verifies internal links, fragment anchors, translation credits, source records and the English search index.

```sh
python3 scripts/build-pages.py --base-url https://sergiubisceanu.github.io/presocratic-reader/ --output _site
```
