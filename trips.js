/* 旅行足迹：去过哪些城市、每个城市去过几次、那几天的回忆和照片。入口在「小角落」。
   哪个地点在哪个城市由两个人自己确认，存在数据库 settings 表的 places 那一行：
     cities：{编号: {name, en, cc, lat, lng, home}}，of：{地点编号: 城市编号}
   Google 只用来认城市：点了按钮才问，一个地点问一次，只发地点编号；它的回答认完就丢，不存。
   城市的坐标来自公开的城市表（vendor/cities*.txt，GeoNames，CC BY 4.0），海岸线来自 Natural Earth（公有领域），用到才加载。
   地图是自己画的，不向任何地图服务发东西。 */
window.Trips=function(A){
'use strict';
const {S,h,run,toast,REDUCE,isGroup,parentOf,kindOf,visitsOf,daysOf,itemById,front,thumbUrl,fmtFull,dayNo,catColor,openMemory,openLB,gmKey,gmLoad,enterKey,bkClosed,changed}=A;
const GAP=3; /* days: records no further apart than this are one stay */
const P={on:false,loaded:false,failed:false,rev:0,raw:{cities:{},of:{}},sig:''};
const D={dlg:null,view:{kind:'list'},map:null,at:[0,0]}; /* the window; view: list, city (id) or sort */
/* letters without their accents, one space between words; Chinese stays as it is */
const fold=s=>String(s||'').replace(/ß/g,'ss').replace(/[øØ]/g,'o').replace(/[łŁ]/g,'l').replace(/[đĐ]/g,'d').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
let RN=null;try{RN=new Intl.DisplayNames(['zh-CN'],{type:'region',style:'short'});}catch(e){}
const landName=cc=>{try{return cc?RN?RN.of(cc):cc:'';}catch(e){return cc;}};

/* ---------- what is saved ---------- */
const stable=r=>JSON.stringify([Object.keys(r.cities).sort().map(k=>{const c=r.cities[k];return [k,c.name,c.en||'',c.cc||'',c.lat,c.lng,!!c.home];}),Object.keys(r.of).sort().map(k=>[k,r.of[k]]),!!r.asked]);
const whole=d=>({...(d||{}),cities:{...(d&&d.cities)},of:{...(d&&d.of)}});
function take(d){
  const raw=whole(d),sig=stable(raw),first=!P.loaded||P.failed;P.loaded=true;P.failed=false;
  if(sig===P.sig&&!first) return;
  P.sig=sig;P.raw=raw;P.rev++;changed();refresh();
}
function start(){ /* the row is read the first time something here is shown */
  if(P.on||!S.db) return;P.on=true;
  S.db.doc('settings/places').onSnapshot(s=>take(s.exists?s.data():null),e=>{console.error(e);if(!P.loaded){P.failed=true;P.rev++;changed();refresh();}});
}
/* worked out from the row as it stands at that moment, so what the other phone just sorted stays */
function write(edit,okMsg){return run(async()=>{take(await S.db.doc('settings/places').change(old=>edit(whole(old))));},okMsg);}

/* ---------- places, cities and stays ---------- */
/* everything that has a place: a memory once for each of its days, a photo on its own day. A photo without a place of
   its own was taken where its memory was. */
function records(){
  const recs=[],add=(r,day,x)=>{if(r&&(r.placeId||r.place)) recs.push({k:r.placeId||'n:'+fold(r.place),name:r.place||'',day:day||'',...x});};
  const own=it=>it&&!isGroup(it)&&!kindOf(it.category);
  S.items.filter(own).forEach(it=>{
    const vis=visitsOf(it),days=daysOf(it);
    if(vis.length) vis.forEach(v=>add(v,v.date,{it}));else if(days.length) days.forEach(d=>add(it,d,{it}));else add(it,'',{it});
  });
  S.photos.forEach(p=>{
    if(p.placeId||p.place){add(p,p.date,{p});return;}
    for(const it of (p.itemIds||[]).map(itemById).filter(own)){
      const vis=visitsOf(it),at=vis.length?vis.find(v=>v.date===p.date):it;
      if(at&&(at.placeId||at.place)){add(at,p.date,{p});return;}
    }
  });
  /* a name typed by hand is the place of the same name that was picked from the list, when there is just one */
  const ids=new Map();recs.forEach(r=>{if(!r.k.startsWith('n:')&&r.name){const n='n:'+fold(r.name);ids.set(n,ids.has(n)&&ids.get(n)!==r.k?null:r.k);}});
  recs.forEach(r=>{r.k=ids.get(r.k)||r.k;});
  return recs;
}
function staysOf(days){
  const out=[];
  [...days].sort().forEach(d=>{const s=out[out.length-1];if(s&&dayNo(d)-dayNo(s.to)<=GAP) s.to=d;else out.push({from:d,to:d});});
  return out;
}
let MEMO={key:'',v:null};
function model(){
  const key=S.rev+'|'+P.rev;if(MEMO.key===key) return MEMO.v;
  const places=new Map(),cities=new Map(),{of,cities:saved}=P.raw;
  for(const r of records()){
    let pl=places.get(r.k);if(!pl) places.set(r.k,pl={k:r.k,id:r.k.startsWith('n:')?'':r.k,name:'',n:0});
    pl.n++;pl.name=pl.name||r.name;
    const cid=of[r.k];if(!cid||!saved[cid]) continue;
    let c=cities.get(cid);if(!c) cities.set(cid,c={...saved[cid],id:cid,days:new Set(),items:new Map(),photos:[]});
    if(r.day) c.days.add(r.day);
    if(r.it){if(!c.items.has(r.it.id)) c.items.set(r.it.id,{it:r.it,days:new Set()});if(r.day) c.items.get(r.it.id).days.add(r.day);}
    if(r.p) c.photos.push(r.p);
  }
  const list=[...cities.values()],same=new Map();
  for(const c of list){
    c.stays=staysOf(c.days);c.last=[...c.days].sort().pop()||'';
    c.photos.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||(b.createdAt||0)-(a.createdAt||0));
    if(c.lat==null||c.lng==null) continue;
    const at=c.lat+','+c.lng,n=same.get(at)||0;same.set(at,n+1);c.x=c.lng+n*.06; /* two names for one spot: side by side */
  }
  list.sort((a,b)=>(!!a.home-!!b.home)||b.last.localeCompare(a.last)||String(a.name).localeCompare(String(b.name),'zh'));
  const all=[...places.values()].sort((a,b)=>b.n-a.n||a.name.localeCompare(b.name,'zh'));
  MEMO={key,v:{places:all,loose:all.filter(p=>!of[p.k]||!saved[of[p.k]]),cities:list}};
  return MEMO.v;
}
function cover(c){
  const p=c.photos[0];if(!p) return null;
  const it=(p.itemIds||[]).map(itemById).find(Boolean),own=it?front(it,c.photos.filter(x=>(x.itemIds||[]).includes(it.id))):[];
  return own[0]||p;
}
const span=s=>s.from===s.to?fmtFull(s.from):fmtFull(s.from)+' – '+(s.from.slice(0,4)===s.to.slice(0,4)?fmtFull(s.to).slice(5):fmtFull(s.to));
function sum(m){
  const lands=new Set(m.cities.map(c=>c.cc).filter(Boolean)).size;
  return (lands>1?lands+' 个国家和地区 · ':'')+m.cities.length+' 个城市';
}
const about=c=>[landName(c.cc),c.home?'住在这里':c.stays.length?'去过 '+c.stays.length+' 次':'',c.home?c.items.size?c.items.size+' 条回忆':c.photos.length+' 张照片':c.last?(c.stays.length>1?'最近 ':'')+span(c.stays[c.stays.length-1]):'没写日期'].filter(Boolean).join(' · ');

