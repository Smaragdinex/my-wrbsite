// 照片的客觀數據：按快門那一刻，畫面裡每隻鳥的種類、大小、有沒有被切到、被擋住多少、有沒有對到焦、在做什麼動作。
// 這些數字給評分（和之後的 LLM 評審）用。
import * as THREE from 'three'
import { t as tr } from '../i18n.js'
import { terrainHeight, inAlpine, alpineHeight } from '../layout.js'

// 每種鳥的基本價（越少見、越難拍越貴）
export const VALUE = {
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
  hover: [2.1, tr('定點懸停')], swoop: [2.0, tr('俯衝捕獵')],   // 2026-11-15 黑翅鳶   // 2026-11-11 鶴的舞、鸊鷉水草舞、紅鸛群舞、流蘇鷸求偶場
  call: [1.2, tr('正在鳴叫')], eat: [1.5, tr('正在吃果實')], preen: [1.15, tr('理毛')], hunt: [1.1, tr('盯著獵物')], walk: [1.0, ''], look: [1.05, tr('抬頭張望')],
}

const _box = new THREE.Box3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _c = new THREE.Vector3(), _s = new THREE.Vector3()
const ray = new THREE.Raycaster()

// 一隻鳥（一群的話是每一隻）
function members(b) { return b.built.birds ?? [b.built] }

// cam：拍照用的鏡頭；focusDist：對焦距離；dofTol：景深容許的距離誤差（公尺）
export function measurePhoto(world, cam, { focusDist, dofTol }) {
  cam.updateMatrixWorld()
  // 擋住鳥的東西（2026-11-08 加速：以前每條射線都跟全場 2300 多個模型逐一比，一張照片要 4 秒、按快門卡一下）：
  // 1. 地形（地面、山區、圍牆外的草地）不打射線，改沿著射線取點比高度表
  // 2. 其他模型先算好世界座標的包圍球，每條射線只拿「球有碰到射線」的那幾個去精算
  const occluders = []
  world.scene.traverse((o) => {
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
    return ray.intersectObjects(_cand, false).length > 0
  }
  const found = []
  for (const b of world.birds) {
    if (b.absent || b.pending) continue   // pending：模型還在串流載入，畫面上沒有牠
    const d0 = b.target.distanceTo(cam.position)
    if (d0 > 160) continue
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
      // 小到算不了分的（畫面 0.2% 以下，評分的大小分數是 0）不用打射線：當成被擋一半（不算進「同一張好幾隻」）
      const tiny = area < 0.002
      if (!tiny) for (let i = 0; i < 9; i++) {
        if (i === 8) _v.copy(_c)
        else _v.set(i & 1 ? 0.3 : -0.3, i & 2 ? 0.3 : -0.3, i & 4 ? 0.3 : -0.3).multiply(_s).add(_c)
        if (!blocked(cam.position, _v)) seen++
      }
      const visible = tiny ? 0.5 : seen / 9
      if (visible === 0) continue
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
      const f = { id: b.def.id, name: b.def.name, dist, area, inside, visible, sharp, act, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, box: [x0, y0, x1, y1] }
      Object.defineProperty(f, 'obj', { value: sh.obj, enumerable: false })   // 相機算動態模糊用；不可列舉，存檔時不會被存進去
      found.push(f)
    }
  }
  return found
}

