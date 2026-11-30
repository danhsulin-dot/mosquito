// A shallow, finite rain puddle catches the bead without a deep-water sink.
// Its low liquid ripples fade out while the luminous ribbon appears.
export function createMazeWater(THREE, startSurface, marbleRadius, {reduced = false} = {}) {
  const model = new THREE.Group();
  model.name = 'arrival-water'; model.position.copy(startSurface);
  const clamp = n => Math.max(0, Math.min(1, n));
  const smooth = n => {n = clamp(n); return n * n * (3 - 2 * n);};
  const motionScale = reduced ? .65 : 1, puddleRadius = 2.8;
  const uniforms = {
    time: {value: 0}, impactAge: {value: -1}, opacity: {value: 1},
    cavityDepth: {value: 0}, jetHeight: {value: 0}, motionScale: {value: motionScale},
    puddleRadius: {value: puddleRadius}
  };
  const radialCount = reduced ? 72 : 112, angularCount = reduced ? 96 : 144;
  const positions = [], indices = [];
  for (let ring = 0; ring <= radialCount; ring++) {
    const fraction = ring / radialCount;
    for (let i = 0; i <= angularCount; i++) {
      const angle = i / angularCount * Math.PI * 2;
      const edge = .93 + .045 * Math.sin(angle * 3 + .4) + .022 * Math.cos(angle * 7 - .6);
      const radius = puddleRadius * Math.pow(fraction, 1.9) * edge;
      positions.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      if (ring < radialCount && i < angularCount) {
        const a = ring * (angularCount + 1) + i, b = a + angularCount + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const surface = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      uniform float time;
      uniform float impactAge;
      uniform float cavityDepth;
      uniform float jetHeight;
      uniform float motionScale;
      varying vec3 viewPosition;
      varying vec3 viewNormal;
      varying vec2 puddlePosition;
      varying float waterSlope;
      float heightAt(vec2 p) {
        float r = length(p), age = max(0.0, impactAge);
        float awake = step(0.0, impactAge) * smoothstep(0.0, 0.05, age);
        float ambient = 0.0005 * sin(p.x * 2.2 + p.y * 0.8 - time * 0.4)
          + 0.0004 * cos(p.y * 2.5 - p.x * 0.7 + time * 0.31);
        float bowl = -cavityDepth * exp(-pow(r / 0.12, 2.0));
        // A low rounded shoulder spreads around the bead, never through it
        // as a tall central spike. The centre stays shallower than its radius.
        float shoulder = jetHeight * exp(-pow((r - 0.18 - age * 0.12) / 0.085, 2.0));
        float front = 0.14 + age * 1.55;
        float ripple = 0.017 * sin((r - front) * 8.5) * exp(-pow((r - front) / 0.38, 2.0));
        ripple += 0.006 * sin((r - front * 0.58) * 7.2)
          * exp(-pow((r - front * 0.58) / 0.32, 2.0));
        float organic = 1.0 + 0.06 * sin(atan(p.y, p.x + 0.000001) * 3.0 + age * 3.0);
        return -0.005 + (ambient + bowl + shoulder + ripple * awake * exp(-age * 1.0) * organic) * motionScale;
      }
      void main() {
        vec3 p = position; p.y = heightAt(p.xz);
        float epsilon = 0.002;
        float dx = (heightAt(p.xz + vec2(epsilon, 0.0)) - heightAt(p.xz - vec2(epsilon, 0.0))) / (2.0 * epsilon);
        float dz = (heightAt(p.xz + vec2(0.0, epsilon)) - heightAt(p.xz - vec2(0.0, epsilon))) / (2.0 * epsilon);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        viewPosition = view.xyz;
        viewNormal = normalMatrix * normalize(vec3(-dx, 1.0, -dz));
        puddlePosition = p.xz; waterSlope = length(vec2(dx, dz));
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform float opacity;
      uniform float puddleRadius;
      varying vec3 viewPosition;
      varying vec3 viewNormal;
      varying vec2 puddlePosition;
      varying float waterSlope;
      void main() {
        float r = length(puddlePosition);
        float angle = atan(puddlePosition.y, puddlePosition.x + 0.000001);
        float irregular = .93 + .045 * sin(angle * 3.0 + .4) + .022 * cos(angle * 7.0 - .6);
        float edge = 1.0 - smoothstep(puddleRadius * .56, puddleRadius * .98, r / irregular);
        if (edge < 0.001 || r > puddleRadius) discard;
        vec3 normal = normalize(viewNormal), eye = normalize(-viewPosition);
        if (dot(normal, eye) < 0.0) normal = -normal;
        // Only the local slopes catch a soft silver light. Flat water stays
        // almost black, with no sky reflection, bright plane, or horizon.
        vec3 reflected = reflect(-eye, normal);
        float key = pow(max(0.0, dot(reflected, normalize(vec3(-.25, .48, .84)))), 14.0);
        float soft = pow(max(0.0, dot(normal, normalize(vec3(-.5, .65, .56)))), 7.0);
        float liquid = smoothstep(.008, .14, waterSlope);
        float local = exp(-r * r / 2.8);
        float shade = .018 + .020 * local + liquid * (.11 + .35 * key + .10 * soft);
        float alpha = opacity * edge * (.30 + .52 * liquid);
        gl_FragColor = vec4(vec3(min(shade, .65)), alpha);
      }
    `
  }));
  surface.name = 'water-surface'; surface.renderOrder = -2;
  surface.frustumCulled = false; model.add(surface);

  // Two tiny, short, sideways arcs imply shallow water on solid ground.
  const dropGeometry = new THREE.SphereGeometry(1, 12, 10);
  const dropMaterial = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 viewNormal;
      void main() {
        viewNormal = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float opacity;
      varying vec3 viewNormal;
      void main() {
        vec3 normal = normalize(viewNormal);
        float shine = pow(max(0.0, dot(normal, normalize(vec3(-.3, .4, 1.0)))), 10.0);
        gl_FragColor = vec4(vec3(.22 + .52 * shine), opacity * .75);
      }
    `
  });
  const drops = Array.from({length: reduced ? 1 : 2}, (_, i) => {
    const mesh = new THREE.Mesh(dropGeometry, dropMaterial);
    mesh.name = 'water-shallow-drop-' + (i + 1); model.add(mesh); return mesh;
  });
  let lastTime = 0, lastImpactAge = -1, lastMorph = 0, visibleDroplets = 0;
  let cavityDepth = 0, jetHeight = 0, phase = 'undisturbed';
  function update({time = 0, impactAge = -1, morph = 0}) {
    lastTime = time; lastImpactAge = impactAge; lastMorph = clamp(morph);
    const opacity = 1 - smooth(lastMorph), age = Math.max(0, impactAge);
    const cavityEnvelope = impactAge < 0 ? 0 : smooth(age / .04) * (1 - smooth((age - .10) / .18));
    const shoulderEnvelope = impactAge < 0 ? 0 : smooth((age - .035) / .08) * (1 - smooth((age - .16) / .21));
    cavityDepth = .014 * cavityEnvelope; jetHeight = .065 * shoulderEnvelope;
    phase = opacity === 0 ? 'complete' : lastMorph > 0 ? 'water-to-rail'
      : impactAge < 0 ? 'undisturbed' : age < .3 ? 'shallow-impact' : 'outward-ripples';
    model.visible = opacity > 0;
    uniforms.time.value = time; uniforms.impactAge.value = impactAge; uniforms.opacity.value = opacity;
    uniforms.cavityDepth.value = cavityDepth; uniforms.jetHeight.value = jetHeight;
    visibleDroplets = 0;
    drops.forEach((drop, i) => {
      const age = impactAge - .07 - i * .035;
      const angle = i === 0 ? 1.05 : 3.9, radius = .14 + Math.max(0, age) * .55;
      const height = .015 + .85 * age - 5.0 * age * age;
      drop.position.set(Math.cos(angle) * radius, height * motionScale, Math.sin(angle) * radius);
      drop.scale.set(.0095, .013, .0095);
      drop.visible = age >= 0 && height > .005 && opacity > 0;
      if (drop.visible) visibleDroplets++;
    });
  }
  function reset() {update({time: 0, impactAge: -1, morph: 0});}
  reset();
  return {model, update, reset, getState: () => ({
    visible: model.visible, time: lastTime, impactAge: lastImpactAge, morph: lastMorph,
    phase, opacity: uniforms.opacity.value, cavityDepth: cavityDepth * motionScale,
    jetHeight: jetHeight * motionScale, rippleRadius: Math.max(0, lastImpactAge) * 1.55 + .14,
    crownVisible: false, visibleDroplets, puddleRadius, finite: true,
    droplets: drops.filter(drop => drop.visible).map(drop => ({position: drop.position.toArray(), radius: drop.scale.x}))
  })};
}
