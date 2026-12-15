# 全球排行榜 API

Cloudflare Workers + D1(SQLite)。免費額度:每天 10 萬次請求、D1 每天 500 萬次讀取,排行榜用不到 1%。

## 第一次部署(需要登入 Cloudflare 帳號,只有你能做)
```bash
cd worker
npx wrangler login                      # 會開瀏覽器,用你的 Cloudflare 帳號授權
npx wrangler d1 create catstreet-board  # 建資料庫,把印出來的 database_id 貼進 wrangler.toml
npx wrangler d1 execute catstreet-board --remote --file=schema.sql   # 建表
npx wrangler deploy                     # 上線,掛在 https://xarts.games/api/board/
```
之後改程式只要再 `npx wrangler deploy`。

## 測試
```bash
curl https://xarts.games/api/board/top
```

## Birdwatch 老闆的 AI(`/api/boss/chat`,2026-12-15)

平板／手機／跑不動本地模型的電腦,賣照片時的評語改問這裡(Workers AI 的 Gemma 4);桌機有 WebGPU 的照舊在瀏覽器自己跑。

- 設定:`wrangler.toml` 的 `[ai] binding = "AI"` 和 `xarts.games/api/boss/*` 路由。計數表 `boss_usage` 第一次用到會自己建。
- 花費:免費額度一天 10,000 neuron。`src/index.js` 的 `BOSS_DAILY`(9,000)用完就回 429,遊戲改用寫好的評語 → 不會產生費用。一則評語大約 7 neuron,一天約 1,200 則。
- 限制:只收 xarts.games／localhost 來源、最多 8 則訊息共 6,000 字、回覆最多 120 token、同一 IP 一小時 60 次。
- 換模型要一起改 `BOSS_MODEL` 和 `BOSS_NEURON_IN/OUT`(Workers AI 定價頁)。只用歐美開源模型(競賽簡章)。
- 測試:
```bash
curl -s -X POST https://xarts.games/api/boss/chat -H 'content-type: application/json' -H 'origin: https://xarts.games' -d '{"messages":[{"role":"user","content":"用一句話打招呼"}],"max_tokens":40}'
```
- 本機測(不用登入,AI 用假的):見 bird-park 的記憶筆記;做法是另寫一個 entry 把 `env.AI` 換掉再 `wrangler dev`。
