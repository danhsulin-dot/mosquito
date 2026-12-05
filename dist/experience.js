const storyNow=(now=performance.now())=>window.ExperienceReplay?.now?.(now)??now;
const storyLater=(action,milliseconds)=>setTimeout(action,window.ExperienceReplay?.delay?.(milliseconds)??milliseconds);
const $ = selector => document.querySelector(selector);
const canvas = $('#world');
const ctx = canvas.getContext('2d');
const waterStage = $('#water-scene');
const body = document.body;
const root = document.documentElement;
const openingCover = $('#opening-cover');
const openingCoverImage = $('#opening-cover-image');
const openingCoverFreeze = $('#opening-cover-freeze');
const risingInkStage = $('#rising-ink-stage');
const archedDoor = $('#arched-door-asset');
const archedDoorVideo = $('#arched-door-video');
const doorWhiteout = $('#door-whiteout');
const transition = $('#transition');
const entryFilm = $('#entry-film');
const entryVideo = $('#entry-film-video');
const switchFilm = $('#switch-film');
const switchFilmVideo = $('#switch-film-video');
const scenes = [...document.querySelectorAll('.scene')];
const steps = [...document.querySelectorAll('.stage-meter span')];
const instruction = $('#instruction-text');
const cursor = $('#cursor');
const status = $('#status');
const reflection = $('#reflection');
const reflectionKey = $('#reflection-key');
const reflectionCopy = $('#reflection-copy');
const swatMarks = $('#swat-marks');
const lightSwitch = $('#light-switch');
const switchVisitor = $('#switch-visitor');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const finePointerTilt = matchMedia('(hover: hover) and (pointer: fine)').matches && !coarse && !reduced;
const MOSQUITO_GAIN_MAX = .14;
const MOSQUITO_HUNT_GAIN_MAX = 1;
const FIRST_SWAT_BUZZ_LEVEL = .75;

let width = innerWidth, height = innerHeight, dpr = 1;
let scene = 0, phase = 'threshold', phaseAt = storyNow();
let transitioning = false, enteredAt = 0, impactAt = 0;
let passageToken = 0, chapterJumpToken = 0;
let impactPoint = { x: .55, y: .51 }, afterimageReturnQueued = false, afterimageStillSince = 0;
let motionDistance = 0, scanDistance = 0, swatDistance = 0;
let scratchCount = 0, scratchGestureDistance = 0, scratchGestureDone = false, dragging = false;
let lightLevel = 0, itchEnergy = .18, itchReboundAt = 0;
let scratches = [], marks = [], echoes = [];
let trails = [], misses = [], memoryPath = [], cycleResidue = [];
let pointer = { x: width * .52, y: height * .52, seen: false };
let flashlight = { x: width * .52, y: height * .52, vx: 0, vy: 0 };
let audio = null, audioReady = false, audioMaster = null, audioLimiter = null, mosquito = null, lastFrame = 0;
let worldCovered = false;
let foundMosquito = false, mosquitoFoundAt = 0, mosquitoFlee = { x: 0, y: 0, at: 0 }, lastSlapAt = 0;
let lastTrailAt = 0, joltAt = 0;
let focus = 0, pointerSpeed = 0, lastPointerAt = 0, lastStartleAt = 0, swatLockedUntil = 0;
let huntGesture = null, morningRipples = [], lastRippleAt = 0;
let gardenGesture = null;
let impactPressed = false, impactPressure = 0;
let impactGesture = null, impactPull = { x: 0, y: 0 }, impactRipples = [];
let impactProgress = 0, impactLastActionAt = 0, impactLastFrame = 0;
let impactFlashAt = 0, reflectionTimer = 0, morningMeaningShown = false;
let despairLastActionAt = 0, despairReleased = false;
let buzzPhrase = { starts: 0, ends: 0, next: 0 }, buzzQuietUntil = 0;
let entryPending = false, entryAwaitingClick = false, entryBuzzAt = 0;
let entryVideoAudio = null, entryVideoGain = null;
let entrySequenceToken = 0, entryStage = 'idle';
let entryFlybyAt = 0;
let entryFlybyAgents = [];
let swatStartedAt = 0, swatCount = 0, swatPromptReady = false;
let swatPromptTimer = 0, swatLightTimer = 0;
let swatVisitorTimer = 0;
let feelingAfterSwat = false;
let switchFilmToken = 0, switchFilmTimer = 0;
const entryTimers = new Set();
let windowActive = true;
const openingTilt = {
  targetX: 0, targetY: 0,
  x: 0, y: 0,
  velocityX: 0, velocityY: 0,
  lastAt: 0, active: false
};
let doorResponse = 0;
let doorMoteAt = 0;
let archedDoorToken = 0, archedDoorTimer = 0;
let doorWhiteoutTimer = 0, doorHoldTimer = 0, doorExitTimer = 0;
let doorCameraFrame = 0, doorWhiteAt = 0;
const dust = Array.from({ length: 100 }, (_, i) => ({
  x: (i * .61803398875 % 1), y: (i * .41421356237 % 1), vx: 0, vy: 0, size: .6 + i % 3 * .45
}));
const doorMotes = Array.from({ length: 38 }, (_, index) => ({
  y: .18 + ((index * .61803398875) % 1) * .64,
  cycle: 7200 + (index % 5) * 710,
  progress: (index * .173 + .24) % 1,
  reach: .055 + (index % 4) * .028,
  lift: 12 + (index % 6) * 6,
  size: .65 + (index % 4) * .38,
  drift: index * 1.73
}));
const clockTimes = ['01:18', '02:07', '03:36', '05:41'];
const names = ['A small stimulus', 'Swatting and intervention', 'Two arrows', 'Feedback loop', 'Stillness and afterimage'];
const doorSoundDataPromise = fetch('door-creak.wav?v=18', { cache: 'force-cache' })
  .then(response => response.ok ? response.arrayBuffer() : null)
  .catch(() => null);
let doorSoundBuffer = null, doorSoundSource = null;

function freezeOpeningCover() {
  if (!openingCover || !openingCoverFreeze || openingCover.classList.contains('is-holding')) return;
  if (!openingCoverFreeze.complete) {
    openingCoverFreeze.addEventListener('load', freezeOpeningCover, { once: true });
    return;
  }
  openingCover.classList.add('is-holding');
  openingCover.setAttribute('aria-disabled', 'false');
  openingCover.tabIndex = 0;
  openingCover.focus({ preventScroll: true });
}

function beginOpeningCover() {
  if (!openingCover || openingCover.dataset.started) return;
  openingCover.dataset.started = 'true';
  storyLater(freezeOpeningCover, 3900);
}

function enterFromOpeningCover() {
  if (!openingCover?.classList.contains('is-holding') || openingCover.classList.contains('is-leaving')) return;
  openingCover.classList.add('is-leaving');
  if (risingInkStage && window.AfterimageRisingInk) {
    body.classList.add('is-rising-ink');
    window.AfterimageRisingInk.show();
  } else {
    body.classList.remove('is-covering');
  }
  storyLater(() => openingCover.remove(), 950);
}

addEventListener('afterimage:rising-ink-complete', () => {
  body.classList.remove('is-rising-ink', 'is-covering');
  body.classList.add('is-door-stage');
  ensureAudio();
  motionDistance = 0;
  pointer.seen = false;
  resetOpeningTilt();
  setPhase('threshold');
  instruction.textContent = '';
  announce('A door appears in the dark');
});

openingCover?.addEventListener('click', enterFromOpeningCover);
openingCover?.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  enterFromOpeningCover();
});

if (openingCoverImage) {
  if (openingCoverImage.complete && openingCoverImage.naturalWidth) beginOpeningCover();
  else {
    openingCoverImage.addEventListener('load', beginOpeningCover, { once: true });
    openingCoverImage.addEventListener('error', () => {
      openingCover?.classList.add('is-leaving');
      body.classList.remove('is-covering');
    }, { once: true });
  }
}

if (!openingCover && risingInkStage && window.AfterimageRisingInk) {
  window.AfterimageRisingInk.show();
}

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function ease(value) { const x = clamp(value, 0, 1); return x * x * (3 - 2 * x); }
function elapsed(now) { return now - phaseAt; }
function aimOpeningTilt(clientX, clientY) {
  if (!finePointerTilt || scene !== 0 || phase !== 'threshold') return;
  openingTilt.targetX = clamp(clientX / Math.max(1, width) * 2 - 1, -1, 1);
  openingTilt.targetY = clamp(clientY / Math.max(1, height) * 2 - 1, -1, 1);
  openingTilt.active = true;
  canvas.classList.add('opening-tilt');
}
function releaseOpeningTilt() {
  if (!finePointerTilt || scene !== 0 || phase !== 'threshold') return;
  openingTilt.targetX = 0;
  openingTilt.targetY = 0;
  openingTilt.active = false;
}
function resetOpeningTilt() {
  openingTilt.targetX = openingTilt.targetY = 0;
  openingTilt.x = openingTilt.y = 0;
  openingTilt.velocityX = openingTilt.velocityY = 0;
  openingTilt.lastAt = 0;
  openingTilt.active = false;
  doorResponse = 0;
  doorMoteAt = 0;
  canvas.classList.remove('opening-tilt');
  canvas.style.removeProperty('--door-rx');
  canvas.style.removeProperty('--door-ry');
  canvas.style.removeProperty('--door-tx');
  canvas.style.removeProperty('--door-ty');
}
function updateOpeningTilt(now) {
  if (!finePointerTilt || scene !== 0 || phase !== 'threshold') {
    if (canvas.classList.contains('opening-tilt')) resetOpeningTilt();
    return;
  }
  if (!canvas.classList.contains('opening-tilt')) return;
  if (!openingTilt.lastAt) openingTilt.lastAt = now;
  const delta = clamp((now - openingTilt.lastAt) / 1000, .001, .032);
  openingTilt.lastAt = now;
  const stiffness = 84;
  const drag = Math.exp(-14 * delta);
  openingTilt.velocityX = (openingTilt.velocityX + (openingTilt.targetX - openingTilt.x) * stiffness * delta) * drag;
  openingTilt.velocityY = (openingTilt.velocityY + (openingTilt.targetY - openingTilt.y) * stiffness * delta) * drag;
  openingTilt.x += openingTilt.velocityX * delta;
  openingTilt.y += openingTilt.velocityY * delta;
  canvas.style.setProperty('--door-rx', (-openingTilt.y * 3.4).toFixed(3) + 'deg');
  canvas.style.setProperty('--door-ry', (openingTilt.x * 5.2).toFixed(3) + 'deg');
  canvas.style.setProperty('--door-tx', (openingTilt.x * 13).toFixed(2) + 'px');
  canvas.style.setProperty('--door-ty', (openingTilt.y * 9).toFixed(2) + 'px');
  const settled = !openingTilt.active &&
    Math.abs(openingTilt.x) < .002 && Math.abs(openingTilt.y) < .002 &&
    Math.abs(openingTilt.velocityX) < .002 && Math.abs(openingTilt.velocityY) < .002;
  if (settled) resetOpeningTilt();
}
function setPhase(next) {
  phase = next;
  phaseAt = storyNow();
  body.dataset.phase = next;
  const delay = next === 'sleep' ? 900 : next === 'return' ? 1100 : 250;
  buzzPhrase = { starts: 0, ends: 0, next: phaseAt + delay };
}
function announce(message) { status.textContent = message; }
function caption(id, value) { $(id).textContent = value; announce(value); }
function reflect(key, value, duration = 4200) {
  clearTimeout(reflectionTimer);
  reflectionKey.textContent = key;
  reflectionCopy.textContent = value;
  reflection.classList.remove('is-visible');
  void reflection.offsetWidth;
  reflection.classList.add('is-visible');
  if (duration > 0) reflectionTimer = storyLater(() => reflection.classList.remove('is-visible'), duration);
}
function painJolt() {
  body.classList.remove('is-paining');
  void body.offsetWidth;
  body.classList.add('is-paining');
  storyLater(() => body.classList.remove('is-paining'), reduced ? 30 : 510);
}
function searchGoal() { return coarse ? 300 : clamp(width * .72, 600, 1100); }
function scratchGoal() { return coarse ? 46 : 92; }

function rememberPoint(x, y, force = .3, kind = 'move') {
  const point = { x: clamp(x / width, 0, 1), y: clamp(y / height, 0, 1), force, kind };
  const previous = memoryPath[memoryPath.length - 1];
  if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) > .025 || force > .55) {
    memoryPath.push(point);
    if (memoryPath.length > 44) memoryPath.shift();
  }
}

function addTrail(x, y, now = storyNow()) {
  if (now - lastTrailAt < 34) return;
  lastTrailAt = now;
  trails.push({ x: x / width, y: y / height, at: now, scene });
  if (trails.length > 90) trails.shift();
  if (scene === 1 || scene === 3) rememberPoint(x, y, scene === 3 ? .48 : .24, scene === 3 ? 'scratch' : 'search');
}

function updateFlashlight(now) {
  const targetX = pointer.seen ? pointer.x : width * .53;
  const targetY = pointer.seen ? pointer.y : height * .55;
  if (reduced) {
    focus = huntGesture ? 1 : 0;
    flashlight.x = targetX;
    flashlight.y = targetY;
    flashlight.vx = flashlight.vy = 0;
    return;
  }
  focus += ((huntGesture ? 1 : 0) - focus) * .13;
  pointerSpeed *= .92;
  const spring = .058 + focus * .035;
  flashlight.vx = (flashlight.vx + (targetX - flashlight.x) * spring) * (.73 - focus * .08);
  flashlight.vy = (flashlight.vy + (targetY - flashlight.y) * spring) * (.73 - focus * .08);
  flashlight.x += flashlight.vx;
  flashlight.y += flashlight.vy;
}

function beamGeometry(now = storyNow()) {
  const wobble = reduced ? 0 : ((foundMosquito ? 4.2 : 1.7) + Math.min(5, pointerSpeed * .65)) * (1 - focus * .8);
  return {
    x: clamp(flashlight.x + Math.sin(now * .011) * wobble, 0, width),
    y: clamp(flashlight.y + Math.cos(now * .013) * wobble * .72, 0, height),
    reveal: (coarse ? 205 : 148) * (1 - focus * .23),
    radius: Math.max(200, Math.min(width, height) * .42) * (1 - focus * .3)
  };
}

function targetInLight(target, now = storyNow()) {
  const beam = beamGeometry(now);
  return Math.hypot(beam.x - target.x, beam.y - target.y) < beam.reveal * .92;
}

function resize() {
  width = innerWidth; height = innerHeight;
  dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function ensureAudio() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (!audioMaster) {
      audioMaster = audio.createGain();
      audioMaster.gain.value = .82;
      audioLimiter = audio.createDynamicsCompressor();
      audioLimiter.threshold.value = -9;
      audioLimiter.knee.value = 12;
      audioLimiter.ratio.value = 4;
      audioLimiter.attack.value = .004;
      audioLimiter.release.value = .2;
      audioMaster.connect(audioLimiter).connect(audio.destination);
    }
    if (entryVideo && !entryVideoAudio) {
      try {
        entryVideoAudio = audio.createMediaElementSource(entryVideo);
        entryVideoGain = audio.createGain();
        entryVideoGain.gain.value = .0001;
        entryVideoAudio.connect(entryVideoGain).connect(audioMaster);
      } catch (_) {}
    }
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    audioReady = true;
    return true;
  } catch (_) {
    audioReady = false;
    return false;
  }
}

