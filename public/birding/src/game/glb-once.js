// 2026-12-14 同一個 glb 只下載一次：相機行、手上的相機、山頂小屋都要 models/camera/*.glb，以前各抓各的（一個不帶 ?v → 多下載 3.3 MB）
// loadOnce(路徑) → 下載（同路徑共用同一個 Promise、一律帶版本號），每次呼叫各自解析一份（各自的材質可以自己改，不會互相影響）
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
const VER = new URL(import.meta.url).searchParams.get('v') ?? ''
// 2026-12-15 iPad 記憶體不足（完整盤點）：程式裡十幾個地方各自 new DRACOLoader（相機行 7 個、鳥、山頂…），每個最多開 4 條背景執行緒，
//   每條各有一份解碼器（WASM，記憶體只會長大到解過最大的模型那麼大），而且沒有人關 → 載完後白佔好幾百 MB。
//   這裡統一修補：每個解碼器最多 2 條執行緒，6 秒沒有工作就把執行緒關掉（下次要解再開，解碼器程式在瀏覽器快取裡）
{ const P = DRACOLoader.prototype
  if (!P.__trimPatched) {
    P.__trimPatched = true
    const dg = P.decodeGeometry
    P.decodeGeometry = function (buf, cfg) {
      if (this.workerLimit > 2) this.workerLimit = 2
      this.__pend = (this.__pend || 0) + 1; clearTimeout(this.__trimT)
      const done = () => { if (--this.__pend > 0) return; this.__trimT = setTimeout(() => { if (this.__pend > 0) return; for (const w of this.workerPool) w.terminate(); this.workerPool.length = 0 }, 6000) }
      const p = dg.call(this, buf, cfg); p.then(done, done); return p
    }
  }
}
export const sharedDraco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')
const loader = new GLTFLoader().setDRACOLoader(sharedDraco)
const bufs = new Map()
export function fetchOnce(path) {
  const url = path.includes('?') ? path : `${path}?v=${VER}`
  let p = bufs.get(url)
  if (!p) { p = fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.arrayBuffer() }); bufs.set(url, p) }
  return p
}
export async function loadOnce(path) {
  const buf = await fetchOnce(path)
  return loader.parseAsync(buf, path.replace(/[^/]*$/, ''))
}
