/* Scene3D — real 3D hero scenes (Three.js r128). Falls back silently to the SVG scenes if THREE/WebGL is missing. */
(function(){
'use strict';
const API={ok:false,mount:function(){return false;},setAnimate:function(){}};
window.Scene3D=API;
const THREE=window.THREE;
if(!THREE) return;

let renderer=null,scene,camera,root,canvas,holder=null,failed=false;
let theme='',metaKey='',animate=true,visible=false,io=null,ro=null,raf=0,last=0,clock=0;
let lights=[],updaters=[],lookY=.3,dist=10.5;
const mouse={x:0,y:0},drag={on:false,x:0,vel:0,rot:0};

/* ---------- helpers ---------- */
const rnd=(a,b)=>a+Math.random()*(b-a);
const M=(c,o)=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:.55,metalness:.05},o||{}));
const B=(c,o)=>new THREE.MeshBasicMaterial(Object.assign({color:c},o||{}));
function mesh(geo,mat,x,y,z){const m=new THREE.Mesh(geo,mat);m.position.set(x||0,y||0,z||0);return m;}
function tex(w,h,draw){
  const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c);t.anisotropy=4;return t;
}
function glowTex(color){return tex(128,128,(g,w,h)=>{const r=g.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);r.addColorStop(0,color);r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,w,h);});}
const dotTex=()=>tex(32,32,(g,w,h)=>{const r=g.createRadialGradient(16,16,0,16,16,16);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.5,'rgba(255,255,255,.9)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,32,32);});
function glow(color,size,x,y,z,op){
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex(color),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:op==null?1:op}));
  s.scale.set(size,size,1);s.position.set(x||0,y||0,z||0);return s;
}
function addLight(l){scene.add(l);lights.push(l);return l;}
function setLights(sky,ground,hi,key,ki,kp){
  addLight(new THREE.HemisphereLight(sky,ground,hi));
  const d=addLight(new THREE.DirectionalLight(key,ki));d.position.set(kp[0],kp[1],kp[2]);
}
function pointCloud(n,box,size,color,map){
  const pos=new Float32Array(n*3);
  for(let i=0;i<n;i++){pos[i*3]=rnd(-box[0],box[0]);pos[i*3+1]=rnd(box[1],box[2]);pos[i*3+2]=rnd(-box[3],box[3]);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  const p=new THREE.Points(g,new THREE.PointsMaterial({size,color,map:map||dotTex(),transparent:true,depthWrite:false,sizeAttenuation:true}));
  return p;
}
function falling(p,box,speed,sway){
  const pos=p.geometry.attributes.position,n=pos.count,ph=new Float32Array(n);
  for(let i=0;i<n;i++) ph[i]=Math.random()*6.28;
  updaters.push((t,dt)=>{
    for(let i=0;i<n;i++){
      let y=pos.getY(i)-speed*dt*(.6+ph[i]%1);
      if(y<box[1]){y=box[2];}
      pos.setY(i,y);pos.setX(i,pos.getX(i)+Math.sin(t*.8+ph[i])*sway*dt);
    }
    pos.needsUpdate=true;
  });
}
function twinkle(p){
  updaters.push(t=>{p.material.opacity=.55+.45*Math.sin(t*2.1);});
}
function heartShape(){
  const pts=[];
  for(let i=0;i<=72;i++){const t=i/72*Math.PI*2;pts.push(new THREE.Vector2(16*Math.pow(Math.sin(t),3)/11,(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))/11));}
  const s=new THREE.Shape();
  s.moveTo(pts[0].x,pts[0].y);for(let i=1;i<pts.length;i++) s.lineTo(pts[i].x,pts[i].y);
  return s;
}
function starShape(or,ir){
  const s=new THREE.Shape();
  for(let i=0;i<10;i++){const a=i/10*Math.PI*2+Math.PI/2,r=i%2?ir:or;const x=Math.cos(a)*r,y=Math.sin(a)*r;i?s.lineTo(x,y):s.moveTo(x,y);}
  s.closePath();return s;
}
function gift(w,h,d,color,ribbon,x,y,z,ry){
  const g=new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(w,h,d),M(color,{roughness:.5})));
  const rm=M(ribbon,{roughness:.35,metalness:.25});
  g.add(mesh(new THREE.BoxGeometry(w+.02,h+.02,d*.16),rm));
  g.add(mesh(new THREE.BoxGeometry(w*.16,h+.02,d+.02),rm));
  const bow=new THREE.Group();
  [-1,1].forEach(s=>{const l=mesh(new THREE.TorusGeometry(w*.16,w*.045,8,16),rm);l.position.set(s*w*.15,0,0);l.rotation.y=Math.PI/2;l.rotation.x=s*.5;bow.add(l);});
  bow.position.y=h/2+w*.06;g.add(bow);
  g.position.set(x,y,z);g.rotation.y=ry||0;return g;
}

/* ---------- theme builders (each fills `g` and may push updaters) ---------- */
function buildChristmas(g){
  setLights(0xcfe3ff,0x1b3a2a,.8,0xfff0d0,1.05,[4,6,7]);
  g.add(mesh(new THREE.CylinderGeometry(3,3.25,.36,64),M(0xf1f6ff,{roughness:.9}),0,-2.4,0));
  g.add(mesh(new THREE.CylinderGeometry(.3,.38,.95,14),M(0x7a4b2a),0,-1.9,0));
  const tiers=[[1.95,1.5,-1.65,0x1d7a44],[1.6,1.45,-.8,0x1f8a4c],[1.25,1.35,.05,0x239857],[.9,1.25,.82,0x28a862]];
  const oc=[0xff4757,0xffd166,0x4dabf7,0xff7ab8,0xffffff];
  tiers.forEach(([r,h,by,col])=>{
    g.add(mesh(new THREE.ConeGeometry(r,h,10),M(col,{flatShading:true,roughness:.8}),0,by+h/2,0));
    g.add(mesh(new THREE.ConeGeometry(r*.46,h*.42,10),M(0xffffff,{flatShading:true,roughness:.9}),0,by+h-h*.21,0));
    for(let i=0;i<7;i++){
      const a=Math.random()*6.28,f=.1+Math.random()*.5,rr=r*(1-f)+.07,rad=rnd(.09,.15);
      g.add(mesh(new THREE.SphereGeometry(rad,16,12),M(oc[(Math.random()*oc.length)|0],{metalness:.75,roughness:.18}),Math.cos(a)*rr,by+f*h,Math.sin(a)*rr));
    }
  });
  // light garland
  const ga=B(0xffe08a,{transparent:true}),gb=B(0xff9f6b,{transparent:true});
  const ig=new THREE.SphereGeometry(.055,8,6),A=new THREE.InstancedMesh(ig,ga,40),Bm=new THREE.InstancedMesh(ig,gb,40),mt=new THREE.Matrix4();
  for(let i=0;i<80;i++){
    const t=i/80,y=-1.5+t*3.45,rr=Math.max(.12,2.0*(1-(y+1.65)/3.8))+.08,a=t*Math.PI*10;
    mt.setPosition(Math.cos(a)*rr,y,Math.sin(a)*rr);(i%2?Bm:A).setMatrixAt(i>>1,mt);
  }
  g.add(A,Bm);
  updaters.push(t=>{ga.opacity=.5+.5*Math.sin(t*3);gb.opacity=.5+.5*Math.sin(t*3+Math.PI);});
  // star
  const stg=new THREE.ExtrudeGeometry(starShape(.55,.24),{depth:.16,bevelEnabled:true,bevelThickness:.05,bevelSize:.05,bevelSegments:2});stg.center();
  const star=mesh(stg,M(0xffd24a,{emissive:0xffa400,emissiveIntensity:.9,metalness:.5,roughness:.3}),0,2.38,0);g.add(star);
  const sg=glow('rgba(255,214,102,.9)',2.6,0,2.38,0,.9);g.add(sg);
  const pl=new THREE.PointLight(0xffc766,1.3,8);pl.position.set(0,2.4,.8);g.add(pl);
  updaters.push(t=>{star.rotation.y=t*1.1;const s=2.6+.35*Math.sin(t*2.2);sg.scale.set(s,s,1);});
  g.add(gift(.95,.75,.95,0xe23b3b,0xffd166,-1.75,-2.0,1.4,.4),gift(.7,.6,.7,0x3d7fd1,0xf3f3f3,1.75,-2.05,1.3,-.5),gift(.55,.5,.55,0xb15ad6,0xffe08a,.6,-2.1,2.1,.2));
  const snow=pointCloud(280,[6,-3,5.5,4.5],.09,0xffffff);g.add(snow);falling(snow,[0,-3,5.5],.55,.35);
  lookY=.25;dist=10.8;
}

