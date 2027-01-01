// Exercise the actual Pages export under its configured subpath. Playwright
// serves bytes from disk, including worker modules. No traffic leaves the test.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {createRequire} from 'node:module';
import {chromium} from 'playwright-core';
import {laterPassage, editionForLanguage, passageReference, preferredEdition, readerSearchFields, readingForOption, translationReadingText} from '../../site/reader-edition.js';

const root = resolve(process.argv[2] || '_site');
const read = file => readFileSync(join(root,file),'utf8');
const data = file => JSON.parse(read('data/'+file+'.json'));
// The lightweight register must return the same excerpts, editions and
// citations as the chapter reader for every searchable field.
function checkSearchProjection(){
  const original=data('corpus').fragments.filter(f=>!f.aliasOf);
  const compact=data('word-search').fragments;
  assert.deepEqual(compact.map(f=>f.id),original.map(f=>f.id));
  const signature=fragment=>({
    label:passageReference(fragment), aliases:fragment.aliases, speaker:fragment.speaker,
    preferred:preferredEdition(fragment)?.id,
    choices:['en','human','ai','diels','de','fr','it','pt','es'].map(code=>editionForLanguage(fragment,code)?.id),
    options:fragment.translations.map(option=>{
      const f=readingForOption(fragment,option);
      return [option.id,option.aliases,option.language,readerSearchFields(fragment,option,f),
        f.translator,f.translationEdition,f.englishCredit,f.partialTranslation,f.translationForm,
        f.fallbackTranslation?.translator,f.fallbackTranslation?.edition,f.fallbackTranslation?.partial];
    })
  });
  for (const [i,row] of compact.entries())assert.deepEqual(signature(row),signature(original[i]),row.id);
}
checkSearchProjection();
const base = read('index.html').match(/<link rel="canonical" href="([^"]+)"/)[1];
const files = new Set(readdirSync(root,{recursive:true}));
const pages = [...files].filter(f=>f.endsWith('index.html')).map(f=>f.slice(0,-10));
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const failures = [];
const browser = await chromium.launch(process.env.CHROME_PATH
  ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});

async function session(javaScriptEnabled, width) {
  const ctx=await browser.newContext({javaScriptEnabled,viewport:{width,height:800},
    colorScheme:javaScriptEnabled?'dark':'light',reducedMotion:'reduce',serviceWorkers:'block'});
  ctx.setDefaultTimeout(20000);
  ctx.on('page',page=>page.on('pageerror',err=>failures.push(page.url()+' '+err.message)));
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url());
    const location=url.origin+url.pathname;
    const file=decodeURIComponent(location.slice(base.length))+(location.endsWith('/')?'index.html':'');
    if (!location.startsWith(base) || !files.has(file)) {
      failures.push('Unexpected request '+location);
      return route.abort();
    }
    return route.fulfill({path:join(root,file)});
  });
  return ctx;
}

async function accessibility(page,path) {
  await page.addScriptTag({path:axe});
  const issues=await page.evaluate(async()=>{
    const rules=['aria-valid-attr','aria-valid-attr-value','aria-allowed-attr','aria-hidden-focus',
      'aria-prohibited-attr','button-name','link-name','label','select-name','input-button-name',
      'html-has-lang','html-lang-valid','valid-lang','image-alt','document-title','heading-order',
      'landmark-one-main','page-has-heading-one','nested-interactive','duplicate-id-aria'];
    const result=await axe.run(document,{runOnly:{type:'rule',values:rules},resultTypes:['violations']});
    return result.violations.map(v=>v.id+' '+v.nodes[0].target.join(' '));
  });
  assert.deepEqual(issues,[],path+' accessibility');
}

// Read what the browser parsed, including the no-script version. A chapter can
// have both a reading collection and an independently browsable 1922 edition.
async function surface(page,path,interactive,anchor='') {
  await page.goto(base+path+anchor);
  if (interactive && (path==='one-and-many/' || /^read\/[^/]+\/$/.test(path))) await page.locator('#fragment-jump').waitFor();
  const result=await page.evaluate(async()=>{
    await document.fonts.ready;
    const main=document.querySelector('main');
    const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);
    return {heading:main?.querySelector('h1')?.textContent.trim(),width:document.documentElement.scrollWidth,
      duplicates:ids.length-new Set(ids).size,
      cards:[...document.querySelectorAll('article.fragment')].map(el=>{
        const column=el.querySelector('.parallel-text > .original-text');
        const translation=el.querySelector('.parallel-text > .translation-text')?.cloneNode(true);
        translation?.querySelectorAll('.source-label,.edition-scope-note').forEach(el=>el.remove());
        return [el.id,el.dataset.translation||el.dataset.defaultTranslationId,column?.textContent,translation?.textContent];
      })};
  });
  const label=path+(interactive?' interactive':' static');
  assert.ok(result.heading,label+' heading');
  assert.equal(result.duplicates,0,label+' duplicate IDs');
  assert.ok(result.width<=page.viewportSize().width+2,label+' width '+result.width);
  if (interactive && !anchor) await accessibility(page,path);
  return new Map(result.cards.map(([id,edition,text,translation])=>[id,{edition,text,translation}]));
}

async function checkEditions(page,rows,staticCards,liveCards) {
  const checks=rows.map(f=>{
    const stat=staticCards.get(f.id),live=liveCards.get(f.id);
    const first=preferredEdition(f);
    assert.ok(stat && live,f.id+' missing card');
    assert.equal(stat.edition,first.id,f.id+' static default');
    assert.equal(live.edition,first.id,f.id+' interactive default');
    const norm=s=>s.replace(/\s/gu,'').normalize('NFC');
    assert.equal(norm(live.text),norm(stat.text),f.id+' original differs on load');
    assert.equal(norm(live.translation),norm(stat.translation),f.id+' translation differs on load');
    return {id:f.id,links:f.crossReferences||[],options:f.translations.map(o=>{
      const r=readingForOption(f,o);
      return {id:o.id,text:translationReadingText(r),note:r.editionScopeNote};
    })};
  });
  const issues=await page.evaluate(items=>{
    const errors=[];
    const norm=s=>s.replace(/\s/gu,'').normalize('NFC');
    for (const {id,links,options} of items) {
      const card=()=>document.getElementById(id);
      const original=()=>card().querySelector('.parallel-text > .original-text');
      const reference=original(),before=reference.innerHTML;
      for(const o of options) {
        const select=card().querySelector('[data-translation-select]');
        if (select && select.value!==o.id) {
          select.value=o.id;
          select.dispatchEvent(new Event('change',{bubbles:true}));
        }
        const check=(valid,message)=>{if(!valid)errors.push([id,o.id,message])};
        check(card().dataset.translation===o.id,'wrong edition');
        check(original()===reference && reference.innerHTML===before,'original changed');
        const translation=card().querySelector('.parallel-text > .translation-text').cloneNode(true);
        check(translation.querySelector('.source-label')?.textContent.trim(),'missing credit');
        if(o.note)check(card().querySelector('.edition-scope-note')?.textContent===o.note,'lost scope');
        translation.querySelectorAll('.source-label,.edition-scope-note').forEach(el=>el.remove());
        check(norm(translation.textContent)===norm(o.text),'translation differs');
        for(const target of links)check(card().querySelector('.fragment-notes a[href$="#'+target+'"]'),'lost link to '+target);
      }
    }
    return errors;
  },checks);
  assert.deepEqual(issues.slice(0,8),[]);
  return checks.reduce((sum,c)=>sum+c.options.length,0);
}

