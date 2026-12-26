// 黑冠鶴一對（2026-12-26）：UE 版那一隻縮小後的網頁版——每一根飛羽都是自己的骨頭（241 根），翅膀真的從身體旁邊打開。
//   動作＝UE 那支 64 秒雙鶴舞（圖鑑另有一段安靜的、飛行有起飛／飛／降落），每一格只存 73 個數字（跟骨架的尺寸一起放在模型檔裡：models/birds/bccrane2-rig.glb 的 extras.crane），
//   骨頭在這裡即時算：身體、脖子 7 節、腿（踩著的腳釘在地上、膝踝方向固定）、兩邊翅膀、尾巴、羽冠；地面高低也是這裡貼。
//   座標：鳥自己的是 頭朝 -x、右手邊 +y、上 +z（跟 UE 的 Tools/crane 一樣）；模型節點轉成遊戲的 頭朝 +z、上 +y。資料怎麼做的：tools/crane-web/README.txt
import * as THREE from 'three'

const PI = Math.PI, D = PI / 180, TAU = PI * 2
const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x), ss = (x) => { x = cl(x); return x * x * (3 - 2 * x) }, lp = (a, b, t) => a + (b - a) * t
/* ---------- 3×3（一列一列存） ---------- */
const M9 = () => new Float64Array(9)
function mul(o, a, b) {
  const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7], a8 = a[8], b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3], b4 = b[4], b5 = b[5], b6 = b[6], b7 = b[7], b8 = b[8]
  o[0] = a0 * b0 + a1 * b3 + a2 * b6; o[1] = a0 * b1 + a1 * b4 + a2 * b7; o[2] = a0 * b2 + a1 * b5 + a2 * b8
  o[3] = a3 * b0 + a4 * b3 + a5 * b6; o[4] = a3 * b1 + a4 * b4 + a5 * b7; o[5] = a3 * b2 + a4 * b5 + a5 * b8
  o[6] = a6 * b0 + a7 * b3 + a8 * b6; o[7] = a6 * b1 + a7 * b4 + a8 * b7; o[8] = a6 * b2 + a7 * b5 + a8 * b8
  return o
}
const rzTo = (o, a) => { const c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = -s; o[2] = 0; o[3] = s; o[4] = c; o[5] = 0; o[6] = 0; o[7] = 0; o[8] = 1; return o }
const ryTo = (o, a) => { const c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = 0; o[2] = s; o[3] = 0; o[4] = 1; o[5] = 0; o[6] = -s; o[7] = 0; o[8] = c; return o }
const rxTo = (o, a) => { const c = Math.cos(a), s = Math.sin(a); o[0] = 1; o[1] = 0; o[2] = 0; o[3] = 0; o[4] = c; o[5] = -s; o[6] = 0; o[7] = s; o[8] = c; return o }
function axTo(o, x, y, z, a) {   // 繞任意軸（不用是單位長）轉 a
  const l = Math.hypot(x, y, z); if (l < 1e-12) { o.fill(0); o[0] = o[4] = o[8] = 1; return o }
  x /= l; y /= l; z /= l; const c = Math.cos(a), s = Math.sin(a), t = 1 - c
  o[0] = t * x * x + c; o[1] = t * x * y - s * z; o[2] = t * x * z + s * y; o[3] = t * x * y + s * z; o[4] = t * y * y + c; o[5] = t * y * z - s * x; o[6] = t * x * z - s * y; o[7] = t * y * z + s * x; o[8] = t * z * z + c; return o
}
const rvTo = (o, v, k) => axTo(o, v[0], v[1], v[2], Math.hypot(v[0], v[1], v[2]) * k)   // 旋轉向量 × 比例
const T = Array.from({ length: 12 }, M9)
/* ---------- 一邊翅膀（算右邊的；左邊鏡射） ---------- */
// q＝e 手肘開、em 手腕開、th 抬高、rho 前緣上仰、sig 後掠、tau 扭、spr 指羽張開、fx 羽尖往上彎、hb 手掌往上折、gl／gs 金色飾羽
function wingPose(w, q, R, P) {
  const [e, em, th, rho, sig, tau, spr, fx, hb, gl, gs] = q, d = 1 - ss(e / 0.42), dm = 1 - ss(Math.max(e, em) / 0.42), F = T[0], Fh = T[1], A = T[2], B = T[3], C = T[4], J = T[5]
  { // 翅膀平面
    const cr = Math.cos(rho), sr = Math.sin(rho), ct = Math.cos(th), st = Math.sin(th), c0 = [-cr, 0, sr], s = [st * sr, ct, st * cr], n = [s[1] * c0[2] - s[2] * c0[1], s[2] * c0[0] - s[0] * c0[2], s[0] * c0[1] - s[1] * c0[0]]
    A[0] = s[0]; A[1] = c0[0]; A[2] = n[0]; A[3] = s[1]; A[4] = c0[1]; A[5] = n[1]; A[6] = s[2]; A[7] = c0[2]; A[8] = n[2]
    mul(B, A, rzTo(C, -sig)); mul(A, B, rxTo(C, tau)); mul(F, A, rvTo(C, w.C0v, d))
  }
  mul(Fh, F, ryTo(C, -hb))
  const k = ss(e), Sx = lp(w.SH0[0], w.SH1[0], k), Sy = lp(w.SH0[1], w.SH1[1], k), Sz = lp(w.SH0[2], w.SH1[2], k), ah = D * lp(w.AH[0], w.AH[1], e), au = D * lp(w.AU[0], w.AU[1], e), am = D * lp(w.AM[0], w.AM[1], em)
  const va = (f, a, l, o) => { const c = Math.cos(a) * l, s = Math.sin(a) * l; o[0] += f[0] * c + f[1] * s; o[1] += f[3] * c + f[4] * s; o[2] += f[6] * c + f[7] * s; return o }
  const E = va(F, ah, w.LH, [Sx, Sy, Sz]), W = va(F, au, w.LU, E.slice()), zf = lp(1, 0.62, d)
  const set = (b, m, r) => { for (let i = 0; i < 9; i++) R[b * 9 + i] = m[i]; P[b * 3] = r[0]; P[b * 3 + 1] = r[1]; P[b * 3 + 2] = r[2] }
  set(0, mul(A, F, rzTo(C, ah)), [Sx, Sy, Sz]); set(1, mul(A, F, rzTo(C, au)), E); set(2, mul(A, Fh, rzTo(C, am)), W)
  const put = (b, ff, phi, dv, kk, r, rf, L, ts, f, z) => {
    mul(A, ff, rzTo(C, phi)); for (let i = 0; i < 3; i++) { r[i] += z * ff[i * 3 + 2]; r[i] += (rf[i] - r[i]) * kk }
    for (let j = 0; j < ts.length; j++) {
      if (kk > 0) mul(B, A, rvTo(C, dv[j], kk)); else B.set(A)
      if (j && f) { mul(J, B, ryTo(C, -f * (j === 1 ? 1 : 1.6))); B.set(J) }
      set(b[j], B, r); const l = L * ((ts[j + 1] ?? 1) - ts[j]); r[0] += B[0] * l; r[1] += B[3] * l; r[2] += B[6] * l
    }
  }
  const { NT, NS, NP, NG, NC, NH } = w
  for (let i = 0; i < NT + NS + NP; i++) {
    if (i < NT) { const j = NT - 1 - i, r = va(F, ah - PI / 2, 0.008, va(F, ah, -(0.006 + 0.016 * j), E.slice())); put(w.FB[i], F, D * lp(w.FOLD[i], w.OPEN[i], e), w.dv[i], d, r, w.PF[i], w.LEN[i], w.JT[i], fx * 0.5 + gl * 0.25, w.ZF[i] * zf) }
    else if (i < NT + NS) { const r = va(F, au - PI / 2, 0.007, va(F, au, w.LU * w.u[i - NT], E.slice())); put(w.FB[i], F, D * lp(w.FOLD[i], w.OPEN[i], e), w.dv[i], d, r, w.PF[i], w.LEN[i], w.JT[i], fx * 0.7, w.ZF[i] * zf) }
    else { const p = w.p[i - NT - NS], r = va(Fh, am - PI / 2, 0.005 * (1 - p), va(Fh, am, w.LM * p, W.slice())); put(w.FB[i], Fh, am + D * lp(w.FOLD[i] - w.AM[0], w.OPEN[i], ss(em) * spr), w.dv[i], dm, r, w.PF[i], w.LEN[i], w.JT[i], fx * (0.8 + 0.5 * p), w.ZF[i] * zf) }
  }
  for (let g = 0; g < NG; g++) { const t = lp(-0.045, 0.088, g / (NG - 1)), r = va(F, PI / 2, 0.004, va(F, t < 0 ? ah : au, t, E.slice())); put(w.GB[g], F, D * lp(-93, w.gopen[g], e) + gs, w.dg[g], d, r, w.PG[g], w.GL[g], w.JG, gl, w.ZG[g]) }
  const l0 = va(F, PI / 2, 0.022, [Sx, Sy, Sz]), l1 = va(F, au + PI / 2, 0.020, W.slice())
  for (let c = 0; c < NC; c++) { const v = c / (NC - 1), r = va(F, -PI / 2, 0.064 * v * (1 - v), [lp(l0[0], l1[0], v), lp(l0[1], l1[1], v), lp(l0[2], l1[2], v)]); mul(A, F, rzTo(C, D * lp(-90, w.copen[c], e))); mul(B, A, rvTo(C, w.dc[c], d)); for (let i = 0; i < 3; i++) { r[i] += F[i * 3 + 2] * (0.0040 - 0.0003 * c); r[i] += (w.PC[c][i] - r[i]) * d } set(w.CB[c], B, r) }
  for (let h = 0; h < NH; h++) { const v = h / (NH - 1), r = va(F, PI / 2, 0.006, va(F, ah, w.LH * lp(0.10, 0.70, v), [Sx, Sy, Sz])); mul(A, F, rzTo(C, D * lp(-94, w.hopen[h], e))); mul(B, A, rvTo(C, w.dh[h], d)); for (let i = 0; i < 3; i++) r[i] += (w.PH[h][i] - r[i]) * d; set(w.HB[h], B, r) }
}
/* ---------- 動作資料：每個數字自己的關鍵格 → 第 x 格的值 ---------- */
const PERIODIC = { A: 1, B: 1, G: 1, F: 1 }
function slopes(t, v, per) {
  const n = t.length, m = new Float64Array(n), f = (h0, h1, d0, d1) => (d0 / h0 * h1 + d1 / h1 * h0) / (h0 + h1); if (n < 2) return m
  if (per) for (let i = 0; i < n; i++) { const a = i ? i - 1 : n - 1, b = i < n - 1 ? i + 1 : 0; m[i] = f(t[i] - (t[a] - (i ? 0 : per)), t[b] + (i < n - 1 ? 0 : per) - t[i], v[i] - v[a], v[b] - v[i]) }
  else { for (let i = 1; i < n - 1; i++) m[i] = f(t[i] - t[i - 1], t[i + 1] - t[i], v[i] - v[i - 1], v[i + 1] - v[i]); m[0] = (v[1] - v[0]) / (t[1] - t[0]); m[n - 1] = (v[n - 1] - v[n - 2]) / (t[n - 1] - t[n - 2]) }
  return m
}
const B64 = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((c, i) => [c, i]))
const unvlq = (s) => { const o = []; let u = 0, k = 0; for (const c of s) { const d = B64[c]; u |= (d & 31) << k; if (d & 32) k += 5; else { o.push(u & 1 ? -(u >>> 1) : u >>> 1); u = k = 0 } } return o }   // 一串文字 → 整數（跟 source map 同一種寫法）
export class Clip {
  constructor(c, q, id) {
    if (typeof c.k === 'string') c = { n: c.n, b: c.b, k: c.k.split(';').map(unvlq), v: c.v.split(';').map(unvlq) }
    this.n = c.n; this.per = PERIODIC[id] ? c.n : 0; const sum = (a) => { let s = 0; return a.map((x) => (s += x)) }
    this.ch = c.k.map((k, i) => { const t = Float64Array.from(sum(k)), v = Float64Array.from(sum(c.v[i]), (x) => x * q[i]); return { t, v, m: slopes(t, v, this.per), b: c.b[i] ?? 0 } })
  }
  at(x, o) {   // x＝第幾格（可以有小數；會循環的自己繞回來）
    const n = this.n; if (this.per) x -= Math.floor(x / n) * n; else x = Math.max(0, Math.min(n - 1, x))
    for (let c = 0; c < this.ch.length; c++) {
      const { t, v, m, b } = this.ch[c], K = t.length; if (K < 2) { o[c] = v[0]; continue }
      let i = 0, j = K; while (j - i > 1) { const h = (i + j) >> 1; if (t[h] <= x) i = h; else j = h }   // 最後一個 ≤ x 的
      if (!this.per && i > K - 2) i = K - 2
      const e = i + 1 < K ? i + 1 : 0, h = (e ? t[e] : n) - t[i], s = (x - t[i]) / h, s2 = s * s, s3 = s2 * s
      o[c] = (2 * s3 - 3 * s2 + 1) * v[i] + (s3 - 2 * s2 + s) * h * m[i] + (3 * s2 - 2 * s3) * v[e] + (s3 - s2) * h * m[e] + b * x / n
    }
    return o
  }
}
/* ---------- 一隻：73 個數字 → 241 根骨頭 ---------- */
export const CH = {}; ['bx', 'by', 'bz', 'yaw', 'pit', 'rol', 'nk', , , , , , , , , , , , , , , 'hy', 'hp', 'hr', 'R', , , , , , , , 'L', , , , , , , , 'wR', , , , , , , , , , , 'wL', , , , , , , , , , , 'tl', 'fan', 'cape', 'scR', 'scL', 'brst', 'bgp', 'bgr', 'crR', 'crL', 'sw'].forEach((n, i) => { CH[n] = i })
export const SC = 1.2724   // 模型 1 單位＝遊戲幾公尺（身高約 1.2 公尺）
const nz = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1e-9; v[0] /= l; v[1] /= l; v[2] /= l; return v }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
function frm(o, d, n, tr) {   // 欄＝d、n（跟 d 垂直的部分）、d×n；tr＝要轉置的
  d = nz(d.slice()); const k = dot(n, d); n = nz([n[0] - k * d[0], n[1] - k * d[1], n[2] - k * d[2]]); const c = cross(d, n)
  if (tr) { o[0] = d[0]; o[1] = d[1]; o[2] = d[2]; o[3] = n[0]; o[4] = n[1]; o[5] = n[2]; o[6] = c[0]; o[7] = c[1]; o[8] = c[2] } else { o[0] = d[0]; o[3] = d[1]; o[6] = d[2]; o[1] = n[0]; o[4] = n[1]; o[7] = n[2]; o[2] = c[0]; o[5] = c[1]; o[8] = c[2] }
  return o
}
export class Rig {
  constructor(K, bones) {   // K＝模型檔 extras.crane 的 c；bones＝照 K.b.N 順序的骨頭（沒有也可以算）
    const { b, w } = K; this.b = b; this.w = w; this.bones = bones; this.n = b.N.length; this.R = new Float64Array(this.n * 9); this.p = new Float64Array(this.n * 3); this.id = {}; b.N.forEach((n, i) => { this.id[n] = i })
    for (let i = 0; i < this.n; i++) this.R[i * 9] = this.R[i * 9 + 4] = this.R[i * 9 + 8] = 1
    const nb = w.NB, r = new Float64Array(nb * 9), p = new Float64Array(nb * 3); wingPose(w, [1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0], r, p); this.RB = r   // 綁定姿勢＝平平全開
    this.wg = ['R', 'L'].map((s) => ({ o: this.id['hum' + s], m: s === 'R' ? 1 : -1, q: null, D: new Float64Array(nb * 9), P: new Float64Array(nb * 3) })); this._r = new Float64Array(nb * 9); this._p = new Float64Array(nb * 3)
    const sub = (a, c) => a.map((x, i) => x - c[i]), LF = Math.hypot(...sub(b.KNE, b.HIP)); this.LF = LF; this.LT = Math.hypot(...sub(b.ANK, b.KNE)); this.LS = Math.hypot(...sub(b.MTP, b.ANK))
    this.lg = ['R', 'L'].map((s) => {
      const m = s === 'R' ? 1 : -1, q = (v) => [v[0], v[1] * m, v[2]], f0 = q(sub(b.KNE, b.HIP)), t0 = q(sub(b.ANK, b.KNE)), s0 = q(sub(b.MTP, b.ANK)), u0 = nz(q(sub(b.MTP, b.KNE))), e0 = [1, 0.1 * m, 0], k = dot(e0, u0); for (let i = 0; i < 3; i++) e0[i] -= k * u0[i]; nz(e0); const n0 = cross(u0, e0)
      return { s, m, hip: q(b.HIP), mtp: q(b.MTP), f0: frm(M9(), f0, n0, 1), t0: frm(M9(), t0, n0, 1), s0: frm(M9(), s0, n0, 1), fem: this.id['fem' + s], tib: this.id['tib' + s], tar: this.id['tar' + s], ft: this.id['ft' + s], toes: Object.entries(b.TOE).map(([t, [a]]) => ({ hal: t === 'hal', a: a * D * m, b0: this.id[t + '0' + s], b1: this.id[t + '1' + s] })), st: 0 }
    })
    this.kids = ['bag', 'crR', 'crL', 'brst', 'cape', 'scR', 'scL', 'tail', ...Array.from({ length: 12 }, (_, k) => 'tl' + k)].map((n) => ({ n, i: this.id[n], q: b.PR[this.id[n]], k: /^tl/.test(n) ? +n.slice(2) : -1 }))
    this.nk = Array.from({ length: 7 }, (_, k) => this.id['nk' + k]); this.hd = this.id.head; this.seg = this.nk.map((i, k) => sub(b.BP[k < 6 ? this.nk[k + 1] : this.hd], b.BP[i]))
  }
  get(i, o) { for (let k = 0; k < 9; k++) o[k] = this.R[i * 9 + k]; return o }
  put(i, m, p) { const { R, p: P } = this; for (let k = 0; k < 9; k++) R[i * 9 + k] = m[k]; P[i * 3] = p[0]; P[i * 3 + 1] = p[1]; P[i * 3 + 2] = p[2] }
  // c＝73 個數字；cf＝趾尖跟著趾根彎多少；slR、slL＝腳底順著地面的坡度（弧度，往前上坡＋）
  pose(c, cf = 0.42, slR = 0, slL = 0) {
    const { b, R, p: P } = this, RB = T[6], A = T[7], B = T[8], C = T[9], E = T[10], G = T[11], BP = b.BP, at = (m, v, o) => [o[0] + m[0] * v[0] + m[1] * v[1] + m[2] * v[2], o[1] + m[3] * v[0] + m[4] * v[1] + m[5] * v[2], o[2] + m[6] * v[0] + m[7] * v[1] + m[8] * v[2]], sub = (x, y) => [x[0] - y[0], x[1] - y[1], x[2] - y[2]]
    const pb = [c[0], c[1], c[2]]; mul(A, rzTo(B, c[3]), ryTo(C, c[4])); mul(RB, A, rxTo(B, c[5])); this.put(0, RB, pb)
    // 腿：股骨照給的角度、膝和踝用兩段解，踝一定往後彎；踩著的腳在 M
    const cy = Math.cos(c[3]), sy = Math.sin(c[3])
    for (const L of this.lg) {
      const o = L.s === 'R' ? CH.R : CH.L, m = L.m, M = [c[o], c[o + 1], c[o + 2]], H = at(RB, sub(L.hip, BP[0]), pb), phi = c[o + 7], back = [cy, sy, 0], side = [-sy * m, cy * m, 0], kc = -Math.cos(phi) * this.LF * 0.976, ks = -Math.sin(phi) * this.LF, { LT, LS } = this, Lm = (LT + LS) * 0.9995
      const K = [H[0] + kc * back[0] + side[0] * 0.017, H[1] + kc * back[1] + side[1] * 0.017, H[2] + ks]; let d = sub(M, K), l = Math.hypot(...d); L.st = Math.max(0, l - Lm)
      if (L.st) { for (let i = 0; i < 3; i++) K[i] += d[i] / l * L.st; d = sub(M, K); l = Math.hypot(...d) }
      const u = [d[0] / l, d[1] / l, d[2] / l], x = (LT * LT - LS * LS + l * l) / (2 * l), h = Math.sqrt(Math.max(LT * LT - x * x, 1e-9)), e = [back[0] + side[0] * 0.1, back[1] + side[1] * 0.1, 0], k = dot(e, u); for (let i = 0; i < 3; i++) e[i] -= k * u[i]; nz(e)
      const J = [K[0] + x * u[0] + h * e[0], K[1] + x * u[1] + h * e[1], K[2] + x * u[2] + h * e[2]], nn = cross(u, e)
      this.put(L.fem, mul(A, frm(B, sub(K, H), nn), L.f0), H); this.put(L.tib, mul(A, frm(B, sub(J, K), nn), L.t0), K); this.put(L.tar, mul(A, frm(B, sub(M, J), nn), L.s0), J)
      const sl = L.s === 'R' ? slR : slL, dr = c[o + 4], sp = c[o + 5]; mul(E, rzTo(B, c[o + 3]), ryTo(C, sl)); mul(G, E, ryTo(C, c[o + 6])); this.put(L.ft, G, M)
      for (const t of L.toes) {
        const dv = [-Math.cos(t.a), Math.sin(t.a), 0], ax = [dv[1], -dv[0], 0], q0 = at(G, sub(BP[t.b0], L.mtp), M); mul(B, rzTo(A, t.hal ? 0 : -(1 - sp) * t.a * 0.78), axTo(C, ax[0], ax[1], 0, -dr * (t.hal ? 0.55 : 1))); mul(A, E, B); this.put(t.b0, A, q0)
        const q1 = at(A, sub(BP[t.b1], BP[t.b0]), q0); this.put(t.b1, mul(B, A, axTo(C, ax[0], ax[1], 0, -dr * cf * (t.hal ? 0.6 : 1))), q1)
      }
    }
    // 脖子 7 節、頭
    { let q = at(RB, sub(BP[this.nk[0]], BP[0]), pb); A.set(RB); const n0 = CH.nk, x14 = c[n0 + 14]
      for (let k = 0; k < 7; k++) { mul(B, A, ryTo(C, c[n0 + k])); mul(A, B, rzTo(C, c[n0 + 7 + k])); this.put(this.nk[k], A, q); const s = this.seg[k], f = 1 + (x14 - 1) * (k ? 1 : 0.6); q = at(A, [s[0] * f, s[1] * f, s[2] * f], q) }
      mul(A, rzTo(B, c[CH.hy]), ryTo(C, c[CH.hp])); this.put(this.hd, mul(B, A, rxTo(C, c[CH.hr])), q) }
    // 尾巴、披風、胸前長羽、羽冠、喉囊
    for (const g of this.kids) {
      const n = g.n; this.get(g.q, A)
      if (g.k >= 0) axTo(B, 0.6, 0, 0.8, -c[CH.fan] * (g.k - 5.5) / 5.5); else if (n === 'scR' || n === 'scL') axTo(B, 0.8, 0, -0.6, c[CH[n]]); else if (n === 'bag') mul(B, ryTo(E, c[CH.bgp]), rxTo(C, c[CH.bgr])); else if (n === 'crR' || n === 'crL') mul(B, ryTo(E, c[CH.sw]), rxTo(C, c[CH[n]])); else ryTo(B, c[n === 'tail' ? CH.tl : CH[n]])
      const q = g.q * 3; this.put(g.i, mul(C, A, B), at(A, sub(BP[g.i], BP[g.q]), [P[q], P[q + 1], P[q + 2]]))
    }
    // 翅膀：數字沒變就用上一格算好的（收著的時候幾乎都不用重算）
    for (const g of this.wg) {
      const o = g.m > 0 ? CH.wR : CH.wL, nb = this.w.NB, q = g.q; let same = !!q; if (q) for (let i = 0; i < 11; i++) if (Math.abs(q[i] - c[o + i]) > 1e-4) { same = false; break }
      if (!same) {
        g.q = Array.from({ length: 11 }, (_, i) => c[o + i]); const r = this._r, w = this._p, X = this.RB, { D: Q, P: V, m } = g; wingPose(this.w, g.q, r, w)
        for (let i = 0; i < nb; i++) {   // 轉動量＝姿勢 × 綁定的反轉；左邊鏡射
          const j = i * 9; for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { const v = r[j + y * 3] * X[j + x * 3] + r[j + y * 3 + 1] * X[j + x * 3 + 1] + r[j + y * 3 + 2] * X[j + x * 3 + 2]; Q[j + y * 3 + x] = m < 0 && (y === 1) !== (x === 1) ? -v : v }
          V[i * 3] = w[i * 3] - BP[0][0]; V[i * 3 + 1] = w[i * 3 + 1] * m - BP[0][1]; V[i * 3 + 2] = w[i * 3 + 2] - BP[0][2]
        }
      }
      const r0 = RB, { D: Q, P: V } = g
      for (let i = 0; i < nb; i++) {
        const j = i * 9, k = (g.o + i) * 9, t = i * 3, s = (g.o + i) * 3
        for (let x = 0; x < 3; x++) { const a = Q[j + x], e = Q[j + 3 + x], f = Q[j + 6 + x]; R[k + x] = r0[0] * a + r0[1] * e + r0[2] * f; R[k + 3 + x] = r0[3] * a + r0[4] * e + r0[5] * f; R[k + 6 + x] = r0[6] * a + r0[7] * e + r0[8] * f }
        P[s] = pb[0] + r0[0] * V[t] + r0[1] * V[t + 1] + r0[2] * V[t + 2]; P[s + 1] = pb[1] + r0[3] * V[t] + r0[4] * V[t + 1] + r0[5] * V[t + 2]; P[s + 2] = pb[2] + r0[6] * V[t] + r0[7] * V[t + 1] + r0[8] * V[t + 2]
      }
    }
    return this
  }
  write() {   // 寫進 three 的骨頭（全部直接掛在模型節點底下，不用一層一層傳）
    const { R, p: P, bones } = this; this.ver = (this.ver ?? 0) + 1
    for (let i = 0; i < this.n; i++) { const e = bones[i].matrix.elements, j = i * 9; e[0] = R[j]; e[1] = R[j + 3]; e[2] = R[j + 6]; e[4] = R[j + 1]; e[5] = R[j + 4]; e[6] = R[j + 7]; e[8] = R[j + 2]; e[9] = R[j + 5]; e[10] = R[j + 8]; e[12] = P[i * 3]; e[13] = P[i * 3 + 1]; e[14] = P[i * 3 + 2]; bones[i].matrixWorldNeedsUpdate = true }
  }
}
// 2026-12-27 一隻鶴 241 根骨頭，全部掛在場景裡的話，每次整理場景（陰影、倒影、主畫面）都要走過一遍，兩隻多花 1 毫秒以上。
// → 只留別的程式會找的幾根在場景裡（拍照評分、圖鑑、驚飛、測試），其他的從場景拿掉（parent 還在，要問世界座標照樣算得到）；
//   給顯示卡的骨頭矩陣自己算（鳥自己的座標，跟牠在哪裡無關），姿勢沒變就不重算、不重傳
const KEEP = /^(body|head|neck[036]|tail|tl(0|6|11)|(thigh|shin|foot|toe[LR]3b|hum|uln|hand|S8_1|S17_1|P(18|23|27)_1)[LR]?)$/   // 翅膀、尾巴、腳也留幾根：評分會看「翅尖、尾巴、腳有沒有被畫面切掉」
function lighten(sk, rig) {
  const S = sk.skeleton, n = S.bones.length, one = (m) => m.elements.every((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) < 1e-6), I = new Float64Array(n * 12), base = new THREE.Vector3(); sk.updateMatrix()
  for (const b of S.bones) b.matrixAutoUpdate = false
  if (!one(sk.bindMatrix) || !one(sk.matrix) || S.bones.some((b) => b.parent !== sk.parent)) return console.warn('[crane] 模型的結構跟預期不同，骨頭照一般方式算')
  S.boneInverses.forEach((m, i) => { const e = m.elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) I[i * 12 + r * 4 + c] = e[c * 4 + r] })
  const out = new Set(S.bones.filter((b) => !KEEP.test(b.name))); sk.parent.children = sk.parent.children.filter((o) => !out.has(o)); sk.bindMode = 'detached'; let done = -1
  S.update = function () {
    if (done === rig.ver) return; done = rig.ver; const { R, p } = rig, o = this.boneMatrices
    for (let i = 0; i < n; i++) {
      const a = i * 9, b = i * 12, q = i * 16, t = i * 3
      for (let r = 0; r < 3; r++) { const x = R[a + r * 3], y = R[a + r * 3 + 1], z = R[a + r * 3 + 2]; for (let c = 0; c < 4; c++) o[q + c * 4 + r] = x * I[b + c] + y * I[b + 4 + c] + z * I[b + 8 + c] + (c === 3 ? p[t + r] : 0) }
      o[q + 3] = o[q + 7] = o[q + 11] = 0; o[q + 15] = 1
    }
    if (this.boneTexture) this.boneTexture.needsUpdate = true
  }
  sk.applyBoneTransform = function (i, v) {   // 要問某個頂點現在在哪（圖鑑取景、測試量腳底）
    S.update(); const g = this.geometry.attributes, o = S.boneMatrices; base.copy(v); v.set(0, 0, 0)
    for (let k = 0; k < 4; k++) { const w = g.skinWeight.getComponent(i, k); if (!w) continue; const q = g.skinIndex.getComponent(i, k) * 16, { x, y, z } = base; v.x += w * (o[q] * x + o[q + 4] * y + o[q + 8] * z + o[q + 12]); v.y += w * (o[q + 1] * x + o[q + 5] * y + o[q + 9] * z + o[q + 13]); v.z += w * (o[q + 2] * x + o[q + 6] * y + o[q + 10] * z + o[q + 14]) }
    return v
  }
}
/* ---------- 一對鶴（圖鑑裡是一隻） ---------- */
// 舞台座標＝動作資料的座標（單位＝模型單位；原點＝站點、z 0＝站點的地面）。遊戲裡：X＝x·SC、Y＝z·SC、Z＝-y·SC；面對的方向 h＝yaw−90°（頭朝 (sin h, cos h)）
const DUR = 64, GDUR = 32, FPS = 30, FZ = 0.024   // FZ：腳掌關節離地
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
// 拍照標籤：[開始, 結束]（秒）。跳起來 > 鞠躬 > 張翅
const TAGS = [
  { leap: [[15.77, 16.37], [16.97, 17.57], [29.07, 29.67], [30.67, 31.27], [32.27, 32.87]], bow: [[7.75, 8.75], [23, 25.5]], flap: [[10.15, 12.82], [15.55, 20.62], [22.2, 27.22], [28.85, 33.68]] },
  { leap: [[29.87, 30.47], [31.47, 32.07], [33.07, 33.67]], bow: [[8.35, 9.4]], flap: [[16.18, 16.92], [29.62, 34.22]] }]