function buildNewYear(g,meta){
  setLights(0x7a86ff,0x1a1040,.65,0xffe3a0,1.05,[4,6,7]);
  const rim=addLight(new THREE.PointLight(0x6aa7ff,1.3,16));rim.position.set(-5,3,-3);
  const fl=addLight(new THREE.PointLight(0xffd9a0,1.6,14));fl.position.set(3,2,5);
  g.add(mesh(new THREE.CylinderGeometry(.025,.025,6,6),M(0xcfcfe0,{metalness:.6}),0,4.2,0));
  const ball=mesh(new THREE.IcosahedronGeometry(1.3,3),M(0xdfe7ff,{metalness:.4,roughness:.22,flatShading:true,emissive:0x2a3a78,emissiveIntensity:.7}),0,.55,0);g.add(ball);
  updaters.push((t,dt)=>{ball.rotation.y+=dt*.6;});
  const ring=new THREE.Group();ring.position.y=.55;ring.rotation.x=1.15;ring.rotation.z=.25;g.add(ring);
  ring.add(mesh(new THREE.TorusGeometry(2.35,.045,12,96),M(0xffd166,{emissive:0xb07a00,emissiveIntensity:.6,metalness:.6,roughness:.3})));
  const orb=[];for(let i=0;i<6;i++){const o=mesh(new THREE.OctahedronGeometry(.17),M(0xffe08a,{emissive:0xffa400,emissiveIntensity:.8,metalness:.5,roughness:.25}));ring.add(o);orb.push(o);}
  updaters.push(t=>{orb.forEach((o,i)=>{const a=t*.7+i/6*Math.PI*2;o.position.set(Math.cos(a)*2.35,Math.sin(a)*2.35,0);o.rotation.set(t,t*1.3,0);});});
  // year sprite
  const yt=tex(512,170,(c,w,h)=>{c.font='900 130px "Noto Serif SC",Georgia,serif';c.textAlign='center';c.textBaseline='middle';
    const gr=c.createLinearGradient(0,20,0,150);gr.addColorStop(0,'#fff1b8');gr.addColorStop(.5,'#ffd166');gr.addColorStop(1,'#d89a1c');c.fillStyle=gr;c.shadowColor='rgba(255,190,60,.7)';c.shadowBlur=26;c.fillText(String(meta.year||2027),w/2,h/2+6);});
  const ys=new THREE.Sprite(new THREE.SpriteMaterial({map:yt,transparent:true,depthWrite:false}));ys.scale.set(5.2,1.72,1);ys.position.set(0,-2.35,1.2);g.add(ys);
  updaters.push(t=>{ys.position.y=-2.35+Math.sin(t*1.4)*.08;});
  // fireworks
  const dt=dotTex(),origins=[[-3.1,2.3,-2.2,0xff6b8b],[3.1,1.7,-2.6,0x6bd6ff],[0,3.1,-3.4,0xffd166],[-3.6,-.6,-3,0xb48bff]];
  origins.forEach((o,k)=>{
    const n=70,pos=new Float32Array(n*3),vel=[];
    for(let i=0;i<n;i++){const u=Math.random()*2-1,a=Math.random()*6.28,s=Math.sqrt(1-u*u),sp=rnd(1.0,2.0);vel.push([s*Math.cos(a)*sp,u*sp,s*Math.sin(a)*sp]);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
    const mat=new THREE.PointsMaterial({size:.17,color:o[3],map:dt,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
    const pts=new THREE.Points(geo,mat);g.add(pts);
    const period=3.4,off=k*.9;
    updaters.push(t=>{
      const age=((t+off)%period),a=Math.min(age,2.4);
      for(let i=0;i<n;i++){const v=vel[i];pos[i*3]=o[0]+v[0]*a*(1-a*.12);pos[i*3+1]=o[1]+v[1]*a*(1-a*.12)-.35*a*a;pos[i*3+2]=o[2]+v[2]*a*(1-a*.12);}
      geo.attributes.position.needsUpdate=true;mat.opacity=age<.15?age/.15:Math.max(0,1-(age-.15)/2.25);
    });
  });
  // confetti
  const cols=[0xff6b8b,0xffd166,0x6bd6ff,0x8affc1,0xb48bff],cf=[];
  const cg=new THREE.PlaneGeometry(.13,.22);
  for(let i=0;i<46;i++){const m=mesh(cg,B(cols[i%5],{side:THREE.DoubleSide}),rnd(-4.2,4.2),rnd(-3,4.2),rnd(-2.5,2.5));m.userData={s:rnd(.35,.9),sp:rnd(1,3.5),ph:rnd(0,6)};g.add(m);cf.push(m);}
  updaters.push((t,dt2)=>{cf.forEach(m=>{m.position.y-=m.userData.s*dt2;m.position.x+=Math.sin(t+m.userData.ph)*.4*dt2;m.rotation.x+=m.userData.sp*dt2;m.rotation.z+=m.userData.sp*.6*dt2;if(m.position.y<-3.2)m.position.y=4.2;});});
  lookY=.3;dist=11.2;
}

function lanternTex(ch){
  return tex(256,256,(c,w,h)=>{c.clearRect(0,0,w,h);c.font='900 190px "Noto Serif SC","Ma Shan Zheng",serif';c.textAlign='center';c.textBaseline='middle';
    c.fillStyle='#ffd966';c.shadowColor='rgba(120,0,0,.5)';c.shadowBlur=6;c.fillText(ch,w/2,h/2+10);});
}
function buildLunar(g){
  setLights(0xffd9c2,0x3a0d0d,.6,0xffe0c0,.85,[3,5,7]);
  const gold=M(0xf2b632,{metalness:.7,roughness:.3,emissive:0x5a3a00,emissiveIntensity:.35});
  const bar=mesh(new THREE.CylinderGeometry(.08,.08,8,12),gold,0,3.1,0);bar.rotation.z=Math.PI/2;g.add(bar);
  [-4,4].forEach(x=>g.add(mesh(new THREE.SphereGeometry(.17,12,10),gold,x,3.1,0)));
  const defs=[[-2.5,1.9,.92,0,'春',0],[0,1.15,1.18,1.3,'福',0],[2.5,1.7,.92,2.4,'喜',0],[-1.25,3.0,.55,.7,'',-1.6],[1.35,3.3,.5,1.9,'',-1.9]];
  defs.forEach(([x,len,sc,ph,ch,z])=>{
    const pivot=new THREE.Group();pivot.position.set(x,3.1,z);g.add(pivot);
    pivot.add(mesh(new THREE.CylinderGeometry(.018,.018,len,6),B(0xb88a1f),0,-len/2,0));
    const L=new THREE.Group();L.position.y=-len-.85*sc;L.scale.setScalar(sc);pivot.add(L);
    const body=mesh(new THREE.SphereGeometry(1,32,22),M(0xd7261e,{emissive:0x8a0e08,emissiveIntensity:.75,roughness:.45}));body.scale.set(1,.82,1);L.add(body);
    for(let k=0;k<6;k++){const r=mesh(new THREE.TorusGeometry(1.004,.017,6,56),gold);r.scale.y=.82;r.rotation.y=k*Math.PI/6;L.add(r);}
    L.add(mesh(new THREE.CylinderGeometry(.42,.5,.24,20),gold,0,.86,0),mesh(new THREE.CylinderGeometry(.5,.42,.24,20),gold,0,-.86,0));
    L.add(mesh(new THREE.CylinderGeometry(.02,.02,.7,6),B(0xd7261e),0,-1.35,0));
    L.add(mesh(new THREE.ConeGeometry(.17,.75,10),M(0xd7261e,{emissive:0x6a0a05,emissiveIntensity:.5}),0,-1.7,0));
    L.add(mesh(new THREE.SphereGeometry(.09,10,8),gold,0,-1.3,0));
    if(ch){
      const t=lanternTex(ch);
      [Math.PI/2,Math.PI*1.5].forEach(p0=>{
        const patch=mesh(new THREE.SphereGeometry(1.012,24,16,p0-.62,1.24,Math.PI/2-.62,1.24),new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false}));
        patch.scale.set(1,.82,1);L.add(patch);
      });
    }
    const pl=new THREE.PointLight(0xff7a3d,1.1,7);pl.position.set(0,0,0);L.add(pl);
    updaters.push(t=>{pivot.rotation.z=Math.sin(t*1.1+ph)*.09;pivot.rotation.x=Math.cos(t*.9+ph)*.04;L.rotation.y=Math.sin(t*.5+ph)*.25;});
  });
  // gold coins
  const cg=new THREE.CylinderGeometry(.16,.16,.03,20),cm=M(0xffc83a,{metalness:.85,roughness:.22,emissive:0x6a4500,emissiveIntensity:.4}),coins=[];
  for(let i=0;i<14;i++){const c=mesh(cg,cm,rnd(-3.8,3.8),rnd(-3,3),rnd(-1.5,2.5));c.rotation.set(rnd(0,3),0,rnd(0,3));c.userData={s:rnd(.25,.6),sp:rnd(1.5,3.5)};g.add(c);coins.push(c);}
  updaters.push((t,dt)=>{coins.forEach(c=>{c.position.y-=c.userData.s*dt;c.rotation.x+=c.userData.sp*dt;if(c.position.y<-3.2)c.position.y=3.4;});});
  const sp=pointCloud(60,[4.5,-3,3.5,3],.12,0xffd98a);g.add(sp);twinkle(sp);
  lookY=.45;dist=11.4;
}

function moonTexture(){
  return tex(512,256,(c,w,h)=>{
    c.fillStyle='#f6e6b0';c.fillRect(0,0,w,h);
    for(let i=0;i<46;i++){const x=Math.random()*w,y=Math.random()*h,r=rnd(8,34);const gr=c.createRadialGradient(x,y,r*.1,x,y,r);gr.addColorStop(0,'rgba(196,164,98,.38)');gr.addColorStop(.75,'rgba(206,176,110,.18)');gr.addColorStop(1,'rgba(206,176,110,0)');c.fillStyle=gr;c.beginPath();c.arc(x,y,r,0,6.3);c.fill();}
    for(let i=0;i<80;i++){c.fillStyle='rgba(255,250,220,'+rnd(.05,.18)+')';c.beginPath();c.arc(Math.random()*w,Math.random()*h,rnd(2,9),0,6.3);c.fill();}
  });
}
function cakeTex(){
  return tex(256,256,(c,w,h)=>{
    c.fillStyle='#c27a35';c.fillRect(0,0,w,h);c.strokeStyle='#7a431a';c.lineWidth=5;c.lineCap='round';
    c.beginPath();c.arc(128,128,112,0,6.3);c.stroke();c.beginPath();c.arc(128,128,34,0,6.3);c.stroke();
    for(let i=0;i<8;i++){const a=i/8*Math.PI*2;c.save();c.translate(128,128);c.rotate(a);c.beginPath();c.ellipse(0,-72,16,36,0,0,6.3);c.stroke();c.restore();}
  });
}
function buildMidAutumn(g){
  setLights(0x9db4ff,0x1a2040,.55,0xfff0c8,.45,[0,3,8]);
  const mt=moonTexture();
  const moon=mesh(new THREE.SphereGeometry(1.75,48,32),new THREE.MeshStandardMaterial({map:mt,emissive:0xffe9a8,emissiveMap:mt,emissiveIntensity:.42,roughness:1}),0,1.0,-1.2);g.add(moon);
  updaters.push((t,dt)=>{moon.rotation.y+=dt*.05;});
  g.add(glow('rgba(255,230,150,.5)',6.2,0,1.0,-2.2,.9),glow('rgba(255,224,140,.2)',8.4,0,1.0,-2.6,.8));
  const ml=addLight(new THREE.PointLight(0xfff0c0,.9,14));ml.position.set(0,-.5,3.5);
  // clouds
  const cm=M(0xdfe6ff,{transparent:true,opacity:.82,roughness:1,emissive:0x2a3560,emissiveIntensity:.5}),clouds=[];
  [[-1.9,.1,.8,1],[2.0,2.0,-.4,.8],[-1.0,2.5,-2.2,1.1]].forEach(([x,y,z,s])=>{
    const c=new THREE.Group();[[0,0,.55],[.6,.1,.42],[-.6,.05,.4],[.25,.28,.4]].forEach(([a,b,r])=>c.add(mesh(new THREE.SphereGeometry(r,16,12),cm,a,b,0)));
    c.position.set(x,y,z);c.scale.setScalar(s);g.add(c);clouds.push(c);});
  updaters.push((t,dt)=>{clouds.forEach((c,i)=>{c.position.x+=dt*(.12+i*.05);if(c.position.x>3.2)c.position.x=-3.2;});});
  // plate + mooncakes
  const plate=new THREE.Group();plate.position.set(0,-2.1,1.3);g.add(plate);
  plate.add(mesh(new THREE.CylinderGeometry(2.4,2.1,.14,56),M(0xd9a441,{metalness:.7,roughness:.28})),mesh(new THREE.TorusGeometry(2.4,.05,10,64),M(0xf0c25a,{metalness:.75,roughness:.25}),0,.07,0));
  plate.children[1].rotation.x=Math.PI/2;
  const ct=cakeTex();
  [[-1.0,.3],[1.0,.3],[0,-.95]].forEach(([x,z],i)=>{
    const c=new THREE.Group();c.position.set(x,.3,z);
    c.add(mesh(new THREE.CylinderGeometry(.64,.68,.36,32),M(0xb8742f,{roughness:.6})));
    const rim=mesh(new THREE.TorusGeometry(.64,.07,10,40),M(0xa8631f,{roughness:.6}),0,.18,0);rim.rotation.x=Math.PI/2;c.add(rim);
    const top=mesh(new THREE.CircleGeometry(.6,32),new THREE.MeshStandardMaterial({map:ct,roughness:.6}),0,.185,0);top.rotation.x=-Math.PI/2;top.rotation.z=i;c.add(top);
    plate.add(c);
  });
  // lanterns
  const lants=[];
  [[-2.7,.8,.6],[2.7,-.1,.9],[2.2,2.6,-.3]].forEach(([x,y,z],i)=>{
    const l=new THREE.Group();l.position.set(x,y,z);
    const b=mesh(new THREE.SphereGeometry(.34,18,14),M(0xff9a3d,{emissive:0xff7a1a,emissiveIntensity:.95,roughness:.5}));b.scale.y=1.2;l.add(b);
    l.add(glow('rgba(255,170,70,.9)',1.8,0,0,0,.8),mesh(new THREE.CylinderGeometry(.14,.14,.08,12),M(0xb8742f),0,.45,0));
    g.add(l);lants.push([l,i]);});
  updaters.push(t=>{lants.forEach(([l,i])=>{l.position.y+=Math.sin(t*1.2+i*2)*.0035;l.rotation.z=Math.sin(t+i)*.12;});});
  const st=pointCloud(70,[6,-3,5,2],.07,0xffffff);st.position.z=-5;g.add(st);twinkle(st);
  const pet=pointCloud(60,[4.5,-3,4.5,3],.1,0xffd36b);g.add(pet);falling(pet,[0,-3,4.5],.3,.25);
  lookY=.1;dist=11.4;
}

function buildValentine(g){
  setLights(0xffe0ec,0x7a2a4a,.85,0xffffff,1.1,[3,5,7]);
  const pl=addLight(new THREE.PointLight(0xff7aa8,1.1,14));pl.position.set(-4,-1,3);
  const geo=new THREE.ExtrudeGeometry(heartShape(),{depth:.8,bevelEnabled:true,bevelThickness:.3,bevelSize:.26,bevelSegments:10,steps:1,curveSegments:12});geo.center();
  const mat=new THREE.MeshPhysicalMaterial({color:0xff2d6f,roughness:.2,metalness:.05,clearcoat:1,clearcoatRoughness:.08,emissive:0x35001a,emissiveIntensity:.6});
  const heart=mesh(geo,mat,0,.2,0);heart.scale.setScalar(1.15);g.add(heart);
  updaters.push(t=>{const b=Math.pow(Math.max(0,Math.sin(t*4)),4);heart.scale.setScalar(1.15*(1+.075*b));heart.rotation.z=Math.sin(t*.8)*.04;});
  const disc=mesh(new THREE.CircleGeometry(3.2,48),new THREE.MeshBasicMaterial({map:glowTex('rgba(255,90,140,.55)'),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}),0,-2.5,0);disc.rotation.x=-Math.PI/2;g.add(disc);
  const sm=new THREE.ExtrudeGeometry(heartShape(),{depth:.45,bevelEnabled:true,bevelThickness:.2,bevelSize:.16,bevelSegments:4,curveSegments:8});sm.center();
  const cols=[0xff8fb3,0xffb3c9,0xff5c93,0xffd0dc,0xe84a85],mini=[];
  for(let i=0;i<16;i++){
    const m=mesh(sm,M(cols[i%5],{roughness:.35,metalness:.1}),0,0,0);m.scale.setScalar(rnd(.1,.19));
    m.userData={x:rnd(-3.0,3.0),z:rnd(-2.2,2.2),y:rnd(-3.2,4),s:rnd(.28,.6),ph:rnd(0,6),sp:rnd(.6,1.6)};
    if(Math.abs(m.userData.x)<1.9&&m.userData.z>-1) m.userData.x=Math.sign(m.userData.x||1)*(2.0+Math.random()*.9);
    g.add(m);mini.push(m);
  }
  updaters.push((t,dt)=>{mini.forEach(m=>{const u=m.userData;u.y+=u.s*dt;if(u.y>4.2)u.y=-3.4;m.position.set(u.x+Math.sin(t*.8+u.ph)*.35,u.y,u.z);m.rotation.y+=u.sp*dt;m.rotation.z=Math.sin(t+u.ph)*.25;});});
  const sp=pointCloud(50,[4.5,-3,3.5,3],.13,0xffffff);g.add(sp);twinkle(sp);
  lookY=.25;dist=10.8;
}

function buildHalloween(g){
  setLights(0x7f6bd1,0x1a0a2a,.55,0xb9a8ff,.6,[-4,5,5]);
  const inner=addLight(new THREE.PointLight(0xff7a1a,2.4,8));inner.position.set(0,-.4,.6);
  const moon=mesh(new THREE.SphereGeometry(1.5,32,24),B(0xfff1c2),2.3,2.1,-4);moon.scale.setScalar(.8);g.add(moon,glow('rgba(255,236,170,.55)',5.4,2.3,2.1,-4.2,.8));
  g.add(mesh(new THREE.CylinderGeometry(3.4,3.7,.3,56),M(0x1d1233,{roughness:.9}),0,-2.15,0));
  const P=new THREE.Group();P.position.y=-.55;g.add(P);
  const pm=M(0xff7a1a,{roughness:.5,emissive:0x5a1d00,emissiveIntensity:.7});
  for(let i=0;i<6;i++){const r=mesh(new THREE.SphereGeometry(1.38,28,20),pm);r.scale.set(.6,.88,1);r.rotation.y=i*Math.PI/6;P.add(r);}
  const stem=mesh(new THREE.CylinderGeometry(.13,.24,.6,8),M(0x5a6b2a,{roughness:.8}),.05,1.3,0);stem.rotation.z=.25;P.add(stem);
  const vine=mesh(new THREE.TorusGeometry(.32,.04,6,18,Math.PI*1.5),M(0x4f8a2a),.45,1.45,0);vine.rotation.z=.4;P.add(vine);
  const fm=B(0xffe066,{side:THREE.DoubleSide});
  function face(shape){const gf=new THREE.ShapeGeometry(shape,6);const p=gf.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i);p.setZ(i,Math.sqrt(Math.max(.25,1.37*1.37-x*x*1.5-y*y*.55))+.02);}gf.computeVertexNormals();return mesh(gf,fm);}
  const tri=(cx,cy,s,flip)=>{const sh=new THREE.Shape();sh.moveTo(cx-s,cy-flip*s*.8);sh.lineTo(cx+s,cy-flip*s*.8);sh.lineTo(cx,cy+flip*s*.9);sh.closePath();return sh;};
  P.add(face(tri(-.62,.42,.27,1)),face(tri(.62,.42,.27,1)),face(tri(0,.0,.15,-1)));
  const ms=new THREE.Shape(),pts=[[-.8,-.42],[-.58,-.24],[-.38,-.5],[-.18,-.26],[0,-.52],[.18,-.26],[.38,-.5],[.58,-.24],[.8,-.42],[.66,-.78],[.4,-.64],[.2,-.9],[0,-.7],[-.2,-.9],[-.4,-.64],[-.66,-.78]];
  ms.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++) ms.lineTo(pts[i][0],pts[i][1]);ms.closePath();P.add(face(ms));
  g.add(glow('rgba(255,140,40,.6)',6.2,0,-.5,-.8,.65));
  updaters.push((t,dt)=>{P.scale.y=1+Math.sin(t*1.5)*.012;inner.intensity=2.3+Math.sin(t*13)*.25+Math.sin(t*5.3)*.3;});
  // bats
  const wm=B(0x0d0618,{side:THREE.DoubleSide}),ws=new THREE.Shape();
  ws.moveTo(0,0);ws.lineTo(.35,.28);ws.lineTo(.62,.1);ws.lineTo(.8,.2);ws.lineTo(.95,-.05);ws.lineTo(.7,-.12);ws.lineTo(.45,-.22);ws.lineTo(.2,-.12);ws.closePath();
  const wg=new THREE.ShapeGeometry(ws),bats=[];
  for(let i=0;i<5;i++){
    const b=new THREE.Group();b.add(mesh(new THREE.SphereGeometry(.13,10,8),wm));
    const l=mesh(wg,wm),r=mesh(wg,wm);r.scale.x=-1;b.add(l,r);b.scale.setScalar(rnd(.6,1.05));
    b.userData={a:rnd(0,6.28),sp:rnd(.35,.65)*(i%2?1:-1),rad:rnd(2.6,3.4),y:rnd(1.2,3.6),l,r,ph:rnd(0,6)};g.add(b);bats.push(b);
  }
  updaters.push(t=>{bats.forEach(b=>{const u=b.userData,a=u.a+t*u.sp;b.position.set(Math.cos(a)*u.rad,u.y+Math.sin(t*2+u.ph)*.25,Math.sin(a)*u.rad*.55-1);b.rotation.y=-a+(u.sp>0?0:Math.PI);const f=Math.sin(t*14+u.ph)*.7;u.l.rotation.z=f;u.r.rotation.z=-f;});});
  const st=pointCloud(60,[6,-2,5,2],.07,0xffffff);st.position.z=-6;g.add(st);twinkle(st);
  lookY=.2;dist=10.2;
}

