const $=s=>document.querySelector(s), c=$('canvas'),g=c.getContext('2d'), motion=matchMedia('(prefers-reduced-motion: reduce)')
let yaw=.6,pitch=.3,zoom=1,space=false,drag,auto=true,visible=true
function draw(){
if(!g)return
const {sin,cos,min}=Math,k=zoom*min(c.width,c.height)/22
const P=atoms.map(([x,y,z,e])=>{
let a=x*cos(yaw)+z*sin(yaw),b=z*cos(yaw)-x*sin(yaw)
return [c.width/2+a*k,c.height/2+(y*cos(pitch)-b*sin(pitch))*k,b*cos(pitch)+y*sin(pitch),e]})
g.clearRect(0,0,c.width,c.height)
const scene=P.map(p=>[p[2],p])
if(!space)for(let [i,j,n] of bonds){
let a=P[i-1],b=P[j-1]
scene.push([(a[2]+b[2])/2,a,b,n])}
scene.sort((a,b)=>a[0]-b[0])
for(let [z,[x,y,,e],b,n] of scene){
if(b){g.strokeStyle='#869798';g.lineWidth=k*.115
let t=Math.atan2(b[1]-y,b[0]-x)
for(let i=0;i<n;i++){let o=(i-(n-1)/2)*.21*k,u=o*sin(t),v=-o*cos(t)
g.beginPath();g.moveTo(x+u,y+v);g.lineTo(b[0]+u,b[1]+v);g.stroke()}
continue}
let r=k*(space?{C:1.7,H:1.2,N:1.55,O:1.52}[e]:e==='H'?.26:.46)
let f=g.createRadialGradient(x-r*.35,y-r*.43,0,x,y,r)
f.addColorStop(0,'#fff');f.addColorStop(.37,{C:'#586568',O:'#ef5546',N:'#397ccb',H:'#f9fcff'}[e]);f.addColorStop(1,{C:'#11191c',O:'#871d16',N:'#15305c',H:'#9aa9ac'}[e])
g.fillStyle=f;g.beginPath();g.arc(x,y,r,0,7);g.fill()}}
if(g){c.hidden=false;$('.fallback').hidden=true;draw()}
let last=0,frame=0
const spin=$('[data-k=motion]')
function schedule(){
 cancelAnimationFrame(frame)
 spin.textContent=auto?spin.dataset.stop:spin.dataset.run
 spin.setAttribute('aria-pressed',String(auto))
 if(auto&&visible&&!document.hidden)frame=requestAnimationFrame(tick)
}
auto=!motion.matches
motion.onchange=()=>{auto=false;schedule()}
document.addEventListener('visibilitychange',schedule)
if(!g){auto=false;$('.hero .controls').hidden=true}
function tick(t){if(!auto||!visible||document.hidden)return
if(t-last>40){yaw+=.003;draw();last=t}frame=requestAnimationFrame(tick)}
new IntersectionObserver(([e])=>{visible=e.isIntersecting;schedule()}).observe(c)
c.onpointerdown=e=>{auto=false;schedule();c.setPointerCapture(e.pointerId);drag=e}
c.onlostpointercapture=()=>drag=null
c.onpointermove=e=>{if(drag){yaw+=(e.clientX-drag.clientX)*.012;pitch+=(e.clientY-drag.clientY)*.012;drag=e;draw()}}
function act(key){
if(key==='motion'){auto=!auto;schedule();return}
auto=false;schedule()
if(key==='Home'){yaw=.6;pitch=.3;zoom=1}
if(key==='ArrowLeft')yaw-=.18;if(key==='ArrowRight')yaw+=.18
if(key==='ArrowUp')pitch-=.18;if(key==='ArrowDown')pitch+=.18
if(key==='+'||key==='-')zoom=Math.min(2,Math.max(.65,zoom*(key==='+'?1.12:.89)))
if(key==='space'){space=!space;$('[data-k=space]').setAttribute('aria-pressed',space)}
draw()}
c.onkeydown=e=>{if(/^(Arrow\w+|Home|\+|-)$/.test(e.key)){e.preventDefault();act(e.key)}}
document.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>act(b.dataset.k))
const v=$('video'),steps=[...document.querySelectorAll('[data-sec]')]
function sync(){let current=steps.filter(b=>+b.dataset.sec<=v.currentTime).pop();steps.forEach(b=>b.setAttribute('aria-current',b===current));$('#explain').textContent=current.title}
steps.forEach(b=>b.onclick=()=>{v.pause();v.currentTime=+b.dataset.sec;sync()})
v.ontimeupdate=sync;sync()
