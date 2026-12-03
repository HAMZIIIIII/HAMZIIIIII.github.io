/* Ahmed Mansour · growth engine.
   One WebGL canvas, points and hairlines only, no libraries. The scene is a belt loop: you fly
   down its front strand through five stations, a flywheel drives it at the bottom, and the
   loop is revealed at the end. Scroll is the camera. */
(() => {
"use strict";
const SELF = document.currentScript.src;
document.documentElement.classList.remove("no-js");
const boot = () => {
const D = document, H = D.documentElement;
const RTL = H.dir === "rtl", MIR = RTL ? -1 : 1;
const REDUCE = matchMedia("(prefers-reduced-motion: reduce)").matches;
const BASE = new URL(".", SELF).href;
const T_ = JSON.parse(D.getElementById("i18n").textContent);
const $ = (s, r = D) => r.querySelector(s), $$ = (s, r = D) => Array.from(r.querySelectorAll(s));
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // repeatable layout
const TAU = Math.PI * 2;


/* ---------------------------------------------------------------- the loop (shared with GLSL) */
const LH = 90, LR = 10, LZ = -10, LL = 2 * LH + 2 * Math.PI * LR;
const YA = -14, YL = -32, YC = -53, YX = -74, YF = -LH; // station heights; flywheel = bottom pulley
const GLSL_LOOP = `
const float PI=3.14159265,LH=${LH}.,LR=${LR}.,LZ=${LZ}.,LL=${LL.toFixed(4)};
vec3 loopP(float s,out vec3 T){
  s=mod(s,LL);
  if(s<LH){T=vec3(0.,-1.,0.);return vec3(0.,-s,0.);}
  s-=LH;
  if(s<PI*LR){float f=s/LR;T=vec3(0.,-cos(f),-sin(f));return vec3(0.,-LH-LR*sin(f),LZ+LR*cos(f));}
  s-=PI*LR;
  if(s<LH){T=vec3(0.,1.,0.);return vec3(0.,-LH+s,2.*LZ);}
  s-=LH;float f=s/LR;T=vec3(0.,cos(f),sin(f));return vec3(0.,LR*sin(f),LZ-LR*cos(f));
}`;
function loopP(s) {
  s = ((s % LL) + LL) % LL;
  if (s < LH) return [0, -s, 0];
  s -= LH; const PR = Math.PI * LR;
  if (s < PR) { const f = s / LR; return [0, -LH - LR * Math.sin(f), LZ + LR * Math.cos(f)]; }
  s -= PR;
  if (s < LH) return [0, -LH + s, 2 * LZ];
  s -= LH; const f = s / LR; return [0, LR * Math.sin(f), LZ - LR * Math.cos(f)];
}

/* ---------------------------------------------------------------- matrices (column-major) */
const M = {
  persp(fy, a, n, f, sx, sy) { const t = 1 / Math.tan(fy / 2), nf = 1 / (n - f);
    return [t / a, 0, 0, 0, 0, t, 0, 0, -sx, -sy, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]; }, // -sx: lens shift
  look(e, c) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = zz, xy = 0, xz = -zx; l = Math.hypot(xx, xz) || 1; xx /= l; xz /= l; // up = +y
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1];
  },
  mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
  T: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  S: (k) => [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1],
  RX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
  RY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
  RZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
};
const chain = (...m) => m.reduce((a, b) => M.mul(a, b));
const FLIP = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; // Arabic: the whole film is mirrored
const xf = (m, p) => { const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, w]; };

/* ---------------------------------------------------------------- DOM */
const cv = $("#gl"), photo = $(".photo"), chat = $(".chat"), msgs = $$(".chat [data-at]");
const secs = $$("[data-stage]"), cards = secs.map((s) => $(".card", s));
const where = $(".where"), mapDot = $(".map circle"), boot = $(".boot"), pctEl = $(".pct"), bootRun = $(".boot .run");
const book = $(".book"), biz = $("#biz");
const NAMES = [T_.start].concat(secs.slice(1).map((s) => $("h2", s).textContent));

/* ---------------------------------------------------------------- sound: synthesised, off until asked */
const AU = { on: false };
function audioInit() {
  const C = new (window.AudioContext || window.webkitAudioContext)();
  const master = C.createGain(); master.gain.value = 0;
  const comp = C.createDynamicsCompressor(); master.connect(comp); comp.connect(C.destination);
  const dly = C.createDelay(1), fb = C.createGain(), wet = C.createGain(); dly.delayTime.value = 0.27; fb.gain.value = 0.35; wet.gain.value = 0.3;
  dly.connect(fb); fb.connect(dly); dly.connect(wet); wet.connect(master);
  const fx = C.createGain(); fx.connect(master); fx.connect(dly);
  const lp = C.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 180; lp.Q.value = 0.8;
  const dg = C.createGain(); dg.gain.value = 0.26; lp.connect(dg); dg.connect(master);
  [[55, "sine", 0.55], [82.41, "triangle", 0.16], [110.6, "sine", 0.2], [164.81, "sine", 0.05]].forEach(([f, t, g]) => {
    const o = C.createOscillator(), og = C.createGain(); o.type = t; o.frequency.value = f; og.gain.value = g; o.connect(og); og.connect(lp); o.start(); });
  const lfo = C.createOscillator(), lg = C.createGain(); lfo.frequency.value = 0.06; lg.gain.value = 50; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
  const nb = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const ns = C.createBufferSource(), sbp = C.createBiquadFilter(), sg = C.createGain(); ns.buffer = nb; ns.loop = true;
  sbp.type = "bandpass"; sbp.frequency.value = 5200; sbp.Q.value = 0.7; sg.gain.value = 0; ns.connect(sbp); sbp.connect(sg); sg.connect(fx); ns.start();
  const hum = C.createOscillator(), hlp = C.createBiquadFilter(), hg = C.createGain(); hum.type = "sawtooth"; hum.frequency.value = 62;
  hlp.type = "lowpass"; hlp.frequency.value = 260; hg.gain.value = 0; hum.connect(hlp); hlp.connect(hg); hg.connect(master); hum.start();
  const p1 = C.createOscillator(), p2 = C.createOscillator(), pf = C.createBiquadFilter(), pg = C.createGain();
  p1.type = p2.type = "sawtooth"; p1.frequency.value = 220; p2.frequency.value = 221.7; pf.type = "lowpass"; pf.frequency.value = 300; pg.gain.value = 0;
  p1.connect(pf); p2.connect(pf); pf.connect(pg); pg.connect(fx); p1.start(); p2.start();
  Object.assign(AU, { C, master, lp, sg, hum, hg, pf, pg, nb, fx, last: {} });
}
function blip(kind, gap = 0.05) {
  if (!AU.on) return;
  const C = AU.C, t = C.currentTime;
  if (t - (AU.last[kind] || 0) < gap) return; AU.last[kind] = t;
  const env = (node, peak, dur) => { const g = C.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); node.connect(g); g.connect(AU.fx); return g; };
  const noise = (f, q, peak, dur) => { const s = C.createBufferSource(), b = C.createBiquadFilter(); s.buffer = AU.nb; b.type = "bandpass"; b.frequency.value = f; b.Q.value = q; s.connect(b); env(b, peak, dur); s.start(t, Math.random()); s.stop(t + dur + 0.02); };
  const tone = (f, peak, dur, type = "sine", f2) => { const o = C.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur); env(o, peak, dur); o.start(t); o.stop(t + dur + 0.02); };
  if (kind === "pulse") tone(74, 0.32, 0.7, "sine", 42);
  if (kind === "tick") noise(3400, 6, 0.1, 0.03);
  if (kind === "click") { noise(1900, 9, 0.16, 0.02); tone(1250, 0.03, 0.04, "square"); }
  if (kind === "chime") [880, 1318.5, 1760, 2637].forEach((f, i) => tone(f, 0.12 / (i + 1), 2.4 - i * 0.4));
  if (kind === "coin") { tone(1318.5, 0.05, 0.3, "triangle"); tone(1975.5, 0.03, 0.22); } // a viewer became a payer
}
function audioUpdate(at, shimmer, swell, flowMul) {
  if (!AU.C) return;
  const t = AU.C.currentTime, k = 0.25;
  AU.lp.frequency.setTargetAtTime(150 + 110 * at, t, k);
  AU.sg.gain.setTargetAtTime(clamp(shimmer) * 0.09, t, 0.08);
  AU.pg.gain.setTargetAtTime(swell * 0.06, t, k); AU.pf.frequency.setTargetAtTime(300 + 2600 * swell, t, k);
  AU.hg.gain.setTargetAtTime(0.05 * ss(4.7, 5.2, at), t, k); AU.hum.frequency.setTargetAtTime(52 + 26 * flowMul, t, k);
}
$$("[data-sound]").forEach((b) => b.addEventListener("click", () => {
  if (!AU.C) audioInit();
  AU.on = !AU.on; AU.C.resume();
  AU.master.gain.setTargetAtTime(AU.on ? 0.6 : 0, AU.C.currentTime, 0.4);
  $$("[data-sound]").forEach((x) => x.setAttribute("aria-pressed", String(AU.on)));
}));

