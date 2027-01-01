import {findEdition, passageReference} from './reader-edition.js';
import {contextFor, editorialMask} from './context.js';
import {dictionaryQuery, readingWords} from './lsj.js';

// Search the default originals in the included reading collection.
// Dictionary candidates and passage-specific readings stay in separate indexes.
// This module has no DOM, network, storage or corpus mutation side effects.

const own = (object, key) => object && Object.hasOwn(object, key) ? object[key] : undefined;
const unique = values => [...new Set(values)];
export const foldGreek = text => String(text ?? '').replace(/[’᾽᾿ʼ]/g, "'").normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replace(/ς/g, 'σ').normalize('NFC').trim();
const exactGreek = text => String(text ?? '').replace(/[’᾽᾿ʼ]/g, "'").normalize('NFC').toLowerCase().replace(/ς/g, 'σ').trim();
export function tokenizeGreek(text) {
  // Use the reader's restored words and keep offsets in the printed Greek.
  return readingWords(String(text ?? '')).map(({word,index,end}) => ({form:word, start:index, end, folded:foldGreek(word)}));
}

function betweenWords(text,tokens) {
  let rest='',offset=0;
  for(const token of tokens){rest+=text.slice(offset,token.start);offset=token.end;}
  return rest+text.slice(offset);
}

function sequenceError(text,tokens) {
  if(!text)return '';
  if(!tokens.length || /[\p{L}\p{N}]/u.test(betweenWords(text,tokens)))return 'Enter Greek words only.';
  if(tokens.some((token,i)=>i && !contiguous(text,tokens[i-1],token)))return 'Enter a sequence without gaps or sentence breaks.';
  return '';
}

export const grammarOptions = Object.freeze({
  case: ['nom','gen','dat','acc','voc'],
  number: ['sg','dual','pl'],
  tense: ['pres','imperf','fut','aor','perf','plup','futperf'],
  mood: ['ind','subj','opt','imperat','inf','part'],
  voice: ['act','mid','pass','mp'],
  gender: ['masc','fem','neut']
});

function validGrammar(filters = {}) {
  return Object.entries(grammarOptions).flatMap(([key, allowed]) => allowed.includes(filters?.[key]) ? [[key, filters[key]]] : []);
}
function analysisMatches(analysis, filters) {
  const tags = new Set(String(analysis).split(/\s+/).flatMap(token => token.split('/')));
  return filters.every(([,value]) => tags.has(value));
}
function dictionaryCandidates(dictionary, form) {
  const exact = String(form).normalize('NFC');
  let records = own(dictionary.forms, exact), match = 'exact';
  if (!records?.length) { records = own(dictionary.fallbackForms, exact); match = 'folded'; }
  if (!records?.length) {
    const forms = own(dictionary.foldedForms, foldGreek(exact)) || [];
    records = forms.flatMap(key => own(dictionary.forms, key) || []); match = 'folded';
  }
  const candidates = new Map();
  for (const record of records || []) {
    const entry = own(dictionary.entries, record.entryId);
    if (!entry || !entry.headword) continue;
    const found = candidates.get(record.entryId) || {entryId:record.entryId, lemma:entry.headword, analyses:[]};
    found.analyses = unique([...found.analyses, ...(record.analyses || [])]);
    candidates.set(record.entryId, found);
  }
  return {match, candidates:[...candidates.values()]};
}
function defaultOriginal(fragment) {
  const options = (fragment.translations || []).filter(option => option?.reading && typeof option.id === 'string' && (option.reading.english || option.reading.fallbackTranslation?.text || fragment.english || fragment.fallbackTranslation?.text));
  const option = findEdition(options,fragment.defaultTranslationId) || options[0];
  return {reading:fragment, translationId:option?.id || fragment.defaultTranslationId || ''};
}
function passageCompare(a, b) {
  return a.chapter - b.chapter || String(a.number).localeCompare(String(b.number), 'en', {numeric:true}) || a.id.localeCompare(b.id, 'en', {numeric:true});
}
function contiguous(text, left, right) {
  // Do not invent a phrase across Latin editorial matter or a sentence boundary.
  return !/[\p{L}\p{N}.;!?··…]|\[\s*\]/u.test(text.slice(left.end, right.start));
}

