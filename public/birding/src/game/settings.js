// 設定：畫質（自動／高／中／低，也可以一項一項調）、滑鼠靈敏度、顯示 FPS。存在 localStorage。
// 自動畫質（預設）＝GPU 偵測＋開頭幾秒的效能測試＋玩的時候看 FPS 動態調整，在 LADDER 這 6 級之間上下移動（見 createAuto）。
// 隱私：顯卡名稱只在記憶體裡拿來猜起始等級，不存、不傳出去；localStorage 只存最後的等級數字。
// 手動選高／中／低就不自動調，連續很卡才提示去設定降畫質。
// 每一項都可以馬上套用，不用重新載入：
//   解析度＝renderer 的 pixelRatio；陰影＝太陽陰影貼圖大小；倒影＝水面倒影的解析度／幾格更新一次；路燈＝晚上同時亮幾盞真的點光源
import { PHONE, TABLET, CRASHES } from '../world.js'
import { lodSetScale } from '../lod.js'
import { bigLodSetPx } from '../biglod.js'
import { inStoreXZ } from '../layout.js'
import { t as tr } from '../i18n.js'

const KEY = 'birdpark.settings'
const DPR = window.devicePixelRatio || 1
const OPTS = {
  res: { label: tr('解析度'), hint: tr('畫面清晰度，最吃顯卡'), items: { high: [tr('高'), Math.min(DPR, 2)], mid: [tr('中'), Math.min(DPR, 1.25)], low: [tr('低'), Math.min(DPR, 1) * 0.8] } },
  shadow: { label: tr('陰影'), hint: tr('樹影、人影的細緻度'), items: { high: [tr('高'), 4096], mid: [tr('中'), 2048], low: [tr('低'), 1024] } },
  reflect: { label: tr('水面倒影'), hint: tr('水池倒影的清晰度'), items: { high: [tr('高'), [1, 2]], mid: [tr('中'), [0.7, 3]], low: [tr('低'), [0.4, 4]] } },
  lights: { label: tr('夜晚路燈光源'), hint: tr('晚上同時照亮四周的路燈數'), items: { high: [tr('高'), 8], mid: [tr('中'), 6], low: [tr('低'), 4] } },
}
const PRESETS = { auto: tr('自動'), high: tr('高'), mid: tr('中'), low: tr('低') }
// 自動畫質的 6 級：先降解析度（效果最大、最不明顯），再降陰影、LOD 距離，最後才是倒影
// 2026-11-13 使用者：「這畫質可以再升級嗎，感覺很不夠細」——以前第一個降的就是解析度（第 5 級只剩螢幕的 0.65 倍，Retina 上等於四成），葉子邊緣全是鋸齒。
// 現在先降陰影、倒影、植物距離，解析度最後才動；電腦上最低就是螢幕的 CSS 解析度（1 倍），只有手機才再往下
const RMIN = PHONE ? Math.min(DPR, 1) * 0.8 : Math.min(DPR, 1)
// 2026-12-15 使用者：網頁版是 Demo，要 iPad 也能輕鬆玩 → 多一級「最低」：平板／手機解析度再降、植物距離可以縮到五成五（以前植物最多只縮到八成，降級對它們幾乎沒用）
const RLOW = PHONE || TABLET ? Math.min(DPR, 1) * 0.75 : RMIN
const RCAP = TABLET ? 1.5 : 2   // 12-15 平板最高 1.5 倍（Retina 2 倍的畫布、抗鋸齒緩衝太吃顯示記憶體）
// 2026-12-15 平板、手機最高只到第 4 級（陰影 1024、倒影 0.4 倍、解析度 1.4 倍）：快的 iPad 會一路升到第 1 級，
// 倒影畫布跟著變成全尺寸＋4 倍抗鋸齒（量到濕地多 90 MB 顯示記憶體）、陰影 4096 再 64 MB → 走一走記憶體不夠、分頁被 Safari 砍掉重載
//   上次被瀏覽器砍掉過（CRASHES，見 device.js）：上限再降一級、兩級
const LMIN = (PHONE || TABLET) && !/[?&]evict=0/.test(location.search) ? 3 + CRASHES : 0
// 2026-12-21 使用者：「學校電腦進遊戲非常卡」「網頁版用低面數，畢竟只是 Demo」→ 每一級多兩個欄位：
//   big＝大網格、鳥模型減面允許的誤差倍數（biglod.js；越大越早換成低面數版本）、grass＝草葉密度
//   再多一級「最低」（第 8 級）：解析度降到螢幕的 0.75 倍（以前電腦最低就是 1 倍）、植物距離、草再砍。只有第 7 級還跑不到目標才會降到這裡
const LADDER = [
  { res: Math.min(DPR, RCAP), shadow: 4096, reflect: [1, 2], lights: 8, lod: 1, big: 1, grass: 1, name: tr('高') },
  { res: Math.min(DPR, RCAP), shadow: 2048, reflect: [0.7, 3], lights: 6, lod: 0.85, big: 1.3, grass: 1, name: tr('高') },
  { res: Math.max(RMIN, Math.min(DPR, 1.6, RCAP)), shadow: 2048, reflect: [0.7, 3], lights: 6, lod: 0.7, big: 1.6, grass: 1, name: tr('中') },
  { res: Math.max(RMIN, Math.min(DPR, 1.4)), shadow: 1024, reflect: [0.4, 4], lights: 4, lod: 0.6, big: 2, grass: 0.9, name: tr('中') },
  { res: Math.max(RMIN, Math.min(DPR, 1.2)), shadow: 1024, reflect: [0.4, 4], lights: 4, lod: 0.5, big: 2.5, grass: 0.8, name: tr('低') },
  { res: RMIN, shadow: 1024, reflect: [0.4, 4], lights: 4, lod: 0.42, big: 3, grass: 0.65, name: tr('低') },
  { res: RLOW, shadow: 1024, reflect: [0.3, 6], lights: 4, lod: 0.32, plant: 0.55, big: 4, grass: 0.5, name: tr('低') },
  { res: RLOW * 0.75, shadow: 1024, reflect: [0.3, 8], lights: 4, lod: 0.24, plant: 0.4, big: 6, grass: 0.35, name: tr('低') },
]
// GPU 偵測：只看顯卡名稱猜一個起始等級（Safari 一律回「Apple GPU」、Firefox 會簡化，猜不到就從中間開始，交給效能測試修正）
function guessLevel(renderer) {
  if (PHONE) return 5
  if (TABLET) return 4   // iPad 的 Safari 只說「Apple GPU」：以前會從第 2 級開始、一級一級慢慢降
  let name = ''
  try {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info')
    name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
  } catch {}
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return 5
  if (/apple m\d+ (pro|max|ultra)|rtx|radeon rx [67]\d{3}|radeon pro w|arc a7/i.test(name)) return 0
  if (/apple m\d|gtx 1[06-9]|gtx 16|rx [5-9]\d{2}\b|rx 5\d{3}|radeon pro/i.test(name)) return 2
  if (/intel|uhd|iris|hd graphics|mali|adreno|powervr|vega \d/i.test(name)) return 5   // 2026-12-21 4 → 5：內顯從更低的地方開始（跑得動會自己升回去），不用先卡十幾秒才降下來
  return 1
}
const DEFAULT = { preset: 'auto', sens: 1, fps: false, sound: true, music: 'mid', amb: 'high' }
const LEVELS = { off: tr('關'), low: tr('小'), mid: tr('中'), high: tr('大') }

