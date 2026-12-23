/* FX: ambient canvas effects per theme (behind the page) + interactive particles (confetti, bursts, cursor trail) on a top layer. */
(function(){
'use strict';
const back=document.getElementById('fx-back'),top=document.getElementById('fx-top');
if(!back||!top){window.FX={setTheme(){},enable(){},confetti(){},burst(){},trail(){},isOn:()=>false};return;}
const bctx=back.getContext('2d'),tctx=top.getContext('2d');
let W=0,H=0,DPR=1,enabled=true,amb=null,mode='dust',colors=['#fff'],glyph='star',last=0,parts=[];
const TAU=Math.PI*2,rnd=(a,b)=>a+Math.random()*(b-a),pick=a=>a[Math.floor(Math.random()*a.length)];
const small=()=>W<700;

function resize(){
  DPR=Math.min(2,window.devicePixelRatio||1);W=window.innerWidth;H=window.innerHeight;
  for(const c of [back,top]){c.width=Math.round(W*DPR);c.height=Math.round(H*DPR);c.style.width=W+'px';c.style.height=H+'px';}
  bctx.setTransform(DPR,0,0,DPR,0,0);tctx.setTransform(DPR,0,0,DPR,0,0);
  if(amb&&amb.init) amb.init();
  ambDirty=true;if(typeof kick==='function') kick();
}

/* ---------- shapes ---------- */
function heart(c,x,y,s){
  c.beginPath();c.moveTo(x,y+s*.35);
  c.bezierCurveTo(x,y-s*.25,x-s,y-s*.25,x-s,y+s*.35);
  c.bezierCurveTo(x-s,y+s*.85,x,y+s*.95,x,y+s*1.3);
  c.bezierCurveTo(x,y+s*.95,x+s,y+s*.85,x+s,y+s*.35);
  c.bezierCurveTo(x+s,y-s*.25,x,y-s*.25,x,y+s*.35);c.fill();
}
function star4(c,x,y,r){
  c.beginPath();c.moveTo(x,y-r);c.quadraticCurveTo(x,y,x+r,y);c.quadraticCurveTo(x,y,x,y+r);c.quadraticCurveTo(x,y,x-r,y);c.quadraticCurveTo(x,y,x,y-r);c.fill();
}
function flake(c,x,y,r){
  c.lineWidth=Math.max(1,r*.18);c.beginPath();
  for(let i=0;i<3;i++){const a=i*Math.PI/3;c.moveTo(x-Math.cos(a)*r,y-Math.sin(a)*r);c.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);}
  c.stroke();
}

/* ---------- ambient effects ---------- */
function dust(){
  let f=[];
  const mk=init=>({x:rnd(0,W),y:init?rnd(0,H):H+10,r:rnd(1.2,4.5),vy:-rnd(4,14),ph:rnd(0,TAU),a:rnd(.08,.28),sw:rnd(6,16),c:pick(['#c9993a','#c8553d','#e8b4a0','#ffffff'])});
  return{init(){f=Array.from({length:small()?22:42},()=>mk(true));},
    update(dt){for(const p of f){p.y+=p.vy*dt;p.ph+=dt*.6;p.x+=Math.sin(p.ph)*p.sw*dt;if(p.y<-10)Object.assign(p,mk(false));}},
    draw(c){for(const p of f){c.globalAlpha=p.a*(.7+.3*Math.sin(p.ph*2));c.fillStyle=p.c;c.beginPath();c.arc(p.x,p.y,p.r,0,TAU);c.fill();}c.globalAlpha=1;}};
}
function snow(){
  let f=[];
  const mk=init=>({x:rnd(0,W),y:init?rnd(0,H):-10,r:rnd(.8,3.2),vy:rnd(22,52),ph:rnd(0,TAU),sw:rnd(8,26),a:rnd(.4,.95)});
  return{init(){f=Array.from({length:small()?70:150},()=>mk(true));},
    update(dt){for(const s of f){s.y+=s.vy*dt*(.5+s.r/4);s.ph+=dt*.9;s.x+=Math.sin(s.ph)*s.sw*dt+8*dt;
      if(s.y>H+10||s.x>W+20){Object.assign(s,mk(false));if(Math.random()<.4)s.x=rnd(-20,W);}}},
    draw(c){c.fillStyle='#fff';for(const s of f){c.globalAlpha=s.a;c.beginPath();c.arc(s.x,s.y,s.r,0,TAU);c.fill();}c.globalAlpha=1;}};
}
function fireworks(){
  let rk=[],sp=[],timer=.3;
  function launch(){rk.push({x:rnd(W*.12,W*.88),y:H+5,vy:-rnd(H*.75,H*1.0),ty:rnd(H*.12,H*.42),c:pick(colors)});}
  function boom(x,y,col){
    const n=small()?46:72,kind=Math.random();
    for(let i=0;i<n;i++){
      const a=i/n*TAU+rnd(-.05,.05),s=kind<.3?rnd(70,170)*(i%2?1:.55):rnd(60,170);
      sp.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:rnd(1.1,1.8),max:1.8,c:Math.random()<.2?'#fff':col});
    }
  }
  return{init(){rk=[];sp=[];},
    update(dt){
      timer-=dt;if(timer<=0){launch();if(Math.random()<.25)launch();timer=rnd(.9,2.1);}
      for(let i=rk.length-1;i>=0;i--){const r=rk[i];r.y+=r.vy*dt;r.vy*=.982;if(r.y<=r.ty||r.vy>-90){boom(r.x,r.y,r.c);rk.splice(i,1);}}
      for(let i=sp.length-1;i>=0;i--){const s=sp[i];s.vx*=.985;s.vy=s.vy*.985+70*dt;s.x+=s.vx*dt;s.y+=s.vy*dt;s.life-=dt;if(s.life<=0)sp.splice(i,1);}
    },
    draw(c){
      c.globalCompositeOperation='lighter';c.lineCap='round';
      for(const r of rk){c.strokeStyle=r.c;c.globalAlpha=.9;c.lineWidth=2.4;c.beginPath();c.moveTo(r.x,r.y);c.lineTo(r.x,r.y+Math.min(40,-r.vy*.07));c.stroke();}
      for(const s of sp){c.globalAlpha=Math.max(0,s.life/s.max);c.strokeStyle=s.c;c.lineWidth=2;c.beginPath();c.moveTo(s.x,s.y);c.lineTo(s.x-s.vx*.035,s.y-s.vy*.035);c.stroke();}
      c.globalAlpha=1;c.globalCompositeOperation='source-over';
    }};
}
function lantern(c,x,y,s,a){
  c.save();c.translate(x,y);c.scale(s,s);c.globalAlpha=a;
  c.shadowColor='rgba(255,90,60,.8)';c.shadowBlur=34;
  const g=c.createRadialGradient(-8,-8,4,0,0,36);g.addColorStop(0,'#ff6a55');g.addColorStop(1,'#a8191d');
  c.fillStyle=g;c.beginPath();c.ellipse(0,0,29,24,0,0,TAU);c.fill();
  c.shadowBlur=0;c.strokeStyle='rgba(120,10,14,.45)';c.lineWidth=1.5;
  for(const k of [-14,0,14]){c.beginPath();c.ellipse(0,0,Math.abs(k)+4,24,0,0,TAU);c.stroke();}
  c.fillStyle='#ffcf5c';c.fillRect(-11,-28,22,6);c.fillRect(-11,22,22,6);
  c.strokeStyle='#ffcf5c';c.lineWidth=2;c.beginPath();c.moveTo(0,28);c.lineTo(0,46);c.moveTo(-4,28);c.lineTo(-5,40);c.moveTo(4,28);c.lineTo(5,40);c.stroke();
  c.restore();
}
function lanterns(){
  let L=[],S=[];
  const mk=init=>({x:rnd(0,W),y:init?rnd(0,H):H+70,s:rnd(.55,1.2),vy:-rnd(10,26),ph:rnd(0,TAU),sw:rnd(10,24),a:rnd(.55,.95)});
  return{init(){L=Array.from({length:small()?6:11},()=>mk(true));S=Array.from({length:small()?18:34},()=>({x:rnd(0,W),y:rnd(0,H),r:rnd(2,5),ph:rnd(0,TAU)}));},
    update(dt){for(const l of L){l.y+=l.vy*dt;l.ph+=dt*.7;l.x+=Math.sin(l.ph)*l.sw*dt;if(l.y<-80)Object.assign(l,mk(false));}for(const s of S)s.ph+=dt*2;},
    draw(c){
      c.fillStyle='#ffe08a';for(const s of S){c.globalAlpha=.25+.55*Math.max(0,Math.sin(s.ph));star4(c,s.x,s.y,s.r);}c.globalAlpha=1;
      for(const l of L) lantern(c,l.x,l.y,l.s,l.a);
    }};
}
function moon(){
  let st=[],sk=[],pt=[];
  const mkS=()=>({x:rnd(0,W),y:rnd(0,H),r:rnd(.6,1.8),ph:rnd(0,TAU),sp:rnd(.8,2.4)});
  const mkL=init=>({x:rnd(0,W),y:init?rnd(0,H):H+30,vy:-rnd(14,30),ph:rnd(0,TAU),sw:rnd(8,18),s:rnd(.7,1.3)});
  const mkP=init=>({x:rnd(0,W),y:init?rnd(0,H):-8,r:rnd(1.2,2.8),vy:rnd(14,34),ph:rnd(0,TAU),sw:rnd(10,22)});
  return{init(){st=Array.from({length:small()?50:100},mkS);sk=Array.from({length:small()?5:9},()=>mkL(true));pt=Array.from({length:small()?26:50},()=>mkP(true));},
    update(dt){for(const s of st)s.ph+=dt*s.sp;
      for(const l of sk){l.y+=l.vy*dt;l.ph+=dt*.6;l.x+=Math.sin(l.ph)*l.sw*dt;if(l.y<-40)Object.assign(l,mkL(false));}
      for(const p of pt){p.y+=p.vy*dt;p.ph+=dt;p.x+=Math.sin(p.ph)*p.sw*dt;if(p.y>H+8)Object.assign(p,mkP(false));}},
    draw(c){
      c.fillStyle='#fff';for(const s of st){c.globalAlpha=.25+.6*Math.max(0,Math.sin(s.ph));c.beginPath();c.arc(s.x,s.y,s.r,0,TAU);c.fill();}
      for(const l of sk){c.save();c.translate(l.x,l.y);c.scale(l.s,l.s);c.globalAlpha=.9;c.shadowColor='rgba(255,170,70,.9)';c.shadowBlur=28;
        c.fillStyle='#ffb35c';c.beginPath();c.moveTo(-9,14);c.lineTo(-12,-10);c.quadraticCurveTo(0,-20,12,-10);c.lineTo(9,14);c.closePath();c.fill();
        c.shadowBlur=0;c.fillStyle='#fff1b8';c.beginPath();c.ellipse(0,11,5,3,0,0,TAU);c.fill();c.restore();}
      c.fillStyle='#f1c46a';for(const p of pt){c.globalAlpha=.7;c.beginPath();c.arc(p.x,p.y,p.r,0,TAU);c.fill();}
      c.globalAlpha=1;
    }};
}
function hearts(){
  let f=[];
  const mk=init=>({x:rnd(0,W),y:init?rnd(0,H):H+30,s:rnd(5,15),vy:-rnd(18,48),ph:rnd(0,TAU),sw:rnd(10,26),a:rnd(.25,.7),c:pick(colors)});
  return{init(){f=Array.from({length:small()?16:30},()=>mk(true));},
    update(dt){for(const p of f){p.y+=p.vy*dt;p.ph+=dt*1.1;p.x+=Math.sin(p.ph)*p.sw*dt;if(p.y<-30)Object.assign(p,mk(false));}},
    draw(c){for(const p of f){c.globalAlpha=p.a;c.fillStyle=p.c;heart(c,p.x,p.y,p.s);}c.globalAlpha=1;}};
}
function bats(){
  let em=[],B=[],timer=1;
  const mkE=init=>({x:rnd(0,W),y:init?rnd(0,H):H+10,r:rnd(1,3),vy:-rnd(10,30),ph:rnd(0,TAU),a:rnd(.2,.6)});
  function spawn(){const dir=Math.random()<.5?1:-1;B.push({x:dir>0?-40:W+40,y:rnd(H*.08,H*.55),vx:dir*rnd(90,160),ph:rnd(0,TAU),amp:rnd(18,50),s:rnd(.7,1.4),t:0,y0:0});B[B.length-1].y0=B[B.length-1].y;}
  function bat(c,b){
    const f=Math.sin(b.t*16+b.ph),w=.35+.65*Math.abs(f);
    c.save();c.translate(b.x,b.y);c.scale(b.s*Math.sign(b.vx),b.s);c.fillStyle='#0a0612';
    c.beginPath();c.ellipse(0,0,6,8,0,0,TAU);c.fill();
    for(const side of [-1,1]){c.save();c.scale(side,1);c.beginPath();c.moveTo(4,-2);
      c.quadraticCurveTo(18,-18*w,34,-6*w-4);c.quadraticCurveTo(28,2,26,8);c.quadraticCurveTo(20,2,14,8);c.quadraticCurveTo(10,2,4,6);c.closePath();c.fill();c.restore();}
    c.restore();
  }
  return{init(){em=Array.from({length:small()?20:40},()=>mkE(true));B=[];},
    update(dt){timer-=dt;if(timer<=0&&B.length<4){spawn();timer=rnd(2.2,5);}
      for(const e of em){e.y+=e.vy*dt;e.ph+=dt;e.x+=Math.sin(e.ph)*10*dt;if(e.y<-10)Object.assign(e,mkE(false));}
      for(let i=B.length-1;i>=0;i--){const b=B[i];b.t+=dt;b.x+=b.vx*dt;b.y=b.y0+Math.sin(b.t*2.2)*b.amp;if(b.x<-80||b.x>W+80)B.splice(i,1);}},
    draw(c){c.fillStyle='#ff8a1f';for(const e of em){c.globalAlpha=e.a;c.beginPath();c.arc(e.x,e.y,e.r,0,TAU);c.fill();}c.globalAlpha=1;for(const b of B)bat(c,b);}};
}

