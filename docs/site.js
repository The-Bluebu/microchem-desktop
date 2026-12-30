const $=s=>document.querySelector(s), motion=matchMedia('(prefers-reduced-motion: reduce)')
// Keep native anchors, browser history and keyboard navigation.
const nav=$('nav')
const links=[...nav.querySelectorAll('a[href^="#"]')]
const units=links.map(a=>$(a.hash))
let bar=0, active=-1
function track(){
 const bottom=innerHeight+scrollY>=document.documentElement.scrollHeight-2
 const next=bottom?units.length-1:Math.max(0,units.findLastIndex(s=>s.getBoundingClientRect().top<=bar+innerHeight*.25))
 if(next===active)return
 active=next
 links.forEach((a,i)=>{
  if(i===active)a.setAttribute('aria-current','location')
  else a.removeAttribute('aria-current')
 })
 nav.lastElementChild.hash=active?links[active].hash:''
}
function measure(){
 bar=getComputedStyle(nav).position==='sticky'?nav.offsetHeight:0
 document.documentElement.style.setProperty('--nav-height',bar+'px')
 track()
}
new ResizeObserver(measure).observe(nav)
window.addEventListener('resize',measure)
window.addEventListener('scroll',track,{passive:true})
measure()
function reveal(el){
 if(!motion.matches)el.animate([{opacity:.5,transform:'translateY(3px)'},{opacity:1,transform:'none'}],{duration:180,easing:'ease-out'})
}

