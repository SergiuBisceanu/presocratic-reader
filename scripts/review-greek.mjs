// Stress-test each analysis with the same three taggers on a spelling
// variant. These are paired observations, not six independent votes.
import {lemma} from './context-consensus.mjs';
import {contextualReadings} from './greek-syntax.mjs';

const inflection = ['Case','Number','Gender','Mood','VerbForm','Tense','Person','Voice'];
const changed = (a,b,field) => {
  const vote=a[0]?.[2][field];
  return vote && a.every(t=>t?.[2][field]===vote) &&
    b.filter(t=>t?.[2][field] && t[2][field]!==vote).length>=2;
};
const simple = /^(?:ἀλλά|δέ|γάρ|γε|μέν|τε|οὐδέ|μηδέ|οὔτε|μήτε|οὖν|καί|μή|οὐ)$/u;

function conflict(a,b) {
  return inflection.some(field=>changed(a,b,field) || changed(b,a,field));
}

function stablePeer(i,j,primary,second,positions) {
  const signatures = (p) => p.map(seq=>{
    for (const [from,to] of [[i,j],[j,i]]) {
      const t=seq[from];
      if (t && t[5]===positions[to]-positions[from]) return from+' '+t[4];
    }
  });
  const a=signatures(primary),b=signatures(second);
  // A dependency claim needs corroboration. Mere adjacency (particles,
  // comparisons between two forms, etc.) is directly visible in the text.
  const structural=/ (?:case|det|nsubj|obj|nmod|amod|acl|cop|conj|csubj|xcomp)$/;
  const arc=a.find(k=>k && structural.test(k) && a.filter(v=>v===k).length>=2);
  return !arc || b.filter(k=>k===arc).length>=2;
}

export function reviewedReadings(id,source,primary,comparison,dictionary) {
  const a=contextualReadings(id,source,primary,dictionary);
  const b=contextualReadings(id,source,comparison,dictionary);
  const {words,positions}=source;
  const cols=words.map((_,i)=>primary.map(t=>t[i]));
  const alt=words.map((_,i)=>comparison.map(t=>t[i]));
  const unstable=words.map((_,i)=>conflict(cols[i],alt[i]));
  return a.map((first,i)=>{
    const second=b[i];
    if (!first && !second) return null;
    const match=first || second;
    const name=lemma(match.headword);
    const word=words[i];
    const forms=dictionary.forms[word] || [];
    const ambiguous=forms.length!==1 || forms[0].analyses.length!==1 || forms[0].analyses[0].includes('/');
    if (first && second && name!==lemma(second.headword)) return null;
    if (!first) {
      // A variant can recover e.g. elided δ’ before a vowel. Its analysis
      // must still match the exact printed form in the local dictionary.
      const support=cols[i].filter(t=>t?.[0] && lemma(t[0])===name).length;
      if (ambiguous && support<2) return null;
      if (!ambiguous && !simple.test(name) && support<1) return null;
    }
    const other=first?alt:cols;
    const chosen=first?primary:comparison, paired=first?comparison:primary;
    if (unstable[i] && !simple.test(name)) {
      // Retain a genuinely open reading if only the two neuter cases vary.
      if (!/\bnom\/acc\b/.test(match.reading||'') ||
          ![...cols[i],...alt[i]].every(t=>t?.[2].Gender==='Neut' &&
            t[2].Number===cols[i][0][2].Number && ['Nom','Acc'].includes(t[2].Case))) return null;
    }
    if (name==='καί' && match.hint) {
      const right=i+1;
      const pos=new Set([...cols[i],...alt[i]].map(t=>t?.[1]));
      if (pos.size>1 && positions[right]===positions[i]+1 && !source.uncertain?.[right] &&
          !['τε','εἰ'].includes(lemma((first?a:b)[i-1]?.headword||''))) {
        return {...match,parse:'conjunction/adverb',hint:{why:`Does the phrase beginning with ${words[right]} run parallel to an earlier one (“and”), or does καί add emphasis (“also” or “even”)?`,peer:right}};
      }
    }
    if (!match.hint) return match;
    const j=match.hint.peer;
    const consistent=stablePeer(i,j,chosen,paired,positions);
    const also=(first?b:a)[i];
    const same=also?.hint?.peer===j && also.hint.why===match.hint.why;
    const contested=ambiguous && other[i].filter(t=>t?.[0] && lemma(t[0])!==name).length>=2;
    if (!same && !simple.test(name) && (unstable[j] || !consistent || contested)) {
      if (match.low || match.syncretic || match.parse || contested) return null;
      return {...match,hint:undefined};
    }
    return match;
  });
}
