// Hints address the learner. A matching parser tag suggests a question to
// investigate and cannot decide which construction a passage actually uses.
// Lesson numbers refer to Jeff Rydberg-Cox's online First Greek Book at UMKC.
const topics = [
  ['nominative', 3, 'Often the subject. Look for a verb that agrees with it.'],
  ['genitive', 3, 'Try “of” or “from”. What other word does this form depend on?'],
  ['dative', 3, 'Look for a recipient, a means or a location. Try “to”, “with” or “in”.'],
  ['accusative', 3, 'Often the direct object. Check whether a preposition governs it instead.'],
  ['vocative', 3, 'Someone or something is being addressed directly.'],
  ['dual', 3, 'A form for two. Look for a pair in the passage.'],
  ['article', 3, 'Look for a noun or adjective with the same case, number and gender. An article can also introduce a whole phrase.'],
  ['preposition', 24, 'Find its object. The case of the object can change the sense of the preposition.'],
  ['particle', 0, 'A short word can signal a contrast, a connection or a shift of emphasis. Check the preceding clause.'],
  ['adverb', 64, 'Which action or quality does it modify?'],
  ['comparative', 59, 'Look for the two things being compared.'],
  ['superlative', 59, 'Does this mean “most” in a group, or simply “very”?'],
  ['participle', 52, 'A verb form that also agrees like an adjective. Find a noun or pronoun matching its case, number and gender.'],
  ['infinitive', 49, 'A verb form without person or number. Try “to…” and look for the word introducing the action.'],
  ['indicative', 5, 'The usual mood for statements and direct questions.'],
  ['subjunctive', 32, 'Look for a purpose, a condition or a suggestion such as “let us…”.'],
  ['optative', 38, 'Look for a wish, a possibility or a verb of reporting in the past.'],
  ['imperative', 43, 'A command or request. Who is meant to carry it out?'],
  ['middle', 5, 'The subject is often closely involved in the result. Check the dictionary for a distinct middle sense.'],
  ['passive', 21, 'The subject undergoes the action. Is the agent named?'],
  ['active', 5, 'With an action verb, the subject typically performs the action.'],
  ['present', 5, 'Often presents an action in progress or as a habit. Outside the indicative, check the context for time.'],
  ['imperfect', 7, 'A past action seen in progress or as repeated. Try “was doing” or “used to do”.'],
  ['aorist', 10, 'Views an action as a whole. In the indicative it usually refers to the past.'],
  ['future', 10, 'Often points to what will happen or what someone intends.'],
  ['perfect', 12, 'Look for a state resulting from an earlier action.'],
  ['pluperfect', 12, 'Look for a state that already held at some point in the past.']
];

export function grammarHelp(analyses) {
  const labels = new Set(analyses.flatMap(text => text.split(/ · |\//)));
  const matches = topics.filter(([term]) => labels.has(term));
  if (!matches.length) return '';
  const items = matches.map(([term,lesson,tip]) => {
    const title = term[0].toUpperCase() + term.slice(1);
    const link = lesson ? `<a href="https://daedalus.umkc.edu/FirstGreekBook/JWW_FGB${lesson}.html"
      target="_blank" rel="noopener noreferrer" aria-label="${title}, First Greek Book lesson ${lesson} (opens in a new tab)">${title} ↗</a>` : title;
    return `<div><dt>${link}</dt> <dd>${tip}</dd></div>`;
  }).join('');
  return `<details class="grammar-help">
    <summary>What do these grammar terms mean?</summary>
    <p>Use the context to test each possibility. Links open lessons in White’s <cite>First Greek Book</cite> at UMKC.</p>
    <dl>${items}</dl>
  </details>`;
}
