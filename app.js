/* 我们的回忆 — app logic. Data lives in the artifact db (photos, items, quiz, notes, wishes, settings) and photo files in assets. */
(function(){
'use strict';
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
function h(tag,props,...kids){
  const e=document.createElement(tag);
  const list=Object.entries(props||{});
  if(props&&props.loading) list.sort((a,b)=>(b[0]==='loading')-(a[0]==='loading')); /* before src, or the image is fetched at once */
  for(const [k,v] of list){
    if(v==null||v===false) continue;
    if(k==='class') e.className=v;
    else if(k==='style') e.style.cssText=v;
    else if(k.startsWith('on')) e.addEventListener(k.slice(2),v);
    else e.setAttribute(k,v===true?'':v);
  }
  for(const kid of kids.flat(Infinity)){
    if(kid==null||kid===false) continue;
    e.append(kid.nodeType?kid:document.createTextNode(String(kid)));
  }
  return e;
}
const T=window.Themes,FX=window.FX;
const REDUCE=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches);
const Pref={
  get(k,d){try{const v=localStorage.getItem('mem.'+k);return v==null?d:JSON.parse(v);}catch(e){return d;}},
  set(k,v){try{localStorage.setItem('mem.'+k,JSON.stringify(v));}catch(e){}}
};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rnd=(a,b)=>a+Math.random()*(b-a);
function hash(str){let x=0;str=String(str);for(let i=0;i<str.length;i++)x=(x*31+str.charCodeAt(i))|0;return Math.abs(x);}
function rot(id){return ((hash(id)%70)-35)/10;}
function countUp(el,to,dur,from,fmt){
  from=from||0;fmt=fmt||(v=>Math.round(v));
  if(!el) return;
  if(REDUCE||!dur){el.textContent=fmt(to);return;}
  const t0=performance.now();
  (function f(t){const k=Math.min(1,(t-t0)/dur),e=1-Math.pow(1-k,3);el.textContent=fmt(from+(to-from)*e);if(k<1)requestAnimationFrame(f);})(t0);
}
function center(el){const r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];}

/* ---------- constants & state ---------- */
/* This year, and the year the home button replays: through January that is still last year (and 回顾 opens on it
   while the new year is empty). Read again when the date turns over (newDay), so a page left open over New Year's
   Eve does not stay in the old year. */
let CUR_YEAR,LOOK_BACK;
function readClock(){const d=new Date();CUR_YEAR=d.getFullYear();LOOK_BACK=d.getMonth()===0?CUR_YEAR-1:CUR_YEAR;}
readClock();
const DEFAULT_CATS=['我们的经历','吃的东西','听的歌','看的剧','纪念日'];
const MC_SECONDS=60;
const S={rev:0,db:null,assets:null,dbState:'connecting',photos:[],trash:[],quizlog:[],items:[],quiz:[],notes:[],thoughts:[],wishes:[],settings:{},loaded:{},
  view:'home',albumItem:null,albumYear:'all',albumMode:'wall',recapYear:CUR_YEAR,recapMonth:null,slow:false,uploading:'',sel:null,
  theme:'day',themeMode:Pref.get('theme','auto'),fxOn:Pref.get('fx',!REDUCE)};

/* ---------- small helpers ---------- */
/* Enter that only picks a candidate in a Chinese input method is not a real Enter (Safari reports it as keyCode 229) */
const enterKey=e=>e.key==='Enter'&&!e.isComposing&&e.keyCode!==229;
function isoDate(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function yearOf(r){const y=parseInt(String(r.date||'').slice(0,4),10);return y>1900?y:r.year||new Date(r.createdAt||Date.now()).getFullYear();}
function fmtDay(s){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');return m?(+m[2])+'月'+(+m[3])+'日':'';}
function fmtFull(s){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');return m?m[1]+'.'+m[2]+'.'+m[3]:'';}
/* a memory can cover several days, in a row or not: dates holds them all (only when more than one), date is the first */
function daysOf(it){
  if(isGroup(it)){const d=[...new Set([...kidsOf(it.id).flatMap(daysOf),...S.photos.filter(p=>(p.itemIds||[]).includes(it.id)).map(p=>p.date).filter(Boolean)])].sort();if(d.length) return d;}
  return it.dates&&it.dates.length?it.dates:it.date?[it.date]:[];
}
/* 合集: an entry with group:true that holds other entries of its section (they carry parent: its id). Its days, places and photos are theirs. */
function isGroup(it){return !!(it&&it.group);}
function parentOf(it){const g=it&&it.parent&&!it.group?S.items.find(x=>x.id===it.parent):null;return isGroup(g)&&g.category===it.category?g:null;}
function kidsOf(id){return S.items.filter(i=>i.parent===id&&parentOf(i)).sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||(a.createdAt||0)-(b.createdAt||0));}
const groupsIn=c=>S.items.filter(i=>isGroup(i)&&i.category===c).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
const real=l=>l.filter(i=>!isGroup(i)),topOf=l=>l.filter(i=>!parentOf(i));
const firstDay=it=>String(daysOf(it)[0]||'');
const dayNo=s=>Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))/864e5;
const dayStr=n=>new Date(n*864e5).toISOString().slice(0,10);
const dateFields=list=>{const d=[...new Set(list.filter(Boolean))].sort();return d.length>1?{date:d[0],dates:d}:{date:d[0]||isoDate(new Date())};};
/* the same thing done several times: visits=[{date,place,placeId}], one tag, each time with its own day and place */
const visitsOf=it=>it&&it.visits&&(it.visits.length>1||it.visits.some(v=>v.note))?it.visits:[];
function fmtDays(it,full){
  const f=full?fmtFull:fmtDay,runs=[],days=daysOf(it),vis=visitsOf(it);
  if(vis.length) return vis.slice(0,4).map(v=>f(v.date)).join('、')+(vis.length>4?' 等':'')+' · 共 '+vis.length+' 次';
  for(const d of days){const r=runs[runs.length-1];if(r&&dayNo(d)-dayNo(r[1])===1) r[1]=d;else runs.push([d,d]);}
  const text=runs.slice(0,4).map(([p,q])=>p===q?f(p):f(p)+' – '+f(q)).join('、')+(runs.length>4?' 等':'');
  return days.length>1?text+' · 共 '+days.length+' 天':text;
}
const inYear=(it,y)=>isGroup(it)?daysOf(it).some(d=>+d.slice(0,4)===y):it.dates&&it.dates.length?it.dates.some(d=>+d.slice(0,4)===y):yearOf(it)===y;
const inMonth=(it,y,m)=>isGroup(it)?daysOf(it).some(d=>+d.slice(0,4)===y&&+d.slice(5,7)-1===m):it.dates&&it.dates.length?it.dates.some(d=>+d.slice(0,4)===y&&+d.slice(5,7)-1===m):monthOf(it)===m;
function blobUrl(id){return window.claude&&window.claude.blobUrl?window.claude.blobUrl(id):'';}
/* the small copy for lists and cards; the photo itself until its small copy exists */
function thumbUrl(id){return id&&window.claude&&window.claude.thumbUrl&&window.claude.thumbUrl(id)||blobUrl(id);}
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function cats(){
  const ren=S.settings.catNames||{};
  const out=DEFAULT_CATS.map(c=>ren[c]||c);
  for(const c of (S.settings.cats||[])) if(c&&!out.includes(c)) out.push(c);
  for(const it of S.items) if(it.category&&!out.includes(it.category)) out.push(it.category);
  return out;
}
/* 听的歌 / 看的剧 are their own kind: no date or place, and photos are never tagged with them */
function kindOf(c){const ren=S.settings.catNames||{};return c===(ren[DEFAULT_CATS[2]]||DEFAULT_CATS[2])?'music':c===(ren[DEFAULT_CATS[3]]||DEFAULT_CATS[3])?'show':'';}
/* 吃的东西 and 纪念日 are about the photo: an entry starts from one, and the tags of each section stay apart */
const catNow=i=>(S.settings.catNames||{})[DEFAULT_CATS[i]]||DEFAULT_CATS[i];
const isFood=c=>c===catNow(1),isDay=c=>c===catNow(4),photoFirst=c=>isFood(c)||isDay(c);
const photoCats=()=>cats().filter(c=>!kindOf(c));
function catColor(name){const i=cats().indexOf(name);return 'var(--c'+(((i<0?0:i)%6)+1)+')';}
let toastT;
/* Messages used to sit under any open window (a window is drawn above the whole page), so "写个名称吧" and the like
   were never seen. Now the message is lifted above the windows each time it shows. */
function toast(msg,ms){
  const t=$('#toast');t.textContent=msg;
  if(t.showPopover){if(!t.popover) t.popover='manual';try{if(t.matches(':popover-open')) t.hidePopover();t.showPopover();}catch(e){}}
  else{const top=[...document.querySelectorAll('dialog[open]')].filter(d=>d.matches(':modal')).pop();if((top||document.body)!==t.parentNode) (top||document.body).append(t);}
  t.classList.remove('show');void t.offsetWidth;t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('show'),ms||3600);
}
document.addEventListener('close',e=>{const t=$('#toast');if(t&&e.target&&e.target!==document.body&&e.target.contains&&e.target.contains(t)) document.body.append(t);},true);
/* say what is missing, and show where: the field glows and comes into view */
function need(el,msg){
  toast(msg);if(!el) return;
  el.classList.remove('need');void el.offsetWidth;el.classList.add('need');setTimeout(()=>el.classList.remove('need'),2400);
  try{el.scrollIntoView({block:'center',behavior:REDUCE?'auto':'smooth'});}catch(e){}
  if(/INPUT|TEXTAREA/.test(el.tagName)) try{el.focus({preventScroll:true});}catch(e){}
}
function errMsg(e){
  const c=e&&e.code;
  if(c==='invalid_argument') return '保存失败：你可能没有编辑权限，或内容有误';
  if(c==='quota_exceeded') return '云端存储已满，先删掉一些再试';
  if(c==='too_large') return '文件太大了';
  if(c==='unsupported_type') return e.message||'这种文件格式不支持';
  if(c==='quota_or_state') return '存储空间已满或页面不可用';
  if(c==='rate_limited'||c==='resource_exhausted') return '操作太频繁，稍等一下再试';
  if(!navigator.onLine||/failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(String(e&&e.message))) return '网络好像断了，连上以后再试一次';
  return '出错了，请稍后再试';
}
async function run(fn,okMsg){
  if(!S.db){toast('云端还没连上，暂时不能保存');return false;}
  try{await fn();if(okMsg)toast(okMsg);return true;}
  catch(e){console.error(e);toast(errMsg(e));return false;}
}
/* 保存 in a window over a record that is already there writes only what was changed in that window, on top of what
   the database holds now, so what the other one saved meanwhile stays. */
const blank=v=>v===undefined||v===null||v==='';
const sameData=(a,b)=>a===b||(blank(a)&&blank(b))||(!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)&&
  [...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>sameData(a[k],b[k]))); /* the database does not keep the order of keys */
const copyOf=it=>{const o=JSON.parse(JSON.stringify(it));delete o.id;return o;};
const TOGETHER=[['date','dates','visits'],['place','placeId','lat','lng'],['poster','posterId']]; /* these only make sense as one */
const groupOf=k=>TOGETHER.find(g=>g.includes(k))||[k];
/* one song list changed on both phones: what either added stays, what either took out goes, the order is the saver's */
function mergeList(base,mine,theirs){
  const ids=l=>new Set(l.map(x=>x.id)),was=ids(base),now=ids(theirs),my=ids(mine);
  return [...mine.filter(x=>now.has(x.id)||!was.has(x.id)),...theirs.filter(x=>!was.has(x.id)&&!my.has(x.id))];
}
/* orig: the record when the window opened; base: the window as it first read; mine: as it reads now; theirs: the
   record now. clash: what was changed on both sides, differently. */
function mergeForm(orig,base,mine,theirs){
  const data={...theirs},clash=[],seen=new Set();
  for(const key of new Set([...Object.keys(base),...Object.keys(mine)])){
    if(seen.has(key)) continue;
    const g=groupOf(key);g.forEach(k=>seen.add(k));
    if(g.every(k=>sameData(base[k],mine[k]))) continue; /* not touched in this window */
    if(key==='songs'){data.songs=mergeList(base.songs||[],mine.songs||[],theirs.songs||[]);continue;}
    if(g.some(k=>!sameData(orig[k],theirs[k]))&&g.some(k=>!sameData(theirs[k],mine[k]))) clash.push(g[0]);
    for(const k of g){if(mine[k]===undefined) delete data[k];else data[k]=mine[k];}
  }
  return {data,clash};
}
function clashText(clash,theirs){
  const NAMES={title:'名称',date:'日期',place:'地点',category:'分类',parent:'所在的合集',url:'链接',status:'状态',type:'类型',poster:'海报'};
  const name=k=>k==='note'?whoName(0)+'写的话':k==='note2'?whoName(1)+'写的话':NAMES[k]||'内容';
  const now=clash.length===1&&['title','note','note2','place'].includes(clash[0])?String(theirs[clash[0]]||''):'';
  return '对方刚刚也改了'+[...new Set(clash.map(name))].join('、')+(now?'（现在是「'+(now.length>20?now.slice(0,20)+'…':now)+'」）':'')+'。再点一次保存用你这里写的，想留对方的就点取消。';
}
/* edit: {orig, base} kept from when the window opened. Gives what is stored now, or null (and says why) to leave the window open. */
async function saveForm(id,edit,mine){
  let theirs=null,clash=[],gone=false,saved=null;
  const ok=await run(async()=>{
    saved=await S.db.doc('items/'+id).change(old=>{
      theirs=old;clash=[];gone=!old&&!edit.gone;
      if(!old) return gone?undefined:mine; /* deleted meanwhile: said first, a second 保存 puts it back */
      const m=mergeForm(edit.orig,edit.base,mine,old);clash=m.clash;
      return clash.length?undefined:m.data;
    });
  },'');
  if(!ok) return null;
  if(gone){edit.gone=true;toast('这条刚刚被删掉了。再点一次保存，会按你这里写的重新建回来。',6000);return null;}
  if(clash.length){for(const k of clash.flatMap(groupOf)) edit.orig[k]=theirs[k];toast(clashText(clash,theirs),6000);return null;}
  return saved;
}
function twoStep(btn,action){
  let armed=false,t;const orig=btn.textContent;
  function reset(){armed=false;clearTimeout(t);btn.textContent=orig;btn.classList.remove('armed');}
  btn.addEventListener('click',()=>{
    if(!armed){armed=true;btn.textContent='再点一次确认';btn.classList.add('armed');t=setTimeout(reset,3000);return;}
    reset();action();
  });
  return reset;
}
['lb','quizDlg','qsetDlg','pickDlg','siteDlg','noteDlg'].forEach(id=>{const d=$('#'+id);d.addEventListener('click',e=>{if(e.target===d)d.close();});});

/* sound (tiny synth, off by default) */
const Snd={on:Pref.get('sound',false),ctx:null,
  play(kind){
    if(!this.on) return;
    try{
      this.ctx=this.ctx||new (window.AudioContext||window.webkitAudioContext)();
      const c=this.ctx,t=c.currentTime;
      const seq={ok:[[660,0],[880,.09],[1100,.18]],bad:[[220,0],[165,.14]],tick:[[760,0]],pop:[[520,0],[780,.06]],go:[[880,0],[1320,.12]]}[kind]||[];
      for(const [f,d] of seq){
        const o=c.createOscillator(),g=c.createGain();o.type=kind==='bad'?'sawtooth':'sine';o.frequency.value=f;
        g.gain.setValueAtTime(.0001,t+d);g.gain.exponentialRampToValueAtTime(.1,t+d+.01);g.gain.exponentialRampToValueAtTime(.0001,t+d+.2);
        o.connect(g);g.connect(c.destination);o.start(t+d);o.stop(t+d+.22);
      }
    }catch(e){}
  }};

/* changes on the page are animated with the browser's view transitions; where they are missing, or effects are off, fn just runs */
let vtNow=null;
function morph(kind,fn){
  const root=document.documentElement;
  if(REDUCE||!S.fxOn||document.hidden||!document.startViewTransition){fn();return Promise.resolve();}
  root.dataset.vt=kind;let ran=false;const once=()=>{if(!ran){ran=true;fn();}};
  try{
    const t=vtNow=document.startViewTransition(once),end=()=>{if(vtNow===t){vtNow=null;delete root.dataset.vt;}};
    t.ready.catch(()=>{});t.updateCallbackDone.catch(e=>console.error(e));return t.finished.then(end,end);
  }catch(e){delete root.dataset.vt;once();return Promise.resolve();}
}
/* a picture grows out of where it was tapped: from is the small one, to() finds the large one once fn has run */
function grow(from,fn,to){
  if(from) from.style.viewTransitionName='hero';
  let big=null;
  return morph('hero',()=>{if(from) from.style.viewTransitionName='';fn();big=to();if(big) big.style.viewTransitionName='hero';})
    .then(()=>{if(from) from.style.viewTransitionName='';if(big) big.style.viewTransitionName='';});
}
/* posters slide to their new places when the list is filtered or unfolded */
function glide(fn){
  const mark=on=>$$('#v-recap .posters>.poster').filter(e=>!e.hidden).slice(0,48).forEach(e=>{e.style.viewTransitionName=on?'po-'+e.dataset.id:'';});
  mark(true);
  return morph('glide',()=>{mark(false);fn();mark(true);}).then(()=>mark(false));
}

/* scroll reveal */
let io=null;
function reveal(root){
  const els=$$('.rv',root);
  if(!('IntersectionObserver' in window)||REDUCE){els.forEach(e=>e.classList.add('in'));return;}
  io=io||new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}}),{threshold:.06,rootMargin:'0px 0px -4% 0px'});
  els.forEach(e=>{if(!e.classList.contains('in'))io.observe(e);});
}
function mount(id,anim){const v=$('#'+id);v.classList.toggle('still',!anim);v.replaceChildren();return v;}

/* ---------- derived data ---------- */
const takenKey=p=>String(p.date||'')+' '+String(p.time||'');
function sortedPhotos(){return [...S.photos].sort((a,b)=>takenKey(b).localeCompare(takenKey(a))||(b.createdAt||0)-(a.createdAt||0));}
/* a quiz set (题集) is a quiz doc with kind:'set'; its questions carry setId */
function quizSets(){return S.quiz.filter(q=>q.kind==='set').sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));}
function setQuestions(id){return S.quiz.filter(q=>q.kind!=='set'&&q.setId===id).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));}
function sortedQuiz(){return setQuestions(Q.open);}
const TX_DEFAULT={"quiz_title": "趣味问答", "quiz_subtitle": "点开一张封面，开始那一组问答。", "set_intro": "{n} 题 · 满分 {max}。四选一有 1 分钟倒计时，答得越快分越高；猜数字拖滑块，越接近越高；填空写对拿满分；有提示的题可以点开看，但得分减半；连对还有加成。", "start": "开始答题", "shuffle": "打乱顺序", "countdown": "3|2|1|GO", "progress": "第 {n} / {total} 题 · {type}", "type_mc": "四选一", "type_num": "猜数字", "type_text": "填空", "score": "得分 {score}", "streak": "连对 ×{streak}", "hint": "提示：{hint}", "hint_btn": "💡 看提示（得分减半）", "hint_note": "（用了提示，得分减半）", "submit": "就这个了", "text_placeholder": "写下你的答案", "text_empty": "先写点什么", "right": "答对了！", "wrong": "答错了", "timeup": "时间到", "text_wrong": "不对哦", "num_exact": "猜中了！", "num_close": "很接近！差 {diff}", "num_far": "差 {diff}", "mc_line": "正确答案：{answer}", "num_line": "答案是 {answer}，你选的是 {guess}。", "text_line": "正确答案：{answer}　你写的是：{guess}", "bonus": "（含连对加成 {bonus}）", "next": "下一题", "see_result": "看结果", "done": "答完了", "max_line": "满分 {max}（不含连对加成）", "again": "再来一次", "back": "回到题目列表"};
function tx(key,vars){
  const own=window.TEXTS&&typeof window.TEXTS[key]==='string'?window.TEXTS[key]:TX_DEFAULT[key];
  return String(own==null?key:own).replace(/\{(\w+)\}/g,(m,k)=>vars&&k in vars?vars[k]:m);
}
function typeLabel(q){return tx('type_'+(q.type==='num'||q.type==='text'?q.type:'mc'));}
function textAnswers(q){return (Array.isArray(q.answers)&&q.answers.length?q.answers:[q.answer]).map(x=>String(x==null?'':x).trim()).filter(Boolean);}
function normText(x){return String(x).normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'');}
function textMatch(input,q){
  const g=normText(input);if(!g) return false;
  return textAnswers(q).some(a=>{const n=normText(a);return n&&(g===n||(n.length>=2&&g.includes(n)));});
}
/* the first recap is one whole year; every later year unlocks month by month, on the 1st */
const FIRST_YEAR=2026;
const monthOpen=(y,m)=>Date.now()>=new Date(y,m,1).getTime();
function monthOf(r){const d=String(r.date||'');return d.length>=7?+d.slice(5,7)-1:new Date(r.createdAt||Date.now()).getMonth();}
function years(){
  const set=new Set([CUR_YEAR,FIRST_YEAR,FIRST_YEAR+1]);
  if(new Date().getMonth()===11) set.add(CUR_YEAR+1); /* next year's page appears in December */
  S.photos.forEach(p=>set.add(yearOf(p)));S.items.forEach(i=>{set.add(yearOf(i));daysOf(i).forEach(d=>set.add(+d.slice(0,4)));});
  return [...set].sort((a,b)=>b-a);
}
function isSealed(n){return !!n.sealUntil&&n.sealUntil>isoDate(new Date());}

/* ---------- theme ---------- */
function activeTheme(){return S.themeMode==='auto'?T.autoTheme(new Date()):S.themeMode;}
function applyTheme(rerender){
  const k=activeTheme();S.theme=k;
  document.documentElement.dataset.theme=k;
  { /* native controls (the calendar icon in date boxes) follow a dark or light theme */
    const c=document.createElement('canvas').getContext('2d');c.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--surface').trim()||'#fff';c.fillRect(0,0,1,1);
    const [r,g,b]=c.getImageData(0,0,1,1).data;document.documentElement.classList.toggle('dark',r*.3+g*.59+b*.11<110);
    const bg=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),meta=document.querySelector('meta[name="theme-color"]');
    if(bg&&meta) meta.setAttribute('content',bg); /* the browser's bar above the page takes the theme's colour */
  }
  FX.setTheme(k,T.THEMES[k]);FX.enable(S.fxOn);
  if(window.Scene3D) Scene3D.setAnimate(S.fxOn);
  renderThemePanel();
  if(rerender&&S.view==='home') renderHome(true);
}
function renderThemePanel(){
  const g=$('#tp-grid');g.replaceChildren();
  const rows=[['auto','自动',null],...T.ORDER.map(k=>[k,T.THEMES[k].name,T.THEMES[k].swatch])];
  rows.forEach(([k,name,sw])=>{
    g.append(h('button',{class:'tp-i'+(S.themeMode===k?' on':''),type:'button',onclick:e=>{
      const st=document.documentElement.style,[x,y]=center(e.currentTarget);st.setProperty('--vx',x+'px');st.setProperty('--vy',y+'px');
      S.themeMode=k;Pref.set('theme',k);Snd.play('pop');morph('theme',()=>applyTheme(true)).then(()=>FX.confetti(innerWidth/2,innerHeight-110,50));}},
      h('span',{class:'tp-sw',style:sw?'background:linear-gradient(135deg,'+sw[0]+' 50%,'+sw[1]+' 50%)':'background:conic-gradient(#c8553d,#f2b84b,#7bd389,#7fd4ff,#e0457b,#c8553d)'}),name));
  });
  $('#tp-fx').checked=S.fxOn;$('#tp-snd').checked=Snd.on;
  const auto=T.THEMES[T.autoTheme(new Date())].name;
  $('#tp-note').textContent=S.themeMode==='auto'?'自动模式：今天按节日选了「'+auto+'」。':'已固定为「'+T.THEMES[S.themeMode].name+'」，选「自动」会跟着节日走。';
}
function themePanel(open){
  const p=$('#themePanel');if(open===!p.hidden) return;
  p.hidden=!open;$('#theme-btn').setAttribute('aria-expanded',String(open));
  if(open) bkOpen('themePanel',()=>themePanel(false));else bkClosed('themePanel');
}
$('#theme-btn').onclick=e=>{themePanel($('#themePanel').hidden);e.stopPropagation();};
document.addEventListener('click',e=>{
  const p=$('#themePanel');if(p.hidden) return;
  const path=e.composedPath?e.composedPath():[];
  if(!path.includes(p)&&!path.includes($('#theme-btn'))) themePanel(false);
});
$('#tp-fx').onchange=()=>{S.fxOn=$('#tp-fx').checked;Pref.set('fx',S.fxOn);FX.enable(S.fxOn);if(window.Scene3D)Scene3D.setAnimate(S.fxOn);};
$('#tp-snd').onchange=()=>{Snd.on=$('#tp-snd').checked;Pref.set('sound',Snd.on);Snd.play('pop');};
/* The page can stay open over midnight, or sleep in a pocket through it. Once the date has turned: read the year
   again, then let the automatic theme follow and draw the page again (that part waits while something is typed). */
let TODAY=new Date().toDateString(),STALE=false;
function newDay(){
  const now=new Date().toDateString();
  if(now!==TODAY){
    TODAY=now;STALE=true;
    const was=CUR_YEAR;readClock();
    if(!S.recapPicked&&S.recapYear===was) S.recapYear=CUR_YEAR;
  }
  if(!STALE) return;
  const a=document.activeElement,wish=$('#wish-in');
  if((a&&a.matches('input,textarea'))||(wish&&wish.value)) return;
  STALE=false;
  if(S.themeMode==='auto'&&activeTheme()!==S.theme) applyTheme(false);else renderThemePanel();
  rerender();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden) newDay();});
setInterval(newDay,20e3);

/* ---------- header ---------- */
function renderHeader(){
  const title=S.settings.title||'我们的回忆';
  $('#brand-title').textContent=title;document.title=title;
  const st=$('#status'),txt=st.querySelector('span');st.className='status';
  if(S.dbState==='connecting') txt.textContent='连接云端中…';
  else if(S.dbState==='none'){st.classList.add('bad');txt.textContent='云端未连接';}
  else if(!navigator.onLine){st.classList.add('bad');txt.textContent='网络断开了';}
  else if(S.slow){st.classList.add('bad');txt.textContent='云端响应较慢';}
  else{st.classList.add('ok');txt.textContent='云端已连接';}
  const b=$('#banner');
  if(S.dbState==='none'){b.hidden=false;b.textContent='当前这个视图连不上云端存储（可能需要登录，或没有权限），所以内容不会保存。用有权限的账号打开就好了。';}
  else if(S.slow){b.hidden=false;b.textContent='云端回应有点慢，你看到的内容可能不是最新的。';}
  else b.hidden=true;
  $$('#nav a').forEach(a=>a.classList.toggle('on',a.dataset.v===S.view));
}

/* ---------- polaroids ---------- */
function photoTag(p){
  const tags=tagsOf(p);if(!tags.length) return null;
  const first=S.view==='album'&&tags.includes(S.albumItem)?S.albumItem:tags[0];
  return h('span',{class:'ptag',role:'link','aria-label':'回到回顾',onpointerdown:e=>e.stopPropagation(),
    onclick:e=>{e.stopPropagation();goMemory(first);}},'# '+itemById(first).title+(tags.length>1?' +'+(tags.length-1):'')+' ›');
}
const zoomLB=(el,id,list)=>grow($('img',el),()=>openLB(id,list),()=>$('#lb-img'));
function polaroid(p,list,opts){
  opts=opts||{};
  const src=thumbUrl(p.assetId);
  const el=h('button',{class:'pol'+(opts.sm?' sm':'')+(opts.sq?' sq':'')+(opts.cls?' '+opts.cls:''),type:'button',style:'--rot:'+rot(p.id)+'deg','aria-label':p.caption||'查看照片'},
    h('span',{class:'tape'}),
    src?h('img',{src,alt:p.caption||'',loading:'lazy',draggable:'false',width:p.w||null,height:p.h||null}):null,
    h('span',{class:'pcap'},opts.plain?p.caption||'':p.caption||p.place||fmtFull(p.date)||''),
    opts.pick?h('span',{class:'pick','aria-hidden':'true'},'✓'):opts.plain?null:photoTag(p));
  if(opts.pick){
    const paint=()=>{const on=opts.pick.has(p.id);el.classList.toggle('sel',on);el.setAttribute('aria-pressed',String(on));};
    paint();el.addEventListener('click',()=>{if(opts.pick.has(p.id))opts.pick.delete(p.id);else opts.pick.add(p.id);paint();drawSelBar();});
  }else el.addEventListener('click',()=>zoomLB(el,p.id,list));
  return el;
}
/* ---------- home ---------- */
const JAR_SVG=`<svg viewBox="0 0 200 250" aria-hidden="true">
<defs><linearGradient id="jg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".5" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity=".35"/></linearGradient></defs>
<rect class="slip" x="58" y="170" width="46" height="30" rx="3" fill="#ffe27a" style="--r:-14deg;animation-delay:-.3s"/>
<rect class="slip" x="100" y="176" width="44" height="30" rx="3" fill="#ffb3c1" style="--r:10deg;animation-delay:-1.1s"/>
<rect class="slip" x="74" y="140" width="42" height="28" rx="3" fill="#a9e2c4" style="--r:6deg;animation-delay:-1.9s"/>
<rect class="slip" x="112" y="142" width="40" height="28" rx="3" fill="#a9d4f5" style="--r:-8deg;animation-delay:-.7s"/>
<rect class="slip" x="52" y="132" width="38" height="26" rx="3" fill="#d9c2f2" style="--r:16deg;animation-delay:-2.4s"/>
<rect class="slip" x="86" y="112" width="44" height="28" rx="3" fill="#ffd0a1" style="--r:-4deg;animation-delay:-1.5s"/>
<path d="M44 54 Q30 72 30 102 V200 Q30 234 64 234 H136 Q170 234 170 200 V102 Q170 72 156 54Z" fill="url(#jg)" stroke="currentColor" stroke-opacity=".35" stroke-width="3"/>
<path d="M45 84 V190" stroke="#fff" stroke-opacity=".5" stroke-width="5" stroke-linecap="round"/>
<rect x="50" y="28" width="100" height="28" rx="7" fill="var(--accent)"/><rect x="50" y="28" width="100" height="8" rx="4" fill="#fff" opacity=".25"/>
<rect x="68" y="196" width="64" height="26" rx="5" fill="#fffefb" opacity=".85"/>
<text x="100" y="215" text-anchor="middle" font-family="Ma Shan Zheng,KaiTi,cursive" font-size="20" fill="#5a4a3a">回忆</text>
</svg>`;

/* the 3D hero (three.js, about 600 KB) is fetched only for a signed-in member, once the home page is shown; the
   drawn scene stands in until then, and nothing is downloaded behind the sign-in screen */
let s3d=null;
function need3D(){
  const add=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.append(s);});
  const member=()=>window.claude&&window.claude.use?window.claude.use('db'):null; /* settles once someone is signed in */
  return s3d||(s3d=Promise.resolve(member()).then(()=>add('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js')).then(()=>add('scene3d.js')).then(()=>{if(window.Scene3D) Scene3D.setAnimate(S.fxOn);}));
}
function mount3D(scene,k,now){
  const go=fresh=>{
    if(!window.Scene3D||(fresh&&!scene.isConnected)) return; /* a later visit mounts it before the page is put in, as it always did */
    const urls=sortedPhotos().slice(0,3).map(p=>thumbUrl(p.assetId)).filter(Boolean);
    if(!Scene3D.mount(scene,k,{year:now.getMonth()===11?CUR_YEAR+1:CUR_YEAR,photos:urls})){scene.classList.remove('pre3d');return;}
    scene.append(h('div',{class:'scene-hint'},'拖一拖，转一转'));
    if(fresh){scene.classList.add('x3d');setTimeout(()=>scene.classList.remove('x3d'),900);} /* the drawing fades into the 3D one */
  };
  if(window.Scene3D) go(false);
  else need3D().then(()=>go(true),()=>scene.classList.remove('pre3d'));
}
/* still on its way from the cloud: show a placeholder, not an empty page or a 0 */
const waiting=k=>S.dbState==='connecting'||(S.dbState==='ok'&&!S.loaded[k]);
function statEl(n,label,k){return h('div',{class:'stat tilt rv'},waiting(k||'items')?h('b',{class:'wait'},'…'):h('b',{'data-n':n},0),h('span',{},label));}

/* 首页精选: one thing worth another look, right under the title. First what happened on this very day in an earlier year,
   then the days around it (and it says so), otherwise the newest entry. The words and the photos of one entry make one
   card, a 合集 counts as one, and only the first card is open: what else there is that day waits in short rows, by year. */
