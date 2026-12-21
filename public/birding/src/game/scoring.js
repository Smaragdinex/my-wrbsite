// 照片的客觀數據：按快門那一刻，畫面裡每隻鳥的種類、大小、有沒有被切到、被擋住多少、有沒有對到焦、在做什麼動作。
// 這些數字給評分（和之後的 LLM 評審）用。
import * as THREE from 'three'
import { t as tr } from '../i18n.js'
import { terrainHeight, inAlpine, alpineHeight } from '../layout.js'

// 每種鳥的基本價（越少見、越難拍越貴）
export const VALUE = {
  smerganser: 280, tuftedduck: 90, swiftlet: 260,   // 2026-12-22 天坑（跟 UE 版一樣）
  sparrow: 40, dove: 50, bulbul: 60, whiteeye: 80, babbler: 140, barbet: 120, treepie: 90, heron: 110,
  nightheron: 100, egret: 90, moorhen: 90, waterhen: 110, kingfisher: 220, mikado: 300, bluemagpie: 240, blackbulbul: 100,
  shoebill: 420, flamingo: 240, ajacana: 300, gallinule: 300, rspoonbill: 320, sarus: 360, skimmer: 380, redcrowned: 420, ruff: 300, lapwing: 300, grebe: 280, peregrine: 420, blackswift: 400, greatgreyowl: 440,
  spoonbill: 320, thrush: 150, pheasant: 280, oriole: 220,
  flamecrest: 260, yellowtit: 300, niltava: 200, rosefinch: 180, bushrobin: 140, laughingthrush: 120, yuhina: 90, sibia: 100, goshawk: 260, serpenteagle: 380, woodowl: 340,
  mandarin: 280, spotbill: 70, partridge: 300, nuthatch: 180, finchbill: 90, minivet: 160, pitta: 380, grassowl: 400, scopsowl: 220, mtscops: 320, jacana: 360, psnipe: 300, woodcock: 340, rnpheasant: 300, skylark: 160, cisticola: 200, nutcracker: 300, dipper: 260, forktail: 240, redstart: 200, harlequin: 320, avocet: 220, pratincole: 240, bwkite: 300, shrike: 140, burrowowl: 280, pelican: 360, cormorant: 160, smew: 420, fduck: 400, cegret: 450, secretarybird: 400, sbstork: 420, bccrane: 380, ahoopoe: 260, yhornbill: 240, wbwood: 320, shelduck: 380, pheron: 340, stilt: 180, harrier: 420,
  liocichla: 160, whitebrow: 220, bullfinch: 220, barwing: 120, islandthrush: 380, tit: 160, rustylt: 200, whitethroat: 220, hwamei: 200, styan: 160, scimitar: 150, fulvetta: 70, bamboo: 90, flowing: 130, bushwarbler: 240, cupwing: 260, shortwing: 360,
}
// 收購價：藝術是主觀的，相機行不是資源回收——60 分以下不收；60～70 給正常價的 10%、70～80 25%、80～90 50%、90～99 70%，
// 100 分才是正常價（基本價 × 3）；超過 100 分每多 1 分多給 5%。同一張拍到好幾隻同種的鳥再 ×1.2
export const MIN_SCORE = 60
const TIERS = [[100, 1], [90, 0.7], [80, 0.5], [70, 0.25], [60, 0.1]]
export function priceFor(id, score, same = 1) {
  if (!(score >= MIN_SCORE)) return 0
  const full = (VALUE[id] ?? 50) * 3 * (same > 1 ? 1.2 : 1)
  const k = score > 100 ? 1 + (score - 100) * 0.05 : TIERS.find(([s]) => score >= s)[1]
  return Math.max(5, Math.round(full * k / 5) * 5)
}
// 特別的瞬間（acts 的名字 → 加成倍數、說明）
const ACTION = {
  dive: [2.2, tr('入水的瞬間')], strike: [1.8, tr('出手捕食')], worm: [1.6, tr('叼著蚯蚓')], peck: [1.15, tr('低頭覓食')],
  takeoff: [2.0, tr('起飛的瞬間')], land: [1.8, tr('降落的瞬間')], fly: [1.7, tr('飛行中')], run: [1.25, tr('逃跑中')],
  beat: [2.0, tr('叼著魚往樹枝上摔')], gulp: [1.6, tr('正在吞魚')],
  grub: [1.7, tr('叼著幼蟲')], nestfeed: [2.2, tr('在樹洞口餵食')],
  bowing: [1.9, tr('求偶鞠躬')], displayflight: [2.3, tr('求偶展示飛行')],
  excavate: [2.0, tr('啄鑿樹洞')], feedchick: [2.3, tr('餵食幼鳥')], nestenter: [1.8, tr('鑽進樹洞')],   // 2026-11-17 五色鳥   // 2026-11-17 珠頸斑鳩：Courtship Bowing、Display Flight   // 2026-11-17 非洲戴勝抓蟲、南方黃嘴犀鳥樹洞餵食
  quarter: [1.95, tr('低空巡獵')], pounce: [2.2, tr('撲進草裡抓鼠')], capture: [2.4, tr('抓到老鼠')],   // 2026-11-18 草鴞（規格 +15%／+30%／+40%，以飛行 1.7 為底）
  headtilt: [1.2, tr('歪頭聽音定位')], groundpounce: [2.2, tr('從枝頭撲向地面')], mousecapture: [2.4, tr('抓到老鼠')],   // 2026-11-18 烏林鴞（歪頭以停棲 1.05 為底 +15%）
  songflight: [2.2, tr('鳴唱飛行')],
  tumbleflight: [2.0, tr('展示飛行')], tumbledive: [2.4, tr('翻滾俯衝')],   // 2026-11-19 小辮鴴
  footfeed: [2.0, tr('用腳抓水草吃')],
  tailflick: [1.6, tr('翹尾')],   // 2026-12-05 栗背林鴝
  crestalert: [1.5, tr('豎冠警戒')],   // 2026-12-05 白頭翁
  owlscan: [1.5, tr('轉頭掃視')],   // 2026-12-05 褐林鴞
  upend: [1.9, tr('倒立覓食')],
  conceal: [1.8, tr('擬態偽裝')],
  nightcall: [1.8, tr('夜間鳴叫')], listen: [1.3, tr('停下來聆聽')],   // 2026-11-20 黃嘴角鴞   // 2026-11-20 領角鴞   // 2026-11-20 花嘴鴨
  danceleap: [2.3, tr('跳起展翅')], danceflap: [2.1, tr('張翅拍動')], dancetoss: [1.6, tr('仰頭甩嘴')],   // 2026-11-19 黑冠鶴
  crow: [1.9, tr('挺身鳴叫')], wingwhirr: [2.2, tr('鳴叫後快速振翅')], erectwatch: [1.3, tr('昂首觀察')],   // 2026-11-18 環頸雉
  headdown: [2.0, tr('頭朝下爬下樹幹')], barkprobe: [1.9, tr('用嘴探樹皮裂縫')], barkcatch: [2.2, tr('從樹皮縫叼出小蟲')], climbup: [1.3, tr('沿樹幹往上攀')],   // 2026-11-18 茶腹鳾   // 2026-11-18 紫水雞
  sweep: [1.9, tr('左右掃嘴覓食')], fishcatch: [2.2, tr('掃到小魚')],   // 2026-11-18 黑面琵鷺   // 2026-11-18 小雲雀（Song Flight）
  show: [1.9, tr('求偶展示')],
  shake: [1.5, tr('抖動羽毛')], chip: [1.2, tr('短促叫聲')], poke: [1.6, tr('探進洞口餵食')], peek: [1.6, tr('從洞口探出頭')], enter: [1.5, tr('鑽進洞裡')],   // 2026-12-12 第二批：更多行為瞬間
  hover: [2.1, tr('定點懸停')], swoop: [2.0, tr('俯衝捕獵')],   // 2026-11-15 黑翅鳶   // 2026-11-11 鶴的舞、鸊鷉水草舞、紅鸛群舞、流蘇鷸求偶場
  call: [1.2, tr('正在鳴叫')], eat: [1.5, tr('正在吃果實')], preen: [1.15, tr('理毛')], hunt: [1.1, tr('盯著獵物')], walk: [1.0, ''], look: [1.05, tr('抬頭張望')],
}

