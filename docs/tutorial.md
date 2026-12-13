# 教學 · Tutorial

讓 Claude 回覆時，角色跟著換表情。分成兩種用法，選一種或兩種都用：
Make a character react to Claude's replies. Two ways — use either or both:

| | 瀏覽器外掛 · Browser extension | Windows 桌寵 · Windows desktop pet |
|---|---|---|
| 適合 · For | claude.ai 網頁聊天（例如 Claude Duet）· Chatting on claude.ai | Claude Code（CLI、Claude App 的 Code 分頁）· Claude Code (CLI, Code tab in the Claude app) |
| 怎麼拿到表情 · How it gets the mood | 讀網頁上的 `{{表情}}` · Reads `{{mood}}` on the page | Claude Code 的 hook · Claude Code hooks |
| 角色在哪 · Where it shows | 瀏覽器視窗右下角 · Bottom-right of the browser | 螢幕右下角，浮在所有視窗上 · Bottom-right of the screen, above all windows |

---

## 第 1 步：叫 Claude 加表情標籤 · Step 1: Ask Claude for mood tags

兩種用法都需要 Claude 在回覆最後加一個 `{{表情}}`。把下面這段話貼到對的地方：
Both ways need Claude to end each reply with a `{{mood}}` tag. Paste this text in the right place:

```
每則回覆的最後一行加上一個表情標籤，表示你現在的心情，例如 {{開心}}。
可用的有：平常、傲嬌哼、得意、生氣、害羞、驚訝、擔心提醒、開心、無奈、工作中、送達收件、等你拍板、出包了、發呆、打瞌睡。
```

英文版（給英文對話用；中英標籤都認得，英文不分大小寫）· English version (Chinese and English tags both work):

```
End every reply with one mood tag on its own line, e.g. {{happy}}.
Available: normal, tsundere, smug, angry, shy, surprised, worried, happy, helpless, working, delivered, your call, oops, daydream, sleepy.
```

日本語版 · Japanese version:

```
毎回の返信の最後の行に、今の気持ちを表す表情タグを1つ付けてください。例：{{うれしい}}
使えるタグ：ふつう、ツンデレ、ドヤ顔、怒り、照れ、びっくり、心配、うれしい、やれやれ、作業中、完了、判断待ち、やらかし、ぼーっと、うとうと
```

完整對照表見 README 的「圖片 · Images」段 · Full name list: see the *Images* section of the README.

- **任何 AI 聊天網頁**（ChatGPT、Gemini、Claude、Grok…）：貼到那家 AI 的「自訂指示／個人化／個人偏好」設定裡（每個對話都會套用；位置各家不同，通常在設定頁）。外掛不管是哪家 AI，只看網頁上有沒有 `{{表情}}`。
  **Any AI chat site** (ChatGPT, Gemini, Claude, Grok…): paste it into that AI's *custom instructions / personalization / personal preferences* (usually in Settings). The extension works with any AI — it only looks for `{{mood}}` on the page.
- **claude.ai 網頁**：設定 → 個人資料 →「個人偏好」（每個對話都會套用）。
  **claude.ai**: Settings → Profile → *Personal preferences* (applies to every chat).
- **Claude Code**：貼到 `~/.claude/CLAUDE.md`（所有專案）或專案裡的 `CLAUDE.md`。桌寵設定頁的「複製提示詞」按鈕會幫你複製。
  **Claude Code**: put it in `~/.claude/CLAUDE.md` (all projects) or a project's `CLAUDE.md`. The desktop pet's *Copy prompt* button copies it for you.

---

## 第 2 步 A：瀏覽器外掛 · Step 2A: Browser extension

1. 到 [Releases](../../../releases) 下載 `moodbuddy-chrome-*.zip`，解壓縮到一個不會刪掉的地方。
   Download `moodbuddy-chrome-*.zip` from [Releases](../../../releases) and unzip it somewhere permanent.
2. Chrome 網址列輸入 `chrome://extensions`，打開右上角「開發人員模式」。
   Open `chrome://extensions` and turn on **Developer mode**.