/* ---------------------------------------------------------------- record drawer + nav */
const rec = $("dialog.rec");
$$("[data-record]").forEach((b) => b.addEventListener("click", () => rec.showModal()));
$$("[data-close]").forEach((b) => b.addEventListener("click", () => rec.close()));
rec.addEventListener("click", (e) => { if (e.target === rec) rec.close(); });
let secTop = [], secH = [];
function go(i) { scrollTo({ top: secTop[i] + (i ? secH[i] * 0.3 : 0), behavior: REDUCE ? "auto" : "smooth" }); }
$$(".stages a").forEach((a, i) => a.addEventListener("click", (e) => { e.preventDefault(); go(i); a.blur(); }));
cards.forEach((c, i) => c && c.addEventListener("focusin", () => { if (!c.vis) go(i); })); // tabbing into an off-stage card brings it on screen
const MAPPTS = [[5, 8], [5, 12.5], [5, 17], [5, 22], [5, 27], [12, 39], [19, 20]];
$(".map").addEventListener("click", (e) => {
  if (!e.detail) { $(".stages a").focus(); return; } // keyboard: open the stage list
  const r = $(".map svg").getBoundingClientRect();
  let fx = (e.clientX - r.left) / r.width; if (RTL) fx = 1 - fx;
  if (fx > 1.2 || fx < -0.2) { go(Math.min(6, Math.round(state.atS) + 1)); return; } // tapped the label: next stage
  if (fx > 0.62) { go(6); return; }
  const y = ((e.clientY - r.top) / r.height) * 40; let best = 0;
  MAPPTS.slice(0, 6).forEach((p, i) => { if (Math.abs(p[1] - y) < Math.abs(MAPPTS[best][1] - y)) best = i; });
  go(best);
});

/* ---------------------------------------------------------------- state */
const state = { at: 0, atS: 0, time: 0, flow: 0, flowMul: 1, dPrev: 0, ready: false };
const PHONE = innerWidth < 760;
const NP = PHONE ? 12000 : 24000, NM = PHONE ? 1600 : 3000;
const REPLIES = 19500; // one dot per AI reply written in production (ownyourautomation.com, read 2026-12-01)

const gl = cv.getContext("webgl", { antialias: true, alpha: false, powerPreference: "high-performance" });
if (!gl) { H.classList.add("no-gl"); boot && boot.remove(); return; }

/* ---------------------------------------------------------------- shaders */
const FS_PT = `precision mediump float;uniform vec3 u_c1,u_c2;varying float v_a,v_l;
void main(){vec2 d=gl_PointCoord-.5;float r=dot(d,d)*4.;if(r>1.)discard;float a=1.-r;a*=a*v_a;gl_FragColor=vec4(mix(u_c1,u_c2,v_l)*a,a);}`;
const VS_FLOW = `precision highp float;
attribute vec3 a_home;attribute vec4 a_seed;attribute vec2 a_lum;
uniform mat4 u_vp;uniform float u_flow,u_k,u_size,u_h,u_alpha,u_far,u_kmul,u_time,u_energy;uniform vec3 u_kick;
varying float v_a,v_l;${GLSL_LOOP}
void main(){
  float spd=a_seed.w,h=fract(a_seed.x*7.31+a_seed.y*3.17);vec3 T;vec3 p=loopP(a_seed.x+u_flow*spd,T);vec3 N=vec3(0.,-T.z,T.y);
  float th=a_seed.y+u_flow*.45*spd;
  float br=1.+.22*u_energy+.1*sin(u_time*1.1+h*25.); // the stream breathes, and swells while you scroll
  vec3 fp=p+a_seed.z*br*(cos(th)*vec3(1.,0.,0.)+sin(th)*N);
  fp+=(.05+.1*u_energy)*vec3(sin(u_time*.9+h*40.),sin(u_time*.7+h*31.),sin(u_time*.8+h*57.)); // gentle sway off the rail
  float k=smoothstep(a_lum.y,a_lum.y+.45,u_k*1.25);
  vec3 c=a_home+u_kick*(.5+fract(a_seed.x*13.7));
  vec3 pos=mix(mix(a_home,c,k),mix(c,fp,k),k);
  vec4 q=u_vp*vec4(pos,1.);gl_Position=q;float w=max(q.w,.2);
  float tw=.7+.3*sin(u_time*(1.2+2.4*h)+h*60.);                 // each particle twinkles at its own rhythm
  float sp=pow(max(0.,sin(u_time*(.6+h)+h*90.)),36.)*k;          // and now and then one glints
  gl_PointSize=clamp(u_size*mix(.55+.9*a_lum.x,u_kmul,k)*(1.+.6*sp)*u_h/w,1.,40.);
  v_a=u_alpha*(mix(.4+.6*a_lum.x,.8,k)*mix(1.,tw,k)+.6*sp)*clamp(1.6-w/u_far,.1,1.);
  v_l=min(1.,mix(a_lum.x,.12+.4*fract(a_seed.x*7.1),k)+.7*sp);
}`;
const VS_PT = `precision highp float;attribute vec3 a_pos;attribute vec4 a_aux;
uniform mat4 u_mvp;uniform float u_size,u_h,u_alpha,u_far,u_rev,u_time,u_tw,u_hk;varying float v_a,v_l;
void main(){vec4 q=u_mvp*vec4(a_pos,1.);gl_Position=q;float w=max(q.w,.2);
  float r=smoothstep(a_aux.y-.06,a_aux.y,u_rev);
  // twinkle: a stable per-point phase (from the key for points the CPU moves, from position otherwise)
  float h=u_hk>.5?fract(a_aux.y*91.7):fract(sin(dot(a_pos.xy+a_pos.z,vec2(12.9898,78.233)))*43758.5453);
  float tw=1.-u_tw*(.3-.3*sin(u_time*(1.+2.2*h)+h*50.));
  float sp=u_tw*pow(max(0.,sin(u_time*(.5+h)+h*80.)),56.);
  gl_PointSize=clamp(u_size*a_aux.x*(1.+.6*sp)*u_h/w,1.,64.);
  v_a=u_alpha*r*(a_aux.z*tw+.6*sp)*clamp(1.6-w/u_far,.1,1.);v_l=min(1.,a_aux.w+.85*sp);}`;
const VS_LN = `precision highp float;attribute vec4 a_p;uniform mat4 u_mvp;uniform float u_alpha,u_far;varying float v_a;
void main(){vec4 q=u_mvp*vec4(a_p.xyz,1.);gl_Position=q;v_a=u_alpha*a_p.w*clamp(1.6-max(q.w,.2)/u_far,.14,1.);}`;
const FS_LN = `precision mediump float;uniform vec3 u_c;varying float v_a;void main(){gl_FragColor=vec4(u_c*v_a,v_a);}`;
const VS_Q = `precision highp float;attribute vec2 a_c;uniform mat4 u_mvp;uniform vec2 u_sz,u_pp;uniform float u_bb,u_mir;varying vec2 v_uv;
void main(){
  if(u_bb>.5){vec4 c=u_mvp*vec4(0.,0.,0.,1.);gl_Position=c+vec4(a_c.x*u_sz.x*u_pp.x,a_c.y*u_sz.y*u_pp.y,0.,0.);}
  else gl_Position=u_mvp*vec4(a_c*u_sz,0.,1.);
  v_uv=vec2(a_c.x+.5,.5-a_c.y);if(u_mir<0.&&u_bb<.5)v_uv.x=1.-v_uv.x;}`;
const FS_Q = `precision mediump float;uniform sampler2D u_tex;uniform vec3 u_tint;uniform float u_alpha;varying vec2 v_uv;
void main(){vec4 t=texture2D(u_tex,v_uv);gl_FragColor=vec4(t.rgb*u_tint,t.a)*u_alpha;}`;

function program(vs, fs) {
  const p = gl.createProgram();
  [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, src]) => {
    const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s); });
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, a = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) { const n = gl.getActiveAttrib(p, i).name; a[n] = gl.getAttribLocation(p, n); }
  return { p, u, a };
}
let PF, PP, PLN, PQ;
try { PF = program(VS_FLOW, FS_PT); PP = program(VS_PT, FS_PT); PLN = program(VS_LN, FS_LN); PQ = program(VS_Q, FS_Q); }
catch (err) { console.error(err); H.classList.add("no-gl"); boot && boot.remove(); return; }

const buf = (data, dyn) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, dyn ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); return b; };
const upd = (b, data) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); };
let on = [];
function use(pr, layout) {
  gl.useProgram(pr.p); const want = [];
  layout.forEach(([n, b, size, stride, off]) => { const l = pr.a[n]; if (l == null || l < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride * 4, off * 4); want.push(l); });
  on.forEach((l) => { if (!want.includes(l)) gl.disableVertexAttribArray(l); }); on = want;
}
const U = (pr, n, v) => { const l = pr.u[n]; if (!l) return; if (typeof v === "number") gl.uniform1f(l, v); else if (v.length === 2) gl.uniform2fv(l, v); else if (v.length === 3) gl.uniform3fv(l, v); else gl.uniformMatrix4fv(l, false, v); };

const CY = [0, 0.76, 0.78], WH = [0.96, 0.97, 0.98], MU = [0.58, 0.64, 0.72], BG = [0.043, 0.059, 0.078];