const _box = new THREE.Box3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _c = new THREE.Vector3(), _s = new THREE.Vector3()
const ray = new THREE.Raycaster()

// 一隻鳥（一群的話是每一隻）
function members(b) { return b.built.birds ?? [b.built] }

// 2026-12-12 草擋住鳥：草葉是 GPU 畫的（flora.js bladeMesh＝InstancedBufferGeometry，位置在 shader 裡算），射線打不到。
// 每一塊草第一次被射線經過時，把草葉照 0.25 m 格子分好（每格：每片的頂端高度、根部高度、寬度），之後射線沿路查格子：
// 射線高度低於草葉頂端＝有機會被擋，擋多少＝這格草葉寬度加總 ÷ 格子寬（越往上草葉越細）。回傳「透過去」的比例 0～1。
const GC = 0.25, _grassGrid = new WeakMap()
// 先只算範圍（快）；格子等射線真的經過這塊草才分（fillGrass）
function grassGrid(m) {
  const g = m.geometry
  let G = _grassGrid.get(g)
  if (G && G.mw === m.matrixWorld.elements.join()) return G
  // 2026-12-15 低記憶體模式（iPad、手機，flora.js）草的資料送進顯示卡後就丟掉了：這裡讀不到 → 當作沒有草擋（以前直接出錯，按快門拍不到照片）
  if (!g.attributes.gA.array || !g.attributes.gB.array) { G = { empty: true, mw: m.matrixWorld.elements.join() }; _grassGrid.set(g, G); return G }
  const A = g.attributes.gA.array, B = g.attributes.gB.array, n = A.length / 4, e = m.matrixWorld.elements
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, hMax = -Infinity
  for (let i = 0; i < n; i++) {
    const h = Math.abs(B[i * 4 + 3]); if (h < 0.06) continue   // 草坪（3～10 公分）只蓋到鳥腳，不算
    const x = A[i * 4], y = A[i * 4 + 1], z = A[i * 4 + 2]
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; if (y + h > hMax) hMax = y + h
  }
  // 草塊大多直接放在場景（matrixWorld＝單位）；有位移的話範圍跟著平移（草不會旋轉）
  G = { m, cells: null, x0: x0 + e[12], x1: x1 + e[12], z0: z0 + e[14], z1: z1 + e[14], hMax: hMax + e[13], mw: e.join(), empty: x0 > x1 }
  _grassGrid.set(g, G)
  return G
}
function fillGrass(G) {
  const g = G.m.geometry, A = g.attributes.gA.array, B = g.attributes.gB.array, n = A.length / 4, p = new THREE.Vector3(), cells = new Map()
  for (let i = 0; i < n; i++) {
    const h = Math.abs(B[i * 4 + 3]); if (h < 0.06) continue
    p.set(A[i * 4], A[i * 4 + 1], A[i * 4 + 2]).applyMatrix4(G.m.matrixWorld)
    const k = Math.floor(p.x / GC) * 73856093 ^ Math.floor(p.z / GC) * 19349663
    let c = cells.get(k); if (!c) cells.set(k, c = [])
    c.push(p.y, p.y + h * 0.88, i)   // 根部、頂端（彎腰後大約 0.88 倍）、編號（LOD 變稀時只算前 instanceCount 片）
  }
  G.cells = cells
}
// 2026-12-12 葉片（alphaTest 貼圖：蕨類、芭蕉、樹葉卡）：射線打到的是整片四邊形，透空的地方其實看得過去。
// 打到後查貼圖在命中點的透明度，低於 alphaTest＝穿過去。貼圖縮到最多 256 px 存 alpha（每張只做一次）；讀不到的（壓縮貼圖）照舊算擋
const _alpha = new WeakMap()
function alphaMask(img) {
  if (img.__alpha) return img.__alpha   // 12-15 省記憶體模式：原圖上傳後已經丟掉，透明度事先存在替身上（world.js freeTexCPU）
  let a = _alpha.get(img)
  if (a !== undefined) return a
  a = null
  try {
    const k = Math.min(1, 256 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k))
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, w, h)
    const d = cx.getImageData(0, 0, w, h).data, A = new Uint8Array(w * h)
    for (let i = 0; i < A.length; i++) A[i] = d[i * 4 + 3]
    a = { w, h, A }
  } catch { a = null }
  _alpha.set(img, a)
  return a
}
const _uv = new THREE.Vector2()
function solidHit(h) {
  const m = h.object.material, mt = Array.isArray(m) ? m[h.face?.materialIndex ?? 0] : m
  if (!(mt?.alphaTest > 0) || !mt.map?.image || !h.uv) return true
  const M = alphaMask(mt.map.image); if (!M) return true
  _uv.copy(h.uv); mt.map.transformUv(_uv)
  const x = Math.min(M.w - 1, Math.max(0, Math.floor(_uv.x * M.w))), y = Math.min(M.h - 1, Math.max(0, Math.floor((mt.map.flipY ? 1 - _uv.y : _uv.y) * M.h)))   // 圖的第 0 列在上面；一般貼圖 flipY（v＝0 在下）、glTF 貼圖沒翻
  return M.A[y * M.w + x] / 255 >= mt.alphaTest
}

// 一條射線穿過草叢後剩多少（1＝完全沒擋）。grass：這張照片範圍內的草塊清單
function grassPass(grass, from, to) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, L = Math.hypot(dx, dy, dz)
  let T = 1
  for (const G of grass) {
    // 射線跟這塊草的範圍（xz 方框）沒交集就跳過
    if (Math.max(from.x, to.x) < G.x0 - GC || Math.min(from.x, to.x) > G.x1 + GC || Math.max(from.z, to.z) < G.z0 - GC || Math.min(from.z, to.z) > G.z1 + GC) continue
    if (Math.min(from.y, to.y) > G.hMax) continue
    if (!G.cells) fillGrass(G)
    const step = GC * 0.5, ns = Math.ceil(L / step), keep = G.m.geometry.instanceCount
    let last = null
    for (let s = 1; s < ns; s++) {
      const t = s / ns; if ((1 - t) * L < 0.12) break   // 鳥自己站的那一小塊不算（腳本來就在草裡）
      const x = from.x + dx * t, y = from.y + dy * t, z = from.z + dz * t
      if (y > G.hMax || x < G.x0 - GC || x > G.x1 + GC || z < G.z0 - GC || z > G.z1 + GC) continue
      const k = Math.floor(x / GC) * 73856093 ^ Math.floor(z / GC) * 19349663
      if (k === last) continue   // 同一格只算一次
      last = k
      const c = G.cells.get(k); if (!c) continue
      let w = 0
      for (let j = 0; j < c.length; j += 3) {
        if (c[j + 2] >= keep || y < c[j] || y > c[j + 1]) continue
        w += 0.022 * (1 - 0.65 * (y - c[j]) / (c[j + 1] - c[j]))   // 草葉平均寬 2.2 公分，往上漸細
      }
      if (w > 0) T *= 1 - Math.min(0.95, w * 0.64 / GC)   // 0.64＝草葉方向隨機時，平均擋到的寬度比例（2/π）
      if (T < 0.02) return 0
    }
  }
  return T
}

