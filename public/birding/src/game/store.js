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
import { STORE, inStoreXZ, addCollider, colliders, addStoreBox, storeBoxes, setStoreGrid, storeGridAt, PLAYER_R } from '../layout.js'
import { BODIES, LENSES } from './camera.js'
import { createShopkeeper } from './shopkeeper.js'
import { loadOnce, fetchOnce } from './glb-once.js'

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
    g.fillStyle = '#f6f4f0'; g.fillRect(0, 0, w, h)
    g.fillStyle = '#c9b796'; g.fillRect(0, 0, 8, h)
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
  const urls = [OWNER_URL, 'models/store-prints.jpg', 'models/store-shell.glb'].map((u) => `${u}?v=${VER}`)
  // 相機模型、手：走 glb-once.js（相機行、手上的相機、山頂小屋共用同一次下載）
  const once = ['models/hand-grip3.glb', ...BODIES.map((b) => `models/camera/body-${b.id}.glb`), ...LENSES.map((l) => `models/camera/lens-${l.id}.glb`)].map((u) => fetchOnce(u).catch(() => null))
  return Promise.all([...urls.map((u) => fetch(u).then((r) => r.arrayBuffer()).catch(() => null)), ...once])
}
export async function buildStore(scene, state, plantLib, { getSound = () => true } = {}) {
  const UE_SHOP = typeof location === 'undefined' || !/[?&]oldshop=1/.test(location.search)   // 12-14 跟 UE 版同一個樣子（見最後「跟 UE 版同步」）；?oldshop=1 回舊版
  const VER = new URL(import.meta.url).searchParams.get('v') ?? ''
  const loader = new GLTFLoader()
  const load = (p) => loader.loadAsync(`${p}?v=${VER}`).then((r) => r.scene)
  const shellP = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')).loadAsync(`models/store-shell.glb?v=${VER}`)
  const galP = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')).loadAsync(`models/store-gallery.glb?v=${VER}`).catch((e) => (console.warn('store gallery', e), null))   // 12-07 v1.1 櫻花樹＋沙發（tools/store-gallery.py）
  const sakuraP = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')).loadAsync(`models/store-sakura.glb?v=${VER}`).catch((e) => (console.warn('store sakura', e), null))   // 12-08 Tripo 櫻花樹（tools/store-sakura.py），不用土、不用樹池
  const sofaP = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')).loadAsync(`models/store-sofa-leather.glb?v=${VER}`).catch((e) => (console.warn('store sofa', e), null))   // 12-08 官網大廳那張弧形皮沙發（tools/store-sofa-leather.py）
  const plinthP = new URLSearchParams(location.search).get('plinth') === '0' ? Promise.resolve(null) : new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')).loadAsync(`models/store-plinth.glb?v=${VER}`).catch((e) => (console.warn('store plinth', e), null))   // 12-08 草岩圓台（?plinth=0 看米白兩層圓台）
  const hybP = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')).loadAsync(`models/store-hybrid.glb?v=${VER}`).catch((e) => (console.warn('store hybrid', e), null))   // v2.0 The Hybrid Wing 麻雀雕塑
  const ownerP = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')).loadAsync(`${OWNER_URL}?v=${VER}`)
  const gear = await Promise.all([...BODIES.map((b) => `models/camera/body-${b.id}.glb`), ...LENSES.map((l) => `models/camera/lens-${l.id}.glb`)].map((u) => loadOnce(u).then((r) => r.scene)))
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
  // v1.5 P1-04-A（ChatGPT）：展示器材自己的材質複本（手上的相機不動）：半球光的地面色不用草綠（鏡頭下半部會變綠灰），改暖灰 #B8B2A7、envMap 0.75
  const prodCache = new Map()
  const prodM = (m) => {
    if (!m?.isMeshStandardMaterial) return m
    if (!prodCache.has(m)) {
      const c = m.clone(); c.envMapIntensity = 0.75
      c.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(HEMI_SRC, 'irradiance += dot( hemisphereLights[ i ].skyColor, vec3( 0.299, 0.587, 0.114 ) ) * mix( vec3( 0.722, 0.698, 0.655 ), vec3( 1.02, 1.0, 0.95 ), 0.5 * dot( geometryNormal, hemisphereLights[ i ].direction ) + 0.5 );')) }
      c.customProgramCacheKey = () => 'store-prod'; prodCache.set(m, c)
    }
    return prodCache.get(m)
  }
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
        for (const [m, L] of by) { const mg = mergeGeometries(L, false); if (!mg) throw new Error('merge'); const ms = new THREE.Mesh(mg, prodM(m)); ms.castShadow = cast; ms.receiveShadow = recv; grp.add(ms) }
        showCache[id] = grp
      } catch { showCache[id] = src }
    }
    return showCache[id].clone()
  }

  const HYB = new URLSearchParams(location.search).get('island') !== '1'   // v2.0：中央改藝術裝置（?island=1 看舊的腰子形島）
  const WALL2 = HYB && new URLSearchParams(location.search).get('wall') !== '0'   // v2.1 流線牆櫃（12-08）
  const g = new THREE.Group()
  const col0 = colliders.length, sb0 = storeBoxes.length   // 12-07 碰撞格子：這之後登記的店內碰撞改由格子取代
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f4f5, roughness: 0.45, metalness: 0.5 })
  const panel = new THREE.MeshStandardMaterial({ color: 0xf0eee9, roughness: 0.62, emissive: 0xf0eee9, emissiveIntensity: 0.05 })   // 2026-12-07 Cloud Dancer（PANTONE 11-4201）建築主色   // 2026-12-07 參考圖：白＋一點點淡紫   // 白牆、天花板自己亮一點（不然天花板會反射地面的綠，變成橄欖綠）
  const dark = new THREE.MeshStandardMaterial({ color: 0xbfc5c9, roughness: 0.4, metalness: 0.55 })   // M20 窗框（以前深灰）
  const grain = (base, line) => canvasTex(256, 256, (x, w, h) => {   // 木紋：直條細紋
    x.fillStyle = base; x.fillRect(0, 0, w, h)
    for (let i = 0; i < 140; i++) { x.strokeStyle = line; x.globalAlpha = 0.05 + Math.random() * 0.12; x.lineWidth = 0.5 + Math.random() * 2; const y = Math.random() * h; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(w * 0.3, y + (Math.random() - 0.5) * 10, w * 0.7, y + (Math.random() - 0.5) * 10, w, y + (Math.random() - 0.5) * 6); x.stroke() }
  })
  // 2026-12-07 參考圖（白＋淡紫的未來感店）：木頭、深灰櫃體都換成珍珠白烤漆（變數名稱沿用）
  const oak = new THREE.MeshStandardMaterial({ color: 0xfaf9f6, roughness: 0.26, metalness: 0, emissive: 0xfaf9f6, emissiveIntensity: 0.04 })   // M05 桌面   // Pearl White 緞面展示家具
  const walnut = new THREE.MeshStandardMaterial({ color: 0xf2f0eb, roughness: 0.38, metalness: 0, emissive: 0xf2f0eb, emissiveIntensity: 0.04 })   // M07 展示台
  const charcoal = new THREE.MeshStandardMaterial({ color: 0xc8cccf, roughness: 0.42, metalness: 0.65 })   // M08 內縮底座
  const steel = new THREE.MeshStandardMaterial({ color: 0xbfc3c7, roughness: 0.36, metalness: 0.9 })   // Brushed Silver 鋁
  const glow = new THREE.MeshStandardMaterial({ color: 0xfff6ea, emissive: 0xffeedb, emissiveIntensity: 0.9 })   // 暖白間接光（約 3500K）
  const glassM = new THREE.MeshStandardMaterial({ color: 0xcfe4ea, transparent: true, opacity: 0.14, roughness: 0.04, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false })
  const caseGlass = new THREE.MeshStandardMaterial({ color: 0xe8f4f6, transparent: true, opacity: 0.2, roughness: 0.02, metalness: 0.2, depthWrite: false })
  const led = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e2, emissiveIntensity: 1.6 })
  led.userData.lamp = [1.2, 2.2]
  const black = new THREE.MeshStandardMaterial({ color: 0x18191a, roughness: 0.45, metalness: 0.5, emissive: 0x0c0d0d, emissiveIntensity: 0.4 })   // 軌道燈的霧黑烤漆
  const cyan = new THREE.MeshStandardMaterial({ color: 0xd5e5ed, emissive: 0xd5e5ed, emissiveIntensity: 0.75, roughness: 0.4 })   // 12-07 Cloud Dancer：霓虹青→冰藍柔光（變數名沿用）   // 2026-12-07 科技感的青色 LED
  cyan.userData.lamp = [1.4, 2.4]
  const lavM = new THREE.MeshStandardMaterial({ color: 0xdfd9e9, emissive: 0xdfd9e9, emissiveIntensity: 0.7, roughness: 0.4 })   // 霧紫柔光   // 淡紫 LED
  lavM.userData.lamp = [1.4, 2.4]
  const wallM = new THREE.MeshStandardMaterial({ color: 0xf2efea, roughness: 0.78, metalness: 0, emissive: 0xf2efea, emissiveIntensity: 0.05 })   // v1.4 P1-03-A 主牆較粉霧   // M01（外面看 M18 差不多，共用）   // 下半圈實牆
  const champ = new THREE.MeshStandardMaterial({ color: 0xd9cbb8, roughness: 0.36, metalness: 0.8 })   // 香檳金點綴（2%）
  const geos = { champ: [], white: [], panel: [], dark: [], led: [], oak: [], walnut: [], charcoal: [], steel: [], glow: [], black: [], cyan: [], lav: [], wall: [], graph: [], graphL: [], ti: [], ledw: [], ledc: [] }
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
  const mats = { champ, white, panel, dark, led, oak, walnut, charcoal, steel, glow, black, cyan, lav: lavM, wall: wallM }   // graph／graphL／ti 在下面材質定義後補上
  // 2026-12-07：一段程式蓋的東西（合併前的幾何、子物件、碰撞、店內家具框）整批搬家／轉向
  const mark = () => ({ geo: Object.fromEntries(Object.keys(geos).map((k) => [k, geos[k].length])), kids: g.children.length, cols: colliders.length, sb: storeBoxes.length })
  const xform = (mk, M) => {
    for (const k in geos) for (let i = mk.geo[k] ?? 0; i < geos[k].length; i++) geos[k][i].applyMatrix4(M)
    for (let i = mk.kids; i < g.children.length; i++) g.children[i].applyMatrix4(M)
    const v = V(0, 0, 0)
    for (let i = mk.cols; i < colliders.length; i++) { const c = colliders[i]; v.set(c.x, 0, c.z).applyMatrix4(M); c.x = v.x; c.z = v.z }
    for (let i = mk.sb; i < storeBoxes.length; i++) {
      const b = storeBoxes[i], bb = new THREE.Box3()   // 12-07：轉過角度的框留下真的四個角（poly），外框只拿來快速排除
      b.poly = (b.poly ?? [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]]).map(([x, z]) => { const p = V(x, 0, z).applyMatrix4(M); bb.expandByPoint(p); return [p.x, p.z] })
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
  /* ---------- 2026-12-07 Cloud Dancer「The Optical Pavilion」（ChatGPT 室內設計對話的灰模規格，docs/STORE_CLOUD_DANCER_SPEC.txt） ----------
     角度：0° 東、90° 北、180° 西、270° 南（跟 P(a) 一樣）。?grey=1 換成規格的五種灰模材質（給 ChatGPT 審建築比例用） */
  const GREY = new URLSearchParams(location.search).get('grey') === '1'
  const archM = (hex, r = 0.55, m = 0, e = 0.12) => new THREE.MeshStandardMaterial({ color: hex, roughness: r, metalness: m, emissive: hex, emissiveIntensity: e })
  // Phase 3 材質（ChatGPT 給的 M01～M20：顏色／粗糙度／金屬度／自發光），相近的共用
  const ceilM = archM(0xf0eee9, 0.48, 0, 0.09)       // M03 天花板環（Phase 3.1：.09／.48；頂點色＝燈槽旁的烘焙漸層）
  ceilM.vertexColors = true; ceilM.userData.glowGrad = true
  const furnM = archM(0xf6f3ee, 0.56, 0, 0.04)   // v1.4 P1-03-B 龕口框 satin white      // M02 曲面展示龕、拱門、長椅框
  const recM = archM(0xe5e3df, 0.65, 0, 0.02)       // M10 背板、凹槽
  // Phase 3.1 台面貼圖：中間一圈暖白光暈（emissiveMap）＋器材底下的接觸陰影（map），不另外放透明片
  const topTex = (gx, gy, cs) => [canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); x.filter = `blur(${cs[2]}px)`; x.fillStyle = 'rgba(70,64,56,0.3)'; x.beginPath(); x.ellipse(w / 2, h / 2, cs[0], cs[1], 0, 0, 7); x.fill(); x.filter = 'none' }),
    canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#6e6e6e'; x.fillRect(0, 0, w, h); const gr = x.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.55, '#c8c8c8'); gr.addColorStop(1, '#6e6e6e'); x.save(); x.translate(w / 2, h / 2); x.scale(gx, gy); x.fillStyle = gr; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore() })]
  const [stMap, stEm] = topTex(119, 196, [60, 70, 15]), [hrMap, hrEm] = topTex(230, 240, [90, 150, 12])
  const stopM = new THREE.MeshStandardMaterial({ color: 0xf6f2ec, map: stMap, roughness: 0.32, emissive: 0xfff4e4, emissiveMap: stEm, emissiveIntensity: 0.25 })   // 一般展示台（光暈直徑 0.65）
  const heroTopM = new THREE.MeshStandardMaterial({ color: 0xfaf9f6, map: hrMap, roughness: 0.26, emissive: 0xfff1da, emissiveMap: hrEm, emissiveIntensity: 0.35 })   // 主角台（1.35×0.80）
  const islandM = archM(0xf0ece5, 0.48, 0, 0.03)    // M04 中央島主體（v1.4 P1-03-C：上表面／側板／下帶分三階）
  const islandLowM = archM(0xe6e0d7, 0.56, 0, 0.03)   // 中央島珍珠帶以下
  const topM = archM(0xf7f4ee, 0.34, 0, 0.04)       // M05 展示桌面
  const counterM = archM(0xf1ece5, 0.46, 0, 0.04)   // M09 接待櫃台
  const benchM = archM(0xe6e1da, 0.88, 0, 0.02)     // M16 座椅布料
  // v1.3（12-07 使用者「我感覺少了什麼」→ ChatGPT：全店同一種白、沒有材質對比）：暖灰礦物石材（龕背板）、光學石墨（商品墊）、緞面鈦（飾條）
  const grainT = (base, amp, px) => { const t = canvasTex(512, 512, (x, w, h) => { const im = x.createImageData(w, h), d = im.data, [r0, g0, b0] = [1, 3, 5].map((i) => parseInt(base.slice(i, i + 2), 16)); for (let i = 0; i < w * h; i++) { const j = i % w, k = (i / w) | 0, lo = Math.sin(j * 0.019 + Math.sin(k * 0.011) * 3) * Math.cos(k * 0.017) * 0.5, n = (Math.random() - 0.5) * 2 * (px ? 1 : 0.4) + lo; const f = 1 + amp * n; d[i * 4] = r0 * f; d[i * 4 + 1] = g0 * f; d[i * 4 + 2] = b0 * f; d[i * 4 + 3] = 255 } x.putImageData(im, 0, 0) }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t }
  const stoneM = archM(0xffffff, 0.68, 0, 0.02); stoneM.map = grainT('#d9d3ca', 0.03, true); stoneM.emissive.setHex(0xd9d3ca)
  // v1.4 P1-02 展示主次：中央島主角區石材 inlay、N1／N2 hero 背板（比龕背深半階）
  const inlayM = archM(0xffffff, 0.44, 0, 0.02); inlayM.map = grainT('#cfc7bc', 0.035, true); inlayM.emissive.setHex(0xcfc7bc)
  const heroBackM = archM(0xffffff, 0.46, 0, 0.02); heroBackM.map = grainT('#cdc6bc', 0.035, true); heroBackM.emissive.setHex(0xcdc6bc)
  const graphM = new THREE.MeshStandardMaterial({ color: 0x555b61, roughness: 0.42, metalness: 0.15 })   // 鏡頭墊
  const graphLM = new THREE.MeshStandardMaterial({ color: 0xc5c9cd, roughness: 0.42, metalness: 0.15 })  // 黑機身用淺墊（不然黑機身融進深色底座）
  const tiM = new THREE.MeshStandardMaterial({ color: 0xb6bcc1, roughness: 0.3, metalness: 0.75 })
  // 12-07 使用者：「project hall 為啥比較好看，是因為有光條嗎」→ 對：hall 的燈條 emissive 2.6（比白牆亮很多）＋地板倒影。店裡最亮的面只有 0.7，全白沒有明暗
  const ledWM = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffdcae, emissiveIntensity: 3.0, roughness: 1 })
  // 光暈標記：發光面把 alpha 寫成 0.5，world.js 的 bloom 只抓這些像素（不用亮度門檻，白牆不會糊）
  const glowMark = (m) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace(/}\s*$/, '\tgl_FragColor.a = 0.5;\n}') }; m.customProgramCacheKey = () => 'glowMark'; return m }
  glowMark(ledWM)
  const ledCM = glowMark(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffe8ce, emissiveIntensity: 1.6, roughness: 1 }))   // v1.5 展示台底燈
  if (HYB) { ledWM.emissive.setHex(0xffb256); ledWM.emissiveIntensity = 2.2; ledCM.emissive.setHex(0xffbe6e); ledCM.emissiveIntensity = 1.8; glow.emissive.setHex(0xffd08a); glow.color.setHex(0xffe6c0) }   // v2.0 P0-07 全店燈條統一暖金；12-08 使用者「燈都用這種黃色」（參考圖）→ 再往金黃推   // v2.0 P0-07 全店燈條統一暖金
  const ledIslM = glowMark(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffdcae, emissiveIntensity: 2.1, roughness: 1 }))   // v1.5 中央島底燈（比展示台高一階）
  Object.assign(mats, { graph: graphM, graphL: graphLM, ti: tiM, ledw: ledWM, ledc: ledCM })
  const bladeM = archM(0xdce0e2, 0.34, 0.65, 0)     // M14 銀色光圈葉片
  const signM = archM(0x969b9f, 0.32, 0.8, 0)       // M19 招牌立體字
  const pearlT = canvasTex(1024, 256, (x, w, h) => {   // Phase 3.1：固定的珍珠虹彩漸層（低飽和，沿凹帶一圈循環），不只靠薄膜干涉
    const gr = x.createLinearGradient(0, 0, w, 0); ['#f3e2ee', '#e1d8f3', '#d5e7f3', '#daeee2', '#f2e6d1', '#f3e2ee']   /* 12-07 P1-02 再 +7% */   /* Phase 3.2：原本跟白色只差 ~8/255，畫面上看不出來 */.forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c)); x.fillStyle = gr; x.fillRect(0, 0, w, h)
    const sh = x.createLinearGradient(0, 0, 0, h); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.35)'); sh.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = sh; x.fillRect(0, 0, w, h)
  })
  const pearlM = new URLSearchParams(location.search).get('pearltest') === '1' ? new THREE.MeshBasicMaterial({ map: pearlT }) : new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: pearlT, roughness: 0.22, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.18, iridescence: 0.35, iridescenceIOR: 1.3, iridescenceThicknessRange: [160, 380], envMapIntensity: 0.9, emissive: 0xffffff, emissiveMap: pearlT, emissiveIntensity: 0.22 })   // Phase 3.2：底色白＋emissiveMap 共用虹彩貼圖，陰影下也看得出顏色   // M06 珍珠流線凹帶（只用在中央島）
  const featherM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.24, metalness: 0.03, clearcoat: 0.3, iridescence: 0.2, emissive: 0xf6f2f6, emissiveIntensity: 0.07, side: THREE.DoubleSide })   // M15 羽毛（頂點色做假半透明）
  ceilM.side = THREE.DoubleSide; bladeM.side = THREE.DoubleSide
  const cove = (k) => new THREE.MeshStandardMaterial({ color: 0xfff0da, emissive: 0xfff0da, emissiveIntensity: k, roughness: 0.5 })   // 暖白燈帶（約 3500K）
  const lineM = new THREE.MeshStandardMaterial({ color: 0xc8c0b2, roughness: 0.4, metalness: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })   // M12 地板嵌線
  // 2026-12-07 天花板發橄欖綠的原因：公園的 HemisphereLight 地面色是草綠（0x5d6e44），朝下的面全吃到。
  // 店裡的建築材質把半球光換成「同亮度的中性暖白」（戶外照舊）——不用靠大自發光蓋掉，天花板才留得住陰影和曲面
  // Phase 3.2：Blender 烘焙的間接光（tools/store-bake.py 產出）；沒有檔案就跳過（GI.ok = false）
  const GI = { ok: false, sky: 1, sb: 0, ss: 0, fb: 0, fs: 0, k: 1, meshes: new Map(), floorB: null, floorS: null }
  const giP = (async () => {
    if (new URLSearchParams(location.search).get('gi') === '0') return
    try {
      const buf = await (await fetch(`models/store-gi.bin?v=${VER}`)).arrayBuffer(), hl = new DataView(buf).getUint32(0, true)
      const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), data = new Uint8Array(buf, 4 + hl)
      for (const m of h.meshes) GI.meshes.set(m.key, { b: data.subarray(m.off, m.off + m.n * 3), s: data.subarray(m.off + m.n * 3, m.off + m.n * 6) })
      const tl = new THREE.TextureLoader(), lt = async (f) => { const t = await tl.loadAsync(`models/${f}?v=${VER}`); t.colorSpace = THREE.SRGBColorSpace; return t }
      ;[GI.floorB, GI.floorS] = await Promise.all([lt('store-gi-floor-b.jpg'), lt('store-gi-floor-s.jpg')])
      Object.assign(GI, { sky: h.sky, sb: h.sb, ss: h.ss, fb: h.fb, fs: h.fs, k: +(new URLSearchParams(location.search).get('gik') ?? h.k ?? 1), ok: true })
    } catch (e) { console.warn('store GI', e) }
  })()
  const HEMI_SRC = 'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );'
  const HEMI_NEU = 'irradiance += vec3( dot( mix( hemisphereLights[ i ].groundColor, hemisphereLights[ i ].skyColor, 0.5 * dot( geometryNormal, hemisphereLights[ i ].direction ) + 0.5 ), vec3( 0.299, 0.587, 0.114 ) ) ) * vec3( 1.02, 1.0, 0.95 );'
  const SCULPT_FILL = +(new URLSearchParams(location.search).get('sfill') ?? 0.5)   // 雕塑夜間補光（室內燈取代太陽／天光；實測對齊白天亮度）
  // 12-08 夜間光改成白天色溫：天光越暗（hemisphere 天色亮度 ÷ 11:00 的值），越把物體收到的光（漫射先除底色＋高光＋clearcoat＋sheen）換成白天色溫，再乘 k 對齊白天亮度
  // 用法：m.userData.nightK = k（走 indoor() 的材質）；店裡夜間主光是琥珀色點光，奶白皮革／地毯會整片變焦糖色
  // 12-08 使用者「店內顏色、小桌子也跟白天一樣，再加一點點黃，全部都這樣做一次」：夜間色溫全店統一＝白天（1, .93, .82）再微黃
  const NIGHT_TINT = (new URLSearchParams(location.search).get('ntint') ?? '1.0,0.86,0.62').split(',').map((x) => (+x).toFixed(3)).join(', ')
  const NIGHT_FILL = +(new URLSearchParams(location.search).get('nfill') ?? 0.12)
  const NIGHT_K = +(new URLSearchParams(location.search).get('nk') ?? 1.35)   // 有烘焙 GI 的材質晚上亮度本來就接近白天，只換色溫
  const NIGHT_FIX = (k, sky, d = 1) => `\nfloat lvDay = 1.0;
#if NUM_HEMI_LIGHTS > 0
lvDay = clamp( dot( hemisphereLights[ 0 ].skyColor, vec3( 0.299, 0.587, 0.114 ) ) / ${sky}, 0.0, 1.0 );
#endif
float lvN = 1.0 - lvDay; vec3 lvW = vec3( 0.2126, 0.7152, 0.0722 ); vec3 lvT = mix( vec3( 1.0 ), vec3( ${NIGHT_TINT} ), lvN ) * mix( 1.0, ${k.toFixed(3)}, lvN ); float lvG = mix( ${d.toFixed(3)}, 1.0, lvN );   // lvG：白天補光（沙發／地毯沒吃到烘焙的反射光，白天比周圍牆地暗）
vec3 lvA = max( material.diffuseColor, vec3( 0.02 ) );   // 漫射已經乘過皮革底色：先除掉、只把「光」換成白，再乘回去
reflectedLight.directDiffuse = mix( reflectedLight.directDiffuse, dot( reflectedLight.directDiffuse / lvA, lvW ) * lvT * lvA, lvN );
reflectedLight.indirectDiffuse = mix( reflectedLight.indirectDiffuse, dot( reflectedLight.indirectDiffuse / lvA, lvW ) * lvT * lvA, lvN );
reflectedLight.directSpecular = mix( reflectedLight.directSpecular, dot( reflectedLight.directSpecular, lvW ) * lvT, lvN );
reflectedLight.indirectSpecular = mix( reflectedLight.indirectSpecular, dot( reflectedLight.indirectSpecular, lvW ) * lvT, lvN );
#ifdef USE_CLEARCOAT
clearcoatSpecularDirect = mix( clearcoatSpecularDirect, dot( clearcoatSpecularDirect, lvW ) * lvT, lvN ); clearcoatSpecularIndirect = mix( clearcoatSpecularIndirect, dot( clearcoatSpecularIndirect, lvW ) * lvT, lvN );
#endif
#ifdef USE_SHEEN
sheenSpecularDirect = mix( sheenSpecularDirect, dot( sheenSpecularDirect, lvW ) * lvT, lvN ); sheenSpecularIndirect = mix( sheenSpecularIndirect, dot( sheenSpecularIndirect, lvW ) * lvT, lvN );
#endif
reflectedLight.directDiffuse *= lvG; reflectedLight.indirectDiffuse *= lvG;
reflectedLight.indirectDiffuse += lvA * vec3( ${NIGHT_TINT} ) / dot( vec3( ${NIGHT_TINT} ), lvW ) * ${NIGHT_FILL.toFixed(3)} * lvN;   // 12-08 使用者「晚上牆壁不應該暗，店內燈光充足」：夜間全店均勻補光（暗的牆面提最多，亮的地板／天花板本來就接近白，看起來變化小）
totalEmissiveRadiance = mix( totalEmissiveRadiance, totalEmissiveRadiance * vec3( ${NIGHT_TINT} ) / dot( vec3( ${NIGHT_TINT} ), lvW ), lvN );   // 天花板／燈槽旁自己發的光也跟著換色溫（亮度不變）
`
  const indoor = (m) => {
    if (!m || m.userData.indoor || !(m.isMeshStandardMaterial)) return
    m.userData.indoor = true
    const gg = !!m.userData.glowGrad
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(HEMI_SRC, HEMI_NEU))
      // Phase 3.2 Blender 烘焙的間接光（store-gi.bin）：底層＝燈槽／發光面全部＋店內燈的間接光；日光層＝11:00 天光＋太陽的間接光，乘上現在天空亮度
      const day = `float giDay = 0.0;\n#if NUM_HEMI_LIGHTS > 0\ngiDay = clamp( dot( hemisphereLights[ 0 ].skyColor, vec3( 0.299, 0.587, 0.114 ) ) / ${GI.sky.toFixed(4)}, 0.0, 1.3 );\n#endif\n`
      const day2 = m.userData.giConst ? `${day}float giNight = 1.0 - clamp( giDay, 0.0, 1.0 ); giDay = 1.0;\nirradiance += vec3( 1.0, 0.93, 0.84 ) * giNight * ${SCULPT_FILL.toFixed(3)};\n` : day   // 雕塑：室內燈整晚都開著，間接光不跟日光變暗
      if (m.userData.gi && GI.ok) {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 giB;\nattribute vec3 giS;\nvarying vec3 vGIB;\nvarying vec3 vGIS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGIB = giB; vGIS = giS;')
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGIB;\nvarying vec3 vGIS;').replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${day2}irradiance += ( vGIB * vGIB * ${GI.sb.toFixed(5)} + vGIS * vGIS * ${GI.ss.toFixed(5)} * giDay ) * ${(Math.PI * GI.k).toFixed(4)};`)
      }
      if (m.userData.giFloor && GI.ok) {
        sh.uniforms.giTB = { value: GI.floorB }; sh.uniforms.giTS = { value: GI.floorS }
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D giTB;\nuniform sampler2D giTS;').replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${day}irradiance += ( texture2D( giTB, vMapUv ).rgb * ${GI.fb.toFixed(5)} + texture2D( giTS, vMapUv ).rgb * ${GI.fs.toFixed(5)} * giDay ) * ${(Math.PI * GI.k).toFixed(4)};`)
      }
      if (GI.ok && !m.userData.noNightFix) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>' + NIGHT_FIX(m.userData.nightK ?? NIGHT_K, GI.sky.toFixed(4), m.userData.dayK ?? 1))   // 全店室內材質都套
      if (gg) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance *= mix( 0.6, 2.6, clamp( ( vColor.r - 0.86 ) / 0.14, 0.0, 1.0 ) );\n#endif')   // 燈槽旁 0.2～0.35 m 自己亮一點（假的反射光）
    }
    m.customProgramCacheKey = () => 'store-indoor' + (m.userData.giConst ? '-gc' : '') + (gg ? '-gg' : '') + (m.userData.gi && GI.ok ? '-gi' : '') + (m.userData.giFloor && GI.ok ? '-gf' : '') + (GI.ok && !m.userData.noNightFix ? '-nf' + (m.userData.nightK ?? NIGHT_K) + '-' + (m.userData.dayK ?? 1) : '')
    if (m.envMapIntensity === 1 && m.metalness < 0.5) m.envMapIntensity = 0.45   // 建築白 0.35～0.55
  }
  const rad = THREE.MathUtils.degToRad
  const PA = (deg, r, y = 0) => V(CX + r * Math.cos(rad(deg)), y, r * Math.sin(rad(deg)))
  const faceIn = (deg, r) => T(CX + r * Math.cos(rad(deg)), r * Math.sin(rad(deg))).multiply(new THREE.Matrix4().makeRotationY(Math.atan2(-Math.cos(rad(deg)), -Math.sin(rad(deg)))))   // 本地 +z 朝圓心、+x 沿逆時針切線
  // 圓角截面繞圓心轉一圈（天花板環、屋頂）：pts 是 (半徑, 高) 的封閉截面
  const lathe = (pts, segs = 128) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs).translate(CX, 0, 0)
  const rrSection = (r0, r1, y0, t, cr = 0.06, n = 3) => {   // 圓角矩形截面（逆時針）
    const out = [], c = Math.min(cr, t / 2 - 0.005, (r1 - r0) / 2)
    const corner = (cx, cy, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + (Math.PI / 2) * i / n; out.push([cx + c * Math.cos(a), cy + c * Math.sin(a)]) } }
    corner(r1 - c, y0 + c, -Math.PI / 2); corner(r1 - c, y0 + t - c, 0); corner(r0 + c, y0 + t - c, Math.PI / 2); corner(r0 + c, y0 + c, Math.PI)
    out.push(out[0]); return out
  }
  const clipXZ = (geo, xm, zm) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { if (p.getX(i) > xm) p.setX(i, xm); if (p.getZ(i) > zm) p.setZ(i, zm) } geo.computeVertexNormals(); return geo }
  const solid = (geo, m, name) => { const ms = new THREE.Mesh(geo, m); ms.name = name; ms.castShadow = ms.receiveShadow = true; g.add(ms); return ms }
  // 圓角矩形／拱形 Shape（展示龕、拱門、膠囊台）
  const rrShape = (w, h, rt, rb = rt, x0 = -w / 2, y0 = 0) => {
    const s = new THREE.Shape(); rt = Math.min(rt, w / 2, h / 2); rb = Math.min(rb, w / 2, h / 2)
    s.moveTo(x0 + rb, y0); s.lineTo(x0 + w - rb, y0); s.absarc(x0 + w - rb, y0 + rb, rb, -Math.PI / 2, 0); s.lineTo(x0 + w, y0 + h - rt)
    s.absarc(x0 + w - rt, y0 + h - rt, rt, 0, Math.PI / 2); s.lineTo(x0 + rt, y0 + h); s.absarc(x0 + rt, y0 + h - rt, rt, Math.PI / 2, Math.PI)
    s.lineTo(x0, y0 + rb); s.absarc(x0 + rb, y0 + rb, rb, Math.PI, Math.PI * 1.5); return s
  }
  const rrPath = (w, h, rt, rb, x0, y0) => { const sh = rrShape(w, h, rt, rb, x0, y0); const pth = new THREE.Path(); pth.curves = sh.curves; return pth }
  const frameGeo = (ow, oh, iw, ih, ort, irt, orb, irb, depth, iy0) => {   // 外框減內框，往 -z 擠 depth
    const sh = rrShape(ow, oh, ort, orb); sh.holes.push(rrPath(iw, ih, irt, irb, -iw / 2, iy0))
    return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 24 }).translate(0, 0, -depth)
  }
  const archGeo = (ow, oh, iw, ih, ort, irt, depth) => {   // 落地的 U 形拱框（開口貼地，不能用挖洞）
    const s = new THREE.Shape(), N = 16
    s.moveTo(-ow / 2, 0); s.lineTo(-ow / 2, oh - ort); s.absarc(-ow / 2 + ort, oh - ort, ort, Math.PI, Math.PI / 2, true); s.lineTo(ow / 2 - ort, oh); s.absarc(ow / 2 - ort, oh - ort, ort, Math.PI / 2, 0, true)
    s.lineTo(ow / 2, 0); s.lineTo(iw / 2, 0); s.lineTo(iw / 2, ih - irt); s.absarc(iw / 2 - irt, ih - irt, irt, 0, Math.PI / 2, false); s.lineTo(-iw / 2 + irt, ih); s.absarc(-iw / 2 + irt, ih - irt, irt, Math.PI / 2, Math.PI, false)
    s.lineTo(-iw / 2, 0); s.lineTo(-ow / 2, 0)
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: N }).translate(0, 0, -depth)
  }
  const clip = (geo) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { if (p.getX(i) > X0) p.setX(i, X0); if (p.getZ(i) > NWZ) p.setZ(i, NWZ) } geo.computeVertexNormals(); return geo }
  const P = (a, y = 0, r = R) => V(CX + r * Math.cos(a), y, r * Math.sin(a))
  const CH = Math.sqrt(R * R - (X0 - CX) ** 2)   // 東牆半寬（≈4.3）
  const NCH = Math.sqrt(R * R - NWZ * NWZ)       // 北牆半寬（≈7.3）
  const A_E = Math.acos((X0 - CX) / R), A_N0 = Math.asin(NWZ / R), A_N1 = Math.PI - A_N0
  const RH = 1.5, RO = 3.2                        // 屋頂往中間升高 1.5 m、天窗半徑
  const roofY = (r) => H + RH * (R - r) / (R - RO)
  /* 2026-12-07 使用者「地板、上面柱子都用 Blender 做」：地板（白磁磚＋不鏽鋼收邊）、柱子、牆頂環樑、屋頂肋、天窗環 → models/store-shell.glb（tools/store-shell.py）
     地板底下另外墊一塊白色厚板（glb 的地板是一層面，從店外低的地方看才不會穿幫） */
  let floorMesh = null
  {
    const shell = (await shellP).scene
    shell.position.set(CX, 0, 0)
    shell.traverse((o) => {
      if (!o.isMesh) return
      o.receiveShadow = true; o.castShadow = o.name !== 'floor'
      if (o.isMesh && !Array.isArray(o.material)) o.material.userData.shell = true   // 環樑、柱子等也要換室內半球光（不然環樑底下是草綠色）
      if (o.name === 'roof_ribs') o.visible = false   // Cloud Dancer：放射狀骨架藏到五層環形天花板後面
      if (o.name === 'floor') { floorMesh = o; o.material.map = null; o.material.emissive = new THREE.Color(0xeeece7); o.material.emissiveIntensity = 0.03;   /* 12-07 使用者：地板不要方形線 → 不貼磁磚圖，整片無縫 */ o.material.roughness = 0.34; o.material.color.setHex(0xeeece7) }   // 乾淨的白、有一點反光
      if (o.material.name === 'shell_white') { o.material.emissive = new THREE.Color(0xf0eee9); o.material.color.setHex(0xf0eee9); o.material.roughness = 0.55; o.material.metalness = 0; o.material.emissiveIntensity = 0.05 }   // 跟天花板一樣自己亮一點，背光那面不會發灰
    })
    g.add(shell)
    const base = new THREE.Mesh(clip(new THREE.CylinderGeometry(R + 0.1, R + 0.1, 0.28, 160, 1).translate(CX, -0.12, 0)), panel); base.receiveShadow = true; g.add(base)
  }
  for (const [r, w] of [[4.3, 0.045], [8.8, 0.025]]) {   // Cloud Dancer：低對比雙環嵌線（內環呼應中央島、外環是環形動線），不發光
    const ring = new THREE.Mesh(clipXZ(new THREE.RingGeometry(r - w / 2, r + w / 2, 160).rotateX(-Math.PI / 2).translate(CX, 0.032, 0), X0 - 0.3, NWZ - 0.3), lineM)
    ring.name = 'floor_lines'; ring.renderOrder = 3; g.add(ring)
  }
  /* 玻璃帷幕：東、北兩段以外的圓弧 */
  const gq = [], WY = 3.8
  const WIN = [[180, 2.8], [295.5, 2.4], [334, 2.4]]   // Phase 2.1 落地觀景窗（中心角度、寬）：0.55～3.65
  const inWin = (a) => { const d = ((THREE.MathUtils.radToDeg(a) % 360) + 360) % 360; return WIN.some(([c, w]) => Math.abs(((d - c + 540) % 360) - 180) < THREE.MathUtils.radToDeg(w / 2 / R)) }
  for (const [a0, a1] of [[A_E, A_N0], [A_N1, 2 * Math.PI - A_E]]) {
    const n = Math.max(1, Math.round((a1 - a0) * R / 1.35))
    for (let i = 0; i <= n; i++) {
      const u = a0 + (a1 - a0) * i / n
      // 2026-12-07 參考圖：窗只在上面（WY 以上一圈高窗），下面是白色實牆
      if (!(i % 4 === 0 || i === n)) bar('dark', P(u, WY), P(u, H), 0.05, 0.08)   // 高窗的細分隔條（每 4 格一根的白柱在 store-shell.glb）
      if (i === n) break
      const v = a0 + (a1 - a0) * (i + 1) / n
      gq.push([P(u, WY), P(v, WY), P(v, H), P(u, H)])
      if (inWin((u + v) / 2)) {   // 觀景窗：下面 0.55、上面 3.65～3.8 留牆，中間玻璃
        bar('wall', P(u, 0.275, R - 0.02), P(v, 0.275, R - 0.02), 0.16, 0.55); bar('wall', P(u, (3.65 + WY) / 2, R - 0.02), P(v, (3.65 + WY) / 2, R - 0.02), 0.16, WY - 3.65)
        gq.push([P(u, 0.55), P(v, 0.55), P(v, 3.65), P(u, 3.65)])
        bar('dark', P(u, 0.55, R - 0.06), P(v, 0.55, R - 0.06), 0.12, 0.05); bar('dark', P(u, 3.65, R - 0.06), P(v, 3.65, R - 0.06), 0.12, 0.05); bar('dark', P(u, 0.55, R - 0.06), P(u, 3.65, R - 0.06), 0.06, 0.06)
      } else bar('wall', P(u, WY / 2, R - 0.02), P(v, WY / 2, R - 0.02), 0.16, WY)          // 實牆
      bar('white', P(u, WY, R - 0.06), P(v, WY, R - 0.06), 0.3, 0.06)               // 窗台
      bar('glow', P(u, H - 0.2, R - 0.1), P(v, H - 0.2, R - 0.1), 0.02, 0.02)      // 環樑（glb）底下凹槽裡的暖白燈帶（Phase 3：不要霓虹）
    }
  }
  {
    const pos = []
    for (const [a, b, c, d] of gq) pos.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray())
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals()
    const m = new THREE.Mesh(geo, glassM); m.renderOrder = 5; g.add(m)
  }
  /* 屋頂：淺圓錐（白色，底下有放射狀的肋）＋中間圓形天窗 */
  const roofM = panel.clone(); roofM.side = THREE.DoubleSide; roofM.roughness = 0.38; roofM.emissiveIntensity = 0.12   // P1-04；環與環之間看到的屋頂內面別太暗
  const yb = roofY(R + 0.3), hh = H + RH - yb
  const roof = new THREE.Mesh(clip(new THREE.CylinderGeometry(RO, R + 0.3, hh, 160, 1, true).translate(CX, yb + hh / 2, 0)), roofM)
  roof.name = 'roof_cone'; roof.receiveShadow = true; roof.castShadow = true; g.add(roof)
  { const sky = new THREE.Mesh(new THREE.CircleGeometry(RO, 64).rotateX(Math.PI / 2), glassM); sky.name = 'skylight'; sky.position.set(CX, H + RH, 0); sky.renderOrder = 5; g.add(sky) }
  {   // Cloud Dancer 天花板：五層同心環由中間往外一層層降低（鏡頭裡一片片光學元件），北／東直牆處裁掉
    const RINGS = [[3.20, 4.05, 6.78, 0.14, 0.06], [4.20, 5.75, 6.48, 0.18, 0.10], [5.90, 7.65, 6.18, 0.20, 0.13], [7.80, 9.65, 5.90, 0.20, 0.15], [9.80, 11.50, 5.62, 0.18, 0.12]]
    // Phase 2.1：翼形截面——頂面平、底面往下彎 dep（中間最低），內外緣圓角
    const wing = (r0, r1, y0, t, dep) => {
      const pts = [], N = 10, c = 0.05
      for (let i = 0; i <= N; i++) { const u = i / N, r = r0 + c + (r1 - r0 - 2 * c) * u; pts.push([r, y0 - dep * Math.sin(Math.PI * u) ** 0.8]) }   // 底面（內→外）
      for (let i = 1; i <= 3; i++) { const a = -Math.PI / 2 + (Math.PI / 2) * i / 3; pts.push([r1 - c + c * Math.cos(a), y0 + c + c * Math.sin(a)]) }
      pts.push([r1, y0 + t - c]); pts.push([r1 - c, y0 + t]); pts.push([r0 + c, y0 + t]); pts.push([r0, y0 + t - c])
      for (let i = 0; i <= 3; i++) { const a = Math.PI + (Math.PI / 2) * i / 3; pts.push([r0 + c + c * Math.cos(a), y0 + c + c * Math.sin(a)]) }
      pts.push(pts[0]); return pts
    }
    const gs = RINGS.map(([r0, r1, y, t, dep]) => clipXZ(lathe(wing(r0, r1, y, t, dep)), X0 - 0.32, NWZ - 0.05))
    // v2.0 P0-06：五圈都有燈，改在每圈內緣底面往外 30 mm（[寬, 色, 強度]）
    const HCOVE = [[0.030, 0xffb658, 2.6], [0.020, 0xffaa48, 1.8], [0.035, 0xffb658, 2.4], [0.020, 0xffaa48, 1.6], [0.030, 0xffb658, 2.2]]   // 12-08 暖金（參考圖）
    const COVE_R = HYB ? RINGS.map(([r0], k) => r0 + 0.03 + HCOVE[k][0] / 2) : [0, 2, 4].map((k) => RINGS[k][1] - 0.025 - 0.0175)   // 燈槽中心半徑
    gs.forEach((q) => { const p = q.attributes.position, col = new Float32Array(p.count * 3)
      for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i) - CX, p.getZ(i)), d = Math.min(...COVE_R.map((c) => Math.abs(r - c))), c = 0.86 + 0.14 * Math.exp(-d / 0.28); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = c }
      q.setAttribute('color', new THREE.BufferAttribute(col, 3)) })
    solid(mergeGeometries(gs), ceilM, 'ceil_rings').userData.noMerge = true
    // 暖白燈帶：R1／R3／R5 底面外緣往內 40 mm 一條 25 mm 寬（從下面看是一圈細細的暖光，不是霓虹）
    if (!GREY && HYB) RINGS.forEach(([r0, r1, y], k) => {
      const [w, c, I] = HCOVE[k], ra = r0 + 0.03, rb = ra + w
      const cg = clipXZ(new THREE.RingGeometry(ra, rb, 160).rotateX(Math.PI / 2).translate(CX, y - 0.004, 0), X0 - 0.34, NWZ - 0.07)
      const cm = new THREE.Mesh(cg, glowMark(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: c, emissiveIntensity: I, roughness: 1, side: THREE.DoubleSide }))); cm.name = 'ceil_cove'; cm.userData.noMerge = true; g.add(cm)
    })
    else if (!GREY) [[0, 1.65], [2, 1.45], [4, 1.15]].forEach(([k, I]) => {
      const [r0, r1, y] = RINGS[k], ra = r1 - 0.025 - 0.035, rb = r1 - 0.025
      const cg = clipXZ(new THREE.RingGeometry(ra, rb, 128).rotateX(Math.PI / 2).translate(CX, y + 0.012 - 0.002, 0), X0 - 0.34, NWZ - 0.07)
      const cm = new THREE.Mesh(cg, cove(I)); cm.name = 'ceil_cove'; cm.userData.noMerge = true; g.add(cm)
    })
    // 光圈葉片 8 片（每 45°）：內緣貼天窗 3.2、外緣 4.45，同一方向旋轉排列，固定不動
    const blades = []
    for (let k = 0; k < 8; k++) {
      const a0 = k * Math.PI / 4, sh = new THREE.Shape(), N = 10
      for (let i = 0; i <= N; i++) { const u = i / N, a = a0 + u * 0.62; sh[i ? 'lineTo' : 'moveTo'](3.22 * Math.cos(a), 3.22 * Math.sin(a)) }   // 內緣（貼天窗）
      for (let i = N; i >= 0; i--) { const u = i / N, a = a0 + 0.34 + u * 0.5, r = 4.45 - 0.18 * Math.sin(u * Math.PI); sh.lineTo(r * Math.cos(a), r * Math.sin(a)) }   // 外緣往同方向錯開
      blades.push(new THREE.ExtrudeGeometry(sh, { depth: 0.045, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 4 }).rotateX(Math.PI / 2).translate(CX, 6.70 + 0.045 + k * 0.004, 0))
    }
    solid(mergeGeometries(blades), bladeM, 'ceil_blades').userData.noMerge = true
    // Phase 2.1 羽毛 V2：S 形長條薄片，兩端尖（5～10% 寬）、橫向微彎（弧高 8～12% 寬）、大角度扭轉；頂點色做假半透明（中心暖白、邊緣冰藍、局部霧紫、末端珍珠白）
    const C = (h) => new THREE.Color(h), CC = C(0xf8f5f2), CE = C(0xdce7f0), CL = C(0xe8deee), CT = C(0xfff9f2)
    const feather = (deg, r, len, wid, y0, y1, twist, ph) => {
      const NL = 64, NW = 8, pos = [], col = [], idx = [], span = len / r, tmp = new THREE.Color()
      for (let i = 0; i <= NL; i++) {
        const u = i / NL, a = rad(deg) + (u - 0.5) * span, rr = r + 0.35 * Math.sin(2 * Math.PI * (u - 0.5) + ph)   // S 形：半徑一進一出
        const y = y0 + (y1 - y0) * (u * u * (3 - 2 * u)) + 0.1 * Math.sin(Math.PI * 2 * u + ph)
        const w = wid * (0.07 + 0.93 * Math.pow(Math.sin(Math.PI * u), 0.85)), tw = rad(twist) * (u - 0.5) * 2
        const c = V(CX + rr * Math.cos(a), y, rr * Math.sin(a)), out = V(Math.cos(a), 0, Math.sin(a))
        for (let j = 0; j <= NW; j++) {
          const v = j / NW - 0.5, lat = v * w, bend = 0.1 * w * (1 - 4 * v * v)
          pos.push(c.x + out.x * (lat * Math.cos(tw) - bend * Math.sin(tw)), c.y + lat * Math.sin(tw) + bend * Math.cos(tw), c.z + out.z * (lat * Math.cos(tw) - bend * Math.sin(tw)))
          tmp.copy(CC).lerp(CE, 0.35 * Math.min(1, Math.abs(v) * 2.4)).lerp(CL, 0.28 * Math.max(0, Math.sin(u * 9 + ph * 3 + v * 4))).lerp(CT, 0.28 * Math.max(0, Math.abs(u - 0.5) * 2 - 0.6) * 2.5)
          tmp.multiplyScalar(1 - 0.04 * Math.sin(Math.PI * u) * (1 - Math.min(1, Math.abs(v) * 2.4)))   // 12-07 P1-04 中段壓暗 4%，層次清楚一點
          col.push(tmp.r, tmp.g, tmp.b)
        }
        if (i < NL) for (let j = 0; j < NW; j++) { const a0 = i * (NW + 1) + j, b0 = a0 + NW + 1; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1) }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals(); return geo
    }
    solid(mergeGeometries([feather(125, 3.0, 5.6, 0.8, 4.85, 6.10, 70, 0), feather(245, 3.4, 4.2, 0.6, 6.35, 5.20, 50, 1.3), feather(20, 2.8, 2.8, 0.4, 5.55, 6.45, 35, 2.4)]), featherM, 'ceil_feathers').userData.noMerge = true
  }
  {   // 外觀：三層光學式屋頂（外圍遮陽翼、沿坡度的中層翼、天窗冠部）＋外牆水平凹帶
    const roofs = [
      clipXZ(lathe([[11.85, 6.0], [12.9, 6.03], [13.2, 6.12], [13.17, 6.2], [12.9, 6.26], [11.85, 6.35], [11.85, 6.0]]), X0 + 0.3, NWZ + 1.2),   // Roof 1：出挑 1.2，外緣 0.35→0.10，東邊溫室走廊讓位
      clipXZ(lathe([[8.0, roofY(8.0) + 0.02], [10.2, roofY(10.2) + 0.02], [10.24, roofY(10.2) + 0.07], [10.15, roofY(10.15) + 0.12], [8.0, roofY(8.0) + 0.32], [8.0, roofY(8.0) + 0.02]]), X0, NWZ),   // Roof 2：沿屋頂坡
      lathe([[RO + 0.02, roofY(RO) + 0.0], [5.2, roofY(5.2) - 0.02], [5.26, roofY(5.2) + 0.06], [5.18, roofY(5.2) + 0.16], [RO + 0.02, H + RH + 0.15], [RO + 0.02, roofY(RO)]], 128),   // Roof 3：天窗冠部（最高 7.65）
    ]
    solid(mergeGeometries(roofs), roofM, 'roof_layers').userData.noMerge = true
    const bands = [], band = (y0, y1, dz) => {   // 圓弧外牆上的凹帶（不切開牆：深一階的灰色帶）
      for (const [a0, a1] of [[A_E, A_N0], [A_N1, 2 * Math.PI - A_E]]) {
        const n = Math.ceil((a1 - a0) * 40), pos = []
        for (let i = 0; i < n; i++) { const u = a0 + (a1 - a0) * i / n, v = a0 + (a1 - a0) * (i + 1) / n, r = R + 0.07
          if (y0 > 0.5 && y1 < 3.7 && inWin((u + v) / 2)) continue
          pos.push(...P(u, y0, r).toArray(), ...P(u, y1, r).toArray(), ...P(v, y1, r).toArray(), ...P(u, y0, r).toArray(), ...P(v, y1, r).toArray(), ...P(v, y0, r).toArray()) }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals(); bands.push(geo)
      }
    }
    band(0.12, 0.25); band(1.05, 1.17); band(3.55, 3.78)
    const bm = new THREE.Mesh(mergeGeometries(bands), Object.assign(recM.clone(), { side: THREE.DoubleSide })); bm.name = 'ext_bands'; g.add(bm)
  }
  /* 東牆（接溫室）：中間是自動門，兩邊窄窄一段白牆，上面玻璃 */
  const DW = 4.0, EAVE = 3.4, RIDGE = 4.5
  for (const s of [-1, 1]) {
    box('panel', 0.3, H, CH - DW + 0.1, X0 + 0.15, H / 2, s * (DW + (CH - DW + 0.1) / 2))
    pane([V(X0, EAVE, s * DW), V(X0, RIDGE, 0), V(X0, H, 0), V(X0, H, s * DW)])
  }
  bar('white', V(X0 - 0.05, H - 0.15, -CH), V(X0 - 0.05, H - 0.15, CH), 0.3, 0.4)
  bar('glow', V(X0 + 0.2, H - 0.1, -CH), V(X0 + 0.2, H - 0.1, CH), 0.03, 0.02)

  /* ---------- 東牆開口：往溫室的自動門 ---------- */
  // 兩片玻璃推拉門（中間對開，往兩邊滑進固定玻璃前面），上面一條門楣＋馬達箱，兩面各一顆感應器（關著紅燈、開門綠燈）。
  // 人走到門口 3 公尺內就開，離開 1.5 秒後慢慢關；關著的時候擋人（動態碰撞點），開到七成以上才讓人過。