export function createSettings({ world, player }) {
  const { renderer, sun } = world
  let st
  try { st = { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { st = { ...DEFAULT } }
  if (!PRESETS[st.preset] && st.preset !== 'custom') st.preset = 'auto'
  // 2026-11-06 以前的預設是「高」（手機「低」），不是玩家自己選的：改成自動一次（自己選過「中」或自訂的不動）
  if (!st.q2) { if (st.preset === 'high' || st.preset === 'low') st.preset = 'auto'; st.q2 = true }
  if (!st.q3) { delete st.autoLevel; st.q3 = true }   // 2026-11-13 等級表換了：以前存下來的等級（多半是降到最低的）不算數，重新判斷
  for (const k of Object.keys(OPTS)) if (!OPTS[k].items[st[k]]) st[k] = st.preset === 'custom' || st.preset === 'auto' ? 'high' : st.preset
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)) } catch {} }

  const auto = createAuto()
  function apply() {
    const L = LADDER[auto.level]
    const val = st.preset === 'auto' ? (k) => L[k] : (k) => OPTS[k].items[st[k]][1]
    const man = { high: [1, 1], mid: [2, 0.9], low: [4, 0.5] }[st.res] ?? [1, 1]   // 手動畫質：照「解析度」那一項決定減面、草的密度
    lodSetScale(st.preset === 'auto' ? L.lod : 1, st.preset === 'auto' ? L.plant ?? 0.8 : 0.8, st.preset === 'auto' ? L.grass : man[1])
    bigLodSetPx(st.preset === 'auto' ? L.big : man[0])
    if (Math.abs(renderer.getPixelRatio() - val('res')) > 1e-3) renderer.setPixelRatio(val('res'))
    if (sun.shadow.mapSize.x !== val('shadow')) {
      sun.shadow.mapSize.setScalar(val('shadow'))
      sun.shadow.map?.dispose(); sun.shadow.map = null   // 下一格用新的大小重建
    }
    ;[world.quality.reflScale, world.quality.reflEvery] = val('reflect')
    world.quality.dof = !PHONE && !TABLET && (st.preset === 'auto' ? auto.level <= 2 : st.res !== 'low')   // 遠景柔焦：自動畫質前三級、手動解析度不是「低」才開
    world.time.lights.forEach((l, i) => { l.userData.off = i >= val('lights') })   // 最近的燈排在前面，關後面的。只把亮度歸零、不設 visible：燈數一變全部材質要重新編譯（約 600 個著色器），自動畫質一調整畫面就整個卡住
    player.controls.userSens = st.sens   // camera.js 每格用它乘上焦段的比例（直接設 pointerSpeed 會被蓋掉）
    fpsEl.hidden = !st.fps
  }

  /* ---------- FPS ---------- */
  const fpsEl = document.createElement('div')
  fpsEl.className = 'fps'
  document.body.append(fpsEl)
  const tipEl = document.createElement('div')
  tipEl.className = 'perf-tip'; tipEl.hidden = true
  document.body.append(tipEl)
  let acc = 0, n = 0, slow = 0, tipped = false
  function tick(dt, playing) {
    if (st.preset === 'auto') auto.tick(dt)
    acc += dt; n++
    if (acc < 0.5) return
    const fps = n / acc; acc = 0; n = 0
    fpsEl.textContent = `${Math.round(fps)} FPS` + (st.preset === 'auto' ? ` · ${tr('自動')} ${auto.level + 1}/${LADDER.length}` : '')
    if (st.preset === 'auto') return
    // 玩的時候連續 6 秒低於 30 FPS：提示降畫質（一次就好；已經是全部最低就不提示）
    const allLow = Object.keys(OPTS).every((k) => st[k] === 'low')
    slow = playing && fps < 30 ? slow + 0.5 : 0
    if (slow >= 6 && !tipped && !allLow) {
      tipped = true
      tipEl.textContent = tr('畫面有點卡？按 Esc → 設定，把畫質改成「中」或「低」')
      tipEl.hidden = false
      setTimeout(() => { tipEl.hidden = true }, 9000)
    }
  }

  /* ---------- 自動畫質 ---------- */
  // 1. 起始等級：上次自動調到的等級（已經量過這台電腦）；沒有就用 GPU 名稱猜
  // 2. 效能測試：開始的 8 秒每 1.5 秒看一次平均 FPS，太低就馬上降、很高就升（快速收斂）
  // 3. 動態調整：之後每 4 秒看一次。低於目標 85% 就降一級；連續 12 秒都貼著螢幕更新率才試著升一級，
  //    升上去又掉下來就把那一級鎖 60 秒（不會一直跳）。分頁在背景（瀏覽器會降速）或一格超過 0.25 秒（卡頓、切出去）的不算。
  //    目標固定 55 FPS（60Hz 螢幕的 92%；120Hz 螢幕也不硬追 120）。不從遊戲自己的幀去估螢幕更新率：遊戲卡在 30 FPS 時會被誤判成 30Hz 螢幕、以為跑滿了又升級
  function createAuto() {
    const a = { level: Number.isInteger(st.autoLevel) ? Math.max(LMIN, Math.min(LADDER.length - 1, st.autoLevel)) : guessLevel(renderer), t: 0, win: 0, frames: 0, fast: 0, good: 0, lock: new Float64Array(LADDER.length) }
    let clock = 0
    const set = (lv, why) => {
      lv = Math.max(LMIN, Math.min(LADDER.length - 1, lv))
      if (lv === a.level) return
      if (lv < a.level) a.tried = { from: a.level, at: clock }   // 升級：記下來，升了又掉就鎖住
      a.level = lv; st.autoLevel = lv; save(); apply(); render?.()
      a.win = 0; a.frames = 0; a.good = 0
    }
    document.addEventListener('visibilitychange', () => { a.win = 0; a.frames = 0; a.last = 0 })
    // 自己量真實的每格時間（主迴圈的 dt 上限 0.05 秒，20 FPS 以下會被算成比實際快）；now 可以傳進來做測試
    a.tick = (_, now = performance.now()) => {
      const dt = a.last ? (now - a.last) / 1000 : 0; a.last = now
      // 2026-12-16 使用者：iPad「出公園很卡」——開場站在相機行裡（窗外是一張全景圖，很輕），8 秒快速測試在店裡跑完、把畫質升上去，
      // 一走出門真的公園要畫，再一級一級降下來（每 4 秒一級，每次重設解析度還要卡 110～130 ms）。
      // → 在店裡不升級、快速測試的 8 秒也不計時：到了園區才開始量。店裡如果本來就慢，照樣可以降
      const inShop = inStoreXZ(player.state?.x ?? 1e9, player.state?.z ?? 1e9, 0.5)
      clock += dt; if (!inShop) a.t += dt
      if (document.hidden || dt > 0.25 || dt <= 0) return
      a.win += dt; a.frames++
      const span = a.t < 8 ? 1.5 : 4
      if (a.win < span) return
      const fps = a.frames / a.win, target = 48   // 2026-11-13 55 → 48：拍鳥、散步的遊戲 48 格已經很順，換到的是更細的畫面
      a.win = 0; a.frames = 0
      if (fps < target * 0.85) {
        if (a.tried && clock - a.tried.at < 15) a.lock[a.tried.from - 1] = clock + 60   // 剛升上來就撐不住：這一級 60 秒內不再試
        a.tried = null
        set(a.level + (a.t < 8 && fps < target * 0.5 ? 2 : 1))
      } else if (inShop) a.good = 0
      else if (fps > target * 0.97 && a.level > 0) {
        a.good += span
        if ((a.t < 8 || a.good >= 12) && a.lock[a.level - 1] < clock) set(a.level - 1)
      } else a.good = 0
    }
    return a
  }

  /* ---------- 設定畫面 ---------- */
  const el = document.createElement('div')
  el.className = 'panel menu-sheet settings'
  el.hidden = true
  const seg = (name, items, cur) => `<div class="seg" data-k="${name}">${Object.entries(items).map(([k, v]) =>
    `<button data-v="${k}" class="${k === cur ? 'on' : ''}">${Array.isArray(v) ? v[0] : v}</button>`).join('')}</div>`
  function render() {
    el.innerHTML = `<div class="sheet-head"><button class="back x" aria-label="${tr('關閉')}" title="${tr('關閉')}"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button><h2>${tr('設定')}</h2></div>
      <h3>${tr('畫質')}</h3>
      <div class="row main"><div><b>${tr('整體畫質')}</b><small>${st.preset === 'auto' ? tr('依這台電腦的速度自動調整（目前第 {n}／7 級，約等於「{name}」）。顯示卡型號和效能只在你的電腦上用來挑畫質，不會傳出去、也不會存下來', { n: auto.level + 1, name: LADDER[auto.level].name }).replace(/([／\/] ?)7/, '$1' + LADDER.length) : st.preset === 'custom' ? tr('電腦跑不順就調低（目前是自訂）') : tr('電腦跑不順就調低，或選「自動」')}</small></div>${seg('preset', PRESETS, st.preset)}</div>
      ${st.preset === 'auto' ? '' : Object.entries(OPTS).map(([k, o]) => `<div class="row"><div><b>${o.label}</b><small>${o.hint}</small></div>${seg(k, o.items, st[k])}</div>`).join('')}
      <h3>${tr('操作')}</h3>
      <div class="row"><div><b>${tr('滑鼠靈敏度')}</b><small>${tr('轉頭的速度')}</small></div><div class="slider"><input type="range" min="0.3" max="2.5" step="0.1" value="${st.sens}"><span>${st.sens.toFixed(1)}</span></div></div>
      <div class="row"><div><b>${tr('顯示 FPS')}</b><small>${tr('右下角顯示每秒幾格，判斷順不順')}</small></div>${seg('fps', { off: tr('關'), on: tr('開') }, st.fps ? 'on' : 'off')}</div>
      <h3>${tr('聲音')}</h3>
      <div class="row"><div><b>${tr('背景音樂')}</b><small>${tr('輕柔的環境音樂')}</small></div>${seg('music', LEVELS, st.music)}</div>
      <div class="row"><div><b>${tr('環境音')}</b><small>${tr('鳥叫、蟲鳴、瀑布水聲')}</small></div>${seg('amb', LEVELS, st.amb)}</div>
      <div class="row"><div><b>${tr('音效')}</b><small>${tr('按鈕、對焦嗶聲、快門聲')}</small></div>${seg('sound', { off: tr('關'), on: tr('開') }, st.sound ? 'on' : 'off')}</div>
      <div class="row credits"><div><b>${tr('鳥叫聲來源')}</b><small>${tr('珠頸斑鳩叫聲：Ianbu，Wikimedia Commons，CC BY-SA 3.0（剪輯過）')}<br>${tr('小雲雀鳴唱：Mike Prince（xeno-canto XC336956），Wikimedia Commons，CC BY-SA 4.0（剪輯過）')}<br>${tr('環頸雉鳴叫：Jonathon Jongsma（xeno-canto XC83152、XC179662），Wikimedia Commons，CC BY-SA 3.0（剪輯過）')}<br>${tr('小辮鴴鳴叫：Marie-Lan Taÿ Pamart（xeno-canto XC467004），Wikimedia Commons，CC BY-SA 4.0（剪輯過）')}<br>${tr('黃嘴角鴞鳴叫：Mandar Bhagat（xeno-canto XC417765），Wikimedia Commons，CC BY-SA 4.0（剪輯過）')}</small></div></div>`   /* 2026-11-17 CC BY-SA 要在遊戲裡標示作者（audio/birds/CREDITS.txt） */
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.seg button'); if (!b) return
    const k = b.parentElement.dataset.k, v = b.dataset.v
    if (k === 'preset') { st.preset = v; if (v !== 'auto') for (const o of Object.keys(OPTS)) st[o] = v }
    else if (k === 'fps' || k === 'sound') st[k] = v === 'on'
    else if (k === 'music' || k === 'amb') st[k] = v
    else {
      st[k] = v
      const ks = Object.keys(OPTS)
      st.preset = ks.every((o) => st[o] === st[ks[0]]) ? st[ks[0]] : 'custom'
    }
    save(); apply(); render()
  })
  el.addEventListener('input', (e) => {
    if (e.target.type !== 'range') return
    st.sens = +e.target.value; e.target.nextElementSibling.textContent = st.sens.toFixed(1)
    save(); apply()
  })
  render(); apply()
  return { el, tick, auto, apply, get state() { return st } }
}
