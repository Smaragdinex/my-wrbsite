// 相機行老闆：會走動的店員。2026-11-28 使用者要「年輕女生、韓風小姐姐」→ 換成 Irene：ChatGPT 選圖（models/raw/ref/owner-girl/）→ Tripo H3.5（7.7 萬面，不減面）→ Auto Rig（Mixamo）→ 同一組預設動作；
// 2026-11-29 第 6 版：ChatGPT 改圖（頭髮全在肩膀後面、手臂張開 45 度，models/raw/ref/owner-girl/irene-armsout-ref.png）→ Tripo H3.5 Ultra 4K 8 萬面 → Auto Rig＋只有 idle／walk → rig-hair-fused.py → shrink BIRD_TEX=2048 → owner-rigged.glb（原檔 models/raw/irene6/）。只播 idle／walk，待在櫃台、偶爾在店裡走一圈（strollSpot）。
// 動作：idle 站著、walk 走路（原地，位置由程式移動）、greet_01 打招呼、agree 點頭（介紹器材）、look_around 東張西望、wave_goodbye_02 揮手道別。
// 行為（狀態機）：
//   home     櫃台後面站著；玩家在店裡就轉頭看玩家，偶爾東張西望
//   greet    玩家進店 → 走到玩家前面 1.4 公尺，揮手問「需要幫忙嗎？」
//            玩家不理他（沒看他、沒看器材、直接走開，或站著 7 秒都沒看他）→「好，慢慢看」走回櫃台，這次不再主動過去（除非玩家在器材前面站很久）
//   attend   玩家有回應（看他、看器材）才陪逛：玩家在走就跟在側後方 2 公尺左右（不擋路）；玩家停下來站一下就再問「需要幫忙嗎？」（換句話，最多三次）；
//            玩家盯著一台器材看 → 走到旁邊介紹；一陣子沒互動就回櫃台。在櫃台待 45 秒、玩家還在店裡逛 → 再出來看看
//   checkout 玩家在櫃台按 E → 「來櫃台這邊」走回櫃台後面，到了才打開買賣畫面
//   bye      玩家走進往溫室的通道 → 揮手「慢走」，再回櫃台
// 動作：idle、walk 兩段一直在播，比重和步伐快慢每格跟著「實際移動速度」——沒在移動就一定不會有走路動作（不會原地踏步）；
//       起步加速、快到時減速。打招呼、點頭這種一次性的動作疊在上面淡入淡出。
// 走路：店裡切 0.2 公尺的格子，用店裡既有的碰撞點（展示島、櫃台、角落的架子…）當障礙，A* 找路再拉直；玩家擋在前面就停下來等。
import * as THREE from 'three'
import { t as tr, FONT_SANS, LANG } from '../i18n.js'

const CELL = 0.2, TURN = 5.5, NPC_R = 0.22
let SPEED = 1.15
let WALK_CLIP_SPEED = 0.92   // walk 這段動作原本的步伐速度（量腳著地時往後滑的速度），播放速度照實際走的速度調，腳才不會滑
// 2026-12-01 使用者「CC5 的 Irene 邊走會邊往前飄移」：CC5 的 walk 是悠閒慢走，著地的腳只往後 0.364 m/s（Tripo 版 1.02、用 0.92）→
// 還用 0.92 的話動作只播一半不到的速度，腳跟不上身體＝往前滑。CC5 版用量到的 0.364，平常走路速度也放慢到 0.8（動作不用加速太多、不會像小碎步）
const NEAR_PLAYER = 1.4, ACCEL = 2.2, DECEL = 2.5

function smoothNormals(g) {
  const P = g.attributes.position, n = P.count, idx = g.index ? g.index.array : null, acc = new Map(), key = new Array(n)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3()
  for (let i = 0; i < n; i++) key[i] = `${Math.round(P.getX(i) * 1e4)},${Math.round(P.getY(i) * 1e4)},${Math.round(P.getZ(i) * 1e4)}`
  const tri = idx ? idx.length / 3 : n / 3
  for (let t = 0; t < tri; t++) {
    const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2
    a.fromBufferAttribute(P, i0); b.fromBufferAttribute(P, i1); c.fromBufferAttribute(P, i2)
    fn.subVectors(c, b).cross(a.clone().sub(b))   // 長度＝兩倍面積（面積加權）
    for (const i of [i0, i1, i2]) { const v = acc.get(key[i]) ?? acc.set(key[i], [0, 0, 0]).get(key[i]); v[0] += fn.x; v[1] += fn.y; v[2] += fn.z }
  }
  const N = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { const v = acc.get(key[i]); const l = Math.hypot(v[0], v[1], v[2]) || 1; N[i * 3] = v[0] / l; N[i * 3 + 1] = v[1] / l; N[i * 3 + 2] = v[2] / l }
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
}