function buildDay(g,meta){
  setLights(0xfff6ea,0xc9a98a,.95,0xffffff,.8,[3,5,7]);
  const grads=[['#ffcf9f','#ff8d6b','#c8553d'],['#bfe3ff','#6fb2e6','#4a6a8a'],['#d9f0c8','#8fc79a','#5b7f6a']];
  const cards=[[-1.55,.45,-.3,.2,.32,0],[1.55,-.1,-.7,-.16,-.3,1],[.05,-.2,.9,.03,0,2]],grp=[];
  cards.forEach(([x,y,z,rz,ry,gi])=>{
    const c=new THREE.Group();c.position.set(x,y,z);c.rotation.set(0,ry,rz);
    c.add(mesh(new THREE.BoxGeometry(2.2,2.6,.07),M(0xfffbf2,{roughness:.8})));
    const gt=tex(256,256,(q,w,h)=>{const gr=q.createLinearGradient(0,0,0,h);gr.addColorStop(0,grads[gi][0]);gr.addColorStop(.6,grads[gi][1]);gr.addColorStop(1,grads[gi][2]);q.fillStyle=gr;q.fillRect(0,0,w,h);q.fillStyle='rgba(255,255,255,.85)';q.beginPath();q.arc(w*.62,h*.34,34,0,6.3);q.fill();q.fillStyle='rgba(0,0,0,.18)';q.beginPath();q.moveTo(0,h);q.lineTo(w*.35,h*.55);q.lineTo(w*.7,h);q.fill();});
    const pm=new THREE.MeshBasicMaterial({map:gt});
    const ph=mesh(new THREE.PlaneGeometry(1.9,1.9),pm,0,.22,.04);c.add(ph);
    const tp=mesh(new THREE.PlaneGeometry(.95,.3),B([0xf4a3b3,0xa9d4f5,0xffe27a][gi],{transparent:true,opacity:.88}),0,1.32,.05);tp.rotation.z=(gi-1)*.18;c.add(tp);
    g.add(c);grp.push({c,pm,y:y,ph:gi*2.1});
  });
  (meta.photos||[]).slice(0,3).forEach((url,i)=>{
    if(!grp[i]) return;
    new THREE.TextureLoader().load(url,t=>{
      const im=t.image,asp=(im&&im.width&&im.height)?im.width/im.height:1;
      if(asp>1){t.repeat.set(1/asp,1);t.offset.set((1-1/asp)/2,0);}else{t.repeat.set(1,asp);t.offset.set(0,(1-asp)/2);}
      grp[i].pm.map=t;grp[i].pm.needsUpdate=true;
    },undefined,()=>{});
  });
  updaters.push(t=>{grp.forEach((o,i)=>{o.c.position.y=o.y+Math.sin(t*.9+o.ph)*.12;o.c.rotation.x=Math.sin(t*.7+o.ph)*.05;});});
  const deco=[[new THREE.TorusGeometry(.35,.12,16,28),0xff9db8,-2.7,2.1,.6],[new THREE.OctahedronGeometry(.34),0xffd166,2.7,2.3,-.2],[new THREE.SphereGeometry(.3,20,16),0x8fd4a6,2.8,-1.8,.8],[new THREE.IcosahedronGeometry(.32),0x9fc8ff,-2.8,-1.9,.3],[new THREE.TorusGeometry(.26,.09,12,22),0xd9a8f0,0,2.9,-.6],[new THREE.SphereGeometry(.2,16,12),0xffb28a,-.1,-2.7,1.6]],dm=[];
  deco.forEach(([ge,c,x,y,z],i)=>{const m=mesh(ge,M(c,{roughness:.35,metalness:.1}),x,y,z);m.userData={y,ph:i*1.3};g.add(m);dm.push(m);});
  updaters.push(t=>{dm.forEach((m,i)=>{m.position.y=m.userData.y+Math.sin(t*1.1+m.userData.ph)*.2;m.rotation.x=t*.5+i;m.rotation.y=t*.7;});});
  const sp=pointCloud(50,[4.5,-3,3.5,3],.1,0xffffff);g.add(sp);twinkle(sp);
  lookY=.2;dist=10.6;
}


