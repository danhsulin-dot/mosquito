// The first journey stays interactive. Its ending initiates one involuntary
// replay through the same scene controllers, then holds the second ending.
(() => {
  let adapter=null,phase='idle',age=0,last=0,replayAge=0,phaseKey='',phaseAge=0;
  let attempts=0,hitAt=0,nextSwat=0,nextAction=0,lightsOffCount=0;
  const replayRate=2;
  let clockAnchor=0,animationScanAt=-Infinity;
  let replayPrepared=false,preparingReplay=false,preparationError='',preparationAttempts=0;
  const rate=()=>phase==='replay'||phase==='complete'?replayRate:1;
  const storyNow=(realNow=performance.now())=>rate()===1?realNow:clockAnchor+(realNow-clockAnchor)*replayRate;
  const history=[];
  const veil=document.createElement('div');veil.id='involuntary-veil';veil.setAttribute('aria-hidden','true');
  const motes=document.createElement('canvas');veil.append(motes);
  const blackout=document.createElement('div');blackout.id='ending-blackout';blackout.setAttribute('aria-hidden','true');
  document.body.append(veil,blackout);
  const ctx=motes.getContext('2d');let width=0,height=0,ratio=1;
  const floaters=Array.from({length:11},(_,i)=>({seed:i*2.399963,x:(i*.618034+.13)%1,
    y:(i*.414214+.19)%1,size:3.5+i%4*1.7,rate:.007+(i%5)*.0017}));
  function paintFloaters(time) {
    if(width!==innerWidth||height!==innerHeight) {
      width=innerWidth;height=innerHeight;ratio=Math.min(devicePixelRatio||1,1.5);
      motes.width=Math.round(width*ratio);motes.height=Math.round(height*ratio);
      ctx.setTransform(ratio,0,0,ratio,0,0);
    }
    ctx.clearRect(0,0,width,height);
    for(const f of floaters) {
      const x=((f.x+time*f.rate+Math.sin(time*.19+f.seed)*.075)%1.18-.09)*width;
      const y=(f.y+Math.sin(time*.26+f.seed)*.11+Math.cos(time*.11+f.seed)*.035)*height;
      ctx.save();ctx.translate(x,y);ctx.rotate(f.seed+Math.sin(time*.16+f.seed)*.48);
      ctx.strokeStyle='rgba(28,28,28,.36)';ctx.fillStyle='rgba(26,26,26,.29)';
      ctx.lineWidth=1.1;ctx.shadowBlur=1.8;ctx.shadowColor='rgba(28,28,28,.4)';
      ctx.beginPath();ctx.ellipse(0,0,f.size*.43,f.size*.7,.1,0,Math.PI*2);ctx.stroke();
      ctx.beginPath();ctx.moveTo(0,f.size*.5);
      ctx.bezierCurveTo(f.size*.9,f.size*1.3,-f.size*.6,f.size*1.9,f.size*.25,f.size*2.8);ctx.stroke();
      if(f.seed%3<1.5){ctx.beginPath();ctx.arc(f.size*.7,-f.size*.8,1.1,0,Math.PI*2);ctx.fill();}
      ctx.restore();
    }
  }
  function change(next) {phase=next;age=0;history.push({phase:next,at:performance.now()});}
  const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  async function prepareReplay() {
    if(replayPrepared||preparingReplay||phase!=='blackout')return;
    preparingReplay=true;preparationAttempts++;
    try {
      // Present black before changing compositing or resetting any scene.
      await nextFrame();
      document.documentElement.classList.add('is-involuntary-replay');
      document.body.classList.add('is-involuntary-replay');
      await nextFrame();
      await adapter.restart();
      await nextFrame();
      paintFloaters(0);veil.classList.add('is-visible');
      replayPrepared=true;preparationError='';
    }catch(cause){
      preparationError=cause?.message||'Replay preparation failed';
      console.error('Replay preparation failed',cause);
    }finally{preparingReplay=false;}
  }
  function beginReplay() {
    if(!replayPrepared)return;
    clockAnchor=performance.now();
    change('replay');replayAge=0;phaseKey='';phaseAge=0;attempts=0;
    hitAt=12+(crypto.getRandomValues(new Uint32Array(1))[0]%5);nextSwat=0;nextAction=0;
    // All expensive preparation and seeking has finished behind black.
    requestAnimationFrame(()=>{if(phase==='replay')blackout.classList.remove('is-visible');});
  }
  function tick(now) {
    const dt=last?Math.max(0,(now-last)/1000):0;last=now;
    if(!adapter||document.hidden)return;
    if(phase==='idle') {
      if(adapter.read().ending){change('ending-hold');adapter.freeze();}
      return;
    }
    if(phase==='complete')return;
    age+=dt;
    if(phase==='ending-hold') {
      if(age>=2){adapter.lightsOff();lightsOffCount++;blackout.classList.add('is-visible');change('blackout');prepareReplay();}
      return;
    }
    if(phase==='blackout') {
      if(!replayPrepared&&!preparingReplay)prepareReplay();
      if(age>=3&&replayPrepared)beginReplay();
      return;
    }
    replayAge+=dt*replayRate;paintFloaters(replayAge);
    if(now-animationScanAt>100) {
      animationScanAt=now;
      // Include delayed letters and newly started transitions, while retaining
      // their original durations, easing and appearance in the first pass.
      for(const animation of document.getAnimations?.()||[])
        if(animation.playbackRate!==replayRate)animation.updatePlaybackRate(replayRate);
    }
    const state=adapter.read(),key=state.scene+':'+state.phase;
    if(key!==phaseKey){phaseKey=key;phaseAge=0;nextAction=0;if(state.phase==='search')nextSwat=replayAge+1.6;}
    else phaseAge+=dt*replayRate;
    if(state.ending){adapter.freeze();change('complete');return;}
    if(state.transitioning)return;
    if(state.phase==='threshold'&&phaseAge>=1.2&&replayAge>=1.2&&replayAge>=nextAction) {
      adapter.openDoor();nextAction=replayAge+2;
    } else if(state.scene===1&&state.phase==='search') {
      adapter.aim(storyNow(now));
      if(replayAge>=nextSwat&&state.canSwat) {
        const candidate=attempts+1;
        const result=adapter.swat(candidate>=hitAt);
        // A scene/cooldown guard is not another performed swat.
        if(result!==null)attempts=candidate;
        nextSwat=replayAge+1.15+.22*Math.sin(attempts*1.7)**2;
      }
    } else if(state.scene===1&&state.phase==='swat-complete'&&state.switchReady&&phaseAge>=3.4&&replayAge>=nextAction) {
      adapter.switchLight();nextAction=replayAge+3;
    }
  }
  // Real input cannot steer, skip chapters or restart the involuntary repeat.
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel','mousedown','mousemove','mouseup',
    'click','dblclick','wheel','touchstart','touchmove','touchend','keydown','keyup','contextmenu']) {
    window.addEventListener(type,event=>{
      if(phase==='idle')return;
      if(event.cancelable)event.preventDefault();event.stopImmediatePropagation();
    },{capture:true,passive:false});
  }
  document.addEventListener('visibilitychange',()=>{last=0;});
  window.ExperienceReplay={configure:value=>{adapter=value;},tick,
    now:storyNow,rate,delay:milliseconds=>milliseconds/rate(),
    inAutoplay:()=>phase==='replay'||phase==='complete',isLocked:()=>phase!=='idle',
    getState:()=>({phase,age,replayAge,playbackRate:rate(),sceneKey:phaseKey,sceneAge:phaseAge,attempts,hitAt,
      lightsOffCount,replayPrepared,preparingReplay,preparationError,preparationAttempts,inputLocked:phase!=='idle',grayscale:document.documentElement.classList.contains('is-involuntary-replay'),
      floaters:floaters.length,history:history.map(item=>({...item}))})};
})();
