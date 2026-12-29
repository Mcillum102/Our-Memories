/* 圣诞刮刮乐：首页的「请接收你的圣诞礼物！」。
   一张 9 格的刮刮乐，用手指（电脑上按住鼠标）刮开银色涂层。⭐ 那格是真正的礼物：不管先刮哪格，它总在最后一格出现。
   格子里写什么、几点开刮、已经刮开了哪几格，都存在数据库 settings 表的 gift 那一行，不在这个公开的仓库里。
   编辑页藏起来了：长按首页的大标题（差不多一秒）打开。 */
window.Gift=function(A){
'use strict';
const {S,h,run,toast,need,Snd,REDUCE,whoName,bkOpen,bkClosed,twoStep,openStory,changed}=A;
const N=9,SG=10,TAU=Math.PI*2,STAY=40*864e5; /* SG: sample points per side of a cell; STAY: on the home page this long after it opens */
/* what the cells say until it is edited: {A} is his name, {B} hers */
const TEMPLATE=[
  {icon:'🎁',title:'真正的礼物',note:'凭这一格，找{A}兑换',big:true},
  {icon:'🧩',title:'2026 年度问答',note:'看看这一年你还记得多少',link:'quiz'},
  {icon:'🎞️',title:'我们的 2026',note:'把这一年从头看一遍',link:'story'},
  {icon:'💆',title:'按摩券 ×1',note:'30 分钟，随叫随到'},
  {icon:'🍽️',title:'免洗碗券 ×1',note:'这顿的碗我包了'},
  {icon:'🧋',title:'奶茶券 ×1',note:'想喝哪家都行'},
  {icon:'🎬',title:'电影你来挑',note:'不许嫌弃，不许睡着'},
  {icon:'🤗',title:'抱抱 ×10',note:'可以分开用'},
  {icon:'😛',title:'谢谢惠顾',note:'下次一定'}];
const DEF={unlock:'2026-12-26T00:00',before:'countdown'};
const LINKS={quiz:'去答题 →',story:'播放年度回顾 →',album:'去相册 →',corner:'去小角落 →'};
const LINK_NAMES={'':'刮开后不跳转',quiz:'去「问答」',story:'播放年度回顾',album:'去相册',corner:'去小角落'};
const BOX='<svg viewBox="0 0 48 48"><rect x="8" y="21" width="32" height="21" rx="3" fill="#2f9e63"/><rect x="8" y="21" width="32" height="5" fill="#000" opacity=".12"/><rect x="6" y="15" width="36" height="8" rx="2.5" fill="#3cbf7f"/><rect x="21" y="15" width="6" height="27" fill="#f5c542"/><path d="M24 15c-2.6-6.4-11.2-8.6-11.2-3.2 0 3.2 6.2 3.2 11.2 3.2zM24 15c2.6-6.4 11.2-8.6 11.2-3.2 0 3.2-6.2 3.2-11.2 3.2z" fill="#f5c542" stroke="#d39c12" stroke-width="1.2" stroke-linejoin="round"/><circle cx="24" cy="15" r="2.6" fill="#e2a91f"/></svg>';

const G={loaded:false,exists:false,raw:{},sig:'',tick:0,wasOpen:null,dlg:null,ed:null,saving:Promise.resolve(),cd:null,pdone:{},signTried:new Set(),deep:false,
  seq:0,unsaved:new Map()}; /* seq: how many times the row has arrived; unsaved: cells scratched here and not stored yet */
let B=null; /* the ticket while it is open */

/* ---------- the data ---------- */
const doc=()=>({...DEF,...G.raw});
function cellsOf(d){const c=Array.isArray(d.cells)&&d.cells.length?d.cells:TEMPLATE;return [...Array(N)].map((_,i)=>({icon:'',title:'',note:'',big:false,link:'',...(c[i]||{})}));}
function boardOf(d){ /* board[place on the ticket] = which cell's content was scratched open there */
  const b=Array.isArray(d.board)?d.board:[],seen=new Set();
  return [...Array(N)].map((_,i)=>{const v=b[i];if(Number.isInteger(v)&&v>=0&&v<N&&!seen.has(v)){seen.add(v);return v;}return null;});
}
function unlockAt(d){const m=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(d.unlock||'');return m?new Date(+m[1],+m[2]-1,+m[3],+(m[4]||0),+(m[5]||0)).getTime():0;}
const opened=d=>Date.now()>=unlockAt(d);
const shown=d=>Date.now()<unlockAt(d)+STAY&&(d.before!=='hidden'||opened(d));
const fill=t=>String(t||'').replace(/\{A\}/g,whoName(0)).replace(/\{B\}/g,whoName(1));
const two=n=>String(n).padStart(2,'0');
function whenText(d){const t=new Date(unlockAt(d));return (t.getMonth()+1)+' 月 '+t.getDate()+' 日 '+t.getHours()+':'+two(t.getMinutes());}
function leftText(ms){const s=Math.max(0,Math.ceil(ms/1000)),dd=Math.floor(s/86400);return (dd?dd+' 天 ':'')+two(Math.floor(s%86400/3600))+':'+two(Math.floor(s%3600/60))+':'+two(s%60);}
const vib=p=>{try{if(navigator.vibrate) navigator.vibrate(p);}catch(e){}};

/* Every write to the gift row is worked out from what is stored at that moment, never from this phone's copy of it,
   so what the other phone just did stays. One after another here, so quick taps don't race each other. */
function write(edit,okMsg){
  return (G.saving=G.saving.then(async()=>{
    const seq=G.seq;let data=null;
    const ok=await run(async()=>{data=await S.db.doc('settings/gift').change(old=>{const d={...DEF,...old};return edit({...d,cells:cellsOf(d)});});},okMsg);
    if(ok&&data&&G.seq===seq) try{sync(data);}catch(e){console.error(e);} /* unless a newer copy has come in meanwhile */
    return {ok,data};
  }));
}
/* the saved row changed (here or on the other phone) */
function sync(data){
  G.seq++;G.loaded=true;G.exists=!!data;G.raw=data?{...data}:{};
  const d=doc();
  if(B&&!B.preview&&G.dlg.open){
    if(data&&(d.round||0)!==B.round){open(false);toast('刮刮乐刚被重新盖上了');}else remote(boardOf(d)); /* no data: a failed load, not a new card */
  }
  if(G.ed&&G.ed.open) edState();
  /* used on the other phone while this one shows the same coupon */
  if(CP&&!CP.pv&&!CP.busy&&G.cd&&G.cd.dlg.open&&JSON.stringify(doneOf(CP.k,false))!==CP.sig) paint(false).then(()=>{status();paintActs();});
  const sig=JSON.stringify([shown(d),opened(d),boardOf(d),d.before,d.unlock,d.done||null]);
  if(sig!==G.sig){G.sig=sig;changed();}
  /* a scanned code: …/?c=5 opens that coupon (and plays its video) */
  if(!G.deep&&G.exists){
    G.deep=true;const c=new URLSearchParams(location.search).get('c');
    if(c!=null){
      try{history.replaceState(history.state,'',location.pathname+location.hash);}catch(e){}
      const k=/^\d$/.test(c)?+c:-1;
      if(k>=0&&(boardOf(d).includes(k)||(d.done||{})[k])) setTimeout(()=>openCoupon(k,{play:true,pv:false}),400);
    }
  }
}

/* ---------- the button on the home page ---------- */
function entry(){
  if(!G.loaded) return null;
  const d=doc();if(!shown(d)) return null;
  const n=boardOf(d).filter(x=>x!=null).length;
  const box=h('span',{class:'gift-box','aria-hidden':'true'});box.innerHTML=BOX;
  const sub=h('small',{class:'gift-sub'});paintSub(sub);
  const el=h('button',{class:'gift-cta'+(opened(d)?'':' locked')+(n===N?' done':''),type:'button',onclick:()=>open(false)},
    box,h('span',{class:'gift-txt'},h('b',{},n===N?'你的圣诞礼物':'请接收你的圣诞礼物！'),sub),h('span',{class:'gift-go','aria-hidden':'true'},'›'));
  tick();
  return el;
}
function paintSub(sub){
  const d=doc(),n=boardOf(d).filter(x=>x!=null).length;
  if(!opened(d)){sub.replaceChildren(h('span',{},whenText(d)+' 开刮'),h('span',{},'还有 '+leftText(unlockAt(d)-Date.now())));return;}
  sub.textContent=n===N?'9 格都刮开了，点开再看看':n?'已经刮开 '+n+' / 9，接着刮':'9 个格子，刮开看看';
}
/* one clock for the countdowns; it stops when none is on the screen */
const leftLine=()=>'还有 '+leftText(unlockAt(doc())-Date.now());
function tick(){
  if(G.tick) return;
  G.wasOpen=opened(doc());
  G.tick=setInterval(()=>{
    const subs=document.querySelectorAll('.gift-sub'),lefts=document.querySelectorAll('.gift-left'),lockOn=!!(B&&B.locked&&G.dlg.open);
    if(!subs.length&&!lefts.length&&!lockOn){clearInterval(G.tick);G.tick=0;return;}
    if(!document.hidden){subs.forEach(paintSub);lefts.forEach(e=>{e.textContent=leftLine();});if(lockOn) paintLock();}
    const o=opened(doc());
    if(o&&!G.wasOpen){G.wasOpen=true;G.sig='';sync(G.exists?G.raw:null);if(lockOn) unlock();} /* the minute it opens */
    G.wasOpen=o;
  },1000);
}

/* ---------- the ticket ---------- */
function build(){
  if(G.dlg) return;
  const coat=h('canvas',{class:'gt-coat',tabindex:'0',role:'button','aria-label':'刮开涂层（用键盘的话，按回车刮开下一格）'});
  const board=h('div',{class:'gt-board'},[...Array(N)].map((_,i)=>h('div',{class:'gt-cell'},h('div',{class:'gt-prize'}))),coat,
    h('div',{class:'gt-lock',hidden:true},h('span',{class:'gt-lock-ic','aria-hidden':'true'},'🔒'),h('p',{class:'gt-lock-t'}),h('b',{class:'gt-cd'}),h('small',{},'先看一眼，到点就能刮')));
  const wrap=h('div',{class:'gift-wrap'},
    h('button',{class:'gift-x',type:'button','aria-label':'关闭',onclick:()=>G.dlg.close()},'×'),
    h('div',{class:'gift-pre',hidden:true},'试刮模式：刮的都不会保存，关掉就复原'),
    h('div',{class:'ticket'},
      h('div',{class:'gt-head'},h('span',{class:'gt-kick'}),h('h3',{class:'gt-title'},'刮刮乐'),h('p',{class:'gt-to'})),
      board,
      h('div',{class:'gt-foot'},h('span',{class:'gt-hint'},'用手指刮开银色涂层'),h('span',{class:'gt-n'})),
      h('div',{class:'gt-serial'})),
    h('div',{class:'gift-prize','aria-live':'polite'}));
  const dlg=G.dlg=h('dialog',{class:'gift-dlg',id:'giftDlg','aria-label':'圣诞刮刮乐'},wrap,h('canvas',{class:'gift-fx','aria-hidden':'true'}));
  document.body.append(dlg);
  dlg.addEventListener('click',e=>{if(e.target===dlg||e.target===wrap) dlg.close();});
  dlg.addEventListener('close',()=>{
    const was=B;B=null;stopSound();P.length=0;
    if(was&&!was.preview) bkClosed('giftDlg');
  });
  coat.addEventListener('pointerdown',down);coat.addEventListener('pointermove',move);
  coat.addEventListener('pointerup',up);coat.addEventListener('pointercancel',up);
  coat.addEventListener('contextmenu',e=>e.preventDefault());
  coat.addEventListener('keydown',e=>{ /* without a finger or a mouse: Enter opens the next cell */
    if(!B||B.locked||!B.ctx||(e.key!=='Enter'&&e.key!==' ')) return;
    e.preventDefault();const i=B.board.findIndex(x=>x==null);if(i<0) return;
    if(B.temp[i]==null) assign(i);B.done[i]=SG*SG;reveal(i);
  });
  if(window.ResizeObserver) new ResizeObserver(()=>{if(B) layout(false);}).observe(board);
  addEventListener('resize',()=>{if(B) fxSize();});
}
const q=s=>G.dlg.querySelector(s),qa=s=>[...G.dlg.querySelectorAll(s)];

function open(preview,cells){
  build();if(preview) G.pdone={};
  const d=doc(),y=new Date(unlockAt(d)).getFullYear()||new Date().getFullYear(),t=new Date(unlockAt(d));
  B={preview:!!preview,round:d.round||0,cells:cells||cellsOf(d),board:preview?Array(N).fill(null):boardOf(d),temp:Array(N).fill(null),choice:preview?{}:{...(d.choice||{})},
    locked:!preview&&!opened(d),rects:[],w:0,h:0,ptr:new Map(),brush:26,buzz:0};
  G.dlg.classList.toggle('preview',B.preview);q('.gift-pre').hidden=!B.preview;
  q('.gt-kick').textContent=y+' · 圣诞限定';
  q('.gt-to').textContent='To '+whoName(1)+' · From '+whoName(0);
  q('.gt-serial').textContent='No. '+y+two(t.getMonth()+1)+two(t.getDate())+' · 兑奖期限：永久有效';
  q('.ticket').classList.remove('all','shake');
  paintCells();paintCount();setLock();
  const seen=B.board.filter(x=>x!=null).length;
  q('.gift-prize').replaceChildren(...(seen&&seen<N?[h('p',{class:'gp-tip'},'点刮开的格子，可以再看一遍写了什么')]:[]));
  if(!G.dlg.open){G.dlg.showModal();if(!B.preview) bkOpen('giftDlg',()=>G.dlg.close());}
  G.dlg.scrollTop=0;
  requestAnimationFrame(()=>{layout(true);if(seen===N) allDone(false);});
  if(B.locked) tick();
}
function paintCells(){
  qa('.gt-cell').forEach((el,i)=>{
    const k=B.board[i]??B.temp[i],c=k==null?null:B.cells[k];
    el.classList.toggle('big',!!(c&&c.big));el.classList.toggle('open',B.board[i]!=null);
    el.firstChild.replaceChildren(...(c?[h('span',{class:'ic'},c.icon||'🎁'),h('span',{class:'t'},fill(c.title)||'谢谢惠顾')]:[]));
  });
}
function paintCount(){
  const n=B.board.filter(x=>x!=null).length;q('.gt-n').textContent=n===N?'9 格全部刮开 · 圣诞快乐！':'已刮开 '+n+' / 9';q('.gt-n').classList.toggle('all',n===N);
  if(!B.locked) q('.gt-hint').textContent=n===N?'点格子可以再看一遍':'用手指刮开银色涂层';
}
function setLock(){q('.gt-lock').hidden=!B.locked;q('.gt-lock').classList.remove('opening');q('.gt-board').classList.toggle('locked',B.locked);q('.gt-hint').textContent=B.locked?'到点才能刮':'用手指刮开银色涂层';if(B.locked) paintLock();}
function paintLock(){const d=doc();q('.gt-lock-t').textContent=whenText(d)+' 开刮';q('.gt-cd').textContent=leftText(unlockAt(d)-Date.now());}
function unlock(){
  if(!B||!B.locked) return;
  B.locked=false;q('.gt-board').classList.remove('locked');q('.gt-hint').textContent='用手指刮开银色涂层';
  const lk=q('.gt-lock');lk.classList.add('opening');setTimeout(()=>{lk.hidden=true;},REDUCE?0:800);
  toast('可以刮啦！');Snd.play('go');vib([20,40,20]);
  const r=q('.gt-board').getBoundingClientRect();burst(r.left+r.width/2,r.top+r.height/2,REDUCE?0:60);
}

/* the silver coat: one rounded patch over every cell that is still closed */
function layout(force){
  if(!B) return;
  const board=q('.gt-board'),coat=q('.gt-coat'),w=board.clientWidth,hh=board.clientHeight;
  if(!w||!hh||(!force&&w===B.w&&hh===B.h)) return;
  B.w=w;B.h=hh;
  const dpr=Math.min(2.5,window.devicePixelRatio||1);
  coat.width=Math.round(w*dpr);coat.height=Math.round(hh*dpr);
  const c=B.ctx=coat.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,hh);
  B.rects=qa('.gt-cell').map(el=>({x:el.offsetLeft,y:el.offsetTop,w:el.offsetWidth,h:el.offsetHeight}));
  B.brush=Math.max(20,Math.min(34,B.rects[0].w*.27));
  B.hits=B.rects.map(()=>new Uint8Array(SG*SG));B.done=B.rects.map(()=>0);
  B.rects.forEach((r,i)=>{if(B.board[i]==null){B.temp[i]=null;coatCell(c,r);}}); /* a half-scratched cell starts over after a resize */
  paintCells();fxSize();
}
function round(c,r,rad){c.beginPath();c.moveTo(r.x+rad,r.y);c.arcTo(r.x+r.w,r.y,r.x+r.w,r.y+r.h,rad);c.arcTo(r.x+r.w,r.y+r.h,r.x,r.y+r.h,rad);c.arcTo(r.x,r.y+r.h,r.x,r.y,rad);c.arcTo(r.x,r.y,r.x+r.w,r.y,rad);c.closePath();}
function coatCell(c,r){
  c.save();round(c,r,10);c.clip();
  const g=c.createLinearGradient(r.x,r.y,r.x+r.w,r.y+r.h);
  g.addColorStop(0,'#c4c8ce');g.addColorStop(.3,'#eef0f3');g.addColorStop(.5,'#b9bdc4');g.addColorStop(.72,'#e4e6ea');g.addColorStop(1,'#a9aeb6');
  c.fillStyle=g;c.fillRect(r.x,r.y,r.w,r.h);
  for(let k=0,n=r.w*r.h/14;k<n;k++){c.fillStyle=Math.random()<.5?'rgba(255,255,255,.42)':'rgba(70,74,84,.16)';c.fillRect(r.x+Math.random()*r.w,r.y+Math.random()*r.h,1,1);}
  const cx=r.x+r.w/2,cy=r.y+r.h*.42,s=r.w*.15;
  c.lineCap='round';c.lineWidth=Math.max(1.6,r.w*.02);
  for(const [dx,dy,col] of [[1,1,'rgba(255,255,255,.75)'],[0,0,'rgba(96,102,114,.55)']]){
    c.strokeStyle=col;c.beginPath();
    for(let a=0;a<6;a++){const ang=a*Math.PI/3,ex=Math.cos(ang),ey=Math.sin(ang);
      c.moveTo(cx+dx,cy+dy);c.lineTo(cx+dx+ex*s,cy+dy+ey*s);
      const bx=cx+dx+ex*s*.6,by=cy+dy+ey*s*.6;
      for(const t of [-1,1]){const b=ang+t*.7;c.moveTo(bx,by);c.lineTo(bx+Math.cos(b)*s*.32,by+Math.sin(b)*s*.32);}}
    c.stroke();
  }
  c.font='700 '+Math.round(r.w*.14)+'px "Noto Serif SC",serif';c.textAlign='center';c.textBaseline='middle';
  c.fillStyle='rgba(255,255,255,.8)';c.fillText('刮开',cx+1,r.y+r.h*.78+1);c.fillStyle='rgba(92,98,110,.62)';c.fillText('刮开',cx,r.y+r.h*.78);
  c.restore();
}