/* ---------- seasons ---------- */
function butterfly(color,rad,ph){
  const b=new THREE.Group(),wg=new THREE.PlaneGeometry(.42,.32);wg.translate(.21,0,0);
  const wm=B(color,{side:THREE.DoubleSide}),l=mesh(wg,wm),r=mesh(wg,wm);r.scale.x=-1;
  b.add(mesh(new THREE.CylinderGeometry(.025,.025,.3,6),B(0x333333)),l,r);
  b.children[0].rotation.x=Math.PI/2;b.userData={l,r,rad,ph};return b;
}
function buildSpring(g){
  setLights(0xfff3f6,0x9ccf8a,.95,0xffffff,.9,[4,6,7]);
  g.add(mesh(new THREE.CylinderGeometry(3.1,3.3,.4,64),M(0x9fd48a,{roughness:.95}),0,-2.4,0));
  const fc=[0xff8fb3,0xffd166,0xffffff,0xb48bff];
  for(let i=0;i<28;i++){
    const a=Math.random()*6.28,r=1.1+Math.random()*1.8,f=new THREE.Group();f.position.set(Math.cos(a)*r,-2.2,Math.sin(a)*r);
    f.add(mesh(new THREE.CylinderGeometry(.015,.015,.28,5),M(0x4f9a4a),0,.14,0),mesh(new THREE.SphereGeometry(.09,10,8),M(fc[i%4],{roughness:.5}),0,.3,0));g.add(f);
  }
  const bark=M(0x6b4630,{roughness:.9});
  g.add(mesh(new THREE.CylinderGeometry(.22,.36,1.9,10),bark,0,-1.25,0));
  const b1=mesh(new THREE.CylinderGeometry(.12,.2,1.5,8),bark,-.45,0,0);b1.rotation.z=.55;
  const b2=mesh(new THREE.CylinderGeometry(.1,.18,1.4,8),bark,.5,.15,0);b2.rotation.z=-.6;
  g.add(b1,b2,mesh(new THREE.CylinderGeometry(.1,.16,1.3,8),bark,0,.35,0));
  const cm=[0xf9b7c9,0xf48fb1,0xffd0dc,0xf7a8bd];
  [[0,1.7,0,1.25],[-1.3,1.0,.2,1.0],[1.35,1.05,-.1,1.0],[-.6,2.4,-.3,.85],[.7,2.35,.2,.8],[0,.9,.9,.9],[-.1,1.2,-.9,.9]].forEach(([x,y,z,r],i)=>
    g.add(mesh(new THREE.IcosahedronGeometry(r,1),M(cm[i%4],{flatShading:true,roughness:.8}),x,y,z)));
  g.add(glow('rgba(255,236,170,.65)',5,2.2,2.6,-2,.8));
  const pet=pointCloud(130,[3.5,-2.4,4.4,3],.15,0xffc2d4);g.add(pet);falling(pet,[0,-2.4,4.4],.45,.5);
  const bf=[butterfly(0xffd166,2.5,0),butterfly(0xb48bff,2.1,2.4)];bf.forEach(b=>g.add(b));
  updaters.push(t=>{bf.forEach(b=>{const u=b.userData,a=t*.7+u.ph;b.position.set(Math.cos(a)*u.rad,.4+Math.sin(a*2)*.7,Math.sin(a)*1.8);b.rotation.y=-a+Math.PI;const f=Math.sin(t*12+u.ph)*.8;u.l.rotation.z=f;u.r.rotation.z=-f;});});
  lookY=.0;dist=12.2;
}

