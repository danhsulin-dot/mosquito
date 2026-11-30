// A charcoal ribbon outlined by two silver threads, with a soft white bead.
export function createLuminousRail(THREE,{waterSpan=0,travelSpan=338.5,visibleRail=true,curveScale=1}={}) {
  const model = new THREE.Group();
  const span=Number.isFinite(travelSpan)?Math.max(.001,travelSpan):338.5;
  const count=Math.max(240,Math.round(span*1800/338.5)),halfWidth=.73,marbleRadius=.085;
  const showRail=visibleRail!==false;
  const bendScale=Number.isFinite(curveScale)?Math.max(0,curveScale):1;
  const tau = Math.PI * 2, up = new THREE.Vector3(0, 1, 0);
  const smooth = n => { const t = Math.max(0, Math.min(1, n)); return t * t * (3 - 2 * t); };
  const center = x => {
    const envelope = smooth(x / 9) * smooth((span - 24 - x) / 26);
    return new THREE.Vector3(x,
      bendScale * envelope * (1.05 * (1 - Math.cos(x * tau / 32)) + .27 * (1 - Math.cos(x * tau / 19))),
      bendScale * envelope * (2.65 * Math.sin(x * tau / 46) + 1.35 * Math.sin(x * tau / 78)));
  };
  const sections = Array.from({ length: count + 1 }, (_, i) => {
    const x = span * i / count;
    const tangent = center(Math.min(span, x + .01)).sub(center(Math.max(0, x - .01))).normalize();
    const side = tangent.clone().cross(up).normalize();
    return { surface: center(x), side, normal: side.clone().cross(tangent).normalize() };
  });
  const railTrack = sections.map(({ surface, normal }) =>
    ({ surface, normal, position: surface.clone().addScaledVector(normal, marbleRadius) }));
  const safeWaterSpan=Number.isFinite(waterSpan)?Math.max(0,waterSpan):0;
  let track=railTrack,waterLength=0;
  if(safeWaterSpan>0) {
    // The water approach is motion metadata only. Its shared endpoint is the
    // first point of the solid ribbon, so the visible rail geometry stays put.
    const waterSegments=180;
    const waterSamples=Array.from({length:waterSegments+1},(_,i)=>{
      const t=i/waterSegments;
      const surface=new THREE.Vector3(-safeWaterSpan*(1-t),0,
        .8*Math.sin(tau*t)*Math.pow(Math.sin(Math.PI*t),2));
      const normal=up.clone();
      return {surface,normal,position:surface.clone().addScaledVector(normal,marbleRadius)};
    });
    // Reuse the rail's exact first sample rather than duplicating the seam.
    waterSamples[waterSegments]=railTrack[0];
    for(let i=1;i<waterSamples.length;i++)
      waterLength+=waterSamples[i].position.distanceTo(waterSamples[i-1].position);
    track=waterSamples.slice(0,-1).concat(railTrack);
  }

  function strip(left, right, elevation, material) {
    const positions = [], uv = [], indices = [];
    sections.forEach(({ surface, side, normal }, i) => {
      for (const [offset, across] of [[left, 0], [right, 1]]) {
        const p = surface.clone().addScaledVector(side, offset).addScaledVector(normal, elevation);
        positions.push(p.x, p.y, p.z);
        uv.push(across, i / count);
      }
      const a = 2 * i;
      if (i < count) indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(geometry, material);
    model.add(mesh);
    return mesh;
  }
  const ribbonVertex = `
      varying float across;
      varying float depth;
      void main() {
        vec4 point = modelViewMatrix * vec4(position, 1.0);
        across = (uv.x - 0.5) * 2.0;
        depth = -point.z;
        gl_Position = projectionMatrix * point;
      }
    `;
  const ribbonMaterial = {
    side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: ribbonVertex,
    uniforms: {reveal: {value: showRail?1:0}}
  };
  if(showRail) {
    const surface = strip(-halfWidth, halfWidth, 0, new THREE.ShaderMaterial({
      ...ribbonMaterial,
      depthWrite: true,
      fragmentShader: `
        uniform float reveal;
        varying float depth;
        void main() {
          if (reveal <= 0.0) discard;
          float shade = mix(0.071, 0.10, smoothstep(25.0, 90.0, depth));
          gl_FragColor = vec4(vec3(shade), reveal);
        }
      `
    }));
    surface.renderOrder = -1;
    const thread = new THREE.ShaderMaterial({
      ...ribbonMaterial,
      fragmentShader: `
        uniform float reveal;
        varying float across;
        varying float depth;
        void main() {
          float wide = exp(-18.0 * across * across) * 0.16;
          float core = exp(-240.0 * across * across) * 0.82;
          gl_FragColor = vec4(vec3(0.89), (wide + core) * exp(-0.040 * depth) * reveal);
        }
      `
    });
    for (const side of [-1, 1]) {
      const edge = side * halfWidth;
      strip(edge - .105, edge + .105, .009, thread).renderOrder = 1;
    }
  }

  const marble = new THREE.Mesh(new THREE.SphereGeometry(marbleRadius, 32, 24),
    new THREE.ShaderMaterial({
      uniforms: {waterAmount:{value:0},waterLine:{value:0},waterRadius:{value:marbleRadius}},
      vertexShader: `
        varying vec3 facing;
        varying float worldHeight;
        void main() {
          facing = normalMatrix * normal;
          worldHeight = (modelMatrix * vec4(position, 1.0)).y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 facing;
        varying float worldHeight;
        uniform float waterAmount, waterLine, waterRadius;
        void main() {
          float submergedLine = waterLine - (1.0 - waterAmount) * waterRadius;
          if (waterAmount > 0.0001 && worldHeight < submergedLine) discard;
          vec3 n = normalize(facing);
          float shade = smoothstep(0.02, 0.76, n.z + n.y * 0.12);
          gl_FragColor = vec4(vec3(mix(0.68, 1.0, shade)), 1.0);
        }
      `
    }));
  const glow = document.createElement('canvas');
  glow.width = glow.height = 128;
  const ctx = glow.getContext('2d');
  const feather = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  feather.addColorStop(0, 'rgba(255,255,255,.78)');
  feather.addColorStop(.32, 'rgba(255,255,255,.32)');
  feather.addColorStop(.63, 'rgba(255,255,255,.08)');
  feather.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = feather;
  ctx.fillRect(0, 0, 128, 128);
  const glowMap = new THREE.CanvasTexture(glow);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowMap, transparent: true, depthWrite: false, opacity: .48, toneMapped: false
  }));
  halo.scale.setScalar(.60);
  halo.renderOrder = 2;
  marble.add(halo);
  const reflection = new THREE.Mesh(new THREE.PlaneGeometry(.75, 1.13),
    new THREE.MeshBasicMaterial({
      map: glowMap, transparent: true, depthWrite: false, opacity: .16,
      side: THREE.DoubleSide, toneMapped: false
    }));
  reflection.renderOrder = 1;
  model.add(marble, reflection);
  return { model, marble, marbleRadius, reflection, track, railTrack, waterLength, visibleRail:showRail,
    setWaterContact(amount,line=0) {
      marble.material.uniforms.waterAmount.value = Math.max(0,Math.min(1,amount));
      marble.material.uniforms.waterLine.value = line;
    },
    setReveal(value) {ribbonMaterial.uniforms.reveal.value = showRail?Math.max(0,Math.min(1,value)):0;} };
}
