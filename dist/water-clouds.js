// Soft blue-white cloud banks projected along a forward-moving corridor.
// Cached painted sprites keep the atmospheric passage light on mobile devices.
(() => {
  const clamp = v => Math.max(0, Math.min(1, v));
  const ease = v => { v = clamp(v); return v * v * (3 - 2 * v); };
  const TAU = Math.PI * 2;
  const noise = n => {const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x);};
  function cloud(seed, phase) {
    const c = document.createElement('canvas'); c.width = 400; c.height = 320;
    const x = c.getContext('2d');
    // Broad soft silhouette, with lit rounded lobes and restrained blue shadows.
    const outline = [[90,160,53],[145,109,55],[210,92,59],[273,114,59],
      [313,173,54],[264,222,58],[193,229,58],[130,211,54],[204,164,76]];
    const puffs = outline.map(([px,py,r],i)=>({
      x:px+(noise(seed+i*4)-.5)*16,y:py+(noise(seed+i*4+1)-.5)*12,
      r:r+Math.sin(phase+i*.7)*.8
    }));
    x.filter = 'blur(5px)';
    x.fillStyle = '#edf7fa';
    for (const p of puffs) {
      x.beginPath(); x.arc(p.x, p.y, p.r, 0, TAU); x.fill();
    }
    x.filter = 'none';
    x.globalCompositeOperation = 'source-atop';
    const body = x.createLinearGradient(30, 20, 320, 310);
    body.addColorStop(0, '#f7fafc'); body.addColorStop(.48, '#dfebf5'); body.addColorStop(1, '#97bcda');
    x.fillStyle = body; x.fillRect(0, 0, 400, 320);
    // Shade the joined cloud mass softly, without separate glossy bubble rims.
    for (let i=0;i<puffs.length;i++) {
      const p=puffs[i], dx=Math.sin(phase+i*1.1)*5,dy=Math.cos(phase+i*.8)*4;
      const g = x.createRadialGradient(p.x+dx, p.y+dy, 0, p.x+dx, p.y+dy, p.r * 1.25);
      g.addColorStop(0, i%3 ? 'rgba(255,255,252,.34)' : 'rgba(103,151,189,.21)');
      g.addColorStop(1, 'rgba(195,218,233,0)');
      x.fillStyle = g; x.fillRect(0, 0, 400, 320);
    }
    // Fine paper-like grain, clipped to the cloud instead of covering the sky.
    x.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 21000; i++) {
      const px=noise(i+seed)*400+Math.sin(phase+i*.03)*.6;
      const py=noise(i*3+seed)*320+Math.cos(phase+i*.02)*.6;
      x.fillStyle = i % 2 ? 'rgba(87,137,171,.11)' : 'rgba(255,255,255,.17)';
      x.fillRect(px,py,.85+noise(i*5)*.8,.85+noise(i*7)*.7);
    }
    return c;
  }
  window.WaterCloudTunnel = class {
    constructor(canvas, reduced) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.reduced = reduced;
      this.exitFadeStart = .74; this.exitFadeEnd = .795;
      this.entryCanvas = document.createElement('canvas'); this.entryCtx = this.entryCanvas.getContext('2d');
      // A closed animation loop in local cloud coordinates, not a screen filter.
      this.sprites = Array.from({length: 6}, () => Array(6));
      // Spread the unchanged cloud artwork across idle slices instead of
      // blocking the first door frame with all 36 painted sprites at once.
      const pending = Array.from({length:36},(_,n)=>[Math.floor(n/6),n%6]);
      const schedule = callback => typeof requestIdleCallback === 'function'
        ? requestIdleCallback(callback,{timeout:250}) : setTimeout(callback,16);
      const prepareNext = () => {
        const item = pending.shift();
        if (!item) return;
        const [i,f] = item;
        this.spriteFrame(i,f);
        if (pending.length) schedule(prepareNext);
      };
      schedule(prepareNext);
      this.working=this.sprites.map(()=>{const c=document.createElement('canvas');c.width=400;c.height=320;return c;});
      this.layers = Array.from({length: 9}, (_, i) => ({z: .75 + i * .47, turn: noise(i + 10) * TAU, seed: i * 23}));
    }
    spriteFrame(i,f) {
      return this.sprites[i][f] ||= cloud(i*79+11,f/6*TAU);
    }
    course(progress, motion = {}) {
      const unit = Math.min(innerWidth, innerHeight);
      const distance = motion.distance || 0, steering = motion.steering || {x: 0, y: 0};
      const drift = this.reduced ? .25 : 1;
      return {progress, distance,
        x: innerWidth * .5 + (Math.sin(distance * .35) * .006 - steering.x * .006) * unit * drift,
        y: innerHeight * .44 + (Math.sin(distance * .4) * .004 - steering.y * .004) * unit * drift};
    }
    exitVisibility(progress) {
      return 1 - ease((progress - this.exitFadeStart) / (this.exitFadeEnd - this.exitFadeStart));
    }
    destination(progress, motion = {}) {
      const unit = Math.min(innerWidth, innerHeight), p = clamp(progress);
      const whiteout = ease((p - .55) / .12);
      const meshProgress = clamp((p - .8) / .2);
      const meshSpacing = unit * .0048 * (1 + 4 * Math.pow(.78 + .22 * meshProgress, 3)) * (1 + 3 * ease((p - .9) / .1));
      const route = this.course(p, motion);
      const radius = unit * (.075 + whiteout * whiteout * 2.5);
      const ledRadius = Math.max(2.5, Math.min(5, unit * .007));
      const apertureX = route.x + unit * .024, apertureY = route.y - unit * .022;
      const skyX = innerWidth * .5 + Math.min(innerWidth * .075, unit * .115);
      const skyY = innerHeight * .466 - Math.max(23, unit * .072);
      return {...route, radius, ledRadius,
        ledX: apertureX + (skyX - apertureX) * whiteout,
        ledY: apertureY + (skyY - apertureY) * whiteout,
        whiteout, lampOpacity: this.exitVisibility(p),
        meshOpacity: ease(meshProgress),
        meshBlur: this.reduced ? 0 : Math.min(8, meshSpacing * .26) * (1 - ease((p - .82) / .15)),
        meshSpacing};
    }
    drawRacket(d, ctx) {
      if (d.meshOpacity <= 0) return;
      // Preserve the woven diamond pattern as the racket comes into focus.
      ctx.save();
      if (d.meshBlur > 0) ctx.filter = `blur(${d.meshBlur.toFixed(2)}px)`;
      ctx.translate(d.x, d.y); ctx.rotate(-.035); ctx.scale(.72, 1); ctx.rotate(Math.PI / 4);
      ctx.globalAlpha *= d.meshOpacity * .78;
      const extent = Math.max(innerWidth, innerHeight) * 1.25;
      const spacing = Math.max(2.5, d.meshSpacing), count = Math.ceil(extent / spacing);
      const grid = new Path2D();
      for (let i = -count; i <= count; i++) {
        const offset = i * spacing;
        grid.moveTo(offset, -extent); grid.lineTo(offset, extent);
        grid.moveTo(-extent, offset); grid.lineTo(extent, offset);
      }
      ctx.strokeStyle = '#68777f'; ctx.lineWidth = .55 + Math.min(1.2, spacing / 110); ctx.stroke(grid);
      ctx.translate(spacing * .14, spacing * .14); ctx.globalAlpha *= .22;
      ctx.strokeStyle = '#adc0c8'; ctx.lineWidth = .6; ctx.stroke(grid);
      ctx.restore();
    }
    drawLamp(d, arrival, motion, ctx) {
      if (d.lampOpacity <= 0) return;
      const wave = (Math.sin((motion.time || 0) * TAU * 1.15) + 1) / 2;
      const brightness = .38 + .52 * ease((wave - .25) / .45);
      ctx.save();
      ctx.globalAlpha = ease((arrival - .8) / .2) * d.lampOpacity * brightness;
      ctx.beginPath(); ctx.arc(d.ledX, d.ledY, d.ledRadius, 0, TAU);
      ctx.fillStyle = '#b92232'; ctx.fill();
      ctx.restore();
    }
    drawSpeedLines(route, arrival, motion, ctx) {
      if (this.reduced) return;
      const visibility = ease((arrival - .45) / .55) * (1 - route.whiteout);
      if (visibility <= 0) return;
      const unit = Math.min(innerWidth, innerHeight);
      const speed = Math.min(1, Math.abs(motion.speed || 0));
      const direction = (motion.speed || 0) < -.01 ? -1 : 1;
      ctx.save(); ctx.globalAlpha = 1; ctx.lineCap = 'round';
      for (let i = 0; i < 20; i++) {
        const phase = ((motion.time || 0) * .08 + route.distance * 1.4 + noise(i * 7 + 3)) % 1;
        const angle = i / 20 * TAU + (noise(i * 13 + 8) - .5) * .19 + route.distance * .035;
        const radius = unit * (.23 + phase * .87);
        const length = unit * (.018 + speed * .14) * (.55 + noise(i * 5 + 2) * .7);
        const tail = radius - length * direction;
        const x = route.x + Math.cos(angle) * radius * 1.3, y = route.y + Math.sin(angle) * radius;
        const tx = route.x + Math.cos(angle) * tail * 1.3, ty = route.y + Math.sin(angle) * tail;
        const opacity = visibility * (.018 + speed * .07) * Math.sin(phase * Math.PI);
        const ink = ctx.createLinearGradient(tx, ty, x, y);
        ink.addColorStop(0, 'rgba(75,119,146,0)');
        ink.addColorStop(.7, `rgba(75,119,146,${opacity})`);
        ink.addColorStop(1, `rgba(220,240,249,${opacity * .9})`);
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(x, y);
        ctx.strokeStyle = ink; ctx.lineWidth = .6 + noise(i * 3) * .7; ctx.stroke();
      }
      ctx.restore();
    }
    render(progress, arrival = 1, motion = {}) {
      const w = innerWidth, h = innerHeight, unit = Math.min(w, h);
      const arrive = clamp(arrival);
      const destination = this.destination(progress, motion);
      if (destination.whiteout === 1) {
        const ctx = this.ctx;
        ctx.save(); ctx.globalAlpha = 1;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        this.drawLamp(destination, arrive, motion, ctx);
        this.drawRacket(destination, ctx);
        ctx.restore();
        return;
      }
      const blend = arrive < 1;
      const ctx = blend ? this.entryCtx : this.ctx;
      if (blend) {
        if (this.entryCanvas.width !== this.canvas.width || this.entryCanvas.height !== this.canvas.height) {
          this.entryCanvas.width = this.canvas.width; this.entryCanvas.height = this.canvas.height;
        }
        ctx.setTransform(this.canvas.width / w, 0, 0, this.canvas.height / h, 0, 0);
        ctx.clearRect(0, 0, w, h);
      }
      const {x: cx, y: cy, distance, radius: exitRadius, whiteout} = destination;
      ctx.save(); ctx.globalAlpha = 1;
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#97bedc'); sky.addColorStop(.5, '#b6d6eb'); sky.addColorStop(1, '#d4e7f4');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
      // Let the light from the exit bleed into the blue around it.
      ctx.globalAlpha = whiteout;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-.08); ctx.scale(1, .83);
      const glowSize = exitRadius * 1.7;
      const glow = ctx.createRadialGradient(0, 0, exitRadius * .72, 0, 0, glowSize);
      glow.addColorStop(0, '#fff');
      glow.addColorStop(.53, 'rgba(255,255,255,.92)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = ease((arrive - .8) / .2);
      ctx.fillStyle = glow; ctx.fillRect(-glowSize, -glowSize, glowSize * 2, glowSize * 2);
      ctx.restore();
      // Paint the distant light behind the moving cloud banks.
      this.drawLamp(destination, arrive, motion, ctx);
      const time=motion.time||0;
      const travel = distance * 1.65 + time * (this.reduced ? .012 : .045);
      const lens = 1;
      // Blend cached internal states before drawing instances. Interpolating
      // premultiplied pixels avoids bright/dark pulses at cloud boundaries.
      const animated=this.sprites.map((frames,i)=>{
        const t=((time/72+i*.17)%1)*frames.length,f=Math.floor(t),a=t-f;
        const c=this.working[i].getContext('2d');c.clearRect(0,0,400,320);c.globalCompositeOperation='source-over';
        c.globalAlpha=1-a;c.drawImage(this.spriteFrame(i,f),0,0);c.globalCompositeOperation='lighter';
        c.globalAlpha=a;c.drawImage(this.spriteFrame(i,(f+1)%frames.length),0,0);
        c.globalAlpha=1;c.globalCompositeOperation='source-over';
        return this.working[i];
      });
      const layers = this.layers.map(layer => {
        const offset = layer.z - travel, cell = Math.floor(offset / 4.23);
        return {...layer, seed: layer.seed - cell * 31,
          turn: layer.turn + noise(cell + layer.seed) * .45,
          depth: ((offset % 4.23 + 4.23) % 4.23) + .32};
      }).sort((a,b) => b.depth-a.depth);
      const depart = 1 - whiteout;
      for (const layer of layers) {
        const scale = .8 / layer.depth * lens;
        // Cloud banks enter around the edges during the same upward camera move,
        // then pass on both sides as wheel-controlled depth brings them closer.
        const radius = unit * .7 * scale * (1 + (1 - arrive) * 1.8);
        const size = unit * .7 * scale;
        const nearFade = ease((layer.depth - .32) / .36);
        const farFade = 1-ease((layer.depth-3.8)/.75);
        ctx.globalAlpha = depart * nearFade * farFade;
        for (let j = 0; j < 10; j++) {
          const theta = j / 10 * TAU + layer.turn;
          const jitter = .9 + noise(j + layer.seed) * .25;
          const bend = this.reduced ? 0 : Math.sin(distance * .35 + layer.depth * .8) * unit * .004;
          const parallax = 1 / Math.max(1, layer.depth);
          const px = cx + bend + Math.cos(theta) * radius * jitter * 1.35 - (motion.steering?.x || 0) * unit * .022 * parallax;
          const py = cy + Math.sin(theta) * radius * jitter - (motion.steering?.y || 0) * unit * .016 * parallax;
          const width = size * (1.2 + noise(j * 3 + layer.seed) * .3);
          const bound = Math.hypot(width, size) * .5;
          if (px + bound < 0 || px - bound > w || py + bound < 0 || py - bound > h) continue;
          ctx.save(); ctx.translate(px, py); ctx.rotate(theta + Math.PI / 2);
          const breath=1+Math.sin(time*.09+j+layer.seed)*.003;
          ctx.scale(breath,1/breath);
          ctx.drawImage(animated[((j + layer.seed) % 6 + 6) % 6], -width / 2, -size / 2, width, size);
          ctx.restore();
        }
      }
      this.drawSpeedLines(destination, arrive, motion, ctx);
      ctx.restore();
      if (blend) {
        this.ctx.save(); this.ctx.globalAlpha = arrive;
        this.ctx.drawImage(this.entryCanvas, 0, 0, w, h); this.ctx.restore();
      }
    }
    drawImpact(age, motion) {
      const darkness = ease(age / (this.reduced ? .2 : .46));
      if (darkness < 1) this.render(1, 1, motion);
      const ctx = this.ctx; ctx.save(); ctx.globalAlpha = darkness;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, innerWidth, innerHeight); ctx.restore();
    }
  };
})();
