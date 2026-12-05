// Media time drives the two short automatic passages; wheel motion drives the gaps.
export function createMazeJourney({motion,films,slabStart=32,waterLength=50,trackLength=136}) {
  const storyNow=()=>globalThis.ExperienceReplay?.now?.()??performance.now();
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
  const ease=n=>{n=clamp(n);return n*n*(3-2*n);};
  const cues={needle:230/30,hands:109/30,train:10.5,assemble:1030/30};
  let phase='off',manualSeconds=0,cubeBase=0,run=0,filmStart=0,manualFloor=0;
  let media=null,waitSeconds=0,retryPending=false,lastRetryAt=-Infinity;
  let transitionAge=0,transitionStart=null,transitionStartedAt=null,hiddenAt=null;
  let transitionSpeed=1.05,filmEntrySpeed=0,filmClock=0,clockRaw=0,clockAt=0,clockLast=0;
  let autoplay=false;
  function visibilityChanged(){
    const now=storyNow()/1000;
    if(document.hidden)hiddenAt=now;
    else if(hiddenAt!==null){if(transitionStartedAt!==null)transitionStartedAt+=now-hiddenAt;
      clockLast=clockAt=now;hiddenAt=null;}
  }
  globalThis.document?.addEventListener?.('visibilitychange',visibilityChanged);
  const automatic=()=>['film1','film2','transition3','loading3','film3','ending'].includes(phase);
  const preparing=()=>['loading1','loading2','loading3'].includes(phase);
  const thirdDistance=waterLength+6,endingDistance=trackLength-5;
  function stopMotion(now) {
    motion.land(now);motion.state.mode='rolling';
  }
  function handBack(index,now) {
    if(index===2){phase='ending';motion.state.mode='ending';motion.state.velocity=0;return;}
    phase=index===0?'bridge':'transition3';manualSeconds=0;cubeBase=0;
    if(index===1){transitionAge=0;transitionStart=motion.state.distance;transitionStartedAt=now;
      transitionSpeed=Math.max(1.05,motion.state.velocity);films.prepare?.(2);}
    manualFloor=motion.state.distance;waitSeconds=0;retryPending=false;
    if(index===0)stopMotion(now);
    else {motion.state.mode='rolling';motion.state.lastInputAt=now;}
  }
  function retryManually(index,now) {
    if(index===2){phase='transition3';transitionAge=0;transitionStart=motion.state.distance;transitionStartedAt=now;
      transitionSpeed=Math.max(1.05,motion.state.velocity);retryPending=true;lastRetryAt=now;return;}
    phase=index===0?'intro':'bridge';manualSeconds=4;retryPending=true;
    if(index===1)cubeBase=1;
    waitSeconds=0;stopMotion(now);
  }
  function begin(index,now) {
    if(index===1)films.prepare?.(2);
    const loadingPhase='loading'+(index+1);
    phase=loadingPhase;retryPending=false;lastRetryAt=now;
    media=null;waitSeconds=0;
    const current=++run;
    films.begin(index).then(ok=>{
      if(current!==run||phase!==loadingPhase)return;
      const now=storyNow()/1000;
      if(!ok){retryManually(index,now);return;}
      filmStart=motion.state.distance;filmEntrySpeed=Math.max(1.05,motion.state.velocity);phase='film'+(index+1);
      media=films.getState();filmClock=clockRaw=media.currentTime||0;clockAt=clockLast=now;
      if(index!==2)stopMotion(now);
    }).catch(()=>{if(current===run&&phase===loadingPhase)retryManually(index,storyNow()/1000);});
  }
  // Monotone Hermite interpolation makes the change into the road continuous.
  function segment(t,start,end,duration,v0,v1) {
    const u=clamp(t/duration),u2=u*u,u3=u2*u;
    return (2*u3-3*u2+1)*start+(u3-2*u2+u)*duration*v0
      +(-2*u3+3*u2)*end+(u3-u2)*duration*v1;
  }
  function movieDistance(index,time,duration) {
    if(index===0)return filmStart+(26-filmStart)*ease(time/duration);
    if(index===2){const average=(endingDistance-filmStart)/duration;
      return segment(time,filmStart,endingDistance,duration,Math.min(filmEntrySpeed,average*2.5),average);}
    if(filmStart>=slabStart)return accelerate(time,filmStart,47,duration,Math.min(.8,(47-filmStart)/duration*.65));
    const cue=cues.hands,remaining=Math.max(.1,duration-cue);
    const join=Math.min((slabStart-filmStart)/cue,(47-slabStart)/remaining*.65);
    return time<=cue?segment(time,filmStart,slabStart,cue,0,join)
      :accelerate(time-cue,slabStart,47,remaining,join);
  }
  // Integrate an increasing, smoothly eased velocity: never brake at the last
  // stone. Acceleration is zero at the two boundaries of the stone passage.
  function accelerate(time,start,end,duration,v0) {
    const u=clamp(time/duration),average=(end-start)/duration;
    return start+duration*(v0*u+2*(average-v0)*(u*u*u-.5*u*u*u*u));
  }
  function stoneExitSpeed(duration) {
    const remaining=filmStart>=slabStart?duration:duration-cues.hands;
    const start=filmStart>=slabStart?filmStart:slabStart;
    const average=(47-start)/remaining;
    const v0=filmStart>=slabStart?Math.min(.8,average*.65):Math.min((slabStart-filmStart)/cues.hands,average*.65);
    return 2*average-v0;
  }
  // A presentation clock fills the gaps between 30fps decoded media frames.
  // It stays within 120ms of the movie and resynchronizes immediately on seek.
  function presentationTime(dt,now,duration) {
    const raw=clamp(media.currentTime||0,0,duration);
    if(Math.abs(raw-clockRaw)>.45||raw<clockRaw-.05||media.ended){
      filmClock=clockRaw=raw;clockAt=clockLast=now;return raw;
    }
    if(raw!==clockRaw){clockRaw=raw;clockAt=now;}
    if(media.playing&&!media.waiting&&!media.ended) {
      const predicted=Math.min(duration,raw+Math.min(.10,Math.max(0,now-clockAt)));
      const rate=clamp(1+(predicted-filmClock)*4,.85,1.15);
      filmClock=Math.min(duration,raw+.12,filmClock+Math.min(.1,Math.max(0,now-clockLast))*rate);
    } else filmClock=Math.max(filmClock,raw);
    clockLast=now;return filmClock;
  }
  function transitionDistance(age) {
    const v0=transitionSpeed,v1=Math.max(v0,2.3),u=clamp(age/4);
    const travel=v0*Math.min(age,4)+(v1-v0)*4*(u*u*u-.5*u*u*u*u)+v1*Math.max(0,age-4);
    const free=transitionStart+travel,softStart=endingDistance-28,headroom=24;
    return free<=softStart?free:softStart+headroom*(1-Math.exp(-(free-softStart)/headroom));
  }
  function step(dt,now,tangentY) {
    media=films.update();
    if(autoplay&&globalThis.document?.hidden){motion.state.velocity=0;return;}
    if(phase==='ending'){motion.state.mode='ending';motion.state.velocity=0;return;}
    if(phase==='transition3'||phase==='loading3') {
      const old=motion.state.distance;
      if(transitionStart===null)transitionStart=old;
      if(transitionStartedAt===null)transitionStartedAt=now-transitionAge;
      if(!globalThis.document?.hidden)transitionAge=Math.max(transitionAge,now-transitionStartedAt);
      const target=transitionDistance(transitionAge);
      motion.state.distance=Math.max(old,target);
      motion.state.velocity=dt>0?(motion.state.distance-old)/dt:0;
      motion.state.mode='rolling';motion.state.lastInputAt=now;
      if(phase==='transition3'&&motion.state.distance>=thirdDistance&&(!retryPending||now-lastRetryAt>3))begin(2,now);
      return;
    }
    if(['film1','film2','film3'].includes(phase)) {
      const index=phase==='film1'?0:phase==='film2'?1:2;
      const duration=Number.isFinite(media.duration)&&media.duration>0?media.duration:(index===0?16.2:index===1?412/30:1142/30);
      const t=index===0?clamp(media.currentTime||0,0,duration):presentationTime(dt,now,duration),old=motion.state.distance;
      // During buffering the media clock stops, so the marble and new wakes stop too.
      const target=movieDistance(index,t,duration);
      motion.state.distance=Math.max(old,target);
      motion.state.velocity=dt>0?(motion.state.distance-old)/dt:0;
      motion.state.acceleration=0;motion.state.mode='rolling';motion.state.lastInputAt=now;
      // Some browsers decode the last frame but never dispatch ended after a
      // slow GPU frame. The final video frame is sufficient to finish safely.
      const lastFrameReady=index===2&&media.readyState>=2&&media.currentTime>=duration-1/30;
      if(media.ended||lastFrameReady) {
        if(index===2)films.finishEnding?.();
        motion.state.distance=index===0?26:index===1?47:endingDistance;
        if(index===1)motion.state.velocity=stoneExitSpeed(duration);
        handBack(index,now);
      } else if(media.error) {
        retryManually(index,now);
      } else {
        waitSeconds=media.waiting&&!media.loading?waitSeconds+dt:0;
        // The media loader owns stalls and alternate sources. Resetting here
        // would discard data that a slower connection is still receiving.
      }
      return;
    }
    const old=motion.state.distance;
    if(autoplay&&['intro','bridge','loading1','loading2'].includes(phase)) {
      if(retryPending&&now-lastRetryAt>1)begin(phase==='intro'?0:1,now);
      motion.input(240,now);
    }
    motion.step(dt,now,tangentY);
    if(['intro','bridge','loading1','loading2'].includes(phase)) {
      const first=phase==='intro'||phase==='loading1';
      const speed=first?1.8:.8;
      const delta=clamp(motion.state.distance-old,-speed*dt,speed*dt);
      const limit=first?20:Math.min(slabStart-.25,Math.max(29.2,manualFloor+3.25));
      motion.state.distance=clamp(old+delta,manualFloor,Math.max(limit,old));
      motion.state.velocity=dt>0?(motion.state.distance-old)/dt:0;
      if(delta>.00001&&now-motion.state.lastInputAt<.30&&!(globalThis.document?.hidden))manualSeconds=Math.min(4,manualSeconds+dt);
      if(manualSeconds>=4&&!preparing()&&!retryPending)begin(first?0:1,now);
    }
  }
  function visuals() {
    const t=media?.currentTime||0;
    if(phase==='intro'||phase==='loading1')return {tail:0,cubes:0,slabs:0,road:false};
    if(phase==='film1')return {tail:ease((t-cues.needle)/1.05),cubes:0,slabs:0,road:false};
    if(phase==='bridge'||phase==='loading2')return {tail:1,cubes:cubeBase+(1-cubeBase)*ease((manualSeconds-.6)/2),slabs:0,road:false};
    if(phase==='film2')return {tail:1,cubes:1,slabs:ease((t-cues.hands)/1.1),road:t>=cues.hands};
    if(['transition3','loading3','film3','ending'].includes(phase))return {tail:1,cubes:1,slabs:1,road:true};
    return null;
  }
  return {
    step,visuals,isAutomatic:automatic,isPreparing:preparing,
    input(delta,now) {
      films.unlockAudio();
      if(automatic())return false;
      if(retryPending&&now-lastRetryAt>1&&Number.isFinite(delta)&&delta!==0)begin(phase==='intro'?0:1,now);
      return motion.input(delta,now);
    },
    reset(entry='drop',options={}) {
      autoplay=options.autoplay===true;
      run++;films.reset();media=null;manualSeconds=0;waitSeconds=0;retryPending=false;lastRetryAt=-Infinity;manualFloor=0;cubeBase=entry==='cubes'?1:0;
      phase=['drop','water'].includes(entry)?'intro':['tail','cubes'].includes(entry)?'bridge':'off';
      transitionAge=0;transitionStart=null;transitionStartedAt=null;hiddenAt=null;
      transitionSpeed=1.05;filmEntrySpeed=0;filmClock=clockRaw=clockAt=clockLast=0;
      if(entry==='slabs')phase='transition3';
      if(entry==='particles')phase='transition3';
      if(entry==='ending')phase='ending';
      if(phase==='bridge')manualFloor=entry==='tail'?26:28;
    },
    stop(){run++;films.reset();phase='off';media=null;manualSeconds=0;retryPending=false;transitionAge=0;transitionStart=null;transitionStartedAt=null;hiddenAt=null;autoplay=false;filmClock=clockRaw=clockAt=clockLast=0;},
    dispose(){globalThis.document?.removeEventListener?.('visibilitychange',visibilityChanged);},
    getState:()=>({phase,autoplay,automatic:automatic(),preparing:preparing(),retryPending,manualSeconds,manualRequired:4,cues:{...cues},transitionAge,
      endingComplete:phase==='ending',endingTime:phase==='ending'?1142/30:phase==='film3'?media?.currentTime||0:0,
      transitionBlend:ease((motion.state.distance-waterLength+6)/12),transitionSpeed,filmClock,
      filmStart,media:films.getState()})
  };
}
