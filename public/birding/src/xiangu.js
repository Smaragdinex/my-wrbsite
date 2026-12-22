// 2026-12-17 仙谷（瀑布山整座重做，跟 UE 版同一份模型）：tools/xiangu-web/pack.py 把 UE 的模型減面、量化成 models/xiangu/xiangu.bin.gz；
// walk.bin.gz 是從 UE 碰撞模型烘出來的可走面（0.25 m 一格、可以上下好幾層；layout.js xgLayer），沒有空氣牆也不會掉下去。
// 岩石＝xiangu-rock.js（UE rock.hlsl 轉的），貼圖只用原本就有的 zion_cliff_col.jpg，不多吃貼圖記憶體。?xg=0 還原成舊的山
import * as THREE from 'three'
import { setXgSolid, xgPause, setXgCover, setXgWalk, addCollider } from './layout.js'
import { zionTex } from './yosemite.js'
import { TW_ROCK, TW_WALL } from './xiangu-rock.js'
import { dayLight, sunDirU } from './structures.js'
import { lampLit, EXTRA_LAMPS, lampHalo } from './lamps.js'
import { coniferGeo, coniferMidGeo, coniferLoGeo, coniferKit2, needleMaterial } from './alpine.js'
import { lodRegister } from './lod.js'
import { scatter } from './plants.js'
import { mulberry32 } from './noise.js'
import { LOWMEM } from './device.js'
import { PIT } from './xiangu-pit.js'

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

