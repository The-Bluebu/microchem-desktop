import {setup} from './experiment.js'
const en=document.documentElement.lang==='en',t=(a,b)=>en?b:a,rm=matchMedia('(prefers-reduced-motion: reduce)'),cl=x=>Math.min(1,Math.max(0,x))
const root=document.querySelector('#agent'),q=s=>root.querySelector(s)
const scenes=t(['提出课堂问题','建立滴定模型','切换分布横轴','追问与手动改参','保存课件','重开后继续','跨模型观察'],['Ask','Model','Change axis','Follow up & adjust','Save','Reopen','Switch models'])
const prompts=t(['取 32 mL 0.01 M 乙酸，用 0.016 M NaOH 滴定，最多 40 mL，25°C 四视图联动，停在 6 mL。','只把分布曲线横轴切到滴加体积，沿用画布上的投料。','现在停到 12 mL，不改其余参数。','只把位置改到 18 mL。','只把横轴改为 pH','回到 He⁺ 的 6pₓ 轨道。'],['Titrate 32 mL of 0.01 M acetic acid with 0.016 M NaOH at 25°C. Link four views up to 40 mL and stop at 6 mL.','Plot the fractions against volume. Keep the amounts.','Stop at 12 mL. Keep other settings.','Move to 18 mL only.','Switch the axis back to pH.','Return to the He⁺ 6pₓ orbital.'])
q('p').textContent=t('真实验收案例重演 · 本页本地计算，未连接 AI。','Reconstructed from desktop tests · local calculations, no live AI.')
q('.film').remove();q('.pager').remove()
const track=document.createElement('div');track.className='sequence'
q('details').before(track)
track.innerHTML='<div class="studio"><div class="stage"><div class="ask"><span></span><kbd>↵</kbd></div><canvas role="img" aria-label="'+t('滴定与氦离子轨道演示','Titration and helium ion orbital')+'"></canvas><div class="savekeys"><kbd>Ctrl</kbd> + <kbd>S</kbd></div><div class="folder"></div></div><div class="transport"><button class="run"></button><select aria-label="'+t('场景','Scene')+'">'+scenes.map((v,i)=>'<option value="'+i+'">'+v+'</option>').join('')+'</select><input type="range" min="0" max="7000" aria-label="'+t('演示进度','Position')+'"><button class="again" aria-label="'+t('重播','Replay')+'">↺</button><button class="link"></button></div></div>'
q('details').insertAdjacentHTML('beforebegin','<details class="proof"><summary>'+t('核对桌面验收原图与计算条件','Desktop evidence and assumptions')+'</summary><p>'+t('25 °C 理想稀溶液，乙酸 Kₐ = 1.8 × 10⁻⁵。点阵表示酸与共轭碱的比例。节选省略中间追问，时长仅为演示。','Ideal dilute solution at 25 °C. Kₐ = 1.8 × 10⁻⁵. Dots show relative fractions. Condensed sequence, not elapsed time.')+'</p>'+['0','1','3','manual3','reload1','4','24'].map((k,i)=>'<a target="_blank" href="'+k+'.webp">'+t(['起始','横轴','改参前','保存','重开','恢复','轨道'],['Start','Axis','Before','Save','Reopen','Restore','Orbital'])[i]+' ↗</a>').join(' ')+'</details>')
const cv=q('canvas'),g=cv.getContext('2d'),ask=q('.ask'),studio=q('.studio'),bar=q('input'),run=q('.run'),link=q('.link'),sel=q('select')
let field
function orbital(){
 if(field)return field
 field=document.createElement('canvas');field.width=field.height=360
 const ctx=field.getContext('2d'),im=ctx.createImageData(360,360)
 for(let i=0;i<360*360;i++){
 let x=(i%360-180)/3.3,y=(Math.floor(i/360)-180)/3.3,r=2*Math.hypot(x,y)/3
 let f=x*Math.exp(-r/2)*(35-35*r+10.5*r*r-7*r**3/6+r**4/24)
 im.data.set([...(f>0?[69,163,168]:[219,145,77]),255*Math.min(1,Math.sqrt(Math.abs(f)/5))],4*i)
 }
 ctx.putImageData(im,0,0);return field
}
let pos=0,manual=false,playing=false,raf=0,prev=0,visible=false
let engine,override=null
const helium=setup(root,t,stop)
const volume=document.createElement('input')
volume.type='range';volume.className='dose';volume.max=40;volume.step=.01;volume.ariaLabel=t('探索滴加体积，毫升','Explore volume in mL')
cv.after(volume);volume.hidden=true
volume.oninput=()=>{stop();override=+volume.value;render(pos,true)}
root.addEventListener('slice',()=>render(pos))
const lazy=new IntersectionObserver(([e])=>{if(e.isIntersecting){lazy.disconnect();import('./linked-demo.js').then(m=>{engine=m;render(pos)})}},{rootMargin:'750px'})
lazy.observe(studio)
function render(p,keep=false){
 if(!keep)override=null
 helium(p>=6.49);volume.hidden=p<1.9||p>=4&&p<5.7||p>=6.4

 pos=Math.max(0,Math.min(7,p));p=pos
 const scene=Math.min(6,Math.floor(p)),f=p-scene
 sel.value=scene;bar.value=p*1000
 const w=cv.clientWidth,h=cv.clientHeight,d=Math.min(2,devicePixelRatio),small=w<630
 if(!w||!h)return
 if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)){cv.width=w*d;cv.height=h*d}
 g.globalAlpha=1;g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h)
 let k=p<2?0:p<3?1:p<3.27?2:p<3.62?3:p<4?6:p<5?7:p<5.28?8:p<6?4:5
 let u=k===0?p/.82:k===1?(f-.24)/.48:k===2?f/.16:k===3?(f-.27)/.19:k===4?(f-.28)/.38:f/.41
 let chunks=(prompts[k]||'').match(/[\d.]+(?:\s?(?:mL|M|°C))?|[A-Za-z⁺ₓ]+|[\u4e00-\u9fff]{1,3}|./gu)||[]
 let typed=chunks.slice(0,Math.ceil(cl(u)*chunks.length)).join('')
 const ink=getComputedStyle(root).color,dark=matchMedia('(prefers-color-scheme:dark)').matches,A=dark?'#9ad8c4':'#216854',B=dark?'#efad83':'#a44720'
 const txt=(s,x,y,size=small?12:15,color=ink,align='left')=>{g.fillStyle=color;g.font='500 '+size+'px system-ui';g.textAlign=align;g.fillText(s,x,y)}
 const line=(pts,c,l=1)=>{g.beginPath();pts.forEach(([x,y])=>g.lineTo(x,y));g.strokeStyle=c;g.lineWidth=l;g.stroke()}
 const dot=(x,y,r,c)=>{g.beginPath();g.arc(x,y,r,0,7);g.fillStyle=c;g.fill()}
 ask.querySelector('span').textContent=(p>=2&&p<2.24?t('画布投料 · 乙酸 0.384 mmol','Canvas amount · 0.384 mmol acid'):typed)||[t('手动调整乙酸投料','Adjust acid amount'),t('保存当前工程','Save project'),t('重新打开课件','Reopen project')][k-6]||''
 ask.classList.toggle('typing',k<6&&u>=0&&u<1&&!rm.matches)
 const key=ask.querySelector('kbd');key.hidden=k>=6;key.classList.toggle('pressed',u>=1&&u<1.13)
 const lift=cl((p-.87)/.26)
 ask.style.top=(50-35*lift*lift*(3-2*lift))+'%'
 const keys=q('.savekeys')
 if(keys.parentElement!==ask)ask.append(keys)
 keys.hidden=scene!==4
 ask.classList.toggle('saving',scene===4)
 ask.classList.toggle('saved',scene===4&&f>=.52)
 if(scene===4)ask.querySelector('span').textContent=f>=.52?t('工程已保存','Project saved'):t('保存工程','Save project')
 Array.from(keys.children).forEach((e,i)=>e.classList.toggle('pressed',f>.14+i*.18&&f<.64+i*.1))
 const handoff=cl((p-4.86)/.14)-cl((p-5.28)/.14)
 cv.style.opacity=String(1-handoff)
 cv.style.transform='scale('+(1-.06*handoff)+')'
 const folder=q('.folder');folder.hidden=handoff===0;folder.style.opacity=String(handoff);folder.textContent=t('我的课件　/　乙酸滴定　·　18 mL','Lessons　/　Acetic acid　·　18 mL');folder.classList.toggle('chosen',f>.11)
 if(p<1.13||handoff===1)return
 if(p>=6.49){
 if(!q(".helium").dataset.fallback)return
 let a=Math.min(h*.72,w*.83)*cl((p-6.49)*6);g.drawImage(orbital(),(w-a)/2,0,a,a)
 txt('He⁺   6pₓ    /    ψ(x, y, 0)    ·    −1.512 eV',w/2,h*.83,small?14:19,ink,'center')
 txt(t('解析截面 · 青正橙负 · 4 个径向节点','Wavefunction · teal +, amber − · 4 radial nodes'),w/2,h*.94,small?11:15,A,'center');return
 }
 if(!engine)return
 const v=override??(6+6*cl((p-3.18)/.09)+6*cl((p-3.48)/.14)),n=p<2?.32:p<3.82?.384:.48
 volume.value=v;const series=engine.titration(n),point=series.at(v),ph=point.pH,frac=point.values[1];volume.setAttribute("aria-valuetext",v.toFixed(2)+" mL · pH "+ph.toFixed(5));let ml=p>=2.79&&p<5.7,arr=series.points,draw=cl((p-1.19)/.68)
 g.globalAlpha=cl((p-1.13)*6)*(1-cl((p-6.4)/.09))
 const top=h*.34
 txt(v.toFixed(1)+' mL',w*.04,top*.32,small?17:26,A)
 txt('pH '+ph.toFixed(5),w*.04,top*.66,small?15:22)
 txt('CH₃COOH  '+n.toFixed(3)+' mmol',w*.04,top*.93,small?11:14)
 let bx=w*.55,bw=Math.min(w*.19,100),by=top*.91
 line([[bx-bw/2,by-top*.49],[bx-bw/2,by],[bx+bw/2,by],[bx+bw/2,by-top*.49]],ink,1.5)
 line([[bx-4,3],[bx-4,top*.32],[bx,top*.39],[bx+4,top*.32],[bx+4,3]],A,2)
 g.fillStyle=A;g.globalAlpha*=.34;g.fillRect(bx-bw/2,by,bw,-top*.41*(32+v)/50);g.globalAlpha/=.34
 let gap=Math.min(w*.021,top*.08)
 for(let i=0;i<100;i++)dot(w*.82+(i%10-4.5)*gap,top*.12+Math.floor(i/10)*gap,gap*.34,i<Math.round(frac*100)?B:A)
 const chart=(x,y,W,H,type)=>{
 const X=j=>x+W*j/800,Y=a=>y+H*(1-a)
 line([[x,y],[x,y+H],[x+W,y+H]],ink)
 txt(type?'α':'pH',x-5,y-5,12)
 txt(type&&!ml?'pH  0 – 14':'0 – 40 mL',x+W,y+H+17,12,ink,'right')
 let at=type&&!ml?ph/14:v/40
 line([[X(at*800),y],[X(at*800),y+H]],ink)
 for(let l=0;l<=(type?1:0);l++){
 let pts=[]
 const samples=type&&!ml?series.distribution:arr
 for(const sample of samples){const fraction=type&&!ml?sample.pH/14:sample.ml/series.max
 if(fraction>draw)break
 pts.push([X(fraction*800),Y(type?sample.values[l]:sample.pH/14)])}
  line(pts,l?B:A,2);if(draw>=at)dot(X(at*800),Y(type?l?frac:1-frac:ph/14),4,l?B:A)
 }}
 chart(w*.06,h*.47,w*.4,h*.32,false);chart(w*.55,h*.47,w*.4,h*.32,true)
 txt('CH₃COOH '+((1-frac)*100).toFixed(1)+'%',w*.06,h*.41,small?11:14,A)
 txt('CH₃COO⁻ '+(frac*100).toFixed(1)+'%',w*.55,h*.41,small?11:14,B)
 if(!volume.hidden){txt((override===null?t('拖动探索','Drag to explore'):t('自由探索','Exploring'))+'  ·  '+v.toFixed(2)+' mL',w*.5,h*.91,12,A,'center');return}
 let y=h*.95;line([[w*.06,y],[w*.95,y]],ink);line([[w*.06,y],[w*(.06+.89*v/40),y]],A,3);dot(w*(.06+.89*v/40),y,6,A)

}