/* ---------- the map ---------- */
/* Mercator, with up as minus and in the same unit as a degree of longitude */
const merc=lat=>-Math.log(Math.tan(Math.PI/4+Math.max(-85,Math.min(85,lat))*Math.PI/360))*180/Math.PI;
const LAND={world:null,tiles:null,w:null,f:null},NORTH=merc(80),SOUTH=merc(-56),FINE=26,DEEP=1500; /* pixels a degree: from FINE on the detailed coast is used */
const text=url=>fetch(url).then(r=>{if(!r.ok) throw new Error(url+' '+r.status);return r.text();});
const lines=t=>t.split('\n').filter(l=>l&&l[0]!=='#');
/* Outlines are packed as steps from point to point, five bits a character. The coast is traced apart from the fill: where a
   shape was only cut (the edge of a tile, the 180th meridian) there is no coast to draw. */
function trace(polys,k,ox,oy,[x0,x1,y0,y1]){
  const fill=new Path2D(),coast=new Path2D(),eq=(a,b)=>Math.abs(a-b)<1e-6;
  const cut=(a,b)=>(eq(a[0],b[0])&&(eq(a[0],x0)||eq(a[0],x1)))||(eq(a[1],b[1])&&(eq(a[1],y0)||eq(a[1],y1)));
  for(const s of polys.flatMap(p=>p.split('|'))){
    let i=0,x=0,y=0,first=null,last=null;
    const step=()=>{let v=0,b=0,c;do{c=s.charCodeAt(i++)-48;v|=(c&31)<<b;b+=5;}while(c&32);return v&1?-(v+1)/2:v/2;};
    while(i<s.length){
      x+=step();y+=step();const p=[ox+x/k,oy+y/k],my=merc(p[1]);
      if(!first){first=p;fill.moveTo(p[0],my);coast.moveTo(p[0],my);}
      else{fill.lineTo(p[0],my);if(cut(last,p)) coast.moveTo(p[0],my);else coast.lineTo(p[0],my);}
      last=p;
    }
    if(first){fill.closePath();if(!cut(last,first)) coast.lineTo(first[0],merc(first[1]));}
  }
  return {fill,coast};
}
const loadWorld=()=>LAND.w||(LAND.w=text('vendor/land.txt').then(t=>{LAND.world=trace(lines(t),100,0,0,[-180,180,-58,84]);}).catch(e=>{LAND.w=null;throw e;}));
const loadFine=()=>LAND.f||(LAND.f=text('vendor/land-fine.txt').then(t=>{LAND.tiles=new Map(lines(t).map(l=>l.split('\t')));}).catch(e=>{LAND.f=null;throw e;}));
function tile(x,y){
  const key=x+','+y;let t=LAND.tiles.get(key);if(typeof t!=='string') return t;
  if(t==='*'){const fill=new Path2D();fill.rect(x-.01,merc(y+10.01),10.02,merc(y-.01)-merc(y+10.01));t={fill,coast:new Path2D()};}
  else t=trace(t.split(' '),500,x,y,[x-.01,x+10.01,y-.01,y+10.01]);
  LAND.tiles.set(key,t);return t;
}
const MAPS=new Set();
try{matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>setTimeout(()=>MAPS.forEach(m=>m.paint()),60));}catch(e){}
const near=x=>((x+180)%360+360)%360-180; /* the short way round */
const wide=()=>matchMedia('(min-width:861px)').matches; /* the map beside the list, not above it */
/* a mixed colour reads back as color(srgb r g b): written out plainly, which every canvas takes */
const ink=c=>{const v=/^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)/.exec(c);return v?'rgb('+v.slice(1,4).map(x=>Math.round(Math.max(0,Math.min(1,+x))*255)).join(',')+')':c;};
/* small: the picture on the page, with a light for each city; otherwise a map to move and zoom, with a photo for each city */
function makeMap(small,tap){
  const cv=h('canvas',{'aria-hidden':'true'}),pins=h('div',{class:'tm-pins'}),msg=h('div',{class:'tm-msg',role:'status'},'地图加载中…'),ctx=cv.getContext('2d');
  const box=h('div',{class:'tm'+(small?' small':''),role:small?null:'group','aria-label':small?null:'足迹地图'},cv,pins,msg);
  const m={box,W:0,H:0,d:1,cx:0,cy:0,k:0,list:[],on:'',own:false,moved:false,raf:0,els:new Map()};
  const pad=()=>small?{x:34,t:28,b:82}:{x:Math.max(60,m.W*.14),t:Math.max(48,m.H*.14),b:Math.max(58,m.H*.14)};
  const kMin=()=>Math.max(m.W/360,m.H/(SOUTH-NORTH));
  function clamp(v){
    const k=Math.max(kMin(),Math.min(DEEP,v.k)),half=m.H/2/k;
    return {k,cx:near(v.cx),cy:Math.max(NORTH+half,Math.min(SOUTH-half,v.cy))};
  }
  /* the view that shows all of these: the empty side of the globe is left out, so 福州 and 温哥华 sit across the Pacific */
  function around(list,most){
    const pts=list.filter(c=>c.x!=null);if(!pts.length) return clamp({cx:150,cy:merc(25),k:0});
    const lon=pts.map(c=>near(c.x)).sort((a,b)=>a-b);let gap=-1,from=lon[0];
    lon.forEach((v,i)=>{const g=(i+1<lon.length?lon[i+1]:lon[0]+360)-v;if(g>gap){gap=g;from=lon[(i+1)%lon.length];}});
    const p=pad(),xs=pts.map(c=>{const x=near(c.x);return x<from-1e-9?x+360:x;}),ys=pts.map(c=>merc(c.lat)),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
    const k=Math.max(kMin(),Math.min(most,(m.W-2*p.x)/Math.max(1e-6,x1-x0),(m.H-p.t-p.b)/Math.max(1e-6,y1-y0)));
    return clamp({k,cx:(x0+x1)/2,cy:(y0+y1)/2+(p.b-p.t)/2/k});
  }
  const all=()=>around(m.list,small?16:40);
  /* close enough to tell the nearest two of them apart, and no closer: some coast around them says where it is */
  const split=list=>{let d=9;list.forEach((a,i)=>list.slice(i+1).forEach(b=>{d=Math.min(d,Math.hypot(near(a.x-b.x),merc(a.lat)-merc(b.lat)));}));return around(list,Math.min(DEEP,Math.max(m.k*1.6,130/Math.max(1e-6,d))));};
  const xy=c=>[m.W/2+near(c.x-m.cx)*m.k,m.H/2+(merc(c.lat)-m.cy)*m.k];
  function size(){
    const W=box.clientWidth,H=box.clientHeight,d=Math.min(3,window.devicePixelRatio||1);if(!W||!H) return false;
    if(W!==m.W||H!==m.H||d!==m.d){m.W=W;m.H=H;m.d=d;cv.width=Math.round(W*d);cv.height=Math.round(H*d);}
    return true;
  }
  m.paint=()=>{
    if(!box.isConnected){MAPS.delete(m);return;}
    if(!m.k||!m.W) return;
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cv.width,cv.height);
    const css=getComputedStyle(cv),x0=m.cx-m.W/2/m.k,x1=m.cx+m.W/2/m.k,y0=m.cy-m.H/2/m.k,y1=m.cy+m.H/2/m.k;
    ctx.fillStyle=ink(css.color);ctx.strokeStyle=ink(css.outlineColor);ctx.lineJoin='round';ctx.lineWidth=.7/m.k;
    if(m.k>=FINE&&!LAND.tiles) loadFine().then(()=>m.paint()).catch(e=>console.error(e)); /* until it is here, or if it never comes, the plain coast */
    if(LAND.world) for(let off=Math.floor((x0+180)/360)*360;off-180<x1;off+=360){
      ctx.setTransform(m.d*m.k,0,0,m.d*m.k,m.d*(m.W/2+(off-m.cx)*m.k),m.d*(m.H/2-m.cy*m.k));
      const parts=[];
      if(m.k>=FINE&&LAND.tiles){
        for(let x=Math.max(-180,Math.floor((x0-off)/10)*10);x<Math.min(180,x1-off);x+=10) for(let y=-60;y<70;y+=10)
          if(merc(y+10)<y1&&merc(y)>y0){const t=tile(x,y);if(t) parts.push(t);}
      }
      if(!parts.length) parts.push(LAND.world);
      parts.forEach(p=>ctx.fill(p.fill));parts.forEach(p=>ctx.stroke(p.coast));
    }
    if(small) lights(css);else{place();m.back.hidden=!m.own;}
  };
  function lights(css){
    ctx.setTransform(m.d,0,0,m.d,0,0);const lit=[],dot=(p,r,a,col)=>{ctx.globalAlpha=a;ctx.fillStyle=col;ctx.beginPath();ctx.arc(p[0],p[1],r,0,7);ctx.fill();};
    m.list.forEach(c=>{if(c.x!=null){const p=xy(c);if(!lit.some(q=>Math.hypot(q[0]-p[0],q[1]-p[1])<5)) lit.push(p);}}); /* neighbours share one light */
    const col=ink(css.borderTopColor);
    lit.forEach(p=>[17,13,9.5,6.5].forEach(r=>dot(p,r,.15,col)));
    lit.forEach(p=>{dot(p,4,1,col);dot(p,1.7,1,'#fff');});
  }
  /* cities that would cover each other share the photo of the one with the most photos; a tap goes closer */
  function place(){
    const heads=[];
    m.list.filter(c=>c.x!=null).sort((a,b)=>(b.id===m.on)-(a.id===m.on)||b.photos.length-a.photos.length||b.days.size-a.days.size).forEach(c=>{
      const [x,y]=xy(c),hit=heads.find(q=>Math.hypot(q.x-x,q.y-y)<50);
      if(hit) hit.with.push(c);else heads.push({c,x,y,with:[c]});
    });
    const seen=new Set();
    heads.forEach(q=>{
      const el=m.els.get(q.c.id),n=q.with.length;seen.add(q.c.id);el.hidden=false;el._with=q.with;
      el.style.transform='translate('+q.x.toFixed(1)+'px,'+q.y.toFixed(1)+'px)';
      el.lastChild.hidden=n<2;el.lastChild.textContent='+'+(n-1);
      el.setAttribute('aria-label',n>1?q.c.name+'等 '+n+' 个城市，放大看':q.c.name+'，'+about(q.c));
    });
    m.els.forEach((el,id)=>{if(!seen.has(id)) el.hidden=true;});
  }
  function pin(c){
    const p=cover(c),src=p?thumbUrl(p.assetId):'';
    return h('button',{type:'button',class:'tm-pin'+(c.home?' home':'')+(c.id===m.on?' on':''),'data-c':c.id,onclick:e=>{
        if(m.moved) return;const list=e.currentTarget._with||[c];
        if(list.length>1&&m.k<DEEP*.99){m.own=true;fly(split(list));}else tap(c.id);}},
      h('i',{},src?h('img',{src,alt:'',draggable:'false'}):String(c.name||'').slice(0,1)),h('b',{},c.name),h('u',{hidden:true}));
  }
  function stop(){cancelAnimationFrame(m.raf);m.raf=0;}
  function fly(to){
    stop();const a={cx:m.cx,cy:m.cy,k:m.k},dx=near(to.cx-a.cx),dy=to.cy-a.cy,t0=performance.now(),ms=REDUCE||!a.k?0:620;
    const set=u=>{
      const k=a.k*Math.pow(to.k/a.k,u),even=Math.abs(1/a.k-1/to.k)<1e-9,w=even?u:(1/a.k-1/k)/(1/a.k-1/to.k); /* the goal glides straight to the middle while the scale changes */
      Object.assign(m,u>=1?to:clamp({k,cx:a.cx+dx*w,cy:a.cy+dy*w}));m.paint();
    };
    if(!ms){Object.assign(m,to);m.paint();return;}
    (function f(t){const u=Math.min(1,Math.max(0,(t-t0)/ms)),e=u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2;set(e);if(u<1) m.raf=requestAnimationFrame(f);else m.raf=0;})(t0);
  }
  /* what to show: the list of cities, and which one is open (the map goes to it) */
  m.show=(list,on,still)=>{
    const was=m.on;m.on=on||'';m.list=list;
    if(!small){m.els.clear();pins.replaceChildren(...list.filter(c=>c.x!=null).map(c=>{const el=pin(c);m.els.set(c.id,el);return el;}));}
    if(!size()) return;
    const c=list.find(x=>x.id===m.on&&x.x!=null);
    if(!m.k||still){Object.assign(m,c?around([c],40):all());m.paint();return;}
    if(m.on!==was){m.own=!!c;fly(c?clamp({cx:c.x,cy:merc(c.lat),k:Math.max(m.k,40)}):all());}
    else if(m.own) m.paint();else{Object.assign(m,all());m.paint();}
  };
  m.reset=()=>{m.own=false;fly(all());};
  const zoomAt=(p,f,glide)=>{
    const k=Math.max(kMin(),Math.min(DEEP,m.k*f)),wx=m.cx+(p[0]-m.W/2)/m.k,wy=m.cy+(p[1]-m.H/2)/m.k,to=clamp({k,cx:wx-(p[0]-m.W/2)/k,cy:wy-(p[1]-m.H/2)/k});
    m.own=true;if(glide) fly(to);else{stop();Object.assign(m,to);m.paint();}
  };
  if(!small){
    /* one finger sideways (or the mouse) moves it, two fingers zoom; a finger going up or down scrolls the window as usual */
    const pts=new Map();let g=null;
    const at=e=>{const r=box.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
    const grab=()=>{const a=[...pts.values()];g=a.length?{p:a.length>1?[(a[0][0]+a[1][0])/2,(a[0][1]+a[1][1])/2]:a[0],d:a.length>1?Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1]):0,cx:m.cx,cy:m.cy,k:m.k}:null;};
    box.addEventListener('pointerdown',e=>{
      if(e.isPrimary){pts.clear();m.moved=false;} /* the first finger down: whatever was left from before is over */
      if(e.button||pts.size>1||e.target.closest('.tm-ctl')||(e.pointerType==='touch'&&e.clientX<=20)) return; /* at the left edge a swipe is 返回 */
      stop();pts.set(e.pointerId,at(e));grab();
    });
    box.addEventListener('pointermove',e=>{
      if(!pts.has(e.pointerId)||!g) return;pts.set(e.pointerId,at(e));
      const a=[...pts.values()],p=a.length>1?[(a[0][0]+a[1][0])/2,(a[0][1]+a[1][1])/2]:a[0];
      if(!m.moved&&a.length<2){const dx=Math.abs(p[0]-g.p[0]),dy=Math.abs(p[1]-g.p[1]);if(Math.hypot(dx,dy)<7||(e.pointerType==='touch'&&dy>dx&&!wide())) return;} /* up or down: that is the window scrolling */
      if(!m.moved){m.moved=true;try{box.setPointerCapture(e.pointerId);}catch(x){}}
      const k=a.length>1&&g.d>8?Math.max(kMin(),Math.min(DEEP,g.k*Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1])/g.d)):g.k;
      m.own=true;Object.assign(m,clamp({k,cx:g.cx+(g.p[0]-m.W/2)/g.k-(p[0]-m.W/2)/k,cy:g.cy+(g.p[1]-m.H/2)/g.k-(p[1]-m.H/2)/k}));m.paint();
    });
    const end=e=>{if(pts.delete(e.pointerId)) grab();};
    box.addEventListener('pointerup',end);box.addEventListener('pointercancel',end);
    box.addEventListener('click',e=>{if(m.moved){e.stopPropagation();e.preventDefault();m.moved=false;}},true); /* the end of a drag is not a tap */
    box.addEventListener('touchmove',e=>{if(e.touches.length>1||m.moved) e.preventDefault();},{passive:false});
    box.addEventListener('wheel',e=>{if(!e.ctrlKey&&!wide()) return;e.preventDefault();zoomAt(at(e),Math.exp(-Math.max(-60,Math.min(60,e.deltaY))*(e.ctrlKey?.012:.004)));},{passive:false});
    box.addEventListener('dblclick',e=>{if(!e.target.closest('button')) zoomAt(at(e),2.2,true);});
    const b=(t,label,f)=>h('button',{type:'button','aria-label':label,onclick:f},t);
    m.back=b('全部','看全部城市',()=>m.reset());
    box.append(h('div',{class:'tm-ctl'},m.back,b('＋','放大',()=>zoomAt([m.W/2,m.H/2],2,true)),b('－','缩小',()=>zoomAt([m.W/2,m.H/2],.5,true))));
  }
  const ready=()=>{loadWorld().then(()=>{msg.hidden=true;m.paint();}).catch(e=>{console.error(e);msg.hidden=false;
    msg.replaceChildren(small?'地图没加载上':'地图没加载上，下面的列表照样能看。',small?'':h('button',{type:'button',class:'edit-link',onclick:()=>{msg.textContent='地图加载中…';ready();}},'再试一次'));});};
  m.start=()=>{MAPS.forEach(x=>{if(!x.box.isConnected) MAPS.delete(x);});MAPS.add(m);if(LAND.world) msg.hidden=true;ready();};
  if(window.ResizeObserver) new ResizeObserver(()=>{if(!box.isConnected) return;const had=m.W;if(!size()) return;
    if(!had||!m.k) m.show(m.list,m.on,true);else if(m.own){Object.assign(m,clamp(m));m.paint();}else{Object.assign(m,all());m.paint();}}).observe(box);
  return m;
}

