// 2026-12-17 仙谷（瀑布山整座重做，跟 UE 版同一份模型）：tools/xiangu-web/pack.py 把 UE 的模型減面、量化成 models/xiangu/xiangu.bin.gz；
// walk.bin.gz 是從 UE 碰撞模型烘出來的可走面（0.25 m 一格、可以上下好幾層；layout.js xgLayer），沒有空氣牆也不會掉下去。
// 岩石＝xiangu-rock.js（UE rock.hlsl 轉的），貼圖只用原本就有的 zion_cliff_col.jpg，不多吃貼圖記憶體。?xg=0 還原成舊的山
import * as THREE from 'three'
import { setXgSolid, xgPause, setXgCover, setXgWalk, addCollider } from './layout.js'
import { zionTex } from './yosemite.js'
import { TW_ROCK, TW_WALL } from './xiangu-rock.js'
import { dayLight } from './structures.js'
import { lampLit, EXTRA_LAMPS, lampHalo } from './lamps.js'
import { coniferGeo, coniferMidGeo, coniferLoGeo, coniferKit2, needleMaterial } from './alpine.js'
import { lodRegister } from './lod.js'
import { scatter } from './plants.js'
import { mulberry32 } from './noise.js'
import { LOWMEM } from './device.js'

const VER = new URL(import.meta.url).searchParams.get('v') ?? '', V = (x, y, z) => new THREE.Vector3(x, y, z)
const gz = async (n) => {
  const r = await fetch(`models/xiangu/${n}?v=${VER}`), b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2)
  if (h[0] !== 0x1f || h[1] !== 0x8b) return b   // 伺服器已經幫忙解開了
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
let _load = null
export const loadXiangu = () => _load ??= Promise.all([gz('xiangu.bin.gz'), fetch(`models/xiangu/xiangu.json?v=${VER}`).then((r) => r.json()), gz('walk.bin.gz'), fetch(`models/xiangu/place.json?v=${VER}`).then((r) => r.json()), gz('solid.bin.gz')])
  .then(([bin, idx, walk, place, solid]) => {
    setXgSolid(solid.buffer ?? solid)
    const [NX, NZ] = new Int32Array(walk, 0, 2), n = new Uint8Array(walk, 8, NX * NZ), H = new Int16Array(walk.slice(8 + NX * NZ)), at = new Uint32Array(NX * NZ + 1)
    for (let i = 0, s = 0; i < NX * NZ; i++) { at[i] = s; if (n[i] !== 255) s += n[i]; at[i + 1] = s }
    setXgWalk({ NX, NZ, n, H, at, X0: 88, Z0: 62, C: 0.25 })
    setXgCover(place)
    return { bin, idx, place }
  })

