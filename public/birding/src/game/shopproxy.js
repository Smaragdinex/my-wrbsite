// 2026-12-14 相機行 FPS（使用者：「希望他能載入快速」；量到出生點只有 14 FPS）
// 量法（tools/record/loadtime.mjs＋EVAL）：店本身畫一格只要 13.6 ms，整個畫面 60～77 ms——貴的是透過窗戶、天窗、玻璃帶看出去的整座公園（2800 萬個三角形、1600 次 draw call）。
// 從店裡看出去只看得到遠景（窗都在高處／玻璃帶外面就是樹和山），所以：人在店裡時，外面改成一張 360° 全景（立方體貼圖），
// 貼在店外一顆大球的內面；真的公園那一格不畫（每一格畫之前藏、畫完放回，不跟 LOD／遮擋剔除那些搶 visible）。
// 全景從店中央、眼睛高度拍：每一格拍一面（6 格拍完一輪），在店裡每 20 秒重拍一次（時段、天氣會變）；人在門口外面時先拍好，進門就換。
// 顏色跟主畫面一樣：拍的時候把貼圖標成「XR」（world.js render 的同一招），存的就是色調映射、sRGB 編碼過的顏色，球的材質原樣輸出。
// 2026-12-16 使用者：「改成光線變了才重拍」——以前每 20 秒固定重拍（六格連續各多畫一個方向的公園）。現在：光線沒變就不拍；
//   光線慢慢變（時間走）累積超過 SOFT 才拍一輪，六面分散開來一面一面拍；跳時間、天氣大變照舊整張立刻重拍。
//   剛進場那張拍的時候植物、遠景可能還沒到齊 → SETTLE 秒後補拍一輪。?shopevery=20 回到固定秒數（對照用）
// ?shopproxy=0 關掉（對照用）
import * as THREE from 'three'
import { STORE, inStoreXZ, supportAt } from '../layout.js'

