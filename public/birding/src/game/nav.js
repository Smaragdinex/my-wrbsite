// 手機導航（2026-12-18）
// 使用者：「可以加入手機會有導航功能嗎 問Irene 他跟你說老鷹在哪 會導航到那附近」「或者導航可以到各區域」
//        「導航就是我們手機拿起來 他在手機上顯示」「代表玩家可以邊走邊看導航 跟我們真實一樣」「用 A* 演算法 最短路徑」
// 路網：models/nav/navgraph.json（{ n: [[x, z]…], e: [[a, b]…] }，UE 版 Tools/nav/build.py 從 layout.js 的步道資料做的，
//       每 3 m 一個節點，2,705 節點、3,990 條邊；網頁和 UE 用同一份）。
// A*：g＝走過的步道長度、h＝到終點的直線距離。起點／終點取最近的節點；直線不到 30 m、或繞去步道反而更遠就直接連直線。
// 畫面（phone.js 的 .ph-nav）：上面綠色橫幅＝轉彎提示＋目的地・剩餘公尺；下面地圖「前方朝上」，跟著玩家轉。
// 注意：M 地圖是 x 朝右、z 朝上，但實際面向 +x 時右手邊是 +z（左右鏡像）——轉向一律用玩家的右手向量 (-fz, fx) 算，不用地圖角度相減。
const GRAPH_URL = 'models/nav/navgraph.json?v=7'   // v2（12-18）：睡蓮園改走橋和島上石板路，舊步道穿過湖面的點拿掉（使用者：「他卡在橋下」）
let G = null, loading = null
function loadGraph() {
  return loading ??= fetch(GRAPH_URL).then((r) => r.json()).then((d) => {
    const N = d.n.length, adj = Array.from({ length: N }, () => [])
    for (const [a, b] of d.e) { const w = Math.hypot(d.n[a][0] - d.n[b][0], d.n[a][1] - d.n[b][1]); adj[a].push([b, w]); adj[b].push([a, w]) }
    G = { n: d.n, adj, h: new Map(d.h ?? []) }   // h：螺旋木道離地 1.5 m 以上的節點 → 高度
    return G
  }).catch((e) => { console.warn('nav graph', e); loading = null; return null })
}
// 2026-12-18（跟 UE 同規則）：Irene 圈的翠鳥在池邊，路線卻被帶上螺旋木道（平面最近的點在山上那層）→ 目的地不選高處的點（feet 不給）；
// 起點只有玩家真的站在木道上（4 m 內、高度差 2.5 m 內）才用高處的點，否則只選地面的點
function nearest(x, z, feet = null) { let best = -1, bd = 1e18; for (let i = 0; i < G.n.length; i++) { const dx = G.n[i][0] - x, dz = G.n[i][1] - z, d = dx * dx + dz * dz; if (d >= bd) continue; const hh = G.h.get(i); if (hh != null && !(feet != null && d < 16 && Math.abs(hh - feet) < 2.5)) continue; bd = d; best = i } return [best, Math.sqrt(bd)] }
// A*（二元堆）。2026-12-19 使用者實測「沒走最短路徑」：以前起點／終點只接最近的一個路網點，鳥在草地／水邊時常常接到繞遠的那條路
// （Web Bird 抽 300 組：139 組多繞 5 m 以上，最多 190 m）。跟 UE 同一套：
//   終點：離最近地面點超過 2.5 m → dE+12 m 內的地面點都是候選，各加「點到目的地直線 ×1.3」接到虛擬終點；2.5 m 內（就在步道上）只用最近點，不然會把湖對岸當附近
//   起點：站在架高木道上只用那個點；地面上離最近點超過 2.5 m → dS+8 m 內的地面點都當起點，g 初值＝直線 ×1.3
//   h＝到目的地的直線距離（不會高估）；回溯從實際選中的那個終點節點開始
const OFF = 1.3
// 2026-12-19 候選點還要「從最近點沿路網 60 m 內走得到」（跟 UE 同）：隔著湖或欄杆的另一條路直線很近、沿路很遠，選到它線就會畫過水面
function reach(s, lim = 60) { const g = new Map([[s, 0]]), q = [s]; for (let k = 0; k < q.length; k++) { const u = q[k], gu = g.get(u); for (const [v, w] of G.adj[u]) { const ng = gu + w; if (ng <= lim && ng < (g.get(v) ?? Infinity)) { g.set(v, ng); q.push(v) } } } return g }   // 範圍小，不用堆（重複鬆弛到收斂）
function around(x, z, r, from) { const out = [], r2 = r * r, ok = reach(from); for (let i = 0; i < G.n.length; i++) { if (G.h.has(i) || !ok.has(i)) continue; const dx = G.n[i][0] - x, dz = G.n[i][1] - z, d = dx * dx + dz * dz; if (d <= r2) out.push([i, Math.sqrt(d)]) } return out }
function astar(starts, ends, tx, tz) {
  const N = G.n.length, g = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N), endC = new Map(ends)
  const h = (i) => Math.hypot(G.n[i][0] - tx, G.n[i][1] - tz), heap = []
  const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } } return top }
  for (const [i, c] of starts) if (c < g[i]) { g[i] = c; push([c + h(i), i]) }
  let best = Infinity, bestN = -1   // 虛擬終點：g[u] + endC[u] 最小的那個
  while (heap.length) {
    const [f, u] = pop(); if (f >= best) break; if (done[u]) continue; done[u] = 1
    const ec = endC.get(u); if (ec != null && g[u] + ec < best) { best = g[u] + ec; bestN = u }
    for (const [v, w] of G.adj[u]) { const ng = g[u] + w; if (ng < g[v]) { g[v] = ng; from[v] = u; push([ng + h(v), v]) } }
  }
  if (bestN < 0) return null
  const out = []; for (let k = bestN; k !== -1; k = from[k]) out.push(k); out.reverse()
  return { nodes: out, len: best, s: out[0] }   // len＝含兩端離路那一段（×1.3）
}
// 從 (x, z) 到 (tx, tz) 的路線（折線，含頭尾）
// oneEnd：目的地是分區／相機行（一個範圍的中心，可能在湖心）→ 終點只用最近的步道點；多候選只給鳥用。
// 不然荷花湖會從橋中段直接拉線到湖心，線畫在水面上（沿路 60 m 的限制擋不住：橋中段和橋頭是同一條路）
export function planRoute(x, z, tx, tz, feet = null, oneEnd = false) {
  const straight = Math.hypot(tx - x, tz - z), direct = [[x, z], [tx, tz]]
  if (!G || straight < 30) return direct
  const [s, ds] = nearest(x, z, feet), [t, dt] = nearest(tx, tz); if (s < 0 || t < 0) return direct
  const high = G.h.has(s)
  if (!high && ds + dt > straight) return direct   // 光是走去步道、再從步道走去目的地就比直線遠
  const starts = high || ds <= 2.5 ? [[s, high ? ds : ds * OFF]] : around(x, z, ds + 8, s).map(([i, d]) => [i, d * OFF])
  const ends = oneEnd || dt <= 2.5 ? [[t, dt * OFF]] : around(tx, tz, dt + 12, t).map(([i, d]) => [i, d * OFF])
  const r = astar(starts, ends, tx, tz); if (!r) return direct
  if (!high && r.len > Math.max(straight * 4, straight + 150) && straight < 80) return direct   // 很近卻要繞一大圈：直接走
  const pts = [[x, z], ...r.nodes.map((i) => G.n[i]), [tx, tz]]
  // 開頭別往回走：玩家已經在路線中段旁邊的話，從最近的那一點接上去
  let bi = 1, bd = 1e9; for (let i = 1; i < Math.min(pts.length - 1, 14); i++) { const d = Math.hypot(pts[i][0] - x, pts[i][1] - z); if (d < bd - 0.5) { bd = d; bi = i } }
  const out = [[x, z], ...pts.slice(bi)]
  // 2026-12-19 使用者：「他一直說 turn left turn right turn around 很像智障導航」→ 只有岔路口才報轉彎；路口＝路網上接 3 條以上的點（同一條步道自己彎來彎去不算）
  //   路網有很多並排、交叉的小段（523 個點接 3 條以上），所以「真的岔路」還要：有一條不在路線上的岔出去 12 m 以上、離路線 6 m 以上；
  //   轉彎角度看路口前後各 4～14 m 的走向（超過 50 度才算）；20 m 內的轉彎併成一個
  out.turns = []
  { const onR = new Set(r.nodes), cum = [0]; for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]))
    const far = (q) => { for (const p of out) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 6) return false; return true }
    const branch = (i) => { const g = new Map([[i, 0]]), st = [i]; while (st.length) { const u = st.pop(), gu = g.get(u); for (const [v, w] of G.adj[u]) { if (onR.has(v) || gu + w > 30 || (g.get(v) ?? 1e9) <= gu + w) continue; g.set(v, gu + w); if (gu + w >= 12 && far(G.n[v])) return true; st.push(v) } } return false }
    for (let k = 1; k < out.length - 1; k++) { const ni = r.nodes.find((i) => G.n[i] === out[k]); if (ni == null || G.adj[ni].length < 3) continue
      const sK = cum[k]; if (sK < 6 || cum[cum.length - 1] - sK < 6) continue
      const a = along(out, Math.max(0, sK - 14)), b = along(out, Math.max(0, sK - 4)), c = along(out, sK + 4), e = along(out, sK + 14), ux = b[0] - a[0], uz = b[1] - a[1], wx = e[0] - c[0], wz = e[1] - c[1], lu = Math.hypot(ux, uz), lw = Math.hypot(wx, wz)
      if (lu < 1 || lw < 1) continue
      const cos = (ux * wx + uz * wz) / lu / lw; if (cos > Math.cos(50 * Math.PI / 180) || !branch(ni)) continue
      const last = out.turns[out.turns.length - 1]; if (last && sK - last.s < 20) { if (cos < last.cos) Object.assign(last, { x: out[k][0], z: out[k][1], s: sK, cos, right: wx * -uz + wz * ux > 0 }); continue }
      out.turns.push({ x: out[k][0], z: out[k][1], s: sK, cos, right: wx * -uz + wz * ux > 0 }) } }
  return out
}
const lenOf = (p) => { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L }
// 沿折線往前 d 公尺的點
function along(p, d) { for (let i = 1; i < p.length; i++) { const L = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (d <= L || i === p.length - 1) { const t = L > 1e-6 ? Math.min(1, d / L) : 1; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t] } d -= L } return p[p.length - 1] }

