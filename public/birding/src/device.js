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