const agoText=n=>n===1?'一年前':n===2?'两年前':n+' 年前';
const oldFirst=(a,b)=>takenKey(a).localeCompare(takenKey(b))||(a.createdAt||0)-(b.createdAt||0);
const ownersOf=p=>tagsOf(p).map(itemById).filter(i=>!kindOf(i.category)); /* the entries a photo belongs to */
function pastDays(now,reach){
  const today=isoDate(now),t=dayNo(today),cards=new Map();
  const near=d=>{ /* n: years ago; off: days away from that year's today */
    if(!/^\d{4}-\d\d-\d\d$/.test(d||'')||+d.slice(0,4)>=CUR_YEAR) return null;
    const n=Math.round((t-dayNo(d))/365.25),off=d.slice(5)===today.slice(5)?0:Math.max(1,Math.abs(dayNo(d)-Date.UTC(now.getFullYear()-n,now.getMonth(),now.getDate())/864e5));
    return n>0&&off<=reach?{n,off}:null;
  };
  const put=(it,d,p)=>{
    const x=near(d);if(!x) return;
    const up=it?parentOf(it):null,top=up||it||null,key=(top?top.id:'')+' '+x.n;
    let c=cards.get(key);if(!c) cards.set(key,c={it:top,n:x.n,off:x.off,day:d,kids:[],photos:[]});
    if(x.off<c.off||(x.off===c.off&&d<c.day)){c.off=x.off;c.day=d;}
    if(up&&!c.kids.includes(it)) c.kids.push(it);if(p&&!c.photos.includes(p)) c.photos.push(p);
  };
  real(S.items).filter(i=>!kindOf(i.category)).forEach(i=>daysOf(i).forEach(d=>put(i,d)));
  S.photos.forEach(p=>{const own=ownersOf(p);(own.length?own:[null]).forEach(i=>put(i,p.date,p));});
  const rich=c=>(c.photos.length?2:0)+(c.it&&(c.it.note||c.it.note2)?2:0)+(c.it&&!isFood(c.it.category)?1:0);
  return [...cards.values()].map(c=>{
    if(c.kids.length===1){c.it=c.kids[0];c.kids=[];} /* one thing out of a 合集 stands for itself */
    c.photos=c.photos.length||!c.it?c.photos.sort(oldFirst):front(c.it,photosOf(c.it.id)); /* none from that day: the entry's own */
    return c;
  }).sort((a,b)=>a.off-b.off||rich(b)-rich(a)||a.n-b.n);
}
function newestCard(){
  const late=(a,b)=>(b.createdAt||0)-(a.createdAt||0),p=[...S.photos].sort(late)[0];
  let it=real(S.items).filter(i=>!kindOf(i.category)).sort(late)[0];if(!it&&!p) return null;
  if(p&&(!it||(p.createdAt||0)>(it.createdAt||0))) it=ownersOf(p)[0]||null; /* photos just added to something older count as well */
  return {it,n:0,kids:[],day:it?'':p.date,photos:it?front(it,photosOf(it.id)):S.photos.filter(q=>q.date===p.date&&!ownersOf(q).length).sort(oldFirst)};
}
function lookAgain(now){
  if(S.dbState==='none') return null;
  if(waiting('items')||waiting('photos')) return h('div',{class:'block skel','aria-label':'回忆加载中'},h('div',{class:'card'},h('i'),h('i'),h('i')));
  const day=pastDays(now,0),week=day.length?[]:pastDays(now,3),last=day.length||week.length?null:newestCard();
  const [first,...rest]=day.length?day:week.length?week:last?[last]:[];
  if(!first) return h('div',{class:'block empty rv'},'还没有回忆。从今天的一件小事写起。',h('div',{},h('button',{class:'btn primary',type:'button',onclick:()=>openQuick('')},'写一条回忆')));
  rest.sort((a,b)=>a.n-b.n); /* stable: within a year the closest and fullest stay first */
  const name=c=>c.it?c.it.title||'（未命名）':c.n?'那天拍的照片':'刚传的照片',what=c=>c.kids.map(k=>k.title).join('、'),open=OPENED.has('again'),few=open?rest:rest.slice(0,3);
  const row=c=>h('button',{type:'button',class:'tk-row',onclick:()=>c.it?openMemory(c.it.id):openLB(c.photos[0].id,c.photos)},
    c.photos.length?h('img',{src:thumbUrl(c.photos[0].assetId),alt:'',loading:'lazy'}):h('i',{class:'tk-dot',style:'--sc:'+catColor(c.it.category)}),
    h('span',{},h('b',{},name(c)),h('small',{},[c.off?fmtDay(c.day):'',what(c)||(c.it?c.it.category:''),c.photos.length>1?c.photos.length+' 张':''].filter(Boolean).join(' · '))),h('u',{},'›'));
  const years=new Set([first,...rest].map(c=>c.n)).size>1;let y=0;
  return h('div',{class:'block again rv'},
    h('div',{class:'block-h'},h('h2',{},day.length?'那年今日':week.length?'那年这周':'最近记下的'),day.length?h('span',{class:'muted'},fmtDay(isoDate(now))):week.length?h('span',{class:'muted'},'那年今天没有记录，这是前后几天的'):null),
    againCard(first,name(first),what(first)),
    rest.length?h('div',{class:'again-more'},few.flatMap(c=>[years&&c.n!==y&&(y=c.n)?h('div',{class:'again-y'},c.day.slice(0,4)+' 年 · '+agoText(c.n)):null,row(c)]),
      rest.length>3?h('button',{type:'button',class:'edit-link',onclick:()=>{if(open) OPENED.delete('again');else OPENED.add('again');const el=$('#v-home .again');if(el) el.replaceWith(lookAgain(new Date()));$('#v-home .again').classList.add('in');}},open?'收起':'还有 '+(rest.length-3)+' 条'):null):null);
}
function againCard(c,name,what){
  const it=c.it,vis=c.day&&it?visitsOf(it):[],k=vis.findIndex(v=>v.date===c.day),days=it?daysOf(it):[],at=k>=0?vis[k]:it,go=()=>openMemory(it.id);
  const when=!c.day?it&&it.date?fmtDays(it,true):'':fmtFull(c.day)+(k>=0?' · 第 '+(k+1)+' 次':it&&!isGroup(it)&&days.length>1&&days.includes(c.day)?' · 共 '+days.length+' 天里的第 '+(days.indexOf(c.day)+1)+' 天':'');
  const said=c.kids.flatMap(x=>[x.note,x.note2].filter(Boolean).map(t=>h('p',{class:'who-note'},h('b',{},x.title),t))).slice(0,3);
  const strip=c.photos.length?h('div',{class:'onday',onclick:e=>e.stopPropagation()},c.photos.slice(0,8).map(p=>polaroid(p,c.photos,{sq:true,sm:true,plain:true})),
    c.photos.length>8&&it?h('button',{type:'button',class:'again-all',onclick:go},'共 '+c.photos.length+' 张 ›'):null):null;
  const el=h('div',{class:'card again-card'+(it?' card-link':''),style:'--sc:'+(it?catColor(it.category):'var(--accent)'),role:it?'button':null,tabindex:it?'0':null,'aria-label':it?name+'：看详情':null,'data-item':it?it.id:null,
      onclick:it?go:null,onkeydown:e=>{if(it&&e.target===el&&(e.key==='Enter'||e.key===' ')){e.preventDefault();go();}}},
    c.n?h('span',{class:'tag again-ago'},c.day.slice(0,4)+' 年 · '+agoText(c.n)):null,
    h('h3',{},name),what?h('div',{class:'group-in'},h('span',{},what)):null,
    h('div',{class:'meta'},when?h('span',{},when):null,at?placeLink(at):null),
    k>=0&&vis[k].note?h('p',{},vis[k].note):null,it?noteRows(it):null,said,strip,
    it?h('div',{class:'thumbs'},h('span',{},'看这条回忆 →')):null);
  return el;
}

function renderHome(anim){
  const v=mount('v-home',anim);
  const k=S.theme;
  const title=S.settings.title||'我们的回忆';
  const now=new Date();
  const sub=S.settings.subtitle||T.themeSub(k,now);
  const eyebrow=T.greeting(k,now);
  const photos=sortedPhotos();

  // --- hero ---
  const scene=h('div',{class:'scene'});
  scene.innerHTML=(T.SCENES[k]||T.SCENES.day).replace('{{YEAR}}',String(now.getMonth()===11?CUR_YEAR+1:CUR_YEAR))
    .replace('{{NY}}',T.arrived('newyear',now)?'HAPPY NEW YEAR':'NEW YEAR');
  scene.classList.add('pre3d');mount3D(scene,k,now); /* pre3d: already the size of the 3D scene, so nothing moves when it arrives */
  let sinceEl=null;const sd=S.settings.since;
  if(sd&&/^\d{4}-\d{2}-\d{2}$/.test(sd)){
    const days=T.diffDays(T.parse(sd),now)+1;
    if(days>0) sinceEl=h('span',{class:'since'},'我们的故事已经写了',h('b',{id:'since-n'},anim?0:days),'天');
    if(sinceEl) sinceEl.dataset.days=days;
  }
  const cd=T.countdownText(k,now);
  const big=h('h1',{},[...title].map((ch,i)=>h('span',{class:'ch',style:'--i:'+i},ch===' '?'\u00a0':ch)));
  gift().secret(big); /* long-press the title: the scratch card's editor */
  const hero=h('div',{class:'hero'},
    h('div',{},
      h('div',{class:'eyebrow'},eyebrow),
      big,
      h('p',{class:'sub'},sub),
      h('div',{},sinceEl,cd?h('span',{class:'countdown'},cd):null),
      gift().entry(),
      h('div',{class:'actions'},
        h('button',{class:'btn primary big',type:'button',onclick:()=>{const no=noUpload();if(no) toast(no);else $('#home-file').click();}},'添加照片'),
        h('button',{class:'btn big',type:'button',id:'home-write',onclick:()=>openQuick('')},writeText()),
        h('button',{class:'btn big',type:'button',onclick:e=>openStory(LOOK_BACK,null,e)},LOOK_BACK===CUR_YEAR?'看今年回顾':'看 '+LOOK_BACK+' 回顾'),
        h('button',{class:'edit-link',type:'button',onclick:openSite},'设置'))),
    scene);
  v.append(hero);
  const again=lookAgain(now);if(again) v.append(again);
  hero.addEventListener('pointermove',e=>{
    const r=hero.getBoundingClientRect(),dx=(e.clientX-r.left)/r.width-.5,dy=(e.clientY-r.top)/r.height-.5,sv=scene.firstElementChild;
    if(sv) sv.style.transform='perspective(900px) rotateY('+(dx*16)+'deg) rotateX('+(-dy*11)+'deg)';
  });
  hero.addEventListener('pointerleave',()=>{const sv=scene.firstElementChild;if(sv)sv.style.transform='';});

  // --- stats ---
  /* a number shows only once it says something: no 0 notes, no "1 个年份" */
  const yrs=years().filter(y=>S.photos.some(p=>yearOf(p)===y)||S.items.some(i=>inYear(i,y))).length,nw=S.notes.length+S.wishes.length;
  v.append(h('div',{class:'stats'},statEl(S.photos.length,'张照片','photos'),statEl(real(S.items).length,'条回忆'),nw?statEl(nw,'张纸条和心愿','notes'):null,yrs>1?statEl(yrs,'个年份'):null));

  // --- jar ---
  const out=h('div',{class:'jar-out',id:'jar-out'},h('div',{class:'muted',style:'text-align:center'},'抽出来的回忆会出现在这里'));
  const jar=h('button',{class:'jar',type:'button','aria-label':'抽一条回忆'});jar.innerHTML=JAR_SVG;
  jar.addEventListener('click',()=>drawJar(jar,out));
  v.append(h('div',{class:'block jar-block rv'},h('div',{class:'jar-col'},jar,h('div',{class:'muted jar-hint'},'点一下罐子，抽一条回忆'),jarFilter()),out));

  // --- 3D photo ring ---
  if(photos.length>=3){
    const ring=photoRing(photos);
    v.append(h('div',{class:'block rv'},h('div',{class:'block-h'},h('h2',{},'照片转盘'),h('span',{class:'muted',style:'font-size:14px'},'左右拖动旋转，点一张放大')),ring));
  }

  // --- recap card ---
  const yr=real(S.items).filter(i=>inYear(i,CUR_YEAR));
  v.append(h('div',{class:'block rv'},h('div',{class:'block-h'},h('h2',{},'今年的回顾')),
    h('div',{class:'stat tilt year-card'},
      h('div',{class:'yc-year'},CUR_YEAR),
      h('div',{class:'yc-counts'},cats().slice(0,6).map(c=>h('div',{},h('b',{},yr.filter(i=>i.category===c).length),c))),
      h('div',{class:'yc-actions'},
        h('button',{class:'btn primary',type:'button',onclick:e=>openStory(CUR_YEAR,null,e)},'播放'),
        h('a',{class:'btn',href:'#recap'},'看详情')))));

  // count-ups
  $$('.stat b[data-n]',v).forEach(b=>{const n=+b.dataset.n;if(anim)countUp(b,n,1400);else b.textContent=n;});
  if(sinceEl&&anim) countUp($('#since-n'),+sinceEl.dataset.days,1800);
  reveal(v);
}
/* 回忆罐. Everything in the pool comes out once before anything comes out twice, and never one of the last few drawn:
   five in a big pool, half of a small one. The last ones are remembered on this phone, so tomorrow does not start with them.
   Sealed notes and photos in 最近删除 are not in the jar. */