function createMosquitoBuzz() {
  if (!audioReady || !audio || !audioMaster) return null;
  const carrier = audio.createOscillator();
  const harmonic = audio.createOscillator();
  const carrierGain = audio.createGain();
  const harmonicGain = audio.createGain();
  const mix = audio.createGain();
  const flutter = audio.createGain();
  const filter = audio.createBiquadFilter();
  const level = audio.createGain();
  const panner = audio.createStereoPanner ? audio.createStereoPanner() : null;
  const tremolo = audio.createOscillator();
  const tremoloDepth = audio.createGain();
  const vibrato = audio.createOscillator();
  const vibratoDepth = audio.createGain();
  const noise = audio.createBufferSource();
  const noiseFilter = audio.createBiquadFilter();
  const noiseGain = audio.createGain();
  const noiseBuffer = audio.createBuffer(1, Math.round(audio.sampleRate * 1.2), audio.sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let index = 0; index < noiseData.length; index++) {
    const envelope = .58 + .42 * Math.sin(index / audio.sampleRate * Math.PI * 2 * 31);
    noiseData[index] = (Math.random() * 2 - 1) * envelope;
  }

  carrier.type = 'sawtooth';
  harmonic.type = 'triangle';
  carrier.frequency.value = 515;
  harmonic.frequency.value = 1030;
  carrierGain.gain.value = .58;
  harmonicGain.gain.value = .16;
  mix.gain.value = .58;
  flutter.gain.value = .74;
  filter.type = 'bandpass';
  filter.frequency.value = 760;
  filter.Q.value = .72;
  level.gain.value = .0001;
  if (panner) panner.pan.value = 0;

  tremolo.type = 'sine';
  tremolo.frequency.value = 8.4;
  tremoloDepth.gain.value = .2;
  tremolo.connect(tremoloDepth).connect(flutter.gain);
  vibrato.type = 'sine';
  vibrato.frequency.value = 5.7;
  vibratoDepth.gain.value = 17;
  vibrato.connect(vibratoDepth);
  vibratoDepth.connect(carrier.frequency);
  vibratoDepth.connect(harmonic.frequency);

  noise.buffer = noiseBuffer;
  noise.loop = true;
  noiseFilter.type = 'bandpass';
  noiseFilter.frequency.value = 1380;
  noiseFilter.Q.value = 1.4;
  noiseGain.gain.value = .035;
  noise.connect(noiseFilter).connect(noiseGain).connect(mix);
  carrier.connect(carrierGain).connect(mix);
  harmonic.connect(harmonicGain).connect(mix);
  mix.connect(flutter).connect(filter).connect(level);
  if (panner) level.connect(panner).connect(audioMaster);
  else level.connect(audioMaster);

  carrier.start();
  harmonic.start();
  tremolo.start();
  vibrato.start();
  noise.start();
  return { carrier, harmonic, tremolo, vibrato, noise, level, panner,
    nodes: [carrier, harmonic, tremolo, vibrato, noise, carrierGain, harmonicGain, mix, flutter, filter, level, panner, tremoloDepth, vibratoDepth, noiseFilter, noiseGain].filter(Boolean) };
}

function updateMosquitoBuzz(volume, pan = 0, frequency = 515, maxGain = MOSQUITO_GAIN_MAX) {
  if (!audioReady || !audio) return;
  mosquito ||= createMosquitoBuzz();
  if (!mosquito) return;
  const now = audio.currentTime;
  mosquito.level.gain.setTargetAtTime(clamp(volume, 0, maxGain), now, .055);
  mosquito.carrier.frequency.setTargetAtTime(clamp(frequency, 430, 650), now, .11);
  mosquito.harmonic.frequency.setTargetAtTime(clamp(frequency * 2.01, 860, 1320), now, .11);
  if (mosquito.panner) mosquito.panner.pan.setTargetAtTime(clamp(pan, -1, 1), now, .08);
}

function stopMosquitoBuzz(fade = .16) {
  if (!mosquito || !audio) return;
  const current = mosquito;
  mosquito = null;
  const now = audio.currentTime;
  current.level.gain.cancelScheduledValues(now);
  current.level.gain.setTargetAtTime(.0001, now, Math.max(.02, fade / 3));
  storyLater(() => {
    for (const source of [current.carrier, current.harmonic, current.tremolo, current.vibrato, current.noise]) {
      try { source.stop(); } catch (_) {}
    }
    for (const node of current.nodes) { try { node.disconnect(); } catch (_) {} }
  }, Math.max(120, fade * 1000 + 120));
}

function playSlap(intensity = 1) {
  if (!audioReady || !audio || !audioMaster) return;
  const now = audio.currentTime;
  const level = clamp(intensity, .7, 1.55);
  const duration = .22;
  const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * duration), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index++) {
    const time = index / audio.sampleRate;
    const crack = Math.exp(-time * 34);
    const body = Math.exp(-time * 13) * .24;
    data[index] = (Math.random() * 2 - 1) * (crack + body);
  }
  const source = audio.createBufferSource();
  const highpass = audio.createBiquadFilter();
  const lowpass = audio.createBiquadFilter();
  const gain = audio.createGain();
  const thump = audio.createOscillator();
  const thumpGain = audio.createGain();
  source.buffer = buffer;
  highpass.type = 'highpass';
  highpass.frequency.value = 520;
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 6800;
  gain.gain.setValueAtTime(Math.min(.96, .62 * level), now);
  gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
  source.connect(highpass).connect(lowpass).connect(gain).connect(audioMaster);
  thump.type = 'sine';
  thump.frequency.setValueAtTime(135, now);
  thump.frequency.exponentialRampToValueAtTime(72, now + .11);
  thumpGain.gain.setValueAtTime(Math.min(.34, .2 * level), now);
  thumpGain.gain.exponentialRampToValueAtTime(.0001, now + .12);
  thump.connect(thumpGain).connect(audioMaster);
  source.start(now);
  thump.start(now);
  thump.stop(now + .13);
  lastSlapAt = storyNow();
}

function playElectricZap() {
  if (!ensureAudio() || !audio || !audioMaster) return;
  const now = audio.currentTime, duration = .15;
  const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * duration), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / audio.sampleRate;
    const envelope = Math.exp(-t * 105) + .34 * Math.exp(-Math.abs(t - .023) * 320) + .14 * Math.exp(-t * 28);
    data[i] = (Math.random() * 2 - 1) * envelope;
  }
  const source = audio.createBufferSource(), highpass = audio.createBiquadFilter();
  const lowpass = audio.createBiquadFilter(), gain = audio.createGain();
  source.buffer = buffer;
  highpass.type = 'highpass'; highpass.frequency.value = 1400;
  lowpass.type = 'lowpass'; lowpass.frequency.value = 11000;
  gain.gain.setValueAtTime(.92, now); gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
  source.connect(highpass).connect(lowpass).connect(gain).connect(audioMaster);
  source.onended = () => { for (const node of [source, highpass, lowpass, gain]) node.disconnect(); };
  source.start(now);
}

function playLightSwitchOff() {
  if (!audioReady || !audio || !audioMaster) return;
  const now = audio.currentTime;
  const duration = .14;
  const buffer = audio.createBuffer(1, Math.round(audio.sampleRate * duration), audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index++) {
    const time = index / audio.sampleRate;
    const firstClick = Math.exp(-time * 92);
    const rockerClick = Math.exp(-Math.abs(time - .046) * 118);
    data[index] = (Math.random() * 2 - 1) * (firstClick * .78 + rockerClick * .42);
  }
  const source = audio.createBufferSource();
  const bandpass = audio.createBiquadFilter();
  const gain = audio.createGain();
  const thunk = audio.createOscillator();
  const thunkGain = audio.createGain();
  source.buffer = buffer;
  bandpass.type = 'bandpass';
  bandpass.frequency.value = 1280;
  bandpass.Q.value = .7;
  gain.gain.setValueAtTime(.5, now);
  gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
  source.connect(bandpass).connect(gain).connect(audioMaster);
  thunk.type = 'triangle';
  thunk.frequency.setValueAtTime(180, now);
  thunk.frequency.exponentialRampToValueAtTime(72, now + .1);
  thunkGain.gain.setValueAtTime(.18, now);
  thunkGain.gain.exponentialRampToValueAtTime(.0001, now + .11);
  thunk.connect(thunkGain).connect(audioMaster);
  source.start(now);
  thunk.start(now);
  thunk.stop(now + .12);
}
async function playDoorCreak() {
  if (!audioReady || !audio || !audioMaster) return;
  const token = archedDoorToken;
  try {
    const encoded = await doorSoundDataPromise;
    if (!encoded) return;
    doorSoundBuffer ||= await audio.decodeAudioData(encoded.slice(0));
    if (token !== archedDoorToken || !body.classList.contains('is-arched-door-opening')) return;
    if (doorSoundSource) {
      try { doorSoundSource.stop(); } catch (_) {}
    }
    const source = audio.createBufferSource();
    source.buffer = doorSoundBuffer;
    source.connect(audioMaster);
    doorSoundSource = source;
    source.addEventListener('ended', () => {
      if (doorSoundSource === source) doorSoundSource = null;
      try { source.disconnect(); } catch (_) {}
    }, { once: true });
    source.start();
  } catch (_) {}
}

function entryLater(token, delay, action) {
  const timer = storyLater(() => {
    entryTimers.delete(timer);
    if (token !== entrySequenceToken) return;
    action();
  }, delay);
  entryTimers.add(timer);
  return timer;
}

function resetEntryFilm() {
  entrySequenceToken++;
  for (const timer of entryTimers) clearTimeout(timer);
  entryTimers.clear();
  entryStage = 'idle';
  entryBuzzAt = 0;
  entryFlybyAt = 0;
  entryFlybyAgents = [];
  body.classList.remove('is-entry-flyby');
  if (entryVideo) {
    entryVideo.pause();
    try { entryVideo.currentTime = 0; } catch (_) {}
    delete entryVideo.dataset.sequence;
  }
  if (entryVideoGain && audio) {
    entryVideoGain.gain.cancelScheduledValues(audio.currentTime);
    entryVideoGain.gain.setValueAtTime(.0001, audio.currentTime);
  }
  if (entryFilm) {
    entryFilm.className = 'entry-film';
    entryFilm.setAttribute('aria-hidden', 'true');
  }
}

function resetSwitchFilm() {
  switchFilmToken++;
  clearTimeout(switchFilmTimer);
  switchFilmTimer = 0;
  body.classList.remove('is-switch-film');
  if (switchFilmVideo) {
    switchFilmVideo.pause();
    try { switchFilmVideo.currentTime = 0; } catch (_) {}
    delete switchFilmVideo.dataset.sequence;
  }
  if (switchFilm) {
    switchFilm.className = 'switch-film';
    switchFilm.setAttribute('aria-hidden', 'true');
  }
}


function finishSwitchFilm(token = switchFilmToken, mazeOptions = {}) {
  if (token !== switchFilmToken || !body.classList.contains('is-switch-film')) return;
  if (phase === 'model') return;
  if (transitioning) {
    clearTimeout(switchFilmTimer);
    switchFilmTimer = storyLater(() => finishSwitchFilm(token), 160);
    return;
  }
  clearTimeout(switchFilmTimer);
  switchFilmTimer = 0;
  switchFilmVideo?.pause();
  switchFilm?.classList.add('is-leaving');
  feelingAfterSwat = true;
  stopMosquitoBuzz(.08);
  buzzQuietUntil = Infinity;
  setPhase('model');
  instruction.textContent = '';
  // The particle film now holds its own final frame inside the maze stage.
  const started = window.mazeScene.start(null, {...mazeOptions,autoplay:window.ExperienceReplay?.inAutoplay()===true});
  switchFilmTimer = storyLater(() => {
    if (token !== switchFilmToken) return;
    body.classList.remove('is-switch-film');
    switchFilm?.setAttribute('aria-hidden', 'true');
  }, reduced ? 140 : 1600);
  return started;
}

function playSwitchFilmAfterBlank(token) {
  if (token !== switchFilmToken || !body.classList.contains('is-switch-film')) return;
  switchFilm?.classList.remove('is-waiting');
  switchFilmVideo.playbackRate = window.ExperienceReplay?.rate?.()||1;
  switchFilmVideo.preservesPitch = true;
  const playback = switchFilmVideo.play();
  if (playback?.then) {
    playback.then(() => {
      const duration = Number.isFinite(switchFilmVideo.duration) ? switchFilmVideo.duration * 1000 : 14050;
      switchFilmTimer = storyLater(() => finishSwitchFilm(token), duration + 1600);
    }).catch(() => {
      switchFilmTimer = storyLater(() => finishSwitchFilm(token), reduced ? 180 : 1320);
    });
  } else {
    switchFilmTimer = storyLater(() => finishSwitchFilm(token), 15600);
  }
}

function startSwitchFilm() {
  if (!switchFilm || !switchFilmVideo) return false;
  window.mazeScene?.preload();
  const token = ++switchFilmToken;
  clearTimeout(switchFilmTimer);
  setPhase('switch-film');
  body.classList.add('is-switch-film');
  switchFilm.className = 'switch-film is-active is-waiting';
  switchFilm.setAttribute('aria-hidden', 'false');
  switchFilmVideo.dataset.sequence = String(token);
  switchFilmVideo.muted = false;
  switchFilmVideo.volume = 1;
  switchFilmVideo.pause();
  try { switchFilmVideo.currentTime = 0; } catch (_) {}
  switchFilmTimer = storyLater(() => playSwitchFilmAfterBlank(token), 3000);
  return true;
}

function completeEntrySequence(token) {
  if (token !== entrySequenceToken || scene !== 0 || phase !== 'sleep') return;
  body.classList.remove('is-entry-flyby');
  entryFlybyAt = 0;
  entryFlybyAgents = [];
  entryStage = 'done';
  entryBuzzAt = 0;
  setPhase('bite');
  entryAwaitingClick = true;
  stopMosquitoBuzz(.28);
  buzzQuietUntil = Infinity;
  marks.push({ x: .61, y: .57, age: storyNow(), size: 1 });
  caption('#input-caption', 'You wake to a bite on your skin. The puncture is over; the sensation has only just arrived.');
  reflect('Sensation', 'The event was brief. The body is only beginning to interpret it.', 0);
  instruction.textContent = 'The sound has stopped. Click to turn on the flashlight.';
}