/* ---------- on the page (小角落) ---------- */
let seen=null;
function card(){
  start();
  const head=(...x)=>h('div',{class:'block-h rv'},h('h2',{},'旅行足迹'),...x);
  if(P.failed||S.dbState==='none') return [head(),h('div',{class:'empty rv tr-gap'},'足迹没读到，检查一下网络。连上以后会自己回来。')];
  if(!P.loaded||!S.loaded.items||!S.loaded.photos) return [head(),h('div',{class:'tr-card wait','aria-label':'足迹加载中'})];
  const m=model();
  if(!m.places.length) return [head(),h('div',{class:'empty rv tr-gap'},'记回忆的时候写上地点，这里就会长出一张足迹图。')];
  if(!m.cities.length) return [head(),h('div',{class:'empty rv tr-gap'},'你们记过 '+m.places.length+' 个地点。告诉它们各在哪个城市，就能看到足迹图。',h('div',{},h('button',{class:'btn primary',type:'button',onclick:()=>{open();sortStart();}},'开始')))];
  const map=makeMap(true),last=m.cities.find(c=>!c.home&&c.last);
  const el=h('button',{type:'button',class:'tr-card rv',onclick:()=>open(),'aria-label':'打开足迹图，'+sum(m)},map.box,
    h('span',{class:'tr-cap'},h('span',{},h('b',{},sum(m)),h('small',{},m.loose.length?m.loose.length+' 个新地点还没归到城市':last?'最近去的：'+last.name+' · '+(+last.last.slice(0,4))+' 年 '+(+last.last.slice(5,7))+' 月':'')),h('u',{'aria-hidden':'true'},'看地图 ›')));
  map.show(m.cities);
  /* the coast is fetched when this comes near the screen, not before */
  const go=()=>{map.start();};
  if(LAND.world||!('IntersectionObserver' in window)) requestAnimationFrame(go);
  else{seen=seen||new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){seen.unobserve(e.target);e.target._go();}}),{rootMargin:'200px'});el._go=go;seen.observe(el);}
  return [head(),el];
}

