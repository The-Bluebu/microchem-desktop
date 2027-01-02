const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],en=document.documentElement.lang==='en',rm=matchMedia('(prefers-reduced-motion: reduce)'),cl=x=>Math.min(1,Math.max(0,x)),ease=x=>cl(x)**2*(3-2*cl(x)),word=(a,b)=>en?b:a
function wrap(first,last,cls){
 const box=document.createElement('div');box.className=cls;first.before(box)
 for(let el=first;el;){let next=el.nextSibling;box.append(el);if(el===last)break;el=next}
 return box
}
const hero=$('.herofig'),dial=document.createElement('div')
dial.className='dial';dial.ariaHidden=true
dial.innerHTML='<svg viewBox="0 0 500 500"><g fill="none" stroke="currentColor"><circle cx="250" cy="250" r="227" stroke-opacity=".3" stroke-width=".55"/>'+Array.from({length:120},(_,i)=>'<path transform="rotate('+i*3+' 250 250)" d="M250 23v'+(i%10?3:10)+'" stroke-width="'+(i%10?.6:1.2)+'"/>').join('')+'<path d="M23 250a227 227 0 0 1 227-227" stroke-width="2"/></g></svg>'
hero.querySelector('.glass').append(dial)
const rx=$('#rx'),lens=wrap($('#reaction'),$('#reaction'),'lens')
const frames=all('#agent [data-src]'),stages=[]
function story(id,start,end,lines,meters,action){
 let section=$('#'+id),deck=wrap($(start),$(end),'deck'),track=wrap(deck,deck,'track')
 let row=document.createElement('div');row.className='narrator';row.innerHTML='<span></span><strong></strong><button type="button">'+word('跟随滚动','Follow scroll')+'</button>'
 deck.prepend(row)
 let follow=row.querySelector('button'),step=-1,manual=false,prev=-1
 function toggle(v){manual=v;deck.classList.toggle('held',v);section.refresh?.();follow.ariaPressed=String(!v);follow.textContent=v?word('恢复联动 ↻','Resume ↻'):word('手动操作','Take control');prev=-1}
 function cue(i){
 if(step===i)return;step=i;row.querySelector('span').textContent='0'+(i+1)+' / 0'+lines.length
 let title=row.querySelector('strong');title.textContent=lines[i]
 if(!rm.matches)title.animate([{transform:'translateY(8px)',opacity:.2},{transform:'none',opacity:1}],{duration:320,easing:'ease-out'})
 }
 function take(e){if(e.type==='keydown'&&e.key==='Tab')return;if(e.isTrusted&&e.target!==follow&&e.target.closest('button,input,a')){toggle(true);if(id==='rx')section.style.setProperty('--focus','0')}}
 for(let event of ['pointerdown','keydown','click','input'])deck.addEventListener(event,take,true)
 follow.onclick=()=>{toggle(!manual);if(!manual){if(id==='rx'&&['Pause','暂停'].includes($('#play').textContent))$('#play').click();if(id==='agent'&&['Pause','暂停'].includes($('#auto').textContent))$('#auto').click()}update()}
 function size(){
 let h=deck.offsetHeight,top=$('header').offsetHeight+10
 let fit=h+top<innerHeight-4&&!rm.matches
 track.classList.toggle('guided',fit);section.refresh?.()
 track.style.setProperty('--top',Math.max(top,(innerHeight-h+top)/2)+'px')
 track.style.setProperty('--travel',fit?Math.round(innerHeight*meters)+'px':'0px')
 }
 let ob=new ResizeObserver(size);ob.observe(deck);window.addEventListener('resize',size);rm.addEventListener('change',size);size()
 function update(){
 let rect=track.getBoundingClientRect()
 if(rect.bottom<0||rect.top>innerHeight)return
 let travel=track.offsetHeight-deck.offsetHeight
 if(!travel||manual){
 let i=id==='agent'?frames.findIndex(x=>x.ariaPressed==='true'):id==='rx'?[150,400,600,800].filter(x=>x<=+$('#rx input').value).length:Number($('#acid input').value)/$('#acid input').max<.5?0:Number($('#acid input').value)/$('#acid input').max===.5?1:2
 cue(Math.max(0,i));return}
 let p=cl((parseFloat(track.style.getPropertyValue('--top'))-rect.top)/travel)
 if(prev===p&&id!=='rx')return
 prev=p;deck.style.setProperty('--read',p);cue(action(p))
 }
 stages.push(update)
 deck.addEventListener('click',update);deck.addEventListener('input',update)
}
story('rx','.lens','#rx .tools',en?['Initial mixture','Oxygen evolves','Track amounts','Formal electron balance','Check conservation']:['起始溶液','褪色与氧气逸出','微观计量','形式电子收支','核对守恒'],1.7,p=>{
 rx.seek?.(p)
 let focus=ease((p-.74)/.26),side=ease((p-.23)/.36)
 rx.style.setProperty('--focus',1-focus);rx.style.setProperty('--side',side)
 return [.15,.4,.6,.8].filter(x=>x<=p).length
})
story('acid','#acid .plot','#acid .tabs',en?['Before equivalence','At equivalence','Excess base']:['从弱酸到缓冲区','等当点 · 乙酸根水解','继续滴加 · 强碱过量'],1.25,p=>{
 let x=p<.44?.5*ease(p/.44):p<.6?.5:.5+.5*ease((p-.6)/.4)
 $('#acid').seek(x);return x===.5?1:x<.5?0:2
})
const exhibits=all('#work figure,#infer figure,#kin .plot,.quant,.struct,#years,article'),kin=$('#kin')
let held=false,frame=0
const quantum=$('.quant'),plane=$('.plane')
let lastPlane=-1
function sweep(){
 if(!quantum.scan||rm.matches)return
 const rect=quantum.getBoundingClientRect(),u=cl((innerHeight-rect.top)/(innerHeight+rect.height))
 if(u<=0||u>=1)return
 const tick=Math.round(u*18)
 if(lastPlane!==tick){lastPlane=tick;quantum.scan((tick-9)*6)}
}

