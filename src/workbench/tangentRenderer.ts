import { add, dot, mul, sub, type ProjectionBasis, type Vec3 } from './geometry'
import { packingContacts, type PackingSphere } from './packing'

export const layerColors = { A: '#c5a66a', B: '#739cab', C: '#9b87b1' } as const
export const MAX_TANGENT_SPHERES = 27 // Current UI supports at most 3 layers × 9 spheres.
export function packingBasis(yaw: number, pitch: number): ProjectionBasis {
  const y = yaw * Math.PI / 180; const p = pitch * Math.PI / 180
  return { right: [Math.cos(y), Math.sin(y), 0], up: [-Math.sin(y) * Math.sin(p), Math.cos(y) * Math.sin(p), Math.cos(p)], sight: [-Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), -Math.sin(p)] }
}
export function sphereUniforms(spheres: PackingSphere[]): Float32Array {
  if (spheres.length > MAX_TANGENT_SPHERES) throw new Error('实体显示超出当前支持的 27 球，请使用简洁示意。')
  const data = new Float32Array(MAX_TANGENT_SPHERES * 4)
  spheres.forEach((s, i) => {
    if (!(s.radius > 0) || ![...s.center, s.radius].every(Number.isFinite)) throw new Error('球心或半径无效')
    data.set([...s.center, s.radius], i * 4)
  })
  return data
}
// Analytic sphere/ray intersection: same world-radius equation as the fragment shader.
export function sphereRayHit(origin: Vec3, ray: Vec3, sphere: PackingSphere): number | null {
  const oc = sub(origin, sphere.center); const b = dot(oc, ray); const d = b * b - dot(oc, oc) + sphere.radius ** 2
  if (d < 0) return null
  const t = -b - Math.sqrt(d)
  return t >= 0 ? t : null
}
const vertex = `attribute vec2 position; varying vec2 uv;
void main(){ uv=position; gl_Position=vec4(position,0.,1.); }`
const fragment = `precision highp float;
varying vec2 uv;
uniform vec4 spheres[27]; uniform vec3 colors[27]; uniform int count;
uniform vec3 center, right, up, sight; uniform vec2 halfSize;
uniform float eyeDistance, transparent, perspective, contact;
uniform int representative; uniform vec3 hollows[6]; uniform int hollowCount;
uniform vec3 contactPoints[12]; uniform int contactCount;
float hit(vec3 origin,vec3 ray,vec4 s){
 vec3 oc=origin-s.xyz; float b=dot(oc,ray); vec3 closest=oc-b*ray; float d=s.w*s.w-dot(closest,closest);
 if(d<0.)return 1.e5; float t=-b-sqrt(d); return t>=0.?t:1.e5;
}
vec3 shade(vec3 point,vec3 normal,vec3 color,int id){
 vec3 light=normalize(-.45*right+.65*up-.9*sight);
 float diffuse=max(0.,dot(normal,light));
 float spec=pow(max(0.,dot(normal,normalize(light-sight))),28.);
 float occlusion=0.;
 for(int j=0;j<27;j++){ if(j>=count)break; if(j==id)continue;
  vec3 delta=point-spheres[j].xyz;
  float squaredGap=dot(delta,delta)-spheres[j].w*spheres[j].w;
  occlusion=max(occlusion,.23*(1.-smoothstep(0.,.64*spheres[j].w*spheres[j].w,squaredGap)));
 }
 vec3 result=color*(.48+.52*diffuse)*(1.-occlusion)+vec3(.10*spec);
 if(contact>.5 && id==representative)result=mix(result,vec3(.36,.43,.28),.17);
 if(contact>.5){for(int j=0;j<12;j++){if(j>=contactCount)break;
   result=mix(result,vec3(.86,.64,.22),.8*(1.-smoothstep(.025,.09,distance(point,contactPoints[j]))));
 }}return result;
}
void main(){
 vec3 background=vec3(.973,.980,.976);
 vec3 offset=right*uv.x*halfSize.x+up*uv.y*halfSize.y;
 vec3 origin=center-sight*eyeDistance+offset; vec3 ray=sight;
 if(perspective>.5){origin=center-sight*eyeDistance;ray=normalize(sight*eyeDistance+offset);}
 float first=1.e5,second=1.e5,third=1.e5; int a=-1,b=-1,c=-1;
 for(int i=0;i<27;i++){if(i>=count)break;float t=hit(origin,ray,spheres[i]);
  if(t<first){third=second;c=b;second=first;b=a;first=t;a=i;}
  else if(t<second){third=second;c=b;second=t;b=i;}
  else if(t<third){third=t;c=i;}
 }
 vec3 ca=background,cb=background,cc=background;
 for(int i=0;i<27;i++){if(i>=count)break;
  if(i==a)ca=shade(origin+ray*first,normalize(origin+ray*first-spheres[i].xyz),colors[i],i);
  if(transparent>.5 && i==b)cb=shade(origin+ray*second,normalize(origin+ray*second-spheres[i].xyz),colors[i],i);
  if(transparent>.5 && i==c)cc=shade(origin+ray*third,normalize(origin+ray*third-spheres[i].xyz),colors[i],i);
 }
 vec3 result=ca;
 if(transparent>.5){result=background;if(c>=0)result=mix(result,cc,.45);if(b>=0)result=mix(result,cb,.45);if(a>=0)result=mix(result,ca,.45);}
 for(int j=0;j<6;j++){if(j>=hollowCount)break;
  float t=hit(origin,ray,vec4(hollows[j],.065));
  if(t<first || (transparent>.5 && t<1.e4))result=mix(result,vec3(.72,.29,.25),.85);
 }
 gl_FragColor=vec4(result,1.);
}`

