const night=matchMedia('(prefers-color-scheme: dark)')
// Cache lit spheres in object space. Lighting belongs to the viewer, not the data.
const surfaces=new Map()
function surface(element){
 if(surfaces.has(element))return surfaces.get(element)
 const tile=document.createElement('canvas')
 tile.width=tile.height=192
 const context=tile.getContext('2d'),image=context.createImageData(192,192)
 const base={H:[231,239,242],C:[69,83,90],O:[221,63,48],N:[45,112,211]}[element]
 for(let i=0;i<192*192;i++){
  const x=(i%192-95.5)/96,y=(Math.floor(i/192)-95.5)/96
  const r=x*x+y*y
  if(r>1)continue
  const z=Math.sqrt(1-r)
  const key=Math.max(0,.72*z-.39*x-.57*y)
  const rim=(1-z)**3
  const reflection=Math.max(0,.895*z-.25*x-.37*y)
  const specular=155*reflection**65+43*reflection**10
  const bounce=Math.max(0,.68*x+.72*y)**4
  for(let j=0;j<3;j++){
   image.data[i*4+j]=base[j]*(.29+.82*key)+specular+(55+j*12)*rim+(42+j*11)*bounce
  }
  image.data[i*4+3]=Math.min(255,(1-r)*7000)
 }
 context.putImageData(image,0,0)
 surfaces.set(element,tile)
 return tile
}

