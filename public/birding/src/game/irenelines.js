// Irene 加錄台詞（2026-12-15）
// 使用者：「問題卡在聲音，他出來聲音不好聽」→ AI 自己寫的句子對不上 Lucy 的錄音、只能用系統聲音念。
// 使用者：「所以我們可以用錄音很多 Lucy，用 Gemma 4 決定放什麼語音嗎」「加入玩家可以問天氣知識，反正你多生成」
// → Gemma 4 不寫句子，只從錄好的台詞裡挑一句（audio/irene/lines-zh.json，清單原稿 docs/IRENE_LINES_PLAN_1215.txt）。
// 做法：
//   1. 先用字面比對（問題跟每句的「什麼時候說」「台詞」有多少字重疊）挑出最像的十幾句 —— 立刻算完、不用連線
//   2. 把這十幾句＋幾句「聽不懂時說的」給 Gemma 4，只要它回一個編號（線上 26B；UE 用包在裡面的 E2B）
//      全部 358 句一次丟給它要 7 千多個 token，線上免費額度一天只夠問一百多次；十幾句只要幾百個 token
//   3. 沒有 AI（額度用完、斷線）就只用字面比對：很有把握才講，沒把握就回 null（電話照舊說「不太確定」）
// 這個檔不碰畫面、不碰聲音，node 也能跑（tools/irene-lines2/test-pick.mjs）

