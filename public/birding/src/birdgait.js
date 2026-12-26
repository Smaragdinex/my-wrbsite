// 地上走的鳥：走路和腳（2026-12-26 從 UE 版搬過來：birdwatch-unreal/Tools/gait/gait.py、Tools/longleg/gen.py，改成網頁即時算）
// 每一步：先算出身體接下來會走到哪 → 排好哪隻腳什麼時候抬、什麼時候踩、踩在哪 → 踩著的腳釘在地上不動、腳底貼地（斜坡跟著斜）、
// 腳跟先離地 → 腳趾捲起 → 往前伸 → 放平；腿中間那個關節（腳跟，看起來像膝蓋）一律往後彎；腿搆不到時身體平順地放低一點
// 座標：root 站在 y＝地面、臉朝 +z、左邊＝+x；yaw 0＝朝 +z、往 +x 為正（跟 Walker 一樣）
import * as THREE from 'three'
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Qn = () => new THREE.Quaternion()
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, k) => a + (b - a) * k
const ss = (x, a = 0, b = 1) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u) }
const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI }
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
const D2R = Math.PI / 180, G9 = 9.8

/* ---------- 每一種怎麼走（數字照 UE 版 llcfg.py、walkcfg.py，pitch／lift 用最後算完定案的） ---------- */
// V 走多快（公尺／秒）、k 步子長短、bob 頭前後動（步長的幾倍）、hold 頭停在原地的比例、lift 抬腳高（腿長的幾倍）、fp 腳掌翻多少、
// peak 抬腳最高在前半還後半、swmax 一步最久幾秒、fwd 落點往前移（腿長的幾倍）、dut 踩地佔一步的比例、lim 腿最多伸多直、lead 轉彎時頭先看幾秒後的方向、vb 每一步身體上下
const LL = { V: 0.30, k: 1.35, bob: 0, hold: 0.62, lift: 0.10, fp: 0.85, peak: 1.15, swmax: 0.60, fwd: -0.06, dut: 0.62, lim: 0.982, lead: 0.45, vb: 0.010, dmax: 0.13, mind: 0, look: 1 }
const WK = { V: 0.25, k: 1.4, bob: 0, hold: 0.60, lift: 0.12, fp: 0.85, peak: 1.15, swmax: 0.47, fwd: -0.06, dut: 0.60, lim: 0.982, lead: 0.30, vb: 0.012, dmax: 0.26, mind: 0.44, look: 1 }
export const GAIT = {
  egret: [LL, { V: 0.30, k: 2.0, bob: 0.7, lift: 0.14 }], cegret: [LL, { V: 0.30, k: 2.0, bob: 0.7, lift: 0.14 }], pheron: [LL, { V: 0.25, k: 2.0, bob: 0.4, lift: 0.15, swmax: 0.73 }],
  heron: [LL, { V: 0.25, k: 1.7, bob: 0.8, lift: 0.13 }], 'night-heron': [LL, { V: 0.20, k: 1.7, bob: 0.6, lift: 0.042, fp: 0.35 }],
  redcrowned: [LL, { V: 0.50, k: 1.5, bob: 0.6, lift: 0.08, peak: 1.22 }], sarus: [LL, { V: 0.50, k: 1.5, bob: 0.6, lift: 0.08, peak: 1.22 }], sbstork: [LL, { V: 0.48, k: 1.5, bob: 0.5, lift: 0.09, peak: 1.22 }],
  flamingo: [LL, { V: 0.42, k: 1.45, bob: 0.12, lift: 0.10, peak: 1.2 }], rspoonbill: [LL, { V: 0.34, k: 1.6, bob: 0.3, lift: 0.12 }], spoonbill: [LL, { V: 0.22, k: 1.35, lift: 0.12 }],
  stilt: [LL, { V: 0.34, k: 1.45, lift: 0.13, peak: 1.2 }], avocet: [LL, { V: 0.28, k: 1.45, lift: 0.10 }], ruff: [LL, { V: 0.27, k: 1.4, bob: 0.15 }],
  jacana: [LL, { V: 0.18, k: 2.2, bob: 0.3, lift: 0.084, fp: 0.28 }], ajacana: [LL, { V: 0.19, k: 2.1, bob: 0.3, lift: 0.132, fp: 0.54 }],
  mikado: [WK, { V: 0.22, k: 1.35, bob: 0.5 }], pheasant: [WK, { V: 0.25, k: 1.35, bob: 0.5 }], rnpheasant: [WK, { V: 0.22, k: 1.4, bob: 0.5, lift: 0.082, fp: 0.44 }],
  partridge: [WK, { V: 0.18, k: 1.45, bob: 0.55, lift: 0.063, fp: 0.28 }], bamboo: [WK, { V: 0.20, k: 1.45, bob: 0.55, lift: 0.063, fp: 0.28 }],
  psnipe: [WK, { V: 0.13, k: 1.5, lift: 0.082, fp: 0.44 }], ahoopoe: [WK, { V: 0.19, k: 1.55, bob: 0.55, lift: 0.072, fp: 0.35 }],
  // 其他在地上走的：速度大致照網頁版原本的節奏
  dove: [WK, { V: 0.17, k: 1.45, bob: 0.6, lift: 0.07, fp: 0.5 }], skylark: [WK, { V: 0.15, k: 1.45, bob: 0.25, lift: 0.08, fp: 0.5 }], lapwing: [WK, { V: 0.42, k: 1.4 }], pratincole: [WK, { V: 0.30, k: 1.4, lift: 0.09, fp: 0.6 }],
  burrowowl: [WK, { V: 0.20, k: 1.35, lift: 0.09, fp: 0.5 }], grassowl: [WK, { V: 0.10, k: 1.25, lift: 0.08, fp: 0.4 }], gallinule: [WK, { V: 0.16, k: 1.6, bob: 0.3, lift: 0.10, fp: 0.45 }],
  secretarybird: [LL, { V: 0.42, k: 1.5, bob: 0.35, lift: 0.09, peak: 1.2 }], shoebill: [LL, { V: 0.14, k: 1.5, lift: 0.10, swmax: 0.8 }], bccrane: [LL, { V: 0.28, k: 1.5, bob: 0.4, lift: 0.08, peak: 1.22 }],
  woodcock: [WK, { V: 0.065, k: 1.2, lift: 0.075, fp: 0.35, vb: 0, look: 0, lead: 0, beat: 0.2 }],   // 山鷸：腳步跟著身體搖的節拍（beat＝一步抬幾秒），節奏照使用者看過說好的那版
  skimmer: [WK, { V: 0.05, k: 1.3, lift: 0.07, fp: 0.4 }],   // 獵隼、澤鵟只站著不走，腿藏在羽毛裡（模型的小腿是切平的一截），維持原本的腿
  // 平常浮在水上、只有圖鑑頁會看到牠走路的
  moorhen: [WK, { V: 0.20, k: 1.5, bob: 0.4, lift: 0.10, fp: 0.5 }], waterhen: [WK, { V: 0.20, k: 1.5, bob: 0.4, lift: 0.10, fp: 0.5 }], pelican: [WK, { V: 0.24, k: 1.3, lift: 0.10, fp: 0.6 }], grebe: [WK, { V: 0.14, k: 1.2, lift: 0.08, fp: 0.4 }],
}
for (const n of ['mandarin', 'mandarinf', 'spotbill', 'shelduck', 'harlequin', 'smew', 'fduck', 'smerganser', 'smerganserf', 'tuftedduck', 'tuftedduckf']) GAIT[n] = [WK, { V: 0.18, k: 1.3, lift: 0.10, fp: 0.55 }]   // 鴨子：小步搖搖擺擺
for (const k in GAIT) GAIT[k] = Object.assign({}, ...GAIT[k])
// 一類一類上線：還沒逐隻看過的先維持原本的動作，看過了就從這裡拿掉（__gaitAll：實驗室裡全部打開）
const HOLD = new Set()
const isOpen = (n) => !HOLD.has(n) || !!globalThis.__gaitAll
export const gaitFor = (name) => { const n = name.replace(/-rig$/, ''); return isOpen(n) ? GAIT[n] ?? null : null }

/* ---------- 走路的速度：起步加速、到點前煞住、轉彎時慢下來（以前是瞬間全速、瞬間停） ---------- */
// w：Walker（p、h、goal、want、speed、turn、v、om）；ac 加速度、wa 轉彎的加速度
export function lawStep(w, dt) {
  w.om ??= 0; let g = w.goal, d = 0, target = w.want, dx = 0, dz = 0
  if (g) { dx = g.x - w.p.x; dz = g.y - w.p.y; d = Math.sqrt(dx * dx + dz * dz); if (d < 0.012) g = w.goal = null; else target = Math.atan2(dx, dz) }
  const ac = w.speed / (w.fast ? 0.28 : 0.55)
  if (target == null && !(w.v > 0)) { w.v = 0; w.om = 0; return 0 }
  const diff = target == null ? 0 : wrap(target - w.h), ad = Math.abs(diff), wm = w.turn, wa = wm / 0.22
  const oms = target == null ? 0 : clamp(diff * 5, -wm, wm)
  w.om += clamp(oms - w.om, -wa * dt, wa * dt)
  let dh = w.om * dt; if (target != null && Math.abs(dh) > ad && dh * diff > 0) dh = diff
  w.h += dh
  if (w.piv && dh) { w.p.x += w.piv * (Math.sin(w.h - dh) - Math.sin(w.h)); w.p.y += w.piv * (Math.cos(w.h - dh) - Math.cos(w.h)) }   // 轉身以兩腿為支點：模型的原點不一定在腳上面（小白鷺差 31 公分），不然原地轉身時整隻會繞圈
  let step = 0
  const vs = g ? Math.min(w.speed * clamp(1.2 - ad, 0, 1), w.cont ? 9 : Math.sqrt(2 * ac * Math.max(0, d - 0.004)) + 0.004) : 0
  w.v = clamp(vs, w.v - (g ? 1.8 : 2.6) * ac * dt, w.v + ac * dt); if (w.v < 0) w.v = 0
  step = g ? Math.min(w.v * dt, d) : w.v * dt
  w.p.x += Math.sin(w.h) * step; w.p.y += Math.cos(w.h) * step
  if (g) { if (d - step < (w.cont || 0.012) || (d < 0.25 * (w.legL ?? 0.2) && ad > 0.9)) w.goal = null }
  else if (target != null && Math.abs(wrap(w.want - w.h)) < 0.02) { w.want = null; w.om = 0 }
  return step
}

/* ---------- 腳的形狀：腳底在哪、腳趾多長（每個模型只量一次；單位＝模型縮放前） ---------- */
const GEO = new Map(), _v = V()
function footGeom(name, rig, k) {
  const c = GEO.get(name); if (c) return c
  const meshes = [], out = {}
  rig.model.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o) })
  for (const sd of ['L', 'R']) {
    const re = new RegExp('^(foot|toe)' + sd), P = []
    for (const m of meshes) {
      const nm = m.skeleton.bones.map((b) => b.name), ok = nm.map((n) => re.test(n)), si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight
      if (!ok.some(Boolean)) continue
      for (let i = 0; i < si.count; i++) {
        let w = 0, bw = 0, bi = 0
        for (let q = 0; q < 4; q++) { const j = si.getComponent(i, q), x = sw.getComponent(i, q); if (ok[j]) { w += x; if (x > bw) { bw = x; bi = j } } }
        if (w > 0.6) { m.getVertexPosition(i, _v).applyMatrix4(m.matrixWorld); P.push([_v.x / k, _v.y / k, _v.z / k, nm[bi]]) }
      }
    }
    P.sort((a, b) => a[1] - b[1])
    const n = P.length, sole = n ? P[Math.min(n - 1, Math.floor(n * 0.015))][1] : 0
    out[sd] = { P, sole }
  }
  GEO.set(name, out); return out
}
// 繞 +x 轉 a（正＝腳尖往下）
const ry = (y, z, a) => y * Math.cos(a) - z * Math.sin(a), rz = (y, z, a) => y * Math.sin(a) + z * Math.cos(a)

/* ---------- 平順地穿過幾個點（跟 UE 用的 scipy PCHIP 一樣，不會衝過頭） ---------- */
function pchip(x, y) {
  const n = x.length, h = [], s = [], d = new Array(n)
  for (let i = 0; i < n - 1; i++) { h[i] = Math.max(1e-5, x[i + 1] - x[i]); s[i] = (y[i + 1] - y[i]) / h[i] }
  for (let i = 1; i < n - 1; i++) { if (s[i - 1] * s[i] <= 0) d[i] = 0; else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; d[i] = (w1 + w2) / (w1 / s[i - 1] + w2 / s[i]) } }
  const e = (h0, h1, a, b) => { let q = ((2 * h0 + h1) * a - h0 * b) / (h0 + h1); if (q * a <= 0) q = 0; else if (a * b <= 0 && Math.abs(q) > 3 * Math.abs(a)) q = 3 * a; return q }
  d[0] = e(h[0], h[1], s[0], s[1]); d[n - 1] = e(h[n - 2], h[n - 3], s[n - 2], s[n - 3])
  return (t) => {
    if (t <= x[0]) return y[0]; if (t >= x[n - 1]) return y[n - 1]
    let i = 0; while (t > x[i + 1]) i++
    const u = (t - x[i]) / h[i], u2 = u * u, u3 = u2 * u
    return (2 * u3 - 3 * u2 + 1) * y[i] + (u3 - 2 * u2 + u) * h[i] * d[i] + (-2 * u3 + 3 * u2) * y[i + 1] + (u3 - u2) * h[i] * d[i + 1]
  }
}

/* ---------- 頭往前／往後 s 公尺（高度、角度不變）時，脖子每一節要多彎幾度（側面平面裡解） ---------- */
function solveMat(A, b) {   // 小型線性方程（高斯消去）
  const n = b.length
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r
    if (p !== i) { [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]] }
    const q = A[i][i] || 1e-12
    for (let r = i + 1; r < n; r++) { const f = A[r][i] / q; if (!f) continue; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i] }
  }
  for (let i = n - 1; i >= 0; i--) { for (let c = i + 1; c < n; c++) b[i] -= A[i][c] * b[c]; b[i] /= A[i][i] || 1e-12 }
  return b
}
function lsq(res, a, { n = 30, cap = Infinity, eps = 1e-7 } = {}) {   // 小型最小平方（數值微分）：找讓 res(a) 最小的 a
  let lam = 1e-3, r = res(a), e = r.reduce((s, q) => s + q * q, 0); const m = a.length
  for (let it = 0; it < n; it++) {
    const J = []; for (let j = 0; j < m; j++) { const b = a.slice(); b[j] += 1e-4; const q = res(b); J.push(q.map((v, i) => (v - r[i]) / 1e-4)) }
    const N = J.map((p, i) => J.map((q, j) => p.reduce((s, v, k) => s + v * q[k], 0) * (i === j ? 1 + lam : 1))), b = J.map((p) => -p.reduce((s, v, k) => s + v * r[k], 0))
    const d = solveMat(N, b), a2 = a.map((v, i) => v + clamp(d[i], -cap, cap)), r2 = res(a2), e2 = r2.reduce((s, q) => s + q * q, 0)
    if (e2 < e) { const done = e - e2 < eps * e; a = a2; r = r2; e = e2; lam *= 0.4; if (done) break } else { lam *= 6; if (lam > 1e6) break }
  }
  return a
}
export class Neck {
  // pts：脖子每一節關節到頭關節的位置 [y, z]（臉朝 +z）；amp：前後最多動多少
  constructor(pts, amp) {
    const m = this.m = pts.length, seg = []; let len = 0
    for (let i = 1; i < m; i++) { const s = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]; seg.push(s); len += Math.hypot(...s) }
    this.len = len; this.amp = amp = Math.min(amp, 0.42 * len); this.n = 7; this.A = []
    const fk = (a) => { let y = 0, z = 0, s = 0; for (let i = 0; i < m - 1; i++) { s += a[i]; y += ry(seg[i][0], seg[i][1], s); z += rz(seg[i][0], seg[i][1], s) } return [y, z, s + a[m - 1]] }
    const [y0, z0] = fk(new Array(m).fill(0)), wy = m > 2 ? 18 : 4
    const res = (a, x) => { const [y, z, t] = fk(a), r = [(z - z0 - x) / len * 30, (y - y0) / len * wy, t * 8]; for (let i = 0; i < m; i++) r.push(a[i] / D2R * 0.012); for (let i = 1; i < m - 1; i++) r.push((a[i] - a[i - 1]) / D2R * 0.008); return r }
    for (let g = 0; g < this.n; g++) {
      const x = amp * (g / (this.n - 1) * 2 - 1), a = lsq((q) => res(q, x), new Array(m).fill(0), { cap: 0.3 })
      this.A.push(a)
    }
  }
  at(i, x) { const u = clamp((x / this.amp + 1) / 2, 0, 1) * (this.n - 1), k = Math.min(this.n - 2, Math.floor(u)); return lerp(this.A[k][i], this.A[k + 1][i], u - k) }
}