function petals(){
  let f=[];
  const cs=['#ffb7c5','#ffd1dc','#fff0f3','#f7a8b8'];
  const mk=init=>({x:rnd(-20,W),y:init?rnd(0,H):-14,r:rnd(4,8),vy:rnd(24,50),ph:rnd(0,TAU),sw:rnd(18,42),rot:rnd(0,TAU),vr:rnd(-2,2),a:rnd(.6,.95),c:pick(cs)});
  return{init(){f=Array.from({length:small()?26:52},()=>mk(true));},
    update(dt){for(const p of f){p.y+=p.vy*dt;p.ph+=dt*1.1;p.x+=Math.sin(p.ph)*p.sw*dt+12*dt;p.rot+=p.vr*dt;if(p.y>H+14||p.x>W+20)Object.assign(p,mk(false));}},
    draw(c){for(const p of f){c.save();c.translate(p.x,p.y);c.rotate(p.rot);c.scale(1,.55+.45*Math.abs(Math.sin(p.ph*1.3)));c.globalAlpha=p.a;c.fillStyle=p.c;c.beginPath();c.ellipse(0,0,p.r,p.r*.62,0,0,TAU);c.fill();c.restore();}c.globalAlpha=1;}};
}
function bokeh(){
  let f=[];
  const cs=['255,209,102','255,159,107','76,201,240','255,255,255'];
  const mk=init=>({x:rnd(0,W),y:init?rnd(0,H):H+70,r:rnd(16,64),vy:-rnd(6,18),ph:rnd(0,TAU),a:rnd(.1,.26),c:pick(cs)});
  return{init(){f=Array.from({length:small()?10:20},()=>mk(true));},
    update(dt){for(const b of f){b.y+=b.vy*dt;b.ph+=dt*.5;b.x+=Math.sin(b.ph)*10*dt;if(b.y<-70)Object.assign(b,mk(false));}},
    draw(c){for(const b of f){const g=c.createRadialGradient(b.x,b.y,b.r*.1,b.x,b.y,b.r),a=b.a*(.8+.2*Math.sin(b.ph*2));g.addColorStop(0,'rgba('+b.c+','+a+')');g.addColorStop(1,'rgba('+b.c+',0)');c.fillStyle=g;c.beginPath();c.arc(b.x,b.y,b.r,0,TAU);c.fill();}}};
}
function leaves(){
  let f=[];
  const cs=['#d2691e','#e8a33d','#b5452a','#c98a2c','#8a4b1f','#e8892f'];
  const mk=init=>({x:rnd(-20,W),y:init?rnd(0,H):-18,r:rnd(7,13),vy:rnd(30,62),ph:rnd(0,TAU),sw:rnd(24,56),rot:rnd(0,TAU),vr:rnd(-1.8,1.8),a:rnd(.75,1),c:pick(cs)});
  return{init(){f=Array.from({length:small()?22:42},()=>mk(true));},
    update(dt){for(const p of f){p.y+=p.vy*dt;p.ph+=dt*1.2;p.x+=Math.sin(p.ph)*p.sw*dt+10*dt;p.rot+=p.vr*dt;if(p.y>H+20||p.x>W+30)Object.assign(p,mk(false));}},
    draw(c){for(const p of f){const r=p.r;c.save();c.translate(p.x,p.y);c.rotate(p.rot);c.scale(.5+.5*Math.abs(Math.cos(p.ph*1.2)),1);c.globalAlpha=p.a;c.fillStyle=p.c;
      c.beginPath();c.moveTo(0,-r);c.quadraticCurveTo(r*.95,-r*.1,0,r);c.quadraticCurveTo(-r*.95,-r*.1,0,-r);c.fill();
      c.strokeStyle='rgba(0,0,0,.28)';c.lineWidth=1;c.beginPath();c.moveTo(0,-r);c.lineTo(0,r*1.2);c.stroke();c.restore();}c.globalAlpha=1;}};
}
function frost(){
  let f=[];
  const mk=init=>({x:rnd(0,W),y:init?rnd(0,H):-12,r:rnd(1,6.5),vy:rnd(14,34),ph:rnd(0,TAU),sw:rnd(6,18),a:rnd(.45,.95)});
  return{init(){f=Array.from({length:small()?46:92},()=>mk(true));},
    update(dt){for(const s of f){s.y+=s.vy*dt*(.5+s.r/6);s.ph+=dt*.7;s.x+=Math.sin(s.ph)*s.sw*dt+4*dt;if(s.y>H+12||s.x>W+16)Object.assign(s,mk(false));}},
    draw(c){c.strokeStyle='#dff3ff';c.fillStyle='#e8f6ff';for(const s of f){c.globalAlpha=s.a;if(s.r>3.4){flake(c,s.x,s.y,s.r*1.25);}else{c.beginPath();c.arc(s.x,s.y,s.r,0,TAU);c.fill();}}c.globalAlpha=1;}};
}
const EFFECTS={dust,snow,fireworks,lanterns,moon,hearts,bats,petals,bokeh,leaves,frost};

