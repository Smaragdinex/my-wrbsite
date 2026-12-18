// 整個園區（溫室、山、水、植物、鳥、雲）：導覽頁（main.js）和遊戲（game/main.js）共用同一份，兩邊看到的世界一模一樣
import './compact.js'   // 頂點資料換小格式（第一次送進顯示卡時）
import './fogzone.js'   // 一定要在任何材質編譯前（改霧的 shader）
import * as THREE from 'three'
const _camFwd = new THREE.Vector3(), _camTo = new THREE.Vector3()   // 長鏡頭時遠處鳥要不要動（tick 裡用）
import { lodUpdate, lodRegister, lodInit, lodAutoRegister, tinyCull, lodStats } from './lod.js'
import { bigLodTick, bigLodUpdate, bigLodStats } from './biglod.js'   // 12-14 大網格（山頂岩壁、地形、合併塊）距離 LOD
import { staticBatch } from './batch.js'
import { createAlpine , loadConiferKit } from './alpine.js'
import { createHalls } from './halls.js'
import { createShadowCache } from './shadowcache.js'
import { createCoast } from './coast.js'
import { buildOutside } from './outside.js'
import { createWestSea } from './westsea.js'
import { g8Cover, pondR, setTideHour } from './layout.js'
import { createWeather } from './weather.js'
import { wetify } from './structures.js'
import { elevationOf, climateAt } from './climate.js'
import { buildSky, buildCumulus, buildDome, buildGround, buildMountain, buildWater, buildRamp, waterTime, ripple, dayLight, duskLight, mistLevel, sunDirU, weatherU } from './structures.js'
import { buildFlora } from './flora.js'
import { loadPlants, parts } from './plants.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
let NEST_KIT_P = null   // 黑雨燕的巢（tools/make-swift-nest.py）
const lerp3 = (a, b, t) => a + (b - a) * t
import { buildStops } from './stops.js'
import { loadAnimalModels, placeAnimal, REAL_CM, gameLen, ensureModel, modelsFor, modelFailed, MissingModel } from './birds.js'
import { BIRDS } from './birdinfo.js'
import { foliageTime } from './fju-foliage.js'
import { windUniforms } from './wind.js'
import { G8, XG_ON, xgK, xgDomain, demoOn, demoClosed, yieldPaint, STORE, inStoreXZ, SPAWN, MTN, POOL, terrainHeight, poolQ, mtnR, insideGarden, COAST_ON, inAlpine, alpineHeight, ALP_POND, PATHS, alpineTrailDist, addCollider, pathClearAt, FIG_FORCED, EAST, wetSD , walkAt, deckAt, BURROW, FARM_ON } from './layout.js'
const FOG_D0 = 0.0034   // 白天的霧（2026-11-08 拿掉溫室：0.0052→0.0034，看得到遠景）；晚上、清晨照 mistLevel 加濃（setTime）
import { softDotTex } from './textures.js'
import { createCloudSea } from './cloudsea.js'
import { buildOwlNest } from './owlnest.js'
import { buildEast, loadHideKit } from './east.js'
import { buildFarm } from './farm.js'   // 2026-12-13 水田農地
import { buildSavanna, loadSavannaKit } from './savanna.js'
import { buildCamp } from './camp.js'
import { buildPondLife } from './pondlife.js'
import { buildYosemite } from './yosemite.js'
import { loadXiangu, buildXiangu } from './xiangu.js'
import { loadGarden8, buildGarden8 } from './garden8.js'
import { buildGiants, giantSpots } from './giants.js'
import { occUpdate, occObjects, occ } from './occlude.js'
import { loadWalkwayKit, buildWalkways } from './walkway.js'
import { buildStreambed, streambedTick } from './streambed.js'
import { loadWetlandKit, buildWetlandProps } from './wetland.js'
import { loadSummitKit, buildSummit as buildYoseTop } from './yosemite-top.js'
import { loadCaveKit, buildCave, CAVE_FILL } from './cave.js'

import { PHONE, TABLET, LOWMEM, CRASHES, noteCrash } from './device.js'
import { createGpuBudget } from './gpubudget.js'
// 2026-12-17 站在定點不走動的鳥（活動半徑 1 cm：枯木頂的西方澤鵟…）：哪裡都不准走。以前被嚇到時 flight.js 會先給牠「地上跑開 1 m」的目的地，
// 起飛後沒清掉，飛回來就一直慢慢往那邊滑，最後離木頭 1 m 浮在空中（使用者：「我有時候看他會偏移」）
const stayPut = () => true
export { PHONE, TABLET, LOWMEM, CRASHES }