const STOP1 = new Set('的了嗎呢啊吧喔耶我你妳他她是有在會要不都很也就那這嘛呀哦欸請問一個說跟和'.split(''))
const norm = (s) => String(s).toLowerCase().replace(/[^一-鿿a-z0-9]/g, '')
// 英文版（2026-12-15 使用者：「把英文版錄音做完」）：照「字」比不是照「字母」比。去掉常見虛詞、簡單去字尾（birds→bird、raining→rain），再加相鄰兩個字的組合
const STOP_EN = new Set('a an the is are was were be been am do does did i you me my your it its to of in on at for and or so that this there they them their he she we us with as by from about help helps player says say could would should will have has had if then than just very really please'.split(' '))
const stem = (w) => w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '').replace(/([b-df-hj-np-tv-z])\1$/, '$1') : w.length === 4 ? w.replace(/s$/, '') : w   // 很粗的去字尾：只求問句和清單兩邊變成同一個字
function gramsEn(s) {
  const ws = String(s).toLowerCase().replace(/['’]s\b/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w && !STOP_EN.has(w)).map(stem), out = new Set()
  for (let i = 0; i < ws.length; i++) { out.add(ws[i]); if (i + 1 < ws.length) out.add(ws[i] + ' ' + ws[i + 1]) }
  return out
}
function grams(s) {
  if (!/[一-鿿]/.test(s)) return gramsEn(s)
  const t = norm(s), out = new Set()
  for (let i = 0; i < t.length; i++) {
    if (!STOP1.has(t[i])) out.add(t[i])
    if (i + 1 < t.length) out.add(t.slice(i, i + 2))
  }
  return out
}
const W_WHEN = 2, W_TEXT = 1, UNI = 0.3   // 「什麼時候說」是照玩家會怎麼問寫的，比台詞本身重要；單一個字只算三成

// 純接話的句子（「嗯……我想一下。」）不當答案：實測 Gemma 會拿它回「說個笑話」；電話改成等 AI 等太久時自己先講這句
const FILLER = new Set(['re_think', 're_good_q'])
export function buildIndex(lines) {
  const docs = lines.filter((l) => !l.auto && !FILLER.has(l.id)).map((l) => {
    const w = new Map()
    for (const g of grams(l.text)) w.set(g, W_TEXT)
    for (const g of grams(l.when)) w.set(g, W_WHEN)
    return { l, w }
  })
  const df = new Map()
  for (const d of docs) for (const g of d.w.keys()) df.set(g, (df.get(g) ?? 0) + 1)
  const idf = (g) => Math.log(1 + docs.length / (df.get(g) ?? 0.5))   // 清單裡沒出現過的字當成很稀有：問題裡有、清單沒有 → 把握度往下掉
  return { docs, idf, byId: new Map(lines.map((l) => [l.id, l])) }
}

// 回傳最像的 k 句：[{ id, text, when, score, cover }]，cover＝問題的字有多少比例被這句的「什麼時候說」蓋到（0～1）
export function shortlist(q, ix, k = 12) {
  const qs = [...grams(q)]
  if (!qs.length) return []
  const gw = (g) => (g.length === 1 ? UNI : 1) * ix.idf(g)
  const full = qs.reduce((s, g) => s + gw(g) * W_WHEN, 0)
  const out = []
  for (const d of ix.docs) {
    let s = 0
    for (const g of qs) { const w = d.w.get(g); if (w) s += gw(g) * w }
    if (s > 0) out.push({ id: d.l.id, text: d.l.text, when: d.l.when, score: s, cover: s / full })
  }
  return out.sort((a, b) => b.score - a.score).slice(0, k)
}

// 每次都附在選單最後的幾句：罵人、完全無關、聽不清楚這些，字面比對抓不到，要靠 Gemma 判斷
const ALWAYS = ['x_weather_unsure', 'x_no_idea', 'x_not_bird', 'x_off_topic', 'x_rude', 're_repeat', 'x_scope']   // x_scope＝防呆句（2026-12-15）：超出範圍就講「只要是鳥、天氣、拍照的問題都可以問我」
const OFF = ['x_not_bird', 'x_off_topic', 'x_rude', 'x_homework', 'x_scope']
const JOKES = ['me_joke1', 'me_joke2', 'me_joke3']

export function buildPrompt(q, opts, lang = 'zh') {
  if (lang === 'en') return "You are helping Irene, who runs the camera shop at a birding park, answer the phone. A customer said something. From the numbered replies below, pick the one that best answers it.\n"
    + 'Output only one number. No explanation, no other words. If none of them fits, output 0.\n\n'
    + `Customer: "${q.slice(0, 160)}"\n\n`
    + opts.map((o, i) => `${i + 1}. (${o.when}) ${o.text}`).join('\n')
  return '你在幫賞鳥公園相機行的老闆 Irene 接電話。客人說了一句話，請從下面編號的回答裡，挑最適合用來回這句話的一個。\n'
    + '只輸出一個編號，不要解釋、不要加別的字。沒有任何一句適合就輸出 0。\n\n'
    + `客人說：「${q.slice(0, 80)}」\n\n`
    + opts.map((o, i) => `${i + 1}.（${o.when}）${o.text}`).join('\n')
}

export const pickJoke = (ix, told = []) => { const left = JOKES.filter((j) => !told.includes(j)), pool = left.length ? left : JOKES, id = pool[Math.floor(Math.random() * pool.length)]; const l = ix.byId.get(id); return l ? { id, text: l.text, by: 'rule' } : null }
// 線上的 Gemma 4 平常 0.6 秒回，實測 30 題有 3 題卡超過 6 秒 → 2.5 秒還沒回就再問一次，誰先回用誰（只有慢的那幾題多問一次）
const hedged = (fn, after, timeout) => new Promise((res, rej) => {
  let n = 0, fails = 0
  const go = () => { n++; fn().then(res, (e) => { if (++fails >= n) { clearTimeout(t); rej(e) } }) }   // 馬上就失敗（額度用完、斷線）不用再問第二次
  let t = 0; go(); t = setTimeout(go, after); setTimeout(() => { clearTimeout(t); rej(new Error('timeout')) }, timeout)
})
// gen(messages, opts) → 文字（judge.js 的 rawGen）；ready＝現在有沒有 AI 可以問；told＝這通電話講過的編號（笑話不重複）
// keep＝規則原本要講的那句（有的話）：一起放進選單讓 Gemma 比，它覺得原本那句比較好就回 null（照舊講原本那句）
// 回傳 { id, text, by: 'llm' | 'lex' } 或 null
export async function pickLine(q, ix, { gen, ready, told = [], keep = null, timeout = 7000, lang = 'zh' } = {}) {
  const top = shortlist(q, ix, 12)
  const lex = () => {
    const a = top[0], b = top[1]
    return a && a.cover >= (keep ? 0.6 : 0.5) && (!b || a.score >= b.score * 1.15) ? done(a.id, 'lex') : null
  }
  const done = (id, by) => {
    if (JOKES.includes(id)) { const left = JOKES.filter((j) => !told.includes(j)); id = (left.length ? left : JOKES)[Math.floor(Math.random() * (left.length || JOKES.length))] }
    const l = ix.byId.get(id); return l ? { id, text: l.text, by } : null
  }
  if (!ready || !gen) return lex()
  const opts = top.map((t) => ({ id: t.id, when: t.when, text: t.text }))
  if (keep) opts.unshift({ id: '__keep', when: lang === 'en' ? 'general answer' : '一般的回答', text: keep.slice(0, lang === 'en' ? 160 : 70) })
  for (const id of keep ? OFF : ALWAYS) if (!opts.some((o) => o.id === id)) { const l = ix.byId.get(id); if (l) opts.push({ id, when: l.when, text: l.text }) }   // 規則有原本那句的時候也放「超出範圍」的選項（「推薦我一部電影」不該推薦鳥）
  try {
    while (opts.length > 8 && buildPrompt(q, opts, lang).length > 5200) opts.splice(Math.max(1, opts.length - (keep ? OFF : ALWAYS).length - 1), 1)   // 線上那邊一次最多收 6000 字（英文台詞長，量過最長 4005）：太長就從字面比對排最後的拿掉
    const msg = [{ role: 'user', content: buildPrompt(q, opts, lang) }]
    const raw = await hedged(() => gen(msg, { max_tokens: 6, temperature: 0 }), 2500, timeout)
    const n = +(/\d+/.exec(String(raw))?.[0] ?? -1)
    if (n === 0) return null                         // Gemma 說都不適合 → 電話說「不太確定」
    if (opts[n - 1]?.id === '__keep') return { kept: true, id: '__keep', text: '', by: 'llm' }   // 原本那句比較好（phone.js 看 kept：照舊講原本那句）
    if (n >= 1 && n <= opts.length) return done(opts[n - 1].id, 'llm')
  } catch {}
  return lex()                                       // AI 沒回、回了怪東西 → 退回字面比對
}
