// 第一人稱的手和相機：走路時相機拿在胸前（跟著腳步晃）、右鍵舉到眼前（舉到底就換成觀景窗）、按 E 把相機拿近看背面螢幕調設定。
// 手：models/hand-grip3.glb（女生的右手；ChatGPT 先畫手真的握單眼、再把相機拿掉 → Tripo），整隻手跟著相機動
// 相機：models/camera/body-*.glb＋lens-*.glb（tools/make-camera.py；卡口中心＝原點、鏡頭朝 -Z、背面螢幕朝 +Z）
// 只用右手拿相機：手指是 Tripo 生出來的真實握法（中指到小指繞握把前面、食指在快門、拇指在背面）。
// 整組掛在玩家鏡頭底下，放在 layer 3：拍照、測光的鏡頭不畫這層。
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { loadOnce } from './glb-once.js'

export const VM_LAYER = 3
const VER = new URL(import.meta.url).searchParams.get('v') ?? ''
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/'))
const load = (p) => loadOnce(p).then((g) => g.scene)   // 12-14 跟相機行、山頂小屋共用下載（glb-once.js）
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const { clamp, lerp, smoothstep: ss } = THREE.MathUtils
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))

// 鏡頭：長度（公尺，含遮光罩前的鏡身）、半徑；左手托的位置跟著它
// S：左手托的那一段的半徑（600mm 大砲後段比較細，前面才變粗）
const LENS = { l1: { L: 0.062, R: 0.033, S: 0.033 }, l2: { L: 0.145, R: 0.04, S: 0.04 }, l3: { L: 0.193, R: 0.047, S: 0.047 }, l4: { L: 0.26, R: 0.0525, S: 0.0525 }, l5: { L: 0.448, R: 0.084, S: 0.051 } }

// 相機（卡口中心）在三種狀態的位置／角度（鏡頭座標：x 右、y 上、-z 前）
const POSES = {
  carry: { p: V(0.095, -0.105, -0.28), r: new THREE.Euler(-0.18, 0.05, 0) },   // 照 ChatGPT 畫的參考圖（models/raw/ref/pov-camera-ref.png）：右下角、正正的背面朝玩家、稍微往前傾、底部被畫面切到
  raise: { p: V(0.0, -0.052, -0.085), r: new THREE.Euler(0, 0, 0) },            // 觀景窗貼在眼睛前
  view: { p: V(0.006, 0.03, -0.185), r: new THREE.Euler(0.3, 0, 0) },           // 拿近、往上翻一點，背面螢幕在畫面正中間
}