/* ---------- 兩隻腳 ---------- */
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V(), _h = V(), _k = V(), _n = V(), _u = V(), _x = V(), _t = V(), _up = V(0, 1, 0)
const _q1 = Qn(), _q2 = Qn(), _q3 = Qn(), _q4 = Qn(), _q5 = Qn(), _pq = Qn(), _rq = Qn(), _m = new THREE.Matrix4(), XAX = V(1, 0, 0)
const quatOf = (o, out) => { const e = o.matrixWorld.elements, s = 1 / Math.hypot(e[0], e[1], e[2]); _m.set(e[0] * s, e[4] * s, e[8] * s, 0, e[1] * s, e[5] * s, e[9] * s, 0, e[2] * s, e[6] * s, e[10] * s, 0, 0, 0, 0, 1); return out.setFromRotationMatrix(_m) }
const basisQ = (a, n, out) => { _c.crossVectors(a, n); _m.makeBasis(a, n, _c); return out.setFromRotationMatrix(_m) }
const HZ = 30, NP = 96   // 往前算幾格（3.2 秒）
// 小型鳥的腿骨搬過位置（tools/birdlab/toeskin.js raiseHock：關節搬到羽毛邊，露出來的那一節才會是直的）。身體多高、步子多大仍然照原來的髖和關節算，只有最後擺腿用新的
function plan0(th, hip, hock) { const v = th.userData.leg0; return v ? [th.parent.localToWorld(V(v[0], v[1], v[2])), th.parent.localToWorld(V(v[3], v[4], v[5]))] : [hip, hock] }
export class Gait {
  /* o：{ root, rig, name, k（模型縮放）, w（Walker）, cfg（GAIT 那一份）, ground(x,z)→高度（鳥群座標）, onLand(腳的位置), toes（{L,R}: 每根腳趾的骨頭鏈） } */
  constructor(o) {
    Object.assign(this, o)
    const { root, rig, k } = o, B = rig.bones, P = (n) => B[n].getWorldPosition(V())
    root.updateMatrixWorld(true)   // 一定要用 updateMatrixWorld：蒙皮網格的反綁定矩陣只有它會更新
    const G = footGeom(o.name, rig, k)
    this.feet = ['L', 'R'].map((sd, li) => {
      const th = B['thigh' + sd], sh = B['shin' + sd], ft = B['foot' + sd], hip = P('thigh' + sd), hock = P('shin' + sd), ank = P('foot' + sd)
      const by = {}; for (const n of Object.keys(B)) { const m = n.match(new RegExp('^toe' + sd + '(\\d+)([a-h])$')); if (m) (by[m[1]] ??= []).push(n) }   // 每根腳趾的骨頭，從根部到尖端
      const chains = Object.values(by).map((c) => c.sort()), mt = chains.length > 0
      // 小腿骨從腳跟關節直到腳趾根部當成一根直的（腳掌在腳趾根部轉）；沒有腳趾骨頭的模型就在腳踝轉
      const tb = V(); if (mt) { for (const c of chains) tb.add(P(c[0])); tb.multiplyScalar(1 / chains.length) } else tb.copy(ank)
      const d1 = hock.clone().sub(hip), d2 = tb.clone().sub(hock), L1 = d1.length(), L2 = d2.length(), [hipv, hv] = plan0(th, hip, hock), Lv = hv.distanceTo(hipv) + tb.distanceTo(hv)
      const ref = V(-1, 0, 0), fr = (d) => { const a = d.clone().normalize(), n = ref.clone().addScaledVector(a, -ref.dot(a)).normalize(); return basisQ(a, n, Qn()) }
      const c1 = fr(d1).invert().multiply(quatOf(th, Qn())), c2 = fr(d2).invert().multiply(quatOf(sh, Qn()))
      // 腿往外張多少（休息姿勢裡腳跟關節偏左右多少）；腿幾乎是直的就不算
      const u = tb.clone().sub(hip).normalize(), bd = d1.clone().addScaledVector(u, -d1.dot(u)), bl = bd.length()
      const splay = clamp(bd.x / Math.max(bl, 1e-6), -0.35, 0.35) * ss(bl / (L1 + L2), 0.01, 0.06)
      const g = G[sd], sole = g.sole * k, hj = tb.y - sole
      // 腳趾：每一節休息時的朝向、關節位置；每一節挑幾個最外面的點，腳掌翻起來時用來算會不會戳進地裡
      const toe = chains.map((ch) => {
        const front = P(ch.at(-1)).sub(tb).z > 0 || ch.length === 1 && P(ch[0]).sub(ank).z >= 0
        const J = ch.map((n, i) => {
          const b = B[n], p = P(n), pts = [], own = g.P.filter((q) => q[3] === n)
          for (const a of [-0.5, 0, 0.5, 1, 1.5, 2.1]) { let best = null, m = 1e9; for (const q of own) { const y = ry(q[1] * k - p.y, q[2] * k - p.z, a); if (y < m) { m = y; best = q } } if (best && !pts.includes(best)) pts.push(best) }
          return { b, q: quatOf(b, Qn()), qp: quatOf(i ? B[ch[i - 1]] : ft, Qn()), y: p.y - tb.y, z: p.z - tb.z, pts: pts.map((q) => [q[1] * k - p.y, q[2] * k - p.z]) }
        })
        const e = P(ch.at(-1)).sub(P(ch[0])), m = Math.hypot(e.x, e.z) || 1, fs = front ? 1 : -1   // 這根腳趾自己的橫軸（握拳時每根照自己的方向彎，不會歪著折）
        return { J, front, ax: V(fs * e.z / m, 0, -fs * e.x / m), dy: ch.length > 1 ? Math.atan2(fs * e.x, fs * e.z) : 0 }
      })
      const lowP = g.P.filter((q) => q[1] * k < sole + 0.25 * Math.max(hj, 1e-3) + 0.002).map((q) => q[2] * k - tb.z).sort((a, b) => a - b), pc = (x) => lowP.length ? lowP[Math.min(lowP.length - 1, Math.floor(x * lowP.length))] : 0.02 * Lv
      const L = L1 + L2, fw = pc(0.97), Nw = tb.x * 0.92, bias = clamp(tb.z - hipv.z, -0.10 * Lv, 0.12 * Lv)
      return { sd, li, th, sh, ft, mt, L1, L2, L, Lv, c1, c2, splay, hj, sole, toe, qf: ft.userData.rest.clone(), qft: quatOf(ft, Qn()), hip, hipv, tb, hz: hipv.z, Nx: Nw, bias, Lt: 0.62 * Math.max(fw, 0.02 * Lv), bk: Math.max(0, -pc(0.03)),
        // 現在的狀態：plant 踩在哪（腳趾根部的位置、朝向、地面法線）、ev 正在抬的這一步
        plant: { p: V(), yaw: 0, n: V(0, 1, 0), q: Qn(), f: V(), lat: V() }, ev: null, last: -9, landT: -9, pos: V(), t: 1, x: 0, cu: 0, air: false, qo: Qn() }
    })
    this.y0 = -(this.feet[0].sole + this.feet[1].sole) / 2   // root 要抬多高腳底才剛好在地面（以前用手調的 raise）
    this.L0 = (this.feet[0].Lv + this.feet[1].Lv) / 2
    this.T = 0; this.q = []; this.px = new Float32Array(NP); this.pz = new Float32Array(NP); this.ph = new Float32Array(NP); this.pv = new Float32Array(NP); this.pq = new Float32Array(NP); this.pg = new Float32Array(NP); this.np = 0; this.pT = 0
    this.ready = false; this.next = 0; this.qt = 0; this.bout = false; this.sig = ''; this.af = 0; this.phs = 0; this.side = 0; this.hb = 0; this.drop = 0; this.dv = 0; this.nod = 0; this.lead = 0; this.lk = { a: 0, t: rand(0.5, 1.5), on: 0 }; this.still = 0
    // 頭一步一點
    this.neck = null
    if (o.cfg.bob > 0 && o.neck?.length > 1) { const pts = o.neck.map((n) => { const p = P(n); return [p.y, p.z] }); this.neck = new Neck(pts, 0.5 * o.cfg.bob * this.stepLen(o.cfg.V, 0.88)) }
  }
  get s() { return this.root.scale.x }
  get L() { return this.L0 * this.root.scale.x }
  // 一步多長（公尺）：照速度和腿長；跑起來步子變大
  stepLen(v, r = 1) { const L = this.L, fr = v / Math.sqrt(G9 * L); return Math.min(this.cfg.k * L * Math.pow(clamp(fr, 0.06, 1.4), 0.6) * clamp(r, 0.8, 1), 0.62 * L / this.duty(fr)) }
  duty(fr) { return Math.min(this.cfg.dut, clamp(0.70 - 0.42 * Math.max(0, fr - 0.18), 0.44, 0.72)) }
  gnd(x, z) { return this.ground ? this.ground(x, z) : 0 }
  // 踩在 (x,z)、朝 yaw：腳趾根部的位置和腳掌的朝向（跟著坡度斜）
  setPlant(F, o, x, z, yaw) {
    const e = Math.max(0.02, 0.14 * this.L), y = this.gnd(x, z)
    if (this.ground) o.n.set(this.gnd(x - e, z) - this.gnd(x + e, z), 2 * e, this.gnd(x, z - e) - this.gnd(x, z + e)).normalize(); else o.n.set(0, 1, 0)
    if (o.n.y < 0.62) o.n.lerp(_up, 0.5).normalize()   // 太陡（岩石邊緣）：腳掌不要整個立起來
    o.yaw = yaw; o.q.setFromUnitVectors(_up, o.n).multiply(_q5.setFromAxisAngle(_up, yaw))
    o.f.set(Math.sin(yaw), 0, Math.cos(yaw)).addScaledVector(o.n, -o.f.dot(o.n)).normalize(); o.lat.crossVectors(o.n, o.f)
    o.p.set(x, y, z).addScaledVector(o.n, F.hj * this.s); return o
  }
  // 身體在 (x,z)、朝 yaw 時，這隻腳平常站的位置；vh＝走多快（無單位），走得快落點往後一點
  home(F, x, z, yaw, vh, out) {
    const s = this.s, a = F.Nx * s, b = (F.hz + F.bias * (1 - 1.4 * clamp((vh - 0.3) / 0.45, 0, 1))) * s + this.cfg.fwd * this.L * clamp(vh / 0.12, 0, 1), c = Math.cos(yaw), n = Math.sin(yaw)
    out.x = x + c * a + n * b; out.z = z - n * a + c * b; return out
  }
  reset() {   // 兩腳直接踩到身體底下（剛放進場景、縮放改了、從別的地方搬過來）
    const w = this.w; this.q.length = 0; this.bout = false; this.ready = true; this.sc = this.s; this.lx = w.p.x; this.lz = w.p.y; this.lh = w.h; this.drop = 0; this.dv = 0; this.np = 0; this.still = 1
    for (const F of this.feet) { const o = this.home(F, w.p.x, w.p.y, w.h, 0, _a); this.setPlant(F, F.plant, o.x, o.z, w.h); F.ev = null; F.t = 1; F.air = false; F.x = F.cu = 0; F.last = F.landT = this.T - 9; F.pos.copy(F.plant.p); F.qo.copy(F.plant.q) }
  }
  // 身體接下來 3.2 秒會怎麼走
  look(q0) {
    const w = this.w, S = SIM; S.p.x = w.p.x; S.p.y = w.p.y; S.h = w.h; S.goal = w.goal; S.want = w.want; S.speed = w.speed; S.turn = w.turn; S.v = w.v; S.om = w.om; S.fast = w.fast; S.legL = w.legL; S.piv = w.piv; S.cont = 0
    let n = 0, q = 0, h0 = w.h, vm = 0, vn = 0; const l = q0, tk = l / (32 * D2R), X = this.ext, B = this.beat, G = this.gate ??= new Float32Array(NP)
    if (B) { let mv = B.mv, pz = B.pz; for (let i = 0; i < NP; i++) { G[i] = mv; pz -= 1 / HZ; if (pz < -B.pl) pz = 2; mv += ((pz < 0 ? 0 : 1) - mv) * (1 - Math.exp(-14 / HZ)) } }   // 山鷸走走停停：之後每一刻走多快（0＝腳不動、身體照樣搖）
    this.px[0] = w.p.x; this.pz[0] = w.p.y; this.ph[0] = w.h; this.pv[0] = w.v; this.pq[0] = 0; this.pT = this.T
    for (n = 1; n < NP; n++) {
      let st; if (X) { const f = Math.exp(-n / (0.55 * HZ)) / HZ; S.p.x += X.x * f; S.p.y += X.z * f; st = X.v * f; if (st < 0.01 / HZ) S.v = 0; else S.v = 1 } else st = lawStep(S, B ? G[n] / HZ : 1 / HZ)
      const dh = S.h - h0; h0 = S.h; q += Math.sqrt(st * st + dh * dh * tk * tk)
      this.px[n] = S.p.x; this.pz[n] = S.p.y; this.ph[n] = S.h; this.pv[n] = st * HZ; this.pq[n] = q; if (n < 45 && st > 0) { vm += st * HZ; vn++ }
      if (S.goal == null && S.want == null && !(S.v > 1e-3)) { n++; break }
    }
    this.np = n; this.more = S.goal ? Math.hypot(S.goal.x - S.p.x, S.goal.y - S.p.y) : 0
    this.vm = vn ? vm / vn : 0
    if (this.ground) for (let i = 0; i < n; i += 3) this.pg[i] = this.gnd(this.px[i], this.pz[i])
    return q
  }
  at(t, out) {   // 那個時間身體在哪
    const u = clamp((t - this.pT) * HZ, 0, this.np - 1), i = Math.min(Math.floor(u), Math.max(0, this.np - 2)), f = u - i, j = Math.min(i + 1, this.np - 1)
    out.x = lerp(this.px[i], this.px[j], f); out.z = lerp(this.pz[i], this.pz[j], f); out.h = lerp(this.ph[i], this.ph[j], f); out.v = lerp(this.pv[i], this.pv[j], f); return out
  }
  when(q) {   // 走到第 q（步伐距離）時是什麼時間；超出算好的範圍就照最後的速度估
    const P = this.pq, n = this.np
    if (q <= 0) return this.pT
    if (q >= P[n - 1]) { const v = n > 4 ? (P[n - 1] - P[n - 4]) / 3 * HZ : 0; return this.pT + (n - 1) / HZ + (v > 1e-4 ? (q - P[n - 1]) / v : 0) }
    let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (P[m] < q) a = m; else b = m }
    return this.pT + (a + (q - P[a]) / Math.max(1e-7, P[b] - P[a])) / HZ
  }
  // 排接下來 4 步
  plan() {
    const w = this.w, L = this.L, lg = Math.sqrt(G9 * L), T = this.T, sp = Math.max(this.ext ? this.ext.v : w.speed, 0.02)
    let l = this.l ?? this.stepLen(sp); this.look(l); l = this.l = this.stepLen(Math.max(sp * 0.5, Math.min(sp, Math.max(this.vm, w.v))), this.vm / sp)
    const S = this.pq[this.np - 1] + this.more, fr = sp / lg, dut = this.duty(fr), mn = 5.2 / 30 * Math.sqrt(L / 0.14) * (fr > 0.5 ? 0.6 : 1), Q = this.q; Q.length = 0
    if (this.bout && !this.began) this.bout = false   // 這一趟還沒抬過腳就改了目的地：重新起步
    const act = this.feet.filter((F) => F.ev).sort((a, b) => a.ev.c - b.ev.c)
    let foot = this.next, b0, e, m, tp
    if (!this.bout) {
      if (S < 0.22 * l) return
      m = Math.max(Math.round(S / l), S > 0.5 * l ? 2 : 1)
      // 哪隻腳先：往哪邊移、往哪邊轉，那邊的腳先動；直直往前就落在後面的那隻先
      const a = this.at(T + 0.33, AT1), dx = a.x - w.p.x, dz = a.z - w.p.y, sh = Math.sin(w.h), ch = Math.cos(w.h), side = dx * ch - dz * sh, dl = Math.hypot(dx, dz), dy = a.h - w.h
      if (Math.abs(side) > 0.5 * dl + 1e-6 && dl > 0.01) foot = side > 0 ? 0 : 1
      else if (dl < 0.3 * l && Math.abs(dy) > 0.1) foot = dy > 0 ? 0 : 1
      else { const z = this.feet.map((F) => (F.plant.p.x - w.p.x) * sh + (F.plant.p.z - w.p.y) * ch - F.tb.z * this.s); foot = Math.abs(z[0] - z[1]) > 0.02 * L ? (z[0] < z[1] ? 0 : 1) : (Math.random() < 0.5 ? 0 : 1) }
      this.bout = true
      if (m === 1) { b0 = 0; e = 0.5 * S } else { e = (S - 0.16 * l) / (m - 1); b0 = 0.08 * l - e }
      tp = -9; this.began = false
    } else {
      if (act.length) { const c = act.at(-1).ev.c; b0 = c >= T ? this.pq[Math.min(this.np - 1, Math.round((c - T) * HZ))] : this.qc - this.qt; tp = c; foot = 1 - act.at(-1).li } else { b0 = this.qc - this.qt; tp = this.tc }
      const R = S - 0.08 * l - b0; m = Math.round(R / l); if (m <= 0) m = R > 0.3 * l ? 1 : 0
      if (!m) { if (!act.length && S < 1e-4) this.bout = false; return }
      e = Math.max(R / m, 0.35 * l)
    }
    // 每一步的正中間在什麼時候。剛起步來不及時整串往後挪一點、慢慢追上，不要把第一步縮成一瞬間
    const n = Math.min(m, 6), N0 = [], X = [], sm = this.cfg.swmax, dm = Math.max(0.107, 0.15 * Math.sqrt(L / 0.35)), rm = 0.13 * Math.sqrt(L / 0.35)
    for (let j = 1; j <= n; j++) N0.push(this.when(b0 + j * e))
    const gap = n > 2 ? N0[2] - N0[1] : n > 1 ? N0[1] - N0[0] : 0.5
    for (let j = 0; j < n; j++) {
      let x = Math.max(N0[j], tp + Math.max(mn, j ? 0.75 * (N0[j] - N0[j - 1]) : 0))
      if (!j && !act.length && !this.began) { const d = clamp((1 - dut) * 2 * gap, dm, sm); x = Math.max(x, T + Math.min(0.5 * d, rm) + d / 2) }
      X.push(x); tp = x
    }
    for (let j = 0; j < Math.min(4, n); j++) {
      const F = this.feet[(foot + j) & 1], c = X[j], prv = j >= 2 ? X[j - 2] : F.ev ? F.ev.c : this.began && T - F.last < 3 ? F.last : -99, nx = j + 2 < n ? X[j + 2] : 1e9, per = Math.min(c - prv, nx - c)
      let d = per < 1.6 * Math.sqrt(L / 0.14) + 0.27 ? (1 - dut) * per : n > 1 ? (1 - dut) * 2 * gap * 1.1 : 9; d = clamp(d, dm, sm)
      const nb = Math.min(j ? c - X[j - 1] : 9, j + 1 < n ? X[j + 1] - c : 9); if (dut >= 0.5) d = Math.min(d, Math.max(0.107, 0.86 * nb))
      let lo = c - d / 2, hi = c + d / 2
      const pe = j ? Q[j - 1] : act.length ? act.at(-1).ev : null; if (dut >= 0.5 && pe && lo < pe.hi + 0.012) lo = pe.hi + 0.012
      const pl = j >= 2 ? Q[j - 2].hi : F.ev ? F.ev.hi : F.landT, stn = Math.max(0, lo - pl); let ro = Math.min(0.30 * stn, 0.55 * d)
      if (lo - ro < T) { const r2 = Math.min(ro, rm); lo = Math.max(lo, T + r2); ro = Math.max(0.02, lo - T) }
      hi = Math.max(hi, lo + Math.max(0.107, 0.85 * d))
      Q.push({ li: F.li, F, c, lo, hi, ro, nl: nx < 1e8 ? nx - d / 2 : 1e9, nq: b0 + (j + 1) * e })
    }
    // 上一次還在抬的腳：下一次什麼時候再抬（算落點用）
    for (const F of act) { const q = Q.find((x) => x.F === F); F.ev.nl = q ? q.lo : 1e9; this.aim(F, F.ev) }
    this.next = foot
  }
  // 這一步要踩在哪：身體在「踩地那段時間的正中間」會在的地方
  aim(F, E) {
    const end = this.pT + (this.np - 1) / HZ, tm = E.nl > 1e8 ? (this.more > 0 ? E.hi + 0.3 : 1e9) : (E.hi + E.nl) / 2, a = this.at(Math.min(tm, end), AT1), lg = Math.sqrt(G9 * this.L)
    if (tm > end && this.more > 0) { const x = Math.min(tm - end, 1) * a.v; a.x += Math.sin(a.h) * x; a.z += Math.cos(a.h) * x }
    const o = this.home(F, a.x, a.z, a.h, tm > 1e8 ? 0 : a.v / lg, _a); this.setPlant(F, E.to ??= { p: V(), yaw: 0, n: V(0, 1, 0), q: Qn(), f: V(), lat: V() }, o.x, o.z, a.h)
  }
  begin(E) {   // 開始這一步（腳跟先離地）
    const F = E.F; F.ev = E; this.aim(F, E); E.cur = V().copy(E.to.p); E.cq = E.to.q.clone(); E.cl = E.to.lat.clone(); const p0 = F.plant.p, ds = Math.hypot(E.to.p.x - p0.x, E.to.p.z - p0.z), d = E.hi - E.lo, kk = clamp(ds / (0.75 * this.L), 0.22, 1) * this.cfg.fp
    E.kk = kk; E.d = d; E.h = this.cfg.lift * this.L * (0.45 + 0.55 * kk) * (E.F.Lv / this.L0)
    const a = E.lo - E.ro - 1e-3; E.K = pchip([a, E.lo, E.lo + 0.30 * d, E.lo + 0.70 * d, E.lo + 0.90 * d, E.hi], [0, 24, 52, 8, -9, 0].map((x) => x * D2R * kk)); E.C = pchip([a, E.lo, E.lo + 0.38 * d, E.lo + 0.80 * d, E.hi], [0, -18, 40, 4, 0].map((x) => x * D2R * kk))
    const th0 = 24 * D2R * kk, Lt = F.Lt * this.s; E.th0 = th0; E.w0 = V().copy(p0).addScaledVector(F.plant.f, Lt * (1 - Math.cos(th0))).addScaledVector(F.plant.n, Lt * Math.sin(th0))
    this.next = 1 - F.li; if (this.bout) this.began = true
  }
  // 腳掌翻 x、腳趾捲 c 時，最低的那一點在腳趾根部下面多少
  depth(F, x, c) {
    let m = 0
    for (const { J, front } of F.toe) {
      const f = front ? 1 : -0.6; let A = x + (c < 0 ? 0 : c * (front ? 0.35 : 0.2) * f), y = J[0].y, z = J[0].z
      for (let i = 0; i < J.length; i++) {
        if (i) { const dy = J[i].y - J[i - 1].y, dz = J[i].z - J[i - 1].z; y += ry(dy, dz, A); z += rz(dy, dz, A); A += c * f }
        const s = Math.sin(A), co = Math.cos(A); for (const p of J[i].pts) { const q = y + p[0] * co - p[1] * s; if (q < m) m = q }
      }
    }
    return F.toe.length ? -m : F.hj + F.Lt * Math.max(0, Math.sin(x)) + F.bk * Math.max(0, Math.sin(-x))
  }
  /* 每格第一步：走多遠了、該抬哪隻腳。hold＝這格不准抬新的腳（表演時） */
  tick(dt, hold = false) {
    const w = this.w, L = this.L; w.legL = L; w.piv = (this.feet[0].hz + this.feet[1].hz) / 2 * this.s
    if (!this.ready || this.sc !== this.s || Math.hypot(w.p.x - this.lx, w.p.y - this.lz) > Math.max(0.35 * L, 3 * w.speed * dt + 0.03) || Math.abs(wrap(w.h - this.lh)) > 1.2) this.reset()
    this.T += dt; const T = this.T, l = this.l ?? this.stepLen(w.speed), dp = Math.hypot(w.p.x - this.lx, w.p.y - this.lz), dh = Math.abs(wrap(w.h - this.lh)), ox = this.lx, oz = this.lz; this.lx = w.p.x; this.lz = w.p.y; this.lh = w.h
    this.qt += Math.hypot(dp, dh * l / (32 * D2R))
    // 不是自己走的位移（w.b…＝這格自己走之前的位置、w.q…＝走完的位置，birds.js 的 w.update 記的）
    if (dt > 0 && w.bx != null) { const k = 1 - Math.exp(-12 * dt), X = this.xv ??= { x: 0, z: 0, v: 0 }; X.x += ((w.bx - ox + w.p.x - w.qx) / dt - X.x) * k; X.z += ((w.bz - oz + w.p.y - w.qz) / dt - X.z) * k; X.v = Math.hypot(X.x, X.z); this.ext = X.v > 0.05 && !(w.v > 0.02) ? X : null }
    const X = this.ext, go = X || w.v > 1e-3 || w.goal || w.want != null, sig = go ? (w.goal ? w.goal.x * 7 + w.goal.y * 13 : 0) + (w.want ?? 0) + w.speed * 17 + w.turn * 3 : 0
    for (const F of this.feet) if (F.ev && T >= F.ev.hi) { const E = F.ev; const t = F.plant; F.plant = E.to; E.to = null; if (E.cur) { F.plant.p.x = E.cur.x; F.plant.p.z = E.cur.z; if (!E.fix) this.setPlant(F, F.plant, E.cur.x - F.plant.n.x * F.hj * this.s, E.cur.z - F.plant.n.z * F.hj * this.s, F.plant.yaw) } F.ev = null; F.last = E.c; F.landT = T; F.t = 1; F.spare = t; this.onLand?.(F.plant.p, F); this.dirty = true }
    let c = null; for (const F of this.feet) if (F.ev && F.ev.c <= T && !F.ev.passed) { F.ev.passed = true; this.qc = this.qt; this.tc = F.ev.c }
    if (this.beat) this.byBeat(T, l, go, hold, sig)
    else if (sig !== this.sig || this.dirty || (go && T - this.pT > (X ? 0.12 : 0.4))) { if (go || this.bout) { this.sig = sig; this.dirty = false; this.plan() } else { this.sig = sig; this.dirty = false; this.q.length = 0 } }
    if (hold) this.q.length = 0
    while (this.q.length && T >= this.q[0].lo - this.q[0].ro) { const E = this.q[0]; if (E.F.ev) { if (T < E.F.ev.hi) break } this.q.shift(); if (T > E.hi - 0.05) continue; this.begin(E); this.dirty = true }
    // 站著不動、但腳跟身體差太多（被擠了一下、轉了一點點沒跨步）→ 補一步站正
    this.still = go || this.feet.some((F) => F.ev) ? 0 : this.still + dt
    if (this.still > 0.35 && !hold) { let b = null, bd = 0.13 * L; for (const F of this.feet) { const o = this.home(F, w.p.x, w.p.y, w.h, 0, _a), d = Math.hypot(o.x - F.plant.p.x, o.z - F.plant.p.z) + 0.25 * L * Math.max(0, Math.abs(wrap(w.h - F.plant.yaw)) - 0.35); if (d > bd) { bd = d; b = F } } if (b) { const d = Math.min(this.cfg.swmax, 0.4 * Math.sqrt(L / 0.2)), ro = 0.3 * d; this.look(l); this.begin({ li: b.li, F: b, c: T + ro + d / 2, lo: T + ro, hi: T + ro + d, ro, nl: 1e9 }); this.still = 0 } }
    // 上半身要用的：走路的程度、走到一步的哪裡、頭往前還往後
    const act = this.feet.filter((F) => F.ev), E = act.length ? act.reduce((a, b) => a.ev.c < b.ev.c ? a : b).ev : null, up = this.q[0]
    this.af = damp(this.af, clamp((X ? X.v : w.v) / Math.max(this.cfg.V, 1e-3), 0, 1.15), 8, dt)
    c = E && E.c > T ? E.c : up ? up.c : null
    if (c != null && c > T) { const f = Math.floor(this.phs), rem = 1 - (this.phs - f); this.phs += Math.min(dt / Math.max(dt, c - T) * rem, 8 * dt); if (E && E.c > T) this.sg = E.li ? 1 : -1; else if (up) this.sg = up.li ? 1 : -1 } else if (go) this.phs += dt * w.v / l
    const fph = this.phs - Math.floor(this.phs)
    this.side = damp(this.side, -(this.sg ?? 1) * Math.cos(Math.PI * fph), 14, dt); this.hb = Math.cos(2 * Math.PI * fph)
    if (this.beat) { this.side = damp(this.side, -Math.cos(2 * Math.PI * (this.beat.ph - 0.15)), 14, dt); this.hb = 0 }
    if (this.neck) { const h = this.cfg.hold, u = fph, q = u < h ? 0.5 - u / h : -0.5 + ss((u - h) / (1 - h)); this.nod = damp(this.nod, q * Math.min(1, this.af) * 2 * this.neck.amp, 24, dt) }
    // 轉彎時頭先轉過去；走路時偶爾看旁邊
    const a = go && this.np > 1 ? this.at(T + this.cfg.lead, AT1).h - w.h : 0, K = this.lk; K.t -= dt
    if (K.t <= 0) { if (K.on) { K.on = 0; K.a = 0; K.t = rand(0.7, 2.3) } else { K.on = 1; K.a = rand(8, 24) * (Math.random() < 0.5 ? -1 : 1) * D2R * (this.cfg.look ?? 1); K.t = rand(0.7, 2) } }
    this.lead = damp(this.lead, clamp(a * 0.55 + (go ? K.a : 0), -0.73, 0.73), 7, dt)
  }
  // 照外面給的節拍踏步（山鷸，一搖一步）：beat = { ph 第幾個循環（左腳在整數、右腳在半格離地）, rf 一秒幾個循環, d 抬著幾秒 }
  byBeat(T, l, go, hold, sig) {
    const B = this.beat, ro = 0.3 * B.d; this.q.length = 0; this.dirty = false; this.bout = false
    if (sig !== this.sig || go && T - this.pT > 0.4) { this.sig = sig; this.look(l) }
    this.feet.forEach((F, i) => {
      const n = Math.floor(B.ph + B.rf * ro + i * 0.5); F.bn ??= n; if (n === F.bn) return
      F.bn = n; if (!go || hold || F.ev) return
      this.look(l); let k = 0, p = 0; while (k < NP && p < 1) p += B.r0 * this.gate[k++] / HZ   // 這隻腳下一次要抬是什麼時候
      this.begin({ li: i, F, c: T + ro + B.d / 2, lo: T + ro, hi: T + ro + B.d, ro, nl: T + k / HZ })
    })
  }
  /* 每格最後：上半身擺好、root 放好之後，算身體要放低多少、兩隻腳怎麼彎。
     o：{ hang 兩腳垂著（跳起來、降落前）：往下多少, off: {L,R:V} 抬著腳的位移, tilt: {L,R} 腳掌往上翻, grip: {L,R} 腳趾抓, busy 表演中 } */
  pose(dt, o = {}) {
    const root = this.root, s = this.s, L = this.L, T = this.T, w = this.w, pm = root.parent?.matrixWorld.elements
    this.rp = pm && Math.abs(pm[0] - 1) + Math.abs(pm[1]) + Math.abs(pm[2]) > 1e-5 ? quatOf(root.parent, _rq) : null   // 鳥群本身有轉過（目前沒有）：換回鳥群座標
    const yaw = root.rotation.y, sh = Math.sin(yaw), ch = Math.cos(yaw)
    for (const F of this.feet) { F.H ??= V(); const e = F.th.matrixWorld.elements; F.H.set(e[12], e[13], e[14]); if (pm) { F.H.x -= pm[12]; F.H.y -= pm[13]; F.H.z -= pm[14]; if (this.rp) F.H.applyQuaternion(_q5.copy(this.rp).invert()) } }
    if (o.hang != null) {   // 兩腳離地：垂在身體底下
      for (const F of this.feet) { const h = this.home(F, root.position.x, root.position.z, yaw, 0, _a); F.pos.set(h.x, root.position.y + (F.tb.y * s) - o.hang, h.z); F.qo.setFromAxisAngle(_up, yaw); F.x = 0; F.cu = 0; F.ev = null; F.t = 1; F.air = true; this.ik(F, yaw, F.pos, F.qo, o.grip?.[F.sd] ?? 0.25) }
      this.q.length = 0; this.bout = false; this.hung = true; this.drop = 0; this.dv = 0; root.updateMatrixWorld(true); return
    }
    if (this.hung) { this.hung = false; this.reset() }
    const sk = Math.max(0, -(o.jy ?? 0) - 0.45 * L); if (sk) for (const F of this.feet) F.H.y += sk   // 身體往下沉得比腿能蹲的還多（穴鴞鑽進地洞、河烏潛到水底）：腳跟著下去，不要留在原來的地面上
    for (const F of this.feet) this.track(F, T, dt)
    // 身體放低多少：踩著的腳（現在和接下來一小段時間）都要搆得到
    let need = 0; const mv = clamp(w.v / 0.06, 0, 1) || (this.feet.some((F) => F.ev) ? 0.5 : 0), lim = lerp(0.9985, this.cfg.lim, mv), la = 0.36 * Math.sqrt(L / 0.35), N = this.np > 1 && (w.v > 1e-3 || this.q.length) ? 5 : 0, y0 = root.position.y
    const RK = this.beat?.amp ? [this.beat.amp - this.beat.z, -this.beat.amp - this.beat.z] : ZERO   // 身體自己還會前後搖（山鷸）：搖到最前、最後都要搆得到
    for (const F of this.feet) {
      const hx = F.H.x - root.position.x, hz = F.H.z - root.position.z, a = hx * ch - hz * sh, b = hx * sh + hz * ch, hy = F.H.y, R2 = (lim * F.L * s) ** 2
      if (!F.air && !o.off?.[F.sd]) for (const e of RK) { const x = F.pos.x - F.H.x - sh * e, z = F.pos.z - F.H.z - ch * e; need = Math.max(need, hy - F.pos.y - Math.sqrt(Math.max(R2 - x * x - z * z, (0.25 * F.L * s) ** 2))) }
      for (let i = 1; i <= N; i++) {
        const t = T + la * i / N, E = F.ev; let P = F.plant
        if (E) { if (t < E.hi) { if (t >= E.lo) continue } else { if (t > E.nl) continue; P = E.to } } else { const n = this.q.find((q) => q.F === F); if (n && t > n.lo) continue }
        const A = this.at(t, AT2), c = Math.cos(A.h), n = Math.sin(A.h), gi = Math.min(this.np - 1, Math.round((t - this.pT) * HZ / 3) * 3), dg = this.ground ? this.pg[Math.max(0, gi - gi % 3)] - this.gy : 0
        const rl = E && t < E.lo && t > E.lo - E.ro ? F.Lt * s * Math.sin(E.K(t)) : 0
        for (const e of RK) { const x = P.p.x - (A.x + c * a + n * (b + e)), z = P.p.z - (A.z - n * a + c * (b + e)), q = hy + dg - (P.p.y + rl) - Math.sqrt(Math.max(R2 - x * x - z * z, (0.25 * F.L * s) ** 2)); if (q > need) need = q }
      }
    }
    need = Math.min(need, this.cfg.dmax * L * (o.busy ? 1.6 : 1))
    { const k = 13 / Math.pow(L / 0.35, 0.25), x = this.drop - need, e = Math.exp(-k * dt), v = (this.dv + k * x) * dt; this.dv = (this.dv - k * v) * e; this.drop = need + (x + v) * e }   // 臨界阻尼：平順地放低、升回來
    let dr = Math.max(0, this.drop)
    // 還是搆不到的（急轉、急停、坡很陡）：踩著的腳跟自動抬起來，再不夠身體直接放低
    for (const F of this.feet) {
      if (F.air || o.off?.[F.sd]) continue
      const R = 0.9992 * F.L * s, f = () => { const x = F.pos.x - F.H.x, y = F.pos.y - F.H.y + dr, z = F.pos.z - F.H.z; return Math.sqrt(x * x + y * y + z * z) }
      if (f() <= R) continue
      if (T - F.landT > 0.05 || F.ev) { const Lt = F.Lt * s, P = F.plant; let lo = F.x, hi = 0.75; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; F.pos.copy(P.p).addScaledVector(P.f, Lt * (1 - Math.cos(m))).addScaledVector(P.n, Lt * Math.sin(m)); if (f() > R) lo = m; else hi = m } F.x = hi; F.cu = -0.75 * hi; F.qo.setFromAxisAngle(P.lat, hi).multiply(P.q) }
      const x = F.pos.x - F.H.x, z = F.pos.z - F.H.z, q = F.H.y - dr - F.pos.y, m = q - Math.sqrt(Math.max(R * R - x * x - z * z, 0)); if (m > 0 && m < 0.5 * L) dr += m
    }
    if (dr) { root.position.y -= dr; for (const F of this.feet) F.H.y -= dr }
    for (const F of this.feet) {
      const of = o.off?.[F.sd]; if (of) { F.pos.add(of) }
      if (F.air && this.cfg.mind) { const x = F.pos.x - F.H.x, z = F.pos.z - F.H.z, r = this.cfg.mind * F.L * s, y = F.H.y - F.pos.y; if (x * x + y * y + z * z < r * r) F.pos.y = Math.max(Math.min(F.pos.y, F.H.y - Math.sqrt(Math.max(0, r * r - x * x - z * z))), this.gnd(F.pos.x, F.pos.z) + this.depth(F, F.x, F.cu) * s) }
      if (o.tilt?.[F.sd]) { _x.set(ch, 0, -sh); F.qo.premultiply(_q5.setFromAxisAngle(_x, -o.tilt[F.sd])) }
      if (o.roll?.[F.sd]) { _x.set(sh, 0, ch); F.qo.premultiply(_q5.setFromAxisAngle(_x, (F.li ? 1 : -1) * o.roll[F.sd])) }   // 腳掌側過來，腳心朝身體中間（紫水雞抓草）
      if (sk) { F.pos.y -= sk; F.H.y -= sk }
      this.ik(F, yaw, F.pos, F.qo, (o.grip?.[F.sd] ?? 0) + F.cu, null, o.fist?.[F.sd] ?? 0)
    }
    root.updateMatrixWorld(true)
  }
  // 這一刻腳在哪、腳掌翻多少
  track(F, T, dt) {
    const E = F.ev, P = F.plant, s = this.s
    if (!E) { F.pos.copy(P.p); F.qo.copy(P.q); F.x = F.cu = 0; F.air = false; F.t = 1; return }
    const x = F.x = E.K(T), Lt = F.Lt * s; F.cu = E.C(T); let clr = 0
    if (T < E.lo) {   // 腳跟離地、腳尖還踩著
      F.air = false; F.t = 1; F.pos.copy(P.p).addScaledVector(P.f, Lt * (1 - Math.cos(x))).addScaledVector(P.n, Lt * Math.sin(Math.max(0, x))); F.qo.setFromAxisAngle(P.lat, x).multiply(P.q)
    } else {
      F.air = true; const u = clamp((T - E.lo) / E.d, 0, 1); F.t = Math.max(1e-3, Math.min(0.999, u))
      if (u < 0.75) { const k = 1 - Math.exp(-14 * dt); E.cur.lerp(E.to.p, k); E.cq.slerp(E.to.q, k); E.cl.lerp(E.to.lat, k).normalize() }   // 落點隨時照最新的路線修正，快踩到時就不改了
      else if (!E.fix) { E.fix = true; const O = E.to; this.setPlant(F, O, E.cur.x - O.n.x * F.hj * s, E.cur.z - O.n.z * F.hj * s, O.yaw); E.fy = O.p.y - E.cur.y; E.fu = u; E.cq.copy(O.q); E.cl.copy(O.lat) }
      else if (E.fy) { E.cur.y = E.to.p.y - E.fy * (1 - ss(u, E.fu, 0.97)) }
      let sx = u - Math.sin(2 * Math.PI * u) / (2 * Math.PI); sx = 0.5 * sx + 0.5 * u * u * (3 - 2 * u)
      const up = E.h * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, this.cfg.peak))), 1.15); clr = 0.7 * up
      const hh = up + Lt * (Math.sin(Math.max(x, 0)) - Math.sin(E.th0) * (1 - sx)) + F.bk * s * Math.sin(Math.max(-x, 0))
      F.pos.lerpVectors(E.w0, E.cur, sx); F.pos.y += hh
      F.qo.slerpQuaternions(P.q, E.cq, sx); _x.copy(P.lat).multiplyScalar(1 - sx).addScaledVector(E.cl, sx).normalize(); F.qo.premultiply(_q5.setFromAxisAngle(_x, x))
    }
    const y = this.gnd(F.pos.x, F.pos.z) + this.depth(F, x, F.cu) * s + clr; if (T >= E.lo ? F.pos.y < y : F.pos.y < y && this.ground == null) F.pos.y = y
  }
  // 兩節腿：腳跟關節往後彎；P＝腳趾根部、qo＝腳掌朝向（鳥群座標）
  ik(F, yaw, P, qo, cu, tip = null, fist = 0) {
    const s = this.s, H = F.H, l1 = F.L1 * s, l2 = F.L2 * s; _d.subVectors(P, H); const D = _d.length(), u = _u.copy(_d).multiplyScalar(1 / Math.max(D, 1e-6)), Dc = clamp(D, Math.abs(l1 - l2) * 1.02 + 1e-6, 0.9995 * (l1 + l2))
    const sp = F.splay, bk = _b.set(-Math.sin(yaw) + Math.cos(yaw) * sp, 0, -Math.cos(yaw) - Math.sin(yaw) * sp); bk.addScaledVector(u, -bk.dot(u)).normalize()
    const x = (l1 * l1 - l2 * l2 + Dc * Dc) / (2 * Dc), y = Math.sqrt(Math.max(l1 * l1 - x * x, 0))
    _k.copy(u).multiplyScalar(x).addScaledVector(bk, y)   // 腳跟關節（從髖算）
    const a1 = _e.copy(_k).normalize(), a2 = _f.copy(u).multiplyScalar(Dc).sub(_k).normalize(); _n.crossVectors(bk, u).normalize()
    const Q1 = basisQ(a1, _n, _q1).multiply(F.c1), Q2 = basisQ(a2, _n, _q2).multiply(F.c2)
    quatOf(F.th.parent, _pq).invert(); if (this.rp) _pq.multiply(this.rp); F.th.quaternion.copy(_pq.multiply(Q1))
    F.sh.quaternion.copy(_q3.copy(Q1).invert().multiply(Q2))
    F.ang = Math.acos(clamp(a1.dot(a2), -1, 1)); F.miss = D - Dc
    if (!F.mt) { F.ft.quaternion.copy(_q3.copy(Q2).invert().multiply(_q4.copy(qo).multiply(F.qft))); return }
    F.ft.quaternion.copy(F.qf); const Qf = _q4.copy(Q2).multiply(F.qf).invert()
    for (const { J, front, ax, dy } of F.toe) {
      const f = front ? 1 : -0.6; let A = cu < 0 ? 0 : cu * (front ? 0.35 : 0.2) * f, B = cu * f
      if (tip) { A = front ? 0 : -0.4 * tip[0]; B = front ? tip[1] - tip[0] : -0.35 * tip[1] - 0.6 * tip[0] }
      if (fist) {   // 握拳：趾根幾乎不動、後面每一節各彎八十度左右；後趾從另一邊包過來；旁邊兩根往中間靠
        J[0].b.quaternion.copy(Qf).multiply(qo).multiply(_q5.setFromAxisAngle(_up, -0.5 * dy * fist)).multiply(_q5.setFromAxisAngle(ax, lerp(A, front ? 0.07 : -1.5, fist))).multiply(J[0].q)
        for (let i = 1; i < J.length; i++) J[i].b.quaternion.copy(_q3.copy(J[i].qp).invert()).multiply(_q5.setFromAxisAngle(ax, lerp(B, front ? (i > 2 ? 1.08 : 1.42) : i > 1 ? -0.77 : -1.01, fist))).multiply(J[i].q)
        continue
      }
      J[0].b.quaternion.copy(Qf).multiply(qo).multiply(_q5.setFromAxisAngle(XAX, A)).multiply(J[0].q)
      for (let i = 1; i < J.length; i++) J[i].b.quaternion.copy(_q3.copy(J[i].qp).invert()).multiply(_q5.setFromAxisAngle(XAX, tip && i > 1 ? 0 : B)).multiply(J[i].q)
    }
  }
}
const ZERO = [0]
const SIM = { p: { x: 0, y: 0 }, h: 0, goal: null, want: null, speed: 0, turn: 0, v: 0, om: 0 }, AT1 = { x: 0, z: 0, h: 0, v: 0 }, AT2 = { x: 0, z: 0, h: 0, v: 0 }
function rand(a, b) { return a + Math.random() * (b - a) }