function sync(){
 run.textContent=playing?t('暂停','Pause'):t('播放','Play');link.textContent=manual?t('跟随滚动','Follow'):t('接管','Hold');link.ariaPressed=String(!manual)
}
function stop(){cancelAnimationFrame(raf);playing=false;manual=true;sync()}
function tick(now){if(!playing)return;render(pos+Math.min(70,now-prev)/4800);prev=now;if(pos>=7)stop();else raf=requestAnimationFrame(tick)}
function play(){if(playing)return stop();if(pos>=7)render(0);manual=playing=true;sync();prev=performance.now();raf=requestAnimationFrame(tick)}
run.onclick=play;q('.again').onclick=()=>{stop();render(0);play()}
bar.oninput=()=>{stop();render(bar.value/1000)}
sel.onchange=()=>{let i=+sel.value;stop();render(i+.96)}
let frame=0
function scroll(){if(!visible||manual||frame||rm.matches)return;frame=requestAnimationFrame(()=>{frame=0;if(manual)return;let r=track.getBoundingClientRect(),dist=r.height-studio.offsetHeight;if(dist>1)render(7*cl((parseFloat(getComputedStyle(studio).top)-r.top)/dist))})}
link.onclick=()=>{let was=manual;stop();manual=!was;sync();scroll()}
new ResizeObserver(()=>{render(pos,true);scroll()}).observe(cv)
new IntersectionObserver(([r])=>{visible=r.isIntersecting;if(visible)scroll();else if(playing)stop()}).observe(studio)
addEventListener('scroll',scroll,{passive:true});document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)stop()})
const compact=matchMedia("(max-height:640px)")
compact.addEventListener("change",mode)
function mode(){stop();manual=rm.matches||compact.matches;render(manual?1.96:pos);link.hidden=manual;sync();scroll()}
rm.addEventListener('change',mode);mode()