// 2026-11-28 Irene 長髮彈簧骨：tools/rig-hair-bones.py 在 Head 底下加了 3 串髮骨（HairF 右前、HairBL／HairBR 後面左右半，各 3 節），動作檔裡沒有它們的軌道。
// 每節的尾端當一個有慣性的點（verlet）：被拉回「動作原本的姿勢」（stiff）、往下的重力、速度衰減（drag），長度固定；碰到胸口、脖子、頭、上臂的球就推出去。
// 再把骨頭轉到指向那個點。（VRM spring bone 的做法，簡化版）
export function createHairSpring(root, { stiff = 6, drag = 0.12, grav = 2.2 } = {}) {
  const chains = []; const BN = {}
  root.traverse((o) => { if (o.isBone) BN[o.name.replace('mixamorig', '').replace(':', '')] = o })
  for (const k of ['F', 'BL', 'BR']) { const c = [1, 2, 3].map((i) => BN[`Hair${k}${i}`]).filter(Boolean); if (c.length === 3) chains.push(c) }
  if (!chains.length) return null
  const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion()
  const nodes = chains.flat().map((b) => {
    const child = b.children.find((c) => c.isBone)
    const tailLocal = child ? child.position.clone() : b.position.clone().normalize().multiplyScalar(b.position.length() || 0.05)   // 最後一節：沿用自己的長度方向
    return { b, restQ: b.quaternion.clone(), tailLocal, cur: null, prev: null, len: 0 }
  })
  // 碰撞球：[骨頭名, 半徑（模型自己的單位，會乘上世界縮放）, 往前（-z 是背後？用骨頭本地座標 y 往上）偏移]
  const COLL = [['Spine2', 0.055], ['Spine1', 0.055], ['Neck', 0.035], ['Head', 0.06], ['LeftArm', 0.035], ['RightArm', 0.035], ['LeftShoulder', 0.035], ['RightShoulder', 0.035]]
    .map(([n, r]) => [BN[n], r]).filter(([b]) => b)
  const tmp = V(), head = V(), restTail = V(), dir0 = V(), dir1 = V(), pq = Q(), wq = Q(), sc = V(), cs = COLL.map(() => V())
  return {
    update(dt) {
      dt = Math.min(dt, 1 / 30); if (dt <= 0) return
      root.getWorldScale(sc); const S = sc.x
      COLL.forEach(([b], i) => b.getWorldPosition(cs[i]))
      for (const n of nodes) {
        n.b.quaternion.copy(n.restQ); n.b.updateWorldMatrix(true, false)
        n.b.getWorldPosition(head)
        restTail.copy(n.tailLocal).applyMatrix4(n.b.matrixWorld)
        if (!n.cur) { n.cur = restTail.clone(); n.prev = restTail.clone(); n.len = head.distanceTo(restTail) }
        // verlet
        tmp.subVectors(n.cur, n.prev).multiplyScalar(1 - drag)
        n.prev.copy(n.cur)
        n.cur.add(tmp).addScaledVector(dir0.subVectors(restTail, n.cur), Math.min(1, stiff * dt)).add(dir1.set(0, -grav * dt * dt, 0))
        // 長度固定
        n.cur.sub(head).setLength(n.len).add(head)
        // 碰撞：推出球外
        COLL.forEach(([, r], i) => { const R = r * S; tmp.subVectors(n.cur, cs[i]); const d = tmp.length(); if (d < R && d > 1e-6) n.cur.copy(cs[i]).addScaledVector(tmp, R / d) })
        n.cur.sub(head).setLength(n.len).add(head)
        // 轉骨頭：世界座標裡從「原本指向」轉到「現在指向」
        dir0.subVectors(restTail, head).normalize(); dir1.subVectors(n.cur, head).normalize()
        n.b.getWorldQuaternion(wq); n.b.parent.getWorldQuaternion(pq)
        wq.premultiply(Q().setFromUnitVectors(dir0, dir1))
        n.b.quaternion.copy(pq.invert().multiply(wq))
        n.b.updateWorldMatrix(false, true)
      }
    },
  }
}

