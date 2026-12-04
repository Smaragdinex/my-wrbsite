// 2026-12-03 Lighthouse（使用者的報告：桌機效能 45、標題字要 11 秒才出現）：遊戲程式（main.js 跟它 import 的約 90 個檔）一載入，
//   layout.js 等就先把整座公園的地形算完（主執行緒卡 10 秒以上），標題畫面要等它們跑完才畫得出來。
//   → 標題畫面搬到這個小檔（只用到 i18n、操作說明圖），先畫出來；按「開始遊戲」才 import main.js（那時才開始算地形，在讀取畫面底下）。
//   標題畫面停留時，importmap 裡的程式檔先在背景下載（fetch 進 HTTP 快取，不執行），按下去後就不用再等下載。
import { controlsSvg } from './controls-help.js'
import { t as tr, LANG, LANGS, setLang } from '../i18n.js'
const loadingEl = document.getElementById('loading')
// 2026-12-04 layout.js 算地形時（約 9 秒）回報進度：讀取條顯示「整理地形… N%」（main.js 一開始跑就交給 setLoad）
window.__terrainLd = (f) => {
  const p = Math.round(f * 100), num = document.getElementById('ld-num'), msg = document.getElementById('ld-msg'), fill = loadingEl?.querySelector('.ld-fill'), bird = loadingEl?.querySelector('.ld-bird')
  if (num) num.textContent = p; if (fill) fill.style.width = p + '%'; if (bird) bird.style.left = p + '%'; if (msg) msg.textContent = tr('整理地形…')
}
const MAIN = new URL('./main.js' + new URL(import.meta.url).search, import.meta.url).href
let prefetched = false
function prefetch() {
  if (prefetched) return; prefetched = true
  let map = {}; try { map = JSON.parse(document.querySelector('script[type=importmap]').textContent).imports || {} } catch {}
  const urls = [MAIN, ...Object.values(map).filter((u) => /\.m?js(\?|$)/.test(u))]
  let i = 0; const next = () => { const u = urls[i++]; if (!u) return; fetch(new URL(u, location.href), { priority: 'low' }).catch(() => {}).finally(next) }
  for (let k = 0; k < 4; k++) next()   // 同時 4 條，不跟標題畫面搶頻寬
  loadList()
}
// 2026-12-04 使用者：「網頁進入一開始很久」→ 量到按開始後：先算地形約 9 秒（主執行緒卡住）、算完才開始下載模型（約 60～80 MB）。
//   按下去的那一刻就讓一條背景執行緒（Worker，不受主執行緒卡住影響）照 preload-list.json 把模型、貼圖抓進 HTTP 快取，
//   等主程式真的要用時多半已經在快取裡。表由 tools/record/preload-list.cjs 產生；表舊了只是多抓或少抓，不會壞。
let preList = null
function loadList() { if (preList) return; preList = fetch(new URL('./preload-list.json' + new URL(import.meta.url).search, import.meta.url), { priority: 'low' }).then((r) => r.ok ? r.json() : []).catch(() => []) }
async function warmAssets() {
  try {
    loadList()
    const v = new URL(import.meta.url).searchParams.get('v') ?? '', base = new URL('../../', import.meta.url)
    const urls = (await preList).map((s) => new URL(s.replace('{v}', v), base).href)
    if (!urls.length) return
    const code = 'onmessage=async(e)=>{const u=e.data;let i=0;const go=async()=>{while(i<u.length){const x=u[i++];try{const r=await fetch(x);await r.arrayBuffer()}catch(_){}}};await Promise.all([0,1,2,3,4,5].map(go));close()}'
    const w = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
    w.postMessage(urls)
  } catch {}
}
const VER_Q = new URL(import.meta.url).searchParams.get('v') ?? ''   // 主頁背景影片（紅鶴會動、有倒影；10 秒循環，1.8 MB）的快取版本
{ const qs0 = new URLSearchParams(location.search), pre = document.getElementById('pre')
  if (pre && !qs0.has('rec') && !qs0.has('tier')) {
    let saved = null; try { saved = localStorage.getItem('birdpark.tier') } catch {}
    let pick = saved === 'full' || saved === 'mid' || saved === 'lite' ? saved : 'auto'
    const O = [['auto', tr('自動'), tr('照這台電腦的規格決定，不確定就選這個。')], ['full', tr('完整'), tr('貼圖原尺寸、所有鳥都載入。最漂亮，需要較好的電腦，載入最久。')], ['mid', tr('均衡'), tr('貼圖減半、只載入 170 公尺內的鳥。')], ['lite', tr('輕量'), tr('貼圖再減半、只載入 110 公尺內的鳥。電腦跑不動或打不開時選這個。')]]
    const X = `<button class="x" aria-label="${tr('關閉')}" title="${tr('關閉')}"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>`
    const bird = (cls) => `<svg class="tb ${cls}" viewBox="0 0 60 24" aria-hidden="true"><path class="w" d="M30 13 Q20 2 4 6 Q16 8 24 15 Z"/><path class="w w2" d="M30 13 Q40 2 56 6 Q44 8 36 15 Z"/><path d="M22 14 Q30 10 40 14 Q32 18 22 14 Z"/></svg>`
    const hill = (cls, d) => `<svg class="hill ${cls}" viewBox="0 0 1200 300" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`
    pre.innerHTML = `<div class="sky" aria-hidden="true"><i class="sun"></i><i class="cl c1"></i><i class="cl c2"></i><i class="cl c3"></i>
        ${hill('h1', 'M0 300 L0 170 Q150 90 300 150 Q420 60 560 130 Q700 40 860 120 Q1000 70 1200 150 L1200 300 Z')}${hill('h2', 'M0 300 L0 210 Q120 150 260 200 Q400 120 540 190 Q700 140 820 200 Q1000 130 1200 210 L1200 300 Z')}${hill('h3', 'M0 300 L0 250 Q200 200 380 245 Q560 190 760 240 Q960 200 1200 250 L1200 300 Z')}</div>
      <div class="menu" id="preMenu"><div class="brand"><h1>${tr('鳥類生態園')}</h1><p>${tr('帶著相機走進公園，找鳥、拍照。')}</p></div>
        <nav><button class="go">${tr('開始遊戲')}</button><button class="ghost" data-open="set">${tr('設定')}</button><button class="ghost" data-open="help">${tr('操作說明')}</button></nav></div>
      <div class="panel menu-sheet" id="preSet" hidden><div class="sheet-head">${X}<h2>${tr('設定')}</h2></div>
        <b class="lbl">${tr('載入等級')}</b><div class="opts"></div>
        <b class="lbl">LANGUAGE</b><div class="lg">${LANGS.map((l) => `<button data-lang="${l.id}" class="${l.id === LANG ? 'on' : ''}">${l.label}</button>`).join('')}</div>
        <small>${tr('解析度、陰影、音量這些，進遊戲後按 Esc 在「設定」裡調。')}</small></div>
      <div class="panel menu-sheet" id="preHelp" hidden><div class="sheet-head">${X}<h2>${tr('操作說明')}</h2></div><div class="ctl">${controlsSvg()}</div></div>`
    const menu = pre.querySelector('#preMenu'), setEl = pre.querySelector('#preSet'), hlpEl = pre.querySelector('#preHelp'), opts = setEl.querySelector('.opts')
    const drawOpts = () => { opts.innerHTML = O.map(([k, n, h]) => `<button data-tier="${k}" class="${k === pick ? 'on' : ''}" aria-pressed="${k === pick}"><strong>${n}</strong><span>${h}</span></button>`).join('') }
    const show = (el) => { menu.hidden = !!el; setEl.hidden = el !== setEl; hlpEl.hidden = el !== hlpEl }
    const savePick = () => { try { if (pick === 'auto') localStorage.removeItem('birdpark.tier'); else localStorage.setItem('birdpark.tier', pick) } catch {} }
    drawOpts(); pre.hidden = false; loadingEl.hidden = true
    setTimeout(prefetch, 1500)   // 標題畫面先在背景下載遊戲程式（只下載、不執行）
    // 即時 3D 的背景（title3d.js）：載好就蓋在影片上面；載不起來（沒有 WebGL、模型抓不到）就照舊播影片
    let t3 = null, gone = false
    // 2026-12-01 使用者：首頁改用靜態圖（game.css 的 title-bg.webp），不再載入 3D 背景（title3d.js 留著不刪）
    if (qs0.has('title3d')) import('./title3d.js').then((m) => m.startTitle3D(pre.querySelector('.sky'), { ver: VER_Q })).then((h) => { if (gone) h.stop(); else { t3 = h; pre.querySelector('.sky').classList.add('live') } }).catch((e) => console.warn('[title3d]', e))
    const onKey = (e) => { if (e.key === 'Escape') show(null) }; addEventListener('keydown', onKey)
    await new Promise((res) => pre.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return
      if (b.dataset.tier) { pick = b.dataset.tier; savePick(); drawOpts() }
      else if (b.dataset.lang) { if (b.dataset.lang !== LANG) setLang(b.dataset.lang) }
      else if (b.dataset.open) show(b.dataset.open === 'set' ? setEl : hlpEl)
      else if (b.classList.contains('x')) show(null)
      else if (b.classList.contains('go')) res()
    }))
    removeEventListener('keydown', onKey); savePick()
    gone = true; try { t3?.stop() } catch {}
    pre.hidden = true; pre.innerHTML = ''; loadingEl.hidden = false; window.__fromTitle = true
    await warmAssets()
    await new Promise((r) => setTimeout(r, 30))   // 讓讀取畫面先畫出來、Worker 先發出請求，再開始算地形
  }
}
await import(MAIN)
