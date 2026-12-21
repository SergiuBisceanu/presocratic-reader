// Explanations use relations between specific words, never the default English
// translation. Positions in each parser include punctuation. The reader counts
// Greek words only, so resolve every arc through the passage's position map.
import {consensus, doricAmbiguity, lemma, features} from './context-consensus.mjs';

const cases = {Nom:'nominative', Gen:'genitive', Dat:'dative', Acc:'accusative', Voc:'vocative'};
const casesShort = {Nom:'nom', Gen:'gen', Dat:'dat', Acc:'acc', Voc:'voc'};
const numbers = {Sing:'singular', Plur:'plural', Dual:'dual'};
const genders = {Masc:'masculine', Fem:'feminine', Neut:'neuter'};
const government = {
  'ἐκ':['Gen'], 'ἀπό':['Gen'], 'πρό':['Gen'], 'ἄνευ':['Gen'], 'ἕνεκα':['Gen'],
  'ἐν':['Dat'], 'σύν':['Dat'], 'ξύν':['Dat'], 'εἰς':['Acc'], 'ἐς':['Acc'],
  'ἀντί':['Gen'], 'διά':['Gen','Acc'], 'κατά':['Gen','Acc'], 'μετά':['Gen','Acc'],
  'ὑπέρ':['Gen','Acc'], 'περί':['Gen','Dat','Acc'], 'παρά':['Gen','Dat','Acc'],
  'ὑπό':['Gen','Dat','Acc'], 'ἐπί':['Gen','Dat','Acc'], 'πρός':['Gen','Dat','Acc'],
  'ἀμφί':['Gen','Dat','Acc'], 'ἀνά':['Dat','Acc']
};

// Case narrows the options but does not choose an English translation.
// White, First Greek Book, lesson XXIV.
const caseClues = {
  'ἐκ':{Gen:'Look for a source, a starting point or a larger group from which something is taken.'},
  'ἀπό':{Gen:'Try “from”. What is the starting point or point of separation?'},
  'ἐν':{Dat:'Try “in” or “among”. Does the phrase locate something in space, in time or in a particular situation?'},
  'εἰς':{Acc:'Try “into” or “towards”. Does the phrase give a destination or a purpose?'},
  'σύν':{Dat:'Try “with”. What person or thing accompanies the action?'},
  'ἄνευ':{Gen:'Try “without”. What is missing or excluded?'},
  'ἀντί':{Gen:'Try “in place of”. What is being exchanged or replaced?'},
  'πρό':{Gen:'Try “before”. Is the priority one of time, position or importance?'},
  'διά':{Gen:'Test “through” for a path or a means.',Acc:'Try “because of”. Does this phrase give the reason?'},
  'κατά':{Gen:'Compare a downward direction with the sense “against”.',Acc:'Test “according to” alongside the spatial or distributive senses.'},
  'μετά':{Gen:'Try “with” or “among”. Who or what shares in the action?',Acc:'Try “after”. What marks the point of reference?'},
  'παρά':{Gen:'Try “from”. Does the phrase name a source?',Dat:'Try “beside” or “in the presence of”.',Acc:'Compare movement alongside something with a departure from a standard.'},
  'περί':{Gen:'Try “about”. What topic does the phrase introduce?',Acc:'Try “around” or “concerning”.'},
  'ὑπό':{Gen:'With a passive verb, check for the agent. A spatial sense is also possible.',Acc:'Test the sense “under” against the action of the verb.'},
  'ὑπέρ':{Gen:'Compare “above” with “on behalf of”.',Acc:'Try “beyond”. Is a limit being exceeded?'},
  'πρός':{Acc:'Try “towards” or “in relation to”. What is the point of reference?'},
  'ἐπί':{Acc:'Check whether the phrase indicates a goal or an extent.',Dat:'Test “on” or “at” against the circumstances of the action.',Gen:'Look for a place, a period of time or a point of reference.'}
};
function prepositionHint(name,form,caseName) {
  const cue=caseClues[name]?.[caseName];
  return cue ? `Read ${form} as ${cases[caseName]}. ${cue}` :
    `The form ${form} fits the ${cases[caseName]} construction with this preposition.`;
}

const lexicalTags = {
  'καί':'conjunction/adverb', 'μή':'negative particle', 'οὔτε':'negative conjunction',
  'μήτε':'negative conjunction', 'ἀλλά':'conjunction', 'τε':'particle', 'δέ':'particle',
  'μέν':'particle', 'γάρ':'particle', 'οὐ':'adverb', 'οὐδέ':'particle', 'οὖν':'particle',
  'ὡς':'conjunction/adverb','ἤ':'conjunction','οὔ':'adverb'
};
// The accusative alongside an impersonal or reporting verb is often
// the subject of an infinitive. Limit object hints to tested transitive
// constructions, and decline even those if an infinitive intervenes.
const transitive = new Set((
  'ἔχω ποιέω φέρω δίδωμι οἶδα δείκνυμι ἀκούω πράσσω τίθημι λαμβάνω ὁράω ἄγω εὑρίσκω τίκτω '+
  'αἱρέω προσαυδάω ἰθύνω κρατύνω γιγνώσκω πάσχω ἐρύκω θαυμάζω ἀδικέω φυλάσσω μανθάνω '+
  'νίζω ἐκδιδάσκω αὐξάνω ἀνάγω εἶδον ἀείρω σημαίνω σχίζω παραδίδωμι ἴσχω ἔρδω κακίζω '+
  'τρέφω θύω θεραπεύω ἀπαιτέω παρέχω ἀναμένω παρασκευάζω παιδεύω ζητέω τίνω φορέω καλύπτω '+
  'κρίνω ῥίπτω ἐκλείπω εἰσπέμπω ἀσκέω συνέχω διδάσκω νικάω χωρίζω ὠφελέω παραβαίνω '+
  'καταλύω ἀποβάλλω ἀγαπάω πίνω νέμω πορίζω τιμάω ψέγω'
).split(' '));