/* ================= 在地上用跳的鳥（UE 版 Tools/rest95/hop.py 的即時版） =================
   蹲低往前傾 → 兩腳蹬 → 空中縮腿、再往前伸 → 落地腿彎下去吸收 → 站直，轉頭看、低頭啄、撥落葉；一次跳幾下、多遠、停多久都不一樣。
   長度一律換成「腿長 7.1 公分＝1 份」來算，時間照根號縮放（小鳥動得比較快，重力是對的）。角度用度，抬頭為正 */
const HL = 0.071
// n 一次連跳 1、2、3…下的機率；d 一跳多遠；pn 啄幾下；lf 低頭時撥落葉的機率；up 挺起來看的機率；gap 停多久；fl 抽尾巴、翅膀的機率；air 騰空多久
const HST = {
  finch: { n: [0.40, 0.33, 0.18, 0.09], d: [0.17, 0.33], pn: [1, 4], lf: 0, up: 0.3, gap: [0.7, 1.9], fl: 0, air: 0.155 },
  robin: { n: [0.12, 0.26, 0.30, 0.20, 0.12], d: [0.20, 0.36], pn: [1, 2], lf: 0, up: 0.55, gap: [1.2, 3.0], fl: 0.35, air: 0.155 },
  thrush: { n: [0.18, 0.36, 0.28, 0.18], d: [0.19, 0.33], pn: [1, 3], lf: 0.4, up: 0.5, gap: [1.1, 2.6], fl: 0.1, air: 0.15 },
  babbler: { n: [0.28, 0.38, 0.24, 0.10], d: [0.17, 0.31], pn: [1, 3], lf: 0.55, up: 0.28, gap: [0.8, 2.0], fl: 0.15, air: 0.15 },
  dipper: { n: [0.50, 0.36, 0.14], d: [0.075, 0.165], pn: [1, 2], lf: 0, up: 0.25, gap: [0.7, 1.7], fl: 0, air: 0.15, dip: 0.6 },
  skulk: { n: [0.22, 0.34, 0.28, 0.16], d: [0.15, 0.26], pn: [1, 3], lf: 0.2, up: 0.15, gap: [0.6, 1.6], fl: 0.55, air: 0.15 },
}
const HWHO = { sparrow: 'finch', rosefinch: 'finch', bushrobin: 'robin', whitebrow: 'robin', shortwing: 'robin', pitta: 'thrush', islandthrush: 'thrush', thrush: 'thrush', yhornbill: 'thrush',
  hwamei: 'babbler', rustylt: 'babbler', whitethroat: 'babbler', laughingthrush: 'babbler', liocichla: 'babbler', babbler: 'babbler', scimitar: 'babbler', cupwing: 'skulk', bushwarbler: 'skulk', dipper: 'dipper', forktail: 'dipper', redstart: 'dipper' }
