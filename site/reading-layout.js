// Reviewed openings at the divisions in the facing ancient text. Each phrase
// belongs to this translation; an excerpt or a reordered rendering can have
// different boundaries from another edition of the same fragment.
const paragraphStarts = {
  // Teichmüller’s German follows the same arguments in the main and 1922 readers.
  'de-7f7453f87c92f2d8': [
    "Ich selber nun", "Also auch Unmässigkeit", "Und dass die Landwirthschaft",
    "Ferner dass die eisernen", "In den Wettkämpfen also", "Und so (verhält es sich)", "Auch im Kriege",
    "Also Ilion’s Eroberung", "Eine andere Rede aber", "Ich glaube nun, er",
    "Wie aber, hast Du Deinen Verwandten", "Wohlan, antworte mir", "Es steht nichts im Wege",
    "Ich will auch auf das Einzelne", "Und dasselbe gilt auch"
  ],
  'de-6d5b7be0b092f20e': [
    "Auch ich werde mich", "Und dass sich die Weiber", "Und eheliche Gemeinschaft",
    "Und mit ihrem eigenen Manne", "Und sich zu putzen", "Und den Freunden wohlzuthun",
    "Und die Freunde und Mitbürger", "Ich will aber jetzt zu Dem", "Und dass die Kinder",
    "Bei den Thessaliern", "Den Macedoniern", "Bei den Thraciern", "Die Massageten", "Die Perser halten",
    "Den Lydern", "Die Aegypter", "Und ich glaube, dass wenn alle Menschen",
    "Ich werde aber auch ein paar Verse", "Um das Gesagte zusammenzufassen",
    "Es wird aber auch vom Sittlich-Hässlichen", "Und wenn sie einen schönen Mann",
    "Und dies will ich nun", "(Denn wenn es schön ist", "In Lacedämon gilt es für schön",
    "Sie geben nämlich an", "Wenigstens wenn sie Pferde", "Also statt des Hässlichen"
  ],
  'de-f0481f8e8aebbe2b': [
    "Und erstens werde ich sagen", "Also ist es nun recht", "Z. B. gleich, wenn", "Wie sollte es ferner",
    "Aber der Meineid?", "Ich wenigstens glaube das nicht", "Die privaten Schatzhäuser",
    "Auch die liebsten Angehörigen", "Ich werde mich zu den Künsten", "Ich will auch Verse",
    "Das war von altersher", "Hiergegen wird nun umgekehrt", "Nun zu einem anderen Falle",
    "Und hierüber nun genug", "Denn (sie wollen)", "Sie führen aber Künste"
  ],
  'de-4173b6379b46a3e0': [
    "Wiederum bin auch ich", "Z. B. Du beschuldigst", "Denn wahrhaftig, wenn wir", "Offenbar ist also",
    "Man sagt aber auch", "Gemäss ihrer Erklärung", "Folglich liegt es wieder",
    "Sie räumen auch selber ein"
  ],
  'de-55a4a8cd0cc5469a': [
    "Und erstlich nennen sie", "Und wahrhaftig auch dasselbige Ding", "Das Talent ist schwerer",
    "Und es lebt derselbe Mensch", "Diejenigen nun, welche sagen", "1. Denn wenn sie einer fragte",
    "2. Denn auch aus dem", "3. Auch unverständlich", "Und wenn sie dies sagen",
    "Ich aber glaube, dass die Dinge", "Dies war nun verschieden", "Da dies nun, ohne",
    "Wenn einer von Zehn", "4. Was nun das anbetrifft"
  ],
  'de-9d686c68910d8248': [
    "1. dass es nicht möglich", "2. Ein anderer ist", "3. Ein Dritter", "4. Ein Vierter",
    "5. Ein Fünfter", "Ich aber halte diese Behauptung", "oder was wären die Anaxagoreer",
    "Und wenn einer (seine Söhne", "4. Viertens", "Es giebt auch eine Art",
    "Wenn es einem aber nicht glaublich", "Nicht ich habe die Behauptung"
  ],
  'de-0d5353741169641a': [
    "Wenn nämlich einer ihn fragte", "Und warum riefen wir", "Ebenso auch bei den musischen Spielen",
    "Sie sagen aber, es sei", "Aber das Volk selbst"
  ],
  'de-18c3d6bd6e6cf035': [
    "1. Und erstens", "2. Ferner", "Denn wer richtig sprechen soll", "denn er versteht die Künste",
    "Es muss aber, wer richtig reden soll", "Sicherlich, wenn er dies weiss", "Man muss (z. B.)",
    "Wer zu richten versteht", "Er muss aber auch alle Gesetze", "Denn das Gesetz in der Musik",
    "Denn wer von allen Dingen", "kurz er muss, gefragt"
  ],
  'de-1d50d7aff2528753': [
    "1. Dies besteht darin", "2. Zweitens", "3. Drittens", "Anderes Beispiel", "Den Sachinhalt"
  ],
  'it-aa51ded744393': ['Poichè i misteri'], // Heraclitus B14: Clement's two quotations.
  'de-hermann-diels-23-b-57': ['Der Mensch hat seine Berechnung'],
  'de-hermann-diels-28-b-8': ['Auch teilbar', 'Aber unbeweglich', 'Denken und des', 'Aber da eine letzte Grenze', '(50) Damit beschließe ich', 'Denn sie haben ihre Ansichten'],
  'fr-7c18321fb8547': ['Il n’est pas non plus divisé', 'Mais il est immobile', 'C’est une même chose', 'Mais, puisqu’il est parfait', 'J’arrête ici le discours', 'On a constitué pour la connaissance'],
  'en-5aa18c19a4e9b9ac': ['These are the definitions'], // Philolaus B6: Greek and Latin witnesses.
  'fr-c25cf612a59b5': ['Voici quelles définitions'],
  'de-hermann-diels-47-b-3': ['Aufruhr dämpfts'],
  'en-4e71c434204da93d': ['When the art of reflexion was discovered'], // Archytas B3.
  'fr-ruelle-berthelot-1887-68-b-300': ['« La nature jouit'],
  'en-d6a8fa9feafe3e7d': ['the Smyrnaeans', 'a black bull'], // Metrodorus B6: source introduction and quoted rite.
  'en-6cfddd039a26b15e': ['There are also antipodes', 'The sun, the moon', 'All things live', 'First congealing', 'The soul of man', 'The veins, arteries', 'The whole air', 'Right has the force'],
  'de-otto-apelt-58-b-1a': ['Auch Antipoden', 'Sonne, Mond', 'Es lebe nämlich alles', 'Ihre Gestalt erhalte', 'Die menschliche Seele', 'Bänder der Seele', 'Das ganze Luftreich', 'Der Gerechte sei'],
  'en-historical-73-b-5': ['They say moreover', 'And that Apollo', 'At this time of his appearance'],
  'fr-237bb959a8b1c532': ['On ajoute encore', 'Apollon passe', 'On voit ce dieu'],
  'fr-c7834a77cacdca3b': ['Ce sont là les dieux', 'Ainsi tout est compris', 'Les Égyptiens ont divinisé', 'Ils ont donné à l’esprit', 'Ils ont nommé le feu', 'La terre, étant', 'L’eau fut appelée', 'Enfin, l’air', 'Ils disent que ces cinq', 'Les dieux ont eu des enfants terrestres', 'De ces rois,', 'Quelques prêtres', 'Après Vulcain'],
  'en-j-h-freese-1926-82-b-16': ['you have sown shame'], // Gorgias: two separately quoted expressions.
  // Xenophon, Memorabilia 2.1.21–33, the choice of Heracles in Dakyns.
  'en-03340a8fba9797e1': ['and as he there sat musing', '"Now when these two', 'In the first place', 'and if ever the suspicion', '"Heracles hearing', '"But just then the other', 'Know then that among things', '"At this point', '"Then spoke Virtue', 'Immortal, thou', 'But my companionship', 'To my friends is given'],
  'en-thomas-moore-johnson-1907-89-s-2': ['For if to the attainment', 'For it is not agreeable', 'and at the same time they do not doubt', 'Subdued by facts', 'Moreover, the much and long time', 'And in the art of speaking', 'But in a short time censure'],
  'en-c0b7a856bbe99356': ['The youth began by asking'] // Prodicus: keep the marked lacuna between excerpts.
};

