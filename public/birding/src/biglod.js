// 2026-12-14 網頁 Demo 要 iPad 也能輕鬆玩（使用者：「FPS 可以再提高…希望 iPad 也可以打開輕鬆」）
// 量到螺旋步道一格畫 2000 多萬個三角形：lod.js 只管 InstancedMesh（植物、石頭），一般的大網格（山頂岩壁一塊 14 萬面、山區地形、
// batch.js 合併出來的大塊）多遠都畫全部。這裡補一個「大網格距離 LOD」：
//   - 每 3 秒掃一次場景：不是 Instanced、沒骨架、4 萬面以上、在主鏡頭那層的網格 → 排隊
//   - 每 0.3 秒減面一個（meshoptimizer，鎖邊、目標 25%；跟原本共用頂點，只多一份索引）
//   - 每格照距離換：減面造成的誤差（世界單位）投到畫面上小於 0.75 像素才用低面數版本（看不出差別）；長焦拉近照倍率算
// ?biglod=0 關掉（對照用）
import * as THREE from 'three'

const OFF = typeof location !== 'undefined' && /[?&]biglod=0/.test(location.search)
let simp = null
// 主執行緒這份只當備援（背景執行緒開不起來時才用），等真的需要才載
const loadSimp = () => import('https://cdn.jsdelivr.net/npm/meshoptimizer@0.22.0/meshopt_simplifier.module.js')
  .then(async (m) => { await m.MeshoptSimplifier.ready; simp = m.MeshoptSimplifier }).catch(() => {})
let simpAsked = false

const MIN_TRIS = 15000, PX_MAX = 0.75   // 2026-12-21 4 萬 → 1.5 萬：網頁 Demo 走低面數（使用者：學校電腦很卡），中型網格也減
// 畫質等級越低，允許的誤差越大（settings.js 每一級給一個倍數；第 1 級 = 1 倍，跟以前一樣）
let qK = 1   // 畫質係數（12-22 修：原本叫 pxK，被 bigLodUpdate 裡同名的像素焦距蓋掉 → 近看也一律最低面數，店內雕塑變粗）
export const bigLodSetPx = (k) => { qK = k }
const seen = new WeakSet(), queue = [], items = []
export const bigLodStats = { items: 0, queued: 0, low: 0, savedK: 0, list: () => items.map((it) => [it.o.name || it.o.parent?.name, Math.round(it.tris / 1000), it.lv.map((l) => +l.errW.toFixed(3)), it.cur]) }
let scanT = 1e9, workT = 0
const _c = new THREE.Vector3()
// 12-14 鳥（Tripo 模型、有骨架）一隻 4 萬面、園區一百多隻，多遠都畫全部 → 也一起做：只換索引，骨架權重跟著頂點，動畫照常
const MIN_SKIN = 6000
const cache = new WeakMap()   // 同一個幾何（同一種鳥好幾隻）只減一次

// 2026-12-21 鏡頭外的鳥不畫：鳥（有骨架）以前一律不做視錐剔除（birds.js frustumCulled=false，因為骨架動畫會讓模型跑出原本的包圍球），
// 全園 80 多隻不管面向哪裡每格都畫、都算骨架。量過（四個時段各走 500 格）：骨頭離模型包圍球中心最遠 1.63 倍半徑（褐林鴞），
// → 給一顆 3.5 倍半徑＋0.3 的包圍球、交給 three 照每台鏡頭（主畫面、陰影、倒影）各自判斷。只管名字是 _rig 的鳥，不碰人物（Irene 的骨架離很遠）。?birdcull=0 關
const BIRDCULL = !(typeof location !== 'undefined' && /[?&]birdcull=0/.test(location.search))
function birdCull(o) {
  if (o.frustumCulled || o.userData.noBirdCull) return
  let p = o.parent, rig = false; for (let k = 0; p && k < 8; k++, p = p.parent) if (/_rig$/.test(p.name)) { rig = true; break }
  if (!rig) { o.userData.noBirdCull = true; return }
  const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere()
  o.boundingSphere = g.boundingSphere.clone(); o.boundingSphere.radius = g.boundingSphere.radius * 3.5 + 0.3 / Math.max(1e-3, o.matrixWorld.getMaxScaleOnAxis())
  o.frustumCulled = true
}
function scan(scene) {
  scene.traverse((o) => {
    if (BIRDCULL && o.isSkinnedMesh) birdCull(o)
    if (!o.isMesh || o.isInstancedMesh || seen.has(o) || !(o.layers.mask & 1)) return
    const g = o.geometry
    if (!g.index || g.morphAttributes?.position || g.isInstancedBufferGeometry || o.userData.noBigLod || g.groups?.length > 1) return
    if (g.attributes.aDepth) return   // 2026-12-17 水面不減面：減面只看形狀，平的水面會合併成又長又斜的三角形，每個頂點帶的水深就錯了 → 岸邊的水一條條不見、露出沙底（使用者：觀察屋旁的湖破圖）
    if (g.index.count / 3 < (o.isSkinnedMesh ? MIN_SKIN : MIN_TRIS)) return
    seen.add(o)
    if (cache.has(g)) addItem(o, g, cache.get(g)); else queue.push(o)
  })
}