const parse = (D) => { D.clips_ ??= Object.fromEntries(Object.entries(D.clips).map(([k, c]) => [k, new Clip(c, D.q, k)])); return D.clips_ }
// 整組數字換到另一個座標（原點 o、轉 psi）
function loc(c, ox, oy, oz, psi) {
  const co = Math.cos(psi), si = Math.sin(psi), mv = (i) => { const x = c[i] - ox, y = c[i + 1] - oy; c[i] = co * x + si * y; c[i + 1] = -si * x + co * y; c[i + 2] -= oz }
  mv(0); mv(CH.R); mv(CH.L); for (const i of [CH.yaw, CH.hy, CH.R + 3, CH.L + 3]) c[i] = wrap(c[i] - psi)
}
const mixTo = (o, a, w) => { if (w > 0) for (let i = 0; i < 73; i++) o[i] += (a[i] - o[i]) * w }

class Crane {
  constructor(k, D, model, env, pair) {
    this.k = k; this.env = env; this.pair = pair; this.clips = parse(D); this.obj = new THREE.Group(); this.obj.rotation.order = 'YXZ'; model.scale.setScalar(SC); this.obj.add(model)
    let sk = null; model.traverse((o) => { if (o.isSkinnedMesh) sk = o })
    this.rig = new Rig(D.c, sk.skeleton.bones); lighten(sk, this.rig); this.c = new Float64Array(73); this.a = new Float64Array(73); this.focus = new THREE.Vector3(0, 0.8, 0); this.gb = null; this.drop = 0; this.crane = true; this.tag = null
    // 拍照、測光用的外框：照骨頭現在的位置算（羽毛尖端也算進去），要用到才算
    const box = new THREE.Box3(), v = new THREE.Vector3(), rig = this.rig, tips = [...D.c.w.FB.flatMap((f, i) => ['R', 'L'].map((s) => [rig.id['hum' + s] + f.at(-1), D.c.w.LEN[i] * (1 - D.c.w.JT[i].at(-1))])), ...[0, 5, 6, 11].map((i) => [rig.id['tl' + i], 0.19])]
    Object.defineProperty(sk, 'boundingBox', { configurable: true, get: () => { box.makeEmpty(); const { R, p, n } = rig; for (let i = 0; i < n; i++) box.expandByPoint(v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); for (const [i, l] of tips) box.expandByPoint(v.set(p[i * 3] + R[i * 9] * l, p[i * 3 + 1] + R[i * 9 + 3] * l, p[i * 3 + 2] + R[i * 9 + 6] * l)); const h = rig.hd * 3, m = rig.hd * 9; box.expandByPoint(v.set(p[h] - R[m] * 0.1, p[h + 1] - R[m + 3] * 0.1, p[h + 2] - R[m + 6] * 0.1)); return box.expandByScalar(0.02) }, set() {} })
    this.update = (t, dt) => this.step(t, dt)   // flight.js 會把 update 包一層（飛走的時候不跑）
    const me = this; this.acts = { table: {}, get name() { return me.act() }, next(n) { if (n === 'show') pair.T = 7 } }
  }
  ground(x, y) { return this.env.groundAt ? this.env.groundAt(x * SC, -y * SC) / SC : 0 }
  // 跳舞第 sec 秒的樣子（舞台座標、貼地形）。dt 0＝直接到位（不慢慢跟）
  dance(sec, o, dt = 0) {
    this.clips[this.pair.guide ? 'G' : this.k ? 'B' : 'A'].at(sec * FPS, o); if (!this.env.groundAt) return o
    const g = this.ground(o[0], o[1]); if (this.gb == null || !dt) { this.gb = g; this.gv = 0; this.drop = 0 } else { const w = 10, h = Math.min(dt, 0.05), a = w * w * (g - this.gb) - 2 * w * this.gv; this.gv += a * h; this.gb += this.gv * h }
    o[2] += this.gb; const cy = Math.cos(o[3]), sy = Math.sin(o[3]), { rig } = this, B = rig.b.BP[0], RB = mul(T[0], mul(T[1], rzTo(T[2], o[3]), ryTo(T[3], o[4])), rxTo(T[4], o[5])); let need = 0; this.sl = [0, 0]
    rig.lg.forEach((L, i) => {
      const j = i ? CH.L : CH.R, a = o[j + 3] + PI, e = 0.06, ux = Math.cos(a), uy = Math.sin(a), up = o[j + 2] - FZ, x = o[j], y = o[j + 1]; o[j + 2] += this.ground(x, y)
      this.sl[i] = Math.atan((this.ground(x + ux * e, y + uy * e) - this.ground(x - ux * e * 0.4, y - uy * e * 0.4)) / (e * 1.4)) * (1 - ss((up - 0.004) / 0.03))
      // 腿搆不搆得到：搆不到身體就降一點（腿不拉長）
      const v = [L.hip[0] - B[0], L.hip[1] - B[1], L.hip[2] - B[2]], phi = o[j + 7], kc = -Math.cos(phi) * rig.LF * 0.976, K = [o[0] + RB[0] * v[0] + RB[1] * v[1] + RB[2] * v[2] + kc * cy - sy * L.m * 0.017, o[1] + RB[3] * v[0] + RB[4] * v[1] + RB[5] * v[2] + kc * sy + cy * L.m * 0.017, o[2] + RB[6] * v[0] + RB[7] * v[1] + RB[8] * v[2] - Math.sin(phi) * rig.LF]
      const d = Math.hypot(x - K[0], y - K[1], o[j + 2] - K[2]), over = d - (rig.LT + rig.LS) * 0.9965; if (over > 0) need = Math.max(need, over / Math.max(0.5, (K[2] - o[j + 2]) / d))
    })
    this.drop = need > this.drop ? need : this.drop + (need - this.drop) * (1 - Math.exp(-6 * dt)); o[2] -= this.drop; return o
  }
  // 照舞台座標的數字擺好（obj 放在鳥腳下的地面、轉到面對的方向，骨頭用鳥自己的座標）
  place(c) { const x = c[0], y = c[1], psi = c[3], z = this.gb ?? 0; this.obj.position.set(x * SC, z * SC, -y * SC); this.obj.rotation.set(0, psi - PI / 2, 0); const a = this.a; a.set(c); loc(a, x, y, z, psi); this.rig.pose(a, 0.42, ...(this.sl ?? [0, 0])).write() }
  // 飛的時候：a＝鳥自己的座標；obj 的位置和角度由 CraneFlight 給
  fly(a, cf) { this.rig.pose(a, cf).write() }
  act() {
    const T = this.pair.T; if (this.pair.guide) return 'stand'
    if (this.tag) return 'show'
    const c = this.c, p = this.rig.p, i = this.rig.hd * 3; return p[i + 2] < 0.45 ? 'peck' : this.moving ? 'walk' : 'look'
  }
  step(t, dt) {
    const { pair, c } = this, T = pair.T, x = c[0], y = c[1], jump = Math.abs(T - (this.T0 ?? -9)) > 0.2; this.T0 = T
    this.dance(T, c, jump ? 0 : dt); this.place(c); if (dt > 0) { const v = Math.hypot(c[0] - x, c[1] - y) / dt; this.v = (this.v ?? 0) + (Math.min(v, 2) - (this.v ?? 0)) * (1 - Math.exp(-dt * 6)); this.moving = this.v > 0.07 }
    this.tag = null; if (!pair.guide) for (const k of ['leap', 'bow', 'flap']) if (TAGS[this.k][k].some(([a, b]) => T >= a && T < b)) { this.tag = k; break }
    this.obj.userData.danceTag = this.tag; this.focus.set(this.obj.position.x, this.obj.position.y + 0.8, this.obj.position.z)
  }
}
// model()＝複製一隻；D＝模型檔裡附的動作（birds.js ensureModel 搬出來的那一份，只解一次）
export function cranePair(env, model, D) {
  const pair = { T: env.guide ? 0 : Math.random() * DUR, guide: !!env.guide }, g = new THREE.Group(), focus = new THREE.Vector3(), birds = (pair.guide ? [0] : [0, 1]).map((k) => new Crane(k, D, model(), env, pair)); pair.birds = birds; for (const b of birds) g.add(b.obj)
  const home = (b) => !b.flight || b.flight.mode === 'perch'
  const update = (t, dt) => {
    if (birds.some((b) => home(b) || b.flight.mode === 'wait')) { pair.T = (pair.T + dt) % (pair.guide ? GDUR : DUR); pair.seen = performance.now() }
    for (const b of birds) b.update(t, dt); focus.set(0, 0, 0); for (const b of birds) focus.addScaledVector(b.focus, 1 / birds.length)
  }
  ;(globalThis.__cranes ??= []).push(pair)   // 測試、錄影用
  return { obj: g, focus, lead: birds[0].focus, update, birds, acts: birds[0].acts, noFix: true, pair }
}