kin.addEventListener('pointerdown',()=>held=true);kin.addEventListener('keydown',()=>held=true)
function draw(){
 frame=0;let h=innerHeight
 if(rm.matches)return
 let u=cl(scrollY/h)
 if(u<1){dial.style.transform='rotate('+(-45+u*160)+'deg) scale('+(1+u*.27)+')';hero.turn?.(u*95)}
 for(let el of exhibits){
 let rect=el.getBoundingClientRect();if(rect.top>h||rect.bottom<0)continue
 let p=cl((h-rect.top)/(h*.72)),s=ease(p)
 el.style.setProperty('--lift',1-s)
 if(el.matches('.struct'))el.explore?.(cl((h-rect.top)/(h+rect.height)));else if(el.matches('.quant'))el.turn?.((s-1)*80)
 if(el.matches('.plot')&&!held)kin.seek?.(cl((h-rect.top)/(h*.96)))
 }
 sweep();stages.forEach(f=>f())
}
function schedule(){if(!frame)frame=requestAnimationFrame(draw)}
addEventListener('scroll',schedule,{passive:true});addEventListener('resize',schedule);new ResizeObserver(schedule).observe(document.body);schedule()
for(let d of all('details')){
 const head=d.querySelector('summary');let anim,target
 head.onclick=e=>{
 if(rm.matches)return
 e.preventDefault()
 const a=d.getBoundingClientRect().height
 target=anim?!target:!d.open
 anim?.cancel();d.open=true
 const b=target?d.offsetHeight:head.offsetHeight+parseFloat(getComputedStyle(d).borderTopWidth)
 anim=d.animate([{height:a+'px',overflow:'hidden'},{height:b+'px',overflow:'hidden'}],{duration:350,easing:'cubic-bezier(.22,.78,.28,1)'})
 anim.onfinish=()=>{d.open=target;anim=null}
 }
}

// Move selection between related controls without moving the labels.
for(const tabs of all('.tabs')){
 const marker=document.createElement('i')
 marker.className='marker';marker.ariaHidden=true;tabs.prepend(marker)
 const place=()=>{
 const b=tabs.querySelector('[aria-pressed=true]')
 marker.hidden=!b
 if(!b)return
 const box=b.getBoundingClientRect(),root=tabs.getBoundingClientRect()
 marker.style.width=box.width+'px';marker.style.height=box.height+'px'
 marker.style.transform='translate('+(box.x-root.x)+'px,'+(box.y-root.y)+'px)'
 }
 new MutationObserver(place).observe(tabs,{attributes:true,attributeFilter:['aria-pressed'],subtree:true})
 new ResizeObserver(place).observe(tabs);place()
}
for(const nav of all('nav a[href^="#"]')){
 nav.addEventListener('click',()=>{
 const h=nav.hash&&$(nav.hash)?.querySelector('h2')
 if(!h||rm.matches)return
 h.animate([{letterSpacing:'-.075em',transform:'translateY(14px)'},{letterSpacing:'-.045em',transform:'none'}],{delay:300,duration:640,easing:'cubic-bezier(.18,.76,.26,1)'})
 })
}
const sheet=$('#cards')
for(const item of sheet.querySelectorAll('img')){
 item.tabIndex=0;item.setAttribute('role','button')
 const show=()=>{
 let pop=document.createElement('dialog'),pic=new Image(),caption=document.createElement('p'),exit=document.createElement('button')
 pic.src=item.src;pic.alt=item.alt;caption.textContent=item.alt;exit.textContent=word('关闭','Close')
 pop.append(pic,caption,exit);document.body.append(pop);pop.showModal()
 exit.onclick=()=>pop.close()
 pop.onclick=e=>{if(e.target===pop)pop.close()}
 pop.onclose=()=>{pop.remove();item.focus({preventScroll:true})}
 if(!rm.matches){let a=item.getBoundingClientRect(),b=pic.getBoundingClientRect()
 pic.animate([{transform:'translate('+(a.x+a.width/2-b.x-b.width/2)+'px,'+(a.y+a.height/2-b.y-b.height/2)+'px) scale('+a.width/b.width+')'},{transform:'none'}],{duration:410,easing:'cubic-bezier(.16,.82,.28,1)'})}
 }
 item.onclick=show;item.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show()}}
}