/* Layar pembuka LARE: satu rumah, dua lantai. Kamera maju di tiap ruangan memakai peta kedalaman foto,
   lalu melewati dinding ke ruang sebelah atau naik menembus lantai. */
{
/* f titik potong, v titik pandang (0..1 pada foto), z jarak maju, far disparitas latar, tone, to arah keluar */
const ROOMS = [
  {k:'santai',   f:[.5,.42], v:[.40,.30], z:0.38, far:0.52, tone:.92, to:[1,0],  at:'hello'},
  {k:'keluarga', f:[.5,.46], v:[.52,.40], z:0.44, far:0.46, tone:.86, to:[1,0],  at:'bl'},
  {k:'dapur',    f:[.5,.5],  v:[.44,.34], z:0.36, far:0.55, tone:.80, to:[1,0],  at:'bl'},
  {k:'makan',    f:[.5,.54], v:[.46,.40], z:0.38, far:0.52, tone:.92, to:[0,1],  at:'tl'},
  {k:'tidur',    f:[.5,.60], v:[.5,.57],  z:0.46, far:0.46, tone:.86, to:[-1,0], at:'tl'},
  {k:'lemari',   f:[.5,.52], v:[.40,.42], z:0.42, far:0.50, tone:.88, to:[-1,0], at:'br'},
  {k:'mandi',    f:[.5,.47], v:[.5,.44],  z:0.36, far:0.54, tone:.84, to:null,   at:'bl'}
];
const GAP = .2, HOLD = .6;
const SV = 'attribute vec2 g;varying vec2 n;void main(){n=g*2.-1.;gl_Position=vec4(n,0.,1.);}';
/* tiap piksel menelusuri kedalaman foto dari depan ke belakang */
const FS = `precision highp float;varying vec2 n;uniform sampler2D A,D;uniform vec2 f,c,v,off;uniform vec3 t;uniform float far,tone;
vec2 at(vec2 k,vec2 vq,float s){float Z=1./s;vec2 q=vq+((k-vq)*(Z-t.z)+t.xy)*s;q.y=-q.y;return f+q*c*.5;}
float dp(vec2 u){return mix(far,1.,texture2D(D,u).r);}
void main(){vec2 k=n-off,vq=(v-f)/c*2.;vq.y=-vq.y;float s=1.,st=(1.-far*.98)/32.;
 for(int i=0;i<32;i++){s-=st;if(dp(at(k,vq,s))>=s)break;}
 float lo=s,hi=s+st;for(int j=0;j<7;j++){float m=.5*(lo+hi);if(dp(at(k,vq,m))>=m)lo=m;else hi=m;}
 vec3 a=texture2D(A,at(k,vq,lo)).rgb;a=mix(a,a*a*(3.-2.*a),.22);a*=vec3(1.02,1.,.965)*tone*(1.-.105*dot(n,n));gl_FragColor=vec4(a,1.);}`;
/* dinding: muka (plester, kosen jati) dan sisi yang menghadap ruangan */
const WV = 'attribute vec2 g;varying vec2 n;void main(){n=g*2.-1.;gl_Position=vec4(n,0.,1.);}';
const WF = `precision highp float;varying vec2 n;uniform vec4 e;uniform float vert,asp;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
vec3 teak(vec2 p){float r=ns(vec2(p.x*34.,p.y*1.1))*.6+ns(vec2(p.x*120.,p.y*2.6))*.4;float k=ns(vec2(p.x*9.+ns(p*vec2(3.,.7))*2.,p.y*.5));return mix(vec3(.33,.19,.11),vec3(.60,.38,.23),r*.6+k*.4);}
void main(){float a=vert>.5?n.y:n.x,b=vert>.5?n.x*asp:n.y;float fl=e.x,fr=e.y,nl=e.z,nr=e.w;
 float lo=min(fl,nl),hi=max(fr,nr);
 if(a<lo||a>hi){float d=a<lo?lo-a:a-hi;float s=.5*exp(-d*d*42.);gl_FragColor=vec4(0.03,.02,.015,s);return;}
 vec3 col;
 if(a>=nl&&a<=nr){float x=(a-nl)/(nr-nl),j=min(x,1.-x)*(nr-nl);vec2 q=vec2(a-nl,b);
  float pl=ns(q*vec2(26.,26.))*.5+ns(q*90.)*.5;col=vec3(.80,.74,.655)*(.90+.08*pl);col*=mix(.62,1.,smoothstep(0.,.55,vert>.5?x:1.-abs(x-.5)*1.4));
  if(j<.046){col=teak(vec2(j,b))*(.82+.3*smoothstep(.0,.012,j));col*=1.-.55*smoothstep(.040,.046,j);}
  else col*=1.-.35*exp(-(j-.046)*60.);
 }else{float d=a<nl?(nl-a)/max(nl-fl,.001):(a-nr)/max(fr-nr,.001);vec2 q=vec2(d*.5,b*(1.+d*.5));col=teak(vec2(b*(1.-d*.35)*.55,d*1.6))*mix(.62,.24,d);}
 gl_FragColor=vec4(col*.86,1.);}`;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = x => x * x * x * (x * (x * 6 - 15) + 10), mix = (a, b, t) => a + (b - a) * t;

window.LareTour = function (root) {
  const stage = root.querySelector('.stage3d'), canvas = root.querySelector('canvas'), base = root.querySelector('.tour-base');
  const caps = [...root.querySelectorAll('.rm')], cells = [...root.querySelectorAll('.plan [data-room]')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, N = ROOMS.length, SPAN = N - 1 + .7;
  let gl, P, W, gl2, tex = [], pos = -1, dead = false, raf = 0, last = 0, shown = -2, ptr = [0, 0], pt = [0, 0], t0 = 0;
  const track = () => Math.max(1, root.offsetHeight - stage.offsetHeight);
  const target = () => clamp((scrollY - root.offsetTop) / track()) * SPAN;

  const prog = (vs, fs, names) => { const p = gl.createProgram(); gl.bindAttribLocation(p, 0, 'g'); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error('link'); const o = {p}; names.split(' ').forEach(k => o[k] = gl.getUniformLocation(p, k)); return o; };
  function setup() {
    const opt = {alpha:false, antialias:false, powerPreference:'high-performance'}; gl = canvas.getContext('webgl2', opt); gl2 = !!gl; gl = gl || canvas.getContext('webgl', opt);
    if (!gl) return false;
    P = prog(SV, FS, 'A D f c v off t far tone'); W = prog(WV, WF, 'e vert asp');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0,0,2,0,0,2]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.clearColor(.08, .055, .04, 1); return true;
  }
  const texture = (im, mip) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); if (mip && gl2) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip && gl2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); return t; };
  function room(i, off, cam, w, h) {
    const R = ROOMS[i], T = tex[i], a = (w / h) / (T.w / T.h), z = .95, c = (a > 1 ? [1, 1 / a] : [a, 1]).map(x => x * z), f = R.f.map((x, j) => clamp(x, c[j] / 2, 1 - c[j] / 2));
    const v = R.v.map((x, j) => clamp(x, f[j] - c[j] * .3, f[j] + c[j] * .3));
    [T.a, T.d].forEach((x, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, x); });
    gl.uniform2fv(P.f, f); gl.uniform2fv(P.c, c); gl.uniform2fv(P.v, v); gl.uniform2fv(P.off, off); gl.uniform3fv(P.t, cam); gl.uniform1f(P.far, R.far); gl.uniform1f(P.tone, R.tone);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function draw(now) {
    const i = Math.min(N - 1, Math.floor(pos)), u = pos - i, R = ROOMS[i], raw = R.to ? clamp((u - HOLD) / (1 - HOLD)) : 0, s = calm || !gl ? (raw > .5 ? 1 : 0) : ease(raw), j = i + 1;
    const on = s < .3 ? i : s > .74 ? j : -1;
    if (on !== shown) { shown = on; caps.forEach((c, k) => c.classList.toggle('on', k === on)); if (on >= 0) { cells.forEach((c, k) => +c.dataset.room === on ? c.setAttribute('aria-current', 'true') : c.removeAttribute('aria-current')); if (!gl) fallback(on); } }
    if (!gl || !tex[i] || (s > 0 && !tex[j])) return;
    const d = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(stage.clientWidth * d), h = Math.round(stage.clientHeight * d);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(P.p); gl.uniform1i(P.A, 0); gl.uniform1i(P.D, 1);
    const go = calm ? 0 : 1, walk = (r, x) => { const e = clamp((x + (r ? 1 - HOLD : 0)) / (1 + (r ? 1 - HOLD : 0))); return go * ROOMS[r].z * mix(e, e * e * (3 - 2 * e), .6); };
    const intro = go * (i ? 0 : .12 * (1 - Math.pow(1 - clamp((now - t0) / 2600), 3))), D = R.to || [0, 0], L = 2 + GAP, k = .22 * go, mx = ptr[0] * .07 * go, my = ptr[1] * .045 * go;
    /* tiap ruangan hanya digambar di sisi dindingnya sendiri */
    const cut = first => { if (s <= 0 || s >= 1) return gl.disable(gl.SCISSOR_TEST); const sg = D[0] + D[1], e = (sg * (1 + GAP / 2 - s * L) + 1) / 2, ax = D[1] ? h : w, q = Math.round(clamp(e) * ax), low = first === (sg > 0), a0 = low ? 0 : q, len = low ? q : ax - q; gl.enable(gl.SCISSOR_TEST); D[1] ? gl.scissor(0, a0, w, len) : gl.scissor(a0, 0, len, h); };
    if (s < 1) cut(true);
    if (s < 1) room(i, [-D[0] * s * L, -D[1] * s * L], [mx + D[0] * k * s, my + D[1] * k * s, Math.min(.86, walk(i, u) + intro * (1 - u))], w, h);
    if (s > 0) { cut(false); room(j, [D[0] * (1 - s) * L, D[1] * (1 - s) * L], [mx - D[0] * k * (1 - s), my - D[1] * k * (1 - s), walk(j, u - 1)], w, h);
      gl.disable(gl.SCISSOR_TEST);
      if (s < 1) { const sg = D[0] + D[1], cf = sg * (1 + GAP / 2 - s * L), cn = cf * 1.34, half = D[1] ? .24 : Math.min(.34, .2 * Math.max(1, 1.25 * h / w));
        gl.useProgram(W.p); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.uniform4f(W.e, cf - GAP / 2 - .01, cf + GAP / 2 + .01, cn - half, cn + half); gl.uniform1f(W.vert, D[1] ? 1 : 0); gl.uniform1f(W.asp, w / h);
        gl.drawArrays(gl.TRIANGLES, 0, 3); } }
    canvas.classList.add('on');
  }
  function fallback(i) { const R = ROOMS[i], T = window.LARE_TOUR?.[R.k]; if (i && !T) return; base.src = T ? T[2] : 'img/tur-santai.webp'; base.style.objectPosition = `${R.f[0] * 100}% ${R.f[1] * 100}%`; }
  function tick(now) { raf = 0; if (dead) return; const t = target(); t0 ||= tex[0] ? now : 0; pos = pos < 0 || calm ? t : pos + (t - pos) * (1 - Math.exp(-Math.min(.1, (now - last) / 1000) * 5.4)); last = now; if (Math.abs(t - pos) < .0004) pos = t;
    let mv = 0; for (const a of [0, 1]) { const q = (pt[a] - ptr[a]) * .06; ptr[a] += q; mv += Math.abs(q); }
    draw(now); if (pos !== t || mv > .0004 || (!calm && gl && (!t0 || now - t0 < 2700))) kick(); }
  const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(tick); };
  const onScroll = () => { document.body.classList.toggle('in-tour', scrollY < root.offsetTop + root.offsetHeight - 150); kick(); };
  const onPtr = e => { if (e.pointerType === 'touch' || calm) return; pt = [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2]; kick(); };
  const jump = i => scrollTo({top: root.offsetTop + track() * (i + (i ? .12 : 0)) / SPAN, behavior: calm ? 'auto' : 'smooth'});
  root.addEventListener('click', e => { const b = e.target.closest('[data-room]'); if (b) jump(+b.dataset.room); });
  addEventListener('scroll', onScroll, {passive:true}); addEventListener('resize', kick); stage.addEventListener('pointermove', onPtr);
  const lose = () => { gl = null; tex = []; canvas.classList.remove('on'); fallback(Math.max(0, shown)); };
  canvas.addEventListener('webglcontextlost', lose);
  const pic = src => { const im = new Image(); im.src = src; return im.decode().then(() => im); };
  const ambil = k => window.LARE_TOUR?.[k] ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = `tur-${k}.js`; s.onload = ok; s.onerror = no; document.body.append(s); });
  (async () => { let ok = false; try { ok = setup(); } catch (e) { console.warn('LARE tour', e.message); } if (!ok) lose();
    for (let i = 0; i < N; i++) { try { await ambil(ROOMS[i].k); if (dead) return; if (!gl) { fallback(Math.max(0, shown)); continue; } const T = window.LARE_TOUR[ROOMS[i].k], [x, y] = await Promise.all(T.slice(2).map(pic)); if (dead || !gl) return; tex[i] = {a: texture(x, true), d: texture(y), w: T[0], h: T[1]}; kick(); } catch { if (!i) lose(); return; } } })();
  onScroll();
  return () => { dead = true; cancelAnimationFrame(raf); removeEventListener('scroll', onScroll); removeEventListener('resize', kick); document.body.classList.remove('in-tour'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); };
};
window.LARE_ROOMS = ROOMS;
}