const JAR={y:0,k:'',open:false,n:new Map(),last:[].concat(Pref.get('jarLast',[]))}; /* y, k: only this year, only this kind; n: how often each came out since the page was opened */
const jarAll=()=>[...S.photos.map(d=>({kind:'photo',d,k:'照片'})),...real(S.items).map(d=>({kind:'item',d,k:d.category})),...S.notes.filter(n=>!isSealed(n)).map(d=>({kind:'note',d,k:'小纸条'}))];
const jarIn=(x,y)=>x.kind==='item'?inYear(x.d,y):yearOf(x.d)===y;
const jarPool=(y=JAR.y,k=JAR.k)=>jarAll().filter(x=>(!y||jarIn(x,y))&&(!k||x.k===k));
function jarPick(pool){
  if(!pool.length) return null;
  const ids=new Set(pool.map(x=>x.d.id)),keep=Math.min(5,Math.floor(pool.length/2)),just=keep?JAR.last.filter(id=>ids.has(id)).slice(-keep):[];
  const times=x=>JAR.n.get(x.d.id)||0,can=pool.filter(x=>!just.includes(x.d.id)),low=can.reduce((m,x)=>Math.min(m,times(x)),Infinity),fair=can.filter(x=>times(x)===low);
  const pick=fair[Math.floor(Math.random()*fair.length)],id=pick.d.id;
  JAR.n.set(id,low+1);JAR.last=[...JAR.last.filter(x=>x!==id),id].slice(-20);Pref.set('jarLast',JAR.last);
  return pick;
}
/* 筛选, folded away until asked for: only choices that have something in them */
function jarFilter(){
  const box=h('div',{class:'jar-f'}),draw=()=>{
    const all=jarAll(),ys=years().filter(y=>all.some(x=>jarIn(x,y))),ks=[...cats(),'照片','小纸条'].filter(k=>all.some(x=>x.k===k));
    if(!ys.includes(JAR.y)) JAR.y=0;if(!ks.includes(JAR.k)) JAR.k='';
    if(ys.length<2&&ks.length<2){box.replaceChildren();return;}
    const on=[JAR.y?JAR.y+' 年':'',JAR.k].filter(Boolean).join(' · ');
    const chips=(list,cur,put,text)=>h('div',{class:'chips'},list.map(v=>h('button',{type:'button',class:'chip'+(v===cur?' on':''),'aria-pressed':String(v===cur),onclick:()=>{put(v);draw();}},text(v))));
    box.replaceChildren(h('button',{type:'button',class:'edit-link','aria-expanded':String(JAR.open),onclick:()=>{JAR.open=!JAR.open;draw();}},on?'只抽 '+on+'（'+jarPool().length+' 条）':'筛选'),
      ...(JAR.open?[ys.length>1?chips([0,...ys],JAR.y,v=>{JAR.y=v;},v=>v||'全部年份'):'',ks.length>1?chips(['',...ks],JAR.k,v=>{JAR.k=v;},v=>v||'全部类型'):'']:[]));
  };
  JAR.fold=()=>{if(JAR.open){JAR.open=false;draw();}}; /* once something is drawn the choices make room for it */
  draw();return box;
}
function drawJar(jar,out){
  const pick=jarPick(jarPool());
  jar.classList.remove('shake');void jar.offsetWidth;jar.classList.add('shake');Snd.play('pop');
  const [cx,cy]=center(jar);FX.burst(cx,cy-20,14);
  if(!pick){out.replaceChildren(h('div',{class:'muted',style:'text-align:center'},JAR.y||JAR.k?'这个范围里还没有东西，换一个试试。':'罐子还是空的，先去放点回忆进来吧。'));return;}
  JAR.fold();
  setTimeout(()=>{
    let card;
    if(pick.kind==='photo'){
      card=polaroid(pick.d,sortedPhotos(),{cls:'flip'});card.style.maxWidth='280px';
    }else if(pick.kind==='item'){
      const it=pick.d;
      card=h('button',{type:'button',class:'slipcard flip',style:'--sc:'+catColor(it.category),onclick:()=>openMemory(it.id)},h('small',{},it.category+(it.date?' · '+fmtDays(it,true):'')),h('h3',{},it.title),noteRows(it));
    }else{
      const n=pick.d;
      card=h('div',{class:'note flip',style:'--nc:'+(/^#[0-9a-f]{6}$/i.test(n.color||'')?n.color:'#ffe27a')+';--rot:-2deg;width:260px'},h('p',{},n.text),h('div',{class:'by'},n.by?'— '+n.by:''));
    }
    out.replaceChildren(card);
    const [x,y]=center(card);FX.confetti(x,y,30);
  },520);
}


/* ---------- 3D photo ring (CSS 3D) ---------- */
function photoRing(all){
  const src=all.slice(0,10),n=src.length,count=Math.max(n,7),step=360/count;
  const W=190,R=Math.round((W/2+16)/Math.tan(Math.PI/count));
  const wrap=h('div',{class:'ring3d'}),inner=h('div',{class:'ring-in'});
  const items=[];
  for(let i=0;i<count;i++){
    const it=h('div',{class:'ring-item',style:'transform:rotateY('+(i*step)+'deg) translateZ('+R+'px)'});
    it.append(polaroid(src[i%n],all,{sq:true}));inner.append(it);items.push(it);
  }
  wrap.append(inner);
  let ang=0,vel=0,dragging=false,moved=0,lx=0,auto=!REDUCE&&S.fxOn;
  const paint=()=>{
    inner.style.transform='translateZ('+(-R)+'px) rotateY('+ang+'deg)';
    items.forEach((it,i)=>{
      const a=((i*step+ang)%360+360)%360,c=(Math.cos(a*Math.PI/180)+1)/2;
      it.style.opacity=String(.28+.72*Math.pow(c,1.4));
      it.style.pointerEvents=c>.35?'auto':'none';
    });
  };
  paint();
  wrap.addEventListener('pointerdown',e=>{
    dragging=true;moved=0;lx=e.clientX;vel=0;wrap.classList.add('grab');
    const mv=ev=>{const dx=ev.clientX-lx;lx=ev.clientX;moved+=Math.abs(dx);ang+=dx*.45;vel=dx*.45;paint();};
    const up=()=>{dragging=false;wrap.classList.remove('grab');window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);};
    window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
  });
  wrap.addEventListener('click',e=>{if(moved>6){e.stopPropagation();e.preventDefault();}},true);
  let last=performance.now();
  (function tick(now){
    if(!wrap.isConnected&&now-last>1500) return;
    requestAnimationFrame(tick);
    const dt=Math.min(.05,(now-last)/1000);last=now;
    if(!wrap.isConnected||document.hidden) return;
    if(!dragging){
      if(Math.abs(vel)>.02){ang+=vel;vel*=.94;paint();}
      else if(auto&&!REDUCE&&S.fxOn){ang+=dt*9;paint();}
    }
  })(last);
  return wrap;
}
/* card tilt (pointer parallax) */
let tiltEl=null;
function untilt(el){el.style.transform='';el.classList.remove('hot');}
document.addEventListener('pointermove',e=>{
  if(REDUCE||e.pointerType==='touch') return;
  const el=e.target.closest?e.target.closest('.tilt'):null;
  if(tiltEl&&tiltEl!==el) untilt(tiltEl);
  tiltEl=el;if(!el) return;
  const r=el.getBoundingClientRect(),px=(e.clientX-r.left)/r.width,py=(e.clientY-r.top)/r.height;
  el.style.transform='perspective(800px) rotateX('+((.5-py)*9).toFixed(2)+'deg) rotateY('+((px-.5)*11).toFixed(2)+'deg) translateZ(8px)';
  el.style.setProperty('--gx',(px*100).toFixed(0)+'%');el.style.setProperty('--gy',(py*100).toFixed(0)+'%');el.classList.add('hot');
});

/* ---------- album ---------- */
function renderAlbum(anim){
  const v=mount('v-album',anim);
  const all=sortedPhotos();
  const tag=S.albumItem?itemById(S.albumItem):null,tagRows=[];let nTags=0;
  if(S.albumItem&&!tag&&S.db&&!S.loaded.items){v.append(h('p',{class:'muted'},'加载中…'));return;}
  const ys=tag?[]:[...new Set(all.map(yearOf))].sort((a,b)=>b-a);
  if(!tag&&S.albumYear!=='all'&&!ys.includes(S.albumYear)) S.albumYear='all';
  const list=tag?photosOf(tag.id):S.albumYear==='all'?all:all.filter(p=>yearOf(p)===S.albumYear);
  if(tag){
    const up=parentOf(tag),kids=isGroup(tag)?kidsOf(tag.id).filter(k=>photosOf(k.id).length):[];
    v.append(h('div',{class:'tagnav'},h('button',{class:'btn small',type:'button',onclick:()=>goMemory(tag.id)},'← 回到回顾'),up?h('a',{class:'btn small',href:'#album/'+up.id},'合集：'+up.title):null,h('a',{class:'btn small',href:'#album'},'看全部照片')),
      h('div',{class:'page-h'},h('h1',{},tag.title)),
      h('div',{class:'tagmeta'},h('span',{},tag.category+(isGroup(tag)?' · 合集':'')),tag.date?h('span',{},fmtDays(tag,true)):null,placeLink(tag)),
      kids.length?h('div',{class:'tagrow',style:'--sc:'+catColor(tag.category)},h('b',{},'里面有'),h('div',{class:'chips tagchips'},kids.map(k=>h('a',{class:'chip',href:'#album/'+k.id},'# '+k.title+' '+photosOf(k.id).length)))):'');
  }else{
    v.append(h('div',{class:'page-h'},h('h1',{},'相册')),h('p',{class:'muted',style:'margin:6px 0 0'},'每张都是宝丽来，点开可以写下它的故事。'));
    const used=topOf(S.items).map(it=>({it,n:photosOf(it.id).length})).filter(x=>x.n);nTags=used.length;
    if(OPENED.has('album-tags')) photoCats().forEach(c=>{ /* one row per section, so food does not mix with the rest; folded away until asked for */
      const own=used.filter(x=>x.it.category===c);
      if(own.length) tagRows.push(h('div',{class:'tagrow',style:'--sc:'+catColor(c)},h('b',{},c),h('div',{class:'chips tagchips'},(OPENED.has('tags '+c)||own.length<=6?own:own.slice(0,5)).map(x=>h('a',{class:'chip',href:'#album/'+x.it.id},(isGroup(x.it)?'▣ ':'# ')+x.it.title+' '+x.n)),
        own.length>6?h('button',{type:'button',class:'chip more',onclick:()=>{const k='tags '+c;if(OPENED.has(k)) OPENED.delete(k);else OPENED.add(k);renderAlbum(false);}},OPENED.has('tags '+c)?'收起':'还有 '+(own.length-5)+' 个'):null)));
    });
  }
  const fileIn=h('input',{type:'file',accept:'image/*',multiple:true,hidden:true,id:'file-in',onchange:e=>{uploadFiles([...e.target.files]);e.target.value='';}});
  const canUp=!noUpload();
  v.append(h('div',{class:'toolbar'},
    h('label',{class:'btn primary'+(canUp?'':' soft'),for:'file-in',onclick:e=>{if(canUp) return;e.preventDefault();toast(noUpload());}},S.uploading||'上传照片'),fileIn,
    tag&&!isGroup(tag)&&all.length?h('button',{class:'btn',type:'button',onclick:()=>openTagPick(tag)},'从相册里挑'):null,
    list.length?h('button',{class:'btn',type:'button',onclick:()=>openShow(list)},'▶ 放映'):null,
    list.length?h('button',{class:'btn'+(S.sel?' primary':''),type:'button',onclick:()=>selectMode(!S.sel)},S.sel?'完成':'☑ 多选'):null,
    nTags?h('button',{class:'btn'+(OPENED.has('album-tags')?' on':''),type:'button','aria-expanded':String(OPENED.has('album-tags')),id:'album-tags',
      onclick:()=>{if(OPENED.has('album-tags')) OPENED.delete('album-tags');else OPENED.add('album-tags');renderAlbum(false);}},OPENED.has('album-tags')?'收起标签':'按标签看 · '+nTags):null,
    all.length?h('div',{class:'segmini'},
      h('button',{class:S.albumMode==='wall'?'on':'',type:'button',onclick:()=>{S.albumMode='wall';renderAlbum(false);}},'相册墙'),
      h('button',{class:S.albumMode==='tl'?'on':'',type:'button',onclick:()=>{S.albumMode='tl';renderAlbum(false);}},'时间轴')):null,
    ys.length>1?h('div',{class:'chips'},
      h('button',{class:'chip'+(S.albumYear==='all'?' on':''),type:'button',onclick:()=>{S.albumYear='all';renderAlbum(false);}},'全部 '+all.length),
      ys.map(y=>h('button',{class:'chip'+(S.albumYear===y?' on':''),type:'button',onclick:()=>{S.albumYear=y;renderAlbum(false);}},y+' · '+all.filter(p=>yearOf(p)===y).length))):null,
    S.dbState==='ok'&&!S.assets?h('span',{class:'upload-note'},'上传照片需要编辑者权限'):null,
    canUp?h('span',{class:'upload-note drag-hint'},'也可以把照片直接拖进来'):null),
    ...(tagRows.length?[h('div',{class:'album-tags'},tagRows)]:[])); /* the page's own append writes out a null as text */
  if(!list.length&&waiting('photos')){ /* same columns as the real album, blank polaroids */
    const n=wallCols();
    v.append(h('p',{class:'muted skel-note'},'正在从云端取照片…'),h('div',{class:'masonry skel','aria-hidden':'true'},[...Array(n)].map((_,c)=>h('div',{class:'mcol'},[0,1].map(r=>h('div',{class:'pol',style:'--rot:'+(((c+r)%3)-1)*1.5+'deg'},h('i',{style:'aspect-ratio:'+((c+r)%2?'3/4':'4/3')}),h('span',{class:'pcap'},'')))))));
    return;
  }
  if(!list.length){
    v.append(h('div',{class:'empty rv'},tag?'这个活动还没有照片。点「上传照片」直接传进来'+(all.length?'，或者「从相册里挑」已经传过的。':'。'):'还没有照片。点上面的「上传照片」，可以一次选很多张。',
      h('div',{class:'upload-note',style:'margin-top:8px'},'每张照片都会先压缩再存（最多约 600 KB），省空间，放大看也清楚。')));
    if(!tag) trashLink(v);
    reveal(v);return;
  }
  if(S.albumMode==='tl'){
    const groups=new Map();
    list.forEach(p=>{const key=String(p.date||'').slice(0,7)||String(yearOf(p));if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);});
    v.append(h('div',{class:'tl'},[...groups.entries()].map(([key,ps])=>{
      const [yy,mm]=key.split('-');
      return h('div',{class:'tl-group rv'},h('i',{class:'tl-dot'}),h('h3',{},yy+' 年'+(mm?(+mm)+' 月':'')+'  ',h('span',{class:'muted',style:'font-size:14px;font-family:inherit'},ps.length+' 张')),
        h('div',{class:'tl-grid'},ps.map(p=>polaroid(p,list,{sm:true,sq:true,pick:S.sel}))));
    })));
  }else{
    const n=wallCols(),cols=[...Array(n)].map(()=>({h:0,el:h('div',{class:'mcol'})}));
    list.forEach((p,i)=>{
      const el=polaroid(p,list,{pick:S.sel});el.classList.add('rv');el.style.setProperty('--d',String(i%6));
      const c=cols.reduce((a,b)=>b.h<a.h-.05?b:a);c.el.append(el);c.h+=(p.w&&p.h?Math.min(p.h/p.w,2.2):1)+.35; /* .35: the frame and caption */
    });
    v.append(h('div',{class:'masonry'},cols.map(c=>c.el)));
  }
  if(S.sel){v.append(h('div',{class:'selbar',id:'selbar'}));drawSelBar(list);}
  if(!tag) trashLink(v);
  reveal(v);
}
/* 最近删除: a deleted photo stays 30 days, can come back, and after that is cleared for good */
const TRASH={days:30,timer:0};
function trashLink(v){if(S.trash.length) v.append(h('div',{class:'trash-link rv'},h('button',{class:'btn small',type:'button',onclick:openTrash},'🗑 最近删除 · '+S.trash.length+' 张')));}
function openTrash(){drawTrash();$('#trashDlg').showModal();bkOpen('trashDlg',()=>$('#trashDlg').close());}
$('#trashDlg').addEventListener('close',()=>bkClosed('trashDlg'));
$('#trash-close').onclick=()=>$('#trashDlg').close();
function drawTrash(){
  const list=[...S.trash].sort((a,b)=>(b.trashedAt||0)-(a.trashedAt||0));
  const left=p=>Math.max(1,Math.ceil(((p.trashedAt||0)+TRASH.days*864e5-Date.now())/864e5));
  $('#trash-note').textContent=list.length?'删掉的照片在这里放 '+TRASH.days+' 天，可以恢复；到期会自动清掉。':'这里是空的。删掉的照片会先放在这里 '+TRASH.days+' 天。';
  $('#trash-grid').replaceChildren(...list.map(p=>{
    const gone=h('button',{class:'btn small',type:'button'},'彻底删除');twoStep(gone,()=>purgeOne(p,'彻底删掉了'));
    return h('div',{class:'trash-it'},h('img',{src:thumbUrl(p.assetId),alt:p.caption||'',loading:'lazy'}),
      h('small',{},'还剩 '+left(p)+' 天'),
      h('div',{class:'trash-a'},h('button',{class:'btn small primary',type:'button',onclick:()=>restorePhoto(p)},'恢复'),gone));
  }));
}
async function restorePhoto(p){if(await run(()=>S.db.doc('photos/'+p.id).update({trashedAt:null}),'恢复了，回到相册里了')) Snd.play('pop');}
async function purgeOne(p,msg){
  if(!await run(()=>S.db.doc('photos/'+p.id).delete(),msg)) return false;
  if(S.assets&&p.assetId) try{await S.assets.delete(p.assetId);}catch(e){console.error(e);}
  return true;
}
async function purgeTrash(){ /* once a visit: what has waited longer than 30 days goes for good */
  if(!S.db||!S.assets){TRASH.timer=setTimeout(purgeTrash,15000);return;}
  for(const p of S.trash.filter(x=>Date.now()-(x.trashedAt||0)>TRASH.days*864e5)) await purgeOne(p,'');
}
function wallCols(){const w=Math.min(innerWidth,1100)-40;return innerWidth<=540?2:Math.max(2,Math.floor((w+28)/248));}
let wallN=0;window.addEventListener('resize',()=>{const n=wallCols();if(n!==wallN){wallN=n;if(S.view==='album'&&S.albumMode==='wall') renderAlbum(false);}});
/* multi-select: tag or re-date many photos at once */
let selList=[];
function selectMode(on){
  if(on===!!S.sel) return;S.sel=on?new Set():null;
  if(on) bkOpen('selbar',()=>selectMode(false));else bkClosed('selbar'); /* back leaves 多选 and stays in the album */
  renderAlbum(false);
}
const selected=()=>S.sel?S.photos.filter(p=>S.sel.has(p.id)):[];
function drawSelBar(list){
  if(list) selList=list;
  const bar=$('#selbar');if(!bar||!S.sel) return;
  const n=selected().length,all=selList.length&&selList.every(p=>S.sel.has(p.id));
  bar.replaceChildren(h('b',{},'已选 '+n+' 张'),
    h('button',{class:'btn small',type:'button',onclick:()=>{selList.forEach(p=>all?S.sel.delete(p.id):S.sel.add(p.id));renderAlbum(false);}},all?'全不选':'全选'),
    h('button',{class:'btn small primary',type:'button',disabled:!n,onclick:openBulkTag},'加标签'),
    h('button',{class:'btn small primary',type:'button',disabled:!n,onclick:openBulkDate},'改时间'));
}
/* a photo put under an existing tag takes that entry's date and place (blank ones change nothing) */
/* a photo takes the tag's day; with several days it keeps its own when that is one of them, otherwise the closest */
/* Choosing a tag, one level at a time: section, then tag, then (for something done several times) which time.
   ctx: dates() of the photos, mine() ids they already have, pick(id,visit,again), create(section,title), form(section,title) opens the full form */
function tagPicker(box,ctx){
  const P={cat:null,group:null,id:null,q:'',all:false};
  const head=(text,back)=>h('div',{class:'tk-head'},back?h('button',{type:'button',class:'tk-back',onclick:back},'‹ 返回'):null,h('b',{},text));
  const row=(o)=>h('button',{type:'button',class:'tk-row'+(o.on?' on':'')+(o.plus?' plus':''),style:o.color?'--sc:'+o.color:null,disabled:!!o.off,onclick:o.go},
    o.img!==undefined?(o.img?h('img',{src:o.img,alt:'',loading:'lazy'}):h('i',{class:'tk-dot'})):null,
    h('span',{},h('b',{},o.title),o.sub?h('small',{},o.sub):null),o.badge?h('em',{},o.badge):null,o.more?h('u',{'aria-hidden':'true'},'›'):null);
  const dates=()=>[...new Set((ctx.dates?ctx.dates():[]).filter(Boolean))].sort();
  function sections(){
    box.replaceChildren(h('div',{class:'tk-list'},photoCats().map(c=>{const n=real(S.items).filter(i=>i.category===c).length;
      return row({title:c,sub:n?n+' 个标签':'还没有，点进去新建',color:catColor(c),img:'',more:true,go:()=>{P.cat=c;P.q='';P.all=false;draw();}});})));
  }
  function tags(){
    const mine=ctx.mine?ctx.mine():[],near=dates();
    const g=P.group?itemById(P.group):null,shelf=g?kidsOf(g.id):S.items.filter(i=>i.category===P.cat);
    const all=shelf.map(it=>{const ps=photosOf(it.id);
      return {it,ps,hit:daysOf(it).some(d=>near.includes(d)),used:Math.max(it.createdAt||0,...ps.map(p=>p.createdAt||0))};}).sort((a,b)=>b.hit-a.hit||b.used-a.used);
    const top=g?all:all.filter(x=>!parentOf(x.it)); /* searching looks inside the groups too */
    const list=h('div',{class:'tk-list'}),inp=h('input',{class:'tk-q',maxlength:'60',autocomplete:'off',placeholder:all.length?'搜标签，或写一个新的':isFood(P.cat)?'吃了什么？写个名字新建':'写一个新标签','aria-label':'搜标签或新建'});
    inp.value=P.q;
    const make=()=>{const t=inp.value.trim();if(!t){toast('先写个名字');inp.focus();return;}
      const same=all.find(x=>(x.it.title||'').trim()===t);if(same) choose(same.it);else ctx.create(P.cat,t,P.group);};
    const makeGroup=async()=>{const id=await addGroup(P.cat,inp.value.trim());if(id){P.group=id;P.q='';draw();}};
    const fill=()=>{
      const q=P.q.trim().toLowerCase(),hits=q?all.filter(x=>(x.it.title||'').toLowerCase().includes(q)):top,few=q||P.all||hits.length<=6?hits:hits.slice(0,5),fresh=q&&!all.some(x=>(x.it.title||'').trim().toLowerCase()===q);
      list.replaceChildren(...[
        fresh?row({title:'新建「'+P.q.trim()+'」',plus:true,go:make}):null,
        fresh&&!g?row({title:'新建合集「'+P.q.trim()+'」',sub:'先建一个合集，再往里面放几样',plus:true,more:true,go:makeGroup}):null,
        ...few.map(x=>{const vis=visitsOf(x.it),grp=isGroup(x.it),up=!g&&parentOf(x.it),has=mine.includes(x.it.id),src=front(x.it,x.ps)[0];
          return row({title:x.it.title||'（未命名）',sub:[up?'在「'+up.title+'」里':'',grp?'合集 · '+kidsOf(x.it.id).length+' 条':vis.length?vis.length+' 次':fmtDays(x.it),x.ps.length?x.ps.length+' 张':''].filter(Boolean).join(' · '),img:src?thumbUrl(src.assetId):'',color:catColor(P.cat),
            badge:has?'✓ 已加':x.hit?'同一天':'',on:has,off:has&&!vis.length&&!grp,more:vis.length>0||grp,go:()=>choose(x.it)});}),
        few.length<hits.length?row({title:'显示全部 '+hits.length+' 个',plus:true,go:()=>{P.all=true;fill();}}):null,
        g&&!q?row({title:'不细分，直接放进这个合集',sub:mine.includes(g.id)?'已经放进来了':'照片保留自己的日期和地点',plus:true,off:mine.includes(g.id),go:()=>ctx.pick(g.id)}):null,
        !hits.length&&!q&&!g?h('p',{class:'muted tk-none'},'「'+P.cat+'」还没有标签，在上面写一个就能新建。'):null].filter(Boolean));
    };
    inp.oninput=()=>{P.q=inp.value;fill();};
    inp.onkeydown=e=>{if(enterKey(e)){e.preventDefault();make();}};
    box.replaceChildren(head(g?P.cat+' › '+g.title:P.cat,()=>{if(P.group) P.group=null;else P.cat=null;P.q='';P.all=false;draw();}),inp,list,
      ctx.form&&photoFirst(P.cat)?h('button',{type:'button',class:'edit-link tk-form',onclick:()=>ctx.form(P.cat,inp.value.trim(),P.group)},'想写评论、地点，或每张照片单独记一条？点这里'):'');
    fill();
  }
  const choose=it=>{if(isGroup(it)){P.group=it.id;P.q='';P.all=false;draw();}else if(visitsOf(it).length){P.id=it.id;draw();}else ctx.pick(it.id);};
  function visit(it){
    const has=(ctx.mine?ctx.mine():[]).includes(it.id),near=dates(),each=visitPhotos(it).each,fresh=near.length===1&&!it.visits.some(v=>v.date===near[0])?near[0]:'';
    box.replaceChildren(head('「'+it.title+'」的哪一次？',()=>{P.id=null;draw();}),h('div',{class:'tk-list'},
      has?null:row({title:'按照片日期自动分',sub:'同一天的归到那一次，对不上的保留原来的日期',plus:true,go:()=>ctx.pick(it.id)}),
      it.visits.map((v,k)=>row({title:fmtFull(v.date)+(v.place?' · '+v.place:''),sub:'第 '+(k+1)+' 次'+(each[k].length?' · '+each[k].length+' 张':''),badge:near.includes(v.date)?'同一天':'',go:()=>ctx.pick(it.id,k,has)})),
      fresh?row({title:'加成新的一次：'+fmtFull(fresh),sub:'日期用照片的，地点和 notes 之后再补',plus:true,go:async()=>{const k=await addVisit(it.id,fresh);if(k>=0) ctx.pick(it.id,k,has);}}):null));
  }
  function draw(){
    const it=P.id?itemById(P.id):null;
    if(it&&visitsOf(it).length) visit(it);else if(P.cat&&photoCats().includes(P.cat)){P.id=null;if(P.group&&!isGroup(itemById(P.group))) P.group=null;tags();}else{P.cat=P.id=P.group=null;sections();}
  }
  return {draw,reset(cat,group){Object.assign(P,{cat:cat||null,group:group||null,id:null,q:'',all:false});draw();}};
}
/* a new 合集; one of the same name in the section is used again */
async function addGroup(category,title){
  title=String(title||'').trim();if(!title){toast('先写合集的名字');return '';}
  const same=groupsIn(category).find(g=>(g.title||'').trim()===title);if(same) return same.id;
  const data={category,title,group:true,note:'',note2:'',date:isoDate(new Date()),place:'',createdAt:Date.now()};let id='';
  if(!await run(async()=>{id=(await S.db.collection('items').add(data)).id;},'')) return '';
  if(!itemById(id)) S.items=[...S.items,{id,...data}];
  return id;
}
/* the entry of that name to use again: in the same 合集, or outside of any */
const sameTag=(c,t,parent)=>real(S.items).find(i=>i.category===c&&(i.title||'').trim()===t&&((parentOf(i)||{}).id||null)===(parent||null));
async function addVisit(id,date){
  const v={date,place:'',note:''};let at=-1,saved=null;
  if(!await run(async()=>{saved=await S.db.doc('items/'+id).change(old=>{ /* added to the times it has now, not the ones this screen has */
    if(!old) throw new Error('gone');
    const visits=[...(old.visits||[]),v].sort((a,b)=>a.date.localeCompare(b.date)),f=dateFields(visits.map(x=>x.date));at=visits.indexOf(v);
    return {...old,visits,date:f.date,dates:f.dates||null};
  });},'')) return -1;
  S.items=S.items.map(x=>x.id===id?{id,...saved}:x);return at;
}
function dayFor(it,own){
  const days=daysOf(it);if(days.length<2||!/^\d{4}-\d{2}-\d{2}$/.test(own||'')) return days[0];
  return days.reduce((b,d)=>Math.abs(dayNo(d)-dayNo(own))<Math.abs(dayNo(b)-dayNo(own))?d:b);
}
/* k picks one of the visits; without it the photo joins the visit of its own day, or keeps its date when there is none */
function tagFill(id,p,k){const it=itemById(id),vis=visitsOf(it);
  if(isGroup(it)) return {}; /* straight into a group: the photo keeps its own day and place */
  if(vis.length){const v=vis[k]||vis.find(x=>p&&x.date===p.date);return v?{date:v.date,...(v.place?{place:v.place,placeId:v.placeId||null}:{})}:{};}
  return {...(it&&it.date?{date:dayFor(it,p&&p.date)}:{}),...(it&&it.place?{place:it.place,placeId:it.placeId||null}:{})};}
async function patchPhotos(photos,patchFor,done){
  return run(async()=>{
    for(const p of photos){const patch=patchFor(p);await S.db.doc('photos/'+p.id).update(patch);Object.assign(p,patch);}
  },done);
}
const BT={cat:null,busy:false};
const BTP=tagPicker($('#bt-pick'),{dates:()=>selected().map(p=>p.date),pick:(id,k)=>bulkTag('',id,k),create:(c,t,g)=>{BT.cat=c;bulkTag(t,null,undefined,g);}});
function openBulkTag(){$('#bt-h').textContent='给 '+selected().length+' 张照片加标签';BTP.reset();$('#bulkTagDlg').showModal();}
async function bulkTag(title,id,k,parent){
  title=String(title||'').trim();
  const photos=selected();
  if(!id&&!title){toast('先写标签名');return;}
  if(BT.busy||!photos.length) return;BT.busy=true;
  try{
    if(!id){const same=sameTag(BT.cat,title,parent);id=same&&same.id;}
    const isNew=!id; /* a new tag is made from these photos, so they keep their own dates */
    if(!id){
      const first=[...photos].sort((a,b)=>takenKey(a).localeCompare(takenKey(b)))[0];
      const data={category:BT.cat,title,note:'',...dateFields(photos.map(p=>p.date)),place:first.place||'',...(parent?{parent}:{}),createdAt:Date.now()};
      if(!await run(async()=>{id=(await S.db.collection('items').add(data)).id;})) return;
      if(!itemById(id)) S.items=[...S.items,{id,...data}];
    }
    if(await patchPhotos(photos,p=>{const mine=p.itemIds||[],out=sameSection(mine,id);return withOwn(p,{itemIds:[...new Set([...mine.filter(x=>!out.includes(x)),id])],...(isNew?{}:tagFill(id,p,k))});},'已给 '+photos.length+' 张加上标签')){
      $('#bulkTagDlg').close();renderAlbum(false);}
  }finally{BT.busy=false;}
}
$('#bt-cancel').onclick=()=>$('#bulkTagDlg').close();
function openBulkDate(){
  const photos=selected(),first=photos[0]||{};
  $('#bd-h').textContent='改 '+photos.length+' 张照片的拍摄时间';
  $('#bd-date').value=first.date||isoDate(new Date());$('#bd-time').value='';
  $('#bulkDateDlg').showModal();
}
$('#bd-cancel').onclick=()=>$('#bulkDateDlg').close();
$('#bd-save').onclick=async()=>{
  const date=$('#bd-date').value,time=$('#bd-time').value,photos=selected();
  if(!date){need($('.pk[data-for=bd-date]')||$('#bd-date'),'选一个日期');return;}
  if(await patchPhotos(photos,()=>time?{date,time}:{date},'已改 '+photos.length+' 张的时间')){$('#bulkDateDlg').close();renderAlbum(false);}
};
const hasMap=it=>!!gmKey()&&(!!it.placeId||(it.lat!=null&&it.lng!=null));
function mapFrame(it){
  const f=h('iframe',{class:'mapframe',title:'地图',loading:'lazy',referrerpolicy:'strict-origin-when-cross-origin'});
  f.src='https://www.google.com/maps/embed/v1/place?language=zh-CN&key='+encodeURIComponent(gmKey())+
    '&q='+encodeURIComponent(it.placeId?'place_id:'+it.placeId:it.lat+','+it.lng);
  return f;
}
/* tag existing photos with an activity */
const TP={id:null,sel:new Set()};
function openTagPick(it,visit){ /* visit: only the photos of that one time */
  const one=visit!=null;TP.visit=visit;
  const home=placeHome(it,visit);$('#tg-place-row').hidden=!home||!!home.place;$('#tg-place').value='';geoShow('tg',null);
  TP.id=it.id;TP.was=new Set((one?visitPhotos(it).each[visit]:photosOf(it.id)).map(p=>p.id));TP.sel=new Set(TP.was);
  $('#tag-h').textContent='哪些照片属于「'+it.title+'」'+(one?'第 '+(visit+1)+' 次（'+fmtDay(it.visits[visit].date)+'）':'')+'？';
  const count=()=>{$('#tag-save').textContent='保存（'+TP.sel.size+' 张）';};
  $('#tag-grid').replaceChildren(...sortedPhotos().map(p=>{
    const b=h('button',{type:'button',class:TP.sel.has(p.id)?'on':'','aria-pressed':String(TP.sel.has(p.id)),onclick:()=>{
      const on=!TP.sel.has(p.id);if(on)TP.sel.add(p.id);else TP.sel.delete(p.id);
      b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));count();}},h('img',{src:thumbUrl(p.assetId),alt:p.caption||'',loading:'lazy'}));
    return b;
  }));
  count();$('#tagDlg').showModal();
}
$('#tag-cancel').onclick=()=>$('#tagDlg').close();
$('#tag-save').onclick=async()=>{
  const id=TP.id,place=!$('#tg-place-row').hidden&&$('#tg-place').value.trim();
  if(place&&!await run(()=>givePlace(id,TP.visit,{place,placeId:TGgeo&&TGgeo.placeId||null}))) return; /* first, so the chosen photos take it too */
  const changed=S.photos.filter(p=>TP.was.has(p.id)!==TP.sel.has(p.id));
  const ok=await run(async()=>{
    for(const p of changed){
      const itemIds=TP.sel.has(p.id)?[...new Set([...(p.itemIds||[]),id])]:(p.itemIds||[]).filter(x=>x!==id);
      const patch={itemIds,...(TP.sel.has(p.id)?tagFill(id,p,TP.visit):{})};
      await S.db.doc('photos/'+p.id).update(patch);Object.assign(p,patch);
    }
  },'已保存');
  if(ok){$('#tagDlg').close();if(S.view==='album') renderAlbum(false);}
};
/* when the shot was taken, read from a JPEG's EXIF before re-encoding drops it */
async function exifTaken(file){
  try{
    const v=new DataView(await file.slice(0,262144).arrayBuffer());
    if(v.getUint16(0)!==0xFFD8) return null;
    for(let o=2;o+4<v.byteLength;){
      const marker=v.getUint16(o),len=v.getUint16(o+2);
      if(marker===0xFFE1&&v.getUint32(o+4)===0x45786966){
        const t=o+10,le=v.getUint16(t)===0x4949,u16=a=>v.getUint16(a,le),u32=a=>v.getUint32(a,le);
        const find=(ifd,tag)=>{for(let i=0,n=u16(ifd);i<n;i++){const e=ifd+2+i*12;if(u16(e)===tag) return e;}return 0;};
        const text=e=>{let r='';const at=t+u32(e+8);for(let i=0;i<19;i++) r+=String.fromCharCode(v.getUint8(at+i));return r;};
        const ifd0=t+u32(t+4),ex=find(ifd0,0x8769);
        const hit=(ex&&find(t+u32(ex+8),0x9003))||find(ifd0,0x0132);
        const m=hit&&/^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d)/.exec(text(hit));
        return m&&m[1]>'1970'?{date:m[1]+'-'+m[2]+'-'+m[3],time:m[4]}:null;
      }
      if((marker&0xFF00)!==0xFF00||marker===0xFFDA) break;
      o+=2+len;
    }
  }catch(e){}
  return null;
}
function takenAt(file,exif){
  if(exif) return exif;
  const d=file.lastModified?new Date(file.lastModified):new Date();
  return {date:isoDate(d),time:String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
}
/* every picture is made smaller here before it is stored, and one that cannot be is refused, never sent as it is.
   WebP is a third to a half smaller than JPEG at the same look; Safari cannot write it and gets JPEG. */
const PHOTO={side:2560,q:.82,top:600*1024},SMALL={side:800,q:.76};
async function decodeImage(file){
  try{const b=await createImageBitmap(file,{imageOrientation:'from-image'});return {src:b,w:b.width,h:b.height,done:()=>b.close&&b.close()};}catch(e){}
  /* some browsers open HEIC or very large photos only this way */
  const url=URL.createObjectURL(file),im=new Image();im.src=url;
  try{await im.decode();if(!im.naturalWidth) throw 0;return {src:im,w:im.naturalWidth,h:im.naturalHeight,done:()=>URL.revokeObjectURL(url)};}
  catch(e){URL.revokeObjectURL(url);throw {code:'unsupported_type',message:'「'+(file.name||'这张')+'」浏览器读不了，没有上传（iPhone 的 HEIC 请先导出成 JPG）'};}
}
function shrink(src,w,hh,side){
  const k=Math.min(1,side/Math.max(w,hh)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(hh*k));
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.imageSmoothingQuality='high';x.drawImage(src,0,0,c.width,c.height);return c;
}
let WEBP=true;
const toBlob=(c,t,q)=>new Promise(r=>c.toBlob(r,t,q));
async function encode(c,q){
  if(WEBP){const b=await toBlob(c,'image/webp',q);if(b&&b.type==='image/webp') return b;WEBP=false;}
  const b=await toBlob(c,'image/jpeg',q);if(!b) throw {code:'error',message:'这张照片太大，浏览器压缩不了，没有上传'};return b;
}
async function prepImage(file,side=PHOTO.side){
  const d=await decodeImage(file);
  try{
    let c=shrink(d.src,d.w,d.h,side),q=PHOTO.q,blob=await encode(c,q);
    while(blob.size>PHOTO.top&&q>.62){q-=.07;blob=await encode(c,q);}
    for(let m=2200;blob.size>PHOTO.top&&m>900;m*=.82) if(m<Math.max(c.width,c.height)){c=shrink(c,c.width,c.height,m);blob=await encode(c,.72);}
    /* already small (from WeChat, say): squeezing it again would only make it bigger or worse */
    if(Math.max(d.w,d.h)<=side&&file.size<=blob.size&&/^image\/(jpeg|webp|png)$/.test(file.type)) blob=file;
    return {blob,w:c.width,h:c.height,thumb:await encode(shrink(c,c.width,c.height,SMALL.side),SMALL.q)};
  }finally{d.done();}
}
/* photos from before there were small copies: make them quietly, one at a time, while the page is open */
let TH_ON=false;const TH_SKIP=new Set();
async function fillThumbs(){
  const can=()=>S.assets&&S.assets.addThumb&&!S.uploading&&!document.hidden;
  if(TH_ON||!can()||(navigator.connection&&navigator.connection.saveData)) return;TH_ON=true;
  try{for(const p of [...S.photos]){
    const id=p.assetId;if(!id||TH_SKIP.has(id)||!blobUrl(id)||window.claude.thumbUrl(id)) continue;
    if(!can()) break;TH_SKIP.add(id);
    try{const d=await decodeImage(await fetch(blobUrl(id)).then(r=>{if(!r.ok) throw r.status;return r.blob();}));
      try{const b=await encode(shrink(d.src,d.w,d.h,SMALL.side),SMALL.q);if(S.photos.some(x=>x.assetId===id)) await S.assets.addThumb(id,b);}finally{d.done();}
    }catch(e){console.warn('small copy',e);}
    await new Promise(r=>setTimeout(r,150));
  }}finally{TH_ON=false;}
}
setInterval(fillThumbs,8000);
/* one photo goes straight up; a batch asks first so it can be tagged in one go */
const IMG_RE=/\.(jpe?g|png|gif|webp|heic|heif|bmp)$/i,imagesOf=l=>[...l].filter(f=>/^image\//.test(f.type)||IMG_RE.test(f.name));
const noUpload=()=>S.uploading?'上一批还在传，传完再选':!S.db?'还在连接云端，稍等一下':!S.assets?'现在还不能上传照片（需要编辑权限）':''; /* why not now */
$('#home-file').onchange=e=>{const files=[...e.target.files];e.target.value='';uploadFiles(files);};
function uploadFiles(files,tagId,cat){
  if(!files.length||!S.assets||!S.db) return;
  if(S.uploading){toast('上一批还在传，等一下');return;}
  const id=tagId!==undefined?tagId:S.albumItem,it=id?itemById(id):null;
  if(it&&files.length===1&&!visitsOf(it).length&&!isGroup(it)&&it.place) runUpload(files,id);else openUpload(files,id,cat); /* one photo with nowhere to go also gets asked for a tag, one for an entry without a place gets asked for that */
}
const UL={files:[],urls:[],dates:[],tag:null,visit:undefined,name:'',cat:null,busy:false};
const ULP=tagPicker($('#ul-pick'),{dates:()=>UL.dates,
  pick:(id,k)=>{UL.tag=id;UL.visit=k;UL.name='';drawUpload();},
  create:(c,t,g)=>{UL.cat=c;UL.name=t;UL.parent=g||null;UL.tag=null;drawUpload();},
  form:(c,t,g)=>{const files=UL.files;$('#ulDlg').close();openItem(null,c,g);if(t) $('#it-title').value=t;fpAdd(files);}});
function openUpload(files,tagId,cat,visit){
  if($('#ulDlg').open) return;
  const at=tagId?itemById(tagId):null,g=isGroup(at)?at:null,it=g?null:at; /* a 合集 opens on what is inside it */
  Object.assign(UL,{files:[],urls:[],dates:[],bare:[],parent:null,tag:it?it.id:null,visit:it&&visit!=null?visit:undefined,name:'',cat:it?it.category:null,placeEdited:false});$('#ul-date').value='';
  ulAdd(files);ULP.reset(at?at.category:cat,g?g.id:(parentOf(it)||{}).id);drawUpload();$('#ulDlg').showModal();
}
/* where the place of what the photos go into lives: one of its times, or the entry itself (none for a 合集 or when the times are mixed) */
function placeHome(it,visit){if(!it||isGroup(it)) return null;const vis=visitsOf(it);return vis.length?(visit!=null?vis[visit]||null:null):it;}
/* a place typed while adding photos: an entry (or a time) that has none takes it, and so do its photos without one */
async function givePlace(id,visit,where){
  const it=itemById(id),home=placeHome(it,visit);if(!where||!home||home.place) return;
  const pl={place:where.place,placeId:where.placeId||null};
  const saved=await S.db.doc('items/'+id).change(old=>{
    const now=old&&{...old,id},h=placeHome(now,visit);if(!h||h.place) return undefined; /* it has one by now */
    return {...old,...(visitsOf(now).length?{visits:old.visits.map((v,i)=>i===visit?{...v,...pl}:v)}:{...pl,...(old.visits&&old.visits.length===1?{visits:[{...old.visits[0],...pl}]}:{})})};
  });
  Object.assign(it,saved);const vis=visitsOf(it);
  for(const p of (vis.length?visitPhotos(it).each[visit]||[]:photosOf(id)).filter(p=>!p.place)){await S.db.doc('photos/'+p.id).update(pl);Object.assign(p,pl);}
}
function ulPlace(){ /* the place box: filled in from where the photos go, until it is typed in */
  const it=UL.tag?itemById(UL.tag):null,home=placeHome(it,UL.visit);
  if(!UL.placeEdited){$('#ul-place').value=home&&home.place||'';geoShow('ul',home&&home.place?home:null);}
  const typed=$('#ul-place').value.trim(),title=it?'「'+it.title+'」':UL.name?'「'+UL.name+'」':'';
  $('#ul-place-tip').textContent=!typed||!title?'':home&&home.place?(typed!==home.place?'只改这批照片的地点，'+title+'原来的地点不变。':''):home||UL.name?title+'也会记上这个地点。':'';
}
async function ulAdd(files){
  UL.files.push(...files);UL.urls.push(...files.map(f=>URL.createObjectURL(f)));drawUlGrid();
  const all=UL.files,ex=await Promise.all(files.map(f=>exifTaken(f))),d=files.map((f,i)=>takenAt(f,ex[i]).date);
  if(all===UL.files&&$('#ulDlg').open){UL.dates.push(...d);UL.bare.push(...ex.map(e=>!e));drawUpload();if(!UL.tag&&!UL.name&&!($('#ul-pick .tk-q')||{}).value) ULP.draw();}
}
function drawUlGrid(){
  $('#ul-h').textContent='上传 '+UL.files.length+' 张照片';$('#ul-save').textContent='上传 '+UL.files.length+' 张';
  $('#ul-grid').replaceChildren(...UL.urls.map((u,i)=>h('span',{},h('img',{src:u,alt:UL.files[i].name,loading:'lazy'}),
    UL.urls.length>1?h('button',{type:'button','aria-label':'不传这张',onclick:()=>{URL.revokeObjectURL(u);UL.urls.splice(i,1);UL.files.splice(i,1);UL.dates.splice(i,1);UL.bare.splice(i,1);drawUlGrid();drawUpload();}},'×'):null)));
}
function drawUpload(){
  const it=UL.tag?itemById(UL.tag):null,vis=visitsOf(it),got=it||UL.name,g=it?parentOf(it):UL.parent?itemById(UL.parent):null;
  const dayRow=!it||isGroup(it),day=dayRow&&$('#ul-date').value,bare=(UL.bare||[]).filter(Boolean).length;
  $('#ul-date-row').hidden=!dayRow;
  $('#ul-date-tip').textContent=!dayRow?'':day?(UL.files.length>1?'这 '+UL.files.length+' 张都':'这张')+'记成 '+fmtDay(day)+'。':bare?(bare===UL.files.length?'这'+(bare>1?'几':'')+'张':'有 '+bare+' 张')+'没有拍摄时间（微信存的图常这样），不选会按保存那天算。':'';
  $('#ul-pick').hidden=!!got;$('#ul-got').hidden=!got;
  if(got) $('#ul-got').replaceChildren(h('span',{class:'ltag',style:'--sc:'+catColor(it?it.category:UL.cat)},h('span',{},(it?it.category:UL.cat)+' · '+(g?g.title+' · ':'')+(it?it.title:UL.name)+(vis.length&&UL.visit!=null?' · '+fmtDay(vis[UL.visit].date):''))),
    h('button',{type:'button',class:'edit-link',onclick:()=>{UL.tag=null;UL.visit=undefined;UL.name='';ULP.reset(it?it.category:UL.cat,isGroup(it)?it.id:g&&g.id);drawUpload();}},'换一个'),
    h('button',{type:'button',class:'edit-link',onclick:()=>{UL.tag=null;UL.visit=undefined;UL.name='';ULP.reset();drawUpload();}},'不加标签'));
  ulPlace();
  $('#ul-note').textContent=isGroup(it)?(day?'直接放进合集。':'直接放进合集，照片保留自己的日期。'):it?(vis.length?(UL.visit==null?'照片按自己的日期归到对应的那一次。':'日期和地点会跟这一次一致。'):daysOf(it).length>1?'地点跟标签一致，日期归到标签里最接近的那天。':'日期和地点会跟标签一致。'):UL.name?(day?'这是新标签，日期就用上面选的那天。':bare?'这是新标签。':'这是新标签，日期用照片的拍摄时间。'):'不选也能直接上传，之后在相册里多选再加。';
}
$('#ul-cancel').onclick=()=>$('#ulDlg').close();
$('#ul-date').addEventListener('change',drawUpload);
$('#ul-place').addEventListener('input',()=>{UL.placeEdited=true;ulPlace();});
$('#ulDlg').addEventListener('close',()=>{UL.urls.forEach(u=>URL.revokeObjectURL(u));UL.urls=[];$('#ul-grid').replaceChildren();});
$('#ul-save').onclick=async()=>{
  if(UL.busy) return;
  const typed=$('#ul-pick .tk-q'),left=!UL.tag&&!UL.name&&typed&&typed.value.trim();
  if(left){UL.cat=UL.cat||null;need($('#ul-pick .tk-list')||$('#ul-pick'),'「'+left+'」还没选上：点一下列表里的那一行（新建或已有的）');return;}
  UL.busy=true;
  try{
    const files=UL.files,name=UL.name,day=$('#ul-date-row').hidden?'':$('#ul-date').value;
    const place=$('#ul-place').value.trim(),where=place?{place,placeId:ULgeo&&ULgeo.placeId||null}:null;
    let id=UL.tag,isNew=false;
    if(name){
      /* dated by the shots; each photo keeps its own date */
      const times=await Promise.all(files.map(async f=>takenAt(f,await exifTaken(f))));
      const data={category:UL.cat,title:name,note:'',...dateFields(day?[day]:times.map(t=>t.date)),place:where?where.place:'',...(where&&where.placeId?{placeId:where.placeId}:{}),...(UL.parent?{parent:UL.parent}:{}),createdAt:Date.now()};
      if(!await run(async()=>{id=(await S.db.collection('items').add(data)).id;})) return;
      if(!itemById(id)) S.items=[...S.items,{id,...data}];
      isNew=true;
    }
    const visit=UL.visit;
    if(id&&!isNew&&where&&!await run(()=>givePlace(id,visit,where))) return;
    $('#ulDlg').close();
    runUpload(files,id||null,isNew,visit,day,where);
  }finally{UL.busy=false;}
};
/* Uploading. Each photo is a job that remembers how far it got, so trying again only does what is left. Its file and
   its record get their ids here: sending either one twice (the first answer may just have been lost) changes nothing. */
const UP={failed:[],summary:''}; /* the ones that did not get through, until they are sent or let go */
async function runUpload(files,tagId,keepDates,visit,day,where){ /* tagId: one for all, or a list with one for each file; day: a date chosen by hand; where: a place typed for them */
  if(S.uploading){toast('上一批还在传，等一下');return;}
  const at=Date.now();
  await sendPhotos(Array.from(files,(file,i)=>({file,tagId:Array.isArray(tagId)?tagId[i]:tagId,keepDates,visit,day,where,createdAt:at+i,photoId:crypto.randomUUID(),assetId:crypto.randomUUID()})));
}
async function sendPhoto(job){
  const tag=job.tagId?itemById(job.tagId)||null:null,where=job.where;
  if(!job.when){const when=takenAt(job.file,await exifTaken(job.file));if(job.day) when.date=job.day;job.when=when;}
  const when=job.when;
  const fill=tag&&!job.keepDates?tagFill(tag.id,when,job.visit):{},own=(fill.date&&fill.date!==when.date)||fill.place?{own:{date:when.date,time:when.time,place:'',placeId:null}}:{};
  const {blob,w,h:hh,thumb}=job.pic||(job.pic=await prepImage(job.file));
  if(!job.stored){job.tried=true;await S.assets.upload(blob,job.assetId);job.stored=true;}
  if(S.assets.addThumb) await S.assets.addThumb(job.assetId,thumb).catch(e=>console.warn('small copy',e)); /* fillThumbs tries again */
  await S.db.collection('photos').add({assetId:job.assetId,caption:'',place:tag&&tag.place||'',itemIds:tag?[tag.id]:[],w,h:hh,
    date:when.date,time:when.time,createdAt:job.createdAt,...own,...fill,...(where?{place:where.place,placeId:where.placeId||null}:{})},job.photoId);
}
async function sendPhotos(jobs){
  const quiet=S.view==='album'&&!$('#memDlg').open; /* the album button already shows progress */
  UP.failed=UP.failed.filter(j=>!jobs.includes(j));upFailPill();
  let ok=0;const failed=[];
  for(let i=0;i<jobs.length;i++){
    const job=jobs[i];
    S.uploading='上传中 '+(i+1)+' / '+jobs.length+'…';renderAlbum(false);if(!quiet) toast(S.uploading);
    try{await sendPhoto(job);ok++;forgetJob(job);}
    catch(e){console.error(e);job.why=errMsg(e);job.dead=!!e&&(e.code==='unsupported_type'||e.code==='too_large');failed.push(job);} /* dead: the same file can never get through */
  }
  S.uploading='';renderAlbum(false);
  UP.failed.push(...failed);UP.summary=failed.length?'成功 '+ok+' 张，失败 '+failed.length+' 张':'';
  upFailPill();
  if(failed.length){
    toast(UP.summary);
    if($$('dialog[open]').every(d=>d.id==='memDlg'||d.id==='upFailDlg'||d.classList.contains('mini'))&&$('#story').hidden&&$('#show').hidden) openUpFail();
  }else if(ok){toast('已上传 '+ok+' 张照片');Snd.play('ok');FX.confetti(innerWidth/2,innerHeight*.45,70);}
}
function forgetJob(job){if(job.url) URL.revokeObjectURL(job.url);job.url=job.pic=null;}
/* the ones that did not get through: a list to send again from, and a button that stays until it is dealt with */
function upFailPill(){
  let pill=$('.upfail-pill');const n=UP.failed.length;
  if(!n){if(pill) pill.remove();return;}
  if(!pill) document.body.append(pill=h('button',{class:'upfail-pill',type:'button',onclick:openUpFail}));
  pill.textContent=n+' 张照片没传上 · 点这里处理';
}
function openUpFail(){
  const n=UP.failed.length,again=UP.failed.filter(j=>!j.dead).length;if(!n) return;
  $('#upf-h').textContent=UP.summary||'还有 '+n+' 张没传上';
  $('#upf-list').replaceChildren(...UP.failed.map(j=>{
    if(!j.url&&j.pic) j.url=URL.createObjectURL(j.pic.thumb);
    return h('li',{},j.url?h('img',{src:j.url,alt:''}):h('i',{},'⚠'),h('span',{},h('b',{},j.file.name),h('small',{},j.why)));
  }));
  $('#upf-tip').textContent=again?'重试只传'+(again<n?'下面能传的那几张':'下面这几张')+'，传过的不会重复。刷新或关掉网页后这个清单就没了，要重新选。':'这几张再试也传不上，原因写在下面。';
  $('#upf-retry').hidden=$('#upf-later').hidden=!again;const drop=$('#upf-drop');drop.textContent=again?'不传了':'知道了';drop.classList.toggle('only',!again);
  if(!$('#upFailDlg').open) $('#upFailDlg').showModal();
}
$('#upf-later').onclick=()=>$('#upFailDlg').close();
$('#upf-retry').onclick=()=>{
  if(S.uploading){toast('上一批还在传，等一下');return;}
  $('#upFailDlg').close();sendPhotos(UP.failed.filter(j=>!j.dead));
};
$('#upf-drop').onclick=async()=>{
  const gone=UP.failed;UP.failed=[];UP.summary='';$('#upFailDlg').close();upFailPill();
  for(const job of gone){
    forgetJob(job);if(!job.tried) continue;
    /* take its file away too, but only after checking that no record points at it */
    try{if(!await S.db.doc('photos/'+job.photoId).change(()=>undefined)) await S.assets.delete(job.assetId);}
    catch(e){console.warn('left in storage',e);}
  }
};

/* drag photos from the computer onto the page: they join whatever is open (a memory or its album) */
const DZ={hide:0,internal:false};
const dzHas=e=>!DZ.internal&&!!e.dataTransfer&&[...e.dataTransfer.types].includes('Files');
/* where a drop would go: the open form or upload window, the open memory, or the card or section under the pointer */
function dzTarget(e){
  const top=$$('dialog[open]').filter(d=>d.id!=='memDlg'&&!d.classList.contains('mini'));
  if(top.length){
    if(top.length>1) return null;
    if(top[0].id==='itemDlg'&&!$('#it-photos').hidden) return {form:true,text:'松手加到这一条'};
    if(top[0].id==='ulDlg') return {more:true,text:'松手一起上传'};
    return null;
  }
  if($('#memDlg').open) return {id:MEM.id};
  if(!$('#story').hidden||!$('#show').hidden) return null;
  if(S.view==='album') return {id:S.albumItem&&itemById(S.albumItem)?S.albumItem:null};
  if(S.view==='recap'&&e){
    const at=document.elementsFromPoint(e.clientX,e.clientY),hit=q=>{const x=at.find(n=>n.closest&&n.closest(q));return x&&x.closest(q);};
    const card=hit('#v-recap [data-item]');if(card&&itemById(card.dataset.item)) return {id:card.dataset.item};
    const sec=hit('#v-recap .sec[data-cat]');if(sec&&photoCats().includes(sec.dataset.cat)) return {cat:sec.dataset.cat,text:'松手加到「'+sec.dataset.cat+'」'};
  }
  return {id:null};
}
function dzHide(){clearTimeout(DZ.hide);const z=$('#dropzone');if(z.matches('.on')){z.classList.remove('on');if(z.hidePopover) z.hidePopover();}}
function dzShow(t){
  const z=$('#dropzone'),it=t.id?itemById(t.id):null;
  $('#dropzone-text').textContent=t.text?t.text:it?'松手上传到「'+(it.title||'这条回忆')+'」':'松手上传到相册';
  if(!z.matches('.on')){z.classList.add('on');if(z.showPopover) z.showPopover();} /* top layer, so it also covers the popup */
  clearTimeout(DZ.hide);DZ.hide=setTimeout(dzHide,200); /* dragover repeats while the file is over the page */
}
/* dragging a photo already on the page also reports "Files": ignore those */
document.addEventListener('dragstart',()=>{DZ.internal=true;});
document.addEventListener('dragend',()=>{DZ.internal=false;});
['dragenter','dragover'].forEach(n=>window.addEventListener(n,e=>{
  if(!dzHas(e)) return;
  e.preventDefault();
  const t=S.assets&&S.db?dzTarget(e):null;
  e.dataTransfer.dropEffect=t?'copy':'none';
  if(t) dzShow(t);
}));
window.addEventListener('drop',e=>{
  if(!dzHas(e)) return;
  e.preventDefault();dzHide(); /* never let the browser open the file instead */
  const t=S.assets&&S.db?dzTarget(e):null;
  if(!t) return;
  const files=imagesOf(e.dataTransfer.files);
  if(!files.length){toast('这里只能拖照片');return;}
  if(t.form){fpAdd(files);return;}
  if(t.more){ulAdd(files);return;}
  if(t.cat&&photoFirst(t.cat)){openItem(null,t.cat);fpAdd(files);return;}
  uploadFiles(files,t.id||null,t.cat);
});

/* Back (a swipe from the left edge on iPhone, the back button on Android or in a browser) closes what is open
   on top — a photo, a detail window, the year's story, the slideshow — instead of changing the page under it. */
/* Every layer on top (any window, the photo, the story, the slideshow, the theme panel, a quiz being played) has one
   history step. Back closes the top one: the Android back, a browser's back, or on iPhone a swipe in from the left edge.
   Each step remembers how many layers were open (n), so closing with a button takes exactly the right steps off again. */
const BK={stack:[],skip:0,t:0,next:null};
const bkDepth=()=>{const st=history.state;return st&&st.bk?(st.n||1):0;};
function bkPush(id){try{history.pushState({bk:id,n:BK.stack.length},'');}catch(e){}}
function bkOpen(id,close){
  const had=BK.stack.find(x=>x.id===id);if(had){had.close=close;return;} /* already there (every window is when it opens): this way of closing wins */
  BK.stack.push({id,close});bkPush(id);
}
function bkClosed(id){
  const k=BK.stack.findIndex(x=>x.id===id);if(k<0) return;BK.stack.splice(k,1);
  clearTimeout(BK.t);BK.t=setTimeout(()=>{const extra=bkDepth()-BK.stack.length;if(extra>0){BK.skip++;history.go(-extra);}else bkNext();},0);
}
function bkNext(){const go=BK.next;BK.next=null;if(go) go();}
/* going to another page while a quiz is being answered, 多选 is on or the theme panel is open: those close first, and go
   runs once their steps are off the history, so none stays behind to swallow a press of back. False when nothing is open. */
function closeThen(go){
  if(!BK.stack.length) return false;
  BK.next=go;[...BK.stack].reverse().forEach(x=>x.close());BK.stack.slice().forEach(x=>bkClosed(x.id));return true;
}
const layerOpen=top=>{const el=document.getElementById(top.id);return el instanceof HTMLDialogElement?el.open:BK.stack.includes(top);};
addEventListener('popstate',()=>{
  if(BK.skip){BK.skip--;if(!BK.skip) bkNext();return;}
  const top=BK.stack[BK.stack.length-1];if(!top||bkDepth()>=BK.stack.length) return;
  top.close();
  /* still open (it went back one level, or a form with changes asks first): its step goes back on */
  if(layerOpen(top)&&bkDepth()<BK.stack.length) bkPush(top.id);
});
/* every window registers itself when it opens, and back closes it the way Esc does (a form decides for itself what Esc means) */
function escClose(d){if(d.dispatchEvent(new Event('cancel',{cancelable:true}))) d.close();}
const showModal0=HTMLDialogElement.prototype.showModal;
HTMLDialogElement.prototype.showModal=function(){showModal0.call(this);if(this.id) bkOpen(this.id,()=>escClose(this));};
document.addEventListener('close',e=>{if(e.target instanceof HTMLDialogElement&&e.target.id&&!e.target.open) bkClosed(e.target.id);},true); /* closed and opened again at once: the news of the closing comes late, and is about the time before */
/* what back means when nothing is open on top: a quiz set goes back to the list, a tag back to where it came from, any other page to 首页 */
function appBack(){
  if(BK.stack.length){history.back();return;}
  const d=[...document.querySelectorAll('dialog[open]')].pop();if(d){escClose(d);return;}
  if(S.view==='quiz'&&Q.open){Q.open=null;Q.manage=false;drawQuiz();window.scrollTo({top:0});return;}
  if(tagFromHash()){const was=location.hash;history.back();setTimeout(()=>{if(location.hash===was) location.replace('#album');},450);return;}
  if(S.view!=='home') tabTo('#home');
}
/* iPhone, opened from the home screen: there is no browser back there, so a swipe in from the left edge does what back does */
(()=>{
  const ios=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  if(!ios||!(navigator.standalone===true||matchMedia('(display-mode: standalone)').matches)) return;
  const tip=h('div',{class:'edge-back','aria-hidden':'true'},'‹');let g=null;
  addEventListener('touchstart',e=>{
    g=null;if(e.touches.length!==1) return;const t=e.touches[0];
    if(t.clientX>20||(e.target.closest&&e.target.closest('canvas,input,textarea,.ring3d,.cp-card,.lb-zoom'))) return;
    g={x:t.clientX,y:t.clientY,dx:0,on:false};
  },{passive:true});
  addEventListener('touchmove',e=>{
    if(!g) return;const t=e.touches[0],dx=t.clientX-g.x,dy=t.clientY-g.y;
    if(!g.on){
      if(Math.abs(dy)>16&&Math.abs(dy)>dx){g=null;return;}
      if(dx<14) return;
      g.on=true;([...document.querySelectorAll('dialog[open]')].pop()||document.body).append(tip);tip.style.top=t.clientY+'px';tip.classList.add('on');
    }
    g.dx=dx;tip.style.setProperty('--x',Math.min(dx,120)+'px');tip.classList.toggle('go',dx>76);
  },{passive:true});
  const end=go=>{if(!g) return;const ok=go&&g.on&&g.dx>76;g=null;tip.classList.remove('on','go');if(ok){try{navigator.vibrate&&navigator.vibrate(12);}catch(er){}appBack();}};
  addEventListener('touchend',()=>end(true),{passive:true});addEventListener('touchcancel',()=>end(false),{passive:true});
})();

/* lightbox */
const LB={list:[],i:0,photo:null,busy:false,was:null};
let lbResetDel=()=>{};
function openLB(id,list){
  LB.list=[...(list&&list.length?list:sortedPhotos())];
  LB.i=Math.max(0,LB.list.findIndex(p=>p.id===id));LB.photo=LB.list[LB.i];LBP.reset();
  fillLB();$('#lb').showModal();bkOpen('lb',()=>$('#lb').close());
}
function fillLB(){
  const p=LB.list[LB.i];if(!p){$('#lb').close();return;}
  const cur=S.photos.find(x=>x.id===p.id)||p;
  /* the small copy at full size at once, the sharp one as soon as it is here */
  const im=$('#lb-img'),full=blobUrl(cur.assetId),low=thumbUrl(cur.assetId);
  if(cur.w&&cur.h){im.style.setProperty('--ar',cur.w/cur.h);im.style.setProperty('--w',cur.w+'px');}else im.removeAttribute('style');
  im.classList.toggle('sized',!!(cur.w&&cur.h));im.dataset.full=full;im.src=low;
  if(full!==low){const x=new Image();x.src=full;x.decode().then(()=>{if(im.dataset.full===full) im.src=full;}).catch(()=>{if(im.dataset.full===full) im.src=full;});}
  $('#lb-caption').value=cur.caption||'';$('#lb-place').value=cur.place||'';geoShow('lb',cur);$('#lb-date').value=cur.date||'';
  LB.was=lbData(cur);
  $('#lb-count').textContent=(LB.i+1)+' / '+LB.list.length;
  $('#lb-prev').hidden=$('#lb-next').hidden=LB.list.length<2;
  drawLbTags(cur);$('#lb-left').hidden=true;
  lbResetDel();
}
/* tags on one photo (a tag is a 回顾 entry) */
const LBP=tagPicker($('#lb-pick'),{dates:()=>[LB.photo&&LB.photo.date],mine:()=>LB.photo?tagsOf(LB.photo):[],
  pick:(id,k,again)=>{const p=LB.photo,mine=tagsOf(p),out=sameSection(mine,id),it=itemById(id);LBP.reset();
    setTags(p,mine.includes(id)?mine:[...mine.filter(x=>!out.includes(x)),id],k,again?id:undefined,out.length?'已换到「'+it.title+'」':'');},
  create:(c,t,g)=>{const p=LB.photo;LBP.reset();newTag(p,c,t,g);}});
function drawLbTags(p){
  const mine=tagsOf(p);
  $('#lb-tags').replaceChildren(...(mine.length?mine.map(id=>h('span',{class:'ltag',style:'--sc:'+catColor(itemById(id).category)},
    h('button',{type:'button','aria-label':'回到回顾',onclick:()=>goMemory(id)},'# '+itemById(id).title+' ›'),
    h('button',{type:'button','aria-label':'去掉这个标签',onclick:async()=>{await setTags(p,mine.filter(x=>x!==id));offerDelete(id);}},'×'))):[h('span',{class:'muted'},'还没有标签')]));
  LB.photo=p;LBP.draw();
}
/* a tag just taken off its last photo, with nothing written in it, was most likely a slip: offer to delete it */
function offerDelete(id){
  const it=itemById(id),box=$('#lb-left');box.hidden=true;box.replaceChildren();
  if(!it||isGroup(it)||kindOf(it.category)||photosOf(id).length||it.note||it.note2||visitsOf(it).length) return;
  const del=h('button',{type:'button',class:'btn danger small'},'删除这个标签');
  twoStep(del,async()=>{if(await run(()=>S.db.doc('items/'+id).delete(),'已删除「'+it.title+'」')){S.items=S.items.filter(x=>x.id!==id);box.hidden=true;LBP.draw();}});
  box.replaceChildren(h('span',{},'「'+it.title+'」现在一张照片也没有了，删掉这个标签吗？'),h('span',{class:'lb-left-do'},del,h('button',{type:'button',class:'edit-link',onclick:()=>{box.hidden=true;}},'留着')));
  box.hidden=false;
}
async function newTag(p,category,title,parent){
  title=title.trim();if(!title){toast('先写标签名');return;}
  if(LB.busy) return;LB.busy=true;
  try{
    const same=sameTag(category,title,parent);
    let id=same&&same.id;
    if(!id){
      const data={category,title,note:'',date:p.date||isoDate(new Date()),place:p.place||'',...(parent?{parent}:{}),createdAt:Date.now()};
      if(!await run(async()=>{id=(await S.db.collection('items').add(data)).id;})) return;
      if(!itemById(id)) S.items=[...S.items,{id,...data}]; /* show it before the live update lands */
    }
    const mine=tagsOf(p),out=sameSection(mine,id);
    await setTags(p,[...new Set([...mine.filter(x=>!out.includes(x)),id])],undefined,undefined,out.length?'已换到「'+title+'」':'');
  }finally{LB.busy=false;}
}
/* A photo remembers the date and place it came with (own), so taking a wrong tag off can give them back. */
function withOwn(p,patch){
  if(!patch||p.own) return patch;
  const moved=('date' in patch&&patch.date!==p.date)||('place' in patch&&(patch.place||'')!==(p.place||''));
  return moved?{...patch,own:{date:p.date||null,time:p.time||null,place:p.place||'',placeId:p.placeId||null}}:patch;
}
/* A dish (or a 纪念日) photo belongs to one of them: choosing another one in the same section moves it there. */
const sameSection=(mine,id)=>{const it=itemById(id);return it&&photoFirst(it.category)?mine.filter(x=>x!==id&&(itemById(x)||{}).category===it.category):[];};
async function setTags(p,itemIds,k,again,msg){
  const before=(S.photos.find(x=>x.id===p.id)||p).itemIds||[];
  let patch=Object.assign({itemIds},...itemIds.filter(id=>id===again||!before.includes(id)).map(id=>tagFill(id,p,k)));
  const gone=before.filter(id=>!itemIds.includes(id)),added=itemIds.filter(id=>!before.includes(id));
  if(gone.length&&!added.length){ /* a tag taken off: the date (and place) it had given the photo go back */
    const gave=gone.map(id=>itemById(id)&&tagFill(id,p)).find(f=>f&&f.date&&f.date===p.date);
    if(gave){
      const rest=itemIds.map(id=>tagFill(id,p)).find(f=>f&&f.date);
      if(rest) Object.assign(patch,rest);
      else if(p.own){Object.assign(patch,{date:p.own.date||p.date,time:p.own.time||p.time||null});if(gave.place&&gave.place===p.place) Object.assign(patch,{place:p.own.place||'',placeId:p.own.placeId||null});}
    }
  }
  patch=withOwn(p,patch);
  if(await run(()=>S.db.doc('photos/'+p.id).update(patch),msg||'标签已保存')){
    const cur=S.photos.find(x=>x.id===p.id)||p;
    Object.assign(p,patch);Object.assign(cur,patch);
    const shown=LB.list[LB.i];if(shown&&shown.id===p.id){
      Object.assign(shown,patch);drawLbTags(cur);
      if(patch.date) $('#lb-date').value=patch.date; /* so 保存 does not write the old values back */
      if('place' in patch){$('#lb-place').value=patch.place||'';geoShow('lb',patch);}
      const now=lbData(shown);if(patch.date) LB.was.date=now.date;if('place' in patch){LB.was.place=now.place;LB.was.placeId=now.placeId;}
    }
    if(S.view==='album') renderAlbum(false);
  }
}
const lbData=p=>({caption:$('#lb-caption').value.trim(),place:$('#lb-place').value.trim(),placeId:LBgeo&&$('#lb-place').value.trim()&&LBgeo.placeId||null,date:$('#lb-date').value||p.date||isoDate(new Date())});
/* Only what was changed on this screen is written, compared with what the boxes held when the photo came up: a
   caption the other one saved meanwhile is not put back to the old one. */
function lbChanged(now){
  const was=LB.was||{},d={};
  if(now.caption!==was.caption) d.caption=now.caption;
  if(now.date!==was.date) d.date=now.date;
  if(now.place!==was.place||now.placeId!==was.placeId){d.place=now.place;d.placeId=now.placeId;}
  return d;
}
function lbKeep(){ /* moving on to another photo saves what was typed on this one */
  const p=LB.list[LB.i];if(!p||!S.db) return;
  const now=lbData(p),d=lbChanged(now);if(!Object.keys(d).length) return;
  LB.was=now;Object.assign(p,d);run(()=>S.db.doc('photos/'+p.id).update(d),'已保存');
}
function lbStep(d){if(LB.list.length<2)return;lbKeep();LB.i=(LB.i+d+LB.list.length)%LB.list.length;LBP.reset();fillLB();}
$('#lb-prev').onclick=()=>lbStep(-1);$('#lb-next').onclick=()=>lbStep(1);
$('#lb-close').onclick=()=>$('#lb').close();
$('#lb').addEventListener('close',()=>{lbKeep();bkClosed('lb');}); /* a date or caption changed and then 关闭 (or back) is kept, not lost */
$('#lb-save').onclick=async()=>{
  const p=LB.list[LB.i];if(!p)return;
  const now=lbData(p),data=lbChanged(now);
  if(!Object.keys(data).length){toast('已保存');$('#lb').close();return;}
  if(await run(()=>S.db.doc('photos/'+p.id).update(data),'已保存')){LB.was=now;Object.assign(p,data);$('#lb').close();if(S.view==='album') renderAlbum(false);}
};
lbResetDel=twoStep($('#lb-del'),async()=>{
  const p=LB.list[LB.i];if(!p)return;
  /* not gone yet: it waits in 最近删除 for 30 days (album page, at the bottom) */
  const ok=await run(()=>S.db.doc('photos/'+p.id).update({trashedAt:Date.now()}),'移到「最近删除」了（在相册最下面），30 天内能恢复');
  if(!ok) return;
  LB.list.splice(LB.i,1);if(LB.i>=LB.list.length)LB.i=0;fillLB();
});

/* slideshow */
const SH={list:[],i:0,acc:0,paused:false,timer:null,dur:5200};
function openShow(list){
  SH.list=[...(list&&list.length?list:sortedPhotos())];if(!SH.list.length) return;
  SH.i=0;SH.paused=false;$('#show-pause').textContent='暂停';
  $('#show-stage').replaceChildren();$('#show').hidden=false;document.body.style.overflow='hidden';bkOpen('show',closeShow);
  showSlide();clearInterval(SH.timer);
  SH.timer=setInterval(()=>{
    if(SH.paused) return;SH.acc+=100;$('#show-bar').style.width=Math.min(100,SH.acc/SH.dur*100)+'%';
    if(SH.acc>=SH.dur) showStep(1);
  },100);
}
function showSlide(){
  const p=SH.list[SH.i],stage=$('#show-stage'),src=blobUrl(p.assetId);SH.acc=0;$('#show-bar').style.width='0';
  const layer=h('div',{class:'show-layer'},
    h('img',{class:'bg',src:thumbUrl(p.assetId),alt:''}),
    h('img',{class:'fg',src,alt:p.caption||'',style:'--ks:'+rnd(1.06,1.16).toFixed(3)+';--kx:'+rnd(-2.5,2.5).toFixed(2)+'%;--ky:'+rnd(-2,2).toFixed(2)+'%'}));
  [...stage.children].forEach(o=>{o.classList.remove('on');setTimeout(()=>o.remove(),1400);});
  stage.append(layer);requestAnimationFrame(()=>requestAnimationFrame(()=>layer.classList.add('on')));
  const cap=$('#show-cap');cap.replaceChildren(p.caption||p.place||'',h('small',{},[p.place&&p.caption?p.place:'',fmtFull(p.date)].filter(Boolean).join(' · ')));
}
function showStep(d){if(!SH.list.length)return;SH.i=(SH.i+d+SH.list.length)%SH.list.length;showSlide();}
function closeShow(){if($('#show').hidden) return;bkClosed('show');clearInterval(SH.timer);SH.timer=null;$('#show').hidden=true;document.body.style.overflow='';$('#show-stage').replaceChildren();}
$('#show-x').onclick=closeShow;$('#show-prev').onclick=()=>showStep(-1);$('#show-next').onclick=()=>showStep(1);
$('#show-pause').onclick=()=>{SH.paused=!SH.paused;$('#show-pause').textContent=SH.paused?'继续':'暂停';};

/* ---------- recap ---------- */
function renderRecap(anim){
  const v=mount('v-recap',anim);
  if(!S.recapPicked&&S.recapYear===CUR_YEAR&&S.loaded.items&&!S.items.some(i=>inYear(i,CUR_YEAR))&&S.items.some(i=>inYear(i,CUR_YEAR-1))) S.recapYear=CUR_YEAR-1;
  const ys=years().sort((p,q)=>p-q);if(!ys.includes(S.recapYear)) S.recapYear=CUR_YEAR;
  const y=S.recapYear,monthly=y>FIRST_YEAR,locked=monthly&&!monthOpen(y,0);
  if(!monthly||(S.recapMonth!=null&&!monthOpen(y,S.recapMonth))) S.recapMonth=null;
  let items=S.items.filter(i=>inYear(i,y));
  let photos=sortedPhotos().filter(p=>yearOf(p)===y);
  v.append(h('div',{class:'page-h'},h('h1',{},y+(monthly?' 回顾':' 年度回顾')),h('span',{class:'grow'}),
    h('div',{class:'years',role:'group','aria-label':'选年份'},ys.map(yy=>h('button',{class:'yearbtn'+(yy===y?' on':''),type:'button','aria-pressed':String(yy===y),
      onclick:()=>{S.recapPicked=true;if(yy!==S.recapYear) morph(yy>S.recapYear?'next':'prev',()=>{S.recapYear=yy;S.recapMonth=null;renderRecap(false);});}},yy,yy>FIRST_YEAR&&!monthOpen(yy,0)?h('span',{},'🔒'):null)))));
  if(waiting('items')){v.append(h('div',{class:'cards skel','aria-label':'回忆加载中'},[...Array(3)].map(()=>h('div',{class:'card'},h('i'),h('i'),h('i')))));return;}
  if(monthly){
    v.append(monthGrid(y,items,photos));
    if(locked){reveal(v);return;}
    if(S.recapMonth!=null){items=items.filter(i=>inMonth(i,y,S.recapMonth));photos=photos.filter(p=>monthOf(p)===S.recapMonth);}
  }
  const play=h('button',{class:'playbtn',type:'button',onclick:e=>openStory(y,S.recapMonth,e)},'播放 '+(S.recapMonth!=null?(S.recapMonth+1)+' 月':y)+' 回顾');
  play.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>');
  v.append(play);
  v.append(h('div',{class:'recap-sum'},h('span',{},photos.length+' 张照片'),h('span',{},real(items).length+' 条回忆'),
    cats().filter(c=>items.some(i=>i.category===c)).map(c=>h('span',{},c+' '+real(items).filter(i=>i.category===c).length))));
  const folds=[];
  cats().forEach(c=>{
    const every=items.filter(i=>i.category===c),n=real(every).length,gs=every.length-n;
    const list=topOf(every).map(it=>[firstDay(it),it]).sort((a,b)=>a[0].localeCompare(b[0])).map(x=>x[1]); /* what sits in a 合集 shows inside it */
    const kind=kindOf(c),add=()=>openItem(null,c);
    if(kind==='show') list.sort((a,b)=>(a.order??a.createdAt??0)-(b.order??b.createdAt??0)); /* dragged into any order */
    const bar=kind==='show'&&list.length?media().filters(list,()=>glide(()=>renderRecap(false))):null,seen=bar?list.filter(media().matches):list;
    const grid=kind?media().section(kind,seen,c,list.length):list.length?h('div',{class:'cards'},list.map(it=>itemCard(it))):
      h('div',{class:'cards'},h('button',{class:'card card-add',type:'button',onclick:add},photoFirst(c)?'还没有照片，点这里加'+(isDay(c)?'一个节日或纪念日':'一道吃的'):'这一类今年还没记，点这里加一条'));
    if(list.length) folds.push(fold(grid,[y,S.recapMonth,c,bar?media().filterKey():''].join('|'),tile(kind==='show',kind==='music'?'＋ 做个歌单':'＋ 添加','','tile-add',add)));
    v.append(h('div',{class:'sec rv','data-cat':c,style:'--sc:'+catColor(c)},
      h('div',{class:'sec-h'},h('i'),h('h2',{},c),h('span',{class:'n'},(n?n+' 条':'')+(gs?' · '+gs+' 个合集':'')),h('span',{class:'grow'}),
        !kind&&(isFood(c)||groupsIn(c).length)?h('button',{class:'btn small',type:'button',onclick:()=>openGroup(null,c)},'+ 合集'):null,
        h('button',{class:'btn small',type:'button',onclick:add},kind==='music'?'+ 歌单':'+ 添加')),
      bar,grid));
  });
  folds.forEach(g=>g._fit()); /* needs the grids on the page to know how many fit in a row */
  if(photos.length) v.append(highlights(y,photos));
  reveal(v);
}
function monthGrid(y,items,photos){
  const months=[...Array(12).keys()],open=months.filter(m=>monthOpen(y,m)).length;
  const days=Math.ceil((new Date(y,0,1).getTime()-Date.now())/864e5);
  return h('div',{class:'rv'},
    h('p',{class:'muted months-note'},open?'已解锁 '+open+' / 12 个月。点一个月只看那个月，再点一下看全年。':'每到一个月解锁一格，还有 '+days+' 天解锁 1 月。'),
    h('div',{class:'months'},months.map(m=>{
      if(!monthOpen(y,m)) return h('div',{class:'month locked'},h('b',{},(m+1)+' 月'),h('span',{},'🔒'),h('small',{},(m+1)+' 月 1 日解锁'));
      const np=photos.filter(p=>monthOf(p)===m).length,ni=items.filter(i=>inMonth(i,y,m)).length;
      return h('button',{type:'button',class:'month'+(S.recapMonth===m?' on':''),'aria-pressed':String(S.recapMonth===m),
          onclick:()=>{S.recapMonth=S.recapMonth===m?null:m;renderRecap(false);}},
        h('b',{},(m+1)+' 月'),h('small',{},[np?np+' 张照片':'',ni?ni+' 条回忆':''].filter(Boolean).join(' · ')||'还没记东西'));
    })));
}
/* A section shows about one row (at least 4 slots). While there is room the last box adds another entry;
   once it is full that box becomes 显示更多. */
const OPENED=new Set();
function tile(poster,title,sub,cls,onclick){
  const text=[h('b',{},title),h('small',{},sub)];
  return h('button',{type:'button',class:(poster?'tile tile-poster ':'card card-add tile ')+cls,onclick},poster?h('span',{class:'tile-box'},text):text);
}
/* one row (or a few on a phone) by default; the last slot shows the real next entry, blurred at the edge, and opens the rest */
function fold(grid,key,addTile){
  const cards=[...grid.children];
  const flip=open=>glide(()=>{if(open) OPENED.add(key);else OPENED.delete(key);grid._fit();});
  const less=tile(grid.classList.contains('posters'),'收起','','tile-less',()=>flip(false));
  const rest=h('small',{});
  const veil=h('span',{class:'peek-more',role:'button',tabindex:'0',
    onclick:e=>{e.stopPropagation();e.preventDefault();if(!veil.parentNode._moved) flip(true);},
    onkeydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();flip(true);}}},
    h('span',{},h('b',{},'显示更多'),rest));
  grid.append(addTile,less);grid.classList.add('fold');
  grid._fit=()=>{
    if(!grid.offsetParent) return;
    const cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length||1,slots=cols*Math.ceil(4/cols);
    const full=cards.length>=slots,open=OPENED.has(key),folded=full&&!open;
    veil.remove();
    cards.forEach((c,i)=>{c.hidden=folded&&i>=slots;c.classList.toggle('peek',folded&&i===slots-1);c.classList.toggle('peek-down',folded&&i===slots-1&&cols===1);});
    if(folded){cards[slots-1].append(veil);rest.textContent=cards.length>slots?'还有 '+(cards.length-slots)+' 个':'';}
    addTile.hidden=folded;less.hidden=!(full&&open);
  };
  return grid;
}
window.addEventListener('resize',()=>$$('#v-recap .fold').forEach(g=>g._fit()));
/* 照片精选: one pile per tag, at most five photos showing */
const PILE=[[-2,0,0],[6,11,3],[-8,-12,6],[11,17,10],[-13,-18,12]]; /* rotation, x, y of each sheet from the top down */
/* the photos that stand for a memory: the ones picked for it, otherwise the newest */
const PICKS=5;
function front(it,list){const by=new Map(list.map(p=>[p.id,p])),own=(it&&it.picks||[]).map(id=>by.get(id)).filter(Boolean);return own.length&&list.length>PICKS?own:list;}
function pile(title,list,go,it){
  return h('button',{type:'button',class:'stack',onclick:go,'aria-label':title+'，'+list.length+' 张照片'},
    h('span',{class:'pile'},front(it,list).slice(0,PILE.length).map((p,k)=>{const [r,x,y]=PILE[k],src=thumbUrl(p.assetId);
      return h('span',{class:'sheet',style:'--r:'+r+'deg;--x:'+x+'px;--y:'+y+'px;z-index:'+(PILE.length-k)},src?h('img',{src,alt:'',loading:'lazy',draggable:'false'}):null);}).reverse()),
    h('b',{},title),h('small',{},list.length+' 张'));
}
function highlights(y,photos){
  const by=new Map(),rest=[];
  for(const p of photos){
    const ids=tagsOf(p).filter(id=>!kindOf(itemById(id).category));
    if(!ids.length) rest.push(p);
    for(const id of new Set(ids.map(id=>(parentOf(itemById(id))||{id}).id))){if(!by.has(id)) by.set(id,[]);by.get(id).push(p);}
  }
  const tags=[...by.keys()].map(itemById).sort((a,b)=>firstDay(a).localeCompare(firstDay(b)));
  const toAlbum=()=>{S.albumYear=y;location.hash='#album';};
  return h('div',{class:'sec rv',style:'--sc:var(--line)'},h('div',{class:'sec-h'},h('i'),h('h2',{},'照片精选'),h('span',{class:'n'},photos.length+' 张'),h('span',{class:'grow'}),
      h('a',{class:'btn small',href:'#album',onclick:()=>{S.albumYear=y;}},'去相册')),
    photoCats().map(c=>{
      const own=tags.filter(it=>it.category===c);
      return own.length?h('div',{class:'stackset',style:'--sc:'+catColor(c)},h('h3',{},c),h('div',{class:'stacks'},own.map(it=>pile(it.title||'（未命名）',by.get(it.id),()=>openMemory(it.id),it)))):null;}),
    rest.length?h('div',{class:'stackset'},h('h3',{},'还没打标签'),h('div',{class:'stacks'},pile('没有标签的照片',rest,toAlbum))):null);
}
function itemById(id){return S.items.find(i=>i.id===id);}
function tagsOf(p){return (p.itemIds||[]).filter(id=>itemById(id));}
function photosOf(id){
  const ids=new Set([id]);if(isGroup(itemById(id))) kidsOf(id).forEach(k=>ids.add(k.id));
  return sortedPhotos().filter(p=>(p.itemIds||[]).some(x=>ids.has(x)));
}
function mapUrl(it){
  if(it.placeId) return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(it.place||'地点')+'&query_place_id='+encodeURIComponent(it.placeId);
  const q=it.lat!=null&&it.lng!=null?it.lat+','+it.lng:it.place;
  return q?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q):'';
}
const placeNames=it=>isGroup(it)?[...new Set(kidsOf(it.id).flatMap(placeNames))]:[...new Set((visitsOf(it).length?visitsOf(it):[it]).map(v=>v.place).filter(Boolean))];
function placeLink(it){
  if(visitsOf(it).length||isGroup(it)){const n=placeNames(it);return n.length?h('span',{},'📍 '+n.slice(0,3).join('、')+(n.length>3?' 等':'')):null;}
  const url=mapUrl(it);if(!url) return null;
  return h('a',{class:'placelink',href:url,target:'_blank',rel:'noopener noreferrer',onclick:e=>e.stopPropagation()},'📍 '+(it.place||'在地图上看'));
}
/* a 合集 on the page: four of its photos, and what is inside */
function groupCard(it){
  const kids=kidsOf(it.id),ps=photosOf(it.id),pics=[...(it.picks||[]).map(id=>ps.find(p=>p.id===id)),...kids.map(k=>front(k,photosOf(k.id))[0]),...ps].filter(Boolean),four=[...new Set(pics)].slice(0,4);
  const go=()=>openMemory(it.id);
  const el=h('div',{class:'card card-link tilt group-card'+(four.length?' food-card':''),role:'button',tabindex:'0','data-item':it.id,'aria-label':(it.title||'')+'，合集，里面有 '+kids.length+' 条',onclick:go,
      onkeydown:e=>{if(e.target===el&&(e.key==='Enter'||e.key===' ')){e.preventDefault();go();}}},
    four.length?h('div',{class:'food-cover group-cover n'+four.length},four.map(p=>h('img',{src:thumbUrl(p.assetId),alt:'',loading:'lazy'}))):null,
    h('h3',{},it.title||'（未命名）'),h('div',{class:'group-in'},h('b',{},'合集 · '+kids.length+' 条'),kids.length?h('span',{},kids.slice(0,4).map(k=>k.title).join('、')+(kids.length>4?'…':'')):null),
    noteRows(it),
    h('div',{class:'meta'},daysOf(it).length&&(kids.length||ps.length)?h('span',{},fmtDays(it)):null,placeLink(it)),
    h('div',{class:'thumbs'},h('span',{},ps.length?ps.length+' 张照片 →':'点开往里加 →')),
    h('button',{class:'btn small edit',type:'button','aria-label':'编辑',onclick:e=>{e.stopPropagation();openItem(it);}},'编辑'));
  return el;
}
function itemCard(it){
  if(isGroup(it)) return groupCard(it);
  const ps=photosOf(it.id);
  const go=()=>openMemory(it.id);
  const food=photoFirst(it.category),cover=food&&ps.length?front(it,ps)[0]:null;
  const el=h('div',{class:'card card-link tilt'+(cover?' food-card':''),role:'button',tabindex:'0','data-item':it.id,'aria-label':(it.title||'')+'：看详情',onclick:go,
      onkeydown:e=>{if(e.target===el&&(e.key==='Enter'||e.key===' ')){e.preventDefault();go();}}},
    cover?h('img',{class:'food-cover',src:thumbUrl(cover.assetId),alt:'',loading:'lazy'}):null,
    h('h3',{},it.title||'（未命名）'),
    noteRows(it),
    h('div',{class:'meta'},it.date?h('span',{},fmtDays(it)):null,placeLink(it)),
    h('div',{class:'thumbs'},front(it,ps).slice(cover?1:0,cover?4:3).map(p=>h('img',{src:thumbUrl(p.assetId),alt:'',loading:'lazy'})),
      h('span',{},ps.length?ps.length+' 张照片 →':'查看详情 →')),
    h('button',{class:'btn small edit',type:'button','aria-label':'编辑',onclick:e=>{e.stopPropagation();openItem(it);}},'编辑'));
  return el;
}

