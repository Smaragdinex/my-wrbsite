// 遊戲入口：同一個園區（world.js），第一人稱走動、拿相機拍鳥、拿照片去相機行換錢、買鏡頭
import * as THREE from 'three'
import { buildWorld, PHONE, TABLET, LOWMEM } from '../world.js'
import { pinLights } from '../lightpin.js'
import { twoPass, twoPassToggle } from '../twopass.js'
import { unifyVariants, variantsToggle } from '../matvariants.js'
import { createSettings } from './settings.js'
import { createAmbience } from './ambience.js'
import { createPlayer } from '../player.js'
import { createHud } from './hud.js'
import { createCamera, BODIES, LENSES } from './camera.js'
import { createPlayback } from './playback.js'
import { createTouch } from './touch.js'
import { createGuide, guideAniso } from './guide.js'
import { createShop } from './shop.js'
import { createAppraisal } from './appraise.js'
import { createCommissions } from './commissions.js'
import { createProductView } from './product.js'
import { buildStore, preloadStore } from './store.js'
import { loadState, saveState, putPhoto, deletePhoto, allPhotos } from './save.js'
import { judgePhoto, loadLLM, useCloudLLM, llm, rawGen, RARITY } from './judge.js'
import { createFlight, flyModels } from './flight.js'
import { createPresence } from './presence.js'
import { createPhone } from './phone.js'
import { createMapView, MAP } from './mapview.js'
import { createNav } from './nav.js'
import { priceFor } from './scoring.js'
import { createViewmodel } from './viewmodel.js'
import { createUiFx } from './ui-fx.js'
import { controlsSvg, TOUCH_UI } from './controls-help.js'
import { MENU_VIEW, terrainHeight, supportAt, ALP_TRAIL, ALP_SPURS, ALP_WALKS, inStoreXZ, demoClosed } from '../layout.js'
import { t as tr, LANG, LANGS, setLang, birdName } from '../i18n.js'
import { summitRests } from '../summit.js'
import { createShopProxy } from './shopproxy.js'

// 頁面上寫死的字（data-i18n）換成這個語言；標題列
for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = tr(el.textContent.trim())
for (const el of document.querySelectorAll('[data-i18n-aria]')) { el.setAttribute('aria-label', tr(el.dataset.i18nAria)); el.title = tr(el.dataset.i18nAria) }
document.title = tr('鳥類生態園：攝影')
// 首頁的語言按鈕：換語言就重新載入（貼圖上的字都是一開始畫的）
{
  const box = document.getElementById('langs')
  box.innerHTML = '<div class="globe">LANGUAGE</div>' + LANGS.map((l) => `<button data-lang="${l.id}" class="${l.id === LANG ? 'on' : ''}">${l.label}</button>`).join('')
  box.onclick = (e) => { const b = e.target.closest('[data-lang]'); if (b && b.dataset.lang !== LANG) setLang(b.dataset.lang) }
}

const loadingEl = document.getElementById('loading')
window.__bootLd?.()   // 交回：開頭下載程式的進度（game.html 裡的小段程式）
// 載入畫面：下載 0～70%、蓋溫室 70～80%、預熱著色器 80～100%（鳥沿著進度線飛過去）
const ldNum = document.getElementById('ld-num'), ldMsg = document.getElementById('ld-msg')
const ldFill = loadingEl.querySelector('.ld-fill'), ldBird = loadingEl.querySelector('.ld-bird')
let ldShown = 0
function setLoad(f, msg) {
  f = Math.max(ldShown, Math.min(1, f)); ldShown = f   // 只往前走
  const p = Math.round(f * 100)
  ldNum.textContent = p; ldFill.style.width = p + '%'; ldBird.style.left = p + '%'
  if (msg) ldMsg.textContent = msg
}
// 2026-11-12 標題畫面（使用者：「要跟其他遊戲一樣，一進入有額外的動畫主畫面，那裡可以設定、看控制、play」）：
// 網頁一打開先是這個畫面——純 CSS／SVG 的動畫背景（天空、飄的雲、三層山、飛過去的鳥），什麼模型都還沒下載。
// 「開始遊戲」才開始載入，載完直接進公園；「設定」＝載入等級（要載多細的貼圖和多少鳥，載入前才能決定）和語言，其他畫質在遊戲裡的設定調；「操作說明」＝按鍵圖。
// 錄影、自動測試（網址有 rec 或 tier）不顯示
const fromTitle = !!window.__fromTitle   // 標題畫面在 boot.js（2026-12-03）
if (fromTitle) preloadStore()   // 以前在標題畫面就先抓相機店；標題搬走後改在這裡（跟公園一起下載）
const world = await buildWorld(document.getElementById('scene'), {
  onProgress: (f, stage) => stage === 'build' ? setLoad(0.7 + 0.1 * f, tr('蓋公園、種樹…')) : setLoad(f * 0.7, tr('下載植物和鳥…')),
  extraModels: flyModels(),
  stream: !new URLSearchParams(location.search).has('nostream'),   // 2026-11-11 鳥的模型串流載入（?nostream 照舊全部載完再進場，測試比對用）
  night: true,
})
const { renderer, scene, camera } = world
// 附屬館（高山館、海岸館）的館內也在載入畫面時蓋好：走過去才蓋會卡一下
setLoad(0.8, tr('公園快好了…'))
await new Promise((r) => setTimeout(r, 30))
await world.halls.prebuild()

const player = createPlayer(camera, renderer.domElement)
scene.add(camera)   // 第一人稱的手和相機掛在鏡頭底下，鏡頭要在場景裡才會畫出來
const vm = await createViewmodel(camera)
let vmFillK = 0
// 鳥怕人：靠太近會飛走／跑掉／游開，玩家走開後再回來
const flight = createFlight(world, player)
world.shotOf = flight.shotOf
const hud = createHud(document.getElementById('hud'))
{ let t0 = -1e9; globalThis.__demoEdge = () => { const t = performance.now(); if (t - t0 > 5000) { t0 = t; hud.toast(tr('前面是完整版的區域，Demo 先開放到這裡'), 3.2) } } }   // 2026-12-14 網頁 Demo 的邊界（layout.js demoClosed）

