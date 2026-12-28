/* 年度回顾的“放映”：没有倒计时，自己翻页。每一页都能写想法、点表情。
   想法存在 notes 表里（kind:'recap'），app.js 读进来时会和小角落的纸条分开放（S.thoughts）。
   背景音乐是歌单第一首，用 media.js 的 YouTube 播放器；画面必须看得见，且不小于 200×200（YouTube 的规定）。 */
window.Story=function(A){
  const {S,h,$,$$,run,toast,FX,Snd,Pref,T,REDUCE,blobUrl,thumbUrl,itemById,noteRows,whoName,twoStep}=A;
  const root=$('#story'),stage=$('#story-stage'),dock=$('#story-dock');
  const EMOJI=['❤️','😂','🥹','🔥'];
  const PAL=[['#3a2a6b','#12091f','#ffd166'],['#12405a','#07161f','#7fd4ff'],['#6b2a3f','#1f0a12','#ff9db8'],['#1f5a3f','#07160e','#8fd4a6'],['#6b4a1f','#1a1007','#ffcf5c'],['#4a2a6b','#12091f','#d49be0']];
  const ST={open:false,scope:'',year:0,pages:[],i:0,draft:{},who:Pref.get('who',null),all:false,peek:null,busy:false,gen:0};
  const cut=(t,n)=>{t=String(t||'');return t.length>n?t.slice(0,n)+'…':t;};

  /* ---------- 页面 ---------- */
  function frame(k,cls,...inner){
    const p=PAL[k%PAL.length];
    return h('div',{class:'sl '+(cls||''),style:'--g1:'+p[0]+';--g2:'+p[1]+';--g3:'+p[2]},inner);
  }
  const img=(p,cls,style,small)=>h('img',{class:cls,src:(small?thumbUrl:blobUrl)(p.assetId),alt:p.caption||'',style,draggable:'false'});
  const meta=it=>h('div',{class:'st-meta'},it.date?h('span',{},A.fmtDays(it,true)):null,A.placeNames(it).length?h('span',{},'📍 '+A.placeNames(it).join('、')):null);

  function pageOpen(year,month,photos){
    const pick=spread(photos,6);
    return {key:'open',build:()=>frame(0,'sl-open',h('div',{class:'st-float','aria-hidden':'true'},pick.map((p,i)=>img(p,'','--i:'+i+';--r:'+A.rot(p.id)*2+'deg',true))),
      h('div',{class:'sl-in'},h('div',{class:'kick'},'这一年'),h('div',{class:'bigyear',id:'st-year'},year-12),h('h2',{},month==null?'年度回顾':(month+1)+' 月回顾'),
        h('p',{class:'st-tip'},'慢慢看，想停多久都行。每一页下面都可以写想法。'))),
      enter:()=>A.countUp($('#st-year'),year,1600,year-12)};
  }
  function pageNums(items,photos){
    const places=new Set(items.flatMap(A.placeNames)),days=new Set(photos.map(p=>p.date).filter(Boolean));
    const nums=[[photos.length,'张照片'],[days.size,'天按下过快门'],[places.size,'个地方'],[items.filter(i=>A.kindOf(i.category)==='show').length,'部剧和电影'],[A.real(items).filter(i=>!A.kindOf(i.category)).length,'段回忆']].filter(x=>x[0]);
    return {key:'nums',build:()=>frame(1,'',h('div',{class:'sl-in'},h('h2',{},'我们一起攒下了'),
        h('div',{class:'nums'},nums.map(([n,l],i)=>h('div',{style:'--i:'+i},h('b',{'data-n':n},0),h('span',{},l)))))),
      enter:()=>$$('.nums b',stage).forEach(b=>A.countUp(b,+b.dataset.n,1500))};
  }
  /* 一段经历一页：照片点一下换下一张 */
  function pageMemory(id,k,kick,photos){
    return {key:'item:'+id,build:()=>{
      const it=itemById(id);if(!it) return frame(k,'');
      const own=A.photosOf(id),inScope=own.filter(p=>photos.includes(p)),all=inScope.length?inScope:own;
      const first=A.front(it,all).slice(0,A.PICKS),list=[...first,...all.filter(p=>!first.includes(p)).reverse()];
      let n=0;
      const bg=h('div',{class:'st-bg'}),pile=h('button',{type:'button',class:'st-photo','aria-label':'下一张照片'}),cap=h('div',{class:'st-cap'});
      const draw=toss=>{
        const p=list[n],next=list[(n+1)%list.length];
        const old=pile.querySelector('.now');
        bg.replaceChildren(img(p,'','',true));
        if(old&&toss&&!REDUCE){old.classList.remove('now');old.classList.add('gone');setTimeout(()=>old.remove(),520);}else if(old) old.remove();
        $$('.next',pile).forEach(e=>e.remove());
        if(list.length>1) pile.prepend(h('span',{class:'ph next'},img(next)));
        const card=h('span',{class:'ph now'},img(p));if(old&&toss&&!REDUCE) pile.insertBefore(card,old);else pile.append(card);
        cap.replaceChildren(p.caption?h('b',{},p.caption):'',h('span',{},[A.fmtFull(p.date),A.visitsOf(it).length?p.place:''].filter(Boolean).join(' · ')),list.length>1?h('i',{},(n+1)+' / '+list.length+' · 点照片看下一张'):'');
      };
      pile.onclick=()=>{if(list.length<2) return;n=(n+1)%list.length;draw(true);Snd.play('tick');};
      const vis=A.visitsOf(it).filter(v=>v.note);
      const words=h('div',{class:'st-words'},h('div',{class:'kick'},kick),h('h2',{},it.title||'（未命名）'),meta(it),noteRows(it),
        vis.map(v=>h('p',{class:'who-note'},h('b',{},A.fmtDay(v.date)),v.note)));
      const tall=Math.min(...list.map(p=>p.w&&p.h?p.w/p.h:1)); /* as tall as the tallest photo, so the caption stays close */
      pile.style.aspectRatio=String(Math.min(1.5,Math.max(.7,isFinite(tall)?tall:1)));
      if(list.length) draw(false);
      return frame(k,'sl-mem'+(list.length?'':' plain'),list.length?bg:null,h('div',{class:'st-two'},list.length?h('div',{class:'st-left'},pile,cap):null,words));
    }};
  }
  /* 一面墙：海报或照片，点开看大图和你们写的话 */
  function pageWall(key,k,title,sub,list,poster,notes){
    return {key,build:()=>frame(k,'sl-wall',h('div',{class:'sl-in wide'},h('h2',{},title),h('p',{class:'st-sub'},sub),notes?h('div',{class:'st-wall-notes'},notes()):null,
      h('div',{class:'st-wall'+(poster?' posters-wall':'')+(list.length>12?' many':'')},list.map((x,i)=>h('button',{type:'button',style:'--i:'+Math.min(i,24)+';--r:'+A.rot(x.id)/2+'deg','aria-label':x.title+'：放大看',onclick:()=>peek(list,i,poster)},
        x.src?h('img',{src:x.src,alt:'',draggable:'false'}):h('span',{class:'st-noimg'},x.title),poster?null:h('small',{},x.title))))))};
  }
  function pageSongs(it,k){
    return {key:'item:'+it.id,build:()=>{
      const songs=it.songs||[],top=songs[0],M=A.media();
      const row=(s,i)=>h('li',{style:'--i:'+i},h('button',{type:'button',class:'st-song','data-yt':s.yt||'',disabled:!s.yt,onclick:()=>{M.bgm.play(it.id,i);}},
        h('b',{},i+1),s.art?h('img',{src:s.art,alt:''}):h('span',{class:'st-noart'},'♪'),h('span',{},h('strong',{},s.name),h('small',{},s.artist))));
      return frame(k,'sl-songs',h('div',{class:'st-two'},
        h('div',{class:'st-left'},h('div',{class:'st-disc'},top&&top.art?h('img',{src:top.art,alt:''}):null),h('div',{class:'st-cap'},h('b',{},'年度第一：'+(top?top.name:'')),h('span',{},top?top.artist:''))),
        h('div',{class:'st-words'},h('div',{class:'kick'},'这一年的循环播放'),h('h2',{},it.title),noteRows(it),h('ol',{class:'st-songs'},songs.map(row)),h('p',{class:'st-sub'},'点一首就换成它当背景音乐'))));
    },enter:music};
  }
  function pageMosaic(photos){
    return {key:'mosaic',build:()=>{
      const box=h('div',{class:'mosaic'});
      const deal=()=>{const pick=shuffle(photos).slice(0,9);
        box.replaceChildren(...pick.map((p,i)=>h('button',{type:'button',style:'--i:'+i+';--rot:'+A.rot(p.id)+'deg','aria-label':'放大看',onclick:()=>peek(pick.map(photoCard),i,false)},img(p,'','',true))));};
      deal();
      return frame(4,'',h('div',{class:'sl-in'},h('h2',{},'随手翻到的瞬间'),box,h('button',{class:'btn',type:'button',onclick:()=>{deal();Snd.play('pop');}},'再抽 9 张')));
    }};
  }
  function pageEnd(year,month,go){
    return {key:'end',end:true,build:()=>{
      const th=T.THEMES[S.theme],all=thoughts().filter(t=>t.text),seen=new Map(ST.pages.map(p=>[p.key,p.name]));
      return frame(5,'',h('div',{class:'sl-in'},h('div',{class:'kick'},month==null?String(year):year+' 年 '+(month+1)+' 月'),h('h2',{},th.fest&&T.arrived(S.theme,new Date())?th.greet:'谢谢这一年'),
        h('p',{class:'st-sub'},all.length?'这是我们一路写下的 '+all.length+' 句话':'下一年，也一起记下来。'),
        all.length?h('div',{class:'st-all'},all.map((t,i)=>h('div',{class:'st-stick',style:'--i:'+Math.min(i,16)+';--r:'+A.rot(t.id)/2+'deg'},h('p',{},t.text),h('small',{},whoName(t.who==='B'?1:0)+(seen.get(t.page)?' · '+cut(seen.get(t.page),12):''))))):null,
        h('div',{class:'st-endbtns'},h('button',{class:'btn primary big',type:'button',onclick:close},'收下这份回顾'),h('button',{class:'btn',type:'button',onclick:()=>go(0)},'从头再看'))));
    },enter:()=>{Snd.play('ok');FX.confetti(innerWidth/2,innerHeight*.6,110);setTimeout(()=>{if(ST.open) FX.confetti(innerWidth*.25,innerHeight*.7,60);},350);setTimeout(()=>{if(ST.open) FX.confetti(innerWidth*.75,innerHeight*.7,60);},600);}};
  }
  const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
  const spread=(a,n)=>a.length<=n?a:[...Array(n).keys()].map(i=>a[Math.floor(i*a.length/n)]);
  const photoCard=p=>({id:p.id,title:p.caption||p.place||A.fmtFull(p.date),src:blobUrl(p.assetId),body:()=>h('div',{class:'st-meta'},h('span',{},A.fmtFull(p.date)),p.place?h('span',{},'📍 '+p.place):null)});
  function itemCard(it){
    const own=A.front(it,A.photosOf(it.id));
    return {id:it.id,title:it.title||'（未命名）',src:own[0]?blobUrl(own[0].assetId):'',more:own.slice(1).map(p=>blobUrl(p.assetId)),body:()=>[meta(it),...noteRows(it)]};
  }
  function showCard(it){const M=A.media();return {id:it.id,title:it.title||'（未命名）',src:M.posterSrc(it),body:()=>[h('div',{class:'st-meta'},M.subLine(it)?h('span',{},M.subLine(it)):null,M.badge(it)),...noteRows(it),it.overview?h('p',{class:'st-over'},it.overview):null]};}

  const EACH=9; /* more memories than this in one section: the ones with most photos get a page, the rest share a wall */
  function build(year,month,items,photos){
    const pages=[],add=(p,name)=>{p.name=name;pages.push(p);};
    add(pageOpen(year,month,photos),'开头');add(pageNums(items,photos),'数字');
    A.cats().forEach((c,ci)=>{
      const k=ci+2,kind=A.kindOf(c),list=items.filter(i=>i.category===c).sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')));
      if(!list.length) return;
      if(kind==='music'){list.filter(it=>(it.songs||[]).length).slice(0,3).forEach(it=>add(pageSongs(it,k),it.title));return;}
      if(kind==='show'){
        list.sort((a,b)=>(a.order??a.createdAt??0)-(b.order??b.createdAt??0));
        const M=A.media(),n=t=>list.filter(i=>M.typeOf(i)===t).length,done=list.filter(i=>i.status==='done').length;
        const kinds=[[n('tv'),' 部剧'],[n('movie'),' 部电影'],[n('variety'),' 部综艺']].filter(x=>x[0]).map(x=>x[0]+x[1]).join('、');
        add(pageWall('cat:'+c,k,'一起看过的',kinds+(done?'，看完了 '+done+' 部':'')+'。点一张海报看看当时怎么说的',list.map(showCard),true),c);return;
      }
      const groups=list.filter(A.isGroup).sort((a,b)=>A.firstDay(a).localeCompare(A.firstDay(b)));
      const wall=(l,key,title,sub)=>add(pageWall(key,k,title,sub,l.map(itemCard),false),title);
      const inside=new Map(groups.map(g=>[g.id,list.filter(i=>(A.parentOf(i)||{}).id===g.id)]));
      loose(list.filter(i=>!A.isGroup(i)&&!A.parentOf(i)));
      groups.forEach(g=>{ /* a 合集 gets a page of its own */
        const kids=inside.get(g.id),own=A.photosOf(g.id).filter(p=>photos.includes(p)&&!kids.some(i=>(p.itemIds||[]).includes(i.id))),cards=[...kids.map(itemCard),...own.map(photoCard)];
        if(cards.length) add(pageWall('item:'+g.id,k,g.title,c+(kids.length?' · '+kids.length+' 条':'')+'，点一张放大',cards,false,()=>noteRows(itemById(g.id)||g)),g.title);
      });
      function loose(list){
      if(!list.length) return;
      if(A.isFood(c)&&list.length>2){wall(list,'cat:'+c,c,'今年吃过的 '+list.length+' 样，点一张放大');return;}
      const big=list.length<=EACH?list:[...list].sort((a,b)=>A.photosOf(b.id).length-A.photosOf(a.id).length).slice(0,EACH).sort((a,b)=>list.indexOf(a)-list.indexOf(b));
      big.forEach((it,i)=>add(pageMemory(it.id,k,c+(big.length>1?' · '+(i+1)+' / '+big.length:''),photos),it.title));
      const rest=list.filter(it=>!big.includes(it));if(rest.length) wall(rest,'rest:'+c,'还有这些',c+' · '+rest.length+' 条，点一张放大');
      }
    });
    if(photos.length>=4) add(pageMosaic(photos),'瞬间');
    add(pageEnd(year,month,go),'结尾');
    return pages;
  }

  /* ---------- 放大看 ---------- */
  function peek(list,i,poster){
    const x=list[i];ST.peek={list,i,poster};
    let k=0;const srcs=[x.src,...(x.more||[])].filter(Boolean),pic=srcs.length?h('img',{class:poster?'as-poster':'',src:srcs[0],alt:x.title}):null;
    if(pic&&srcs.length>1) pic.onclick=()=>{k=(k+1)%srcs.length;pic.src=srcs[k];};
    const old=$('.st-peek',stage);if(old) old.remove();
    const el=h('div',{class:'st-peek'+(old?' again':''),onclick:e=>{if(e.target===el) unpeek();}},
      h('div',{class:'st-peek-in'},pic,h('div',{class:'st-words'},h('h3',{},x.title),x.body(),srcs.length>1?h('p',{class:'st-sub'},'点照片看下一张，共 '+srcs.length+' 张'):null,
        h('div',{class:'st-peek-nav'},list.length>1?h('button',{type:'button',class:'btn small',onclick:()=>peekStep(-1)},'上一个'):null,list.length>1?h('button',{type:'button',class:'btn small',onclick:()=>peekStep(1)},'下一个'):null,
          h('button',{type:'button',class:'btn small primary',onclick:unpeek},'返回')))));
    stage.append(el);if(!old) Snd.play('pop');
  }
  function peekStep(d){const p=ST.peek;peek(p.list,(p.i+d+p.list.length)%p.list.length,p.poster);}
  function unpeek(){const el=$('.st-peek',stage);ST.peek=null;if(!el) return;el.classList.add('out');setTimeout(()=>el.remove(),REDUCE?0:220);}

  /* ---------- 想法和表情 ---------- */
  const page=()=>ST.pages[ST.i];
  const thoughts=()=>(S.thoughts||[]).filter(t=>t.scope===ST.scope).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
  const here=()=>thoughts().filter(t=>t.page===page().key);
  let thSig='';
  function drawThoughts(force){
    if(!ST.open||!page()) return;
    const mine=here(),said=mine.filter(t=>t.text),sig=JSON.stringify([page().key,ST.all,ST.who,whoName(0),whoName(1),mine]);
    if(!force&&sig===thSig) return;
    const known=new Set($$('[data-th]',root).map(e=>e.dataset.th));thSig=sig;
    const box=$('#story-thoughts');box.classList.toggle('all',ST.all);
    const show=page().end?[]:ST.all?said:said.slice(innerWidth>760?-2:-1);
    box.replaceChildren(...((said.length>show.length||ST.all)&&!page().end?[h('button',{type:'button',class:'st-more',onclick:()=>{ST.all=!ST.all;drawThoughts();if(ST.all) box.scrollTop=box.scrollHeight;}},ST.all?'收起':'看全部 '+said.length+' 句')]:[]),
      ...show.map(t=>{
        const del=h('button',{type:'button',class:'st-del','aria-label':'删掉这句'},'×');
        del.onclick=()=>{ /* asks once more before deleting */
          if(!del.classList.contains('sure')){del.classList.add('sure');del.textContent='删掉？';setTimeout(()=>{if(del.isConnected){del.classList.remove('sure');del.textContent='×';}},2600);return;}
          run(()=>S.db.doc('notes/'+t.id).delete(),'');};
        return h('div',{class:'st-bub'+(t.who==='B'?' b':'')+(known.has(t.id)?' old':''),'data-th':t.id},h('b',{},whoName(t.who==='B'?1:0)),h('span',{},t.text),del);
      }));
    if(!ST.all) root.style.setProperty('--th',show.length?box.offsetHeight+'px':'0px'); /* the page keeps clear of the bubbles */
    $('#story-emoji').replaceChildren(...EMOJI.map(e=>{const l=mine.filter(t=>t.emoji===e),on=l.some(t=>t.who===ST.who);
      return h('button',{type:'button',class:on?'on':'','aria-pressed':String(on),'aria-label':e+(l.length?'，'+l.length+' 个':''),onclick:ev=>react(e,ev.currentTarget)},e,l.length?h('i',{},l.length):null);}));
    $$('#story-who button').forEach(b=>{const k=b.dataset.who;b.textContent=whoName(k==='B'?1:0);b.classList.toggle('on',ST.who===k);b.setAttribute('aria-pressed',String(ST.who===k));});
  }
  function needWho(){
    if(ST.who) return false;
    toast('先点一下你是谁');const w=$('#story-who');w.classList.remove('ask');void w.offsetWidth;w.classList.add('ask');return true;
  }
  const put=data=>run(async()=>{const full={kind:'recap',scope:ST.scope,page:page().key,who:ST.who,createdAt:Date.now(),...data};const {id}=await S.db.collection('notes').add(full);
    if(!S.thoughts.some(t=>t.id===id)) S.thoughts=[...S.thoughts,{id,...full}];},'');
  function fly(e,x,y){
    if(REDUCE||!S.fxOn) return;
    for(let i=0;i<7;i++){const s=h('span',{class:'st-fly','aria-hidden':'true',style:'left:'+x+'px;top:'+y+'px;--dx:'+Math.round(Math.random()*160-80)+'px;--dy:'+-Math.round(180+Math.random()*260)+'px;--s:'+(0.8+Math.random()).toFixed(2)+';animation-delay:'+i*45+'ms'},e);
      root.append(s);setTimeout(()=>s.remove(),1700);}
  }
  async function react(e,btn){
    if(needWho()||ST.busy||!S.db) return;ST.busy=true;
    const r=btn.getBoundingClientRect(),had=here().find(t=>t.emoji===e&&t.who===ST.who);
    if(!had) fly(e,r.left+r.width/2,r.top);
    try{
      if(had){if(await run(()=>S.db.doc('notes/'+had.id).delete(),'')) S.thoughts=S.thoughts.filter(t=>t.id!==had.id);}
      else await put({emoji:e});
    }finally{ST.busy=false;drawThoughts();}
  }
  const inp=$('#story-in');
  async function say(){
    const text=inp.value.trim();if(!text||ST.busy) return;
    if(needWho()) return;
    if(!S.db){toast('现在还没连上云端');return;}
    ST.busy=true;const key=page().key;
    try{if(await put({text})){delete ST.draft[key];if(page().key===key) inp.value='';grow();Snd.play('pop');if(page().end) paint(0);}}
    finally{ST.busy=false;drawThoughts();}
  }
  function grow(){dock.classList.toggle('typing',!!inp.value.trim());}
  inp.addEventListener('input',()=>{ST.draft[page().key]=inp.value;grow();});
  inp.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();say();}});
  $('#story-send').onclick=say;
  $$('#story-who button').forEach(b=>{b.onclick=()=>{ST.who=b.dataset.who;Pref.set('who',ST.who);$('#story-who').classList.remove('ask');drawThoughts();};});

  /* ---------- 音乐 ---------- */
  function music(){
    const b=A.media().bgm,on=b.on(),btn=$('#story-music'),cur=b.now();
    root.classList.toggle('with-video',on);
    btn.hidden=!b.has(ST.items);btn.classList.toggle('on',on);btn.setAttribute('aria-pressed',String(on));
    btn.replaceChildren(h('span',{class:'st-eq'+(b.playing()?' go':''),'aria-hidden':'true'},h('i'),h('i'),h('i')),h('span',{class:'st-tune'},on&&cur?cur.name:'放音乐'),on?h('span',{class:'st-off','aria-hidden':'true'},'✕'):'');
    btn.setAttribute('aria-label',on?'关掉背景音乐':'放背景音乐');
    $$('.st-song',stage).forEach(e=>e.classList.toggle('on',on&&!!cur&&e.dataset.yt===cur.yt));
    const d=$('.st-disc',stage);if(d) d.classList.toggle('go',b.playing());
  }
  $('#story-music').onclick=()=>{const b=A.media().bgm;if(b.on()) b.stop();else b.start(ST.items);music();};

  /* ---------- 翻页 ---------- */
  function paint(dir){
    const p=page(),next=p.build(),old=$$('.sl:not(.leaving)',stage);
    ST.peek=null;ST.all=false;const pk=$('.st-peek',stage);if(pk) pk.remove();
    $$('.leaving',stage).forEach(e=>e.remove());
    if(dir&&!REDUCE){
      next.classList.add(dir>0?'from-r':'from-l');
      old.forEach(o=>{o.classList.remove('from-r','from-l');o.style.transform='';o.classList.add('leaving',dir>0?'to-l':'to-r');setTimeout(()=>o.remove(),620);});
    }else old.forEach(o=>o.remove());
    stage.append(next);
    [...$('#story-bars').children].forEach((b,k)=>{b.classList.toggle('on',k<=ST.i);b.classList.toggle('now',k===ST.i);if(k===ST.i) b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');});
    $('#story-n').textContent=(ST.i+1)+' / '+ST.pages.length;
    $('#story-l').disabled=$('#story-prev').disabled=ST.i===0;
    $('#story-next').textContent=p.end?'完成':'下一页';$('#story-r').hidden=!!p.end;
    inp.value=ST.draft[p.key]||'';inp.placeholder=p.end?'最后，想对对方说点什么':'写一句想法…';grow();
    drawThoughts(true);if(p.enter) p.enter();
  }
  function go(i){
    if(!ST.open) return;
    if(i>=ST.pages.length){close();return;}
    i=Math.max(0,i);if(i===ST.i) return;
    const dir=i>ST.i?1:-1;ST.i=i;paint(dir);
  }
  const turn=d=>{if(ST.peek) peekStep(d);else go(ST.i+d);};
  $('#story-l').onclick=$('#story-prev').onclick=()=>turn(-1);
  $('#story-r').onclick=$('#story-next').onclick=()=>turn(1);
  $('#story-x').onclick=()=>{if(ST.peek) unpeek();else close();};
  /* a finger drags the page sideways; up and down still scrolls it */
  let sw=null;
  stage.addEventListener('touchstart',e=>{sw=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY,dx:0,side:null}:null;},{passive:true});
  stage.addEventListener('touchmove',e=>{
    if(!sw) return;const dx=e.touches[0].clientX-sw.x,dy=e.touches[0].clientY-sw.y;
    if(sw.side===null&&Math.hypot(dx,dy)>10) sw.side=Math.abs(dx)>Math.abs(dy)*1.3;
    if(!sw.side) return;
    e.preventDefault();sw.dx=dx;
    const el=ST.peek?$('.st-peek-in',stage):$('.sl:not(.leaving)',stage),stuck=!ST.peek&&dx>0&&ST.i===0;
    if(el){el.style.transition='none';el.style.animation='none';el.style.transform='translateX('+dx*(stuck?.15:.5)+'px)';}
  },{passive:false});
  const letGo=()=>{
    if(!sw) return;const {dx,side}=sw;sw=null;if(!side) return;
    const el=ST.peek?$('.st-peek-in',stage):$('.sl:not(.leaving)',stage);
    if(Math.abs(dx)>56&&!(dx>0&&!ST.peek&&ST.i===0)) turn(dx<0?1:-1);
    else if(el){el.style.transition='transform .25s ease';el.style.transform='';}
  };
  stage.addEventListener('touchend',letGo);stage.addEventListener('touchcancel',letGo);

  function open(year,month,from){
    if(ST.open) return;if(month===undefined) month=null;
    const items=S.items.filter(i=>month==null?A.inYear(i,year):A.inMonth(i,year,month)),photos=A.sortedPhotos().filter(p=>A.yearOf(p)===year&&(month==null||A.monthOf(p)===month));
    if(!items.length&&!photos.length){toast((month==null?year+' 年':(month+1)+' 月')+'还没有内容，先去加几条回忆吧');return;}
    Object.assign(ST,{open:true,scope:month==null?String(year):year+'-'+String(month+1).padStart(2,'0'),year,items,i:0,draft:{},all:false,peek:null});
    ST.pages=build(year,month,items,photos);
    $('#story-bars').replaceChildren(...ST.pages.map((p,k)=>h('button',{type:'button','aria-label':'第 '+(k+1)+' 页：'+p.name,'data-name':p.name,onclick:()=>go(k)},h('i'))));
    const r=from&&from.getBoundingClientRect?from.getBoundingClientRect():null;
    root.style.setProperty('--ox',(r?r.left+r.width/2:innerWidth/2)+'px');root.style.setProperty('--oy',(r?r.top+r.height/2:innerHeight/2)+'px');
    ST.back=document.activeElement;root.hidden=false;document.body.style.overflow='hidden';
    A.media().bgm.start(items); /* inside the click, so the browser lets it play */
    paint(0);music();root.focus({preventScroll:true});
  }
  function close(){
    if(!ST.open) return;ST.open=false;thSig='';if(A.closed) A.closed();
    A.media().bgm.stop();root.hidden=true;root.classList.remove('with-video');document.body.style.overflow='';stage.replaceChildren();$('#story-thoughts').replaceChildren();
    if(ST.back&&ST.back.isConnected) ST.back.focus({preventScroll:true});
  }
  document.addEventListener('bgm',()=>{if(ST.open) music();});
  function key(e){ /* true when the story took the key */
    if(!ST.open) return false;
    if(/INPUT|TEXTAREA/.test((e.target||{}).tagName||'')){if(e.key==='Escape') inp.blur();return true;}
    if(e.key==='Escape'){if(ST.peek) unpeek();else close();}
    else if(e.key==='ArrowRight'){e.preventDefault();turn(1);}
    else if(e.key==='ArrowLeft'){e.preventDefault();turn(-1);}
    else if(e.key===' '&&!/BUTTON|A/.test((e.target||{}).tagName||'')){e.preventDefault();turn(1);}
    return true;
  }
  return {open,close,key,isOpen:()=>!!ST.open,refresh:()=>drawThoughts()};
};