/* activity detail popup */
const MEM={id:null,sig:'',psig:'',pending:null,pick:null,mv:null,v:0,addK:null,back:[]}; /* back: the entries this window came through (a 合集 before one of its entries) */ /* pick: photo ids while choosing the five; mv: photo ids being moved between visits */
function openMemory(id){
  const x=itemById(id);
  if(x&&kindOf(x.category)){media().open(id);return;}
  MEM.back=[];memShow(id);
  if(itemById(id)&&!$('#memDlg').open){$('#memDlg').showModal();bkOpen('memDlg',memStep);}
}
function memShow(id){MEM.id=id;MEM.sig=MEM.psig='';MEM.pick=null;MEM.mv=null;MEM.v=0;MEM.addK=null;dayForm(false);drawMem();$('#memDlg .dlg').scrollTop=0;}
/* inside the window: a 合集 opens one of its entries and 返回 goes back to the 合集; × closes the whole window */
function memGo(id){
  if(MEM.back[MEM.back.length-1]===id) MEM.back.pop();else if(MEM.id&&MEM.id!==id) MEM.back.push(MEM.id);
  memShow(id);
}
function memBack(){
  while(MEM.back.length){const id=MEM.back.pop();if(itemById(id)){memShow(id);return;}}
  $('#memDlg').close();
}
/* the back gesture and Esc take one step too, and the window stays on the history until its last step */
function memStep(){if(MEM.back.length){memBack();bkPush('memDlg');}else $('#memDlg').close();}
/* from a photo tag or the album: go to 回顾 and show that activity */
function goMemory(id){
  const it=itemById(id);if(!it) return;
  if($('#lb').open) $('#lb').close();
  if(!isGroup(it)) S.recapYear=yearOf(it);else if(!inYear(it,S.recapYear)) S.recapYear=+(firstDay(it).slice(0,4)||CUR_YEAR);
  if(S.view==='recap'){renderRecap(false);openMemory(id);}
  else{MEM.pending=id;const to=()=>{location.hash='#recap';};if(!closeThen(to)) to();} /* what was open is closed first, with its steps taken off the history */
}
/* which photos belong to which time; two on one day are told apart by the place */
function visitPhotos(it){
  const vis=visitsOf(it),left=new Set(photosOf(it.id));
  const each=vis.map((v,k)=>{
    const twin=vis.some((o,j)=>j!==k&&o.date===v.date),mine=[...left].filter(p=>p.date===v.date&&(!twin||(p.place||'')===(v.place||'')));
    mine.forEach(p=>left.delete(p));return mine;
  });
  return {each,rest:[...left]};
}
$('#mem-file').onchange=()=>{
  const files=[...$('#mem-file').files];$('#mem-file').value='';
  if(!files.length||!itemById(MEM.id)) return;
  if(!S.assets){toast('现在还不能上传照片');return;}
  const home=placeHome(itemById(MEM.id),MEM.to);
  if(home&&!home.place) openUpload(files,MEM.id,null,MEM.to);else runUpload(files,MEM.id,false,MEM.to); /* no place yet: the upload window offers one */
};
function drawMem(){
  const it=itemById(MEM.id);
  if(!it){if(MEM.back.length) memBack();else if($('#memDlg').open) $('#memDlg').close();return;}
  const grp=isGroup(it),up=parentOf(it),kids=grp?kidsOf(it.id):[];
  const prev=itemById(MEM.back[MEM.back.length-1]),backUp=!!(prev&&up&&prev.id===up.id); /* came from its 合集: the button below goes back there */
  $('#mem-close').textContent=prev?'‹ 返回'+(isGroup(prev)?'合集':''):'关闭';
  const sig=JSON.stringify([backUp,up&&up.title,grp&&daysOf(it),kids.length,placeNames(it),it.title,it.category,it.date,it.dates,it.visits,MEM.v,it.note,it.note2,whoName(0),whoName(1),it.place,it.lat,it.lng,it.placeId,gmKey()]);
  if(sig!==MEM.sig){ /* rebuilt only on change, so the map does not reload */
    MEM.sig=sig;
    $('#mem-title').textContent=it.title||'（未命名）';
    $('#mem-info').replaceChildren(...[
      up&&!backUp?h('button',{type:'button',class:'mem-up',onclick:()=>memGo(up.id)},'‹ 合集：'+up.title):null,
      h('div',{class:'tagmeta'},h('span',{},it.category+(grp?' · 合集 · '+kids.length+' 条':'')),it.date&&(!grp||kids.length)?h('span',{},fmtDays(it,true)):null,it.wishId?h('span',{},'来自愿望清单'):null),
      ...noteRows(it,'mem-note')].filter(Boolean));
    /* location sits below the photos */
    const link=placeLink(it);
    const vis=visitsOf(it).filter(hasMap),at=vis.length?vis[MEM.v]||vis[0]:it;
    $('#mem-days').replaceChildren(...(vis.length>1?vis.map((v,k)=>h('button',{type:'button',class:'chip'+(v===at?' on':''),'aria-pressed':String(v===at),onclick:()=>{MEM.v=k;drawMem();}},fmtDay(v.date)+' '+(v.place||''))):[]),
      grp?'':h('button',{type:'button',class:'chip add',id:'mem-day-add',onclick:()=>dayForm($('#mem-newday').hidden)},'＋ 加其他日期'));
    $('#mem-where').replaceChildren(...[link&&!visitsOf(it).length?h('div',{class:'tagmeta'},link):null,hasMap(at)?mapFrame(at):null].filter(Boolean));
  }
  const ps=photosOf(it.id),pick=MEM.pick,own=(it.picks||[]).filter(id=>ps.some(p=>p.id===id));
  const mv=MEM.mv,psig=JSON.stringify([kids.map(k=>[k.id,k.title,k.date,k.dates]),it.visits,ps.map(p=>p.id+blobUrl(p.assetId)+p.date+(p.place||'')),pick,own,mv,MEM.addK]);
  if(psig!==MEM.psig||!$('#mem-photos').childElementCount){
    MEM.psig=psig;
    const tap=(p)=>{
      if(mv){MEM.mv=mv.includes(p.id)?mv.filter(x=>x!==p.id):[...mv,p.id];const top=$('#memDlg .dlg').scrollTop;drawMem();$('#memDlg .dlg').scrollTop=top;return;}
      if(!pick) return openLB(p.id,ps);
      if(pick.includes(p.id)) MEM.pick=pick.filter(x=>x!==p.id);
      else if(pick.length>=PICKS){toast('最多选 '+PICKS+' 张，先去掉一张');return;}
      else MEM.pick=[...pick,p.id];
      const top=$('#mem-photos').scrollTop,dt=$('#memDlg').scrollTop;drawMem();$('#mem-photos').scrollTop=top;$('#memDlg').scrollTop=dt;
    };
    $('#mem-photos').classList.toggle('picking',!!(pick||mv));
    const thumb=(p,vk)=>{const k=pick?pick.indexOf(p.id):-1,on=mv&&mv.includes(p.id); /* vk: which time it sits in ('' for 其他日期), when there are several */
      const b=h('button',{type:'button',class:k>=0||on?'picked':'','aria-label':p.caption||(pick||mv?'选这张':'查看照片'),'aria-pressed':pick||mv?String(k>=0||!!on):null,'data-k':vk==null?null:String(vk),onclick:()=>{if(!b._moved) tap(p);}},
        h('img',{src:thumbUrl(p.assetId),alt:p.caption||'',loading:'lazy',draggable:'false'}),k>=0?h('span',{class:'pick-no'},k+1):on?h('span',{class:'pick-no'},'✓'):null);
      if(vk!=null&&!pick&&!mv) visitDrag(b,p);
      return b;};
    const vis=visitsOf(it),{each,rest}=visitPhotos(it),parts=[];
    if(vis.length>1&&ps.length&&!pick) parts.push(mv?h('div',{class:'mem-visit mem-mv-tip'},h('span',{},mv.length?'已选 '+mv.length+' 张，点那一次旁边的「挪到…」':'点照片选中（可以选好几张），再点要挪去的那一次'),h('button',{type:'button',class:'btn small primary',onclick:()=>{MEM.mv=null;drawMem();}},'完成')):
      h('div',{class:'mem-visit mem-mv-tip'},h('span',{class:'muted'},'放错了第几次？按住照片拖到那一次'),h('button',{type:'button',class:'btn small',id:'mem-mv',onclick:()=>{MEM.mv=[];drawMem();}},'选好几张一起挪')));
    const many=vis.length>1; /* photos can be dragged from one time to another */
    vis.forEach((v,k)=>parts.push(
      h('div',{class:'mem-visit','data-k':many?String(k):null},h('b',{},'第 '+(k+1)+' 次'),h('span',{},fmtFull(v.date)),placeLink(v),
        mv?h('button',{type:'button',class:'btn small primary mem-moveto',disabled:!mv.length||mv.every(id=>each[k].some(p=>p.id===id))?true:null,onclick:()=>visitMove(it,k)},mv.length?'挪到第 '+(k+1)+' 次':'先选照片'):
        null,v.note?h('p',{},v.note):null),
      ...each[k].map(p=>thumb(p,many?k:null)),
      ...(pick||mv?[]:addTiles(it,k).map(t=>{if(many) t.dataset.k=k;return t;}))));
    if(vis.length&&rest.length) parts.push(h('div',{class:'mem-visit','data-k':many?'':null},h('b',{},'其他日期')));
    $('#mem-move').hidden=grp||!!kindOf(it.category);
    if(grp&&!pick){ /* what is inside first, then photos put straight into the 合集 */
      const loose=ps.filter(p=>(p.itemIds||[]).includes(it.id)&&!kids.some(k=>p.itemIds.includes(k.id)));
      $('#mem-photos').replaceChildren(h('div',{class:'mem-kids'},kids.map(k=>{const kp=photosOf(k.id),c=front(k,kp)[0];
          return h('div',{class:'mem-kid-w'},h('button',{type:'button',class:'mem-kid-mv','aria-label':'移动或改日期：'+(k.title||''),title:'移动 / 改日期',onclick:e=>{e.stopPropagation();openMove(k.id);}},'⇄'),h('button',{type:'button',class:'mem-kid',onclick:()=>memGo(k.id)},c?h('img',{src:thumbUrl(c.assetId),alt:'',loading:'lazy'}):h('i',{},'还没有照片'),h('b',{},k.title||'（未命名）'),h('small',{},[fmtDays(k),kp.length?kp.length+' 张':''].filter(Boolean).join(' · '))));}),
          h('button',{type:'button',class:'mem-kid add',id:'mem-kid-add',onclick:()=>openItem(null,it.category,it.id)},h('i',{},'＋'),h('b',{},isFood(it.category)?'加一样吃的':'加一条'))),
        h('button',{type:'button',class:'edit-link mem-have',onclick:()=>openItem(it)},'把已经记过的放进来'),
        ...(loose.length?[h('div',{class:'mem-visit'},h('b',{},'没有细分的照片')),...loose.map(p=>thumb(p))]:[]));
    }else $('#mem-photos').replaceChildren(...parts,...(vis.length||ps.length?rest.map(p=>thumb(p,many?'':null)):[h('div',{class:'muted mem-none'},'还没有照片。')]),
      ...(vis.length||pick||mv?[]:addTiles(it,'all'))); /* without separate times: one tile for the whole entry, right here (it used to jump to the album and close the window) */
    const redo=v=>()=>{MEM.pick=v;drawMem();};
    if(mv){$('#mem-pick').replaceChildren();return;}
    $('#mem-pick').replaceChildren(...(ps.length<=PICKS?[]:pick?[h('span',{class:'muted'},'选 '+PICKS+' 张放进照片精选，第 1 张在最上面（'+pick.length+' / '+PICKS+'）'),
        h('button',{type:'button',class:'btn small',onclick:redo(null)},'取消'),h('button',{type:'button',class:'btn small primary',id:'mem-pick-save',onclick:savePicks},'保存')]:
      [h('button',{type:'button',class:'btn small',onclick:redo(own)},own.length?'换精选照片（已选 '+own.length+' 张）':'挑 '+PICKS+' 张做精选')]));
  }
}
/* one 「＋ 加照片」 for each time; it opens into 上传新照片 / 从相册里挑 (there used to be a link and a button for every time) */
function addTiles(it,k){ /* k: which time, or 'all' for an entry without separate times */
  const one=k==='all'?undefined:k,label=k==='all'?'加照片':'给第 '+(k+1)+' 次加照片';
  const up=()=>{MEM.to=one;MEM.addK=null;$('#mem-file').click();},keep=fn=>()=>{const top=$('#memDlg .dlg').scrollTop;fn();$('#memDlg .dlg').scrollTop=top;};
  if(MEM.addK!==k) return [h('button',{type:'button',class:'fp-add mem-addto','aria-label':label,onclick:S.photos.length?keep(()=>{MEM.addK=k;drawMem();}):up},'＋ 加照片')];
  return [h('div',{class:'mem-add-pick',role:'group','aria-label':label},
    h('button',{type:'button',onclick:up},'上传新照片'),
    h('button',{type:'button',onclick:()=>{MEM.addK=null;openTagPick(it,one);}},'从相册里挑'),
    h('button',{type:'button',class:'x','aria-label':'收起',onclick:keep(()=>{MEM.addK=null;drawMem();})},'×'))];
}
/* drag a photo onto another time (第几次) and drop it there, like sorting the posters:
   a mouse drags at once, a finger holds first (so the window still scrolls); near the edge the window scrolls along */
