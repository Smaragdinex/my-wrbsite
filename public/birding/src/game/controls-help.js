// 操作說明：白色高級款鍵盤＋滑鼠（ChatGPT 畫的，鍵帽故意空白：models/raw/ref/controls-keyboard-white.png；舊的素描版 controls-keyboard.png）
// 上面用 SVG 自己標字母、拉引線、寫功能，像 Steam／PlayStation 遊戲的按鍵圖。座標都是原圖像素（1536×1024），量法看 README。
import { t as tr } from '../i18n.js'
import { PHONE, TABLET } from '../device.js'
const KEYS = {   // 鍵帽範圍 [x0, x1, 中心 y]，鍵高約 40
  Esc: [63, 108, 373], Tab: [64, 136, 499], Q: [146, 187, 499], W: [198, 240, 499], E: [250, 294, 499], P: [614, 657, 499],
  A: [160, 203, 551], S: [212, 255, 551], D: [264, 307, 551], F: [316, 359, 551], Shift: [64, 178, 602], C: [291, 333, 602], M: [499, 541, 602], Space: [268, 573, 654],
}
// 引線：從哪一點拉到哪裡（標籤的錨點），標籤文字靠哪邊
const CALLOUTS = [
  { from: [86, 354], to: [87, 175], key: 'Esc', text: tr('暫停・回選單'), anchor: 'start', dx: -40 },
  { from: [100, 480], to: [230, 255], key: 'Tab', text: tr('相簿') },
  { from: [166, 480], to: [440, 250], key: 'Q', text: tr('換鏡頭') },
  { from: [272, 480], to: [640, 175], key: 'E', text: tr('互動：買賣、休息；舉著相機時開相機設定'), anchor: 'start', dx: -230 },
  { from: [233, 570], to: [280, 900], key: 'W A S D', text: tr('走路') },
  { from: [635, 480], to: [600, 300], key: 'P', text: tr('打電話問 Irene 鳥在哪（對麥克風說話）'), anchor: 'start', dx: -30 },   // 2026-11-27；11-28 加「麥克風」
  { from: [520, 621], to: [640, 760], key: 'M', text: tr('全園地圖（看自己在哪）'), anchor: 'start', dx: -10 },   // 2026-12-03
  { from: [121, 621], to: [100, 820], key: 'Shift', text: tr('跑步'), anchor: 'start', dx: -40 },
  { from: [312, 621], to: [565, 820], key: 'C', text: tr('按住蹲低、慢慢靠近鳥') },
  { from: [470, 673], to: [720, 900], key: tr('空白鍵'), text: tr('跳') },
  { from: [1360, 480], to: [1120, 230], key: tr('左鍵'), text: tr('拍照') },
  { from: [1406, 432], to: [1406, 175], key: tr('滾輪'), text: tr('變焦') },
  { from: [1455, 480], to: [1300, 900], key: tr('右鍵'), text: tr('舉起／放下相機') },
  { from: [1406, 640], to: [1060, 820], key: tr('移動滑鼠'), text: tr('轉頭看') },
]

