// 2026-12-14 同一個 glb 只下載一次：相機行、手上的相機、山頂小屋都要 models/camera/*.glb，以前各抓各的（一個不帶 ?v → 多下載 3.3 MB）
// loadOnce(路徑) → 下載（同路徑共用同一個 Promise、一律帶版本號），每次呼叫各自解析一份（各自的材質可以自己改，不會互相影響）
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
const VER = new URL(import.meta.url).searchParams.get('v') ?? ''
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
