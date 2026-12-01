// 嘴巴修形：載入模型時直接改頂點（不是轉骨頭），所以不管牠在做什麼動作，嘴的形狀都一樣。
// 2026-11-18 黑面琵鷺「嘴巴是歪的」→ 自動把嘴尖轉回正前方
// 2026-12-02 使用者「嘴巴一開始就要是直的，不要彎曲」→ 改成「拉直」：
//   沿著嘴的中心線（離頭關節 J 的距離分段、每段取中心）量出彎的嘴，再把每一段排回同一條直線上（截面形狀跟著轉、不變形）；
//   直線方向＝嘴根往嘴尖、但左右偏的部分拿掉（對準身體正前方 -x），上下角度保留（pitch 可以再整支抬／壓，嘴還是直的）。
//   嘴根那一小段（ease）漸變接回頭部，不折出稜角。調整工具 tools/billfix/。
import * as THREE from 'three'

export const BILL_FIX = {
  // 2026-12-02 第一版模型（2026-11-06）：嘴往旁邊彎 → 拉直＋整支綁頭。第二版（嘴直但沒有飯匙）備份在 models/raw/spoonbill-rig-v2-2026-12-02.glb
  // 2026-12-02 使用者：黑面琵鷺用第一版模型、嘴形原封不動；只把嘴整支綁到頭上（rigid）——低頭時嘴根被脖子扯成 Z 字、飯匙被胸口留住拉出灰色薄片
  'spoonbill-rig': { rigid: 1 },
}
// 2026-12-02 使用者「要 Tripo 出來的原樣，我自己手動調」：預設全部＝不改（straighten 0、角度 0、倍數 1、rigid 0）
//   straighten 拉直程度 0～1、yaw／pitch 整支嘴繞嘴根左右／上下轉（度）、roll 繞嘴自己的軸轉、spoon* 飯匙、len 長度、rigid 整支綁頭
export const BILL_DEFAULT = { straighten: 0, yaw: 0, pitch: 0, roll: 0, len: 1, width: 1, widthFrom: 0.6, thick: 1, spoonW: 1, spoonFrom: 0.55, spoonFlat: 1, start: 0.3, ease: 0.12, rigid: 0 }
const NEUTRAL = (p) => !p.straighten && !p.yaw && !p.pitch && !p.roll && p.len === 1 && p.width === 1 && p.thick === 1 && p.spoonW === 1 && p.spoonFlat === 1

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const smooth = (u) => u * u * (3 - 2 * u)

// 每個頂點在貼圖上的「黑度」0～1（亮度 thr+0.08 以上＝0、thr−0.08 以下＝1）；讀不到貼圖回傳 null（就不分顏色）
function darkness(o, thr) {
  const img = o.material?.map?.image, uv = o.geometry.attributes.uv
  if (!img || !uv || typeof document === 'undefined') return null
  try {
    const W = Math.min(512, img.width), H = Math.min(512, img.height), c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H)
    const px = g.getImageData(0, 0, W, H).data, out = new Float32Array(uv.count), fy = o.material.map.flipY
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i) - Math.floor(uv.getX(i)), v0 = uv.getY(i) - Math.floor(uv.getY(i)), v = fy ? 1 - v0 : v0
      const k = (Math.min(H - 1, Math.floor(v * H)) * W + Math.min(W - 1, Math.floor(u * W))) * 4
      const l = (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 255
      out[i] = smooth(clamp((thr + 0.08 - l) / 0.16, 0, 1))
    }
    // 同一個位置的頂點（貼圖接縫拆開的）要一起動，不然會撕開：依位置分組、取最大；再沿著三角形邊平滑兩次（去掉零星的雜點）
    const P = o.geometry.attributes.position, gid = new Int32Array(P.count), map = new Map(); let ng = 0
    for (let i = 0; i < P.count; i++) { const k = `${Math.round(P.getX(i) * 1e4)},${Math.round(P.getY(i) * 1e4)},${Math.round(P.getZ(i) * 1e4)}`; let g2 = map.get(k); if (g2 === undefined) { g2 = ng++; map.set(k, g2) } gid[i] = g2 }
    let gd = new Float32Array(ng); for (let i = 0; i < P.count; i++) gd[gid[i]] = Math.max(gd[gid[i]], out[i])
    const ix = o.geometry.index
    if (ix) for (let it = 0; it < 2; it++) {
      const acc = new Float32Array(ng), cnt = new Float32Array(ng)
      for (let f = 0; f < ix.count; f += 3) { const a = gid[ix.getX(f)], b = gid[ix.getX(f + 1)], c = gid[ix.getX(f + 2)]; acc[a] += gd[b] + gd[c]; acc[b] += gd[a] + gd[c]; acc[c] += gd[a] + gd[b]; cnt[a] += 2; cnt[b] += 2; cnt[c] += 2 }
      gd = gd.map((d, g2) => cnt[g2] ? 0.5 * d + 0.5 * acc[g2] / cnt[g2] : d)
    }
    for (let i = 0; i < P.count; i++) out[i] = smooth(clamp((gd[gid[i]] - 0.22) / 0.16, 0, 1))
    return out
  } catch { return null }
}