async function collection(){
  const plain=await session(false,375),enhanced=await session(true,320);
  // This route reuses chapter IDs. Give edition sweeps separate storage
  // so the last translation tried here is not a chapter's initial preference.
  const path='one-and-many/';
  const thread=await session(true,320);
  const a=await plain.newPage(),b=await thread.newPage();
  const [stat,live]=await Promise.all([surface(a,path,false),surface(b,path,true)]);
  assert.deepEqual([...stat.keys()],[...live.keys()]);
  const allReadings=[...data('one-and-many').fragments,...JSON.parse(read('one-and-many/later.json')).map(laterPassage)];
  // Editions of a differently punctuated text and external editions belong in
  // the notes. Neither should replace the parallel text or a saved AI choice.
  const ion=b.locator('[id="36-B-1"]');
  assert.match(await ion.locator('.edition-witness').filter({hasText:'Isaac Preston Cory'}).textContent(),/virtue of each one of these three/);
  for(const id of ['one-isidorus','one-nicomachus','82-B-3']){
    const external=allReadings.find(f=>f.id===id).externalEnglishEditions[0];
    assert.equal(await b.locator(`[id="${id}"] .external-english a`).first().getAttribute('href'),external.url);
  }
  const porphyry=b.locator('#one-porphyry');
  assert.match(await porphyry.locator('.parallel-text .source-label').first().textContent(),/Stanley/);
  assert.match(await a.locator('#one-porphyry .fragment-notes').textContent(),/Guthrie/);
  const modeEditions=await checkEditions(b,allReadings,stat,live);
  console.log(allReadings.length+' chronological readings, '+modeEditions+' editions');
  await thread.close();
  await a.close();
  const todo=pages.filter(page=>page!==path);
  async function worker(){
    let editions=0,cards=0;
    const a=await plain.newPage(),b=await enhanced.newPage();
    while(todo.length){
      const path=todo.shift();
      const [staticCards,main]=await Promise.all([surface(a,path,false),surface(b,path,true)]);
      if(!/^read\/[^/]+\/$/.test(path))continue;
      const {fragments,originals}=data('chapters/'+path.split('/')[1]);
      const rows=fragments.length?fragments:originals;
      editions+=await checkEditions(b,rows,staticCards,main);
      if(fragments.length && originals.length){
        const witnesses=await surface(b,path,true,'#'+originals[0].id);
        editions+=await checkEditions(b,originals,staticCards,witnesses);
      }
      cards+=fragments.length+originals.length;
    }
    return {cards,editions};
  }
  const results=await Promise.all([worker(),worker()]);
  const cards=results.reduce((n,r)=>n+r.cards,0);
  const editions=results.reduce((n,r)=>n+r.editions,0);
  await Promise.all([plain.close(),enhanced.close()]);
  const entries=[...data('corpus').fragments.filter(f=>!f.aliasOf),...data('originals').fragments];
  assert.equal(cards,entries.length);
  assert.equal(editions,entries.reduce((n,f)=>n+f.translations.length,0));
  console.log(pages.length+' pages with and without JavaScript, '+cards+' cards, '+editions+' editions');
}

