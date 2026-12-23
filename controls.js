/* 我们自己的下拉框、日期框和时间框，代替系统自带的（苹果、Windows、手机各长各的样）。
   原来的 <select> / <input type=date|time> 还在页面里，只是看不见：值照样存在它们身上，
   所以别处的代码继续用 $('#x').value 读写就行，改动时也照样会收到 input 和 change。 */
(function(){
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls) e.className=cls;if(text!=null) e.textContent=text;if(tag==='button') e.type='button';return e;};
  const two=n=>String(n).padStart(2,'0'),iso=(y,m,d)=>y+'-'+two(m+1)+'-'+two(d);
  const today=()=>{const d=new Date();return iso(d.getFullYear(),d.getMonth(),d.getDate());};
  const parts=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)?[+v.slice(0,4),+v.slice(5,7)-1,+v.slice(8)]:null;
  const ICON={
    select:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9.5 6 6 6-6"/></svg>',
    date:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    time:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/></svg>'};
  let open=null; /* {box, btn} */

  function shut(focus){
    if(!open) return;const {box,btn}=open;open=null;
    btn.setAttribute('aria-expanded','false');box.remove();
    if(focus&&btn.isConnected) btn.focus({preventScroll:true});
  }
  function place(){
    if(!open) return;const {box,btn}=open,r=btn.getBoundingClientRect(),vh=window.visualViewport?visualViewport.height:innerHeight,gap=6;
    if(!r.width||r.bottom<0||r.top>vh){shut();return;}
    box.style.minWidth=box.classList.contains('pk-list')?r.width+'px':'';if(box.classList.contains('pk-cal')) box.style.width=r.width>=280&&r.width<=340?r.width+'px':'';box.style.maxHeight='';
    const need=box.offsetHeight,below=vh-r.bottom-gap-8,above=r.top-gap-8,up=need>below&&above>below;
    box.style.maxHeight=Math.max(160,up?above:below)+'px';
    const hh=Math.min(need,up?above:below);
    box.style.left=Math.max(8,Math.min(r.left,innerWidth-box.offsetWidth-8))+'px';
    box.style.top=Math.max(8,up?r.top-gap-hh:r.bottom+gap)+'px';
    box.classList.toggle('up',up);
  }
  function show(btn,box){
    shut();
    /* inside the open window, or it could not be clicked; as a popover it is not cut off by the window's edge */
    (btn.closest('dialog')||document.body).append(box);
    if(box.showPopover){box.popover='manual';box.showPopover();}
    open={btn,box};btn.setAttribute('aria-expanded','true');place();
    /* stay with the field while the window around it is still sliding in */
    let last=btn.getBoundingClientRect().top;(function follow(){if(!open||open.box!==box) return;const t=btn.getBoundingClientRect().top;if(t!==last){last=t;place();}requestAnimationFrame(follow);})();
  }
  addEventListener('resize',place);
  addEventListener('scroll',e=>{if(open&&!(e.target instanceof Node&&open.box.contains(e.target))) place();},true);
  addEventListener('pointerdown',e=>{if(open&&!open.box.contains(e.target)&&!open.btn.contains(e.target)) shut();},true);
  addEventListener('keydown',e=>{if(open&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();shut(true);}},true);
  addEventListener('close',()=>shut(),true); /* the window around it closed */

  /* watch a field so that code setting .value also redraws our button */
  function wrap(input,kind,draw,pop){
    const proto=input.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,own=Object.getOwnPropertyDescriptor(proto,'value');
    const btn=el('button','pk pk-'+kind),text=el('span','pk-t');btn.append(text);btn.insertAdjacentHTML('beforeend',ICON[kind]);
    btn.setAttribute('aria-haspopup',kind==='select'?'listbox':'dialog');btn.setAttribute('aria-expanded','false');btn.dataset.for=input.id;
    const name=input.getAttribute('aria-label')||((input.closest('label')||{}).firstChild||{}).textContent||'';
    const paint=()=>{const [t,empty]=draw();text.textContent=t;btn.classList.toggle('empty',!!empty);btn.setAttribute('aria-label',(name.trim()+'：'+t));};
    Object.defineProperty(input,'value',{configurable:true,get(){return own.get.call(this);},set(v){own.set.call(this,v);paint();}});
    input.classList.add('pk-native');input.tabIndex=-1;input.setAttribute('aria-hidden','true');
    input.before(btn); /* first in the label, so tapping the label text opens ours */
    input.addEventListener('change',paint);input.addEventListener('input',paint);
    const set=v=>{if(own.get.call(input)===v) return;own.set.call(input,v);paint();input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));};
    btn.addEventListener('click',e=>{e.preventDefault();if(open&&open.btn===btn) shut();else pop(btn,set);});
    btn.addEventListener('keydown',e=>{if((e.key==='ArrowDown'||e.key==='ArrowUp')&&!open){e.preventDefault();pop(btn,set);}});
    paint();return paint;
  }

  function select(sel){
    const paint=wrap(sel,'select',()=>{const o=sel.selectedOptions[0];return [o?o.textContent:'请选择',!o||o.value===''];},(btn,set)=>{
      const box=el('div','pk-pop pk-list');box.setAttribute('role','listbox');
      const rows=[...sel.options].map(o=>{
        const on=o.selected,b=el('button','pk-o'+(on?' on':'')+(/^＋/.test(o.textContent)?' plus':''));b.append(el('span','',o.textContent));
        b.setAttribute('role','option');b.setAttribute('aria-selected',String(on));b.onclick=()=>{shut(true);set(o.value);};return b;});
      box.append(...rows);
      box.onkeydown=e=>{
        const i=rows.indexOf(document.activeElement),to=e.key==='ArrowDown'?i+1:e.key==='ArrowUp'?i-1:e.key==='Home'?0:e.key==='End'?rows.length-1:null;
        if(to!==null){e.preventDefault();rows[(to+rows.length)%rows.length].focus();}else if(e.key==='Tab') shut();
      };
      show(btn,box);const cur=rows.find(r=>r.classList.contains('on'))||rows[0];if(cur){cur.focus({preventScroll:true});cur.scrollIntoView({block:'nearest'});}
    });
    new MutationObserver(paint).observe(sel,{childList:true});
  }

  function date(inp){
    const show8=v=>{const p=parts(v);if(!p) return '';const w=' 周'+'日一二三四五六'[new Date(p[0],p[1],p[2]).getDay()];
      return inp.dataset.short!=null?(p[0]!==new Date().getFullYear()?p[0]+'年':'')+(p[1]+1)+'月'+p[2]+'日'+w:p[0]+'年'+(p[1]+1)+'月'+p[2]+'日'+w;};
    wrap(inp,'date',()=>[show8(inp.value)||inp.dataset.empty||'选日期',!inp.value],(btn,set)=>{
      const box=el('div','pk-pop pk-cal');box.setAttribute('role','dialog');box.setAttribute('aria-label','选日期');
      const t=parts(today());let [y,m,d]=parts(inp.value)||t,months=false;
      const pick=v=>{shut(true);set(v);};
      const nav=(txt,label,fn)=>{const b=el('button','pk-nav',txt);b.setAttribute('aria-label',label);b.onclick=()=>{fn();draw();};return b;};
      const move=k=>{const n=new Date(y,m+k,1);y=n.getFullYear();m=n.getMonth();};
      function draw(focus){
        const head=el('div','pk-h'),title=el('button','pk-title',months?y+' 年':y+' 年 '+(m+1)+' 月');
        title.setAttribute('aria-label',months?'回到日历':'换年份和月份');title.onclick=()=>{months=!months;draw();};
        head.append(nav('‹',months?'上一年':'上个月',()=>months?y--:move(-1)),title,nav('›',months?'下一年':'下个月',()=>months?y++:move(1)));
        const grid=el('div',months?'pk-ms':'pk-ds'),cur=inp.value;
        if(months) for(let k=0;k<12;k++){const b=el('button',(k===m?'on ':'')+(y===t[0]&&k===t[1]?'today':''),(k+1)+' 月');b.onclick=()=>{m=k;months=false;draw();};grid.append(b);}
        else{
          for(const w of '日一二三四五六') grid.append(el('span','',w));
          for(let k=new Date(y,m,1).getDay();k>0;k--) grid.append(el('span'));
          const n=new Date(y,m+1,0).getDate();d=Math.min(d,n);
          for(let k=1;k<=n;k++){const v=iso(y,m,k),b=el('button',(v===cur?'on ':'')+(v===today()?'today':''),k);b.dataset.d=v;b.tabIndex=k===d?0:-1;b.setAttribute('aria-label',(m+1)+'月'+k+'日');if(v===cur) b.setAttribute('aria-current','date');b.onclick=()=>pick(v);grid.append(b);}
        }
        const foot=el('div','pk-f'),now=el('button','pk-link','今天');now.onclick=()=>pick(today());foot.append(now);
        if(inp.dataset.clear!=null&&inp.value){const c=el('button','pk-link',inp.dataset.clear||'清除');c.onclick=()=>pick('');foot.append(c);}
        box.replaceChildren(head,grid,foot);place();
        if(focus){const b=box.querySelector('[data-d="'+iso(y,m,d)+'"]');if(b) b.focus({preventScroll:true});}
      }
      box.onkeydown=e=>{
        const k={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
        if(e.key==='Tab'&&!e.shiftKey&&document.activeElement===box.querySelector('.pk-f').lastChild) shut(true);
        if(months||!(document.activeElement.dataset||{}).d) return;
        if(k){e.preventDefault();e.stopPropagation();const n=new Date(y,m,d+k);y=n.getFullYear();m=n.getMonth();d=n.getDate();draw(true);}
        else if(e.key==='PageUp'||e.key==='PageDown'){e.preventDefault();move(e.key==='PageUp'?-1:1);draw(true);}
      };
      draw();show(btn,box);const f=box.querySelector('.pk-ds [tabindex="0"]');if(f) f.focus({preventScroll:true});
    });
  }

  function time(inp){
    wrap(inp,'time',()=>[inp.value||'选时间',!inp.value],(btn,set)=>{
      const box=el('div','pk-pop pk-clock');box.setAttribute('role','dialog');box.setAttribute('aria-label','选时间');
      let [hh,mm]=/^\d\d:\d\d/.test(inp.value)?inp.value.split(':').map(Number):[12,0];
      const cols=el('div','pk-cols'),col=(n,label,get,put)=>{
        const c=el('div','pk-col');c.setAttribute('role','listbox');c.setAttribute('aria-label',label);
        for(let k=0;k<n;k++){const b=el('button',k===get()?'on':'',two(k));b.setAttribute('role','option');b.setAttribute('aria-selected',String(k===get()));
          b.onclick=()=>{put(k);[...c.children].forEach((x,i)=>{x.classList.toggle('on',i===k);x.setAttribute('aria-selected',String(i===k));});ok.textContent='用 '+two(hh)+':'+two(mm);};c.append(b);}
        c.onkeydown=e=>{const to={ArrowDown:1,ArrowUp:-1}[e.key];if(!to) return;e.preventDefault();const i=[...c.children].indexOf(document.activeElement);const b=c.children[(i+to+n)%n];b.focus();b.click();};
        return c;};
      const ok=el('button','pk-ok','用 '+two(hh)+':'+two(mm)),foot=el('div','pk-f');ok.onclick=()=>{shut(true);set(two(hh)+':'+two(mm));};
      const a=col(24,'小时',()=>hh,k=>{hh=k;}),b=col(60,'分钟',()=>mm,k=>{mm=k;});cols.append(a,el('i','',':'),b);
      if(inp.value){const c=el('button','pk-link',inp.dataset.clear||'清除');c.onclick=()=>{shut(true);set('');};foot.append(c);}
      foot.append(ok);box.append(cols,foot);show(btn,box);
      for(const c of [a,b]){const on=c.querySelector('.on');c.scrollTop=on.offsetTop-c.clientHeight/2+on.offsetHeight/2;}
      a.querySelector('.on').focus({preventScroll:true});
    });
  }

  window.Controls={select,date,time}; /* for fields made later, like the day of each photo */
  document.querySelectorAll('select').forEach(select);
  document.querySelectorAll('input[type=date]').forEach(date);
  document.querySelectorAll('input[type=time]').forEach(time);
})();