// 2026-12-20 天坑光影（使用者：「要改網頁版的瀑布光影」）：天坑當成橢圓井（中心 204,165、半徑 23×19.5、井口高 76），
// 順著太陽方向往上找，穿得出井口＝照得到太陽。岩壁、水面、瀑布、體積光束都用同一個函式，所以光斑和光束對得起來、會跟著時間移動。
const uXgSun = { value: new THREE.Vector3(0.3, 0.9, -0.3).normalize() }
const tPit = { value: (() => { const t = new THREE.DataTexture(Uint8Array.from(atob(PIT.b64), (c) => c.charCodeAt(0)), PIT.w, PIT.h, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; return t })() }   // 中軸到岩壁的距離（tools/xiangu-web/pitmap.py 量的）
const XGPIT = `uniform vec3 uXgSun; uniform sampler2D tPit;
  float xgPitR(vec3 p) { vec2 v = p.xz - vec2(204.0, 165.0); return texture2D(tPit, vec2(atan(v.y, v.x) / 6.2831853 + 0.5, (p.y - 35.0) / 44.0)).r * 40.0; }
  float xgPitLit(vec3 p) { float t = max(77.0 - p.y, 0.0) / uXgSun.y; vec3 q = vec3(p.x + uXgSun.x * t, 77.0, p.z + uXgSun.z * t); float R = xgPitR(q); return 1.0 - smoothstep(R - 3.0 - 0.05 * t, R + 0.4 + 0.02 * t, length(q.xz - vec2(204.0, 165.0))); }
  float xgStreak(vec3 p) { float t = max(77.0 - p.y, 0.0) / uXgSun.y; vec2 top = p.xz + uXgSun.xz * t; float a = fract(sin(dot(floor(top * 0.30), vec2(12.9898, 78.233))) * 43758.5453); vec2 i = floor(top * 0.30), f = fract(top * 0.30); f = f * f * (3.0 - 2.0 * f);
    float h00 = fract(sin(dot(i, vec2(12.9898, 78.233))) * 43758.5453), h10 = fract(sin(dot(i + vec2(1, 0), vec2(12.9898, 78.233))) * 43758.5453), h01 = fract(sin(dot(i + vec2(0, 1), vec2(12.9898, 78.233))) * 43758.5453), h11 = fract(sin(dot(i + vec2(1, 1), vec2(12.9898, 78.233))) * 43758.5453);
    return smoothstep(0.36, 0.62, mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y)); }   /* 井口的樹影把陽光切成一道一道：岩壁上的光斑和空中的光束用同一個花紋 */
  float xgCaveIn(vec3 p) { return smoothstep(17.5, 14.0, abs(p.x - 202.0)) * smoothstep(90.0, 96.0, p.z) * smoothstep(147.0, 139.0, p.z) * smoothstep(48.0, 45.0, p.y) * step(24.0, p.y); }
  /* 2026-12-20 溶洞：洞裡本來是一片平的米白。改成暗的底＋7 盞燈籠的暖橘光＋兩個洞口透進來的天光，都看法線方向 → 鐘乳石、岩壁有受光面和背光面 */
  vec3 xgCave(vec3 P, vec3 N, vec3 alb, float day) { if (dot(N, cameraPosition - P) < 0.0) N = -N; float warm = 0.0; vec3 d; float r2;
    d = vec3(210.0, 39.2, 147.0) - P; r2 = dot(d, d); warm += (max(dot(N, d * inversesqrt(r2)), 0.0) * 0.94 + 0.06) / (1.0 + r2 * 0.2);
    d = vec3(200.7, 33.2, 117.9) - P; r2 = dot(d, d); warm += (max(dot(N, d * inversesqrt(r2)), 0.0) * 0.94 + 0.06) / (1.0 + r2 * 0.2);
    d = vec3(205.2, 33.5, 126.3) - P; r2 = dot(d, d); warm += (max(dot(N, d * inversesqrt(r2)), 0.0) * 0.94 + 0.06) / (1.0 + r2 * 0.2);
    d = vec3(203.6, 33.2, 116.3) - P; r2 = dot(d, d); warm += (max(dot(N, d * inversesqrt(r2)), 0.0) * 0.94 + 0.06) / (1.0 + r2 * 0.2);
    d = vec3(208.1, 33.5, 124.7) - P; r2 = dot(d, d); warm += (max(dot(N, d * inversesqrt(r2)), 0.0) * 0.94 + 0.06) / (1.0 + r2 * 0.2);
    d = vec3(209.4, 35.4, 133.9) - P; r2 = dot(d, d); warm += (max(dot(N, d * inversesqrt(r2)), 0.0) * 0.94 + 0.06) / (1.0 + r2 * 0.2);
    d = vec3(193.4, 30.5, 99.0) - P; r2 = dot(d, d); warm += (max(dot(N, d * inversesqrt(r2)), 0.0) * 0.94 + 0.06) / (1.0 + r2 * 0.2);
    float sky = 0.0; d = vec3(208.5, 38.0, 146.5) - P; r2 = dot(d, d); sky += (max(dot(N, d * inversesqrt(r2)), 0.0) * 0.8 + 0.2) / (1.0 + r2 * 0.016);
    d = vec3(193.0, 30.5, 95.0) - P; r2 = dot(d, d); sky += (max(dot(N, d * inversesqrt(r2)), 0.0) * 0.8 + 0.2) / (1.0 + r2 * 0.03);
    return alb * (vec3(1.0, 0.46, 0.14) * warm * 3.4 + vec3(0.66, 0.76, 0.82) * sky * 1.3 * day + vec3(0.05, 0.045, 0.05) * (0.3 + 0.7 * day)); }
  float xgPitIn(vec3 p) { return smoothstep(33.0, 27.0, length(p.xz - vec2(204.0, 165.0))) * step(30.0, p.y) * smoothstep(84.0, 75.0, p.y); }`
// 模型是「每塊自己的 0～1 座標 × 大小」：法線存的是真的方向，先乘回 scale 抵掉 normalMatrix 的反縮放
const common = (m, key, frag, { pars = '', after = '', cave = true } = {}) => {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDay = dayLight; sh.uniforms.uXgSun = uXgSun; sh.uniforms.tPit = tPit
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vXP; varying vec3 vXN;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)); vXN = normal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvXP = (modelMatrix * vec4(position, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vXP; varying vec3 vXN; uniform float uDay;\n#define SAT(x) clamp(x, 0.0, 1.0)
      float zh(vec2 p) { p = fract(p * 0.1031); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
      float zn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(zh(i), zh(i + vec2(1, 0)), f.x), mix(zh(i + vec2(0, 1)), zh(i + vec2(1, 1)), f.x), f.y); }\n${XGPIT}\n${pars}`)
      .replace('#include <map_fragment>', `{ vec3 pw = vXP, nw = normalize(vXN); vec3 q = pw.xzy; float dist = length(pw - cameraPosition);\n${frag}\n}`)
    // 溶洞裡照不到天光：補一點洞口反射進來的光（UE 是 Lumen 算的，網頁的陰影裡幾乎全黑）
    if (cave) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{ float cvD = xgCaveIn(vXP); outgoingLight += diffuseColor.rgb * vec3(.36, .34, .30) * uDay; if (cvD > 0.001) outgoingLight = mix(outgoingLight, xgCave(vXP, normalize(vXN), diffuseColor.rgb, uDay), cvD); }\n{ float pin = xgPitIn(vXP) * smoothstep(0.15, 0.6, uDay); if (pin > 0.001) { float lit = xgPitLit(vXP) * mix(.3, 1.0, xgStreak(vXP)), dp = smoothstep(78.0, 38.0, vXP.y); vec3 og = mix(outgoingLight, dot(outgoingLight, vec3(.3, .55, .15)) * vec3(.74, .92, .64), .55) * .9; outgoingLight = mix(outgoingLight, mix(og * mix(vec3(.56, .66, .68), vec3(.27, .36, .38), dp), og * vec3(1.16, 1.03, .8), lit), pin); } }   /* 天坑：陰影往下越暗越偏青、照到太陽的地方暖而亮 */\n${after}\n#include <opaque_fragment>`)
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
  // 2026-12-20 山頂步道：踏石換成一條連續的平整鋪面（tools/xiangu-web/pave_summit.py）。uv.x＝離路邊幾公尺：小於 0 的切掉（路邊是圓順的曲線）、
  // 小於 0 的是路肩（順坡接地的土和草）、最外面 0.24 m 畫成路緣石；中間是不規則的石板拼花（只是畫出來的縫，面是平的，走起來不會一頓一頓）
  M.pave = withUV(common(S({ map: zionTex(), roughness: 0.8 }), 'pave', `float pd = vUvX.x;
    vec2 pp = pw.xz * 1.9, pi = floor(pp), pf = fract(pp); float f1 = 9.0, f2 = 9.0, id = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)), h = vec2(zh(pi + o), zh(pi + o + 37.7)); float dd = length(o + .15 + .7 * h - pf); if (dd < f1) { f2 = f1; f1 = dd; id = h.x; } else if (dd < f2) f2 = dd; }
    float tex = dot(texture2D(map, pw.xz * .31).rgb, vec3(.3, .5, .2)), fine = zn(pw.xz * 9.0), far = smoothstep(14.0, 40.0, dist);
    float kerb = 1.0 - smoothstep(.22, .25, pd), kseg = smoothstep(.0, .05, abs(fract((pw.x + pw.z) * .62 + zn(pw.xz * .3) * .4) - .5) - .02);
    float gr = mix(smoothstep(.015, .05, f2 - f1), kseg, kerb) * smoothstep(.0, .03, abs(pd - .235) - .012); gr = mix(gr, 1.0, far * .7);
    vec3 c = mix(vec3(.235, .225, .2), vec3(.34, .325, .29), id) * (.72 + .5 * SAT(tex * 2.2)) * (.9 + .2 * fine); c = mix(c, vec3(.3, .29, .265) * (.75 + .5 * SAT(tex * 2.2)), kerb);
    c = mix(vec3(.085, .09, .06), c, gr); c = mix(c, vec3(.07, .095, .03) * (.6 + fine), smoothstep(.6, .85, zn(pw.xz * .8) * .7 + fine * .3) * (1.0 - gr * .75) * .8);   /* 縫裡和陰濕的地方長一點青苔 */
    c *= mix(.8, 1.0, smoothstep(.0, .12, pd)); if (pd < 0.0) { float sn = zn(pw.xz * 2.3) * .6 + fine * .4; c = mix(vec3(.2, .17, .11), vec3(.15, .19, .07), smoothstep(-.08, -.5, pd + (sn - .5) * .3)) * (.7 + .5 * sn); }   /* 路肩：路邊是土、往外長草，順坡接到地面 */ diffuseColor.rgb = c;`, { pars: UVP }))
  for (const k of ['terr', 'wall', 'stone', 'wood', 'drip', 'pave']) lampLit(M[k])
  return M
}