async function artworkAndPrint() {
  const ctx=await session(true,1100);
  const page=await ctx.newPage();
  await page.goto(base);
  await page.locator('.gallery-index').waitFor();
  assert.equal(await page.locator('.in-motion').count(),0,'Respect reduced motion');
  const ornaments=page.locator('.firmament :is(.meander,.waves)');
  const playing=()=>ornaments.evaluateAll(list=>list.map(el=>getComputedStyle(el).animationPlayState));
  assert.deepEqual(await playing(),['paused','paused']);
  await page.locator('.motion-control').click();
  assert.deepEqual(await playing(),['running','running']);
  await page.waitForFunction(()=>document.querySelector('.firmament .meander').getCTM().b>0 &&
    document.querySelector('.firmament .waves').getCTM().b<0);
  await page.locator('.motion-control').click();
  assert.deepEqual(await playing(),['paused','paused']);
  const portrait=()=>page.locator('.frontispiece').getAttribute('data-artwork');
  const first=await portrait();
  await page.locator('[data-art-step="1"]').click();
  assert.notEqual(await portrait(),first);
  await page.locator('[data-expand-art]').click();
  await page.locator('.art-stage img').evaluate(img=>img.decode());
  await page.keyboard.press('ArrowLeft');
  assert.equal(await portrait(),first);
  const subject=await page.locator('.frontispiece-art').getAttribute('href');
  assert.equal(await page.locator('.art-links a').first().getAttribute('href'),new URL(subject,base).href);
  await page.keyboard.press('Escape');
  await page.goto(base+'read/hippo/');
  await page.locator('#fragment-jump').waitFor();
  const notes=page.locator('.fragment-notes');
  await notes.first().locator('summary').first().click();
  const open=()=>notes.evaluateAll(rows=>rows.map(row=>row.open));
  const before=await open();
  assert.ok(before.includes(true) && before.includes(false));
  const pdf=await page.pdf({format:'A4'});
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  assert.deepEqual(await open(),before,'Printing changed which source notes were open');
  const images=[...files].filter(path=>/^art\/.*\.(?:webp|jpe?g|png|svg)$/i.test(path));
  const bad=await page.evaluate(async urls=>{
    const failed=[];
    async function decode(){
      while(urls.length){
        const img=new Image();
        img.src=urls.shift();
        try{await img.decode()}catch{failed.push(img.src)}
      }
    }
    await Promise.all([decode(),decode(),decode(),decode()]);
    return failed;
  },images.map(path=>base+path));
  assert.deepEqual(bad,[]);
  // Incorrect plate dimensions cause a layout jump when a lazy image loads.
  const plates=data('figures').figures.flatMap(f=>f.plates);
  const mismatches=await page.evaluate(async rows=>{
    const errors=[];
    for (const {src,width,height} of rows){
      const img=new Image();
      img.src=src;
      await img.decode();
      if(img.naturalWidth!==width||img.naturalHeight!==height)errors.push(src);
    }
    return errors;
  },plates.filter(p=>p.file.endsWith('.jpg')).map(p=>({...p,src:base+'art/figures/'+p.file})));
  assert.deepEqual(mismatches,[]);
  console.log(images.length+' images decoded and print state restored');
  await ctx.close();
}
// A single request for the entire corpus would mask missing cross-chapter
// citations. Check the per-chapter payload before opening global search.
async function journeys() {
  const ctx=await session(true,390);
  const a=await ctx.newPage(), b=await ctx.newPage();
  const open=async(page,slug)=>{
    await page.goto(base+'read/'+slug+'/');
    await page.locator('#fragment-jump').waitFor();
    await page.evaluate(()=>document.fonts.ready);
  };
  await Promise.all([open(a,'epicharmus'),open(b,'heraclitus')]);
  const jump=async(page,id)=>{
    await page.locator('#fragment-jump').selectOption(id);
    await page.locator('.fragment.target[id="'+id+'"]').waitFor();
  };
  await jump(a,'23-B-12');
  await jump(b,'22-B-50');
  await jump(a,'23-B-17');
  const positions=await a.evaluate(()=>JSON.parse(localStorage.getItem('presocratic.positions')));
  assert.equal(positions.heraclitus.id,'22-B-50');
  assert.equal(positions.epicharmus.id,'23-B-17');
  await a.close();

  const card=b.locator('[id="22-B-50"]');
  const select=card.locator('[data-translation-select]');
  const diels='de-hermann-diels-22-b-50';
  await select.selectOption(diels);
  await card.locator('[data-action="save"]').click();
  await card.locator('[aria-pressed=true][data-action="save"]').waitFor();
  await b.close();
  const p=await ctx.newPage();
  await p.goto(base);
  await p.locator('.masthead [data-action=bookmarks]').click();
  await p.locator('.bookmark-item a').click();
  const target=p.locator('[id="22-B-50"]');
  await target.locator('[data-translation-select]').waitFor();
  assert.equal(await target.locator('[data-translation-select]').inputValue(),diels);
  await target.locator('details.transmission > summary').click();
  await target.locator('.transmission-witnesses').waitFor();
  await target.locator('[data-action=compare]').click();
  assert.equal(await p.locator('[data-comparison-side]').count(),2);
  await p.locator('.comparison-original summary').click();
  const negative=p.locator('.comparison-original [data-greek-word="οὐκ"]').first();
  await negative.click();
  await p.locator('#lsj-content[aria-busy=false]').waitFor();
  assert.match(await p.locator('#lsj-content .word-fit').innerText(),/οὐ.*adverb.*ἀλλὰ/s);
  const keep=p.locator('#lsj-dialog [data-keep]');
  await keep.click();
  await p.locator('#lsj-dialog [data-keep][aria-pressed=true]').waitFor();
  await keep.click();
  await p.locator('#lsj-dialog [data-keep][aria-pressed=false]').waitFor();
  await p.keyboard.press('Escape');
  await negative.waitFor();
  await p.keyboard.press('Escape');

  await jump(p,'22-B-1');
  const logos=p.locator('[id="22-B-1"] .original-text [data-greek-word="λόγου"]').first();
  await logos.click();
  const links=p.locator('#lsj-dialog .logeion-tools a');
  await links.first().waitFor();
  assert.deepEqual(await links.evaluateAll(list=>list.map(a=>decodeURIComponent(new URL(a.href).pathname))),
    ['/λόγος','/λογόω','/morpho/λόγου']);
  const reading=p.locator('#lsj-dialog .word-fit');
  assert.match(await reading.innerText(),/λόγος.*genitive/s);
  assert.match(await reading.innerText(),/τοῦδ/);
  assert.equal(await p.locator('.word-excerpt mark').innerText(),'λόγου');
  const article=reading.locator('[data-fit-peer="0"]').first();
  await article.press('Enter');
  await p.locator('#lsj-content[aria-busy=false]').waitFor();
  assert.equal(await p.locator('.word-excerpt mark').innerText(),'τοῦ');
  assert.ok(await p.locator('[data-fit-back]').evaluate(el=>document.activeElement===el));
  await p.keyboard.press('Enter');
  await p.locator('#lsj-content[aria-busy=false]').waitFor();
  assert.equal(await p.locator('.word-excerpt mark').innerText(),'λόγου');
  assert.equal(await p.locator('[data-fit-back]').count(),0);
  await p.locator('[data-lsj-step="1"]').click();
  await p.locator('#lsj-content[aria-busy=false]').waitFor();
  assert.equal(await p.locator('.word-excerpt mark').innerText(),'τοῦδ’');
  await p.locator('[data-lsj-step="-1"]').click();
  await p.locator('#lsj-content[aria-busy=false]').waitFor();
  await p.locator('#lsj-query').press('Enter');
  await p.locator('#lsj-content[aria-busy=false]').waitFor();
  assert.equal(await reading.count(),0,'Free dictionary search has no passage context');
  await p.keyboard.press('Escape');
  await p.waitForFunction(()=>document.activeElement?.dataset.greekWord==='λόγου');

  // Select in reverse order. The analysis must follow the text, preserve
  // alternative readings and return to the same selection after practice.
  await p.locator('.dictionary-tip [data-study-toggle]').click();
  await logos.click();
  await p.locator('[id="22-B-1"] .original-text .greek-word').first().click();
  await p.locator('[data-analyse]').click();
  await p.locator('.study-list').waitFor();
  assert.equal(await p.locator('.study-list .word-fit').count(),2);
  assert.match(await p.locator('.study-list .other-readings').last().textContent(),/λογόω/);
  assert.deepEqual(await p.locator('.study-list .to-morpho').evaluateAll(list=>list.map(a=>decodeURIComponent(new URL(a.href).pathname))),
    ['/morpho/τοῦ','/morpho/λόγου']);
  await p.locator('.grammar-help summary').click();
  await p.locator('.grammar-help a').filter({hasText:'Genitive'}).waitFor();
  await accessibility(p,'Word study');
  await p.locator('.grammar-help summary').click();
  await p.locator('[data-save="1"]').click();
  await p.locator('[data-practise]').click();
  await p.locator('[data-practice=reveal]').click();
  assert.match(await p.locator('.practice-answer .word-fit').innerText(),/genitive/);
  await p.locator('[data-practice=again]').click();
  assert.equal(await p.locator('.practice-prompt mark').innerText(),'λόγου');
  await p.locator('[data-practice=reveal]').press('Enter');
  await p.keyboard.press('ArrowRight');
  assert.equal(await p.locator('.practice-prompt mark').innerText(),'τοῦ');
  assert.match(await p.locator('.practice-source').innerText(),/Try 2/);
  await p.locator('[data-practice=reveal]').click();
  await p.locator('[data-practice=known]').click();
  assert.equal(await p.locator('#practice-summary').innerText(),'2 words reviewed');
  assert.equal(await p.locator('.practice progress').evaluate(el=>el.value),2);
  await p.locator('[data-practice=review]').click();
  assert.equal(await p.locator('.practice-prompt mark').innerText(),'τοῦ');
  await p.locator('[data-practice=reveal]').click();
  await p.keyboard.press('ArrowLeft');
  await p.locator('[data-practice=finish]').click();
  assert.equal(await p.locator('#practice-summary').innerText(),'Round ended');
  await p.locator('[data-practice=review]').click();
  assert.match(await p.locator('.practice-source').innerText(),/Try 2/);
  await p.locator('[data-practice=reveal]').click();
  await p.locator('[data-practice=known]').click();
  assert.equal(await p.locator('#practice-summary').innerText(),'One word reviewed');
  assert.equal(await p.locator('[data-practice=review]').count(),0);
  await p.locator('[data-practice=repeat]').click();
  await p.locator('[data-practice=back]').click();
  await p.locator('.study-list .word-fit').first().waitFor();
  await p.keyboard.press('Escape');
  await p.locator('[data-stop]').click();
  await p.goto(base);
  await p.locator('[data-vocabulary]').click();
  await p.locator('.study-dialog .word-fit').filter({hasText:'λόγος'}).waitFor();
  await p.locator('[data-practise]').click();
  assert.equal(await p.locator('.practice-prompt mark').innerText(),'λόγου');
  await p.locator('[data-practice=back]').click();
  await p.locator('.study-source').click();
  await p.locator('[id="22-B-1"].target').waitFor();

  await jump(p,'22-B-5');
  await p.locator('[id="22-B-5"] .original-text [data-greek-word="αἵματι"]').click();
  await reading.locator('.fit-group [data-fit-peer="4"]').press('Enter');
  await p.locator('#lsj-content[aria-busy=false]').waitFor();
  assert.equal(await reading.locator('.fit-group strong').textContent(),'μιαινόμενοι');
  assert.equal(await p.locator('.word-excerpt mark').textContent(),'μιαινόμενοι');
  await p.locator('[data-fit-back]').click();
  await p.locator('#lsj-content[aria-busy=false]').waitFor();
  assert.equal(await p.locator('.word-excerpt mark').textContent(),'αἵματι');
  await p.keyboard.press('Escape');

  await p.goto(base+'sources/');
  await p.locator('#source-filter').fill('Heraclitus, B50');
  await p.locator('#source-status').filter({hasText:/1 linked passage$/}).waitFor();
  await p.locator('#source-directory a[href*="22-B-50"]').first().waitFor();
  await p.goto(base+'find/');
  await p.locator('#meaning-query').fill('δικα[ιοσ]ύνη');
  await p.locator('#meaning-form button[type=submit]').click();
  await p.locator('#meaning-results a').click();
  await p.locator('.research-hit mark').filter({hasText:'δικα[ιοσ]ύνη'}).first().waitFor();

  // A transient failure must leave the page, the query and the retry usable.
  await p.route('**/data/word-search.json',route=>route.abort(),{times:1});
  await p.keyboard.press('Control+k');
  await p.locator('#global-search').fill('Heraclitus fr. 50');
  await p.locator('[data-action=retry-search]').click();
  await p.locator('#search-results [data-fragment-id="22-B-50"]').waitFor();
  assert.equal(await p.locator('#global-search').inputValue(),'Heraclitus fr. 50');
  await p.locator('#global-search').fill('foremost among the foremost');
  await p.locator('#search-results [data-fragment-id="82-B-11a"]').click();
  await p.waitForFunction(()=>CSS.highlights.has('reader-match'));
  const visible=await p.evaluate(()=>{
    const range=[...CSS.highlights.get('reader-match')][0];
    const rect=range.getBoundingClientRect();
    return rect.top>document.querySelector('.reader-toolbar').getBoundingClientRect().bottom
      && rect.bottom<document.querySelector('.reading-position').getBoundingClientRect().top
      && range.toString()==='foremost among the foremost';
  });
  assert.ok(visible,'A match in a long speech should open at the highlighted words');
  await p.goto(base+'concordance/?mode=surface&chapter=82&q='+encodeURIComponent('καί'));
  const speech=p.locator('.research-hit').filter({has:p.locator('.research-ref[href$="#82-B-11"]')});
  await speech.locator('.research-toggle').click();
  const occurrences=speech.locator('.research-positions a');
  assert.ok(await occurrences.count()>10);
  const position=Number(new URL(await occurrences.last().getAttribute('href')).searchParams.get('word'));
  await occurrences.last().click();
  const finalOccurrence=p.locator('[id="82-B-11"] .parallel-text .matched-word');
  await finalOccurrence.waitFor();
  assert.ok(await finalOccurrence.evaluate((el,i)=>el===el.closest('.original-text').querySelectorAll('[data-greek-word]')[i-1],position));
  await p.goto(base+'concordance/?context=1&chapter=22&q='+encodeURIComponent('λόγος'));
  const firstHit=p.locator('.research-hit').first();
  await firstHit.locator('.occurrence-notes').waitFor();
  await firstHit.locator('summary').click();
  await firstHit.locator('.occurrence-notes details a').first().click();
  const match=p.locator('.matched-word');
  await match.waitFor();
  assert.equal(await match.textContent(),'λόγον','The second use should open at its own position');
  await match.click();
  await p.locator('#lsj-content .lsj-concordance[href*="context=1"]').first().waitFor();
  await p.keyboard.press('Escape');
  await p.locator('[data-view=greek]').click();
  await jump(p,'22-B-50');
  const atFifty=p.locator('[id="22-B-50"]');
  const pick=atFifty.locator('[data-translation-select]');
  const options=await pick.locator('option').evaluateAll(nodes=>nodes.map(node=>node.value));
  const chosen=await pick.inputValue();
  await pick.selectOption(options.find(id=>id!==chosen));
  assert.ok(await atFifty.locator('.translation-text').isVisible(),'Choosing a translation should reveal it');
  await ctx.close();
  console.log('Resume, bookmarks, editions, sources, keyboard, word lookup and search recovery passed');
}

