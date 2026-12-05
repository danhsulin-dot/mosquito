import {createParticleFilm} from './maze-particle-film.js?v=145';
// Silver particles accompany the final stretch of the ribbon.
export function createMazeLandscape(THREE,track,{direct=false}={}) {
  const model = new THREE.Group();
  model.name = 'Rail particles';
  const mobile = matchMedia('(pointer:coarse)').matches;
  const routeStart=direct?0:168;
  const uniforms = {
    progress: { value: 0 }, time: { value: 0 },
    sceneOpacity:{value:1},routeStart:{value:routeStart},
    pixelRatio: { value: Math.min(devicePixelRatio || 1, 2) },
    videoTexture:{value:null},videoEnabled:{value:0},videoAspect:{value:16/9},
    videoClarity:{value:0},videoOpacity:{value:0},videoAssemble:{value:0},videoDefinition:{value:0},
    videoFocus:{value:new THREE.Vector2(.5,.5)},
    filmViewport:{value:new THREE.Vector2(Math.max(1,innerWidth),Math.max(1,innerHeight))},
    imageGrid:{value:new THREE.Vector2(1,1)}
  };
  // Preserve the existing final particle arrangement on each viewport class.
  let seed = mobile ? 3390253320 : 2255831658;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const point = (x, y, z) => [x, y, z];
  const addGrain = (vertices, grains, position, layer) => {
    vertices.push(...position);
    grains.push(random(), random(), random(), layer);
  };
  const xEnd = track[track.length-1].surface.x;
  const routePixels = new Float32Array(track.length * 4);
  track.forEach(({surface},i)=>{
    routePixels[i*4]=surface.x;
    routePixels[i*4+1]=surface.y;
    routePixels[i*4+2]=surface.z;
    routePixels[i*4+3]=1;
  });
  const routeTexture = new THREE.DataTexture(routePixels,track.length,1,THREE.RGBAFormat,THREE.FloatType);
  routeTexture.minFilter=routeTexture.magFilter=THREE.NearestFilter;
  routeTexture.needsUpdate=true;
  uniforms.routeTexture={value:routeTexture};
  uniforms.routeSamples={value:track.length};
  uniforms.routeEnd={value:xEnd};
  const routeRange=Math.max(.001,xEnd+1.65-routeStart);
  const routeShader = [
    'uniform sampler2D routeTexture;',
    'uniform float routeSamples, routeEnd, routeStart;',
    'vec3 routeAt(float x) {',
    '  float index=clamp(x/routeEnd,0.0,1.0)*(routeSamples-1.0);',
    '  float a=floor(index);',
    '  vec3 first=texture2D(routeTexture,vec2((a+0.5)/routeSamples,0.5)).xyz;',
    '  vec3 next=texture2D(routeTexture,vec2((min(a+1.0,routeSamples-1.0)+0.5)/routeSamples,0.5)).xyz;',
    '  return mix(first,next,fract(index));',
    '}',
    'vec3 funnel(float x, float height, float lateral) {',
    '  vec3 road=routeAt(x);',
    '  float close=smoothstep(routeEnd-34.0,routeEnd+1.35,x);',
    '  vec3 destination=routeAt(routeEnd);',
    '  return vec3(x,mix(road.y+height,destination.y+0.30+height*0.68,close),',
    '    mix(road.z+lateral,destination.z+lateral*0.72,close));',
    '}'
  ].join('\n');
  const sampleVideoShader=[
    'uniform sampler2D videoTexture;',
    'uniform float videoEnabled,videoAspect,videoClarity,videoOpacity,videoAssemble,videoDefinition;',
    'uniform vec2 filmViewport,videoFocus;',
    'varying vec2 videoUv;',
    'vec3 particleVideoColour(vec3 silver) {',
    '  float aspect=filmViewport.x/filmViewport.y;',
    '  vec2 scale=vec2(min(1.0,aspect/videoAspect),min(1.0,videoAspect/aspect));',
    '  vec2 uv=clamp((videoUv-0.5)*scale+videoFocus,0.0,1.0);',
    '  vec3 colour=texture2D(videoTexture,uv).rgb;',
    '  return mix(silver,colour,videoEnabled*videoOpacity*(0.45+0.55*videoClarity));',
    '}'
  ].join('\n');
  function dust(vertices, grains) {
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('seed',new THREE.Float32BufferAttribute(grains,4));
    const material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      blending:THREE.AdditiveBlending,
      uniforms,toneMapped:false,
      vertexShader:routeShader + [
        'attribute vec4 seed;',
        'uniform float progress,time,pixelRatio,sceneOpacity;',
        'varying float alpha;',
        'varying vec2 videoUv;',
        'void main() {',
        '  vec3 p=position;',
        '  float density=mix(0.18,1.0,smoothstep(0.53,0.90,progress));',
        '  float terminal=step(3.5,seed.w);',
        '  float late=step(0.45,seed.x);',
        '  float nearDoor=step(4.5,seed.w);',
        '  float beginning=mix(mix(routeStart,routeEnd-52.0,late),routeEnd-mix(24.0,7.0,nearDoor),terminal);',
        '  float range=max(0.001,routeEnd+1.65-beginning);',
        '  float speed=23.0+seed.y*9.0;',
        '  float initial=(position.x-routeStart)/max(0.001,routeEnd+1.65-routeStart);',
        '  float life=fract(initial+time*speed/range);',
        '  float x=beginning+life*range;',
        '  float sheet=1.0-step(1.5,abs(seed.w));',
        '  float wave=sin(x*0.095+position.z*0.16-time*0.35)*0.56',
        '    +cos(x*0.061-position.z*0.12+seed.w)*0.31;',
        '  float height=position.y+sheet*wave',
        '    +sin(time*0.68+seed.x*9.0+x*0.10)*0.12;',
        '  p=funnel(x,height,position.z);',
        '  alpha=smoothstep(0.51,0.65,progress)',
        '    *mix(1.0,smoothstep(0.64,0.90,progress),late)',
        '    *(1.0-smoothstep(density-0.035,density+0.035,seed.z))',
        '    *smoothstep(0.0,0.025,life)*(1.0-smoothstep(0.988,1.0,life));',
        '  alpha*=mix(1.0,mix(0.83,0.48,nearDoor)*smoothstep(0.89,0.99,progress),terminal);',
        '  vec4 view=modelViewMatrix*vec4(p,1.0);',
        '  float depth=-view.z;',
        '  alpha*=(0.48+seed.x*0.52)*exp(-0.012*max(0.0,depth))',
        '    *smoothstep(0.20,1.8,depth);',
        '  alpha*=sceneOpacity;',
        '  float diameter=1.02+seed.y*0.72+1.60/max(2.0,depth)+terminal*0.15;',
        '  gl_PointSize=pixelRatio*clamp(diameter,1.15,2.6);',
        '  gl_Position=projectionMatrix*view;',
        '  videoUv=gl_Position.xy/max(0.025,gl_Position.w)*0.5+0.5;',
        '}'
      ].join('\n'),
      fragmentShader:sampleVideoShader + [
        'varying float alpha;',
        'void main() {',
        '  float roundPoint=1.0-smoothstep(0.08,0.50,length(gl_PointCoord-0.5));',
        '  float gatherFade=1.0-videoEnabled*max(smoothstep(0.05,0.85,videoAssemble),videoDefinition*0.65);',
        '  gl_FragColor=vec4(particleVideoColour(vec3(0.97)),alpha*roundPoint*gatherFade);',
        '}'
      ].join('\n')
    });
    const points=new THREE.Points(geometry,material);
    points.frustumCulled=false;model.add(points);
    return points;
  }
  const tideVertices=[],tideSeeds=[];
  for(let i=0,count=mobile?36000:78000;i<count;i++){
    const x=routeStart+random()*routeRange;
    const kind=random();
    let lateral,height,layer;
    if(kind<.37) {
      // A broad, soft band of dust follows the lower edge of the light.
      lateral=(random()+random()+random()-1.5)*18;
      const arch=.64*Math.exp(-Math.pow(lateral/9.2,2));
      height=.26+arch+(random()+random()+random()-1.5)*2.9;
      layer=1;
    } else if(kind<.83) {
      // An irregular volume above and below the gate has no split down the middle.
      lateral=(random()+random()+random()-1.5)*21;
      height=3.9+(random()+random()+random()-1.5)*15;
      layer=2;
    } else {
      const angle=random()*Math.PI*2, radius=Math.sqrt(random())*28;
      lateral=Math.cos(angle)*radius;
      height=3.8+Math.sin(angle)*radius;
      layer=3;
    }
    addGrain(tideVertices,tideSeeds,point(x,height,lateral),layer);
  }
  // Close to the door, fill its surroundings with fine dust at several depths.
  // Its wider vertical spread keeps the bright floor edge from forming two hot spots.
  for(let i=0,count=mobile?27000:46500;i<count;i++){
    const x=routeStart+random()*routeRange;
    const nearDoor=random()<.36;
    const lateral=(random()+random()+random()-1.5)*(nearDoor?6.8:15);
    const arch=.50*Math.exp(-Math.pow(lateral/7.4,2));
    const alongFloor=random()<.23;
    const spread=alongFloor?1.15:nearDoor?5.6:10.4;
    const height=.43+arch+(alongFloor?0:1.7)+(random()+random()+random()-1.5)*spread;
    addGrain(tideVertices,tideSeeds,point(x,height,lateral),nearDoor?5:4);
  }
  const tide=dust(tideVertices,tideSeeds);
  const rayVertices=[],raySeeds=[],rayEnds=[];
  for(let i=0,count=mobile?4800:9500;i<count;i++){
    const side=random()<.5?-1:1;
    const angle=random()*Math.PI*2, radius=Math.sqrt(random())*24;
    const p=point(routeStart+random()*routeRange,3.6+Math.sin(angle)*radius,Math.cos(angle)*radius);
    const seeds=[random(),random(),random(),side];
    rayVertices.push(...p,...p);raySeeds.push(...seeds,...seeds);rayEnds.push(0,1);
  }
  const rayGeometry=new THREE.BufferGeometry();
  rayGeometry.setAttribute('position',new THREE.Float32BufferAttribute(rayVertices,3));
  rayGeometry.setAttribute('seed',new THREE.Float32BufferAttribute(raySeeds,4));
  rayGeometry.setAttribute('tip',new THREE.Float32BufferAttribute(rayEnds,1));
  const rays=new THREE.LineSegments(rayGeometry,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,toneMapped:false,
    vertexShader:routeShader+[
      'attribute vec4 seed;',
      'attribute float tip;',
      'uniform float progress,time,sceneOpacity;',
      'varying float alpha;',
      'varying vec2 videoUv;',
      'void main(){',
      '  float rush=smoothstep(0.64,0.975,progress);',
      '  float late=step(0.55,seed.y);',
      '  float beginning=mix(routeStart,routeEnd-52.0,late);',
      '  float range=max(0.001,routeEnd+1.65-beginning);',
      '  float initial=(position.x-routeStart)/max(0.001,routeEnd+1.65-routeStart);',
      '  float life=fract(initial+time*(26.0+seed.y*11.0)/range);',
      '  float head=beginning+life*range;',
      '  float trail=(0.12+seed.z*0.64)*(0.30+0.70*rush);',
      '  vec3 p=funnel(head-tip*trail,position.y,position.z);',
      '  vec4 view=modelViewMatrix*vec4(p,1.0);',
      '  float depth=-view.z;',
      '  float density=mix(0.06,1.0,rush);',
      '  alpha=rush*(1.0-smoothstep(density-0.035,density+0.035,seed.x))',
      '    *mix(1.0,smoothstep(0.76,0.955,progress),late)',
      '    *smoothstep(0.0,0.03,life)*(1.0-smoothstep(0.985,1.0,life))',
      '    *(0.16+seed.z*0.38)*(1.0-tip*0.90)',
      '    *exp(-0.012*max(depth,0.0))*smoothstep(0.25,1.9,depth);',
      '  alpha*=sceneOpacity;',
      '  gl_Position=projectionMatrix*view;',
      '  videoUv=gl_Position.xy/max(0.025,gl_Position.w)*0.5+0.5;',
      '}'
    ].join('\n'),
    fragmentShader:sampleVideoShader+'\nvarying float alpha; void main(){float fade=1.0-videoEnabled*max(smoothstep(0.05,0.85,videoAssemble),videoDefinition*0.65);gl_FragColor=vec4(particleVideoColour(vec3(0.98)),alpha*fade);}'
  }));
  rays.frustumCulled=false;model.add(rays);
  const film=createParticleFilm(THREE,{uniforms,routeShader,routeStart,routeEnd:xEnd,mobile});model.add(film.model);
  let warmedUp=false,warmupPromise=null;
  function prepareViewport(width=innerWidth,height=innerHeight) {
    // Generate the complete image target array while the scene is preparing,
    // rather than making its first particle frame allocate and fill it.
    film.prepareViewport(Math.max(1,width),Math.max(1,height));
  }
  function warmup(renderer,camera,{extraModels=[]}={}) {
    if(warmupPromise)return warmupPromise;
    warmupPromise=(async()=>{
      const size=renderer.getSize(new THREE.Vector2());prepareViewport(size.x,size.y);
      const warmingScene=new THREE.Scene(),ranges=new Map();
      const target=new THREE.WebGLRenderTarget(2,2,{depthBuffer:true,stencilBuffer:false});
      const previousTarget=renderer.getRenderTarget();
      // Clones share the actual attributes and programs. A tiny draw still
      // uploads each complete attribute buffer, without evaluating 600k
      // vertices or touching the visible scene and its visibility states.
      for(const source of [model,...extraModels])source?.traverse(object=>{
        if(!object.geometry||!object.material)return;
        const copy=object.clone(false);copy.visible=true;copy.frustumCulled=false;
        warmingScene.add(copy);
        if(!ranges.has(object.geometry))ranges.set(object.geometry,{...object.geometry.drawRange});
        object.geometry.setDrawRange(0,object.isMesh?3:object.isLineSegments?2:1);
      });
      try {
        // Three compiles distinct output-colour programs for the canvas and
        // a normal render target. Prepare the real screen variant without
        // drawing to it, otherwise first visible dust can still compile late.
        renderer.setRenderTarget(null);
        const compile=async()=>{
          if(!renderer.compileAsync){renderer.compile(warmingScene,camera);return;}
          let timer;
          try {await Promise.race([renderer.compileAsync(warmingScene,camera),
            new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Shader warmup timed out')),4000);})]);}
          finally{clearTimeout(timer);}
        };
        await compile();
        renderer.setRenderTarget(target);
        await compile();
        renderer.render(warmingScene,camera);
        warmedUp=true;return true;
      } finally {
        for(const [geometry,range] of ranges)geometry.setDrawRange(range.start,range.count);
        renderer.setRenderTarget(previousTarget);target.dispose();warmingScene.clear();
      }
    })().catch(()=>false);
    return warmupPromise;
  }
  let filmTime=0;
  function setVideo({texture,aspect=16/9}={}) {
    uniforms.videoTexture.value=texture||null;
    uniforms.videoEnabled.value=texture?1:0;
    uniforms.videoAspect.value=Number.isFinite(aspect)&&aspect>0?aspect:16/9;
  }
  function updateVideo({time=0,assemble=0,clarity=0,definition=0,opacity=1,viewport=[innerWidth,innerHeight],pixelRatio=Math.min(devicePixelRatio||1,2)}={}) {
    filmTime=Number.isFinite(time)?time:0;
    uniforms.videoAssemble.value=Math.max(0,Math.min(1,assemble));
    uniforms.videoClarity.value=Math.max(0,Math.min(1,clarity));
    uniforms.videoDefinition.value=Math.max(0,Math.min(1,definition));
    uniforms.videoOpacity.value=Math.max(0,Math.min(1,opacity));
    uniforms.filmViewport.value.set(Math.max(1,viewport[0]),Math.max(1,viewport[1]));
    const screenAspect=Math.max(1,viewport[0])/Math.max(1,viewport[1]);
    const narrow=Math.max(0,Math.min(1,(1.3-screenAspect)/.4));
    const softness=narrow*narrow*(3-2*narrow);
    const assembly=uniforms.videoAssemble.value;
    const gather=assembly*assembly*(3-2*assembly);
    const cropWidth=Math.min(1,screenAspect/uniforms.videoAspect.value);
    const focus=Math.max(cropWidth/2,Math.min(1-cropWidth/2,.5+.26*softness*gather));
    uniforms.videoFocus.value.set(focus,.5);
    uniforms.pixelRatio.value=pixelRatio;
    film.update({assemble,clarity,definition,opacity,viewport});
    // Their shader alpha is already zero here; stop submitting the invisible
    // flowing field once the image has gathered.
    if(uniforms.videoEnabled.value>.5&&uniforms.videoAssemble.value>=.85){tide.visible=false;rays.visible=false;}
  }
  function clearVideo() {
    uniforms.videoEnabled.value=0;uniforms.videoTexture.value=null;
    uniforms.videoAssemble.value=0;uniforms.videoClarity.value=0;uniforms.videoOpacity.value=0;
    uniforms.videoDefinition.value=0;
    uniforms.videoFocus.value.set(.5,.5);
    filmTime=0;film.model.visible=false;
  }
  let currentProgress=0,currentDistance=0,currentElapsed=0,currentOpacity=1;
  function update(progress,distance,elapsed,opacity=1) {
    currentProgress=Number.isFinite(progress)?Math.max(0,Math.min(1,progress)):0;
    currentDistance=Number.isFinite(distance)?distance:0;
    currentElapsed=Number.isFinite(elapsed)?elapsed:0;
    currentOpacity=Number.isFinite(opacity)?Math.max(0,Math.min(1,opacity)):1;
    uniforms.progress.value=currentProgress;
    uniforms.time.value=currentElapsed;
    uniforms.sceneOpacity.value=currentOpacity;
    model.visible=currentOpacity>.001;
    tide.visible=model.visible&&currentProgress>0.51;
    rays.visible=model.visible&&currentProgress>0.64;
  }
  update(0,0,0);
  return {model,update,setVideo,updateVideo,clearVideo,prepareViewport,warmup,getState:()=>({
    opacity:currentOpacity,progress:currentProgress,distance:currentDistance,elapsed:currentElapsed,
    routeStart,routeEnd:xEnd,direct,visible:model.visible,tideVisible:tide.visible,raysVisible:rays.visible,
    videoActive:uniforms.videoEnabled.value>.5,videoTime:filmTime,assemble:uniforms.videoAssemble.value,
    videoClarity:uniforms.videoClarity.value,videoOpacity:uniforms.videoOpacity.value,
    videoDefinition:uniforms.videoDefinition.value,
    videoFocus:uniforms.videoFocus.value.toArray(),
    warmedUp,standaloneBackground:false,videoMapping:'projected-video-colour-per-particle',...film.getState()
  })};
}