/* ---------- scratching ---------- */
function pt(e){const cv=q('.gt-coat'),r=cv.getBoundingClientRect();return [(e.clientX-r.left)*B.w/r.width,(e.clientY-r.top)*B.h/r.height];}
function down(e){
  if(!B||B.locked||!B.ctx||(e.pointerType==='mouse'&&e.button!==0)) return;
  e.preventDefault();try{e.currentTarget.setPointerCapture(e.pointerId);}catch(_){}
  const [x,y]=pt(e);B.ptr.set(e.pointerId,{x,y,moved:0});
  stroke(x,y,x+.01,y+.01,e.clientX,e.clientY);
}
function move(e){
  const s=B&&B.ptr.get(e.pointerId);if(!s) return;
  const list=e.getCoalescedEvents&&e.getCoalescedEvents().length?e.getCoalescedEvents():[e];
  for(const ev of list){
    const [x,y]=pt(ev),d=Math.hypot(x-s.x,y-s.y);if(d<.6) continue;
    stroke(s.x,s.y,x,y,ev.clientX,ev.clientY);s.moved+=d;s.x=x;s.y=y;
  }
}
function up(e){
  const s=B&&B.ptr.get(e.pointerId);if(!s) return;B.ptr.delete(e.pointerId);
  if(s.moved<8){const i=cellAt(s.x,s.y);if(i>=0&&B.board[i]!=null) showPrize(i,false);} /* a tap on an open cell shows it again */
  if(!B.ptr.size){quiet();
    if(B.showCard){B.showCard=false;const card=q('.gp-card');if(card&&card.getBoundingClientRect().bottom>innerHeight) card.scrollIntoView({block:'end',behavior:REDUCE?'auto':'smooth'});}}
}
const cellAt=(x,y)=>B.rects.findIndex(r=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h);
function near(r,x0,y0,x1,y1,rad){ /* does the stroke reach this cell at all */
  const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)/(rad/2)));
  for(let k=0;k<=n;k++){const x=x0+(x1-x0)*k/n,y=y0+(y1-y0)*k/n,dx=Math.max(r.x-x,0,x-r.x-r.w),dy=Math.max(r.y-y,0,y-r.y-r.h);if(dx*dx+dy*dy<=rad*rad) return true;}
  return false;
}
function stroke(x0,y0,x1,y1,cx,cy){
  const rad=B.brush/2,len=Math.hypot(x1-x0,y1-y0),hit=[];
  const reach=rad*1.12+3.2; /* the stroke and its ragged edge never reach further than this */
  for(let i=0;i<N;i++) if(B.board[i]==null&&near(B.rects[i],x0,y0,x1,y1,reach)) hit.push(i);
  if(!hit.length) return;
  const c=B.ctx;c.save();c.globalCompositeOperation='destination-out';c.lineCap=c.lineJoin='round';c.lineWidth=B.brush;
  c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke();
  for(let k=0,n=1+Math.floor(len/5);k<n;k++){ /* ragged edges, like real scratching */
    const t=Math.random(),a=Math.random()*TAU,dd=rad*(.78+Math.random()*.32);
    c.beginPath();c.arc(x0+(x1-x0)*t+Math.cos(a)*dd,y0+(y1-y0)*t+Math.sin(a)*dd,.7+Math.random()*2.4,0,TAU);c.fill();
  }
  c.restore();
  for(const i of hit) mark(i,x0,y0,x1,y1,rad*.92);
  debris(cx,cy,len);sound(len);
  const now=performance.now();if(len>2&&now-B.buzz>120){B.buzz=now;vib(5);}
}
function seg(px,py,x0,y0,x1,y1){const dx=x1-x0,dy=y1-y0,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((px-x0)*dx+(py-y0)*dy)/l)):0,ex=x0+dx*t-px,ey=y0+dy*t-py;return ex*ex+ey*ey;}
function mark(i,x0,y0,x1,y1,rad){
  if(B.board[i]!=null) return;
  const r=B.rects[i],hits=B.hits[i],r2=rad*rad;
  for(let a=0;a<SG;a++) for(let b=0;b<SG;b++){
    const k=a*SG+b;if(hits[k]) continue;
    if(seg(r.x+r.w*(.1+.8*(b+.5)/SG),r.y+r.h*(.1+.8*(a+.5)/SG),x0,y0,x1,y1)<=r2){hits[k]=1;B.done[i]++;}
  }
  if(B.done[i]&&B.temp[i]==null) assign(i); /* the first real scratch decides what is under it (a graze from the next cell does not) */
  if(B.done[i]>=SG*SG*.55) reveal(i); /* about half of it off: the rest falls away */
}
/* which content a cell gets is decided at its first scratch: the small things in a random order, ⭐ for the last cell she starts on */
function assign(i){
  if(B.board[i]!=null||B.temp[i]!=null) return;
  const used=new Set([...B.board,...B.temp].filter(x=>x!=null)),left=[...Array(N).keys()].filter(k=>!used.has(k));
  const others=[...Array(N).keys()].filter(j=>j!==i&&B.board[j]==null&&B.temp[j]==null).length;
  const small=left.filter(k=>!B.cells[k].big),big=left.filter(k=>B.cells[k].big);
  const pool=small.length&&others>=big.length?small:big.length?big:small;
  B.temp[i]=pool[Math.floor(Math.random()*pool.length)];
  paintCells();
}
function reveal(i){
  const k=B.temp[i];if(k==null||B.board[i]!=null) return;
  B.board[i]=k;B.temp[i]=null;
  wipe(i,false);paintCells();paintCount();
  const el=qa('.gt-cell')[i];el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop');
  const c=B.cells[k],all=B.board.every(x=>x!=null);
  showPrize(i,true);
  if(c.big) celebrate(i);else{Snd.play('pop');vib(18);sparkle(i);}
  if(all) setTimeout(()=>allDone(true),c.big?1100:450);
  save(i);
}
function wipe(i,now){
  const r=B.rects[i],c=B.ctx;if(!r||!c) return;
  const clear=()=>{if(B&&B.ctx===c) c.clearRect(r.x-1,r.y-1,r.w+2,r.h+2);};
  if(now||REDUCE){clear();return;}
  let n=0;(function fade(){if(!B||B.ctx!==c) return;c.save();c.globalCompositeOperation='destination-out';c.globalAlpha=.3;c.fillRect(r.x-1,r.y-1,r.w+2,r.h+2);c.restore();if(++n<10) requestAnimationFrame(fade);else clear();})();
}
function showPrize(i,fresh){
  const k=B.board[i];if(k==null) return;const c=B.cells[k];
  const go=c.link&&LINKS[c.link]?h('button',{class:'btn small primary',type:'button',onclick:()=>follow(c.link)},LINKS[c.link]):null;
  q('.gift-prize').replaceChildren(h('div',{class:'gp-card'+(c.big?' big':'')+(fresh?' fresh':'')},
    h('span',{class:'gp-ic','aria-hidden':'true'},c.icon||'🎁'),
    h('div',{class:'gp-t'},c.big?h('span',{class:'gp-star'},'⭐ 大奖'):null,h('b',{},fill(c.title)||'谢谢惠顾'),c.note?h('p',{},fill(c.note)):null),go,
    opts(c,k,i),
    h('div',{class:'gp-foot'},h('small',{},'券都收在「小角落」'),h('button',{class:'btn small gp-save',type:'button',onclick:()=>openCoupon(k)},'🎟️ 看看这张券'))));
  if(fresh) B.showCard=true; /* brought into view once the finger lifts */
}
/* a cell can offer a choice (which dance): each option has a few words, a video to look at, and a 就这个 that is kept */
function opts(c,k,i){
  if(!Array.isArray(c.opts)||!c.opts.length) return null;
  const picked=(B.choice||{})[k];
  return h('div',{class:'gp-opts'},c.opts.map((o,n)=>h('div',{class:'gp-opt'+(picked===n?' on':'')},
    h('b',{},String.fromCharCode(65+n)+'. '+(o.name||'')),o.desc?h('p',{},o.desc):null,
    h('div',{class:'gp-opt-a'},
      o.url?h('a',{class:'btn small',href:o.url,target:'_blank',rel:'noopener'},'看看是什么舞 ↗'):null,
      h('button',{class:'btn small'+(picked===n?' primary':''),type:'button',onclick:()=>choose(k,n,i)},picked===n?'✓ 就跳这个':'选这个')))));
}
/* ---------- every prize is also a coupon: a card that turns over, kept in 小角落 ----------
   正面：这一格是什么。背面：用完以后贴的照片（或视频的一帧）和一个二维码：有视频时它是真的，扫了能看完整视频。
   核销 = 背面贴上照片或视频；贴好以后卡片翻回正面，盖下「已核销」的章。
   记在 gift 那一行的 done[第几格内容] = {img, video?, at}；文件和别的照片一样放在 photos 桶里。 */