function stripeTex(c1,c2,n){
  return tex(256,64,(c,w,h)=>{const sw=w/n;for(let i=0;i<n;i++){c.fillStyle=i%2?c2:c1;c.fillRect(i*sw,0,sw+1,h);}});
}
function buildSummer(g){
  setLights(0xcfeaff,0xf5deb3,.9,0xffffff,1.0,[4,7,6]);
  g.add(mesh(new THREE.CylinderGeometry(3.4,3.4,.3,64),M(0x35b6e8,{roughness:.25,metalness:.1,emissive:0x0a4a7a,emissiveIntensity:.4}),0,-2.5,0));
  const rings=[];
  for(let i=0;i<3;i++){const r=mesh(new THREE.TorusGeometry(1,.025,6,72),B(0xffffff,{transparent:true}),0,-2.33,0);r.rotation.x=Math.PI/2;g.add(r);rings.push(r);}
  updaters.push(t=>{rings.forEach((r,i)=>{const k=((t*.35+i/3)%1);const s=1.8+k*1.4;r.scale.set(s,s,1);r.material.opacity=.7*(1-k);});});
  g.add(mesh(new THREE.CylinderGeometry(1.95,2.25,.42,48),M(0xf3d9a0,{roughness:1}),0,-2.2,0));
  // palm
  const trunk=M(0x8a6a4a,{roughness:.9});let px=-.8,py=-2.0;
  for(let i=0;i<8;i++){const ang=.1+.06*i;const m=mesh(new THREE.CylinderGeometry(.1-.006*i,.12-.006*i,.5,8),trunk,px+Math.sin(ang)*.25,py+Math.cos(ang)*.25,0);m.rotation.z=-ang;g.add(m);px+=Math.sin(ang)*.5;py+=Math.cos(ang)*.5;}
  const crown=new THREE.Group();crown.position.set(px,py,0);g.add(crown);
  const lg=new THREE.ConeGeometry(.2,1.9,6);lg.translate(0,.95,0);
  for(let k=0;k<8;k++){const gr=new THREE.Group();gr.rotation.y=k*Math.PI/4;const lf=mesh(lg,M(k%2?0x2fa35a:0x3dbb6a,{flatShading:true}));lf.scale.z=.22;lf.rotation.z=-1.2;gr.add(lf);crown.add(gr);}
  [[.14,-.12,.1],[-.12,-.14,.08],[.02,-.16,-.14]].forEach(([x,y,z])=>crown.add(mesh(new THREE.SphereGeometry(.14,10,8),M(0x6b4a2a),x,y,z)));
  updaters.push(t=>{crown.rotation.z=Math.sin(t*1.2)*.03;crown.rotation.y=Math.sin(t*.7)*.12;});
  // umbrella
  const um=new THREE.Group();um.position.set(1.0,-2.0,.2);um.rotation.z=.16;g.add(um);
  um.add(mesh(new THREE.CylinderGeometry(.04,.04,1.9,8),M(0xf0f0f0),0,.95,0));
  const st=stripeTex('#ff6f4d','#ffffff',8),cn=mesh(new THREE.ConeGeometry(1.15,.55,16,1,true),new THREE.MeshStandardMaterial({map:st,side:THREE.DoubleSide,roughness:.7}),0,1.85,0);um.add(cn);
  // towel + ball
  g.add(mesh(new THREE.BoxGeometry(.9,.05,1.3),new THREE.MeshStandardMaterial({map:stripeTex('#ffd166','#ff8fb3',6),roughness:.9}),-.3,-1.97,1.0));
  const ball=mesh(new THREE.SphereGeometry(.32,20,16),new THREE.MeshStandardMaterial({map:stripeTex('#ff6f4d','#4cc9f0',8),roughness:.5}),1.5,-1.6,1.0);g.add(ball);
  updaters.push(t=>{const k=Math.abs(Math.sin(t*2.2));ball.position.y=-1.75+k*.9;ball.rotation.z=t*2;});
  // sun
  const sun=new THREE.Group();sun.position.set(2.1,2.5,-3);g.add(sun);
  sun.add(mesh(new THREE.SphereGeometry(.7,24,18),B(0xffd54a)));
  const rg=new THREE.Group();sun.add(rg);for(let k=0;k<12;k++){const a=k/12*Math.PI*2;const r=mesh(new THREE.BoxGeometry(.1,.55,.05),B(0xffc933),Math.cos(a)*1.25,Math.sin(a)*1.25,0);r.rotation.z=a-Math.PI/2;rg.add(r);}
  sun.add(glow('rgba(255,224,120,.7)',5,0,0,-.2,.9));
  updaters.push((t,dt)=>{rg.rotation.z+=dt*.25;});
  // clouds
  const cm=M(0xffffff,{roughness:1,emissive:0x8aa6c0,emissiveIntensity:.35}),cl=[];
  [[-2.1,2.4,-1.4,1],[.4,3.0,-2.4,.8]].forEach(([x,y,z,sc])=>{const c=new THREE.Group();[[0,0,.5],[.55,.08,.4],[-.55,.04,.38]].forEach(([a,b,r])=>c.add(mesh(new THREE.SphereGeometry(r,14,10),cm,a,b,0)));c.position.set(x,y,z);c.scale.setScalar(sc);g.add(c);cl.push(c);});
  updaters.push((t,dt)=>{cl.forEach((c,i)=>{c.position.x+=dt*(.1+i*.04);if(c.position.x>3)c.position.x=-3;});});
  const sp=pointCloud(40,[3,-2.4,-2.1,2.5],.1,0xffffff);g.add(sp);twinkle(sp);
  lookY=0;dist=12.2;
}

