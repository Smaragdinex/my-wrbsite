// 顯示記憶體預算（低記憶體裝置：iPad、手機）
// 2026-12-15 使用者 iPad：「走一走會再跳出讀取」「後來顯示記憶體不夠」。
// three.js 的模型、貼圖是「第一次畫到才送進顯示卡，之後永遠留著」：站在入口只佔一部分，走過的地方越多佔越多（量到 468 MB → 890 MB），
// 走一圈就超過 iPad 給一個分頁的上限。這裡記下每個模型／貼圖最後一次被畫到的時間，總量超過預算就把最久沒畫到的從顯示卡卸掉
// （geometry.dispose()／texture.dispose()：網頁這邊的資料還在，下次畫到 three 會自己再送一次）。正在畫的東西不會被卸。
//
// 不追蹤、所以不會卸的：畫布（render target）、資料已經被丟掉的模型（草的 gA／gB 上傳後就釋放，卸了送不回去）、影片貼圖。
export function createGpuBudget(renderer, { budgetMB = 400, minAgeMs = 4000 } = {}) {
  const geos = new Map(), texs = new Map(), matTex = new WeakMap(), hooked = new WeakSet()
  const st = { total: 0, out: 0, outMB: 0, budgetMB, on: true }
  let now = performance.now(), matScanAt = 0, matGen = 0

  const arrOf = (a) => a?.isInterleavedBufferAttribute ? a.data?.array : a?.array
  const geoBytes = (g) => {
    let n = 0; const seen = new Set()
    const add = (a) => { const arr = arrOf(a); if (!arr) return false; if (!seen.has(arr)) { seen.add(arr); n += arr.byteLength }; return true }
    if (g.index && !add(g.index)) return -1
    for (const k in g.attributes) if (!add(g.attributes[k])) return -1
    for (const k in g.morphAttributes) for (const a of g.morphAttributes[k]) if (!add(a)) return -1
    return n
  }
  const texBytes = (t) => {
    if (t.isRenderTargetTexture || t.isVideoTexture || t.isDepthTexture || t.isFramebufferTexture) return -1
    if (t.isCompressedTexture) { let n = 0; for (const m of t.mipmaps ?? []) n += m.data?.byteLength ?? 0; return n || -1 }
    const img = t.image; if (!img) return -1
    const one = (i) => (i?.width | 0) * (i?.height | 0) * (i?.depth | 0 || 1)
    const px = Array.isArray(img) ? img.reduce((s, i) => s + one(i), 0) : one(img)
    if (!px) return -1                                   // 已經關掉的 ImageBitmap（寬高 0）：送不回去，不碰
    if (t.isDataTexture || t.isData3DTexture || t.isDataArrayTexture) { if (!img.data) return -1; return img.data.byteLength * (t.generateMipmaps ? 1.33 : 1) }
    return px * 4 * (t.generateMipmaps || t.mipmaps?.length ? 1.33 : 1)
  }
  const track = (map, x, bytes) => {
    const e = { bytes, seen: now }; map.set(x, e); st.total += bytes
    if (!hooked.has(x)) { hooked.add(x); x.addEventListener('dispose', () => { const q = map.get(x); if (q) { st.total -= q.bytes; map.delete(x) } }) }   // 別人卸掉的也要記帳
    return e
  }
  const texList = (m) => {
    let c = matTex.get(m); if (c && c.gen === matGen) return c.list
    const list = []
    const put = (v) => { if (v && v.isTexture && !list.includes(v)) list.push(v) }
    for (const k in m) put(m[k])
    if (m.uniforms) for (const k in m.uniforms) put(m.uniforms[k]?.value)
    matTex.set(m, { gen: matGen, list }); return list
  }
  const mark = (geometry, material) => {
    if (geometry) { let e = geos.get(geometry); if (!e) { const b = geoBytes(geometry); if (b > 0) e = track(geos, geometry, b) } if (e) e.seen = now }
    if (material) for (const t of texList(material)) { let e = texs.get(t); if (!e) { const b = texBytes(t); if (b > 0) e = track(texs, t, b) } if (e) e.seen = now }
  }

  // 每一次畫（主畫面、倒影、陰影都走這裡）記下用到的模型和材質
  const rbd = renderer.renderBufferDirect
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    if (st.on) mark(geometry, object?.material && !Array.isArray(object.material) ? object.material : material)   // 陰影那一遍用的是深度材質，貼圖要看物件自己的
    return rbd.call(this, camera, scene, geometry, material, object, group)
  }

  // 每格呼叫（畫之前）；大約每秒檢查一次
  let lastSweep = 0
  function update() {
    now = performance.now()
    if (now - matScanAt > 10000) { matScanAt = now; matGen++ }      // 材質換了貼圖：每 10 秒重掃一次
    if (!st.on || now - lastSweep < 1000) return
    lastSweep = now
    const budget = st.budgetMB * 1e6
    if (st.total <= budget) return
    const old = []
    for (const [x, e] of geos) if (now - e.seen > minAgeMs) old.push([x, e, 0])
    for (const [x, e] of texs) if (now - e.seen > minAgeMs) old.push([x, e, 1])
    old.sort((a, b) => a[1].seen - b[1].seen)
    const goal = budget * 0.88                                        // 一次多卸一點，不要每秒都在卸
    for (const [x, e, isTex] of old) {
      if (st.total <= goal) break
      if (!isTex && geoBytes(x) < 0) { st.total -= e.bytes; geos.delete(x); continue }   // 資料後來被丟掉了：不能卸，也不再追蹤
      if (isTex && texBytes(x) < 0) { st.total -= e.bytes; texs.delete(x); continue }
      st.out++; st.outMB += e.bytes / 1e6
      x.dispose()                                                     // dispose 事件裡會扣掉、移出清單
    }
  }
  // 全部卸掉（測試用：卸完再畫一次，畫面要跟卸之前一模一樣）
  const flush = () => { let n = 0; for (const [x] of [...geos, ...texs]) { const isTex = !!x.isTexture; if ((isTex ? texBytes(x) : geoBytes(x)) < 0) continue; x.dispose(); n++ } return n }
  // 現在這幾秒真的有畫到的量（MB）：定預算用
  const working = (ms = 5000) => { let n = 0; for (const e of geos.values()) if (now - e.seen < ms) n += e.bytes; for (const e of texs.values()) if (now - e.seen < ms) n += e.bytes; return n / 1e6 }
  return { update, flush, _geos: geos, _texs: texs, stat: st, working, get totalMB() { return st.total / 1e6 }, get counts() { return [geos.size, texs.size] } }
}
