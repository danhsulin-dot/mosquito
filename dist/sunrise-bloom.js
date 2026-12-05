// Decoded image frames keep the scroll story independent of hosted video seeks.
(() => {
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n)),ease=n=>{n=clamp(n);return n*n*(3-2*n);};
  const coarse=matchMedia('(pointer:coarse)').matches,baseEnd=25.75;
  let active=false,ready=false,error='',target=0,progress=0,lastAt=0,inputCount=0,touchY=null;
  let manifest=null,manifestPromise=null,prewarming=false,frameTime=0,frameIndex=-1,seed=0;
  let wantedAtlas=-1,wantedNext=-1,lastAtlas=-1,clock=0;
  const blobs=new Map(),fetching=new Map(),decoded=new Map(),decoding=new Map();
  let waterBand=null,waterLayer=null;
  function timeline(p){
    const keys=[[0,0],[.16,7],[.22,10.5],[.35,17.5],[.52,23.5],[.58,baseEnd],[1,baseEnd]];
    for(let i=1;i<keys.length;i++)if(p<=keys[i][0]){const a=keys[i-1],b=keys[i];return a[1]+(b[1]-a[1])*clamp((p-a[0])/(b[0]-a[0]));}return baseEnd;
  }
  const atlasFor=index=>Math.floor(index/manifest.framesPerAtlas);
  const sourceFrame=time=>clamp(time*manifest.fps,0,manifest.frameCount-1);
  function getBlob(index){
    if(blobs.has(index))return Promise.resolve(blobs.get(index));if(fetching.has(index))return fetching.get(index);
    const pending=fetch(manifest.atlases[index].url).then(r=>{if(!r.ok)throw new Error('Images could not load');return r.blob();})
      .then(blob=>{blobs.set(index,blob);fetching.delete(index);return blob;}).catch(cause=>{fetching.delete(index);throw cause;});
    fetching.set(index,pending);return pending;
  }
  function trimCache(){
    for(const [index,entry] of [...decoded].sort((a,b)=>a[1].used-b[1].used)){
      if(decoded.size<=3)break;if(index===wantedAtlas||index===wantedNext||index===lastAtlas)continue;
      entry.bitmap.close();decoded.delete(index);
    }
  }
  function ensureAtlas(index){
    if(decoded.has(index)){decoded.get(index).used=++clock;return Promise.resolve(true);}if(decoding.has(index))return decoding.get(index);
    const pending=getBlob(index).then(blob=>createImageBitmap(blob,coarse?{resizeWidth:manifest.width*manifest.columns/2,
      resizeHeight:manifest.height*manifest.rows/2,resizeQuality:'high'}:{})).then(bitmap=>{
        decoded.set(index,{bitmap,used:++clock});decoding.delete(index);error='';trimCache();return true;
      }).catch(cause=>{decoding.delete(index);error=cause?.message||'Images could not load';return false;});
    decoding.set(index,pending);return pending;
  }
  function warmCompressed(){
    if(prewarming)return;prewarming=true;const first=atlasFor(12*manifest.fps),last=atlasFor(Math.ceil(baseEnd*manifest.fps));
    const queue=Array.from({length:last-first+1},(_,i)=>i+first);
    const worker=async()=>{while(queue.length){try{await getBlob(queue.shift());}catch(_){}}};
    Promise.all([worker(),worker(),worker()]).finally(()=>prewarming=false);
  }
  function preload(){
    if(!manifestPromise)manifestPromise=fetch('sunrise-frames/manifest.json?v=97').then(r=>{if(!r.ok)throw new Error('Image data could not load');return r.json();})
      .then(data=>manifest=data).catch(cause=>{manifestPromise=null;error=cause.message;throw cause;});
    return manifestPromise.then(async()=>{const loaded=await Promise.all([ensureAtlas(atlasFor(12*manifest.fps)),ensureAtlas(atlasFor(Math.ceil(baseEnd*manifest.fps))),window.SunriseFlowers.preload()]);
      ready=loaded.every(Boolean);warmCompressed();return ready;});
  }
  function plantSequence(){
    seed=crypto.getRandomValues(new Uint32Array(1))[0];window.SunriseFlowers.start(seed);
  }
  function start(){active=true;target=progress=0;lastAt=0;inputCount=0;touchY=null;plantSequence();preload().catch(()=>{});}
  function reset(){active=false;target=progress=0;lastAt=0;touchY=null;window.SunriseFlowers?.reset();for(const e of decoded.values())e.bitmap.close();decoded.clear();ready=false;lastAtlas=wantedAtlas=wantedNext=-1;}
  function advance(delta){if(!active||!Number.isFinite(delta))return;target=clamp(target+clamp(delta,-480,480)/13500);inputCount++;}
  function outline(ctx,w,h,time){
    const scale=w/1528,base=h*.68,horizon=clamp(.025+ease(time/6.4)*.975),arc=ease((time-2.8)/4);
    ctx.save();ctx.strokeStyle='#fbfcfc';ctx.lineWidth=Math.max(1.4,7*scale);ctx.lineCap='round';ctx.lineJoin='round';
    ctx.save();ctx.beginPath();ctx.rect(-10,0,w*horizon+10,h);ctx.clip();ctx.beginPath();ctx.moveTo(0,base+86*scale);
    ctx.quadraticCurveTo(w*.5,base-86*scale,w,base+86*scale);ctx.stroke();ctx.restore();
    if(arc>0){ctx.beginPath();ctx.arc(780*scale,base+6*scale,222*scale,Math.PI,Math.PI+Math.PI*arc);ctx.stroke();}ctx.restore();
  }
  function frameAvailable(time){
    if(!manifest)return false;const index=Math.floor(sourceFrame(time)),other=Math.min(manifest.frameCount-1,index+1),a=atlasFor(index),b=atlasFor(other);wantedAtlas=a;wantedNext=b;
    ensureAtlas(a);if(b!==a)ensureAtlas(b);return decoded.has(a)&&decoded.has(b);
  }
  function drawFrame(ctx,w,h,index,alpha){
    if(alpha<=0)return;const a=atlasFor(index),entry=decoded.get(a);if(!entry)return;entry.used=++clock;lastAtlas=a;
    const fw=entry.bitmap.width/manifest.columns,fh=entry.bitmap.height/manifest.rows,local=index%manifest.framesPerAtlas;
    const sx=local%manifest.columns*fw,sy=Math.floor(local/manifest.columns)*fh,cut=fh*739/1080;
    const skyWidth=Math.min(w,Math.round(fw*Math.min(w/fw,h/fh))),scale=skyWidth/fw;
    const left=Math.floor((w-skyWidth)/2),right=w-left-skyWidth,hy=h*.68,top=hy-cut*scale;
    ctx.globalAlpha=alpha;ctx.drawImage(entry.bitmap,sx,sy,fw,cut,left,top,skyWidth,cut*scale);
    // Keep the whole sun inside wide screens, extending only the empty sky's
    // edge colour rather than enlarging/cropping the celestial subject.
    if(left>0)ctx.drawImage(entry.bitmap,sx,sy,1,cut,0,top,left,cut*scale);
    if(right>0)ctx.drawImage(entry.bitmap,sx+fw-1,sy,1,cut,left+skyWidth,top,right,cut*scale);
    if(left===0&&right===0){
      ctx.drawImage(entry.bitmap,sx,sy+cut,fw,fh-cut,0,hy,w,h-hy);
      return;
    }
    // Blend the contained horizon into the full-width sea over a short band.
    // Composing it first keeps the frame interpolation's additive weights intact.
    const band=Math.min(h-hy,Math.max(36,Math.min(72,h*.07)));
    const sourceBand=(fh-cut)*band/(h-hy),q=Math.min(devicePixelRatio||1,1.5);
    if(!waterBand){waterBand=document.createElement('canvas');waterLayer=document.createElement('canvas');}
    const bw=Math.ceil(w*q),bh=Math.ceil(band*q);
    for(const canvas of [waterBand,waterLayer])if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
    const base=waterBand.getContext('2d'),layer=waterLayer.getContext('2d');
    base.clearRect(0,0,bw,bh);layer.clearRect(0,0,bw,bh);
    base.drawImage(entry.bitmap,sx,sy+cut,fw,sourceBand,0,0,bw,bh);
    layer.drawImage(entry.bitmap,sx,sy+cut,fw,sourceBand,left*q,0,skyWidth*q,bh);
    if(left>0)layer.drawImage(entry.bitmap,sx,sy+cut,1,sourceBand,0,0,left*q,bh);
    if(right>0)layer.drawImage(entry.bitmap,sx+fw-1,sy+cut,1,sourceBand,(left+skyWidth)*q,0,right*q,bh);
    layer.save();layer.globalCompositeOperation='destination-in';
    const fade=layer.createLinearGradient(0,0,0,bh);
    fade.addColorStop(0,'rgba(0,0,0,1)');fade.addColorStop(.2,'rgba(0,0,0,.9)');
    fade.addColorStop(.5,'rgba(0,0,0,.5)');fade.addColorStop(.8,'rgba(0,0,0,.1)');fade.addColorStop(1,'rgba(0,0,0,0)');
    layer.fillStyle=fade;layer.fillRect(0,0,bw,bh);layer.restore();
    base.drawImage(waterLayer,0,0);
    ctx.drawImage(waterBand,0,hy,w,band);
    ctx.drawImage(entry.bitmap,sx,sy+cut+sourceBand,fw,fh-cut-sourceBand,0,hy+band,w,h-hy-band);
  }
  function drawFlowers(ctx,w,h){
    window.SunriseFlowers.draw(ctx,w,h,progress);
  }
  function render(ctx,w,h,now){
    ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);if(!active)return;
    const dt=lastAt?Math.min(80,Math.max(0,now-lastAt)):16;lastAt=now;
    let next=progress+(target-progress)*(1-Math.exp(-dt/95));if(Math.abs(target-next)<.00002)next=target;
    const desired=timeline(next);if((desired<9||frameAvailable(Math.max(12,desired)))&&window.SunriseFlowers.canRender(next))progress=next;
    const time=timeline(progress),colorAlpha=ease((time-9)/3);
    if(colorAlpha>0&&manifest){const position=sourceFrame(Math.max(12,time)),index=Math.floor(position),nextIndex=Math.min(manifest.frameCount-1,index+1);
      if(decoded.has(atlasFor(index))){const mix=decoded.has(atlasFor(nextIndex))?position-index:0;
        ctx.save();ctx.globalCompositeOperation='lighter';drawFrame(ctx,w,h,index,colorAlpha*(1-mix));
        if(mix>0)drawFrame(ctx,w,h,nextIndex,colorAlpha*mix);ctx.restore();lastAtlas=atlasFor(index);frameIndex=index;frameTime=Math.max(12,time);
      }
    }
    const lineAlpha=1-ease((time-9.5)/2);if(lineAlpha>0){ctx.save();ctx.globalAlpha=lineAlpha;outline(ctx,w,h,time);ctx.restore();}
    if(progress>=.60)drawFlowers(ctx,w,h);
  }
  const panelEvent=event=>Boolean(event.target.closest?.('#chapter-nav-root'));
  addEventListener('wheel',event=>{if(!active||panelEvent(event))return;event.preventDefault();event.stopImmediatePropagation();const k=event.deltaMode===1?18:event.deltaMode===2?innerHeight:1;advance(event.deltaY*k);},{passive:false,capture:true});
  addEventListener('keydown',event=>{if(!active||panelEvent(event)||event.target.closest('button,a'))return;const amounts={ArrowDown:220,ArrowRight:220,PageDown:900,' ':650,ArrowUp:-220,ArrowLeft:-220,PageUp:-900};
    if(!(event.key in amounts)&&!['Home','End'].includes(event.key))return;event.preventDefault();event.stopImmediatePropagation();
    if(event.key==='Home')target=0;else if(event.key==='End')target=1;else advance(amounts[event.key]);},{capture:true});
  addEventListener('pointerdown',event=>{if(active&&!panelEvent(event)&&event.pointerType==='touch'&&!event.target.closest('button,a'))touchY=event.clientY;});
  addEventListener('pointermove',event=>{if(!active||panelEvent(event)||touchY===null||event.pointerType!=='touch')return;event.preventDefault();advance((touchY-event.clientY)*4);touchY=event.clientY;},{passive:false});
  for(const name of ['pointerup','pointercancel'])addEventListener(name,()=>touchY=null);
  window.SunriseScene={start,reset,preload,render,cancelInput:()=>{touchY=null;},seek:value=>{if(active){target=progress=clamp(value);lastAt=0;touchY=null;}},getState:()=>{const field=window.SunriseFlowers.getState(progress);return{active,ready,error:error||field.error,target,progress,time:timeline(progress),duration:48,
    frameTime,frameIndex,paused:true,seeking:false,inputCount,smoothOutline:true,renderer:'frame-atlas',decodedAtlases:decoded.size,
    stage:progress>=.999?'complete':progress>=.60?'flowers':timeline(progress)<9.5?'outline':timeline(progress)<14.5?'ocean':'sunrise',
    seed,flowerCount:field.visibleCount,flowers:field.flowers};}};
})();
