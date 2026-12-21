// Compare the three contextual taggers to each attested Morpheus analysis.
// Do not use LSJ ordering, popularity, translations or an accent-folded
// match as evidence for one reading. The stem codes are not grammar.
export const features = {
  Case: {nom:'Nom',gen:'Gen',dat:'Dat',acc:'Acc',voc:'Voc'},
  Gender: {masc:'Masc',fem:'Fem',neut:'Neut'},
  Number: {sg:'Sing',pl:'Plur',dual:'Dual'},
  Mood: {ind:'Ind',subj:'Sub',opt:'Opt',imperat:'Imp'},
  Person: {'1st':'1','2nd':'2','3rd':'3'},
  VerbForm: {inf:'Inf',part:'Part'},
  Voice: {act:'Act',mid:'Mid',pass:'Pass',mp:'Mid,Pass'},
  Tense: {pres:'Pres',imperf:'Imperfect',perf:'Perfect',aor:'Aorist',plup:'Pqp',fut:'Fut',futperf:'FuturePerfect'},
  Degree: {comp:'Cmp',superl:'Sup'}
};
const classes = {
  prep:['ADP'],article:['DET'],relative:['PRON','DET','ADV'],particle:['PART','ADV','CCONJ','SCONJ'],
  conj:['CCONJ','SCONJ'],adverb:['ADV','PART'],interrog:['PRON','DET','ADV'],
  exclam:['INTJ'],numeral:['NUM','ADJ']
};
const byTag = new Map(Object.entries(features).flatMap(([feature,values]) =>
  Object.keys(values).map(tag=>[tag,feature])));
export const lemma = value => value.normalize('NFD').replace(/[\u0304\u0306]/g,'').normalize('NFC');

function compatible(code, pos, attrs) {
  const values = {...attrs};
  if (attrs.Tense === 'Past') {
    // UD Past + Perf alone cannot distinguish the aorist from the perfect.
    values.Tense = attrs.Aspect === 'Imp' ? 'Imperfect' : 'Aorist,Perfect';
  }
  const slots = new Set(), parts = [];
  for (const token of code.split(/\s+/)) {
    const tags = token.split('/');
    const slot = byTag.get(tags[0]);
    if (slot) {
      if (!tags.every(tag=>byTag.get(tag) === slot)) return;
      slots.add(slot);
      if (slot === 'Gender' && /\bpron[12]\b/.test(code)) continue;
      if (slot === 'Person' && /\bpron[12]\b/.test(code) && pos === 'PRON' && !values.Person) {
        parts.push(token);
        continue;
      }
      if (!values[slot]) return;
      const compatible = tags.filter(tag=>features[slot][tag].split(',').some(v=>values[slot].split(',').includes(v)));
      if (compatible.length !== 1) return;
      parts.push(compatible[0]);
    } else if (Object.hasOwn(classes,token)) {
      if (!classes[token].includes(pos)) return;
      parts.push(token);
    }
  }
  if (attrs.Case && !slots.has('Case')) return;
  if (attrs.Number && !slots.has('Number')) return;
  if (attrs.VerbForm === 'Fin' && !slots.has('Mood')) return;
  if (['Inf','Part'].includes(attrs.VerbForm) && !slots.has('VerbForm')) return;
  if (slots.has('Tense') && !['VERB','AUX'].includes(pos)) return;
  if (!parts.length) return;
  return parts.join(' ');
}

export function consensus(form, a, b, dictionary, id = '', check = null) {
  if (!a || !b || !a[0] || lemma(a[0]) !== lemma(b[0])) return;
  if (check && lemma(check[0]) !== lemma(a[0])) return;
  if (lemma(a[0]) === 'μή') return;
  // Doric τὼς can stand for τούς, -οντι for a finite plural and
  // ἦμεν for the infinitive εἶναι. See also conditional αἰ.
  if (doricAmbiguity(id,form,a)) return;
  const forms = dictionary.forms[form];
  if (!forms) return;
  const matches = new Map();
  for (const {entryId,analyses} of forms) {
    const entry = dictionary.entries[entryId];
    if (!entry || entry.entryKind === 'source-fragment' || lemma(entry.headword) !== lemma(a[0])) continue;
    for (const code of analyses) {
      const reading = compatible(code,a[1],a[2]);
      if (!reading || compatible(code,b[1],b[2]) !== reading) continue;
      if (check && compatible(code,check[1],check[2]) !== reading) continue;
      const ids = matches.get(reading) || new Set();
      matches.set(reading,ids.add(entryId));
    }
  }
  if (matches.size !== 1) return;
  // A low model score margin can reflect unresolved number, case or mood.
  const ambiguous = forms.length > 1 || forms.some(f => f.analyses.length !== 1 || f.analyses[0].includes('/'));
  const low = ambiguous && !(Math.min(a[3],b[3]) >= 1);
  if (low && !check) return;
  const [[reading,ids]] = matches;
  const sameLemma = forms.filter(f=>ids.has(f.entryId)).flatMap(f=>f.analyses);
  const tags = new Set(sameLemma.join(' ').split(/[ /]/));
  // Even three models can favour the wrong case. Require a second
  // syntactic link before resolving a nominative/accusative ambiguity.
  const syncretic = tags.has('nom') && tags.has('acc') && /\b(nom|acc)\b/.test(reading);
  if (!check && syncretic) return;
  const genders = ['masc','fem','neut'].filter(g=>tags.has(g));
  const certain = genders.length > 1 ? reading.split(' ').filter(t=>!genders.includes(t)).join(' ') : reading;
  if (!certain) return;
  const [entryId] = ids;
  // The models predict grammar, not which homonymous LSJ article was meant.
  return {reading:certain, full:reading, low, syncretic,
    headword:dictionary.entries[entryId].headword, entryId:ids.size === 1 ? entryId : null};
}

export function doricAmbiguity(id,form,prediction) {
  return /^(?:ogl-)?(?:23|44|47|90)-/.test(id) &&
    (['τὼς','τώς','ἦμεν','αἱ','αἰ'].includes(form) ||
     (/οντι$/u.test(form) && prediction[2].VerbForm==='Part'));
}