export async function createViewmodel(camera) {
  const root = new THREE.Group()
  camera.add(root)
  const [handModel, ...cams] = await Promise.all(['models/hand-grip3.glb', 'models/camera/body-b1.glb', 'models/camera/body-b2.glb', 'models/camera/body-b3.glb',
    'models/camera/lens-l1.glb', 'models/camera/lens-l2.glb', 'models/camera/lens-l3.glb', 'models/camera/lens-l4.glb', 'models/camera/lens-l5.glb'].map(load))
  const bodies = { b1: cams[0], b2: cams[1], b3: cams[2] }, lenses = { l1: cams[3], l2: cams[4], l3: cams[5], l4: cams[6], l5: cams[7] }
  const camRig = new THREE.Group()
  root.add(camRig)
  for (const m of [...Object.values(bodies), ...Object.values(lenses)]) { m.visible = false; camRig.add(m) }
  // 手模型（第三版在下面）。
  // 第一版是手拿相機一起生成再把相機刪掉，手掌貼握把那一大片跟著被刪，只剩一條手指搭在機頂，看起來很怪。
  // 對齊在這裡做（fit：位置、角度、大小），手包住我們機身右邊的握把
  const hand = new THREE.Group(), fit = new THREE.Group()
  fit.add(handModel); hand.add(fit)
  // 2026-11-09 第三版（使用者：要女生的手、四指在前拿機身、拇指在後、不要綠色外套）：ChatGPT 先畫女生手真的握單眼，再叫它把相機拿掉
  // （手勢不變）→ Tripo → models/hand-grip3.glb。對齊照手自己的幾何算：拇指尖→四指指尖＝機身背面→正面、掌心→指縫＝右→左，指縫中心放在握把中間
  fit.quaternion.set(0.0712, 0.8366, 0.3686, 0.3989)
  fit.position.set(0.2205, -0.1771, -0.0765); fit.scale.setScalar(0.3)
  camRig.add(hand)
  const onLayer = (r) => r.traverse((o) => {
    o.layers.set(VM_LAYER)
    if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false }
  })
  onLayer(root)
  // 2026-12-15 打電話時右手拿的手機（使用者：打電話要有手拿的模型、相機收起來）：ChatGPT 畫「右手握著黑螢幕手機」的正面圖
  // （models/raw/ref/phone-hand-front.png）→ Tripo → tools/phone-hand/tripo1.py、tripo2.py 減面、把螢幕轉正壓平 → models/phone-hand.glb。
  // 模型原點＝螢幕畫面中心、+Z 朝玩家、真實大小（公尺）。螢幕上的通話畫面是網頁元素（phone.js，iPad 要能打字），
  // 這裡每一幀把螢幕四個角投影成畫面座標交給它對齊（phoneQuad）：手機怎麼動、怎麼轉，畫面都貼在玻璃上。
  // PHONE：畫面（不含黑邊）的高＝tripo2.py 印出來的 screen.h；寬照網頁那邊的比例 248:550（量到的是 0.06335，差 0.03 公釐）
  const PHONE = { w: 0.14043 * 248 / 550, h: 0.14043 }
  const phoneRig = new THREE.Group(); phoneRig.visible = false; phoneRig.rotation.order = 'ZXY'
  root.add(phoneRig)
  let phoneReady = false, skin = null
  load('models/phone-hand.glb').then((m) => {   // 不擋進場；載不到就沿用沒有手的手機介面
    onLayer(m)
    m.traverse((o) => { if (o.isMesh && o.material.map) { skin = o.material; skin.normalScale.set(0.5, 0.5); skin.emissiveMap = skin.map; skin.emissive.setRGB(0, 0, 0) } })
    phoneRig.add(m); phoneReady = true
  }).catch((e) => console.warn('phone-hand', e))
  // 晚上在戶外：手電筒照不到拿在旁邊的手（整隻黑掉），用手機螢幕的光把手照亮一點（k＝手電筒開的程度；店裡晚上另外有 setFill 的補光）
  const setGlow = (k) => { if (skin) skin.emissive.setRGB(0.21 * k, 0.25 * k, 0.24 * k) }
  // 手和相機用自己的鏡頭畫（視角固定 62 度、近平面 1 公分）：玩家的鏡頭會跟著焦段變焦，手如果用同一個鏡頭畫，
  // 舉起／放下相機時會被放大成一大片。畫完世界之後清掉深度、再用這個鏡頭只畫 layer 3（也不會插進牆壁裡）
  camera.layers.disable(VM_LAYER)
  // 12-08 使用者「晚上在店裡，手跟相機也要補光」：只有 layer 3（手和相機）照得到的補光（環境光＋從頭頂前方的平行光），白天＝0
  const qs = new URLSearchParams(location.search), FILL_TINT = new THREE.Color(1.0, 0.9, 0.74)
  const fillA = new THREE.AmbientLight(FILL_TINT, 0), fillD = new THREE.DirectionalLight(FILL_TINT, 0)
  fillD.position.set(0.3, 1.2, 0.6); fillD.target.position.set(0, -0.2, -0.6); camera.add(fillA, fillD, fillD.target)
  for (const l of [fillA, fillD]) l.layers.set(VM_LAYER)
  const FILL_A = +(qs.get('vmfa') ?? 0.9), FILL_D = +(qs.get('vmfd') ?? 1.2)
  const setFill = (k) => { fillA.intensity = FILL_A * k; fillD.intensity = FILL_D * k }
  const vmCam = new THREE.PerspectiveCamera(62, camera.aspect, 0.01, 10)
  vmCam.layers.set(VM_LAYER)
  let litN = -1
  function render(renderer, scene) {
    if (!root.visible) return
    // 燈光也要在 layer 3，這個鏡頭才照得到（three.js 的燈光會看圖層）；燈的數量變了（點光源）再補一次
    if (litN !== scene.children.length) { litN = scene.children.length; scene.traverse((o) => { if (o.isLight) o.layers.enable(VM_LAYER) }) }
    camera.updateMatrixWorld()
    camera.getWorldPosition(vmCam.position); camera.getWorldQuaternion(vmCam.quaternion)
    if (vmCam.aspect !== camera.aspect) { vmCam.aspect = camera.aspect; vmCam.updateProjectionMatrix() }
    const ac = renderer.autoClear, su = renderer.shadowMap.autoUpdate
    renderer.autoClear = false; renderer.shadowMap.autoUpdate = false
    renderer.clearDepth(); renderer.render(scene, vmCam)
    renderer.autoClear = ac; renderer.shadowMap.autoUpdate = su
  }
  // 背面螢幕、銘牌的材質換成畫布貼圖（設定介面、機身名稱）
  const screens = {}
  for (const [id, b] of Object.entries(bodies)) b.traverse((o) => { if (o.isMesh && o.material.name === 'Screen') screens[id] = o })

  /* ---------- 姿勢 ---------- */
  const st = { raise: 0, view: 0, stow: 0, phone: 0, rect: null, bob: 0, sway: V(), lastYaw: 0, lastPitch: 0, body: 'b1', lens: 'l1' }
  // 手是對 b2 機身做的（握把右緣 W1＝0.082）：其他機身左右挪；再往外、往前一點，手指才不會陷進我們比較厚的握把
  const W1 = { b1: 0.072, b2: 0.082, b3: 0.086 }
  const tune = { hand: V(0.006, 0, -0.005) }
  function setGear(body, lens) {
    st.body = body; st.lens = lens
    hand.position.copy(tune.hand).add(V(W1[body] - W1.b2, 0, 0))
    for (const [k, m] of Object.entries(bodies)) m.visible = k === body
    for (const [k, m] of Object.entries(lenses)) m.visible = k === lens
  }
  const pose = new THREE.Object3D()
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = V()
  function update(dt, { raise = 0, view = 0, speed = 0, t = 0, phone = 0, stow = false, phoneRect = null } = {}) {
    st.raise = damp(st.raise, raise, 14, dt); st.view = damp(st.view, view, 9, dt)
    // 2026-12-15 打電話：同一隻右手 → 相機先放下（stow，掛在胸前、出畫面），手機才拿上來；掛斷反過來，手機先下去、相機再拿回來
    st.rectT = phoneRect ?? st.rectT   // 手機最後要到的位置（fingerMask 用它算手指遮罩）
    if (phoneRect) { const r = st.rect; if (!r || st.phone < 0.01) st.rect = { ...phoneRect }; else for (const k of ['cx', 'cy', 'h']) { r[k] = damp(r[k], phoneRect[k], 16, dt); if (Math.abs(r[k] - phoneRect[k]) < 0.4) r[k] = phoneRect[k] } }
    const want = phone && phoneReady && st.rect ? 1 : 0
    const keep = stow && phoneReady   // 2026-12-25 手機只是暫時收著（看圖鑑）：相機先不要拿回來，闔上書直接把手機拿上來
    st.stow = damp(st.stow, want || keep || st.phone > 0.2 ? 1 : 0, want ? 12 : 7, dt)
    st.phone = damp(st.phone, want && st.stow > 0.7 ? 1 : 0, want ? 9 : 13, dt); if (!want && st.phone < 0.004) st.phone = 0
    // 舉到眼前（85%）就換成觀景窗，相機那組不畫：觀景窗裡不會看到手指、相機；收起來到底也不畫
    camRig.visible = st.raise < 0.85 && st.stow < 0.985
    phoneRig.visible = st.phone > 0
    root.visible = camRig.visible || phoneRig.visible
    if (!root.visible) return
    // 走路晃：跟著步伐上下、左右晃；舉起來或看螢幕時不太晃
    st.bob += dt * (speed > 0.3 ? 5 + speed * 0.7 : 0)
    const amp = clamp(speed / 4, 0, 1.6) * (1 - st.raise) * (1 - st.view)
    const breathe = Math.sin(t * 1.3) * 0.003
    // 鏡頭轉動時，手和相機落後一點（慣性）
    const e = camera.rotation, dyaw = Math.atan2(Math.sin(e.y - st.lastYaw), Math.cos(e.y - st.lastYaw)), dpit = (e.x - st.lastPitch)   // 轉過 ±180° 那條線不要算成轉一大圈
    st.lastYaw = e.y; st.lastPitch = e.x
    st.sway.x = damp(st.sway.x, clamp(-dyaw / Math.max(dt, 1e-3) * 0.012, -0.05, 0.05), 8, dt)
    st.sway.y = damp(st.sway.y, clamp(-dpit / Math.max(dt, 1e-3) * 0.012, -0.05, 0.05), 8, dt)
    // 三個姿勢混合
    const A = POSES.carry, B = POSES.raise, C = POSES.view
    pose.position.copy(A.p).lerp(B.p, st.raise).lerp(C.p, st.view)
    qa.setFromEuler(A.r).slerp(qb.setFromEuler(B.r), st.raise).slerp(_q.setFromEuler(C.r), st.view)
    pose.quaternion.copy(qa)
    pose.position.x += Math.sin(st.bob) * 0.006 * amp + st.sway.x * (1 - st.raise)
    pose.position.y += -Math.abs(Math.cos(st.bob)) * 0.007 * amp + breathe + st.sway.y * (1 - st.raise)
    // 長鏡頭比較重：拿著的時候往下垂一點
    const Ln = LENS[st.lens]
    pose.position.y -= (Ln.L - 0.06) * 0.06 * (1 - st.raise) * (1 - st.view)
    if (st.stow > 0.001) { const k = st.stow * st.stow * (3 - 2 * st.stow); pose.position.y -= 0.34 * k; pose.position.x += 0.05 * k; pose.quaternion.multiply(_q.setFromEuler(_e.set(-0.5 * k, 0, -0.25 * k))) }
    camRig.position.copy(pose.position); camRig.quaternion.copy(pose.quaternion)
    if (phoneRig.visible) placePhone(Math.sin(st.bob) * 0.0026 * amp + st.sway.x * 0.5, -Math.abs(Math.cos(st.bob)) * 0.0026 * amp + st.sway.y * 0.5)
  }
  // 手機擺在哪：phone.js 給「畫面要在螢幕上的哪裡」（st.rect：中心 cx、cy 和高度 h，CSS px），這裡換成鏡頭座標。
  // 螢幕正對鏡頭軸（跟感覺圖一樣正正的）→ 投影出來就是不變形的長方形、大小剛好 1:1，字才清楚；
  // 拿上來／放下去（st.phone 0→1）從右下角帶一點旋轉進場，走路、轉頭時跟著晃一點（小於 0.3 px 就當作沒動，靜止時畫面對齊整數像素）
  const quad = new Float64Array(8)
  function placePhone(sx, sy) {
    const R = st.rect, W = innerWidth, H = innerHeight, T = Math.tan(THREE.MathUtils.degToRad(vmCam.fov / 2))
    const u = PHONE.h / R.h, d = H * u / (2 * T)   // u：一個 CSS px 在手機那個深度是幾公尺；d：手機離眼睛多遠（真實大小的手機，iPad 上大約 22 公分）
    const k = st.phone * st.phone * (3 - 2 * st.phone), drop = 1 - k
    if (Math.abs(sx) < 0.3 * u) sx = 0
    if (Math.abs(sy) < 0.3 * u) sy = 0
    phoneRig.position.set((R.cx - W / 2 + drop * 90) * u + sx, (H / 2 - R.cy - drop * (H - R.cy + R.h * 0.5 + 90)) * u + sy, -d)
    phoneRig.rotation.set(-0.5 * drop, 0.3 * drop, -0.42 * drop)
    phoneRig.updateMatrix()
    const hw = PHONE.w / 2, hh = PHONE.h / 2
    for (let i = 0; i < 4; i++) {   // 左上、右上、右下、左下
      _v.set(i === 1 || i === 2 ? hw : -hw, i < 2 ? hh : -hh, 0).applyMatrix4(phoneRig.matrix)
      quad[i * 2] = W / 2 + _v.x / (-_v.z * T) * H / 2; quad[i * 2 + 1] = H / 2 - _v.y / (-_v.z * T) * H / 2
    }
  }
  // 2026-12-15 使用者：「手拿手機，那個介面會擋到手指」。通話畫面是疊在遊戲畫面上面的網頁元素，握著手機的四根指尖繞到螢幕正面那一小段
  // 被它整片蓋掉，看起來像手指被螢幕邊切平。→ 量出「手指蓋到畫面的哪裡」，做成遮罩交給 phone.js 把介面那幾塊挖掉，底下 3D 的手指就露出來。
  // 做法：手機擺到拿好的位置，用同一個鏡頭只對著螢幕那一塊（setViewOffset）畫一次，只留「比玻璃高出來」的面（＝指尖）；
  // 手和手機一起動、相對位置不變，所以只有視窗大小或手機位置變了才重算（不是每一幀）。邊緣抹開一點：介面在指尖旁邊淡出、露出黑玻璃，像指尖的影子。
  const MASK_S = 2, MW = 248 * MASK_S, MH = 550 * MASK_S
  const maskMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { inv: { value: new THREE.Matrix4() }, hw: { value: PHONE.w / 2 }, hh: { value: PHONE.h / 2 } },
    vertexShader: 'uniform mat4 inv; varying vec3 lp; void main() { vec4 w = modelMatrix * vec4(position, 1.0); lp = (inv * w).xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    // 畫面範圍外、只高出一點點的是手機殼的邊框（斜著看會投影進畫面一兩個像素），不算手指
    fragmentShader: 'uniform float hw; uniform float hh; varying vec3 lp; void main() { bool outside = abs(lp.x) > hw || abs(lp.y) > hh; if (lp.z < 0.0008 || (outside && lp.z < 0.003)) discard; gl_FragColor = vec4(1.0); }',
  })
  const maskCam = new THREE.PerspectiveCamera(62, 1, 0.01, 10); maskCam.layers.set(VM_LAYER)
  let maskRT = null, maskKey = '', maskOut = null, maskWait = '', maskN = 0
  const blur = (src, dst, w, h, r, horiz) => {   // 一個方向的平均（連做兩輪接近高斯）
    const n = horiz ? w : h, m = horiz ? h : w, step = horiz ? 1 : w, line = horiz ? w : 1, k = 1 / (2 * r + 1)
    for (let j = 0; j < m; j++) {
      const o = j * line; let acc = 0
      for (let i = -r; i <= r; i++) acc += src[o + Math.min(n - 1, Math.max(0, i)) * step]
      for (let i = 0; i < n; i++) { dst[o + i * step] = acc * k; acc += src[o + Math.min(n - 1, i + r + 1) * step] - src[o + Math.max(0, i - r) * step] }
    }
  }
  function fingerMask(renderer, scene) {
    const R = st.rectT
    if (!phoneReady || !R) return null
    const W = innerWidth, H = innerHeight, key = `${W}|${H}|${R.cx.toFixed(1)}|${R.cy.toFixed(1)}|${R.h.toFixed(1)}`
    if (key === maskKey) return maskOut
    // 螢幕鍵盤升起、視窗拉大小時位置會連續變好幾次：等它停住 3 幀才重算（一次約 30 毫秒），中間沿用舊的；第一次直接算
    if (maskOut && (key !== maskWait || ++maskN < 3)) { if (key !== maskWait) { maskWait = key; maskN = 0 } return maskOut }
    maskKey = key
    maskRT ??= new THREE.WebGLRenderTarget(MW, MH, { depthBuffer: true })
    // 手機擺到「拿好不動」的位置（跟 placePhone 的 drop＝0 一樣）
    const keep = { p: phoneRig.position.clone(), q: phoneRig.quaternion.clone(), pv: phoneRig.visible, cv: camRig.visible, rv: root.visible, bg: scene.background, om: scene.overrideMaterial }
    const T = Math.tan(THREE.MathUtils.degToRad(vmCam.fov / 2)), u = PHONE.h / R.h, d = H * u / (2 * T)
    phoneRig.position.set((R.cx - W / 2) * u, (H / 2 - R.cy) * u, -d); phoneRig.rotation.set(0, 0, 0)
    phoneRig.visible = true; camRig.visible = false; root.visible = true
    camera.updateMatrixWorld(true)
    maskMat.uniforms.inv.value.copy(phoneRig.matrixWorld).invert()
    camera.getWorldPosition(maskCam.position); camera.getWorldQuaternion(maskCam.quaternion)
    const sw = R.h * 248 / 550
    maskCam.aspect = W / H; maskCam.setViewOffset(W, H, R.cx - sw / 2, R.cy - R.h / 2, sw, R.h); maskCam.updateMatrixWorld(true)
    const rt0 = renderer.getRenderTarget(), ac = renderer.autoClear, su = renderer.shadowMap.autoUpdate, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha()
    scene.background = null; scene.overrideMaterial = maskMat
    renderer.autoClear = true; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(maskRT); renderer.setClearColor(0x000000, 0); renderer.clear()
    renderer.render(scene, maskCam)
    const px = new Uint8Array(MW * MH * 4); renderer.readRenderTargetPixels(maskRT, 0, 0, MW, MH, px)
    renderer.setRenderTarget(rt0); renderer.setClearColor(cc, ca); renderer.autoClear = ac; renderer.shadowMap.autoUpdate = su
    scene.background = keep.bg; scene.overrideMaterial = keep.om
    phoneRig.position.copy(keep.p); phoneRig.quaternion.copy(keep.q); phoneRig.visible = keep.pv; camRig.visible = keep.cv; root.visible = keep.rv
    camera.updateMatrixWorld(true)
    // 讀回來的是下面那排在前 → 翻成上面在前；f＝這一格有沒有手指
    const f = new Float32Array(MW * MH), g = new Float32Array(MW * MH); let n = 0
    for (let y = 0; y < MH; y++) for (let x = 0, o = (MH - 1 - y) * MW * 4, t = y * MW; x < MW; x++) if (px[o + x * 4 + 3] > 127) { f[t + x] = 1; n++ }
    const alpha = new Uint8ClampedArray(MW * MH).fill(255)
    if (n) {
      const src = Float32Array.from(f)
      for (let k = 0; k < 2; k++) { blur(src, g, MW, MH, 3, true); blur(g, src, MW, MH, 3, false) }
      for (let i = 0; i < alpha.length; i++) { const v = Math.min(1, Math.max(0, (src[i] - 0.04) / 0.38)); alpha[i] = f[i] ? 0 : 255 * (1 - v * v * (3 - 2 * v)) }
    }
    maskOut = { w: MW, h: MH, alpha, covered: n / (MW * MH) }
    return maskOut
  }
  // 五稜鏡正面的銘牌：機身型號（白字）
  for (const [id, b] of Object.entries(bodies)) b.traverse((o) => {
    if (!o.isMesh || o.material.name !== 'Name') return
    const c = document.createElement('canvas'); c.width = 512; c.height = 128
    const g = c.getContext('2d'); g.fillStyle = '#0b0b0c'; g.fillRect(0, 0, 512, 128)
    g.translate(512, 0); g.scale(-1, 1)   // 銘牌的 UV 是從背面看的左右，從正面看要左右翻
    g.fillStyle = '#e9e9e4'; g.font = 'bold 74px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText({ b1: 'LARK 100', b2: 'KESTREL 500', b3: 'FALCON 9' }[id], 256, 66)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false
    o.material = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 })
  })
  // 背面螢幕：貼上相機設定畫面的畫布（camera.js 畫的），自己發光
  function setScreenTexture(tex) {
    for (const m of Object.values(screens)) m.material = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.22, metalness: 0 })
  }
  // 鏡頭被程式直接搬走（首頁 ↔ 遊戲）時呼叫：不要把這一跳當成甩頭、跑步，手才不會一進遊戲就晃
  function snap() { st.lastYaw = camera.rotation.y; st.lastPitch = camera.rotation.x; st.sway.set(0, 0, 0); st.bob = 0 }
  const vm = { root, camRig, hand, fit, handModel, bodies, lenses, screens, tune, setGear, update, render, setFill, st, POSES, setScreenTexture, snap, get screen() { return screens[st.body] },
    phoneRig, PHONE, setGlow, get phoneReady() { return phoneReady }, phoneQuad: () => (phoneRig.visible ? quad : null), fingerMask }
  window.__vm = vm
  return vm
}
