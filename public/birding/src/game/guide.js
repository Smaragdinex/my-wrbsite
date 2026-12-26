// 鳥類圖鑑：沒有其他東西可以互動時按 E 打開。是一本 3D 的書：從畫面下方升上來、翻開封面、鏡頭拉近到一個跨頁填滿畫面。
// 左頁是介紹（文字畫在 canvas 上），右頁是那隻鳥：真的模型放在一個小場景裡走動、轉頭（placeAnimal，跟溫室裡同一套動作），
// 每格畫到一張貼圖，再像插圖一樣疊在紙上（只疊鳥和影子，背景是紙）。
// 翻頁：→ / D / 點右半邊 / 滾輪往下 = 下一頁，← / A / 點左半邊 = 上一頁；翻的那張紙沿書脊轉過去、外緣慢一點，看起來會彎。
// E、Esc、左上角 X 關閉（書闔起來沉下去）。
// 還沒拍到的鳥：右頁是剪影，左頁只寫名字和在哪裡，介紹要拍到才解鎖。第一個跨頁是扉頁＋前言（收集進度），第二個跨頁是目錄（左右兩頁）。
import * as THREE from 'three'
import { BIRDS } from '../birdinfo.js'
import { TW, WORLD, PLATES, PLATES_V, M3D } from '../guidebook.js'
import { demoOn } from '../layout.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { placeAnimal, MissingModel, ensureModel, modelsFor, modelFailed } from '../birds.js'
import { RARITY } from './judge.js'
import { activityLabel } from './presence.js'
import { t as tr, LANG, FONT_SANS, FONT_SERIF } from '../i18n.js'

const PW = 1, PH = 1.32                 // 一頁的寬、高（書的單位）
const CW = 900, CH = Math.round(CW * PH) // 頁面 canvas 的像素
const PLATE = { x: 0.09, y: 0.24, w: 0.82, h: 0.66 }   // 右頁插圖的範圍（uv，y 往上）
const SERIF = FONT_SERIF
const SANS = FONT_SANS
const INK = '#2d2a24', MUTED = '#7b7262', ACCENT = '#5b6e3c'
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
const clamp01 = (v) => Math.min(1, Math.max(0, v))

const COARSE = matchMedia('(pointer: coarse)').matches || /[?&]touch=1/.test(location.search)   // 觸控：提示寫滑動，不寫鍵盤
// 頁面材質：紙（canvas）上面疊插圖（小場景的貼圖，鳥和影子已經乘過 alpha），shade 是翻頁時的明暗，flip 給紙的背面用
const PAGE_VS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const PAGE_FS = `
  varying vec2 vUv;
  uniform sampler2D map; uniform sampler2D plate; uniform float hasPlate; uniform vec4 rect; uniform float fade; uniform float shade; uniform float flip; uniform sampler2D seal; uniform vec4 sealR;
  // 插圖畫到貼圖時還沒 tone mapping：這裡用 three.js 內建、跟遊戲畫面一樣的 ACES（toneMappingExposure 跟著遊戲）
  void main() {
    vec2 uv = vec2(flip > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y);
    vec3 c = texture2D(map, uv).rgb;
    if (hasPlate > 0.5) {
      vec2 q = (uv - rect.xy) / rect.zw;
      if (q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0) {
        vec4 p = texture2D(plate, q);
        // 插圖邊緣淡出（像水彩暈開），不會有一條硬邊
        float e = smoothstep(0.0, fade, min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y)));
        c = c * (1.0 - p.a * e) + ACESFilmicToneMapping(p.rgb) * e;
      }
    }
    // 「RECORDED」圖章：蓋在插圖上面（sealR＝中心 x、y、半徑、角度；半徑 0＝沒有）。淺的地方像印泥滲進紙，深的地方（羽毛、樹幹）也看得到墨
    if (sealR.z > 0.0) {
      vec2 d = (uv - sealR.xy) * vec2(1.0, ${(CH / CW).toFixed(4)}) / sealR.z;
      float cs = cos(sealR.w), sn = sin(sealR.w); d = vec2(cs * d.x + sn * d.y, -sn * d.x + cs * d.y);
      if (abs(d.x) < 1.0 && abs(d.y) < 1.0) { vec4 k = texture2D(seal, d * 0.5 + 0.5); c = mix(c, mix(k.rgb, k.rgb * c * 1.35, 0.45), k.a * 0.95); }
    }
    gl_FragColor = vec4(c * shade, 1.0);
    #include <colorspace_fragment>
  }`
const SEAL_TEX = new THREE.TextureLoader().load('models/guide/stamp_recorded.webp'); SEAL_TEX.colorSpace = THREE.SRGBColorSpace; SEAL_TEX.anisotropy = 8
function pageMat(map, flip = 0) {
  return new THREE.ShaderMaterial({
    vertexShader: PAGE_VS, fragmentShader: PAGE_FS,
    uniforms: { map: { value: map }, plate: { value: null }, hasPlate: { value: 0 }, rect: { value: new THREE.Vector4(PLATE.x, PLATE.y, PLATE.w, PLATE.h) }, fade: { value: 0.05 }, shade: { value: 1 }, flip: { value: flip }, seal: { value: SEAL_TEX }, sealR: { value: new THREE.Vector4() } },
  })
}

/* ---------- 紙和字 ---------- */
let paperCache = null
function paper(ctx, side) {
  // 米色紙＋一點纖維雜點；靠書脊那邊暗一點（書頁往中間凹）
  if (!paperCache) {
    const c = document.createElement('canvas'); c.width = CW; c.height = CH
    const g = c.getContext('2d')
    g.fillStyle = '#f2e9d4'; g.fillRect(0, 0, CW, CH)
    const img = g.getImageData(0, 0, CW, CH), d = img.data
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 9; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.8 }
    g.putImageData(img, 0, 0)
    for (let i = 0; i < 260; i++) {   // 纖維
      g.strokeStyle = `rgba(120,100,70,${Math.random() * 0.05})`; g.lineWidth = 1
      const x = Math.random() * CW, y = Math.random() * CH, a = Math.random() * 6.28, l = 6 + Math.random() * 18
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke()
    }
    paperCache = c
  }
  ctx.drawImage(paperCache, 0, 0)
  const sx = side === 'L' ? CW : 0, gr = ctx.createLinearGradient(sx, 0, side === 'L' ? CW - 140 : 140, 0)
  gr.addColorStop(0, 'rgba(70,50,25,0.22)'); gr.addColorStop(1, 'rgba(70,50,25,0)')
  ctx.fillStyle = gr; ctx.fillRect(0, 0, CW, CH)
  const ox = side === 'L' ? 0 : CW, go = ctx.createLinearGradient(ox, 0, side === 'L' ? 40 : CW - 40, 0)
  go.addColorStop(0, 'rgba(70,50,25,0.10)'); go.addColorStop(1, 'rgba(70,50,25,0)')
  ctx.fillStyle = go; ctx.fillRect(0, 0, CW, CH)
}
// 中文一個字一個字換行（英文單字不拆）
function wrap(ctx, text, w) {
  const lines = []
  for (const para of String(text).split('\n')) {
    let line = ''
    for (const tok of para.match(/[A-Za-z0-9'’.,()-]+\s?|./gu) ?? []) {
      if (ctx.measureText(line + tok).width > w && line && !/^[，。、；：！？）」』,.;:!?)]/.test(tok)) { lines.push(line); line = tok.trimStart() } else line += tok
    }
    lines.push(line)
  }
  return lines
}
// k：畫布放大倍數（字小的頁面，例如目錄，畫高解析一點；版面一樣用 CW × CH 的座標）
// 2026-11-11 使用者／玩家回報：圖鑑太糊 → 每頁的畫布照螢幕放大（一頁大約佔滿螢幕高：CH 對應 innerHeight×DPR），最少 1.4 倍、最多 2 倍
const K_SCREEN = Math.min(2, Math.max(1.4, (innerHeight * Math.min(devicePixelRatio || 1, 2) * 0.95) / CH))
let MAX_ANISO = 8
// 2026-11-14 使用者「單獨的圖鑑也做網站，直接看全部鳥，只有書打開」：guide.html 用 catalog 模式——全部解鎖、不顯示拍照成績和印章、書不能闔上
let CATALOG = false
export function guideAniso(r) { MAX_ANISO = r.capabilities.getMaxAnisotropy?.() || 8 }
function canvasTex(draw, k = 1) {
  k = Math.max(k, K_SCREEN)
  const c = document.createElement('canvas'); c.width = Math.round(CW * k); c.height = Math.round(CH * k)
  const g = c.getContext('2d'); g.scale(k, k)
  draw(g)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ANISO
  return t
}
const pageNo = (ctx, n, side) => { ctx.font = `26px ${SERIF}`; ctx.fillStyle = MUTED; ctx.textAlign = side === 'L' ? 'left' : 'right'; ctx.fillText(String(n), side === 'L' ? 70 : CW - 70, CH - 56); ctx.textAlign = 'left' }
// 每一頁鳥的右頁下方、頁碼左邊（2026-12-17 使用者：放右頁，不是左頁）：「↩ 回到目錄」（點了翻回目錄；範圍給 createGuide 的點擊判斷用，畫布像素）
const BACK = { x0: CW - 440, x1: CW - 130, y0: CH - 100, y1: CH - 30 }
function backLink(ctx) {
  ctx.font = `28px ${SANS}`; ctx.fillStyle = ACCENT; ctx.textAlign = 'right'
  ctx.fillText('↩ ' + tr('回到目錄'), CW - 150, CH - 56)
  const w = ctx.measureText('↩ ' + tr('回到目錄')).width
  ctx.fillRect(CW - 150 - w, CH - 46, w, 2); ctx.textAlign = 'left'
}
// 目錄每一行的位置（畫和點擊判斷共用）
// 2026-11-10 改成像真的書（ChatGPT 建議）：跨頁 0 是扉頁＋前言，接著目錄跨頁（一頁一欄、每頁最多 35 種，左右兩頁），再來每種鳥一個跨頁
// 鳥變多時目錄自動加頁（湊成偶數頁，維持完整跨頁）
// 2026-11-30 使用者「703 種都列出來做成圖鑑；不是台灣的鳥從 704 開始分地區」：
// 圖鑑的順序改成《2026 臺灣鳥類名錄》1～703，後面接園區裡、但臺灣沒有紀錄的鳥（依地區）。
// 園區有的鳥（park）照舊：會動的 3D 插圖、要拍到才解鎖；園區沒有的鳥只是參考頁：名錄資料＋一張暫時的插圖（ChatGPT 畫的水彩，models/guide/plates/編號.jpg）
// 2026-12-15 使用者「Demo 版圖鑑只要園區那 103 隻就可以」：Demo（game.html、沒有 ?full=1）只列園區遇得到的鳥，編號照名錄原本的不重排
// （完整版同一隻鳥同一個號碼）；名錄其他 600 多種參考頁留給完整版。?book=all：Demo 也看整本（對照用）。官網首頁的圖鑑（catalog）不是 game 頁，不受影響
const PARK_ONLY = demoOn() && !/[?&]book=all/.test(location.search)
const sciKey = (s) => s.toLowerCase().split(' ').slice(0, 2).join(' ')
const ENTRIES = (() => {
  const bySci = new Map(BIRDS.map((b) => [sciKey(b.sci), b])), byName = new Map(BIRDS.map((b) => [(b.zhName ?? b.name).replace(/^台/, '臺'), b]))   // 2026-12-26：要用中文原名（zhName）。英日韓版的 name 已經換成外文，鳳頭蒼鷹、星鴉對不到名錄，被排成 715、716 號，分布和地圖變成烏林鴞、黑雨燕的
  const used = new Set(), hasPlate = new Set(PLATES), has3d = new Set(M3D ?? [])
  const out = TW.map(([no, zh, sci, en, fam, famL, st, end, cons]) => {
    const park = bySci.get(sciKey(sci)) ?? byName.get(zh) ?? null
    if (park) used.add(park.id)
    return { no, zh, sci, en, fam, famL, st, end, cons, park, plate: hasPlate.has(no), m3d: !park && has3d.has(no) }
  })
  let no = TW.length
  for (const [region, list] of WORLD) for (const [id, range] of list) {
    no++   // 2026-12-26：Demo 沒開放的鳥也佔一個號碼。以前跳過不算，後面八種（白鵜鶘、大紅鸛、烏林鴞…）的編號往前擠，分布和地圖變成別種鳥的（range.json 用完整版的編號）
    const park = BIRDS.find((b) => b.id === id); if (!park || used.has(id)) continue
    used.add(id)
    out.push({ no, zh: park.name, sci: park.sci, en: '', region, range, park, plate: hasPlate.has(no) })
  }
  for (const park of BIRDS) if (!used.has(park.id)) out.push({ no: ++no, zh: park.name, sci: park.sci, en: '', region: '其他', range: '', park, plate: false })
  return PARK_ONLY ? out.filter((e) => e.park) : out
})()
const N_ALL = ENTRIES.length
export const GUIDE_NO = new Map(ENTRIES.filter((e) => e.park).map((e) => [+e.no, e.park.id]))   // 圖鑑編號 → 鳥（電話問「13 號在哪」用）
const noStr = (e) => String(e.no).padStart(3, '0')
const TOC_PER = 25   // 2026-11-13 使用者：一頁 30 種（35 → 30）；2026-11-15 使用者「一排 30 太擠、很難點下一頁」→ 25
const TOC_PAGES = Math.max(2, Math.ceil(Math.ceil(N_ALL / TOC_PER) / 2) * 2)
const FRONT = 1 + TOC_PAGES / 2   // 鳥的第一個跨頁
const TOC_Y0 = 262, TOC_X0 = 74, TOC_X1 = CW - 74
const tocStep = () => Math.min(40, (CH - 96 - TOC_Y0) / (TOC_PER - 1))
// 印在頁角的頁碼：扉頁、前言不編號；目錄 1、2…；鳥的左頁、右頁接著
const birdPageNo = (i) => TOC_PAGES + i * 2 + 1
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI']
const NEWRED = '#b5452c'
// 小型大寫的字（字距拉開）：英文標題、頁眉用
function spaced(ctx, text, x, y, px, color, align = 'center', track = 0.22) {
  ctx.save(); ctx.font = `${px}px ${SERIF}`; ctx.fillStyle = color
  const chars = [...text], w = chars.reduce((s, c) => s + ctx.measureText(c).width, 0) + track * px * (chars.length - 1)
  let cx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x
  ctx.textAlign = 'left'
  for (const c of chars) { ctx.fillText(c, cx, y); cx += ctx.measureText(c).width + track * px }
  ctx.restore(); return w
}
function rule(ctx, x0, x1, y, a = 0.35, w = 1.5) { ctx.strokeStyle = `rgba(80,60,30,${a})`; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke() }
// 小菱形花飾（兩條細線中間一顆）
function fleuron(ctx, x, y, half) {
  rule(ctx, x - half, x - 12, y, 0.4); rule(ctx, x + 12, x + half, y, 0.4)
  ctx.fillStyle = 'rgba(91,110,60,0.75)'; ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 6, y); ctx.fill()
}
// 頁眉：外側一行字距拉開的小字＋一條細線
function runningHead(ctx, text, side) {
  spaced(ctx, text, side === 'L' ? 74 : CW - 74, 70, 15, MUTED, side === 'L' ? 'left' : 'right', 0.28)
  rule(ctx, 74, CW - 74, 86, 0.22, 1)
}
// 沒讀過的新紀錄：朱紅色小字 NEW（不加底色框），(x, y) 是左邊、文字基線
function newTag(ctx, x, y, size = 22) {
  ctx.save(); ctx.font = `bold ${size * 0.72}px ${SANS}`; ctx.fillStyle = NEWRED
  let w = 0; for (const c of 'NEW') { ctx.fillText(c, x + w, y - size * 0.12); w += ctx.measureText(c).width + size * 0.08 }
  ctx.restore(); return w
}
function stamp(ctx, text, x, y, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.12)
  ctx.font = `bold 30px ${SANS}`; const w = ctx.measureText(text).width + 34
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.globalAlpha = 0.8
  ctx.strokeRect(-w / 2, -26, w, 52); ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 0, 1)
  ctx.restore()
}