export function fixBill(root, p = {}) {
  p = { ...BILL_DEFAULT, ...p }
  const info = []
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return
    const hi = o.skeleton.bones.findIndex((b) => b.name === 'head'); if (hi < 0) return
    const ge = o.geometry, P = ge.attributes.position, N = ge.attributes.normal, SI = ge.attributes.skinIndex, SW = ge.attributes.skinWeight
    const J = new THREE.Vector3().applyMatrix4(o.skeleton.boneInverses[hi].clone().invert()).applyMatrix4(o.bindMatrixInverse)
    const hw = new Float32Array(P.count), cand = [], v = new THREE.Vector3()
    for (let i = 0; i < P.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (SI.getComponent(i, k) === hi) w += SW.getComponent(i, k); hw[i] = w; if (w >= 0.5) cand.push([i, v.fromBufferAttribute(P, i).distanceTo(J)]) }
    cand.sort((a, b) => b[1] - a[1])
    const nt = Math.max(5, Math.floor(cand.length * 0.04)), T = new THREE.Vector3()
    for (let k = 0; k < nt; k++) T.add(v.fromBufferAttribute(P, cand[k][0]))
    T.divideScalar(nt)
    const R = T.distanceTo(J), axis = T.clone().sub(J).normalize()
    // 2026-12-02 只動「嘴」：看貼圖顏色，黑的才是嘴（黑面琵鷺嘴是黑的、喉部羽毛是白的）。只看形狀會把嘴根下面的白羽毛也拉走，多出一片白色
    const dark = darkness(o, p.dark ?? 0.32)
    // 嘴的頂點：頭部權重夠、在 J→T 的錐形裡（跟嘴的大方向差不到約 50°）、離 J 超過 start
    const inBill = (i) => { if (hw[i] < 0.5) return 0; if (dark && !dark[i]) return 0; v.fromBufferAttribute(P, i).sub(J); const r = v.length(); if (r < R * (p.start - 0.06)) return 0; const c = v.dot(axis) / r; return smooth(clamp((c - Math.cos(1.0)) / (Math.cos(0.8) - Math.cos(1.0)), 0, 1)) * (dark ? dark[i] : 1) }
    // 中心線：依離 J 的距離分 32 段，每段的頂點取平均
    const NB = 32, r0 = R * p.start, dr = (R - r0) / NB, sum = Array.from({ length: NB + 1 }, () => [new THREE.Vector3(), 0])
    for (let i = 0; i < P.count; i++) { const w = inBill(i); if (w < 0.99) continue; v.fromBufferAttribute(P, i); const b = Math.round((v.distanceTo(J) - r0) / dr); if (b < 0 || b > NB) continue; sum[b][0].add(v); sum[b][1]++ }
    let C = []; for (let b = 0; b <= NB; b++) if (sum[b][1] >= 3) C.push({ r: r0 + b * dr, p: sum[b][0].clone().divideScalar(sum[b][1]) })
    if (C.length < 6) return
    // 平滑（三點平均兩次），算弧長和切線
    for (let it = 0; it < 2; it++) C = C.map((c, k) => ({ r: c.r, p: k === 0 || k === C.length - 1 ? c.p.clone() : C[k - 1].p.clone().add(c.p).add(C[k + 1].p).divideScalar(3) }))
    let s = 0; C.forEach((c, k) => { if (k) s += c.p.distanceTo(C[k - 1].p); c.s = s })
    C.forEach((c, k) => { const a = C[Math.max(0, k - 1)].p, b = C[Math.min(C.length - 1, k + 1)].p; c.t = b.clone().sub(a).normalize() })
    const C0 = C[0].p.clone(), L = s
    // 直線方向：嘴根→嘴尖，拿掉左右偏（z），保留上下；再加 pitch
    const raw = C[C.length - 1].p.clone().sub(C0), horiz = Math.hypot(raw.x, raw.z)
    const d = new THREE.Vector3(-horiz, raw.y, 0).normalize()
    // 整支嘴繞嘴根轉：左右（繞上下軸，正＝往模型左邊 +z）、上下（繞水平側軸，正＝嘴尖往上）
    const Qm = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (p.yaw || 0) * Math.PI / 180)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, -1), (p.pitch || 0) * Math.PI / 180))
    const neutral = NEUTRAL(p), Qw = new THREE.Quaternion(), qi = new THREE.Quaternion(), qn = new THREE.Quaternion(), rp = new THREE.Vector3()
    const at = (r) => { if (r <= C[0].r) return [C[0], C[0], 0]; for (let k = 1; k < C.length; k++) if (r <= C[k].r) return [C[k - 1], C[k], (r - C[k - 1].r) / (C[k].r - C[k - 1].r)]; const n = C.length; return [C[n - 2], C[n - 1], 1 + (r - C[n - 1].r) / (C[n - 1].r - C[n - 2].r)] }
    const q = new THREE.Quaternion(), cp = new THREE.Vector3(), tg = new THREE.Vector3(), o3 = new THREE.Vector3(), n3 = new THREE.Vector3(), n2 = new THREE.Vector3()
    const side = new THREE.Vector3(0, 1, 0).cross(d).normalize(), up = d.clone().cross(side).normalize()
    let moved = 0, tipI = -1, tipS = -1
    // 2026-12-02 使用者「嘴巴不夠扁」：飯匙（spoonW＝匙最寬處是嘴桿寬的幾倍、spoonFrom 從哪裡開始變寬、spoonFlat 上下壓扁）
    // 先量每一段現在的半寬（拉直後的側向距離最大值），再把每個頂點的側向距離換成目標輪廓：嘴桿 → 漸寬 → 前端半圓收尾
    const NS = 40, cur = new Float32Array(NS + 1), spoon = p.spoonW !== 1 || p.spoonFlat !== 1
    let umax = 1, w0 = 0
    if (spoon) {
      for (let i = 0; i < P.count; i++) { const wc = inBill(i); if (wc < 0.5) continue; v.fromBufferAttribute(P, i); const [a, b, f] = at(v.distanceTo(J)); cp.copy(a.p).lerp(b.p, f); tg.copy(a.t).lerp(b.t, clamp(f, 0, 1)).normalize(); q.setFromUnitVectors(tg, d); o3.copy(v).sub(cp).applyQuaternion(q); const u = (a.s + (b.s - a.s) * f) / L; umax = Math.max(umax, u); const k = clamp(Math.round(u * NS), 0, NS); cur[k] = Math.max(cur[k], Math.abs(o3.dot(side))) }
      const sh = []; for (let k = Math.round(NS * 0.2); k <= Math.round(NS * 0.5); k++) if (cur[k]) sh.push(cur[k]); sh.sort((a, b) => a - b); w0 = sh[sh.length >> 1] || 0.005
      // 每段半寬平滑：先補洞，再前後平均 6 次（一兩個凸出來的頂點不要決定整段的比例，不然會放大出尖刺）
      for (let k = 1; k <= NS; k++) if (!cur[k]) cur[k] = cur[k - 1]
      for (let it = 0; it < 6; it++) { const c2 = cur.slice(); for (let k = 1; k < NS; k++) c2[k] = (cur[k - 1] + 2 * cur[k] + cur[k + 1]) / 4; cur.set(c2) }
    }
    const spoonScale = (u) => {
      if (!spoon || u < p.spoonFrom) return [1, 1]
      const pk = p.spoonFrom + (umax - p.spoonFrom) * 0.72   // 最寬的地方
      const tgt = u < pk ? w0 * (1 + (p.spoonW - 1) * smooth((u - p.spoonFrom) / (pk - p.spoonFrom))) : w0 * p.spoonW * Math.sqrt(Math.max(0.02, 1 - ((u - pk) / (umax - pk + 1e-4)) ** 2))
      const fu = clamp(u * NS, 0, NS), k0 = Math.floor(fu), c0 = (cur[k0] * (1 - (fu - k0)) + cur[Math.min(NS, k0 + 1)] * (fu - k0)) || w0
      return [clamp(tgt / Math.max(c0, w0 * 0.5), 0.3, 6), 1 + (p.spoonFlat - 1) * smooth(clamp((u - p.spoonFrom) / 0.15, 0, 1))]
    }
    for (let i = 0; i < P.count; i++) {
      const wc = inBill(i); if (!wc) continue
      v.fromBufferAttribute(P, i)
      const r = v.distanceTo(J), [a, b, f] = at(r)
      cp.copy(a.p).lerp(b.p, f); tg.copy(a.t).lerp(b.t, clamp(f, 0, 1)).normalize()
      const sArc = a.s + (b.s - a.s) * f
      // 截面：這一段的切線轉到直線方向，截面上的偏移跟著轉
      q.setFromUnitVectors(tg, d)
      o3.copy(v).sub(cp).applyQuaternion(q)
      // 形狀：匙端寬度／厚度（side＝水平垂直於嘴，up＝嘴的上下）、長度
      const u = clamp(sArc / L, 0, 1.2), wf = smooth(clamp((u - p.widthFrom) / Math.max(0.05, 1 - p.widthFrom), 0, 1))
      const ls = o3.dot(side), lu = o3.dot(up), ld = o3.dot(d)
      const [sw, sf] = spoonScale(u)
      o3.copy(side).multiplyScalar(ls * (1 + (p.width - 1) * wf) * sw).addScaledVector(up, lu * (1 + (p.thick - 1) * wf) * sf).addScaledVector(d, ld)
      // 2026-12-02 第一版模型的飯匙是立起來的（參考圖正面對著鏡頭，Tripo 把匙面做成直的）：截面繞嘴的軸轉 roll 度讓它平躺；嘴根 0～20% 漸變，不撕開臉
      if (p.roll) o3.applyAxisAngle(d, p.roll * Math.PI / 180 * smooth(clamp((u - 0.03) / 0.2, 0, 1)))
      if (neutral) continue
      // 拉直的位置 S、不拉直（原本的彎）但套了形狀的位置 Rr，照 straighten 混合
      const S = C0.clone().addScaledVector(d, sArc * p.len).add(o3)
      qi.copy(q).invert(); rp.copy(o3).applyQuaternion(qi).add(C0.clone().lerp(cp, 1).sub(C0).multiplyScalar(p.len).add(C0))
      const nv = rp.lerp(S, p.straighten)
      // 整支嘴繞嘴根轉（左右、上下）
      nv.sub(C0).applyQuaternion(Qm).add(C0)
      // 嘴根漸變接回頭部
      const w = wc * smooth(clamp((r - r0) / Math.max(1e-4, R * p.ease), 0, 1))
      v.lerp(nv, w)
      P.setXYZ(i, v.x, v.y, v.z)
      if (N) { n3.fromBufferAttribute(N, i); qn.identity().slerp(q, p.straighten).premultiply(Qm); n2.copy(n3).applyQuaternion(qn); n3.lerp(n2, w).normalize(); N.setXYZ(i, n3.x, n3.y, n3.z) }
      moved++
      if (w > 0.9 && sArc > tipS) { tipS = sArc; tipI = i }
    }
    o.userData.billTip = tipI   // 嘴尖的頂點（birds.js 掃水時對水面用）
    // 2026-12-02 嘴整支綁死在頭上：嘴根那圈頂點原本有一部分權重在脖子上，頭轉很大（掃水時頭跟脖子差 100° 以上）就被扯出折痕。
    // 錐形裡、離 J 超過 start 再往內一點的頂點，權重漸變成 100% 頭（不管原本頭的權重多少）
    let rebound = 0
    if (p.rigid) for (let i = 0; i < P.count; i++) {
      // 2026-12-02 黑面琵鷺第一版：飯匙有一批頂點 head 0.7＋chest 0.19（綁骨時嘴垂在胸前、被分到胸口）→ 低頭時被胸口留住，拉出一片灰色薄片。
      // 離頭關節超過嘴長 45%、本來就大半綁頭的（一定是嘴）直接整個綁頭
      { const rr = v.fromBufferAttribute(P, i).distanceTo(J); if (hw[i] >= 0.5 && rr > R * 0.45) { let hk = -1; for (let k = 0; k < 4; k++) if (SI.getComponent(i, k) === hi) hk = k; if (hk >= 0) { for (let k = 0; k < 4; k++) SW.setComponent(i, k, k === hk ? 1 : 0); rebound++; continue } } }
      if (hw[i] < 0.2 && !(dark && dark[i] > 0.5)) continue   // 白羽毛：只動本來就有一部分綁在頭上的；黑的（嘴）不管原本綁哪裡都綁到頭（不然嘴下緣有幾個頂點留在脖子上，被拉成一片灰色的薄片）
      if (dark && dark[i] < 0.02) continue   // 只綁嘴（黑的，包含邊緣），白羽毛照原本的權重
      v.fromBufferAttribute(P, i).sub(J); const r = v.length(); if (r < R * (p.start - 0.06)) continue
      const c = v.dot(axis) / r, cw = smooth(clamp((c - Math.cos(0.8)) / (Math.cos(0.6) - Math.cos(0.8)), 0, 1)); if (!cw) continue
      const a = cw * smooth(clamp((r - R * (p.start - 0.06)) / (R * 0.08), 0, 1)); if (a <= 0) continue
      let hk = -1; for (let k = 0; k < 4; k++) if (SI.getComponent(i, k) === hi) hk = k
      if (hk < 0) { let lo = 0; for (let k = 1; k < 4; k++) if (SW.getComponent(i, k) < SW.getComponent(i, lo)) lo = k; hk = lo; const old = SW.getComponent(i, lo); SI.setComponent(i, lo, hi); SW.setComponent(i, lo, 0); const tot = 1 - old || 1; for (let k = 0; k < 4; k++) if (k !== lo) SW.setComponent(i, k, SW.getComponent(i, k) / tot) }
      for (let k = 0; k < 4; k++) SW.setComponent(i, k, SW.getComponent(i, k) * (1 - a) + (k === hk ? a : 0))
      rebound++
    }
    if (rebound) { SI.needsUpdate = true; SW.needsUpdate = true }
    if (!neutral) { P.needsUpdate = true; if (N) N.needsUpdate = true; ge.computeBoundingBox(); ge.computeBoundingSphere() }
    const bend = C.reduce((m, c) => Math.max(m, c.t.angleTo(C[0].t)), 0)
    info.push({ rebound, mesh: o.name, bendDeg: +(bend * 180 / Math.PI).toFixed(1), yawDeg: +(Math.atan2(raw.z, -raw.x) * 180 / Math.PI).toFixed(1), len: +L.toFixed(3), moved, segs: C.length })
  })
  return info
}
