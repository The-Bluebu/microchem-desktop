import {ledger} from './ledger.js'
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],en=document.documentElement.lang==='en',reduced=matchMedia('(prefers-reduced-motion: reduce)')
function near(e,fn){let ob=new IntersectionObserver(([r])=>{if(r.isIntersecting){ob.disconnect();fn()}},{rootMargin:'340px'});ob.observe(e)}
all('.model').forEach(el=>near(el,async()=>{try{(await import('./native.js')).mount(el)}catch(e){console.error(e);el.querySelectorAll('.tabs,.tools,.maps').forEach(x=>x.remove());el.classList.remove('ready');el.querySelector('.native')?.remove();el.querySelector('canvas')?.remove()}}))
all('.film').forEach(f=>{
 let btns=[...f.querySelectorAll('button')],img=f.querySelector('img')
 btns.forEach((b,i)=>b.onclick=()=>{
 btns.forEach(x=>x.ariaPressed=String(x===b));img.src=b.dataset.src+'.webp';img.alt=b.textContent;img.parentElement.href=img.src
 f.querySelectorAll('p').forEach((x,j)=>x.hidden=i!==j)
 if(!reduced.matches)img.animate([{clipPath:'inset(0 12% 0 0 round 16px)',opacity:.65},{clipPath:'inset(0 round 16px)',opacity:1}],{duration:360,easing:'ease-out'})
 })
})
$('.lang').onclick=e=>e.currentTarget.hash=location.hash
let links=all('nav a[href^="#"]').slice(1)
function scroll(){
 const y=innerHeight*.45,active=links.filter(a=>$(a.hash).getBoundingClientRect().top<y).pop()
 for(let a of links)a.toggleAttribute('aria-current',a===active)
 
}
addEventListener('scroll',scroll,{passive:true});scroll()
near($('#rx'),()=>{
 let s=document.createElement('script');s.src='2026/reaction.js'
 s.onload=()=>{
 let time=0,r=$('#rx input'),btn=$('#play'),active=false,engine=window.MicrochemReaction
 const lens=$('#rx .lens'),base=$('#reaction'),second=document.createElement('canvas');let id=Object.keys(engine.sample(0).amounts)[0]
 second.width=1200;second.height=950;second.className='micro';lens.append(second)
 $('#rx>strong')?.remove();const report=ledger(engine,lens,r,en,k=>{id=k;render()})
 let last=-1
 $('#rx').seek=p=>{r.value=Math.round(p*1000);if(+r.value!==last)render()}
 function render(){
 last=+r.value;const p=last/1000,guided=lens.closest('.guided')&&!lens.closest('.held')&&!reduced.matches
 const rise=x=>{let a=Math.min(1,Math.max(0,x));return a*a*(3-2*a)}
 const reveal=rise((p-.25)/.21),split=rise((p-.67)/.25)
 report(p);const scale=Math.min(1.6,Math.max(1,lens.clientWidth*devicePixelRatio/1800)),w=Math.round(scale*(guided?1200:1800));if(second.width!==Math.round(scale*1200)){second.width=Math.round(scale*1200);second.height=Math.round(scale*950)}
 if(base.width!==w){base.width=w;base.height=Math.round(scale*(guided?950:713))}
 engine.draw(base,p,guided?1:0,reduced.matches,id)
 second.hidden=!guided||!reveal
 if(!second.hidden){engine.draw(second,p,2,false,id);second.style.clipPath='circle('+reveal*76+'% at 50% 52%)'}
 lens.style.setProperty('--split',guided?split:1)
 lens.classList.toggle('immersive',!!guided)
 $('#rx output').value=Math.round(r.value/10)+'%'}
 $('#rx').refresh=()=>{last=-1;render()}
 function stop(){active=false;cancelAnimationFrame(time);btn.textContent=en?'Play':'播放'}
 function run(){if(active)return stop();active=true;btn.textContent=en?'Pause':'暂停';if(+r.value===1000)r.value=0;let start=performance.now()-r.value*14
 function tick(t){r.value=Math.min(1000,(t-start)/14);render();if(+r.value>=1000)stop();else time=requestAnimationFrame(tick)}
 time=requestAnimationFrame(tick)}
 r.oninput=()=>{stop();render()};btn.onclick=run;render();window.dispatchEvent(new Event('scroll'))
 new IntersectionObserver(([e])=>{if(!e.isIntersecting)stop()}).observe(r)
 };document.head.append(s)
})
const d=await (await fetch('acid.json')).json(),r=$('#acid input'),svg=$('#acid svg'),x=v=>34+v*9,y=p=>246-p*16
let grid=''
for(let i=0;i<=14;i+=2)grid+='<path stroke="var(--line)" d="M34 '+y(i)+'h450"/><text x="8" y="'+(y(i)+4)+'">'+i+'</text>'
for(let i=0;i<=50;i+=10)grid+='<text x="'+(x(i)-6)+'" y="268">'+i+'</text>'
svg.innerHTML='<g font-size="12" fill="currentColor">'+grid+'<text x="5" y="13">pH</text><text x="448" y="233">mL</text></g><polyline fill="none" stroke="var(--green)" stroke-width="2.8" points="'+d.map(([v,p])=>x(v)+','+y(p)).join(' ')+'"/><path fill="none" stroke="currentColor" stroke-dasharray="3 4"/><circle r="6" fill="var(--green)"/><circle r="7" fill="none" stroke="currentColor" visibility="hidden"/>'
r.max=d.length-1
function draw(){let [v,p,a]=d[r.value],X=x(v),Y=y(p)
svg.lastChild.previousSibling.setAttribute('cx',X);svg.lastChild.previousSibling.setAttribute('cy',Y);svg.querySelector(':scope > path').setAttribute('d','M34 '+Y+'H'+X+'V246')
$('.plot output').value=p.toFixed(3);$('#acid .tools output').value=v.toFixed(3)+' mL';r.setAttribute('aria-valuetext',v+' mL')
$('.bar').style.setProperty('--a',a*100+'%');$('.plot label').textContent='CH₃COO⁻ '+(100*a).toFixed(2)+'%　 CH₃COOH '+(100*(1-a)).toFixed(2)+'%'
$('.plot p').textContent=v===25?(en?'Acetate hydrolysis makes the solution basic.':'乙酸根水解生成 OH⁻，溶液呈碱性。'):v===12.5?'pH ≈ pKₐ':v>25?(en?'NaOH in excess':'NaOH 过量'):(en?'Before equivalence':'尚未到达等当点')
 all('[data-v]').forEach(b=>b.ariaPressed=String(+b.dataset.v===v))}