// ---------- 水 ----------
const uT = { value: 0 }
const FN = `float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float fbmB(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 4; k++) { s += a * n2(p); p *= 2.03; a *= 0.5; } return s; }`
// 溪面 → 岩邊 → 瀑布 → 落水白沫：同一張連續的水（UE Tools/water/cascade.hlsl 轉的）。aW＝(橫向 0..1, 起沫程度, 層÷4, 落下比例)
const fallMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide, fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uT, uDay: dayLight, uXgSun, tPit },
  vertexShader: `attribute vec2 aUv; attribute vec4 aW; varying vec2 vU; varying vec4 vW; varying vec3 vN; varying vec3 vXP;\n#include <fog_pars_vertex>
    void main() { vU = aUv; vW = vec4(aW.xy, aW.z * 4.0, aW.w); vN = normal; vXP = (modelMatrix * vec4(position, 1.0)).xyz; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); vec4 near = mvPosition; near.xyz *= 1.0 - smoothstep(0.01, 0.12, aW.w) * smoothstep(8.0, 26.0, length(near.xyz)) * min(0.07, 2.4 / max(1.0, length(near.xyz)));   /* 2026-12-17 只拉往下掉的那一段、最多 7%：以前連溪面一起拉 2.4 m，溪裡的石頭和出水口的岩邊都被水蓋掉 */
      gl_Position = projectionMatrix * mvPosition; vec4 gn = projectionMatrix * near; gl_Position.z = gn.z / gn.w * gl_Position.w;   /* 水幕的深度往鏡頭拉 0.9 m：岩壁減過面，凸出來的地方不會把水切成鋸齒 */\n#include <fog_vertex>\n}`,
  fragmentShader: `uniform float uT, uDay; varying vec2 vU; varying vec4 vW; varying vec3 vN; varying vec3 vXP;\n#include <common>\n#include <fog_pars_fragment>\n${FN}\n${XGPIT}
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
      { float pin = xgPitIn(vXP) * smoothstep(0.15, 0.6, uDay); c *= mix(vec3(1.0), mix(vec3(.52, .64, .70), vec3(1.08, 1.05, .98), xgPitLit(vXP)), pin); }   /* 天坑裡：陰影裡的水偏藍灰、照到太陽的那段亮白 */
      gl_FragColor = vec4(c * mix(0.04, 1.0, uDay), clamp(a, 0.0, 1.0)); if (gl_FragColor.a < 0.004) discard;\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}` })
