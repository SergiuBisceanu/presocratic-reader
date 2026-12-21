import {grammarHelp} from './grammar.js';

// Keep occurrences distinct. The same form may have a different sense in context.
export function practiceRound(cards) {
  const pending = [...cards];
  return {
    get current() { return pending[0]; },
    get recalled() { return cards.length - pending.length; },
    grade(known) {
      if (!pending.length) return;
      const card = pending.shift();
      if (!known) pending.push(card);
    }
  };
}

export function startPractice(container, cards, onBack) {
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
    <div class="practice-card"></div>`;
  container.replaceChildren(view);
  const status = view.querySelector('[role="status"]');
  const progress = view.querySelector('progress');
  const panel = view.querySelector('.practice-card');
  progress.max = cards.length;
  view.querySelector('[data-practice="back"]').onclick = () => onBack();

  function show() {
    const card = round.current;
    progress.value = round.recalled;
    status.textContent = `${round.recalled} of ${cards.length} recalled`;
    container.scrollTop = 0;
    if (!card) {
      panel.innerHTML = `
        <h3 id="practice-summary"></h3>
        <div class="practice-actions">
          <button type="button" data-practice="repeat" aria-describedby="practice-summary">Practice again</button>
        </div>`;
      panel.querySelector('h3').textContent = cards.length === 1 ? 'One word reviewed' : `${cards.length} words reviewed`;
      const repeat = panel.querySelector('[data-practice="repeat"]');
      repeat.onclick = () => startPractice(container, cards, onBack);
      repeat.focus();
      return;
    }

    panel.innerHTML = `
      <p class="practice-prompt" id="practice-context" lang="grc"><mark id="practice-form"></mark></p>
      <p id="practice-question">What does the highlighted word mean here? How would you parse it?</p>
      <div class="practice-actions">
        <button type="button" data-practice="reveal" aria-describedby="practice-form practice-question practice-context">Reveal answer</button>
      </div>`;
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
      panel.querySelector('#practice-question').replaceWith(answer);
      reveal.parentElement.innerHTML = `
        <button type="button" data-practice="again" aria-label="Again, review this word later in this round">Again</button>
        <button type="button" data-practice="known">Got it</button>`;
      for (const button of panel.querySelectorAll('.practice-actions button')) {
        button.onclick = () => {
          round.grade(button.dataset.practice === 'known');
          show();
        };
      }
      answer.focus({preventScroll: true});
      // On short screens leave room for the first lines above the sticky controls.
      const top = answer.getBoundingClientRect().top;
      const space = answer.nextElementSibling.getBoundingClientRect().top - top;
      if (space < 150) container.scrollTop += Math.max(0, Math.min(150 - space, top - container.getBoundingClientRect().top));
    };
  }
  show();
}