// A grammatical filter may use only what the passage note actually settles.
// A nominative/accusative ambiguity, for example, matches neither case alone.
const contextTags = new Map(Object.entries({
  nominative:'nom',genitive:'gen',dative:'dat',accusative:'acc',vocative:'voc',
  singular:'sg',dual:'dual',plural:'pl',masculine:'masc',feminine:'fem',neuter:'neut',
  present:'pres',imperfect:'imperf',future:'fut',aorist:'aor',perfect:'perf',pluperfect:'plup','future perfect':'futperf',
  indicative:'ind',subjunctive:'subj',optative:'opt',imperative:'imperat',infinitive:'inf',participle:'part',
  active:'act',middle:'mid',passive:'pass','middle/passive':'mp'
}));
function contextualTokens(data, dictionary, id, text, tokens){
  const words=tokens.map(t=>t.form.normalize('NFC'));
  const uncertain=editorialMask(text,tokens.map(t=>({index:t.start,end:t.end})));
  return tokens.map((token,index)=>{
    const anchor={id,index,count:words.length,before:words[index-1]||'',after:words[index+1]||''};
    const fit=contextFor(data,anchor,token.form,uncertain[index],dictionary);
    if(!fit?.reason || fit.parse.includes('uncertain reading'))return [];
    const lemma=fit.headword.normalize('NFC');
    const tags=fit.parse.split(' · ').map(tag=>contextTags.get(tag)).filter(Boolean);
    // The LSJ article for τίς also serves τις. Distinguish the contextual
    // headwords by spelling even when they share the very same article.
    return [{entryId:'lemma:'+lemma,lemma,analyses:[tags.join(' ')],parse:fit.parse,reason:fit.reason}];
  });
}
export function createResearchIndex(fragments, dictionary, authors = [], contexts = null) {
  if (!Array.isArray(fragments) || !dictionary?.forms || !dictionary.entries) throw new TypeError('Research data is incomplete.');
  const authorMap = new Map(authors.map(author => [Number(author.dk), author]));
  const formCache = new Map(), lemmas = new Map(), passages = [];
  let tokenCount = 0, matchedTokenCount = 0, ambiguousTokenCount = 0, fallbackTokenCount = 0;
  const seen = new Set();
  for (const fragment of fragments) {
    if (!fragment || fragment.aliasOf || fragment.originalEdition || typeof fragment.id !== 'string' || seen.has(fragment.id)) continue;
    seen.add(fragment.id);
    const {reading,translationId} = defaultOriginal(fragment), text = String(reading.greek || ''), tokens = tokenizeGreek(text);
    const author = authorMap.get(Number(fragment.chapter));
    const passage = {id:fragment.id, chapter:Number(fragment.chapter), author:author?.name || fragment.author || '', slug:author?.slug || '', reference:passageReference(fragment), number:fragment.number ?? fragment.id, translationId, text, tokens};
    const readings=contexts&&contextualTokens(contexts,dictionary,fragment.id,text,tokens);
    for (const [at,token] of tokens.entries()) {
      token.position=at+1;
      if (!contexts&&!formCache.has(token.form)) formCache.set(token.form, dictionaryCandidates(dictionary, token.form));
      const lookup = contexts?{match:'context',candidates:readings[at]}:formCache.get(token.form);
      token.candidates = lookup.candidates; token.match = lookup.match; token.ambiguous = lookup.candidates.length > 1;
      tokenCount++;
      if (lookup.candidates.length) matchedTokenCount++;
      if (token.ambiguous) ambiguousTokenCount++;
      if (lookup.candidates.length && lookup.match === 'folded') fallbackTokenCount++;
      for (const candidate of lookup.candidates) {
        if (!lemmas.has(candidate.entryId)) lemmas.set(candidate.entryId, {entryId:candidate.entryId, lemma:candidate.lemma, occurrences:0, passageIds:new Set()});
        const lemma = lemmas.get(candidate.entryId); lemma.occurrences++; lemma.passageIds.add(fragment.id);
      }
    }
    passages.push(passage);
  }
  passages.sort(passageCompare);
  return {passages, lemmas, dictionary, formCache, contextual:!!contexts, stats:{passages:passages.length, greekPassages:passages.filter(passage => passage.tokens.length).length, tokenCount, matchedTokenCount, ambiguousTokenCount, fallbackTokenCount}, phraseCache:new Map()};
}

// LSJ can divide a spelling between several articles. Morpheus gives all of
// them the same forms. Offer one spelling without claiming to select a sense.
function headwordChoices(lemmas) {
  const choices=new Map();
  for(const {entryId,lemma,passageIds,occurrences} of lemmas){
    if(!choices.has(lemma))choices.set(lemma,{entryId,lemma,passages:passageIds.size,occurrences});
  }
  return [...choices.values()];
}

export function suggestLemmas(index, query, limit = 12) {
  const folded = foldGreek(query);
  if (!folded || !tokenizeGreek(query).length) return [];
  return headwordChoices([...index.lemmas.values()].filter(lemma => foldGreek(lemma.lemma).startsWith(folded)))
    .sort((a,b) => Number(foldGreek(b.lemma) === folded) - Number(foldGreek(a.lemma) === folded) || b.passages - a.passages || a.lemma.localeCompare(b.lemma, 'el'))
    .slice(0, Math.max(0, Math.min(50, Number(limit) || 12)));
}