function leafGeo(){
  const sh=new THREE.Shape();sh.moveTo(0,.5);sh.quadraticCurveTo(.42,.1,0,-.5);sh.quadraticCurveTo(-.42,.1,0,.5);
  const gg=new THREE.ShapeGeometry(sh);gg.scale(.4,.4,.4);return gg;
}
function miniPumpkin(sc,x,y,z){
  const p=new THREE.Group(),pm=M(0xf08a2e,{roughness:.55,emissive:0x3a1400,emissiveIntensity:.4});
  for(let i=0;i<6;i++){const r=mesh(new THREE.SphereGeometry(.42,16,12),pm);r.scale.set(.6,.88,1);r.rotation.y=i*Math.PI/6;p.add(r);}
  const st=mesh(new THREE.CylinderGeometry(.04,.07,.2,6),M(0x5a6b2a),0,.4,0);st.rotation.z=.25;p.add(st);
  p.position.set(x,y,z);p.scale.setScalar(sc);return p;
}
function buildAutumn(g){
  setLights(0xffe3c0,0x5a3a20,.8,0xffd9a0,1.0,[4,6,7]);
  g.add(mesh(new THREE.CylinderGeometry(3.1,3.3,.4,64),M(0x7a5a32,{roughness:1}),0,-2.4,0));
  const bark=M(0x5e3d26,{roughness:.9});
  g.add(mesh(new THREE.CylinderGeometry(.3,.46,2.3,10),bark,0,-1.15,0));
  const b1=mesh(new THREE.CylinderGeometry(.14,.24,1.6,8),bark,-.55,.2,0);b1.rotation.z=.6;
  const b2=mesh(new THREE.CylinderGeometry(.12,.22,1.5,8),bark,.6,.3,0);b2.rotation.z=-.62;
  g.add(b1,b2);
  const cm=[0xe8892f,0xd2552b,0xf2c14e,0xc9451f,0xe8a33d];
  [[0,1.8,0,1.35],[-1.4,1.1,.2,1.05],[1.45,1.15,-.1,1.1],[-.7,2.5,-.3,.9],[.8,2.45,.2,.85],[0,1.0,.95,.95],[-.1,1.3,-.95,.95]].forEach(([x,y,z,r],i)=>
    g.add(mesh(new THREE.IcosahedronGeometry(r,1),M(cm[i%5],{flatShading:true,roughness:.85}),x,y,z)));
  const lg=leafGeo(),pm=[0xd2552b,0xe8892f,0xf2c14e,0xb5452a,0xc98a2c];
  for(let i=0;i<46;i++){const a=Math.random()*6.28,r=Math.sqrt(Math.random())*2.6,m=mesh(lg,B(pm[i%5],{side:THREE.DoubleSide}),Math.cos(a)*r,-2.17+Math.random()*.05,Math.sin(a)*r);m.rotation.x=-Math.PI/2;m.rotation.z=Math.random()*6.28;m.scale.setScalar(rnd(.9,1.5));g.add(m);}
  g.add(miniPumpkin(1,1.8,-1.95,1.2),miniPumpkin(.7,-1.9,-2.0,1.1));
  g.add(glow('rgba(255,190,100,.5)',7,0,.6,-3,.8));
  const fl=[];
  for(let i=0;i<26;i++){const m=mesh(lg,B(pm[i%5],{side:THREE.DoubleSide}),rnd(-3.2,3.2),rnd(-2.2,4),rnd(-2,2.6));m.scale.setScalar(rnd(1,1.6));m.userData={s:rnd(.4,.9),ph:rnd(0,6),sp:rnd(1,3)};g.add(m);fl.push(m);}
  updaters.push((t,dt)=>{fl.forEach(m=>{const u=m.userData;m.position.y-=u.s*dt;m.position.x+=Math.sin(t*1.1+u.ph)*.5*dt;m.rotation.x+=u.sp*dt;m.rotation.z+=u.sp*.5*dt;if(m.position.y<-2.1){m.position.y=4;m.position.x=rnd(-3.2,3.2);}});});
  lookY=0;dist=12.2;
}

