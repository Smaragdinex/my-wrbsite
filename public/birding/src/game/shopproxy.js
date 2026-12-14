// 2026-12-14 相機行 FPS（使用者：「希望他能載入快速」；量到出生點只有 14 FPS）
// 量法（tools/record/loadtime.mjs＋EVAL）：店本身畫一格只要 13.6 ms，整個畫面 60～77 ms——貴的是透過窗戶、天窗、玻璃帶看出去的整座公園（2800 萬個三角形、1600 次 draw call）。
// 從店裡看出去只看得到遠景（窗都在高處／玻璃帶外面就是樹和山），所以：人在店裡時，外面改成一張 360° 全景（立方體貼圖），
// 貼在店外一顆大球的內面；真的公園那一格不畫（每一格畫之前藏、畫完放回，不跟 LOD／遮擋剔除那些搶 visible）。
// 全景從店中央、眼睛高度拍：每一格拍一面（6 格拍完一輪），在店裡每 20 秒重拍一次（時段、天氣會變）；人在門口外面時先拍好，進門就換。
// 顏色跟主畫面一樣：拍的時候把貼圖標成「XR」（world.js render 的同一招），存的就是色調映射、sRGB 編碼過的顏色，球的材質原樣輸出。
// ?shopproxy=0 關掉（對照用）
import * as THREE from 'three'
import { STORE, inStoreXZ, supportAt } from '../layout.js'

export function createShopProxy(renderer, scene, storeGroup, { size = 768, radius = 38, every = 20, sync = null } = {}) {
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
  let face = 6, ready = false, age = 1e9, lastT = performance.now()
  // 拍一面：店藏起來、外面照常；跟主畫面同樣的輸出（XR 標記）
  // sync＝world.lodSync：植物 LOD 只留主鏡頭視野裡的那幾株（lod.js 視錐剔除），拍每一面前先照那一面的相機重排、拍完排回主鏡頭
  function shoot(f, main) {
    const prevRT = renderer.getRenderTarget(), prevXR = renderer.xr.enabled
    renderer.xr.enabled = false
    const sv = storeGroup.visible; storeGroup.visible = false; ball.visible = false
    const cam = cc.children[f]
    if (f === 0) shotSig = sig()
    sync?.(cam)
    rt.isXRRenderTarget = true
    try { renderer.setRenderTarget(rt, f); renderer.render(scene, cam) } finally { rt.isXRRenderTarget = false; renderer.setRenderTarget(prevRT); renderer.xr.enabled = prevXR; storeGroup.visible = sv; if (main) sync?.(main) }
  }
  const st = { inside: false, near: false, ready: false, shots: 0, off }
  return {
    st, ball, rt, storeGroup,
    shootAll(main) { for (let f = 0; f < 6; f++) shoot(f, f === 5 ? main : null); ready = st.ready = true; face = 6; age = 0 },   // 測試用
    // world.render 之前：判斷在不在店裡、該不該拍、把店外藏起來
    begin(cam) {
      if (st.off) return
      const now = performance.now(), dt = Math.min(1, (now - lastT) / 1000); lastT = now; age += dt
      const p = cam.position
      const inside = inStoreXZ(p.x, p.z, -0.5) && p.y < floorY + 8 && Math.hypot(p.x - STORE.X0, p.z) > DOOR_R   // 門口附近：門外的花園太近，全景對不上 → 照真的畫
      const near = !inside && Math.hypot(p.x - STORE.X0, p.z) < 22 && p.y < floorY + 8   // 門口外面：進門前先拍好
      st.inside = inside; st.near = near
      const now2 = sig(), jump = ready && Math.abs(now2 - shotSig) > 0.06 * Math.max(0.2, shotSig)
      if (inside && jump) ready = st.ready = false                                     // 光線變很多（跳時間、天氣大變）：整張重拍，不然窗外還是白天
      if ((inside || near) && (face >= 6 || !ready) && (!ready || age > every)) { face = 0; age = 0 }
      if (face < 6) {
        if (inside && !ready) { while (face < 6) shoot(face++, face === 6 ? cam : null) }   // 一進來（例如出生點）還沒有全景：一次拍完
        else shoot(face++, cam)
        st.shots++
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
