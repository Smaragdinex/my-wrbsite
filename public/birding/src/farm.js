// 2026-12-13 水田農地的佈置（地形、田水在 layout.js farmH／alpine.js farmWater）。草稿 docs/farmland/farmland_layout_draft_1213.jpg
// 田中孤樹、竹叢、工寮＋晒穀場、北邊一排電線桿（電線往下垂）、稻樁田的一叢叢稻樁、田埂雜草、剛退水泥面冒出來的再生稻、南邊花田（油菜花黃／日日春粉）、西端木棧台
import * as THREE from 'three'
import { FARM, farmPlot, farmRoadD, alpineHeight, addCollider, addRailSeg } from './layout.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { scatter } from './plants.js'
import { canopyGeometry, leafify, barkify, leafCardGeometry, leafCardMaterial } from './fju-foliage.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const TAU = Math.PI * 2
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const SKIP = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('farmx') || '' : ''   // 量效能用：?farmx=rice,grass,flow 拿掉某一層
export function buildFarm({ lib }) {
  const g = new THREE.Group(); g.name = 'farm'
  let seed = 1213; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const H = (x, z) => alpineHeight(x, z)
  const qY = (a) => new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), a)
  const F = FARM

  // ── 田中孤樹（像池上伯朗大道那棵）：粗幹、三團大樹冠，站在田中央的小土墩上
  {
    const [tx, tz] = F.tree, y = H(tx, tz)
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 4.6, 12).translate(0, 2.3, 0), barkify(new THREE.MeshStandardMaterial({ color: 0x5e4a3c, roughness: 0.92 })))
    trunk.position.set(tx, y - 0.15, tz); trunk.rotation.z = 0.05; trunk.castShadow = true; trunk.receiveShadow = true; g.add(trunk)
    const crown = canopyGeometry(), leafM = leafify(new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 0.85, vertexColors: !!crown.attributes.color }))
    const cardsG = leafCardGeometry(260), cardsM = leafCardMaterial(0x58843f)
    for (const [dx, dy, dz, sx, sy] of [[0, 6.4, 0, 5.4, 3.2], [2.2, 5.3, 1.0, 3.4, 2.2], [-2.0, 5.6, -0.9, 3.3, 2.1], [0.6, 5.0, -2.2, 3.0, 2.0]]) {
      const m = new THREE.Mesh(crown, leafM); m.position.set(tx + dx, y + dy, tz + dz); m.scale.set(sx, sy, sx); m.rotation.y = rnd() * TAU; m.castShadow = true; m.receiveShadow = true; g.add(m)
      const lc = new THREE.Mesh(cardsG, cardsM); lc.position.copy(m.position); lc.scale.set(sx * 1.04, sy * 1.06, sx * 1.04); lc.rotation.y = rnd() * TAU; lc.castShadow = true; g.add(lc)   // 樹冠外緣一圈葉片卡：輪廓不再是一顆光滑的花椰菜
    }
    addCollider(tx, tz, 0.55, y + 4, y - 0.5)
  }

  // ── 竹叢（綠竹一叢叢）：細長、往外斜的竹稈，上半段一團團細碎的竹葉
  {
    const [bx, bz, br] = F.bamboo, culm = new THREE.CylinderGeometry(0.035, 0.05, 1, 6).translate(0, 0.5, 0)
    const culmM = new THREE.MeshStandardMaterial({ color: 0x6f8f3a, roughness: 0.6 })
    const clumps = []; for (let i = 0; i < 9; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * br; clumps.push([bx + Math.cos(a) * r, bz + Math.sin(a) * r]) }
    const N = clumps.length * 26, im = new THREE.InstancedMesh(culm, culmM, N), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler()
    const leafPts = []
    let k = 0
    for (const [cx, cz] of clumps) for (let i = 0; i < 26; i++) {
      const a = rnd() * TAU, r = rnd() * 0.7, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = 6 + rnd() * 4, lean = 0.08 + rnd() * 0.22
      e.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean); q.setFromEuler(e)
      im.setMatrixAt(k++, m4.compose(V(x, H(x, z) - 0.1, z), q, V(1, h, 1)))
      const top = V(0, h, 0).applyQuaternion(q); leafPts.push([x + top.x * 0.8, H(x, z) + top.y * 0.8, z + top.z * 0.8, h])
    }
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); g.add(im)
    const crown = canopyGeometry(), leafM = leafify(new THREE.MeshStandardMaterial({ color: 0x7c9a45, roughness: 0.8, vertexColors: !!crown.attributes.color }))
    const lm = new THREE.InstancedMesh(crown, leafM, leafPts.length)
    leafPts.forEach(([x, y, z, h], i) => lm.setMatrixAt(i, m4.compose(V(x, y - 0.6, z), qY(rnd() * TAU), V(0.9 + rnd() * 0.5, 1.8 + h * 0.12, 0.9 + rnd() * 0.5))))
    lm.castShadow = true; lm.receiveShadow = true; lm.computeBoundingSphere(); g.add(lm)
    for (const [cx, cz] of clumps) addCollider(cx, cz, 0.7, H(cx, cz) + 6, H(cx, cz) - 0.5)
  }

  // ── 農舍（2026-12-19 使用者：「把農田那個房子用 blender 做好」）：原本是一個鐵皮盒子，換成 Blender 做的紅磚瓦屋
  //    （tools/farmhouse/build.py → models/farm/farmhouse.glb：紅瓦＋筒瓦、亭仔腳、木門窗、西側浪板工具棚和柴堆）。正面朝南（-z）對著晒穀場
  {
    const [sx, sz] = F.shed, y = H(sx, sz)
    new GLTFLoader().loadAsync('models/farm/farmhouse.glb?v=4').then((gl) => {
      const o = gl.scene; o.position.set(sx, y, sz); o.name = 'farmhouse'
      o.traverse((c) => { if (!c.isMesh) return; c.castShadow = true; c.receiveShadow = true; if (c.material.map) { c.material.map.anisotropy = 4 } c.material.side = /leaf/.test(c.material.name) ? THREE.DoubleSide : THREE.FrontSide })
      g.add(o)
    }).catch((e) => console.warn('farmhouse', e))
    // 三盆盆栽（2026-12-21 UE 那邊用 Blender 重做：厚唇陶盆＋底盤、虎尾蘭兩盆、一葉蘭一盆；座標＝農舍本地座標）
    new GLTFLoader().loadAsync('models/farm/pots.glb?v=1').then((gl) => {
      const o = gl.scene; o.position.set(sx, y, sz); o.name = 'farmpots'
      o.traverse((c) => { if (!c.isMesh) return; c.castShadow = true; c.receiveShadow = true; if (c.material.map) { c.material.map.anisotropy = 4 } c.material.side = /broad|snake/.test(c.material.name) ? THREE.DoubleSide : THREE.FrontSide })
      g.add(o)
    }).catch((e) => console.warn('farmpots', e))
    // 正門（2026-12-21 UE 那邊用 Blender 重做：倒角門框、直木板、鐵箍帶、門環；農舍本地座標）
    new GLTFLoader().loadAsync('models/farm/door.glb?v=1').then((gl) => {
      const o = gl.scene; o.position.set(sx, y, sz); o.name = 'farmdoor'
      o.traverse((c) => { if (!c.isMesh) return; c.castShadow = true; c.receiveShadow = true; if (c.material.map) { c.material.map.anisotropy = 4 } c.material.side = THREE.FrontSide })
      g.add(o)
    }).catch((e) => console.warn('farmdoor', e))
    // 碰撞：屋身四面牆是線段（跟木道扶手同一套），柱子、工具棚裡的東西是圓。Blender 的 +Y（正面）＝這裡的 -z
    const X0 = sx - 4.5, X1 = sx + 4.5, Za = sz - 2.8, Zb = sz + 2.8
    for (const [ax, az, bx, bz] of [[X0, Za, X1, Za], [X1, Za, X1, Zb], [X1, Zb, X0, Zb], [X0, Zb, X0, Za], [sx + 2.0, sz - 3.25, sx + 3.5, sz - 3.25], [X0 - 0.5, sz + 2.2, X0 - 0.5, sz - 0.8]]) addRailSeg(ax, az, bx, bz, y)   // 最後兩段：長板凳、柴堆
    for (const [dx, dz, r] of [[-4.6, -3.72, 0.1], [-1.55, -3.72, 0.1], [1.55, -3.72, 0.1], [4.6, -3.72, 0.1], [-7.4, 2.3, 0.08], [-7.4, -2.5, 0.08], [-6.55, -0.95, 0.55], [-6.7, -2.0, 0.3], [-6.65, 0.3, 0.4]]) addCollider(sx + dx, sz + dz, r, y + 3, y - 0.5)
  }

  // ── 北邊一排電線桿＋兩條電線（往下垂）：燕子、紅鳩、伯勞會停在上面
  {
    const z0 = F.poles, poleM = new THREE.MeshStandardMaterial({ color: 0x9c9a92, roughness: 0.85 }), wireM = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6 })
    const xs = []; for (let x = F.X0 + 2; x <= F.X1; x += 21) xs.push(x)
    const PH = 8.2, tops = []
    for (const x of xs) {
      const y = H(x, z0)
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, PH, 8).translate(0, PH / 2, 0), poleM); p.position.set(x, y - 0.3, z0); p.castShadow = true; g.add(p)
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.6), poleM); arm.position.set(x, y + PH - 0.9, z0); arm.castShadow = true; g.add(arm)
      tops.push([x, y + PH - 0.85]); addCollider(x, z0, 0.2, y + PH, y - 0.5)
    }
    const geos = []
    for (const off of [-0.65, 0.65]) for (let i = 0; i < tops.length - 1; i++) {
      const [x0, y0] = tops[i], [x1, y1] = tops[i + 1], pts = []
      for (let t = 0; t <= 16; t++) { const u = t / 16; pts.push(V(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - 0.55 * 4 * u * (1 - u), z0 + off)) }
      geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.012, 4, false))
    }
    const wires = new THREE.Mesh(mergeGeometries(geos), wireM); wires.castShadow = false; g.add(wires)
    globalThis.__farmWires = { z: z0, offs: [-0.65, 0.65], tops, sag: 0.55 }   // 之後放鳥（燕子停電線）用
  }

  // ── 西端木棧台：站在農路西頭，往西看水田接潟湖
  {
    const [dx, dz] = F.deck, y = Math.max(H(dx, dz), F.WY + 0.25) + 0.35
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.85 })
    const top = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.12, 5), wood); top.position.set(dx - 1.4, y, dz); top.castShadow = true; top.receiveShadow = true; g.add(top)
    for (const [ox, oz] of [[-2, -2.4], [-2, 2.4], [1.9, -2.4], [1.9, 2.4]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), wood); p.position.set(dx - 1.4 + ox, y - 0.1, dz + oz); g.add(p) }
    for (const oz of [-2.4, 2.4]) { const r = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.08, 0.08), wood); r.position.set(dx - 1.4, y + 0.95, dz + oz); g.add(r) }
    { const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 5), wood); r.position.set(dx - 3.4, y + 0.95, dz); g.add(r) }
  }

  // ── 稻樁：割過的田一行行（行距 0.3 m、株距 0.25 m），每叢三片交叉的細長黃褐片
  {
    const stub = []
    for (let x = F.X0; x < F.X1; x += 0.3) for (let z = F.rows[0][0]; z < F.rows[2][1]; z += 0.2) {
      const P = farmPlot(x, z); if (!P || P.e < 0.9) continue
      const reg = P.kind === 'stub' ? 1 : 0
      if (rnd() > reg) continue
      stub.push([x + (rnd() - 0.5) * 0.06, z + (rnd() - 0.5) * 0.06])
    }
    const blades = []; for (let i = 0; i < 5; i++) blades.push(new THREE.PlaneGeometry(0.012, 0.13).translate((i - 2) * 0.012, 0.065, 0).rotateZ((i - 2) * 0.12).rotateY(i * 1.3))
    const geo = mergeGeometries(blades)
    const mat = new THREE.MeshStandardMaterial({ color: 0xb89a5a, roughness: 0.95, side: THREE.DoubleSide })
    const im = new THREE.InstancedMesh(geo, mat, stub.length), m4 = new THREE.Matrix4(), c = new THREE.Color()
    stub.forEach(([x, z], i) => { im.setMatrixAt(i, m4.compose(V(x, H(x, z) - 0.02, z), qY(rnd() * TAU), V(0.8 + rnd() * 0.5, 0.7 + rnd() * 0.7, 0.8 + rnd() * 0.5))); im.setColorAt(i, c.setHSL(0.11 + rnd() * 0.03, 0.4 + rnd() * 0.15, 0.55 + rnd() * 0.15)) })
    im.receiveShadow = true; im.layers.set(1); im.computeBoundingSphere(); g.add(im)
  }

  // ── 草叢貼圖（canvas）：一束從底部散開的細長草葉，深淺不一；秧苗、田埂草、路肩草共用，各自用 instance 顏色調色
  const tuftTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const x2 = cv.getContext('2d')
    for (let i = 0; i < 40; i++) {
      const bx = 128 + (rnd() - 0.5) * 50, a = (rnd() - 0.5) * 1.5, L = 120 + rnd() * 130, w = 3 + rnd() * 4, bend = (rnd() - 0.5) * 50
      x2.fillStyle = `hsl(${88 + rnd() * 30},${38 + rnd() * 25}%,${20 + rnd() * 22}%)`
      x2.beginPath(); x2.moveTo(bx - w, 256); x2.quadraticCurveTo(bx + Math.sin(a) * L * 0.5, 256 - L * 0.55, bx + Math.sin(a) * L + bend, 256 - L * Math.cos(a * 0.6)); x2.quadraticCurveTo(bx + Math.sin(a) * L * 0.5 + w, 256 - L * 0.55, bx + w, 256); x2.fill()
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t
  })()
  const tuftM = new THREE.MeshStandardMaterial({ map: tuftTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 })
  tuftM.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif') }
  tuftM.customProgramCacheKey = () => 'farmTuft'
  const tuftG = mergeGeometries([0, 1, 2].map((i) => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY(i * Math.PI / 3)))
  // 分塊（24 m 一格）＋距離剔除：一整片 4 萬株的 InstancedMesh 永遠整片畫；切塊後看不到的塊不畫、遠處的塊（看不出一株株）也不畫
  const chunked = (geo, mat, list, far, put) => {
    const cells = new Map(), CS = 24
    for (const it of list) { const k = Math.floor(it[0] / CS) + ',' + Math.floor(it[2] / CS); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(it) }
    for (const items of cells.values()) {
      const im = new THREE.InstancedMesh(geo, mat, items.length)
      items.forEach((it, i) => put(im, it, i))
      im.receiveShadow = true; im.layers.set(1); im.computeBoundingSphere()
      const lod = new THREE.LOD(), c = im.boundingSphere.center.clone(); im.position.set(0, 0, 0)
      lod.position.copy(c); im.position.sub(c); lod.addLevel(im, 0); lod.addLevel(new THREE.Object3D(), far); g.add(lod)
    }
  }
  const tufts = (list, far = 70) => {   // list: [x, y, z, 寬, 高, 顏色]
    const m4 = new THREE.Matrix4()
    chunked(tuftG, tuftM, list, far, (im, [x, y, z, w, h, c], i) => { im.setMatrixAt(i, m4.compose(V(x, y, z), qY(rnd() * TAU), V(w, h, w))); im.setColorAt(i, c) })
  }

  // ── 秧田：剛插秧一兩個月，一行行（行距 30 cm、株距 22 cm）小小的秧苗叢站在水裡；遠看是一片淡綠的條紋，水面還看得到倒影
  {
    const L = [], c = new THREE.Color()
    for (let x = F.X0; x < F.X1; x += 0.3) for (let z = F.rows[0][0]; z < F.rows[2][1]; z += 0.22) {
      const P = farmPlot(x, z); if (!P || P.kind !== 'rice' || P.e < 0.75 || rnd() < 0.04) continue   // 偶爾缺一株
      const xx = x + (rnd() - 0.5) * 0.04, zz = z + (rnd() - 0.5) * 0.04
      L.push([xx, F.WY - 0.07, zz, 0.16 + rnd() * 0.08, 0.3 + rnd() * 0.12, c.clone().setHSL(0, 0, 1).lerp(new THREE.Color(0.95, 1.15, 0.65), 0.5 + rnd() * 0.3)])
    }
    if (!SKIP.includes('rice')) tufts(L, 90); globalThis.__farmRice = L.length
  }

  // ── 田埂、農路路肩的草：一叢叢深淺不一（田埂寬 0.9 m，兩側長得比中間高）
  {
    const L = [], c = new THREE.Color()
    for (let i = 0; i < 230000; i++) {
      const x = F.X0 + rnd() * (F.X1 - F.X0), z = F.rows[0][0] - 1 + rnd() * (F.rows[2][1] - F.rows[0][0] + 2), P = farmPlot(x, z), rd = farmRoadD(x, z)
      const onRidge = P && P.e < 0.6, onShoulder = rd > 1.3 && rd < 2.2
      if (!onRidge && !onShoulder) continue
      if (onRidge && rd < 2.2) continue
      // 大部分是貼地的短草（連成一片），少數高草叢、偶爾一叢枯黃的
      const tall = rnd() < 0.07, k = tall ? 0.45 + rnd() * 0.3 : 0.2 + rnd() * 0.18
      const hue = rnd() < 0.08 ? 0.12 : 0.19 + rnd() * 0.09, li = rnd() < 0.08 ? 0.62 : 0.42 + rnd() * 0.2
      L.push([x, H(x, z) - 0.02, z, k * (1 + rnd() * 0.6), k * (0.7 + rnd() * 0.5), c.clone().setHSL(hue, 0.45, li).multiplyScalar(1.6)])
    }
    if (!SKIP.includes('grass')) tufts(L); globalThis.__farmGrass = L.length
  }

  // ── 冬季休耕花田：程式做的花叢（畫在 canvas 上的葉叢、油菜花總狀花序、波斯菊花朵，做成交叉的透明卡片），每平方公尺約 10 叢、沿著畦長
  {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const x2 = cv.getContext('2d')
    const R = (a, b) => a + rnd() * (b - a)
    // 左 0～256：葉叢（披針形的葉子從底部散開）
    for (let i = 0; i < 26; i++) {
      const bx = 128 + R(-20, 20), a = R(-1.25, 1.25), L = R(110, 235), w = R(10, 20), l = R(0.25, 0.45)
      x2.save(); x2.translate(bx, 256); x2.rotate(a); x2.fillStyle = `hsl(${R(95, 115)},${R(40, 55)}%,${R(22, 34) + l * 10}%)`
      x2.beginPath(); x2.moveTo(0, 0); x2.quadraticCurveTo(w, -L * 0.5, 0, -L); x2.quadraticCurveTo(-w, -L * 0.5, 0, 0); x2.fill(); x2.restore()
    }
    // 256～384：油菜花（細莖上一串串小黃花，越上面越密、頂端是綠色花苞）
    x2.strokeStyle = 'hsl(95,45%,32%)'; x2.lineWidth = 3; for (const dx of [-14, 0, 14]) { x2.beginPath(); x2.moveTo(320 + dx * 0.3, 256); x2.lineTo(320 + dx, 40); x2.stroke() }
    for (let i = 0; i < 160; i++) {
      const t = rnd() ** 0.7, y = 40 + t * 150, spread = 8 + t * 34, x = 320 + R(-spread, spread)
      if (y < 55) { x2.fillStyle = 'hsl(85,50%,40%)'; x2.beginPath(); x2.arc(x, y, 3, 0, TAU); x2.fill(); continue }
      x2.fillStyle = `hsl(${R(48, 56)},95%,${R(50, 62)}%)`
      for (let k = 0; k < 4; k++) { x2.beginPath(); x2.ellipse(x + Math.cos(k * 1.57) * 3.2, y + Math.sin(k * 1.57) * 3.2, 3.4, 2.4, k * 1.57, 0, TAU); x2.fill() }
    }
    // 384～512：波斯菊（兩朵：八片粉紅花瓣＋黃心，細莖）
    for (const [cx, cy, r] of [[430, 70, 34], [478, 130, 26]]) {
      x2.strokeStyle = 'hsl(100,45%,32%)'; x2.lineWidth = 3; x2.beginPath(); x2.moveTo(cx, cy); x2.lineTo(cx + R(-6, 6), 256); x2.stroke()
      for (let k = 0; k < 8; k++) {   // 花瓣：很淡的粉白（實際顏色由每株的 instance 顏色染：粉、桃紅、白），基部深一點、尖端有缺刻
        x2.save(); x2.translate(cx, cy); x2.rotate(k * TAU / 8 + R(-0.12, 0.12))
        const gr = x2.createLinearGradient(0, 0, r, 0); gr.addColorStop(0, 'hsl(335,45%,62%)'); gr.addColorStop(0.35, `hsl(335,40%,${R(84, 90)}%)`); gr.addColorStop(1, `hsl(330,30%,${R(90, 95)}%)`)
        x2.fillStyle = gr; x2.beginPath(); x2.moveTo(r * 0.12, 0); x2.quadraticCurveTo(r * 0.5, -r * 0.24, r * 0.98, -r * 0.16); x2.lineTo(r * 0.9, -r * 0.05); x2.lineTo(r, 0.02 * r); x2.lineTo(r * 0.9, r * 0.08); x2.lineTo(r * 0.98, r * 0.17); x2.quadraticCurveTo(r * 0.5, r * 0.24, r * 0.12, 0); x2.fill()
        x2.strokeStyle = 'rgba(160,60,100,0.25)'; x2.lineWidth = 1; for (const v of [-0.06, 0, 0.06]) { x2.beginPath(); x2.moveTo(r * 0.15, 0); x2.lineTo(r * 0.85, v * r); x2.stroke() }   // 花瓣上的細脈
        x2.restore()
      }
      x2.fillStyle = 'hsl(45,85%,45%)'; x2.beginPath(); x2.arc(cx, cy, r * 0.17, 0, TAU); x2.fill(); x2.fillStyle = 'hsl(40,70%,32%)'; for (let k = 0; k < 14; k++) { const a = rnd() * TAU, d = rnd() * r * 0.14; x2.fillRect(cx + Math.cos(a) * d - 1, cy + Math.sin(a) * d - 1, 2, 2) }
    }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
    const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 })
    mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif') }   // 雙面卡片的背面不要發黑
    mat.customProgramCacheKey = () => 'farmFlowerCard'
    const card = (u0, u1, w, h, rot, y0 = 0) => { const q = new THREE.PlaneGeometry(w, h).translate(0, y0 + h / 2, 0).rotateY(rot), uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + (u1 - u0) * uv.getX(i)); return q }
    const plant = (kind) => {
      const P = [card(0, 0.5, 0.55, 0.5, 0), card(0, 0.5, 0.55, 0.5, Math.PI / 2)]   // 葉叢
      if (kind === 'y') { P.push(card(0.5, 0.75, 0.42, 0.85, 0.4, 0.18), card(0.5, 0.75, 0.42, 0.85, 0.4 + Math.PI / 2, 0.18)) }   // 油菜花：高 1 m 左右
      else { P.push(card(0.75, 1, 0.38, 0.75, 0.2, 0.12), card(0.75, 1, 0.38, 0.75, 0.2 + Math.PI / 2, 0.12)) }   // 波斯菊
      return mergeGeometries(P)
    }
    const geos = { y: plant('y'), p: plant('p') }
    const m4 = new THREE.Matrix4(), c = new THREE.Color()
    for (const [a, b, kind] of SKIP.includes('flow') ? [] : F.flowers) {
      const list = []
      for (let i = 0, n = Math.round((b - a) * 14 * 9); i < n; i++) {
        const x = a + 0.5 + rnd() * (b - a - 1.0), z = 151.8 + rnd() * 13.4, ph = Math.cos((z - 152) * Math.PI * 2 / 1.1)
        if (ph < -0.4 && rnd() < 0.8) continue   // 畦溝裡少
        list.push([x, z])
      }
      chunked(geos[kind], mat, list.map(([x, z]) => [x, 0, z]), 200, (im, [x, , z], i) => {
        const k = 0.8 + rnd() * 0.45
        im.setMatrixAt(i, m4.compose(V(x, H(x, z) - 0.03, z), qY(rnd() * TAU), V(k, k * (0.85 + rnd() * 0.3), k)))
        if (kind === 'p') { const t = rnd(); c.setRGB(1, 1, 1); if (t < 0.5) c.setRGB(1, 0.78, 0.88); else if (t < 0.85) c.setRGB(0.95, 0.5, 0.72); c.multiplyScalar(0.85 + rnd() * 0.2) }   // 波斯菊：粉、桃紅、白混種
        else c.setHSL(0, 0, 0.85 + rnd() * 0.25)
        im.setColorAt(i, c)
      })
    }
  }

  // ── 掃描植物：田埂雜草、泥面再生稻（綠）、花田（油菜花黃＝蒲公英／毛茛，日日春粉）
  const put = {}, add = (name, x, z, k) => { if (lib?.[name]) (put[name] ??= []).push({ p: V(x, H(x, z) - 0.01, z), q: qY(rnd() * TAU), s: V(k, k * (0.85 + rnd() * 0.3), k) }) }
  const pick = (L) => L[Math.floor(rnd() * L.length)]
  const WEED = ['weed_a', 'weed_b', 'weed_c', 'weed_d', 'weed_e'], GRASS = ['gmed_a', 'gmed_b', 'gmed_c', 'gmed_d', 'gmed_e']
  const YEL = ['dand_a', 'dand_b', 'dand_c', 'dand_d', 'dand_e', 'celan_a', 'celan_b', 'celan_c', 'celan_d', 'celan_e'], PINK = ['peri_a', 'peri_b', 'peri_c', 'peri_d', 'peri_e', 'peri_f']
  for (let i = 0; i < 9000 && (put.__n ?? 0) < 1400; i++) {   // 田埂（離田邊 0.5 m 內）
    const x = F.X0 + rnd() * (F.X1 - F.X0), z = F.rows[0][0] + rnd() * (F.rows[2][1] - F.rows[0][0]), P = farmPlot(x, z)
    if (!P || P.e > 0.45 || Math.abs(z - F.road) < 2.4) continue
    add(rnd() < 0.55 ? pick(GRASS) : pick(WEED), x, z, 0.55 + rnd() * 0.5); put.__n = (put.__n ?? 0) + 1
  }
  for (let i = 0; i < 6000; i++) {   // 剛退水泥面：一叢叢再生稻（綠的草叢）
    const x = F.X0 + rnd() * (F.X1 - F.X0), z = F.rows[0][0] + rnd() * (F.rows[2][1] - F.rows[0][0]), P = farmPlot(x, z)
    if (!P || P.kind !== 'mud' || P.e < 1.2 || rnd() > 0.25) continue
    add(pick(GRASS), x, z, 0.45 + rnd() * 0.35)
  }
  for (const [a, b, kind] of F.flowers) {   // 花田：沿著畦（每 1.1 m 一畦）種
    const L = kind === 'y' ? YEL : PINK, n = Math.round((b - a) * 2)
    for (let i = 0; i < n; i++) {
      const x = a + 0.8 + rnd() * (b - a - 1.6), row = Math.floor(rnd() * 12), z = 152.2 + row * 1.1 + (rnd() - 0.5) * 0.35
      if (z > 165) continue
      add(pick(L), x, z, 0.9 + rnd() * 0.5)
    }
  }
  delete put.__n
  for (const [name, list] of Object.entries(put)) scatter(g, lib[name], list, { wind: 0, cast: false })
  globalThis.__farm = { stub: g.children.length, plants: Object.values(put).reduce((s, l) => s + l.length, 0) }
  return g
}
