// Stream MP4s using the browser's range requests. Keep complete-file loading as
// a fallback for hosts that do not support seeking, rather than blocking every
// first visit on downloading all three films.
export function createMazeFilms(viewport) {
  const clips = [
    {src:'./maze-water-film-web.mp4?v=151', fallback:'./maze-water-film-lite.mp4?v=151', duration:16.2},
    {src:'./maze-slab-film-web.mp4?v=151', fallback:'./maze-slab-film-lite.mp4?v=151', duration:13.7333333333},
    {src:'./maze-ending-film-web.mp4?v=151', fallback:'./maze-ending-film-lite.mp4?v=151', duration:1142/30, particles:true}
  ];
  const layer = document.createElement('div');
  layer.className = 'maze-film-layer';
  layer.setAttribute('aria-hidden','true');
  Object.assign(layer.style, {
    position:'absolute', inset:'0', zIndex:'0', overflow:'hidden',
    pointerEvents:'none', opacity:'0', visibility:'hidden'
  });
  const videos = clips.map(clip => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.playsInline = true;
    video.controls = false;
    video.loop = false;
    video.volume = 0;
    video.muted = true; video.defaultMuted = true;
    video.setAttribute('muted','');
    video.disablePictureInPicture = true;
    video.disableRemotePlayback = true;
    video.tabIndex = -1;
    video.setAttribute('playsinline','');
    video.setAttribute('webkit-playsinline','');
    video.setAttribute('aria-hidden','true');
    Object.assign(video.style, {
      position:'absolute', inset:'0', width:'100%', height:'100%',
      objectFit:'cover', objectPosition:'50% 50%', display:'none',
      pointerEvents:'none'
    });
    layer.append(video);
    return video;
  });
  viewport.prepend(layer);
  const connection=globalThis.navigator?.connection;
  const preferLite=!!connection?.saveData||(Number.isFinite(connection?.downlink)&&connection.downlink<2);
  const preparations=clips.map(()=>({prepared:false,loading:false,progress:0,error:'',bytes:0,totalBytes:0,url:null,promise:null,mode:'none',attempts:0,quality:preferLite?'lite':'web'}));
  let downloadQueue=Promise.resolve(),preloadTask=null,assembledFrame=false;
  let disposed=false,sourceRecoveryRun=-1,sourceRecoveries=0;
  const pendingLoads=new Set(),downloads=new Set();

  let index = -1, generation = 0, ended = false, waiting = false, error = '';
  let opacity = 0, wantedPlaying = false, resumeGeneration = -1;
  let observedTime = 0, lastAdvanceAt = performance.now();
  let observedBuffered=0,lastBufferAt=performance.now();
  let slowWindowAt=performance.now(),slowWindowTime=0;
  // Older browsers without userActivation still get an audible play attempt;
  // their own autoplay policy can reject it and use the muted fallback below.
  let started=false,recovering=false,soundAllowed=globalThis.navigator?.userActivation?.hasBeenActive!==false;
  const current = () => videos[index] || null;
  const clamp = value => Math.max(0, Math.min(1,value));
  const ease = value => {const t=clamp(value); return t*t*(3-2*t);};
  const hide = () => {opacity=0; layer.style.opacity='0';};
  const describeError = cause => cause?.message || 'Video unavailable. Please try again.';

  function sourceReady(video) {
    return video.readyState>=1 && video.videoWidth>0 && video.videoHeight>0 && !video.error;
  }
  function loadSource(clipIndex,src,mode) {
    if(disposed)return Promise.reject(new Error('Video player closed'));
    const video=videos[clipIndex],prepared=preparations[clipIndex];
    prepared.mode=mode;prepared.attempts++;
    return new Promise((resolve,reject)=>{
      let timeout,settled=false;
      const cleanup=()=>{
        clearTimeout(timeout);
        pendingLoads.delete(cancel);
        for(const type of ['loadedmetadata','loadeddata','canplay'])video.removeEventListener(type,check);
        video.removeEventListener('error',failed);video.removeEventListener('progress',progress);
      };
      const finish=cause=>{
        if(settled)return;settled=true;cleanup();
        if(cause)reject(cause);else resolve(true);
      };
      const check=()=>{if(sourceReady(video))finish();};
      const failed=()=>finish(new Error(video.error?.message||'Could not load the video.'));
      const cancel=()=>finish(new Error('Video player closed'));
      const progress=()=>{clearTimeout(timeout);timeout=setTimeout(()=>finish(new Error('Video connection timed out.')),30000);check();};
      for(const type of ['loadedmetadata','loadeddata','canplay'])video.addEventListener(type,check);
      video.addEventListener('error',failed);video.addEventListener('progress',progress);
      pendingLoads.add(cancel);
      // Standby films need their headers, not a competing full download. The
      // active film switches to auto buffering immediately before play().
      video.preload=index===clipIndex&&wantedPlaying?'auto':'metadata';
      progress();
      try {video.src=src;video.load();check();}catch(cause){finish(cause);}
    });
  }
  function nativeURL(clipIndex,retry=false) {
    const url=new URL(preparations[clipIndex].quality==='lite'?clips[clipIndex].fallback:clips[clipIndex].src,import.meta.url);
    if(retry)url.searchParams.set('retry',Date.now().toString(36));
    return url.href;
  }

  async function download(clipIndex) {
    const prepared=preparations[clipIndex];
    if(prepared.prepared)return true;
    const controller=new AbortController();
    downloads.add(controller);
    let timeout;
    const noteProgress=()=>{clearTimeout(timeout);timeout=setTimeout(()=>controller.abort(),45000);};
    noteProgress();
    try {
      const response=await fetch(nativeURL(clipIndex),{credentials:'same-origin',signal:controller.signal});
      if(!response.ok)throw new Error('Could not load the video ('+response.status+').');
      if((response.headers.get('content-type')||'').includes('text/html'))throw new Error('The video source did not return a video file.');
      prepared.totalBytes=Number(response.headers.get('content-length'))||0;
      let blob;
      if(response.body?.getReader) {
        const reader=response.body.getReader(),chunks=[];
        for(;;) {
          const {done,value}=await reader.read();if(done)break;
          noteProgress();
          chunks.push(value);prepared.bytes+=value.byteLength;
          prepared.progress=prepared.totalBytes?Math.min(.99,prepared.bytes/prepared.totalBytes):0;
        }
        blob=new Blob(chunks,{type:'video/mp4'});
      } else blob=await response.blob();
      if(!blob.size)throw new Error('The video file is empty.');
      if(prepared.totalBytes&&blob.size<prepared.totalBytes)throw new Error('The video did not finish downloading.');
      const url=URL.createObjectURL(new Blob([blob],{type:'video/mp4'}));
      try {await loadSource(clipIndex,url,'blob');}
      catch(cause) {URL.revokeObjectURL(url);throw cause;}
      if(prepared.url)URL.revokeObjectURL(prepared.url);
      prepared.url=url;prepared.prepared=true;prepared.bytes=blob.size;
      prepared.totalBytes=blob.size;prepared.progress=1;prepared.error='';return true;
    } catch(cause) {
      prepared.error=controller.signal.aborted?'Video loading timed out. Please try again.':describeError(cause);
      prepared.progress=0;return false;
    } finally {clearTimeout(timeout);downloads.delete(controller);}
  }
  async function prepareSource(clipIndex,blobOnly=false) {
    const prepared=preparations[clipIndex];
    // Transient connection failures and negative cached responses must not
    // permanently poison a chapter for the rest of the visit.
    for(let attempt=0;!blobOnly&&attempt<3;attempt++) {
      if(disposed)return false;
      try {
        await loadSource(clipIndex,nativeURL(clipIndex,prepared.attempts>0),'native');
        if(prepared.url){URL.revokeObjectURL(prepared.url);prepared.url=null;}
        prepared.prepared=true;prepared.error='';prepared.progress=1;return true;
      } catch(cause) {prepared.error=describeError(cause);prepared.quality='lite';}
    }
    if(disposed)return false;
    const task=downloadQueue.then(()=>download(clipIndex),()=>download(clipIndex));
    downloadQueue=task.then(()=>undefined,()=>undefined);
    return task;
  }
  function prepare(clipIndex,blobOnly=false) {
    if(disposed||!Number.isInteger(clipIndex)||!preparations[clipIndex])return Promise.resolve(false);
    const prepared=preparations[clipIndex];
    if(prepared.prepared&&sourceReady(videos[clipIndex]))return Promise.resolve(true);
    if(prepared.promise)return prepared.promise;
    prepared.loading=true;prepared.error='';prepared.progress=0;prepared.bytes=0;
    prepared.prepared=false;
    prepared.promise=prepareSource(clipIndex,blobOnly).finally(()=>{prepared.promise=null;prepared.loading=false;});
    return prepared.promise;
  }

  function fail(cause, run = generation) {
    if(run!==generation || index<0)return false;
    error=describeError(cause); waiting=false; wantedPlaying=false;
    resumeGeneration=-1; current()?.pause(); hide();
    return false;
  }

  videos.forEach(video => {
    video.addEventListener('ended', () => {
      if(video!==current() || !video.ended)return;
      ended=true; waiting=false; wantedPlaying=false; resumeGeneration=-1;
      if(index!==2)hide();
    });
    for(const type of ['waiting','stalled'])video.addEventListener(type, () => {
      if(video===current() && wantedPlaying && !document.hidden)waiting=true;
    });
    for(const type of ['playing','canplay','timeupdate'])video.addEventListener(type, () => {
      if(video!==current())return;
      if(video.readyState>=3)waiting=false;
      if(video.currentTime>observedTime+.001) {
        observedTime=video.currentTime; lastAdvanceAt=performance.now();waiting=false;started=true;
      }
    });
    video.addEventListener('error', () => {
      if(video!==current())return;
      // The loader owns errors during preparation and tries the alternate
      // source before surfacing an error to the journey.
      if(!preparations[index]?.loading&&started)recoverSource(video,generation);
    });
    video.addEventListener('pause',()=>{
      if(video!==current()||!video.paused||!preparations[index]?.prepared)return;
      if(video.ended){ended=true;waiting=false;wantedPlaying=false;if(index!==2)hide();return;}
      recoverMuted(video,generation);
    });
  });

  // Called in the original input event so its user activation can unlock sound.
  // Loading metadata never plays the films or produces audio.
  function unlockAudio(event) {
    const activation=globalThis.navigator?.userActivation?.isActive===true;
    const trustedKey=event?.isTrusted===true&&['pointerdown','keydown'].includes(event.type);
    // Wheel events alone must not repeatedly unmute and interrupt playback.
    if(!activation&&!trustedKey)return Promise.resolve(false);
    soundAllowed=true;
    const video=current(), run=generation;
    if(!video || !preparations[index]?.prepared || !video.muted || !wantedPlaying || document.hidden)return Promise.resolve(false);
    video.muted=false;
    return Promise.resolve(video.play()).then(() => run===generation && video===current(), () => {
      if(run!==generation || video!==current())return false;
      video.muted=true;
      recoverMuted(video,run);
      return false;
    });
  }

  async function playWithFallback(video,run,allowRecovery=true) {
    const play=()=>{
      let timer;
      let time=video.currentTime,advancedAt=performance.now(),buffered=0,bufferAt=advancedAt;
      return Promise.race([
        Promise.resolve(video.play()),
        new Promise((_,reject)=>{timer=setInterval(()=>{
          const now=performance.now();
          if(video.currentTime>time+.005){time=video.currentTime;advancedAt=now;}
          const end=video.buffered.length?video.buffered.end(video.buffered.length-1):0;
          if(end>buffered+.02){buffered=end;bufferAt=now;}
          // A slow high-resolution connection gets one lower-bitrate attempt.
          // On the lightweight source, growing buffers are allowed to finish.
          if(preparations[index]?.quality==='web'&&now-advancedAt>9000)
            reject(new Error('Slow connection. Switching to a lighter video.'));
          else if(now-Math.max(advancedAt,bufferAt)>45000)
            reject(new Error('Video connection interrupted.'));
        },500);})
      ]).finally(()=>clearInterval(timer));
    };
    try {
      await play();
    } catch(cause) {
      if(run!==generation || video!==current())return false;
      if(cause?.name!=='NotAllowedError') {
        if(!allowRecovery)throw cause;
        return recoverSource(video,run);
      }
      video.muted=true;
      try {await play();}
      catch(fallbackCause) {
        if(run!==generation||video!==current())return false;
        if(!allowRecovery)throw fallbackCause;
        return recoverSource(video,run);
      }
    }
    if(run!==generation || video!==current())return false;
    waiting=false;started=true;lastAdvanceAt=performance.now();
    slowWindowAt=lastAdvanceAt;slowWindowTime=video.currentTime;
    return true;
  }

  function preload(priority=0) {
    // Only prepare the requested upcoming passage. In particular the ending
    // must not compete with the first film on a visitor's initial connection.
    if(!preloadTask)preloadTask=prepare(priority).finally(()=>{preloadTask=null;});
    return preloadTask;
  }
  function recoverMuted(video,run=generation) {
    if(run!==generation||video!==current()||sourceRecoveryRun===run||!preparations[index]?.prepared||!wantedPlaying||ended||video.ended||error||document.hidden||recovering)return;
    recovering=true;video.muted=true;waiting=true;
    playWithFallback(video,run).finally(()=>{if(run===generation)recovering=false;});
  }
  async function recoverSource(video,run=generation) {
    if(disposed||run!==generation||video!==current()||sourceRecoveryRun===run||!wantedPlaying||ended)return false;
    if(sourceRecoveries>=2)return fail(new Error(video.error?.message||'Video connection interrupted. Please try again.'),run);
    sourceRecoveries++;sourceRecoveryRun=run;waiting=true;
    const clipIndex=index,at=video.currentTime;
    const wasLite=preparations[clipIndex].quality==='lite';
    preparations[clipIndex].quality='lite';
    preparations[clipIndex].prepared=false;
    const resume=async blobOnly=>{
      const ok=await prepare(clipIndex,blobOnly);
      if(run!==generation||video!==current()||disposed)return false;
      if(!ok)throw new Error(preparations[clipIndex].error||'Could not load the video.');
      video.playbackRate=globalThis.ExperienceReplay?.rate?.()||1;video.preservesPitch=true;
      try {video.currentTime=Math.min(at,Math.max(0,video.duration-.05));}catch(_){}
      observedTime=at;observedBuffered=0;lastAdvanceAt=lastBufferAt=performance.now();
      return document.hidden?true:playWithFallback(video,run,false);
    };
    try {
      return await resume(wasLite&&preparations[clipIndex].mode!=='blob');
    } catch(cause) {
      if(run!==generation||video!==current()||disposed)return false;
      if(preparations[clipIndex].mode!=='blob') {
        preparations[clipIndex].prepared=false;
        try {return await resume(true);}catch(fallbackCause){return fail(fallbackCause,run);}
      }
      return fail(cause,run);
    } finally {if(sourceRecoveryRun===run)sourceRecoveryRun=-1;}
  }

  async function begin(nextIndex) {
    if(!Number.isInteger(nextIndex) || !videos[nextIndex])return false;
    reset();
    const run=generation;
    index=nextIndex; ended=false; waiting=true; error=''; wantedPlaying=true;
    sourceRecoveries=0;
    observedTime=observedBuffered=0;lastAdvanceAt=lastBufferAt=performance.now();
    slowWindowAt=lastAdvanceAt;slowWindowTime=0;
    const video=current();
    const prepared=await prepare(nextIndex);
    if(run!==generation||video!==current())return false;
    if(!prepared)return fail(new Error(preparations[nextIndex].error||'Could not load the video. Please try again.'),run);
    video.style.display=clips[nextIndex].particles?'none':'block';
    layer.style.visibility=clips[nextIndex].particles?'hidden':'visible';
    video.preload='auto'; video.muted=!soundAllowed;
    video.playbackRate=globalThis.ExperienceReplay?.rate?.()||1;
    video.preservesPitch=true;
    try {video.currentTime=0;} catch(_) {}
    if(document.hidden) {
      resumeGeneration=run; waiting=false;
      return true;
    }
    // Preparation has completed. Do not hide or skip a movie merely because
    // the real network took longer than an arbitrary short startup timer.
    return playWithFallback(video,run);
  }

  function reset() {
    assembledFrame=false;layer.style.zIndex='0';
    generation++; index=-1; ended=false; waiting=false; error='';
    wantedPlaying=false; resumeGeneration=-1; observedTime=0;
    started=false;recovering=false;
    sourceRecoveryRun=-1;sourceRecoveries=0;
    lastAdvanceAt=performance.now(); hide(); layer.style.visibility='hidden';
    for(const video of videos) {
      video.pause();
      video.volume=0;
      // Rewind only the next active film in begin(); seeking all three here
      // makes the first-to-second-pass transition decode unused films at once.
      video.style.display='none';
    }
  }

  function getState() {
    const video=current(),prepared=preparations[index];
    const duration=video && Number.isFinite(video.duration) && video.duration>0
      ? video.duration : clips[index]?.duration || 0;
    return {
      active:index>=0, index, currentTime:video?.currentTime || 0, duration,
      playing:!!video && video.readyState>=2 && !video.paused && !video.ended && !document.hidden,
      ended, waiting, error, opacity,assembledFrame,
      muted:video?.muted || false,
      readyState:video?.readyState || 0,
      networkState:video?.networkState || 0,
      videoWidth:video?.videoWidth || 0, videoHeight:video?.videoHeight || 0,
      source:index<0?null:preparations[index].quality==='lite'?clips[index].fallback:clips[index].src,
      quality:prepared?.quality||null,actualSource:video?.currentSrc||video?.src||null,
      blobSource:prepared?.mode==='blob',sourceMode:prepared?.mode||'none',prepared:prepared?.prepared||false,loading:prepared?.loading||false,
      preparationError:prepared?.error||'',
      preparations:preparations.map(({prepared,loading,progress,error,bytes,totalBytes,mode,attempts,quality})=>({prepared,loading,progress,error,bytes,totalBytes,mode,attempts,quality})),
      pausedByVisibility:resumeGeneration===generation
    };
  }

  function update() {
    const video=current();
    if(!video)return getState();
    if(video.ended) {ended=true; waiting=false; wantedPlaying=false;}
    if(!document.hidden && wantedPlaying && !ended && !error && preparations[index]?.prepared) {
      const now=performance.now();
      const buffered=video.buffered.length?video.buffered.end(video.buffered.length-1):0;
      if(buffered>observedBuffered+.02){observedBuffered=buffered;lastBufferAt=performance.now();}
      if(video.currentTime>observedTime+.001) {
        observedTime=video.currentTime;lastAdvanceAt=performance.now();waiting=false;started=true;
      } else if(started) {
        const prepared=preparations[index];
        if(prepared.quality==='web'&&now-lastAdvanceAt>9000)
          recoverSource(video,generation);
        else if(now-Math.max(lastAdvanceAt,lastBufferAt)>45000)
          recoverSource(video,generation);
      }
      const windowSeconds=(now-slowWindowAt)/1000;
      if(started&&preparations[index].quality==='web'&&windowSeconds>=8) {
        if(video.currentTime-slowWindowTime<windowSeconds*video.playbackRate*.5)
          recoverSource(video,generation);
        slowWindowAt=now;slowWindowTime=video.currentTime;
      }
      if(video.paused&&!video.seeking)recoverMuted(video,generation);
    }
    const state=getState();
    opacity=index===2?(error?0:ease(state.currentTime/1.25)):
      ended || error ? 0 : ease(state.currentTime/1.25)*ease((state.duration-state.currentTime)/1.4);
    layer.style.opacity=index===2?(assembledFrame?'1':'0'):String(opacity);
    video.volume=opacity;
    return getState();
  }

  function visibilityChanged() {
    const video=current();
    if(!video || !wantedPlaying || ended || error)return;
    if(document.hidden) {
      resumeGeneration=generation;
      video.pause(); waiting=false;
    } else if(resumeGeneration===generation) {
      resumeGeneration=-1;
      if(preparations[index]?.prepared) {waiting=true;lastAdvanceAt=lastBufferAt=slowWindowAt=performance.now();slowWindowTime=video.currentTime;playWithFallback(video,generation);}
    }
  }
  function dispose() {
    if(disposed)return;
    disposed=true;reset();
    document.removeEventListener('visibilitychange',visibilityChanged);
    document.removeEventListener('pointerdown',unlockAudio,true);
    document.removeEventListener('keydown',unlockAudio,true);
    for(const cancel of [...pendingLoads])cancel();
    for(const controller of downloads)controller.abort();
    for(let i=0;i<videos.length;i++) {
      videos[i].removeAttribute('src');videos[i].load();
      if(preparations[i].url)URL.revokeObjectURL(preparations[i].url);
    }
    layer.remove();
  }

  document.addEventListener('visibilitychange',visibilityChanged);
  document.addEventListener('pointerdown',unlockAudio,{capture:true,passive:true});
  document.addEventListener('keydown',unlockAudio,{capture:true});
  function presentAssembledFrame(objectPosition='50% 50%') {
    if(index!==2||!current()||current().readyState<2)return false;
    assembledFrame=true;layer.style.zIndex='2';layer.style.visibility='visible';layer.style.opacity='1';
    current().style.display='block';current().style.objectPosition=objectPosition;return true;
  }
  function finishEnding(){
    if(index!==2)return;
    ended=true;waiting=false;wantedPlaying=false;resumeGeneration=-1;
    current()?.pause();assembledFrame=false;hide();layer.style.visibility='hidden';
  }
  return {model:layer, videos, prepare, preload, begin, update, reset, dispose, getState, unlockAudio,presentAssembledFrame,finishEnding};
}
