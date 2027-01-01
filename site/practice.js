import {grammarHelp} from './grammar.js';

// Keep occurrences distinct. The same form may have a different sense in context.
export function practiceRound(cards) {
  const pending = [...cards];
  const attempts = new Map();
  return {
    get current() { return pending[0]; },
    get retry() { return attempts.get(pending[0]) || 0; },
    get remaining() { return [...pending]; },
    get missed() { return cards.filter(card=>attempts.has(card)); },
    get recalled() { return cards.length - pending.length; },
    grade(known) {
      if (!pending.length) return;
      const card = pending.shift();
      if (!known) {
        attempts.set(card,(attempts.get(card) || 0) + 1);
        pending.push(card);
      }
    }
  };
}

// Compare the typed word to this occurrence, never to its dictionary headword.
// Transliterate the known Greek form so digraphs need no guesswork on input.
const roman = new Map([
  ['α','a'], ['β','b'], ['γ','g'], ['δ','d'], ['ε','e'], ['ζ','z'],
  ['η','h'], ['θ','th'], ['ι','i'], ['κ','k'], ['λ','l'], ['μ','m'],
  ['ν','n'], ['ξ','x'], ['ο','o'], ['π','p'], ['ρ','r'], ['σ','s'],
  ['τ','t'], ['υ','u'], ['φ','ph'], ['χ','ch'], ['ψ','ps'], ['ω','w']
]);
const normal = text => text.trim().normalize('NFD').toLowerCase().replace(/ς/g,'σ').replace(/[’᾽᾿ʼ]/g,"'");
// An iota subscript decomposes to a combining mark. Retain the letter
// before removing accents so that τῷ accepts ΤΩΙ and tōi.
const letters = text => text.replace(/\u0345/g,'ι').replace(/\p{M}/gu,'').replace(/'$/,'');

export function checkGap(input, form) {
  const typed = normal(input), target = normal(form);
  if (!typed) return 'empty';
  if (typed === target) return 'exact';
  const word = letters(target);
  if (letters(typed) === word) return 'marks';
  const withoutIota = letters(target.replace(/\u0345/g,''));
  if (letters(typed.replace(/\u0345/g,'')) === withoutIota) return 'iota';
  if (![...word].every(letter => roman.has(letter))) return 'different';
  const keys = typed.normalize('NFC').replace(/'$/,'').replace(/ē/g,'h').replace(/ō/g,'w')
    .replace(/y/g,'u');
  // Read kh as an alternative to ch only at a chi. In δίκη the same
  // keys stand for two separate letters, kappa and eta.
  function matches(input, spelling) {
    let at = 0;
    for (const letter of spelling) {
      const key = roman.get(letter);
      if (!input.startsWith(key,at) && !(letter === 'χ' && input.startsWith('kh',at))) return false;
      at += key.length;
    }
    return at === input.length;
  }
  const options = [keys];
  if (target.includes('\u0314')) options.push(word.startsWith('ρ') ? keys.replace(/^rh/,'r') : keys.replace(/^h/,''));
  if (options.some(input => matches(input,word))) return 'latin';
  if (withoutIota !== word && options.some(input => matches(input,withoutIota))) return 'iota';
  return 'different';
}

function gapPrompt(question, reveal) {
  question.innerHTML = `
    <label for="practice-input">Type the missing word</label>
    <input id="practice-input" autocomplete="off" autocapitalize="off" spellcheck="false"
      aria-describedby="practice-context practice-hint">
    <span id="practice-hint">Accents optional · Greek or Latin letters</span>
    <details><summary>Latin keys</summary>
      η h or ē · θ th · κ k · ξ x · υ u or y · φ ph · χ ch or kh · ψ ps · ω w or ō
      <br>For ᾳ, ῃ, ῳ use ai, ēi, ōi.
    </details>`;
  const field = question.querySelector('input');
  field.oninput = () => { reveal.textContent = field.value.trim() ? 'Check answer' : 'Reveal answer'; };
  field.onkeydown = event => {
    if (event.key !== 'Enter' || event.isComposing || event.repeat) return;
    event.preventDefault();
    reveal.click();
  };
  return field;
}

function gapFeedback(answer, typed, form) {
  const result = checkGap(typed, form);
  if (result === 'empty') return;
  const message = {
    exact: 'Correct.',
    marks: 'Right letters. Compare the accents and other marks.',
    iota: 'Check the iota subscript (ᾳ, ῃ, ῳ) against the printed word.',
    latin: 'Correct in transliteration.',
    different: 'Compare your answer with the highlighted word.'
  };
  const feedback = document.createElement('p');
  feedback.className = 'practice-feedback';
  feedback.id = 'practice-feedback';
  feedback.textContent = result === 'exact' ? message.exact : '“' + typed.trim() + '” · ' + message[result];
  answer.prepend(feedback);
  answer.setAttribute('aria-describedby', 'practice-feedback practice-form');
}

export function startPractice(container, cards, onBack, skipped=0, onGrade=()=>{}, fillGap=false) {
  if (!cards.length) return onBack();
  const round = practiceRound(cards);
  const view = document.createElement('section');
  view.className = 'practice';
  view.setAttribute('aria-label', 'Greek practice');
  view.innerHTML = `
    <div class="practice-top">
      <button type="button" data-practice="back">← Back to words</button>
      <span role="status"></span>
    </div>
    <progress aria-label="Words recalled"></progress>
    <div class="practice-card"></div>
    <div class="practice-footer">
      <span></span>
      <button type="button" data-practice="finish" hidden>Finish round</button>
    </div>`;
  container.replaceChildren(view);
  const status = view.querySelector('[role="status"]');
  const progress = view.querySelector('progress');
  const panel = view.querySelector('.practice-card');
  const footer = view.querySelector('.practice-footer');
  const finish = footer.querySelector('button');
  if (skipped) footer.querySelector('span').textContent =
    skipped + (skipped===1 ? ' word has' : ' words have') + ' no local answer and will stay in the word list.';
  progress.max = cards.length;
  view.querySelector('[data-practice="back"]').onclick = () => onBack();

  function summary() {
    container.scrollTop = 0;
    finish.hidden = true;
    const remaining = round.remaining;
    const review = remaining.length ? remaining : round.missed;
    panel.innerHTML = `
      <h3 id="practice-summary"></h3>
      <div class="practice-actions">
        <button type="button" data-practice="repeat" aria-describedby="practice-summary">Practice again</button>
      </div>`;
    panel.querySelector('h3').textContent = remaining.length ? 'Round ended' :
      cards.length === 1 ? 'One word reviewed' : `${cards.length} words reviewed`;
    const repeat = panel.querySelector('[data-practice="repeat"]');
    repeat.onclick = () => startPractice(container, cards, onBack, skipped, onGrade, fillGap);
    if (remaining.length || (review.length && review.length < cards.length)) {
      const retry=document.createElement('button');
      retry.type='button';
      retry.dataset.practice='review';
      retry.setAttribute('aria-describedby','practice-summary');
      retry.textContent=remaining.length ? 'Resume round' : `Review ${review.length} again`;
      retry.onclick=remaining.length ? show : () => startPractice(container,review,onBack,0,onGrade,fillGap);
      repeat.textContent='Repeat all';
      repeat.after(retry);
      retry.focus();
    } else repeat.focus();
  }
  finish.onclick=summary;

  function show() {
    const card = round.current;
    progress.value = round.recalled;
    status.textContent = `${round.recalled} of ${cards.length} recalled`;
    container.scrollTop = 0;
    if (!card) return summary();
    finish.hidden = !round.missed.length;
    const retry = round.retry;
    panel.innerHTML = `
      <p class="practice-source"></p>
      <p class="practice-prompt" id="practice-context" lang="grc"><mark id="practice-form"></mark></p>
      <div id="practice-question"></div>
      <div class="practice-actions">
        <label class="practice-mode"><input type="checkbox" data-practice="gap"> Fill the gap</label>
        <button type="button" data-practice="reveal" aria-describedby="practice-form practice-question practice-context">Reveal answer</button>
      </div>`;
    const source=panel.querySelector('.practice-source');
    source.textContent=[retry && 'Try '+(retry+1),card.source?.title].filter(Boolean).join(' · ');
    const question=panel.querySelector('#practice-question');
    if (card.uncertain) {
      question.textContent='Some letters are uncertain. What readings might fit?';
    } else if (!card.analyses?.length) {
      question.textContent='Which dictionary meaning fits the highlighted word?';
    } else {
      question.textContent='What is the headword? How does this form work here?';
    }
    const mark = panel.querySelector('mark');
    const toggle = panel.querySelector('[data-practice="gap"]');
    const canHide = !card.uncertain && /\p{Script=Greek}/u.test((card.contextBefore || '') + (card.contextAfter || ''));
    toggle.parentElement.hidden = !canHide;
    toggle.checked = canHide && fillGap;
    toggle.onchange = () => { fillGap = toggle.checked; show(); };
    if (toggle.checked) {
      mark.innerHTML = '<span class="visually-hidden" lang="en">blank</span><span aria-hidden="true">____</span>';
    } else mark.textContent = card.printed || card.form;
    mark.before(card.contextBefore || '');
    mark.after(card.contextAfter || '');
    const reveal = panel.querySelector('[data-practice="reveal"]');
    const field = toggle.checked ? gapPrompt(question, reveal) : null;
    (field || reveal).focus();
    reveal.onclick = () => {
      const answer = document.createElement('div');
      answer.className = 'practice-answer';
      answer.tabIndex = -1;
      answer.setAttribute('role', 'group');
      answer.setAttribute('aria-label', 'Possible readings');
      // Reuse the study panel's escaped, attributed dictionary markup.
      answer.innerHTML = card.answer + grammarHelp(card.analyses || []);
      if (field) {
        mark.textContent = card.printed || card.form;
        gapFeedback(answer, field.value, card.form);
      }
      question.replaceWith(answer);
      reveal.parentElement.innerHTML = `
        <button type="button" data-practice="again" aria-keyshortcuts="ArrowLeft" aria-label="Again, review this word later in this round"><span aria-hidden="true">←</span> Again</button>
        <button type="button" data-practice="known" aria-keyshortcuts="ArrowRight">Got it <span aria-hidden="true">→</span></button>`;
      for (const button of panel.querySelectorAll('.practice-actions button')) {
        button.onclick = () => {
          const known = button.dataset.practice === 'known';
          onGrade(card,known);
          round.grade(known);
          show();
        };
      }
      answer.onkeydown = event => {
        if (event.target!==answer || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
        const action=event.key==='ArrowRight' ? 'known' : event.key==='ArrowLeft' ? 'again' : null;
        if (action) {
          event.preventDefault();
          panel.querySelector('[data-practice='+action+']').click();
        }
      };
      answer.focus({preventScroll: true});
      // On short screens leave room for the first lines above the sticky controls.
      const top = answer.getBoundingClientRect().top;
      const space = answer.nextElementSibling.getBoundingClientRect().top - top;
      if (space < 150) container.scrollTop += Math.max(0, Math.min(150 - space, top - container.getBoundingClientRect().top));
    };
  }
  show();
}
