export function setup(root,t,stop){
 const stage=root.querySelector('.stage')
 stage.insertAdjacentHTML('beforeend','<div class="helium" hidden><div class="he-view" tabindex="0" role="group" aria-label="'+t('He⁺ 6pₓ，拖动或方向键旋转','He⁺ 6pₓ, drag or use arrow keys')+'"></div><div class="he-info"></div><div class="he-tools"><button>'+t('旋转','Rotate')+'</button><button aria-label="'+t('缩小','Zoom out')+'">−</button><button aria-label="'+t('放大','Zoom in')+'">+</button><button>'+t('复位','Reset')+'</button></div></div>')
 const box=stage.querySelector('.helium'),host=box.firstChild,info=box.children[1],buttons=box.lastChild.children
 let view,loading=false,active=false,near=false,raf=0,spin=false,last=0,scale=1
 const rm=matchMedia('(prefers-reduced-motion:reduce)')
 function loop(now){
 if(!spin||!view||!active||!near||document.hidden){raf=0;return}
 if(now-last>=32){view.rotate(Math.min(now-last,50)*.018,0);last=now}
 raf=requestAnimationFrame(loop)
 }
 function refresh(){cancelAnimationFrame(raf);raf=0;last=performance.now()
 buttons[0].textContent=spin?t('暂停','Pause'):t('旋转','Rotate')
 if(active&&near&&!document.hidden&&view){view.refresh();if(spin)raf=requestAnimationFrame(loop)}}
 function take(){stop();spin=false;refresh()}
 const zoom=f=>{let next=Math.max(.45,Math.min(2.5,scale*f));view?.zoom(next/scale);scale=next}
 buttons[0].onclick=()=>{stop();spin=!spin;refresh()}
 buttons[1].onclick=()=>{take();zoom(.85)}
 buttons[2].onclick=()=>{take();zoom(1/.85)}
 host.ondblclick=buttons[3].onclick=()=>{take();view?.reset();scale=1}
 let anchor
 host.onpointerdown=e=>{take();host.setPointerCapture(e.pointerId);anchor=e}
 host.onpointermove=e=>{if(anchor&&host.hasPointerCapture(e.pointerId)){view?.rotate((e.clientX-anchor.clientX)*.6,(e.clientY-anchor.clientY)*.6);anchor=e}}
 host.onkeydown=e=>{let dirs={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}
 if(dirs[e.key]){e.preventDefault();take();view?.rotate(...dirs[e.key])}
 else if(['+','=','-','Home'].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?3:e.key==='-'?1:2].click()}}
 new IntersectionObserver(([r])=>{near=r.isIntersecting;refresh()}).observe(box)
 document.addEventListener('visibilitychange',refresh)
 rm.addEventListener('change',()=>{spin=false;refresh()})
 return on=>{
 if(on===active||box.dataset.fallback)return
 active=on;box.hidden=!on;refresh()
 if(!on||view||loading)return
 loading=true;info.textContent='He⁺  6pₓ'
 import('./native.js').then(({helium})=>{
 loading=false;if(!active)return
 view=helium(host)
 info.textContent=t('拖动旋转','Drag to rotate')+'   ·   He⁺  6pₓ   ·   '+view.energy.toFixed(3)+' eV   ·   '+t('青正相，橙负相','Teal +, amber −')+'   ·   |ψ| / max |ψ| = '+(100*view.level).toFixed(1)+'%'
 refresh()
 }).catch(e=>{console.error(e);box.hidden=true;box.dataset.fallback='true';root.dispatchEvent(new Event('slice'))})
 }
}