// 存檔：錢、裝備；照片從 IndexedDB 讀回來
const state = loadState()
const photos = await allPhotos()
// 舊存檔：以前 0 分的照片還有底價，改成「沒拍到鳥、0 元」
for (const p of photos) if (!p.sold && p.score <= 0 && (p.subject || p.price)) { p.subject = null; p.price = 0; p.notes = [tr('沒拍到鳥（太小、太糊或看不清楚）')]; putPhoto(p) }
// 收購價改成分數分級（60 分以下不收）：沒賣掉的舊照片照新規則重算估價
for (const p of photos) if (!p.sold && p.subject) { const np = priceFor(p.subject.id, p.score); if (np !== p.price) { p.price = np; putPhoto(p) } }
const idsOf = (p) => p.subject ? p.ids ?? [p.subject.id] : []   // 2026-12-17 一張照片裡的每一種鳥都收進圖鑑（舊照片只有主角）
// 圖鑑記錄：拍到過的鳥種（舊存檔從相簿補）
state.seen = [...new Set([...(state.seen ?? []), ...photos.flatMap((p) => idsOf(p))])]
// 圖鑑讀過的頁：拍到新鳥種＝未讀，翻到那一頁才算讀過（舊存檔沒有這欄：已經記錄的都當讀過，不會一打開滿滿的 NEW）
state.read ??= [...state.seen]
const unreadN = () => state.seen.filter((id) => !state.read.includes(id)).length
const save = () => { saveState(state); hud.setMoney(state.money) }
hud.setMoney(state.money); hud.setGuideNew(unreadN())
// 老闆委託：主線＋每日 3 個（commissions.js）；右上角時鐘下面一直顯示目前的主線委託
const comm = createCommissions(state, { onChange: (why) => { save(); showQuest(); if (why === 'day') hud.toast(tr('老闆有新的每日委託')) } })
const showQuest = () => hud.setQuest(comm.main ? tr('委託：{c}', { c: comm.condText(comm.main) }) : '')
showQuest(); saveState(state)   // 第一次產生的每日委託要存起來，不然每次重新整理都換一批
const gear = { body: () => BODIES.find((b) => b.id === state.bodyId), lens: () => LENSES.find((l) => l.id === state.lensId) }

const cam = createCamera({ world, camera, controls: player.controls, hud, gear, getSound: () => settings.state.sound, onShot: (p) => {
  // 委託要看拍的時段、有沒有在下雨
  p.hour = hour; p.rain = world.weather.rain; p.weather = world.weather.name
  photos.push(p); putPhoto(p)
  // 圖鑑：拍到過就算記錄（照片賣掉、刪掉也還在）；新的鳥種先記成未讀，右上角亮「圖鑑 N 筆新紀錄」
  mapView.found(idsOf(p))   // 拍到了：地圖上的圈收掉
  const fresh = idsOf(p).filter((id) => !state.seen.includes(id)), isNew = fresh.length > 0
  if (isNew) { state.seen.push(...fresh); save(); hud.setGuideNew(unreadN()) }
  // 拍的當下不顯示分數、評語、價錢（使用者要求）：要到相簿或相機行老闆那裡才知道拍得怎樣——新鳥種只說「圖鑑多了一筆」
  const hit = comm.matchFor(p)
  // 2026-12-18 使用者：拍到鳥的提示要明顯、要有聲音、要寫「你發現了某某鳥」；原本的白字和「已存入相簿」拿掉（沒拍到鳥就不出字）
  if (p.subject) {
    const nameOf = (id) => id === p.subject.id ? birdName(id, p.subject.name) : birdName(id, world.birds.find((b) => b.def.id === id)?.def.name ?? id)
    const quest = hit ? tr('這張符合老闆的委託！拿去相機行') : ''
    if (isNew) hud.found(fresh.length > 1 ? tr('圖鑑新發現 {n} 種', { n: fresh.length }) : nameOf(fresh[0]), quest, true, 5)   // 12-18 使用者：一次列三種鳥名排版很怪 → 兩種以上只寫「圖鑑新發現」
    else hud.found(nameOf(p.subject.id), quest, false, hit ? 4 : 3)
    setTimeout(() => uiFx?.play(isNew ? 'found-new' : 'found'), 280)   // 快門聲之後才響
  }
  else if (p.tooFar) hud.found(tr('距離太遠，再靠近一點'), '', false, 3)   // 12-18 鳥在照片裡只有螞蟻大：不收，告訴玩家太遠
} })

// 面板（相簿、相機行）開著的時候放開滑鼠；關掉再鎖回去
const relock = () => player.controls.lock()
// Tab：相機背面螢幕的回放（playback.js，2026-11-08 取代網頁式的相簿）
const album = createPlayback({ photos, onDelete: (p) => { const i = photos.indexOf(p); if (i >= 0) photos.splice(i, 1); deletePhoto(p.time) }, onClose: relock, getBody: () => state.bodyId, getDim: () => 1 - 0.5 * torchK })
const store = await buildStore(scene, state, world.plantLib, { getSound: () => settings.state.sound })   // 自動門音效跟著設定的「音效」開關（只在玩的時候才會叫到，那時 settings 已經建好）   // 相機行：溫室門口外面那棟店，遊戲從店裡開始
// 12-14 相機行 FPS：人在店裡時，窗外的公園換成全景貼圖（shopproxy.js）；world.render 包一層，量測工具直接叫 world.render 也算
const shopProxy = createShopProxy(renderer, scene, store.group, { sync: world.lodSync, size: PHONE || TABLET ? 512 : 768 })   // 平板顯示記憶體少：全景 512（768 的一半不到）
{ const r0 = world.render; world.render = (c) => { shopProxy.begin(c ?? camera); try { r0(c) } finally { shopProxy.end() } }; world.shopProxy = shopProxy }
const shop = createShop({ state, photos, comm, judge: judgePhoto, say: (t, s) => store.keeper.say?.(t, s),
  onClose: () => { appraisal.frame(false); relock() }, onView: (it, all) => { appraisal.frame(false); product.open(it, all) }, onAppraise: (list) => { appraisal.frame(false); appraisal.start(list) } })   // 2026-11-16 面板開著時鏡頭看老闆（appraisal.frame）
// 2026-11-14 賣照片：定格看老闆一張一張看（appraise.js）；中途可以離開，看完自動入帳
const appraisal = createAppraisal({ keeper: store.keeper, camera, sellOne: shop.sellOne, onChange: (p) => { save(); store.refresh(); if (p) putPhoto(p) },
  onWatch: (on) => { if (on) player.controls.unlock(); else { flight.snap(); vm.snap(); relock() } }, toast: (s) => hud.toast(s) })
