# 表情小助手 MoodBuddy

![MoodBuddy](docs/screenshots/en-1.png)

**Chrome／Firefox 擴充功能 ＋ Windows 桌寵 · Chrome / Firefox extension + Windows desktop pet**

> 📖 **[教學 · Tutorial](docs/tutorial.md)**

頁面上出現 `{{得意}}` 這類表情標籤時，右下角的角色就換成那個表情。文字還在一個字一個字出來時，嘴巴會一開一合。
很適合搭配 AI 聊天網頁：叫 AI 在每則回覆最後加一個表情標籤，角色就會跟著換表情。

When a page shows a mood tag like `{{得意}}`, the character in the bottom-right corner switches to that expression. While text is still streaming in, its mouth moves.
Made for AI chat pages: ask the AI to end each reply with a mood tag, and the character reacts.

**任何 AI 聊天網頁都能用**：ChatGPT、Gemini、Claude、Grok、DeepSeek… 外掛只看網頁上有沒有 `{{表情}}`，不管是哪家 AI。名稱裡的 Claude Duet 是作者自己搭配的用法。（Windows 桌寵目前只支援 Claude Code。）
**Works with any AI chat site**: ChatGPT, Gemini, Claude, Grok, DeepSeek… The extension only looks for `{{mood}}` tags on the page, whichever AI wrote them. "Claude Duet" in the store name is just how the author uses it. (The Windows desktop pet currently supports Claude Code only.)

> 提示詞範例 · Prompt example：
> 「每則回覆的最後一行加上一個表情標籤，例如 `{{開心}}`，可用的有：平常、傲嬌哼、得意、生氣、害羞、驚訝、擔心提醒、開心、無奈、工作中、送達收件、等你拍板、出包了、發呆、打瞌睡。」
> "End every reply with one mood tag on its own line, e.g. `{{happy}}`. Available: normal, tsundere, smug, angry, shy, surprised, worried, happy, helpless, working, delivered, your call, oops, daydream, sleepy."
>
> 標籤用中文、英文、日文都可以（英文不分大小寫）· Tags work in Chinese, English or Japanese (English is case-insensitive).

---

## 我的用法 · How I use it

我搭配 **Claude Duet** 使用（在 Chrome 開 claude.ai 跟 Claude 聊天）。Claude 本身沒有桌寵模式，所以我做了這個：在 Claude 的設定（個人偏好）裡寫好「每則回覆最後加一個表情標籤」，回覆時右下角的角色就會跟著換表情，聊天比較有溫度。

I use it with **Claude Duet** (chatting with Claude on claude.ai in Chrome). Claude has no built-in desktop-pet mode, so I made one: I put "end every reply with a mood tag" in Claude's personal preferences, and the character in the corner reacts to each reply.

---

## 安裝 · Install

### Chrome

1. 下載這個 repo（Code → Download ZIP 後解壓縮），或到 [Releases](../../releases) 下載 Chrome 版 zip 解壓縮
   Download this repo (Code → Download ZIP, then unzip), or get the Chrome zip from [Releases](../../releases)
2. 網址列輸入 `chrome://extensions` · Open `chrome://extensions`
3. 右上角打開「開發人員模式」· Turn on **Developer mode** (top right)
4. 按「載入未封裝項目」，選 `extension` 資料夾 · Click **Load unpacked** and pick the `extension` folder
5. 建議把「表情小助手」釘選到工具列 · Pin it to the toolbar (puzzle icon)

改過程式或換過圖之後，在 `chrome://extensions` 按重新載入 (↻)，再重新整理網頁。
After changing code or images, click reload (↻) in `chrome://extensions`, then refresh the page.

### Firefox

- 從 Firefox 附加元件網站安裝（會自動更新）· Install from Firefox Add-ons (auto-updates)：
  https://addons.mozilla.org/firefox/addon/moodbuddy-for-claude-duet/
  （Mozilla 審核中，通過後才打得開 · under review; the page opens once approved）
- 從原始碼試用：先產生 Firefox 版（見下方），到 `about:debugging#/runtime/this-firefox` →「載入暫用附加元件」→ 選 `firefox/manifest.json`。關掉 Firefox 就會被移除。
  To try from source: build the Firefox version (below), open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → pick `firefox/manifest.json`. It is removed when Firefox closes.

---

## 怎麼用 · How it works