export const hopFor = (name) => { const s = isOpen(name.replace(/-rig$/, '')) && HWHO[name.replace(/-rig$/, '')]; return s ? { ...WK, bob: 0, ...HST[s], style: s, cv: /^(scimitar|babbler)-/.test(name) ? 0.55 : 0 } : null }

const mj = (u) => u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 - 15 * u + 6 * u * u)
const lin = (u, x, y) => { let i = 0; while (i < x.length - 2 && u > x[i + 1]) i++; return lerp(y[i], y[i + 1], clamp((u - x[i]) / (x[i + 1] - x[i]), 0, 1)) }
const pickN = (p) => { let r = Math.random() * p.reduce((a, b) => a + b, 0); for (let i = 0; i < p.length; i++) if ((r -= p[i]) < 0) return i + 1; return p.length }
const irand = (a, b) => a + Math.floor(Math.random() * (b - a + 1)), rsgn = () => Math.random() < 0.5 ? -1 : 1
class Mj {   // 一段一段轉過去、中間停住：[開始, 結束, 轉到多少]
  constructor(v = 0) { this.v = v; this.k = [] }
  get last() { return this.k.length ? this.k.at(-1)[2] : this.v }
  to(t, d, v) { this.k.push([t, t + d, v]) }
  at(t) { let v = this.v; for (const [a, e, x] of this.k) if (t > a) v += (x - v) * mj((t - a) / (e - a)); return v }
  trim(t) { for (let i = this.k.length - 1; i >= 0; i--) if (this.k[i][1] <= t) { this.v = this.k[i][2]; this.k.splice(0, i + 1); break } }
  cut(t) { this.k = this.k.filter((q) => q[0] <= t) }   // 後面排好的都不要了
}
class Hm {   // 位置＋速度的節點（騰空那一段剛好就是拋物線）
  constructor(n) { this.n = n; this.k = [] }
  set(t, v) { this.k = [{ t, v: [...v], d: new Array(this.n).fill(0) }]; return this }
  at(t, o, vel, acc) {
    const K = this.k, m = K.length
    if (m < 2 || t <= K[0].t || t >= K[m - 1].t) { const q = t <= K[0].t ? K[0] : K[m - 1]; for (let i = 0; i < this.n; i++) { o[i] = q.v[i]; if (vel) vel[i] = 0; if (acc) acc[i] = 0 } return o }
    let i = m - 2; while (i > 0 && t < K[i].t) i--
    const a = K[i], b = K[i + 1], h = b.t - a.t, u = (t - a.t) / h, u2 = u * u, u3 = u2 * u
    for (let q = 0; q < this.n; q++) {
      const p = a.v[q], e = b.v[q], c = a.d[q] * h, d = b.d[q] * h
      o[q] = (2 * u3 - 3 * u2 + 1) * p + (u3 - 2 * u2 + u) * c + (3 * u2 - 2 * u3) * e + (u3 - u2) * d
      if (vel) vel[q] = ((6 * u2 - 6 * u) * (p - e) + (3 * u2 - 4 * u + 1) * c + (3 * u2 - 2 * u) * d) / h
      if (acc) acc[q] = ((12 * u - 6) * (p - e) + (6 * u - 4) * c + (6 * u - 2) * d) / h / h
    }
    return o
  }
  cut(t) { const q = [], d = []; if (t >= this.k.at(-1).t) return; this.at(t, q, d); this.k = this.k.filter((x) => x.t < t - 1e-6); this.k.push({ t, v: q, d }) }   // 從這一刻的位置、速度接下去
  to(t, v, d) { const e = this.k.at(-1).t; if (t < e - 1e-9) return this.cut(t); this.k.push({ t: Math.max(t, e + 1e-6), v, d: d ?? new Array(this.n).fill(0) }) }
  trim(t) { let i = 0; while (i < this.k.length - 2 && this.k[i + 1].t < t) i++; if (i) this.k.splice(0, i) }
}
const TIPS = new Map()
function tipsOf(name, rig, k, cv) {   // 嘴尖、尾巴尖在哪（每個模型只量一次）
  const c = TIPS.get(name); if (c) return c
  const H = [], T = []
  rig.model.traverse((m) => {
    if (!m.isSkinnedMesh) return
    const ih = m.skeleton.bones.findIndex((b) => b.name === 'head'), it = m.skeleton.bones.findIndex((b) => b.name === 'tail'), si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight
    for (let i = 0; i < si.count; i++) { let a = 0, b = 0; for (let q = 0; q < 4; q++) { const j = si.getComponent(i, q); if (j === ih) a += sw.getComponent(i, q); else if (j === it) b += sw.getComponent(i, q) } if (a > 0.5 || b > 0.5) { m.getVertexPosition(i, _v).applyMatrix4(m.matrixWorld); (a > b ? H : T).push([_v.x / k, _v.y / k, _v.z / k, Math.max(a, b)]) } }
  })
  const best = (L, f) => { const S = L.filter((q) => q[3] > 0.9), Q = S.length > 20 ? S : L; let b = null, m = -1e9; for (const q of Q) { const x = f(q); if (x > m) { m = x; b = q } } return b }
  const o = { bill: best(H, (q) => q[2] - cv * q[1]), tail: best(T, (q) => -q[2]) }; TIPS.set(name, o); return o
}
const _eu = new THREE.Euler(), Eq = (y, p, r, out) => out.setFromEuler(_eu.set(-p * D2R, y * D2R, r * D2R, 'YXZ'))   // 左右轉、抬頭低頭、側傾（度；rol＋＝往右倒）
const _w0 = Qn(), _w1 = Qn(), _w2 = Qn(), _w3 = Qn(), _dq = Qn(), _p1 = V(), _p2 = V(), O2 = [0, 0], O1 = [0], V2 = [0, 0], A1 = [0]
const EXT = 0.982, wrapD = (a) => { a = (a + 180) % 360; return (a < 0 ? a + 360 : a) - 180 }
export class HopGait extends Gait {
  /* 多要 acts（現在在做什麼）、flick（這種鳥愛不愛抽尾巴） */
  constructor(o) {
    super(o); this.hops = true
    const B = this.rig.bones, P = (n) => B[n].getWorldPosition(V()), [L, R] = this.feet, u = this.u0 = this.L0 / HL, av = (f) => (f(L) + f(R)) / 2, st = this.st = o.cfg
    this.fl = Math.max(st.fl, (o.flick ?? 0) - 0.15); this.calm = !!o.calm
    const up = this.chain = []; for (let b = B.head; b && b !== B.body; b = b.parent) up.unshift(b)   // 脖子一節一節到頭
    this.C0 = quatOf(B.body.parent, Qn()); this.B0 = P('body'); const rq = this.C0.clone().multiply(B.body.userData.rest).invert()
    this.hipm = L.hipv.clone().add(R.hipv).multiplyScalar(0.5); this.hb = this.hipm.clone().sub(this.B0).applyQuaternion(rq)
    for (const F of this.feet) {
      const f = F.toe.filter((x) => x.front && x.J.length > 1)
      F.ab = f.length ? f.reduce((s, x) => s + x.J[1].z - x.J[0].z, 0) / f.length : 0.25 * HL * u   // 腳趾第一節多長（腳跟抬起來時繞著它的前端翻）
      F.side = Math.sign(F.tb.x) || (F.li ? -1 : 1); F.lat = Math.abs(F.tb.x) / u; F.hv = F.hip.clone().sub(this.hipm).divideScalar(u); F.dv = F.hip.y - F.hipv.y; F.q = []; F.ph = F.pb = 0
    }
    // 蹲多低、蹬多高、落地踩多前面：腿搆得到為準
    const h0 = av((F) => F.hj) / u, dlat = av((F) => Math.abs(F.lat - Math.abs(F.hipv.x) / u)), dl = clamp((av((F) => F.tb.z) - this.hipm.z) / u, -0.012, 0.040), Lt = av((F) => F.ab) / u
    const H0 = h0 + Math.sqrt(Math.max((0.962 * HL) ** 2 - dl * dl - dlat * dlat, (0.6 * HL) ** 2)), kH = H0 / 0.0655
    const HC = Math.max(0.748 * H0, Math.min(0.92 * H0, Math.max(...this.feet.map((F) => (F.hj + Math.abs(F.L1 - F.L2) * 1.13 - F.dv) / u + 0.0015))))
    const b0 = dl < 0.015 ? 0.050 : 0.046, hl = 0.057 * kH, sl = clamp(Math.sqrt(Math.max((0.965 * HL) ** 2 - (hl - h0) ** 2, 1e-4)) - dl - 0.010, 0.004, 0.040), sk = 0.8 * sl
    this.R = { h0, dl, H0, kH, HC, b0, b1: sk + 0.002, sl, st: sk, h2: 0.995 * H0, h1: Math.min(1.31 * H0, h0 + Math.sqrt(Math.max(1e-6, (0.985 * HL + 0.45 * Lt) ** 2 - (b0 - dl + sk * 0.5) ** 2))) }
    this.of = dl + this.hipm.z / u   // 腳的中心在模型原點前面多少
    // 低頭啄：身體、脖子、頭各彎多少，嘴尖才剛好碰到地
    const tp = tipsOf(o.name, this.rig, o.k, st.cv ?? 0), yz = (p) => [p.y / u, p.z / u], J = [yz(this.hipm), yz(this.B0), ...up.map((b) => yz(b.getWorldPosition(V()))), tp.bill ? [tp.bill[1] * o.k / u, tp.bill[2] * o.k / u] : [0, 0]]
    const seg = (a, b, an) => { const y = J[b][0] - J[a][0], z = J[b][1] - J[a][1]; return [ry(y, z, an), rz(y, z, an)] }, m = up.length
    this.tipAt = (p, n, e, h) => {
      const aP = -p * D2R; let q = seg(1, 0, aP), y = h - q[0], z = -dl - q[1]; const add = (s) => { y += s[0]; z += s[1] }
      add(seg(1, 2, aP)); for (let a = 0; a < m - 1; a++) add(seg(a + 2, a + 3, -(p * 0.55 + n * (a + 1) / Math.max(1, m - 1)) * D2R)); add(seg(m + 1, m + 2, -e * D2R)); return [y, z]
    }
    this.PP = this.solvePeck(0)
    // 尾巴：平常要翹多高尾尖才不會碰地
    this.TQ = tp.tail && B.tail ? V(tp.tail[0], tp.tail[1], tp.tail[2]).multiplyScalar(o.k).sub(P('tail')).divideScalar(u) : V(0, 0, -0.1)
    this.TV = B.tail ? P('tail').sub(this.B0).divideScalar(u) : V(); this.tEl = Math.atan2(this.TQ.y, -this.TQ.z) / D2R; this.tL = Math.hypot(this.TQ.y, this.TQ.z)
    const ty = H0 - (this.hipm.y - this.B0.y) / u + this.TV.y; this.TB = 0; while (this.TB < 20 && ty + this.tL * Math.sin((this.tEl + this.TB) * D2R) < 0.028) this.TB += 0.5
    this.tw = { x: 0, v: 0, y: 0, w: 0, a: 0 }; this.ns = [0, 1, 2, 3].map(() => Math.random() * 6.28); this.sg = 1
  }
  solvePeck(dg) {
    const R = this.R, nom = [-34, -24, -52, 0.80 * R.H0], w = [0.05, 0.06, 0.06, 120]
    const x = lsq((q) => [(this.tipAt(...q)[0] - 0.004 - dg) * 400, ...q.map((v, i) => (v - nom[i]) * w[i]), Math.max(0, R.HC * 0.9 - q[3]) * 400], nom)
    return { P: x[0], N: x[1], E: x[2], h: Math.max(x[3], R.HC * 0.85), f: this.tipAt(...x)[1] }
  }
  g(x, z) { return this.ground ? this.ground(x * this.lam, z * this.lam) / this.lam : 0 }
  fw(y = this.yaw) { return [Math.sin(y * D2R), Math.cos(y * D2R)] }
  reset() {
    const w = this.w, y = w.h / D2R; this.ready = true; this.sc = this.s; this.lam = this.u0 * this.s; this.q = Math.sqrt(this.lam); this.lx = w.p.x; this.lz = w.p.y; this.lh = w.h
    const T = this.T = 0, f = this.fw(y), p = this.p = [w.p.x / this.lam + f[0] * this.of, w.p.y / this.lam + f[1] * this.of], G = this.g(...p)
    this.yaw = y; this.X = new Hm(2).set(T, p); this.H = new Hm(1).set(T, [G + this.R.H0]); this.Y = new Mj(y); this.HY = new Mj(y); for (const k of ['P', 'Ro', 'NP', 'HP', 'HR', 'Tq', 'W']) this[k] = new Mj()
    this.t = 0; this.tl = 0.2; this.rest = 0; this.B = null; this.quiet = false; this.lead = 0; this.up = false; this.drop = 0; this.dv = 0; this.pu = 0; this.py = null; this.te = 0
    for (const F of this.feet) { F.q = []; this.plant(F, -1, p, 0, y); F.sw = null; F.ph = F.pb = 0; F.ev = null; F.t = 1; F.air = false }
  }
  // 一隻腳踩在哪：c 兩腳的中心、along 前後差多少；側坡上兩腳站窄一點
  foot(F, c, along, yaw, out = 6) {
    const f = this.fw(yaw), l = [f[1], -f[0]]; let w = F.lat
    if (this.ground) w *= 1 - 0.45 * Math.min(1, Math.abs(this.g(c[0] + l[0] * 0.05, c[1] + l[1] * 0.05) - this.g(c[0] - l[0] * 0.05, c[1] - l[1] * 0.05)) / 0.08)
    return this.setPlant(F, { p: V(), yaw: 0, n: V(0, 1, 0), q: Qn(), f: V(), lat: V() }, (c[0] + f[0] * along + l[0] * F.side * w) * this.lam, (c[1] + f[1] * along + l[1] * F.side * w) * this.lam, (yaw + F.side * out) * D2R)
  }
  plant(F, on, c, along, yaw, kind = 'hop') { F.q.push({ on, off: 1e9, kind, o: this.foot(F, c, along, yaw) }) }
  off(F, t) { F.q.at(-1).off = t }
  cut(T) { for (const k of ['Y', 'HY', 'P', 'Ro', 'NP', 'HP', 'HR', 'Tq', 'W']) this[k].cut(T); this.X.cut(T); this.H.cut(T); for (const F of this.feet) if (F.q.length > 1 && F.q[0].off > T) { F.q.length = 1; F.q[0].off = 1e9 } }

