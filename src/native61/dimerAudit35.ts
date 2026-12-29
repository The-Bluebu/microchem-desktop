export function dimerAudit35(points:readonly {monomerMmol:number,dimerMmol:number,nitrogenResidual:number,quotient:number}[],total:number,k:number):number {
  if(!Number.isFinite(total) || total<5 || total>50) throw new RangeError('total out of range');
  if(!Number.isFinite(k) || k<=0) throw new RangeError('k must be positive finite');
  if(points.length<3) throw new RangeError('need at least 3 frames');
  for(let i=0;i<points.length;i++) {
    const p=points[i]!;
    if(!Number.isFinite(p.monomerMmol)||!Number.isFinite(p.dimerMmol)||!Number.isFinite(p.nitrogenResidual)||!Number.isFinite(p.quotient)) throw new RangeError('non-finite field');
    if(p.monomerMmol<0||p.dimerMmol<0||Math.abs(p.nitrogenResidual)>1e-9||p.quotient<=0) throw new RangeError('negative or invalid field');
    if(Math.abs(p.monomerMmol+2*p.dimerMmol-total)>1e-9) throw new RangeError('mass balance failure');
  }
  const last=points[points.length-1]!;
  const q=last.quotient;
  if(Math.abs(q/k-1)>1e-7) throw new RangeError('endpoint quotient not matching K');
  const monomer=last.monomerMmol;
  return monomer/total;
}