/* ---------------------------------------------------------------- geometry helpers: lines are [x,y,z,alpha] pairs */
const seg = (a, p, q, al = 1) => a.push(p[0], p[1], p[2] || 0, al, q[0], q[1], q[2] || 0, al);
const poly = (a, pts, al = 1, closed = false) => { for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) seg(a, pts[i], pts[(i + 1) % pts.length], al); };
const circ = (n, r, cx = 0, cy = 0, z = 0, a0 = 0) => Array.from({ length: n }, (_, i) => { const t = a0 + (i / n) * TAU; return [cx + r * Math.cos(t), cy + r * Math.sin(t), z]; });
function rrect(w, h, r, z = 0) {
  const p = [], q = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 0.25], [-w / 2 + r, -h / 2 + r, 0.5], [w / 2 - r, -h / 2 + r, 0.75]];
  q.forEach(([cx, cy, o]) => { for (let i = 0; i <= 6; i++) { const t = (o + i / 24) * TAU; p.push([cx + r * Math.cos(t), cy + r * Math.sin(t), z]); } });
  return p;
}
const box = (a, cx, cy, w, h, d, al) => { const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = -d / 2, z1 = d / 2;
  [[z1, al], [z0, al * 0.45]].forEach(([z, A]) => poly(a, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], A, true));
  [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y]) => seg(a, [x, y, z0], [x, y, z1], al * 0.6)); };
function gearPts(N, rp, h) { // trapezoid teeth centred on angles k*pitch
  const p = [], pitch = TAU / N, r0 = rp - h / 2, r1 = rp + h / 2;
  for (let k = 0; k < N; k++) { const c = k * pitch;
    [[-0.5, r0], [-0.27, r0], [-0.15, r1], [0.15, r1], [0.27, r0]].forEach(([f, r]) => p.push([r * Math.cos(c + f * pitch), r * Math.sin(c + f * pitch), 0])); }
  return p;
}
class Lines { constructor(arr, dyn) { this.b = buf(new Float32Array(arr), dyn); this.n = arr.length / 4; }
  set(arr) { upd(this.b, new Float32Array(arr)); this.n = arr.length / 4; } }