/* ---------- top layer particles ---------- */
function spawn(p){if(parts.length<420){parts.push(p);topDirty=true;kick();}}
function confetti(x,y,n){
  if(!enabled) return;n=n||(small()?50:90);
  for(let i=0;i<n;i++){
    const a=-Math.PI/2+rnd(-1.1,1.1),s=rnd(260,720);
    spawn({kind:'rect',x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,g:980,drag:.985,life:rnd(1.6,2.8),max:2.8,w:rnd(6,11),h:rnd(4,7),rot:rnd(0,TAU),vr:rnd(-10,10),c:pick(colors.concat(['#fff']))});
  }
}
function burst(x,y,n){
  if(!enabled) return;n=n||10;
  for(let i=0;i<n;i++){
    const a=rnd(0,TAU),s=rnd(50,210);
    spawn({kind:glyph,x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s-30,g:260,drag:.96,life:rnd(.5,1),max:1,w:rnd(4,9),rot:0,vr:0,c:pick(colors)});
  }
}
let lastTrail=0;
function trail(x,y){
  if(!enabled) return;const now=performance.now();if(now-lastTrail<45) return;lastTrail=now;
  spawn({kind:glyph,x:x+rnd(-4,4),y:y+rnd(-4,4),vx:rnd(-16,16),vy:rnd(6,30),g:60,drag:.97,life:rnd(.5,.9),max:.9,w:rnd(3,6),rot:0,vr:0,c:pick(colors)});
}
function drawPart(c,p){
  const a=Math.max(0,Math.min(1,p.life/p.max*1.4));c.globalAlpha=a;c.fillStyle=p.c;c.strokeStyle=p.c;
  if(p.kind==='rect'){c.save();c.translate(p.x,p.y);c.rotate(p.rot);c.scale(1,Math.abs(Math.cos(p.rot*1.7))+.15);c.fillRect(-p.w/2,-p.h/2,p.w,p.h);c.restore();}
  else if(p.kind==='heart') heart(c,p.x,p.y-p.w*.5,p.w*.6);
  else if(p.kind==='snow') flake(c,p.x,p.y,p.w);
  else star4(c,p.x,p.y,p.w);
}

