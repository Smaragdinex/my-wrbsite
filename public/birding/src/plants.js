// 寫實植物／岩石模型（models/plants/*.glb，由 tools/export-plants.py 產生）
// 每個 glb 裡一株一個節點，原點在根部中心、單位公尺；這裡負責載入並用 InstancedMesh 大量擺放
import * as THREE from 'three'
import { lodSetShadowGen } from './lod.js'
import { lodRegister, lodSetLowGen } from './lod.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { addWind } from './wind.js'

const FILES = [
  'tropical_pack', 'palm2', 'jungle_tree', 'bromeliads', 'anthurium', 'calathea_orbifolia', 'fern_02',
  'pachira_aquatica', 'rock_moss_set', 'rock_moss_set_02', 'boulder', 'rock_face', 'rock_face_02',
  'tree_stump_1k', 'dead_tree_trunk_1k', 'koi',
  'periwinkle_plant_1k', 'dandelion_1k', 'celandine_1k', 'flower_gazania_1k', 'weed_plant_02_1k', 'grass_medium_02_1k', 'turf',   // 2026-12-12 斑鳩、麻雀草坪的掃描花草（flora.js MEADOW）   // 2026-11-14 雀榕不用了（換圓樹冠闊葉樹，alpine.js），不再載 figtree.glb（2 MB）   // 2026-11-10 雀榕（tools/make-figtree.py）、山下湖的錦鯉（Tripo）   // 2026-11-10 巨木林的樹頭、倒木
]

// 版本號跟著 index.html 的 ?v= 走，上線後模型才不會用到快取的舊版
const VER = new URL(import.meta.url).searchParams.get('v') ?? ''

