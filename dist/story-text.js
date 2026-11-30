// Original, dependency-free staggered entrance for the opening title.
(() => {
  const title = document.querySelector('.door-story-title');
  if (!title) return;
  const lines = [...title.children];
  title.setAttribute('aria-label', lines.map(line => line.textContent).join(' '));
  let index = 0;
  for (const line of lines) {
    const fragment = document.createDocumentFragment();
    for (const character of Array.from(line.textContent)) {
      const letter = document.createElement('span');
      letter.className = 'story-letter';
      letter.textContent = character;
      letter.style.setProperty('--letter-delay', `${180 + index * 60}ms`);
      if (character.trim()) index++;
      fragment.append(letter);
    }
    line.setAttribute('aria-hidden', 'true');
    line.replaceChildren(fragment);
  }
  const body = document.body;
  const shouldEnter = () => body.classList.contains('is-door-stage') &&
    !body.classList.contains('is-arched-door-opening') &&
    !body.classList.contains('is-door-whiteout');
  let entering = shouldEnter();
  title.classList.toggle('is-entering', entering);
  new MutationObserver(() => {
    const next = shouldEnter();
    if (next === entering) return;
    entering = next;
    title.classList.toggle('is-entering', next);
  }).observe(body, { attributes: true, attributeFilter: ['class'] });
})();