async function practiceRecovery() {
  const ctx=await session(true,320);
  const p=await ctx.newPage();
  // Select a word in the static chapter while its interactive edition
  // is still in flight. Exercise the transition before opening Practice.
  let release;
  const pending=new Promise(resolve=>{ release=resolve; });
  await p.route('**/data/chapters/hesiod.json',async route=>{
    await pending;
    await route.fallback();
  });
  await p.route('**/data/lsj.json',route=>route.abort(),{times:1});
  await p.goto(base+'read/hesiod/');
  await p.locator('.dictionary-tip [data-study-toggle]').click();
  const first=p.locator('[id="4-B-1"] .original-text .greek-word').first();
  await first.click();
  assert.equal(await first.getAttribute('aria-pressed'),'true');
  release();
  await p.locator('#fragment-jump').waitFor({state:'attached'});
  assert.equal(await first.getAttribute('aria-pressed'),'true','Word selection lost when the chapter loaded');
  await p.locator('[data-quiz]').click();
  assert.equal(await p.locator('[data-practise]').innerText(),'Try again');
  await p.locator('[data-practise]').click();
  assert.equal(await p.locator('.practice-prompt mark').innerText(),'τὰς');
  await p.locator('[data-practice=reveal]').click();
  await p.locator('.practice-answer .word-fit').waitFor();
  await accessibility(p,'Practice');
  assert.ok(await p.locator('.study-content').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await ctx.close();
}

async function oneAndMany(){
  const ctx=await session(true,390);
  const home=await ctx.newPage(), chapter=await ctx.newPage();
  const mode=base+'one-and-many/';
  await home.goto(base);
  await home.locator('.thinker-order').waitFor();
  assert.ok(await home.locator('.thinker-list .thinker').count()>=53);
  await chapter.goto(base+'read/heraclitus/#22-B-46');
  await chapter.locator('[id="22-B-46"].target').waitFor();
  assert.equal(await chapter.locator('.reading-location span').innerText(),'Heraclitus');
  await home.locator('[data-continue][href$="#22-B-46"]').waitFor();
  await chapter.locator('#edition-select').selectOption('original');
  await chapter.locator('[id="ogl-22-46"].target').waitFor();
  await chapter.locator('#edition-select').selectOption('parallel');
  await chapter.locator('[id="22-B-46"].target').waitFor();
  await chapter.locator('#fragment-jump').selectOption('22-B-50');
  await home.locator('[data-continue][href$="#22-B-50"]').waitFor();
  assert.equal(await home.locator('[data-continue] span').count(),1);
  const entry=chapter.locator('[data-thread-entry]');
  const selected=await chapter.locator('[data-translation-select="22-B-50"]').inputValue();
  assert.equal(await entry.evaluate(a=>a.href),mode+'?translation='+selected+'#22-B-50');
  const diels='?translation=de-hermann-diels-22-b-50#22-B-50';
  await chapter.goto(base+'read/heraclitus/'+diels);
  await chapter.locator('[id="22-B-50"].target').waitFor();
  const shared=await entry.evaluate(a=>a.href);
  assert.equal(shared,mode+diels);
  await chapter.goto(shared);
  await chapter.locator('[id="22-B-50"].target .parallel-text>.translation-text[lang=de]').waitFor();
  assert.equal(await chapter.locator('[id="22-B-50"] .thread-heading a').evaluate(a=>a.href),base+'read/heraclitus/'+diels);
  await chapter.close();
  const ornament=el=>getComputedStyle(el,'::before').maskImage;
  assert.match(await home.locator('.thread-link').evaluate(ornament),/one-and-many\/palmette\.svg/);
  assert.equal(await home.locator('.epigraph a').count(),0);
  assert.match(await home.locator('.epigraph figcaption').innerText(),/Peter Kingsley, Reality/);
  const feature=home.locator('.home-opening .thread-link');
  assert.equal(await feature.evaluate(a=>a.href),mode);
  const position=await feature.boundingBox();
  assert.ok(position.y>=0 && position.y+position.height<=home.viewportSize().height,
    'The chronological reading should be visible without scrolling on mobile');
  const description=await feature.locator('small').innerText();
  await feature.click();
  const p=home;
  await p.locator('#fragment-jump').waitFor();
  assert.equal(await p.locator('.thread-intro figure a').count(),0);
  assert.match(await p.locator('.thread-intro figcaption').innerText(),/Thomas McEvilley, quoted by Algis Uždavinys/);
  assert.match(await p.locator('.thread-intro').evaluate(ornament),/one-and-many\/palmette\.svg/);
  const expected=data('one-and-many').fragments.map(f=>f.id).concat(JSON.parse(read('one-and-many/later.json')).map(f=>f.id));
  assert.ok(description.startsWith(expected.length+' passages'), 'Home page understates or overstates the reading');
  const order=await p.locator('.fragment').evaluateAll(nodes=>nodes.map(el=>el.id));
  assert.deepEqual(order.filter(id=>!id.startsWith('one-')),expected.filter(id=>!id.startsWith('one-')));
  assert.deepEqual(order.filter(id=>id.startsWith('one-')),expected.filter(id=>id.startsWith('one-')));
  assert.equal(await p.locator('.fragment .thread-heading').count(),expected.length);
  // The citation must retain the qualification shown above the words.
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,
    value:{writeText:async text=>{window.copiedCitation=text}}}));
  for(const [id,voice] of [['44-B-8','Attributed to Philolaus'],['58-B-1a','Pythagorean Memoirs']]){
    await p.locator('[id="'+id+'"] [data-action=copy-text]').click();
    assert.ok((await p.evaluate(()=>window.copiedCitation)).startsWith(voice+' — '),id);
  }
  const stops=await p.locator('.thread-index nav a').count();
  assert.ok(stops>=30);
  assert.equal(await p.locator('.fragment .thread-heading h2').count(),stops);
  const ranges=await p.locator('.thread-index nav a').evaluateAll(rows=>rows.map(a=>[a.hash.slice(1),a.querySelector('.thread-range').textContent]));
  for(const [i,[id,range]] of ranges.entries()){
    const start=order.indexOf(id)+1,end=i+1<ranges.length?order.indexOf(ranges[i+1][0]):order.length;
    assert.ok(start>0&&end>=start);
    assert.equal(range,start===end?String(start):start+'–'+end);
  }
  await p.goto(mode+'?show=original&match=θεός#21-B-23');
  await p.locator('[id="21-B-23"].target').waitFor();
  await p.locator('.reader-toolbar>.mobile-contents').click();
  const field=p.locator('.thread-toc input');
  const current=p.locator('.thread-toc a[aria-current=location]');
  const results=p.locator('.thread-toc nav[aria-label="Matching passages"] a');
  assert.match(await current.textContent(),/Xenophanes/);
  // Work titles such as Plato's Parmenides must survive DK shorthand parsing.
  const missing=await field.evaluate(input=>{
    const list=document.querySelector('.thread-toc nav[aria-label="Matching passages"]');
    const missed=[];
    for(const card of document.querySelectorAll('article.fragment')){
      input.value=card.getAttribute('aria-label');
      input.dispatchEvent(new Event('input',{bubbles:true}));
      if(![...list.querySelectorAll('a')].some(a=>a.hash==='#'+card.id))missed.push(input.value);
    }
    return missed;
  });
  assert.deepEqual(missing,[],'Every displayed citation should find its own passage');
  await field.fill('unus mihi pro populo');
  assert.equal(await results.locator('small[lang=la] mark').count(),1);
  assert.equal(await results.locator('.thread-credit').textContent(),'Latin');
  await field.fill('dimidium commatis');
  assert.equal(await results.locator('small[lang=mul] mark').count(),1);
  assert.equal(await results.locator('.thread-credit').textContent(),'Greek and Latin');
  await field.fill('Heraclitus B50');
  assert.equal(await results.count(),1);
  assert.ok((await results.getAttribute('href')).endsWith('#22-B-50'));
  await field.fill('#'+order.length);
  assert.ok((await results.getAttribute('href')).endsWith('#one-sallustius'));
  await field.press('ArrowDown');
  assert.ok(await results.evaluate(a=>a===document.activeElement));
  await p.keyboard.press('ArrowUp');
  assert.ok(await field.evaluate(e=>e===document.activeElement));
  await field.fill('');
  await p.locator('.thread-toc a[href$="#22-B-10"]').click();
  await p.locator('[id="22-B-10"].target').waitFor();
  assert.ok(!new URL(p.url()).searchParams.has('match'));
  assert.ok(!new URL(p.url()).searchParams.has('show'));
  await p.locator('[data-action=next-fragment]').click();
  const card=p.locator('[id="22-B-50"]');
  await p.locator('[id="22-B-50"].target').waitFor();
  const text=await card.locator('.original-text').first().textContent();
  await card.locator('[data-translation-select]').selectOption('de-hermann-diels-22-b-50');
  assert.equal(await card.locator('.original-text').first().textContent(),text);
  assert.ok(p.url().startsWith(mode+'?translation=de-hermann-diels-22-b-50'));
  assert.ok((await card.locator('.thread-heading a').evaluate(a=>a.href)).startsWith(base+'read/heraclitus/?translation=de-'));
  await p.goBack();
  await card.locator('.parallel-text>.translation-text[lang=en]').waitFor();
  await card.locator('.original-text .greek-word').first().click();
  await p.locator('#lsj-content .word-fit').waitFor();
  await p.keyboard.press('Escape');
  await p.locator('.reader-toolbar>.mobile-contents').click();
  assert.match(await current.textContent(),/Heraclitus/);
  await field.fill('συμφερομενος');
  assert.equal(await p.locator('.thread-toc a[href$="#one-numenius"] small[lang=grc] mark').count(),1);
  await accessibility(p,'Chronological search');
  await field.fill('the god who is second and third');
  await field.press('Enter');
  const late=p.locator('#one-numenius');
  await p.locator('#one-numenius.target').waitFor();
  await late.locator('.source-label').filter({hasText:'AI translation'}).waitFor();
  await late.locator('[data-action=compare]').click();
  await p.locator('.comparison-panel').filter({hasText:'Edwin Hamilton Gifford'}).locator('a').click();
  await late.locator('.fragment-notes[open]').waitFor();
  assert.match(await late.locator('.source-label').innerText(),/Gifford/);
  await p.locator('.reader-toolbar>.mobile-contents').click();
  const destination=p.locator('.thread-toc nav[aria-label=Chronology] a[href$="#22-B-10"]');
  assert.ok(!new URL(await destination.evaluate(a=>a.href)).searchParams.has('witness'));
  await p.keyboard.press('Escape');
  await late.locator('.fragment-notes summary').first().click();
  await late.locator('[data-action=save]').click();
  await p.locator('#one-numenius [data-action=save][aria-pressed=true]').waitFor();
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage['presocratic.last']).id),'22-B-50');
  await p.goto(base);
  await p.locator('[data-continue][href$="#22-B-50"]').waitFor();
  await p.evaluate(()=>{localStorage['presocratic.bookmarks']=JSON.stringify(['one-previous','one-numenius'])});
  await p.locator('[data-action=bookmarks]').click();
  await p.locator('.bookmark-item [data-id="one-previous"]').click();
  await p.locator('.bookmark-item [data-id="one-previous"]').waitFor({state:'detached'});
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage['presocratic.bookmarks'])),['one-numenius']);
  await p.locator('.bookmark-item a[href$="#one-numenius"]').click();
  await p.locator('#one-numenius.target').waitFor();
  assert.ok(p.url().startsWith(mode));
  await p.goto(mode);
  await p.locator('.resume-reading[href$="#one-numenius"]').click();
  await p.locator('#one-numenius.target').waitFor();
  await p.locator('#fragment-jump').selectOption('one-sallustius');
  await p.locator('[data-action=next-fragment]:disabled').waitFor();
  await p.locator('.reader-tools-menu summary').click();
  await p.locator('#chapter-language').selectOption('ai');
  assert.equal(await p.locator('.fragment > .parallel-text > .translation-text > .source-label').filter({hasText:'AI translation'}).count(),expected.length);
  assert.equal(await p.locator('.fragment .translation-review').count(),expected.length);
  await p.goto(mode+'#one-previous');
  await p.waitForURL(mode);
  await ctx.close();
  console.log('Chronology, editions, vocabulary, bookmarks and independent reading positions');
}