// Style only this exhibit's native canvas. Preserve sampling, geometry and labels.
function studio(ctx){
 const {fill,arc,fillRect,fillText}=ctx
 const ink={'#173c46':'#ecf6f3','#244753':'#c9e0dd','#18675c':'#96dfce','#177265':'#8addc4','#466875':'#b1cbc8','#975124':'#ffc492'}
 let circle
 ctx.arc=function(x,y,r,...angles){
  circle={x,y,r}
  return arc.call(this,x,y,r,...angles)
 }
 ctx.fill=function(...args){
  if(circle && typeof this.fillStyle==='string' && /^rgba\(255, 255, 255, 0\.4[34]/.test(this.fillStyle)){
   const {x,y,r}=circle
   const glass=this.createRadialGradient(x-r*.28,y-r*.34,.01,x,y,r)
   for(const [offset,color] of [[0,'#ffffffef'],[.22,'#ffffff30'],[.65,'#48368314'],[.82,'#58409944'],[1,'#ffffffdf']])glass.addColorStop(offset,color)
   this.fillStyle=glass
  }
  circle=null
  return fill.apply(this,args)
 }
 ctx.fillRect=function(x,y,w,h){
  if(this.fillStyle==='#f1f7f7')this.fillStyle=night.matches?'#142322':'#f2f7f6'
  fillRect.call(this,x,y,w,h)
  if(x===101 && y===191 && w===398){
   this.save()
   this.globalAlpha=1
   const light=this.createLinearGradient(x,0,x+w,0)
   for(const [offset,color] of [[0,'#14294846'],[.04,'#ffffff56'],[.1,'#ffffff08'],[.6,'#ffffff00'],[.92,'#27385a24'],[.98,'#ffffff57'],[1,'#16324533']])light.addColorStop(offset,color)
   this.fillStyle=light
   fillRect.call(this,x,y,w,h)
   this.restore()
  }
 }
 ctx.fillText=function(text,...args){
  const color=night.matches&&ink[this.fillStyle]
  if(color){this.save();this.fillStyle=color}
  fillText.call(this,text,...args)
  if(color)this.restore()
 }
}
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
const {sin,cos,min}=Math,k=zoom*min(c.width,c.height)/(hero?20.5:22)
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
if(b){g.globalAlpha*=1-fill;g.strokeStyle=night.matches?'#98b5b5':'#718788';g.lineWidth=k*.136;g.lineCap='round'
let t=Math.atan2(b[1]-y,b[0]-x)
for(let i=0;i<n;i++){let o=(i-(n-1)/2)*.21*k,u=o*sin(t),v=-o*cos(t)
g.beginPath();g.moveTo(x+u,y+v);g.lineTo(b[0]+u,b[1]+v);g.stroke()}
continue}
let r=k*(fill*{C:1.7,H:1.2,N:1.55,O:1.52}[e]+(1-fill)*(e==='H'?.26:.46))
if(fill>.05){
 const shade=g.createRadialGradient(x,y,r*.65,x,y,r*1.21)
 shade.addColorStop(0,'#06181952');shade.addColorStop(1,'#06181900')
 g.fillStyle=shade
 g.globalAlpha*=fill
 g.fillRect(x-r*1.21,y-r*1.21,r*2.42,r*2.42)
 g.globalAlpha/=fill
}
g.globalAlpha*=Math.min(1,.97+z*.025)
if(hero && intro && z<-3 && fill>.5){
 g.filter='blur('+Math.min(2.7,(-z-3)*.6*(fill-.5)*2)+'px)'
 g.drawImage(surface(e),x-r,y-r,2*r,2*r)
 g.filter='none'
}else g.drawImage(surface(e),x-r,y-r,2*r,2*r)}
g.globalAlpha=1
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
let pendingTouch
function grab(e){
 auto=false;schedule();holdView();cancelAnimationFrame(tween)
 tween=0;requestedZoom=zoom;c.setPointerCapture(e.pointerId);drag=e
}
c.onpointerdown=e=>{
 if(e.pointerType==='touch'){pendingTouch=e;return}
 grab(e)
}
c.onpointercancel=c.onpointerup=()=>{pendingTouch=null}
c.onlostpointercapture=()=>{drag=null;if(fill!==Number(space))move(view())}
c.onpointermove=e=>{
 if(pendingTouch && pendingTouch.pointerId===e.pointerId){
  const dx=Math.abs(e.clientX-pendingTouch.clientX),dy=Math.abs(e.clientY-pendingTouch.clientY)
  if(Math.max(dx,dy)<7)return
  pendingTouch=null
  if(dy>=dx)return
  c.dispatchEvent(new Event('molecule-drag',{bubbles:true}))
  grab(e)
 }
 if(drag){yaw+=(e.clientX-drag.clientX)*.012;pitch+=(e.clientY-drag.clientY)*.012;drag=e;draw()}}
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
 const detail=document.createElement('canvas')
 detail.className='detail'
 detail.setAttribute('aria-hidden','true')
 for(const ctx of [canvas.getContext('2d'),detail.getContext('2d')]){
 studio(ctx)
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
 }
 const panel=document.createElement('div')
 panel.innerHTML=`<div class="controls crops"></div><div class="lens"></div>
 <div class="controls transport"><button></button><input aria-label="${tr('演示进度','Playback position')}" type="range" min="0" max="1000" step="1"><output></output></div>
 <div class="controls stages"></div><div class="readings"></div>
 <p class="evidence"></p>
 <small>${tr('桌面版引擎实时绘制 · 点击粒子或化学式查看物质的量。播放进度不代表真实时间。','Live desktop engine · Select a particle or formula to track its amount. Playback does not measure reaction time.')}</small>`
 const box=panel.querySelector('.lens')
 box.append(canvas,detail)
 canvas.setAttribute('role','img')
 const control=panel.querySelector('input'),play=panel.querySelector('button'),out=panel.querySelector('output')
 const names=['MnO₄⁻','H₂O₂','H⁺','Mn²⁺','O₂','H₂O']
 const ids=Object.keys(engine.sample(0).amounts)
 // Sample the same model for the two traces. Both axes use the same mol scale.
 const plot=document.createElement('div')
 plot.className='traces'
 const traces=[0,4].map(index=>{
  const points=Array.from({length:101},(_,i)=>engine.sample(i/100).amounts[ids[index]])
  return {index,points}
 })
 const maxMol=Math.max(...traces.flatMap(t=>t.points))
 const yOf=n=>85-79*n/maxMol
 plot.innerHTML='<div></div><svg aria-hidden="true" viewBox="0 0 300 90" preserveAspectRatio="none">'+
  traces.map(({points},i)=>'<polyline class="trace'+i+'" points="'+points.map((n,x)=>(3*x)+','+yOf(n)).join(' ')+'"/>').join('')+
  '<line y1="0" y2="86"/><circle r="2.6" class="trace0"/><circle r="2.6" class="trace1"/></svg><small>0%　 ·　'+tr('播放位置','Playback')+'　 ·　100%</small>'
 box.append(plot)
 const graph=plot.querySelector('svg')
 for(const value of [0,1,2,3]){
  const tick=document.createElement('span')
  tick.textContent=value
  tick.style.top=(yOf(value)/90*100)+'%'
  graph.insertAdjacentHTML('afterbegin','<path d="M0 '+yOf(value)+'H300"/>')
  tick.className='axis'
  plot.append(tick)
 }
 const dots=plot.querySelectorAll('circle'),cursor=plot.querySelector('line')
 const stops=[[0,tr('起始','Start')],[.23,tr('气泡','Bubbles')],[.5,tr('中点','Halfway')],[.78,tr('生成物','Products')],[1,tr('终点','End')]]
 let layer=rx.clientWidth<540?1:0,selected=0,hits=[],resume
 const note=panel.querySelector('.evidence')
 // Match the backing store to the physical pixels, including fractional Windows scaling.
 let directing=!motion.matches
 let cssWidth=rx.getBoundingClientRect().width
 const draw=({progress,playing})=>{
  // An iris reveals the second native layer at exactly the same sample.
  const iris=directing?smooth((progress-.29)/.29):0
  const pullback=directing?smooth((progress-.81)/.19):0
  const view=directing?1:layer
  box.classList.toggle('guided',directing||!layer)
  const section=rx.closest('section')
  section.style.setProperty('--gain',motion.matches?1:smooth((progress-.52)/.28))
  section.classList.toggle('ledger',progress>.65)
  const span=directing?1-pullback*.5:1
  const width=Math.min(4096,Math.max(1,Math.round(cssWidth*devicePixelRatio*span)))
  const height=Math.round(width*475/(view?600:1200))
  canvas.style.width=span*100+'%'
  if(canvas.width!==width || canvas.height!==height){
   canvas.style.aspectRatio=view?'600 / 475':'1200 / 475'
   canvas.width=width
   canvas.height=height
  }
  const state=engine.draw(canvas,progress,view,motion.matches,ids[selected])
  hits=state.hits
  detail.hidden=!iris
  if(iris){
   if(detail.width!==width||detail.height!==height){detail.width=width;detail.height=height}
   detail.style.width=span*100+'%'
   detail.style.clipPath=iris===1?'none':'circle('+iris*86+'% at 50% 58%)'
   hits=engine.draw(detail,progress,2,false,ids[selected]).hits
  }
  const split=directing?pullback:(!layer?1:0)
  plot.hidden=split<.95
  if(!plot.hidden){
   const x=progress*300
   cursor.setAttribute('x1',x)
   cursor.setAttribute('x2',x)
   plot.firstChild.textContent=traces.map(({index},i)=>{
    const value=state.amounts[ids[index]]
    dots[i].setAttribute('cx',x)
    dots[i].setAttribute('cy',yOf(value))
    return (i?'┄ ':'━ ')+names[index]+'  '+value.toFixed(3)+' mol'
   }).join('　　 ')
  }
  canvas.style.transform=directing?'scale('+(1+.065*smooth(progress/.34)*(1-iris))+')':''
  if(directing)layer=pullback>.5?0:iris>.5?2:1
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
 night.addEventListener("change",refresh)
 const add=(selector,text,fn)=>{
  const b=document.createElement('button')
  b.textContent=text;b.onclick=fn
  panel.querySelector(selector).append(b)
  return b
 }
 const layers=[tr('双视图','Both'),tr('溶液','Solution'),tr('微观','Particles')].map((text,i)=>add('.crops',text,()=>{layer=i;refresh()}))
 const marks=stops.map(([p,text])=>add('.stages',text,()=>{line.pause();line.seek(p)}))
 const picks=names.map((name,i)=>add('.readings',name,()=>{selected=i;refresh()}))
 canvas.onclick=detail.onclick=e=>{
  const rect=e.target.getBoundingClientRect()
  const x=(e.clientX-rect.left)*canvas.width/rect.width,y=(e.clientY-rect.top)*canvas.height/rect.height
  const hit=hits.find(h=>Math.hypot(h.x-x,h.y-y)<=h.radius)
  if(!layer && cssWidth<540){
   const side=directing?(e.target===detail?2:1):(x<canvas.width/2?1:2)
   if(side===2 && hit)selected=ids.indexOf(hit.speciesId)
   layers[side].click()
   return
  }
  if(hit && (e.target===detail||!directing))picks[ids.indexOf(hit.speciesId)].click()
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
  directing=true
  rejoin.disabled=true
  follow(p)
 },reset=>{
  cancelAnimationFrame(pending)
  directing=false
  if(reset){layer=cssWidth<540?1:0;line.seek(.5)}else refresh()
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
const compact=matchMedia('(max-width:900px)')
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
  if(event.target.closest('input') || (root!==rx && event.target.tagName==='CANVAS' && event.pointerType!=='touch'))stop()
 },true)
 root.addEventListener('molecule-drag',stop)
 root.addEventListener('keydown',event=>{
  if(event.key!=='Tab' && event.target.matches('button,input,canvas'))stop()
 },true)
 root.addEventListener('click',event=>{
  if(event.target.tagName==='CANVAS')return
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
  const narrow=compact.matches && travel>0
  const start=innerHeight*(narrow ? .61 : .85)
  const p=Math.min(1,Math.max(0,(start-box.top)/(start-top+travel*(narrow ? .86 : 1))))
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

// A schematic, not a live tool log. The nodes are the same native disclosures.
const nodes=[...document.querySelectorAll('#tech details')]
const route=nodes[0].parentElement
const diagrams=[
 'M3 4h18v13H9l-5 4V4 M7 9h10 M7 12h6',
 'M4 4h6v6H4z M14 14h6v6h-6z M10 7h7v7 M14 11l3 3 3-3',
 'M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6 M4 12c0 5 16 5 16 0',
 'M12 2l8 3v7q0 6-8 10-8-4-8-10V5z M8 12l3 3 5-6',
 'M2 4h20v13H2z M12 17v4 M8 21h8 M6 13l4-4 3 2 4-4'
]
nodes.forEach((n,i)=>{
 n.firstElementChild.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" stroke-width="1.6" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="'+diagrams[i]+'"/></svg>')
})
route.classList.add('route')
function connect(){
 const middle=innerHeight*.64
 const ys=nodes.map(n=>{const r=n.firstElementChild.getBoundingClientRect();return r.top+r.height/2})
 const length=ys.at(-1)-ys[0]
 route.style.setProperty('--length',length+'px')
 route.style.setProperty('--top',ys[0]-route.getBoundingClientRect().top+'px')
 route.style.setProperty('--trace',motion.matches?1:Math.min(1,Math.max(0,(middle-ys[0])/Math.max(1,length))))
 nodes.forEach((node,i)=>node.classList.toggle('visited',motion.matches||ys[i]<=middle))
}
exhibits.push(connect)
new ResizeObserver(scrollScene).observe(route)
const divider=$('.compare input')
function compare(){
 divider.parentElement.style.setProperty('--cut',divider.value+'%')
 divider.setAttribute('aria-valuetext','v5 '+divider.value+'% · 6.1 '+(100-divider.value)+'%')
}
divider.oninput=compare
compare()
