// 老闆評照片：價錢由遊戲算的客觀數據定（公平、穩定），評語先用寫好的規則；
// 之後換成本地 LLM（看照片＋這些數據講評，價錢在估價上下 20% 內調整）
import { t as tr, LANG } from '../i18n.js'
import { ruleNotes } from './scoring.js'
const pick = (a) => tr(a[Math.floor(Math.random() * a.length)])

export function ruleJudge(p) {
  const s = p.subject, lines = []
  if (p.score >= 85) lines.push(pick(['這張可以掛在店裡了！', '漂亮，構圖、對焦都到位。', '少見的好照片，我出高一點。']))
  else if (p.score >= 70) lines.push(pick(['拍得不錯。', '還行，可以收。', '這張有水準。']))
  else lines.push(pick(['普普通通，只能算你便宜。', '勉強收，下次拍好一點。', '這張……我只能算你便宜一點。']))
  const blurDay = p.taste?.id === 'blur' && p.tasteHit > 0.35
  if (blurDay) { /* 今天老闆就是要糊的，不唸 */ }
  else if ((s.focusSharp ?? s.sharp) < 0.5) lines.push(tr('焦點跑掉了，鳥是糊的。'))
  else if (p.notes.includes(tr('手震，快門太慢'))) lines.push(tr('手抖了，整張都糊，快門要快一點。'))
  else if (p.notes.includes(tr('鳥在動，快門不夠快'))) lines.push(tr('鳥在動、快門太慢，拖出殘影了。'))
  if (p.notes.includes(tr('曝光過度，太亮'))) lines.push(tr('太亮了，白的地方都沒細節。'))
  if (p.notes.includes(tr('曝光不足，太暗'))) lines.push(tr('有點暗，看不太清楚。'))
  if (p.notes.includes(tr('雜訊很多'))) lines.push(tr('顆粒好粗，ISO 太高了吧。'))
  // 2026-12-12 攝影規則（老闆口氣，最多講兩條）＋今天的口味
  const R = new Set(ruleNotes(s)), say = []
  if (R.has(tr('鳥朝畫面外看，前面沒留空間'))) say.push(tr('鳥往外看，前面要多留點空間給牠。'))
  if (R.has(tr('背對鏡頭，看不到臉'))) say.push(tr('拍到屁股了，等牠轉過來嘛。'))
  if (R.has(tr('鳥在陰影裡，光線平淡'))) say.push(tr('牠躲在陰影裡，光有點平。'))
  if (R.has(tr('從上往下拍，角度太高'))) say.push(tr('從上面往下拍，蹲低一點跟牠平視會更好。'))
  if (R.has(tr('背景太近、很雜'))) say.push(tr('背景太雜了，找個後面空一點的位置。'))
  if (R.has(tr('眼睛落在三分線交點'))) say.push(tr('眼睛擺在三分點上，構圖很舒服。'))
  if (R.has(tr('順光，眼睛有光'))) say.push(tr('順光，眼睛裡有一點光，很有神。'))
  if (R.has(tr('前景框住了鳥'))) say.push(tr('前面的枝葉把牠框起來，有偷看的感覺。'))
  if (R.has(tr('背景乾淨'))) say.push(tr('背景乾乾淨淨，鳥很跳。'))
  lines.push(...say.slice(0, 2))
  if (p.taste && p.tasteHit > 0.35) lines.push(tr('這就是我今天想要的（{t}），多給你一點！', { t: tr(p.taste.name) }))
  if (s.visible < 0.6) lines.push(tr('前面有東西擋住。'))
  if (s.inside < 0.85) lines.push(tr('鳥被切到了，留點空間。'))
  if (s.area < 0.006) lines.push(tr('鳥太小了，換支長一點的鏡頭吧。'))
  if (s.act === 'dive') lines.push(tr('入水那一瞬間！很難抓到。'))
  else if (s.act === 'strike' || s.act === 'worm' || s.act === 'grub') lines.push(tr('捕食的瞬間，好。'))
  else if (s.act === 'danceleap') lines.push(tr('黑冠鶴跳起來張開翅膀——鶴的舞蹈是成對互相回應的。'))
  else if (s.act === 'danceflap') lines.push(tr('張開翅膀拍動、轉身，白色和栗色的翼斑一覽無遺。'))
  else if (s.act === 'crow') lines.push(tr('雄環頸雉挺直身子大聲「咯—咯」——這是在宣示地盤。'))
  else if (s.act === 'wingwhirr') lines.push(tr('叫完馬上快速振翅，翅膀拍得噗嚕嚕響，整套是雄雉的領域展示。'))
  else if (s.act === 'headdown') lines.push(tr('茶腹鳾頭朝下往下爬——一腳在上吊著、一腳在下撐著，啄木鳥做不到這樣。'))
  else if (s.act === 'barkprobe') lines.push(tr('尖嘴伸進樹皮裂縫裡找蟲，頭朝下時看得到從上面看不到的縫。'))
  else if (s.act === 'barkcatch') lines.push(tr('從樹皮縫裡叼出一隻小蟲！'))
  else if (s.act === 'footfeed') lines.push(tr('紫水雞用長腳趾抓著水草送到嘴邊吃——很少鳥會這樣用腳拿東西。'))
  else if (s.act === 'sweep') lines.push(tr('黑面琵鷺把匙嘴泡在水裡左右掃，靠觸覺找魚蝦——這才是牠真正的吃法。'))
  else if (s.act === 'fishcatch') lines.push(tr('掃到了！匙嘴尖夾著一條小魚。'))
  else if (s.act === 'nightcall') lines.push(tr('夜間鳴叫！黃嘴角鴞抬起頭、喉嚨一鼓，吹出兩聲短促的口哨——牠在宣告這片山林是牠的。'))
  else if (s.act === 'listen') lines.push(tr('叫完停下來聆聽：黃嘴角鴞在等附近的同類回應。'))
  else if (s.act === 'conceal') lines.push(tr('擬態偽裝！領角鴞發現你了：身體拉高變瘦、耳羽豎起，假裝自己是一截樹皮，只有頭慢慢轉過來盯著你。'))
  else if (s.act === 'tailflick') lines.push(tr('翹尾！栗背林鴝停下來把尾巴快速往上一翹再放下，連續好幾下——鶲類和鴝類常這樣，可能是在提醒附近的同伴或嚇出地上的小蟲。'))
  else if (s.act === 'crestalert') lines.push(tr('豎冠警戒！白頭翁停下來把頭頂的羽毛微微豎起、脖子伸長，頭一下轉向這邊、一下轉向那邊——牠在確認附近的動靜，確定安全才會放鬆下來。'))
  else if (s.act === 'owlscan') lines.push(tr('轉頭掃視！褐林鴞停在枝上一動也不動，只把頭慢慢轉向一側、停住聆聽，再慢慢轉回來——貓頭鷹的眼睛幾乎不能轉動，要靠轉頭看四周，再用耳朵找出聲音的方向。'))
  else if (s.act === 'upend') lines.push(tr('倒立覓食！花嘴鴨把頭伸進水裡、屁股翹出水面，在吃水底的水草和種子。'))
  else if (s.act === 'tumbledive') lines.push(tr('翻滾俯衝！小辮鴴在空中側翻、頭朝下往下掉再急轉——這是牠在宣示繁殖地盤。'))
  else if (s.act === 'tumbleflight') lines.push(tr('小辮鴴的展示飛行，寬圓的翅膀拍得又慢又深，會發出嗡嗡聲。'))
  else if (s.act === 'songflight') lines.push(tr('小雲雀一邊振翅爬升一邊唱——在高空唱歌是牠宣示地盤的方式。'))
  else if (s.act === 'quarter') lines.push(tr('草鴞貼著草頂來回低飛，在用耳朵找老鼠。'))
  else if (s.act === 'pounce') lines.push(tr('撲進草裡那一下！腳往前伸、翅膀高舉，草鴞抓老鼠就是這樣。'))
  else if (s.act === 'capture') lines.push(tr('抓到老鼠了！草鴞在野外很難拍到這一刻。'))
  else if (s.act === 'headtilt') lines.push(tr('烏林鴞在歪頭聽——大大的臉盤就像碟形天線。'))
  else if (s.act === 'groundpounce') lines.push(tr('從枝頭撲向地面，腳已經伸出去了。'))
  else if (s.act === 'mousecapture') lines.push(tr('烏林鴞抓到老鼠了！聽音定位一擊命中。'))
  else if (s.act === 'excavate') lines.push(tr('五色鳥在鑿樹洞！嘴是牠的鑿子，木屑都噴出來了。'))
  else if (s.act === 'feedchick') lines.push(tr('叼著果子回來餵雛鳥——繁殖季才拍得到的畫面。'))
  else if (s.act === 'nestenter') lines.push(tr('正要鑽進樹洞，只剩半個身子在外面。'))
  else if (s.act === 'bowing') lines.push(tr('斑鳩在鞠躬求偶！鼓起脖子、一下一下點頭，被你拍到了。'))
  else if (s.act === 'displayflight') lines.push(tr('展示飛行！爬升後張開翅膀和尾羽滑下來，這一刻很難抓。'))
  else if (s.act === 'nestfeed') lines.push(tr('樹洞口餵食！母鳥封在洞裡，全靠公鳥送飯——這張很難得。'))
  else if (s.act === 'beat' || s.act === 'gulp') lines.push(tr('叼著魚！翠鳥最精彩的就是這一刻。'))
  else if (s.act === 'takeoff') lines.push(pick(['起飛那一下被你抓到了！', '翅膀剛張開，難得。']))
  else if (s.act === 'land') lines.push(tr('降落前翅膀張開的樣子，漂亮。'))
  else if (s.act === 'fly') lines.push(pick(['飛行中的鳥能拍清楚，不簡單。', '飛起來的樣子，客人喜歡。']))
  else if (s.act === 'run') lines.push(tr('牠在跑，你還跟得上。'))
  if (['mikado', 'bluemagpie', 'kingfisher', 'spoonbill', 'pheasant'].includes(s.id) && p.score >= 50) lines.push(tr('{name}啊，客人很愛這種。', { name: s.name }))
  return { price: p.price, comment: lines.join(LANG === 'zh' ? '' : ' ') }
}