async function greekLearning(){
  const ctx=await session(true,320);
  const p=await ctx.newPage(), q=sel=>p.locator(sel);
  await p.goto(base+'one-and-many/#one-numenius');
  await q('#one-numenius.target').waitFor();
  // Use a finger on the sticky toolbar. The automation's scrollIntoView
  // would otherwise centre the toolbar by scrolling to a different passage.
  const rect=await q('.reader-tools-menu summary').first().boundingBox();
  await p.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
  await q('[data-action="word-list"]').click();
  await q('.word-list-rows li').first().waitFor();
  await accessibility(p,'Passage vocabulary');
  for(const form of ['σχιζ','θεο']){
    await q('.word-list-tools input').fill(form);
    await q('.word-list-rows li:visible input').first().check();
  }
  await q('.word-list-dialog [data-study]').click();
  await q('.study-list .word-fit').first().waitFor();
  assert.equal(await q('.study-list .word-fit').count(),2);
  const download=p.waitForEvent('download');
  await q('[data-anki]').click();
  const file=await download;
  assert.equal(file.suggestedFilename(),'presocratic-greek.txt');
  const deck=readFileSync(await file.path(),'utf8');
  assert.match(deck,/σχίζεται/);
  assert.match(deck,/Numenius/);
  assert.equal(deck.trim().split('\n').filter(line=>!line.startsWith('#')).length,2);
  await q('[data-save-all]').click();
  await q('[data-save-all]:disabled').waitFor();
  await q('[data-practise]').click();
  await q('[data-practice=gap]').check();
  await q('#practice-input').fill('θεος');
  await q('#practice-input').press('Enter');
  await q('.practice-feedback').filter({hasText:'Right letters'}).waitFor();
  await q('[data-practice=known]').click();
  await q('[data-practice=back]').click();
  await p.keyboard.press('Escape');
  await p.goto(base);
  await q('[data-vocabulary]').click();
  await q('.study-filter').fill('θεος');
  assert.equal(await q('.study-list > li').count(),1);
  assert.equal(await q('[data-due]').count(),0);
  await q('.study-filter').fill('');
  await q('[data-due]').click();
  assert.equal(await q('.practice-prompt mark').innerText(),'σχίζεται');
  await q('[data-practice=reveal]').click();
  await q('[data-practice=known]').click();
  await q('#practice-summary').waitFor();
  await q('[data-practice=back]').click();
  await q('.study-actions span').filter({hasText:'tomorrow'}).waitFor();
  await q('.study-source').last().click();
  await q('#one-numenius.target').waitFor();
  assert.ok(p.url().includes('word='));
  await p.goto(base+'read/heraclitus/#22-B-50');
  await q('[id="22-B-50"].target').waitFor();
  await q('[data-view="english"]').click();
  await q('.reader-body.view-english').waitFor();
  await q('.dictionary-tip [data-study-toggle]').click();
  await q('.reader-body.view-both').waitFor();
  await q('[data-open-list]').click();
  await q('.word-list-dialog [data-batch]').click();
  await q('.study-list .word-fit').first().waitFor();
  assert.ok(await q('.study-list > li').count()<=10);
  await ctx.close();
  console.log('Passage vocabulary, missing words, spaced review, export and exact return links passed');
}


