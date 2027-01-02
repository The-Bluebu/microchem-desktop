let cards=document.querySelector('#cards'),motion=matchMedia('(prefers-reduced-motion: reduce)')
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{
 let old=[...cards.children].map(c=>c.getBoundingClientRect())
 document.querySelectorAll('[data-filter]').forEach(x=>x.ariaPressed=String(x===b))
 Array.from(cards.children).forEach(c=>c.hidden=b.dataset.filter==='primary'&&c.dataset.primary==='0')
 if(!motion.matches)Array.from(cards.children).forEach((c,i)=>{if(!c.hidden){let r=c.getBoundingClientRect();c.animate([old[i].width?{transform:'translate('+(old[i].x-r.x)+'px,'+(old[i].y-r.y)+'px)'}:{opacity:0},{transform:'none',opacity:1}],{duration:400,easing:'cubic-bezier(.2,.8,.3,1)'})}})
})
const data=await(await fetch('rates.json')).json(),k=document.querySelector('#kin'),r=k.querySelector('input')
function redraw(){let a=data[r.value],i=a.reduce((j,v,i)=>v[1]>a[j][1]?i:j,0)
 k.querySelector('.tools output').value=[.01,.02,.05,.1,.2][r.value]+' s⁻¹'
 k.querySelector('.plot output').value=a[i][1].toFixed(3)
 k.querySelector('label').textContent='mol/L　·　t ≈ '+i/4+' s'
 k.querySelector('svg').innerHTML='<path stroke="var(--line)" fill="none" d="M42 25V245H475M42 135H475M42 25H475"/><g font-size="13" fill="currentColor"><text y="12">mol/L</text><text y="30">0.4</text><text y="139">0.2</text><text x="38" y="266">0</text><text x="251" y="266">50</text><text x="453" y="266">100 s</text></g>'+['currentColor','var(--green)','#ce8051'].map((c,j)=>'<polyline fill="none" stroke="'+c+'" stroke-width="3" stroke-dasharray="'+['none','9 4','3 4'][j]+'" points="'+a.map((v,i)=>(42+1.08*i)+','+(245-v[j]*550)).join(' ')+'"/>').join('')+'<circle r="6" cx="'+(42+1.08*i)+'" cy="'+(245-550*a[i][1])+'" fill="var(--green)"/>'
}
k.seek=p=>{r.value=Math.round(p*4);redraw()};r.oninput=redraw;redraw()