/* ---------- the window ---------- */
function make(){
  if(D.dlg) return;
  D.head=h('div',{class:'tr-head'});D.body=h('div',{class:'tr-body'});D.map=makeMap(false,id=>go({kind:'city',id}));
  D.dlg=h('dialog',{id:'tripDlg','aria-label':'旅行足迹'},h('div',{class:'dlg trip',tabindex:'-1',autofocus:true},D.head,D.map.box,D.body,
    h('button',{class:'mem-x',type:'button','aria-label':'关闭',onclick:()=>{if(!unsaved()) D.dlg.close();}},'×')));
  document.body.append(D.dlg);
  D.dlg.addEventListener('pointerdown',e=>{if(e.target===D.dlg&&!unsaved()) D.dlg.close();});
  D.dlg.addEventListener('cancel',e=>{if(e.target!==D.dlg) return;e.preventDefault();back();}); /* Esc and the back gesture take one step */
}
function open(){
  start();make();D.view={kind:'list'};
  if(!D.dlg.open){D.dlg.showModal();D.map.own=false;D.map.k=0;D.map.start();}
  draw();
}
function close(){[PK.dlg,D.dlg].forEach(d=>{if(d&&d.open){d.close();bkClosed(d.id);}});} /* the page changes underneath */
const scr=v=>{const w=D.dlg.firstChild;if(v) [w.scrollTop,D.body.scrollTop]=v;return [w.scrollTop,D.body.scrollTop];}; /* the window scrolls on a phone, the right half of it on a computer */
function go(view){if(D.view.kind==='list') D.at=scr();D.view=view;draw();scr(view.kind==='list'?D.at:[0,0]);}
function back(){if(D.view.kind==='list') D.dlg.close();else if(!unsaved()) go({kind:'list'});}
function refresh(){ /* something changed, here or on the other phone; not while a name is being typed */
  if(!D.dlg||!D.dlg.open||D.dlg.querySelector('.tr-rename :focus')) return;
  const at=scr();draw();scr(at);
}
function draw(){
  const m=model(),v=D.view,c=v.kind==='city'&&m.cities.find(x=>x.id===v.id);
  if(v.kind==='city'&&!c) D.view={kind:'list'};
  D.dlg.firstChild.classList.toggle('sorting',D.view.kind==='sort');
  if(D.view.kind==='sort'){drawSort(m);return;}
  if(c) drawCity(c);else drawList(m);
  D.map.show(m.cities,c?c.id:'');
}
const backBtn=()=>h('button',{type:'button',class:'btn small tr-back',onclick:back},'‹ 返回');
const pic=c=>{const p=cover(c),src=p?thumbUrl(p.assetId):'';return src?h('img',{src,alt:'',loading:'lazy'}):h('i',{class:'tr-init'},String(c.name||'').slice(0,1));};
function drawList(m){
  D.head.replaceChildren(h('h3',{},'旅行足迹'),m.cities.length?h('p',{class:'muted'},sum(m)):'');
  const box=[];
  if(!m.places.length) box.push(h('p',{class:'muted'},'还没有写过地点。记回忆的时候写上，这里就会有。'));
  else if(m.loose.length) box.push(h('div',{class:'tr-tip'},h('span',{},(m.cities.length?m.loose.length+' 个新地点':'你们记过 '+m.loose.length+' 个地点，')+'还没归到城市'),h('button',{type:'button',class:'btn small primary',onclick:sortStart},'归一下')));
  const top=homeGuess(m);
  if(top) box.push(h('div',{class:'tr-tip'},h('span',{},'你们住在'+top.name+'吗？住的地方不算「去过几次」。'),
    h('button',{type:'button',class:'btn small primary',onclick:()=>setHome(top.id,true)},'住这里'),h('button',{type:'button',class:'btn small',onclick:()=>write(d=>({...d,asked:true}),'')},'不是')));
  box.push(h('div',{class:'tr-list'},m.cities.map(c=>h('button',{type:'button',class:'tk-row','data-c':c.id,onclick:()=>go({kind:'city',id:c.id})},pic(c),h('span',{},h('b',{},c.name),h('small',{},about(c))),h('u',{},'›')))));
  if(m.cities.length) box.push(h('p',{class:'muted tr-foot'},'相隔不超过 '+GAP+' 天的记录算同一次。',h('button',{type:'button',class:'edit-link',onclick:sortStart},'整理地点'),h('br'),'海岸线来自 Natural Earth，城市来自 GeoNames'));
  D.body.replaceChildren(...box);
}
/* asked once: a city that comes up again and again through the year, far more often than any other, is probably where they live */
function homeGuess(m){
  if(P.raw.asked||m.cities.length<2||m.cities.some(c=>c.home)) return null;
  const [a,b]=[...m.cities].sort((x,y)=>y.stays.length-x.stays.length);return a.stays.length>=4&&a.stays.length>=b.stays.length*1.5?a:null;
}
function setHome(id,on){return write(d=>{if(!d.cities[id]) return undefined;d.cities[id]={...d.cities[id],home:on};d.asked=true;return d;},'');}
/* one row for a memory; entries of one 合集 that fall in the same stay share a row */
function rowsOf(list){
  const by=new Map();
  list.forEach(({it})=>{const up=parentOf(it),key=up?up.id:it.id;if(!by.has(key)) by.set(key,{up,its:[]});by.get(key).its.push(it);});
  return [...by.values()].map(({up,its})=>{
    const it=up&&its.length>1?up:its[0],ps=S.photos.filter(p=>(p.itemIds||[]).some(id=>its.some(x=>x.id===id))),p=front(its[0],ps)[0],said=[it.note,it.note2].filter(Boolean)[0];
    return h('button',{type:'button',class:'tk-row','data-item':it.id,onclick:()=>openMemory(it.id)},p?h('img',{src:thumbUrl(p.assetId),alt:'',loading:'lazy'}):h('i',{class:'tk-dot',style:'--sc:'+catColor(it.category)}),
      h('span',{},h('b',{},it.title||'（未命名）'),h('small',{},up&&its.length>1?its.length+' 条：'+its.map(x=>x.title).join('、'):said||it.category)),h('u',{},'›'));
  });
}
const strip=(ps,key)=>{
  if(!ps.length) return '';const all=OPEN.has(key),few=all||ps.length<=8?ps:ps.slice(0,7);
  return h('div',{class:'tr-photos'},few.map(p=>h('button',{type:'button','aria-label':p.caption||'看照片',onclick:()=>openLB(p.id,ps)},h('img',{src:thumbUrl(p.assetId),alt:'',loading:'lazy'}))),
    few.length<ps.length?h('button',{type:'button',class:'tr-more',onclick:()=>{OPEN.add(key);refresh();}},'还有 '+(ps.length-few.length)+' 张'):null);
};
const OPEN=new Set();
function drawCity(c){
  const name=h('h3',{},c.name),items=[...c.items.values()],byDay=l=>l.sort((a,b)=>String([...a.days].sort()[0]||'').localeCompare(String([...b.days].sort()[0]||'')));
  const rename=()=>{
    const inp=h('input',{maxlength:'20',value:c.name,'aria-label':'城市叫什么'}),ok=async()=>{const t=inp.value.trim();if(!t){toast('写个名字');return;}
      if(t===c.name){draw();return;}document.activeElement.blur();if(await write(d=>{if(!d.cities[c.id]) return undefined;d.cities[c.id]={...d.cities[c.id],name:t};return d;},'改好了')) refresh();};
    inp.addEventListener('keydown',e=>{if(enterKey(e)) ok();});
    name.replaceWith(h('div',{class:'tr-rename'},inp,h('button',{type:'button',class:'btn small primary',onclick:ok},'好')));inp.focus();inp.select();
  };
  const live=h('input',{type:'checkbox'});live.checked=!!c.home;live.onchange=async()=>{if(!await setHome(c.id,live.checked)) draw();};
  D.head.replaceChildren(backBtn(),name,h('p',{class:'muted'},[c.en,landName(c.cc),c.home?'':c.stays.length?'去过 '+c.stays.length+' 次':''].filter(Boolean).join(' · ')),
    h('div',{class:'tr-act'},h('label',{},live,'我们住在这里'),h('button',{type:'button',class:'edit-link',onclick:rename},'改名')));
  const parts=[];
  if(c.lat==null) parts.push(h('div',{class:'tr-tip'},h('span',{},'地图上还没有它的位置'),h('button',{type:'button',class:'btn small primary',onclick:()=>pickCity('「'+c.name+'」在哪个城市附近？',{near:true},r=>write(d=>{if(!d.cities[c.id]) return undefined;d.cities[c.id]={...d.cities[c.id],lat:r.lat,lng:r.lng,cc:d.cities[c.id].cc||r.cc};return d;},'标好了'))},'标一下')));
  const part=(title,sub,list,ps,key)=>{
    const rows=rowsOf(byDay(list)),few=OPEN.has(key+'r')||rows.length<=12?rows:rows.slice(0,10);
    return h('div',{class:'tr-stay'},h('div',{class:'tr-stay-h'},h('b',{},title),sub?h('span',{},sub):null),h('div',{class:'tr-list'},few),
      few.length<rows.length?h('button',{type:'button',class:'edit-link',onclick:()=>{OPEN.add(key+'r');refresh();}},'还有 '+(rows.length-few.length)+' 条'):null,strip(ps,key));
  };
  if(c.home){ /* by year, newest first */
    [...new Set([...c.days].map(d=>d.slice(0,4)))].sort().reverse().forEach(y=>parts.push(part(y+' 年','',items.filter(x=>[...x.days].some(d=>d.startsWith(y))),c.photos.filter(p=>String(p.date||'').startsWith(y)),c.id+y)));
  }else [...c.stays].map((s,i)=>[s,i]).reverse().forEach(([s,i])=>{const inside=d=>d>=s.from&&d<=s.to;
    parts.push(part('第 '+(i+1)+' 次',span(s),items.filter(x=>[...x.days].some(inside)),c.photos.filter(p=>inside(String(p.date||''))),c.id+s.from));});
  const none=items.filter(x=>!x.days.size),bare=c.photos.filter(p=>!p.date);
  if(none.length||bare.length) parts.push(part('没写日期','',none,bare,c.id+'?'));
  const names=model().places.filter(p=>P.raw.of[p.k]===c.id).map(p=>p.name).filter(Boolean);
  parts.push(h('p',{class:'muted tr-foot'},'算在这里的地点：'+names.join('、')+'。',h('button',{type:'button',class:'edit-link',onclick:sortStart},'整理地点')));
  D.body.replaceChildren(...parts);
}

