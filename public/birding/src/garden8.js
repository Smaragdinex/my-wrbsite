// 2026-12-18 睡蓮園（莫內花園）＋中間小山，跟 UE 版同一份模型：tools/garden8-web/pack.py 把 UE 的岩石小山、螺旋木道、綠橋、紫藤棚、瀑布
// 減面量化成 models/g8/g8.bin.gz；地形和湖在 layout.js（h.bin.gz）；走路 walk.bin.gz／nav.bin.gz／nav.json（nav.py）。?g8=0 看舊的植物園
import * as THREE from 'three'
import { G8, XG_ON, setG8Walk, setG8Solid, setG8Cover, addRailSeg } from './layout.js'
import { zionTex } from './yosemite.js'
import { TW_ROCK, TW_WALL } from './xiangu-rock.js'
import { xgKit } from './xiangu.js'
import { dayLight, PATH_MAT } from './structures.js'
import { lampLit, EXTRA_LAMPS, lampHalo } from './lamps.js'
import { LOWMEM } from './device.js'

const VER = new URL(import.meta.url).searchParams.get('v') ?? '', V = (x, y, z) => new THREE.Vector3(x, y, z)
const gz = async (n) => {
  const r = await fetch(`models/g8/${n}?v=${VER}`), b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2)
  if (h[0] !== 0x1f || h[1] !== 0x8b) return b
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
const js = (n) => fetch(`models/g8/${n}?v=${VER}`).then((r) => r.json())
let _load = null
export const loadGarden8 = () => _load ??= !G8.on ? Promise.resolve(null) : Promise.all([gz('g8.bin.gz'), js('g8.json'), gz('walk.bin.gz'), gz('nav.bin.gz'), js('nav.json')]).then(([bin, idx, walk, nav, navj]) => {
  { const [x4, z4, NX, NZ] = new Int32Array(walk, 0, 4), n = new Uint8Array(walk, 16, NX * NZ), H = new Int16Array(walk.slice(16 + NX * NZ)), at = new Uint32Array(NX * NZ + 1)
    for (let i = 0, s = 0; i < NX * NZ; i++) { at[i] = s; s += n[i]; at[i + 1] = s }
    setG8Walk({ NX, NZ, n, H, at, X0: x4 / 4, Z0: z4 / 4, C: 0.25 }) }
  { const [x2, z2, nx, nz] = new Int32Array(nav, 0, 4), n = nx * nz
    setG8Solid({ x0: x2 / 2, z0: z2 / 2, nx, nz, lo: new Int16Array(nav, 16, n), hi: new Int16Array(nav, 16 + n * 2, n) })
    setG8Cover({ x0: x2 / 2, z0: z2 / 2, nx, nz, c: 0.5, d: new Uint8Array(nav, 16 + n * 4, n) }) }
  for (const [x0, z0, x1, z1, y] of navj.rails) addRailSeg(x0, z0, x1, z1, y)
  for (const q of navj.lamps) EXTRA_LAMPS.push([q[0], q[1], q[2], 0, 0]); for (const q of navj.lantern) EXTRA_LAMPS.push([q[0], q[1], q[2], 0, 0, 1])   // 欄杆小燈、紫藤棚燈籠：晚上照亮旁邊的木板和欄杆
  // 植物（6 MB）不擋進場：跟著一起開始下載，載好才種上去
  return { bin, idx, lanterns: navj.lantern, floraP: Promise.all([gz('flora.bin.gz'), js('flora.json'), Promise.all([gz('../xiangu/deco.bin.gz'), js('../xiangu/deco.json')]).catch(() => null)]).catch((e) => { console.warn('garden8 flora', e); return null }) }
}).catch((e) => { console.warn('garden8', e); return null })

