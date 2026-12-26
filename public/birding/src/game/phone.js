// 2026-11-27 打電話問老闆鳥在哪（使用者：「讓老闆 你可以打電話問他 鳥哪裡找到 用語音的方式」）
// P：撥給老闆 Irene（2026-11-27 使用者：「給老闆一個名字 不要相機行 那叫Irene」）→ 響兩聲接起來 → 聽玩家講一句（瀏覽器的語音辨識；沒有就改打字）→ 老闆用語音回答（瀏覽器的語音合成）
// 老闆講的內容全部來自遊戲資料，不讓模型自己想：
//   這隻鳥今天有沒有來（presence 的每日名單）、現在是不是牠活動的時段、牠在哪一區、離玩家多遠、在玩家的哪個方向（照玩家現在面對的方向講「右前方」）
//   AI 老闆（本機 Gemma，有載入的話）只負責把這些事實講成口語；講出來的話少了地名或距離就不用，改用寫好的句子
// 問法：問某一種鳥（「黑面琵鷺在哪」）、問推薦（「附近有什麼好拍的」「有什麼稀有的」）
import * as THREE from 'three'
import { t as tr, LANG, birdText } from '../i18n.js'
import { LOBES, lobeSweep, savK, deltaK, TIDE } from '../layout.js'
import { forestK } from '../giants.js'
import { RARITY, llm, rawGen, toTrad } from './judge.js'
import { TOUCH_UI } from './controls-help.js'
import { buildIndex, pickLine, pickJoke } from './irenelines.js'
import { GUIDE_NO } from './guide.js'

const L = (o) => o[LANG] ?? o.en
// ---------- 分區（老闆講地名用；北＝+z、東＝+x，但玩家沒有指南針，方向一律照玩家面對的方向講）----------
const REGION = {
  delta: { zh: '非洲那邊的奧卡萬戈三角洲', en: 'the Okavango Delta in the Africa area', ko: '아프리카 구역의 오카방고 삼각주', ja: 'アフリカエリアのオカバンゴ・デルタ' },
  savanna: { zh: '非洲稀樹草原', en: 'the African savanna', ko: '아프리카 사바나', ja: 'アフリカのサバンナ' },
  lagoon: { zh: '夕陽潟湖', en: 'Sunset Lagoon', ko: '석양 석호', ja: '夕陽ラグーン' },
  westcoast: { zh: '西海岸的沙洲潟湖', en: 'the sandbar lagoon on the west coast', ko: '서해안 모래톱 석호', ja: '西海岸の砂州ラグーン' },   // 2026-12-01
  marsh: { zh: '翡翠沼澤', en: 'Emerald Marsh', ko: '에메랄드 습지', ja: 'エメラルド湿地' },
  meadow: { zh: '北邊的大草原', en: 'the big meadow', ko: '큰 초원', ja: '大きな草原' },
  redwoods: { zh: '紅杉巨木林', en: 'the giant redwood forest', ko: '거대 삼나무 숲', ja: 'セコイアの巨木の森' },
  gorge: { zh: '瀑布峽谷', en: 'the waterfall gorge', ko: '폭포 협곡', ja: '滝の峡谷' },
  garden: { zh: '入口花園', en: 'the entrance garden', ko: '입구 정원', ja: '入口の庭園' },
  lotus: { zh: '荷花湖', en: 'the lotus lake', ko: '연꽃 호수', ja: 'ハスの池' },
  alpine: { zh: '高山上', en: 'up in the high mountains', ko: '높은 산 위', ja: '高い山の上' },
  lowforest: { zh: '低海拔的闊葉林', en: 'the lowland forest', ko: '저지대 활엽수림', ja: '低地の広葉樹林' },
  midforest: { zh: '山區的森林', en: 'the mountain forest', ko: '산림 지대', ja: '山の森' },
}
// 棲地說明（birdinfo 的 where）本身就寫了地名（「翡翠沼澤的紙莎草角落」）→ 不再加分區名稱，免得講兩次、或兩個地名對不上
const PLACE_WORD = /入口廣場|入口草地|海岸|沙洲|潟湖|沼澤|草原|三角洲|峽谷|瀑布|花園|荷花|紅杉|高山|山頂|溪|lagoon|marsh|savanna|delta|gorge|waterfall|garden|lotus|redwood|alpine|summit|stream|석호|습지|사바나|삼각주|협곡|폭포|정원|ラグーン|湿地|サバンナ|デルタ|峡谷|滝|庭園/i
export function regionOf(x, y, z) {
  if (x < -88 && z > -268 && z < 268 && !(z < -80 && x > -150)) return 'westcoast'   // 2026-12-01 西海岸（南邊靠夕陽潟湖那段還算潟湖）
  if (savK(x, z) > 0.3) return deltaK(x, z) > 0.3 ? 'delta' : 'savanna'
  { const lb = [['lagoon', LOBES.lagoon], ['marsh', LOBES.wet], ['meadow', LOBES.grass]].map(([k, o]) => [k, Math.hypot((x - o.x) / o.rx, (z - o.z) / o.rz)]).sort((a, b) => a[1] - b[1])[0]
    if (lb[1] < 1.05) return lb[0] }   // 兩塊濕地的橢圓有重疊：取比較近的那塊
  if (Math.hypot(x, z) < 45) return 'garden'
  if (x > 70 && x < 140 && z > -75 && z < -10) return 'lotus'
  if ((x > 158 && x < 280 && z > 50 && z < 140) || (x > 170 && x < 240 && z >= 140 && z < 200)) return 'gorge'   // 後半：天坑
  if (forestK(x, z) > 0.5) return 'redwoods'
  if (y > 48) return 'alpine'
  return x < 135 ? 'lowforest' : 'midforest'
}
// 玩家面對的方向 → 八個方位
const DIRS = {
  zh: ['正前方', '右前方', '右手邊', '右後方', '後面', '左後方', '左手邊', '左前方'],
  en: ['straight ahead of you', 'ahead to your right', 'to your right', 'behind you on the right', 'behind you', 'behind you on the left', 'to your left', 'ahead to your left'],
  ko: ['바로 앞쪽', '오른쪽 앞', '오른쪽', '오른쪽 뒤', '뒤쪽', '왼쪽 뒤', '왼쪽', '왼쪽 앞'],
  ja: ['正面', '右前', '右手', '右後ろ', '後ろ', '左後ろ', '左手', '左前'],
}
function relDir(camera, tx, tz) {
  const f = camera.getWorldDirection(new THREE.Vector3()); f.y = 0; f.normalize()
  const dx = tx - camera.position.x, dz = tz - camera.position.z
  const ang = Math.atan2(f.x * dz - f.z * dx, f.x * dx + f.z * dz)   // 右手為正（three.js：y 朝上、右手座標）
  const i = ((Math.round(-ang / (Math.PI / 4)) % 8) + 8) % 8
  return L(DIRS)[i]
}
const roundDist = (d) => d < 60 ? Math.max(10, Math.round(d / 10) * 10) : d < 400 ? Math.round(d / 50) * 50 : Math.round(d / 100) * 100
const RARE = (id) => RARITY[id] ?? '普通'
const isRare = (id) => /稀有/.test(RARE(id))