// Esc 闔上：瀏覽器不讓 Esc 重新鎖滑鼠，就回到首頁選單（跟平常按 Esc 一樣）
let uiFx = null   // 下面 createUiFx 才建；圖鑑的按鈕、翻頁音效用它
guideAniso(renderer)
const guide = createGuide({ renderer, sfx: (k) => uiFx?.play(k), onClose: (why) => why === 'esc' ? player.controls.dispatchEvent({ type: 'unlock' }) : relock(), getRecords: () => {
  // 每種鳥：拍過幾張、最高幾分（沒有照片但記錄過的也算記錄）
  const r = {}
  for (const id of state.seen) r[id] = { n: 0, best: 0 }
  for (const p of photos) for (const id of idsOf(p)) { const o = r[id] ??= { n: 0, best: 0 }; o.n++; if (id === p.subject.id) o.best = Math.max(o.best, p.score) }
  for (const id in r) r[id].unread = !state.read.includes(id)
  return r
}, onRead: (id) => { if (!state.read.includes(id)) { state.read.push(id); save(); hud.setGuideNew(unreadN()) } } })
const product = createProductView({ state, getModel: (id) => store.gearModel[id], onChange: () => { save(); store.refresh(); shop.render() }, onClose: () => { if (!shop.isOpen) relock() } })   // 從櫃台的器材清單打開的：關掉回到清單
// 2026-12-03 M：全園地圖（mapview.js）；Esc 關掉跟圖鑑一樣回到選單
// 2026-12-18 Irene 在地圖上圈好了 → 畫面下方提示「M 打開地圖」，一直到打開地圖、拍到那種鳥、或 40 秒後才收掉；觸控可以直接點
const mapTip = document.createElement('button'); mapTip.type = 'button'; mapTip.id = 'maptip'; mapTip.hidden = true; document.body.append(mapTip)
let mapTipT = 0
mapTip.onclick = () => { if (!otherPanel()) openPanel(mapView) }   // 打字框開著也可以點
for (const ev of ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'mousedown', 'mouseup']) mapTip.addEventListener(ev, (e) => e.stopPropagation(), { passive: true })
const mapView = createMapView({ camera, onMarks: (m) => {
  mapTip.hidden = !m; mapTipT = m ? 40 : 0; if (!m) return
  mapTip.innerHTML = (TOUCH_UI ? '' : '<kbd>M</kbd>') + '<span></span>'; mapTip.lastChild.textContent = tr(TOUCH_UI ? '點這裡看地圖：{b}的大概位置圈好了' : '打開地圖：{b}的大概位置圈好了', { b: m.name })
}, onClose: (why) => why === 'esc' ? player.controls.dispatchEvent({ type: 'unlock' }) : relock(),
  onNav: (d) => { nav.start(d); mapView.close('m') }, getRoute: () => nav.route, getDest: () => nav.active ? nav.dest : null })
// 2026-12-18 手機導航（nav.js）：A* 沿步道找最短路，畫在手機上；目的地＝Irene 圈的鳥、相機行、各分區
const nav = createNav({ camera, tr, lang: LANG, busy: () => { const p = window.__phoneObj; return !!p?.calling && (!p.mini || p.busy) }, toast: (s) => hud.toast(s, 4), onChange: (why) => { if (why === 'start' && !window.__phoneObj?.on) hud.toast(tr(TOUCH_UI ? '開始導航：{p}（點手機看路線）' : '開始導航：{p}（按 P 拿起手機看路線）', { p: nav.dest.name }), 4) } }); window.__nav = nav
const panelOpen = () => !!window.__phoneObj?.cursor || otherPanel()
const otherPanel = () => mapView.isOpen || album.isOpen || shop.isOpen || product.isOpen || cam.panelOpen || guide.isOpen || appraisal.watching
const openPanel = (pnl) => { pnl.open(); player.controls.unlock() }

// 2026-11-13 回報問題用：按 ` 在左上角顯示目前位置／面向／時間（截圖給我們就知道在哪裡、往哪看），再按一次關掉
const posEl = Object.assign(document.createElement('div'), { hidden: true })
posEl.style.cssText = 'position:fixed;left:10px;top:10px;z-index:50;font:600 13px ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.6);padding:6px 9px;border-radius:6px;pointer-events:none;white-space:pre'
document.body.appendChild(posEl)
setInterval(() => {
  if (posEl.hidden) return
  const p = camera.getWorldPosition(new THREE.Vector3()), d = camera.getWorldDirection(new THREE.Vector3())
  posEl.textContent = `x ${p.x.toFixed(1)}  y ${p.y.toFixed(1)}  z ${p.z.toFixed(1)}\nlook ${d.x.toFixed(2)} ${d.y.toFixed(2)} ${d.z.toFixed(2)}  fov ${camera.fov.toFixed(0)}\n${tr('時間')} ${hour.toFixed(2)}`
}, 200)
addEventListener('keydown', (e) => {
  if (e.code === 'Backquote') { posEl.hidden = !posEl.hidden; return }
  if (mapView.key(e)) return   // 地圖開著：M、Esc 關掉，其他鍵不給遊戲
  if (!guide.isOpen && !album.isOpen && !shop.isOpen && !product.isOpen && window.__phoneObj?.key(e)) return
  if (guide.isOpen) { if (e.code === 'KeyE') guide.close(); if (e.code === 'Tab') e.preventDefault(); return }   // 圖鑑開著：翻頁、Esc 在 guide.js 處理
  if (e.code === 'KeyM' && (player.controls.isLocked || phone.on) && !panelOpen()) { openPanel(mapView); return }   /* 放開滑鼠時相機自己會放下（camera.js） */   // 2026-12-03 M：打開地圖
  if (album.key(e)) return   // 回放開著：方向鍵、Q/E、刪除…都給它（Tab、Esc 關掉）
  if (e.code === 'Tab') { e.preventDefault(); if (album.isOpen) album.close(); else if (!shop.isOpen && !product.isOpen) openPanel(album) }
  // E：舉著相機 → 相機設定；靠近相機行 → 進店；靠近長椅 → 休息
  if (e.code === 'KeyE' && cam.panelOpen) { cam.closePanel(); return }
  if (e.code === 'KeyE' && cam.state.raised && player.controls.isLocked) { cam.openPanel(); return }
  if (e.code === 'KeyE') {
    if (product.isOpen) return product.close()
    if (shop.isOpen) return shop.close()
    const f = !album.isOpen && player.controls.isLocked ? store.focus(camera) : null
    if (f?.type === 'item') { product.open(f.item, store.items); player.controls.unlock() }      // 逛店：看著展示台 → 器材介紹頁（左邊介紹＋購買，右邊 3D 轉著看）
    else if (f?.type === 'counter' && appraisal.running) appraisal.rewatch()   // 老闆還在看上一批：回來繼續看他看
    else if (f?.type === 'counter') store.checkout(() => { appraisal.frame(true); shop.open('menu'); player.controls.unlock() })   // 2026-11-14：先問要買器材還是賣照片   // 櫃台：老闆不在櫃台就先走回來，到了才開買賣畫面
    else if (!panelOpen() && player.controls.isLocked && nearBench()) rest()
    else if (!panelOpen() && player.controls.isLocked) { guide.open(); player.controls.unlock() }   // 附近沒有可以按 E 的東西：打開鳥類圖鑑
  }
  // 2026-12-15 使用者「移除手電筒按鈕、按鍵也是（電腦跟 iPad 都移除），讓開手電筒是自動的：夜晚就打開、早上就關閉」→ F 鍵拿掉，開關在 tick 裡照時間（見 torchK）
  if (e.code === 'KeyQ' && player.controls.isLocked) {
    // 換下一支有的鏡頭
    const mine = LENSES.filter((l) => state.owned.includes(l.id))
    state.lensId = mine[(mine.findIndex((l) => l.id === state.lensId) + 1) % mine.length].id
    save(); hud.toast(tr('換上 {name}', { name: gear.lens().name }))
  }
})
// 手電筒：掛在鏡頭上的聚光燈（照向準星），暖白色、邊緣柔、照 35 公尺；不投影子（效能）
// 2026-11-10 使用者：從左邊出來（以前在右下，光被手上的相機擋住）、不要那麼亮、柔和 → 亮度 90→32、邊緣全柔（penumbra 0.95）、角度放寬、偏暖
let guideHi = false, guideBg = null, albKey = ''
const GUIDE_FREEZE = !/[?&]guidebg=0/.test(location.search)
// 2026-12-22 使用者：太暗、晚上看不到遠處 → 照 150 公尺、光圈加寬，衰減放慢（1.5→0.6：遠處亮、近處不死白）
const torch = new THREE.SpotLight(0xffe6c4, 32, 150, 0.7, 0.95, 0.6)
torch.position.set(-0.32, -0.08, -0.3); torch.target.position.set(0.4, -0.7, -10)
// 2026-11-10 使用者：第一次按手電筒都會卡 → 以前開關是 visible，燈的數量一變，所有材質的 shader 都要重新編譯（卡 1～2 秒）。
// 改成燈一直在場景裡、關的時候亮度 0（shader 一開始就編好含這盞燈的版本）
const TORCH_I = torch.intensity
camera.add(torch, torch.target); torch.on = false; torch.intensity = 0
// 2026-12-15 自動手電筒：天黑慢慢亮（18→19 點）、天亮慢慢暗（5→6 點），跟店裡補光同一條日夜曲線；
// 店裡燈光充足、首頁／暫停的遠景鏡頭不是玩家拿著的視角 → 這兩種情況不亮（半秒淡入淡出，不會啪一下切換）
let torchK = 0
// 日夜：一天 24 分鐘（遊戲裡 1 小時 = 現實 1 分鐘）；網址 ?t=19.5 可以直接從某個時間開始
const DAY_SEC = 24 * 60
const qs = new URLSearchParams(location.search)
let hour = qs.has('t') ? +qs.get('t') : 9
// 天氣：遊戲裡自己隨機變（晴／多雲／下雨／雷雨）；?weather=rain 之類可以固定一開始的天氣
world.weather.set('sunny', true)   // 2026-11-12 進場先是大太陽（之後照機率自動換）
world.weather.auto(true)
if (qs.has('weather')) world.weather.set(qs.get('weather'), true)
world.weather.onThunder((delay, strength) => amb.thunder?.(delay, strength))
let wasRaining = false
world.time.setTime(hour)
// 長椅：坐下休息，跳到下一個時段（清晨 6、早上 9、黃昏 17、夜晚 19:30）
const PERIODS = [6, 9, 17, 19.5]
const nearBench = () => world.time.benches.find((b) => Math.hypot(camera.position.x - b.p.x, camera.position.z - b.p.z) < 1.6)
  ?? summitRests.find((b) => Math.hypot(camera.position.x - b.p.x, camera.position.z - b.p.z) < b.r && Math.abs(camera.position.y - b.p.y) < 2.5)   // 小木屋的床
