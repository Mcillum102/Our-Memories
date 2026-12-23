/* 听的歌（歌单 + 唱片机）和 看的剧（海报墙）。这两类不记日期地点，也不和相册联动。
   歌曲是 YouTube 嵌入播放（整首）。搜歌用 YouTube Data API（和地图同一个 Google key），
   没开通时直接粘 YouTube 链接也能加。播放器必须看得见（YouTube 的规定）。
   海报来自 Bangumi 和中文维基百科（都不用账号和 key）；在“设置”里填了 TMDB key（存在数据库里，不进仓库）就改用 TMDB。也能自己传图。 */
window.Media=function(A){
  const {S,h,$,run,toast,itemById,blobUrl,prepImage,twoStep,CUR_YEAR,whoName,noteRows}=A;

  /* ---------- 搜索框的小工具：停顿一下再搜，中文输入法没选完字不搜 ---------- */
  function liveSearch(input,box,search,draw,wait,min){
    let timer=0,seq=0,composing=false;
    const note=t=>box.replaceChildren(h('p',{class:'muted md-note'},t));
    const go=()=>{
      clearTimeout(timer);const q=input.value.trim(),mine=++seq;
      if(q.length<(min||1)){box.replaceChildren();return;}
      timer=setTimeout(async()=>{
        note('搜索中…');
        try{const list=await search(q);if(mine!==seq) return;if(list.length) draw(list);else note('没找到，换个写法试试（比如加上歌手或年份）。');}
        catch(e){if(mine!==seq) return;console.error(e);note(e.userText||'现在搜不到，过一会儿再试。');}
      },wait);
    };
    input.addEventListener('input',()=>{if(!composing) go();});
    input.addEventListener('compositionstart',()=>{composing=true;});
    input.addEventListener('compositionend',()=>{composing=false;go();});
    input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();go();}});
    return ()=>{clearTimeout(timer);seq++;input.value='';box.replaceChildren();};
  }

  /* ---------- YouTube 搜歌 ---------- */
  const ytKey=()=>(S.settings.gmapsKey||'').trim();
  const ytId=t=>{const m=/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/.exec(t);return m?m[1]:'';};
  const plain=t=>new DOMParser().parseFromString(String(t||''),'text/html').documentElement.textContent; /* titles arrive HTML-escaped */
  const song=(id,name,by)=>({id:'yt-'+id,yt:id,name:plain(name),artist:plain(by).replace(/ - Topic$/,''),art:'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg'});
  const found=new Map(); /* one search per phrase: YouTube only allows about 100 a day */
  const oops=text=>{const e=new Error(text);e.userText=text;return e;};
  async function searchSongs(q){
    const id=ytId(q);
    if(id){
      let d={};
      try{d=await (await fetch('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent('https://www.youtube.com/watch?v='+id))).json();}catch(e){}
      return [song(id,d.title||'YouTube 视频',d.author_name||'')];
    }
    const key=ytKey();
    if(!key) throw oops('还没填 Google API key。可以直接把 YouTube 链接粘到这里。');
    if(found.has(q)) return found.get(q);
    const r=await fetch('https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=8&q='+encodeURIComponent(q)+'&key='+encodeURIComponent(key));
    if(!r.ok){
      let why='';try{why=JSON.stringify((await r.json()).error||'');}catch(e){}
      throw oops(/quotaExceeded|rateLimit|RATE_LIMIT/i.test(why)?'今天的搜索次数用完了，明天再搜，或者直接粘 YouTube 链接。'
        :'YouTube 搜索还没开通：要在 Google Cloud 启用 YouTube Data API v3，并允许这个 key 用它。现在可以先直接粘 YouTube 链接。');
    }
    const list=((await r.json()).items||[]).filter(x=>x.id&&x.id.videoId).map(x=>song(x.id.videoId,x.snippet.title,x.snippet.channelTitle));
    found.set(q,list);return list;
  }
  const watch=s=>'https://www.youtube.com/watch?v='+encodeURIComponent(s.yt);
  const ext=(url,text,cls)=>h('a',{class:cls||'md-link',href:url,target:'_blank',rel:'noopener noreferrer',onclick:e=>e.stopPropagation()},text);
  const safeUrl=u=>/^https?:\/\//i.test(u||'')?u:'';
  const art=(src,cls)=>src?h('img',{class:cls,src,alt:'',loading:'lazy'}):h('span',{class:cls+' md-blank'},'♪');

  /* ---------- 回顾页上的卡片 ---------- */
  function playlistCard(it){
    const songs=it.songs||[];
    if(songs.some(s=>s.yt)) ytApi().catch(()=>{}); /* ready before the first tap */
    const arts=songs.map(s=>s.art).filter(Boolean).slice(0,4);
    const open=()=>openPlayer(it.id);
    const el=h('div',{class:'card card-link pl-card',role:'button',tabindex:'0','aria-label':(it.title||'歌单')+'：打开唱片机',onclick:open,
        onkeydown:e=>{if(e.target===el&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open();}}},
      h('div',{class:'pl-sleeve'},h('span',{class:'pl-disc'}),
        h('span',{class:'pl-cover'+(arts.length===4?' four':'')},arts.length?arts.slice(0,arts.length===4?4:1).map(a=>h('img',{src:a,alt:'',loading:'lazy'})):'♪')),
      h('div',{class:'pl-text'},h('h3',{},it.title||'（未命名）',it.sample?h('span',{class:'tag',style:'margin-left:8px'},'示例'):null),
        noteRows(it),
        h('div',{class:'meta'},h('span',{},songs.length+' 首'),h('span',{class:'pl-go'},songs.length?'▶ 打开唱片机':'去加歌 →'))),
      h('button',{class:'btn small edit',type:'button','aria-label':'编辑',onclick:e=>{e.stopPropagation();editList(it);}},'编辑'));
    return el;
  }
  const posterSrc=it=>it.posterId?blobUrl(it.posterId):safeUrl(it.poster);
  const TYPES={tv:'电视剧',movie:'电影',variety:'综艺'},STATUS={done:'已看完',watching:'正在追',dropped:'没看完'};
  /* entries saved before there were types: go by what the search said, otherwise a series */
  const typeOf=it=>TYPES[it.type]?it.type:/电影|剧场版/.test(it.sub||'')?'movie':/综艺/.test(it.sub||'')?'variety':'tv';
  const statusOf=it=>STATUS[it.status]?it.status:'none';
  /* filters above the posters; the two rows work together */
  const F={type:'',status:''};
  const matches=it=>(!F.type||typeOf(it)===F.type)&&(!F.status||statusOf(it)===F.status);
  const filterKey=()=>F.type+'/'+F.status;
  function filters(list,redraw){
    const row=(name,k,of,all,other,otherOf)=>{
      const base=list.filter(it=>!F[other]||otherOf(it)===F[other]);
      const chip=(v,label,n)=>h('button',{type:'button',class:'chip'+(F[k]===v?' on':''),'aria-pressed':String(F[k]===v),
        onclick:()=>{F[k]=F[k]===v?'':v;redraw();}},label+' '+n);
      return h('div',{class:'chips',role:'group','aria-label':name},chip('','全部',base.length),
        Object.entries(all).filter(([v])=>v!=='none'||F[k]===v||list.some(it=>of(it)===v)).map(([v,label])=>chip(v,label,base.filter(it=>of(it)===v).length)));
    };
    return h('div',{class:'show-filters'},row('按类型','type',typeOf,TYPES,'status',statusOf),row('按进度','status',statusOf,{...STATUS,none:'没标'},'type',typeOf));
  }
  const subLine=it=>[it.type==='tv'?'':TYPES[it.type],it.sub].filter(Boolean).join(' · ');
  const badge=it=>STATUS[it.status]?h('span',{class:'st st-'+it.status},STATUS[it.status]):null;
  function posterCard(it){
    const src=posterSrc(it),line=subLine(it);
    const el=h('button',{class:'poster',type:'button','data-id':it.id,onclick:()=>{if(!el._moved) A.grow(el.querySelector('img'),()=>openShow(it.id),()=>$('#sv-body .sv-poster'));}},
      h('span',{class:'poster-img'},src?h('img',{src,alt:'',loading:'lazy',draggable:'false'}):h('span',{},it.title||'（未命名）')),
      h('b',{},it.title||'（未命名）',it.sample?h('span',{class:'tag',style:'margin-left:6px'},'示例'):null),
      line?h('small',{},line):null,badge(it));
    draggable(el);
    return el;
  }
  /* drag posters into a new order: a mouse drags at once, a finger holds first so the page can still scroll */
  function draggable(el){
    let d=null;
    el.addEventListener('pointerdown',e=>{
      if(e.button||d) return;
      el._moved=false;
      const touch=e.pointerType!=='mouse',x=e.clientX,y=e.clientY;
      d={ghost:null,timer:0,x,y};
      const follow=()=>{d.ghost.style.left=(d.x-d.dx)+'px';d.ghost.style.top=(d.y-d.dy)+'px';};
      const begin=()=>{
        const r=el.getBoundingClientRect();
        d.ghost=el.cloneNode(true);d.ghost.classList.add('drag-ghost');d.ghost.style.width=r.width+'px';
        d.dx=x-r.left;d.dy=y-r.top;document.body.append(d.ghost);el.classList.add('dragging');el._moved=true;follow();
      };
      const move=ev=>{
        d.x=ev.clientX;d.y=ev.clientY;
        if(!d.ghost){
          if(Math.hypot(d.x-x,d.y-y)<8) return;
          if(touch){stop();return;} /* that was a scroll */
          begin();
        }
        follow();
        const t=(document.elementFromPoint(d.x,d.y)||document.body).closest('.poster'),grid=el.parentNode;
        if(t&&t!==el&&t.parentNode===grid){
          const kids=[...grid.children];
          grid.insertBefore(el,kids.indexOf(el)<kids.indexOf(t)?t.nextSibling:t);
        }
      };
      const stop=()=>{
        clearTimeout(d.timer);
        removeEventListener('pointermove',move);removeEventListener('pointerup',stop);removeEventListener('pointercancel',stop);
        const g=d.ghost;d=null;
        if(g){g.remove();el.classList.remove('dragging');if(el.isConnected) reorder(el.parentNode);setTimeout(()=>{el._moved=false;},50);}
      };
      addEventListener('pointermove',move);addEventListener('pointerup',stop);addEventListener('pointercancel',stop);
      if(touch) d.timer=setTimeout(begin,350);
    });
    el.addEventListener('touchmove',e=>{if(d&&d.ghost) e.preventDefault();},{passive:false});
    el.addEventListener('contextmenu',e=>{if(d) e.preventDefault();});
    el.addEventListener('dragstart',e=>e.preventDefault());
  }
  const orderKey=it=>it.order??it.createdAt??0;
  function reorder(grid){
    const list=[...grid.querySelectorAll('.poster')].map(p=>itemById(p.dataset.id)).filter(Boolean);
    const keys=list.map(orderKey).sort((p,q)=>p-q); /* reuse the same numbers, so entries not on screen keep their place */
    for(let k=1;k<keys.length;k++) if(keys[k]<=keys[k-1]) keys[k]=keys[k-1]+1;
    const to=new Map(list.map((it,k)=>[it.id,keys[k]]).filter(([id,key])=>orderKey(itemById(id))!==key));
    if(!to.size) return;
    S.items=S.items.map(x=>to.has(x.id)?{...x,order:to.get(x.id)}:x);A.changed();
    run(async()=>{for(const [id,order] of to) await S.db.doc('items/'+id).update({order});},'顺序已保存');
  }
  function section(kind,list,category,total){
    const add=()=>edit(null,category);
    if(!list.length&&total) return h('div',{class:'posters'});
    if(!list.length) return h('div',{class:'cards'},h('button',{class:'card card-add',type:'button',onclick:add},
      kind==='music'?'还没有歌单，点这里做一个（比如“我们的 Top 10”）':'还没有记录，点这里加一部剧、电影或综艺'));
    return kind==='music'?h('div',{class:'cards'},list.map(playlistCard)):h('div',{class:'posters'},list.map(posterCard));
  }

  /* ---------- 唱片机（画面是 YouTube 播放器，整首播完自动下一首） ---------- */
  const P={id:null,i:0,sig:'',yt:null,ready:false,vid:'',auto:false,gen:0,making:false,wants:false}; /* wants: meant to be playing, so closing the record player keeps it going */
  const songsNow=()=>{const it=itemById(P.id);return it&&it.songs||[];};
  const playable=(from,d,wrap)=>{ /* the next song that has a video, looking in direction d */
    const l=songsNow(),n=l.length;
    for(let k=1;k<=n;k++){let j=from+d*k;if(wrap) j=((j%n)+n)%n;else if(j<0||j>=n) break;if(l[j]&&l[j].yt) return j;}
    return -1;
  };
  /* 随机 / 循环，记在这台设备上 */
  const MODE={shuffle:false,loop:'off'}; /* loop: 'off' | 'all' | 'one' */
  try{Object.assign(MODE,JSON.parse(localStorage.getItem('pl-mode'))||{});}catch(e){}
  let order=[],fails=0; /* order: the shuffled play order, as video ids */
  const videoIds=()=>[...new Set(songsNow().filter(s=>s.yt).map(s=>s.yt))];
  const mix=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
  const reshuffle=first=>{const ids=mix(videoIds());order=ids.includes(first)?[first,...ids.filter(x=>x!==first)]:ids;};
  /* the song after (d=1) or before (d=-1) the current one, in list order or shuffled */
  function nextIndex(d,wrap){
    if(!MODE.shuffle) return playable(P.i,d,wrap);
    const l=songsNow(),ids=videoIds(),cur=l[P.i]&&l[P.i].yt;
    if(!ids.length) return -1;
    order=order.filter(x=>ids.includes(x)); /* the list may have been edited */
    ids.filter(x=>!order.includes(x)).forEach(x=>{const at=order.indexOf(cur)+1;order.splice(at+Math.floor(Math.random()*(order.length-at+1)),0,x);});
    let k=order.indexOf(cur);k=k<0?0:k+d;
    if(k<0||k>=order.length){
      if(!wrap) return -1;
      if(d<0) k=order.length-1;
      else{order=mix(ids);if(order.length>1&&order[0]===cur) order.push(order.shift());k=0;} /* a new round, not the same song twice in a row */
    }
    return l.findIndex(s=>s.yt===order[k]);
  }
  function drawModes(){
    $('#pl-shuffle').textContent=MODE.shuffle?'随机：开':'随机：关';
    $('#pl-shuffle').classList.toggle('on',!!MODE.shuffle);$('#pl-shuffle').setAttribute('aria-pressed',String(!!MODE.shuffle));
    $('#pl-loop').textContent='循环：'+({all:'整个歌单',one:'单曲'}[MODE.loop]||'关');
    $('#pl-loop').classList.toggle('on',MODE.loop!=='off');
  }
  function setMode(k,v){MODE[k]=v;try{localStorage.setItem('pl-mode',JSON.stringify(MODE));}catch(e){}drawModes();}
  function ended(){
    if(BG.on||MODE.loop==='one'){play(P.i);return;}
    const j=nextIndex(1,MODE.loop==='all');if(j>=0) play(j);else want(false);
  }
  const deck=$('#pl-deck'),screen=$('#pl-video'),dlg=$('#playerDlg');
  const isMini=()=>dlg.classList.contains('mini');
  function want(on){P.wants=on;$('#pl-close').textContent=on?'收起':'关闭';}
  function setPlaying(on){P.on=on;tell();deck.classList.toggle('playing',on);$('#pl-play').textContent=on?'暂停':'播放';$('#pl-play').setAttribute('aria-pressed',String(on));}
  const tell=()=>document.dispatchEvent(new Event('bgm')); /* story.js shows what is playing */
  let apiP=null;
  function ytApi(){
    if(window.YT&&window.YT.Player) return Promise.resolve();
    return apiP||(apiP=new Promise((res,rej)=>{
      window.onYouTubeIframeAPIReady=()=>res();
      const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';
      s.onerror=()=>{s.remove();apiP=null;rej(new Error('youtube api'));};document.head.append(s);
    }));
  }
  function dropPlayer(){
    P.gen++;P.making=false;
    if(P.yt&&P.yt.destroy){try{P.yt.destroy();}catch(e){console.error(e);}}
    P.yt=null;P.ready=false;P.vid='';screen.replaceChildren();screen.hidden=true;setPlaying(false);want(false);
  }
  const send=()=>{if(P.auto) P.yt.loadVideoById(P.vid);else P.yt.cueVideoById(P.vid);};
  function put(vid,auto){
    P.vid=vid;P.auto=auto;screen.hidden=false;want(auto);
    if(P.yt){if(P.ready) send();return;}
    if(P.making) return;P.making=true;
    const gen=P.gen;
    ytApi().then(()=>{
      if(gen!==P.gen) return;P.making=false;
      const slot=h('div');screen.replaceChildren(slot);
      const live=fn=>e=>{if(gen===P.gen) fn(e);};
      P.yt=new window.YT.Player(slot,{width:'100%',height:'100%',videoId:P.vid,playerVars:{playsinline:1,rel:0,origin:location.origin},events:{
        onReady:live(()=>{P.ready=true;send();}),
        onStateChange:live(e=>{
          setPlaying(e.data===1||e.data===3);
          if(e.data===1){want(true);fails=0;}else if(e.data===2) want(false);
          if(e.data===0) ended();
        }),
        onError:live(()=>{setPlaying(false);const j=++fails<videoIds().length?BG.on?playable(P.i,1,true):nextIndex(1,MODE.loop!=='off'):-1;toast('这个视频不让在别的网站播'+(j>=0?'，跳到下一首':''));if(j>=0) play(j);else want(false);}),
        onAutoplayBlocked:live(()=>{setPlaying(false);want(false);toast('点一下视频中间的播放键开始');}),
      }});
    }).catch(()=>{if(gen!==P.gen) return;P.making=false;toast('YouTube 播放器加载不出来，检查一下网络');});
  }
  function drawNow(){
    const s=songsNow()[P.i];
    $('#pl-label').replaceChildren(s?art(s.art,'pl-art'):art('','pl-art'));
    $('#pl-name').textContent=s?s.name:'这张歌单还是空的';
    $('#pl-artist').textContent=!s?'点下面的“添加歌曲”加几首':s.yt?s.artist:'旧的试听版：在“编辑歌单”里移出，再重新添加';
    $('#pl-links').replaceChildren(...(s&&s.yt?[ext(watch(s),'在 YouTube 打开')]:[]));
    [...$('#pl-songs').children].forEach((li,i)=>li.classList.toggle('on',i===P.i));
  }
  function drawPlayer(){
    const it=itemById(P.id);
    if(!it){closePlayer();return;}
    const songs=it.songs||[],sig=JSON.stringify([it.title,it.note,it.note2,whoName(0),whoName(1),songs]);
    if(sig===P.sig) return;P.sig=sig;
    $('#pl-title').textContent=it.title||'（未命名）';
    $('#pl-note').replaceChildren(...noteRows(it));
    $('#pl-songs').replaceChildren(...songs.map((s,i)=>h('li',{},h('button',{type:'button',onclick:()=>{if(MODE.shuffle&&s.yt) reshuffle(s.yt);play(i);}},
      h('span',{class:'pl-no'},i+1),art(s.art,'pl-mini'),h('span',{class:'pl-two'},h('b',{},s.name),h('small',{},s.yt?s.artist:'需要重新添加'))))));
    const k=P.vid?songs.findIndex(s=>s.yt===P.vid):-1;
    if(k>=0) P.i=k;
    else{
      if(P.i>=songs.length) P.i=0;
      const j=songs[P.i]&&songs[P.i].yt?P.i:playable(-1,1,false);
      if(j<0) dropPlayer();else{P.i=j;if(P.vid) put(songs[j].yt,false);}
    }
    drawNow();
  }
  function play(i){
    const s=songsNow()[i];if(!s) return;
    P.i=i;drawNow();
    if(!s.yt){if(P.ready) P.yt.stopVideo();want(false);toast('这首是旧的试听版，移出后重新添加');return;}
    put(s.yt,true);
  }
  function step(d){const j=nextIndex(d,true);if(j>=0) play(j);}
  const pause=()=>{if(P.ready) P.yt.pauseVideo();P.auto=false;want(false);};
  /* The same <dialog> is either the full record player (modal) or a small window in the corner.
     The video never moves in the page (moving an iframe reloads it) and stays visible, which YouTube requires. */
  function full(){
    if(dlg.open&&!isMini()) return;
    if(dlg.open) dlg.close();
    dlg.classList.remove('mini');dlg.showModal();
    $('#playerDlg .dlg').scrollTop=0; /* the dialog focuses a button below the video, which would hide the title */
  }
  function shrink(){
    if(dlg.open) dlg.close();
    dlg.classList.add('mini');dlg.show();
  }
  const dismiss=()=>{if(P.wants) shrink();else closePlayer();};
  function openPlayer(id){
    if(dlg.open&&isMini()&&P.id===id){full();return;} /* already playing this one */
    dropPlayer();P.id=id;P.i=0;P.sig='';drawPlayer();
    full();fails=0;
    if(MODE.shuffle) reshuffle(mix(videoIds())[0]);
    const j=MODE.shuffle?songsNow().findIndex(s=>s.yt===order[0]):playable(-1,1,false);if(j>=0) play(j);
  }
  function closePlayer(){BG.on=false;dropPlayer();if(dlg.open) dlg.close();dlg.classList.remove('mini','instory');tell();}
  /* background music for the story: the first song of the year's list, repeating; same player, parked in the story's corner */
  const BG={on:false};
  const topList=items=>{const l=(items||[]).filter(it=>A.kindOf(it.category)==='music'&&(it.songs||[]).some(s=>s.yt));return l.find(it=>/top/i.test(it.title||''))||l[0]||null;};
  function bgmPlay(id,i){
    if(dlg.open&&!isMini()) dlg.close();
    if(P.id!==id){dropPlayer();P.id=id;P.sig='';}
    BG.on=true;P.i=i;drawPlayer();dlg.classList.add('mini','instory');if(!dlg.open) dlg.show();
    fails=0;play(i);$('#story').focus({preventScroll:true});tell();
  }
  const bgm={
    has:items=>!!topList(items),on:()=>BG.on,playing:()=>!!(BG.on&&P.on),now:()=>songsNow()[P.i]||null,play:bgmPlay,
    start(items){const it=topList(items);if(it) bgmPlay(it.id,it.songs.findIndex(s=>s.yt));else if(dlg.open) closePlayer();},
    stop(){if(BG.on) closePlayer();},
  };
  $('#pl-play').onclick=()=>{
    const s=songsNow()[P.i];
    if(P.ready&&s&&s.yt===P.vid){if(P.yt.getPlayerState()===1) P.yt.pauseVideo();else P.yt.playVideo();return;}
    play(s&&s.yt?P.i:Math.max(0,playable(-1,1,false)));
  };
  $('#pl-prev').onclick=()=>step(-1);
  $('#pl-next').onclick=()=>step(1);
  $('#pl-shuffle').onclick=()=>{setMode('shuffle',!MODE.shuffle);if(MODE.shuffle){const s=songsNow()[P.i];reshuffle(s&&s.yt);}};
  $('#pl-loop').onclick=()=>setMode('loop',{off:'all',all:'one'}[MODE.loop]||'off');
  drawModes();
  $('#pl-close').onclick=dismiss;
  $('#pl-big').onclick=full;
  $('#pl-stop').onclick=closePlayer;
  $('#pl-edit').onclick=()=>{const it=itemById(P.id);if(it){pause();editList(it);}};
  $('#pl-add').onclick=()=>{if(itemById(P.id)){pause();addSongs(P.id);}};
  dlg.addEventListener('cancel',e=>{e.preventDefault();dismiss();}); /* the Esc key */
  dlg.addEventListener('close',()=>{if(dlg.open) return;if(P.wants) shrink();else closePlayer();}); /* in case the browser closes it anyway */
  $('#songDlg').addEventListener('close',()=>{const s=songsNow()[P.i];if($('#playerDlg').open&&!P.vid&&s&&s.yt) put(s.yt,false);});
  dlg.addEventListener('click',e=>{if(e.target===dlg&&!isMini()) dismiss();});

  /* ---------- 共用的保存 ---------- */
  async function save(it,category,data){
    const full={category,date:'',createdAt:it?it.createdAt||Date.now():Date.now(),year:it?A.yearOf(it):(S.view==='recap'?S.recapYear:CUR_YEAR),...data};
    if(it&&it.sample) full.sample=true;
    if(it&&it.order!=null) full.order=it.order;
    let id=it&&it.id;
    const ok=await run(async()=>{
      if(id) await S.db.doc('items/'+id).set(full);else id=(await S.db.collection('items').add(full)).id;
    },'已保存');
    if(!ok) return false;
    const i=S.items.findIndex(x=>x.id===id); /* show it before the live update lands */
    if(i<0) S.items=[...S.items,{id,...full}];else S.items=S.items.map(x=>x.id===id?{id,...full}:x);
    A.changed();
    return id;
  }
  async function remove(it){
    if(!await run(()=>S.db.doc('items/'+it.id).delete(),'已删除')) return false;
    S.items=S.items.filter(x=>x.id!==it.id);A.changed();return true;
  }

  /* ---------- 添加歌曲（单独一个窗口，点一首存一首） ---------- */
  const N={id:null,chain:Promise.resolve()};
  const resetSongSearch=liveSearch($('#ls-q'),$('#ls-found'),searchSongs,list=>{
    const have=(itemById(N.id)||{}).songs||[];
    $('#ls-found').replaceChildren(...list.map(s=>{
      const has=have.some(x=>x.id===s.id);
      const tail=h('span',{class:'md-add'},has?'已加':'＋ 加入');
      const b=h('button',{type:'button',class:'md-found',disabled:has,onclick:()=>{b.disabled=true;tail.textContent='已加';addOne(N.id,s,()=>{b.disabled=false;tail.textContent='＋ 加入';});}},
        art(s.art,'pl-mini'),h('span',{class:'pl-two'},h('b',{},s.name),h('small',{},s.artist)),tail);
      return b;
    }),h('p',{class:'muted md-note'},'结果来自 YouTube'));
  },900,2);
  const countSongs=()=>{const it=itemById(N.id);$('#sg-count').textContent=it?'现在有 '+(it.songs||[]).length+' 首':'';};
  function addOne(id,song,undo){
    N.chain=N.chain.then(async()=>{ /* one after another, so quick taps don't overwrite each other */
      const it=itemById(id);if(!it) return;
      const songs=it.songs||[];if(songs.some(x=>x.id===song.id)) return;
      if(!await save(it,it.category,{title:it.title,note:it.note||'',note2:it.note2||'',songs:[...songs,song]})) undo();
      countSongs();
    }).catch(e=>{console.error(e);undo();});
  }
  function addSongs(id){
    const it=itemById(id);if(!it) return;
    N.id=id;$('#sg-h').textContent='往「'+(it.title||'歌单')+'」里加歌';
    resetSongSearch();countSongs();$('#songDlg').showModal();$('#ls-q').focus();
  }
  $('#sg-done').onclick=()=>$('#songDlg').close();

  /* ---------- 编辑歌单：名字、顺序、移出、删除 ---------- */
  const L={it:null,cat:'',songs:[],busy:false};
  function drawPicked(){
    $('#ls-picked-h').hidden=$('#ls-picked').hidden=!L.it;
    $('#ls-picked-h').textContent='歌单里的歌（'+L.songs.length+'）';
    const move=(i,d)=>{const j=i+d;if(j<0||j>=L.songs.length) return;[L.songs[i],L.songs[j]]=[L.songs[j],L.songs[i]];drawPicked();};
    $('#ls-picked').replaceChildren(...(L.songs.length?L.songs.map((s,i)=>h('li',{},
      h('span',{class:'pl-no'},i+1),art(s.art,'pl-mini'),h('span',{class:'pl-two'},h('b',{},s.name),h('small',{},s.artist)),
      h('button',{type:'button',class:'md-ic','aria-label':'往上移',onclick:()=>move(i,-1)},'↑'),
      h('button',{type:'button',class:'md-ic','aria-label':'往下移',onclick:()=>move(i,1)},'↓'),
      h('button',{type:'button',class:'md-ic','aria-label':'移出歌单',onclick:()=>{L.songs.splice(i,1);drawPicked();}},'×'))):
      [h('li',{class:'muted'},'还没有歌。')]));
  }
  function editList(it,category){
    L.it=it||null;L.cat=it?it.category:category;L.songs=(it&&it.songs||[]).slice();
    $('#ls-h').textContent=it?'编辑歌单':'新建歌单';
    $('#ls-title').value=it?it.title||'':'';$('#ls-note').value=it?it.note||'':'';$('#ls-note2').value=it?it.note2||'':'';
    drawPicked();$('#ls-del').hidden=!it;resetListDel();
    $('#listDlg').showModal();
  }
  $('#ls-cancel').onclick=()=>$('#listDlg').close();
  $('#ls-save').onclick=async()=>{
    const title=$('#ls-title').value.trim();if(!title){toast('给歌单起个名字');return;}
    if(L.busy) return;L.busy=true;
    try{
      const id=await save(L.it,L.cat,{title,note:$('#ls-note').value.trim(),note2:$('#ls-note2').value.trim(),songs:L.songs});
      if(!id) return;
      $('#listDlg').close();
      if(!L.it){openPlayer(id);addSongs(id);} /* a new one goes straight on to picking songs */
    }finally{L.busy=false;}
  };
  const resetListDel=twoStep($('#ls-del'),async()=>{
    if(L.it&&await remove(L.it)){$('#listDlg').close();closePlayer();}
  });

  /* ---------- 看的剧 ---------- */
  const tmdbKey=()=>(S.settings.tmdbKey||'').trim();
  async function searchBangumi(q){ /* no account or key needed; types: 6 = live action, 2 = animation */
    const r=await fetch('https://api.bgm.tv/v0/search/subjects?limit=12',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({keyword:q,filter:{type:[6,2]}})});
    if(!r.ok) throw oops('海报网站暂时连不上，过一会儿再试，或者自己上传一张。');
    return ((await r.json()).data||[]).filter(x=>!x.nsfw&&x.images&&x.images.common).slice(0,8).map(x=>({
      tmdbId:null,title:x.name_cn||x.name||'',sub:[String(x.date||'').slice(0,4),x.platform].filter(Boolean).join(' · '),
      type:/电影|剧场版/.test(x.platform||'')?'movie':/综艺/.test(x.platform||'')?'variety':'tv',
      poster:x.images.common,overview:String(x.summary||'').slice(0,400),url:'https://bgm.tv/subject/'+x.id}));
  }
  /* 中文维基 has the posters of many new Chinese dramas that Bangumi does not list */
  async function searchWiki(q){
    const r=await fetch('https://zh.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&generator=search&gsrlimit=8&gsrsearch='+encodeURIComponent(q)+
      '&prop=pageimages|extracts|description|info&piprop=thumbnail&pithumbsize=500&pilicense=any&exintro=1&explaintext=1&exsentences=3&exlimit=max&inprop=varianttitles&variant=zh-cn&uselang=zh-cn');
    if(!r.ok) throw new Error('wiki '+r.status);
    const SHOW=/(电视|電視)?(剧|劇)|电影|電影|影集|动画|動畫|动漫|综艺|綜藝|节目|節目/;
    return ((((await r.json()).query||{}).pages)||[]).sort((a,b)=>a.index-b.index).filter(p=>{
      if(!p.thumbnail) return false;
      const d=p.description||'';
      return d?SHOW.test(d)&&!/演员|演員/.test(d):/是[^。]{0,60}?(剧|劇|电影|電影|动画|動畫|综艺|綜藝)/.test(p.extract||'');
    }).map(p=>({tmdbId:null,title:((p.varianttitles||{})['zh-cn']||p.title).replace(/\s*[（(][^（()）]*[)）]$/,''),
      sub:(/\d{4}/.exec(p.description||p.extract||'')||[])[0]||'',
      type:/综艺|綜藝|真人秀/.test(p.description||'')?'variety':/电影|電影/.test(p.description||'')?'movie':'tv',
      poster:p.thumbnail.source,overview:(p.extract||'').slice(0,400),url:'https://zh.wikipedia.org/wiki/'+encodeURIComponent(p.title)}));
  }
  /* without a TMDB key: ask both, and when some titles match what was typed, drop the loose guesses */
  async function searchOpen(q){
    const res=await Promise.allSettled([searchBangumi(q),searchWiki(q)]);
    if(res.every(x=>x.status==='rejected')) throw res[0].reason;
    const [bgm,wiki]=res.map(x=>x.value||[]);
    const key=t=>String(t).toLowerCase().replace(/[\s:：·]/g,''),want=key(q),hit=x=>key(x.title).includes(want);
    for(const b of bgm) if(!b.overview){const w=wiki.find(x=>key(x.title)===key(b.title));if(w) b.overview=w.overview;} /* Bangumi often has no intro for new Chinese dramas */
    const hits=[...bgm.filter(hit),...wiki.filter(x=>hit(x)&&!bgm.some(b=>key(b.title)===key(x.title)))];
    return (hits.length?hits:[...bgm,...wiki]).slice(0,8);
  }
  async function searchShows(q){
    if(!tmdbKey()) return searchOpen(q);
    const key=tmdbKey(),token=key.startsWith('eyJ'); /* v4 read token 或 v3 key 都行 */
    const r=await fetch('https://api.themoviedb.org/3/search/multi?language=zh-CN&include_adult=false&query='+encodeURIComponent(q)+(token?'':'&api_key='+encodeURIComponent(key)),
      token?{headers:{Authorization:'Bearer '+key}}:undefined);
    if(!r.ok){const e=new Error('tmdb '+r.status);if(r.status===401) e.userText='TMDB key 不对，去首页“设置”里检查一下。';throw e;}
    const d=await r.json();
    return (d.results||[]).filter(x=>(x.media_type==='tv'||x.media_type==='movie')&&x.poster_path).slice(0,8).map(x=>{
      const year=String(x.first_air_date||x.release_date||'').slice(0,4);
      return {tmdbId:x.id,title:x.name||x.title||'',sub:year,type:x.media_type==='movie'?'movie':'tv',
        poster:'https://image.tmdb.org/t/p/w500'+x.poster_path,overview:x.overview||'',url:'https://www.themoviedb.org/'+x.media_type+'/'+x.id};
    });
  }
  const E={it:null,cat:'',pick:{},status:'',busy:false};
  function drawChips(){
    const row=(box,all,now,set)=>$(box).replaceChildren(...Object.entries(all).map(([k,label])=>
      h('button',{type:'button',class:'chip'+(now===k?' on':''),'aria-pressed':String(now===k),onclick:()=>{set(now===k?'':k);drawChips();}},label)));
    row('#sh-type',TYPES,E.pick.type,v=>{E.pick.type=v;});
    row('#sh-status',STATUS,E.status,v=>{E.status=v;});
  }
  function drawPoster(){
    const box=$('#sh-poster'),src=E.pick.posterId?blobUrl(E.pick.posterId):safeUrl(E.pick.poster);
    box.replaceChildren(...[src?h('img',{src,alt:''}):h('span',{class:'muted'},'还没有海报'),
      h('div',{class:'sh-side'},E.pick.sub?h('span',{class:'muted'},E.pick.sub):null,
        h('button',{type:'button',class:'btn small',onclick:()=>$('#sh-file').click()},src?'换成我自己的图':'上传海报'))].filter(Boolean));
  }
  const resetShowSearch=liveSearch($('#sh-q'),$('#sh-found'),searchShows,list=>{
    $('#sh-found').replaceChildren(h('div',{class:'sh-grid'},list.map(x=>h('button',{type:'button',class:'poster',onclick:()=>{
        E.pick={...x,posterId:null};$('#sh-title').value=x.title;
        if(!$('#sh-url').value.trim()||/themoviedb\.org|bgm\.tv|wikipedia\.org/.test($('#sh-url').value)) $('#sh-url').value=x.url;
        resetShowSearch();drawPoster();drawChips();}},
      h('span',{class:'poster-img'},h('img',{src:x.poster,alt:'',loading:'lazy'})),h('b',{},x.title),h('small',{},subLine(x))))),
      h('p',{class:'muted md-note'},tmdbKey()?'This product uses the TMDB API but is not endorsed or certified by TMDB.':'海报和简介来自 Bangumi 番组计划、维基百科'));
  },400);
  function editShow(it,category){
    E.it=it||null;E.cat=it?it.category:category;
    E.pick=it?{poster:it.poster||'',posterId:it.posterId||null,sub:it.sub||'',overview:it.overview||'',tmdbId:it.tmdbId||null,type:typeOf(it)}:{type:F.type};
    E.status=it?it.status||'':F.status==='none'?'':F.status; /* a new one starts as what is being looked at */
    $('#sh-h').textContent=it?'编辑':'添加剧 / 电影 / 综艺';
    $('#sh-title').value=it?it.title||'':'';$('#sh-note').value=it?it.note||'':'';$('#sh-note2').value=it?it.note2||'':'';$('#sh-url').value=it?it.url||'':'';
    resetShowSearch();
    drawPoster();drawChips();$('#sh-del').hidden=!it;resetShowDel();
    $('#showDlg').showModal();
  }
  $('#sh-file').onchange=async()=>{
    const f=$('#sh-file').files[0];$('#sh-file').value='';
    if(!f||!S.assets) return;
    E.up=true;try{toast('上传中…');const {blob}=await prepImage(f,1200);const up=await S.assets.upload(blob);E.pick={...E.pick,posterId:up.id,poster:''};drawPoster();toast('海报传好了');}
    catch(e){console.error(e);toast(e.message||'这张图传不上去');}
    finally{E.up=false;}
  };
  $('#sh-cancel').onclick=()=>$('#showDlg').close();
  $('#sh-save').onclick=async()=>{
    if(E.up){toast('海报还在上传，等一下再保存');return;}
    const title=$('#sh-title').value.trim();if(!title){toast('写个名字吧');return;}
    let url=$('#sh-url').value.trim();
    if(url&&!/^https?:\/\//i.test(url)) url='https://'+url;
    if(E.busy) return;E.busy=true;
    try{
      const old=E.it&&E.it.posterId;
      if(await save(E.it,E.cat,{title,note:$('#sh-note').value.trim(),note2:$('#sh-note2').value.trim(),url,poster:E.pick.poster||'',posterId:E.pick.posterId||null,
          sub:E.pick.sub||'',overview:E.pick.overview||'',tmdbId:E.pick.tmdbId||null,type:E.pick.type||'',status:E.status})){
        if(old&&old!==E.pick.posterId&&S.assets) S.assets.delete(old).catch(e=>console.error(e));
        if(!E.it&&!matches({type:E.pick.type,sub:E.pick.sub,status:E.status})){F.type=F.status='';A.changed();} /* never hide what was just added */
        $('#showDlg').close();if($('#showView').open) drawShow();
      }
    }finally{E.busy=false;}
  };
  const resetShowDel=twoStep($('#sh-del'),async()=>{
    const it=E.it;if(!it||!await remove(it)) return;
    if(it.posterId&&S.assets) S.assets.delete(it.posterId).catch(e=>console.error(e));
    $('#showDlg').close();if($('#showView').open) $('#showView').close();
  });

  let shown=null;
  function drawShow(){
    const it=itemById(shown);if(!it){if($('#showView').open) $('#showView').close();return;}
    const src=posterSrc(it);
    $('#sv-title').textContent=it.title||'（未命名）';
    $('#sv-body').replaceChildren(...[src?h('img',{class:'sv-poster',src,alt:''}):null,
      subLine(it)?h('div',{class:'muted'},subLine(it)):null,badge(it),
      ...noteRows(it,'mem-note'),
      it.overview?h('p',{class:'muted sv-over'},it.overview):null,
      safeUrl(it.url)?ext(it.url,/themoviedb\.org/.test(it.url)?'在 TMDB 看详情 ↗':/bgm\.tv/.test(it.url)?'在 Bangumi 看详情 ↗':/wikipedia\.org/.test(it.url)?'在维基百科看详情 ↗':'打开链接 ↗'):null].filter(Boolean));
  }
  /* an entry saved without an intro gets it from Wikipedia the first time it is opened (same title only) */
  const tried=new Set();
  async function fillIntro(it){
    if(!it||it.overview||it.sample||!it.url||tried.has(it.id)) return;tried.add(it.id);
    try{
      const same=t=>String(t).toLowerCase().replace(/[\s:：·]/g,'');
      const w=(await searchWiki(it.title)).find(x=>same(x.title)===same(it.title));
      const now=itemById(it.id);
      if(!w||!w.overview||!now||now.overview) return;
      await S.db.doc('items/'+it.id).update({overview:w.overview});
      S.items=S.items.map(x=>x.id===it.id?{...x,overview:w.overview}:x);
      if($('#showView').open&&shown===it.id) drawShow();
    }catch(e){console.error(e);}
  }
  function openShow(id){shown=id;drawShow();if(itemById(id)&&!$('#showView').open) $('#showView').showModal();fillIntro(itemById(id));}
  $('#sv-close').onclick=()=>$('#showView').close();
  $('#sv-edit').onclick=()=>{const it=itemById(shown);if(it) editShow(it);};
  $('#showView').addEventListener('click',e=>{if(e.target===$('#showView')) $('#showView').close();});

  /* ---------- 给 app.js 用的接口 ---------- */
  function edit(it,category){
    if(A.kindOf(it?it.category:category)==='music') editList(it,category);else editShow(it,category);
  }
  return {
    section,edit,filters,filterKey,matches,bgm,posterSrc,typeOf,badge,subLine,
    open(id){const it=itemById(id);if(!it) return;if(A.kindOf(it.category)==='music') openPlayer(id);else openShow(id);},
    refresh(){if($('#playerDlg').open) drawPlayer();if($('#showView').open) drawShow();},
    closeAll(){if($('#songDlg').open) $('#songDlg').close();if(dlg.open&&!isMini()) dismiss();if($('#showView').open) $('#showView').close();}, /* music keeps playing across pages */
  };
};