const waterMat = (g) => {
  const flow = g === 'flow', m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, depthWrite: flow, polygonOffset: flow, polygonOffsetFactor: 2, polygonOffsetUnits: 8,   /* 溪面要寫深度：不然站在出水口上，會從水面底下透出後面往下掉的瀑布 */
    envMapIntensity: 0.7, forceSinglePass: true, side: THREE.DoubleSide })
  // 2026-12-20 山頂的湖和溪（使用者：「溪流湖 都做好」）。湖：uv.x＝水深（tools/xiangu-web/summit_water.py），岸邊淺而透、看得到湖底，往湖心變深變綠；岸邊一圈會動的細浪。
  // 溪：uv＝(橫向 0～1, 順流方向)，水紋順著流、兩岸和石頭邊起白沫。以前兩個都是整片同一個顏色、岸邊一條硬線。
  const lake = g === 'lake', EXTRA = lake ? `{ float dp = vUvX.x, sh = smoothstep(.0, 1.1, dp), wv = n2(pw.xz * 2.2 + vec2(uT * .35, -uT * .22)), ln = .07 + .07 * sin(uT * 1.3 + wv * 6.0 + pw.x * .9);
      float foam = smoothstep(ln + .09, ln, dp) * smoothstep(-.03, .02, dp) * (.45 + .55 * n2(pw.xz * 7.0 + uT * .5));
      diffuseColor.rgb = mix(vec3(.07, .2, .15), diffuseColor.rgb, sh); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .74, .7), foam * .7);
      diffuseColor.a = max(mix(.32, .9, smoothstep(.0, .8, dp)) * smoothstep(-.02, .1, dp), foam * .7); }` : flow ? `{ float ax = vUvX.x, al = vUvX.y, ed = min(ax, 1.0 - ax), s1 = n2(vec2(ax * 9.0, al * 1.1 - uT * .5)), s2 = n2(vec2(ax * 22.0 + 3.0, al * 2.6 - uT * .85)), s3 = n2(vec2(ax * 3.0 + 9.0, al * .7 - uT * .3));
      float streak = smoothstep(.56, .86, s1 * .55 + s2 * .45) * (.4 + .6 * s3), bank = smoothstep(.16, .03, ed) * (.35 + .65 * n2(vec2(ax * 9.0, al * 9.0 - uT * 1.1)));
      diffuseColor.rgb = mix(mix(vec3(.03, .15, .125), diffuseColor.rgb, .55 + .45 * s3), vec3(.6, .74, .72), SAT(streak * .34 + bank * .55)); diffuseColor.a = max(.74 * smoothstep(.0, .07, ed), bank * .7); }` : ''
  common(m, 'w_' + g, `float nA = n2(pw.xz * .35 + uT * .05), nB = n2(pw.xz * 1.3 - uT * .12); diffuseColor = vec4(mix(${g === 'pool' ? 'vec3(.006, .085, .085), vec3(.015, .135, .125)' : 'vec3(.008, .075, .066), vec3(.02, .125, .1)'}, nA * .6 + nB * .4), ${flow ? '.82' : g === 'pool' ? 'mix(.93, .5, smoothstep(.12, .75, abs(normalize(cameraPosition - pw).y)))' : '.86'});\n${EXTRA}`, { pars: `uniform float uT;\n${FN}${lake || flow ? '\n' + UVP : ''}`, cave: false,
    after: g === 'pool' ? '{ float cvD = xgCaveIn(vXP + vec3(0, 3, 0)); if (cvD > 0.001) { outgoingLight = mix(outgoingLight, xgCave(vXP, vec3(0, 1, 0), vec3(.03, .075, .07), uDay) + outgoingLight * 0.04, cvD); diffuseColor.a = mix(diffuseColor.a, .93, cvD); } }   /* 洞裡的水跟著變暗，只映到燈籠和洞口的光 */ { float pin = xgPitIn(vXP + vec3(0, 2, 0)) * smoothstep(0.15, 0.6, uDay), lit = xgPitLit(vXP); lit *= mix(.3, 1.0, xgStreak(vXP)); float sp = n2(vXP.xz * 13.0 + vec2(uT * .9, uT * .4)) * n2(vXP.xz * 21.0 - vec2(uT * .6, uT * 1.0)); outgoingLight = mix(outgoingLight, outgoingLight * mix(vec3(.62, .78, .80), vec3(1.3, 1.26, 1.08), lit) + vec3(1.0, .95, .8) * lit * smoothstep(.36, .6, sp) * .3 * smoothstep(60.0, 12.0, length(vViewPosition)), pin); }   /* 潭面：太陽照到的那塊亮、有碎光；低頭看比較透 */' : '' })
  const ob = m.onBeforeCompile; m.onBeforeCompile = (sh) => { ob(sh); sh.uniforms.uT = uT
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `{ vec2 q = vXP.xz; float t = uT; vec2 g = vec2(0.0); float fd = 1.0 / (1.0 + 0.02 * length(vViewPosition));
      vec2 a = q * 1.4 + vec2(t * .5, t * .23), b = q * 3.3 - vec2(t * .4, t * .7); g += vec2(n2(a + vec2(.15, 0)) - n2(a - vec2(.15, 0)), n2(a + vec2(0, .15)) - n2(a - vec2(0, .15))) * .22; g += vec2(n2(b + vec2(.2, 0)) - n2(b - vec2(.2, 0)), n2(b + vec2(0, .2)) - n2(b - vec2(0, .2))) * .13;
      normal = normalize((viewMatrix * vec4(-g.x * fd, 1.0, -g.y * fd, 0.0)).xyz); }`) }
  return lake || flow ? withUV(m) : m
}