function visitDrag(el,p){
  let d=null;
  el.addEventListener('pointerdown',e=>{
    if(e.button||d||MEM.pick||MEM.mv) return;
    el._moved=false;
    const touch=e.pointerType!=='mouse',x=e.clientX,y=e.clientY,box=$('#memDlg .dlg'),from=el.dataset.k===''?null:+el.dataset.k;
    d={x,y,ghost:null,timer:0,k:null,raf:0};
    const follow=()=>{d.ghost.style.left=(d.x-d.dx)+'px';d.ghost.style.top=(d.y-d.dy)+'px';};
    const mark=k=>{if(d.k===k) return;d.k=k;$$('#mem-photos [data-k]').forEach(n=>n.classList.toggle('drop-on',k!=null&&k!==from&&n.dataset.k===String(k)));};
    const hit=()=>{const t=(document.elementFromPoint(d.x,d.y)||document.body).closest('#mem-photos [data-k]');mark(t&&t.dataset.k!==''?+t.dataset.k:null);};
    const edge=()=>{ /* hold it near the top or bottom: the window scrolls */
      if(!d||!d.ghost) return;const r=box.getBoundingClientRect(),m=60;
      const v=d.y<r.top+m?-(r.top+m-d.y)/5:d.y>r.bottom-m?(d.y-r.bottom+m)/5:0;
      if(v){box.scrollTop+=v;hit();}d.raf=requestAnimationFrame(edge);
    };
    const begin=()=>{
      const r=el.getBoundingClientRect();
      d.ghost=el.cloneNode(true);d.ghost.classList.add('drag-ghost','mem-ghost');d.ghost.style.width=r.width+'px';d.ghost.style.height=r.height+'px';
      d.dx=x-r.left;d.dy=y-r.top;$('#memDlg').append(d.ghost);el.classList.add('dragging');el._moved=true;follow();
      $('#mem-photos').classList.add('drag-on');try{if(navigator.vibrate) navigator.vibrate(12);}catch(_){}
      d.raf=requestAnimationFrame(edge);
    };
    const move=ev=>{
      d.x=ev.clientX;d.y=ev.clientY;
      if(!d.ghost){if(Math.hypot(d.x-x,d.y-y)<8) return;if(touch){stop();return;}begin();} /* a finger that moves first is scrolling */
      follow();hit();
    };
    const stop=()=>{
      clearTimeout(d.timer);cancelAnimationFrame(d.raf);
      removeEventListener('pointermove',move);removeEventListener('pointerup',stop);removeEventListener('pointercancel',stop);
      const g=d.ghost,k=d.k;d=null;
      $$('#mem-photos .drop-on').forEach(n=>n.classList.remove('drop-on'));$('#mem-photos').classList.remove('drag-on');
      if(!g) return;
      g.remove();el.classList.remove('dragging');setTimeout(()=>{el._moved=false;},50);
      if(k!=null&&k!==from) dropTo(p,k);
    };
    addEventListener('pointermove',move);addEventListener('pointerup',stop);addEventListener('pointercancel',stop);
    if(touch) d.timer=setTimeout(begin,350);
  });
  el.addEventListener('touchmove',e=>{if(d&&d.ghost) e.preventDefault();},{passive:false});
  el.addEventListener('contextmenu',e=>{if(d) e.preventDefault();});
  el.addEventListener('dragstart',e=>e.preventDefault());
}
async function dropTo(p,k){
  const it=itemById(MEM.id);if(!it) return;
  if(await patchPhotos([p],x=>withOwn(x,tagFill(it.id,x,k)),'已挪到第 '+(k+1)+' 次')) drawMem();
}
/* photos chosen in the detail window go to another time (第几次): its date and place */
async function visitMove(it,k){
  const ids=MEM.mv||[],photos=S.photos.filter(p=>ids.includes(p.id));if(!photos.length) return;
  if(await patchPhotos(photos,p=>withOwn(p,tagFill(it.id,p,k)),'已把 '+photos.length+' 张挪到第 '+(k+1)+' 次')){MEM.mv=[];drawMem();if(S.view==='album') renderAlbum(false);}
}
/* another day for this memory, added right in the detail window */
function dayForm(open){
  const it=itemById(MEM.id),box=$('#mem-newday');box.hidden=!open||!it;
  $('#mv-place').value='';$('#mv-note').value='';geoShow('mv',null);
  if(box.hidden) return;
  const have=daysOf(it),stray=photosOf(it.id).map(p=>p.date).filter(d=>d&&!have.includes(d)).sort()[0],span=!visitsOf(it).length&&have.length>1;
  $('#mv-date').value=stray||isoDate(new Date()); /* a day its photos already have, if one is missing */
  box.classList.toggle('span',span);
  box.scrollIntoView({block:'nearest',behavior:REDUCE?'auto':'smooth'});
}
$('#mv-cancel').onclick=()=>dayForm(false);
/* what one more day (or one more time) changes on an entry; words when it cannot be added */
function dayPatch(it,date,place,note,geo){
  const vis=visitsOf(it),days=daysOf(it);
  if(!vis.length&&days.length>1) return days.includes(date)?'这一天已经在里面了':dateFields([...days,date]); /* a stretch of days: just one more day */
  const list=vis.length?it.visits:days.length?[{date:it.date,place:it.place||'',note:'',...(geoOf(it)||{})}]:[];
  if(list.some(v=>v.date===date&&(v.place||'')===place)) return '这一天已经有了';
  const all=[...list,{date,place,note,...(place&&geo||{})}].sort((a,b)=>a.date.localeCompare(b.date)),f=dateFields(all.map(v=>v.date));
  return {visits:all,date:f.date,dates:f.dates||null,place:'',placeId:null,lat:null,lng:null};
}
$('#mv-save').onclick=async()=>{
  const it=itemById(MEM.id),date=$('#mv-date').value,place=$('#mv-place').value.trim();
  if(!it||MEM.busy) return;
  if(!date){need($('.pk[data-for=mv-date]')||$('#mv-date'),'先选日期');return;}
  const note=$('#mv-note').value.trim(),geo=MVgeo;
  let patch=dayPatch(it,date,place,note,geo),saved=null;
  if(typeof patch==='string'){toast(patch);return;}
  MEM.busy=true;
  const ok=await run(async()=>{saved=await S.db.doc('items/'+it.id).change(old=>{
    if(!old) throw new Error('gone');
    patch=dayPatch({...old,id:it.id},date,place,note,geo); /* worked out again on what is there now */
    return typeof patch==='string'?undefined:{...old,...patch};
  });},'');
  MEM.busy=false;
  if(!ok) return;
  if(typeof patch==='string'){toast(patch);return;}
  toast('已加上 '+fmtDay(date));
  S.items=S.items.map(x=>x.id===it.id?{id:it.id,...saved}:x);dayForm(false);
  const now=itemById(it.id),maps=visitsOf(now).filter(hasMap),k=visitsOf(now).findIndex(v=>v.date===date&&(v.place||'')===place);
  MEM.v=Math.max(0,maps.findIndex(v=>v.date===date&&(v.place||'')===place));drawMem();
  if(S.view==='recap') renderRecap(false);
  const head=$$('#mem-photos .mem-visit')[k];if(k>=0&&head) head.scrollIntoView({block:'center',behavior:REDUCE?'auto':'smooth'}); /* its own 加照片 is there */
};
async function savePicks(){
  const id=MEM.id,picks=MEM.pick||[];
  if(!await run(()=>S.db.doc('items/'+id).update({picks}),picks.length?'精选照片已保存':'已恢复自动挑选')) return;
  S.items=S.items.map(x=>x.id===id?{...x,picks}:x);MEM.pick=null;drawMem();if(S.view==='recap') renderRecap(false);
}
$('#mem-close').onclick=()=>{if(MEM.back.length) memBack();else $('#memDlg').close();};
$('#mem-x').onclick=()=>$('#memDlg').close();
$('#memDlg').addEventListener('cancel',e=>{if(MEM.back.length){e.preventDefault();memBack();}}); /* Esc: one step back */
$('#memDlg').addEventListener('close',()=>{if($('#memDlg').open) return;MEM.back=[];bkClosed('memDlg');});
$('#mem-edit').onclick=()=>{const it=itemById(MEM.id);if(it) openItem(it);};
$('#mem-move').onclick=()=>openMove(MEM.id);
/* 移动 / 改日期: put an entry on another day, in another 合集 or section, in one small window; its photos come along */
const MO={id:null,was:null};
function openMove(id){
  const it=itemById(id);if(!it||isGroup(it)||kindOf(it.category)) return;MO.id=id;
  const multi=!!(it.dates&&it.dates.length>1)||visitsOf(it).length>0,ps=photosOf(id);
  $('#mo-h').textContent='移动「'+(it.title||'（未命名）')+'」';
  $('#mo-date').value=it.date||'';$('#mo-date-wrap').hidden=multi;$('#mo-days').hidden=!multi;
  $('#mo-photos').checked=true;$('#mo-photos-wrap').hidden=multi||!ps.length;
  $('#mo-photos-t').textContent=ps.length>1?'这 '+ps.length+' 张照片也一起改到这一天':'照片也一起改到这一天';
  $('#mo-cat').replaceChildren(...cats().filter(c=>!kindOf(c)).map(c=>h('option',{value:c},c)));$('#mo-cat').value=it.category;
  moParents(parentOf(it)?it.parent:'');
  MO.was={cat:$('#mo-cat').value,parent:$('#mo-parent').value||'',date:$('#mo-date').value}; /* what the window read when it opened */
  $('#moDlg').showModal();
}
function moParents(want){
  const gs=groupsIn($('#mo-cat').value);
  $('#mo-parent').replaceChildren(h('option',{value:''},'不放进合集'),...gs.map(g=>h('option',{value:g.id},g.title)));
  $('#mo-parent').value=gs.some(g=>g.id===want)?want:'';$('#mo-parent-wrap').hidden=!gs.length;
}
$('#mo-cat').addEventListener('change',()=>moParents(''));
$('#mo-cancel').onclick=()=>$('#moDlg').close();
$('#mo-save').onclick=async()=>{
  const it=itemById(MO.id);if(!it||MO.busy) return;
  const day=$('#mo-date-wrap').hidden?'':$('#mo-date').value,cat=$('#mo-cat').value,parent=$('#mo-parent').value||'';
  const patch={}; /* only what was changed here, so a move made on the other phone is not undone */
  if(cat!==MO.was.cat) patch.category=cat;
  if(parent!==MO.was.parent) patch.parent=parent;
  if(day&&day!==MO.was.date) patch.date=day;
  const to=patch.date||(day&&it.date); /* a date not touched here is the one the entry has now */
  const fix=to&&$('#mo-photos').checked?photosOf(MO.id).filter(p=>p.date!==to):[];
  if(!Object.keys(patch).length&&!fix.length){$('#moDlg').close();return;}
  MO.busy=true;
  try{
    if(Object.keys(patch).length&&!await run(()=>S.db.doc('items/'+MO.id).update(patch),'')) return;
    Object.assign(it,patch);
    if(fix.length) await patchPhotos(fix,p=>withOwn(p,{date:to}),'');
    $('#moDlg').close();Snd.play('pop');
    const g=patch.parent?itemById(patch.parent):null;
    toast(['已'+(patch.category||'parent' in patch?'移到'+(g?'「'+g.title+'」':'「'+(patch.category||it.category)+'」'):'改好'),patch.date?fmtDay(patch.date):'',fix.length?fix.length+' 张照片也改到了这一天':''].filter(Boolean).join('，'));
    if(!inYear(it,S.recapYear)) S.recapYear=yearOf(it);
    rerender();
  }finally{MO.busy=false;}
};
$('#memDlg').addEventListener('click',e=>{if(e.target===$('#memDlg')) $('#memDlg').close();});
for(const id of ['#lb','#itemDlg']) $(id).addEventListener('close',()=>{if($('#memDlg').open) drawMem();});

/* location: Google Places suggestions, using the Maps key saved in site settings
   (it lives in the database, never in this public repo) */
