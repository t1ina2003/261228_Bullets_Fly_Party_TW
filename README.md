# 站著把紅包掙了！鵝城年夜飯

2–12 人各用一支手機玩。房主開桌後分享連結或四碼房號，大家輸入暱稱入席。房間無密碼，知道房號的人都能在開局前加入。單人試玩會自動安排三位機器親戚，房主仍可選局長再開始。

## 怎麼玩

完整局約 6–8 分鐘，快速局約 4 分鐘（第 1、2、3、6 回合）。全員作答完會提前揭曉，不用等計時走完；揭曉留 15 秒一起唸台詞，房主可按「下一回合」跳過。

| 回合 | 玩法與銀兩 |
| --- | --- |
| 1 接下一句 | 3 題，每題 12 秒。答對 100 加剩餘時間占比乘 100，速度加分無條件捨去。 |
| 2 過年情境 | 45 秒內四選一出牌，匿名洗牌後 30 秒投票，不可投自己。每票 150，最高票並列各加 100。零票無加分。 |
| 3 鵝城影帝 | 隨機演員看自己手機，按指定情緒演 25 秒，避開禁說字。其他人四選一，猜對得 150，演員每人賺 50。機器親戚演戲會給表情符號線索。 |
| 4 胡萬還是麻匪 | 3 題陷阱題，時間和計分同第 1 回合。 |
| 5 毒舌拜年 | 用第二組情境再玩一次選牌投票。 |
| 6 決戰押注 | 20 秒內選不押、押半（捨去零頭）或全押。12 秒作答，飛行倒數 5 秒後揭曉。答對淨賺押額，答錯或漏答扣押額。 |

送出即鎖定。未出牌不參選，未押視為不押。頒獎按銀兩排序，同分依入座順序，稱號依名次。房主按「再來一局」保留房號、座位與模式，清空銀兩回大廳。

## 本機驗證

使用 Node.js 24，無須安裝套件。在專案根目錄執行以下命令。

```sh
node test.mjs
node deploy.mjs --check
```

測試用 Map 和模擬時間呼叫 Worker，涵蓋兩位真人、兩位機器親戚的完整與快速局、視圖隔離、計分、舊讀值與重開，另以模擬儲存測試 Room 路由和過期清理。第二個命令只在本機檢查上傳腳本、模組語法和靜態資源封裝。

## 部署

執行環境需有已授權的 `/opt/hatch/bin/cloudflare execute`，帳戶須能管理 Workers、KV、SQLite Durable Objects 和 workers.dev。多帳戶可設定環境變數 `CLOUDFLARE_ACCOUNT_ID`。

```sh
node deploy.mjs
```

此命令會建立或重用同名 KV namespace，**上傳並覆蓋** `bullets-fly-party` Worker，啟用 workers.dev。首次部署會建立 Room 類別的 v1 migration。若同名服務已有別的 migration，請先核對版本。腳本把 index.html、style.css、app.js 嵌入 worker.js 的靜態路由，透過 multipart 一起上傳 worker.js 與 data.js 兩個 ES 模組。保留相對 import，題庫沒有公開靜態路由。

部署後可用以下方式確認首頁及建房，再用另一支手機加入並答完第一題，核對兩邊的揭曉畫面。

```sh
curl -fsS "$BASE/"
curl -fsS "$BASE/api/room" -H 'Content-Type: application/json' -d '{"name":"房主"}'
```

## API 與架構

| 路徑 | 用途 |
| --- | --- |
| POST /api/room | 傳 name，可加 solo 布林值。回傳房間視圖、roomCode 和私人 playerId。 |
| POST /api/room/:code/join | 傳 name，回傳視圖與私人 playerId。 |
| GET /api/room/:code?playerId=… | 取得個人視圖。me、host、players[].id 是公開座位識別碼。 |
| POST /api/room/:code/action | 傳 playerId、phaseId、type。房主操作 bot、mode（另傳 quick）、start、restart。個人操作 card、vote、guess、bet、answer（另傳從 0 起算的 index），以及 leave。 |

- 前端每秒輪詢，以伺服器 now 和請求往返時間校正 endsAt。localStorage 保存最近座位，重整自動回房。playerId 等同私人憑證，請勿分享 API URL 或將完整查詢字串寫入公開日誌。
- 每次房間請求先依截止時間補跑 tick，機器親戚延遲作答，搶答命中率約七成。Worker 驗證階段、身分、選項和重複送出。視圖採欄位白名單，揭曉前只顯示自己的選擇，選牌後僅公開匿名出的牌。
- 正式部署用 ROOMS 將同房請求送往同一個 Room，序列化處理。物件儲存最新版本，alarm 合併寫入 GAME_KV 快照。每次變更 version 加一，settled 記錄已計分的 phaseId，結算和階段推進存入同一筆狀態。最後變更後 24 小時過期。僅綁 GAME_KV 時使用單一執行個體內的排隊和版本快取，跨執行個體無法保證一致性。
- 大廳與頒獎可離席，房主權交給最早加入的剩餘真人。房主失聯約一分鐘後，由仍在線的真人依入座順序接手。遊戲中保留座位供重連，無人輪詢時等下一次請求再補進度。
- 內建瀏覽器可能限制外跳、分享、震動與音效。若無法外跳，請用選單開啟或複製連結。多人投票、排行與較長題目可捲動。

## 換題庫

data.js 是正式題庫：36 題搶答（接句 18＋陷阱邏輯 18）、24 個過年情境、60 張台詞卡、24 張演戲卡、12 個稱號、10 位機器親戚（含垃圾話）。quiz 用 prompt、options、correctIndex、explain，kind 分 line／trap，每局選項順序會洗牌。scenarios 用 text，前後半分別給第 2、5 回合。cards 是字串陣列。act 用 quote、emotion、forbidden、emojiClue。台詞只用短句、不用劇照或演員肖像；查核紀錄在 work/antigravity/quotes-check.md。換題後重新跑測試和封裝。