// ---------- 2026-12-12 攝影規則的原始量測（使用者：「攝影不是有九大規則跟藝術」）----------
// 遊戲裡這些都是確切的數字，不用 AI 看照片：眼睛（head 骨頭）在畫面哪裡、頭朝哪、太陽從哪來、鳥在不在陰影裡、
// 背景離多遠（散景）、四周有沒有近處的東西框住牠。這裡只存原始值（存進照片），換算成 0～1 的特徵在 features()。
const _hd = new WeakMap(), _e = new THREE.Vector3(), _g = new THREE.Vector3(), _t = new THREE.Vector3(), _sd = new THREE.Vector3()
function headOf(obj) {   // { head, tail }：rigged() 的骨頭名稱（head、tail，沒有尾巴就用 body）
  if (!_hd.has(obj)) { const B = {}; obj.traverse((o) => { if (o.isBone && !B[o.name]) B[o.name] = o }); _hd.set(obj, { head: B.head ?? null, tail: B.tail ?? B.body ?? null }) }
  return _hd.get(obj)
}
function artMeasure(obj, cam, c, size, { dist, focusDist, dofTol, x0, x1, y0, y1, blocked, occluders, sun, scene }) {
  const r = {}
  const { head: h, tail } = headOf(obj)
  // 眼睛：head 骨頭（頭骨底部，跟眼睛差幾公分，夠用）；沒有骨頭（少數飛行模型）就用框的上緣中間、不算朝向
  if (h) h.getWorldPosition(_e); else _e.set(c.x, c.y + size.y * 0.3, c.z)
  // 朝哪：尾巴骨 → 頭骨的水平方向（頭骨在頭骨底部，跟身體中心水平幾乎一樣，不能拿中心比）
  if (tail) { tail.getWorldPosition(_t); _g.set(_e.x - _t.x, 0, _e.z - _t.z) } else _g.set(0, 0, 0)
  const gl = _g.length()
  const hasDir = !!h && gl > size.length() * 0.05
  if (hasDir) _g.multiplyScalar(1 / gl)
  _t.copy(_e).project(cam); r.ex = _t.x; r.ey = _t.y
  if (hasDir) {   // 視線在畫面上的水平方向（-1 左、1 右）
    const p2 = _e.clone().addScaledVector(_g, Math.max(0.2, dist * 0.05)).project(cam)
    const dx = p2.x - _t.x, dy = p2.y - _t.y, L = Math.hypot(dx, dy) || 1; r.gx = dx / L
    const toCam = cam.position.clone().sub(_e); toCam.y = 0; toCam.normalize(); r.face = _g.dot(toCam)   // 1＝臉朝鏡頭、-1＝屁股朝鏡頭
  }
  const eyeD = cam.position.distanceTo(_e); r.eyeErr = Math.abs(eyeD - focusDist); r.dofTol = dofTol
  r.elev = THREE.MathUtils.radToDeg(Math.atan2(cam.position.y - _e.y, Math.hypot(cam.position.x - _e.x, cam.position.z - _e.z)))   // 正＝俯拍
  // 光：太陽（晚上是月亮）方向跟「鳥→鏡頭」的夾角：1 順光、0 側光、-1 逆光；在不在陰影裡（往太陽打一條 40 m 的線）
  if (sun && sun.intensity > 0.15) {
    _sd.subVectors(sun.position, sun.target.position).normalize()
    const toC = cam.position.clone().sub(_e).normalize(); r.sunDot = _sd.dot(toC); r.sunUp = _sd.y
    r.shade = _sd.y > 0.03 && blocked(_e.clone().addScaledVector(_sd, 0.25), _e.clone().addScaledVector(_sd, 40)) ? 1 : 0
  }
  // 背景：從鏡頭穿過眼睛繼續往後，第一個碰到的地形／模型有多遠（150 m 內沒碰到＝天空或很遠）
  {
    const dir = _e.clone().sub(cam.position).normalize(), start = eyeD + Math.max(0.6, size.length() * 0.6)
    let bg = null
    for (let d = start; d < eyeD + 150; d += Math.max(0.5, (d - eyeD) * 0.08)) {
      const x = cam.position.x + dir.x * d, y = cam.position.y + dir.y * d, z = cam.position.z + dir.z * d
      if (y < (inAlpine(x, z) ? alpineHeight(x, z) : terrainHeight(x, z))) { bg = d; break }
    }
    const o = cam.position.clone().addScaledVector(dir, start), far = (bg ?? eyeD + 150) - start, cand = []
    for (const q of occluders) {
      const px = q.c.x - o.x, py = q.c.y - o.y, pz = q.c.z - o.z, s2 = px * dir.x + py * dir.y + pz * dir.z
      if (s2 < -q.r || s2 > far + q.r) continue
      const ex = px - dir.x * s2, ey = py - dir.y * s2, ez = pz - dir.z * s2
      if (ex * ex + ey * ey + ez * ez <= q.r * q.r) cand.push(q.o)
    }
    if (cand.length) { ray.set(o, dir); ray.far = far; const hit = ray.intersectObjects(cand, false)[0]; if (hit) bg = start + hit.distance }
    r.bg = bg   // null＝乾淨（天空、遠方）
  }
  // 前景框景：鳥框外圍 8 個點（框放大 1.8 倍），從鏡頭打過去，鳥前面 15% 以內就碰到東西＝有近景框住
  {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, hw = (x1 - x0) * 0.9 + 0.04, hh = (y1 - y0) * 0.9 + 0.04, zc = c.clone().project(cam).z
    let n = 0, hit = 0
    for (const [a, b2] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
      const nx = mx + a * hw, ny = my + b2 * hh; if (Math.abs(nx) > 1 || Math.abs(ny) > 1) continue
      n++; const w = new THREE.Vector3(nx, ny, zc).unproject(cam)
      if (blocked(cam.position, cam.position.clone().lerp(w, 0.85))) hit++
    }
    r.frame = n ? hit / n : 0
  }
  // ---- 2026-12-12 第二批（docs/PHOTO_TECHNIQUES.txt）----
  // 切到哪裡：全身骨頭有幾成在畫面外（翅尖、尾巴、腳被切比切到背景嚴重）；頭在不在畫面裡
  {
    const B = bonesOf(obj); let out = 0
    for (const b of B) { b.getWorldPosition(_t).project(cam); if (Math.abs(_t.x) > 1 || Math.abs(_t.y) > 1) out++ }
    r.cut = B.length ? out / B.length : 0
    r.headIn = Math.abs(r.ex) <= 1 && Math.abs(r.ey) <= 1 ? 1 : 0
  }
  // 身體在畫面上斜多少（尾→頭的投影跟水平線的夾角，0～90 度）
  if (tail) {
    tail.getWorldPosition(_t); const a = _t.clone().project(cam), b2 = _e.clone().project(cam)
    const dx = (b2.x - a.x) * cam.aspect, dy = b2.y - a.y
    if (Math.hypot(dx, dy) > 0.01) r.axis = Math.abs(THREE.MathUtils.radToDeg(Math.atan2(Math.abs(dy), Math.abs(dx))))
  }
  // 倒影：鳥腳下 0.6 m 內是水面，而且倒影（對水面鏡射的眼睛）在畫面裡
  {
    const W = waterMeshes(scene)
    if (W.length) {
      ray.set(_t.set(c.x, c.y + size.y * 0.5, c.z), _v2.set(0, -1, 0)); ray.far = size.y + 0.8
      const hit = ray.intersectObjects(W, false).find((h) => h.face && h.face.normal.clone().transformDirection(h.object.matrixWorld).y > 0.9
        && (inAlpine(h.point.x, h.point.z) ? alpineHeight(h.point.x, h.point.z) : terrainHeight(h.point.x, h.point.z)) < h.point.y - 0.05)
      if (hit) {
        r.water = 1
        const m = new THREE.Vector3(_e.x, 2 * hit.point.y - _e.y, _e.z).project(cam)
        r.reflIn = Math.abs(m.x) <= 1 && Math.abs(m.y) <= 1 && m.z < 1 ? 1 : 0
      }
    }
  }
  // 鳥警戒（快被嚇飛）：flight.js 每格設 userData.alert
  r.alert = obj.userData?.alert ? 1 : 0
  return r
}
const _bones = new WeakMap()
function bonesOf(obj) { if (!_bones.has(obj)) { const a = []; obj.traverse((o) => { if (o.isBone) a.push(o) }); _bones.set(obj, a) } return _bones.get(obj) }
// 水面的模型：遊戲裡的水都沒取名字（量過），特徵是「透明材質、不是地形」；第一次用到時找一次，打到後再確認是平的、底下還有地面
let _water = null
function waterMeshes(scene) {
  if (_water || !scene) return _water ?? []
  _water = []
  scene.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.userData.terrain && o.material?.transparent) _water.push(o) })
  return _water
}