// 遠處用的低面數版本：載入時用 meshoptimizer 把每個零件簡化成約 1/4（共用頂點、只換索引，不多佔顯示記憶體）。
// 模型檔不動（蕨類的原始素材 tropical_pack 已經不在 models/raw，沒辦法回 Blender 重做）。
let simp = null
const LOW_RATIO = 0.25, LOW_ERR = 0.04, LOW_MIN_TRIS = 1200
const lowCache = new Map()
// opt：{ ratio, border }——2026-12-14 狗牙根草皮：鎖邊只減到 65%（草葉全是邊），改成不鎖邊、減到 12%（10 m 外 8 公分的草看不出差）
// 2026-12-15 一片片分開的葉片（山區針葉樹：一棵 3,500 面、雙面去背）meshoptimizer 減不動（每片都是邊）→ 以前沒有遠距離版本，再遠都畫全部，
// 紅杉林一個畫面 260 萬面都是它。改成：把連在一起的面算一片，四片留一片、留下的以自己的中心放大 1.9 倍補回份量（面數剩 1/4）。
// 2026-12-15 實測：螺旋步道只快約 4%（誤差範圍內），但山頂、遠處的針葉樹看得出變稀變胖 → 預設關，?cardlow=1 才開（留著給之後比較）
const CARDLOW = typeof location !== 'undefined' && /[?&]cardlow=1/.test(location.search)
function cardLow(geo, P, idx, keep = 4, grow = 1.9) {
  const attrs = Object.entries(geo.attributes)
  if (attrs.some(([, a]) => a.isInterleavedBufferAttribute)) return null
  const nv = P.length / 3, par = new Int32Array(nv); for (let i = 0; i < nv; i++) par[i] = i
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a] } return a }
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]), b = find(idx[i + 1]), c = find(idx[i + 2]); if (b !== a) par[b] = a; if (c !== a) par[c] = a }
  const comp = new Int32Array(nv).fill(-1); let nc = 0
  for (let i = 0; i < idx.length; i++) { const r = find(idx[i]); if (comp[r] < 0) comp[r] = nc++ }
  if (nc < 24) return null   // 不是葉片堆（整塊連在一起的東西）
  const cen = new Float64Array(nc * 3), cnt = new Int32Array(nc)
  for (let v = 0; v < nv; v++) { const c = comp[find(v)]; if (c < 0) continue; cen[c * 3] += P[v * 3]; cen[c * 3 + 1] += P[v * 3 + 1]; cen[c * 3 + 2] += P[v * 3 + 2]; cnt[c]++ }
  const map = new Int32Array(nv).fill(-1); let n2 = 0
  for (let v = 0; v < nv; v++) { const c = comp[find(v)]; if (c >= 0 && c % keep === 0) map[v] = n2++ }
  const out = new THREE.BufferGeometry()
  for (const [k, a] of attrs) {
    const sz = a.itemSize, arr = new a.array.constructor(n2 * sz)
    for (let v = 0; v < nv; v++) { const m = map[v]; if (m < 0) continue; for (let j = 0; j < sz; j++) arr[m * sz + j] = a.array[v * sz + j] }
    if (k === 'position') for (let v = 0; v < nv; v++) { const m = map[v]; if (m < 0) continue; const c = comp[find(v)]; for (let j = 0; j < 3; j++) { const o = cen[c * 3 + j] / cnt[c]; arr[m * 3 + j] = o + (P[v * 3 + j] - o) * grow } }
    out.setAttribute(k, new THREE.BufferAttribute(arr, sz, a.normalized))
  }
  const I = []
  for (let i = 0; i < idx.length; i += 3) { const a = map[idx[i]]; if (a >= 0) I.push(a, map[idx[i + 1]], map[idx[i + 2]]) }
  out.setIndex(I)
  if (!geo.boundingSphere) geo.computeBoundingSphere()
  out.boundingSphere = geo.boundingSphere.clone(); out.boundingSphere.radius *= 1.1; out.boundingBox = geo.boundingBox?.clone() ?? null
  return out
}
// 2026-12-16 FPS：石頭（一顆 2.7 萬面）、大蕨類（一株 4,320 面）上面那招減不動——同一個位置的點被法線、貼圖接縫拆成好幾份，每條邊都像破口 →
// 以前多遠都畫完整模型。這裡先照「位置＋貼圖座標」把點併回來（法線取平均）再減；不透明的不用鎖邊，去背的葉片先試鎖邊。
// 換上的距離由 lod.js 拉遠一點（userData.soft）。?weldlow=0 關掉（對照用）
const WELDLOW = !(typeof location !== 'undefined' && /[?&]weldlow=0/.test(location.search))
function weldLow(geo, P, idx) {
  const uv = geo.attributes.uv, nrm = geo.attributes.normal
  if (Object.values(geo.attributes).some((a) => a.isInterleavedBufferAttribute)) return null
  const nv = P.length / 3, map = new Uint32Array(nv), first = [], seen = new Map(), N = []
  if (!geo.boundingSphere) geo.computeBoundingSphere()
  const q = 2e4 / Math.max(1e-6, geo.boundingSphere.radius)
  for (let i = 0; i < nv; i++) {
    const k = Math.round(P[i * 3] * q) + ',' + Math.round(P[i * 3 + 1] * q) + ',' + Math.round(P[i * 3 + 2] * q) + (uv ? ',' + Math.round(uv.getX(i) * 4096) + ',' + Math.round(uv.getY(i) * 4096) : '')
    let j = seen.get(k); if (j === undefined) { j = first.length; seen.set(k, j); first.push(i); N.push(0, 0, 0) }
    map[i] = j; if (nrm) { N[j * 3] += nrm.getX(i); N[j * 3 + 1] += nrm.getY(i); N[j * 3 + 2] += nrm.getZ(i) }
  }
  const W = new Float32Array(first.length * 3); first.forEach((i, j) => { W[j * 3] = P[i * 3]; W[j * 3 + 1] = P[i * 3 + 1]; W[j * 3 + 2] = P[i * 3 + 2] })
  const I = []; for (let t = 0; t < idx.length; t += 3) { const a = map[idx[t]], b = map[idx[t + 1]], c = map[idx[t + 2]]; if (a !== b && b !== c && a !== c) I.push(a, b, c) }
  const src = new Uint32Array(I), big = idx.length / 3 > 10000, target = Math.floor(idx.length * (big ? 0.12 : 0.3) / 3) * 3
  let res = simp.simplify(src, W, 3, target, LOW_ERR, ['LockBorder'])[0]
  if (res.length > idx.length * 0.5) res = simp.simplify(src, W, 3, target, LOW_ERR, [])[0]
  if (res.length > idx.length * 0.7) return null
  // 只留用到的點
  const use = new Int32Array(first.length).fill(-1), keep = [], ix = new Uint32Array(res.length)
  for (let i = 0; i < res.length; i++) { let u = use[res[i]]; if (u < 0) { u = use[res[i]] = keep.length; keep.push(res[i]) } ix[i] = u }
  const out = new THREE.BufferGeometry()
  for (const [k, a] of Object.entries(geo.attributes)) {
    const sz = a.itemSize, arr = new a.array.constructor(keep.length * sz)
    keep.forEach((j, u) => { for (let e = 0; e < sz; e++) arr[u * sz + e] = a.array[first[j] * sz + e] })
    out.setAttribute(k, new THREE.BufferAttribute(arr, sz, a.normalized))
  }
  if (nrm) { const no = new Float32Array(keep.length * 3); keep.forEach((j, u) => { const l = Math.hypot(N[j * 3], N[j * 3 + 1], N[j * 3 + 2]); for (let e = 0; e < 3; e++) no[u * 3 + e] = l > 1e-4 ? N[j * 3 + e] / l : nrm.array[first[j] * 3 + e] * (nrm.normalized ? 1 / 127 : 1) }); out.setAttribute('normal', new THREE.BufferAttribute(no, 3)) }
  out.setIndex(new THREE.BufferAttribute(ix, 1)); out.userData.soft = true
  out.boundingSphere = geo.boundingSphere.clone(); out.boundingBox = geo.boundingBox?.clone() ?? null
  return out
}
export function lowGeo(geo, opt = null) {
  if (!opt && lowCache.has(geo)) return lowCache.get(geo)
  let out = null
  const pos = geo.attributes.position
  if (simp && geo.index && geo.index.count / 3 >= LOW_MIN_TRIS) {
    const P = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) { P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i) }
    const idx = new Uint32Array(geo.index.array)
    // LockBorder：葉子是一片片開放的面，邊緣鎖住，葉形（去背的輪廓）才不會被吃掉
    const [res] = simp.simplify(idx, P, 3, Math.floor(idx.length * (opt?.ratio ?? LOW_RATIO) / 3) * 3, opt?.err ?? LOW_ERR, opt?.border === false ? [] : ['LockBorder'])
    if (res.length < idx.length * 0.7) {
      out = new THREE.BufferGeometry()
      for (const [k, a] of Object.entries(geo.attributes)) out.setAttribute(k, a)
      out.setIndex(new THREE.BufferAttribute(res, 1))
      if (!geo.boundingSphere) geo.computeBoundingSphere()
      out.boundingSphere = geo.boundingSphere.clone(); out.boundingBox = geo.boundingBox?.clone() ?? null
    } else if (!opt && CARDLOW) out = cardLow(geo, P, idx)
    else if (!opt && WELDLOW) out = weldLow(geo, P, idx)
  }
  if (!opt) lowCache.set(geo, out)
  return out
}
// 給有索引的葉片堆幾何做更遠一級（alpine.js 的針葉樹）：留 1/keep 的葉片、各自放大 grow 倍
export function thinCards(geo, keep = 4, grow = 1.9) {
  if (!CARDLOW || !geo.index) return null
  const pos = geo.attributes.position, P = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) { P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i) }
  return cardLow(geo, P, geo.index.array, keep, grow)
}
lodSetLowGen(lowGeo)
// 2026-11-17 使用者「紅杉林、非洲區很卡」：量到走路每 24 m 陰影搬家重畫時，陰影要畫 960 萬個三角形（紅杉林），那一格卡 50～500 ms。
// 陰影專用的更粗版本：再減到 18%、不鎖邊（陰影貼圖一個貼素 7 公分，葉片輪廓的細節本來就畫不出來）
const shCache = new Map()
export function shadowGeo(geo, mat = null) {
  const opaque = !(mat?.alphaTest > 0) && !mat?.transparent
  if (shCache.has(geo)) return shCache.get(geo)
  if (!simp) return null   // 減面器還沒載好：先不快取，下次再試
  let out = null
  if (!geo.index) { try { geo = mergeVertices(geo) } catch { geo = null } }   // 沒有索引的（針葉卡、葉片）先合併頂點才能減面
  const src = arguments[0]
  if (!geo?.index) { shCache.set(src, null); return null }
  const pos = geo.attributes.position
  if (geo.index.count / 3 >= 200) {
    const P = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) { P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i) }
    const idx = new Uint32Array(geo.index.array)
    const tgt = Math.max(36, Math.floor(idx.length * 0.18 / 3) * 3)
    let [res] = simp.simplify(idx, P, 3, tgt, 0.12, [])
    // 掃描的石頭：UV 接縫把網格切成很多塊，減面收不起來 → 不透明的（opaque）照位置把頂點焊起來再減（影子用不到 UV）
    if (res.length > idx.length * 0.6 && opaque) {
      const key = new Map(), remap = new Uint32Array(pos.count)
      for (let i = 0; i < pos.count; i++) { const k = Math.round(P[i * 3] * 1e4) + ',' + Math.round(P[i * 3 + 1] * 1e4) + ',' + Math.round(P[i * 3 + 2] * 1e4); let j = key.get(k); if (j == null) { j = i; key.set(k, i) } remap[i] = j }
      const wi = idx.map((v) => remap[v])
      ;[res] = simp.simplify(wi, P, 3, tgt, 0.12, [])
      // 掃描石頭的網格不是封閉流形，一般減面卡在 65%：改用頂點分群（格子 = 包圍盒最長邊的 1/14，同一格的頂點併成一點、丟掉退化的三角形）
      if (res.length > idx.length * 0.6) {
        if (!geo.boundingBox) geo.computeBoundingBox()
        const bb = geo.boundingBox, cell = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) / 14
        const cm = new Map(), cr = new Uint32Array(pos.count)
        for (let i = 0; i < pos.count; i++) { const k = Math.floor((P[i * 3] - bb.min.x) / cell) + ',' + Math.floor((P[i * 3 + 1] - bb.min.y) / cell) + ',' + Math.floor((P[i * 3 + 2] - bb.min.z) / cell); let j = cm.get(k); if (j == null) { j = i; cm.set(k, i) } cr[i] = j }
        const out2 = [], seen = new Set()
        for (let t = 0; t < idx.length; t += 3) { const a2 = cr[idx[t]], b2 = cr[idx[t + 1]], c2 = cr[idx[t + 2]]; if (a2 === b2 || b2 === c2 || a2 === c2) continue; const k = [a2, b2, c2].sort((x, y) => x - y).join(','); if (seen.has(k)) continue; seen.add(k); out2.push(a2, b2, c2) }
        res = new Uint32Array(out2)
      }
    }
    if (res.length < idx.length * 0.6) {
      out = new THREE.BufferGeometry()
      for (const [k, a] of Object.entries(geo.attributes)) out.setAttribute(k, a)
      out.setIndex(new THREE.BufferAttribute(res, 1))
      if (!geo.boundingSphere) geo.computeBoundingSphere()
      out.boundingSphere = geo.boundingSphere.clone()
    }
  }
  shCache.set(src, out)
  return out
}
lodSetShadowGen(shadowGeo)   // lod.js 自動補低面數版本用（石頭、岩廊牆…不是 scatter 種的）

