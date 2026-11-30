import { Component, DestroyRef, ElementRef, afterNextRender, inject, input, signal, viewChild } from '@angular/core';

/** Simplex noise by Ashima Arts / Ian McEwan (MIT). */
const NOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.);
  vec3 i=floor(v+dot(v,C.yyy)),x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz),l=1.-g,i1=min(g,l.zxy),i2=max(g,l.zxy);
  vec3 x1=x0-i1+C.xxx,x2=x0-i2+C.yyy,x3=x0-.5;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  vec3 ns=.142857142857*vec3(2.,.5,1.)-vec3(0.,1.,0.);
  vec4 j=p-49.*floor(p*ns.z*ns.z),x_=floor(j*ns.z),y_=floor(j-7.*x_);
  vec4 x=x_*ns.x+ns.yyyy*0.+vec4(-.9285714),y=y_*ns.x+vec4(-.9285714),h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy),b1=vec4(x.zw,y.zw),s0=floor(b0)*2.+1.,s1=floor(b1)*2.+1.,sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy,a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x),p1=vec3(a0.zw,h.y),p2=vec3(a1.xy,h.z),p3=vec3(a1.zw,h.w);
  vec4 norm=1.79284291400159-.85373472095314*vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;
  return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const VERTEX = `
precision highp float;
attribute vec3 aPos;
uniform float uTime,uCore,uPoint,uSize;
varying vec3 vNormal,vDir,vView;
varying float vFold,vFire;
${NOISE}
mat3 turn(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);}
/* abs(noise) gives round lobes separated by creases, like the folds of a brain. */
float lobes(vec3 p){float n=snoise(p*.92+vec3(3.1,uTime*.1,uTime*.07));return sqrt(n*n+.03);}
float radius(vec3 p){
  float breath=1.+.018*sin(uTime*1.7);
  if(uCore>.5)return breath*(.47+.09*snoise(p*.95+vec3(uTime*.15)));
  return breath*(.66+.36*lobes(p)+.018*snoise(p*2.+vec3(uTime*.2)));
}
vec3 place(vec3 p){return p*radius(p);}
void main(){
  vec3 up=abs(aPos.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.);
  vec3 tx=normalize(cross(up,aPos)),ty=cross(aPos,tx);
  vec3 pos=place(aPos);
  vec3 a=place(normalize(aPos+tx*.02)),b=place(normalize(aPos+ty*.02));
  vec3 n=normalize(cross(a-pos,b-pos));
  mat3 r=turn((uCore>.5?.35:.5)*sin(uTime*.22)+(uCore>.5?0.:uTime*.1));
  vec3 v=r*pos;
  v.x*=uCore>.5?1.3:1.1;
  v+=uCore>.5?vec3(0.,.02,.3):vec3(0.);
  vNormal=normalize(r*n);vDir=aPos;vView=v;
  vFold=uCore>.5?1.:lobes(aPos);
  /* Thought waves that run across the surface, and single neurons that fire. */
  float wave=sin(dot(aPos,normalize(vec3(.7,-.5,.5)))*5.-uTime*2.3)+sin(dot(aPos,normalize(vec3(-.6,.7,.3)))*4.-uTime*1.7);
  vFire=smoothstep(.75,2.,wave);
  float seed=fract(sin(dot(aPos,vec3(127.1,311.7,74.7)))*43758.5453);
  float spark=pow(max(0.,sin(uTime*(1.+seed*2.)+seed*80.)),24.);
  if(uPoint>.5)vFire=max(vFire,spark);
  float w=1.+(1.-v.z)*.1;
  gl_Position=vec4(v.xy*.83,-v.z*.4,w);
  if(uPoint>.5){gl_Position.z-=.012;gl_PointSize=uSize*(1.+.9*spark+.35*vFire);}
}`;