// ---------- 本地 LLM（WebLLM，在 Web Worker 裡用 WebGPU 跑）----------
// 2026-11-16 參加 Coding 101（簡章要求符合《危害國家資通安全產品審查辦法》）：拿掉大陸廠商的模型，改用 WebLLM 0.2.79 內建的歐美開源模型。
// LLM_BASE 是模型 id 去掉量化後綴的部分；f16／f32 照顯示卡自動選。
// 模型約 1 GB，第一次下載後瀏覽器會快取；之後包 Steam 版時改成放在遊戲資料夾裡。實測 Apple M 系列：載入 30 秒、每則評語 1～1.5 秒。
// （之前試過 transformers.js＋0.5B：這台 Mac 的 WebGPU 會算錯、CPU 一張 20 秒、評語也不穩，所以換成 WebLLM＋1.5B）
// 老闆看的是遊戲量出來的數據（鳥種、大小、對焦、遮擋、動作），用台灣老闆的口氣講評，最後給 80～120 的百分比調整估價。
const WEBLLM = 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.79/lib/index.js'
export const LLM_BASE = 'gemma-2-2b-it'
export const llm = { status: 'idle', progress: 0, device: '', model: '' }
let engine = null, loading = null

export function loadLLM(onUpdate, base = LLM_BASE) {
  loading ??= (async () => {
    if (!navigator.gpu) throw new Error('這個瀏覽器沒有 WebGPU')
    const adapter = await navigator.gpu.requestAdapter()
    if (!adapter) throw new Error('沒有可用的顯示卡')
    // 顯示卡支援半精度就用 f16 版（小、快），不支援用 f32 版
    const model = `${base}-${adapter.features.has('shader-f16') ? 'q4f16_1' : 'q4f32_1'}-MLC`
    llm.status = 'loading'; llm.model = model; onUpdate?.()
    const W = await import(WEBLLM)
    const worker = new Worker(new URL('./judge-worker.js' + new URL(import.meta.url).search, import.meta.url), { type: 'module' })
    engine = await W.CreateWebWorkerMLCEngine(worker, model, { initProgressCallback: (r) => { llm.progress = r.progress; onUpdate?.() } })
    llm.status = 'ready'; llm.device = 'webgpu'; onUpdate?.()
  })().catch((e) => { console.warn('[judge] AI 老闆沒辦法啟動，改用寫好的評語：', e?.message ?? e); llm.status = 'failed'; engine = null; onUpdate?.() })
  return loading
}
// ---------- 線上的老闆（2026-12-15）----------
// iPad／手機／記憶體小、沒有 WebGPU 的電腦跑不動上面那個本地模型（iPad 還因此整個分頁被系統砍掉）→ 改問官網的 Worker
// （my-wrbsite/worker/src/index.js 的 /api/boss/chat，Cloudflare Workers AI 的 Gemma 4）。送出去的只有提示詞（照片量到的數據；電話閒聊是玩家講的那句話），不送照片。
// Worker 那邊有每個 IP 每小時次數、全站每日用量上限（不超過免費額度）；被擋或連不上就停一陣子不問、用寫好的評語，不會卡住賣照片。
// 本機開發可以用 ?bossapi=埠號 指到本機跑的 Worker（只收數字、只在 localhost 有效）
const _bossPort = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? /[?&]bossapi=(\d{2,5})(?:&|$)/.exec(location.search)?.[1] : null
const CLOUD_API = _bossPort ? `http://127.0.0.1:${_bossPort}/api/boss/chat` : typeof location !== 'undefined' && location.hostname === 'xarts.games' ? '/api/boss/chat' : 'https://xarts.games/api/boss/chat'
let cloudT = 0
const cloudPause = (ms) => { llm.status = 'failed'; clearTimeout(cloudT); cloudT = setTimeout(() => { if (llm.device === 'cloud') llm.status = 'ready' }, ms) }
export function useCloudLLM(onUpdate) {
  if (engine || llm.status === 'loading') return
  llm.device = 'cloud'; llm.model = 'gemma-4 (cloud)'; llm.status = 'ready'; llm.progress = 1; onUpdate?.()   // 名字要 gemma 開頭：msgsFor 用它決定對話格式
}
const askCloud = async (messages, opts) => {
  let r
  try { r = await fetch(CLOUD_API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages, ...opts }) }) }
  catch (e) { cloudPause(120e3); throw new Error('線上的老闆連不上：' + (e?.message ?? e)) }
  if (!r.ok) {
    const err = (await r.json().catch(() => ({}))).error ?? ''
    // daily＝今天全站額度用完（UTC 0 點重算）→ 停到那時候；rate＝這個網路問太多次 → 10 分鐘；其他（還沒部署、模型出錯）→ 5 分鐘
    cloudPause(err === 'daily' ? 86400e3 - (Date.now() % 86400e3) + 60e3 : err === 'rate' ? 600e3 : 300e3)
    throw new Error(`線上的老闆沒回（${r.status} ${err}）`)
  }
  return String((await r.json()).text ?? '')
}
const ask = async (messages, opts) => {
  if (!engine) { if (llm.device === 'cloud') return askCloud(messages, opts); throw new Error('沒有模型') }
  const r = await engine.chat.completions.create({ messages, ...opts })
  return r.choices[0].message.content
}

