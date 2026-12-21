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

export function startPractice(container, cards, onBack, skipped=0) {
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
    repeat.onclick = () => startPractice(container, cards, onBack, skipped);
    if (remaining.length || (review.length && review.length < cards.length)) {
      const retry=document.createElement('button');
      retry.type='button';
      retry.dataset.practice='review';
      retry.setAttribute('aria-describedby','practice-summary');
      retry.textContent=remaining.length ? 'Resume round' : `Review ${review.length} again`;
      retry.onclick=remaining.length ? show : () => startPractice(container,review,onBack);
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
      <p id="practice-question"></p>
      <div class="practice-actions">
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
    mark.textContent = card.printed || card.form;
    mark.before(card.contextBefore || '');
    mark.after(card.contextAfter || '');
    const reveal = panel.querySelector('[data-practice="reveal"]');
    reveal.focus();
    reveal.onclick = () => {
      const answer = document.createElement('div');
      answer.className = 'practice-answer';
      answer.tabIndex = -1;
      answer.setAttribute('role', 'group');
      answer.setAttribute('aria-label', 'Possible readings');
      // Reuse the study panel's escaped, attributed dictionary markup.
      answer.innerHTML = card.answer + grammarHelp(card.analyses || []);
      question.replaceWith(answer);
      reveal.parentElement.innerHTML = `
        <button type="button" data-practice="again" aria-keyshortcuts="ArrowLeft" aria-label="Again, review this word later in this round"><span aria-hidden="true">←</span> Again</button>
        <button type="button" data-practice="known" aria-keyshortcuts="ArrowRight">Got it <span aria-hidden="true">→</span></button>`;
      for (const button of panel.querySelectorAll('.practice-actions button')) {
        button.onclick = () => {
          round.grade(button.dataset.practice === 'known');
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