function closedClass(form, models, dictionary) {
  const name = models[0][0];
  const parse = lexicalTags[name];
  if (!parse || !models.every(t=>t[0]===name && ['ADV','PART','CCONJ','SCONJ'].includes(t[1]))) return;
  const ids = dictionary.forms[form]?.filter(x=>x.analyses.length && dictionary.entries[x.entryId]?.headword===name);
  if (!ids?.length) return;
  return {headword:name,entryId:ids.length===1 ? ids[0].entryId : null,parse};
}

// A parser can agree on case and number but supply a different gender,
// especially with iota adscript or genitive plural endings. Keep only the
// common features, and only if a second word supports this analysis.
function sharedNominal(form, models, dictionary, pos, attr) {
  const c=casesShort[attr('Case')], n={Sing:'sg',Plur:'pl',Dual:'dual'}[attr('Number')];
  if (!c || !n || !pos('DET','NOUN','ADJ','PRON','PROPN','NUM')) return;
  const forms=dictionary.forms[form] || [];
  const candidates=new Map();
  for (const {entryId,analyses} of forms) {
    const entry=dictionary.entries[entryId];
    if (!entry || entry.entryKind==='source-fragment') continue;
    const headword=entry.headword;
    if (!models.every(t=>lemma(t[0])===lemma(headword))) continue;
    for (const code of analyses) {
      const tags=code.split(/[ /]/);
      if (!tags.includes(n) || !tags.includes(c) || tags.some(t=>t in features.Tense || t in features.VerbForm)) continue;
      if (tags.includes('article') && !pos('DET')) continue;
      const gender=Object.keys(features.Gender).filter(t=>tags.includes(t));
      if (attr('Gender') && gender.length && !gender.some(t=>features.Gender[t]===attr('Gender'))) continue;
      const certain=gender.length===1 && features.Gender[gender[0]]===attr('Gender') ? gender[0] : '';
      const reading=[certain,c,n,tags.includes('article')?'article':''].filter(Boolean).join(' ');
      const key=headword+' '+reading;
      const existing=candidates.get(key);
      candidates.set(key,{headword,entryId:existing && existing.entryId!==entryId ? null : entryId,
        full:reading,reading,low:true,syncretic:analyses.some(s=>/\bnom\b/.test(s)) &&
          analyses.some(s=>/\bacc\b/.test(s)) && (c==='nom' || c==='acc')});
    }
  }
  if (candidates.size===1) return [...candidates.values()][0];
}

// Only promote a syncretic form to a single case if the construction
// distinguishes it. Shared endings are not independent evidence for case.
function link(row, other, why, resolves = false) {
  if (!row?.match || !other || row===other) return;
  if (resolves) row.resolved = true;
  if (!row.hint) row.hint = {why,peer:other.i};
}
const matching = (a,b) => a && b && a.Case && a.Case===b.Case && a.Number && a.Number===b.Number &&
  (!a.Gender || !b.Gender || a.Gender===b.Gender);
const nominal = row => row && (row.pos('NOUN','ADJ','PRON','PROPN','NUM') || row.VerbForm==='Part');
const finite = row => row?.VerbForm==='Fin' && row.pos('VERB','AUX');
const lexical = row => row?.match && lemma(row.match.headword);
const full = row => row?.match?.full || '';
const supportsCase = row => !!cases[row?.Case] && full(row).split(' ').includes(casesShort[row.Case]);

function rowsFor(id,source,predictions,dictionary) {
  const {words,positions,tokens,uncertain=[]} = source;
  const at = new Map(positions.map((p,i)=>[p,i]));
  return words.map((form,i)=>{
    const models = predictions.map(v=>v[i]);
    if (words.length<2 || uncertain[i] || models.some(v=>!v)) return null;
    const [a,b,c] = models;
    if (models.some(t=>doricAmbiguity(id,form,t))) return null;
    const pos = (...types) => models.every(v=>types.includes(v[1]));
    const attr = name => models.every(v=>v[2][name]===a[2][name]) ? a[2][name] : undefined;
    let match = (a[0]==='ἀλλά' && closedClass(form,models,dictionary)) ||
      consensus(form,a,b,dictionary,id,c) || closedClass(form,models,dictionary) ||
      sharedNominal(form,models,dictionary,pos,attr);
    // Test both cases against every model and the dictionary if the
    // parsers differ only on a neuter's nominative/accusative ending.
    const neuter = attr('Gender')==='Neut' && ['Sing','Plur'].includes(attr('Number')) &&
      models.every(t=>['Nom','Acc'].includes(t[2].Case));
    if (neuter && !attr('Case') && !match) {
      const readAs = value => {
        const [x,y,z]=models.map(t=>[t[0],t[1],{...t[2],Case:value},t[3]]);
        return consensus(form,x,y,dictionary,id,z);
      };
      const nom=readAs('Nom'), acc=readAs('Acc');
      if (nom?.syncretic && acc?.syncretic && nom.entryId===acc.entryId &&
          nom.full.replace(/\bnom\b/,'acc')===acc.full) {
        match={...nom,reading:nom.full.replace(/\bnom\b/,'nom/acc'),full:'',syncretic:false,low:true};
      }
    }
    // Diels often prints dative iota on the line. It can look exactly
    // like the nominative plural, even to three agreeing parsers.
    if (/αι$/u.test(form) && attr('Case')==='Nom' && attr('Number')==='Plur' &&
        pos('NOUN','ADJ') && !models.every(t=>t[4]==='nsubj')) return null;
    const caseTag=casesShort[attr('Case')];
    const caseAttested = caseTag && dictionary.forms[form]?.some(entry=>
      (!match || lemma(dictionary.entries[entry.entryId].headword)===lemma(match.headword)) &&
      entry.analyses.some(analysis=>analysis.split(/[ /]/).includes(caseTag)));
    const targets = models.map(t=>at.get(positions[i]+t[5]));
    const follows = i>0 && positions[i-1]+1===positions[i];
    const precedes = positions[i]+1===positions[i+1];
    const votes = (type,j)=>models.filter((t,k)=>t[4]===type && targets[k]===j).length;
    const relationship = (type,min=3) => targets.find(j=>j!=null && j!==i && votes(type,j)>=min);
    const clear = (j,range=6,comma=false) => {
      if (j==null || i===j || Math.abs(j-i)>range || !words[j]) return false;
      const lo = Math.min(i,j), hi = Math.max(i,j);
      if (uncertain.slice(lo,hi+1).some(Boolean)) return false;
      const between = tokens.slice(positions[lo]+1,positions[hi]);
      return !between.includes('.') && (comma || !between.includes(','));
    };
    const transitiveVerb=models.every(t=>transitive.has(lemma(t[0])));
    return {i,form,match,pos,attr,relationship,clear,follows,precedes,caseAttested,transitiveVerb,neuter,
      Case:attr('Case'), Gender:attr('Gender'), Number:attr('Number'), VerbForm:attr('VerbForm')};
  });
}

