// 2026-12-14 環山空中步道寫實版（跟 UE 版同一套：birdwatch-unreal/Tools/walkway/build_walkway.py 的 JS 版）
// 炭灰烤漆鋼構（C 型側板、縱樑、工字橫樑、圓柱＋混凝土基座、方管斜撐＋錨定鋼板＋螺栓）、橫鋪木棧板（shader 畫板子）、夾玻璃欄杆＋扁鋼立柱＋木扶手
// 輸入：S＝路徑取樣 [{th, y, ri, ro, len, outCut}]、sup＝支撐（同 structures.js buildRamp 的算法）
import * as THREE from 'three'

// 每種材質一個收集器；面的方向一律朝「外」（離給定的中心點遠的那側），法線自己算
class Acc {
  constructor() { this.P = []; this.U = []; this.I = []; this.n = 0 }
  v(p, u = 0, w = 0) { this.P.push(p.x, p.y, p.z); this.U.push(u, w); return this.n++ }
  quad(a, b, c, d, center) {   // a b c d 是頂點索引；依中心翻面
    if (center) {
      const P = this.P, q = (i) => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])
      const A = q(a), B = q(b), D = q(d), n = B.clone().sub(A).cross(D.clone().sub(A))
      const mid = A.clone().add(q(c)).multiplyScalar(0.5)
      if (n.dot(mid.sub(center)) < 0) { this.I.push(a, d, c, a, c, b); return }
    }
    this.I.push(a, b, c, a, c, d)
  }
  geo() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2))
    g.setIndex(this.I); g.computeVertexNormals(); return g
  }
}