// cam：拍照用的鏡頭；focusDist：對焦距離；dofTol：景深容許的距離誤差（公尺）
export function measurePhoto(world, cam, { focusDist, dofTol }) {
  cam.updateMatrixWorld()
  // 擋住鳥的東西（2026-11-08 加速：以前每條射線都跟全場 2300 多個模型逐一比，一張照片要 4 秒、按快門卡一下）：
  // 1. 地形（地面、山區、圍牆外的草地）不打射線，改沿著射線取點比高度表
  // 2. 其他模型先算好世界座標的包圍球，每條射線只拿「球有碰到射線」的那幾個去精算
  const occluders = [], grass = []
  world.scene.traverse((o) => {
    // 草葉（GPU 畫的、放在 layer 1）：另外收，用 grassPass 算擋多少
    if (o.isMesh && o.geometry?.isInstancedBufferGeometry && o.geometry.attributes.gA && o.geometry.instanceCount > 0) {
      for (let p = o; p; p = p.parent) if (!p.visible) return
      const G = grassGrid(o); if (!G.empty) grass.push(G)
      return
    }
    if (!(o.isMesh || o.isInstancedMesh) || o.isSkinnedMesh || o.userData.terrain || o.material?.transparent || !o.layers.test(ray.layers)) return
    for (let p = o; p; p = p.parent) if (!p.visible) return
    const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere()
    // 一群植物（InstancedMesh）：用 LOD 登記時存的「包住全部植株」的球。不要在這裡重算 o.boundingSphere——
    // 重算時只算得到目前畫面裡的那幾株（畫面外沒有就變成空球），three.js 之後用它整組剔除，路燈、樹叢會整組不見（2026-11-08 的 bug）
    if (o.isInstancedMesh && !o.boundingSphere) o.computeBoundingSphere()
    const sph = (o.isInstancedMesh ? (o.userData.fullSphere ?? o.boundingSphere) : g.boundingSphere).clone().applyMatrix4(o.matrixWorld)
    if (Number.isFinite(sph.radius)) occluders.push({ o, c: sph.center, r: sph.radius })
  })
  const _cand = []
  const blocked = (from, to) => {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, L = Math.hypot(dx, dy, dz)
    // 地形：每 0.5 公尺取一點（頭尾各留 0.3 公尺，鳥腳邊的地面不算擋）
    const n = Math.max(2, Math.ceil(L / 0.5))
    for (let i = 1; i < n; i++) {
      const t = i / n; if (t * L < 0.3 || (1 - t) * L < 0.3) continue
      const x = from.x + dx * t, z = from.z + dz * t, y = from.y + dy * t
      if (y < (inAlpine(x, z) ? alpineHeight(x, z) : terrainHeight(x, z)) - 0.02) return true
    }
    // 模型：球心到射線的距離小於半徑才算候選
    const ux = dx / L, uy = dy / L, uz = dz / L
    _cand.length = 0
    for (const q of occluders) {
      const px = q.c.x - from.x, py = q.c.y - from.y, pz = q.c.z - from.z, s = px * ux + py * uy + pz * uz
      if (s < -q.r || s > L + q.r) continue
      const ex = px - ux * s, ey = py - uy * s, ez = pz - uz * s
      if (ex * ex + ey * ey + ez * ez <= q.r * q.r) _cand.push(q.o)
    }
    if (!_cand.length) return false
    ray.set(from, _v2.set(ux, uy, uz)); ray.far = L - 0.05
    return ray.intersectObjects(_cand, false).some(solidHit)
  }
  const found = [], later = []
  for (const b of world.birds) {
    if (b.absent || b.pending) continue   // pending：模型還在串流載入，畫面上沒有牠
    const d0 = b.target.distanceTo(cam.position)
    if (d0 > 600) continue   // 2026-12-17 原本 160：鳥不管多遠都有畫出來，長鏡頭拍得到就要算
    for (const m of members(b)) {
      // 遊戲裡鳥會飛走：飛行中量飛行模型、飛遠躲起來的不算（world.shotOf 由 flight.js 提供）
      const sh = world.shotOf ? world.shotOf(m) : { obj: m.obj, act: m.acts?.name ?? '' }
      if (!sh) continue
      _box.setFromObject(sh.obj, false)
      if (_box.isEmpty()) continue
      _box.getCenter(_c); _box.getSize(_s)
      // 投影到畫面：8 個角 → 畫面上的框
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9, behind = false
      for (let i = 0; i < 8; i++) {
        _v.set(i & 1 ? _box.max.x : _box.min.x, i & 2 ? _box.max.y : _box.min.y, i & 4 ? _box.max.z : _box.min.z).project(cam)
        if (_v.z > 1) behind = true
        x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y)
      }
      if (behind || !Number.isFinite(x0 + x1 + y0 + y1) || x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) continue
      const area = (x1 - x0) * (y1 - y0) / 4                        // 佔畫面的比例
      const inside = (Math.min(x1, 1) - Math.max(x0, -1)) * (Math.min(y1, 1) - Math.max(y0, -1)) / ((x1 - x0) * (y1 - y0))
      // 被擋住：從鏡頭打 9 條射線到鳥身上（中心＋往內縮的 8 個角）
      let seen = 0
      const dist = cam.position.distanceTo(_c)
      // 2026-12-17 使用者「只要相片有這隻鳥就算入圖鑑，不管多小」：再小也打射線看有沒有被擋住
      const tiny = area < TINY, few = area < 0.002   // 很小的鳥：只打 3 條射線（中心＋兩個角），都被擋住再多試 2 條，快門才不會變慢
      const pt = (i) => (i === 8 ? _v.copy(_c) : _v.set(i & 1 ? 0.3 : -0.3, i & 2 ? 0.3 : -0.3, i & 4 ? 0.3 : -0.3).multiply(_s).add(_c))
      let visible = 0, pts = null
      if (tiny) { if (inside < COLLECT.inside || Math.max((x1 - x0) * cam.aspect, y1 - y0) / 2 < COLLECT.tall) continue; pts = [8, 0, 7].map((i) => pt(i).clone()) }   // 極小的：先記下位置，快門按完再慢慢查（checkTiny）
      else {
        let shots = 0
        for (const i of few ? [8, 0, 7, 2, 5] : [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
          if (few && shots >= 3 && seen > 0) break
          shots++; pt(i)
          if (!blocked(cam.position, _v)) seen += grassPass(grass, cam.position, _v)
        }
        visible = seen / shots
        if (visible === 0) continue
      }
      const focusErr = Math.abs(dist - focusDist)
      const sharp = 1 - THREE.MathUtils.smoothstep(focusErr, dofTol, dofTol * 3)
      let act = sh.act === 'worm' && b.def.id === 'ahoopoe' ? 'grub' : sh.act   // 戴勝用 worm 那一套動作，抓的是幼蟲
      if (b.def.id === 'dove' && act === 'show') act = sh.obj?.userData.bow ? 'bowing' : 'look'
      if (b.def.id === 'bccrane' && act === 'show') { const dt = sh.obj?.userData.danceTag; act = dt === 'bow' ? 'bowing' : dt === 'leap' ? 'danceleap' : dt === 'flap' ? 'danceflap' : dt === 'toss' ? 'dancetoss' : 'look' }   // 2026-11-19 黑冠鶴跳舞
      if (b.def.id === 'mtscops' && sh.obj?.userData.callTag) act = sh.obj.userData.callTag   // 2026-11-20 黃嘴角鴞夜鳴
      if (b.def.id === 'scopsowl' && sh.obj?.userData.concealTag) act = 'conceal'   // 2026-11-20 領角鴞拉長偽裝
      if (b.def.id === 'bushrobin' && sh.obj?.userData.flickTag) act = 'tailflick'   // 2026-12-05 栗背林鴝翹尾
      if (b.def.id === 'bulbul' && sh.obj?.userData.crestTag) act = 'crestalert'   // 2026-12-05 白頭翁豎冠警戒
      if (b.def.id === 'woodowl' && sh.obj?.userData.scanTag) act = 'owlscan'   // 2026-12-05 褐林鴞轉頭掃視
      if (b.def.id === 'spotbill' && sh.obj?.userData.upendTag) act = 'upend'   // 2026-11-20 花嘴鴨倒立覓食
      if (b.def.id === 'rnpheasant' && act === 'show') act = sh.obj?.userData.pheasTag ?? 'look'   // 2026-11-18 環頸雉：鳴叫／振翅／昂首   // 斑鳩求偶：正在鞠躬的雄鳥才算；雌鳥只是在看
      const f = { id: b.def.id, name: b.def.name, dist, area, inside, visible, sharp, act, tall: Math.max((x1 - x0) * cam.aspect, y1 - y0) / 2, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, box: [x0, y0, x1, y1] }
      if (area >= 0.004) Object.assign(f, artMeasure(sh.obj, cam, _c, _s, { dist, focusDist, dofTol, x0, x1, y0, y1, blocked, occluders, sun: world.sun, scene: world.scene }))
      if (!tiny && m.obj?.userData?.alert) f.alert = 1
      f.cloud = world.weather?.cloud ?? 0   // 0 晴 ～ 1 暴雨（陰天柔光）
      Object.defineProperty(f, 'obj', { value: sh.obj, enumerable: false })   // 相機算動態模糊用；不可列舉，存檔時不會被存進去
      if (pts) later.push({ f, pts }); else found.push(f)
    }
  }
  // 極小的鳥有沒有被擋住：公園裡可能一次幾十隻，全部當場查會卡快門（量過最慢 2 秒）→ 沖洗照片時分批查，每批約 5 毫秒。
  // 樹、地形不會動，鳥的位置按快門時就記下來了，晚一點查結果一樣。每種鳥查到一隻看得到就好
  const eye = cam.position.clone()
  const checkTiny = async (pause) => {
    const known = new Set(found.filter((f) => f.visible >= COLLECT.visible && f.inside >= COLLECT.inside).map((f) => f.id)), out = []
    let t0 = performance.now()
    for (const { f, pts } of later.sort((a, b) => b.f.area - a.f.area)) {
      if (known.has(f.id)) continue
      for (const p of pts) {
        if (performance.now() - t0 > 5) { await pause(); t0 = performance.now() }
        const v = blocked(eye, p) ? 0 : grassPass(grass, eye, p)
        if (v >= COLLECT.visible) { f.visible = v; known.add(f.id); out.push(f); break }
      }
    }
    return out
  }
  Object.defineProperty(found, 'later', { value: later.map((x) => x.f), enumerable: false }); Object.defineProperty(found, 'checkTiny', { value: checkTiny, enumerable: false })
  return found
}