// Prose quotations sometimes join several pieces in one paragraph with
// deliberate line breaks. Put those breaks at the corresponding words.
const lineStarts = {
  'en-a9f333cad25251b1': ['Nor does it suffer pain', 'for it is not possible for what is rare'],
  'de-hermann-diels-30-b-7': ['(4) Auch empfindet', 'Denn das Dünne'],
  'fr-8feaf461225be': ['Il ne souffre pas', 'car le dilaté ne peut'],
  'it-f512fb42acbcc': ['[4] E nemmeno', 'Il sottile infatti'],
  'en-2a26a850dae79c63': ['and yet we believe that what is warm', 'It is clear, then,'],
  'de-hermann-diels-30-b-8': ['(3) Und doch scheint', '(5) Es liegt also'],
  'fr-7611da075b1a4': ['le chaud nous semble', 'Il est donc clair'],
  'en-b27c5f5247fc57f8': ['The shrill sounds are the result'],
  'de-hermann-diels-47-b-1': ['Daß nun also die hohen Töne'],
  'fr-1ca8d203a6b23': ['Que les sons aigus soient le résultat'],
  'en-b9c72e4d6de65c61': ['But before they were separated'],
  'de-hermann-diels-59-b-4': ['Vor dieser Ausscheidung nun'],
  'fr-004a7f16a4d6e': ['Avant la distinction']
};

// The Orphic tablet changes voice, Losacco quotes two papyrus columns,
// Xenophanes switches from a programmatic line across a lacuna to a story,
// and Critias assigns the speeches to Theseus and Heracles.
const separatedPassages = new Set(['1-B-18','21-B-7','88-B-15a']);