function syntax(rows) {
  const infinitiveNear = r=>rows.slice(Math.max(0,r.i-2),r.i+4)
    .some(t=>t?.VerbForm==='Inf' && t.clear(r.i,3));
  for (const r of rows) {
    if (!r) continue;
    const f=r.form, name=lexical(r);
    const related = (type,n=3) => rows[r.relationship(type,n)];
    const governed = related('case',2);
    if (government[name]?.includes(governed?.Case) && r.pos('ADP') &&
        governed.i>r.i && r.clear(governed.i,5) && nominal(governed) && governed.caseAttested) {
      const phrase = cases[governed.Case];
      link(r,governed,prepositionHint(name,governed.form,governed.Case));
      link(governed,r,`The preposition ${f} governs this ${phrase}.`,true);
    }
    const subjectOf = related('nsubj');
    if (subjectOf && nominal(r) && r.Case==='Nom' && finite(subjectOf) && r.clear(subjectOf.i,7,true) &&
        !infinitiveNear(r) && !infinitiveNear(subjectOf) &&
        r.Number && subjectOf.Number===r.Number && subjectOf.attr('Person')==='3' && supportsCase(r)) {
      link(r,subjectOf,`This nominative agrees in number with ${subjectOf.form}. Try reading it as part of the subject.`,true);
      link(subjectOf,r,`Look for the subject near ${f}. Its ${numbers[r.Number]} form matches the number of the verb.`);
    }
    const objectOf = related('obj');
    if (objectOf?.transitiveVerb && !infinitiveNear(r) && !infinitiveNear(objectOf) &&
        r.pos('NOUN','PRON','PROPN') && r.Case==='Acc' && r.clear(objectOf.i,6) && supportsCase(r) &&
        objectOf.pos('VERB') && objectOf.attr('Voice')==='Act' && objectOf.VerbForm &&
        objectOf.VerbForm!=='Inf' && !(objectOf.VerbForm==='Part' && matching(r,objectOf)) &&
        !rows.some(t=>t?.relationship('case',1)===r.i)) {
      link(r,objectOf,`Try this accusative as the object of ${objectOf.form}. Who or what is affected by the action?`,true);
      link(objectOf,r,`Look at the accusative ${f}. Does it supply the object of this verb?`);
    }
    const noun=related('nmod',2);
    if (r.Case==='Gen' && r.pos('NOUN','PRON','PROPN') && noun?.pos('NOUN','PROPN') &&
        r.clear(noun.i,3) && supportsCase(r) && noun.Case && noun.Case!=='Gen' &&
        !rows.some(t=>t?.relationship('case',2)===r.i)) {
      link(r,noun,`Read this genitive with ${noun.form}. Try an “of” phrase in English.`);
      link(noun,r,`The genitive ${f} qualifies this noun. Read the two together.`);
    }
    const predicate=related('cop',2);
    if (name==='εἰμί' && finite(r) && predicate && r.clear(predicate.i,4) &&
        predicate.Case==='Nom' && predicate.pos('NOUN','ADJ','PRON') && supportsCase(predicate) &&
        (!predicate.match.syncretic || r.relationship('cop')===predicate.i)) {
      link(r,predicate,`This form of “be” links the subject to the nominative ${predicate.form}.`);
      link(predicate,r,`With ${f}, this nominative tells us what the subject is.`,true);
    }
  }
  for (const r of rows) {
    if (!r?.match) continue;
    const article=lexical(r)==='ὁ' && r.pos('DET');
    const head=rows[article?r.relationship('det',2):r.relationship('amod')];
    if (!head || !r.clear(head.i,5) || (article && head.i<r.i)) continue;
    if (article && rows.slice(r.i+1,head.i).some(t=>t?.pos('DET','NOUN','PRON','PROPN'))) continue;
    if (article && head.VerbForm==='Inf' && r.Gender==='Neut' && r.Number==='Sing' &&
        r.relationship('det')===head.i) {
      link(r,head,`The article turns the infinitive ${head.form} into a noun phrase.`);
      link(head,r,`The article ${r.form} lets the infinitive name the action as a noun would.`);
      continue;
    }
    if (!matching(r,head) || !head.caseAttested || !supportsCase(r) || !nominal(head)) continue;
    if (!article && (!r.pos('ADJ') || !head.pos('NOUN','PROPN'))) continue;
    // Agreement by itself does not settle a nominative/accusative pair.
    const settled = head.match ? !head.match.syncretic || head.resolved : !r.match.syncretic;
    const role = article ? 'article' : 'adjective';
    const shared = [r.Gender && r.Gender===head.Gender && genders[r.Gender],
      settled && cases[r.Case], numbers[r.Number]].filter(Boolean).join(' ');
    const substantival = article && (head.VerbForm==='Part' || head.pos('ADJ'));
    const clue = substantival ? `Read the ${head.VerbForm==='Part'?'participle':'adjective'} with its article.` :
      `The ${role} and the word it modifies agree.`;
    if (!settled && r.match.syncretic && r.Gender==='Neut' && head.Gender==='Neut') {
      const open='The neuter endings alone leave nominative and accusative open.';
      link(r,head,`Read the ${role} with ${head.form}. ${open}`);
      link(head,r,`This form agrees with ${r.form}. ${open}`);
    } else if (settled || !r.match.syncretic) {
      link(r,head,substantival ? `${clue} The ${shared} form matches ${head.form}.` :
        `The ${role} agrees with the ${shared} form ${head.form}.`,settled);
      link(head,r,`The ${role} ${r.form} agrees with this ${shared} form.`,settled);
    }
    if (r.hint && settled && r.Gender && r.Gender===head.Gender && full(head).includes(r.Gender.toLowerCase()) &&
      head.match.reading===head.match.full) r.match.reading=r.match.full;
  }
}