export function createNav({ camera, tr, toast, onChange, lang = 'zh', busy }) {
  let dest = null, route = null, lastPlan = null, replanT = 0, arrived = 0
  // 導航語音（2026-12-18 使用者：「並且有導航語音」）：Lucy 錄的 26 句（audio/irene/nav/，中文以外都用英文）。
  // 一次只念一句、前一句念完隔 0.4 秒；Irene 電話還在講（busy()）就先排著。iPad Safari 要在手勢當下先放一段無聲才准之後出聲。
  const VL = lang === 'zh' ? 'zh' : 'en', au = new Audio(); au.preload = 'auto'; au.setAttribute('playsinline', '')
  let queue = [], playing = false, gapT = 0, unlocked = false
  { const n = 400, b = new Uint8Array(44 + n), d = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i) }
    w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true); b.fill(128, 44)
    const silent = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))
    const unlock = () => { if (unlocked || playing) return; unlocked = true; au.src = silent; au.play().catch((e) => { if (e.name === 'NotAllowedError') unlocked = false }) }
    for (const t of ['touchend', 'click', 'keydown']) addEventListener(t, unlock, { capture: true, passive: true }) }
  const done = () => { if (!playing) return; playing = false; gapT = 0.4 }
  au.addEventListener('ended', done); au.addEventListener('error', done)
  const said = []   // 測試用：念過的 id
  function say(id, { flush = false } = {}) { if (flush) queue = []; if (queue[queue.length - 1] !== id) queue.push(id); if (queue.length > 3) queue.splice(0, queue.length - 3) }
  function voiceTick(dt) {
    if (playing) { if (au.paused && au.ended) done(); return }
    if ((gapT -= dt) > 0 || !queue.length || busy?.()) return
    const id = queue.shift(); said.push(id); if (said.length > 60) said.shift()
    playing = true; au.src = `audio/irene/nav/${VL}_${id}.mp3?v=1`; au.play().catch(() => { playing = false })
  }
  let vs = null   // 這一趟念過什麼：{ ahead: 轉角 key、now: 轉角 key、near、back: 背對路線累計秒、backCd、px、pz }
  let turns = []   // 這條路線上要報的轉彎（planRoute 算的）：{ x, z, right, ahead: 念過「前方…」, now: 念過「…轉」 }
  const me = () => { const p = camera.position, d = camera.getWorldDirection(p.clone()); const L = Math.hypot(d.x, d.z) || 1; return { x: p.x, z: p.z, fx: d.x / L, fz: d.z / L } }
  const target = () => { const q = dest?.pos?.(); return q ? { x: q.x, z: q.z } : { x: dest.x, z: dest.z } }
  function plan() { const m = me(), t = target(); route = planRoute(m.x, m.z, t.x, t.z, camera.position.y - 1.6, dest.kind !== 'bird'); { const old = turns; turns = (route.turns ?? []).map((t) => { const o = old.find((q) => q.right === t.right && Math.hypot(q.x - t.x, q.z - t.z) < 12); return { ...t, ahead: !!o?.ahead, now: !!o?.now } }) }   // 重算路線：念過的路口不重念
    lastPlan = { x: t.x, z: t.z }; replanT = 0 }
  // dest＝{ name, x, z, r, kind: 'zone' | 'shop' | 'bird', pos?: () => {x, z}（會動的目的地：Irene 圈的鳥）, alive?: () => 還要不要導航 }
  async function start(d) {
    dest = d; route = null; arrived = 0
    await loadGraph(); if (dest !== d) return
    plan(); onChange?.('start')
    vs = { ahead: '', now: '', near: lenOf(route) < 50, back: 0, backCd: 0, px: camera.position.x, pz: camera.position.z }
    say(d.kind === 'bird' ? 'bird' : `to_${d.k}`, { flush: true })
  }
  function cancel(why = 'cancel') { if (!dest) return; const kind = dest.kind; dest = null; route = null; say(why === 'arrive' ? (kind === 'bird' ? 'here' : 'arrive') : 'end', { flush: true }); onChange?.(why) }
  function update(dt) {
    voiceTick(dt)
    if (!dest || !route) return
    if (dest.alive && !dest.alive()) return cancel('gone')
    const m = me(), t = target(), dd = Math.hypot(t.x - m.x, t.z - m.z)
    if (dd < dest.r) {   // 抵達
      toast?.(dest.kind === 'bird' ? tr('{b}就在這附近，找找看', { b: dest.name }) : tr('已抵達：{p}', { p: dest.name }))
      return cancel('arrive')
    }
    // 走過的路線裁掉：在前面 40 m 的範圍裡找離自己最近的點
    let bi = 0, bt = 0, bd = 1e9, acc = 0
    for (let i = 1; i < route.length && acc < 40; i++) {
      const [ax, az] = route[i - 1], [bx, bz] = route[i], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz
      const tt = L2 > 1e-9 ? Math.max(0, Math.min(1, ((m.x - ax) * dx + (m.z - az) * dz) / L2)) : 0, d = Math.hypot(m.x - ax - dx * tt, m.z - az - dz * tt)
      if (d < bd) { bd = d; bi = i; bt = tt }
      acc += Math.sqrt(L2)
    }
    if (bi > 0) { const [ax, az] = route[bi - 1], [bx, bz] = route[bi]; route = [[m.x, m.z], ...(bt >= 0.999 ? [] : [[ax + (bx - ax) * bt, az + (bz - az) * bt]]), ...route.slice(bi)]; if (route.length < 2) route.push([t.x, t.z]) }
    replanT += dt
    if (replanT > 1 && (bd > 20 || Math.hypot(t.x - lastPlan.x, t.z - lastPlan.z) > 12)) { if (bd > 20) say('reroute'); plan() }   // 偏離路線、或目的地（鳥）移動了：重算
    // 語音：岔路口要轉彎才念——剩 35 m 內念一次「前方右轉」、到路口 9 m 內再念一次「右轉」；剩 35 m 念「快到了」；
    // 「請迴轉」看的是走的方向（不是鏡頭：賞鳥本來就會回頭看）：背著路線連續走 5 秒才念、之後 60 秒不再念
    if (vs && dt > 0) {
      const i = info(), opx = vs.px, opz = vs.pz, sp = Math.hypot(m.x - opx, m.z - opz) / dt; vs.px = m.x; vs.pz = m.z
      if (i?.turn && i.turn.d < 35) { const T = i.turn.t
        if (i.turn.d < 10) { if (!T.now) { T.now = T.ahead = true; say(T.right ? 'right' : 'left') } }
        else if (!T.ahead && i.turn.d > 16) { T.ahead = true; say(T.right ? 'ahead_r' : 'ahead_l') } }
      if (i && !vs.near && i.rest < 35) { vs.near = true; say('near') }
      vs.backCd -= dt
      { const mx = m.x - opx, mz = m.z - opz, a12 = along(route, 12), vx = a12[0] - m.x, vz = a12[1] - m.z, lm = Math.hypot(mx, mz), lv = Math.hypot(vx, vz)
        const away = i && sp > 1 && sp < 30 && lv > 6 && (mx * vx + mz * vz) / (lm * lv || 1) < -0.75
        if (away) { if ((vs.back += dt) > 5 && vs.backCd <= 0) { vs.back = 0; vs.backCd = 60; say('uturn') } } else vs.back = Math.max(0, vs.back - dt * 2) }
    }
    else if (!dest.pos) route[route.length - 1] = [t.x, t.z]
  }
  // 給手機畫面用：轉彎提示、剩餘距離、箭頭方向
  function info() {
    if (!dest || !route) return null
    const m = me(), rest = Math.max(0, lenOf(route))
    const a12 = along(route, 12), vx = a12[0] - m.x, vz = a12[1] - m.z
    const ang = Math.atan2(vx * -m.fz + vz * m.fx, vx * m.fx + vz * m.fz)   // 正＝在右手邊
    // 下一個要轉彎的岔路口（planRoute 算好的清單）：量它沿目前路線還有幾公尺；走過了、或已經不在路線上的拿掉
    let turn = null
    while (turns.length && !turn) { const T = turns[0]; let acc = 0, best = 1e9, bs = 0
      for (let k = 1; k < route.length && acc < 420; k++) { const [ax, az] = route[k - 1], [bx, bz] = route[k], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, L = Math.sqrt(L2)
        const tt = L2 > 1e-9 ? Math.max(0, Math.min(1, ((T.x - ax) * dx + (T.z - az) * dz) / L2)) : 0, dd = Math.hypot(T.x - ax - dx * tt, T.z - az - dz * tt)
        if (dd < best) { best = dd; bs = acc + L * tt } acc += L }
      if (best > 5 || bs < 1.5) turns.shift(); else turn = { d: bs, right: T.right, t: T } }
    const r5 = (v) => Math.max(5, Math.round(v / 5) * 5)
    let line1
    if (Math.abs(ang) > 2.2) line1 = tr('請迴轉')
    else if (turn && turn.d < 9) line1 = tr(turn.right ? '右轉' : '左轉')
    else if (turn) line1 = tr(turn.right ? '{n} m 後右轉' : '{n} m 後左轉', { n: r5(turn.d) })
    else line1 = rest < 35 ? tr('快到了') : tr('沿步道直走')
    return { line1, line2: `${dest.name}・${r5(rest)} m`, ang, rest, turn, name: dest.name }
  }
  // 畫在手機上：前方朝上、玩家在下面三分之一處；img＝M 地圖的底圖、MAP＝它涵蓋的世界範圍
  function draw(ctx, w, h, img, MAP, span = 170) {
    const m = me(), s = w / span, cx = w / 2, cy = h * 0.68, rx = -m.fz, rz = m.fx
    const X = (x, z) => cx + s * ((x - m.x) * rx + (z - m.z) * rz), Y = (x, z) => cy - s * ((x - m.x) * m.fx + (z - m.z) * m.fz)
    ctx.fillStyle = '#20352b'; ctx.fillRect(0, 0, w, h)
    if (img?.complete && img.naturalWidth) {
      const k = img.naturalWidth / (MAP.X1 - MAP.X0), kz = img.naturalHeight / (MAP.Z1 - MAP.Z0)
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip()
      // 底圖像素 (u, v) → 世界 x = X0 + u / k、z = Z1 - v / kz → 畫面
      ctx.transform(s * rx / k, -s * m.fx / k, -s * rz / kz, s * m.fz / kz, X(MAP.X0, MAP.Z1), Y(MAP.X0, MAP.Z1))
      ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0); ctx.restore()
    }
    if (route) {
      ctx.lineJoin = ctx.lineCap = 'round'
      for (const [lw, col] of [[9, 'rgba(255,255,255,.95)'], [5.5, '#2f7df6']]) { ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.beginPath(); route.forEach(([x, z], i) => ctx[i ? 'lineTo' : 'moveTo'](X(x, z), Y(x, z))); ctx.stroke() }
      const t = target(), tx = X(t.x, t.z), ty = Y(t.x, t.z)
      if (dest.kind === 'bird') { ctx.beginPath(); ctx.arc(tx, ty, Math.max(8, dest.r * s), 0, Math.PI * 2); ctx.fillStyle = 'rgba(214,58,40,.2)'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#d63a28'; ctx.stroke() }
      ctx.beginPath(); ctx.arc(tx, ty, 6.5, 0, Math.PI * 2); ctx.fillStyle = '#e8402a'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke()
    }
    // 自己：藍色箭頭（永遠朝上）
    ctx.save(); ctx.translate(cx, cy); ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fillStyle = 'rgba(47,125,246,.22)'; ctx.fill()
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 8); ctx.lineTo(0, 4); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fillStyle = '#2f7df6'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.restore()
  }
  return { start, cancel, update, info, draw, said, get active() { return !!dest }, get dest() { return dest }, get route() { return route }, ready: loadGraph }
}