function rest() {
  const next = PERIODS.find((p) => p > hour + 0.05) ?? PERIODS[0] + 24
  hud.fadeThrough(() => { hour = next % 24; world.time.setTime(hour); hud.toast(tr('休息到{when}', { when: tr(hour < 7 ? '清晨' : hour < 12 ? '早上' : hour < 18 ? '黃昏' : '夜晚') })) })
}
vm.setScreenTexture(cam.lcdTex)

// 首頁背景：鏡頭搬到溫室裡一個固定的位置（看中央的山和瀑布）；開始遊戲再放回玩家身上（玩家本來在店裡）
const saved = { p: new THREE.Vector3(), q: new THREE.Quaternion() }
let menuCam = false
function setMenuCam(on) {
  if (on === menuCam) return
  menuCam = on
  if (on) {
    saved.p.copy(camera.position); saved.q.copy(camera.quaternion)
    camera.position.set(MENU_VIEW.x, terrainHeight(MENU_VIEW.x, MENU_VIEW.z) + MENU_VIEW.y, MENU_VIEW.z)
    camera.lookAt(MENU_VIEW.lx, MENU_VIEW.ly, MENU_VIEW.lz)
  } else { camera.position.copy(saved.p); camera.quaternion.copy(saved.q) }
  camera.updateMatrixWorld(); flight.snap(); vm.snap()   // 鏡頭瞬間搬家不算移動／轉頭
}
setMenuCam(true)

