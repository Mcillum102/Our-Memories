/* 听的歌（歌单 + 唱片机）和 看的剧（海报墙）。这两类不记日期地点，也不和相册联动。
   歌曲搜索和 30 秒试听来自 iTunes Search API（免费、不用 key）；
   海报来自 TMDB（要在“设置”里填自己的 key，存在数据库里，不进仓库），没有 key 也能自己传图。 */
window.Media=function(A){
  const {S,h,$,run,toast,itemById,blobUrl,prepImage,twoStep,CUR_YEAR}=A;

  /* ---------- 搜索框的小工具：停顿一下再搜，中文输入法没选完字不搜 ---------- */
  function liveSearch(input,box,search,draw,wait){
    let timer=0,seq=0,composing=false;
    const note=t=>box.replaceChildren(h('p',{class:'muted md-note'},t));
    const go=()=>{
      clearTimeout(timer);const q=input.value.trim(),mine=++seq;
      if(!q){box.replaceChildren();return;}
      timer=setTimeout(async()=>{
        note('搜索中…');
        try{const list=await search(q);if(mine!==seq) return;if(list.length) draw(list);else note('没找到，换个写法试试（比如加上歌手或年份）。');}
        catch(e){if(mine!==seq) return;console.error(e);note(e.userText||'现在搜不到，过一会儿再试。');}
      },wait);
    };
    input.addEventListener('input',()=>{if(!composing) go();});
    input.addEventListener('compositionstart',()=>{composing=true;});
    input.addEventListener('compositionend',()=>{composing=false;go();});
    input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();go();}});
    return ()=>{clearTimeout(timer);seq++;input.value='';box.replaceChildren();};
  }

  /* ---------- iTunes（Apple 文档建议网页用 JSONP） ---------- */
  let cbN=0;
  function jsonp(url){
    return new Promise((res,rej)=>{
      const name='__it'+Date.now()+'_'+(++cbN),s=document.createElement('script');
      const done=()=>{clearTimeout(t);s.remove();window[name]=()=>{};};
      const t=setTimeout(()=>{done();rej(new Error('itunes timeout'));},9000);
      window[name]=d=>{done();res(d);};
      s.onerror=()=>{done();rej(new Error('itunes failed'));};
      s.src=url+'&callback='+name;document.head.append(s);
    });
  }
  async function searchSongs(q){
    const stores=/[\u3400-\u9fff]/.test(q)?['CN','TW','CA']:['CA','US'];
    for(const country of stores){
      const d=await jsonp('https://itunes.apple.com/search?media=music&entity=song&limit=8&country='+country+'&term='+encodeURIComponent(q));
      const list=(d&&d.results||[]).filter(r=>r.previewUrl).map(r=>({id:String(r.trackId),name:r.trackName||'',artist:r.artistName||'',
        art:(r.artworkUrl100||'').replace('100x100','300x300'),preview:r.previewUrl,url:r.trackViewUrl||''}));
      if(list.length) return list;
    }
    return [];
  }
  const youtube=s=>'https://www.youtube.com/results?search_query='+encodeURIComponent(s.name+' '+s.artist);
  const ext=(url,text,cls)=>h('a',{class:cls||'md-link',href:url,target:'_blank',rel:'noopener noreferrer',onclick:e=>e.stopPropagation()},text);
  const safeUrl=u=>/^https?:\/\//i.test(u||'')?u:'';
  const art=(src,cls)=>src?h('img',{class:cls,src,alt:'',loading:'lazy'}):h('span',{class:cls+' md-blank'},'♪');

  /* ---------- 回顾页上的卡片 ---------- */
  function playlistCard(it){
    const songs=it.songs||[],arts=songs.map(s=>s.art).filter(Boolean).slice(0,4);
    const open=()=>openPlayer(it.id);
    const el=h('div',{class:'card card-link pl-card',role:'button',tabindex:'0','aria-label':(it.title||'歌单')+'：打开唱片机',onclick:open,
        onkeydown:e=>{if(e.target===el&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open();}}},
      h('div',{class:'pl-sleeve'},h('span',{class:'pl-disc'}),
        h('span',{class:'pl-cover'+(arts.length===4?' four':'')},arts.length?arts.slice(0,arts.length===4?4:1).map(a=>h('img',{src:a,alt:'',loading:'lazy'})):'♪')),
      h('div',{class:'pl-text'},h('h3',{},it.title||'（未命名）',it.sample?h('span',{class:'tag',style:'margin-left:8px'},'示例'):null),
        it.note?h('p',{},it.note):null,
        h('div',{class:'meta'},h('span',{},songs.length+' 首'),h('span',{class:'pl-go'},songs.length?'▶ 打开唱片机':'去加歌 →'))),
      h('button',{class:'btn small edit',type:'button','aria-label':'编辑',onclick:e=>{e.stopPropagation();editList(it);}},'编辑'));
    return el;
  }
  const posterSrc=it=>it.posterId?blobUrl(it.posterId):safeUrl(it.poster);
  function posterCard(it){
    const src=posterSrc(it);
    return h('button',{class:'poster',type:'button',onclick:()=>openShow(it.id)},
      h('span',{class:'poster-img'},src?h('img',{src,alt:'',loading:'lazy'}):h('span',{},it.title||'（未命名）')),
      h('b',{},it.title||'（未命名）',it.sample?h('span',{class:'tag',style:'margin-left:6px'},'示例'):null),
      it.sub?h('small',{},it.sub):null);
  }
  function section(kind,list,category){
    const add=()=>edit(null,category);
    if(!list.length) return h('div',{class:'cards'},h('button',{class:'card card-add',type:'button',onclick:add},
      kind==='music'?'还没有歌单，点这里做一个（比如“我们的 Top 10”）':'还没有剧，点这里加一张海报'));
    return kind==='music'?h('div',{class:'cards'},list.map(playlistCard)):h('div',{class:'posters'},list.map(posterCard));
  }

  /* ---------- 唱片机 ---------- */
  const P={id:null,i:0,sig:'',audio:new Audio()};
  const au=P.audio;au.preload='none';
  const songsNow=()=>{const it=itemById(P.id);return it&&it.songs||[];};
  const deck=$('#pl-deck');
  function setPlaying(on){deck.classList.toggle('playing',on);$('#pl-play').textContent=on?'暂停':'播放';$('#pl-play').setAttribute('aria-pressed',String(on));}
  function drawNow(){
    const s=songsNow()[P.i];
    $('#pl-label').replaceChildren(s?art(s.art,'pl-art'):art('','pl-art'));
    $('#pl-name').textContent=s?s.name:'这张歌单还是空的';
    $('#pl-artist').textContent=s?s.artist:'点下面的“添加歌曲”加几首';
    $('#pl-links').replaceChildren(...(s?[safeUrl(s.url)?ext(s.url,'在 Apple Music 听完整版'):null,ext(youtube(s),'YouTube 搜这首')].filter(Boolean):[]));
    [...$('#pl-songs').children].forEach((li,i)=>li.classList.toggle('on',i===P.i));
  }
  function drawPlayer(){
    const it=itemById(P.id);
    if(!it){closePlayer();return;}
    const songs=it.songs||[],sig=JSON.stringify([it.title,it.note,songs]);
    if(sig===P.sig) return;P.sig=sig;
    $('#pl-title').textContent=it.title||'（未命名）';
    $('#pl-note').textContent=it.note||'';
    $('#pl-songs').replaceChildren(...songs.map((s,i)=>h('li',{},h('button',{type:'button',onclick:()=>play(i)},
      h('span',{class:'pl-no'},i+1),art(s.art,'pl-mini'),h('span',{class:'pl-two'},h('b',{},s.name),h('small',{},s.artist))))));
    const src=au.getAttribute('src'),k=src?songs.findIndex(s=>safeUrl(s.preview)===src):-1;
    if(k>=0) P.i=k;else if(src){au.pause();au.removeAttribute('src');$('#pl-bar').style.width='0';}
    if(P.i>=songs.length) P.i=0;
    drawNow();
  }
  function load(i){
    const s=songsNow()[i];if(!s) return false;
    P.i=i;au.src=safeUrl(s.preview);$('#pl-bar').style.width='0';drawNow();return true;
  }
  function play(i){
    if(!load(i)) return;
    const p=au.play();if(p&&p.catch) p.catch(e=>{if(e&&e.name==='NotAllowedError') toast('点一下“播放”开始');});
  }
  function step(d){const n=songsNow().length;if(n) play((P.i+d+n)%n);}
  function openPlayer(id){
    P.id=id;P.i=0;P.sig='';au.pause();au.removeAttribute('src');setPlaying(false);drawPlayer();
    if(!$('#playerDlg').open) $('#playerDlg').showModal();
    if(songsNow().length) play(0);
  }
  function closePlayer(){au.pause();if($('#playerDlg').open) $('#playerDlg').close();}
  au.addEventListener('playing',()=>setPlaying(true));
  au.addEventListener('pause',()=>setPlaying(false));
  au.addEventListener('ended',()=>{if(P.i+1<songsNow().length) play(P.i+1);else{setPlaying(false);$('#pl-bar').style.width='0';}});
  au.addEventListener('timeupdate',()=>{if(au.duration) $('#pl-bar').style.width=(au.currentTime/au.duration*100)+'%';});
  au.addEventListener('error',()=>{if($('#playerDlg').open&&au.getAttribute('src')){setPlaying(false);toast('这首试听放不出来，换一首试试');}});
  $('#pl-play').onclick=()=>{if(!au.paused){au.pause();return;}if(au.getAttribute('src')&&!au.ended){au.play().catch(()=>{});}else play(P.i);};
  $('#pl-prev').onclick=()=>step(-1);
  $('#pl-next').onclick=()=>step(1);
  $('#pl-close').onclick=closePlayer;
  $('#pl-edit').onclick=()=>{const it=itemById(P.id);if(it){au.pause();editList(it);}};
  $('#pl-add').onclick=()=>{if(itemById(P.id)){au.pause();addSongs(P.id);}};
  $('#playerDlg').addEventListener('close',()=>au.pause());
  $('#playerDlg').addEventListener('click',e=>{if(e.target===$('#playerDlg')) closePlayer();});

  /* ---------- 共用的保存 ---------- */
  async function save(it,category,data){
    const full={category,date:'',createdAt:it?it.createdAt||Date.now():Date.now(),year:it?A.yearOf(it):(S.view==='recap'?S.recapYear:CUR_YEAR),...data};
    if(it&&it.sample) full.sample=true;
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
    }),h('p',{class:'muted md-note'},'搜索和试听由 iTunes 提供'));
  },600);
  const countSongs=()=>{const it=itemById(N.id);$('#sg-count').textContent=it?'现在有 '+(it.songs||[]).length+' 首':'';};
  function addOne(id,song,undo){
    N.chain=N.chain.then(async()=>{ /* one after another, so quick taps don't overwrite each other */
      const it=itemById(id);if(!it) return;
      const songs=it.songs||[];if(songs.some(x=>x.id===song.id)) return;
      if(!await save(it,it.category,{title:it.title,note:it.note||'',songs:[...songs,song]})) undo();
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
    $('#ls-title').value=it?it.title||'':'';$('#ls-note').value=it?it.note||'':'';
    drawPicked();$('#ls-del').hidden=!it;resetListDel();
    $('#listDlg').showModal();
  }
  $('#ls-cancel').onclick=()=>$('#listDlg').close();
  $('#ls-save').onclick=async()=>{
    const title=$('#ls-title').value.trim();if(!title){toast('给歌单起个名字');return;}
    if(L.busy) return;L.busy=true;
    try{
      const id=await save(L.it,L.cat,{title,note:$('#ls-note').value.trim(),songs:L.songs});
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
  async function searchShows(q){
    const key=tmdbKey(),token=key.startsWith('eyJ'); /* v4 read token 或 v3 key 都行 */
    const r=await fetch('https://api.themoviedb.org/3/search/multi?language=zh-CN&include_adult=false&query='+encodeURIComponent(q)+(token?'':'&api_key='+encodeURIComponent(key)),
      token?{headers:{Authorization:'Bearer '+key}}:undefined);
    if(!r.ok){const e=new Error('tmdb '+r.status);if(r.status===401) e.userText='TMDB key 不对，去首页“设置”里检查一下。';throw e;}
    const d=await r.json();
    return (d.results||[]).filter(x=>(x.media_type==='tv'||x.media_type==='movie')&&x.poster_path).slice(0,8).map(x=>{
      const year=String(x.first_air_date||x.release_date||'').slice(0,4);
      return {tmdbId:x.id,title:x.name||x.title||'',sub:[year,x.media_type==='tv'?'剧集':'电影'].filter(Boolean).join(' · '),
        poster:'https://image.tmdb.org/t/p/w500'+x.poster_path,overview:x.overview||'',url:'https://www.themoviedb.org/'+x.media_type+'/'+x.id};
    });
  }
  const E={it:null,cat:'',pick:{},busy:false};
  function drawPoster(){
    const box=$('#sh-poster'),src=E.pick.posterId?blobUrl(E.pick.posterId):safeUrl(E.pick.poster);
    box.replaceChildren(...[src?h('img',{src,alt:''}):h('span',{class:'muted'},'还没有海报'),
      h('div',{class:'sh-side'},E.pick.sub?h('span',{class:'muted'},E.pick.sub):null,
        h('button',{type:'button',class:'btn small',onclick:()=>$('#sh-file').click()},src?'换成我自己的图':'上传海报'))].filter(Boolean));
  }
  const resetShowSearch=liveSearch($('#sh-q'),$('#sh-found'),searchShows,list=>{
    $('#sh-found').replaceChildren(h('div',{class:'sh-grid'},list.map(x=>h('button',{type:'button',class:'poster',onclick:()=>{
        E.pick={...x,posterId:null};$('#sh-title').value=x.title;
        if(!$('#sh-url').value.trim()||/themoviedb\.org/.test($('#sh-url').value)) $('#sh-url').value=x.url;
        resetShowSearch();drawPoster();}},
      h('span',{class:'poster-img'},h('img',{src:x.poster,alt:'',loading:'lazy'})),h('b',{},x.title),h('small',{},x.sub)))),
      h('p',{class:'muted md-note'},'This product uses the TMDB API but is not endorsed or certified by TMDB.'));
  },400);
  function editShow(it,category){
    E.it=it||null;E.cat=it?it.category:category;
    E.pick=it?{poster:it.poster||'',posterId:it.posterId||null,sub:it.sub||'',overview:it.overview||'',tmdbId:it.tmdbId||null}:{};
    $('#sh-h').textContent=it?'编辑':'添加一部剧';
    $('#sh-title').value=it?it.title||'':'';$('#sh-note').value=it?it.note||'':'';$('#sh-url').value=it?it.url||'':'';
    resetShowSearch();
    const can=!!tmdbKey();$('#sh-q-wrap').hidden=!can;$('#sh-nokey').hidden=can;
    drawPoster();$('#sh-del').hidden=!it;resetShowDel();
    $('#showDlg').showModal();
  }
  $('#sh-file').onchange=async()=>{
    const f=$('#sh-file').files[0];$('#sh-file').value='';
    if(!f||!S.assets) return;
    try{toast('上传中…');const {blob}=await prepImage(f);const up=await S.assets.upload(blob);E.pick={...E.pick,posterId:up.id,poster:''};drawPoster();toast('海报传好了');}
    catch(e){console.error(e);toast(e.message||'这张图传不上去');}
  };
  $('#sh-cancel').onclick=()=>$('#showDlg').close();
  $('#sh-save').onclick=async()=>{
    const title=$('#sh-title').value.trim();if(!title){toast('写个名字吧');return;}
    let url=$('#sh-url').value.trim();
    if(url&&!/^https?:\/\//i.test(url)) url='https://'+url;
    if(E.busy) return;E.busy=true;
    try{
      const old=E.it&&E.it.posterId;
      if(await save(E.it,E.cat,{title,note:$('#sh-note').value.trim(),url,poster:E.pick.poster||'',posterId:E.pick.posterId||null,
          sub:E.pick.sub||'',overview:E.pick.overview||'',tmdbId:E.pick.tmdbId||null})){
        if(old&&old!==E.pick.posterId&&S.assets) S.assets.delete(old).catch(e=>console.error(e));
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
      it.sub?h('div',{class:'muted'},it.sub):null,
      it.note?h('p',{class:'mem-note'},it.note):null,
      it.overview?h('p',{class:'muted sv-over'},it.overview):null,
      safeUrl(it.url)?ext(it.url,/themoviedb\.org/.test(it.url)?'在 TMDB 看详情 ↗':'打开链接 ↗'):null].filter(Boolean));
  }
  function openShow(id){shown=id;drawShow();if(itemById(id)&&!$('#showView').open) $('#showView').showModal();}
  $('#sv-close').onclick=()=>$('#showView').close();
  $('#sv-edit').onclick=()=>{const it=itemById(shown);if(it) editShow(it);};
  $('#showView').addEventListener('click',e=>{if(e.target===$('#showView')) $('#showView').close();});

  /* ---------- 给 app.js 用的接口 ---------- */
  function edit(it,category){
    if(A.kindOf(it?it.category:category)==='music') editList(it,category);else editShow(it,category);
  }
  return {
    section,edit,
    open(id){const it=itemById(id);if(!it) return;if(A.kindOf(it.category)==='music') openPlayer(id);else openShow(id);},
    refresh(){if($('#playerDlg').open) drawPlayer();if($('#showView').open) drawShow();},
    closeAll(){if($('#songDlg').open) $('#songDlg').close();closePlayer();if($('#showView').open) $('#showView').close();},
  };
};
