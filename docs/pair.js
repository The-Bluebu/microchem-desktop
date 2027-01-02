export function compare(wide,t){
const s=document.createElement('section')
s.id='compare'
s.innerHTML='<small>NH₃　 /　 H₂O</small><h2>'+t('四个电子域，两种形状。','Four domains, two shapes.')+'</h2><div class="twins">'+['NH₃ · '+t('三角锥形','Trigonal pyramidal')+' · 107°','H₂O · '+t('V 形','Bent')+' · 104.5°'].map(n=>'<div><canvas tabindex="0" aria-label="'+n+'"></canvas><strong>'+n+'</strong></div>').join('')+'</div><div class="kit">'+t(['同步','空间填充','孤电子对','键角','对齐','复位'],['Sync','Space filling','Lone pairs','Angles','Align','Reset']).map(n=>'<button>'+n+'</button>').join('')+'</div><p>'+t('两者的电子域均呈四面体排列。氨有一对孤电子，水有两对。模型按教学参考角构建，虚线表示孤电子对，非电子密度。拖动或用方向键旋转。','Both have tetrahedral electron domains. Ammonia has one lone pair, water two. Teaching angles define these models. Dashed outlines indicate lone pairs, not density. Drag or use arrow keys.')+'</p>'
document.querySelector('#rx').before(s);wide(s)
const cs=[...s.querySelectorAll('canvas')],bs=[...s.querySelectorAll('.kit button')],deg=Math.PI/180
let rot=[[0,0],[0,0]],flags=[true,false,true,true],manual=false,progress=1
function draw(c,j){
let d=Math.min(devicePixelRatio,2),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return
if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
let g=c.getContext('2d'),r=Math.min(w,h)*.32
g.setTransform(d,0,0,d,w*d/2,h*d/2);g.clearRect(-w,-h,w*2,h*2)
const a=(j?104.5:107)*deg/2,x=Math.sin(a),y=Math.cos(a),z=Math.cos(2*a)/y
let pts=[[0,0,0],[-x,y,0],[x,y,0],...(j?[[0,-.58,.815],[0,-.58,-.815]]:[[0,z,Math.sqrt(1-z*z)],[0,-2*y-z,-Math.sqrt(1-z*z)]])]
let [u,v]=rot[j];u+=.49+(1-progress)*.95;v+=.06
function proj([x,y,z]){let q=x*Math.sin(u)+z*Math.cos(u);return [r*(x*Math.cos(u)-z*Math.sin(u)),r*(y*Math.cos(v)-q*Math.sin(v)),q*Math.cos(v)+y*Math.sin(v)]}
const p=pts.map(proj),ink=getComputedStyle(s).color
g.lineCap='round'
p.forEach(([x,y],i)=>{if(!i||i>3-j)return;g.strokeStyle='#82908e';g.lineWidth=r*.085;g.beginPath();g.moveTo(0,0);g.lineTo(x,y);g.stroke()})
p.map((q,i)=>[...q,i]).sort((a,b)=>a[2]-b[2]).forEach(([x,y,z,i])=>{
if(i>3-j){if(!flags[2])return;g.save();g.globalAlpha=Math.max(0,progress*3-2);g.translate(x,y);g.rotate(Math.atan2(y,x));g.strokeStyle=ink;g.lineWidth=1;g.setLineDash([4,4]);g.beginPath();g.ellipse(0,0,.29*r,.15*r,0,0,7);g.stroke();g.fillStyle=ink;for(let k of [-1,1]){g.beginPath();g.arc(0,k*.053*r,.026*r,0,7);g.fill()}g.restore();return}
let R=r*(flags[1]?i?.55:.73:i?.175:.29),grad=g.createRadialGradient(x-R*.38,y-R*.4,0,x,y,R)
grad.addColorStop(0,'white');grad.addColorStop(.45,i?'#edeff0':j?'#dc5743':'#5679ce');grad.addColorStop(1,i?'#747e84':j?'#731e16':'#182e65');g.fillStyle=grad;g.beginPath();g.arc(x,y,R,0,7);g.fill()
})
if(flags[3]){g.strokeStyle=ink;g.lineWidth=1.7;g.beginPath();for(let i=0;i<=64*Math.min(1,progress*1.6);i++){let b=a*(i/32-1),[x,y]=proj([.66*Math.sin(b),.66*Math.cos(b),0]);g.lineTo(x,y)}g.stroke()}
}
function paint(){cs.forEach(draw);flags.forEach((f,i)=>bs[i].ariaPressed=String(f))}
function move(j,x,y){manual=true;progress=1;rot[j][0]+=x;rot[j][1]+=y;if(flags[0])rot[1-j]=rot[j].slice();paint()}
cs.forEach((c,j)=>{let last;c.onpointerdown=e=>{last=e;c.setPointerCapture(e.pointerId)};c.onpointermove=e=>{if(c.hasPointerCapture(e.pointerId)){move(j,(e.clientX-last.clientX)*.012,(e.clientY-last.clientY)*.012);last=e}};c.onkeydown=e=>{if(e.key.startsWith('Arrow')){e.preventDefault();move(j,(e.key==='ArrowRight')*.15-(e.key==='ArrowLeft')*.15,(e.key==='ArrowDown')*.15-(e.key==='ArrowUp')*.15)}};new ResizeObserver(paint).observe(c)})
bs.forEach((b,i)=>b.onclick=()=>{manual=true;progress=1;if(i<4)flags[i]=!flags[i];else rot=[[0,0],[0,0]];if(i===5)flags=[true,false,true,true];if(flags[0])rot[1]=rot[0].slice();paint()})
function scroll(){if(manual)return;const p=matchMedia('(prefers-reduced-motion:reduce)').matches?1:Math.min(1,Math.max(0,(innerHeight-cs[0].getBoundingClientRect().top)/(.64*innerHeight)));if(progress!==p){progress=p;paint()}}
addEventListener('scroll',scroll,{passive:true});scroll();paint()
}