// 2026-12-17 使用者「圖鑑先全部解鎖，拍到才蓋上 record 章」「讓它真的是蓋章」：ChatGPT 畫的鳥圖章（原圖、轉檔在 tools/guide-cover），紅印泥、透明底
function sealRect(no, v) {   // 手蓋的：每一頁歪的角度、位置差一點點（同一頁固定）
  const a = Math.sin(no * 12.9898) * 43758.5453, k = a - Math.floor(a), r = 128
  return v.set((CW - 182 - k * 14) / CW, PLATE.y + (92 + (k - 0.5) * 14) / CH, r / CW, 0.28 - k * 0.4)
}

function birdLeft(b, i, rec, unread) {
  return canvasTex((ctx) => {
    paper(ctx, 'L')
    const X = 86, W = CW - 2 * X - 20
    let y = 120
    ctx.fillStyle = MUTED; ctx.font = `26px ${SERIF}`; ctx.fillText(`No. ${noStr(ENTRIES[i])}`, X, y)
    if (unread) newTag(ctx, X + ctx.measureText(`No. ${noStr(ENTRIES[i])}`).width + 16, y, 24)
    y += 84
    ctx.fillStyle = INK; ctx.font = `bold 72px ${SERIF}`; ctx.fillText(b.name, X, y, W)   // 2026-12-17 全部解鎖：沒拍到也看得到名字、介紹；右頁插圖是黑影，拍到才上色、蓋章
    if (b.nick && ctx.measureText(b.name).width < W * 0.6) { const w = ctx.measureText(b.name).width; ctx.font = `34px ${SERIF}`; ctx.fillStyle = MUTED; ctx.fillText(`（${b.nick}）`, X + w + 8, y - 6) }
    y += 50
    ctx.font = `italic 32px Georgia, ${SERIF}`; ctx.fillStyle = MUTED; ctx.fillText(b.sci, X, y)
    y += 34
    ctx.strokeStyle = 'rgba(80,60,30,0.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X, y); ctx.lineTo(X + W, y); ctx.stroke()
    y += 52
    ctx.font = `26px ${SANS}`; const kw = Math.max(130, ...[tr('世界分布'), tr('棲地'), tr('出沒時間'), tr('稀有度')].map((k) => ctx.measureText(k).width + 22))   // 標題欄寬：其他語言的字比較長
    const mm = miniMap(ctx, i, ENTRIES[i].no, X + W, y - 24)
    const row = (k, v) => {
      ctx.font = `26px ${SANS}`; ctx.fillStyle = MUTED; ctx.fillText(k, X, y); ctx.fillStyle = INK; ctx.font = `28px ${SANS}`
      let rest = String(v)
      while (rest) { const av = y - 22 < mm.y1 + 8 ? mm.x0 - 18 - X - kw : W - kw; const l = wrap(ctx, rest, av)[0] || rest; ctx.fillText(l, X + kw, y, av); rest = rest.slice(l.length).trimStart(); if (rest) y += 38 }
      y += 46
    }
    const rg = rangeOf(ENTRIES[i].no)
    row(tr('棲地'), b.where)
    row(tr('出沒時間'), tr(activityLabel(b.id)))   // 沒拍到也給：晚上才出來的鳥要讓玩家知道晚上來找
    row(tr('稀有度'), tr(RARITY[b.id] ?? '普通'))
    if (rg) row(tr('世界分布'), rg.text)
    else if (ENTRIES[i].region) row(tr('分布'), `${ENTRIES[i].region}：${ENTRIES[i].range}`)
    y = Math.max(y, mm.y1 + 40) + 18
    // 介紹＋小知識：放不下就把字縮小一點，再放不下就少放幾條小知識
    const bottom = CH - 150
    let size = 30, facts = b.facts.length, lay
    for (;;) {
      lay = []; let yy = y
      ctx.font = `${size}px ${SANS}`
      for (const l of wrap(ctx, b.intro, W)) { lay.push([l, X, yy, size, INK]); yy += size * 1.68 }
      yy += size * 0.9
      lay.push([tr('小知識'), X, yy, size * 0.95, ACCENT, true]); yy += size * 1.7
      ctx.font = `${size * 0.9}px ${SANS}`
      for (const f of b.facts.slice(0, facts)) {
        const ls = wrap(ctx, f, W - 34)
        ls.forEach((l, k) => { lay.push([l, X + 34, yy, size * 0.9, INK, false, k === 0]); yy += size * 0.9 * 1.62 })
        yy += size * 0.35
      }
      if (yy <= bottom || (size <= 24 && facts <= 2)) break
      if (size > 24) size -= 1; else facts--
    }
    for (const [t, x, yy, s, c, bold, dot] of lay) {
      ctx.font = `${bold ? 'bold ' : ''}${s}px ${SANS}`; ctx.fillStyle = c; ctx.fillText(t, x, yy)
      if (dot) { ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(X + 12, yy - s * 0.35, 5, 0, 7); ctx.fill() }
    }
    pageNo(ctx, birdPageNo(i), 'L')
  })
}
function birdRight(b, i, rec, info) {
  return canvasTex((ctx) => {
    paper(ctx, 'R')
    // 插圖底：淡淡一片水彩（綠灰），框兩條細線
    const px = PLATE.x * CW, py = (1 - PLATE.y - PLATE.h) * CH, pw = PLATE.w * CW, ph = PLATE.h * CH
    const g = ctx.createRadialGradient(px + pw / 2, py + ph * 0.6, 20, px + pw / 2, py + ph * 0.55, pw * 0.7)
    g.addColorStop(0, 'rgba(180,196,160,0.42)'); g.addColorStop(1, 'rgba(180,196,160,0)')
    ctx.fillStyle = g; ctx.fillRect(px, py, pw, ph)
    ctx.strokeStyle = 'rgba(80,60,30,0.45)'; ctx.lineWidth = 2; ctx.strokeRect(px - 14, py - 14, pw + 28, ph + 28)
    ctx.lineWidth = 1; ctx.strokeRect(px - 22, py - 22, pw + 44, ph + 44)
    let y = py + ph + 84
    ctx.textAlign = 'center'
    ctx.fillStyle = INK; ctx.font = `38px ${SERIF}`; ctx.fillText(`${tr('圖 {n}', { n: ENTRIES[i].no })}　${b.name}`, CW / 2, y, CW - 120)
    y += 46; ctx.fillStyle = MUTED; ctx.font = `24px ${SANS}`
    if (CATALOG) { ctx.font = `italic 26px Georgia, ${SERIF}`; ctx.fillText(b.sci, CW / 2, y) }
    else ctx.fillText(rec ? tr('拍過 {n} 張・最高 {best} 分', { n: info.n, best: info.best }) : tr('尚未記錄'), CW / 2, y)
    ctx.textAlign = 'left'
    pageNo(ctx, birdPageNo(i) + 1, 'R'); backLink(ctx)
  })
}
// 園區沒有的鳥：參考頁（左頁名錄資料、右頁暫時的水彩插圖）
const plateImgs = new Map()   // 編號 → Image；載完呼叫 onPlate（createGuide 設定：把那一頁的材質丟掉重畫）
let onPlate = () => {}
function plateImg(e) {
  if (!e.plate) return null
  let im = plateImgs.get(e.no)
  if (!im) { im = new Image(); im.onload = () => onPlate(e.no); im.src = `models/guide/plates/${noStr(e)}.jpg?v=${PLATES_V}`; plateImgs.set(e.no, im) }
  return im.complete && im.naturalWidth ? im : null
}
// ── 世界分布地圖（2026-12-01 使用者：「園區」那欄改成世界分布，小地圖滑鼠移上去放大）──
// 底圖 models/guide/land.png（tools/guidebook/landmap.py：等距圓柱、經度 -25° 起、緯度 84°N～58°S）
// 分布 models/guide/range.json：{編號: ["EAN:B,JP:B,CNS:W", 中文, 英, 日, 韓]}；區域是粗略的經緯度框，陸地框只塗在陸地、海洋框只塗在海上，邊緣模糊像水彩
const MAPG = { LON0: -25, LATN: 84, LATS: -58, AR: 1440 / 568 }
const REGION = {
  EAN: [110, 38, 142, 55], JP: [128, 30, 146, 46], CNS: [98, 20, 123, 38], HIM: [72, 26, 104, 40], CAS: [48, 38, 120, 53], SIB: [50, 50, 190, 70], ARC: [-180, 64, 180, 82],
  SEA: [92, 5, 110, 24], PH: [116, 4.5, 127, 20], MLY: [94, -11, 142, 7.5], SAS: [60, 5, 92, 32], MDE: [32, 12, 62, 40], EUR: [-12, 35, 45, 71], NAF: [-18, 15, 34, 37],
  AFR: [-18, -35, 52, 15], AUS: [112, -40, 154, -10], NGP: [128, -22, 190, 10], NZ: [165, -48, 179, -34], NAN: [-170, 50, -52, 72], USA: [-125, 25, -66, 50],
  CAM: [-118, 7, -59, 25], SAM: [-82, -56, -34, 13],
  ECS: [105, 5, 135, 42, 1], PCN: [120, 15, 250, 62, 1], PCT: [120, -25, 280, 15, 1], PCS: [145, -60, 290, -25, 1], IND: [40, -50, 118, 25, 1], ATL: [-80, -55, 15, 66, 1], SOC: [-180, -60, 180, -45, 1],
}
const RCOL = { R: '#5f8046', B: '#d07a30', W: '#3f74a8', P: '#9a72b0' }
const RLAB = { R: '全年都在', B: '繁殖（夏天）', W: '度冬（冬天）', P: '遷徙經過' }
let landImg = null, RANGE = null, worldReq = null, onWorld = () => {}
function worldData() {
  if (!worldReq) {
    worldReq = true
    const im = new Image(); im.onload = () => { landImg = im; onWorld() }; im.src = `models/guide/land.png?v=${PLATES_V}`
    fetch(`models/guide/range.json?v=${PLATES_V}`).then((r) => r.json()).then((j) => { RANGE = j; onWorld() }).catch(() => {})
  }
  return landImg && RANGE
}
function rangeOf(no) { const r = RANGE?.[no]; return r ? { map: r[0], text: r[{ zh: 1, en: 2, ja: 3, ko: 4 }[LANG] ?? 1] || r[1] } : null }
// 在 ctx 的 (x, y, w, h) 畫地圖；code＝"EAN:B,JP:W"
function drawRangeMap(ctx, x, y, w, h, code) {
  const k = ctx.getTransform().a || 1, cw = Math.max(2, Math.round(w * k)), ch = Math.max(2, Math.round(h * k))
  ctx.save()
  ctx.fillStyle = 'rgba(96,120,128,0.10)'; ctx.fillRect(x, y, w, h)   // 海
  const tint = (col, a) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d'); g.drawImage(landImg, 0, 0, cw, ch); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.globalAlpha = a; g.fillRect(0, 0, cw, ch); return c }
  ctx.drawImage(tint('#8a7a5c', 0.42), x, y, w, h)   // 陸地
  const px = (lon) => (lon - MAPG.LON0) / 360 * cw, py = (lat) => (MAPG.LATN - lat) / (MAPG.LATN - MAPG.LATS) * ch
  const groups = {}
  for (const it of (code || '').split(',')) { const [c, st] = it.split(':'); if (REGION[c] && RCOL[st]) (groups[st] ??= []).push(c) }
  let tw = null
  for (const st of ['W', 'P', 'B', 'R']) {   // 順序：後畫的蓋前面（全年最上面）
    for (const sea of [0, 1]) {
      const cs = (groups[st] || []).filter((c) => (REGION[c][4] || 0) === sea)
      if (!cs.length) continue
      const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d')
      g.filter = `blur(${Math.max(1, cw / 110).toFixed(1)}px)`; g.fillStyle = RCOL[st]
      for (const r of cs) { const [a, b, e, d] = REGION[r]; for (const off of [-cw, 0, cw]) g.fillRect(px(a) + off, py(d), px(e) - px(a), py(b) - py(d)) }
      g.filter = 'none'; g.globalCompositeOperation = sea ? 'destination-out' : 'destination-in'; g.drawImage(landImg, 0, 0, cw, ch)
      ctx.globalAlpha = sea ? 0.6 : 0.88; ctx.drawImage(c, x, y, w, h); if (w < 500) ctx.drawImage(c, x, y, w, h); ctx.globalAlpha = 1   // 小地圖顏色疊兩次，比較看得出來
    }
  }
  for (const it of (code || '').split(',')) { const [c, st] = it.split(':'); if (c === 'TW' && RCOL[st]) tw = st }
  // 臺灣：太小，畫一個點（有出現才塗色，沒有就畫空心小圈當參考位置）
  const tx = x + (121 - MAPG.LON0) / 360 * w, ty = y + (MAPG.LATN - 23.7) / (MAPG.LATN - MAPG.LATS) * h, tr_ = Math.max(3.5, w / 110)
  ctx.beginPath(); ctx.arc(tx, ty, tr_, 0, 7)
  if (tw) { ctx.fillStyle = RCOL[tw]; ctx.fill() }
  ctx.strokeStyle = 'rgba(45,42,36,0.85)'; ctx.lineWidth = Math.max(1, w / 400); ctx.stroke()
  ctx.strokeStyle = 'rgba(80,60,30,0.45)'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, w, h)
  ctx.restore()
  return Object.keys(groups).concat(tw && !groups[tw] ? [tw] : [])
}
// 頁面上小地圖的位置（畫布像素），滑鼠判定用：entry 索引 → [x0, y0, x1, y1]
const mapBoxes = new Map()
// 左頁右上角放小地圖；回傳地圖底邊（列表在這之上要讓出寬度）
function miniMap(ctx, i, no, x1, y0) {
  const w = 330, h = Math.round(w / MAPG.AR), x0 = x1 - w
  const r = worldData() ? rangeOf(no) : null
  if (!r) { ctx.save(); ctx.strokeStyle = 'rgba(80,60,30,0.3)'; ctx.setLineDash([6, 6]); ctx.strokeRect(x0, y0, w, h); ctx.restore(); return { x0, y1: y0 + h } }
  drawRangeMap(ctx, x0, y0, w, h, r.map)
  ctx.font = `20px ${SANS}`; ctx.fillStyle = MUTED; ctx.textAlign = 'right'; ctx.fillText('⤢', x1 - 6, y0 + h - 8); ctx.textAlign = 'left'
  mapBoxes.set(i, [x0, y0, x1, y0 + h])
  return { x0, y1: y0 + h }
}
// 參考頁的介紹（體長／棲地／食性／介紹／小知識）：models/guide/info.json（中文）、info_en／_ja／_ko.json（tools/guidebook/build.cjs 從 info.json 複製），第一次翻到參考頁才載入，載完左頁重畫
let INFO = null, infoReq = null, onInfo = () => {}
function refInfo(e) {
  if (INFO) return INFO[e.no] || null
  infoReq ??= fetch(`models/guide/info${LANG === 'zh' ? '' : '_' + LANG}.json?v=${PLATES_V}`).then((r) => r.json()).then((j) => { INFO = j; onInfo() }).catch(() => {})
  return null
}
// 名錄欄位（遷徙屬性、保育等級）翻成其他語言：一個詞一個詞換（長的先換，「不普遍」在「普遍」前面）
const ST_T = {
  en: { 臺灣本島沒有紀錄: "No records on Taiwan's main island", 歷史紀錄: 'historical records only', 冬候鳥: 'winter visitor', 夏候鳥: 'summer visitor', 過境鳥: 'passage migrant', 留鳥: 'resident', 迷鳥: 'vagrant', 海鳥: 'seabird', 引進種: 'introduced', 不普遍: 'uncommon', 普遍: 'common', 稀有: 'rare', 不明: 'unknown', 蘭嶼: 'Lanyu', 綠島: 'Green Island', 龜山島: 'Guishan Island', 局部: 'local', 馬祖: 'Matsu', 金門: 'Kinmen', 東沙: 'Dongsha', '第一級：瀕臨絕種': 'Class I: endangered', '第二級：珍貴稀有': 'Class II: rare and valuable', '第三級：其他應予保育': 'Class III: other protected', '（': ' (', '）': ')', '／': ' / ', '：': ': ', '；': '; ' },
  ja: { 臺灣本島沒有紀錄: '台湾本島では記録なし', 歷史紀錄: '過去の記録のみ', 冬候鳥: '冬鳥', 夏候鳥: '夏鳥', 過境鳥: '旅鳥', 留鳥: '留鳥', 迷鳥: '迷鳥', 海鳥: '海鳥', 引進種: '外来種', 不普遍: 'やや少ない', 普遍: '普通', 稀有: '稀', 不明: '不明', 蘭嶼: '蘭嶼', 綠島: '緑島', 龜山島: '亀山島', 局部: '局地的', 馬祖: '馬祖', 金門: '金門', 東沙: '東沙', '第一級：瀕臨絕種': '第1級：絶滅危惧', '第二級：珍貴稀有': '第2級：珍貴稀少', '第三級：其他應予保育': '第3級：その他保護が必要' },
  ko: { 臺灣本島沒有紀錄: '대만 본섬 기록 없음', 歷史紀錄: '과거 기록만 있음', 冬候鳥: '겨울철새', 夏候鳥: '여름철새', 過境鳥: '나그네새', 留鳥: '텃새', 迷鳥: '길잃은새', 海鳥: '바닷새', 引進種: '도입종', 不普遍: '드묾', 普遍: '흔함', 稀有: '희귀', 不明: '불명', 蘭嶼: '란위섬', 綠島: '뤼다오', 龜山島: '구이산섬', 局部: '국지적', 馬祖: '마쭈', 金門: '진먼', 東沙: '둥사', '第一級：瀕臨絕種': '1급: 멸종위기', '第二級：珍貴稀有': '2급: 희귀 보호종', '第三級：其他應予保育': '3급: 기타 보호종', '（': ' (', '）': ')', '／': ' / ', '：': ': ', '；': '; ' },
}
function trSt(s) {
  const d = ST_T[LANG]; if (!d) return s
  for (const k of Object.keys(d).sort((a, b) => b.length - a.length)) s = s.split(k).join(d[k])
  return s.replace(/ {2,}/g, ' ').replace(/\( /g, '(')
}
function refLeft(e, i) {
  return canvasTex((ctx) => {
    paper(ctx, 'L')
    const X = 86, W = CW - 2 * X - 20
    let y = 120
    ctx.fillStyle = MUTED; ctx.font = `26px ${SERIF}`; ctx.fillText(`No. ${noStr(e)}`, X, y)
    if (e.end === 1) stamp(ctx, tr('臺灣特有種'), CW - 210, 118, '#5b6e3c')
    y += 84
    ctx.fillStyle = INK; ctx.font = `bold 72px ${SERIF}`
    const nm = LANG === 'zh' || !e.en ? e.zh : e.en
    ctx.fillText(nm, X, y, W)
    y += 50
    ctx.font = `italic 32px Georgia, ${SERIF}`; ctx.fillStyle = MUTED; ctx.fillText(e.sci, X, y, W)
    if (e.en && nm !== e.en) { y += 40; ctx.font = `26px ${SERIF}`; ctx.fillText(e.en, X, y, W) }
    y += 34
    ctx.strokeStyle = 'rgba(80,60,30,0.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X, y); ctx.lineTo(X + W, y); ctx.stroke()
    y += 50
    const info = refInfo(e)
    const keys = [tr('科'), tr('在臺灣'), tr('特有性'), tr('保育等級'), tr('世界分布'), tr('體長'), tr('棲地'), tr('食性')]
    ctx.font = `24px ${SANS}`; const kw = Math.max(120, ...keys.map((k) => ctx.measureText(k).width + 20))
    const mm = miniMap(ctx, i, e.no, X + W, y - 24)
    const row = (k, v) => {
      ctx.font = `24px ${SANS}`; ctx.fillStyle = MUTED; ctx.fillText(k, X, y)
      ctx.fillStyle = INK; ctx.font = `27px ${SANS}`
      const avail = () => (y - 22 < mm.y1 + 8 ? mm.x0 - 18 - X - kw : W - kw)   // 跟小地圖同高的列要讓出寬度
      const ls = []; let rest = v
      while (rest) { const av = avail(), l = wrap(ctx, rest, av)[0] || rest; ls.push(l); ctx.fillText(l, X + kw, y, av); rest = rest.slice(l.length).trimStart(); if (rest) y += 34 }
      y += 40
    }
    const rg = rangeOf(e.no)
    if (e.fam) row(tr('科'), LANG === 'zh' ? `${e.fam}  ${e.famL}` : e.famL)
    if (e.st) row(tr('在臺灣'), trSt(e.st))
    if (e.end) row(tr('特有性'), e.end === 1 ? tr('臺灣特有種') : tr('有臺灣特有亞種'))
    if (e.cons) row(tr('保育等級'), trSt(e.cons))
    if (info) { row(tr('體長'), info.len.replace(/^(體長|全長|몸길이)\s*/, '')); row(tr('棲地'), info.hab); row(tr('食性'), info.food) }
    if (rg) row(tr('世界分布'), rg.text)   // 放最後：通常已經在小地圖下面，可以用整行寬
    y = Math.max(y, mm.y1 + 40)
    if (info) {
      // 介紹＋小知識：放不下就縮字，再放不下就少放小知識（同 birdLeft）
      y += 6
      const bottom = CH - 150
      let size = 28, facts = info.facts.length, lay
      for (;;) {
        lay = []; let yy = y
        ctx.font = `${size}px ${SANS}`
        for (const l of wrap(ctx, info.intro, W)) { lay.push([l, X, yy, size, INK]); yy += size * 1.55 }
        if (facts) {
          yy += size * 0.7
          lay.push([tr('小知識'), X, yy, size * 0.95, ACCENT, true]); yy += size * 1.6
          ctx.font = `${size * 0.9}px ${SANS}`
          for (const f of info.facts.slice(0, facts)) {
            const ls = wrap(ctx, f, W - 34)
            ls.forEach((l, k) => { lay.push([l, X + 34, yy, size * 0.9, INK, false, k === 0]); yy += size * 0.9 * 1.5 })
            yy += size * 0.3
          }
        }
        if (yy <= bottom || (size <= 21 && !facts)) break
        if (size > 22) size -= 1; else facts--
      }
      for (const [t, x, yy, s, c, bold, dot] of lay) {
        ctx.font = `${bold ? 'bold ' : ''}${s}px ${SANS}`; ctx.fillStyle = c; ctx.fillText(t, x, yy)
        if (dot) { ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(X + 12, yy - s * 0.35, 5, 0, 7); ctx.fill() }
      }
    }
    pageNo(ctx, birdPageNo(i), 'L')
  })
}
function refRight(e, i) {
  return canvasTex((ctx) => {
    paper(ctx, 'R')
    const px = PLATE.x * CW, py = (1 - PLATE.y - PLATE.h) * CH, pw = PLATE.w * CW, ph = PLATE.h * CH
    ctx.strokeStyle = 'rgba(80,60,30,0.45)'; ctx.lineWidth = 2; ctx.strokeRect(px - 14, py - 14, pw + 28, ph + 28)
    ctx.lineWidth = 1; ctx.strokeRect(px - 22, py - 22, pw + 44, ph + 44)
    const im = e.m3d ? null : plateImg(e)
    if (e.m3d) { /* 右頁畫會轉的 3D（mat() 疊上去），這裡只留框 */ } else if (im) {
      const k = Math.min(pw / im.naturalWidth, ph / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k
      ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(im, px + (pw - w) / 2, py + (ph - h) / 2, w, h); ctx.restore()
    } else {
      ctx.textAlign = 'center'; ctx.font = `italic 30px ${SERIF}`; ctx.fillStyle = 'rgba(45,42,36,0.38)'
      ctx.fillText(tr('插圖繪製中'), px + pw / 2, py + ph / 2); ctx.textAlign = 'left'
    }
    let y = py + ph + 84
    ctx.textAlign = 'center'
    ctx.fillStyle = INK; ctx.font = `38px ${SERIF}`; ctx.fillText(`${tr('圖 {n}', { n: e.no })}　${LANG === 'zh' || !e.en ? e.zh : e.en}`, CW / 2, y, CW - 120)
    y += 46; ctx.fillStyle = MUTED; ctx.font = `italic 26px Georgia, ${SERIF}`; ctx.fillText(e.sci, CW / 2, y, CW - 120)
    ctx.textAlign = 'left'
    pageNo(ctx, birdPageNo(i) + 1, 'R'); backLink(ctx)
  })
}
// 扉頁的鳥：台灣藍鵲停在枝上、長尾垂下（墨線＋淡彩），中心 (cx, cy)、s＝縮放（設計座標約 560×400）
function drawFrontBird(ctx, cx, cy, s) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s); ctx.lineJoin = 'round'; ctx.lineCap = 'round'
  const ink = 'rgba(38,40,36,0.9)'
  ctx.strokeStyle = 'rgba(78,58,38,0.92)'; ctx.lineWidth = 8
  ctx.beginPath(); ctx.moveTo(-260, -10); ctx.bezierCurveTo(-120, -30, 40, -14, 260, -52); ctx.stroke()
  ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(150, -40); ctx.quadraticCurveTo(190, -90, 215, -128); ctx.stroke()
  ctx.beginPath(); ctx.moveTo(-170, -22); ctx.quadraticCurveTo(-205, -70, -232, -98); ctx.stroke()
  for (const [x, y, a, l] of [[215, -128, -1.0, 36], [196, -102, 0.3, 30], [176, -76, -0.5, 26], [-232, -98, -2.3, 32], [-210, -72, -2.9, 26], [90, -30, -1.7, 22], [-60, -22, 1.6, 20]]) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = 'rgba(104,132,80,0.72)'; ctx.strokeStyle = 'rgba(52,70,40,0.8)'; ctx.lineWidth = 1.3
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(l * 0.5, -l * 0.4, l, 0); ctx.quadraticCurveTo(l * 0.5, l * 0.4, 0, 0); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(l * 0.9, 0); ctx.stroke(); ctx.restore() }
  // 長尾：五根由長到短的尾羽，從尾基往左下垂成一束；每根末端一段黑帶＋白尖（台灣藍鵲的特徵）
  const feather = (len, ang, w) => {
    ctx.save(); ctx.translate(-42, -34); ctx.rotate(ang)
    ctx.strokeStyle = ink; ctx.lineWidth = 1.4
    const band = len - w * 3.2, tip = len - w * 1.6
    const shape = (x0, x1) => { ctx.beginPath(); ctx.moveTo(x0, -w * 0.5); ctx.quadraticCurveTo((x0 + x1) / 2, -w * 0.62, x1, -w * 0.5); ctx.lineTo(x1, w * 0.5); ctx.quadraticCurveTo((x0 + x1) / 2, w * 0.62, x0, w * 0.5); ctx.closePath() }
    ctx.fillStyle = 'rgba(64,108,172,0.88)'; shape(0, band); ctx.fill()
    ctx.fillStyle = 'rgba(30,32,34,0.92)'; shape(band, tip); ctx.fill()
    ctx.fillStyle = 'rgba(248,245,236,0.98)'; ctx.beginPath(); ctx.moveTo(tip, -w * 0.5); ctx.quadraticCurveTo(len + w * 0.2, -w * 0.5, len + w * 0.4, 0); ctx.quadraticCurveTo(len + w * 0.2, w * 0.5, tip, w * 0.5); ctx.closePath(); ctx.fill()
    ctx.beginPath(); ctx.moveTo(0, -w * 0.5); ctx.lineTo(tip, -w * 0.5); ctx.quadraticCurveTo(len + w * 0.2, -w * 0.5, len + w * 0.4, 0); ctx.quadraticCurveTo(len + w * 0.2, w * 0.5, tip, w * 0.5); ctx.lineTo(0, w * 0.5); ctx.stroke()
    ctx.strokeStyle = 'rgba(30,40,60,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(band, 0); ctx.stroke()
    ctx.restore() }
  // 外側（短）先畫、中央（最長）最後畫在上面
  feather(118, 2.30, 13); feather(140, 2.22, 13); feather(165, 2.15, 14); feather(195, 2.08, 15); feather(228, 2.02, 16)
  // 身體（藍）
  ctx.fillStyle = 'rgba(70,116,182,0.92)'; ctx.strokeStyle = ink; ctx.lineWidth = 2.4
  ctx.beginPath(); ctx.moveTo(52, -96); ctx.bezierCurveTo(18, -110, -34, -90, -50, -50); ctx.bezierCurveTo(-56, -26, -20, -14, 18, -22); ctx.bezierCurveTo(56, -30, 74, -70, 52, -96); ctx.fill(); ctx.stroke()
  // 翅膀
  ctx.fillStyle = 'rgba(42,80,140,0.92)'; ctx.beginPath(); ctx.moveTo(40, -84); ctx.bezierCurveTo(6, -92, -34, -72, -62, -36); ctx.bezierCurveTo(-24, -36, 18, -50, 40, -84); ctx.fill(); ctx.stroke()
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(220,226,236,0.55)'
  for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(20 - k * 13, -74 + k * 6); ctx.lineTo(4 - k * 13, -52 + k * 4); ctx.stroke() }
  // 頭頸（黑）、紅嘴、黃眼
  ctx.strokeStyle = ink; ctx.lineWidth = 2.4; ctx.fillStyle = 'rgba(26,28,30,0.96)'
  ctx.beginPath(); ctx.moveTo(30, -96); ctx.bezierCurveTo(36, -128, 70, -140, 92, -124); ctx.bezierCurveTo(104, -112, 96, -90, 66, -82); ctx.bezierCurveTo(50, -80, 34, -84, 30, -96); ctx.fill(); ctx.stroke()
  ctx.fillStyle = 'rgba(200,50,40,0.96)'; ctx.beginPath(); ctx.moveTo(94, -122); ctx.quadraticCurveTo(122, -120, 132, -108); ctx.quadraticCurveTo(116, -106, 96, -108); ctx.closePath(); ctx.fill(); ctx.stroke()
  ctx.fillStyle = 'rgba(232,200,70,1)'; ctx.beginPath(); ctx.arc(80, -118, 4.6, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(81, -118, 2.2, 0, Math.PI * 2); ctx.fill()
  // 紅腳抓枝
  ctx.strokeStyle = 'rgba(192,58,44,0.95)'; ctx.lineWidth = 3.4
  for (const x of [4, 22]) { ctx.beginPath(); ctx.moveTo(x, -24); ctx.lineTo(x - 3, -14); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - 12, -13); ctx.lineTo(x + 8, -16); ctx.stroke() }
  ctx.restore()
}
// 扉頁（第一個跨頁的左頁）：系列名、書名、中間一幅會動的插圖（FRONTIS，小場景畫上去）、下面出版資訊
const FRONTIS_LIVE = false   // 2026-11-13 使用者：扉頁設計一個鳥的圖案就好，不用動態 3D（titlePage 直接畫一幅鳥）
const FRONTIS = { x: 0.13, y: 1 - 930 / CH, w: 0.74, h: 490 / CH }   // 插圖範圍（uv，y 往上）
// 2026-11-14 使用者「跟 ChatGPT 生成鳥，但是用水彩畫」：扉頁改貼 ChatGPT 畫的水彩藍鵲（白紙底 → multiply 疊在書頁紙色上，白的地方就是紙）。
// 圖每次打開圖鑑都會重畫書頁（refresh 清快取），還沒載完就先畫舊的線稿藍鵲
const FRONT_IMG = new Image(); FRONT_IMG.src = 'models/guide/frontis_magpie_wc.jpg'
function titlePage() {
  return canvasTex((ctx) => {
    paper(ctx, 'L')
    const cx = CW / 2
    spaced(ctx, 'X-ARTS NATURAL HISTORY SERIES', cx, 112, 17, MUTED)
    spaced(ctx, 'VOL. 01', cx, 140, 14, MUTED)
    fleuron(ctx, cx, 172, 150)
    spaced(ctx, 'A FIELD GUIDE TO THE BIRDS', cx, 234, 21, ACCENT, 'center', 0.2)
    ctx.textAlign = 'center'; ctx.fillStyle = INK
    ctx.font = `600 84px ${SERIF}`; ctx.fillText(tr('鳥類圖鑑'), cx, 330, CW - 160)
    ctx.font = `italic 32px Georgia, ${SERIF}`; ctx.fillStyle = MUTED; ctx.fillText('Birds of the Park', cx, 382)
    // 插圖底：一片淡淡的水彩
    const px = FRONTIS.x * CW, py = (1 - FRONTIS.y - FRONTIS.h) * CH, pw = FRONTIS.w * CW, ph = FRONTIS.h * CH
    const g = ctx.createRadialGradient(cx, py + ph * 0.62, 10, cx, py + ph * 0.55, pw * 0.55)
    g.addColorStop(0, 'rgba(182,196,158,0.40)'); g.addColorStop(0.7, 'rgba(182,196,158,0.12)'); g.addColorStop(1, 'rgba(182,196,158,0)')
    if (!(FRONT_IMG.complete && FRONT_IMG.naturalWidth)) { ctx.fillStyle = g; ctx.fillRect(px, py, pw, ph) }   // 水彩圖自己有底色
    if (!FRONTIS_LIVE && FRONT_IMG.complete && FRONT_IMG.naturalWidth) {
      const k = Math.min(pw / FRONT_IMG.naturalWidth, (ph + 40) / FRONT_IMG.naturalHeight), w = FRONT_IMG.naturalWidth * k, h = FRONT_IMG.naturalHeight * k
      ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(FRONT_IMG, cx - w / 2, py + ph * 0.5 - h / 2, w, h); ctx.restore()
    } else if (!FRONTIS_LIVE) drawFrontBird(ctx, cx, py + ph * 0.5, Math.min(pw, ph * 1.4) / 560)
    ctx.textAlign = 'center'
    ctx.font = `26px ${SERIF}`; ctx.fillStyle = INK; ctx.fillText(tr('觀察・辨識・記錄'), cx, 990)
    ctx.font = `italic 20px Georgia, ${SERIF}`; ctx.fillStyle = MUTED; ctx.fillText('An Illustrated Field Guide', cx, 1024)
    fleuron(ctx, cx, 1068, 110)
    spaced(ctx, 'X-ARTS · 2026', cx, 1118, 15, MUTED)
    ctx.textAlign = 'left'
  })
}
// 前言（第一個跨頁的右頁）：一段簡介、觀察進度、使用方法
function prefacePage(nRec, nNew) {
  if (CATALOG) return canvasTex((ctx) => {
    paper(ctx, 'R')
    runningHead(ctx, 'PREFACE', 'R')
    const X = 96, W = CW - 2 * X
    ctx.fillStyle = INK; ctx.font = `600 46px ${SERIF}`; ctx.fillText(tr('前言'), X, 176)
    let y = 252
    ctx.font = `28px ${SERIF}`
    // 2026-12-26 只列園區走得到的鳥時（PARK_ONLY），種數＝這本書真的有的；原本寫「臺灣 703 種＋世界各地 -610 種」
    for (const l of wrap(ctx, PARK_ONLY ? tr('這本圖鑑收錄《Birdwatching》園區裡可以遇見的 {m} 種野鳥：每一種都有會動的插圖、在園區的棲地、出沒時間，還有介紹和小知識。', { m: N_ALL }) : tr('這本圖鑑收錄臺灣有紀錄的 {t} 種鳥（依《2026 臺灣鳥類名錄》），以及園區裡來自世界各地的 {w} 種鳥。其中 {m} 種可以在《Birdwatching》園區遇見，有會動的插圖、棲地、出沒時間和介紹。', { t: TW.length, w: N_ALL - TW.length, m: BIRDS.length }), W)) { ctx.fillText(l, X, y); y += 46 }
    y += 60
    spaced(ctx, tr('使用方法'), X, y, 18, ACCENT, 'left', 0.25); y += 22
    rule(ctx, X, X + W, y, 0.25, 1); y += 56
    ctx.font = `26px ${SANS}`
    for (const t of [tr('← →、A D、滾輪或點書頁翻頁'), tr('點目錄裡的鳥，直接翻到那一頁'), tr('Home 或 T 回目錄')]) {
      ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(X + 6, y - 9, 4, 0, 7); ctx.fill()
      ctx.fillStyle = INK; ctx.fillText(t, X + 26, y, W - 26); y += 50
    }
    y += 50
    spaced(ctx, tr('到園區找牠們'), X, y, 18, ACCENT, 'left', 0.25); y += 22
    rule(ctx, X, X + W, y, 0.25, 1); y += 56
    ctx.font = `26px ${SANS}`; ctx.fillStyle = INK
    for (const l of wrap(ctx, tr('帶著相機走進公園，拍到的鳥會記進你自己的圖鑑：xarts.games/birding/game.html'), W)) { ctx.fillText(l, X, y); y += 44 }
    ctx.textAlign = 'right'; ctx.font = `italic 22px Georgia, ${SERIF}`; ctx.fillStyle = MUTED; ctx.fillText('— X-ARTS Field Notes', X + W, CH - 90); ctx.textAlign = 'left'
  })
  return canvasTex((ctx) => {
    paper(ctx, 'R')
    runningHead(ctx, 'PREFACE', 'R')
    const X = 96, W = CW - 2 * X
    ctx.fillStyle = INK; ctx.font = `600 46px ${SERIF}`; ctx.fillText(tr('前言'), X, 176)
    let y = 252
    ctx.font = `28px ${SERIF}`
    for (const l of wrap(ctx, PARK_ONLY ? tr('這本圖鑑收錄園區裡可以遇見的 {m} 種野鳥。每拍到一種，就會在這裡留下紀錄：插圖、習性，還有你拍下的最好成績。', { m: N_ALL }) : tr('這本圖鑑收錄臺灣有紀錄的 {t} 種鳥，以及園區裡來自世界各地的 {w} 種鳥。園區裡可以遇見其中 {m} 種：每拍到一種，就會在這裡留下紀錄。', { t: TW.length, w: N_ALL - TW.length, m: BIRDS.length }), W)) { ctx.fillText(l, X, y); y += 48 }
    y += 46
    spaced(ctx, tr('觀察進度'), X, y, 18, ACCENT, 'left', 0.25); y += 22
    rule(ctx, X, X + W, y, 0.25, 1); y += 84
    ctx.fillStyle = INK; ctx.font = `600 72px ${SERIF}`; ctx.fillText(String(nRec), X, y)
    let w = ctx.measureText(String(nRec)).width
    ctx.font = `36px ${SERIF}`; ctx.fillStyle = MUTED; ctx.fillText(` / ${BIRDS.length}`, X + w + 4, y)
    ctx.textAlign = 'right'; ctx.font = `26px ${SANS}`; ctx.fillText(tr('已記錄 {n} / {m} 種', { n: nRec, m: BIRDS.length }), X + W, y); ctx.textAlign = 'left'
    y += 30
    ctx.fillStyle = 'rgba(80,60,30,0.13)'; ctx.fillRect(X, y, W, 10)
    ctx.fillStyle = ACCENT; ctx.fillRect(X, y, W * nRec / BIRDS.length, 10)
    y += 62
    if (nNew) { ctx.fillStyle = NEWRED; ctx.font = `26px ${SANS}`; ctx.fillText(tr('{n} 筆新紀錄還沒看（目錄裡標 NEW）', { n: nNew }), X, y, W); y += 30 }
    y += 60
    spaced(ctx, tr('使用方法'), X, y, 18, ACCENT, 'left', 0.25); y += 22
    rule(ctx, X, X + W, y, 0.25, 1); y += 56
    ctx.font = `26px ${SANS}`
    for (const t of [tr('拍到一種鳥，就會記進這本圖鑑。'), COARSE ? tr('左右滑動，或點書頁翻頁') : tr('← →、A D 或點書頁翻頁'), tr('點目錄裡的鳥，直接翻到那一頁'), COARSE ? tr('點左上角的 ✕ 闔上') : tr('E 或 Esc 闔上')]) {
      ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(X + 6, y - 9, 4, 0, 7); ctx.fill()
      ctx.fillStyle = INK; ctx.fillText(t, X + 26, y, W - 26); y += 50
    }
    ctx.textAlign = 'right'; ctx.font = `italic 22px Georgia, ${SERIF}`; ctx.fillStyle = MUTED; ctx.fillText('— X-ARTS Field Notes', X + W, CH - 90); ctx.textAlign = 'left'
  })
}
// 目錄第 p 頁（0 起）：一欄，編號／鳥名／紀錄／頁碼
function tocPage(p, recs, unread) {
  const side = p % 2 ? 'R' : 'L'
  return canvasTex((ctx) => {
    paper(ctx, side)
    const a = p * TOC_PER, b = Math.min(N_ALL, a + TOC_PER)
    if (b <= a) {
      // 目錄湊成偶數頁多出來的空白頁：做成圖鑑常見的「觀察筆記」橫線頁（2026-11-13 一頁 30 種之後 80 種只用 3 頁）
      runningHead(ctx, 'NOTES', side)
      ctx.fillStyle = INK; ctx.font = `600 44px ${SERIF}`; ctx.fillText(tr('觀察筆記'), TOC_X0, 160)
      ctx.font = `italic 22px Georgia, ${SERIF}`; ctx.fillStyle = MUTED; ctx.fillText('Field Notes', TOC_X0, 200)
      for (let y = 290; y < CH - 140; y += 52) rule(ctx, TOC_X0, TOC_X1, y, 0.25, 1)
      pageNo(ctx, p + 1, side)
      return
    }
    runningHead(ctx, `CONTENTS · ${ROMAN[p] ?? p + 1}`, side)
    ctx.fillStyle = INK; ctx.font = `600 44px ${SERIF}`; ctx.fillText(tr('目錄'), TOC_X0, 160)
    if (b > a) { ctx.textAlign = 'right'; ctx.font = `24px ${SERIF}`; ctx.fillStyle = MUTED; ctx.fillText(`${noStr(ENTRIES[a])} — ${noStr(ENTRIES[b - 1])}`, TOC_X1, 160); ctx.textAlign = 'left' }
    // 表頭
    const CHK = TOC_X1 - 96, NX = TOC_X0 + 52
    spaced(ctx, 'NO.', TOC_X0, 214, 13, MUTED, 'left', 0.2)
    spaced(ctx, tr('鳥種'), NX, 214, 13, MUTED, 'left', 0.2)
    spaced(ctx, tr('紀錄'), CHK + 10, 214, 13, MUTED, 'center', 0.2)
    spaced(ctx, tr('頁'), TOC_X1, 214, 13, MUTED, 'right', 0.2)
    rule(ctx, TOC_X0, TOC_X1, 228, 0.4, 1.5)
    const step = tocStep()
    for (let i = a; i < b; i++) {
      const y = TOC_Y0 + (i - a) * step, rec = recs[i]
      const e = ENTRIES[i]
      ctx.font = `22px ${SERIF}`; ctx.fillStyle = MUTED; ctx.fillText(noStr(e), TOC_X0, y)
      const name = e.park ? e.park.name : LANG === "zh" || !e.en ? e.zh : e.en, maxW = CHK - 40 - NX - 60
      ctx.font = `28px ${SANS}`; ctx.fillStyle = e.park ? INK : 'rgba(45,42,36,0.62)'
      ctx.fillText(name, NX, y, maxW)
      let w = Math.min(maxW, ctx.measureText(name).width)
      if (unread[i]) w += 10 + newTag(ctx, NX + w + 10, y, 22)
      ctx.fillStyle = 'rgba(80,60,30,0.22)'; for (let x = NX + 14 + w; x < CHK - 26; x += 11) ctx.fillRect(x, y - 6, 2, 2)
      if (e.park && !rec && !CATALOG) { ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(CHK + 10, y - 9, 4, 0, 7); ctx.fill() }   // 園區有、還沒拍到：小綠點
      if (rec) { const cx = CHK; ctx.strokeStyle = ACCENT; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx, y - 9); ctx.lineTo(cx + 7, y - 2); ctx.lineTo(cx + 20, y - 18); ctx.stroke() }
      ctx.font = `22px ${SERIF}`; ctx.fillStyle = MUTED; ctx.textAlign = 'right'; ctx.fillText(String(birdPageNo(i)), TOC_X1, y); ctx.textAlign = 'left'
    }
    if (b === N_ALL) {
      // 最後一頁目錄的頁腳：圖例
      ctx.font = `19px ${SANS}`; ctx.fillStyle = MUTED; ctx.textAlign = 'center'
      const lg = CATALOG ? `${tr('灰字＝園區目前還沒有這種鳥')}` : `✓ ${tr('已記錄')}　　● ${tr('園區有、還沒拍到')}　　NEW ${tr('新紀錄')}`
      ctx.fillText(lg, CW / 2, CH - 52); ctx.textAlign = 'left'
    }
    pageNo(ctx, p + 1, side)
  }, 1.5)
}