  /* ---- 動作：從 this.t 開始往後排 ---- */
  crouch() {   // 蹲低、身體往前傾、頭先看好要去的方向
    const B = this.B, t = Math.max(this.t, this.T), f = B.f, R = this.R, t1 = B.t1 = t + (B.fast ? 0.07 : 0.135 + rand(-0.01, 0.03)), G = B.gS = this.g(...this.p)
    this.HY.to(t - 0.02, 0.12, B.yw); this.HP.to(t, 0.14, -3); this.HR.to(t, 0.14, 0); this.X.to(t, [...this.p]); this.H.to(t, [G + R.H0]); this.X.to(t1, [this.p[0] + f[0] * 0.010, this.p[1] + f[1] * 0.010], [f[0] * 0.14, f[1] * 0.14]); this.H.to(t1, [G + R.HC - 0.001 * R.kH])
    this.P.to(t, t1 - t, -14); this.NP.to(t + 0.02, t1 - t, -12); this.Tq.to(t, 0.18, 10); B.S = [...this.p]; B.i = 0; B.tn = t1 - 0.05; this.t = t1; this.up = false
  }
  hop() {   // 一跳：蹬 → 騰空 → 落地吸收。下一跳（或站起來）等快落地時再決定
    const B = this.B, R = this.R, st = this.st, d = B.ds[B.i], last = B.i === B.ds.length - 1, f = B.f, S = B.S, N = [S[0] + f[0] * d, S[1] + f[1] * d], v2 = (k) => [f[0] * k, f[1] * k], at = (p, k) => [p[0] + f[0] * k, p[1] + f[1] * k]
    const ta = st.air * (B.fast ? 0.9 : 1) * (0.93 + 0.5 * (d - 0.26)) * rand(0.96, 1.05), to = B.t1 + 0.082, td = to + ta, tr = this.feet[1 - B.ld], ld = this.feet[B.ld], b0 = Math.min(R.b0, 0.32 * d), b1 = Math.min(R.b1, 0.2 * d), va = Math.max((d - b0 - b1) / ta, 0.25)
    const gS = B.gS, gN = this.g(...N), vy = Math.max((0.5 * G9H * ta * ta + (R.h2 + gN - gS - R.h1)) / ta, 0.25), nt = Math.abs(B.dy) < 35 ? 1 : 2, yk = B.y0 + B.dy * Math.min(1, (B.i + 1) / Math.max(1, Math.min(B.ds.length, nt))), s = B.ld === 0 ? 1 : -1
    this.off(tr, to - 0.018); this.off(ld, to); this.X.to(to, at(S, b0), v2(va)); this.H.to(to, [gS + R.h1], [vy]); this.X.to(td, at(N, -b1), v2(va)); this.H.to(td, [gN + R.h2], [vy - G9H * ta])
    this.plant(tr, td, N, -Math.min(R.st, 0.35 * d), yk); this.plant(ld, td + 0.030, N, Math.min(R.sl, 0.4 * d), yk)
    this.Y.to(to - 0.04, ta + 0.05, yk); this.P.to(to - 0.075, 0.10, -1 + rand(-1.5, 1.5)); this.NP.to(to - 0.05, 0.11, -3); this.P.to(td - 0.03, 0.115, -15 + rand(-1.5, 1.5)); this.NP.to(td - 0.01, 0.11, -12)
    this.W.to(to - 0.06, 0.07, 1); this.W.to(to + 0.05, 0.10, 0.15); this.W.to(td - 0.03, 0.07, 0.75); this.W.to(td + 0.07, 0.16, 0); this.Ro.to(to - 0.03, 0.12, 2.2 * s); this.Ro.to(td, 0.14, -1.2 * s)
    const tc = td + (last ? 0.10 : B.fast ? 0.065 : 0.088)
    if (last) { this.X.to(tc, at(N, -0.003), v2(0.14)); this.H.to(tc, [gN + R.HC - 0.001 * R.kH]) } else { this.X.to(tc, N, v2(va * 0.45)); this.H.to(tc, [gN + R.HC + rand(-0.001, 0.002) * R.kH]) }
    B.S = N; B.gS = gN; B.t1 = tc; B.tn = tc - 0.06; B.i++; this.p = N; this.yaw = yk; this.t = tc; this.trL = tr
  }
  stand() {   // 最後一跳落地後站直；後腳常常再補一小步站齊
    const B = this.B, R = this.R, tc = B.t1, te = tc + 0.20, N = this.p, G = B.gS; let e = te
    if (this.X.k.at(-1).t < tc - 1e-6 || Math.hypot(this.X.k.at(-1).d[0], this.X.k.at(-1).d[1]) > 0.2) { this.X.cut(this.T); this.H.cut(this.T); this.X.to(tc + 0.03, [N[0], N[1]]); this.H.to(tc + 0.03, [G + R.HC]) }
    this.X.to(te, [...N]); this.H.to(te, [G + R.H0 + 0.0012 * R.kH]); this.H.to(te + 0.17, [G + R.H0]); this.P.to(tc + 0.01, 0.20, 3); this.P.to(tc + 0.22, 0.24, 0); this.NP.to(tc + 0.01, 0.20, 2); this.NP.to(tc + 0.22, 0.22, 0)
    this.Tq.to(tc + 0.12, 0.5, 0); this.Ro.to(tc + 0.05, 0.25, 0); this.HP.to(tc + 0.02, 0.15, 0); if (B.i && Math.abs(B.yw - this.yaw) > 1) this.Y.to(tc, 0.12, B.yw), this.yaw = B.yw
    if (B.i && R.st > 0.012 && Math.random() < 0.85) { const a = te + rand(0.05, 0.3); this.off(this.trL, a); this.plant(this.trL, a + 0.15, N, R.sl * 0.5 + rand(-0.006, 0.006), this.yaw, 'step'); e = Math.max(te, a + 0.1) }
    this.te = te; this.t = e + 0.06; this.tl = this.t; this.B = null
  }
  turn(y1, air = 0.115) {   // 原地跳著轉身，頭先轉過去
    const R = this.R, y0 = this.yaw, dy = wrapD(y1 - y0), T0 = Math.max(this.t, this.T), N = this.p, G = this.g(...N), k = R.kH; y1 = y0 + dy; const sd = Math.sign(dy)
    this.HY.to(T0, 0.05 + Math.min(Math.abs(dy), 75) / 700, y0 + clamp(dy, -75, 75)); this.HP.to(T0, 0.12, -2); this.HR.to(T0, 0.12, 0); const t = T0 + (this.w.fast ? 0.03 : 0.13 + rand(0, 0.12)), t1 = t + 0.12
    this.X.to(t, [...N]); this.H.to(t, [G + R.H0]); this.X.to(t1, [...N]); this.H.to(t1, [G + R.HC + 0.004 * k]); this.P.to(t, 0.12, -8); this.NP.to(t, 0.12, -6); this.Tq.to(t, 0.16, 8)
    const to = t1 + 0.075, [a, b] = dy > 0 ? this.feet : [this.feet[1], this.feet[0]], ta = air * (0.9 + 0.35 * Math.min(Math.abs(dy), 110) / 110), h1 = R.h1 * 0.95, h2 = R.h2, vy = Math.max((0.5 * G9H * ta * ta + (h2 - h1)) / ta, 0.2), td = to + ta, sk = rand(-0.2, 0.4) * R.st
    this.off(a, to - 0.02); this.off(b, to); this.X.to(to, [...N]); this.H.to(to, [G + h1], [vy]); this.X.to(td, [...N]); this.H.to(td, [G + h2], [vy - G9H * ta]); this.plant(a, td, N, sk, y1); this.plant(b, td + 0.03, N, -sk * 0.5, y1)
    this.Y.to(t1 - 0.02, ta + 0.13, y1); this.HY.to(to, 0.13, y1); this.Ro.to(to - 0.05, 0.12, -sd * 4); this.Ro.to(td - 0.02, 0.2, 0); this.P.to(to - 0.06, 0.10, -3); this.P.to(td - 0.02, 0.10, -9); this.NP.to(to - 0.05, 0.1, -2); this.NP.to(td - 0.01, 0.1, -7); this.W.to(to - 0.05, 0.07, 1.1); this.W.to(td, 0.2, 0)
    const tc = td + 0.085, te = tc + 0.18; this.X.to(tc, [...N]); this.H.to(tc, [G + R.HC + 0.001 * k]); this.H.to(te, [G + R.H0 + 0.001 * k]); this.H.to(te + 0.15, [G + R.H0]); this.P.to(tc + 0.01, 0.18, 2); this.P.to(tc + 0.2, 0.2, 0); this.NP.to(tc + 0.01, 0.18, 1); this.NP.to(tc + 0.2, 0.2, 0); this.Tq.to(tc + 0.1, 0.45, 0)
    this.yaw = y1; this.te = te; this.t = te + 0.03; this.tl = this.t; this.up = false
  }
  peck(n = 1, flick = 0, hold = 0.10) {   // 低頭啄 n 下（嘴尖碰到地），或把落葉往旁邊撥 flick 下，再抬頭
    const R = this.R, yaw = this.yaw, f = this.fw(), p = this.p, G = this.g(...p); let t = Math.max(this.t, this.T); const side = rsgn() * rand(2, 16), dn = 0.20, c1 = [p[0] + f[0] * 0.008, p[1] + f[1] * 0.008]
    let Q = this.PP; if (this.ground) { const u = Q.f, dg = this.g(p[0] + f[0] * u, p[1] + f[1] * u) - (this.g(p[0] + f[0] * 0.02, p[1] + f[1] * 0.02) + this.g(p[0] - f[0] * 0.02, p[1] - f[1] * 0.02)) / 2; if (Math.abs(dg) > 0.002) Q = this.solvePeck(clamp(dg, -0.05, 0.06)) }
    this.X.to(t, [...p]); this.H.to(t, [G + R.H0]); this.HY.to(t, 0.14, yaw + side); this.HR.to(t, 0.16, side * 0.4); this.X.to(t + dn, c1); this.H.to(t + dn, [G + Q.h]); this.P.to(t, dn, Q.P); this.NP.to(t + 0.02, dn * 0.95, Q.N); this.HP.to(t, dn * 0.95, Q.E); this.Tq.to(t + 0.02, 0.25, -9); t += dn + hold * rand(0.6, 1.3)
    for (let i = 1; i < n; i++) { const u = rand(0.6, 1.1); this.P.to(t, 0.07, Q.P + 6 * u); this.NP.to(t, 0.07, Q.N + 8 * u); this.HP.to(t, 0.07, Q.E + 12 * u); this.P.to(t + 0.075, 0.065, Q.P); this.NP.to(t + 0.075, 0.065, Q.N); this.HP.to(t + 0.075, 0.065, Q.E); this.HY.to(t, 0.1, yaw + rand(-14, 14)); t += 0.15 + hold * rand(0.5, 1.8) }
    for (let i = 0; i < flick; i++) {
      const u = rsgn() * rand(0.8, 1.15); this.HY.to(t, 0.075, yaw + 46 * u); this.HR.to(t, 0.075, -16 * u); this.HP.to(t, 0.075, Q.E + 16); this.NP.to(t, 0.075, Q.N + 5); this.Ro.to(t, 0.09, 2.5 * u); t += 0.075 + rand(0.03, 0.09)
      this.HY.to(t, 0.12, yaw - 8 * u); this.HR.to(t, 0.12, 0); this.HP.to(t, 0.12, Q.E); this.NP.to(t, 0.12, Q.N); this.Ro.to(t, 0.12, 0); t += 0.13 + rand(0.05, 0.22)
    }
    const up = 0.17; this.X.to(t, c1); this.H.to(t, [G + Q.h]); this.X.to(t + up + 0.05, [...p]); this.H.to(t + up + 0.02, [G + R.H0 + 0.0006 * R.kH]); this.H.to(t + up + 0.2, [G + R.H0]); this.P.to(t + 0.015, up, 4); this.NP.to(t, up, 3); this.HP.to(t - 0.01, up, 5); this.HR.to(t, 0.15, 0); this.HY.to(t, 0.15, yaw + rand(-9, 9)); this.Tq.to(t + 0.05, 0.3, 0)
    t += up + 0.02; this.P.to(t + 0.02, 0.22, 0); this.NP.to(t + 0.02, 0.2, 0); this.HP.to(t + 0.05, 0.2, rand(-3, 4)); this.t = t + 0.22; this.tl = this.t; this.up = false
  }
  dip(n) {   // 河烏一蹲一蹲地點：腿彎下去、身體整個沉下去再起來，頭大致不動
    const R = this.R, p = this.p, G = this.g(...p); let t = Math.max(this.t, this.T); this.X.to(t, [...p]); this.H.to(t, [G + R.H0])
    for (let i = 0; i < n; i++) { const a = rand(0.13, 0.17), b = rand(0.17, 0.22); this.H.to(t + a, [G + R.H0 - (R.H0 - R.HC) * rand(0.74, 1)]); this.H.to(t + a + b, [G + R.H0]); this.P.to(t, a, -6.5); this.P.to(t + a, b, 1.5); this.NP.to(t, a, 5); this.NP.to(t + a, b, -1); this.Tq.to(t + 0.02, a, 9); this.Tq.to(t + a, b, -2); if (Math.random() < 0.3) this.HY.to(t + a * 0.4, 0.10, this.yaw + rand(-34, 34)); t += a + b + (Math.random() < 0.75 ? rand(0.03, 0.20) : rand(0.45, 0.9)) }
    this.P.to(t, 0.16, 0); this.NP.to(t, 0.16, 0); this.Tq.to(t, 0.2, 0); this.t = t + 0.12; this.tl = this.t
  }
  look() {   // 站著：頭一下一下地轉、停住看，偶爾歪頭
    const R = this.R, t = Math.max(this.tl, this.T), wide = this.calm ? 42 : this.acts.name === 'stand' ? 45 : 60, up = this.acts.name === 'look' && this.upR; let d = rand(0.07, 0.12)
    if (up !== this.up) { this.up = up; const G = this.g(...this.p); this.X.to(t, [...this.p]); this.H.to(t, [G + R.H0]); this.H.to(t + 0.35, [G + R.H0 + (up ? 0.0016 * R.kH : 0)]); this.P.to(t, 0.35, up ? 9 : 0); this.NP.to(t, 0.35, up ? 5 : 0) }
    const a = this.sg * rand(0.25, 1) * wide, tilt = Math.random() < 0.28; if (Math.random() < 0.75) this.sg = -this.sg
    d = Math.max(d, 0.05 + Math.abs(this.yaw + a - this.HY.last) / 900); this.HY.to(t, d, this.yaw + a); this.HP.to(t + 0.01, d * 1.1, tilt ? rand(2, 10) : rand(-9, 9)); this.HR.to(t + 0.02, d * 1.2, tilt ? rsgn() * rand(14, 27) : rand(-5, 5))
    if (Math.random() < 0.5) { this.Ro.to(t + d, 0.35, rand(-1.8, 1.8)); this.P.to(t + d + 0.05, 0.4, (up ? 9 : 0) + rand(-1.6, 1.6)) }
    if (Math.random() < 0.30 + this.fl) { this.Tq.to(t + d, 0.10, rand(6, 13) * (this.fl ? 1.4 : 1)); this.Tq.to(t + d + 0.13, 0.32, 0) }
    if (Math.random() < this.fl * 0.6) { this.W.to(t + d, 0.06, 1.3); this.W.to(t + d + 0.07, 0.12, 0) }
    this.t = t + d * 1.2; this.tl = t + d + rand(0.32, 1.25) * (this.calm ? 1.8 : 1)
  }
  settle() { const T = Math.max(this.t, this.T); this.quiet = true; this.up = false; this.HY.to(T, 0.15, this.yaw); for (const k of ['HP', 'HR', 'P', 'NP', 'Ro', 'Tq']) this[k].to(T, 0.18, 0); this.t = T + 0.16; this.tl = this.t }   // 要表演了：頭轉回正前方、站好

