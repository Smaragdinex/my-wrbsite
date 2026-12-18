// 2026-12-03 使用者：按 M 打開全園地圖，看得到自己在哪、面向哪邊
// 底圖：tools/record/map3.js 由上往下拍的正交磁磚 → tools/record/make_mapview.py 拼成 models/map/park.webp（北朝上、東朝右）
// 分區名稱：用 phone.js 的 regionOf（跟打電話問 Irene 講的地名同一套），每區取「離邊界最遠」的那一格放字
// 操作：滾輪放大縮小（以游標為中心）、拖曳移動、按「我的位置」置中；M 或 Esc 關掉。開著的時候遊戲暫停（main.js panelOpen）
import { t as tr, LANG } from '../i18n.js'
import { regionOf } from './phone.js'
import { demoOn, demoClosed, terrainHeight, STORE } from '../layout.js'

// 底圖涵蓋的世界範圍（公尺；跟 map3.js 一樣）
export const MAP = { X0: -340, X1: 684, Z0: -280, Z1: 296, src: 'models/map/park.webp?v=2' }
const NAMES = {
  delta: { zh: '奧卡萬戈三角洲', en: 'Okavango Delta', ko: '오카방고 삼각주', ja: 'オカバンゴ・デルタ' },
  savanna: { zh: '非洲稀樹草原', en: 'African Savanna', ko: '아프리카 사바나', ja: 'アフリカのサバンナ' },
  lagoon: { zh: '夕陽潟湖', en: 'Sunset Lagoon', ko: '석양 석호', ja: '夕陽ラグーン' },
  westcoast: { zh: '西海岸沙洲潟湖', en: 'West Coast Lagoon', ko: '서해안 석호', ja: '西海岸ラグーン' },
  marsh: { zh: '翡翠沼澤', en: 'Emerald Marsh', ko: '에메랄드 습지', ja: 'エメラルド湿地' },
  meadow: { zh: '大草原', en: 'Big Meadow', ko: '큰 초원', ja: '大草原' },
  redwoods: { zh: '紅杉巨木林', en: 'Redwood Forest', ko: '삼나무 숲', ja: 'セコイアの森' },
  gorge: { zh: '瀑布峽谷', en: 'Waterfall Gorge', ko: '폭포 협곡', ja: '滝の峡谷' },
  garden: { zh: '入口花園', en: 'Entrance Garden', ko: '입구 정원', ja: '入口の庭園' },
  lotus: { zh: '荷花湖', en: 'Lotus Lake', ko: '연꽃 호수', ja: 'ハスの池' },
  alpine: { zh: '高山', en: 'High Mountains', ko: '고산', ja: '高山' },
  lowforest: { zh: '闊葉林', en: 'Lowland Forest', ko: '활엽수림', ja: '広葉樹林' },
  midforest: { zh: '山區森林', en: 'Mountain Forest', ko: '산림', ja: '山の森' },
}
const nm = (k) => NAMES[k]?.[LANG] ?? NAMES[k]?.en ?? k