const FRAGMENT = `
precision highp float;
uniform float uCore,uPoint;
varying vec3 vNormal,vDir,vView;
varying float vFold,vFire;
void main(){
  vec3 n=normalize(vNormal);
  float facing=max(n.z,0.);
  vec3 gold=vec3(1.,.67,.13),pale=vec3(1.,.93,.74);
  if(uPoint>.5){
    vec2 c=gl_PointCoord-.5;
    float a=smoothstep(.5,.18,length(c))*smoothstep(.02,.35,facing)*(uCore>.5?.62:.8);
    vec3 col=mix(vec3(1.),pale,.25+vFire*.75);
    gl_FragColor=vec4(col*a,a);return;
  }
  float rim=pow(1.-facing,uCore>.5?2.8:1.7);
  /* Two warm lights: lower right and upper left. */
  float warm=clamp(max(dot(n,normalize(vec3(.75,-.6,.15))),dot(n,normalize(vec3(-.7,.65,.05)))*.8),0.,1.);
  warm=max(warm,smoothstep(.5,1.3,dot(vView.xy,vec2(.75,-.75)))*.8);
  vec3 col;
  if(uCore>.5){
    col=mix(vec3(.085,.07,.055),vec3(.56,.55,.54),smoothstep(.0,.85,n.y)*.8);
    col=mix(col,gold*.75,smoothstep(.55,1.,warm)*.5);
    col+=gold*vFire*.1;
    col*=mix(.55,1.,smoothstep(.1,.5,length(vView.xy*vec2(.75,1.))));
    col=mix(col,mix(vec3(.97),vec3(1.,.8,.36),smoothstep(.15,.6,warm)),clamp(rim*1.6,0.,1.));
  }else{
    vec3 silver=mix(vec3(.36,.36,.37),vec3(.82,.83,.85),smoothstep(-.6,.9,n.y+n.x*-.2));
    col=mix(silver,gold,smoothstep(.35,.95,warm)*.8);
    col=mix(vec3(.85,.5,.1),col,smoothstep(.1,.34,vFold));
    col+=gold*vFire*.28;
    col=mix(col,mix(vec3(1.),vec3(1.,.9,.62),warm),clamp(rim*1.3,0.,1.));
  }
  float a=uCore>.5?smoothstep(0.,.12,facing):smoothstep(0.,.3,facing)*.97+.03;
  gl_FragColor=vec4(col*a,a);
}`;

@Component({
  selector: 'app-ceo-brain',
  standalone: true,
  template: `
    <div class="glow"></div>
    <svg class="orbit" viewBox="0 0 640 460" aria-hidden="true">
      <path class="line" d="M60 262C-20 190 120 150 320 150S660 190 580 262" />
      <path class="line thin" d="M85 290C20 225 150 190 320 190S620 225 555 290" />
    </svg>
    <canvas #canvas aria-hidden="true"></canvas>
    @if (failed()) { <div class="fallback"></div> }
    <svg class="orbit" viewBox="0 0 640 460" aria-hidden="true">
      <path class="line" d="M60 262C95 296 170 318 250 326" />
      <path class="line" d="M580 262C545 296 470 318 390 326" />
      <path id="brain-orbit" class="track" d="M60 262C-20 190 120 150 320 150S660 190 580 262C520 345 120 345 60 262Z" />
      @for (delay of ['0s', '-3s', '-6s']; track delay) {
        <circle class="comet" r="3.2"><animateMotion dur="9s" [attr.begin]="delay" repeatCount="indefinite"><svg:mpath href="#brain-orbit" /></animateMotion></circle>
      }
    </svg>
    @for (s of sparks; track $index) {
      <i class="spark" [style.left.%]="s[0]" [style.top.%]="s[1]" [style.animation-delay.s]="s[2]"></i>
    }
    <div class="mark">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 0c.8 8 3.500 11 10 12-6.500 1-9.200 4-10 12-.8-8-3.500-11-10-12 6.500-1 9.200-4 10-12z" /></svg>
      CEO AI
    </div>
  `,
  styles: `
    :host { position: relative; display: block; width: 100%; aspect-ratio: 640 / 520; }
    canvas, .orbit { position: absolute; }
    canvas { top: 50%; left: 50%; width: 92%; aspect-ratio: 1; transform: translate(-50%, -50%); filter: drop-shadow(0 0 12px rgba(255, 184, 56, 0.55)); }
    .orbit { inset: 5% 0 auto; width: 100%; overflow: visible; }
    .line { fill: none; stroke: #dfa02c; stroke-width: 1.7; stroke-linecap: round; filter: drop-shadow(0 0 4px rgba(255, 190, 60, 0.7)); }
    .thin { stroke-width: 1; opacity: 0.7; }
    .track { fill: none; stroke: none; }
    .comet { fill: #fff3cf; filter: drop-shadow(0 0 5px #ffb52e) drop-shadow(0 0 9px #ffb52e); }
    .glow {
      position: absolute; inset: 6% 12%; border-radius: 50%; filter: blur(34px);
      background: radial-gradient(closest-side, rgba(255, 186, 60, 0.6), rgba(255, 205, 110, 0.26) 60%, transparent);
      animation: think 2.8s ease-in-out infinite;
    }
    .spark { position: absolute; width: 5px; height: 5px; border-radius: 50%; background: #ffc862; box-shadow: 0 0 10px 3px rgba(255, 190, 70, 0.55); animation: float 5s ease-in-out infinite; }
    .mark {
      position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
      color: #fff; font: 800 clamp(26px, 3.4vw, 50px)/1.1 'Montserrat', 'Inter', sans-serif; letter-spacing: 0.01em; pointer-events: none;
      text-shadow: 0 0 10px rgba(255, 214, 130, 0.95), 0 0 26px rgba(255, 176, 50, 0.75);
    }
    .mark svg { width: 1.55em; height: 1.55em; margin-bottom: 0.15em; filter: drop-shadow(0 0 8px #ffcf75) drop-shadow(0 0 18px #ffab2b); animation: star 2.8s ease-in-out infinite; }
    .fallback { position: absolute; inset: 14% 20%; border-radius: 46% 54% 52% 48%; background: radial-gradient(circle at 45% 45%, #15110c 35%, #77736c 62%, #f0b23d 82%, #fff); animation: think 2.8s ease-in-out infinite; }
    @keyframes think { 50% { opacity: 0.6; transform: scale(1.05); } }
    @keyframes star { 50% { transform: scale(1.13); } }
    @keyframes float { 50% { opacity: 0.25; transform: translateY(-14px); } }
    @media (prefers-reduced-motion: reduce) {
      .glow, .spark, .mark svg, .fallback { animation: none; }
      .comet { display: none; }
    }
  `,
})
export class CeoBrainComponent {
  /** A paused AI "thinks" slowly. */
  readonly paused = input(false);
  readonly failed = signal(false);
  readonly sparks = [[22, 14, 0], [73, 18, -1.2], [10, 40, -2.1], [91, 44, -3], [14, 74, -0.7], [84, 78, -2.6], [50, 95, -1.6], [30, 90, -3.6], [64, 4, -4.2]];

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const stop = this.start(this.canvas().nativeElement);
      if (stop) destroyRef.onDestroy(stop);
      else this.failed.set(true);
    });
  }

  private start(canvas: HTMLCanvasElement): (() => void) | null {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
    const program = gl && link(gl);
    if (!gl || !program) return null;

    const meshBuffer = buffer(gl, gl.ARRAY_BUFFER, sphereMesh(150, 110).vertices);
    const { indices } = sphereMesh(150, 110);
    const indexBuffer = buffer(gl, gl.ELEMENT_ARRAY_BUFFER, indices);
    const dots = spherePoints(104);
    const dotBuffer = buffer(gl, gl.ARRAY_BUFFER, dots);
    const coreDots = spherePoints(88);
    const coreDotBuffer = buffer(gl, gl.ARRAY_BUFFER, coreDots);

    gl.useProgram(program);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const uTime = uniform('uTime');
    const uCore = uniform('uCore');
    const uPoint = uniform('uPoint');
    const uSize = uniform('uSize');
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const layer = (core: number, points: WebGLBuffer, count: number, size: number) => {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(uCore, core);
      gl.uniform1f(uPoint, 0);
      gl.depthMask(true);
      gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
      gl.uniform1f(uPoint, 1);
      gl.uniform1f(uSize, size);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, points);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.depthMask(true);
    };

    let time = 8;
    const draw = () => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uTime, time);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      const dot = canvas.width / 285;
      layer(0, dotBuffer, dots.length / 3, dot);
      layer(1, coreDotBuffer, coreDots.length / 3, dot);
    };

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let last = 0;
    let lost = false;
    const tick = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      time += dt * (this.paused() ? 0.25 : 1);
      draw();
      frame = requestAnimationFrame(tick);
    };
    const run = (on: boolean) => {
      cancelAnimationFrame(frame);
      last = 0;
      if (on && !still && !lost) frame = requestAnimationFrame(tick);
    };

    const resize = new ResizeObserver(() => {
      const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
      if (!size || lost) return;
      canvas.width = canvas.height = size;
      draw();
    });
    resize.observe(canvas);
    // Do not spend GPU time while the hero is scrolled out of view.
    const visible = new IntersectionObserver(([entry]) => run(entry.isIntersecting));
    visible.observe(canvas);
    const onLost = () => {
      lost = true;
      run(false);
      this.failed.set(true);
    };
    canvas.addEventListener('webglcontextlost', onLost);

    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      run(false);
      resize.disconnect();
      visible.disconnect();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }
}

