你是主工程師。先讀 SPEC.md（專案根目錄），照規格實作完整遊戲。
工作目錄就是專案根目錄。檔案：index.html、style.css、app.js、worker.js、data.js、test.mjs、deploy.mjs、README.md。

要求：
1. worker.js：Cloudflare Worker（module 格式，export default {fetch}），KV binding 名 GAME_KV。
   伺服器權威狀態機，完整實作 SPEC 的 6 回合＋快速局、bots tick 模擬、押注、頒獎、再來一局。
   API：POST /api/room（建房，回 roomCode+playerId）、POST /api/room/:code/join、
   GET /api/room/:code?playerId=（回消毒 view）、POST /api/room/:code/action（{playerId,type,...}）。
   每請求先 tick（逾時推進＋bots）。view 絕不洩漏正確答案／他人手牌／未揭曉投票。
   內容資料從 data.js import（先用你寫的少量 placeholder 資料：quiz≥8、scenarios≥4、cards≥20、act≥6，
   結構照 SPEC，之後會換成正式內容；data.js 要能被 worker 與 test 共用）。
2. 前端：手機一屏、大按鈕、繁中。畫面：首頁（建房／輸入房間碼加入／單人試玩加 bots）、
   大廳（房間碼大字、玩家列表、加機器親戚、快速/完整局切換、開始）、各回合畫面、揭曉畫面
   （完整台詞大字＋計分變化＋排行榜）、頒獎台（前三名＋稱號＋紅包雨 CSS 動畫＋分享戰績＋再來一局）。
   視覺：民國鵝城＋年節紅金、原創 CSS/SVG（火車、彈孔、紅包、鑼），不用任何電影劇照或演員肖像。
   WebAudio 合成音效（鑼/槍聲pop/金幣/鞭炮）＋靜音開關＋navigator.vibrate。
   App 內建瀏覽器置中提示卡（跳預設瀏覽器按鈕＋可關閉並記住）。localStorage 斷線重連。
   每 1 秒 poll，計時條平滑倒數（用伺服器 endsAt 校正）。
3. test.mjs：node 直接跑，mock KV（Map），import worker 模擬 fetch，
   跑完整一局（2 真人＋2 bots、6 回合、押注、頒獎、再來一局），assert 消毒與計分，印 PASS。
   注意 KV 是最終一致性：狀態讀寫要能容忍舊值（version 欄位，寫入帶 version+1，
   tick 推進需防重複計分——用 phaseId 標記已結算）。
4. deploy.mjs：比照既有專案模式（/opt/hatch/bin/cloudflare execute），
   worker 名 bullets-fly-party，KV namespace 同名，綁定 GAME_KV，上傳 index/style/app/data/worker
   （worker import data 的方式要能在部署的單檔 worker 裡成立：部署時把 data 內容內嵌或打包成多模組，
   自己選並在 README 說明；og 圖可略）。
5. README.md：玩法、部署、架構。公開文案不要提 AI 分工。

完成後回報：檔案清單、test 結果、你做的關鍵取捨、已知限制。不要部署、不要 git 操作，我來整合。
