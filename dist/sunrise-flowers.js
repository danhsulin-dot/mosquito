// The supplied hand-painted flowers are decoded into transparent image layers.
// Scroll selects their growth frame, so pausing and reversing remain immediate.
(() => {
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const blobs = new Map();
  const fetching = new Map();
  const decoded = new Map();
  const decoding = new Map();
  const coarse = matchMedia('(pointer:coarse)').matches;
  let manifest = null;
  let loadingManifest = null;
  let warming = false;
  let seed = 0;
  let error = '';
  let clock = 0;
  let wanted = [];
  let heldAtlas = -1;
  let blendCanvas = null;
  let blendKey = "";
  let flowerGroups = null;

  function createFlowerGroups(width, height) {
    // Cut through transparent gaps in the source coordinates across every
    // growth frame, so each hand-painted group can move without being sliced.
    const leftEdge = [[0, 0], [0, height]];
    const leftGap = [[336, 0], [337, 311], [354, 345], [371, 348],
      [385, 354], [392, 364], [400, 385], [382, height]];
    const centerLeftGap = [[573, 0], [574, 162], [566, 175], [525, 227], [525, height]];
    const centerGap = [[820, 0], [820, height]];
    const rightEdge = [[width, 0], [width, height]];
    const smallBlueFlower = [820, 289, 90, 161];

    function between(left, right) {
      const path = new Path2D();
      path.moveTo(...left[0]);
      for (const point of left.slice(1)) path.lineTo(...point);
      for (const point of [...right].reverse()) path.lineTo(...point);
      path.closePath();
      return path;
    }

    const single = new Path2D();
    single.rect(...smallBlueFlower);
    const right = between(centerGap, rightEdge);
    right.rect(...smallBlueFlower);
    return [
      { mask: between(leftEdge, leftGap), position: 0 },
      { mask: between(leftGap, centerLeftGap), position: .19 },
      { mask: between(centerLeftGap, centerGap), position: .41 },
      { mask: single, position: .68 },
      { mask: right, position: 1 }
    ];
  }

  function getBlob(index) {
    if (blobs.has(index)) return Promise.resolve(blobs.get(index));
    if (fetching.has(index)) return fetching.get(index);
    const promise = fetch(manifest.atlases[index].url)
      .then(response => {
        if (!response.ok) throw new Error('Flower images could not load');
        return response.blob();
      })
      .then(blob => {
        fetching.delete(index);
        blobs.set(index, blob);
        return blob;
      })
      .catch(cause => {
        fetching.delete(index);
        throw cause;
      });
    fetching.set(index, promise);
    return promise;
  }

  function trimCache() {
    const entries = [...decoded].sort((a, b) => a[1].used - b[1].used);
    for (const [index, entry] of entries) {
      if (decoded.size <= 3) break;
      if (wanted.includes(index) || index === heldAtlas) continue;
      entry.bitmap.close();
      decoded.delete(index);
    }
  }

  function ensureAtlas(index) {
    if (decoded.has(index)) {
      decoded.get(index).used = ++clock;
      return Promise.resolve(true);
    }
    if (decoding.has(index)) return decoding.get(index);
    const options = coarse ? {
      resizeWidth: Math.round(manifest.crop.width * manifest.columns / 2),
      resizeHeight: Math.round(manifest.crop.height * manifest.rows / 2),
      resizeQuality: 'high'
    } : {};
    const promise = getBlob(index)
      .then(blob => createImageBitmap(blob, options))
      .then(bitmap => {
        decoded.set(index, { bitmap, used: ++clock });
        decoding.delete(index);
        error = '';
        trimCache();
        return true;
      })
      .catch(cause => {
        decoding.delete(index);
        error = cause.message || 'Flower images could not load';
        return false;
      });
    decoding.set(index, promise);
    return promise;
  }

  function warmCompressed() {
    if (warming) return;
    warming = true;
    const queue = manifest.atlases.map((_, index) => index);
    const worker = async () => {
      while (queue.length) {
        try { await getBlob(queue.shift()); } catch (_) { /* Retried on demand. */ }
      }
    };
    Promise.all([worker(), worker()]).finally(() => { warming = false; });
  }

  function preload() {
    if (!loadingManifest) {
      loadingManifest = fetch('handdrawn-flower-frames/manifest.json?v=99')
        .then(response => {
          if (!response.ok) throw new Error('Flower image data could not load');
          return response.json();
        })
        .then(data => { manifest = data; return data; })
        .catch(cause => {
          loadingManifest = null;
          error = cause.message;
          throw cause;
        });
    }
    return loadingManifest.then(async () => {
      const last = Math.floor((manifest.frameCount - 1) / manifest.framesPerAtlas);
      const ready = await Promise.all([ensureAtlas(0), ensureAtlas(last)]);
      warmCompressed();
      return ready.every(Boolean);
    });
  }

  function position(progress) {
    return clamp((progress - .60) / .40) * (manifest.frameCount - 1);
  }

  function framePair(progress) {
    const value = position(progress);
    const first = Math.floor(value);
    const second = Math.min(manifest.frameCount - 1, first + 1);
    return { first, second, mix: value - first };
  }

  function canRender(progress) {
    if (progress < .60) return true;
    if (!manifest) { preload().catch(() => {}); return false; }
    const pair = framePair(progress);
    wanted = [Math.floor(pair.first / manifest.framesPerAtlas), Math.floor(pair.second / manifest.framesPerAtlas)];
    for (const index of new Set(wanted)) ensureAtlas(index);
    return wanted.every(index => decoded.has(index));
  }

  function start(value) {
    seed = value >>> 0;
    heldAtlas = -1;
    preload().catch(() => {});
  }

  function drawCell(ctx, frame, alpha, width, height) {
    if (alpha <= 0) return;
    const index = Math.floor(frame / manifest.framesPerAtlas);
    const entry = decoded.get(index);
    if (!entry) return;
    entry.used = ++clock;
    const fw = entry.bitmap.width / manifest.columns;
    const fh = entry.bitmap.height / manifest.rows;
    const local = frame % manifest.framesPerAtlas;
    ctx.globalAlpha = alpha;
    ctx.drawImage(entry.bitmap, local % manifest.columns * fw,
      Math.floor(local / manifest.columns) * fh, fw, fh, 0, 0, width, height);
  }

  function draw(ctx, width, height, progress) {
    if (progress < .60 || !manifest) return;
    const pair = framePair(progress);
    const a = Math.floor(pair.first / manifest.framesPerAtlas);
    const b = Math.floor(pair.second / manifest.framesPerAtlas);
    if (!decoded.has(a) || !decoded.has(b)) return;
    heldAtlas = a;
    // Align the waterline with the sun/sea image, then give the flowers their
    // own horizontal layout when that image leaves extra space at the sides.
    const skyWidth = Math.min(width, Math.round(manifest.width * Math.min(width / manifest.width, height / manifest.height)));
    const scale = skyWidth / manifest.width;
    const left = Math.floor((width - skyWidth) / 2);
    const top = height * .68 - 739 * scale;
    const crop = manifest.crop;
    const wide = clamp((width - skyWidth) / (skyWidth * .28));
    const flowerScale = Math.min(scale * 1.32, scale + (width / manifest.width - scale) * .58);
    const q = Math.min(devicePixelRatio || 1, 1.5);
    const bw = Math.ceil(crop.width * flowerScale * q);
    const bh = Math.ceil(crop.height * flowerScale * q);
    if (!blendCanvas) blendCanvas = document.createElement('canvas');
    if (blendCanvas.width !== bw || blendCanvas.height !== bh) {
      blendCanvas.width = bw;
      blendCanvas.height = bh;
    }
    const key = [pair.first, pair.mix.toFixed(6), bw, bh].join(':');
    if (key !== blendKey) {
      const blend = blendCanvas.getContext('2d');
      blend.clearRect(0, 0, bw, bh);
      blend.save();
      blend.globalCompositeOperation = 'lighter';
      blend.filter = 'saturate(75%)';
      drawCell(blend, pair.first, 1 - pair.mix, bw, bh);
      drawCell(blend, pair.second, pair.mix, bw, bh);
      blend.restore();
      blendKey = key;
    }
    const artTop = top + crop.y * scale;
    if (wide === 0) {
      ctx.drawImage(blendCanvas, left + crop.x * scale, artTop, crop.width * scale, crop.height * scale);
    } else {
      if (!flowerGroups) flowerGroups = createFlowerGroups(crop.width, crop.height);
      const margin = clamp(width * .028, 18, 52);
      const firstX = margin - 25 * flowerScale;
      const lastX = width - margin - 1450 * flowerScale;
      const centerX = (width - crop.width * flowerScale) / 2;
      const flowerTop = artTop - (flowerScale - scale) * crop.height * .74;
      for (const group of flowerGroups) {
        const fittedX = firstX + (lastX - firstX) * group.position;
        ctx.save();
        ctx.translate(centerX + (fittedX - centerX) * wide, flowerTop);
        ctx.scale(flowerScale, flowerScale);
        ctx.clip(group.mask, 'evenodd');
        ctx.drawImage(blendCanvas, 0, 0, crop.width, crop.height);
        ctx.restore();
      }
    }
    trimCache();
  }

  function reset() {
    heldAtlas = -1;
    wanted = [];
  }

  function getState(progress) {
    const time = manifest ? manifest.startTime + clamp((progress - .60) / .40) * (manifest.endTime - manifest.startTime) : 0;
    return {
      seed,
      count: 18,
      visibleCount: manifest ? (manifest.flowerBirths || []).filter(birth => time >= birth && progress >= .60).length : 0,
      flowers: [],
      renderer: 'handdrawn-frame-layer',
      sourceTime: time,
      decodedAtlases: decoded.size,
      error
    };
  }

  window.SunriseFlowers = { start, draw, reset, getState, preload, canRender };
})();