/* ---------- which place is in which city ---------- */
/* a form like the others: nothing is stored until 保存 */
const ED={of:{},cities:{},sel:new Set(),busy:'',said:'',google:false,ask:0,run:0};
const ANS=new Map(); /* what Google said this time round: place -> city, or null when it is outside any town. Kept while the page is open, so nothing is asked twice */
const moved=()=>model().places.filter(p=>(ED.of[p.k]||'')!==(P.raw.of[p.k]||''));
function sortStart(){Object.assign(ED,{of:{...P.raw.of},cities:JSON.parse(JSON.stringify(P.raw.cities)),sel:new Set(),busy:'',said:'',google:false,ask:0,run:ED.run+1});go({kind:'sort'});}
function unsaved(){ /* true: stay here. The second try within three seconds leaves without saving */
  if(D.view.kind!=='sort'||!moved().length||Date.now()-ED.ask<3000) return false;
  ED.ask=Date.now();toast('还没保存。再点一次就不要了');return true;
}
function drawSort(m){
  const by=new Map();m.places.forEach(p=>{const c=ED.cities[ED.of[p.k]]?ED.of[p.k]:'';if(!by.has(c)) by.set(c,[]);by.get(c).push(p);});
  const loose=by.get('')||[],known=loose.filter(p=>p.id&&ANS.get(p.k)!==null),fresh=known.filter(p=>!ANS.has(p.k)).length,keys=[...by.keys()].filter(Boolean).sort((a,b)=>by.get(b).length-by.get(a).length);
  D.head.replaceChildren(backBtn(),h('h3',{},'整理地点'),h('p',{class:'muted'},'每个地点在哪个城市。点选地点，再选城市；可以一次选好几个。'));
  const parts=[];
  if(ED.busy) parts.push(h('div',{class:'tr-tip'},h('span',{role:'status'},ED.busy)));
  else if(known.length&&gmKey()) parts.push(h('div',{class:'tr-ask'},h('button',{type:'button',class:'btn primary',onclick:ask},fresh?'帮我查这 '+fresh+' 个地点在哪个城市':'填上刚才查到的 '+known.length+' 个'),
    fresh?h('p',{class:'muted'},'只把地点编号发给 Google，一个查一次，查过的不再查。这次用 '+fresh+' 次，每月前 1 万次免费（2026 年底的价目）。照片、文字和日期都不会发。'):null));
  if(ED.said) parts.push(h('div',{class:'tr-tip'},h('span',{role:'status'},ED.said),ED.google?h('span',{class:'gm-attr',translate:'no'},'Google Maps'):null));
  const chip=p=>h('button',{type:'button',class:'chip tr-pl'+(ED.sel.has(p.k)?' on':''),'aria-pressed':String(ED.sel.has(p.k)),onclick:()=>{if(!ED.sel.delete(p.k)) ED.sel.add(p.k);draw();}},p.name||'（没有名字）');
  const sec=(title,sub,list)=>{const every=list.every(p=>ED.sel.has(p.k));
    return h('div',{class:'tr-sec'},h('div',{class:'tr-stay-h'},h('b',{},title),h('span',{},sub),list.length>1?h('button',{type:'button',class:'edit-link',onclick:()=>{list.forEach(p=>every?ED.sel.delete(p.k):ED.sel.add(p.k));draw();}},every?'都不选':'全选'):null),h('div',{class:'chips'},list.map(chip)));};
  if(loose.length) parts.push(sec('还没归到城市',loose.length+' 个',loose));
  keys.forEach(k=>{const c=ED.cities[k],l=by.get(k);parts.push(sec(c.name,[c.en,landName(c.cc),l.length+' 个地点',c.lat==null?'地图上先不标':''].filter(Boolean).join(' · '),l));});
  const n=ED.sel.size,at=scr();
  D.body.replaceChildren(...parts,h('div',{class:'dlg-actions'},n?h('span',{class:'muted'},'选了 '+n+' 个'):null,h('span',{class:'grow'}),
    n?h('button',{type:'button',class:'btn',onclick:()=>{ED.sel.clear();draw();}},'不选了'):h('button',{type:'button',class:'btn',onclick:back},'取消'),
    n?h('button',{type:'button',class:'btn primary',onclick:()=>pickCity(n>1?'这 '+n+' 个地点在哪个城市？':'「'+(m.places.find(p=>ED.sel.has(p.k))||{}).name+'」在哪个城市？',{have:keys.map(k=>({...ED.cities[k],id:k}))},put)},'选城市')
     :h('button',{type:'button',class:'btn primary',id:'tr-save',disabled:!moved().length||!!ED.busy,onclick:save},'保存')));
  scr(at);
}
function put(c){const {id,...rest}=c;if(!ED.cities[id]) ED.cities[id]=rest;ED.sel.forEach(k=>{ED.of[k]=id;});ED.sel.clear();draw();}
async function save(){
  const now=moved(),btn=D.body.querySelector('#tr-save');if(!now.length||btn.disabled) return;btn.disabled=true;
  const want=Object.fromEntries(now.map(p=>[p.k,ED.of[p.k]||'']));
  const ok=await write(d=>{
    for(const k in want) if(want[k]) d.of[k]=want[k];else delete d.of[k];
    const used=new Set(Object.values(d.of));
    used.forEach(id=>{if(!d.cities[id]&&ED.cities[id]) d.cities[id]=ED.cities[id];});
    Object.keys(d.cities).forEach(id=>{if(!used.has(id)) delete d.cities[id];}); /* a city whose last place moved away */
    return d;
  },'归好了');
  if(ok){if(D.dlg.open&&D.view.kind==='sort') go({kind:'list'});}else btn.disabled=false;
}

