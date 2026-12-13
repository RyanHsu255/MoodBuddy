// 用本機的 Chrome（不安裝任何東西）開一個用完即丟的設定檔，真的載入未封裝擴充功能，
// 打開 test.html 測試。用法：node run-real-chrome.mjs <暫存資料夾>
import { spawn, execFileSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// 每次測 Chrome 版時順便重新產生 Firefox 版，兩邊永遠同一份程式
execFileSync(process.execPath, [path.join(here, "..", "tools", "build-firefox.mjs")], { stdio: "inherit" });
const tmp = process.argv[2] || fs.mkdtempSync(path.join(process.env.TEMP, "moodbuddy-"));
const chrome = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";

// 測試用擴充功能複本：拿掉 害羞.png，測缺圖時改用 平常
const extCopy = path.join(tmp, "ext");
fs.rmSync(extCopy, { recursive: true, force: true });
fs.cpSync(path.join(here, "..", "extension"), extCopy, { recursive: true });
fs.rmSync(path.join(extCopy, "images", "害羞.png"));
// 英文圖檔名：生氣 只有英文檔（angry.png）；得意 中英都有（中文優先）
fs.renameSync(path.join(extCopy, "images", "生氣.png"), path.join(extCopy, "images", "angry.png"));
fs.renameSync(path.join(extCopy, "images", "生氣_open.png"), path.join(extCopy, "images", "angry_open.png"));
fs.copyFileSync(path.join(extCopy, "images", "平常.png"), path.join(extCopy, "images", "smug.png"));

const profileDir = path.join(tmp, "profile-" + Date.now()); // 每次用全新的設定檔

// 本機 http 伺服器放測試頁
const server = http.createServer((req, res) => {
  const f = path.join(here, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!f.startsWith(here) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const headers = { "content-type": "text/html; charset=utf-8" };
  // csp.html：模擬很嚴格的網站（不准 inline style、圖片只准同網站）
  if (f.endsWith("csp.html")) headers["content-security-policy"] = "default-src 'none'; style-src 'self'; img-src 'self'; script-src 'self'";
  res.writeHead(200, headers);
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const pageUrl = `http://127.0.0.1:${server.address().port}/test.html`;

const proc = spawn(chrome, [
  "--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging",
  `--user-data-dir=${profileDir}`, "--no-first-run", "--no-default-browser-check",
  "--window-size=1000,700", "about:blank"
], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });

let nextId = 1, buf = "";
const waiting = new Map(), events = [];
proc.stdio[4].on("data", (d) => {
  buf += d.toString("utf8");
  let i;
  while ((i = buf.indexOf("\0")) >= 0) {
    const msg = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
    else events.push(msg);
  }
});
function send(method, params = {}, sessionId) {
  const id = nextId++;
  proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  return new Promise((res, rej) => { const t = setTimeout(() => { waiting.delete(id); rej(new Error(method + ": 15 秒沒回應")); }, 15000); waiting.set(id, (m) => { clearTimeout(t); m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result); }); });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
function check(name, ok, detail = "") { results.push({ name, ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }

async function openTab(url) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  await send("Runtime.enable", {}, sessionId);
  return { targetId, sessionId };
}

// 讀浮動圖（closed shadow root 要用 DOM.getDocument pierce 才看得到）
async function overlay(sessionId) {
  const { root } = await send("DOM.getDocument", { depth: -1, pierce: true }, sessionId);
  let hostNode = null, img = null;
  (function walk(n, inHost) {
    if (n.nodeName === "MOODBUDDY-OVERLAY") { hostNode = n; inHost = true; }
    if (inHost && n.nodeName === "IMG") img = n;
    for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) walk(c, inHost);
  })(root, false);
  if (!hostNode) return null;
  const a = {};
  for (let i = 0; img && i < img.attributes.length; i += 2) a[img.attributes[i]] = img.attributes[i + 1];
  return { mood: a["data-mood"], stage: a["data-stage"], src: a.src || "", style: a.style || "" };
}
async function sparkCount(sessionId) {
  const { root } = await send("DOM.getDocument", { depth: -1, pierce: true }, sessionId);
  let n = 0;
  (function walk(x) { if (x.attributes && x.attributes.includes("class") && x.attributes[x.attributes.indexOf("class") + 1] === "spark") n++; for (const c of [...(x.children || []), ...(x.shadowRoots || [])]) walk(c); })(root);
  return n;
}
async function boxOpacity(sessionId) {
  const { root } = await send("DOM.getDocument", { depth: -1, pierce: true }, sessionId);
  let boxId = null;
  (function walk(n) { if (n.attributes && n.attributes.includes("class") && n.attributes[n.attributes.indexOf("class") + 1].startsWith("box")) boxId = n.nodeId; for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) walk(c); })(root);
  if (!boxId) return null;
  const { object } = await send("DOM.resolveNode", { nodeId: boxId }, sessionId);
  const r = await send("Runtime.callFunctionOn", { objectId: object.objectId, functionDeclaration: "function(){ return +getComputedStyle(this).opacity; }", returnByValue: true }, sessionId);
  return r.result.value;
}
async function boxRect(sessionId) {
  const { root } = await send("DOM.getDocument", { depth: -1, pierce: true }, sessionId);
  let boxId = null;
  (function walk(n) { if (n.attributes && n.attributes.includes("class") && n.attributes[n.attributes.indexOf("class") + 1].startsWith("box")) boxId = n.nodeId; for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) walk(c); })(root);
  if (!boxId) return null;
  const { object } = await send("DOM.resolveNode", { nodeId: boxId }, sessionId);
  const r = await send("Runtime.callFunctionOn", { objectId: object.objectId, functionDeclaration: "function(){ const b = this.getBoundingClientRect(); const d = document.documentElement; return { right: d.clientWidth - b.right, bottom: d.clientHeight - b.bottom }; }", returnByValue: true }, sessionId);
  return r.result.value;
}
// 讀浮動圖裡某個元素的 part 屬性、數某個 part 有幾個
async function partOf(sessionId, first) {
  const { root } = await send("DOM.getDocument", { depth: -1, pierce: true }, sessionId);
  let v = "";
  (function walk(n) { if (n.attributes) { const i = n.attributes.indexOf("part"); if (i >= 0 && n.attributes[i + 1].split(" ")[0] === first) v = n.attributes[i + 1]; } for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) walk(c); })(root);
  return v;
}
async function countPart(sessionId, name) {
  const { root } = await send("DOM.getDocument", { depth: -1, pierce: true }, sessionId);
  let c = 0;
  (function walk(n) { if (n.attributes) { const i = n.attributes.indexOf("part"); if (i >= 0 && n.attributes[i + 1].split(" ").includes(name)) c++; } for (const x of [...(n.children || []), ...(n.shadowRoots || [])]) walk(x); })(root);
  return c;
}
// 讀浮動圖 <img> 的計算後樣式（closed shadow 也讀得到）
async function imgStyle(sessionId, props) {
  const { root } = await send("DOM.getDocument", { depth: -1, pierce: true }, sessionId);
  let id = null;
  (function walk(n, inHost) {
    if (n.nodeName === "MOODBUDDY-OVERLAY") inHost = true;
    if (inHost && n.nodeName === "IMG") id = n.nodeId;
    for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) walk(c, inHost);
  })(root, false);
  if (!id) return null;
  await send("CSS.enable", {}, sessionId).catch(() => {});
  const { computedStyle } = await send("CSS.getComputedStyleForNode", { nodeId: id }, sessionId);
  const out = {};
  for (const p of props) out[p] = (computedStyle.find((x) => x.name === p) || {}).value;
  return out;
}
async function evalIn(sessionId, expr) {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
  return r.result.value;
}
async function shot(sessionId, name) {
  const { data } = await send("Page.captureScreenshot", { format: "png" }, sessionId);
  const f = path.join(tmp, name + ".png");
  fs.writeFileSync(f, Buffer.from(data, "base64"));
  return f;
}