// 動作照真的自動門：開得快、關得慢，起步加速、快到底減速，最後幾公分用很慢的「緩衝」靠上去；關到一半有人來會減速再反開。
// 停下來時門片在滾輪上晃一下。聲音在 door-sfx.js（馬達、皮帶、啟動繼電器、到底的撞擊聲）。
  const DOOR_Y = 2.6, LEAF_W = 1.4, LEAF_H = 2.55, OPEN = 1.36, DX = X0 - 0.12
  box('oak', 0.2, 0.26, DW * 2, X0, DOOR_Y + 0.13, 0)                              // 門楣
  box('oak', 0.2, 0.24, 4.1, X0 - 0.2, DOOR_Y + 0.14, 0)                          // 馬達箱（店內那面）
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
      x.strokeStyle = '#b39c72'; x.lineWidth = 14; x.beginPath(); x.arc(150, h / 2, 82, 0, 7); x.stroke(); x.fillStyle = '#b39c72'; x.beginPath(); x.arc(150, h / 2, 34, 0, 7); x.fill()
      x.fillStyle = '#1d2b30'
      if (LANG === 'en') { x.font = '700 130px "Helvetica Neue", Arial, sans-serif'; x.fillText('PHOTO & OPTICS', 290, h / 2 + 6, w - 320) }
      else { x.font = `bold 140px ${FONT_SANS}`; x.fillText(tr('相機行'), 290, h / 2, 520); x.fillStyle = '#8a8478'; x.font = '600 74px "Helvetica Neue", Arial, sans-serif'; x.fillText('PHOTO & OPTICS', 860, h / 2 + 8, w - 890) }
    })
    const lg = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.9), new THREE.MeshStandardMaterial({ map: t, transparent: true, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.15, roughness: 0.6 }))
    lg.position.set(CX, 4.55, NWZ - 0.02); lg.rotation.y = Math.PI; g.add(lg)
    box('cyan', NCH * 2 - 0.4, 0.04, 0.05, CX, 3.75, NWZ - 0.03)   // 格櫃上面一條 LED
  }

  /* ---------- 店外入口（Phase 2.1）：拿掉黑色燈箱；5.4 寬門廊外框（深 0.65）＋兩根圓柱＋金屬立體字 ---------- */
  // 東邊外面是溫室通道（簷 3.4、脊 4.5），ChatGPT 給的 4.6 高會穿出通道屋頂 → 外框頂壓到 3.95、上角圓 1.2，字放在門楣 3.58
  {
    const mk = mark()
    solid(archGeo(5.4, 3.95, 4.4, 3.2, 1.2, 0.9, 0.65), furnM, 'portal')
    xform(mk, new THREE.Matrix4().makeTranslation(X0 + 0.3, 0, 0).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)))
    for (const sz of [-1, 1]) addCollider(X0 + 0.62, sz * 2.45, 0.32, 4)
    for (const sz of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 3.45, 32), furnM); c.position.set(X0 + 0.62, 1.725, sz * 3.55); c.castShadow = c.receiveShadow = true; c.name = 'portal_col'; g.add(c); addCollider(c.position.x, c.position.z, 0.34, 3.5) }
    const t = canvasTex(2048, 160, (x, w, h) => {
      x.clearRect(0, 0, w, h); x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillStyle = '#ffffff'
      if (LANG === 'en') { x.font = '600 128px "Helvetica Neue", Arial, sans-serif'; x.fillText('P H O T O  &  O P T I C S', w / 2, h / 2 + 4, w - 40) }
      else { x.font = `bold 132px ${FONT_SANS}`; x.textAlign = 'right'; x.fillText(tr('相機行'), w / 2 - 60, h / 2, 640); x.font = '600 96px "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'left'; x.fillText('P H O T O  &  O P T I C S', w / 2 - 10, h / 2 + 6, w / 2 - 20) }
    })
    const LW = 3.8, LH = LW * 160 / 2048, LX = X0 + 0.3 + 0.65 + 0.016
    const front = new THREE.Mesh(new THREE.PlaneGeometry(LW, LH), new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, color: 0x858c92, roughness: 0.3, metalness: 0.75, emissive: 0x6a7076, emissiveMap: t, emissiveIntensity: 0.6 }))
    front.rotation.y = Math.PI / 2; front.position.set(LX + 0.025, 3.58, 0); front.name = 'sign_letters'; g.add(front)
    const back = new THREE.Mesh(front.geometry, new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, color: 0x6d7276, roughness: 0.4, metalness: 0.5 }))   // 後面一層深一點：斜著看有 25 mm 厚度
    back.rotation.y = Math.PI / 2; back.position.set(LX + 0.004, 3.575, 0.006); g.add(back)
    if (!GREY) { const cl = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.01, 4.0), cove(0.9)); cl.position.set(X0 + 0.62, 3.2 - 0.006, 0); cl.name = 'portal_cove'; g.add(cl) }   // 門廊內側上緣藏一條暖白燈帶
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
    for (const [x0, x1] of WALL2 ? [] : [[X0 - 0.6, -79.2], [-84.4, X1 + 0.6]]) {   // v2.1：西段花槽（238～260°）讓給鏡頭牆櫃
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
  ;[].forEach((id, k) => {   // Cloud Dancer：櫃台前面包了弧形殼，裡面原本躺著的六支鏡頭（l1 l2 l3 l4 l2 l1）看不到了 → 不放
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
    const pr = new THREE.Group(); pr.position.set(-81.2, ch + 0.03, cz + 0.12); pr.rotation.y = 0; g.add(pr)   // 12-13 使用者：出紙口原本朝客人（反了）→ 朝老闆（+z）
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
  if (!UE_SHOP) {   // 12-13 UE 版使用者「桌子上白綠那個袋子移除」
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


  // 身後：12-07 Phase 2.1 北牆櫃改 5 個模組（寬 1.2、間隔 0.15、每座 3 層），圓角框 0.18，背板退 0.26 自己發暖光；下面抽屜櫃
  const SX0 = -79.3, SX1 = -85.9, SB = HZ - 0.32, SD = 0.42, SY0 = 0.95, SY1 = 3.35, MW = 1.2, MG = 0.15, IN = 0.26
  const sfz = SB - SD, rowH = (SY1 - SY0 - 0.1) / 3
  addStoreBox(SX1 - 0.05, SX0 + 0.05, SB - SD - 0.04, SB)   // 格櫃＋抽屜櫃
  box('walnut', SX0 - SX1 + 0.1, SY0 - 0.02, SD + 0.04, (SX0 + SX1) / 2, (SY0 - 0.02) / 2, SB - SD / 2 - 0.02)   // 下面的抽屜櫃
  const MODS = [['b1', 'l1', 'P'], ['l3', 'PP', 'b2'], ['l5', 'b3', 'l2'], ['P', 'l4', 'b1'], ['l2', 'b2', 'PP']]
  MODS.forEach((col, mi) => {
    const xc = SX0 - MW / 2 - mi * (MW + MG)
    geos.walnut.push(frameGeo(MW, SY1 - SY0, MW - 0.1, SY1 - SY0 - 0.1, 0.18, 0.13, 0.18, 0.13, IN + 0.02, 0.05).rotateY(Math.PI).translate(xc, SY0, sfz))
    box('walnut', MW, SY1 - SY0, SD - IN - 0.02, xc, (SY0 + SY1) / 2, sfz + IN + 0.02 + (SD - IN - 0.02) / 2)   // 框後面的實體
    box('glow', MW - 0.1, SY1 - SY0 - 0.1, 0.02, xc, (SY0 + SY1) / 2, sfz + IN + 0.01)
    for (let k = 1; k < 3; k++) box('oak', MW - 0.1, 0.03, IN, xc, SY0 + 0.05 + k * rowH, sfz + IN / 2)
    for (const y of [0.32, 0.68]) { box('charcoal', MW - 0.08, 0.012, 0.01, xc, y + 0.17, sfz - 0.025); box('steel', 0.16, 0.018, 0.025, xc, y, sfz - 0.035) }   // 抽屜縫、把手
    col.forEach((id, rj) => {
      const x = xc, y = SY0 + 0.05 + (2 - rj) * rowH + 0.015, z = sfz + IN / 2
      if (id[0] === 'P') { pack(0.24, 0.18, 0.2, x - 0.2, y, z, 0.15); pack(0.2, 0.15, 0.17, x + 0.18, y, z, -0.2); if (id === 'PP') pack(0.16, 0.12, 0.13, x, y, z, 0.4); return }
      const m = showModel(id)
      m.scale.setScalar(1.25)
      if (id[0] === 'l') m.rotation.x = Math.PI / 2; else m.rotation.y = Math.PI + 0.35
      const fit = () => { m.position.set(0, 0, 0); m.updateMatrixWorld(true); return new THREE.Box3().setFromObject(m) }
      let bb = fit()
      if (bb.max.y - bb.min.y > rowH - 0.12) { m.rotation.set(0, Math.PI / 2 + 0.2, 0); bb = fit() }
      if (bb.max.z - bb.min.z > IN - 0.04) { m.scale.multiplyScalar((IN - 0.04) / (bb.max.z - bb.min.z)); bb = fit() }
      if (bb.max.x - bb.min.x > MW - 0.2) { m.scale.multiplyScalar((MW - 0.2) / (bb.max.x - bb.min.x)); bb = fit() }
      m.position.set(x - (bb.min.x + bb.max.x) / 2, y - bb.min.y + 0.002, z - (bb.min.z + bb.max.z) / 2)
      g.add(m)
      box('white', 0.11, 0.045, 0.003, x, y + 0.04, sfz + 0.01)   // 小價格條
    })
  })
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

  /* ---------- Cloud Dancer Zone F：弧形接待櫃台（包在原本直櫃台外面，檯面上的平板、刷卡機照舊）＋北牆三組曲面展示龕 ---------- */
  {
    const xa = cx1 + NDX - 0.25, xb = cx0 + NDX + 0.25, xm = (xa + xb) / 2, hw = (xb - xa) / 2, zb = cz + NDZ + cd / 2 + 0.04
    const zf = (x, ins = 0) => cz + NDZ - cd / 2 - 0.03 - 0.5 * (1 - ((x - xm) / hw) ** 2) + ins   // 正面中間往室內凸 0.5
    const outline = (ins) => {   // 平面輪廓（shape 的 y＝-z），兩端圓角
      const sh = new THREE.Shape(), N = 40, r = 0.42
      for (let i = 0; i <= N; i++) { const x = xa + ins + r + (xb - xa - 2 * ins - 2 * r) * i / N; sh[i ? 'lineTo' : 'moveTo'](x, -zf(x, ins)) }
      sh.quadraticCurveTo(xb - ins, -zf(xb - ins, ins), xb - ins, -(zf(xb, ins) + zb) / 2); sh.quadraticCurveTo(xb - ins, -zb, xb - ins - r, -zb)
      sh.lineTo(xa + ins + r, -zb); sh.quadraticCurveTo(xa + ins, -zb, xa + ins, -(zf(xa, ins) + zb) / 2); sh.quadraticCurveTo(xa + ins, -zf(xa + ins, ins), xa + ins + r, -zf(xa + ins + r, ins))
      return sh
    }
    const slab = (ins, y0, y1, m, name) => solid(new THREE.ExtrudeGeometry(outline(ins), { depth: y1 - y0, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(0, y0, 0), m, name)
    slab(0.12, 0, 0.12, recM, 'f_kick'); slab(0, 0.13, 1.008, counterM, 'f_counter'); slab(-0.03, 1.02, 1.073, oak, 'f_top')
    for (let i = 0; i <= 8; i++) { const x = xa + 0.4 + (xb - xa - 0.8) * i / 8; addCollider(x, zf(x) + 0.35, 0.36, 1.2) }
    addStoreBox(xa, xb, zf(xm) - 0.02, zb)
    // 背牆：三個圓頂開口框住原本的三腳架台、燈箱格櫃、相機包櫃（內容不動），整片往室內厚 0.47
    const ZW = NWZ - 0.47, HW = 3.95, OP = [[-93.0, -90.72, 3.55], [-90.56, -83.86, 3.55], [-83.72, -80.45, 3.55]]
    const sh = new THREE.Shape(); sh.moveTo(CX - NCH, 0); sh.lineTo(CX + NCH, 0); sh.lineTo(CX + NCH, HW); sh.lineTo(CX - NCH, HW); sh.lineTo(CX - NCH, 0)
    for (const [a, b, h] of OP) sh.holes.push(rrPath(b - a, h, 0.62, 0.01, a, 0.02))   // 開口離地 2 公分（洞碰到外框三角化會壞）
    const wg = new THREE.ExtrudeGeometry(sh, { depth: 0.47, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, ZW)
    solid(wg, panel, 'f_backwall')
  }

  /* ---------- Cloud Dancer Zone B：中央光學展示島（非對稱雙曲線，像橫著漂浮的一片雲）＋600mm 主角鏡頭 ---------- */
  // v1.5 P1-01（ChatGPT）：旗艦 600mm 只在中央主角台這支加工業細節（手上那支、層架上的不動）：烤漆 #E8E7DF、橡膠對焦環（法線刻紋）、金屬接環、
  // 鏡筒接縫、側面功能區、頂部 600mm F4 印字、深色鍍膜前鏡片、遮光罩消光內壁。尺寸照原模型（展示時放大 2 倍）；鏡頭軸＝本地 -z
  const heroLens = (hero) => {
    const src = gearModel.l5; src.updateMatrixWorld(true)
    const inv = new THREE.Matrix4().copy(src.matrixWorld).invert(), prof = []
    const bar = src.getObjectByName('Barrel')
    if (bar) { const p = bar.geometry.attributes.position, M = new THREE.Matrix4().multiplyMatrices(inv, bar.matrixWorld), v = V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); prof.push([v.z, Math.hypot(v.x, v.y)]) } }
    const rAt = (z) => { let r = 0; for (const [zz, rr] of prof) if (Math.abs(zz - z) < 0.006 && rr > r) r = rr; return r || 0.08 }
    const own = new Map(); hero.traverse((o) => { if (!o.isMesh) return; const nm = o.material.name
      if (nm === 'LensWhite') { if (!own.has(nm)) { const c = prodM(new THREE.MeshStandardMaterial({ color: 0xe8e7df, roughness: 0.34, metalness: 0.05 })); c.envMapIntensity = 0.4; own.set(nm, c) }   /* clone 不會帶 onBeforeCompile，要重新走 prodM；外面草地的環境反射會把白漆染綠 → 0.4 */ o.material = own.get(nm) }
      else if (nm === 'Glass') { if (!own.has(nm)) own.set(nm, new THREE.MeshPhysicalMaterial({ color: 0x253c3b, roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 0.35, iridescenceIOR: 1.4, envMapIntensity: 1.1 })); o.material = own.get(nm) } })
    const ring = (z, w, dr, m, seg = 64, th0 = 0, thL = Math.PI * 2) => { const r = rAt(z) + dr; const ms = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, seg, 1, true, th0, thL).rotateX(-Math.PI / 2).translate(0, 0, z), m); ms.castShadow = true; hero.add(ms); return ms }
    const nT = canvasTex(512, 4, (c, w, h) => { const im = c.createImageData(w, h); for (let x = 0; x < w; x++) { const s = Math.sin(x / w * Math.PI * 2 * 96); for (let y = 0; y < h; y++) { const i = (y * w + x) * 4; im.data[i] = 128 + 110 * s; im.data[i + 1] = 128; im.data[i + 2] = 230; im.data[i + 3] = 255 } } c.putImageData(im, 0, 0) })
    nT.colorSpace = THREE.NoColorSpace
    const rubber = prodM(new THREE.MeshStandardMaterial({ color: 0x303336, roughness: 0.84, metalness: 0, normalMap: nT, normalScale: new THREE.Vector2(0.9, 0.9) }))
    const metal = prodM(new THREE.MeshStandardMaterial({ color: 0xa7adb2, roughness: 0.25, metalness: 0.9 }))
    const seam = new THREE.MeshBasicMaterial({ color: 0x55585b })
    const ctl = prodM(new THREE.MeshStandardMaterial({ color: 0x42464a, roughness: 0.58, metalness: 0 }))
    ring(-0.315, 0.042, 0.0018, rubber, 96)                                  // 對焦環 42 mm
    ring(-0.29, 0.005, 0.0022, metal); ring(-0.34, 0.005, 0.0022, metal)      // 對焦環兩側金屬接環
    ring(-0.215, 0.007, 0.0012, metal)                                       // 中段接環
    for (const z of [-0.18, -0.25, -0.385, -0.42]) ring(z, 0.0011, 0.0004, seam, 64)   // 鏡筒接縫
    ring(-0.115, 0.065, 0.0009, ctl, 24, Math.PI / 2 - 0.26, 0.52)           // 側面功能區 65×40 mm（原本的開關在上面）
    const tT = canvasTex(64, 512, (c, w, h) => { c.clearRect(0, 0, w, h); c.save(); c.translate(w / 2, h / 2); c.rotate(-Math.PI / 2); c.fillStyle = '#4a4f53'; c.font = '600 40px "Helvetica Neue", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('600mm  F4', 0, 2); c.restore() })
    ring(-0.255, 0.09, 0.0007, new THREE.MeshBasicMaterial({ map: tT, transparent: true, depthWrite: false, color: 0xd8d8d8 }), 16, -0.09, 0.18).castShadow = false   // 頂部型號印字
    let hf = 1, hb = 1, z0 = -0.45, z1 = -0.6; const hood = src.getObjectByName('Hood'); if (hood) { const p = hood.geometry.attributes.position, M = new THREE.Matrix4().multiplyMatrices(inv, hood.matrixWorld), v = V(); let zmin = 0, zmax = -1; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); zmin = Math.min(zmin, v.z); zmax = Math.max(zmax, v.z) } for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); const r = Math.hypot(v.x, v.y); if (v.z < zmin + 0.01) hf = Math.min(hf, r); if (v.z > zmax - 0.01) hb = Math.min(hb, r) } z0 = zmax - 0.004; z1 = zmin + 0.004 }   /* 遮光罩只有兩端有頂點：照兩端內緣做錐形內壁 */
    if (hf > 0.2) hf = 0.096; if (hb > 0.2) hb = 0.09
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(hf - 0.004, hb - 0.004, z0 - z1, 48, 1, true).rotateX(-Math.PI / 2).translate(0, 0, (z0 + z1) / 2), prodM(new THREE.MeshStandardMaterial({ color: 0x202225, roughness: 0.88, side: THREE.BackSide }))); inner.material.envMapIntensity = 0; hero.add(inner)   // 遮光罩消光內壁
    { const gl = src.getObjectByName('FrontGlass'); let gr = 0.071; if (gl) { gl.geometry.computeBoundingBox(); gr = gl.geometry.boundingBox.max.x } const an = new THREE.Mesh(new THREE.RingGeometry(gr + 0.0015, hb - 0.004, 48).rotateY(Math.PI).translate(0, 0, z0 - 0.003), prodM(new THREE.MeshStandardMaterial({ color: 0x202225, roughness: 0.88, side: THREE.DoubleSide }))); an.material.envMapIntensity = 0; hero.add(an) }   // 鏡片外圈到遮光罩之間的白色端面也塗黑
  }
  let holo = null
  if (!HYB) {   // Phase 2.1：長 6.0、最寬 2.9、腰 2.4、檯面頂 0.85，長軸轉 35°；截面照 ChatGPT 的高度／縮放表往下收，底下 60 mm 凹槽、頂 45 mm 檯面、側面一條不對稱珍珠凹帶
    const mkI = mark()
    const ctrl = [[3.0, 0.05], [2.5, 1.19], [1.39, 1.45], [0.05, 1.2], [-1.44, 1.26], [-2.56, 0.95], [-3.0, -0.02], [-2.53, -1.04], [-1.33, -1.16], [0.0, -1.2], [1.44, -1.45], [2.56, -1.16]]
    const cur = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => V(x, 0, z)), true, 'centripetal')
    const NS = 160, base = cur.getSpacedPoints(NS).slice(0, NS)
    const nrm = base.map((p, i) => { const a = base[(i + NS - 1) % NS], b = base[(i + 1) % NS]; const t = V(b.x - a.x, 0, b.z - a.z).normalize(); return V(t.z, 0, -t.x) })
    if (base[0].x * nrm[0].x + base[0].z * nrm[0].z < 0) nrm.forEach((n) => n.negate())
    const PRO = [[0, 0.80], [0.08, 0.82], [0.15, 0.86], [0.30, 0.90], [0.55, 0.94], [0.78, 0.98], [0.85, 1.0]]
    const sAt = (y) => { for (let k = 1; k < PRO.length; k++) if (y <= PRO[k][0]) { const [y0, s0] = PRO[k - 1], [y1, s1] = PRO[k]; return s0 + (s1 - s0) * (y - y0) / (y1 - y0) } return 1 }
    const loft = (levels, m, name, capTop = false) => {   // levels：每層一個 (i) => [y, 縮放, 內縮]
      const pos = [], idx = [], uv = []
      levels.forEach((f, j) => base.forEach((p, i) => { const [y, sc, ins] = f(i); pos.push(CX + p.x * sc - nrm[i].x * ins, y, p.z * sc - nrm[i].z * ins); uv.push(i / NS, j / (levels.length - 1)) }))
      for (let j = 0; j < levels.length - 1; j++) for (let i = 0; i < NS; i++) { const a = j * NS + i, b = j * NS + (i + 1) % NS, c = a + NS, d = b + NS; idx.push(a, b, c, b, d, c) }
      if (capTop) { const off = (levels.length - 1) * NS, c0 = pos.length / 3; let cx = 0, cz = 0, cy = 0; for (let i = 0; i < NS; i++) { cx += pos[(off + i) * 3]; cy = pos[(off + i) * 3 + 1]; cz += pos[(off + i) * 3 + 2] } pos.push(cx / NS, cy, cz / NS); uv.push(0.5, 0.5); for (let i = 0; i < NS; i++) idx.push(off + i, c0, off + (i + 1) % NS) }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals()
      const ms = solid(geo, m, name); ms.material.side = THREE.DoubleSide; return ms
    }
    const TAU = Math.PI * 2, u = (i) => i / NS
    const bc = (i) => 0.42 + 0.07 * Math.sin(TAU * u(i) + 0.8), bw = (i) => 0.12 + 0.16 * (0.5 + 0.5 * Math.sin(TAU * u(i))), bd = (i) => 0.02 + 0.015 * (0.5 + 0.5 * Math.sin(TAU * u(i) + 0.4))
    const yb = (i) => bc(i) - bw(i) / 2, yt = (i) => bc(i) + bw(i) / 2, TOP = 0.805
    loft([() => [0, 0.8, 0.06], () => [0.06, 0.8, 0.06], () => [0.06, 0.8, 0]], recM, 'i_groove')                          // 底下 60 mm 凹槽
    loft([() => [0.022, 0.81, 0.06], () => [0.036, 0.81, 0.06]], ledIslM, 'led_island')   // v1.3：凹槽裡一圈暖光燈條，島像浮在地上
    const K = 6, lower = [], upper = []
    for (let k = 0; k <= K; k++) { lower.push((i) => { const y = 0.06 + (yb(i) - 0.06) * k / K; return [y, sAt(y), 0] }); upper.push((i) => { const y = yt(i) + (TOP - yt(i)) * k / K; return [y, sAt(y), 0] }) }
    loft(lower, islandLowM, 'i_body'); loft(upper, islandM, 'i_body')
    loft([(i) => [yb(i), sAt(yb(i)), 0], (i) => [yb(i), sAt(yb(i)), bd(i)], (i) => [bc(i), sAt(bc(i)), bd(i) + 0.004], (i) => [yt(i), sAt(yt(i)), bd(i)], (i) => [yt(i), sAt(yt(i)), 0]], pearlM, 'i_band')
    loft([() => [TOP, 1.0, 0.012], () => [TOP + 0.006, 1.0, 0], () => [0.845, 1.0, 0], () => [0.85, 1.0, 0.008]], topM, 'i_top', true)   // 45 mm 檯面
    {   // v1.4 P1-02-A 主角區 inlay：2.20×1.12、圓角 0.12 暖灰石材，平貼檯面（主角台坐在上面）
      const ig = new THREE.ShapeGeometry(rrShape(2.2, 1.12, 0.12, 0.12, -1.1, -0.56), 12).rotateX(-Math.PI / 2)
      const uv = ig.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.6, uv.getY(i) * 0.6)
      const ms = solid(ig.translate(CX, 0.8515, 0), inlayM, 'i_inlay'); ms.castShadow = false
    }
    // 主角台 1.5×0.85、頂 1.08；上面再一個 0.1 的小座，600mm 放大 2 倍
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.71, 0.23, 72).scale(1, 1, 0.85 / 1.5), [topM, heroTopM, topM]); plat.position.set(CX, 0.965, 0); plat.castShadow = plat.receiveShadow = true; g.add(plat)
    {   // v1.3 ChatGPT P0-02C：旗艦台＝上層緞面鈦（#BFC5CA）＋4 mm 鈦分隔環＋近鏡頭刻字 OPTICAL SERIES / 600
      heroTopM.color.setHex(0xbfc5ca); heroTopM.roughness = 0.28; heroTopM.metalness = 0.35; heroTopM.emissiveIntensity = 0.22
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.754, 0.754, 0.004, 72).scale(1, 1, 0.85 / 1.5), tiM); ring.name = 'i_ring'; ring.position.set(CX, 1.058, 0); g.add(ring)
      const et = canvasTex(512, 96, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#5d646a'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '500 34px "Helvetica Neue", Arial, sans-serif'; c.letterSpacing = '6px'; c.fillText('OPTICAL SERIES  /  600', w / 2, h / 2 + 2) })
      const en = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.064), new THREE.MeshBasicMaterial({ map: et, transparent: true, depthWrite: false })); en.rotation.set(-Math.PI / 2, 0, Math.PI / 2, 'YXZ'); en.position.set(CX + 0.6, 1.0815, 0); en.renderOrder = 2; g.add(en)
    }
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.1, 48), champ); st.position.set(CX, 1.13, 0); g.add(st)
    for (const sx of [-2.05, 2.05]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.29, 0.07, 48), topM); d.position.set(CX + sx, 0.885, 0); d.castShadow = d.receiveShadow = true; g.add(d) }
    const seat = (m, x, y, ry) => { m.rotation.y = ry; m.position.set(0, 0, 0); m.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(m), c = bb.getCenter(V()); m.position.set(CX + x - c.x, y - bb.min.y, -c.z); g.add(m); return m }
    const hero = showModel('l5'); hero.scale.setScalar(2.0); heroLens(hero); seat(hero, 0, 1.18, Math.PI / 2)   // 島轉 35°，主角鏡頭跟著轉，剛好對入口偏 35°
    const sb = (id) => { const m = showModel(id); m.scale.multiplyScalar(1.5); return m }   // 島上展示放大 1.5（跟 2 倍主角鏡頭比例協調；購買／手上的照舊）
    seat(sb('b2'), -2.05, 0.92, Math.PI / 2 - 0.35); seat(sb('b3'), 2.05, 0.92, Math.PI / 2 + 0.35)
    {   // Phase 3.1 光學資訊裝置：0.85×0.42、傾 65°、底 0.90；600mm 鏡片剖面＋光路
      const ot = canvasTex(1024, 512, (c, w, h) => {
        c.fillStyle = '#eaf1f5'; c.fillRect(0, 0, w, h); c.strokeStyle = '#d3dee5'; c.lineWidth = 1
        for (let x = 40; x < w; x += 40) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke() } for (let y = 40; y < h; y += 40) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke() }
        const ax = 250; c.strokeStyle = '#7ca7bb'; c.lineWidth = 2; c.setLineDash([8, 6]); c.beginPath(); c.moveTo(40, ax); c.lineTo(w - 40, ax); c.stroke(); c.setLineDash([])
        ;[[150, 120, 26], [205, 108, 14], [330, 82, 18], [395, 74, 10], [560, 52, 12], [640, 44, 8]].forEach(([x, r, t]) => { c.lineWidth = 3; c.beginPath(); c.ellipse(x, ax, t, r, 0, 0, 7); c.stroke() })
        c.lineWidth = 1.6; for (const y0 of [-110, -70, -30, 30, 70, 110]) { c.beginPath(); c.moveTo(60, ax + y0); c.lineTo(150, ax + y0); c.quadraticCurveTo(500, ax + y0 * 0.45, 880, ax); c.stroke() }
        c.fillStyle = '#7ca7bb'; c.beginPath(); c.arc(880, ax, 6, 0, 7); c.fill()
        c.fillStyle = '#35434d'; c.font = '600 34px "Helvetica Neue", Arial, sans-serif'; c.fillText('600mm  f/4  OPTICAL PATH', 40, 452)
        c.fillStyle = '#687c89'; c.font = '22px "Helvetica Neue", Arial, sans-serif'; c.fillText('FOCAL LENGTH 600 mm  \u00b7  12\u00d7 vs 50 mm  \u00b7  FILL THE FRAME AT 30 m', 40, 488)
        c.fillStyle = '#82acbf'; c.font = '600 20px "Helvetica Neue", Arial, sans-serif'; c.fillText('FOCAL PLANE', 830, 300)
      })
      const og = new THREE.Group(); og.position.set(CX - 0.9, 0, -1.0); og.rotation.y = Math.PI
      const inner = new THREE.Group(); inner.position.set(0, 0.9 + 0.21 * Math.sin(rad(65)), -0.21 * Math.cos(rad(65))); inner.rotation.x = -rad(25); og.add(inner)
      const ob = new THREE.Mesh(new RoundedBoxGeometry(0.87, 0.44, 0.02, 2, 0.008), furnM); ob.position.z = -0.011; inner.add(ob)
      inner.add(new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.42), new THREE.MeshStandardMaterial({ map: ot, roughness: 0.5, emissive: 0xffffff, emissiveMap: ot, emissiveIntensity: 0.3 })))
      const ft = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.1), steel); ft.position.set(0, 0.875, -0.05); og.add(ft)
      g.add(og)
    }
    // 12-07 空氣牆修正：玩家照檯面真的輪廓擋（poly）；圓形碰撞縮到輪廓裡面，只留給老闆找路用（以前兩端圓形超出台尖 0.3 m）
    for (const [x, r] of [[-2.0, 0.75], [-0.7, 1.0], [0.7, 1.0], [2.0, 0.75]]) addCollider(CX + x, 0, r, 1.1)
    addStoreBox(CX - 3.0, CX + 3.0, -1.45, 1.45, 1.0); storeBoxes[storeBoxes.length - 1].poly = base.map((p) => [CX + p.x * 1.005, p.z * 1.005])
    xform(mkI, new THREE.Matrix4().makeTranslation(CX, 0, 0).multiply(new THREE.Matrix4().makeRotationY(rad(35))).multiply(new THREE.Matrix4().makeTranslation(-CX, 0, 0)))
  }

  /* ---------- v2.0 The Hybrid Wing（12-07 使用者參考圖：中間改藝術裝置、半鳥半機械的樹麻雀；ChatGPT 規格 docs/STORE_CLOUD_DANCER_SPEC.txt 最後） ---------- */
  const hybM = {}
  if (HYB) {
    const goldM = new THREE.MeshPhysicalMaterial({ color: 0xc8b89e, roughness: 0.28, metalness: 0.85, clearcoat: 0.35 })
    const lathe2 = (pts, m, name, seg = 160) => solid(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg).translate(CX, 0, 0), m, name)
    const arc = (cx, cy, r, a0, a1, n = 6) => [...Array(n + 1)].map((_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] })
    const lowM = archM(0xcdb492, 0.40, 0, 0.03), sideM = archM(0xd8c19f, 0.36, 0, 0.04), topHM = archM(0xdfccad, 0.30, 0, 0.04)   // 12-08 使用者「鳥下面太白」→ 參考圖的暖米色
    Object.assign(hybM, { lowM, sideM, topHM })
    // 下層：徑 4.90、高 .42；底下內縮一圈踢腳（燈帶藏在裡面）
    lathe2([[0, 0], [2.30, 0], [2.30, 0.10], ...arc(2.40, 0.15, 0.05, -Math.PI / 2, 0), [2.45, 0.36], ...arc(2.39, 0.36, 0.06, 0, Math.PI / 2), [0, 0.42]].reverse(), lowM, 'h_low')
    // 上層：徑 5.40、厚 .16（外挑 0.25）；側緣跟檯面分開
    lathe2([[0, 0.42], [2.62, 0.42], ...arc(2.65, 0.47, 0.05, -Math.PI / 2, 0), [2.70, 0.53], ...arc(2.65, 0.53, 0.05, 0, Math.PI / 2), [2.55, 0.58]].reverse(), sideM, 'h_side')
    solid(new THREE.CircleGeometry(2.6, 160).rotateX(-Math.PI / 2).translate(CX, 0.5802, 0), topHM, 'h_top')
    const band = new THREE.Mesh(new THREE.CylinderGeometry(2.453, 2.453, 0.006, 160, 1, true).translate(CX, 0.414, 0), goldM); band.name = 'h_trim'; g.add(band)
    const inlay = new THREE.Mesh(new THREE.RingGeometry(2.94, 2.956, 160).rotateX(-Math.PI / 2).translate(CX, 0.0025, 0), new THREE.MeshStandardMaterial({ color: 0xb5a48b, roughness: 0.38, metalness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 })); inlay.name = 'h_inlay'; g.add(inlay)
    const ledHM = glowMark(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffa94a, emissiveIntensity: 2.3, roughness: 1 })); hybM.ledHM = ledHM
    const led = new THREE.Mesh(new THREE.CylinderGeometry(2.37, 2.37, 0.018, 160, 1, true).translate(CX, 0.065, 0), ledHM); led.name = 'led_hyb'; g.add(led)
    { const l2 = new THREE.Mesh(new THREE.CylinderGeometry(2.704, 2.704, 0.018, 160, 1, true).translate(CX, 0.462, 0), ledHM); l2.name = 'led_hyb'; g.add(l2) }   // 12-08 參考圖：上層側面下緣一圈金色燈帶
    // 三條金色絲帶：扁的金屬帶（外殼）＋中間一條比較窄、比較厚的發光內芯（兩面都看得到）
    const ribbon = (f, n, w, t, closed) => {   // f(u) → [角度, 半徑, 高度]；寬度方向＝跟切線垂直、往上，再沿切線扭 ±15°
      const P = [], pos = [], idx = []
      for (let i = 0; i <= n; i++) { const [a, r, y] = f(i / n); P.push(V(CX + r * Math.cos(a), y, r * Math.sin(a))) }
      for (let i = 0; i <= n; i++) {
        const T = P[Math.min(n, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize(), up = V(0, 1, 0).addScaledVector(T, -T.y).normalize()
        const tw = 0.26 * Math.sin(i / n * Math.PI * 4), W = up.clone().applyAxisAngle(T, tw), N = T.clone().cross(W).normalize()
        for (const [sw, sn] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pos.push(...P[i].clone().addScaledVector(W, sw * w / 2).addScaledVector(N, sn * t / 2).toArray())
      }
      for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4, c = a + 4, d = b + 4; idx.push(a, c, b, b, c, d) }
      if (!closed) { const e = n * 4; idx.push(0, 1, 2, 0, 2, 3, e, e + 2, e + 1, e, e + 3, e + 2) }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); const ng = geo.toNonIndexed(); ng.computeVertexNormals(); return ng
    }
    const TAU = Math.PI * 2, d2r = (d) => d * Math.PI / 180
    const RIB = [   // [路徑, 段數, 寬, 厚, 內芯強度]
      [(u) => { const a = d2r(-160 + 320 * u); return [a, 1.875 + 0.27 * Math.sin(a * 1.5 + 0.6), 1.04 + 0.26 * Math.sin(a + 0.9)] }, 128, 0.045, 0.008, 2.0],   // A 基部斜橢圓
      [(u) => { const a = d2r(-165 + 330 * u); return [a, 2.2 + 0.33 * Math.sin(a * 2 + 0.4), 2.82 + 1.6 * Math.cos(2 * a) * (0.85 + 0.15 * Math.sin(a))] }, 192, 0.065, 0.010, 3.0],   // B 主環：前後高、兩側（翅膀下）低
      [(u) => { const a = d2r(110 + 200 * u); return [a, 1.4 + 1.15 * Math.sin(Math.PI * u), 3.9 + 1.05 * Math.sin(Math.PI * u * 1.2) ** 2] }, 96, 0.025, 0.005, 2.2],   // C 上方 S 曲線
    ]
    const shells = [], cores = []
    for (const [f, n, w, t] of RIB) { shells.push(ribbon(f, n, w * 1.25, t)); cores.push(ribbon(f, n, w * 0.55, t + 0.006)) }
    const ribGM = glowMark(new THREE.MeshStandardMaterial({ color: 0xc9a46a, roughness: 0.3, metalness: 0.6, emissive: 0xf0b868, emissiveIntensity: 0.55 })); hybM.ribGM = ribGM   // 金帶本身也微微發光（參考圖是一條條亮金線，不是暗金屬）
    const ribM = solid(mergeGeometries(shells), ribGM, 'h_ribbon'); ribM.userData.noGrid = true
    const coreM = glowMark(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffb85c, emissiveIntensity: 1.7, roughness: 0.38 })); hybM.coreM = coreM
    const cm = new THREE.Mesh(mergeGeometries(cores), coreM); cm.name = 'h_ribcore'; cm.userData.noGrid = true; g.add(cm)
    // 說明牌：θ0°、r 2.20、下緣 .58、0.95×0.42、55°，朝東入口
    // 12-08 使用者「移除 Hybrid Wing 那個牌子」→ 不建（程式留著，?hsign=1 看得到）
    if (new URLSearchParams(location.search).get('hsign') === '1') {
      const t = canvasTex(1024, 452, (c, w, h) => {
        c.fillStyle = '#f5f1e9'; c.fillRect(0, 0, w, h); c.textBaseline = 'alphabetic'
        c.fillStyle = '#867354'; c.font = '600 22px "Helvetica Neue", Arial, sans-serif'; c.letterSpacing = '5px'; c.fillText('BIRDWATCHING  ·  INSTALLATION 01', 56, 74); c.fillRect(56, 92, 48, 3)
        c.letterSpacing = '0px'; c.fillStyle = '#34332f'; c.font = '600 72px "EB Garamond", Georgia, serif'; c.fillText('The Hybrid Wing', 56, 178)
        c.fillStyle = '#867354'; c.font = 'italic 30px "EB Garamond", Georgia, serif'; c.fillText('Nature × Optics', 58, 222)
        c.fillStyle = '#34332f'; c.font = '25px "Helvetica Neue", Arial, sans-serif'; c.fillText('Where nature meets technology, the art of observation begins.', 56, 290)
        c.fillStyle = '#5d584f'; c.font = '21px "Helvetica Neue", Arial, sans-serif'
        c.fillText('Inspired by the Eurasian Tree Sparrow, this installation celebrates the relationship', 56, 340); c.fillText('between wildlife, human curiosity and photographic innovation.', 56, 370)
        c.strokeStyle = '#c8b89e'; c.lineWidth = 3; c.beginPath(); c.arc(w - 110, 120, 42, 0, 7); c.stroke(); c.beginPath(); c.arc(w - 110, 120, 18, 0, 7); c.stroke()
      }); t.anisotropy = 8
      const sg = new THREE.Group(); sg.position.set(CX + 2.2, 0.58, 0); sg.rotation.y = Math.PI / 2
      const inner = new THREE.Group(); inner.position.set(0, 0.21 * Math.sin(d2r(55)) + 0.03, -0.21 * Math.cos(d2r(55))); inner.rotation.x = -d2r(35); sg.add(inner)
      const fr = new THREE.Mesh(new RoundedBoxGeometry(0.97, 0.44, 0.025, 2, 0.008), goldM); fr.position.z = -0.013; inner.add(fr)
      const fm = new THREE.MeshStandardMaterial({ map: t, roughness: 0.72 }); indoor(fm); fm.envMapIntensity = 0.2
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.42), fm); face.name = 'sign_hybrid'; face.position.z = 0.0005; inner.add(face)
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.12), goldM); leg.position.set(0, 0.025, -0.05); sg.add(leg)
      g.add(sg)
    }
    // 雕塑本體（Tripo → Blender 整理，models/store-hybrid.glb，以店圓心為原點、已經縮放轉好）
    const H = (await hybP)?.scene
    if (H) { H.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.probeHide = true; o.name = 'h_sculpt'; o.material.userData.giConst = true; o.material.userData.dayK = +(new URLSearchParams(location.search).get('sculd') ?? 2.6) }   /* 12-08 使用者「給鳥也補光、白天偏暗」：白天漫射 ×dayK（NIGHT_FIX lvG） */ }); H.position.x += CX   /* 名字 h_sculpt → 走室內 GI（烘焙），不然夜裡全黑 */; H.name = 'h_sculpt'; H.userData.noGrid = false; g.add(H) }
    // 12-08 使用者「平台應該是一整個綠色草皮裝置，跟他下面岩石同樣設計風格，只是一整個圓形」→ ChatGPT 出圖 → Tripo → tools/store-plinth.py（外徑 2.70、中央頂 0.58）
    // 第二版（使用者「平台只要上面是草皮，旁邊還是原本的檯座」）：只取 Tripo 模型頂面那層草皮（store-plinth.py CUT），鋪在原本米白圓台上；
    // 側邊、金邊、燈帶照舊，原本的頂面改成深苔綠當草皮底（草皮之間的縫看不到米白）
    const PL = (await plinthP)?.scene
    if (PL) {
      g.traverse((o) => { if (o.name === 'h_top') o.material = archM(0x6f7f2e, 0.9, 0, 0.05) })
      PL.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.probeHide = true; o.name = 'h_sculpt'; o.material.userData.giConst = true; o.material.userData.dayK = +(new URLSearchParams(location.search).get('pld') ?? 1.25) } })
      PL.position.x += CX; PL.position.y = 0.574; g.add(PL)
    }
    addCollider(CX, 0, 2.75, 1.0)
  }

  if (!WALL2) {   // 12-08 使用者「配件那個移除，也放那個桌子」→ v2.1 換成第四座牆櫃（BAYS 256～285°）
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
      if (LANG === 'en') { x.fillStyle = '#646b70'; x.font = '500 60px "Helvetica Neue", Arial, sans-serif'; x.letterSpacing = '8px'; x.fillText('ACCESSORIES', w / 2, h / 2 + 4)   /* v1.3：不再用高飽和綠 */ }
      else {
        x.fillStyle = '#646b70'; x.font = `bold 72px ${FONT_SANS}`; x.textAlign = 'right'; x.fillText(tr('配件'), w / 2 - 78, h / 2, w / 2 - 100)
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
  }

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
  const holoM = (tex) => new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xe6e6e6 })   // 不透明（圓角用 alphaTest 切）
  // 全息面板的底：半透明青色、亮邊、四角括號
  const holoBase = (x, w, h) => {
    x.clearRect(0, 0, w, h)   // 12-07 Cloud Dancer：霧面珍珠白面板（冰藍→霧紫一點點漸層）、深色字，不再是霓虹全息
    const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#f7f6f3'); gr.addColorStop(0.7, '#eef2f4'); gr.addColorStop(1, '#ebe8f0')
    x.fillStyle = gr; x.beginPath(); x.roundRect(4, 4, w - 8, h - 8, 18); x.fill()
    x.strokeStyle = '#d5d2cb'; x.lineWidth = 3; x.stroke()
  }
  const bars = (x, x0, y0, w, h, n) => { for (let i = 0; i < n; i++) { const v = 0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.43)); x.fillStyle = 'rgba(120,150,165,0.75)'; x.fillRect(x0 + i * w / n, y0 + h * (1 - v), w / n * 0.55, h * v) } }
  /* ---------- 展示島（可以逛）：深灰鋼底座＋橡木台面＋玻璃罩＋發光壓克力墊＋斜立價格卡 ---------- */
  const items = []
  geos.stop = []; mats.stop = stopM
  const spec = (it) => it.af != null ? tr('對焦 {af}s・連拍 {fps} 張/秒', { af: it.af, fps: it.fps }) : `${it.min === it.max ? it.min : it.min + '–' + it.max}mm・f/${it.ap}`
  const place = (it, kind, x, z, onWall = false) => {   // onWall：v2.1 放在牆邊展示大桌上（不蓋膠囊台、碰撞交給格子）
    // 先擺器材、量它的大小，玻璃罩照它開：最長的 600mm 立起來 61 公分，以前固定高度會穿出罩子
    const m = showModel(it.id)
    if (kind === 'lens') { m.rotation.x = Math.PI / 2; m.position.set(x, 0.985, z - 0.04) }   // Phase 3.2：放在 5 cm 小底座上
    else { m.rotation.y = onWall ? 0.5 + Math.PI : 0.5; m.position.set(x, 1.06, z - 0.04) }   // 牆邊大桌：鏡頭朝客人
    // v1.3：商品墊＝白色底 28 mm＋2 mm 鈦飾條＋石墨面 19 mm（頂面高度 0.96 不變）
    geos.oak.push(new THREE.CylinderGeometry(0.165, 0.17, 0.028, 40).translate(x, 0.924, z - 0.04))
    geos.ti.push(new THREE.CylinderGeometry(0.173, 0.173, 0.003, 40).translate(x, 0.9395, z - 0.04))
    geos[kind === 'body' ? 'graphL' : 'graph'].push(new THREE.CylinderGeometry(0.168, 0.17, 0.019, 40).translate(x, 0.9505, z - 0.04))
    m.updateMatrixWorld(true)
    // 2026-12-15 機身原點是卡口中心，三台機身底到卡口的距離不一樣（旗艦有直拍把手）：固定高度 1.06 只有旗艦剛好貼在墊上，
    // 入門、中階浮在墊子上 4～5 公分 → 量出機身最低點，放到商品墊頂面（0.96）上
    if (kind === 'body') { m.position.y -= new THREE.Box3().setFromObject(m).min.y - 0.9605; m.updateMatrixWorld(true) }
    const mb = new THREE.Box3().setFromObject(m), msz = mb.getSize(V(0, 0, 0))
    const tall = Math.max(0.3, mb.max.y - 0.91 + 0.07) - 0.1               // 上面留 7 公分
    const cw = Math.max(0.54, Math.max(msz.x, msz.z) + 0.36)                // 旁邊要放得下產品盒（0.11）還留縫
    // 12-07 Cloud Dancer：圓角膠囊台（長軸沿圓周切線＝本地 x），開放式博物館展示、拿掉玻璃罩；台面頂 0.91（器材、價格卡的高度都照舊）
    const L = it.id === 'l5' ? 1.65 : kind === 'lens' ? 1.4 : 1.15, D = 0.85
    const cap = (w, d, y0, y1, k, tp = 1) => {
      const geo = new THREE.ExtrudeGeometry(rrShape(w, d, d / 2 - 0.005, d / 2 - 0.005, -w / 2, -d / 2), { depth: y1 - y0, bevelEnabled: false, curveSegments: 12 }).rotateX(-Math.PI / 2)
      if (tp !== 1) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const f = tp + (1 - tp) * p.getY(i) / (y1 - y0); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f) } geo.computeVertexNormals() }
      geos[k].push(geo.translate(x, y0, z))
    }
    if (!onWall) {
    cap(L - 0.24, D - 0.24, 0, 0.07, 'charcoal')                 // 底座 0.07、內縮 0.12
    cap(L - 0.225, D - 0.225, 0.032, 0.039, 'ledc')                 // v1.5 P1-03-A：燈條收成 7 mm、只比底座多 7 mm，#FFE8CE 1.6（精品店隱藏燈，不是能量底座）
    cap(L - 0.1, D - 0.1, 0.07, 0.855, 'walnut', 0.88)           // 櫃體往下收到 88%
    {   // 台面 0.055（Phase 3.1：自己的貼圖，頂面 UV 攤成 0～1，側面指到角落）
      const geo = new THREE.ExtrudeGeometry(rrShape(L, D, D / 2 - 0.005, D / 2 - 0.005, -L / 2, -D / 2), { depth: 0.055, bevelEnabled: false, curveSegments: 12 }).rotateX(-Math.PI / 2)
      geo.computeVertexNormals(); const uv = geo.attributes.uv, nm = geo.attributes.normal, ps = geo.attributes.position
      for (let i = 0; i < uv.count; i++) { if (Math.abs(nm.getY(i)) > 0.9) uv.setXY(i, (ps.getX(i) + L / 2) / L, (-ps.getZ(i) + D / 2) / D); else uv.setXY(i, 0.01, 0.01) }
      geos.stop.push(geo.translate(x, 0.855, z))
    }
    }
    g.add(m)
    pack(0.11, 0.09, 0.09, x + L / 2 - 0.22, 0.91, z - 0.2, 0.3)   // 台面角落放個產品盒
    // Phase 2.1 資訊面板：0.44×0.26，斜 55°、下緣 0.94、頂約 1.15，在台面前緣（朝圓心）；上半是價格卡、下半線條圖示
    const n = items.filter((q) => q.kind === kind).length + 1
    const pdraw = (c, w, h) => {   // Phase 3.1：產品互動螢幕風（不再像印刷價格卡）
      // v1.5 P1-02-A（ChatGPT）：資訊牌對比——底 #F1EEE8、深字、外框 #BFC5CA、霧面、幾乎不自發光
      c.clearRect(0, 0, w, h); c.fillStyle = '#bfc5ca'; c.beginPath(); c.roundRect(0, 0, w, h, 18); c.fill()
      c.fillStyle = '#f1eee8'; c.beginPath(); c.roundRect(5, 5, w - 10, h - 10, 15); c.fill()
      c.textBaseline = 'alphabetic'; c.textAlign = 'left'
      c.fillStyle = '#777f83'; c.font = '700 22px "Helvetica Neue", Arial, sans-serif'; c.fillText(`${String(n).padStart(2, '0')}  /  ${kind === 'lens' ? 'LENS' : 'CAMERA'}`, 30, 46); c.fillRect(30, 56, 34, 3)
      c.fillStyle = '#343a3e'; c.font = `bold 38px ${FONT_SANS}`; c.fillText(it.name, 30, 108, w - 60)
      c.fillStyle = '#62696c'; c.font = `600 25px ${FONT_SANS}`; c.fillText(spec(it), 30, 148, w - 60)
      c.fillStyle = '#d3d0c9'; c.fillRect(30, 170, w - 60, 2)
      const own = state.owned.includes(it.id), using = state.bodyId === it.id || state.lensId === it.id
      c.fillStyle = own ? '#536f60' : '#30363a'; c.font = `bold 40px ${FONT_SANS}`; c.fillText(using ? tr('使用中') : own ? tr('已擁有') : it.price ? `$${it.price.toLocaleString()}` : tr('免費'), 30, 232)
      c.fillStyle = '#62696c'; c.font = '700 20px "Helvetica Neue", Arial, sans-serif'; c.textAlign = 'right'; c.fillText(kind === 'lens' ? 'EXPLORE LENS  \u203a' : 'EXPLORE CAMERA  \u203a', w - 30, 276)
      c.strokeStyle = '#8b9296'; c.lineWidth = 3
      if (kind === 'lens') { c.beginPath(); c.roundRect(w - 130, 28, 74, 30, 7); c.stroke(); c.beginPath(); c.ellipse(w - 52, 43, 6, 17, 0, 0, 7); c.stroke() }
      else { c.beginPath(); c.roundRect(w - 110, 26, 64, 40, 7); c.stroke(); c.beginPath(); c.arc(w - 78, 46, 12, 0, 7); c.stroke() }
    }
    const t = canvasTex(512, 304, pdraw); t.anisotropy = 8   // v1.5：牌子斜 50°，沒各向異性細字會糊成灰
    if (false) canvasTex(512, 304, (c, w, h) => {
      c.fillStyle = '#f6f4f0'; c.fillRect(0, 0, w, h); draw(c, 512, 192)
      c.fillStyle = '#e2ddd4'; c.fillRect(28, 198, w - 56, 2); c.strokeStyle = '#9a9488'; c.lineWidth = 4
      if (kind === 'lens') { c.beginPath(); c.roundRect(190, 222, 120, 50, 10); c.stroke(); c.beginPath(); c.ellipse(316, 247, 9, 28, 0, 0, 7); c.stroke() }
      else { c.beginPath(); c.roundRect(205, 224, 100, 60, 10); c.stroke(); c.beginPath(); c.arc(255, 254, 19, 0, 7); c.stroke(); c.strokeRect(222, 212, 28, 12) }
      c.fillStyle = '#9a9488'; c.font = '22px "Helvetica Neue", Arial, sans-serif'; c.textAlign = 'right'; c.fillText(it.id.toUpperCase(), w - 30, 286)
    })
    {
      const pg = new THREE.Group(), z0 = z + 0.33, px = x + 0.32; pg.position.set(px, 0.94 + 0.107 * Math.sin(rad(40)), z0 - 0.107 * Math.cos(rad(40))); pg.rotation.x = -rad(50)   // Phase 3.2：縮小、改 40°、移到商品側前方（不擋器材）
      const slab = new THREE.Mesh(new RoundedBoxGeometry(0.375, 0.229, 0.018, 2, 0.008), furnM); slab.position.z = -0.011; slab.castShadow = true; pg.add(slab)
      const fm = new THREE.MeshStandardMaterial({ map: t, roughness: 0.82, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.05 }); indoor(fm); fm.envMapIntensity = 0.2
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.214), fm); pg.add(face)
      g.add(pg)
      box('steel', 0.24, 0.03, 0.08, px, 0.925, z0 - 0.05)   // 底下的小托座
    }
    if (!onWall) { for (const sx of [-(L - D) / 2, (L - D) / 2]) addCollider(x + sx, z, 0.45, 1.5); addStoreBox(x - L / 2, x + L / 2, z - D / 2, z + D / 2) }   // 膠囊台
    const pitch = state.owned.includes(it.id) ? tr('{name}你已經有了，用得還順手嗎？', { name: it.name }) : tr(kind === 'lens' ? '這支{name}，{spec}，按 E 可以看詳細！' : '這台{name}，{spec}，按 E 可以看詳細！', { name: it.name, spec: spec(it) })
    items.push({ ...it, kind, pitch, pos: V(x, 1.1, z), tex: t, draw: () => { pdraw(t.image.getContext('2d'), 512, 304); t.needsUpdate = true } })
  }
  // 2026-12-07 圓形店：八座展示島圍著中間的旋轉展示台排一圈（東邊門口、北邊櫃台前面空著），價格卡朝外
  // 12-07 Cloud Dancer：機身在西北（Zone C）、鏡頭在西南（Zone D），半徑 6.8～7.8 的弧，價格卡和資訊面板朝圓心
  const SPOT = { b1: [140, 6.8], b2: [158, 7.4], b3: [176, 7.8], l1: [202, 7.5], l2: [222, 7.1], l3: [242, 7.0], l4: [262, 6.9], l5: [282, 7.0] }
  /* ---------- v2.1（12-08 使用者參考圖 out/hybrid/ref_wall.webp）：西北／西南牆改「流線牆櫃」 ----------
     牆面浮雕：上下兩塊往室內凸 0.32 的曲面，中間留一道波浪形凹槽（兩端收攏、跟牆面順接），凹槽上下緣各一條暖金燈線，裡面浮板層架擺器材；
     前面一長條展示大桌（底部金色燈線），可逛的器材全部搬上來。中間那圈膠囊小桌拿掉。?wall=0 看舊的（展示龕＋小桌） */
  const RW = R - 0.11   // 牆內面
  const BAYS = [   // [起始角°, 結束角°, 凹槽中心高, 傾斜, 器材 [id, kind, 位置 0~1]…, 層架擺設（12-08 使用者：層架上的相機鏡頭拿掉，只留花瓶）]
    [131, 171, 1.95, 0.42, [['b1', 'body', 0.2], ['b2', 'body', 0.5], ['b3', 'body', 0.8]], [[], ['vase']]],
    [189, 218, 1.95, -0.36, [['l1', 'lens', 0.3], ['l2', 'lens', 0.72]], [['vase'], []]],
    [222, 250, 1.95, 0.3, [['l3', 'lens', 0.3], ['l4', 'lens', 0.72]], [[], ['vase']]],
    [256, 285, 1.95, -0.32, [['l5', 'lens', 0.5]], [['vase'], []]],   // 原配件牆
  ]
  if (WALL2) {
    const goldLM = glowMark(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffa94a, emissiveIntensity: 2.0, roughness: 1, side: THREE.DoubleSide }))   // 暖金燈線（參考圖那種黃）
    const goldSM = glowMark(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffb860, emissiveIntensity: 1.2, roughness: 1, side: THREE.DoubleSide }))   // 層板底下（弱一階）
    const creamM = archM(0xf1eadf, 0.48, 0, 0.04), backWM = archM(0xe6dccb, 0.62, 0, 0.03), ctrM = archM(0xefe6d8, 0.42, 0, 0.04), ctopM = archM(0xf6f0e6, 0.3, 0, 0.04)
    Object.assign(hybM, { goldLM, goldSM, creamM, backWM, ctrM, ctopM })
    const seamM = archM(0xcbbca4, 0.6, 0, 0)
    const brassM = new THREE.MeshPhysicalMaterial({ color: 0xc9a66b, roughness: 0.25, metalness: 0.9, clearcoat: 0.3 })
    const twigM = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.8 })
    // 沿牆 loft：s＝弧長（從 a0 逆時針）、prof(s) 回傳截面 [[y, d]…]（d＝從牆面往室內），截面要在 (d 右、y 上) 平面逆時針排，法線才朝外
    const wallLoft = (a0, L, prof, m, name, cap = false) => {
      const NS = Math.max(2, Math.ceil(L / 0.06)), pos = [], idx = []
      const W = (s, y, d) => { const a = a0 + s / RW, r = RW - d; return [CX + r * Math.cos(a), y, r * Math.sin(a)] }
      const P = [...Array(NS + 1)].map((_, i) => prof(L * i / NS)), NP = P[0].length
      P.forEach((pr, i) => pr.forEach(([y, d]) => pos.push(...W(L * i / NS, y, d))))
      for (let i = 0; i < NS; i++) for (let j = 0; j < NP - 1; j++) { const a = i * NP + j, b = a + 1, c = a + NP, d = c + 1; idx.push(a, c, b, b, c, d) }
      if (cap) for (const [i, sg] of [[0, -1], [NS, 1]]) {   // 兩端封口：三角形法線朝 ±切線
        const c0 = pos.length / 3, s = L * i / NS, pr = P[i].slice(0, -1); pr.forEach(([y, d]) => pos.push(...W(s, y, d)))
        const tri = THREE.ShapeUtils.triangulateShape(pr.map(([y, d]) => new THREE.Vector2(d, y)), []), a = a0 + s / RW, tg = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(sg)
        for (const [p, q, r] of tri) { const A = V(...pos.slice((c0 + p) * 3, (c0 + p) * 3 + 3)), B = V(...pos.slice((c0 + q) * 3, (c0 + q) * 3 + 3)), C = V(...pos.slice((c0 + r) * 3, (c0 + r) * 3 + 3)); const n = B.sub(A).cross(C.sub(A)); idx.push(...(n.dot(tg) > 0 ? [c0 + p, c0 + q, c0 + r] : [c0 + p, c0 + r, c0 + q])) }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals()
      const uv = new Float32Array(pos.length / 3 * 2); for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = pos[i * 3] * 0.5; uv[i * 2 + 1] = pos[i * 3 + 1] * 0.5 } geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      return solid(geo, m, name)
    }
    const sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }
    const vase = (p, ry) => {   // 黃銅小花瓶＋幾枝綠葉細枝（參考圖層架上那種）
      const v = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.045, 0], [0.065, 0.05], [0.07, 0.1], [0.045, 0.17], [0.025, 0.21], [0.03, 0.235], [0, 0.235]].map(([r, y]) => new THREE.Vector2(r, y)), 32), brassM)
      v.position.copy(p); v.castShadow = true; v.name = 'w_vase'; g.add(v)
      for (let k = 0; k < 5; k++) {
        const a = ry + k * 1.3, tilt = 0.25 + (k % 3) * 0.15, len = 0.32 + (k % 2) * 0.14, dir = V(Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a))
        const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.004, len, 5).translate(0, len / 2, 0), twigM); tw.position.copy(p).add(V(0, 0.22, 0)); tw.quaternion.setFromUnitVectors(V(0, 1, 0), dir); g.add(tw)
        const tip = p.clone().add(V(0, 0.22, 0)).addScaledVector(dir, len * 0.8); addTuft(tip.x, tip.y - 0.03, tip.z, 0.07)
      }
    }
    for (const [d0, d1, Y, tilt, its, rows] of BAYS) {
      const a0 = rad(d0), L = rad(d1 - d0) * RW, Dm = 0.32, YT = 3.3, c = 0.035, e = 0.08
      const D = (s) => Dm * sm(0, 0.55, s) * sm(0, 0.55, L - s)                                        // 兩端 0.55 m 收回牆面
      // 凹槽形狀（參考圖）：一端胖、一端拉成細尾巴的流線，整條往一邊斜（tilt>0 右高、<0 左高）
      const sk = tilt > 0 ? 0.62 : 1.6
      const hgt = (s) => { const u = (s / L - e) / (1 - 2 * e); return u <= 0 || u >= 1 ? 0 : 0.84 * Math.sin(Math.PI * u ** sk) ** 0.5 }
      const yc = (s) => Y + tilt * (s / L - 0.5) + 0.12 * Math.sin(2 * Math.PI * s / L + (tilt > 0 ? 0 : Math.PI))
      const yu = (s) => yc(s) + hgt(s), yl = (s) => yc(s) - hgt(s)
      const rnd = (y, d, r, sy, n = 3) => [...Array(n + 1)].map((_, k) => { const t = (Math.PI / 2) * k / n; return [y + sy * r * (1 - Math.cos(t)), d - r + r * Math.sin(t)] })   // 前緣圓角：(y, d-r) → (y±r, d)
      const YB = 3.0   // 上塊正面到 3.0，再用斜面收回牆（3.0→3.7），看不到方塊的上緣
      wallLoft(a0, L, (s) => [[yl(s) - 0.01, 0.004], [yu(s) + 0.01, 0.004]], backWM, 'w_back')   // 凹槽背板（只在凹槽裡，暖米深半階）
      wallLoft(a0, L, (s) => { const d = D(s), r = Math.min(c, d * 0.8), y = yu(s), yb = Math.max(YB, y + 0.1); return [[y, 0], ...rnd(y, d, r, 1), [yb, d], [yb + 0.3, d * 0.55], [yb + 0.6, d * 0.12], [yb + 0.7, 0]] }, creamM, 'w_upper')
      wallLoft(a0, L, (s) => { const d = D(s), r = Math.min(c, d * 0.8), y = yl(s); return [[0, d], ...rnd(y, d, r, -1).reverse(), [y, 0]] }, creamM, 'w_lower')
      // 燈線：貼在凹槽上下緣的正面（圓角外側 2 cm），沿著浮雕一路延伸到兩端收進牆裡（參考圖那種金色線條）
      for (const [f, sgn] of [[yu, 1], [yl, -1]]) { const ms = wallLoft(a0, L, (s) => { const d = D(s) + 0.003, y0 = f(s) + sgn * (Math.min(c, D(s) * 0.8) + 0.002); return sgn > 0 ? [[y0, d], [y0 + 0.022, d]] : [[y0 - 0.022, d], [y0, d]] }, goldLM, 'w_led'); ms.castShadow = false; ms.userData.noIndoor = true }
      // 浮板層架：凹槽夠寬的那段（板下 6 cm、板上 38 cm 淨空）
      const SY = [1.42, 1.98]
      SY.forEach((ys, k) => {
        let sa = null, sb = null; for (let s = 0; s <= L; s += 0.02) if (yl(s) + 0.07 < ys && ys + 0.4 < yu(s)) { sa ??= s; sb = s }
        if (sa == null || sb - sa < 0.8) return
        sa += 0.12; sb -= 0.12; const a1 = a0 + sa / RW, Ls = sb - sa
        wallLoft(a1, Ls, () => [[ys - 0.035, 0.0], [ys - 0.035, 0.29], [ys, 0.29], [ys, 0.0], [ys - 0.035, 0.0]], ctopM, 'w_shelf', true)
        { const ms = wallLoft(a1, Ls, () => [[ys - 0.037, 0.235], [ys - 0.037, 0.255]], goldSM, 'w_led'); ms.castShadow = false; ms.userData.noIndoor = true }   // 板底一條弱燈
        const row = rows[k] ?? [], n = row.length
        row.forEach((id, j) => {
          const s = sa + Ls * (j + 0.5) / n, a = a1 + (s - sa) / RW, M = faceIn(THREE.MathUtils.radToDeg(a), RW - 0.15)
          if (id === 'vase') { vase(V(0, ys, 0).applyMatrix4(M), j); return }
          const m = showModel(id), lens = id[0] === 'l'
          if (lens) { m.rotation.x = Math.PI / 2; m.updateMatrixWorld(true) } else m.rotation.y = 0.35 + Math.PI; m.scale.multiplyScalar(1.3)
          m.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(m)
          m.position.set(-(bb.min.x + bb.max.x) / 2, ys - bb.min.y + 0.002, -(bb.min.z + bb.max.z) / 2)
          if (lens && bb.max.z - bb.min.z > 0.26) { m.rotation.set(Math.PI / 2, 0, Math.PI / 2); m.position.set(0, 0, 0); m.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(m); m.position.set(-(b2.min.x + b2.max.x) / 2, ys - b2.min.y + 0.002, -(b2.min.z + b2.max.z) / 2) }   // 長鏡頭橫放（沿牆）
          m.applyMatrix4(M); g.add(m)
        })
      })
      // 展示大桌（12-08 使用者「桌子做成 S 線條」）：正面在平面上走一個 S（深 0.58～0.98），兩端收圓；檯面 0.91，底下 0.1 踢腳內縮 0.07，前緣底部金色燈線
      const cs0 = L * 0.07, cL = L * 0.86, ca = a0 + cs0 / RW, q0 = Dm + 0.02, ph = tilt > 0 ? 0 : Math.PI
      const q1 = (s2) => { const u = s2 / cL; return q0 + (0.78 + 0.2 * Math.sin(2 * Math.PI * u + ph)) * (0.5 + 0.5 * Math.sqrt(sm(0, 0.07, u) * sm(0, 0.07, 1 - u))) }
      wallLoft(ca, cL, (s2) => [[0, q1(s2) - 0.07], [0.1, q1(s2) - 0.07], [0.1, q1(s2)], [0.86, q1(s2)], [0.86, q0], [0, q0], [0, q1(s2) - 0.07]], ctrM, 'w_counter', true)
      wallLoft(ca, cL, (s2) => [[0.86, q0], [0.86, q1(s2) + 0.025], [0.9, q1(s2) + 0.025], [0.91, q1(s2) + 0.015], [0.91, q0], [0.86, q0]], ctopM, 'w_ctop', true)
      { const ms = wallLoft(ca + 0.004 / RW, cL - 0.008, (s2) => [[0.1, q1(s2 + 0.004) + 0.002], [0.122, q1(s2 + 0.004) + 0.002]], goldLM, 'w_led'); ms.castShadow = false; ms.userData.noIndoor = true }
      { const sg = []; for (let s2 = 0.9; s2 < cL - 0.4; s2 += 0.9) sg.push(new THREE.BoxGeometry(0.006, 0.7, 0.006).translate(0, 0.49, 0).applyMatrix4(faceIn(THREE.MathUtils.radToDeg(ca + s2 / RW), RW - q1(s2) - 0.002)))   // 櫃門分割線
        if (sg.length) solid(mergeGeometries(sg), seamM, 'w_seam').castShadow = false }
      if (!its.some(([, k]) => k === 'body')) for (const u of [0.18, 0.3, 0.7, 0.82]) { const s2 = cL * u, M = faceIn(THREE.MathUtils.radToDeg(ca + s2 / RW), RW - q1(s2) + 0.4); const mk = mark(); for (let k = 0; k < 3; k++) pack(0.12, 0.03 + (k % 2) * 0.02, 0.12, (k - 1) * 0.17, 0.91, 0, (k - 1) * 0.15); xform(mk, M) }   // 鏡頭桌空的地方：濾鏡盒、鏡頭蓋小盒子
      for (const [id, kind, u] of its) {
        const it = [...BODIES, ...LENSES].find((q) => q.id === id); if (!it) continue
        const a = ca + cL * u / RW, mk = mark(); place(it, kind, 0, 0, true)
        const M = faceIn(THREE.MathUtils.radToDeg(a), RW - q1(cL * u) + 0.42)   // 價格卡貼著 S 形前緣
        xform(mk, M); items[items.length - 1].pos.applyMatrix4(M)
      }
    }
  } else {
    ;[...BODIES.map((b) => [b, 'body']), ...LENSES.map((l) => [l, 'lens'])].forEach(([it, kind], i) => {
      const [deg, r] = SPOT[it.id] ?? [140 + i * 20, 7]
      const mk = mark(); place(it, kind, 0, 0)
      const M = faceIn(deg, r)
      xform(mk, M); items[items.length - 1].pos.applyMatrix4(M)
    })
  }

  // 大螢幕：東北那段牆（從出生點往前看在左前方），左邊一排縮圖、右邊大圖跟門口看板一起輪播
  const bigCv = document.createElement('canvas'); bigCv.width = 1600; bigCv.height = 760
  const bigT = new THREE.CanvasTexture(bigCv); bigT.colorSpace = THREE.SRGBColorSpace; bigT.anisotropy = 8
  function drawBig(k) {
    const x = bigCv.getContext('2d'), w = bigCv.width, h = bigCv.height
    x.fillStyle = '#0e1420'; x.fillRect(0, 0, w, h)
    for (let i = 0; i < 4; i++) { const [sx, sy, sw, sh] = quad(i); x.drawImage(printImg, sx, sy, sw, sh, 30, 30 + i * 178, 250, 160); if (i === k) { x.strokeStyle = '#f0eee9'; x.lineWidth = 6; x.strokeRect(30, 30 + i * 178, 250, 160) } }
    const [sx, sy, sw, sh] = quad(k); x.drawImage(printImg, sx, sy + sh * 0.12, sw, sh * 0.76, 310, 30, 1260, 700)
    const gr = x.createLinearGradient(0, 560, 0, 730); gr.addColorStop(0, 'rgba(10,14,24,0)'); gr.addColorStop(1, 'rgba(10,14,24,0.75)'); x.fillStyle = gr; x.fillRect(310, 560, 1260, 170)
    x.fillStyle = '#fff'; x.font = `bold 56px ${FONT_SANS}`; x.fillText(caps[k][0], 350, 690)
    x.fillStyle = '#bfefff'; x.font = '32px "Helvetica Neue", Arial, sans-serif'; x.fillText(caps[k][1], 350 + x.measureText(caps[k][0]).width + 40, 690)
    bigT.needsUpdate = true
  }
  {
    const phi = THREE.MathUtils.degToRad(38), d = R - 0.62, W = 3.2, Hs = 1.52   // 12-07 Cloud Dancer：收進 N4 展示龕
    const scr = new THREE.Group(); scr.position.set(CX + d * Math.cos(phi), 1.75, d * Math.sin(phi)); scr.rotation.y = Math.atan2(-Math.cos(phi), -Math.sin(phi)); g.add(scr)
    const bez = new THREE.Mesh(new RoundedBoxGeometry(W + 0.16, Hs + 0.16, 0.08, 3, 0.05), steel); bez.position.z = -0.05; scr.add(bez)
    const face = new THREE.Mesh(new THREE.PlaneGeometry(W, Hs), new THREE.MeshBasicMaterial({ map: bigT, toneMapped: false })); face.position.z = -0.005; scr.add(face)
  }
  /* ---------- Cloud Dancer 曲面展示龕 N1～N5（本地：+z 朝室內、+x 沿切線；正面在牆內側往室內 depth 處） ---------- */
  // v1.3 P1-04 分區標示：Helvetica 500、字距 0.12 em、#646B70，不發光（MeshBasic 透明底，只有字）
  const zoneSign = (text, hTxt, x, y, z, parent = g) => {
    const Hh = 128, ppm = Hh / (hTxt * 1.9), fpx = Math.round(hTxt * ppm * 1.36), font = `500 ${fpx}px "Helvetica Neue", Arial, sans-serif`, ls = Math.round(fpx * 0.12)
    const mc = document.createElement('canvas').getContext('2d'); mc.font = font; mc.letterSpacing = `${ls}px`
    const W = Math.min(4096, 2 ** Math.ceil(Math.log2(mc.measureText(text).width + ls * text.length + 60)))
    const t = canvasTex(W, Hh, (c, w, h) => { c.clearRect(0, 0, w, h); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#646b70'; c.font = font; c.letterSpacing = `${ls}px`; c.fillText(text, w / 2 + ls / 2, h / 2 + 3) })
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W / ppm, Hh / ppm), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, color: 0xe8e8e8 })); m.name = 'sign_zone'; m.position.set(x, y, z); m.renderOrder = 2; parent.add(m); return m
  }
  const niche = (deg, w, d, h, y0, fill) => {
    const mk = mark(), F = 0.55, ow = w + 2 * F, oh = h + 0.38 + y0   // Phase 2.1：兩側延伸 0.55、頂 0.38、上圓角 0.8
    const fr = solid(frameGeo(ow, oh, w, h, 0.8, 0.6, 0.2, 0.18, d, y0), furnM, 'niche_frame')   // 外框（含底下的台座）
    const back = new THREE.Mesh(new THREE.ShapeGeometry(rrShape(w, h, 0.6, 0.18, -w / 2, y0), 24), deg === 38 ? recM : stoneM); back.name = 'niche_back'; back.position.z = -d + 0.01; g.add(back)   // v1.3：背板暖灰礦物石材（N4 大螢幕那座不換）
    {   // v1.3 燈條：開口內緣一圈 2 cm 暖光（像 project hall 的門框燈帶），地板倒影會帶出來
      const sh = rrShape(w + 0.05, h + 0.045, 0.625, 0.2, -(w + 0.05) / 2, y0 - 0.02); sh.holes.push(rrPath(w + 0.008, h + 0.006, 0.604, 0.184, -(w + 0.008) / 2, y0 - 0.002))
      const ln = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false, curveSegments: 24 }), ledWM); ln.name = 'led_niche'; ln.position.z = 0.016; g.add(ln)
    }
    const label = { 156: 'CAMERA COLLECTION', 204: 'PRECISION OPTICS', 38: 'OPTICAL LAB', 314: 'THE BIRD GALLERY' }[deg]
    if (label) zoneSign(label, deg === 38 || deg === 314 ? 0.16 : 0.14, 0, y0 + h + 0.19, 0.022)
    // 兩側往牆面收的曲面包覆（不是全高隔牆：只比龕高 0.35）
    for (const sx of [-1, 1]) { const wing = new THREE.Mesh(new THREE.CylinderGeometry(d + 0.08, d + 0.08, oh + 0.35, 24, 1, false, sx > 0 ? 0 : Math.PI * 1.5, Math.PI / 2), panel); wing.material = panel; wing.position.set(sx * (ow / 2 - 0.02), (oh + 0.35) / 2, -d); wing.castShadow = wing.receiveShadow = true; g.add(wing) }
    fill?.()
    addStoreBox(-ow / 2 - 0.5, ow / 2 + 0.5, -d - 0.5, 0.05, 2)
    const r = R - 0.14   // 龕背貼著牆內側（牆內面約 R-0.1）
    xform(mk, faceIn(deg, r).multiply(new THREE.Matrix4().makeTranslation(0, 0, d)))
  }
  const shelves = (w, d, rows) => rows.forEach((row, j) => {
    const y = [0.65, 1.2, 1.75][j]
    geos.oak.push(new THREE.BoxGeometry(w - 0.1, 0.045, 0.34).translate(0, y - 0.0225, -d + 0.18))
    row.forEach(([id, kind, hero], i) => { const xx = (i - (row.length - 1) / 2) * (w - 0.5) / Math.max(1, row.length - 1)
      if (hero) heroBay(kind, xx, y, d)
      if (kind === 'box') { pack(0.16, 0.13, 0.12, xx - 0.06, y, -d + 0.2, 0.25); pack(0.12, 0.09, 0.1, xx + 0.11, y, -d + 0.22, -0.2); pack(0.14, 0.06, 0.11, xx - 0.05, y + 0.13, -d + 0.2, 0.5); return }   // 高級包裝盒一疊
      const m = showModel(id)
      const up = hero ? 0.022 : 0
      if (kind === 'lens') { m.rotation.x = Math.PI / 2; m.position.set(xx, y + 0.025 + up, -d + 0.2) } else { m.rotation.y = 0.35; m.position.set(xx, y + 0.1 + up, -d + 0.2) } g.add(m) })
  })
  // v1.4 P1-02-E/F（ChatGPT）：N1／N2 中層中央 hero 位＝深半階石材背板＋商品墊（鈦邊）＋上層板底 42 cm 短燈帶＋55° 小標示牌
  const heroBay = (kind, x, y, d) => {
    const lens = kind === 'lens', bw = lens ? 0.72 : 0.62, bh = lens ? 0.5 : 0.46
    const bk = new THREE.Mesh(new THREE.ExtrudeGeometry(rrShape(bw, bh, 0.028, 0.028, x - bw / 2, y), { depth: 0.012, bevelEnabled: false, curveSegments: 6 }), heroBackM); bk.name = 'niche_hero'; bk.userData.keepVis = true; bk.position.z = -d + 0.018; bk.receiveShadow = true;   // keepVis：不算遠距離小物（被藏起來就匯不出去烘 GI）
    g.add(bk)
    const [pw, pd] = lens ? [0.3, 0.18] : [0.24, 0.24], pz = -d + 0.2
    const flat = (w2, d2, r, h, y0) => new THREE.ExtrudeGeometry(rrShape(w2, d2, r, r, -w2 / 2, -d2 / 2), { depth: h, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2).translate(x, y0, pz)
    geos.ti.push(flat(pw + 0.004, pd + 0.004, 0.018, 0.006, y)); geos[lens ? 'graphL' : 'graph'].push(flat(pw, pd, 0.016, 0.016, y + 0.006))
    geos.ledw.push(new THREE.BoxGeometry(0.42, 0.008, 0.008).translate(x, 1.75 - 0.045 - 0.004, -d + 0.33))
    const t = canvasTex(256, 96, (c, w, h) => { c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, w, h); c.fillStyle = '#5e6469'; c.font = '600 26px "Helvetica Neue", Arial, sans-serif'; c.letterSpacing = '3px'; c.fillText(lens ? 'HERO OPTIC' : 'FLAGSHIP BODY', 18, 42); c.fillStyle = '#8a8f94'; c.font = '18px "Helvetica Neue", Arial, sans-serif'; c.letterSpacing = '2px'; c.fillText(lens ? 'PRECISION SERIES' : 'EDITOR\u2019S PICK', 18, 74) })
    const cg = new THREE.Group(); cg.position.set(x + (lens ? -0.36 : 0.3), y, -d + 0.3); cg.rotation.x = -rad(35); g.add(cg)
    const fr = new THREE.Mesh(new THREE.BoxGeometry(0.188, 0.076, 0.006), tiM); fr.position.y = 0.04; cg.add(fr)
    const cf = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.068), new THREE.MeshStandardMaterial({ map: t, roughness: 0.62 })); cf.name = 'sign_hero'; cf.position.set(0, 0.04, 0.0035); cg.add(cf)
  }
  if (!WALL2) niche(156, 3.0, 0.42, 2.65, 0.2, () => shelves(3.0, 0.42, [[['b1', 'body'], ['b2', 'body'], ['b3', 'body'], ['b1', 'body']], [['b2', 'body'], ['b3', 'body', 1], ['b1', 'body']], [['b3', 'body'], ['box', 'box'], ['b2', 'body']]]))   // v1.3：9～12 件   // N1 西北：機身
  if (!WALL2) niche(204, 3.2, 0.45, 2.65, 0.2, () => shelves(3.2, 0.45, [[['l1', 'lens'], ['l2', 'lens'], ['l3', 'lens'], ['l4', 'lens']], [['l4', 'lens'], ['l2', 'lens', 1], ['l3', 'lens']], [['l5', 'lens'], ['box', 'box'], ['l1', 'lens']]]))   // v1.3：8～10 件   // N2 西南：鏡頭
  niche(38, 3.6, 0.28, 2.6, 0.45)   // N4 東北：大螢幕（螢幕本身在上面）
  niche(314, 3.8, 0.25, 2.55, 0.35, () => {   // N5 東南：攝影藝廊（Phase 3.1：三幅 1.05×0.75、中心 1.65、間距 0.15、15 mm 銀灰框）
    const frM = new THREE.MeshStandardMaterial({ color: 0xc8cccf, roughness: 0.4, metalness: 0.5 })
    ;[0, 1, 3].forEach((q, k) => {
      const t = printT.clone(), ar = printImg.width / printImg.height, vr = 0.5 * ar * 0.75 / 1.05; t.repeat.set(0.5, vr); t.offset.set((q % 2) * 0.5, (q < 2 ? 0.5 : 0) + (0.5 - vr) / 2); t.needsUpdate = true
      const x = (k - 1) * 1.2
      const fr = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.78, 0.03), frM); fr.position.set(x, 1.65, -0.25 + 0.03); g.add(fr)
      const ph = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.75), new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 })); ph.position.set(x, 1.65, -0.25 + 0.0455); g.add(ph)
      // v1.3 P1-04B 作品說明牌 0.25×0.065、照片下 6 cm
      const [nm, sci, meta] = [['Taiwan Blue Magpie', 'Urocissa caerulea', 'Forest edge  ·  600 mm  ·  1/2000 s'], ['Taiwan Barbet', 'Psilopogon nuchalis', 'Broadleaf canopy  ·  400 mm  ·  1/1000 s'], ['Black-faced Spoonbill', 'Platalea minor', 'Coastal wetland  ·  600 mm  ·  1/3200 s']][k]
      const ct = canvasTex(512, 132, (c, w, h) => { c.fillStyle = '#f4f2ee'; c.fillRect(0, 0, w, h); c.fillStyle = '#596168'; c.textBaseline = 'alphabetic'; c.font = '600 30px "Helvetica Neue", Arial, sans-serif'; c.fillText(nm, 24, 44); c.font = 'italic 22px "Helvetica Neue", Arial, sans-serif'; c.fillStyle = '#899196'; c.fillText(sci, 24, 76); c.font = '20px "Helvetica Neue", Arial, sans-serif'; c.fillText(meta, 24, 110) })
      const cy = 1.65 - 0.375 - 0.06 - 0.0325
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.065, 0.006), new THREE.MeshStandardMaterial({ color: 0xf4f2ee, roughness: 0.7 })); cap.name = 'sign_caption'; cap.position.set(x - 0.4, cy, -0.25 + 0.018); g.add(cap)
      const cf = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.065), new THREE.MeshBasicMaterial({ map: ct, color: 0xe4e4e4 })); cf.position.set(x - 0.4, cy, -0.25 + 0.0215); g.add(cf)
    })
    zoneSign('WINGS OF THE WORLD', 0.10, 0, 2.36, -0.25 + 0.02)   // P1-04B 策展標題（店的定位是世界的鳥，不寫台灣）
    zoneSign('A collection of moments in the wild.', 0.04, 0, 2.22, -0.25 + 0.02)
  })
  if (!WALL2) {   // N3 南：配件牆外面套一個曲面框（配件牆本身不動，寬 4.7 → 框開 5.0）
    const mk = mark(), w = 4.9, h = 3.0, d = 0.48, F = 0.15
    solid(frameGeo(w + 2 * F, h + F + 0.15, w, h, 0.7, 0.62, 0.2, 0.18, d, 0.15), furnM, 'niche_frame')
    xform(mk, faceIn(271.8, 9.6))   // 配件牆中心在店圓心東邊 0.3
  }
  /* ---------- Cloud Dancer Zone A：入口雙層光學拱門（室內那面；自動門、碰撞都不動） ---------- */
  {
    const mk = mark()
    solid(archGeo(4.9, 4.2, 4.46, 3.98, 0.8, 0.72, 0.45), furnM, 'arch_1')                         // 第一層：深 0.45、框 0.22
    const a2 = solid(archGeo(4.46, 3.98, 4.22, 3.86, 0.72, 0.66, 0.25), panel, 'arch_2'); a2.position.z = -0.45   // 第二層：深 0.25、框 0.12
    xform(mk, new THREE.Matrix4().makeTranslation(X0 - 0.31, 0, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)))   // 本地 -z → 世界 -x（往室內擠）
    for (const sz of [-1, 1]) addCollider(X0 - 0.85, sz * 2.34, 0.2, 4.2)
  }
  /* ---------- v1.1（12-07 使用者：櫻花樹、沙發用 Blender 做到寫實）：models/store-gallery.glb，以店圓心為原點 ---------- */
  const GAL = (await galP)?.scene ?? null
  const SAKURA = GAL ? (await sakuraP)?.scene ?? null : null
  if (GAL) {
    GAL.position.set(CX, 0, 0)
    let blosM = null, leatherM = null
    const mkLeather = () => {   // 12-08 皮革：Voronoi 荔枝紋（約 3 mm 一顆，紋路邊緣是細凹痕）→ 法線貼圖＋粗糙度貼圖；UV 0.3 m 一張（store-sofa-leather.py cube_project）
      const S = 1024, NC = 96, cs = S / NC, hgt = new Float32Array(S * S), rnd = new Float32Array(NC * NC * 3)
      for (let i = 0; i < rnd.length; i++) rnd[i] = Math.random()
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const gx = Math.floor(x / cs), gy = Math.floor(y / cs); let f1 = 9, f2 = 9, id = 0
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const cx = (gx + i + NC) % NC, cy = (gy + j + NC) % NC, k = (cy * NC + cx) * 3
          const px = (gx + i + 0.15 + 0.7 * rnd[k]) * cs, py = (gy + j + 0.15 + 0.7 * rnd[k + 1]) * cs, d = Math.hypot(px - x, py - y) / cs
          if (d < f1) { f2 = f1; f1 = d; id = k } else if (d < f2) f2 = d
        }
        hgt[y * S + x] = Math.min(1, (f2 - f1) * 2.2) ** 0.6 * (0.8 + 0.2 * rnd[id + 2])   // 顆粒圓頂、邊緣凹
      }
      const nT = canvasTex(S, S, (x, w, h) => { const im = x.createImageData(w, h), d = im.data; for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const H = (xx, yy) => hgt[((yy + h) % h) * w + ((xx + w) % w)], dx = (H(i + 1, y) - H(i - 1, y)) * 1.6, dy = (H(i, y + 1) - H(i, y - 1)) * 1.6, l = Math.hypot(dx, dy, 1), o = (y * w + i) * 4; d[o] = 128 + 127 * -dx / l; d[o + 1] = 128 + 127 * dy / l; d[o + 2] = 128 + 127 / l; d[o + 3] = 255 } x.putImageData(im, 0, 0) }, false)
      const rT = canvasTex(S / 2, S / 2, (x, w, h) => { const im = x.createImageData(w, h), d = im.data; for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const v = 150 + 60 * (1 - hgt[(y * 2) * S + i * 2]), o = (y * w + i) * 4; d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255 } x.putImageData(im, 0, 0) }, false)   // 凹縫比顆粒頂粗（頂端被磨亮）
      for (const t of [nT, rT]) { t.wrapS = t.wrapT = THREE.RepeatWrapping }
      const lm = new THREE.MeshPhysicalMaterial({ color: 0xf2e8da, roughness: 0.62, roughnessMap: rT, normalMap: nT, normalScale: new THREE.Vector2(0.55, 0.55), metalness: 0, clearcoat: 0.18, clearcoatRoughness: 0.45, sheen: 0.25, sheenColor: new THREE.Color(0xfff4e6), sheenRoughness: 0.6, envMapIntensity: 0.55 })
      // 12-08 使用者「晚上光澤太偏黃，光線修跟白天差不多」：晚上主光是店裡琥珀色點光（0xffdcab），奶白皮革整張變焦糖色。
      // 天光越暗（hemisphere 天色亮度 ÷ 11:00 的值），越把皮革收到的光（漫射＋高光＋clearcoat＋sheen）換成同亮度的中性白光，再乘 LNK 對齊白天亮度（量過：11:00 坐墊 sRGB 186,173,156；21:00 原本 120,112,104 偏琥珀→LNK 2.5、色溫照白天微暖）
      const LNK = +(new URLSearchParams(location.search).get('sofan') ?? 2.8), SKY = (GI.sky ?? 1.2033).toFixed(4)
      lm.userData.indoor = true   // 自己處理室內半球光（HEMI_NEU）；不給 indoor() 再包一次，不然這段會被蓋掉
      lm.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(HEMI_SRC, HEMI_NEU)).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
