// A seeded, local garden: living flowers and their reflections share one water plane.
(() => {
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const ease=t=>{t=clamp(t);return t*t*(3-2*t);};
  function random(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
  let active=false,seed=0,sequence=0,plants=[],scenic=[],ripples=[],background=null,texture=null;
  let viewW=0,viewH=0,started=0,renderedAt=0,cacheBudget=0;
  const horizon=.32;
  function item(x,y,at,id,scenery=false){
    const value=(seed+Math.imul(id+1,2654435761))>>>0,r=random(value),genes=window.GardenFlowers.create(value,{vivid:!scenery});
    const outcome=r(),heightClass=r();
    // The stem and flower crown are independent traits: a large bloom can sit
    // close to the water while a small bud may rise above its neighbours.
    const stemRatio=heightClass<.62?.22+r()*.25:heightClass<.91?.47+r()*.22:.69+r()*.17;
    const headScale=.55+r()*1.01;
    return {id,seed:value,genes,x,y,at,scenery,life:outcome<.19?'bud':outcome<.40?'fleeting':outcome<.56?'unfolding':'flourishing',
      stemRatio,headScale,duration:3.2+r()*2.6,opening:1.8+r()*3.1,
      bloomLimit:.5+r()*.3,fadeAt:25+r()*22,fadeDuration:17+r()*16,phase:r()*6.28,cache:null,key:'',state:null};
  }
  function start(now=performance.now()){
    reset();active=true;started=now;seed=crypto.getRandomValues(new Uint32Array(1))[0];
    const r=random(seed^0xa486b219),small=innerWidth<600;
    const clusters=[
      {x:.025,y:.61,rx:.063,ry:.062,n:7},{x:.137,y:.49,rx:.065,ry:.046,n:6},
      {x:.245,y:.389,rx:.054,ry:.025,n:5},{x:.035,y:.90,rx:.085,ry:.085,n:8},
      {x:.885,y:.485,rx:.062,ry:.054,n:7},{x:.963,y:.675,rx:.059,ry:.067,n:7},
      {x:.789,y:.382,rx:.051,ry:.023,n:4},{x:.944,y:.905,rx:.079,ry:.081,n:8}
    ];
    scenic=[];
    for(const cluster of clusters){
      const count=small?Math.max(3,cluster.n-1):cluster.n;
      for(let j=0;j<count;j++){
        const x=clamp(cluster.x+(r()+r()-1)*cluster.rx*1.55,.005,.995);
        const y=clamp(cluster.y+(r()+r()-1)*cluster.ry*1.45,horizon+.022,.99);
        const f=item(x,y,now-14000-r()*16000,400+scenic.length,true);
        // Most bank plants remain a living frame as a few buds and faded heads
        // interrupt its rhythm. The pool keeps the original mixed lifecycles.
        const state=r();f.life=state<.12?'bud':state<.28?'unfolding':state>.965?'fleeting':'flourishing';
        if(r()<.16)f.genes=window.GardenFlowers.create(f.seed,{vivid:true});
        f.headScale*=.64+r()*.36;
        scenic.push(f);
      }
    }
  }
  function reset(){active=false;plants=[];scenic=[];ripples=[];sequence=0;started=0;renderedAt=0;}
  function waterAt(x,y){return y>=horizon+.025 && (y>.52 || (x>(.52-y)*1.1&&x<1-(.52-y)*1.05));}
  function plant(x,y,w,h,now=performance.now()){
    if(!active||!w||!h)return null;
    const nx=clamp(x/w),ny=clamp(y/h);
    if(!waterAt(nx,y/h))return null;
    const f=item(nx,ny,now,++sequence);plants.push(f);
    if(plants.length>64)plants.shift();
    ripples.push({x:nx,y:ny,at:now,seed:f.seed});if(ripples.length>20)ripples.shift();
    return f.id;
  }
  function gradient(ctx,stops,x=0,y=0,x2=0,y2=viewH){const g=ctx.createLinearGradient(x,y,x2,y2);stops.forEach(([p,c])=>g.addColorStop(p,c));return g;}
  function glow(ctx,x,y,rx,ry,color,alpha=1){
    ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color);g.addColorStop(1,'rgba(180,209,232,0)');ctx.fillStyle=g;ctx.globalAlpha=alpha;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  function shores(c,w,h){
    // Different contours on each side replace the old mirrored parallel bands.
    // All solid land stays above .52h and outside the open central water lane.
    c.save();
    c.fillStyle=gradient(c,[[0,'rgba(142,167,190,.74)'],[1,'rgba(126,159,176,.30)']],0,h*.12,0,h*.43);
    c.beginPath();c.moveTo(-w*.02,h*.19);
    c.bezierCurveTo(w*.035,h*.16,w*.07,h*.235,w*.119,h*.245);
    c.bezierCurveTo(w*.166,h*.252,w*.175,h*.278,w*.224,h*.278);
    c.bezierCurveTo(w*.282,h*.279,w*.325,h*.31,w*.454,h*.325);
    c.bezierCurveTo(w*.329,h*.343,w*.224,h*.385,w*.17,h*.425);
    c.bezierCurveTo(w*.09,h*.44,w*.026,h*.45,-w*.02,h*.447);c.closePath();c.fill();
    c.fillStyle=gradient(c,[[0,'rgba(133,157,181,.69)'],[1,'rgba(109,153,170,.26)']],w,h*.13,w,h*.44);
    c.beginPath();c.moveTo(w*1.02,h*.15);
    c.bezierCurveTo(w*.969,h*.174,w*.966,h*.239,w*.914,h*.24);
    c.bezierCurveTo(w*.87,h*.232,w*.847,h*.283,w*.804,h*.28);
    c.bezierCurveTo(w*.73,h*.268,w*.71,h*.314,w*.554,h*.326);
    c.bezierCurveTo(w*.68,h*.349,w*.747,h*.385,w*.81,h*.41);
    c.bezierCurveTo(w*.89,h*.447,w*.967,h*.47,w*1.02,h*.45);c.closePath();c.fill();
    c.fillStyle=gradient(c,[[0,'rgba(101,141,158,.68)'],[.57,'rgba(104,153,160,.65)'],[1,'rgba(116,156,173,.40)']],0,h*.31,w*.1,h*.52);
    c.beginPath();c.moveTo(-w*.02,h*.34);
    c.bezierCurveTo(w*.055,h*.351,w*.09,h*.325,w*.146,h*.366);
    c.bezierCurveTo(w*.208,h*.389,w*.244,h*.372,w*.293,h*.383);
    c.bezierCurveTo(w*.225,h*.40,w*.197,h*.428,w*.151,h*.438);
    c.bezierCurveTo(w*.095,h*.446,w*.083,h*.482,w*.035,h*.493);
    c.lineTo(-w*.02,h*.514);c.closePath();c.fill();
    c.fillStyle=gradient(c,[[0,'rgba(105,143,163,.67)'],[.55,'rgba(110,147,165,.70)'],[1,'rgba(123,158,177,.40)']],w,h*.31,w*.91,h*.52);
    c.beginPath();c.moveTo(w*1.02,h*.315);
    c.bezierCurveTo(w*.959,h*.33,w*.956,h*.37,w*.904,h*.375);
    c.bezierCurveTo(w*.84,h*.365,w*.794,h*.402,w*.731,h*.393);
    c.bezierCurveTo(w*.784,h*.42,w*.831,h*.425,w*.879,h*.457);
    c.bezierCurveTo(w*.929,h*.485,w*.973,h*.49,w*1.02,h*.519);c.closePath();c.fill();
    c.restore();
  }
  function bankPlants(c,w,h){
    const r=random(0x1e9a407),scale=Math.min(w/1100,h/750),tufts=[];
    for(const right of [false,true])for(let i=0;i<25;i++){
      const depth=Math.pow(r(),.8),distance=(right?.25:.28)*(1-depth)+r()*.035;
      tufts.push({x:right?1-distance:distance,y:.349+depth*.151+(r()-.5)*.023,
        depth,size:(8+depth*31)*(right?.8+r()*.55:.8+r()*.45),right,seed:r()});
    }
    tufts.sort((a,b)=>a.y-b.y);
    for(const t of tufts){
      const x=t.x*w,y=t.y*h,s=t.size*scale;
      c.save();c.translate(x,y);c.globalAlpha=.28+t.depth*.35;
      const fill=c.createLinearGradient(0,-s,0,0);
      fill.addColorStop(0,t.right?'#9ab8b1':'#91b8af');fill.addColorStop(1,t.right?'#4e788c':'#4f868a');
      c.fillStyle=fill;
      for(let j=0;j<5;j++){
        const px=(r()-.5)*s*.9,py=-s*(.15+r()*.55),rx=s*(.14+r()*.17),ry=s*(.24+r()*.26);
        c.beginPath();c.ellipse(px,py,rx,ry,(r()-.5)*1.1,0,Math.PI*2);c.fill();
      }
      c.strokeStyle=t.right?'#547c8b':'#5b8c8c';c.lineWidth=Math.max(.55,scale*.9);
      for(let j=0;j<6;j++){
        const dx=(r()-.5)*s,tip=-s*(.55+r()*.75);
        c.beginPath();c.moveTo((r()-.5)*s*.2,0);c.quadraticCurveTo(dx*.28,tip*.64,dx,tip);c.stroke();
        if(j%2===0){
          c.fillStyle=j%3?'rgba(176,184,185,.6)':'rgba(210,163,182,.48)';
          c.beginPath();c.ellipse(dx,tip,s*.055,s*.12,.3,0,Math.PI*2);c.fill();
        }
      }
      // Pigment specks sit inside each bush, never across empty water or sky.
      for(let j=0;j<18;j++){
        const px=(r()-.5)*s*1.3,py=-r()*s*.9;
        c.fillStyle=j%5?'rgba(164,201,180,.38)':'rgba(218,183,191,.5)';
        c.beginPath();c.arc(px,py,.45+r()*.85,0,Math.PI*2);c.fill();
      }
      c.restore();
    }
    for(let i=0;i<25;i++){
      const right=i%2,depth=r(),distance=(right?.25:.28)*(1-depth)+r()*.028;
      const x=(right?1-distance:distance)*w,y=(.36+depth*.145)*h,s=(2+depth*6)*Math.max(.7,scale);
      c.save();c.translate(x,y);c.rotate((r()-.5)*.45);c.scale(1,.5);
      const f=c.createLinearGradient(-s,-s,s,s);f.addColorStop(0,'rgba(185,197,202,.65)');f.addColorStop(1,'rgba(83,121,144,.64)');
      c.fillStyle=f;c.beginPath();c.ellipse(0,0,s*(1+r()*.55),s,0,0,Math.PI*2);c.fill();c.restore();
    }
  }
  function build(w,h){
    viewW=w;viewH=h;background=document.createElement('canvas');background.width=w;background.height=h;
    const c=background.getContext('2d'),hy=h*horizon,r=random(74119);
    c.fillStyle=gradient(c,[[0,'#718baa'],[.29,'#c0d5df'],[.325,'#c6dee6'],[.48,'#8cb8cf'],[1,'#407797']]);c.fillRect(0,0,w,h);
    glow(c,w*.53,h*.21,w*.45,h*.26,'rgba(242,219,224,.64)');
    glow(c,w*.77,h*.03,w*.39,h*.29,'rgba(199,195,230,.46)');
    shores(c,w,h);bankPlants(c,w,h);
    glow(c,w*.51,hy,w*.42,h*.09,'rgba(212,231,240,.85)');
    glow(c,w*.51,h*.64,w*.20,h*.38,'rgba(167,204,219,.35)');
    glow(c,w*.07,h*.52,w*.27,h*.26,'rgba(124,139,188,.36)');
    glow(c,w*.94,h*.63,w*.32,h*.29,'rgba(180,147,197,.19)');
    for(let i=0;i<180;i++){
      const y=hy+Math.pow(r(),.7)*(h-hy),depth=(y-hy)/(h-hy),x=r()*w;
      if(!waterAt(x/w,y/h))continue;
      const length=(8+r()*90)*(.2+depth),amp=.25+depth*.9;
      c.beginPath();c.moveTo(x,y);c.bezierCurveTo(x+length*.3,y-amp,x+length*.7,y+amp,x+length,y);
      c.strokeStyle=i%3?'rgba(212,237,245,.07)':'rgba(29,80,116,.055)';c.lineWidth=.5+depth*.55;c.stroke();
    }
    // Fixed paper pigment; it never flashes or reseeds frame by frame.
    texture=document.createElement('canvas');texture.width=192;texture.height=192;
    const tc=texture.getContext('2d'),pixels=tc.createImageData(192,192);
    for(let i=0;i<pixels.data.length;i+=4){const v=r()>.5?230:31;pixels.data[i]=v;pixels.data[i+1]=v+5;pixels.data[i+2]=v+12;pixels.data[i+3]=Math.floor(r()*9);}
    tc.putImageData(pixels,0,0);c.fillStyle=c.createPattern(texture,'repeat');c.fillRect(0,0,w,h);
  }
  function life(f,now){
    const age=Math.max(0,(now-f.at)/1000),growth=ease(age/f.duration);
    const open=ease((age-f.duration*.65)/f.opening);
    const limit=f.life==='bud'?.11:f.life==='unfolding'?f.bloomLimit:1;
    const wilt=f.life==='fleeting'?ease((age-f.fadeAt)/f.fadeDuration):0;
    return {age,growth,bloom:open*limit,wilt};
  }
  function sprite(f,now){
    const s=life(f,now);f.state=s;
    const key=[Math.round(s.growth*40),Math.round(s.bloom*35),Math.round(s.wilt*35)].join(':');
    if(!f.cache){f.cache=document.createElement('canvas');f.cache.width=360;f.cache.height=520;f.key='';}
    if(f.key!==key&&(cacheBudget>0||!f.key)){
      const c=f.cache.getContext('2d');c.clearRect(0,0,360,520);c.save();c.translate(180,460);
      window.GardenFlowers.draw(c,f.genes,{height:280,stemRatio:f.stemRatio,headScale:f.headScale,growth:s.growth,bloom:s.bloom,wilt:s.wilt,time:now/1000});c.restore();
      f.key=key;cacheBudget--;
    }
    return s;
  }
  function size(f,w,h){
    const depth=clamp((f.y-horizon)/(1-horizon));
    // This scale represents distance only. Stem length is varied inside each
    // sprite, so a viewport-width limit cannot flatten all stems to one height.
    return Math.min(h*(.10+depth*.20),w*.67)/280;
  }
  function reflection(ctx,f,s,w,h,now){
    if(f.scenery&&f.y<.50)return;
    const x=f.x*w,y=f.y*h,k=size(f,w,h),sway=Math.sin(now*.00037+f.phase)*.013;
    ctx.save();ctx.beginPath();ctx.rect(0,y,w,h-y);ctx.clip();
    ctx.globalAlpha=(f.scenery?.12:.19)*(.7+.3*s.growth);
    // Separate horizontal bands let the reflected silhouette waver on water.
    const extent=460*k*.39,bands=f.scenery?4:7;
    for(let band=0;band<bands;band++){
      ctx.save();ctx.beginPath();ctx.rect(0,y+extent*band/bands,w,extent/bands+.7);ctx.clip();
      ctx.translate(x+Math.sin(now*.0012+band*.85+f.phase)*(1.4+band*.3),y);ctx.scale(k,-k*.39);ctx.rotate(sway);
      ctx.drawImage(f.cache,-180,-460);ctx.restore();
    }
    ctx.restore();
  }
  function ripple(ctx,x,y,r,alpha,w,h){
    ctx.save();ctx.translate(x*w,y*h);ctx.scale(1,.24);ctx.beginPath();ctx.ellipse(0,0,r,r,0,0,Math.PI*2);
    ctx.strokeStyle='rgba(213,238,243,'+alpha+')';ctx.lineWidth=.9;ctx.stroke();ctx.restore();
  }
  function render(ctx,w,h,now,pointer){
    if(!active)return;renderedAt=now;if(!background||w!==viewW||h!==viewH)build(w,h);
    ctx.drawImage(background,0,0,w,h);
    const dx=pointer?.seen?(pointer.x/w-.5)*4:0;
    glow(ctx,w*.52+dx,h*.48,w*.25,h*.36,'rgba(196,224,234,.08)',.8+Math.sin(now*.00016)*.2);
    if(!window.GardenFlowers)return;
    cacheBudget=5;
    const all=[...scenic,...plants].sort((a,b)=>a.y-b.y);
    const states=all.map(f=>sprite(f,now));
    all.forEach((f,i)=>reflection(ctx,f,states[i],w,h,now));
    ripples=ripples.filter(r=>now-r.at<5200);
    for(const r of ripples){const age=(now-r.at)/1000;for(let j=0;j<3;j++){
      const t=age-j*.27;if(t>=0)ripple(ctx,r.x,r.y,(5+t*31)*(w/1440*.4+.6),(1-t/5.2)*.32/(j+1),w,h);
    }}
    for(let i=0;i<all.length;i++){
      const f=all[i],s=states[i],k=size(f,w,h),x=f.x*w,y=f.y*h;
      ctx.save();ctx.globalAlpha=.27+s.growth*.6;
      const shade=ctx.createRadialGradient(x,y,0,x,y,24*k);shade.addColorStop(0,'rgba(26,75,99,.32)');shade.addColorStop(1,'rgba(26,75,99,0)');
      ctx.fillStyle=shade;ctx.translate(0,y*.8);ctx.scale(1,.2);ctx.fillRect(x-24*k,y-24*k,48*k,48*k);ctx.restore();
      ctx.save();ctx.translate(x,y);ctx.rotate(Math.sin(now*.00037+f.phase)*.013*s.growth);ctx.scale(k,k);
      ctx.globalAlpha=f.scenery?.80:1;ctx.drawImage(f.cache,-180,-460);ctx.restore();
      if(s.age<7||f.scenery)ripple(ctx,f.x,f.y,(9+Math.sin(now*.001+f.phase)*2)*(.5+k),.11,w,h);
    }
    // A low veil joins stems and reflections at the water line, rather than
    // softening the whole screen or covering the flowers with a filter.
    const veil=ctx.createLinearGradient(0,h*.84,0,h);veil.addColorStop(0,'rgba(127,171,197,0)');veil.addColorStop(1,'rgba(141,177,204,.17)');
    ctx.fillStyle=veil;ctx.fillRect(0,h*.84,w,h*.16);
  }
  window.WaterGarden={start,reset,plant,render,getState:()=>({active,count:plants.length,scenicCount:scenic.length,bankClusters:8,seed,started,
    scenery:scenic.map(f=>({x:f.x,y:f.y,stemRatio:f.stemRatio,headScale:f.headScale})),
    flowers:plants.map(f=>({id:f.id,seed:f.seed,species:f.genes.species??f.genes.speciesId??f.genes.type,x:f.x,y:f.y,life:f.life,vivid:f.genes.vivid,palette:f.genes.palette,
      stemRatio:f.stemRatio,stemHeight:280*f.stemRatio*size(f,viewW||innerWidth,viewH||innerHeight),headScale:f.headScale,
      headRadius:53*f.genes.size*f.headScale*size(f,viewW||innerWidth,viewH||innerHeight),...life(f,renderedAt||performance.now())}))})};
})();
