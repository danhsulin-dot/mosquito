// Follow the bead along the luminous rail using the original wheel physics.
(() => {
  const storyNow=(now=performance.now())=>window.ExperienceReplay?.now?.(now)??now;
  const stage=document.getElementById('maze-stage'),viewport=document.getElementById('maze-viewport');
  const loading=document.getElementById('maze-loading'),next=document.getElementById('maze-continue');
  const hint=document.getElementById('maze-hint'),retry=document.getElementById('maze-retry');
  const touch=matchMedia('(pointer:coarse)').matches;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let active=false,ready=false,promise=null,engine=null,frame=0,token=0,done=null,error='';
  let renderer,scene,camera,cameraTarget,model,spinRoot,spinCarrier,spinAxis;
  let marble,marbleRadius,reflection,planeNormal,motion;
  let landscape,gate,arrivalCamera,water,waterFlow,slabRoad,setRailReveal,setWaterContact;
  let films,journey,autoplay=false,engineLoad=null,contextLost=false,loadStage='idle';
  let endingTexture,endingHoldTexture,endingHoldPromise,endingStill=null,videoBinding=null,endingComplete=false,endingVideoPresented=false;
  let ballWaterContact=0,ballWaterLine=0,waterTravelRetired=false;
  let endingRenderRatio=null,lastRenderReal=0,renderFrameMs=0;
  let waterLength=0,railLength=0,arrivalBlend=0;
  let track=[],lengths=[],trackLength=0,lastTime=0,spinAngle=0,arrivalAt=0,departureAt=0,departurePose;
  let whiteOpacity=0,whiteElapsed=0,gateCamera;
  let entryMode='drop',startOptions={entry:'drop'};
  const particleCurveScale=.14;
  const followDistance=3.45;
  const arrivalHeight=5.5;
  const arrivalDelay=.18,fallDuration=.95,waterHold=.18,morphDuration=.8;
  let arrivalAge=0,arrivalStage='drop',waterMorph=0,tailBlend=0,cubeBlend=0,slabBlend=0;
  const slabStart=32;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const ease=n=>{const p=clamp(n,0,1);return p*p*(3-2*p);};
  const watchDistance=3.8;
  // One same-origin file avoids a failed nested ES module request poisoning
  // every retry for the rest of the browser session.
  function loadEngine() {
    if(window.MazeEngine)return Promise.resolve(window.MazeEngine);
    if(engineLoad)return engineLoad;
    engineLoad=(async()=>{
      let failure;
      for(let attempt=0;attempt<3;attempt++){
        if(attempt)await new Promise(resolve=>setTimeout(resolve,attempt*600));
        try {
          await new Promise((resolve,reject)=>{
            const script=document.createElement('script');
            let timer;
            const finish=cause=>{clearTimeout(timer);script.onload=script.onerror=null;
              if(cause){script.remove();reject(cause);}else resolve();};
            script.src='maze-engine.js?v=153'+(attempt?'&retry='+Date.now():'');
            script.async=true;
            script.onload=()=>finish(window.MazeEngine?null:new Error('Ball resources did not finish loading'));
            script.onerror=()=>finish(new Error('Ball resource download interrupted'));
            timer=setTimeout(()=>finish(new Error('Ball resources took too long to load')),30000);
            document.head.append(script);
          });
          return window.MazeEngine;
        }catch(cause){failure=cause;}
      }
      throw failure;
    })().catch(cause=>{engineLoad=null;throw cause;});
    return engineLoad;
  }
  function releaseEngine() {
    cancelAnimationFrame(frame);frame=0;
    journey?.stop();journey?.dispose?.();films?.dispose?.();
    const resources=new Set();
    scene?.traverse(object=>{
      if(object.geometry)resources.add(object.geometry);
      for(const material of [].concat(object.material||[])){
        resources.add(material);
        for(const value of Object.values(material))if(value?.isTexture)resources.add(value);
        for(const uniform of Object.values(material.uniforms||{}))if(uniform.value?.isTexture)resources.add(uniform.value);
      }
    });
    if(endingTexture)resources.add(endingTexture);
    if(endingHoldTexture)resources.add(endingHoldTexture);
    for(const resource of resources)resource.dispose?.();
    renderer?.dispose();renderer?.forceContextLoss();renderer?.domElement.remove();
    endingStill?.remove();endingStill=null;
    renderer=scene=camera=engine=films=journey=endingTexture=endingHoldTexture=null;
    motion=landscape=water=waterFlow=slabRoad=marble=reflection=model=spinRoot=spinCarrier=null;
    setRailReveal=setWaterContact=null;track=[];lengths=[];trackLength=0;
    ready=false;contextLost=false;promise=null;
  }
  function makeRenderer(THREE) {
    let failure;
    for(const antialias of [true,false]){
      try{return new THREE.WebGLRenderer({antialias,alpha:true,powerPreference:'default'});}
      catch(cause){failure=cause;}
    }
    throw failure;
  }
  function fit() {
    if(!engine)return;
    const width=Math.max(1,viewport.clientWidth),height=Math.max(1,viewport.clientHeight);
    const pixelRatio=Math.min(devicePixelRatio||1,2,endingRenderRatio||2);
    renderer.setPixelRatio(pixelRatio);renderer.setSize(width,height);
    camera.aspect=width/height;
    camera.near=.025;
    camera.far=Math.max(200,trackLength*3);
    camera.updateProjectionMatrix();
    landscape?.prepareViewport?.(width,height);
    fitEndingStill();
  }
  function endingObjectPosition(){
    const aspect=viewport.clientWidth/Math.max(1,viewport.clientHeight),imageAspect=16/9;
    const crop=Math.min(1,aspect/imageAspect),narrow=clamp((1.3-aspect)/.4,0,1);
    const focus=clamp(.5+.26*ease(narrow),crop/2,1-crop/2);
    return (crop<1?(focus-crop/2)/(1-crop)*100:50)+'% 50%';
  }
  function fitEndingStill(){
    if(endingStill)endingStill.style.objectPosition=endingObjectPosition();
  }
  function showEndingStill(show){
    if(!endingStill)return false;
    endingStill.hidden=!show;
    renderer.domElement.style.visibility=show?'hidden':'';
    if(show)fitEndingStill();
    return show;
  }
  function followBall(current, worldPosition=current.position) {
    const rearDistance=Math.max(0,current.distance-followDistance);
    const rear=pose(rearDistance);
    // Follow the same curve, extending the camera behind the entrance as needed.
    camera.position.copy(rear.position).addScaledVector(rear.tangent,current.distance-followDistance-rearDistance);
    const dropHeight=worldPosition.y-current.position.y;
    camera.position.y=Math.max(worldPosition.y+1.35,rear.surface.y+.85+dropHeight);
    camera.lookAt(worldPosition);
    const roadView=ease((current.distance-slabStart+2)/3)*(1-ease((current.distance-waterLength)/1.5));
    const prefixLook=.205-.05*tailBlend*immersionAt(current.distance);
    const lookAhead=current.distance<waterLength+1.5?
      prefixLook+(.11-prefixLook)*roadView:.14+.065*clamp(current.distance/6,0,1);
    camera.rotateX(lookAhead - .045 * dropHeight);
    const local = restPose(current.distance);
    reflection.position.copy(local.surface).addScaledVector(local.normal,.006);
    reflection.quaternion.setFromUnitVectors(planeNormal,local.normal);
    reflection.material.opacity=.17*(1-.58*ballWaterContact)*Math.exp(-Math.max(0,dropHeight)*4);
    reflection.visible=true;
    camera.getWorldDirection(cameraTarget).multiplyScalar(camera.position.distanceTo(worldPosition)).add(camera.position);
  }
  // Arc-length lookup keeps rolling speed independent of the ribbon's sample
  // density around bends.
  function restPose(distance) {
    distance=clamp(distance,0,trackLength);
    let lo=0,hi=lengths.length-1;
    while(lo+1<hi){const mid=(lo+hi)>>1;if(lengths[mid]<=distance)lo=mid;else hi=mid;}
    const a=(distance-lengths[lo])/Math.max(.000001,lengths[hi]-lengths[lo]);
    return {position:track[lo].position.clone().lerp(track[hi].position,a),
      surface:track[lo].surface.clone().lerp(track[hi].surface,a),
      normal:track[lo].normal.clone().lerp(track[hi].normal,a).normalize(),
      tangent:track[hi].position.clone().sub(track[lo].position).normalize(),distance};
  }
  function pose(distance) {
    const p=restPose(distance);
    p.position.applyMatrix4(spinCarrier.matrixWorld);
    p.surface.applyMatrix4(spinCarrier.matrixWorld);
    p.normal.transformDirection(spinCarrier.matrixWorld);p.tangent.transformDirection(spinCarrier.matrixWorld);
    return p;
  }
  function watchGate(distance) {
    const turnDistance=9.8;
    const blend=ease((distance-trackLength+turnDistance)/(turnDistance-watchDistance));
    if(blend===0)return;
    const rear=restPose(trackLength-10.8);
    gateCamera.position.copy(rear.surface).add(new engine.Vector3(0,1.18,0)).applyMatrix4(spinCarrier.matrixWorld);
    const target=gate.center.clone().applyMatrix4(spinCarrier.matrixWorld);
    gateCamera.lookAt(target);
    camera.position.lerp(gateCamera.position,blend);
    camera.quaternion.slerp(gateCamera.quaternion,blend);
    cameraTarget.lerp(target,blend);
  }
  async function preload() {
    if(promise)return promise;
    promise=(async()=>{
      loadStage='resources';
      const {THREE,createRailMotion,createLuminousRail,createMazeLandscape,createMazeGate,createMazeWater,createWaterFlow,createSlabRoad,createMazeFilms,createMazeJourney}=await loadEngine();
      loadStage='graphics';renderer=makeRenderer(THREE);
      renderer.setClearColor(0x000000,0);
      renderer.domElement.setAttribute('aria-label','Follow the ball through the stone path and particles');
      renderer.domElement.setAttribute('role','img');
      viewport.replaceChildren(renderer.domElement);
      viewport.style.isolation='isolate';
      renderer.domElement.style.position='relative';renderer.domElement.style.zIndex='1';
      const canvas=renderer.domElement;
      canvas.addEventListener('webglcontextlost',()=>{
        if(renderer?.domElement!==canvas)return;
        contextLost=true;cancelAnimationFrame(frame);frame=0;
        if(active){loading.hidden=false;loading.textContent='Restoring the scene…';}
      });
      canvas.addEventListener('webglcontextrestored',()=>{
        if(renderer?.domElement!==canvas)return;
        contextLost=false;
        if(active&&ready){fit();lastTime=0;loading.hidden=true;frame=requestAnimationFrame(render);}
      });
      loadStage='scene';
      films=createMazeFilms(viewport);
      const preparedRenderer=renderer,preparedFilms=films;
      const primeEndingTexture=()=>{
        if(renderer!==preparedRenderer)return;
        const video=preparedFilms.videos[2];if(video.readyState<2||endingTexture)return;
        endingTexture=new THREE.VideoTexture(video);endingTexture.colorSpace=THREE.NoColorSpace;
        endingTexture.minFilter=endingTexture.magFilter=THREE.LinearFilter;endingTexture.generateMipmaps=false;
        endingTexture.needsUpdate=true;renderer.initTexture(endingTexture);
      };
      films.videos[2].addEventListener('loadeddata',primeEndingTexture,{once:true});
      films.preload(['particles','ending'].includes(entryMode)?2:['tail','cubes','slabs'].includes(entryMode)?1:0);
      endingHoldPromise=new THREE.TextureLoader().loadAsync('./maze-ending-hold.jpg?v=143').then(async texture=>{
        if(typeof texture.image.decode==='function')await texture.image.decode().catch(()=>{});
        if(renderer!==preparedRenderer){texture.dispose();return null;}
        endingStill=texture.image;endingStill.alt='';endingStill.setAttribute('aria-hidden','true');endingStill.hidden=true;
        Object.assign(endingStill.style,{position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:'cover',zIndex:'2',pointerEvents:'none'});
        viewport.append(endingStill);
        texture.colorSpace=THREE.NoColorSpace;endingHoldTexture=texture;return texture;
      }).catch(()=>null);
      scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(touch?65:61,1,.025,1000);
      gateCamera=new THREE.PerspectiveCamera();
      arrivalCamera=new THREE.PerspectiveCamera();
      cameraTarget=new THREE.Vector3();
      planeNormal=new THREE.Vector3(0,0,1);
      const rail=createLuminousRail(THREE,{waterSpan:50,travelSpan:86,visibleRail:false,curveScale:particleCurveScale});
      ({model,marble,marbleRadius,reflection,track,setReveal:setRailReveal,setWaterContact,waterLength}=rail);
      marble.material.uniforms.endingFade={value:1};
      marble.material.fragmentShader='uniform float endingFade;\n'+marble.material.fragmentShader.replace(/\}\s*$/,'gl_FragColor.a *= endingFade;\n}');
      marble.material.transparent=true;
      lengths=[0];
      for(let i=1;i<track.length;i++)lengths.push(lengths[i-1]+track[i].position.distanceTo(track[i-1].position));
      trackLength=lengths[lengths.length-1];
      railLength=trackLength-waterLength;
      motion=createRailMotion(trackLength,[],{continuous:true,waterLength});
      journey=createMazeJourney({motion,films,slabStart,waterLength,trackLength});
      spinRoot=new THREE.Group();
      spinCarrier=new THREE.Group();
      const end=restPose(trackLength);
      gate=createMazeGate(THREE,end.surface,end.tangent,{visibleRails:false});
      landscape=createMazeLandscape(THREE,rail.railTrack,{direct:true});
      water=createMazeWater(THREE,restPose(0).surface,marbleRadius,{reduced});
      waterFlow=createWaterFlow(THREE,{reduced,marbleRadius});
      slabRoad=createSlabRoad(THREE,{sample:restPose,startDistance:slabStart,endDistance:waterLength,reduced,marbleRadius});
      spinCarrier.add(water.model,waterFlow.model,slabRoad.model,model,landscape.model);spinRoot.add(spinCarrier);scene.add(spinRoot);
      spinAxis=new THREE.Vector3(0,1,0);
      spinRoot.updateMatrixWorld(true);
      engine=THREE;
      fit();
      followBall(pose(0));
      loadStage='warming';
      await landscape.warmup(renderer,camera,{extraModels:[slabRoad.model]});
      if(contextLost)throw new Error('The graphics display was interrupted');
      ready=true;error='';loadStage='ready';return true;
    })().catch(cause=>{error=cause?.message||'The path could not load';releaseEngine();throw cause;});
    return promise;
  }
  function screenPoint(position) {
    if(position.clone().applyMatrix4(camera.matrixWorldInverse).z>=-camera.near)return null;
    const p=position.clone().project(camera),r=renderer.domElement.getBoundingClientRect();
    return {x:r.left+(p.x+1)*r.width/2,y:r.top+(1-p.y)*r.height/2};
  }
  function placeBall(world) {marble.position.copy(marble.parent.worldToLocal(world.clone()));}
  const immersionAt=distance=>1-ease((distance-slabStart+1.5)/1.5);
  function applyWaterContact(amount,surfaceY) {
    ballWaterContact=clamp(amount,0,1);ballWaterLine=surfaceY+.006;
    setWaterContact(ballWaterContact,ballWaterLine);
    marble.children[0].material.opacity=.48-.26*ballWaterContact;
  }
  function placeArrivingBall(t,settle=0,impactAge=-1) {
    const start=pose(0);
    const point=start.position.clone();
    point.y+=arrivalHeight*(1-t*t);
    // The lower cap enters the water, leaving a visible, buoyant upper body.
    const contact=impactAge<0?0:ease(impactAge/.16);
    if(impactAge>=0){
      point.y-=(marbleRadius-.036)*contact;
    }
    marble.visible=true;
    applyWaterContact(contact,start.surface.y);
    placeBall(point);
    // Watch a vertical drop from a level, stationary camera. Move into the
    // rolling viewpoint only as the water gives way to the ribbon.
    followBall(start,point);
    arrivalCamera.position.copy(start.surface).add(new engine.Vector3(-4.8,1.5,0));
    const levelTarget=start.surface.clone().add(new engine.Vector3(0,1.5,0));
    arrivalCamera.lookAt(levelTarget);
    camera.position.lerp(arrivalCamera.position,1-settle);
    camera.quaternion.slerp(arrivalCamera.quaternion,1-settle);
    camera.getWorldDirection(cameraTarget).multiplyScalar(4.8).add(camera.position);
    reflection.visible=true;
    reflection.material.opacity=impactAge<0?.14*Math.exp(-Math.max(0,point.y-start.position.y)*4):.14-.07*contact;
  }
  function rollBall(oldDistance,newDistance) {
    const p=pose(newDistance),point=p.position.clone();
    const contact=immersionAt(newDistance);
    point.y-=(marbleRadius-.036)*contact;
    applyWaterContact(contact,p.surface.y);
    placeBall(point);
    const axis=p.normal.clone().cross(p.tangent).normalize()
      .applyQuaternion(marble.parent.getWorldQuaternion(new engine.Quaternion()).invert());
    marble.quaternion.premultiply(new engine.Quaternion().setFromAxisAngle(axis,(newDistance-oldDistance)/marbleRadius));
    followBall(p,point);
  }
  const railProgress=distance=>clamp((distance-waterLength)/railLength,0,1);
  const particleOpacityAt=distance=>ease((distance-waterLength+3.5)/4);
  function updateParticles(distance,elapsed) {
    const state=journey?.getState(),phase=state?.phase;
    const endingPhase=['transition3','loading3','film3','ending'].includes(phase);
    endingComplete=phase==='ending';
    if(endingComplete&&showEndingStill(true)){
      marble.visible=false;document.body.classList.add('is-ending-stage');return;
    }
    if(phase==='film3'&&state.endingTime>=state.cues.assemble+3.3&&films.presentAssembledFrame(endingObjectPosition())){
      // The grains have already formed the complete picture. Present the
      // identical remaining video frames without another full-screen overdraw.
      endingVideoPresented=true;renderer.domElement.style.visibility='hidden';marble.visible=false;return;
    }
    const dissolvingStone=phase==='film2'&&distance>waterLength-6;
    const reveal=endingPhase||dissolvingStone?state.transitionBlend:journey?.isAutomatic()?0:particleOpacityAt(distance);
    landscape.update(.66+.34*railProgress(distance),distance,elapsed,reveal);
    if(endingPhase) {
      const video=films.videos[2];
      if(video.readyState>=2&&!endingTexture) {
        endingTexture=new engine.VideoTexture(video);endingTexture.colorSpace=engine.NoColorSpace;
        endingTexture.minFilter=endingTexture.magFilter=engine.LinearFilter;endingTexture.generateMipmaps=false;
      }
      const texture=endingComplete?(endingHoldTexture||endingTexture):endingTexture;
      if(texture&&videoBinding!==texture){landscape.setVideo({texture,aspect:16/9});videoBinding=texture;}
      const time=state.endingTime,assemble=endingComplete?1:ease((time-state.cues.assemble)/3.3);
      // React to the actual display-frame cost, independently of the 2x story
      // clock. Reduce only the dense intermediate particle framebuffer; the
      // assembled video and final photo keep their native resolution.
      if(assemble>.001&&renderFrameMs>34&&(!endingRenderRatio||endingRenderRatio>.5)){
        endingRenderRatio=.5;renderer.setPixelRatio(Math.min(devicePixelRatio||1,.5));
      }
      const definition=endingComplete?1:ease((time-state.cues.train)/(state.cues.assemble-state.cues.train));
      landscape.updateVideo({time,assemble,clarity:endingComplete?1:.12+.88*ease(time/18),
        definition,
        opacity:endingComplete?1:phase==='film3'?ease(time/2):0,viewport:[viewport.clientWidth,viewport.clientHeight],pixelRatio:renderer.getPixelRatio()});
      const fade=endingComplete?0:1-ease((time-state.cues.assemble)/1.6);
      marble.material.uniforms.endingFade.value=fade;
      marble.children[0].material.opacity*=fade;reflection.material.opacity*=fade;marble.visible=fade>.001;
      document.body.classList.toggle('is-ending-stage',endingComplete);
    } else if(videoBinding) {landscape.clearVideo();videoBinding=null;}
  }
  const tailAt=distance=>ease((distance/32-.125)/.2625);
  const cubesAt=distance=>ease((distance/32-.56)/.22);
  function updateWaterTravel(now,deltaDistance) {
    const distance=motion.state.distance,age=now-arrivalAt;
    // Every stone and wake is fully out of view by this point. Preserve their
    // cached models for the repeat without rebuilding their hidden matrices.
    if(distance>waterLength+18){
      if(!waterTravelRetired){water.model.visible=false;waterFlow.model.visible=false;slabRoad.model.visible=false;waterTravelRetired=true;}
      return;
    }
    const local=restPose(distance);
    waterMorph=ease((distance-waterLength+3.5)/5);
    const visuals=journey?.visuals();
    tailBlend=visuals?.tail??tailAt(distance);
    cubeBlend=visuals?.cubes??cubesAt(distance);
    slabBlend=visuals?.slabs??ease((distance-slabStart+3)/3.5);
    const trailOpacity=(1-waterMorph)*(1-slabBlend);
    water.update({time:age,impactAge:age-arrivalDelay-fallDuration,
      morph:entryMode==='drop'?ease((age-arrivalDelay-fallDuration-.55)/1.35):1});
    waterFlow.update({time:age,position:local.surface,tangent:local.tangent,
      deltaDistance:trailOpacity>.001&&now-motion.state.lastInputAt<.30?deltaDistance:0,
      opacity:trailOpacity,contactOpacity:immersionAt(distance),tailBlend,cubeBlend});
    if(visuals?.road!==false)slabRoad.update({time:age,distance,velocity:motion.state.velocity});
    else slabRoad.model.visible=false;
    setRailReveal(0);
  }
  function updateHint() {
    if(!motion)return;const mode=motion.state.mode;
    if(journey?.isPreparing()) {
      const media=films.getState(),progress=media.preparations?.[media.index]?.progress||0;
      const auto=journey.isAutomatic();
      hint.textContent='Loading video'+(progress>0?' '+Math.round(progress*100)+'%':'')+(auto?'':' · You can keep scrolling');
      next.hidden=auto||!touch;next.disabled=auto;return;
    }
    if(journey?.getState().retryPending) {
      hint.textContent=touch?'Video unavailable · Tap to retry':'Video unavailable · Scroll to retry';
      const auto=journey.isAutomatic();
      if(auto)hint.textContent='Reloading video…';
      next.hidden=auto||!touch;next.disabled=auto;return;
    }
    if(journey?.isAutomatic()) {
      const waiting=films.getState().waiting;
      hint.textContent=waiting?'Loading video…':'';
      next.hidden=true;next.disabled=true;return;
    }
    const verb=touch?'Tap below':'Scroll';
    const texts={arrival:'',start:verb+' to move the ball',rolling:verb+' to move through the particles',
      departure:''};
    let text=texts[mode]??'';
    if(mode!=='arrival'&&mode!=='departure'&&motion.state.distance<waterLength)
      text=touch?'Tap to move the ball':'Scroll to move the ball · Stop scrolling to pause';
    if(hint.textContent!==text)hint.textContent=text;
    next.hidden=!touch||mode==='arrival'||mode==='departure';next.disabled=['arrival','departure'].includes(mode);
    next.textContent='Move the ball';
  }
  function beginDeparture(now){
    departureAt=now;departurePose=pose(trackLength);
    reflection.visible=false;
  }
  function input(delta,now=storyNow()/1000) {
    if(!active||!ready||error)return;
    const previous=motion.state.mode;
    journey.input(delta,now);
    if(previous==='finish'&&motion.state.mode==='departure') {
      beginDeparture(now);
    }
    updateHint();
  }
  function complete(fromGate=false) {const callback=done;reset(fromGate);callback?.();}
  function paintWhite(opacity) {
    if(opacity===whiteOpacity)return;
    whiteOpacity=opacity;
    stage.style.setProperty('--maze-white',String(opacity));
  }
  function renderDeparture(now,dt) {
    const age=now-departureAt;
    const travel=gate.advance*age/.88;
    placeBall(departurePose.position.clone().addScaledVector(departurePose.tangent,Math.min(travel,gate.advance+.32)));
    marble.visible=travel<gate.advance+marbleRadius;
    const flare=ease((age-.82)/.54);
    gate.update(1,flare);
    const held=whiteOpacity===1;
    paintWhite(ease((age-.90)/(reduced?.25:.72)));
    if(whiteOpacity===1) {
      if(held&&!document.hidden)whiteElapsed+=dt;
      if(whiteElapsed>=3){complete(true);return;}
    } else {
      landscape.update(1,trackLength,now-arrivalAt);
      renderer.render(scene,camera);
    }
    frame=requestAnimationFrame(render);
  }
  function render(nowMs) {
    renderFrameMs=lastRenderReal?nowMs-lastRenderReal:0;lastRenderReal=nowMs;
    nowMs=storyNow(nowMs);
    if(!active||!ready||contextLost)return;
    const now=nowMs/1000,elapsed=lastTime?now-lastTime:0;
    const dt=Math.min(.06*(autoplay?(window.ExperienceReplay?.rate?.()||1):1),elapsed);lastTime=now;
    const state=motion.state,oldMode=state.mode,oldDistance=state.distance;
    if(state.mode==='arrival') {
      const age=now-arrivalAt;
      arrivalAge=age;
      const impactAge=age-arrivalDelay-fallDuration;
      const t=clamp((age-arrivalDelay)/fallDuration,0,1);
      arrivalBlend=ease((impactAge-waterHold)/morphDuration);waterMorph=0;
      arrivalStage=impactAge<0?'drop':arrivalBlend===0?'water-impact':arrivalBlend<1?'water-entry':'water-ready';
      placeArrivingBall(t,arrivalBlend,impactAge);
      water.update({time:age,impactAge,morph:ease((impactAge-.55)/1.35)});setRailReveal(0);
      if(arrivalBlend===1){motion.land(now);motion.state.mode='rolling';rollBall(0,0);updateWaterTravel(now,0);}
    } else if(state.mode==='departure') {
      renderDeparture(now,Math.min(elapsed,.12));return;
    } else {
      journey.step(dt,now,distance=>pose(distance).tangent.y);
      rollBall(oldDistance,state.distance);
      updateWaterTravel(now,state.distance-oldDistance);
      const progress=railProgress(state.distance);
      updateParticles(state.distance,now-arrivalAt);
      gate.update(ease((progress-.80)/.13));
      if(state.mode==='departure')beginDeparture(now);
    }
    updateHint();
    if(!endingVideoPresented&&endingStill?.hidden!==false)renderer.render(scene,camera);
    frame=requestAnimationFrame(render);
  }
  async function start(callback,options={}) {
    const requestedEntry=options?.entry==='rail'?'particles':options?.entry;
    const entry=['water','tail','cubes','slabs','particles','ending'].includes(requestedEntry)?requestedEntry:'drop';
    const defaultProgress=entry==='tail'?.256:entry==='cubes'?.5248:entry==='slabs'?.72:entry==='particles'?.10:entry==='gate'?.975:0;
    const progress=Number.isFinite(options?.progress)?clamp(options.progress,0,1):defaultProgress;
    reset();const run=token;active=true;done=callback;autoplay=options?.autoplay===true;
    entryMode=entry;startOptions={entry,progress};
    stage.classList.add('is-active');stage.setAttribute('aria-hidden','false');document.body.classList.add('is-model-stage');
    loading.hidden=false;loading.textContent='Loading the path…';hint.textContent='';next.hidden=true;next.disabled=true;retry.hidden=true;
    stage.focus({preventScroll:true});
    try {
      await preload();if(!active||run!==token)return;
      if(entry==='ending')await endingHoldPromise;
      if(!active||run!==token)return;
      motion.reset();journey.reset(entry,{autoplay});lastTime=0;spinAngle=0;spinRoot.quaternion.identity();spinRoot.updateMatrixWorld(true);
      marble.quaternion.identity();marble.visible=true;fit();
      marble.material.uniforms.endingFade.value=1;videoBinding=null;endingComplete=false;landscape.clearVideo();
      gate.update(0);landscape.update(0,0,0,0);
      water.reset();waterFlow.reset();slabRoad.reset();setRailReveal(0);arrivalAge=0;arrivalStage='drop';waterMorph=0;tailBlend=0;cubeBlend=0;slabBlend=0;arrivalBlend=0;
      applyWaterContact(0,0);
      arrivalAt=storyNow()/1000;departureAt=0;departurePose=null;
      if(entry==='drop')placeArrivingBall(0);
      else {
        const waterEntry=['water','tail','cubes','slabs'].includes(entry);
        const now=arrivalAt,distance=entry==='tail'?26:entry==='cubes'?28:waterEntry?progress*waterLength:
          entry==='ending'?trackLength-5:waterLength+Math.max(1.5,progress*railLength);
        arrivalAge=arrivalDelay+fallDuration+waterHold+morphDuration;arrivalStage=waterEntry?'water-ready':'particles';arrivalBlend=1;waterMorph=waterEntry?0:1;
        tailBlend=waterEntry?tailAt(distance):1;cubeBlend=waterEntry?cubesAt(distance):1;
        slabBlend=ease((distance-slabStart+3)/3.5);if(!['water','tail','cubes'].includes(entry))slabRoad.seek(distance,0);
        water.update({time:arrivalAge,impactAge:waterHold+morphDuration,morph:1});setRailReveal(0);
        marble.children[0].material.opacity=.48;
        motion.land(now);motion.state.distance=distance;
        if(['water','tail','cubes'].includes(entry))motion.state.mode='rolling';
        rollBall(distance,distance);
        if(waterEntry)setRailReveal(0);
        updateParticles(distance,0);
        if(entry==='ending')motion.state.mode='ending';
      }
      loading.hidden=true;updateHint();
      if(!endingVideoPresented&&endingStill?.hidden!==false)renderer.render(scene,camera);
      // Begin the fall after the first shader compilation has finished.
      arrivalAt=storyNow()/1000;
      frame=requestAnimationFrame(render);
    } catch(cause) {
      if(!active||run!==token)return;
      error=cause?.message||'The path could not load';
      console.error('Small-ball scene failed at '+loadStage,cause);
      releaseEngine();
      loading.hidden=false;loading.textContent='The path could not load. Please try again.';retry.hidden=false;next.hidden=false;
      next.textContent='Continue';next.disabled=false;
    }
  }
  function reset(keepWhite=false) {
    token++;active=false;done=null;cancelAnimationFrame(frame);lastTime=0;lastRenderReal=0;renderFrameMs=0;endingRenderRatio=null;whiteElapsed=0;
    journey?.stop();autoplay=false;
    endingComplete=false;endingVideoPresented=false;videoBinding=null;landscape?.clearVideo();
    showEndingStill(false);
    if(marble?.material.uniforms.endingFade)marble.material.uniforms.endingFade.value=1;
    document.body.classList.remove('is-ending-stage');
    entryMode='drop';
    waterTravelRetired=false;
    water?.reset();waterFlow?.reset();slabRoad?.reset();setRailReveal?.(0);arrivalAge=0;arrivalStage='drop';waterMorph=0;tailBlend=0;cubeBlend=0;slabBlend=0;arrivalBlend=0;
    setWaterContact?.(0,0);ballWaterContact=0;ballWaterLine=0;
    if(!keepWhite)paintWhite(0);
    stage.classList.remove('is-active');stage.setAttribute('aria-hidden','true');document.body.classList.remove('is-model-stage');
    if(stage.contains(document.activeElement))document.activeElement.blur();
  }
  next.addEventListener('click',event=>{event.stopPropagation();if(!active||next.disabled)return;
    if(error)complete();else input(300);});
  retry.addEventListener('click',event=>{event.stopPropagation();if(active)start(done,startOptions);});
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel','keydown','keyup','click'])stage.addEventListener(type,event=>event.stopPropagation());
  stage.addEventListener('wheel',event=>{
    event.preventDefault();event.stopPropagation();
    const unit=event.deltaMode===1?18:event.deltaMode===2?innerHeight:1;
    if(Math.abs(event.deltaY*unit)>.1)input(clamp(event.deltaY*unit,-600,600));
  },{passive:false});
  stage.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' ','Enter'].includes(event.key)||event.target.tagName==='BUTTON')return;
    event.preventDefault();if(!event.repeat)input(['ArrowLeft','ArrowUp'].includes(event.key)?-240:240);
  });
  addEventListener('resize',()=>{if(active&&ready)fit();});
  window.mazeScene={preload:()=>preload().catch(()=>false),start,reset,
    isEnding:()=>active&&endingComplete,
    freeze(){cancelAnimationFrame(frame);frame=0;if(motion)motion.state.velocity=0;},
    getState:()=>{
    const state=motion?.state,world=ready?marble.getWorldPosition(new engine.Vector3()):null;
    const onRail=ready&&world&&state&&['start','rolling','checkpoint','finish'].includes(state.mode);
    return {active,ready,error,loadStage,contextLost,mode:state?.mode,entryMode,autoplay,
      viewMode:endingComplete?'final-image':'follow-ball',endingComplete,gateVisible:false,
      endingPresentation:endingComplete?'still':endingVideoPresented?'assembled-video':'particles',
      renderingPixelRatio:renderer?.getPixelRatio(),endingRenderRatio,renderFrameMs,
      camera:camera?.position.toArray(),target:cameraTarget?.toArray(),
      whiteOpacity,gatePosition:ready?gate.center.clone().applyMatrix4(spinCarrier.matrixWorld).toArray():null,
      continuous:true,
      arrivalAge,arrivalStage,arrivalBlend,waterMorph,tailBlend,cubeBlend,slabBlend,water:water?.getState(),waterFlow:waterFlow?.getState(),slabRoad:slabRoad?.getState(),journey:journey?.getState(),
      surfaceMode:state?.distance<slabStart?'water':state?.distance<waterLength?'slabs':'particles',
      solidRailVisible:false,particleField:landscape?.getState?.(),
      particleOpacity:state?particleOpacityAt(state.distance):0,
      particleProgress:state?railProgress(state.distance):0,
      slabProgress:state?clamp((state.distance-slabStart)/(waterLength-slabStart),0,1):0,
      waterLength,railLength,waterProgress:state?clamp(state.distance/waterLength,0,1):0,
      railProgress:state?railProgress(state.distance):0,
      trackSamples:track.length,trackLength,ballDistance:state?.distance,ballProgress:state?state.distance/trackLength:0,
      ballVelocity:state?.velocity,gravityAcceleration:state?state.acceleration:0,ballRadius:marbleRadius,
      ballWaterContact,ballWaterLine,ballWaterClipLine:ballWaterLine-(1-ballWaterContact)*marbleRadius,
      ballVisible:marble?.visible,
      ballPosition:marble?.position.toArray(),ballQuaternion:marble?.quaternion.toArray(),ballWorldPosition:world?.toArray(),
      ballScreen:world?screenPoint(world):null,railError:onRail?world.distanceTo(pose(state.distance).position):null,
      startNormal:ready?pose(0).normal.toArray():null,startWorldPosition:ready?pose(0).position.toArray():null,
      startScreen:ready?screenPoint(pose(0).position):null,
      finishScreen:ready?screenPoint(pose(trackLength).position):null,
      spinAngle,spinMode:'stable-follow',particleCurveScale,spinAxis:spinAxis?.toArray(),spinCenter:spinRoot?.position.toArray(),
      modelTransform:model?{position:model.position.toArray(),quaternion:model.quaternion.toArray(),scale:model.scale.toArray()}:null};
  }};
})();