export function createShopProxy(renderer, scene, storeGroup, { size = 768, radius = 38, every = +(new URLSearchParams(location.search).get('shopevery') ?? 0), sync = null } = {}) {
  const SOFT = 0.07, JUMP = every ? 0.06 : 0.15, SETTLE = 25, GAP = every ? 0 : 0.3   // GAP＝兩面之間隔幾秒。SOFT 0.07：量過（tools/memwalk/shopstale.js）白天走一小時遊戲時間約 0.07，新舊全景平均色差 < 0.6／255，看不出來
  const off = typeof location !== 'undefined' && /[?&]shopproxy=0/.test(location.search)
  const floorY = supportAt(STORE.CX, 0, 1e6).y
  const DOOR_R = 8
  const C = new THREE.Vector3(STORE.CX, floorY + 1.65, 0)
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false })
  rt.texture.colorSpace = THREE.SRGBColorSpace
  const cc = new THREE.CubeCamera(0.3, 4000, rt)
  cc.coordinateSystem = renderer.coordinateSystem; cc.updateCoordinateSystem()   // 六台子相機的朝向（平常在 CubeCamera.update 裡設；這裡一格拍一面，自己叫）
  cc.position.copy(C); cc.updateMatrixWorld(true)
  const mat = new THREE.ShaderMaterial({
    uniforms: { cube: { value: rt.texture }, C: { value: C }, F: { value: new THREE.Vector3(1, 1, 1) } },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform samplerCube cube; uniform vec3 C, F; varying vec3 vW; void main() { gl_FragColor = vec4(textureCube(cube, normalize(vW - C) * F).rgb, 1.0); }',
    side: THREE.BackSide, depthWrite: true, fog: false, toneMapped: false,
  })
  const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 32), mat)
  ball.name = 'shopProxy'; ball.position.copy(C); ball.frustumCulled = false; ball.visible = false; ball.userData.noMerge = true
  scene.add(ball)

  // 場景最上層的東西：屬於店（店的群組、子孫的網格原點在店裡、燈）→ 照畫；其他＝店外，在店裡時不畫
  const kind = new WeakMap(), _p = new THREE.Vector3()
  const isShop = (o) => {
    let k = kind.get(o)
    if (k === undefined) {
      k = o === storeGroup || o === ball || o.isLight || o.isCamera
      if (!k) o.traverse((m) => { if (!k && (m.isMesh || m.isPoints || m.isSprite)) { m.getWorldPosition(_p); if (inStoreXZ(_p.x, _p.z, 3)) k = true } })
      kind.set(o, k)
    }
    return k
  }
  const hidden = []
  // 光線的指紋：霧色＋最上層平行光／半球光的強度和顏色（換時段、天氣、休息跳時間都會變）。拍的時候記下來，差太多就整張重拍
  const sig = () => { let v = scene.fog ? scene.fog.color.r + scene.fog.color.g + scene.fog.color.b : 0; for (const o of scene.children) if (o.isDirectionalLight || o.isHemisphereLight) v += o.intensity * (o.color.r + o.color.g + o.color.b) + (o.groundColor ? o.groundColor.r + o.groundColor.g + o.groundColor.b : 0); return v }
  let shotSig = -1
  // 比 sig() 細：霧色、霧濃度、每盞燈的顏色、太陽方向分開比（加總會互相抵消）；回傳跟上次拍的差最多的那一項
  let shotVec = null; const _d = new THREE.Vector3()
  const vec = () => { const v = [], f = scene.fog; if (f) v.push([f.color.r, f.color.g, f.color.b], [(f.density ?? 0) * 100])
    for (const o of scene.children) if (o.isDirectionalLight || o.isHemisphereLight) { const I = o.intensity; v.push([I * o.color.r, I * o.color.g, I * o.color.b]); if (o.groundColor) v.push([I * o.groundColor.r, I * o.groundColor.g, I * o.groundColor.b]); if (o.isDirectionalLight && I > 0.05) { _d.copy(o.position).sub(o.target.position).normalize(); v.push([_d.x / 3, _d.y / 3, _d.z / 3, 1]) } else if (o.isDirectionalLight) v.push([0, 0, 0, 1]) }
    return v }
  const drift = () => { const a = vec(), b = shotVec; if (!b || a.length !== b.length) return 1; let m = 0
    for (let i = 0; i < a.length; i++) { let top = 0.15, d = 0; for (let k = 0; k < a[i].length; k++) { top = Math.max(top, a[i][k], b[i][k]); d = Math.max(d, Math.abs(a[i][k] - b[i][k])) } m = Math.max(m, d / top) } return m }
  let settled = false, gapT = 0, gap = GAP
  let face = 6, ready = false, age = 1e9, lastT = performance.now()
  // 拍一面：店藏起來、外面照常；跟主畫面同樣的輸出（XR 標記）
  // sync＝world.lodSync：植物 LOD 只留主鏡頭視野裡的那幾株（lod.js 視錐剔除），拍每一面前先照那一面的相機重排、拍完排回主鏡頭
  function shoot(f, main) {
    const prevRT = renderer.getRenderTarget(), prevXR = renderer.xr.enabled
    renderer.xr.enabled = false
    const sv = storeGroup.visible; storeGroup.visible = false; ball.visible = false
    const cam = cc.children[f]
    if (f === 0) { shotSig = sig(); shotVec = vec() }
    sync?.(cam)
    rt.isXRRenderTarget = true
    try { renderer.setRenderTarget(rt, f); renderer.render(scene, cam) } finally { rt.isXRRenderTarget = false; renderer.setRenderTarget(prevRT); renderer.xr.enabled = prevXR; storeGroup.visible = sv; if (main) sync?.(main) }
  }
  const st = { inside: false, near: false, ready: false, shots: 0, rounds: 0, drift: 0, off }
  return {
    drift, st, ball, rt, storeGroup,
    shootAll(main) { for (let f = 0; f < 6; f++) shoot(f, f === 5 ? main : null); ready = st.ready = true; face = 6; age = 0; settled = true },   // 測試用
    // world.render 之前：判斷在不在店裡、該不該拍、把店外藏起來
    begin(cam) {
      if (st.off) return
      const now = performance.now(), dt = Math.min(1, (now - lastT) / 1000); lastT = now; age += dt
      const p = cam.position
      const inside = inStoreXZ(p.x, p.z, -0.5) && p.y < floorY + 8 && Math.hypot(p.x - STORE.X0, p.z) > DOOR_R   // 門口附近：門外的花園太近，全景對不上 → 照真的畫
      const near = !inside && Math.hypot(p.x - STORE.X0, p.z) < 22 && p.y < floorY + 8   // 門口外面：進門前先拍好
      st.inside = inside; st.near = near
      const now2 = sig(), jump = ready && Math.abs(now2 - shotSig) > JUMP * Math.max(0.2, shotSig)
      if (inside && jump) { ready = st.ready = false; face = 6 }                                     // 光線變很多（跳時間、天氣大變）：整張重拍，不然窗外還是白天
      if (!inside && !near && face < 6) { face = 6; shotVec = null }                   // 拍到一半就走遠了：不在外面白拍，下次靠近整輪重來
      if ((inside || near) && face >= 6 && ready) {
        let again = false
        if (every) again = age > every
        else if (!settled && age > SETTLE) again = settled = true
        else if (age > 2) { const d = st.drift = drift(); again = d > (age > 10 ? SOFT : 0.25); gap = d > 0.25 ? 0 : GAP }   // 差很多（離開很久才回來）：連續六格拍完，進門前就要好
        if (again) { face = 0; age = 0; st.rounds++ }
      } else if ((inside || near) && !ready && face >= 6) { face = 0; age = 0; st.rounds++ }
      if (face < 6) {
        if (inside && !ready) { while (face < 6) shoot(face++, face === 6 ? cam : null) }   // 一進來（例如出生點）還沒有全景：一次拍完
        else if ((gapT += dt) >= (ready ? gap : 0)) { gapT = 0; shoot(face++, cam); st.shots++ }
        if (face >= 6) ready = st.ready = true
      }
      if (!inside || !ready) return
      ball.visible = true
      for (const o of scene.children) if (o.visible && !isShop(o)) { o.visible = false; hidden.push(o) }
    },
    end() {
      for (const o of hidden) o.visible = true
      hidden.length = 0; ball.visible = false
    },
  }
}