let discTex = null
function softDisc() {
  if (discTex) return discTex
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 10, 64, 64, 64)
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.6, '#bbb'); gr.addColorStop(1, '#000')
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
  return (discTex = new THREE.CanvasTexture(c))
}
/* ---------- 右頁的小場景（一種鳥一個，打開過就留著） ---------- */
const SIL = new THREE.MeshBasicMaterial({ color: 0x2b2722, side: THREE.DoubleSide })   // 鳥身上零星反的小碎片：剪影也要畫兩面（不然有白點）
const FILL = { thrush: 5 }   // 2026-12-22 深藍黑的鳥正面背光、整片黑 → 加一盞跟著鏡頭的補光（只有列在這裡的鳥）
function makeDiorama(def, P = PLATE, zoom = 1, fit = 0) {   // fit：正方形卡片用（手機圖鑑）——照鳥的最長邊取景，最長邊佔畫面 fit 倍
  const sc = new THREE.Scene()
  sc.add(new THREE.HemisphereLight(0xf6f2e8, 0x8a7c66, 1.7))
  const sun = new THREE.DirectionalLight(0xfff3df, 2.4)
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005
  const S = sun.shadow.camera; S.left = S.bottom = -2.5; S.right = S.top = 2.5; S.near = 0.1; S.far = 20
  sc.add(sun, sun.target)
  // 鳥放在原本的站點（樹、水面跟著站點），高度改成 0；水鳥的水面高度換成相對的
  const water = def.guideStand || def.swim ? null : def.water != null ? def.water - (def.y ?? 0) : null   // guideStand：圖鑑裡畫站在地上的（黑剪嘴鷗）
  const d = { ...def, y: 0, water: water ?? undefined, groundAt: null, view: def.view ?? 200 }
  d.guide = true   // 2026-11-13 圖鑑插圖一律帶 guide（有些鳥圖鑑另用一個模型：大赤啄木用站姿的，攀樹模型橫放在樹枝上肚子會破洞）
  if (def.guideStand) d.perch = 'ground'
  if (def.swim) { d.swim = d.swimOK = undefined; d.perch = 'ground' }   // 2026-12-22 使用者：游泳的鳥在圖鑑裡改成站在地上走動（跟 UE 版一樣；走路在 birds.js groundTripo）
  if (def.perch === 'sacred' || def.perch === 'fig' || def.perch === 'snag') d.perch = 'branch'   // 神木、雀榕上的鳥：圖鑑插圖沒有那棵樹，畫成停在樹枝上
  // 2026-11-30 使用者：圖鑑裡只要 idle 或慢慢走（birds.js 看 __guideCalm：不潛水、不跳、不表演）
  globalThis.__guideCalm = true
  let a
  try { a = placeAnimal(d, { strict: true }) } finally { globalThis.__guideCalm = false; globalThis.__guideNoWalk = false }   // 模型還沒載到會丟 MissingModel（diorama() 接住，載完再畫）
  sc.add(a.group)
  const [x, z] = def.spot
  // 地上：只接影子的透明地面；水鳥再加一片淡淡的水
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.32 }))
  ground.position.set(x, def.perch === 'ground' || def.perch === 'stem' ? 0 : -50, z); ground.receiveShadow = true
  sc.add(ground)
  let pond = null
  if (water != null && def.perch === 'ground') {
    // 一小灘水（邊緣淡出，像水彩），大小等量完鳥再定
    pond = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8fb3b0, transparent: true, opacity: 0.5, depthWrite: false, alphaMap: softDisc() }))
    pond.position.set(x, water + 0.002, z); sc.add(pond)
    ground.position.y = water + 0.001   // 影子落在水面上
  }
  // 鏡頭：沿用溫室裡拍這隻鳥的方向，距離照鳥的大小重算（鳥佔插圖高度約一半）
  // 外框要逐點量（precise）：骨架動畫的 boundingBox 是第一次算的就一直沿用，樹枝上的鳥會差到畫面外
  // 2026-11-09 使用者：一群的鳥（鴨子、麻雀、鷓鴣、成對停枝的…）在圖鑑裡每隻都很小 → 只留第一隻、鏡頭照牠一隻取景
  const one = a.built.birds?.length > 1 ? a.built.birds[0] : a.built
  if (one !== a.built) for (const b of a.built.birds) if (b !== one) b.obj.visible = false
  a.group.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(one.obj, true), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3())
  const cam = new THREE.PerspectiveCamera(30, P.w / P.h * (CW / CH), 0.05, 60)
  if (FILL[def.id]) { const f = new THREE.DirectionalLight(0xffffff, FILL[def.id]); f.position.set(-0.7, 0.8, 1); cam.add(f, f.target); sc.add(cam) }
  const dir = a.cam.clone().sub(a.target).normalize()
  dir.y = Math.min(Math.max(dir.y, 0.12), 0.45); dir.normalize()
  // 2026-11-13 使用者：圖鑑每隻鳥都要面向前，不要看的時候轉成背對。
  // 鏡頭跟著鳥的朝向（頭骨 − 尾骨的水平方向），固定從鳥的正前方偏 40° 看（四分之三正面），鳥轉身時鏡頭慢慢繞過去
  let headB = null, tailB = null
  one.obj.traverse((o) => { if (!o.isBone) return; if (o.name === 'head') headB = o; else if (o.name === 'neck' && !headB) headB = o; if (o.name === 'tail') tailB = o; else if (o.name === 'body' && !tailB) tailB = o })
  const camY = dir.y, _h = new THREE.Vector3(), _t = new THREE.Vector3(), _f = new THREE.Vector3()
  let side = 0
  const faceDir = (out) => {
    if (!headB || !tailB) return null
    headB.getWorldPosition(_h); tailB.getWorldPosition(_t)
    _f.subVectors(_h, _t).setY(0)
    if (_f.lengthSq() < 1e-6) return null
    _f.normalize()
    // 偏左或偏右 40°：第一次挑離原本鏡頭方向近的那邊，之後固定（不左右跳）
    const rot = (sg) => out.set(_f.x * Math.cos(sg * 0.7) - _f.z * Math.sin(sg * 0.7), 0, _f.x * Math.sin(sg * 0.7) + _f.z * Math.cos(sg * 0.7))
    if (!side) side = rot(1).dot(dir) >= rot(-1).dot(dir) ? 1 : -1
    rot(side); const hl = Math.sqrt(1 - camY * camY)
    return out.multiplyScalar(hl).setY(camY)
  }
  const _want = new THREE.Vector3()
  let aimed = false
  const s = fit ? Math.max(size.x, size.y, size.z) : Math.max(size.y, Math.max(size.x, size.z) * 0.75)
  // 一群鳥會散開，退遠一點
  const dist = s / (fit || 0.55) / 2 / Math.tan(THREE.MathUtils.degToRad(15)) / zoom
  // 鏡頭對準鳥身上的追蹤點（built.focus，跟溫室跟拍用的同一點），再加上它和外框中心的差：鳥走到哪都在正中間
  // 2026-11-15 綠繡眼在枝條上跳到另一個點，built.focus 沒跟著換 → 改追身體骨頭（有的話），鳥跳到哪都跟得到
  let bodyB = null; one.obj.traverse((o) => { if (o.isBone && o.name === 'body' && !bodyB) bodyB = o })
  const focusAt = (v) => one.obj.parent.localToWorld(v.copy(one.focus))
  const bodyOff = bodyB ? bodyB.worldToLocal(mid.clone()) : null   // 外框中心放在身體骨頭的座標裡：鳥轉身、跳走都跟著
  const off = bodyB ? new THREE.Vector3() : mid.clone().sub(focusAt(new THREE.Vector3()))
  if (pond) pond.scale.setScalar(s * 1.1)
  const sunOff = new THREE.Vector3(-2, 6, 3)
  // 鳥身上的原本材質（剪影切換用）
  const meshes = []
  one.obj.traverse((o) => { if (o.isMesh && !o.userData.catcher) meshes.push([o, o.material]) })
  let sil = null
  const rt = new THREE.WebGLRenderTarget(560, Math.round(560 * (P.h * CH) / (P.w * CW)), { samples: 4 })
  const look = mid.clone(), want = new THREE.Vector3()
  let baseY = mid.y
  return {
    rt, ready: false, scene: sc, cam,
    setSilhouette(on) { if (sil === on) return; sil = on; for (const [o, m] of meshes) o.material = on ? SIL : m },
    dispose() { rt.dispose(); sun.shadow.map?.dispose(); sun.shadow.map = null; ground.geometry.dispose(); ground.material.dispose(); if (pond) { pond.geometry.dispose(); pond.material.dispose() } },
    update(t, dt) {
      a.update(t, dt)
      if (faceDir(_want)) { if (!aimed) dir.copy(_want); else dir.lerp(_want, 1 - Math.exp(-dt * 1.5)).normalize(); aimed = true }
      // 鏡頭平順地跟著鳥（高度只跟三成，低頭啄食時畫面不上下晃）；第一格直接對準
      if (bodyB) bodyB.localToWorld(want.copy(bodyOff)); else focusAt(want).add(off)
      // 2026-11-15 使用者「綠繡眼一跳，畫面就跑歪」：以前高度永遠只跟三成（以 mid.y 為準），跳到另一根高低不同的枝條就一直偏在畫面下緣。
      // 改成基準高度慢慢追上（約 1 秒），短暫的低頭、跳起還是只跟三成
      baseY = t === 0 ? want.y : baseY + (want.y - baseY) * (1 - Math.exp(-dt * 1.2))
      want.y = baseY + (want.y - baseY) * 0.3
      look.lerp(want, t === 0 ? 1 : 1 - Math.exp(-dt * 4))
      cam.position.copy(look).addScaledVector(dir, dist); cam.lookAt(look)
      // 影子相機跟著走；水鳥的那灘水也跟著（游遠了還在腳下）
      sun.position.copy(look).add(sunOff); sun.target.position.copy(look)
      if (pond) pond.position.set(look.x, pond.position.y, look.z)
    },
    render(renderer) {
      const prev = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha()
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear()
      renderer.render(sc, cam)
      renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca)
    },
  }
}