export function resolveLemmas(index, query, lemmaId = '') {
  const exact = exactGreek(query), folded = foldGreek(query);
  if (!tokenizeGreek(query).length) return [];
  const entries = [...index.lemmas.values()];
  let found = entries.filter(lemma => exactGreek(lemma.lemma) === exact);
  if (!found.length) {
    // An exact inflection outranks a headword that merely looks the same
    // without diacritics (ἕν belongs to εἷς, not to the preposition ἐν).
    const forms = new Set(), fallback = new Set();
    for (const lemma of entries) if (foldGreek(lemma.lemma) === folded) fallback.add(lemma.entryId);
    for (const passage of index.passages) for (const token of passage.tokens) {
      if (token.folded !== folded) continue;
      const ids = exactGreek(token.form) === exact ? forms : fallback;
      for (const candidate of token.candidates) ids.add(candidate.entryId);
    }
    // Only dictionary search can resolve a form absent from the passages.
    if (!index.contextual && !forms.size) {
      const lookup = dictionaryCandidates(index.dictionary, query);
      const ids = lookup.match === 'exact' ? forms : fallback;
      for (const candidate of lookup.candidates) if (index.lemmas.has(candidate.entryId)) ids.add(candidate.entryId);
    }
    found = [...(forms.size ? forms : fallback)].map(id => index.lemmas.get(id));
  }
  // A chosen candidate may narrow the entered word, never replace it with an
  // unrelated headword supplied through a stale form or a shared URL.
  const selected=lemmaId && found.find(lemma=>lemma.entryId===lemmaId);
  if (selected) return found.filter(lemma => lemma.lemma===selected.lemma);
  return found;
}

function summarizeAuthors(results) {
  const groups = new Map();
  for (const result of results) {
    if (!groups.has(result.chapter)) groups.set(result.chapter, {chapter:result.chapter, author:result.author, passages:0, occurrences:0});
    const group = groups.get(result.chapter); group.passages++; group.occurrences += result.matches.length;
  }
  return [...groups.values()].sort((a,b) => a.chapter - b.chapter);
}
function tokenMatch(token, candidates = token.candidates) {
  const context=token.match==='context'?candidates[0]:null;
  return {position:token.position,parse:context?.parse,reason:context?.reason,start:token.start, end:token.end, form:token.form, lemmas:unique(candidates.map(candidate => candidate.lemma)), entryIds:candidates.map(candidate => candidate.entryId), analyses:unique(candidates.flatMap(candidate => candidate.analyses)), match:token.match, ambiguous:token.ambiguous};
}

export function searchResearch(index, options = {}) {
  const mode = ['lemma','surface','phrase'].includes(options.mode) ? options.mode : 'lemma';
  const query = String(options.query || '').trim().slice(0, 200), queryTokens = tokenizeGreek(query), filters = validGrammar(options.grammar);
  const grammarOnly = !query && mode !== 'phrase' && filters.length > 0;
  const chapter = Number(options.chapter) || null, includeAmbiguous = options.includeAmbiguous !== false;
  const lemmas = mode === 'lemma' && queryTokens.length===1 ? resolveLemmas(index, queryTokens[0].form, options.lemmaId) : [], lemmaIds = new Set(lemmas.map(lemma => lemma.entryId));
  const queryCandidates = headwordChoices(lemmas);
  const results = [];
  let error = '';
  if (!queryTokens.length) error = query ? 'Enter a Greek word or phrase.' : '';
  else if (mode !== 'phrase' && queryTokens.length !== 1) error = 'Use phrase search for more than one Greek word.';
  else if (mode === 'phrase' && queryTokens.length > 12) error = 'Search up to twelve Greek words at a time.';
  else if (mode === 'phrase') error=sequenceError(query,queryTokens);
  else if (dictionaryQuery(query)!==queryTokens[0].form) error='Enter a Greek word without extra characters.';
  if (!error && (queryTokens.length || grammarOnly)) for (const passage of index.passages) {
    if (chapter && passage.chapter !== chapter) continue;
    const matches = [], tokens = passage.tokens;
    if (mode === 'phrase') {
      for (let at = 0; at <= tokens.length - queryTokens.length; at++) {
        const sequence = tokens.slice(at, at + queryTokens.length);
        if (!sequence.every((token,i) => token.folded === queryTokens[i].folded && (!i || contiguous(passage.text, sequence[i-1], token)))) continue;
        matches.push({position:at+1,last:at+sequence.length,first:sequence[0].form,start:sequence[0].start, end:sequence.at(-1).end, form:passage.text.slice(sequence[0].start, sequence.at(-1).end), lemmas:[], entryIds:[], analyses:[], match:'surface', ambiguous:false});
      }
    } else for (const token of tokens) {
      if (index.contextual&&!token.candidates.length)continue;
      if (!grammarOnly && mode === 'surface' && token.folded !== queryTokens[0].folded) continue;
      if (!grammarOnly && mode === 'lemma' && !token.candidates.some(candidate => lemmaIds.has(candidate.entryId))) continue;
      if (mode === 'lemma' && !includeAmbiguous && token.ambiguous) continue;
      let candidates = mode === 'lemma' && !grammarOnly ? token.candidates.filter(candidate => lemmaIds.has(candidate.entryId)) : token.candidates;
      if (filters.length) candidates = candidates.map(candidate => ({...candidate, analyses:candidate.analyses.filter(analysis => analysisMatches(analysis, filters))})).filter(candidate => candidate.analyses.length);
      if (filters.length && !candidates.length) continue;
      matches.push(tokenMatch(token, candidates));
    }
    if (matches.length) {
      const {tokens:ignored, ...metadata} = passage;
      results.push({...metadata, matches, occurrences:matches.length});
    }
  }
  const offset = Math.max(0, Math.floor(Number(options.offset) || 0)), limit = Math.max(1, Math.min(100, Math.floor(Number(options.limit) || 30)));
  return {mode, query, grammarOnly, error, queryCandidates, totalPassages:results.length, totalOccurrences:results.reduce((sum,result) => sum + result.matches.length, 0), authors:summarizeAuthors(results), results:results.slice(offset, offset + limit), offset, limit};
}