/* ---------------------------------------------------------------- scene objects */
const S = {};
function buildScene() {
  // the belt: a bright core and two faint rails
  const L = []; const n = 520;
  for (let i = 0; i < n; i++) { const p = loopP((i / n) * LL), q = loopP(((i + 1) / n) * LL);
    seg(L, p, q, 0.22); seg(L, [0.55, p[1], p[2]], [0.55, q[1], q[2]], 0.07); seg(L, [-0.55, p[1], p[2]], [-0.55, q[1], q[2]], 0.07); }
  S.belt = new Lines(L);

  // 1 attention: OYA panel frame + pulse ring
  const PW = 4.6, PH = PW * 563 / 1024; S.pw = PW; S.ph = PH;
  const F = []; poly(F, [[-PW / 2, -PH / 2], [PW / 2, -PH / 2], [PW / 2, PH / 2], [-PW / 2, PH / 2]], 0.55, true);
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => { const x = sx * (PW / 2 + 0.12), y = sy * (PH / 2 + 0.12);
    seg(F, [x, y], [x - sx * 0.38, y], 1); seg(F, [x, y], [x, y - sy * 0.38], 1); });
  S.frame = new Lines(F);
  const R1 = []; poly(R1, circ(120, 1), 1, true); S.ring = new Lines(R1);
  S.market = { home: new Float32Array(NM * 3), ph: new Float32Array(NM * 3), d: new Float32Array(NM), data: new Float32Array(NM * 7) };
  for (let i = 0; i < NM; i++) { const m = S.market;
    m.home[i * 3] = (rnd() * 2 - 1) * 8.5; m.home[i * 3 + 1] = (rnd() * 2 - 1) * 6.5; m.home[i * 3 + 2] = -7 + rnd() * 12;
    m.ph[i * 3] = rnd() * TAU; m.ph[i * 3 + 1] = rnd() * TAU; m.ph[i * 3 + 2] = 0.4 + rnd() * 0.8;
    m.d[i] = clamp(Math.hypot(m.home[i * 3] + 0.4, m.home[i * 3 + 1] - 0.6, m.home[i * 3 + 2] - 2.2) / 12); }
  S.market.b = buf(S.market.data, true);

  // 2 leads: an illustrative growth system (not a client's real flow), read top to bottom:
  // ads → lead capture → AI scoring → lead types → a funnel and a VSL per type → booked call → paid
  const LX = [-2.3, 0, 2.3]; S.LX = LX;
  const N = (id, x, y, w, h, row, kind = "box") => ({ id, x, y, w, h, row, kind });
  S.ln = [N("meta", -2.3, 6.2, 1.95, 0.72, 0), N("google", 0, 6.2, 1.95, 0.72, 0), N("tiktok", 2.3, 6.2, 1.95, 0.72, 0),
    N("capture", 0, 4.5, 4.6, 0.9, 1), N("score", 0, 2.9, 1.24, 1.24, 2, "hex"),
    N("cold", -2.3, 1.25, 1.55, 0.62, 3, "pill"), N("warm", 0, 1.25, 1.55, 0.62, 3, "pill"), N("hot", 2.3, 1.25, 1.55, 0.62, 3, "pill"),
    N("vslLong", -2.3, -2.95, 1.85, 1.04, 5, "vsl"), N("vsl", 0, -2.95, 1.85, 1.04, 5, "vsl"), N("vslShort", 2.3, -2.95, 1.85, 1.04, 5, "vsl"),
    N("booked", 0, -4.85, 3.0, 0.8, 6), N("paid", 0, -6.35, 2.2, 0.9, 7)];
  S.ln.forEach((nd) => { const a = [], { x, y, w, h } = nd;
    if (nd.kind === "hex") { const hx = Array.from({ length: 6 }, (_, i) => [x + 0.62 * Math.cos(Math.PI / 2 + (i * TAU) / 6), y + 0.62 * Math.sin(Math.PI / 2 + (i * TAU) / 6)]);
      [0.2, -0.2].forEach((z, i) => poly(a, hx.map(([p, q]) => [p, q, z]), i ? 0.4 : 0.9, true)); hx.forEach(([p, q]) => seg(a, [p, q, -0.2], [p, q, 0.2], 0.5)); }
    else if (nd.kind === "pill") poly(a, rrect(w, h, h / 2 - 0.01, 0.2).map(([p, q, z]) => [p + x, q + y, z]), 0.95, true);
    else { box(a, x, y, w, h, 0.4, nd.id === "paid" ? 1 : 0.85);
      if (nd.kind === "vsl") { poly(a, [[x - 0.1, y + 0.02 - 0.16, 0.2], [x + 0.17, y + 0.02, 0.2], [x - 0.1, y + 0.02 + 0.16, 0.2]], 0.95, true); // play
        seg(a, [x - 0.78, y - 0.36, 0.2], [x + 0.78, y - 0.36, 0.2], 0.3); } } // progress track
    nd.lines = new Lines(a); });
  // three funnels, one per lead type: wireframe cones the leads spiral down
  S.funnels = LX.map((cx) => { const a = [], yt = 0.3, yb = -1.5, rt = 0.85, rb = 0.2;
    [[yt, rt, 0.85], [lerp(yt, yb, 0.45), lerp(rt, rb, 0.45), 0.4], [yb, rb, 0.6]].forEach(([y, r, al]) => poly(a, circ(44, r).map(([p, q]) => [cx + p, y, q]), al, true));
    for (let k = 0; k < 12; k++) { const t = (k / 12) * TAU; seg(a, [cx + rt * Math.cos(t), yt, rt * Math.sin(t)], [cx + rb * Math.cos(t), yb, rb * Math.sin(t)], 0.28); }
    return new Lines(a); });
  const bez = (p0, p3, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, v = 1 - t, my = (p0[1] + p3[1]) / 2; // vertical S-curve
    return [v * v * v * p0[0] + 3 * v * v * t * p0[0] + 3 * v * t * t * p3[0] + t * t * t * p3[0], v * v * v * p0[1] + 3 * v * v * t * my + 3 * v * t * t * my + t * t * t * p3[1], 0]; });
  S.edges = [];
  const edge = (pts, row) => { const a = []; poly(a, pts, 0.65); S.edges.push({ l: new Lines(a), row }); };
  LX.forEach((x) => { edge(bez([x, 5.84], [x * 0.45, 4.95]), 0); edge(bez([x * 0.25, 2.28], [x, 1.56]), 2);
    edge([[x, 0.94, 0], [x, 0.3, 0]], 3); edge([[x, -1.5, 0], [x, -2.43, 0]], 4); edge(bez([x, -3.47], [x * 0.4, -4.45]), 5); });
  edge([[0, 4.05, 0], [0, 3.52, 0]], 1); edge([[0, -5.25, 0], [0, -5.9, 0]], 6);
  const R = []; seg(R, [-3.65, 6.6], [-3.65, -6.8], 0.45);
  S.railRows = [["rSource", 6.2], ["rCapture", 4.5], ["rQualify", 2.9], ["rSegment", 1.25], ["rFunnel", -0.6], ["rWatch", -2.95], ["rConvert", -5.6]];
  S.railRows.forEach(([, y]) => seg(R, [-3.65, y], [-3.45, y], 0.8)); S.rail = new Lines(R);
  S.unit = new Lines([0, 0, 0, 1, 1, 0, 0, 1]);
  // one path per (ad source, lead type); leads spiral down their funnel
  S.paths = [0, 1, 2].map((s) => [0, 1, 2].map((t) => { const x = LX[t], pts = [[LX[s], 6.2, 0.3]];
    bez([LX[s], 5.84], [LX[s] * 0.45, 4.95], 10).forEach((p) => pts.push([p[0], p[1], 0.3]));
    const iC = pts.length; pts.push([0, 4.5, 0.3], [0, 2.9, 0.3]);
    bez([x * 0.25, 2.28], [x, 1.56], 10).forEach((p) => pts.push([p[0], p[1], 0.3]));
    pts.push([x, 1.25, 0.3], [x, 0.3, 0.75]);
    for (let i = 0; i <= 36; i++) { const f = i / 36, r = lerp(0.75, 0.15, f), a = f * TAU * 2.25; pts.push([x + r * Math.sin(a), lerp(0.3, -1.5, f), r * Math.cos(a)]); }
    const iV = pts.length; pts.push([x, -2.95, 0.3]);
    bez([x, -3.47], [x * 0.4, -4.45], 10).forEach((p) => pts.push([p[0], p[1], 0.3]));
    const iB = pts.length; pts.push([0, -4.85, 0.3]); const iP = pts.length; pts.push([0, -6.35, 0.3]);
    const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    return { pts, L, cap: L[iC], ends: [L[iV], L[iB], L[iP]] }; }));
  // who drops where is motion only: cold leads mostly stop at the VSL, hot ones mostly pay. No rates are shown.
  S.leads = Array.from({ length: 96 }, () => { const t = rnd() < 0.42 ? 0 : rnd() < 0.6 ? 1 : 2, q = rnd();
    return { s: Math.floor(rnd() * 3), t, ph: rnd(), sp: 0.85 + rnd() * 0.3, out: q < [0.15, 0.35, 0.65][t] ? 2 : q < [0.3, 0.55, 0.85][t] ? 1 : 0, prev: 0 }; });
  S.leadData = new Float32Array(96 * 7); S.leadB = buf(S.leadData, true); S.paidT = -9;

  // 3 conversation: a glass phone, then 19,500 replies on a sphere around the belt
  const P = [], pw = 3.2, ph = 6.6;
  poly(P, rrect(pw, ph, 0.46, 0.12), 0.95, true); poly(P, rrect(pw, ph, 0.46, -0.12), 0.35, true);
  poly(P, rrect(pw - 0.26, ph - 0.26, 0.34, 0.12), 0.3, true);
  [[pw / 2, ph / 2 - 0.46], [-pw / 2, ph / 2 - 0.46], [pw / 2, -ph / 2 + 0.46], [-pw / 2, -ph / 2 + 0.46]].forEach(([x, y]) => seg(P, [x, y, -0.12], [x, y, 0.12], 0.4));
  poly(P, rrect(0.9, 0.2, 0.09, 0.12).map(([x, y, z]) => [x, y + ph / 2 - 0.36, z]), 0.6, true);
  seg(P, [pw / 2 + 0.02, 1.4, 0], [pw / 2 + 0.02, 0.6, 0], 0.6); seg(P, [-pw / 2 - 0.02, 1.8, 0], [-pw / 2 - 0.02, 1.2, 0], 0.6);
  S.phone = new Lines(P);
  const SP = new Float32Array(REPLIES * 7), RS = 12, g = Math.PI * (3 - Math.sqrt(5)); let pole = 0, best = -2;
  for (let i = 0; i < REPLIES; i++) { const y = 1 - ((i + 0.5) / REPLIES) * 2, r = Math.sqrt(1 - y * y), t = i * g;
    const x = Math.cos(t) * r, z = Math.sin(t) * r; if (z > best) { best = z; pole = i; }
    SP.set([x * RS, y * RS, z * RS, 1, Math.acos(z) / Math.PI, 0.55 + rnd() * 0.45, rnd() < 0.1 ? 0.7 : 0], i * 7); }
  SP.set([0, 0, RS, 3.2, 0.08, 1, 1], pole * 7); // this chat: the one bright dot at the front pole, hidden until the pull-back
  S.sphere = buf(SP);

  // 4 close: a machined gear train with two intake ports
  const N1 = 24, N2 = 12, r1 = 2, r2 = 1;
  const g1 = []; poly(g1, gearPts(N1, r1, 0.22), 0.95, true); poly(g1, circ(64, 1.45), 0.45, true); poly(g1, circ(32, 0.45), 0.7, true);
  for (let k = 0; k < 6; k++) { const t = (k / 6) * TAU; seg(g1, [0.45 * Math.cos(t), 0.45 * Math.sin(t)], [1.45 * Math.cos(t), 1.45 * Math.sin(t)], 0.5);
    poly(g1, circ(10, 0.08, 0.95 * Math.cos(t + 0.52), 0.95 * Math.sin(t + 0.52)), 0.6, true); }
  const g2 = []; poly(g2, gearPts(N2, r2, 0.22), 0.95, true); poly(g2, circ(24, 0.28), 0.7, true);
  for (let k = 0; k < 4; k++) { const t = (k / 4) * TAU; seg(g2, [0.28 * Math.cos(t), 0.28 * Math.sin(t)], [0.78 * Math.cos(t), 0.78 * Math.sin(t)], 0.5); }
  S.g1 = new Lines(g1); S.g2 = new Lines(g2); S.N1 = N1; S.N2 = N2;
  const C1 = []; poly(C1, circ(120, 2.62), 0.35, true);
  for (let k = 0; k < 60; k++) { const t = (k / 60) * TAU, l = k % 5 ? 0.09 : 0.2; seg(C1, [2.62 * Math.cos(t), 2.62 * Math.sin(t)], [(2.62 + l) * Math.cos(t), (2.62 + l) * Math.sin(t)], 0.5); }
  const gc = (r1 + r2) * Math.SQRT1_2; S.gc = gc;
  [-1, 1].forEach((s) => { const x = s * gc; seg(C1, [x - 0.2, 6.1], [x - 0.2, gc + 1.25], 0.55); seg(C1, [x + 0.2, 6.1], [x + 0.2, gc + 1.25], 0.55);
    poly(C1, circ(24, 0.2, x, 6.1), 0.7, true); });
  seg(C1, [-0.24, -2.84], [-0.24, -3.4], 0.5); seg(C1, [0.24, -2.84], [0.24, -3.4], 0.5);
  S.chassis = new Lines(C1);
  S.portData = new Float32Array(48 * 7); S.portB = buf(S.portData, true);
  S.cubes = []; S.cubeL = new Lines([], true); S.nextCube = 0;

  // 5 revenue: the flywheel is the bottom pulley that drives the belt
  const W = [];
  poly(W, circ(160, 8.4), 0.9, true); poly(W, circ(160, 7.7), 0.45, true); poly(W, circ(48, 1.3), 0.8, true); poly(W, circ(24, 0.6), 0.6, true);
  for (let k = 0; k < 12; k++) { const t = (k / 12) * TAU; seg(W, [1.3 * Math.cos(t), 1.3 * Math.sin(t)], [7.7 * Math.cos(t), 7.7 * Math.sin(t)], 0.5); }
  for (let k = 0; k < 72; k++) { const t = (k / 72) * TAU; seg(W, [8.4 * Math.cos(t), 8.4 * Math.sin(t)], [8.75 * Math.cos(t), 8.75 * Math.sin(t)], 0.45); }
  S.wheel = new Lines(W);
  const NT = PHONE ? 1600 : 2600, TD = new Float32Array(NT * 7);
  for (let i = 0; i < NT; i++) { const a = rnd() * TAU, b = rnd() * TAU, r = 9.15 + 0.3 * Math.cos(b);
    TD.set([r * Math.cos(a), r * Math.sin(a), 0.3 * Math.sin(b), 0.9 + rnd(), 0, 0.5 + rnd() * 0.5, rnd() * 0.5], i * 7); }
  S.torus = buf(TD); S.NT = NT;
  S.wheelA = 0;

  S.batches = [];
}

/* ---------------------------------------------------------------- textures: OYA panel, labels, glass */
function tex(src) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
function label(text, mono = true) {
  const c = D.createElement("canvas"), x = c.getContext("2d"), f = (mono && !RTL ? '500 40px "IBM Plex Mono", monospace' : '600 40px "IBM Plex Sans Arabic", sans-serif');
  x.font = f; const w = Math.ceil(x.measureText(text).width) + 28; c.width = w; c.height = 64;
  x.font = f; x.fillStyle = "#F6F7F9"; x.textAlign = "center"; x.textBaseline = "middle"; x.direction = RTL ? "rtl" : "ltr";
  x.fillText(text, w / 2, 34);
  return { t: tex(c), a: w / 64 };
}
let QUAD, TX = {};
function buildTextures(oyaImg) {
  QUAD = buf(new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]));
  TX.oya = tex(oyaImg);
  const gcv = D.createElement("canvas"); gcv.width = 4; gcv.height = 64; const gx = gcv.getContext("2d"), gr = gx.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, "rgba(255,255,255,.9)"); gr.addColorStop(1, "rgba(255,255,255,.15)"); gx.fillStyle = gr; gx.fillRect(0, 0, 4, 64);
  TX.glass = tex(gcv);
  const sc = D.createElement("canvas"); sc.width = sc.height = 4; const sx = sc.getContext("2d"); sx.fillStyle = "#fff"; sx.fillRect(0, 0, 4, 4); TX.solid = tex(sc);
  const dc = D.createElement("canvas"); dc.width = dc.height = 128; const dx = dc.getContext("2d"); dx.fillStyle = "#fff"; dx.beginPath(); dx.arc(64, 64, 63, 0, TAU); dx.fill(); TX.disc = tex(dc);
  TX.labels = {}; Object.keys(T_).filter((k) => k !== "start").forEach((k) => { TX.labels[k] = label(T_[k]); });
}