// 2026-11-20 點光源數量固定（數量一變全部材質重編，走進非洲卡 1.5 秒）：見 lightpin.js
window.__pinnedLights = pinLights(scene)
window.__twoPass = twoPass(scene); window.__twoPassToggle = twoPassToggle   // 2026-11-20 透明雙面材質拆成背面＋正面兩個物件（省每格兩次 needsUpdate），見 twopass.js
window.__whiteColor = unifyVariants(scene); window.__variantsToggle = (on) => variantsToggle(scene, on)   // 2026-11-20 共用材質的 InstancedMesh 都給 instanceColor（白），不用每個換 shader，見 matvariants.js
// 預熱：先畫一張，著色器編譯完再拿掉載入畫面
world.capTextures?.()   // 2026-12-15 iPad 卡 84%：以前縮貼圖只靠 2.5/8/20/45 秒的計時器，預熱時還有 83 張原尺寸（多 667 MB）一起送進顯示卡 → 預熱前先縮
world.tick(0, 0.016)
await renderer.compileAsync(scene, camera)
// 再到店裡、店門口、回頭看店、水池邊各預熱一次：每個地方的霧、燈、看得到的東西不一樣，著色器版本也不同；
// 水面倒影（畫到貼圖）、影子、手和相機也各有自己的版本。沒先編好的話，第一次走過去會整個卡住 0.5～1 秒
const home = { p: camera.position.clone(), q: camera.quaternion.clone() }
const WARM = [[-77.4, 0, 90], [-74, 0, -90], [-55, 2, 90], [-15, -25, 60], [103, -5, -90], [167, 12, 100]]
// 2026-11-17 使用者「紅杉林、非洲區很卡」：量到第一次走進這些地方時卡 40～500 ms（第二次走同一條路完全不卡）＝陰影的著色器第一次編譯。
// 紅杉林、東邊林道、稀樹草原、三角洲、濕地木棧道也先預熱
WARM.push([200, -40, -60], [292, 60, 0], [330, 86, -60], [400, 125, -60], [447, 181, -120], [-6, -142, 180], [60, -100, 180])
// 2026-12-15 省記憶體模式（平板、手機）：Demo 進不去的區域不預熱——預熱會把那一帶的模型、貼圖全部送進顯示卡，iPad 的顯示記憶體就是這樣滿的
const warmSkip = (x, z) => LOWMEM && demoClosed(x, z)
world.gpuBudget?.progEpoch()   // 12-15 從這裡開始（預熱＋進場後）都沒畫到的著色器程式＝載入過程的殘留，讀取結束時收掉（gpubudget.js sweepPrograms）
for (const [wi, [x, z, yaw]] of WARM.entries()) {
  if (warmSkip(x, z)) continue
  setLoad(0.8 + 0.18 * wi / WARM.length, tr('準備畫面…')); world.capTextures?.()
  camera.position.set(x, supportAt(x, z, 99).y + 1.7, z); camera.rotation.set(0, yaw * Math.PI / 180, 0, 'YXZ'); camera.updateMatrixWorld()
  world.tick(0, 0.016); store.tick(0, 0.016, camera, { play: false, look: false })
  await renderer.compileAsync(scene, camera)
  world.water.reflect(renderer, scene, camera, world.quality.reflScale, 1)
  world.render(); vm.render(renderer, scene)
}
// 2026-11-17 第一次走進新區域會卡 40～500 ms（量到是主畫面那一格：那一帶的樹、草、石頭第一次畫＝模型、貼圖上傳到顯示卡），
// 同一條路第二次走完全不卡 → 載入時沿著所有步道每 35 m 往四個方向各畫一張，全部先上傳好
{
  const lines = [ALP_TRAIL, ...ALP_SPURS.map((q) => q.pts), ...(ALP_WALKS ?? []).map((w) => w.pts ?? w).filter((p) => Array.isArray(p) && Array.isArray(p[0]))]
  const pts = []
  for (const P of lines) { let acc = 1e9; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i], L = Math.hypot(bx - ax, bz - az); for (let u = 0; u < L; u += 2) { acc += 2; if (acc >= 35) { acc = 0; const t = u / L; pts.push([ax + (bx - ax) * t, az + (bz - az) * t, Math.atan2(-(bx - ax), -(bz - az))]) } } } }
  const t0 = performance.now()
  for (const [k, [x, z, yaw]] of pts.entries()) {
    if (k % 4 === 0) { setLoad(0.98, tr('準備畫面…')); await new Promise((r) => setTimeout(r, 0)) }
    if (warmSkip(x, z)) continue
    // 2026-12-18 iPad Air 5 讀到 81% 就「顯示記憶體不夠」：省記憶體模式只先上傳出生點 120 m 內的步道。遠的反正進場後會被預算卸掉（gpubudget），
    // 先全部送進顯示卡只是把讀取結束那一刻推到最高（量到進場 471 MB、其中當下用到的只有 224 MB）。?warmall=1 恢復全部
    if (LOWMEM && Math.hypot(x - home.p.x, z - home.p.z) > 120 && !/[?&]warmall=1/.test(location.search)) continue
    for (const dy of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      camera.position.set(x, supportAt(x, z, 99).y + 1.7, z); camera.rotation.set(0, yaw + dy, 0, 'YXZ'); camera.updateMatrixWorld()
      world.tick(0, 0.016); world.lodSync?.(camera); world.render()
    }
  }
  window.__warmTour = [pts.length, Math.round(performance.now() - t0)]; console.info('[warm] trail tour', ...window.__warmTour)
}
camera.position.copy(home.p); camera.quaternion.copy(home.q); camera.updateMatrixWorld()
world.tick(0, 0.016)
await cam.warm()
world.render()
if (LOWMEM) { world.gpuBudget?.sweepPrograms(1e9, scene); world.freeTexCPU?.(); world.freeTexCPU?.() }   // 12-15 iPad 記憶體：載入殘留的著色器、已上傳貼圖的網頁那一份，進場前先丟
setLoad(1, tr('好了！'))
await new Promise((r) => setTimeout(r, 250))
loadingEl.classList.add('done')
window.gtag?.('event', 'world_loaded', { load_sec: Math.round((performance.now()) / 1000), phone: !!PHONE })

