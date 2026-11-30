// World-anchored shallow-water wakes, emitted by travelled distance only.
// Silver rings and fine trailing filaments fade into the otherwise black scene.
export function createWaterFlow(THREE, {reduced = false, marbleRadius = .085} = {}) {
  const model = new THREE.Group(); model.name = 'water-travel-wakes';
  const poolSize = reduced ? 24 : 36, life = 2.65;
  const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n));
  const smooth = n => {n = clamp(n); return n * n * (3 - 2 * n);};
  const ringData = new THREE.InstancedBufferAttribute(new Float32Array(poolSize * 3), 3);
  const fanData = new THREE.InstancedBufferAttribute(new Float32Array(poolSize * 3), 3);
  const uniforms = {opacity: {value: 1}};
  const ringGeometry = new THREE.PlaneGeometry(2, 2);
  ringGeometry.setAttribute('wakeData', ringData);
  const ringMaterial = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 wakeData;
      varying vec2 patchUv;
      varying vec3 wake;
      void main() {
        patchUv = uv; wake = wakeData;
        vec3 p = vec3(position.x, 0.006, position.y);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float opacity;
      varying vec2 patchUv;
      varying vec3 wake;
      void main() {
        if (wake.x < 0.001) discard;
        vec2 p = patchUv * 2.0 - 1.0;
        float angle = atan(p.y, p.x + 0.000001);
        float r = length(p);
        float organic = 0.018 * sin(angle * 3.0 + wake.y)
          + 0.012 * sin(angle * 7.0 - wake.y * 1.7);
        float mainRidge = exp(-pow((r + organic - 0.67) / 0.055, 2.0));
        float softRidge = 0.26 * exp(-pow((r + organic * 0.7 - 0.82) / 0.09, 2.0));
        float reflection = 0.38 + 0.62 * pow(0.5 + 0.5 * cos(angle * 2.0 + wake.y), 2.0);
        float alpha = opacity * wake.x * (mainRidge * 0.55 + softRidge * 0.28)
          * reflection * (1.0 - smoothstep(0.88, 1.0, r));
        if (alpha < 0.001) discard;
        gl_FragColor = vec4(vec3(0.72 + reflection * 0.24), alpha);
      }
    `
  });
  const rings = new THREE.InstancedMesh(ringGeometry, ringMaterial, poolSize);
  rings.name = 'staggered-water-rings'; rings.renderOrder = -2;
  rings.frustumCulled = false; rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  model.add(rings);

  const fanGeometry = new THREE.PlaneGeometry(2, 2, 12, 36);
  fanGeometry.setAttribute('wakeData', fanData);
  const fanMaterial = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 wakeData;
      varying vec2 patchUv;
      varying vec3 wake;
      void main() {
        patchUv = uv; wake = wakeData;
        float behind = uv.y;
        float halfWidth = 0.035 + behind * 1.16;
        vec3 p = vec3(-behind * 3.6, 0.003, (uv.x * 2.0 - 1.0) * halfWidth);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float opacity;
      varying vec2 patchUv;
      varying vec3 wake;
      void main() {
        if (wake.x < 0.001) discard;
        float behind = patchUv.y, lateral = patchUv.x * 2.0 - 1.0;
        float drift = .11 * behind * sin(behind * 9.0 + wake.y)
          + .04 * sin(behind * 23.0 - wake.y * .7) * behind;
        float across = abs(lateral + drift);
        float filaments = 0.0;
        for (int i = 0; i < 5; i++) {
          float strand = 0.17 + float(i) * 0.16;
          strand += .070 * sin(behind * 10.0 + float(i) * 1.7 + wake.y)
            + .020 * sin(behind * 27.0 - float(i) * .9 - wake.z * 2.0);
          float reflectedBand = smoothstep(-.35, .55, sin(behind * 29.0 - float(i) * 2.4 + wake.y + lateral * 2.0));
          filaments += exp(-pow((across - strand) / .075, 2.0)) * (.12 + .88 * reflectedBand);
        }
        float ripple = 0.72 + 0.28 * sin(behind * 32.0 - wake.z * 3.2 + wake.y);
        float centre = exp(-pow(across / 0.17, 2.0))
          * pow(0.5 + 0.5 * sin(behind * 44.0 + wake.y), 3.0);
        float envelope = smoothstep(0.0, 0.08, behind)
          * (1.0 - smoothstep(0.70, 1.0, behind));
        float alpha = opacity * wake.x * envelope
          * (filaments * 0.105 * ripple + centre * 0.18);
        if (alpha < 0.001) discard;
        gl_FragColor = vec4(vec3(0.80), alpha);
      }
    `
  });
  const fans = new THREE.InstancedMesh(fanGeometry, fanMaterial, poolSize);
  fans.name = 'soft-water-trailing-filaments'; fans.renderOrder = -3;
  fans.frustumCulled = false; fans.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  model.add(fans);

  // This small attached waterline is separate from the older world-space
  // rings. Its near wake begins inside the submerged hull's footprint.
  const contactRadius = marbleRadius * .94, waterline = .006;
  const contactUniforms = {
    opacity: {value: 0}, strength: {value: 0}, phase: {value: 0}, radius: {value: contactRadius}
  };
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .72), new THREE.ShaderMaterial({
    uniforms: contactUniforms, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 waterPoint;
      void main() {
        waterPoint = vec2(position.x - .25, position.y);
        vec3 p = vec3(waterPoint.x, 0.0, waterPoint.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float opacity;
      uniform float strength;
      uniform float phase;
      uniform float radius;
      varying vec2 waterPoint;
      void main() {
        vec2 p = waterPoint;
        float r = length(p), angle = atan(p.y, p.x + .000001);
        float front = .35 + .65 * smoothstep(-.65, .65, cos(angle));
        float meniscus = exp(-pow((r - radius) / .009, 2.0));
        float softContact = exp(-pow((r - radius) / .020, 2.0)) * .13;
        float bowRadius = radius + .019 + strength * .015;
        float bow = exp(-pow((r - bowRadius) / .016, 2.0))
          * smoothstep(-.025, .045, p.x);
        float behind = .025 - p.x;
        float armWidth = .025 + max(0.0, behind) * .34;
        armWidth += .010 * sin(behind * 17.0 - phase) * smoothstep(.03, .22, behind);
        float arms = exp(-pow((abs(p.y) - armWidth) / .022, 2.0));
        float envelope = smoothstep(0.0, .025, behind)
          * (1.0 - smoothstep(.36, .80, behind));
        float reflection = .42 + .58 * pow(.5 + .5 * sin(behind * 37.0 - phase), 2.0);
        float centre = exp(-pow(p.y / (.036 + max(0.0, behind) * .055), 2.0));
        float stern = envelope * (arms * .38 + centre * reflection * .16);
        float alpha = opacity * ((meniscus + softContact) * front * (.11 + .32 * strength)
          + strength * (.30 * bow + stern));
        if (alpha < .001) discard;
        gl_FragColor = vec4(vec3(.82), alpha);
      }
    `
  }));
  contact.name = 'attached-waterline-and-bow-wake'; contact.renderOrder = -1;
  contact.frustumCulled = false; model.add(contact);

  // Individual beads continuously condense along the moving wake instead of
  // being released in groups by the more widely spaced water-ring anchors.
  // Their births are movement-driven, but gravity continues after input stops.
  const spherePoolSize = reduced ? 224 : 320;
  const sphereAlpha = new THREE.InstancedBufferAttribute(new Float32Array(spherePoolSize), 1);
  // One subdivided surface changes continuously from a round bead to a solid
  // cube. There is no mesh swap or overlapping sphere/cube crossfade.
  const sphereGeometry = new THREE.BoxGeometry(2, 2, 2, 6, 6, 6);
  sphereGeometry.setAttribute('beadAlpha', sphereAlpha);
  const beadMorph = {cubeBlend: {value: 0}};
  const sphereMaterial = new THREE.ShaderMaterial({
    uniforms: beadMorph, transparent: true, depthWrite: true, toneMapped: false,
    vertexShader: `
      attribute float beadAlpha;
      uniform float cubeBlend;
      varying vec3 facing;
      varying float alpha;
      void main() {
        vec3 roundPosition = normalize(position);
        vec3 shapedPosition = mix(roundPosition, position, cubeBlend);
        vec3 shapedNormal = normalize(mix(roundPosition, normal, cubeBlend));
        facing = normalMatrix * mat3(instanceMatrix) * shapedNormal;
        alpha = beadAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(shapedPosition, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 facing;
      varying float alpha;
      void main() {
        if (alpha < .001) discard;
        vec3 n = normalize(facing);
        float light = smoothstep(.04, .80, n.z + n.y * .22 - n.x * .08);
        float glint = pow(max(0.0, dot(n, normalize(vec3(-.25, .50, 1.0)))), 24.0) * .07;
        gl_FragColor = vec4(vec3(min(1.0, mix(.82, 1.0, light) + glint)), alpha);
      }
    `
  });
  const fallingBeads = new THREE.InstancedMesh(sphereGeometry, sphereMaterial, spherePoolSize);
  fallingBeads.name = 'white-falling-wake-spheres'; fallingBeads.renderOrder = 0;
  fallingBeads.frustumCulled = false; fallingBeads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  model.add(fallingBeads);
  const sphereRecords = Array.from({length: spherePoolSize}, () => ({
    origin: new THREE.Vector3(), velocity: new THREE.Vector3(), position: new THREE.Vector3(),
    orientation: new THREE.Quaternion(),
    born: -Infinity, retireAt: Infinity, id: -1, radius: 0, formation: .18,
    opacity: 0, renderedRadius: 0, renderedAlpha: 0, boundingRadius: 0, age: 0, fallAge: 0, visible: false, source: -1
  }));
  let sphereCursor = 0, sphereSpawnCount = 0, fallingCount = 0, formingCount = 0, sphereRadiusMax = 0, tailLevel = 0;
  let beadCredit = 0;
  let cubeLevel = 0, particleBoundingRadiusMax = 0;
  const cubeOrientation = new THREE.Euler();
  const random = n => {const value = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return value - Math.floor(value);};

  const up = new THREE.Vector3(0, 1, 0), forward = new THREE.Vector3(1, 0, 0), cameraForward = new THREE.Vector3(1, 0, 0);
  const side = new THREE.Vector3(), point = new THREE.Vector3(), dummy = new THREE.Object3D();
  const anchors = Array.from({length: poolSize}, () => ({
    position: new THREE.Vector3(), direction: new THREE.Vector3(1, 0, 0),
    born: -Infinity, seed: 0, index: -1, convertedAt: Infinity
  }));
  let lastPosition = null, lastTime = null, spawnCount = 0, cursor = 0;
  let carriedDistance = 0, nextSpacing = .48, activeCount = 0, visualOpacity = 0, lastMovingAt = -Infinity;
  let contactMotion = 0, contactPhase = 0, contactOpacity = 0, directionSign = 1, hasContact = false;
  function spacing(index) {return .50 + .18 * (.5 + .5 * Math.sin(index * 2.31 + .6));}
  function emit(position, direction, time) {
    const anchor = anchors[cursor];
    const offset = .033 * Math.sin(spawnCount * 2.39 + .4);
    side.copy(direction).cross(up).normalize();
    anchor.position.copy(position).addScaledVector(side, offset).addScaledVector(direction, -marbleRadius * .72);
    anchor.direction.copy(direction); anchor.born = time;
    anchor.convertedAt = Infinity;
    anchor.seed = spawnCount * 2.399963 + .7; anchor.index = spawnCount;
    cursor = (cursor + 1) % poolSize; spawnCount++;
  }
  function emitBead(position, direction, time, speed, opacity) {
      const bead = sphereRecords[sphereCursor], seed = sphereSpawnCount * 5.37 + .71;
      const footprint = .10 + .20 * random(seed + 10);
      side.copy(direction).cross(up).normalize();
      const angle = (random(seed + 1) - .5) * 2.5;
      bead.origin.copy(position)
        .addScaledVector(direction, -marbleRadius * .72 - footprint * (.25 + .65 * Math.cos(angle)))
        .addScaledVector(side, Math.sin(angle) * footprint * 1.4);
      bead.origin.y += waterline;
      const momentum = clamp(speed, 1.2, 12) * (.45 + .27 * random(seed + 2));
      bead.velocity.copy(direction).multiplyScalar(momentum)
        .addScaledVector(side, Math.sin(angle) * (1.0 + .8 * random(seed + 3)));
      bead.velocity.y = 0;
      bead.born = time;
      bead.radius = Math.min(marbleRadius * .90, .005 + .071 * Math.pow(random(seed + 5), 1.25));
      bead.formation = .12 + random(seed + 6) * .11;
      cubeOrientation.set(.18 + random(seed + 7) * .45, .25 + random(seed + 8), -.28 + random(seed + 9) * .56);
      bead.orientation.setFromEuler(cubeOrientation);
      bead.opacity = Math.sqrt(opacity) * (.65 + .35 * tailLevel);
      bead.retireAt = Infinity; bead.id = sphereSpawnCount++; bead.source = bead.id;
      bead.visible = false; bead.renderedRadius = 0;
      sphereCursor = (sphereCursor + 1) % spherePoolSize;
  }
  function reset() {
    for (const anchor of anchors) {anchor.born = -Infinity; anchor.index = -1; anchor.convertedAt = Infinity;}
    spawnCount = 0; cursor = 0; carriedDistance = 0; nextSpacing = .48;
    activeCount = 0; visualOpacity = 0; lastPosition = null; lastTime = null; lastMovingAt = -Infinity;
    contactMotion = 0; contactPhase = 0; contactOpacity = 0; directionSign = 1; hasContact = false;
    forward.set(1, 0, 0);
    contactUniforms.opacity.value = 0; contactUniforms.strength.value = 0; contactUniforms.phase.value = 0;
    contact.visible = false;
    ringData.array.fill(0); fanData.array.fill(0);
    ringData.needsUpdate = true; fanData.needsUpdate = true;
    sphereCursor = 0; sphereSpawnCount = 0; fallingCount = 0; formingCount = 0; sphereRadiusMax = 0; tailLevel = 0; beadCredit = 0;
    cubeLevel = 0; particleBoundingRadiusMax = 0; beadMorph.cubeBlend.value = 0;
    for (const bead of sphereRecords) {bead.born = -Infinity; bead.id = -1; bead.visible = false; bead.renderedRadius = 0; bead.renderedAlpha = 0; bead.boundingRadius = 0;}
    sphereAlpha.array.fill(0); sphereAlpha.needsUpdate = true; fallingBeads.visible = false;
    model.visible = false;
  }
  function update({time = 0, position, tangent, deltaDistance = 0, opacity = 1, contactOpacity: attachedOpacity = opacity, tailBlend = 0, cubeBlend = 0}) {
    if (!position || !tangent) return;
    if (lastTime !== null && time < lastTime - .01) reset();
    const globalOpacity = clamp(opacity);
    tailLevel = clamp(Number.isFinite(tailBlend) ? tailBlend : 0);
    cubeLevel = clamp(Number.isFinite(cubeBlend) ? cubeBlend : 0); beadMorph.cubeBlend.value = cubeLevel;
    contactOpacity = clamp(attachedOpacity) * (1 - tailLevel);
    const delta = Number.isFinite(deltaDistance) ? deltaDistance : 0;
    const dt = lastTime === null ? 0 : Math.max(0, Math.min(.2, time - lastTime));
    const actualMoving = Math.abs(delta) > .0001 && (globalOpacity > 0 || contactOpacity > 0);
    const moving = Math.abs(delta) > .0001 && globalOpacity > 0;
    if (actualMoving) directionSign = delta < 0 ? -1 : 1;
    forward.copy(tangent); forward.y = 0;
    if (forward.lengthSq() < .000001) forward.set(1, 0, 0); else forward.normalize();
    cameraForward.copy(forward);
    if (directionSign < 0) forward.negate();
    const strengthTarget = actualMoving ? clamp(Math.abs(delta) / Math.max(.001, dt) / 5.5, .35, 1) : 0;
    const response = dt ? 1 - Math.exp(-dt / (actualMoving ? .055 : .22)) : 1;
    contactMotion += (strengthTarget - contactMotion) * response;
    if (actualMoving) {contactPhase += Math.abs(delta) * 9; lastMovingAt = time;}
    contact.position.copy(position); contact.position.y += waterline;
    contact.quaternion.setFromAxisAngle(up, -Math.atan2(forward.z, forward.x));
    contact.visible = contactOpacity > 0; hasContact = contact.visible;
    contactUniforms.opacity.value = contactOpacity;
    contactUniforms.strength.value = contactMotion; contactUniforms.phase.value = contactPhase;
    if (!lastPosition) lastPosition = position.clone();
    if (moving) {
      lastMovingAt = time;
      if (spawnCount === 0) emit(position, forward, time);
      const amount = Math.abs(delta), before = carriedDistance;
      carriedDistance += amount;
      let travelled = nextSpacing - before, emitted = 0;
      while (carriedDistance >= nextSpacing && emitted < 8) {
        point.lerpVectors(lastPosition, position, clamp(travelled / amount));
        emit(point, forward, time);
        carriedDistance -= nextSpacing; travelled += nextSpacing;
        nextSpacing = spacing(spawnCount); emitted++;
      }
      if (emitted === 8) carriedDistance = Math.min(carriedDistance, nextSpacing);
      if (tailLevel > .001) {
        const speed = amount / Math.max(.001, dt);
        // A low-speed temporal floor keeps the stream unbroken during gentle
        // rolling; distance density adds beads as the marble travels faster.
        // Subframe births and positions prevent a frame from becoming a batch.
        const credit = tailLevel * (dt * (reduced ? 30 : 40) + amount * (reduced ? 18 : 24));
        const beforeBeads = beadCredit;
        beadCredit += credit;
        let emittedBeads = 0;
        while (beadCredit >= 1 && emittedBeads < 32) {
          const along = clamp((emittedBeads + 1 - beforeBeads) / Math.max(.00001, credit));
          point.lerpVectors(lastPosition, position, along);
          emitBead(point, forward, time - dt * (1 - along), speed, globalOpacity);
          beadCredit -= 1; emittedBeads++;
        }
        if (emittedBeads === 32) beadCredit = Math.min(beadCredit, .999);
        for (const anchor of anchors) {
          const age = time - anchor.born, threshold = .035 + random(anchor.index * 2.7 + 9) * .90;
          if (anchor.convertedAt === Infinity && age >= .035 && age < .58 && tailLevel >= threshold)
            anchor.convertedAt = time;
        }
      } else beadCredit = 0;
    }
    lastPosition.copy(position); lastTime = time;
    uniforms.opacity.value = globalOpacity * (1 - tailLevel);
    activeCount = 0; visualOpacity = 0;
    for (let i = 0; i < poolSize; i++) {
      const anchor = anchors[i], age = time - anchor.born;
      const alive = age >= 0 && age < life;
      const morph = anchor.convertedAt === Infinity ? 0 : smooth((time - anchor.convertedAt) / .28);
      const ringFade = alive ? smooth(age / .09) * Math.pow(1 - age / life, 1.55) * (1 - morph) : 0;
      const fanFade = alive ? Math.pow(1 - age / life, 1.3) * (1 - morph) : 0;
      const radius = .15 + Math.max(0, age) * .84;
      dummy.position.copy(anchor.position);
      dummy.quaternion.setFromAxisAngle(up, -Math.atan2(anchor.direction.z, anchor.direction.x));
      dummy.scale.set(alive ? radius : 0, 1, alive ? radius * (.88 + .05 * Math.sin(anchor.seed)) : 0);
      dummy.updateMatrix(); rings.setMatrixAt(i, dummy.matrix);
      dummy.scale.setScalar(alive ? 1 : 0); dummy.updateMatrix(); fans.setMatrixAt(i, dummy.matrix);
      ringData.setXYZ(i, ringFade, anchor.seed, alive ? age : 0);
      fanData.setXYZ(i, fanFade, anchor.seed, alive ? age : 0);
      if (alive) {activeCount++; visualOpacity = Math.max(visualOpacity, globalOpacity * Math.max(ringFade, fanFade));}
    }
    ringData.needsUpdate = true; fanData.needsUpdate = true;
    rings.instanceMatrix.needsUpdate = true; fans.instanceMatrix.needsUpdate = true;
    fallingCount = 0; formingCount = 0; sphereRadiusMax = 0; particleBoundingRadiusMax = 0;
    const boundFactor = 1 + (Math.sqrt(3) - 1) * cubeLevel;
    for (let i = 0; i < spherePoolSize; i++) {
      const bead = sphereRecords[i], age = time - bead.born;
      if (bead.id < 0 || !Number.isFinite(age) || age >= 1.15) {
        bead.visible = false; bead.renderedRadius = 0; bead.renderedAlpha = 0; bead.boundingRadius = 0;
        dummy.position.set(0, 0, 0); dummy.quaternion.identity(); dummy.scale.setScalar(0); dummy.updateMatrix();
        fallingBeads.setMatrixAt(i, dummy.matrix); sphereAlpha.setX(i, 0); continue;
      }
      if (globalOpacity <= .001 && bead.id >= 0 && bead.retireAt === Infinity) bead.retireAt = time;
      const formed = smooth(age / bead.formation), fallAge = Math.max(0, age - bead.formation * .58);
      const drift = (1 - Math.exp(-.65 * Math.max(0, age))) / .65;
      bead.position.copy(bead.origin).addScaledVector(bead.velocity, drift);
      bead.position.y = bead.origin.y + bead.radius * formed - 3.2 * fallAge * fallAge;
      bead.age = age; bead.fallAge = fallAge;
      const relative = point.copy(bead.position).sub(position).dot(cameraForward);
      const cameraGap = 3.45 + relative;
      // Falling foreground beads must remain smaller on screen than the main
      // sphere. Cull before they can pass through the following camera.
      const sizeCap = marbleRadius * .88 * clamp(cameraGap / 3.45, 0, 1);
      const radius = Math.min(bead.radius, sizeCap / boundFactor) * formed;
      const ageFade = 1 - smooth((age - .77) / .38);
      const seamFade = 1 - smooth((time - bead.retireAt - .30) / .40);
      const alpha = bead.opacity * formed * ageFade * seamFade;
      const visible = bead.id >= 0 && age >= 0 && age < 1.15 && cameraGap > .32
        && bead.position.y > bead.origin.y - 2.6 && alpha > .001 && radius > .0005;
      bead.visible = visible; bead.renderedRadius = visible ? radius : 0; bead.renderedAlpha = visible ? alpha : 0;
      bead.boundingRadius = visible ? radius * boundFactor : 0;
      dummy.position.copy(bead.position); dummy.quaternion.identity().slerp(bead.orientation, cubeLevel); dummy.scale.setScalar(visible ? radius : 0);
      dummy.updateMatrix(); fallingBeads.setMatrixAt(i, dummy.matrix); sphereAlpha.setX(i, visible ? alpha : 0);
      if (visible) {
        fallingCount++; if (age < bead.formation) formingCount++;
        sphereRadiusMax = Math.max(sphereRadiusMax, radius);
        particleBoundingRadiusMax = Math.max(particleBoundingRadiusMax, bead.boundingRadius);
        visualOpacity = Math.max(visualOpacity, alpha);
      }
    }
    sphereAlpha.needsUpdate = true; fallingBeads.instanceMatrix.needsUpdate = true;
    fallingBeads.visible = fallingCount > 0;
    visualOpacity = Math.max(visualOpacity, contactOpacity * (.12 + .88 * contactMotion));
    model.visible = (activeCount > 0 && globalOpacity > 0) || hasContact || fallingCount > 0;
  }
  reset();
  return {model, update, reset, getState: () => ({
    spawnCount, activeCount, poolSize, visualOpacity, lastMovingAt,
    contactPosition: hasContact ? contact.position.toArray() : null, contactRadius,
    contactIntensity: contactMotion * contactOpacity, contactOpacity, direction: forward.toArray(),
    tailBlend: tailLevel, waterLineOpacity: uniforms.opacity.value, sphereSpawnCount, fallingCount, formingCount, spherePoolSize, sphereRadiusMax,
    cubeBlend: cubeLevel, tailShape: cubeLevel <= .001 ? 'sphere' : cubeLevel >= .999 ? 'cube' : 'sphere-to-cube',
    roundSphereCount: cubeLevel <= .001 ? fallingCount : 0, cubeCount: cubeLevel >= .999 ? fallingCount : 0,
    morphCount: cubeLevel > .001 && cubeLevel < .999 ? fallingCount : 0, particleBoundingRadiusMax,
    sphereColor: [1, 1, 1], sphereGravity: 6.4,
    fallingSpheres: sphereRecords.filter(bead => bead.visible).map(bead => ({
      id: bead.id, source: bead.source, position: bead.position.toArray(), radius: bead.renderedRadius,
      shape: cubeLevel <= .001 ? 'sphere' : cubeLevel >= .999 ? 'cube' : 'sphere-to-cube', cubeBlend: cubeLevel,
      boundingRadius: bead.boundingRadius, cubeHalfExtent: cubeLevel >= .999 ? bead.renderedRadius : null,
      targetRadius: bead.radius, alpha: bead.renderedAlpha, born: bead.born, age: bead.age, formation: bead.formation, fallAge: bead.fallAge
    })),
    emissions: anchors.filter(anchor => anchor.index >= 0 && lastTime - anchor.born < life)
      .sort((a, b) => a.index - b.index)
      .map(anchor => ({index: anchor.index, position: anchor.position.toArray(), born: anchor.born,
        age: Math.max(0, lastTime - anchor.born), radius: .15 + Math.max(0, lastTime - anchor.born) * .84}))
  })};
}