// ---------- 2026-12-12 攝影規則特徵（0～1，越大越符合一般的好照片）----------
// 每個特徵一個數字 → 評分＝特徵 × 權重（W）。之後用玩家「A、B 哪張好」的選擇做成對邏輯迴歸學 W（tools/abjudge）；
// 老闆每天的口味＝某個特徵的權重往上加（甚至反過來，例如今天偏愛糊的）。
const ss = THREE.MathUtils.smoothstep
const AIR = new Set(['fly', 'takeoff', 'land', 'hover', 'swoop', 'dive', 'displayflight', 'tumbleflight', 'tumbledive', 'show'])
export function features(f) {
  const u = ((f.ex ?? f.cx ?? 0) + 1) / 2, v = ((f.ey ?? f.cy ?? 0) + 1) / 2
  const dT = Math.min(...[[1 / 3, 1 / 3], [2 / 3, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 2 / 3]].map(([a, b]) => Math.hypot(u - a, v - b)))
  const dC = Math.hypot(u - 0.5, v - 0.5)
  // 視線前方留白：頭朝右就看右邊還剩多少畫面；正對或背對鏡頭（左右分量小）＝中性
  const lead = f.gx == null || Math.abs(f.gx) < 0.3 || Math.abs(f.face ?? 0) > 0.75 ? 0.6 : ss(f.gx > 0 ? 1 - u : u, 0.3, 0.62)
  const face = f.face == null ? 0.6 : ss(f.face, -0.65, 0.25)
  const level = AIR.has(f.act) || f.elev == null ? 0.75 : 1 - ss(Math.abs(f.elev), 8, 40)
  const lit = f.sunDot == null ? 0.6 : f.shade ? 0.45 : 0.55 + 0.45 * ss(f.sunDot, -0.5, 0.2)
  const back = f.sunDot == null || f.shade ? 0 : ss(-f.sunDot, 0.3, 0.8)
  // 背景：離鳥越遠、越糊越乾淨（跟景深比）；150 m 內什麼都沒有＝天空／遠景
  const bg = f.bg === undefined ? 0.5 : f.bg === null ? 1 : ss((f.bg - f.dist) / Math.max(0.05, f.dofTol ?? 0.3), 1, 8)
  const fr = f.frame ?? 0, frame = ss(fr, 0, 0.25) * (1 - ss(fr, 0.6, 0.95))
  const eye = f.eyeSharp ?? f.focusSharp ?? f.sharp ?? 0
  const blur = Math.max(ss(f.motion ?? 0, 2, 10), ss(f.shake ?? 0, 2, 10), 1 - (f.focusSharp ?? f.sharp ?? 1))
  const area = f.area ?? 0
  // ---- 第二批（docs/PHOTO_TECHNIQUES.txt）----
  const sd = f.sunDot, up = f.sunUp, lit2 = sd != null && !f.shade, over = f.over ?? 0
  const topGap = f.box ? (1 - f.box[3]) / 2 : 0.1
  const headroom = f.box && f.box[3] > 1 ? 0 : ss(topGap, 0.015, 0.08)
  const cutpart = f.headIn === 0 ? 0 : 1 - ss(f.cut ?? 0, 0.02, 0.25)
  // 斜線構圖只算飛行中（站著的鳥脖子本來就讓尾→頭斜 40 度，不算）
  const diag = f.axis == null || !AIR.has(f.act) ? 0 : ss(f.axis, 12, 25) * (1 - ss(f.axis, 60, 80))
  const threeq = f.face == null ? 0.5 : 1 - ss(Math.abs(f.face - 0.55), 0.15, 0.5)
  const side = lit2 ? (1 - ss(Math.abs(sd), 0.12, 0.35)) * (1 - ss(up ?? 0, 0.6, 0.85)) : 0   // 太陽在頭頂時不算側光
  const silhouette = lit2 ? ss(-sd, 0.6, 0.9) * (f.bg === null ? 1 : 0.4) * (1 - ss(up ?? 0, 0.35, 0.6)) : 0
  const rim = lit2 ? ss(-sd, 0.2, 0.55) * (1 - ss(-sd, 0.85, 0.97)) * (1 - ss(up ?? 0, 0.4, 0.7)) : 0
  const catchl = lit2 && f.face != null ? ss(sd, 0, 0.4) * ss(f.face, -0.2, 0.3) * (1 - ss(up ?? 0, 0.6, 0.85)) : 0
  // 遊戲的太陽：7:20 高度 0.34、10 點 0.83、正午 0.94（量過）→ 0.45 以下算黃金時段
  const golden = up == null ? 0 : ss(up, 0, 0.04) * (1 - ss(up, 0.42, 0.58)) * (1 - ss(f.cloud ?? 0, 0.3, 0.6))
  const harsh = lit2 && up != null ? ss(up, 0.86, 0.95) * (1 - ss(f.cloud ?? 0, 0.3, 0.6)) : 0
  const soft = ss(f.cloud ?? 0, 0.3, 0.6) * (1 - ss(f.cloud ?? 0, 0.8, 1))
  // 白鳥：過曝，或大太陽正頂光直射（不是陰天、不在陰影）白羽毛會爆掉
  const tone = WHITE.has(f.id) ? 1 - Math.max(ss(over, 0.2, 1), lit2 ? 0.5 * ss(up ?? 0, 0.75, 0.9) * (1 - ss(f.cloud ?? 0, 0.3, 0.6)) : 0)
    : DARK.has(f.id) ? 1 - Math.max(ss(-over, 0.2, 1), f.shade || (f.cloud ?? 0) > 0.6 ? 0.35 : 0) : 1
  const pan = ss(f.bgStreak ?? 0, 4, 15) * (1 - ss(f.motion ?? 0, 1.5, 5))
  const refl = f.water && f.reflIn ? 1 - ss(f.elev ?? 90, 6, 18) : 0
  const sky = f.bg === null && f.elev != null && f.elev < -4 ? ss(-f.elev, 4, 15) : 0
  return {
    thirds: 1 - ss(dT, 0.05, 0.3), center: 1 - ss(dC, 0.04, 0.25), lead, face, level, light: lit, backlit: back, bg, frame, eye, blur,
    space: ss(area, 0.003, 0.008) * (1 - ss(area, 0.025, 0.07)), closeup: ss(area, 0.18, 0.4),
    headroom, cutpart, diag, threeq, side, silhouette, rim, catch: catchl, golden, harsh, soft, tone, pan, refl, sky, calm: f.alert ? 0 : 1,
  }
}
// 白色、黑色的鳥：曝光容易爆掉／糊成一團黑
const WHITE = new Set(['egret', 'cegret', 'spoonbill', 'pelican', 'redcrowned', 'smew', 'avocet'])
const DARK = new Set(['cormorant', 'blackbulbul', 'blackswift', 'swiftlet', 'moorhen', 'waterhen', 'dipper'])
// 構圖／光線／背景的權重（加起來 1）；目前手調，之後由 A/B 資料學
export const W = { thirds: 0.2, lead: 0.18, face: 0.16, level: 0.12, light: 0.16, bg: 0.12, frame: 0.06 }
// 加分項（大部分照片是 0，拍到才加）＋扣分項（大部分照片是 1，做錯才扣）：一起算進 artScore
export const BONUS = { threeq: 0.06, catch: 0.06, golden: 0.06, side: 0.03, rim: 0.04, silhouette: 0.03, soft: 0.03, diag: 0.04, pan: 0.1, refl: 0.08, sky: 0.05 }
export const PENALTY = { headroom: 0.06, cutpart: 0.18, tone: 0.12, harsh: -0.06, calm: 0.06 }   // harsh 是反的：有頂光就扣
export const artScore = (F, w = W, b = BONUS, p = PENALTY) => {
  let r = Object.entries(w).reduce((a, [k, x]) => a + x * (F[k] ?? 0), 0)
  for (const [k, x] of Object.entries(b)) r += x * (F[k] ?? 0)
  for (const [k, x] of Object.entries(p)) r -= x > 0 ? x * (1 - (F[k] ?? 1)) : -x * (F[k] ?? 0)
  return r
}