// Closed-class words often have the same headword in all parsers but
// different part-of-speech conventions. Preserve adverbial καί and the
// distinction between a connective and a negative particle.
function particles(rows) {
  for (const r of rows) {
    if (!r?.match) continue;
    const i=r.i, left=r.follows && rows[i-1], right=r.precedes && rows[i+1];
    const word=r.form, name=lexical(r);
    const nearby = (step,names,limit=12) => {
      for (let j=i+step;r.clear(j,limit,true);j+=step) {
        if (names.includes(lexical(rows[j]))) return rows[j];
      }
    };
    const previous = lexical(left), next=lexical(right);
    const before = why=>left && link(r,left,why);
    const after = why=>right && link(r,right,why);
    const prev=left?.form, following=right?.form;
    const adverbHead=rows[r.relationship('advmod')];
    const modifies=adverbHead && r.clear(adverbHead.i,4) && adverbHead.pos('VERB','ADJ','ADV','AUX');
    switch (name) {
      case 'δέ':
      case 'μέν': {
        const first=name==='μέν';
        const pair=nearby(first?1:-1,['μέν','δέ'],14);
        if (first && next==='οὖν') {
          after(`With ${following}, μέν often resumes a point or moves the argument on. Try “so” or “well then”.`);
        } else if (pair && lexical(pair)!==name && left) {
          link(r,pair,first ?
            `Look ahead to ${pair.form}. Try reading the phrase with ${prev} as the first member of a pair.` :
            `Look back to ${pair.form}. Does the phrase with ${prev} balance the earlier one or contrast with it?`);
        } else if (left) {
          before(first ?
            `After ${prev}, this particle sets a point apart for emphasis or contrast. A matching δέ need not follow.` :
            `Greek puts this connective after ${prev}. Try “and” or “but” at the start of the group in English.`);
        }
        break;
      }
      case 'γάρ':
        before(`Although it follows ${prev}, this particle introduces the explanation. Try starting the clause with “for”.`);
        break;
      case 'οὖν':
        before(`This particle follows ${prev} and looks back to the argument so far. Try “then” or “therefore”.`);
        break;
      case 'γε':
        before(`The enclitic draws attention to what precedes it. Try stressing ${prev} when reading aloud.`);
        break;
      case 'τε':
        if (left && next==='καί') after(`Read ${word} ${following} together. The first particle follows one member of a pair and the second introduces the next.`);
        else before(`This connective follows ${prev}. Look for the two words or clauses joined by “and”.`);
        break;
      case 'καί': {
        if (right && previous==='τε') {
          before(`With the preceding ${prev}, this connects a pair. Try “both … and”.`);
        } else if (r.pos('ADV') && right && r.relationship('advmod',2)===right.i) {
          after(`This use adds emphasis to ${following}. Try “also” or “even” before it.`);
        } else if (r.pos('CCONJ') && left && right && nominal(left) && nominal(right) &&
            supportsCase(left) && supportsCase(right) && !left.match.syncretic && !right.match.syncretic &&
            left.Case===right.Case && !['ὁ','ὅς'].includes(previous)) {
          after(`On either side, ${prev} and ${following} are both ${cases[right.Case]}. That parallel favours “and”.`);
        } else if (r.pos('CCONJ') && finite(left) && finite(right)) {
          after(`Two finite verbs, ${prev} and ${following}, stand on either side. Read this as a link between the two actions.`);
        } else if (right && previous==='εἰ') {
          before(`Read this with ${prev}. The combination can introduce a concession, “even if” or “although”.`);
        } else if (right && next==='εἰ') {
          after(`Here ${following} introduces a condition. Test the combination “even if” against the rest of the sentence.`);
        } else if (right && r.pos('CCONJ')) {
          after(`Try “and” before ${following}. Look back for the corresponding word or clause that it joins.`);
        } else if (right && r.match.parse==='conjunction/adverb') {
          after(`Does ${following} introduce a parallel phrase, or carry extra emphasis? Compare “and” with “also” or “even”.`);
        }
        break;
      }
      case 'μή':
      case 'οὐ': {
        if (name==='μή' && previous==='εἰ') {
          before(`The negative belongs with ${prev}. Read the combination as “if not” or “unless”.`);
        } else if (right && next==='ὁ' && right.pos('DET')) {
          after(`The negative stands before the article ${following}. Check how much of the following phrase falls under it.`);
        } else if (modifies && adverbHead.i>i) {
          link(r,adverbHead,`Read the negative with ${adverbHead.form}. ${name==='μή' && adverbHead.VerbForm==='Inf'?'An infinitive commonly takes μή.':name==='οὐ' && adverbHead.attr('Mood')==='Ind'?'An indicative statement normally takes οὐ.':'Check its scope against the rest of the clause.'}`);
        } else if (name==='οὐ' && /^(οὐκ|οὐχ)$/u.test(word) && right && /^[αεηιουω]/u.test(following.normalize('NFD').toLowerCase())) {
          after(`This is οὐ before a vowel. The initial breathing of ${following} helps explain the final ${word.slice(-1)}.`);
        } else if (right) {
          after(`Read forward from ${following} to see how far the negative extends. It may affect one word or the entire clause.`);
        }
        break;
      }
      case 'οὔτε':
      case 'μήτε': {
        const pair=nearby(1,[name]) || nearby(-1,[name]);
        if (pair) link(r,pair,`Look ${pair.i>r.i?'ahead':'back'} to ${pair.form}. The repeated negative links the two parts of “neither … nor”.`);
        else after(`The particle introduces a negative member beginning with ${following}. Look for a parallel negative clause.`);
        break;
      }
      case 'οὐδέ':
      case 'μηδέ':
        after(`Before ${following}, compare a further negative (“nor”) with a stronger denial (“not even”).`);
        break;
      case 'ἀλλά':
        after(`Read the phrase beginning with ${following} as a turn in the argument. This often introduces a correction after a negative.`);
        break;
      case 'ὡς': {
        const head=rows[r.relationship('mark')];
        if (head && head.i>i && r.clear(head.i,7) && finite(head)) {
          link(r,head,`Look ahead to ${head.form}. Test whether ὡς introduces a statement (“that”) or describes how something happens (“as”).`);
        } else if (right && next==='ἄν') {
          after(`Read ὡς with ${following}. Look at the mood of the following verb before choosing between purpose and comparison.`);
        } else if (right && r.pos('ADV')) {
          after(`Look at the expression beginning with ${following}. Try reading ὡς as “as” or “how” before taking it as a clause marker.`);
        }
        break;
      }
      case 'εἰ':
      case 'ἐάν':
        if (next==='μή') after(`The following ${following} negates the condition. Together they can mean “unless”.`);
        else if (right) after(`Follow the clause beginning with ${following}. ${name==='ἐάν'?'Look for a subjunctive giving the condition.':'Test “if” for a condition and “whether” for an indirect question.'}`);
        break;
      case 'ἄν': {
        const head=rows[r.relationship('advmod',2)];
        if (head && r.clear(head.i,5) && head.attr('Mood')==='Opt') {
          link(r,head,`With the optative ${head.form}, this particle suggests a possibility. Try “might” or “would”.`);
          link(head,r,`The particle ${word} supports a potential reading of this optative, “might” or “would”.`);
        } else if (head && r.clear(head.i,6) && head.attr('Mood')==='Sub') {
          link(r,head,`Read ἄν with the subjunctive ${head.form}. Look back for a relative or a conjunction that makes the clause indefinite.`);
        }
        break;
      }
      default:
        if (modifies && r.pos('ADV') && full(r)==='adverb' && !['ὡς','ἤ','πῶς','ὅτι'].includes(name)) {
          link(r,adverbHead,`Read this adverb with ${adverbHead.form}. What does it add to the ${adverbHead.pos('ADJ')?'adjective':adverbHead.pos('ADV')?'other adverb':'verb'}?`);
        }
    }
  }
}