function pine(sc,x,z,y){
  const p=new THREE.Group();p.position.set(x,y,z);p.scale.setScalar(sc);
  p.add(mesh(new THREE.CylinderGeometry(.1,.14,.5,6),M(0x5a3a22),0,.25,0));
  [[.8,.9,.4],[.62,.8,.95],[.44,.7,1.45]].forEach(([r,h,by])=>{
    p.add(mesh(new THREE.ConeGeometry(r,h,8),M(0x1f5a45,{flatShading:true}),0,by+h/2,0));
    p.add(mesh(new THREE.ConeGeometry(r*.55,h*.4,8),M(0xffffff,{flatShading:true}),0,by+h-h*.2,0));
  });
  return p;
}
function buildWinter(g){
  setLights(0xcfe6ff,0x2a4468,.85,0xe8f2ff,1.0,[-4,6,7]);
  const rim=addLight(new THREE.PointLight(0x9fd0ff,.9,14));rim.position.set(4,2,-3);
  g.add(mesh(new THREE.CylinderGeometry(3.2,3.4,.4,64),M(0xf4f9ff,{roughness:.9}),0,-2.4,0));
  const sm=M(0xffffff,{roughness:.85}),dark=M(0x1a1a1a,{roughness:.4});
  const S=new THREE.Group();g.add(S);
  S.add(mesh(new THREE.SphereGeometry(1.05,32,24),sm,0,-1.15,0),mesh(new THREE.SphereGeometry(.75,28,22),sm,0,.45,0),mesh(new THREE.SphereGeometry(.52,26,20),sm,0,1.47,0));
  [-.17,.17].forEach(x=>S.add(mesh(new THREE.SphereGeometry(.05,10,8),dark,x,1.57,.49)));
  const nose=mesh(new THREE.ConeGeometry(.07,.42,10),M(0xff8a1f),0,1.45,.72);nose.rotation.x=Math.PI/2;S.add(nose);
  for(let i=0;i<5;i++){const a=-.5+i*.25;S.add(mesh(new THREE.SphereGeometry(.03,8,6),dark,Math.sin(a)*.2,1.3-Math.abs(a)*.06,Math.cos(a)*.52));}
  [.75,.45,.15].forEach(y=>S.add(mesh(new THREE.SphereGeometry(.06,10,8),dark,0,y,Math.sqrt(.75*.75-(y-.45)*(y-.45))+.01)));
  const scarf=mesh(new THREE.TorusGeometry(.5,.12,10,28),M(0xe24a46,{roughness:.8}),0,1.02,0);scarf.rotation.x=Math.PI/2;S.add(scarf);
  const tail=mesh(new THREE.BoxGeometry(.22,.7,.09),M(0xe24a46,{roughness:.8}),.32,.68,.5);tail.rotation.z=.18;S.add(tail);
  const hat=mesh(new THREE.SphereGeometry(.56,22,14,0,Math.PI*2,0,Math.PI/2),M(0x3d7fd1,{roughness:.85}),0,1.72,0);S.add(hat);
  const brim=mesh(new THREE.TorusGeometry(.55,.09,10,28),M(0x2f65ad,{roughness:.85}),0,1.74,0);brim.rotation.x=Math.PI/2;S.add(brim);
  S.add(mesh(new THREE.SphereGeometry(.13,12,10),sm,0,2.32,0));
  [-1,1].forEach(sd=>{const a=mesh(new THREE.CylinderGeometry(.04,.05,1.15,6),M(0x5e3d26),sd*1.0,.62,0);a.rotation.z=-sd*1.0;S.add(a);});
  updaters.push(t=>{S.scale.y=1+Math.sin(t*1.6)*.008;tail.rotation.z=.18+Math.sin(t*2)*.08;});
  g.add(pine(1.0,-2.5,-1.4,-2.2),pine(.8,2.7,-1.1,-2.2),pine(.6,-3.0,.4,-2.2));
  g.add(glow('rgba(120,230,200,.35)',9,-1,2.2,-4,.8),glow('rgba(185,168,255,.3)',8,2,1.2,-4.5,.8));
  const sn=pointCloud(300,[5.5,-3,5.2,4.5],.09,0xffffff);g.add(sn);falling(sn,[0,-3,5.2],.5,.35);
  lookY=0;dist=12.4;
}