function resetSwatScene(clearPrints = true) {
  clearTimeout(swatPromptTimer);
  clearTimeout(swatLightTimer);
  clearTimeout(swatVisitorTimer);
  swatVisitorTimer = 0;
  swatPromptTimer = 0;
  swatLightTimer = 0;
  swatStartedAt = 0;
  swatCount = 0;
  swatPromptReady = false;
  body.classList.remove('is-swatting', 'is-swat-ready', 'is-swat-complete', 'is-hunting');
  if (lightSwitch) {
    lightSwitch.classList.remove('is-visible', 'is-on', 'has-visitor');
    lightSwitch.disabled = true;
    lightSwitch.setAttribute('aria-hidden', 'true');
  }
  switchVisitor?.setAttribute('aria-hidden', 'true');
  if (clearPrints) swatMarks?.replaceChildren();
}

function armSwatScene() {
  if (scene !== 1 || phase !== 'swat-flight' || transitioning) return;
  swatPromptReady = false;
  swatMarks?.replaceChildren();
  setPhase('swat-complete');
  body.classList.remove('is-swat-ready');
  body.classList.add('is-swat-complete');
  revealSwatSwitch();
}

function revealSwatSwitch() {
  if (!lightSwitch) return;
  instruction.textContent = '';
  lightSwitch.disabled = true;
  lightSwitch.setAttribute('aria-hidden', 'false');
  const isWaiting = () => scene === 1 && phase === 'swat-complete' && !transitioning;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (isWaiting()) lightSwitch.classList.add('is-visible');
  }));
  swatVisitorTimer = storyLater(() => {
    if (!isWaiting()) return;
    entryFlybyAgents = entryFlybyAgents.slice(0, Math.max(0, entryFlybyAgents.length - 1));
    lightSwitch.classList.add('has-visitor');
    switchVisitor?.setAttribute('aria-hidden', 'false');
    announce('I’m here');
    // Leave the switch locked through the line's delayed fade-in.
    swatVisitorTimer = storyLater(() => {
      if (!isWaiting()) return;
      lightSwitch.disabled = false;
      instruction.textContent = 'Click the switch.';
    }, reduced ? 60 : 1500);
  }, 1000);
  announce('The switch is appearing');
}

function beginSwatScene() {
  resetSwatScene();
  const now = storyNow();
  swatStartedAt = now;
  swatCount = 0;
  swatPromptReady = false;
  if (!entryFlybyAgents.length) {
    entryFlybyAt = now;
    entryFlybyAgents = Array.from({ length: 3 }, (_, index) => spawnEntryFlyby(now, index, true));
  }
  body.classList.remove('is-entry-flyby');
  body.classList.add('is-swatting');
  reflection.classList.remove('is-visible');
  instruction.textContent = '';
  setPhase('swat-flight');
  buzzQuietUntil = now;
  buzzPhrase = { starts: now - 120, ends: now + 2600, next: now + 4300 };
  syncMosquitoBuzz(now);
  swatPromptTimer = storyLater(armSwatScene, 2000);
}

function beginHuntScene() {
  resetSwatScene();
  // Warm the later film here, instead of competing with the opening video
  // and the first frame for bandwidth when the page initially loads.
  if (switchFilmVideo && !switchFilmVideo.dataset.preloadStarted) {
    switchFilmVideo.dataset.preloadStarted = 'true';
    switchFilmVideo.preload = 'auto';
    switchFilmVideo.load();
  }
  body.classList.add('is-hunting');
  lightLevel = 0;
  scanDistance = 0;
  swatDistance = 0;
  flashlight.x = pointer.seen ? pointer.x : width * .53;
  flashlight.y = pointer.seen ? pointer.y : height * .55;
  flashlight.vx = flashlight.vy = 0;
  resetMosquitoTarget();
  setPhase('search');
  focus = 0;
  huntGesture = null;
  const now = storyNow();
  buzzQuietUntil = now + 180;
  buzzPhrase = { starts: 0, ends: 0, next: now + 180 };
  instruction.textContent = coarse ? 'Drag the beam to search · Tap to swat' : 'Search slowly · Hold to focus the beam, release to swat';
  caption('#distortion-caption', 'Your ears confirm it is there. The light keeps denying it.');
  reflection.classList.remove('is-visible');
  drawDisorder(now);
  syncMosquitoBuzz(now);
}

function addSwatPrint(x, y) {
  if (transitioning || scene !== 1 || phase !== 'swat-ready' || !swatPromptReady || swatCount >= 5) return;
  const now = storyNow();
  const earlierPrints = [...(swatMarks?.querySelectorAll('.swat-print') || [])];
  earlierPrints.forEach((earlier, index) => {
    const age = earlierPrints.length - index;
    earlier.style.setProperty('--print-opacity', Math.max(.34, .82 - age * .12).toFixed(2));
    earlier.style.setProperty('--print-saturation', Math.max(.4, .82 - age * .105).toFixed(3));
    earlier.style.setProperty('--print-brightness', (1.08 + age * .035).toFixed(3));
  });
  const nx = clamp(x / Math.max(1, width), .055, .945);
  const ny = clamp(y / Math.max(1, height), .09, .91);
  const print = document.createElement('span');
  print.className = 'swat-print';
  print.style.setProperty('--print-x', (nx * 100).toFixed(3) + '%');
  print.style.setProperty('--print-y', (ny * 100).toFixed(3) + '%');
  const rotation = swatCount * 137.508 + (Math.random() - .5) * 38;
  print.style.setProperty('--print-rotation', rotation.toFixed(2) + 'deg');
  print.style.setProperty('--print-scale', (.84 + Math.random() * .2).toFixed(3));
  print.style.setProperty('--print-opacity', '.86');
  print.style.setProperty('--print-saturation', '.82');
  print.style.setProperty('--print-brightness', '1.08');
  swatMarks?.append(print);
  swatCount++;
  impactPoint = { x: nx, y: ny };
  playSlap();
  buzzQuietUntil = now + 260;
  buzzPhrase.next = Math.max(buzzPhrase.next, now + 540);
  body.classList.remove('is-jolting');
  void body.offsetWidth;
  body.classList.add('is-jolting');
  storyLater(() => body.classList.remove('is-jolting'), reduced ? 30 : 190);
  announce('Palm print ' + swatCount + ' left behind');
  if (swatCount < 5) return;
  setPhase('swat-complete');
  body.classList.add('is-swat-complete');
  revealSwatSwitch();
}

function activateSwatLight() {
  if (transitioning || scene !== 1 || phase !== 'swat-complete' || !lightSwitch || lightSwitch.disabled) return;
  lightSwitch.disabled = true;
  lightSwitch.classList.add('is-on');
  clearTimeout(swatVisitorTimer);
  lightSwitch.classList.remove('has-visitor');
  switchVisitor?.setAttribute('aria-hidden', 'true');
  instruction.textContent = '';
  stopMosquitoBuzz(.05);
  playLightSwitchOff();
  const filmStarted = startSwitchFilm();
  swatLightTimer = storyLater(() => {
    passage(0, 'switch');
    if (!filmStarted) {
      const token = switchFilmToken;
      switchFilmTimer = storyLater(() => finishSwitchFilm(token), reduced ? 180 : 1320);
    }
  }, reduced ? 50 : 180);
}

function revealFeelingAfterSwat() {
  if (scene !== 1 || phase !== 'swat-complete') return;
  const point = { ...impactPoint };
  setScene(0);
  feelingAfterSwat = true;
  entryStage = 'done';
  entryBuzzAt = 0;
  setPhase('bite');
  entryAwaitingClick = true;
  stopMosquitoBuzz(.12);
  buzzQuietUntil = Infinity;
  marks.push({ x: point.x, y: point.y, age: storyNow(), size: 1 });
  caption('#input-caption', 'You wake to a bite on your skin. The puncture is over; the sensation has only just arrived.');
  reflect('Sensation', 'The event was brief. The body is only beginning to interpret it.', 0);
  instruction.textContent = 'A bite appears. Click to turn on the flashlight and keep searching.';
}

lightSwitch?.addEventListener('click', event => {
  event.stopPropagation();
  ensureAudio();
  activateSwatLight();
});
switchFilmVideo?.addEventListener('ended', () => {
  const token = Number(switchFilmVideo.dataset.sequence);
  if (Number.isFinite(token)) finishSwitchFilm(token);
});
switchFilmVideo?.addEventListener('error', () => {
  const token = Number(switchFilmVideo.dataset.sequence);
  if (!Number.isFinite(token)) return;
  clearTimeout(switchFilmTimer);
  switchFilmTimer = storyLater(() => finishSwitchFilm(token), reduced ? 180 : 1320);
});

function awaitEntryFeeling(token) {
  if (token !== entrySequenceToken || scene !== 0 || phase !== 'sleep') return;
  entryStage = 'await-feeling';
  entryBuzzAt = 0;
  instruction.textContent = 'Can you hear it? Click to follow the faint signal.';
}

function beginEntryFlyby(token) {
  if (token !== entrySequenceToken || scene !== 0 || phase !== 'sleep' || entryStage !== 'await-feeling') return;
  entryStage = 'flyby';
  body.classList.add('is-entry-flyby');
  instruction.textContent = '';
  passage(1, 'flyby');
}

function revealEntryText(token) {
  if (token !== entrySequenceToken || scene !== 0 || phase !== 'sleep') return;
  entryStage = 'buzz';
  entryFilm?.classList.add('is-leaving');
  caption('#input-caption', 'After the silence, a distant buzz slowly draws closer.');
  reflect('A faint signal', 'The door has closed, but a faint, persistent sound remains in the room.', 0);
  instruction.textContent = 'Stay still. A distant buzz is drawing closer.';
  entryLater(token, 1400, () => {
    if (!entryFilm) return;
    entryFilm.className = 'entry-film';
    entryFilm.setAttribute('aria-hidden', 'true');
  });
  entryLater(token, 3200, () => awaitEntryFeeling(token));
}

function finishEntryFilm(token) {
  if (token !== entrySequenceToken || entryStage !== 'playing') return;
  entryStage = 'buzz-dark';
  entryVideo?.pause();
  entryFilm?.classList.remove('is-playing');
  entryFilm?.classList.add('is-silent');
  if (entryVideoGain && audio) {
    entryVideoGain.gain.cancelScheduledValues(audio.currentTime);
    entryVideoGain.gain.setTargetAtTime(.0001, audio.currentTime, .05);
  }
  entryBuzzAt = storyNow();
  buzzQuietUntil = entryBuzzAt;
  buzzPhrase = { starts: 0, ends: 0, next: entryBuzzAt };
  entryLater(token, 2000, () => revealEntryText(token));
}

function startEntryFilm(token) {
  if (token !== entrySequenceToken || scene !== 0 || phase !== 'sleep' || !entryVideo) return;
  entryStage = 'playing';
  entryVideo.dataset.sequence = String(token);
  entryFilm?.classList.remove('is-silent');
  entryFilm?.classList.add('is-playing');
  entryVideo.muted = false;
  entryVideo.volume = 1;
  try { entryVideo.currentTime = 0; } catch (_) {}
  if (entryVideoGain && audio) {
    entryVideoGain.gain.cancelScheduledValues(audio.currentTime);
    entryVideoGain.gain.setValueAtTime(.0001, audio.currentTime);
    entryVideoGain.gain.linearRampToValueAtTime(1, audio.currentTime + .08);
  }
  entryVideo.playbackRate = window.ExperienceReplay?.rate?.()||1;
  entryVideo.preservesPitch = true;
  const playback = entryVideo.play();
  if (playback?.then) {
    playback.then(() => {
      const duration = Number.isFinite(entryVideo.duration) ? entryVideo.duration * 1000 : 16250;
      entryLater(token, duration + 1400, () => finishEntryFilm(token));
    }).catch(() => finishEntryFilm(token));
  }
  return playback;
}

entryVideo?.addEventListener('ended', () => finishEntryFilm(Number(entryVideo.dataset.sequence || entrySequenceToken)));

function syncMosquitoBuzz(now = storyNow()) {
  const active = (scene === 0 && ['sleep', 'bite'].includes(phase)) ||
    (scene === 1 && ['swat-flight', 'swat-ready', 'swat-complete', 'search'].includes(phase));
  const huntScene = scene === 1 && phase === 'search';
  const firstSwatScene = scene === 1 && ['swat-flight', 'swat-ready', 'swat-complete'].includes(phase);
  const entryAge = entryBuzzAt ? now - entryBuzzAt : -1;
  const entryBuzzScene = (scene === 0 && ['sleep', 'bite'].includes(phase)) ||
    (scene === 1 && transitioning && phase === 'search');
  const entryBuzz = entryAge >= 0 && entryAge <= 5200 && entryBuzzScene;
  if (!audioReady || document.hidden || !windowActive || !active || (!entryBuzz && now < buzzQuietUntil) || now < swatLockedUntil) {
    stopMosquitoBuzz(.08);
    return;
  }
  if (entryBuzz) {
    const arrival = ease(entryAge / 4200);
    const level = .002 + .086 * arrival;
    updateMosquitoBuzz(level, Math.sin(now * .00115) * (.24 + arrival * .28), 512 + Math.sin(now * .0019) * 24);
    return;
  }
  if (now >= buzzPhrase.next) {
    buzzPhrase.starts = now;
    buzzPhrase.ends = now + 1400 + Math.random() * 1800;
    buzzPhrase.next = buzzPhrase.ends + 2200 + Math.random() * 2800;
  }
  if (now >= buzzPhrase.ends || now < buzzPhrase.starts) {
    stopMosquitoBuzz(.18);
    return;
  }
  const envelope = ease((now - buzzPhrase.starts) / 380) * ease((buzzPhrase.ends - now) / 500);
  const source = huntScene
    ? mosquitoPosition(now)
    : scene === 1
      ? { x: width * (.5 + Math.sin(now * .00137) * .34) }
    : { x: width * (.5 + Math.sin(now * .00116) * .24) };
  let level = phase === 'bite' ? .084 : .076;
  if (huntScene) {
    const beam = beamGeometry(now);
    const ratio = clamp(Math.hypot(beam.x - source.x, beam.y - source.y) / (Math.hypot(width, height) * .48), 0, 1);
    level = MOSQUITO_HUNT_GAIN_MAX * (.15 + .65 * ease(ratio));
  } else if (firstSwatScene) {
    level = MOSQUITO_GAIN_MAX * FIRST_SWAT_BUZZ_LEVEL + Math.sin(now * .0019) * .006;
  } else if (scene === 1) {
    level = .068 + Math.sin(now * .0019) * .012;
  }
  updateMosquitoBuzz(level * envelope, source.x / width * 2 - 1, 520 + Math.sin(now * .0018) * 36,
    huntScene ? MOSQUITO_HUNT_GAIN_MAX : MOSQUITO_GAIN_MAX);
}

function resetMosquitoTarget() {
  foundMosquito = false;
  mosquitoFoundAt = 0;
  mosquitoFlee = { x: 0, y: 0, at: 0 };
}