// Read nearby constructions in both directions. A claim about a
// subject or object requires more evidence than a study question.
function constructions(rows) {
  for (const r of rows) {
    if (!r) continue;
    const name=lexical(r), word=r.form;
    const next=r.precedes && rows[r.i+1];
    const target=rows[r.relationship('case',2)];
    if (r.pos('ADP') && government[name] && next && next.caseAttested &&
        government[name].includes(next.Case) && (next.pos('DET') || nominal(next)) &&
        (next===target || (next.pos('DET') && (!target || target.Case===next.Case)) ||
         (government[name].length===1 && !target))) {
      const phrase=cases[next.Case];
      link(r,next,prepositionHint(name,next.form,next.Case));
      if (next.pos('DET') || next===target) {
        link(next,r,`The preceding ${word} introduces a phrase in the ${phrase}.`,next.Case==='Acc');
      }
    }
    const original=rows[r.relationship('conj')];
    if (original && r.clear(original.i,5,true) && original.i<r.i && !original.match?.syncretic &&
        !r.match?.syncretic && r.Case && r.Case===original.Case && r.caseAttested &&
        original.caseAttested && nominal(r) && nominal(original)) {
      link(r,original,`This form and ${original.form} are parallel. Both stand in the ${cases[r.Case]}.`);
      link(original,r,`Compare the parallel ${r.form}. Both are in the ${cases[r.Case]}.`);
    }
    if (original && r.clear(original.i,6,true) && r.VerbForm==='Inf' && original.VerbForm==='Inf') {
      link(r,original,`Read this infinitive in parallel with ${original.form}. Neither has a personal ending.`);
      link(original,r,`Look for the same construction in the parallel infinitive ${word}.`);
    }
    if (r.VerbForm==='Inf') {
      const governor=rows[r.relationship('xcomp',2) ?? r.relationship('csubj',2)];
      if (governor && r.clear(governor.i,5) && (finite(governor) || governor.pos('ADJ'))) {
        link(r,governor,`Read the infinitive with ${governor.form}. It names the action without marking a person or number of its own.`);
        link(governor,r,`The infinitive ${word} supplies the action to read with this form.`);
      }
    }
    if (r.VerbForm==='Part' && r.Case && r.Number && supportsCase(r)) {
      const head=rows[r.relationship('acl',2)];
      if (head && head.pos('NOUN','PRON','PROPN') && matching(r,head) && head.caseAttested &&
          r.clear(head.i,6) && !r.match.syncretic && !head.match?.syncretic) {
        link(r,head,`This participle describes ${head.form}. Their endings agree in case and number.`);
        link(head,r,`The participle ${word} agrees with this form in case and number.`);
      }
    }
    if (name==='εἰμί' && finite(r)) {
      const pred=r.relationship('cop',2) ?? r.i;
      const nouns=rows.filter(t=>t && t.Case==='Nom' && nominal(t) && t.caseAttested &&
        t.relationship('nsubj')===pred && t.clear(r.i,6) && t.Number && t.Number===r.Number);
      if (nouns.length===1 && r.attr('Person')==='3') {
        const [n]=nouns;
        link(r,n,`The nominative ${n.form} fits the ${numbers[r.Number]} form of “be”.`);
        link(n,r,`This nominative agrees in number with ${word}, a form of “be”.`,true);
      }
    }
  }
}