const PAL=[['#c9343a','#7d1d24'],['#2f7a55','#173f2c'],['#3d6fb6','#1f3a66'],['#8a4fb8','#4b2669'],['#d07a1f','#7a4410'],
  ['#c2457a','#6e2143'],['#22808a','#10454b'],['#6b7a2a','#353d14'],['#b5532d','#5e2913']]; /* one colour pair per cell: no two coupons alike */
const SERIF='"Noto Serif SC","Songti SC","STSong",serif',HAND='"Ma Shan Zheng","Kaiti SC","STKaiti",cursive',EMO='"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const VMAX=50*1048576; /* the most the storage takes in one file */
const STAMP={x:810,y:1196}; /* the middle of the stamp on the front picture (1080 × 1500) */
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const today=()=>{const t=new Date();return t.getFullYear()+'-'+two(t.getMonth()+1)+'-'+two(t.getDate());};
const dot=s=>String(s||'').replace(/-/g,'.');
const mdText=s=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s||'');return m?(+m[2])+' 月 '+(+m[3])+' 日':'';};
const SITE=()=>/^https?:/.test(location.origin)?location.origin:'https://csh-n-ljh.vercel.app';
const doneOf=(k,pv)=>(pv?(G.pdone||{}):(doc().done||{}))[k]||null;
const signFor=async ids=>{ids=ids.filter(Boolean);if(ids.length&&A.sign) try{await A.sign(ids);}catch(e){console.warn(e);}};
function seeded(n){let a=n>>>0;return ()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
function fakeQR(c,x,y,size,seed){ /* looks like a QR code and says nothing at all */
  const n=25,m=size/n,r=seeded(seed),ink='#2b1d14';
  c.fillStyle='#fff';c.fillRect(x-m*1.5,y-m*1.5,size+m*3,size+m*3);c.fillStyle=ink;
  const near=(i,j)=>(i<8&&j<8)||(i>=n-8&&j<8)||(i<8&&j>=n-8);
  for(let i=0;i<n;i++) for(let j=0;j<n;j++){if(near(i,j)) continue;if(i===6||j===6?(i+j)%2===0:r()<.5) c.fillRect(x+i*m,y+j*m,m+.6,m+.6);}
  for(const [fx,fy] of [[0,0],[n-7,0],[0,n-7]]){c.fillStyle=ink;c.fillRect(x+fx*m,y+fy*m,7*m,7*m);c.fillStyle='#fff';c.fillRect(x+(fx+1)*m,y+(fy+1)*m,5*m,5*m);c.fillStyle=ink;c.fillRect(x+(fx+2)*m,y+(fy+2)*m,3*m,3*m);}
}
let QRL=null; /* the real QR encoder (vendor/qrcode.js, MIT) is fetched only when a coupon has a video */
const loadQR=()=>QRL||(QRL=window.qrcode?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src='vendor/qrcode.js';s.onload=ok;s.onerror=()=>{QRL=null;no(new Error('qr'));};document.head.append(s);}));
function realQR(c,x,y,size,text){
  const qr=window.qrcode(0,'M');qr.addData(text);qr.make();
  const n=qr.getModuleCount(),m=Math.floor(size/n),o=Math.floor((size-m*n)/2),ink='#2b1d14';
  c.fillStyle='#fff';c.fillRect(x-12,y-12,size+24,size+24);c.fillStyle=ink;
  for(let r=0;r<n;r++) for(let q2=0;q2<n;q2++) if(qr.isDark(r,q2)) c.fillRect(x+o+q2*m,y+o+r*m,m,m);
}
const NOSTART='，。、：；！？）」』》…,.!?:;)%',SOFT='，。、：；！？,.!?:;';
function lines(c,text,maxW,max){ /* even lines, no comma at a line start, and a break after a comma when one is close */
  const chars=[...String(text||'')];if(!chars.length) return [];
  const wid=a=>c.measureText(a.join('')).width;
  const greedy=w=>{
    const out=[];let line=[];
    for(const ch of chars){
      if(line.length&&wid([...line,ch])>w&&!NOSTART.includes(ch)){
        let cut=-1;for(let j=line.length-1;j>=Math.max(1,line.length-6);j--) if(SOFT.includes(line[j])){cut=j+1;break;}
        if(cut>0&&cut<line.length&&wid(line.slice(0,cut))>=w*.6){out.push(line.slice(0,cut));line=[...line.slice(cut),ch];}
        else{out.push(line);line=[ch];}
      }else line.push(ch);
    }
    if(line.length) out.push(line);return out;
  };
  let out=greedy(maxW);
  if(out.length>1&&(!max||out.length<=max)){const n=out.length;let w=wid(chars)/n;while(w<maxW&&greedy(w).length>n) w+=6;out=greedy(Math.min(w,maxW));}
  out=out.map(a=>a.join(''));
  if(max&&out.length>max){out=out.slice(0,max);out[max-1]=[...out[max-1]].slice(0,-1).join('')+'…';}
  return out;
}
function fitFont(c,text,weight,size,family,maxW,min){let s=size;c.font=weight+' '+s+'px '+family;while(s>min&&c.measureText(text).width>maxW){s-=4;c.font=weight+' '+s+'px '+family;}}
async function fontsFor(text){ /* only the pieces of the web fonts these characters need; never wait more than 3 s */
  try{await Promise.race([Promise.all(['900 50px','700 92px','700 44px','500 42px'].map(f=>document.fonts.load(f+' "Noto Serif SC"',text)).concat(document.fonts.load('58px "Ma Shan Zheng"',text))),wait(3000)]);}catch(e){}
}
function hexA(hex,a){const n=parseInt(hex.slice(1),16);return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+a+')';}
function serial(k){const t=new Date(unlockAt(doc())),y=t.getFullYear()||2026;return {y,no:'No. '+y+two(t.getMonth()+1)+two(t.getDate())+'-'+two(k+1)};}
/* the paper both sides share: same colours, the same notches at the same height, so turning it over looks like one ticket */
function base(c,k,big,back){
  const W=1080,H=1500,[p1,p2]=big?['#e6b422','#8a5a00']:PAL[k%PAL.length],r=seeded(k*97+(back?7:2026));
  const bg=c.createLinearGradient(back?W:0,0,back?0:W,H);bg.addColorStop(0,p1);bg.addColorStop(1,p2);c.fillStyle=bg;c.fillRect(0,0,W,H);
  c.fillStyle='rgba(255,255,255,.13)';for(let i=0;i<80;i++){c.beginPath();c.arc(r()*W,r()*H,2+r()*8,0,TAU);c.fill();}
  const X=70,Y=90,TW=W-140,TH=H-180,cut=Y+Math.round(TH*.69);
  c.save();c.shadowColor='rgba(0,0,0,.35)';c.shadowBlur=44;c.shadowOffsetY=20;round(c,{x:X,y:Y,w:TW,h:TH},38);c.fillStyle='#fffaf0';c.fill();c.restore();
  c.save();c.setLineDash([12,10]);c.lineWidth=3;c.strokeStyle=big?'rgba(200,150,20,.6)':'rgba(201,52,58,.3)';round(c,{x:X+22,y:Y+22,w:TW-44,h:TH-44},26);c.stroke();c.restore();
  c.fillStyle=bg;for(const cx of [X,X+TW]){c.beginPath();c.arc(cx,cut,36,0,TAU);c.fill();} /* the notches of a tear-off stub */
  c.save();c.setLineDash([16,13]);c.lineWidth=3;c.strokeStyle='rgba(120,80,40,.35)';c.beginPath();c.moveTo(X+60,cut);c.lineTo(X+TW-60,cut);c.stroke();c.restore();
  c.textAlign='center';c.textBaseline='alphabetic';
  return {X,Y,TW,TH,cut,mid:W/2,p1,p2};
}
function stampCv(at){ /* the 已核销 stamp, a little worn like real ink; the same picture lands in the animation and on the saved front */
  const s=240,cv=document.createElement('canvas');cv.width=cv.height=s;const c=cv.getContext('2d');
  c.translate(s/2,s/2);c.rotate(-.22);c.strokeStyle=c.fillStyle='#c9343a';c.textAlign='center';c.textBaseline='alphabetic';
  c.lineWidth=8;c.beginPath();c.arc(0,0,104,0,TAU);c.stroke();c.lineWidth=3;c.beginPath();c.arc(0,0,88,0,TAU);c.stroke();
  c.font='900 44px '+SERIF;c.fillText('已核销',0,16);c.font='700 22px '+SERIF;c.fillText(dot(at),0,-40);c.fillText(whoName(0)+' 确认',0,60);
  c.setTransform(1,0,0,1,0,0);c.globalCompositeOperation='destination-out';const r=seeded(String(at).split('').reduce((a,ch)=>a+ch.charCodeAt(0),7));
  for(let i=0;i<220;i++){c.globalAlpha=.2+r()*.55;c.beginPath();c.arc(r()*s,r()*s,.5+r()*2.4,0,TAU);c.fill();}
  return cv;
}
function optLineOf(cc,pick){
  const opts=Array.isArray(cc.opts)?cc.opts:[];if(!opts.length) return '';
  return pick!=null&&opts[pick]?'你选了：'+String.fromCharCode(65+pick)+'. '+opts[pick].name:'二选一：'+opts.map((o,j)=>String.fromCharCode(65+j)+'. '+o.name).join('　');
}
async function drawFront(k,cc,pick,dn){
  const cv=document.createElement('canvas');cv.width=1080;cv.height=1500;const c=cv.getContext('2d');
  const title=fill(cc.title)||'谢谢惠顾',note=fill(cc.note||''),optLine=optLineOf(cc,pick),{y,no}=serial(k);
  await fontsFor('0123456789 圣诞刮刮乐凭此券兑换永久有效待核销完成后盖章大奖确认已·'+title+note+optLine+whoName(0)+whoName(1));
  const {X,Y,TW,cut,mid,p1}=base(c,k,cc.big,false);
  c.fillStyle=cc.big?'#b8860b':p1;c.font='900 50px '+SERIF;c.fillText(y+' · 圣诞刮刮乐',mid,Y+120);
  c.fillStyle='#a8896f';c.font='500 30px ui-monospace,Menlo,monospace';c.fillText(no,mid,Y+172);
  if(cc.big){c.save();c.fillStyle='#ffe08a';round(c,{x:X+TW-230,y:Y+54,w:170,h:62},31);c.fill();c.fillStyle='#8a5a00';c.font='700 34px '+SERIF;c.fillText('⭐ 大奖',X+TW-145,Y+97);c.restore();}
  c.font='210px '+EMO;c.fillText(cc.icon||'🎁',mid,Y+450);
  c.fillStyle=cc.big?'#a8740a':'#c9343a';fitFont(c,title,'700',92,SERIF,TW-160,48);c.fillText(title,mid,Y+600);
  let ny=Y+690;c.fillStyle='#6b5040';c.font='500 42px '+SERIF;
  for(const l of lines(c,note,TW-180,optLine?2:3)){c.fillText(l,mid,ny);ny+=62;}
  if(optLine){c.fillStyle='#2f7a55';fitFont(c,optLine,'700',44,SERIF,TW-160,28);c.fillText(optLine,mid,Math.min(ny+20,cut-40));}
  c.textAlign='left';c.fillStyle='#4a3428';c.font='58px '+HAND;c.fillText('To '+whoName(1),X+70,cut+130);c.fillText('From '+whoName(0),X+70,cut+215);
  c.fillStyle='#a8896f';c.font='500 30px '+SERIF;c.fillText('凭此券兑换 · 永久有效',X+70,cut+300);
  if(dn){c.globalAlpha=.9;c.drawImage(stampCv(dn.at),STAMP.x-120,STAMP.y-120);c.globalAlpha=1;}
  else{ /* the empty place where the stamp will come down */
    c.save();c.setLineDash([10,9]);c.lineWidth=3;c.strokeStyle='rgba(120,80,40,.32)';c.beginPath();c.arc(STAMP.x,STAMP.y,96,0,TAU);c.stroke();c.restore();
    c.textAlign='center';c.fillStyle='rgba(120,80,40,.5)';c.font='700 34px '+SERIF;c.fillText('待核销',STAMP.x,STAMP.y+6);
    c.font='500 20px '+SERIF;c.fillText('完成后盖章',STAMP.x,STAMP.y+40);
  }
  return cv;
}
async function photoOf(dn,pv){ /* the picture on the back, read as a blob so the canvas can still be saved */
  if(!dn) return null;
  let url=pv?dn.imgUrl:'';
  if(!pv&&dn.img){if(!A.blobUrl(dn.img)) await signFor([dn.img]);url=A.blobUrl(dn.img);}
  if(!url) return null;
  try{
    const b=await fetch(url).then(r=>{if(!r.ok) throw new Error(String(r.status));return r.blob();});
    const u=URL.createObjectURL(b),im=new Image();im.src=u;await im.decode();setTimeout(()=>URL.revokeObjectURL(u),2000);return im;
  }catch(e){console.warn('coupon photo',e);return null;}
}
async function drawBack(k,cc,dn,pv){
  const cv=document.createElement('canvas');cv.width=1080;cv.height=1500;const c=cv.getContext('2d');
  const video=!!(dn&&(dn.video||dn.videoUrl)),{y,no}=serial(k);
  const [img]=await Promise.all([photoOf(dn,pv),fontsFor('0123456789 核销记录完成以后拍一张贴在这里等你来核销于已经用掉啦扫右边的码看完整视频把照片或贴在这面扫不出来的直接找·.'+whoName(0)+whoName(1)),video?loadQR().catch(()=>{}):null]);
  const {X,Y,TW,cut,mid,p1}=base(c,k,cc.big,true);
  c.fillStyle=cc.big?'#b8860b':p1;c.font='900 50px '+SERIF;c.fillText('核销记录',mid,Y+120);
  c.fillStyle='#a8896f';c.font='500 30px ui-monospace,Menlo,monospace';c.fillText(no,mid,Y+172);
  /* a polaroid, taped on */
  const fw=540,fh=616,ph=480,py=-fh/2+30;
  c.save();c.translate(mid,Y+560);c.rotate((k%2?1:-1)*.04);
  c.save();c.shadowColor='rgba(60,30,10,.3)';c.shadowBlur=30;c.shadowOffsetY=14;c.fillStyle='#fff';c.fillRect(-fw/2,-fh/2,fw,fh);c.restore();
  if(img){
    const s=Math.max(ph/img.naturalWidth,ph/img.naturalHeight),dw=img.naturalWidth*s,dh=img.naturalHeight*s;
    c.save();c.beginPath();c.rect(-ph/2,py,ph,ph);c.clip();c.drawImage(img,-ph/2+(ph-dw)/2,py+(ph-dh)/2,dw,dh);c.restore();
    if(video){c.fillStyle='rgba(0,0,0,.42)';c.beginPath();c.arc(0,py+ph/2,60,0,TAU);c.fill();c.fillStyle='#fff';c.beginPath();c.moveTo(-18,py+ph/2-30);c.lineTo(32,py+ph/2);c.lineTo(-18,py+ph/2+30);c.closePath();c.fill();}
  }else{
    c.fillStyle=dn?'#ece4da':'#f4ece1';c.fillRect(-ph/2,py,ph,ph);
    c.save();c.setLineDash([12,10]);c.lineWidth=3;c.strokeStyle='rgba(120,80,40,.3)';c.strokeRect(-ph/2+18,py+18,ph-36,ph-36);c.restore();
    c.fillStyle='#a08a74';c.font='110px '+EMO;c.fillText(dn?'🖼️':'📷',0,py+ph/2-10);
    c.font='500 34px '+SERIF;c.fillText(dn?'照片还在路上':'完成以后',0,py+ph/2+70);if(!dn) c.fillText('拍一张贴在这里',0,py+ph/2+118);
  }
  c.fillStyle=hexA(p1,.5);for(const s of [-1,1]){c.save();c.translate(s*(fw/2-44),-fh/2+4);c.rotate(s*.5);c.fillRect(-70,-21,140,42);c.restore();}
  c.fillStyle='#4a3428';c.font='46px '+HAND;c.fillText(dn?dot(dn.at)+' 已完成':'等你来核销',0,fh/2-38);
  c.restore();
  /* the stub: when it was used, and the code */
  const qs=230,qx=X+TW-70-qs,qy=cut+62;
  c.textAlign='left';c.fillStyle='#4a3428';c.font='50px '+HAND;c.fillText(dn?'核销于 '+dot(dn.at):'核销于 ____ . __ . __',X+70,cut+130);
  c.fillStyle='#8a7262';c.font='500 30px '+SERIF;
  let ly=cut+200;for(const l of lines(c,dn?(video?'扫右边的码，看完整视频':'这一张已经用掉啦'):'完成以后，把照片或视频贴在这面',qx-X-70-40,2)){c.fillText(l,X+70,ly);ly+=44;}
  c.fillStyle='#a8896f';c.font='500 26px '+SERIF;c.fillText('To '+whoName(1)+' · From '+whoName(0),X+70,cut+318);
  let real=false;
  if(video&&window.qrcode){try{realQR(c,qx,qy,qs,SITE()+'/?c='+k);real=true;}catch(e){console.warn('qr',e);}}
  if(!real) fakeQR(c,qx,qy,qs,k*131+y);
  c.textAlign='center';c.fillStyle='#a8896f';c.font='500 24px '+SERIF;c.fillText(real?'扫码看完整视频':'扫不出来的，直接找'+whoName(0),qx+qs/2,qy+qs+48);
  return cv;
}
const IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
async function saveCoupon(blob,name){
  const file=new File([blob],name,{type:'image/png'});
  if(IOS&&navigator.canShare&&navigator.canShare({files:[file]})){ /* iPhone: the share sheet's 存储图像 puts it in Photos */
    try{await navigator.share({files:[file]});return;}catch(e){if(e&&e.name==='AbortError') return;}
  }
  const url=URL.createObjectURL(blob),a=h('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}

/* ---------- the coupon window: a card that turns over ---------- */
let CP=null; /* the coupon on the screen: {k, pv (from 试刮一下: nothing is saved), ry/rx (degrees), face (0 front, 1 back), blobs} */
function cpBuild(){
  if(G.cd) return G.cd;
  const front=h('img',{class:'cp-img',alt:'券的正面',draggable:'false'}),back=h('img',{class:'cp-img',alt:'券的背面',draggable:'false'});
  const fFace=h('div',{class:'cp-face cp-front'},front,h('i',{class:'cp-glare'})),bFace=h('div',{class:'cp-face cp-back'},back,h('i',{class:'cp-glare'}));
  const card=h('div',{class:'cp-card loading',tabindex:'0',role:'button','aria-label':'点一下翻面'},fFace,bFace);
  const waitEl=h('div',{class:'cp-wait'},'正在印这张券…'),stage=h('div',{class:'cp-stage'},card,waitEl);
  const st=h('p',{class:'cp-status','aria-live':'polite'}),acts=h('div',{class:'cp-acts'}),file=h('input',{type:'file',accept:'image/*,video/*',hidden:true});
  const x=h('button',{class:'cp-x',type:'button','aria-label':'关闭'},'×');
  const wrap=h('div',{class:'cp-wrap'},stage,h('p',{class:'cp-hint'},'点一下翻面 · 按住可以转一转'),st,acts);
  const dlg=h('dialog',{class:'coupon-dlg',id:'couponDlg','aria-label':'圣诞券'},x,wrap,file);
  document.body.append(dlg);
  x.onclick=()=>dlg.close();
  dlg.addEventListener('click',e=>{if(e.target===dlg||e.target===wrap) dlg.close();});
  dlg.addEventListener('close',()=>{
    const was=CP;CP=null;
    dlg.querySelectorAll('.cp-pick').forEach(b=>b.__end?b.__end(null):b.remove());
    if(was){(was.urls||[]).forEach(u=>URL.revokeObjectURL(u));if(!was.pv) bkClosed('couponDlg');}
    card.classList.add('loading');waitEl.hidden=false;
  });
  /* turning it: drag sideways to spin it, let go and it settles on a side; a tap turns it over */
  card.addEventListener('pointerdown',e=>{
    if(!CP||e.button>0) return;try{card.setPointerCapture(e.pointerId);}catch(er){}
    const t=performance.now();CP.p={x:e.clientX,y:e.clientY,ry:CP.ry,moved:false,vx:0,lx:e.clientX,lt:t};
  });
  card.addEventListener('pointermove',e=>{
    const p=CP&&CP.p;if(!p) return;const dx=e.clientX-p.x,dy=e.clientY-p.y;
    if(!p.moved&&Math.hypot(dx,dy)>7) p.moved=true;if(!p.moved) return;
    const t=performance.now();p.vx=(e.clientX-p.lx)/Math.max(1,t-p.lt);p.lx=e.clientX;p.lt=t;
    CP.ry=p.ry+dx*.6;CP.rx=Math.max(-14,Math.min(14,-dy*.12));setRot(false);
  });
  const end=()=>{
    const p=CP&&CP.p;if(!p) return;CP.p=null;
    if(!p.moved){flip(1);return;}
    let snap=Math.round(CP.ry/180)*180;
    if(Math.abs(p.vx)>.45&&snap===Math.round(p.ry/180)*180) snap+=p.vx>0?180:-180; /* a flick turns it over even when it did not get halfway */
    CP.ry=snap;CP.rx=0;setRot(true);
  };
  card.addEventListener('pointerup',end);card.addEventListener('pointercancel',end);
  card.addEventListener('keydown',e=>{
    if(!CP) return;
    if(e.key==='Enter'||e.key===' '){e.preventDefault();flip(1);}
    else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();flip(e.key==='ArrowRight'?1:-1);}
  });
  file.addEventListener('change',()=>{const f=file.files&&file.files[0];file.value='';if(f) attach(f);});
  G.cd={dlg,card,front,back,fFace,bFace,waitEl,stage,st,acts,file};
  return G.cd;
}
function setRot(anim){
  const c=G.cd.card;c.classList.toggle('drag',!anim);
  c.style.transform='rotateX('+CP.rx.toFixed(2)+'deg) rotateY('+CP.ry.toFixed(2)+'deg)';
  c.style.setProperty('--g',(50+Math.sin(CP.ry*Math.PI/180)*45).toFixed(1)+'%'); /* the shine slides across as it turns */
  const a=((CP.ry%360)+360)%360,f=a>90&&a<270?1:0;
  if(f!==CP.face){CP.face=f;paintActs();}
}
function flip(d){CP.ry=(Math.round(CP.ry/180)+(d<0?-1:1))*180;CP.rx=0;setRot(true);}
function flipTo(f){const cur=Math.round(CP.ry/180);CP.ry=(((cur%2)+2)%2===f?cur:cur+1)*180;CP.rx=0;setRot(true);}
function cpData(){
  const k=CP.k,pvB=CP.pv&&B&&B.preview,cells=pvB?B.cells:cellsOf(doc()),choice=pvB?(B.choice||{}):(doc().choice||{});
  return {cc:cells[k]||cellsOf(doc())[k],pick:choice[k],dn:doneOf(k,CP.pv)};
}
const blobOf=cv=>new Promise(r=>cv.toBlob(r,'image/png'));
async function setImg(img,blob){ /* decoded before it is shown, so nothing blinks */
  const u=URL.createObjectURL(blob),t=new Image();t.src=u;try{await t.decode();}catch(e){}
  const old=img.dataset.u;img.src=u;img.dataset.u=u;if(old) setTimeout(()=>URL.revokeObjectURL(old),1500);
}
async function paint(noStamp){
  const me=CP;if(!me) return;
  const {cc,pick,dn}=cpData();me.sig=JSON.stringify(dn);
  const [f,b]=await Promise.all([drawFront(me.k,cc,pick,noStamp?null:dn),drawBack(me.k,cc,dn,me.pv)]);
  const [fb,bb]=await Promise.all([blobOf(f),blobOf(b)]);
  if(CP!==me||!fb||!bb) return;
  me.blobs=[fb,bb];
  await Promise.all([setImg(G.cd.front,fb),setImg(G.cd.back,bb)]);
  if(CP!==me) return;
  G.cd.waitEl.hidden=true;G.cd.card.classList.remove('loading');
}
function status(){
  if(!CP) return;const dn=doneOf(CP.k,CP.pv);
  G.cd.st.textContent=CP.busyMsg||(dn?'✓ 已完成 · '+mdText(dn.at)+'核销':'待核销 · 用完以后，在背面贴一张照片或视频');
  G.cd.st.classList.toggle('ok',!!dn&&!CP.busyMsg);
}
function paintActs(){
  if(!CP||!G.cd) return;const dn=doneOf(CP.k,CP.pv),busy=!!CP.busy;
  const b=(label,fn,cls)=>h('button',{class:'btn'+(cls?' '+cls:''),type:'button',disabled:busy,onclick:fn},label);
  const list=[];
  if(!dn) list.push(b('📷 核销：贴照片或视频',pickFile,'primary'));
  else{
    if(dn.video||dn.videoUrl) list.push(b('▶ 看视频',()=>play(),'primary'));
    list.push(b('换一张',pickFile));
    const undo=b('撤销核销',null);twoStep(undo,unredeem);list.push(undo);
  }
  list.push(b(CP.face?'保存背面':'保存正面',saveFace));
  G.cd.acts.replaceChildren(...list);
}
function busy(on,msg){if(!CP) return;CP.busy=on;CP.busyMsg=on?msg:'';status();paintActs();}
async function openCoupon(k,o={}){
  if(!Number.isInteger(k)||k<0||k>=N) return;
  const pv=o.pv!=null?!!o.pv:!!(B&&B.preview&&G.dlg&&G.dlg.open);
  if(!pv&&!G.loaded) return;
  const cd=cpBuild();
  if(CP) cd.dlg.close();
  CP={k,pv,ry:REDUCE?0:-26,rx:0,face:0,blobs:[null,null],urls:[],busy:false,busyMsg:'',p:null,sig:''};
  setRot(false);
  cd.dlg.showModal();if(!pv) bkOpen('couponDlg',()=>cd.dlg.close());
  status();paintActs();
  const me=CP;await paint(false);if(CP!==me) return;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{if(CP!==me) return;CP.ry=0;setRot(true);})); /* comes in with a little turn: it can be turned */
  status();paintActs();
  const dn=doneOf(k,pv);
  if(o.play&&dn&&(dn.video||dn.videoUrl)){await wait(REDUCE?0:500);if(CP===me){flipTo(1);play();}}
}
function pickFile(){if(!CP||CP.busy) return;if(CP.face!==1) flipTo(1);G.cd.file.click();}
/* a video: show it, let them stop on the moment they like, and keep that frame as the photo */
function pickFrame(f){
  return new Promise(res=>{
    const url=URL.createObjectURL(f);
    const v=h('video',{class:'cp-video',src:url,controls:true,playsinline:true,muted:true,preload:'auto'});v.muted=true;v.setAttribute('webkit-playsinline','');
    const ok=h('button',{class:'btn primary',type:'button',disabled:true},'用这一帧当照片'),no=h('button',{class:'btn',type:'button'},'取消');
    const tip=h('p',{class:'cp-pick-tip'},'拖到想要的画面停下，再点「用这一帧当照片」。整段视频也会一起存好');
    const box=h('div',{class:'cp-pick'},tip,v,h('div',{class:'cp-pick-acts'},ok,no));
    let fin=false;const end=bl=>{if(fin) return;fin=true;try{v.pause();}catch(e){}box.remove();URL.revokeObjectURL(url);res(bl);};
    box.__end=end;
    v.addEventListener('loadeddata',()=>{ok.disabled=false;try{if(v.currentTime<.05) v.currentTime=Math.min(.5,(v.duration||1)/3);}catch(e){}},{once:true});
    v.addEventListener('error',()=>{tip.textContent='这个视频在这个浏览器里放不了：换个浏览器，或者先截一张图贴照片';ok.disabled=true;});
    ok.onclick=()=>{
      const w=v.videoWidth,hh=v.videoHeight;if(!w||!hh){toast('还没读到画面，等一下再点');return;}
      const s=Math.min(1,2000/Math.max(w,hh)),c=document.createElement('canvas');c.width=Math.round(w*s);c.height=Math.round(hh*s);
      c.getContext('2d').drawImage(v,0,0,c.width,c.height);c.toBlob(bl=>end(bl),'image/jpeg',.92);
    };
    no.onclick=()=>end(null);
    G.cd.dlg.append(box);
  });
}
/* seen: the record this screen was showing. If the other phone has put a different one on since, nothing is written
   (other: true), so its photo is never deleted unseen. Resolves to {ok, was, other}; was: the stored record replaced. */