const { common, withUV, T3, UVP } = xgKit
const withC = (m) => { const ob = m.onBeforeCompile; m.onBeforeCompile = (sh) => { ob(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC; varying vec4 vCX;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCX = aC;') }; return m }
const mats = () => {
  const S = (o) => new THREE.MeshStandardMaterial(o), M = { ...xgKit.mats() }
  // 小山岩石：跟仙谷同一張岩面貼圖（三面投影），朝上的面長苔、水邊和瀑布旁是濕的（UE M_G8_Rock）
  { const m = S({ map: zionTex(), roughness: 0.9, side: THREE.DoubleSide, shadowSide: THREE.BackSide })
    common(m, 'g8rock', `const vec3 VCc = vec3(0.5); float uWall = 0.0; vec4 R = tw_rock(map, pw, nw, dist); vec3 rk = R.rgb; g8Wet = R.a;\n${TW_WALL.replace('VC.rgb', 'VCc')}
      float big = zn(q.xy * .35 + q.z * .4), mid = zn(q.xy * 1.7 + q.z * 1.3), fin = zn(q.xy * 11.0 + q.z * 9.0);
      float ms = smoothstep(.44, .66, nw.y * .72 + big * .3 + mid * .18 + fin * .1 - .12) * smoothstep(.05, .45, nw.y + .25 * big);
      vec3 gcol = mix(vec3(.045, .075, .018), vec3(.14, .18, .048), fin * .6 + mid * .4); float wetl = smoothstep(.75, -.5, q.z);
      col = mix(col * mix(1.0, .5, wetl), gcol, ms * .9); g8Wet = max(g8Wet, wetl * .8) * (1.0 - ms); diffuseColor.rgb = col;`, { pars: TW_ROCK + '\nfloat g8Wet;', cave: false })
    const ob = m.onBeforeCompile; m.onBeforeCompile = (sh) => { ob(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.92, 0.42, g8Wet);') }
    M.rock = m }
  const WG = 'float wgp(vec2 p) { p.y += .006 * sin(p.x * 2.1 + p.y * 7.0); return zn(p * vec2(1.8, 120)) * .5 + zn(p * vec2(5, 260)) * .3 + zn(p * vec2(22, 60)) * .2; }'
  // 橋的綠漆：木紋從漆底下透出來、頂面磨淡、低處沾一點青苔（UE M_G8_Paint）
  M.paint = withC(withUV(common(S({ roughness: 0.45 }), 'g8paint', `float fd = SAT(1.1 - dist / 9.0), vr = vCX.r, h0 = fd > 0.0 ? wgp(vUvX) : .5; float big = zn(q.xy * 1.3 + q.z * .9), mid = zn(q.xy * 6.0 + q.z * 5.0);
    vec3 c = mix(vec3(.030, .115, .066), vec3(.052, .165, .098), big * .55 + vr * .45); c *= mix(1.0, .84 + .32 * h0, .3 + .7 * fd); c = mix(c, c * 1.35 + vec3(.012, .016, .012), smoothstep(.75, 1.0, nw.y) * .45);
    float wr = smoothstep(.80, .90, zn(vUvX * vec2(3, 42)) * .6 + mid * .4) * fd; c = mix(c, vec3(.115, .10, .075), wr * .55);
    float ms = smoothstep(.62, .85, zn(q.xy * 2.3 + q.z * 3.0) * .7 + mid * .3) * smoothstep(.5, -.4, q.z); diffuseColor.rgb = mix(c, vec3(.05, .07, .025), ms * .6);`, { pars: UVP + 'varying vec4 vCX;' + WG, cave: false })))
  M.bronze = common(S({ roughness: 0.45, metalness: 0.75 }), 'g8bronze', 'float a = zn(q.xy * 31.0 + q.z * 40.0), b = zn(q.xy * 9.0 + q.z * 13.0); diffuseColor.rgb = mix(mix(vec3(.21, .135, .055), vec3(.33, .22, .09), a), vec3(.07, .17, .13), smoothstep(.6, .85, b * .7 + a * .3) * .5);', { cave: false })
  // 紫藤棚的柱子、藤幹：樹皮
  M.bark = withC(withUV(common(S({ roughness: 0.9 }), 'g8bark', `vec2 u = vUvX; u.x += .03 * sin(u.y * 5.0 + u.x * 9.0); float a0 = zn(u * vec2(46, 7)), a1 = zn(u * vec2(130, 22)), a2 = zn(u * vec2(19, 2.6)); float rg = SAT(vCX.r * .75 + a0 * .35 + a1 * .18 - .12);
    vec3 c = mix(vec3(.028, .022, .016), vec3(.235, .20, .155), smoothstep(.12, .95, rg)); c = mix(c, vec3(.29, .27, .225), smoothstep(.55, .85, a2) * .45 * rg);
    float ms = smoothstep(.45, .85, zn(q.xy * 2.1 + q.z * 1.3) * .55 + vCX.g * .55 + .12 * nw.y); diffuseColor.rgb = mix(c, vec3(.07, .095, .03) * (.6 + a1 * .8), ms * .65);`, { pars: UVP + 'varying vec4 vCX;', cave: false })))
  // 欄杆小燈：白天是霧面米白玻璃，晚上才亮（UE M_G8_Lamp）
  M.lamp = common(S({ roughness: 0.6 }), 'g8lamp', 'diffuseColor.rgb = vec3(.5, .46, .38);', { cave: false, after: 'outgoingLight += vec3(1.0, .62, .28) * 3.2 * SAT(1.0 - uDay * 1.3);' })
  for (const k of ['rock', 'paint', 'bark']) lampLit(M[k])
  if (!/lampLit/.test(M.wood.customProgramCacheKey?.() ?? '')) lampLit(M.wood)
  return M
}

const FAR = { wood: 190, metal: 90, paint: 220, rope: 110, lamp: 120, bark: 220, bronze: 90, path: 200 }   // 遠到看不出來的小東西不畫
export function buildGarden8(scene, data) {
  if (!data) return null
  const { bin, idx } = data, g = new THREE.Group(); g.name = 'garden8'; g.userData.noMerge = true; scene.add(g)
  const halo = data.lanterns?.length ? lampHalo(data.lanterns, 2.6) : null; if (halo) g.add(halo)   // 2026-12-18 紫藤棚燈籠的光暈
  const M = mats(), parts = []
  for (const c of idx) {
    const geo = new THREE.BufferGeometry(), mat = c.g === 'path' ? PATH_MAT : M[c.g] ??= c.g === 'fall' ? xgKit.fallMat() : M.wood
    geo.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(bin, c.p, c.nv * 4), 4, true))
    geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, c.n, c.nv * 4), 4, true))
    if (c.u != null) {
      const qv = new Uint16Array(bin, c.u, c.nv * 2), uv = new Float32Array(c.nv * 2); for (let i = 0; i < uv.length; i++) uv[i] = qv[i] / 65535 * c.us[i & 1] + c.uo[i & 1]
      geo.setAttribute(c.g === 'path' ? 'uv' : 'aUv', new THREE.BufferAttribute(uv, 2))
    }
    if (c.c != null) geo.setAttribute('aC', new THREE.BufferAttribute(new Uint8Array(bin, c.c, c.nv * 4), 4, true))
    if (c.w != null) geo.setAttribute('aW', new THREE.BufferAttribute(new Uint8Array(bin, c.w, c.nv * 4), 4, true))
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, c.i, c.ni), 1))
    geo.boundingBox = new THREE.Box3(V(0, 0, 0), V(1, 1, 1)); geo.boundingSphere = new THREE.Sphere(V(0.5, 0.5, 0.5), Math.sqrt(3) / 2)
    const m = new THREE.Mesh(geo, mat); m.position.set(...c.lo); m.scale.set(...c.sz); m.name = 'g8_' + c.g
    const water = c.g === 'fall'
    m.castShadow = !water && c.g !== 'path' && c.g !== 'lamp'; m.receiveShadow = !water
    if (water) m.renderOrder = 5
    m.updateMatrix(); m.matrixAutoUpdate = false; g.add(m); parts.push({ m, far: FAR[c.g] ?? 0, c: V(c.lo[0] + c.sz[0] / 2, c.lo[1] + c.sz[1] / 2, c.lo[2] + c.sz[2] / 2), r: Math.hypot(...c.sz) / 2 })
  }
  let flora = null; data.floraP.then((r) => { if (!r) return; const xd = XG_ON ? r[2] : null, fl = r[1]
    // 2026-12-21 仙谷山頂的花、石頭、睡蓮（tools/xiangu-web/summit_deco.py）：鳶尾／睡蓮／雛菊／蕨用這裡的模型，只多加位置；石頭和波斯菊是另一小包
    if (xd) for (const [k, l] of Object.entries(xd[1].inst)) if (fl.models[k]) fl.inst[k] = (fl.inst[k] ?? []).concat(l)
    const a = buildFlora(g, { fbin: r[0], fl }), b = xd ? buildFlora(g, { fbin: xd[0], fl: xd[1] }) : null
    flora = b ? { cells: a.cells.concat(b.cells), tick(p, air) { a.tick(p, air); b.tick(p, air) } } : a; data.floraP = null })
  return { group: g, get flora() { return flora }, tick(t, camera) { xgKit.uT.value = t % 3600; halo?.userData.night(dayLight.value); const p = camera.position; const air = p.y > 150; for (const o of parts) if (o.far) o.m.visible = air || p.distanceTo(o.c) - o.r < o.far; flora?.tick(p, air) } }
}

