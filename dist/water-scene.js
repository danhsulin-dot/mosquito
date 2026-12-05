(() => {
  const stage = document.getElementById('water-scene');
  const canvas = document.getElementById('water-canvas');
  const line = stage.querySelector('.water-story-title > span');
  const biographyEntries = Array.from(stage.querySelectorAll('.cloud-biography-entry'));
  const searchingLine = stage.querySelector('.cloud-searching');
  const hint = stage.querySelector('.water-gesture-hint');
  const impactTitle = stage.querySelector('.water-impact-title');
  const impactLine = impactTitle.querySelector('span');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touchInput = matchMedia('(pointer: coarse)').matches;
  const world = new WaterBirthWorld(canvas, reducedMotion);
  const tunnel = new WaterCloudTunnel(canvas, reducedMotion);
  let index = 0;
  line.setAttribute('aria-hidden', 'true');
  line.replaceChildren(...Array.from(line.textContent, character => {
    const letter = document.createElement('span');
    letter.className = 'story-letter';
    letter.textContent = character;
    letter.style.setProperty('--letter-delay', `${180 + index * 60}ms`);
    if (character.trim()) index++;
    return letter;
  }));
  let impactLetterIndex = 0;
  const impactWords = impactLine.textContent.split(' ');
  impactLine.setAttribute('aria-hidden', 'true');
  impactLine.replaceChildren(...impactWords.flatMap((word, wordIndex) => {
    const group = document.createElement('span');
    group.className = 'story-word';
    group.append(...Array.from(word, character => {
      const letter = document.createElement('span');
      letter.className = 'story-letter';
      letter.textContent = character;
      letter.style.setProperty('--letter-delay', `${180 + impactLetterIndex++ * 60}ms`);
      return letter;
    }));
    return wordIndex ? [document.createTextNode(' '), group] : [group];
  }));
  const impactLastLetter = impactLine.querySelector('.story-word:last-child .story-letter:last-child');
  const impactTextDuration = reducedMotion ? 0 : (180 + (impactLetterIndex - 1) * 60 + 850) / 1000;
  let active = false, leaving = false, frame = 0, cleanup = 0;
  let onComplete = null, onImpact = null, onHunt = null;
  const racketPause = 2, readingPause = 3;
  let impactTextAt = null, impactTextCompleteAt = null;
  const clamp = value => Math.max(0, Math.min(1, value));
  const ease = value => {const p = clamp(value); return p * p * (3 - 2 * p);};
  let clicks = 0, birthClick = 3, phase = 'idle', cloudAt = null, blackAt = null, impactMotion = null, touch = null;
  let autoplay = false, autoplayAge = 0, autoplayLast = null, autoplayNextTap = 1.6, autoplayBirthAt = null;
  const cloudProgress = () => clamp((world.journey - world.tunnelStart) / (world.journeyEnd - world.tunnelStart));
  const biographyStart = .02, biographyEnd = .60;
  // Start the long musical fade as the third chapter, FEEDING, appears.
  const musicFadeStart = biographyStart + (biographyEnd - biographyStart) * 2 / biographyEntries.length;
  let visibleBiography = null, biographyOpacity = -1, searchingOpacity = 0;
  function updateBiography(progress) {
    const position = (progress - biographyStart) / (biographyEnd - biographyStart) * biographyEntries.length;
    const index = Math.floor(position);
    const entry = biographyEntries[index] ?? null;
    if (entry !== visibleBiography) {
      if (visibleBiography) visibleBiography.hidden = true;
      visibleBiography = entry;
      biographyOpacity = -1;
      if (entry) entry.hidden = false;
    }
    if (!entry) return;
    // Let the text settle between brief, reversible fades driven by flight distance.
    const chapterProgress = position - index;
    const enter = ease(chapterProgress / .18);
    const exit = ease((chapterProgress - .82) / .18);
    const opacity = enter * (1 - exit);
    if (opacity === biographyOpacity) return;
    biographyOpacity = opacity;
    entry.style.setProperty('--cloud-text-opacity', opacity);
  }
  function updateSearchingLine(progress) {
    const opacity = ease((progress - biographyEnd) / .06) * tunnel.exitVisibility(progress);
    if (opacity === searchingOpacity) return;
    searchingOpacity = opacity;
    searchingLine.hidden = opacity === 0;
    searchingLine.style.setProperty('--cloud-text-opacity', opacity);
  }
  function setPhase(next) {
    if (phase === next) return;
    phase = next; stage.dataset.waterPhase = phase;
    hint.textContent = phase === 'ripples' ? 'Tap the water' : phase === 'emerging' || phase === 'flying'
      ? (touchInput ? 'Swipe up to move closer' : 'Scroll down to move closer')
      : phase === 'clouds' ? (touchInput ? 'Swipe up or down to travel through the clouds' : 'Scroll to travel · Move the mouse to steer') : '';
    stage.classList.toggle('is-birthing', ['emerging', 'flying'].includes(phase));
    stage.classList.toggle('is-clouds', ['clouds', 'black', 'hunt', 'question', 'leaving'].includes(phase));
    stage.setAttribute('aria-label', hint.textContent || 'Night');
  }
  function render(now) {
    if (!active || phase === 'hunt') return;
    if (autoplay && document.hidden) {
      autoplayLast = null; world.last = 0;
      frame = requestAnimationFrame(render); return;
    }
    // The replay's story clock accelerates the original taps, takeoff,
    // traversal and reading pauses together; the interactive pass stays 1x.
    if (autoplay) now = window.ExperienceReplay?.now?.(now) ?? now;
    if (autoplay) driveAutoplay(now);
    const state = world.render(now, false, autoplay ? (window.ExperienceReplay?.rate?.()||1) : 1);
    if (blackAt !== null) {
      renderBlack(state.time);
      if (phase !== 'hunt') frame = requestAnimationFrame(render);
      return;
    }
    if (state.airborne && phase === 'emerging') setPhase('flying');
    const arrival = ease((state.journey - .18) / .42);
    const progress = cloudProgress();
    window.EntryMusic?.setJourney(progress, musicFadeStart, tunnel.exitFadeEnd);
    const motion = {distance: Math.max(0, state.journey - world.tunnelStart),
      speed: world.speed, steering: world.steering, time: state.time};
    if (cloudAt === null && arrival >= .5) {
      cloudAt = state.time; setPhase('clouds');
    }
    if (arrival > 0) tunnel.render(progress, arrival, motion);
    world.drawMosquito(arrival, tunnel.course(progress, motion));
    if (phase === 'clouds') {
      updateBiography(progress);
      updateSearchingLine(progress);
    }
    if (progress >= .9995 && blackAt === null) {
      blackAt = state.time; impactMotion = motion; setPhase('black'); onImpact?.();
      renderBlack(state.time);
    }
    frame = requestAnimationFrame(render);
  }
  function driveAutoplay(now) {
    const dt = autoplayLast === null ? 0 : Math.min(.05 * (window.ExperienceReplay?.rate?.()||1), Math.max(0, (now - autoplayLast) / 1000));
    autoplayLast = now; autoplayAge += dt;
    if (phase === 'ripples' && autoplayAge >= autoplayNextTap) {
      const spread = (clicks % 3 - 1) * .07;
      tap(innerWidth * (.5 + spread), innerHeight * (.54 + .025 * Math.sin(clicks * 1.7)));
      autoplayNextTap += 1.15;
      if (phase === 'emerging') autoplayBirthAt = autoplayAge;
    }
    if (!['emerging', 'flying', 'clouds'].includes(phase)) return;
    world.steer(Math.sin(autoplayAge * .19) * .24, Math.sin(autoplayAge * .13 + .7) * .16);
    if (phase !== 'clouds' && (autoplayBirthAt === null || autoplayAge - autoplayBirthAt < .55)) return;
    // Drive the original wheel target, including its acceleration and takeoff
    // limits. Each biography gets seven visible seconds; the searching line
    // and approach to the racket then continue at a gently faster pace.
    const progressPerSecond = cloudProgress() < biographyEnd
      ? (biographyEnd - biographyStart) / (biographyEntries.length * 7) : .028;
    const unitsPerSecond = phase === 'clouds'
      ? (world.journeyEnd - world.tunnelStart) * progressPerSecond : .13;
    // Do not bank extra wheel distance against the slower takeoff limit: that
    // would rush through the first biography as soon as flight accelerates.
    const amount = Math.min(unitsPerSecond * dt, Math.max(0, .012 - (world.target - world.journey)));
    advance(amount * 2200);
  }
  function renderBlack(time) {
    const age = time - blackAt;
    tunnel.drawImpact(age, impactMotion);
    if (phase === 'black' && age >= racketPause) {
      setPhase('hunt');
      stage.classList.remove('is-active');
      stage.setAttribute('aria-hidden', 'true');
      stage.blur();
      onHunt?.();
    }
    if (phase !== 'question') return;
    // The fallback also covers an animation cancelled by a change in motion preferences.
    if (time - impactTextAt >= impactTextDuration + .25) finishImpactText();
    if (impactTextCompleteAt !== null && time - impactTextCompleteAt >= readingPause) {
      leaving = true; setPhase('leaving'); onComplete?.();
    }
  }
  function showQuestion() {
    if (!active || phase !== 'hunt') return false;
    impactTextAt = world.time;
    setPhase('question');
    stage.classList.add('is-active');
    stage.setAttribute('aria-hidden', 'false');
    stage.focus({ preventScroll: true });
    impactTitle.classList.add('is-visible', 'is-entering');
    impactTitle.setAttribute('aria-hidden', 'false');
    if (reducedMotion || getComputedStyle(impactLastLetter).animationName === 'none') finishImpactText();
    world.last = 0;
    frame = requestAnimationFrame(render);
    return true;
  }
  function jumpTo(entry = {}) {
    const kind = entry?.kind;
    if (!active || !['flight', 'cloud', 'hunt', 'question'].includes(kind)) return false;
    cancelAnimationFrame(frame); clearTimeout(cleanup); cleanup = 0;
    leaving = false; touch = null; cloudAt = null; blackAt = null; impactMotion = null;
    impactTextAt = null; impactTextCompleteAt = null;
    impactTitle.classList.remove('is-visible', 'is-entering'); impactTitle.setAttribute('aria-hidden', 'true');
    stage.classList.remove('is-leaving'); stage.style.removeProperty('--water-exit-duration');
    updateBiography(0); updateSearchingLine(0);
    world.reset();
    // Seed a completed takeoff, including its timers. Merely moving the flight
    // target would replay the emergence and keep wheel input behind its gate.
    world.time = 4; world.birth = {x: 0, z: 0, at: 0};
    world.chaseAt = 0; world.chaseAge = 4; world.flightAt = 1;
    world.emergence = 1; world.flightHeight = .135; world.followHeight = .035;
    clicks = birthClick;
    const cloudEntry = kind === 'cloud';
    const progress = Number.isFinite(entry.progress) ? clamp(entry.progress) : 0;
    world.journey = kind === 'flight' ? .18 : cloudEntry
      ? world.tunnelStart + (world.journeyEnd - world.tunnelStart) * progress : world.journeyEnd;
    world.target = world.journey; world.progress = clamp(world.journey / .52);
    world.speed = 0; world.journeyVelocity = 0; world.last = 0;
    if (kind === 'hunt' || kind === 'question') {
      blackAt = world.time - racketPause;
      impactMotion = {distance: world.journey - world.tunnelStart, speed: 0, steering: {...world.steering}, time: world.time};
      setPhase('hunt');
      if (kind === 'question') {
        // Restart the same letter animation even when jumping from this line.
        void impactTitle.offsetWidth;
        return showQuestion();
      }
      stage.classList.remove('is-active'); stage.setAttribute('aria-hidden', 'true'); stage.blur();
      return true;
    }
    cloudAt = cloudEntry ? world.time : null;
    setPhase(cloudEntry ? 'clouds' : 'flying');
    stage.classList.add('is-active'); stage.setAttribute('aria-hidden', 'false'); stage.focus({preventScroll: true});
    frame = requestAnimationFrame(render);
    return true;
  }
  function finishImpactText() {
    if (!active || phase !== 'question' || impactTextCompleteAt !== null) return;
    impactTextCompleteAt = world.time;
  }
  impactLastLetter.addEventListener('animationend', finishImpactText);
  function tap(x, y) {
    if (!active || leaving || phase !== 'ripples') return;
    clicks++;
    world.tap(x, y, clicks === birthClick);
    if (clicks === birthClick) setPhase('emerging');
  }
  function advance(pixels) {
    if (!active || leaving) return;
    if (!['emerging', 'flying', 'clouds'].includes(phase)) return;
    const limit = phase === 'clouds' ? 900 : 180;
    world.advance(Math.max(-limit, Math.min(limit, pixels)) / 2200);
  }
  stage.addEventListener('wheel', event => {
    event.preventDefault(); event.stopPropagation();
    if (autoplay) return;
    const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? innerHeight : 1;
    advance(event.deltaY * unit);
  }, { passive: false });
  stage.addEventListener('pointerdown', event => {
    event.stopPropagation(); event.preventDefault();
    if (autoplay) return;
    if (event.button !== 0) return;
    if (event.pointerType === 'touch') {
      touch = { id: event.pointerId, x: event.clientX, y: event.clientY, lastY: event.clientY, moved: false, phase };
      stage.setPointerCapture(event.pointerId);
    } else tap(event.clientX, event.clientY);
  });
  stage.addEventListener('pointermove', event => {
    if (autoplay) return;
    if (active && !leaving) world.steer(event.clientX / innerWidth * 2 - 1, event.clientY / innerHeight * 2 - 1);
    if (!touch || touch.id !== event.pointerId) return;
    event.stopPropagation();
    if (Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 10) touch.moved = true;
    advance((touch.lastY - event.clientY) * 2.3); touch.lastY = event.clientY;
  });
  stage.addEventListener('pointerup', event => {
    event.stopPropagation();
    if (autoplay) return;
    if (!touch || touch.id !== event.pointerId) return;
    if (!touch.moved && touch.phase === phase) tap(touch.x, touch.y);
    touch = null;
  });
  stage.addEventListener('pointercancel', () => { touch = null; });
  stage.addEventListener('pointerleave', () => { if (!autoplay) world.steer(0, 0); });
  stage.addEventListener('keydown', event => {
    event.stopPropagation();
    if (autoplay) { event.preventDefault(); return; }
    if (!['Enter', ' ', 'ArrowDown', 'PageDown', 'ArrowUp', 'PageUp'].includes(event.key)) return;
    event.preventDefault();
    if (phase === 'ripples' && !event.repeat && ['Enter', ' '].includes(event.key)) tap(innerWidth / 2, innerHeight / 2);
    else advance(['ArrowUp', 'PageUp'].includes(event.key) ? -120 : 120);
  });
  addEventListener('resize', () => { if (active) world.resize(); });
  function reset() {
    active = false; leaving = false; clicks = 0; cloudAt = null; blackAt = null; impactMotion = null; touch = null;
    autoplay = false; autoplayAge = 0; autoplayLast = null; autoplayNextTap = 1.6; autoplayBirthAt = null;
    impactTextAt = null; impactTextCompleteAt = null;
    cancelAnimationFrame(frame); clearTimeout(cleanup); onComplete = null; onImpact = null; onHunt = null;
    world.reset(); setPhase('idle'); stage.className = 'water-scene';
    updateBiography(0);
    updateSearchingLine(0);
    impactTitle.classList.remove('is-visible', 'is-entering'); impactTitle.setAttribute('aria-hidden', 'true');
    stage.style.removeProperty('--water-exit-duration');
    stage.setAttribute('aria-hidden', 'true');
    if (stage.contains(document.activeElement)) document.activeElement.blur();
  }
  window.waterScene = {
    start({ done, impact, hunt, autoplay: automatic = false }) {
      reset();
      const random = crypto.getRandomValues(new Uint32Array(1))[0];
      birthClick = 3 + (random & 3);
      autoplay = Boolean(automatic);
      active = true; onComplete = done; onImpact = impact; onHunt = hunt;
      setPhase('ripples');
      stage.classList.add('is-active'); stage.setAttribute('aria-hidden', 'false');
      stage.focus({ preventScroll: true }); frame = requestAnimationFrame(render);
    },
    showQuestion, jumpTo,
    dissolve(done, duration = reducedMotion ? 1000 : 2600) {
      stage.style.setProperty('--water-exit-duration', `${duration}ms`);
      stage.classList.add('is-leaving');
      const cleanupDelay = autoplay ? (window.ExperienceReplay?.delay?.(duration + 100) ?? duration + 100) : duration + 100;
      cleanup = setTimeout(() => { reset(); done?.(); }, cleanupDelay);
    },
    reset,
    getState() {
      const destination = tunnel.destination(cloudProgress());
      return { active, phase, clicks, birthClick, autoplay, autoplayAge, progress: world.progress, target: world.target,
        flightHeight: world.flightHeight, birth: world.birth ? { x: world.birth.x, z: world.birth.z } : null,
        elevation: world.camera().angle, drops: world.drops.length, chaseAge: world.chaseAge,
        zoom: world.camera().zoom, cloudAge: cloudAt === null ? null : world.time - cloudAt,
        journey: world.journey, journeyEnd: world.journeyEnd, cloudProgress: cloudProgress(),
        speed: world.speed, steering: {...world.steering},
        mosquitoVisible: Boolean(world.birth) && blackAt === null,
        whiteout: destination.whiteout, lampOpacity: destination.lampOpacity,
        meshOpacity: destination.meshOpacity, meshBlur: destination.meshBlur, ledRadius: destination.ledRadius,
        impactAge: blackAt === null ? null : world.time - blackAt,
        impactTextAge: impactTextAt === null ? null : world.time - impactTextAt,
        impactTextComplete: impactTextCompleteAt !== null,
        impactReadingAge: impactTextCompleteAt === null ? null : world.time - impactTextCompleteAt };
    }
  };
})();