  /* ---- 決定接下來做什麼 ---- */
  route(fast) {   // 從現在踩的地方跳到目的地：朝哪、分幾跳、每跳多遠
    const w = this.w, G = w.goal, p = this.p, st = this.st; if (!G) return null
    let hd = this.yaw, vx, vz, D = 0; for (let i = 0; i < 3; i++) { const f = this.fw(hd); vx = G.x / this.lam + f[0] * this.of - p[0]; vz = G.y / this.lam + f[1] * this.of - p[1]; D = Math.hypot(vx, vz); if (D < 1e-4) break; hd = Math.atan2(vx, vz) / D2R }
    if (D < 0.05) return { D: 0 }
    const [lo, hi] = fast ? [0.30, 0.42] : st.d, dy = wrapD(hd - this.yaw); let n = fast ? 99 : pickN(st.n), ds = [], s = 0
    if (D <= hi) ds = [D]
    else {
      while (ds.length < n && s < D) { const d = Math.max(lo, rand(lo, hi) * rand(0.8, 1)); ds.push(d); s += d }
      if (s > D - 0.8 * lo) { const m = Math.max(1, Math.ceil(D / (hi * 0.97))), k = ds.map(() => 0).length; ds = Array.from({ length: m }, () => 1 + rand(-0.12, 0.12)); const q = ds.reduce((a, b) => a + b, 0); ds = ds.map((x) => x * D / q); if (ds.length > n + 1) ds.length = Math.max(1, k) }
    }
    return { D, hd: this.yaw + dy, dy, ds }
  }
  go(fast) {
    const w = this.w, r = this.route(fast); if (!r || !r.D) { w.goal = null; return false }
    if (Math.abs(r.dy) > 78 && r.D > 0.12) { this.turn(this.yaw + clamp(r.dy, -110, 110)); return true }
    const f = this.fw(r.hd), small = r.D < 0.12 && Math.abs(r.dy) > 50, yw = small ? this.yaw + clamp(r.dy, -40, 40) : r.hd, dy = yw - this.yaw
    this.B = { ds: r.ds, f, yw, dy, y0: this.yaw, fast, goal: w.goal, gx: w.goal.x, gz: w.goal.y, ld: Math.abs(dy) < 20 ? irand(0, 1) : dy > 0 ? 0 : 1 }; this.crouch(); return true
  }
  relay() {   // 跳到一半：接下一跳，或站起來
    const w = this.w, B = this.B, fast = !!w.fast && !!w.goal, moved = B.i && (w.goal !== B.goal || (w.goal && (w.goal.x !== B.gx || w.goal.y !== B.gz)) || fast !== B.fast)
    if (moved) {   // 目的地改了、突然要逃：從這次落地的地方重排
      const r = w.goal && (fast || !this.halt) ? this.route(fast) : null
      if (r?.D && Math.abs(r.dy) < 78) Object.assign(B, { ds: r.ds, i: 0, f: this.fw(r.hd), yw: r.hd, dy: r.dy, y0: this.yaw, fast, goal: w.goal, gx: w.goal.x, gz: w.goal.y }); else B.ds.length = B.i
    }
    if (B.i < B.ds.length && !this.halt) return this.hop()
    this.stand(); const r = w.goal ? this.route(false) : null
    if (w.goal && !r?.D) w.goal = null; else if (w.goal) this.rest = this.t + (w.fast || this.acts.name === 'show' ? 0 : rand(...this.st.gap) * 0.5)   // 還沒到：停一下、看一看再繼續
  }
  decide(hold) {
    const w = this.w, T = this.T, A = this.acts, fast = !!w.fast && !!w.goal; this.halt = hold
    if (this.B) { if (T < this.B.tn) return false; this.relay(); return true }
    if (fast && T < this.t && T > this.te) { this.cut(T); this.t = T }   // 逃命：手上的動作馬上停
    if (T < this.t - 0.02) return false
    if (!hold && w.goal && (fast || T >= this.rest)) { if (this.go(fast)) return true }
    if (!hold && w.want != null) { const dy = wrapD(w.want / D2R - this.yaw); if (Math.abs(dy) < 8) w.want = null; else { this.turn(this.yaw + clamp(dy, -110, 110)); if (Math.abs(dy) <= 110) w.want = null; return true } }
    if (hold || A.name === 'show') { if (!this.quiet) this.settle(); return false }
    this.quiet = false
    if (this.aR !== A.r) {   // 換了一個動作
      this.aR = A.r; this.upR = Math.random() < this.st.up
      if (A.name === 'peck') {
        const st = this.st; this.t = Math.max(this.t, T) + (Math.random() < 0.45 ? rand(0, 0.25) : 0)
        if (Math.random() < st.lf) { this.peck(1, irand(1, 3)); if (Math.random() < 0.6) this.peck(irand(1, 2)) } else this.peck(irand(...st.pn))
        A.dur = A.t + (this.t - T) * this.q; return true
      }
      if (this.st.dip && (A.name === 'look' || A.name === 'stand') && Math.random() < this.st.dip) { this.dip(irand(2, 5)); return true }
    }
    if (T >= this.tl) { this.look(); return true }
    return false
  }
  tick(dt, hold = false) {
    const w = this.w
    if (!this.ready || this.sc !== this.s) this.reset()
    else {
      const dx = w.p.x - this.lx, dz = w.p.y - this.lz, d = Math.hypot(dx, dz)
      if (d > Math.max(0.15, 2.5 * this.L) || Math.abs(wrap(w.h - this.lh)) > 0.02) this.reset()   // 從別的地方搬過來
      else if (d > 1e-6) { this.py = [dx / d, dz / d, d]; this.pu += dt } else this.pu = Math.max(0, this.pu - dt)   // 被同伴擠
      w.p.x = this.lx; w.p.y = this.lz
    }
    this.T += dt / this.q
    if (this.pu > 0.12 && this.py && !w.goal && !this.B && !hold) { const [x, z, d] = this.py, m = clamp(2.2 * d, 0.13 * this.lam, 0.3 * this.lam); w.goal = new THREE.Vector2(w.p.x + x * m, w.p.y + z * m); w.want = null; this.pu = 0 }   // 太擠了：自己跳開一點
    for (let i = 0; i < 6 && this.decide(hold); i++);
    const T = this.T; for (const k of ['Y', 'HY', 'P', 'Ro', 'NP', 'HP', 'HR', 'Tq', 'W']) this[k].trim(T - 0.3); this.X.trim(T - 0.3); this.H.trim(T - 0.3)
    this.hopping = !!this.B || T < this.te
  }
  /* 每格：身體、脖子、頭、尾巴、翅膀轉到位（疊在別的程式給的姿勢上面），root 放到腿該有的高度；jy＝表演時另外的升降 */
  body(dt, jy = 0) {
    const T = this.T, lam = this.lam, s = this.s, root = this.root, w = this.w, B = this.rig.bones, R = this.R, N = this.ns, Yw = this.Y.at(T), P = this.P.at(T) + 0.45 * Math.sin(T * 2.64 + N[0]) + 0.25 * Math.sin(T * 1.07 + N[1]), Ro = this.Ro.at(T) + 0.35 * Math.sin(T * 0.82 + N[2])
    const NP = this.NP.at(T), HP = this.HP.at(T) + 0.5 * Math.sin(T * 1.9 + N[3]) + 0.4 * Math.sin(T * 3.1 + N[0]), HR = this.HR.at(T) + 0.7 * Math.sin(T * 1.3 + N[1]), dH = wrapD(this.HY.at(T) - Yw) + 0.6 * Math.sin(T * 1.6 + N[2]), W = this.W.at(T)
    this.X.at(T, O2, V2); this.H.at(T, O1, null, A1); const f = this.fw(Yw), fx = f[0], fz = f[1]
    // 尾巴：掛在身體後面的彈簧（起跳、落地會晃），尾尖不准碰地
    const K = this.tw, FR = 16.96, Tq = this.Tq.at(T), dn = dt / this.q, wy = this.pY == null || !dn ? 0 : (Yw - this.pY) / dn; this.pY = Yw; K.a += (clamp(A1[0], -14, 26) - K.a) * (1 - Math.exp(-dn / 0.02))
    for (let n = Math.min(40, Math.ceil(dn / 0.012)), h = dn / n, i = 0; i < n; i++) { K.v += (-FR * FR * (K.x - Tq) - 0.68 * FR * K.v - 100 * K.a) * h; K.x = clamp(K.x + K.v * h, -10, 24); K.w += (-FR * FR * K.y - 0.8 * FR * K.w - FR * 0.315 * wy) * h; K.y = clamp(K.y + K.w * h, -14, 14) }
    // 身體 → 脖子 → 頭：各自要朝哪（身體前傾時頭還是平的）
    const Db = Eq(0, P, Ro, _w3), o0 = _w0.copy(this.C0).multiply(B.body.quaternion), n0 = _w1.copy(Db).multiply(o0); const o = _q1.copy(o0), n = _q2.copy(n0), inv = _q3.copy(n0).invert()
    const m = this.chain.length, set = (b, q, par) => { b.quaternion.copy(par).multiply(q) }
    if (B.tail) { const tb = R.H0 && O1[0] - (this.hipm.y - this.B0.y) / this.u0 + this.TV.y, q = _q4.copy(o0).multiply(B.tail.quaternion); let th = K.x; const px = O2[0] - fx * (R.dl + 0.9 * this.tL), pz = O2[1] - fz * (R.dl + 0.9 * this.tL), el = Math.asin(clamp((this.g(px, pz) + 0.016 - tb) / this.tL, -1, 1)) / D2R, nd = el - (this.tEl + this.TB - P); th += 0.5 * (nd - th + Math.sqrt((nd - th) ** 2 + 2.25)); this.tailA = th; set(B.tail, Eq(K.y, -(this.TB + th), 0, _dq).premultiply(Db).multiply(q), inv) }
    if (Math.abs(W) > 1e-3) for (const [k, g] of [['wingL', 1], ['wingR', -1]]) if (B[k]) { const a = 5.5 * W * D2R * g, q = _q4.copy(o0).multiply(B[k].quaternion); _dq.setFromAxisAngle(ZAX, a).multiply(_q5.setFromAxisAngle(_up, -a * 0.5)).premultiply(Db); set(B[k], _dq.multiply(q), inv) }
    this.chain.forEach((b, i) => {
      o.multiply(b.quaternion); if (i < m - 1) { const z = (i + 1) / Math.max(1, m - 1); Eq(0.42 * dH * z, P * 0.55 + NP * z, Ro * 0.5 + HR * 0.3 * z, _dq) } else Eq(dH, HP, HR, _dq)
      const q = _dq.multiply(o); b.quaternion.copy(n.invert()).multiply(q); n.copy(q)
    })
    B.body.quaternion.copy(_q4.copy(this.C0).invert()).multiply(n0)
    // root：兩腿的根部要在 (腳的中心 − dl)、高度 H
    const hb = _p1.copy(this.hb).applyQuaternion(n0).add(this.B0).multiplyScalar(s); root.rotation.y = Yw * D2R
    root.position.set(O2[0] * lam - fx * R.dl * lam - (fz * hb.x + fx * hb.z), O1[0] * lam - hb.y + jy, O2[1] * lam - fz * R.dl * lam - (fz * hb.z - fx * hb.x))
    w.p.x = this.lx = (O2[0] - fx * this.of) * lam; w.p.y = this.lz = (O2[1] - fz * this.of) * lam; w.h = this.lh = wrap(Yw * D2R); w.v = this.hopping ? Math.hypot(V2[0], V2[1]) * this.q : 0
  }
  hipAt(t, F, out) {   // 那個時間，這條腿的根部會在哪（鳥群座標）
    const y = this.Y.at(t), f = this.fw(y); this.X.at(t, O2); this.H.at(t, O1); out.copy(F.hv).applyQuaternion(Eq(y, this.P.at(t), this.Ro.at(t), _dq)); out.x += O2[0] - f[0] * this.R.dl; out.y += O1[0]; out.z += O2[1] - f[1] * this.R.dl; return out.multiplyScalar(this.lam)
  }
  low(F, ph, pb) {   // 腳掌翻 ph、腳趾尖翻 pb 時，最低的那一點在腳趾根部下面多少
    let m = 0; for (const { J, front } of F.toe) { let A = front ? ph : 0.6 * ph, y = J[0].y, z = J[0].z; for (let i = 0; i < J.length; i++) { if (i) { const dy = J[i].y - J[i - 1].y, dz = J[i].z - J[i - 1].z; y += ry(dy, dz, A); z += rz(dy, dz, A); A = front ? pb : -0.35 * pb } const s = Math.sin(A), c = Math.cos(A); for (const p of J[i].pts) { const q = y + p[0] * c - p[1] * s; if (q < m) m = q } } } return F.toe.length ? -m : F.hj + F.ab * Math.max(0, Math.sin(ph))
  }
  // 踩著：腿不夠長時腳跟自動抬起來（腳趾尖不動）
  stance(F, P, H, out) {
    const Lt = F.ab * this.s, R = EXT * F.L * this.s, at = (a) => out.copy(P.p).addScaledVector(P.f, Lt * (1 - Math.cos(a))).addScaledVector(P.n, Lt * Math.sin(a)).distanceTo(H)
    if (at(0) <= R) return 0; if (at(1.25) > R) return 1.25
    let a = 0, b = 1.25; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (at(m) > R) a = m; else b = m } at(b); return b
  }
  step(F, T) {
    const s = this.s, lam = this.lam, kH = this.R.kH
    while (F.q.length > 1 && T >= F.q[1].on) { F.q.shift(); F.sw = null; this.onLand?.(F.q[0].o.p, F) }
    const c = F.q[0], n = F.q[1], P = c.o
    if (n && T < c.off && F.q.length > 1 && n.on - c.off > 0.02 && c.off - T < 0.03 && this.stance(F, P, F.H, F.pos) >= 1.25) c.off = T   // 腿全伸直還搆不到：這隻腳早一點離地
    if (!n || T < c.off) { F.air = false; F.t = 1; F.ph = this.stance(F, P, F.H, F.pos); F.pb = 0; F.fy = P.yaw; F.qo.setFromAxisAngle(P.lat, F.ph).multiply(P.q); return }
    if (!F.sw) {
      const h0 = this.hipAt(c.off, F, _p1), pa = this.stance(F, P, h0, F.pos), S = F.sw = { pa, xa: F.pos.clone(), y0: this.Y.at(c.off) * D2R, ra: V(), rb: V(), dy: wrap(n.o.yaw - P.yaw) }
      S.ra.copy(F.pos).sub(h0).applyAxisAngle(_up, -S.y0); const h1 = this.hipAt(n.on, F, _p2); S.rb.copy(n.o.p).sub(h1).applyAxisAngle(_up, -this.Y.at(n.on) * D2R)
    }
    const S = F.sw, u = clamp((T - c.off) / Math.max(1e-4, n.on - c.off), 0, 1); F.air = true; F.t = clamp(u, 1e-3, 0.999); F.fy = P.yaw + S.dy * mj(u); let ph, pb
    if (n.kind === 'step') { const e = mj(u); F.pos.lerpVectors(S.xa, n.o.p, e); F.pos.y += 0.015 * lam * Math.sin(Math.PI * u); ph = lin(u, [0, 0.3, 0.8, 1], [S.pa, 0.5, -0.05, 0]); pb = lin(u, [0, 0.35, 0.8, 1], [0, 0.7, 0, 0]) }
    else {
      const e = mj(u * 0.92 + 0.04), q = F.pos; q.lerpVectors(S.ra, S.rb, u <= 0 ? 0 : u >= 1 ? 1 : e); q.y = lerp(S.ra.y, S.rb.y, u) + (-0.047 * kH * lam - F.dv * s - (S.ra.y + S.rb.y) / 2) * Math.pow(Math.sin(Math.PI * u), 1.2)
      q.applyAxisAngle(_up, this.root.rotation.y).add(F.H); ph = lin(u, [0, 0.28, 0.66, 0.88, 1], [S.pa, 1, 0.35, -0.16, 0]); pb = lin(u, [0, 0.12, 0.34, 0.70, 0.90, 1], [0, 0.5, 1.3, 0.7, -0.05, 0])
    }
    // 腳尖不可以戳進地裡；抬高之後腿會被擠太短的話，腳掌少翻一點
    const g = this.gnd(F.pos.x, F.pos.z) + (n.kind === 'step' ? 0.005 : 0.012) * kH * lam * Math.sin(Math.PI * u), y0 = F.pos.y, e0 = 0.0016 * lam   // 在空中時整隻腳（連垂下來的趾尖）至少離地幾公釐：棕噪眉腳趾長，以前趾尖會貼著地面掃過去
    for (const k of [1, 0.8, 0.6, 0.4, 0.2, 0]) { F.ph = ph > 0 ? ph * k : ph; F.pb = pb > 0 ? pb * k : pb; const l = g + Math.max(F.hj, this.low(F, F.ph, F.pb)) * s, d = y0 - l; F.pos.y = l + 0.5 * (d + Math.sqrt(d * d + e0 * e0)); if (F.pos.distanceTo(F.H) >= 0.036 * kH * lam + F.dv * s) break }
    const k = mj(u); F.qo.slerpQuaternions(P.q, n.o.q, k); _x.copy(P.lat).lerp(n.o.lat, k).normalize(); F.qo.premultiply(_q5.setFromAxisAngle(_x, F.ph))
  }
  pose(dt, o = {}) {
    const root = this.root, s = this.s, yaw = root.rotation.y, pm = root.parent?.matrixWorld.elements, T = this.T
    this.rp = pm && Math.abs(pm[0] - 1) + Math.abs(pm[1]) + Math.abs(pm[2]) > 1e-5 ? quatOf(root.parent, _rq) : null
    for (const F of this.feet) { F.H ??= V(); const e = F.th.matrixWorld.elements; F.H.set(e[12], e[13], e[14]); if (pm) { F.H.x -= pm[12]; F.H.y -= pm[13]; F.H.z -= pm[14]; if (this.rp) F.H.applyQuaternion(_q5.copy(this.rp).invert()) } }
    if (o.hang != null) { this.hung = true; for (const F of this.feet) { const h = this.home(F, root.position.x, root.position.z, yaw, 0, _a); F.pos.set(h.x, root.position.y + F.tb.y * s - o.hang, h.z); F.qo.setFromAxisAngle(_up, yaw); F.air = true; this.ik(F, yaw, F.pos, F.qo, o.grip?.[F.sd] ?? 0.25) } root.updateMatrixWorld(true); return }
    if (this.hung) { this.hung = false; this.reset() }
    const sk = Math.max(0, -(o.jy ?? 0) - 0.45 * this.L); if (sk) for (const F of this.feet) F.H.y += sk   // 身體沉得比腿能蹲的還多（河烏潛到水底）：腳跟著下去
    for (const F of this.feet) this.step(F, T)
    // 斜坡：低的那隻腳搆不到就把身體平順地放低一點
    let need = 0; if (!this.hopping) for (const F of this.feet) if (!F.air) { const P = F.q[0].o.p, x = P.x - F.H.x, z = P.z - F.H.z, R = 0.995 * F.L * s; need = Math.max(need, F.H.y - P.y - Math.sqrt(Math.max(R * R - x * x - z * z, (0.25 * F.L * s) ** 2))) }
    need = Math.min(need, 0.35 * this.L); { const k = 14 / Math.max(0.5, this.q), x = this.drop - need, e = Math.exp(-k * dt), v = (this.dv + k * x) * dt; this.dv = (this.dv - k * v) * e; this.drop = need + (x + v) * e }
    const dr = Math.max(0, this.drop); if (dr > 1e-5) { root.position.y -= dr; for (const F of this.feet) { F.H.y -= dr; if (!F.air) { F.ph = this.stance(F, F.q[0].o, F.H, F.pos); F.qo.setFromAxisAngle(F.q[0].o.lat, F.ph).multiply(F.q[0].o.q) } } }
    for (const F of this.feet) { if (sk) { F.pos.y -= sk; F.H.y -= sk } const g = o.grip?.[F.sd]; this.ik(F, yaw + 0.5 * wrap(F.fy - yaw), F.pos, F.qo, 0, g ? [F.ph, F.pb + g] : [F.ph, F.pb]) }
    root.updateMatrixWorld(true)
  }
}
const ZAX = V(0, 0, 1), G9H = 9.81