// 老闆每天的口味（委託的天數決定，每天換一個）：中意的照片賣價加成、評語會講到；「糊的」那天連 60 分以下的糊照片都收
export const TASTES = [
  { id: 'classic', name: '眼睛要清楚', say: '我今天就看一件事：眼睛要清楚。', key: 'eye', k: 0.35 },
  { id: 'backlit', name: '逆光剪影', say: '今天想收逆光的，有光邊、剪影那種。', key: 'backlit', k: 0.6 },
  { id: 'space', name: '大留白', say: '鳥小小的、旁邊很空的照片，今天我特別想要。', key: 'space', k: 0.6 },
  { id: 'closeup', name: '大特寫', say: '今天要特寫！塞滿畫面、羽毛一根一根看得到的。', key: 'closeup', k: 0.5 },
  { id: 'blur', name: '有感覺的糊', say: '今天不要太清楚的——拖出殘影、糊得有感覺的，我出好價錢。', key: 'blur', k: 0.8, lowOk: true },
  { id: 'center', name: '置中對稱', say: '今天想要鳥擺正中間、四平八穩的。', key: 'center', k: 0.45 },
  { id: 'bokeh', name: '背景乾淨', say: '背景越糊越乾淨越好，今天只看這個。', key: 'bg', k: 0.45 },
  { id: 'frame', name: '前景框景', say: '從樹葉縫裡偷看的那種，前面有東西框著的，今天加價。', key: 'frame', k: 0.6 },
  { id: 'level', name: '跟牠平視', say: '趴低一點跟鳥一樣高拍的，今天我收貴一點。', key: 'level', k: 0.4 },
  { id: 'golden', name: '黃金時段', say: '今天要清晨、傍晚那種暖暖的光，中午拍的不要。', key: 'golden', k: 0.6 },
  { id: 'pan', name: '追焦', say: '今天想看追焦：鳥清楚、背景拉成一條一條的。', key: 'pan', k: 0.8 },
  { id: 'refl', name: '水面倒影', say: '水上的鳥連倒影一起拍下來，今天加價。', key: 'refl', k: 0.6 },
  { id: 'catch', name: '眼神光', say: '眼睛裡要有一點亮光，鳥才活起來——今天只收這種。', key: 'catch', k: 0.5 },
  { id: 'silhouette', name: '剪影', say: '今天想要黑黑的剪影，背後是亮的天空。', key: 'silhouette', k: 0.7 },
]
export const tasteFor = (day = 1) => TASTES[(((day - 1) * 5) % TASTES.length + TASTES.length) % TASTES.length]
// 照片在今天老闆眼中的分數、價錢；hit 0～1＝多對他胃口
export function tasteAdjust(p, taste) {
  const s = p?.subject; if (!s || !taste) return { score: p?.score ?? 0, price: p?.price ?? 0, hit: 0 }
  const F = features(s), hit = taste.key === 'eye' ? F.eye * (F.face > 0.4 ? 1 : 0.5) : F[taste.key] ?? 0
  let score = p.score
  if (taste.lowOk && hit > 0.35 && s.area > 0.006) score = Math.max(score, Math.round(55 + 40 * hit))   // 糊的那天：糊照片也收
  score = Math.round(score * (1 + taste.k * hit * 0.4))
  const same = p.same ?? 1
  const price = score >= MIN_SCORE ? Math.max(p.price, priceFor(s.id, score, same)) : 0
  return { score, price, hit }
}

