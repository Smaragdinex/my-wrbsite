// 畫面上的資訊：準星、錢、提示、短暫的訊息
import { t as tr } from '../i18n.js'
export function createHud(root) {
  root.innerHTML = '<div class="crosshair"></div><div class="money" hidden></div><div class="clock" hidden></div><div class="wx" hidden></div><div class="guide-new" hidden></div><div class="quest" hidden></div><div class="fade"></div><div class="status" hidden></div><div class="hint" hidden></div><div class="toast" style="opacity:0"></div>'
  const money = root.querySelector('.money'), hint = root.querySelector('.hint'), toast = root.querySelector('.toast'), status = root.querySelector('.status'), clock = root.querySelector('.clock'), guideNew = root.querySelector('.guide-new'), fade = root.querySelector('.fade'), quest = root.querySelector('.quest')
  let toastT = 0, foundT = 0, foundEl = null
  // 2026-12-18 使用者：右上角的錢、時間、天氣、委託整合成一張卡（原本是五個各自的膠囊）：第一列 時間｜錢，第二列 天氣，分隔線下面是委託和圖鑑新紀錄（前面放圖鑑徽章）
  { const card = document.createElement('div'); card.className = 'hudcard'; card.append(clock, money, root.querySelector('.wx'), quest, guideNew); root.prepend(card)
    const st = document.createElement('style'); st.textContent = `.hudcard{position:absolute;right:16px;top:14px;min-width:190px;max-width:min(320px,62vw);display:grid;grid-template-columns:1fr auto;align-items:baseline;gap:3px 16px;padding:10px 14px 11px;border-radius:14px;background:rgba(8,14,16,.6);border:1px solid rgba(255,255,255,.13);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#fff}.hudcard:has(>.money[hidden]),.hudcard:has(>.guide-new[hidden]){display:none}.hudcard>:is(.clock,.money,.wx,.quest){display:none!important}.hudcard{min-width:0!important;padding:8px 14px!important}body.cam-raised .hudcard{display:none}.hudcard>*{position:static;background:none;padding:0;border-radius:0;box-shadow:none;max-width:none;animation:none}.hudcard>.clock{grid-column:1;font-size:15px}.hudcard>.money{grid-column:2;grid-row:1;font-size:18px;font-weight:700;color:#f2c94c;text-align:right}.hudcard>.wx{grid-column:1/-1;font-size:12px;color:#c9d3d6}.hudcard>.wx.humid{color:#bfe3ff}.hudcard>.quest,.hudcard>.guide-new{grid-column:1/-1;font-size:13px}.hudcard>.quest{color:#ffd6a0;white-space:normal;line-height:1.35}.hudcard>.guide-new{display:flex;align-items:center;gap:7px;color:#f2c94c;font-weight:700}.hudcard>.guide-new[hidden]{display:none}.hudcard>.guide-new::before{content:'';width:22px;height:22px;margin:0;border-radius:0;flex:none;background:url(models/guide/found-emblem.webp) center/contain no-repeat}.hudcard>.wx:not([hidden])~.quest:not([hidden]),.hudcard>.wx:not([hidden])~.guide-new:not([hidden]),.hudcard>.clock~.quest:not([hidden]){margin-top:6px;padding-top:8px;border-top:1px solid rgba(255,255,255,.16)}.hudcard>.quest:not([hidden])~.guide-new:not([hidden]){margin-top:0;padding-top:0;border-top:0}@media (max-width:700px){.hudcard{right:8px;top:8px;padding:7px 10px;min-width:150px}.hudcard>.clock{font-size:13px}.hudcard>.money{font-size:15px}.hudcard>.quest,.hudcard>.guide-new{font-size:12px}}`
    document.head.append(st) }
  const info = { money: 0, quest: '', clim: null }
  return {
    root, info,
    setMoney(v) { info.money = v; money.hidden = false; money.textContent = `$ ${v.toLocaleString()}` },
    // 圖鑑有沒讀過的新紀錄：右上角一直亮著，讀完（翻到那一頁）才消失
    setGuideNew(n) { guideNew.hidden = !n; if (n) guideNew.textContent = tr('圖鑑 {n} 筆新紀錄（E）', { n }).replace(/\s*[（(]E[）)]\s*$/, '') }   /* 觸控沒有 E 鍵：不寫 */,
    setQuest(text) { info.quest = text || ''; quest.hidden = !text; if (text) quest.textContent = text },
    setStatus(text) { status.hidden = !text; if (text) status.textContent = text },
    // 時鐘：幾點幾分＋時段
    setClock(h) {
      clock.hidden = false
      const hh = Math.floor(h), mm = Math.floor((h - hh) * 60 / 10) * 10
      const part = tr(h < 5 ? '深夜' : h < 7 ? '清晨' : h < 11 ? '早上' : h < 16 ? '白天' : h < 18.5 ? '黃昏' : '夜晚')
      clock.textContent = `${part}　${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
    },
    // 2026-11-16 氣溫／露點／能見度（climate.js）：時鐘下面一行小字；溫度露點差小於 3°C 時露點變藍、起霧時顯示能見度
    setClimate(c) {
      const wx = root.querySelector('.wx'); info.clim = c || null
      if (!c) { wx.hidden = true; return }
      wx.hidden = false
      const t = `${Math.round(c.T)}°C　${tr('露點')} ${Math.round(c.Td)}°C`
      const v = c.fog > 0.15 ? `　${tr('能見度')} ${c.vis < 1000 ? Math.round(c.vis / 10) * 10 + ' m' : (c.vis / 1000).toFixed(1) + ' km'}` : ''
      if (wx.textContent !== t + v) wx.textContent = t + v
      wx.classList.toggle('humid', c.T - c.Td < 3)
    },
    // 畫面淡出黑、做事、淡回來（坐下休息跳時段用）
    async fadeThrough(fn) {
      fade.classList.add('on'); await new Promise((r) => setTimeout(r, 700))
      fn(); await new Promise((r) => setTimeout(r, 500))
      fade.classList.remove('on')
    },
    setHint(text) { hint.hidden = !text; if (text) hint.textContent = text },
    // 2026-12-18 拍到鳥的橫幅（使用者：提示要明顯、要有聲音、要顯示「你發現了某某鳥」）：新發現＝金邊金字、進場放大一下
    found(title, sub = '', isNew = false, sec = 3.2) {
      if (!foundEl) {
        const st = document.createElement('style'); st.textContent = `.found{position:absolute;left:50%;top:14%;transform:translateX(-50%) scale(.9);opacity:0;pointer-events:none;text-align:center;padding:14px 44px 16px;border-radius:14px;background:rgba(8,14,16,.86);border:2px solid rgba(255,255,255,.5);color:#fff;transition:opacity .35s,transform .35s cubic-bezier(.2,1.6,.4,1);max-width:88vw;z-index:5}.found.on{opacity:1;transform:translateX(-50%) scale(1)}.found b{display:block;font-size:30px;line-height:1.25;letter-spacing:.02em}.found span{display:block;margin-top:4px;font-size:16px;opacity:.92;white-space:pre-line}.found span:empty{display:none}.found.new{border-color:#f2c94c;box-shadow:0 0 0 1px rgba(242,201,76,.35),0 0 34px rgba(242,201,76,.45)}.found.new b{font-size:40px;color:#f2c94c}.found{display:flex;align-items:center;gap:18px;padding:12px 40px}.found img{display:none;width:84px;height:84px;flex:none;filter:drop-shadow(0 2px 6px rgba(0,0,0,.5))}.found.new{padding:10px 44px 10px 18px}.found.new img{display:block}.found.new.on img{animation:foundpop .6s cubic-bezier(.2,1.8,.4,1)}@keyframes foundpop{from{transform:scale(.3) rotate(-25deg)}to{transform:none}}@media (max-width:700px){.found img{width:56px;height:56px}.found b{font-size:22px}.found.new b{font-size:28px}.found span{font-size:13px}}`
        document.head.append(st); foundEl = document.createElement('div'); foundEl.className = 'found'; foundEl.innerHTML = '<img src="models/guide/found-emblem.webp" alt=""><div><b></b><span></span></div>'; root.append(foundEl)
      }
      foundEl.querySelector('b').textContent = title; foundEl.querySelector('span').textContent = sub; foundEl.classList.toggle('new', isNew)
      foundEl.classList.remove('on'); void foundEl.offsetWidth; foundEl.classList.add('on'); foundT = sec; toast.style.opacity = 0; toastT = 0
    },
    toast(text, sec = 2.2) { toast.textContent = text; toast.style.opacity = 1; toastT = sec },
    update(dt) { if (toastT > 0 && (toastT -= dt) <= 0) toast.style.opacity = 0; if (foundT > 0 && (foundT -= dt) <= 0) foundEl.classList.remove('on') },
  }
}