export function buildWalkwayGeo(S, sup, MTN, TH, GH = 1.08) {
  const A = { deck: new Acc(), steel: new Acc(), rail: new Acc(), glass: new Acc(), concrete: new Acc(), bolt: new Acc() }
  const N = S.length - 1, ks = [...Array(N + 1).keys()]
  const P = (k, r, dy) => { const s = S[k]; return new THREE.Vector3(MTN.x + r * Math.cos(s.th), s.y + dy, MTN.z + r * Math.sin(s.th)) }
  const R = (k, b) => (typeof b === 'string' ? S[k][b] : b)
  const UP = new THREE.Vector3(0, 1, 0)
  const frame = (k) => { const th = S[k].th, rad = new THREE.Vector3(Math.cos(th), 0, Math.sin(th)); return { rad, tan: new THREE.Vector3().crossVectors(UP, rad).normalize(), up: UP } }

  // 沿路掃一個剖面 prof＝[[基準('ri'|'ro'|數字), dr, dy]]；每條邊自己一組頂點（邊跟邊之間是硬邊、沿路是平滑）
  function sweep(acc, prof, ks, closed = true, uvfn = null) {
    const n = prof.length, E = closed ? n : n - 1
    for (let i = 0; i < E; i++) {
      const j = (i + 1) % n, row = []
      for (const k of ks) {
        const a = P(k, R(k, prof[i][0]) + prof[i][1], prof[i][2]), b = P(k, R(k, prof[j][0]) + prof[j][1], prof[j][2])
        const ua = uvfn ? uvfn(k, i) : [0, 0], ub = uvfn ? uvfn(k, j) : [0, 0]
        row.push([acc.v(a, ua[0], ua[1]), acc.v(b, ub[0], ub[1])])
      }
      for (let t = 0; t < ks.length - 1; t++) {
        let center = null
        if (closed) {   // 剖面中心（這一點）
          const k = ks[t]; let r = 0, y = 0
          for (const p of prof) { r += R(k, p[0]) + p[1]; y += p[2] }
          center = P(k, r / n, y / n)
        }
        acc.quad(row[t][0], row[t + 1][0], row[t + 1][1], row[t][1], center)
      }
    }
  }
  function box(acc, c, ax, ay, az) {
    const F = [[ax, ay, az], [ax.clone().negate(), ay, az.clone().negate()], [ay, az, ax], [ay.clone().negate(), az.clone().negate(), ax], [az, ax, ay], [az.clone().negate(), ax.clone().negate(), ay]]
    for (const [n, u, w] of F) {
      const f = c.clone().add(n), vs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => acc.v(f.clone().addScaledVector(u, a).addScaledVector(w, b)))
      acc.quad(vs[0], vs[1], vs[2], vs[3], c)
    }
  }
  function tube(acc, a, b, r, seg = 12, rect = null) {
    const d = b.clone().sub(a), z = d.clone().normalize()
    let x = new THREE.Vector3().crossVectors(z, UP); if (x.length() < 1e-3) x = new THREE.Vector3().crossVectors(z, new THREE.Vector3(1, 0, 0))
    x.normalize(); const y = new THREE.Vector3().crossVectors(z, x)
    const pts = rect ? [[-rect[0], -rect[1]], [rect[0], -rect[1]], [rect[0], rect[1]], [-rect[0], rect[1]]] : [...Array(seg)].map((_, i) => [r * Math.cos(2 * Math.PI * i / seg), r * Math.sin(2 * Math.PI * i / seg)])
    const m = pts.length, mid = a.clone().add(b).multiplyScalar(0.5)
    if (rect) {   // 方管：每面獨立頂點（硬邊）
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m, o = (p, q) => p.clone().addScaledVector(x, q[0]).addScaledVector(y, q[1])
        acc.quad(acc.v(o(a, pts[i])), acc.v(o(a, pts[j])), acc.v(o(b, pts[j])), acc.v(o(b, pts[i])), mid)
      }
    } else {      // 圓管：共用頂點（平滑）
      const ia = pts.map((q) => acc.v(a.clone().addScaledVector(x, q[0]).addScaledVector(y, q[1]))), ib = pts.map((q) => acc.v(b.clone().addScaledVector(x, q[0]).addScaledVector(y, q[1])))
      for (let i = 0; i < m; i++) { const j = (i + 1) % m; acc.quad(ia[i], ia[j], ib[j], ib[i], mid) }
    }
    for (const [c, sgn] of [[a, -1], [b, 1]]) {   // 封口（扇形），法線朝管子外（a 端朝 -z、b 端朝 +z）
      const cc = acc.v(c), ring = pts.map((q) => c.clone().addScaledVector(x, q[0]).addScaledVector(y, q[1]))
      const ri = ring.map((p) => acc.v(p))
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m, n = ring[i].clone().sub(c).cross(ring[j].clone().sub(c))
        if (n.dot(z) * sgn >= 0) acc.I.push(cc, ri[i], ri[j]); else acc.I.push(cc, ri[j], ri[i])
      }
    }
  }

  // ---------- 步道本體 ----------
  sweep(A.deck, [['ri', 0, 0], ['ro', 0, 0], ['ro', 0, -0.045], ['ri', 0, -0.045]], ks, true, (k, i) => [(i === 1 || i === 2) ? S[k].ro - S[k].ri : 0, S[k].len])
  for (const [side, sg] of [['ri', -1], ['ro', 1]]) {
    const t = 0.008 * sg   // 外面那面在 ri−0.008／ro+0.008：LED 燈條（ri−0.012）貼在側板外 4 mm
    sweep(A.steel, [[side, t, 0.04], [side, 0, 0.04], [side, 0, -0.38], [side, t, -0.38]], ks)
    sweep(A.steel, [[side, t, -0.38], [side, -0.09 * sg, -0.38], [side, -0.09 * sg, -0.365], [side, t, -0.365]], ks)
    sweep(A.steel, [[side, t, 0.04], [side, -0.03 * sg, 0.04], [side, -0.03 * sg, 0.028], [side, t, 0.028]], ks)
  }
  for (const [side, off] of [['ri', 0.7], ['ro', -0.7]]) sweep(A.steel, [[side, off - 0.06, -0.05], [side, off + 0.06, -0.05], [side, off + 0.06, -0.31], [side, off - 0.06, -0.31]], ks)
  let nxt = 0
  for (const k of ks) {   // 工字橫樑每 1.2 m
    if (S[k].len < nxt) continue
    nxt = S[k].len + 1.2
    const { rad, tan, up } = frame(k), s = S[k], hw = (s.ro - s.ri) / 2 - 0.015, c = P(k, (s.ri + s.ro) / 2, -0.4)
    box(A.steel, c.clone().addScaledVector(up, 0.08), rad.clone().multiplyScalar(hw), tan.clone().multiplyScalar(0.05), up.clone().multiplyScalar(0.008))
    box(A.steel, c.clone().addScaledVector(up, -0.08), rad.clone().multiplyScalar(hw), tan.clone().multiplyScalar(0.05), up.clone().multiplyScalar(0.008))
    box(A.steel, c, rad.clone().multiplyScalar(hw), tan.clone().multiplyScalar(0.0045), up.clone().multiplyScalar(0.08))
  }

  // ---------- 欄杆 ----------
  const startK = ks.find((k) => S[k].y - S[0].y > 0.6)
  const runs = (cond) => { const out = []; let cur = []; for (let k = startK; k <= N; k++) { if (cond(k)) cur.push(k); else if (cur.length) { out.push(cur); cur = [] } } if (cur.length) out.push(cur); return out.filter((r) => r.length > 2) }
  for (const [side, sg, cond] of [['ri', 1, () => true], ['ro', -1, (k) => !S[k].outCut]]) {
    for (const run of runs(cond)) {
      const o = 0.06 * sg
      sweep(A.glass, [[side, o, 0.1], [side, o, GH - 0.02]], run, false)
      sweep(A.rail, [[side, o - 0.045, GH + 0.005], [side, o + 0.045, GH + 0.005], [side, o + 0.045, GH + 0.045], [side, o + 0.035, GH + 0.058], [side, o - 0.035, GH + 0.058], [side, o - 0.045, GH + 0.045]], run)
      sweep(A.steel, [[side, o - 0.014, GH - 0.04], [side, o + 0.014, GH - 0.04], [side, o + 0.014, GH + 0.005], [side, o - 0.014, GH + 0.005]], run)
      sweep(A.steel, [[side, o - 0.03, 0], [side, o + 0.03, 0], [side, o + 0.03, 0.11], [side, o - 0.03, 0.11]], run)
      let nx = 0
      for (const k of run) {
        if (S[k].len < nx) continue
        nx = S[k].len + 1.5
        const { rad, tan, up } = frame(k), r = S[k][side] + o
        box(A.steel, P(k, r, GH / 2), rad.clone().multiplyScalar(0.035), tan.clone().multiplyScalar(0.006), up.clone().multiplyScalar(GH / 2))
        for (const hy of [0.3, GH - 0.25]) box(A.bolt, P(k, r, hy), rad.clone().multiplyScalar(0.022), tan.clone().multiplyScalar(0.03), up.clone().multiplyScalar(0.03))
      }
    }
  }

  // ---------- 支撐 ----------
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2])
  const anchor = (at, th) => {
    const rad = new THREE.Vector3(Math.cos(th), 0, Math.sin(th)), tan = new THREE.Vector3().crossVectors(UP, rad).normalize()
    box(A.steel, at.clone().addScaledVector(rad, 0.02), rad.clone().multiplyScalar(0.02), tan.clone().multiplyScalar(0.25), UP.clone().multiplyScalar(0.25))
    for (const dt of [-0.18, 0.18]) for (const dz of [-0.18, 0.18]) {
      const b = at.clone().addScaledVector(tan, dt).addScaledVector(UP, dz)
      tube(A.bolt, b.clone().addScaledVector(rad, 0.03), b.clone().addScaledVector(rad, 0.075), 0.028, 6)
    }
  }
  const hw0 = (S[0].ro - S[0].ri) / 2
  for (const sp of sup) {
    const rad = new THREE.Vector3(Math.cos(sp.th), 0, Math.sin(sp.th)), tan = new THREE.Vector3().crossVectors(UP, rad).normalize()
    if (sp.type === 'col') {
      const cap = V(sp.cap); cap.y -= TH + 0.15
      box(A.steel, cap.clone().addScaledVector(UP, 0.1), rad.clone().multiplyScalar(hw0 * 0.92), tan.clone().multiplyScalar(0.08), UP.clone().multiplyScalar(0.012))
      box(A.steel, cap.clone().addScaledVector(UP, -0.1), rad.clone().multiplyScalar(hw0 * 0.92), tan.clone().multiplyScalar(0.08), UP.clone().multiplyScalar(0.012))
      box(A.steel, cap, rad.clone().multiplyScalar(hw0 * 0.92), tan.clone().multiplyScalar(0.006), UP.clone().multiplyScalar(0.1))
      for (const cl of sp.cols) {
        const g = new THREE.Vector3(cl.x, cl.gy, cl.z), t = new THREE.Vector3(cl.x, cap.y - 0.11, cl.z)
        tube(A.steel, g.clone().addScaledVector(UP, 0.25), t, 0.11, 20)
        tube(A.concrete, g.clone().addScaledVector(UP, -0.3), g.clone().addScaledVector(UP, 0.22), 0.38, 24)
        box(A.steel, g.clone().addScaledVector(UP, 0.235), new THREE.Vector3(0.24, 0, 0), new THREE.Vector3(0, 0, 0.24), UP.clone().multiplyScalar(0.015))
        for (const dx of [-0.17, 0.17]) for (const dz of [-0.17, 0.17]) tube(A.bolt, g.clone().add(new THREE.Vector3(dx, 0.25, dz)), g.clone().add(new THREE.Vector3(dx, 0.3, dz)), 0.022, 6)
        box(A.steel, t.clone().addScaledVector(UP, 0.01), new THREE.Vector3(0.17, 0, 0), new THREE.Vector3(0, 0, 0.17), UP.clone().multiplyScalar(0.01))
        for (const s of [-1, 1]) tube(A.steel, t.clone().addScaledVector(UP, -0.7), t.clone().addScaledVector(rad, s * 0.9), 0.045, 10)
      }
    } else if (sp.type === 'brace') {
      for (const b of sp.br) {
        const top = V(b.top), bot = V(b.bot)
        tube(A.steel, top.clone().addScaledVector(UP, -0.02), bot, 0, 4, [0.075, 0.05])
        box(A.steel, top.clone().addScaledVector(UP, -0.03), rad.clone().multiplyScalar(0.12), tan.clone().multiplyScalar(0.1), UP.clone().multiplyScalar(0.012))
        anchor(bot, b.th)
      }
      const top = V(sp.tie.top), bot = V(sp.tie.bot)
      tube(A.steel, top.clone().addScaledVector(UP, -0.02), bot, 0, 4, [0.06, 0.04])
      anchor(bot, sp.tie.th)
    } else if (sp.type === 'hang') {
      for (const [a, b] of sp.rods) {
        const pa = V(a), pb = V(b)
        tube(A.bolt, pa, pb, 0.02, 8)
        tube(A.steel, pa.clone().lerp(pb, 0.45), pa.clone().lerp(pb, 0.55), 0.035, 8)
      }
    }
  }
  return Object.fromEntries(Object.entries(A).map(([k, a]) => [k, a.n ? a.geo() : null]))
}

