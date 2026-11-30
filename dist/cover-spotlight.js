(() => {
  if (!CSS.supports('background-clip', 'text')) return;

  const heading = document.querySelector('.cover h1');
  const title = document.createElement('button');
  title.type = 'button';
  title.className = 'spotlight-title';
  title.textContent = heading.textContent;
  title.setAttribute('aria-pressed', 'false');
  heading.replaceChildren(title);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const light = { x: 28, y: 44 };
  const trail = { x: 22, y: 50 };
  let pointer = null;
  let frame = 0;
  let previousTime = 0;
  let driftTime = 0;

  function paint() {
    title.style.setProperty('--light-x', `${light.x}%`);
    title.style.setProperty('--light-y', `${light.y}%`);
    title.style.setProperty('--trail-x', `${trail.x}%`);
    title.style.setProperty('--trail-y', `${trail.y}%`);
  }

  function animate(now) {
    const delta = previousTime ? Math.min(now - previousTime, 40) : 0;
    previousTime = now;
    driftTime += delta;
    const phase = driftTime / 11500 * Math.PI * 2 - Math.PI / 5;
    const target = pointer ?? {
      x: 50 + 38 * Math.sin(phase),
      y: 47 + 17 * Math.sin(phase * 2 + .8)
    };
    const follow = 1 - Math.exp(-delta / (pointer ? 160 : 245));
    const afterglow = 1 - Math.exp(-delta / 620);
    light.x += (target.x - light.x) * follow;
    light.y += (target.y - light.y) * follow;
    trail.x += (light.x - trail.x) * afterglow;
    trail.y += (light.y - trail.y) * afterglow;
    paint();
    frame = requestAnimationFrame(animate);
  }

  function updateMotion() {
    cancelAnimationFrame(frame);
    previousTime = 0;
    if (reduced.matches) {
      light.x = trail.x = 50;
      light.y = trail.y = 47;
      paint();
    } else if (title.getAttribute('aria-pressed') === 'false') {
      frame = requestAnimationFrame(animate);
    }
  }

  title.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || reduced.matches) return;
    const bounds = title.getBoundingClientRect();
    pointer = {
      x: (event.clientX - bounds.left) / bounds.width * 100,
      y: (event.clientY - bounds.top) / bounds.height * 100
    };
  });
  title.addEventListener('pointerleave', () => { pointer = null; });
  title.addEventListener('click', () => {
    title.setAttribute('aria-pressed', String(title.getAttribute('aria-pressed') === 'false'));
    updateMotion();
  });
  reduced.addEventListener('change', updateMotion);
  updateMotion();
})();