// 2026-12-17 使用者：「只要相片有這隻鳥就算入圖鑑，不管多小」→ 收進圖鑑跟分數分開：
// 大小、遠近、清不清楚都不看；只要鳥有露出來（不是整隻被擋住、不是只有框的邊角碰到畫面、照片不是全黑全白）。
// 一張照片裡有幾種鳥就記幾種（result.ids）。分數、價錢、委託的標準不變
// 2026-12-18 使用者：「那些非常像螞蟻一樣小 拍下去不該發現」「應該說你距離拉太遠」→ min：鳥至少要佔照片高的 4% 才收（舊照片沒有 tall 這欄＝照收）；
// 只有這種太小的鳥時 scorePhoto 回 tooFar，main.js 顯示「距離太遠」
export const COLLECT = { visible: 0.05, inside: 0.2, over: 5, tall: 0.0035, min: 0.04 }   // tall：至少佔照片高的 0.35%（約 3 個像素）；再小照片上根本沒有牠
const TINY = 0.0006   // 這麼小的不算進「同一張拍到好幾隻」（價錢照舊）
const canCollect = (f, over) => f.visible >= COLLECT.visible && f.inside >= COLLECT.inside && Math.abs(over) <= COLLECT.over && (f.tall ?? 1) >= COLLECT.min
// 評分：挑畫面裡最好的那隻當主角，0～100 分 + 價錢
// ex：曝光的結果 { over 過曝幾格（負＝欠曝）, noise 雜訊強度, shake 手震像素 }（camera.js 算的）
export function scorePhoto(found, ex = {}) {
  if (!found.length) return { score: 0, price: 0, subject: null, notes: [tr('畫面裡沒有鳥')] }
  // 曝光差半格以內不扣；差越多扣越多（最多扣到 0.3）。雜訊輕微不扣
  const over = ex.over ?? 0, expo = Math.max(0.3, 1 - 0.2 * Math.max(0, Math.abs(over) - 0.5))
  const grain = 1 - THREE.MathUtils.clamp(((ex.noise ?? 0) - 6) / 40, 0, 0.5)
  const rate = (f) => {
    // 大小：鳥佔畫面面積 8%～35% 最好；太小一路扣、塞滿畫面也扣一點
    const size = ss(f.area, 0.004, 0.09) * (1 - 0.35 * ss(f.area, 0.45, 0.8))
    const F = features(f)
    // 清晰：眼睛占六成（拍鳥看眼睛），整隻四成
    const sharp = 0.4 * f.sharp + 0.6 * (f.eyeSharp ?? f.sharp)
    // 構圖＋光線＋背景：一般 0.55 左右＝0.9 倍（跟以前差不多），全部做到 1.1 倍
    // 背對鏡頭（看不到臉）整張打折：屁股照最多七成五
    // 視線朝畫面外（前方沒留空間）再打九折——拍鳥最常見的錯
    const art = (0.6 + 0.5 * artScore(F)) * (0.75 + 0.25 * ss(f.face ?? 1, -0.7, -0.2)) * (0.9 + 0.1 * ss(F.lead, 0.1, 0.4))
    return size * (0.35 + 0.65 * sharp) * (0.3 + 0.7 * f.visible) * (0.4 + 0.6 * f.inside) * art
  }
  const ok = (f) => (canCollect(f, over) ? 1 : 0) * f.area * f.visible
  found.sort((a, b) => rate(b) - rate(a) || ok(b) - ok(a))   // 都太小（0 分）時：挑認得出來、最大的那隻
  const s = found[0], q = rate(s) * expo * grain * (s.alert ? 0.85 : 1)
  // 把鳥嚇跑（警戒中）拍到的：逃跑不加分、整張打八五折（拍鳥的倫理：不打擾）
  const [mult0, actNote0] = ACTION[s.act] ?? [1, '']
  const mult = s.alert && s.act === 'run' ? 1 : mult0, actNote = s.alert && s.act === 'run' ? '' : actNote0
  // 一般的好照片最多 85 分；要拍到特別的瞬間（入水、捕食、起飛…）才會到 100 以上（最高 110）
  let score = Math.round(Math.min(110, q * 85 * Math.min(1.3, mult)))
  if (score <= 0 && canCollect(s, over)) score = 1   // 認得出來：算拍到、收進圖鑑（相機行還是不收）
  // 0 分＝等於沒拍到鳥（太小、太糊、被擋住、太暗…）：不算主角、0 元，相機行不收
  if (score <= 0) return { score: 0, price: 0, subject: null, notes: [tr('沒拍到鳥（太小、太糊或看不清楚）')], tooFar: found.some((f) => f.visible >= COLLECT.visible && f.inside >= COLLECT.inside && (f.tall ?? 1) < COLLECT.min) }
  const same = found.filter((f) => f.id === s.id && f.area >= TINY && f.visible > 0.5 && f.sharp > 0.5).length
  const price = priceFor(s.id, score, same)
  const notes = []
  if (score < MIN_SCORE) notes.push(tr('未滿 {n} 分，相機行不收', { n: MIN_SCORE }))
  if ((s.focusSharp ?? s.sharp) < 0.5) notes.push(tr('沒對到焦，糊掉了'))
  else if ((ex.shake ?? 0) > 2) notes.push(tr('手震，快門太慢'))
  else if ((s.motion ?? 0) > 3) notes.push(tr('鳥在動，快門不夠快'))
  else if (s.act === 'fly' || s.act === 'takeoff' || s.act === 'land') { if ((s.motion ?? 9) < 1) notes.push(tr('飛行中凍結得很清楚')) }
  else if (s.eyeSharp != null && s.eyeSharp < 0.5 && s.focusSharp > 0.7) notes.push(tr('焦點在身上，眼睛沒對到'))
  if (over > 1) notes.push(tr('曝光過度，太亮'))
  else if (over < -1) notes.push(tr('曝光不足，太暗'))
  if ((ex.noise ?? 0) > 14) notes.push(tr('雜訊很多'))
  if (s.visible < 0.6) notes.push(tr('被東西擋住'))
  if (s.inside < 0.85) notes.push(tr('鳥被畫面切到'))
  if (s.area < 0.006) notes.push(tr('鳥太小了，要再靠近或換長一點的鏡頭'))
  for (const n of ruleNotes(s)) notes.push(n)
  if (actNote) notes.push(actNote)
  if (same > 1) notes.push(tr('同一張拍到 {n} 隻', { n: same }))
  const ids = [...new Set([s.id, ...found.filter((f) => canCollect(f, over)).map((f) => f.id)])]   // 這張照片裡的每一種鳥（收進圖鑑用）
  return { score, price, subject: s, notes, same, ids }
}
// 構圖規則的短評（照片下面的小字、老闆評語都用）
export function ruleNotes(s) {
  const F = features(s), out = []
  if (s.ex == null) return out
  if (F.thirds > 0.8) out.push(tr('眼睛落在三分線交點'))
  if (s.gx != null && Math.abs(s.gx) >= 0.3 && Math.abs(s.face ?? 0) <= 0.75 && F.lead < 0.25) out.push(tr('鳥朝畫面外看，前面沒留空間'))
  else if (s.gx != null && Math.abs(s.gx) >= 0.3 && Math.abs(s.face ?? 0) <= 0.75 && F.lead > 0.85) out.push(tr('視線前方有留白'))
  if (s.face != null && s.face < -0.55) out.push(tr('背對鏡頭，看不到臉'))
  if (s.shade) out.push(tr('鳥在陰影裡，光線平淡'))
  else if (F.backlit > 0.6) out.push(tr('逆光'))
  else if (s.sunDot != null && s.sunDot > 0.3 && F.face > 0.5) out.push(tr('順光，眼睛有光'))
  if (!AIR.has(s.act) && s.elev != null && s.elev > 35) out.push(tr('從上往下拍，角度太高'))
  else if (!AIR.has(s.act) && s.elev != null && Math.abs(s.elev) < 8) out.push(tr('跟鳥平視'))
  if (F.bg > 0.85 && s.area > 0.01) out.push(tr('背景乾淨'))
  else if (F.bg < 0.2) out.push(tr('背景太近、很雜'))
  if (F.frame > 0.6) out.push(tr('前景框住了鳥'))
  if (s.headIn === 0) out.push(tr('頭被切掉了'))
  else if ((s.cut ?? 0) > 0.08) out.push(tr('切到翅膀或尾巴'))
  else if (F.headroom < 0.3 && (s.inside ?? 1) > 0.95) out.push(tr('頭頂太擠，上面多留一點'))
  if (F.threeq > 0.95 && s.ex != null) out.push(tr('3/4 側臉，最好看的角度'))
  if (F.catch > 0.6) out.push(tr('眼睛有眼神光'))
  if (F.silhouette > 0.6) out.push(tr('剪影'))
  else if (F.rim > 0.6) out.push(tr('逆光的輪廓光'))
  else if (F.side > 0.7) out.push(tr('側光，羽毛有立體感'))
  if (F.golden > 0.6) out.push(tr('黃金時段的暖光'))
  else if (F.harsh > 0.6) out.push(tr('正午頂光，光很硬'))
  else if (F.soft > 0.6) out.push(tr('陰天柔光'))
  if (WHITE.has(s.id) && F.tone < 0.6) out.push(tr('白色羽毛過曝，沒有細節'))
  if (DARK.has(s.id) && F.tone < 0.7) out.push(tr('黑色羽毛太暗，看不出層次'))
  if (F.diag > 0.7) out.push(tr('身體斜斜的，畫面有動感'))
  if (F.pan > 0.5) out.push(tr('追焦成功：鳥清楚、背景拉成線'))
  if (F.refl > 0.5) out.push(tr('拍到水面倒影'))
  if (F.sky > 0.5) out.push(tr('仰拍，背景是乾淨的天空'))
  if (s.alert) out.push(tr('鳥已經被你嚇到了，靠太近'))
  return out
}

