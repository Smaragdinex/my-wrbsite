// 2026-12-17 使用者：「記憶體在網頁要縮小」。模型的頂點資料本來全部用 32 位元小數存：法線、貼圖座標、骨頭權重不需要那麼細 →
// 法線 12 → 4 位元組、貼圖座標 8 → 4、骨頭權重 16 → 8（畫面看不出差別）。網頁這邊和顯示卡兩份都變小。
// 時機：three 第一次要把一個模型送進顯示卡時，會先在它身上登記 'dispose'（WebGLGeometries.get）→ 就在那一刻換掉，鳥、樹、岩石、相機行一次涵蓋。
// ?compact=0 關掉（對照用）
import * as THREE from 'three'
const MIN = 600, done = new WeakMap(), seen = new WeakSet(), BA = THREE.BufferAttribute
export const compactStat = { n: 0, mb: 0 }
const ok = (a) => a && a.isBufferAttribute && !a.isInstancedBufferAttribute && a.array instanceof Float32Array && a.usage === THREE.StaticDrawUsage && !a.updateRanges?.length && a.count >= MIN && a.onUploadCallback === BA.prototype.onUploadCallback
function put(g, k, a, make) {
  let b = done.get(a)
  if (b === undefined) { const r = make(a); b = r ? new BA(...r) : null; done.set(a, b); if (b) { b.name = a.name; compactStat.n++; compactStat.mb += (a.array.byteLength - b.array.byteLength) / 1048576 } }
  if (b) g.attributes[k] = b
}
const c1 = (v) => v > 1 ? 1 : v < -1 ? -1 : v
const normal = ({ array: A, count: n }) => { const o = new Int8Array(n * 4)
  for (let i = 0; i < n; i++) { const x = A[i * 3], y = A[i * 3 + 1], z = A[i * 3 + 2], l = Math.hypot(x, y, z); if (l > 1.02) return null; o[i * 4] = Math.round(c1(x) * 127); o[i * 4 + 1] = Math.round(c1(y) * 127); o[i * 4 + 2] = Math.round(c1(z) * 127) } return [o, 4, true] }
const uv = ({ array: A }) => { for (let i = 0; i < A.length; i++) if (!(A[i] >= 0 && A[i] <= 1)) return null; const o = new Uint16Array(A.length); for (let i = 0; i < A.length; i++) o[i] = Math.round(A[i] * 65535); return [o, 2, true] }
const weight = ({ array: A, count: n }) => { const o = new Uint16Array(n * 4)
  for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let c = 0; c < 4; c++) { const v = A[i * 4 + c]; if (!(v >= 0 && v <= 1.0001)) return null; const q = o[i * 4 + c] = Math.round(Math.min(1, v) * 65535); s += q; if (q > o[i * 4 + m]) m = c } const t = A[i * 4] + A[i * 4 + 1] + A[i * 4 + 2] + A[i * 4 + 3]; if (Math.abs(t - 1) < 0.002) o[i * 4 + m] += 65535 - s } return [o, 4, true] }   // 四個權重加起來剛好 1（不然頂點會抖）
function compact(g) {
  if (g.isInstancedBufferGeometry || Object.keys(g.morphAttributes).length) return
  const a = g.attributes
  if (ok(a.normal) && a.normal.itemSize === 3) put(g, 'normal', a.normal, normal)
  if (ok(a.uv) && a.uv.itemSize === 2) put(g, 'uv', a.uv, uv)
  if (ok(a.skinWeight) && a.skinWeight.itemSize === 4) put(g, 'skinWeight', a.skinWeight, weight)
}
// 要跟別的模型合併（batch.js）之前：換回 32 位元小數，格式才對得上
export function expand(g) { for (const k of ['normal', 'uv', 'skinWeight']) { const a = g.attributes[k]; if (!a || a.array instanceof Float32Array || !a.normalized) continue; const n = k === 'normal' ? 3 : a.itemSize, o = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) o[i * n + c] = a.getComponent(i, c); g.setAttribute(k, new BA(o, n)) } return g }
if (typeof location === 'undefined' || !/[?&]compact=0/.test(location.search)) {
  const P = THREE.BufferGeometry.prototype, add = P.addEventListener
  P.addEventListener = function (type, fn) {
    if (type === 'dispose' && fn?.name === 'onGeometryDispose' && !seen.has(this)) { seen.add(this); try { compact(this) } catch (e) { console.warn('compact', e) } }
    return add.call(this, type, fn)
  }
}