let ITgeo=null;
const GEO={timer:0,seq:0,last:'',label:'',lib:null,token:null,at:'it'};
const gmKey=()=>(S.settings.gmapsKey||'').trim();
/* every entry has two notes, one each: note (first person) and note2 */
const whoName=k=>String((k?S.settings.nameB:S.settings.nameA)||'').trim()||(k?'她':'他');
const noteRows=(it,cls)=>[it.note,it.note2].map((t,k)=>t?h('p',{class:(cls?cls+' ':'')+'who-note'},h('b',{},whoName(k)),t):null).filter(Boolean);
const drawNames=()=>{$$('.nm-a').forEach(e=>e.textContent=whoName(0));$$('.nm-b').forEach(e=>e.textContent=whoName(1));};
function gmLoad(){
  if(GEO.lib) return GEO.lib;
  GEO.lib=new Promise((res,rej)=>{
    window.__gmReady=()=>google.maps.importLibrary('places').then(res,rej);
    const s=document.createElement('script');
    s.referrerPolicy='strict-origin-when-cross-origin';
    s.src='https://maps.googleapis.com/maps/api/js?loading=async&callback=__gmReady&language=zh-CN&region=CA&key='+encodeURIComponent(gmKey());
    s.onerror=()=>{GEO.lib=null;s.remove();rej(new Error('maps script'));};
    document.head.append(s);
  });
  return GEO.lib;
}
/* the same search serves the memory form (it), the photo window (lb) and the extra-day form in the detail window (mv) */
let LBgeo=null,MVgeo=null,ULgeo=null,TGgeo=null; /* ul: the upload window, tg: picking photos from the album */
const geo$=k=>$('#'+GEO.at+'-'+k);
const geoNow=()=>GEO.at==='lb'?LBgeo:GEO.at==='mv'?MVgeo:GEO.at==='ul'?ULgeo:GEO.at==='tg'?TGgeo:ITgeo;
const geoSet=v=>{if(GEO.at==='lb') LBgeo=v;else if(GEO.at==='mv') MVgeo=v;else if(GEO.at==='ul') ULgeo=v;else if(GEO.at==='tg') TGgeo=v;else ITgeo=v;};
const geoOf=v=>v&&v.placeId?{placeId:v.placeId}:v&&v.lat!=null&&v.lng!=null?{lat:v.lat,lng:v.lng}:null;
function geoShow(at,v){geoReset();GEO.at=at;GEO.label='';geoReset();geoSet(geoOf(v));drawGeo();}
function drawGeo(){
  const box=geo$('geo-state');box.replaceChildren();
  const at=geoNow();if(!at) return;
  box.append(h('span',{},'✓ 已定位'+(GEO.label?'：'+GEO.label:'')),
    h('a',{href:mapUrl({...at,place:geo$('place').value}),target:'_blank',rel:'noopener noreferrer'},'在地图上核对'),
    h('button',{class:'edit-link',type:'button',onclick:()=>{geoSet(null);drawGeo();}},'清除定位'));
}
function geoReset(){clearTimeout(GEO.timer);GEO.seq++;GEO.last='';geo$('geo-list').replaceChildren();}
function geoNote(text){geo$('geo-list').replaceChildren(h('div',{class:'muted'},text));geoReveal();}
/* the place box sits low in the form: bring the suggestions up from behind the button bar (and a phone's keyboard) */
function geoReveal(){
  const box=geo$('place'),list=geo$('geo-list'),dlg=box.closest('dialog');if(!dlg||!dlg.open) return;
  let sc=list;while(sc&&sc!==dlg&&!(sc.scrollHeight>sc.clientHeight+1&&/auto|scroll/.test(getComputedStyle(sc).overflowY))) sc=sc.parentElement;
  const bar=$('.dlg-actions',dlg),r=sc.getBoundingClientRect(),stuck=bar&&getComputedStyle(bar).position==='sticky';
  const end=stuck?Math.min(bar.getBoundingClientRect().top,r.bottom):r.bottom,over=list.getBoundingClientRect().bottom+8-end;
  if(over>0) sc.scrollBy({top:Math.min(over,box.getBoundingClientRect().top-r.top-34),behavior:REDUCE?'auto':'smooth'});
}
async function geoSearch(){
  const q=geo$('place').value.trim();
  if(q.length<2){geoReset();return;}
  if(!gmKey()){geoNote('要用地点搜索，先在首页“设置”里填 Google Maps key。只写名字也可以保存。');return;}
  if(q===GEO.last) return;
  GEO.last=q;const seq=++GEO.seq;
  if(!geo$('geo-list').querySelector('.geo-opt')) geoNote('搜索中…');
  const slow=setTimeout(()=>{if(seq===GEO.seq){GEO.last='';geoNote('Google 地图一直没回应，再打一个字试试。');}},8000);
  try{
    const {AutocompleteSuggestion,AutocompleteSessionToken}=await gmLoad();
    GEO.token=GEO.token||new AutocompleteSessionToken();
    const {suggestions}=await AutocompleteSuggestion.fetchAutocompleteSuggestions({input:q,sessionToken:GEO.token,
      language:'zh-CN',region:'ca',locationBias:{center:{lat:49.25,lng:-123.1},radius:50000}}); /* Vancouver first */
    if(seq!==GEO.seq) return; /* a newer keystroke won */
    geoList(suggestions.map(x=>x.placePrediction).filter(Boolean).map(p=>(
      {main:String(p.mainText||p.text),sub:String(p.secondaryText||''),placeId:p.placeId})));
  }catch(e){
    if(seq!==GEO.seq) return;
    console.error(e);GEO.last='';
    geoNote('Google 地图没连上，检查一下网站设置里的 key。');
  }finally{clearTimeout(slow);}
}
function geoList(found){
  if(!found.length){geoNote('没找到匹配的地点。只写名字也可以直接保存。');return;}
  const list=found.map(l=>h('button',{type:'button',class:'geo-opt',onclick:()=>{
    const full=l.main.slice(0,80);
    geo$('place').value=full;geoSet({placeId:l.placeId});GEO.label=l.main;
    geoReset();GEO.token=null;GEO.last=full;drawGeo();}},h('b',{},l.main),l.sub?h('small',{},l.sub):null));
  list.push(h('div',{class:'gm-attr',translate:'no'},'Google Maps'));
  geo$('geo-list').replaceChildren(...list);geoReveal();
}
function geoSoon(){clearTimeout(GEO.timer);GEO.timer=setTimeout(geoSearch,300);}
/* don't search half-typed pinyin: wait for the input method to commit */
for(const at of ['it','lb','mv','ul','tg']){
  const box=$('#'+at+'-place'),use=()=>{if(GEO.at!==at){geoReset();GEO.at=at;GEO.label='';}};
  box.oninput=e=>{use();if(!e.isComposing) geoSoon();};
  box.addEventListener('compositionend',()=>{use();geoSoon();});
  box.onkeydown=e=>{if(enterKey(e)){e.preventDefault();use();clearTimeout(GEO.timer);GEO.last='';geoSearch();}};
}
let IT=null;
let itResetDel=()=>{},ITdirty=false,ITask=0;
$('#itemDlg').addEventListener('input',()=>{ITdirty=true;});
function itLeave(){
  if(QK.slot!=null&&!FP.list.length){$('#itemDlg').close();return;} /* what was typed is kept as a draft (photos cannot be) */
  if((ITdirty||FP.list.length)&&Date.now()-ITask>3000){ITask=Date.now();toast('还没保存。再点一次就不要了');return;}
  $('#itemDlg').close();
}
$('#itemDlg').addEventListener('cancel',e=>{if(e.target!==$('#itemDlg')) return;e.preventDefault();itLeave();});
$('#itemDlg').addEventListener('pointerdown',e=>{if(e.target===$('#itemDlg')) itLeave();});
/* photos chosen in the form: new files and ones already in the album, saved together with the entry */
const FP={list:[],split:false,dated:false}; /* list: {file,url} or {id} (already in the album), each with a name when split */
function fpClear(){FP.list.forEach(x=>x.url&&URL.revokeObjectURL(x.url));FP.list=[];FP.split=false;}
const fpSrc=x=>x.url||thumbUrl((S.photos.find(p=>p.id===x.id)||{}).assetId);
/* the day of one photo in 每张单独一条: its shooting date, changed with a tap */
function fpDay(x,k){
  if(x.id&&!x.date) x.date=(S.photos.find(p=>p.id===x.id)||{}).date||'';
  const inp=h('input',{type:'date','data-short':'','aria-label':'第 '+(k+1)+' 张的日期'}),box=h('div',{class:'fp-day'+(x.bare&&!x.picked?' bare':'')},inp);
  if(window.Controls) Controls.date(inp);
  inp.value=x.date||'';inp.addEventListener('change',()=>{x.date=inp.value;x.picked=true;box.classList.remove('bare');const w=box.querySelector('small');if(w) w.remove();});
  if(x.bare&&!x.picked) box.append(h('small',{},'没有拍摄时间，确认一下'));
  return box;
}
function drawFP(){
  const cat=$('#it-cat').value,food=photoFirst(cat),box=$('#it-photos');box.hidden=!food;
  $('#it-title').placeholder=isFood(cat)?'菜名 / 店名':food?'圣诞节 / 生日 / 在一起一周年':'去了哪里 / 做了什么';
  if(!food||IT||FP.list.length<2) FP.split=false;
  $('#itemDlg').classList.toggle('split',FP.split);
  $('#it-save').textContent=FP.split?'保存 '+FP.list.length+' 条':'保存';
  if(!food) return;
  const have=IT?photosOf(IT.id):[];
  const cell=(x,k)=>h('div',{class:'fp-cell'},h('span',{},h('img',{src:fpSrc(x),alt:''}),h('button',{type:'button','aria-label':'不要这张',onclick:()=>{if(x.url) URL.revokeObjectURL(x.url);FP.list.splice(k,1);drawFP();}},'×')),
    FP.split?h('input',{maxlength:'60',value:x.name||'',placeholder:'第 '+(k+1)+' 张的名字','aria-label':'第 '+(k+1)+' 张的名字',oninput:e=>{x.name=e.target.value;}}):null,
    FP.split?fpDay(x,k):null);
  const mode=(v,t)=>h('button',{type:'button',class:'chip'+(FP.split===v?' on':''),'aria-pressed':String(FP.split===v),onclick:()=>{FP.split=v;drawFP();}},t);
  box.replaceChildren(h('div',{class:'fp-grid'},have.map(p=>h('div',{class:'fp-cell'},h('span',{},h('img',{src:thumbUrl(p.assetId),alt:''})))),FP.list.map(cell),
      h('button',{type:'button',class:'fp-add',id:'it-addphoto',onclick:()=>$('#it-file').click()},h('span',{},'＋ 加照片'),h('small',{},'可以一次选多张，也能拖进来'))),
    !IT&&FP.list.length>1?h('div',{class:'chips'},mode(false,'放在同一条里'),mode(true,'每张单独一条')):'',
    FP.split?h('p',{class:'muted fp-tip'},'每张写个名字；日期默认是拍摄时间，不对就点日期改。评论和地点之后点开再补。'):'',
    S.photos.length?h('button',{type:'button',class:'edit-link',onclick:()=>openPickMany(have.map(p=>p.id).concat(FP.list.map(x=>x.id)),ids=>{
      FP.list.push(...ids.map(id=>({id})));drawFP();fpDate((S.photos.find(p=>p.id===ids[0])||{}).date);})},'从相册里挑'):'');
}
async function fpAdd(files){
  if(!files.length) return;
  const added=files.map(file=>({file,url:URL.createObjectURL(file)}));
  FP.list.push(...added);drawFP();
  Promise.all(added.map(async x=>{const e=await exifTaken(x.file);x.date=x.date||takenAt(x.file,e).date;x.bare=!e;})).then(()=>{if(FP.split&&$('#itemDlg').open) drawFP();});
  const e=await exifTaken(files[0]);if(e&&$('#itemDlg').open) fpDate(e.date);
}
/* a new entry takes the day its first photo was shot, unless a date was already chosen by hand */
function fpDate(d){if(IT||!d||FP.dated||CAL.many||VIS.on) return;FP.dated=true;$('#it-date').value=d;drawCal();}
$('#it-file').onchange=()=>{const files=imagesOf($('#it-file').files);$('#it-file').value='';fpAdd(files);};
$('#it-date').addEventListener('input',()=>{FP.dated=true;});
$('#it-cat').addEventListener('change',drawFP);
$('#itemDlg').addEventListener('close',fpClear);
$('#it-cancel').addEventListener('click',()=>{ITdirty=false;});
/* the 合集 choice in the form: none, one that exists, or a new one named on the spot */
function drawParent(want){
  const cat=$('#it-cat').value,sel=$('#it-parent'),gs=groupsIn(cat);
  sel.replaceChildren(h('option',{value:''},'不放进合集'),...gs.map(g=>h('option',{value:g.id},g.title)),h('option',{value:'new'},'＋ 新建一个合集'));
  sel.value=gs.some(g=>g.id===want)?want:'';$('#it-newgroup').value='';$('#it-newgroup').hidden=true;
}
$('#it-parent').onchange=()=>{const n=$('#it-parent').value==='new';$('#it-newgroup').hidden=!n;if(n) $('#it-newgroup').focus();};
$('#it-cat').addEventListener('change',()=>drawParent(''));
/* null when a new 合集 was asked for but could not be made */
async function pickedParent(category){
  const v=$('#it-parent').value;if(v!=='new') return v;
  const t=$('#it-newgroup').value.trim();if(!t){toast('给新合集写个名字');$('#it-newgroup').focus();return null;}
  return await addGroup(category,t)||null;
}
/* the same window edits a 合集: its name, words, and what is in it */
const GP={on:false,cat:'',sel:new Set(),was:new Set()};
let ITE=null; /* {orig, base} of the record being edited, for saveForm */
let ITwish=null; /* the wish a new entry is written for */
let ITid=null,ITsent=null; /* a new entry has its id before it is sent: when only the answer got lost, saving again does not make a second one. ITsent: what was sent */
function openGroup(it,cat){
  GP.on=true;QK.slot=null;$('#itemDlg').classList.remove('quick');$('#it-draft').hidden=true;GP.cat=it?it.category:cat;GP.sel=new Set(it?kidsOf(it.id).map(k=>k.id):[]);GP.was=new Set(GP.sel);IT=it;
  $('#it-cat').replaceChildren(h('option',{value:GP.cat},GP.cat));fpClear();FP.dated=false;ITdirty=false;ITask=0;drawFP();
  $('#it-h').textContent=it?'编辑合集':'新建合集';$('#it-title').placeholder=isFood(GP.cat)?'例如：在福州吃的美食':'合集的名字';$('#it-title').value=it?it.title||'':'';
  $('#it-note').value=it?it.note||'':'';$('#it-note2').value=it?it.note2||'':'';
  $('#itemDlg').classList.add('grouping');drawKids();$('#it-del').hidden=!it;itResetDel();
  ITE=it?{orig:copyOf(it),base:groupForm()}:null;
  if(!$('#itemDlg').open) $('#itemDlg').showModal();
  growBoxes();
}
function groupForm(){
  const old=IT||{};
  return {category:GP.cat,title:$('#it-title').value.trim(),group:true,note:$('#it-note').value.trim(),note2:$('#it-note2').value.trim(),date:old.date||isoDate(new Date()),place:'',...(old.picks?{picks:old.picks}:{}),createdAt:old.createdAt||Date.now()};
}
function drawKids(){
  const list=real(S.items).filter(i=>i.category===GP.cat).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
  $('#it-kids').replaceChildren(h('span',{class:'muted'},list.length?'把哪些放进来？（可以之后再加）':'这一类还没有内容，先建好合集，再点开往里加。'),
    list.length?h('div',{class:'tk-list'},list.map(k=>{const on=GP.sel.has(k.id),up=parentOf(k),c=front(k,photosOf(k.id))[0];
      return h('button',{type:'button',class:'tk-row'+(on?' on':''),'aria-pressed':String(on),onclick:()=>{if(on) GP.sel.delete(k.id);else GP.sel.add(k.id);ITdirty=true;const l=$('#it-kids .tk-list'),t=l.scrollTop;drawKids();$('#it-kids .tk-list').scrollTop=t;}},
        c?h('img',{src:thumbUrl(c.assetId),alt:'',loading:'lazy'}):h('i',{class:'tk-dot',style:'--sc:'+catColor(k.category)}),
        h('span',{},h('b',{},k.title||'（未命名）'),h('small',{},[fmtDays(k),up&&!(IT&&up.id===IT.id)?'现在在「'+up.title+'」里':''].filter(Boolean).join(' · '))),h('em',{class:on?'':'off'},on?'✓':'＋'));})):'');
}
async function saveGroup(){
  if(!$('#it-title').value.trim()){need($('#it-title'),'先给合集起个名字');return;}
  if(FP.busy) return;FP.busy=true;
  try{
    const data=groupForm();
    let id=IT&&IT.id,saved=data;const fresh=!id;
    if(id){saved=await saveForm(id,ITE,data);if(!saved) return;}
    else if(!await run(async()=>{id=(await S.db.collection('items').add(data)).id;},'')) return;
    S.items=itemById(id)?S.items.map(x=>x.id===id?{id,...saved}:x):[...S.items,{id,...saved}];
    /* only what was ticked or unticked here: something the other one just put in stays in */
    const change=real(S.items).filter(k=>k.category===GP.cat&&GP.sel.has(k.id)!==GP.was.has(k.id)&&GP.sel.has(k.id)!==(k.parent===id));
    if(!await setParent(change,k=>GP.sel.has(k.id)?id:'')) return;
    ITdirty=false;$('#itemDlg').close();toast('已保存');Snd.play('pop');
    if(S.view==='recap') renderRecap(false);
    if(fresh&&!GP.sel.size) openMemory(id);else if($('#memDlg').open) drawMem();
  }finally{FP.busy=false;}
}
async function setParent(list,to){
  if(!list.length) return true;
  const m=new Map(list.map(k=>[k.id,to(k)]));
  if(!await run(async()=>{for(const [id,parent] of m) await S.db.doc('items/'+id).update({parent});},'')) return false;
  S.items=S.items.map(x=>m.has(x.id)?{...x,parent:m.get(x.id)}:x);return true;
}
$('#itemDlg').addEventListener('close',()=>{GP.on=false;$('#itemDlg').classList.remove('grouping');});
/* 随手记: from 首页, or from a finished wish, the form opens short: the name, a line each, and today. 更多 shows the rest.
   What is typed there stays on this phone until it is saved, also when the app is closed half way. A draft belongs to the
   account that wrote it, and signing out takes it away. */
const QK={slot:null,seed:null,was:'',t:0}; /* slot: '' from 首页, a wish's id from the list, null for the ordinary form */
const Draft={
  me(){const m=window.claude&&window.claude.userEmail;return m?hash(m.toLowerCase()).toString(36):'';},
  key(slot){return 'mem.draft.'+this.me()+'.'+slot;},
  get(slot){try{return this.me()&&JSON.parse(localStorage.getItem(this.key(slot)))||null;}catch(e){return null;}},
  set(slot,f){if(!this.me()) return;try{if(f) localStorage.setItem(this.key(slot),JSON.stringify(f));else localStorage.removeItem(this.key(slot));}catch(e){}},
  all(){try{return Object.keys(localStorage).filter(k=>k.startsWith('mem.draft.'));}catch(e){return [];}},
  clear(){this.all().filter(k=>k.startsWith(this.key(''))).forEach(k=>localStorage.removeItem(k));}
};
function openQuick(slot,seed){
  if(!Draft.me()&&Draft.all().some(k=>k.endsWith('.'+slot))){toast('还在连接云端，稍等一下');return;} /* a draft is waiting, but whose is not known yet */
  const kept=Draft.get(slot);QK.seed=seed;
  openItem(null,null,null,{...seed,...kept},slot);
  $('#it-draft').hidden=!kept;
}
/* the form as it would be saved, without what the draft does not decide; with the id, so a draft that did get through is not saved twice */
const qkForm=()=>{const {createdAt,wishId,...f}=itemForm();return {...f,id:ITid};};
function qkKeep(){
  clearTimeout(QK.t);if(QK.slot==null) return;
  const f=qkForm(),s=JSON.stringify(f);if(s===QK.was) return;QK.was=s;
  Draft.set(QK.slot,f.title||f.note||f.note2||f.place||(f.visits||[]).some(v=>v.note||v.place)?f:null);
}
['input','change','click'].forEach(t=>$('#itemDlg').addEventListener(t,()=>{if(QK.slot==null) return;clearTimeout(QK.t);QK.t=setTimeout(qkKeep,250);}));
document.addEventListener('visibilitychange',()=>{if(document.hidden) qkKeep();});addEventListener('pagehide',qkKeep);
$('#itemDlg').addEventListener('close',()=>{
  if(QK.slot==null) return;qkKeep();
  if(Draft.get(QK.slot)) toast('还没存，先留成草稿了');
  qkDone();
});
function qkDone(){QK.slot=null;clearTimeout(QK.t);writeLabel();if(S.view==='corner') rerender();}
function qkSaved(){if(QK.slot!=null){Draft.set(QK.slot,null);qkDone();}}
const writeText=()=>Draft.get('')?'接着写草稿':'写一条回忆';
function writeLabel(){const b=$('#home-write');if(b) b.textContent=writeText();}
$('#it-draft-x').onclick=()=>{const slot=QK.slot;if(slot==null) return;Draft.set(slot,null);openItem(null,null,null,QK.seed,slot);$('#it-draft').hidden=true;$('#it-title').focus();};
$('#it-more').onclick=()=>{$('#itemDlg').classList.remove('quick');qkFit();growBoxes();};
/* an iPhone's keyboard covers the page without making it any shorter: the short form moves up with it, so 保存 stays in sight */
function qkFit(){
  const vv=window.visualViewport,d=$('#itemDlg'),full=document.documentElement.clientHeight;if(!vv) return;
  const on=d.open&&d.classList.contains('quick')&&vv.scale<1.01&&vv.height<full-80&&matchMedia('(max-width:600px) and (pointer:coarse)').matches;
  d.style.marginBottom=on?Math.max(0,full-vv.offsetTop-vv.height)+'px':'';d.style.paddingBottom=on?'0':'';
  d.style.maxHeight=$('.dlg',d).style.maxHeight=on?vv.height-12+'px':'';
}
if(window.visualViewport) ['resize','scroll'].forEach(t=>visualViewport.addEventListener(t,qkFit));
$('#itemDlg').addEventListener('close',qkFit);
/* the boxes for the comments grow with what is written in them, so nothing has to be read through a two-line slot.
   Newer browsers do that by themselves (field-sizing in style.css); an iPhone that is a little behind gets it from here */
const GROWS=!!window.CSS&&CSS.supports('field-sizing','content');
function growBoxes(){
  if(GROWS) return;
  const d=$('#itemDlg .dlg'),top=d.scrollTop,boxes=$$('textarea',d).filter(t=>t.getClientRects().length);
  boxes.forEach(t=>t.style.height='auto');
  boxes.map(t=>t.scrollHeight+t.offsetHeight-t.clientHeight).forEach((px,i)=>boxes[i].style.height=px+'px');
  d.scrollTop=top;
}
$('#itemDlg').addEventListener('input',e=>{if(e.target.tagName==='TEXTAREA') growBoxes();});
addEventListener('resize',()=>{if($('#itemDlg').open) growBoxes();});
/* seed: what a new entry starts with (any of its fields); slot: opened short, and where its draft is kept */
function openItem(it,cat,parent,seed,slot){
  if(isGroup(it)){openGroup(it);return;}
  const kc=it?it.category:cat;
  if(kc&&kindOf(kc)){media().edit(it,kc);return;}
  IT=it;seed=it?null:seed||null;ITwish=seed&&seed.wishId||null;
  const from=it||seed||{};QK.slot=null;ITid=it?null:from.id||crypto.randomUUID();ITsent=from.id?{}:null;
  $('#it-h').textContent=it?'编辑回忆':ITwish?'记下这一天':cat&&isFood(cat)?'添加吃的':cat&&isDay(cat)?'添加纪念日':'添加一条回忆';
  const sel=$('#it-cat');sel.replaceChildren();
  photoCats().forEach(c=>sel.append(h('option',{value:c},c)));
  const want=from.category||cat||cats()[0];
  sel.value=want;if(sel.value!==want) sel.value=cats()[0];
  $('#it-cat-wrap').hidden=!it&&!!cat; /* added from a section, so it belongs there */
  GP.on=false;$('#itemDlg').classList.remove('grouping');drawParent(it?it.parent:parent||from.parent);
  fpClear();FP.dated=!!(seed&&seed.date);ITdirty=false;ITask=0;drawFP();
  $('#it-title').value=from.title||'';$('#it-note').value=from.note||'';$('#it-note2').value=from.note2||'';
  /* a new memory starts in the year (and month) being looked at */
  const now=isoDate(new Date());let day=now;
  if(S.view==='recap'){
    if(S.recapMonth!=null){const ym=S.recapYear+'-'+String(S.recapMonth+1).padStart(2,'0');day=now.startsWith(ym)?now:ym+'-01';}
    else if(S.recapYear!==CUR_YEAR) day=S.recapYear+'-01-01';
  }
  calOpen(it||(from.date?from:null),day);
  $('#it-place').value=from.place||'';
  geoShow('it',from);if(VIS.on) visGo(0);
  $('#it-del').hidden=!it;itResetDel();
  ITE=it?{orig:copyOf(it),base:itemForm()}:null;
  /* short, unless what is behind 更多 already says something */
  const more=from.parent||from.place||daysOf(from).length>1||visitsOf(from).length||(from.category&&from.category!==cats()[0]);
  $('#itemDlg').classList.toggle('quick',slot!=null&&!more);$('#it-draft').hidden=true;
  if(!$('#itemDlg').open) $('#itemDlg').showModal();
  growBoxes();
  if(slot!=null){QK.slot=slot;QK.was=JSON.stringify(qkForm());}
}
/* the memory as the window reads now: noted when it opens, and again on 保存 */
function itemForm(){
  if(VIS.on) visKeep();
  const data={category:$('#it-cat').value,title:$('#it-title').value.trim(),note:$('#it-note').value.trim(),note2:$('#it-note2').value.trim(),...dateFields(CAL.many?[...CAL.days]:[$('#it-date').value]),place:$('#it-place').value.trim(),...(ITgeo||{}),
    createdAt:IT?IT.createdAt||Date.now():Date.now()};
  const up=$('#it-parent').value;if(up&&up!=='new') data.parent=up;
  if(IT&&IT.picks) data.picks=IT.picks;
  const wish=IT?IT.wishId:ITwish;if(wish) data.wishId=wish;
  if(VIS.on){
    const clean=[...VIS.list].sort((x,y)=>String(x.date).localeCompare(String(y.date))).map(({_k,...v})=>v);
    if(clean.length>1||clean[0].note){for(const k of ['place','placeId','lat','lng','dates']) delete data[k];Object.assign(data,dateFields(clean.map(v=>v.date)),{place:'',visits:clean});}
  }
  return data;
}
/* several visits share the date and place boxes: VIS.list holds them all, VIS.i is the one being edited */
const VIS={on:false,list:[],i:0};
function visKeep(){if(VIS.on){const was=VIS.list[VIS.i];VIS.list[VIS.i]={date:$('#it-date').value,place:$('#it-place').value.trim(),note:$('#it-visnote').value.trim(),...(ITgeo||{}),...(was&&was._k!=null?{_k:was._k}:{})};}}
function visGo(i){
  VIS.i=i;const v=VIS.list[i];$('#it-date').value=v.date||'';$('#it-place').value=v.place||'';$('#it-visnote').value=v.note||'';geoShow('it',v);drawCal();
}
function visStart(){
  visKeep();const now={place:$('#it-place').value.trim(),...(ITgeo||{})};
  const days=CAL.many?[...CAL.days].sort():[];
  const was=VIS.list.filter(v=>v.note); /* switched away and back: the notes return with their day */
  VIS.list=days.length?days.map(date=>({date,...now,note:(was.find(v=>v.date===date)||{}).note||''})):VIS.list.length?VIS.list:[{date:$('#it-date').value,...now,note:''}];
  VIS.on=true;CAL.many=false;visGo(Math.min(VIS.i,VIS.list.length-1));
}
function drawVis(){
  const box=$('#it-vis');box.hidden=$('#it-visnote-wrap').hidden=!VIS.on;if(!VIS.on) return;
  if($('#itemDlg').open) growBoxes();
  $('#it-visnote-h').textContent='第 '+(VIS.i+1)+' 次的 notes（可不写）';
  box.replaceChildren(h('div',{class:'chips'},VIS.list.map((v,k)=>h('button',{type:'button',class:'chip'+(k===VIS.i?' on':''),'aria-pressed':String(k===VIS.i),onclick:()=>{visKeep();visGo(k);}},'第 '+(k+1)+' 次 '+(fmtDay(k===VIS.i?$('#it-date').value:v.date)||'没选日期'))),
      h('button',{type:'button',class:'chip',id:'it-vis-add',onclick:()=>{visKeep();VIS.list.push({date:'',place:''});visGo(VIS.list.length-1);}},'＋ 再加一次')),
    h('p',{class:'muted'},'下面填的是第 '+(VIS.i+1)+' 次的日期、地点和 notes',VIS.list.length>1?h('button',{type:'button',class:'edit-link',style:'margin-left:8px',onclick:()=>{VIS.list.splice(VIS.i,1);visGo(Math.min(VIS.i,VIS.list.length-1));}},'删掉这一次'):null));
}
/* one day uses the date box; several use a small calendar, a stretch at a time or day by day */
const CAL={many:false,days:new Set(),y:0,m:0,span:true,from:null};
function calOpen(it,day){
  VIS.on=visitsOf(it).length>0;VIS.list=visitsOf(it).map((v,k)=>({...v,_k:k}));VIS.i=0; /* _k: which time it was, so its photos can follow a new date */
  CAL.days=new Set(it?daysOf(it):[]);CAL.many=!VIS.on&&CAL.days.size>1;CAL.span=true;CAL.from=null;
  $('#it-date').value=it?it.date||'':day;calGo($('#it-date').value||isoDate(new Date()));drawCal();
}
function calGo(d){CAL.y=+d.slice(0,4);CAL.m=+d.slice(5,7)-1;}
function calTap(d){
  if(CAL.span){
    if(CAL.from){const [p,q]=[dayNo(CAL.from),dayNo(d)].sort((x,y)=>x-y);if(q-p>366){toast('一段最多一年');return;}for(let n=p;n<=q;n++) CAL.days.add(dayStr(n));CAL.from=null;}
    else{CAL.from=d;CAL.days.add(d);}
  }else if(!CAL.days.delete(d)) CAL.days.add(d);
  drawCal();
}
function drawCal(){
  for(const [id,on] of [['#it-one',!CAL.many&&!VIS.on],['#it-many',CAL.many],['#it-times',VIS.on]]){$(id).classList.toggle('on',on);$(id).setAttribute('aria-pressed',String(on));}
  drawVis();$('#it-date').hidden=CAL.many;$('#it-cal').hidden=!CAL.many;if(!CAL.many) return;
  const {y,m}=CAL,first=new Date(y,m,1).getDay(),n=new Date(y,m+1,0).getDate(),today=isoDate(new Date());
  const step=k=>()=>{const d=new Date(y,m+k,1);CAL.y=d.getFullYear();CAL.m=d.getMonth();drawCal();};
  const mode=(v,t)=>h('button',{type:'button',class:'chip'+(CAL.span===v?' on':''),'aria-pressed':String(CAL.span===v),onclick:()=>{CAL.span=v;CAL.from=null;drawCal();}},t);
  const days=[...CAL.days].sort(),own=IT?[...new Set(photosOf(IT.id).map(p=>p.date).filter(Boolean))].sort():[];
  $('#it-cal').replaceChildren(
    h('div',{class:'chips'},mode(true,'连续一段'),mode(false,'一天一天选')),
    h('div',{class:'cal-h'},h('button',{type:'button',class:'btn small','aria-label':'上个月',onclick:step(-1)},'‹'),h('b',{},y+'年'+(m+1)+'月'),h('button',{type:'button',class:'btn small','aria-label':'下个月',onclick:step(1)},'›')),
    h('div',{class:'cal-g'},[...'日一二三四五六'].map(t=>h('span',{},t)),[...Array(first)].map(()=>h('span',{})),
      [...Array(n)].map((_,k)=>{const d=y+'-'+String(m+1).padStart(2,'0')+'-'+String(k+1).padStart(2,'0'),on=CAL.days.has(d);
        return h('button',{type:'button',class:(on?'on ':'')+(d===today?'today ':'')+(d===CAL.from?'from':''),'aria-pressed':String(on),'aria-label':fmtDay(d),onclick:()=>calTap(d)},k+1);})),
    h('p',{class:'muted'},CAL.from?'再点一下结束的那天':days.length?fmtDays({dates:days},true):CAL.span?'先点开始那天，再点结束那天':'点一下选上，再点一下去掉'),
    h('div',{class:'chips'},own.length>1?h('button',{type:'button',class:'btn small',onclick:()=>{CAL.days=new Set(own);CAL.from=null;calGo(own[0]);drawCal();}},'用照片的日期（'+own.length+' 天）'):null,
      days.length?h('button',{type:'button',class:'btn small',onclick:()=>{CAL.days.clear();CAL.from=null;drawCal();}},'清空'):null));
}
$('#it-times').onclick=()=>{if(!VIS.on) visStart();};
$('#it-date').addEventListener('change',drawVis);
$('#it-one').onclick=()=>{visKeep();VIS.on=false;if(CAL.many&&CAL.days.size) $('#it-date').value=[...CAL.days].sort()[0];CAL.many=false;drawCal();};
$('#it-many').onclick=()=>{if(CAL.many) return;
  if(VIS.on){visKeep();VIS.on=false;const all=VIS.list.map(v=>v.date).filter(Boolean).sort();CAL.many=true;CAL.from=null;CAL.days=new Set(all);if(all.length) calGo(all[0]);drawCal();return;}
  CAL.many=true;CAL.from=null;const d=$('#it-date').value;if(!CAL.days.has(d)) CAL.days=new Set(d?[d]:[]);if(d){calGo(d);if(CAL.days.size===1) CAL.from=d;}drawCal();};
$('#it-cancel').onclick=()=>$('#itemDlg').close();
/* every photo becomes an entry of its own */
async function saveSplit(category){
  const list=[...FP.list],bare=list.findIndex(x=>!(x.name||'').trim());
  if(bare>=0){need($$('.fp-cell input:not(.pk-native)')[bare],'第 '+(bare+1)+' 张还没写名字');return;}
  if(list.some(x=>x.file)&&(S.uploading||!S.assets)){toast(S.uploading?'上一批照片还在传，等一下再保存':'现在还不能上传照片');return;}
  if(FP.busy) return;FP.busy=true;
  try{
    const parent=await pickedParent(category);if(parent===null) return;
    const at=Date.now(),made=[];
    for(let k=0;k<list.length;k++){
      const x=list[k],p=x.id?S.photos.find(q=>q.id===x.id)||{}:{},date=x.date||(x.file?takenAt(x.file,await exifTaken(x.file)).date:p.date||isoDate(new Date()));
      const data={category,title:x.name.trim(),note:'',note2:'',date,place:p.place||'',...(p.placeId?{placeId:p.placeId}:{}),...(parent?{parent}:{}),...(ITwish&&!k?{wishId:ITwish}:{}),createdAt:at+k};let id='';
      if(!await run(async()=>{id=(await S.db.collection('items').add(data)).id;})) break;
      if(!itemById(id)) S.items=[...S.items,{id,...data}];made.push([x,id]);
    }
    if(!made.length) return;
    const by=new Map(made.filter(([x])=>x.id).map(([x,id])=>[x.id,id])),up=made.filter(([x])=>x.file);
    if(by.size) await patchPhotos(S.photos.filter(p=>by.has(p.id)),p=>({itemIds:[...new Set([...(p.itemIds||[]),by.get(p.id)])]}),'');
    if(made.length<list.length){FP.list=list.slice(made.length);drawFP();} /* the rest stay in the form to try again */
    else{qkSaved();$('#itemDlg').close();toast('已保存 '+made.length+' 条');}
    if(up.length) runUpload(up.map(([x])=>x.file),up.map(([,id])=>id));
    if(S.view==='recap') renderRecap(false);if($('#memDlg').open) drawMem();
  }finally{FP.busy=false;}
}
$('#it-save').onclick=async()=>{
  if(GP.on){saveGroup();return;}
  const category=$('#it-cat').value;
  if(FP.split){saveSplit(category);return;}
  if(!$('#it-title').value.trim()){need($('#it-title'),isFood(category)?'先写菜名或店名':'先写个名称');return;}
  if(VIS.on){
    visKeep();const none=VIS.list.findIndex(v=>!v.date);
    if(none>=0){visGo(none);need($('.pk[data-for=it-date]')||$('#it-date'),'第 '+(none+1)+' 次还没选日期');return;}
    VIS.moves=IT?[...VIS.list].sort((x,y)=>x.date.localeCompare(y.date)).filter(v=>v._k!=null).map(v=>[v._k,v]):[];
  }
  if(CAL.many&&!CAL.days.size){need($('#it-cal'),'在日历上点一下日期');return;}
  const data=itemForm();
  const food=photoFirst(category),files=food?FP.list.filter(x=>x.file).map(x=>x.file):[],ids=food?FP.list.filter(x=>x.id).map(x=>x.id):[];
  if(food&&!IT&&!files.length&&!ids.length){need($('#it-photos'),isFood(category)?'吃的东西要先加一张照片':'先加一张照片');return;}
  if(files.length&&(S.uploading||!S.assets)){toast(S.uploading?'上一批照片还在传，等一下再保存':'现在还不能上传照片');return;}
  if(FP.busy) return;FP.busy=true;
  const parent=await pickedParent(category);if(parent===null){FP.busy=false;return;}
  if(parent) data.parent=parent;else delete data.parent;
  let id=IT&&IT.id,saved=data;
  const ok=id?!!(saved=await saveForm(id,ITE,data)):await run(async()=>{saved=await sendNew(data);id=ITid;},'');
  FP.busy=false;
  if(ok){
    if(!files.length) toast(ITwish&&!IT?'记下了。点「看这条回忆」可以加照片':'已保存');
    S.items=itemById(id)?S.items.map(x=>x.id===id?{id,...saved}:x):[...S.items,{id,...saved}];
    if(ids.length) await patchPhotos(S.photos.filter(p=>ids.includes(p.id)),p=>withOwn(p,{itemIds:[...new Set([...(p.itemIds||[]),id])],...tagFill(id,p)}),'');
    if(IT&&visitsOf(IT).length&&VIS.moves&&VIS.moves.length){ /* a time that got another date or place: its photos go with it */
      const old=visitsOf(IT),{each}=visitPhotos(IT),go=[];
      for(const [k,v] of VIS.moves){const o=old[k];if(!o||!each[k]) continue;if(o.date!==v.date||(o.place||'')!==(v.place||'')) each[k].forEach(p=>go.push([p,{date:v.date,...(v.place?{place:v.place,placeId:v.placeId||null}:{})}]));}
      VIS.moves=null;
      if(go.length&&await patchPhotos(go.map(([p])=>p),p=>withOwn(p,go.find(([q])=>q===p)[1]),'')) toast('已保存，'+go.length+' 张照片跟着挪到了新的日期');
    }
    const was=IT&&!IT.dates&&!visitsOf(IT).length&&IT.date,moved=was&&!data.dates&&!data.visits&&data.date!==was?photosOf(id).filter(p=>p.date===was&&!ids.includes(p.id)):[];
    if(moved.length&&await patchPhotos(moved,()=>({date:data.date}),'')) toast('已保存，'+moved.length+' 张照片的日期也改成了 '+fmtDay(data.date));
    if(files.length) runUpload(files,id);
    qkSaved();$('#itemDlg').close();const now={id,...saved};if(!inYear(now,S.recapYear)) S.recapYear=yearOf(now);Snd.play('pop');if(S.view==='recap')renderRecap(false);else if(S.view!=='album') rerender();if($('#memDlg').open) drawMem();}
};
/* the first try simply adds it; after that (or from a draft, which may have been sent before) it is added only if it is not there yet */
async function sendNew(data){
  if(!ITsent){ITsent=data;await S.db.collection('items').add(data,ITid);return data;}
  return S.db.doc('items/'+ITid).change(old=>old?mergeForm(ITsent,ITsent,data,old).data:data);
}
itResetDel=twoStep($('#it-del'),async()=>{
  if(!IT)return;
  const gone=IT,kids=isGroup(gone)?kidsOf(gone.id):[];
  if(kids.length&&!await setParent(kids,()=>'')) return; /* what was inside stays, on its own again */
  if(await run(()=>S.db.doc('items/'+gone.id).delete(),kids.length?'合集删掉了，里面的 '+kids.length+' 条还在':'已删除')) $('#itemDlg').close();
});