try {
  const { id: extId } = await send("Extensions.loadUnpacked", { path: extCopy });
  check("載入未封裝擴充功能", !!extId, extId);

  const page = await openTab();
  const S = page.sessionId;
  await send("Network.enable", {}, S);
  await send("Page.navigate", { url: pageUrl }, S);
  await sleep(1500);

  let o = await overlay(S);
  check("浮動圖出現、初始表情＝開心（輸入框裡的 {{生氣}} 不算）", o && o.mood === "開心", JSON.stringify(o));
  const shots = [await shot(S, "1-開心")];

  const step = async (js, want, label, wantStage) => {
    await evalIn(S, js);
    await sleep(700);
    o = await overlay(S);
    check(label, o && o.mood === want && (!wantStage || o.stage === wantStage), JSON.stringify(o));
  };
  await step(`__test.add("回覆……{{得意}}")`, "得意", "新訊息 {{得意}} → 得意");
  shots.push(await shot(S, "2-得意"));
  await step(`__test.add("{{亂寫}}")`, "平常", "不認識的 {{亂寫}} → 平常");
  // 英文名稱：不分大小寫，空白／底線／連字號都可以
  await step(`__test.add("Done! {{Happy}}")`, "開心", "英文 {{Happy}} → 開心");
  await step(`__test.add("{{your call}}")`, "等你拍板", "英文 {{your call}}（有空白）→ 等你拍板");
  await step(`__test.add("{{OOPS}}")`, "出包了", "英文 {{OOPS}}（全大寫）→ 出包了");
  await step(`__test.add("{{tsundere}}")`, "傲嬌哼", "英文 {{tsundere}} → 傲嬌哼");
  await step(`__test.add("完了です {{ドヤ顔}}")`, "得意", "日文 {{ドヤ顔}} → 得意");
  await step(`__test.add("zzz {{sleepy}}")`, "睡覺", "{{sleepy}} → 睡覺");
  await step(`__test.add("好睏 {{打瞌睡}}")`, "睡覺", "{{打瞌睡}} → 睡覺");
  check("{{打瞌睡}} 標籤也會點頭、飄 Zzz（不另外晃）", (await countPart(S, "zzz")) === 3 && (await partOf(S, "img")).includes("sleep") && !(await partOf(S, "img")).includes("calm"), "zzz=" + (await countPart(S, "zzz")));
  await step(`__test.add("{{ぼーっと}}")`, "發呆", "{{ぼーっと}} → 發呆（Zzz 消失）");
  check("換成別的表情 → Zzz 消失", (await countPart(S, "zzz")) === 0);
  await step(`document.getElementById("split").click()`, "驚訝", "拆在好幾個元素裡的標籤 → 驚訝");
  await step(`__test.add("{{angry}}")`, "生氣", "只有英文檔名 angry.png → 生氣");
  o = await overlay(S);
  check("只有英文圖檔 → 用 angry.png", o && o.stage === "main" && /\/angry(_open)?\.png$/.test(o.src), JSON.stringify(o));
  await step(`__test.add("{{得意}}")`, "得意", "中英檔名都有 → 得意");
  o = await overlay(S);
  check("中英圖檔都有 → 中文優先（得意.png）", o && o.src.includes(encodeURIComponent("得意")) && !o.src.includes("smug"), JSON.stringify(o));

  await step(`document.getElementById("stream").click(); new Promise(r=>setTimeout(r,1200))`, "出包了", "一個字一個字打出來 → 出包了");
  await step(`__test.add("{{害羞}}")`, "害羞", "缺圖的 害羞 → 改顯示 平常.png", "fallback");
  await step(`__test.add("{{ 工作中 }}")`, "工作中", "標籤裡有空白 {{ 工作中 }} → 工作中");
  // 說話動畫：{{得意}} 之後文字繼續一個字一個字出來 → 嘴巴開合；停下來 → 閉嘴
  await evalIn(S, `(() => { const d = __test.add("{{得意}} "); const t = document.createTextNode(""); d.appendChild(t);
    const s = "接著繼續說很多話，一個字一個字慢慢出來，看嘴巴有沒有動。"; let i = 0;
    const id = setInterval(() => { t.data = s.slice(0, ++i); if (i >= s.length) clearInterval(id); }, 50); })()`);
  const frames = [];
  for (let k = 0; k < 14; k++) { await sleep(100); const f = await overlay(S); frames.push(f && f.src.includes("_open") ? "開" : "閉"); }
  await sleep(1500);
  const after = await overlay(S);
  check("文字串流時嘴巴開合（得意_open.png）", frames.includes("開") && frames.includes("閉"), frames.join(""));
  check("文字停了 → 閉嘴、表情＝得意", after && after.mood === "得意" && !after.src.includes("_open"), JSON.stringify(after));
  shots.push(await shot(S, "2b-得意閉嘴"));
  await step(`__test.add("{{工作中}}")`, "工作中", "回到 工作中");
  // 沒有新標籤：文字一直在跑也不開口
  await sleep(2500);
  await evalIn(S, `(() => { const d = __test.add(""); const t = document.createTextNode(""); d.appendChild(t);
    const s = "這段沒有表情標籤，只是一般文字一個字一個字慢慢出來，嘴巴不該動。"; let i = 0;
    const id = setInterval(() => { t.data = s.slice(0, ++i); if (i >= s.length) clearInterval(id); }, 50); })()`);
  const quiet = [];
  for (let k = 0; k < 14; k++) { await sleep(100); const f = await overlay(S); quiet.push(f && f.src.includes("_open") ? "開" : "閉"); }
  check("文字在跑但沒有新標籤 → 不開口", !quiet.includes("開"), quiet.join(""));
  await sleep(1000);

  check("頁面的全域 img 樣式沒有影響浮動圖", !/border|red/.test(o.style), o.style);
  const pageTextUnchanged = await evalIn(S, `document.getElementById("log").children.length`);
  check("頁面內容只多了自己加的訊息（擴充功能沒改內容）", pageTextUnchanged === 20, "訊息數 " + pageTextUnchanged);

  // 用設定頁改設定（擴充功能自己的頁面才有 chrome.storage）
  const opt = await openTab();
  await send("Page.navigate", { url: `chrome-extension://${extId}/options.html` }, opt.sessionId);
  await sleep(800);
  await send("Target.activateTarget", { targetId: page.targetId }); // 測試頁放回前景（背景分頁的計時器會被放慢）
  await evalIn(opt.sessionId, `chrome.storage.local.set({ size: 260 })`);
  await sleep(500);
  o = await overlay(S);
  check("大小設定 260 → 圖寬 260px", o && /width:\s*260px/.test(o.style), o && o.style);
  // 像真人一樣拖設定頁的尺寸滑桿：來回拖很多格，每一格都要即時套用
  const slideTo = (v) => evalIn(opt.sessionId, `(() => { const r = document.getElementById("size"); r.value = "${v}"; r.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  for (let round = 0; round < 3; round++) {
    for (let v = 100; v <= 400; v += 10) { await slideTo(v); await sleep(15); }
    for (let v = 400; v >= 100; v -= 10) { await slideTo(v); await sleep(15); }
  }
  await slideTo(220); await sleep(500);
  o = await overlay(S);
  check("連續拖尺寸滑桿（約 190 格）後停在 220 → 圖寬即時變 220px", o && /width:\s*220px/.test(o.style), o && o.style);
  await slideTo(300); await sleep(300);
  o = await overlay(S);
  check("再拖一格到 300 → 300ms 內就變", o && /width:\s*300px/.test(o.style), o && o.style);
  const lastErr = await evalIn(opt.sessionId, `new Promise(r => chrome.storage.sync.set({ zzProbe: 1 }, () => r(chrome.runtime.lastError ? chrome.runtime.lastError.message : "ok")))`);
  check("之後一般設定還寫得進去（沒有被寫入次數上限卡住）", lastErr === "ok", lastErr);
  await evalIn(opt.sessionId, `chrome.storage.sync.remove("zzProbe")`);
  await evalIn(opt.sessionId, `chrome.storage.sync.set({ sites: { "127.0.0.1": false } })`);
  await sleep(1000);
  o = await overlay(S);
  check("網站清單把 127.0.0.1 關掉 → 浮動圖移除", o === null);
  await evalIn(S, `__test.add("{{開心}}")`);
  await sleep(500);
  check("關掉時不再讀標籤（仍然沒有浮動圖）", (await overlay(S)) === null);
  await evalIn(opt.sessionId, `chrome.storage.sync.set({ sites: { "127.0.0.1": true } })`);
  await sleep(600);
  o = await overlay(S);
  check("再打開 → 浮動圖回來，表情＝頁面上最後一個標籤（開心）", o && o.mood === "開心", JSON.stringify(o));
  await evalIn(opt.sessionId, `chrome.storage.sync.set({ enabled: false })`);
  await sleep(1000);
  check("總開關關掉 → 浮動圖移除", (await overlay(S)) === null);
  await evalIn(opt.sessionId, `chrome.storage.sync.set({ enabled: true }).then(() => chrome.storage.local.set({ size: 180 }))`);
  await sleep(600);

  // 單頁應用換網址（不重新載入）：新網址還沒出現過標籤 → 收起來；出現標籤 → 鎖定、浮出來；回到舊網址 → 顯示
  await evalIn(S, `history.pushState({}, "", "/chat-b")`);
  await sleep(2000);
  check("換到沒出現過標籤的網址（不重新載入）→ 角色收起來", (await overlay(S)) === null);
  await evalIn(S, `__test.add("新對話 {{得意}}")`);
  const ops = [], sparks = [];
  for (let k = 0; k < 14; k++) { await sleep(70); ops.push(await boxOpacity(S)); sparks.push(await sparkCount(S)); if (k === 5) shots.push(await shot(S, "2c-出場星星")); }
  const mid = ops.filter((v) => v != null && v > 0.03 && v < 0.97);
  check("出現第一個標籤 → 慢慢浮出來（透明度有中間值）", mid.length >= 2 && ops[ops.length - 1] === 1, ops.map((v) => v == null ? "-" : v.toFixed(2)).join(" "));
  check("出場時角落冒小星星", Math.max(...sparks) >= 5, sparks.join(" "));
  await sleep(1500);
  check("小星星閃完就消失", (await sparkCount(S)) === 0);
  await evalIn(S, `__test.add("{{生氣}}")`);
  const sp2 = [];
  for (let k = 0; k < 8; k++) { await sleep(100); sp2.push(await sparkCount(S)); }
  check("已經在畫面上時換表情 → 不會再閃", sp2.every((v) => v === 0), sp2.join(" "));
  await evalIn(S, `__test.add("{{得意}}")`);
  await sleep(500);
  o = await overlay(S);
  check("浮出來的表情＝得意", o && o.mood === "得意", JSON.stringify(o));
  await evalIn(S, `history.pushState({}, "", "/test.html")`);
  await sleep(2000);
  check("回到已鎖定的網址 → 角色在", (await overlay(S)) !== null);

  // 拖曳：滑鼠拖 150px，左移上移
  o = await overlay(S);
  const box = await evalIn(S, `(() => { const r = document.querySelector("moodbuddy-overlay"); return !!r; })()`);
  const { root } = await send("DOM.getDocument", { depth: -1, pierce: true }, S);
  let boxId = null;
  (function walk(n) { if (n.attributes && n.attributes.includes("class") && n.attributes[n.attributes.indexOf("class") + 1].startsWith("box")) boxId = n.nodeId; for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) walk(c); })(root);
  const { model } = await send("DOM.getBoxModel", { nodeId: boxId }, S);
  const [x1, y1, , , x3, y3] = model.border;
  const cx = (x1 + x3) / 2, cy = (y1 + y3) / 2;
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: cx, y: cy, button: "left", clickCount: 1 }, S);
  for (let k = 1; k <= 5; k++) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cx - 30 * k, y: cy - 30 * k, button: "left", buttons: 1 }, S);
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: cx - 150, y: cy - 150, button: "left", clickCount: 1 }, S);
  await sleep(400);
  const saved = await evalIn(opt.sessionId, `chrome.storage.local.get("position").then(x => x.position)`);
  check("拖曳後位置有存起來", saved && Math.abs(saved.right - 174) <= 3 && Math.abs(saved.bottom - 174) <= 3, JSON.stringify(saved));
  shots.push(await shot(S, "3-拖曳後"));
  // 設定頁直接看得到上次存的 X、Y（基準點：視窗右下角）
  await sleep(300);
  const shown = await evalIn(opt.sessionId, `({ x: document.getElementById("posX").value, y: document.getElementById("posY").value, note: document.getElementById("posNote").textContent })`);
  check("設定頁顯示存起來的 X、Y（174、174，已儲存）", shown.x === "174" && shown.y === "174" && shown.note.includes("已儲存"), JSON.stringify(shown));
  // 在設定頁改數字 → 角色跟著移過去
  await evalIn(opt.sessionId, `(() => { const x = document.getElementById("posX"); x.value = "100"; x.dispatchEvent(new Event("change")); })()`);
  await sleep(600);
  const r100 = await boxRect(S);
  check("設定頁把 X 改成 100 → 角色離右邊 100px", r100 && Math.abs(r100.right - 100) <= 3 && Math.abs(r100.bottom - 174) <= 3, JSON.stringify(r100));
  await evalIn(opt.sessionId, `chrome.storage.local.set({ position: { right: 174, bottom: 174 } })`);
  await sleep(400);

  // 重新整理 → 位置記得
  await send("Page.reload", {}, S);
  await sleep(1500);
  const { root: r2 } = await send("DOM.getDocument", { depth: -1, pierce: true }, S);
  let style2 = "";
  (function walk(n) { if (n.attributes && n.attributes.includes("class") && n.attributes[n.attributes.indexOf("class") + 1].startsWith("box")) style2 = n.attributes[n.attributes.indexOf("style") + 1] || ""; for (const c of [...(n.children || []), ...(n.shadowRoots || [])]) walk(c); })(r2);
  check("重新整理後位置還在", /right:\s*17\dpx/.test(style2) && /bottom:\s*17\dpx/.test(style2), style2);

  // 過一陣子回到平常（測試用 1.5 秒）
  await evalIn(opt.sessionId, `chrome.storage.sync.set({ calmSec: 1.5 })`);
  await evalIn(S, `__test.add("{{生氣}}")`);
  await sleep(700);
  check("換成 生氣", (await overlay(S))?.mood === "生氣");
  await sleep(2000);
  o = await overlay(S);
  check("文字停了超過設定秒數 → 回到平常，角色還在", o && o.mood === "平常", JSON.stringify(o));
  await evalIn(S, `(() => { const d = __test.add("{{害羞}} "); const t = document.createTextNode(""); d.appendChild(t);
    let i = 0; const id = setInterval(() => { t.data += "字"; if (++i >= 60) clearInterval(id); }, 50); })()`);
  const during = [];
  for (let k = 0; k < 5; k++) { await sleep(500); during.push((await overlay(S))?.mood); }
  check("文字還在出來（3 秒，超過 1.5 秒）→ 不會中途回平常", during.every((m) => m === "害羞"), during.join(" "));
  await sleep(2500);
  check("文字停了 → 回到平常", (await overlay(S))?.mood === "平常");
  await evalIn(opt.sessionId, `chrome.storage.sync.set({ calmSec: 30 })`);
  await sleep(300);

  // 發呆／打瞌睡（測試用 1.5 秒、3.5 秒）：沒有 發呆.png／睡覺.png → 用平常的圖加動畫
  await evalIn(opt.sessionId, `chrome.storage.sync.set({ calmSec: 1, idleSec: 1.5, sleepSec: 3.5 })`);
  await evalIn(S, `__test.add("{{開心}}")`);
  await sleep(500);
  check("閒置測試：先換成開心（開心也輕輕晃）", (await overlay(S))?.mood === "開心" && (await partOf(S, "img")).includes("calm"), await partOf(S, "img"));
  {
    const st = await imgStyle(S, ["animation-iteration-count", "animation-name", "rotate"]);
    check("晃動是無限循環（infinite）", st && /^infinite(, infinite)*$/.test(st["animation-iteration-count"]) && /moodbuddy-sway/.test(st["animation-name"]), JSON.stringify(st));
  }
  await sleep(2000); // 1 秒後回到平常
  check("閒置測試：回到平常，輕輕晃", (await overlay(S))?.mood === "平常" && (await partOf(S, "img")).includes("calm"), await partOf(S, "img"));
  await sleep(1900); // 再 1.5 秒 → 發呆
  o = await overlay(S);
  check("平常、文字沒動 1.5 秒 → 發呆（換成 發呆.png）", o && o.mood === "發呆" && o.stage === "main" && o.src.includes(encodeURIComponent("發呆")), JSON.stringify(o));
  check("發呆時有呼吸輕晃動畫", await evalIn(S, `true`) && (await partOf(S, "img")).includes("idle"), await partOf(S, "img"));
  await sleep(2400); // 3.5 秒 → 打瞌睡
  o = await overlay(S);
  check("再久一點 → 打瞌睡（換成 睡覺.png，飄 Zzz）", o && o.mood === "睡覺" && o.stage === "main" && (await partOf(S, "img")).includes("sleep") && (await countPart(S, "zzz")) === 3, JSON.stringify(o) + " zzz=" + (await countPart(S, "zzz")));
  shots.push(await shot(S, "7-打瞌睡"));
  await evalIn(S, `__test.add("醒醒 {{驚訝}}")`);
  await sleep(800);
  o = await overlay(S);
  check("有新表情 → 馬上醒來（驚訝，Zzz 消失）", o && o.mood === "驚訝" && !(await partOf(S, "img")).includes("sleep") && (await countPart(S, "zzz")) === 0, JSON.stringify(o));
  await evalIn(opt.sessionId, `chrome.storage.sync.set({ calmSec: 30, idleSec: 60, sleepSec: 300 })`);
  await sleep(300);

  // 一般網頁：一開始沒有標籤 → 不顯示
  const noTagUrl = pageUrl.replace("test.html", "notag.html");
  await send("Page.navigate", { url: noTagUrl }, S);
  await sleep(2000);
  check("沒出現過標籤的網頁 → 角色不出現", (await overlay(S)) === null);
  await sleep(3000);
  check("等了 5 秒還是不出現（沒標籤就不出來）", (await overlay(S)) === null);
  await evalIn(S, `document.getElementById("log").insertAdjacentHTML("beforeend", "<p>回覆 {{驚訝}}</p>")`);
  await sleep(1500);
  o = await overlay(S);
  check("第一個標籤出現 → 角色出來、表情＝驚訝", o && o.mood === "驚訝", JSON.stringify(o));
  const locks = await evalIn(opt.sessionId, `chrome.storage.local.get("lockedUrls").then(x => Object.keys(x.lockedUrls || {}))`);
  check("網址已鎖定（存在 storage.local，不含 ? 和 #）", locks.includes(noTagUrl), JSON.stringify(locks));
  await send("Page.reload", {}, S);
  await sleep(2000);
  o = await overlay(S);
  check("重新整理（頁上已經沒有標籤）→ 鎖定的網址角色照樣顯示（平常）", o && o.mood === "平常", JSON.stringify(o));
  await sleep(4000);
  check("過一陣子也不會自己消失", (await overlay(S)) !== null);
  shots.push(await shot(S, "4-鎖定網址重新整理後"));
  await evalIn(opt.sessionId, `chrome.storage.local.set({ lockedUrls: {} })`);
  await sleep(1200);
  check("設定頁清除鎖定 → 角色收起來", (await overlay(S)) === null);

  // body 有 transform 的網頁、捲到下面：位置還是照「視窗右下角」算
  await evalIn(opt.sessionId, `chrome.storage.local.remove("position")`);
  await sleep(300);
  const trUrl = pageUrl.replace("test.html", "transform.html");
  await send("Page.navigate", { url: trUrl }, S);
  await sleep(2500);
  await evalIn(S, `scrollTo(0, 2500)`);
  await sleep(800);
  let rc = await boxRect(S);
  check("沒存過位置 → 在視窗右下角（body 有 transform、捲到下面也一樣）", rc && Math.abs(rc.right - 24) <= 3 && Math.abs(rc.bottom - 24) <= 3, JSON.stringify(rc));
  shots.push(await shot(S, "5-transform頁右下角"));
  await evalIn(opt.sessionId, `chrome.storage.local.set({ position: { right: 300, bottom: 200 } })`);
  await sleep(500);
  rc = await boxRect(S);
  check("存過的位置（離右邊 300、離下面 200）照樣套用", rc && Math.abs(rc.right - 300) <= 3 && Math.abs(rc.bottom - 200) <= 3, JSON.stringify(rc));
  await send("Page.reload", {}, S);
  await sleep(2500);
  rc = await boxRect(S);
  check("重新整理後還在同一個位置", rc && Math.abs(rc.right - 300) <= 3 && Math.abs(rc.bottom - 200) <= 3, JSON.stringify(rc));
  await evalIn(opt.sessionId, `chrome.storage.local.set({ lockedUrls: {} })`);
  await sleep(1200);

  // 嚴格 CSP 的網站：樣式和圖都要載得進來，角色在右下角
  await evalIn(opt.sessionId, `chrome.storage.local.remove("position")`);
  await send("Page.navigate", { url: pageUrl.replace("test.html", "csp.html") }, S);
  await sleep(2500);
  rc = await boxRect(S);
  check("嚴格 CSP 的網頁 → 角色在視窗右下角（樣式沒被擋）", rc && Math.abs(rc.right - 24) <= 3 && Math.abs(rc.bottom - 24) <= 3, JSON.stringify(rc));
  o = await overlay(S);
  check("嚴格 CSP 的網頁 → 表情圖正常（得意）", o && o.mood === "得意" && o.stage === "main", JSON.stringify(o));
  shots.push(await shot(S, "6-嚴格CSP"));
  await evalIn(opt.sessionId, `chrome.storage.local.set({ lockedUrls: {} })`);
  await sleep(800);

  // 外掛被重新載入（↻ 或自動更新）：已開的分頁不能顯示「缺少圖片」，要自己收掉；重新整理分頁後恢復
  await send("Page.reload", {}, S);
  await sleep(2500);
  check("重新載入外掛前：角色在", !!(await overlay(S)));
  await send("Extensions.loadUnpacked", { path: extCopy }); // 同一個資料夾再載入一次＝按 ↻
  await sleep(3500);
  o = await overlay(S);
  const ph = await evalIn(S, `document.documentElement.innerHTML.includes("缺少圖片")`);
  check("重新載入外掛後：舊分頁的角色自己收掉，沒有「缺少圖片」", !o && !ph, JSON.stringify(o));
  await send("Page.reload", {}, S);
  await sleep(3000);
  o = await overlay(S);
  check("重新整理分頁 → 新版角色回來，圖正常", o && o.stage === "main", JSON.stringify(o));

  // 晃動持續循環：隔一段時間取樣好幾次，角度一直在變（不會停在某個角度）
  {
    const vals = [];
    for (let k = 0; k < 8; k++) { vals.push((await imgStyle(S, ["rotate"]))?.rotate); await sleep(900); }
    const uniq = new Set(vals);
    check("晃動 7 秒內一直在動、來回擺（取樣 8 次角度都不同）", uniq.size >= 6 && vals.some((v) => v && v.startsWith("-")) && vals.some((v) => v && !v.startsWith("-") && v !== "0deg"), vals.join(" "));
  }


  // 網路：這個分頁所有請求
  const reqs = events.filter((e) => e.method === "Network.requestWillBeSent" && e.sessionId === S).map((e) => e.params.request.url);
  const foreign = reqs.filter((u) => !u.startsWith(new URL(pageUrl).origin) && !u.startsWith("chrome-extension://") && !u.startsWith("data:"));
  check("沒有測試頁以外的網路請求", foreign.length === 0, `共 ${reqs.length} 個請求；外部：${JSON.stringify(foreign)}`);

  console.log("\n截圖：\n" + shots.concat(path.join(tmp, "3-拖曳後.png")).filter((v, i, a) => a.indexOf(v) === i).join("\n"));
} catch (e) {
  console.error("ERROR", e);
  results.push({ name: "例外", ok: false });
} finally {
  await send("Browser.close").catch(() => {});
  setTimeout(() => { proc.kill(); process.exit(); }, 1000);
  server.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} 通過`);
  process.exitCode = failed ? 1 : 0;
}