// 老闆的 AI（本地 LLM）：背景下載，好了之前用寫好的評語
// 老闆的 AI（WebLLM）：桌機瀏覽器有 WebGPU 就在背景載入；手機、沒有 WebGPU、或網址加 ?ai=0 就用寫好的評語
// 2026-11-09 學校電腦開不起來：AI 老闆（本機小型語言模型，現在是 Gemma 2 2B）第一次要下載約 1.5 GB、再吃約 1.5 GB 顯示記憶體，加上遊戲本身約 1.4 GB。
// 記憶體不到 8 GB 的電腦（navigator.deviceMemory）不載，改用寫好的評語（價錢照樣算）；?ai=1 可以強制開
// 2026-12-15 使用者 iPad Air 5「一下就退出去……是因為進去下載 LLM 嗎」：是。iPad Safari 沒有 navigator.deviceMemory（上面當成 8 GB）、又不算 PHONE，
// iPadOS 26 的 Safari 有 WebGPU → 一進場就在背景下載 1.5 GB、再佔 1.5 GB 顯示記憶體，分頁直接被系統砍掉。
// 平板／手機（LOWMEM）一律不載，用寫好的評語；?ai=1 仍可強制開。之前下載到一半的模型檔也清掉（佔使用者的儲存空間）
const IPAD = /Macintosh|iPad|iPhone/.test(navigator.userAgent) && navigator.maxTouchPoints > 1   // 接鍵盤／觸控板的 iPad 不算觸控為主（TABLET 是 false），用這個補抓；真的 Mac 是 0
const BIG_PC = (navigator.deviceMemory ?? 8) >= 8 && !LOWMEM && !TABLET && !IPAD
const AI_Q = new URLSearchParams(location.search).get('ai')
// 2026-12-15 跑不動本地模型的（平板、手機、記憶體小、沒有 WebGPU 或載入失敗）改問線上的老闆（judge.js useCloudLLM → 官網 Worker）。
// 只在官網和本機開發時開（桌面版 App 不是這個網域，Worker 不收）；?ai=0 全關、?ai=1 強制本地、?ai=cloud 強制線上
const CLOUD_OK = AI_Q !== '0' && AI_Q !== '1' && /^(xarts\.games|localhost|127\.0\.0\.1)$/.test(location.hostname)
// 2026-12-15 使用者：「網頁版不管電腦還是 iPad 都不需要下載模型，只有 UE 包在裡面」→ 官網上電腦也改問線上的老闆，不再下載 1.5 GB 的本地模型；
// 以前下載過的模型檔順便清掉（佔使用者 1.5 GB 儲存空間）。本地模型只剩 ?ai=1 手動強制，和不在官網網域的桌面版 App（Worker 不收它的來源）
if (!PHONE && AI_Q !== '0' && AI_Q !== 'cloud' && !CLOUD_OK && (BIG_PC || AI_Q === '1')) loadLLM(() => hud.setStatus(llm.status === 'loading' ? tr('老闆的 AI 準備中… {p}%（第一次要下載約 1.5 GB）', { p: Math.round(llm.progress * 100) }) : '')).then(() => { if (llm.status === 'failed' && CLOUD_OK) useCloudLLM() })
else {
  if (CLOUD_OK) useCloudLLM()
  if ((CLOUD_OK || PHONE || TABLET || IPAD) && AI_Q !== '1' && globalThis.caches) caches.keys().then((ks) => { for (const k of ks) if (/^webllm\//.test(k)) caches.delete(k) }).catch(() => {})
}

// 首頁：開始遊戲／設定／操作說明。開始＝鎖定滑鼠（瀏覽器規定要使用者點擊才能鎖）；按 Esc 解鎖就回到這個選單（按鈕變「繼續」）
const settings = createSettings({ world, player })
const amb = createAmbience({ getMusic: () => settings.state.music, getAmb: () => settings.state.amb })   // 背景音樂＋溫室環境音（程式合成）
globalThis.__birdCall = (id, pos, gain) => amb.call(id, pos, camera, gain)
globalThis.__birdSong = (id) => amb.song(id)   // 2026-11-18 持續的鳴唱（小雲雀鳴唱飛行）   // 2026-11-17 鳥叫（birds.js 求偶時叫）
uiFx = createUiFx({ getSound: () => settings.state.sound })   // 滑鼠圓圈＋按鈕音效
const startEl = document.getElementById('start'), menuEl = document.getElementById('menu'), helpEl = document.getElementById('help')
// 主畫面的「載入等級」：自動（照這台電腦決定）／完整／均衡／輕量。選了存起來、重新載入後生效（貼圖縮小了沒辦法原地放大回來）
{ const box = document.getElementById('tier')
  if (box) {
    let saved = null; try { saved = localStorage.getItem('birdpark.tier') } catch {}
    const cur = saved === 'full' || saved === 'mid' || saved === 'lite' ? saved : 'auto', used = world.memStat?.tier ?? 'full'
    const NAME = { auto: tr('自動'), full: tr('完整'), mid: tr('均衡'), lite: tr('輕量') }
    const HINT = { full: tr('貼圖原尺寸、所有鳥都載入。最漂亮，需要較好的電腦，載入最久。'), mid: tr('貼圖減半、只載入 170 公尺內的鳥。'), lite: tr('貼圖再減半、只載入 110 公尺內的鳥。電腦跑不動或打不開時選這個。') }
    box.innerHTML = `<b>${tr('載入等級')}</b><div class="opts">${['auto', 'full', 'mid', 'lite'].map((k) => `<button data-tier="${k}" class="${k === cur ? 'on' : ''}">${NAME[k]}</button>`).join('')}</div><small>${cur === 'auto' ? tr('自動：這台電腦目前用「{n}」。', { n: NAME[used] }) + ' ' : ''}${HINT[used]}</small>`
    box.addEventListener('click', (e) => {
      const k = e.target?.dataset?.tier; if (!k || k === cur) return
      try { if (k === 'auto') localStorage.removeItem('birdpark.tier'); else localStorage.setItem('birdpark.tier', k) } catch {}
      location.reload()
    })
  }
}
startEl.append(settings.el)
helpEl.querySelector('.ctl').innerHTML = controlsSvg()   // 鍵盤滑鼠按鍵圖
const showSheet = (sheet) => { menuEl.hidden = !!sheet; for (const s of [helpEl, settings.el]) s.hidden = s !== sheet }
startEl.addEventListener('click', (e) => { if (e.target.closest('.back')) showSheet(null) })
document.getElementById('btnSettings').onclick = () => showSheet(settings.el)
document.getElementById('btnHelp').onclick = () => showSheet(helpEl)
startEl.hidden = false
document.body.classList.add('in-menu')   // 首頁選單上不顯示右上的錢、時間（HUD）
const goEl = document.getElementById('go')
// 2026-12-15 觸控操作（iPad、手機；?touch=1 在電腦上測）：搖桿走路、拖曳轉頭、畫面上的按鈕。假的「鎖滑鼠」在 touch.js 裡換掉 controls.lock／unlock
const tkey = (code) => dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }))
const closeTop = () => {   // 面板右上的關閉鈕：照各面板原本的關法（不走 Esc：Esc 是「回選單」）
  if (mapView.isOpen) return tkey('KeyM')
  if (album.isOpen) return tkey('Tab')
  if (guide.isOpen || cam.panelOpen || appraisal.watching || product.isOpen || shop.isOpen) return tkey('KeyE')
  if (window.__phoneObj?.on) return window.__phoneObj.hang()
}
let usable = false   // 旁邊有按 E 能用的東西（櫃台、器材、長椅）：觸控的 E 鈕只在這時候和舉著相機時出現
const touch = TOUCH_UI ? createTouch({ player, camera, cam, panelOpen, closeTop, ownClose: () => mapView.isOpen || guide.isOpen, isMenu: () => !startEl.hidden, phoneOn: () => window.__phoneObj?.on, openGuide: () => { guide.open(); player.controls.unlock() }, canUse: () => usable, tr }) : null
goEl.onclick = () => player.controls.lock()
// 2026-11-12 使用者：「不用 Enter park，載完直接進入」——從標題畫面按「開始遊戲」進來的，載完直接就在公園裡（不出選單、不用再按鈕）。
// 鎖滑鼠瀏覽器規定要玩家「剛剛點過」才給：載入通常超過幾秒，自動鎖多半會被拒絕 → 那就先進場，玩家第一次點畫面（或按任何鍵）時再鎖，下面有一行小字提示
if (fromTitle) {
  startEl.hidden = true; document.body.classList.remove('in-menu'); setMenuCam(false); goEl.textContent = tr('繼續')
  // 2026-12-15 使用者（iPad）：「移除不要有 click look around 那個」——iPad Safari 沒有鎖滑鼠，這行提示永遠不會消失 → 觸控裝置、不支援鎖滑鼠的瀏覽器都不顯示
  const canLock = !!touch || (!PHONE && !TABLET && typeof document.body.requestPointerLock === 'function')
  const tip = canLock && !touch ? document.createElement('div') : null; if (tip) { tip.id = 'clicktip'; tip.textContent = tr('點一下畫面開始操作'); document.body.append(tip) }
  const grab = () => { if (canLock && !player.controls.isLocked && !panelOpen() && startEl.hidden) player.controls.lock() }
  const done = () => { tip?.remove(); removeEventListener('pointerdown', grab); removeEventListener('keydown', grab) }
  addEventListener('pointerdown', grab); addEventListener('keydown', grab)
  player.controls.addEventListener('lock', done, { once: true })
  if (canLock) try { player.controls.lock() } catch {}
}
player.controls.addEventListener('lock', () => { setMenuCam(false); startEl.hidden = true; document.body.classList.remove('in-menu'); goEl.textContent = tr('繼續') })
player.controls.addEventListener('unlock', () => { if (!panelOpen()) { setMenuCam(true); showSheet(null); startEl.hidden = false; document.body.classList.add('in-menu') } })