function mosquitoPosition(now = storyNow()) {
  const time = now * .001;
  let x = width * (.49 + Math.sin(time * 1.18) * .19);
  let y = height * (.5 + Math.cos(time * 1.51) * .145);
  if (foundMosquito) {
    const speedUp = ease(clamp((now - mosquitoFoundAt) / 420, 0, 1));
    x += speedUp * (
      Math.sin(time * 9.4) * Math.min(48, width * .041) +
      Math.sin(time * 4.7) * Math.min(24, width * .021)
    );
    y += speedUp * (
      Math.cos(time * 10.6) * Math.min(39, height * .047) +
      Math.sin(time * 5.3) * Math.min(19, height * .024)
    );
    if (pointer.seen) {
      const dx = x - flashlight.x;
      const dy = y - flashlight.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const evade = clamp(1 - distance / (coarse ? 190 : 155), 0, 1);
      x += dx / distance * evade * (coarse ? 22 : 30);
      y += dy / distance * evade * (coarse ? 18 : 24);
    }
  }
  const fleeAge = now - mosquitoFlee.at;
  if (fleeAge >= 0 && fleeAge < 900) {
    const decay = 1 - ease(fleeAge / 900);
    x += mosquitoFlee.x * decay;
    y += mosquitoFlee.y * decay;
  }
  return {
    x: clamp(x, 42, width - 42),
    y: clamp(y, 94, height - 72)
  };
}

function updateMosquitoDiscovery(now = storyNow()) {
  if (transitioning || scene !== 1 || phase !== 'search' || foundMosquito || now < swatLockedUntil) return;
  const source = mosquitoPosition(now);
  const distance = Math.hypot(flashlight.x - source.x, flashlight.y - source.y);
  const explored = scanDistance > searchGoal() * .16;
  const rested = elapsed(now) > 1500;
  const revealRadius = coarse ? 118 : 82;
  if (distance <= revealRadius && (explored || rested)) {
    foundMosquito = true;
    mosquitoFoundAt = now;
    instruction.textContent = coarse ? 'There it is · Drag to follow, tap to swat' : 'There it is · Hold to steady the beam, release to swat';
    announce('The mosquito enters the beam and keeps flying');
  }
}

function tryMosquitoHit(x, y) {
  const now = storyNow();
  if (transitioning || scene !== 1 || phase !== 'search') return false;
  if (now < swatLockedUntil) return false;
  const target = mosquitoPosition(now);
  const hitRadius = coarse ? 104 : 66;
  const hitDistance = Math.hypot(x - target.x, y - target.y);
  if (!foundMosquito || !targetInLight(target, now) || hitDistance > hitRadius) {
    playSlap();
    swatLockedUntil = now + 240;
    buzzQuietUntil = now + 1600 + Math.random() * 900;
    buzzPhrase.next = buzzQuietUntil + 350;
    stopMosquitoBuzz(.04);
    const dx = target.x - x;
    const dy = target.y - y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    mosquitoFlee = {
      x: dx / distance * (coarse ? 65 : 88) + (Math.random() - .5) * 34,
      y: dy / distance * (coarse ? 48 : 66) + (Math.random() - .5) * 28,
      at: now
    };
    misses.push({ x: x / width, y: y / height, at: now, angle: Math.random() * Math.PI - Math.PI / 2 });
    if (misses.length > 12) misses.shift();
    rememberPoint(x, y, .9, 'miss');
    joltAt = now;
    flashlight.vx += (x < width / 2 ? 1 : -1) * 21;
    flashlight.vy -= 15;
    body.classList.remove('is-jolting');
    void body.offsetWidth;
    body.classList.add('is-jolting');
    storyLater(() => body.classList.remove('is-jolting'), reduced ? 30 : 190);
    instruction.textContent = 'Keep swatting';
    reflect('A defensive reaction', 'The threat remains. Every missed swat heightens your alertness.');
    return false;
  }
  playSlap(1.45);
  swatLockedUntil = now + 650;
  buzzQuietUntil = now + 1600;
  stopMosquitoBuzz(.04);
  marks.push({ x: target.x / width, y: target.y / height, age: storyNow(), size: 1.1 });
  rememberPoint(target.x, target.y, 1, 'hit');
  instruction.textContent = '';
  impactPoint = { x: target.x / width, y: target.y / height };
  if (window.waterScene.showQuestion()) {
    setScene(0);
    setPhase('question');
  }
  return true;
}

function note(frequency, duration = .13, volume = .012, type = 'sine', pan = 0) {
  if (!audioReady || !audio) return;
  try {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const level = clamp(volume * 3.2, .018, .12);
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, audio.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(80, frequency * .83), audio.currentTime + duration);
    gain.gain.setValueAtTime(level, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + duration);
    oscillator.connect(gain);
    if (audio.createStereoPanner) {
      const stereo = audio.createStereoPanner();
      stereo.pan.value = clamp(pan, -1, 1);
      gain.connect(stereo).connect(audioMaster);
    } else gain.connect(audioMaster);
    oscillator.start();
    oscillator.stop(audio.currentTime + duration);
  } catch (_) {
    audioReady = false;
  }
}

function beginImpactPress(x, y) {
  if (scene !== 2 || transitioning || impactPressed) return;
  pointer.x = x; pointer.y = y; pointer.seen = true;
  impactPressed = true;
  impactGesture = { x, y, at: storyNow(), distance: 0 };
  impactLastActionAt = storyNow();
  instruction.textContent = 'Hold and drag. The harder you press, the more it follows your hand.';
  caption('#feedback-caption', 'You try to hold it down, but the pain keeps moving with your reaction.');
  reflect('The second arrow', 'The first impact is over. Resistance keeps its echo spreading.', 0);
}

function releaseImpactPress(cancelled = false) {
  if (!impactGesture) { impactPressed = false; return; }
  const now = storyNow();
  const held = Math.min(1800, now - impactGesture.at);
  if (!cancelled && scene === 2) {
    const force = clamp(.4 + held / 2200 + impactGesture.distance / 450, .4, 1.2);
    impactRipples.push({ at: now, force, x: impactPoint.x, y: impactPoint.y });
    if (impactRipples.length > 6) impactRipples.shift();
    impactProgress += .28 + held / 4500 + Math.min(.45, impactGesture.distance / 500);
    impactLastActionAt = now;
    impactFlashAt = now;
    rememberPoint(pointer.x, pointer.y, force * .65, 'pressure');
    instruction.textContent = impactProgress >= 1 ? 'You have let go. The echo remains in the body.' : 'It sprang back. Give it another gentle pull.';
    caption('#feedback-caption', impactProgress >= 1
      ? 'The pain fades first. Resistance keeps spreading it.'
      : 'After you let go, the pain spreads outward through your reaction.');
    reflect(impactProgress >= 1 ? 'Conditions' : 'The second arrow', impactProgress >= 1
      ? 'The result of one reaction becomes the condition for the next.'
      : 'The body feels the impact once. The mind prolongs it.', 0);
    painJolt();
    note(94 + force * 34, .42, .04, 'sawtooth', impactPoint.x * 2 - 1);
  }
  impactPressed = false;
  impactGesture = null;
}

function setScene(next, { hunt = false } = {}) {
  // Removed legacy endings cannot be reached by an old transition timer.
  if (next === 3 || next === 4) return;
  body.classList.remove('is-garden-stage');
  body.classList.toggle('is-sunrise-stage', next === 4);
  if (next !== 4) window.SunriseScene?.reset();
  if (next !== 1) resetSwatScene();
  huntGesture = null;
  impactPressed = false;
  impactGesture = null;
  body.classList.remove('is-focusing');
  scene = next;
  body.dataset.scene = String(next);
  $('#chapter-number').textContent = String(next + 1).padStart(2, '0');
  scenes.forEach(element => {
    const current = element.classList.contains('scene-' + next);
    element.classList.toggle('is-current', current);
    element.setAttribute('aria-hidden', String(!current));
  });
  steps.forEach((element, index) => element.classList.toggle('active', index === next));
  announce('Now: ' + names[next]);
  if (next === 1) {
    if (hunt) beginHuntScene();
    else beginSwatScene();
  } else if (next === 2) {
    stopMosquitoBuzz(.06);
    setPhase('impact');
    impactAt = storyNow();
    impactPressure = 0; impactPull = { x: 0, y: 0 }; impactRipples = [];
    impactProgress = 0; impactLastActionAt = impactAt; impactLastFrame = impactAt;
    instruction.textContent = coarse ? 'Hold and drag the ring, then release to let it spring back' : 'Hold and drag the ring, then release to let it spring back';
    caption('#feedback-caption', 'The first pain comes from impact: brief, direct and quick to fade.');
    reflect('The first arrow', 'The body receives the first pain. Your reaction determines how long it lasts.', 0);
    painJolt();
  } else if (next === 4) {
    stopMosquitoBuzz(.1);
    setPhase('sunrise');
    afterimageReturnQueued = false;
    afterimageStillSince = 0;
    morningMeaningShown = false;
    morningRipples = [];
    window.SunriseScene.start();
    instruction.textContent = coarse ? 'Swipe up to reveal the sunrise and flowers · Swipe down to go back' : 'Scroll down to reveal the sunrise and flowers · Scroll up to go back';
    caption('#stillness-caption', 'The chain of reactions is fading. That does not erase last night.');
    reflect('Stillness', 'Let the pain remain without creating another reaction.', 0);
  }
}

function passage(next, kind = '', onReveal = null) {
  if (transitioning) return;
  const token = ++passageToken;
  transitioning = true;
  body.classList.add('is-transitioning');
  const switchRect = kind === 'switch' ? lightSwitch?.getBoundingClientRect() : null;
  const switchX = switchRect ? switchRect.left + switchRect.width / 2 : width * .5;
  const switchY = switchRect ? switchRect.top + switchRect.height / 2 : height * .5;
  const bridgeX = kind === 'flashlight' ? width * .67 : kind === 'switch' ? switchX : pointer.x;
  const bridgeY = kind === 'flashlight' ? height * .52 : kind === 'switch' ? switchY : pointer.y;
  root.style.setProperty('--px', bridgeX + 'px');
  root.style.setProperty('--py', bridgeY + 'px');
  transition.className = 'is-running ' + kind;
  if (kind === 'impact') {
    stopMosquitoBuzz(.05);
    if (storyNow() - lastSlapAt > 320) playSlap();
  }
  else if (!['flashlight', 'flyby', 'switch'].includes(kind)) note(next === 4 ? 170 : 280, .56, .022);
  const revealDelay = kind === 'flashlight' ? 1500 : kind === 'flyby' ? 480 : kind === 'switch' ? 360 : 560;
  const transitionDuration = kind === 'flashlight' ? 3100 : ['flyby', 'switch'].includes(kind) ? 1100 : 1320;
  storyLater(() => {
    if (token !== passageToken) return;
    if (onReveal) onReveal();
    else if (next === 0 && kind === 'switch') { /* the film continues beneath the opening light */ }
    else if (next === 0) restart(true);
    else setScene(next);
  }, reduced ? 30 : revealDelay);
  storyLater(() => {
    if (token !== passageToken) return;
    transition.className = '';
    body.classList.remove('is-transitioning');
    transitioning = false;
  }, reduced ? 90 : transitionDuration);
}

function beginEntrySequence() {
  if (phase !== 'threshold') { entryPending = false; return; }
  window.EntryMusic?.stop(.15);
  resetOpeningTilt();
  resetEntryFilm();
  entryPending = false;
  entryAwaitingClick = false;
  setPhase('sleep');
  enteredAt = storyNow();
  // After the mosquito's question, continue into the flying silhouettes.
  // The flyby continues into the wall-switch film.
  entryStage = 'flyby';
  instruction.textContent = '';
  setScene(1);
}

function resetArchedDoor() {
  window.EntryMusic?.reset();
  window.waterScene?.reset();
  archedDoorToken++;
  if (doorSoundSource) {
    try { doorSoundSource.stop(); doorSoundSource.disconnect(); } catch (_) {}
    doorSoundSource = null;
  }
  cancelAnimationFrame(doorCameraFrame);
  doorWhiteAt = 0;
  clearTimeout(archedDoorTimer);
  clearTimeout(doorWhiteoutTimer);
  clearTimeout(doorHoldTimer);
  clearTimeout(doorExitTimer);
  archedDoorTimer = 0;
  doorWhiteoutTimer = 0;
  doorHoldTimer = 0;
  doorExitTimer = 0;
  body.classList.remove('is-door-stage', 'is-arched-door-opening', 'is-door-whiteout', 'is-door-whiteout-leaving');
  doorWhiteout?.setAttribute('aria-hidden', 'true');
  if (!archedDoorVideo) return;
  archedDoorVideo.pause();
  archedDoorVideo.playbackRate = 1;
  archedDoorVideo.removeAttribute('style');
  try { archedDoorVideo.currentTime = .01; } catch (_) {}
}

function startDoorWhiteout(token) {
  if (token !== archedDoorToken || body.classList.contains('is-door-whiteout')) return;
  doorWhiteAt = storyNow();
  body.classList.add('is-door-whiteout');
  doorWhiteout?.setAttribute('aria-hidden', 'false');
  doorHoldTimer = storyLater(() => beginDoorWater(token), 1000);
}

function beginDoorWater(token, { music = true } = {}) {
  if (token !== archedDoorToken) return;
  if (music) window.EntryMusic?.start(3);
  window.waterScene.start({
    autoplay:window.ExperienceReplay?.inAutoplay()===true,
    done() {
      if (token !== archedDoorToken) return;
      setPhase('threshold');
      beginEntrySequence();
      window.waterScene.dissolve(null, reduced ? 150 : 600);
    },
    impact() {
      window.EntryMusic?.stop(0);
      stopMosquitoBuzz(.04);
      playElectricZap();
    },
    hunt() {
      if (token !== archedDoorToken) return;
      archedDoor.setAttribute('aria-hidden', 'true');
      body.classList.remove('is-door-stage', 'is-door-whiteout', 'is-door-whiteout-leaving');
      doorWhiteout?.setAttribute('aria-hidden', 'true');
      setScene(1, { hunt: true });
    }
  });
}