const paragraphBreak = /<\/p>\s*<p>/g;
const lineBreak = /<br\s*\/?\s*>/g;

function divideAt(markup, starts, separator, preserveLines) {
  let body = markup.slice(3, -4).replace(paragraphBreak, ' ');
  if (!preserveLines) body = body.replace(lineBreak, ' ');
  const sections = [];
  for (const phrase of starts) {
    const offset = body.indexOf(phrase);
    // If a future edition changes wording, retain its supplied layout intact.
    if (offset <= 0) return markup;
    sections.push(body.slice(0, offset).trimEnd().replace(/<br>$/, ''));
    body = body.slice(offset);
  }
  sections.push(body);
  return '<p>' + sections.join(separator) + '</p>';
}

export function alignTranslationMarkup(reading, markup) {
  if (!reading.greekHtml || !markup.startsWith('<p>') || !markup.endsWith('</p>')) return markup;
  const id = reading.selectedTranslationId || reading.defaultTranslationId;
  const starts = paragraphStarts[id];
  if (starts) {
    // The German Dissoi Logoi quotes verse within prose. In the third
    // argument the edition wraps the individual verse lines in paragraphs.
    if (id === 'de-f0481f8e8aebbe2b') {
      markup = markup.replace(/<\/p>\s*<p>(?=Ich kannte einen Mann|Auch, dass er dies gewaltsam|Vom gerechten Truge|Eine Lüge zur rechten Zeit)/g, '<br>');
    }
    const preserveLines = ['de-6d5b7be0b092f20e', 'de-f0481f8e8aebbe2b', 'fr-7c18321fb8547'].includes(id);
    return divideAt(markup, starts, '</p><p>', preserveLines);
  }
  if (lineStarts[id]) return divideAt(markup, lineStarts[id], '<br>', false);
  if (reading.greekHtml.indexOf('</p>') !== reading.greekHtml.lastIndexOf('</p>')) return markup;
  // In a single original paragraph, remove space between the translator's
  // subdivisions. Preserve verse and speaker changes as lines.
  const hasLines = markup.includes('<br') || separatedPassages.has(reading.id);
  return markup.replace(paragraphBreak, hasLines ? '<br>' : ' ');
}

// Keep each language in its own continuous text tree for dictionary offsets,
// copying and printing. Only full readings with corresponding divisions share
// grid rows. An excerpt or a version joining sections keeps its own layout.
export function pairParagraphs(article) {
  const parallel = article.querySelector(':scope > .parallel-text');
  if (!parallel || parallel.hasAttribute('data-pairs')) return;
  const [original, translation] = parallel.children;
  const count = original.children.length;
  if (count < 3 || original.textContent.length < 500 ||
      ![...original.children].every(node => node.matches('p'))) return;
  // Set these once even when the first edition opened is an excerpt.
  if (!original.firstElementChild.style.getPropertyValue('--paragraph')) {
    [...original.children].forEach((p,i) => p.style.setProperty('--paragraph', i+1));
  }
  if (parallel.hasAttribute('data-excerpt')) return;
  const text = [...translation.children].filter(node => !node.matches('.source-label,.edition-scope-note'));
  if (text.length !== count || !text.every(node => node.matches('p'))) return;
  text.forEach((p,i) => p.style.setProperty('--paragraph', i+1));
  parallel.dataset.pairs = count;
  parallel.style.setProperty('--pairs', count);
  parallel.style.setProperty('--after-text', translation.children.length - count);
}

// Paragraph indices are local reading aids, never ancient section numbers.
export function paragraphAt(article, line) {
  const pair = article?.querySelector(':scope > [data-pairs]');
  if (!pair) return;
  let latest;
  for (const column of pair.children) {
    if (!column.getClientRects().length) continue;
    let lo = 0, hi = Number(pair.dataset.pairs);
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (column.children[mid].getBoundingClientRect().top <= line+1) lo = mid+1;
      else hi = mid;
    }
    if (!lo) continue;
    const rect = column.children[lo-1].getBoundingClientRect();
    if (latest && (latest.top > rect.top || (latest.top === rect.top && latest.bottom >= line))) continue;
    latest = {paragraph:lo, side:column === pair.firstElementChild ? 'original' : 'translation',
      top:rect.top, bottom:rect.bottom};
  }
  return latest && latest.bottom >= line-48 ? latest : undefined;
}

export function paragraphTarget(article, number, side) {
  const pair = article?.querySelector(':scope > [data-pairs]');
  if (!pair || !Number.isInteger(number) || number < 1 || number > Number(pair.dataset.pairs)) return;
  const preferred = side === 'translation' ? pair.lastElementChild : pair.firstElementChild;
  const column = preferred.getClientRects().length ? preferred :
    [...pair.children].find(node => node.getClientRects().length);
  return column?.children[number-1];
}
