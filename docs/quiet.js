const $=s=>document.querySelector(s),en=document.documentElement.lang==='en',rm=matchMedia('(prefers-reduced-motion: reduce)'),clip=x=>Math.max(0,Math.min(1,x))
const path=$('#path'),route=$('.route'),nodes=[...route.children],icons=[
 'M3 4h18v13H9l-5 4V4 M7 9h10 M7 12h6',
 'M4 4h6v6H4z M14 14h6v6h-6z M10 7h7v7 M14 11l3 3 3-3',
 'M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6 M4 12c0 5 16 5 16 0',
 'M12 2l8 3v7q0 6-8 10-8-4-8-10V5z M8 12l3 3 5-6',
 'M2 4h20v13H2z M12 17v4 M8 21h8 M6 13l4-4 3 2 4-4'
]

path.querySelector('small').remove()
const intro=document.createElement('div'),steps=document.createElement('div')
intro.innerHTML=en?'<h2>From a question to a result you can check.</h2><p>The model interprets the request. Scientific tools compute and verify the result.</p>':'<h2>从一句话，到<br>可核验的演示。</h2><p>语言模型理解教学需求，<br>科学工具负责计算与核验。</p>'
intro.innerHTML+='<a href="https://github.com/The-Bluebu/microchem-desktop">GitHub ↗</a>　<a href="2026/architecture.html#'+(en?'en':'zh')+'">'+(en?'Technical notes':'技术说明')+' ↗</a>'
steps.append(path.querySelector('.choices'),route);path.replaceChildren(intro,steps)
nodes.forEach((d,i)=>{
 let h=d.firstElementChild
 h.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path pathLength="1" d="'+icons[i]+'"/></svg><b>'+h.textContent.slice(0,2)+'</b>'+h.textContent.slice(2).trim()
 let anim,want=false
 h.onclick=e=>{
 if(rm.matches)return
 e.preventDefault();let a=d.offsetHeight;want=anim?!want:!d.open;anim?.cancel();d.open=true
 let b=want?d.offsetHeight:h.offsetHeight+1
 anim=d.animate([{height:a+'px',overflow:'hidden'},{height:b+'px',overflow:'hidden'}],{duration:300,easing:'cubic-bezier(.2,0,0,1)'})
 anim.onfinish=()=>{d.open=want;anim=null;update()}
 }
})
const article=$('article'),paras=[...article.querySelectorAll('p')],end=document.createElement('div'),scene=document.createElement('div'),body=document.createElement('div'),sign=document.createElement('div')
end.className='last';scene.className='still';body.className='memory';sign.className='signature'
body.append(...paras.slice(-5,-3));sign.append(...paras.slice(-3));scene.append(body,sign);end.append(scene);article.append(end)
const progress=new Map()
let pending=0,elapsed=0,start=0,done=false,timer=0,lastY=scrollY
function finish(){
 if(done)return;done=true;cancelAnimationFrame(timer);end.classList.add('final')
}
function pause(){start=0;cancelAnimationFrame(timer)}
function update(){
 pending=0
 let r=route.getBoundingClientRect()
 if(r.top<innerHeight&&r.bottom>0){
 let y=innerHeight*.56-r.top
 nodes.forEach((d,i)=>{let a=d.offsetTop+30,b=nodes[i+1]?.offsetTop+30
 let p=rm.matches?1:clip((y-a)/(b-a||1));d.style.setProperty('--filled',p);d.classList.toggle('passed',rm.matches||y>=a)})
 }
 if(rm.matches){pause();return}
 let a=article.getBoundingClientRect(),h=innerHeight
 if(a.top<h){
 for(let [i,p] of paras.slice(0,23).entries()){
 if(progress.get(p)===1)continue
 let rect=p.getBoundingClientRect()
 if(rect.top>h)break
 let value=clip((h*.99-rect.top)/(rect.height+h*.17))
 if(value<=(progress.get(p)||0))continue
 progress.set(p,value)
 p.style.maskImage=value===1?'none':'linear-gradient(174deg,#000 '+(value*140-40)+'%,#0009 '+value*140+'%)'
 }
 }
 let box=end.getBoundingClientRect(),at=box.top<=4&&box.bottom>=h-6&&scene.offsetHeight<=h+4
 if(done){end.classList.toggle('back',box.top>10);return}
 if(!at||document.hidden||scrollY<lastY-1)pause()
 else if(box.top< -Math.max(12,(box.height-h)*.72)&&start)finish()
 else if(!start){start=performance.now();function wait(now){
 if(document.hidden||!start){pause();return}
 const dt=now-start;start=now
 if(dt>0&&dt<500)elapsed+=dt
 if(elapsed>=10000){if(end.getBoundingClientRect().top<=4)finish();else pause()}
 else timer=requestAnimationFrame(wait)
 }
 timer=requestAnimationFrame(wait)}
 lastY=scrollY
}
function schedule(){if(!pending)pending=requestAnimationFrame(update)}
addEventListener('scroll',schedule,{passive:true});addEventListener('resize',schedule)
document.addEventListener('visibilitychange',()=>document.hidden?pause():update())
rm.addEventListener('change',update);document.fonts.ready.then(update)
new ResizeObserver(schedule).observe(article);update()