/* ---------- story: the page-by-page recap (story.js) ---------- */
let STORY=null;
function story(){return STORY||(STORY=window.Story({closed:()=>bkClosed('story'),S,h,$,$$,run,toast,FX,Snd,Pref,T,REDUCE,PICKS,blobUrl,thumbUrl,itemById,noteRows,whoName,twoStep,countUp,rot,cats,kindOf,isFood,media,photosOf,sortedPhotos,front,
  isGroup,parentOf,real,firstDay,inYear,inMonth,yearOf,monthOf,visitsOf,placeNames,fmtDay,fmtDays,fmtFull}));}
function openStory(year,month,e){story().open(year,month,e&&e.currentTarget);if(STORY&&STORY.isOpen()) bkOpen('story',()=>STORY.close());}
document.addEventListener('keydown',e=>{
  if(STORY&&STORY.key(e)) return;
  if(!$('#show').hidden){
    if(e.key==='Escape') closeShow();else if(e.key==='ArrowRight') showStep(1);else if(e.key==='ArrowLeft') showStep(-1);else if(e.key===' '){e.preventDefault();$('#show-pause').click();}
  }else if($('#lb').open&&!/INPUT|TEXTAREA/.test(document.activeElement.tagName)){
    if(e.key==='ArrowLeft') lbStep(-1);else if(e.key==='ArrowRight') lbStep(1);
  }
});

/* ---------- corner: notes & wishes ---------- */
function renderCorner(anim){
  const was=$('#wish-in'),typed=was?was.value:'',typing=!!was&&was===document.activeElement; /* a wish half typed when something else changes */
  const v=mount('v-corner',anim);
  v.append(h('div',{class:'page-h'},h('h1',{},'小角落')),h('p',{class:'muted',style:'margin:6px 0 30px'},'看看去过哪里、贴小纸条、封时间胶囊、列愿望清单——不属于哪一年的那些东西。'));
  // the Christmas coupons: every cell scratched open on the card
  const wal=gift().wallet();if(wal) v.append(wal);
  if(window.Trips) v.append(...trips().card()); /* if its script did not arrive, the rest of the page still does */
  // notes
  const notes=[...S.notes].sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
  v.append(h('div',{class:'block-h rv'},h('h2',{},'小纸条'),h('span',{class:'grow'}),h('button',{class:'btn primary',type:'button',onclick:openNote},'+ 贴一张')));
  if(!notes.length) v.append(h('div',{class:'empty rv',style:'margin-bottom:54px'},'还没有纸条。写一句想说的话，贴在这里；也可以封存到某一天再打开。'));
  else v.append(h('div',{class:'notes',style:'margin-bottom:54px'},notes.map((n,i)=>noteEl(n,i))));
  // wishes
  const low=w=>!!w.done&&!JUST.has(w.id); /* done ones sink to the bottom, but not from under the finger */
  const wishes=[...S.wishes].sort((a,b)=>(low(a)-low(b))||(a.createdAt||0)-(b.createdAt||0));
  const done=wishes.filter(w=>w.done).length;
  const inp=h('input',{id:'wish-in',maxlength:'60',placeholder:'想一起做的事，比如：去看一次极光',autocomplete:'off'});inp.value=typed;
  const addWish=async()=>{
    const text=inp.value.trim();if(!text)return;
    if(await run(()=>S.db.collection('wishes').add({text,done:false,doneAt:null,createdAt:Date.now()}),'')){$('#wish-in').value='';Snd.play('pop');}
  };
  inp.addEventListener('keydown',e=>{if(enterKey(e))addWish();});
  const bar=h('i');
  v.append(h('div',{class:'block-h rv'},h('h2',{},'愿望清单'),h('span',{class:'muted',style:'font-size:14px'},wishes.length?'已完成 '+done+' / '+wishes.length:'')),
    h('div',{class:'wishbox rv'},
      h('div',{class:'wish-add'},inp,h('button',{class:'btn primary',type:'button',onclick:addWish},'加上')),
      wishes.length?h('div',{class:'wprog'},bar):null,
      wishes.map(w=>wishEl(w))));
  if(wishes.length) requestAnimationFrame(()=>requestAnimationFrame(()=>{bar.style.width=(done/wishes.length*100)+'%';}));
  if(typing) inp.focus({preventScroll:true});
  reveal(v);
}
function noteEl(n,i){
  const col=/^#[0-9a-f]{6}$/i.test(n.color||'')?n.color:'#ffe27a';
  const del=h('button',{class:'btn small',type:'button'},'撕掉');
  twoStep(del,()=>run(()=>S.db.doc('notes/'+n.id).delete(),'已撕掉'));
  if(isSealed(n)){
    const days=T.diffDays(new Date(),T.parse(n.sealUntil));
    return h('div',{class:'note sealed rv',style:'--rot:'+rot(n.id)+'deg;--d:'+(i%6)},
      h('div',{class:'env'}),h('div',{style:'font-weight:700'},'时间胶囊'),
      h('div',{style:'font-size:13px'},'封存到 '+fmtFull(n.sealUntil)),h('div',{style:'font-size:13px'},'还有 '+days+' 天开启'),
      h('div',{class:'by',style:'justify-content:center'},n.by?'来自 '+n.by:'',del));
  }
  return h('div',{class:'note rv',style:'--nc:'+col+';--rot:'+rot(n.id)+'deg;--d:'+(i%6)},
    h('p',{},n.text),
    h('div',{class:'by'},n.by?'— '+n.by:'',n.sealUntil?h('span',{class:'tag'},'胶囊已开启'):null,del));
}
/* A finished wish can become an entry of its own. The entry remembers the wish (wishId) and nothing is written on the wish,
   so un-ticking or deleting either one leaves the other alone, and a deleted entry simply offers to be written again. */
const JUST=new Set(); /* ticked since this page was opened: they stay where they are until next time */
const wishMem=id=>S.items.filter(i=>i.wishId===id).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0))[0];
function wishEl(w){
  const box=h('button',{class:'box',type:'button','aria-label':w.done?'标为未完成':'标为完成'});
  box.innerHTML='<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
  box.addEventListener('click',async()=>{
    const wasDone=!!w.done;
    if(!wasDone){const [x,y]=center(box);FX.confetti(x,y,50);Snd.play('ok');}
    const patch={done:!wasDone,doneAt:wasDone?null:Date.now()};
    if(!wasDone) JUST.add(w.id);
    if(!await run(()=>S.db.doc('wishes/'+w.id).update(patch),'')){JUST.delete(w.id);return;}
    S.wishes=S.wishes.map(x=>x.id===w.id?{...x,...patch}:x);rerender(); /* at once, without waiting for the live update */
  });
  const del=h('button',{class:'btn danger small',type:'button'},'删除');
  twoStep(del,()=>run(()=>S.db.doc('wishes/'+w.id).delete(),''));
  const mem=wishMem(w.id),day=w.doneAt?isoDate(new Date(w.doneAt)):'';
  const go=mem?h('button',{type:'button',class:'w-go',onclick:()=>openMemory(mem.id)},'看这条回忆 ›')
    :w.done?h('button',{type:'button',class:'w-go',onclick:()=>openQuick(w.id,{title:w.text,date:day,wishId:w.id})},Draft.get(w.id)?'接着写草稿 ›':'记下这一天 ›'):null;
  return h('div',{class:'wish'+(w.done?' done':''),'data-wish':w.id},box,h('div',{class:'t'},h('span',{},w.text),
    w.done&&day||go?h('div',{class:'w-sub'},w.done&&day?h('span',{},(+day.slice(0,4)===CUR_YEAR?fmtDay(day):fmtFull(day))+' 完成'):null,go):null),del);
}
function openNote(){
  $('#n-text').value='';$('#n-by').value=Pref.get('author','');$('#n-seal').value='';
  const first=document.querySelector('input[name=ncolor]');if(first)first.checked=true;
  $('#noteDlg').showModal();
}
$('#n-cancel').onclick=()=>$('#noteDlg').close();
$('#n-save').onclick=async()=>{
  const text=$('#n-text').value.trim();if(!text){need($('#n-text'),'先写点什么');return;}
  const by=$('#n-by').value.trim();Pref.set('author',by);
  const color=(document.querySelector('input[name=ncolor]:checked')||{}).value||'#ffe27a';
  const seal=$('#n-seal').value;
  if(seal&&seal<=isoDate(new Date())){toast('封存日期要在今天之后');return;}
  const ok=await run(()=>S.db.collection('notes').add({text,by,color,sealUntil:seal||null,createdAt:Date.now()}),'贴上去了');
  if(ok){$('#noteDlg').close();Snd.play('pop');FX.confetti(innerWidth/2,innerHeight*.4,40);}
};

/* ---------- quiz ---------- */
const Q={open:null,manage:false,on:false,list:[],i:0,score:0,streak:0,log:[],answered:false,timer:null,t0:0,shuffle:false,token:0};
function stopTimer(){clearInterval(Q.timer);Q.timer=null;}
const RUN='quizRun';
function savedRun(setId){
  const r=Pref.get(RUN,null);if(!r||r.set!==setId||!Array.isArray(r.ids)) return null;
  const list=r.ids.map(id=>S.quiz.find(q=>q.id===id)).filter(Boolean);
  return list.length&&r.i>0&&r.i<list.length?{...r,list}:null;
}
function resumeQuiz(r){Object.assign(Q,{on:true,list:r.list,i:r.i,score:r.score||0,streak:r.streak||0,log:r.log||[],answered:false,token:Q.token+1});bkOpen('quizplay',quitPlay);window.scrollTo({top:0});drawQuiz();}
function quitPlay(){if(!Q.on) return;stopTimer();Q.on=false;Q.token++;bkClosed('quizplay');drawQuiz();window.scrollTo({top:0});}
function renderQuizView(){if(Q.on)return;drawQuiz();}
function drawQuiz(){
  const v=$('#v-quiz');v.replaceChildren();v.classList.add('still');
  if(!Q.peek&&!Q.on){const g=gift();if(!g.ready()){v.append(h('p',{class:'muted'},'加载中…'));return;}if(g.quizLocked()) return drawQuizLock(v,g);}
  if(!Q.on){
    const set=Q.open?quizSets().find(x=>x.id===Q.open):null;
    if(Q.open&&!set) Q.open=null;
    return set?drawSet(v,set):drawGrid(v);
  }
  if(Q.i>=Q.list.length) return drawResult(v);
  drawQuestion(v);
}
/* the quiz is one of the scratch card's prizes: until that cell is scratched open the page is a locked door.
   Long-press 「先锁着」 to look in anyway (to edit the questions); a reload locks it again. */
function drawQuizLock(v,g){
  const before=g.beforeOpen(),head=h('h2',{},'先锁着');
  g.hold(head,()=>{Q.peek=true;drawQuiz();toast('悄悄打开了，刷新页面就又锁上');});
  v.append(h('div',{class:'page-h'},h('h1',{},tx('quiz_title'))),
    h('div',{class:'quiz-lock'},h('div',{class:'ql-ic','aria-hidden':'true'},'🔒'),head,
      h('p',{},before?'等你拆开圣诞礼物就知道了':'钥匙在首页的圣诞刮刮乐里，刮出来就能玩'),
      before?h('p',{class:'ql-left gift-left'},g.leftLine()):h('button',{class:'btn primary',type:'button',onclick:()=>{location.hash='#home';setTimeout(()=>g.open(),250);}},'去刮刮乐')));
  g.tick();
}
function setCover(s,big){
  const hue=[...String(s.id||s.title||'x')].reduce((a,c)=>(a*31+c.charCodeAt(0))%360,7);
  const p=s.coverPhotoId?S.photos.find(x=>x.id===s.coverPhotoId):null;
  const src=p?blobUrl(p.assetId):(s.coverUrl||'');
  const box=h('div',{class:'qs-cover'+(src?' hasimg':''),style:'--hue:'+hue});
  if(src) box.append(h('img',{src,alt:'',loading:'lazy'}));
  if(!(src&&!p)) box.append(h('span',{class:'qs-emoji'},s.emoji||'🎈'));
  return box;
}
function drawGrid(v){
  const sets=quizSets();
  v.append(h('div',{class:'page-h'},h('h1',{},tx('quiz_title')),h('span',{class:'grow'}),
    h('button',{class:'btn',type:'button',onclick:()=>openSet(null)},'+ 新建问答')));
  v.append(h('p',{class:'muted',style:'margin:6px 0 0'},tx('quiz_subtitle')));
  if(!sets.length){
    v.append(h('div',{class:'empty',style:'margin-top:22px'},'还没有问答。把想考对方的生活瞬间做成题，一组题配一张封面。',
      h('div',{},h('button',{class:'btn primary',type:'button',onclick:()=>openSet(null)},'新建第一组问答'))));
    return;
  }
  v.append(h('div',{class:'qgrid'},
    sets.map((s,i)=>{
      const n=setQuestions(s.id).length;
      return h('button',{class:'qset',type:'button',style:'--i:'+i,onclick:()=>{Q.open=s.id;Q.manage=false;drawQuiz();window.scrollTo({top:0});}},
        setCover(s),
        h('div',{class:'qs-body'},h('div',{class:'qs-t'},s.title||'未命名'),h('div',{class:'qs-m'},n+' 题'+(s.desc?' · '+s.desc:''))));
    }),
    h('button',{class:'qset qset-add',type:'button',onclick:()=>openSet(null)},'+ 新建问答')));
}
function drawSet(v,set){
  const qs=setQuestions(set.id),again=savedRun(set.id);
  const shuf=h('input',{type:'checkbox',id:'shuf'});shuf.checked=Q.shuffle;
  shuf.onchange=()=>{Q.shuffle=shuf.checked;};
  v.append(h('div',{class:'page-h'},h('button',{class:'btn small',type:'button',onclick:()=>{Q.open=null;Q.manage=false;drawQuiz();window.scrollTo({top:0});}},'← 全部问答')));
  const manageBtn=h('button',{class:'btn',type:'button',onclick:()=>{Q.manage=!Q.manage;drawQuiz();}},Q.manage?'收起题目':'管理题目');
  v.append(h('div',{class:'qs-hero'},setCover(set),
    h('div',{class:'qs-info'},
      h('h1',{},set.title||'未命名'),
      set.desc?h('p',{class:'muted',style:'margin:4px 0 0'},set.desc):null,
      h('p',{class:'muted',style:'margin:8px 0 14px;font-size:13px'},tx('set_intro',{n:qs.length,max:qs.length*1000})),
      h('div',{style:'display:flex;gap:10px;align-items:center;flex-wrap:wrap'},
        again?h('button',{class:'btn primary big',type:'button',onclick:()=>resumeQuiz(again)},'继续答题 · 第 '+(again.i+1)+' 题（'+(again.score||0)+' 分）'):null,
        h('button',{class:'btn big'+(again?'':' primary'),type:'button',disabled:qs.length?null:true,onclick:startQuiz},again?'从头开始':tx('start')),
        h('label',{style:'font-size:13px;color:var(--muted);display:flex;gap:6px;align-items:center'},shuf,tx('shuffle'))),
      h('div',{style:'display:flex;gap:8px;margin-top:14px;flex-wrap:wrap'},manageBtn,
        h('button',{class:'btn',type:'button',onclick:()=>openSet(set)},'编辑封面')))));
  if(!Q.manage){
    if(!qs.length) v.append(h('div',{class:'empty'},'这一组还没有题目。',h('div',{},h('button',{class:'btn primary',type:'button',onclick:()=>{Q.manage=true;drawQuiz();}},'去添加题目'))));
    drawPlays(v,set);
    return;
  }
  const delSet=h('button',{class:'btn danger small',type:'button'},'删除这组问答');
  twoStep(delSet,()=>run(async()=>{for(const q of qs) await S.db.doc('quiz/'+q.id).delete();await S.db.doc('quiz/'+set.id).delete();Q.open=null;Q.manage=false;},'已删除'));
  v.append(h('div',{style:'display:flex;gap:8px;align-items:center;margin:0 0 12px;flex-wrap:wrap'},
    h('b',{},'题目'),h('span',{class:'grow'}),
    h('button',{class:'btn small',type:'button',onclick:()=>openQuiz(null)},'+ 添加题目'),delSet));
  v.append(h('div',{class:'qlist'},qs.map((q,i)=>{
    const del=h('button',{class:'btn danger small',type:'button'},'删除');
    twoStep(del,()=>run(()=>S.db.doc('quiz/'+q.id).delete(),'已删除'));
    return h('div',{class:'qrow'},
      h('div',{class:'muted',style:'width:22px'},i+1),
      h('div',{class:'t'},h('div',{},h('span',{class:'qtype'},typeLabel(q)),q.q),
        h('small',{},(q.type==='num'?'答案 '+q.answer+'（'+q.min+'–'+q.max+'）':q.type==='text'?'答案：'+textAnswers(q).join(' / '):'答案：'+(q.options||[])[q.correct])+(q.hint?' · 提示：'+q.hint:'')+(q.photoId?' · 有照片':''))),
      h('button',{class:'btn small',type:'button',onclick:()=>openQuiz(q)},'编辑'),del);
  })));
}
/* set editor */
let QSE=null,QScover=null;
function drawSPhoto(){
  const box=$('#qs-photo');box.replaceChildren();
  const p=QScover&&S.photos.find(x=>x.id===QScover);
  if(p) box.append(h('img',{src:thumbUrl(p.assetId),alt:''}));
  const b=h('button',{class:'btn small',type:'button',onclick:()=>openPick(id=>{QScover=id;drawSPhoto();})},p?'换一张封面照片':'用相册里的照片当封面');
  box.append(b);
  if(p) box.append(h('button',{class:'btn small danger',type:'button',onclick:()=>{QScover=null;drawSPhoto();}},'去掉'));
  if(!S.photos.length&&!p) b.disabled=true;
}
function openSet(set){
  QSE=set;QScover=set?set.coverPhotoId||null:null;
  $('#qs-h').textContent=set?'编辑这组问答':'新建问答';
  $('#qs-title').value=set?set.title||'':'';$('#qs-desc').value=set?set.desc||'':'';$('#qs-emoji').value=set?set.emoji||'':'🎈';
  drawSPhoto();$('#qsetDlg').showModal();
}
$('#qs-cancel').onclick=()=>$('#qsetDlg').close();
$('#qs-save').onclick=async()=>{
  const title=$('#qs-title').value.trim();if(!title){toast('先起个名字');return;}
  const data={kind:'set',title,desc:$('#qs-desc').value.trim(),emoji:$('#qs-emoji').value.trim()||'🎈',coverPhotoId:QScover||null,createdAt:QSE?QSE.createdAt||Date.now():Date.now()};
  if(QSE&&QSE.coverUrl) data.coverUrl=QSE.coverUrl;
  const ok=await run(()=>QSE?S.db.doc('quiz/'+QSE.id).set(data):S.db.collection('quiz').add(data),'已保存');
  if(ok) $('#qsetDlg').close();
};
async function startQuiz(){
  const l=sortedQuiz();if(!l.length)return;
  if(Q.shuffle) shuffle(l);
  Pref.set(RUN,null);
  Object.assign(Q,{on:true,list:l,i:0,score:0,streak:0,log:[],answered:false,token:Q.token+1});bkOpen('quizplay',quitPlay);
  const tok=Q.token;
  window.scrollTo({top:0});
  if(!REDUCE){
    const v=$('#v-quiz');v.replaceChildren();
    const c=h('div',{class:'countdown3'});v.append(h('div',{class:'qwrap'},h('div',{class:'qcard'},c)));
    for(const n of tx('countdown').split('|')){
      if(!Q.on||Q.token!==tok) return;
      c.replaceChildren(h('span',{},n));const lastStep=n===tx('countdown').split('|').pop();Snd.play(lastStep?'go':'tick');await sleep(lastStep?450:650);
    }
    if(!Q.on||Q.token!==tok) return;
  }
  drawQuiz();
}
function addHint(card,q){
  if(!q.hint) return;
  const box=h('div',{class:'qhint-wrap'});
  const btn=h('button',{class:'qhint-btn',type:'button'},tx('hint_btn'));
  btn.onclick=()=>{
    if(Q.answered||Q.hintUsed) return;
    Q.hintUsed=true;Snd.play('tick');
    box.replaceChildren(h('div',{class:'qhint'},tx('hint',{hint:q.hint})));
  };
  box.append(btn);card.append(box);
}
function drawQuestion(v){
  stopTimer();
  Q.hintUsed=false;
  const q=Q.list[Q.i];
  const scoreEl=h('span',{class:'qscore'},tx('score',{score:Q.score}));
  const headL=h('span',{},tx('progress',{n:Q.i+1,total:Q.list.length,type:typeLabel(q)}));
  const right=h('span',{},scoreEl,Q.streak>=2?h('span',{class:'streak'},tx('streak',{streak:Q.streak})):null);
  const card=h('div',{class:'qcard'},h('div',{class:'qhead'},headL,right),h('h2',{class:'qtext'},q.q));
  v.append(h('div',{class:'qwrap'},card));
  Q.answered=false;
  addHint(card,q);
  if(q.type==='num'){
    const min=+q.min,max=+q.max,mid=Math.round((min+max)/2);
    const val=h('div',{class:'numval'},mid);
    const rng=h('input',{type:'range',min,max,step:1,value:mid,'aria-label':'你的答案'});
    rng.oninput=()=>{val.textContent=rng.value;Snd.play('tick');};
    const go=h('button',{class:'btn primary big',type:'button'},tx('submit'));
    const nudge=d=>{if(Q.answered) return;const n=Math.min(max,Math.max(min,+rng.value+d));if(n===+rng.value) return;rng.value=n;val.textContent=n;Snd.play('tick');};
    const step=(d,t,l)=>h('button',{class:'num-step',type:'button','aria-label':l,onclick:()=>nudge(d)},t);
    card.append(h('div',{class:'numbox'},h('div',{class:'num-row'},step(-1,'−','少一个'),val,step(1,'+','多一个')),rng,h('div',{class:'range-lab'},h('span',{},min),h('span',{},max)),go));
    go.onclick=()=>{
      if(Q.answered)return;Q.answered=true;
      const g=+rng.value,diff=Math.abs(g-q.answer),range=Math.max(1,max-min);
      const pts=diff===0?1000:Math.round(800*Math.max(0,1-diff/Math.max(1,range*0.4)));
      rng.disabled=true;go.hidden=true;card.querySelectorAll('.num-step').forEach(b=>{b.disabled=true;});
      finishQ(card,scoreEl,right,q,pts,diff===0||pts>=500,diff===0?tx('num_exact'):(pts>=500?tx('num_close',{diff}):tx('num_far',{diff})),tx('num_line',{answer:q.answer,guess:g}),String(g),String(q.answer));
    };
  }else if(q.type==='text'){
    const inp=h('input',{type:'text',class:'qinput',placeholder:tx('text_placeholder'),autocomplete:'off',autocapitalize:'off',maxlength:'40','aria-label':'你的答案'});
    const go=h('button',{class:'btn primary big',type:'button'},tx('submit'));
    card.append(h('div',{class:'numbox'},inp,h('div',{style:'margin-top:16px'},go)));
    if(!REDUCE) setTimeout(()=>{try{inp.focus({preventScroll:true});}catch(e){}},60);
    const submit=()=>{
      if(Q.answered)return;
      const g=inp.value.trim();if(!g){toast(tx('text_empty'));return;}
      Q.answered=true;inp.disabled=true;go.hidden=true;
      const ok=textMatch(g,q);
      finishQ(card,scoreEl,right,q,ok?1000:0,ok,ok?tx('right'):tx('text_wrong'),tx('text_line',{answer:textAnswers(q)[0],guess:g}),g,textAnswers(q)[0]);
    };
    go.addEventListener('click',submit);
    inp.addEventListener('keydown',e=>{if(enterKey(e)){e.preventDefault();submit();}});
  }else{
    const bar=h('i');const secs=h('div',{class:'timer-s'},MC_SECONDS+'s');
    card.append(h('div',{class:'timer'},bar),secs);
    const opts=h('div',{class:'opts'});
    const btns=(q.options||[]).map((t,idx)=>{
      const b=h('button',{class:'opt',type:'button',style:'--i:'+idx},h('b',{},'ABCD'[idx]),h('span',{},t));
      b.onclick=()=>answerMC(idx);return b;
    });
    btns.forEach(b=>opts.append(b));card.append(opts);
    function answerMC(idx){
      if(Q.answered)return;Q.answered=true;stopTimer();
      const rem=Math.max(0,MC_SECONDS-(performance.now()-Q.t0)/1000);
      const ok=idx===q.correct;
      btns.forEach((b,i)=>{b.disabled=true;if(i===q.correct)b.classList.add('right');else if(i===idx)b.classList.add('wrong');});
      finishQ(card,scoreEl,right,q,ok?Math.round(500+500*rem/MC_SECONDS):0,ok,ok?tx('right'):(idx<0?tx('timeup'):tx('wrong')),tx('mc_line',{answer:q.options[q.correct]}),idx<0?'（没来得及选）':q.options[idx],q.options[q.correct]);
    }
    Q.t0=performance.now();
    Q.timer=setInterval(()=>{
      const rem=Math.max(0,MC_SECONDS-(performance.now()-Q.t0)/1000);
      bar.style.width=(rem/MC_SECONDS*100)+'%';
      bar.style.background=rem>MC_SECONDS*.5?'var(--ok)':rem>MC_SECONDS*.25?'var(--gold)':'var(--bad)';
      secs.textContent=Math.ceil(rem)+'s';
      if(rem<=0) answerMC(-1);
    },100);
  }
}
function finishQ(card,scoreEl,right,q,pts,good,head,line,mine,answer){
  head=(good?q.onRight:q.onWrong)||head;
  card.querySelectorAll('.qhint-btn').forEach(b=>b.remove());
  if(Q.hintUsed){ if(pts>0) pts=Math.round(pts/2); line+=tx('hint_note'); }
  Q.streak=good?Q.streak+1:0;
  const bonus=good&&pts>0?Math.min(Q.streak-1,4)*50:0;
  const gain=pts+bonus,before=Q.score;
  Q.score+=gain;Q.log.push({q:q.q,pts:gain,good,mine:mine==null?'':String(mine),answer:answer==null?'':String(answer),...(Q.hintUsed?{hint:true}:{})});
  Pref.set(RUN,{set:Q.open,ids:Q.list.map(x=>x.id),i:Q.i+1,score:Q.score,streak:Q.streak,log:Q.log});
  countUp(scoreEl,Q.score,700,before,v=>tx('score',{score:Math.round(v)}));
  if(good&&Q.streak>=2&&!right.querySelector('.streak')) right.append(h('span',{class:'streak'},tx('streak',{streak:Q.streak})));
  card.classList.remove('shake','glow');void card.offsetWidth;
  if(good){card.classList.add('glow');const [x,y]=center(card);FX.confetti(x,y-card.offsetHeight*.2,good&&pts>=900?120:70);Snd.play('ok');}
  else{card.classList.add('shake');Snd.play('bad');}
  const last=Q.i>=Q.list.length-1;
  const p=q.photoId?S.photos.find(x=>x.id===q.photoId):null;
  const src=p?blobUrl(p.assetId):'';
  card.append(h('div',{class:'reveal'},
    h('div',{class:'res '+(good?'ok':'no')},head+(gain?'  +'+gain:'')+(bonus?tx('bonus',{bonus}):'')),
    h('div',{},line),
    q.reveal?h('div',{class:'muted',style:'margin-top:6px;white-space:pre-wrap'},q.reveal):null,
    src?h('div',{class:'pol sm'},h('span',{class:'tape'}),h('img',{src,alt:''}),h('span',{class:'pcap'},p.caption||p.place||'')):null,
    h('div',{class:'nx'},h('button',{class:'btn primary',type:'button',onclick:()=>{Q.i++;drawQuiz();window.scrollTo({top:0});}},last?tx('see_result'):tx('next')))));
}
function drawResult(v){
  Pref.set(RUN,null);
  const max=Q.list.length*1000,kept=keepPlay();
  const big=h('div',{class:'result-big'},0);
  v.append(h('div',{class:'qwrap'},h('div',{class:'qcard'},
    h('div',{class:'qhead'},h('span',{},tx('done'))),
    big,
    h('div',{class:'muted',style:'text-align:center'},tx('max_line',{max})),
    h('ul',{class:'loglist'},Q.log.map((l,i)=>h('li',{style:'--i:'+i},h('span',{},(i+1)+'. '+l.q),h('span',{style:'color:'+(l.good?'var(--ok)':'var(--bad)')},l.good?'✓':'✗'),h('b',{},'+'+l.pts)))),
    kept?h('p',{class:'muted',style:'text-align:center;font-size:13px;margin:0'},'这一轮的答案和分数存进「答题记录」了'):null,
    h('div',{style:'display:flex;gap:10px;justify-content:center;flex-wrap:wrap'},
      h('button',{class:'btn primary',type:'button',onclick:startQuiz},tx('again')),
      h('button',{class:'btn',type:'button',onclick:quitPlay},tx('back'))))));
  countUp(big,Q.score,1600);
  setTimeout(()=>{FX.confetti(innerWidth/2,innerHeight*.55,120);Snd.play('ok');},300);
}

/* 答题记录: every finished round, with what was answered, kept in settings/quizlog (newest first, the last 100).
   A round played while peeking (long-press 「先锁着」, before it is open) is a try-out and is not kept. */
function keepPlay(){
  if(Q.keptToken===Q.token) return true;
  if(Q.peek&&gift().quizLocked()) return false;
  Q.keptToken=Q.token;
  const set=quizSets().find(x=>x.id===Q.open);
  const rec={id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),set:Q.open||'',title:set&&set.title||'',at:Date.now(),score:Q.score,max:Q.list.length*1000,log:Q.log.map(l=>({...l}))};
  changeLog(plays=>[rec,...plays.filter(p=>p.id!==rec.id)].slice(0,100),'');
  return true;
}
/* shown at once, then applied to the list as stored: a round finished on the other phone meanwhile stays in it */
function changeLog(edit,okMsg){
  S.quizlog=edit(S.quizlog||[]);
  run(()=>S.db.doc('settings/quizlog').change(old=>({...old,plays:edit(old&&old.plays||[])})),okMsg);
}
function playWhen(ts){const d=new Date(ts);return d.getFullYear()+' 年 '+(d.getMonth()+1)+' 月 '+d.getDate()+' 日 '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}
function drawPlays(v,set){
  const plays=(S.quizlog||[]).filter(p=>p.set===set.id);if(!plays.length) return;
  const best=Math.max(...plays.map(p=>p.score||0));
  v.append(h('div',{class:'qplays'},
    h('div',{class:'block-h'},h('h2',{},'答题记录'),h('span',{class:'muted',style:'font-size:14px'},'答过 '+plays.length+' 次 · 最高 '+best+' 分')),
    plays.map(p=>{
      const good=(p.log||[]).filter(l=>l.good).length,gone=h('button',{class:'btn small',type:'button'},'删掉这条');
      twoStep(gone,()=>{changeLog(list=>list.filter(x=>x.id!==p.id),'删掉了');drawQuiz();});
      return h('details',{class:'qplay'},
        h('summary',{},h('span',{class:'qp-when'},playWhen(p.at)),h('span',{class:'qp-score'},(p.score||0)+' / '+(p.max||0)),h('span',{class:'muted qp-n'},'对了 '+good+' / '+(p.log||[]).length)),
        h('ol',{class:'qp-list'},(p.log||[]).map(l=>h('li',{class:l.good?'ok':'no'},
          h('div',{class:'qp-q'},l.q||''),
          h('div',{class:'qp-a'},h('span',{},(l.good?'✓ ':'✗ ')+'答了：'+(l.mine||'—')),!l.good&&l.answer?h('span',{class:'muted'},'答案：'+l.answer):null,h('b',{},'+'+(l.pts||0)),l.hint?h('small',{class:'muted'},'看了提示'):null)))),
        h('div',{class:'qp-foot'},gone));
    })));
}