export interface TangentFrame {
  spheres: PackingSphere[]; basis: ProjectionBasis; center: Vec3; scale: number;
  transparent: boolean; perspective: boolean; representative: string | null; hollows: Vec3[]
}
const rendererOwners = new WeakMap<HTMLCanvasElement, object>()
export function createTangentRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true })
  if (!gl) throw new Error('此浏览器无法创建 WebGL，仍可使用简洁示意。')
  const owner = {}; rendererOwners.set(canvas,owner);delete canvas.dataset.disposed
  const shaders: WebGLShader[] = []; let disposed = false; let draws = 0
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type); if (!shader) throw new Error('无法创建球面着色器')
    shaders.push(shader); gl.shaderSource(shader, source); gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? '球面着色器编译失败')
    return shader
  }
  const program = gl.createProgram(); const buffer = gl.createBuffer()
  const dispose = () => {
    if (disposed) return; disposed = true
    gl.deleteBuffer(buffer); gl.deleteProgram(program); shaders.forEach(s => gl.deleteShader(s))
    if(rendererOwners.get(canvas)===owner)rendererOwners.delete(canvas)
    // StrictMode may immediately recreate a renderer on the same canvas. Geometry,
    // shaders and buffers are freed now; only the native context loss is deferred.
    queueMicrotask(()=>{if(!rendererOwners.has(canvas))gl.getExtension('WEBGL_lose_context')?.loseContext()})
    delete canvas.dataset.uploadedSpheres; canvas.dataset.disposed = 'true'
  }
  try {
    if (!program || !buffer) throw new Error('无法创建球面渲染资源')
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex)); gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment)); gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? '球面着色器链接失败')
    gl.useProgram(program); gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, 'position'); gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
  } catch (error) { dispose(); throw error }
  const location = (name: string) => gl.getUniformLocation(program!, name)
  const vec3 = (name: string, value: Vec3) => gl.uniform3fv(location(name), value)
  return {
    draw(frame: TangentFrame) {
      if (disposed || gl.isContextLost()) return
      const started = performance.now(); const rect = canvas.getBoundingClientRect(); const ratio = Math.min(Math.max(devicePixelRatio || 1,1.5), 2)
      canvas.width = Math.max(1, Math.round(rect.width * ratio)); canvas.height = Math.max(1, Math.round(rect.height * ratio))
      gl.viewport(0,0,canvas.width,canvas.height); gl.useProgram(program)
      const data = sphereUniforms(frame.spheres)
      gl.uniform4fv(location('spheres[0]'), data)
      // Evidence is decoded from the exact Float32 buffer sent to the sphere/ray shader.
      canvas.dataset.uploadedSpheres = JSON.stringify(frame.spheres.map((s,i) => ({ id:s.id,layer:s.layer,index:s.index,center:Array.from(data.slice(i*4,i*4+3)),radius:data[i*4+3] })))
      const colors = new Float32Array(MAX_TANGENT_SPHERES * 3)
      frame.spheres.forEach((s,i) => { const hex=layerColors[s.layer]; colors.set([1,3,5].map(k=>parseInt(hex.slice(k,k+2),16)/255),i*3) })
      gl.uniform3fv(location('colors[0]'),colors); gl.uniform1i(location('count'),frame.spheres.length)
      vec3('center',frame.center); vec3('right',frame.basis.right); vec3('up',frame.basis.up); vec3('sight',frame.basis.sight)
      const fitted=frame.scale*Math.min(1,(rect.width/rect.height)/(420/310))
      const halfY=155/fitted,halfX=halfY*(rect.width/rect.height)
      gl.uniform2f(location('halfSize'),halfX,halfY)
      gl.uniform1f(location('eyeDistance'),40); gl.uniform1f(location('transparent'),frame.transparent?1:0); gl.uniform1f(location('perspective'),frame.perspective?1:0)
      gl.uniform1f(location('contact'),frame.representative?1:0);gl.uniform1i(location('representative'),frame.spheres.findIndex(s=>s.id===frame.representative))
      const touches=frame.representative?packingContacts(frame.spheres).filter(([a,b])=>a.id===frame.representative||b.id===frame.representative).map(([a,b])=>tangentContactPoint(a,b)):[]
      const contactData=new Float32Array(36);touches.slice(0,12).forEach((p,i)=>contactData.set(p,i*3));gl.uniform3fv(location('contactPoints[0]'),contactData);gl.uniform1i(location('contactCount'),Math.min(12,touches.length))
      const hollows=new Float32Array(18);frame.hollows.slice(0,6).forEach((p,i)=>hollows.set(p,i*3))
      gl.uniform3fv(location('hollows[0]'),hollows);gl.uniform1i(location('hollowCount'),Math.min(6,frame.hollows.length))
      // Conservative projection of each sphere's enclosing camera-space cube.
      // Scissoring only skips guaranteed background pixels; it never shrinks a sphere.
      let minX=canvas.width,minY=canvas.height,maxX=0,maxY=0
      frame.spheres.forEach(s=>{
        const q=sub(s.center,frame.center);const x=dot(q,frame.basis.right),y=dot(q,frame.basis.up),z=dot(q,frame.basis.sight)
        for(const dx of [-s.radius,s.radius])for(const dy of [-s.radius,s.radius])for(const dz of [-s.radius,s.radius]){
          const factor=frame.perspective?40/(40+z+dz):1
          const px=(1+(x+dx)*factor/halfX)*canvas.width/2,py=(1+(y+dy)*factor/halfY)*canvas.height/2
          minX=Math.min(minX,px);maxX=Math.max(maxX,px);minY=Math.min(minY,py);maxY=Math.max(maxY,py)
        }
      })
      const left=Math.max(0,Math.floor(minX)-2),bottom=Math.max(0,Math.floor(minY)-2)
      const width=Math.max(0,Math.min(canvas.width,Math.ceil(maxX)+2)-left),height=Math.max(0,Math.min(canvas.height,Math.ceil(maxY)+2)-bottom)
      gl.disable(gl.SCISSOR_TEST);gl.clearColor(.973,.980,.976,1);gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.SCISSOR_TEST);gl.scissor(left,bottom,width,height);gl.drawArrays(gl.TRIANGLES,0,6)
      canvas.dataset.scissor=JSON.stringify({left,bottom,width,height,canvasWidth:canvas.width,canvasHeight:canvas.height})
      canvas.dataset.drawCount=String(++draws);canvas.dataset.lastSubmitMs=(performance.now()-started).toFixed(2)
      canvas.dataset.camera=JSON.stringify({basis:frame.basis,center:frame.center,scale:frame.scale,perspective:frame.perspective})
      if (gl.getError() !== gl.NO_ERROR) throw new Error('实体球面渲染发生 WebGL 错误')
    }, dispose,
  }
}
export function tangentContactPoint(a: PackingSphere,b: PackingSphere): Vec3 {
  return add(a.center,mul(sub(b.center,a.center),a.radius/(a.radius+b.radius)))
}