/* ---------- asking Google which city a place is in ---------- */
const late=(p,ms,what)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error(what)),ms))]);
async function ask(){
  const turn=++ED.run,list=model().loose.filter(p=>p.id&&!ED.of[p.k]),todo=list.filter(p=>!ANS.has(p.k));let bad=null,n=0,heard=0,cityErr=false;
  const here=()=>turn===ED.run,say=t=>{ED.busy=t;if(D.dlg.open&&D.view.kind==='sort') draw();};
  if(todo.length) say('正在查…');
  try{
    if(todo.length){
      const {Place}=await late(gmLoad(),15000,'maps timeout');
      const one=async p=>{
        let x;try{x=new Place({id:p.id,requestedLanguage:'en'});await late(x.fetchFields({fields:['addressComponents']}),12000,'place timeout');}catch(e){bad=e;return;}
        heard++;try{ANS.set(p.k,await match(where(x.addressComponents||[])));}catch(e){bad=e;cityErr=true;}
      };
      for(let i=0;i<todo.length&&here();i+=4){
        await Promise.all(todo.slice(i,i+4).map(p=>one(p).then(()=>{n++;})));
        if(!heard) break; /* the first four all failed: the rest would too */
        if(here()) say('正在查 '+n+' / '+todo.length);
      }
    }
  }catch(e){bad=e;}
  if(bad) console.error(bad);
  if(!here()) return;
  let found=0;
  list.forEach(p=>{const c=ANS.get(p.k);if(!c||ED.of[p.k]) return;found++;const {id,...rest}=c;if(!ED.cities[id]) ED.cities[id]=rest;ED.of[p.k]=id;});
  ED.google=!!found;
  ED.said=found?'查到 '+found+' 个'+(found<list.length?'，还有 '+(list.length-found)+' 个没查到，可以自己选':'')+'。看看对不对，再点保存。'
    :cityErr?'城市表没加载上，检查一下网络再试。':heard?'Google 没说清它在哪个城市，点选地点，自己选一个。':'Google 没有给出结果，过一会儿再试，或者自己点选地点归类。';
  say('');
}
/* From the parts of an address to the town it is in. Only names of towns are looked up; a district or a province would match some
   town of the same name elsewhere. In a few countries the big cities are provinces of their own, and have no town above their wards. */
