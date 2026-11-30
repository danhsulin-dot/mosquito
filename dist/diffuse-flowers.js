// Original, growable airbrush flowers. All pigment and geometry is seeded;
// opening is driven only by the supplied scroll progress, never a wall clock.
(() => {
  const TAU=Math.PI*2,kinds=['meadow','cup','trumpet','lily','cosmos','layered'];
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
  const smooth=n=>{n=clamp(n);return n*n*(3-2*n);};
  const palettes=[
    {id:'apricot',tip:'#ffe0a6',mid:'#f6ae65',core:'#e96132',shadow:'#d98461',accent:'#f6cf6f'},
    {id:'butter',tip:'#fff5a2',mid:'#f3d563',core:'#eaa039',shadow:'#dda454',accent:'#fff2bb'},
    {id:'rose',tip:'#ffd3e1',mid:'#ed9fbd',core:'#df587e',shadow:'#bd7ba9',accent:'#f4bd9c'},
    {id:'lilac',tip:'#e5c9f8',mid:'#c296e2',core:'#9856d2',shadow:'#8273b8',accent:'#edb8e5'},
    {id:'sky',tip:'#d5f1fa',mid:'#9cd4eb',core:'#5ca8d1',shadow:'#7a9ec7',accent:'#b8e7f2'},
    {id:'coral',tip:'#ffd7bf',mid:'#f49d8f',core:'#e76868',shadow:'#c981a7',accent:'#ffe3ad'}
  ];
  function random(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=Math.imul(a^a>>>15,1|a);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296;};}
  function hash(value){let h=2166136261;for(const c of String(value)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;}
  function create(seed,options={}){
    const key=hash(seed),r=random(key),kind=kinds.includes(options.kind)?options.kind:kinds[Math.floor(r()*kinds.length)];
    const palette=Number.isInteger(options.paletteIndex)?palettes[((options.paletteIndex%palettes.length)+palettes.length)%palettes.length]:
      typeof options.palette==='number'?palettes[options.palette%palettes.length]:options.palette||palettes[Math.floor(r()*palettes.length)];
    return{seed:key,kind,palette,bend:(r()-.5)*.32,tilt:(r()-.5)*.34,rotation:r()*TAU,
      aspect:.79+r()*.16,petals:5+Math.floor(r()*3),leaf:r()>.84,leafSide:r()>.5?1:-1,
      wobble:Array.from({length:32},()=>r()),phase:r()*TAU};
  }
  const textures=new WeakMap();let head=null,headCtx=null;
  function texture(g){
    if(textures.has(g))return textures.get(g);
    const c=document.createElement('canvas');c.width=c.height=128;
    const ctx=c.getContext('2d'),d=ctx.createImageData(128,128),r=random(g.seed^0x37d2310a);
    for(let i=0;i<d.data.length;i+=4){const n=r(),light=n>.5;d.data[i]=d.data[i+1]=d.data[i+2]=light?255:29;
      d.data[i+3]=Math.round((light?n-.5:.5-n)*36);}
    ctx.putImageData(d,0,0);textures.set(g,c);return c;
  }
  function pigment(ctx,g,length,width,turn=0,shade=0){
    const c=g.palette,grad=ctx.createLinearGradient(-width*.30,-length,width*.36,length*.08);
    grad.addColorStop(0,c.tip);grad.addColorStop(.34,c.mid);grad.addColorStop(.76,c.core);grad.addColorStop(1,shade?c.shadow:c.core);
    return grad;
  }
  function petal(ctx,g,{a=0,l=90,w=42,x=0,y=0,tip='round',warp=0,shade=0}={}){
    ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.beginPath();ctx.moveTo(0,0);
    if(tip==='point'){
      ctx.bezierCurveTo(-w*.64,-l*.20,-w*.8,-l*.72,warp*w,-l);
      ctx.bezierCurveTo(w*.54,-l*.84,w*.77,-l*.24,0,0);
    }else if(tip==='curl'){
      ctx.bezierCurveTo(-w*.65,-l*.05,-w*.99,-l*.52,-w*.54,-l*.86);
      ctx.bezierCurveTo(-w*.20,-l*1.07,w*.11,-l*1.13,w*.43,-l*.94);
      ctx.bezierCurveTo(w*.73,-l*.76,w*.5,-l*.25,0,0);
    }else{
      ctx.bezierCurveTo(-w*.63,-l*.07,-w*.83,-l*.47,-w*.58,-l*.78);
      ctx.bezierCurveTo(-w*.45,-l*1.04,-w*.04+warp*w,-l*1.08,w*.16+warp*w,-l*.97);
      ctx.bezierCurveTo(w*.59,-l*1.02,w*.88,-l*.64,w*.48,-l*.29);
      ctx.quadraticCurveTo(w*.22,-l*.08,0,0);
    }
    ctx.closePath();ctx.fillStyle=pigment(ctx,g,l,w,a,shade);ctx.fill();ctx.restore();
  }
  function centre(ctx,g,r,alpha=.75){
    const c=g.palette;ctx.save();ctx.globalAlpha*=alpha;
    const value=parseInt(c.core.slice(1),16),rgb=[value>>16&255,value>>8&255,value&255];
    const color=a=>'rgba('+rgb.join(',')+','+a+')';
    const glow=ctx.createRadialGradient(-r*.08,-r*.03,0,0,0,r);
    glow.addColorStop(0,color(.84));glow.addColorStop(.40,color(.53));glow.addColorStop(.75,color(.18));glow.addColorStop(1,color(0));
    ctx.fillStyle=glow;ctx.beginPath();ctx.ellipse(0,0,r,r*.83,0,0,TAU);ctx.fill();ctx.restore();
  }
  function meadow(ctx,g,r,b){
    const n=g.petals,spread=.33+.67*smooth(b);
    ctx.save();ctx.scale(spread,.72+.23*spread);ctx.rotate(g.tilt);
    for(let i=0;i<n;i++){
      const a=g.rotation+i*TAU/n+(g.wobble[i]-.5)*.16;
      petal(ctx,g,{a,l:r*(.85+g.wobble[i+8]*.17),w:r*(.45+g.wobble[i+16]*.12),warp:(g.wobble[i+3]-.5)*.28});
    }
    centre(ctx,g,r*.37,.76);ctx.restore();
  }
  function cosmos(ctx,g,r,b){
    const n=7+(g.petals%3),spread=.31+.69*smooth(b);
    ctx.save();ctx.scale(spread,.76+.18*spread);ctx.rotate(g.tilt);
    for(let i=0;i<n;i++)petal(ctx,g,{a:g.rotation+i*TAU/n,l:r*(.91+g.wobble[i]*.15),w:r*(.30+g.wobble[i+8]*.05),warp:(g.wobble[i+2]-.5)*.4});
    centre(ctx,g,r*.28,.83);ctx.restore();
  }
  function cup(ctx,g,r,b){
    const open=smooth(b),spread=.20+open*.86;
    ctx.save();ctx.rotate(g.tilt);ctx.translate(0,r*.17);
    // Tall back petals and overlapping front petals retain a loose cup shape.
    for(let i=0;i<3;i++)petal(ctx,g,{a:(i-1)*.59*spread,l:r*(1.04+g.wobble[i]*.12),w:r*.57,tip:'curl',warp:(i-1)*.08});
    for(let i=0;i<3;i++)petal(ctx,g,{a:Math.PI+(i-1)*.93*spread,l:r*(.36+open*.15),w:r*.60,tip:'round',y:-r*.04,shade:1});
    centre(ctx,g,r*.23,.4);ctx.restore();
  }
  function trumpet(ctx,g,r,b){
    const open=smooth(b),c=g.palette;
    ctx.save();ctx.rotate(g.tilt-.25);ctx.translate(0,r*.18);
    // A single funnel with a turned lip, distinct from the radial blossoms.
    ctx.beginPath();ctx.moveTo(-r*.11,r*.40);
    ctx.bezierCurveTo(-r*.25,-r*.12,-r*.77,-r*.36,-r*(.44+open*.38),-r*.77);
    ctx.bezierCurveTo(-r*.32,-r*1.05,r*.45,-r*1.12,r*(.40+open*.43),-r*.76);
    ctx.bezierCurveTo(r*.54,-r*.31,r*.22,-r*.02,r*.10,r*.39);ctx.closePath();
    const f=ctx.createLinearGradient(-r*.5,-r,r*.45,r*.4);f.addColorStop(0,c.tip);f.addColorStop(.4,c.mid);f.addColorStop(.76,c.shadow);f.addColorStop(1,c.core);ctx.fillStyle=f;ctx.fill();
    ctx.save();ctx.translate(0,-r*.73);ctx.rotate(-.08);
    const rx=r*(.40+open*.43),ry=r*(.10+open*.16);
    const lip=ctx.createRadialGradient(-rx*.05,0,rx*.04,0,0,rx);
    lip.addColorStop(0,c.core);lip.addColorStop(.42,c.core);lip.addColorStop(.74,c.mid);lip.addColorStop(.91,c.tip);lip.addColorStop(1,c.mid);
    ctx.fillStyle=lip;ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,TAU);ctx.fill();ctx.restore();
    ctx.restore();
  }
  function lily(ctx,g,r,b){
    const open=.20+.8*smooth(b);ctx.save();ctx.rotate(g.tilt);
    for(let layer=0;layer<2;layer++)for(let i=0;i<3;i++){
      const a=g.rotation+i*TAU/3+layer*Math.PI/3;
      petal(ctx,g,{a,l:r*(layer?.91:1.10),w:r*(layer?.35:.30),tip:'point',warp:(g.wobble[i+layer*3]-.5)*.26,shade:layer});
    }
    centre(ctx,g,r*.25,.68);
    ctx.save();ctx.globalAlpha*=.63;ctx.strokeStyle=g.palette.core;ctx.fillStyle=g.palette.accent;ctx.lineWidth=Math.max(.8,r*.012);ctx.lineCap='round';
    for(let i=0;i<4;i++){
      const a=-.64+i*.38+g.tilt,rr=r*(.62+g.wobble[i]*.23)*open;
      const x=Math.sin(a)*rr,y=-Math.cos(a)*rr;
      ctx.beginPath();ctx.moveTo(0,r*.05);ctx.quadraticCurveTo(x*.38,y*.63,x,y);ctx.stroke();
      ctx.beginPath();ctx.ellipse(x,y,r*.045,r*.075,a,0,TAU);ctx.fill();
    }ctx.restore();ctx.restore();
  }
  function layered(ctx,g,r,b){
    const open=.35+.65*smooth(b);ctx.save();ctx.rotate(g.tilt);ctx.scale(open,.83);
    for(let layer=0;layer<3;layer++){
      const n=layer===0?5:layer===1?5:3;
      for(let i=0;i<n;i++){
        const a=g.rotation+i*TAU/n+layer*.67;
        petal(ctx,g,{a,l:r*(1-layer*.21),w:r*(.52-layer*.055),tip:'curl',y:layer*r*.04,shade:layer%2,warp:(g.wobble[i+layer*3]-.5)*.22});
      }
    }centre(ctx,g,r*.15,.48);ctx.restore();
  }
  const painters={meadow,cup,trumpet,lily,cosmos,layered};
  function bud(ctx,g,r){
    const c=g.palette;ctx.save();ctx.rotate(g.tilt*.7);
    ctx.beginPath();ctx.moveTo(0,r*.24);
    ctx.bezierCurveTo(-r*.39,r*.02,-r*.62,-r*.57,-r*.24,-r*1.03);
    ctx.quadraticCurveTo(-r*.04,-r*1.35,r*.19,-r*1.10);
    ctx.bezierCurveTo(r*.61,-r*.73,r*.43,-r*.10,0,r*.24);ctx.closePath();
    const f=ctx.createLinearGradient(-r*.35,-r*1.2,r*.35,r*.25);f.addColorStop(0,c.tip);f.addColorStop(.38,c.mid);f.addColorStop(.74,c.core);f.addColorStop(1,c.shadow);
    ctx.fillStyle=f;ctx.fill();
    ctx.save();ctx.translate(0,r*.22);ctx.fillStyle='#86aa66';ctx.globalAlpha*=.75;
    ctx.beginPath();ctx.moveTo(-r*.18,0);ctx.quadraticCurveTo(-r*.13,-r*.16,0,-r*.24);ctx.quadraticCurveTo(r*.13,-r*.16,r*.18,0);ctx.closePath();ctx.fill();ctx.restore();ctx.restore();
  }
  function drawHead(ctx,g,r,growth,bloom){
    if(!head){head=document.createElement('canvas');head.width=head.height=384;headCtx=head.getContext('2d');}
    const c=headCtx,size=384,unit=100,scale=size/320;
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,size,size);c.save();c.translate(size/2,size/2);c.scale(scale,scale);
    const flower=smooth((bloom-.06)/.40),headGrowth=.26+.74*smooth(growth);
    c.scale(headGrowth,headGrowth);
    if(flower<1){c.save();c.globalAlpha=1-flower;bud(c,g,unit*.80);c.restore();}
    if(flower>0){c.save();c.globalAlpha=flower;const opening=.40+.60*smooth(bloom);c.scale(opening,.72+.28*opening);painters[g.kind](c,g,unit,bloom);c.restore();}
    c.restore();
    c.save();c.globalCompositeOperation='source-atop';c.globalAlpha=.90;c.fillStyle=c.createPattern(texture(g),'repeat');c.fillRect(0,0,size,size);c.restore();
    const extent=r*3.2,soft=Math.min(4.3,Math.max(1.05,r*.032));
    ctx.save();ctx.globalAlpha*=.18;ctx.filter='blur('+(soft*1.75).toFixed(2)+'px)';ctx.drawImage(head,-extent/2,-extent/2,extent,extent);ctx.restore();
    ctx.save();ctx.filter='blur('+soft.toFixed(2)+'px)';ctx.drawImage(head,-extent/2,-extent/2,extent,extent);ctx.restore();
  }
  function draw(ctx,g,options={}){
    const growth=clamp(options.growth??1),bloom=clamp(options.bloom??1),height=Math.max(1,options.stemHeight??180),r=Math.max(2,options.headRadius??55);
    if(growth<=.001)return;
    const h=height*growth,x=height*g.bend*growth;
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    const stem=ctx.createLinearGradient(0,0,x,-h);stem.addColorStop(0,'rgba(66,113,91,.72)');stem.addColorStop(.48,'#76a563');stem.addColorStop(1,'#91b66e');
    const fullJoin={meadow:.56,cup:.52,trumpet:.44,lily:.16,cosmos:.28,layered:.30}[g.kind]??.3;
    const join=r*(.18+(fullJoin-.18)*smooth(bloom))*(.26+.74*smooth(growth));
    ctx.strokeStyle=stem;ctx.lineWidth=1.0+Math.min(1.1,r*.012);ctx.beginPath();ctx.moveTo(0,0);
    ctx.bezierCurveTo(-x*.35,-h*.34,x*.91,-h*.72,x,-h+join);ctx.stroke();
    if(g.leaf&&growth>.4){
      const s=smooth((growth-.4)/.45),side=g.leafSide,y=-h*.38,l=Math.min(32,r*.48)*s;
      ctx.save();ctx.translate(x*.3,y);ctx.rotate(side*.58);ctx.globalAlpha*=.58;
      const leaf=ctx.createLinearGradient(0,0,side*l,-l*.5);leaf.addColorStop(0,'#689462');leaf.addColorStop(1,'#9db77d');ctx.fillStyle=leaf;
      ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(side*l*.45,-l*.60,side*l,-l*.37);ctx.quadraticCurveTo(side*l*.54,l*.10,0,0);ctx.fill();ctx.restore();
    }
    ctx.translate(x,-h);drawHead(ctx,g,r,growth,bloom);ctx.restore();
  }
  window.DiffuseFlowers={kinds,palettes,create,draw};
})();