export const xgKit = { common, withUV, mats, fallMat, T3, UVP, uT }   // 2026-12-18 睡蓮園（garden8.js）共用同一套木頭、金屬、瀑布材質
const FAR = { wood: 170, stone: 220, pave: 220, metal: 90, paint: 110, rope: 110, lantern: 190, drip: 130, tile: 260 }   // 遠到看不出來的小東西不畫
export function buildXiangu(scene, { bin, idx, place }, { lib, kit } = {}) { xgPause(true); try { return build(scene, { bin, idx, place }, { lib, kit }) } finally { xgPause(false) } }
function build(scene, { bin, idx, place }, { lib, kit }) {
  const g = new THREE.Group(); g.name = 'xiangu'; g.userData.noMerge = true; scene.add(g)
  const M = mats(), parts = []; g.userData.wallM = M.wall.clone(); g.userData.wallM.onBeforeCompile = M.wall.onBeforeCompile; g.userData.wallM.customProgramCacheKey = M.wall.customProgramCacheKey
  for (const c of idx) {
    const geo = new THREE.BufferGeometry(), mat = M[c.g] ??= c.g === 'fall' ? fallMat() : waterMat(c.g)
    geo.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(bin, c.p, c.nv * 4), 4, true))
    geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, c.n, c.nv * 4), 4, true))
    if (c.u != null) {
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
  // 2026-12-20 天坑體積光：以前是 5 道交叉半透明片（像窗簾）。現在在一個橢圓柱殼裡沿視線走 N 步，每步用 xgPitLit 問「這裡照不照得到太陽」，
  // 所以光束一定平行太陽、會跟岩壁上的光斑接起來；井口邊緣的雜訊把整束光切成一道一道。落水點另外加一團白色水霧。只多 1 次繪製
  { const N = LOWMEM ? 8 : 14, vg = new THREE.CylinderGeometry(1, 1, 1, 32, 1, false)
    const vm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, fog: false, uniforms: { uT, uDay: dayLight, uXgSun, tPit },
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uT, uDay; uniform mat4 projectionMatrixInverse;\n${FN}\n${XGPIT}
        uniform vec2 uRes;
        const vec2 C = vec2(204.0, 165.0); const float RO = 26.0;
        void main() { vec3 o = cameraPosition; vec4 nd = projectionMatrixInverse * vec4(gl_FragCoord.xy / uRes * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize((inverse(viewMatrix) * vec4(normalize(nd.xyz / nd.w), 0.0)).xyz);
          vec2 oo = o.xz - C; float qa = max(dot(d.xz, d.xz), 1e-6), qb = dot(oo, d.xz), qc = dot(oo, oo) - RO * RO, h = qb * qb - qa * qc; if (h < 0.0) discard;
          float tN = max(0.0, (-qb - sqrt(h)) / qa), tF = (-qb + sqrt(h)) / qa;
          if (d.y > 1e-4) { tF = min(tF, (79.0 - o.y) / d.y); tN = max(tN, (35.0 - o.y) / d.y); } else if (d.y < -1e-4) { tF = min(tF, (35.0 - o.y) / d.y); tN = max(tN, (79.0 - o.y) / d.y); }
          float len = tF - tN; if (len <= 0.0) discard; float dt = len / ${N}.0, j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float beam = 0.0, mist = 0.0;
          for (int i = 0; i < ${N}; i++) { vec3 p = o + d * (tN + (float(i) + j) * dt); float air = smoothstep(0.0, 1.5, xgPitR(p) - length(p.xz - C)); if (air <= 0.0) { if (i > 0 && tN + float(i) * dt > 3.0) break; continue; }
            float t = max(77.0 - p.y, 0.0) / uXgSun.y; vec2 top = p.xz + uXgSun.xz * t;
            float L = xgPitLit(p) * xgStreak(p) * (0.75 + 0.5 * n2(top * 1.1 - vec2(0.0, uT * 0.02)));
            vec2 f1 = p.xz - vec2(217.2, 149.1), f2 = p.xz - vec2(209.9, 183.7), f3 = p.xz - vec2(181.4, 168.0);
            float foot = (exp(-dot(f1, f1) / 34.0) + exp(-dot(f2, f2) / 26.0) + exp(-dot(f3, f3) / 26.0)) * smoothstep(47.0, 35.5, p.y) * (0.5 + 0.9 * n2(p.xz * 0.35 + vec2(uT * 0.05, p.y * 0.3 - uT * 0.11)));
            float dens = 0.010 + 0.014 * smoothstep(52.0, 36.0, p.y) + foot * 0.05;
            beam += L * dens * dt * air * smoothstep(79.0, 71.0, p.y); /* 12-22 頂端漸淡：站在井口平視才不會看到一條水平亮線 */ mist += foot * dt * air * mix(0.4, 1.0, xgPitLit(p)); }
          float mu = dot(d, uXgSun), ph = 0.6 + 0.7 * pow(max(mu, 0.0), 3.0), day = smoothstep(0.2, 0.85, uDay);
          float cam = smoothstep(44.0, 34.0, length(oo)) * smoothstep(100.0, 88.0, o.y) * smoothstep(24.0, 30.0, o.y);   /* 鏡頭離開天坑就淡掉：不寫深度測試，站在山外面不能隔著岩壁看到光 */
          vec3 c = (vec3(1.0, 0.9, 0.66) * (1.0 - exp(-beam * 1.1)) * ph * 0.5 + vec3(0.74, 0.84, 0.88) * (1.0 - exp(-mist * 0.02)) * 0.3) * day * cam;
          gl_FragColor = vec4(c, 1.0); if (max(c.r, c.g) < 0.002) discard;\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })
    vm.uniforms.uRes = { value: new THREE.Vector2(1, 1) }; vm.uniforms.projectionMatrixInverse = { value: new THREE.Matrix4() }
    const vol = new THREE.Mesh(vg, vm); vol.name = 'xgShafts'; vol.position.set(204, 57, 165); vol.scale.set(26, 44, 26); vol.renderOrder = 7; vol.userData.noMerge = true; vol.updateMatrix(); vol.matrixAutoUpdate = false; g.add(vol)
    vol.onBeforeRender = (r, sc, cam) => { r.getDrawingBufferSize(vm.uniforms.uRes.value); const rt = r.getRenderTarget(); if (rt) vm.uniforms.uRes.value.set(rt.width, rt.height); vm.uniforms.projectionMatrixInverse.value.copy(cam.projectionMatrixInverse) } }
  return { group: g, tick(t, camera) { uT.value = t % 3600; { const u = uXgSun.value.copy(sunDirU.value); u.y = Math.max(u.y, 0.62); u.normalize() }   /* 太陽太低時光照不進井裡：仰角至少 38 度，早晚也有一道斜光 */ halo.userData.night(dayLight.value); const p = camera.position; for (const o of parts) if (o.far) o.m.visible = p.distanceTo(o.c) - o.r < o.far } }
}