// 評分：挑畫面裡最好的那隻當主角，0～100 分 + 價錢
// ex：曝光的結果 { over 過曝幾格（負＝欠曝）, noise 雜訊強度, shake 手震像素 }（camera.js 算的）
export function scorePhoto(found, ex = {}) {
  if (!found.length) return { score: 0, price: 0, subject: null, notes: [tr('畫面裡沒有鳥')] }
  // 曝光差半格以內不扣；差越多扣越多（最多扣到 0.3）。雜訊輕微不扣
  const over = ex.over ?? 0, expo = Math.max(0.3, 1 - 0.2 * Math.max(0, Math.abs(over) - 0.5))
  const grain = 1 - THREE.MathUtils.clamp(((ex.noise ?? 0) - 6) / 40, 0, 0.5)
  const rate = (f) => {
    // 大小：鳥佔畫面面積 8%～35% 最好；太小一路扣、塞滿畫面也扣一點
    const size = THREE.MathUtils.smoothstep(f.area, 0.004, 0.09) * (1 - 0.35 * THREE.MathUtils.smoothstep(f.area, 0.45, 0.8))
    const comp = 1 - 0.25 * Math.min(1, Math.hypot(f.cx, f.cy))   // 太偏邊緣扣一點
    return size * (0.35 + 0.65 * f.sharp) * (0.3 + 0.7 * f.visible) * (0.4 + 0.6 * f.inside) * comp
  }
  found.sort((a, b) => rate(b) - rate(a))
  const s = found[0], q = rate(s) * expo * grain
  const [mult, actNote] = ACTION[s.act] ?? [1, '']
  // 一般的好照片最多 85 分；要拍到特別的瞬間（入水、捕食、起飛…）才會到 100 以上（最高 110）
  const score = Math.round(Math.min(110, q * 85 * Math.min(1.3, mult)))
  // 0 分＝等於沒拍到鳥（太小、太糊、被擋住、太暗…）：不算主角、0 元，相機行不收
  if (score <= 0) return { score: 0, price: 0, subject: null, notes: [tr('沒拍到鳥（太小、太糊或看不清楚）')] }
  const same = found.filter((f) => f.id === s.id && f.visible > 0.5 && f.sharp > 0.5).length
  const price = priceFor(s.id, score, same)
  const notes = []
  if (score < MIN_SCORE) notes.push(tr('未滿 {n} 分，相機行不收', { n: MIN_SCORE }))
  if ((s.focusSharp ?? s.sharp) < 0.5) notes.push(tr('沒對到焦，糊掉了'))
  else if ((ex.shake ?? 0) > 2) notes.push(tr('手震，快門太慢'))
  else if ((s.motion ?? 0) > 3) notes.push(tr('鳥在動，快門不夠快'))
  else if (s.act === 'fly' || s.act === 'takeoff' || s.act === 'land') { if ((s.motion ?? 9) < 1) notes.push(tr('飛行中凍結得很清楚')) }
  if (over > 1) notes.push(tr('曝光過度，太亮'))
  else if (over < -1) notes.push(tr('曝光不足，太暗'))
  if ((ex.noise ?? 0) > 14) notes.push(tr('雜訊很多'))
  if (s.visible < 0.6) notes.push(tr('被東西擋住'))
  if (s.inside < 0.85) notes.push(tr('鳥被畫面切到'))
  if (s.area < 0.006) notes.push(tr('鳥太小了，要再靠近或換長一點的鏡頭'))
  if (actNote) notes.push(actNote)
  if (same > 1) notes.push(tr('同一張拍到 {n} 隻', { n: same }))
  return { score, price, subject: s, notes }
}

// 2026-11-16 使用者：相機行賣照片的卡片要看得出「為什麼是這個分數」（參考寶可夢隨樂拍的分項評分）。
// 用照片存下來的主角量測值（area／sharp／visible／inside／cx,cy／act）重算各分項 0～1，給 shop.js 畫小長條；不影響分數本身
export function breakdown(p) {
  const s = p?.subject; if (!s) return null
  const size = THREE.MathUtils.smoothstep(s.area ?? 0, 0.004, 0.09) * (1 - 0.35 * THREE.MathUtils.smoothstep(s.area ?? 0, 0.45, 0.8))
  const comp = (0.4 + 0.6 * (s.inside ?? 1)) * (1 - 0.25 * Math.min(1, Math.hypot(s.cx ?? 0, s.cy ?? 0)))
  const [mult, label] = ACTION[s.act] ?? [1, '']
  return { rows: [[tr('大小'), size], [tr('清晰'), s.focusSharp ?? s.sharp ?? 0], [tr('沒被擋'), s.visible ?? 0], [tr('構圖'), comp]], moment: mult > 1.12 && label ? { label, mult } : null }
}
// 分數 → 收購的成數（畫在卡片上：「80 分 → 五成價」）
export function tierLabel(score) {
  if (score > 100) return tr('超過正常價 +{n}%', { n: Math.round((score - 100) * 5) })
  if (score >= 100) return tr('正常價')
  const k = TIERS.find(([s]) => score >= s)?.[1]
  return k ? tr('正常價的 {n}%', { n: Math.round(k * 100) }) : tr('不收')
}