function where(parts){
  const get=t=>(parts.find(x=>(x.types||[]).includes(t))||{}).longText||'',cc=(parts.find(x=>(x.types||[]).includes('country'))||{}).shortText||'',a1=get('administrative_area_level_1');
  const town=get('locality')||get('postal_town')||(cc==='IT'?get('administrative_area_level_3'):''),names=[town];
  const state={HK:'Hong Kong',MO:'Macau',SG:'Singapore'}[cc]||(cc==='JP'&&a1==='Tokyo'?a1:'');
  if(state) names.unshift(state);else if(['CN','TW','JP','KR','TH','VN','ID'].includes(cc)) names.push(a1);
  return {cc,a1,town,names:[...new Set(names.filter(Boolean))]};
}
const short=f=>f.replace(/ (city|shi|si|gun|ku|county|district|municipality|township|twp|town|village)$/,'');
const CT={main:null,more:null};
const table=which=>CT[which]||(CT[which]=text('vendor/cities'+(which==='more'?'-more':'')+'.txt').then(t=>{
  const rows=lines(t).map(l=>{const [name,zh,cc,lat,lng,adm]=l.split('\t');return {name,zh:zh?zh.split('|'):[],cc,lat:+lat,lng:+lng,adm:adm||'',f:fold(name)};}),by=new Map();
  rows.forEach(r=>new Set([r.f,short(r.f)]).forEach(f=>{const k=r.cc+'|'+f;if(by.has(k)) by.get(k).push(r);else by.set(k,[r]);}));return {rows,by};
}).catch(e=>{CT[which]=null;throw e;}));
const cityOf=r=>({id:r.cc+'-'+r.f.replace(/ /g,'-')+'-'+r.lat+','+r.lng,name:r.zh[0]||r.name,en:r.zh[0]?r.name:'',cc:r.cc,lat:r.lat,lng:r.lng});
const madeUp=(name,cc,at)=>({id:'x-'+fold(name).replace(/ /g,'-')+(at?'-'+at.lat+','+at.lng:''),name:name.slice(0,20),en:'',cc:cc||'',lat:at?at.lat:null,lng:at?at.lng:null});
async function match(w){
  if(!w.cc||!w.names.length) return null;
  const same=(a,b)=>{a=fold(a);b=fold(b);return !a||!b||a.startsWith(b)||b.startsWith(a);};
  for(const n of w.names){const f=fold(n);
    for(const which of ['main','more']){
      const {by}=await table(which),hit=by.get(w.cc+'|'+f)||by.get(w.cc+'|'+short(f))||[];
      const r=hit.find(x=>same(x.adm,w.a1))||(['US','CA'].includes(w.cc)?null:hit[0]); /* there the list always says which province: a namesake in another one is not it */
      if(r) return cityOf(r);
    }
  }
  return w.town?madeUp(w.town,w.cc):null;
}