/* ================= 停在樹枝上的鳥：腳釘在樹枝上（UE 版 Tools/rest95 的停枝修法） =================
   身體、頭、尾巴照原本的動作，這裡只管腿和腳：站著時兩腳釘在樹皮上（身體蹲、晃、轉身，腳都不動、腳底貼著樹皮），
   腿中間的關節一律往後彎；跳的時候腿先蹬直、腳最後才離開樹枝，空中收在肚子下面，再先伸出去踩住。
   全部在「休息座標」裡算（臉朝 +z、左邊 +x、還沒套 root／lift 的移動和放大），所以貓頭鷹把身體拉高變瘦時腳也不會跑掉 */
const _T = new THREE.Matrix4(), _iv = new THREE.Matrix4(), _p = V(), _qb = Qn(), _qr = Qn(), _qw = Qn(), _g1 = V(), _g2 = V(), _g3 = V(), _g4 = V()
// 每種鳥量一次：腳掌底、每根腳趾每一節的底面（相對腳踝，休息姿勢），用來把腳趾彎到貼住樹皮
const GRIPS = new Map()
function gripOf(mesh, feet, toes, mq, key) {
  let D = GRIPS.get(key); if (D) return D
  const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, nm = mesh.skeleton.bones.map((b) => b.name), by = {}
  for (let i = 0; i < si.count; i++) { let b = 0, w = 0; for (let k = 0; k < 4; k++) { const x = sw.getComponent(i, k); if (x > w) { w = x; b = si.getComponent(i, k) } } if (/^(foot|toe)/.test(nm[b])) (by[nm[b]] ??= []).push(i) }
  D = feet.map((F, li) => {
    const low = (ix, d, n, m, ax) => {   // 沿著 d 切 n 段，每段拿最低的 m 個點
      const P = (ix ?? []).map((i) => mesh.localToWorld(mesh.getVertexPosition(i, V())).sub(F.ank)); if (!P.length) return []
      const u = P.map((p) => p.dot(d)), a = Math.min(...u), b = Math.max(...u) + 1e-9, B = Array.from({ length: n }, () => []); P.forEach((p, i) => B[Math.floor((u[i] - a) / (b - a) * n)].push(p)); return B.map((q) => {
        q.sort((x, y) => x.y - y.y); if (!ax || q.length < 2 * m) return q.slice(0, m)
        let w0 = 1e9, w1 = -1e9; for (const p of q) { const w = p.dot(ax); w0 = Math.min(w0, w); w1 = Math.max(w1, w) } if (w1 - w0 < 2 * (q.at(-1).y - q[0].y)) return q.slice(0, m)
        const c = (w0 + w1) / 2; return [...q.filter((p) => p.dot(ax) < c).slice(0, m), ...q.filter((p) => p.dot(ax) >= c).slice(0, m)]   // 有些模型兩根腳趾共用一串骨頭（黃鸝、星鴉、黑翅鳶）：兩根都要量
      })
    }
    const T = toes[li].map((tt) => {
      const n = tt.axis.clone().applyQuaternion(mq).normalize(), d = V(0, -1, 0).cross(n), seg = tt.chain.map((b) => low(by[b], d, 5, 2, n))
      return { n, J: tt.chain.map((b) => F.B[b].getWorldPosition(V()).sub(F.ank)), P: seg.map((s) => s.flat()), root: seg[0]?.[0] ?? [] }
    })
    return { T, pad: [...low(by['foot' + F.sd], V(0, 0, 1), 4, 3).flat(), ...T.flatMap((q) => q.root)] }
  })
  GRIPS.set(key, D); return D
}
export const perchFor = (name) => name !== 'wbwood2-rig'   // 大赤啄木在樹幹上用的是專門生成的攀樹姿勢模型，腿本來就對，不要動
export class PerchLegs {
  /* o：{ root, lift, inner, rig, hp（Hopper）, br（env.branch）, toes（左右腳的腳趾，birds.js toesOf）, grip（平常抓多緊）, name } */
  constructor(o) {
    o = { ...o, toes: o.toes.map((l) => l.map((tt) => tt.chain ? tt : { ...tt, chain: [tt.a, tt.b] })) }   // 線上那份的 toesOf 沒有 chain（只有兩節），補上
    Object.assign(this, o)
    const { root, lift, inner, rig } = o, B = rig.bones, P = (n) => B[n].getWorldPosition(V())
    inner.updateMatrix(); this.i0 = inner.matrix.clone(); this.i1 = this.i0.clone().invert(); this.iq = inner.quaternion.clone(); this.ip = inner.position.clone()
    rig.reset(); root.updateMatrixWorld(true)
    this.feet = ['L', 'R'].map((sd, li) => {
      const th = B['thigh' + sd], sh = B['shin' + sd], ft = B['foot' + sd], hip = P('thigh' + sd), hock = P('shin' + sd), ank = P('foot' + sd), [hipv, hv] = plan0(th, hip, hock)
      const d1 = hock.clone().sub(hip), d2 = ank.clone().sub(hock), L1 = d1.length(), L2 = d2.length()
      const ref = V(-1, 0, 0), fr = (d) => { const a = d.clone().normalize(), n = ref.clone().addScaledVector(a, -ref.dot(a)).normalize(); return basisQ(a, n, Qn()) }
      const u = ank.clone().sub(hip).normalize(), bd = d1.clone().addScaledVector(u, -d1.dot(u)), bl = bd.length()
      const up = []; for (let b = th.parent; b && b !== inner; b = b.parent) up.push(b)
      return { sd, li, th, sh, ft, up, L1, L2, L: L1 + L2, Lv: hv.distanceTo(hipv) + ank.distanceTo(hv), vl: th.parent.worldToLocal(hipv.clone()), c1: fr(d1).invert().multiply(quatOf(th, Qn())), c2: fr(d2).invert().multiply(quatOf(sh, Qn())), qft: quatOf(ft, Qn()), splay: clamp(bd.x / Math.max(bl, 1e-6), -0.35, 0.35) * ss(bl / (L1 + L2), 0.01, 0.06),
        ank, v0: ank.clone().sub(hipv), a: { p: V(), q: Qn(), y: 0 }, b: { p: V(), q: Qn(), y: 0 }, pos: V(), qo: Qn() }
    })
    this.L = (this.feet[0].Lv + this.feet[1].Lv) / 2; this.ready = false; this.fly = false; this.pen = clamp(0.02 * this.L, 0.0008, 0.003)
    // 腳趾：量底面、記每一節怎麼轉（跟 birds.js curlToes 同一條軸）
    let mesh = null; rig.model.traverse((x) => { if (x.isSkinnedMesh && !mesh) mesh = x }); mesh.skeleton.update()
    for (const F of this.feet) F.B = B
    const mq = rig.model.getWorldQuaternion(Qn()), D = gripOf(mesh, this.feet, o.toes, mq, mesh.geometry.uuid + '|' + rig.model.scale.x.toFixed(4))
    this.feet.forEach((F, li) => {
      F.g = D[li]; F.toe = o.toes[li].map((tt) => tt.chain.map((n) => ({ b: B[n], ax: tt.axis.clone().applyQuaternion(B[n].userData.inv).normalize() })))
      const c0 = o.toes[li].map((tt) => { const m = tt.chain.length, g = o.grip ?? 0.4; return m <= 2 ? [g * 0.6, g * 0.9].slice(0, m) : tt.chain.map(() => g * 1.5 / m) })
      for (const s of [F.a, F.b]) s.c = c0.map((q) => q.slice()); F.cc = c0
    })
    // 離樹皮多遠：直的細枝（草莖）、雀榕的枝條只知道頂線的高度，自己補一個粗細
    const br = o.br, r = br.r ?? 0; this.gap = r ? (x, y, z) => Math.hypot(y - br.top(x) + r, z - (br.z?.(x) ?? 0)) - r : br.gap
  }
  // 這隻腳放在 (x, y, z)、腳掌朝 q：每根腳趾彎多少才剛好貼住樹皮（UE 版 Tools/rest95/legs/anim.py 的做法：從翹起來開始往下彎，碰到就停）
  curl(F, k, x, y, z, q, out) {
    const G = this.gap, lim = -this.pen, near = (P, J, n, a, o) => { let g = 9; for (const p of P) { _g1.copy(p).sub(J).applyAxisAngle(n, a).add(o).multiplyScalar(k).applyQuaternion(q); const e = G(x + _g1.x, y + _g1.y, z + _g1.z); if (e < g) g = e } return g }
    F.g.T.forEach((t, i) => {
      const m = t.J.length, c = out[i], o = _g2.copy(t.J[0]); let S = 0
      for (let j = 0; j < m; j++) {
        const lo = j ? -15 * D2R : -25 * D2R, hi = j ? 58 * D2R : 48 * D2R, nx = j + 1 < m
        const f = (a) => { let g = near(t.P[j], t.J[j], t.n, S + a, o); if (nx) { _g3.copy(t.J[j + 1]).sub(t.J[j]).applyAxisAngle(t.n, S + a).add(o); g = Math.min(g, near(t.P[j + 1], t.J[j + 1], t.n, S + a - 12 * D2R, _g3)) } return g }
        let a = lo, g = f(lo), best = lo, bg = g
        if (g < lim) { for (let e = lo + 0.14; e <= hi; e += 0.14) { const v = f(e); if (v > bg) { bg = v; best = e } } for (let e = lo - 0.1; bg < lim && e > lo - 0.55; e -= 0.1) { const v = f(e); if (v > bg) { bg = v; best = e } } a = best }   // 一開始就碰到（樹枝那裡鼓起來）：再張開一點，不行就挑離最遠的
        else { let b = lo; while (b < hi) { const e = Math.min(hi, b + 0.14); if (f(e) < lim) { let p = b, r = e; for (let n = 0; n < 4; n++) { const u = (p + r) / 2; if (f(u) < lim) r = u; else p = u } b = p; break } b = e } a = b }
        c[j] = a; if (nx) { _g4.copy(t.J[j + 1]).sub(t.J[j]).applyAxisAngle(t.n, S + a); o.add(_g4) } S += a
      }
    })
  }
  // 這隻腳現在的樣子（腳踝 P、腳掌 Q、腳趾 F.cc）離樹皮最近多少
  clear(F, k, P, Q) {
    let g = 9; const G = this.gap, on = (v) => { v.multiplyScalar(k).applyQuaternion(Q); const e = G(P.x + v.x, P.y + v.y, P.z + v.z); if (e < g) g = e }
    for (const q of F.g.pad) on(_g1.copy(q))
    F.g.T.forEach((t, i) => { const o = _g2.copy(t.J[0]); let S = 0; for (let j = 0; j < t.J.length; j++) { S += F.cc[i][j]; for (const p of t.P[j]) on(_g1.copy(p).sub(t.J[j]).applyAxisAngle(t.n, S).add(o)); if (j + 1 < t.J.length) o.add(_g4.copy(t.J[j + 1]).sub(t.J[j]).applyAxisAngle(t.n, S)) } })
    return g
  }
  // 站在枝條的 s、臉朝 h：這隻腳的腳踝在哪、腳掌朝哪（obj 座標）
  settle(F, s, h, o) {
    const k = this.root.scale.x, br = this.br, c = Math.cos(h), n = Math.sin(h), a = F.ank.x * k, b = F.ank.z * k
    let d = wrap(h); if (Math.abs(d) > Math.PI / 2) d = wrap(h - Math.PI)
    const yw = h - d * 0.4 * (1 - ss(Math.abs(d), 0.7, 1.3)), y0 = br.top(s) + F.ank.y * k   // 腳掌盡量跟樹枝垂直（抓得住）
    let x = s + a * c + b * n, z = (br.z?.(s) ?? 0) - a * n + b * c, y = y0
    if (br.r && br.r < 0.12 * F.Lv) { x = s + Math.sign(F.ank.x) * 0.13 * F.Lv * k * (c >= 0 ? 1 : -1); z = br.z?.(x) ?? 0; y = br.top(x) + F.ank.y * k }   // 很細的草莖：兩隻腳一前一後都抓在莖上
    else if (br.z && br.side && Math.abs(d) < 1.2) z = lerp(z, br.z(x), 0.55)   // 往樹枝正上方靠
    o.q.setFromAxisAngle(_up, yw)
    const sl = (br.top(x + 0.02) - br.top(x - 0.02)) / 0.04; if (Math.abs(sl) > 0.01) o.q.premultiply(_qw.setFromUnitVectors(_up, _p.set(-sl, 1, 0).normalize()))   // 樹枝斜的：腳掌跟著斜
    if (this.gap && F.g.pad.length) {
      for (let i = 0; i < 4; i++) { let g = 9; for (const q of F.g.pad) { _p.copy(q).multiplyScalar(k).applyQuaternion(o.q); g = Math.min(g, this.gap(x + _p.x, y + _p.y, z + _p.z)) } y += clamp(-(g + this.pen), -0.08, 0.05) }   // 腳掌剛好壓進樹皮一點點
      this.curl(F, k, x, y, z, o.q, o.c)
    }
    o.p.set(x, y, z); o.y = y - y0; return o
  }
  /* 每格最後呼叫（身體、root、lift 都擺好之後） */
  pose(dt) {
    const { root, lift, inner, hp } = this, k = root.scale.x, h = root.rotation.y, [fl, fr] = this.feet
    if (hp.hopping) {
      if (!this.fly) {
        if (!this.ready) for (const F of this.feet) this.settle(F, hp.s0, h, F.b)
        this.fly = this.ready = true; for (const F of this.feet) { F.a.p.copy(F.b.p); F.a.q.copy(F.b.q); F.a.y = F.b.y; F.b.c.forEach((q, i) => q.forEach((v, j) => { F.a.c[i][j] = v })); this.settle(F, hp.s1, hp.wantH, F.b) }
        const c = Math.cos(hp.wantH); this.first = (fl.ank.x - fr.ank.x) * c * (hp.s1 - hp.s0) >= 0 ? 0 : 1   // 靠前進方向那隻腳先動
      }
    } else {
      if (this.fly) { this.fly = false; this.ps = hp.s; this.ph = hp.wantH }
      if (!this.ready || this.sc !== k || Math.abs(hp.s - this.ps) > 0.015 || Math.abs(wrap(hp.wantH - this.ph)) > 0.02) { this.ready = true; this.ps = hp.s; this.ph = hp.wantH; for (const F of this.feet) this.settle(F, hp.s, hp.wantH, F.b) }
    }
    this.sc = k
    const u = this.fly ? hp.k : 1, e = ss(u), ym = (fl.b.y + fr.b.y) / 2
    lift.position.y += (this.fly ? lerp((fl.a.y + fr.a.y) / 2, ym, e) : ym) / k
    // T：休息座標 → obj 座標
    const T = () => { root.updateMatrix(); lift.updateMatrix(); inner.updateMatrix(); _T.multiplyMatrices(root.matrix, lift.matrix).multiply(inner.matrix).multiply(this.i1); _iv.copy(_T).invert(); _qr.copy(root.quaternion).multiply(lift.quaternion).invert() }
    T()
    for (const F of this.feet) { _p.copy(F.th.position); _g1.copy(F.vl); _qb.identity(); for (const b of F.up) { _p.multiply(b.scale).applyQuaternion(b.quaternion).add(b.position); _g1.multiply(b.scale).applyQuaternion(b.quaternion).add(b.position); _qb.premultiply(b.quaternion) } F.H = (F.H ?? V()).copy(_p).applyQuaternion(this.iq).add(this.ip); F.Hv = (F.Hv ?? V()).copy(_g1).applyQuaternion(this.iq).add(this.ip); (F.qp ??= Qn()).copy(this.iq).multiply(_qb) }
    if (!this.fly) {   // 站著：腿搆不到就把身體放低一點點
      let need = 0; for (const F of this.feet) { _p.copy(F.b.p).applyMatrix4(_iv); const x = _p.x - F.H.x, z = _p.z - F.H.z; need = Math.max(need, F.H.y - _p.y - Math.sqrt(Math.max((0.997 * F.L) ** 2 - x * x - z * z, (0.3 * F.L) ** 2))) }
      if (need > 0) { lift.position.y -= Math.min(need, 0.3 * this.L); T() }
    }
    for (const F of this.feet) {
      const P = F.pos, Q = F.qo; let wa = 0, wb = 1
      if (!this.fly) { P.copy(F.b.p); Q.copy(F.b.q) }
      else {
        const lead = F.li === this.first, sw = ss(u, 0.3, 0.72); wa = lead ? 1 - ss(u, 0.07, 0.30) : 1 - ss(u, 0.10, 0.34); wb = lead ? ss(u, 0.50, 0.90) : ss(u, 0.56, 0.97)
        // 空中：收在肚子下面，先往後、再往前伸
        P.copy(F.v0).multiplyScalar(0.60); P.z += F.Lv * lerp(-0.24, 0.20, sw); P.add(F.Hv).applyMatrix4(_T)
        Q.copy(_qr).invert().multiply(_qw.setFromAxisAngle(XAX, lerp(0.95, -0.2, sw)))
        if (u < 0.5) { P.lerp(F.a.p, wa); Q.slerp(F.a.q, wa) } else { P.lerp(F.b.p, wb); Q.slerp(F.b.q, wb) }
      }
      const wt = clamp(1 - wa - wb, 0, 1); const cu = wt * lerp(-0.2, 0.62, ss(wt, 0.45, 1)); F.toe.forEach((ch, i) => ch.forEach((s, j) => { const a = F.cc[i][j] = F.a.c[i][j] * wa + F.b.c[i][j] * wb + cu; s.b.quaternion.copy(s.b.userData.rest).multiply(_qw.setFromAxisAngle(s.ax, a)) }))   // 腳趾：抓著的樣子 → 先張開 → 空中收起 → 張開 → 新的地方抓住
      if (this.fly && this.gap) { const g = this.clear(F, k, P, Q); if (g < -this.pen) P.y += Math.min(-this.pen - g, 0.5 * F.Lv * k) }   // 不可以穿過樹枝：抬高一點
      const H = F.H; _p.copy(P).applyMatrix4(_iv); _qw.copy(_qr).multiply(Q)   // 換回休息座標
      const D0 = _d.subVectors(_p, H).length(), un = _u.copy(_d).multiplyScalar(1 / Math.max(D0, 1e-6)), D = clamp(D0, Math.abs(F.L1 - F.L2) * 1.02 + 1e-6, (this.fly ? 0.985 : 0.9995) * F.L)
      const bk = _b.set(F.splay, 0, -1); bk.addScaledVector(un, -bk.dot(un)).normalize()
      const x = (F.L1 * F.L1 - F.L2 * F.L2 + D * D) / (2 * D), y = Math.sqrt(Math.max(F.L1 * F.L1 - x * x, 0)); _k.copy(un).multiplyScalar(x).addScaledVector(bk, y)
      const a1 = _e.copy(_k).normalize(), a2 = _f.copy(un).multiplyScalar(D).sub(_k).normalize(); _n.crossVectors(bk, un).normalize()
      const Q1 = basisQ(a1, _n, _q1).multiply(F.c1), Q2 = basisQ(a2, _n, _q2).multiply(F.c2)
      F.th.quaternion.copy(F.qp).invert().multiply(Q1); F.sh.quaternion.copy(_q3.copy(Q1).invert().multiply(Q2)); F.ft.quaternion.copy(_q3.copy(Q2).invert().multiply(_q4.copy(_qw).multiply(F.qft)))
      F.miss = D0 - D
    }
  }
}

