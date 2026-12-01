# The Presocratic Reader

By Sergiu Alexandru Bîsceanu.

Read the early Greek philosophers in Diels–Kranz order. Choose an edition per passage or select a language or Hermann Diels for the chapter from **Reading tools**. Both controls keep the ancient text in place. **Translations** in each chapter lists the passages available in each language and in Diels’s German, including when JavaScript is off. Where an edition used a different witness or translated an excerpt, its source is available in the notes. Search translations by wording in six languages, search English by paraphrase, compare editions, or select a Greek word for its LSJ entry. The ancient-source directory connects passages to the authors and works that preserve them.

[Parmenides’ surviving poem](https://sergiubisceanu.github.io/presocratic-reader/read/parmenides/poem/) gathers the twenty DK texts in English and Hermann Diels’s German, with the Greek and Latin witnesses alongside. The [Empedocles papyri](https://sergiubisceanu.github.io/presocratic-reader/read/empedocles/papyri/) present the surviving Strasbourg and Cairo columns with line-aligned English, marked gaps and links to the witnesses. The chapter appendices identify isolated words, separately quoted expressions and disputed attributions. Each note links to the witness or printed edition. The [coverage inventory](https://sergiubisceanu.github.io/presocratic-reader/coverage/#extent) explains the limits of DK and links to later papyrus discoveries. It also records work titles, bibliographic notices and testimony that supplies no identifiable passage. The reader keeps attested quotations, individual words, and passages transmitted indirectly. Every included DK reference has English. Published translations can be compared side by side. AI translations in English, Spanish and Portuguese carry three passage-specific checks and links to their sources. Where a quotation can be isolated, the original and translation open on the quoted words. **Full source context** restores the preserving author’s account. **Hermann Diels · German** selects his available translations, including excerpts from his other publications. **Diels in print** explains the edition evidence for entries without his German.

[Read the site](https://sergiubisceanu.github.io/presocratic-reader/) · [Texts and licences](site/attribution/index.html) · [Third-party notices](site/licences.txt)

## Local preview

From the repository root, run `python3 -m http.server --directory site` and open [localhost:8000](http://localhost:8000/). The reading pages also include the texts, alternate editions and source notes as static HTML.

To check a release, build into a new or empty directory. The build verifies internal links, fragment anchors, translation credits, source records and the English search index.

```sh
python3 scripts/build-pages.py --base-url https://sergiubisceanu.github.io/presocratic-reader/ --output _site
```