async function continuousTexts() {
  const ctx=await session(true,360);
  const p=await ctx.newPage(), chapter=await ctx.newPage();
  await chapter.goto(base+'read/parmenides/#28-B-8');
  await chapter.locator('[id="28-B-8"].target').waitFor();
  const width=selector=>p.locator(selector).first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
  await p.goto(base+'read/parmenides/poem/');
  await p.locator('#poem-de').check();
  await p.locator('#show-originals').check();
  const greek=await width('.poem-original');
  await p.locator('[data-action=larger]').click();
  await p.locator('[data-action=theme]').click();
  assert.ok(await width('.poem-original')>greek);
  await chapter.locator('html[data-theme=paper]').waitFor();
  assert.equal(await chapter.locator('#fragment-jump').inputValue(),'28-B-8');
  await p.reload();
  await p.locator('.poem-german').first().waitFor();
  assert.ok(await p.locator('#show-originals').isChecked());
  assert.ok(await width('.poem-original')>greek);
  await p.goto(base+'read/empedocles/papyri/');
  assert.equal(await p.locator('html').getAttribute('data-theme'),'paper');
  const prior=await width('.papyrus-english');
  await p.locator('[data-action=smaller]').click();
  assert.ok(await width('.papyrus-english')<prior);
  await p.locator('#view-en').check();
  await p.reload();
  assert.ok(await p.locator('#view-en').isChecked());
  await p.goto(base+'read/empedocles/papyri/?show=original#cairo-i-1');
  await p.locator('#cairo-i-1 .papyrus-greek').waitFor();
  await p.goto(base+'read/empedocles/papyri/');
  assert.ok(await p.locator('#view-en').isChecked(),'Word link replaced the chosen view');
  await ctx.close();
}

