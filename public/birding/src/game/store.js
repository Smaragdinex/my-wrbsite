// 相機行（店面）：溫室入口外面另外一棟，像美術館門口的商店——遊戲從店裡開始，穿過東邊的玻璃通道才進溫室。
// 外觀跟溫室同一套：白色鋼構、玻璃帷幕、天窗、綠牆（植物牆）、LED 燈條，乾淨的高科技感。
// 北牆：櫃台（中間是發光玻璃展示櫃）＋老闆（會走動的店員，shopkeeper.js，models/owner-rigged.glb）＋身後胡桃木燈箱格櫃；兩個角落：三腳架展示台、相機包櫃，牆上掛鳥類攝影作品（models/store-prints.jpg，ChatGPT 四張拼一張）。
// 南半邊：地毯上一座座展示島（鋼底座＋橡木台面＋玻璃罩＋斜立價格卡）。天花板兩條軌道燈。
// 逛店：走到展示台前面看著它 → 提示名稱、價錢，按 E 打開器材頁（直接跳到那一項）；走到櫃台前 → 按 E 跟老闆說話（賣照片、買器材）。
// 座標（世界）：x 從 STORE.X0（東牆，接通道）到 STORE.X1（西牆，店門口），z ±STORE.HZ，原點在地面
import { t as tr, LANG, FONT_SANS } from '../i18n.js'
import * as THREE from 'three'
import { scatter } from '../plants.js'
import { createDoorSfx } from './door-sfx.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { STORE, inStoreXZ, addCollider, colliders, addStoreBox, storeBoxes } from '../layout.js'
import { BODIES, LENSES } from './camera.js'
import { createShopkeeper } from './shopkeeper.js'

const { X0, CX, R, NWZ, H } = STORE
// 2026-12-07 店改圓形：櫃台區、配件牆、花槽還是照舊方盒子（x -75.6～-88.6、z ±7.5）的座標蓋，蓋完整區搬到圓的北邊／南邊
const X1 = -88.6, HZ = 7.5
const XM = (X0 + X1) / 2
const NDX = CX - (-82.2), NDZ = NWZ - 7.2     // 北邊（櫃台、格櫃、三腳架、相機包）往哪裡搬
const SDX = CX - (-82.1), SDZ = -2.6          // 南邊（花槽、配件牆）
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const COUNTER = { x0: -79.6, x1: -85.6, z: 5.0, h: 1.05, d: 0.75 }
const OWNER = { x: -82.6, z: 6.15 }

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
// 磨石子地板：淺灰底＋細碎石子
const terrazzo = () => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#d9d7d1'; g.fillRect(0, 0, w, h)
  for (let i = 0; i < 2600; i++) {
    const l = 120 + Math.random() * 110, r = 0.8 + Math.random() ** 3 * 4
    g.fillStyle = `rgba(${l},${l * 0.98 | 0},${l * 0.94 | 0},${0.35 + Math.random() * 0.4})`
    g.beginPath(); g.arc(Math.random() * w, Math.random() * h, r, 0, 7); g.fill()
  }
})
// 葉子（植物牆用）：一片有葉脈的橢圓葉，透明底
const leafTex = () => canvasTex(128, 128, (g) => {
  g.translate(64, 64)
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0, 26, 58, 0, 0, 7); g.fill()
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -56); g.lineTo(0, 56); g.stroke()
  g.lineWidth = 1.5
  for (let y = -40; y < 50; y += 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(-22, y - 10); g.moveTo(0, y); g.lineTo(22, y - 10); g.stroke() }
})
// 產品盒：白盒子＋綠色斜帶＋鏡頭圓圈標誌（沒有品牌字）
function packDraw(g, w, h) {
  g.fillStyle = '#f4f4f1'; g.fillRect(0, 0, w, h)
  g.fillStyle = '#2f7d4f'; g.beginPath(); g.moveTo(0, h * 0.62); g.lineTo(w, h * 0.42); g.lineTo(w, h * 0.56); g.lineTo(0, h * 0.76); g.fill()
  g.strokeStyle = '#1f2a24'; g.lineWidth = 7; g.beginPath(); g.arc(w * 0.3, h * 0.3, 30, 0, 7); g.stroke()
  g.lineWidth = 3; g.beginPath(); g.arc(w * 0.3, h * 0.3, 15, 0, 7); g.stroke()
  g.fillStyle = '#1f2a24'; g.fillRect(w * 0.55, h * 0.24, w * 0.32, 8); g.fillRect(w * 0.55, h * 0.32, w * 0.2, 6)
}
function labelDraw(it, state) {
  return (g, w, h) => {
    g.fillStyle = '#f7f8f6'; g.fillRect(0, 0, w, h)
    g.fillStyle = '#2f7d4f'; g.fillRect(0, 0, 10, h)
    g.fillStyle = '#1f2a24'; g.font = `bold 34px ${FONT_SANS}`; g.textBaseline = 'top'
    g.fillText(it.name, 28, 22)
    const own = state.owned.includes(it.id), using = state.bodyId === it.id || state.lensId === it.id
    g.font = `bold 40px ${FONT_SANS}`; g.fillStyle = own ? '#2f7d4f' : '#1f2a24'
    g.fillText(using ? tr('使用中') : own ? tr('已擁有') : it.price ? `$${it.price.toLocaleString()}` : tr('免費'), 28, 78)
    g.font = `24px ${FONT_SANS}`; g.fillStyle = '#5b6a61'
    g.fillText(it.spec, 28, 140)
  }
}

// 2026-11-28 使用者：「到主畫面後可以先載入相機店」。停在標題畫面時先把店裡的檔案抓進瀏覽器快取（網站快取 10 分鐘），
// 網址要跟下面 buildStore 用的一模一樣（含 ?v=），按開始後載店就直接從快取拿
// 2026-11-30 使用者：CC5 版 Irene 設成正式版（tools/cc5-to-glb.py → models/owner-cc5.glb，Draco）；?irene=v6 看舊的第 6 版（owner-rigged.glb）
const OWNER_V6 = new URLSearchParams(location.search).get('irene') === 'v6'
const OWNER_URL = OWNER_V6 ? 'models/owner-rigged.glb' : 'models/owner-cc5.glb'
export function preloadStore() {
  const VER = new URL(import.meta.url).searchParams.get('v') ?? ''
  const urls = [OWNER_URL, ...BODIES.map((b) => `models/camera/body-${b.id}.glb`), ...LENSES.map((l) => `models/camera/lens-${l.id}.glb`), 'models/store-prints.jpg', 'models/store-shell.glb'].map((u) => `${u}?v=${VER}`)
  // 手上的相機（viewmodel.js）和山頂小屋（summit.js）抓的是不帶 ?v 的同一批檔，也一起先抓
  urls.push('models/store-prints.jpg', 'models/hand-grip3.glb', ...BODIES.map((b) => `models/camera/body-${b.id}.glb`), ...LENSES.map((l) => `models/camera/lens-${l.id}.glb`))
  return Promise.all(urls.map((u) => fetch(u).then((r) => r.arrayBuffer()).catch(() => null)))
}
export async function buildStore(scene, state, plantLib, { getSound = () => true } = {}) {
  const VER = new URL(import.meta.url).searchParams.get('v') ?? ''
  const loader = new GLTFLoader()
  const load = (p) => loader.loadAsync(`${p}?v=${VER}`).then((r) => r.scene)
  const shellP = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')).loadAsync(`models/store-shell.glb?v=${VER}`)
  const ownerP = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')).loadAsync(`${OWNER_URL}?v=${VER}`)
  const gear = await Promise.all([...BODIES.map((b) => `models/camera/body-${b.id}.glb`), ...LENSES.map((l) => `models/camera/lens-${l.id}.glb`)].map(load))
  const gearModel = Object.fromEntries([...BODIES, ...LENSES].map((it, i) => [it.id, gear[i]]))
  // 五稜鏡正面銘牌印上型號（跟手上那台一樣的白字）
  for (const b of BODIES) gearModel[b.id].traverse((o) => {
    if (!o.isMesh || o.material.name !== 'Name') return
    const t = canvasTex(512, 128, (x) => {
      x.fillStyle = '#0b0b0c'; x.fillRect(0, 0, 512, 128); x.translate(512, 0); x.scale(-1, 1)
      x.fillStyle = '#e9e9e4'; x.font = 'bold 74px "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'
      x.fillText(b.model.toUpperCase(), 256, 66)
    })
    t.flipY = false; o.material = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 })
  })
  // 2026-11-14 FPS：店裡展示的相機、鏡頭每台幾十個零件＝幾十次 draw call，出生點（店門口）往裡看一格 2,000 多次。
  // 展示用的複本先照材質合併（每台剩 5～10 塊，外觀不變）；gearModel 原檔不動（手上的相機、別的地方還要用零件）
  const showCache = {}
  const showModel = (id) => {
    if (!showCache[id]) {
      const src = gearModel[id]; src.updateMatrixWorld(true)
      const inv = new THREE.Matrix4().copy(src.matrixWorld).invert(), by = new Map(); let cast = false, recv = false
      src.traverse((o) => { if (!o.isMesh || o.isSkinnedMesh) return
        cast ||= o.castShadow; recv ||= o.receiveShadow
        let g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld))
        if (g.index) g = g.toNonIndexed()
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
        if (!g.attributes.normal) g.computeVertexNormals()
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
        g.morphAttributes = {}
        const L = by.get(o.material) || []; L.push(g); by.set(o.material, L) })
      const grp = new THREE.Group()
      try {
        for (const [m, L] of by) { const mg = mergeGeometries(L, false); if (!mg) throw new Error('merge'); const ms = new THREE.Mesh(mg, m); ms.castShadow = cast; ms.receiveShadow = recv; grp.add(ms) }
        showCache[id] = grp
      } catch { showCache[id] = src }
    }
    return showCache[id].clone()
  }

  const g = new THREE.Group()
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f4f5, roughness: 0.45, metalness: 0.5 })
  const panel = new THREE.MeshStandardMaterial({ color: 0xeeecf4, roughness: 0.6, emissive: 0xf3f0fa, emissiveIntensity: 0.2 })   // 2026-12-07 參考圖：白＋一點點淡紫   // 白牆、天花板自己亮一點（不然天花板會反射地面的綠，變成橄欖綠）
  const dark = new THREE.MeshStandardMaterial({ color: 0x3c4246, roughness: 0.35, metalness: 0.8 })
  const grain = (base, line) => canvasTex(256, 256, (x, w, h) => {   // 木紋：直條細紋
    x.fillStyle = base; x.fillRect(0, 0, w, h)
    for (let i = 0; i < 140; i++) { x.strokeStyle = line; x.globalAlpha = 0.05 + Math.random() * 0.12; x.lineWidth = 0.5 + Math.random() * 2; const y = Math.random() * h; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(w * 0.3, y + (Math.random() - 0.5) * 10, w * 0.7, y + (Math.random() - 0.5) * 10, w, y + (Math.random() - 0.5) * 6); x.stroke() }
  })
  // 2026-12-07 參考圖（白＋淡紫的未來感店）：木頭、深灰櫃體都換成珍珠白烤漆（變數名稱沿用）
  const oak = new THREE.MeshStandardMaterial({ color: 0xf5f4f9, roughness: 0.22, metalness: 0.05, emissive: 0xf0eef8, emissiveIntensity: 0.12 })
  const walnut = new THREE.MeshStandardMaterial({ color: 0xeceaf3, roughness: 0.25, metalness: 0.05, emissive: 0xeeebf6, emissiveIntensity: 0.1 })
  const charcoal = new THREE.MeshStandardMaterial({ color: 0xe6e3ee, roughness: 0.3, metalness: 0.1, emissive: 0xe9e6f2, emissiveIntensity: 0.12 })
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9ccce, roughness: 0.3, metalness: 0.85 })
  const glow = new THREE.MeshStandardMaterial({ color: 0xf6f2ff, emissive: 0xeae2ff, emissiveIntensity: 1.1 })
  const glassM = new THREE.MeshStandardMaterial({ color: 0xcfe4ea, transparent: true, opacity: 0.14, roughness: 0.04, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false })
  const caseGlass = new THREE.MeshStandardMaterial({ color: 0xe8f4f6, transparent: true, opacity: 0.2, roughness: 0.02, metalness: 0.2, depthWrite: false })
  const led = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e2, emissiveIntensity: 1.6 })
  led.userData.lamp = [1.2, 2.2]
  const black = new THREE.MeshStandardMaterial({ color: 0x18191a, roughness: 0.45, metalness: 0.5, emissive: 0x0c0d0d, emissiveIntensity: 0.4 })   // 軌道燈的霧黑烤漆
  const cyan = new THREE.MeshStandardMaterial({ color: 0x0b1d22, emissive: 0x4fe3ff, emissiveIntensity: 1.7, roughness: 0.4 })   // 2026-12-07 科技感的青色 LED
  cyan.userData.lamp = [1.4, 2.4]
  const lavM = new THREE.MeshStandardMaterial({ color: 0x1a1226, emissive: 0xc3a2ff, emissiveIntensity: 1.7, roughness: 0.4 })   // 淡紫 LED
  lavM.userData.lamp = [1.4, 2.4]
  const wallM = new THREE.MeshStandardMaterial({ color: 0xf1ecfa, roughness: 0.3, metalness: 0.03, emissive: 0xf1eef9, emissiveIntensity: 0.2 })   // 下半圈實牆
  const geos = { white: [], panel: [], dark: [], led: [], oak: [], walnut: [], charcoal: [], steel: [], glow: [], black: [], cyan: [], lav: [], wall: [] }
  const box = (k, w, h, d, x, y, z) => geos[k].push(new THREE.BoxGeometry(w, h, d).translate(x, y, z))
  const bar = (k, a, b, t = 0.14, t2 = t) => {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length()
    const m = new THREE.Matrix4().lookAt(a, b, Math.abs(d.y) > 0.99 * len ? V(1, 0, 0) : V(0, 1, 0))
    m.setPosition(a.clone().add(b).multiplyScalar(0.5))
    geos[k].push(new THREE.BoxGeometry(t, t2, len).applyMatrix4(m))
  }
  const pane = (pts, mat = glassM) => {
    const pos = []
    for (let i = 1; i < pts.length - 1; i++) pos.push(...pts[0].toArray(), ...pts[i].toArray(), ...pts[i + 1].toArray())
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals()
    const m = new THREE.Mesh(geo, mat); m.renderOrder = 5; g.add(m); return m
  }
  const rect = (a, b, c, d) => pane([a, b, c, d])
  const mats = { white, panel, dark, led, oak, walnut, charcoal, steel, glow, black, cyan, lav: lavM, wall: wallM }
  // 2026-12-07：一段程式蓋的東西（合併前的幾何、子物件、碰撞、店內家具框）整批搬家／轉向
  const mark = () => ({ geo: Object.fromEntries(Object.keys(geos).map((k) => [k, geos[k].length])), kids: g.children.length, cols: colliders.length, sb: storeBoxes.length })
  const xform = (mk, M) => {
    for (const k in geos) for (let i = mk.geo[k] ?? 0; i < geos[k].length; i++) geos[k][i].applyMatrix4(M)
    for (let i = mk.kids; i < g.children.length; i++) g.children[i].applyMatrix4(M)
    const v = V(0, 0, 0)
    for (let i = mk.cols; i < colliders.length; i++) { const c = colliders[i]; v.set(c.x, 0, c.z).applyMatrix4(M); c.x = v.x; c.z = v.z }
    for (let i = mk.sb; i < storeBoxes.length; i++) {
      const b = storeBoxes[i], bb = new THREE.Box3()
      for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) bb.expandByPoint(V(x, 0, z).applyMatrix4(M))
      b.x0 = bb.min.x; b.x1 = bb.max.x; b.z0 = bb.min.z; b.z1 = bb.max.z
    }
  }
  const T = (dx, dz) => new THREE.Matrix4().makeTranslation(dx, 0, dz)
  const leafM = new THREE.MeshStandardMaterial({ map: leafTex(), alphaTest: 0.5, side: THREE.DoubleSide, color: 0x6aa05a, roughness: 0.6 })
  const addTuft = (x, y, z, sz) => {   // 小盆栽的葉子：幾片葉子往外斜
    for (let i = 0; i < 9; i++) {
      const piv = new THREE.Group(); piv.position.set(x, y, z); piv.rotation.set(0, i * 0.7 + Math.random() * 0.3, 0)
      const l = new THREE.Mesh(new THREE.PlaneGeometry(sz * 0.45, sz), leafM); l.position.set(0, sz * 0.45, 0); const t = new THREE.Group(); t.rotation.x = 0.35 + Math.random() * 0.45; t.add(l); piv.add(t); g.add(piv)
    }
  }

  /* ---------- 2026-12-07 使用者：「店變大、用成圓形、像科技感的店」 ---------- */
  // 圓形大廳（半徑 R，圓心 (CX, 0)）：東邊切平接自動門、北邊切平是櫃台後面的展示牆；其他一圈都是玻璃帷幕。
  // 屋頂是淺淺的圓錐，往中間升高到圓形天窗；地板、天花板、牆頂各有一圈青色 LED 環。
  // 櫃台區、配件牆照舊方盒子的座標蓋（HZ 7.5、X1 -88.6），蓋完整區搬到圓的北邊、南邊（xform）
  const clip = (geo) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { if (p.getX(i) > X0) p.setX(i, X0); if (p.getZ(i) > NWZ) p.setZ(i, NWZ) } geo.computeVertexNormals(); return geo }
  const P = (a, y = 0, r = R) => V(CX + r * Math.cos(a), y, r * Math.sin(a))
  const CH = Math.sqrt(R * R - (X0 - CX) ** 2)   // 東牆半寬（≈4.3）
  const NCH = Math.sqrt(R * R - NWZ * NWZ)       // 北牆半寬（≈7.3）
  const A_E = Math.acos((X0 - CX) / R), A_N0 = Math.asin(NWZ / R), A_N1 = Math.PI - A_N0
  const RH = 1.5, RO = 3.2                        // 屋頂往中間升高 1.5 m、天窗半徑
  const roofY = (r) => H + RH * (R - r) / (R - RO)
  /* 2026-12-07 使用者「地板、上面柱子都用 Blender 做」：地板（白磁磚＋不鏽鋼收邊）、柱子、牆頂環樑、屋頂肋、天窗環 → models/store-shell.glb（tools/store-shell.py）
     地板底下另外墊一塊白色厚板（glb 的地板是一層面，從店外低的地方看才不會穿幫） */
  {
    const shell = (await shellP).scene
    shell.position.set(CX, 0, 0)
    shell.traverse((o) => {
      if (!o.isMesh) return
      o.receiveShadow = true; o.castShadow = o.name !== 'floor'
      if (o.name === 'floor') { o.material.map = null; o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveIntensity = 0.1;   /* 12-07 使用者：地板不要方形線 → 不貼磁磚圖，整片無縫 */ o.material.roughness = 0.06; o.material.color.setHex(0xeee9f8) }   // 乾淨的白、有一點反光
      if (o.material.name === 'shell_white') { o.material.emissive = new THREE.Color(0xf4f4f0); o.material.emissiveIntensity = 0.15 }   // 跟天花板一樣自己亮一點，背光那面不會發灰
    })
    g.add(shell)
    const base = new THREE.Mesh(clip(new THREE.CylinderGeometry(R + 0.1, R + 0.1, 0.28, 160, 1).translate(CX, -0.12, 0)), panel); base.receiveShadow = true; g.add(base)
  }
  for (const r of [3.0, 6.6]) {   // 地板嵌的 LED 環
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.035, r + 0.035, 160).rotateX(-Math.PI / 2), r > 5 ? lavM : cyan)
    ring.position.set(CX, 0.034, 0); ring.renderOrder = 3; g.add(ring)
  }
  /* 玻璃帷幕：東、北兩段以外的圓弧 */
  const gq = [], WY = 3.8
  for (const [a0, a1] of [[A_E, A_N0], [A_N1, 2 * Math.PI - A_E]]) {
    const n = Math.max(1, Math.round((a1 - a0) * R / 1.35))
    for (let i = 0; i <= n; i++) {
      const u = a0 + (a1 - a0) * i / n
      // 2026-12-07 參考圖：窗只在上面（WY 以上一圈高窗），下面是白色實牆
      if (!(i % 4 === 0 || i === n)) bar('dark', P(u, WY), P(u, H), 0.05, 0.08)   // 高窗的細分隔條（每 4 格一根的白柱在 store-shell.glb）
      if (i === n) break
      const v = a0 + (a1 - a0) * (i + 1) / n
      gq.push([P(u, WY), P(v, WY), P(v, H), P(u, H)])
      bar('wall', P(u, WY / 2, R - 0.02), P(v, WY / 2, R - 0.02), 0.16, WY)          // 實牆
      bar('white', P(u, WY, R - 0.06), P(v, WY, R - 0.06), 0.3, 0.06)               // 窗台
      bar('lav', P(u, WY - 0.05, R - 0.215), P(v, WY - 0.05, R - 0.215), 0.025, 0.025)   // 窗台下一條淡紫燈
      bar('cyan', P(u, 0.06, R - 0.11), P(v, 0.06, R - 0.11), 0.025, 0.025)            // 牆腳一條青光（地板反光）
      bar('cyan', P(u, H - 0.2, R - 0.1), P(v, H - 0.2, R - 0.1), 0.05, 0.02)      // 環樑（glb）底下凹槽裡的 LED
      bar('cyan', P(u, H - 0.1, R + 0.075), P(v, H - 0.1, R + 0.075), 0.02, 0.07)   // 環樑外面也一圈（從公園看得到）
    }
  }
  {
    const pos = []
    for (const [a, b, c, d] of gq) pos.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray())
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals()
    const m = new THREE.Mesh(geo, glassM); m.renderOrder = 5; g.add(m)
  }
  /* 屋頂：淺圓錐（白色，底下有放射狀的肋）＋中間圓形天窗 */
  const roofM = panel.clone(); roofM.side = THREE.DoubleSide
  const yb = roofY(R + 0.3), hh = H + RH - yb
  const roof = new THREE.Mesh(clip(new THREE.CylinderGeometry(RO, R + 0.3, hh, 160, 1, true).translate(CX, yb + hh / 2, 0)), roofM)
  roof.receiveShadow = true; roof.castShadow = true; g.add(roof)
  { const sky = new THREE.Mesh(new THREE.CircleGeometry(RO, 64).rotateX(Math.PI / 2), glassM); sky.position.set(CX, H + RH, 0); sky.renderOrder = 5; g.add(sky) }
  for (const [r, t] of [[RO, 0.07], [6.2, 0.035], [9.2, 0.035]]) {   // 天花板 LED 環（天窗邊一圈粗的）
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 160).rotateX(Math.PI / 2), r === 6.2 ? lavM : cyan); ring.position.set(CX, r === RO ? H + RH - 0.22 : roofY(r) - 0.14, 0); g.add(ring)
  }
  /* 東牆（接溫室）：中間是自動門，兩邊窄窄一段白牆，上面玻璃 */
  const DW = 4.0, EAVE = 3.4, RIDGE = 4.5
  for (const s of [-1, 1]) {
    box('panel', 0.3, H, CH - DW + 0.1, X0 + 0.15, H / 2, s * (DW + (CH - DW + 0.1) / 2))
    pane([V(X0, EAVE, s * DW), V(X0, RIDGE, 0), V(X0, H, 0), V(X0, H, s * DW)])
  }
  bar('white', V(X0 - 0.05, H - 0.15, -CH), V(X0 - 0.05, H - 0.15, CH), 0.3, 0.4)
  bar('cyan', V(X0 + 0.2, H - 0.1, -CH), V(X0 + 0.2, H - 0.1, CH), 0.07, 0.03)

  /* ---------- 東牆開口：往溫室的自動門 ---------- */
  // 兩片玻璃推拉門（中間對開，往兩邊滑進固定玻璃前面），上面一條門楣＋馬達箱，兩面各一顆感應器（關著紅燈、開門綠燈）。
  // 人走到門口 3 公尺內就開，離開 1.5 秒後慢慢關；關著的時候擋人（動態碰撞點），開到七成以上才讓人過。