/* ---------- loop ---------- */
/* Runs only while there is something to draw: with effects off and no confetti it stops (it used to clear two
   full-screen canvases on every frame, all day). The slow background effects redraw 30 times a second, not 60-120. */
let running=false,ambT=0,ambDirty=false,topDirty=false;
const AMB_STEP=1/30;
function kick(){if(!running){running=true;last=performance.now();requestAnimationFrame(frame);}}
function frame(t){
  const dt=Math.min(.05,(t-last)/1000||0);last=t;
  const ambOn=!!(enabled&&amb);
  if(!ambOn&&!parts.length){
    if(ambDirty){bctx.clearRect(0,0,W,H);ambDirty=false;}
    if(topDirty){tctx.clearRect(0,0,W,H);topDirty=false;}
    running=false;return;
  }
  requestAnimationFrame(frame);
  if(document.hidden) return;
  if(ambOn){
    ambT+=dt;
    if(ambT>=AMB_STEP||!ambDirty){bctx.clearRect(0,0,W,H);amb.update(ambT);amb.draw(bctx);ambT=0;ambDirty=true;}
  }else if(ambDirty){bctx.clearRect(0,0,W,H);ambDirty=false;}
  if(parts.length||topDirty){
    tctx.clearRect(0,0,W,H);topDirty=false;
    for(let i=parts.length-1;i>=0;i--){const p=parts[i];p.vx*=Math.pow(p.drag,dt*60);p.vy=p.vy*Math.pow(p.drag,dt*60)+p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.rot+=p.vr*dt;p.life-=dt;if(p.life<=0||p.y>H+40)parts.splice(i,1);}
    for(const p of parts) drawPart(tctx,p);
    tctx.globalAlpha=1;topDirty=parts.length>0;
  }
}

function setTheme(key,meta){
  colors=(meta&&meta.colors)||['#fff'];glyph=(meta&&meta.glyph)||'star';
  const m=(meta&&meta.fx)||'dust';
  if(m!==mode||!amb){mode=m;amb=(EFFECTS[m]||dust)();if(W)amb.init();ambDirty=true;}
  kick();
}
function enable(on){enabled=!!on;if(!enabled){bctx.clearRect(0,0,W,H);tctx.clearRect(0,0,W,H);parts.length=0;ambDirty=topDirty=false;}else if(amb&&amb.init)amb.init();kick();}

window.addEventListener('resize',resize);
resize();amb=dust();amb.init();
kick();

// pointer: sparkle trail + click burst
window.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')trail(e.clientX,e.clientY);},{passive:true});
window.addEventListener('pointerdown',e=>{if(!e.target.closest('input,textarea,select,dialog'))burst(e.clientX,e.clientY,9);},{passive:true});

window.FX={setTheme,enable,confetti,burst,trail,isOn:()=>enabled};
})();
