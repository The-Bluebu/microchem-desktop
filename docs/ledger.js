export function ledger(engine,lens,r,en,choose){
const box=document.createElement('div');box.className='ledger';lens.after(box)
const ids=Object.keys(engine.sample(0).amounts),names=['MnO₄⁻(aq)','H₂O₂(aq)','H⁺(aq)','Mn²⁺(aq)','O₂(g)','H₂O(l)'],ns=[2,5,6,2,5,8]
let i=0,last=0
box.innerHTML='<div>'+names.map((n,j)=>(j===0?'':j===3?' → ':' + ')+'<button>'+ns[j]+' '+n+'</button>').join('')+'</div><div class="account"><svg viewBox="0 0 300 60" preserveAspectRatio="none" role="slider" tabindex="0" aria-label="'+(en?'Playback':'播放位置')+'" aria-valuemax="1000">'+ids.map(k=>'<polyline points="'+Array.from({length:101},(_,j)=>[3+j*2.94,57-10*engine.sample(j/100).amounts[k]].join(',')).join(' ')+'"/>').join('')+'<path d="M0 0V60"/></svg><span></span><div>Mn +7 → +2　'+(en?'gain':'得')+' 10 e⁻<i></i>O −1 → 0　'+(en?'lose':'失')+' 10 e⁻<i></i></div></div>'
const svg=box.querySelector('svg'),out=box.querySelector('span')
function read(p){let a=engine.sample(p);out.textContent=(i<0?'Σ e⁻':names[i])+' · '+(i<0?10*a.extent:a.amounts[ids[i]]).toFixed(3)+' mol\nξ = '+a.extent.toFixed(3)+' mol'}
function update(p){last=p;read(p);svg.setAttribute('aria-valuenow',Math.round(p*1000));svg.lastChild.setAttribute('transform','translate('+(3+294*p)+')');box.style.setProperty('--extent',engine.sample(p).fraction)}
function focus(j){i=j;box.querySelectorAll('button').forEach((b,k)=>{b.ariaPressed=String(i===k);b.onclick=()=>{focus(i===k?-1:k);choose(ids[i]||'')}});svg.querySelectorAll('polyline').forEach((l,k)=>l.classList.toggle('on',i===k));update(last)}
function seek(v){if(lens.closest('.guided')&&!lens.closest('.held'))lens.closest('.deck').querySelector('.narrator button').click();r.value=v;r.oninput()}
function inspect(e){const b=svg.getBoundingClientRect(),x=Math.min(1,Math.max(0,((e.clientX-b.left)/b.width*300-3)/294));if(svg.hasPointerCapture(e.pointerId))seek(Math.round(x*1000));else read(x)}
svg.onpointerdown=e=>{svg.setPointerCapture(e.pointerId);inspect(e)};svg.onpointermove=inspect;svg.onpointerleave=()=>read(last)
svg.onkeydown=e=>{if(e.key.startsWith('Arrow')){e.preventDefault();seek(+r.value+(/Left|Down/.test(e.key)?-10:10))}}
focus(0);return update
}