| | 中文 | English |
|---|---|---|
| 表情 Mood | 頁面上最新出現的 `{{名稱}}` 決定表情；不認識的名稱或缺圖時用「平常」。輸入框裡你自己打的字不算。 | The newest `{{name}}` on the page sets the mood. Unknown names or missing images fall back to 平常 (neutral). Text you are typing in input boxes is ignored. |
| 回到平常 Calm down | 文字停下來 30 秒後回到「平常」（角色不消失）；秒數可在設定頁改，0＝不回。 | 30 s after the text stops changing, it returns to 平常 (the character stays). Adjustable in Options; 0 = never. |
| 網址鎖定 URL lock | 某個網址第一次出現標籤時，角色從右下角浮出來（附小星星），並記住這個網址；之後在這個網址角色一直都在。沒出現過標籤的網址不顯示。 | The first time a URL shows a tag, the character floats in (with sparkles) and the URL is remembered; it then always shows there. URLs that never had a tag show nothing. |
| 位置 Position | 預設在視窗右下角。拖曳後放開就記住。基準點是右下角：X＝離右邊、Y＝離下面；設定頁可以看和改 X、Y。 | Starts at the bottom-right of the window. Drag to move; it is remembered on release. Origin is bottom-right: X = distance from the right edge, Y = from the bottom. View or edit X/Y in Options. |
| 隱藏 Hide | 滑鼠移上去右上角有 ×。 | Hover to show the × button. |
| 工具列小視窗 Popup | 總開關、大小（即時變化）、這個網站要不要顯示、解除網址鎖定。 | On/off, size (live), per-site toggle, unlock this URL. |
| 設定頁 Options | 網站清單、預設是否顯示、已鎖定網址、說話動畫、位置、回到平常秒數。 | Site list, default on/off, locked URLs, talking animation, position, calm-down seconds. |

---

## Windows 桌寵（Claude Code 用）· Windows desktop pet (for Claude Code)