const BUILD={spring:buildSpring,summer:buildSummer,autumn:buildAutumn,winter:buildWinter,christmas:buildChristmas,newyear:buildNewYear,lunar:buildLunar,midautumn:buildMidAutumn,valentine:buildValentine,halloween:buildHalloween,day:buildDay};

/* ---------- lifecycle ---------- */
function clearScene(){
  updaters=[];
  lights.forEach(l=>scene.remove(l));lights=[];
  root.traverse(o=>{
    if(o.geometry) o.geometry.dispose();
    const ms=o.material?(Array.isArray(o.material)?o.material:[o.material]):[];
    ms.forEach(m=>{if(m.map)m.map.dispose();if(m.emissiveMap)m.emissiveMap.dispose();m.dispose();});
  });
  while(root.children.length) root.remove(root.children[0]);
  root.rotation.set(0,0,0);
}
function build(k,meta){
  clearScene();
  (BUILD[k]||BUILD.day)(root,meta||{});
  theme=k;
}
function resize(){
  if(!holder||!renderer) return;
  const w=holder.clientWidth||300,h=holder.clientHeight||300;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
}
function init(){
  if(renderer) return true;
  if(failed) return false;
  try{
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
    if(!renderer.getContext()) throw new Error('no gl');
  }catch(e){failed=true;renderer=null;return false;}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75));
  renderer.setClearColor(0x000000,0);
  canvas=renderer.domElement;canvas.className='scene3d';canvas.setAttribute('aria-hidden','true');
  scene=new THREE.Scene();
  camera=new THREE.PerspectiveCamera(36,1,.1,100);
  root=new THREE.Group();scene.add(root);
  let px=0;
  canvas.addEventListener('pointerdown',e=>{drag.on=true;px=e.clientX;drag.vel=0;try{canvas.setPointerCapture(e.pointerId);}catch(_){}canvas.classList.add('grab');});
  canvas.addEventListener('pointermove',e=>{
    const r=canvas.getBoundingClientRect();mouse.x=((e.clientX-r.left)/r.width-.5)*2;mouse.y=((e.clientY-r.top)/r.height-.5)*2;
    if(drag.on){const dx=e.clientX-px;px=e.clientX;drag.rot+=dx*.011;drag.vel=dx*.011;}
  });
  const end=()=>{drag.on=false;canvas.classList.remove('grab');};
  canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
  canvas.addEventListener('pointerleave',()=>{mouse.x=0;mouse.y=0;});
  io=new IntersectionObserver(es=>{visible=es.some(e=>e.isIntersecting);},{threshold:0});
  ro=new ResizeObserver(resize);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();API.ok=false;if(holder)holder.classList.remove('is3d');});
  const loop=now=>{
    raf=requestAnimationFrame(loop);
    if(!holder||!holder.isConnected||!visible||document.hidden) return;
    const dt=Math.min(.05,(now-last)/1000||0);last=now;
    if(animate) clock+=dt;
    if(!drag.on){drag.rot+=drag.vel;drag.vel*=.93;}
    root.rotation.y=(animate?Math.sin(clock*.5)*.34:0)+drag.rot;
    root.rotation.x+=((animate?mouse.y*.1:0)-root.rotation.x)*.08;
    camera.position.x+=(mouse.x*.9-camera.position.x)*.06;
    camera.position.y+=(lookY+1.0-mouse.y*.5-camera.position.y)*.06;
    const w=holder.clientWidth||1,h=holder.clientHeight||1,z=dist*Math.max(1,.98/(w/h));
    camera.position.z+=(z-camera.position.z)*.2;
    camera.lookAt(0,lookY,0);
    for(let i=0;i<updaters.length;i++) updaters[i](clock,dt);
    renderer.render(scene,camera);
  };
  camera.position.set(0,lookY+1,dist);
  raf=requestAnimationFrame(loop);
  return true;
}

API.mount=function(el,k,meta){
  if(!init()) return false;
  meta=meta||{};
  const key=k+'|'+(meta.year||'')+'|'+((meta.photos||[]).join(','));
  if(holder!==el){
    if(holder) io.unobserve(holder),ro.unobserve(holder);
    holder=el;el.appendChild(canvas);io.observe(el);ro.observe(el);
  }
  if(key!==metaKey||k!==theme){metaKey=key;build(k,meta);}
  resize();API.ok=true;el.classList.add('is3d');
  return true;
};
API.setAnimate=function(b){animate=!!b;};
API.snapshotTime=function(t){clock=t;};
})();
