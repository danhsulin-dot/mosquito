// Additional individual grains join the existing flowing field and settle into
// a complete image. There is no video plane or background pass.
export function createParticleFilm(THREE,{uniforms,routeShader,routeStart,routeEnd,mobile}) {
  const maximum=mobile?256000:614400;
  const geometry=new THREE.BufferGeometry();
  const positions=new Float32Array(maximum*3),seeds=new Float32Array(maximum*4);
  const targets=new Float32Array(maximum*2);
  let state=mobile?2654435761:2246822519;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  for(let i=0;i<maximum;i++) {
    const x=routeStart+random()*(routeEnd+1.65-routeStart),kind=random();
    let lateral,height,layer;
    if(kind<.37) {
      lateral=(random()+random()+random()-1.5)*18;
      height=.26+.64*Math.exp(-Math.pow(lateral/9.2,2))+(random()+random()+random()-1.5)*2.9;
      layer=1;
    } else if(kind<.83) {
      lateral=(random()+random()+random()-1.5)*21;
      height=3.9+(random()+random()+random()-1.5)*15;layer=2;
    } else {
      const angle=random()*Math.PI*2,radius=Math.sqrt(random())*28;
      lateral=Math.cos(angle)*radius;height=3.8+Math.sin(angle)*radius;layer=3;
    }
    positions.set([x,height,lateral],i*3);
    seeds.set([random(),random(),random(),layer],i*4);
  }
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('seed',new THREE.BufferAttribute(seeds,4));
  geometry.setAttribute('imageTarget',new THREE.BufferAttribute(targets,2));
  let columns=1,rows=1,count=0,width=0,height=0;
  function resize(w,h) {
    w=Math.max(1,w);h=Math.max(1,h);
    if(w===width&&h===height)return;
    width=w;height=h;columns=Math.max(1,Math.floor(Math.sqrt(maximum*w/h)));
    rows=Math.max(1,Math.floor(maximum/columns));count=columns*rows;
    // A shuffled, jittered stratification prevents aligned pixel rows and keeps
    // every part of the final frame covered. No grid edges are ever rendered.
    let multiplier=104729;
    const gcd=(a,b)=>b?gcd(b,a%b):a;
    while(gcd(multiplier,count)!==1)multiplier+=2;
    for(let i=0;i<count;i++) {
      const cell=(i*multiplier)%count;
      const jitterX=(seeds[i*4]-.5)*.44,jitterY=(seeds[i*4+1]-.5)*.44;
      targets[i*2]=(cell%columns+.5+jitterX)/columns;
      targets[i*2+1]=(Math.floor(cell/columns)+.5+jitterY)/rows;
    }
    geometry.attributes.imageTarget.needsUpdate=true;
    uniforms.imageGrid.value.set(columns,rows);
  }
  const videoShader=`
    uniform sampler2D videoTexture;
    uniform float videoAspect,videoEnabled,videoClarity,videoOpacity,videoAssemble,videoDefinition;
    uniform vec2 filmViewport,videoFocus;
    vec2 filmUv(vec2 uv) {
      float screenAspect=filmViewport.x/filmViewport.y;
      vec2 scale=vec2(min(1.0,screenAspect/videoAspect),min(1.0,videoAspect/screenAspect));
      return clamp((uv-0.5)*scale+videoFocus,0.0,1.0);
    }
  `;
  const material=new THREE.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,depthTest:true,
    blending:THREE.NormalBlending,toneMapped:false,
    vertexShader:routeShader+`
      attribute vec4 seed;
      attribute vec2 imageTarget;
      uniform float time,pixelRatio,sceneOpacity,videoAssemble,videoClarity,videoOpacity,videoDefinition;
      uniform vec2 filmViewport,imageGrid;
      varying float particleAlpha;
      varying vec2 particleUv;
      void main() {
        float gathering=smoothstep(0.0,1.0,clamp((videoAssemble-seed.z*0.16)/0.84,0.0,1.0));
        float coverage=mix(2.85,2.12,smoothstep(0.45,0.90,videoAssemble))
          *max(filmViewport.x/imageGrid.x,filmViewport.y/imageGrid.y);
        // Settled grains no longer need the moving-volume equations. Their
        // jittered targets and colour sampling remain exactly the same.
        if(gathering>=0.99999) {
          particleUv=imageTarget;
          gl_Position=vec4(imageTarget*2.0-1.0,0.0,1.0);
          particleAlpha=sceneOpacity*videoOpacity;
          gl_PointSize=pixelRatio*coverage;
          return;
        }
        float late=step(0.45,seed.x);
        float beginning=mix(routeStart,routeEnd-52.0,late);
        float range=max(0.001,routeEnd+1.65-beginning);
        float speed=23.0+seed.y*9.0;
        float initial=(position.x-routeStart)/max(0.001,routeEnd+1.65-routeStart);
        float life=fract(initial+time*speed/range);
        float x=beginning+life*range;
        float sheet=1.0-step(1.5,abs(seed.w));
        float wave=sin(x*0.095+position.z*0.16-time*0.35)*0.56
          +cos(x*0.061-position.z*0.12+seed.w)*0.31;
        float height=position.y+sheet*wave+sin(time*0.68+seed.x*9.0+x*0.10)*0.12;
        vec3 p=funnel(x,height,position.z);
        vec4 view=modelViewMatrix*vec4(p,1.0);
        vec4 projected=projectionMatrix*view;
        float depth=-view.z;
        vec2 projectedUv=projected.xy/max(0.025,projected.w)*0.5+0.5;
        vec2 origin=clamp(projectedUv,vec2(-0.8),vec2(1.8));
        particleUv=mix(projectedUv,imageTarget,gathering);
        vec3 sourceNdc=projected.xyz/max(0.025,projected.w);
        vec2 ndc=mix(origin,imageTarget,gathering)*2.0-1.0;
        // At zero assembly use the exact perspective position of each grain.
        gl_Position=mix(projected,vec4(ndc,0.0,1.0),step(0.00001,gathering));
        particleAlpha=sceneOpacity*videoOpacity;
        float flowBrightness=(0.30+seed.x*0.48)*exp(-0.012*max(0.0,depth));
        // More of the existing moving volume becomes legible through the train
        // sequence. The route, speed, life and wave equations remain untouched.
        flowBrightness=mix(flowBrightness,0.76+seed.x*0.20,videoDefinition*0.90);
        float flowAlpha=flowBrightness*smoothstep(0.20,1.8,depth)
          *smoothstep(0.0,0.025,life)*(1.0-smoothstep(0.988,1.0,life));
        particleAlpha*=mix(flowAlpha,1.0,gathering);
        float movingSize=clamp(1.02+seed.y*0.72+1.60/max(2.0,depth),1.15,2.6);
        movingSize*=1.0+videoDefinition*0.38;
        gl_PointSize=pixelRatio*mix(movingSize,coverage,gathering);
      }
    `,
    fragmentShader:videoShader+`
      uniform float pixelRatio;
      varying float particleAlpha;
      varying vec2 particleUv;
      void main() {
        float radius=length(gl_PointCoord-0.5)*2.0;
        float roundPoint=1.0-smoothstep(mix(0.20,0.88,videoAssemble),1.0,radius);
        if(roundPoint<0.001||particleAlpha<0.001)discard;
        // Until the last gathering stage every moving grain takes one colour.
        // Once microscopic footprints touch, per-fragment sampling preserves
        // the actual last-frame detail without introducing a fullscreen plane.
        vec2 screenUv=gl_FragCoord.xy/(filmViewport*pixelRatio);
        vec2 uv=mix(particleUv,screenUv,smoothstep(0.65,1.0,videoAssemble));
        vec3 colour=texture2D(videoTexture,filmUv(uv)).rgb;
        gl_FragColor=vec4(colour,particleAlpha*roundPoint);
      }
    `
  });
  const model=new THREE.Points(geometry,material);
  model.name='gathering-video-pixel-particles';model.frustumCulled=false;model.renderOrder=5;
  model.visible=false;
  let drawCount=0,density=0;
  function update({assemble=0,clarity=0,definition=0,opacity=1,viewport=[innerWidth,innerHeight]}={}) {
    resize(viewport[0],viewport[1]);
    const a=Math.max(0,Math.min(1,assemble)),c=Math.max(0,Math.min(1,clarity));
    const d=Math.max(0,Math.min(1,definition));
    density=Math.min(1,.14*c*c+.72*d+.14*a);
    drawCount=a>=.9999?count:Math.floor(count*density);
    geometry.setDrawRange(0,drawCount);
    model.visible=uniforms.videoEnabled.value>.5&&opacity>.001&&drawCount>0;
    material.depthTest=a<.005;
  }
  return {model,update,prepareViewport:(w,h)=>resize(w,h),getState:()=>({pointCount:maximum,activePointCount:drawCount,
    targetPointCount:count,density,columns,rows,coverageDiameterCss:count?2.85*Math.max(width/columns,height/rows):0,
    presentation:'independent-flowing-grains-to-dense-image',backgroundPlane:false})};
}