// ---------- 材質 ----------
const NOISE = `
  float wkH(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float wkN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wkH(i), wkH(i + vec2(1, 0)), f.x), mix(wkH(i + vec2(0, 1)), wkH(i + vec2(1, 1)), f.x), f.y); }
  float wkF(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 4; k++) { s += a * wkN(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }`

// 木棧板：uv＝(橫向公尺, 沿路公尺)；板寬 14.5 cm、縫 6 mm、每片顏色不同、木紋沿板長、中間常走的地方亮一點
export function walkDeckMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0 })
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWk;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvWk = uv;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWk;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wu = vWk.x, wv = vWk.y, bw = 0.145, gap = 0.006;
        float bi = floor(wv / bw), bf = fract(wv / bw) * bw;
        float h = wkH(vec2(bi, 1.3)), h2 = wkH(vec2(bi, 7.9));
        float edgeK = smoothstep(0.0, gap, bf) * smoothstep(bw, bw - gap, bf);
        float g = wkF(vec2(wu * 0.9 + h * 50.0, bf * 55.0 + bi * 3.0)), g2 = wkN(vec2(wu * 6.0 + h * 9.0, bf * 160.0));
        vec3 wood = mix(vec3(0.085, 0.048, 0.026), vec3(0.16, 0.095, 0.052), h);
        vec3 wc = mix(wood, vec3(0.12, 0.105, 0.09), clamp(0.1 + 0.45 * h2, 0.0, 1.0));
        wc *= 0.8 + 0.35 * g + 0.1 * g2;
        float wear = exp(-pow((wu - 2.1) / 0.9, 2.0));
        wc *= 1.0 + 0.12 * wear;
        wc *= 1.0 - 0.3 * smoothstep(0.35, 0.0, min(wu, 4.2 - wu));
        wc *= mix(0.12, 1.0, edgeK);
        diffuseColor.rgb = wc;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = 0.6 - 0.12 * wear + 0.3 * (1.0 - edgeK);')
  }
  m.customProgramCacheKey = () => 'wkDeck'
  return m
}

// 炭灰烤漆鋼：世界座標雜訊讓每段深淺有點不同、朝上的面積灰、垂直面雨痕
export function walkSteelMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 })
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWkW; varying vec3 vWkN;').replace('#include <project_vertex>', `#include <project_vertex>
      vWkW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWkN = normalize(mat3(modelMatrix) * objectNormal);`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWkW; varying vec3 vWkN;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float big = wkF(vWkW.xz * 0.35 + vWkW.y * 0.2);
        float upK = clamp(normalize(vWkN).y, 0.0, 1.0);
        float streak = wkF(vec2((vWkW.x + vWkW.z) * 3.5, vWkW.y * 0.35));
        vec3 sc = vec3(0.032, 0.035, 0.037) * (0.85 + 0.3 * big);
        sc = mix(sc, vec3(0.075, 0.07, 0.06), smoothstep(0.55, 0.95, upK) * (0.35 + 0.4 * big));
        sc *= 1.0 - 0.25 * smoothstep(0.55, 0.8, streak) * (1.0 - upK);
        diffuseColor.rgb = sc;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = 0.42 + 0.2 * big + 0.15 * smoothstep(0.55, 0.95, upK);')
  }
  m.customProgramCacheKey = () => 'wkSteel'
  return m
}