// 參考頁的 3D：Tripo 站姿模型（models/guide3d/編號.glb，prep.py 已經轉成：腳底 y=0、頭朝 +X、長 1），沒有骨架 → 整隻慢慢左右轉一點、輕微呼吸
let _g3loader = null
function loadG3(no) {
  _g3loader ??= new GLTFLoader()
  return new Promise((res, rej) => _g3loader.load(`models/guide3d/${String(no).padStart(3, '0')}.glb?v=${PLATES_V}`, (g) => res(g.scene), undefined, rej))
}
function makeStatic(obj, P = PLATE) {
  const sc = new THREE.Scene()
  sc.add(new THREE.HemisphereLight(0xf6f2e8, 0x8a7c66, 1.7))
  const sun = new THREE.DirectionalLight(0xfff3df, 2.4)
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005
  const S = sun.shadow.camera; S.left = S.bottom = -1.5; S.right = S.top = 1.5; S.near = 0.1; S.far = 20
  sun.position.set(-1.2, 3.6, 1.8); sc.add(sun, sun.target)
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false } })
  const pivot = new THREE.Group(); pivot.add(obj); sc.add(pivot)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.32 }))
  ground.receiveShadow = true; sc.add(ground)
  // 2026-12-02 使用者：嘴要朝左；左右擺的時候不能轉出框 → 模型轉 180°（頭到 -X），鏡頭鏡像到 -X 那側
  obj.rotation.y = Math.PI
  const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3())
  obj.position.x -= mid.x; obj.position.z -= mid.z; mid.x = mid.z = 0
  // 離轉軸最遠的點（擺動時會掃到的範圍，用整圈半徑保險）
  let r = 0; const v = new THREE.Vector3()
  obj.updateMatrixWorld(true)
  obj.traverse((o) => { if (!o.isMesh) return; const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i += 3) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); r = Math.max(r, Math.hypot(v.x, v.z)) } })
  const aspect = P.w / P.h * (CW / CH)
  const cam = new THREE.PerspectiveCamera(30, aspect, 0.05, 60)
  const tv = Math.tan(THREE.MathUtils.degToRad(15)), th = tv * aspect
  // 高：鳥高佔 72%；寬：轉到最橫時全長 2r 佔 86%（靠鏡頭那端再加 r 的深度）
  const dist = Math.max(size.y / 0.72 / 2 / tv, r / 0.86 / th + r)
  const dir = new THREE.Vector3(-Math.cos(1.1), 0.25, Math.sin(1.1)).normalize()   // 從頭那側偏 63°：看得到臉也看得到側面和尾巴；頭在畫面左邊
  cam.position.copy(mid).addScaledVector(dir, dist); cam.lookAt(mid)
  const rt = new THREE.WebGLRenderTarget(560, Math.round(560 * (P.h * CH) / (P.w * CW)), { samples: 4 })
  return {
    rt, ready: false, scene: sc, cam,
    setSilhouette() {},
    dispose() {
      rt.dispose(); sun.shadow.map?.dispose(); sun.shadow.map = null
      sc.traverse((o) => { if (!o.isMesh) return; o.geometry.dispose(); for (const m of [].concat(o.material)) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose() } })
    },
    update(t) {
      pivot.rotation.y = 0.35 * Math.sin(t * 0.35)
      const b = 1 + 0.012 * Math.sin(t * 2.4); obj.scale.set(1, b, 1)
    },
    render(renderer) {
      const prev = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha()
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear()
      renderer.render(sc, cam)
      renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca)
    },
  }
}

