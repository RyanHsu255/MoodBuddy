# 表情小助手 MoodBuddy（Chrome／Firefox 擴充功能）

> A tiny browser extension: when a page shows a mood tag like `{{得意}}`, a character in the bottom-right corner changes to that expression. Made for AI chat pages, where the assistant can end a reply with a mood tag. Reads only text already on screen, makes no network requests, stores no page text.

頁面上出現 `{{得意}}` 這類表情標籤時，右下角的角色圖就換成那個表情。
文字還在一個字一個字出來的時候，嘴巴會一開一合（用 `<表情>_open.png`）。

很適合搭配 AI 聊天網頁：叫 AI 在每則回覆最後加一個表情標籤（例如「回覆最後加上 `{{開心}}` 這類標籤，表示你的心情」），角色就會跟著換表情。

## 安裝

### Chrome（載入未封裝項目）

1. 下載這個 repo（綠色 Code 按鈕 → Download ZIP，解壓縮），或到 Releases 下載 Chrome 版 zip 解壓縮
2. Chrome 網址列輸入 `chrome://extensions`
3. 右上角打開「**開發人員模式**」
4. 按「**載入未封裝項目**」，選 `extension` 資料夾
5. 建議按工具列的拼圖圖示，把「表情小助手」釘選出來

改過程式或換過圖之後，回 `chrome://extensions` 按這個擴充功能的「重新載入」(↻)，再重新整理網頁。

### Firefox

- 上架到 Firefox 附加元件網站（addons.mozilla.org）後，直接從那裡安裝即可，會自動更新。
- 自己從原始碼試：先產生 Firefox 版（見下面），網址列輸入 `about:debugging#/runtime/this-firefox` →「**載入暫用附加元件…**」→ 選 `firefox\manifest.json`。這種方式關掉 Firefox 就會被移除。

## Firefox 版怎麼來的

程式只寫在 `extension\`（Chrome 版）。`firefox\` 是用腳本從它產生的，只改 manifest.json 裡 Firefox 要的地方（附加元件 ID、設定頁寫法、拿掉 Chrome 專用的 use_dynamic_url）。**不要直接改 `firefox\` 裡的檔案**，下次產生會被蓋掉。

```powershell
node tools\build-firefox.mjs          # 產生 firefox\
node tools\build-firefox.mjs --zip    # 另外打包成 dist\moodbuddy-firefox-<版本>.zip（送 Mozilla 簽署用）
```

跑 Chrome 測試時也會自動先產生一次，所以改完 Chrome 版、跑過測試，Firefox 版就跟著更新了。

## 圖片

放在 `extension\images\`，**透明背景（去背）的 PNG**。內附的角色圖是用 ChatGPT 生成的，可以換成你自己的角色。

| 檔名 | 用途 |
|---|---|
| `<表情>.png` | 一般（閉嘴） |
| `<表情>_open.png` | 張嘴。文字還在出來時跟閉嘴輪流換；沒有這張就不動 |

表情名稱：平常、傲嬌哼、得意、生氣、害羞、驚訝、擔心提醒、開心、無奈、工作中、送達收件、等你拍板、出包了

內附的圖：13 個表情都有閉嘴圖；害羞、驚訝、開心、等你拍板沒有 `_open`（說話時嘴巴不動）。設定頁下方會列出每個表情有沒有圖。

## 怎麼用

- 頁面上最新出現的 `{{名稱}}` 決定表情。不認識的名稱、或缺圖時，用「平常」。
- 輸入框、可編輯區（你自己正在打的字）裡的標籤不算。
- **回到平常**：換成某個表情後，頁面文字停下來 30 秒就回到「平常」（角色不會消失）。文字還在出來時會一直重新計時，不會講到一半變回去。秒數在設定頁改（0＝不回）。
- **網址鎖定**：某個網址第一次出現 `{{…}}` 標籤時，角色從右下角慢慢浮出來，並記住這個網址。之後打開這個網址角色就一直在，不會自己消失（頁面上沒標籤時顯示「平常」）。沒出現過標籤的網址不會出現角色。
  - 網址只看到路徑為止（`?` 和 `#` 後面不算）。聊天網站換對話（網址變了但沒重新載入）也會跟著判斷。
  - 浮出來時右下角會冒幾顆小星星閃一下就消失（只有出場那次）。
  - 工具列小視窗可以「解除這個網址的鎖定」；設定頁可以看鎖了幾個、全部清除。
- **位置**：第一次出現在瀏覽器視窗右下角。拖曳圖片可以移動，放開就記住（所有網站共用）。基準點是視窗右下角：X＝離右邊多遠、Y＝離下面多遠，視窗縮放後還是貼著右下角那一側。設定頁看得到上次存的 X、Y，可以直接改數字；工具列小視窗也會顯示。「把位置放回右下角」回到預設的 24、24。
- 滑鼠移上去右上角有 × 可以隱藏（這個分頁重新整理前不顯示，或從工具列小視窗按「重新顯示」）。
- 工具列小視窗：總開關、大小（拖滑桿即時變化）、這個網站要不要顯示。
- 設定頁（小視窗下方連結，或擴充功能的「選項」）：網站清單、不在清單裡的網站要不要顯示、已鎖定網址、說話動畫開關、位置、回到平常的秒數。

## 安全與隱私

- 權限只有 `storage`，加上在網頁放 content script。沒有 host 權限、沒有 tabs 權限、沒有背景程式。
- **不連網**：程式裡沒有 fetch／XHR／WebSocket，也沒有任何外部網址。圖片是從擴充功能資料夾本身讀。
- 只讀分頁上已顯示的文字；不點擊、不打字、不開分頁、不改網頁內容，只在頁面上加一個浮動圖層（Shadow DOM，跟頁面樣式隔開）。
- 不儲存也不傳送頁面文字。「目前表情名稱」只放在記憶體。
- 存起來的：
  - 跟瀏覽器帳號同步：開關、網站清單、說話動畫、回到平常的秒數
  - 只存在這台電腦：位置、大小、出現過標籤的網址（最多 500 個，舊的自動刪）
- 網站被關掉或總開關關掉時，連文字都不讀（監看直接停止）。

## 測試

`test\test.html` 是含標籤的測試頁。兩支測試腳本都是用電腦上已經裝好的瀏覽器、開一個用完就丟的設定檔，真的載入擴充功能跑一輪，不用安裝任何套件（需要 Node.js）：

```powershell
node test\run-real-chrome.mjs     # Chrome（也會順便產生 Firefox 版）
node test\run-firefox.mjs         # Firefox
```

用自己的 Chrome 直接開 `test.html` 測的話，要在 `chrome://extensions` → 表情小助手 → 詳細資料 → 打開「允許存取檔案網址」。

## 授權

MIT（見 [LICENSE](LICENSE)）。
