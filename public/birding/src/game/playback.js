// 相機回放（2026-11-08，取代原本網頁式的相簿）：按 Tab，整個畫面變成相機背面——中間是螢幕、右邊一排實體按鈕、十字鍵。
// 跟真的單眼一樣：
//   一開始顯示最後拍的那張；◀ ▶（方向鍵、A/D、滾輪）上一張、下一張
//   縮小鍵（Q、−）：單張 → 4 張 → 9 張 → 36 張的索引畫面，方向鍵移動選取框，SET（Enter）回到單張
//   放大鍵（E、＋）：單張時放大 2×、4×、8×（從鳥的位置開始），方向鍵移動看哪裡；索引畫面時是回到少一點張數
//   SET（Enter）、點一下照片：湊近看（螢幕佔滿畫面），再按一次退回來；觸控左右滑＝換張，放大時拖曳＝移動
//   INFO（I）：只有照片 → 拍攝資料（光圈、快門、ISO、焦距、曝光補償、時間）→ 小圖＋亮度分布圖；分數和估價要到相機行老闆那裡才知道
//   刪除鍵（Delete、X）：螢幕上跳出確認，預設停在「取消」；賣掉的照片有鎖、不能刪
//   Tab、Esc 關掉
// 2026-12-16 使用者：「看照片的介面可以用真實相機嗎，更真實」→ 以前是 CSS 畫的黑框＋圓鈕，改成遊戲裡手上那台單眼（目前用的機身）從正後方算的圖
//   （tools/camera/render-back.py → models/camera/back/<機身>.webp），照片放在圖上的螢幕裡，圖上印的按鈕就是真的按鈕；後面是停住、失焦的公園。
// 照片照時間排：最舊的在第一張（跟相機的檔案編號一樣）。
import { t as tr, birdName } from '../i18n.js'
import { ICON } from './controls-help.js'

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const GRIDS = [1, 4, 9, 36], ZOOMS = [1, 2, 4, 8]
// 快門顯示成相機的標準檔位（自動模式算出來的是連續值，像 1/399，真的相機會顯示 1/400）
const STD = [8000, 6400, 5000, 4000, 3200, 2500, 2000, 1600, 1250, 1000, 800, 640, 500, 400, 320, 250, 200, 160, 125, 100, 80, 60, 50, 40, 30, 25, 20, 15, 13, 10, 8, 6, 5, 4, 3]
const shutterStr = (t) => t >= 0.4 ? `${Math.round(t * 10) / 10}"` : `1/${STD.reduce((b, d) => Math.abs(Math.log(d * t)) < Math.abs(Math.log(b * t)) ? d : b)}`
// 圖上的位置（0～1，對整張圖；render-back.py 印出來的）：lcd＝[左, 上, 寬, 高]，其他＝[中心 x, 中心 y, 半徑（對圖寬）]
const BACK = {"b1": {"lcd": [0.19084, 0.37009, 0.32781, 0.25412], "menu": [0.22049, 0.29365, 0.01441], "info": [0.29256, 0.29365, 0.01441], "out": [0.58233, 0.43275, 0.01342], "play": [0.58233, 0.49722, 0.01342], "in": [0.58233, 0.56169, 0.01342], "del": [0.58233, 0.62616, 0.01342], "dial": [0.67051, 0.51331, 0.05797], "set": [0.67097, 0.51343, 0.0244]},
  "b2": {"lcd": [0.15747, 0.36331, 0.38245, 0.29647], "menu": [0.18708, 0.27482, 0.01441], "info": [0.25916, 0.27482, 0.01441], "out": [0.6036, 0.42316, 0.01342], "play": [0.6036, 0.48763, 0.01342], "in": [0.6036, 0.5521, 0.01342], "del": [0.6036, 0.61657, 0.01342], "dial": [0.70255, 0.54906, 0.06587], "set": [0.70307, 0.54925, 0.02772]},
  "b3": {"lcd": [0.14356, 0.39752, 0.38245, 0.29647], "menu": [0.17317, 0.26698, 0.01441], "info": [0.24524, 0.26698, 0.01441], "out": [0.58969, 0.41917, 0.01342], "play": [0.58969, 0.48364, 0.01342], "in": [0.58969, 0.54811, 0.01342], "del": [0.58969, 0.61258, 0.01342], "dial": [0.7159, 0.58343, 0.06917], "set": [0.71645, 0.58369, 0.02911]}}