function cues(rows) {
  for (const r of rows) {
    if (!r?.match || r.hint) continue;
    const name=lexical(r);
    const left=r.follows && rows[r.i-1], right=r.precedes && rows[r.i+1];
    if (government[name]?.length===1 && right && r.pos('ADP') && !right.pos('VERB','AUX')) {
      const c=government[name][0];
      if (!right.Case || right.Case===c) link(r,right,
        `Starting with ${right.form}, look for the ${cases[c]} form that completes the prepositional phrase.`);
    }
    if (left && name==='δή') link(r,left,`Read the particle after ${left.form} for emphasis. Try “indeed” or “then”.`);
    if (left && name==='τοίνυν') link(r,left,`This connective follows ${left.form} and marks the next step in the argument. Try “then”.`);
    if (right && name==='ὥσπερ') link(r,right,`A comparison begins here. Read on from ${right.form} with “just as”.`);
    if (right && name==='ἐπεί') link(r,right,`Read on from ${right.form} to decide whether the clause gives a time (“when”) or a reason (“since”).`);
    if (right && name==='ἤ' && r.pos('CCONJ','SCONJ')) {
      if (left?.attr?.('Degree')==='Cmp') link(r,left,`The comparative ${left.form} favours “than” here.`);
      else link(r,right,`Is ${right.form} part of an alternative or a comparison? Look back for a comparative before choosing “or” or “than”.`);
    }
    if (right && name==='ὅτι' && full(r)==='conj') {
      link(r,right,`Read the clause beginning with ${right.form}. Does it report what is said or thought (“that”), or give a reason (“because”)?`);
    }
    if (name==='ἄν' && full(r)==='particle') {
      const verb=rows[r.relationship('advmod',2)];
      if (verb && finite(verb) && r.clear(verb.i,6) && verb.attr('Mood')==='Ind' &&
          verb.attr('Tense')==='Past') link(r,verb,`With the past indicative ${verb.form}, test a contrary-to-fact reading against a repeated past action.`);
    }
  }
}

function parallels(rows) {
  for (const r of rows) {
    if (!r?.match) continue;
    const name=lexical(r), word=r.form;
    // Three identical attachment decisions can identify an articular
    // infinitive or a noun phrase even if the case is still open.
    if (name==='ὁ' && r.pos('DET') && r.neuter) {
      const t=rows[r.relationship('det')];
      if (t && t.i>r.i && r.clear(t.i,3) &&
          !rows.slice(r.i+1,t.i).some(a=>a?.pos('DET','NOUN','PRON','PROPN'))) {
        if (t.VerbForm==='Inf' && r.Number==='Sing') {
          link(r,t,`The article lets the infinitive ${t.form} stand for the action as a whole. The article’s ending alone cannot settle the case.`);
          link(t,r,`The neuter article ${word} makes the infinitive function like a noun.`);
        } else if (t.neuter && t.Number===r.Number && nominal(t) && t.match && !t.resolved && !r.resolved) {
          link(r,t,`Read this article with ${t.form}. The neuter ${numbers[t.Number]} endings do not distinguish nominative from accusative.`);
          link(t,r,`The article ${word} agrees in the neuter ${numbers[t.Number]}. Look to the clause for the case.`);
        }
      }
    }
    if (name==='εἰμί' && (finite(r) || r.VerbForm==='Inf')) {
      const t=rows[r.relationship('cop')];
      if (t && r.clear(t.i,6) && (t.pos('ADJ','NOUN','PRON','PROPN') || t.VerbForm==='Part') &&
          t.match && (t.neuter || t.caseAttested) && (t.Case==='Nom' || t.neuter ||
          (r.VerbForm==='Inf' && t.Case==='Acc'))) {
        const inf=r.VerbForm==='Inf';
        link(r,t,inf ?
          `Read “to be” with ${t.form}. What does that word tell you about the subject of the infinitive?` :
          `Try reading ${t.form} as the predicate with this form of “be”. What does it say about the subject?`);
        link(t,r,`Read this with ${word}, ${inf?'the infinitive “to be”':'a form of “be”'}. Try it as a description of the subject.`);
      }
    }
    if (r.hint || !r.match.entryId || r.match.low || r.match.syncretic || !supportsCase(r) ||
        !r.pos('NOUN','PROPN','PRON','ADJ')) continue;
    const other=rows.slice(Math.max(0,r.i-10),r.i+11).find(t=>t && t.form!==word &&
      t.match?.entryId===r.match.entryId && !t.match.low && !t.match.syncretic && supportsCase(t) &&
      r.clear(t.i,10,true) && t.Case!==r.Case);
    if (other) link(r,other,`Compare two forms of ${r.match.headword}. Here you have the ${cases[r.Case]}, while ${other.form} is ${cases[other.Case]}.`);
  }
}

