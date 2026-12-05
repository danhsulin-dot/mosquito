// A small, deterministic botanical library. Geometry, colour and paper grain
// belong to each flower, so repeated drawing never introduces flickering noise.
(() => {
  const species=[
    {id:'lotus',label:'Water lily'},{id:'poppy',label:'Poppy'},{id:'cosmos',label:'Cosmos'},
    {id:'rose',label:'Double rose'},{id:'iris',label:'Iris'},{id:'bell',label:'Bellflower'},
    {id:'spike',label:'Feather flower'},{id:'dahlia',label:'Dahlia'},{id:'allium',label:'Allium'}
  ];
  const palettes=[
    ['#b8d9f2','#eff6ef','#7399bd','#496a81'],
    ['#b0a2dc','#eee2f2','#796aab','#5b527e'],
    ['#eea5c1','#ffe4e5','#c86c97','#a95677'],
    ['#f1bb9b','#fff0cd','#ce897e','#a45f68'],
    ['#ece8ca','#fff9e9','#bbbfac','#858e9a'],
    ['#de8a91','#f6ccc1','#b25d79','#8d4568'],
    ['#dfc774','#fcf0bd','#b19e67','#908b76'],
    ['#7eacd1','#cfdfef','#507da9','#425e89'],
    ['#c5b3dc','#f4e3ed','#9b80ba','#73658f'],
    ['#d9a2ba','#f8d8d5','#aa789c','#815b84']
  ];
  // Living flowers in the pool carry richer pigment than the distant bank.
  // Highlights stay warm and matte; saturated bases are not rendered as glow.
  const vividPalettes=[
    ['#ec526c','#ffc4b7','#b92f58','#762746'],
    ['#e84d9e','#ffd0e6','#a92f7c','#712451'],
    ['#f0c238','#fff1a5','#d89027','#96602f'],
    ['#f08342','#ffdcaa','#ce4d42','#8c3746'],
    ['#447ce0','#badcf7','#2e50b1','#293d7b'],
    ['#37b9ba','#c0eed6','#258b9b','#28596e'],
    ['#a96cda','#edd5f6','#7944b0','#522e7a'],
    ['#f179ba','#ffddd4','#cf4d90','#8c3b69'],
    ['#d1d83e','#faf2ae','#9da93b','#67763b'],
    ['#f18b7b','#ffe2c5','#d55a6b','#943e53']
  ];
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
  const tau=Math.PI*2;
  let grain=null;
  function hash(seed){let h=2166136261;for(const c of String(seed)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;}
  function random(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=Math.imul(a^a>>>15,a|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
  function rgb(hex){const n=parseInt(hex.slice(1),16);return[n>>16&255,n>>8&255,n&255];}
  function blend(a,b,t){return 'rgb('+a.map((v,i)=>Math.round(v+(b[i]-v)*t)).join(',')+')';}
  function create(seed,options={}) {
    const key=hash(seed),r=random(key),vivid=Boolean(options.vivid),pool=vivid?vividPalettes:palettes;
    const colors=pool[Math.floor(r()*pool.length)];
    const type=species[Math.floor(r()*species.length)].id;
    const points=Array.from({length:92},()=>({x:r(),y:r(),r:.25+r()*.65,a:.12+r()*.3}));
    return {seed:key,species:type,speciesId:type,vivid,palette:colors.map(rgb),
      size:.86+r()*.25,petals:7+Math.floor(r()*5),angle:(r()-.5)*.38,
      rotation:r()*tau,aspect:.66+r()*.27,bend:(r()-.5)*.22,
      leafSide:r()>.5?1:-1,leafSize:.8+r()*.4,leafCount:2+Math.floor(r()*2),
      branches:3+Math.floor(r()*3),phase:r()*tau,points};
  }
  function paper(ctx) {
    if(!grain){
      const tile=document.createElement('canvas');tile.width=tile.height=96;
      const c=tile.getContext('2d'),pixels=c.createImageData(96,96),r=random(932779);
      for(let i=0;i<pixels.data.length;i+=4){const n=r();pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=n>.5?255:18;
        pixels.data[i+3]=Math.floor((n>.5?n-.5:.5-n)*47);}
      c.putImageData(pixels,0,0);grain=tile;
    }
    return ctx.createPattern(grain,'repeat');
  }
  function colors(g,wilt) {
    const faded=[133,132,151],w=clamp(wilt)*.64;
    return {base:blend(g.palette[0],faded,w),light:blend(g.palette[1],[178,178,174],w*.8),
      shade:blend(g.palette[2],[111,124,138],w),dark:blend(g.palette[3],[93,112,123],w),
      vein:blend(g.palette[1],[166,158,161],w*.6)};
  }
  // Root-to-tip gradients and a fixed, clipped paper texture make the petals
  // look painted rather than fluorescent, without blurring their silhouette.
  function petal(ctx,g,c,x,y,angle,length,width,shape='round',veins=3) {
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.beginPath();ctx.moveTo(0,0);
    if(shape==='point'){
      ctx.bezierCurveTo(-width*.75,-length*.25,-width*.66,-length*.75,0,-length);
      ctx.bezierCurveTo(width*.66,-length*.75,width*.75,-length*.25,0,0);
    }else if(shape==='fold'){
      ctx.bezierCurveTo(-width*.7,-length*.1,-width*.86,-length*.7,-width*.46,-length*.92);
      ctx.bezierCurveTo(-width*.07,-length*1.12,width*.67,-length*.96,width*.67,-length*.64);
      ctx.bezierCurveTo(width*.71,-length*.22,width*.2,-length*.1,0,0);
    }else{
      ctx.bezierCurveTo(-width*.58,-length*.12,-width,-length*.62,-width*.62,-length*.88);
      ctx.quadraticCurveTo(-width*.34,-length*1.055,0,-length*.96);
      ctx.quadraticCurveTo(width*.35,-length*1.06,width*.65,-length*.86);
      ctx.bezierCurveTo(width*.98,-length*.56,width*.5,-length*.12,0,0);
    }
    ctx.closePath();
    const fill=ctx.createLinearGradient(-width*.5,-length,width*.45,1);
    fill.addColorStop(0,c.light);fill.addColorStop(.35,c.base);fill.addColorStop(.76,c.base);fill.addColorStop(1,c.shade);
    ctx.fillStyle=fill;ctx.fill();
    ctx.save();ctx.clip();ctx.globalAlpha*=.88;ctx.fillStyle=paper(ctx);ctx.fillRect(-width,-length*1.1,width*2,length*1.15);ctx.restore();
    ctx.strokeStyle=c.light;ctx.globalAlpha*=.34;ctx.lineWidth=.55;ctx.stroke();
    ctx.globalAlpha*=.58;ctx.strokeStyle=c.vein;ctx.lineWidth=.43;
    for(let j=0;j<veins;j++){
      const fan=(j-(veins-1)/2)/Math.max(1,veins-1);
      ctx.beginPath();ctx.moveTo(0,-length*.04);
      ctx.quadraticCurveTo(fan*width*.32,-length*.42,fan*width*1.12,-length*.84);ctx.stroke();
    }
    ctx.restore();
  }
  function disc(ctx,g,c,radius,light=false) {
    const fill=ctx.createRadialGradient(-radius*.28,-radius*.3,.5,0,0,radius);
    fill.addColorStop(0,light?(g.vivid?'#ffe66c':'#f4dd9e'):c.dark);fill.addColorStop(.68,light?(g.vivid?'#dab53d':'#c3ad71'):c.shade);fill.addColorStop(1,c.dark);
    ctx.fillStyle=fill;ctx.beginPath();ctx.ellipse(0,0,radius,radius*.76,0,0,tau);ctx.fill();
    ctx.save();ctx.globalAlpha*=.55;
    for(let i=0;i<Math.min(65,g.points.length);i++){
      const p=g.points[i],a=i*2.399963,d=Math.sqrt(p.x)*radius*.89;
      ctx.fillStyle=i%3?'#ead5a0':c.light;ctx.beginPath();ctx.arc(Math.cos(a)*d,Math.sin(a)*d*.76,p.r*.9,0,tau);ctx.fill();
    }ctx.restore();
  }
  function calyx(ctx,size,wilt=0) {
    ctx.save();ctx.fillStyle=wilt>.5?'#70828a':'#64989a';
    for(let i=0;i<5;i++){const a=(i-2)*.4;ctx.save();ctx.rotate(a);ctx.beginPath();ctx.moveTo(0,size*.23);
      ctx.quadraticCurveTo(-size*.24,-size*.14,0,-size*.47);ctx.quadraticCurveTo(size*.25,-size*.1,0,size*.23);ctx.fill();ctx.restore();}
    ctx.restore();
  }
  function bud(ctx,g,c,r,b,wilt) {
    ctx.save();ctx.rotate(g.angle+wilt*.5);calyx(ctx,r*.75,wilt);
    const fill=ctx.createLinearGradient(-r*.2,-r*1.5,r*.5,0);fill.addColorStop(0,c.light);fill.addColorStop(.48,c.base);fill.addColorStop(1,c.shade);
    ctx.fillStyle=fill;ctx.beginPath();ctx.moveTo(0,r*.12);
    ctx.bezierCurveTo(-r*.87,-r*.05,-r*.69,-r*.93,-r*.09,-r*(1.31+b*.24));
    ctx.bezierCurveTo(r*.52,-r*1.01,r*.85,-r*.16,0,r*.12);ctx.fill();
    ctx.save();ctx.clip();ctx.fillStyle=paper(ctx);ctx.fillRect(-r,-r*1.7,r*2,r*2);ctx.restore();
    ctx.strokeStyle=c.light;ctx.globalAlpha*=.4;ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(0,r*.05);
    ctx.bezierCurveTo(r*.19,-r*.48,-r*.1,-r*.95,-r*.09,-r*(1.31+b*.24));ctx.stroke();ctx.restore();
  }
  function lotus(ctx,g,c,r,b,w) {
    ctx.save();ctx.scale(1,.83);const spread=.24+b*.76;
    for(let layer=0;layer<2;layer++){
      const n=layer?7:6;
      for(let i=0;i<n;i++){
        const a=(i/(n-1)-.5)*2.55*spread;
        petal(ctx,g,c,Math.sin(a)*r*.1,layer?r*.06:-r*.05,a,r*(layer?.92:1.12),r*(layer?.38:.32),'point',3);
      }
    }
    ctx.save();ctx.translate(0,-r*.18);disc(ctx,g,c,r*.2,true);ctx.restore();
    for(let i=0;i<5;i++){
      const a=(i-2)*.55;
      petal(ctx,g,c,Math.sin(a)*r*.18,r*.13,Math.PI+a*(.7+b*.4),r*(.25+b*.39),r*.48,'round',2);
    }
    ctx.restore();
  }
  function poppy(ctx,g,c,r,b,w) {
    ctx.save();ctx.scale(1,g.aspect);const n=4+g.petals%3;
    for(let i=0;i<n;i++){
      const a=i*tau/n+g.rotation;
      petal(ctx,g,c,Math.sin(a)*r*.08,Math.cos(a)*r*.08,a,r*(.85+(i%2)*.12),r*.64,'round',7);
    }
    disc(ctx,g,c,r*.22);ctx.strokeStyle=c.light;ctx.globalAlpha*=.65;ctx.lineWidth=.6;
    for(let i=0;i<18;i++){const a=i*tau/18,l=r*(.22+(i%3)*.023);ctx.beginPath();ctx.moveTo(Math.cos(a)*l*.8,Math.sin(a)*l*.8);
      ctx.lineTo(Math.cos(a)*l*1.45,Math.sin(a)*l*1.45);ctx.stroke();}
    ctx.restore();
  }
  function cosmos(ctx,g,c,r,b,w) {
    ctx.save();ctx.scale(1,g.aspect);const n=g.petals;
    for(let i=0;i<n;i++){const a=i*tau/n+g.rotation;
      petal(ctx,g,c,0,0,a,r*(.9+(i%3)*.045),r*.31,'round',3);}
    disc(ctx,g,c,r*.18,true);ctx.restore();
  }
  function rose(ctx,g,c,r,b,w) {
    ctx.save();ctx.scale(1,.82);
    for(let layer=0;layer<4;layer++){
      const n=7-layer,rr=r*(1-layer*.21),turn=g.rotation+layer*.9;
      for(let i=0;i<n;i++){
        const a=i*tau/n+turn;
        petal(ctx,g,c,Math.sin(a)*rr*.1,-Math.cos(a)*rr*.1,a,rr,rr*.63,'fold',1);
      }
    }
    ctx.strokeStyle=c.light;ctx.globalAlpha*=.6;ctx.lineWidth=.7;ctx.beginPath();ctx.arc(0,0,r*.11,-.5,3.8);ctx.stroke();ctx.restore();
  }
  function iris(ctx,g,c,r,b,w) {
    ctx.save();ctx.scale(1,.94);
    for(let i=0;i<3;i++)petal(ctx,g,c,0,0,(i-1)*.56,r*(i===1?1.22:1.05),r*.31,'round',5);
    for(let i=0;i<3;i++){
      const a=(i-1)*1.08+Math.PI;
      petal(ctx,g,c,0,0,a,r*.86,r*.38,'fold',5);
      ctx.save();ctx.rotate(a);ctx.strokeStyle='#eddbac';ctx.lineWidth=r*.066;ctx.globalAlpha*=.85;
      ctx.beginPath();ctx.moveTo(0,-r*.12);ctx.quadraticCurveTo(r*.08,-r*.3,0,-r*.54);ctx.stroke();ctx.restore();
    }
    petal(ctx,g,{...c,base:c.light},0,-r*.02,.04,r*.48,r*.14,'point',1);ctx.restore();
  }
  function littleBell(ctx,g,c,x,y,a,l,b) {
    ctx.save();ctx.translate(x,y);ctx.rotate(a);calyx(ctx,l*.55);
    const opening=.36+b*.24;ctx.beginPath();ctx.moveTo(-l*.19,-l*.49);
    ctx.bezierCurveTo(-l*.3,-l*.18,-l*.21,l*.16,-l*opening,l*.38);
    ctx.quadraticCurveTo(0,l*.65,l*opening,l*.38);
    ctx.bezierCurveTo(l*.21,l*.14,l*.29,-l*.18,l*.17,-l*.49);ctx.closePath();
    const f=ctx.createLinearGradient(-l*.45,-l*.5,l*.38,l*.45);f.addColorStop(0,c.light);f.addColorStop(.48,c.base);f.addColorStop(1,c.shade);
    ctx.fillStyle=f;ctx.fill();ctx.save();ctx.clip();ctx.fillStyle=paper(ctx);ctx.fillRect(-l,-l,l*2,l*2);ctx.restore();
    ctx.fillStyle=c.dark;ctx.globalAlpha*=.45;ctx.beginPath();ctx.ellipse(0,l*.39,l*opening*.83,l*.075,0,0,tau);ctx.fill();
    ctx.strokeStyle=c.light;ctx.lineWidth=.65;ctx.globalAlpha*=1.4;ctx.beginPath();ctx.moveTo(-l*.1,-l*.38);ctx.quadraticCurveTo(-l*.09,0,-l*.25,l*.3);ctx.stroke();ctx.restore();
  }
  function bell(ctx,g,c,r,b,w) {
    const n=g.branches;
    for(let i=0;i<n;i++){
      const side=i%2?1:-1,x=side*r*(.32+(i%3)*.17),y=-r*.66+i*r*.28;
      ctx.strokeStyle=w>.5?'#77898f':'#609699';ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(0,r*.25);
      ctx.quadraticCurveTo(x*.22,y-r*.5,x,y-r*.24);ctx.stroke();
      littleBell(ctx,g,c,x,y,side*.22+w*.2,r*(.5+(i%2)*.08),b);
    }
  }
  function spike(ctx,g,c,r,b,w) {
    ctx.strokeStyle=w>.5?'#82918c':'#6d9797';ctx.lineWidth=1.7;ctx.beginPath();ctx.moveTo(0,r*.35);ctx.quadraticCurveTo(r*.07,-r*.6,0,-r*1.55);ctx.stroke();
    for(let i=0;i<12;i++){
      const side=i%2?1:-1,y=r*.14-i*r*.13,scale=(1-i/16),x=side*r*.18*scale;
      ctx.strokeStyle='#7c9d9d';ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(0,y+r*.12);ctx.lineTo(x,y);ctx.stroke();
      ctx.save();ctx.translate(x,y);ctx.rotate(side*.5);
      for(let j=0;j<3;j++)petal(ctx,g,c,0,0,(j-1)*.82,r*.32*scale,r*.16*scale,'round',1);
      ctx.fillStyle='#e8dfb1';ctx.beginPath();ctx.arc(0,0,1.1*scale,0,tau);ctx.fill();ctx.restore();
    }
    ctx.save();ctx.translate(0,-r*1.52);bud(ctx,g,c,r*.11,0,w);ctx.restore();
  }
  function dahlia(ctx,g,c,r,b,w) {
    ctx.save();ctx.scale(1,g.aspect);
    for(let layer=0;layer<5;layer++){
      const n=14-layer,rr=r*(1-layer*.17);
      for(let i=0;i<n;i++){const a=i*tau/n+g.rotation+layer*.31;
        petal(ctx,g,c,Math.sin(a)*rr*.06,-Math.cos(a)*rr*.06,a,rr,r*(.13-layer*.012),'point',1);}
    }
    disc(ctx,g,c,r*.105,true);ctx.restore();
  }
  function allium(ctx,g,c,r,b,w) {
    ctx.save();ctx.scale(1,.94);const inherited=ctx.globalAlpha;
    // Thin stems and individually opening florets preserve a botanical outline.
    for(let i=0;i<62;i++){
      const p=g.points[i],a=i*2.399963+g.rotation,d=Math.sqrt(p.x)*r*.9;
      const x=Math.cos(a)*d,y=Math.sin(a)*d;
      ctx.strokeStyle=c.shade;ctx.lineWidth=.48;ctx.globalAlpha=inherited*.43;ctx.beginPath();ctx.moveTo(0,r*.12);ctx.lineTo(x,y);ctx.stroke();
      ctx.globalAlpha=inherited*.86;ctx.save();ctx.translate(x,y);ctx.rotate(a);
      const l=3.5+p.y*3.2;
      for(let j=0;j<5;j++)petal(ctx,g,c,0,0,j*tau/5,l,l*.35,'point',0);
      ctx.fillStyle=c.light;ctx.beginPath();ctx.arc(0,0,.8,0,tau);ctx.fill();ctx.restore();
    }ctx.restore();
  }
  function leaf(ctx,x,y,side,length,wilt,g) {
    ctx.save();ctx.translate(x,y);ctx.rotate(side*(.59+wilt*.9));ctx.scale(side,1);
    ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(length*.4,-length*.5,length*.81,-length*.39,length,-length*.72);
    ctx.bezierCurveTo(length*.96,-length*.11,length*.37,length*.17,0,0);ctx.closePath();
    const f=ctx.createLinearGradient(0,-length*.5,length*.8,0);
    f.addColorStop(0,wilt>.5?'#839995':'#8aa9a0');f.addColorStop(1,wilt>.5?'#617e84':'#4e858d');
    ctx.fillStyle=f;ctx.fill();ctx.save();ctx.clip();ctx.fillStyle=paper(ctx);ctx.fillRect(0,-length,length,length*1.2);ctx.restore();
    ctx.strokeStyle='rgba(201,221,193,.48)';ctx.lineWidth=.55;ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(length*.52,-length*.2,length*.95,-length*.65);ctx.stroke();
    ctx.restore();
  }
  const painters={lotus,poppy,cosmos,rose,iris,bell,spike,dahlia,allium};
  function draw(ctx,g,options={}) {
    const stemRatio=clamp(options.stemRatio??1,.15,1.1),headScale=clamp(options.headScale??1,.4,1.65);
    const height=(options.height??280)*stemRatio,growth=clamp(options.growth??1),bloom=clamp(options.bloom??1),wilt=clamp(options.wilt??0);
    if(growth<=.001)return;
    const time=Number(options.time)||0,h=height*growth,headX=height*(g.bend*growth+wilt*.12),headY=-h*(1-wilt*.17);
    const c=colors(g,wilt),r=53*g.size*headScale*(.2+.8*smooth(growth))*(.4+.6*smooth(bloom));
    ctx.save();
    const stem=ctx.createLinearGradient(0,0,headX,headY);
    stem.addColorStop(0,'rgba(48,108,126,.68)');stem.addColorStop(.42,wilt>.5?'#7b9295':'#5f989a');stem.addColorStop(1,wilt>.5?'#80998e':'#92afa2');
    ctx.strokeStyle=stem;ctx.lineWidth=1.8+height/230;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(-headX*.22,-h*.32,headX*.72,-h*.74,headX,headY);ctx.stroke();
    const leafCount=stemRatio<.4?Math.min(2,g.leafCount):g.leafCount;
    for(let i=0;i<leafCount;i++){
      const f=.25+i*.19,unfold=smooth((growth-f)/.45);
      if(unfold>.001)leaf(ctx,headX*f*.6,-h*f,i%2?g.leafSide:-g.leafSide,(26+i*5)*g.leafSize*unfold*(.65+.35*Math.sqrt(stemRatio)),wilt,g);
    }
    ctx.translate(headX,headY);ctx.rotate(g.angle+wilt*.72+Math.sin(time*.21+g.phase)*.008);
    calyx(ctx,r*.38,wilt);
    const flowerAlpha=smooth((bloom-.08)/.28);
    if(flowerAlpha<1){ctx.save();ctx.globalAlpha*=1-flowerAlpha;bud(ctx,g,c,15*g.size*headScale*(.6+growth*.4),bloom,wilt);ctx.restore();}
    if(flowerAlpha>.001){
      ctx.save();ctx.globalAlpha*=flowerAlpha;ctx.scale(.45+.55*smooth(bloom),.65+.35*smooth(bloom));
      (painters[g.species]||cosmos)(ctx,g,c,r,bloom,wilt);ctx.restore();
    }
    ctx.restore();
  }
  window.GardenFlowers={species,create,draw};
})();