/* ---------------------------------------------------------------- the portrait: sampled from Ahmed's real photo */
let PB = null;
function samplePortrait(img) {
  const sw = 200, sh = Math.round((sw * img.naturalHeight) / img.naturalWidth);
  const c = D.createElement("canvas"); c.width = sw; c.height = sh; const x = c.getContext("2d"); x.drawImage(img, 0, 0, sw, sh);
  const px = x.getImageData(0, 0, sw, sh).data;
  const uv = new Float32Array(NP * 2), seedA = new Float32Array(NP * 4), lum = new Float32Array(NP * 2);
  let n = 0, tries = 0;
  while (n < NP && tries < NP * 40) { tries++;
    const u = rnd(), v = rnd(), i = (Math.floor(v * sh) * sw + Math.floor(u * sw)) * 4;
    if (px[i + 3] < 140) continue;
    const L = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255;
    uv[n * 2] = u; uv[n * 2 + 1] = v;
    lum[n * 2] = Math.pow(L, 1.6); lum[n * 2 + 1] = 0.42 * rnd() + 0.38 * v; // lower body leaves first, the face last
    const halo = rnd() < 0.1;
    seedA.set([rnd() * LL, rnd() * TAU, (halo ? 0.5 + rnd() * 0.7 : 0.42 * Math.sqrt(rnd())), 0.85 + rnd() * 0.3], n * 4);
    n++; }
  PB = { n, uv, home: new Float32Array(n * 3), hb: null, sb: buf(seedA.subarray(0, n * 4)), lb: buf(lum.subarray(0, n * 2)) };
  PB.hb = buf(PB.home, true);
}

/* ---------------------------------------------------------------- camera */
const FOV = (50 * Math.PI) / 180, TF = Math.tan(FOV / 2), DH = 10;
let CW = 1, CH = 1, ASP = 1, PORT = true, SX = 0, SY = 0, KEYS = [], PROJ, P0 = 1, P5 = 1;
function fit(w, h) { const fy = PORT ? 0.54 : 0.86, fx = PORT ? 0.9 : 0.5; return Math.max(h / 2 / (TF * fy), w / 2 / (TF * ASP * fx)); }
function buildKeys() {
  const K = [], k = (at, e, t) => K.push({ at, e, t });
  k(0, [0, 0, DH], [0, 0, 0]); k(0.42, [0, 0, DH], [0, 0, 0]);
  const dA = PORT ? fit(6.8, 7.4) : fit(10, 9.5); k(1.0, [-2.2, YA + 1, dA], [0, YA, 0]); k(1.9, [2.2, YA - 0.6, dA * 0.93], [0, YA - 0.5, 0]);
  // the camera reads the system top to bottom; on a phone it can't all fit above the card, so it pans further
  const dL = PORT ? fit(7.4, 9.4) : fit(11, 11.5), top = PORT ? 3.6 : 2.0, bot = PORT ? -2.9 : -2.0;
  k(2.02, [2.4, YL + top + 1.2, 1.4 + dL], [0, YL + top, 1.4]); k(2.9, [-2.2, YL + bot + 0.6, 1.4 + dL * 0.97], [0, YL + bot, 1.4]);
  const dP = fit(4.9, 9.6), dS = fit(25.5, 25.5);
  k(3.02, [0, YC + 0.4, 2 + dP * 1.16], [0, YC, 2]); k(3.4, [0, YC, 2 + dP], [0, YC, 2]);
  k(3.78, [1.4, YC + 1.5, -10 + dS], [0, YC, -10]); k(3.96, [3.4, YC + 1, -10 + dS * 0.96], [0, YC, -10]);
  const dX = fit(7.4, 10.4); k(4.05, [-2, YX + 2.2, 1 + dX], [0, YX + 1.6, 1]); k(4.9, [2, YX + 1.2, 1 + dX * 0.95], [0, YX + 1.3, 1]);
  const dF = PORT ? fit(20.5, 20.5) : fit(25, 25); k(5.02, [3, YX - 5, 1 + dX], [0, YX - 7, -2]);
  k(5.32, [dF * 0.9, YF, LZ + dF * 0.38], [0, YF, LZ]); k(5.5, [dF * 0.86, YF + 1, LZ + dF * 0.42], [0, YF, LZ]);
  const dO = fit(30, 118); k(5.95, [dO * 0.78, -42, LZ + dO * 0.62], [0, -45, LZ]); k(7.0, [dO * 0.66, -38, LZ + dO * 0.75], [0, -45, LZ]); // 3/4 view: the stations face you
  const eq = (a, b) => Math.hypot(a.e[0] - b.e[0], a.e[1] - b.e[1], a.e[2] - b.e[2]) + Math.hypot(a.t[0] - b.t[0], a.t[1] - b.t[1], a.t[2] - b.t[2]) < 1e-3;
  K.forEach((c, j) => { // Catmull-Rom tangents, zeroed next to a hold so the camera starts and stops cleanly
    const a = K[j - 1], b = K[j + 1];
    c.me = c.mt = [0, 0, 0];
    if (!a || !b || eq(a, c) || eq(c, b)) return;
    const d = b.at - a.at; c.me = [0, 1, 2].map((i) => (b.e[i] - a.e[i]) / d); c.mt = [0, 1, 2].map((i) => (b.t[i] - a.t[i]) / d); });
  KEYS = K;
}
function cam(at) {
  const K = KEYS; let i = 0; while (i < K.length - 2 && at > K[i + 1].at) i++;
  const a = K[i], b = K[i + 1], h = b.at - a.at, t = clamp((at - a.at) / h), t2 = t * t, t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
  const f = (p, m, q, n) => [0, 1, 2].map((j) => h00 * p[j] + h10 * h * m[j] + h01 * q[j] + h11 * h * n[j]);
  return { e: f(a.e, a.me, b.e, b.me), t: f(a.t, a.mt, b.t, b.mt) };
}

/* ---------------------------------------------------------------- layout */
let lastW = 0, lastH = 0;
function layout(force) {
  const w = cv.clientWidth, h = cv.clientHeight;
  secTop = secs.map((s) => s.getBoundingClientRect().top + scrollY); secH = secs.map((s) => s.offsetHeight);
  dirty = true;
  if (!force && w === lastW && Math.abs(h - lastH) < 140) return; // ignore the iOS URL bar
  lastW = w; lastH = h;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); CW = w; CH = h; ASP = w / h;
  PORT = !(w >= 760 && ASP >= 0.9);
  SX = PORT ? 0 : 0.24 * MIR; SY = PORT ? 0.27 : 0;
  PROJ = M.persp(FOV, ASP, 0.1, 600, SX, SY); P0 = PROJ[0]; P5 = PROJ[5];
  buildKeys();
  if (PB) homes();
}
function homes() { // put every portrait particle exactly under its pixel in the hero photo
  const r = photo.getBoundingClientRect(), c = cv.getBoundingClientRect();
  for (let i = 0; i < PB.n; i++) {
    const px = r.left - c.left + PB.uv[i * 2] * r.width, py = r.top - c.top + PB.uv[i * 2 + 1] * r.height;
    const nx = (px / CW) * 2 - 1, ny = 1 - (py / CH) * 2;
    PB.home[i * 3] = MIR * (nx - SX) * DH * ASP * TF; PB.home[i * 3 + 1] = (ny - SY) * DH * TF; PB.home[i * 3 + 2] = 0; }
  upd(PB.hb, PB.home);
}
addEventListener("resize", () => layout(false));

/* ---------------------------------------------------------------- scroll position → stage + progress */
function readAt() {
  const y = scrollY, n = secs.length, max = Math.max(1, D.documentElement.scrollHeight - innerHeight);
  for (let i = n - 1; i >= 0; i--) if (y >= secTop[i] - 1) {
    const end = i === n - 1 ? max : secTop[i + 1]; return i + clamp((y - secTop[i]) / Math.max(1, end - secTop[i])); }
  return 0;
}
const STILL = [0, 0.7, 0.75, 0.84, 0.7, 0.84, 0.6]; // reduced motion: one finished frame per stage

