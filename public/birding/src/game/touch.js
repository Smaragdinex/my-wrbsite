// 觸控操作（iPad、手機）——2026-12-15 使用者：iPad 進得去但不能操作，「加上觸控」
// 整個遊戲的輸入都掛在「滑鼠鎖定中」（PointerLockControls.isLocked）和鍵盤／滑鼠事件上，而 iPad Safari 沒有鎖滑鼠。做法：
//   1. 把 controls.lock／unlock 換成假的：只切 isLocked、發 lock／unlock 事件（main.js、camera.js 原本的流程照跑）
//   2. 畫面上的按鈕送出跟鍵盤、滑鼠一樣的事件（E、M、Tab、右鍵舉相機、左鍵快門、滾輪變焦…），遊戲那邊一行都不用改
//   3. 走路（左半邊拖出搖桿，類比量）、轉頭（右半邊拖曳）直接寫進 player.touch／鏡頭
// 玩的時候（isLocked）這一層蓋在畫面上吃掉所有觸控；面板開著的時候收起來，面板自己的按鈕照常用點的，右上多一顆「關閉」。
import * as THREE from 'three'
import { ICON } from './controls-help.js'

export function createTouch({ player, camera, cam, panelOpen, closeTop, ownClose, isMenu, phoneOn, openGuide, canUse, tr }) {
  const controls = player.controls
  // 1. 假的鎖滑鼠
  controls.lock = () => { if (controls.isLocked) return; controls.isLocked = true; document.body.classList.add('locked'); controls.dispatchEvent({ type: 'lock' }) }
  controls.unlock = () => { if (!controls.isLocked) return; controls.isLocked = false; document.body.classList.remove('locked'); controls.dispatchEvent({ type: 'unlock' }) }
  const tv = player.touch = { x: 0, y: 0, run: false, sneak: false }

  const key = (code, k = '') => { for (const type of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(type, { code, key: k, bubbles: true, cancelable: true })) }
  const mouse = (button) => { for (const type of ['mousedown', 'mouseup']) dispatchEvent(new MouseEvent(type, { button, bubbles: true, cancelable: true })) }

  const root = document.createElement('div'); root.id = 'touch'; root.hidden = true
  root.innerHTML = `
    <div class="t-stick" hidden><i></i></div>
    <div class="t-top">
      <button data-a="menu" aria-label="${tr('選單')}">${ICON.menu}</button>
      <button data-k="KeyM" aria-label="${tr('地圖')}">${ICON.map}</button>
      <button data-a="guide" aria-label="${tr('鳥類圖鑑')}">${ICON.book}</button>
      <button data-k="Tab" aria-label="${tr('相簿')}">${ICON.album}</button>
      <button data-k="KeyP" aria-label="${tr('電話')}">${ICON.phone}</button>
    </div>
    <div class="t-zoom" hidden><b>＋</b><i></i><b>－</b></div>
    <div class="t-pad">
      <button class="t-e" data-k="KeyE" hidden><span>E</span></button>
      <button class="t-lens" data-k="KeyQ" aria-label="${tr('換鏡頭')}" hidden>${ICON.lens}</button>
      <button class="t-sneak" data-a="sneak" aria-label="${tr('蹲低')}">${ICON.sneak}</button>   <!-- 2026-12-18 使用者：「右下按鈕應該是跳 跟 蹲下 放在一起」→ 蹲從左上搬到右下、緊貼在跳的左邊 -->
      <button class="t-jump" data-a="jump" aria-label="${tr('跳')}">${ICON.jump}</button>
      <button class="t-cam" data-a="cam" aria-label="${tr('相機')}">${ICON.cam}</button>
      <button class="t-shoot" data-a="shoot" aria-label="${tr('快門')}" hidden><i></i></button>
    </div>`
  document.body.appendChild(root)
  // 面板開著時右上的關閉鈕（面板原本靠 Esc／E／Tab／M 關）；電話接通時多一顆掛斷
  const closeBtn = document.createElement('button'); closeBtn.id = 'touch-close'; closeBtn.hidden = true; closeBtn.innerHTML = ICON.close; closeBtn.setAttribute('aria-label', tr('關閉'))
  // 2026-12-15 掛斷鈕搬到右下角的手機上（phone.js .ph-end）；通話中手機蓋住右下那排按鈕，那排先收起來（#touch.on-call）
  document.body.append(closeBtn)
  const $ = (s) => root.querySelector(s)
  const stick = $('.t-stick'), knob = stick.firstElementChild, zoomEl = $('.t-zoom'), camBtn = $('.t-cam'), shootBtn = $('.t-shoot'), jumpBtn = $('.t-jump'), lensBtn = $('.t-lens'), eBtn = $('.t-e'), sneakBtn = root.querySelector('[data-a="sneak"]')

  let onCall = false
  const press = (el, fn) => {
    el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('down'); fn(e) }, { passive: false })
    const up = (e) => { e.preventDefault(); e.stopPropagation(); el.classList.remove('down') }
    el.addEventListener('touchend', up, { passive: false }); el.addEventListener('touchcancel', up, { passive: false })
  }
  const ACT = {
    menu: () => controls.unlock(),
    guide: () => { if (cam.state.raised) mouse(2); openGuide() },   // 2026-12-16 直接開圖鑑（以前是送 E：站在長椅、櫃台旁會變成休息、買賣）；舉著相機先放下
    sneak: () => { tv.sneak = !tv.sneak; sneakBtn.classList.toggle('on', tv.sneak) },
    jump: () => key('Space', ' '),
    cam: () => mouse(2),
    shoot: () => mouse(0),
  }
  root.querySelectorAll('button').forEach((b) => press(b, () => { if (b.dataset.k) key(b.dataset.k); else ACT[b.dataset.a]?.() }))
  press(closeBtn, () => closeTop())

  // 3. 走路、轉頭、變焦：左 42% 是搖桿，其他是轉頭；兩指在轉頭區捏合＝變焦
  const R = () => Math.max(46, Math.min(innerWidth, innerHeight) * 0.085)
  let move = null, look = null, look2 = null, zoomT = null
  const eul = new THREE.Euler(0, 0, 0, 'YXZ'), PI_2 = Math.PI / 2 - 0.02
  const turn = (dx, dy) => {
    const k = 0.0046 * (controls.pointerSpeed ?? 1)   // 長焦時 pointerSpeed 會變小（camera.js），觸控一樣跟著慢
    eul.setFromQuaternion(camera.quaternion); eul.y -= dx * k; eul.x = Math.max(-PI_2, Math.min(PI_2, eul.x - dy * k)); camera.quaternion.setFromEuler(eul)
  }
  const zoomBy = (px) => dispatchEvent(new WheelEvent('wheel', { deltaY: -px * 4.2, bubbles: true }))   // camera.js：focal *= exp(-deltaY × 0.0015)
  const setStick = (t) => {
    const r = R(); let dx = t.clientX - move.x, dy = t.clientY - move.y; const l = Math.hypot(dx, dy)
    tv.run = l > r * 1.55   // 推到圈外再多一點＝跑
    if (l > r) { dx *= r / l; dy *= r / l }
    const m = Math.min(1, l / r), dead = 0.12, g = m < dead ? 0 : (m - dead) / (1 - dead) / (m || 1)
    tv.x = dx / r * g; tv.y = -dy / r * g
    knob.style.transform = `translate(${dx}px, ${dy}px)`; stick.classList.toggle('run', tv.run)
  }
  const endMove = () => { move = null; tv.x = tv.y = 0; tv.run = false; stick.hidden = true }
  root.addEventListener('touchstart', (e) => {
    e.preventDefault()   // 不產生模擬的滑鼠事件（不然點一下畫面＝按左鍵＝舉著相機時誤按快門）、不捲動、不縮放頁面
    for (const t of e.changedTouches) {
      if (!move && t.clientX < innerWidth * 0.42 && t.clientY > innerHeight * 0.22) {
        move = { id: t.identifier, x: t.clientX, y: t.clientY }; const r = R()
        stick.style.cssText = `left:${t.clientX - r}px;top:${t.clientY - r}px;width:${r * 2}px;height:${r * 2}px`; knob.style.transform = ''; stick.hidden = false
      } else if (!look) look = { id: t.identifier, x: t.clientX, y: t.clientY }
      else if (!look2) look2 = { id: t.identifier, x: t.clientX, y: t.clientY, d: 0 }
    }
  }, { passive: false })
  root.addEventListener('touchmove', (e) => {
    e.preventDefault()
    for (const t of e.changedTouches) {
      if (move && t.identifier === move.id) setStick(t)
      else if (look && t.identifier === look.id) {
        if (!look2) turn(t.clientX - look.x, t.clientY - look.y)
        look.x = t.clientX; look.y = t.clientY
      } else if (look2 && t.identifier === look2.id) { look2.x = t.clientX; look2.y = t.clientY }
    }
    if (look && look2) { const d = Math.hypot(look.x - look2.x, look.y - look2.y); if (look2.d) zoomBy(d - look2.d); look2.d = d }
  }, { passive: false })
  const end = (e) => {
    e.preventDefault()
    for (const t of e.changedTouches) {
      if (move && t.identifier === move.id) endMove()
      else if (look && t.identifier === look.id) { look = look2 ? { id: look2.id, x: look2.x, y: look2.y } : null; look2 = null }
      else if (look2 && t.identifier === look2.id) look2 = null
    }
  }
  root.addEventListener('touchend', end, { passive: false }); root.addEventListener('touchcancel', end, { passive: false })
  // 變焦條（舉著相機時在右邊）：上下拖
  zoomEl.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); const t = e.changedTouches[0]; zoomT = { id: t.identifier, y: t.clientY } }, { passive: false })
  zoomEl.addEventListener('touchmove', (e) => { e.preventDefault(); e.stopPropagation(); for (const t of e.changedTouches) if (zoomT && t.identifier === zoomT.id) { zoomBy((zoomT.y - t.clientY) * 1.6); zoomT.y = t.clientY } }, { passive: false })
  const zEnd = (e) => { e.preventDefault(); e.stopPropagation(); zoomT = null }
  zoomEl.addEventListener('touchend', zEnd, { passive: false }); zoomEl.addEventListener('touchcancel', zEnd, { passive: false })
  // Safari：兩指縮放整個頁面、雙擊放大
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false })
  document.body.classList.add('touch')

  let wasOn = false, wasRaised = null, idle = 0
  function update() {
    const on = controls.isLocked && !panelOpen()
    if (on !== wasOn) { wasOn = on; root.hidden = !on; if (!on) { endMove(); look = look2 = zoomT = null } }
    const raised = !!cam.state.raised
    if (raised !== wasRaised) {
      wasRaised = raised
      shootBtn.hidden = zoomEl.hidden = lensBtn.hidden = !raised; jumpBtn.hidden = raised
      camBtn.innerHTML = raised ? ICON.camDown : ICON.cam; camBtn.classList.toggle('small', raised)
      eBtn.innerHTML = raised ? ICON.gear : '<span>E</span>'
    }
    // 2026-12-16 使用者：E 不拿掉，沒舉相機就不顯示（平常按它只是開圖鑑，跟上面的圖鑑鈕重複）。旁邊有櫃台、器材、長椅時還是要出現，不然沒辦法買賣、休息
    eBtn.hidden = !raised && !canUse()
    // 面板關了卻沒人把「鎖定」接回來（電話講完、打字框收起來…）：電腦上要玩家再點一下畫面，這裡直接接回去
    if (!controls.isLocked && !panelOpen() && !isMenu()) { if ((idle += 1) > 20) { idle = 0; controls.lock() } } else idle = 0
    const ph = !!phoneOn?.()
    closeBtn.hidden = controls.isLocked || isMenu() || !panelOpen() || !!ownClose?.()   // 地圖、圖鑑自己有關閉鈕
    if (ph !== onCall) { onCall = ph; root.classList.toggle('on-call', ph) }
  }
  return { update, root }
}