function link(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!program || !shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('CEO brain shader:', gl.getShaderInfoLog(shader));
      return null;
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

function buffer(gl: WebGLRenderingContext, target: number, data: Float32Array | Uint16Array): WebGLBuffer {
  const b = gl.createBuffer()!;
  gl.bindBuffer(target, b);
  gl.bufferData(target, data as BufferSource, gl.STATIC_DRAW);
  return b;
}

function onSphere(lat: number, lon: number): [number, number, number] {
  return [Math.sin(lat) * Math.cos(lon), Math.cos(lat), Math.sin(lat) * Math.sin(lon)];
}

function sphereMesh(columns: number, rows: number) {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= columns; c++) vertices.push(...onSphere((r / rows) * Math.PI, (c / columns) * 2 * Math.PI));
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const i = r * (columns + 1) + c;
      const j = i + columns + 1;
      indices.push(i, j, i + 1, j, j + 1, i + 1);
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}

/** Evenly spaced dots in rows, like the dotted surface of the design. */
function spherePoints(rows: number): Float32Array {
  const points: number[] = [];
  for (let r = 1; r < rows; r++) {
    const lat = (r / rows) * Math.PI;
    const count = Math.max(4, Math.round(2 * rows * Math.sin(lat)));
    for (let c = 0; c < count; c++) points.push(...onSphere(lat, ((c + (r % 2) / 2) / count) * 2 * Math.PI));
  }
  return new Float32Array(points);
}