/* ---------- 划水（花嘴鴨倒立）：腳掌的位置、方向都不動，中間看得到的關節翻到尾巴那一側（真的鳥只會往後彎；跟 UE 版一樣） ---------- */
const _h0 = V(), _h1 = V(), _h2 = V(), _h3 = V(), _h4 = V(), _hq = Qn(), _hp = Qn(), _hw = Qn(), _hf = Qn()
export function hockBack(rig, sd) {
  const B = rig.bones, T = B['thigh' + sd], K = B['shin' + sd], F = B['foot' + sd]; if (!T || !K || !F || !B.tail) return
  B.body.updateWorldMatrix(true, true)
  const h = T.getWorldPosition(_h0), q = K.getWorldPosition(_h1), a = F.getWorldPosition(_h2), u = _h3.subVectors(a, h).normalize(); F.getWorldQuaternion(_hf)
  const m = _h4.subVectors(q, h), pr = m.clone().addScaledVector(u, -m.dot(u)), back = B.tail.getWorldPosition(V()).sub(h); back.addScaledVector(u, -back.dot(u))
  if (pr.dot(back) >= 0) return   // 本來就在後面
  const d1 = m.clone().normalize(), d2 = V().subVectors(a, q).normalize(); q.addScaledVector(pr, -2)   // 對著「腿根到腳踝」那條線翻過去，兩段的長度不變
  const aim = (b, from, to) => { b.getWorldQuaternion(_hw); b.parent.getWorldQuaternion(_hp).invert(); b.quaternion.copy(_hp.multiply(_hq.setFromUnitVectors(from, to)).multiply(_hw)); b.updateWorldMatrix(false, true) }
  aim(T, d1, V().subVectors(q, h).normalize()); K.updateWorldMatrix(true, true)
  aim(K, V().subVectors(F.getWorldPosition(V()), K.getWorldPosition(V())).normalize(), V().subVectors(a, K.getWorldPosition(V())).normalize())
  F.quaternion.copy(F.parent.getWorldQuaternion(_hp).invert().multiply(_hf))
}