async function linkedPosition(){
  const ctx=await session(true,861), page=await ctx.newPage();
  // Hold back the preceding diagrams until the requested card is in view.
  let release;
  const ready=new Promise(resolve=>{ release=resolve; });
  await page.route('**/art/figures/*',async route=>{
    await ready;
    await route.fallback();
  });
  await page.goto(base+'read/the-pythagorean-school/#58-B-1a');
  await page.locator('[id="58-B-1a"].target .original-text .greek-word').first().waitFor();
  const top=()=>page.locator('.fragment.target').evaluate(el=>el.getBoundingClientRect().top);
  const before=await top();
  const images=page.locator('.fragments > article .figure-zoom img');
  const reserved=await images.evaluateAll(nodes=>nodes.map(img=>[img.width,img.height]));
  release();
  assert.ok(reserved.length>=4 && reserved.every(([w,h])=>w>0 && h>0));
  const loaded=await images.evaluateAll(async nodes=>Promise.all(nodes.map(async img=>{
    img.loading='eager';
    await img.decode();
    return [img.width,img.height];
  })));
  assert.deepEqual(loaded,reserved);
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
  });
  assert.equal(await page.locator('#fragment-jump').inputValue(),'58-B-1a');
  assert.ok(Math.abs((await top())-before)<2,'Diagrams moved the linked passage');
  const name=page.locator('.reading-location span');
  assert.equal(await name.innerText(),'Pythagorean Memoirs');
  assert.ok(await name.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage['presocratic.last']).id),'58-B-1a');
  await ctx.close();
}

async function anacharsis() {
  const ctx=await session(true,390);
  const p=await ctx.newPage();
  await p.goto(base+'catalogue/');
  await p.locator('#index-search').fill('Ἀνάχαρσις');
  await p.locator('.thinker[href$="#10-X-33"]').click();
  const jump=p.locator('#fragment-jump');
  await p.locator('[id="10-X-33"].target').waitFor();
  await p.evaluate(()=>document.fonts.ready);
  await p.locator('[data-group="anacharsis"] > .reader-summary').waitFor();
  assert.equal(await jump.inputValue(),'10-X-33');
  await p.locator('[data-action="next-fragment"]:visible').first().click();
  await p.locator('[id="10-X-34"].target').waitFor();
  await jump.selectOption('10-X-47');
  const sailors=p.locator('[id="10-X-47"]');
  const original=await sailors.locator('.original-text').innerText();
  await sailors.locator('[data-translation-select]').selectOption('de-apelt-10-x-47');
  assert.equal(await sailors.locator('.original-text').innerText(),original);
  assert.match(await sailors.innerText(),/Variant reading/);
  await jump.selectOption('10-X-75');
  await p.locator('[data-group="banquet"][open] [id="10-X-75"].target').waitFor();
  assert.equal(await jump.inputValue(),'10-X-75');
  assert.equal(await p.locator('.reading-location span').innerText(),'Anacharsis');
  assert.match(await p.locator('.reading-location').innerText(),/X75 · \d+ \/ 82/);
  await p.goto(base);
  const resume=p.locator('[data-continue][href$="#10-X-75"]');
  await resume.waitFor();
  assert.equal(await resume.locator('span').textContent(),'Anacharsis · X75');
  await resume.click();
  await p.locator('[id="10-X-75"].target').waitFor();
  await p.goto(base+'read/anaxarchus/');
  await jump.waitFor();
  await p.locator('.coverage-line a[href$="#10-X-33"]').click();
  await p.locator('[data-group="anacharsis"][open] [id="10-X-33"].target').waitFor();
  await jump.selectOption('10-X-70');
  const bowl=p.locator('[id="10-X-70"] .figure-zoom');
  await bowl.click();
  await p.locator('#info-dialog .enlarged-figure img[src$="young-krater-173.jpg"]').waitFor();
  assert.equal(await p.locator('.figure-switch').count(),0);
  await p.keyboard.press('Escape');
  await p.goto(base+'read/critias/#88-B-2');
  await jump.waitFor();
  const first=p.locator('[id="88-B-2"] .figure-zoom').first();
  await first.press('Enter');
  const other=p.locator('.figure-switch button').nth(1);
  await other.click();
  assert.equal(await other.getAttribute('aria-pressed'),'true');
  assert.ok(await other.evaluate(el=>document.activeElement===el));
  const plate=p.locator('.enlarged-figure');
  assert.ok((await plate.locator('img').getAttribute('src')).endsWith('walters-stand.jpg'));
  assert.ok((await plate.locator('figcaption a').getAttribute('href')).endsWith('#fig118'));
  await p.keyboard.press('Escape');
  assert.ok(await first.evaluate(el=>document.activeElement===el));
  await ctx.close();
}

