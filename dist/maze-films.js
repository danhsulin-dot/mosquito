// Cache complete MP4s as Blob URLs before decoding. The static host serves
// whole files but does not support the byte ranges requested by video.src.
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
    // No remote src: ordinary fetch succeeds where native range loading stalls.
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
  const preparations=clips.map(()=>({prepared:false,loading:false,progress:0,error:'',bytes:0,totalBytes:0,url:null,promise:null}));
  let downloadQueue=Promise.resolve(),preloadTask=null;

  let index = -1, generation = 0, ended = false, waiting = false, error = '';
  let opacity = 0, wantedPlaying = false, resumeGeneration = -1;
  let observedTime = 0, lastAdvanceAt = performance.now();
  let started=false,recovering=false,soundAllowed=globalThis.navigator?.userActivation?.hasBeenActive===true;
  const current = () => videos[index] || null;
  const clamp = value => Math.max(0, Math.min(1,value));
  const ease = value => {const t=clamp(value); return t*t*(3-2*t);};
  const hide = () => {opacity=0; layer.style.opacity='0';};
  const describeError = cause => cause?.message || '视频暂时无法播放';

  async function download(clipIndex) {
    const prepared=preparations[clipIndex];
    if(prepared.prepared)return true;
    const controller=new AbortController();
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
      const video=videos[clipIndex];
      try {video.src=url;video.preload='auto';video.load();}
      catch(cause) {URL.revokeObjectURL(url);throw cause;}
      prepared.url=url;prepared.prepared=true;prepared.bytes=blob.size;
      prepared.totalBytes=blob.size;prepared.progress=1;prepared.error='';return true;
    } catch(cause) {
      prepared.error=controller.signal.aborted?'视频载入超时，请重试':describeError(cause);
      prepared.progress=0;return false;
    } finally {clearTimeout(timeout);prepared.loading=false;}
  }
  function prepare(clipIndex) {
    if(!Number.isInteger(clipIndex)||!preparations[clipIndex])return Promise.resolve(false);
    const prepared=preparations[clipIndex];
    if(prepared.prepared)return Promise.resolve(true);
    if(prepared.promise)return prepared.promise;
    prepared.loading=true;prepared.error='';prepared.progress=0;prepared.bytes=0;
    // Direct chapter entry shares the same queue; two large downloads never compete.
    const task=downloadQueue.then(()=>download(clipIndex),()=>download(clipIndex));
    prepared.promise=task.finally(()=>{prepared.promise=null;});
    downloadQueue=prepared.promise.then(()=>undefined,()=>undefined);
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
      fail(new Error(video.error?.message || '视频暂时无法载入'));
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
    try {
      await video.play();
    } catch(cause) {
      if(run!==generation || video!==current())return false;
      if(cause?.name!=='NotAllowedError')return fail(cause,run);
      video.muted=true;
      try {await video.play();}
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

  async function begin(nextIndex) {
    if(!Number.isInteger(nextIndex) || !videos[nextIndex])return false;
    reset();
    const run=generation;
    index=nextIndex; ended=false; waiting=true; error=''; wantedPlaying=true;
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
      blobSource:!!prepared?.url,prepared:prepared?.prepared||false,loading:prepared?.loading||false,
      preparationError:prepared?.error||'',
      preparations:preparations.map(({prepared,loading,progress,error,bytes,totalBytes})=>({prepared,loading,progress,error,bytes,totalBytes})),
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
        fail(new Error('视频播放暂时中断，请重试'));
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

  document.addEventListener('visibilitychange', () => {
    const video=current();
    if(!video || !wantedPlaying || ended || error)return;
    if(document.hidden) {
      resumeGeneration=generation;
      video.pause(); waiting=false;
    } else if(resumeGeneration===generation) {
      resumeGeneration=-1;
      if(preparations[index]?.prepared) {waiting=true;lastAdvanceAt=performance.now();playWithFallback(video,generation);}
    }
  });

  document.addEventListener('pointerdown',unlockAudio,{capture:true,passive:true});
  document.addEventListener('keydown',unlockAudio,{capture:true});
  return {model:layer, videos, prepare, preload, begin, update, reset, getState, unlockAudio};
}