// extraReserve：額外不種東西的圓（遊戲的攤位等），{ x, z, r }；extraModels：遊戲另外要載的鳥模型（飛行版）；
// night：要日夜（遊戲用；會多幾盞真的點光源，導覽頁不開就一直是白天）
// 低記憶體裝置顯示卡上模型＋貼圖的上限（MB）。量法：平板模式每站原地轉一圈，真的畫到的量 237～386 MB（tools 的 walkmem）→ 400 不會邊轉邊卸；
// 上次被瀏覽器砍掉過（CRASHES，見 device.js）就再降：340、300（單一視角約 220～325，再低會每秒都在重送）
// 12-15 改：貼圖上傳後網頁那一份會丟掉（freeTexCPU），那些貼圖不能卸、也不算在這個預算裡 → 預算管的只剩模型（開放區全部約 250 MB）＋還沒丟的貼圖
const GPU_BUDGET_MB = (LOWMEM && !/[?&]texblob=0/.test(location.search) ? [390, 360, 340] /* 2026-12-18 場景貼圖也算進預算、可以卸了（以前只管模型，貼圖上傳後全釘著：走一圈 210 → 398 MB） */ : [280, 250, 220])   /* 2026-12-17 模型資料換小格式（compact.js）後同樣的東西只要八成，上限跟著降（原 340、300、260） */[CRASHES]
export async function buildWorld(canvas, { onProgress, extraReserve = [], extraModels = [], night = false, stream = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false })
  // 2026-12-15 使用者 iPad 一直卡在 84%（預熱時把所有模型、貼圖送進顯示卡）：iPad 每個分頁的顯示記憶體有上限，超過 WebGL 就被收回，讀取永遠不會結束。
  //   讀取還沒完成就被收回 → 換低一級的載入等級重新整理（每個等級只試一次），不要卡著
  canvas.addEventListener('webglcontextlost', (e) => {
    if (document.getElementById('loading')?.classList.contains('done')) {
      // 12-15 玩到一半被收回：以前什麼都不做，畫面就停在那一格不動。現在記一次（下次進來再省一級）、蓋一個說明，點一下重新載入
      noteCrash(); window.gtag?.('event', 'context_lost_playing', { crashes: CRASHES })
      if (!document.getElementById('gl-lost')) {
        const d = document.createElement('div'); d.id = 'gl-lost'
        d.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:rgba(12,18,16,.82);color:#fff;font:600 18px/1.6 system-ui,sans-serif;text-align:center;padding:24px'
        d.innerHTML = '<div>這台裝置的顯示記憶體用完了<br><span style="font-weight:400;opacity:.8;font-size:15px">This device ran out of graphics memory.</span></div><button style="font:600 17px system-ui;padding:12px 28px;border-radius:999px;border:0;background:#2f7d4f;color:#fff">重新載入 · Reload</button>'
        d.querySelector('button').addEventListener('click', () => location.reload())
        document.body.append(d)
      }
      return
    }
    let cur = null; try { cur = localStorage.getItem('birdpark.tier') } catch {}
    const next = { full: 'mid', mid: 'lite' }[cur ?? (window.__worldTier || 'mid')]
    const tried = sessionStorage.getItem('birdpark.lostRetry')
    if (!next || tried === next) {
      // 12-15 已經是最省的等級還是被收回：多半是上一個被砍掉的分頁佔的顯示記憶體還沒還回來 → 等 4 秒再重新整理，最多兩次；還是不行才顯示訊息
      let n = 0; try { n = +sessionStorage.getItem('birdpark.lostWait') || 0 } catch {}
      const m = document.getElementById('ld-msg')
      if (n < 2) { try { sessionStorage.setItem('birdpark.lostWait', String(n + 1)) } catch {} if (m) m.textContent = 'Freeing graphics memory… / 正在釋放顯示記憶體…'; noteCrash(); setTimeout(() => location.reload(), 4000); return }
      if (m) m.textContent = 'This device ran out of graphics memory. Close other tabs and reload. / 顯示記憶體不夠：請關掉其他分頁再重新整理'
      return
    }
    try { localStorage.setItem('birdpark.tier', next); sessionStorage.setItem('birdpark.lostRetry', next) } catch {}
    window.gtag?.('event', 'context_lost_loading', { next })
    setTimeout(() => location.reload(), 300)
  })
  // 2026-12-15 iPad 記憶體：three 編完著色器只 deleteShader、沒有 detach（註解寫 iOS 9/10 會當，早就沒這問題）→ shader 物件其實一直掛在程式上，
  // 原始碼（一千個程式共 85 MB）和轉成 Metal 的那一份都留在顯示程序裡。模擬器 Safari 量：600 個程式 237 MB → 129 MB。連結成功後拆下來就真的刪掉了
  // 2026-12-15 iPad 記憶體（載入尖峰）：模型裡的貼圖原尺寸 2048²（解開一張 16 MB），以前要等 capTextures 每 3 秒掃到才縮 → 載入中同時躺著幾十張。
  // 省記憶體模式：解碼完馬上縮到這台會用到的最大尺寸（512），原圖當場關掉；之後 capTextures 照舊再把植物、石頭那些縮到 256
  { let tq = new URLSearchParams(location.search).get('tier'); try { tq ??= localStorage.getItem('birdpark.tier') } catch {}
    if ((PHONE || TABLET) && (!tq || tq === 'lite') && typeof createImageBitmap === 'function' && !globalThis.__cibCapped && !/[?&]cibcap=0/.test(location.search)) {
      globalThis.__cibCapped = true
      const cib = globalThis.createImageBitmap.bind(globalThis), CAP = 512
      globalThis.createImageBitmap = async (src, ...rest) => {
        const bm = await cib(src, ...rest)
        if (!(src instanceof Blob) || typeof rest[0] === 'number') return bm      // 只管「檔案解碼」；裁切、從畫布來的不動
        const m = Math.max(bm.width, bm.height); if (m <= CAP) return bm
        try {
          const o = rest[0] ?? {}, k = CAP / m, opt = { resizeWidth: Math.max(1, Math.round(bm.width * k)), resizeHeight: Math.max(1, Math.round(bm.height * k)), resizeQuality: 'high' }
          if (o.premultiplyAlpha) opt.premultiplyAlpha = o.premultiplyAlpha; if (o.colorSpaceConversion) opt.colorSpaceConversion = o.colorSpaceConversion   // 跟第一次解碼同樣的設定（翻轉已經做過，不能再翻）
          const small = await cib(bm, opt); if (small.width >= bm.width) { small.close(); return bm }   // 這個瀏覽器不支援縮：用原圖
          bm.close(); return small
        } catch { return bm }
      }
    } }
  if (LOWMEM && !/[?&]detach=0/.test(location.search)) {
    const gl = renderer.getContext(), gp = gl.getProgramParameter.bind(gl)
    gl.getProgramParameter = (p, e) => { const v = gp(p, e); if (e === gl.LINK_STATUS && v) { try { for (const sh of gl.getAttachedShaders(p) || []) gl.detachShader(p, sh) } catch {} } return v }
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, LOWMEM ? 1 : 2))   // 12-15 預熱在畫質設定套用之前跑：平板以前用 2 倍解析度建了一堆全尺寸畫布（後製＋倒影各 300 MB）
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap   // PCF 才吃 shadow.radius，邊緣比較柔
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05

  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(new THREE.Color(0xc9d8d6), FOG_D0)
  const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 3200)   /* 2026-11-17 遠山往外推到 1.8 km 以上 */
  camera.layers.enable(1)   // layer 1：草葉（水面倒影的鏡頭不畫）

  /* 光 */
  const { sky, skyMat } = buildSky(scene)
  const cumulus = buildCumulus(skyMat.uniforms); skyMat.uniforms.uCu.value = cumulus.rt.texture; skyMat.uniforms.uCuOn.value = 1   // 2026-11-17 立體積雲
  {
    // 環境反射：拿天空當光源
    const pm = new THREE.PMREMGenerator(renderer)
    const envScene = new THREE.Scene()
    envScene.add(sky.clone())
    scene.environment = pm.fromScene(envScene, 0.04).texture
    scene.environmentIntensity = 0.55
  }
  const hemi = new THREE.HemisphereLight(0xdcecf5, 0x5d6e44, 1.35)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.3)
  // 溫室是一顆往東拉長的蛋（x -89 相機行 ～ 190）：陰影範圍以 x 50 為中心
  sun.position.set(25, 80, 30); sun.target.position.set(90, 0, 0)
  sun.castShadow = true
  // 2026-11-10 玩家回饋「好卡」：以前一張 4096 陰影貼圖蓋整個園區（380×260 公尺），每次重畫都把全區的樹畫一遍（＋1000 多萬個三角形）。
  // 改成跟著玩家的 150×150 公尺（2048 貼圖，一個貼素 7 公分、比以前還細）；走出 24 公尺格子才搬家重畫。遠處地面的影子本來就是烘焙的
  sun.shadow.mapSize.setScalar(2048)
  Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 360 })   // 要蓋到溫室外面的相機行（x 到 -89）和東邊山區（x 到 270）
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.06
  sun.shadow.radius = 3
  scene.add(sun, sun.target)

  /* 場景 */
  buildDome(scene)
  await loadConiferKit()   // 2026-11-12 立體樹冠的冷杉、鐵杉（180 KB）：公園外的樹林帶也要用，所以最先載
  createWestSea({ scene, sun })   // 2026-12-01 西海岸的外海
  const outsideG = buildOutside(renderer); scene.add(outsideG)   // 公園外面：圍籬、草地、樹林帶、遠山（2026-11-08 拿掉溫室）
  buildGround(scene)
  // 2026-12-18 睡蓮園：舊的雲霧山、水池＋瀑布、螺旋步道不放進場景（新的在 garden8.js）；?g8=0 看舊的
  const g8Old = G8.on ? new THREE.Group() : scene
  const mountain = buildMountain(g8Old)
  const water = buildWater(g8Old); if (G8.on) water.reflect = () => {}
  if (!G8.on) buildRamp(scene)
  // 2026-11-11 串流載入（stream：遊戲用；導覽頁照舊全部載完）：進場前只載入口 NEAR 公尺內的鳥，其餘進場後由近到遠在背景載（下面 streamBirds）
  const NEAR = 70
  // 2026-12-18 睡蓮園：湖變大之後，原本站的地方變成水的鳥跟 UE 一樣搬家（UE birdmove.json：白頭翁那棵樹往東 17 m、竹雞往西北）
  if (G8.on) for (const [id, from, to] of [['bulbul', [42, 8], [59, 9]], ['bamboo', [47, -29], [31, -39]]]) { const d = BIRDS.find((q) => q.id === id); if (d && d.spot[0] === from[0] && d.spot[1] === from[1]) d.spot = to }
  const nearIds = stream ? BIRDS.filter((d) => Math.hypot(d.spot[0] - SPAWN.x, d.spot[1] - SPAWN.z) < NEAR).map((d) => d.id).concat('mikado') : null   // 帝雉：圖鑑扉頁的插圖一打開就要
  // 下載進度：植物（檔案大）佔 75%、鳥 25%
  let pF = 0, bF = 0
  const prog = () => onProgress?.(pF * 0.75 + bF * 0.25, 'load')
  const [plantLib, , walkKit, wetKit, sumKit, caveKit, hideKit, savKit, xgData, g8Data] = await Promise.all([loadPlants((f) => { pF = f; prog() }), loadAnimalModels(extraModels, (f) => { bF = f; prog() }, nearIds), loadWalkwayKit(), loadWetlandKit(), loadSummitKit(), loadCaveKit(), loadHideKit(), loadSavannaKit().catch((e) => { console.warn('savanna kit', e); return null }), XG_ON ? loadXiangu() : null, loadGarden8()])
  // 2026-12-04 蓋公園這段（約 20 秒）以前一路算到底，讀取條停在 70% 不動像當掉 → 大段之間讓出一下、更新進度（內容、順序不變）
  const step = async (f) => { onProgress?.(f, 'build'); await yieldPaint() }
  await step(0)
  // 鳥：先擺好（鏡頭位置要先知道，種植物時才能避開視線和鳥活動的範圍）
  const placeDef = (def) => {
    // 山區的鳥站在山區的地形上（地面高度查 alpineHeight）
    const groundH = (x, z) => inAlpine(x, z) ? alpineHeight(x, z) : terrainHeight(x, z)
    const d = { ...def, y: def.y ?? groundH(...def.spot), groundAt: def.groundFn ?? (def.water == null && !def.cliffRay ? groundH : null) }   // groundFn：自己的地面（河烏走在水面下一點點＝涉水）   // 岩壁上的鳥不照地形（不然會掉到岩壁腳下）
    // 游泳的鳥只在開闊水面：離池邊（石頭）和山腳都要留距離
    const nearBoard = (x, z) => { for (const [dx, dz] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [1.1, 1.1], [-1.1, 1.1], [1.1, -1.1], [-1.1, -1.1]]) if (walkAt(x + dx, z + dz) != null || deckAt(x + dx, z + dz) != null) return true; return false }
    if (def.swim === 'alpPond') d.swimOK = (x, z) => pondR(x, z) < ALP_POND.r * 0.78 && !(G8.on && (g8Cover(x, z, 1.4) || Math.hypot(x - def.spot[0], z - def.spot[1]) > 34))   // 山區入口的湖（鴛鴦、花嘴鴨）
    else if (def.swim === 'eastWet') d.swimOK = (x, z) => wetSD(x, z) < -2.5 && alpineHeight(x, z) < EAST.W - 0.3 && !nearBoard(x, z)   // 東部人工濕地（黃麻鴨、鸊鷉）：開闊、夠深的水面；2026-11-13 使用者：鸊鷉游到木棧道底下穿過去 → 離棧道、觀景台 1.5 m 以內不去
    else if (typeof def.swim === 'function') d.swimOK = def.swim   // 2026-11-15 丑鴨：自己給能游的範圍（瀑布湖）
    else if (def.swim && G8.on) d.swimOK = (x, z) => G8.dist(x, z) < -2 && !g8Cover(x, z, 1.5) && Math.hypot(x - def.spot[0], z - def.spot[1]) < 30   // 睡蓮園：開闊水面，不鑽橋下、不貼岩石
    else if (def.swim) d.swimOK = (x, z) => poolQ(x, z) < 0.7 && Math.hypot(x - MTN.x, z - MTN.z) > mtnR(Math.atan2(z - MTN.z, x - MTN.x), 0) + 4
    // 沒指定方位就讓鏡頭站在「鳥背對山」那一側，背景是雲霧山
    if (d.view == null) d.view = THREE.MathUtils.radToDeg(Math.atan2(def.spot[0] - MTN.x, def.spot[1] - MTN.z))
    // 2026-11-09 樹上的鳥：鏡頭（鳥面對的方向）如果和最近的步道差超過 90°，玩家從步道看到的會是背；改成朝步道
    if (def.view == null && def.perch === 'branch') {
      const [x, z] = def.spot; let best = 1e9, q = null
      for (const p of PATHS) for (const t of p.points) { const k = Math.hypot(t.x - x, t.z - z); if (k < best) { best = k; q = t } }
      const pv = THREE.MathUtils.radToDeg(Math.atan2(q.x - x, q.z - z))
      if (Math.abs(((pv - d.view) % 360 + 540) % 360 - 180) > 90) d.view = pv
    }
    d.trunkBad = (x, z) => inAlpine(x, z) ? alpineTrailDist(x, z) < 2 : pathClearAt(x, z) < 1.2
    const a = placeAnimal(d)
    scene.add(a.group)
    return Object.assign(a, { def, size: REAL_CM[def.id] ? gameLen(REAL_CM[def.id]) : 0.3 })   // 同一個物件（串流載入：模型晚點載到時 a.finish() 直接改它的 built／update）   // size：遊戲裡的身長（公尺），畫面像素剔除用
  }
  // 停在神木上的鳥（茶腹鳾）要等神木蓋好、量到樹皮表面才能擺，先跳過（也不能進 alpAvoid，不然神木會躲開牠、換位置）
  const birds = BIRDS.filter((d) => d.perch !== 'sacred' && !d.onFig && !d.cliffRay).map(placeDef)   // cliffRay：岩壁上的鳥，等岩壁蓋好再量（下面）
  // 2026-11-10 吃果實的鳥：雀榕直接種在鳥的站點（FIG_FORCED），樹種好之後再到這棵樹真正的枝條上找位置站（下面 findFigPerch）
  const figDefs = BIRDS.filter((d) => d.onFig)
  for (const d of figDefs) FIG_FORCED.push({ x: d.spot[0], z: d.spot[1], y: alpineHeight(...d.spot), def: d })
  // 2026-11-10 figExtra：同一種鳥在別棵雀榕上再放一隻（一棵樹一隻；使用者：兩隻疊在同一根枝上）。自然長的雀榕樹冠低、葉子會把鳥蓋住，所以也種一棵指定的
  for (const d of figDefs) for (const s of d.figExtra ?? []) FIG_FORCED.push({ x: s[0], z: s[1], y: alpineHeight(...s), def: { ...d, spot: s, extra: true } })
  // 第二館：高山雲霧林（外殼現在蓋，館內等玩家走過去才蓋）
  // 山區（溫室東半邊）：直接蓋、一直畫。附屬館只剩海岸館（目前關著）
  // 山區的樹、草、岩石避開鳥站的地方和鏡頭那一側
  const alpAvoid = birds.filter((b) => inAlpine(...b.def.spot)).map((b) => ({ x: b.def.spot[0], z: b.def.spot[1], cx: b.cam.x, cz: b.cam.z, ground: b.def.perch === 'ground' || b.def.perch === 'stem', clear: b.def.lawn ? 5 : 0, sav: !!b.def.bare, r: b.def.bare }))
  // 草鴞的巢（2026-11-09）：在鳥後面 1 公尺、偏旁邊一點，巢口朝鏡頭；巢那一圈山區的箭竹不長（巢自己有一叢白茅）
  const owlB = birds.find((b) => b.def.id === 'grassowl')
  if (owlB && inAlpine(...owlB.def.spot)) {
    const [ox, oz] = owlB.def.spot, tx = owlB.cam.x - ox, tz = owlB.cam.z - oz, tl = Math.hypot(tx, tz), ux = tx / tl, uz = tz / tl
    const nx = ox - ux * 1.05 + uz * 0.55, nz = oz - uz * 1.05 - ux * 0.55
    alpAvoid.push({ x: nx, z: nz, cx: owlB.cam.x, cz: owlB.cam.z, ground: true })
    // 步道邊的木樁：山區步道旁 2.2～2.8 公尺、離鳥最近的那一點，木板朝步道
    let sign = null, best = 1e9
    for (let sx = ox - 30; sx <= ox + 30; sx += 0.5) for (let sz = oz - 30; sz <= oz + 30; sz += 0.5) {
      const td = alpineTrailDist(sx, sz), k = Math.hypot(sx - ox, sz - oz)
      if (td > 2.2 && td < 2.8 && inAlpine(sx, sz, 1) && k < best) { best = k; sign = [sx, sz] }
    }
    if (sign) { const [sx, sz] = sign, e = 0.2; sign.push(Math.atan2(alpineTrailDist(sx - e, sz) - alpineTrailDist(sx + e, sz), alpineTrailDist(sx, sz - e) - alpineTrailDist(sx, sz + e))) }
    // 2026-11-10 使用者：巢要隱密 → 不再從步道清出一條通到巢的草叢通道（那條路等於指路）
    // 2026-11-09 使用者：外面不用那根木樁（sign 只拿來決定草叢通道的方向，不再擺出來）
    scene.add(buildOwlNest({ x: nx, z: nz, face: Math.atan2(ux, uz), groundAt: alpineHeight, owl: [ox, oz], sign: null }))
    addCollider(nx, nz, 0.55, alpineHeight(nx, nz) + 0.6)
  }
  giantSpots(alpAvoid)   // 巨木的位置先算好：山區的其他樹、草要避開
  const alpine = createAlpine({ scene, lib: plantLib, avoid: alpAvoid })
  await step(0.1)
  scene.add(buildEast({ avoid: alpAvoid, lib: plantLib, hideKit, walkKit }))
  if (FARM_ON) scene.add(buildFarm({ lib: plantLib }))
  await step(0.2)
  scene.add(buildSavanna({ avoid: alpAvoid, kit: savKit, nestNear: BIRDS.find((d) => d.id === 'yhornbill')?.spot }))   // 2026-11-16 東北稀樹草原
  // 2026-11-15 小剪尾站的溪中大石（def.boulder）：平頂的苔石，鳥站的那一點（spot 正上方往下打）剛好在 def.y
  for (const def of BIRDS.filter((d) => d.boulder && plantLib.mrock_10)) {
    const rk = plantLib.mrock_10.clone(true), bx = new THREE.Box3().setFromObject(rk), sz = bx.getSize(new THREE.Vector3())
    const k = (def.boulder.r * 2) / Math.max(sz.x, sz.z); rk.scale.setScalar(k); rk.rotation.y = 0.7
    rk.position.set(def.spot[0], def.y - (bx.max.y - 0.04 * sz.y) * k, def.spot[1]); rk.updateMatrixWorld(true)
    const hit = new THREE.Raycaster(new THREE.Vector3(def.spot[0], def.y + 2, def.spot[1]), new THREE.Vector3(0, -1, 0)).intersectObject(rk, true)[0]
    if (hit) rk.position.y += def.y - hit.point.y
    rk.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
    rk.name = 'birdBoulder_' + def.id; scene.add(rk)
  }
  // 2026-11-16 穴鴞的洞（tools/make-owl-burrow.py）：土丘＋洞口＋往下的短通道；地形在 layout.js 已經挖好坑。原點＝土丘中心的地面，洞口朝 BURROW.dir
  if (!demoOn()) {   // 2026-12-14 Demo：穴鴞在大草原（關閉區），洞不載
    const B = BURROW, VERN = new URL(import.meta.url).searchParams.get('v') ?? ''
    new GLTFLoader().loadAsync(`models/props/owl_burrow.glb?v=${VERN}`).then((gl) => {
      gl.scene.traverse((o) => { if (o.isMesh) { if (o.geometry.attributes.color_1) o.geometry.setAttribute('color', o.geometry.attributes.color_1); o.material.vertexColors = true; o.material.side = THREE.DoubleSide; o.castShadow = o.name !== 'owl_burrow'; o.receiveShadow = true } })
      gl.scene.position.set(B.x, B.y, B.z); gl.scene.rotation.y = Math.atan2(B.dir[0], B.dir[1]); gl.scene.scale.setScalar(B.S); gl.scene.name = 'owlBurrow'
      scene.add(gl.scene)
    }).catch((e) => console.warn('owl burrow', e))
    addCollider(B.x - B.dir[0] * 0.15, B.z - B.dir[1] * 0.15, 0.85, B.y + 0.3, B.y - 0.8)   // 玩家不能踩上土丘（底下是挖空的坑）
  }
  // 2026-11-17 五色鳥的巢樹（使用者規格 Bird #004：啄鑿樹洞）：tools/make-barbet-snag.py 做的枯木，樹洞先鑿好。
  // 擺在五色鳥那棵樹旁邊的草地上，洞口朝觀察的方向；洞口位置給 flight.js（五色鳥飛過來鑿洞、鑽進去、餵雛）
  {
    const VERN = new URL(import.meta.url).searchParams.get('v') ?? ''
    // 洞口背對五色鳥平常停的樹枝（-30.77, -19.53）：站在洞口前 5～6 m 看的人離樹枝 8 m 以上，才不會把牠嚇飛
    const P = { x: -31.7, z: -16.6 }, perch = { x: -30.77, z: -19.53 }, a = Math.atan2(P.x - perch.x, P.z - perch.z)
    const gy = terrainHeight(P.x, P.z), rot = (x, z) => [P.x + x * Math.cos(a) + z * Math.sin(a), P.z - x * Math.sin(a) + z * Math.cos(a)]
    const HOLE = [0.0488, 2.75, 0.1404], TC = [0.0488, -0.0214]   // make-barbet-snag.py 印出來的（模型座標）
    const [hx, hz] = rot(HOLE[0], HOLE[2]), [tx, tz] = rot(TC[0], TC[1])
    globalThis.__barbetNest = { x: hx, y: gy + HOLE[1], z: hz, nx: Math.sin(a), nz: Math.cos(a), cx: tx, cz: tz, r: 0.162, hr: 0.065 }
    addCollider(tx, tz, 0.24, gy + 4.2)
    new GLTFLoader().loadAsync(`models/props/barbet_snag.glb?v=${VERN}`).then((gl) => {
      gl.scene.traverse((o) => { if (o.isMesh) { if (o.geometry.attributes.color_1) o.geometry.setAttribute('color', o.geometry.attributes.color_1); if (o.geometry.attributes.color) o.material.vertexColors = true; o.castShadow = o.name === 'snag_trunk' || o.name.startsWith('snag_stub'); o.receiveShadow = true } })
      gl.scene.position.set(P.x, gy, P.z); gl.scene.rotation.y = a; gl.scene.name = 'barbetSnag'
      scene.add(gl.scene)
    }).catch((e) => console.warn('barbet snag', e))
  }
  buildStreambed(scene, plantLib).then((r) => console.log('streambed', JSON.stringify(r))).catch((e) => console.error('streambed', e))   // 2026-11-12 溪床卵石、苔石、水草（不擋進場，載好就出現）   // 2026-11-10 東部擴建：草原、人工濕地的草和蘆葦（east.js）
  await step(0.3)
  alpine.build()
  await step(0.6)
  // 2026-11-13 使用者「把這裡的營區暫時都移除，讓進入瀑布步道更順暢」：帳篷、柴堆、營火、冰桶都不擺（buildCamp 留著，要放回來把這行換回去）
  const camp = { tick() {} }   // buildCamp(scene)
  const pondLife = buildPondLife(scene, { lib: plantLib })   // 2026-11-10 山下湖：荷花、錦鯉
  const garden8 = buildGarden8(scene, g8Data)   // 2026-12-18 睡蓮園：岩石小山、螺旋木道、綠橋、瀑布
  const xiangu = xgData ? buildXiangu(scene, xgData, { lib: plantLib, kit: sumKit }) : null   // 2026-12-17 仙谷：整座瀑布山（跟 UE 同一份模型）
  const yose = buildYosemite(scene, { lib: plantLib })   // 2026-11-10 帳篷區後面的花崗岩壁、瀑布、西黃松
  // 2026-11-17 紅杉屏障種到柵欄外：地面高度從外圍地面、山區地形網格往下打射線（取最高的那個面）
  const rayGround = (() => {
    // 第一版直接 Raycaster：外圍地面一條 1.7 ms，屏障要查一千多次（載入多 2.2 秒）→ 屏障附近的三角形放進 8 m 格子，查詢只看那一格
    const tRG = performance.now(), X0 = 255, X1 = 505, Z0 = -5, Z1 = 315, C = 8, NX = Math.ceil((X1 - X0) / C), cells = new Map(), T = []
    outsideG.updateMatrixWorld(true)
    outsideG.traverse((m) => { if (m.isMesh && !m.isInstancedMesh && !m.material?.isShaderMaterial && m.name !== 'outRiver' && (m.geometry.attributes.position?.count ?? 0) > 500) T.push(m) })
    scene.traverse((m) => { if (m.name === 'alpTerrain') { m.updateMatrixWorld(true); T.push(m) } })
    const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3()
    for (const m of T) {
      const P = m.geometry.attributes.position, I = m.geometry.index, n = I ? I.count : P.count
      const bb = (m.geometry.boundingBox ?? (m.geometry.computeBoundingBox(), m.geometry.boundingBox)).clone().applyMatrix4(m.matrixWorld)
      if (bb.max.x < X0 || bb.min.x > X1 || bb.max.z < Z0 || bb.min.z > Z1) continue
      for (let k = 0; k < n; k += 3) {
        const i0 = I ? I.getX(k) : k, i1 = I ? I.getX(k + 1) : k + 1, i2 = I ? I.getX(k + 2) : k + 2
        va.fromBufferAttribute(P, i0).applyMatrix4(m.matrixWorld); vb.fromBufferAttribute(P, i1).applyMatrix4(m.matrixWorld); vc.fromBufferAttribute(P, i2).applyMatrix4(m.matrixWorld)
        const x0 = Math.min(va.x, vb.x, vc.x), x1 = Math.max(va.x, vb.x, vc.x), z0 = Math.min(va.z, vb.z, vc.z), z1 = Math.max(va.z, vb.z, vc.z)
        if (x1 < X0 || x0 > X1 || z1 < Z0 || z0 > Z1) continue
        const tri = [va.x, va.y, va.z, vb.x, vb.y, vb.z, vc.x, vc.y, vc.z]
        for (let cx = Math.max(0, Math.floor((x0 - X0) / C)); cx <= Math.min(NX - 1, Math.floor((x1 - X0) / C)); cx++)
          for (let cz = Math.max(0, Math.floor((z0 - Z0) / C)); cz <= Math.floor((z1 - Z0) / C); cz++) { const key = cz * NX + cx; let L = cells.get(key); if (!L) cells.set(key, L = []); L.push(tri) }
      }
    }
    globalThis.__rayGroundMs = performance.now() - tRG
    return (x, z) => {
      const L = cells.get(Math.floor((z - Z0) / C) * NX + Math.floor((x - X0) / C))
      let best = -1e9
      if (L) for (const t of L) {
        const d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]); if (Math.abs(d) < 1e-9) continue
        const a = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d, b = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d, c = 1 - a - b
        if (a < -1e-4 || b < -1e-4 || c < -1e-4) continue
        best = Math.max(best, a * t[1] + b * t[4] + c * t[7])
      }
      return best > -1e8 ? best : alpineHeight(x, z)
    }
  })()
  await step(0.65)
  const giants = buildGiants(scene, { sun, avoid: alpAvoid, lib: plantLib, groundAt: rayGround })
  buildWetlandProps(scene, wetKit, walkKit)   // 2026-11-11 濕地 V3：枯樹、舊木樁、睡蓮（Blender）
  buildCave(scene, caveKit, sumKit, plantLib)   // 2026-11-11 瀑布後面的岩窟步道（岩拱、石板路、青苔）
  if (!XG_ON) buildYoseTop(scene, sumKit, plantLib)   // 2026-11-11 瀑布頂後面的整座山、平台和石階的青苔草叢
  outsideG.userData.buildFence?.(walkKit)   // 2026-11-11 園區圍籬用木棧道同一套零件和木頭材質
  // 2026-11-12 場景太重：瀑布、岩窟、岩壁頂、濕地、棧道這幾區自己建的 InstancedMesh（石階、鐵鍊、崖松、蘆葦、木樁、山上的冷杉）
  // 以前不管在哪都整批畫。建好之後（有的零件是非同步載的，所以隔幾秒再掃幾次）一個個登記到 LOD：視野外、太遠太小的那幾個不畫
  const lodSweep = () => {
    for (const top of scene.children) {
      if (!['yosemite', 'cave', 'summit', 'streambed', 'wetlandProps', 'walkways'].includes(top.name)) continue
      top.traverse((m) => {
        if (!m.isInstancedMesh || m.count < 8 || m.userData.fullSphere || m.userData.noLod || m.isSkinnedMesh || m.instanceMatrix.usage === THREE.DynamicDrawUsage) return
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
        const bb = m.geometry.boundingBox; lodRegister([m], Math.max(0.3, bb.max.y - bb.min.y), [], { solid: true })
      })
    }
  }
  // 2026-11-12 記憶體分級（使用者：學校的電腦打不開）：照這台電腦的記憶體和顯示卡分三級——
  //   full（獨立顯卡、Apple M 系列，記憶體 8 GB 以上）：貼圖原尺寸、鳥全部在背景載完（原本的行為）
  //   mid（記憶體 8 GB 或一般顯卡）：貼圖最大 1024、只載 170 m 內的鳥（走近才載）
  //   lite（內顯、記憶體 4 GB 以下、手機）：貼圖最大 512、只載 110 m 內的鳥
  // 貼圖縮小＝畫到小的 canvas 換掉原圖（2048² 一張連 mipmap 佔 22 MB 顯示記憶體，縮到 1024 剩四分之一、512 剩十六分之一）。網址加 ?tier=full|mid|lite 可以強制
  const TIER = (() => {
    const q = new URLSearchParams(location.search).get('tier'); if (q === 'full' || q === 'mid' || q === 'lite') return q
    try { const sv = localStorage.getItem('birdpark.tier'); if (sv === 'full' || sv === 'mid' || sv === 'lite') return sv } catch {}   // 玩家在主畫面選的（沒選＝自動）
    let name = ''; try { const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) } catch {}
    const mem = navigator.deviceMemory ?? 8
    if (PHONE || TABLET || mem <= 4 ||   // 12-15 iPad 卡在 84%：Safari 不給記憶體／顯卡名稱，以前被判成 mid，顯示記憶體不夠
       /swiftshader|llvmpipe|software|basic render|intel|uhd|iris|hd graphics|mali|adreno|powervr|vega \d/i.test(name)) return 'lite'
    if (/apple m\d|rtx|gtx 1[06-9]|gtx 16|radeon rx|radeon pro|arc a/i.test(name) && mem >= 8) return 'full'
    return 'mid'
  })()
  window.__worldTier = TIER
  const TEXCAP = { full: 4096, mid: 1024, lite: 512 }[TIER], BIRD_RANGE = { full: 1e9, mid: 170, lite: 110 }[TIER]
  const capped = new WeakSet(), memStat = { tier: TIER, shrunk: 0, savedMB: 0 }
  // 12-15 平板／手機：鳥、手上的相機以外的貼圖（植物、石頭、地面、店）再縮到 256（iPad 顯示記憶體不夠，lite 還有 430 MB 貼圖）
  const ENVCAP = (PHONE || TABLET) && TIER === 'lite' ? 256 : TEXCAP
  const capOne = (t, cap) => {
    if (!t || !t.isTexture || capped.has(t) || t.isCompressedTexture || t.isDataTexture || t.isRenderTargetTexture || t.isCubeTexture) return
    const im = t.image; if (!im || !(im instanceof ImageBitmap || im instanceof HTMLImageElement || im instanceof HTMLCanvasElement)) return
    const w = im.width, h = im.height; if (!w || !h) return   // 還沒載完：下次掃到再處理
    capped.add(t); if (Math.max(w, h) <= cap) return
    const k2 = cap / Math.max(w, h), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k2)); c.height = Math.max(1, Math.round(h * k2))
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height)
    c.__cap = !(im instanceof HTMLCanvasElement)   // 原圖是靜態的（模型貼圖）：上傳後這張縮圖可以丟（freeTexCPU）；原圖是 canvas 的可能還會重畫，不能丟
    t.image = c; t.needsUpdate = true; im.close?.()
    memStat.shrunk++; memStat.savedMB += (w * h - c.width * c.height) * 4 * 1.33 / 1e6
  }
  const capTextures = (root = scene, cap = null) => {
    // 2026-12-17 使用者「記憶體在網頁要縮小」：電腦也把 2048 的粗糙度／陰影貼圖縮成 1024（顏色、凹凸不動；只影響反光的細節）
    if (TEXCAP >= 4096) { root.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) for (const k of ['roughnessMap', 'metalnessMap', 'aoMap']) if (m[k]) capOne(m[k], 1024) }); return }
    const walk = (o, c) => {
      if (c === ENVCAP && (o.isCamera || /_rig$/.test(o.name) || o.userData.bird)) c = TEXCAP   // 鳥、相機（手上拿的）近看：保留
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []
      for (const m of ms) for (const k in m) capOne(m[k], c)
      for (const ch of o.children) walk(ch, c)
    }
    walk(root, cap ?? (root === scene ? ENVCAP : TEXCAP))
  }
  // 2026-11-13 貼圖斜著看（石板路、地面、樹皮）不要糊：所有貼圖開到這張顯示卡能給的最大各向異性過濾（輕量等級 4 倍）。代價很小
  const ANI = TIER === 'lite' ? 4 : renderer.capabilities.getMaxAnisotropy(), aniDone = new WeakSet()
  const sharpen = (root = scene) => root.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const k in m) { const t = m[k]; if (t && t.isTexture && !aniDone.has(t) && !t.isRenderTargetTexture && !t.isDataTexture && t.anisotropy < ANI && t.minFilter !== THREE.NearestFilter) { aniDone.add(t); t.anisotropy = ANI; t.needsUpdate = true } } })
  // 2026-12-15 iPad 記憶體：貼圖送進顯示卡之後，網頁這邊還留著解開的那一份（ImageBitmap／縮圖 canvas，進場時約 185 MB，每多一隻鳥再 3 MB）。
  // 模型的貼圖不會再改 → 上傳完就把網頁這份丟掉，換成一張 2×2 的替身（萬一之後又被要求重傳，頂多變一塊灰，不會整個壞掉）。
  // 丟掉以後這張貼圖就不能從顯示卡卸掉再送回去了（gpubudget、evictBirds 看到 __freed 會跳過）。
  // 要確定：①同一張圖的每個 Texture（clone 出來、參數不同的會各傳一次）都已經上傳 ②連續兩輪都是同一版（沒有人還在改）
  const TEXFREE = LOWMEM && !/[?&]texfree=0/.test(location.search), texFreeStat = { n: 0, mb: 0 }, texStable = new WeakMap()
  let texStub = null
  // 鳥的貼圖另留一份壓縮檔、走遠連顯示卡那份也卸（?texblob=1 才開）。量過（tools/memwalk/walk4.js 走一圈）：顯示卡貼圖 362 → 297 MB，
  // 但 512² 的 PNG 一張 0.7 MB，84 隻鳥的壓縮檔自己就 68 MB——幾乎打平，還多了解碼和「先灰一下」的風險 → 預設關（貼圖上傳後釘在顯示卡裡）。
  // 之後要再省：改成失真小很多的格式（JPEG 約 0.1 MB）或離線轉 KTX2 才划算
  // 2026-12-18 使用者 iPad Air 5：「玩一玩會跳出說記憶體不夠」。量線上版走一圈：顯示卡貼圖 210 → 398 MB，多的全是鳥（一隻約 2.7 MB、載了就釘在顯示卡裡）。
  // 壓縮檔改成：不透明的圖存 JPEG（一張約 0.1 MB，PNG 是 0.7 MB）、有透明的才存 PNG → 划算了，省記憶體模式預設開（?texblob=0 關）
  const TEXBLOB = LOWMEM ? !/[?&]texblob=0/.test(location.search) : /[?&]texblob=1/.test(location.search)
  const texBlob = new WeakMap()   // 貼圖來源（Source）→ 壓縮的那一份（Blob）｜'pending'｜'fail'
  const getStub = () => { if (!texStub) { texStub = document.createElement('canvas'); texStub.width = texStub.height = 2; const c2 = texStub.getContext('2d'); c2.fillStyle = '#777'; c2.fillRect(0, 0, 2, 2); texStub.__freed = true } return texStub }
  const texStatic = (im) => !!im && !im.__freed && ((typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap) || (im instanceof HTMLCanvasElement && !!im.__cap))
  // 走遠的鳥、貼圖已經從顯示卡卸掉但網頁這邊原圖還在（還沒輪到 freeTexCPU 就走遠了）：壓一份 PNG 起來，原圖丟掉
  const pageOut = (x) => {
    const src = x.source, im = src.data; if (!TEXFREE || !TEXBLOB || !texStatic(im) || texBlob.get(src) === 'pending' || texBlob.get(src) === 'fail') return
    const done = (bl) => {
      if (!(bl instanceof Blob)) { texBlob.set(src, 'fail'); return }
      texBlob.set(src, bl)
      if (src.data !== im || (renderer.properties.has(x) && renderer.properties.get(x).__webglTexture !== undefined)) return   // 這段時間鳥回來、又送進顯示卡了：交給 freeTexCPU
      src.data = getStub(); src.__out = true; (src.__users ??= new Set()).add(x)
      if (im.close) im.close(); else im.width = im.height = 0
    }
    const bl = texBlob.get(src); if (bl instanceof Blob) { done(bl); return }
    texBlob.set(src, 'pending'); blobChain = blobChain.then(() => makeBlob(im)).then(done, () => texBlob.set(src, 'fail'))
  }
  const makeBlob = async (im) => {
    const w = im.width, h = im.height; if (!w || !h) return null
    const off = typeof OffscreenCanvas !== 'undefined', c = off ? new OffscreenCanvas(w, h) : document.createElement('canvas'); if (!off) { c.width = w; c.height = h }
    const cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0)
    let opaque = true; try { const d = cx.getImageData(0, 0, w, h).data; for (let k = 3; k < d.length; k += 4) if (d[k] < 250) { opaque = false; break } } catch { opaque = false }
    const type = opaque ? 'image/jpeg' : 'image/png', quality = opaque ? 0.92 : undefined
    const q = off ? await c.convertToBlob({ type, quality }) : await new Promise((r) => c.toBlob(r, type, quality))
    c.width = c.height = 0; if (q) { texBlobStat.n++; texBlobStat.mb += q.size / 1e6 } return q
  }
  const texBlobStat = { n: 0, mb: 0 }
  // 卸掉的鳥貼圖要用了（鳥回到附近、或圖鑑翻到這隻）：解開壓縮的那份、重新送進顯示卡。解開前那幾格畫的是 2×2 的替身（那時鳥在畫面上只有幾個像素）
  const texRestoring = new WeakSet(), texRestoreStat = { n: 0 }
  let blobChain = Promise.resolve()
  const restoreTex = (t) => {
    const src = t?.source; if (!src || !src.__out || texRestoring.has(src)) return
    const bl = texBlob.get(src); if (!(bl instanceof Blob)) return
    texRestoring.add(src)
    const flip = [...(src.__users ?? [t])].some((x) => x.flipY)   // 瀏覽器上傳 ImageBitmap 時不理 flipY → 要翻的在解碼時就翻好
    createImageBitmap(bl, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: flip ? 'flipY' : 'none' }).then((bm) => {
      texRestoring.delete(src); src.__out = false; src.data = bm; texRestoreStat.n++
      for (const x of src.__users ?? [t]) { x.dispose(); x.needsUpdate = true }   // dispose：中間如果已經拿替身送過一次（2×2），那個大小不能直接換成 512
    }, () => texRestoring.delete(src))
  }
  const freeTexCPU = () => {
    if (!TEXFREE) return 0
    capTextures(); sharpen()
    const bySrc = new Map(), props = renderer.properties
    const put = (t) => { if (!t || !t.isTexture || t.isRenderTargetTexture || t.isDataTexture || t.isCompressedTexture || t.isCubeTexture || t.isVideoTexture || t.isCanvasTexture || t.isDepthTexture) return; let a = bySrc.get(t.source); if (!a) bySrc.set(t.source, a = new Set()); a.add(t) }
    const cut = new Set()   // 鏤空貼圖（alphaTest 的 map）：拍照評分要查命中點透不透明（scoring.js alphaMask）→ 丟之前先把透明度存下來
    scene.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) { for (const k in m) put(m[k]); if (m.uniforms) for (const k in m.uniforms) put(m.uniforms[k]?.value); if (m.alphaTest > 0 && m.map?.isTexture) cut.add(m.map.source) } })
    // 鳥的貼圖另外留一份壓縮的（PNG，原圖的十分之一左右）：鳥走遠以後連顯示卡那份也卸掉，回來再解開送一次（見 evictBirds／restoreTex）
    const birdSrc = new Set()
    if (TEXBLOB) for (const bd of birds) if (bd.group && !bd.pending) bd.group.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) for (const k in m) { const t = m[k]; if (t && t.isTexture && bySrc.has(t.source)) birdSrc.add(t.source) } })
    let n = 0
    for (const [src, set] of bySrc) {
      const im = src.data; if (!im || im.__freed) continue
      const bitmap = typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap
      if (!bitmap && !(im instanceof HTMLCanvasElement && im.__cap)) continue
      let ok = true
      for (const t of set) { const tp = props.has(t) ? props.get(t) : null; const up = !!tp && tp.__webglTexture !== undefined && tp.__version === t.version; if (!up || texStable.get(t) !== t.version) ok = false; texStable.set(t, up ? t.version : -1) }
      if (!ok) continue
      if (birdSrc.has(src) || (TEXBLOB && im.width * im.height >= 65536)) {   // 12-18 不只鳥：256² 以上的場景貼圖也留壓縮檔，之後可以從顯示卡卸
        const bl = texBlob.get(src)
        if (bl === undefined) { texBlob.set(src, 'pending'); blobChain = blobChain.then(() => src.data === im && texStatic(im) ? makeBlob(im) : null).then((q) => texBlob.set(src, q ?? 'fail'), () => texBlob.set(src, 'fail')); continue }   // 排隊一張一張編（PNG 一張十幾毫秒），不擠在同一格
        if (bl === 'pending') continue
      }
      getStub()
      texFreeStat.n++; texFreeStat.mb += im.width * im.height * 4 / 1e6; n++
      let stub = texStub
      if (cut.has(src)) {   // 存 alpha（最多 256 px，跟 scoring.js alphaMask 同一個算法），掛在這張圖自己的替身上
        try {
          const k = Math.min(1, 256 / Math.max(im.width, im.height)), w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k))
          const cv = document.createElement('canvas'); cv.width = w; cv.height = h
          const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0, w, h)
          const d = cx.getImageData(0, 0, w, h).data, A = new Uint8Array(w * h); for (let i = 0; i < A.length; i++) A[i] = d[i * 4 + 3]
          cv.width = cv.height = 2; cx.fillStyle = '#777'; cx.fillRect(0, 0, 2, 2); cv.__freed = true; cv.__alpha = { w, h, A }; stub = cv
        } catch { continue }
      }
      src.__px = im.width * im.height
      src.data = stub                                     // 不動 version：three 不會重傳
      if (bitmap) im.close(); else im.width = im.height = 0
    }
    return n
  }
  for (const ms of [2500, 8000, 20000, 45000]) setTimeout(() => { lodSweep(); capTextures(); sharpen() }, ms)
  // 12-15 中間才載好的貼圖（店裡的相機、手、晚到的模型）也要在第一次畫之前縮：前兩分鐘每 3 秒掃一次
  if (TEXCAP < 4096) { let k = 0; const iv = setInterval(() => { capTextures(); if (++k > 40) clearInterval(iv) }, 3000) }
  setTimeout(() => lodInit({ renderer, sun, hemi }), 1500)   // 遠景替身：等場景建好、進場後才開始烘
  const walkRoot = buildWalkways(scene, walkKit)   // 2026-11-11 吊橋橋面、橋頭平台、巨木林木棧道（Blender 零件）
  // 2026-11-10 果樹上的鳥：在掃描的雀榕（不含葉子）上，從上往下打射線找「上面有空間、左右各一段差不多水平的直枝」，
  // 要在朝步道那一側、離地 2.2～3.4 公尺（鏡頭退到 6 公尺外，看起來比較平視）；枝的方向盡量跟鏡頭方向垂直（看得到鳥的側面）
  if (plantLib.figtree) {
    const geos = parts(plantLib.figtree).filter((q) => !/leaves/.test(q.mat.name)).map((q) => { const c = q.geo.index ? q.geo.toNonIndexed() : q.geo.clone(); for (const k of Object.keys(c.attributes)) if (k !== 'position') c.deleteAttribute(k); return c })
    const figMesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0)
    for (const f of FIG_FORCED.filter((q) => q.def && q.T)) {
      const T = f.T, base = T.p.y
      figMesh.matrix.compose(T.p, T.q, T.s); figMesh.matrixWorld.copy(figMesh.matrix)
      const hitsAt = (x, z, top) => { ray.set(new THREE.Vector3(x, top, z), DOWN); ray.far = top - base; return ray.intersectObject(figMesh, false) }
      let ta = null
      for (let k = 0; k < 72; k++) { const a = k / 72 * Math.PI * 2, td = alpineTrailDist(f.x + Math.sin(a) * 8, f.z + Math.cos(a) * 8); if (!ta || td < ta.td) ta = { a, td } }
      const toCam = new THREE.Vector3(Math.sin(ta.a), 0, Math.cos(ta.a))
      let best = null; const cands = []
      for (const [h0, h1] of [[2.2, 3.4], [2.2, 4.4], [1.8, 5.5]]) {   // 低的枝優先；這棵樹低處沒有合適的枝才往上找
      if (cands.length) break
      for (let r = 0.6; r <= 3.6; r += 0.2) for (let da = -1.1; da <= 1.1; da += 0.08) {
        const a = ta.a + da, x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r
        const hs = hitsAt(x, z, base + 7)
        for (let i = 0; i < hs.length; i++) {
          const h = hs[i], hy = h.point.y
          if (hy - base < h0 || hy - base > h1) continue   // 低一點：人眼 1.6 公尺往上看，枝越高越會擋住鳥的身體
          if (i > 0 && hs[i - 1].point.y < hy + 0.35) continue   // 頭上要有空間
          const n = h.face.normal.clone().transformDirection(figMesh.matrixWorld); if (Math.abs(n.y) < 0.5) continue
          // 從步道那邊的鏡頭看得到：鏡頭（站點外 3.8 公尺、人眼高）到鳥身上（枝上 8 公分）之間不能有這棵樹的枝幹擋住
          { const eye = new THREE.Vector3(x + toCam.x * 6, base + 1.6, z + toCam.z * 6), tgt = new THREE.Vector3(x, hy + 0.08, z), dv = tgt.clone().sub(eye)
            ray.set(eye, dv.clone().normalize()); ray.far = dv.length() - 0.02; if (ray.intersectObject(figMesh, false).length) continue }
          for (let j = 0; j < 12; j++) {
            const b = j / 12 * Math.PI, u = new THREE.Vector3(Math.cos(b), 0, Math.sin(b))
            let L = 0, slope = 0
            for (const d of [0.08, 0.16, 0.24, 0.32, 0.4]) {
              const ok = [1, -1].map((sg) => { const q = hitsAt(x + u.x * d * sg, z + u.z * d * sg, hy + 0.3)[0]; return q && Math.abs(q.point.y - hy) < 0.05 + 0.25 * d ? q.point.y - hy : null })
              if (ok[0] == null || ok[1] == null) break
              L = d; slope = (ok[0] - ok[1]) / (2 * d)
            }
            if (L < 0.16) continue
            const side = Math.abs(u.x * toCam.z - u.z * toCam.x)   // 1＝跟鏡頭方向垂直
            const score = L * 3 + side * 1.2 - Math.abs(da) * 0.6 - Math.abs(hy - base - 2.5) * 0.8 - Math.abs(slope) * 2
            cands.push({ score, x, z, y: hy, u, L, slope })
          }
        }
      }
      }
      // 分數高的先試：整個場景（石頭、別的樹…）也不能擋在鏡頭和鳥之間；雀榕自己的葉子、透明的東西不算
      cands.sort((p, q) => q.score - p.score)
      scene.updateMatrixWorld(true)
      // 只拿這棵樹附近 12 公尺內的東西來測（整個場景一起打射線太慢，載入會卡住）；草、花這種幾百上千株的 InstancedMesh 不算
      const nearObjs = []
      scene.traverse((o) => {
        if (!o.isMesh || !o.visible || o === figMesh) return
        const m = o.material; if (!m || Array.isArray(m) || m.transparent || /leaves/.test(m.name ?? '')) return
        if (o.isInstancedMesh && o.count > 300) return
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere()
        if (!o.isInstancedMesh) { const c = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld), r = o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis(); if (Math.hypot(c.x - f.x, c.z - f.z) > 12 + r) return }
        nearObjs.push(o)
      })
      for (const c of cands.slice(0, 60)) {
        const eye = new THREE.Vector3(c.x + toCam.x * 6, base + 1.6, c.z + toCam.z * 6), tgt = new THREE.Vector3(c.x, c.y + 0.08, c.z), dv = tgt.clone().sub(eye)
        ray.set(eye, dv.clone().normalize()); ray.far = dv.length() - 0.05
        const blk = ray.intersectObjects(nearObjs, false)[0]
        if (!blk) { best = c; break }
      }
      if (!best) { console.warn('fig perch not found', f.def.id); best = cands[0]; if (!best) continue }
      const def = f.def
      def.perch = 'fig'; def.spot = [best.x, best.z]; def.figDir = [best.u.x, best.u.z]; def.figLen = Math.max(0.08, best.L - 0.06); def.figSlope = best.slope
      def.view = THREE.MathUtils.radToDeg(ta.a); def.figCamH = base + 1.6 - best.y; def.lookY = 0.08; def.dist = 6
      const b = placeDef({ ...def, y: best.y }); b.def = def
      birds.push(b)
    }
  }
  // 2026-11-10 神木上的鳥：從步道那一側朝神木中心打一條射線，打到樹皮的那一點就是鳥的位置、法線朝外（鳥背貼著樹、肚子朝樹皮）
  {
    const S = giantSpots().find((q) => q.sacred)
    if (S) {
      globalThis.__sacredTree = { x: S.x, z: S.z, y: S.y, D: S.D }   // 2026-11-18 茶腹鳾沿樹幹爬（flight.js nutSetup）
      scene.updateMatrixWorld(true)
      let best = null
      for (let k = 0; k < 72; k++) { const a = k / 72 * Math.PI * 2, td = alpineTrailDist(S.x + Math.sin(a) * 9, S.z + Math.cos(a) * 9); if (!best || td < best.td) best = { a, td } }
      for (const def of BIRDS.filter((d) => d.perch === 'sacred' && !d.cliffRay)) {
        const a = best.a + (def.sacredTurn ?? 0), hy = S.y + 0.3 + (def.sacredH ?? 2.4)
        const ray = new THREE.Raycaster(new THREE.Vector3(S.x + Math.sin(a) * 12, hy, S.z + Math.cos(a) * 12), new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a)), 0, 12)
        const hit = ray.intersectObject(giants.group ?? scene, true).find((h) => Math.hypot(h.point.x - S.x, h.point.z - S.z) < S.D)
        if (!hit) continue
        const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(Math.sin(a), 0, Math.cos(a))
        n.y = 0; n.normalize()
        def.spot = [hit.point.x, hit.point.z]; def.normal = [n.x, n.z]; def.view = THREE.MathUtils.radToDeg(best.a)   // 鏡頭還是在步道那一側；鳥繞到樹幹側邊（sacredTurn），看得到側面而不是只看到背
        const b = placeDef({ ...def, y: hit.point.y }); b.def = def
        birds.push(b)
      }
    }
  }
  // 2026-11-13 Pass 1D：岩壁上的鳥（def.cliffRay＝[x, y, z0]：從 z0 往 +z 打一條水平射線，打到岩壁網格 cliffFace 的那一點）
  // 黑雨燕（perch 'sacred' 直立）：直接貼在岩面上；遊隼（perch 'ground'）：岩面前長出一塊 1.6 m 寬、0.9 m 深的天然岩架讓牠站
  {
    const face = scene.getObjectByName(XG_ON ? 'xiangu' : 'cliffFace')
    const hitN = (h) => h.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(h.object.matrixWorld))   // 仙谷的模型是壓扁存的（每塊各自縮放）
    if (face) {
      scene.updateMatrixWorld(true)
      for (const def of BIRDS.filter((d) => d.cliffRay)) {
        const [rx, ry, rz] = def.cliffRay
        // 岩面不是平的（頁岩凹槽、上面懸出的岩簷、凹洞裡的掃描岩片）：鳥身那 1.2 m 高度範圍內每 0.2 m 打一條，取最前面那一點，鳥才不會躲在岩簷底下
        const solids = [face, scene.getObjectByName('cave')].filter(Boolean)
        const cast = (y) => new THREE.Raycaster(new THREE.Vector3(rx, y, rz), new THREE.Vector3(0, 0, 1), 0, 40).intersectObjects(solids, true).find((h) => h.object.isMesh && !h.object.material.transparent)
        const hit = cast(ry)
        if (!hit) continue
        let zFront = hit.point.z
        for (let dy = 0.2; dy <= 1.21; dy += 0.2) { const h2 = cast(ry + dy); if (h2 && Math.abs(h2.point.z - hit.point.z) < 3) zFront = Math.min(zFront, h2.point.z) }
        const back = hit.point.z - zFront   // 鳥站的地方比上面的岩面凹進去多少
        const n = hit.face ? hitN(hit) : new THREE.Vector3(0, 0, -1)
        n.y = 0; if (n.lengthSq() < 1e-4) n.set(0, 0, -1); n.normalize(); if (n.z > 0) n.negate()   // 朝外（往 -z）
        if (def.perch === 'sacred') {
          if (back > 0.15) continue   // 貼壁的鳥：那一點上面還有東西擋著，就不擺（設定的點要選平的岩面）
          def.spot = [hit.point.x, hit.point.z]; def.normal = [n.x, n.z]
          const b = placeDef({ ...def, y: hit.point.y }); b.def = def; birds.push(b)
        } else {
          if (def.nest) {
            // 2026-11-15 使用者（巢的特寫照片）「巢是懸空沒對齊，巢用 Blender 做好看的」：以前是一個圓環＋一片圓板浮在岩面前、底下一顆變形球當平台，三樣各算各的高度 →
            // 改用 tools/make-swift-nest.py 的模型：岩縫平台的原點＝頂面靠牆那條邊，直接對到射線打到的岩面；苔蘚杯坐在平台頂面上、離牆 0.11 m；鳥坐在杯裡
            const VERN = new URL(import.meta.url).searchParams.get('v') ?? ''
            const NEST_KIT = (NEST_KIT_P ??= new GLTFLoader().loadAsync(`models/props/swift_nest.glb?v=${VERN}`).then((gl) => { const K = {}; gl.scene.traverse((o) => { if (o.isMesh) { if (o.geometry.attributes.color_1) o.geometry.setAttribute('color', o.geometry.attributes.color_1); o.material.vertexColors = true; o.material.side = THREE.DoubleSide; if (o.name === 'swift_nest') { const c = o.geometry.attributes.color; for (let i = 0; i < c.count; i++) { const l = (c.getX(i) + c.getY(i) + c.getZ(i)) / 3; c.setXYZ(i, lerp3(c.getX(i), l * 1.15, 0.65), lerp3(c.getY(i), l * 1.0, 0.65), lerp3(c.getZ(i), l * 0.7, 0.65)) } o.material.roughness = 0.75 }   /* 巢：照片看起來太綠太飽和 → 往濕的苔褐色拉（真的黑雨燕巢多半是深褐） */ o.castShadow = o.receiveShadow = true; K[o.name] = o } }); return K }).catch((e) => { console.warn('swift nest', e); return null }))
            const swiftNest = (hx, hy, hz, nrm, k) => {
              // 岩面不平：巢那 0.4 m 高的範圍內打幾條射線，平台的背面貼在「最凸出來」的那一點，杯子和鳥才不會埋進凸出來的岩面裡
              for (let dy = -0.1; dy <= 0.31; dy += 0.1) { const q = new THREE.Raycaster(new THREE.Vector3(hx + nrm.x * 3, hy + dy, hz + nrm.z * 3), new THREE.Vector3(-nrm.x, 0, -nrm.z), 0, 6).intersectObjects(solids, true).find((h) => h.object.isMesh && !h.object.material.transparent); if (q) { const t = (q.point.x - hx) * nrm.x + (q.point.z - hz) * nrm.z; if (t > 0 && t < 1.2) { hx += nrm.x * t; hz += nrm.z * t } } }
              const yaw = Math.atan2(nrm.x, nrm.z), g2 = new THREE.Group(); g2.position.set(hx, hy, hz); g2.rotation.y = yaw; g2.name = 'swiftNest'; scene.add(g2)
              NEST_KIT.then((K) => { if (!K?.swift_ledge || !K.swift_nest) return; const l = K.swift_ledge.clone(); l.material = face.material ?? face.userData.wallM; l.scale.setScalar(1 + 0.15 * k);   /* 平台用岩壁同一個材質：顏色、紋理跟岩面接得起來 */ g2.add(l); const nn = K.swift_nest.clone(); nn.position.set(0, 0, 0.11); nn.rotation.y = 0.6 * k; g2.add(nn) })
              return { x: hx + nrm.x * 0.11, y: hy + 0.06, z: hz + nrm.z * 0.11 }
            }
            const nW = n.clone(); const mainN = swiftNest(hit.point.x, hit.point.y, hit.point.z, nW, 0)
            def.spot = [mainN.x, mainN.z]
            const b = placeDef({ ...def, y: mainN.y }); b.def = def; birds.push(b)
            if (def.colony) {
              def.colonySpots = []
              def.colony.forEach(([cx, cy, cz], ci) => {
                const h = new THREE.Raycaster(new THREE.Vector3(cx, cy, cz), new THREE.Vector3(0, 0, 1), 0, 40).intersectObjects(solids, true).find((q) => q.object.isMesh && !q.object.material.transparent); if (!h) return
                const n2 = h.face ? hitN(h) : new THREE.Vector3(0, 0, -1); n2.y = 0; if (n2.lengthSq() < 1e-4) n2.set(0, 0, -1); n2.normalize(); if (n2.z > 0) n2.negate()
                const sp = swiftNest(h.point.x, h.point.y, h.point.z, n2, ci + 1)
                def.colonySpots.push({ x: sp.x, y: sp.y, z: sp.z })
              })
            }
          } else {
            const ledge = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), face.material ?? face.userData.wallM)
            { const P = ledge.geometry.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const k = 1 + 0.1 * Math.sin(v.x * 7.1 + v.z * 5.3) * Math.cos(v.y * 6.2) + 0.05 * Math.sin(v.x * 17.0 - v.y * 13.0); if (v.y > 0) v.y *= 0.25 + 0.05 * Math.sin(v.x * 9.0); P.setXYZ(i, v.x * k, v.y * k, v.z * k) } ledge.geometry.computeVertexNormals() }
            { const P = ledge.geometry.attributes.position, c = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const k = 0.36 + 0.05 * Math.sin(i * 12.9898); c[i * 3] = k * 1.1; c[i * 3 + 1] = k; c[i * 3 + 2] = k * 0.85 } ledge.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)) }   // 岩壁材質吃頂點色：沒給會全黑
            const ls = def.nest ? 0.32 : 1   // 雨燕只要一個小小的岩縫平台
            const dz = (0.55 + back / 2) * (def.nest ? 0.6 : 1)   // 岩架從岩壁裡一直伸到上面岩簷的前緣外面
            ledge.scale.set(0.85 * ls, 0.6 * ls, dz); ledge.rotation.y = Math.atan2(n.x, n.z)
            ledge.position.set(hit.point.x, hit.point.y - 0.02 + (def.nest ? 0.13 - 0.15 * ls - 0.06 : 0), def.nest ? zFront - 0.2 + dz * 0.55 : hit.point.z - dz + 0.35);   /* 2026-11-15 雨燕的巢台：以前往外伸過鳥，從石階往上看整隻被台子底下擋住 → 前緣只到鳥腳下、低 6 cm */ ledge.castShadow = ledge.receiveShadow = true; ledge.name = 'falconLedge'; scene.add(ledge)
            def.spot = [hit.point.x, zFront - (def.nest ? 0.2 : 0.4)]
            const b = placeDef({ ...def, y: hit.point.y + 0.13 }); b.def = def; birds.push(b)
          }
        }
      }
    }
  }
  // 2026-12-15 使用者 iPad：「走一走會再跳出讀取」「後來顯示記憶體不夠」。量了（平板模式走開放區一圈）：顯示記憶體 468 MB → 890 MB——
  // 鳥走近才載入、載了就永遠留在顯示卡裡（每隻貼圖 3 MB＋模型 2 MB，19 隻 → 84 隻）。Safari 超過上限就把分頁砍掉重載。
  // 低記憶體模式：走遠、已經藏起來一陣子的鳥，把牠的貼圖和模型從顯示卡卸掉（網頁這邊的資料留著，下次畫到 three 會自己再送一次）。
  // 同一種鳥共用模型／貼圖：只要還有一隻在附近或正在畫，就不卸。
  let evictT = 0, memT = 0
  const PROG_AGE = 300e3   // 著色器程式超過 5 分鐘沒用到就收（白天／晚上、晴天／下雨各有一批，換了以後舊的一批不用留）
  const EVICT = LOWMEM && !/[?&]evict=0/.test(location.search)   // ?evict=0：關掉，對照用
  // 顯示記憶體預算（gpubudget.js）：走過越多地方、留在顯示卡裡的模型貼圖越多 → 超過預算就卸掉最久沒畫到的。?gpubudget=數字（MB）可以改、0＝關
  const gpuQ = new URLSearchParams(location.search).get('gpubudget'), gpuTrack = /[?&]gputrack=1/.test(location.search)   // gputrack=1：只記帳不卸（量用）
  // 2026-12-16 一株都不畫的批次（InstancedMesh.count＝0：整批被距離／遮擋規則藏掉的樹、蕨、石頭、步道板）直接跳過。
  // three 遇到這種物件還是會把著色器、整批 uniform、頂點設定全部換好，最後才發現 0 株、什麼都沒畫——
  // 量到公園裡每格約 1,080 次「準備畫」裡有 450～490 次是這種空跑（tools/memwalk/callsby.js）。跳過不影響畫面（本來就沒畫）。?zeroskip=0 對照。
  if (new URLSearchParams(location.search).get('zeroskip') !== '0') {
    const rbd0 = renderer.renderBufferDirect
    renderer.renderBufferDirect = function (camera, sc, geometry, material, object, group) {
      if (object.isInstancedMesh === true && object.count === 0) return
      return rbd0.call(this, camera, sc, geometry, material, object, group)
    }
  }
  const gpuMB = gpuTrack ? 1e9 : gpuQ != null ? +gpuQ : (EVICT ? GPU_BUDGET_MB : 0)
  const gpuBudget = gpuMB > 0 ? createGpuBudget(renderer, { budgetMB: gpuMB, onMissing: (t) => restoreTex(t), keepTex: (t) => TEXFREE && texStatic(t.image), canPage: (t) => TEXBLOB && texBlob.get(t.source) instanceof Blob, onPage: (t) => { const src = t.source; src.__out = true; (src.__users ??= new Set()).add(t) } }) : null   // onMissing：畫到一張已經卸掉的鳥貼圖（任何場景，包含圖鑑）→ 馬上去拿回來
  const EVICT_D = 125, EVICT_WAIT = 8, evictStat = { out: 0, back: 0 }
  const birdRes = (b, geos, texs) => b.group.traverse((o) => {
    if (o.geometry) geos.add(o.geometry)
    for (const m of o.material ? [].concat(o.material) : []) for (const k in m) { const v = m[k]; if (v && v.isTexture && !v.isRenderTargetTexture) texs.add(v) }
  })
  function evictBirds(t) {
    const keepG = new Set(), keepT = new Set(), far = []
    for (const b of birds) {
      if (b.pending || !b.group) continue
      const d = b.target.distanceTo(camera.position), hidden = b.shown === false && !b.warm
      if (!hidden || d < EVICT_D - 15) { if (b.gpuOut) { b.gpuOut = false; evictStat.back++; b.group.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) for (const k in m) { const v = m[k]; if (v && v.isTexture && v.source.__out) restoreTex(v) } }) } }
      if (!hidden) b.hidT = null
      else if (b.hidT == null) b.hidT = t
      if (hidden && d > EVICT_D && t - b.hidT > EVICT_WAIT) { if (!b.gpuOut) far.push(b) } else birdRes(b, keepG, keepT)
    }
    if (!far.length) return
    const outG = new Set(), outT = new Set()
    for (const b of far) { birdRes(b, outG, outT); b.gpuOut = true; evictStat.out++ }
    for (const g of outG) if (!keepG.has(g)) g.dispose()
    for (const x of outT) {
      if (keepT.has(x)) continue
      if (!x.image?.__freed) { x.dispose(); pageOut(x); continue }   // 網頁這邊還有原圖：先卸顯示卡那份（three 下次畫到自己會再送），原圖壓成 PNG 後丟掉
      const src = x.source; if (!(texBlob.get(src) instanceof Blob)) continue   // 原圖已經丟掉、又沒有壓縮的那份：送不回去，不能卸
      src.__out = true; (src.__users ??= new Set()).add(x); x.dispose()
    }
  }
  // 串流載入：還沒有模型的鳥（pending）一隻隻補上——每次挑離鏡頭最近的，三個下載並行；載到就蓋、通知遊戲（驚飛、出沒時段要接上）
  const streamState = { total: 0, left: 0, done: null }
  function streamBirds({ onReady, late } = {}) {
    const pend = birds.filter((b) => b.pending), busy = new Set()
    streamState.total = streamState.left = pend.length
    // 2026-11-12 使用者：稀有的鳥讀完再飛進來——late(b) 的鳥排在最後（附近 40 m 內的普通鳥都載完才輪到），載好由遊戲那邊讓牠飛進場
    const next = () => { let best = null, bd = BIRD_RANGE; for (const b of pend) { if (busy.has(b)) continue; const d0 = b.target.distanceTo(camera.position); if (d0 >= BIRD_RANGE) continue; const d = d0 + (late?.(b) ? 400 : 0); if (!best || d < bd) { bd = d; best = b } } return best }   // mid／lite：只載 BIRD_RANGE 內的，走近才載
    const finishOne = async (b) => {
      for (let k = 0; k < 6 && b.pending; k++) {
        await Promise.all(modelsFor(b.def.id).map(ensureModel))
        if (b.need) await ensureModel(b.need)
        if (b.need && modelFailed(b.need)) { console.warn('[stream] 缺模型，這隻鳥不會出現', b.def.id, b.need); return false }
        await new Promise((r) => setTimeout(r, 0))   // 讓出一格再蓋（複製骨架、算大小要幾十毫秒）
        try { b.finish() } catch (e) { if (!(e instanceof MissingModel)) { console.error('[stream]', b.def.id, e); return false } b.need = e.model }
      }
      if (b.pending) return false
      // 2026-11-20 卡頓：以前編譯丟到背景就馬上顯示，第一次畫到時著色器還沒編好／貼圖還沒上傳 → 那一格卡 60～600 ms。
      // 改成：先藏著，等著色器編好、貼圖一張一張（每張讓出一格）上傳到顯示卡，才讓牠出現
      b.warm = true; b.shown = false; for (const m of b.built.birds ?? [b.built]) for (const ch of m.obj.children) ch.visible = false
      try { await renderer.compileAsync?.(b.group, camera, scene) } catch {}
      capTextures(b.group)
      { const texs = new Set(); b.group.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) for (const k in m) { const t = m[k]; if (t && t.isTexture && !t.isRenderTargetTexture) texs.add(t) } })
        for (const t of texs) { try { renderer.initTexture(t) } catch {} await new Promise((r) => setTimeout(r, 16)) } }
      b.warm = false; b.shown = undefined; b.revealWait = true   // 2026-11-20 Threads 玩家建議：載好時玩家正看著那裡就先不出現，等轉開或很小再出現（不會「蹦」出來）
      return true
    }
    const inRange = () => pend.filter((b) => b.target.distanceTo(camera.position) < BIRD_RANGE).length
    const work = async () => { while (pend.length) { const b = next(); if (!b) { streamState.left = inRange(); await new Promise((r) => setTimeout(r, 1200)); continue } busy.add(b); const ok = await finishOne(b); pend.splice(pend.indexOf(b), 1); busy.delete(b); streamState.left = inRange(); if (ok) { capTextures(b.group); onReady?.(b) } } }
    streamState.done = Promise.all([work(), work(), work()]).then(() => { streamState.left = 0 })
    return streamState.done
  }
  let fogIn = 0, climateNow = null; const _fogW = new THREE.Color()   // 2026-11-16 溫度露點差的霧（climate.js）
  const _forestFog = new THREE.Color()   // 阿里山／紅杉林那種巨木林帶（步道中段）   // 右邊岔路上去的營地（三頂帳篷＋營火）
  const halls = COAST_ON ? createHalls({ scene, sun, halls: [createCoast({ scene })] }) : { tick() {}, prebuild: async () => {}, halls: [], mode: 'D' }
  const birdStops = birds.filter((b) => !b.def.extra).map((b) => ({
    bird: b, title: b.def.name, nick: b.def.nick, sci: b.def.sci, tag: b.def.where, text: b.def.intro, facts: b.def.facts,
    pos: b.cam, target: b.target,
  }))
  // 地上的鳥：空地要大到鏡頭那邊也沒有花草擋在最前面
  const reserve = [...birds.map((b) => ({ x: b.def.spot[0], z: b.def.spot[1], r: b.def.perch === 'branch' ? 4 : Math.max(2.6, (b.def.dist ?? 0) + 0.8) })), ...extraReserve]
  await step(0.8)
  const flora = buildFlora(scene, plantLib, { stopsFor: (h) => [...buildStops(h), ...birdStops], reserve, woodKit: hideKit })
  // 山體換成真實岩石貼圖（借 rock_face_02 的顏色＋法線），頂點色負責苔蘚／暗部
  {
    let src = null
    plantLib.rockface_b.traverse((o) => { if (o.isMesh) src = o.material })
    const m = mountain.material
    const rep = (t) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(2.2, 1.6); c.needsUpdate = true; return c }
    m.map = rep(src.map); m.normalMap = rep(src.normalMap); m.normalScale.set(1.4, 1.4)
    m.bumpMap = null
    m.color.setScalar(1.35)
    wetify(m, { dark: 0.4, rough: 0.35 })   // 下雨岩壁變濕變亮
    m.needsUpdate = true
  }
  // 山頂雲霧
  const clouds = []
  {
    const tex = softDotTex()
    for (let i = 0; i < 26; i++) {
      const m = new THREE.SpriteMaterial({ map: tex, color: 0xf4f8f8, transparent: true, opacity: 0.22 + Math.random() * 0.12, depthWrite: false, fog: true })
      const s = new THREE.Sprite(m)
      const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 16
      s.position.set(MTN.x + Math.cos(a) * r, 22 + Math.random() * 14, MTN.z + Math.sin(a) * r)
      const k = 10 + Math.random() * 14
      s.scale.set(k, k * 0.55, 1)
      s.userData = { a, r, speed: 0.01 + Math.random() * 0.02, y: s.position.y, ph: Math.random() * 6, op0: m.opacity }
      s.renderOrder = 6
      scene.add(s)
      clouds.push(s)
    }
  }

  const cloudSea = createCloudSea(scene, { sun })   // 山區下面的雲海（爬到雲層上面才看得到）
  const time = night ? buildNight(scene, flora, { sun, hemi, renderer, skyMat, clouds, camera }) : null
  const weather = createWeather({ scene, camera, sun, hemi, renderer, time })   // 天氣：預設晴天、不自己變；遊戲（game/main.js）打開自動換

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    // 手機直立時畫面窄，視角放寬一點
    camera.fov = camera.aspect < 0.8 ? 68 : 55
    camera.updateProjectionMatrix()
  }
  addEventListener('resize', resize)
  resize()

  // 池面的水紋：隨機的地方冒一圈（魚浮上來、蟲碰到水面），偶爾一次冒兩三圈
  let nextRipple = 0
  function pondRipples(t) {
    if (t < nextRipple) return
    nextRipple = t + 0.35 + Math.random() * 0.9
    const n = Math.random() < 0.2 ? 3 : 1
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.85
    const x = POOL.x + Math.cos(a) * r * POOL.rx, z = POOL.z + Math.sin(a) * r * POOL.rz
    for (let i = 0; i < n; i++) ripple(x + (Math.random() - 0.5) * 0.4 * i, z + (Math.random() - 0.5) * 0.4 * i, 0.5 + Math.random() * 0.8)
  }

  // 地面的霧（2026-11-07）：晚上、清晨才出現（mistLevel），貼著花園地面一層層慢慢飄；白天完全看不到。
  // 霧團本身不受光：顏色跟著天色變暗，不然晚上會像一團團發光的東西
  const groundMist = []
  {
    const tex = softDotTex()
    let n = 0
    for (let k = 0; k < 800 && n < 110; k++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()), x = Math.cos(a) * r * 70, z = Math.sin(a) * r * 52
      if (!insideGarden(x, z, 0.92) || poolQ(x, z) < 1.1 || Math.hypot(x - MTN.x, z - MTN.z) < 14) continue
      const m = new THREE.SpriteMaterial({ map: tex, color: 0xeef3f3, transparent: true, opacity: 0, depthWrite: false, fog: true })
      const sp = new THREE.Sprite(m), sz = 10 + Math.random() * 12
      sp.scale.set(sz, sz * 0.32, 1); sp.renderOrder = 6; sp.visible = false
      sp.userData = { x, z, y: terrainHeight(x, z) + 0.4 + Math.random() * 0.9, sz, op: 0.55 + Math.random() * 0.35, ph: Math.random() * 6, v: 0.15 + Math.random() * 0.2 }
      scene.add(sp); groundMist.push(sp); n++
    }
  }
  // 每格：風、水、鳥（只更新鏡頭附近的，骨架動畫很吃 CPU）、水霧、雲
  const _sd = new THREE.Vector3()
  let autoLodT = 0, tinyT = 0, zoneT = 0, zoneHidden = false, occT = 0
  const _occP = new THREE.Vector3()
  const _bp = new THREE.Vector3()
  function tick(t, dt, { phone = false } = {}) {
    if ((autoLodT += dt) > 2.5) { autoLodT = 0; if (lodAutoRegister(scene)) shadows.dirty(); if (!/nobatch/.test(location.search) && staticBatch(scene)) shadows.dirty() }   // 2026-11-14 FPS：不會動的同材質網格合併（batch.js）   // 2026-11-14 FPS：沒登記 LOD 的石頭、岩廊牆、石橋…自動登記（lod.js）
    camera.getWorldPosition(_occP); occUpdate(_occP)
    lodUpdate(camera)
    bigLodTick(scene, camera, dt, renderer.domElement.height)
    if ((occT += dt) > 0.1) { occT = 0; if (occObjects(scene)) shadows.dirty() }   // 2026-11-17 紅杉屏障後面整組看不到的東西（occlude.js）
    // 2026-11-15 使用者「瀑布這裡的效能，不減美術、提高 FPS」：
    // 1. 鏡頭在瀑布峽谷裡（石階、凹洞、兩層岩廊）時，四面是岩壁：花園池塘、東邊濕地、濕地道具、草鴞巢那幾組根本看不到（7 個視角逐像素比對，差異跟兩格之間的雜訊一樣）→ 不畫
    // 2. 鳥：畫面上小於 1 像素（照目前鏡頭的視角＝變焦算）就不畫（以前整個公園 70 多隻每格都畫，峽谷裡一格省 0.3～0.9 ms）
    if ((zoneT += dt) > 0.25) {
      zoneT = 0
      const cp = camera.position, inGorge = cp.x > 183 && cp.x < 217 && cp.z > 83 && cp.z < 107 && cp.y > 26 && cp.y < 60
      if (inGorge !== zoneHidden) { zoneHidden = inGorge; for (const nm of ['east', 'wetlandProps', 'pondLife', 'grassOwlNest']) { const o = scene.getObjectByName(nm); if (o && o.parent === scene) o.visible = !inGorge } }
      const pxK = (renderer.domElement.height / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
      for (const b of birds) { const gq = b.group; if (!gq) continue; gq.getWorldPosition(_bp); const r = (b.def.H ?? 0.35) * 0.8 * pxK / Math.max(1, _bp.distanceTo(cp)); const tiny = r < 1.0; if (tiny !== !!gq.userData.pxOff) { gq.userData.pxOff = tiny; gq.traverse((o) => { if (tiny) o.layers.disable(0); else o.layers.enable(0) }) } }
    }
    if ((tinyT += dt) > 0.2) { for (const b of birds) { if (b.group) b.group.userData.bird = true; for (const m of b.built?.birds ?? [b.built]) { if (m?.obj) m.obj.userData.noMerge = true; if (m?.walker?.radius <= 0.02 && m.walker.avoid !== stayPut) { m.walker.avoid = stayPut; m.walker.goal = null } } }   /* 鳥本身不合併（batch.js），鳥棲樹可以 */ tinyCull(scene, camera, tinyT); tinyT = 0 }   // 2026-11-14 FPS：遠處的小東西不畫（lod.js）
    halls.tick(t, dt, camera)
    if (halls.mode.endsWith('D')) {   // 陰影範圍跟著玩家（在館內時由 halls.js 指定館的中心）
      const gx = Math.round(camera.position.x / 24) * 24, gz = Math.round(camera.position.z / 24) * 24
      if (sun.target.position.x !== gx || sun.target.position.z !== gz) {
        _sd.subVectors(sun.position, sun.target.position)
        sun.target.position.set(gx, 0, gz); sun.position.copy(sun.target.position).add(_sd)
      }
    }
    alpine.animate(t, dt, camera)
    windUniforms.uTime.value = t
    waterTime.value = t
    pondRipples(t)
    foliageTime.value = t
    // 2026-11-10 玩家回饋「好卡」：每隻鳥的模型 3～4 萬個三角形，以前遠到只剩一個點也照畫（一個畫面幾百萬個三角形）。
    // 在畫面上不到 3 像素高的鳥不畫（照鏡頭焦距算：長鏡頭拉近時遠的鳥照樣畫出來）；藏的是鳥底下那層，不跟驚飛、出現時段的開關打架
    const pxK = renderer.domElement.clientHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))
    // 2026-11-14 使用者「用最遠的鏡頭，鳥不會動，要走近一點才動」：以前 70 m 外一律不更新動作 → 長鏡頭看得到卻是定格的。
    // 改成：70 m 內照舊；70 m 外，在畫面裡（視野 1.2 倍內）的鳥照「看起來多近」算（距離 ÷ 變焦倍率 < 70 m 就動）——只多算看得到的那幾隻
    const zoomK = Math.tan(THREE.MathUtils.degToRad(27.5)) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), cosV = Math.cos(THREE.MathUtils.degToRad(Math.min(80, camera.fov * 0.6 * Math.max(1, camera.aspect))))
    camera.getWorldDirection(_camFwd)
    for (const b of birds) {
      const d = b.target.distanceTo(camera.position), px = (b.size ?? 0.3) * pxK / Math.max(d, 0.1)
      if (b.revealWait && !(px > 8 && _camTo.subVectors(b.target, camera.position).dot(_camFwd) > d * cosV)) b.revealWait = false   // 不在畫面裡、或小到看不出來 → 可以出現了
      const show = !b.warm && !b.revealWait && px > 3
      if (b.shown !== show) { b.shown = show; for (const m of b.built.birds ?? [b.built]) for (const ch of m.obj.children) ch.visible = show }
      const near = d < 70 || (zoomK > 1.05 && show && d / zoomK < 70 && _camTo.subVectors(b.target, camera.position).dot(_camFwd) > d * cosV)
      if (!b.absent && near) b.update(t, dt, phone)
    }
    if (EVICT && (evictT += dt) > 2) { evictT = 0; evictBirds(t) }
    gpuBudget?.update()
    if (LOWMEM && (memT += dt) > 6) { memT = 0; freeTexCPU(); if (document.getElementById('loading')?.classList.contains('done')) gpuBudget?.sweepPrograms(PROG_AGE, scene) }
    water.mist.update(dt, camera)
    time?.tick(t, dt)
    cloudSea.tick(t, camera, { day: dayLight.value, fog: fogIn })
    camp.tick(t, dt, { day: dayLight.value })
    pondLife.tick(t, dt, camera)
    yose.tick(t); xiangu?.tick(t, camera); garden8?.tick(t, camera)
    streambedTick(t)
    giants.tick(t, camera, { day: dayLight.value })
    weather.tick(t, dt)
    {
      // 走進巨木林：樹冠把天空遮住，林下比較暗、帶一點藍綠色的霧（天氣每格都會把燈光重設，所以這裡乘上去不會累積）
      xgK.tick(camera.position.x, camera.position.z, dt)
      const fk = giants.inside(camera) * (1 - xgK.value)
      if (fk > 0.001) {
        hemi.intensity *= 1 - 0.42 * fk
        scene.environmentIntensity *= 1 - 0.5 * fk
        scene.fog.density *= 1 + 0.9 * fk
        const l = scene.fog.color.r * 0.3 + scene.fog.color.g * 0.5 + scene.fog.color.b * 0.2
        scene.fog.color.lerp(_forestFog.setRGB(l * 0.62, l * 0.78, l * 0.72), 0.6 * fk)
      }
    }
    if (time) {   // 只有遊戲有時鐘；導覽頁（index.html）固定白天、不起霧
      // 2026-11-16 溫度露點差起霧（climate.js）：用玩家腳下的「真實海拔」算氣溫、露點；兩者接近就起霧。
      // 霧只在山區，紅杉林裡最濃（林下濕、風小）。濃度直接換算成能見度：FogExp2 在 1.73/(密度×山區倍數) 公尺處遮掉 95%
      const cp = camera.position, gy = xgDomain(cp.x, cp.z) ? cp.y - 1.65 : inAlpine(cp.x, cp.z) ? alpineHeight(cp.x, cp.z) : terrainHeight(cp.x, cp.z)
      const c = climateNow = climateAt(elevationOf(gy), time.hour, { rain: weatherU.rain.value, sunny: weatherU.sunny.value })
      const savE = Math.hypot((cp.x - 430) / 165, (cp.z - 145) / 125)   // 2026-11-17 稀樹草原、三角洲沒有山區的霧（跟 fogzone.js 同一個橢圓）
      const F = c.fog * (inAlpine(cp.x, cp.z, -4) ? (0.35 + 0.65 * giants.inside(camera)) * (1 - 0.8 * xgK.value) : 0) * THREE.MathUtils.smoothstep(savE, 0.85, 1.15)
      fogIn = THREE.MathUtils.damp(fogIn, F, 0.8, dt)   // 走進、走出霧區慢慢變（不會一步就白掉）
      if (fogIn > 0.002) {
        const zone = THREE.MathUtils.smoothstep(cp.x, 62, 92), mult = 1 + zone * (1.3 + 3.0 * Math.exp(-Math.max(cp.y - 1, 0) / 8))
        const want = 1.73 / (Math.max(c.vis, 22) * mult)
        scene.fog.density = Math.max(scene.fog.density, THREE.MathUtils.lerp(scene.fog.density, want, Math.min(1, fogIn * 1.15)))
        const day = dayLight.value, g = 0.06 + 0.74 * Math.min(1, day * 1.3)
        _fogW.setRGB(g * 0.95, g * 0.98, g)   // 霧本身被天光照亮：白天灰白、清晨偏冷、晚上暗
        scene.fog.color.lerp(_fogW, Math.min(1, fogIn * 1.2))
        sun.intensity *= 1 - 0.8 * fogIn   // 霧把直射陽光散掉：影子變淡
        hemi.intensity *= 1 - 0.15 * fogIn
      }
      skyMat.uniforms.uFogIn.value = Math.min(1, fogIn * 1.3); skyMat.uniforms.uFogCol.value.copy(scene.fog.color)
    }
    {
      const mk = mistLevel.value, tint = 0.035 + 0.965 * Math.min(1, dayLight.value * 1.4) ** 1.6, cp = camera.position   /* 2026-11-15 夜拍測試：晚上 0.2 的霧比月光下的景（0.01～0.03）亮 10 倍，畫面上一團團發亮、照片拉亮後整片灰白 → 晚上壓到 0.035、偏藍 */   // 清晨天剛亮，霧就先白起來
      for (const sp of groundMist) {
        const u = sp.userData
        if (mk < 0.02) { sp.visible = false; continue }
        u.x += u.v * dt * 0.6; if (!insideGarden(u.x, u.z, 0.93)) u.x -= 40   // 慢慢往東飄，飄到邊就繞回西邊
        sp.position.set(u.x, u.y + Math.sin(t * 0.15 + u.ph) * 0.2, u.z)
        const d = sp.position.distanceTo(cp)
        sp.material.opacity = Math.min(1, u.op * mk * 1.2 * (0.75 + 0.25 * Math.sin(t * 0.07 + u.ph))) * THREE.MathUtils.smoothstep(d, u.sz * 0.2, u.sz * 0.65)
        sp.material.color.setRGB(tint * (0.82 + 0.18 * dayLight.value), tint * (0.9 + 0.1 * dayLight.value), tint)
        sp.visible = sp.material.opacity > 0.01
      }
    }
    for (const c of clouds) {
      const u = c.userData
      u.a += u.speed * dt
      c.position.set(MTN.x + Math.cos(u.a) * u.r, u.y + Math.sin(t * 0.2 + u.ph) * 0.8, MTN.z + Math.sin(u.a) * u.r)
    }
  }
  // 畫質設定（遊戲的設定畫面會改）：水面倒影的解析度、幾格更新一次
  const quality = { reflScale: LOWMEM ? 0.3 : 1, reflEvery: LOWMEM ? 3 : 2, dof: !LOWMEM }   // dof：遠景柔焦（settings.js 照畫質等級開關）
  // 2026-11-14 FPS：花園水池和濕地兩片水都在範圍內時，以前輪流各每 2 格畫一次倒影＝每一格都多畫一次場景（約 5 ms）。
  // 兩片都在範圍內：各自每 4 格更新一次、錯開（一半的格完全不畫倒影）；只有一片在範圍內：照舊每 2 格。沒更新的格沿用上一張（投影矩陣跟著那張，位置還是對的）
  { const r0 = water.reflect; let fr = 0
    water.reflect = (renderer, sc, cam, scale, every) => {
      const p = cam.position; if (inStoreXZ(p.x, p.z, 0.5)) return   // 人在相機行裡：牆擋住，水面看不到（出生點就在店裡）
      if (!/farmx=[^&]*mirror/.test(location.search)) alpine.farmMirror?.reflect(renderer, sc, cam, scale, every)   // 2026-12-13 水田（離花園水池、濕地都超過倒影範圍，不會同時畫）
      const wm = alpine.wetMirror, poolOn = cam.position.distanceTo(_poolC) <= 90 && cam.position.y > POOL.water + 0.05, wetOn = !!wm?.active(cam)
      if (!(poolOn && wetOn)) { r0(renderer, sc, cam, scale, every); wm?.reflect(renderer, sc, cam, scale, every); return }
      const k = fr++ % (2 * every)
      r0(renderer, sc, cam, scale, k === 0 ? 1 : 1e9); wm.reflect(renderer, sc, cam, scale, k === every ? 1 : 1e9)
    } }   // 2026-11-11 濕地的鏡面倒影跟花園水池一起更新（拍照、預熱那兩處也是呼叫 water.reflect）
  const _poolC = new THREE.Vector3(POOL.x, POOL.water, POOL.z)
  const shadows = createShadowCache({ renderer, scene, sun, camera })
  let lastR = performance.now()
  // 2026-11-12 遠景柔焦（使用者：遠處應該像人眼一樣圓的、看不清楚，但不是低模）：場景先畫到一張 HDR 暫存圖（含深度），
  // 再用一次全螢幕處理——110 m 以內清楚、到 320 m 越來越糊（最多約 1.3 像素，照畫面高度換算），天空也一起柔化。
  // 只拿「本身也在遠處」的取樣點來平均：近處的樹幹、鳥不會被抹進背景，背景也不會滲進近物的邊緣（沒有光暈）。
  // 長鏡頭拉近時門檻照放大倍率往遠推（600 mm 約 20 倍＝1.8 km 才開始糊），拍遠處的鳥不受影響。畫質低的等級關掉（多一張全解析度暫存圖、一次全螢幕處理）
  const post = { rt: null, idle: 0, scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), mat: null, size: new THREE.Vector2() }
  post.mat = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: null }, tDepth: { value: null }, cn: { value: 0.1 }, cf: { value: 1000 }, f0: { value: 90 }, f1: { value: 260 }, maxR: { value: 2 }, res: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `#include <packing>
      uniform sampler2D tColor, tDepth; uniform float cn, cf, f0, f1, maxR; uniform vec2 res; varying vec2 vUv;
      float coc(vec2 uv) { float d = texture2D(tDepth, uv).x; float z = d >= 0.99999 ? 1e5 : -perspectiveDepthToViewZ(d, cn, cf); return smoothstep(f0, f1, z); }
      void main() {
        vec4 c0 = texture2D(tColor, vUv); float k = coc(vUv);
        if (k > 0.01) {
          vec3 acc = c0.rgb; float w = 1.0; float r = k * maxR;   // 暫存圖已經是 sRGB 編碼（接近眼睛感受的亮度），直接平均
          for (int i = 0; i < 12; i++) {
            float a = float(i) * 2.39996, rr = sqrt((float(i) + 0.5) / 12.0) * r;
            vec2 uv = vUv + vec2(cos(a), sin(a)) * rr / res;
            float ws = coc(uv);
            acc += texture2D(tColor, uv).rgb * ws; w += ws;
          }
          c0.rgb = acc / w;
        }
        gl_FragColor = vec4(c0.rgb, 1.0);   // 暫存圖裡已經是螢幕上的顏色（色調映射、sRGB 都做過了，見下面 isXRRenderTarget），原樣輸出
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  })
  { const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post.mat); q.frustumCulled = false; post.scene.add(q) }
  // 2026-12-07 相機店燈條光暈（使用者：「project hall 比較好看是因為有光條嗎」→「加 bloom」）：只抓自己標記的發光面（材質把 alpha 寫成 0.5，見 store.js glowMark），
  // 1/4 解析度取出→橫豎各模糊一次→疊回去。白牆不會糊（不是用亮度門檻）；只在店裡開（bloom.on）
  const bloom = { on: false, k: 0, a: null, b: null, scene: new THREE.Scene(), q: null }
  const fsv = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
  bloom.pick = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, px: { value: new THREE.Vector2() } }, vertexShader: fsv, depthTest: false, depthWrite: false, toneMapped: false,
    fragmentShader: `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      vec3 g(vec2 o) { vec4 c = texture2D(t, vUv + o * px); return c.a < 0.8 ? c.rgb : vec3(0.0); }
      void main() { gl_FragColor = vec4((g(vec2(-1.0)) + g(vec2(1.0, -1.0)) + g(vec2(-1.0, 1.0)) + g(vec2(1.0))) * 0.25, 1.0); }` })
  bloom.blur = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, dir: { value: new THREE.Vector2() } }, vertexShader: fsv, depthTest: false, depthWrite: false, toneMapped: false,
    fragmentShader: `uniform sampler2D t; uniform vec2 dir; varying vec2 vUv;
      void main() { vec3 c = texture2D(t, vUv).rgb * 0.227; float w[4]; w[0] = 0.194; w[1] = 0.122; w[2] = 0.054; w[3] = 0.016;
        for (int i = 0; i < 4; i++) { vec2 o = dir * (float(i) + 1.0) * 1.6; c += (texture2D(t, vUv + o).rgb + texture2D(t, vUv - o).rgb) * w[i]; }
        gl_FragColor = vec4(c, 1.0); }` })
  bloom.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bloom.pick); bloom.q.frustumCulled = false; bloom.scene.add(bloom.q)
  post.mat.uniforms.tBloom = { value: null }; post.mat.uniforms.bloomK = { value: 0 }
  post.mat.fragmentShader = post.mat.fragmentShader.replace('uniform sampler2D tColor, tDepth;', 'uniform sampler2D tColor, tDepth, tBloom; uniform float bloomK;')
    .replace('gl_FragColor = vec4(c0.rgb, 1.0);', 'if (bloomK > 0.0) c0.rgb += texture2D(tBloom, vUv).rgb * bloomK;\n        gl_FragColor = vec4(c0.rgb, 1.0);')
  const runBloom = () => {
    const w = Math.max(1, post.size.x >> 2), h = Math.max(1, post.size.y >> 2)
    if (!bloom.a || bloom.a.width !== w || bloom.a.height !== h) { bloom.a?.dispose(); bloom.b?.dispose(); bloom.a = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }); bloom.b = bloom.a.clone() }
    bloom.q.material = bloom.pick; bloom.pick.uniforms.t.value = post.rt.texture; bloom.pick.uniforms.px.value.set(1 / post.size.x, 1 / post.size.y)
    renderer.setRenderTarget(bloom.a); renderer.render(bloom.scene, post.cam)
    bloom.q.material = bloom.blur
    bloom.blur.uniforms.t.value = bloom.a.texture; bloom.blur.uniforms.dir.value.set(1 / w, 0); renderer.setRenderTarget(bloom.b); renderer.render(bloom.scene, post.cam)
    bloom.blur.uniforms.t.value = bloom.b.texture; bloom.blur.uniforms.dir.value.set(0, 1 / h); renderer.setRenderTarget(bloom.a); renderer.render(bloom.scene, post.cam)
    renderer.setRenderTarget(null)
  }
  // 2026-11-14 FPS（CPU 分析）：每次 renderer.render 都會把整個場景（上萬個物件）的世界矩陣重算一次——主畫面、倒影各一次，佔 CPU 約 14%。
  // 改成每格在這裡算一次，renderer 自己不算（scene.matrixWorldAutoUpdate = false）；別的地方單獨畫場景（拍照、陰影）用的是這一格剛算好的
  scene.matrixWorldAutoUpdate = false
  let cuFrame = 0
  function render(cam = camera) {
    scene.updateMatrixWorld()
    const now = performance.now(); shadows.update(Math.min(0.1, (now - lastR) / 1000)); lastR = now
    if (!renderer.getRenderTarget() && (cuFrame++ & 1) === 0) cumulus.update(renderer)   // 雲的全景圖每兩格重算 1/16（拍照、倒影那些另外的畫面不用再算）
    water.reflect(renderer, scene, cam, quality.reflScale, quality.reflEvery)
    // 12-15 柔焦關掉後（低畫質／平板）後製畫布還佔著顯示記憶體（Retina 全尺寸＋4 倍抗鋸齒約 300 MB）：連續 120 格沒用到就釋放，再開時重建
    if (!quality.dof && post.rt && !renderer.getRenderTarget() && ++post.idle > 120) { post.rt.depthTexture?.dispose(); post.rt.dispose(); post.rt = null; bloom.a?.dispose(); bloom.b?.dispose(); bloom.a = bloom.b = null }
    if (!quality.dof || renderer.getRenderTarget() || !cam.isPerspectiveCamera) { renderer.render(scene, cam); return }
    post.idle = 0
    renderer.getDrawingBufferSize(post.size)
    if (!post.rt || post.rt.width !== post.size.x || post.rt.height !== post.size.y) {
      post.rt?.dispose(); post.rt?.depthTexture?.dispose()
      post.rt = new THREE.WebGLRenderTarget(post.size.x, post.size.y, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(post.size.x, post.size.y) })
      // 暫存圖存 sRGB 編碼過的顏色（跟畫到螢幕一樣）：半透明的霧、雲是在 sRGB 上疊的。存線性的話霧疊起來比較濃，遠山整片變淡變灰。
      // 一定要明確設：XR 那條路的輸出色彩空間就是這個，空的會讓著色器編不起來（整個遊戲黑掉）。半浮點的格式不會被硬體再轉一次
      post.rt.texture.colorSpace = THREE.SRGBColorSpace
    }
    // 畫的那一刻把暫存圖標成「XR」：three 就照畫到螢幕時一樣，每個材質自己決定做不做色調映射（輸出色彩空間跟著暫存圖＝線性，sRGB 留到最後一步）。
    // 第一版畫成 HDR 再統一做色調映射：天空這種沒有色調映射的著色器被多做一次，天空變灰變淡。標記不能一直開著（建立時開著會被當成外部的 XR 畫面，整張黑）
    renderer.setRenderTarget(post.rt); post.rt.isXRRenderTarget = true
    try { renderer.render(scene, cam) } finally { post.rt.isXRRenderTarget = false }
    renderer.setRenderTarget(null)
    const U = post.mat.uniforms, zoom = Math.max(1, Math.tan(THREE.MathUtils.degToRad(31)) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)))
    U.tColor.value = post.rt.texture; U.tDepth.value = post.rt.depthTexture; U.cn.value = cam.near; U.cf.value = cam.far
    bloom.k += ((bloom.on ? 1 : 0) - bloom.k) * 0.1; if (bloom.k < 0.01 && !bloom.on) bloom.k = 0
    if (bloom.k > 0) { runBloom(); U.tBloom.value = bloom.a.texture } U.bloomK.value = bloom.k * 1.25
    U.f0.value = 110 * zoom; U.f1.value = 320 * zoom; U.maxR.value = 1.3 * post.size.y / 1080;   /* ChatGPT：1080p 下最多 1.0～1.5 像素 */ U.res.value.copy(post.size)
    renderer.render(post.scene, post.cam)
  }
  const groundAt = (x, z) => inAlpine(x, z) ? alpineHeight(x, z) : terrainHeight(x, z)   // 相機對焦用（camera.js aim）
  // lodSync：截圖／錄影工具（tools/record/helpers.js still）直接把鏡頭擺到某處就畫，沒跑 tick → LOD、遠處小東西剔除還停在玩家的位置（石橋的石塊會被當成太遠不畫）。畫之前先照這台鏡頭更新一次
  const lodSync = (cam = camera) => { cam.getWorldPosition(_occP); occUpdate(_occP); occObjects(scene); lodUpdate(cam, true); bigLodUpdate(cam, renderer.domElement.height); tinyCull(scene, cam, 0); alpine.terrainLod?.(cam) }
  return { evictStat, gpuBudget, freeTexCPU, texFreeStat, texRestoreStat, texBlob, texBlobStat, setBloom: (v) => { bloom.on = !!v }, occ, lodStats, bigLodStats, shadows, cumulus, get climate() { return climateNow }, get fogIn() { return fogIn }, groundAt, memStat, capTextures, streamBirds, streamState, renderer, scene, camera, sun, hemi, birds, flora, water, clouds, tick, render, time, weather, quality, plantLib, halls, alpine, shadows, lodSync }   // plantLib：相機行的植物牆、花槽也用同一批寫實植物
}

/* ---------- 日夜 ---------- */
// setTime(時)：0～24。太陽從東邊升起（6 點）、西邊落下（18 點）；太陽下山後換成月光（偏藍、很弱）。
// 天空、霧、半球光、環境反射一起變暗；不受光的東西（水霧、雲、瀑布的自發光）跟著 dayLight 暗下來。
// 路燈：dayLight 掉到一半以下就亮。燈頭自發光＋一圈光暈；離玩家最近的幾盞放真的點光源（地上一圈光），全部都放太吃效能。
// 池邊、草叢有螢火蟲，只有晚上看得到。
const C = (h) => new THREE.Color(h)
const SKY_D = C(0xdcecf5), SKY_N = C(0x24304c), GND_D = C(0x5d6e44), GND_N = C(0x0b0e0a)
const FOG_D = C(0xc9d8d6), FOG_K = C(0xd8b39a), FOG_N = C(0x0b111b)
// 2026-11-11 夕陽（ChatGPT 濕地黃金時刻，linear RGB）：天光偏藍紫、地面反光暖褐、霧偏灰粉（不要整個場景都橘）
const DUSK_SKY = new THREE.Color().setRGB(0.52, 0.56, 0.72), DUSK_GND = new THREE.Color().setRGB(0.2, 0.14, 0.1), DUSK_FOG = new THREE.Color().setRGB(0.43, 0.36, 0.36)
const SUN_D = C(0xfff1dc), SUN_K = C(0xff9a55), MOON = C(0x9fb6ff)
const MOON_DIR = new THREE.Vector3(0.45, 0.6, -0.5).normalize()
function buildNight(scene, flora, { sun, hemi, renderer, skyMat, clouds, camera }) {
  const ss = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp
  // 會發光的材質：路燈、步道 LED（userData.lamp = [白天, 晚上] 強度）；其他自發光的（瀑布）白天的值乘上 dayLight
  const lampMats = [], glowMats = []
  scene.traverse((o) => {
    if (!o.material) return
    for (const m of [o.material].flat()) {
      if (m.userData.lamp) { if (!lampMats.includes(m)) lampMats.push(m) }
      else if (m.emissiveIntensity > 0 && m.emissive?.getHex() && !glowMats.includes(m)) { m.userData.glow0 = m.emissiveIntensity; glowMats.push(m) }
    }
  })
  // 燈頭光暈：一個 Points，加法混合
  const lamps = flora.lamps
  const halo = new THREE.Points(new THREE.BufferGeometry().setFromPoints(lamps), new THREE.PointsMaterial({
    map: softDotTex(), color: 0xffcf8a, size: 2.6, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }))
  halo.frustumCulled = false
  // layer 2：光暈、螢火蟲（點的大小跟畫布高度走，畫到相機測光那張 48×32 的小圖會變超大，測光時把這層關掉）
  halo.layers.set(2); camera.layers.enable(2)
  scene.add(halo)
  // 真的光源：固定 N 盞（數量一變所有材質要重新編譯，所以白天也留著、亮度 0），每半秒換到離玩家最近的燈
  const N = PHONE ? 4 : 8
  const pls = Array.from({ length: N }, () => { const l = new THREE.PointLight(0xffc98a, 0, 13, 1.8); scene.add(l); return l })
  let pick = 0
  // 螢火蟲：池邊和草叢附近亂飛，一閃一閃
  const FF = 260, fp = [], fph = []
  for (let i = 0; fp.length < FF * 3 && i < 5000; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.9 + Math.random() * 0.5
    const near = Math.random() < 0.55
    const x = near ? POOL.x + Math.cos(a) * POOL.rx * r : (Math.random() - 0.5) * 140
    const z = near ? POOL.z + Math.sin(a) * POOL.rz * r : (Math.random() - 0.5) * 100
    if (!insideGarden(x, z, 0.9) || poolQ(x, z) < 1.05) continue
    fp.push(x, terrainHeight(x, z) + 0.3 + Math.random() * 1.6, z); fph.push(Math.random() * 100)
  }
  const ffGeo = new THREE.BufferGeometry()
  ffGeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3))
  ffGeo.setAttribute('aPh', new THREE.Float32BufferAttribute(fph, 1))
  const ffMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uOn: { value: 0 }, uMap: { value: softDotTex() } },
    vertexShader: `attribute float aPh; uniform float uT; varying float vA;
      void main(){
        vec3 p = position + vec3(sin(uT * 0.4 + aPh) * 0.6, sin(uT * 0.7 + aPh * 1.3) * 0.25, cos(uT * 0.35 + aPh * 0.7) * 0.6);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vA = pow(max(0.0, sin(uT * 1.3 + aPh * 4.0)), 3.0);
        gl_PointSize = clamp(140.0 / -mv.z, 2.0, 40.0); gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uOn; varying float vA;
      void main(){ float a = texture2D(uMap, gl_PointCoord).r * vA * uOn; gl_FragColor = vec4(vec3(0.8, 1.0, 0.4) * a * 3.0, a); }`,
  })
  const fireflies = new THREE.Points(ffGeo, ffMat)
  fireflies.frustumCulled = false
  fireflies.layers.set(2)
  scene.add(fireflies)

  const st = { hour: 10, day: 1, lamp: 0 }
  const sunDir = new THREE.Vector3()
  function setTime(h) {
    st.hour = ((h % 24) + 24) % 24
    const a = (st.hour - 6) / 12 * Math.PI                                    // 6 點地平線、12 點最高、18 點落下
    sunDir.set(Math.cos(a) * 0.8, Math.sin(a) * 0.85, -0.3).normalize()   // 2026-11-11 太陽改成東邊（中央山脈那側）升起、西南邊落下：台灣的夕陽在西邊；以前落在東邊高山後面，濕地看不到夕陽
    const day = ss(sunDir.y, -0.14, 0.28), dusk = ss(sunDir.y, -0.2, 0.0) * (1 - ss(sunDir.y, 0.05, 0.32))
    st.day = day; dayLight.value = day; duskLight.value = dusk; setTideHour(st.hour)
    for (const l of CAVE_FILL) l.intensity = l.userData.base * day   // 岩簷補光＝漫射的天光：晚上關掉
    skyMat.uniforms.sunDir.value.copy(sunDir); sunDirU.value.copy(sunDir)
    skyMat.uniforms.moonDir.value.copy(MOON_DIR)
    // 太陽／月光：同一盞平行光，太陽下山後轉向月亮
    // 2026-11-11 使用者：太陽出來的光要很漂亮（ChatGPT 光照 V2，linear RGB）：正午 3.0、上午／下午 2.6～2.8；
    // 顏色照太陽高度：黃金時刻 (1, .43, .20) → 上午 (1, .88, .72) → 正午 (1, .96, .88)；天光 1.65、環境 0.75（樹幹背光面不要黑）
    const sunI = 3.0 * ss(sunDir.y, -0.03, 0.12) * (0.67 + 0.33 * ss(sunDir.y, 0.12, 0.6))   /* 2026-11-11 夕陽（太陽高 5～7°）還有 2.0：低角度的暖光、長影子才出得來（以前 0.8，一片灰） */, moonI = 0.32 * (1 - day)
    sun.position.copy(sun.target.position).addScaledVector(sunI > moonI ? sunDir : MOON_DIR, 100)
    sun.intensity = sunI + moonI
    if (sunI > moonI) { const e1 = ss(sunDir.y, 0.0, 0.35), e2 = ss(sunDir.y, 0.35, 0.8); sun.color.setRGB(1, lerp(lerp(0.43, 0.88, e1), 0.96, e2), lerp(lerp(0.2, 0.72, e1), 0.88, e2)) }
    else sun.color.copy(MOON)
    hemi.intensity = lerp(0.22, 1.65, day) * (1 - 0.3 * dusk)   // 黃昏：逆光的樹要暗成剪影（天光太亮整片樹都是亮綠）
    hemi.color.copy(SKY_N).lerp(SKY_D, day).lerp(DUSK_SKY, dusk * 0.7)
    hemi.groundColor.copy(GND_N).lerp(GND_D, day).lerp(DUSK_GND, dusk * 0.6)
    scene.environmentIntensity = lerp(0.05, 0.75, day)
    scene.fog.color.copy(FOG_N).lerp(FOG_D, day).lerp(DUSK_FOG, dusk * 0.75)
    // 晚上、清晨起霧（2026-11-07）：清晨 6 點最濃，9 點前散掉；晚上 9 點後到天亮一直有霧
    const hh = st.hour, morning = Math.exp(-(((hh - 6.2) / 1.5) ** 2)), night = Math.max(ss(hh, 19, 21.5), 1 - ss(hh, 3.5, 6)) * 0.75   // three 的 smoothstep 是 (x, min, max)
    const mk = Math.min(1, Math.max(morning, night)); mistLevel.value = mk
    scene.fog.density = FOG_D0 * (1 + 0.75 * mk)
    for (const c of clouds) c.material.opacity = c.userData.op0 * (1 + 1.4 * mk)
    // 晚上眼睛會適應：曝光拉高一點，不然整片黑什麼都看不到
    renderer.toneMappingExposure = lerp(1.7, 1.05, day) - 0.28 * dusk
    st.lamp = 1 - ss(day, 0.3, 0.65)
    for (const m of lampMats) m.emissiveIntensity = lerp(m.userData.lamp[0], m.userData.lamp[1], st.lamp)
    for (const m of glowMats) m.emissiveIntensity = m.userData.glow0 * lerp(0.08, 1, day)
    halo.material.opacity = 0.55 * st.lamp
    ffMat.uniforms.uOn.value = 1 - ss(day, 0.05, 0.35)
    for (const c of clouds) c.material.color.setScalar(lerp(0.08, 1, day)).lerp(FOG_K, dusk * 0.5)
  }
  const _v = new THREE.Vector3()
  function tick(t, dt) {
    ffMat.uniforms.uT.value = t
    if (st.lamp <= 0.01) { for (const l of pls) l.intensity = 0; return }
    if ((pick -= dt) <= 0) {
      pick = 0.5
      const near = lamps.map((p, i) => [p.distanceToSquared(camera.position), i]).sort((a, b) => a[0] - b[0]).slice(0, N)
      near.forEach(([, i], k) => pls[k].position.copy(lamps[i]).add(_v.set(0, -0.25, 0)))
    }
    for (const l of pls) l.intensity = l.userData.off ? 0 : 14 * st.lamp
  }
  setTime(10)
  return { setTime, tick, get hour() { return st.hour }, get day() { return st.day }, lamps, benches: flora.benches, lights: pls }
}