const clock = new THREE.Clock()
// 錄影模式（?rec=1，宣傳影片用，tools/record/）：不自己跑迴圈，由錄影腳本呼叫 __game.step(dt) 一格一格推進（每格固定 1/30 秒、畫完截圖）
const REC = qs.has('rec')
let recT = 0
function frame() {
  requestAnimationFrame(frame)
  tick(Math.min(clock.getDelta(), 0.05), clock.elapsedTime)
}
// 鳥什麼時候在：每日排程＋活動時段＋飛來飛走（presence.js；PARK_PLAN.md）
const presence = createPresence({ world, camera, flight, hud, state, save, rec: REC })
let phoneWas = false
const phone = createPhone({ world, camera, hud, state, presence, comm, nav, MAP, places: () => mapView.places(), getHour: () => hour, player, onSpot: (o) => { mapView.mark(o)
  // 問 Irene 鳥在哪：圈好之後把那個圈當成導航目的地交回去（圈跟著鳥移、拍到就結束；現在不在的鳥不導航）。2026-12-18 不再直接開始導航：Irene 先問、玩家說要才導（phone.js navYes）
  const m = mapView.marks.find((x) => x.id === o.id); return m && !o.when ? { id: o.id, name: o.name, kind: 'bird', x: m.x, z: m.z, r: m.r, pos: () => m, alive: () => mapView.marks.includes(m) } : null }, onChip: () => guide.close() }); window.__phoneObj = phone   // 2026-11-27 P：打電話問老闆鳥在哪