// 2026-12-16 減面搬到背景執行緒：一隻鳥（4 萬面）減兩級要 90～270 ms，以前在主執行緒做——每走近一種新的鳥就頓一下
// （tools/memwalk/walkhitch.js＋CPU 紀錄量到的最長單一頓挫）。演算法、參數都一樣，結果相同；背景開不起來就退回原本的做法。?biglodworker=0 對照。
const SIMP_URL = 'https://cdn.jsdelivr.net/npm/meshoptimizer@0.22.0/meshopt_simplifier.module.js'
const WSRC = `import { MeshoptSimplifier as S } from '${SIMP_URL}'
const ready = S.ready
onmessage = async (e) => { const { id, P, idx } = e.data; try { await ready
  const scale = S.getScale(P, 3)
  const [a, ea] = S.simplify(idx, P, 3, Math.floor(idx.length * 0.25 / 3) * 3, 0.01, ['LockBorder'])
  const [b, eb] = S.simplify(idx, P, 3, Math.floor(idx.length * 0.06 / 3) * 3, 0.05, [])
  postMessage({ id, scale, a, ea, b, eb }, [a.buffer, b.buffer]) } catch (err) { postMessage({ id, fail: String(err) }) } }`
// 2026-12-21 一次開 2～3 個背景執行緒、做完一個馬上接下一個、大的先做：以前一個一個慢慢排（每個至少隔 0.15 秒），
// 進場後將近一分鐘才全部減完——這段時間一格要畫 1,950 萬個三角形（做完剩 880 萬），剛進遊戲反而最卡
const POOL = Math.max(1, Math.min(3, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency || 4) - 2))
const workers = []
let workerBad = typeof location !== 'undefined' && /[?&]biglodworker=0/.test(location.search), busyN = 0, jobId = 0
const jobs = new Map(), jobsGeo = new Map()
function getWorker() {
  if (workerBad) return null
  let w = workers.find((q) => !q.busy)
  if (w) return w
  if (workers.length >= POOL) return null
  try {
    const wk = new Worker(URL.createObjectURL(new Blob([WSRC], { type: 'text/javascript' })), { type: 'module' })
    w = { wk, busy: false }
    wk.onmessage = (e) => { const j = jobs.get(e.data.id); jobs.delete(e.data.id); w.busy = false; busyN--; if (!j) return; if (e.data.fail) { workerBad = true; queue.unshift(j.o, ...(jobsGeo.get(j.g) ?? [])); jobsGeo.delete(j.g); return } finish(j.o, j.g, j.n, e.data.scale, e.data.a, e.data.ea, e.data.b, e.data.eb) }
    wk.onerror = () => { workerBad = true; busyN = 0; for (const j of jobs.values()) queue.unshift(j.o, ...(jobsGeo.get(j.g) ?? [])); jobs.clear(); jobsGeo.clear(); workers.length = 0 }
    workers.push(w)
  } catch { workerBad = true; return null }
  return w
}
function lowGeo(g, res) {
  const lo = new THREE.BufferGeometry()
  for (const [k, a] of Object.entries(g.attributes)) lo.setAttribute(k, a)
  lo.setIndex(new THREE.BufferAttribute(res, 1))
  lo.boundingSphere = g.boundingSphere.clone(); if (g.boundingBox) lo.boundingBox = g.boundingBox.clone()
  return lo
}
// 兩級：25%（鎖邊）、6%（不鎖邊，只在很遠、很小的時候）
function finish(o, g, n, scale, a, ea, b, eb) {
  if (cache.has(g)) { if (o.parent) addItem(o, g, cache.get(g)); return }
  const lv = []
  if (a.length < n * 0.7) lv.push({ geo: lowGeo(g, a), errW: ea * scale })
  if (b.length < (lv.length ? a.length : n) * 0.6) lv.push({ geo: lowGeo(g, b), errW: Math.max(eb * scale, lv[0]?.errW ?? 0) })
  cache.set(g, lv)
  if (o.parent) addItem(o, g, lv)
  for (const o2 of jobsGeo.get(g) ?? []) if (o2.parent) addItem(o2, g, lv)
  jobsGeo.delete(g)
}
function build(o) {
  const g = o.geometry
  if (cache.has(g)) { addItem(o, g, cache.get(g)); return }
  const pos = g.attributes.position
  const P = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) { P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i) }
  if (!g.boundingSphere) g.computeBoundingSphere()
  const w = getWorker()
  if (w) {   // 背景做：頂點、索引各複製一份送過去（原本那份還要拿來畫）
    const idx = new Uint32Array(g.index.array), id = ++jobId
    jobs.set(id, { o, g, n: idx.length }); w.busy = true; busyN++
    w.wk.postMessage({ id, P, idx }, [P.buffer, idx.buffer]); return
  }
  if (!workerBad) { queue.unshift(o); return }   // 背景執行緒都在忙：放回去等
  if (!simp) { queue.unshift(o); if (!simpAsked) { simpAsked = true; loadSimp() } return }
  const idx = g.index.array instanceof Uint32Array ? g.index.array : new Uint32Array(g.index.array)
  const scale = simp.getScale(P, 3)
  const [a, ea] = simp.simplify(idx, P, 3, Math.floor(idx.length * 0.25 / 3) * 3, 0.01, ['LockBorder'])
  const [b, eb] = simp.simplify(idx, P, 3, Math.floor(idx.length * 0.06 / 3) * 3, 0.05, [])
  finish(o, g, idx.length, scale, a, ea, b, eb)
}
function addItem(o, g, lv) { if (lv.length) items.push({ o, hi: g, lv, tris: g.index.count / 3, cur: 0 }) }