/* ---------------------------------------------------------------- the typed business name becomes particles */
function spawnText(txt) {
  if (!PB || !txt.trim()) return;
  const c = D.createElement("canvas"), x = c.getContext("2d"), f = '700 120px "IBM Plex Sans Arabic", sans-serif';
  x.font = f; const tw = Math.min(1400, Math.ceil(x.measureText(txt).width) + 40); c.width = tw; c.height = 160;
  x.font = f; x.fillStyle = "#fff"; x.textBaseline = "middle"; x.textAlign = "center"; x.direction = RTL ? "rtl" : "ltr"; x.fillText(txt, tw / 2, 84);
  const px = x.getImageData(0, 0, tw, 160).data; let cnt = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 128) cnt++;
  const step = Math.max(2, Math.ceil(Math.sqrt(cnt / 1500))), pts = [];
  for (let y = 0; y < 160; y += step) for (let xx = 0; xx < tw; xx += step) if (px[(y * tw + xx) * 4 + 3] > 128) pts.push([xx / tw - 0.5, 0.5 - y / 160]);
  const v = cam(state.atS), dir = [v.t[0] - v.e[0], v.t[1] - v.e[1], v.t[2] - v.e[2]], dl = Math.hypot(...dir); dir.forEach((_, i) => (dir[i] /= dl));
  const right = [dir[2] * -1, 0, dir[0]], rl = Math.hypot(right[0], right[2]); right[0] /= rl; right[2] /= rl; // right = forward × up
  const up = [right[1] * dir[2] - right[2] * dir[1], right[2] * dir[0] - right[0] * dir[2], right[0] * dir[1] - right[1] * dir[0]];
  const dist = 34, W = 2 * dist * TF * ASP * (PORT ? 0.82 : 0.5), Hh = (W * 160) / tw;
  const cx = 0, cy = (PORT ? 0.3 - SY : 0.1) * dist * TF; // centred over the engine, clear of the card
  const n = pts.length, home = new Float32Array(n * 3), sd = new Float32Array(n * 4), lm = new Float32Array(n * 2);
  pts.forEach(([u, w], i) => { const X = MIR * u * W + cx, Y = w * Hh + cy;
    for (let j = 0; j < 3; j++) home[i * 3 + j] = v.e[j] + dir[j] * dist + right[j] * X + up[j] * Y;
    sd.set([rnd() * LL, rnd() * TAU, 0.5 * Math.sqrt(rnd()), 0.9 + rnd() * 0.2], i * 4); lm.set([0.6, rnd() * 0.5], i * 2); });
  S.batches.push({ n, hb: buf(home), sb: buf(sd), lb: buf(lm), t0: state.time, joined: false }); dirty = true;
  if (S.batches.length > 3) { const o = S.batches.shift(); [o.hb, o.sb, o.lb].forEach((b) => gl.deleteBuffer(b)); }
}
let typeT = 0, lastTxt = "";
const trySpawn = () => { const t = biz.value.trim(); if (t && t !== lastTxt) { lastTxt = t; spawnText(t); } };
biz.addEventListener("input", () => { clearTimeout(typeT); typeT = setTimeout(trySpawn, 650); });
biz.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); clearTimeout(typeT); trySpawn(); biz.blur(); } });

/* ---------------------------------------------------------------- draw helpers */
let VP, FAR = 60, HPX = 1, NOW = 0, ENERGY = 0;
function lines(o, model, col, alpha) { if (alpha < 0.004 || !o.n) return;
  use(PLN, [["a_p", o.b, 4, 4, 0]]); U(PLN, "u_mvp", M.mul(VP, model)); U(PLN, "u_c", col); U(PLN, "u_alpha", alpha); U(PLN, "u_far", FAR);
  gl.drawArrays(gl.LINES, 0, o.n); }
function points(b, n, model, size, alpha, c1, c2, rev = 2, tw = 0, hk = 0) { if (alpha < 0.004 || !n) return;
  use(PP, [["a_pos", b, 3, 7, 0], ["a_aux", b, 4, 7, 3]]); U(PP, "u_mvp", M.mul(VP, model)); U(PP, "u_size", size); U(PP, "u_h", HPX);
  U(PP, "u_alpha", alpha); U(PP, "u_far", FAR); U(PP, "u_rev", rev); U(PP, "u_c1", c1); U(PP, "u_c2", c2);
  U(PP, "u_time", NOW); U(PP, "u_tw", tw); U(PP, "u_hk", hk); gl.drawArrays(gl.POINTS, 0, n); }
function quad(t, model, w, h, alpha, tint = WH, bb = 0) { if (alpha < 0.004) return;
  use(PQ, [["a_c", QUAD, 2, 2, 0]]); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
  U(PQ, "u_mvp", M.mul(VP, model)); U(PQ, "u_sz", [w, h]); U(PQ, "u_pp", [P0, P5]); U(PQ, "u_bb", bb); U(PQ, "u_mir", MIR);
  U(PQ, "u_tint", tint); U(PQ, "u_alpha", alpha); gl.uniform1i(PQ.u.u_tex, 0); gl.drawArrays(gl.TRIANGLES, 0, 6); }
function flow(B, model, k, size, kmul, alpha, kick) {
  use(PF, [["a_home", B.hb, 3, 3, 0], ["a_seed", B.sb, 4, 4, 0], ["a_lum", B.lb, 2, 2, 0]]);
  U(PF, "u_vp", M.mul(VP, model)); U(PF, "u_flow", state.flow); U(PF, "u_k", k); U(PF, "u_size", size); U(PF, "u_h", HPX); U(PF, "u_alpha", alpha);
  U(PF, "u_far", FAR); U(PF, "u_kmul", kmul); U(PF, "u_kick", kick); U(PF, "u_c1", CY); U(PF, "u_c2", WH);
  U(PF, "u_time", NOW); U(PF, "u_energy", ENERGY); gl.drawArrays(gl.POINTS, 0, B.n); }
const vis = (u) => ss(-0.55, 0, u) * (1 - 0.72 * ss(1.0, 1.6, u)); // arrive, then stay as a faint detail
const I4 = M.T(0, 0, 0);