function phraseGroups(index, minWords, maxWords) {
  const cacheKey = minWords + ':' + maxWords;
  if (index.phraseCache.has(cacheKey)) return index.phraseCache.get(cacheKey);
  const groups = new Map();
  for (const passage of index.passages) for (let at = 0; at < passage.tokens.length; at++) {
    const sequence = [];
    for (let length = 1; length <= maxWords && at + length <= passage.tokens.length; length++) {
      const token = passage.tokens[at + length - 1];
      if (sequence.length && !contiguous(passage.text, sequence.at(-1), token)) break;
      sequence.push(token);
      if (length < minWords) continue;
      const key = sequence.map(item => item.folded).join(' ');
      if (!groups.has(key)) groups.set(key, {key, phrase:sequence.map(item => item.form).join(' '), words:length, occurrences:0, passageIds:new Set(), authors:new Map()});
      const group = groups.get(key); group.occurrences++; group.passageIds.add(passage.id);
      group.authors.set(passage.chapter, passage.author);
    }
  }
  const repeated = [...groups.values()].filter(group => group.passageIds.size > 1);
  index.phraseCache.set(cacheKey, repeated);
  return repeated;
}

export function repeatedPhrases(index, options = {}) {
  const minWords = Math.max(2, Math.min(5, Math.floor(Number(options.minWords) || 3)));
  const maxWords = Math.max(minWords, Math.min(5, Math.floor(Number(options.maxWords) || 4)));
  const minPassages = Math.max(2, Math.floor(Number(options.minPassages) || 2));
  const enteredQuery = String(options.query || '').trim().slice(0, 200), queryTokens = tokenizeGreek(enteredQuery);
  const query = queryTokens.map(token => token.folded).join(' ');
  const error = sequenceError(enteredQuery,queryTokens);
  const chapter = Number(options.chapter) || null;
  const filtered = (error ? [] : phraseGroups(index,minWords,maxWords)).filter(group => group.passageIds.size >= minPassages && (options.crossAuthors === false || group.authors.size > 1) && (!chapter || group.authors.has(chapter)) && (!query || (' ' + group.key + ' ').includes(' ' + query + ' ')))
    .sort((a,b) => b.authors.size - a.authors.size || b.passageIds.size - a.passageIds.size || b.words - a.words || a.key.localeCompare(b.key, 'el'));
  const offset = Math.max(0, Math.floor(Number(options.offset) || 0)), limit = Math.max(1, Math.min(100, Math.floor(Number(options.limit) || 30)));
  return {totalPhrases:filtered.length, error, offset, limit, results:filtered.slice(offset, offset + limit).map(group => ({phrase:group.phrase, words:group.words, passages:group.passageIds.size, occurrences:group.occurrences, authors:[...group.authors].sort((a,b) => a[0]-b[0]).map(([chapter,author]) => ({chapter,author})), examples:[...group.passageIds]}))};
}
