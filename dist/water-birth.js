// Projected 3D water: X/Z are the surface, Y is height. Scrolling never scrubs flight.
(() => {
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };
  const mix = (a, b, t) => a + (b - a) * t;
  const TAU = Math.PI * 2;
  window.WaterBirthWorld = class {
    constructor(canvas, reduced) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.reduced = reduced;
      this.tunnelStart = .3; this.tunnelEnd = 3.8; this.journeyEnd = 5.52;
      const charcoal = document.createElement('canvas'); charcoal.width = charcoal.height = 64;
      const grain = charcoal.getContext('2d'), pixels = grain.createImageData(64, 64);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const n = (Math.sin(i * 12.9898) * 43758.5453) % 1;
        pixels.data[i] = 198; pixels.data[i + 1] = 211; pixels.data[i + 2] = 217;
        pixels.data[i + 3] = Math.round(Math.abs(n) * 64);
      }
      grain.putImageData(pixels, 0, 0); this.charcoalPattern = this.ctx.createPattern(charcoal, 'repeat');
      this.reset();
    }
    reset() {
      this.ripples = []; this.drops = []; this.birth = null;
      this.progress = 0; this.journey = 0; this.target = 0; this.last = 0; this.time = 0;
      this.flightAt = null; this.flightHeight = 0; this.followHeight = 0;
      this.chaseAt = null; this.chaseAge = 0; this.emergence = 0;
      this.speed = 0; this.journeyVelocity = 0; this.steering = {x: 0, y: 0}; this.aim = {x: 0, y: 0};
      this.resize();
    }
    resize() {
      this.frameCamera = null;
      this.w = innerWidth; this.h = innerHeight; this.unit = Math.min(this.w, this.h);
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const width=Math.round(this.w*dpr),height=Math.round(this.h*dpr);
      if(this.canvas.width!==width||this.canvas.height!==height){this.canvas.width=width;this.canvas.height=height;}
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.focal = Math.max(this.w, this.h) * 1.8;
    }
    camera() {
      const orbit = smooth((this.progress - .12) / .88);
      return { angle: mix(Math.asin(.64), .055, orbit), focus: smooth(this.progress / .48),
        y: this.h * .5 + this.unit * .07 * orbit, zoom: mix(1, 1.65, smooth(this.progress)) };
    }
    project(x, y, z) {
      const c = this.frameCamera || this.camera();
      x = (x - (this.birth?.x || 0) * c.focus) * this.unit;
      z = (z - (this.birth?.z || 0) * c.focus) * this.unit;
      y = y * this.unit - this.followHeight * this.unit;
      const sine = c.sine ?? Math.sin(c.angle), cosine = c.cosine ?? Math.cos(c.angle);
      const depth = z * cosine + y * sine;
      const scale = this.focal / Math.max(this.focal * .28, this.focal + depth) * c.zoom;
      return { x: this.w / 2 + x * scale, y: c.y + (z * sine - y * cosine) * scale, scale };
    }
    waterPoint(x, y) {
      const angle = Math.asin(.64), dy = y - this.h / 2;
      const z = dy * this.focal / (this.focal * Math.sin(angle) - dy * Math.cos(angle));
      const px = (x - this.w / 2) * (this.focal + z * Math.cos(angle)) / this.focal;
      return { x: px / this.unit, z: z / this.unit };
    }
    tap(x, y, birth = false) {
      if (this.birth) return;
      const point = this.waterPoint(x, y);
      this.ripples.push({ ...point, at: this.time });
      if (this.ripples.length > 24) this.ripples.shift();
      if (birth) this.birth = { ...point, at: this.time };
    }
    advance(amount) {
      if (!this.birth || !amount) return;
      if (this.chaseAt === null) this.chaseAt = this.time;
      // Once airborne, reversing the wheel revisits the corridor without
      // rewinding the mosquito's birth. Don't queue a full tunnel during takeoff.
      const floor = this.journey >= .38 ? .38 : 0;
      const ceiling = this.journey < this.tunnelStart ? .46 : this.journeyEnd;
      this.target = clamp(this.target + amount, floor, ceiling);
    }
    steer(x, y) {
      this.aim.x = clamp(x, -1, 1); this.aim.y = clamp(y, -1, 1);
    }
    ring(x, z, radius, opacity, lineWidth = 1.4) {
      if (radius <= 0 || opacity <= 0) return;
      const ctx = this.ctx; ctx.beginPath();
      for (let j = 0; j <= 96; j++) {
        const theta = j / 96 * TAU;
        const p = this.project(x + Math.cos(theta) * radius, 0, z + Math.sin(theta) * radius);
        if (!j) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = `rgba(59,132,158,${clamp(opacity)})`; ctx.lineWidth = lineWidth; ctx.stroke();
    }
    splash() {
      for (let i = 0; i < 22; i++) {
        const angle = i / 22 * TAU + Math.random() * .22, speed = .035 + Math.random() * .085;
        this.drops.push({ x: this.birth.x, z: this.birth.z, at: this.time,
          vx: Math.cos(angle) * speed, vz: Math.sin(angle) * speed,
          vy: .13 + Math.random() * .15, size: .002 + Math.random() * .0035, landed: false });
      }
    }
    drawDrops() {
      const ctx = this.ctx;
      for (const d of this.drops) {
        const t = this.time - d.at, y = .012 + d.vy * t - .145 * t * t;
        if (y <= 0) {
          if (!d.landed) {
            d.landed = true;
            this.ripples.push({ x: d.x + d.vx * t, z: d.z + d.vz * t, at: this.time, small: true });
          }
          continue;
        }
        const p = this.project(d.x + d.vx * t, y, d.z + d.vz * t), earlier = Math.max(0, t - .065);
        const tail = this.project(d.x + d.vx * earlier, .012 + d.vy * earlier - .145 * earlier * earlier, d.z + d.vz * earlier);
        const r = Math.max(1.2, d.size * this.unit * p.scale);
        ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = 'rgba(76,143,163,.26)'; ctx.lineWidth = r; ctx.lineCap = 'round'; ctx.stroke();
        ctx.beginPath(); ctx.ellipse(p.x, p.y, r * .62, r, Math.atan2(p.y - tail.y, p.x - tail.x) - Math.PI / 2, 0, TAU);
        ctx.fillStyle = 'rgba(73,142,163,.7)'; ctx.fill();
        ctx.beginPath(); ctx.arc(p.x - r * .16, p.y - r * .3, r * .2, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
      }
      this.drops = this.drops.filter(d => this.time - d.at < 2.5);
    }
    drawMosquito(passage = 0, route = null) {
      const ctx = this.ctx, b = this.birth;
      if (!b) return;
      const size = Math.max(.00155, Math.min(.0021, 1.7 / this.unit)) * .52;
      const emergence = this.emergence;
      const base = -69 * size + emergence * 90 * size + this.flightHeight;
      const flying = this.flightAt !== null;
      const ink = `rgb(${Math.round(mix(19, 42, passage))},${Math.round(mix(23, 53, passage))},${Math.round(mix(24, 58, passage))})`;
      const sway = flying ? Math.sin(this.time * 1.7) * .006 + Math.sin(this.time * 3.2) * .002 : 0;
      const point = (x, y, z = 0) => [b.x + x * size + sway, base + y * size, b.z + z * size];
      // Keep the very same flying insect as the camera leaves the water. Blend
      // its screen-space framing, not its visibility, into the cloud corridor.
      ctx.save();
      const pencilFill = () => {
        if (passage <= 0) return;
        ctx.save(); ctx.globalAlpha *= passage * .8;
        ctx.fillStyle = this.charcoalPattern; ctx.fill(); ctx.restore();
      };
      if (passage > 0 && route) {
        const anchor = this.project(...point(0, 43, 0));
        const exit = smooth((route.progress - .65) / .35);
        const drift = this.reduced ? .25 : 1;
        const offsetX = .12 * Math.sin(route.distance * 1.65)
          + .065 * Math.sin(this.time * .73) * drift + this.steering.x * .19;
        const offsetY = .17 + .03 * Math.sin(this.time * 1.13) * drift
          - .035 * Math.sin(route.distance * 2.4) + this.steering.y * .11;
        const clearance = Math.max(1, .18 / Math.max(.001, Math.hypot(offsetX, offsetY)));
        const x = route.x + this.unit * offsetX * clearance * (1 - exit);
        const y = route.y + this.unit * offsetY * clearance * (1 - exit);
        const scale = (1.62 + .1 * Math.sin(route.progress * 8)) * (1 - exit * .72);
        const bank = (.16 * Math.sin(this.time * .73) + .12 * Math.cos(route.distance * 2)
          + this.steering.x * .25) * drift;
        ctx.translate(mix(anchor.x, x, passage), mix(anchor.y, y, passage));
        ctx.rotate(bank * passage);
        const framing = mix(1, scale / anchor.scale, passage);
        ctx.scale(framing, framing); ctx.translate(-anchor.x, -anchor.y);
      }
      const stroke = (points, alpha = 1, width = 1.55, close = false, fill = '') => {
        if (this.progress <= .015) return;
        ctx.beginPath(); let previous = null, drawing = false;
        for (const local of points) {
          const world = point(...local);
          if (previous && (previous[1] < 0) !== (world[1] < 0)) {
            const t = previous[1] / (previous[1] - world[1]);
            const edge = this.project(mix(previous[0], world[0], t), 0, mix(previous[2], world[2], t));
            if (drawing) ctx.lineTo(edge.x, edge.y); else {ctx.moveTo(edge.x, edge.y); drawing = true;}
          }
          if (world[1] >= 0) {
            const p = this.project(...world);
            if (!drawing) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
            drawing = true;
          } else drawing = false;
          previous = world;
        }
        if (close) ctx.closePath();
        const opacity = ctx.globalAlpha;
        ctx.strokeStyle = ink; ctx.globalAlpha = opacity * alpha; ctx.lineWidth = width * .75; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        if (fill) {ctx.fillStyle = fill; ctx.fill(); if (fill === ink) pencilFill();}
        if (passage > 0) {
          ctx.globalAlpha *= .12; ctx.lineWidth *= 2.4; ctx.stroke();
          ctx.globalAlpha = opacity * alpha * .82; ctx.lineWidth = width * .7;
        }
        ctx.stroke();
        ctx.globalAlpha = opacity;
      };
      const beat = this.time * (this.reduced ? 8 : 25);
      for (const side of [-1, 1]) {
        for (const ghost of [1, 0]) {
          const flap = Math.sin(beat - ghost * .5), wing = [];
          for (let i = 0; i <= 48; i++) {
            const t = i / 48 * TAU, length = (1 - Math.cos(t)) * 23;
            wing.push([side * (4 + length * (.76 + .18 * flap)),
              45 - length * (.46 - flap * .57) + Math.sin(t) * 8,
              length * flap * .6 + Math.sin(t) * 5]);
          }
          stroke(wing, ghost ? .12 : .78, ghost ? 1 : 1.4, true, ghost ? '' : 'rgba(210,227,232,.15)');
        }
        const legSway = flying ? Math.sin(this.time * 4.3 + side) * 2 : 0;
        stroke([[side * 4, 55, 1], [side * 17, 67, 5], [side * 15, 83, 9]], .92);
        stroke([[side * 5, 44, 0], [side * 22, 31 + legSway, 5], [side * 27, 19 + legSway, 11]], .92);
        stroke([[side * 3, 29, 0], [side * 10, 9 + legSway, 2], [side * 11, -4 + legSway, 5]], .92);
      }
      stroke([[0, 53, 0], [-4, 49, 0], [-5, 35, 0], [-4, 23, 0], [0, 19, 0],
        [4, 23, 0], [5, 35, 0], [4, 49, 0], [0, 53, 0]], 1, 1, true, ink);
      const head = this.project(...point(0, 69, 0));
      const headReveal = clamp((this.time - b.at) / .65);
      ctx.beginPath(); ctx.arc(head.x, head.y, Math.max(1, size * this.unit * 9 * head.scale * headReveal), 0, TAU);
      ctx.fillStyle = ink; ctx.fill(); pencilFill();
      if (this.progress > .025) stroke([[0, 77, 0], [1, 88, 0]], .95, 1.7);
      ctx.restore();
    }
    render(now, drawCreature = true, playbackRate = 1) {
      const dt = this.last ? Math.min(.05 * playbackRate, Math.max(0, (now - this.last) / 1000)) : 0; this.last = now;
      if (!document.hidden) this.time += dt;
      this.chaseAge = this.chaseAt === null ? 0 : this.time - this.chaseAt;
      // Blend the takeoff speed into the corridor instead of changing speed at
      // one boundary. Bounded acceleration also smooths individual wheel steps.
      const remaining = this.target - this.journey;
      const previousJourney = this.journey;
      const approachBrake = smooth((this.journey - this.tunnelEnd) / .95);
      const limit = mix(.075, 2.4, smooth((this.journey - .2) / .4)) * (1 - .35 * approachBrake);
      const desired = clamp(remaining * 14, -limit, limit);
      const acceleration = (desired - this.journeyVelocity) * (1 - Math.exp(-dt * 12));
      this.journeyVelocity += clamp(acceleration, -dt * 4, dt * 4);
      const step = this.journeyVelocity * dt;
      if (Math.abs(step) >= Math.abs(remaining) && step * remaining >= 0) {
        this.journey = this.target; this.journeyVelocity = 0;
      } else this.journey = clamp(this.journey + step, 0, this.journeyEnd);
      if (Math.abs(remaining) < .00008 && Math.abs(this.journeyVelocity) < .01) {
        this.journey = this.target; this.journeyVelocity = 0;
      }
      const response = 1 - Math.exp(-dt * 8);
      this.speed += ((dt ? (this.journey - previousJourney) / dt : 0) - this.speed) * response;
      this.steering.x += (this.aim.x - this.steering.x) * response;
      this.steering.y += (this.aim.y - this.steering.y) * response;
      this.progress = clamp(this.journey / .52);
      this.emergence = smooth(this.chaseAge / .85);
      if (this.birth && this.flightAt === null && this.chaseAge >= .8) {this.flightAt = this.time; this.splash();}
      const flightAge = this.flightAt === null ? 0 : this.time - this.flightAt;
      this.flightHeight = flightAge * .045;
      const follow = Math.max(0, this.flightHeight - .1);
      this.followHeight += (follow - this.followHeight) * (1 - Math.exp(-dt * 3));
      this.frameCamera = this.camera();
      this.frameCamera.sine = Math.sin(this.frameCamera.angle);
      this.frameCamera.cosine = Math.cos(this.frameCamera.angle);
      const ctx = this.ctx; ctx.clearRect(0, 0, this.w, this.h);
      const surface = 1 - smooth((this.journey - .24) / .38);
      if (surface > 0) {
        ctx.save(); ctx.globalAlpha = surface; this.drawSurface(); ctx.restore();
      }
      if (drawCreature) this.drawMosquito();
      return { progress: this.progress, airborne: this.flightAt !== null, flightAge, chaseAge: this.chaseAge,
        height: this.flightHeight, time: this.time, elevation: this.frameCamera.angle, journey: this.journey };
    }
    drawSurface() {
      const ctx = this.ctx;
      if (this.birth && this.progress > .25) {
        const horizon = this.project(this.birth.x, 0, this.birth.z - .8).y;
        const wash = ctx.createLinearGradient(0, horizon - 20, 0, Math.min(this.h, horizon + this.h * .45));
        wash.addColorStop(0, 'rgba(225,239,242,0)');
        wash.addColorStop(.18, `rgba(225,239,242,${smooth((this.progress - .25) / .75) * .22})`);
        wash.addColorStop(1, 'rgba(225,239,242,0)'); ctx.fillStyle = wash; ctx.fillRect(0, 0, this.w, this.h);
      }
      this.ripples = this.ripples.filter(r => this.time - r.at < 6.5);
      for (const r of this.ripples) {
        const age = this.time - r.at;
        const fade = Math.min(1, age * 7) * Math.pow(Math.max(0, 1 - age / 6.5), 1.3);
        for (let i = 0; i < (r.small ? 3 : 7); i++) {
          const radius = .003 + (r.small ? .045 : .25) * (1 - Math.exp(-Math.max(0, age - i * .075) * .43)) - i * .0055;
          this.ring(r.x, r.z, radius, fade * (.65 - i * .045), r.small ? .8 : (i % 2 ? 1.25 : 2));
        }
      }
      if (this.birth) {
        const age = this.time - this.birth.at;
        for (let i = 0; i < 10; i++) this.ring(this.birth.x, this.birth.z,
          .018 + i * .019 + Math.min(.12, age * .008), (.46 - i * .028) * Math.min(1, age * 2), i % 2 ? 1 : 1.7);
        this.drawDrops();
      }
    }
  };
})();