/* ---------------------------------------------------------------- frame */
let last = performance.now(), dirty = true, ringPrev = [0, 0, 0], toothPrev = 0, countDone = false, firstJoin = true;
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
  const at = readAt();
  let A;
  if (REDUCE) { const i = Math.floor(at); A = Math.min(6.99, i + STILL[Math.min(6, i)]); if (Math.abs(A - state.atS) < 1e-4 && !dirty) { requestAnimationFrame(frame); return; } state.atS = A; }
  else { state.time += dt; state.atS += (at - state.atS) * (1 - Math.exp(-dt * 7)); A = state.atS; }
  dirty = false;
  const time = REDUCE ? 3.2 : state.time; NOW = time;
  // scroll energy: how fast the camera is moving, eased so the stream swells and settles gently
  if (!REDUCE) { const v = Math.abs(A - (state.aPrev ?? A)) / Math.max(dt, 1e-3); ENERGY += (clamp(v * 1.4) - ENERGY) * (1 - Math.exp(-dt * 2.5)); }
  state.aPrev = A;
  state.flowMul = 1 + 1.7 * ss(5.3, 5.95, A);
  if (!REDUCE) state.flow += dt * 4.2 * state.flowMul;
  else state.flow = 30;
  const u = (i) => A - i;

  // camera
  const C = cam(A); let V = M.look(C.e, C.t); if (RTL) V = M.mul(FLIP, V);
  VP = M.mul(PROJ, V); HPX = P5 * CH; // sized in CSS points as if at 2x, so 1x monitors don't get half-size, dim particles
  FAR = Math.hypot(C.e[0] - C.t[0], C.e[1] - C.t[1], C.e[2] - C.t[2]) * 1.9 + 10;

  // hero photo hands over to its particles
  const d = REDUCE ? (A > 0.5 ? 1 : 0) : ss(0.04, 0.55, A);
  photo.parentElement.style.opacity = String(1 - ss(0.02, 0.12, A)); H.classList.toggle("gone", A > 0.3); // photo + its star light fade together
  const shimmer = Math.abs(d - state.dPrev) / Math.max(dt, 1e-3); state.dPrev = d;

  gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0.043, 0.059, 0.078, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

  // ---- the belt, the stream (Ahmed's particles), typed businesses: drawn first so glass can sit in front
  gl.blendFunc(gl.ONE, gl.ONE);
  lines(S.belt, I4, CY, 0.55 + 0.45 * ss(5.4, 5.95, A));
  if (PB) flow(PB, I4, d, 0.034, 1.55, REDUCE ? (A > 0.5 ? 1 : 0) : ss(0.0, 0.1, A), [0, 0, 2.6]);
  S.batches.forEach((B) => { const age = time - B.t0, k = REDUCE ? 1 : ss(1.1, 3.3, age);
    if (!B.joined && k >= 0.999) { B.joined = true; blip("chime", 0.5); book.classList.add("lit"); }
    flow(B, I4, k, 0.1, 2.6, ss(0, 0.5, age), [0, 0, 0]); });

  // the reveal: as the camera pulls back to show the whole loop, the stations glide off the front strand into the
  // loop's centre plane and turn to face you, so the engine reads as one column: panel, system, sphere, gears, flywheel
  const ov = ss(5.35, 5.9, A), FACE = Math.atan2(0.78, 0.62), keep = 0.75 * ov; // FACE: azimuth of the overview camera
  const toCentre = (y, z0) => chain(M.T(0, y, lerp(z0, LZ, ov)), M.RY(FACE * ov));

  // ---- 1 attention: the OYA panel pulls the market in
  const uA = u(1), vA = Math.max(vis(uA), keep), vM = vis(uA);
  const panelM = chain(M.T(lerp(-0.4, 0, ov), YA + 0.6, lerp(2.2, LZ, ov)), M.RY(lerp(0.32, FACE, ov)), M.RX(-0.08 * (1 - ov)));
  if (vA > 0.004) {
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); quad(TX.oya, panelM, S.pw, S.ph, vA);
    gl.blendFunc(gl.ONE, gl.ONE);
    lines(S.frame, panelM, CY, 0.8 * vA);
    const rings = [0, 1, 2].map((k) => (time * 0.3 + k / 3) % 1);
    rings.forEach((f, k) => { lines(S.ring, M.mul(panelM, M.S(0.4 + f * 9)), CY, 0.55 * (1 - f) * (1 - f) * vA * ss(-0.3, 0.1, uA));
      if (f < ringPrev[k] && vA > 0.5 && uA > -0.1 && uA < 1.1) blip("pulse", 0.4); ringPrev[k] = f; });
    const m = S.market, cap = REDUCE ? 0.55 : uA * 1.2;
    for (let i = 0; i < NM; i++) {
      const hx = m.home[i * 3], hy = m.home[i * 3 + 1], hz = m.home[i * 3 + 2], s = m.ph[i * 3 + 2];
      const dx = hx + 0.3 * Math.sin(time * 0.5 * s + m.ph[i * 3]), dy = hy + 0.3 * Math.cos(time * 0.4 * s + m.ph[i * 3 + 1]), dz = hz;
      const c = ss(m.d[i] - 0.1, m.d[i] + 0.05, cap), e = c * c * (3 - 2 * c);
      const sw = m.ph[i * 3] + time * 2 * s, ty = hy * 0.25 - c * 5;
      const x = lerp(dx, 0.4 * Math.cos(sw), e), y = lerp(dy + YA, YA + ty, e), z = lerp(dz, 0.4 * Math.sin(sw), e);
      const dist = Math.hypot(hx + 0.4, hy - 0.6, hz - 2.2); let b = 0;
      rings.forEach((f) => { const r = 0.4 + f * 9; b = Math.max(b, Math.exp(-(dist - r) * (dist - r) * 1.2) * (1 - f)); });
      m.data.set([x, y, z, 0.8 + 0.6 * b + 0.4 * c, s * 0.8, (0.38 + 0.62 * Math.max(b, c)) * (1 - ss(0.8, 1, c)), Math.max(b * 0.85, c)], i * 7); } // key slot = stable twinkle phase
    upd(m.b, m.data); points(m.b, NM, I4, 0.075, vM, MU, CY, 2, 0.8, 1); // the market stays where it was
  }

  // ---- 2 leads: the growth system builds row by row as the camera reads it top to bottom, then leads run it
  const uL = u(2), vL = Math.max(vis(uL), keep), GL = toCentre(YL, 1.4), build = REDUCE ? 1 : uL + 0.32;
  const ra = (r) => ss(0.04 + r * 0.06, 0.14 + r * 0.06, build) * vL;
  const TYPE = [MU, CY, WH]; // cold, warm, hot
  if (vL > 0.004) {
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // solid glass: the stream passes behind the system
    S.ln.forEach((nd) => { const a = ra(nd.row); nd.a = a; if (a < 0.004) return;
      if (nd.kind === "hex") { quad(TX.disc, chain(GL, M.T(nd.x, nd.y, 0)), 1.3, 1.3, 0.88 * a, BG); return; }
      const F = chain(GL, M.T(nd.x, nd.y, 0.21));
      quad(nd.kind === "pill" ? TX.disc : TX.solid, F, nd.w, nd.h, 0.86 * a, BG);
      if (nd.kind !== "pill") quad(TX.glass, F, nd.w, nd.h, (nd.id === "paid" ? 0.32 : 0.14) * a, CY); });
    gl.blendFunc(gl.ONE, gl.ONE);
    S.ln.forEach((nd) => lines(nd.lines, GL, nd.kind === "pill" ? TYPE[["cold", "warm", "hot"].indexOf(nd.id)] : nd.id === "paid" ? WH : CY, nd.a));
    S.edges.forEach((e) => lines(e.l, GL, CY, 0.7 * ra(e.row)));
    S.funnels.forEach((f, i) => lines(f, GL, TYPE[i], ra(4)));
    if (!PORT) lines(S.rail, GL, MU, 0.9 * ra(0));
    S.LX.forEach((x, i) => lines(S.unit, chain(GL, M.T(x - 0.78, -3.31, 0.22), [1.56 * ((time * 0.16 + i * 0.37) % 1), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), CY, ra(5))); // VSL watch progress
    const pk = Math.exp(-(time - S.paidT) * 2.2); // a viewer just paid: the ring pulses out
    lines(S.ring, chain(GL, M.T(0, -6.35, 0.2), M.S(1.35 + 0.6 * (1 - pk))), WH, 0.85 * pk * ra(7));
    const run = ss(0.45, 0.62, build) * vL, LD = S.leadData;
    S.leads.forEach((l, i) => {
      const P = S.paths[l.s][l.t], end = P.ends[l.out], cyc = end + 3, v = 1.7 * l.sp;
      const f = ((REDUCE ? 3.2 : time) * v + l.ph * cyc) % cyc, dd = Math.min(f, end);
      let j = 1; while (j < P.L.length - 1 && dd > P.L[j]) j++;
      const k = clamp((dd - P.L[j - 1]) / (P.L[j] - P.L[j - 1] || 1)), p = P.pts[j - 1], q = P.pts[j];
      if (run > 0.5) { if (f >= P.cap && l.prev < P.cap) blip("tick", 0.09);
        if (l.out === 2 && f >= end && l.prev < end) { S.paidT = time; blip("coin", 0.25); } }
      l.prev = f;
      const paid = l.out === 2 && f >= end, a = ss(0, 0.6, f) * (1 - ss(end + 0.4, cyc, f));
      LD.set([lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k), paid ? 3.6 : 2.1, 0,
        a * [0.55, 0.9, 1][l.t] * (paid ? 1.3 : 1), paid ? 1 : [0, 0, 0.75][l.t]], i * 7); });
    upd(S.leadB, LD); points(S.leadB, S.leads.length, GL, 0.1, run, CY, WH);
  }

  // ---- 3 conversation: one chat, then all 19,500 replies
  const uC = u(3), vC = ss(-0.5, 0, uC);
  if (vC > 0.004) {
    const pa = vC * (1 - ss(0.5, 0.66, uC));
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); quad(TX.solid, M.T(0, YC, 2.1), 2.98, 6.38, 0.92 * pa, BG); // the screen is glass: it hides the stream
    gl.blendFunc(gl.ONE, gl.ONE);
    lines(S.phone, M.T(0, YC, 2), CY, pa);
    const rot = REDUCE ? 0.3 : time * 0.035 * ss(0.8, 1.1, uC);
    points(S.sphere, REPLIES, chain(M.T(0, YC, LZ), M.RY(rot)), 0.07, 1 - 0.62 * ss(1, 1.5, uC), CY, WH, REDUCE ? (uC >= 0 ? 2 : 0) : ss(0.46, 0.76, uC) * 1.08, 1);
  }
  const ca = REDUCE ? 0 : ss(-0.12, 0.03, uC) * (1 - ss(0.42, 0.5, uC));
  chat.style.opacity = String(ca);
  if (ca > 0.002) { // the demo chat sits exactly on the phone's screen
    const cs = [[-1.47, 3.18], [1.47, 3.18], [-1.47, -3.18], [1.47, -3.18]].map(([x, y]) => xf(VP, [x, YC + y, 2.12]));
    const xs = cs.map((p) => ((p[0] + 1) / 2) * CW), ys = cs.map((p) => ((1 - p[1]) / 2) * CH);
    const l = Math.min(...xs), t = Math.min(...ys), w = Math.max(...xs) - l;
    chat.style.transform = `translate(${l.toFixed(1)}px,${t.toFixed(1)}px) scale(${(w / 300).toFixed(4)})`;
    msgs.forEach((m) => { const [a, b] = m.dataset.at.split(",").map(Number); m.classList.toggle("on", uC >= a && (!b || uC < b)); });
  }
  const statsOn = REDUCE ? A >= 3 && A < 4 : uC > 0.62 && uC < 1.2;
  cards[3].classList.toggle("on", statsOn);
  if (statsOn && !countDone) { countDone = true; if (!REDUCE) $$("[data-n]", cards[3]).forEach(countUp); }
  const swell = ss(0.42, 0.62, uC) * (1 - ss(0.78, 1, uC));

  // ---- 4 close: the gear train turns intakes into deals
  const uX = u(4), vX = Math.max(vis(uX), keep), th1 = time * 0.5 + uX * 4, B0 = toCentre(YX, 1);
  if (vX > 0.004) {
    const base = Math.PI / 4; // a tooth faces both small gears at ±45°
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // machined plates: the stream runs behind the mechanism
    quad(TX.disc, B0, 5.5, 5.5, 0.88 * vX, BG); [-1, 1].forEach((s) => quad(TX.disc, chain(B0, M.T(s * S.gc, S.gc, 0)), 2.45, 2.45, 0.88 * vX, BG));
    gl.blendFunc(gl.ONE, gl.ONE);
    lines(S.chassis, B0, CY, 0.8 * vX);
    lines(S.g1, chain(B0, M.RZ(base + th1)), CY, vX);
    [[-1, (3 * Math.PI) / 4], [1, Math.PI / 4]].forEach(([s, phi]) => {
      const th2 = phi + Math.PI + Math.PI / S.N2 - (S.N1 / S.N2) * (th1 + base - phi); // meshing: gap faces the big gear's tooth
      lines(S.g2, chain(B0, M.T(s * S.gc, S.gc, 0), M.RZ(th2)), CY, vX); });
    const tooth = Math.floor((th1 / TAU) * S.N1); if (tooth !== toothPrev && vX > 0.5 && uX > -0.1 && uX < 1.05) blip("click", 0.06); toothPrev = tooth;
    const PD = S.portData;
    for (let i = 0; i < 48; i++) { const s = i < 24 ? -1 : 1, f = (time * 0.32 + (i % 24) / 24) % 1;
      PD.set([s * S.gc, lerp(6.1, S.gc + 1.1, f), 0, 1.8, 0, ss(0, 0.1, f) * (1 - ss(0.85, 1, f)), 0.2], i * 7); }
    upd(S.portB, PD); points(S.portB, 48, B0, 0.1, vX, CY, WH);
  }
  // deals leave as cubes and ride the belt down into the flywheel
  if (!REDUCE && A > 3.75 && A < 5.75 && time > S.nextCube) { S.cubes.push({ t0: time, ax: rnd() * TAU }); S.nextCube = time + 0.85; }
  if (REDUCE && !S.cubes.length) for (let i = 0; i < 8; i++) S.cubes.push({ t0: 3.2 - i * 0.7, ax: i });
  const CP = [[0, YX - 3, lerp(1, LZ, ov)], [0, YF + 2, 0], [0, YF - 4, -4], [0, YF, LZ]], CL = [0];
  for (let i = 1; i < 4; i++) CL.push(CL[i - 1] + Math.hypot(CP[i][1] - CP[i - 1][1], CP[i][2] - CP[i - 1][2]));
  const cl = [];
  S.cubes = S.cubes.filter((c) => { const dd = (time - c.t0) * 4.2 * state.flowMul; if (dd > CL[3]) return false;
    let j = 1; while (j < 3 && dd > CL[j]) j++; const k = clamp((dd - CL[j - 1]) / (CL[j] - CL[j - 1]));
    const p = CP[j - 1], q = CP[j], o = [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)];
    const sc = 0.42 * (1 - ss(CL[2], CL[3], dd)), r = time * 1.3 + c.ax, ca2 = Math.cos(r), sa = Math.sin(r);
    const V8 = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => { const X = x * ca2 - z * sa, Z = x * sa + z * ca2, Y = y * Math.cos(r * 0.7) - Z * Math.sin(r * 0.7), Z2 = y * Math.sin(r * 0.7) + Z * Math.cos(r * 0.7);
      return [o[0] + X * sc, o[1] + Y * sc, o[2] + Z2 * sc]; })));
    [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => seg(cl, V8[a], V8[b], 1));
    return true; });
  S.cubeL.set(cl); lines(S.cubeL, I4, WH, 0.85 * ss(3.6, 4, A));

  // ---- 5 revenue: the flywheel drives the belt (ω = v / R), and the loop is revealed
  const vF = ss(4.4, 5.05, A);
  S.wheelA += (REDUCE ? 0 : dt) * (4.2 * state.flowMul) / LR;
  if (vF > 0.004) { const WM = chain(M.T(0, YF, LZ), M.RY(Math.PI / 2), M.RZ(S.wheelA));
    lines(S.wheel, WM, CY, vF); points(S.torus, S.NT, WM, 0.09, vF, CY, WH, 2, 1); }

  // ---- labels over everything
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  if (vL > 0.004) {
    const lab = (key, x, y, h, a, tint = WH) => { const L = TX.labels[key]; if (a > 0.004) quad(L.t, chain(GL, M.T(x, y, 0.32)), h * L.a, h, a, tint, 1); };
    S.ln.forEach((nd) => {
      if (nd.kind === "vsl") lab(nd.id, nd.x, nd.y + 0.3, 0.23, nd.a);                      // player title, top of the frame
      else if (nd.id === "capture") { lab("capture", 0, nd.y + 0.14, 0.34, nd.a); lab("captureSub", 0, nd.y - 0.23, 0.22, nd.a, MU); }
      else lab(nd.id, nd.x, nd.y, nd.kind === "hex" ? 0.22 : 0.34, nd.a); });
    ["fCold", "fWarm", "fHot"].forEach((key, i) => lab(key, S.LX[i], -0.62, 0.25, ra(4)));
    if (!PORT) S.railRows.forEach(([key, y], i) => { const L = TX.labels[key], h = 0.24; lab(key, -3.82 - (h * L.a) / 2, y, h, 0.9 * ra(Math.min(i, 7)), MU); });
  }
  if (vX > 0.004) [["saas", -1], ["export", 1]].forEach(([k, s]) => { const L = TX.labels[k];
    quad(L.t, chain(B0, M.T(s * S.gc, 6.75, 0)), 0.46 * L.a, 0.46, vX, WH, 1); });

  // ---- chrome
  const i = Math.min(6, Math.floor(A + 0.1)); if (where.textContent !== NAMES[i]) where.textContent = NAMES[i];
  for (let c = 1; c < 7; c++) { const uu = A - c, v = uu > -0.1 && (c === 6 || uu < 0.86); // one card at a time, synced to the camera
    if (cards[c].vis !== v) { cards[c].vis = v; cards[c].classList.toggle("vis", v); } }
  const fi = Math.min(5.999, A), i0 = Math.floor(fi), fr = fi - i0, p0 = MAPPTS[i0], p1 = MAPPTS[i0 + 1];
  mapDot.setAttribute("cx", lerp(p0[0], p1[0], fr).toFixed(2)); mapDot.setAttribute("cy", lerp(p0[1], p1[1], fr).toFixed(2));
  audioUpdate(A, shimmer * 0.4, swell, state.flowMul);
  requestAnimationFrame(frame);
}
function countUp(el) {
  const n = +el.dataset.n, t0 = performance.now(), fmt = new Intl.NumberFormat("en-US");
  const step = (t) => { const k = clamp((t - t0) / 1300), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt.format(Math.round(n * e)) + "+"; if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* ---------------------------------------------------------------- boot: real progress, then the loader becomes the minimap */
function fetchP(url, onp) {
  return fetch(url).then((r) => { const total = +r.headers.get("content-length") || 0; if (!r.body || !total) return r.blob();
    const rd = r.body.getReader(), parts = []; let got = 0;
    const pump = () => rd.read().then(({ done, value }) => { if (done) return new Blob(parts); parts.push(value); got += value.length; onp(got / total); return pump(); });
    return pump(); }).then((b) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(b); }));
}
const prog = [0, 0, 0], W8 = [0.55, 0.25, 0.2], runLen = bootRun ? bootRun.getTotalLength() : 1;
if (bootRun) { bootRun.style.strokeDasharray = runLen; bootRun.style.strokeDashoffset = runLen; }
function showP() { const p = prog.reduce((s, v, i) => s + v * W8[i], 0);
  if (pctEl) pctEl.textContent = Math.round(p * 100) + "%"; if (bootRun) bootRun.style.strokeDashoffset = runLen * (1 - p); }