瀏覽器外掛管網頁；Claude Code（CLI、Claude App 的 Code 分頁）沒有網頁可讀，所以另外做了一個 Windows 桌寵（`windows/`，C# / WPF）。它用 Claude Code 的 hook 拿到回覆裡的 `{{表情}}`，角色浮在螢幕右下角。
The extension covers web pages. Claude Code (CLI, the Code tab in the Claude app) has no page to read, so there is also a Windows desktop pet (`windows/`, C# / WPF). It gets the reply's `{{mood}}` through Claude Code hooks and floats at the bottom-right of the screen.

- 右鍵 →「設定…」：大小、位置（X／Y，基準點右下角）、**左鍵點兩下做什麼**（預設用 Chrome 開 claude.ai）、**只在特定 app 顯示**（預設 Claude）、一鍵安裝／移除 Claude Code hook。
  Right-click → Settings: size, position (X/Y from the bottom-right), **double-click action** (default: open claude.ai in Chrome), **show only in certain apps** (default: Claude), one-click install/remove of the Claude Code hooks.
- 送出問題 → 工作中；回覆完 → 回覆裡的表情；等你決定 → 等你拍板。
  Prompt sent → working; reply done → the reply's mood; waiting for you → 等你拍板 (your call).
- 不連網，只存表情名稱。· No network access; only the mood name is stored.

詳細步驟見 **[教學 · Tutorial](docs/tutorial.md)**。
Step-by-step: **[Tutorial](docs/tutorial.md)**.

```powershell
dotnet build windows/MoodBuddy.Desktop -c Release                     # 建置 · build（.NET 8 SDK）
dotnet run --project windows/MoodBuddy.Tests -- <MoodBuddy.exe 路徑>  # 測試 · tests
```

---

## 圖片 · Images

放在 `extension/images/`，**透明背景 PNG**。內附角色圖是用 ChatGPT 生成的，可以換成你自己的角色。
Put **transparent PNGs** in `extension/images/`. The bundled character was generated with ChatGPT; replace it with your own if you like.

| 檔名 File | 用途 Use |
|---|---|
| `<表情>.png` | 一般（閉嘴）· Normal (mouth closed) |
| `<表情>_open.png` | 張嘴，說話時輪流換；沒有就不動 · Mouth open, alternated while talking; optional |
| `發呆.png`／`發呆_open.png` | 閒置（平常、沒新動靜）1 分鐘後換這張，偶爾慢慢張嘴；已內附 · Idle after 1 min (mouth slowly opens now and then); included |
| `睡覺.png` | 5 分鐘後打瞌睡換這張，已內附；換成沒有這張圖時會用平常的圖點頭、頭上飄 Zzz · Dozing after 5 min; included — without it the neutral image nods with floating Zzz |

發呆、打瞌睡的秒數可以在設定頁改（0＝不要）；有新文字或新表情就馬上醒來。· Idle/doze delays are adjustable in settings (0 = off); any new text or mood wakes it up.

表情名稱 · Mood names（中文、英文、日文都能觸發同一張圖；英文不分大小寫，空白／底線／連字號都可以 · Chinese, English or Japanese all work; English is case-insensitive and ignores spaces, `_` and `-`）：

| 中文（檔名）· Chinese (file name) | 英文 · English | 也可以 · Also accepted | 日文 · 日本語 |
|---|---|---|---|
| 平常 | normal | neutral, calm | ふつう, 普通 |
| 傲嬌哼 | tsundere | hmph, pout | ツンデレ, ふん |
| 得意 | smug | proud | ドヤ顔, ドヤ |
| 生氣 | angry | mad | 怒り, おこ |
| 害羞 | shy | blush, embarrassed | 照れ, てれ |
| 驚訝 | surprised | shocked, wow | びっくり, 驚き |
| 擔心提醒 | worried | warning, reminder, concerned | 心配, 注意 |
| 開心 | happy | joy, glad | うれしい, 嬉しい, 楽しい |
| 無奈 | helpless | sigh, resigned | やれやれ, しょんぼり |
| 工作中 | working | busy, thinking | 作業中 |
| 送達收件 | delivered | done, finished | 完了, お届け |
| 等你拍板 | your call | decide, waiting | 判断待ち, 確認待ち |
| 出包了 | oops | error, failed | やらかし, しまった |
| 發呆 | daydream | spacing out, zoned out | ぼーっと, ぼんやり |
| 睡覺 | sleepy | 打瞌睡, 想睡, sleep, tired | うとうと, 眠い |

圖片檔名用中文或英文主要名稱都可以，例如 `開心.png` 或 `happy.png`（英文有空白的改底線：`your_call.png`）；兩個都有時用中文那張。· Image files can use the Chinese or the main English name, e.g. `開心.png` or `happy.png` (spaces become underscores: `your_call.png`); if both exist, the Chinese one wins.

**生圖提示詞 · Image prompt**（ChatGPT 等，換掉「開心」就能生其他表情 · swap "happy" for other moods）：

```
用這個角色（附上角色圖）畫「開心」的表情。
- 透明背景（去背 PNG），只有人物
- 構圖、大小、位置跟其他表情圖一致：頭頂到大腿、人物置中、直式（寬:高 約 0.92:1）
- 不要任何特效：不要文字、對話或思考泡泡、Zzz、星星閃光、汗滴、晃動線、怒氣符號
```

```
Draw this character (reference image attached) with a "happy" expression.
- Transparent background PNG, character only
- Same framing, size and position as the other expression images: head to thighs, centered, portrait (about 0.92:1)
- No effects at all: no text, speech or thought bubbles, Zzz, sparkles, sweat drops, motion lines or anger marks
```

特效不要畫在圖上：Zzz、說話時嘴巴開合、晃動都是外掛自己做的，圖上再有就會重複。張嘴版（`開心_open.png`）用同一段提示詞，加一句「嘴巴張開，其他完全一樣」。
Keep effects out of the image: the extension adds Zzz, talking and swaying itself, so drawn-in effects would double up. For the mouth-open version (`開心_open.png`), reuse the prompt and add "mouth open, everything else identical".


---

## 安全與隱私 · Privacy

- 權限只有 `storage` 加 content script；沒有 host 權限、tabs 權限、背景程式。
  Permissions: `storage` plus a content script only. No host permissions, no tabs permission, no background script.
- **不連網**：沒有 fetch／XHR／WebSocket，沒有任何外部網址；圖片從擴充功能本身讀。
  **No network access**: no fetch/XHR/WebSocket, no external URLs; images load from the extension itself.
- 只讀分頁上已顯示的文字；不點擊、不打字、不改網頁內容，只加一個浮動圖層（Shadow DOM）。
  Reads only text already shown in the tab. Never clicks, types or changes the page; it only adds one floating layer (Shadow DOM).
- 不儲存也不傳送頁面文字；目前表情只放在記憶體。
  Page text is never stored or sent. The current mood lives in memory only.
- 存起來的 · What is stored:
  - 跟瀏覽器帳號同步 · Synced with your browser account：開關、網站清單、說話動畫、回到平常秒數 · on/off, site list, talking animation, calm-down seconds
  - 只在這台電腦 · This computer only：位置、大小、出現過標籤的網址（最多 500 個）· position, size, URLs that showed a tag (max 500)
- 網站被關掉或總開關關掉時，連文字都不讀。
  When a site or the extension is turned off, it stops reading text entirely.

---

## 開發 · Development

程式只寫在 `extension/`（Chrome 版）。`firefox/` 由腳本產生，不要直接改。
Code lives only in `extension/` (Chrome). `firefox/` is generated — don't edit it by hand.

```powershell
node tools/build-firefox.mjs          # 產生 firefox/ · build firefox/
node tools/build-firefox.mjs --zip    # 另外打包兩個商店用的 zip 到 dist/ · also zip both store packages into dist/
node test/run-real-chrome.mjs         # Chrome 實測（會順便產生 Firefox 版）· real Chrome test (also builds Firefox)
node test/run-firefox.mjs             # Firefox 實測 · real Firefox test
```

測試用電腦上已裝的瀏覽器，開用完就丟的設定檔，不需要安裝任何套件（要有 Node.js）。
Tests drive the browsers already installed, with throwaway profiles. No packages to install (Node.js required).

---

## 授權 · License

MIT（見 · see [LICENSE](LICENSE)）