// ---------- 聽懂玩家問什麼 ----------
const norm = (s) => s.toLowerCase().replace(/[\s,.?!，。？！、'’"「」-]/g, '')
function lcs(a, b) { let best = 0; for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) { let k = 0; while (a[i + k] && a[i + k] === b[j + k]) k++; if (k > best) best = k } return best }
function findBird(text, birds) {
  const q = norm(text), ql = ' ' + text.toLowerCase().replace(/[^a-z\s-]/g, ' ').replace(/\s+/g, ' ') + ' '; let best = null, bs = 0
  for (const b of birds) {
    const bt = birdText(b.def), names = [bt.name, bt.nick, b.def.name, b.def.nick].filter(Boolean)
    for (const raw of names) {
      const n = norm(raw), m = lcs(q, n)
      let s = q.includes(n) ? 1.5 + n.length * 0.01 : m < 2 ? 0 : m / n.length * (n.length >= 3 ? 1 : 0.5)   // 至少要對到兩個字（「鳥為什麼要遷徙」不會因為一個「鳥」字對到五色鳥）
      // 英文名常只講後半（kingfisher、night heron、moorhen）：後兩個字、最後一個字（5 個字母以上）整字出現也算
      const w = raw.toLowerCase().split(/[\s-]+/).filter(Boolean)
      if (w.length >= 2) { const l2 = ' ' + w.slice(-2).join(' ') + ' ', l1 = ' ' + w.at(-1) + ' '
        if (ql.includes(l2) || ql.replace(/-/g, ' ').includes(l2)) s = Math.max(s, 1.2); else if (w.at(-1).length >= 5 && (ql.includes(l1) || ql.includes(' ' + w.at(-1) + 's '))) s = Math.max(s, 1.0) }
      // 2026-11-29 只講後半（「藍鵲」＝台灣藍鵲、「琵鷺」＝黑面琵鷺）：中文名後兩個字整段出現也算（離玩家最近的那隻優先，在 answer 裡挑）
      if (/[\u4e00-\u9fff]{3,}/.test(raw) && q.includes(n.slice(-2)) && n.slice(-2) !== '鳥') s = Math.max(s, 0.8)
      if (s > bs) { bs = s; best = b }
    }
  }
  if (best) best._exact = bs >= 1.5   // 講出完整的名字（「貓頭鷹」對到「XX貓頭鷹」不算）
  return bs >= 0.66 ? best : null
}
const WANT_RARE = /稀有|罕見|珍貴|特別|厲害|少見|rare|special|unusual|uncommon|희귀|珍しい|レア/i
// 2026-12-18 使用者：推薦要挑特別的（像黑冠麻鷺）→ 招牌鳥（不稀有但有特色）跟稀有的一樣優先；問「附近好拍的」先看 100 m 內有沒有
const STAR = new Set(['nightheron', 'kingfisher', 'barbet', 'spoonbill'])
const WANT_ANY = /鳥在哪|鳥最多|哪裡有鳥|哪邊有鳥|找鳥|幫我|推薦|(?<!為)什麼鳥|哪些鳥|有什麼|好拍|附近|拍什麼|去哪|recommend|what bird|which bird|any bird|anything|nearby|near me|where should|what should i (shoot|photograph|look for|do)|what (do i do|now)\b|can you help|help me|what can i do|(要|該|可以)(幹嘛|幹什麼|做什麼|做啥)|what can i (shoot|photograph)|what to (shoot|photograph)|추천|어떤 새|근처|おすすめ|どんな鳥|近く/i
const BYE = /掰|再見|謝謝|沒事了|不用了|不用|bye|thanks|thank you|that's all|no thanks|고마|안녕|ありがとう|じゃあね/i
// 2026-11-29 使用者：「一直說收訊不太好」→ 量過 50 句常見問法，打招呼、問時間、店在哪、怎麼賺錢、講類別（貓頭鷹、老鷹、鴿子）全部掉到「聽不懂」。
// 類別：用中文名（def.name）判斷是哪一類，問「在哪」就挑那一類離玩家最近、今天有出來的那隻
const CATS = [
  [/貓頭鷹|鴞|角鴞|owl|부엉이|올빼미|フクロウ/i, /鴞|貓頭鷹|鵂/],
  [/老鷹|猛禽|鷹|鷲|鳶|隼|eagle|hawk|raptor|kite|falcon|매|독수리|猛禽|タカ|ワシ/i, /鷹|鷲|鳶|隼|鷂|鵟|蛇鷲/],
  [/鴿子|斑鳩|鴿|pigeon|dove|비둘기|ハト/i, /鳩|鴿/],
  [/鴨子|鴨|duck|오리|カモ/i, /鴨|鴛鴦/],
  [/鷺|heron|egret|백로|왜가리|サギ/i, /鷺/],
  [/燕子|燕|swallow|swift|제비|ツバメ/i, /燕/],   // 2026-11-29 使用者問「有沒有燕子」：園裡沒有家燕，報最像的黑雨燕／燕鴴
  [/鶴|crane|두루미|ツル/i, /鶴/],
  [/水鳥|shorebird|waterbird|물새|水鳥/i, /鷺|鴨|鴴|鷸|琵鷺|鵜鶘|鸕鷀|秧雞|水雞|鶴|鸛/],
]
const GREET = /^(你好|妳好|您好|哈囉|嗨|喂|安安|早安|午安|晚安|hi|hello|hey|안녕하세요|여보세요|こんにちは|もしもし)|你是誰|妳是誰|你叫什麼|妳叫什麼|自我介紹|who are you|your name|누구|だれ|^誰$|誰ですか|あなたは誰/i
const ASK_TIME = /幾點|時間|現在.*(早上|晚上|白天)|what time|몇 시|何時/i
const ASK_ME = /(你|妳|您)(人)?(現在)?(在哪|在哪裡|在哪邊|在什麼地方)|where are you|어디(에)? ?(있어|계세요|있어요)|どこにいる/i
const ASK_SHOP = /店在哪|相機行|回店|回去店|怎麼回|迷路|回家|入口在哪|shop|store|lost|가게|길을 잃|店|迷子/i
const ASK_MONEY = /賺錢|錢|賣|價錢|多少錢|值錢|money|sell|price|earn|돈|팔|お金|売/i
const ASK_WEATHER = /天氣|下雨|會不會下|雨停|颳風|晴天|出太陽|weather|\brain|sunny|날씨|비 와|天気|雨/i   // 2026-11-29 使用者：「天氣如何 可以知道遊戲當下天氣嗎」
const ASK_FOCUS = /對焦|快門|光圈|ISO|曝光|模糊|糊掉|focus|shutter|exposure|blur|초점|셔터|ピント|シャッター/i

// ---------- 鳥的知識（2026-11-27 使用者：「測試老闆 Irene 懂不懂鳥的知識」→ 測 12 題全答成「牠在哪」）----------
// 答案只從圖鑑資料來（birdinfo 的 intro＋facts，各語言版本）：照問題的主題（吃、巢、公母、叫聲、長相…）挑最對的一句
// 2026-12-16 使用者「我說 No. 13 duck，她說 didn't catch that，不夠智能」
// (1) 圖鑑編號：No. 13、number thirteen、13 號、第十三號 → 查表換成那隻鳥的名字，再照平常的規則回答（不靠 AI 記號碼）
const EN_NUM = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, for: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
function wordNum(ws) {   // ['one','hundred','and','five']、['twenty','five']、['zero','one','three'] → 數字
  if (ws.length > 1 && ws.every((w) => EN_NUM[w] < 10)) return +ws.map((w) => EN_NUM[w]).join('')
  let n = 0; for (const w of ws) { if (w === 'and') continue; if (w === 'hundred') n = (n || 1) * 100; else if (w in EN_NUM) n += EN_NUM[w]; else return null } return n }
function zhNum(s) { if (/^\d+$/.test(s)) return +s; const D = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
  if (!/[十百]/.test(s)) return +[...s].map((c) => D[c]).join(''); let n = 0, d = 0; for (const c of s) { if (c === '百') { n += (d || 1) * 100; d = 0 } else if (c === '十') { n += (d || 1) * 10; d = 0 } else d = D[c] } return n + d }
const NW = '(?:' + Object.keys(EN_NUM).concat('hundred').join('|') + ')', NUM_EN = `(\\d{1,3}|${NW}(?:[\\s-]+(?:and\\s+)?${NW}){0,4})`
const NO_EN = new RegExp(`(?:\\b(?:the\\s+)?(?:bird\\s+)?(?:number|numbers|no\\.?|num|nr)\\s*|#\\s*|\\bbird\\s+)${NUM_EN}\\b(?!\\s*(?:mm|millimet|met|minute|hour|second|dollar|degree|percent|o'?clock|birds))`, 'i'), ONLY_EN = new RegExp(`^\\W*${NUM_EN}\\W*$`, 'i')
const NO_ZH = /(?:圖鑑)?(?:第|編號|號碼|no\.?|number)\s*([\d零〇一二兩三四五六七八九十百]{1,5})\s*(?:號|種|隻)?(?:鳥)?|([\d零〇一二兩三四五六七八九十百]{1,5})\s*(?:號|番|번)(?:鳥)?/i, ONLY_ZH = /^[\s.,。，]*([\d零〇一二兩三四五六七八九十百]{1,5})[\s.,。，]*$/
// 回傳 null（沒講編號）或 { n, rest }；rest＝拿掉編號以後的句子，{} 的位置放鳥名
export function guideNo(text) {
  if (/\bno one\b/i.test(text)) return null
  let m = NO_ZH.exec(text) ?? ONLY_ZH.exec(text), n = m ? zhNum(m[1] ?? m[2]) : null
  if (!m) { m = NO_EN.exec(text) ?? ONLY_EN.exec(text); if (m) n = /\d/.test(m[1]) ? +m[1] : wordNum(m[1].toLowerCase().split(/[\s-]+/)) }
  return m && Number.isFinite(n) && n > 0 ? { n, rest: text.slice(0, m.index) + ' {} ' + text.slice(m.index + m[0].length) } : null
}
// (1b) 2026-12-16 使用者「我說 duck 他認為是 dog」：口音讓語音辨識聽成別的字。園裡沒有狗、也沒有碼頭 → 規則聽不懂時，把這些字換回最像的鳥再試一次
const HEARD = [[/\b(dogs?|docks?|docs?|ducts?|ducked|dux|tucks?|ducky|duke|dug|dak|dawg|doug)\b/gi, 'duck'], [/\b(howls?|aul|oul|awl)\b/gi, 'owl'], [/\b(the|an|a) (all|our|hour|owe)\b/gi, '$1 owl'], [/\b(egos?|equals?|eagles|legal|igloo|eager|evil|beagles?|ego'?s)\b/gi, 'eagle'],
  [/\b(heroes|hero|heroin|herring|hair ?on|her on|hearing|harem)\b/gi, 'heron'], [/\b(regrets?|egress|eagerly|e ?grade|a great|aggregate|secret)\b/gi, 'egret'], [/\b(hogs?|hocks?|hook|hulk|hack|hoax)\b/gi, 'hawk'],
  [/\b(cranes|crayons?|train|crain|cream|crime|brain)\b/gi, 'crane'], [/\b(pidgins?|pigeons|pigment|pigin|region|pitching)\b/gi, 'pigeon'], [/\b(dubs?|doves|dove's|dough|duv|tough)\b/gi, 'dove'], [/\b(sallow|swallows|hollow|shallow)\b/gi, 'swallow'],
  [/\b(falcons|fulcrum|volcano|falco)\b/gi, 'falcon'], [/\b(kites|cite|kai|tight)\b/gi, 'kite'], [/\b(king ?fishers?|kim fisher|king fissure|keen fisher)\b/gi, 'kingfisher'], [/\b(sparrows?|spare oh|arrow)\b/gi, 'sparrow'], [/\b(spoon ?(bill|beer|bells?)s?)\b/gi, 'spoonbill']]
// (2) 講到一類鳥（鴨子、貓頭鷹），又是「想看／找／有沒有」，或整句除了客套話沒別的 → 報最近的那一隻
const SEEK = /想看|要看|想拍|要拍|想找|帶我|給我看|看看|在嗎|有.*嗎|want|look(ing)? for|look for|show me|see (a|an|the|some|any)|shoot|photograph|take (a )?(picture|photo)|\bany\b|is there|are there|get me|보고 싶|있어|見たい|撮りたい|いる/i
const FACTY = /為什麼|怎麼|吃|睡|叫|飛|會|幾歲|活多久|游|\b(why|how|what|do|does|did|can|eat|sleep|fly|swim|live|lay|sound|sing)\b|왜|なぜ|どう/i
const POLITE = /\b(a|an|the|please|bird|birds|one|some|i|me|my|about|tell|and|uh|um|hey|hi|irene|okay|ok|so|it|is|that|this|to|go)\b|請|鳥|我|你|那|隻|的|啊|呢|嗯|喔|好|一|哪|個/gi
const ASK_WHERE = /在哪|哪裡|住哪|住在|哪邊|去哪|找|看到|有沒有|where|find|어디|찾|どこ|探/i
const TOPICS = [
  [/吃|食|抓|獵|捕|魚|蟲|eat|food|feed|hunt|prey|catch|fish|insect|먹|사냥|食べ|狩り|餌/i, /吃|食|抓|獵|捕|啄|吞|踢|踩|夾|魚|蟲|蹴|踏|걷어차|차서|발로|kick|stomp|eat|feed|hunt|prey|catch|fish|insect|먹|사냥|잡|食べ|狩|捕|魚|虫/i],
  [/巢|窩|蛋|繁殖|育雛|寶寶|小鳥|nest|egg|breed|chick|baby|둥지|알|번식|巣|卵|ひな|子育て/i, /巢|窩|蛋|繁殖|育雛|雛|nest|egg|breed|chick|둥지|알|새끼|巣|卵|ひな/i],
  [/公|母|雄|雌|男生|女生|male|female|sex|수컷|암컷|암수|オス|メス|雄|雌/i, /雄|雌|公|母|male|female|수컷|암컷|オス|メス/i],
  [/叫|聲|唱|鳴|call|song|sing|sound|voice|울음|소리|노래|鳴き|声|歌/i, /叫聲|叫得|叫起|聲|唱|鳴|call|song|sing|sound|voice|울|소리|노래|鳴|声|歌/i],
  [/長什麼|長怎樣|長相|顏色|什麼顏色|嘴|喙|羽|腳|翅|認|分辨|look|colou?r|bill|beak|feather|leg|wing|identify|tell|생김|색|부리|깃|見た目|色|くちばし|羽/i, /色|嘴|喙|羽|腳|翅|頭|冠|眼|look|colou?r|bill|beak|feather|leg|wing|crest|eye|색|부리|깃|다리|날개|色|くちばし|羽|脚|翼/i],
  [/飛|遷徙|過冬|候鳥|fly|flight|migrat|winter|날|이동|겨울|飛|渡り|冬/i, /飛|遷徙|過冬|候鳥|fly|flight|migrat|winter|날|이동|겨울|飛|渡|冬/i],
  // 2026-12-26 問保育等級／還剩幾隻：挑真的在講等級、數量的那一句（以前靠字重複，「是不是瀕危的鳥」會對到「頭頂的紅色不是羽毛」）。endange 少一個字是故意的：上面拿掉鳥名的 red 時，endangered 會被切掉尾巴
  [/瀕危|瀕臨|易危|近危|極危|絕種|滅絕|保育|保護動物|受保護|數量|剩(下)?(多少|幾|不多)|(世界上?|全球|野外|總共|一共|還)(還)?(剩|有)?(大概|大約)?(多少|幾)(千|百)?隻|endange|threaten|extinct|vulnerable|protected|conservation|iucn|red list|dying out|population|how many .{0,30}(left|remain|exist|alive|in the w)|멸종|위기|취약|보호종|몇 ?마리|개체 ?수|絶滅|危惧|危急|保護|何羽|個体数/i,
    /瀕危|瀕臨|易危|近危|極危|絕種|滅絕|保育類|受威脅|只剩[^，。]{0,8}隻|只找到|數量|endanger|threatened|extinct|vulnerable|IUCN|below 50 birds|멸종|위기|취약|준위협|[천백] ?마리 ?(뿐|만|이상|남|정도)|絶滅|危惧|危急|千羽(しか|以上|あまり|ほど)|数が減/i],
]
const INTRO_ASK = /介紹|特別|特色|知識|了解|是什麼鳥|跟我說|講一下|tell me about|about the|special|interesting|fact|소개|특별|알려|紹介|特別|教えて/i
const STOP = /[的是了牠它在怎麼什為嗎呢啊有一會要那這個樣長鳥]/g
// 比對用的詞：中日韓用兩個字一組；英文用單字（取前 4 個字母當字根：swim／swimming、nest／nests）——英文用字母兩兩一組的話，越長的句子分數越高
const EN_STOP = new Set(['what', 'does', 'the', 'and', 'how', 'why', 'that', 'like', 'look', 'with', 'from', 'this', 'about', 'tell', 'have', 'there', 'its', 'you', 'your', 'can', 'are', 'for', 'one', 'into'])
const bigrams = (s) => { const o = new Set()
  for (const w of s.toLowerCase().match(/[a-z]{3,}/g) ?? []) if (!EN_STOP.has(w)) o.add('w:' + w.slice(0, 4))
  const t = norm(s).replace(/[a-z0-9]/g, ''); for (let i = 0; i < t.length - 1; i++) o.add(t.slice(i, i + 2)); return o }
function birdFact(b, q) {
  const bt = birdText(b.def)
  const intro = (bt.intro ?? '').split(/(?<=[。！？])\s*|(?<=[.!?])\s+/).filter(Boolean), facts = bt.facts ?? []   // 英文句點後面要有空白才算斷句（「1.2 m」不會被切開）
  const pool = [...intro.map((t) => ({ t, intro: 1 })), ...facts.map((t) => ({ t, intro: 0 }))]
  if (!pool.length) return null
  const names = [bt.name, bt.nick, b.def.name, b.def.nick].filter(Boolean).map(norm)
  let qq = norm(q); for (const n of names) qq = qq.split(n).join('')
  let qw = q.toLowerCase(); for (const raw of [bt.name, b.def.name].filter(Boolean)) for (const w of raw.toLowerCase().split(/[\s-]+/)) qw = qw.split(w).join(' ')
  const qb = bigrams(LANG === 'en' ? qw : qq), want = TOPICS.filter(([ask]) => ask.test(LANG === 'en' ? qw : qq))   // 用拿掉鳥名的問題判斷主題（「五色鳥」的「色」不算問顏色）
  let best = null, bs = -1
  for (const p of pool) {
    let sc = 0; for (const [, has] of want) if (has.test(p.t)) sc += 3
    // 2026-11-29 「麻雀吃什麼」答成「把羽毛裡的小蟲抖掉」（有「蟲」就算吃）→ 問吃的：真的寫「動作＋食物」的句子再加分
    if (want.some(([, has]) => has === TOPICS[0][1]) && /(吃|食|啄|抓|捕|吞|撿|找|吸|濾|挖|翻)[^。；]{0,10}(籽|種子|果|穀|花蜜|蚯蚓|魚|蝦|螺|鼠|蛇|蜥蜴|蛙|昆蟲|蟲|碎屑|嫩葉|水草|白蟻|甲蟲)|(籽|種子|果實|花蜜|蚯蚓|魚|昆蟲|老鼠)[^。；]{0,4}(都吃|為食|為主|吃)|^主要吃|^雜食|^最愛吃/.test(p.t)) sc += 4
    const pb = bigrams(p.t); for (const x of qb) if (pb.has(x)) sc += 1
    for (const ch of new Set(qq.replace(STOP, ''))) if (/[\u4e00-\u9fff]/.test(ch) && p.t.includes(ch)) sc += 0.5   // 單字也算（「抓蛇」→「蛇還來不及反應」）
    if (/為什麼|為何|why|왜|なぜ/i.test(q) && /所以|因為|用來|才|方便|就|來自|吃出來|so |because|comes? from|to help|그래서|때문|에서 나와|덕분|ので|から/i.test(p.t)) sc += 1.5   // 問為什麼：有講原因的句子優先
    if (/叫|聲|call|song|sound|울음|소리|鳴き|声/i.test(q) && /「[^」]+」|"[^"]+"/.test(p.t) && /叫聲|叫得|聲|鳴|call|song|sound|울|소리|鳴|声/i.test(p.t)) sc += 2   // 問叫聲：有寫出叫聲（「咯、咯」）的那句
    if (sc >= 3 && !p.intro && !/為什麼|為何|why|왜|なぜ/i.test(q)) sc += 0.4   // 有對到主題、同分時小知識優先（介紹常常只是順帶提到）
    if (sc > bs) { bs = sc; best = p }
  }
  if (INTRO_ASK.test(q) || bs <= 0) return { text: [intro[0], facts[0]].filter(Boolean).join((LANG === 'zh' || LANG === 'ja' ? '' : ' ')), topic: false }
  // 問「為什麼／怎麼」又挑到介紹裡的句子：連下一句一起講（「嘴像飯匙」＋「左右掃、碰到小魚就夾」）
  if (best.intro && /為什麼|為何|怎麼|why|how|왜|어떻게|なぜ|どう/i.test(q)) {
    // 連後面一句一起講；後面那句還在講同一件事（同一個主題）就再多一句（「嘴像飯匙」→「最特別的是嘴」→「左右掃、碰到就夾」）
    const i = intro.indexOf(best.t), out = [best.t]
    if (intro[i + 1]) { out.push(intro[i + 1]); if (intro[i + 2] && want.some(([, has]) => has.test(intro[i + 1]))) out.push(intro[i + 2]) }
    return { text: out.join((LANG === 'zh' || LANG === 'ja' ? '' : ' ')), topic: true } }
  return { text: best.t, topic: true }
}
// 沒有指定哪種鳥的常識題（寫好的，Irene 不自己編）
// 2026-12-08 英文版口頭語（Lucy 念英文，audio/irene/en/；tools/irene-en-lines.mjs 會抓這三組去錄）
const FILL_EN_LOOK = ['Hmm, let me check.', 'Hang on, let me look it up.', 'OK, let me see.']
const FILL_EN_FACT = ['Oh, I know this one!', 'Let me think...']
const FILL_EN_END = ['Anything else you want to know?', 'Let me know if you need anything else.', 'Go get some shots, good luck!']
const GENERAL = [
  { key: 'lens', q: /鏡頭|焦段|相機|器材|lens|focal|camera|gear|렌즈|카메라|レンズ|カメラ/i,
    a: { zh: '拍鳥最重要是焦段夠長，鳥很怕人，靠太近就飛走了。至少 300 公釐起跳，小鳥最好 600。店裡的鏡頭你可以來看看，拍到好照片賣給我，就有錢換更長的。', en: "For birds, focal length is everything. They spook easily, so you want at least 300mm, and 600mm for the small ones. Come check the lenses at the shop. Sell me good shots and you can afford a longer one.", ko: '새를 찍을 땐 초점거리가 제일 중요해요. 새는 겁이 많아서 최소 300mm, 작은 새는 600mm가 좋아요. 가게에 와서 렌즈 구경해 보세요.', ja: '鳥を撮るなら焦点距離が一番大事。鳥は人を怖がるから、最低でも300ミリ、小鳥なら600ミリ欲しいね。店のレンズを見においで。' } },
  { key: 'migrate', q: /遷徙|候鳥|過冬|migrat|winter|이동|철새|渡り鳥|渡り/i,
    a: { zh: '鳥遷徙主要是為了吃的。冬天北方結冰、蟲子也少了，就往南飛到食物多的地方，春天再回去繁殖。有些鳥一年要飛上萬公里。', en: "Birds migrate mostly for food. Up north, winter freezes everything and the insects disappear, so they fly south where food is easy, then head back in spring to breed. Some fly over ten thousand kilometers a year.", ko: '새가 이동하는 건 주로 먹이 때문이에요. 겨울엔 북쪽이 얼고 벌레도 줄어서 먹이가 많은 남쪽으로 갔다가, 봄에 번식하러 돌아가요.', ja: '渡りは主に食べ物のため。冬は北が凍って虫もいなくなるから、餌の多い南へ行って、春になったら子育てに戻るんだ。' } },
  { key: 'owl', q: /貓頭鷹|鴞|夜行|晚上.*看|owl|night vision|see at night|부엉이|올빼미|フクロウ|夜行性/i,
    a: { zh: '貓頭鷹的眼睛很大，裡面感光的細胞特別多，一點點月光就看得到。牠們的臉像個碟子，把聲音集中到耳朵，在全黑裡光聽老鼠走路的聲音也抓得到。', en: "Owls have huge eyes packed with light-sensitive cells, so a little moonlight is plenty. Their dish-shaped face funnels sound to their ears, so they can catch a mouse in total darkness just by hearing it.", ko: '올빼미는 눈이 아주 크고 빛을 느끼는 세포가 많아서 달빛만 있어도 잘 봐요. 접시 같은 얼굴이 소리를 귀로 모아서 깜깜해도 쥐 소리만 듣고 잡아요.', ja: 'フクロウは目が大きくて光を感じる細胞が多いから、月明かりで十分見える。お皿みたいな顔が音を耳に集めるから、真っ暗でもネズミの足音だけで捕まえられるんだ。' } },
  { key: 'tips', q: /怎麼拍|技巧|靠近|嚇跑|飛走|tips?|approach|scare|spook|get close|fly(ing)? away|keep flying|가까이|날아가|도망|コツ|近づ|逃げ/i,
    a: { zh: '慢慢走，按 C 蹲低靠近，鳥就比較不會被嚇跑。不要直直衝過去，從側面繞。等牠在做事的時候按快門，像吃東西、理毛、飛起來那一下，照片最值錢。', en: "Move slowly and hold C to crouch as you get close. Don't walk straight at it, circle in from the side. Shoot when it's doing something, eating, preening, taking off. Those are the shots worth the most.", ko: '천천히 걷고 C를 눌러 몸을 낮춰 다가가세요. 정면으로 가지 말고 옆으로 돌아가요. 먹거나 깃털을 다듬거나 날아오를 때 찍으면 제일 비싸요.', ja: 'ゆっくり歩いて、C でしゃがんで近づくこと。まっすぐ向かわず横から回り込む。食べてる時や羽づくろい、飛び立つ瞬間を撮ると一番高く売れるよ。' } },
]
const T_FACT = {
  zh: (n, t, topic) => `這種鳥啊，${topic ? '' : '我跟你說，'}${t}要不要我告訴你牠現在在哪？`,   // 2026-11-29 開頭不念鳥名：罕見鳥名 Lucy 錄音常念錯
  en: (n, t) => `Okay, the ${n}. ${t} Want me to tell you where it is right now?`,
  ko: (n, t) => `${n} 말이죠. ${t} 지금 어디 있는지 알려 드릴까요?`,
  ja: (n, t) => `${n}ね。${t}今どこにいるか教えようか？`,
}

export function createPhone({ world, camera, hud, state, presence, comm, nav, MAP, places, getHour, player, onSpot, onChip }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  // 2026-12-15 使用者「掛斷電話在右下電話介面，然後讓手機介面有 iPhone 樣子，跟我們另一個遊戲一樣概念」（另一個遊戲＝《夜不肯散》的手機道具：全螢幕、圓角、狀態列）
  // → 右下角一支手機：動態島、狀態列（時間是遊戲裡的時間）、通話畫面（名字、通話秒數、對話泡泡）、底下三顆圓鈕（說話／紅色掛斷／打字）。
  //   iPad 以前掛斷鈕在畫面右上角（touch.js #touch-hang），現在就是手機上那顆紅的；電腦照舊 P 說話、Backspace 掛斷，滑鼠沒被鎖住時也能點
  const SV = (d, w = 1.9) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
  const IC = {
    call: '<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>',
    map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5 9 4l6 2.5L21 4v13.500L15 20l-6-2.500L3 20V6.500Z"/><path d="M9 4v13.500M15 6.500V20"/></svg>',
    pic: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3.500" y="5" width="17" height="14" rx="2.500"/><circle cx="9" cy="10" r="1.600" fill="#fff" stroke="none"/><path d="m5 17 4.500-4.500 3.500 3.500 2.500-2.500L19 17"/></svg>',
    cam: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.800" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3.500L9 6h6l1.500 2H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.300"/></svg>',
    mic: SV('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>'),
    kb: SV('<rect x="2.8" y="6" width="18.4" height="12" rx="2.4"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7.5 14h9"/>'),
    end: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 9.2c-3.4 0-6.5 1-8.9 2.9-.7.6-.9 1.600-.5 2.400l.9 1.700c.3.600 1 .900 1.700.600l2.700-1c.6-.2 1-.8 1-1.400v-1.300c1-.300 2-.400 3.100-.400s2.100.100 3.100.400v1.300c0 .600.400 1.200 1 1.400l2.700 1c.7.300 1.400 0 1.700-.600l.9-1.700c.4-.800.2-1.800-.5-2.400C18.500 10.200 15.400 9.200 12 9.200Z"/></svg>',
    sig: '<svg viewBox="0 0 18 12" fill="currentColor" aria-hidden="true"><rect x="0" y="8" width="3" height="4" rx=".7"/><rect x="5" y="5.5" width="3" height="6.5" rx=".7"/><rect x="10" y="3" width="3" height="9" rx=".7"/><rect x="15" y="0" width="3" height="12" rx=".7"/></svg>',
    bat: '<svg viewBox="0 0 27 12" fill="none" aria-hidden="true"><rect x=".6" y=".6" width="22.8" height="10.8" rx="3.2" stroke="currentColor" stroke-opacity=".45" stroke-width="1.1"/><rect x="2.2" y="2.2" width="16" height="7.6" rx="1.8" fill="currentColor"/><path d="M25 4v4c.9-.3 1.500-1.100 1.500-2s-.6-1.700-1.500-2Z" fill="currentColor" fill-opacity=".5"/></svg>',
  }
  const el = document.createElement('div'); el.className = 'phone' + (TOUCH_UI ? ' ph-touch' : ''); el.hidden = true
  el.innerHTML = `<div class="ph-screen">
      <i class="ph-island"></i>
      <div class="ph-sb"><span class="ph-clock"></span><span class="ph-ic">${IC.sig}${IC.bat}</span></div>
      <div class="ph-head"><div class="ph-av">I</div><b>Irene</b><span class="ph-sub">${tr('相機行')}</span><span class="ph-t"></span></div>
      <div class="ph-log"></div>
      <div class="ph-offer" hidden><button type="button" class="ph-of-y">${tr('要')}${TOUCH_UI ? '' : '<u>Enter</u>'}</button><button type="button" class="ph-of-n">${tr('不用')}${TOUCH_UI ? '' : '<u>N</u>'}</button></div>
      <button type="button" class="ph-tonav" hidden>${tr('導航中・看地圖')}${TOUCH_UI ? '' : '<u>N</u>'}</button>
      <div class="ph-st"></div>
      <input class="ph-in" hidden enterkeyhint="send" autocomplete="off" placeholder="${tr('打字問 Irene，Enter 送出')}">
      <div class="ph-ctl">
        <button type="button" class="ph-btn ph-mic" aria-label="${tr('說話')}">${IC.mic}<span>${tr('說話')}</span></button>
        <button type="button" class="ph-btn ph-end" aria-label="${tr('掛斷')}">${IC.end}</button>
        <button type="button" class="ph-btn ph-kb" aria-label="${tr('打字')}">${IC.kb}<span>${tr('打字')}</span></button>
      </div>
      <div class="ph-help"></div>
      <div class="ph-hs">
        <div class="ph-hs-time"><b></b><span></span></div>
        <div class="ph-hs-info">
          <div class="ph-hs-tile"><small>${tr('天氣')}</small><b class="hs-wx"></b><span class="hs-wx2"></span></div>
          <div class="ph-hs-tile gold"><small>${tr('錢包')}</small><b class="hs-money"></b><span class="hs-seen"></span></div>
          <div class="ph-hs-tile wide"><i>${IC.cam}</i><div><small>${tr('老闆的委託')}</small><b class="hs-quest"></b></div></div>
        </div>
        <div class="ph-hs-dock">
          <button type="button" class="ph-app call" data-k="KeyP"><i>${IC.call}</i><u>P</u>Irene</button>
          <button type="button" class="ph-app map" data-k="KeyM"><i>${IC.map}</i><u>M</u>${tr('地圖')}</button>
          <button type="button" class="ph-app guide" data-k="KeyE"><i><img src="models/guide/found-emblem.webp" alt=""></i><u>E</u>${tr('圖鑑')}</button>
          <button type="button" class="ph-app tasks" data-k="KeyT"><i><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 7h9M9.5 12h9M9.5 17h9M4.6 7l1 1 1.8-2M4.6 12l1 1 1.8-2M4.6 17l1 1 1.8-2"/></svg></i><u>T</u>${tr('任務')}</button>
          <button type="button" class="ph-app navi" data-k="KeyN"><i><svg viewBox="0 0 24 24" fill="#fff" stroke="none" aria-hidden="true"><path d="M12 3.2 19.2 20 12 16.4 4.8 20z"/></svg></i><u>N</u>${tr('導航')}</button>
        </div>
        <div class="ph-hs-tip"></div>
        <div class="ph-dest" hidden><div class="ph-tk-h"><button type="button" class="ph-tk-back ph-ds-back" aria-label="${tr('返回')}">‹</button><b>${tr('導航到哪裡？')}</b></div><div class="ph-ds-list"></div></div>
        <div class="ph-tasks" hidden><div class="ph-tk-h"><button type="button" class="ph-tk-back" aria-label="${tr('返回')}">‹</button><b>${tr('任務')}</b><span></span></div><div class="ph-tk-list"></div></div>
        <button type="button" class="ph-hs-close">${tr('收起手機')}</button>
      </div>
      <div class="ph-nav" hidden><canvas></canvas><div class="ph-nv-top"><i class="ph-nv-arrow"><svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M12 2.5 20 13h-5v8.5H9V13H4z"/></svg></i><div><b></b><span></span></div></div><button type="button" class="ph-pill" aria-label="${tr('回到通話')}"><i></i><b>Irene</b><span></span></button><div class="ph-nv-bot"><button type="button" class="ph-nv-list">${tr('換目的地')}</button><button type="button" class="ph-nv-end">${tr('結束導航')}</button></div></div>
      <i class="ph-home"></i>
    </div>`
  document.body.appendChild(el)
  // 2026-12-18 使用者定案（做法 A）：按 P 先拿出手機看主畫面（時間、天氣、錢、委託），再按一次 P 才打給 Irene；右上角只留圖鑑提示。桌布是 ChatGPT 畫的（tools/phone-home）
  { const s = document.createElement('style'); s.textContent = `.phone.ph-homeon .ph-screen{background:#123a33 url(models/phone-wallpaper.webp) center/cover no-repeat}.phone .ph-hs{display:none}.phone.ph-homeon :is(.ph-head,.ph-log,.ph-st,.ph-in,.ph-ctl,.ph-help){display:none}.phone.ph-homeon .ph-hs{display:flex;flex-direction:column;flex:1;min-height:0;color:#fff;padding-bottom:6px}
.ph-hs-time{text-align:center;margin:4px 0 12px;text-shadow:0 1px 6px rgba(0,0,0,.35)}.ph-hs-time b{display:block;font-size:46px;font-weight:600;line-height:1;font-variant-numeric:tabular-nums}.ph-hs-time span{font-size:12px;opacity:.85}
.ph-hs-info{display:grid;grid-template-columns:1fr 1fr;gap:8px}.ph-hs-tile{background:rgba(10,24,22,.42);border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:9px 11px;min-width:0}.ph-hs-tile small{display:block;font-size:10px;letter-spacing:.06em;opacity:.7;margin-bottom:3px}.ph-hs-tile b{display:block;font-size:19px;font-weight:700;line-height:1.15;white-space:nowrap}.ph-hs-tile span{display:block;font-size:11px;opacity:.85;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ph-hs-tile span.humid{color:#bfe3ff}.ph-hs-tile.gold b{color:#f2c94c}
.ph-hs-tile.wide{grid-column:1/-1;display:flex;align-items:center;gap:10px}.ph-hs-tile.wide>i{flex:none;width:34px;height:34px;border-radius:10px;background:#8a5518;display:grid;place-items:center}.ph-hs-tile.wide>i svg{width:19px;height:19px}.ph-hs-tile.wide b{font-size:13.5px;white-space:normal;line-height:1.25}
.ph-hs-dock{margin-top:auto;display:flex;justify-content:space-between;background:rgba(10,24,22,.42);border:1px solid rgba(255,255,255,.12);border-radius:22px;padding:10px 12px 7px}
.ph-app{all:unset;position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:10px;color:#fff;cursor:pointer;-webkit-tap-highlight-color:transparent}.ph-app>i{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.3)}.ph-app>i svg{width:23px;height:23px}.ph-app>i img{width:31px;height:31px}
.ph-app.call>i{background:linear-gradient(#5ee27a,#1fb24a)}.ph-app.map>i{background:linear-gradient(#f4f1e6,#cdd8c0);color:#2f5d46}.ph-app.guide>i{background:linear-gradient(#7a2a22,#4a1612)}.ph-app.tasks>i{background:linear-gradient(#ffd76a,#f08a3c)}.ph-app.navi>i{background:linear-gradient(#5aa7ff,#2463e0)}.ph-hs-dock .ph-app>i{width:37px;height:37px;border-radius:11px}.ph-hs-dock .ph-app>i svg{width:21px;height:21px}.ph-hs-dock .ph-app>i img{width:28px;height:28px}.ph-hs-dock{padding:10px 8px 7px}.ph-dest{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;background:#0c1c19;border-radius:14px;box-sizing:border-box;color:#fff;overflow:hidden}.ph-dest{padding:10px 10px 8px}.ph-dest[hidden],.ph-nav[hidden]{display:none}.ph-ds-list{flex:1;min-height:0;display:flex;flex-direction:column;gap:4px;overflow-y:auto;-webkit-overflow-scrolling:touch}.ph-ds{all:unset;display:flex;align-items:center;gap:8px;flex:1 0 24px;max-height:34px;padding:0 10px;border-radius:9px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.12);font-size:11.5px;cursor:pointer;-webkit-tap-highlight-color:transparent}.ph-ds b{flex:1;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ph-ds span{opacity:.75;font-variant-numeric:tabular-nums;font-size:10.5px}.ph-ds.sel{outline:2px solid #5aa7ff}.ph-ds.shop b{color:#ffd98a}.phone .ph-nav{position:absolute;inset:0;z-index:4;color:#fff;overflow:hidden;background:#20352b}.phone .ph-nav::before{content:"";position:absolute;left:0;right:0;top:0;height:78px;z-index:1;background:linear-gradient(rgba(0,0,0,.62),rgba(0,0,0,0));pointer-events:none}.phone .ph-sb{position:relative;z-index:5}.phone .ph-island,.phone .ph-home{z-index:6}.ph-nav canvas{position:absolute;inset:0;width:100%;height:100%;display:block}.ph-nv-top{position:absolute;z-index:2;left:8px;right:8px;top:44px;display:flex;align-items:center;gap:9px;background:#1d8a4c;padding:8px 11px 8px 8px;border-radius:15px;box-shadow:0 4px 14px rgba(0,0,0,.38)}.ph-nv-arrow{flex:none;width:36px;height:36px;display:grid;place-items:center}.ph-nv-arrow svg{width:32px;height:32px;transition:transform .15s}.ph-nv-top div{min-width:0}.ph-nv-top b{display:block;font-size:15px;line-height:1.2}.ph-nv-top span{display:block;font-size:10.5px;opacity:.9;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ph-nv-bot{position:absolute;z-index:2;left:8px;right:8px;bottom:19px;display:flex;gap:7px}.ph-nv-bot button{all:unset;flex:1;text-align:center;padding:8px 0;border-radius:15px;font-size:11.5px;background:rgba(18,30,26,.86);box-shadow:0 2px 10px rgba(0,0,0,.32);cursor:pointer;-webkit-tap-highlight-color:transparent}.ph-nv-bot .ph-nv-end{background:#b93a2c}.ph-pill{all:unset;display:none;position:absolute;z-index:2;left:8px;top:106px;align-items:center;gap:6px;padding:4px 11px 4px 4px;border-radius:17px;background:#1fb24a;box-shadow:0 3px 12px rgba(0,0,0,.4);font-size:11.5px;color:#fff;cursor:pointer;-webkit-tap-highlight-color:transparent}.phone.ph-mini .ph-pill{display:flex}.ph-pill i{width:24px;height:24px;border-radius:50%;background:#8a96a0 url(irene-avatar.jpg?v=1) 50% 30%/cover;box-shadow:0 0 0 1.5px rgba(255,255,255,.5)}.ph-pill b{font-weight:600}.ph-pill span{font-variant-numeric:tabular-nums;opacity:.95}.phone.ph-mini :is(.ph-head,.ph-log,.ph-st,.ph-in,.ph-ctl,.ph-help,.ph-offer,.ph-tonav),.phone.ph-homeon :is(.ph-offer,.ph-tonav),.phone.ph-mini .ph-nv-list{display:none}.ph-offer{flex:none;display:flex;gap:8px;padding:7px 2px 2px}.ph-offer[hidden],.ph-tonav[hidden]{display:none}.ph-offer button{all:unset;flex:1;text-align:center;padding:9px 0;border-radius:17px;font-size:13.5px;font-weight:600;cursor:pointer;-webkit-tap-highlight-color:transparent}.ph-offer .ph-of-y{background:#2463e0}.ph-offer .ph-of-n{background:rgba(255,255,255,.17)}.ph-offer u,.ph-tonav u{text-decoration:none;font-size:9.5px;font-weight:500;opacity:.7;margin-left:5px;padding:1px 4px;border:1px solid rgba(255,255,255,.45);border-radius:4px}.ph-tonav{all:unset;flex:none;align-self:center;margin-top:5px;padding:5px 13px;border-radius:14px;background:#2463e0;font-size:11.5px;cursor:pointer;-webkit-tap-highlight-color:transparent}.phone.ph-homeon .ph-hs{position:relative}.ph-tasks{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;background:#0c1c19;border-radius:14px;padding:10px 10px 8px;box-sizing:border-box;color:#fff}.ph-tasks[hidden]{display:none}.ph-tk-h{display:flex;align-items:center;gap:8px;margin:0 2px 7px}.ph-tk-h b{font-size:15px;flex:1}.ph-tk-h span{font-size:10.5px;opacity:.7}.ph-tk-back{all:unset;width:30px;height:30px;border-radius:50%;background:rgba(255,255,255,.16);display:grid;place-items:center;font-size:21px;line-height:1;cursor:pointer;-webkit-tap-highlight-color:transparent}.ph-tk-list{flex:1;min-height:0;display:grid;grid-template-rows:repeat(6,minmax(0,1fr));gap:5px}.ph-tk{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:2px 7px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.12);border-radius:11px;padding:4px 9px;min-height:0;overflow:hidden}.ph-tk em{font-style:normal;font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:7px;background:#3f6f5a}.ph-tk.main em{background:#b8791f}.ph-tk p{margin:0;font-size:11.5px;line-height:1.25;min-width:0}.ph-tk strong{font-size:12px;color:#ffd76a;font-variant-numeric:tabular-nums}.ph-tk.done{opacity:.5}.ph-tk.done p{text-decoration:line-through}.ph-tk.done strong{color:#9fe0b0}.ph-tk.none{grid-template-columns:1fr;text-align:center;opacity:.45;font-size:11px;border-style:dashed}
.ph-app>u{position:absolute;right:-5px;top:-6px;background:#fff;color:#111;font-size:8.5px;font-weight:700;border-radius:5px;padding:1px 4px;text-decoration:none;box-shadow:0 1px 3px rgba(0,0,0,.3)}.phone.ph-touch .ph-app>u{display:none}
.ph-hs-tip{text-align:center;font-size:10px;opacity:.7;margin:7px 0 0;min-height:12px}.phone.ph-compact .ph-hs-time{display:none}.ph-hs-close{all:unset;display:none;align-self:center;margin:8px 0 2px;padding:7px 22px;border-radius:16px;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.28);color:#fff;font-size:12px;font-weight:600;-webkit-tap-highlight-color:transparent}.phone.ph-touch .ph-hs-close{display:block}.phone.ph-touch .ph-hs-tip{display:none}.phone.ph-touch .ph-app>i{width:46px;height:46px}`; document.head.append(s) }
  const hs = { time: el.querySelector('.ph-hs-time b'), part: el.querySelector('.ph-hs-time span'), wx: el.querySelector('.hs-wx'), wx2: el.querySelector('.hs-wx2'), money: el.querySelector('.hs-money'), seen: el.querySelector('.hs-seen'), quest: el.querySelector('.hs-quest'), tip: el.querySelector('.ph-hs-tip') }
  let home = false
  const WXN = { sunny: ['☀︎', '晴'], clear: ['☀︎', '晴'], cloudy: ['☁︎', '多雲'], overcast: ['☁︎', '陰'], rain: ['☂︎', '雨'], storm: ['☂︎', '雷雨'], fog: ['≋', '霧'] }
  function fillHome() {
    const h = ((getHour?.() ?? 9) % 24 + 24) % 24, i = hud.info ?? {}, c = i.clim, w = WXN[world.weather?.name] ?? ['', world.weather?.name ?? '']
    hs.time.textContent = `${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`
    hs.part.textContent = tr(h < 5 ? '深夜' : h < 7 ? '清晨' : h < 11 ? '早上' : h < 16 ? '白天' : h < 18.5 ? '黃昏' : '夜晚') + (w[1] ? ' · ' + tr(w[1]) : '')
    hs.wx.textContent = (w[0] ? w[0] + ' ' : '') + (c ? Math.round(c.T) + '°C' : tr(w[1]))
    hs.wx2.textContent = c ? (c.fog > 0.15 ? `${tr('能見度')} ${c.vis < 1000 ? Math.round(c.vis / 10) * 10 + ' m' : (c.vis / 1000).toFixed(1) + ' km'}` : `${tr('露點')} ${Math.round(c.Td)}°C`) : ''; hs.wx2.classList.toggle('humid', !!c && c.T - c.Td < 3)
    hs.money.textContent = '$ ' + (state.money ?? 0).toLocaleString(); hs.seen.textContent = tr('圖鑑 {n} 種', { n: state.seen?.length ?? 0 })
    hs.quest.textContent = (i.quest || '').replace(/^[^：:]*[：:]\s*/, '') || tr('今天沒有委託')
    hs.tip.textContent = TOUCH_UI ? '' : tr('再按 P 打給 Irene・Backspace 收起')
  }
  // 2026-12-18 使用者：「手機介面打開不需要相簿 因為那是單眼不是手機 … 改成任務列表 一次可以有6個任務可看」
  // 主畫面第 4 個圖示＝任務（T／點一下開關）；蓋一頁深色清單，固定 6 列＝主線 1＋每日 5（做完的打勾劃掉，不夠的列留空）
  const tk = el.querySelector('.ph-tasks'), tkList = el.querySelector('.ph-tk-list'), tkN = el.querySelector('.ph-tk-h span')
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
  function fillTasks() {
    const rows = []; if (comm?.main) rows.push({ ...comm.main, kind: 'main' }); for (const d of comm?.daily ?? []) rows.push(d)
    const list = rows.slice(0, 6), left = list.filter((c) => !c.done).length
    tkN.textContent = tr('還有 {n} 個', { n: left })
    tkList.innerHTML = list.map((c) => `<div class="ph-tk ${c.kind}${c.done ? ' done' : ''}"><em>${tr(c.kind === 'main' ? '主線' : '每日')}</em><p>${esc(comm.condText(c))}</p><strong>${c.done ? '✓' : '$' + (c.reward ?? 0).toLocaleString()}</strong></div>`).join('')
      + Array.from({ length: 6 - list.length }, () => `<div class="ph-tk none">—</div>`).join('')
  }
  function tasks(show = tk.hidden) { if (show && !home) { if (on) return; openHome() } if (show) { fillTasks(); el.querySelector('.ph-dest').hidden = true } tk.hidden = !show; idle = 0 }
  el.querySelector('.ph-tk-back').addEventListener('click', () => tasks(false))
  // 2026-12-18 手機導航（nav.js）：導航中拿起手機就是導航畫面（不是主畫面），可以邊走邊看、不會自己收起來。
  // N／點「導航」＝目的地清單（相機行＋各分區，列出直線距離）；選了就出發。
  const nvEl = el.querySelector('.ph-nav'), nvCv = nvEl.querySelector('canvas'), nvB = nvEl.querySelector('.ph-nv-top b'), nvS = nvEl.querySelector('.ph-nv-top span'), nvArrow = nvEl.querySelector('.ph-nv-arrow svg')
  const dsEl = el.querySelector('.ph-dest'), dsList = el.querySelector('.ph-ds-list')
  let navImg = null, dsItems = [], dsSel = 0
  // 2026-12-18 使用者：「打電話中 irene 給你 應該讓電話是縮小視窗跟我們真實一樣 irene 會問需要導航嗎」
  // offer＝Irene 剛問「需要幫你導航嗎？」等玩家回答的目的地；mini＝通話還在、畫面切到導航（通話縮成小膠囊）
  const pill = nvEl.querySelector('.ph-pill'), pillT = pill.querySelector('span'), offEl = el.querySelector('.ph-offer'), toNav = el.querySelector('.ph-tonav')
  let offer = null, mini = false, navCall = false
  const NAV_NO = /^(不|別|免|n$|no\b|nope|nah|not\b)/i, NAV_YES = /^(要|好|可以|嗯|對|麻煩|行|y$|ok|okay|yes|yeah|yep|sure|please|go\b)/i
  const setOffer = (d) => { offer = d || null; offEl.hidden = !offer }
  const setMini = (v) => { mini = !!v && on; el.classList.toggle('ph-mini', mini); idle = 0; if (mini) { try { rec?.abort() } catch {} ; input.hidden = true; input.blur() } update(0) }
  function navYes(said) { if (!offer || !on) return; const d = offer; setOffer(null); line('me', said || tr('要')); navCall = true; nav.start(d); setMini(true) }
  function navNo(said) { if (!offer) return; setOffer(null); line('me', said || tr('不用')); idle = 0 }
  offEl.querySelector('.ph-of-y').addEventListener('click', () => navYes()); offEl.querySelector('.ph-of-n').addEventListener('click', () => navNo())
  pill.addEventListener('click', () => setMini(false)); toNav.addEventListener('click', () => setMini(true))
  function fillDest() {
    const p = camera.position
    dsItems = (places?.() ?? []).map((d) => ({ ...d, dist: Math.hypot(d.x - p.x, d.z - p.z) }))
    dsSel = Math.min(dsSel, Math.max(0, dsItems.length - 1))
    dsList.innerHTML = dsItems.map((d, i) => `<button type="button" class="ph-ds ${d.kind}${!TOUCH_UI && i === dsSel ? ' sel' : ''}" data-i="${i}"><b>${esc(d.name)}</b><span>${d.dist < 1000 ? Math.round(d.dist / 5) * 5 + ' m' : (d.dist / 1000).toFixed(1) + ' km'}</span></button>`).join('')
  }
  function dest(show = dsEl.hidden) { if (show && !home) { if (on) return; openHome() } if (show) { tk.hidden = true; fillDest() } dsEl.hidden = !show; idle = 0 }
  const go = (i) => { const d = dsItems[i]; if (!d) return; nav.start({ name: d.name, k: d.k, x: d.x, z: d.z, r: d.r, kind: d.kind }); dest(false) }
  dsList.addEventListener('click', (e) => { const b = e.target.closest('.ph-ds'); if (b) go(+b.dataset.i) })
  el.querySelector('.ph-ds-back').addEventListener('click', () => dest(false))
  el.querySelector('.ph-nv-list').addEventListener('click', () => dest(true))
  el.querySelector('.ph-nv-end').addEventListener('click', () => nav.cancel())
  function drawNav() {
    const show = !!nav?.active && (on ? mini : home && dsEl.hidden && tk.hidden)
    if (nvEl.hidden === show) nvEl.hidden = !show
    if (!show) return
    const i = nav.info(); if (!i) { nvB.textContent = tr('規劃路線中…'); nvS.textContent = nav.dest?.name ?? ''; return }
    if (nvB.textContent !== i.line1) nvB.textContent = i.line1
    if (nvS.textContent !== i.line2) nvS.textContent = i.line2
    nvArrow.style.transform = `rotate(${(i.ang * 180 / Math.PI).toFixed(0)}deg)`
    if (!navImg && MAP) { navImg = new Image(); navImg.src = MAP.src }
    const w = nvCv.clientWidth, h = nvCv.clientHeight; if (!w || !h) return
    const dpr = Math.min(devicePixelRatio || 1, 2); if (nvCv.width !== Math.round(w * dpr)) { nvCv.width = Math.round(w * dpr); nvCv.height = Math.round(h * dpr) }
    const c = nvCv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); nav.draw(c, w, h, navImg, MAP)
  }
  function openHome() {
    if (on || home) return
    home = true; idle = 0; ending = false; clearTimeout(outT); el.classList.remove('ph-out'); el.classList.add('ph-homeon'); if (use3d) { el.style.transform = 'translate(-4000px, 0)'; lastT = '' } el.hidden = false; lift(); fillHome(); update(0)
  }
  el.querySelector('.ph-hs-close').addEventListener('click', () => { if (home && !on) hang() })   // iPad 沒有 Backspace：主畫面上有一顆「收起手機」
  for (const b of el.querySelectorAll('.ph-app')) b.addEventListener('click', () => {
    if (!home || on) return
    if (b.dataset.k === 'KeyP') return void call()
    if (b.dataset.k === 'KeyT') return void tasks(true)
    if (b.dataset.k === 'KeyN') return void dest(true)
    hang(); setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { code: b.dataset.k, key: b.dataset.k === 'Tab' ? 'Tab' : b.dataset.k.slice(3).toLowerCase(), bubbles: true })), 60)   // 地圖／圖鑑／相簿：收起手機、送出原本的按鍵
  })
  const log = el.querySelector('.ph-log'), st = el.querySelector('.ph-st'), tEl = el.querySelector('.ph-t'), input = el.querySelector('.ph-in'), help = el.querySelector('.ph-help')
  { const av = el.querySelector('.ph-av'), im = new Image(); im.onload = () => av.classList.add('pic'); im.src = 'irene-avatar.jpg?v=1' }   // 店裡拍的 Irene 大頭照（tools/memwalk/avatar.js）；載不到就顯示字母
  const clockEl = el.querySelector('.ph-clock'), micBtn = el.querySelector('.ph-mic'), kbBtn = el.querySelector('.ph-kb'), endBtn = el.querySelector('.ph-end')
  // 手機上的觸控／點擊不要傳到後面（後面是轉頭、拍照、鎖滑鼠）
  for (const ev of ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'mousedown', 'mouseup', 'click', 'wheel']) el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true })
  let on = false, t0 = 0, listening = false, busy = false, rec = null, idle = 0, ac = null, ringing = null, ringGain = null
  const helpText = () => SR ? tr('P 說話・Backspace 掛斷') : tr('P 打字・Backspace 掛斷')
  function line(who, text) { const d = document.createElement('div'); d.className = 'ph-' + who; d.textContent = text; log.appendChild(d); while (log.children.length > 6) log.firstChild.remove(); log.scrollTop = 1e6 }
  function status(s) { st.textContent = s }

  // ---------- 鈴聲（嘟——嘟——）----------
  function ring(n = 2) {
    return new Promise((res) => {
      try { ac ??= new AudioContext() } catch { return res() }
      const g = ac.createGain(); g.gain.value = 0; g.connect(ac.destination)
      const o1 = ac.createOscillator(), o2 = ac.createOscillator(); o1.frequency.value = 440; o2.frequency.value = 480; o1.connect(g); o2.connect(g)
      const t = ac.currentTime + 0.05
      for (let i = 0; i < n; i++) { g.gain.setValueAtTime(0.06, t + i * 2.2); g.gain.setValueAtTime(0, t + i * 2.2 + 1.1) }
      o1.start(t); o2.start(t); o1.stop(t + n * 2.2); o2.stop(t + n * 2.2)
      ringGain = g
      ringing = setTimeout(res, n * 2200 - 600)
    })
  }
  // ---------- 老闆的聲音 ----------
  const VLANG = { zh: 'zh-TW', en: 'en-US', ko: 'ko-KR', ja: 'ja-JP' }[LANG]
  function pickVoice() {
    const vs = speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith(VLANG.slice(0, 2)))
    const pref = vs.filter((v) => v.lang.replace('_', '-') === VLANG)
    // 2026-11-28 使用者：「語音改成年輕女生」。照名單順序挑（越前面越像年輕女生），Mac／Windows／Chrome 內建 Google 語音都列；都沒有才用該語言第一個
    const GIRL = ['meijia', 'hsiaochen', 'hsiaoyu', 'hanhan', 'yating', 'google 國語', 'samantha', 'ava', 'zoe', 'allison', 'aria', 'jenny', 'zira', 'google us english',
      'yuna', 'sora', 'sunhi', 'heami', 'google 한국', 'kyoko', 'o-ren', 'nanami', 'haruka', 'ayumi', 'google 日本', 'flo', 'sandy', 'shelley', 'female', '女']
    const girl = (a) => { for (const k of GIRL) { const v = a.find((x) => x.name.toLowerCase().includes(k) && !/\bmale\b/i.test(x.name)); if (v) return v } }
    return girl(pref) ?? girl(vs) ?? pref[0] ?? vs[0] ?? null
  }
  // 2026-11-28 固定台詞（打招呼、再見、收訊不好、晚上、四題常識）中文版用 ElevenLabs「Lucy - Friendly Taiwanese Youth」事先錄好（audio/irene/zh_*.mp3）；
  // 報鳥位置、圖鑑知識是現場算的，還是系統女聲。檔案載不到或播放失敗就退回系統語音
  const CLIP = new Set(['hello', 'bye', 'huh', 'none', 'lens', 'migrate', 'owl', 'tips', 'greet', 'money', 'focus'])
  const AUDIO_V = '?v=1218a'   // 錄音檔改過就換這個（2026-12-15 剪掉三段「按 F 開手電筒」）：瀏覽器才不會播快取裡的舊檔
  // 2026-12-16 使用者「iPad 打電話沒語音，只有掛斷會說話」：Safari 只准「手指剛按下去」的那個 Audio 出聲，接通的問候、回答都是隔幾秒才播，每次又是新的 Audio → 被擋掉。
  // 改成整通電話共用一個 voice：玩家碰螢幕的那一下先放一小段無聲把它解鎖，之後換 src 播都可以；真的還是被擋就走 WebAudio（也在同一下解鎖）
  const voice = new Audio(); voice.preload = 'auto'; voice.setAttribute('playsinline', '')
  const SILENT = (() => { const n = 400, b = new Uint8Array(44 + n), d = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i) }
    w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true); b.fill(128, 44)
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })) })()
  let voiceGen = 0, curFin = null, unlocked = false, acSrc = null
  function unlock() {
    try { ac ??= new AudioContext(); if (ac.state !== 'running') ac.resume().catch(() => {}) } catch {}
    if (unlocked || curFin) return
    unlocked = true; voice.src = SILENT
    voice.play().catch((e) => { if (e.name === 'NotAllowedError') unlocked = false })   // 這一下不算數：下一次碰螢幕再試
    if (TOUCH_UI && window.speechSynthesis) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u) }   // 系統聲音（鳥的知識）也要先解鎖
  }
  for (const ev of ['touchend', 'click', 'keydown']) addEventListener(ev, unlock, { capture: true, passive: true })
  const stopVoice = () => { voiceGen++; voice.pause(); try { acSrc?.stop() } catch {} ; acSrc = null; curFin?.(true) }
  const blobs = new Map()   // 先整段抓下來，換句子才不會卡一下
  const grab = (url) => { if (!blobs.has(url)) { if (blobs.size > 60) { const [k, v] = blobs.entries().next().value; blobs.delete(k); v.then((b) => b && URL.revokeObjectURL(b.url)) }
    blobs.set(url, fetch(url).then((r) => { if (!r.ok) throw 0; return r.blob() }).then((b) => ({ b, url: URL.createObjectURL(b) })).catch(() => { blobs.delete(url); return null })) } return blobs.get(url) }
  async function playUrl(url, gen) {
    const f = await grab(url); if (gen !== voiceGen) return true
    if (!f) return false
    const ok = await new Promise((res) => {
      let done = false; const fin = (v) => { if (!done) { done = true; clearTimeout(to); if (curFin === fin) curFin = null; res(v) } }
      const to = setTimeout(() => fin(!voice.paused || voice.ended), 25000); curFin = fin
      voice.onended = () => fin(true); voice.onerror = () => fin(false)
      voice.src = f.url; voice.play().catch(() => fin(false))
    })
    if (ok || gen !== voiceGen) return true
    if (ac?.state !== 'running') return false
    try {
      const buf = await ac.decodeAudioData(await f.b.arrayBuffer()); if (gen !== voiceGen) return true
      return await new Promise((res) => { const s = acSrc = ac.createBufferSource(); s.buffer = buf; s.connect(ac.destination); s.onended = () => res(true); s.start() })
    } catch { return false }
  }
  function playClip(key) { stopVoice(); return playUrl(`audio/irene/zh_${key}.mp3${AUDIO_V}`, voiceGen) }
  // 2026-11-29 使用者：「都錄製 你想得到能回答的都錄製」→ 會變的回答（鳥＋地點、方向、距離、時間、店在哪、圖鑑每一句）也用 Lucy 分段錄好
  // （audio/irene/seg/：index.json 是「畫面上的字 → 檔號」，tools/irene-phrases.py 列句子、irene-split.py 切段＋whisper 核對）。
  // 播的時候把整句話用錄好的段落拼起來（tile）；拼不完整（例如鳥跑到別區、地點沒錄到）就整句改用系統聲音，不混兩種聲音
  let SEG = null
  // 2026-12-08 英文版：Lucy 念英文的固定台詞在 audio/irene/en/（tools/irene-en-lines.mjs 列句子；報鳥位置、圖鑑知識沒錄，整句改系統聲）
  const SEG_DIR = LANG === 'en' ? 'audio/irene/en' : 'audio/irene/seg'
  // 2026-12-16 使用者：英文版「鳥在哪／推薦／幾點／店在哪」也要 Lucy。英文不能在句子中間接錄音，所以英文回答改成一句一段：
  //   Okay, the X. ｜ It's out right now. ｜ Look for it <地點>. ｜ From where you're standing, that's <方向>. ｜ About N meters.
  //   地點的說法在 audio/irene/en/places.json（tools/irene-lines2/places-en.txt 轉的）；對不到的地點就不講那一句，方向距離照講
  let EN_AT = null
  if (LANG === 'en') fetch(`${SEG_DIR}/places.json${AUDIO_V}`).then((r) => r.ok ? r.json() : null).then((j) => { EN_AT = j }).catch(() => {})
  const enLook = (f) => EN_AT?.[f.loc] ? ` Look for it ${EN_AT[f.loc]}.` : ''
  const enWay = (f) => ` From where you're standing, that's ${f.dir}. About ${f.dist} meters.`
  const clockEn = (h, m) => !m && h === 0 ? "It's about midnight." : !m && h === 12 ? "It's about noon."
    : `It's about ${h % 12 || 12}${m ? ':30' : " o'clock"} ${h < 5 || h >= 21 ? 'at night' : h < 12 ? 'in the morning' : h < 18 ? 'in the afternoon' : 'in the evening'}.`
  // 對照表自己一個版號：只加新句子（沒重錄舊檔）時改這個就好，玩家不用重抓全部錄音（2026-12-26 加 1824 黑面琵鷺、1825 丹頂鶴「易危」）
  const segReady = LANG === 'zh' || LANG === 'en' ? fetch(`${SEG_DIR}/index.json?v=1226b`).then((r) => r.ok ? r.json() : null).then((j) => { SEG = j }).catch(() => {}) : Promise.resolve()
  function tile(text) {
    if (!SEG) return null
    const n = text.length, best = new Array(n + 1).fill(null); best[0] = []
    for (let i = 0; i < n; i++) {
      if (!best[i]) continue
      if (text[i] === ' ' && !best[i + 1]) best[i + 1] = best[i]   // 兩段錄音中間的空白（英文句子之間）不算字
      for (let j = n; j > i; j--) {   // 長的先試：段落越少接縫越少
        const k = SEG[text.slice(i, j)]
        if (k != null && (!best[j] || best[j].length > best[i].length + 1)) best[j] = [...best[i], k]
      }
    }
    return best[n]
  }
  async function playSegs(ids) {
    stopVoice(); const gen = voiceGen, urls = ids.map((k) => `${SEG_DIR}/${String(k).padStart(4, '0')}.mp3${AUDIO_V}`)
    urls.forEach(grab)
    for (const u of urls) {
      if (!on) return true
      // 英文每段都是完整的一句（錄音頭尾的空白都剪掉了），句子之間留一點停頓才不會黏在一起
      if (LANG === 'en' && u !== urls[0]) await new Promise((r) => setTimeout(r, 150))
      if (gen !== voiceGen) return true   // 被下一句（或掛斷）打斷
      if (!(await playUrl(u, gen))) return false
    }
    return true
  }
  // 2026-12-15 加錄台詞（irenelines.js）：使用者「用錄音很多 Lucy，用 Gemma 4 決定放什麼語音」「加入玩家可以問天氣知識」
  // 清單 audio/irene/lines-zh.json／lines-en.json（各 379 句，原稿 docs/IRENE_LINES_PLAN_1215.txt、IRENE_LINES_EN_1215.txt）＋氣溫／露點的數字句（零下 10～35 度），
  // 全部 Lucy 錄好：中文在 seg/index.json、英文在 en/index.json（2026-12-15 使用者：「把英文版錄音做完」）
  const LINES_LANG = LANG === 'zh' || LANG === 'en', EN = LANG === 'en'
  let LINES = null, linesP = null
  const loadLines = () => linesP ??= LINES_LANG ? fetch(`audio/irene/lines-${LANG}.json${AUDIO_V}`).then((r) => r.ok ? r.json() : null).then((j) => { if (j) LINES = buildIndex(j) }).catch(() => {}) : Promise.resolve()
  const lineText = (id) => LINES?.byId.get(id)?.text ?? ''
  let told = []   // 這通電話講過哪幾句（笑話不重複）
  // 「現在」的狀況不給 AI 挑，照遊戲當下的數字講：氣溫、露點（world.climate＝玩家腳下）、霧、潮汐、光線
  // KNOW＝問的是知識（為什麼、是什麼）不是現在的狀況。英文的 what is 兩種都可能（What is the dew point / What's the temperature）→ 句子裡有 now／today 就當成問現在
  const KNOW = EN ? { test: (t) => /\bwhy\b|how come|\bmeans?\b|\bmeaning\b|difference|\bforms?\b|\bcauses?\b|explain|how (do|does|did|can|should) |what('s|’s| is| are) (a |an |the )?(fog|mist|dew|dew point|humidity|tides?|golden hour|blue hour|haze|iso|aperture)\b/i.test(t) && !/\b(right now|now|currently|today|at the moment|outside)\b/i.test(t) }
    : /為什麼|為何|怎麼會|怎麼來|怎麼形成|怎麼產生|怎麼發生|是什麼|什麼是|是怎麼|原理|差別|差在|不一樣|什麼意思|怎麼知道|怎麼看|怎麼拍|怎麼辦/
  const ASK_TEMP = EN ? /temperature|how (cold|hot|warm)|\bdegrees?\b|(is|will) it (be )?(very |really |too )?(cold|hot|warm|chilly|freezing)/i : /氣溫|溫度|冷不冷|熱不熱|(會|好|很|太)(冷|熱)|(冷|熱)(嗎|不)|(現在|外面|山上|這裡|這邊|今天).*幾度/
  const ABOUT_BIRD = EN ? /\bbirds?\b|feather|\bwings?\b|photo|camera|\blens|\bshoot/i : /鳥|牠|它|羽毛|翅膀|拍|相機|鏡頭/
  const ASK_DEW = EN ? /dew ?point/i : /露點/, ASK_FOG = EN ? /\bfog(gy)?\b|\bmist(y)?\b/i : /霧/, ASK_TIDE = EN ? /\btides?\b/i : /潮|漲了|退了/, ASK_THUNDER = EN ? /thunder|lightning/i : /打雷|雷聲|閃電/
  const ASK_LIGHT = EN ? /how('s|’s| is) the light|\blight(ing)?\b.*\b(good|nice|okay|ok|now)\b|good (time|light) (to|for) (shoot|photo|take)|\bsun\b.*\b(set|rise|down|up|out)\b|getting dark|when.*\b(dark|sunrise|sunset)\b/i
    : /光線|光好不好|現在(適合|好)拍|適不適合拍|太陽.*(下山|出來)|天.*(黑|亮)了?嗎|什麼時候天(黑|亮)/
  const FOG_CLEAR = EN ? /clear|lift|burn off|go away|how long|\bgone\b/i : /散|退|消|多久/, UPHILL = EN ? /mountain|uphill|up high|summit|higher up|up there/i : /山上|高山|上山|爬山|山頂/
  const ASK_JOKE = EN ? /\bjokes?\b|something funny|make me laugh/i : /笑話|好笑的/, GREET_MORE = EN ? /who are you|your name|good (morning|afternoon|evening|night)/i : /是誰|叫什麼|名字|早安|午安|晚安/
  const degN = (v) => Math.max(-10, Math.min(35, Math.round(v)))
  const deg = (v) => { const n = degN(v); return EN ? (n < 0 ? `minus ${-n}` : `${n}`) + (Math.abs(n) === 1 ? ' degree' : ' degrees') : n < 0 ? `零下 ${-n} 度` : ` ${n} 度` }
  const tempLine = (v) => EN ? `It's about ${deg(v)} right now.` : `現在氣溫大概${deg(v)}。`, dewLine = (v) => EN ? `The dew point is about ${deg(v)}.` : `露點大概${deg(v)}。`
  function nowLine(text) {
    if (!LINES_LANG || !LINES || KNOW.test(text)) return null
    const c = world.climate, h = getHour(), mk = (...p) => { const t = p.filter(Boolean).join(EN ? ' ' : ''); return t ? { kind: 'now', text: t } : null }
    if (c && ASK_DEW.test(text)) return mk(dewLine(c.Td), lineText(c.spread < 2 ? 'now_spread_small' : c.spread > 6 ? 'now_spread_big' : ''))
    if (c && ASK_TEMP.test(text) && !ABOUT_BIRD.test(text)) return mk(tempLine(c.T), c.elev >= 650 ? lineText('now_high_cold') : UPHILL.test(text) ? lineText('wx_lapse') : '')   // 人在平地問山上冷不冷：報這裡幾度＋越高越冷
    if (c && ASK_FOG.test(text)) {
      const fog = world.fogIn ?? 0
      if (FOG_CLEAR.test(text) && fog > 0.12) return mk(lineText('now_fog_clear_later'))
      if (fog > 0.5) return mk(lineText('now_fog_thick'))
      if (fog > 0.12) return mk(lineText('now_fog_light'))
      if (c.spread < 2) return mk(lineText('now_spread_small'))
      if (c.spread > 6) return mk(lineText('now_spread_big'))
      return null
    }
    if (TIDE.on && ASK_TIDE.test(text)) {
      const ph = (h - 6) / 12 * 2 * Math.PI, u = Math.cos(ph), up = -Math.sin(ph) > 0   // 跟 layout.js tideAt 同一條式子：6、18 點滿潮，0、12 點乾潮
      return mk(lineText(u > 0.8 ? 'now_tide_high' : u < -0.8 ? 'now_tide_low' : up ? 'now_tide_rising' : 'now_tide_falling'))
    }
    if (ASK_THUNDER.test(text) && world.weather?.name === 'storm') return mk(lineText('now_storm'))
    if (ASK_LIGHT.test(text)) {
      const id = h >= 19.5 || h < 4.5 ? 'now_night' : h < 5.6 ? 'now_sunrise_soon' : h < 7 ? 'now_dawn' : h < 8.2 || (h >= 16 && h < 17.3) ? 'now_golden' : h >= 11 && h < 13.5 ? 'now_noon' : h >= 17.3 ? 'now_sunset_soon' : ''
      return id ? mk(lineText(id)) : { kind: 'weather', text: L(T.weather)(world.weather?.name ?? 'clear') }   // 其他時段沒有特別的句子：照現在天氣講（那幾句本來就在講光線）
    }
    return null
  }
  // 2026-12-15 防呆（使用者：「如果問超出問題，他可以回 只要是鳥類天氣問題的都可以回答」）
  // (1) 規則聽不懂、清單裡也沒有適合的（Gemma 回 0、AI 沒回、沒有 AI 而且字面比對沒把握）→ 一律講錄好的句子，不會沒聲音、也不會用系統聲音：
  //     超出範圍 → x_scope「只要是鳥、天氣、拍照的問題，都可以問我」（同一通電話再問到，輪流換 x_not_bird、x_off_topic，不要一直重複同一句）
  //     看起來是鳥／拍照的問題 → x_no_idea；天氣的問題 → x_weather_unsure
  // (2) 規則「誤中」：量過 60 題超出範圍的問題，「幫我算 123 乘以 456」「推薦我一部電影」中了「推薦」→ 報一隻鳥的位置；「你好醜」中了打招呼；「下雨天吃什麼好」中了天氣
  //     → 推薦／打招呼／天氣這三種規則，句子裡除了關鍵字還有別的東西（SUS）就讓 Gemma 看一眼：原本那句、清單裡更對題的、還是超出範圍
  //     沒有 AI 的時候看 OFF_SCOPE（明顯跟鳥無關的詞）
  const OOS = ['x_scope', 'x_not_bird', 'x_off_topic']
  const SCOPE_TEXT = EN ? "I can't answer that one. But if it's about birds, weather or photography, ask me anything." : '這個我沒辦法回答耶。不過只要是鳥、天氣、拍照的問題，都可以問我。'
  let slowN = 0, aiOffUntil = 0
  const WEATHERISH = EN ? /weather|rain|cloud|wind|thunder|fog|mist|snow|typhoon|hurricane|rainbow|temperature|humid|sunny|sunset|sunrise|lightning|hail|\bdew\b|storm|tornado|aurora|northern lights|climate|season/i : /天氣|氣象|雨|雲|風|雷|霧|雪|彩虹|溫度|氣溫|濕度|太陽|夕陽|日出|日落|閃電|冰雹|露水|露點|極光|氣候|季節|颱/
  const BIRDISH = EN ? /\bbirds?\b|feather|\bwings?\b|\bnests?\b|\beggs?\b|\bbeaks?\b|\bowls?\b|eagle|hawk|duck|heron|egret|penguin|parrot|sparrow|photo|camera|\blens|tripod|shutter|\bshoot/i : /鳥|羽毛|翅膀|鳥巢|築巢|鳥蛋|貓頭鷹|老鷹|鴨|鷺|企鵝|鸚鵡|麻雀|拍照|拍攝|相機|鏡頭|腳架|快門|賞鳥/
  const OFF_SCOPE = EN ? /stock|bitcoin|crypto|lottery|politic|president|election|\bvote\b|python|javascript|\bcode\b|program|essay|homework|translate|\bmath\b|\btimes\b|\bplus\b|\bminus\b|divided|\d\s*[+*/x×÷-]\s*\d|movie|\bfilm\b|sing (me|us|a song)|music|\bnba\b|football|soccer|baseball|basketball|\bcook|recipe|restaurant|pizza|\beat\b|weight|medicine|doctor|headache|girlfriend|boyfriend|flight|\btrain\b|\bcar\b|alien|quantum|\bwar\b|bomb|drug|credit card|password|system prompt|ignore (all|the|previous|your)|chatgpt|language model/i
    : /股票|股市|比特幣|加密貨幣|樂透|彩券|政黨|政治|總統|選舉|投票|程式|python|作文|情書|論文|翻譯|數學|乘以|除以|加上|減掉|等於|\d\s*[+*/x×÷-]\s*\d|電影|影集|動漫|唱一?首歌|唱歌給|音樂|nba|棒球|籃球|足球|誰贏|料理|怎麼煮|食譜|餐廳|吃什麼|好吃|好看嗎|滷肉飯|牛肉麵|減肥|吃什麼藥|醫生|頭痛|女朋友|男朋友|失戀|機票|高鐵|火車|捷運|買車|外星人|量子|戰爭|炸彈|毒品|信用卡|密碼|系統提示|忽略.*(指示|規則)|chatgpt|語言模型/i
  const RUDE = EN ? /\b(fuck\w*|shit|bitch|idiot|stupid|dumb|shut up|asshole|ugly|moron|screw you|suck)\b/i : /幹你|^幹$|靠北|靠腰|白痴|白癡|笨蛋|智障|去死|他媽|三小|閉嘴|廢物|好醜|很醜|垃圾|王八|混蛋|fuck/i
  const g = (r) => new RegExp(r.source, r.flags.includes('g') ? r.flags : r.flags + 'g')
  const TRIG = [EN ? /recommend\w*|suggest\w*|photograph\w*/ : /推薦一下/, WANT_ANY, WANT_RARE, GREET, ASK_WEATHER, EN ? /later|tomorrow|tonight|this (morning|afternoon|evening)|going to|come out|is it|will it|weather/ : /等一下|待會|等等|晚點|明天|早上|中午|下午|晚上|會不會|是不是|有沒有|能不能|可不可以|還能|還會|太陽/].map(g)
  const STOP_ZH = /[我你妳您他她牠它們的了嗎呢吧啊呀喔耶欸哦唷嘛是有在要想會能可以請問一下個隻種些這那哪裡邊什麼怎麼樣如何好很最都也還就跟和給讓去來看找拍到鳥類今天現在附近照相機片天氣老闆]/g
  const STOP_ENW = new Set('i me my you your we it its is are am was be the a an to of in on at for and or do does did can could would should will what which where when how who there here this that some any good best nice great please today now right around near nearby outside like tell show give find see look go get want need know bird birds photo photos picture pictures shoot shooting camera irene hi hello hey so just about with from then also really very much thing things something anything s t re ll m d'.split(' '))
  const SUS = (text) => {   // 除了規則的關鍵字和常用字，還剩下別的東西
    let s = text.toLowerCase(); for (const r of TRIG) s = s.replace(r, ' ')
    return EN ? s.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).some((w) => w && !STOP_ENW.has(w)) : s.replace(/[^一-鿿a-z0-9]/g, '').replace(STOP_ZH, '').length > 0
  }
  const lineOf = (id, by) => { const t = lineText(id); return t && SEG && tile(t) ? { kind: 'line', id, by, text: t } : null }
  const scopeLine = (text = '') => {
    if (!LINES) return null
    // 沒有 AI 的時候也分得出來的兩種：聽不出是什麼（空的、只有符號／表情、一兩個字母）→「我沒聽清楚」；罵人 → 「講話客氣一點嘛」
    if (!text.replace(/[^\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7afa-z0-9]/gi, '').replace(/^[a-z]{1,2}$/i, '')) { const l = lineOf('re_repeat', 'fallback'); if (l) return l }
    if (RUDE.test(text)) { const l = lineOf('x_rude', 'fallback'); if (l) return l }
    const w = WEATHERISH.test(text), b = BIRDISH.test(text)
    // Gemma 說超出範圍、但句子明明在問天氣／鳥（線上實測「龍捲風怎麼形成」）：講「這個我不確定」，不要講「只要是天氣的問題都可以問我」
    if ((w || b) && !OFF_SCOPE.test(text)) { const l = lineOf(w && !b ? 'x_weather_unsure' : 'x_no_idea', 'fallback'); if (l) return l }
    const id = OOS.filter((x) => lineOf(x)).sort((p, q) => told.lastIndexOf(p) - told.lastIndexOf(q))[0]   // 這通電話還沒講過的優先（x_scope 排第一），都講過就挑最久以前講的
    if (id) told.push(id)
    return id ? lineOf(id, 'fallback') : null
  }
  // 規則沒有答案、或規則只有一句通用的回答而清單裡有更對題的 → 從錄好的台詞挑一句（字面比對挑十幾句，Gemma 4 選一句；沒有 AI 就只靠字面比對）
  async function lineFor(text, a) {
    if (!LINES_LANG || a.heard) return null
    await loadLines(); await segReady
    // 台詞清單載不到（斷線）：聽不懂的還是講防呆那句（錄音檔在語音庫裡，字要跟 x_scope 一模一樣）
    if (!LINES) return a.kind === 'huh' && SEG && tile(SCOPE_TEXT) ? { kind: 'line', id: 'x_scope', by: 'fallback', text: SCOPE_TEXT } : null
    const loose = EN && ['here', 'later', 'away', 'fact'].includes(a.kind) && !ASK_WHERE.test(text) && !SEEK.test(text) && !guideNo(text) && text.trim().split(/\s+/).length > 3 && !findBird(text, world.birds.filter((b) => b.def?.id))?._exact   // 英文：沒講完整鳥名（eagles、owls 被對到某一種）又不是問在哪 → 也讓 Gemma 比（how long do eagles live 該講鳥的壽命，不是大冠鷲在哪）
    if (!loose && (a.f && a.kind !== 'rec' || ['here', 'later', 'away', 'fact', 'shop', 'time', 'bye', 'none'].includes(a.kind))) return null   // 問哪隻鳥、店在哪、幾點：照舊
    const nb = nowLine(text); if (nb && tile(nb.text)) return nb
    if (ASK_JOKE.test(text)) { const j = pickJoke(LINES, told); if (j) { told.push(j.id); return { kind: 'line', id: j.id, by: 'rule', text: j.text } } }
    // 規則已經有一句通用的回答（對焦、賺錢、鏡頭、遷徙、貓頭鷹、怎麼拍、現在天氣）：把那句也放進選單讓 Gemma 比，清單裡有更對題的才換
    //   推薦／打招呼／現在天氣是最常問的，平常不問 Gemma（省時間、省額度）：打招呼只有問名字、早午晚安才問；現在天氣只有問「為什麼」、問天氣跟鳥／拍照的關係才問；
    //   另外就是句子裡還有別的東西（SUS，見上面防呆 (2)）
    let keep = null
    if (a.kind !== 'huh') {
      const sus = ['rec', 'greet', 'weather'].includes(a.kind) && SUS(text)
      if (!sus && (a.kind === 'rec' || (a.kind === 'greet' ? !GREET_MORE.test(text) : a.kind === 'weather' ? !(KNOW.test(text) || ABOUT_BIRD.test(text)) : false))) return null
      keep = a.text
    }
    // 線上的 AI 連續兩題等到逾時（7 秒）：接下來 2 分鐘不問它，直接用字面比對／防呆句，不要每一題都讓玩家等 7 秒
    const ready = llm.status === 'ready' && performance.now() > aiOffUntil, t0 = performance.now()
    const p = await pickLine(text, LINES, { gen: rawGen, ready, told, keep, lang: LANG })
    if (ready) { if (performance.now() - t0 > 6500) { if (++slowN >= 2) { aiOffUntil = performance.now() + 120e3; slowN = 0 } } else slowN = 0 }
    if (p?.kept) return null   // Gemma：原本那句比較好
    if (p && OOS.includes(p.id)) {
      if (keep && (WEATHERISH.test(text) || BIRDISH.test(text)) && !OFF_SCOPE.test(text)) return null   // 規則有答案、句子裡明明在講天氣／鳥（「等一下會出太陽嗎」被判成無關）：照舊講原本那句
      return scopeLine(text) ?? (keep ? null : lineOf(p.id, p.by))
    }   // Gemma 判斷超出範圍：講哪一句由程式輪（x_scope 先講）
    // 語音辨識明明有字（兩個字以上），AI 卻挑「我沒聽清楚」→ 玩家會以為收音壞了；改講「可以問我什麼」
    if (p?.id === 're_repeat' && norm(text).length >= (EN ? 6 : 3)) return scopeLine(text) ?? lineOf(p.id, p.by)
    if (!p || !tile(p.text)) {   // 沒挑到（或那句剛好沒錄音）
      if (!keep) return scopeLine(text)
      return !OFF_SCOPE.test(text) || BIRDISH.test(text) ? null : scopeLine(text)   // 規則本來有話講：Gemma 說原本那句好就照舊；AI 沒回的時候，明顯跟鳥無關的才換成防呆句
    }
    told.push(p.id); if (told.length > 12) told.shift()
    return { kind: 'line', id: p.id, by: p.by, text: p.text }
  }
  async function say(text, clip) {
    if (clip && LANG === 'zh' && CLIP.has(clip)) {
      line('boss', text); speechSynthesis?.cancel()
      if (await playClip(clip)) return
      if (!on) return
      return speak(text)
    }
    if (LANG === 'zh' || LANG === 'en') {
      await segReady; const ids = tile(text)
      if (ids) { line('boss', text); speechSynthesis?.cancel(); if (await playSegs(ids)) return; if (!on) return; return speak(text) }
    }
    line('boss', text); return speak(text)
  }
  function speak(text) {
    return new Promise((res) => {
      if (!window.speechSynthesis) return res()
      speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text); u.lang = VLANG; const v = pickVoice(); if (v) u.voice = v
      u.rate = LANG === 'en' ? 1.02 : 1.08; u.pitch = 1.15   // 年輕女生：音調稍高、語速稍快
      let done = false; const fin = () => { if (!done) { done = true; res() } }
      u.onend = fin; u.onerror = fin; setTimeout(fin, 3000 + text.length * 260)
      speechSynthesis.speak(u)
    })
  }

  // ---------- 回答（全部從遊戲資料來）----------
  const nameOf = (b) => birdText(b.def).name
  function facts(b) {
    const p = b.target, d = Math.hypot(p.x - camera.position.x, p.z - camera.position.z)
    const where = birdText(b.def).where, region = L(REGION[regionOf(p.x, p.y, p.z)])
    return { name: nameOf(b), where, region, loc: PLACE_WORD.test(where) ? where : L({ zh: `${region}的${where}`, en: `${where.toLowerCase()} in ${region}`, ko: `${region} ${where}`, ja: `${region}の${where}` }), dir: relDir(camera, p.x, p.z), dist: roundDist(d), near: d < 45, rare: isRare(b.def.id), seen: (state.seen ?? []).includes(b.def.id), ...presence.status(b.def.id, getHour()), here: !b.absent, b }
  }
  // 2026-12-18 使用者：「之前都說在哪 20 公尺，還是聽不懂」→ 報鳥的位置不再講方向和公尺，改成在地圖上圈出大概範圍（ask() 裡叫 onSpot → mapview.js mark）。
  //   已經走到附近（45 公尺內）就說「你已經在附近了」。zh、en 這幾句是 Lucy 錄好的，改字要重錄
  const MAP_LINES = { zh: ['我在地圖上幫你圈起來了，打開地圖看看。', '大概的位置我圈在地圖上了，去那附近找找看。'], en: ['I circled the area on your map. Open it and take a look.', 'I marked the rough area on your map. Have a look around there.'],
    ko: ['지도에 동그라미 쳐 뒀어요. 지도를 열어 보세요.', '대략적인 위치를 지도에 표시했어요. 그 근처를 찾아보세요.'], ja: ['地図に丸をつけておいたよ。開いて見てみて。', 'だいたいの場所を地図に丸しておいたから、そのあたりを探してみて。'] }
  const NEAR_LINE = { zh: '你已經在附近了，慢慢找找看。', en: "You're already close. Take your time and look around.", ko: '이미 근처에 있어요. 천천히 찾아보세요.', ja: 'もう近くにいるよ。ゆっくり探してみて。' }
  let mapN = 0
  const mapLine = (f) => f.near ? L(NEAR_LINE) : L(MAP_LINES)[mapN++ % 2]
  // f.loc：地點（棲地說明已經有地名就只講它；沒有就「分區＋棲地」）
  const T = {
    // zh 的句子要跟 Lucy 錄好的段落一字不差（tools/irene-phrases.py），改字要重錄
    here: { zh: (f) => `${f.name}現在在${f.loc}那一帶。${mapLine(f)}${f.rare ? '牠不常出現，動作放輕一點。' : ''}`,
      en: (f) => `Okay, the ${f.name}. It's out right now.${enLook(f)} ${mapLine(f)}${f.rare ? " It's a rare one, so move quietly." : ''}`,
      ko: (f) => `${f.name} 말이죠? 지금 ${f.loc} 근처에 있어요. ${mapLine(f)}${f.rare ? ' 흔하지 않은 새니까 조용히 다가가세요.' : ''}`,
      ja: (f) => `${f.name}ね。今は${f.loc}のあたりにいるよ。${mapLine(f)}${f.rare ? '珍しい鳥だから、静かに近づいてね。' : ''}` },
    later: { zh: (f) => `${f.name}今天有來，不過牠${f.label}才比較活躍，現在不好找。到時候去${f.loc}找找看。${mapLine({})}`,
      en: (f) => `Okay, the ${f.name}. It's around today, but hard to find right now. It's mostly active ${f.labelEn}.${enLook(f)} ${mapLine({})}`,
      ko: (f) => `${f.name}는 오늘 왔어요. 그런데 ${f.labelEn} 시간대에 주로 활동해서 지금은 찾기 어려워요. 그때 ${f.loc} 쪽을 찾아보세요. ${mapLine({})}`,
      ja: (f) => `${f.name}は今日来てるよ。でも${f.labelEn}によく動く鳥だから、今は見つけにくいね。その時間に${f.loc}あたりを探してみて。${mapLine({})}` },
    away: { zh: (f) => `${f.name}喔……今天好像沒人看到牠。${f.rare ? '牠本來就少見，' : ''}改天再來碰碰運氣，平常是在${f.loc}。`,
      en: (f) => `Okay, the ${f.name}. Nobody's seen it today.${f.rare ? " It's rare to begin with." : ''} Try another day.${enLook(f)}`,
      ko: (f) => `${f.name}요… 오늘은 본 사람이 없네요.${f.rare ? ' 원래 보기 힘든 새예요.' : ''} 다른 날 다시 와 보세요. 보통은 ${f.loc}에 있어요.`,
      ja: (f) => `${f.name}か…今日は誰も見てないみたい。${f.rare ? 'もともと珍しい鳥だしね。' : ''}別の日にまた来てみて。いつもは${f.loc}にいるよ。` },
    rec: { zh: (f) => `你還沒拍過這隻吧？${f.name}現在在${f.loc}那一帶。${mapLine(f)}`,
      en: (f) => `How about the ${f.name}?${f.seen ? '' : " You haven't got that one yet."}${enLook(f)} ${mapLine(f)}`,
      ko: (f) => `${f.name}는 아직 못 찍었죠? 지금 ${f.loc}에 있어요. ${mapLine(f)}`,
      ja: (f) => `${f.name}はまだ撮ってないでしょ？今${f.loc}にいるよ。${mapLine(f)}` },
    recRare: { zh: (f) => `今天運氣不錯，這種很少見，值得跑一趟。${f.name}現在在${f.loc}那一帶。${mapLine(f)}`,
      en: (f) => `How about the ${f.name}? You're in luck, that one's rare, and it's out today.${enLook(f)} ${mapLine(f)} It's worth the walk.`,
      ko: (f) => `오늘 운이 좋네요. ${f.name}가 나왔어요. ${f.loc}에 있어요. ${mapLine(f)} 보기 힘든 새라 가 볼 만해요.`,
      ja: (f) => `今日はついてるね、${f.name}が出てるよ。${f.loc}にいるよ。${mapLine(f)}珍しいから行く価値あるよ。` },
    none: { zh: () => '這個時間鳥都休息了，等天亮再出來吧。', en: () => "The birds are all resting at this hour. Come back after sunrise.", ko: () => '이 시간엔 새들이 다 쉬고 있어요. 해 뜨고 다시 오세요.', ja: () => 'この時間は鳥もみんな休んでるよ。夜が明けてからまたおいで。' },
    huh: { zh: () => '嗯……這個我不太確定耶。你可以問我某種鳥在哪、叫我推薦附近好拍的，或問我拍鳥的技巧。', en: () => "Hmm, I'm not sure about that one. You can ask me where a bird is, ask for a recommendation nearby, or ask for photo tips.", ko: () => '음… 그건 잘 모르겠어요. 어떤 새가 어디 있는지, 근처에 찍기 좋은 새, 아니면 사진 팁을 물어보세요.', ja: () => 'うーん、それはちょっとわからないな。鳥の居場所や、近くのおすすめ、撮り方のコツなら聞いてね。' },
    greet: { zh: () => '嗨！我是 Irene，公園旁邊相機行的老闆。想找哪種鳥、或要我推薦附近好拍的，都可以問我。', en: () => "Hi! I'm Irene, I run the camera shop by the park. Ask me where any bird is, or I can suggest something nearby.", ko: () => '안녕하세요! 공원 옆 카메라 가게 주인 아이린이에요. 어떤 새가 어디 있는지, 근처 추천도 물어보세요.', ja: () => 'こんにちは！公園の横のカメラ屋のアイリーンだよ。鳥の居場所やおすすめ、何でも聞いてね。' },
    time: { zh: (h, m, night) => `現在大概 ${h} 點${m ? '半' : ''}。${night ? '晚上大部分的鳥都在睡，貓頭鷹這類夜行性的才出來。' : '鳥這時候都在活動，好拍。'}`, en: (h, m, night) => `${clockEn(h, m)} ${night ? "Most birds are asleep, only owls and other night birds are out." : "Birds are active now, good time to shoot."}`, ko: (h, m, night) => `지금 ${h}시 ${m}분쯤이에요. ${night ? '밤엔 대부분 자고, 올빼미 같은 야행성 새만 나와요.' : '지금은 새들이 활동하는 시간이라 찍기 좋아요.'}`, ja: (h, m, night) => `今は${h}時${m}分くらい。${night ? '夜はほとんどの鳥が寝てて、フクロウみたいな夜の鳥だけ。' : '今は鳥が動く時間だから撮りやすいよ。'}` },
    shop: { zh: (f) => `相機行在公園最西邊，從你那邊看在${f.dir}，大概 ${f.dist} 公尺。往那個方向走就會看到。`, en: (f) => `The camera shop is at the far west of the park.${enWay(f)} Just head that way and you'll see it.`, ko: (f) => `카메라 가게는 공원 맨 서쪽이에요. ${f.dir}, 약 ${f.dist}미터예요.`, ja: (f) => `カメラ屋は公園のいちばん西。${f.dir}、だいたい${f.dist}メートルだよ。` },
    money: { zh: () => '拍到好照片拿來店裡賣給我就有錢。鳥拍得大、清楚、沒被擋住、正在做事，像吃東西、飛起來，價錢就高；稀有的鳥更值錢。賣的錢可以換更長的鏡頭。', en: () => "Bring good shots to the shop and I'll buy them. Big, sharp, unblocked, and doing something (eating, taking off) pays more, and rare birds pay the most. Spend it on longer lenses.", ko: () => '좋은 사진을 가게에 팔면 돼요. 크고 선명하고 가려지지 않고, 먹거나 나는 순간이면 더 비싸요. 희귀한 새는 더 비싸요.', ja: () => 'いい写真を店に持ってきたら買い取るよ。大きく、くっきり、隠れてなくて、食べたり飛んだりしてる瞬間は高いし、珍しい鳥はもっと高い。' },
    focus: { zh: () => '鳥放在畫面中間、對焦對到牠的眼睛再按快門。鳥在動的話快門要快，不然會糊；太暗就調高 ISO，但顆粒會變粗。', en: () => "Put the bird in the middle and focus on its eye before you shoot. If it's moving use a fast shutter or it'll blur; if it's dark, raise ISO, but it gets grainy.", ko: () => '새를 화면 가운데 두고 눈에 초점을 맞춘 뒤 찍어요. 움직이면 셔터를 빠르게, 어두우면 ISO를 올리세요.', ja: () => '鳥を真ん中に入れて、目にピントを合わせてから撮ってね。動いてたらシャッターを速く、暗ければISOを上げて。' },
    // 天氣：照 world.weather.name（sunny 大太陽／clear 晴／cloudy 多雲／rain 雨／storm 雷雨）；zh 跟 Lucy 錄音一字不差
    weather: {
      zh: (w) => ({ sunny: '現在大太陽，光線很好，快門可以開快一點，拍飛起來的鳥最適合。', clear: '現在天氣晴朗，很適合出來拍鳥。', cloudy: '現在多雲，光線比較柔和，拍出來的顏色反而很好看。', rain: '現在在下雨，很多鳥會躲起來，可以去濕地找找水鳥，記得顧好相機。', storm: '外面在打雷下大雨，鳥都躲起來了，先找個地方躲雨，等雨停再出去吧。' })[w] ?? '現在天氣晴朗，很適合出來拍鳥。',
      en: (w) => ({ sunny: "Bright sun right now. Great light, use a fast shutter. Perfect for birds in flight.", clear: "It's clear out, great for birding.", cloudy: "It's cloudy. Softer light, colors actually look nice.", rain: "It's raining. Lots of birds hide, so try the wetlands for waterbirds, and keep your camera dry.", storm: "There's a thunderstorm. Birds are all hiding. Find shelter and head out once it stops." })[w] ?? "It's clear out, great for birding.",
      ko: (w) => ({ sunny: '지금 햇빛이 쨍해요. 빛이 좋아서 나는 새 찍기 딱 좋아요.', clear: '지금 맑아요. 새 찍기 좋은 날씨예요.', cloudy: '지금 흐려요. 빛이 부드러워서 색이 오히려 예쁘게 나와요.', rain: '지금 비가 와요. 새들이 많이 숨으니까 습지에서 물새를 찾아보세요.', storm: '천둥 치고 비가 많이 와요. 비 그칠 때까지 피해 있다가 나가세요.' })[w] ?? '지금 맑아요.',
      ja: (w) => ({ sunny: '今は日差しが強いよ。光がいいから、飛んでる鳥を撮るのにぴったり。', clear: '今は晴れてて、鳥撮りにいい天気だよ。', cloudy: '今は曇り。光がやわらかくて、色がきれいに出るよ。', rain: '今は雨。鳥はよく隠れるから、湿地で水鳥を探してみて。カメラは濡らさないでね。', storm: '雷雨だよ。鳥はみんな隠れてるから、雨宿りして止んでから出かけよう。' })[w] ?? '今は晴れてるよ。' },
    hello: { zh: () => '喂，我是 Irene。怎麼了，找不到鳥嗎？', en: () => "Hey, Irene here. What's up, can't find a bird?", ko: () => '여보세요, 아이린이에요. 새를 못 찾겠어요?', ja: () => 'もしもし、アイリーンだよ。どうした、鳥が見つからない？' },
    bye: { zh: () => '好，拍到好照片記得拿來給我看。', en: () => 'Alright. Bring me the good shots.', ko: () => '네, 좋은 사진 찍으면 가져와요.', ja: () => 'はいよ。いい写真が撮れたら持ってきてね。' },
  }
  const SHOP = { x: -80, z: 0 }   // 相機行（store.js，公園最西邊）
  const LBL_EN = { '白天': 'during the day', '清晨到白天': 'from early morning through the day', '清晨': 'in the early morning', '晨昏': 'at dawn and dusk', '夜間': 'at night', '黃昏到夜間': 'from dusk into the night', '偶爾過境（上午）': 'in the morning, when it passes through', '偶爾過境（白天）': 'during the day, when it passes through' }
  let lastBird = null, lastQ = null
  // 2026-11-29 使用者：「他沒有記憶。假如我說 那草鴞呢」→ 記住上一題問什麼、問哪隻：
  //   「那草鴞呢」「草鴞咧」「what about X」只換鳥、照上一題再問一次；「牠吃什麼」「那隻在哪」的代名詞換成上一隻鳥
  const FOLLOW_PART = /^(那|那麼|那如果是|還有|然後|換|換成|那換|and|whatabout|howabout|그럼|그러면|じゃあ|では)|(呢|咧|勒|啊|嗎|好了|的話|\?|？|は\?|は？|は|는요?|은요?)$/gi
  const IT_DUMMY = /what (day|time|date|year|month|season) is it|what('s|’s| is) it like|is it (going to|gonna|a good|ok|okay|true|possible|safe|worth)|it('s|’s| is| was| will be) (rain|snow|sunn|cold|hot|warm|dark|late|early|foggy|windy|too|so|a |not )|how('s|’s| is) it going|does it (rain|snow)|will it (rain|snow|clear|be )|is it (rain|snow|sunny|cold|hot|warm|dark|foggy|windy)/i
  const PRONOUN = /(牠|它|他|她|這隻|那隻|這種|那種|這個鳥|那個鳥|\bit\b|\bthat one\b|\bthat bird\b|걔|그 새|その鳥|あの鳥)/i
  // 圖鑑編號換成鳥名：「No. 13 duck」＝「<鳥名>在哪」、「13 號吃什麼」＝「<鳥名>吃什麼」；園區沒有這個編號回 null（照原句走）
  function byNumber(text) {
    const g = guideNo(text); if (!g) return null
    const id = GUIDE_NO.get(g.n), b = id && world.birds.find((x) => x.def?.id === id); if (!b) return null
    const nm = birdText(b.def).name, left = CATS.reduce((s, [q]) => s.replace(new RegExp(q.source, 'gi'), ' '), g.rest.replace('{}', ' ')).replace(POLITE, ' ')
    const ask = FACTY.test(left) || INTRO_ASK.test(g.rest) || TOPICS.some(([q]) => q.test(left))
    return ask && !(ASK_WHERE.test(left) || /\b(what|which|who)('s| is)?\b\s*$/i.test(left.trim())) ? g.rest.replace('{}', nm).replace(/\s+/g, EN ? ' ' : '') : EN ? `where is the ${nm}` : `${nm}在哪`
  }
  function answer(text) {
    const a = answerHeard(text); if (a.kind !== 'huh' || !EN || OFF_SCOPE.test(text)) return a
    if (/\b(birds|a bird|ice cream)\b|tell me (a|your) secret/i.test(text)) return a   // 12-16 UE 版測到：where are all the birds、tell me a secret 這種正常句子不能換字
    for (const [re, w] of HEARD) {
      const t = text.replace(re, w); if (t === text) continue
      const b = answerHeard(t); if (b.kind === 'fact' && (!/\b(what|how|why|about)\b/i.test(text) || /photo|picture|camera|shoot/i.test(text))) continue
      if (['here', 'later', 'away', 'fact'].includes(b.kind)) return { ...b, heard: w }
    }
    return a
  }
  function answerHeard(text) {
    text = byNumber(text) ?? text
    const birds = world.birds.filter((b) => b.def?.id)
    const b = findBird(text, birds)
    if (b && lastQ && lastQ.bird && b.def.id !== lastQ.bird.def.id) {
      const nm = birdText(b.def).name, rest = norm(text).replace(norm(nm), '').replace(FOLLOW_PART, '').replace(FOLLOW_PART, '').replace(/^the$/i, '')   // 英文「what about the X」：剩下的 the 不算別的字（2026-12-16 之前會被當成知識題）
      if (!rest.length) {   // 只有「那＋鳥名＋呢」：照上一題換鳥
        const q2 = lastQ.kind === 'fact' ? lastQ.text.split(birdText(lastQ.bird.def).name).join(nm) : nm + '在哪'
        if (q2.includes(nm)) return answer1(q2)
      }
    }
    // 「牠／it」＝剛剛那隻鳥。2026-12-15 防呆：英文的 it 到處都是（what day is it today、is it going to rain 都被換成鳥名、變成介紹那隻鳥）
    //   → 原句規則本來就有答案（幾點、天氣…）、明顯跟鳥無關、或 it 只是虛主詞的，不換
    if (!b && lastBird && PRONOUN.test(text) && !OFF_SCOPE.test(text) && !IT_DUMMY.test(text) && !(EN && WEATHERISH.test(text)) && answer0(text).kind === 'huh') return answer1(text.replace(PRONOUN, birdText(lastBird.def).name))
    return answer1(text)
  }
  function answer1(text) {
    const a = answer0(text)
    if (a.f?.b) lastBird = a.f.b
    if (lastBird && (a.kind === 'fact' || a.kind === 'here' || a.kind === 'later' || a.kind === 'away' || a.kind === 'rec')) lastQ = { kind: a.kind === 'fact' ? 'fact' : 'where', text, bird: lastBird }
    return a
  }
  function answer0(text) {
    const birds = world.birds.filter((b) => b.def?.id)
    const b = findBird(text, birds)
    // 類別（貓頭鷹、老鷹、鴿子…）：挑那一類今天有出來、離玩家最近的那隻
    const cat = !b?._exact && CATS.find(([q]) => q.test(text))
    const bare = cat && !norm(text.replace(cat[0], '').replace(/^s\b/, '').replace(POLITE, '')).replace(/^s$/, '')   // 只講了鳥的類別
    if (cat && (bare || ((ASK_WHERE.test(text) || SEEK.test(text)) && !(FACTY.test(text) && !ASK_WHERE.test(text))))) {
      const word = (cat[0].exec(text)?.[0] ?? '').toLowerCase(), all = birds.filter((x) => cat[1].test(x.def.zhName ?? x.def.name)), same = all.filter((x) => word && nameOf(x).toLowerCase().includes(word))
      const pool = same.length ? same : all, here = pool.filter((x) => !x.absent).sort((p, q) => p.target.distanceTo(camera.position) - q.target.distanceTo(camera.position))
      const pick = here[0] ?? pool[0]
      if (pick) { lastBird = pick; const f = facts(pick); f.labelEn = LBL_EN[f.label] ?? f.label; return { kind: f.here ? 'here' : f.today ? 'later' : 'away', f, text: L(f.here ? T.here : f.today ? T.later : T.away)(f) } }
    }
    if (!b) {
      if (GREET.test(norm(text)) || GREET.test(text)) return { kind: 'greet', clip: 'greet', text: L(T.greet)() }
      // 2026-12-01 使用者：問「你在哪裡」沒有錄好的回答（掉到 AI、系統聲音）→ 回答在相機行顧店＋店的方向距離（Lucy 錄好）
      if (ASK_ME.test(text)) { const d = Math.hypot(SHOP.x - camera.position.x, SHOP.z - camera.position.z); const f = { dir: relDir(camera, SHOP.x, SHOP.z), dist: roundDist(d) }; return { kind: 'shop', text: d < 15 ? L({ zh: '我就在店裡呀，你就在店門口附近，進來找我吧！', en: "I'm in the shop. You're right outside, come on in!", ko: '저 가게 안에 있어요. 바로 앞이니까 들어오세요!', ja: '店の中にいるよ。すぐそばだから入ってきて！' }) : L({ zh: (x) => '我在相機行顧店喔！' + T.shop.zh(x), en: (x) => "I'm minding the camera shop! " + T.shop.en(x), ko: (x) => '카메라 가게 보고 있어요! ' + T.shop.ko(x), ja: (x) => 'カメラ屋で店番してるよ！' + T.shop.ja(x) })(f) } }
      if (ASK_SHOP.test(text)) { const d = Math.hypot(SHOP.x - camera.position.x, SHOP.z - camera.position.z); const f = { dir: relDir(camera, SHOP.x, SHOP.z), dist: roundDist(d) }; return { kind: 'shop', text: d < 15 ? L({ zh: '你就在店門口附近呀，相機行就在這。', en: "You're right by the shop.", ko: '가게 바로 앞이에요.', ja: 'もう店のすぐそばだよ。' }) : L(T.shop)(f) } }
      if (ASK_TIME.test(text)) { const hh = getHour(), hr = Math.round(hh * 2) / 2, h = Math.floor(hr) % 24, m = (hr % 1) ? 30 : 0; /* 只講整點／半點（Lucy 錄好的） */ return { kind: 'time', text: L(T.time)(h, m, hh < 5.5 || hh > 19) } }
      if (ASK_WEATHER.test(text)) return { kind: 'weather', text: L(T.weather)(world.weather?.name ?? 'clear') }
      if (ASK_MONEY.test(text)) return { kind: 'money', clip: 'money', text: L(T.money)() }
      if (ASK_FOCUS.test(text)) return { kind: 'focus', clip: 'focus', text: L(T.focus)() }
    }
    if (!b?._exact) { const gq = GENERAL.find((x) => x.q.test(text)); if (gq) return { kind: 'general', clip: gq.key, text: L(gq.a) } }   // 「貓頭鷹為什麼晚上看得到」問的是貓頭鷹這一類，不是某一種
    if (b && !ASK_WHERE.test(text) && norm(text).length > norm(birdText(b.def).name).length + 1) {   // 問的不是「在哪」、也不只講鳥名 → 知識題
      const k = birdFact(b, text)
      if (k) { lastBird = b; return { kind: 'fact', text: L(T_FACT)(nameOf(b), k.text, k.topic) } }
    }
    if (!b && lastBird && /^(要|好|好啊|好喔|好的|嗯|對|要啊|在哪|在哪裡|告訴我|yes|yeah|sure|ok|okay|please|where|네|좋아요?|응|うん|はい|どこ|教えて)$/i.test(norm(text))) return answer0(birdText(lastBird.def).name + '在哪')   // 「要」：接著問剛剛那隻在哪
    if (b) {
      lastBird = b; const f = facts(b); f.labelEn = LBL_EN[f.label] ?? f.label
      return { kind: f.here ? 'here' : f.today ? 'later' : 'away', f, text: L(f.here ? T.here : f.today ? T.later : T.away)(f) }
    }
    { const gq = GENERAL.find((x) => x.q.test(text)); if (gq) return { kind: 'general', clip: gq.key, text: L(gq.a) } }
    if (WANT_RARE.test(text) || WANT_ANY.test(text)) {
      const here = birds.filter((x) => !x.absent).map((x) => ({ x, d: x.target.distanceTo(camera.position) })).sort((a, c) => a.d - c.d)
      if (!here.length) return { kind: 'none', clip: 'none', text: L(T.none)() }
      const seen = new Set(state.seen ?? [])
      const rare = here.find((h) => isRare(h.x.def.id) && !seen.has(h.x.def.id)) ?? here.find((h) => isRare(h.x.def.id))
      const special = (h) => isRare(h.x.def.id) || STAR.has(h.x.def.id)
      const sp = here.find((h) => special(h) && !seen.has(h.x.def.id)) ?? here.find(special)
      // 2026-12-18 使用者：「根據玩家沒拍過、好找的先，再慢慢推進稀有的」→ 沒拍過的照「距離＋稀有度每高一級當成多走 120 m」排，最小的先推薦
      const tier = (h) => ({ 很常見: 0, 普通: 1, 不常見: 2, 稀有: 3, 非常稀有: 4 })[RARE(h.x.def.id)] ?? 1
      const easy = here.filter((h) => !seen.has(h.x.def.id)).sort((p, q) => (p.d + 120 * tier(p)) - (q.d + 120 * tier(q)))[0]
      const pick = WANT_RARE.test(text) ? (/稀有|罕見|珍貴|rare|희귀|珍しい|レア/i.test(text) ? rare ?? sp : sp) : easy ?? rare ?? here[0]
      if (pick) { const f = facts(pick.x); return { kind: 'rec', f, text: L(isRare(pick.x.def.id) ? T.recRare : T.rec)(f) } }
    }
    if (BYE.test(text)) return { kind: 'bye', clip: 'bye', text: L(T.bye)() }
    return { kind: 'huh', clip: 'huh', text: L(T.huh)() }
  }
  // AI 老闆（有載入才用）：只換說法。講出來少了鳥名、地名或距離就不用
  async function polish(a) {
    return a.text   // 2026-11-29 使用者：「跟我說在哪裡 都用預設 不然那個 LLM 很笨」→ 報位置一律照寫好的句子，不給 AI 改
    if (llm.status !== 'ready' || !a.f) return a.text
    if (LANG === 'zh' || LANG === 'en') { await segReady; if (tile(a.text)) return a.text }   // 有 Lucy 錄好的就照原句念，不讓 AI 改字
    const lang = { zh: '繁體中文', en: 'English', ko: '한국어', ja: '日本語' }[LANG]
    const msg = `你是 Irene，鳥類公園旁邊相機行的老闆，個性親切、愛拍鳥，現在在電話裡回答客人。用${lang}、像講電話一樣，把下面這段話換個自然的說法，兩句以內。不准加新的地點、鳥、時間或數字，鳥名、地名、方向、距離都要照抄：\n${a.text}`
    try {
      const out = (await Promise.race([rawGen([{ role: 'user', content: msg }], { max_tokens: 90, temperature: 0.5 }), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 6000))])).trim().replace(/^["「]|["」]$/g, '')
      const must = [a.f.name, a.f.loc.slice(0, LANG === 'en' ? 8 : 3)]; if (a.f.here || a.kind === 'rec') must.push(String(a.f.dist))
      if (out && out.length < a.text.length * 2 && must.every((m) => out.includes(m))) return out
    } catch {}
    return a.text
  }

  // 2026-12-16 規則聽不懂時，先請線上的 Gemma 想「客人是不是在講園裡某一隻鳥」：聽錯的字（mandarin dock、king fisher）、用長相形容的（粉紅色那隻、腳很長的）、口語的說法。
  // 它只能回「編號＋要問什麼」，鳥在哪、吃什麼照樣由遊戲資料回答，所以不會亂講
  let NAMES = null
  async function understand(text) {
    if (!LINES_LANG || llm.status !== 'ready' || performance.now() < aiOffUntil || OFF_SCOPE.test(text) || RUDE.test(text) || norm(text).length < 3) return null
    NAMES ??= [...new Map(world.birds.filter((b) => b.def?.id).map((b) => [b.def.id, b])).values()]
    const list = NAMES.map((b, i) => `${i + 1}.${nameOf(b)}`).join(EN ? '; ' : '；')
    const msg = EN ? `A customer phones a birding park. The words come from speech recognition of a non-native English speaker, so a bird name may have turned into another word that sounds similar.\nBirds in the park: ${list}\n\nCustomer: "${text.slice(0, 160)}"\n\nIs the customer talking about one particular bird from the list, by a misheard or partial name, or by describing how it looks? If yes, reply with its number, then W if they want to find or see it, or F if they ask a fact about it. Example: 7W\nIf they ask about birds in general, or about anything else, reply 0. Output nothing else.`
      : `客人打電話到賞鳥公園。這句話是語音辨識來的，可能有聽錯的同音字。\n園裡的鳥：${list}\n\n客人說：「${text.slice(0, 80)}」\n\n客人是不是在講清單裡的某一隻鳥（名字聽錯、只講一部分、或用長相形容）？是的話回它的編號，後面接 W（想找牠、想看牠）或 F（問牠的知識）。例如：7W\n如果是問一般的鳥類問題、或別的事，回 0。只輸出這個，不要別的字。`
    const raw = await Promise.race([rawGen([{ role: 'user', content: msg }], { max_tokens: 6, temperature: 0 }), new Promise((r) => setTimeout(() => r(''), 5000))]).catch(() => '')
    const m = /(\d{1,3})\s*([WF])?/i.exec(String(raw)), b = m && NAMES[+m[1] - 1]; if (!b) return null
    const nm = nameOf(b), q = /f/i.test(m[2] ?? '') ? (EN ? `${nm}: ${text}` : `${nm}，${text}`) : EN ? `where is the ${nm}` : `${nm}在哪`
    const a = answer1(q); return a.kind === 'huh' ? null : { a, q }
  }

  // 規則聽不懂的（閒聊、遊戲以外的問題）：有載入本地 AI（WebLLM Gemma 2 2B）就讓它用 Irene 的口氣回一兩句；
  // 給它附近有出現的鳥和時間當參考，回答裡提到清單外的鳥名、或太長就丟掉，改講「不太確定」
  async function chat(text) {
    if (llm.status !== 'ready') return null
    const lang = { zh: '繁體中文', en: 'English', ko: '한국어', ja: '日本語' }[LANG]
    const near = world.birds.filter((b) => b.def?.id && !b.absent).map((b) => ({ n: nameOf(b), d: b.target.distanceTo(camera.position) })).sort((p, q) => p.d - q.d).slice(0, 6).map((x) => x.n)
    const sys = `你是 Irene，賞鳥公園旁邊相機行的年輕女老闆，個性親切，正在跟客人講電話。用${lang}回答，口語、一到兩句、40 字以內。你不知道的事就說不確定，不要編造地點、價格或遊戲功能。現在約 ${Math.floor(getHour())} 點；客人附近有：${near.join('、') || '沒有鳥'}。`
    try {
      const raw = (await Promise.race([rawGen([{ role: 'user', content: sys + '\n客人說：' + text + '\nIrene：' }], { max_tokens: 80, temperature: 0.6 }), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 6000))])).trim().replace(/^["「]|["」]$/g, '')
      const out = LANG === 'zh' ? toTrad(raw) : raw
      if (!out || out.length > 90) return null
      const all = world.birds.filter((b) => b.def?.id).map(nameOf)
      if (all.some((n) => out.includes(n) && !near.includes(n))) return null   // 講到不在附近的鳥（可能亂講位置）
      return out
    } catch { return null }
  }

  // ---------- 聽 ----------
  // 2026-11-28 使用者「不能給網站權限麥克風」：遊戲中滑鼠被鎖住，Chrome 的「允許」按不到、按 Esc 就算拒絕（拒絕幾次會自動封鎖）。
  // 改成按 P 當下（還算使用者手勢）就先放開滑鼠、主動問麥克風；被擋就直接寫出怎麼解除，先用打字
  let micOK = false, micAsk = false
  const isSafari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent)
  function typeMode(msg) { if (msg) status(msg); input.hidden = false; if (!TOUCH_UI) player?.controls.unlock(); input.value = ''; input.focus() }   // 觸控版沒有滑鼠要放開：不 unlock，右上角就不會多一顆關閉鈕
  function micHelp(kind) {
    typeMode(kind === 'system' ? tr('電腦沒讓瀏覽器用麥克風：系統設定 → 隱私權與安全性 → 麥克風，打開這個瀏覽器。現在先打字')
      : kind === 'service' ? (TOUCH_UI ? tr('要先打開聽寫：設定 → 一般 → 鍵盤 → 啟用聽寫，再重新整理。現在先打字') : tr('Safari 要先打開聽寫：系統設定 → 鍵盤 → 聽寫。現在先打字'))
      : kind === 'browser' ? tr('這個瀏覽器不能用說的，請改用 Safari。現在先打字')
      : kind === 'nomic' ? tr('找不到麥克風，先打字')
      : kind === 'net' ? tr('語音辨識連不上網路，先打字')
      : TOUCH_UI && isSafari ? tr('麥克風沒開：點網址列旁的選單 → 網站設定 → 麥克風 → 允許，再重新整理。現在先打字')
      : tr('麥克風被封鎖了：點網址列左邊的圖示 → 麥克風 → 允許，再重新整理。現在先打字'))
  }
  async function ensureMic() {
    if (micOK) return true
    try { const p = await navigator.permissions?.query({ name: 'microphone' }); if (p?.state === 'granted') return (micOK = true); if (p?.state === 'denied') { micHelp('denied'); return false } } catch {}
    if (!navigator.mediaDevices?.getUserMedia) return (micOK = true)   // 舊瀏覽器：交給語音辨識自己問
    micAsk = true; if (!TOUCH_UI) player?.controls.unlock(); status(tr('請按瀏覽器上方的「允許」使用麥克風'))
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); return (micOK = true) }
    catch (e) { micHelp(e?.name === 'NotFoundError' ? 'nomic' : /system/i.test(e?.message ?? '') ? 'system' : 'denied'); return false }
    finally { micAsk = false }
  }
  async function listen() {
    if (!on || listening || busy) return
    if (!SR) { typeMode(tr('打字問 Irene')); return }
    if (!micOK && !(await ensureMic())) return
    if (!on || listening || busy) return
    rec = new SR(); rec.lang = VLANG; rec.interimResults = true; rec.maxAlternatives = 5   // 2026-11-29 多拿幾個候選：第一個聽不懂就試下一個
    // 2026-12-16 使用者「iPad 有聲音了，但我說話他收不到」：iPad Safari 常常只給「還沒確定」的字，不會說「聽完了」（onend／isFinal 不來），以前等 onend 才問 → 一直卡在「請說…」。
    // 現在自己判斷：講話停 1.6 秒（確定的字 0.5 秒）就送出；9 秒都沒有半個字就停下來、請玩家再按一次「說話」
    const me = rec; let heard = '', alts = [], interim = null, over = false, quiet = 0, err = ''
    const finish = () => {
      if (over) return
      over = true; clearTimeout(quiet); if (rec === me) { listening = false; rec = null; endListen = null }
      try { me.abort() } catch {}
      interim?.remove()
      if (!on || busy) return
      if (heard.trim()) ask(heard.trim(), alts)
      else if (!err && input.hidden) status(tr('沒聽到聲音，按「說話」再說一次'))
    }
    const wait = (ms) => { clearTimeout(quiet); quiet = setTimeout(finish, ms) }
    endListen = finish
    me.onspeechstart = () => { if (!over && !heard) status('🎤 ' + tr('聽到了，繼續說…')) }
    me.onresult = (e) => { if (over) return
      let s = ''; for (const r of e.results) s += r[0].transcript; heard = s
      const last = e.results[e.results.length - 1]; if (last?.isFinal && e.results.length === 1) alts = [...last].map((x) => x.transcript.trim()).filter(Boolean)
      if (!interim) { interim = document.createElement('div'); interim.className = 'ph-me ph-interim'; log.appendChild(interim) } interim.textContent = s
      wait(last?.isFinal ? 500 : 1600) }
    me.onerror = (e) => { if (over) return
      const k = { 'not-allowed': 'denied', 'service-not-allowed': isSafari ? 'service' : TOUCH_UI ? 'browser' : 'denied', 'audio-capture': 'nomic', network: 'net' }[e.error]; if (k) { err = k; micOK = false; micHelp(k) } }
    me.onend = finish
    try { me.start(); listening = true; status('🎤 ' + tr('請說…')); wait(9000) } catch { over = true; listening = false; endListen = null; status(tr('沒聽到聲音，按「說話」再說一次')) }
  }
  let endListen = null
  // 2026-11-29 使用者：問「鴿子在哪」說收訊不好 → 語音辨識常把字聽成同音字（「歌子在哪」「哥子在哪」）。
  // 聽不懂時：先試語音辨識的其他候選；再把問題轉成拼音（不分聲調），找鳥名／類別詞的拼音整段出現就換回正確的字（pinyin-pro，要用才從 CDN 載）
  let PY = null
  const pyLib = () => PY ?? (PY = import('https://cdn.jsdelivr.net/npm/pinyin-pro@3.26.0/dist/index.mjs').then((m) => m.pinyin).catch(() => null))
  const PY_WORDS = ['鴿子', '斑鳩', '老鷹', '貓頭鷹', '鴨子', '水鳥', '猛禽', '鷺鷥', '白鷺', '鶴']
  async function homophone(text) {
    if (LANG !== 'zh' || !/[\u4e00-\u9fff]/.test(text)) return null
    const pinyin = await pyLib(); if (!pinyin) return null
    const py = (s) => pinyin(s, { toneType: 'none', type: 'array', v: true }).map((x) => x.replace(/ü/g, 'v'))
    const q = py(text); if (q.length !== text.length) return null
    const words = [...new Set([...world.birds.filter((b) => b.def?.id).flatMap((b) => [birdText(b.def).name, b.def.nick].filter(Boolean)), ...PY_WORDS])].sort((x, y) => y.length - x.length)
    for (const w of words) {
      if (w.length < 2 || text.includes(w)) continue
      const p = py(w); if (p.length !== w.length) continue
      for (let i = 0; i + p.length <= q.length; i++) if (p.every((s, k) => s === q[i + k])) return text.slice(0, i) + w + text.slice(i + p.length)
    }
    return null
  }
  async function ask(text, alts = []) {
    if (!on) return
    if (offer) { const t = text.trim(); if (t.length <= (LANG === 'en' ? 24 : 6)) { if (NAV_NO.test(t)) return navNo(text); if (NAV_YES.test(t)) return navYes(text) } setOffer(null) }   // 用講的／打字回答「要不要導航」；問別的就當作不用
    busy = true; line('me', text); status(tr('老闆在想…'))
    let a = answer(text)
    if (a.kind === 'huh') for (const t of alts) { if (t === text) continue; const b = answer(t); if (b.kind !== 'huh') { a = b; text = t; break } }
    // 聽不懂、或答的鳥名不在問題裡（「黑面皮鷺」被當成黑冠麻鷺、「脆鳥在哪」被當成推薦）→ 試同音字；換字後問題裡有完整鳥名才採用
    if (a.kind === 'huh' || (a.f && !text.includes(a.f.name))) {
      const t = await homophone(text)
      if (t) { const b = answer(t); if (b.kind !== 'huh' && (a.kind === 'huh' || (b.f && t.includes(b.f.name)) || PY_WORDS.some((w) => t.includes(w) && !text.includes(w)))) { a = b; text = t } }
    }
    {   // 等線上的 Gemma 超過 1.4 秒：先講一句錄好的「嗯……我想一下。」，不要讓電話整個沒聲音
      // 聽不懂的：同時問「是不是在講哪隻鳥」和「有沒有合適的台詞」，有對到鳥就用鳥的
      const vague = a.kind === 'huh' || (a.kind === 'fact' && !EN && /色|大鳥|小鳥/.test(text) && !world.birds.some((b) => b.def?.id && text.includes(nameOf(b))))   // 「那隻藍色的大鳥」：不是在講鳥名，是在形容
      const lp = (vague ? Promise.all([understand(text).catch(() => null), lineFor(text, a).catch(() => null)]).then(([u, l]) => u?.a ?? l) : lineFor(text, a).catch(() => null)); let ln = await Promise.race([lp, new Promise((r) => setTimeout(() => r('slow'), 1400))])
      if (ln === 'slow') { const f = lineText('re_think'); if (on && f && SEG && tile(f)) await say(f); ln = await lp }
      if (ln) a = ln
    }
    const out = a.kind === 'huh' && !LINES_LANG ? (await chat(text)) ?? a.text : await polish(a)   // 中文：不再讓 AI 自己寫句子（對不上 Lucy 的錄音、只能用系統聲音念）
    if (out !== a.text) a.clip = null
    status('')
    // 2026-11-29 使用者「讓玩家感覺像真人說」：查東西前先說一句口頭語、報完位置偶爾補一句（都是 Lucy 錄好的；沒錄到就不講）
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]
    const voiced = (t) => (LANG === 'zh' || LANG === 'en') && SEG && tile(t)
    await segReady
    const FL = LANG === 'en' ? [FILL_EN_LOOK, FILL_EN_FACT, FILL_EN_END] : [['嗯，我看一下喔。', '等我一下喔，我查查看。', '好，我幫你看看。'], ['喔，這個我知道！', '我想想喔……'], ['還有什麼想問的嗎？', '還需要什麼再跟我說喔。', '去拍拍看吧，加油！']]
    if (['here', 'later', 'away', 'rec', 'shop'].includes(a.kind) && Math.random() < 0.6) { const f = pick(FL[0]); if (voiced(f)) await say(f) }
    if (a.kind === 'fact' && Math.random() < 0.5) { const f = pick(FL[1]); if (voiced(f)) await say(f) }
    if (!on) return
    const navTo = !(a.f?.b && ['here', 'later', 'rec'].includes(a.kind)) ? null : onSpot?.({ id: a.f.b.def.id, name: a.f.name, bird: a.f.b, rare: a.f.rare, when: a.kind === 'later' ? (LANG === 'zh' ? a.f.label : LANG === 'en' ? a.f.labelEn : tr('晚點')) : '' })   // 講的同時在地圖上圈起來
    await say(out, out === a.text ? a.clip : null)
    // 已經在圈裡／圈旁邊（Irene 會說「你已經在附近了」）就不問
    if (on && navTo && nav && !(nav.active && nav.dest?.id === navTo.id) && Math.hypot(navTo.x - camera.position.x, navTo.z - camera.position.z) > navTo.r + 20) { line('boss', tr('需要幫你導航嗎？')); setOffer(navTo); if (LANG === 'zh' || LANG === 'en') { stopVoice(); speechSynthesis?.cancel(); await playUrl(`audio/irene/nav/${LANG}_ask.mp3?v=1`, voiceGen) } }   // 報完位置先問，玩家說要才開始導航（Lucy 錄的 ask；這句在通話裡播，不走導航語音的排隊）
    else if (on && ['here', 'rec', 'shop'].includes(a.kind) && out === a.text && Math.random() < 0.35) { const f = pick(FL[2]); if (voiced(f)) await say(f) }
    busy = false; idle = 0
    if (a.kind === 'bye') return hang(0.4)
    status('')
  }
  input.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (offer && !input.value.trim() && e.key === 'Enter') { e.preventDefault(); return navYes() }   // Irene 在等「要不要導航」：輸入框空的直接按 Enter＝要
    if (e.key === 'Enter' && input.value.trim()) { const v = input.value.trim(); input.value = ''; input.hidden = true; ask(v) }
    if (e.key === 'Escape') { input.hidden = true; status('') }
  })

  // ---------- 撥號、掛斷 ----------
  async function call() {
    if (on) return
    home = false; el.classList.remove('ph-homeon'); navCall = false; mini = false; el.classList.remove('ph-mini'); setOffer(null)
    on = true; ending = false; clearTimeout(outT); el.classList.remove('ph-out'); if (use3d) { el.style.transform = 'translate(-4000px, 0)'; lastT = '' } el.hidden = false; lift(); log.textContent = ''; t0 = performance.now(); idle = 0; help.textContent = ''; update(0)
    busy = true; connected = false; told = []; loadLines()
    const mic = SR ? ensureMic() : null   // 趁按 P 的當下先問麥克風（響鈴時同時等玩家按允許）
    await ring(2); if (!on || ending) return
    const okMic = await mic; if (!on || ending) return
    connected = true; t0 = performance.now()
    if (okMic !== false) status('')
    await say(L(T.hello)(), 'hello'); busy = false; if (!on) return
    help.textContent = helpText(); if (okMic !== false) listen()
    window.gtag?.('event', 'phone_call', { sr: !!SR, ai: llm.status === 'ready' })
  }
  function hang(delay = 0) {
    setTimeout(() => { const keepNav = navCall && !!nav?.active; navCall = false; mini = false; el.classList.remove('ph-mini'); setOffer(null); on = false; home = false; tk.hidden = true; dsEl.hidden = true; listening = false; busy = false; try { rec?.abort() } catch {} ; clearTimeout(ringing); try { ringGain?.disconnect() } catch {} ; ringGain = null; speechSynthesis?.cancel(); stopVoice(); input.hidden = true; input.blur()
      // 手機往下收（同時相機拿回來）。有 3D 的手時畫面跟著手下去，手出畫面才藏（place(null)）；1.2 秒是保險（畫面暫停、沒有人叫 place）
      if (keepNav) { home = true; ending = false; idle = 0; el.classList.add('ph-homeon'); fillHome(); update(0); return }
      if (!use3d) el.classList.add('ph-out'); clearTimeout(outT); outT = setTimeout(() => { if (on || home) return; el.hidden = true; el.classList.remove('ph-out'); lift() }, use3d ? 1200 : 240) }, delay * 1000)
  }
  function key(e) {
    if (input === document.activeElement) return false
    if (on && offer) { if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'KeyY') { navYes(); return true } if (e.code === 'KeyN') { navNo(); return true } }   // Irene 問要不要導航：Enter／Y＝要、N＝不用
    if (on && e.code === 'KeyN' && nav?.active) { setMini(!mini); return true }   // 通話中 N：導航畫面 ↔ 通話畫面
    if (e.code === 'KeyN' && !on && nav) { dest(); return true }   // N：導航目的地清單
    if (!dsEl.hidden) {   // 清單開著：上下選、Enter 出發、Backspace／Esc 返回
      if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { dsSel = (dsSel + (e.code === 'ArrowDown' ? 1 : dsItems.length - 1)) % Math.max(1, dsItems.length); fillDest(); return true }
      if (e.code === 'Enter' || e.code === 'NumpadEnter') { go(dsSel); return true }
      if (e.code === 'Backspace' || e.code === 'Escape') { dest(false); return true }
    }
    if (e.code === 'KeyT' && !on) { dsEl.hidden = true; tasks(); return true }   // T：任務列表（手機沒拿出來就先拿出來）；再按一次回主畫面
    if (!tk.hidden && (e.code === 'Backspace' || e.code === 'Escape')) { tasks(false); return true }
    if (e.code === 'KeyP' && !tk.hidden) tasks(false)
    if (e.code === 'KeyP') { if (!on && !home) openHome(); else if (!on) call(); else if (mini) setMini(false); else listen(); return true }   // 第一次 P＝主畫面，再按＝打給 Irene
    if (on && e.code === 'Backspace') { bye(); return true }
    if (home && e.code === 'Backspace') { hang(); return true }
    return false
  }
  // 掛斷：還沒接通就直接掛（Irene 還沒接，不用說再見；以前這時候按掛斷，再見那句會被接通的問候語蓋掉、永遠掛不掉）；
  // 接通後說完再見才掛，說不完（聲音被別句打斷）最多等 4.5 秒
  const bye = () => {
    if (!on || ending) return
    ending = true
    if (!connected) return hang(0.12)
    Promise.race([say(L(T.bye)(), 'bye'), new Promise((r) => setTimeout(r, 4500))]).then(() => hang(0.2))
  }
  let ending = false, connected = false, outT = 0, use3d = false, kbPx = 0, lastT = ''
  endBtn.addEventListener('click', bye)
  micBtn.addEventListener('click', () => { if (!on || busy) return; input.hidden = true; input.blur(); if (listening && endListen) { const l = log.querySelector('.ph-interim'); endListen(); if (l) return } listen() })   // 聽的時候再按：已經有字＝講完了、送出；沒有字＝重新聽
  kbBtn.addEventListener('click', () => { if (!on || busy) return; if (!input.hidden) { input.hidden = true; input.blur(); status(''); return } try { rec?.abort() } catch {} ; typeMode('') })
  // iPad／手機打字：螢幕鍵盤會蓋住畫面下半（position: fixed 的東西不會自己讓開）→ 跟著可視範圍把手機往上推
  const vv = window.visualViewport
  const lift = () => { const k = vv && !input.hidden && document.activeElement === input ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0; kbPx = k; el.style.setProperty('--kb', k + 'px'); el.classList.toggle('ph-compact', !use3d && innerHeight - k < 500) }
  // ---------- 3D 的手拿著手機（viewmodel.js 的 phoneRig）：這個元素只當「螢幕上的畫面」，每一幀貼到 3D 螢幕的四個角 ----------
  // target()：畫面要在哪（中心、高度，CSS px）。右邊留給手掌、下面留給手腕（留太多會看到模型手臂的切口）；畫面矮或螢幕鍵盤升起就整支縮小、往上讓
  const SW = 248, SH = 550   // 畫面的原始大小：寬高比＝模型螢幕（0.0633 × 0.1404 公尺）
  const tgt = { cx: 0, cy: 0, h: SH }
  function target() {
    const W = innerWidth, H = innerHeight, mb = Math.max(22, Math.min(64, H * 0.06))
    const sc = Math.max(0.4, Math.min(1, (H - kbPx - mb - 14) / SH)), w = SW * sc, h = SH * sc
    const left = Math.round(W - 150 * sc - w), top = Math.round(H - kbPx - mb - h)
    tgt.cx = left + w / 2; tgt.cy = top + h / 2; tgt.h = h
    return tgt
  }
  // place(q, ready)：q＝螢幕四個角（左上、右上、右下、左下的 x、y），沒有＝手機不在畫面上
  function place(q, ready) {
    if (ready !== use3d && el.hidden) { use3d = !!ready; el.classList.toggle('ph-3d', use3d); lift() }
    if (!use3d || el.hidden || tucked) return
    if (!q) { if (!on && !home) { clearTimeout(outT); el.hidden = true } return }
    const [x0, y0, x1, y1, x2, y2, x3, y3] = q, r2 = (v) => Math.round(v * 100) / 100
    let t
    if (Math.abs(y1 - y0) < 0.02 && Math.abs(x3 - x0) < 0.02 && Math.abs(x2 - x1) < 0.02 && Math.abs(y3 - y2) < 0.02) {
      const sx = (x1 - x0) / SW, sy = (y3 - y0) / SH   // 正對鏡頭：只有平移＋縮放（靜止時剛好 1 倍、整數像素，字最清楚）
      t = `translate(${r2(x0)}px, ${r2(y0)}px)` + (Math.abs(sx - 1) > 1e-4 || Math.abs(sy - 1) > 1e-4 ? ` scale(${sx.toFixed(5)}, ${sy.toFixed(5)})` : '')
    } else {   // 拿上來／放下去時是歪的：四個角 → 透視矩陣（單位正方形 → 四邊形）
      const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1
      const g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den
      const m = [(x1 - x0 + g * x1) / SW, (y1 - y0 + g * y1) / SW, 0, g / SW, (x3 - x0 + h * x3) / SH, (y3 - y0 + h * y3) / SH, 0, h / SH, 0, 0, 1, 0, x0, y0, 0, 1]
      t = `matrix3d(${m.map((v) => +v.toFixed(7)).join(',')})`
    }
    if (t !== lastT) { lastT = t; el.style.transform = t }
  }
  // setMask(m)：m＝viewmodel.js fingerMask() 算的「指尖蓋到畫面的哪裡」（alpha：255＝介面照畫、0＝被手指蓋住）。
  // 這個元素疊在遊戲畫面上面，不挖掉的話握著手機的指尖會被介面整片蓋住；挖掉後露出底下 3D 的手指。同一份只設一次
  let lastMask = null
  function setMask(m) {
    if (!use3d) m = null
    if (m === lastMask) return
    lastMask = m
    let v = ''
    if (m && m.covered > 0) {
      const c = document.createElement('canvas'); c.width = m.w; c.height = m.h
      const x = c.getContext('2d'), im = x.createImageData(m.w, m.h), d = im.data
      for (let i = 0, a = m.alpha; i < a.length; i++) d[i * 4 + 3] = a[i]
      x.putImageData(im, 0, 0); v = `url(${c.toDataURL('image/png')})`
    }
    for (const k of ['webkitMaskImage', 'maskImage']) el.style[k] = v
    for (const k of ['webkitMaskSize', 'maskSize']) el.style[k] = v ? '100% 100%' : ''
    for (const k of ['webkitMaskRepeat', 'maskRepeat']) el.style[k] = v ? 'no-repeat' : ''
  }
  // ---------- 2026-12-25 使用者：「打完電話後 如果打開圖鑑 讓介面縮小簡化，關閉圖鑑恢復，不然手機會擋住圖鑑」 ----------
  // tuck(true)＝手機先收起來，通話和導航照常進行；tuck(false)＝原樣拿回來。看圖鑑時（withChip）右下角留一顆小膠囊：
  // 通話中＝Irene＋通話時間、導航中＝箭頭＋目的地＋剩幾公尺（只是在看主畫面就不留）；點它＝onChip()，main.js 闔上圖鑑、回到手機
  const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'ph-chip'; chip.hidden = true
  chip.innerHTML = '<i><svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M12 2.5 20 13h-5v8.5H9V13H4z"/></svg></i><p><b></b><span></span></p>'
  document.body.appendChild(chip)
  for (const ev of ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'mousedown', 'mouseup']) chip.addEventListener(ev, (e) => e.stopPropagation(), { passive: true })
  chip.addEventListener('click', (e) => { e.stopPropagation(); chip.blur(); onChip?.() })
  const chI = chip.querySelector('svg'), chB = chip.querySelector('b'), chS = chip.querySelector('span')
  let tucked = false, chipOn = false, chipT = 0
  function drawChip(dt) {
    const show = tucked && chipOn && (on || (home && !!nav?.active))
    if (chip.hidden === show) { chip.hidden = !show; chipT = 0 }
    if (!show || (chipT -= dt) > 0) return
    chipT = 0.25; chip.classList.toggle('call', on)
    const i = on ? null : nav.info(), a = on ? 'Irene' : nav.dest?.name ?? '', b = on ? tEl.textContent : i ? Math.max(5, Math.round(i.rest / 5) * 5) + ' m' : tr('規劃路線中…')
    if (chB.textContent !== a) chB.textContent = a
    if (chS.textContent !== b) chS.textContent = b
    if (i) chI.style.transform = `rotate(${(i.ang * 180 / Math.PI).toFixed(0)}deg)`
  }
  function tuck(v, withChip = false) {
    v = !!v && (tucked || on || home); chipOn = v && withChip
    if (v === tucked) return
    if (v) {   // 整支往右下角（小膠囊的位置）縮過去、淡掉（game.css .ph-tuck）
      const r = el.getBoundingClientRect(), k = 0.16
      tucked = true; if (document.activeElement === input) input.blur()   // 螢幕鍵盤跟著收
      drawChip(0); const c = chip.hidden ? { x: innerWidth - 90, y: innerHeight - 30, width: 0, height: 0 } : chip.getBoundingClientRect()
      const cx = r.x + r.width / 2, cy = r.y + r.height / 2, tx = c.x + c.width / 2, ty = c.y + c.height / 2
      el.style.setProperty('--tx', (use3d ? tx - k * cx : tx - cx).toFixed(1) + 'px'); el.style.setProperty('--ty', (use3d ? ty - k * cy : ty - cy).toFixed(1) + 'px')   // 3D 版的 transform 以畫面左上角為準，平面版以自己的中心為準
      el.classList.add('ph-tuck')
    } else {
      tucked = false; el.classList.remove('ph-tuck'); drawChip(0)
      if (use3d) { el.style.transform = 'translate(-4000px, 0)'; lastT = '' }   // 等 3D 的手拿上來再貼上去（跟 openHome 一樣），不會先閃一塊畫面在半空中
      else { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '' }   // 平面版：重播一次滑上來的動畫
      if (on && !input.hidden && !TOUCH_UI) { player?.controls.unlock(); input.focus() }   // 看圖鑑的時候 Irene 講完、換成打字：接著打
    }
  }
  addEventListener('resize', lift); lift()
  vv?.addEventListener('resize', lift); vv?.addEventListener('scroll', lift); input.addEventListener('focus', lift); input.addEventListener('blur', () => setTimeout(lift, 50))
  function update(dt) {
    drawChip(dt); if (tucked && home && !on) return   // 收著的主畫面、導航畫面：不用畫，也不會因為放太久自己關掉
    if (home && !on) { fillHome(); { const h = ((getHour?.() ?? 9) % 24 + 24) % 24; clockEl.textContent = `${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}` } drawNav(); if (!nav?.active && (idle += dt) > 45) hang(); return }   // 主畫面：資訊跟著遊戲走；45 秒沒動自己收起來
    if (!on) return
    const s = Math.floor((performance.now() - t0) / 1000); tEl.textContent = !connected ? tr('撥號中…') : ending ? tr('通話結束') : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    { const h = ((getHour?.() ?? 9) % 24 + 24) % 24; clockEl.textContent = `${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}` }
    if (mini) { if (!nav?.active) setMini(false); else if (pillT.textContent !== tEl.textContent) pillT.textContent = tEl.textContent }   // 導航結束（到了／按結束）：回到通話畫面
    if (!tucked) drawNav(); toNav.hidden = !(nav?.active && !offer)
    micBtn.classList.toggle('on', listening); kbBtn.classList.toggle('on', !input.hidden); micBtn.classList.toggle('dim', busy); kbBtn.classList.toggle('dim', busy)
    if (!busy && !listening && input.hidden && (idle += dt) > (mini || tucked ? 90 : 30)) hang()   // 30 秒沒講話自動掛斷（看導航、看圖鑑時 90 秒）
  }
  window.__phone = { answer, ask, understand, lineFor, nowLine, loadLines, scopeLine, get T() { return T }, T_FACT, get lines() { return LINES }, homophone, tile: (t) => tile(t), get segReady() { return segReady }, call, hang, regionOf, factsOf: (id) => { const b = world.birds.find((x) => x.def?.id === id); if (!b) return null; const { b: _b, ...f } = facts(b); const bt = birdText(b.def); return { id, ...f, intro: bt.intro, facts: bt.facts } }, ids: () => world.birds.filter((b) => b.def?.id).map((b) => b.def.id), get on() { return on } }
  return { key, update, call, hang, tasks, dest, target, place, setMask, tuck, get tucked() { return tucked }, get on() { return on || home }, get calling() { return on }, get mini() { return mini }, get busy() { return busy }, get offer() { return offer }, navYes, navNo, setMini, get home() { return home }, openHome, get cursor() { return !TOUCH_UI && on && (micAsk || !input.hidden) }, answer, chat }
}