${NIGHT_FIX(LNK, SKY, +(new URLSearchParams(location.search).get('sofad') ?? 1.25))}`)
      }
      lm.customProgramCacheKey = () => 'sofa-leather-night'
      return lm
    }
    GAL.traverse((o) => {
      if (!o.isMesh) return
      o.castShadow = !/^(tree_soil|tree_leaves)$/.test(o.name); o.receiveShadow = true
      const m = o.material
      if (/^tree_(blossom|cards|leaves)$/.test(o.name)) { blosM ??= new THREE.MeshStandardMaterial({ map: m.map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.55, envMapIntensity: 0.5, color: 0xfff2f5, emissive: 0xffffff, emissiveMap: m.map, emissiveIntensity: 0.1 })   /* 花瓣薄、透光：emissive 補背光那面 */; o.material = blosM; o.userData.noIndoor = true }   // 花葉不走室內 GI shader（共用 GI 材質時花瓣會整片變暗）
      if (HYB && /^g_bench_base/.test(o.name)) { o.material = new THREE.MeshStandardMaterial({ color: 0xc8b89e, roughness: 0.3, metalness: 0.85, side: THREE.DoubleSide }); o.userData.noIndoor = true }   // v2.0 P0-07：沙發底座改香檳金
      if (WALL2 && /^sofa_fabric/.test(m.name)) { leatherM ??= mkLeather(); o.material = leatherM; return }   // 12-08 使用者參考圖：沙發改皮革
      if (/^sofa_fabric/.test(m.name) || /^sofa_pillow/.test(m.name)) { m.sheenColor?.setHex(0xe6ded4); m.envMapIntensity = 0.3; m.color.setScalar(0.8) }   // v1.4 Mushroom Greige：沙發在店裡受光比牆多，不壓的話顏色一樣白（量過：坐墊比牆亮 25%）
    })
    g.add(GAL)
    if (SAKURA) {   // 12-08 使用者「跟 ChatGPT 要一個櫻花樹 用 Tripo 生成 replace 舊的、不用土」＋樹池也拿掉：舊樹（幹／花／卡片／葉）、樹池、土全部藏起來
      GAL.traverse((o) => { if (o.isMesh && /^tree_/.test(o.name)) o.visible = false })
      SAKURA.position.set(CX, 0, 0)
      const qs = new URLSearchParams(location.search)
      SAKURA.traverse((o) => {
        if (!o.isMesh) return; o.name = 'tree_sakura'; o.castShadow = true; o.receiveShadow = qs.has('sakrs')   // 樹冠自己遮自己會整片變暗 → 不收陰影
        const m = o.material; m.envMapIntensity = 0.5; m.roughness = 0.7; m.metalness = 0
        m.emissive.setHex(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = +(qs.get('sake') ?? 0.15)   // 花瓣薄、透光：補背光那面（跟舊樹 blosM 一樣做法）
        m.userData.nightK = +(qs.get('sakn') ?? 1.8); m.userData.dayK = +(qs.get('sakd') ?? 1.2)   // 晚上琥珀光換回白天色溫（NIGHT_FIX）
      })
      g.add(SAKURA)
    }
    const SOFA = WALL2 ? (await sofaP)?.scene ?? null : null
    if (SOFA) {   // 12-08 使用者「沙發 more quality／用 xarts 大廳的沙發」：換成大廳那張弧形皮沙發，舊的 SDF 沙發藏起來
      GAL.traverse((o) => { if (o.isMesh && /^g_bench/.test(o.name)) o.visible = false })
      SOFA.position.set(CX, 0, 0)
      const kickM = new THREE.MeshStandardMaterial({ color: 0xc8b89e, roughness: 0.3, metalness: 0.85 })
      SOFA.traverse((o) => {
        if (!o.isMesh) return
        o.castShadow = o.receiveShadow = true
        if (o.material.name === 'sofa_kick') { o.material = kickM; o.userData.noIndoor = true } else if (o.material.name === 'sofa_bronze') { o.material = new THREE.MeshStandardMaterial({ color: 0xc9a878, roughness: 0.3, metalness: 0.6 }); o.userData.noIndoor = true } else { leatherM ??= mkLeather(); o.material = leatherM }
      })
      g.add(SOFA)
    }
    {   // v1.3 P1-05B 邊桌上一本精裝攝影書 0.24×0.29×0.028、偏 12°
      let tb = null; GAL.updateMatrixWorld(true); GAL.traverse((o) => { if (o.isMesh && /^g_table/.test(o.name)) tb = new THREE.Box3().setFromObject(o) })
      if (tb) {
        const c = tb.getCenter(V(0, 0, 0)), cov = canvasTex(256, 310, (x, w, h) => { x.fillStyle = '#e9e6df'; x.fillRect(0, 0, w, h); const [sx, sy, sw, sh] = quad(2); x.drawImage(printImg, sx + sw * 0.1, sy, sw * 0.8, sh, 18, 18, w - 36, 190); x.fillStyle = '#3e454b'; x.font = '600 21px "Helvetica Neue", Arial, sans-serif'; x.letterSpacing = '3px'; x.fillText('BIRDWATCHING', 20, 246); x.font = 'italic 17px Georgia, serif'; x.letterSpacing = '0px'; x.fillStyle = '#6b7378'; x.fillText('Field Notes', 20, 274) })
        const pg = new THREE.MeshStandardMaterial({ color: 0xe8e3d9, roughness: 0.65 }), cv = new THREE.MeshStandardMaterial({ color: 0xffffff, map: cov, roughness: 0.6 }), bk = new THREE.MeshStandardMaterial({ color: 0x4c5055, roughness: 0.6 })
        const book = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.29), [pg, bk, cv, bk, pg, pg]); book.name = 'gal_book'; book.position.set(c.x + 0.03, tb.max.y + 0.014, c.z - 0.02); book.rotation.y = rad(314 + 90 + 12); book.castShadow = book.receiveShadow = true; g.add(book)
      }
    }
  }
  {   // v1.3 P1-05A 藝廊地毯：314°、中心 r 8.3、弧長 5.6、深 2.2，不對稱腰子形（內側中段往外凹），延伸到沙發底下
    const RC = 8.3, N = 120, sh = new THREE.Shape()
    for (let i = 0; i < N; i++) {
      const t = i / N * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t), A = c > 0 ? 2.75 : 2.9, B = 1.1 * (1 + 0.08 * c)
      const u = A * Math.sign(c) * Math.abs(c) ** (2 / 3.4); let v = B * Math.sign(sn) * Math.abs(sn) ** (2 / 3.4)
      if (sn < 0) v += 0.32 * Math.max(0, 1 - (u / A) ** 2) ** 1.5
      const a = rad(314) + u / RC, r = RC + v; sh[i ? 'lineTo' : 'moveTo'](r * Math.cos(a), -r * Math.sin(a))
    }
    const rt = grainT('#dfdcd5', 0.035, true); rt.repeat.set(1.6, 1.6)
    const rug = solid(new THREE.ExtrudeGeometry(sh, { depth: 0.009, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1, curveSegments: 8 }).rotateX(-Math.PI / 2).translate(CX, 0.031, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, map: rt, roughness: 0.95 }), 'f_rug'); rug.castShadow = false
    rug.material.userData.dayK = +(new URLSearchParams(location.search).get('rugd') ?? 1.15)   // 12-08 使用者「白天沙發比晚上還黑，地毯也是」
    rug.material.userData.nightK = +(new URLSearchParams(location.search).get('rugn') ?? 2.0)   // 12-08 使用者：地毯晚上也要跟白天一樣（NIGHT_FIX；量過：白天 206,196,182／原本夜間 175,145,100 → k 1.8）
  }
  /* ---------- Cloud Dancer Zone G：攝影藝廊休息區（弧形長椅、小桌、低矮植物槽） ---------- */
  {
    const bench = (deg) => {
      const span = 2.4 / 9.1, a0 = rad(deg) - span / 2, sh = new THREE.Shape(), N = 24
      for (let i = 0; i <= N; i++) { const a = a0 + span * i / N; sh[i ? 'lineTo' : 'moveTo'](8.7 * Math.cos(a), -8.7 * Math.sin(a)) }
      for (let i = N; i >= 0; i--) { const a = a0 + span * i / N; sh.lineTo(9.5 * Math.cos(a), -9.5 * Math.sin(a)) }
      const ex = (s2, y0, y1, m) => solid(new THREE.ExtrudeGeometry(s2, { depth: y1 - y0, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 8 }).rotateX(-Math.PI / 2).translate(CX, y0, 0), m, 'g_bench')
      if (!GAL) ex(sh, 0.06, 0.41, benchM)
      const bk = new THREE.Shape(); for (let i = 0; i <= N; i++) { const a = a0 + span * i / N; bk[i ? 'lineTo' : 'moveTo'](9.36 * Math.cos(a), -9.36 * Math.sin(a)) }
      for (let i = N; i >= 0; i--) { const a = a0 + span * i / N; bk.lineTo(9.5 * Math.cos(a), -9.5 * Math.sin(a)) }
      if (!GAL) ex(bk, 0.41, 0.82, furnM)
      for (const t of [-0.3, 0, 0.3]) { const p = PA(deg + t * 15, 9.1); addCollider(p.x, p.z, 0.45, 0.9) }
    }
    bench(302); bench(326)
    const tp = PA(314, 8.5)
    if (!GAL) { const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.2, 0.48, 40), furnM); tb.position.set(tp.x, 0.24, tp.z); tb.castShadow = tb.receiveShadow = true; g.add(tb) }
    addCollider(tp.x, tp.z, GAL ? 0.18 : 0.35, 0.5)   // 12-07 使用者「把桌子碰撞修好」：glb 沙漏邊桌桌面半徑 0.18（舊 0.35 讓桌邊外 0.55 m 就撞空氣牆）
    // 植物槽（334°、r10.7、1.5×0.65）：白色圓角槽＋溫室那批寫實植物（12-08 使用者「沙發區移除盆栽」→ WALL2 不建）
    if (!WALL2) {
    const mk = mark()
    geos.panel.push(new THREE.ExtrudeGeometry(rrShape(1.5, 0.65, 0.3, 0.3, -0.75, -0.325), { depth: 0.5, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2))
    const soil2 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.02, 0.48), new THREE.MeshStandardMaterial({ color: 0x2e241b, roughness: 1 })); soil2.position.y = 0.5; g.add(soil2)
    addStoreBox(-0.8, 0.8, -0.35, 0.35, 0.6)
    xform(mk, faceIn(334, 10.7))
    const pp = PA(334, 10.7), tgt = new THREE.Matrix4().makeRotationY(Math.atan2(-Math.cos(rad(334)), -Math.sin(rad(334))))
    const pl = [['anthurium_a', 1.2], ['fern2_b', 1.0], ['calathea_b', 1.4]].map(([n, sc], i) => { const o = V((i - 1) * 0.45, 0, (i % 2 ? 0.1 : -0.1)).applyMatrix4(tgt); return [n, [{ p: V(pp.x + o.x, 0.5, pp.z + o.z), q: rq(0, i * 2.1), s: V(sc, sc, sc), c: tint(1.05) }]] })
    pl.forEach(([n, l]) => real(n, l))
    addCollider(pp.x, pp.z, 0.75, 1)
    }
  }
  /* ---------- Phase 2.1 Zone E：兩座互動站（32°／47°、r 8.1）：焦段比較、快門比較 ---------- */
  {
    const station = (deg, mode) => {
      const mk = mark(), x = 0, z = 0
      const tb = (w, d, y0, y1, m, tp = 1) => { const geo = new THREE.ExtrudeGeometry(rrShape(w, d, d / 2 - 0.005, d / 2 - 0.005, -w / 2, -d / 2), { depth: y1 - y0, bevelEnabled: false, curveSegments: 12 }).rotateX(-Math.PI / 2)
        if (tp !== 1) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const f = tp + (1 - tp) * p.getY(i) / (y1 - y0); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f) } geo.computeVertexNormals() }
        solid(geo.translate(x, y0, z), m, 'e_station') }
      tb(0.66, 0.41, 0, 0.06, recM); tb(0.82, 0.57, 0.06, 0.9, islandM, 0.86); tb(0.9, 0.65, 0.9, 0.95, topM)
      const cv = canvasTex(768, 448, (c, w, h) => {
        c.fillStyle = '#f6f4f0'; c.fillRect(0, 0, w, h)
        c.fillStyle = '#2b3236'; c.font = `bold 34px ${FONT_SANS}`; c.textAlign = 'left'; c.fillText(mode === 'focal' ? tr('焦段比較') : tr('快門比較'), 30, 50)
        c.fillStyle = '#8a8478'; c.font = '24px "Helvetica Neue", Arial, sans-serif'; c.fillText(mode === 'focal' ? 'FOCAL LENGTH' : 'SHUTTER SPEED', 30, 84)
        const [sx, sy, sw, sh] = quad(mode === 'focal' ? 1 : 2)
        ;[[100, 0.0, '1/125'], [300, 0.5, '1/1000'], [600, 0.72, '1/4000']].forEach(([mm, crop, sp], k) => {
          const bx = 30 + k * 240, by = 110, bw = 220, bh = 250, cx = sx + sw * crop / 2, cy = sy + sh * crop / 2, cw = sw * (1 - crop), ch = sh * (1 - crop)
          c.save(); c.beginPath(); c.roundRect(bx, by, bw, bh, 14); c.clip()
          if (mode === 'focal') c.drawImage(printImg, cx, cy, cw, ch, bx, by, bw, bh)
          else { c.filter = `blur(${[6, 2, 0][k]}px)`; c.drawImage(printImg, sx, sy, sw, sh, bx - 10, by - 10, bw + 20, bh + 20); c.filter = 'none' }
          c.restore()
          c.fillStyle = '#2b3236'; c.font = `bold 30px ${FONT_SANS}`; c.textAlign = 'center'; c.fillText(mode === 'focal' ? `${mm}mm` : `${sp}s`, bx + bw / 2, 405)
        })
      })
      const pg = new THREE.Group(); pg.position.set(0, 0.95 + 0.19 * Math.sin(rad(55)) + 0.02, 0.08); pg.rotation.x = -rad(35)
      const bz = new THREE.Mesh(new RoundedBoxGeometry(0.69, 0.42, 0.025, 2, 0.01), furnM); bz.position.z = -0.014; pg.add(bz)
      const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.38), new THREE.MeshBasicMaterial({ map: cv, color: 0xeeeeee })); pg.add(sc); g.add(pg)
      addCollider(0, 0, 0.5, 1.2); addStoreBox(-0.45, 0.45, -0.33, 0.33, 1.2)
      xform(mk, faceIn(deg, 8.1))
    }
    station(32, 'focal'); station(47, 'shutter')
  }
  /* ---------- Phase 3.1 主題樹：白玉蘭（304°、r 10.2）：幹徑 0.12、6 主枝、花 #F5F0E9 杯形、少量葉片卡（alphaTest）；不用球形樹冠 ---------- */
  if (GAL && SAKURA) { const tp = PA(304, 10.2); addCollider(tp.x, tp.z, 0.3, 3.5) }   // 12-08 Tripo 櫻花樹沒有樹池：只擋樹幹
  else if (GAL) { const tp = PA(304, 10.2); addCollider(tp.x, tp.z, 0.72, 3.5); addStoreBox(tp.x - 0.7, tp.x + 0.7, tp.z - 0.7, tp.z + 0.7, 0.5) }   // v1.1 換成 glb 的櫻花樹
  else {
    const tp = PA(304, 10.2), rnd = (() => { let a = 11; return () => (a = (a * 16807) % 2147483647) / 2147483647 })(), bark = [], fl = [], lv = []
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.6, 0.4, 48), furnM); pot.position.set(tp.x, 0.2, tp.z); pot.castShadow = pot.receiveShadow = true; g.add(pot)
    const soil3 = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.02, 40), new THREE.MeshStandardMaterial({ color: 0x8c8274, roughness: 1 })); soil3.position.set(tp.x, 0.395, tp.z); g.add(soil3)
    const O = V(tp.x, 0, tp.z), tube = (pts, n, r, rs = 6) => bark.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => p.clone().add(O))), n, r, rs))
    const cup = new THREE.LatheGeometry([[0.004, 0], [0.035, 0.015], [0.058, 0.06], [0.062, 0.105], [0.05, 0.135]].map(([r, y]) => new THREE.Vector2(r, y)), 7)
    const leafG = new THREE.PlaneGeometry(0.09, 0.19).translate(0, 0.095, 0)
    const flower = (p, up) => { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), up.clone().normalize()); fl.push(cup.clone().applyQuaternion(q).translate(p.x + O.x, p.y, p.z + O.z)) }
    const leaf = (p) => { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.4 + rnd() * 0.8, rnd() * 6.3, 0, 'YXZ')); lv.push(leafG.clone().applyMatrix4(m).translate(p.x + O.x, p.y, p.z + O.z)) }
    tube([V(0, 0.36, 0), V(0.05, 0.9, 0.02), V(-0.02, 1.35, -0.03), V(0.02, 1.7, 0.02)], 12, 0.06, 8)
    for (let b = 0; b < 6; b++) {
      const a = b / 6 * Math.PI * 2 + rnd() * 0.5, h0 = 1.15 + rnd() * 0.5, d = V(Math.cos(a), 0, Math.sin(a)), L = 0.85 + rnd() * 0.35, top = 2.75 + rnd() * 0.6
      const p0 = V(0, h0, 0), p1 = d.clone().multiplyScalar(L * 0.45).setY(h0 + (top - h0) * 0.45), p2 = d.clone().multiplyScalar(L).setY(top)
      tube([p0, p1, p2], 10, 0.032)
      flower(p2, V(d.x * 0.3, 1, d.z * 0.3))
      for (let t = 0; t < 2; t++) {   // 小枝
        const s0 = p1.clone().lerp(p2, 0.2 + t * 0.4), a2 = a + (t ? 0.7 : -0.7), e = s0.clone().add(V(Math.cos(a2) * 0.4, 0.35 + rnd() * 0.25, Math.sin(a2) * 0.4))
        tube([s0, s0.clone().lerp(e, 0.5).add(V(0, 0.05, 0)), e], 6, 0.014, 5)
        flower(e, V(Math.cos(a2) * 0.4, 1, Math.sin(a2) * 0.4))
        for (let f = 0; f < 2; f++) { const k = 0.35 + rnd() * 0.4, pp = s0.clone().lerp(e, k); flower(pp.add(V(0, 0.03, 0)), V(rnd() - 0.5, 1, rnd() - 0.5)) }
        for (let f = 0; f < 3; f++) leaf(s0.clone().lerp(e, 0.2 + rnd() * 0.7))
      }
      for (let f = 0; f < 3; f++) { const pp = p1.clone().lerp(p2, 0.3 + rnd() * 0.6); flower(pp, V(rnd() - 0.5, 1, rnd() - 0.5)); leaf(pp) }
    }
    solid(mergeGeometries(bark), new THREE.MeshStandardMaterial({ color: 0x9d968c, roughness: 0.85 }), 'tree_trunk')
    solid(mergeGeometries(fl), new THREE.MeshStandardMaterial({ color: 0xf5f0e9, roughness: 0.6, emissive: 0xf5f0e9, emissiveIntensity: 0.06, side: THREE.DoubleSide }), 'tree_flowers')
    const lm = new THREE.MeshStandardMaterial({ map: leafM.map, alphaTest: 0.5, side: THREE.DoubleSide, color: 0x8fa58d, roughness: 0.7 })
    solid(mergeGeometries(lv), lm, 'tree_leaves').castShadow = false
    addCollider(tp.x, tp.z, 0.72, 3.5); addStoreBox(tp.x - 0.7, tp.x + 0.7, tp.z - 0.7, tp.z + 0.7, 0.5)
  }
  let ribbon = null

  if (GREY) {   // ?grey=1：Phase 2 灰模審核（ChatGPT 規格的五種灰，全部不透明、rough 0.65、不發光）
    const set = (m, hex) => { m.color.setHex(hex); if (m.emissive) { m.emissive.setHex(0); m.emissiveIntensity = 0 } m.roughness = 0.65; m.metalness = 0; m.map = null; m.needsUpdate = true }
    ;[panel, wallM, roofM].forEach((m) => set(m, 0xeeece7)); [ceilM, featherM].forEach((m) => set(m, 0xdedcd7))
    featherM.vertexColors = false
    ;[oak, walnut, charcoal, furnM, white, steel, islandM, islandLowM, inlayM, heroBackM, topM, counterM, benchM, champ, stopM, heroTopM].forEach((m) => set(m, 0xf7f6f2)); stopM.emissiveMap = heroTopM.emissiveMap = null; [recM, cyan, lavM, glow, lineM, pearlM, bladeM, signM, dark].forEach((m) => set(m, 0xbfc0c1))
    g.traverse((o) => { if (o.isMesh && o.material?.name === 'shell_white') set(o.material, 0xeeece7) })
  }
  /* ---------- 合併、燈 ---------- */
  for (const [k, list] of Object.entries(geos)) {
    if (!list.length) continue
    let mg = mergeGeometries(list)
    if (!mg) mg = mergeGeometries(list.map((q) => { q = q.index ? q.toNonIndexed() : q; for (const n of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(n)) q.deleteAttribute(n); q.clearGroups(); return q }))   // 12-07：擠出的膠囊台（沒有 index）跟 Box（有 index）混在一起
    const mesh = new THREE.Mesh(mg, mats[k]); mesh.name = 'm_' + k
    mesh.castShadow = k !== 'led' && k !== 'glow'; mesh.receiveShadow = true
    g.add(mesh)
  }
  if (floorMesh && !GREY) {   // Phase 3.1 地板：絲緞白＋烘焙光影（島與展示台周圍的暖光、接觸陰影、牆腳一點 AO），用世界 XZ 攤 UV，不加反射 pass
    const S = 2048, k = S / (2 * R), px = (x) => (x - (CX - R)) * k, pz = (z) => (z + R) * k
    const ft = canvasTex(S, S, (c) => {
      c.fillStyle = '#efede8'; c.fillRect(0, 0, S, S)
      const glow = (x, z, rx, rz, ang, a) => { c.save(); c.translate(px(x), pz(z)); c.rotate(ang); c.scale(rx * k, rz * k); const gr = c.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, `rgba(255,253,248,${a})`); gr.addColorStop(1, 'rgba(255,253,248,0)'); c.fillStyle = gr; c.beginPath(); c.arc(0, 0, 1, 0, 7); c.fill(); c.restore() }
      const shade = (x, z, rx, rz, ang, a, blur) => { c.save(); c.filter = `blur(${blur * k}px)`; c.translate(px(x), pz(z)); c.rotate(ang); c.fillStyle = `rgba(95,88,78,${a})`; c.beginPath(); c.ellipse(0, 0, rx * k, rz * k, 0, 0, 7); c.fill(); c.restore() }
      const wr = c.createRadialGradient(px(CX), pz(0), (R - 1.2) * k, px(CX), pz(0), R * k); wr.addColorStop(0, 'rgba(120,112,100,0)'); wr.addColorStop(1, 'rgba(120,112,100,0.12)'); c.fillStyle = wr; c.fillRect(0, 0, S, S)
      if (HYB) { glow(CX, 0, 4.0, 4.0, 0, 1); shade(CX, 0, 2.7, 2.7, 0, 0.3, 0.12) }   // v2.0 圓形展台：圓的光暈＋影子
      else { glow(CX, 0, 4.2, 2.6, -rad(35), 1); shade(CX, 0, 2.55, 1.15, -rad(35), 0.32, 0.12) }
      for (const [deg, r, L] of [...(WALL2 ? [] : [[140, 6.8, 1.15], [158, 7.4, 1.15], [176, 7.8, 1.15], [202, 7.5, 1.4], [222, 7.1, 1.4], [242, 7.0, 1.4], [262, 6.9, 1.4], [282, 7.0, 1.65]]), [32, 8.1, 0.9], [47, 8.1, 0.9]]) {
        const p = PA(deg, r), ang = Math.atan2(Math.cos(rad(deg)), -Math.sin(rad(deg)))
        glow(p.x, p.z, L * 0.95, 0.75, ang, 0.9); shade(p.x, p.z, (L - 0.2) / 2, 0.33, ang, 0.3, 0.06)
      }
      const tq = PA(304, 10.2); shade(tq.x, tq.z, 0.72, 0.72, 0, 0.28, 0.08)
      if (!GAL) for (const deg of [302, 326]) { const p = PA(deg, 9.1); shade(p.x, p.z, 1.25, 0.42, Math.atan2(Math.cos(rad(deg)), -Math.sin(rad(deg))), 0.22, 0.1) }   // 新組合沙發的影子交給烘焙
    })
    ft.anisotropy = 8
    floorMesh.updateMatrixWorld(true)
    const fp = floorMesh.geometry.attributes.position, uv = new Float32Array(fp.count * 2), w = V(0, 0, 0)
    for (let i = 0; i < fp.count; i++) { w.fromBufferAttribute(fp, i).applyMatrix4(floorMesh.matrixWorld); uv[i * 2] = (w.x - (CX - R)) / (2 * R); uv[i * 2 + 1] = 1 - (w.z + R) / (2 * R) }
    floorMesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    Object.assign(floorMesh.material, { map: ft, roughness: HYB ? 0.18 : 0.26, envMapIntensity: 0.55 }); floorMesh.material.color.setHex(HYB ? 0xf3eee6 : 0xffffff);   /* v2.0 P0-08 暖米白 #E5DFD5（白地板圖×此色） */ floorMesh.material.needsUpdate = true
  }
  /* ---------- 12-07 使用者「地板也是沒有光反射」：店內反射探針 ----------
     店中央 1.9 m 拍一張 cube 環境圖（PMREM 依粗糙度模糊），只給地板用；反射方向照圓形房間（半徑 R、高 H）做視差校正，
     地上才映得出沙發、展示台、窗戶的位置（不是無限遠的天空）。載入後拍一次，時間差半小時以上（白天↔夜晚）重拍 */
  let probeOut = null
  const IENV = +(new URLSearchParams(location.search).get('ienv') ?? 0.6), ISPEC = +(new URLSearchParams(location.search).get('ispec') ?? 0.3), LEGB = +(new URLSearchParams(location.search).get('legb') ?? 2.2)
  if (floorMesh && !GREY) {
    const PP = V(CX, 1.9, 0), fm = floorMesh.material
    const install = () => {
      const ob = fm.onBeforeCompile, key0 = fm.customProgramCacheKey   // 室內光（indoor）之後才包，不然會被蓋掉
      Object.assign(fm, { roughness: 0.24, envMapIntensity: 1.0 }); fm.color.setHex(0xeae7e1)   // v1.3 ChatGPT：0.12 太像拋光環氧 → 絲緞石材 0.24   // 拋光樹脂：底色壓一點，倒影才有對比
      fm.onBeforeCompile = (sh, r) => {
        ob?.call(fm, sh, r)
        sh.uniforms.pPos = { value: PP }; sh.uniforms.pRoom = { value: new THREE.Vector4(CX, 0, R - 0.15, H) }
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvPW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW;\nuniform vec3 pPos;\nuniform vec4 pRoom;')
          .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace('reflectVec = inverseTransformDirection( reflectVec, viewMatrix );',
            `reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
            { vec2 o = vPW.xz - pRoom.xy, dd = reflectVec.xz; float a = max( dot( dd, dd ), 1e-5 ), b = dot( o, dd ), c = dot( o, o ) - pRoom.z * pRoom.z;
              float t = ( -b + sqrt( max( b * b - a * c, 0.0 ) ) ) / a; if ( reflectVec.y > 1e-4 ) t = min( t, ( pRoom.w - vPW.y ) / reflectVec.y );
              reflectVec = normalize( vPW + reflectVec * t - pPos ); }`).replace('return envMapColor.rgb * envMapIntensity;', 'return envMapColor.rgb * envMapIntensity * 4.4;'))   // 只加強鏡面反射（漫射不變）
      }
      fm.customProgramCacheKey = () => (key0 ? key0() : '') + '-probe'
      fm.needsUpdate = true
    }
    const crt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), cc = new THREE.CubeCamera(0.05, 80, crt); cc.position.copy(PP)
    let pm = null, pmrem = null, lastH = null, wait = 1.0
    // 2026-12-16 走路頓挫（tools/memwalk/newprogs.js 量的）：①這個探針每過半小時（遊戲時間）就重拍六面＋重算一次，人在園區另一頭也照拍，一次卡 80～130 ms
    //   → 人離店 45 m 外不拍，走回來才補拍。②第一次拍的時候老闆的模型還沒載好，她的材質要等「下一次重拍」才換上店內環境光，
    //   那一刻 11 個材質的著色器一起重編（人已經走到草地，卡 250 ms）→ 改成每秒看一次，模型一到就換、並且先在背景編好。?probefar=1 還原舊行為。
    const PROBE_FAR = new URLSearchParams(location.search).get('probefar') === '1'
    let ienvT = 0
    const applyIenv = (renderer, cam) => {
      if (!(IENV > 0) || !pm) return
      let fresh = 0
      keeper.model.traverse((o) => { if (!o.isMesh) return; for (const m of [o.material].flat()) { const f = m.envMap !== pm.texture && !m.userData.ienv; m.envMap = pm.texture; m.envMapIntensity = IENV; if (f) {
        fresh++
        m.userData.ienv = true; const ob = m.onBeforeCompile, k0 = m.customProgramCacheKey
        m.onBeforeCompile = (sh, r) => {
          ob?.call(m, sh, r)
          sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#if defined( RE_IndirectSpecular )\nradiance *= ${ISPEC.toFixed(3)};\n#endif\n#include <lights_fragment_end>`)
          // 12-08 使用者「腿還是太暗，可以跟臉一樣亮嗎」：臉有跟著她的補光燈、腿沒有 → 胸口以下的間接光加亮（世界高度 1.35 m 以上不變、0.95 m 以下全加）
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vIY;').replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvIY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;')
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vIY;').replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= 1.0 + ${(/Skin/.test(m.name) ? LEGB : 0).toFixed(3)} * ( 1.0 - smoothstep( 0.95, 1.35, vIY ) );\n#include <aomap_fragment>`)   // 只加皮膚（量過：2.2 倍時小腿≈臉的亮度；短褲、鞋子不加，不然泛白）
        }   // 探針只拿來當漫射：鏡面反射壓低，不然牛仔褲會反成銀灰色
        m.customProgramCacheKey = () => (k0 ? k0() : '') + '-ienv'; m.needsUpdate = true } } })
      if (fresh && cam && !PROBE_FAR) { try { renderer.compileAsync?.(keeper.model, cam, g.parent ?? g)?.catch?.(() => {}) } catch {} }   // 新換上的先在背景編，不等第一次畫到
    }
    probeOut = (renderer, hour, dt, cam) => {
      if (wait > 0) { wait -= dt; return }   // 等植物、遠景載完
      if (!PROBE_FAR && (ienvT += dt) > 1) { ienvT = 0; applyIenv(renderer, cam) }
      if (!PROBE_FAR && lastH != null && cam && Math.hypot(cam.position.x + 82, cam.position.z) > 45) return
      if (lastH != null && Math.min(Math.abs(hour - lastH), 24 - Math.abs(hour - lastH)) < 0.5) return
      if (lastH == null) install()
      lastH = hour
      const near = []; g.traverse((o) => { if (o.isMesh && o.visible && o.userData.probeHide) { near.push(o); return } if (o.isMesh && o.visible && o !== floorMesh) { o.getWorldPosition(_pw); if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (_pw.distanceTo(PP) < 1.1 && o.geometry.boundingSphere.radius < 2) near.push(o) } })
      near.forEach((o) => { o.visible = false })
      cc.update(renderer, g.parent ?? g)
      near.forEach((o) => { o.visible = true })
      pmrem ??= new THREE.PMREMGenerator(renderer)
      const nx = pmrem.fromCubemap(crt.texture); pm?.dispose(); pm = nx
      const first = !fm.envMap; fm.envMap = pm.texture; if (first) fm.needsUpdate = true
      // 12-07 使用者：「Irene 腿不應該有黑色，他在室內」→ 她原本吃的是室外天空的環境光（晚上幾乎全黑，臉只有跟著她的小聚光燈），
      //   改用同一張店內探針當她的環境光：被店裡的燈照亮，白天晚上都一樣。?ienv= 調強度、?ienv=0 看原本
      applyIenv(renderer, cam)
    }
  }
  const _pw = V(0, 0, 0)
  {   // 建築材質（不含器材模型，那些跟手上的相機共用）換掉草綠半球光
    const arch = new Set([...Object.values(mats), islandLowM, inlayM, heroBackM, roofM, heroTopM, ceilM, furnM, recM, islandM, topM, counterM, benchM, bladeM, featherM, lineM, pearlM])
    await giP
    const NOGI = /^(tree_sakura|roof_cone|roof_layers|ext_bands|ceil_cove|portal_cove|m_glow|m_led|m_cyan|m_lav|sign_letters|floor)$/, seen = new Map(), bb = new THREE.Box3(), c = V(0, 0, 0)
    g.updateMatrixWorld(true)
    g.traverse((o) => {
      if (!o.isMesh || o.userData.noIndoor || o.material === ledWM || o.material === ledCM || o.material === ledIslM) return; const m = o.material; if (!(arch.has(m) || m?.userData?.shell || m?.name === 'shell_white' || o.name === 'floor' || /^(tree_|e_station|portal|niche|arch_|g_bench|g_pillow|g_table|i_|f_|b_|h_sculpt|w_)/.test(o.name))) return
      indoor(m)
      if (o.name === 'floor') { m.userData.giFloor = true; return }
      if (!o.visible || o.isSkinnedMesh || Array.isArray(m) || NOGI.test(o.name) || !o.geometry?.attributes.position) return
      // 烘焙對應用的 key：名字＋頂點數＋世界座標中心（公分）；重複的加序號
      bb.setFromObject(o).getCenter(c); let key = `${o.name || 'm'}:${o.geometry.attributes.position.count}:${Math.round(c.x * 100)},${Math.round(c.y * 100)},${Math.round(c.z * 100)}`
      const n = seen.get(key) ?? 0; seen.set(key, n + 1); if (n) key += '#' + n
      o.userData.giKey = key; m.userData.gi = true
    })
    if (GI.ok) {   // 套資料；材質開了 GI 的 mesh 一定要有屬性（沒有就給 0），店外面（R 以外、東牆外、北牆外、屋頂上）不加
      const w = V(0, 0, 0)
      g.traverse((o) => {
        if (!o.isMesh || Array.isArray(o.material) || !o.material?.userData?.gi || o.geometry.attributes.giB) return
        const n = o.geometry.attributes.position.count, d = o.userData.giKey && GI.meshes.get(o.userData.giKey), b = new Uint8Array(n * 3), sArr = new Uint8Array(n * 3)
        if (d && d.b.length === n * 3) {
          b.set(d.b); sArr.set(d.s); const p = o.geometry.attributes.position
          const isl = o.material === islandM || o.material === islandLowM || o.material === recM || o.material === pearlM
          for (let i = 0; i < n; i++) { w.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)
            if (isl && w.y < 0.35 && Math.hypot(w.x - CX, w.z) < 4) { const f = 0.04 * (1 - w.y / 0.35); for (let j = 0; j < 3; j++) { const v = (b[i * 3 + j] / 255) ** 2 * GI.sb + f; b[i * 3 + j] = Math.round(Math.sqrt(Math.min(1, v / GI.sb)) * 255) } }   // 12-07 P1-03 夜間島底補光
            if (Math.hypot(w.x - CX, w.z) > R - 0.03 || w.x > X0 - 0.02 || w.z > NWZ - 0.02 || w.y > 7.0) for (let j = 0; j < 3; j++) b[i * 3 + j] = sArr[i * 3 + j] = 0 }
        }
        o.geometry.setAttribute('giB', new THREE.BufferAttribute(b, 3, true)); o.geometry.setAttribute('giS', new THREE.BufferAttribute(sArr, 3, true))
      })
    }
  }
  /* ---------- v1.3 P0-01 嵌燈 21 盞（ChatGPT：照明要有層次、商品要有重點光）：燈具外觀用 InstancedMesh；光不即時算，交給 Blender 烘進 GI 底層（g.userData.bakeSpots → bakeexport → store-bake.py） ---------- */
  {
    const W = HYB ? [1, 0.9, 0.76] : [1, 0.945, 0.875], WW = HYB ? [1, 0.86, 0.68] : [1, 0.91, 0.815]   // 12-08 暖黃（約 3000K）   // 4000K #FFF1DF、3500K #FFE8D0
    const L = []   // [燈 x, z, 目標, 瓦數, 光束角, 色]
    const hero = V(CX, 1.25, 0)
    if (!HYB) L.push([CX + 0.35, 1.9, hero, 140, 22, W], [CX + 2.05, -1.4, V(CX + 2.05, 0.95, 0), 110, 22, W], [CX - 2.05, 1.4, V(CX - 2.05, 0.95, 0), 110, 22, W])
    // v2.0 雕塑五盞（ChatGPT）：頭 20° r3.6、真翅 300° r3.4、機械翅 60° r3.4、輪廓 180° r3.8、底座 0° r2.8；真翅在 +z、機械翅在 -z
    if (HYB) for (const [a, r, tgt, w, d] of [[20, 3.6, V(CX + 0.2, 2.9, 0), 80, 32], [300, 3.4, V(CX, 2.9, 1.5), 60, 36], [60, 3.4, V(CX, 2.9, -1.5), 70, 36], [180, 3.8, V(CX, 2.7, 0), 90, 40], [0, 2.8, V(CX + 0.3, 0.9, 0), 40, 28]]) L.push([CX + r * Math.cos(rad(a)), r * Math.sin(rad(a)), tgt, w, d, [1, 0.878, 0.737]])
    for (const it of items.filter((q) => q.kind)) { const p = it.pos, k = 0.55 / Math.hypot(p.x - CX, p.z); L.push([p.x - (p.x - CX) * k, p.z - p.z * k, V(p.x, 0.96, p.z), 100, 18, W]) }
    for (const dx of [-3, -1.5, 0, 1.5, 3]) L.push([CX + dx, 7.8, V(CX + dx * 1.05, 1.35, 9.4), 90, 24, W])
    for (const a of [314 - 5.8, 314, 314 + 5.8]) { const p = PA(a, 11.55, 1.65); L.push([CX + 9.2 * Math.cos(rad(a)), 9.2 * Math.sin(rad(a)), p, 32, 30, W]) }
    const HW = [1, 0.878, 0.737]   // v1.4 P1-02-C 主角台兩盞 #FFE0BC 32°（θ 20°／50°、r 2.8）；P1-02-E/F N1／N2 hero 位各一盞 #FFE1BE 26°
    if (!HYB) for (const a of [20, 50]) L.push([CX + 2.8 * Math.cos(rad(a)), 2.8 * Math.sin(rad(a)), V(CX, 1.08, 0), 45, 32, HW])
    if (!WALL2) for (const a of [156, 204]) { const p = PA(a, 10.9); L.push([p.x, p.z, PA(a, 11.66, 1.32), 70, 26, [1, 0.882, 0.745]]) }
    else for (const [d0, d1] of BAYS) for (const f of [0.3, 0.7]) { const a = d0 + (d1 - d0) * f, p = PA(a, 10.6); L.push([p.x, p.z, PA(a, 11.75, 1.75), 60, 34, [1, 0.86, 0.68]]) }   // v2.1 牆櫃層架洗牆燈（3000K）
    for (const [a, r] of [[299, 9.3], [309, 10.0]]) L.push([CX + r * Math.cos(rad(a)), r * Math.sin(rad(a)), PA(304, 10.6, 2.6), 50, 35, WW])
    // 天花板高度：往上打射線找店的天花板（不算櫻花、透明玻璃、花葉卡）
    g.updateMatrixWorld(true)
    const cand = []; g.traverse((o) => { if (!o.isMesh || o.isInstancedMesh) return; let gal = false; o.traverseAncestors((a) => { if (a === GAL) gal = true }); const m = Array.isArray(o.material) ? o.material[0] : o.material; if (gal || m?.transparent || m?.alphaTest > 0) return; cand.push(o) })
    const rc = new THREE.Raycaster(); rc.far = 8
    const spots = [], hM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0425, 0.0425, 0.02, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xf0eee9, roughness: 0.45, side: THREE.DoubleSide }), L.length)
    const iM = new THREE.InstancedMesh(new THREE.CircleGeometry(0.037, 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x62666a, roughness: 0.45 }), L.length)
    const lM = new THREE.InstancedMesh(new THREE.CircleGeometry(0.02, 20).rotateX(Math.PI / 2), glowMark(new THREE.MeshBasicMaterial({ color: HYB ? new THREE.Color(3.2, 2.75, 2.1) : new THREE.Color(3.2, 3.0, 2.7) })), L.length)
    const o3 = new THREE.Object3D()
    L.forEach(([x, z, tgt, watt, deg, col], i) => {
      rc.set(V(x, 2.4, z), V(0, 1, 0)); const hit = rc.intersectObjects(cand, false).find((h) => h.point.y > 2.8); const y = hit ? hit.point.y - 0.003 : 5.85
      o3.position.set(x, y - 0.01, z); o3.rotation.set(0, 0, 0); o3.updateMatrix(); hM.setMatrixAt(i, o3.matrix)
      o3.position.y = y - 0.012; o3.updateMatrix(); iM.setMatrixAt(i, o3.matrix); o3.position.y = y - 0.014; o3.updateMatrix(); lM.setMatrixAt(i, o3.matrix)
      spots.push({ pos: [x, y - 0.03, z], target: [tgt.x, tgt.y, tgt.z], watt, deg, blend: 0.62, color: col })
    })
    for (const m of [hM, iM, lM]) { m.name = 'downlights'; m.userData.noGrid = true; g.add(m) }
    g.userData.bakeSpots = spots
  }
  /* ---------- 12-14 跟 UE 版同步（使用者：「相機店也改成新的」＝ UE 那邊 12-13 改過的樣子；birdwatch-unreal/Tools/store_*.py、ue_store_*.py） ----------
     刪：西半圈四座 S 形鏡頭牆（w_*）、雕塑的金色緞帶、白綠產品盒、紙袋（上面）、花瓶細枝＋葉子、玻璃帷幕＋柱子＋外圈飾帶、舊弧牆、屋頂圓錐、平天窗
     切：天花板弧形板中間挖空（留兩邊 0.35 m 白邊）、屋頂 r 3.3～11.55 拿掉、舊帷幕的窗框窗台（m_white／m_dark／m_glow）
     加：models/store-ue/ 三個檔（UE 那邊 Python 產的，座標就是這裡的世界座標）：弧牆＋一條連續波浪長窗、波浪長櫃、玻璃屋頂＋微拱天井玻璃
         烘焙間接光在 UV1～3（storeexport.js 的換算：線性 = giB² × sb × π）→ 換回 giB／giS，不用重烘 */
  if (UE_SHOP && !GREY) {
    const allM = new Set(); g.traverse((o) => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m && allM.add(m)) })
    const lin = (c) => [c.r, c.g, c.b]
    const near = (a, b, e = 0.012) => a.every((v, i) => Math.abs(v - b[i]) < e)
    const findM = (rgb, rough, metal = 0, emi = null) => [...allM].find((m) => m.isMeshStandardMaterial && near(lin(m.color), rgb) && Math.abs(m.roughness - rough) < 0.03 && Math.abs(m.metalness - metal) < 0.03 && (!emi || near(lin(m.emissive), emi, 0.03)))
    const twig = (m) => m.isMeshStandardMaterial && m.color.getHex() === 0x5a4632 && m.roughness === 0.8
    const kill = []
    g.traverse((o) => {
      if (!o.isMesh || o.parent !== g && o.parent?.name === 'twoPassFront') return
      const n = o.name, m = o.material
      if (/^w_/.test(n) || /^(h_ribbon|h_ribcore|roof_cone|columns|ext_bands|m_wall|skylight)$/.test(n) || m === boxM || m === leafM || (m && !Array.isArray(m) && twig(m))) kill.push(o)
      else if (m === glassM && !n) { const s = new THREE.Box3().setFromObject(o).getSize(V(0, 0, 0)); if (s.x > 10) kill.push(o) }   // 玻璃帷幕（沒名字那片）
    })
    for (const o of kill) o.removeFromParent()
    // 切三角形：drop(重心, 法線, 三頂點離圓心最近/最遠) → true 就拿掉；屬性（含 giB／giS）照搬
    const cut = (o, drop) => {
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = geo.attributes.position, nT = p.count / 3, keep = []
      o.updateWorldMatrix(true, false)
      const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0), ce = V(0, 0, 0), nn = V(0, 0, 0), e = V(0, 0, 0)
      for (let t = 0; t < nT; t++) {
        a.fromBufferAttribute(p, 3 * t).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(p, 3 * t + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(p, 3 * t + 2).applyMatrix4(o.matrixWorld)
        ce.copy(a).add(b).add(c).divideScalar(3); nn.subVectors(b, a).cross(e.subVectors(c, a)).normalize()
        const ra = Math.hypot(a.x - CX, a.z), rb = Math.hypot(b.x - CX, b.z), rc = Math.hypot(c.x - CX, c.z)
        if (!drop(ce, nn, Math.min(ra, rb, rc), Math.max(ra, rb, rc))) keep.push(t)
      }
      const out = new THREE.BufferGeometry()
      for (const [k, at] of Object.entries(geo.attributes)) {
        const sz = at.itemSize, arr = new at.array.constructor(keep.length * 3 * sz)
        keep.forEach((t, i) => arr.set(at.array.subarray(t * 3 * sz, (t + 1) * 3 * sz), i * 3 * sz))
        out.setAttribute(k, new THREE.BufferAttribute(arr, sz, at.normalized))
      }
      o.geometry = out
    }
    const BANDS = [[4.25, 5.7], [5.95, 7.6], [7.85, 9.6], [9.85, 11.45]], EDGE = 0.35
    const deg = (q) => { const d = THREE.MathUtils.radToDeg(Math.atan2(q.z, q.x - CX)); return d < 0 ? d + 360 : d }
    const a0 = THREE.MathUtils.radToDeg(Math.acos(11.2 / 12)), a1 = THREE.MathUtils.radToDeg(Math.asin(9.5 / 12)), ARCS = [[a0, a1], [180 - a1, 360 - a0]]
    g.traverse((o) => {
      if (!o.isMesh) return
      if (o.name === 'ceil_rings') cut(o, (c, n, rmin, rmax) => Math.abs(n.y) > 0.5 && BANDS.some(([x0, x1]) => rmin > x0 + EDGE - 0.08 && rmax < x1 - EDGE + 0.08))
      else if (o.name === 'roof_layers') cut(o, (c) => { const r = Math.hypot(c.x - CX, c.z); return r > 3.3 && r < 11.55 })
      else if (/^m_(white|dark|glow)$/.test(o.name)) cut(o, (c) => { const d = deg(c); return Math.hypot(c.x - CX, c.z) > 11.74 && c.y < 5.75 && ARCS.some(([x0, x1]) => d >= x0 - 0.5 && d <= x1 + 0.5) })
    })
    // UE 材質編號 → 這裡同一個材質（顏色／粗糙度／金屬度對得上的那個）
    const roofGlassM = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.02, 0.025, 0.03), transparent: true, opacity: 0.08, roughness: 0.03, metalness: 0, side: THREE.DoubleSide, depthWrite: false })   // UE MI_RoofGlass：淺色玻璃晚上被店裡的光照成一片白
    const MM = {
      ring_wall: findM([0.88, 0.823, 0.738], 0.48), ring_seam: findM([0.521, 0.558, 0.584], 0.4, 0.55), ring_glass: glassM, ring_mullion: [...allM].find((m) => m.name === 'shell_white'),
      wave_body: findM([0.863, 0.791, 0.687], 0.42), wave_top: findM([0.922, 0.871, 0.791], 0.3), wave_led: findM([0, 0, 0], 1, 0, [1, 0.397, 0.068]), wave_glass: glassM, wave_seam: findM([0.521, 0.558, 0.584], 0.4, 0.55),
      roof_glass: roofGlassM, roof_steel: findM([0.521, 0.546, 0.571], 0.36, 0.9) ?? findM([0.521, 0.558, 0.584], 0.4, 0.55),
    }
    const gk = Math.PI * (GI.k ?? 1)
    const files = await Promise.all(['ring_wall', 'wave_counter', 'roof_glass', 'sun_shell'].map((f) => new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')).loadAsync(`models/store-ue/${f}.glb?v=${VER}`).catch((e) => (console.warn('store-ue', f, e), null))))   // Draco（Blender 重存，4.6→0.5 MB）
    for (const gl of files) {
      if (!gl) continue
      const list = []; gl.scene.traverse((o) => { if (o.isMesh) list.push(o) })
      for (const o of list) {
        if (o.material?.name === 'sun_shell') {   // UE BWStoreDoor 的 SunShell：店外一圈看不到的殼（r 12.3、0～6.3 m＋頂蓋 y 7.9、r 2.9～12.3）只投影子 → 太陽不會從玻璃屋頂、高窗直射進店（天井圓洞照舊）
          const sh = new THREE.Mesh(o.geometry, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); sh.name = 'ue_sun_shell'
          sh.castShadow = true; sh.receiveShadow = false; sh.userData.noGrid = true; sh.userData.probeHide = true; sh.frustumCulled = false; g.add(sh); continue
        }
        const m = MM[o.material?.name]
        if (!m) { console.warn('store-ue 沒對到材質', o.material?.name); continue }
        const geo = o.geometry, ms = new THREE.Mesh(geo, m); o.updateWorldMatrix(true, false); ms.applyMatrix4(o.matrixWorld)
        ms.name = 'ue_' + o.material.name; ms.castShadow = !m.transparent; ms.receiveShadow = true
        if (m.transparent) ms.renderOrder = 5
        if (m.userData.gi && GI.ok) {
          const n = geo.attributes.position.count, B = new Uint8Array(n * 3), S = new Uint8Array(n * 3), u1 = geo.attributes.uv1, u2 = geo.attributes.uv2, u3 = geo.attributes.uv3
          const q = (v, s) => Math.round(Math.sqrt(Math.min(1, Math.max(0, v) / (s * gk))) * 255)
          if (u1 && u2 && u3) for (let i = 0; i < n; i++) {
            B[i * 3] = q(u1.getX(i), GI.sb); B[i * 3 + 1] = q(u1.getY(i), GI.sb); B[i * 3 + 2] = q(u2.getX(i), GI.sb)
            S[i * 3] = q(u2.getY(i), GI.ss); S[i * 3 + 1] = q(u3.getX(i), GI.ss); S[i * 3 + 2] = q(u3.getY(i), GI.ss)
          }
          geo.setAttribute('giB', new THREE.BufferAttribute(B, 3, true)); geo.setAttribute('giS', new THREE.BufferAttribute(S, 3, true))
        }
        g.add(ms)
      }
    }
  }
  // 店裡一盞燈（晚上外面很暗，店裡還是亮的）＋層架那邊一盞
  const l1 = new THREE.PointLight(HYB ? 0xffdcab : 0xfff1e0, 26, 20, 1.6); l1.position.set(CX, H, 0); g.add(l1)
  const l2 = new THREE.PointLight(HYB ? 0xffdcab : 0xfff2e0, 6, 7, 1.6); l2.position.set(-82.6 + NDX, 3.0, HZ - 1.4 + NDZ); g.add(l2)
  scene.add(g)

  /* ---------- 12-07 家具碰撞格子：店裡每個模型照真的形狀投影到地上（5 cm 一格），玩家跟老闆都照它擋 ---------- */
  // 使用者「中間大桌子那邊很多空氣牆」「不能用 mesh 碰撞嗎，根據他是什麼圖形」：以前手擺圓形／方框，形狀對不上就變空氣牆
  // 算障礙：人身高度（0.12～1.8 m）內、看得到、不透明的模型。不算：地板貼皮、天花板、半透明花葉／全息面板（alphaTest）、門口（自動門另外擋）
  {
    const t0 = performance.now(), C = 0.05, Y0 = 0.12, Y1 = 1.8
    const gx0 = CX - R - 0.3, gz0 = -R - 0.3, gx1 = X0 - 0.3, NX = Math.ceil((gx1 - gx0) / C), NZ = Math.ceil((NWZ + 0.3 - gz0) / C)
    const top = new Float32Array(NX * NZ)
    const put = (x, z, y) => { const i = Math.floor((x - gx0) / C), j = Math.floor((z - gz0) / C); if (i < 0 || j < 0 || i >= NX || j >= NZ) return; const k = i + j * NX; if (y > top[k]) top[k] = y }
    const rect = (xa, xb, za, zb, y) => { for (let x = xa; x <= xb + C; x += C) for (let z = za; z <= zb + C; z += C) put(Math.min(x, xb), Math.min(z, zb), y) }
    const A = V(), B = V(), Cc = V(), bb = new THREE.Box3(), M = new THREE.Matrix4(), IM = new THREE.Matrix4()
    const edge = (p, q, h) => {   // 邊：只取落在人身高度內的那段（直立的面投影到地上只剩一條線，靠邊才描得到）
      let t0e = 0, t1e = 1; const dy = q.y - p.y
      if (Math.abs(dy) > 1e-6) { const ta = (Y0 - p.y) / dy, tb = (Y1 - p.y) / dy; t0e = Math.max(0, Math.min(ta, tb)); t1e = Math.min(1, Math.max(ta, tb)) } else if (p.y < Y0 || p.y > Y1) return
      if (t1e < t0e) return
      const L = Math.hypot(q.x - p.x, q.z - p.z) * (t1e - t0e), n = Math.max(1, Math.ceil(L / (C * 0.5)))
      for (let k = 0; k <= n; k++) { const t = t0e + (t1e - t0e) * k / n; put(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t, h) }
    }
    const tri = (a, b, c) => {
      const lo = Math.min(a.y, b.y, c.y), hi = Math.max(a.y, b.y, c.y); if (hi < Y0 || lo > Y1) return
      const h = Math.min(hi, Y1); edge(a, b, h); edge(b, c, h); edge(c, a, h)
      const d = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z); if (Math.abs(d) < 1e-4) return
      const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - gx0) / C)), i1 = Math.min(NX - 1, Math.floor((Math.max(a.x, b.x, c.x) - gx0) / C))
      const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - gz0) / C)), j1 = Math.min(NZ - 1, Math.floor((Math.max(a.z, b.z, c.z) - gz0) / C))
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const x = gx0 + (i + 0.5) * C, z = gz0 + (j + 0.5) * C
        const u = ((b.x - x) * (c.z - z) - (c.x - x) * (b.z - z)) / d, v = ((c.x - x) * (a.z - z) - (a.x - x) * (c.z - z)) / d
        if (u >= 0 && v >= 0 && u + v <= 1) { const k = i + j * NX; if (h > top[k]) top[k] = h }
      }
    }
    const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true }
    g.updateMatrixWorld(true); let nTri = 0, nBox = 0
    g.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.userData.noGrid || !shown(o)) return
      const m = Array.isArray(o.material) ? o.material[0] : o.material
      if (!m || m.alphaTest > 0 || m.transparent || m.visible === false) return
      const geo = o.geometry, pos = geo.attributes.position, idx = geo.index; if (!geo.boundingBox) geo.computeBoundingBox()
      const n = o.isInstancedMesh ? o.count : 1
      for (let s = 0; s < n; s++) {
        M.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(s, IM); M.multiply(IM) }
        bb.copy(geo.boundingBox).applyMatrix4(M)
        if (bb.max.y < Y0 || bb.min.y > Y1 || bb.max.x < gx0 || bb.min.x > gx1 || bb.max.z < gz0 || bb.min.z > NWZ) continue
        const nt = idx ? idx.count / 3 : pos.count / 3
        if (nt > 3000 && bb.max.x - bb.min.x < 0.6 && bb.max.z - bb.min.z < 0.6) { rect(bb.min.x, bb.max.x, bb.min.z, bb.max.z, Math.min(bb.max.y, Y1)); nBox++; continue }   // 面數很多的小東西（架上的鏡頭、相機）用底面框就好
        nTri += nt
        for (let t = 0; t < nt; t++) {
          const ia = idx ? idx.getX(t * 3) : t * 3, ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2
          A.fromBufferAttribute(pos, ia).applyMatrix4(M); B.fromBufferAttribute(pos, ib).applyMatrix4(M); Cc.fromBufferAttribute(pos, ic).applyMatrix4(M)
          tri(A, B, Cc)
        }
      }
    })
    // 玩家半徑外擴：每格記「PLAYER_R 內最高的家具」
    const topP = new Float32Array(NX * NZ), RR = Math.ceil(PLAYER_R / C), offs = []
    for (let di = -RR; di <= RR; di++) for (let dj = -RR; dj <= RR; dj++) if (Math.hypot(Math.max(0, Math.abs(di) - 0.5), Math.max(0, Math.abs(dj) - 0.5)) * C < PLAYER_R) offs.push(di, dj)
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const h = top[i + j * NX]; if (!h) continue
      for (let q = 0; q < offs.length; q += 2) { const ii = i + offs[q], jj = j + offs[q + 1]; if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) continue; const k = ii + jj * NX; if (h > topP[k]) topP[k] = h }
    }
    setStoreGrid({ x0: gx0, z0: gz0, C, NX, NZ, top, topP, nTri, nBox, ms: performance.now() - t0 })
    // 店裡手擺的碰撞交給格子（自動門、門口、店外的保留）
    for (let i = col0; i < colliders.length; i++) { const c = colliders[i]; if (!doorCol.includes(c) && c.x < gx1 && inStoreXZ(c.x, c.z)) c.sg = true }
    for (let i = sb0; i < storeBoxes.length; i++) { const b = storeBoxes[i]; if ((b.x0 + b.x1) / 2 < gx1 && inStoreXZ((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)) b.sg = true }
    console.log(`[store] 碰撞格子 ${NX}×${NZ}、三角形 ${nTri}、小物框 ${nBox}、${(performance.now() - t0).toFixed(0)} ms`)
  }
  const npcFree = (x, z, r = 0.22) => { for (let dx = -r; dx <= r + 1e-6; dx += 0.05) for (let dz = -r; dz <= r + 1e-6; dz += 0.05) if (dx * dx + dz * dz <= r * r && storeGridAt(x + dx, z + dz, 'top') > 0) return false; return true }

  /* ---------- 老闆（會走動的店員，shopkeeper.js） ---------- */
  const qx0 = cx0 + NDX, qx1 = cx1 + NDX, qz = cz + NDZ   // 櫃台搬到北邊以後的位置
  const counterZone = (x, z) => x < qx0 + 0.6 && x > qx1 - 0.6 && z > qz - 2.4 && z < qz
  const HOME = { x: OWNER.x + NDX, z: OWNER.z + NDZ }
  const keeper = createShopkeeper({
    gltf: await ownerP, parent: g, colliders, home: HOME, homeYaw: Math.PI,
    bounds: { x0: CX - R + 0.6, x1: X0 - 0.35, z0: -R + 0.6, z1: NWZ - 0.4 },
    inStore: (x, z) => inStoreXZ(x, z),
    walk: (x, z) => inStoreXZ(x, z, -0.6) && npcFree(x, z),   // 12-07 家具照碰撞格子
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
    for (const c of g.children) { if (c === keeper.model || c.userData.keepVis) continue; bb.setFromObject(c); if (bb.isEmpty()) continue; bb.getBoundingSphere(sp); if (sp.radius < 0.8) { detail.push(c); c.userData.noMerge = true } } }   // noMerge：batch.js 不合（照距離切換顯示）
  let detailOn = true
  const tick0 = tick
  function tickD(t, dt, cam, opt) {
    const on = Math.hypot(cam.position.x + 82, cam.position.z) < 40
    if (on !== detailOn) { detailOn = on; for (const c of detail) c.visible = on }
    return tick0(t, dt, cam, opt)
  }
  return { group: g, focus, tick: tickD, refresh, items, checkout: keeper.checkout, keeper, gearModel, probe: (r, h, dt, cam) => probeOut?.(r, h, dt, cam) }
}