// 模型是「每塊自己的 0～1 座標 × 大小」：法線存的是真的方向，先乘回 scale 抵掉 normalMatrix 的反縮放
const common = (m, key, frag, { pars = '', after = '', cave = true } = {}) => {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDay = dayLight
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vXP; varying vec3 vXN;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)); vXN = normal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvXP = (modelMatrix * vec4(position, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vXP; varying vec3 vXN; uniform float uDay;\n#define SAT(x) clamp(x, 0.0, 1.0)
      float zh(vec2 p) { p = fract(p * 0.1031); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
      float zn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(zh(i), zh(i + vec2(1, 0)), f.x), mix(zh(i + vec2(0, 1)), zh(i + vec2(1, 1)), f.x), f.y); }\n${pars}`)
      .replace('#include <map_fragment>', `{ vec3 pw = vXP, nw = normalize(vXN); vec3 q = pw.xzy; float dist = length(pw - cameraPosition);\n${frag}\n}`)
    // 溶洞裡照不到天光：補一點洞口反射進來的光（UE 是 Lumen 算的，網頁的陰影裡幾乎全黑）
    if (cave) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{ float cvD = smoothstep(17.5, 14.0, abs(vXP.x - 202.0)) * smoothstep(90.0, 96.0, vXP.z) * smoothstep(147.0, 139.0, vXP.z) * smoothstep(48.0, 45.0, vXP.y) * step(24.0, vXP.y); outgoingLight += diffuseColor.rgb * vec3(.4, .38, .34) * cvD * mix(0.12, 1.0, uDay) + diffuseColor.rgb * vec3(.36, .34, .30) * uDay; }\n${after}\n#include <opaque_fragment>`)
    else if (after) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', after + '\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => 'xg_' + key
  return m
}
const rockMat = (wall) => {
  const m = new THREE.MeshStandardMaterial({ map: zionTex(), roughness: 0.9, side: THREE.DoubleSide, shadowSide: THREE.BackSide })
  common(m, wall ? 'wall' : 'terr', `const vec3 VCc = vec3(0.5); float uWall = ${wall ? '1.0' : '0.0'}; vec4 R = tw_rock(map, pw, nw, dist); vec3 rk = R.rgb; xgWet = R.a;\n${TW_WALL.replace('VC.rgb', 'VCc')}\ndiffuseColor.rgb = col;`,
    { pars: TW_ROCK + '\nfloat xgWet;' })
  const ob = m.onBeforeCompile; m.onBeforeCompile = (sh) => { ob(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.92, 0.42, xgWet);') }
  return m
}
const T3 = (k) => `vec3 w3 = pow(abs(nw), vec3(4.0)); w3 /= w3.x + w3.y + w3.z; float a = dot(texture2D(map, pw.zy * ${k}).rgb * w3.x + texture2D(map, pw.xz * ${k}).rgb * w3.y + texture2D(map, pw.xy * ${k}).rgb * w3.z, vec3(.3, .5, .2)); float v = zn(q.xy * .7 + q.z), m = zn(q.xy * 2.3 + q.z * 1.7);`
const UVP = 'varying vec2 vUvX;'   // 木頭、繩子、燈籠：真實公尺的 uv
const withUV = (m, e0) => { const ob = m.onBeforeCompile; m.onBeforeCompile = (sh) => { ob(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aUv; varying vec2 vUvX;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUvX = aUv;') }; return m }
const mats = () => {
  const S = (o) => new THREE.MeshStandardMaterial(o), M = {}
  M.terr = rockMat(false); M.wall = rockMat(true)
  M.stone = common(S({ map: zionTex(), roughness: 0.7 }), 'stone', T3('.31') + 'vec3 c = mix(vec3(.15, .14, .118), vec3(.37, .34, .28), SAT(a * 3.2)) * mix(.75, 1.15, m); float g = smoothstep(.56, .8, v * .7 + m * .4) * step(35.5, q.z); c = mix(c, vec3(.06, .085, .025) * (.6 + m), g * .6); diffuseColor.rgb = c;')
  M.drip = common(S({ map: zionTex(), roughness: 0.35 }), 'drip', T3('.4') + 'float bnd = .5 + .3 * sin(q.z * 4.0 + v * 9.0 + m * 4.0); vec3 c = mix(vec3(.25, .17, .1), vec3(.62, .54, .41), SAT(a * 1.7 + .25 * bnd)); c = mix(c, vec3(.42, .22, .1), smoothstep(.62, .85, zn(q.xy * .9 + vec2(q.z * .35, 3))) * .55); c *= mix(.62, 1.1, smoothstep(.15, .7, zn(q.xy * 3.1 + q.z * 5.3))); diffuseColor.rgb = c;')
  const G = `float wg(vec2 p) { vec2 w = p; w.y += .012 * sin(p.x * 2.3 + p.y * 9.0) + .02 * (zn(p * vec2(1.1, 5)) - .5); float g = zn(w * vec2(1.6, 85)) * .45 + zn(w * vec2(4.5, 210)) * .3 + zn(w * vec2(.6, 26)) * .5; return g - smoothstep(.80, .93, zn(w * vec2(.9, 38) + 7.0)) * smoothstep(.35, .6, zn(p * vec2(1.3, 3) + 3.0)) * .95; }`
  M.wood = withUV(common(S({ roughness: 0.82 }), 'wood', 'float fd = SAT(1.15 - dist / 22.0), vr = .25 + .5 * zn(q.xy * .31 + q.z * .2), h0 = fd > 0.0 ? wg(vUvX) : .55; vec3 c = mix(vec3(.04, .023, .013), vec3(.2, .125, .07), SAT(mix(.55, h0, .35 + .65 * fd))); c = mix(c, vec3(.19, .17, .145) * (.45 + h0 * .75), .2 + .45 * fract(vr * 7.3)); c *= mix(.68, 1.22, vr); float m = smoothstep(.58, .85, zn(q.xy * 1.7 + q.z) * .65 + zn(q.xy * 9.0) * .35) * SAT(nw.y * 1.4 - .1); c = mix(c, vec3(.045, .065, .02), m * .6); diffuseColor.rgb = c;', { pars: UVP + G }))
  M.rope = withUV(common(S({ roughness: 0.93 }), 'rope', 'float far = smoothstep(6.0, 14.0, dist); float s = sin(vUvX.x * 520.0 + vUvX.y * 900.0) * .5 + .5, f = zn(vUvX * vec2(260, 700)); diffuseColor.rgb = mix(vec3(.15, .105, .055), vec3(.36, .275, .16), mix(SAT(.35 * s + .65 * f), .5, far));', { pars: UVP }))
  M.metal = common(S({ roughness: 0.55, metalness: 0.5 }), 'metal', 'diffuseColor.rgb = mix(vec3(.045, .042, .04), vec3(.12, .055, .025), smoothstep(.55, .8, zn(q.xy * 14.0 + q.z * 11.0)));')
  M.paint = common(S({ roughness: 0.5 }), 'paint', 'diffuseColor.rgb = mix(vec3(.13, .022, .014), vec3(.21, .04, .022), zn(q.xy * 3.0 + q.z * 2.0));')
  M.tile = common(S({ roughness: 0.62 }), 'tile', 'diffuseColor.rgb = mix(mix(vec3(.035, .045, .045), vec3(.075, .09, .088), zn(q.xy * 5.0)), vec3(.05, .075, .025), smoothstep(.62, .85, zn(q.xy * 1.3 + 4.0)) * .6);')
  M.lantern = withUV(common(S({ roughness: 0.7 }), 'lantern', 'diffuseColor.rgb = vec3(.52, .045, .025);', { pars: UVP, cave: false,
    after: '{ float y = vUvX.x, e1 = (y - .24) / .17, g = exp(-e1 * e1), fb = zn(vUvX * vec2(90, 40)) * .25 + zn(vUvX * vec2(14, 160)) * .15, fold = .5 + .5 * sin(y * 6.2832 / .036); float fr = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0); outgoingLight += mix(vec3(1.0, .05, .015), vec3(1.0, .32, .08), g * fr * fr) * (.45 + .75 * g) * (.78 + fb) * mix(.72, 1.0, fold) * mix(.5, 1.35, fr * fr) * mix(3.4, .3, uDay); }   /* 2026-12-18 九份紅燈籠：紙是正紅、只有正中間透出暖橘 */   /* 2026-12-18 正對鏡頭的中間最亮（看得到裡面的火）、輪廓暗一點偏紅：有立體感，不是一片平的橘色 */' }))
  for (const k of ['terr', 'wall', 'stone', 'wood', 'drip']) lampLit(M[k])
  return M
}

// ---------- 水 ----------
const uT = { value: 0 }
const FN = `float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float fbmB(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 4; k++) { s += a * n2(p); p *= 2.03; a *= 0.5; } return s; }`
// 溪面 → 岩邊 → 瀑布 → 落水白沫：同一張連續的水（UE Tools/water/cascade.hlsl 轉的）。aW＝(橫向 0..1, 起沫程度, 層÷4, 落下比例)
const fallMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide, fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uT, uDay: dayLight },
  vertexShader: `attribute vec2 aUv; attribute vec4 aW; varying vec2 vU; varying vec4 vW; varying vec3 vN;\n#include <fog_pars_vertex>
    void main() { vU = aUv; vW = vec4(aW.xy, aW.z * 4.0, aW.w); vN = normal; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); vec4 near = mvPosition; near.xyz *= 1.0 - smoothstep(0.01, 0.12, aW.w) * smoothstep(8.0, 26.0, length(near.xyz)) * min(0.07, 2.4 / max(1.0, length(near.xyz)));   /* 2026-12-17 只拉往下掉的那一段、最多 7%：以前連溪面一起拉 2.4 m，溪裡的石頭和出水口的岩邊都被水蓋掉 */
      gl_Position = projectionMatrix * mvPosition; vec4 gn = projectionMatrix * near; gl_Position.z = gn.z / gn.w * gl_Position.w;   /* 水幕的深度往鏡頭拉 0.9 m：岩壁減過面，凸出來的地方不會把水切成鋸齒 */\n#include <fog_vertex>\n}`,
  fragmentShader: `uniform float uT, uDay; varying vec2 vU; varying vec4 vW; varying vec3 vN;\n#include <common>\n#include <fog_pars_fragment>\n${FN}
    void main() { float x = vU.x, tau = vU.y, u = vW.x, k = vW.y, ly = floor(vW.z + 0.5), q = vW.w, T = uT; vec3 c; float a;
      if (ly > 3.5) { float r = length(vec2(u * 2.0 - 1.0, tau / 2.3)), p1 = fract(T * 0.6), p2 = fract(T * 0.6 + 0.5), wb = abs(p1 * 2.0 - 1.0); vec2 dr = normalize(vec2(x, tau) + 1e-4), b0 = vec2(x, tau);   /* 兩段交替往外推：一直累加的話，玩幾分鐘水花就被拉成放射線 */
        float n = mix(fbmB(b0 * 2.2 + 3.0 - dr * p1), fbmB(b0 * 2.2 + 9.0 - dr * p2), wb), m = mix(n2(b0 * 7.0 - dr * p1 * 2.6), n2(b0 * 7.0 + 5.0 - dr * p2 * 2.6), wb);
        a = smoothstep(r * 0.95, r * 0.95 + 0.35, n * 0.85 + m * 0.3 + 0.12) * smoothstep(1.0, 0.55, r) * 0.9; c = mix(vec3(0.8, 0.88, 0.9), vec3(1.0), m);
      } else { float s = tau - T, sx = x + ly * 5.7 + 0.22 * (n2(vec2(x * 0.8 + ly, s * 1.1)) - 0.5) + 0.07 * (n2(vec2(x * 2.6, s * 3.0 + 4.0)) - 0.5);
        float clump = fbmB(vec2(sx * 1.1 + 2.0, s * 1.5)), mid = n2(vec2(sx * 4.2, s * 3.4)), fine = n2(vec2(sx * 11.0 + 5.0, s * 7.0)), hair = n2(vec2(sx * 26.0, s * 11.0)), v = clump * 0.55 + mid * 0.28 + fine * 0.17 + hair * 0.1;
        float th = mix(0.95, 0.47, smoothstep(0.0, 1.0, k)); th = mix(th, 0.36, smoothstep(0.0, 0.6, q)); float foam = smoothstep(th, th + 0.30, v); foam *= 0.72 + 0.28 * smoothstep(0.25, 0.75, fine * 0.6 + hair * 0.4);
        float d = min(u, 1.0 - u), er = fbmB(vec2(sx * 1.7 + 9.0, s * 2.0)), edge = smoothstep(0.0, 0.05 + 0.1 * er * (0.3 + 0.7 * clamp(q * 4.0, 0.0, 1.0)), d - 0.10 * er * smoothstep(0.0, 0.5, q)), foot = 1.0 - smoothstep(0.9, 1.0, q + 0.06 * (mid - 0.5));
        vec3 teal = vec3(0.055, 0.25, 0.215), pale = vec3(0.46, 0.60, 0.62); float thin = smoothstep(0.0, 0.16, q);
        vec3 body = mix(teal, pale, clamp(thin * 0.85 + 0.25 * k * k * mid, 0.0, 1.0)) * (0.86 + 0.28 * fine), white = mix(vec3(0.66, 0.76, 0.79), vec3(0.95, 0.97, 0.98), clamp(0.15 + fine * 0.6 + hair * 0.45, 0.0, 1.0));
        if (ly < 0.5) { float ab = smoothstep(0.05, 0.75, k) * mix(0.96, 0.62, smoothstep(0.04, 0.5, q)); a = max(ab, foam * 0.95); c = mix(body, white, foam); } else { a = foam * foam * smoothstep(0.55, 1.0, k) * 0.42; c = white; }
        a *= edge * foot; }
      gl_FragColor = vec4(c * mix(0.04, 1.0, uDay), clamp(a, 0.0, 1.0)); if (gl_FragColor.a < 0.004) discard;\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}` })
const waterMat = (g) => {
  const flow = g === 'flow', m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, depthWrite: flow, polygonOffset: flow, polygonOffsetFactor: 2, polygonOffsetUnits: 8,   /* 溪面要寫深度：不然站在出水口上，會從水面底下透出後面往下掉的瀑布 */
    envMapIntensity: 0.7, forceSinglePass: true, side: THREE.DoubleSide })
  common(m, 'w_' + g, `float nA = n2(pw.xz * .35 + uT * .05), nB = n2(pw.xz * 1.3 - uT * .12); diffuseColor = vec4(mix(${g === 'pool' ? 'vec3(.006, .085, .085), vec3(.015, .135, .125)' : 'vec3(.008, .075, .066), vec3(.02, .125, .1)'}, nA * .6 + nB * .4), ${flow ? '.82' : '.86'});`, { pars: `uniform float uT;\n${FN}`, cave: false })
  const ob = m.onBeforeCompile; m.onBeforeCompile = (sh) => { ob(sh); sh.uniforms.uT = uT
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `{ vec2 q = vXP.xz; float t = uT; vec2 g = vec2(0.0); float fd = 1.0 / (1.0 + 0.02 * length(vViewPosition));
      vec2 a = q * 1.4 + vec2(t * .5, t * .23), b = q * 3.3 - vec2(t * .4, t * .7); g += vec2(n2(a + vec2(.15, 0)) - n2(a - vec2(.15, 0)), n2(a + vec2(0, .15)) - n2(a - vec2(0, .15))) * .22; g += vec2(n2(b + vec2(.2, 0)) - n2(b - vec2(.2, 0)), n2(b + vec2(0, .2)) - n2(b - vec2(0, .2))) * .13;
      normal = normalize((viewMatrix * vec4(-g.x * fd, 1.0, -g.y * fd, 0.0)).xyz); }`) }
  return m
}