// 小模型偶爾冒出簡體字：常見的幾個換成繁體（只換不會有歧義的）
const S2T = { 这: '這', 个: '個', 张: '張', 对: '對', 过: '過', 还: '還', 没: '沒', 头: '頭', 鸟: '鳥', 鲜: '鮮', 画: '畫', 准: '準', 种: '種', 拍摄: '拍攝', 镜: '鏡', 稀: '稀', 么: '麼', 们: '們', 时: '時', 会: '會', 让: '讓', 说: '說', 点: '點', 远: '遠', 观: '觀', 动: '動', 当: '當', 实: '實', 质: '質', 价: '價', 钱: '錢', 卖: '賣', 买: '買', 难: '難', 应: '應', 该: '該', 话: '話', 后: '後', 为: '為', 处: '處', 体: '體', 侣: '侶', 吗: '嗎', 呢: '呢', 爱: '愛', 欢: '歡', 东: '東', 西: '西', 吃: '吃', 气: '氣', 来: '來', 么: '麼', 听: '聽', 环: '環', 园: '園', 闹: '鬧', 声: '聲', 乐: '樂' }
export const toTrad = (t) => t.replace(/拍摄|[这个张对过还没头鸟鲜画准种镜么们时会让说点远观动当实质价钱卖买难应该话后为处体侣吗爱欢东气来听环园闹声乐]/g, (c) => S2T[c] ?? c).replace(/這只/g, '這隻')
// 稀有度（評語和圖鑑用）
export const RARITY = { smerganser: '稀有', tuftedduck: '普通', swiftlet: '普通', pelican: '稀有', cormorant: '普通', smew: '非常稀有', fduck: '非常稀有', cegret: '非常稀有', secretarybird: '稀有', sbstork: '稀有', bccrane: '稀有', ahoopoe: '普通', yhornbill: '普通', burrowowl: '不常見', dipper: '普通', forktail: '普通', redstart: '普通', harlequin: '不常見', avocet: '不常見', pratincole: '不常見', bwkite: '稀有', shrike: '普通', peregrine: '非常稀有', blackswift: '非常稀有', greatgreyowl: '非常稀有', serpenteagle: '不常見', shoebill: '不常見', flamingo: '普通', ajacana: '不常見', gallinule: '不常見', rspoonbill: '不常見', sarus: '不常見', skimmer: '不常見', redcrowned: '不常見', ruff: '不常見', lapwing: '不常見', grebe: '不常見', rnpheasant: '稀有', skylark: '普通', cisticola: '普通', nutcracker: '不常見', wbwood: '不常見', shelduck: '稀有', pheron: '不常見', stilt: '普通', harrier: '稀有', woodcock: '不常見', jacana: '稀有', psnipe: '不常見', scopsowl: '普通', mtscops: '不常見', liocichla: '不常見', whitebrow: '稀有', bullfinch: '稀有', barwing: '不常見', islandthrush: '非常稀有', tit: '不常見', rustylt: '稀有', whitethroat: '稀有', hwamei: '稀有', styan: '不常見', scimitar: '不常見', fulvetta: '普通', bamboo: '普通', flowing: '不常見', bushwarbler: '稀有', cupwing: '稀有', shortwing: '非常稀有', mandarin: '稀有', spotbill: '普通', partridge: '稀有', nuthatch: '不常見', finchbill: '普通', minivet: '不常見', pitta: '非常稀有', grassowl: '非常稀有', goshawk: '不常見', woodowl: '非常稀有', yellowtit: '非常稀有', flamecrest: '稀有', rosefinch: '不常見', niltava: '不常見', mikado: '非常稀有', spoonbill: '非常稀有', pheasant: '稀有', oriole: '稀有', thrush: '不常見', bluemagpie: '稀有', kingfisher: '稀有', babbler: '不常見', waterhen: '普通', sparrow: '很常見', dove: '很常見', bulbul: '很常見' }
const pct = (x) => `${Math.round(x * 100)}%`
function facts(p) {
  const s = p.subject
  const rare = tr(RARITY[s.id] ?? '普通')
  return [
    tr('鳥：{name}（{rare}）', { name: s.name, rare }),
    tr('遊戲評分：{n} 分（100 分是好照片的標準，超過 100 是難得的瞬間）', { n: p.score }),
    tr('鳥在畫面裡的大小：佔 {pct}', { pct: pct(s.area) }),
    tr('對焦：{v}', { v: tr(s.sharp > 0.8 ? '清楚' : s.sharp > 0.4 ? '有點糊' : '糊掉了') }),
    tr('遮擋：{v}', { v: tr(s.visible > 0.9 ? '沒有' : s.visible > 0.6 ? '有一點被擋' : '被擋住很多') }),
    tr(s.inside < 0.85 ? '鳥有被畫面切到' : '鳥完整在畫面裡'),
    p.notes.length ? tr('其他：{v}', { v: p.notes.join(tr('、')) }) : '',
    p.taste ? tr('你今天的口味：{t}；這張{m}', { t: tr(p.taste.name), m: tr(p.tasteHit > 0.35 ? '正對你胃口（價格給高）' : '跟今天口味無關') }) : '',
    tr('用的鏡頭：{lens}，{f}mm', { lens: p.lens, f: p.focal }),
    p.exif ? tr('相機設定：f/{N}、快門 {t}、ISO {iso}', { N: p.exif.N, t: p.exif.t >= 0.5 ? tr('{n} 秒', { n: p.exif.t }) : '1/' + Math.round(1 / p.exif.t), iso: p.exif.iso }) : '',
  ].filter(Boolean).join('\n')
}
// 其他語言：整段換成那個語言的版本（語言檔裡用這段中文當 key）
const SYSTEM = tr(`你是鳥類生態公園門口「相機行」的老闆，專門收購遊客拍的鳥照片。你講話像台灣的老闆：親切、直接、有點幽默。
一定要用繁體中文（台灣用字），不要用簡體字。評語一到兩句，30 字以內，要具體講到這張照片的優點或缺點；照片沒有缺點就不要硬挑毛病、不要說「可惜」。
最後一行寫「價格：」加一個 80 到 120 的整數，代表你願意出估價的百分之幾（拍得好給高、有明顯缺點給低）。`)
const EXAMPLE = [
  { role: 'user', content: tr('鳥：翠鳥（稀有）\n遊戲評分：88 分（滿分 100）\n鳥在畫面裡的大小：佔 21%\n對焦：清楚\n遮擋：沒有\n鳥完整在畫面裡\n其他：入水的瞬間\n用的鏡頭：150–600mm 超望遠，420mm') },
  { role: 'assistant', content: tr('哇，入水那一下被你抓到了，水花都清清楚楚！這張我收。\n價格：118') },
  { role: 'user', content: tr('鳥：麻雀（很常見）\n遊戲評分：34 分（滿分 100）\n鳥在畫面裡的大小：佔 1%\n對焦：有點糊\n遮擋：有一點被擋\n鳥完整在畫面裡\n用的鏡頭：18–55mm 標準變焦，30mm') },
  { role: 'assistant', content: tr('麻雀小小一隻還有點糊，下次靠近一點、換支長鏡頭吧。\n價格：85') },
]