// A learner can also start from the word beside a particle, or from the
// verb that an adverb modifies. These cues cannot resolve case or promote
// a low-margin reading on their own.
function nearbyClues(rows) {
  for (const r of rows) {
    if (!r?.match || r.hint || r.match.low || r.match.syncretic) continue;
    const next=r.precedes && rows[r.i+1], prev=r.follows && rows[r.i-1];
    if (finite(r) || r.VerbForm==='Inf' || r.VerbForm==='Part') {
      const modifier=rows.slice(Math.max(0,r.i-4),r.i+5).find(t=>t?.match && !t.match.low &&
        t.clear(r.i,4) && t.relationship('advmod')===r.i && t.pos('ADV','PART') &&
        (full(t)==='adverb' || ['οὐ','μή'].includes(lexical(t))) && !['ὡς','ἤ','πῶς','ὅτι','καί'].includes(lexical(t)));
      if (modifier) {
        const negative=['οὐ','μή'].includes(lexical(modifier));
        link(r,modifier,negative ?
          `Read this verb with ${modifier.form}. Does the negative apply to the action as a whole?` :
          `Try reading the adverb ${modifier.form} with this verb. What does it add to the action or state?`);
      }
      const first=rows[r.relationship('conj')];
      if (finite(r) && finite(first) && first.match && !first.match.low && r.clear(first.i,7,true) &&
          first.i<r.i && r.attr('Person') && first.attr('Person')===r.attr('Person') &&
          r.Number && r.Number===first.Number && first.form!==r.form) {
        link(r,first,`Compare the ending of ${first.form}. The two verbs match in person and number. Do they share a subject?`);
        link(first,r,`Look ahead to ${r.form}. Compare the two verbs for person and number before deciding whether the subject changes.`);
      }
      if (finite(r) && r.attr('Mood')==='Opt') {
        const particle=rows.slice(Math.max(0,r.i-5),r.i+4).find(t=>lexical(t)==='ἄν' && r.clear(t.i,5));
        if (particle) link(r,particle,`The nearby ${particle.form} is a clue to a potential optative. Try “might” or “would”.`);
      }
    }
    if (lexical(r)==='ὁ' && r.pos('DET') && supportsCase(r) && next && next.pos('ADP') &&
        government[lexical(next)] && rows[r.relationship('det')]?.i>next.i) {
      link(r,next,`A prepositional phrase beginning with ${next.form} follows this article. Look beyond it for a matching ${cases[r.Case]} form.`);
    }
    if (r.Case==='Voc' && lexical(prev)==='ὦ') {
      link(r,prev,`The preceding ${prev.form} marks direct address. That explains the vocative.`);
    }
    if (lexical(r)==='ὦ' && next?.Case==='Voc' && next.caseAttested) {
      link(r,next,`This introduces the vocative ${next.form}. Who is being addressed?`);
    }
    if (r.hint || !(finite(r) || nominal(r) || r.pos('DET') || r.VerbForm==='Inf')) continue;
    if (lexical(next)==='γάρ') link(r,next,
      `The following ${next.form} introduces an explanation. Try putting “for” before this word in English.`);
    if (lexical(next)==='δέ') link(r,next,
      `The connective ${next.form} comes second in its group. Try reading this word first in the new phrase.`);
    if (lexical(next)==='μέν') link(r,next,
      `The following ${next.form} singles out this part of the sentence. Look for a balancing δέ.`);
    if (lexical(next)==='γε') link(r,next,
      `The enclitic ${next.form} can put stress on this word. Try giving it extra weight when you read the clause.`);
    if (lexical(next)==='τε' && lexical(rows[r.i+2])==='καί' && next.precedes) link(r,next,
      `The following ${next.form} pairs with καί. Look for the word or phrase that balances this one.`);
  }
}


