export function createMazeGate(THREE,surface,tangent,{visibleRails=true}={}) {
  const model = new THREE.Group();
  const advance = 1.35;
  model.position.copy(surface).addScaledVector(tangent, advance);
  model.rotation.y = Math.atan2(tangent.x, tangent.z);
  const center = new THREE.Vector3(0, 1.1, 0).applyEuler(model.rotation).add(model.position);
  const fade = { value: 0 }, power = { value: 0 };
  const vertexShader = `
    varying vec2 point;
    void main() {
      point = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }
  `;
  const glow = fragmentShader => new THREE.ShaderMaterial({
    uniforms: { fade, power }, vertexShader, fragmentShader,
    transparent: true, depthWrite: false, side: THREE.DoubleSide
  });
  const door = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.4), glow(`
    varying vec2 point;
    uniform float fade, power;
    void main() {
      vec2 p = (point - .5) * 5.4;
      vec2 q = abs(p) - vec2(.73, 1.08);
      float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .042;
      float core = 1. - smoothstep(-.014, .03, d);
      float spill = exp(-7.7 * max(d, 0.)) * (.25 + power * .15)
        + exp(-2.85 * max(d, 0.)) * (.08 + power * .08);
      gl_FragColor = vec4(1., 1., 1., fade * max(core, spill));
    }
  `));
  door.position.y = 1.12;
  door.renderOrder = 4;
  model.add(door);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 8.5), glow(`
    varying vec2 point;
    uniform float fade, power;
    void main() {
      vec2 p = (point - .5) * 2.;
      float glow = exp(-4.8 * p.x*p.x - 9.8 * p.y*p.y);
      gl_FragColor = vec4(.92, .94, .95, glow * fade * (.28 + .36 * power));
    }
  `));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, .011, -.7);
  floor.renderOrder = 3;
  model.add(floor);
  const showRails=visibleRails!==false;
  let thread=null;
  if(showRails) {
    const rails = new THREE.BufferGeometry();
    rails.setAttribute('position', new THREE.Float32BufferAttribute([
      -.73,.013,-advance, -.73,.013,0, .73,.013,-advance, .73,.013,0
    ], 3));
    thread = new THREE.LineBasicMaterial({color: 0xaaaaaa, transparent: true, opacity: 0});
    model.add(new THREE.LineSegments(rails, thread));
  }
  model.visible = false;
  return { model, center, advance, update(opacity, flare = 0) {
    model.visible = opacity > 0;
    fade.value = opacity;
    power.value = flare;
    if(thread)thread.opacity=opacity*.58;
  },getState:()=>({visible:model.visible,opacity:fade.value,flare:power.value,visibleRails:showRails}) };
}