// Gemma 的對話格式沒有 system 角色：把老闆設定併進第一則使用者訊息
const msgsFor = (p) => /^gemma/i.test(llm.model)
  ? [{ role: 'user', content: SYSTEM + '\n\n' + EXAMPLE[0].content }, ...EXAMPLE.slice(1), { role: 'user', content: facts(p) }]
  : [{ role: 'system', content: SYSTEM }, ...EXAMPLE, { role: 'user', content: facts(p) }]
export async function judgePhoto(p) {
  const base = ruleJudge(p)
  if (llm.status !== 'ready') return { ...base, by: 'rule' }
  try {
    // 稍微有一點隨機（同樣的照片不會每次講一樣的話）
    // 模型卡住（WebGPU 掉了、分頁在背景）就不等了：8 秒沒回改用寫好的評語，賣照片不會卡死
    const text = (await Promise.race([
      ask(msgsFor(p), { max_tokens: 70, temperature: 0.6, top_p: 0.9 }),
      new Promise((_, no) => setTimeout(() => no(new Error('老闆想太久（8 秒）')), 8000)),
    ])).trim()
    if (/(.{4,})\1\1/s.test(text) || !text) throw new Error('模型輸出重複：' + text)
    const m = text.match(new RegExp(`(?:價格|${tr('價格')})\\s*[:：]\\s*(\\d{2,3})`, 'i'))
    const k = Math.min(120, Math.max(80, m ? +m[1] : 100))
    const body = text.replace(new RegExp(`\\n?(?:價格|${tr('價格')})\\s*[:：].*$`, 'si'), '').trim()
    const comment = (LANG === 'zh' ? toTrad(body) : body).slice(0, LANG === 'zh' ? 80 : 200) || base.comment
    return { price: Math.round(p.price * k / 100 / 5) * 5, comment, by: 'llm', pct: k }
  } catch (e) {
    console.warn('[judge] LLM 出錯，改用寫好的評語', e)
    return { ...base, by: 'rule' }
  }
}
// 除錯：直接丟訊息給模型
export const rawGen = (msgs, opts = { max_tokens: 60, temperature: 0 }) => engine || (llm.device === 'cloud' && llm.status === 'ready') ? ask(msgs, opts) : Promise.resolve('(no model)')