export const xgKit = { common, withUV, mats, fallMat, T3, UVP, uT }   // 2026-12-18 睡蓮園（garden8.js）共用同一套木頭、金屬、瀑布材質
const FAR = { wood: 170, stone: 220, metal: 90, paint: 110, rope: 110, lantern: 190, drip: 130, tile: 260 }   // 遠到看不出來的小東西不畫
export function buildXiangu(scene, { bin, idx, place }, { lib, kit } = {}) { xgPause(true); try { return build(scene, { bin, idx, place }, { lib, kit }) } finally { xgPause(false) } }
function build(scene, { bin, idx, place }, { lib, kit }) {
  const g = new THREE.Group(); g.name = 'xiangu'; g.userData.noMerge = true; scene.add(g)
  const M = mats(), parts = []; g.userData.wallM = M.wall.clone(); g.userData.wallM.onBeforeCompile = M.wall.onBeforeCompile; g.userData.wallM.customProgramCacheKey = M.wall.customProgramCacheKey
  for (const c of idx) {
    const geo = new THREE.BufferGeometry(), mat = M[c.g] ??= c.g === 'fall' ? fallMat() : waterMat(c.g)
    geo.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(bin, c.p, c.nv * 4), 4, true))
    geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, c.n, c.nv * 4), 4, true))
    if (c.u != null && c.g !== 'flow') {
      const qv = new Uint16Array(bin, c.u, c.nv * 2), uv = new Float32Array(c.nv * 2); for (let i = 0; i < uv.length; i++) uv[i] = qv[i] / 65535 * c.us[i & 1] + c.uo[i & 1]
      geo.setAttribute('aUv', new THREE.BufferAttribute(uv, 2))
    }
    if (c.w != null) geo.setAttribute('aW', new THREE.BufferAttribute(new Uint8Array(bin, c.w, c.nv * 4), 4, true))
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, c.i, c.ni), 1))
    geo.boundingBox = new THREE.Box3(V(0, 0, 0), V(1, 1, 1)); geo.boundingSphere = new THREE.Sphere(V(0.5, 0.5, 0.5), Math.sqrt(3) / 2)
    const m = new THREE.Mesh(geo, mat); m.position.set(...c.lo); m.scale.set(...c.sz); m.name = 'xg_' + c.g
    const water = ['fall', 'flow', 'pool', 'lake'].includes(c.g)
    m.castShadow = !water && ['terr', 'wall', 'wood', 'tile', 'stone'].includes(c.g); m.receiveShadow = !water
    if (water) m.renderOrder = c.g === 'fall' ? 5 : 3
    m.updateMatrix(); m.matrixAutoUpdate = false; g.add(m); parts.push({ m, far: FAR[c.g] ?? 0, c: V(c.lo[0] + c.sz[0] / 2, c.lo[1] + c.sz[1] / 2, c.lo[2] + c.sz[2] / 2), r: Math.hypot(...c.sz) / 2 })
  }
  // ---------- 樹、蕨、草叢（位置照 UE）----------
  const rnd = mulberry32(1217), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), col = new THREE.Color(), UP = V(0, 1, 0)
  for (const [kind, pre] of [['fir', 'fir'], ['hemlock', 'pine']]) {
    const T = place.trees.filter((t) => t[0].startsWith(pre)).map(([, x, y, z, s]) => ({ x, y: y - 0.1, z, H: (pre === 'fir' ? 10.5 : 11.5) * s, w: 0.9 + rnd() * 0.3, c: rnd() })); if (!T.length) continue
    const geos = [coniferGeo(kind, 14), new THREE.CylinderGeometry(0.006, 0.026, 0.86, 6).translate(0, 0.43, 0), new THREE.ConeGeometry(0.07, 0.7, 8, 1, true).translate(0, 0.52, 0)]
    const tm = [needleMaterial(), new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.95 }), new THREE.MeshStandardMaterial({ color: 0x1f3522, roughness: 1 })]
    const ims = geos.map((geo, gi) => { const im = new THREE.InstancedMesh(geo, tm[gi], T.length); T.forEach((t, i) => { im.setMatrixAt(i, m4.compose(V(t.x, t.y, t.z), q.setFromAxisAngle(UP, t.c * 40), V(t.H * t.w, t.H, t.H * t.w))); if (!gi) im.setColorAt(i, col.setHSL(0.27 + (t.c - 0.5) * 0.06, 0.22 + t.c * 0.15, 0.62 + t.c * 0.25)) }); im.castShadow = gi !== 1; im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'xgTree'; g.add(im); return im })
    const mk = (geo) => { if (!geo) return null; const lm = new THREE.InstancedMesh(geo, tm[0], T.length); lm.instanceMatrix.array.set(ims[0].instanceMatrix.array); lm.instanceColor = ims[0].instanceColor.clone(); lm.castShadow = true; lm.receiveShadow = true; lm.count = 0; lm.name = 'xgTreeLow'; g.add(lm); return lm }
    const mid = mk(coniferMidGeo(kind)), far = mid && coniferKit2() ? mk(coniferLoGeo(kind)) : null
    if (mid) lodRegister(ims, 10, [mid, null, null], far ? { dL: 40, far2: [[far, null, null], 110] } : { dL: 60 }); else lodRegister(ims, 10)
    for (const t of T) addCollider(t.x, t.z, 0.28, t.y + t.H, t.y - 0.5, { xg: true })
  }
  const FN2 = ['fern_sa', 'fern_sb', 'fern2_b'].filter((n) => lib?.[n]), GR = Object.keys(kit?.geo ?? {}).filter((n) => /^grass/.test(n)), fl = {}, gl = {}
  for (const [k, x, y, z] of place.plants) {
    const yaw = rnd() * 6.28, p = V(x, y - 0.06, z)
    if (k === 'fern' && FN2.length) (fl[FN2[Math.floor(rnd() * FN2.length)]] ||= []).push({ p, q: new THREE.Quaternion().setFromAxisAngle(UP, yaw), s: V(1, 1, 1).multiplyScalar(0.7 + rnd() * 0.65) })
    else if (GR.length) (gl[GR[Math.floor(rnd() * GR.length)]] ||= []).push(m4.compose(p, q.setFromAxisAngle(UP, yaw), V(1, 1, 1).multiplyScalar(0.6 + rnd() * 0.7)).clone())
  }
  for (const [n, l] of Object.entries(fl)) scatter(g, lib[n], l, { cast: false })
  for (const [n, l] of Object.entries(gl)) { const im = new THREE.InstancedMesh(kit.geo[n], kit.grassM, l.length); l.forEach((mm, i) => im.setMatrixAt(i, mm)); im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'xgGrass'; g.add(im) }
  for (const [x, y, z] of place.lamps) EXTRA_LAMPS.push([x, y, z, 0, 0, 1])
  const halo = lampHalo(place.lamps); g.add(halo)   // 2026-12-18 燈籠光暈
  // 2026-12-18 使用者：「加入光源照進峽谷瀑布」→ 天坑（瀑布潭，中心約 204, 165、水面高 35、崖頂 75）上方斜斜射下來的幾道光束。
  // 不是真的光源：每道兩片交叉的半透明片（加色混合、不寫深度），邊緣柔、有細條紋、慢慢晃；白天才有，晚上淡掉。平板一樣只多 1 次繪製
  { const L = V(0.2, -1, -0.14).normalize(), s1 = V().crossVectors(L, V(1, 0, 0)).normalize(), s2 = V().crossVectors(L, s1).normalize(), pos = [], uv = [], sd = [], idx = []
    const SH = [[199.5, 159.5, 7.5, 47, 0.1], [207.5, 168, 6, 45, 0.37], [195.5, 170, 5, 44, 0.62], [211, 160.5, 4.5, 46, 0.85], [203, 175.5, 6.5, 43, 0.5]]   // 落在水面的點 x, z、寬、長、亂數
    for (const [hx, hz, w, len, seed] of SH) for (const sv of [s1, s2]) { const B = V(hx, 34.6, hz), A = B.clone().addScaledVector(L, -len), k = pos.length / 3
      for (const [P, v] of [[A, 0], [B, 1]]) for (const u of [0, 1]) { const q = P.clone().addScaledVector(sv, (u - 0.5) * w * (0.75 + 0.25 * v)); pos.push(q.x, q.y, q.z); uv.push(u, v); sd.push(seed) }
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sg.setAttribute('aSeed', new THREE.Float32BufferAttribute(sd, 1)); sg.setIndex(idx); sg.computeBoundingSphere()
    const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, uniforms: { uT, uDay: dayLight },
      vertexShader: 'attribute float aSeed; varying vec2 vU; varying float vS; void main() { vU = uv; vS = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uT, uDay; varying vec2 vU; varying float vS;
        void main() { float e = sin(vU.x * 3.14159); e *= e;
          float st = 0.62 + 0.2 * sin(vU.x * 23.0 + vS * 40.0 + 1.3 * sin(uT * 0.11 + vS * 9.0)) + 0.18 * sin(vU.x * 61.0 - vS * 17.0 + uT * 0.07);
          float al = smoothstep(0.0, 0.2, vU.y) * (1.0 - smoothstep(0.82, 1.0, vU.y)) * (0.75 + 0.25 * sin(uT * 0.23 + vS * 12.0));
          float a = e * st * al * 0.27 * smoothstep(0.25, 0.9, uDay);
          gl_FragColor = vec4(vec3(1.0, 0.93, 0.74), a); if (a < 0.003) discard;\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })
    const shafts = new THREE.Mesh(sg, sm); shafts.name = 'xgShafts'; shafts.renderOrder = 7; shafts.userData.noMerge = true; g.add(shafts) }
  return { group: g, tick(t, camera) { uT.value = t % 3600; halo.userData.night(dayLight.value); const p = camera.position; for (const o of parts) if (o.far) o.m.visible = p.distanceTo(o.c) - o.r < o.far } }
}