// 2026-11-16 使用者：相機行賣照片的卡片要看得出「為什麼是這個分數」（參考寶可夢隨樂拍的分項評分）。
// 用照片存下來的主角量測值（area／sharp／visible／inside／cx,cy／act）重算各分項 0～1，給 shop.js 畫小長條；不影響分數本身
export function breakdown(p) {
  const s = p?.subject; if (!s) return null
  const size = ss(s.area ?? 0, 0.004, 0.09) * (1 - 0.35 * ss(s.area ?? 0, 0.45, 0.8))
  const F = features(s)
  const sharp = 0.4 * (s.focusSharp ?? s.sharp ?? 0) + 0.6 * (s.eyeSharp ?? s.focusSharp ?? s.sharp ?? 0)
  const comp = s.ex == null ? (0.4 + 0.6 * (s.inside ?? 1)) * (1 - 0.25 * Math.min(1, Math.hypot(s.cx ?? 0, s.cy ?? 0)))   // 舊照片沒有新量測
    : (0.4 + 0.6 * (s.inside ?? 1)) * (F.thirds * 0.3 + F.lead * 0.3 + F.face * 0.25 + F.level * 0.15)
  const [mult, label] = ACTION[s.act] ?? [1, '']
  const rows = [[tr('大小'), size], [tr('清晰'), sharp], [tr('沒被擋'), s.visible ?? 0], [tr('構圖'), comp]]
  if (s.ex != null) rows.push([tr('光線'), F.light], [tr('背景'), F.bg])
  return { rows, moment: mult > 1.12 && label ? { label, mult } : null }
}
// 分數 → 收購的成數（畫在卡片上：「80 分 → 五成價」）
export function tierLabel(score) {
  if (score > 100) return tr('超過正常價 +{n}%', { n: Math.round((score - 100) * 5) })
  if (score >= 100) return tr('正常價')
  const k = TIERS.find(([s]) => score >= s)?.[1]
  return k ? tr('正常價的 {n}%', { n: Math.round(k * 100) }) : tr('不收')
}