function setDone(k,rec,seen){
  const put=d=>{const done={...(d.done||{})};if(rec) done[k]=rec;else delete done[k];return {...d,done};};
  let was=null,other=false;
  G.raw=put({...doc(),cells:cellsOf(doc())});G.exists=true;
  return write(d=>{
    was=(d.done||{})[k]||null;other=!!was&&(!seen||was.img!==seen.img||was.video!==seen.video);
    return other?undefined:put(d);
  },'').then(r=>({ok:r.ok,was,other}));
}
async function otherDone(me,msg){ /* shows what is there now, then says what did not happen */
  if(CP===me){await paint(false);status();paintActs();}
  toast(msg,6000);
}
async function attach(f){
  const me=CP;if(!me||me.busy) return;
  const nm=f.name||'',isVid=/^video\//.test(f.type)||/\.(mov|mp4|m4v|webm)$/i.test(nm),isImg=/^image\//.test(f.type)||/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(nm);
  if(!isVid&&!isImg){toast('只能贴照片或视频');return;}
  if(isVid&&f.size>VMAX){toast('视频超过 50MB 了，剪短一点再贴');return;}
  let still=f;
  if(isVid){still=await pickFrame(f);if(!still||CP!==me) return;}
  const was=doneOf(me.k,me.pv),first=!was;
  busy(true,isVid?'正在贴上去…视频大一点，要等一会':'正在贴上去…');
  try{
    if(me.pv){ /* 试刮一下: only on this screen, nothing is uploaded */
      const u1=URL.createObjectURL(still),u2=isVid?URL.createObjectURL(f):null;me.urls.push(u1);if(u2) me.urls.push(u2);
      G.pdone={...(G.pdone||{}),[me.k]:{imgUrl:u1,videoUrl:u2,at:was&&was.at||today()}};
    }else{
      if(!S.assets||!S.db) throw new Error('云端还没连上，暂时不能上传');
      const p=await A.prepImage(still instanceof File?still:new File([still],'frame.jpg',{type:still.type||'image/jpeg'}));
      const up=await S.assets.upload(p.blob);
      if(S.assets.addThumb) await S.assets.addThumb(up.id,p.thumb).catch(()=>{});
      let vid=null;
      if(isVid){const vb=f.type?f:new Blob([f],{type:/\.webm$/i.test(nm)?'video/webm':/\.(mp4|m4v)$/i.test(nm)?'video/mp4':'video/quicktime'});vid=(await S.assets.upload(vb)).id;}
      const {ok,was:gone,other}=await setDone(me.k,{img:up.id,...(vid?{video:vid}:{}),at:was&&was.at||today(),w:p.w,h:p.h},was);
      if(!ok||other){S.assets.delete(up.id).catch(()=>{});if(vid) S.assets.delete(vid).catch(()=>{});}
      if(!ok) throw new Error('');
      if(other){busy(false);await otherDone(me,'另一台手机刚给这张券贴过了，先看一眼。还想换成你这张，就再贴一次');return;}
      if(gone){if(gone.img) S.assets.delete(gone.img).catch(()=>{});if(gone.video) S.assets.delete(gone.video).catch(()=>{});}
      await signFor([up.id,'t-'+up.id,vid]);
    }
  }catch(e){busy(false);const m=e&&e.message||'';if(m) toast(m);else if(!e||!e.message) toast('没贴上，再试一次');console.error(e);return;}
  if(CP!==me) return;
  await paint(first); /* the photo is on the back; the front has no stamp yet the first time */
  busy(false);
  if(first){ /* then the card turns over and the stamp comes down */
    await wait(REDUCE?0:900);if(CP!==me) return;flipTo(0);
    await wait(REDUCE?0:700);if(CP!==me) return;await stampDown();
  }
  status();paintActs();
}
async function stampDown(){
  const me=CP,dn=me&&doneOf(me.k,me.pv);if(!dn) return;
  const im=h('img',{class:'cp-stamp',alt:'',src:stampCv(dn.at).toDataURL()}),under=h('i',{class:'cp-stamp-bg'}); /* under: plain paper over the 待核销 ring the moment the stamp hits */
  im.style.left=((STAMP.x-120)/1080*100)+'%';im.style.top=((STAMP.y-120)/1500*100)+'%';im.style.width=(240/1080*100)+'%';
  under.style.left=((STAMP.x-106)/1080*100)+'%';under.style.top=((STAMP.y-106)/1500*100)+'%';under.style.width=(212/1080*100)+'%';
  G.cd.fFace.append(under,im);
  setTimeout(()=>{if(CP!==me) return;vib(40);Snd.play('ok');G.cd.stage.classList.add('thud');},REDUCE?0:300);
  await wait(REDUCE?0:750);
  if(CP===me) await paint(false); /* the front now has the stamp printed on it, in the same place */
  im.remove();under.remove();if(G.cd) G.cd.stage.classList.remove('thud');
}
async function play(){
  const me=CP,dn=me&&doneOf(me.k,me.pv);if(!dn) return;
  let url=me.pv?dn.videoUrl:'';
  if(!me.pv&&dn.video){if(!A.blobUrl(dn.video)) await signFor([dn.video]);url=A.blobUrl(dn.video);}
  if(!url||CP!==me){toast('视频还没准备好，等一下再试');return;}
  const v=h('video',{class:'cp-video',src:url,controls:true,playsinline:true,preload:'auto'});v.setAttribute('webkit-playsinline','');
  const box=h('div',{class:'cp-pick'},v,h('div',{class:'cp-pick-acts'},h('button',{class:'btn',type:'button',onclick:()=>{try{v.pause();}catch(e){}box.remove();}},'返回')));
  G.cd.dlg.append(box);v.play().catch(()=>{});
}
async function unredeem(){
  const me=CP,was=me&&doneOf(me.k,me.pv);if(!was) return;
  if(me.pv){const p={...(G.pdone||{})};delete p[me.k];G.pdone=p;}
  else{
    busy(true,'正在撤销…');const {ok,was:gone,other}=await setDone(me.k,null,was);busy(false);if(!ok) return;
    if(other){await otherDone(me,'另一台手机刚换过这张券上的照片，没有撤销。看一眼，还要撤销就再点一次');return;}
    if(gone){if(gone.img) S.assets.delete(gone.img).catch(()=>{});if(gone.video) S.assets.delete(gone.video).catch(()=>{});}
  }
  if(CP!==me) return;await paint(false);status();paintActs();toast('撤销了，这张又是待核销');
}
function saveFace(){
  const me=CP,bl=me&&me.blobs[me.face];if(!bl){toast('还在印，等一下');return;}
  const {cc}=cpData();
  saveCoupon(bl,whoName(1)+'的圣诞券-'+String(fill(cc.title)||'券').replace(/[\\/:*?"<>|\s!！？?]+/g,'')+(me.face?'-背面':'')+'.png');
}
/* the coupons in 小角落: every cell scratched open, the ones still to use first */
function wallet(){
  if(!G.loaded) return null;
  const d=doc(),ks=boardOf(d).filter(k=>k!=null);if(!ks.length) return null;
  const cells=cellsOf(d),done=d.done||{},n=ks.filter(k=>done[k]).length;
  const order=[...ks.filter(k=>!done[k]),...ks.filter(k=>done[k]).sort((a,b)=>String(done[b].at||'').localeCompare(String(done[a].at||'')))];
  const want=order.filter(k=>done[k]&&done[k].img&&!A.thumbUrl(done[k].img)&&!G.signTried.has(done[k].img)).map(k=>done[k].img);
  if(want.length){want.forEach(id=>G.signTried.add(id));signFor(want.flatMap(id=>[id,'t-'+id])).then(changed);}
  return h('div',{class:'cwallet'},
    h('div',{class:'block-h rv'},h('h2',{},'圣诞券包'),h('span',{class:'muted',style:'font-size:14px'},'已核销 '+n+' / '+ks.length)),
    h('p',{class:'muted cw-sub rv'},'刮开的每一格都收在这里。用完以后，在券的背面贴一张照片或视频，就算核销了。'),
    h('div',{class:'cw-grid rv'},order.map(k=>{
      const c=cells[k],dn=done[k],th=dn&&dn.img?A.thumbUrl(dn.img):'',m=dn&&/^\d{4}-(\d{2})-(\d{2})/.exec(dn.at||'');
      return h('button',{class:'cw-tile'+(dn?' done':'')+(c.big?' big':''),type:'button',style:'--c:'+(c.big?'#e6b422':PAL[k%PAL.length][0]),onclick:()=>openCoupon(k)},
        th?h('img',{class:'cw-ph',src:th,alt:'',loading:'lazy'}):h('span',{class:'cw-ic','aria-hidden':'true'},c.icon||'🎁'), /* once used, its photo takes the place of the icon */
        h('span',{class:'cw-t'},h('b',{},fill(c.title)||'谢谢惠顾'),h('small',{},dn?'✓ 已完成'+(m?' · '+(+m[1])+'/'+(+m[2]):''):'待核销')));
    })));
}
function choose(k,n,i){
  B.choice={...(B.choice||{}),[k]:n};showPrize(i,false);
  if(B.preview) return;
  const put=d=>({...d,choice:{...(d.choice||{}),[k]:n}});
  G.raw=put({...doc(),cells:cellsOf(doc())});G.exists=true;
  write(put,'记下了：'+String.fromCharCode(65+n));
}
function follow(link){
  const y=new Date(unlockAt(doc())).getFullYear()||new Date().getFullYear();
  G.dlg.close();
  setTimeout(()=>{if(link==='story') openStory(y,null,null);else location.hash='#'+link;},60);
}
function remote(board){ /* opened on the other phone meanwhile */
  let any=false;
  board.forEach((k,i)=>{if(k!=null&&B.board[i]==null&&!B.board.includes(k)){B.board[i]=k;B.temp[i]=null;wipe(i,true);any=true;}});
  if(any){paintCells();paintCount();}
}
function save(i){ /* cell i has just been scratched open: only that is written, onto the card as it is stored */
  if(!B||B.preview) return;
  G.unsaved.set(i,{k:B.board[i],round:B.round});
  G.raw={...doc(),cells:cellsOf(doc()),board:B.board.slice()};G.exists=true; /* kept here at once: 去答题 right after the scratch must find the quiz open */
  let sent=[];
  write(d=>{
    sent=[...G.unsaved].filter(([,v])=>v.round===(d.round||0));
    if(!sent.length) return undefined; /* covered again since it was scratched */
    const board=boardOf(d);
    for(const [j,v] of sent) if(board[j]==null&&!board.includes(v.k)) board[j]=v.k; /* a place, or a prize, already taken stays as it was */
    return {...d,board};
  },'').then(r=>{
    if(!r.ok) return; /* stays in G.unsaved: the next cell scratched takes it along */
    sent.forEach(([j,v])=>{if(G.unsaved.get(j)===v) G.unsaved.delete(j);});
    settle(r.data,sent);
  });
}
/* when the other phone got there first, this card is redrawn as it is stored */
function settle(data,sent){
  if(!B||B.preview||!G.dlg.open) return;
  const d={...DEF,...data},board=boardOf(d);
  if((d.round||0)!==B.round) return; /* sync() draws the new card */
  if(sent.every(([j,v])=>board[j]===v.k)){remote(board);return;}
  B.board=board;B.temp.fill(null);q('.gift-prize').replaceChildren();q('.ticket').classList.toggle('all',board.every(x=>x!=null));
  layout(true);paintCount();
  toast('另一台手机刚刮过这张卡，按先刮开的算');
}
/* the quiz is one of the prizes: shut until the cell leading to it is scratched open (so never before the card opens);
   40 days on it opens anyway, the card has left the home page by then */
function quizLocked(){
  const d=doc(),t=unlockAt(d),now=Date.now();
  if(now>=t+STAY) return false;
  if(now<t) return true;
  const k=cellsOf(d).findIndex(c=>c.link==='quiz');
  return k>=0&&!boardOf(d).includes(k);
}
function allDone(fresh){
  const t=q('.ticket');t.classList.add('all');
  if(!fresh) return;
  t.classList.remove('shake');void t.offsetWidth;t.classList.add('shake');
  for(let k=0;k<3;k++) setTimeout(()=>{if(B) burst(innerWidth*(.2+.3*k),innerHeight*.2,REDUCE?0:45);},k*220);
}
function celebrate(i){
  Snd.play('ok');vib([30,40,30,40,80]);
  const r=qa('.gt-cell')[i].getBoundingClientRect();burst(r.left+r.width/2,r.top+r.height/2,REDUCE?0:140);
  setTimeout(()=>{if(B) burst(r.left+r.width/2,r.top+r.height/2,REDUCE?0:70);},280);
}
function sparkle(i){const r=qa('.gt-cell')[i].getBoundingClientRect();burst(r.left+r.width/2,r.top+r.height/2,REDUCE?0:16,true);}

/* ---------- silver crumbs and confetti, drawn above the ticket ---------- */
const P=[];let fxc=null,fxW=0,fxH=0,raf=0,last=0;
function fxSize(){
  const cv=q('.gift-fx'),dpr=Math.min(2,window.devicePixelRatio||1);fxW=innerWidth;fxH=innerHeight;
  cv.width=Math.round(fxW*dpr);cv.height=Math.round(fxH*dpr);fxc=cv.getContext('2d');fxc.setTransform(dpr,0,0,dpr,0,0);
}
const rnd=(a,b)=>a+Math.random()*(b-a),pick=a=>a[Math.floor(Math.random()*a.length)];
function spawn(p){if(!fxc||P.length>=360) return;P.push(p);if(!raf){last=performance.now();raf=requestAnimationFrame(frame);}}
function debris(x,y,len){
  if(REDUCE) return;
  for(let k=0,n=Math.min(3,1+Math.floor(len/9));k<n;k++) spawn({x:x+rnd(-6,6),y:y+rnd(-4,4),vx:rnd(-70,70),vy:rnd(-50,20),g:950,drag:.985,life:rnd(.45,.9),fade:.3,w:rnd(1.6,3.6),h:rnd(1.1,2.4),rot:rnd(0,TAU),vr:rnd(-9,9),c:pick(['#c4c8ce','#e8eaee','#a3a8b0','#f6f7f8','#8e939b'])});
}
function burst(x,y,n,soft){
  for(let k=0;k<n;k++){const a=rnd(0,TAU),v=soft?rnd(60,180):rnd(160,520);
    spawn({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-(soft?60:260),g:soft?300:900,drag:.986,life:soft?rnd(.5,.9):rnd(1.4,2.6),fade:.5,w:soft?rnd(3,5):rnd(6,10),h:soft?rnd(3,5):rnd(3,6),rot:rnd(0,TAU),vr:rnd(-10,10),
      star:soft,c:soft?pick(['#ffd54a','#fff2a8','#ffffff']):pick(['#e5484d','#f5c542','#2f9e63','#ffffff','#ff8fab','#5aa9e6'])});}
}
function frame(t){
  const dt=Math.min(.05,(t-last)/1000||0);last=t;fxc.clearRect(0,0,fxW,fxH);
  for(let i=P.length-1;i>=0;i--){
    const p=P[i];p.life-=dt;if(p.life<=0||p.y>fxH+40){P.splice(i,1);continue;}
    p.vy+=p.g*dt;p.vx*=p.drag;p.vy*=p.drag;p.x+=p.vx*dt;p.y+=p.vy*dt;p.rot+=p.vr*dt;
    fxc.globalAlpha=Math.min(1,p.life/p.fade);fxc.fillStyle=p.c;fxc.save();fxc.translate(p.x,p.y);fxc.rotate(p.rot);
    if(p.star){const r=p.w;fxc.beginPath();for(let k=0;k<8;k++){const a=k*Math.PI/4,rr=k%2?r*.35:r;fxc.lineTo(Math.cos(a)*rr,Math.sin(a)*rr);}fxc.closePath();fxc.fill();}
    else{fxc.scale(1,Math.abs(Math.cos(p.rot*1.7))*.85+.15);fxc.fillRect(-p.w/2,-p.h/2,p.w,p.h);}
    fxc.restore();
  }
  fxc.globalAlpha=1;raf=P.length?requestAnimationFrame(frame):0;
  if(!P.length) fxc.clearRect(0,0,fxW,fxH);
}

/* ---------- the scratching sound (only with 声音 turned on in 主题) ---------- */
const SN={src:null,g:null};
function sound(len){
  if(!Snd.on) return;
  try{
    const c=Snd.ctx=Snd.ctx||new (window.AudioContext||window.webkitAudioContext)();
    if(c.state==='suspended') c.resume();
    if(!SN.src){
      const buf=c.createBuffer(1,c.sampleRate,c.sampleRate),d=buf.getChannelData(0);for(let k=0;k<d.length;k++) d[k]=Math.random()*2-1;
      const src=c.createBufferSource();src.buffer=buf;src.loop=true;
      const f=c.createBiquadFilter();f.type='bandpass';f.frequency.value=3200;f.Q.value=.7;
      const g=c.createGain();g.gain.value=0;src.connect(f);f.connect(g);g.connect(c.destination);src.start();SN.src=src;SN.g=g;
    }
    SN.g.gain.setTargetAtTime(Math.min(.09,.012+len*.004),c.currentTime,.015);
    clearTimeout(SN.t);SN.t=setTimeout(quiet,90);
  }catch(e){}
}
function quiet(){try{if(SN.g) SN.g.gain.setTargetAtTime(0,Snd.ctx.currentTime,.04);}catch(e){}}
function stopSound(){clearTimeout(SN.t);try{if(SN.src){SN.src.stop();SN.src.disconnect();}}catch(e){}SN.src=SN.g=null;}

/* ---------- the hidden editor: long-press the big title on the home page ---------- */
function secret(el){hold(el,openEditor);}
function hold(el,fn){ /* about a second without moving */
  let t=0,x=0,y=0;const stop=()=>{clearTimeout(t);t=0;};
  el.addEventListener('pointerdown',e=>{x=e.clientX;y=e.clientY;stop();t=setTimeout(()=>{t=0;vib(25);fn();},850);});
  el.addEventListener('pointermove',e=>{if(t&&Math.hypot(e.clientX-x,e.clientY-y)>10) stop();});
  for(const k of ['pointerup','pointercancel','pointerleave']) el.addEventListener(k,stop);
  el.addEventListener('contextmenu',e=>{if(e.pointerType!=='mouse') e.preventDefault();});
}
function buildEd(){
  if(G.ed) return;
  const C=window.Controls||{};
  const rows=[...Array(N)].map((_,i)=>{
    const link=h('select',{class:'ge-link','aria-label':'第 '+(i+1)+' 格刮开后'},Object.entries(LINK_NAMES).map(([v,t])=>h('option',{value:v},t)));
    const big=h('input',{type:'checkbox'});
    const row=h('div',{class:'ge-cell'},
      h('div',{class:'ge-row'},h('span',{class:'ge-no'},i+1),h('input',{class:'ge-icon',maxlength:'4','aria-label':'第 '+(i+1)+' 格的图标',placeholder:'🎁'}),
        h('input',{class:'ge-title',maxlength:'16','aria-label':'第 '+(i+1)+' 格写的字',placeholder:'写在格子上的字'}),h('label',{class:'ge-big'},big,'⭐ 礼物')),
      h('div',{class:'ge-row2'},h('input',{class:'ge-note',maxlength:'80','aria-label':'第 '+(i+1)+' 格刮开后的一句话',placeholder:'刮开后下面的一句话（可不写）'}),link));
    big.addEventListener('change',()=>row.classList.toggle('big',big.checked));
    return row;
  });
  const date=h('input',{type:'date',id:'ge-date'}),time=h('input',{type:'time',id:'ge-time'}),before=h('select',{id:'ge-before'},h('option',{value:'countdown'},'首页显示礼物和倒计时'),h('option',{value:'hidden'},'首页先不显示'));
  const tryBtn=h('button',{class:'btn small',type:'button'},'试刮一下（不保存）'),reset=h('button',{class:'btn small danger',type:'button'},'重新盖上'),
    cancel=h('button',{class:'btn',type:'button'},'取消'),saveBtn=h('button',{class:'btn primary',type:'button'},'保存');
  G.ed=h('dialog',{id:'giftEdDlg'},h('div',{class:'dlg'},
    h('h3',{},'圣诞刮刮乐'),
    h('p',{class:'muted',style:'margin:0;font-size:13px'},'这一页只有长按首页的大标题才能打开。勾了 ⭐ 的是真正的礼物：不管先刮哪格，它总在最后一格出现。{A} 会换成你的称呼，{B} 换成她的。'),
    h('p',{class:'muted',style:'margin:0;font-size:13px'},'跳到问答的那一格被刮开之前，问答页是锁着的。要改题目：在问答页长按「先锁着」这几个字，刷新页面就又锁上。'),
    h('div',{class:'row2'},h('label',{},'哪天开刮',date),h('label',{},'几点',time)),
    h('label',{},'开刮之前',before),
    h('div',{class:'ge-cells'},rows),
    h('p',{class:'muted ge-state'}),
    h('div',{class:'dlg-actions ge-actions'},tryBtn,reset,h('span',{class:'grow'}),cancel,saveBtn)));
  document.body.append(G.ed);
  /* our own pickers go next to each field, so the fields have to be on the page first */
  if(C.select) G.ed.querySelectorAll('select').forEach(C.select);if(C.date) C.date(date);if(C.time) C.time(time);
  G.ed.addEventListener('click',e=>{if(e.target===G.ed) G.ed.close();});
  cancel.onclick=()=>G.ed.close();
  tryBtn.onclick=()=>{const cells=readCells();if(cells) open(true,cells);};
  twoStep(reset,()=>write(d=>({...d,board:null,round:(d.round||0)+1}),'已经重新盖上了，可以从头刮')); /* round: an open card knows it was covered again */
  saveBtn.onclick=async()=>{
    const d=G.ed.querySelector('#ge-date').value,t=G.ed.querySelector('#ge-time').value||'00:00';
    if(!d){need(G.ed.querySelector('#ge-date'),'先选哪天开刮');return;}
    const cells=readCells();if(!cells) return;
    const set={unlock:d+'T'+t,before:G.ed.querySelector('#ge-before').value},typed=cells.map(({icon,title,note,big,link})=>({icon,title,note,big,link}));
    /* only what this page shows: what was scratched, chosen or redeemed is left as stored */
    if((await write(old=>({...old,...set,cells:old.cells.map((c,i)=>({...c,...typed[i]}))}),'刮刮乐已保存')).ok) G.ed.close();
  };
}
function readCells(){
  const out=[];
  for(const [i,r] of [...G.ed.querySelectorAll('.ge-cell')].entries()){
    const title=r.querySelector('.ge-title').value.trim();
    if(!title){need(r.querySelector('.ge-title'),'第 '+(i+1)+' 格还没写字');return null;}
    out.push({...cellsOf(doc())[i],icon:r.querySelector('.ge-icon').value.trim(),title,note:r.querySelector('.ge-note').value.trim(),big:r.querySelector('.ge-big input').checked,link:r.querySelector('.ge-link').value}); /* keeps what this page does not show, like a choice of dances */
  }
  return out;
}
function edState(){
  const d=doc(),cs=cellsOf(d),b=boardOf(d).filter(x=>x!=null);
  const ch=Object.entries(d.choice||{}).map(([k,n])=>cs[k]&&cs[k].opts&&cs[k].opts[n]?'「'+cs[k].title+'」她选了 '+String.fromCharCode(65+ +n)+'. '+cs[k].opts[n].name:'').filter(Boolean).join('；');
  G.ed.querySelector('.ge-state').textContent=(ch?ch+'。':'')+(!b.length?(opened(d)?'她还没开始刮。':'还没到开刮的时间，她也还没刮。'):b.length===N?'她已经 9 格全部刮开了。':'她已经刮开 '+b.length+' / 9 格：'+b.map(k=>(cs[k].icon?cs[k].icon+' ':'')+cs[k].title).join('、'));
}
function openEditor(){
  buildEd();
  const d=doc(),cs=cellsOf(d),m=/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(d.unlock||'')||[];
  G.ed.querySelector('#ge-date').value=m[1]||'';G.ed.querySelector('#ge-time').value=m[2]||'00:00';G.ed.querySelector('#ge-before').value=d.before==='hidden'?'hidden':'countdown';
  [...G.ed.querySelectorAll('.ge-cell')].forEach((r,i)=>{const c=cs[i];
    r.querySelector('.ge-icon').value=c.icon||'';r.querySelector('.ge-title').value=c.title||'';r.querySelector('.ge-note').value=c.note||'';
    r.querySelector('.ge-big input').checked=!!c.big;r.classList.toggle('big',!!c.big);r.querySelector('.ge-link').value=LINK_NAMES[c.link]!=null?c.link||'':'';});
  edState();
  if(!G.ed.open) G.ed.showModal();
  G.ed.querySelector('.dlg').scrollTop=0;G.ed.scrollTop=0;
}

if(location.protocol==='file:') window.__giftB=()=>B; /* tests on a local copy look inside */
return {sync,entry,secret,hold,openEditor,wallet,raw:()=>JSON.parse(JSON.stringify(G.raw||{})),openCoupon:k=>openCoupon(k,{pv:false}),open:()=>open(false),isOpen:()=>!!(G.dlg&&G.dlg.open),
  ready:()=>G.loaded,quizLocked,beforeOpen:()=>!opened(doc()),leftLine,tick};
};