/* ---------- 飛走、飛回來（數字要跟 Tools/crane/fly.py 的 META 一樣） ---------- */
// 起飛：蹲下、張翅、蹬離地（0.46 秒）→ 沿路徑加速；降落：減速、腳伸前、踩到地跑兩步、收翅站好。兩隻一起走、差 0.5～1.6 秒；回來差 1.3～3.5 秒落地，先落地的一站好舞就從頭開始算
const TO = 1.7, TLO = 0.46, V0 = 3, A0 = 38 * D, XL = 0.16, ZL = 0.715, TT = 1.7, V1 = 1.5, VC = 9, SLA = 18.43 * D, ZT = 0.7, TE = 3.05, XF = 0.518, TF = 2, H = 1 / 30, rnd = (a, b) => a + Math.random() * (b - a)
export class CraneFlight {
  // ground(x,z)＝地面高；obst＝[{x,z,r,top}]；solid(x,y,z)＝會撞到的山、岩石
  constructor({ ground, obst, solid }) { this.ground = ground; this.obst = obst; this.solid = solid; this.mg = 1; this.H = new Map() }
  // 算路線要查很多次地面：4 公尺一格記起來（只給路線用；踩著的腳用真的地面）
  gh(x, z) { const X = x / 4, Z = z / 4, i = Math.floor(X), k = Math.floor(Z), f = X - i, g = Z - k, at = (a, b) => { const q = a * 4096 + b; let h = this.H.get(q); if (h === undefined) this.H.set(q, h = this.ground(a * 4, b * 4)); return h }; return (at(i, k) * (1 - f) + at(i + 1, k) * f) * (1 - g) + (at(i, k + 1) * (1 - f) + at(i + 1, k + 1) * f) * g }
  near(x, z) {   // 附近的樹、石頭（第一次用到才整理）
    if (this.L) return; this.L = []; for (const o of this.obst) { if ((o.x - x) ** 2 + (o.z - z) ** 2 > 200 * 200) continue; const g = this.ground(o.x, o.z), h = Math.min(o.top, g + 30) - g; if (h < 2.6) continue; const tree = o.r < 1.6; this.L.push({ x: o.x, z: o.z, g, h, trunk: Math.max(0.8, o.r + 0.3), R: tree ? Math.max(1.8, Math.min(8, h * 0.45)) : o.r }) }
  }
  hit(x, y, z, m) { m *= this.mg; for (const o of this.L) { if (y > o.g + o.h + 1) continue; const r = (y < o.g + o.h * 0.35 ? o.trunk : o.R) + m, dx = x - o.x, dz = z - o.z; if (dx * dx + dz * dz < r * r) return true } return this.solid(x, y, z) }
  // 站著的那隻：兩腳中點、地面、面對的方向（遊戲世界座標）
  stand(b, c) { const o = b.base, R = CH.R, L = CH.L; return { x: o.x + (c[R] + c[L]) / 2 * SC, z: o.z - (c[R + 1] + c[L + 1]) / 2 * SC, g: o.y + (Math.min(c[R + 2], c[L + 2]) - FZ) * SC, h: c[3] - PI / 2 } }
  turn(q, d, pm, s, v) { const pc = s * Math.max(-pm, Math.min(pm, d * 1.2)); q.om += ((pc - q.phi) * 20.25 - 9 * q.om) * H; q.phi += q.om * H; q.h += s * 9.81 * Math.tan(q.phi) / v * H }
  // 起飛：先往 w1 飛 ts 秒（離開樹和同伴），再轉去 want。o＝每 1/30 秒一點 [x,y,z,方向,傾斜,爬升角]
  out(S, h0, w1, ts, want, Zc, sec, cam, all = false) {
    const q = { x: S.x + Math.sin(h0) * XL, y: S.g + ZL, z: S.z + Math.cos(h0) * XL, h: h0, phi: 0, om: 0, g: A0 }, N = Math.round(sec / H), o = []
    for (let i = 0; i < N; i++) {
      const t = i * H, s = ss(t / 1.6), v = V0 + (VC - V0) * s; if (!(i % 3)) { const gr = this.gh(q.x, q.z); q.top = Math.max(Zc, this.gh(q.x + Math.sin(q.h) * 25, q.z + Math.cos(q.h) * 25) + 12); if (!all && ((q.y < gr + (t > 1.2 ? 1.5 : 0.35)) || this.hit(q.x, q.y, q.z, i < 45 ? 0.9 : 1.7) || (q.x - cam.x) ** 2 + (q.y - cam.y) ** 2 + (q.z - cam.z) ** 2 < 9)) return null }
      o.push([q.x, q.y, q.z, q.h, q.phi, q.g]); this.turn(q, wrap((t < ts ? w1 : want) - q.h), 0.63 * ss((t + 0.15) / 0.7), 1, v)
      const gt = Math.max(-0.1, Math.min(0.24, (q.top - q.y) / (VC * 2.5))); q.g = t < 1.6 ? A0 + (gt - A0) * s : q.g + (gt - q.g) * (1 - Math.exp(-1.2 * H)); const c = Math.cos(q.g) * v * H; q.x += Math.sin(q.h) * c; q.z += Math.cos(q.h) * c; q.y += Math.sin(q.g) * v * H
    }
    return o
  }
  // 降落：從落地點往回推，第 i 點＝落地前 i/30 秒；從遠處的 F 飛來
  into(p, h0, F, Zc, sec, cam, all = false) {
    const q = { ...p, h: h0, phi: 0, om: 0, g: SLA }, N = Math.round(sec / H), o = []
    for (let i = 0; i < N; i++) {
      const t = i * H, v = t < TT ? V1 + (VC - V1) * t / TT : VC, s = ss(t / 1.7); if (!all && i && !(i % 3)) { const gr = this.gh(q.x, q.z); if ((t > 1.2 && q.y < gr + 1.5) || this.hit(q.x, q.y, q.z, i < 45 ? 0.9 : 1.7) || (q.x - cam.x) ** 2 + (q.y - cam.y) ** 2 + (q.z - cam.z) ** 2 < 9) return null }
      o.push([q.x, q.y, q.z, q.h, q.phi, q.g]); const dx = F.x - q.x, dz = F.z - q.z; if (dx * dx + dz * dz < 225) return o
      this.turn(q, wrap(Math.atan2(-dx, -dz) - q.h), 0.63 * ss((t - 1.9) / 0.8), -1, v)
      const gt = Math.max(0, Math.min(0.22, (Zc - q.y) / (VC * 2.5))); q.g = t < 1.7 ? SLA + (gt - SLA) * s : q.g + (gt - q.g) * (1 - Math.exp(-1.2 * H)); const c = Math.cos(q.g) * v * H; q.x -= Math.sin(q.h) * c; q.z -= Math.cos(q.h) * c; q.y += Math.sin(q.g) * v * H
    }
    return all ? o : null
  }
  sync(u) { for (const s of u.ms) { const b = s.m; (b.obj.parent ?? b.obj).updateWorldMatrix(true, false); b.base = new THREE.Vector3().setFromMatrixPosition(b.obj.parent.matrixWorld) } this.near(u.ms[0].m.base.x, u.ms[0].m.base.z) }
  flush(u, cam) {
    this.sync(u); const ms = u.ms, S = ms.map((s) => this.stand(s.m, s.m.c)), mx = (S[0].x + S[1].x) / 2, mz = (S[0].z + S[1].z) / 2, away = Math.atan2(mx - cam.x, mz - cam.z) || 0, Zc = Math.max(S[0].g, S[1].g) + rnd(14, 18), dg = (a) => Math.abs(wrap(a)) / D
    const pref = Math.abs(wrap(away - S[0].h)) <= Math.abs(wrap(away - S[1].h)) ? 0 : 1; let best = null, bc = 1e9
    // 大方向從「離開玩家」開始往兩邊試。每一隻：直接轉過去，或（前面有樹、有同伴）先偏左偏右飛 1.2～2.8 秒再轉過去；第一段不准朝著玩家飛
    for (let jj = 0; jj < 18; jj++) {
      const j = jj % 9, wide = jj >= 9; this.mg = wide ? 0.45 : 1; const side = Math.floor((j + 1) / 2) * (j & 1 ? 1 : -1), want = away + (side * 16 + rnd(-4, 4)) * D
      const C = S.map((s, k) => {
        const L = [[0.35 * dg(want - s.h), want, 0]], R = []
        for (let o = 1; o <= (wide ? 6 : 4); o++) for (const g of [-1, 1]) for (let i = 0; i < 3; i++) { const off = o <= 4 ? o * 25 : 130 + (o - 5) * 30, w1 = want + off * g * D; if (!wide && dg(w1 - away) > 104) continue; L.push([off + 0.35 * dg(w1 - s.h) + 4.8 * i, w1, 1.2 + 0.8 * i]) }
        L.sort((a, b) => a[0] - b[0])
        for (const [c, w1, ts] of L) {
          if (R.length >= 4 && c > R.at(-1).cost) break
          const face = s.h + Math.max(-0.8, Math.min(0.8, wrap(w1 - s.h))), P = this.out(s, face, w1, ts, want, Zc - k * 1.3, 8, cam); if (!P) continue
          let mn = 1e9; for (let i = 0; i < 120; i += 3) mn = Math.min(mn, Math.hypot(P[i][0] - cam.x, P[i][1] - cam.y, P[i][2] - cam.z)); const d0 = Math.hypot(P[0][0] - cam.x, P[0][1] - cam.y, P[0][2] - cam.z)
          R.push({ P, face, w1, ts, want, z: Zc - k * 1.3, cost: c + 150 * Math.max(0, 0.9 - mn / d0) }); R.sort((a, b) => a.cost - b.cost); if (R.length > 4) R.pop()
        }
        return R
      })
      for (const A of C[0]) for (const B of C[1]) for (let e = 0; e < 6; e++) {
        const lead = e & 1 ? 1 - pref : pref, gap = [0.5, 0.9, 1.4][e >> 1], c = A.cost + B.cost + 0.4 * dg(A.w1 - B.w1) + (gap - 0.5) * 40 + 15 * j + (e & 1) * 2; if (c >= bc) continue
        const X = (lead ? B : A).P, Y = (lead ? A : B).P, g = Math.round(gap / H), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), d0 = dist(X[0], Y[0]); let ok = true
        for (let t = 0; t < 240 && ok; t += 3) if (dist(X[t], Y[Math.max(0, t - g)]) < (t < 21 ? Math.min(d0 * 0.8, 1.6) : t < 36 ? 1.7 : 2.2)) ok = false   // 跳舞時本來就站得近；一秒後要離 2 公尺以上
        if (ok) { bc = c; best = { lead, gap: gap + rnd(-0.05, 0.25), way: [A, B] } }
      }
      if (best && (bc < 230 || j >= 2)) break
    }
    this.mg = 1; this.last = { ok: !!best, cost: bc }
    ms.forEach((s, k) => { const w = best?.way[k], f = w?.face ?? S[k].h; s.way = this.out(S[k], f, w?.w1 ?? f, w?.ts ?? 2, w?.want ?? away, w?.z ?? Zc + 7, 22, cam, true); s.face = f; s.mode = 'wait'; s.delay = !best ? k * 0.6 : k === best.lead ? 0 : best.gap; s.wait = rnd(20, 30); s.t = 0; s.act = '' })
  }
  arrive(u, cam, look) {
    const ms = u.ms; if (ms.some((s) => s.mode === 'out' || s.mode === 'back' || s.mode === 'wait')) return   // 還在天上：先飛完，等一下自己會回來
    this.sync(u); const S = ms.map((s) => { s.m.dance(0, s.m.c); return this.stand(s.m, s.m.c) }), td = S.map((s) => ({ x: s.x - Math.sin(s.h) * XF, y: s.g + ZT, z: s.z - Math.cos(s.h) * XF })), mx = (S[0].x + S[1].x) / 2, mz = (S[0].z + S[1].z) / 2, Zc = Math.max(S[0].g, S[1].g) + rnd(15, 19), far = 190, lk = Math.atan2(look.x, look.z)
    // 24 個方向排順序：從畫面外面飛進來、兩隻都不用繞太大圈的優先
    const L = Array.from({ length: 24 }, (_, i) => { const a = (i * 15 + rnd(-5, 5)) * D, x = mx + Math.sin(a) * far, z = mz + Math.cos(a) * far; let c = rnd(0, 0.8); for (const s of S) c += 0.5 * Math.abs(wrap(a - s.h - PI)); if (Math.cos(Math.atan2(x - cam.x, z - cam.z) - lk) > 0.6) c += 1.5; return [c, a] }).sort((a, b) => a[0] - b[0]); let W = null, tm
    for (const [, a] of L) {
      const F = (k) => ({ x: mx + Math.sin(a) * far + Math.cos(a) * 2.6 * (k ? -1 : 1), z: mz + Math.cos(a) * far - Math.sin(a) * 2.6 * (k ? -1 : 1) }), A = this.into(td[0], S[0].h, F(0), Zc, 34, cam); if (!A) continue; const B = this.into(td[1], S[1].h, F(1), Zc - 1.2, 34, cam); if (!B) continue
      const w = [A, B]; tm = w.map((p) => (p.length - 1) * H); const f = tm[0] <= tm[1] ? 0 : 1, e = 1 - f, d = tm[e] - tm[f]; if (d < 1.3) tm[e] = tm[f] + 1.3 + rnd(0, 0.6); if (d > 3.5) tm[f] = tm[e] - 3.5
      const g = Math.round((tm[e] - tm[f]) / H); let ok = true; for (let t = 0; t < w[e].length && ok; t += 3) { const q = t - g; if (q >= w[f].length) break; const X = w[e][t], Y = q > 0 ? w[f][q] : [td[f].x + Math.sin(S[f].h) * XF, td[f].y, td[f].z + Math.cos(S[f].h) * XF]; if (Math.hypot(X[0] - Y[0], X[1] - Y[1], X[2] - Y[2]) < 2 && !(q <= 0 && t < 6)) ok = false }
      if (ok) { W = w; break }
    }
    this.last = { ok: !!W }
    if (!W) { W = S.map((s, k) => this.into(td[k], s.h, { x: mx + Math.sin(L[0][1]) * far, z: mz + Math.cos(L[0][1]) * far }, Zc + 9, 34, cam, true)); tm = W.map((p, k) => (p.length - 1) * H + k * 1.5) }
    ms[0].m.pair.T = 0; ms.forEach((s, k) => { s.way = W[k]; s.face = S[k].h; s.mode = 'back'; s.t = TT - tm[k]; s.act = 'fly'; s.m.obj.visible = false })
  }
  settle(u) { this.sync(u); for (const s of u.ms) { s.off = null; s.m.T0 = null; s.m.update(0, 0) } }   // 直接站回跳舞的地方（flight.js settle）
  resting(u) { const p = u.ms[0].m.pair; return performance.now() - (p.seen ?? 0) > 1000 || p.T < 3.2 || (p.T > 53.6 && p.T < 63) }   // 時段到了要飛走：等牠們跳完、站著的時候再走
  at(s, i, pitch) {   // 路徑第 i 點（可以有小數）→ 擺 obj
    const W = s.way, n = W.length - 1, k = Math.max(0, Math.min(n, Math.floor(i))), a = W[k], b = W[Math.min(n, k + 1)], f = Math.max(0, Math.min(1, i - k)), o = s.m.obj, B = s.m.base, m = s.off
    o.position.set(lp(a[0], b[0], f) - B.x + (m?.x ?? 0), lp(a[1], b[1], f) - B.y + (m?.y ?? 0), lp(a[2], b[2], f) - B.z + (m?.z ?? 0)); o.rotation.set(-pitch(lp(a[5], b[5], f)), lp(a[3], b[3], f), -lp(a[4], b[4], f))
  }
  // 跳舞的姿勢（舞台座標 c）搬到飛行那個座標（obj 現在的位置、方向）
  toFly(o, c, p, h) { o.set(c); loc(o, p.x / SC, -p.z / SC, p.y / SC, h + PI / 2); return o }
  // 每格；回傳 true＝兩隻都回到原位
  step(u, dt, cam, look) {
    const ms = u.ms
    if (ms.every((s) => s.mode === 'away')) { if (!u.leaving && (ms[0].wait -= dt) <= 0 && Math.hypot(cam.x - ms[0].m.base.x, cam.z - ms[0].m.base.z) > u.esc.r * 1.8) this.arrive(u, cam, look); return false }
    const a = (this._a ??= new Float64Array(73)), b = (this._b ??= new Float64Array(73))
    for (const s of ms) {
      const m = s.m, C = m.clips
      if (s.mode === 'wait') {
        if ((s.delay -= dt) > 0) continue
        // 起飛：現在跳舞的姿勢留下來 → 0.3 秒內接到「蹲下、張翅」；翅膀本來就張開的從張開那一格開始；等的那半秒腳可能動了 → 整條路線平移
        const S = this.stand(m, m.c), P = s.way[0]; s.off = new THREE.Vector3(S.x + Math.sin(s.face) * XL - P[0], S.g + ZL - P[1], S.z + Math.cos(s.face) * XL - P[2]); s.from = m.c.slice(); s.t = m.c[CH.wR] > 0.45 && m.c[CH.wL] > 0.45 ? 0.18 : 0; s.k = 0; s.mode = 'out'; m.tag = null; m.obj.userData.danceTag = null
      }
      if (s.mode === 'out') {
        s.t += dt; s.k += dt; const t = s.t, i = (t - TLO) / H, w = 1 - ss(s.k / 0.3); s.act = t < 1.7 ? 'takeoff' : 'fly'
        if (i >= s.way.length - 1) { s.mode = 'away'; m.obj.visible = false; continue }
        this.at(s, i, (g) => 0.6 * g * ss(t - 1)); if (i < 0) m.obj.rotation.set(0, s.face, 0); if (t < TO) C.T.at(t * FPS, a); else C.F.at((t - TO) % TF * FPS, a)
        this.plant(s, a, t < TLO + 0.15); if (w > 0) mixTo(a, this.toFly(b, s.from, m.obj.position, s.face), w); m.fly(a, lp(0.3, 0.42, w)); continue
      }
      if (s.mode !== 'back') continue
      s.t += dt; const t = s.t, tau = TT - t; s.off = null; if (tau / H > s.way.length - 1) continue   // 還沒輪到牠出現
      m.obj.visible = true; this.at(s, Math.max(0, tau) / H, (g) => -0.35 * g * ss(tau - TT)); s.act = t < 0 ? 'fly' : 'land'
      if (t < 0) { const q = -t % TF; C.F.at((q > 0 ? TF - q : 0) * FPS, a) } else C.L.at(Math.min(t, TE) * FPS, a)
      const w = ss((t - (TE - 0.45)) / 0.45); this.plant(s, a, t > TT - 0.2); if (w > 0) { m.dance(m.pair.T, m.c); mixTo(a, this.toFly(b, m.c, m.obj.position, s.face), w) } m.fly(a, lp(0.3, 0.42, w))
      if (t >= TE) { s.mode = 'perch'; s.act = ''; m.T0 = null; m.update(0, 0) }
    }
    return ms.every((s) => s.mode === 'perch')
  }
  plant(s, a, on) {   // 起飛前、落地後踩著的腳：貼到那裡真正的地面（斜坡）
    if (!on) return; const o = s.m.obj, B = s.m.base, h = s.face, si = Math.sin(h), co = Math.cos(h), g0 = this.ground(o.position.x + B.x, o.position.z + B.z)
    for (const j of [CH.R, CH.L]) { const f = -a[j] * SC, r = a[j + 1] * SC, x = o.position.x + B.x + si * f - co * r, z = o.position.z + B.z + co * f + si * r, up = o.position.y + B.y + a[j + 2] * SC - FZ * SC, gr = this.ground(x, z), hi = up - (this.flat(s) ?? g0), w = 1 - ss((hi - 0.02) / 0.15); a[j + 2] += (gr - (this.flat(s) ?? g0)) / SC * w }
  }
  flat(s) { const w = s.way[0]; return s.mode === 'out' ? w[1] + (s.off?.y ?? 0) - ZL : w[1] - ZT }   // 動作資料裡「地面」的高度
}
