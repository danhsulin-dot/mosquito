(() => {
  const stage = document.getElementById('rising-ink-stage');
  const textRoot = document.getElementById('rising-ink-text');
  const pointerEl = document.getElementById('rising-ink-pointer');
  if (!stage || !textRoot) return;

  const config = Object.freeze({
    text: 'Are you ready ?',
    color: 'currentColor',
    colors: ['#B19EEF', '#3A1DB8'],
    extrusion: 'solid',
    plates: 7,
    lift: .49,
    radius: 1.4,
    view: 'pointer',
    perspective: 1.3,
    angle: 35,
    stiffness: 1,
    damping: .5,
    pop: 1,
    shadow: .6,
    intro: true,
    area: 'parent',
    paused: false
  });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const glyphs = [];
  let next = null;
  const cursor = { x: innerWidth * .5, y: innerHeight * .5, active: false, seen: false };
  let active = false;
  let leaving = false;
  let frame = 0;
  let last = 0;
  let introAt = 0;
  let readyTimer = 0;

  function mix(a, b, t) {
    const pa = a.match(/[\da-f]{2}/gi).map(value => parseInt(value, 16));
    const pb = b.match(/[\da-f]{2}/gi).map(value => parseInt(value, 16));
    return `rgb(${pa.map((value, index) => Math.round(value + (pb[index] - value) * t)).join(',')})`;
  }

  function build() {
    textRoot.replaceChildren();
    glyphs.length = 0;
    next = null;
    const words = config.text.trim().split(/\s+/);
    if (words.length > 1 && words[words.length - 1] === '?') {
      words.pop();
      words[words.length - 1] += '?';
    }
    words.forEach((word, wordIndex) => {
      const wordEl = document.createElement('span');
      wordEl.className = 'rising-ink-word';
      [...word].forEach((char, charIndex) => {
        const isNext = char === '?' && wordIndex === words.length - 1 && charIndex === word.length - 1;
        const glyph = document.createElement(isNext ? 'button' : 'span');
        glyph.className = 'rising-ink-glyph' + (isNext ? ' rising-ink-inline-next' : '');
        if (isNext) {
          glyph.type = 'button';
          glyph.disabled = true;
          glyph.setAttribute('aria-label', 'Open the door');
          next = glyph;
        }
        const plates = [];
        for (let index = config.plates; index >= 1; index--) {
          const plate = document.createElement('span');
          plate.className = 'rising-ink-plate';
          plate.textContent = char;
          plate.setAttribute('aria-hidden', 'true');
          plate.style.setProperty('--plate-color', mix(config.colors[0], config.colors[1], index / config.plates));
          plate.style.setProperty('--plate-z', String(config.plates - index));
          glyph.append(plate);
          plates.unshift(plate);
        }
        const face = document.createElement('span');
        face.className = 'rising-ink-face';
        face.textContent = char;
        face.setAttribute('aria-hidden', 'true');
        glyph.append(face);
        wordEl.append(glyph);
        glyphs.push({ element: glyph, face, plates, x: 0, y: 0, value: 0, velocity: 0, impulse: 0 });
      });
      textRoot.append(wordEl);
    });
  }

  function measure() {
    glyphs.forEach(glyph => {
      const rect = glyph.element.getBoundingClientRect();
      glyph.x = rect.left + rect.width * .5;
      glyph.y = rect.top + rect.height * .52;
    });
  }

  function sourcePoint(now) {
    if (cursor.active) return cursor;
    if (config.intro && now >= introAt && now <= introAt + 2100) {
      const rect = textRoot.getBoundingClientRect();
      const progress = Math.max(0, Math.min(1, (now - introAt) / 1800));
      const eased = progress * progress * (3 - 2 * progress);
      return {
        x: rect.left - rect.height * .55 + (rect.width + rect.height * 1.1) * eased,
        y: rect.top + rect.height * (.48 + Math.sin(progress * Math.PI) * .08),
        active: true
      };
    }
    return null;
  }

  function renderGlyph(glyph, point, delta) {
    const fontSize = parseFloat(getComputedStyle(textRoot).fontSize) || 96;
    const radius = fontSize * config.radius;
    let target = 0;
    let ux = 0;
    let uy = -.22;
    if (point) {
      const dx = glyph.x - point.x;
      const dy = glyph.y - point.y;
      const distance = Math.hypot(dx, dy);
      const proximity = Math.max(0, 1 - distance / radius);
      target = proximity * proximity * (3 - 2 * proximity);
      const length = Math.max(distance, radius * .08);
      ux = dx / length;
      uy = dy / length;
    }
    if (glyph.impulse > .002) {
      target = Math.min(1.35, target + glyph.impulse * config.pop);
      glyph.impulse *= Math.pow(.08, delta);
    }
    if (reduced || config.paused) {
      glyph.value = 0;
      glyph.velocity = 0;
    } else {
      const spring = 44 * config.stiffness;
      const drag = 8 + config.damping * 12;
      glyph.velocity += ((target - glyph.value) * spring - glyph.velocity * drag) * delta;
      glyph.value += glyph.velocity * delta;
    }
    const lift = fontSize * config.lift * glyph.value;
    const dx = ux * lift * config.perspective * .72;
    const dy = uy * lift * config.perspective * .72 - lift * .13;
    glyph.plates.forEach((plate, index) => {
      const step = (index + 1) / (glyph.plates.length + 1);
      plate.style.transform = `translate3d(${(dx * step).toFixed(2)}px,${(dy * step).toFixed(2)}px,${(lift * step * .1).toFixed(2)}px)`;
      plate.style.opacity = String(.84 + step * .14);
    });
    glyph.face.style.transform = `translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,${(lift * .1).toFixed(2)}px)`;
    glyph.face.style.textShadow = `0 ${(Math.max(3, lift * .11)).toFixed(1)}px ${(8 + lift * .16).toFixed(1)}px rgba(0,0,0,${(.14 + config.shadow * .34).toFixed(2)})`;
  }

  function animate(now) {
    if (!active && !leaving) return;
    const delta = Math.min(.04, Math.max(.001, (now - (last || now)) / 1000));
    last = now;
    const point = sourcePoint(now);
    glyphs.forEach(glyph => renderGlyph(glyph, point, delta));
    frame = requestAnimationFrame(animate);
  }

  function popAt(x, y) {
    const fontSize = parseFloat(getComputedStyle(textRoot).fontSize) || 96;
    const radius = fontSize * config.radius * 1.05;
    glyphs.forEach(glyph => {
      const distance = Math.hypot(glyph.x - x, glyph.y - y);
      const amount = Math.max(0, 1 - distance / radius);
      glyph.impulse = Math.max(glyph.impulse, amount * amount);
    });
  }

  function show() {
    clearTimeout(readyTimer);
    stage.classList.remove('is-gone');
    leaving = false;
    active = true;
    cursor.active = false;
    cursor.seen = false;
    glyphs.forEach(glyph => { glyph.value = 0; glyph.velocity = 0; glyph.impulse = 0; });
    stage.classList.remove('is-leaving', 'is-ready');
    stage.classList.add('is-active');
    stage.setAttribute('aria-hidden', 'false');
    if (next) next.disabled = true;
    requestAnimationFrame(() => {
      measure();
      introAt = performance.now() + 900;
      last = 0;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(animate);
    });
    readyTimer = setTimeout(() => {
      stage.classList.add('is-ready');
      if (next) next.disabled = false;
    }, reduced ? 100 : 3150);
  }

  function hide() {
    if (!active) return;
    clearTimeout(readyTimer);
    active = false;
    leaving = true;
    cursor.active = false;
    pointerEl?.classList.remove('is-visible', 'is-down');
    stage.classList.remove('is-active', 'is-ready');
    stage.classList.add('is-leaving');
    stage.setAttribute('aria-hidden', 'true');
    dispatchEvent(new CustomEvent('afterimage:rising-ink-complete'));
    setTimeout(() => {
      leaving = false;
      stage.classList.remove('is-leaving');
      stage.classList.add('is-gone');
      cancelAnimationFrame(frame);
    }, 950);
  }

  stage.addEventListener('pointermove', event => {
    if (!active) return;
    cursor.x = event.clientX;
    cursor.y = event.clientY;
    cursor.active = true;
    cursor.seen = true;
    if (pointerEl && event.pointerType === 'mouse') {
      pointerEl.style.left = `${event.clientX}px`;
      pointerEl.style.top = `${event.clientY}px`;
      pointerEl.classList.add('is-visible');
    }
  });
  stage.addEventListener('pointerleave', () => {
    cursor.active = false;
    pointerEl?.classList.remove('is-visible', 'is-down');
  });
  stage.addEventListener('pointerdown', event => {
    if (!active || event.target.closest('button')) return;
    cursor.x = event.clientX;
    cursor.y = event.clientY;
    cursor.active = true;
    popAt(event.clientX, event.clientY);
    pointerEl?.classList.add('is-down');
  });
  stage.addEventListener('pointerup', () => pointerEl?.classList.remove('is-down'));
  stage.addEventListener('pointercancel', () => pointerEl?.classList.remove('is-down'));
  addEventListener('resize', () => active && requestAnimationFrame(measure));

  build();
  next?.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    hide();
  });
  window.AfterimageRisingInk = { show, hide, config };
})();