export async function loadPlants(onProgress) {
  simp = await import('https://cdn.jsdelivr.net/npm/meshoptimizer@0.22.0/meshopt_simplifier.module.js')
    .then(async (m) => { await m.MeshoptSimplifier.ready; return m.MeshoptSimplifier }).catch(() => null)   // 載不到就全部用原本的模型
  const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.174.0/examples/jsm/libs/draco/gltf/')
  const loader = new GLTFLoader().setDRACOLoader(draco)
  const lib = {}
  let done = 0
  await Promise.all(FILES.map(async (f) => {
    const g = await loader.loadAsync(`models/plants/${f}.glb?v=${VER}`)
    for (const o of [...g.scene.children]) lib[o.name] = o
    onProgress?.(++done / FILES.length)
  }))
  draco.dispose()
  return lib
}

// 一個節點拆成（幾何, 材質）清單；葉子材質改成 alphaTest＋雙面，才有正確的深度和影子
const partsCache = new Map()
export function parts(node) {
  if (partsCache.has(node)) return partsCache.get(node)
  const out = []
  node.updateMatrixWorld(true)
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert()
  node.traverse((o) => {
    if (!o.isMesh) return
    const geo = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld))
    const m = o.material
    if (m.map && (m.transparent || m.alphaTest > 0 || m.alphaMap)) {
      m.transparent = false
      m.alphaTest = 0.45
      m.depthWrite = true
      m.side = THREE.DoubleSide
      m.alphaToCoverage = false
    }
    m.envMapIntensity = 0.6
    out.push({ geo, mat: m })
  })
  partsCache.set(node, out)
  return out
}