$('#acid').seek=p=>{r.value=Math.round((d.length-1)*p);draw()};r.oninput=draw;all('[data-v]').forEach(b=>b.onclick=()=>{r.value=d.findIndex(a=>a[0]===+b.dataset.v);draw()});$('[data-v="12.5"]').click()
$('#pin').onclick=e=>{let c=svg.lastChild,[v,p]=d[r.value],hide=c.getAttribute('visibility')==='visible';c.setAttribute('visibility',hide?'hidden':'visible');c.setAttribute('cx',x(v));c.setAttribute('cy',y(p));e.target.textContent=hide?(en?'Pin':'固定对照'):v+' mL · pH '+p.toFixed(3)+' ×'}

import './more.js'

const clamp=x=>Math.max(0,Math.min(1,x)),chapters=all('section[id]'),line=document.createElement('div')
line.className='reader';$('header').append(line)
let moved=false
function motionFrame(){
 moved=false;let h=innerHeight
 line.style.transform='scaleX('+clamp(scrollY/(document.documentElement.scrollHeight-h))+')'
 if(reduced.matches)return
 for(let block of chapters){
 let rect=block.getBoundingClientRect();if(rect.bottom<0||rect.top>h+20)continue
 block.style.setProperty('--entry',0)
 }}
addEventListener('scroll',()=>{if(!moved){moved=true;requestAnimationFrame(motionFrame)}},{passive:true});motionFrame()

await import('./direct.js')

await import('./finish.js')

await import('./replay.js')
await import('./quiet.js')
