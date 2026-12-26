// Match the printed text without changing its accents, editorial signs or word buttons.
const fold = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/ς/g,'σ')
  .replace(/[\[\]⟨⟩〈〉〈〉⸌⸍]/gu,'').replace(/ß/g,'ss').replace(/[‘’ʼ᾽]/g,"'").replace(/[‐‑‒–—−]/g,'-');
export const searchText = text => fold(text).replace(/\s+/gu,' ').trim();
const letter = /[\p{L}\p{N}]/u;

export function wording(input) {
  const raw = input.trim(), quoted = raw.match(/^(?:"(.+)"|“(.+)”|«(.+)»)$/su);
  return {q:quoted ? (quoted[1]||quoted[2]||quoted[3]).trim() : raw, exact:!!quoted};
}

// Prefer a whole word even when an earlier occurrence is part of another word.
// Inputs have already been folded. Do not construct regexes from a query.
export function locate(value, needle) {
  if (!needle) return null;
  const first = value.indexOf(needle);
  if (first < 0) return null;
  for (let i=first; i>=0; i=value.indexOf(needle,i+1)) {
    if ((!letter.test(needle[0]) || !letter.test(value[i-1]||'')) &&
        (!letter.test(needle.at(-1)) || !letter.test(value[i+needle.length]||''))) {
      return {at:i,whole:true};
    }
  }
  return {at:first,whole:false};
}

export function matchRange(text,q) {
  const needle=searchText(q);
  if(!needle)return null;
  let value='',offset=0;
  const starts=[],ends=[];
  for(const ch of text){
    const part=fold(ch).replace(/\s/gu,' '),end=offset+ch.length;
    if(part===' '&&value.endsWith(' ')){ends[ends.length-1]=end}
    else if(part){value+=part;for(let i=0;i<part.length;i++){starts.push(offset);ends.push(end)}}
    else if(ends.length){ends[ends.length-1]=end}
    offset=end;
  }
  const found=locate(value,needle);
  return found ? [starts[found.at],ends[found.at+needle.length-1]] : null;
}

export function excerpt(text,q,length=230) {
  const range=matchRange(text,q),at=range?.[0]??0;
  let start=at>80?at-60:0,end=Math.max(start+length,range?.[1]??0);
  while(start>0&&!/\s/u.test(text[start-1]))start--;
  while(end<text.length&&!/\s/u.test(text[end]))end++;
  return (start?'…':'')+text.slice(start,end)+(text.length>end?'…':'');
}

// Reconstruct the text across line breaks, paragraphs and inline markup. Each
// offset still points into a live text node, even after dictionary enhancement.
function printedRange(root, query) {
  let text='';
  const spans=[];
  function collect(node){
    if(node.nodeType===Node.TEXT_NODE){
      const start=text.length;
      text+=node.data;
      if(text.length>start)spans.push({node,start,end:text.length});
    }else if(node.nodeType===Node.ELEMENT_NODE&&!node.matches('.source-label,.edition-scope,summary,figure,sup,[hidden]')){
      if(node.matches('br,p,div,li'))text+='\n';
      for(const child of node.childNodes)collect(child);
    }
  }
  collect(root);
  const match=matchRange(text,query);
  if(!match)return;
  const a=spans.find(s=>s.end>match[0]),b=spans.find(s=>s.end>=match[1]);
  if(!a||!b||a.start>match[0]||b.start>=match[1])return;
  const range=new Range();
  range.setStart(a.node,match[0]-a.start);
  range.setEnd(b.node,match[1]-b.start);
  return range;
}

let active;
export function clearMatch(){
  active?.disconnect();
  active=null;
  globalThis.CSS?.highlights?.delete('reader-match');
  document.querySelectorAll('.matched-word').forEach(el=>el.classList.remove('matched-word'));
}

export function revealMatch(root,query,word) {
  if (!root || (!query&&!word) || query?.length>200) return;
  const draw=()=>{
    if(!root.isConnected)return;
    let range;
    if(word){
      // A one-based Greek word number, independent of the selected translation.
      const bounds=word.match(/^([1-9]\d{0,4})(?:-([1-9]\d{0,4}))?$/);
      if(!bounds)return;
      const from=Number(bounds[1])-1,to=Number(bounds[2]||bounds[1])-1;
      const words=root.querySelectorAll('[data-greek-word]');
      if(!words[to]||to<from||to-from>=12)return;
      if(query&&searchText(words[from].dataset.greekWord)!==searchText(query))return;
      for(let i=from;i<=to;i++)words[i].classList.add('matched-word');
      range=new Range();
      range.setStartBefore(words[from]);
      range.setEndAfter(words[to]);
    }else{
      range=printedRange(root,query);
      if(!range)return;
      if(globalThis.CSS?.highlights&&globalThis.Highlight)CSS.highlights.set('reader-match',new Highlight(range));
    }
    const rect=range.getBoundingClientRect();
    const top=Math.max(0,...[...document.querySelectorAll('.masthead,.reader-toolbar')]
      .filter(el=>['sticky','fixed'].includes(getComputedStyle(el).position)).map(el=>el.getBoundingClientRect().bottom));
    const nav=document.querySelector('.reading-position');
    const bottom=nav&&getComputedStyle(nav).position==='fixed'?nav.getBoundingClientRect().top||innerHeight:innerHeight;
    if(rect.height&&(rect.top<top+8||rect.bottom>bottom-14)){
      window.scrollBy({top:rect.top-top-Math.max(8,(bottom-top-rect.height)*0.43),behavior:'instant'});
    }
  };
  // Greek and Latin buttons are added lazily. Do not wrap or split their text.
  if(root.matches('.original-text,.witness-text')&&!root.querySelector('.greek-word,.latin-word')){
    active=new MutationObserver(()=>{active?.disconnect();draw()});
    active.observe(root,{childList:true,subtree:true});
  }
  draw();
}