// 動作照真的自動門：開得快、關得慢，起步加速、快到底減速，最後幾公分用很慢的「緩衝」靠上去；關到一半有人來會減速再反開。
// 停下來時門片在滾輪上晃一下。聲音在 door-sfx.js（馬達、皮帶、啟動繼電器、到底的撞擊聲）。
  const DOOR_Y = 2.6, LEAF_W = 1.4, LEAF_H = 2.55, OPEN = 1.36, DX = X0 - 0.12
  box('oak', 0.2, 0.26, DW * 2, X0, DOOR_Y + 0.13, 0)                              // 門楣
  box('oak', 0.2, 0.24, 5.8, X0 - 0.2, DOOR_Y + 0.14, 0)                          // 馬達箱（店內那面）
  pane([V(X0, DOOR_Y + 0.26, -DW), V(X0, DOOR_Y + 0.26, DW), V(X0, EAVE, DW), V(X0, RIDGE, 0), V(X0, EAVE, -DW)])   // 門楣上的固定玻璃
  for (const s of [-1, 1]) {
    rect(V(X0, 0.02, s * OPEN), V(X0, 0.02, s * DW), V(X0, DOOR_Y, s * DW), V(X0, DOOR_Y, s * OPEN))                 // 兩邊固定玻璃
    bar('dark', V(X0, 0, s * OPEN), V(X0, DOOR_Y, s * OPEN), 0.07, 0.07)
    bar('dark', V(X0, 0.03, s * OPEN), V(X0, 0.03, s * DW), 0.08, 0.06)
    for (const sz of [0.06, 0.14]) box('white', 0.05, 0.004, 0.9, X0 - 0.03, 1.0 + sz, s * (OPEN + 1.3))   // 固定玻璃上的防撞貼條
    addCollider(X0 - 0.05, s * 1.75, 0.32, 9); addCollider(X0 - 0.05, s * 2.4, 0.32, 9); addCollider(X0 - 0.05, s * 3.0, 0.32, 9)
  }
  const sensM = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff3a2a, emissiveIntensity: 1.2 })
  for (const sx of [X0 - 0.33, X0 + 0.12]) {
    box('dark', 0.08, 0.06, 0.26, sx, DOOR_Y - 0.03, 0)
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.018, 0.04), sensM); lamp.position.set(sx + (sx < X0 ? -0.045 : 0.045), DOOR_Y - 0.04, 0.08); g.add(lamp)
  }
  const bandM = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, roughness: 0.6, side: THREE.DoubleSide })
  const sealM = new THREE.MeshStandardMaterial({ color: 0x141617, roughness: 0.85 })
  const stickerM = new THREE.MeshStandardMaterial({ roughness: 0.5, transparent: true, depthWrite: false, map: canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = 'rgba(255,255,255,0.92)'; x.beginPath(); x.arc(w / 2, h / 2, w / 2 - 4, 0, 7); x.fill()
    x.strokeStyle = '#1f6d45'; x.lineWidth = 10; x.beginPath(); x.arc(w / 2, h / 2, w / 2 - 14, 0, 7); x.stroke()
    x.fillStyle = '#1f6d45'; x.textAlign = 'center'
    // 招牌都是「當地字＋英文小字」；英文版只留英文
    if (LANG === 'en') { x.font = '700 36px "Helvetica Neue", Arial, sans-serif'; x.fillText('AUTOMATIC', w / 2, h / 2 + 4); x.font = '600 24px "Helvetica Neue", Arial, sans-serif'; x.fillText('DOOR', w / 2, h / 2 + 42) }
    else {
      x.font = `bold 52px ${FONT_SANS}`; x.fillText(tr('自動門'), w / 2, h / 2 + 4, 180)
      x.font = '600 21px "Helvetica Neue", Arial, sans-serif'; x.fillText('AUTOMATIC DOOR', w / 2, h / 2 + 44)
    }
    x.beginPath(); x.moveTo(w / 2 - 70, h / 2 - 52); x.lineTo(w / 2 - 40, h / 2 - 66); x.lineTo(w / 2 - 40, h / 2 - 38); x.fill()   // ⇆ 箭頭
    x.beginPath(); x.moveTo(w / 2 + 70, h / 2 - 52); x.lineTo(w / 2 + 40, h / 2 - 66); x.lineTo(w / 2 + 40, h / 2 - 38); x.fill()
    x.fillRect(w / 2 - 42, h / 2 - 55, 84, 6)
  }) })
  const leaves = [-1, 1].map((s) => {
    const lf = new THREE.Group(); lf.position.set(DX, 0.03, s * LEAF_W / 2)
    lf.userData.noMerge = true   // 2026-11-17 使用者「一進去就往外跑：玻璃打開了、門框沒動」：門關著停了 3 秒，門框被靜態合併（batch.js）當成不會動的東西；門片整組不合併
    const fr = (w, h, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, w), mats.dark); m.position.set(0, y, z); m.castShadow = true; lf.add(m) }
    fr(0.05, LEAF_H, LEAF_H / 2, -LEAF_W / 2 + 0.025); fr(0.05, LEAF_H, LEAF_H / 2, LEAF_W / 2 - 0.025)
    fr(LEAF_W, 0.06, LEAF_H - 0.03, 0); fr(LEAF_W, 0.1, 0.05, 0)
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(LEAF_W - 0.1, LEAF_H - 0.16), glassM); gl.rotation.y = Math.PI / 2; gl.position.y = LEAF_H / 2 + 0.02; gl.renderOrder = 5; lf.add(gl)
    for (const y of [1.0, 1.06, 1.12]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(LEAF_W - 0.12, 0.025), bandM); b.rotation.y = Math.PI / 2; b.position.set(-0.012, y, 0); lf.add(b) }   // 磨砂防撞帶
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.02), mats.steel); h.position.set(-0.03, 0.95, -s * (LEAF_W / 2 - 0.12)); lf.add(h)          // 手動拉的小把手
    const seal = new THREE.Mesh(new THREE.BoxGeometry(0.035, LEAF_H - 0.1, 0.018), sealM); seal.position.set(0, LEAF_H / 2, -s * (LEAF_W / 2 + 0.006)); lf.add(seal)   // 兩片門中間碰在一起的黑色膠條
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.12), sealM); shoe.position.set(0, -0.015, s * (LEAF_W / 2 - 0.2)); lf.add(shoe)                   // 門底的導引滑塊
    for (const f of [-1, 1]) {   // 「自動門」貼紙，兩面都貼（從店裡看、從通道看都是正的）
      const st = new THREE.Mesh(new THREE.CircleGeometry(0.11, 40), stickerM); st.rotation.y = f * Math.PI / 2; st.position.set(f * 0.004, 1.42, -s * (LEAF_W / 2 - 0.3)); st.renderOrder = 6; lf.add(st)
    }
    g.add(lf); return { lf, s }
  })
  const doorCol = [-1.2, -0.6, 0, 0.6, 1.2].map((z) => { addCollider(DX, z, 0.32, 9); return colliders[colliders.length - 1] })
  const door = { p: 0, v: 0, hold: 0, want: 0, bounce: 0, bt: 9 }   // p：開了幾公尺；v：速度（m/s）
  const doorSfx = createDoorSfx({ getSound })
  const TRAVEL = OPEN + 0.05
  // 店內那面門上原本吊一塊「公園 PARK」指標牌：2026-11-09 使用者要拿掉
  const mat2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.02, 2.6), new THREE.MeshStandardMaterial({ color: 0x2c2f2c, roughness: 0.95 })); mat2.position.set(X0 - 0.95, 0.04, 0); mat2.receiveShadow = true; g.add(mat2)   // 門內腳踏墊
  // 防盜感應門（EAS）：兩根白色立板夾著門口
  for (const s of [-1, 1]) {
    box('white', 0.5, 1.45, 0.05, X0 - 0.75, 0.75, s * 1.55); box('steel', 0.56, 0.04, 0.16, X0 - 0.75, 0.02, s * 1.55)
    box('glow', 0.02, 1.3, 0.055, X0 - 0.52, 0.78, s * 1.55)
    addCollider(X0 - 0.75, s * 1.6, 0.22, 2)
  }
  // 北牆：實心白牆（櫃台後面），圓的北邊切平那一段；上面一塊發光的店名
  box('panel', NCH * 2 + 0.2, H, 0.3, CX, H / 2, NWZ + 0.15)
  {
    const t = canvasTex(2048, 256, (x, w, h) => {
      x.clearRect(0, 0, w, h); x.textBaseline = 'middle'
      x.strokeStyle = '#4fe3ff'; x.lineWidth = 14; x.beginPath(); x.arc(150, h / 2, 82, 0, 7); x.stroke(); x.fillStyle = '#4fe3ff'; x.beginPath(); x.arc(150, h / 2, 34, 0, 7); x.fill()
      x.fillStyle = '#1d2b30'
      if (LANG === 'en') { x.font = '700 130px "Helvetica Neue", Arial, sans-serif'; x.fillText('PHOTO & OPTICS', 290, h / 2 + 6, w - 320) }
      else { x.font = `bold 140px ${FONT_SANS}`; x.fillText(tr('相機行'), 290, h / 2, 520); x.fillStyle = '#3f8fa3'; x.font = '600 74px "Helvetica Neue", Arial, sans-serif'; x.fillText('PHOTO & OPTICS', 860, h / 2 + 8, w - 890) }
    })
    const lg = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.9), new THREE.MeshStandardMaterial({ map: t, transparent: true, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35, roughness: 0.6 }))
    lg.position.set(CX, 4.55, NWZ - 0.02); lg.rotation.y = Math.PI; g.add(lg)
    box('cyan', NCH * 2 - 0.4, 0.04, 0.05, CX, 3.75, NWZ - 0.03)   // 格櫃上面一條 LED
  }

  /* ---------- 店外招牌：朝公園那面（東牆）自動門上方的燈箱，從公園走過來就看得到 ---------- */
  {
    const t = canvasTex(1024, 256, (x, w, h) => {
      x.fillStyle = '#1f2a24'; x.fillRect(0, 0, w, h); x.fillStyle = '#7fd19c'; x.fillRect(0, h - 14, w, 14)
      // 左邊一個鏡頭圓圈標誌
      x.strokeStyle = '#7fd19c'; x.lineWidth = 12; x.beginPath(); x.arc(118, h / 2 - 6, 70, 0, 7); x.stroke()
      x.fillStyle = '#7fd19c'; x.beginPath(); x.arc(118, h / 2 - 6, 30, 0, 7); x.fill()
      x.textBaseline = 'middle'; x.fillStyle = '#fff'
      if (LANG === 'en') { x.font = '700 110px "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'left'; x.fillText('PHOTO & OPTICS', 220, h / 2 - 4, w - 250) }
      else {
        x.font = `bold 120px ${FONT_SANS}`; x.textAlign = 'left'; x.fillText(tr('相機行'), 220, h / 2 - 8, 420)
        x.fillStyle = '#cfe8d8'; x.font = '600 52px "Helvetica Neue", Arial, sans-serif'; x.fillText('PHOTO & OPTICS', 640, h / 2 + 4, w - 660)
      }
    })
    const face = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.75, roughness: 0.5 })
    const SW = 5.6, SH = 1.4, SY = 3.55, sx = X0 + 0.42   // 東牆外面（植物牆板子外緣 X0 + 0.3）再往外一點
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.16, SH, SW), [face, black, black, black, black, black])   // +x 那面（朝公園）是字
    box.position.set(sx, SY, 0); box.castShadow = true; g.add(box)
    for (const z of [-SW / 2 + 0.5, SW / 2 - 0.5]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.06), black); arm.position.set(X0 + 0.27, SY, z); g.add(arm) }   // 固定架
  }

  /* ---------- 植物牆（東牆開口兩邊）＋南牆花槽：用溫室同一批寫實植物模型（plants.js） ---------- */
  // 植物牆：深色底板，前面一株株植物「橫著種」在牆上、往外斜上長（真的植生牆就是這樣），後面一層暗的小葉片補縫
  const real = (name, list) => plantLib?.[name] && scatter(g, plantLib[name], list, { wind: 0 })
  const rq = (rz, ry) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), ry))
  const tint = (l = 1) => new THREE.Color().setHSL(0.25 + Math.random() * 0.05, 0.15, Math.min(1, (0.86 + Math.random() * 0.12) * l))   // 每株顏色乘一點點變化（接近白＝原本貼圖的顏色）
  const mkS0 = mark()
  // 南牆邊一排白色長花槽：上面一層土，種竹芋、火鶴、鳳梨、蕨類（直立的）
  {
    const POT = [['calathea_a', 1.3], ['anthurium_a', 1.25], ['brom', 1.35], ['fern2_b', 1.0], ['calathea_b', 1.6], ['anthurium_b', 1.45]]
    const lists = POT.map(() => [])
    const soil = new THREE.MeshStandardMaterial({ color: 0x2e241b, roughness: 1 })
    for (const [x0, x1] of [[X0 - 0.6, -79.2], [-84.4, X1 + 0.6]]) {
      box('panel', x0 - x1, 0.55, 0.7, (x0 + x1) / 2, 0.275, -HZ + 0.5)
      addStoreBox(x1, x0, -HZ + 0.15, -HZ + 0.85)   // 花槽（植物往外長一點）
      const sm = new THREE.Mesh(new THREE.BoxGeometry(x0 - x1 - 0.08, 0.02, 0.62), soil); sm.position.set((x0 + x1) / 2, 0.545, -HZ + 0.5); sm.receiveShadow = true; g.add(sm)
      let k = 0
      for (let x = x1 + 0.22; x < x0 - 0.15; x += 0.22 + Math.random() * 0.1) {   // 兩排交錯、擠一點，花槽才不會稀稀落落
        const sc = POT[k % POT.length][1] * (0.85 + Math.random() * 0.3)
        lists[k % POT.length].push({ p: V(x, 0.55, -HZ + 0.5 + (k % 2 ? 0.14 : -0.14) + (Math.random() - 0.5) * 0.08), q: rq(0, Math.random() * 6.28), s: V(sc, sc, sc), c: tint(1.05) })
        k += 1 + (Math.random() < 0.3 ? 1 : 0)
      }
    }
    POT.forEach(([n], k) => real(n, lists[k]))
  }

  xform(mkS0, T(SDX, SDZ))   // 花槽搬到圓的南邊

  /* ---------- 櫃台、老闆、身後的燈箱格櫃 ---------- */
  const mkN = mark()
  // 櫃台：深灰櫃體、橡木檯面；正面中間一段是發光的玻璃展示櫃（鏡頭躺著放），兩邊是直條橡木格柵
  const { x0: cx0, x1: cx1, z: cz, h: ch, d: cd } = COUNTER
  const cxm = (cx0 + cx1) / 2, cw = cx0 - cx1, cf = cz - cd / 2      // cf：櫃台正面
  const GX0 = -81.1, GX1 = -84.1                                     // 玻璃展示段
    // 櫃體：兩邊實心，中間展示段挖空（底板、頂板、背板），才看得到裡面的發光層板
  for (const [x0, x1] of [[cx0, GX0], [GX1, cx1]]) box('charcoal', x0 - x1, ch - 0.06, cd - 0.04, (x0 + x1) / 2, (ch - 0.06) / 2, cz + 0.02)
  box('charcoal', GX0 - GX1, 0.16, cd - 0.04, (GX0 + GX1) / 2, 0.08, cz + 0.02)
  box('charcoal', GX0 - GX1, 0.1, cd - 0.04, (GX0 + GX1) / 2, ch - 0.08, cz + 0.02)
  box('charcoal', GX0 - GX1, ch - 0.06, 0.04, (GX0 + GX1) / 2, (ch - 0.06) / 2, cz + cd / 2)
  box('oak', cw + 0.12, 0.06, cd + 0.14, cxm, ch, cz)
  addStoreBox(cx1 - 0.06, cx0 + 0.06, cz - cd / 2 - 0.07, cz + cd / 2 + 0.07)   // 櫃台
  box('charcoal', cw + 0.04, 0.06, cd + 0.02, cxm, 0.03, cz - 0.01)   // 踢腳內縮的陰影
  for (const [x0, x1] of [[cx0, GX0], [GX1, cx1]]) {
    const n = Math.round((x0 - x1) / 0.07)
    for (let i = 0; i < n; i++) box('oak', 0.045, ch - 0.2, 0.035, x0 - 0.035 - i * (x0 - x1 - 0.07) / (n - 1), (ch - 0.2) / 2 + 0.1, cf - 0.02)
  }
  // 展示段：裡面一層發光層板，躺著放鏡頭；前面一片玻璃、上下鋁邊
  box('glow', GX0 - GX1 - 0.06, 0.02, cd - 0.2, (GX0 + GX1) / 2, 0.42, cz)
  box('glow', GX0 - GX1 - 0.06, 0.012, 0.02, (GX0 + GX1) / 2, ch - 0.14, cf + 0.06)   // 上緣往下打的燈條
  box('steel', GX0 - GX1, 0.04, 0.05, (GX0 + GX1) / 2, ch - 0.06, cf - 0.02)
  box('steel', GX0 - GX1, 0.04, 0.05, (GX0 + GX1) / 2, 0.14, cf - 0.02)
  rect(V(GX0, 0.16, cf - 0.03), V(GX1, 0.16, cf - 0.03), V(GX1, ch - 0.08, cf - 0.03), V(GX0, ch - 0.08, cf - 0.03))
  ;['l1', 'l2', 'l3', 'l4', 'l2', 'l1'].forEach((id, k) => {
    const m = showModel(id); m.rotation.y = Math.PI / 2   // 側躺，鏡頭朝 +x
    m.position.set(GX0 - 0.42 - k * 0.45, 0.48, cz - 0.05); g.add(m)
  })
  for (let i = 0; i < 7; i++) addCollider(cx1 + 0.4 + i * (cw - 0.8) / 6, cz, 0.5, ch + 0.2)
  // 檯面上：結帳平板（立架）、刷卡機、一疊產品盒、小盆栽、鏡頭清潔組
  // 2026-11-09 寫實化（使用者：櫃台的螢幕太敷衍）：
  //   結帳平板＝圓角黑邊平板＋鋁合金旋轉立架，螢幕是真的收銀畫面（購物清單、金額、收款鍵、數字鍵）；
  //   刷卡機＝圓角機身、上半小螢幕（感應付款圖示）、下半實體按鍵；收據機＝圓角機身、出紙口、印好字的收據；
  //   另外加一台老闆用的修圖螢幕（薄邊框、鋁腳架），畫面是修圖軟體開著一張鳥照（直方圖、滑桿、底片條）
  const devM = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.3, metalness: 0.2 })
  const aluM = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.28, metalness: 0.9 })
  const scrMat = (tex, k = 1) => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.85 * k, color: 0x202020, roughness: 0.12 })
  const ui = (x, txt, px, py, size, col = '#e9ecef', weight = '500', align = 'left') => { x.font = `${weight} ${size}px ${FONT_SANS}`; x.fillStyle = col; x.textAlign = align; x.fillText(txt, px, py) }
  const rr = (x, px, py, w, h, r, col) => { x.fillStyle = col; x.beginPath(); x.roundRect(px, py, w, h, r); x.fill() }
  const money = (n) => 'NT$ ' + n.toLocaleString('en-US')
  {   // 結帳平板
    const posT = canvasTex(1024, 704, (x, w, h) => {
      x.fillStyle = '#f4f5f7'; x.fillRect(0, 0, w, h)
      x.fillStyle = '#1f2a24'; x.fillRect(0, 0, w, 64); ui(x, tr('相機行'), 28, 42, 28, '#ffffff', '700'); ui(x, '11:42', w - 28, 42, 24, '#cfd8d2', '500', 'right')
      const items = [[LENSES[2], 1], [BODIES[1], 1], [{ name: 'SD 128GB V90' , price: 1290 }, 2], [{ name: 'Lens cleaning kit', price: 450 }, 1]]
      let y = 96, sub = 0
      for (const [it, q] of items) {
        rr(x, 24, y, 600, 92, 10, '#ffffff'); rr(x, 38, y + 12, 68, 68, 8, '#dfe3e6'); x.fillStyle = '#9aa3aa'; x.beginPath(); x.arc(72, y + 46, 20, 0, 7); x.fill(); x.fillStyle = '#5b646b'; x.beginPath(); x.arc(72, y + 46, 11, 0, 7); x.fill()
        ui(x, it.name, 124, y + 40, 24, '#1d2327', '600'); ui(x, `× ${q}`, 124, y + 72, 20, '#6b747b'); ui(x, money((it.price || 2990) * q), 604, y + 56, 24, '#1d2327', '600', 'right')
        sub += (it.price || 2990) * q; y += 104
      }
      rr(x, 648, 88, 352, 592, 14, '#ffffff')
      ui(x, 'Subtotal', 672, 136, 22, '#6b747b'); ui(x, money(sub), 976, 136, 22, '#1d2327', '500', 'right')
      ui(x, 'Tax 5%', 672, 172, 22, '#6b747b'); ui(x, money(Math.round(sub * 0.05)), 976, 172, 22, '#1d2327', '500', 'right')
      x.fillStyle = '#e3e6e8'; x.fillRect(672, 190, 304, 2)
      ui(x, 'Total', 672, 236, 28, '#1d2327', '700'); ui(x, money(Math.round(sub * 1.05)), 976, 236, 30, '#1d2327', '700', 'right')
      for (let k = 0; k < 12; k++) { const cx = 672 + (k % 3) * 104, cy = 262 + Math.floor(k / 3) * 74; rr(x, cx, cy, 96, 64, 10, '#eef0f2'); ui(x, ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'][k], cx + 48, cy + 42, 26, '#2a3136', '600', 'center') }
      rr(x, 672, 568, 304, 88, 14, '#2f7d4f'); ui(x, 'Charge  ' + money(Math.round(sub * 1.05)), 824, 622, 26, '#ffffff', '700', 'center')
    })
    const dev = new THREE.Group(); dev.position.set(-81.7, ch + 0.03, cz - 0.05); dev.rotation.y = 0.15; g.add(dev)   // 螢幕朝老闆（櫃台裡面 +z）：是他在用的；客人從前面看到的是平板背面
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.014, 32), aluM); base.position.y = 0.007; dev.add(base)
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.15, 16), aluM); neck.position.set(0, 0.085, -0.02); neck.rotation.x = -0.25; dev.add(neck)
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 16).rotateZ(Math.PI / 2), aluM); hinge.position.set(0, 0.16, -0.04); dev.add(hinge)
    const head = new THREE.Group(); head.position.set(0, 0.17, -0.02); head.rotation.x = -0.38; dev.add(head)
    const slab = new THREE.Mesh(new RoundedBoxGeometry(0.31, 0.215, 0.011, 3, 0.012), devM); slab.position.set(0, 0.07, 0); head.add(slab)
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.197), scrMat(posT)); scr.position.set(0, 0.07, 0.0058); head.add(scr)
    dev.traverse((m) => { if (m.isMesh) m.castShadow = true })
  }
  {   // 刷卡機
    const padT = canvasTex(256, 512, (x, w, h) => {
      x.fillStyle = '#16181b'; x.fillRect(0, 0, w, h)
      rr(x, 22, 22, w - 44, 200, 10, '#0f2732'); ui(x, 'NT$ 31,437', w / 2, 92, 30, '#ffffff', '700', 'center')
      x.strokeStyle = '#7fd3ff'; x.lineWidth = 5; for (let k = 0; k < 3; k++) { x.beginPath(); x.arc(w / 2 - 30, 160, 16 + k * 13, -0.8, 0.8); x.stroke() }
      ui(x, 'TAP / INSERT', w / 2 + 34, 168, 20, '#bfe9ff', '600', 'center')
      for (let k = 0; k < 12; k++) { const cx = 34 + (k % 3) * 66, cy = 248 + Math.floor(k / 3) * 58; rr(x, cx, cy, 56, 44, 8, k === 9 ? '#b8322a' : k === 11 ? '#2f7d4f' : k === 10 ? '#3a3e44' : '#3a3e44'); ui(x, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '✕', '0', '✓'][k], cx + 28, cy + 31, 22, '#f2f2f2', '600', 'center') }
    })
    const t = new THREE.Group(); t.position.set(-82.25, ch + 0.03, cz - 0.15); t.rotation.y = Math.PI + 0.25; g.add(t)
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.035, 0.17, 3, 0.012), devM); body.position.y = 0.02; body.rotation.x = 0.12; t.add(body)
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.15), scrMat(padT, 0.7)); face.rotation.set(-Math.PI / 2 + 0.12, 0, 0); face.position.set(0, 0.0385, 0); t.add(face)
    body.castShadow = true
  }
  const boxM = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, packDraw), roughness: 0.55 })
  const pack = (w, h, d, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxM); m.position.set(x, y + h / 2, z); m.rotation.y = ry; m.castShadow = true; g.add(m); return m }
  pack(0.2, 0.14, 0.16, -84.5, ch + 0.03, cz - 0.05, 0.2); pack(0.18, 0.12, 0.14, -84.5, ch + 0.17, cz - 0.05, -0.1); pack(0.12, 0.09, 0.1, -84.95, ch + 0.03, cz + 0.1, 0.5)
  box('white', 0.13, 0.12, 0.13, -80.3, ch + 0.09, cz + 0.1)                    // 小盆栽（白盆）
  if (plantLib?.calathea_c) real('calathea_c', [{ p: V(-80.3, ch + 0.15, cz + 0.1), q: rq(0, 0.6), s: V(0.42, 0.42, 0.42), c: tint(1.1) }])   // 白盆裡一小株竹芋
  else addTuft(-80.3, ch + 0.15, cz + 0.1, 0.22)
  box('charcoal', 0.16, 0.06, 0.1, -80.9, ch + 0.06, cz - 0.15)                  // 清潔組：吹球座
  box('oak', 0.035, 0.12, 0.035, -80.95, ch + 0.15, cz - 0.15)

  // 收據機（平板旁邊，吐出一小段紙）、紙袋（櫃台東端，綠色腰帶＋扭繩提把）
  {   // 收據機：圓角機身、前面出紙口，吐出一段印好的收據（彎彎的）
    const rcT = canvasTex(128, 256, (x, w, h) => {
      x.fillStyle = '#fbfbf7'; x.fillRect(0, 0, w, h); ui(x, tr('相機行'), w / 2, 26, 15, '#222', '700', 'center')
      for (let k = 0; k < 9; k++) { x.fillStyle = '#4a4a4a'; x.fillRect(10, 42 + k * 16, 40 + ((k * 37) % 50), 4); x.fillRect(w - 40, 42 + k * 16, 30, 4) }
      x.fillRect(10, 196, w - 20, 2); ui(x, 'TOTAL', 10, 222, 14, '#111', '700'); ui(x, '31,437', w - 10, 222, 14, '#111', '700', 'right')
      for (let k = 0; k < 30; k++) x.fillRect(14 + k * 3.4, 234, k % 3 ? 1.4 : 2.4, 16)   // 條碼
    })
    const pr = new THREE.Group(); pr.position.set(-81.2, ch + 0.03, cz + 0.12); pr.rotation.y = Math.PI; g.add(pr)
    const pb = new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.1, 0.16, 3, 0.02), new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.45 })); pb.position.y = 0.05; pr.add(pb); pb.castShadow = true
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.006, 0.01), devM); slot.position.set(0, 0.085, 0.08); pr.add(slot)
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.15, 1, 8), new THREE.MeshStandardMaterial({ map: rcT, roughness: 0.9, side: THREE.DoubleSide }))
    const pp = paper.geometry.attributes.position; for (let i = 0; i < pp.count; i++) { const v = (pp.getY(i) + 0.075) / 0.15; pp.setZ(i, 0.06 * (1 - v) * (1 - v)); pp.setY(i, pp.getY(i) * 0.9) }   // 從出紙口垂下來、末端往外捲
    paper.geometry.computeVertexNormals(); paper.position.set(0, 0.06, 0.088); paper.rotation.x = -0.15; pr.add(paper)
  }
  {   // 面向客人的修圖螢幕
    const W2 = 1280, H2 = 736
    const cv = document.createElement('canvas'); cv.width = W2; cv.height = H2
    const x = cv.getContext('2d')
    const drawUI = (img) => {
      x.fillStyle = '#1e1f22'; x.fillRect(0, 0, W2, H2)
      x.fillStyle = '#2a2b2f'; x.fillRect(0, 0, W2, 34); ['File', 'Edit', 'Image', 'Layer', 'Filter', 'View', 'Window'].forEach((m, k) => ui(x, m, 16 + k * 74, 23, 15, '#c9ccd1'))
      x.fillStyle = '#26272b'; x.fillRect(0, 34, 46, H2 - 34); for (let k = 0; k < 12; k++) rr(x, 9, 48 + k * 40, 28, 28, 5, k === 3 ? '#3d6fd9' : '#34363b')   // 工具列
      x.fillStyle = '#26272b'; x.fillRect(W2 - 280, 34, 280, H2 - 34)
      // 直方圖
      rr(x, W2 - 268, 46, 256, 120, 6, '#18191c')
      for (const [col, ph] of [['rgba(230,80,80,0.55)', 0], ['rgba(90,200,110,0.55)', 0.9], ['rgba(90,140,240,0.55)', 1.8]]) { x.fillStyle = col; x.beginPath(); x.moveTo(W2 - 262, 162); for (let i = 0; i <= 120; i++) { const t = i / 120; x.lineTo(W2 - 262 + t * 244, 162 - 100 * Math.exp(-((t - 0.45 - ph * 0.08) ** 2) / 0.04) * (0.6 + 0.4 * Math.sin(t * 9 + ph))) } x.lineTo(W2 - 18, 162); x.fill() }
      // 調整滑桿
      ;['Exposure', 'Contrast', 'Highlights', 'Shadows', 'Whites', 'Blacks', 'Texture', 'Clarity', 'Vibrance', 'Saturation'].forEach((nm, k) => {
        const yy = 196 + k * 46, v = [0.56, 0.62, 0.38, 0.66, 0.53, 0.45, 0.6, 0.58, 0.64, 0.52][k]
        ui(x, nm, W2 - 264, yy, 14, '#b9bdc3'); ui(x, (v > 0.5 ? '+' : '') + Math.round((v - 0.5) * 200), W2 - 16, yy, 14, '#b9bdc3', '500', 'right')
        rr(x, W2 - 264, yy + 10, 248, 4, 2, '#45484e'); x.fillStyle = '#e8eaed'; x.beginPath(); x.arc(W2 - 264 + 248 * v, yy + 12, 7, 0, 7); x.fill()
      })
      // 底片條
      x.fillStyle = '#17181a'; x.fillRect(46, H2 - 104, W2 - 326, 104)
      // 照片
      const PX = 70, PY = 52, PW = W2 - 280 - 94, PH = H2 - 104 - 70
      x.fillStyle = '#121314'; x.fillRect(PX - 6, PY - 6, PW + 12, PH + 12)
      if (img) {
        const sw = img.width / 2, sh = img.height / 2
        x.drawImage(img, sw, 0, sw, sh, PX + (PW - PH * 1.5) / 2, PY, PH * 1.5, PH)
        for (let k = 0; k < 8; k++) { const q = k % 4; x.drawImage(img, (q % 2) * sw, Math.floor(q / 2) * sh, sw, sh, 60 + k * 112, H2 - 92, 100, 72); if (k === 1) { x.strokeStyle = '#3d6fd9'; x.lineWidth = 3; x.strokeRect(60 + k * 112, H2 - 92, 100, 72) } }
      }
      ui(x, 'IMG_4127.CR3   ƒ/6.3   1/2000s   ISO 800   600mm', 70, H2 - 112, 14, '#8d9198')
    }
    drawUI(null)
    const monT = new THREE.CanvasTexture(cv); monT.colorSpace = THREE.SRGBColorSpace; monT.anisotropy = 8
    new THREE.ImageLoader().load('models/store-prints.jpg', (img) => { drawUI(img); monT.needsUpdate = true })
    const mon = new THREE.Group(); mon.position.set(-83.35, ch + 0.03, cz - 0.12); mon.rotation.y = -0.12; g.add(mon)   // 朝老闆那邊（他修圖、看客人賣的照片）
    const foot = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.012, 0.18, 2, 0.005), aluM); foot.position.y = 0.006; mon.add(foot)
    const arm = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.3, 0.014, 2, 0.006), aluM); arm.position.set(0, 0.15, -0.05); arm.rotation.x = -0.12; mon.add(arm)
    const panel = new THREE.Group(); panel.position.set(0, 0.36, -0.035); panel.rotation.x = -0.06; mon.add(panel)
    const shell = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.37, 0.022, 3, 0.008), new THREE.MeshStandardMaterial({ color: 0xd9dadc, roughness: 0.35, metalness: 0.7 })); panel.add(shell)
    const bez = new THREE.Mesh(new THREE.PlaneGeometry(0.612, 0.362), devM); bez.position.z = 0.0112; panel.add(bez)
    const ms = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.345), scrMat(monT, 0.9)); ms.position.set(0, 0.006, 0.0115); panel.add(ms)
    mon.traverse((m) => { if (m.isMesh) m.castShadow = true })
  }
  {
    const bagT = canvasTex(256, 256, (x, w, h) => {
      x.fillStyle = '#f3efe6'; x.fillRect(0, 0, w, h); x.fillStyle = '#2f7d4f'; x.fillRect(0, h * 0.55, w, h * 0.12)
      x.fillStyle = '#1f2a24'; x.font = `bold 40px ${FONT_SANS}`; x.textAlign = 'center'; x.fillText(tr('相機行'), w / 2, h * 0.4, w - 24)
    })
    const bm = new THREE.MeshStandardMaterial({ map: bagT, roughness: 0.85 }), hm = new THREE.MeshStandardMaterial({ color: 0xcdbb98, roughness: 0.9 })
    ;[[-79.95, 0.26, -0.12], [-80.2, 0.3, 0.15]].forEach(([x, hh, ry]) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.26, hh, 0.11), bm); b.position.set(x, ch + 0.03 + hh / 2, cz - 0.05); b.rotation.y = ry; b.castShadow = true; g.add(b)
      for (const dz of [-0.035, 0.035]) { const hd = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.006, 5, 12, Math.PI), hm); hd.position.set(0, hh / 2, dz); b.add(hd) }
    })
  }


  // 身後：胡桃木燈箱格櫃 8 欄 × 4 列，每格背板自己發暖光，擺機身／鏡頭／產品盒；下面是抽屜櫃
  const SX0 = -79.3, SX1 = -85.9, SB = HZ - 0.32, SD = 0.42, SY0 = 0.95, SY1 = 3.35, COLS = 8, ROWS = 4
  const cwid = (SX0 - SX1) / COLS, chgt = (SY1 - SY0) / ROWS, sfz = SB - SD   // sfz：格櫃正面
  box('glow', SX0 - SX1, SY1 - SY0, 0.02, (SX0 + SX1) / 2, (SY0 + SY1) / 2, SB - 0.01)
  addStoreBox(SX1 - 0.05, SX0 + 0.05, SB - SD - 0.04, SB)   // 燈箱格櫃＋抽屜櫃
  for (let i = 0; i <= COLS; i++) box('walnut', 0.045, SY1 - SY0 + 0.045, SD, SX0 - i * cwid, (SY0 + SY1) / 2, SB - SD / 2)
  for (let j = 0; j <= ROWS; j++) box('walnut', SX0 - SX1 + 0.045, 0.045, SD, (SX0 + SX1) / 2, SY0 + j * chgt, SB - SD / 2)
  box('walnut', SX0 - SX1 + 0.1, SY0 - 0.02, SD + 0.04, (SX0 + SX1) / 2, (SY0 - 0.02) / 2, SB - SD / 2 - 0.02)   // 下面的抽屜櫃
  for (let i = 0; i < COLS; i++) for (const y of [0.32, 0.68]) {
    box('charcoal', cwid - 0.06, 0.012, 0.01, SX0 - (i + 0.5) * cwid, y + 0.17, sfz - 0.025)   // 抽屜縫
    box('steel', 0.16, 0.018, 0.025, SX0 - (i + 0.5) * cwid, y, sfz - 0.035)                  // 把手
  }
  const cubby = [
    ['b1', 'l1', 'P', 'b2', 'l3', 'b3', 'P', 'l2'],
    ['l3', 'b2', 'l1', 'PP', 'l4', 'l2', 'b1', 'l3'],
    ['P', 'l2', 'b3', 'l1', 'b2', 'P', 'l3', 'b1'],
    ['l4', 'PP', 'l2', 'b1', 'P', 'l1', 'PP', 'l5'],
  ]
  cubby.forEach((row, rj) => row.forEach((id, ci) => {
    const x = SX0 - (ci + 0.5) * cwid, y = SY1 - (rj + 1) * chgt + 0.025, z = SB - SD / 2 - 0.02
    if (id[0] === 'P') {
      pack(0.24, 0.18, 0.2, x - 0.12, y, z, 0.15); if (id === 'PP') pack(0.2, 0.15, 0.17, x + 0.18, y, z, -0.2)
      else pack(0.16, 0.12, 0.13, x + 0.15, y, z, 0.4)
      return
    }
    const m = showModel(id)
    m.scale.setScalar(1.25)    // 格子裡放大一點，從櫃台外面看得清楚
    if (id[0] === 'l') m.rotation.x = Math.PI / 2; else m.rotation.y = Math.PI + 0.35
    // 量大小再擺：立起來放不下（600mm 放大後 76 公分、格子只有 60）就橫躺，鏡頭朝一邊；最後讓它底部貼著層板、置中
    const fit = () => { m.position.set(0, 0, 0); m.updateMatrixWorld(true); return new THREE.Box3().setFromObject(m) }
    let bb = fit()
    if (bb.max.y - bb.min.y > chgt - 0.09) { m.rotation.set(0, Math.PI / 2 + 0.2, 0); bb = fit() }   // 橫躺在層板上、左右方向，稍微斜一點看得到鏡頭前端
    if (bb.max.z - bb.min.z > SD - 0.06) { m.scale.multiplyScalar((SD - 0.06) / (bb.max.z - bb.min.z)); bb = fit() }   // 也不能從格子前面凸出去
    if (bb.max.x - bb.min.x > cwid - 0.08) { m.scale.multiplyScalar((cwid - 0.08) / (bb.max.x - bb.min.x)); bb = fit() }
    m.position.set(x - (bb.min.x + bb.max.x) / 2, y - bb.min.y + 0.002, z - (bb.min.z + bb.max.z) / 2)
    g.add(m)
    box('white', 0.11, 0.045, 0.003, x, y + 0.04, sfz + 0.01)   // 小價格條
  }))
  // 店招：2026-11-08 使用者要求店裡不放（以前在格櫃上面），改掛在店外朝公園那面（見「店外招牌」）

  /* ---------- 牆上的鳥類攝影作品（ChatGPT 畫的四張，一張圖切四格） ---------- */
  const printT = await new THREE.TextureLoader().loadAsync(`models/store-prints.jpg?v=${VER}`)
  printT.colorSpace = THREE.SRGBColorSpace; printT.anisotropy = 8
  const frame = (k, x, y, z, w, ry) => {      // k：第幾張（0 左上、1 右上、2 左下、3 右下）
    const t = printT.clone(); t.repeat.set(0.5, 0.5); t.offset.set((k % 2) * 0.5, k < 2 ? 0.5 : 0); t.needsUpdate = true
    const fg = new THREE.Group(); fg.position.set(x, y, z); fg.rotation.y = ry
    const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, w + 0.08, 0.04), mats.walnut); fr.castShadow = true
    const mt = new THREE.Mesh(new THREE.PlaneGeometry(w, w), new THREE.MeshStandardMaterial({ color: 0xf6f5f0, roughness: 0.9 })); mt.position.z = 0.021
    const ph = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.82, w * 0.82), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 })); ph.position.z = 0.022
    fg.add(fr, mt, ph); g.add(fg)
  }
  // 北牆西段（三腳架展示台上面）、北牆東段（相機包櫃上面）
  frame(0, -86.75, 2.75, HZ - 0.32, 0.8, Math.PI); frame(1, -87.75, 2.75, HZ - 0.32, 0.8, Math.PI)
  frame(2, -77.05, 2.85, HZ - 0.32, 0.8, Math.PI); frame(3, -78.15, 2.85, HZ - 0.32, 0.8, Math.PI)

  /* ---------- 西北角：三腳架展示台 ---------- */
  box('oak', 2.0, 0.12, 0.9, -87.3, 0.06, HZ - 0.85)
  box('glow', 1.96, 0.01, 0.02, -87.3, 0.125, HZ - 1.3)
  // 三腳架照真的做：三節伸縮腳（上粗下細、接頭有扳扣）、橡膠腳墊、中間的三角座、中柱、球型雲台＋快拆板（只展示腳架，上面不放相機）
  // 腳張開的範圍限制在展示台裡（半徑 0.28），腳不會穿出台子、撞牆或打到隔壁那支
  const cylG = (k, a, b, r0, r1 = r0, seg = 10) => {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length()
    const cg = new THREE.CylinderGeometry(r1, r0, len, seg).translate(0, len / 2, 0)
    cg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate(a.x, a.y, a.z)
    geos[k].push(cg)
  }
  const PLAT = 0.12
  const tripod = (x, z, hgt, rot) => {
    const apexY = hgt - 0.24, spread = 0.28
    const apex = V(x, apexY, z)
    cylG('charcoal', V(x, apexY - 0.03, z), V(x, apexY + 0.03, z), 0.055)                     // 三角座
    for (let i = 0; i < 3; i++) {
      const a = rot + i * 2.094, foot = V(x + Math.cos(a) * spread, PLAT + 0.012, z + Math.sin(a) * spread)
      const top = apex.clone().add(V(Math.cos(a) * 0.045, -0.02, Math.sin(a) * 0.045))
      const at = (u) => top.clone().lerp(foot, u)
      cylG('charcoal', top, at(0.4), 0.017, 0.016)                                            // 第一節（最粗）
      cylG('charcoal', at(0.4), at(0.72), 0.0135, 0.0125)
      cylG('charcoal', at(0.72), at(0.985), 0.0105, 0.0095)
      for (const u of [0.4, 0.72]) cylG('steel', at(u - 0.025), at(u + 0.005), u < 0.5 ? 0.021 : 0.017)   // 扳扣
      cylG('dark', at(0.97), foot, 0.016, 0.018)                                             // 橡膠腳墊
      cylG('steel', at(0.03), at(0.11), 0.019)                                               // 腳上方的泡棉握套換成金屬環
    }
    cylG('steel', V(x, apexY - 0.2, z), V(x, hgt, z), 0.012)                                 // 中柱
    cylG('charcoal', V(x, apexY + 0.03, z), V(x, apexY + 0.06, z), 0.03)                     // 中柱鎖環
    cylG('charcoal', V(x, hgt, z), V(x, hgt + 0.025, z), 0.028)                              // 雲台底座
    const ball = new THREE.SphereGeometry(0.03, 16, 12).translate(x, hgt + 0.05, z); geos.steel.push(ball)   // 球
    cylG('charcoal', V(x, hgt + 0.07, z), V(x, hgt + 0.085, z), 0.012)
    box('charcoal', 0.075, 0.016, 0.075, x, hgt + 0.093, z)                                   // 快拆座
    box('dark', 0.06, 0.008, 0.045, x, hgt + 0.105, z)                                        // 快拆板
    box('charcoal', 0.012, 0.03, 0.012, x + 0.045, hgt + 0.05, z)                             // 鎖鈕
  }
  // 一支腳朝牆、兩支朝前（看起來最穩的擺法）；間隔 0.65、腳半徑 0.28 → 隔壁兩支腳尖至少差 17 公分
  tripod(-86.65, HZ - 0.9, 1.4, Math.PI / 2); tripod(-87.3, HZ - 0.9, 1.18, Math.PI / 2); tripod(-87.95, HZ - 0.9, 1.5, Math.PI / 2)
  addCollider(-87.3, HZ - 0.85, 1.0, 1.5); addStoreBox(-88.3, -86.3, HZ - 1.3, HZ - 0.4)   // 三腳架展示台

  /* ---------- 東北角：相機包櫃 ---------- */
  box('walnut', 2.9, 0.04, 0.45, -77.6, 0.5, HZ - 0.55); box('walnut', 2.9, 0.04, 0.45, -77.6, 1.25, HZ - 0.55)
  for (const x of [-76.15, -79.05]) box('walnut', 0.04, 1.3, 0.45, x, 0.65, HZ - 0.55)
  // 相機包：照真的做三種——郵差包（翻蓋＋兩條扣帶＋金屬扣＋皮標＋側邊 D 環掛背帶）、後背包（前袋、拉鍊、側邊壓縮帶、網袋、提把）、
  // 小斜背包（上緣拉鍊、前面小翻蓋）。布料是帆布／尼龍織紋（畫布貼圖＋同一張當凹凸），邊緣有縫線
  {
    const weave = canvasTex(256, 256, (x, w, h) => {
      x.fillStyle = '#ececec'; x.fillRect(0, 0, w, h)   // 底色接近白：貼圖會乘上材質顏色，太灰整個包會變暗
      for (let y = 0; y < h; y += 2) { x.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.06})`; x.fillRect(0, y, w, 1) }
      for (let xx = 0; xx < w; xx += 2) { x.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.05})`; x.fillRect(xx, 0, 1, h) }
      for (let i = 0; i < 1500; i++) { const l = Math.random() < 0.5 ? 0 : 255; x.fillStyle = `rgba(${l},${l},${l},0.05)`; x.fillRect(Math.random() * w, Math.random() * h, 2, 1) }
    })
    weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.repeat.set(3, 3)
    // 翻蓋、前袋：織紋＋離邊緣一點點的一圈虛線縫線
    const stitched = canvasTex(256, 256, (x, w, h) => {
      x.drawImage(weave.image, 0, 0)
      x.strokeStyle = 'rgba(235,228,210,0.85)'; x.lineWidth = 2.2; x.setLineDash([7, 5])
      x.strokeRect(10, 10, w - 20, h - 20)
    })
    const fab = (c) => new THREE.MeshStandardMaterial({ color: c, map: weave, bumpMap: weave, bumpScale: 0.6, roughness: 0.9 })
    const fabS = (c) => new THREE.MeshStandardMaterial({ color: c, map: stitched, bumpMap: weave, bumpScale: 0.6, roughness: 0.9 })
    const web = new THREE.MeshStandardMaterial({ color: 0x1d1f20, map: weave, bumpMap: weave, bumpScale: 1, roughness: 0.8 })   // 尼龍織帶
    const metal = new THREE.MeshStandardMaterial({ color: 0xb9b6ad, roughness: 0.28, metalness: 0.9 })
    const leather = new THREE.MeshStandardMaterial({ color: 0x7a4a2a, roughness: 0.55 })
    const zipM = new THREE.MeshStandardMaterial({ color: 0x141515, roughness: 0.6 })
    const rb = (w, h, d, r, m, x, y, z, grp) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; grp.add(o); return o }
    const tube = (pts, r, m, grp) => { const o = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, r, 6), m); o.castShadow = true; grp.add(o); return o }
    const strapV = (x, y0, y1, z, grp, wd = 0.032) => rb(wd, y0 - y1, 0.005, 0.002, web, x, (y0 + y1) / 2, z, grp)
    const buckle = (x, y, z, grp) => { rb(0.046, 0.034, 0.007, 0.004, metal, x, y, z, grp); rb(0.03, 0.012, 0.009, 0.002, zipM, x, y, z - 0.001, grp) }
    const dRing = (x, y, z, grp) => { const o = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.003, 6, 14), metal); o.position.set(x, y, z); o.rotation.y = Math.PI / 2; grp.add(o) }
    // 背帶：從一邊 D 環出來，往後垂到層板上，再回到另一邊（大部分在包後面）
    const shoulder = (w, h, d, grp) => tube([V(-w / 2 - 0.01, h - 0.035, 0), V(-w / 2 + 0.005, h - 0.05, d / 2 + 0.015), V(-w * 0.3, h * 0.35, d / 2 + 0.035), V(-w * 0.2, 0.012, d / 2 + 0.07), V(w * 0.2, 0.012, d / 2 + 0.07), V(w * 0.3, h * 0.35, d / 2 + 0.035), V(w / 2 - 0.005, h - 0.05, d / 2 + 0.015), V(w / 2 + 0.01, h - 0.035, 0)], 0.009, web, grp)
    const handle = (w, h, grp, z = 0) => tube([V(-w, h - 0.005, z), V(-w * 0.7, h + 0.045, z), V(w * 0.7, h + 0.045, z), V(w, h - 0.005, z)], 0.008, web, grp)
    const zipLine = (pts, grp) => tube(pts, 0.0035, zipM, grp)
    const pull = (x, y, z, grp) => { rb(0.012, 0.02, 0.006, 0.002, metal, x, y, z, grp); rb(0.01, 0.03, 0.004, 0.002, zipM, x, y - 0.025, z - 0.002, grp) }

    const messenger = (c, w, h, d) => {
      const grp = new THREE.Group(), F = -d / 2
      rb(w, h, d, 0.035, fab(c), 0, h / 2, 0, grp)
      rb(w + 0.012, 0.014, d * 0.8, 0.006, fab(c), 0, h + 0.004, -d * 0.08, grp)                 // 翻蓋蓋過頂面
      rb(w + 0.012, h * 0.74, 0.014, 0.006, fabS(c), 0, h - h * 0.37 + 0.008, F - 0.007, grp)   // 翻蓋正面（有縫線）
      for (const sx of [-1, 1]) {
        strapV(sx * w * 0.27, h * 0.5, h * 0.12, F - 0.016, grp)
        buckle(sx * w * 0.27, h * 0.3, F - 0.02, grp)
        dRing(sx * (w / 2 + 0.006), h - 0.035, 0, grp)
        rb(0.02, h * 0.5, d * 0.7, 0.008, fab(c), sx * (w / 2 + 0.008), h * 0.3, 0, grp)        // 側邊口袋
      }
      rb(0.09, 0.038, 0.006, 0.006, leather, 0, h * 0.78, F - 0.016, grp)                         // 皮標
      shoulder(w + 0.03, h, d, grp); handle(0.06, h + 0.012, grp, -d * 0.1)
      return grp
    }
    const backpack = (c, w, h, d) => {
      const grp = new THREE.Group(), F = -d / 2
      rb(w, h, d, 0.06, fab(c), 0, h / 2, 0, grp)
      rb(w * 0.8, h * 0.42, 0.06, 0.03, fabS(c), 0, h * 0.27, F - 0.02, grp)                      // 前袋
      // 主袋拉鍊：沿正面上緣成一個倒 U；前袋拉鍊一條橫的
      zipLine([V(-w / 2 + 0.01, h * 0.55, F - 0.002), V(-w / 2 + 0.03, h - 0.03, F + 0.01), V(0, h + 0.002, F + 0.03), V(w / 2 - 0.03, h - 0.03, F + 0.01), V(w / 2 - 0.01, h * 0.55, F - 0.002)], grp)
      zipLine([V(-w * 0.36, h * 0.45, F - 0.05), V(w * 0.36, h * 0.45, F - 0.05)], grp)
      pull(-w * 0.2, h * 0.43, F - 0.053, grp); pull(w * 0.32, h - 0.06, F + 0.004, grp)
      rb(0.07, 0.03, 0.006, 0.005, leather, 0, h * 0.62, F - 0.002, grp)
      for (const sx of [-1, 1]) {
        for (const yy of [0.35, 0.68]) { rb(0.006, 0.025, d * 0.9, 0.002, web, sx * (w / 2 + 0.002), h * yy, 0, grp); rb(0.008, 0.034, 0.046, 0.004, metal, sx * (w / 2 + 0.006), h * yy, -d * 0.12, grp) }   // 側邊插扣
        rb(0.016, h * 0.3, d * 0.75, 0.006, fab(new THREE.Color(c).multiplyScalar(0.7)), sx * (w / 2 + 0.006), h * 0.17, 0, grp)   // 側邊水壺袋（貼著側面）
      }
      handle(0.05, h, grp, 0.02)
      return grp
    }
    const sling = (c, w, h, d) => {
      const grp = new THREE.Group(), F = -d / 2
      rb(w, h, d, 0.045, fab(c), 0, h / 2, 0, grp)
      zipLine([V(-w / 2 + 0.02, h - 0.02, F + 0.02), V(0, h + 0.002, F + 0.03), V(w / 2 - 0.02, h - 0.02, F + 0.02)], grp)
      pull(w * 0.25, h - 0.03, F + 0.012, grp)
      rb(w * 0.6, h * 0.42, 0.012, 0.006, fabS(c), 0, h * 0.42, F - 0.006, grp)                    // 前面小翻蓋
      buckle(0, h * 0.24, F - 0.014, grp)
      rb(0.06, 0.026, 0.006, 0.005, leather, 0, h * 0.55, F - 0.014, grp)
      for (const sx of [-1, 1]) dRing(sx * (w / 2 + 0.005), h - 0.03, 0, grp)
      shoulder(w + 0.02, h, d, grp)
      return grp
    }
    const Z = HZ - 0.55
    ;[[backpack, 0x2e3335, -76.56, 0.52, 0.32, 0.46, 0.2, 0.12], [messenger, 0x56603f, -77.26, 0.52, 0.44, 0.31, 0.17, -0.06], [messenger, 0x9a7a52, -78.0, 0.52, 0.4, 0.29, 0.16, 0.1],
      [sling, 0x2b3a4d, -78.7, 0.52, 0.28, 0.2, 0.12, -0.12],
      [sling, 0x4a4d4f, -76.6, 1.27, 0.28, 0.2, 0.12, 0.1], [backpack, 0x55603f, -77.33, 1.27, 0.3, 0.45, 0.19, -0.08], [messenger, 0x2f3b4c, -78.25, 1.27, 0.44, 0.32, 0.17, 0.08]]
      .forEach(([mk, c, x, y, w, h, d, ry]) => { const b = mk(c, w, h, d); b.position.set(x, y, Z); b.rotation.y = ry; g.add(b) })
  }
  addCollider(-77.6, HZ - 0.55, 0.7, 1.5); addCollider(-78.4, HZ - 0.55, 0.7, 1.5); addStoreBox(-79.1, -76.1, HZ - 0.8, HZ - 0.3)   // 相機包櫃
  xform(mkN, T(NDX, NDZ))   // 櫃台這一整區搬到圓的北邊（貼著北牆）

  /* ---------- 中間：旋轉展示台（2026-12-07 科技感的主角） ---------- */
  // 白色圓台（上緣、地上各一圈青光）＋往天窗打上去的淡淡光柱；旗艦機身放大浮在台上慢慢轉，外面一圈光環上下飄
  let holo = null
  {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.2, 0.9, 72), oak); ped.position.set(CX, 0.45, 0); ped.castShadow = ped.receiveShadow = true; g.add(ped)
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.03, 72), new THREE.MeshStandardMaterial({ color: 0xe9e4f7, roughness: 0.1, metalness: 0.2 })); top.position.set(CX, 0.915, 0); g.add(top)
    {   // 參考圖：台子側面一圈淡紫天空雲彩的發光帶
      const bandT = canvasTex(1024, 128, (x, w, h) => {
        const gr = x.createLinearGradient(0, 0, w, 0); ['#cbb7ff', '#a9e6ff', '#e7c9ff', '#b3d8ff', '#cbb7ff'].forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c)); x.fillStyle = gr; x.fillRect(0, 0, w, h)
        for (let i = 0; i < 40; i++) { const cx = Math.random() * w, cy = h * (0.3 + Math.random() * 0.5), r = 20 + Math.random() * 40, rg = x.createRadialGradient(cx, cy, 0, cx, cy, r); rg.addColorStop(0, 'rgba(255,255,255,0.7)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = rg; x.fillRect(cx - r, cy - r, 2 * r, 2 * r) }
      })
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.105, 1.165, 0.42, 72, 1, true), new THREE.MeshBasicMaterial({ map: bandT, toneMapped: false })); band.position.set(CX, 0.46, 0); g.add(band)
    }
    for (const [r, y, t] of [[1.03, 0.93, 0.022], [1.24, 0.04, 0.03]]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 120).rotateX(Math.PI / 2), cyan); ring.position.set(CX, y, 0); g.add(ring) }
    const beamT = canvasTex(64, 256, (x, w, h) => { const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); x.fillStyle = gr; x.fillRect(0, 0, w, h) })
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, H + 1.5 - 0.95, 64, 1, true), new THREE.MeshBasicMaterial({ color: 0x4fe3ff, map: beamT, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
    beam.position.set(CX, 0.95 + (H + 1.5 - 0.95) / 2, 0); beam.renderOrder = 7; g.add(beam)
    const spin = new THREE.Group(); spin.position.set(CX, 1.75, 0); spin.userData.noMerge = true; g.add(spin)
    const cam = showModel('b3'); const bb = new THREE.Box3().setFromObject(cam), c = bb.getCenter(V(0, 0, 0)), sz = bb.getSize(V(0, 0, 0))
    const k = 0.95 / Math.max(sz.x, sz.y, sz.z); cam.position.sub(c).multiplyScalar(k); cam.scale.multiplyScalar(k); spin.add(cam)
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.012, 6, 120), cyan); halo.rotation.x = Math.PI / 2 - 0.25; halo.position.set(CX, 2.75, 0); halo.userData.noMerge = true; g.add(halo)
    holo = { spin, halo }
    addCollider(CX, 0, 1.25, 1.0); addStoreBox(CX - 1.2, CX + 1.2, -1.2, 1.2, 1.0)
  }

  const mkS1 = mark()
  /* ---------- 南牆中段：配件牆（洞洞板掛記憶卡、電池、濾鏡…，下面抽屜櫃） ---------- */
  const AX0 = -79.45, AX1 = -84.15, AW = AX0 - AX1, AXM = (AX0 + AX1) / 2, AZ = -HZ + 0.3
  box('charcoal', AW, 0.74, 0.45, AXM, 0.37, AZ + 0.225)
  box('oak', AW + 0.04, 0.04, 0.49, AXM, 0.76, AZ + 0.235)
  for (let i = 0; i < 6; i++) { const x = AX0 - (i + 0.5) * AW / 6; box('steel', 0.18, 0.018, 0.025, x, 0.55, AZ + 0.465); box('dark', AW / 6 - 0.04, 0.008, 0.008, x, 0.38, AZ + 0.452) }
  const pegT = canvasTex(512, 256, (x, w, h) => {
    x.fillStyle = '#f1f2ef'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(40,45,42,0.45)'
    for (let yy = 8; yy < h; yy += 16) for (let xx = 8; xx < w; xx += 16) { x.beginPath(); x.arc(xx, yy, 2.2, 0, 7); x.fill() }
  })
  pegT.wrapS = pegT.wrapT = THREE.RepeatWrapping; pegT.repeat.set(3, 1.6)
  const peg = new THREE.Mesh(new THREE.BoxGeometry(AW, 1.6, 0.04), new THREE.MeshStandardMaterial({ map: pegT, roughness: 0.8, emissive: 0xf4f4f0, emissiveIntensity: 0.12 }))
  peg.position.set(AXM, 1.62, AZ + 0.02); peg.receiveShadow = true; g.add(peg)
  for (const x of [AX0 + 0.03, AX1 - 0.03]) box('walnut', 0.06, 2.0, 0.5, x, 1.42, AZ + 0.25)
  box('walnut', AW + 0.12, 0.06, 0.5, AXM, 2.45, AZ + 0.25)
  {
    const t = canvasTex(1024, 128, (x, w, h) => {
      x.clearRect(0, 0, w, h); x.textBaseline = 'middle'; x.textAlign = 'center'
      if (LANG === 'en') { x.fillStyle = '#2f7d4f'; x.font = '700 68px "Helvetica Neue", Arial, sans-serif'; x.fillText('ACCESSORIES', w / 2, h / 2 + 4) }
      else {
        x.fillStyle = '#2f7d4f'; x.font = `bold 72px ${FONT_SANS}`; x.textAlign = 'right'; x.fillText(tr('配件'), w / 2 - 78, h / 2, w / 2 - 100)
        x.fillStyle = '#5b6a61'; x.font = '600 44px "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'left'; x.fillText('ACCESSORIES', w / 2 - 40, h / 2 + 4)
      }
    })
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.3), new THREE.MeshStandardMaterial({ map: t, transparent: true, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.3 }))
    sm.position.set(AXM, 2.66, AZ + 0.51); g.add(sm)
  }
  // 掛卡：一張 1024×512 的圖畫 8 種配件（4×2 格），每種用 offset 取一格
  const cardT = canvasTex(1024, 512, (x) => {
    const tile = (k, draw, label, sub, col) => {
      const ox = (k % 4) * 256, oy = Math.floor(k / 4) * 256
      x.save(); x.translate(ox, oy)
      x.fillStyle = '#fafaf7'; x.fillRect(4, 4, 248, 248); x.fillStyle = col; x.fillRect(4, 4, 248, 50)
      x.fillStyle = '#d8d8d2'; x.beginPath(); x.ellipse(128, 26, 22, 8, 0, 0, 7); x.fill()   // 掛孔
      x.fillStyle = '#fff'; x.font = 'bold 26px "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'center'; x.fillText(label, 128, 48)
      x.save(); x.translate(128, 140); draw(); x.restore()
      x.fillStyle = '#2b302d'; x.font = `bold 24px ${FONT_SANS}`; x.fillText(sub, 128, 238)
      x.restore()
    }
    tile(0, () => { x.fillStyle = '#20252a'; x.beginPath(); x.moveTo(-40, -55); x.lineTo(25, -55); x.lineTo(40, -40); x.lineTo(40, 55); x.lineTo(-40, 55); x.fill(); x.fillStyle = '#d33'; x.fillRect(-40, -10, 80, 26); x.fillStyle = '#fff'; x.font = 'bold 20px Arial'; x.fillText('128GB', 0, 10) }, 'SD CARD', tr('記憶卡'), '#c0392b')
    tile(1, () => { x.fillStyle = '#1b1d1f'; x.fillRect(-32, -58, 64, 112); x.fillStyle = '#c9a24a'; x.fillRect(-18, -58, 36, 8); x.fillStyle = '#9aa'; x.font = 'bold 15px Arial'; x.fillText('2280mAh', 0, 8) }, 'BATTERY', tr('鋰電池'), '#2c3e50')
    tile(2, () => { x.fillStyle = '#111'; x.beginPath(); x.arc(0, 0, 58, 0, 7); x.fill(); const gr = x.createRadialGradient(-15, -15, 5, 0, 0, 50); gr.addColorStop(0, '#6c6f74'); gr.addColorStop(1, '#202226'); x.fillStyle = gr; x.beginPath(); x.arc(0, 0, 48, 0, 7); x.fill() }, 'ND FILTER', tr('減光鏡'), '#34495e')
    tile(3, () => { x.fillStyle = '#111'; x.beginPath(); x.arc(0, 0, 58, 0, 7); x.fill(); x.fillStyle = '#cfe6f0'; x.beginPath(); x.arc(0, 0, 48, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,0.8)'; x.beginPath(); x.ellipse(-16, -18, 18, 8, -0.7, 0, 7); x.fill() }, 'UV FILTER', tr('保護鏡'), '#2f7d4f')
    tile(4, () => { x.rotate(-0.6); x.fillStyle = '#2b2f33'; x.fillRect(-10, -62, 20, 100); x.fillStyle = '#c3c6c9'; x.fillRect(-10, 38, 20, 14); x.fillStyle = '#e8e4da'; x.beginPath(); x.arc(0, 60, 9, 0, 7); x.fill() }, 'LENSPEN', tr('拭鏡筆'), '#8e6c3a')
    tile(5, () => { x.strokeStyle = '#3d4a3f'; x.lineWidth = 16; x.beginPath(); for (let a = 0; a < 18; a += 0.2) { const r = 12 + a * 2.3; x.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.6) } x.stroke() }, 'STRAP', tr('相機背帶'), '#556b2f')
    tile(6, () => { x.fillStyle = '#141516'; x.beginPath(); x.arc(0, 0, 56, 0, 7); x.fill(); x.strokeStyle = '#3a3c3e'; x.lineWidth = 4; x.beginPath(); x.arc(0, 0, 44, 0, 7); x.stroke(); x.fillStyle = '#9a9c9e'; x.fillRect(-60, -8, 12, 16); x.fillRect(48, -8, 12, 16) }, 'LENS CAP', tr('鏡頭蓋'), '#444')
    tile(7, () => { x.fillStyle = '#1e2124'; x.fillRect(-24, -55, 48, 90); x.fillStyle = '#7fd19c'; x.beginPath(); x.arc(0, -20, 14, 0, 7); x.fill(); x.strokeStyle = '#1e2124'; x.lineWidth = 5; x.beginPath(); x.moveTo(0, 35); x.bezierCurveTo(0, 70, 50, 50, 50, 80); x.stroke() }, 'REMOTE', tr('快門線'), '#7d3c98')
  })
  const cardGeo = new THREE.BoxGeometry(0.2, 0.2, 0.012)
  const cardMs = [...Array(8)].map((_, k) => {
    const t = cardT.clone(); t.repeat.set(0.25, 0.5); t.offset.set((k % 4) * 0.25, k < 4 ? 0.5 : 0); t.needsUpdate = true
    const face = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), back = new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.8 })
    return [back, back, back, back, face, back]
  })
  const PCOLS = 9, prow = [2.3, 1.92, 1.54, 1.16]
  prow.forEach((y, r) => { for (let c = 0; c < PCOLS; c++) {
    const x = AX0 - 0.3 - c * (AW - 0.6) / (PCOLS - 1), k = (c * 3 + r * 5) % 8
    bar('steel', V(x, y + 0.02, AZ + 0.04), V(x, y + 0.04, AZ + 0.27), 0.008)
    for (let n = 0; n < 4; n++) { const cm = new THREE.Mesh(cardGeo, cardMs[k]); cm.position.set(x, y - 0.09, AZ + 0.09 + n * 0.045); cm.rotation.x = 0.05; g.add(cm) }
    box('white', 0.06, 0.02, 0.003, x, y + 0.055, AZ + 0.28)   // 價格夾
  } })
  // 檯面上：濾鏡盒、幾顆鏡頭蓋、一台展示機
  for (let i = 0; i < 5; i++) pack(0.12, 0.03 + (i % 2) * 0.02, 0.12, AX0 - 0.4 - i * 0.18, 0.78, AZ + 0.32, (i - 2) * 0.1)
  pack(0.12, 0.03, 0.12, AX0 - 0.48, 0.81, AZ + 0.32, 0.4)
  { const m = showModel('b1'); m.rotation.y = 0.4; m.position.set(AX1 + 0.7, 0.85, AZ + 0.27); g.add(m) }
  { const m = showModel('l2'); m.rotation.x = Math.PI / 2; m.position.set(AX1 + 1.15, 0.78, AZ + 0.3); g.add(m) }
  for (let x = AX0 - 0.3; x > AX1; x -= 0.75) addCollider(x, AZ + 0.25, 0.4, 3)
  addStoreBox(AX1 - 0.05, AX0 + 0.05, AZ, AZ + 0.55)   // 配件牆＋檯面

  xform(mkS1, T(SDX, SDZ))   // 配件牆搬到圓的南邊

  /* ---------- 門口附近：直立數位看板，輪播鳥照（每 6 秒換一張） ---------- */
  const SIGN = { x: X0 - 1.1, z: -3.3 }
  box('white', 0.14, 1.95, 0.82, SIGN.x, 0.995, SIGN.z); box('steel', 0.5, 0.03, 0.9, SIGN.x, 0.045, SIGN.z)   // 底板要高過地板面（地板頂在 y=0.03），貼齊會閃爍破圖
  const scr = document.createElement('canvas'); scr.width = 448; scr.height = 768
  const scrT = new THREE.CanvasTexture(scr); scrT.colorSpace = THREE.SRGBColorSpace
  const scrM = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.2), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: scrT, emissiveIntensity: 0.9, roughness: 0.15 }))
  scrM.rotation.y = -Math.PI / 2; scrM.position.set(SIGN.x - 0.072, 1.2, SIGN.z); g.add(scrM)
  const caps = [[tr('藍鵲'), 'Taiwan Blue Magpie'], [tr('五色鳥'), 'Taiwan Barbet'], [tr('翠鳥'), 'Common Kingfisher'], [tr('黑面琵鷺'), 'Black-faced Spoonbill']]   // 跟 store-prints.jpg 四格的順序一樣：左上、右上、左下、右下
  let slide = -1
  function drawSlide(k) {
    const x = scr.getContext('2d'), w = scr.width, h = scr.height, im = printT.image, iw = im.width / 2, ih = im.height / 2
    x.fillStyle = '#0f1311'; x.fillRect(0, 0, w, h)
    x.drawImage(im, (k % 2) * iw, (k < 2 ? 0 : 1) * ih, iw, ih, 0, 70, w, w)
    x.fillStyle = '#7fd19c'; x.font = '600 22px "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'left'; x.fillText('BIRD PHOTO OF THE WEEK', 24, 46)
    x.fillStyle = '#fff'; x.font = `bold 52px ${FONT_SANS}`; x.fillText(caps[k][0], 24, w + 140)
    x.fillStyle = '#b9c7be'; x.font = '28px "Helvetica Neue", Arial, sans-serif'; x.fillText(caps[k][1], 24, w + 186)
    x.fillStyle = '#2f7d4f'; x.fillRect(24, h - 92, w - 48, 60); x.fillStyle = '#fff'; x.font = `bold 28px ${FONT_SANS}`; x.fillText(tr('進公園拍拍看 →'), 44, h - 52, w - 88)
    for (let i = 0; i < 4; i++) { x.fillStyle = i === k ? '#fff' : '#4a524d'; x.beginPath(); x.arc(w - 96 + i * 20, 39, 5, 0, 7); x.fill() }
    scrT.needsUpdate = true
  }
  addCollider(SIGN.x, SIGN.z, 0.45, 2.2); addStoreBox(SIGN.x - 0.25, SIGN.x + 0.25, SIGN.z - 0.45, SIGN.z + 0.45)   // 立牌

  // 2026-12-01 使用者：西邊門口旁那一疊（看起來像垃圾桶的購物籃）拿掉——西門已經改成玻璃窗

  // 2026-12-07 全息面板共用（展示島上的小螢幕也用）
  const printImg = await new THREE.ImageLoader().loadAsync(`models/store-prints.jpg?v=${VER}`)
  const quad = (k) => [(k % 2) * printImg.width / 2, (k < 2 ? 0 : 1) * printImg.height / 2, printImg.width / 2, printImg.height / 2]   // 四張鳥照：藍鵲、五色鳥、翠鳥、黑面琵鷺
  const holoM = (tex) => new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
  // 全息面板的底：半透明青色、亮邊、四角括號
  const holoBase = (x, w, h) => {
    x.clearRect(0, 0, w, h)
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(150,235,255,0.42)'); gr.addColorStop(1, 'rgba(190,170,255,0.36)')
    x.fillStyle = gr; x.beginPath(); x.roundRect(4, 4, w - 8, h - 8, 18); x.fill()
    x.strokeStyle = 'rgba(160,245,255,0.95)'; x.lineWidth = 4; x.stroke()
    x.strokeStyle = 'rgba(255,255,255,0.95)'; x.lineWidth = 6
    for (const [cx, cy, sx, sy] of [[14, 14, 1, 1], [w - 14, 14, -1, 1], [14, h - 14, 1, -1], [w - 14, h - 14, -1, -1]]) { x.beginPath(); x.moveTo(cx, cy + sy * 34); x.lineTo(cx, cy); x.lineTo(cx + sx * 34, cy); x.stroke() }
  }
  const bars = (x, x0, y0, w, h, n) => { for (let i = 0; i < n; i++) { const v = 0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.43)); x.fillStyle = 'rgba(170,245,255,0.85)'; x.fillRect(x0 + i * w / n, y0 + h * (1 - v), w / n * 0.55, h * v) } }
  /* ---------- 展示島（可以逛）：深灰鋼底座＋橡木台面＋玻璃罩＋發光壓克力墊＋斜立價格卡 ---------- */
  const items = []
  const spec = (it) => it.af != null ? tr('對焦 {af}s・連拍 {fps} 張/秒', { af: it.af, fps: it.fps }) : `${it.min === it.max ? it.min : it.min + '–' + it.max}mm・f/${it.ap}`
  const place = (it, kind, x, z) => {
    // 先擺器材、量它的大小，玻璃罩照它開：最長的 600mm 立起來 61 公分，以前固定高度會穿出罩子
    const m = showModel(it.id)
    if (kind === 'lens') { m.rotation.x = Math.PI / 2; m.position.set(x, 0.935, z - 0.04) }
    else { m.rotation.y = 0.5; m.position.set(x, 1.01, z - 0.04) }
    m.updateMatrixWorld(true)
    const mb = new THREE.Box3().setFromObject(m), msz = mb.getSize(V(0, 0, 0))
    const tall = Math.max(0.3, mb.max.y - 0.91 + 0.07) - 0.1               // 上面留 7 公分
    const cw = Math.max(0.54, Math.max(msz.x, msz.z) + 0.36)                // 旁邊要放得下產品盒（0.11）還留縫
    geos.oak.push(new THREE.CylinderGeometry(0.3, 0.34, 0.86, 48).translate(x, 0.43, z - 0.04))    // 2026-12-07 參考圖：白色圓柱底座
    geos.cyan.push(new THREE.TorusGeometry(0.37, 0.014, 6, 56).rotateX(Math.PI / 2).translate(x, 0.04, z - 0.04))   // 地上一圈光
    box('cyan', 0.7, 0.012, 0.012, x, 0.858, z + 0.44)                                  // 台面前緣燈條
    box('oak', 0.7, 0.05, 0.84, x, 0.885, z + 0.02)                               // 橡木台面（前面多出來放價格卡）
    box('glow', 0.66, 0.008, 0.8, x, 0.856, z + 0.02)                             // 台面底下一圈光
    box('glow', 0.3, 0.025, 0.3, x, 0.922, z - 0.04)                              // 壓克力發光墊
    const cg = new THREE.Mesh(new THREE.BoxGeometry(cw, tall + 0.1, cw), caseGlass)
    cg.position.set(x, 0.91 + (tall + 0.1) / 2, z - 0.04); cg.renderOrder = 6; g.add(cg)
    box('steel', cw + 0.01, 0.012, cw + 0.01, x, 0.916 + tall + 0.1, z - 0.04)   // 玻璃罩上緣鋁框
    g.add(m)
    pack(0.11, 0.09, 0.09, x + cw / 2 - 0.09, 0.91, z - 0.04 - cw / 2 + 0.1, 0.3)   // 罩子裡角落放個產品盒（貼著罩子內側，不碰到器材）
    // 價格卡：斜立在台面前緣
    const draw = labelDraw({ ...it, spec: spec(it) }, state)
    const t = canvasTex(512, 192, draw)
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.15), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }))
    card.position.set(x, 0.99, z + 0.36); card.rotation.x = -0.55; g.add(card)   // 下緣（中心往下 0.064）要靠在前面那條擋邊上（頂 0.922），太低最下面那行規格會被台面吃掉
    box('charcoal', 0.42, 0.012, 0.06, x, 0.916, z + 0.38)
    {   // 罩子上方一塊斜的全息小螢幕（參考圖右邊那排）：線條圖示＋名字
      const ht = canvasTex(512, 300, (c, w, h) => {
        holoBase(c, w, h); c.strokeStyle = '#eafcff'; c.lineWidth = 6
        if (kind === 'lens') { c.beginPath(); c.roundRect(150, 60, 220, 90, 18); c.stroke(); c.beginPath(); c.ellipse(380, 105, 18, 52, 0, 0, 7); c.stroke() }
        else { c.beginPath(); c.roundRect(170, 70, 180, 110, 16); c.stroke(); c.beginPath(); c.arc(260, 125, 34, 0, 7); c.stroke(); c.strokeRect(200, 50, 50, 20) }
        c.fillStyle = '#ffffff'; c.font = `bold 34px ${FONT_SANS}`; c.textAlign = 'center'; c.fillText(it.name, w / 2, 232, w - 40)
        c.fillStyle = '#c9f6ff'; c.font = '24px "Helvetica Neue", Arial, sans-serif'; c.fillText(spec(it), w / 2, 272, w - 40)
      })
      const hs = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.36), holoM(ht)); hs.position.set(x, 0.91 + tall + 0.1 + 0.42, z + 0.05); hs.rotation.x = -0.3; hs.renderOrder = 9; g.add(hs)
    }
    addCollider(x, z, 0.48, 1.5); { const hw = Math.max(0.35, cw / 2); addStoreBox(x - hw, x + hw, z - 0.04 - Math.max(0.42, cw / 2), z + 0.44) }   // 展示島（台面＋玻璃罩）
    const pitch = state.owned.includes(it.id) ? tr('{name}你已經有了，用得還順手嗎？', { name: it.name }) : tr(kind === 'lens' ? '這支{name}，{spec}，按 E 可以看詳細！' : '這台{name}，{spec}，按 E 可以看詳細！', { name: it.name, spec: spec(it) })
    items.push({ ...it, kind, pitch, pos: V(x, 1.1, z), tex: t, draw: () => { labelDraw({ ...it, spec: spec(it) }, state)(t.image.getContext('2d'), 512, 192); t.needsUpdate = true } })
  }
  // 2026-12-07 圓形店：八座展示島圍著中間的旋轉展示台排一圈（東邊門口、北邊櫃台前面空著），價格卡朝外
  ;[...BODIES.map((b) => [b, 'body']), ...LENSES.map((l) => [l, 'lens'])].forEach(([it, kind], i, all) => {
    const phi = THREE.MathUtils.degToRad(140 + i * (330 - 140) / (all.length - 1)), RI = 5.0
    const mk = mark(); place(it, kind, 0, 0)
    const M = T(CX + RI * Math.cos(phi), RI * Math.sin(phi)).multiply(new THREE.Matrix4().makeRotationY(Math.atan2(Math.cos(phi), Math.sin(phi))))
    xform(mk, M); items[items.length - 1].pos.applyMatrix4(M)
  })

  /* ---------- 2026-12-07 使用者給參考圖（白＋淡紫的未來感相機店）：全息面板、大螢幕、螺旋飄帶、拱形背光層架、圓座椅 ---------- */
  {   // 中間展示台旁邊兩塊浮空面板（朝出生點那邊）：鏡頭剖面＋三種鳥、觀景窗裡的一隻鳥
    const tA = canvasTex(1024, 680, (x, w, h) => {
      holoBase(x, w, h)
      x.fillStyle = '#eafcff'; x.font = '600 30px "Helvetica Neue", Arial, sans-serif'; x.fillText('LENS  ·  600mm f/4  ·  OPTICAL LAYOUT', 40, 58)
      x.strokeStyle = 'rgba(220,250,255,0.95)'; x.lineWidth = 4
      x.beginPath(); x.roundRect(80, 110, 860, 170, 40); x.stroke()                       // 鏡筒
      for (let i = 0; i < 9; i++) { const cx = 150 + i * 88, ry = 70 - Math.abs(i - 2) * 4; x.beginPath(); x.ellipse(cx, 195, 16 + (i % 3) * 6, ry, 0, 0, 7); x.stroke() }   // 鏡片
      x.setLineDash([10, 8]); x.beginPath(); x.moveTo(60, 195); x.lineTo(960, 195); x.stroke(); x.setLineDash([])
      for (let k = 0; k < 3; k++) {   // 三隻鳥的圓形照片
        const cx = 190 + k * 210, cy = 430, r = 88, [sx, sy, sw, sh] = quad([0, 1, 3][k])
        x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip(); x.drawImage(printImg, sx + sw * 0.2, sy + sh * 0.1, sw * 0.6, sh * 0.6, cx - r, cy - r, 2 * r, 2 * r); x.restore()
        x.strokeStyle = '#d8fbff'; x.lineWidth = 5; x.beginPath(); x.arc(cx, cy, r + 4, 0, 7); x.stroke()
      }
      bars(x, 700, 360, 270, 150, 14); bars(x, 40, 560, 940, 80, 40)
    })
    const pA = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.06), holoM(tA)); pA.position.set(CX - 2.3, 2.45, 2.5); pA.rotation.y = -Math.PI / 2 + 0.35; pA.renderOrder = 9; g.add(pA)
    const tB = canvasTex(640, 440, (x, w, h) => {
      holoBase(x, w, h)
      const [sx, sy, sw, sh] = quad(2); x.globalAlpha = 0.85; x.drawImage(printImg, sx + sw * 0.15, sy + sh * 0.1, sw * 0.7, sh * 0.7, 70, 60, 500, 300); x.globalAlpha = 1
      x.strokeStyle = '#ffffff'; x.lineWidth = 5
      for (const [cx, cy, sx2, sy2] of [[200, 130, 1, 1], [440, 130, -1, 1], [200, 290, 1, -1], [440, 290, -1, -1]]) { x.beginPath(); x.moveTo(cx, cy + sy2 * 40); x.lineTo(cx, cy); x.lineTo(cx + sx2 * 40, cy); x.stroke() }   // 對焦框
      x.fillStyle = '#eafcff'; x.font = '600 24px "Helvetica Neue", Arial, sans-serif'; x.fillText('AF ● TRACKING   1/2000  f/5.6  ISO 800', 40, 405)
    })
    const pB = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.65), holoM(tB)); pB.position.set(CX - 2.6, 1.55, 1.05); pB.rotation.y = -Math.PI / 2 + 0.2; pB.renderOrder = 9; g.add(pB)
  }
  // 大螢幕：東北那段牆（從出生點往前看在左前方），左邊一排縮圖、右邊大圖跟門口看板一起輪播
  const bigCv = document.createElement('canvas'); bigCv.width = 1600; bigCv.height = 760
  const bigT = new THREE.CanvasTexture(bigCv); bigT.colorSpace = THREE.SRGBColorSpace; bigT.anisotropy = 8
  function drawBig(k) {
    const x = bigCv.getContext('2d'), w = bigCv.width, h = bigCv.height
    x.fillStyle = '#0e1420'; x.fillRect(0, 0, w, h)
    for (let i = 0; i < 4; i++) { const [sx, sy, sw, sh] = quad(i); x.drawImage(printImg, sx, sy, sw, sh, 30, 30 + i * 178, 250, 160); if (i === k) { x.strokeStyle = '#7ff0ff'; x.lineWidth = 6; x.strokeRect(30, 30 + i * 178, 250, 160) } }
    const [sx, sy, sw, sh] = quad(k); x.drawImage(printImg, sx, sy + sh * 0.12, sw, sh * 0.76, 310, 30, 1260, 700)
    const gr = x.createLinearGradient(0, 560, 0, 730); gr.addColorStop(0, 'rgba(10,14,24,0)'); gr.addColorStop(1, 'rgba(10,14,24,0.75)'); x.fillStyle = gr; x.fillRect(310, 560, 1260, 170)
    x.fillStyle = '#fff'; x.font = `bold 56px ${FONT_SANS}`; x.fillText(caps[k][0], 350, 690)
    x.fillStyle = '#bfefff'; x.font = '32px "Helvetica Neue", Arial, sans-serif'; x.fillText(caps[k][1], 350 + x.measureText(caps[k][0]).width + 40, 690)
    bigT.needsUpdate = true
  }
  {
    const phi = THREE.MathUtils.degToRad(38), d = R - 0.42, W = 4.4, Hs = 2.09
    const scr = new THREE.Group(); scr.position.set(CX + d * Math.cos(phi), 2.05, d * Math.sin(phi)); scr.rotation.y = Math.atan2(-Math.cos(phi), -Math.sin(phi)); g.add(scr)
    const bez = new THREE.Mesh(new RoundedBoxGeometry(W + 0.16, Hs + 0.16, 0.08, 3, 0.05), new THREE.MeshStandardMaterial({ color: 0xf2f0f7, roughness: 0.25 })); bez.position.z = -0.05; scr.add(bez)
    const glowF = new THREE.Mesh(new RoundedBoxGeometry(W + 0.24, Hs + 0.24, 0.02, 3, 0.08), new THREE.MeshBasicMaterial({ color: 0xb9a2ff })); glowF.position.z = -0.1; scr.add(glowF)
    const face = new THREE.Mesh(new THREE.PlaneGeometry(W, Hs), new THREE.MeshBasicMaterial({ map: bigT, toneMapped: false })); face.position.z = -0.005; scr.add(face)
  }
  // 螺旋飄帶：從天窗盤旋下來的半透明彩帶（淡紫→青→粉），慢慢轉
  let ribbon = null
  {
    const tex = canvasTex(1024, 64, (x, w, h) => {
      const gr = x.createLinearGradient(0, 0, w, 0); ['#cdb6ff', '#9fe9ff', '#ffc9ec', '#b9c4ff', '#a8f3ff', '#d9c2ff'].forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c))
      x.fillStyle = gr; x.fillRect(0, 0, w, h)
      const gv = x.createLinearGradient(0, 0, 0, h); gv.addColorStop(0, 'rgba(255,255,255,0.95)'); gv.addColorStop(0.12, 'rgba(255,255,255,0.15)'); gv.addColorStop(0.88, 'rgba(255,255,255,0.15)'); gv.addColorStop(1, 'rgba(255,255,255,0.95)')
      x.globalCompositeOperation = 'lighter'; x.fillStyle = gv; x.fillRect(0, 0, w, h)
    })
    const N = 260, pos = [], uv = [], idx = []
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = t * Math.PI * 3.3, r = 2.75 - 1.1 * t, y = H + RH - 0.45 - 3.0 * t, hw = 0.3 + 0.08 * Math.sin(t * 9)
      for (const s of [-1, 1]) { pos.push(r * Math.cos(a) + s * 0.08 * Math.cos(a), y + s * hw, r * Math.sin(a) + s * 0.08 * Math.sin(a)); uv.push(t, s < 0 ? 0 : 1) }
      if (i < N) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx)
    ribbon = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }))
    ribbon.position.set(CX, 0, 0); ribbon.renderOrder = 8; ribbon.userData.noMerge = true; g.add(ribbon)
  }
  // 拱形背光層架：西邊牆上兩座（出生點左右），裡面放機身、鏡頭
  {
    const archShape = (w, h) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); s.lineTo(-w / 2, 0); return s }
    const backT = canvasTex(256, 512, (x, w, h) => { const gr = x.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, '#e0d0ff'); gr.addColorStop(0.5, '#c4a6ff'); gr.addColorStop(1, '#a9e2ff'); x.fillStyle = gr; x.fillRect(0, 0, w, h); const rg = x.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h * 0.45, w * 0.9); rg.addColorStop(0, 'rgba(255,255,255,0.7)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = rg; x.fillRect(0, 0, w, h) })
    backT.repeat.set(1 / 2.0, 1 / 3.1); backT.offset.set(0.5, 0)
    const backM = new THREE.MeshBasicMaterial({ map: backT, toneMapped: false })
    const frameM = new THREE.MeshStandardMaterial({ color: 0xf6f5fa, roughness: 0.22, metalness: 0.05, emissive: 0xf2effa, emissiveIntensity: 0.12 })
    const SH = [[['b1', 'body'], ['b2', 'body'], ['b3', 'body']], [['l1', 'lens'], ['l2', 'lens'], ['l3', 'lens']], [['l4', 'lens'], ['b2', 'body'], ['l5', 'lens']]]
    for (const [deg, rows] of [[156, SH], [204, [SH[2], SH[0], SH[1]]]]) {
      const mk = mark()
      const outer = archShape(2.5, 3.35); outer.holes.push(archShape(2.0, 3.1))
      const fr = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.42, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 40 }), frameM); fr.position.z = -0.42; fr.castShadow = fr.receiveShadow = true; g.add(fr)
      const back = new THREE.Mesh(new THREE.ShapeGeometry(archShape(2.0, 3.1), 40), backM); back.position.z = -0.4; g.add(back)
      const edge = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.018, 6, 60, Math.PI), lavM); edge.position.set(0, 2.1, 0.0); g.add(edge)
      for (const sx of [-1, 1]) bar('lav', V(sx * 1.0, 0.65, 0), V(sx * 1.0, 2.1, 0), 0.036, 0.036)
      box('oak', 2.0, 0.6, 0.42, 0, 0.3, -0.21)   // 下面的櫃子
      rows.forEach((row, j) => {
        const y = 0.62 + j * 0.62
        if (j) box('oak', 1.96, 0.04, 0.36, 0, y, -0.2)
        box('lav', 1.9, 0.012, 0.012, 0, y - 0.025, -0.02)
        row.forEach(([id, kind], i) => { const m = showModel(id); if (kind === 'lens') { m.rotation.x = Math.PI / 2; m.position.set(-0.6 + i * 0.6, y + 0.025, -0.2) } else { m.rotation.y = 0.35; m.position.set(-0.6 + i * 0.6, y + 0.1, -0.2) } g.add(m) })
      })
      addStoreBox(-1.3, 1.3, -0.45, 0.1)
      const phi = THREE.MathUtils.degToRad(deg), d = R - 0.25
      xform(mk, T(CX + d * Math.cos(phi), d * Math.sin(phi)).multiply(new THREE.Matrix4().makeRotationY(Math.atan2(-Math.cos(phi), -Math.sin(phi)))))
    }
  }
  // 圓座椅：兩顆白色圓墩（底下一圈淡紫光）
  {
    const seatM = new THREE.MeshStandardMaterial({ color: 0xf1eff6, roughness: 0.85 })
    for (const deg of [148, 212]) {
      const phi = THREE.MathUtils.degToRad(deg), x = CX + 8.4 * Math.cos(phi), z = 8.4 * Math.sin(phi)
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.55, 0.34, 48), seatM); b.position.set(x, 0.2, z); b.castShadow = b.receiveShadow = true; g.add(b)
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.58, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), seatM); c.scale.y = 0.32; c.position.set(x, 0.37, z); c.castShadow = true; g.add(c)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.014, 6, 64).rotateX(Math.PI / 2), lavM); ring.position.set(x, 0.045, z); g.add(ring)
      addCollider(x, z, 0.6, 0.6); addStoreBox(x - 0.55, x + 0.55, z - 0.55, z + 0.55, 0.6)
    }
  }

  /* ---------- 合併、燈 ---------- */
  for (const [k, list] of Object.entries(geos)) {
    if (!list.length) continue
    const mesh = new THREE.Mesh(mergeGeometries(list), mats[k])
    mesh.castShadow = k !== 'led' && k !== 'glow'; mesh.receiveShadow = true
    g.add(mesh)
  }
  // 店裡一盞燈（晚上外面很暗，店裡還是亮的）＋層架那邊一盞
  const l1 = new THREE.PointLight(0xf6f0ff, 30, 20, 1.6); l1.position.set(CX, H, 0); g.add(l1)
  const l2 = new THREE.PointLight(0xfff2e0, 6, 7, 1.6); l2.position.set(-82.6 + NDX, 3.0, HZ - 1.4 + NDZ); g.add(l2)
  scene.add(g)

  /* ---------- 老闆（會走動的店員，shopkeeper.js） ---------- */
  const qx0 = cx0 + NDX, qx1 = cx1 + NDX, qz = cz + NDZ   // 櫃台搬到北邊以後的位置
  const counterZone = (x, z) => x < qx0 + 0.6 && x > qx1 - 0.6 && z > qz - 2.4 && z < qz
  const HOME = { x: OWNER.x + NDX, z: OWNER.z + NDZ }
  const keeper = createShopkeeper({
    gltf: await ownerP, parent: g, colliders, home: HOME, homeYaw: Math.PI,
    bounds: { x0: CX - R + 0.6, x1: X0 - 0.35, z0: -R + 0.6, z1: NWZ - 0.4 },
    inStore: (x, z) => inStoreXZ(x, z),
    walk: (x, z) => inStoreXZ(x, z, -0.6),
    inPassage: (x, z) => x >= X0 && x < -66 && Math.abs(z) < 4,
    counterZone,
  })
  addCollider(HOME.x, HOME.z, 0.3, 2.2); const keeperCol = colliders[colliders.length - 1]   // 玩家不能穿過老闆（建好找路格子之後才加，不然他會把自己當障礙）

  /* ---------- 互動 ---------- */
  const _d = V(), _f = V(), _p = V(), _r = V()
  // 看著哪個展示台（2.6 公尺內、視線偏不到 12 度）；不然看櫃台前面那一塊
  function focus(camera) {
    camera.getWorldDirection(_f)
    let best = null, bestA = 0.21
    for (const it of items) {
      _d.subVectors(it.pos, camera.position); const dist = _d.length()
      if (dist > 2.6) continue
      const a = _d.normalize().angleTo(_f)
      if (a < bestA) { bestA = a; best = it }
    }
    if (best) return { type: 'item', item: best }
    const p = camera.position
    if (counterZone(p.x, p.z)) return { type: 'counter' }
    return null
  }
  // cam：鏡頭；opt.play＝玩家在玩（不是首頁）；opt.look＝滑鼠鎖住、可以看東西
  function tick(t, dt, cam, opt = { play: true, look: false }) {
    const camPos = cam.position
    // 2026-11-10 相機行在公園最西邊（-82, 0）：人在山區時整間店（400 多個 mesh）還是在視野裡（被地形擋住但照樣畫），
    // 瀑布石階往西看一格 3,700 次 draw call → 離開 150 公尺就不畫（花園最東邊離店約 120 公尺，花園裡看得到門口）
    g.visible = Math.hypot(camPos.x + 82, camPos.z) < 150
    keeper.tick(t, dt, opt.play ? camPos : null, opt.look ? focus(cam)?.item ?? null : null, opt.look ? cam.getWorldDirection(_f) : null)
    keeperCol.x = keeper.pos.x; keeperCol.z = keeper.pos.y
    // 玩家跟老闆疊在一起時（不管怎麼發生的）先關掉他的碰撞，不然玩家四個方向都會被擋住、WASD 完全不能動
    keeperCol.top = Math.hypot(camPos.x - keeper.pos.x, camPos.z - keeper.pos.y) < 0.6 ? -1 : 2.2   // 正常碰撞會擋在 0.68，進到 0.6 以內代表已經疊在一起
    // 自動門：人在門口 3 公尺內就開，離開 1.5 秒後才關
    const near = Math.hypot(camPos.x - X0, camPos.z) < 3.0 && camPos.y < 4
    door.hold = near ? 1.5 : Math.max(0, door.hold - dt)
    const want2 = near || door.hold > 0 ? 1 : 0
    // 速度規劃：開 1.1 m/s、關 0.6 m/s；加速度有上限（反向時先煞車）；離終點越近越慢，最後 3 公分用緩衝速度靠上去
    const [vmax, acc, dec, crawl, zone] = want2 ? [1.1, 2.6, 1.8, 0.16, 0.03] : [0.6, 1.2, 1.0, 0.09, 0.03]
    const dir = want2 ? 1 : -1, remain = want2 ? TRAVEL - door.p : door.p
    const vt = remain > 1e-4 ? dir * Math.max(crawl, Math.min(vmax, Math.sqrt(2 * dec * Math.max(0, remain - zone)))) : 0
    const v0 = door.v
    door.v += THREE.MathUtils.clamp(vt - door.v, -acc * dt, acc * dt)
    door.p += door.v * dt
    if (door.p >= TRAVEL || door.p <= 0) {   // 到底：停住、撞擊聲、門片晃一下
      const hitV = Math.abs(door.v)
      door.p = THREE.MathUtils.clamp(door.p, 0, TRAVEL)
      if (hitV > 0.01) { if (opt.play) (door.p > 0 ? doorSfx.openStop : doorSfx.closeStop)(); door.bounce = Math.min(0.012, hitV * 0.06) * (door.p > 0 ? 1 : -1); door.bt = 0 }
      door.v = 0
    }
    if (Math.abs(v0) < 1e-4 && Math.abs(door.v) > 1e-4 && opt.play) doorSfx.start()
    door.bt += dt
    const wob = door.bounce * Math.exp(-door.bt * 9) * Math.sin(door.bt * 38)
    for (const { lf, s } of leaves) {
      lf.position.z = s * (LEAF_W / 2 + door.p + wob)
      lf.rotation.x = -s * wob * 0.15   // 門片吊在上面的滾輪上，停的時候下緣會擺一下
    }
    const e = door.p / TRAVEL
    for (const c of doorCol) c.top = e > 0.7 ? -1 : 9
    sensM.emissive.setHex(want2 ? 0x3ad06a : 0xff3a2a)
    if (opt.play) {   // 聲音：距離衰減＋看門在左邊還右邊
      const dx = X0 - camPos.x, dz = -camPos.z, d = Math.hypot(dx, dz, 1.3 - camPos.y)
      const right = _r.setFromMatrixColumn(cam.matrixWorld, 0)
      doorSfx.tick(Math.abs(door.v) / 1.1, 1 / (1 + (d / 3.5) ** 2), (right.x * dx + right.z * dz) / Math.max(0.5, Math.hypot(dx, dz)))
    }
    if (holo) { holo.spin.rotation.y = t * 0.45; holo.halo.rotation.z = t * 0.3; holo.halo.position.y = 2.75 + Math.sin(t * 0.8) * 0.06 }
    // 看板輪播
    const k = Math.floor(t / 6) % 4
    if (k !== slide && printT.image) { slide = k; drawSlide(k); drawBig(k) }
    if (ribbon) ribbon.rotation.y = -t * 0.12
  }
  const refresh = () => items.forEach((it) => it.draw())
  // 2026-11-14 使用者「修正 FPS」：量出來店裡展示的相機、鏡頭（每台幾十個小零件）在花園、草原那邊（100～150 m 外）每格還畫將近 3,000 次 draw call。
  // 店的直接子物件裡，外框小於 0.8 m 的（相機、鏡頭、價格條、小盒子…）離店 40 m 以外不畫；建築本身照舊 150 m
  const detail = []
  { const bb = new THREE.Box3(), sp = new THREE.Sphere(); g.updateMatrixWorld(true)
    for (const c of g.children) { if (c === keeper.model) continue; bb.setFromObject(c); if (bb.isEmpty()) continue; bb.getBoundingSphere(sp); if (sp.radius < 0.8) { detail.push(c); c.userData.noMerge = true } } }   // noMerge：batch.js 不合（照距離切換顯示）
  let detailOn = true
  const tick0 = tick
  function tickD(t, dt, cam, opt) {
    const on = Math.hypot(cam.position.x + 82, cam.position.z) < 40
    if (on !== detailOn) { detailOn = on; for (const c of detail) c.visible = on }
    return tick0(t, dt, cam, opt)
  }
  return { group: g, focus, tick: tickD, refresh, items, checkout: keeper.checkout, keeper, gearModel }
}
