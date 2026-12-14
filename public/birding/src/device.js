// 2026-12-15 裝置判斷獨立成一個小檔（world.js、flora.js、alpine.js… 都要用，放 world.js 會循環 import）
// 手機（觸控、窄螢幕）記憶體少：解析度和陰影貼圖都降一級，不然 iOS Safari 分頁會被系統關掉
export const PHONE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820
// 平板（iPad 等）：觸控為主、螢幕比手機大。iPadOS Safari 的 UA 假裝是 Mac，只能靠觸控判斷
export const TABLET = !PHONE && typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
// 省記憶體模式（手機、平板；網址加 ?lowmem=1 可以在電腦上強制開來測，?lowmem=0 強制關）：
//   iPad 每個分頁能用的記憶體有上限（網頁本身＋顯示卡各算各的），完整版實測要 2 GB＋1.6 GB，進不去。
//   開了以後：草葉減半、山區地形最細一級不建、模型貼圖更小、畫布更小。
const _q = typeof location !== 'undefined' ? /[?&]lowmem=([01])/.exec(location.search)?.[1] : null
export const LOWMEM = _q ? _q === '1' : PHONE || TABLET

// 2026-12-15 使用者 iPad：「走一走會再跳出讀取」「後來顯示記憶體不夠」＝分頁被 Safari 砍掉重載。
// 每台 iPad 能用多少不一樣、實機也沒辦法量 → 記下「上一次是不是被砍掉的」，是的話這次自動再省一級（顯示記憶體預算、畫質上限）。
// 做法：玩的時候每 10 秒在 localStorage 記一次時間，正常離開（關分頁、重新整理、切到背景）就清掉；
// 進來時發現 90 秒內還有記錄＝上一次沒有正常離開＝被砍掉後自動重載。一天後歸零重新來過。?crashes=0|1|2 可以強制（測試用）
const BEAT = 'birdpark.beat', CRASH = 'birdpark.crashes'
let _crashes = 0, _dead = false   // _dead：已經記過這一次了，不要再留記錄（不然重新載入又被算一次）
if (LOWMEM && typeof localStorage !== 'undefined') try {
  const [n0, t0] = (localStorage.getItem(CRASH) || '0,0').split(',').map(Number)
  _crashes = Date.now() - t0 < 24 * 3600e3 ? n0 | 0 : 0
  const last = +localStorage.getItem(BEAT) || 0
  if (last && Date.now() - last < 90000) { _crashes = Math.min(2, _crashes + 1); localStorage.setItem(CRASH, _crashes + ',' + Date.now()) }
  const beat = () => { try { if (!_dead && document.visibilityState === 'visible') localStorage.setItem(BEAT, String(Date.now())) } catch {} }
  const bye = () => { try { localStorage.removeItem(BEAT) } catch {} }
  beat(); setInterval(beat, 10000)
  addEventListener('pagehide', bye)
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? beat() : bye()))
} catch {}
{ const q = typeof location !== 'undefined' ? /[?&]crashes=([012])/.exec(location.search)?.[1] : null; if (q) _crashes = +q }
export const CRASHES = _crashes
// 玩到一半顯示卡被收回（webglcontextlost）也算一次：下次進來再省一級
export const noteCrash = () => { if (_dead) return; _dead = true; try { const [n0, t0] = (localStorage.getItem(CRASH) || '0,0').split(',').map(Number); const n = Math.min(2, (Date.now() - t0 < 24 * 3600e3 ? n0 | 0 : 0) + 1); localStorage.setItem(CRASH, n + ',' + Date.now()); localStorage.removeItem(BEAT) } catch {} }