// For words already identified by form, ask a question that can be
// answered from the clause. These cues cannot assign a single case to
// a neuter simply from word order.
function clauseClues(rows) {
  for (const r of rows) {
    if (!r) continue;
    const name=lexical(r), word=r.form;
    const next=r.precedes && rows[r.i+1], prev=r.follows && rows[r.i-1];
    const head=(type,limit=6)=>{
      const t=rows[r.relationship(type)];
      return t && r.clear(t.i,limit) ? t : undefined;
    };
    const dep=head('det',4);
    if (name==='ὁ' && r.pos('DET') && dep && dep.i>r.i && !r.hint) {
      if (r.neuter && dep.neuter && r.Number===dep.Number && nominal(dep)) {
        link(r,dep,`Read the article with ${dep.form}. Both neuter forms could be nominative or accusative. What is the whole phrase doing?`);
        link(dep,r,`The article ${word} marks a neuter ${numbers[r.Number]} group. Use the rest of the clause to decide its case.`);
      } else if (matching(r,dep) && nominal(dep) && !r.match.syncretic && supportsCase(r)) {
        link(r,dep,`Compare the article with ${dep.form}. Can you trace the ${cases[r.Case]} ${numbers[r.Number]} phrase from one to the other?`);
      } else if (!r.match.syncretic && supportsCase(r) && next &&
          lexical(next)==='ὁ' && next.Case==='Gen' && r.Case!=='Gen') {
        link(r,next,`Another article, ${next.form}, opens a genitive inside this phrase. Look beyond it for the matching ${cases[r.Case]}.`);
      }
    }
    const prep=head('case',5);
    if (prep && prep.i>r.i && government[name]?.includes(prep.Case) && r.pos('ADP') &&
        nominal(prep) && !r.hint) {
      link(r,prep,`Follow the phrase through to ${prep.form}. Does its ending fit the ${cases[prep.Case]} construction with this preposition?`);
    }
    const cop=head('cop');
    if (name==='εἰμί' && cop && (finite(r) || r.VerbForm==='Inf') && nominal(cop)) {
      link(r,cop,`Read ${cop.form} alongside this form of “be”. Is it the subject, or does it describe the subject?`);
    }
    const object=head('obj',5);
    if (r.Case==='Acc' && supportsCase(r) && !r.match.syncretic &&
        object && object.pos('VERB') && (finite(object) || object.VerbForm==='Inf') &&
        r.pos('NOUN','PRON','PROPN') && !rows.some(t=>t?.relationship('case',1)===r.i)) {
      const inf=object.VerbForm==='Inf' || rows.slice(Math.max(0,r.i-3),r.i+4)
        .some(t=>t?.VerbForm==='Inf' && t.clear(r.i,3));
      if (inf) {
        link(r,object,`Read this accusative with ${object.form}. In an infinitive construction, check whether it names the doer or the object of the action.`);
      } else if (object.attr('Voice')!=='Pass') {
        link(r,object,`Read the accusative with ${object.form}. Try asking “whom?” or “what?” after the verb to test for a direct object.`);
        link(object,r,`Look for the role of the accusative ${word}. Try asking “whom?” or “what?” after the verb.`);
      }
    }
    const subject=head('nsubj');
    if (subject && finite(subject) && r.Case==='Nom' && r.Number && supportsCase(r) &&
        r.Number===subject.Number && ['ἐγώ','σύ'].includes(name) &&
        subject.attr('Person')===(name==='ἐγώ'?'1':'2')) {
      link(r,subject,`The ending of ${subject.form} already identifies the ${name==='ἐγώ'?'speaker':'person addressed'}. What does the explicit pronoun add?`);
      link(subject,r,`The pronoun ${word} makes the subject explicit. Check the person and number against the verb ending.`);
    }
    if (subject && finite(subject) && r.neuter && r.Number==='Plur' && subject.Number==='Sing' &&
        subject.attr('Person')==='3' && nominal(r) && r.match?.syncretic && !r.resolved) {
      link(r,subject,`A neuter plural can take a singular verb. Could this be the subject of ${subject.form} despite the difference in number?`);
      link(subject,r,`Try the neuter plural ${word} as the subject. Greek often pairs a neuter plural with a singular verb.`);
    }
    const modifier=head('nmod',4) || dep;
    if (modifier && nominal(modifier) && matching(r,modifier) && supportsCase(r) &&
        !r.match.syncretic && modifier.caseAttested && !modifier.match?.syncretic &&
        ['οὗτος','ὅδε','ἐκεῖνος','πᾶς','αὐτός','ἄλλος','πολύς','τις'].includes(name)) {
      link(r,modifier,`Compare ${modifier.form}. Both forms fit the ${cases[r.Case]} ${numbers[r.Number]}. Try reading them as a group.`);
      link(modifier,r,`Does ${word} belong with this word? Check how their ${cases[r.Case]} ${numbers[r.Number]} endings correspond.`);
    }
    if (name==='αὐτός' && supportsCase(r) && !r.match.syncretic && prev && lexical(prev)==='ὁ' &&
        prev.pos('DET') && matching(prev,r)) {
      link(r,prev,`The preceding article ${prev.form} favours “the same”. Compare the use without an article for emphasis.`);
    }
    const main=head('advcl');
    if (main && finite(main) && r.VerbForm==='Part' && r.Case==='Nom' && !r.match?.syncretic &&
        r.Number && r.Number===main.Number && supportsCase(r)) {
      link(r,main,`Try taking the participle with the subject of ${main.form}. Does it tell when, why or how the main action occurs?`);
      link(main,r,`Compare the participle ${word}. Try reading it as a circumstance of the action expressed by this finite verb.`);
    }
    const verb=head('advmod');
    if (name==='ἄν' && verb && finite(verb) && r.pos('PART','ADV')) {
      link(r,verb,`Check the mood and tense of ${verb.form}. Does the combination describe a possibility or an action repeated in the past?`);
    }
    if (name==='ὅς' && /relative/.test(full(r)) && !r.match.syncretic && supportsCase(r)) {
      const t=subject || object || modifier;
      if (t && finite(t)) link(r,t,`Look inside the relative clause for the case. What role does the pronoun play with ${t.form}?`);
    }
  }
}

export function contextualReadings(id,source,predictions,dictionary) {
  const rows=rowsFor(id,source,predictions,dictionary);
  constructions(rows);
  syntax(rows);
  parallels(rows);
  particles(rows);
  clauseClues(rows);
  cues(rows);
  nearbyClues(rows);
  return rows.map(row=>{
    if (!row?.match) return null;
    const match=row.match;
    if (match.low && !row.hint) return null;
    if (match.syncretic && !row.resolved) {
      if (!row.hint || row.Gender!=='Neut') return null;
      match.reading=match.reading.replace(/\b(?:nom|acc)\b/,'nom/acc');
    }
    if (match.parse && !row.hint) return null;
    return {...match,hint:row.hint};
  });
}