// 每一區放字的位置：8 m 一格分區，算每格到「別的區」的距離，取最大的那格（形狀怪的區也不會把字放到別區去）
let LABELS = null
let CLOSED = null
function closedMask() {
  const S = 4, nx = Math.ceil((MAP.X1 - MAP.X0) / S), nz = Math.ceil((MAP.Z1 - MAP.Z0) / S), c = document.createElement('canvas'); c.width = nx; c.height = nz
  const g = c.getContext('2d'), im = g.createImageData(nx, nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (demoClosed(MAP.X0 + (i + 0.5) * S, MAP.Z1 - (j + 0.5) * S)) im.data.set([28, 32, 30, 170], (j * nx + i) * 4)
  g.putImageData(im, 0, 0); return c
}
function computeLabels() {
  const S = 8, nx = Math.ceil((MAP.X1 - MAP.X0) / S), nz = Math.ceil((MAP.Z1 - MAP.Z0) / S)
  const reg = new Array(nx * nz), dist = new Float32Array(nx * nz).fill(1e9)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = MAP.X0 + (i + 0.5) * S, z = MAP.Z0 + (j + 0.5) * S
    let r = null; try { r = regionOf(x, terrainHeight(x, z), z) } catch {}
    reg[j * nx + i] = r
  }
  // 兩趟掃描的近似距離轉換（chamfer）：邊界格（旁邊有別區或地圖邊）= 0
  const id = (i, j) => j * nx + i
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const r = reg[id(i, j)]
    if (i === 0 || j === 0 || i === nx - 1 || j === nz - 1 || reg[id(i - 1, j)] !== r || reg[id(i + 1, j)] !== r || reg[id(i, j - 1)] !== r || reg[id(i, j + 1)] !== r) dist[id(i, j)] = 0
  }
  for (let j = 1; j < nz; j++) for (let i = 1; i < nx - 1; i++) { const k = id(i, j); dist[k] = Math.min(dist[k], dist[id(i - 1, j)] + 1, dist[id(i, j - 1)] + 1, dist[id(i - 1, j - 1)] + 1.41, dist[id(i + 1, j - 1)] + 1.41) }
  for (let j = nz - 2; j >= 0; j--) for (let i = nx - 2; i > 0; i--) { const k = id(i, j); dist[k] = Math.min(dist[k], dist[id(i + 1, j)] + 1, dist[id(i, j + 1)] + 1, dist[id(i + 1, j + 1)] + 1.41, dist[id(i - 1, j + 1)] + 1.41) }
  const best = {}
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const r = reg[id(i, j)], d = dist[id(i, j)]
    if (r && (!best[r] || d > best[r].d)) best[r] = { d, x: MAP.X0 + (i + 0.5) * S, z: MAP.Z0 + (j + 0.5) * S }
  }
  return Object.entries(best).filter(([, b]) => b.d >= 2).map(([k, b]) => ({ k, x: b.x, z: b.z }))
}

