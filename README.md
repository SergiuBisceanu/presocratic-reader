# The Presocratic Reader

By Sergiu Alexandru Bîsceanu.

Read the early Greek philosophers in Diels–Kranz order. Choose an edition per passage or apply a language to a chapter from **Reading tools**. Both controls keep the ancient text in place. Where an edition used a different witness or translated an excerpt, its source is available in the notes. Search translations by wording in six languages, search English by paraphrase, compare editions, or select a Greek word for its LSJ entry. The ancient-source directory connects passages to the authors and works that preserve them.

Every included DK reference has English. Published translations can be compared side by side. AI translations in English, Spanish and Portuguese carry three passage-specific checks and links to their sources. Where a quotation can be isolated, the original and translation open on the quoted words. **Full source context** restores the preserving author’s account. Diels’s German appears among the editions when transcribed. **Diels in print** opens the documented page for other entries.

[Read the site](https://sergiubisceanu.github.io/presocratic-reader/) · [Texts and licences](site/attribution/index.html) · [Third-party notices](site/licences.txt)

## Local preview

From the repository root, run `python3 -m http.server --directory site` and open [localhost:8000](http://localhost:8000/). The reading pages also include the texts, alternate editions and source notes as static HTML.

To check a release, build into a new or empty directory. The build verifies internal links, fragment anchors, translation credits, source records and the English search index.

```sh
python3 scripts/build-pages.py --base-url https://sergiubisceanu.github.io/presocratic-reader/ --output _site
```