const I = (d, extra = '') => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`
export const ICON = {
  menu: I('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  map: I('<path d="M9 4 3.5 6.2v13.6L9 17.6l6 2.2 5.5-2.2V4L15 6.2 9 4Z"/><path d="M9 4v13.6M15 6.2v13.6"/>'),
  album: I('<rect x="3.5" y="5" width="17" height="14" rx="2.2"/><circle cx="9" cy="10" r="1.6"/><path d="m4.5 17 5-4.6 3.4 3 2.6-2.2 4 3.8"/>'),
  phone: I('<rect x="7" y="2.8" width="10" height="18.4" rx="2.4"/><path d="M11 18h2"/>'),
  torch: I('<path d="M8 3.5h8l-1.6 5.2v10.3a1.5 1.5 0 0 1-1.5 1.5h-1.8a1.5 1.5 0 0 1-1.5-1.5V8.7L8 3.5Z"/><path d="M9.6 8.7h4.8M12 12v2.4"/>'),
  lens: I('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.4"/><path d="M12 4v2.2M12 17.8V20M4 12h2.2M17.8 12H20"/>'),
  sneak: I('<circle cx="13.6" cy="7.4" r="1.9"/><path d="M12.4 10.2 9.4 15l5.2.6-1 5h2.6M11.6 11.6l4 2.2M5.5 21.6h13"/>'),   // 2026-12-18 改成蹲著的小人（以前像在跑）
  book: I('<path d="M12 6.4C10.2 5 7.6 4.4 4 4.6v13.6c3.6-.2 6.2.4 8 1.8 1.8-1.4 4.4-2 8-1.8V4.6c-3.6-.2-6.2.4-8 1.8Z"/><path d="M12 6.4V20"/>'),
  cam: I('<path d="M4 8.2h3.2l1.5-2.4h6.6l1.5 2.4H20a1.6 1.6 0 0 1 1.6 1.6v7.6A1.6 1.6 0 0 1 20 19H4a1.6 1.6 0 0 1-1.6-1.6V9.8A1.6 1.6 0 0 1 4 8.2Z"/><circle cx="12" cy="13.2" r="3.5"/>'),
  camDown: I('<path d="M4 8.2h3.2l1.5-2.4h6.6l1.5 2.4H20a1.6 1.6 0 0 1 1.6 1.6v7.6A1.6 1.6 0 0 1 20 19H4a1.6 1.6 0 0 1-1.6-1.6V9.8A1.6 1.6 0 0 1 4 8.2Z"/><path d="m9.4 11.4 5.2 4.4M14.6 11.4l-5.2 4.4"/>'),
  jump: I('<circle cx="12.4" cy="4.2" r="1.9"/><path d="M12.2 7.4 11.6 12.4M12.1 8.4 8 5.4M12.1 8.4l4.3-2.6M11.6 12.4l-3 2.4 1.5 3M11.6 12.4l3.4 1.8-1.2 3.2M6.5 21.6h11M9.6 19.9v-.1M14.4 19.9v-.1"/>'),   // 2026-12-18 使用者：「跳找跳的圖案」→ 向上箭頭換成跳起來的小人（雙手舉高、腳離地、下面一條地面）
  gear: I('<circle cx="12" cy="12" r="3"/><path d="M12 3.2v2.4M12 18.4v2.4M3.2 12h2.4M18.4 12h2.4M5.8 5.8l1.7 1.7M16.5 16.5l1.7 1.7M5.8 18.2l1.7-1.7M16.5 7.5l1.7-1.7"/>'),
  close: I('<path d="M6 6l12 12M18 6 6 18"/>', 'stroke-width="2.4"'),
  hang: I('<path d="M3.5 13.6c5-4.6 12-4.6 17 0l-1.9 2.6-3.4-1.5v-2.2a9 9 0 0 0-6.4 0v2.2l-3.4 1.5-1.9-2.6Z"/>'),
}

// 觸控裝置（iPad、手機；?touch=1）的操作說明：沒有鍵盤滑鼠，改列畫面上的按鈕（game/touch.js）
export const TOUCH_UI = PHONE || TABLET || (typeof location !== 'undefined' && /[?&]touch=1/.test(location.search))
function touchHelp() {
  const rows = [
    [`<b>${tr('左邊拖曳')}</b>`, `${tr('走路')}（${tr('推到圈外是跑步')}）`],
    [`<b>${tr('右邊拖曳')}</b>`, tr('轉頭看')],
    [ICON.cam, tr('舉起／放下相機')],
    ['<i class="th-shut"></i>', tr('拍照')],
    [`<b>${tr('兩指捏合')}</b>`, `${tr('變焦')}（${tr('或拉右邊的拉桿')}）`],
    ['<b>E</b>', tr('互動：買賣、休息；舉著相機時開相機設定')],
    [ICON.jump, tr('跳')],
    [ICON.sneak, tr('蹲低、慢慢靠近鳥（再點一次站起來）')],
    [ICON.book, tr('鳥類圖鑑')],
    [ICON.map, tr('全園地圖（看自己在哪）')],
    [ICON.album, tr('相簿')],
    [ICON.phone, tr('打電話問 Irene 鳥在哪（對麥克風說話）')],
    [ICON.lens, tr('換鏡頭')],
    [ICON.menu, tr('暫停・回選單')],
  ]
  return `<div class="touch-help">${rows.map(([k, v]) => `<div><span class="th-k">${k}</span><span>${v}</span></div>`).join('')}</div>`
}
export function controlsSvg() {
  if (TOUCH_UI) return touchHelp()
  const keys = Object.entries(KEYS).map(([k, [x0, x1, y]]) => `
    <rect class="k-hi" x="${x0}" y="${y - 19}" width="${x1 - x0}" height="38" rx="6"/>
    <text class="k-cap" x="${(x0 + x1) / 2}" y="${y + 7}">${k === 'Space' ? '' : k}</text>`).join('')
  const lines = CALLOUTS.map(({ from: [x1, y1], to: [x2, y2], key, text, anchor = 'middle', dx = 0 }) => `
    <line class="c-halo" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>
    <line class="c-line" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>
    <circle class="c-dot" cx="${x1}" cy="${y1}" r="7"/>
    <text class="c-label" x="${x2 + dx}" y="${y2 + (y2 < y1 ? -12 : 34)}" text-anchor="${anchor}"><tspan class="c-key">${key}</tspan><tspan dx="12">${text}</tspan></text>`).join('')
  return `<svg class="controls" viewBox="20 110 1516 840" role="img" aria-label="${tr('鍵盤滑鼠操作圖')}">
    <image href="models/controls-keyboard-white.webp?v=1" x="0" y="0" width="1536" height="1024"/>
    ${keys}${lines}</svg>`
}