// 2026-12-18 使用者：「Irene 說在哪裡 20 公尺還是聽不懂，可以在地圖上畫一個大約的圈，玩家就知道去那附近找」
// → phone.js 回答鳥在哪的時候 mark() 一下；鳥在圈裡，但故意不在正中央（留一點自己找的感覺）。拍到那種鳥（found）圈就消失，最多同時留 3 個
const MARK_R = 30, MARK_N = 3
function place(m) {   // 圈的中心：離鳥最多 0.6 個半徑，隨機方向
  const a = Math.random() * Math.PI * 2, d = m.r * (0.2 + 0.4 * Math.random())
  m.x = m.bird.target.x + Math.cos(a) * d; m.z = m.bird.target.z + Math.sin(a) * d
}
export function createMapView({ camera, onClose, onMarks, onNav, getRoute, getDest }) {
  const el = document.createElement('div')
  el.id = 'mapview'; el.hidden = true
  el.innerHTML = `<canvas></canvas>
    <div class="mv-top"><h2>${tr('地圖')}</h2><span class="mv-tip">${tr('滾輪縮放・拖曳移動')}</span>
      <button class="btn ghost" data-me>${tr('我的位置')}</button><button class="btn ghost" data-close aria-label="${tr('關閉（M）')}" style="font-size:20px;line-height:1;padding:6px 14px">✕</button></div>
    <div class="mv-north">N<span>▲</span></div>
    <div class="mv-load">${tr('載入地圖中…')}</div>`
  document.body.appendChild(el)
  const cv = el.querySelector('canvas'), ctx = cv.getContext('2d')
  const img = new Image(); let ready = false
  // 視圖：世界座標的中心＋每公尺幾個 CSS 像素
  const view = { cx: 0, cz: 0, s: 1 }
  let raf = 0, t0 = performance.now()
  let marks = [], fresh = null   // fresh＝剛圈好、玩家還沒打開地圖看過的那個
  const hitBox = []
  const shopDest = () => ({ name: tr('相機行'), k: 'shop', x: STORE.X0 + 2.8, z: 0, r: 8, kind: 'shop' })
  // 導航目的地清單：相機行＋各分區（Demo 關閉的區不列）
  const places = () => { LABELS ??= computeLabels(); return [shopDest(), ...LABELS.filter((L) => !(demoOn() && demoClosed(L.x, L.z))).map((L) => ({ name: nm(L.k), k: L.k, x: L.x, z: L.z, r: 18, kind: 'zone' }))] }
  function mark({ id, name, bird, when = '', rare = false }) {
    let m = marks.find((x) => x.id === id)
    if (m) { marks.splice(marks.indexOf(m), 1); m.bird = bird } else { m = { id, bird, r: MARK_R * (rare ? 1.3 : 1), seed: Math.random() * 6.28 }; place(m) }
    if (Math.hypot(m.x - bird.target.x, m.z - bird.target.z) > m.r * 0.85) place(m)
    m.name = name; m.when = when; m.t = 0; marks.push(m); if (marks.length > MARK_N) marks.shift()
    fresh = m; onMarks?.(fresh)
  }
  function found(ids) { const n = marks.length; marks = marks.filter((m) => !ids.includes(m.id)); if (fresh && !marks.includes(fresh)) fresh = null; if (marks.length !== n) onMarks?.(fresh) }
  // 紅色鉛筆手畫的圈：兩圈不太重合的線，剛打開時慢慢畫出來
  function drawMark(m) {
    const X = sx(m.x), Y = sy(m.z), rr = Math.max(m.r * view.s, 22), k = Math.min(1, Math.max(0, performance.now() - m.t) / 900), e = 1 - (1 - k) ** 2
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.beginPath(); ctx.arc(X, Y, rr, 0, Math.PI * 2); ctx.fillStyle = `rgba(214,58,40,${0.16 * e})`; ctx.fill()
    if (m.when) ctx.setLineDash([9, 8])   // 現在還沒出來的：虛線
    for (const [lw, col] of [[7, 'rgba(255,248,232,.85)'], [3.4, '#d63a28']]) {
      ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.beginPath()
      const N = 120, end = Math.PI * 4.15 * e
      for (let i = 0; i <= N; i++) { const a = end * i / N, q = rr * (1 + 0.03 * Math.sin(a * 1.5 + m.seed) + 0.018 * Math.sin(a * 2.5 + m.seed * 2)), b = a + m.seed; ctx[i ? 'lineTo' : 'moveTo'](X + Math.cos(b) * q, Y + Math.sin(b) * q) }
      ctx.stroke()
    }
    ctx.restore()
    const s = m.when ? `${m.name}・${m.when}` : m.name
    ctx.font = `700 15px "Noto Sans TC", "PingFang TC", system-ui, sans-serif`
    const tw = ctx.measureText(s).width + 20, ty = Y - rr - 22 > 70 ? Y - rr - 22 : Y + rr + 22
    ctx.globalAlpha = e; ctx.fillStyle = '#fff8e8'; ctx.strokeStyle = '#d63a28'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.roundRect(X - tw / 2, ty - 13, tw, 26, 13); ctx.fill(); ctx.stroke()
    ctx.fillStyle = '#a52a1c'; ctx.fillText(s, X, ty + 0.5); ctx.globalAlpha = 1
  }
  const W = () => cv.clientWidth, H = () => cv.clientHeight
  const fitS = () => Math.min(W() / (MAP.X1 - MAP.X0), H() / (MAP.Z1 - MAP.Z0))
  const clampView = () => {
    const f = fitS(); view.s = Math.min(Math.max(view.s, f), f * 10)
    const hw = W() / 2 / view.s, hh = H() / 2 / view.s
    const mx = (MAP.X0 + MAP.X1) / 2, mz = (MAP.Z0 + MAP.Z1) / 2
    view.cx = hw * 2 >= MAP.X1 - MAP.X0 ? mx : Math.min(Math.max(view.cx, MAP.X0 + hw), MAP.X1 - hw)
    view.cz = hh * 2 >= MAP.Z1 - MAP.Z0 ? mz : Math.min(Math.max(view.cz, MAP.Z0 + hh), MAP.Z1 - hh)
  }
  // 世界 → 畫面（北＝+z 朝上）
  const sx = (x) => W() / 2 + (x - view.cx) * view.s
  const sy = (z) => H() / 2 - (z - view.cz) * view.s
  const me = () => { const p = camera.position, d = camera.getWorldDirection(camera.position.clone()); return { x: p.x, z: p.z, a: Math.atan2(d.x, d.z) } }

  function draw() {
    const dpr = Math.min(devicePixelRatio || 1, 2), w = W(), h = H()
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#1d2a22'; ctx.fillRect(0, 0, w, h)
    if (ready) {
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, sx(MAP.X0), sy(MAP.Z1), (MAP.X1 - MAP.X0) * view.s, (MAP.Z1 - MAP.Z0) * view.s)
      if (demoOn()) {   // 2026-12-14 網頁 Demo：關閉的區域蓋一層灰（4 m 一格的遮罩，第一次畫時算）
        CLOSED ??= closedMask()
        ctx.imageSmoothingEnabled = true; ctx.drawImage(CLOSED, sx(MAP.X0), sy(MAP.Z1), (MAP.X1 - MAP.X0) * view.s, (MAP.Z1 - MAP.Z0) * view.s)
      }
    }
    // 分區名稱
    LABELS ??= computeLabels()
    const fs = Math.max(15, Math.min(26, 10 + view.s * 4))
    ctx.font = `700 ${fs}px "Noto Sans TC", "PingFang TC", system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    const m0 = me(), PX = sx(m0.x), PY = sy(m0.z)
    hitBox.length = 0
    for (const L of LABELS) {
      const X = sx(L.x), s = nm(L.k); let Y = sy(L.z)
      const hw = ctx.measureText(s).width / 2
      if (Math.abs(X - PX) < hw + 50 && Math.abs(Y - PY) < 46) continue   // 跟「你在這裡」疊到就先不畫這區的名字
      const hit = marks.find((m) => { const r = Math.max(m.r * view.s, 22); return Math.abs(X - sx(m.x)) < hw + r && Math.abs(Y - sy(m.z)) < r + 44 })
      if (hit) { const r = Math.max(hit.r * view.s, 22); Y = sy(hit.z) + r + (sy(hit.z) - r - 22 > 70 ? 24 : 54) }   // 跟圈、鳥名疊到：地名移到圈下面
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,30,24,.75)'; ctx.strokeText(s, X, Y)
      ctx.fillStyle = '#fbf6e9'; ctx.fillText(s, X, Y)
      hitBox.push({ x: X, y: Y, hw: hw + 10, hh: fs * 0.8, d: { name: s, k: L.k, x: L.x, z: L.z, r: 18, kind: 'zone' } })   // 2026-12-18 點分區名稱＝導航到那一區
    }
    // 相機行
    { const X = sx(STORE.CX), Y = sy(0)
      ctx.fillStyle = '#e8b04a'; ctx.strokeStyle = '#2a2a22'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.arc(X, Y, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      ctx.font = `700 ${Math.max(11, fs - 4)}px "Noto Sans TC", "PingFang TC", system-ui, sans-serif`
      const s = tr('相機行'); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,30,24,.75)'; ctx.strokeText(s, X, Y - 18); ctx.fillStyle = '#ffd98a'; ctx.fillText(s, X, Y - 18) }
    hitBox.push({ x: sx(STORE.CX), y: sy(0) - 10, hw: 40, hh: 22, d: shopDest() })
    { const rt = getRoute?.(); if (rt?.length > 1) { ctx.save(); ctx.lineJoin = ctx.lineCap = 'round'; for (const [lw, col] of [[8, 'rgba(255,255,255,.9)'], [4.5, '#2f7df6']]) { ctx.lineWidth = lw; ctx.strokeStyle = col; ctx.beginPath(); rt.forEach(([x, z], i) => ctx[i ? 'lineTo' : 'moveTo'](sx(x), sy(z))); ctx.stroke() } ctx.restore() } }   // 導航中的路線
    { const d = getDest?.(); if (d && d.kind !== 'bird') {   // 2026-12-18 導航目的地：紅色圖釘（鳥的目的地就是那個紅圈，不另外畫）
      const X = sx(d.x), Y = sy(d.z); ctx.save(); ctx.beginPath(); ctx.moveTo(X, Y); ctx.bezierCurveTo(X - 13, Y - 15, X - 11, Y - 31, X, Y - 31); ctx.bezierCurveTo(X + 11, Y - 31, X + 13, Y - 15, X, Y); ctx.closePath()
      ctx.fillStyle = '#e8402a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 6; ctx.fill(); ctx.shadowBlur = 0; ctx.stroke(); ctx.beginPath(); ctx.arc(X, Y - 20, 4, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore() } }
    for (const m of marks) drawMark(m)
    // 你在這裡：脈動的圈＋面向箭頭
    const m = me(), X = sx(m.x), Y = sy(m.z), k = ((performance.now() - t0) / 1400) % 1
    ctx.beginPath(); ctx.arc(X, Y, 10 + 22 * k, 0, Math.PI * 2); ctx.strokeStyle = `rgba(255,90,60,${0.8 * (1 - k)})`; ctx.lineWidth = 3; ctx.stroke()
    ctx.save(); ctx.translate(X, Y); ctx.rotate(m.a); ctx.scale(1.3, 1.3)   // 畫面上 +z（北）朝上、+x（東）朝右；箭頭本身朝上，順時針轉 a＝atan2(dx, dz)
    ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(10, 11); ctx.lineTo(0, 5); ctx.lineTo(-10, 11); ctx.closePath()
    ctx.fillStyle = '#ff5a3c'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.fill(); ctx.stroke(); ctx.restore()
    ctx.font = `700 13px "Noto Sans TC", "PingFang TC", system-ui, sans-serif`
    { const s = tr('你在這裡'), tw = ctx.measureText(s).width + 16
      ctx.fillStyle = '#ff5a3c'; ctx.beginPath(); ctx.roundRect(X - tw / 2, Y + 20, tw, 22, 11); ctx.fill()
      ctx.fillStyle = '#fff'; ctx.fillText(s, X, Y + 31.5) }
  }
  const loop = () => { if (el.hidden) return; draw(); raf = requestAnimationFrame(loop) }

  function centerMe() { const m = me(); view.s = Math.max(view.s, fitS() * 3); view.cx = m.x; view.cz = m.z; clampView() }
  function open() {
    el.hidden = false
    if (!img.src) { img.onload = () => { ready = true; el.querySelector('.mv-load').hidden = true }; img.onerror = () => { el.querySelector('.mv-load').textContent = tr('地圖載入失敗') }; img.src = MAP.src }
    view.s = fitS(); clampView()
    for (const m of marks) if (!m.bird.absent && !m.when && Math.hypot(m.x - m.bird.target.x, m.z - m.bird.target.z) > m.r * 0.9) place(m)   // 鳥飛到圈外了：圈跟著換地方
    if (fresh) {   // 剛圈好的：把「你在這裡」和圈都放進畫面，圈慢慢畫出來
      const p = me(), m = fresh, x0 = Math.min(p.x, m.x - m.r), x1 = Math.max(p.x, m.x + m.r), z0 = Math.min(p.z, m.z - m.r), z1 = Math.max(p.z, m.z + m.r)
      view.s = Math.min((W() - 160) / (x1 - x0), (H() - 260) / (z1 - z0), fitS() * 4.5); view.cx = (x0 + x1) / 2; view.cz = (z0 + z1) / 2; clampView()
      m.t = performance.now() + 250; fresh = null; onMarks?.(null)
    }
    t0 = performance.now(); cancelAnimationFrame(raf); loop()
  }
  function close(why) { if (el.hidden) return; el.hidden = true; cancelAnimationFrame(raf); onClose?.(why) }

  // 滾輪：以游標為中心縮放
  cv.addEventListener('wheel', (e) => {
    e.preventDefault()
    const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top
    const wx = view.cx + (px - W() / 2) / view.s, wz = view.cz - (py - H() / 2) / view.s
    view.s *= Math.exp(-e.deltaY * 0.0015); clampView()
    view.cx = wx - (px - W() / 2) / view.s; view.cz = wz + (py - H() / 2) / view.s; clampView()
  }, { passive: false })
  let drag = null
  cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: view.cx, cz: view.cz, x0: e.clientX, y0: e.clientY }; cv.setPointerCapture(e.pointerId); el.classList.add('drag') })
  cv.addEventListener('pointermove', (e) => { if (!drag) return; view.cx = drag.cx - (e.clientX - drag.x) / view.s; view.cz = drag.cz + (e.clientY - drag.y) / view.s; clampView() })
  const up = (e) => {
    if (drag && e?.type === 'pointerup' && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 7 && onNav) {   // 沒拖動＝點一下：點到分區名稱／相機行就導航過去
      const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, h = hitBox.find((b) => Math.abs(px - b.x) < b.hw && Math.abs(py - b.y) < b.hh)
      if (h && !(demoOn() && demoClosed(h.d.x, h.d.z))) { drag = null; el.classList.remove('drag'); onNav(h.d); return }
    }
    drag = null; el.classList.remove('drag') }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up)
  el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close('m'); if (e.target.closest('[data-me]')) centerMe() })
  addEventListener('resize', () => { if (!el.hidden) clampView() })
  // 開著的時候 M、Esc 關掉（Esc：瀏覽器不讓 Esc 之後馬上鎖滑鼠 → 跟圖鑑一樣回到選單）
  function key(e) {
    if (el.hidden) return false
    if (e.code === 'KeyM') { close('m'); return true }
    if (e.code === 'Escape') { close('esc'); return true }
    if (e.code === 'Tab') e.preventDefault()
    return true   // 地圖開著：其他按鍵都不給遊戲
  }
  return { open, close, key, mark, found, places, get marks() { return marks }, get isOpen() { return !el.hidden } }
}
