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
const button=(parent,label,action)=>{
 const b=document.createElement('button')
 b.textContent=label
 b.onclick=action
 $(parent).append(b)
 return b
}
rx.innerHTML='<div class="loading" role="status">'+tr('正在加载实时反应画布…','Loading the live reaction…')+'</div>'
function startReaction(engine){
 const line=new engine.SimulationTimeline()
 const canvas=document.createElement('canvas')
 const ctx=canvas.getContext('2d')
 if(!ctx)throw Error('Canvas unavailable')
 // Localize only text painted on this canvas. Coordinates and values come from the native renderer.
 if(document.documentElement.lang==='en'){
  const labels={
   '反应示意':'Solution','微观与计量':'Particles and amounts',
   '反应物    ↓    生成物':'Reactants    ↓    Products',
   '稀溶液示意 · 不预测实际颜色、速率或平衡':'Illustration only · No prediction of colour, rate or equilibrium',
   '构型投影 / 化学式卡片 · 近零时淡显':'Projected models / formula labels · Faded near zero'
  }
  const paint=ctx.fillText.bind(ctx)
  ctx.fillText=(s,...args)=>paint(labels[s]??s.replace('形式收支 / 每式','Formal balance').replace('净变化','net').replace('失','loses ').replace('得','gains '),...args)
 }
 const panel=document.createElement('div')
 panel.innerHTML=`<div class="controls crops"></div><div class="lens"></div>
 <div class="controls transport"><button></button><input aria-label="${tr('演示进度','Playback position')}" type="range" min="0" max="1000" step="1"><output></output></div>
 <div class="controls stages"></div><div class="readings"></div>
 <p class="evidence"></p>
 <small>${tr('桌面版引擎实时绘制 · 点击粒子或化学式查看物质的量。播放进度不代表真实时间。','Live desktop engine · Select a particle or formula to track its amount. Playback does not measure reaction time.')}</small>`
 const box=panel.querySelector('.lens')
 box.append(canvas)
 canvas.setAttribute('role','img')
 const control=panel.querySelector('input'),play=panel.querySelector('button'),out=panel.querySelector('output')
 const names=['MnO₄⁻','H₂O₂','H⁺','Mn²⁺','O₂','H₂O']
 const ids=Object.keys(engine.sample(0).amounts)
 const stops=[[0,tr('起始','Start')],[.23,tr('气泡','Bubbles')],[.5,tr('中点','Halfway')],[.78,tr('生成物','Products')],[1,tr('终点','End')]]
 let layer=rx.clientWidth<540?1:0,selected=0,hits=[],resume
 const note=panel.querySelector('.evidence')
 // Match the backing store to the physical pixels, including fractional Windows scaling.
 let cssWidth=rx.getBoundingClientRect().width
 const draw=({progress,playing})=>{
  const width=Math.min(4096,Math.max(1,Math.round(cssWidth*devicePixelRatio)))
  const height=Math.round(width*475/(layer?600:1200))
  if(canvas.width!==width || canvas.height!==height){
   canvas.style.aspectRatio=layer?'600 / 475':'1200 / 475'
   canvas.width=width
   canvas.height=height
  }
  const state=engine.draw(canvas,progress,layer,motion.matches,ids[selected])
  hits=state.hits
  control.value=Math.round(progress*1000)
  const percent=Math.round(progress*100)+'%'
  if(out.textContent!==percent)out.textContent=percent
  control.setAttribute('aria-valuetext',percent)
  const label=playing?tr('暂停','Pause'):progress===1?tr('重播','Replay'):tr('播放','Play')
  if(play.textContent!==label)play.textContent=label
  const current=stops.findLastIndex(([p])=>progress>=p)
  marks.forEach((b,i)=>b.setAttribute('aria-current',current===i))
  layers.forEach((b,i)=>b.setAttribute('aria-pressed',layer===i))
  picks.forEach((b,i)=>b.setAttribute('aria-pressed',selected===i))
  const amount=state.amounts[ids[selected]]
  note.textContent=names[selected]+'   '+amount.toFixed(3)+' mol  ·  '+tr('反应进度 ξ','Extent ξ')+'  '+state.extent.toFixed(3)+' mol'
  canvas.setAttribute('aria-label',note.textContent)
 }
 const refresh=()=>draw(line.snapshot)
 const add=(selector,text,fn)=>{
  const b=document.createElement('button')
  b.textContent=text;b.onclick=fn
  panel.querySelector(selector).append(b)
  return b
 }
 const layers=[tr('双视图','Both'),tr('溶液','Solution'),tr('微观','Particles')].map((text,i)=>add('.crops',text,()=>{layer=i;refresh()}))
 const marks=stops.map(([p,text])=>add('.stages',text,()=>{line.pause();line.seek(p)}))
 const picks=names.map((name,i)=>add('.readings',name,()=>{selected=i;refresh()}))
 canvas.onclick=e=>{
  const rect=canvas.getBoundingClientRect()
  const x=(e.clientX-rect.left)*canvas.width/rect.width,y=(e.clientY-rect.top)*canvas.height/rect.height
  const hit=hits.find(h=>Math.hypot(h.x-x,h.y-y)<=h.radius)
  if(hit){selected=ids.indexOf(hit.speciesId);refresh()}
 }
 play.onclick=()=>line.snapshot.playing?line.pause():line.play()
 control.oninput=()=>{const value=+control.value;line.pause();line.seek(value/1000)}
 control.onpointerdown=()=>line.pause()
 line.seek(.5)
 line.subscribe(draw)
 rx.replaceChildren(...panel.children)
 new ResizeObserver(([entry])=>{
  if(entry.contentRect.width && entry.contentRect.width!==cssWidth){
   cssWidth=entry.contentRect.width
   refresh()
  }
 }).observe(rx)
 function watchScale(){
  matchMedia('(resolution: '+devicePixelRatio+'dppx)').addEventListener('change',()=>{
   refresh()
   watchScale()
  },{once:true})
 }
 watchScale()
 const rejoin=button('#rx .crops',tr('恢复滚动','Follow scroll'),()=>{line.pause();resume()})
 rejoin.disabled=true
 rejoin.hidden=motion.matches
 // Wheel notches can skip large distances. Interpolate playback position only,
 // sampling the real engine for every displayed frame. Never blend pixels.
 let pending=0,first=true
 function follow(p){
  cancelAnimationFrame(pending)
  const from=line.snapshot.progress
  if(first || Math.abs(from-p)<.008 || document.hidden){
   first=false
   line.seek(p)
   return
  }
  const start=performance.now()
  function step(t){
   const u=Math.max(0,Math.min(1,(t-start)/125))
   line.seek(u===1?p:from+(p-from)*(1-(1-u)**3))
   if(u<1)pending=requestAnimationFrame(step)
  }
  pending=requestAnimationFrame(step)
 }
 resume=exhibit(rx,tr('实时演示　/　滚动控制进度','Live rendering　/　Scroll to scrub'),p=>{
  rejoin.disabled=true
  follow(p)
 },reset=>{
  cancelAnimationFrame(pending)
  if(reset)line.seek(.5)
  rejoin.disabled=motion.matches
 })
 motion.addEventListener('change',()=>{line.pause();refresh();rejoin.hidden=motion.matches;rejoin.disabled=motion.matches||!rx.closest('section').classList.contains('manual')})
 document.addEventListener('visibilitychange',()=>{if(document.hidden)line.pause()})
 new IntersectionObserver(([entry])=>{if(!entry.isIntersecting)line.pause()}).observe(canvas)
 scrollScene()
}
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
 return ()=>{
  manual=false
  prev=-1
  section.classList.remove('manual')
  scrollScene()
 }
}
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

// Keep the optional simulation independent of the molecular exhibit.
const loader=new IntersectionObserver(([entry])=>{
 if(!entry.isIntersecting)return
 loader.disconnect()
 const script=document.createElement('script')
 const fallback=()=>{
  const msg=document.createElement('small')
  msg.textContent=tr('实时画布未加载，可展开下方实录。','Live view unavailable. Open the recording below.')
  rx.replaceChildren(msg)
 }
 script.src='reaction.js?v=aa20c8c'
 script.onload=()=>{try{startReaction(window.MicrochemReaction)}catch(error){console.error(error);fallback()}}
 script.onerror=fallback
 document.head.append(script)
},{rootMargin:'1200px'})
loader.observe(rx)