/* quiz editor */
let QE=null,QEphoto=null;
function drawQPhoto(){
  const box=$('#q-photo');box.replaceChildren();
  const p=QEphoto&&S.photos.find(x=>x.id===QEphoto);
  if(p) box.append(h('img',{src:thumbUrl(p.assetId),alt:''}));
  const b=h('button',{class:'btn small',type:'button',onclick:()=>openPick()},p?'换一张照片':'揭晓时配一张照片');
  box.append(b);
  if(p) box.append(h('button',{class:'btn small danger',type:'button',onclick:()=>{QEphoto=null;drawQPhoto();}},'去掉'));
  if(!S.photos.length&&!p) b.disabled=true;
}
function openPickMany(skip,cb){
  const g=$('#pick-grid'),sel=[],done=$('#pick-ok');
  const paint=()=>{done.disabled=!sel.length;done.textContent=sel.length?'加上这 '+sel.length+' 张':'先点几张';$$('button',g).forEach(b=>{const k=sel.indexOf(b.dataset.id);b.classList.toggle('on',k>=0);b.setAttribute('aria-pressed',String(k>=0));});};
  g.replaceChildren(...sortedPhotos().filter(p=>!skip.includes(p.id)).map(p=>h('button',{type:'button','data-id':p.id,'aria-label':p.caption||fmtFull(p.date),onclick:()=>{const k=sel.indexOf(p.id);if(k>=0) sel.splice(k,1);else sel.push(p.id);paint();}},h('img',{src:thumbUrl(p.assetId),alt:'',loading:'lazy'}))));
  $('#pick-h').textContent='从相册里挑（可以选多张）';done.hidden=false;done.onclick=()=>{$('#pickDlg').close();cb([...sel]);};paint();$('#pickDlg').showModal();
}
function openPick(cb){
  $('#pick-h').textContent='从相册选一张照片';$('#pick-ok').hidden=true;
  const g=$('#pick-grid');g.replaceChildren();
  sortedPhotos().forEach(p=>g.append(h('button',{type:'button',onclick:()=>{$('#pickDlg').close();if(cb)cb(p.id);else{QEphoto=p.id;drawQPhoto();}}},h('img',{src:thumbUrl(p.assetId),alt:'',loading:'lazy'}))));
  $('#pickDlg').showModal();
}
$('#pick-cancel').onclick=()=>$('#pickDlg').close();
function syncQType(){const num=$('#q-type-num').checked,txt=$('#q-type-text').checked;$('#q-mc').hidden=num||txt;$('#q-num').hidden=!num;$('#q-txt').hidden=!txt;}
$('#q-type-mc').onchange=$('#q-type-num').onchange=$('#q-type-text').onchange=syncQType;
function openQuiz(q){
  QE=q;QEphoto=q?q.photoId||null:null;
  $('#q-h').textContent=q?'编辑题目':'添加题目';
  $('#q-type-num').checked=!!q&&q.type==='num';$('#q-type-text').checked=!!q&&q.type==='text';$('#q-type-mc').checked=!$('#q-type-num').checked&&!$('#q-type-text').checked;
  $('#q-answers').value=q&&q.type==='text'?textAnswers(q).join(' / '):'';$('#q-hint').value=q&&q.hint||'';
  $('#q-text').value=q?q.q:'';
  for(let i=0;i<4;i++){$('#q-o'+i).value=q&&q.options?q.options[i]||'':'';}
  $('#q-c'+((q&&q.type!=='num'&&q.correct)||0)).checked=true;
  $('#q-min').value=q&&q.type==='num'?q.min:0;$('#q-max').value=q&&q.type==='num'?q.max:10;$('#q-ans').value=q&&q.type==='num'?q.answer:5;
  $('#q-reveal').value=q?q.reveal||'':'';$('#q-onright').value=q&&q.onRight||'';$('#q-onwrong').value=q&&q.onWrong||'';
  syncQType();drawQPhoto();$('#quizDlg').showModal();
}
$('#q-cancel').onclick=()=>$('#quizDlg').close();
$('#q-save').onclick=async()=>{
  const text=$('#q-text').value.trim();if(!text){need($('#q-text'),'先写题目');return;}
  const data={q:text,reveal:$('#q-reveal').value.trim(),onRight:$('#q-onright').value.trim(),onWrong:$('#q-onwrong').value.trim(),photoId:QEphoto||null,setId:QE?QE.setId||Q.open:Q.open,createdAt:QE?QE.createdAt||Date.now():Date.now()};
  const hintTxt=$('#q-hint').value.trim();if(hintTxt) data.hint=hintTxt;
  if($('#q-type-text').checked){
    const answers=$('#q-answers').value.split(/[\/、,，]/).map(x=>x.trim()).filter(Boolean);
    if(!answers.length){toast('写一个正确答案');return;}
    Object.assign(data,{type:'text',answers});
  }else if($('#q-type-num').checked){
    const min=parseFloat($('#q-min').value),max=parseFloat($('#q-max').value),ans=parseFloat($('#q-ans').value);
    if(![min,max,ans].every(Number.isFinite)||min>=max){toast('最小值要小于最大值');return;}
    if(ans<min||ans>max){toast('答案要在范围内');return;}
    Object.assign(data,{type:'num',min:Math.round(min),max:Math.round(max),answer:Math.round(ans)});
  }else{
    const options=[0,1,2,3].map(i=>$('#q-o'+i).value.trim());
    if(options.some(o=>!o)){toast('四个选项都要填');return;}
    Object.assign(data,{type:'mc',options,correct:+document.querySelector('input[name=qcorrect]:checked').value});
  }
  const ok=await run(()=>QE?S.db.doc('quiz/'+QE.id).set(data):S.db.collection('quiz').add(data),'已保存');
  if(ok) $('#quizDlg').close();
};


/* ---------- site settings ---------- */
function openSite(){
  $('#site-who').textContent=window.claude&&window.claude.userEmail?('已登录：'+window.claude.userEmail):'';
  $('#site-title').value=S.settings.title||'我们的回忆';$('#site-sub').value=S.settings.subtitle||'';$('#site-since').value=S.settings.since||'';$('#site-gmaps').value=S.settings.gmapsKey||'';DEFAULT_CATS.forEach((d,k)=>{$('#site-cat-'+k).value=catNow(k)===d?'':catNow(k);});$('#site-namea').value=S.settings.nameA||'';$('#site-nameb').value=S.settings.nameB||'';
  $('#site-used').textContent='';
  if(S.assets&&S.assets.usage) S.assets.usage().then(b=>{$('#site-used').textContent=S.photos.length+' 张照片，一共占 '+(b/1048576).toFixed(b<104857600?1:0)+' MB（免费额度 1 GB）';}).catch(()=>{});
  $('#siteDlg').showModal();
}
$('#site-cancel').onclick=()=>$('#siteDlg').close();
/* 一键备份: one zip with the data as JSON and every stored file as it is (photos, also those in 最近删除, posters, the coupons' photos and videos).
   The records are read fresh from the database, so a list that had not arrived on this screen cannot go missing quietly.
   If a file cannot be read, nothing downloads by itself: it says so, and offers to read those again or to take it as it is.
   The Google key stays out. The zip code (vendor/fflate.js, MIT) is fetched only when a backup is made. */
let ZIPL=null;
const loadZip=()=>ZIPL||(ZIPL=window.fflate?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src='vendor/fflate.js';s.onload=ok;s.onerror=()=>{ZIPL=null;no(new Error('打包工具没加载上，检查一下网络'));};document.head.append(s);}));
const EXT={'image/webp':'webp','image/jpeg':'jpg','image/png':'png','image/gif':'gif','image/heic':'heic','video/mp4':'mp4','video/quicktime':'mov','video/webm':'webm'};
const safeName=s=>String(s||'').replace(/[\\/:*?"<>|\s]+/g,'').slice(0,24);
const BKGOT=new Map(); /* files already read, by id: kept while a backup is short of some */
async function backup(mode){ /* '': a new one; 'again': read what was missing; 'anyway': download with what there is */
  const st=$('#site-backup-st'),btns=[$('#site-backup'),$('#site-backup-again'),$('#site-backup-anyway')];
  if(btns[0].disabled) return;if(!S.db){toast('云端还没连上，等一下再备份');return;}
  if(!mode) BKGOT.clear();
  btns.forEach(b=>{b.disabled=true;});st.className='muted';st.textContent='正在读记录…';
  let short=!!mode; /* whether the two extra buttons should show afterwards */
  try{
    await loadZip();
    const F=window.fflate,day=new Date(),stamp=day.getFullYear()+'-'+String(day.getMonth()+1).padStart(2,'0')+'-'+String(day.getDate()).padStart(2,'0');
    let rows;try{rows=await S.db.all();}catch(e){console.error(e);throw new Error('记录没读全，所以没有打包。检查一下网络再试');}
    const site={...rows.settings.site};delete site.gmapsKey;delete site.tmdbKey;
    const giftRow=rows.settings.gift||{},done=giftRow.done||{},cells=Array.isArray(giftRow.cells)?giftRow.cells:[];
    const quizlog=(rows.settings.quizlog||{}).plays||[],places=rows.settings.places||{};
    /* every file: where it goes in the zip, and its id in storage */
    const files=[];
    rows.photos.forEach(p=>{if(p.assetId) files.push({id:p.assetId,dir:p.trashedAt?'照片/最近删除':'照片',name:(p.date||'没有日期')+'_'+p.assetId});});
    rows.items.forEach(it=>{if(it.posterId) files.push({id:it.posterId,dir:'海报',name:safeName(it.title)+'_'+it.posterId});});
    Object.entries(done).forEach(([k,d])=>{if(!d) return;const t=safeName(cells[k]&&cells[k].title)||('第'+(+k+1)+'格');
      if(d.img) files.push({id:d.img,dir:'圣诞券',name:t+'_照片'});if(d.video) files.push({id:d.video,dir:'圣诞券',name:t+'_视频'});});
    const todo=files.filter(f=>!BKGOT.has(f.id)),why=new Map();
    const unsigned=todo.map(f=>f.id).filter(id=>!blobUrl(id));
    if(unsigned.length&&window.claude&&window.claude.sign) await window.claude.sign(unsigned);
    let seen=files.length-todo.length,bytes=files.reduce((n,f)=>n+(BKGOT.has(f.id)?BKGOT.get(f.id).u8.length:0),0);
    const one=async f=>{
      try{
        const url=blobUrl(f.id);if(!url) throw new Error('没有链接');
        const r=await fetch(url);if(!r.ok) throw new Error(String(r.status));
        const b=await r.blob(),u8=new Uint8Array(await b.arrayBuffer());
        BKGOT.set(f.id,{u8,type:b.type});bytes+=u8.length;
      }catch(e){why.set(f.id,e&&e.message||'读不到');}
      seen++;st.textContent='正在读文件 '+seen+' / '+files.length+' · '+(bytes/1048576).toFixed(0)+' MB';
    };
    for(let i=0;i<todo.length;i+=4) await Promise.all(todo.slice(i,i+4).map(one)); /* four at a time */
    const missing=files.filter(f=>!BKGOT.has(f.id));
    if(missing.length&&mode!=='anyway'){
      short=true;st.className='bad';st.textContent='备份不完整：'+missing.length+' 个文件没读到，还没有下载。';
      if(!$('#siteDlg').open) toast('备份不完整：'+missing.length+' 个文件没读到。打开网站设置可以重试');
      return;
    }
    st.textContent='正在打包…';
    const chunks=[];let zipErr=null,finish;const ended=new Promise(r=>{finish=r;});
    const zip=new F.Zip((err,chunk,final)=>{if(err){zipErr=err;finish();return;}chunks.push(chunk);if(final) finish();});
    const put=(path,u8,squeeze)=>{const f=squeeze?new F.ZipDeflate(path,{level:6}):new F.ZipPassThrough(path);zip.add(f);f.push(u8,true);};
    const used=new Set();
    files.forEach(f=>{const got=BKGOT.get(f.id);if(!got) return;const ext='.'+(EXT[got.type]||'bin');
      let path=f.dir+'/'+f.name+ext;for(let n=2;used.has(path);n++) path=f.dir+'/'+f.name+'-'+n+ext;used.add(path);put(path,got.u8,false);});
    const lost=missing.map(f=>f.dir+'/'+f.name+'（'+(why.get(f.id)||'读不到')+'）');
    const trash=rows.photos.filter(p=>p.trashedAt).length;
    const counts={photos:rows.photos.length-trash,trash,items:rows.items.length,quiz:rows.quiz.length,notes:rows.notes.length,wishes:rows.wishes.length,quizlog:quizlog.length,coupons:Object.values(done).filter(Boolean).length,cities:Object.keys(places.cities||{}).length};
    const data={format:2,exportedAt:day.toISOString(),counts,media:{expected:files.length,included:files.length-missing.length,missing:lost},
      site,photos:rows.photos,items:rows.items,quiz:rows.quiz,notes:rows.notes,wishes:rows.wishes,gift:giftRow,quizlog,places};
    put('数据.json',F.strToU8(JSON.stringify(data,null,1)),true);
    put('说明.txt',F.strToU8(['我们的回忆 · 备份（'+stamp+'）',missing.length?'这个备份不完整：有 '+missing.length+' 个文件没读到，见「缺少的文件.txt」。':'','',
      '记录：照片 '+counts.photos+' 张（另有最近删除里的 '+counts.trash+' 张）、回顾条目 '+counts.items+'、问答 '+counts.quiz+'、小纸条 '+counts.notes+'、愿望 '+counts.wishes+'、答题记录 '+counts.quizlog+'、核销过的圣诞券 '+counts.coupons+'、足迹里的城市 '+counts.cities+'。',
      '文件：应该有 '+files.length+' 个，这里有 '+(files.length-missing.length)+' 个。',
      '备份包含网站保存的照片版本（压缩过的，长边最多 2560 像素），不是手机相册里的原图。','',
      '数据.json：所有记录（照片信息、回顾里的条目、问答和答题记录、小纸条、愿望清单、刮刮乐和圣诞券、足迹里哪个地点在哪个城市）。',
      '照片/：每张照片按存的样子放着，文件名是「拍摄日期_编号」；最近删除里的在 照片/最近删除/。',
      '海报/：剧的海报。圣诞券/：核销时贴的照片和视频。','',
      'Google 的 API key 没有放进来。'].join('\n')),true);
    if(missing.length) put('缺少的文件.txt',F.strToU8(lost.join('\n')),true);
    zip.end();await ended;if(zipErr) throw zipErr;
    const blob=new Blob(chunks,{type:'application/zip'}),url=URL.createObjectURL(blob);
    const a=h('a',{href:url,download:'我们的回忆-备份-'+(missing.length?'不完整-':'')+stamp+'.zip'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),300000);
    short=false;BKGOT.clear();
    const size=(blob.size/1048576).toFixed(0)+' MB';
    if(missing.length){st.className='bad';st.textContent='下载了，但不完整：缺 '+missing.length+' 个文件（清单在压缩包里），'+size;}
    else{st.textContent='备份好了：'+files.length+' 个文件，'+size;Snd.play('ok');}
  }catch(e){console.error(e);st.className='bad';st.textContent='没打包成：'+(e&&e.message||'再试一次');}
  finally{btns.forEach(b=>{b.disabled=false;});btns[1].hidden=btns[2].hidden=!short;}
}
$('#site-backup').onclick=()=>backup('');
$('#site-backup-again').onclick=()=>backup('again');
$('#site-backup-anyway').onclick=()=>backup('anyway');
$('#site-logout').onclick=async()=>{Draft.clear();if(window.claude&&window.claude.signOut) await window.claude.signOut();};
$('#site-save').onclick=async()=>{
  const title=$('#site-title').value.trim()||'我们的回忆';
  const gmapsKey=$('#site-gmaps').value.trim(),reload=!!GEO.lib&&gmapsKey!==gmKey(); /* the Maps script loads once per page */
  /* section names (they used to be renamed one by one from 回顾): a name that changes takes its entries along */
  const names=DEFAULT_CATS.map((d,k)=>$('#site-cat-'+k).value.trim()||d),others=cats().filter(c=>!DEFAULT_CATS.some((d,k)=>c===catNow(k)));
  for(let k=0;k<names.length;k++) if(names.indexOf(names[k])!==k||others.includes(names[k])){need($('#site-cat-'+k),'「'+names[k]+'」和别的分类重名了');return;}
  const catNames={...(S.settings.catNames||{})};DEFAULT_CATS.forEach((d,k)=>{if(names[k]===d) delete catNames[d];else catNames[d]=names[k];});
  const moving=DEFAULT_CATS.flatMap((d,k)=>names[k]===catNow(k)?[]:S.items.filter(i=>i.category===catNow(k)).map(it=>[it,names[k]]));
  const {tmdbKey,...keep}=S.settings; /* TMDB was never set up: the field is gone */
  if(await run(async()=>{
    await S.db.doc('settings/site').set({...keep,title,subtitle:$('#site-sub').value.trim(),since:$('#site-since').value||null,gmapsKey,nameA:$('#site-namea').value.trim(),nameB:$('#site-nameb').value.trim(),catNames});
    for(const [it,name] of moving) await S.db.doc('items/'+it.id).update({category:name});
  },'已保存')){
    $('#siteDlg').close();if(reload) location.reload();}
};

/* ---------- 圣诞刮刮乐 (gift.js) ---------- */
let GIFT=null;
function gift(){return GIFT||(GIFT=window.Gift({S,h,run,toast,need,Snd,REDUCE,whoName,bkOpen,bkClosed,twoStep,openStory,prepImage,blobUrl,thumbUrl,
  sign:ids=>window.claude&&window.claude.sign?window.claude.sign(ids):Promise.resolve(),
  changed:()=>{S.rev++;if(S.view==='home') renderHome(false);else if(S.view==='quiz') renderQuizView();else if(S.view==='corner') renderCorner(false);}}));}
/* ---------- 听的歌 / 看的剧 (media.js) ---------- */
let MD=null;
function media(){return MD||(MD=window.Media({S,h,$,run,toast,itemById,blobUrl,prepImage,twoStep,yearOf,kindOf,get CUR_YEAR(){return CUR_YEAR;},whoName,noteRows,grow,saveForm,copyOf,changed:rerender}));}

/* ---------- 旅行足迹 (trips.js) ---------- */
let TR=null;
function trips(){return TR||(TR=window.Trips({S,h,run,toast,REDUCE,isGroup,parentOf,kindOf,visitsOf,daysOf,itemById,front,thumbUrl,fmtFull,dayNo,catColor,openMemory,openLB,gmKey,gmLoad,enterKey,bkClosed,
  changed:()=>{S.rev++;if(S.view==='corner') renderCorner(false);}}));}

/* ---------- routing & render ---------- */
const VIEWS=['home','album','quiz','recap','corner'];
function routeFromHash(){const x=location.hash.replace('#','').split('/')[0];return VIEWS.includes(x)?x:'home';}
function tagFromHash(){const [view,id]=location.hash.replace('#','').split('/');return view==='album'&&id?id:null;}
function renderView(anim){
  switch(S.view){
    case 'home':renderHome(anim);break;
    case 'album':renderAlbum(anim);break;
    case 'quiz':renderQuizView();break;
    case 'recap':renderRecap(anim);break;
    case 'corner':renderCorner(anim);break;
  }
  DRAWN[S.view]=viewKey(S.view);
}
/* what a page was drawn from: any change to the data (S.rev), the day, ten minutes passing, and the page's own choices.
   Each page notes it whenever it is drawn, also when it redraws itself (a filter, select mode), so a kept page is never an old one. */
const DRAWN={};
{const note=(v,f)=>function(...a){const r=f.apply(this,a);DRAWN[v]=viewKey(v);return r;};
  renderHome=note('home',renderHome);renderAlbum=note('album',renderAlbum);renderRecap=note('recap',renderRecap);renderCorner=note('corner',renderCorner);}
function viewKey(v){
  const d=new Date();
  return [S.rev,d.toDateString(),Math.floor(Date.now()/6e5),S.theme,v==='album'?[S.albumItem,S.albumYear,S.sel?1:0].join(','):v==='recap'?S.recapYear:''].join('|');
}
const SC={key:'',pos:{}};
function show(scroll,still){
  const next=routeFromHash(),key=location.hash||'#home';
  if(SC.key&&SC.key!==key) SC.pos[SC.key]=window.scrollY;
  if(next!==S.view&&S.view==='quiz'&&Q.on){stopTimer();Q.on=false;Q.token++;bkClosed('quizplay');}
  const keep=still&&DRAWN[next]&&!(next==='album'&&(S.sel||$('#selbar')));
  if(next!=='corner'&&JUST.size){JUST.clear();DRAWN.corner='';} /* next time the finished wishes are at the bottom */
  if(S.sel) bkClosed('selbar');
  S.view=next;S.albumItem=tagFromHash();S.sel=null;
  VIEWS.forEach(x=>$('#v-'+x).classList.toggle('on',x===S.view));
  renderHeader();
  if(S.view==='quiz') drawQuiz();
  else if(!(keep&&DRAWN[next]===viewKey(next))) renderView(!still); /* unchanged since it was drawn: shown as it was, nothing to wait for */
  if($('#memDlg').open){$('#memDlg').close();bkClosed('memDlg');} /* off the list right away: the next line may open it again for another memory */
  if(MD) MD.closeAll();
  if(TR) TR.close();
  if(MEM.pending&&S.view==='recap'){const id=MEM.pending;MEM.pending=null;openMemory(id);}
  if(scroll!==false) window.scrollTo({top:SC.pos[key]||0,behavior:'instant'}); /* the page jumps back to where it was, it does not glide there */
  SC.key=key;
}
let queued=false;
function rerender(){
  S.rev++;
  if(queued) return;queued=true;
  requestAnimationFrame(()=>{queued=false;renderHeader();renderView(false);if($('#memDlg').open) drawMem();if(MD) MD.refresh();if(STORY) STORY.refresh();if(TR) TR.refresh();});
}
/* The dock's pages are tabs, as in an app. Switching does not pile up history: from 首页 one step is kept so back returns
   there, between the other tabs the step is replaced, and tapping the tab you are on scrolls back to the top.
   A tab appears with a short fade; a tag inside the album slides in like a page put on top, and slides back out.
   Only the new page moves (the dock and the title stay), and a page that has not changed is not drawn again.
   After a swipe back or forward in Safari the browser has already moved the page, so then it simply changes. */
const NAV={fromHome:false,slide:null};
const TABS=['home','album','recap','corner','quiz']; /* the dock's order, for swiping between pages */
const UA={swipe:-1e9};
addEventListener('popstate',e=>{if(e.hasUAVisualTransition) UA.swipe=performance.now();});
$('#nav').addEventListener('click',e=>{
  const a=e.target.closest('a[href^="#"]');if(!a||e.metaKey||e.ctrlKey||e.shiftKey) return;
  e.preventDefault();tabTo(a.getAttribute('href'));
});
$('main').addEventListener('click',e=>{ /* a link on the page itself */
  const a=e.target.closest('a[href^="#"]');if(a&&closeThen(()=>{location.hash=a.getAttribute('href');})) e.preventDefault();
},true);
function tabTo(hash){ /* false when it is the page already open (then it scrolls to the top) */
  if((location.hash||'#home')===hash){window.scrollTo({top:0,behavior:REDUCE?'auto':'smooth'});return false;}
  if(closeThen(()=>tabTo(hash))) return true;
  const next=hash.slice(1).split('/')[0];
  if(S.view==='home'&&next!=='home'){NAV.fromHome=true;location.hash=hash;}
  else if(next==='home'&&NAV.fromHome){NAV.fromHome=false;history.back();}
  else location.replace(hash);
  return true;
}
function pageTo(kind){
  const v=$('#v-'+routeFromHash()),quiet=performance.now()-UA.swipe<1500||REDUCE||!S.fxOn;
  VIEWS.forEach(x=>$('#v-'+x).classList.remove('in-l','in-r','in-0','in-t'));
  v.classList.add(quiet?'in-0':kind);
  show(undefined,true);
}
window.addEventListener('hashchange',()=>{
  const to=routeFromHash();if(to==='home') NAV.fromHome=false;
  const slide=NAV.slide;NAV.slide=null;
  if(VIEWS.indexOf(S.view)!==VIEWS.indexOf(to)) pageTo(slide||'in-t');
  else if(to==='album'&&tagFromHash()!==S.albumItem) pageTo(tagFromHash()?'in-r':'in-l');
  else show();
});
/* phone: swipe a page left or right to go to the next or previous tab, in the dock's order. The page follows the finger a little;
   let go far or fast enough and the next page slides in from that side. Not on what has its own sideways gesture
   (the 3D tree and photo ring, a row that scrolls sideways, a field), not while anything is open on top, not at the left edge (back). */
(()=>{
  if(!matchMedia('(pointer:coarse)').matches) return;
  let g=null;
  const own=el=>{
    for(let e=el;e&&e!==document.body;e=e.parentElement){
      if(e.matches&&e.matches('canvas,input,textarea,select,.ring3d,.dock,dialog,.tpanel,.selbar,.posters,[data-noswipe]')) return true;
      if(e.scrollWidth>e.clientWidth+2&&/(auto|scroll)/.test(getComputedStyle(e).overflowX)) return true;
    }
    return false;
  };
  const reset=(v,anim)=>{if(!v) return;v.style.transition=anim?'transform .2s,opacity .2s':'';v.style.transform='';v.style.opacity='';if(anim) setTimeout(()=>{v.style.transition='';},230);};
  addEventListener('touchstart',e=>{
    g=null;
    if(e.touches.length!==1||BK.stack.length||S.sel||document.querySelector('dialog[open]')) return;
    const t=e.touches[0];if(t.clientX<=20||own(e.target)) return;
    g={x:t.clientX,y:t.clientY,t:performance.now(),dx:0,on:false,v:$('#v-'+S.view)};
  },{passive:true});
  addEventListener('touchmove',e=>{
    if(!g) return;const t=e.touches[0],dx=t.clientX-g.x,dy=t.clientY-g.y;
    if(!g.on){
      if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){g=null;return;}
      if(Math.abs(dx)<14||Math.abs(dx)<Math.abs(dy)*1.6) return;
      if(performance.now()-g.t>280){g=null;return;} /* held first: that is a drag of something on the page, not a swipe */
      g.on=true;
    }
    g.dx=dx;
    const i=TABS.indexOf(S.view),stop=(dx>0&&i<=0)||(dx<0&&i>=TABS.length-1),m=Math.max(-64,Math.min(64,dx*(stop?.1:.28)));
    g.v.style.transform='translate3d('+m.toFixed(1)+'px,0,0)';g.v.style.opacity=(1-Math.abs(m)/220).toFixed(3);
  },{passive:true});
  addEventListener('touchend',()=>{
    if(!g) return;const s=g;g=null;if(!s.on) return;
    const i=TABS.indexOf(S.view),dir=s.dx<0?1:-1,j=i+dir,fast=Math.abs(s.dx)/Math.max(1,performance.now()-s.t)>.45;
    const go=(Math.abs(s.dx)>80||(fast&&Math.abs(s.dx)>36))&&j>=0&&j<TABS.length;
    if(!go){reset(s.v,true);return;}
    reset(s.v,false);NAV.slide=dir>0?'in-r':'in-l';
    if(!tabTo('#'+TABS[j])) NAV.slide=null;
  },{passive:true});
  addEventListener('touchcancel',()=>{if(g) reset(g.v,true);g=null;},{passive:true});
})();
/* iPhone: after the keyboard goes away the page can stay pushed up; this puts it back */
document.addEventListener('focusout',e=>{
  if(!e.target.matches||!e.target.matches('input,textarea,select')) return;
  setTimeout(()=>{const a=document.activeElement;if(!a||!a.matches||!a.matches('input,textarea,select')) window.scrollTo(window.scrollX,window.scrollY);},80);
});
let rz;window.addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(()=>{if(S.view==='home')renderHome(false);},250);});

/* ---------- connect ---------- */
let slowT;const sig={};
const COLS=['photos','items','quiz','notes','wishes','settings'];
function loadedAll(){return COLS.every(k=>S.loaded[k]);}
function markLoaded(k){S.loaded[k]=true;if(loadedAll()){clearTimeout(slowT);S.slow=false;}}
function subscribe(){
  const db=S.db;
  slowT=setTimeout(()=>{if(!loadedAll()){S.slow=true;rerender();}},10000);
  const onErr=e=>{console.error(e);clearTimeout(slowT);toast(errMsg(e));};
  const list=key=>db.collection(key).onSnapshot(snap=>{
    const arr=snap.docs.map(d=>({id:d.id,...d.data()}));
    /* drawn again when the database changed since last time, or when this screen shows something else (a change made here
       whose live update got lost, and that was then taken back) */
    const mine=()=>JSON.stringify(key==='notes'?[S.notes,S.thoughts]:key==='photos'?[S.photos,S.trash]:S[key]),had=mine();
    const s=JSON.stringify(arr);let changed=sig[key]!==s;sig[key]=s;
    if(key==='notes'){S.notes=arr.filter(n=>n.kind!=='recap');S.thoughts=arr.filter(n=>n.kind==='recap');} /* thoughts written in the story live beside the paper notes */
    else if(key==='photos'){ /* deleted photos wait in 最近删除: everywhere else they are simply not there */
      S.photos=arr.filter(p=>!p.trashedAt);S.trash=arr.filter(p=>p.trashedAt);
      if($('#trashDlg').open) drawTrash();
      if(!snap.metadata.fromCache&&!TRASH.timer) TRASH.timer=setTimeout(purgeTrash,15000);
    }
    else S[key]=arr;
    changed=changed||had!==mine();
    if(!snap.metadata.fromCache) markLoaded(key);
    if(changed||!S.loaded[key]) rerender();
  },onErr);
  ['photos','items','quiz','notes','wishes'].forEach(list);
  db.doc('settings/site').onSnapshot(snap=>{
    S.settings=snap.exists?{...snap.data()}:{};
    const s=JSON.stringify(S.settings);const changed=sig.settings!==s;sig.settings=s;
    if(!snap.metadata.fromCache) markLoaded('settings');
    if(changed){drawNames();rerender();}
  },onErr);
  try{db.doc('settings/quizlog').onSnapshot(snap=>{ /* 答题记录 */
    const plays=snap.exists&&Array.isArray(snap.data().plays)?snap.data().plays:[];
    const s=JSON.stringify(plays);if(sig.quizlog===s) return;sig.quizlog=s;S.quizlog=plays;S.rev++;
    if(S.view==='quiz'&&!Q.on) drawQuiz();
  },e=>console.error(e));}catch(e){console.error(e);}
  /* the scratch card has its own row; if it cannot be read the rest of the site carries on */
  try{db.doc('settings/gift').onSnapshot(snap=>gift().sync(snap.exists?snap.data():null),e=>{console.error(e);gift().sync(null);});}catch(e){console.error(e);}
}
const VER={tag:null,shown:false};
async function checkVersion(){
  if(!/^https?:$/.test(location.protocol)||VER.shown||!navigator.onLine) return;
  let t=null;try{const r=await fetch('app.js',{method:'HEAD',cache:'no-store'});if(r.ok) t=r.headers.get('etag')||r.headers.get('last-modified');}catch(e){}
  if(!t) return;if(!VER.tag){VER.tag=t;return;}
  if(t!==VER.tag){VER.shown=true;document.body.append(h('button',{class:'update-pill',type:'button',onclick:()=>location.reload()},'网站更新了 · 点这里刷新'));}
}
checkVersion();setInterval(checkVersion,10*60e3);
document.addEventListener('visibilitychange',()=>{if(!document.hidden) checkVersion();});
addEventListener('online',renderHeader);addEventListener('offline',renderHeader);
/* closing or reloading the page in the middle of an upload, or with photos still waiting to be sent again, asks first */
addEventListener('beforeunload',e=>{if(S.uploading||UP.failed.some(j=>!j.dead)){e.preventDefault();e.returnValue='';}});
/* tapping the page you are on goes back to its top */
$$('#nav a').forEach(a=>a.addEventListener('click',e=>{if(a.getAttribute('href')===location.hash){e.preventDefault();window.scrollTo({top:0,behavior:REDUCE?'auto':'smooth'});}}));
applyTheme(false);
show(false);
(async()=>{
  const use=window.claude&&window.claude.use?window.claude.use.bind(window.claude):null;
  if(!use){S.dbState='none';rerender();return;}
  use('assets').then(a=>{S.assets=a||null;rerender();}).catch(()=>{});
  try{
    const db=await use('db');
    if(!db){S.dbState='none';rerender();return;}
    S.db=db;S.dbState='ok';subscribe();rerender();
  }catch(e){console.error(e);S.dbState='none';rerender();}
})();
})();
