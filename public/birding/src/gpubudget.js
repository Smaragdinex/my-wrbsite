// 顯示記憶體預算（低記憶體裝置：iPad、手機）
// 2026-12-15 使用者 iPad：「走一走會再跳出讀取」「後來顯示記憶體不夠」。
// three.js 的模型、貼圖是「第一次畫到才送進顯示卡，之後永遠留著」：站在入口只佔一部分，走過的地方越多佔越多（量到 468 MB → 890 MB），
// 走一圈就超過 iPad 給一個分頁的上限。這裡記下每個模型／貼圖最後一次被畫到的時間，總量超過預算就把最久沒畫到的從顯示卡卸掉
// （geometry.dispose()／texture.dispose()：網頁這邊的資料還在，下次畫到 three 會自己再送一次）。正在畫的東西不會被卸。
//
// 不追蹤、所以不會卸的：畫布（render target）、資料已經被丟掉的模型（草的 gA／gB 上傳後就釋放，卸了送不回去）、影片貼圖。
export function createGpuBudget(renderer, { budgetMB = 400, minAgeMs = 4000, onMissing = null, keepTex = null, canPage = null, onPage = null } = {}) {   // 12-18 canPage(t)：網頁那份丟了、但留有壓縮檔，可以卸（卸之前呼叫 onPage(t)，之後畫到會走 onMissing 拿回來）   // keepTex(t)：這張貼圖不要卸（等著丟網頁那份的靜態貼圖，卸了反而丟不掉）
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
    if (img.__freed) return canPage?.(t) && t.source.__px ? t.source.__px * 4 * (t.generateMipmaps ? 1.33 : 1) : -1
    if (0) return -1       // __freed：網頁這邊那一份已經丟掉（world.js freeTexCPU），卸了送不回去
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
    if (material) for (const t of texList(material)) { if (t.source.__out) onMissing?.(t); let e = texs.get(t); if (!e) { const b = texBytes(t); if (b > 0) e = track(texs, t, b) } if (e) e.seen = now }
  }

  // 每一次畫（主畫面、倒影、陰影都走這裡）記下用到的模型和材質
  const rbd = renderer.renderBufferDirect, props = renderer.properties
  const progMats = new Set()   // 畫過的材質（含陰影的深度材質，那些不在場景裡，掃場景掃不到）
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    if (st.on) mark(geometry, object?.material && !Array.isArray(object.material) ? object.material : material)   // 陰影那一遍用的是深度材質，貼圖要看物件自己的
    const r = rbd.call(this, camera, scene, geometry, material, object, group)
    const p = props.get(material).currentProgram; if (p) { p.__seen = now; progMats.add(material) }   // 這一次畫用的著色器程式
    return r
  }

  // 2026-12-15 著色器程式也要收：量到進場時有 924 個程式、走一圈（含晚上、下雨）真的用到的只有 631 個——
  // 其餘 400 個是載入過程留下的（場景還在蓋、燈的數量還在變、烘遠景替身、拍店外全景時各編一版，之後再也用不到）。
  // three 的材質會一直抓著它用過的每一版，永遠不放；iPad Safari 一個程式在顯示程序佔 0.15～0.35 MB（tools/memwalk/progtest.html 量的）。
  // sweepPrograms(maxAgeMs)：超過這麼久沒畫到的版本，從抓著它的材質上拿掉；沒有材質抓著了就刪。之後真的又要用，three 會重編（那一格會頓一下）。
  const progStat = { freed: 0, kept: 0 }
  function sweepPrograms(maxAgeMs, root) {
    const list = renderer.info.programs; if (!list) return 0
    const stale = new Set()
    for (const p of list) { if (p.__seen == null) p.__seen = now; else if (now - p.__seen > maxAgeMs) stale.add(p) }
    if (!stale.size) return 0
    const mats = new Set(progMats)
    root?.traverse((o) => { const m = o.material; if (!m) return; if (Array.isArray(m)) for (const q of m) mats.add(q); else mats.add(m); for (const k of ['customDepthMaterial', 'customDistanceMaterial']) if (o[k]) mats.add(o[k]) })
    let n = 0
    for (const m of mats) {
      if (!props.has(m)) { progMats.delete(m); continue }            // 已經 dispose 的材質
      const mp = props.get(m), map = mp.programs; if (!map) continue
      for (const [key, p] of map) {
        if (!stale.has(p)) continue
        map.delete(key)
        if (mp.currentProgram === p) m.needsUpdate = true             // 下次畫到時重新找（或重編）一版
        if (--p.usedTimes <= 0) { const i = list.indexOf(p); if (i >= 0) { list[i] = list[list.length - 1]; list.pop() } p.destroy(); n++ }
      }
    }
    progStat.freed += n; progStat.kept = list.length
    return n
  }
  // 「從現在起沒用到的都算舊的」：預熱開始前呼叫一次，預熱＋進場後沒畫到的版本就能在第一次 sweep 收掉
  const progEpoch = () => { for (const p of renderer.info.programs ?? []) p.__seen = -1e12 }

  // 每格呼叫（畫之前）；大約每秒檢查一次
  // 2026-12-16 以前超過預算時同一格一次卸 280 多個、卡 90 ms → 每格最多卸 PER_FRAME 個，接下來幾格繼續卸到目標為止
  const PER_FRAME = 24
  let lastSweep = 0, draining = false
  function update() {
    now = performance.now()
    if (now - matScanAt > 10000) { matScanAt = now; matGen++ }      // 材質換了貼圖：每 10 秒重掃一次
    if (!st.on || (!draining && now - lastSweep < 1000)) return
    lastSweep = now
    const budget = st.budgetMB * 1e6
    // 12-15 網頁那份已經丟掉的貼圖（__freed）卸不了：不算進預算，不然這種貼圖越來越多（每隻鳥 3 MB）之後，預算全被它們佔走，模型變成每秒都在卸了又送
    let pinned = 0; for (const [x, e] of texs) if ((x.image?.__freed && !canPage?.(x)) || keepTex?.(x)) pinned += e.bytes
    st.pinnedMB = pinned / 1e6
    if (st.total - pinned <= (draining ? budget * 0.88 : budget)) { draining = false; return }
    draining = false; let n = 0
    const old = []
    for (const [x, e] of geos) if (now - e.seen > minAgeMs) old.push([x, e, 0])
    for (const [x, e] of texs) if (now - e.seen > minAgeMs) old.push([x, e, 1])
    old.sort((a, b) => a[1].seen - b[1].seen)
    const goal = budget * 0.88 + pinned                               // 一次多卸一點，不要每秒都在卸
    for (const [x, e, isTex] of old) {
      if (st.total <= goal) break
      if (n >= PER_FRAME) { draining = true; break }
      if (!isTex && geoBytes(x) < 0) { st.total -= e.bytes; geos.delete(x); continue }   // 資料後來被丟掉了：不能卸，也不再追蹤
      if (isTex && ((x.image?.__freed && !canPage?.(x)) || keepTex?.(x))) continue                          // 還在顯示卡裡、只是不能卸：照樣算在總量裡
      if (isTex && texBytes(x) < 0) { st.total -= e.bytes; texs.delete(x); continue }
      st.out++; n++; st.outMB += e.bytes / 1e6
      if (isTex && x.image?.__freed) onPage?.(x)
      x.dispose()                                                     // dispose 事件裡會扣掉、移出清單
    }
  }
  // 全部卸掉（測試用：卸完再畫一次，畫面要跟卸之前一模一樣）
  const flush = () => { let n = 0; for (const [x] of [...geos, ...texs]) { const isTex = !!x.isTexture; if ((isTex ? texBytes(x) : geoBytes(x)) < 0) continue; if (isTex && x.image?.__freed) onPage?.(x); x.dispose(); n++ } return n }
  // 現在這幾秒真的有畫到的量（MB）：定預算用
  const working = (ms = 5000) => { let n = 0; for (const e of geos.values()) if (now - e.seen < ms) n += e.bytes; for (const e of texs.values()) if (now - e.seen < ms) n += e.bytes; return n / 1e6 }
  return { update, flush, sweepPrograms, progEpoch, progStat, _geos: geos, _texs: texs, stat: st, working, get totalMB() { return st.total / 1e6 }, get counts() { return [geos.size, texs.size] } }
}
