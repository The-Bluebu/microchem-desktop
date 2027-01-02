const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],en=document.documentElement.lang==='en',t=(a,b)=>en?b:a,rm=matchMedia('(prefers-reduced-motion: reduce)')
const nav=$('nav'),header=$('header'),letter=$('article'),links=all('nav a[href^="#"]').slice(1)
const add=(el,pos,html)=>el.insertAdjacentHTML(pos,html)
add(nav,'beforeend','<i></i><button id="menu" aria-expanded="false">'+t('菜单','Menu')+'</button>')
let menu=$('#menu')
const tray=document.createElement('div')
tray.id='sections';menu.after(tray);tray.append(...links)
menu.setAttribute('aria-controls',tray.id)
nav.addEventListener('focusout',e=>{if(e.relatedTarget&&!nav.contains(e.relatedTarget))toggle(false)})
matchMedia('(max-width:850px)').addEventListener('change',()=>toggle(false))
function toggle(on){nav.classList.toggle('expanded',on);menu.ariaExpanded=String(on);if(on)links[0].focus({preventScroll:true})}
menu.onclick=()=>toggle(menu.ariaExpanded==='false')
document.addEventListener('click',e=>{if(e.target!==menu)toggle(false)})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.ariaExpanded==='true'){toggle(false);menu.focus()}})
letter.id='letter'
function track(){
 let read=letter.getBoundingClientRect().top<innerHeight*.44
 header.classList.toggle('reading',read);letter.classList.toggle('entered',read);header.classList.toggle('tight',scrollY>90)
 let cur=read?null:links.filter(a=>$(a.hash).getBoundingClientRect().top<innerHeight*.48).pop()
 let line=$('nav i');line.style.width=cur?cur.offsetWidth+'px':'0';line.style.transform='translateX('+(cur?.offsetLeft||0)+'px)'
 if(read)links.forEach(a=>a.removeAttribute('aria-current'))
}
addEventListener('scroll',track,{passive:true});addEventListener('resize',track);track()
let saved
function exit(){
 if(!saved)return
 let [el,b,y]=saved;saved=null;el.classList.remove('immersed');b.textContent=t('全屏观察','Full screen');document.body.classList.remove('locked');scrollTo({top:y,behavior:'instant'});b.focus({preventScroll:true});dispatchEvent(new Event('resize'))
}
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)exit()})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.fullscreenElement)exit()})
export function wide(el){
 const b=document.createElement('button');b.className='wide';b.textContent=t('全屏观察','Full screen');el.prepend(b)
 b.onclick=async()=>{if(saved){if(document.fullscreenElement)await document.exitFullscreen();exit();return}
 el.querySelector('.guided .narrator button[aria-pressed=true],.guided .narrator button:not([aria-pressed])')?.click()
 saved=[el,b,scrollY];el.classList.add('immersed');document.body.classList.add('locked');b.textContent=t('退出全屏','Exit');try{await el.requestFullscreen()}catch{}el.scrollTop=0;b.focus();dispatchEvent(new Event('resize'))}
}
for(const id of ['#chem','#rx','#acid','#quantum'])wide($(id))
const repo='https://github.com/The-Bluebu/microchem-desktop',sha='9d013be7060e8bba870763bb20c867aef9fe41d19614d02035acdab284693d48'
const steps=(labels)=>'<div class="choices">'+labels.map((s,i)=>'<button aria-pressed="'+(!i)+'">'+s+'</button>').join('')+'</div>'
function choose(el,cb){let a=[...el.querySelectorAll('.choices button')];a.forEach((b,i)=>b.onclick=()=>{a.forEach(x=>x.ariaPressed=String(x===b));cb(i)});a[0].click()}
add($('#years'),'beforebegin','<section id="path"><small>09b　 /　 METHOD</small><h2>'+t('答案是怎样得到的？','How is a result checked?')+'</h2>'+steps(t(['反应动画','分子结构'],['Reaction','Structure']))+'<div class="route">'+t(['课堂问题','Agent 规划','工具与数据','计算与核验','画布与复核'],['Question','Plan','Tools and data','Computation','Review']).map((x,i)=>'<details><summary>0'+(i+1)+'　'+x+'</summary><p></p></details>').join('')+'</div></section>')
const paths=t([['在酸性条件下，高锰酸根和过氧化氢如何反应？','确认酸性介质与产物，选择反应演示。','将物种和系数交给计量工具。','核对原子数、净电荷与形式电子收支。','暂停比较溶液和粒子。示意进度不能当作速率。'],['紫杉醇的氮在哪里？','核对分子身份，再选择三维结构工具。','PubChem CID 36314 · RDKit 计算构象。','核对分子式与氮原子的邻接关系。','旋转、测距并检查构象依赖性。']], [['How does permanganate react with peroxide in acid?','Check the medium and products.','Pass species and coefficients to the stoichiometry tools.','Check atoms, charge and formal electron balance.','Compare views. Playback is not kinetics.'],['Where is nitrogen in paclitaxel?','Check identity and select 3D tools.','PubChem CID 36314 · RDKit conformer.','Check formula and nitrogen neighbors.','Rotate and measure. Geometry depends on the conformer.']])
choose($('#path'),i=>all('.route p').forEach((x,j)=>x.textContent=paths[i][j]))
all('.route details').forEach((d,i)=>d.ontoggle=()=>{if(d.open)all('.route details').forEach((a,j)=>a.classList.toggle('visited',j<=i))})
add($('#years h2'),'afterend','<div id="history">'+steps(['2026 · Library 01','2027 · '+'Science 01'])+'<div class="wipe"><img src="0.webp" alt="2027"><img src="2026/home.png" alt="2026"><input aria-label="'+t('拖动比较版本','Compare versions')+'" type="range"></div><p>'+t('拖动分界线，对照公开版首页与新版滴定工作区。','Drag to compare the public home screen and the Science 01 titration workspace.')+'</p></div>')
let slide=$('.wipe input');slide.oninput=()=>$('.wipe').style.setProperty('--split',slide.value+'%')
choose($('#history'),i=>{slide.value=i?0:100;slide.oninput()});slide.value=50;slide.oninput()
add($('#get .cta'),'beforebegin','<div id="guide">'+steps(t(['01 经典工作台','02 配置助手','03 第一节课'],['01 Classic','02 API setup','03 First lesson']))+'<p></p><img loading="lazy" alt="Microchem"><blockquote id="prompt">'+t('展示水分子，并测量 H—O—H 键角。','Show water and measure its H–O–H angle.')+'</blockquote><button data-copy="prompt">'+t('复制问题','Copy prompt')+'</button></div>')
choose($('#guide'),i=>{$('#guide img').src=['resource.webp','2026/settings.png','2026/pair.webp'][i];$('#guide p').textContent=t(['安装后从开始菜单打开程序，从经典工作台浏览本地资源。','进入模型设置，填写自己的 DeepSeek API Key。','把下方问题发给助手，核对参考键角约 104.5°。'],['Open Microchem from Start and use Classic for local resources.','Enter your DeepSeek API key in settings.','Ask the assistant and check against about 104.5°.'])[i]})
add($('#get .cta'),'afterend','<output role="status"></output><details><summary>SHA-256　·　EXE / ZIP</summary>EXE <code id="setupHash" style="overflow-wrap:anywhere">c8bedc8e44105afc3d9fe3a767c7e30c914f8af64aa8a2b92ca89357458018bd</code> <button data-copy="setupHash">'+t('复制','Copy')+'</button><br>ZIP <code id="hash">'+sha+'</code> <button data-copy="hash">'+t('复制','Copy')+'</button></details><a href="'+repo+'/issues">'+t('反馈问题','Feedback')+' ↗</a>')
$('#get .cta').onclick=()=>$('#get output').textContent=t(' 已请求下载，请检查浏览器下载列表。',' Check browser downloads.')
all('[data-copy]').forEach(b=>{let label=b.textContent;b.onclick=async()=>{let x=$('#'+b.dataset.copy);try{await navigator.clipboard.writeText(x.textContent);b.textContent=t('已复制','Copied')}catch{getSelection().selectAllChildren(x);b.textContent=t('请手动复制','Copy selection')}setTimeout(()=>b.textContent=label,2200)}})
add($('#years'),'beforeend','<a href="'+repo+'/releases">'+t('发行记录与历史下载','Releases and downloads')+' ↗</a>')
add($('#get'),'afterend','<blockquote class="voice">'+t('“没有动画，很抽象。”','“Without animation, it feels abstract.”')+'</blockquote>')
document.addEventListener('visibilitychange',()=>{if(document.hidden)for(let b of all('#play,#auto'))if(['Pause','暂停'].includes(b.textContent))b.click()})

import {compare} from './pair.js';compare(wide,t)