// 串流載入：還沒有模型的鳥在背景由近到遠補上；補上一隻就接上驚飛和出沒時段
// 2026-11-12 使用者：稀有的鳥讀完再讓牠飛入——稀有、非常稀有的排到最後才載（進場時先把常見的載完，畫面比較快齊）；
// 載好的時候玩家在附近（6～130 m）就從遠處飛進來降落，不是憑空出現
const isRare = (b) => { const r = RARITY[b.def.id]; return r === '稀有' || r === '非常稀有' }
world.streamBirds({ late: isRare, onReady: (b) => {
  flight.add(b); presence.sync(b)
  if (REC) b.revealWait = false   // 錄影／測試：鏡頭擺好就要看到鳥（不等轉開）
  const see = b.def.id === qs.get('see'); if (see) b.revealWait = false   // 2026-12-05 ?see=鳥id（presence.js）：進場就停在枝上，不飛進來、不等轉開
  if (!REC && !see && isRare(b) && !b.absent) { const d = b.target.distanceTo(camera.position); if (d > 6 && d < 130 && flight.canFly(b)) { try { if (flight.arrive(b) !== false) b.revealWait = false } catch (e) { console.warn('[arrive]', b.def.id, e) } } }   // 飛進來的鳥本來就看得到在飛，不用等
} })
function tick(dt, t) {
  presence.update(hour, dt)
  // 2026-12-25 使用者：手機會擋住圖鑑 → 圖鑑開著時手機縮成右下角一顆小膠囊，書沉下去再原樣拿回來；看照片、跟老闆買賣也先收起來（phone.js tuck）
  // 圖鑑用 Esc 關會先回到選單：選單開著時繼續收著，按「繼續」才拿回來
  { const book = guide.isOpen || guide.st.t > 0.25; document.body.classList.toggle('book-up', book)
    phone.tuck(book || album.isOpen || shop.isOpen || product.isOpen || (phone.tucked && !startEl.hidden), book) }
  phone.update(dt)
  if (mapTipT > 0 && !phone.on && !guide.isOpen && (mapTipT -= dt) <= 0) mapTip.hidden = true
  touch?.update()
  if (!panelOpen() && !menuCam) player.update(dt)
  cam.update(dt)
  if (!panelOpen()) { hour = (hour + dt * 24 / DAY_SEC) % 24; world.time.setTime(hour) }
  hud.setClock(hour)
  hud.setClimate(world.climate)
  nav.update(dt)
  comm.tickHour(hour)
  amb.tick(dt, { hour, pos: camera.position, rain: world.weather.rain, storm: world.weather.storm })
  if (world.weather.rain > 0.3 !== wasRaining) { wasRaining = !wasRaining; if (wasRaining && !menuCam) hud.toast(tr('開始下雨了')) }
  vm.setGear(state.bodyId, state.lensId)
  cam.setScreen(vm.screen)
  // 2026-12-15 使用者「打電話的時候要有手拿的模型，並且把 camera 收起來才符合真實情況」：
  // 撥號那一刻把相機放下；通話中又舉起相機（右鍵）或開相機設定 → 直接掛電話（一隻右手不能同時拿兩樣）
  { const on = !!phone.on
    if (on && !phoneWas) cam.state.raised = false
    else if (on && (cam.state.raised || cam.panelOpen)) phone.hang()
    else if (on && (appraisal.watching || appraisal.framing || (!startEl.hidden && (phone.calling || !phone.tucked)))) phone.hang()   // 回到選單、看老闆評照片：這時候不畫手（見下面 vm.render），電話也一起掛掉，不然只剩一塊畫面浮在那裡
    phoneWas = on }
  vm.update(dt, { raise: cam.state.raised ? 1 : 0, view: 0, speed: flight.speed, t, phone: phone.on && !phone.tucked ? 1 : 0, stow: phone.on, phoneRect: phone.target() })
  phone.place(vm.phoneQuad(), vm.phoneReady)   // 通話畫面貼到 3D 手機的螢幕上
  // 2026-12-16 使用者：拍照、打電話時右上的錢、時間、天氣、任務不要蓋在相機和手機上面。手和相機畫在 3D 畫布裡，網頁文字一定在它上面 →
  // 從舉起／拿出來，到整個放下、收好為止都藏起來（game.css）；提示和拍完的訊息照樣出現
  document.body.classList.toggle('cam-raised', !!(cam.state.raised || vm.st.raise > 0.04 || phone.on || vm.phoneQuad()))
  if (phone.on && !phone.tucked) phone.setMask(vm.fingerMask(renderer, scene))   // 指尖蓋到畫面的地方從介面上挖掉（露出底下 3D 的手指）
  cam.state.vfReady = vm.st.raise > 0.85
  world.tick(t, dt)
  store.tick(t, dt, camera, { play: !menuCam, look: !panelOpen() && player.controls.isLocked && !cam.state.raised })
  store.probe(renderer, hour, dt, camera)   // 12-07 地板反射探針（載入後一次、換時段再拍）
  world.setBloom?.(inStoreXZ(camera.position.x, camera.position.z, 0.5))   // 12-07 店裡燈條光暈（只在店裡）
  {   // 12-08 晚上在店裡：手和相機補光（店裡是燈光充足的地方；外面晚上照樣暗）
    const hh = ((hour % 24) + 24) % 24, night = hh >= 19 || hh < 5 ? 1 : hh >= 18 ? hh - 18 : hh < 6 ? 6 - hh : 0
    const inS = inStoreXZ(camera.position.x, camera.position.z, 0.5) ? 1 : 0
    vmFillK += (inS * night - vmFillK) * Math.min(1, dt * 3); vm.setFill?.(vmFillK)
    torchK += (night * (inS || menuCam ? 0 : 1) - torchK) * Math.min(1, dt * 2.5)
    torch.intensity = torchK < 0.004 ? 0 : TORCH_I * torchK; torch.on = torchK > 0.5
    vm.setGlow?.(torchK)   // 拿手機的手：晚上被螢幕的光照亮一點
  }
  appraisal.tick()
  flight.tick(t, dt, { sneak: player.state.sneak })
  const sf = !panelOpen() && player.controls.isLocked && !cam.state.raised ? store.focus(camera) : null
  usable = !!sf || !!nearBench()
  hud.setHint(!panelOpen() && player.controls.isLocked ? (sf?.type === 'item' ? `${sf.item.name}　${state.owned.includes(sf.item.id) ? tr('已擁有') : '$' + sf.item.price.toLocaleString()}　${tr('按 E 查看')}` : sf?.type === 'counter' ? tr('按 E 跟老闆說話（賣照片、買器材）') : nearBench() ? tr(nearBench().kind === 'bed' ? '按 E 睡一下（跳到下一個時段）' : '按 E 坐下休息（跳到下一個時段）') : '') : '')
  hud.update(dt)
  settings.tick(dt, player.controls.isLocked)
  // 2026-12-16 使用者「打開圖鑑會卡」：書一打開畫布變成螢幕原生解析度（iPad 是平常的 7 倍像素），以前後面整個公園也跟著每格重畫 →
  // 打開那一格先照平常的解析度畫一次、拷成定格圖當書的背景，之後公園不畫；開始闔上就恢復照常畫。視窗大小變了（轉螢幕）重拍。?guidebg=0 舊行為（對照用）
  const book = guide.isOpen && GUIDE_FREEZE
  if (guideBg && (!book || guideBg.w !== innerWidth || guideBg.h !== innerHeight)) { guide.setBackdrop(null); guideBg.tex.dispose(); guideBg = null; if (guideHi) { guideHi = false; settings.apply() } }
  // 看照片（Tab）：後面的公園停在打開那一刻（不畫手上的相機——它現在就在眼前），畫一次就不再重畫；視窗大小、解析度變了畫布會清掉，再畫一次
  const albNow = album.isOpen ? `${innerWidth}x${innerHeight}x${renderer.domElement.width}` : '', albSkip = albNow && albNow === albKey
  if (!guideBg && !albSkip) world.render()
  albKey = albNow
  if (book && !guideBg) vm.phoneRig.visible = false   // 書後面的定格背景不要留著拿手機的手
  if (!guideBg && !albNow && startEl.hidden && !appraisal.watching && !appraisal.framing) vm.render(renderer, scene)   // 手和相機另外畫（固定視角，不跟著變焦放大）；首頁選單上不畫，背景乾淨
  // 2026-11-11 圖鑑太糊：自動畫質會把解析度降到 0.65 倍，書也跟著糊 → 書打開時用螢幕原生解析度（書的場景很輕），闔上再交回自動畫質
  if (book && !guideBg) {
    const z = renderer.getDrawingBufferSize(new THREE.Vector2()), tex = new THREE.FramebufferTexture(z.x, z.y)
    renderer.copyFramebufferToTexture(tex); guideBg = { tex, w: innerWidth, h: innerHeight }; guide.setBackdrop(tex)
  }
  if (GUIDE_FREEZE ? guideBg : guide.visible) { const hi = Math.min(devicePixelRatio || 1, 2); if (Math.abs(renderer.getPixelRatio() - hi) > 1e-3) { renderer.setPixelRatio(hi); guideHi = true } }
  else if (guideHi) { guideHi = false; settings.apply() }
  guide.render(dt)   // 圖鑑（書）疊在最上面
}
// ?autowalk=1：自己走開放區一圈（每站轉一圈、等鳥載完），量走動時記憶體怎麼長（tools 用；模擬器的 Safari 沒辦法自動操作觸控）
if (new URLSearchParams(location.search).has('autowalk')) (async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), { supportAt } = await import('../layout.js')
  const tag = document.createElement('div'); tag.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;font:600 14px ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.6);padding:4px 8px;border-radius:6px'; document.body.append(tag)
  while (!document.getElementById('loading')?.classList.contains('done')) await sleep(500)
  fetch('/__aw?loaded').catch(() => {})
  await sleep(1500); startEl.hidden = true; document.body.classList.remove('in-menu'); setMenuCam(false); player.controls.isLocked = true
  const pts = [['shop', -87.6, 0.4], ['garden', -20, 0], ['lawn', 10, 30], ['spiral', 25.5, -14.6], ['east', 60, 10], ['entry92', 92, 2], ['alp', 130, -6], ['redwood', 200, -40], ['wetS', -27, -100], ['wetW', -60, -80], ['north', 0, 80], ['garden2', -20, 0], ['shop2', -87.6, 0.4]]
  for (let lap = 0; lap < 9; lap++) for (const [nm, x, z] of pts) {
    const st = player.state; st.x = x; st.z = z; st.feet = supportAt(x, z, 1e6).y
    for (let k = 0; k < 16; k++) { camera.rotation.set(0, k * Math.PI / 4, 0); await sleep(450) }
    for (let w = 0; w < 30 && (world.streamState?.left ?? 0) > 0; w++) await sleep(500)
    const m = renderer.info.memory
    tag.textContent = `lap ${lap} ${nm} · birds ${world.birds.filter((b) => !b.pending).length}/${world.birds.length} · evict ${world.evictStat.out}/${world.evictStat.back} · tex ${m.textures} geo ${m.geometries} · L${settings.auto.level}`
    fetch('/__aw?' + encodeURIComponent(tag.textContent)).catch(() => {})   // 本機測試伺服器的紀錄檔看得到走到哪
  }
})()
window.__game = { mapView, torch, comm, step: (dt) => { recT += dt; tick(dt, recT) }, REC, setMenuCam, guide, amb, settings, store, product, world, player, hud, scene, camera, renderer, cam, gear, photos, state, album, shop, appraisal, llm, judgePhoto, rawGen, flight, vm, setHour: (h) => { hour = h; world.time.setTime(h) } }
if (!REC) frame()