// ---- 植物：紫藤、鳶尾、睡蓮、杜鵑、繡球、蕨、小雛菊、垂柳、櫻花、楓、山頂那棵樹（tools/garden8-web/flora.py 減面，每種近、遠兩級） ----
// 顏色是模型的頂點色（UE M_G8_Flora）；aC.a＝被風吹的擺幅。一群一群（20 m 一格）合成 InstancedMesh，照離鏡頭多遠換近／遠模型、太遠不畫
const KIND = (k) => k.startsWith('willow') ? 'willow' : k.startsWith('wistL') || k.startsWith('wistM') ? 'wistl' : k.startsWith('wist') ? 'wist' : k.startsWith('lily') ? 'lily' : k === 'top_l' || k === 'maple_l' ? 'leaf' : k.endsWith('_l') ? 'tree' : 'flower'
//            風(cm) 亮度  背面    近    遠（公尺）  投影
const FK = { flower: [2.2, 1.25, 0, 12, 90, 0], willow: [11, 1.9, 0.45, 34, 420, 1], tree: [3, 1.3, 0, 50, 420, 1], leaf: [3, 0.85, 0, 50, 420, 1], wist: [5, 1.35, 0, 13, 150, 0], wistl: [2.5, 1.1, 0, 13, 120, 0], lily: [0, 1, 0, 24, 170, 0], wood: [0, 1, 0, 50, 420, 1] }
const FAR_OF = { rockA: 160, rockB: 160, rockC: 160, cosmos: 55, daisy: 55, fernA: 60, fernB: 60, azM: 150, azP: 150, azW: 150, hyd: 150 }, NEAR_OF = { rockA: 16, rockB: 16, rockC: 16, cosmos: 8, azM: 20, azP: 20, azW: 20, hyd: 20, daisy: 8, fernA: 9, fernB: 9 }
const floraMat = (kind) => {
  const [W, B, BK] = FK[kind], wood = kind === 'wood', m = new THREE.MeshStandardMaterial({ roughness: wood ? 0.9 : 0.62, side: wood ? THREE.FrontSide : THREE.DoubleSide })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = xgKit.uT
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC; uniform float uT; varying vec3 vCol; varying vec3 vWP; varying float vRnd;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec3 ip = instanceMatrix[3].xyz; float R = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453); vRnd = R; vCol = aC.rgb * aC.rgb;
          vec3 wp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vWP = wp;
          ${W > 0 ? `float a = sin(uT * 1.1 + wp.x * .21 + wp.z * .17 + R * 3.0) + .5 * sin(uT * 2.3 + wp.x * .6), f = sin(uT * 4.1 + wp.x * 3.0 + wp.y * 2.0);
          mvPosition.xyz += (viewMatrix * vec4(vec3(a + f * .25, f * .12, a * .6 - f * .2) * (aC.a * ${(W * 0.01).toFixed(4)}), 0.0)).xyz; gl_Position = projectionMatrix * mvPosition;` : ''} }`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vCol; varying vec3 vWP; varying float vRnd;
      float fh(vec2 p) { p = fract(p * 0.1031); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
      float fn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fh(i), fh(i + vec2(1, 0)), f.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', wood
        ? `{ vec3 q = vWP; float a0 = fn(vec2(q.x + q.z, q.y * .16) * vec2(46, 30)), a1 = fn(vec2(q.x - q.z, q.y * .2) * vec2(110, 60)); float rg = clamp(vCol.r * .75 + a0 * .35 + a1 * .18 - .12, 0.0, 1.0);
            vec3 c = mix(vec3(.028, .022, .016), vec3(.235, .20, .155), smoothstep(.12, .95, rg)); float ms = smoothstep(.45, .85, fn(q.xz * 2.1 + q.y * 1.3) * .55 + vCol.g * .55);
            diffuseColor.rgb = mix(c, vec3(.07, .095, .03) * (.6 + a1 * .8), ms * .65); }`
        : `{ float h = fract(vRnd * 7.31); vec3 vc = vCol; ${BK > 0 ? `if (!gl_FrontFacing) vc = mix(vc, dot(vc, vec3(.3, .6, .1)) * vec3(1.1, 1.25, 1.05) + .012, ${BK.toFixed(2)});` : ''}
            diffuseColor.rgb = clamp(vc * ${B.toFixed(2)} * mix(.82, 1.16, vRnd) * mix(vec3(.95, 1.0, .95), vec3(1.08, 1.0, .88), h), 0.0, 1.0); }`)
  }
  m.customProgramCacheKey = () => 'g8f_' + kind
  return m
}
function buildFlora(g, { fbin, fl }) {
  const cells = [], MAT = {}, CS = 20, up = V(0, 1, 0), X = V(), Y = V(), Z = V(), R4 = new THREE.Matrix4(), M4 = new THREE.Matrix4(), L4 = new THREE.Matrix4()
  for (const [k, md] of Object.entries(fl.models)) {
    const I = fl.inst[k]; if (!I?.length) continue
    const kind = md.wood ? 'wood' : KIND(k), big = FK[kind][5] === 1, mat = MAT[kind] ??= floraMat(kind)
    const geos = md.lod.map((c, li) => {
      if (li === 0 && LOWMEM && big) return null   // 平板／手機：樹只留遠的那級
      const geo = new THREE.BufferGeometry(), cut = (a) => LOWMEM ? a.slice() : a   // 平板／手機：只複製用得到的幾段，整包（11 MB）不留
      geo.setAttribute('position', new THREE.BufferAttribute(cut(new Uint16Array(fbin, c.p, c.nv * 4)), 4, true)); geo.setAttribute('normal', new THREE.BufferAttribute(cut(new Int8Array(fbin, c.n, c.nv * 4)), 4, true)); geo.setAttribute('aC', new THREE.BufferAttribute(cut(new Uint8Array(fbin, c.c, c.nv * 4)), 4, true))
      geo.setIndex(new THREE.BufferAttribute(cut(c.i32 ? new Uint32Array(fbin, c.i, c.ni) : new Uint16Array(fbin, c.i, c.ni)), 1)); return geo
    })
    L4.makeScale(...md.sz).setPosition(...md.lo)   // 模型存成 0～1 的格子，還原大小併進每棵的矩陣
    const by = new Map()
    for (const q of I) { const key = big ? by.size : Math.floor(q[0] / CS) * 4096 + Math.floor(q[2] / CS); let a = by.get(key); if (!a) by.set(key, a = []); a.push(q) }
    const rad = Math.hypot(...md.sz) * 0.75
    for (const list of by.values()) {
      const n = list.length, arr = new Float32Array(n * 16), box = new THREE.Box3()
      list.forEach(([x, y, z, yaw, sc, nx, ny, nz], i) => {
        Y.set(nx, ny, nz).normalize(); const a = yaw * Math.PI / 180; X.set(Math.cos(a), 0, Math.sin(a)); X.addScaledVector(Y, -X.dot(Y)).normalize(); Z.crossVectors(X, Y)
        R4.makeBasis(X, Y, Z).scale(X.set(sc, sc, sc)).setPosition(x, y, z); M4.multiplyMatrices(R4, L4).toArray(arr, i * 16); box.expandByPoint(X.set(x, y, z))
      })
      const sph = box.getBoundingSphere(new THREE.Sphere()); sph.radius += rad * Math.max(...list.map((q) => q[4])); sph.center.y += md.lo[1] + md.sz[1] / 2
      const ms = geos.map((geo) => {
        if (!geo) return null
        const m = new THREE.InstancedMesh(geo, mat, n); m.instanceMatrix = new THREE.InstancedBufferAttribute(arr, 16); m.boundingSphere = sph; m.boundingBox = new THREE.Box3().setFromCenterAndSize(sph.center, V(sph.radius * 2, sph.radius * 2, sph.radius * 2))
        m.castShadow = big; m.receiveShadow = true; m.name = 'g8f_' + k; m.matrixAutoUpdate = false; m.visible = false; g.add(m); return m
      })
      cells.push({ ms, c: sph.center, r: sph.radius, near: (NEAR_OF[k] ?? FK[kind][3]) * (LOWMEM ? 0.6 : 1), far: (FAR_OF[k] ?? FK[kind][4]) * (LOWMEM && !big ? 0.7 : 1) })
    }
  }
  return { cells, tick(p, air) { for (const o of cells) { const d = air ? o.near + 1 : p.distanceTo(o.c) - o.r,   // air：從很高的地方往下拍（M 鍵地圖的底圖）→ 全部畫遠的那級
      a = o.ms[0], b = o.ms[1], nr = a && d < o.near; if (a) a.visible = nr; b.visible = !nr && d < o.far } } }
}