// 每格呼叫：排隊減面＋照距離換
export function bigLodTick(scene, camera, dt, drawH) {
  if (OFF) return
  if ((scanT += dt) > 3) { scanT = 0; const n0 = queue.length; scan(scene); if (queue.length !== n0) queue.sort((a, b) => (b.geometry.index?.count ?? 0) - (a.geometry.index?.count ?? 0)) }
  if (workerBad) { if (queue.length && (workT += dt) > 0.15) { workT = 0; const o = queue.shift(); if (o.parent) build(o) } }   // 備援：主執行緒，一次一個
  else for (let n = 0; n < POOL && queue.length && busyN < POOL; n++) {
    const o = queue.shift()
    if (!o.parent) continue
    if (jobsGeo.has(o.geometry)) { jobsGeo.get(o.geometry).push(o); continue }   // 同一個幾何已經送去減了（同一種鳥好幾隻）：等它回來一起用
    const before = busyN; build(o); if (busyN > before) jobsGeo.set(o.geometry, [])
  }
  bigLodUpdate(camera, drawH)
}
export function bigLodUpdate(camera, drawH = 1080) {
  const pxK = (drawH / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const cp = camera.position
  let low = 0, saved = 0
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i], o = it.o
    if (!o.parent || o.userData.batched) {                 // 被拿掉、被合併（batch.js）了：還原、不再管
      if (it.cur) o.geometry = it.hi
      items.splice(i, 1); continue
    }
    if (o.geometry !== it.hi && !it.lv.some((l) => l.geo === o.geometry)) { items.splice(i, 1); continue }   // 別的程式換了幾何：不管
    const s = it.hi.boundingSphere, sc = o.matrixWorld.getMaxScaleOnAxis()
    _c.copy(s.center).applyMatrix4(o.matrixWorld)
    const d = Math.max(0.5, _c.distanceTo(cp) - s.radius * sc)  // 到包圍球表面（保守：最近可能的點）
    const k = sc * pxK / d
    let lvl = 0
    for (let j = 0; j < it.lv.length; j++) if (it.lv[j].errW * k < PX_MAX * qK) lvl = j + 1
    if (lvl !== it.cur) { it.cur = lvl; o.geometry = lvl ? it.lv[lvl - 1].geo : it.hi }
    if (lvl) { low++; saved += it.tris - it.lv[lvl - 1].geo.index.count / 3 }
  }
  bigLodStats.items = items.length; bigLodStats.queued = queue.length + busyN; bigLodStats.low = low; bigLodStats.savedK = Math.round(saved / 1000)
}
