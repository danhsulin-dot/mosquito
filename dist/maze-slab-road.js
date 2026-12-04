// A narrow path of individually raised, irregular solid flagstones.
export function createSlabRoad(THREE, {sample, startDistance = 32, endDistance = 50, reduced = false, marbleRadius = .085} = {}) {
  if (typeof sample !== 'function') throw new Error('Slab road requires a route sampler.');
  const model = new THREE.Group(); model.name = 'rising-natural-flagstone-path';
  const clamp = n => Math.max(0, Math.min(1, n));
  const ease = n => {n = clamp(n); return n * n * (3 - 2 * n);};
  const noise = n => {const value = Math.sin(n * 127.1 + 311.7) * 43758.5453; return value - Math.floor(value);};
  const lead = 2.4, gap = .018, taperLength = Math.min(4, endDistance - startDistance);
  const widthAt = distance => {
    const naturalWidth = 1.40 + .07 * Math.sin((distance - startDistance) * 1.73 + .4);
    return naturalWidth + (1.46 - naturalWidth) * ease((distance - endDistance + taperLength) / Math.max(.001, taperLength));
  };
  const rowCount = Math.max(1, Math.round((endDistance - startDistance) / .62));
  const weights = Array.from({length: rowCount}, (_, i) => .88 + .24 * noise(i + 19));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  // Neighbouring stones share a broken transverse joint, so the natural outline
  // does not open a hole below the central route.
  const profiles = Array.from({length: rowCount + 1}, (_, i) => ({count: Math.floor(noise(i * 7 + 8) * 3), id: i}));
  profiles[rowCount].count = 0;
  for (let i = 0; i < rowCount; i++) if (!profiles[i].count && !profiles[i + 1].count) profiles[i].count = 1;
  for (const profile of profiles) {
    const i = profile.id, slope = i === rowCount ? 0 : (noise(i + 100) - .5) * .25;
    const left = i === rowCount ? 0 : slope * -1.3 + (noise(i + 210) - .5) * .10;
    const right = i === rowCount ? 0 : slope * 1.3 + (noise(i + 220) - .5) * .10;
    profile.nodes = profile.count === 0 ? [[-1.3, slope * -1.3], [1.3, slope * 1.3]]
      : profile.count === 1 ? [[-1.3, left], [0, 0], [1.3, right]]
      : [[-1.3, left], [-.25, -.25 * slope], [.25, .25 * slope], [1.3, right]];
  }
  function joint(profile, z) {
    const nodes = profile.nodes;
    for (let i = 1; i < nodes.length; i++) if (z <= nodes[i][0]) {
      const a = nodes[i - 1], b = nodes[i], t = (z - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
    return nodes[nodes.length-1][1];
  }
  function jointPoints(profile, left, right) {
    return [[left, joint(profile, left)], ...profile.nodes.filter(point => point[0] > left && point[0] < right), [right, joint(profile, right)]];
  }
  // The threshold is shared by the solid surface, its outline and its released
  // grains: the grains lift from the very material that disappears.
  const dissolveShader = `
    uniform float dissolve, slabDepth;
    varying vec3 stonePosition;
    float stoneHash(vec2 cell) {
      return fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453);
    }
    float stoneGrain(vec3 p) {
      vec2 grainUv=(p.xz+p.y*vec2(0.73,1.37))*112.0;
      vec2 cell=floor(grainUv),f=fract(grainUv);f=f*f*(3.0-2.0*f);
      float grain=mix(mix(stoneHash(cell),stoneHash(cell+vec2(1.0,0.0)),f.x),
        mix(stoneHash(cell+vec2(0.0,1.0)),stoneHash(cell+vec2(1.0)),f.x),f.y);
      float front=clamp(p.x/max(0.01,slabDepth)+0.5,0.0,1.0);
      return (1.0-front)*0.72+grain*0.28;
    }
  `;
  const bodyMaterial = new THREE.ShaderMaterial({
    uniforms: {dissolve: {value: 0}, slabDepth: {value: 1}},
    depthWrite: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    vertexShader: `
      varying float shade;
      varying vec3 stonePosition;
      void main() {
        stonePosition=position;
        shade = normal.y > .5 ? .062 : normal.y < -.5 ? .018 : .027 + abs(normal.x) * .014;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: dissolveShader+`varying float shade; void main() {
      if(dissolve>0.0&&stoneGrain(stonePosition)<=dissolve)discard;
      gl_FragColor = vec4(vec3(shade), 1.0);
    }`
  });
  const edgeTemplate = new THREE.ShaderMaterial({
    uniforms: {dissolve: {value: 0}, slabDepth: {value: 1}, opacity: {value: .95}},
    transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
    vertexShader: `varying vec3 stonePosition; void main() {
      stonePosition=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
    }`,
    fragmentShader: dissolveShader+`uniform float opacity; void main() {
      if(dissolve>0.0&&stoneGrain(stonePosition)<=dissolve)discard;
      gl_FragColor=vec4(vec3(1.0),opacity);
    }`
  });
  const particleTemplate = new THREE.ShaderMaterial({
    uniforms: {dissolve: {value: 0}, slabDepth: {value: 1}, opacity: {value: 0},
      pixelRatio: {value: Math.min(globalThis.devicePixelRatio || 1, 2)}},
    transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
    blending: THREE.AdditiveBlending,
    vertexShader: dissolveShader.replace('varying vec3 stonePosition;','')+`
      attribute vec3 grainSeed;
      uniform float opacity,pixelRatio;
      varying float grainAlpha;
      void main() {
        float release=stoneGrain(position);
        float age=max(0.0,dissolve-release)*3.4;
        vec3 p=position;
        p.x+=(1.45+grainSeed.x*1.65)*age+0.22*age*age;
        p.y+=(0.22+grainSeed.y*0.85)*age+0.13*age*age;
        p.z+=(position.z*0.65+(grainSeed.z-0.5)*1.15)*age;
        p.y+=sin(age*3.2+grainSeed.z*9.0)*0.045*min(1.0,age);
        vec4 view=modelViewMatrix*vec4(p,1.0);
        float depth=-view.z;
        grainAlpha=opacity*smoothstep(0.0,0.035,age)
          *(1.0-smoothstep(2.8,4.3,age))*step(release,dissolve)
          *smoothstep(0.12,0.65,depth)*(0.48+grainSeed.y*0.52);
        gl_PointSize=pixelRatio*clamp(1.05+grainSeed.x*0.75+0.6/max(0.4,depth),1.1,2.8);
        gl_Position=projectionMatrix*view;
      }
    `,
    fragmentShader: `varying float grainAlpha; void main() {
      float circle=1.0-smoothstep(0.15,0.5,length(gl_PointCoord-0.5));
      if(grainAlpha*circle<0.002)discard;
      gl_FragColor=vec4(vec3(1.0),grainAlpha*circle);
    }`
  });
  function geometryFor(outline, thickness, last) {
    const points = [], lines = [], half = thickness / 2;
    const top = outline.map(p => new THREE.Vector3(p[0], half, p[1]));
    const bottom = outline.map((p, i) => {
      const bevel = .965 + .025 * noise(i * 4 + thickness * 100);
      return new THREE.Vector3(p[0] * bevel, -half, p[1] * bevel);
    });
    const push = (a, b, c) => points.push(...a.toArray(), ...b.toArray(), ...c.toArray());
    const line = (a, b) => lines.push(...a.toArray(), ...b.toArray());
    const topCentre = new THREE.Vector3(0, half, 0), bottomCentre = new THREE.Vector3(0, -half, 0);
    const maxX = Math.max(...outline.map(p => p[0]));
    for (let i = 0; i < top.length; i++) {
      const j = (i + 1) % top.length;
      push(topCentre, top[i], top[j]); push(bottomCentre, bottom[j], bottom[i]);
      push(top[i], bottom[i], bottom[j]); push(top[i], bottom[j], top[j]);
      const seamEdge = last && top[i].x >= maxX - .000001 && top[j].x >= maxX - .000001;
      if (!seamEdge) {line(top[i], top[j]); line(bottom[i], bottom[j]);}
      if (!(last && top[i].x >= maxX - .000001)) line(top[i], bottom[i]);
    }
    const body = new THREE.BufferGeometry();
    body.setAttribute('position', new THREE.Float32BufferAttribute(points, 3)); body.computeVertexNormals();
    const edges = new THREE.BufferGeometry(); edges.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    return {body, edges};
  }
  function grainsFor(outline, thickness, index) {
    const vertices=[],seeds=[],half=thickness/2;
    const count=reduced?280:620;
    const triangleAreas=outline.map((p,i)=>{
      const q=outline[(i+1)%outline.length];return Math.abs(p[0]*q[1]-q[0]*p[1])/2;
    });
    const totalArea=triangleAreas.reduce((a,b)=>a+b,0);
    for(let i=0;i<count;i++) {
      const id=index*count+i;
      let choice=noise(id*7.1+501)*totalArea,triangle=0;
      while(triangle<triangleAreas.length-1&&choice>triangleAreas[triangle])choice-=triangleAreas[triangle++];
      const p=outline[triangle],q=outline[(triangle+1)%outline.length];
      let a=Math.sqrt(noise(id*5.7+511)),b=noise(id*3.1+521);
      let x=a*((1-b)*p[0]+b*q[0]),z=a*((1-b)*p[1]+b*q[1]),y=half;
      // Edge grains make the white outline unthread before the dark face opens.
      if(i%4===0) {
        const edge=Math.floor(noise(id*2.3+533)*outline.length),u=noise(id*8.1+541);
        const e=outline[edge],f=outline[(edge+1)%outline.length];
        x=e[0]+(f[0]-e[0])*u;z=e[1]+(f[1]-e[1])*u;
        y=i%8===0?half:half-thickness*noise(id*4.9+551);
      }
      vertices.push(x,y+.0001,z);
      seeds.push(noise(id*1.7+561),noise(id*6.3+571),noise(id*9.1+581));
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('grainSeed',new THREE.Float32BufferAttribute(seeds,3));
    return geometry;
  }

  const rows = [], slabs = [];
  const up = new THREE.Vector3(0, 1, 0), forward = new THREE.Vector3(), side = new THREE.Vector3(), basis = new THREE.Matrix4();
  let cursor = startDistance;
  for (let i = 0; i < rowCount; i++) {
    const last = i === rowCount - 1, first = i === 0;
    const end = last ? endDistance : cursor + (endDistance - startDistance) * weights[i] / weightSum;
    const front = cursor + (first ? 0 : gap / 2), back = end - (last ? 0 : gap / 2);
    const depth = back - front, distance = (front + back) / 2;
    const taper = ease((distance - endDistance + taperLength) / Math.max(.001, taperLength));
    const width = last ? 1.46 : Math.max(1.30 * (1 - taper) + 1.46 * taper, Math.min(1.50, widthAt(distance) + (noise(i + 33) - .5) * .06));
    const offset = last ? 0 : .065 * Math.sin(i * 2.17 + .5) * (1 - taper);
    const left = offset - width / 2, right = offset + width / 2;
    const frontPoints = jointPoints(profiles[i], left, right).map(([z, x]) => [-depth / 2 + x, z - offset]);
    const backPoints = jointPoints(profiles[i + 1], left, right).reverse().map(([z, x]) => [depth / 2 + x, z - offset]);
    const rightMid = [(frontPoints[frontPoints.length-1][0] + backPoints[0][0]) / 2 + (noise(i + 410) - .5) * .10, right - offset - (.02 + .065 * noise(i + 420))];
    const leftMid = [(frontPoints[0][0] + backPoints[backPoints.length-1][0]) / 2 + (noise(i + 430) - .5) * .10, left - offset + (.02 + .065 * noise(i + 440))];
    const outline = [...frontPoints, rightMid, ...backPoints, leftMid];
    const thickness = .09 + .06 * noise(i * 7 + 44);
    const pose = sample(last ? endDistance : distance), normal = pose.normal.clone().normalize();
    forward.copy(pose.tangent).addScaledVector(normal, -pose.tangent.dot(normal)).normalize();
    side.copy(forward).cross(normal).normalize(); basis.makeBasis(forward, normal, side);
    const baseQuaternion = new THREE.Quaternion().setFromRotationMatrix(basis);
    const surface = pose.surface.clone(); if (last) surface.addScaledVector(forward, -depth / 2);
    const targetTop = surface.clone().addScaledVector(side, offset), targetPosition = targetTop.clone().addScaledVector(normal, -thickness / 2);
    const geometry = geometryFor(outline, thickness, last), group = new THREE.Group();
    group.name = 'natural-flagstone-' + i;
    const stoneMaterial=bodyMaterial.clone();stoneMaterial.uniforms.slabDepth.value=depth;
    const body = new THREE.Mesh(geometry.body, stoneMaterial); body.name = 'irregular-thick-stone-body'; body.renderOrder = -1;
    const edgeMaterial=edgeTemplate.clone();edgeMaterial.uniforms.slabDepth.value=depth;
    const edges = new THREE.LineSegments(geometry.edges, edgeMaterial); edges.name = 'natural-stone-outer-edges'; edges.renderOrder = 1;
    const grainMaterial=particleTemplate.clone();grainMaterial.uniforms.slabDepth.value=depth;
    const grains=new THREE.Points(grainsFor(outline,thickness,i),grainMaterial);
    grains.name='stone-surface-released-grains';grains.frustumCulled=false;grains.renderOrder=2;grains.visible=false;
    group.add(body, edges, grains); model.add(group);
    const slab = {id: i, row: i, column: 0, central: true, width, depth, thickness, front, back, outline,
      vertexCount: outline.length, progress: 0, state: 'hidden', delay: .025 + .15 * noise(i * 5 + 9),
      duration: (reduced ? .40 : .63) + .16 * noise(i * 3 + 21), riseDepth: 1.08 + .22 * noise(i * 4 + 18),
      tilt: new THREE.Vector3((noise(i + 71) - .5) * .90, (noise(i + 81) - .5) * .10, (noise(i + 91) - .5) * .96),
      normal, baseQuaternion, targetTop, targetPosition, position: targetPosition.clone(), topPosition: targetTop.clone(),
      seam: last, reveal: 0, liftOffset: -1.2, group, edgeMaterial,stoneMaterial,grainMaterial,grains,body,edges,
      dissolve: 0,dissolveAt:endDistance-5.6+(endDistance-distance)*.5};
    const row = {id: i, start: cursor, end, width, columns: 1, triggerAt: null, slabs: [slab]};
    rows.push(row); slabs.push(slab); cursor = end;
  }
  const tiltEuler = new THREE.Euler(), tiltQuaternion = new THREE.Quaternion();
  let furthestDistance = -Infinity, lastDistance = 0, lastTime = null, triggerCount = 0;
  let triggeredRows = 0, triggeredSlabs = 0, risingSlabs = 0, settledSlabs = 0;
  let dissolvingSlabs=0,dissolvedSlabs=0,visibleDissolveParticles=0;
  function trigger(row, time) {
    if (row.triggerAt !== null) return;
    row.triggerAt = time; triggeredRows++; triggeredSlabs++; triggerCount++;
  }
  function paint(time) {
    risingSlabs = 0; settledSlabs = 0;dissolvingSlabs=0;dissolvedSlabs=0;visibleDissolveParticles=0;
    for (const slab of slabs) {
      const row = rows[slab.row], shown = row.triggerAt !== null; slab.group.visible = shown;
      if (shown) {
        const elapsed = time - row.triggerAt - slab.delay;
        const start = row.start - lead + slab.delay * .55;
        const maturity = ease((furthestDistance - start) / Math.max(.1, row.start - .18 - start));
        slab.progress = Math.max(slab.progress, ease(elapsed / slab.duration), maturity);
        slab.state = slab.progress >= .99999 ? 'settled' : 'rising';
        slab.reveal = Math.max(ease(elapsed / .10), slab.progress > .99 ? 1 : slab.progress * .85);
        slab.liftOffset = -slab.riseDepth * (1 - slab.progress)
          + (.91 + .12 * noise(slab.id * 3 + 108)) * Math.sin(Math.PI * slab.progress);
        slab.position.copy(slab.targetPosition).addScaledVector(slab.normal, slab.liftOffset);
        tiltEuler.set(slab.tilt.x * (1 - slab.progress), slab.tilt.y * (1 - slab.progress), slab.tilt.z * (1 - slab.progress));
        tiltQuaternion.setFromEuler(tiltEuler); slab.group.quaternion.copy(slab.baseQuaternion).multiply(tiltQuaternion);
        if (slab.state === 'settled') settledSlabs++; else risingSlabs++;
      } else {
        slab.state = 'hidden'; slab.reveal = 0; slab.liftOffset = -slab.riseDepth;
        slab.position.copy(slab.targetPosition).addScaledVector(slab.normal, slab.liftOffset);
        slab.group.quaternion.copy(slab.baseQuaternion);
      }
      slab.group.position.copy(slab.position);
      slab.dissolve=Math.max(0,(lastDistance-slab.dissolveAt)/4.4);
      slab.stoneMaterial.uniforms.dissolve.value=slab.dissolve;
      slab.edgeMaterial.uniforms.dissolve.value=slab.dissolve;
      slab.edgeMaterial.uniforms.opacity.value=.95*slab.reveal;
      slab.grainMaterial.uniforms.dissolve.value=slab.dissolve;
      slab.grainMaterial.uniforms.opacity.value=.9*slab.reveal;
      slab.grainMaterial.uniforms.pixelRatio.value=Math.min(globalThis.devicePixelRatio||1,2);
      slab.body.visible=slab.edges.visible=slab.dissolve<1;
      slab.grains.visible=shown&&slab.dissolve>0&&slab.dissolve<2.27;
      if(shown&&slab.dissolve>0) {
        if(slab.dissolve<1)dissolvingSlabs++;else dissolvedSlabs++;
        if(slab.grains.visible)visibleDissolveParticles+=slab.grains.geometry.attributes.position.count;
      }
      slab.topPosition.copy(up).applyQuaternion(slab.group.quaternion).multiplyScalar(slab.thickness / 2).add(slab.position);
    }
    model.visible = triggeredSlabs > 0;
  }
  function reset() {
    for (const row of rows) row.triggerAt = null;
    for (const slab of slabs) {slab.progress = 0; slab.state = 'hidden'; slab.reveal = 0;slab.dissolve=0;}
    furthestDistance = -Infinity; lastDistance = 0; lastTime = null; triggerCount = 0; triggeredRows = 0; triggeredSlabs = 0;
    paint(0);
  }
  function update({time = 0, distance = 0, velocity = 0} = {}) {
    if (!Number.isFinite(distance) || !Number.isFinite(time)) return;
    if (lastTime !== null && time < lastTime - .02) reset();
    if (distance > furthestDistance + .00001) {
      furthestDistance = distance;
      for (const row of rows) if (row.start <= furthestDistance + lead) trigger(row, time);
    }
    lastDistance = distance; lastTime = time; paint(time);
  }
  function seek(distance, time = 0) {
    reset(); lastDistance = distance; furthestDistance = distance; lastTime = time;
    for (const row of rows) if (row.start <= distance + .18 || distance >= endDistance) {
      trigger(row, time - 2); row.slabs[0].progress = 1;
    }
    paint(time);
  }
  function supported(distance) {
    if (distance < startDistance || distance > endDistance) return true;
    const row = rows.find(row => distance >= row.start - .000001 && distance <= row.end + .000001);
    return !!row && row.slabs[0].progress >= .99999;
  }
  reset();
  return {model, update, reset, seek, getState: () => ({
    startDistance, endDistance, lead, rowCount, slabCount: slabs.length, triggerCount, triggeredRows, triggeredSlabs,
    risingSlabs, settledSlabs, furthestDistance: Number.isFinite(furthestDistance) ? furthestDistance : null, lastDistance,
    dissolveStart:endDistance-5.6,dissolvingSlabs,dissolvedSlabs,visibleDissolveParticles,
    roadWidthAtBall: widthAt(lastDistance), startWidth: widthAt(startDistance), endWidth: 1.46, gap,
    style: 'natural-irregular-flagstones', thicknessMin: Math.min(...slabs.map(slab => slab.thickness)), thicknessMax: Math.max(...slabs.map(slab => slab.thickness)),
    underBallSettled: supported(lastDistance), occupiedAhead: supported(Math.min(endDistance, lastDistance + marbleRadius)),
    rows: rows.map(row => ({id: row.id, start: row.start, end: row.end, width: row.width, columns: 1,
      triggeredAt: row.triggerAt, state: row.slabs[0].state})),
    slabs: slabs.map(slab => ({id: slab.id, row: slab.row, column: 0, central: true, vertexCount: slab.vertexCount,
      outline: slab.outline.map(point => [...point]), position: slab.position.toArray(), topPosition: slab.topPosition.toArray(), targetTop: slab.targetTop.toArray(),
      size: [slab.depth, slab.thickness, slab.width], thickness: slab.thickness, progress: slab.progress, liftOffset: slab.liftOffset,
      state: slab.state, triggeredAt: rows[slab.row].triggerAt, endSeam: slab.seam, front: slab.front, back: slab.back,
      dissolve:Math.min(1,slab.dissolve),particleCount:slab.grains.geometry.attributes.position.count}))
  })};
}