3. 按「載入未封裝項目」，選剛剛解壓的資料夾（裡面有 `manifest.json` 的那層）。
   Click **Load unpacked** and pick the unzipped folder (the one containing `manifest.json`).
4. 打開 claude.ai 聊一句。回覆最後出現 `{{開心}}` 時，角色會從右下角浮出來。
   Chat on claude.ai. When a reply ends with `{{開心}}`, the character floats in from the corner.

小技巧 · Tips
- 拖曳角色可以換位置，會記住。工具列的小視窗可以調大小、關掉某個網站。
  Drag the character to move it (remembered). The toolbar popup sets size and per-site on/off.
- Firefox：從 [Firefox 附加元件網站](https://addons.mozilla.org/firefox/addon/moodbuddy-for-claude-duet/) 安裝。
  Firefox: install from [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/moodbuddy-for-claude-duet/).

---

## 第 2 步 B：Windows 桌寵 · Step 2B: Windows desktop pet

需要 Windows 10/11 和 [.NET 8 桌面執行階段](https://dotnet.microsoft.com/download/dotnet/8.0)（Desktop Runtime）。
Requires Windows 10/11 and the [.NET 8 Desktop Runtime](https://dotnet.microsoft.com/download/dotnet/8.0).

1. 到 [Releases](../../../releases) 下載 `MoodBuddy-windows-*.zip`，解壓縮到固定的地方（例如 `C:\Apps\MoodBuddy`）。之後不要搬，hook 會記這個路徑。
   Download `MoodBuddy-windows-*.zip` and unzip it to a fixed place (e.g. `C:\Apps\MoodBuddy`). Don't move it later — the hooks remember this path.
2. 執行 `MoodBuddy.exe`。角色出現在螢幕右下角，系統匣（右下角時鐘旁）也有一個圖示。
   Run `MoodBuddy.exe`. The character appears bottom-right, plus a tray icon near the clock.
3. 在角色上按右鍵 →「設定…」→「安裝到 Claude Code」。這會在 `~/.claude/settings.json` 加三個 hook（原本的設定不動，會先備份）。
   Right-click the character → *設定…* (Settings) → *安裝到 Claude Code* (Install). This adds three hooks to `~/.claude/settings.json` (your other settings stay; a backup is made first).
4. 重開 Claude Code 對話，問它一個問題：
   Restart your Claude Code session and ask something:
   - 送出問題 → 角色變「工作中」· You send a prompt → 工作中 (working)
   - 回覆完 → 換成回覆裡的 `{{表情}}`，嘴巴動一下 · Reply finished → the reply's `{{mood}}`, mouth moves briefly
   - Claude 在等你決定（要權限）→「等你拍板」· Claude waits for your decision → 等你拍板 (your call)
   - 過 30 秒回到「平常」· Back to 平常 (neutral) after 30 s

### 桌寵設定 · Pet settings

右鍵 →「設定…」，改了馬上生效 · Right-click → Settings; changes apply instantly：

| 設定 · Setting | 說明 · Description |
|---|---|
| 大小、位置 · Size, position | 位置基準點是螢幕右下角：X＝離右邊、Y＝離下面。拖曳角色放開就會存。· Origin is the bottom-right corner: X = from the right, Y = from the bottom. Dragging saves it. |
| 左鍵點兩下 · Double-click | 預設用 Chrome 開 `https://claude.ai/messages`；可改成別的網址、執行程式（例如 .bat），或不做事。· Default opens `https://claude.ai/messages` in Chrome; or another URL, a program (e.g. a .bat), or nothing. |
| 只在特定 app 顯示 · Only in certain apps | 預設只在 Claude App，或標題含「Claude」的視窗（例如 Chrome 開 claude.ai）是前景時出現。終端機跑 Claude Code 可以加 `WindowsTerminal`。設定頁會顯示剛才的前景視窗名稱，照抄就好。· By default it shows only when the Claude app, or a window whose title contains "Claude", is in front. Add `WindowsTerminal` for Claude Code in a terminal. The settings page shows the last foreground window's name for easy copying. |
| 自動打開 · Auto start | Claude Code 開始工作時，桌寵沒開就自動打開。· Opens the pet automatically when Claude Code starts working. |

---

## 換成自己的角色 · Use your own character

準備透明背景 PNG，檔名用表情名稱，中文或英文都可以（`開心.png` 或 `happy.png`，兩個都有時用中文那張）：
Prepare transparent PNGs named after the moods, in Chinese or English (`開心.png` or `happy.png`; the Chinese one wins if both exist):

- `平常.png`、`開心.png`… 一般（閉嘴）· normal (mouth closed)
- `平常_open.png`… 張嘴（選用，有的話說話時會一開一合）· mouth open (optional, used for talking)

放到 · Put them in：
- 外掛 · Extension：`extension/images/`（改完到 `chrome://extensions` 按重新載入 · then reload in `chrome://extensions`）
- 桌寵 · Desktop pet：`MoodBuddy.exe` 旁邊的 `images\`（改完重開桌寵 · then restart the pet）

用 AI 生圖的話，可以用這段提示詞（換掉「開心」就能生其他表情）· Image prompt for ChatGPT etc.:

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

```
このキャラクター（参考画像を添付）で「うれしい」表情を描いてください。
- 透過背景のPNG、キャラクターのみ
- ほかの表情画像と同じ構図・大きさ・位置：頭から太ももまで、中央、縦長（約 0.92:1）
- エフェクトは一切なし：文字、吹き出し、Zzz、キラキラ、汗、動きの線、怒りマークを描かない
```

特效不要畫在圖上：Zzz、說話時嘴巴開合、晃動都是外掛自己做的，圖上再有就會重複。張嘴版（`開心_open.png`）用同一段提示詞，加一句「嘴巴張開，其他完全一樣」。
Keep effects out of the image: the extension adds Zzz, talking and swaying itself, so drawn-in effects would double up. For the mouth-open version (`開心_open.png`), reuse the prompt and add "mouth open, everything else identical".

缺圖的表情會用「平常」。最少只要一張 `平常.png` 就能動。
Missing moods fall back to 平常. A single `平常.png` is enough to start.

---

## 常見問題 · FAQ

**角色沒出現 · The character doesn't show**
- 外掛：這個網址出現過 `{{…}}` 標籤才會出現。確認 Claude 真的有加標籤，或工具列小視窗裡這個網站是開的。
  Extension: it appears only after a URL has shown a `{{…}}` tag. Check that Claude actually adds the tag and that the site is on in the popup.
- 桌寵：檢查「只在特定 app 顯示」的規則；系統匣圖示右鍵 →「顯示」。
  Pet: check the *only in certain apps* rules; tray icon → *顯示* (Show).

**表情沒換 · The mood doesn't change**
- 桌寵：設定頁要顯示「✔ 已安裝」，而且 Claude Code 對話要在安裝後重開。
  Pet: the settings page should say *✔ 已安裝* (installed), and the Claude Code session must be restarted after installing.

**會不會讀我的對話？· Does it read my conversations?**
- 外掛只讀分頁上已顯示的文字找標籤，不存、不傳；不連網。
  The extension only scans text already on the page for tags; nothing is stored or sent, no network access.
- 桌寵只在回覆結束時看最後一則回覆裡的標籤，只存表情名稱，不連網。
  The pet only looks for a tag in the last reply when it finishes; it stores just the mood name, no network access.

**怎麼移除 · How to uninstall**
- 外掛：`chrome://extensions` 移除。· Extension: remove it in `chrome://extensions`.
- 桌寵：設定頁按「移除」拿掉 hook，結束程式，刪掉資料夾。設定在 `%LOCALAPPDATA%\MoodBuddy`。
  Pet: click *移除* (Remove) in settings to remove the hooks, quit, delete the folder. Settings live in `%LOCALAPPDATA%\MoodBuddy`.