/* ---------- 書 ---------- */
// 2026-12-17 使用者「封面做高級一點、燙金再好一點、鳥畫好一點」：深綠書布＋真的會反光的燙金。
// 圖案是 ChatGPT 畫的戴勝（models/guide/cover_foil.webp，白＝金箔、黑＝書布；原圖在 tools/guide-cover），書名照語言用 canvas 壓上去。
// 兩張貼圖：color（顏色）、orm（R＝高低：布紋、金箔壓下去；G＝粗糙；B＝金屬）。金箔的光澤來自 foilEnv 那張小小的棚燈環境圖。
const COVER_IMG = new Image(); COVER_IMG.src = 'models/guide/cover_foil.webp'
const coverImg = new Promise((r) => { COVER_IMG.onload = COVER_IMG.onerror = () => r() })
function foilEnv() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256
  const g = c.getContext('2d')
  const v = g.createLinearGradient(0, 0, 0, 256); v.addColorStop(0, '#8d8270'); v.addColorStop(0.45, '#4a4236'); v.addColorStop(0.55, '#2a251d'); v.addColorStop(1, '#15120d')
  g.fillStyle = v; g.fillRect(0, 0, 512, 256)
  // 幾片柔光箱：封面一轉，亮帶就從金箔上滑過去
  g.globalCompositeOperation = 'lighter'
  for (const [x, w, a] of [[60, 26, 0.7], [128, 34, 0.95], [196, 20, 0.8], [262, 40, 0.7], [330, 24, 0.95], [400, 36, 0.75], [470, 18, 0.85]]) {
    const b = g.createLinearGradient(x - w, 0, x + w, 0); b.addColorStop(0, 'rgba(255,240,214,0)'); b.addColorStop(0.5, `rgba(255,240,214,${a})`); b.addColorStop(1, 'rgba(255,240,214,0)')
    g.fillStyle = b; g.save(); g.transform(1, 0, 0.35, 1, -45, 0); g.fillRect(x - w, 22, w * 2, 190); g.restore()
  }
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace
  return t
}
// 一塊書布：w×h 像素；drawFoil(g) 把要燙金的地方畫成白色；hinge＝書脊旁那條壓溝的位置
function cloth(w, h, drawFoil, hinge = 0) {
  const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
  let M = null
  if (drawFoil) { const c = mk(), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); drawFoil(g); M = g.getImageData(0, 0, w, h).data }
  const cc = mk(), co = mk(), gc = cc.getContext('2d'), go = co.getContext('2d'), ic = gc.createImageData(w, h), io = go.createImageData(w, h), C = ic.data, O = io.data
  // 每條經線、緯線粗細深淺不一樣
  const warp = Float32Array.from({ length: w }, () => Math.random()), weft = Float32Array.from({ length: h }, () => Math.random())
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) {
    const m = M ? M[k] / 255 : 0, over = ((x >> 1) + (y >> 1)) & 1
    const th = over ? 0.45 + 0.55 * warp[x >> 1 << 1] : 0.15 + 0.55 * weft[y >> 1 << 1], n = Math.random()
    const ex = Math.min(x, w - 1 - x), ey = Math.min(y, h - 1 - y), e = Math.min(ex, ey), wear = e < 7 ? (1 - e / 7) * 0.5 : 0   // 邊緣磨得亮一點
    const dx = hinge ? Math.abs(x - hinge) / 11 : 9, gv = dx < 1 ? 0.5 + 0.5 * Math.cos(dx * Math.PI) : 0   // 壓溝
    const s = (0.80 + 0.30 * th + 0.05 * n + wear) * (1 - 0.42 * gv)
    const f = 0.95 + 0.05 * n
    C[k] = 22 * s * (1 - m) + 246 * f * m; C[k + 1] = 44 * s * (1 - m) + 196 * f * m; C[k + 2] = 35 * s * (1 - m) + 104 * f * m; C[k + 3] = 255
    O[k] = 255 * ((0.62 + 0.30 * th) * (1 - m) + (0.30 + 0.05 * th) * m) * (1 - 0.7 * gv)
    O[k + 1] = 255 * (0.92 * (1 - m) + (0.25 + 0.10 * n) * m); O[k + 2] = 255 * m; O[k + 3] = 255
  }
  gc.putImageData(ic, 0, 0); go.putImageData(io, 0, 0)
  const map = new THREE.CanvasTexture(cc), orm = new THREE.CanvasTexture(co)
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = orm.anisotropy = 8
  return { map, orm }
}
function clothMat(env, tex) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, envMap: env, envMapIntensity: 1.9, roughness: 1, metalness: 1, bumpScale: 0.9 })
  m.setCloth = ({ map, orm }) => { for (const t of new Set([m.map, m.roughnessMap])) t?.dispose(); m.map = map; m.bumpMap = m.roughnessMap = m.metalnessMap = orm; m.needsUpdate = true }
  m.setCloth(tex)
  return m
}
const COVER_W = 1080, COVER_H = Math.round(1080 * (PH + 0.06) / (PW + 0.04)), HINGE = 34
function foilText(g, text, x, y, sp, max) {   // 字距拉開、置中；太寬就整行縮小
  g.save(); g.textAlign = 'left'
  const ch = [...text], ws = ch.map((c) => g.measureText(c).width), W = ws.reduce((a, b) => a + b, 0) + sp * (ch.length - 1), k = Math.min(1, max / W)
  g.translate(x, y); g.scale(k, k)
  let q = -W / 2; ch.forEach((c, i) => { g.fillText(c, q, 0); q += ws[i] + sp })
  g.restore(); return W * k
}
function coverFoil(g) {
  const x0 = 78, w = COVER_W - x0 - 40, h = COVER_H - 80, y0 = 40, cx = x0 + w / 2, Y = (v) => y0 + h * v
  if (COVER_IMG.naturalWidth) g.drawImage(COVER_IMG, x0, y0, w, h)
  g.fillStyle = g.strokeStyle = '#fff'; g.textBaseline = 'alphabetic'
  const rule = (y, r) => {   // 兩邊漸細的線＋中間菱形
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * 22, y - 1.8); g.lineTo(cx + s * r, y - 0.5); g.lineTo(cx + s * r, y + 0.5); g.lineTo(cx + s * 22, y + 1.8); g.fill(); g.beginPath(); g.arc(cx + s * 20, y, 3, 0, 7); g.fill() }
    g.beginPath(); g.moveTo(cx, y - 8); g.lineTo(cx + 10, y); g.lineTo(cx, y + 8); g.lineTo(cx - 10, y); g.fill()
  }
  if (LANG === 'en') {
    g.font = `600 90px ${SERIF}`; foilText(g, 'FIELD GUIDE', cx, Y(0.168), 8, w * 0.64)
    rule(Y(0.196), 190)
    g.font = `500 42px ${SERIF}`; foilText(g, 'TO THE BIRDS', cx, Y(0.240), 13, w * 0.6)
  } else {
    g.font = `600 122px ${SERIF}`; foilText(g, tr('鳥類圖鑑'), cx, Y(0.170), 26, w * 0.74)
    rule(Y(0.204), 190)
    g.font = `500 30px Georgia,"Times New Roman",serif`; foilText(g, 'FIELD GUIDE TO THE BIRDS', cx, Y(0.240), 7, w * 0.6)
  }
  g.font = `500 ${LANG === 'en' ? 30 : 34}px ${SERIF}`; const nm = tr('鳥類生態園'); foilText(g, LANG === 'en' ? nm.toUpperCase() : nm, cx, Y(0.955), LANG === 'en' ? 6 : 14, w * 0.5)
}
function spineFoil(g) {   // 書脊：幾道金線
  for (const v of [0.05, 0.16, 0.84, 0.95]) { g.fillStyle = '#fff'; g.fillRect(0, 720 * v, 64, 6); g.fillRect(0, 720 * v + 11, 64, 2) }
}
// 蝴蝶頁：橄欖綠底＋小羽毛連續圖樣
function endTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * PH)
  const g = c.getContext('2d'); g.fillStyle = '#a9b48f'; g.fillRect(0, 0, c.width, c.height)
  g.lineCap = 'round'
  for (let r = 0; r * 44 < c.height + 44; r++) for (let q = 0; q * 50 < c.width + 50; q++) {
    g.save(); g.translate(q * 50 + (r % 2) * 25, r * 44); g.rotate(((r + q) % 2 ? 1 : -1) * 0.55)
    g.fillStyle = 'rgba(240,234,208,.8)'; g.beginPath(); g.moveTo(0, -15); g.quadraticCurveTo(9, -3, 0, 12); g.quadraticCurveTo(-9, -3, 0, -15); g.fill()
    g.strokeStyle = 'rgba(96,110,74,.75)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -12); g.lineTo(0, 18)
    for (let k = -8; k < 10; k += 4) { g.moveTo(0, k + 2); g.lineTo(4, k - 2); g.moveTo(0, k + 2); g.lineTo(-4, k - 2) }
    g.stroke(); g.restore()
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

export function createGuide({ renderer, getRecords, onClose, onRead = () => {}, sfx = () => {}, catalog = false }) {
  CATALOG = catalog
  const scene = new THREE.Scene()
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
  scene.add(cam)
  scene.add(new THREE.HemisphereLight(0xfff4e4, 0x5a4a3a, 1.4))
  const key = new THREE.DirectionalLight(0xfff0d8, 1.8); key.position.set(-1.2, 1.6, 3); scene.add(key)
  // 背後的遊戲畫面調暗
  const dim = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x0c120e, transparent: true, opacity: 0, depthWrite: false }))
  dim.position.z = -20; dim.renderOrder = -1; cam.add(dim)

  // 2026-12-16 使用者「打開圖鑑會卡」：書開著時後面的公園改用定格圖（main.js 打開那一格拍的），不再每格用 2 倍解析度重畫整個公園
  const bgU = { map: { value: null } }
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: bgU, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(map, vUv).rgb, 1.0); }' }))   // 圖是從畫布拷來的，已經是最後的顏色：不再轉換
  bg.frustumCulled = false; bg.renderOrder = -2; bg.visible = false; scene.add(bg)
  const setBackdrop = (tex) => { bgU.map.value = tex; bg.visible = !!tex }

  const book = new THREE.Group(); scene.add(book)
  const env = foilEnv()
  const board = clothMat(env, cloth(256, 340)), front = clothMat(env, cloth(64, 64)), spineM = clothMat(env, cloth(64, 720, spineFoil))
  coverImg.then(() => front.setCloth(cloth(COVER_W, COVER_H, coverFoil, HINGE)))
  const endpaper = new THREE.MeshStandardMaterial({ color: 0xffffff, map: endTex(), roughness: 0.9 })
  const edge = new THREE.MeshStandardMaterial({ color: 0xe9dfc6, roughness: 0.95 })
  const BT = 0.024, BLOCK = 0.05
  // 右邊：封底＋書頁塊；左邊的書頁塊翻開才看得到
  const back = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.04, PH + 0.06, BT), [board, board, board, board, endpaper, board])
  back.position.set(PW / 2 + 0.01, 0, -BLOCK - BT / 2); book.add(back)
  const blockR = new THREE.Mesh(new THREE.BoxGeometry(PW, PH, BLOCK), edge); blockR.position.set(PW / 2, 0, -BLOCK / 2); book.add(blockR)
  const blockL = blockR.clone(); blockL.position.x = -PW / 2; book.add(blockL)
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(BLOCK * 0.9, BLOCK * 0.9, PH + 0.06, 16, 1, false, Math.PI, Math.PI), spineM)
  spine.position.z = -BLOCK; book.add(spine)
  // 封面：繞書脊轉，闔著蓋在右邊、翻開躺到左邊（左邊書頁塊的下面）
  const coverPivot = new THREE.Group(); book.add(coverPivot)
  const cover = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.04, PH + 0.06, BT), [board, board, board, board, front, endpaper])
  cover.position.set(PW / 2 + 0.01, 0, BT / 2 + 0.004); coverPivot.add(cover)

  const plane = () => new THREE.PlaneGeometry(PW, PH, 1, 1).translate(PW / 2, 0, 0)
  const leftPage = new THREE.Mesh(plane(), null); leftPage.position.set(-PW, 0, 0.002); book.add(leftPage)
  const rightPage = new THREE.Mesh(plane(), null); rightPage.position.set(0, 0, 0.002); book.add(rightPage)
  // 翻的那張紙：正面＝右頁、背面＝下一個跨頁的左頁；頂點每格重算（沿書脊轉、外緣慢一點＝彎）
  const SEG = 36
  const leafGeo = new THREE.PlaneGeometry(PW, PH, SEG, 1).translate(PW / 2, 0, 0)
  const leafU = Float32Array.from({ length: leafGeo.attributes.position.count }, (_, i) => leafGeo.attributes.position.getX(i))
  const leafF = new THREE.Mesh(leafGeo, null), leafB = new THREE.Mesh(leafGeo, null)
  leafF.position.z = leafB.position.z = 0.006
  book.add(leafF, leafB)
  function bendLeaf(th, dirn) {
    const p = leafGeo.attributes.position, col = []
    let x = 0, z = 0
    for (let k = 0; k <= SEG; k++) {
      const u = k / SEG
      col.push([x, z])
      const a = th - dirn * 0.75 * Math.sin(th) * u ** 1.4
      x += Math.cos(a) * PW / SEG; z += Math.sin(a) * PW / SEG
    }
    for (let i = 0; i < p.count; i++) { const k = Math.round(leafU[i] / PW * SEG); p.setX(i, col[k][0]); p.setZ(i, col[k][1]) }
    p.needsUpdate = true; leafGeo.computeBoundingSphere()
  }

  // 跨頁 0 是扉頁＋前言；1～FRONT-1 是目錄；跨頁 s（FRONT～）是 BIRDS[s - FRONT]
  const NS = N_ALL + FRONT
  const TOC_S = 1
  let recs = [], infos = [], unread = []
  const mats = new Map()   // key 'L3' / 'R3' / 'B3'（背面用的左頁）→ 材質
  // 扉頁的水彩圖比書晚載完（圖鑑網頁一打開就翻開）：載完把扉頁重畫，不然會停在舊的線稿藍鵲
  FRONT_IMG.addEventListener('load', () => { for (const k of ['L0', 'B0']) { const m = mats.get(k); if (m) { if (k === 'L0') m.uniforms.map.value.dispose(); mats.delete(k) } } })
  const dioramas = new Map()
  function refresh() {
    const r = getRecords()
    infos = ENTRIES.map((e) => (e.park && (r[e.park.id] ?? (CATALOG ? { n: 0, best: 0 } : null))) || null); recs = infos.map(Boolean); unread = infos.map((o) => !!o?.unread)
    for (const m of mats.values()) m.uniforms.map.value.dispose()
    mats.clear()
    for (const [id, d] of dioramas) d.setSilhouette(!CATALOG && !r[id])
  }
  function texFor(side, s) {
    if (s === 0) return side === 'L' ? titlePage() : prefacePage(recs.filter(Boolean).length, unread.filter(Boolean).length)
    if (s < FRONT) return tocPage((s - 1) * 2 + (side === 'R' ? 1 : 0), recs, unread)
    const i = s - FRONT
    const e = ENTRIES[i]
    if (!e.park) return side === 'L' ? refLeft(e, i) : refRight(e, i)
    return side === 'L' ? birdLeft(e.park, i, recs[i], unread[i]) : birdRight(e.park, i, recs[i], infos[i])
  }
  function mat(kind, s) {
    const k = kind + s
    if (!mats.has(k)) {
      const m = kind === 'B' ? pageMat(mat('L', s).uniforms.map.value, 1) : pageMat(texFor(kind, s))
      if (kind === 'R' && !CATALOG && s >= FRONT && recs[s - FRONT]) sealRect(+ENTRIES[s - FRONT].no, m.uniforms.sealR.value)   // 拍到過：蓋章
      mats.set(k, m)
    }
    const m = mats.get(k)
    if (kind === 'L' && s === 0 && FRONTIS_LIVE) {
      const d = frontis()
      m.uniforms.plate.value = d.rt.texture; m.uniforms.hasPlate.value = d.ready ? 1 : 0
      m.uniforms.rect.value.set(FRONTIS.x, FRONTIS.y, FRONTIS.w, FRONTIS.h); m.uniforms.fade.value = 0.2
    }
    if (kind === 'R' && s >= FRONT && (ENTRIES[s - FRONT].park || ENTRIES[s - FRONT].m3d)) {
      const d = diorama(s)
      m.uniforms.plate.value = d.rt.texture; m.uniforms.hasPlate.value = d.ready ? 1 : 0
    }
    return m
  }
  const dioWait = new Set(), BLANK_D = { rt: { texture: new THREE.Texture() }, ready: false, update() {}, render() {}, setSilhouette() {} }
  function diorama(s) {
    const e3 = ENTRIES[s - FRONT], b = e3.park
    if (!b) {
      if (!e3.m3d) return BLANK_D
      const k = 'ref' + e3.no
      let d = dioramas.get(k)
      if (!d) {
        if (dioWait.has(k)) return BLANK_D
        dioWait.add(k)
        loadG3(e3.no).then((obj) => {
          dioWait.delete(k)
          const d2 = makeStatic(obj)
          if (s < st.spread + KEEP[0] || s > st.spread + KEEP[1]) { d2.dispose(); return }   // 載完時已經翻走了：不留
          d2.update(0); dioramas.set(k, d2)
          renderer.compileAsync(d2.scene, d2.cam).then(() => { d2.ready = true })
        }).catch(() => {})   // 載不到：這頁就沒插圖（不重試）
        return BLANK_D
      }
      return d
    }
    let d = dioramas.get(b.id)
    if (!d) {
      // 2026-11-11 串流載入：這隻鳥的模型可能還沒載到 → 先回一張空白（hasPlate 0，頁面照常畫文字），背景載完把這一頁的材質丟掉重做
      if (dioWait.has(b.id)) return BLANK_D
      try { d = makeDiorama(b) } catch (e) {
        if (!(e instanceof MissingModel)) throw e
        dioWait.add(b.id)
        if (modelFailed(e.model)) return BLANK_D   // 檔案真的沒有：這一頁就不畫插圖，不要一直重試
        Promise.all([...modelsFor(b.id).map(ensureModel), ensureModel(e.model)]).then(() => { dioWait.delete(b.id); const m = mats.get('R' + s); if (m) { m.uniforms.map.value.dispose(); mats.delete('R' + s) } })
        return BLANK_D
      }
      dioramas.set(b.id, d)
      d.setSilhouette(!CATALOG && !recs[s - FRONT])   // 2026-12-18 使用者定案：左頁全部看得到，右頁沒拍到的先給黑影，拍到才上色＋蓋章（圖鑑網頁、園區沒有的鳥維持彩色）
      d.update(0, 0.016)
      // 先在背景編好著色器（鳥的材質在這個小場景裡的燈光組合不一樣），好了才開始畫
      renderer.compileAsync(d.scene, d.cam).then(() => { d.ready = true })
    }
    return d
  }
  // 翻到某隻鳥那一頁＝讀過：存檔、目錄重畫（那一頁這次還留著 NEW，下次打開才拿掉）
  function markRead(s) {
    if (s < FRONT || !unread[s - FRONT]) return
    unread[s - FRONT] = false; onRead(ENTRIES[s - FRONT].park.id)
    // 前言（新紀錄數）和目錄（NEW）重畫
    for (let q = 0; q < FRONT; q++) for (const k of (q ? ['L', 'R', 'B'] : ['R']).map((c) => c + q)) { const m = mats.get(k); if (m) { if (k[0] !== 'B') m.uniforms.map.value.dispose(); mats.delete(k) } }
  }
  // 扉頁插圖：帝雉（地上的鳥，沒有樹枝被切到），永遠是彩色（跟有沒有拍到無關），自己一個小場景
  let frontD = null
  function frontis() {
    if (!frontD) {
      frontD = makeDiorama(BIRDS.find((b) => b.id === 'mikado') ?? BIRDS[0], FRONTIS, 1.45)
      frontD.update(0, 0.016)
      renderer.compileAsync(frontD.scene, frontD.cam).then(() => { frontD.ready = true })
    }
    return frontD
  }
  // 2026-12-02 使用者「改成翻離開就釋放，就是他會放久就當掉」：書頁貼圖（每頁 900×1188 起跳）和右頁小場景以前翻過就一直留著（書頁要闔上再打開才清），
  // 一路翻下去 GPU 記憶體一直漲。現在只留目前跨頁前後幾頁（KEEP），目錄和扉頁（s < FRONT）照舊留著；翻回來會重畫／重建
  const KEEP = [-2, 3]
  function prune(c) {
    const keep = (s) => s < FRONT || (s >= c + KEEP[0] && s <= c + KEEP[1])
    for (const [k, m] of [...mats]) {
      const sp = +k.slice(1)
      if (keep(sp)) continue
      if (k[0] !== 'B') m.uniforms.map.value.dispose()
      m.dispose(); mats.delete(k)
    }
    const want = new Set()
    for (let sp = Math.max(FRONT, c + KEEP[0]); sp <= Math.min(NS - 1, c + KEEP[1]); sp++) { const e = ENTRIES[sp - FRONT]; if (e) want.add(e.park ? e.park.id : 'ref' + e.no) }
    for (const [k, d] of [...dioramas]) { if (want.has(k)) continue; d.dispose?.(); dioramas.delete(k) }
  }
  const warmAround = (s) => { for (const k of [s - 1, s, s + 1, s + 2]) if (k >= FRONT && k < NS) diorama(k) }
  // 參考頁的插圖載完：那一頁重畫
  // 介紹資料載完：所有參考頁的左頁（和它背面 B）丟掉重畫
  onWorld = () => { if (!worldData()) return; for (const [k, m] of [...mats]) { const s = +k.slice(1); if ((k[0] === 'L' || k[0] === 'B') && s >= FRONT) { if (k[0] === 'L') m.uniforms.map.value.dispose(); mats.delete(k) } } }
  onInfo = () => { for (const [k, m] of [...mats]) { const s = +k.slice(1); const e = ENTRIES[s - FRONT]; if ((k[0] === 'L' || k[0] === 'B') && e && !e.park) { if (k[0] === 'L') m.uniforms.map.value.dispose(); mats.delete(k) } } }
  onPlate = (no) => { const i0 = ENTRIES.findIndex((e) => e.no === no); if (i0 < 0) return; const s = i0 + FRONT; const m = mats.get('R' + s); if (m) { m.uniforms.map.value.dispose(); mats.delete('R' + s) } }

  // 狀態
  const st = { open: false, t: 0, target: 0, spread: 0, flip: null, time: 0, hold: 0.7 }   // hold：這次進來第一次打開書，封面停 0.7 秒給人看
  const hud = document.createElement('div')
  hud.className = 'guide-ui'; hud.hidden = true
  hud.innerHTML = `<button class="x" aria-label="${tr('關閉')}"><svg width="18" height="18" viewBox="0 0 18 18"><path d="M3 3l12 12M15 3L3 15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>
    <div class="guide-hint">${COARSE ? tr('左右滑動翻頁') : tr('← → 翻頁　Home 回目錄　E 闔上')}</div>`
  document.body.appendChild(hud)
  hud.querySelector('.x').onclick = () => close()

  function open() {
    if (st.open) return
    refresh()
    st.open = true; st.target = 1; hud.hidden = false; document.body.classList.add('guide-open')   // 看圖鑑時右上的錢、時間、氣溫、委託和準心都藏起來（game.css）
    prune(st.spread); warmAround(st.spread); markRead(st.spread)
  }
  function close(why) { hideMap();
    if (!st.open || CATALOG) return
    setHover(null)
    st.open = false; st.target = 0; hud.hidden = true; st.flip = null; document.body.classList.remove('guide-open')
    onClose?.(why)
  }
  function turn(dirn) {
    if (!st.open || st.t < 0.98) return
    if (st.flip) { if (st.flip.queue === 0) st.flip.queue = dirn; return }
    jump(st.spread + dirn)
  }
  // 2026-11-14 圖鑑網頁在直的手機上：一次只看一頁（整個寬度），點右邊＝看右頁／翻下一頁，點左邊＝看左頁／翻回上一頁
  let side = 0, sideX = -PW / 2
  const portrait = () => CATALOG && renderer.domElement.clientWidth / renderer.domElement.clientHeight < 0.8
  function step(d) { hideMap();
    if (!portrait()) return turn(d)
    if (d > 0 && side === 0) { side = 1; return }
    if (d < 0 && side === 1) { side = 0; return }
    turn(d); if (st.flip) side = d > 0 ? 0 : 1
  }
  // 2026-11-14 使用者「手機版畫面變大」：直的手機雙指縮放（1～3 倍）、放大後單指拖曳；放大時點書頁中間不翻頁（只有點左右邊緣 15% 才翻）
  const zm = { z: 1, x: 0, y: 0, moved: false, t0: null }
  const tpts = (e) => [...e.touches].map((t) => [t.clientX, t.clientY])
  const el = renderer.domElement
  el.style.touchAction = 'none'
  el.addEventListener('touchstart', (e) => {
    if (!portrait()) return
    const p = tpts(e); zm.t0 = { p, z: zm.z, x: zm.x, y: zm.y }; if (p.length > 1) zm.moved = true
    if (e.touches.length === 1) zm.moved = false
  }, { passive: true })
  el.addEventListener('touchmove', (e) => {
    if (!portrait() || !zm.t0) return
    e.preventDefault()
    const p = tpts(e), s = zm.t0, H = el.clientHeight, upp = 2 * Math.tan(THREE.MathUtils.degToRad(15)) * cam.position.z / H   // 每個螢幕像素＝幾個書的單位
    if (p.length > 1 && s.p.length > 1) {
      const d0 = Math.hypot(s.p[0][0] - s.p[1][0], s.p[0][1] - s.p[1][1]), d1 = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])
      zm.z = Math.min(2.5, Math.max(1, s.z * d1 / Math.max(1, d0))); zm.moved = true
    } else if (p.length === 1 && s.p.length === 1 && zm.z > 1.02) {
      const dx = p[0][0] - s.p[0][0], dy = p[0][1] - s.p[0][1]
      if (Math.hypot(dx, dy) > 6) zm.moved = true
      zm.x = s.x - dx * upp; zm.y = s.y + dy * upp
    } else if (p.length === 1 && s.p.length > 1) zm.t0 = { p, z: zm.z, x: zm.x, y: zm.y }   // 從兩指放開一指：接著單指拖
  }, { passive: false })
  el.addEventListener('touchend', (e) => { if (e.touches.length === 0) zm.t0 = null; else zm.t0 = { p: tpts(e), z: zm.z, x: zm.x, y: zm.y } })
  // 2026-12-16 使用者「iPad 看圖鑑可以用手左滑右滑嗎」：一根手指橫著滑，書頁跟著手指翻；滑超過一段或輕輕一撥＝翻過去，不夠就翻回來。
  // flip.e＝手指控制的翻頁進度（0～1），flip.goal＝放開後要去哪（1 翻過去、0 翻回來）；直拿的圖鑑網頁一次看一頁，放開才換頁
  let sw = null, swipedAt = -1e9
  const swEnd = (cancel) => {
    const s = sw; sw = null
    if (!s || !s.dir) return
    swipedAt = performance.now()
    const d = -s.dx * s.dir, go = !cancel && (d > innerWidth * 0.2 || (d > 24 && Math.max(s.v * -s.dir, d / Math.max(1, s.lt - s.t0)) > 0.3))   // 輕撥：放開前的速度、或整段的平均速度（像素／毫秒）夠快
    if (s.f) { if (st.flip === s.f) s.f.goal = go ? 1 : 0 } else if (go) step(s.dir)
  }
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) return swEnd(true)
    if (!st.open || st.t < 0.98 || (portrait() && zm.z > 1.02)) return
    const t = e.touches[0]; sw = { x: t.clientX, y: t.clientY, dx: 0, dir: 0, f: null, v: 0, lx: t.clientX, lt: e.timeStamp, t0: e.timeStamp }
  }, { passive: true })
  el.addEventListener('touchmove', (e) => {
    if (!sw || e.touches.length !== 1) return
    const t = e.touches[0], now = e.timeStamp, dx = t.clientX - sw.x, dy = t.clientY - sw.y
    sw.v = sw.v * 0.5 + (t.clientX - sw.lx) / Math.max(1, now - sw.lt) * 0.5; sw.lx = t.clientX; sw.lt = now; sw.dx = dx
    if (!sw.dir) {
      if (Math.hypot(dx, dy) < 12) return
      if (Math.abs(dx) < Math.abs(dy)) { sw = null; return }   // 直的滑不算
      sw.dir = dx < 0 ? 1 : -1; hideMap()
      if (!portrait() && !st.flip) { jump(st.spread + sw.dir); if (st.flip) { sw.f = st.flip; sw.f.e = 0 } }
    }
    if (sw.f) sw.f.e = clamp01((-dx * sw.dir - 12) / (innerWidth * 0.62))
  }, { passive: true })
  el.addEventListener('touchend', () => swEnd(false)); el.addEventListener('touchcancel', () => swEnd(true))
  // 直接翻到第 to 個跨頁（目錄點鳥名、回到目錄）：一張紙翻過去，紙的正面是現在的右頁、背面是目標的左頁
  function jump(to) { hideMap();
    if (!st.open || st.t < 0.98 || st.flip || to === st.spread || to < 0 || to >= NS) return
    st.flip = { dirn: Math.sign(to - st.spread), from: st.spread, to, p: 0, queue: 0 }
    sfx('page'); setHover(null)
    warmAround(to)
  }
  // 點書頁：打到哪一頁、換成畫布像素，看是不是點到目錄的一行、或「回到目錄」
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
  function pagePick(e) {
    if (st.flip || st.t < 0.98) return null
    const r = renderer.domElement.getBoundingClientRect()
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, cam)
    const hit = ray.intersectObjects([leftPage, rightPage], false)[0]
    if (!hit?.uv) return null
    const x = hit.uv.x * CW, y = (1 - hit.uv.y) * CH
    if (st.spread >= 1 && st.spread < FRONT) {
      const p = (st.spread - 1) * 2 + (hit.object === rightPage ? 1 : 0), step = tocStep()
      const r = Math.round((y - TOC_Y0 + 8) / step), i = p * TOC_PER + r
      if (r >= 0 && r < TOC_PER && i < N_ALL && x > TOC_X0 - 10 && x < TOC_X1 + 10) {
        const yc = TOC_Y0 + r * step - 8
        return { to: i + FRONT, key: 'row' + i, page: hit.object, box: [TOC_X0 - 12, yc - step / 2 + 1, TOC_X1 + 12, yc + step / 2 - 1] }
      }
    }
    if (st.spread >= FRONT && hit.object === rightPage && x > BACK.x0 && x < BACK.x1 && y > BACK.y0 && y < BACK.y1) return { to: TOC_S, key: 'back', page: rightPage, box: [BACK.x0 + 20, BACK.y0 + 6, BACK.x1, BACK.y1 - 4] }
    return null
  }
  // 世界分布小地圖：滑鼠移上去（手機點一下）放大成一張大地圖＋圖例
  function mapPick(e) {
    if (st.flip || st.t < 0.98 || st.spread < FRONT) return null
    const r = renderer.domElement.getBoundingClientRect()
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, cam)
    const hit = ray.intersectObjects([leftPage], false)[0]
    if (!hit?.uv) return null
    const i = st.spread - FRONT, b = mapBoxes.get(i)
    const x = hit.uv.x * CW, y = (1 - hit.uv.y) * CH
    return b && x > b[0] && x < b[2] && y > b[1] && y < b[3] ? i : null
  }
  const mapPop = document.createElement('div')
  mapPop.style.cssText = 'position:fixed;z-index:60;display:none;pointer-events:none;background:#f3ecdc;border:1px solid rgba(80,60,30,.35);border-radius:6px;box-shadow:0 10px 30px rgba(0,0,0,.35);padding:14px 16px 12px;color:#2d2a24;max-width:calc(100vw - 24px);box-sizing:border-box'
  document.body.appendChild(mapPop)
  let mapShown = -1, mapPinned = false
  function showMap(i, cx, cy) {
    const e = ENTRIES[i], rg = rangeOf(e.no)
    if (!rg) return hideMap()
    const vw = innerWidth, vh = innerHeight, w = Math.min(760, vw - 24), h = Math.round(w / MAPG.AR)
    if (mapShown !== i) {
      mapShown = i
      const nm = e.park ? e.park.name : (LANG === 'zh' || !e.en ? e.zh : e.en)
      mapPop.innerHTML = ''
      const t = document.createElement('div'); t.style.cssText = `font:600 18px ${SERIF};margin-bottom:2px`; t.textContent = `${tr('世界分布')}　${nm}`
      const d = document.createElement('div'); d.style.cssText = `font:15px ${SANS};color:#5d5546;margin-bottom:8px`; d.textContent = rg.text
      const c = document.createElement('canvas'), dpr = Math.min(2, devicePixelRatio || 1)
      c.width = w * dpr; c.height = h * dpr; c.style.cssText = `width:${w}px;height:${h}px;display:block`
      const g = c.getContext('2d'); g.scale(dpr, dpr)
      const used = drawRangeMap(g, 0, 0, w, h, rg.map)
      const lg = document.createElement('div'); lg.style.cssText = `font:14px ${SANS};color:#5d5546;margin-top:8px;display:flex;gap:16px;flex-wrap:wrap`
      for (const k of ['R', 'B', 'W', 'P']) if (used.includes(k)) lg.insertAdjacentHTML('beforeend', `<span><i style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${RCOL[k]};opacity:.8;margin-right:6px;vertical-align:-1px"></i>${tr(RLAB[k])}</span>`)
      lg.insertAdjacentHTML('beforeend', `<span><i style="display:inline-block;width:9px;height:9px;border-radius:50%;border:1.5px solid #2d2a24;margin-right:6px;vertical-align:0"></i>${tr('臺灣')}</span>`)
      mapPop.append(t, d, c, lg)
    }
    mapPop.style.display = 'block'
    const pw = mapPop.offsetWidth, ph = mapPop.offsetHeight
    let x = cx == null ? (vw - pw) / 2 : cx - pw / 2, y = cy == null ? (vh - ph) / 2 : cy - ph - 24
    if (cy != null && y < 12) y = cy + 24
    mapPop.style.left = Math.max(12, Math.min(vw - pw - 12, x)) + 'px'; mapPop.style.top = Math.max(12, Math.min(vh - ph - 12, y)) + 'px'
  }
  function hideMap() { mapPop.style.display = 'none'; mapShown = -1; mapPinned = false }
  // 滑過／按下的反白（按鈕手感）：一片半透明的綠色方塊疊在那一行（或「回到目錄」）上面，按下去變深、縮一點
  const hl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x5b6e3c, transparent: true, opacity: 0, depthWrite: false }))
  hl.visible = false; hl.renderOrder = 3
  let hover = null, pressed = false
  function setHover(pk) {
    const key = pk?.key ?? null
    if (key !== (hover?.key ?? null) && key) sfx('hover')
    hover = pk
    if (!pk) { hl.visible = false; return }
    const [x0, y0, x1, y1] = pk.box   // 畫布像素 → 頁面座標（頁面 x 0～PW、y -PH/2～PH/2）
    pk.page.add(hl)
    hl.position.set((x0 + x1) / 2 / CW * PW, (0.5 - (y0 + y1) / 2 / CH) * PH, 0.0015)
    hl.scale.set((x1 - x0) / CW * PW * (pressed ? 0.985 : 1), (y1 - y0) / CH * PH * (pressed ? 0.92 : 1), 1)
    hl.material.opacity = pressed ? 0.28 : 0.16
    hl.visible = true
  }
  addEventListener('keydown', (e) => {
    if (!st.open) return
    if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'PageDown') step(1)
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'PageUp') step(-1)
    else if (e.code === 'Home' || e.code === 'KeyT') { jump(TOC_S); side = 0 }
    else if (e.code === 'Escape') close('esc')
  })
  renderer.domElement.addEventListener('click', (e) => {
    if (!st.open || performance.now() - swipedAt < 400) return   // 剛剛是滑動翻頁，不算點
    if (mapPinned) { hideMap(); return }   // 點開的大地圖：再點一下關掉
    { const mi = mapPick(e); if (mi != null) { showMap(mi, matchMedia('(hover: hover)').matches ? e.clientX : null, matchMedia('(hover: hover)').matches ? e.clientY : null); mapPinned = !matchMedia('(hover: hover)').matches; return } }
    const pk = pagePick(e)
    pressed = false; setHover(null)
    if (portrait() && zm.moved) { zm.moved = false; return }   // 剛剛是縮放／拖曳，不算點
    if (pk) { sfx('click'); jump(pk.to); side = 0; zm.y = 9 }
    else if (portrait() && zm.z > 1.02) { const u = e.clientX / innerWidth; if (u < 0.15 || u > 0.85) { step(u > 0.5 ? 1 : -1); zm.x = u > 0.5 ? -9 : 9; zm.y = 9 } }   // 放大時：換頁後回到那一頁的上緣
    else step(e.clientX > innerWidth / 2 ? 1 : -1)
  })
  renderer.domElement.addEventListener('mousemove', (e) => {
    if (!st.open) return
    const pk = pagePick(e)
    const mi = pk ? null : mapPick(e)
    if (mi != null) showMap(mi, e.clientX, e.clientY); else if (!mapPinned) hideMap()
    renderer.domElement.style.cursor = pk ? 'pointer' : mi != null ? 'zoom-in' : ''
    setHover(pk)
  })
  renderer.domElement.addEventListener('mousedown', (e) => { if (st.open && hover) { pressed = true; setHover(hover) } })
  addEventListener('mouseup', () => { if (pressed) { pressed = false; if (hover) setHover(hover) } })
  let wheelT = 0
  addEventListener('wheel', (e) => { if (!st.open || performance.now() - wheelT < 350 || Math.abs(e.deltaY) < 4) return; wheelT = performance.now(); step(e.deltaY > 0 ? 1 : -1) })

  function render(dt) {
    if (st.t <= 0 && !st.open) return
    st.time += dt
    st.t = st.target >= st.t ? Math.min(1, st.t + dt / 1.5) : Math.max(0, st.t - dt / 0.6)   // >=：以前開到 1 之後會被當成「要闔上」扣一點，t 在 0.97～1 之間跳，翻頁（要 ≥ 0.98）約一半按了沒反應
    if (st.hold > 0 && st.target === 1 && st.t > 0.31) { st.t = 0.31; st.hold -= dt }
    const t = st.t
    // 0～0.35：從下面升上來；0.3～0.85：封面翻開；鏡頭一路拉近
    const rise = ease(clamp01(t / 0.35)), opn = ease(clamp01((t - 0.3) / 0.55))
    dim.material.opacity = 0.62 * clamp01(t / 0.3)
    coverPivot.rotation.y = -Math.PI * opn
    coverPivot.position.z = -(BLOCK + BT + 0.01) * opn   // 翻開後躺到左邊書頁塊的底下
    blockL.visible = opn > 0.5
    book.position.set(-PW / 2 * (1 - opn), -2.2 * (1 - rise), 0)
    book.rotation.set(-0.55 * (1 - rise) - 0.12 * (1 - opn), (0.25 - 0.22 * (1 - Math.max(0, st.hold) / 0.7)) * (1 - opn), 0.06 * (1 - opn))   // 停的時候慢慢轉正，亮帶從金箔上滑過
    const asp = renderer.domElement.clientWidth / renderer.domElement.clientHeight
    if (cam.aspect !== asp) { cam.aspect = asp; cam.updateProjectionMatrix() }
    const tn = Math.tan(THREE.MathUtils.degToRad(15))
    const fitOpen = Math.max((PH + 0.22) / 2 / tn, (2 * PW + 0.28) / 2 / tn / asp)
    const fitClosed = Math.max((PH + 0.1) / 2 / tn / 0.62, (PW + 0.1) / 2 / tn / asp / 0.62)
    if (portrait()) {
      const fitPage = Math.max((PH + 0.06) / 2 / tn, (PW + 0.012) / 2 / tn / asp) / zm.z
      sideX += ((side ? PW / 2 : -PW / 2) - sideX) * Math.min(1, dt * 9)
      const hh = tn * fitPage, hw = hh * asp, mx = Math.max(0, PW / 2 - hw + 0.01), my = Math.max(0, PH / 2 - hh + 0.02)   // 拖曳不超出這一頁
      zm.x = Math.max(-mx, Math.min(mx, zm.x)); zm.y = Math.max(-my, Math.min(my, zm.y))
      const cx = (sideX + zm.x) * opn, cy = zm.y * opn
      cam.position.set(cx, cy, THREE.MathUtils.lerp(fitClosed, fitPage, opn)); cam.lookAt(cx, cy, 0)
    } else { cam.position.set(0, 0, THREE.MathUtils.lerp(fitClosed, fitOpen, opn)); cam.lookAt(0, 0, 0) }

    // 頁面
    const f = st.flip
    if (f) {
      if (f.e == null) f.p = Math.min(1, f.p + dt / 0.75)
      else if (f.goal != null) { f.e = clamp01(f.e + (f.goal ? dt : -dt) / 0.42); if (f.goal && f.e >= 1) f.p = 1; else if (!f.goal && f.e <= 0) { const q = f.queue; st.flip = null; prune(st.spread); if (q) turn(q) } }   // 手指放開後：接著翻完，或翻回來
      if (f.p >= 1) {
        st.spread = f.to; markRead(f.to); prune(f.to)
        const q = f.queue; st.flip = null
        if (q) turn(q)
      }
    }
    const F = st.flip
    let A, B
    if (F) { A = Math.min(F.from, F.to); B = Math.max(F.from, F.to) } else A = B = st.spread   // 跳頁時 A、B 不相鄰：左頁 A、右頁 B，翻的紙正面 A 的右頁、背面 B 的左頁
    leftPage.material = mat('L', A); rightPage.material = mat('R', B)
    leafF.visible = leafB.visible = !!F
    if (F) {
      leafF.material = mat('R', A); leafB.material = mat('B', B)
      leafB.material.side = THREE.BackSide; leafF.material.side = THREE.FrontSide
      const e = F.e ?? ease(F.p), th = F.dirn > 0 ? Math.PI * e : Math.PI * (1 - e)
      bendLeaf(th, F.dirn)
      const sh = 0.78 + 0.22 * Math.abs(Math.cos(th))
      leafF.material.uniforms.shade.value = sh; leafB.material.uniforms.shade.value = sh
      // 翻起來的紙在下面兩頁投一點陰影
      const lift = Math.sin(th)
      mat('L', A).uniforms.shade.value = 1 - 0.18 * lift * (th > Math.PI / 2 ? 1 : 0.4)
      mat('R', B).uniforms.shade.value = 1 - 0.18 * lift * (th < Math.PI / 2 ? 1 : 0.4)
    } else { mat('L', A).uniforms.shade.value = 1; mat('R', B).uniforms.shade.value = 1 }
    leftPage.visible = opn > 0.5
    // 看得到的右頁插圖：每格更新鳥的動作、畫到貼圖
    for (const s of new Set(F ? [A, B] : [A])) {
      if (s < FRONT || (!F && s !== st.spread) || !(ENTRIES[s - FRONT].park || ENTRIES[s - FRONT].m3d)) continue
      const d = diorama(s)
      if (!d.ready) continue
      d.update(st.time, dt); d.render(renderer)
      mat('R', s).uniforms.hasPlate.value = 1
    }
    // 扉頁的插圖：看得到左頁 0 時也每格畫
    if (FRONTIS_LIVE && A === 0 && opn > 0.3) { const d = frontis(); if (d.ready) { d.update(st.time, dt); d.render(renderer); mat('L', 0).uniforms.hasPlate.value = 1 } }
    if (st.spread >= FRONT && !F && (ENTRIES[st.spread - FRONT].park || ENTRIES[st.spread - FRONT].m3d)) { const d = diorama(st.spread); if (d.ready) { mat('R', st.spread).uniforms.hasPlate.value = 1 } }

    const ac = renderer.autoClear
    renderer.autoClear = false; renderer.clearDepth()
    renderer.render(scene, cam)
    renderer.autoClear = ac
  }
  return { setBackdrop, open, close, render, turn, jump, step, zm, get isOpen() { return st.open }, get visible() { return st.t > 0 }, st, dbg: { scene, cam, leftPage, rightPage, mats, dim, dioramas } }
}
export { makeDiorama as _makeDiorama }   // 測試腳本用（離線拍圖鑑插圖）
