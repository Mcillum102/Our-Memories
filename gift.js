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

const G={loaded:false,exists:false,raw:{},sig:'',tick:0,wasOpen:null,dlg:null,ed:null,saving:Promise.resolve()};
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

/* the saved row changed (here or on the other phone) */
function sync(data){
  G.loaded=true;G.exists=!!data;G.raw=data?{...data}:{};
  const d=doc();
  if(B&&!B.preview&&G.dlg.open) remote(boardOf(d));
  if(G.ed&&G.ed.open) edState();
  const sig=JSON.stringify([shown(d),opened(d),boardOf(d),d.before,d.unlock]);
  if(sig!==G.sig){G.sig=sig;changed();}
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
  build();
  const d=doc(),y=new Date(unlockAt(d)).getFullYear()||new Date().getFullYear(),t=new Date(unlockAt(d));
  B={preview:!!preview,cells:cells||cellsOf(d),board:preview?Array(N).fill(null):boardOf(d),temp:Array(N).fill(null),choice:preview?{}:{...(d.choice||{})},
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
  save();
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
    opts(c,k,i)));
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
function choose(k,n,i){
  B.choice={...(B.choice||{}),[k]:n};showPrize(i,false);
  if(B.preview) return;
  G.raw={...doc(),cells:cellsOf(doc()),choice:B.choice};G.exists=true;const data={...G.raw};
  G.saving=G.saving.then(()=>run(()=>S.db.doc('settings/gift').set(data),'记下了：'+String.fromCharCode(65+n)));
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
function save(){
  if(!B||B.preview) return;
  G.raw={...doc(),cells:cellsOf(doc()),board:B.board.slice()};G.exists=true; /* kept here at once: 去答题 right after the scratch must find the quiz open */
  const data={...G.raw};
  G.saving=G.saving.then(()=>run(()=>S.db.doc('settings/gift').set(data),''));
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
  twoStep(reset,()=>run(()=>S.db.doc('settings/gift').set({...doc(),cells:cellsOf(doc()),board:null}),'已经重新盖上了，可以从头刮'));
  saveBtn.onclick=async()=>{
    const d=G.ed.querySelector('#ge-date').value,t=G.ed.querySelector('#ge-time').value||'00:00';
    if(!d){need(G.ed.querySelector('#ge-date'),'先选哪天开刮');return;}
    const cells=readCells();if(!cells) return;
    if(await run(()=>S.db.doc('settings/gift').set({...doc(),unlock:d+'T'+t,before:G.ed.querySelector('#ge-before').value,cells,board:boardOf(doc())}),'刮刮乐已保存')) G.ed.close();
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
return {sync,entry,secret,hold,openEditor,open:()=>open(false),isOpen:()=>!!(G.dlg&&G.dlg.open),
  ready:()=>G.loaded,quizLocked,beforeOpen:()=>!opened(doc()),leftLine,tick};
};
