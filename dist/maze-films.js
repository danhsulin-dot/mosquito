// Stream MP4s using the browser's range requests. Keep complete-file loading as
// a fallback for hosts that do not support seeking, rather than blocking every
// first visit on downloading all three films.
export function createMazeFilms(viewport) {
  const clips = [
    {src:'./maze-water-film.mp4?v=141', duration:16.2},
    {src:'./maze-slab-film.mp4?v=141', duration:13.7333333333},
    {src:'./maze-ending-film.mp4?v=147', duration:1142/30, particles:true}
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
  const preparations=clips.map(()=>({prepared:false,loading:false,progress:0,error:'',bytes:0,totalBytes:0,url:null,promise:null,mode:'none',attempts:0}));
  let downloadQueue=Promise.resolve(),preloadTask=null;
  let disposed=false,sourceRecoveryRun=-1,sourceRecoveries=0;
  const pendingLoads=new Set(),downloads=new Set();

  let index = -1, generation = 0, ended = false, waiting = false, error = '';
  let opacity = 0, wantedPlaying = false, resumeGeneration = -1;
  let observedTime = 0, lastAdvanceAt = performance.now();
  // Older browsers without userActivation still get an audible play attempt;
  // their own autoplay policy can reject it and use the muted fallback below.
  let started=false,recovering=false,soundAllowed=globalThis.navigator?.userActivation?.hasBeenActive!==false;
  const current = () => videos[index] || null;
  const clamp = value => Math.max(0, Math.min(1,value));
  const ease = value => {const t=clamp(value); return t*t*(3-2*t);};
  const hide = () => {opacity=0; layer.style.opacity='0';};
  const describeError = cause => cause?.message || '视频暂时无法播放';

  function sourceReady(video) {
    return video.readyState>=1 && video.videoWidth>0 && video.videoHeight>0 && !video.error;
  }
  function loadSource(clipIndex,src,mode) {
    if(disposed)return Promise.reject(new Error('影像已关闭'));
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
      const failed=()=>finish(new Error(video.error?.message||'视频暂时无法载入'));
      const cancel=()=>finish(new Error('影像已关闭'));
      const progress=()=>{clearTimeout(timeout);timeout=setTimeout(()=>finish(new Error('视频连接超时')),30000);check();};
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
    const url=new URL(clips[clipIndex].src,import.meta.url);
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
      const response=await fetch(new URL(clips[clipIndex].src,import.meta.url),{credentials:'same-origin',signal:controller.signal});
      if(!response.ok)throw new Error('视频载入失败（'+response.status+'）');
      if((response.headers.get('content-type')||'').includes('text/html'))throw new Error('视频地址未返回影像文件');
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
      if(!blob.size)throw new Error('视频文件为空');
      if(prepared.totalBytes&&blob.size<prepared.totalBytes)throw new Error('视频文件未完整载入');
      const url=URL.createObjectURL(new Blob([blob],{type:'video/mp4'}));
      try {await loadSource(clipIndex,url,'blob');}
      catch(cause) {URL.revokeObjectURL(url);throw cause;}
      if(prepared.url)URL.revokeObjectURL(prepared.url);
      prepared.url=url;prepared.prepared=true;prepared.bytes=blob.size;
      prepared.totalBytes=blob.size;prepared.progress=1;prepared.error='';return true;
    } catch(cause) {
      prepared.error=controller.signal.aborted?'视频载入超时，请重试':describeError(cause);
      prepared.progress=0;return false;
    } finally {clearTimeout(timeout);downloads.delete(controller);}
  }
  async function prepareSource(clipIndex) {
    const prepared=preparations[clipIndex];
    // Transient connection failures and negative cached responses must not
    // permanently poison a chapter for the rest of the visit.
    for(let attempt=0;attempt<2;attempt++) {
      if(disposed)return false;
      try {
        await loadSource(clipIndex,nativeURL(clipIndex,prepared.attempts>0),'native');
        if(prepared.url){URL.revokeObjectURL(prepared.url);prepared.url=null;}
        prepared.prepared=true;prepared.error='';prepared.progress=1;return true;
      } catch(cause) {prepared.error=describeError(cause);}
    }
    if(disposed)return false;
    const task=downloadQueue.then(()=>download(clipIndex),()=>download(clipIndex));
    downloadQueue=task.then(()=>undefined,()=>undefined);
    return task;
  }
  function prepare(clipIndex) {
    if(disposed||!Number.isInteger(clipIndex)||!preparations[clipIndex])return Promise.resolve(false);
    const prepared=preparations[clipIndex];
    if(prepared.prepared&&sourceReady(videos[clipIndex]))return Promise.resolve(true);
    if(prepared.promise)return prepared.promise;
    prepared.loading=true;prepared.error='';prepared.progress=0;prepared.bytes=0;
    prepared.prepared=false;
    prepared.promise=prepareSource(clipIndex).finally(()=>{prepared.promise=null;prepared.loading=false;});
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

  async function playWithFallback(video,run) {
    const play=()=>{
      let timer;
      return Promise.race([
        Promise.resolve(video.play()),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('视频连接暂时中断')),30000);})
      ]).finally(()=>clearTimeout(timer));
    };
    try {
      await play();
    } catch(cause) {
      if(run!==generation || video!==current())return false;
      if(cause?.name!=='NotAllowedError')return sourceRecoveryRun===run?fail(cause,run):recoverSource(video,run);
      video.muted=true;
      try {await play();}
      catch(fallbackCause) {if(run!==generation||video!==current())return false;return fail(fallbackCause,run);}
    }
    if(run!==generation || video!==current())return false;
    waiting=false;started=true;lastAdvanceAt=performance.now();
    return true;
  }

  function preload(priority=0) {
    if(!preloadTask)preloadTask=(async()=>{
      let ok=true;
      for(let i=priority;i<clips.length&&ok;i++)ok=await prepare(i);
      return ok;
    })().finally(()=>{preloadTask=null;});
    return preloadTask;
  }
  function recoverMuted(video,run=generation) {
    if(run!==generation||video!==current()||!preparations[index]?.prepared||!wantedPlaying||ended||video.ended||error||document.hidden||recovering)return;
    recovering=true;video.muted=true;waiting=true;
    playWithFallback(video,run).finally(()=>{if(run===generation)recovering=false;});
  }
  async function recoverSource(video,run=generation) {
    if(disposed||run!==generation||video!==current()||sourceRecoveryRun===run||!wantedPlaying||ended)return false;
    if(sourceRecoveries>=2)return fail(new Error(video.error?.message||'视频连接中断，请重试'),run);
    sourceRecoveries++;sourceRecoveryRun=run;waiting=true;
    const clipIndex=index,at=video.currentTime;
    preparations[clipIndex].prepared=false;
    try {
      const ok=await prepare(clipIndex);
      if(run!==generation||video!==current()||disposed)return false;
      if(!ok)return fail(new Error(preparations[clipIndex].error||'视频暂时无法载入'),run);
      try {video.currentTime=Math.min(at,Math.max(0,video.duration-.05));}catch(_){}
      lastAdvanceAt=performance.now();
      return document.hidden?true:playWithFallback(video,run);
    } finally {if(sourceRecoveryRun===run)sourceRecoveryRun=-1;}
  }

  async function begin(nextIndex) {
    if(!Number.isInteger(nextIndex) || !videos[nextIndex])return false;
    reset();
    const run=generation;
    index=nextIndex; ended=false; waiting=true; error=''; wantedPlaying=true;
    sourceRecoveries=0;
    observedTime=0; lastAdvanceAt=performance.now();
    const video=current();
    const prepared=await prepare(nextIndex);
    if(run!==generation||video!==current())return false;
    if(!prepared)return fail(new Error(preparations[nextIndex].error||'视频未载入，请重试'),run);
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
    generation++; index=-1; ended=false; waiting=false; error='';
    wantedPlaying=false; resumeGeneration=-1; observedTime=0;
    started=false;recovering=false;
    sourceRecoveryRun=-1;sourceRecoveries=0;
    lastAdvanceAt=performance.now(); hide(); layer.style.visibility='hidden';
    for(const video of videos) {
      video.pause();
      video.volume=0;
      try {video.currentTime=0;} catch(_) {}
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
      ended, waiting, error, opacity,
      muted:video?.muted || false,
      readyState:video?.readyState || 0,
      networkState:video?.networkState || 0,
      videoWidth:video?.videoWidth || 0, videoHeight:video?.videoHeight || 0,
      source:clips[index]?.src || null,
      blobSource:prepared?.mode==='blob',sourceMode:prepared?.mode||'none',prepared:prepared?.prepared||false,loading:prepared?.loading||false,
      preparationError:prepared?.error||'',
      preparations:preparations.map(({prepared,loading,progress,error,bytes,totalBytes,mode,attempts})=>({prepared,loading,progress,error,bytes,totalBytes,mode,attempts})),
      pausedByVisibility:resumeGeneration===generation
    };
  }

  function update() {
    const video=current();
    if(!video)return getState();
    if(video.ended) {ended=true; waiting=false; wantedPlaying=false;}
    if(!document.hidden && wantedPlaying && !ended && !error && preparations[index]?.prepared) {
      if(video.currentTime>observedTime+.001) {
        observedTime=video.currentTime;lastAdvanceAt=performance.now();waiting=false;started=true;
      } else if(started&&performance.now()-lastAdvanceAt>20000) {
        recoverSource(video,generation);
      }
      if(video.paused&&!video.seeking)recoverMuted(video,generation);
    }
    const state=getState();
    opacity=index===2?(error?0:ease(state.currentTime/1.25)):
      ended || error ? 0 : ease(state.currentTime/1.25)*ease((state.duration-state.currentTime)/1.4);
    layer.style.opacity=index===2?'0':String(opacity);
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
      if(preparations[index]?.prepared) {waiting=true;lastAdvanceAt=performance.now();playWithFallback(video,generation);}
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
  return {model:layer, videos, prepare, preload, begin, update, reset, dispose, getState, unlockAudio};
}