// list: [{ p: Vector3, q: Quaternion, s: Vector3, c?: Color }]
// wind：樹梢（模型最高處）擺動幾公尺
const _m = new THREE.Matrix4()
export function scatter(scene, node, list, { wind = 0, cast = true, receive = true, low = null } = {}) {
  if (!node || !list.length) return []
  const meshes = [], lows = []
  const box = new THREE.Box3().setFromObject(node)
  const H = Math.max(0.2, box.max.y - box.min.y)
  for (const { geo, mat } of parts(node)) {
    let m = mat
    if (wind > 0) m = addWind(mat.clone(), wind / (H * H))
    const im = new THREE.InstancedMesh(geo, m, list.length)
    list.forEach((it, i) => {
      _m.compose(it.p, it.q, it.s)
      im.setMatrixAt(i, _m)
      if (it.c) im.setColorAt(i, it.c)
    })
    im.castShadow = cast
    im.receiveShadow = receive
    // 矮的植物（< 2.5 公尺）放 layer 1：水面倒影不畫（倒影裡看不出來，又是大部分的繪製次數）
    if (H < 2.5) im.layers.set(1)
    im.computeBoundingSphere()
    scene.add(im)
    meshes.push(im)
    // 遠處的低面數版本：同一份材質、同樣的擺放，一開始 0 株（lod.js 分配）
    const lg = lowGeo(geo, low)
    if (lg) {
      const lo = new THREE.InstancedMesh(lg, m, list.length)
      lo.instanceMatrix.array.set(im.instanceMatrix.array)
      if (im.instanceColor) lo.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(im.instanceColor.array), 3)
      lo.castShadow = cast; lo.receiveShadow = receive; lo.layers.mask = im.layers.mask
      lo.boundingSphere = im.boundingSphere.clone(); lo.count = 0
      scene.add(lo)
      lows.push(lo)
    } else lows.push(null)
  }
  // LOD（lod.js）：這種植物大概多高＝模型高 × 中位數縮放
  const ys = list.map((it) => it.s.y).sort((a, b) => a - b)
  lodRegister(meshes, H * ys[ys.length >> 1], lows)
  return meshes
}

export const nodeHeight = (node) => { const b = new THREE.Box3().setFromObject(node); return b.max.y - b.min.y }
