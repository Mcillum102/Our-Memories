/* Themes: metadata, holiday calendar, and the hero scene illustrations (inline SVG, trusted constants). */
(function(){
'use strict';

// Lunar New Year (春节) and Mid-Autumn (中秋) dates, by Gregorian year.
const LNY={2026:'2026-02-17',2027:'2027-02-06',2028:'2028-01-26',2029:'2029-02-13',2030:'2030-02-03',2031:'2031-01-23',2032:'2032-02-11',2033:'2033-01-31'};
const MAF={2026:'2026-09-25',2027:'2027-09-15',2028:'2028-10-03',2029:'2029-09-22',2030:'2030-09-12',2031:'2031-10-01',2032:'2032-09-19',2033:'2033-09-08'};

function parse(s){const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d);}
function startOfDay(d){return new Date(d.getFullYear(),d.getMonth(),d.getDate());}
function diffDays(a,b){return Math.round((startOfDay(b)-startOfDay(a))/864e5);}

const THEMES={
  day:{name:'日常',fest:null,fx:'dust',swatch:['#faf6f0','#c8553d'],hello:'欢迎回来，今天想记点什么？',mark:['#1f5443','#14392d'],
    sub:'一起去过的地方、吃过的东西、听过的歌、看过的剧，都慢慢收在这里。',colors:['#c8553d','#c9993a','#4a6a8a','#5b7f6a'],glyph:'star'},
  christmas:{name:'圣诞',fest:'圣诞节',fx:'snow',swatch:['#14382c','#d8383a'],hello:'圣诞快乐。',greet:'圣诞快乐',soon:'圣诞快到了',
    sub:'把这一年的光，一盏一盏挂在树上。',colors:['#ff6b6b','#ffd166','#7bd389','#ffffff'],glyph:'snow'},
  newyear:{name:'新年',fest:'新年',fx:'fireworks',swatch:['#0e1330','#f2b84b'],mark:['#2a3270','#1c2252'],greet:'新年快乐',soon:'快跨年了',
    sub:'今年还有故事可写。',eve:'今年的最后一页，留给今天。',onDay:'倒数结束了，新的一页从这里开始写。',after:'新年的第一周，慢慢写。',
    colors:['#ffd166','#ff6b81','#7fd4ff','#ffffff','#b48cff'],glyph:'star'},
  lunar:{name:'春节',fest:'春节',fx:'lanterns',swatch:['#5a0f12','#ffcf5c'],hello:'新春好。',mark:['#4a0a0d','#330608'],greet:'新春快乐',soon:'快过年了',
    sub:'灯笼挂起来，故事接着往下写。',colors:['#ffcf5c','#ff5a4d','#ffe9a8','#ffffff'],glyph:'star'},
  midautumn:{name:'中秋',fest:'中秋节',fx:'moon',swatch:['#0f1f35','#f1c46a'],hello:'今晚一起看月亮。',mark:['#2d4a76','#1c3152'],greet:'中秋快乐',soon:'中秋快到了',
    sub:'月亮很圆，正好把想念收进来。',colors:['#f1c46a','#ffe7a3','#ffffff','#ffb36b'],glyph:'star'},
  valentine:{name:'情人节',fest:'情人节',fx:'hearts',swatch:['#ffe3ea','#e0457b'],hello:'情人节快乐。',mark:['#8a2a4f','#5f1a36'],greet:'情人节快乐',soon:'情人节快到了',
    sub:'把喜欢的瞬间，一张一张收好。',colors:['#e0457b','#ff7aa2','#ffb3c8','#ffd166'],glyph:'heart'},
  spring:{name:'春日',fest:null,fx:'petals',swatch:['#f3fbef','#f08aa6'],hello:'春天到了。',mark:['#4c8a55','#2f6640'],greet:'春天来了',
    sub:'花开的时候，顺手把今天拍下来。',colors:['#ffb7c5','#f08aa6','#ffe4ea','#c9e8a8'],glyph:'star'},
  summer:{name:'夏日',fest:null,fx:'bokeh',swatch:['#e6f6ff','#ff7a59'],hello:'夏日正好。',mark:['#1f7396','#14536e'],greet:'夏天正好',
    sub:'夏天很长，够装下很多冰淇淋和海风。',colors:['#ff7a59','#ffd166','#4cc9f0','#ffffff'],glyph:'star'},
  autumn:{name:'秋日',fest:null,fx:'leaves',swatch:['#2a1a12','#e8892f'],hello:'秋天慢慢来了。',mark:['#7a4322','#512a13'],greet:'秋天到了',
    sub:'落叶一片片，故事一页页。',colors:['#e8892f','#d2552b','#f2c14e','#8a4b1f'],glyph:'star'},
  winter:{name:'冬日',fest:null,fx:'frost',swatch:['#0f1b2d','#8fd0ff'],hello:'进来暖一暖。',mark:['#2b5480','#1a365a'],greet:'冬天来了',
    sub:'冷的天，适合窝在一起翻照片。',colors:['#8fd0ff','#ffffff','#cfe9ff','#b9a8ff'],glyph:'snow'},
  halloween:{name:'万圣节',fest:'万圣节',fx:'bats',swatch:['#1e1230','#ff8a1f'],hello:'今晚来抽一条回忆？',mark:['#48286b','#2b1742'],greet:'不给糖就捣蛋',
    sub:'今晚的回忆，带一点小惊喜。',colors:['#ff8a1f','#ffd166','#b48cff','#ffffff'],glyph:'star'}
};
const ORDER=['day','spring','summer','autumn','winter','christmas','newyear','lunar','midautumn','valentine','halloween'];

function autoTheme(now){
  now=startOfDay(now||new Date());
  const y=now.getFullYear(),md=(now.getMonth()+1)*100+now.getDate();
  // Lunar New Year window: 5 days before to 15 days after (through the Lantern Festival)
  for(const yy of [y-1,y,y+1]){
    if(!LNY[yy]) continue;
    const d=diffDays(parse(LNY[yy]),now);
    if(d>=-5&&d<=15) return 'lunar';
  }
  if(MAF[y]){const d=diffDays(parse(MAF[y]),now);if(d>=-7&&d<=2) return 'midautumn';}
  if(md>=1210&&md<=1226) return 'christmas';
  if(md>=1227||md<=104) return 'newyear';
  if(md>=207&&md<=214) return 'valentine';
  if(md>=1020&&md<=1031) return 'halloween';
  // no festival today: follow the season (northern hemisphere, meteorological)
  if(md>=301&&md<=531) return 'spring';
  if(md>=601&&md<=831) return 'summer';
  if(md>=901&&md<=1130) return 'autumn';
  return 'winter';
}

/* Wear the theme at once: this file is loaded in <head>, well before app.js (and the sign-in screen) arrive.
   The saved choice is read the way app.js reads it. */
let pick='auto';
try{const v=localStorage.getItem('mem.theme');if(v!=null) pick=JSON.parse(v);}catch(e){}
document.documentElement.dataset.theme=THEMES[pick]?pick:autoTheme(new Date());

function nextFestival(key,now){
  now=startOfDay(now||new Date());
  const y=now.getFullYear();
  const cand=[];
  const fixed=(m,d)=>{[y-1,y,y+1].forEach(yy=>cand.push(new Date(yy,m-1,d)));};
  if(key==='christmas') fixed(12,25);
  else if(key==='newyear') fixed(1,1);
  else if(key==='valentine') fixed(2,14);
  else if(key==='halloween') fixed(10,31);
  else if(key==='lunar') Object.values(LNY).forEach(s=>cand.push(parse(s)));
  else if(key==='midautumn') Object.values(MAF).forEach(s=>cand.push(parse(s)));
  else return null;
  cand.sort((a,b)=>a-b);
  // the nearest festival date that is today or later; if one passed within 3 days, report that instead
  // (春节 is celebrated through the Lantern Festival, 15 days, like its theme window above)
  const back=key==='lunar'?15:3;
  const recent=cand.filter(d=>diffDays(d,now)>=1&&diffDays(d,now)<=back).pop();
  if(recent) return {date:recent,days:-diffDays(recent,now)};
  const next=cand.find(d=>diffDays(now,d)>=0);
  return next?{date:next,days:diffDays(now,next)}:null;
}
function countdownText(key,now){
  const th=THEMES[key];if(!th||!th.fest) return '';
  const f=nextFestival(key,now);if(!f) return '';
  if(f.days===0) return '今天就是'+th.fest;
  if(f.days<0) return th.fest+'刚过去 '+(-f.days)+' 天，余温还在';
  return '距离'+th.fest+'还有 '+f.days+' 天';
}
function dayGreeting(now){
  const h=(now||new Date()).getHours();
  if(h<5) return '夜深了，还在翻回忆';
  if(h<11) return '早安，今天也值得记下来';
  if(h<14) return '午安，先把上午收进来';
  if(h<18) return '午后的光，适合翻翻旧照片';
  return '晚上好，把今天收进来吧';
}
/* A festival theme only wishes you a happy one once the day has come. Before it says it is coming, and far from
   it (a theme picked by hand) it greets like any day. */
function arrived(key,now){const f=THEMES[key].soon?nextFestival(key,now):null;return !f||f.days<=0;}
function greeting(key,now){
  if(key==='day') return dayGreeting(now);
  if(arrived(key,now)) return THEMES[key].greet;
  return nextFestival(key,now).days<=31?THEMES[key].soon:dayGreeting(now);
}
/* The line on the sign-in screen. Nothing can be looked up before signing in, so it never promises a letter or a
   present. A festival's own line waits for its day, like the greeting on the home page; New Year's follows the date. */
function hello(key,now){
  const th=THEMES[key]||THEMES.day,plain=THEMES.day.hello;
  if(key==='newyear'){const d=nextFestival(key,now).days;return d>31?plain:d<0?th.after:d===0?th.greet+'，新的一页从这里开始写。':d===1?th.eve:th.sub;}
  if(!arrived(key,now)) return nextFestival(key,now).days<=31?th.soon+'。':plain;
  return th.hello||plain;
}
/* the line under the title; only New Year's changes with the day */
function themeSub(key,now){
  const th=THEMES[key];
  if(key!=='newyear') return th.sub;
  const d=nextFestival(key,now).days;
  return d<0?th.after:d===0?th.onDay:d===1?th.eve:th.sub;
}

/* ---------------- scenes ---------------- */
const SCENES={};

SCENES.day=`<svg viewBox="0 0 400 380" class="scene-svg" role="img" aria-label="几张宝丽来相片">
<defs>
 <linearGradient id="d1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb877"/><stop offset="1" stop-color="#e8647a"/></linearGradient>
 <linearGradient id="d2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fc4e8"/><stop offset="1" stop-color="#3f7fb5"/></linearGradient>
 <linearGradient id="d3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a6d49f"/><stop offset="1" stop-color="#4f8a62"/></linearGradient>
</defs>
<g class="flt" style="animation-delay:-1s"><g transform="rotate(-9 110 200)"><rect x="40" y="120" width="170" height="205" rx="4" fill="#fffefb" stroke="rgba(0,0,0,.08)"/><rect x="54" y="134" width="142" height="142" fill="url(#d2)"/><circle cx="150" cy="180" r="20" fill="#fff6c2" opacity=".9"/><path d="M54 276 L100 222 L134 258 L158 236 L196 276Z" fill="#2f5d8a" opacity=".75"/><rect x="85" y="108" width="72" height="22" fill="#f3d27a" opacity=".8" transform="rotate(-3 120 119)"/></g></g>
<g class="flt" style="animation-delay:-3s"><g transform="rotate(8 290 190)"><rect x="205" y="95" width="170" height="205" rx="4" fill="#fffefb" stroke="rgba(0,0,0,.08)"/><rect x="219" y="109" width="142" height="142" fill="url(#d3)"/><circle cx="262" cy="160" r="9" fill="#fff"/><path d="M219 251 L255 205 L290 238 L318 196 L361 251Z" fill="#2f6b46" opacity=".8"/><rect x="255" y="83" width="72" height="22" fill="#f1a1b4" opacity=".8" transform="rotate(4 290 94)"/></g></g>
<g class="flt" style="animation-delay:-2s"><g transform="rotate(-2 200 250)"><rect x="115" y="150" width="170" height="205" rx="4" fill="#fffefb" stroke="rgba(0,0,0,.08)"/><rect x="129" y="164" width="142" height="142" fill="url(#d1)"/><circle cx="200" cy="232" r="34" fill="#ffe08a"/><rect x="129" y="262" width="142" height="44" fill="#7a3d6b" opacity=".55"/><rect x="164" y="138" width="72" height="22" fill="#9ed3c2" opacity=".85" transform="rotate(-2 200 149)"/><path d="M200 340 C190 330 178 322 178 312 a11 11 0 0 1 22 -4 a11 11 0 0 1 22 4 C222 322 210 330 200 340Z" fill="#c8553d" transform="scale(.9) translate(22 34)"/></g></g>
<g class="tw" style="animation-delay:-.4s"><path d="M350 60 l4 11 11 4 -11 4 -4 11 -4 -11 -11 -4 11 -4z" fill="#f3c969"/></g>
<g class="tw" style="animation-delay:-1.4s"><path d="M52 70 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#e8647a"/></g>
</svg>`;

SCENES.christmas=`<svg viewBox="0 0 400 380" class="scene-svg" role="img" aria-label="圣诞树和礼物">
<defs>
 <linearGradient id="xt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34a068"/><stop offset="1" stop-color="#145a3b"/></linearGradient>
 <radialGradient id="xs"><stop offset="0" stop-color="#fff3b0"/><stop offset="1" stop-color="#fff3b0" stop-opacity="0"/></radialGradient>
</defs>
<ellipse cx="200" cy="352" rx="175" ry="22" fill="#fff" opacity=".92"/>
<rect x="184" y="296" width="32" height="50" rx="4" fill="#7a4a2b"/>
<path d="M200 118 L282 205 H248 L308 266 H266 L338 318 H62 L134 266 H92 L152 205 H118 Z" fill="url(#xt)"/>
<path d="M200 118 L282 205 H248 L308 266 H266 L338 318 H200Z" fill="#000" opacity=".12"/>
<path d="M130 190 q70 22 140 0" fill="none" stroke="#ffd166" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 9"/>
<path d="M100 262 q100 30 200 0" fill="none" stroke="#ffd166" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 9"/>
<g class="pulse" style="transform-origin:200px 112px"><circle cx="200" cy="112" r="40" fill="url(#xs)"/><path d="M200 90 L207 106 L225 108 L211 119 L216 137 L200 127 L184 137 L189 119 L175 108 L193 106Z" fill="#ffd966"/></g>
<g>
 <circle class="tw" style="animation-delay:-.1s" cx="178" cy="176" r="5" fill="#ff5a5f"/><circle class="tw" style="animation-delay:-.7s" cx="222" cy="170" r="5" fill="#ffd166"/>
 <circle class="tw" style="animation-delay:-1.3s" cx="150" cy="220" r="5.5" fill="#7fd4ff"/><circle class="tw" style="animation-delay:-.4s" cx="200" cy="214" r="5.5" fill="#ff5a5f"/><circle class="tw" style="animation-delay:-1s" cx="252" cy="222" r="5.5" fill="#ffd166"/>
 <circle class="tw" style="animation-delay:-1.6s" cx="116" cy="284" r="6" fill="#ffd166"/><circle class="tw" style="animation-delay:-.3s" cx="168" cy="276" r="6" fill="#ff5a5f"/><circle class="tw" style="animation-delay:-.9s" cx="232" cy="280" r="6" fill="#7fd4ff"/><circle class="tw" style="animation-delay:-1.2s" cx="286" cy="286" r="6" fill="#ff5a5f"/>
 <circle class="tw" style="animation-delay:-.6s" cx="98" cy="306" r="5" fill="#fff3b0"/><circle class="tw" style="animation-delay:-1.8s" cx="200" cy="304" r="5" fill="#ffd166"/><circle class="tw" style="animation-delay:-.2s" cx="304" cy="308" r="5" fill="#fff3b0"/>
</g>
<circle cx="140" cy="244" r="9" fill="#d8383a"/><circle cx="137" cy="241" r="2.5" fill="#fff" opacity=".7"/>
<circle cx="262" cy="248" r="9" fill="#f4c95d"/><circle cx="259" cy="245" r="2.5" fill="#fff" opacity=".7"/>
<circle cx="200" cy="250" r="9" fill="#5aa7e8"/><circle cx="197" cy="247" r="2.5" fill="#fff" opacity=".7"/>
<g><rect x="70" y="318" width="64" height="42" rx="3" fill="#d8383a"/><rect x="98" y="318" width="8" height="42" fill="#ffd166"/><rect x="70" y="334" width="64" height="8" fill="#ffd166"/><path d="M102 318 q-14 -16 -22 -6 q4 10 22 6 q18 4 22 -6 q-8 -10 -22 6z" fill="#ffd166"/></g>
<g><rect x="272" y="322" width="56" height="38" rx="3" fill="#3f7fb5"/><rect x="296" y="322" width="8" height="38" fill="#fff"/><rect x="272" y="336" width="56" height="7" fill="#fff"/><path d="M300 322 q-12 -14 -19 -5 q4 9 19 5 q15 4 19 -5 q-7 -9 -19 5z" fill="#fff"/></g>
</svg>`;

SCENES.newyear=`<svg viewBox="0 0 400 380" class="scene-svg" role="img" aria-label="跨年倒计时的钟">
<defs><radialGradient id="ng" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f2b84b" stop-opacity=".35"/><stop offset="1" stop-color="#f2b84b" stop-opacity="0"/></radialGradient></defs>
<circle cx="200" cy="190" r="190" fill="url(#ng)"/>
<circle cx="200" cy="190" r="128" fill="#151a3a" stroke="#f2b84b" stroke-width="6"/>
<circle cx="200" cy="190" r="116" fill="none" stroke="#f2b84b" stroke-opacity=".35" stroke-width="1.5"/>
<g stroke="#f2b84b" stroke-width="4" stroke-linecap="round">
 <line x1="200" y1="82" x2="200" y2="98"/><line x1="200" y1="282" x2="200" y2="298"/><line x1="92" y1="190" x2="108" y2="190"/><line x1="292" y1="190" x2="308" y2="190"/>
</g>
<g stroke="#f2b84b" stroke-opacity=".6" stroke-width="2.5" stroke-linecap="round">
 <line x1="200" y1="84" x2="200" y2="94" transform="rotate(30 200 190)"/><line x1="200" y1="84" x2="200" y2="94" transform="rotate(60 200 190)"/>
 <line x1="200" y1="84" x2="200" y2="94" transform="rotate(120 200 190)"/><line x1="200" y1="84" x2="200" y2="94" transform="rotate(150 200 190)"/>
 <line x1="200" y1="84" x2="200" y2="94" transform="rotate(210 200 190)"/><line x1="200" y1="84" x2="200" y2="94" transform="rotate(240 200 190)"/>
 <line x1="200" y1="84" x2="200" y2="94" transform="rotate(300 200 190)"/><line x1="200" y1="84" x2="200" y2="94" transform="rotate(330 200 190)"/>
</g>
<text x="200" y="152" text-anchor="middle" font-family="Noto Serif SC,serif" font-size="15" fill="#f2b84b" letter-spacing="4">{{NY}}</text>
<text x="200" y="244" text-anchor="middle" font-family="Noto Serif SC,serif" font-size="40" font-weight="700" fill="#fff4d6">{{YEAR}}</text>
<g stroke-linecap="round"><line x1="200" y1="190" x2="200" y2="124" stroke="#fff4d6" stroke-width="6" transform="rotate(-4 200 190)"/>
<line class="minute" x1="200" y1="190" x2="200" y2="104" stroke="#fff4d6" stroke-width="4"/></g>
<line class="second" x1="200" y1="210" x2="200" y2="96" stroke="#ff6b81" stroke-width="2" stroke-linecap="round"/>
<circle cx="200" cy="190" r="7" fill="#f2b84b"/>
<g class="flt"><rect x="46" y="70" width="10" height="5" fill="#ff6b81" transform="rotate(30 51 72)"/><rect x="340" y="110" width="10" height="5" fill="#7fd4ff" transform="rotate(-20 345 112)"/><circle cx="64" cy="270" r="4" fill="#ffd166"/><rect x="332" y="300" width="9" height="5" fill="#b48cff" transform="rotate(40 336 302)"/></g>
<g class="tw"><path d="M340 50 l4 11 11 4 -11 4 -4 11 -4 -11 -11 -4 11 -4z" fill="#ffd166"/></g>
<g class="tw" style="animation-delay:-1s"><path d="M60 150 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#7fd4ff"/></g>
<g class="tw" style="animation-delay:-.5s"><path d="M352 250 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#fff"/></g>
</svg>`;

SCENES.lunar=`<svg viewBox="0 0 400 380" class="scene-svg" role="img" aria-label="两盏红灯笼">
<defs>
 <radialGradient id="lg1" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#ff5a4d"/><stop offset="1" stop-color="#a61b1f"/></radialGradient>
 <radialGradient id="lglow"><stop offset="0" stop-color="#ff8a5c" stop-opacity=".45"/><stop offset="1" stop-color="#ff8a5c" stop-opacity="0"/></radialGradient>
</defs>
<rect x="20" y="30" width="360" height="8" rx="4" fill="#ffcf5c"/>
<g class="sway" style="transform-origin:120px 38px">
 <circle cx="120" cy="190" r="120" fill="url(#lglow)"/>
 <line x1="120" y1="38" x2="120" y2="96" stroke="#ffcf5c" stroke-width="3"/>
 <rect x="98" y="94" width="44" height="12" rx="3" fill="#ffcf5c"/>
 <ellipse cx="120" cy="170" rx="68" ry="68" fill="url(#lg1)"/>
 <path d="M120 102 C92 130 92 210 120 238 M120 102 C148 130 148 210 120 238 M120 102 C60 140 60 200 120 238 M120 102 C180 140 180 200 120 238" fill="none" stroke="#7f1216" stroke-opacity=".35" stroke-width="2"/>
 <rect x="98" y="234" width="44" height="12" rx="3" fill="#ffcf5c"/>
 <text x="120" y="190" text-anchor="middle" font-family="Noto Serif SC,serif" font-size="56" font-weight="700" fill="#ffe08a">福</text>
 <g stroke="#ffcf5c" stroke-width="3" stroke-linecap="round"><line x1="108" y1="246" x2="106" y2="296"/><line x1="120" y1="246" x2="120" y2="304"/><line x1="132" y1="246" x2="134" y2="296"/></g>
</g>
<g class="sway" style="transform-origin:290px 38px;animation-delay:-1.6s">
 <circle cx="290" cy="170" r="100" fill="url(#lglow)"/>
 <line x1="290" y1="38" x2="290" y2="76" stroke="#ffcf5c" stroke-width="3"/>
 <rect x="272" y="74" width="36" height="10" rx="3" fill="#ffcf5c"/>
 <ellipse cx="290" cy="146" rx="56" ry="56" fill="url(#lg1)"/>
 <path d="M290 84 C268 108 268 184 290 208 M290 84 C312 108 312 184 290 208 M290 84 C242 118 242 174 290 208 M290 84 C338 118 338 174 290 208" fill="none" stroke="#7f1216" stroke-opacity=".35" stroke-width="2"/>
 <rect x="272" y="204" width="36" height="10" rx="3" fill="#ffcf5c"/>
 <text x="290" y="164" text-anchor="middle" font-family="Noto Serif SC,serif" font-size="46" font-weight="700" fill="#ffe08a">春</text>
 <g stroke="#ffcf5c" stroke-width="3" stroke-linecap="round"><line x1="280" y1="214" x2="278" y2="256"/><line x1="290" y1="214" x2="290" y2="262"/><line x1="300" y1="214" x2="302" y2="256"/></g>
</g>
<g class="tw"><path d="M200 300 l4 11 11 4 -11 4 -4 11 -4 -11 -11 -4 11 -4z" fill="#ffcf5c"/></g>
<g class="tw" style="animation-delay:-1s"><path d="M50 320 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#ffe9a8"/></g>
<g class="tw" style="animation-delay:-.6s"><path d="M350 300 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#ffe9a8"/></g>
</svg>`;

SCENES.midautumn=`<svg viewBox="0 0 400 380" class="scene-svg" role="img" aria-label="圆月和月饼">
<defs>
 <radialGradient id="mg" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#ffe7a3" stop-opacity=".5"/><stop offset="1" stop-color="#ffe7a3" stop-opacity="0"/></radialGradient>
 <radialGradient id="mb" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#fff7d6"/><stop offset="1" stop-color="#f4d98c"/></radialGradient>
</defs>
<circle cx="200" cy="165" r="185" fill="url(#mg)" class="pulse" style="transform-origin:200px 165px"/>
<circle cx="200" cy="165" r="118" fill="url(#mb)"/>
<g fill="#d9b765" opacity=".45"><circle cx="160" cy="130" r="22"/><circle cx="236" cy="108" r="14"/><circle cx="246" cy="190" r="26"/><circle cx="170" cy="210" r="12"/></g>
<g fill="#8d7a3d" opacity=".5"><ellipse cx="190" cy="236" rx="24" ry="19"/><circle cx="212" cy="212" r="13"/><ellipse cx="222" cy="188" rx="5" ry="22" transform="rotate(12 222 188)"/><ellipse cx="208" cy="188" rx="5" ry="22" transform="rotate(-8 208 188)"/><circle cx="168" cy="240" r="6"/></g>
<g class="drift"><ellipse cx="90" cy="250" rx="60" ry="15" fill="#2a3d5f" opacity=".85"/><ellipse cx="130" cy="240" rx="40" ry="14" fill="#2a3d5f" opacity=".85"/><ellipse cx="60" cy="244" rx="28" ry="11" fill="#2a3d5f" opacity=".85"/></g>
<g class="drift" style="animation-delay:-9s;animation-duration:24s"><ellipse cx="320" cy="120" rx="54" ry="13" fill="#2a3d5f" opacity=".7"/><ellipse cx="352" cy="110" rx="32" ry="12" fill="#2a3d5f" opacity=".7"/></g>
<ellipse cx="200" cy="338" rx="150" ry="24" fill="#c9993a"/><ellipse cx="200" cy="330" rx="150" ry="22" fill="#f1c46a"/>
<g><circle cx="150" cy="322" r="32" fill="#c98642"/><circle cx="150" cy="322" r="24" fill="none" stroke="#f1c46a" stroke-width="2" stroke-dasharray="3 4"/><circle cx="150" cy="322" r="9" fill="#f1c46a" opacity=".8"/>
<circle cx="238" cy="320" r="32" fill="#b9733a"/><circle cx="238" cy="320" r="24" fill="none" stroke="#f1c46a" stroke-width="2" stroke-dasharray="3 4"/><circle cx="238" cy="320" r="9" fill="#f1c46a" opacity=".8"/>
<circle cx="194" cy="336" r="26" fill="#d4934d"/><circle cx="194" cy="336" r="18" fill="none" stroke="#f1c46a" stroke-width="2" stroke-dasharray="3 4"/></g>
<g class="tw"><path d="M60 60 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#fff"/></g>
<g class="tw" style="animation-delay:-1.2s"><path d="M345 55 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#fff"/></g>
<g class="tw" style="animation-delay:-.7s"><path d="M330 215 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2z" fill="#ffe7a3"/></g>
</svg>`;

SCENES.valentine=`<svg viewBox="0 0 400 380" class="scene-svg" role="img" aria-label="一颗跳动的爱心">
<defs>
 <linearGradient id="vh" x1=".2" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#ff7aa2"/><stop offset="1" stop-color="#d12a63"/></linearGradient>
</defs>
<g class="heartbeat" style="transform-origin:200px 200px">
 <path d="M200 316 C80 236 62 150 106 108 C144 74 190 94 200 134 C210 94 256 74 294 108 C338 150 320 236 200 316Z" fill="url(#vh)"/>
 <path d="M122 132 C134 112 160 108 176 120" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="10" stroke-linecap="round"/>
</g>
<g class="flt"><path d="M70 90 C54 78 50 62 62 56 C70 52 78 58 70 70 C78 58 86 52 94 56 C106 62 102 78 70 90Z" fill="#ff9db8"/></g>
<g class="flt" style="animation-delay:-2s"><path d="M338 80 C326 71 323 59 332 55 C338 52 344 56 338 65 C344 56 350 52 356 55 C365 59 362 71 338 80Z" fill="#ffb3c8"/></g>
<g class="flt" style="animation-delay:-4s"><path d="M340 290 C326 280 322 266 333 261 C340 258 347 263 340 274 C347 263 354 258 361 261 C372 266 368 280 340 290Z" fill="#ff7aa2"/></g>
<g class="flt" style="animation-delay:-1s"><path d="M60 290 C50 283 47 273 55 270 C60 268 65 271 60 279 C65 271 70 268 75 270 C83 273 80 283 60 290Z" fill="#ffb3c8"/></g>
<g class="tw"><path d="M300 150 l4 11 11 4 -11 4 -4 11 -4 -11 -11 -4 11 -4z" fill="#ffd166"/></g>
<g class="tw" style="animation-delay:-1.1s"><path d="M110 330 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" fill="#ffd166"/></g>
</svg>`;

SCENES.halloween=`<svg viewBox="0 0 400 380" class="scene-svg" role="img" aria-label="南瓜灯和蝙蝠">
<defs>
 <radialGradient id="hp" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#ffa63d"/><stop offset="1" stop-color="#d9630f"/></radialGradient>
 <radialGradient id="hm" cx=".5" cy=".5" r=".5"><stop offset=".5" stop-color="#ffe8b0" stop-opacity=".35"/><stop offset="1" stop-color="#ffe8b0" stop-opacity="0"/></radialGradient>
 <radialGradient id="hf"><stop offset="0" stop-color="#fff2a8"/><stop offset="1" stop-color="#ffb02e"/></radialGradient>
</defs>
<circle cx="290" cy="90" r="90" fill="url(#hm)"/><circle cx="290" cy="90" r="46" fill="#ffefc2"/>
<g class="bat" style="transform-origin:100px 80px"><path d="M100 80 q-16 -22 -40 -12 q10 4 12 14 q-10 -4 -20 4 q16 2 24 14 q10 -8 24 -2 q14 -6 24 2 q8 -12 24 -14 q-10 -8 -20 -4 q2 -10 12 -14 q-24 -10 -40 12z" fill="#0e0816"/></g>
<g class="bat" style="transform-origin:330px 190px;animation-delay:-.3s"><path d="M330 190 q-10 -14 -26 -8 q6 3 8 9 q-6 -3 -13 3 q10 1 16 9 q6 -5 15 -1 q9 -4 15 1 q6 -8 16 -9 q-7 -6 -13 -3 q2 -6 8 -9 q-16 -6 -26 8z" fill="#0e0816" transform="scale(.8)"/></g>
<ellipse cx="200" cy="354" rx="160" ry="16" fill="#000" opacity=".35"/>
<path d="M200 130 q-4 -34 22 -42" fill="none" stroke="#4d7a2c" stroke-width="12" stroke-linecap="round"/>
<g>
 <ellipse cx="130" cy="244" rx="70" ry="98" fill="#c1560c"/><ellipse cx="270" cy="244" rx="70" ry="98" fill="#c1560c"/>
 <ellipse cx="165" cy="244" rx="82" ry="108" fill="#e07311"/><ellipse cx="235" cy="244" rx="82" ry="108" fill="#e07311"/>
 <ellipse cx="200" cy="244" rx="86" ry="112" fill="url(#hp)"/>
</g>
<g class="flicker"><path d="M150 206 L186 214 L156 246Z" fill="url(#hf)"/><path d="M250 206 L214 214 L244 246Z" fill="url(#hf)"/><path d="M200 232 L210 252 L190 252Z" fill="url(#hf)"/>
<path d="M136 276 Q200 336 264 276 L252 272 L238 296 L222 280 L200 304 L178 280 L162 296 L148 272Z" fill="url(#hf)"/></g>
</svg>`;


SCENES.spring=`<svg viewBox="0 0 400 380" class="scene-svg" role="img" aria-label="盛开的樱花树">
<ellipse cx="200" cy="340" rx="150" ry="20" fill="#b7dd9a" opacity=".75"/>
<path d="M192 342 C188 290 198 250 186 196 L216 196 C210 250 222 292 216 342Z" fill="#7a5238"/>
<path d="M200 236 C172 222 152 204 132 174" stroke="#7a5238" stroke-width="10" fill="none" stroke-linecap="round"/>
<path d="M208 222 C234 206 258 190 276 164" stroke="#7a5238" stroke-width="10" fill="none" stroke-linecap="round"/>
<g class="sway" style="transform-origin:200px 210px"><circle cx="200" cy="128" r="80" fill="#f7a8bd"/><circle cx="132" cy="168" r="54" fill="#f48fab"/><circle cx="270" cy="162" r="58" fill="#f9bccb"/><circle cx="168" cy="96" r="46" fill="#ffcad7"/><circle cx="244" cy="92" r="42" fill="#f48fab"/><circle cx="205" cy="150" r="40" fill="#ffd3de"/></g>
<g fill="#ffb7c9"><ellipse class="flt" cx="90" cy="250" rx="8" ry="5"/><ellipse class="flt" style="animation-delay:-2s" cx="310" cy="270" rx="8" ry="5"/><ellipse class="flt" style="animation-delay:-4s" cx="250" cy="300" rx="7" ry="4"/><ellipse class="flt" style="animation-delay:-1s" cx="140" cy="300" rx="7" ry="4"/></g>
<circle cx="110" cy="332" r="6" fill="#ffd166"/><circle cx="292" cy="336" r="6" fill="#ff8fb3"/><circle cx="240" cy="328" r="5" fill="#fff"/>
</svg>`;

SCENES.summer=`<svg viewBox="0 0 400 380" class="scene-svg" role="img" aria-label="海边的阳伞与太阳">
<circle class="pulse" cx="305" cy="78" r="60" fill="#ffd54a" opacity=".3"/><circle cx="305" cy="78" r="40" fill="#ffd54a"/>
<path d="M0 262 Q50 244 100 262 T200 262 T300 262 T400 262 V380 H0Z" fill="#4cc9f0"/>
<path class="drift" d="M0 286 Q50 270 100 286 T200 286 T300 286 T400 286 V380 H0Z" fill="#2fa8dc" opacity=".8"/>
<ellipse cx="200" cy="322" rx="152" ry="26" fill="#f3d9a0"/>
<line x1="196" y1="330" x2="208" y2="172" stroke="#8a6a4a" stroke-width="6" stroke-linecap="round"/>
<path d="M104 190 Q205 82 306 190Z" fill="#ff6f4d"/><path d="M205 120 L176 190 L222 190Z" fill="#fff" opacity=".92"/><path d="M262 150 L252 190 L298 190Z" fill="#fff" opacity=".92"/>
<g class="flt"><circle cx="292" cy="306" r="20" fill="#fff"/><path d="M292 286 A20 20 0 0 1 312 306 L292 306Z" fill="#ff6f4d"/><path d="M292 326 A20 20 0 0 1 272 306 L292 306Z" fill="#4cc9f0"/></g>
<rect x="120" y="316" width="64" height="14" rx="3" fill="#ffd166"/><rect x="120" y="316" width="64" height="4" fill="#ff8fb3"/>
</svg>`;

SCENES.autumn=`<svg viewBox="0 0 400 380" class="scene-svg" role="img" aria-label="落叶的秋树">
<ellipse cx="200" cy="344" rx="152" ry="22" fill="#7a5a32"/>
<path d="M190 346 C186 296 196 256 184 204 L218 204 C212 256 224 298 218 346Z" fill="#6b4630"/>
<path d="M200 244 C170 228 150 210 128 178" stroke="#6b4630" stroke-width="11" fill="none" stroke-linecap="round"/>
<path d="M210 230 C238 214 262 196 282 170" stroke="#6b4630" stroke-width="11" fill="none" stroke-linecap="round"/>
<g class="sway" style="transform-origin:200px 220px"><circle cx="200" cy="124" r="82" fill="#e8892f"/><circle cx="128" cy="168" r="56" fill="#d2552b"/><circle cx="274" cy="164" r="58" fill="#f2c14e"/><circle cx="166" cy="92" r="46" fill="#f0a23a"/><circle cx="246" cy="90" r="44" fill="#c9451f"/><circle cx="206" cy="152" r="42" fill="#e8a33d"/></g>
<g><ellipse class="flt" cx="82" cy="240" rx="9" ry="5" fill="#d2552b"/><ellipse class="flt" style="animation-delay:-2s" cx="318" cy="262" rx="9" ry="5" fill="#f2c14e"/><ellipse class="flt" style="animation-delay:-3s" cx="262" cy="304" rx="8" ry="4" fill="#e8892f"/><ellipse class="flt" style="animation-delay:-1s" cx="132" cy="296" rx="8" ry="4" fill="#c98a2c"/></g>
<ellipse cx="150" cy="340" rx="30" ry="8" fill="#d2552b"/><ellipse cx="258" cy="342" rx="34" ry="9" fill="#e8a33d"/>
<g transform="translate(300 322)"><ellipse rx="22" ry="17" fill="#f08a2e"/><ellipse rx="9" ry="17" fill="#d97a1f"/><rect x="-2" y="-24" width="5" height="9" rx="2" fill="#5a6b2a"/></g>
</svg>`;

SCENES.winter=`<svg viewBox="0 0 400 380" class="scene-svg" role="img" aria-label="戴围巾的雪人">
<ellipse cx="200" cy="344" rx="156" ry="24" fill="#eaf4ff"/>
<g class="tw" fill="#fff"><circle cx="70" cy="80" r="3"/><circle cx="330" cy="60" r="3"/><circle cx="350" cy="190" r="2.5"/><circle cx="48" cy="220" r="2.5"/><circle cx="260" cy="40" r="2"/></g>
<g class="sway" style="transform-origin:200px 340px">
<circle cx="200" cy="274" r="68" fill="#fff" stroke="#d6e6f6" stroke-width="3"/><circle cx="200" cy="190" r="50" fill="#fff" stroke="#d6e6f6" stroke-width="3"/><circle cx="200" cy="124" r="36" fill="#fff" stroke="#d6e6f6" stroke-width="3"/>
<circle cx="189" cy="118" r="4" fill="#222"/><circle cx="211" cy="118" r="4" fill="#222"/><path d="M200 126 L226 132 L200 137Z" fill="#ff8a1f"/>
<circle cx="200" cy="170" r="4" fill="#222"/><circle cx="200" cy="192" r="4" fill="#222"/><circle cx="200" cy="214" r="4" fill="#222"/>
<path d="M164 152 Q200 172 236 152 L238 166 Q200 186 162 166Z" fill="#e24a46"/><rect x="214" y="160" width="16" height="42" rx="4" fill="#e24a46"/>
<path d="M166 100 Q200 62 234 100Z" fill="#3d7fd1"/><rect x="162" y="97" width="76" height="9" rx="4" fill="#2f65ad"/><circle cx="200" cy="64" r="8" fill="#fff"/>
<path d="M150 190 L112 164M250 190 L288 164" stroke="#6b4630" stroke-width="6" stroke-linecap="round"/>
</g>
<g><path class="flt" d="M70 300 l10 -30 l10 30z" fill="#1f5a45"/><path class="flt" style="animation-delay:-2s" d="M318 306 l10 -34 l10 34z" fill="#1f5a45"/></g>
</svg>`;

window.Themes={THEMES,ORDER,SCENES,autoTheme,nextFestival,countdownText,arrived,greeting,hello,themeSub,diffDays,parse};
})();