export function createShopkeeper({ gltf, parent, colliders, bounds, home, homeYaw, inStore, inPassage, counterZone, walk = null }) {
  /* ---------- 模型、動作 ---------- */
  const root = gltf.scene
  root.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false } })
  // 2026-11-27 使用者「老闆 mesh smooth 一下」：Tripo 減面模型每個面的頂點是分開的（法線各自朝外）→ 一格一格的稜面。
  // 同一個位置的頂點法線取平均（面積加權）＝平滑著色；UV、骨架權重都不動
  // 2026-11-30 CC5 版（Character Creator 5，骨架有 CC_Base_BoneRoot）：法線本來就是平滑的、不用 smoothNormals；
  // 頭髮／睫毛是透明貼圖片 → alphaTest；眉毛在 CC 是專用 shader 上色，匯出後貼圖是白的 → 染棕色；角膜要透明
  const isCC = !!root.getObjectByName('CC_Base_BoneRoot')
  if (isCC) { WALK_CLIP_SPEED = 0.42; SPEED = 0.8 }   // 量 0.364；實走掃 0.28～0.5，0.42 腳滑最少（0.22 m/s，舊的 0.73）
  { const q = new URLSearchParams(location.search).get('wcs'); if (q) WALK_CLIP_SPEED = +q }   // 測試：?wcs= 換步伐速度
  if (isCC) root.traverse((o) => {
    if (!o.isMesh) return
    for (const m of [o.material].flat()) {
      if (/Transparency|Lash|Scalp/.test(m.name)) { m.transparent = false; m.alphaTest = 0.35; m.side = THREE.DoubleSide; m.depthWrite = true }
      if (/Brows_Hair/.test(m.name)) m.color.set(0x3a2818)   // 眉毛髮絲層的貼圖匯出是白的（只有透明度）→ 染深棕；Brows_Base 本身已是深棕，不染
      if (/Cornea/.test(m.name)) { m.transparent = true; m.opacity = 0.08; m.depthWrite = false }
    }
  })
  if (!isCC && new URLSearchParams(location.search).get('smooth') !== '0') root.traverse((o) => { if (o.isMesh) smoothNormals(o.geometry) })   // ?smooth=0：原本的樣子（對照用）
  const box = new THREE.Box3().setFromObject(root, true)
  const s = 1.63 / (box.max.y - box.min.y)   // Irene 身高 163 公分（舊的 Tom 1.7）
  const model = new THREE.Group(); root.scale.setScalar(s); root.position.y = -box.min.y * s; model.add(root)
  model.position.set(home.x, 0, home.z); model.rotation.y = homeYaw
  parent.add(model)
  // 2026-12-04 使用者：人物光影要好看一點。量過店裡的 Irene：臉整片一樣亮、偏灰，像石膏（店裡只有天光＋環境反射，沒有主光方向）。
  //   陰影貼圖太粗／shadow acne／法線貼圖 sRGB 這幾個常見原因都查過不是（法線貼圖本來就是線性、臉上沒有條紋陰影）。
  //   做法（三樣一起，截圖比過 5 組，這組最自然）：① 跟著她走的小聚光燈（暖白、4 公尺內、不投影）從右前上方打臉
  //   ② 她身上的環境漫射降到 0.75 倍，主光才做得出明暗 ③ 皮膚加一點偏紅的 sheen（假的皮下散射）＋底色稍微偏暖，去掉灰
  //   ?irl=none 看原本的樣子；?kli= 燈強度、?amb= 環境光倍數、?sh= sheen、?warm= 偏暖程度（調整用）
  { const P = new URLSearchParams(location.search), on = isCC && P.get('irl') !== 'none'
    if (on) {
      const kl = new THREE.SpotLight(0xffe6d2, +(P.get('kli') ?? 4), 4, 0.45, 0.8, 2)
      kl.position.set(0.55, 1.95, 0.9); kl.target.position.set(0, 1.5, 0); kl.castShadow = false
      model.add(kl, kl.target)
      const amb = +(P.get('amb') ?? 0.75), sh = +(P.get('sh') ?? 0.3), w = +(P.get('warm') ?? 0.04)
      root.traverse((o) => {
        if (!o.isMesh) return
        for (const m of [o.material].flat()) {
          const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { prev?.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= ${amb.toFixed(3)};\n#include <aomap_fragment>`) }
          m.customProgramCacheKey = () => 'irene-amb' + amb; m.needsUpdate = true
          if (/Std_Skin/.test(m.name) && m.isMeshPhysicalMaterial) {
            m.sheen = sh; m.sheenColor.setRGB(1, 0.5, 0.38); m.sheenRoughness = 0.5
            m.color.setRGB(1, 1 - w, 1 - w * 1.7)
          }
        }
      })
    }
  }
  const mixer = new THREE.AnimationMixer(root)
  const acts = {}
  // 一次性動作只管上半身：Tripo 的 greet_01、wave_goodbye_02 本身會踏步（膝蓋彎 60～70 度，跟走路差不多），站著打招呼看起來像原地踏步。
  // 所以把它們的髖、腿、腳軌道拿掉（要在 clipAction 之前），下半身改由 idleLegs（idle 只留下半身）接手，比重＝一次性動作的比重 → 腿一直是站姿
  const LOWER = /(Hips|UpLeg|Leg|Foot|Toe)[^.]*\./
  const ONCE = ['greet_01', 'agree', 'wave_goodbye_02', 'look_around']
  let idleLegs = null
  for (const c of gltf.animations) {
    // 原地走路：髖骨（CC5 還有 CC_Base_BoneRoot）的水平位移拿掉，只留上下起伏（Tripo 的 stay in place 還是會有一點飄；CC5 的 talk 整段會飄 55 cm）
    for (const tr of c.tracks) if (/(Hips|BoneRoot)\.position$/.test(tr.name)) for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = tr.values[0]; tr.values[i + 2] = tr.values[2] }
    if (c.name === 'idle') idleLegs = mixer.clipAction(new THREE.AnimationClip('idle_legs', c.duration, c.tracks.filter((tr) => LOWER.test(tr.name)).map((tr) => tr.clone())))
    if (ONCE.includes(c.name)) c.tracks = c.tracks.filter((tr) => !LOWER.test(tr.name))
    acts[c.name] = mixer.clipAction(c)
  }
  for (const k of ONCE) if (acts[k]) { acts[k].setLoop(THREE.LoopOnce); acts[k].clampWhenFinished = true }
  acts.idle.play(); acts.walk.play(); idleLegs.play(); idleLegs.setEffectiveWeight(0)
  let one = null, oneOn = false, oneW = 0, moveW = 0, aSpd = 0   // 一次性動作、它的比重、走路比重、實際移動速度
  // 2026-11-28 使用者：舉手、比讚很傻而且手舉起來會破圖 →「用正常的 idle 就好 走路」。一次性動作全部不播（站著＋講話泡泡），動作檔留著不刪。
  const NO_GESTURE = true
  function play(name) {   // 只用在一次性的動作（打招呼、點頭、揮手、東張西望）；站／走由速度決定
    if (NO_GESTURE) return
    const a = acts[name]; if (!a) return
    if (one && one !== a) one.stop()
    a.reset().play(); one = a; oneOn = true
  }
  const onceDur = (name) => NO_GESTURE ? 2.5 : acts[name]?.getClip().duration ?? 2
  function blendAnims(dt, moved) {
    const v = moved / Math.max(dt, 1e-3)
    aSpd += (v - aSpd) * Math.min(1, dt * (v < aSpd ? 25 : 12))   // 停下來時腳很快就停（不要人停了腳還在走）
    moveW = THREE.MathUtils.clamp(aSpd / 0.45, 0, 1)
    oneW += ((oneOn ? 1 : 0) - oneW) * Math.min(1, dt * 6)
    acts.walk.setEffectiveWeight((1 - oneW) * moveW); acts.idle.setEffectiveWeight((1 - oneW) * (1 - moveW))
    acts.walk.timeScale = Math.max(0.25, aSpd / WALK_CLIP_SPEED)   // 步伐快慢＝實際速度
    idleLegs.setEffectiveWeight(one ? oneW : 0)   // 一次性動作沒有下半身，那一份比重由站姿的腿補上
    if (one) { one.setEffectiveWeight(oneW); if (!oneOn && oneW < 0.01) { one.stop(); one = null } }
  }

  /* ---------- 頭上的對話框 ---------- */
  const bc = document.createElement('canvas'); bc.width = 640; bc.height = 280
  const btex = new THREE.CanvasTexture(bc); btex.colorSpace = THREE.SRGBColorSpace
  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: btex, transparent: true, depthWrite: false, opacity: 0 }))
  bubble.scale.set(1.28, 0.56, 1); bubble.renderOrder = 20
  parent.add(bubble)
  let bubbleT = 0
  // 2026-12-01 使用者：店裡講的話也要有聲音 → 中文台詞用 ElevenLabs Lucy 錄好（跟電話同一套 audio/irene/seg/，畫面上的字整句對到一個檔）；
  // 對不到的句子（商品介紹之類）照舊只冒字
  let VOICE = null, voiceEl = null
  const VDIR = LANG === 'en' ? 'audio/irene/en' : 'audio/irene/seg'   // 2026-12-08 英文版也用 Lucy（念英文）
  if (LANG === 'zh' || LANG === 'en') fetch(`${VDIR}/index.json`).then((r) => r.ok ? r.json() : null).then((j) => { VOICE = j }).catch(() => {})
  function voice(text) {
    const k = VOICE?.[text]; if (k == null) return
    voiceEl?.pause(); voiceEl = new Audio(`${VDIR}/${String(k).padStart(4, '0')}.mp3`); voiceEl.volume = 0.9
    voiceEl.play().catch(() => {})
  }
  function say(text, sec = 3.5) {
    voice(text)
    const g = bc.getContext('2d'), W = bc.width, H = bc.height
    g.clearRect(0, 0, W, H)
    g.font = `bold ${text.length > 40 ? 32 : 40}px ${FONT_SANS}`
    // 自動換行（中文一個字一個字量；英文、韓文一個字一個字是指整個單字）
    const lines = []; let line = ''
    for (const ch of text.match(/[A-Za-z0-9'’.,!?()-]+\s?|[\uac00-\ud7af]+\s?|./gu) ?? []) { if (g.measureText(line + ch).width > W - 80 && line) { lines.push(line.trimEnd()); line = ch.trimStart() } else line += ch }
    lines.push(line)
    const bh = 30 + lines.length * 50, bw = Math.min(W - 20, Math.max(...lines.map((l) => g.measureText(l).width)) + 60), bx = (W - bw) / 2, by = H - 30 - bh
    g.fillStyle = 'rgba(255,255,255,0.96)'; g.strokeStyle = 'rgba(31,42,36,0.25)'; g.lineWidth = 3
    g.beginPath(); g.roundRect(bx, by, bw, bh, 26); g.moveTo(W / 2 - 18, by + bh); g.lineTo(W / 2, H - 4); g.lineTo(W / 2 + 18, by + bh); g.fill(); g.stroke()
    g.fillStyle = '#1f2a24'; g.textAlign = 'center'; g.textBaseline = 'middle'
    lines.forEach((l, i) => g.fillText(l, W / 2, by + 40 + i * 50))
    btex.needsUpdate = true; bubbleT = sec; sinceSpoke = 0
  }

  /* ---------- 找路：格子＋A* ---------- */
  const { x0, x1, z0, z1 } = bounds   // x0 < x1, z0 < z1
  const NX = Math.ceil((x1 - x0) / CELL), NZ = Math.ceil((z1 - z0) / CELL)
  const solid = new Uint8Array(NX * NZ)
  const obs = colliders.filter((c) => !c.sg && c.top > 0.5 && c.x > x0 - 1.5 && c.x < x1 + 1.5 && c.z > z0 - 1.5 && c.z < z1 + 1.5)
  for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
    const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL
    if (walk && !walk(x, z)) { solid[i + j * NX] = 1; continue }   // 2026-12-07 圓形店：外框裡、牆外面的格子不能走
    for (const c of obs) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + NPC_R) ** 2) { solid[i + j * NX] = 1; break }
  }
  let avoid = null   // 重新找路時把玩家也當障礙（繞過去，不要一直等）
  const blockedAt = (i, j) => solid[i + j * NX] || (avoid && (x0 + (i + 0.5) * CELL - avoid.x) ** 2 + (z0 + (j + 0.5) * CELL - avoid.y) ** 2 < 0.8 ** 2)
  const cellOf = (x, z) => [THREE.MathUtils.clamp(Math.floor((x - x0) / CELL), 0, NX - 1), THREE.MathUtils.clamp(Math.floor((z - z0) / CELL), 0, NZ - 1)]
  const centre = (i, j) => new THREE.Vector2(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL)
  function nearestFree(x, z) {
    const [ci, cj] = cellOf(x, z)
    for (let r = 0; r < 12; r++) {
      let best = null, bd = 1e9
      for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
        if (i < 0 || j < 0 || i >= NX || j >= NZ || solid[i + j * NX]) continue
        const d = (i - ci) ** 2 + (j - cj) ** 2; if (d < bd) { bd = d; best = [i, j] }
      }
      if (best) return best
    }
    return [ci, cj]
  }
  const clear = (a, b) => {   // 兩點之間沒有障礙（每 0.1 公尺檢查一格）
    const n = Math.ceil(a.distanceTo(b) / 0.1)
    for (let k = 1; k < n; k++) { const [i, j] = cellOf(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n); if (blockedAt(i, j)) return false }
    return true
  }
  function findPath(from, to) {
    const [si, sj] = nearestFree(from.x, from.y), [ti, tj] = nearestFree(to.x, to.y)
    const S = si + sj * NX, T = ti + tj * NX
    const g = new Float32Array(NX * NZ).fill(Infinity), prev = new Int32Array(NX * NZ).fill(-1), done = new Uint8Array(NX * NZ)
    const open = [S]; g[S] = 0
    const h = (k) => Math.hypot(k % NX - ti, Math.floor(k / NX) - tj)
    while (open.length) {
      let bi = 0; for (let k = 1; k < open.length; k++) if (g[open[k]] + h(open[k]) < g[open[bi]] + h(open[bi])) bi = k
      const c = open.splice(bi, 1)[0]; if (c === T) break
      if (done[c]) continue; done[c] = 1
      const ci = c % NX, cj = Math.floor(c / NX)
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue
        const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ) continue
        const n = ni + nj * NX; if (blockedAt(ni, nj) || done[n]) continue
        if (di && dj && (blockedAt(ci + di, cj) || blockedAt(ci, cj + dj))) continue   // 斜走不要切牆角
        const ng = g[c] + (di && dj ? 1.414 : 1)
        if (ng < g[n]) { g[n] = ng; prev[n] = c; open.push(n) }
      }
    }
    if (prev[T] < 0 && S !== T) return [to.clone()]
    const raw = []; for (let k = T; k >= 0; k = prev[k]) { raw.push(centre(k % NX, Math.floor(k / NX))); if (k === S) break }
    raw.reverse(); raw[raw.length - 1] = to.clone()
    // 拉直：能直接看到的點就跳過中間的
    const out = []; let a = from.clone(), k = 0
    while (k < raw.length) { let j = raw.length - 1; while (j > k && !clear(a, raw[j])) j--; out.push(raw[j]); a = raw[j]; k = j + 1 }
    return out
  }

  /* ---------- 狀態機 ---------- */
  const pos = new THREE.Vector2(home.x, home.z), homeV = new THREE.Vector2(home.x, home.z)
  let state = 'home', path = [], onArrive = null, timer = 0, idleT = 12, greeted = false, lastIntro = null, lookT = 0, lookItem = null, pending = null, waitT = 0
  let faceYaw = homeYaw
  // 玩家的動向：平滑過的速度、站著不動多久；老闆多久沒講話、問過幾次
  let lastP = null, stillT = 0, sinceSpoke = 99, asks = 0, followT = 0, homeT = 0, pSpeed = 0, vel = 0
  // 玩家有沒有理他：engaged＝有回應；ignoreT＝打完招呼後被晾多久；ignored＝這次進店被晾過，不再主動過去；lookAtMeT＝玩家看著他多久
  let engaged = false, ignoreT = 0, ignored = false, lookAtMeT = 0
  const pv = new THREE.Vector2()
  const P = new THREE.Vector2()
  function walkTo(target, then) {
    const t = target.clone(); const [i, j] = nearestFree(t.x, t.y); if (solid[i + j * NX] === 0 && t.distanceTo(centre(i, j)) > CELL) t.copy(centre(i, j))
    path = t.distanceTo(pos) < 0.45 ? [] : findPath(pos, t); onArrive = then   // 太近就不用走（不然會一直小碎步）
    if (!path.length) { const f = onArrive; onArrive = null; f?.() }
  }
  function strollSpot() {   // 店裡隨便一個走得到的空格：離櫃台 2.5 公尺以上、離玩家 1.5 公尺以上
    for (let k = 0; k < 40; k++) {
      const i = Math.floor(Math.random() * NX), j = Math.floor(Math.random() * NZ)
      if (solid[i + j * NX]) continue
      const c = centre(i, j); if (c.distanceTo(homeV) < 2.5 || c.distanceTo(P) < 1.5) continue
      if (findPath(pos, c).length) return c
    }
    return null
  }
  const goHome = (then) => { state = 'return'; walkTo(homeV, () => { state = 'home'; faceYaw = homeYaw; then?.() }) }
  const faceTo = (v) => { faceYaw = Math.atan2(v.x - pos.x, v.y - pos.y) }
  function doOnce(name, text, then) {
    play(name); if (text) say(text, Math.max(3, onceDur(name)))
    timer = onceDur(name) - 0.3; onArrive = then
    state = 'anim'
  }

  // 走到器材旁邊（玩家看得到的那一側），點頭介紹
  function introduce() {
    const it = lookItem; lastIntro = it; lookItem = null; timer = 30; state = 'intro'; engaged = true   // 走過去的路上是 intro，到了點頭介紹完變回 attend
    const side = new THREE.Vector2(P.x - it.pos.x, P.y - it.pos.z).normalize(), perp = new THREE.Vector2(-side.y, side.x)
    if (perp.dot(new THREE.Vector2(pos.x - it.pos.x, pos.y - it.pos.z)) < 0) perp.negate()
    const to = new THREE.Vector2(it.pos.x, it.pos.z).addScaledVector(side, 0.55).addScaledVector(perp, 0.85)
    walkTo(to, () => { faceTo(P); doOnce('agree', it.pitch, () => { timer = 30 }) })
  }

  // 陪逛的位置：玩家在走 → 側後方（走路方向往後 1.1、往旁邊 1.6，選靠老闆那一側）；玩家停著 → 維持現在的方向、2 公尺
  function followSpot() {
    const away = new THREE.Vector2().subVectors(pos, P); if (away.lengthSq() < 1e-4) away.set(0, 1); away.normalize()
    if (pSpeed > 0.5) {
      const m = pv.clone().normalize(), side = new THREE.Vector2(-m.y, m.x); if (side.dot(away) < 0) side.negate()
      return P.clone().addScaledVector(pv, 0.6).addScaledVector(m, -1.1).addScaledVector(side, 1.6)   // 往玩家要去的地方提前一點
    }
    return P.clone().addScaledVector(away, 2.0)
  }

  // 玩家在櫃台按 E：老闆在櫃台就直接開；不在就先走回去
  function checkout(open) {
    if (pending) return
    engaged = true
    if (state === 'home' && pos.distanceTo(homeV) < 0.3) { say(tr('好，我幫你看看。'), 2); open(); return }
    pending = open; path = []
    say(tr('好，來櫃台這邊結帳！'), 3)
    state = 'checkout'
    walkTo(homeV, () => {
      faceYaw = homeYaw; state = 'home'
      const fn = pending; pending = null
      if (counterZone(P.x, P.y)) fn(); else say(tr('要結帳再來櫃台找我喔'), 3)
    })
  }


  /* ---------- 2026-11-14 看照片（appraise.js）——第二版（使用者「照片在桌上，他一張一張看」）----------
     開始：玩家的照片一張張平放在櫃台上排成一排（每張稍微歪一點，像隨手攤開）。
     每一張（appraise.js 看完一張叫 appraiseShow(i)）：身體往前傾、雙手到櫃台把那張拿起來 → 拿到胸前低頭看 → 下一張開始時把它放到櫃台另一頭「看完」那疊，再拿下一張。
     手：兩節骨頭 IK（肩→手肘→手），手跟著照片走；拿、放的時候上身往前彎（櫃台後緣離他 0.7 m，不彎手搆不到）；頭看著照片。
     照片：每張一片（正面＝玩家的照片、背面相紙米白），模型座標裡排位置，轉成店裡（父物件）的座標。不需要另外生成模型或動畫 */
  const BN = {}; root.traverse((o) => { if (o.isBone) BN[o.name.replace('mixamorig', '')] = o })
  const appr = { on: false, w: 0, cards: [], cur: -1, want: -1, lean: 0, look: 0 }
  const TL = new THREE.TextureLoader()
  const cardsG = new THREE.Group(); (parent ?? model.parent)?.add(cardsG)
  const CW_ = 0.2, CH_ = 0.135, TABLE_Y = 1.088            // 照片大小；櫃台面（store.js COUNTER h 1.05＋檯面板 0.03）＋一點
  const backM = new THREE.MeshStandardMaterial({ color: 0xece6d8, roughness: 0.9 })
  const HOLD = new THREE.Vector3(0, 1.24, 0.34)              // 拿著看：胸前（模型座標，前方 +z）
  function makeCard(url) {
    const t = TL.load(url); t.colorSpace = THREE.SRGBColorSpace
    const c = new THREE.Group()
    const f = new THREE.Mesh(new THREE.PlaneGeometry(CW_, CH_), new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 }))
    const b = new THREE.Mesh(new THREE.PlaneGeometry(CW_, CH_), backM); b.rotation.y = Math.PI; b.position.z = -0.0008
    f.castShadow = b.castShadow = true; c.add(f, b); cardsG.add(c)
    return { g: c, tex: t, state: 'table', t: 1, from: null, fromQ: null }
  }
  // 模型座標的姿態 → 店裡座標
  const _mq = new THREE.Quaternion(), _pq0 = new THREE.Quaternion()
  function toParent(posL, quatL, outP, outQ) {
    model.updateWorldMatrix(true, false)
    outP.copy(posL); model.localToWorld(outP); cardsG.parent.worldToLocal(outP)
    model.getWorldQuaternion(_mq); cardsG.parent.getWorldQuaternion(_pq0)
    outQ.copy(_pq0.invert()).multiply(_mq).multiply(quatL)
  }
  const flatQ = (yaw) => new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, yaw, 'YXZ'))   // 平放、正面朝上（照片的上緣朝玩家那邊，老闆看是倒的、玩家看是正的）
  function slotPose(i, n, pos, quat) {   // 桌上第 i 張：櫃台後緣往前 0.18 m 一排，左右攤開
    const span = Math.min(1.25, n * 0.2), x = n > 1 ? -span / 2 + span * i / (n - 1) : 0
    const r = Math.sin(i * 12.9898) * 43758.5453, j = r - Math.floor(r)
    pos.set(x + (j - 0.5) * 0.04, TABLE_Y + i * 0.0004, 0.8 + (j - 0.5) * 0.05); quat.copy(flatQ(Math.PI + (j - 0.5) * 0.35))
  }
  function pilePose(k, pos, quat) {      // 看完那疊：他的右手邊（模型 -x）
    pos.set(-0.72, TABLE_Y + 0.002 + k * 0.0016, 0.8); quat.copy(flatQ(Math.PI + 0.25 + Math.sin(k * 3.1) * 0.12))
  }
  function holdPose(pos, quat) {          // 拿在胸前：正面朝他的臉（往上斜 35°）
    pos.copy(HOLD); quat.setFromEuler(new THREE.Euler(-0.6, Math.PI, 0, 'YXZ'))   // 背面朝外（玩家看到相紙背面），正面朝他
  }
  function appraise(urls) {
    if (urls && urls.length) {
      for (const c of appr.cards) { cardsG.remove(c.g); c.tex.dispose() }
      appr.cards = urls.slice(0, 30).map(makeCard)
      appr.cards.forEach((c, i) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(); slotPose(i, appr.cards.length, p, q); c.endP = p; c.endQ = q; c.t = 1 })
      appr.cur = -1; appr.want = -1; appr.on = true; appr.pile = 0
      path = []; onArrive = null; pending = null; state = 'appraise'; faceYaw = homeYaw; oneOn = false
    } else if (appr.on) {
      appr.on = false; state = 'home'
      if (appr.cur >= 0) moveCard(appr.cards[appr.cur], 'done')   // 最後一張放回看完那疊
      appr.cur = -1; appr.clearT = 4   // 4 秒後把那疊收走
    }
  }
  function moveCard(c, to) {
    c.fromP = c.endP.clone(); c.fromQ = c.endQ.clone(); c.t = 0; c.state = to
    c.endP = new THREE.Vector3(); c.endQ = new THREE.Quaternion()
    if (to === 'held') holdPose(c.endP, c.endQ); else pilePose(appr.pile++, c.endP, c.endQ)
  }
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion()
  function aim(bone, child, dir, w) {
    bone.updateWorldMatrix(true, true)
    const a = bone.getWorldPosition(new THREE.Vector3()), b = child.getWorldPosition(new THREE.Vector3())
    _q.setFromUnitVectors(b.sub(a).normalize(), dir.clone().normalize())
    bone.getWorldQuaternion(_q2); _q2.premultiply(_q)
    bone.parent.getWorldQuaternion(_pq); _q2.premultiply(_pq.invert())
    bone.quaternion.slerp(_q2, w); bone.updateWorldMatrix(false, true)
  }
  function bend(bone, axis, ang) {       // 骨頭繞世界軸轉 ang
    if (!bone) return
    bone.updateWorldMatrix(true, false)
    _q.setFromAxisAngle(axis, ang); bone.getWorldQuaternion(_q2); _q2.premultiply(_q)
    bone.parent.getWorldQuaternion(_pq); _q2.premultiply(_pq.invert()); bone.quaternion.copy(_q2); bone.updateWorldMatrix(false, true)
  }
  function arm(side, T, w, right) {
    const U = BN[side + 'Arm'], F = BN[side + 'ForeArm'], H = BN[side + 'Hand']; if (!U || !F || !H) return
    model.updateWorldMatrix(true, true)
    const S = U.getWorldPosition(new THREE.Vector3()), E0 = F.getWorldPosition(new THREE.Vector3()), H0 = H.getWorldPosition(new THREE.Vector3())
    const a = S.distanceTo(E0), b = E0.distanceTo(H0)
    const d0 = T.clone().sub(S), d = Math.min(d0.length(), (a + b) * 0.985), dir = d0.normalize()
    const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x))
    const pole = new THREE.Vector3(0, -1, 0).addScaledVector(right, 0.55 * (side === 'Left' ? 1 : -1))
    pole.addScaledVector(dir, -pole.dot(dir)).normalize()
    const E = S.clone().addScaledVector(dir, x).addScaledVector(pole, h)
    aim(U, F, E.clone().sub(S), w)
    aim(F, H, T.clone().sub(F.getWorldPosition(new THREE.Vector3())), w)
  }
  const ease = (t) => t * t * (3 - 2 * t)
  const _cp = new THREE.Vector3(), _cq = new THREE.Quaternion(), _wp = new THREE.Vector3()
  function appraiseTick(dt) {
    appr.w += ((appr.on || appr.cards.some((c) => c.t < 1) ? 1 : 0) - appr.w) * Math.min(1, dt * 3)
    cardsG.visible = appr.cards.length > 0
    if (!appr.cards.length) return
    if (!appr.on && appr.clearT > 0 && (appr.clearT -= dt) <= 0) { for (const c of appr.cards) { cardsG.remove(c.g); c.tex.dispose() } appr.cards = []; return }
    // 換下一張：手上那張放到看完那疊，再去拿下一張（放完才拿）
    if (appr.on && appr.want !== appr.cur) {
      const held = appr.cur >= 0 ? appr.cards[appr.cur] : null
      if (held && held.state === 'held' && held.t >= 1) moveCard(held, 'done')
      if ((!held || (held.state === 'done' && held.t >= 1)) && appr.want < appr.cards.length) { appr.cur = appr.want; moveCard(appr.cards[appr.cur], 'held') }
    }
    // 照片位置（模型座標裡內插：拿起來、放下去都走一條往上拱的弧線）
    let reach = 0, active = null
    for (const c of appr.cards) {
      if (c.t < 1) { c.t = Math.min(1, c.t + dt / 0.75); active = c; reach = Math.max(reach, Math.sin(Math.PI * c.t) * 0.9 + (c.state === 'held' ? 1 - c.t : c.t) * 0.1) }
      const k = ease(c.t)
      const p = c.fromP && c.t < 1 ? c.fromP.clone().lerp(c.endP, k).add(new THREE.Vector3(0, Math.sin(Math.PI * k) * 0.08, 0)) : c.endP
      const q = c.fromQ && c.t < 1 ? c.fromQ.clone().slerp(c.endQ, k) : c.endQ
      toParent(p, q, _cp, _cq); c.g.position.copy(_cp); c.g.quaternion.copy(_cq)
    }
    if (appr.w < 0.01) return
    const w = appr.w
    model.updateWorldMatrix(true, true)
    const mq = model.getWorldQuaternion(new THREE.Quaternion()), right = new THREE.Vector3(1, 0, 0).applyQuaternion(mq)
    // 上身前傾：拿、放的時候彎下去（櫃台後緣搆得到），拿著看的時候稍微往前
    const holding = appr.cur >= 0 && appr.cards[appr.cur].state === 'held'
    appr.lean += ((active ? 0.8 * reach : 0) + (holding ? 0.08 : 0) - appr.lean) * Math.min(1, dt * 6)
    bend(BN.Spine, right, appr.lean * 0.4 * w); bend(BN.Spine1, right, appr.lean * 0.35 * w); bend(BN.Spine2, right, appr.lean * 0.25 * w)
    // 手：抓著正在動的那張；沒在動就拿著手上那張；都沒有（剛開始、看完）就放鬆
    const target = active ?? (holding ? appr.cards[appr.cur] : null)
    if (target) {
      const cw = target.g.getWorldPosition(_wp)
      const along = new THREE.Vector3(1, 0, 0).applyQuaternion(target.g.getWorldQuaternion(new THREE.Quaternion()))   // 照片的左右邊
      if (along.dot(right) < 0) along.negate()
      arm('Left', cw.clone().addScaledVector(along, CW_ * 0.48), w, right)
      arm('Right', cw.clone().addScaledVector(along, -CW_ * 0.48), w, right)
    }
    // 頭：看著手上（或正在拿）的那張；點一下：剛拿起來時
    appr.look += ((target ? 1 : 0.4) - appr.look) * Math.min(1, dt * 4)
    const pitch = (0.32 + (active ? 0.25 * reach : 0)) * appr.look * w
    bend(BN.Neck, right, pitch * 0.45); bend(BN.Head, right, pitch * 0.55)
  }

  const hair = createHairSpring(root)   // 沒有髮骨的模型（舊的 Tom）會是 null
  // 2026-12-11 使用者「網頁版她沒有影子」：店裡只有一盞不投影的點光、太陽被屋頂擋住 → 她腳下什麼都沒有，像浮在地上。
  //   加接觸陰影（貼地的柔和暗影，不用陰影貼圖、不吃效能）：身體正下方一大塊＋兩腳各一小塊，腳抬起來就變淡、變大。
  //   ?ksh=0 關掉看原本；?ksh= 濃度倍數
  const contact = (() => {
    const k = +(new URLSearchParams(location.search).get('ksh') ?? 1), hips = root.getObjectByName('Hips')
    const feet = ['Left', 'Right'].map((s) => [root.getObjectByName(s + 'Foot'), root.getObjectByName(s + 'ToeBase')])
    if (!k || !hips || feet.some(([f, t]) => !f || !t)) return null
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d')
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.4, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64)
    const tex = new THREE.CanvasTexture(cv), geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    const mk = () => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.renderOrder = 2; m.name = 'keeper_contact'; m.userData.probeHide = true; parent.add(m); return m }
    const body = mk(), fb = [mk(), mk()], a = new THREE.Vector3(), b = new THREE.Vector3()
    const put = (m, wx, wz, sx, sz, yaw, op) => { a.set(wx, 0, wz); parent.worldToLocal(a); m.position.set(a.x, 0.034, a.z); m.scale.set(sx, 1, sz); m.rotation.y = yaw; m.material.opacity = op * k }   // 店地板頂面在 0.03 m
    return () => {
      const v = model.visible; body.visible = fb[0].visible = fb[1].visible = v; if (!v) return
      const yaw = model.rotation.y
      hips.getWorldPosition(a); put(body, a.x, a.z, 0.62, 0.5, yaw, 0.42)
      feet.forEach(([f, t], i) => {
        f.getWorldPosition(a); t.getWorldPosition(b)
        const lift = Math.max(0, Math.min(1, (Math.min(a.y, b.y + 0.05) - 0.1) / 0.22))   // 腳踝貼地時約 0.08～0.1 m
        const fy = Math.atan2(b.x - a.x, b.z - a.z)
        put(fb[i], (a.x + b.x) / 2, (a.z + b.z) / 2, 0.17 + lift * 0.1, 0.34 + lift * 0.1, fy, 0.6 * (1 - lift))
      })
    }
  })()
  function tick(t, dt, cam, focusItem, camDir) { tick0(t, dt, cam, focusItem, camDir); hair?.update(dt); contact?.() }
  function tick0(t, dt, cam, focusItem, camDir) {
    mixer.update(dt)
    if (!cam && appr.w > 0.01) { model.position.set(pos.x, 0, pos.y); appraiseTick(dt) }
    if (bubbleT > 0) bubbleT -= dt
    bubble.material.opacity += ((bubbleT > 0 ? 1 : 0) - bubble.material.opacity) * Math.min(1, dt * 8)
    bubble.position.set(model.position.x, 2.2, model.position.z)
    if (!cam) { blendAnims(dt, 0); return }   // 首頁、暫停：鏡頭不在玩家身上，不動
    P.set(cam.x, cam.z)
    const here = inStore(P.x, P.y), passage = inPassage(P.x, P.y)
    const dP = pos.distanceTo(P)
    if (!lastP) lastP = P.clone()
    pv.lerp(new THREE.Vector2().subVectors(P, lastP).divideScalar(Math.max(dt, 1e-3)), Math.min(1, dt * 4)); lastP.copy(P)
    pSpeed = pv.length(); stillT = pSpeed < 0.35 ? stillT + dt : 0; sinceSpoke += dt
    // 玩家有沒有在看他（鏡頭方向跟「玩家→老闆」夾角 17 度內、5 公尺內）
    if (camDir && dP < 5) { const tx = pos.x - P.x, tz = pos.y - P.y, l = Math.hypot(tx, tz) * Math.hypot(camDir.x, camDir.z) || 1; lookAtMeT = (tx * camDir.x + tz * camDir.z) / l > 0.955 ? lookAtMeT + dt : 0 } else lookAtMeT = 0

    // 陪逛：每 0.6 秒看一次玩家在哪；離太遠（3 公尺）、貼太近（0.9）或玩家在走、離開 1.8 公尺以上 → 換位置（走路中也可以改路線）
    if (state === 'attend' && engaged && here && (followT -= dt) <= 0) {
      followT = 0.6
      const spot = followSpot()
      if (dP > 3.0 || dP < 0.9 || (pSpeed > 0.5 && dP > 1.8 && spot.distanceTo(pos) > 1.2)) walkTo(spot, () => {})   // 玩家只是在旁邊小動，不跟著一直調位置
    }

    // 走過去招呼時玩家自己走過來了：1.3 公尺內就停（不要走進玩家身上）
    if (path.length && state === 'greet' && dP < 1.3) path = [pos.clone()]
    // 走路：沿著路徑點走，玩家擋在前面就停
    const px0 = pos.x, pz0 = pos.y
    if (path.length) {
      oneOn = false   // 要走了：打招呼之類的動作淡出
      const nx = path[0], d = nx.distanceTo(pos)
      let remain = d; for (let i = 1; i < path.length; i++) remain += path[i].distanceTo(path[i - 1])
      const dir = new THREE.Vector2().subVectors(nx, pos).normalize()
      // 接下來 1 公尺的路會不會擦到玩家（0.55 公尺內）
      const ahead = Math.min(1, d), u = THREE.MathUtils.clamp(new THREE.Vector2().subVectors(P, pos).dot(dir), 0, ahead)
      const blocked = here && P.distanceTo(new THREE.Vector2().copy(pos).addScaledVector(dir, u)) < 0.55
      if (blocked && state === 'attend') { path = []; onArrive = null; vel = 0; followT = 1.5 }   // 陪逛時被玩家擋住＝玩家就在旁邊了，不用走，站著就好
      else if (blocked) { vel = Math.max(0, vel - DECEL * 2 * dt); waitT += dt; if (waitT > 0.8) { waitT = 0; avoid = P.clone(); path = findPath(pos, path[path.length - 1]); avoid = null } }   // 要去別的地方：停一下，再繞過玩家
      else {
        waitT = 0
        const spd = state === 'attend' && dP > 2.4 ? THREE.MathUtils.clamp(pSpeed, 1.5, 2.2) : SPEED   // 陪逛落後就快步跟上（玩家走 4.2 公尺/秒，他最快 2.2，停下來時才追得上，像真人）
        const want = Math.max(0.2, Math.min(spd, Math.sqrt(2 * DECEL * remain)))   // 快到了就慢下來
        vel = vel < want ? Math.min(want, vel + ACCEL * dt) : Math.max(want, vel - DECEL * dt)   // 起步慢慢加速
        const step = Math.min(d, vel * dt); pos.addScaledVector(dir, step)
        faceYaw = Math.atan2(dir.x, dir.y)
        if (d - step < 0.02) path.shift()
        if (!path.length) { vel = 0; const f = onArrive; onArrive = null; f?.() }
      }
    } else {
      vel = 0
      if (state === 'anim') {
        timer -= dt
        if (timer <= 0) { state = 'attend'; oneOn = false; const f = onArrive; onArrive = null; f?.() }
      }
    }
    blendAnims(dt, Math.hypot(pos.x - px0, pos.y - pz0))

    // 玩家正在盯著哪台器材看、看了多久（介紹過的就不再介紹）
    if (focusItem && focusItem !== lastIntro) { if (focusItem === lookItem) lookT += dt; else { lookItem = focusItem; lookT = 0 } } else lookItem = null
    // 各狀態要做什麼
    if (state === 'appraise') faceYaw = homeYaw
    if (!path.length && state !== 'anim' && state !== 'checkout' && state !== 'appraise') {
      if (state === 'home') {
        // 2026-11-28 使用者：「不用跟隨玩家，讓她在前台，偶爾在店裡走來走去」→ 只在櫃台打招呼／道別（講話泡泡），不走過去、不陪逛、不介紹
        if (passage && greeted) { greeted = false; faceTo(P); say(tr('慢走！拍照愉快！'), 2.5) }
        else if (here && !greeted && dP < 9) { greeted = true; faceTo(P); say(tr('歡迎光臨！需要幫忙嗎？'), 3) }
        else {
          if (here) faceTo(P); else faceYaw = homeYaw
          if (here) { const a = THREE.MathUtils.euclideanModulo(faceYaw - homeYaw + Math.PI, Math.PI * 2) - Math.PI; faceYaw = homeYaw + THREE.MathUtils.clamp(a, -1.05, 1.05) }
          if ((idleT -= dt) < 0) {
            idleT = 30 + Math.random() * 40
            if (!(here && counterZone(P.x, P.y))) {   // 玩家在櫃台前就不走開
              const to = strollSpot()
              if (to) { state = 'stroll'; walkTo(to, () => { state = 'browse'; timer = 4 + Math.random() * 5; faceYaw += (Math.random() - 0.5) * 2 }) }
            }
          }
        }
      } else if (state === 'browse') {   // 走到店裡某處，站一下（整理貨架的樣子），再回櫃台
        timer -= dt
        if (timer < 0 || (here && counterZone(P.x, P.y))) goHome()
      } else if (state === 'attend') {
        faceTo(P); timer -= dt
        // 有沒有理他：看著他 0.7 秒、看器材、走到他面前 → 有回應
        if (!engaged && (lookAtMeT > 0.7 || lookItem || (dP < 1.6 && stillT > 0.5 && lookAtMeT > 0.2))) engaged = true
        if (!engaged) ignoreT += dt
        if (lookItem && lookT > 1.2) introduce()
        else if (!engaged && here && ((ignoreT > 1.5 && dP > 3.5) || ignoreT > 7)) {   // 被晾著：走開了，或站著 7 秒都沒看他
          ignored = true; say(tr('好，慢慢看，有需要再叫我！'), 2.5); goHome()
        }   // 盯著某台器材看超過 1.2 秒 → 走過去介紹
        else if (engaged && here && stillT > 2.5 && dP < 3.5 && sinceSpoke > 14 && asks < 3) {   // 玩家停下來了，隔一陣子再問一次（換句話）
          const lines = [tr('歡迎光臨！需要幫忙嗎？'), tr('想拍什麼鳥？我可以幫你挑器材喔！'), tr('慢慢看，有問題隨時問我！')]
          doOnce(asks % 2 ? 'agree' : 'greet_01', lines[asks], () => { timer = 30 }); asks++
        } else if (passage) {
          doOnce('wave_goodbye_02', tr('慢走！拍照愉快！'), () => { greeted = false; ignored = false; lastIntro = null; goHome() })
        } else if (!here) {
          greeted = false; goHome()
        } else if (timer < 0) {
          say(tr('有需要再叫我喔！'), 2.5); goHome()
        }
      }
    }
    // 回櫃台途中玩家走了 → 回到家再重設；走出店外就算下次再來要重新招呼
    if (!here && !passage && state === 'home') { greeted = false; ignored = false }

    // 轉身、位置
    const cy = model.rotation.y, dy = THREE.MathUtils.euclideanModulo(faceYaw - cy + Math.PI, Math.PI * 2) - Math.PI
    model.rotation.y = cy + dy * Math.min(1, TURN * dt)
    model.position.set(pos.x, 0, pos.y)
    appraiseTick(dt)
  }
  return { model, tick, play, checkout, say, appraise, appraiseShow: (i) => { appr.want = Math.min(i, appr.cards.length - 1) }, get appraising() { return appr.on }, get state() { return state }, get anim() { return one && oneW > 0.5 ? one.getClip().name : moveW > 0.5 ? 'walk' : 'idle' }, get engaged() { return engaged }, get ignored() { return ignored }, get moveW() { return moveW }, get path() { return path }, pos, get navGrid() { return { x0, z0, NX, NZ, CELL, home: [home.x, home.z], homeYaw, solid: Array.from(solid).join('') } } }   // navGrid：UE 版（birdwatch-unreal/Tools/irene_grid.py）匯出用
}