/* ---------- choosing a city ---------- */
/* have: cities already in use, one tap away. near: only the position is wanted. done gets {id,name,en,cc,lat,lng} */
const PK={dlg:null,turn:0}; /* turn: answers to an earlier question, or to letters typed since, are dropped */
function pickCity(title,opt,done){
  if(!PK.dlg){
    PK.h=h('h3',{});PK.sub=h('p',{class:'muted'});PK.q=h('input',{id:'city-q',maxlength:'40',autocomplete:'off',placeholder:'搜城市，中文英文都行','aria-label':'搜城市'});PK.have=h('div',{class:'chips'});PK.list=h('div',{class:'tr-found',role:'status'});PK.skip=h('button',{type:'button',class:'btn'},'先不标');
    PK.dlg=h('dialog',{id:'cityDlg','aria-label':'选城市'},h('div',{class:'dlg',tabindex:'-1',autofocus:true},PK.h,PK.sub,PK.q,PK.have,PK.list,h('div',{class:'dlg-actions'},h('span',{class:'grow'}),PK.skip,h('button',{type:'button',class:'btn',onclick:()=>PK.dlg.close()},'取消'))));
    document.body.append(PK.dlg);PK.dlg.addEventListener('pointerdown',e=>{if(e.target===PK.dlg) PK.dlg.close();});
    let t=0,ime=false;const soon=()=>{clearTimeout(t);t=setTimeout(()=>PK.find(),180);};
    PK.q.addEventListener('input',()=>{if(!ime) soon();});PK.q.addEventListener('compositionstart',()=>{ime=true;});PK.q.addEventListener('compositionend',()=>{ime=false;soon();});
    PK.q.addEventListener('keydown',e=>{if(enterKey(e)){e.preventDefault();clearTimeout(t);PK.find();}});
  }
  const end=c=>{PK.dlg.close();done(c);};
  PK.h.textContent=title;PK.sub.textContent=opt.near?'只用来在地图上标位置。':'';PK.sub.hidden=!opt.near;PK.skip.hidden=!opt.skip;PK.skip.onclick=()=>end(opt.skip);
  const offer=on=>{PK.have.hidden=!on||!(opt.have&&opt.have.length);};offer(true);PK.have.replaceChildren(...(opt.have||[]).map(c=>h('button',{type:'button',class:'chip',onclick:()=>end(c)},c.name)));
  PK.q.value='';PK.list.replaceChildren();PK.turn++;
  const show=(q,rows,settled)=>PK.list.replaceChildren(...rows.map(r=>h('button',{type:'button',class:'geo-opt',onclick:()=>end(cityOf(r))},h('b',{},(r.zh[0]?r.zh[0]+' ':'')+r.name),h('small',{},[landName(r.cc),r.adm].filter(Boolean).join(' · ')))),
    ...(!settled?[h('p',{class:'muted'},'再翻翻小一点的地方…')]:opt.near?rows.length?[]:[h('p',{class:'muted'},'没找到，换个写法试试。')]
      :[h('button',{type:'button',class:'geo-opt own',onclick:()=>pickCity('「'+q+'」在哪个城市附近？',{near:true,skip:madeUp(q)},r=>done(r.id.startsWith('x-')?r:madeUp(q,r.cc,r)))},h('b',{},'就叫「'+q+'」'),h('small',{},rows.length?'上面都不是的话，用自己的叫法':'没找到这个城市，也可以用自己的叫法'))]));
  PK.find=async()=>{
    const q=PK.q.value.trim(),mine=++PK.turn;offer(!q);if(!q){PK.list.replaceChildren();return;}
    try{
      if(!PK.list.childElementCount) PK.list.replaceChildren(h('p',{class:'muted'},'搜索中…'));
      const big=await search(q,['main']);if(mine!==PK.turn) return;
      const enough=big.filter(x=>x[0]<2).length>2;show(q,big.map(x=>x[1]),enough);if(enough) return; /* what is found first can be tapped while the smaller places are looked through */
      const all=await search(q,['main','more']);if(mine===PK.turn) show(q,all.map(x=>x[1]),true);
    }catch(e){console.error(e);if(mine===PK.turn) PK.list.replaceChildren(h('p',{class:'muted'},'城市表没加载上，检查一下网络再试。'));}
  };
  if(!PK.dlg.open) PK.dlg.showModal();
  if(matchMedia('(hover:hover)').matches) PK.q.focus();
}
/* [how well it fits, city], the best first. The tables run from large places to small, and the sort keeps that */
async function search(q,tables){
  const f=fold(q),rank=r=>{let s=9;for(const n of [r.f,...r.zh]) s=Math.min(s,n===f?0:n.startsWith(f)?1:f.length>1&&n.includes(f)?2:9);return s;},hit=[];
  for(const t of tables) hit.push(...(await table(t)).rows.map(r=>[rank(r),r]).filter(x=>x[0]<9));
  return hit.sort((a,b)=>a[0]-b[0]).slice(0,8);
}
return {card,open,close,refresh};
};