function mount(root,focus){
const $=s=>root.querySelector(s), c=$('canvas'),g=c.getContext('2d')
let yaw=.6,pitch=.3,zoom=1,space=false,drag,auto=true,visible=true
let fill=0, tween=0, requestedZoom=1
const view=()=>[yaw,pitch,zoom,fill]
function settle(){
 cancelAnimationFrame(tween)
 tween=0
 requestedZoom=zoom
 fill=Number(space)
 draw()
}
function move(from){
 const to=view()
 to[3]=Number(space)
 cancelAnimationFrame(tween)
 if(motion.matches)return settle()
 const start=performance.now()
 function step(now){
  const t=Math.min(1,Math.max(0,(now-start)/240))
  ;[yaw,pitch,zoom,fill]=from.map((v,i)=>to[i]+(v-to[i])*(1-t)**3)
  draw()
  tween=t<1?requestAnimationFrame(step):0
 }
 step(start)
}
// One camera pass over the same coordinates. The surface gives way to the bond model.
const hero=root.classList.contains('hero')
let intro=hero && !motion.matches && !location.hash, elapsed=0, previous=0
function holdView(){
 if(intro){
  intro=false
  requestedZoom=zoom
  space=fill>=.5
  $('[data-k=space]').setAttribute('aria-pressed',String(space))
 }
}
function endIntro(){
 if(!intro)return
 intro=false
 yaw=.6;pitch=.3;zoom=requestedZoom=1;fill=Number(space)
 draw()
}
function fly(t){
 if(previous)elapsed+=Math.min(70,t-previous)
 previous=t
 const u=Math.min(1,elapsed/2700)
 const smooth=x=>x*x*(3-2*x)
 const ease=smooth(u)
 yaw=.6-1.85*(1-ease)-.2*u*(1-u)
 pitch=.3-.84*(1-ease)
 zoom=1+.72*(1-smooth(Math.min(1,u*1.18)))
 fill=1-smooth(Math.min(1,Math.max(0,(u-.22)/.57)))
 draw()
 if(u===1){intro=false;last=t}
}
let marker=0
const nitrogen=atoms.findIndex(a=>a[3]==='N')
if(!hero && g){
 focus.camera=p=>{
  const arc=smooth(p)
  yaw=-1.48+2.08*arc
  pitch=-.36+.66*arc+.38*Math.sin(arc*Math.PI)
  // Fit the projected atoms throughout the arc, including narrow screens.
  const limit=atoms.reduce((fit,[x,y,z])=>{
   const a=x*Math.cos(yaw)+z*Math.sin(yaw)
   const b=z*Math.cos(yaw)-x*Math.sin(yaw)
   const v=y*Math.cos(pitch)-b*Math.sin(pitch)
   return Math.min(fit,13/(Math.abs(a)+.5),10/(Math.abs(v)+.5))
  },1.45)
  requestedZoom=zoom=Math.min(limit,1+.45*Math.sin(arc*Math.PI))
  marker=smooth((p-.48)/.32)
  draw()
 }
 focus.release=reset=>{
  marker=0
  if(reset){yaw=.6;pitch=.3;requestedZoom=zoom=1}
  draw()
 }
}
function draw(){
if(!g)return
if(hero)c.classList.toggle('closeup',zoom>1.13)
const {sin,cos,min}=Math,k=zoom*min(c.width,c.height)/22
const P=atoms.map(([x,y,z,e])=>{
let a=x*cos(yaw)+z*sin(yaw),b=z*cos(yaw)-x*sin(yaw)
return [c.width/2+a*k,c.height/2+(y*cos(pitch)-b*sin(pitch))*k,b*cos(pitch)+y*sin(pitch),e]})
g.clearRect(0,0,c.width,c.height)
const scene=P.map(p=>[p[2],p])
if(fill<1)for(let [i,j,n] of bonds){
let a=P[i-1],b=P[j-1]
scene.push([(a[2]+b[2])/2,a,b,n])}
scene.sort((a,b)=>a[0]-b[0])
for(let [z,[x,y,,e],b,n] of scene){
g.globalAlpha=focus.value && (b || e!==focus.value) ? .13 : 1
if(b){g.globalAlpha*=1-fill;g.strokeStyle='#869798';g.lineWidth=k*.115
let t=Math.atan2(b[1]-y,b[0]-x)
for(let i=0;i<n;i++){let o=(i-(n-1)/2)*.21*k,u=o*sin(t),v=-o*cos(t)
g.beginPath();g.moveTo(x+u,y+v);g.lineTo(b[0]+u,b[1]+v);g.stroke()}
continue}
let r=k*(fill*{C:1.7,H:1.2,N:1.55,O:1.52}[e]+(1-fill)*(e==='H'?.26:.46))
let f=g.createRadialGradient(x-r*.35,y-r*.43,0,x,y,r)
f.addColorStop(0,'#fff');f.addColorStop(.37,{C:'#586568',O:'#ef5546',N:'#397ccb',H:'#f9fcff'}[e]);f.addColorStop(1,{C:'#11191c',O:'#871d16',N:'#15305c',H:'#9aa9ac'}[e])
g.fillStyle=f;g.beginPath();g.arc(x,y,r,0,7);g.fill()}
if(marker && nitrogen>=0){
 const [x,y]=P[nitrogen]
 const side=x<c.width/2?-1:1
 const end=side<0?100:c.width-100
 const dy=y>c.height/2?-110:110
 g.save()
 g.globalAlpha=1
 g.strokeStyle=getComputedStyle(c).getPropertyValue('--accent')
 g.lineWidth=3
 g.beginPath();g.arc(x,y,k*.72,0,Math.PI*2*marker);g.stroke()
 g.beginPath();g.moveTo(x+side*k*.72,y)
 const elbow=x+side*90
 g.lineTo(elbow,y+dy*marker)
 g.lineTo(elbow+(end-elbow)*marker,y+dy*marker);g.stroke()
 g.fillStyle=g.strokeStyle;g.font='600 44px system-ui';g.textAlign='center'
 g.globalAlpha=marker;g.fillText('N',end+side*40,y+dy*marker+15)
 g.restore()
}
}
if(g){c.hidden=false;$('.fallback').hidden=true;intro?fly(0):draw()}
let last=0,frame=0
const spin=$('[data-k=motion]')
function schedule(){
 previous=0
 cancelAnimationFrame(frame)
 spin.textContent=auto?spin.dataset.stop:spin.dataset.run
 spin.setAttribute('aria-pressed',String(auto))
 if(auto&&visible&&!document.hidden)frame=requestAnimationFrame(tick)
}
auto=!motion.matches && !focus.update
motion.addEventListener("change",()=>{auto=false;endIntro();schedule();settle()})
document.addEventListener('visibilitychange',schedule)
if(!g){auto=false;$('.controls').hidden=true}
function tick(t){if(!auto||!visible||document.hidden)return
if(intro)fly(t)
else if(!tween&&t-last>40){yaw+=.003;draw();last=t}frame=requestAnimationFrame(tick)}
new IntersectionObserver(([e])=>{visible=e.isIntersecting;schedule()}).observe(c)
c.onpointerdown=e=>{auto=false;schedule();holdView();cancelAnimationFrame(tween);tween=0;requestedZoom=zoom;c.setPointerCapture(e.pointerId);drag=e}
c.onlostpointercapture=()=>{drag=null;if(fill!==Number(space))move(view())}
c.onpointermove=e=>{if(drag){yaw+=(e.clientX-drag.clientX)*.012;pitch+=(e.clientY-drag.clientY)*.012;drag=e;draw()}}
function act(key){
if(key==='replay'){
 if(motion.matches)return
 cancelAnimationFrame(tween);tween=0
 elapsed=0;intro=auto=true;space=false;requestedZoom=1
 $('[data-k=space]').setAttribute('aria-pressed','false')
 schedule()
 return
}
if(key==='motion'){auto=!auto;schedule();return}
auto=false;schedule()
if(key==='space'||key==='Home'){intro=false;requestedZoom=zoom}
else holdView()
const from=view()
if(key==='Home'){
 const angle=d=>Math.atan2(Math.sin(d),Math.cos(d))
 yaw+=angle(.6-yaw);pitch+=angle(.3-pitch);zoom=requestedZoom=1
}
if(key==='ArrowLeft')yaw-=.18;if(key==='ArrowRight')yaw+=.18
if(key==='ArrowUp')pitch-=.18;if(key==='ArrowDown')pitch+=.18
if(key==='+'||key==='-')zoom=requestedZoom=Math.min(2,Math.max(.65,requestedZoom*(key==='+'?1.12:.89)))
if(key==='space'){space=!space;$('[data-k=space]').setAttribute('aria-pressed',space)}
move(from)}
c.onkeydown=e=>{if(/^(Arrow\w+|Home|\+|-)$/.test(e.key)){e.preventDefault();act(e.key)}}
if(hero && g){
 const replay=document.createElement('button')
 replay.dataset.k='replay'
 replay.title=document.documentElement.lang.startsWith('zh')?'重放镜头':'Replay intro'
 replay.setAttribute('aria-label',replay.title)
 replay.innerHTML='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4v6h6M3 10a9 9 0 1 1 2 8"/><path d="m10 9 5 3-5 3z"/></svg><span></span>'
 replay.lastChild.textContent=replay.title
 $('.controls').append(replay)
}
root.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>act(b.dataset.k))
return draw
}
mount($('.hero'),{})
const tr=(zh,en)=>document.documentElement.lang.startsWith('zh')?zh:en
const rx=$('#rx'),tax=$('#tax')
rx.innerHTML=`<div class="lens" role="img"><div></div></div>
<div class="controls transport"><button></button><input type="range" min="0" max="29" value="10" aria-label="${tr('实录帧','Recorded frame')}"><output></output></div>
<div class="controls stages"></div><div class="controls crops"></div><p class="evidence"></p>
<small>${tr('前两帧为提问与工具结果，其余 28 帧取自桌面包回放。帧序不代表反应时间。','Two stills show the request and tool result. The next 28 frames sample desktop playback. Frame order does not measure reaction time.')}</small>`
const range=$('#rx input'),play=$('#rx button'),lens=$('.lens'),sheet=$('.lens div')
const stages=[
 [0,tr('提问','Request'),tr('在酸性条件下演示高锰酸根与过氧化氢的反应，突出气泡与电子收支。','Show peroxide reacting with permanganate in acid. Highlight gas evolution and electron accounting.')],
 [1,tr('工具','Tools'),tr('reaction.play 打开演示，reaction.control 在 50% 处暂停。这个百分比是播放位置。','reaction.play opened the demonstration. reaction.control paused it at 50% of playback.')],
 [2,tr('守恒','Balance'),tr('按下方程式计数，两侧各有 2 Mn、18 O、16 H，净电荷均为 +4。','Count both sides of the displayed equation. Each has 2 Mn, 18 O and 16 H with net charge +4.')],
 [9,tr('观察','Observe'),tr('对照气泡与 O₂ 读数。紫色变浅时，留意 MnO₄⁻ 的量如何变化。','Compare bubbles with the O₂ reading. Track the amount of MnO₄⁻ as the purple fades.')],
 [24,tr('收支','Electrons'),tr('每个 Mn 形式上得 5 e⁻，两个共得 10 e⁻。过氧化氢中十个氧共失 10 e⁻。','Each Mn formally gains 5 e⁻. The two gain 10 e⁻ in total, matching the loss from ten peroxide oxygen atoms.')]
]
function button(parent,label,action){
 const b=document.createElement('button')
 b.textContent=label
 b.onclick=action
 $(parent).append(b)
 return b
}
let timer,crop=0
const marks=stages.map(([n,label])=>button('.stages',label,()=>seek(n)))
const crops=[tr('全景','Full view'),tr('溶液','Solution'),tr('微观','Particles')].map((label,i)=>button('.crops',label,()=>{crop=i;render()}))
function render(){
 const n=+range.value,i=stages.findLastIndex(([start])=>start<=n)
 marks.forEach((b,j)=>b.setAttribute('aria-current',i===j))
 crops.forEach((b,j)=>{b.disabled=n<2;b.setAttribute('aria-pressed',(n<2?0:crop)===j)})
 const note=$('.evidence')
 if(note.textContent!==stages[i][2]){
  if(note.textContent)reveal(note)
  note.textContent=stages[i][2]
 }
 range.setAttribute('aria-valuetext',stages[i][1]+' · '+(n+1)+' / 30')
 lens.setAttribute('aria-label',stages[i][1]+' · '+stages[i][2])
 $('#rx output').textContent=(n+1)+' / 30'
 const j=n-2
 sheet.style.background=n<2?'url(stage'+(n?9:2)+'.webp) center / cover':`url(reel.webp) ${j%4*100/3}% ${Math.floor(j/4)*100/6}% / 400% 700%`
 sheet.style.transform=n<2||!crop?'none':`scale(1.95) translate(${crop===1?30:-5}%, -4%)`
 play.textContent=timer?tr('暂停','Pause'):tr('播放','Play')
}
function seek(n){clearInterval(timer);timer=null;range.value=n;render()}
range.oninput=()=>seek(range.value)
play.onclick=()=>{
 if(timer)return seek(range.value)
 if(+range.value===29)range.value=0
 timer=setInterval(()=>{
  range.stepUp()
  if(+range.value===29)seek(29)
  else render()
 },500)
 render()
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)seek(range.value)})
render()
const model=$('.hero figure').cloneNode(true)
model.querySelector('details').remove()
model.querySelector('[data-k=replay]')?.remove()
model.querySelector('canvas').hidden=true
model.querySelector('img').hidden=false
tax.append(...model.children)
tax.insertAdjacentHTML('beforeend','<div class="controls elements"></div><p aria-live="polite"></p>')
const focus={update:true,value:''},redraw=mount(tax,focus)
function highlight(e){
 if(focus.value!==e)reveal($("#tax p"))
 focus.value=e
 tax.querySelectorAll('.elements button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.element===e))
 $('#tax p').textContent=e?tr('高亮显示','Highlighted')+' · '+e+' × '+atoms.filter(a=>a[3]===e).length+' / '+atoms.length:tr('拖动旋转，选择元素定位原子。模型取自同一化学身份的独立计算构象。','Drag to rotate. Select an element to locate its atoms in a separately computed conformer of the same compound.')
 redraw()
}
for(const e of ['', 'O','N','C','H'])button('.elements',e||tr('全部元素','All elements'),()=>highlight(e)).dataset.element=e
highlight('')
tax.querySelector('[data-k=Home]').addEventListener('click',()=>highlight(''))
if(tax.querySelector('canvas').hidden)$('.elements').hidden=true
document.querySelectorAll('.record').forEach(d=>{d.open=false;d.ontoggle=()=>{if(!d.open)d.querySelector('video').pause()}})

// Scroll controls the view, never the chemistry. Manual input owns the view thereafter.
const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)}
const exhibits=[]
function exhibit(root,caption,update,release){
 const section=root.closest('section')
 section.classList.add('exhibit')
 const rail=document.createElement('div')
 rail.className='rail'
 const deck=document.createElement('div')
 deck.className='deck'
 deck.append(...root.children)
 rail.append(deck)
 root.append(rail)
 const line=document.createElement('div')
 line.className='score'
 line.textContent=caption
 section.firstElementChild.append(line)
 let manual=false,prev=-1
 function stop(){
  if(manual)return
  manual=true
  release()
  section.classList.add('manual')
 }
 // A vertical swipe over a figure should keep scrolling the page.
 root.addEventListener('pointerdown',event=>{
  if(event.target.closest('button,input') || (event.target.tagName==='CANVAS' && event.pointerType!=='touch'))stop()
 },true)
 root.addEventListener('pointermove',event=>{
  if(event.target.tagName==='CANVAS' && event.buttons && Math.abs(event.movementX)>Math.abs(event.movementY))stop()
 },true)
 root.addEventListener('keydown',event=>{
  if(event.key!=='Tab' && event.target.matches('button,input,canvas'))stop()
 },true)
 root.addEventListener('click',event=>{
  if(event.target.closest('button,input,canvas'))stop()
 },true)
 exhibits.push(()=>{
  if(manual)return
  if(motion.matches){
   if(prev!==-1){release(true);prev=-1}
   return
  }
  const box=rail.getBoundingClientRect()
  const travel=rail.offsetHeight-deck.offsetHeight
  const top=bar+24
  const start=innerHeight*.85
  const p=Math.min(1,Math.max(0,(start-box.top)/(start-top+travel)))
  if(p===prev)return
  prev=p
  line.style.setProperty('--step',p)
  update(p)
 })
}
exhibit(rx,tr('实录回放　/　随滚动观察','Recorded frames　/　Scroll to inspect'),p=>{
 const n=2+Math.round(27*p)
 if(+range.value!==n){range.value=n;render()}
 // Visit the solution, pan toward particle counts, then restore the whole frame.
 const amount=smooth(p/.34)*(1-smooth((p-.65)/.35))
 const across=smooth((p-.38)/.34)
 const scale=1+.79*amount
 sheet.style.transform='scale('+scale+') translate('+((21-26*across)*amount)+'%,'+(-3*amount)+'%)'
 lens.style.clipPath='inset(0 '+(12*(1-smooth(p/.32)))+'% round 12px)'
},reset=>{
 lens.style.clipPath=''
 if(reset)range.value=10
 render()
})
if(focus.camera)exhibit(tax,tr('构象观察　/　定位氮原子','Conformer　/　Locate nitrogen'),focus.camera,focus.release)
let queued=false
function scrollScene(){
 if(queued)return
 queued=true
 requestAnimationFrame(()=>{queued=false;exhibits.forEach(run=>run())})
}
window.addEventListener('scroll',scrollScene,{passive:true})
window.addEventListener('resize',scrollScene)
motion.addEventListener('change',scrollScene)
new ResizeObserver(scrollScene).observe(document.body)
scrollScene()