async function pairedReadings(width){
  const ctx=await session(true,width), p=await ctx.newPage();
  const tap=async selector=>{
    const r=await p.locator(selector).first().boundingBox();
    await p.mouse.click(r.x+r.width/2,r.y+r.height/2);
  };
  const card=p.locator('[id="82-B-11"]');
  const checkPlace=async n=>{
    await card.locator('[data-pairs="21"]').waitFor();
    await p.waitForFunction(()=>document.querySelector('[data-pairs="21"] .greek-word') && document.fonts.status==='loaded');
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await p.waitForFunction(n=>JSON.parse(localStorage['presocratic.last']||'{}').paragraph===n,n);
    const result=await card.evaluate((card,n)=>{
      const [a,b]=card.querySelector('[data-pairs]').children;
      const top=el=>el.getBoundingClientRect().top;
      const target=document.querySelector('.reader-toolbar').getBoundingClientRect().bottom+12;
      return [top(a.children[n-1]),top(b.children[n-1])].some(y=>Math.abs(y-target)<3);
    },n);
    assert.ok(result,'Paragraph '+n+' should be directly below the toolbar');
  };
  await p.goto(base+'read/gorgias/?paragraph=8#82-B-11');
  await card.locator('[data-pairs="21"] .greek-word').first().waitFor();
  await checkPlace(8);
  assert.ok(await card.evaluate(card=>{
    const [a,b]=card.querySelector('[data-pairs]').children;
    return [...a.children].every((para,i)=>{
      const left=para.getBoundingClientRect(),right=b.children[i].getBoundingClientRect();
      if(innerWidth>520)return Math.abs(left.top-right.top)<1;
      return left.bottom<right.top&&(!a.children[i+1]||right.bottom<a.children[i+1].getBoundingClientRect().top);
    });
  }));
  await tap('.reader-tools-menu summary');
  const select=p.locator('.paragraph-tools select');
  assert.equal(await select.inputValue(),'8');
  await select.selectOption('15');
  await checkPlace(15);
  await tap('[data-view=english]');
  await p.locator('.view-english').waitFor();
  await checkPlace(15);
  await tap('[data-view=both]');
  await p.locator('.view-both').waitFor();
  await checkPlace(15);
  await p.goto(base);
  await p.locator('[data-continue][href*="paragraph=15"]').click();
  await checkPlace(15);
  await p.goto(base+'read/gorgias/#82-B-11');
  await card.locator('.fragment-ref').waitFor();
  await p.waitForFunction(()=>!JSON.parse(localStorage['presocratic.last']).paragraph);
  await p.goto(base+'read/parmenides/?translation=it-679ccf13f50b3#28-B-8');
  const short=p.locator('[id="28-B-8"][data-translation="it-679ccf13f50b3"]');
  await short.waitFor();
  assert.equal(await short.locator('[data-pairs]').count(),0,'An excerpt cannot stand for a full paragraph sequence');
  await ctx.close();
}

async function savedReadings(){
  const ctx=await session(true,320);
  const chapter=await ctx.newPage();
  await chapter.goto(base+'read/heraclitus/?translation=de-hermann-diels-22-b-50#22-B-50');
  const card=chapter.locator('[id="22-B-50"].target');
  await card.locator('[data-action="save"]').click();
  await card.locator('[data-action="save"][aria-pressed=true]').waitFor();
  const other=await card.locator('[data-translation-select] option').evaluateAll(items=>items.find(o=>!o.selected).value);
  await card.locator('[data-translation-select]').selectOption(other);
  await chapter.close();
  const p=await ctx.newPage();
  await p.goto(base);
  await p.evaluate(()=>localStorage['presocratic.bookmarks']=JSON.stringify(['22-B-50','one-numenius']));
  await p.locator('.masthead [data-action=bookmarks]').click();
  const field=p.locator('#bookmark-search');
  await field.fill('Heraclitus B50');
  const saved=p.locator('.bookmark-item a');
  assert.equal(await saved.count(),1);
  assert.match(await saved.getAttribute('href'),/translation=de-hermann-diels-22-b-50/);
  const download=p.waitForEvent('download');
  await p.locator('[data-download-readings]').click();
  const text=readFileSync(await (await download).path(),'utf8');
  for(const s of ['λόγου','Hermann Diels','German rights','translation=de-hermann-diels-22-b-50#22-B-50'])assert.ok(text.normalize('NFC').includes(s),s);
  assert.doesNotMatch(text,/Numenius|undefined/);
  await field.fill('missing word xyz');
  assert.ok(await p.locator('[data-download-readings]').isDisabled());
  await field.fill('λογου');
  await saved.locator('mark').first().waitFor();
  await accessibility(p,'Saved fragments');
  await p.locator('.bookmark-item [data-id="22-B-50"]').click();
  await p.locator('.bookmark-item [data-id="22-B-50"]').waitFor({state:'detached'});
  assert.equal(await field.inputValue(),'λογου');
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage['presocratic.bookmarks'])),['one-numenius']);
  await ctx.close();
}

try {
  await pairedReadings(390);
  await pairedReadings(1280);
  await savedReadings();
  console.log('Long parallel readings, paragraph links, resume, saved editions and citation downloads passed');
  await linkedPosition();
  await continuousTexts();
  await anacharsis();
  await greekLearning();
  await oneAndMany();
  await journeys();
  await practiceRecovery();
  await collection();
  await artworkAndPrint();
  assert.deepEqual(failures,[]);
} finally {
  await browser.close();
}