function beginArchedDoorOpening() {
  if (!archedDoor || !archedDoorVideo) {
    beginEntrySequence();
    return;
  }
  const token = ++archedDoorToken;
  cancelAnimationFrame(doorCameraFrame);
  doorWhiteAt = 0;
  archedDoorVideo.removeAttribute('style');
  clearTimeout(archedDoorTimer);
  clearTimeout(doorWhiteoutTimer);
  clearTimeout(doorHoldTimer);
  clearTimeout(doorExitTimer);
  body.classList.add('is-door-stage');
  body.classList.remove('is-door-whiteout', 'is-door-whiteout-leaving');
  body.classList.add('is-arched-door-opening');
  archedDoor.setAttribute('aria-hidden', 'false');
  try { archedDoorVideo.currentTime = .01; } catch (_) {}
  archedDoorVideo.muted = false;
  archedDoorVideo.volume = .88;
  archedDoorVideo.playbackRate = (reduced ? 1 : .72) * (window.ExperienceReplay?.rate?.()||1);
  archedDoorVideo.preservesPitch = true;
  const initial = archedDoorVideo.getBoundingClientRect();
  const viewportWidth = innerWidth, viewportHeight = innerHeight;
  const ratio = archedDoorVideo.videoWidth / archedDoorVideo.videoHeight || 16 / 9;
  const fullWidth = Math.max(viewportWidth, viewportHeight * ratio) * 1.02;
  const fullHeight = fullWidth / ratio;
  Object.assign(archedDoorVideo.style, {
    left: initial.left + 'px', top: initial.top + 'px',
    width: initial.width + 'px', height: initial.height + 'px',
    transformOrigin: '0 0', willChange: 'transform'
  });
  // Synchronize the camera with the footage, including pauses and buffering.
  const followDoorCamera = () => {
    if (token !== archedDoorToken) return;
    const progress = reduced ? 1 : ease((archedDoorVideo.currentTime - .24) / .96);
    const x = ((viewportWidth - fullWidth) / 2 - initial.left) * progress;
    const y = ((viewportHeight - fullHeight) / 2 - initial.top) * progress;
    const scale = 1 + (fullWidth / initial.width - 1) * progress;
    archedDoorVideo.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`;
    // The source has already reached its full white frame here.
    if (archedDoorVideo.currentTime >= 1.65) startDoorWhiteout(token);
    if (!finished) doorCameraFrame = requestAnimationFrame(followDoorCamera);
  };
  let finished = false;
  const finish = () => {
    if (finished || token !== archedDoorToken) return;
    finished = true;
    cancelAnimationFrame(doorCameraFrame);
    clearTimeout(archedDoorTimer);
    clearTimeout(doorWhiteoutTimer);
    archedDoorTimer = 0;
    doorWhiteoutTimer = 0;
    startDoorWhiteout(token);
    body.classList.remove('is-arched-door-opening');
    archedDoorVideo.pause();
  };
  archedDoorVideo.addEventListener('ended', finish, { once: true });
  const playing = archedDoorVideo.play();
  doorCameraFrame = requestAnimationFrame(followDoorCamera);
  if (playing?.then) {
    playing.then(() => {
      const duration = (Number.isFinite(archedDoorVideo.duration) ? archedDoorVideo.duration * 1000 : 2670) / (reduced ? 1 : .72);
      archedDoorTimer = storyLater(finish, duration + 1500);
    }).catch(() => finish());
  } else {
    archedDoorTimer = storyLater(finish, 2670 / (reduced ? 1 : .72) + 1500);
  }
}

function continueFromEntry() {
  if (scene !== 0 || phase !== 'bite' || !entryAwaitingClick || transitioning) return;
  entryAwaitingClick = false;
  instruction.textContent = '';
  if (feelingAfterSwat) {
    buzzQuietUntil = storyNow() + 420;
    instruction.textContent = 'The flashlight is on. Find the source of the sound.';
    passage(1, 'flashlight');
    return;
  }
  passage(1, 'flyby');
}

function enterNight() {
  if (phase !== 'threshold' || entryPending) return;
  const token = archedDoorToken;
  window.EntryMusic?.unlock();
  entryPending = true;
  if (!audioReady || !audio) {
    entryPending = false;
    instruction.textContent = 'Audio is not ready · Click again to enter the night';
    return;
  }
  if (audio.state === 'running') {
    beginArchedDoorOpening();
    return;
  }
  audio.resume().then(() => {
    if (token !== archedDoorToken || phase !== 'threshold') return;
    if (audio.state === 'running') beginArchedDoorOpening();
    else {
      entryPending = false;
      instruction.textContent = 'Audio is not ready · Click again to enter the night';
    }
  }).catch(() => {
    entryPending = false;
    instruction.textContent = 'Audio is not ready · Click again to enter the night';
  });
}

function addScratch(x = width * .58, y = height * .56) {
  if (scene !== 3 || transitioning || scratchCount >= 3) return;
  scratchCount++;
  const nx = clamp(x / width, .1, .9), ny = clamp(y / height, .25, .82);
  const now = storyNow();
  despairLastActionAt = now;
  despairReleased = false;
  itchEnergy *= .34;
  itchReboundAt = now + (reduced ? 80 : 1050);
  const angle = (scratchCount % 2 ? -1 : 1) * .43;
  for (let index = 0; index < 3; index++) {
    scratches.push({
      x1: clamp(nx - .035 + index * .011, 0, 1),
      y1: clamp(ny - .03 + index * .014, 0, 1),
      x2: clamp(nx + .035 + index * .011, 0, 1),
      y2: clamp(ny + .03 + angle * .015 + index * .014, 0, 1),
      at: now
    });
  }
  marks.push({ x: nx, y: ny, age: now, size: 1 + scratchCount * .16 });
  rememberPoint(x, y, .72 + scratchCount * .09, 'scratch');
  $('#clock').textContent = clockTimes[scratchCount];
  const lines = [
    'Brief relief leaves the conditions for the next itch on your skin.',
    'Searching, lights on, lights off, scratching: each result becomes a cause.',
    'The original puncture is long over, but the system keeps repeating its reaction.'
  ];
  caption('#threshold-caption', lines[scratchCount - 1]);
  const meanings = [
    ['Relief', 'It works, briefly. The traces draw your attention back.'],
    ['Feedback', 'Each result feeds the next round, and the loop grows.'],
    ['Suffering', 'Pain lives in the skin, in lost sleep, and in the loss of control.']
  ];
  reflect(meanings[scratchCount - 1][0], meanings[scratchCount - 1][1], 0);
  instruction.textContent = 'A moment of quiet…';
  echoes.push({ x: nx, y: ny, at: now });
  note(180 + scratchCount * 35, .18, .025, 'triangle', nx * 2 - 1);
  const capturedCount = scratchCount;
  storyLater(() => {
    if (scene !== 3 || scratchCount !== capturedCount) return;
    itchEnergy = Math.min(1, .34 + capturedCount * .22);
    instruction.textContent = capturedCount >= 3
      ? 'It is back. Stay still and let the night fade on its own.'
      : 'It is back · Scratch again';
    caption('#threshold-caption', capturedCount >= 3
      ? 'The scratching stops, but the itch returns stronger. Fatigue follows you into the day.'
      : 'The brief relief is over. The itch returns over a wider area.');
    despairLastActionAt = storyNow();
  }, reduced ? 90 : 1050);
  if (scratchCount >= 3) {
    storyLater(() => {
      if (scene === 3 && scratchCount >= 3 && !transitioning) passage(4);
    }, reduced ? 260 : 3300);
  }
}

function restart(force = false) {
  if (transitioning && !force) return;
  passageToken++;
  transitioning = false; transition.className = ''; body.classList.remove('is-transitioning','is-ending-stage');
  window.SunriseScene?.reset();
  gardenGesture = null;
  window.mazeScene?.reset();
  resetOpeningTilt();
  resetArchedDoor();
  resetEntryFilm();
  resetSwitchFilm();
  stopMosquitoBuzz(.08);
  motionDistance = 0; scanDistance = 0; swatDistance = 0;
  scratchCount = 0; scratchGestureDistance = 0; scratchGestureDone = false; dragging = false;
  lightLevel = 0; itchEnergy = .18; itchReboundAt = 0;
  cycleResidue = memoryPath.slice(-14).map(point => ({ ...point, force: point.force * .45 }));
  memoryPath = [];
  marks = []; scratches = []; echoes = []; trails = []; misses = [];
  huntGesture = null; focus = 0; pointerSpeed = 0; morningRipples = [];
  impactFlashAt = 0; morningMeaningShown = false;
  despairLastActionAt = 0; despairReleased = false;
  entryPending = false; entryAwaitingClick = false; entryBuzzAt = 0;
  feelingAfterSwat = false;
  buzzQuietUntil = 0; swatLockedUntil = 0;
  resetMosquitoTarget();
  enteredAt = 0; impactAt = 0; afterimageReturnQueued = false; afterimageStillSince = 0;
  caption('#input-caption', 'Something small is about to enter.');
  setPhase('threshold');
  setScene(0);
  body.classList.add('is-door-stage');
  reflect('A small stimulus', 'Almost too small to feel, yet enough to change the system.', 0);
  instruction.textContent = '';
}

addEventListener('pointermove', event => {
  if (body.classList.contains('is-covering')) return;
  const wasSeen = pointer.seen;
  const oldX = pointer.x, oldY = pointer.y;
  const distance = wasSeen ? Math.hypot(event.clientX - oldX, event.clientY - oldY) : 0;
  const now = storyNow();
  pointerSpeed = Math.min(12, distance / Math.max(8, now - lastPointerAt));
  lastPointerAt = now;
  if (huntGesture) huntGesture.distance += distance;
  pointer.x = event.clientX; pointer.y = event.clientY; pointer.seen = true;
  cursor.style.left = pointer.x + 'px';
  cursor.style.top = pointer.y + 'px';
  cursor.classList.add('visible');
  root.style.setProperty('--px', pointer.x + 'px');
  root.style.setProperty('--py', pointer.y + 'px');
  if (event.pointerType === 'mouse') aimOpeningTilt(pointer.x, pointer.y);
  if (scene === 2 && impactGesture) {
    impactGesture.distance += Math.min(distance, 70);
    impactLastActionAt = now;
  }
  if (distance > 4) addTrail(pointer.x, pointer.y);
  if (!transitioning && scene === 1 && phase === 'search' && pointerSpeed > 2.4 && now - lastStartleAt > 1000 && now > swatLockedUntil) {
    const target = mosquitoPosition(now);
    if (Math.hypot(target.x - pointer.x, target.y - pointer.y) < 220) {
      const dx = target.x - pointer.x, dy = target.y - pointer.y;
      const length = Math.max(1, Math.hypot(dx, dy));
      mosquitoFlee = { x: dx / length * 65, y: dy / length * 48, at: now };
      lastStartleAt = now;
      buzzQuietUntil = now + 900;
    }
  }
  if (gardenGesture) gardenGesture.distance += distance;
  if (scene === 0 && phase === 'threshold') {
    if (!(finePointerTilt && event.pointerType === 'mouse')) {
      motionDistance += Math.min(70, distance);
      if (motionDistance > (coarse ? 70 : 150)) {
        if (audioReady) enterNight();
        else instruction.textContent = 'Click anywhere to enter the night';
      }
    }
  }
  if (!transitioning && scene === 1 && phase === 'search') {
    scanDistance += Math.min(90, distance);
    updateMosquitoDiscovery();
  }
  if (scene === 3 && dragging && distance > 3) {
    despairLastActionAt = now;
    scratches.push({ x1: oldX / width, y1: oldY / height, x2: pointer.x / width, y2: pointer.y / height, at: storyNow() });
    if (scratches.length > 230) scratches.shift();
    scratchGestureDistance += distance;
    if (!scratchGestureDone && scratchGestureDistance >= scratchGoal()) {
      scratchGestureDone = true;
      addScratch(pointer.x, pointer.y);
    }
  }
});
addEventListener('pointerdown', event => {
  if (body.classList.contains('is-covering')) return;
  if (event.target.closest('button,a')) return;
  ensureAudio();
  cursor.classList.add('down');
  if (scene === 0 && phase === 'threshold') enterNight();
  else if (scene === 0 && phase === 'sleep' && entryStage === 'await-feeling') beginEntryFlyby(entrySequenceToken);
  else if (scene === 0 && phase === 'bite' && entryAwaitingClick) continueFromEntry();
  else if (!transitioning && scene === 1 && phase === 'search') {
    pointer.x = event.clientX; pointer.y = event.clientY; pointer.seen = true;
    huntGesture = { at: storyNow(), distance: 0, touch: event.pointerType === 'touch' };
    body.classList.add('is-focusing');
  }
  else if (!transitioning && scene === 1 && phase === 'swat-ready') {
    pointer.x = event.clientX; pointer.y = event.clientY; pointer.seen = true;
    addSwatPrint(event.clientX, event.clientY);
  }
  else if (scene === 2) beginImpactPress(event.clientX, event.clientY);
  else if (scene === 3 && scratchCount < 3) {
    dragging = true;
    scratchGestureDistance = 0;
    scratchGestureDone = false;
  }
});
addEventListener('pointerup', event => {
  // Touch browsers grant audio activation on release, not on touch pointerdown.
  if (event.pointerType === 'touch' && scene === 0 && phase === 'threshold' && audio?.state === 'suspended') {
    audio.resume().catch(() => {});
  }
  const gesture = huntGesture;
  huntGesture = null;
  body.classList.remove('is-focusing');
  if (gesture && !(gesture.touch && gesture.distance > 22)) tryMosquitoHit(event.clientX, event.clientY);
  releaseImpactPress();
  dragging = false; scratchGestureDistance = 0; scratchGestureDone = false;
  cursor.classList.remove('down');
});
addEventListener('pointercancel', () => {
  gardenGesture = null;
  releaseImpactPress(true);
  huntGesture = null;
  body.classList.remove('is-focusing');
  dragging = false; scratchGestureDistance = 0; scratchGestureDone = false;
  cursor.classList.remove('down');
});
addEventListener('keydown', event => {
  if (body.classList.contains('is-covering')) return;
  if (event.target.closest('button,a')) return;
  if (!['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  if (event.repeat) return;
  ensureAudio();
  if (scene === 0 && phase === 'threshold') enterNight();
  else if (scene === 0 && phase === 'sleep' && entryStage === 'await-feeling') beginEntryFlyby(entrySequenceToken);
  else if (scene === 0 && phase === 'bite' && entryAwaitingClick) continueFromEntry();
  else if (!transitioning && scene === 1 && phase === 'search') {
    if (!foundMosquito) {
      foundMosquito = true;
      mosquitoFoundAt = storyNow();
    }
    const target = mosquitoPosition();
    pointer.x = flashlight.x = target.x;
    pointer.y = flashlight.y = target.y;
    pointer.seen = true;
    tryMosquitoHit(target.x, target.y);
  }
  else if (!transitioning && scene === 1 && phase === 'swat-ready') {
    addSwatPrint(pointer.seen ? pointer.x : width * .5, pointer.seen ? pointer.y : height * .52);
  }
  else if (!transitioning && scene === 1 && phase === 'swat-complete') activateSwatLight();
  else if (scene === 2) beginImpactPress(width * impactPoint.x, height * impactPoint.y);
  else if (scene === 3) addScratch();
});
addEventListener('keyup', event => {
  if (['Enter', ' '].includes(event.key) && scene === 2) releaseImpactPress();
});

function background(top, bottom) {
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, top); gradient.addColorStop(1, bottom);
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
}
function line(points, color, thickness = 1) {
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.strokeStyle = color; ctx.lineWidth = thickness; ctx.stroke();
}
function ring(x, y, radius, color, thickness = 1, start = 0, end = Math.PI * 2) {
  ctx.beginPath(); ctx.arc(x, y, radius, start, end);
  ctx.strokeStyle = color; ctx.lineWidth = thickness; ctx.stroke();
}
function grains(light = false) {
  for (let i = 0; i < 90; i++) {
    const x = ((i * 153.711) % 1) * width;
    const y = ((i * 79.137) % 1) * height;
    ctx.fillStyle = light ? 'rgba(25,55,69,.055)' : 'rgba(220,232,236,.09)';
    ctx.fillRect(x, y, 1.1, 1.1);
  }
}
function drawMarks(now, light = false) {
  marks.forEach((mark, index) => {
    const x = mark.x * width, y = mark.y * height;
    const pulse = .5 + .5 * Math.sin(now * .002 + index);
    const spread = 15 * mark.size + pulse * 8;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, spread * 4);
    glow.addColorStop(0, light ? 'rgba(178,69,70,.17)' : 'rgba(226,98,88,.24)');
    glow.addColorStop(1, 'rgba(220,96,91,0)');
    ctx.fillStyle = glow; ctx.fillRect(x - spread * 4, y - spread * 4, spread * 8, spread * 8);
    ring(x, y, spread, light ? 'rgba(142,63,67,.38)' : 'rgba(226,110,103,.56)', 1.15, -.6, 3.8);
    ctx.fillStyle = light ? '#ae5e5e' : '#df756c';
    ctx.beginPath(); ctx.arc(x, y, 2.5 * mark.size, 0, Math.PI * 2); ctx.fill();
  });
}
function drawScratches(now, light = false) {
  scratches.forEach((mark, index) => {
    const age = now - mark.at;
    const alpha = light ? .36 : Math.max(.18, .7 - age / 33000);
    line([[mark.x1 * width, mark.y1 * height], [mark.x2 * width, mark.y2 * height]],
      light ? 'rgba(151,69,71,' + alpha + ')' : 'rgba(233,111,105,' + alpha + ')',
      index % 4 === 0 ? 2.2 : 1.1);
  });
}
function drawTrails(now, light = false) {
  trails = trails.filter(point => now - point.at < 2600);
  if (trails.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  trails.forEach((point, index) => {
    const x = point.x * width;
    const y = point.y * height;
    if (!index || now - trails[index - 1].at > 130 || point.scene !== trails[index - 1].scene) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = light ? 'rgba(72,112,130,.13)' : 'rgba(183,218,224,.16)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();
}
function drawMisses(now, light = false) {
  misses = misses.filter(mark => now - mark.at < 2300);
  misses.forEach(mark => {
    const age = (now - mark.at) / 2300;
    const alpha = (1 - age) * (light ? .2 : .48);
    const x = mark.x * width, y = mark.y * height;
    const spread = 12 + ease(age) * 46;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(mark.angle);
    line([[-spread, 0], [-5, 0], [5, 0], [spread, 0]], light
      ? 'rgba(145,64,69,' + alpha + ')'
      : 'rgba(241,126,111,' + alpha + ')', 1.4);
    line([[0, -spread * .72], [0, -5], [0, 5], [0, spread * .72]], light
      ? 'rgba(145,64,69,' + alpha + ')'
      : 'rgba(241,126,111,' + alpha + ')', 1);
    ctx.fillStyle = light ? 'rgba(120,61,67,' + alpha + ')' : 'rgba(245,223,208,' + alpha + ')';
    ctx.font = '12px ui-monospace, Consolas, monospace';
    ctx.fillText('Smack', 10 + spread * .22, -8 - spread * .1);
    ctx.restore();
  });
}
function drawCycleResidue(now) {
  if (cycleResidue.length < 2) return;
  for (let pass = 0; pass < 2; pass++) {
    const points = cycleResidue.map((point, index) => [
      point.x * width,
      point.y * height + Math.sin(now * .00042 + index * .7) * (2 + pass * 2) + pass * 9
    ]);
    line(points, pass
      ? 'rgba(190,105,104,.035)'
      : 'rgba(127,173,190,.055)', pass ? .8 : 1.1);
  }
}

function drawDust(now, beam) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(beam.x, beam.y, beam.radius, 0, Math.PI * 2);
  ctx.clip();
  for (let index = 0; index < dust.length; index++) {
    const mote = dust[index];
    const dx = mote.x * width - beam.x, dy = mote.y * height - beam.y;
    const distance = Math.hypot(dx, dy);
    const influence = Math.max(0, 1 - distance / beam.radius);
    if (!reduced) {
      mote.vx = (mote.vx + flashlight.vx * influence * .014) * .95;
      mote.vy = (mote.vy + flashlight.vy * influence * .014) * .95;
      mote.x = (mote.x + (mote.vx + Math.sin(now * .0007 + index) * .09) / width + 1) % 1;
      mote.y = (mote.y + (mote.vy - .1) / height + 1) % 1;
    }
    if (!influence) continue;
    const shimmer = .65 + .35 * Math.sin(now * .0011 + index);
    ctx.fillStyle = 'rgba(244,237,210,' + influence * shimmer * (.3 + focus * .3) + ')';
    ctx.beginPath();
    ctx.arc(mote.x * width, mote.y * height, mote.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
function drawDoorMotes(now, seamX, openness, tiltX, tiltY, response) {
  if (openness <= .02) return;
  const delta = doorMoteAt ? clamp(now - doorMoteAt, 0, 50) : 16;
  doorMoteAt = now;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const visibleMotes = Math.round(14 + response * 24);
  for (let index = 0; index < visibleMotes; index++) {
    const mote = doorMotes[index];
    if (!reduced) mote.progress = (mote.progress + delta * (1 + response * 2.2) / mote.cycle) % 1;
    const progress = reduced ? ((index * .173 + .24) % 1) : mote.progress;
    const visibility = Math.pow(Math.sin(progress * Math.PI), 1.55);
    if (visibility < .08 - response * .04) continue;
    const spread = ease(progress) * (1 + response * .2);
    const x = seamX + width * (.006 + mote.reach * spread) +
      Math.sin(now * .00072 + mote.drift) * (2.5 + spread * 5) + tiltX * (3 + spread * 7);
    const y = height * mote.y - mote.lift * spread +
      Math.cos(now * .00054 + mote.drift) * (4 + spread * 7) + tiltY * (2 + spread * 5);
    const alpha = openness * visibility * (.2 + (index % 3) * .055) * (1 + response * .7);
    const radius = mote.size * (.75 + visibility * .48);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 4.4);
    glow.addColorStop(0, 'rgba(114,203,255,' + alpha + ')');
    glow.addColorStop(.22, 'rgba(69,157,235,' + (alpha * .58) + ')');
    glow.addColorStop(1, 'rgba(62,132,211,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, radius * 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(126,211,255,' + Math.min(.72, alpha * 1.4) + ')';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function randomEntryEdgePoint(edge) {
  const margin = 54;
  if (edge === 0) return { x: -margin, y: height * (.08 + Math.random() * .84) };
  if (edge === 1) return { x: width * (.08 + Math.random() * .84), y: -margin };
  if (edge === 2) return { x: width + margin, y: height * (.08 + Math.random() * .84) };
  return { x: width * (.08 + Math.random() * .84), y: height + margin };
}

function spawnEntryFlyby(now, index, initial = false) {
  const startEdge = initial ? index % 4 : Math.floor(Math.random() * 4);
  const endEdge = (startEdge + 1 + Math.floor(Math.random() * 3)) % 4;
  const p0 = randomEntryEdgePoint(startEdge);
  const p3 = randomEntryEdgePoint(endEdge);
  const dx = p3.x - p0.x, dy = p3.y - p0.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / length, ny = dx / length;
  const bend1 = (Math.random() < .5 ? -1 : 1) * Math.min(width, height) * (.07 + Math.random() * .12);
  const bend2 = (Math.random() < .5 ? -1 : 1) * Math.min(width, height) * (.065 + Math.random() * .13);
  const p1 = {
    x: p0.x + dx * (.18 + Math.random() * .17) + nx * bend1,
    y: p0.y + dy * (.18 + Math.random() * .17) + ny * bend1
  };
  const p2 = {
    x: p0.x + dx * (.62 + Math.random() * .2) + nx * bend2,
    y: p0.y + dy * (.62 + Math.random() * .2) + ny * bend2
  };
  const duration = (reduced ? 980 : 460) + Math.random() * (reduced ? 420 : 320);
  const start = initial ? now - duration * (.02 + index * .05) : now;
  return {
    p0, p1, p2, p3,
    start,
    duration,
    next: start + duration + 80 + Math.random() * 420,
    wobble: 15 + Math.random() * 28,
    wiggles: 3.4 + Math.random() * 4.6,
    seed: Math.random() * Math.PI * 2,
    scale: .72 + Math.random() * .24
  };
}

function entryFlybyBase(flyer, progress) {
  const t = clamp(progress, 0, 1), u = 1 - t;
  return {
    x: u * u * u * flyer.p0.x + 3 * u * u * t * flyer.p1.x + 3 * u * t * t * flyer.p2.x + t * t * t * flyer.p3.x,
    y: u * u * u * flyer.p0.y + 3 * u * u * t * flyer.p1.y + 3 * u * t * t * flyer.p2.y + t * t * t * flyer.p3.y
  };
}

function entryFlybyPoint(flyer, progress) {
  const t = clamp(progress, 0, 1);
  const point = entryFlybyBase(flyer, t);
  const before = entryFlybyBase(flyer, Math.max(0, t - .003));
  const after = entryFlybyBase(flyer, Math.min(1, t + .003));
  const dx = after.x - before.x, dy = after.y - before.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  const envelope = Math.sin(t * Math.PI);
  const jitter = (
    Math.sin(t * Math.PI * 2 * flyer.wiggles + flyer.seed) +
    Math.sin(t * Math.PI * 2 * (flyer.wiggles * .47 + 1.3) - flyer.seed * .63) * .38
  ) * flyer.wobble * envelope;
  return { x: point.x - dy / length * jitter, y: point.y + dx / length * jitter };
}

function entryFlybyTravel(flyer, progress) {
  const t = clamp(progress, 0, 1);
  const speedJitter = Math.sin(t * Math.PI * 4 + flyer.seed) * .042 * Math.sin(t * Math.PI);
  return clamp(t + speedJitter, 0, 1);
}

function drawFlybyMosquito(x, y, angle, alpha, scale, wingBeat) {
  const wingOpen = .88 + wingBeat * .24;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.fillStyle = 'rgba(159,160,160,.26)';
  ctx.beginPath();
  ctx.ellipse(-2.4, -3.5 * wingOpen, 6.8, 1.75, -.43, 0, Math.PI * 2);
  ctx.ellipse(-1.6, 3.15 * wingOpen, 5.8, 1.55, .38, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(159,160,160,.82)';
  ctx.beginPath();
  ctx.moveTo(-10.2, 0);
  ctx.quadraticCurveTo(-6.2, -1.25, -1.2, -1.05);
  ctx.quadraticCurveTo(1.4, 0, -1.2, 1.05);
  ctx.quadraticCurveTo(-6.2, 1.25, -10.2, 0);
  ctx.ellipse(1.15, 0, 2.55, 1.9, 0, 0, Math.PI * 2);
  ctx.arc(4.55, 0, 1.25, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.strokeStyle = 'rgba(159,160,160,.5)';
  ctx.lineWidth = .68;
  ctx.moveTo(5.6, -.1); ctx.lineTo(11.6, -.8);
  ctx.moveTo(.4, -.8); ctx.lineTo(-2.6, -5.7); ctx.lineTo(-7.8, -7.8);
  ctx.moveTo(1.7, -.65); ctx.lineTo(4.8, -4.8); ctx.lineTo(8.7, -6.2);
  ctx.moveTo(.4, .8); ctx.lineTo(-2.6, 5.7); ctx.lineTo(-7.8, 7.8);
  ctx.moveTo(1.7, .65); ctx.lineTo(4.8, 4.8); ctx.lineTo(8.7, 6.2);
  ctx.stroke();
  ctx.restore();
}

function drawEntryFlyby(now) {
  if (!entryFlybyAgents.length) {
    entryFlybyAgents = Array.from({ length: 3 }, (_, index) => spawnEntryFlyby(now, index, true));
  }
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  for (let index = 0; index < entryFlybyAgents.length; index++) {
    let flyer = entryFlybyAgents[index];
    if (now >= flyer.next) {
      flyer = spawnEntryFlyby(now, index);
      entryFlybyAgents[index] = flyer;
    }
    if (now < flyer.start || now > flyer.start + flyer.duration) continue;
    const rawProgress = clamp((now - flyer.start) / flyer.duration, 0, 1);
    const progress = entryFlybyTravel(flyer, rawProgress);
    const edge = ease(rawProgress / .07) * ease((1 - rawProgress) / .07);
    const trailLength = .2;
    for (let step = 1; step <= 15; step++) {
      const nearRaw = rawProgress - trailLength * (15 - step) / 15;
      const farRaw = rawProgress - trailLength * (16 - step) / 15;
      if (nearRaw <= 0) continue;
      const nearProgress = entryFlybyTravel(flyer, nearRaw);
      const farProgress = entryFlybyTravel(flyer, Math.max(0, farRaw));
      const near = entryFlybyPoint(flyer, nearProgress);
      const far = entryFlybyPoint(flyer, farProgress);
      const strength = step / 15;
      ctx.beginPath();
      ctx.moveTo(far.x, far.y);
      ctx.lineTo(near.x, near.y);
      ctx.strokeStyle = 'rgba(127,128,128,' + (edge * strength * strength * .12) + ')';
      ctx.lineWidth = .35 + strength * .85;
      ctx.shadowBlur = 0;
      ctx.stroke();
    }
    const point = entryFlybyPoint(flyer, progress);
    const previous = entryFlybyPoint(flyer, Math.max(0, progress - .006));
    const angle = Math.atan2(point.y - previous.y, point.x - previous.x);
    drawFlybyMosquito(point.x, point.y, angle, edge * .86, flyer.scale,
      .5 + .5 * Math.sin(now * .13 + flyer.seed));
  }
  ctx.restore();
}

function drawInput(now) {
  if (phase === 'sleep' && entryStage === 'flyby') {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    drawEntryFlyby(now);
    return;
  }
  if (phase === 'sleep' && ['buzz-dark', 'buzz', 'await-feeling'].includes(entryStage)) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    return;
  }
  background('#111a2e', '#080d19');
  drawCycleResidue(now);
  const nightElapsed = phase === 'threshold' ? 0 : Math.max(0, now - enteredAt);
  const closing = phase === 'threshold' ? 0 : ease(nightElapsed / 1250);
  const tiltX = finePointerTilt && phase === 'threshold' ? openingTilt.x : 0;
  const tiltY = finePointerTilt && phase === 'threshold' ? openingTilt.y : 0;
  const seamX = width * .67 + tiltX * 18;
  const seamY = height * .52 + tiltY * 11;
  const openness = 1 - closing, seamWidth = 47 * openness + .8;
  const responseRange = Math.max(150, Math.min(width * .18, 270));
  const responseTarget = phase === 'threshold' && pointer.seen && openingTilt.active
    ? ease(1 - Math.abs(pointer.x - seamX) / responseRange)
    : 0;
  doorResponse += (responseTarget - doorResponse) * (reduced ? 1 : responseTarget > doorResponse ? .14 : .075);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.filter = reduced ? 'none' : 'blur(15px)';
  const beamReach = Math.max(155, Math.min(width * .24, 390)) * openness * (1 + doorResponse * .16) + seamWidth;
  const beam = ctx.createLinearGradient(seamX, 0, seamX + beamReach, 0);
  beam.addColorStop(0, 'rgba(255,248,221,' + ((.66 + doorResponse * .25) * openness) + ')');
  beam.addColorStop(.08, 'rgba(255,243,210,' + ((.35 + doorResponse * .18) * openness) + ')');
  beam.addColorStop(.32, 'rgba(242,224,187,' + ((.13 + doorResponse * .085) * openness) + ')');
  beam.addColorStop(.68, 'rgba(220,207,178,' + ((.04 + doorResponse * .032) * openness) + ')');
  beam.addColorStop(1, 'rgba(216,203,176,0)');
  ctx.fillStyle = beam;
  ctx.fillRect(seamX - 4, -24, beamReach + 4, height + 48);
  ctx.restore();
  const halo = ctx.createRadialGradient(seamX + 9, seamY, 0, seamX + 9, seamY, Math.min(width, height) * .58);
  halo.addColorStop(0, 'rgba(249,235,202,' + ((.13 + doorResponse * .075) * openness) + ')');
  halo.addColorStop(.34, 'rgba(232,220,190,' + ((.047 + doorResponse * .032) * openness) + ')');
  halo.addColorStop(1, 'rgba(242,228,194,0)');
  ctx.fillStyle = halo; ctx.fillRect(0, 0, width, height);
  drawDoorMotes(now, seamX, openness, tiltX, tiltY, doorResponse);
  if (!archedDoorVideo || archedDoorVideo.readyState < 2) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.shadowColor = 'rgba(255,246,219,' + ((.42 + doorResponse * .24) * openness) + ')';
    ctx.shadowBlur = reduced ? 0 : 9 + doorResponse * 7;
    line([[seamX, 0], [seamX, height]], 'rgba(250,250,238,' + Math.min(.96, .58 * openness + .1 + doorResponse * .2) + ')', 1.15 + doorResponse * .24);
    ctx.restore();
  }
  for (let index = 0; index < 19; index++) {
    const depth = (index + 1) / 19;
    const layerX = tiltX * (5 + depth * 14);
    const layerY = tiltY * (3 + depth * 9);
    const y = height * (.17 + index * .038) + layerY;
    const amplitude = 2 + (phase === 'threshold' ? 1 : 4);
    const points = [];
    for (let x = 0; x <= width; x += 12) {
      const distance = Math.abs(x - width * .52) / width;
      points.push([x + layerX, y + Math.sin(x * .012 + now * .00072 + index * .52) * amplitude * (1 - distance)]);
    }
    line(points, 'rgba(118,160,186,' + (.045 + index * .004) + ')', .8);
  }
  if (phase === 'sleep' && entryBuzzAt) {
    const soundAge = now - entryBuzzAt;
    if (soundAge >= 0 && soundAge < 5200) {
      const arrival = ease(soundAge / 4200);
      const x = width * (.76 + Math.sin(now * .00115) * .045);
      const y = height * (.49 + Math.cos(now * .00143) * .035);
      const pulse = .5 + .5 * Math.sin(now * .012);
      ctx.beginPath();
      ctx.arc(x, y, 7 + pulse * 7, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(186,208,211,' + (.025 + arrival * .095) + ')';
      ctx.lineWidth = .7;
      ctx.stroke();
    }
  }
  if (phase === 'bite') {
    drawMarks(now);
  }
  drawTrails(now);
  grains();
}
function drawSwatScene(now) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  drawEntryFlyby(now);
  grains();
}

function drawDisorder(now) {
  updateFlashlight(now);
  lightLevel = 0;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  {
    const geometry = beamGeometry(now);
    const px = geometry.x, py = geometry.y;
    updateMosquitoDiscovery(now);
    drawTrails(now);
    const radius = geometry.radius;
    const beam = ctx.createRadialGradient(px, py, 0, px, py, radius);
    beam.addColorStop(0, 'rgba(231,243,231,' + (.34 + focus * .18) + ')');
    beam.addColorStop(.36, 'rgba(169,213,218,.13)');
    beam.addColorStop(1, 'rgba(160,205,224,0)');
    ctx.fillStyle = beam; ctx.fillRect(0, 0, width, height);
    ring(px, py, 77 * (1 - focus * .28), 'rgba(224,239,231,' + (.25 + focus * .16) + ')', 1, -.8, 2.1);
    drawDust(now, geometry);
    const source = mosquitoPosition(now);
    const sx = source.x;
    const sy = source.y;
    const flashlightDistance = Math.hypot(px - sx, py - sy);
    const mosquitoVisibility = clamp(1 - flashlightDistance / geometry.reveal, 0, 1);
    if (foundMosquito && mosquitoVisibility > .08 && now > swatLockedUntil) {
      const previous = mosquitoPosition(now - 24);
      const flightAngle = Math.atan2(sy - previous.y, sx - previous.x);
      const wingBeat = .5 + .5 * Math.sin(now * .105);
      const bodyColor = 'rgba(18,29,35,.94)';
      const wingColor = 'rgba(211,234,234,.42)';
      ctx.save();
      ctx.globalAlpha = .28 + mosquitoVisibility * .72;
      ctx.translate(sx, sy);
      ctx.rotate(flightAngle);
      ctx.lineCap = 'round';
      ctx.fillStyle = wingColor;
      ctx.beginPath();
      ctx.ellipse(-.5, -3.2 - wingBeat * 1.6, 6.4, 1.65, -.38, 0, Math.PI * 2);
      ctx.ellipse(-.5, 3.2 + wingBeat * 1.6, 6.4, 1.65, .38, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = bodyColor;
      ctx.fillStyle = bodyColor;
      ctx.lineWidth = .95;
      ctx.beginPath();
      ctx.moveTo(-8.5, 0);
      ctx.quadraticCurveTo(-5.2, -1.55, -.8, -.9);
      ctx.quadraticCurveTo(1.8, 0, -.8, .9);
      ctx.quadraticCurveTo(-5.2, 1.55, -8.5, 0);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(2.2, 0, 2.15, 0, Math.PI * 2);
      ctx.arc(5.3, -.15, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(6.2, -.35); ctx.lineTo(13.2, -1.6);
      ctx.moveTo(1.2, -1.1); ctx.lineTo(-2.8, -6.4); ctx.lineTo(-7.4, -8.2);
      ctx.moveTo(2.1, -1); ctx.lineTo(2.8, -6.7); ctx.lineTo(6.2, -9.2);
      ctx.moveTo(3.1, -.8); ctx.lineTo(7.2, -5.2); ctx.lineTo(11, -6.1);
      ctx.moveTo(1.2, 1.1); ctx.lineTo(-2.8, 6.4); ctx.lineTo(-7.4, 8.2);
      ctx.moveTo(2.1, 1); ctx.lineTo(2.8, 6.7); ctx.lineTo(6.2, 9.2);
      ctx.moveTo(3.1, .8); ctx.lineTo(7.2, 5.2); ctx.lineTo(11, 6.1);
      ctx.stroke();
      ctx.restore();
    }
  }
  grains();
}
function drawImpact(now) {
  background('#461522', '#070914');
  const t = Math.max(0, now - impactAt);
  const x = width * impactPoint.x, y = height * impactPoint.y;
  const flash = Math.max(0, 1 - t / 360);
  const releaseFlash = Math.max(0, 1 - (now - impactFlashAt) / 520);
  const painBeat = reduced ? 0 : Math.pow(Math.max(0, Math.sin(t * .0085)), 8);
  const strike = ease(Math.min(1, t / 170));
  const recoil = Math.exp(-t / 1700);
  const delta = Math.min(80, now - impactLastFrame);
  impactLastFrame = now;
  const follow = reduced ? 1 : 1 - Math.exp(-delta / 125);
  impactPressure += ((impactPressed ? 1 : 0) - impactPressure) * follow;
  const dragX = impactGesture ? clamp(pointer.x - impactGesture.x, -width * .2, width * .2) : 0;
  const dragY = impactGesture ? clamp(pointer.y - impactGesture.y, -height * .16, height * .16) : 0;
  impactPull.x += (dragX - impactPull.x) * follow;
  impactPull.y += (dragY - impactPull.y) * follow;
  impactRipples = impactRipples.filter(ripple => now - ripple.at < 2400);
  let rebound = 0;
  for (const ripple of impactRipples) {
    const age = now - ripple.at;
    rebound += (reduced ? 0 : Math.sin(age * .012) * Math.exp(-age / 680) * ripple.force * 28);
  }
  const pointerShiftX = pointer.seen ? clamp((pointer.x - x) / width, -.5, .5) * 130 : 0;
  const pointerShiftY = pointer.seen ? clamp((pointer.y - y) / height, -.5, .5) * 90 : 0;
  const split = (12 + recoil * (30 + Math.sin(t * .014) * 8)) * strike * (1 - impactPressure * .85) +
    Math.abs(impactPull.x) * .45 + rebound * .3;
  const lift = impactPull.y * .38;
  ctx.fillStyle = 'rgba(255,242,220,' + clamp(flash * .56 + releaseFlash * .4, 0, .76) + ')';
  ctx.fillRect(0, 0, width, height);
  const bruise = ctx.createRadialGradient(x, y, 0, x, y, Math.min(width, height) * .44);
  bruise.addColorStop(0, 'rgba(229,73,71,' + clamp(.22 + recoil * .2 + impactPressure * .16 + releaseFlash * .24 + painBeat * .08, 0, .82) + ')');
  bruise.addColorStop(.34, 'rgba(117,54,76,.11)');
  bruise.addColorStop(1, 'rgba(17,25,44,0)');
  ctx.fillStyle = bruise;
  ctx.fillRect(0, 0, width, height);
  for (let index = 0; index < 32; index++) {
    const angle = index * Math.PI * 2 / 32 + .12;
    const near = 24 + index % 3 * 13;
    const reach = strike * Math.min(width, height) * (.22 + index % 4 * .04);
    const far = near + reach * (1 + recoil * .26 * Math.sin(t * .011 + index));
    const shear = (index % 2 ? 1 : -1) * split * .26;
    line([[x + Math.cos(angle) * near, y + Math.sin(angle) * near],
      [x + Math.cos(angle) * far + pointerShiftX * recoil + shear,
        y + Math.sin(angle) * far + pointerShiftY * recoil + Math.sin(angle) * lift]],
      index % 5 === 0 ? 'rgba(241,126,111,.44)' : 'rgba(213,222,222,.18)', index % 5 === 0 ? 1.5 : .75);
  }
  for (let index = 0; index < 9; index++) {
    const radius = Math.max(2, (26 + index * 25) * strike * (1 - impactPressure * .38) + rebound + Math.sin(t * .004 + index * .8) * (2 + recoil * 6));
    const alpha = .64 - index * .052;
    ctx.beginPath();
    ctx.arc(x - split - pointerShiftX * .18, y - pointerShiftY * .12 - lift, radius, Math.PI * .37, Math.PI * 1.63);
    ctx.strokeStyle = 'rgba(234,112,105,' + alpha + ')';
    ctx.lineWidth = index === 0 ? 2.3 : 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + split + pointerShiftX * .18, y + pointerShiftY * .12 + lift, radius, -Math.PI * .63, Math.PI * .63);
    ctx.strokeStyle = 'rgba(209,225,225,' + (alpha * .58) + ')';
    ctx.lineWidth = index === 0 ? 1.8 : .9;
    ctx.stroke();
  }
  const corePulse = 7 + recoil * 7 + releaseFlash * 13 + painBeat * 3;
  ctx.fillStyle = 'rgba(244,96,87,' + clamp(.34 + recoil * .22 + releaseFlash * .28, 0, .82) + ')';
  ctx.beginPath(); ctx.arc(x - split, y - lift, corePulse, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(234,236,226,' + clamp(.18 + releaseFlash * .34, 0, .68) + ')';
  ctx.beginPath(); ctx.arc(x + split, y + lift, corePulse * .72, 0, Math.PI * 2); ctx.fill();
  const wound = [];
  for (let index = 0; index <= 22; index++) {
    const ratio = index / 22;
    const wobble = Math.sin(index * 2.7 + t * .018) * (2 + recoil * 5 + releaseFlash * 4);
    wound.push([x - split + ratio * split * 2, y + (ratio - .5) * lift * 2 + wobble]);
  }
  line(wound, 'rgba(255,210,185,' + clamp(.36 + releaseFlash * .34, 0, .74) + ')', 1.35 + releaseFlash * 1.1);
  const echo = (t % 1250) / 1250;
  ring(x, y, 28 + echo * Math.min(width, height) * .25,
    'rgba(246,229,209,' + ((1 - echo) * .2) + ')', 1.2);
  line([[x - width * .35, y], [x - split, y + split * .24 - lift],
    [x + split, y - split * .24 + lift], [x + width * .35, y]],
    'rgba(251,237,218,.62)', 1.6);
  for (const ripple of impactRipples) {
    const age = (now - ripple.at) / 2400;
    ring(x, y, 20 + ease(age) * Math.min(width, height) * .55,
      'rgba(235,149,127,' + Math.pow(1 - age, 2) * .62 * ripple.force + ')', 1.6);
  }
  if (impactGesture) {
    const tetherAlpha = .18 + impactPressure * .3;
    line([[x - split, y - lift], [pointer.x, pointer.y], [x + split, y + lift]],
      'rgba(239,187,161,' + tetherAlpha + ')', .85);
    ring(pointer.x, pointer.y, 9 + impactPressure * 7, 'rgba(248,215,188,.65)', 1);
  }
  grains();
  const settled = !impactPressed && now - impactLastActionAt > 2100;
  if (!transitioning && ((t > 5200 && impactProgress >= 1 && settled) ||
    (t > 20000 && settled) || (t > 30000 && !impactPressed))) passage(3);
}

function drawFeedbackNetwork(now) {
  const nodes = marks.slice(-9).map(mark => ({ x: mark.x * width, y: mark.y * height, age: mark.age }));
  if (nodes.length < 2) return;
  for (let a = 0; a < nodes.length; a++) {
    for (let b = a + 1; b < nodes.length; b++) {
      const first = nodes[a], second = nodes[b];
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      if (distance > Math.min(width, height) * .52) continue;
      const pulse = .5 + Math.sin(now * .003 + a * 1.7 + b) * .5;
      const alpha = (.025 + itchEnergy * .065) * (1 - distance / (Math.min(width, height) * .58)) * (.6 + pulse * .4);
      line([[first.x, first.y], [second.x, second.y]], 'rgba(222,91,91,' + alpha + ')', .65);
    }
  }
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    const pulse = 6 + itchEnergy * 8 + Math.sin(now * .004 + index) * 2;
    ring(node.x, node.y, pulse, 'rgba(230,106,102,' + (.08 + itchEnergy * .12) + ')', .8);
  }
}
function drawDespair(now) {
  background('#0c1726', '#1a1b2d');
  const reboundTarget = now >= itchReboundAt ? Math.min(1, .28 + scratchCount * .22) : .06;
  itchEnergy += (reboundTarget - itchEnergy) * (reduced ? 1 : .065);
  const twitch = Math.sin(now * (.006 + itchEnergy * .01)) * itchEnergy;
  const heat = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, Math.min(width, height) * .46);
  heat.addColorStop(0, 'rgba(198,67,69,' + (.035 + itchEnergy * .09) + ')');
  heat.addColorStop(1, 'rgba(198,67,69,0)');
  ctx.fillStyle = heat;
  ctx.fillRect(0, 0, width, height);
  const cx = width > 800 ? width * .66 : width * .54;
  const cy = width > 800 ? height * .53 : height * .59;
  const radius = Math.min(width, height) * (width > 800 ? .33 : .31) * (1 + twitch * .025);
  for (let index = 0; index < 60; index++) {
    const angle = index * Math.PI * 2 / 60 - Math.PI / 2;
    const outer = radius + (index % 5 === 0 ? 10 : 5) + Math.sin(now * .009 + index * 1.7) * itchEnergy * 8;
    line([[cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius],
      [cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer]],
      'rgba(187,204,212,' + (index % 5 === 0 ? .38 : .17) + ')', index % 5 === 0 ? 1.3 : .7);
  }
  ring(cx, cy, radius * .82, 'rgba(167,193,205,.18)', 1);
  ring(cx, cy, radius * .53, 'rgba(167,193,205,.12)', 1);
  const progress = scratchCount / 3;
  ring(cx, cy, radius * .91, 'rgba(223,109,105,.67)', 2, -Math.PI / 2,
    -Math.PI / 2 + Math.PI * 2 * (progress + .03));
  for (let index = 0; index < 2 + scratchCount * 2; index++) {
    const angle = -Math.PI / 2 + index * .9 + Math.sin(now * .001 + index) * .06;
    const x = cx + Math.cos(angle) * radius * (.31 + index % 3 * .12);
    const y = cy + Math.sin(angle) * radius * (.31 + index % 3 * .12);
    ring(x, y, 11 + Math.sin(now * .003 + index) * 3, 'rgba(228,113,107,.26)', 1);
  }
  const baseline = height * .84;
  const points = [];
  for (let x = 0; x <= width; x += 5) {
    let y = baseline + Math.sin(x * (.018 + itchEnergy * .004) + now * (.0012 + itchEnergy * .0018)) * (2 + itchEnergy * 9);
    for (let index = 0; index < scratchCount; index++) {
      const center = width * (.25 + index * .23);
      const distance = (x - center) / 22;
      y -= (18 + index * 11) * Math.exp(-distance * distance);
    }
    points.push([x, y]);
  }
  line(points, 'rgba(188,214,220,.6)', 1.1);
  drawFeedbackNetwork(now);
  for (let index = 0; index < 4; index++) {
    const bandY = height * (.18 + index * .17) + Math.sin(now * .002 + index) * 4;
    line([[0, bandY], [width, bandY + Math.sin(index * 2.1) * 11]],
      'rgba(203,74,76,' + (.018 + itchEnergy * .022) + ')', 1 + itchEnergy * .6);
  }
  drawTrails(now);
  drawMarks(now);
  drawScratches(now);
  echoes = echoes.filter(echo => now - echo.at < 2200);
  echoes.forEach(echo => {
    const age = (now - echo.at) / 2200;
    ring(echo.x * width, echo.y * height, 15 + age * 110,
      'rgba(222,108,104,' + ((1 - age) * .25) + ')', 1);
  });
  if (scratchCount >= 1 && !despairReleased && !transitioning &&
      now - Math.max(despairLastActionAt, itchReboundAt) > (reduced ? 150 : 6500)) {
    despairReleased = true;
    caption('#threshold-caption', 'You stopped scratching. The itch remains, but the reaction is no longer being urged on.');
    instruction.textContent = 'Stopping does not make it vanish. Let the reaction fade on its own.';
    reflect('Stillness', 'Let the sensation pass without carrying it into another round.', 0);
    storyLater(() => {
      if (scene === 3 && despairReleased && !transitioning) passage(4);
    }, reduced ? 140 : 2400);
  }
  grains();
}
function drawMorning(now) {
  window.SunriseScene.render(ctx, width, height, now);
}

function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  window.ExperienceReplay?.tick(now);
  now=storyNow(now);
  if (now - lastFrame < (reduced ? 80 : 28)) return;
  lastFrame = now;
  syncMosquitoBuzz(now);
  // Opaque scene owners render their own frame. Keep the story/audio clocks
  // alive without repainting the old canvas underneath them.
  const covered = body.classList.contains('is-door-stage') ||
    body.classList.contains('is-switch-film') || body.classList.contains('is-model-stage') ||
    (waterStage?.classList.contains('is-active') && !waterStage.classList.contains('is-leaving'));
  if (covered) {
    if (!worldCovered) ctx.clearRect(0, 0, width, height);
    worldCovered = true;
    return;
  }
  worldCovered = false;
  updateOpeningTilt(now);
  ctx.clearRect(0, 0, width, height);
  if (scene === 0) drawInput(now);
  else if (scene === 1 && phase === 'search') drawDisorder(now);
  else if (scene === 1) drawSwatScene(now);
  else if (scene === 2) drawImpact(now);
  else if (scene === 3) drawDespair(now);
  else drawMorning(now);
}

addEventListener('resize', resize);
document.documentElement.addEventListener('pointerleave', releaseOpeningTilt);
addEventListener('blur', () => {
  windowActive = false;
  resetOpeningTilt();
  releaseImpactPress(true);
  huntGesture = null; dragging = false;
  cursor.classList.remove('down');
  body.classList.remove('is-focusing');
  stopMosquitoBuzz(.06);
});
addEventListener('focus', () => {
  windowActive = true;
  buzzQuietUntil = storyNow() + 500;
  buzzPhrase.next = buzzQuietUntil;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resetOpeningTilt();
    stopMosquitoBuzz(.06);
  }
  else {
    buzzQuietUntil = storyNow() + 500;
    buzzPhrase.next = buzzQuietUntil;
  }
});
resize();
setPhase('threshold');
reflect('A small stimulus', 'Almost too small to feel, yet enough to change the system.', 0);
instruction.textContent = '';
requestAnimationFrame(frame);

// These entries use the same scene transitions as the uninterrupted story.
// A fresh jump invalidates pending films and callbacks before entering anew.
const experienceChapters = [
  {id:'opening',label:'The story door',group:'The beginning',kind:'opening'},
  {id:'birth',label:'Water · A mosquito is born',group:'The beginning',kind:'water'},
  {id:'flight',label:'The mosquito takes flight',group:'The beginning',kind:'flight'},
  {id:'origin',label:'ORIGIN',group:'Cloud tunnel',kind:'cloud',progress:.078},
  {id:'perception',label:'PERCEPTION',group:'Cloud tunnel',kind:'cloud',progress:.194},
  {id:'feeding',label:'FEEDING',group:'Cloud tunnel',kind:'cloud',progress:.310},
  {id:'transmission',label:'TRANSMISSION',group:'Cloud tunnel',kind:'cloud',progress:.426},
  {id:'coexistence',label:'COEXISTENCE',group:'Cloud tunnel',kind:'cloud',progress:.542},
  {id:'searching',label:'We are still searching…',group:'Cloud tunnel',kind:'cloud',progress:.70},
  {id:'racket',label:'Electric mosquito swatter',group:'Night interactions',kind:'cloud',progress:.93},
  {id:'hunt',label:'Mosquito swatting',group:'Night interactions',kind:'hunt'},
  {id:'question',label:'Why are you striking me?',group:'Night interactions',kind:'question'},
  {id:'flyby',label:'Mosquito silhouettes',group:'Night interactions',kind:'flyby'},
  {id:'here',label:'I’m here · Light switch',group:'Night interactions',kind:'here'},
  {id:'film',label:'Lights-on film',group:'Night interactions',kind:'film'},
  {id:'drop',label:'The ball hits the water',group:'The ball journey',kind:'maze',entry:'drop'},
  {id:'water',label:'The ball moves over water',group:'The ball journey',kind:'maze',entry:'water'},
  {id:'tail',label:'Ripples become falling balls',group:'The ball journey',kind:'maze',entry:'tail'},
  {id:'cubes',label:'Balls become cubes',group:'The ball journey',kind:'maze',entry:'cubes'},
  {id:'slabs',label:'Stone slabs rise one by one',group:'The ball journey',kind:'maze',entry:'slabs'},
  {id:'particles',label:'Particle film',group:'The ball journey',kind:'maze',entry:'particles'},
  {id:'ending',label:'The final image',group:'The ball journey',kind:'maze',entry:'ending'}
];
let pendingChapter = null;
function currentExperienceChapter() {
  if (pendingChapter) return pendingChapter;
  const maze = window.mazeScene?.getState();
  if (maze?.active) {
    const journeyPhase = maze.journey?.phase;
    if (maze.endingComplete || journeyPhase === 'ending') return 'ending';
    if (['transition','transition3','loading3','film3'].includes(journeyPhase)) return 'particles';
    if (maze.mode === 'arrival') return 'drop';
    if (maze.surfaceMode === 'slabs') return 'slabs';
    if (maze.surfaceMode === 'water') return maze.cubeBlend > 0 ? 'cubes' : maze.tailBlend > 0 ? 'tail' : 'water';
    return 'particles';
  }
  if (body.classList.contains('is-switch-film')) return 'film';
  const water = window.waterScene?.getState();
  if (water?.active && !['hunt','idle','leaving'].includes(water.phase)) {
    if (water.phase === 'question') return 'question';
    if (water.phase === 'ripples') return 'birth';
    if (['emerging','flying'].includes(water.phase)) return 'flight';
    const p = water.cloudProgress;
    if (p >= .795) return 'racket';
    if (p >= .60) return 'searching';
    const chapter = Math.max(0,Math.min(4,Math.floor((p-.02)/(.58/5))));
    return ['origin','perception','feeding','transmission','coexistence'][chapter];
  }
  if (scene === 1) return phase === 'search' ? 'hunt' : phase === 'swat-flight' ? 'flyby' : 'here';
  return 'opening';
}
function cancelChapterGesture() {
  huntGesture = null; gardenGesture = null; impactGesture = null; impactPressed = false;
  dragging = false; pointerSpeed = 0; focus = 0;
  body.classList.remove('is-focusing'); cursor.classList.remove('down');
  window.SunriseScene?.cancelInput();
}
async function jumpExperienceChapter(id) {
  if(window.ExperienceReplay?.isLocked())return false;
  const chapter = experienceChapters.find(item => item.id === id);
  if (!chapter) throw new Error('Chapter not found');
  const run = ++chapterJumpToken;
  pendingChapter = id;
  ensureAudio();
  if (audio?.state === 'suspended') audio.resume().catch(() => {});
  cancelChapterGesture();
  restart(true);
  body.classList.remove('is-covering','is-rising-ink','is-jolting','is-paining');
  openingCover?.classList.add('is-leaving');
  clearTimeout(reflectionTimer); reflection.classList.remove('is-visible');
  try {
    if (chapter.kind === 'opening') {
      archedDoor?.setAttribute('aria-hidden','false');
    } else {
      body.classList.remove('is-door-stage'); archedDoor?.setAttribute('aria-hidden','true');
      if (['water','flight','cloud','hunt','question'].includes(chapter.kind)) {
        const music = !['hunt','question'].includes(chapter.kind);
        if (music) window.EntryMusic?.unlock();
        beginDoorWater(archedDoorToken,{music});
        if (chapter.kind !== 'water') window.waterScene.jumpTo({kind:chapter.kind,progress:chapter.progress});
        if (chapter.kind === 'hunt') setScene(1,{hunt:true});
        if (chapter.kind === 'question') setPhase('question');
      } else if (['flyby','here'].includes(chapter.kind)) {
        setScene(1);
        if (chapter.kind === 'here') {clearTimeout(swatPromptTimer);armSwatScene();}
      } else if (chapter.kind === 'film') {
        startSwitchFilm();clearTimeout(switchFilmTimer);playSwitchFilmAfterBlank(switchFilmToken);
      } else if (chapter.kind === 'maze') {
        startSwitchFilm();
        await finishSwitchFilm(switchFilmToken,{entry:chapter.entry,progress:chapter.progress});
        if (run !== chapterJumpToken) return id;
        if (window.mazeScene.getState().error) throw new Error('This chapter could not load. Please try again.');
      }
    }
    return id;
  } finally {
    if (run === chapterJumpToken) {
      pendingChapter = null;
      dispatchEvent(new CustomEvent('experiencechapterchange',{detail:{id:currentExperienceChapter()}}));
    }
  }
}
window.ExperienceChapters = {list:experienceChapters,current:currentExperienceChapter,jump:jumpExperienceChapter,
  cancelGesture:cancelChapterGesture,getState:()=>({id:currentExperienceChapter(),pending:pendingChapter,scene,phase,transitioning})};

window.ExperienceReplay?.configure({
  read:()=>({scene,phase,transitioning,ending:window.mazeScene?.isEnding?.()===true,
    canSwat:storyNow()>=swatLockedUntil,switchReady:!!lightSwitch&&!lightSwitch.disabled}),
  restart(){
    restart(true);body.classList.remove('is-covering','is-rising-ink');archedDoor?.setAttribute('aria-hidden','false');
    // Let the cached opening frame settle while the existing blackout is up.
    if(!archedDoorVideo||(!archedDoorVideo.seeking&&archedDoorVideo.readyState>=2))return;
    return new Promise(resolve=>{
      let timer;
      const ready=()=>{
        if(archedDoorVideo.seeking||archedDoorVideo.readyState<2)return;
        finish();
      };
      const finish=()=>{clearTimeout(timer);for(const event of ['seeked','loadeddata','canplay'])archedDoorVideo.removeEventListener(event,ready);resolve();};
      for(const event of ['seeked','loadeddata','canplay'])archedDoorVideo.addEventListener(event,ready);
      timer=setTimeout(finish,1500);ready();
    });
  },
  freeze:()=>window.mazeScene?.freeze?.(),
  lightsOff(){ensureAudio();playLightSwitchOff();},
  openDoor(){ensureAudio();enterNight();},switchLight:activateSwatLight,
  aim(now){
    const target=mosquitoPosition(now),oldX=pointer.x,oldY=pointer.y;
    pointer.seen=true;
    pointer.x+=(target.x+Math.sin(now*.0017)*24-pointer.x)*.15;
    pointer.y+=(target.y+Math.cos(now*.0013)*19-pointer.y)*.15;
    scanDistance+=Math.hypot(pointer.x-oldX,pointer.y-oldY);
    addTrail(pointer.x,pointer.y,now);
  },
  swat(hit){
    const now=storyNow();
    if(transitioning||scene!==1||phase!=='search'||now<swatLockedUntil)return null;
    if(!hit){const target=mosquitoPosition(now);return tryMosquitoHit(target.x<width/2?width-24:24,target.y<height/2?height-24:24);}
    // Aim through the original discovery, light and hit checks on the chosen
    // attempt. Earlier attempts still use the original miss and flee behavior.
    pointer.seen=false;mosquitoFlee={x:0,y:0,at:0};
    let target=mosquitoPosition(now);flashlight.x=target.x;flashlight.y=target.y;flashlight.vx=flashlight.vy=0;
    updateMosquitoDiscovery(now);
    target=mosquitoPosition(storyNow());flashlight.x=target.x;flashlight.y=target.y;
    if(!foundMosquito||!targetInLight(target))return null;
    return tryMosquitoHit(target.x,target.y);
  }
});