const fonts = D.fonts ? Promise.all(['500 40px "IBM Plex Mono"', '700 40px "IBM Plex Sans Arabic"'].map((f) => D.fonts.load(f).catch(() => 0))) : Promise.resolve();
Promise.all([
  fetchP(BASE + "assets/ahmed.webp", (p) => { prog[0] = p; showP(); }).then((im) => { prog[0] = 1; showP(); return im; }),
  fetchP(BASE + "assets/oya.webp", (p) => { prog[1] = p; showP(); }).then((im) => { prog[1] = 1; showP(); return im; }),
  fonts.then(() => { prog[2] = 1; showP(); }),
]).then(([me, oya]) => {
  buildScene(); buildTextures(oya); samplePortrait(me);
  layout(true);
  state.atS = readAt();
  flyToMap();
  H.classList.add("gl", "ready"); state.ready = true;
  requestAnimationFrame((t) => { last = t; frame(t); });
}).catch((err) => { console.error(err); H.classList.add("no-gl"); });
function flyToMap() {
  const a = $(".boot svg"), b = $(".map svg"); if (!a || !b || REDUCE) return;
  const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
  const ghost = a.cloneNode(true); Object.assign(ghost.style, { position: "fixed", left: ra.left + "px", top: ra.top + "px", width: ra.width + "px", height: ra.height + "px", zIndex: 30, transition: "transform .9s cubic-bezier(.6,0,.2,1), opacity .3s .8s", transformOrigin: "0 0" });
  D.body.appendChild(ghost);
  requestAnimationFrame(() => { ghost.style.transform = `translate(${rb.left - ra.left}px,${rb.top - ra.top}px) scale(${rb.width / ra.width})${RTL ? " scaleX(-1)" : ""}`; ghost.style.opacity = "0"; });
  setTimeout(() => ghost.remove(), 1300);
}
addEventListener("load", () => layout(false));
D.addEventListener("visibilitychange", () => { if (AU.C) D.hidden ? AU.C.suspend() : AU.on && AU.C.resume(); });
};
// paint the page first (his photo is the largest element), then build the 3D world
const start = () => requestAnimationFrame(() => setTimeout(boot, 0));
document.readyState === "complete" ? start() : addEventListener("load", start, { once: true });
})();
