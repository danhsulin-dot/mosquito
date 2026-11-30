// Decode the supplied track once. A crossfaded PCM loop avoids replaying its
// 1.6-second silent lead-in or relying on media-element end/restart timing.
(() => {
  const src='entry-journey-music.m4a?v=91',level=.52;
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
  const ease=n=>{n=clamp(n);return n*n*(3-2*n);};
  // The scene supplies matching flight and text-exit coordinates, so the
  // music keeps receding through the searching line's final fade.
  let journeyFadeStart=.72,journeyFadeEnd=1;
  const journeySmoothing=.1;
  const journeyVolume=progress=>{
    const remaining=1-ease((progress-journeyFadeStart)/(journeyFadeEnd-journeyFadeStart));
    // Recede audibly earlier, leaving a softer tail instead of a loud final drop.
    return Math.expm1(1.5*remaining)/Math.expm1(1.5);
  };
  const bytes=fetch(src).then(response=>{if(!response.ok)throw new Error('Music unavailable');return response.arrayBuffer();});
  bytes.catch(()=>{});
  let context=null,buffer=null,loading=null,source=null,envelope=null,journeyGain=null;
  let active=false,unlocked=false,error='',generation=0,sourceAt=0,stoppedElapsed=0,sourceStopAt=Infinity;
  let fadeIn=3,fadeOutAt=null,fadeOutDuration=0,fadeOutFrom=0;
  let maxProgress=0,journeyTarget=1,journeyFrom=1,journeyAt=0;
  let sourceDuration=0,trimStart=0,trimEnd=0,overlap=0,loopBoundaryStep=0,minLoopRms=0;
  function ensureContext(){
    if(!context){
      const AudioContext=window.AudioContext||window.webkitAudioContext;
      if(!AudioContext){error='Web Audio unavailable';return null;}
      context=new AudioContext({latencyHint:'playback'});
    }
    return context;
  }
  function prepare(original){
    sourceDuration=original.duration;
    const rate=original.sampleRate,channels=original.numberOfChannels,step=Math.max(1,Math.round(rate*.01));
    const samples=Array.from({length:channels},(_,channel)=>original.getChannelData(channel));
    let energy=0;for(let i=0;i<original.length;i+=8)for(const data of samples)energy+=data[i]*data[i];
    const average=Math.sqrt(energy/(Math.ceil(original.length/8)*channels));
    const threshold=Math.max(.0005,average*.008);
    let first=0,last=original.length,found=false;
    const isSound=offset=>{
      const end=Math.min(original.length,offset+step);let sum=0;
      for(const data of samples)for(let i=offset;i<end;i++)sum+=data[i]*data[i];
      return Math.sqrt(sum/Math.max(1,(end-offset)*channels))>threshold;
    };
    for(let i=0;i<original.length;i+=step)if(isSound(i)){first=Math.max(0,i-Math.round(rate*.003));found=true;break;}
    if(!found)throw new Error('Music track is silent');
    for(let i=Math.max(0,original.length-step);i>=first;i-=step)if(isSound(i)){last=Math.min(original.length,i+step+Math.round(rate*.003));break;}
    trimStart=first/rate;trimEnd=last/rate;
    const count=last-first,cross=Math.max(8,Math.min(Math.round(rate*.22),Math.floor(count*.08))),period=count-cross;
    overlap=cross/rate;
    const result=context.createBuffer(channels,period,rate);
    let minimum=Infinity;
    for(let channel=0;channel<channels;channel++){
      const input=samples[channel],output=result.getChannelData(channel);
      // A circular crossfade is baked into the beginning of the period. The
      // last sample then meets its original neighbour at the loop boundary.
      for(let i=0;i<cross;i++){
        const phase=i/(cross-1)*Math.PI/2;
        output[i]=input[first+period+i]*Math.cos(phase)+input[first+i]*Math.sin(phase);
      }
      output.set(input.subarray(first+cross,first+period),cross);
      loopBoundaryStep=Math.max(loopBoundaryStep,Math.abs(output[0]-output[period-1]));
      const window=Math.max(1,Math.round(rate*.05));
      for(let i=0;i<period;i+=window){let sum=0;const end=Math.min(period,i+window);
        for(let j=i;j<end;j++)sum+=output[j]*output[j];
        minimum=Math.min(minimum,Math.sqrt(sum/(end-i)));
      }
    }
    minLoopRms=Number.isFinite(minimum)?minimum:0;
    return result;
  }
  function load(){
    if(buffer)return Promise.resolve(buffer);
    if(loading)return loading;
    const ctx=ensureContext();if(!ctx)return Promise.reject(new Error(error));
    loading=bytes.then(data=>ctx.decodeAudioData(data.slice(0))).then(decoded=>{
      buffer=prepare(decoded);error='';return buffer;
    }).catch(cause=>{loading=null;error=cause?.message||'Music unavailable';throw cause;});
    return loading;
  }
  function elapsed(){return source&&context?Math.max(0,Math.min(context.currentTime,sourceStopAt)-sourceAt):stoppedElapsed;}
  function envelopeLevel(now=context?.currentTime||0){
    if(!source)return 0;
    if(fadeOutAt!==null)return fadeOutFrom*(1-clamp((now-fadeOutAt)/Math.max(.0001,fadeOutDuration)));
    return level*clamp((now-sourceAt)/Math.max(.0001,fadeIn));
  }
  function journeyLevel(now=context?.currentTime||0){
    return journeyFrom+(journeyTarget-journeyFrom)*clamp((now-journeyAt)/journeySmoothing);
  }
  function disconnectSource(){
    if(!source)return;
    const old=source;stoppedElapsed=elapsed();source=null;
    try{old.stop();}catch(_){}
    old.disconnect();envelope?.disconnect();journeyGain?.disconnect();envelope=null;journeyGain=null;
  }
  function begin(run){
    if(!active||run!==generation||document.hidden||source||!buffer||context.state!=='running')return;
    source=context.createBufferSource();source.buffer=buffer;source.loop=true;
    source.loopStart=0;source.loopEnd=buffer.duration;
    envelope=context.createGain();journeyGain=context.createGain();
    sourceAt=context.currentTime;stoppedElapsed=0;sourceStopAt=Infinity;fadeOutAt=null;fadeOutDuration=0;
    envelope.gain.setValueAtTime(fadeIn>0?0:level,sourceAt);
    if(fadeIn>0)envelope.gain.linearRampToValueAtTime(level,sourceAt+fadeIn);
    journeyTarget=journeyVolume(maxProgress);journeyFrom=journeyTarget;journeyAt=sourceAt;
    journeyGain.gain.setValueAtTime(journeyTarget,sourceAt);
    source.connect(envelope).connect(journeyGain).connect(context.destination);
    const current=source;
    current.onended=()=>{
      if(source!==current)return;
      stoppedElapsed=elapsed();source=null;current.disconnect();envelope?.disconnect();journeyGain?.disconnect();
      envelope=null;journeyGain=null;
    };
    source.start(sourceAt);error='';
  }
  function play(){
    if(!active||document.hidden)return;
    const ctx=ensureContext();if(!ctx)return;
    const run=generation;
    const resumed=ctx.state==='running'?Promise.resolve():ctx.resume();
    Promise.all([resumed,load()]).then(()=>{if(active&&run===generation)begin(run);})
      .catch(cause=>{if(active&&run===generation)error=cause?.message||'Music playback unavailable';});
  }
  function unlock(){
    const ctx=ensureContext();if(!ctx)return Promise.resolve(false);
    // Resume synchronously in the opening gesture; decode can complete later.
    const resumed=ctx.state==='running'?Promise.resolve():ctx.resume();
    return Promise.all([resumed,load()]).then(()=>{unlocked=ctx.state==='running';return unlocked;})
      .catch(cause=>{error=cause?.message||'Music unavailable';return false;});
  }
  function start(seconds=3){
    if(active){play();return;}
    generation++;disconnectSource();active=true;
    fadeIn=Math.max(0,Number(seconds)||0)/(window.ExperienceReplay?.rate?.()||1);
    maxProgress=0;journeyTarget=journeyFrom=1;fadeOutAt=null;stoppedElapsed=0;
    play();
  }
  function setJourney(progress,fadeStart=journeyFadeStart,fadeEnd=journeyFadeEnd){
    if(!active||!Number.isFinite(progress))return;
    journeyFadeStart=clamp(fadeStart);journeyFadeEnd=Math.max(journeyFadeStart+.0001,clamp(fadeEnd));
    maxProgress=Math.max(maxProgress,clamp(progress));
    const next=journeyVolume(maxProgress);
    if(next===journeyTarget||(next!==0&&Math.abs(next-journeyTarget)<.000001))return;
    const now=context?.currentTime||0,current=journeyLevel(now);
    journeyFrom=current;journeyTarget=next;journeyAt=now;
    if(journeyGain){
      journeyGain.gain.cancelScheduledValues(now);journeyGain.gain.setValueAtTime(current,now);
      journeyGain.gain.linearRampToValueAtTime(next,now+journeySmoothing);
    }
  }
  function stop(seconds=.2){
    active=false;generation++;
    if(!source)return;
    const ctx=context,duration=Math.max(0,Number(seconds)||0)/(window.ExperienceReplay?.rate?.()||1),now=ctx.currentTime;
    if(!duration||ctx.state!=='running'){disconnectSource();return;}
    fadeOutFrom=envelopeLevel(now);fadeOutAt=now;fadeOutDuration=duration;sourceStopAt=now+duration;
    envelope.gain.cancelScheduledValues(now);envelope.gain.setValueAtTime(fadeOutFrom,now);
    envelope.gain.linearRampToValueAtTime(0,sourceStopAt);
    try{source.stop(sourceStopAt+.01);}catch(_){}
  }
  function reset(){
    active=false;generation++;disconnectSource();stoppedElapsed=0;sourceAt=0;sourceStopAt=Infinity;
    maxProgress=0;journeyTarget=journeyFrom=1;journeyAt=context?.currentTime||0;fadeOutAt=null;error='';
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){if(context?.state==='running')context.suspend().catch(()=>{});}
    else if(active){if(source)context.resume().catch(()=>{});else play();}
  });
  // A mere focus change does not interrupt audible music. A stopped journey
  // never restarts when the user returns to the page or clicks a later scene.
  addEventListener('focus',()=>{if(active&&!document.hidden)play();});
  for(const event of ['pointerdown','keydown'])addEventListener(event,()=>{
    if(active&&!document.hidden)play();
  },{capture:true});
  window.EntryMusic={start,stop,reset,unlock,setJourney,getState:()=>{
    const time=elapsed(),duration=buffer?.duration||0;
    return{active,paused:!source||context?.state!=='running'||context.currentTime>=sourceStopAt,
      loop:true,volume:envelopeLevel()*journeyLevel(),unlocked,currentTime:duration?time%duration:0,duration,
      elapsed:time,loopCount:duration?Math.floor(time/duration):0,src,error,engine:'WebAudio',
      sourceDuration,trimStart,trimEnd,overlap,loopBoundaryStep,minLoopRms,journeyProgress:maxProgress,
      journeyGain:journeyLevel(),journeyFadeStart,journeyFadeEnd,fadeInSeconds:fadeIn,ready:!!buffer,contextState:context?.state||'uninitialized'};
  }};
})();