const BACK_AR = 2585 / 2252, VER = new URL(import.meta.url).searchParams.get('v') ?? ''
const KEY_ICON = '<svg class="cp-key" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="7.5" cy="12" r="4"/><path d="M11.5 12H21v4M17 12v3"/></svg>'   // 保護（已售出）：真的相機是鑰匙
const BATT = '<svg class="cp-batt" viewBox="0 0 30 16"><rect x="1" y="1" width="25" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="4" width="5" height="8" fill="currentColor"/><rect x="11" y="4" width="5" height="8" fill="currentColor"/><rect x="18" y="4" width="5" height="8" fill="currentColor"/><rect x="27" y="5" width="3" height="6" fill="currentColor"/></svg>'
const pad2 = (n) => String(n).padStart(2, '0')
const when = (ms) => { const d = new Date(ms); return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}` }

export function createPlayback({ photos, onDelete, onClose, getBody = () => 'b1', getDim = () => 1 }) {
  const el = document.createElement('div')
  el.className = 'cam-play'; el.hidden = true
  const hot = (k, t = '') => `<button class="cp-hot" data-k="${k}" aria-label="${k}" title="${t}"></button>`
  el.innerHTML = `<div class="cp-cam">
      <img class="cp-back" alt="" draggable="false">
      <div class="cp-lcd"><div class="cp-view"></div><div class="cp-osd"></div></div>
      ${hot('menu')}${hot('info', 'I')}${hot('out', 'Q')}${hot('play', 'P')}${hot('in', 'E')}${hot('del', 'Delete')}
      <div class="cp-dial">${['up', 'left', 'right', 'down'].map((k) => `<button data-k="${k}" aria-label="${k}"></button>`).join('')}</div>${hot('set', 'Enter')}
    </div>
    <div class="cp-hint"></div>
    <button class="cp-close" aria-label="${tr('關閉')}" title="Tab / Esc">${ICON.close}</button>`
  document.body.appendChild(el)
  const view = el.querySelector('.cp-view'), osd = el.querySelector('.cp-osd'), hint = el.querySelector('.cp-hint')
  const camEl = el.querySelector('.cp-cam'), back = el.querySelector('.cp-back'), lcd = el.querySelector('.cp-lcd'), dial = el.querySelector('.cp-dial')
  const bodyId = () => BACK[getBody()] ? getBody() : 'b1', src = () => `models/camera/back/${bodyId()}.webp?v=${VER}`
  setTimeout(() => { fetch(src()).catch(() => {}) }, 20000)   // 進場後先抓好（約 200 KB），第一次打開才不會只看到一塊螢幕
  // 排版：把「螢幕＋按鈕」那一塊放到剛好塞滿視窗，機身其他部分和手超出去沒關係；湊近看時只剩螢幕
  function layout() {
    if (el.hidden) return
    const B = BACK[bodyId()], [lx, ly, lw, lh] = B.lcd, W = innerWidth, H = innerHeight, d = B.dial
    const f = st.near ? [lx - 0.006, ly - 0.007, lx + lw + 0.006, ly + lh + 0.007] : [lx - 0.034, B.info[1] - 0.045, d[0] + d[2] + 0.022, ly + lh + 0.055]
    const w = Math.min(W / (f[2] - f[0]), H * BACK_AR / (f[3] - f[1])), h = w / BACK_AR
    camEl.style.cssText = `width:${w}px;height:${h}px;left:${W / 2 - w * (f[0] + f[2]) / 2}px;top:${H / 2 - h * (f[1] + f[3]) / 2}px;--u:${w * lw / 66}px`
    lcd.style.cssText = `left:${lx * 100}%;top:${ly * 100}%;width:${lw * 100}%;height:${lh * 100}%`
    const put = (e, [x, y, r], k = 1) => { const q = Math.max(r * w * k, 0); e.style.cssText = `left:${x * w - q}px;top:${y * h - q}px;width:${q * 2}px;height:${q * 2}px` }
    for (const e of el.querySelectorAll('.cp-hot')) put(e, B[e.dataset.k], e.dataset.k === 'set' ? 1 : 1.12)
    put(dial, d)
    el.classList.toggle('near', st.near)
  }
  addEventListener('resize', layout)
  // 亮度分布圖：縮成 96×64 算一次就記著
  const hist = new WeakMap()
  function histogram(p) {
    if (hist.has(p)) return hist.get(p)
    hist.set(p, '')
    const im = new Image()
    im.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = 96; c.height = 64; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 96, 64)
        const d = x.getImageData(0, 0, 96, 64).data, n = new Array(64).fill(0)
        for (let i = 0; i < d.length; i += 4) n[Math.min(63, (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) >> 2)]++
        const m = [...n].sort((a, b) => b - a)[2] || 1   // 用第三高的當頂：一大片天空不會把其他壓成一條線
        hist.set(p, `M0 40 ${n.map((v, i) => `L${i} ${(40 - Math.min(1, v / m) * 38).toFixed(1)}`).join(' ')} L63 40Z`)
        if (cur() === p && !el.hidden) render()
      } catch { /* 算不出來就不畫 */ }
    }
    im.src = p.url; return ''
  }
  const st = { list: [], i: 0, grid: 0, zoom: 0, px: 0.5, py: 0.5, info: 1, near: false, confirm: null, msg: '', msgT: 0 }

  const cur = () => st.list[st.i]
  function center(p) {   // 放大從哪裡開始：主角鳥在畫面上的位置（沒有就畫面中間）
    const b = p?.subject?.box
    if (!b) return [0.5, 0.5]
    return [((b[0] + b[2]) / 2 + 1) / 2, (1 - (b[1] + b[3]) / 2) / 2]
  }
  function render() {
    const n = st.list.length, p = cur()
    hint.textContent = tr('◀ ▶ 上一張／下一張　Q 多張　E 放大　Enter 湊近看　I 資訊　Delete 刪除　Tab 關閉')
    if (!n) { view.innerHTML = `<div class="cp-empty">${tr('沒有影像')}</div>`; osd.innerHTML = ''; view.classList.remove('thumb'); return }
    const G = GRIDS[st.grid]
    if (G === 1) {
      const z = ZOOMS[st.zoom]
      // 放大：圖片放大 z 倍，(px, py) 是螢幕中間要對到的那一點（0～1），不讓圖片邊緣跑進螢幕
      const half = 0.5 / z
      st.px = Math.min(1 - half, Math.max(half, st.px)); st.py = Math.min(1 - half, Math.max(half, st.py))
      const tx = (0.5 - st.px * z) * 100, ty = (0.5 - st.py * z) * 100
      view.innerHTML = `<img class="cp-one" src="${p.url}" alt="" style="width:${z * 100}%;height:${z * 100}%;left:${tx + 0}%;top:${ty}%">` +
        (z > 1 ? `<div class="cp-nav"><i style="left:${(st.px - half) * 100}%;top:${(st.py - half) * 100}%;width:${100 / z}%;height:${100 / z}%"></i></div>` : '')
    } else {
      const cols = Math.sqrt(G), page = Math.floor(st.i / G) * G
      let h = `<div class="cp-grid" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${cols},1fr)">`
      for (let k = page; k < page + G; k++) {
        const q = st.list[k]
        h += q ? `<div class="cp-cell${k === st.i ? ' sel' : ''}" data-i="${k}"><img src="${q.url}" alt="">${q.sold ? `<b class="lock">${KEY_ICON}</b>` : ''}</div>` : '<div class="cp-cell empty"></div>'
      }
      view.innerHTML = h + '</div>'
    }
    // 螢幕上的字（OSD）
    let o = ''
    const z1 = G === 1 && ZOOMS[st.zoom] > 1, detail = st.info === 2 && G === 1 && !z1
    view.classList.toggle('thumb', detail)
    const no = `100-${String(st.i + 1).padStart(4, '0')}`, lock = p.sold ? KEY_ICON : ''
    if (detail) {
      const e = p.exif
      o += `<div class="cp-top"><span class="pb">▶</span><span>${st.i + 1}/${n}</span>${lock}<span class="r">${no}</span>${BATT}</div>
        <div class="cp-hist"><svg viewBox="0 0 63 40" preserveAspectRatio="none"><path class="g" d="M15.75 0V40M31.5 0V40M47.25 0V40"/><path d="${histogram(p)}"/></svg></div>
        <div class="cp-data">${e ? `<div><b>${shutterStr(e.t)}</b><b>F${e.N}</b><b>ISO ${e.iso}</b></div><div><span>${e.over > 0 ? '+' : ''}${e.over ?? 0} EV</span><span>${p.focal} mm</span><span>AWB</span></div>` : ''}<div><span>${when(p.time)}</span></div></div>`
    } else if (st.info >= 1 || G > 1) {
      o += `<div class="cp-top"><span class="pb">▶</span><span>${st.i + 1}/${n}</span>${lock}${z1 ? `<span>×${ZOOMS[st.zoom]}</span>` : ''}<span class="r">${no}</span>${BATT}</div>`
      if (G === 1 && p.exif) o += `<div class="cp-bot"><span>${shutterStr(p.exif.t)}</span><span>F${p.exif.N}</span><span>ISO ${p.exif.iso}</span><span>${p.exif.over > 0 ? '+' : ''}${p.exif.over ?? 0} EV</span><span>${p.focal} mm</span><span class="r">${when(p.time)}</span></div>`
    }
    if (st.confirm) o += `<div class="cp-confirm"><p>${tr('刪除這張')}？</p><div><span class="${st.confirm.yes ? 'on' : ''}" data-c="yes">${tr('刪除')}</span><span class="${st.confirm.yes ? '' : 'on'}" data-c="no">${tr('取消')}</span></div></div>`
    if (st.msg) o += `<div class="cp-msg">${esc(st.msg)}</div>`
    osd.innerHTML = o
  }
  function flash(m) { st.msg = m; clearTimeout(st.msgT); st.msgT = setTimeout(() => { st.msg = ''; render() }, 1400) }

  function push(k) {   // 圖上那顆按鈕壓下去一下（鍵盤操作也會）
    const b = el.querySelector(`[data-k="${k}"]`); if (!b) return
    b.classList.add('down'); setTimeout(() => b.classList.remove('down'), 130)
  }
  function press(k) {
    if (k === 'play' && !st.confirm && !st.grid && !st.zoom) return   // 2026-12-16 使用者：已經是單張，按 ▶ 不要有反應（原本會關閉）；離開用右上 ✕、Tab、Esc
    if (k === 'menu') return   // 使用者：MENU 也不要關閉
    push(k)
    const n = st.list.length, G = GRIDS[st.grid], z = ZOOMS[st.zoom]
    if (st.confirm) {
      if (k === 'left' || k === 'right' || k === 'up' || k === 'down') st.confirm.yes = !st.confirm.yes
      else if (k === 'set') {
        if (st.confirm.yes) { const p = cur(); st.list.splice(st.i, 1); onDelete(p); st.i = Math.min(st.i, st.list.length - 1); st.zoom = 0 }
        st.confirm = null
      } else if (k === 'del' || k === 'back') st.confirm = null
      return render()
    }
    if (k === 'info') st.info = (st.info + 1) % 3   // 只有照片／拍攝資料／小圖＋亮度分布（2026-11-08 使用者：不顯示估價，跟真的相機一樣只看設定值）
    else if (!n) return render()
    else if (k === 'play') { st.grid = 0; st.zoom = 0 }
    else if (k === 'del') { if (cur().sold) flash(tr('已售出的照片不能刪除')); else st.confirm = { yes: false } }
    else if (k === 'out') {
      if (G === 1 && z > 1) st.zoom--                                    // 放大中：先縮回來
      else if (st.grid < GRIDS.length - 1) { st.grid++; st.zoom = 0 }
    } else if (k === 'in') {
      if (G > 1) st.grid--
      else if (st.zoom < ZOOMS.length - 1) { if (st.zoom === 0) [st.px, st.py] = center(cur()); st.zoom++ }
    } else if (k === 'set') { if (G > 1) st.grid = 0; else if (z > 1) st.zoom = 0; else { st.near = !st.near; layout() } }
    else if (G === 1 && z > 1) {                                          // 放大中：方向鍵移動看的位置
      const d = 0.25 / z
      if (k === 'left') st.px -= d; if (k === 'right') st.px += d; if (k === 'up') st.py -= d; if (k === 'down') st.py += d
    } else if (G === 1) {
      if (k === 'left' || k === 'up') st.i = (st.i - 1 + n) % n           // 跟相機一樣：到頭就繞回去
      if (k === 'right' || k === 'down') st.i = (st.i + 1) % n
    } else {
      const cols = Math.sqrt(G)
      const d = { left: -1, right: 1, up: -cols, down: cols }[k] ?? 0
      st.i = Math.min(n - 1, Math.max(0, st.i + d))
    }
    render()
  }
  const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    KeyQ: 'out', Minus: 'out', NumpadSubtract: 'out', KeyE: 'in', Equal: 'in', NumpadAdd: 'in', KeyI: 'info', Delete: 'del', Backspace: 'del', KeyX: 'del',
    Enter: 'set', NumpadEnter: 'set', Space: 'set', KeyP: 'play' }
  // 回傳 true＝這個鍵回放畫面用掉了（main.js 就不再處理）
  function key(e) {
    if (el.hidden) return false
    if (e.code === 'Tab' || e.code === 'Escape') { e.preventDefault(); if (st.confirm && e.code === 'Escape') { st.confirm = null; render(); return true } close(); return true }
    const k = KEYMAP[e.code]
    if (k) { e.preventDefault(); press(k) }
    return true
  }
  // 圖上的按鈕：點下去就有反應（touchend 才觸發 click 會慢半拍）
  el.addEventListener('pointerdown', (e) => { const b = e.target.closest('button[data-k]'); if (b && e.button === 0) { e.preventDefault(); press(b.dataset.k) } })
  el.querySelector('.cp-close').addEventListener('click', () => close())   // 電腦版的 ✕（觸控版用 touch.js 那顆，這顆藏起來）
  // 螢幕：點一下＝湊近／退回、選索引裡的照片；左右滑＝換張；放大時拖曳＝移動
  let drag = null
  lcd.addEventListener('pointerdown', (e) => { if (e.button !== 0 || drag) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, px: st.px, py: st.py, moved: false, t: e.target }; try { lcd.setPointerCapture(e.pointerId) } catch { /* 合成事件 */ } })
  lcd.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, z = ZOOMS[st.zoom]
    if (Math.hypot(dx, dy) > 10) drag.moved = true
    if (drag.moved && z > 1 && !st.grid && !st.confirm && st.list.length) { st.px = drag.px - dx / lcd.clientWidth / z; st.py = drag.py - dy / lcd.clientHeight / z; render() }
  })
  lcd.addEventListener('pointercancel', () => { drag = null })
  lcd.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const g = drag, dx = e.clientX - g.x; drag = null
    if (g.moved) { if (!st.confirm && !st.zoom && Math.abs(dx) > 40) { const G = GRIDS[st.grid]; if (G === 1) press(dx < 0 ? 'right' : 'left'); else if (st.list.length) { st.i = Math.min(st.list.length - 1, Math.max(0, st.i + (dx < 0 ? G : -G))); render() } } return }
    const c = g.t.closest?.('[data-c]'), cell = g.t.closest?.('.cp-cell[data-i]')
    if (c && st.confirm) { st.confirm.yes = c.dataset.c === 'yes'; return press('set') }
    if (st.confirm) return
    if (cell) { const i = +cell.dataset.i; if (i === st.i) press('set'); else { st.i = i; render() } return }
    if (!st.grid && !st.zoom) press('set')
  })
  let wheelT = 0
  el.addEventListener('wheel', (e) => {
    e.preventDefault()
    const now = performance.now(); if (now - wheelT < 120) return; wheelT = now   // 觸控板一次滑會連發很多個
    press(e.deltaY > 0 ? (GRIDS[st.grid] > 1 ? 'down' : 'right') : (GRIDS[st.grid] > 1 ? 'up' : 'left'))
  }, { passive: false })

  function open() {
    st.list = [...photos].sort((a, b) => a.time - b.time)
    st.i = st.list.length - 1; st.grid = 0; st.zoom = 0; st.confirm = null; st.msg = ''; st.near = false
    if (!back.src.endsWith(src())) back.src = src()
    back.style.filter = getDim() < 1 ? `brightness(${getDim()})` : ''   // 晚上在外面：機身和手暗下來，螢幕還是亮的
    render(); el.hidden = false; layout()
  }
  function close() { el.hidden = true; st.confirm = null; onClose?.() }
  return { open, close, key, render, press, get isOpen() { return !el.hidden }, st }
}
