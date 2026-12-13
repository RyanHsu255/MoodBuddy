// Firefox 版實測：用 Firefox 內建的 WebDriver BiDi 載入 firefox\ 資料夾，不用裝任何東西。
// 用法：node run-firefox.mjs <暫存資料夾>
// （先跑 node ..\tools\build-firefox.mjs 產生 firefox\；這支會自動先跑一次）
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const tmp = path.resolve(process.argv[2] || path.join(here, ".tmp-firefox"));
fs.mkdirSync(tmp, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

execFileSync(process.execPath, [path.join(root, "tools", "build-firefox.mjs")], { stdio: "inherit" });
const extDir = path.join(root, "firefox");
const EXT_UUID = "6d6f6f64-6275-4464-a979-000000000001";

// 測試頁伺服器（只在 127.0.0.1）
const server = http.createServer((req, res) => {
  const f = path.join(here, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!f.startsWith(here) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  const headers = { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream" };
  // csp.html：模擬很嚴格的網站（不准 inline style、圖片只准同網站）
  if (f.endsWith("csp.html")) headers["content-security-policy"] = "default-src 'none'; style-src 'self'; img-src 'self'; script-src 'self'";
  res.writeHead(200, headers);
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

// 乾淨的設定檔：關掉更新、遙測、首次啟動畫面；固定外掛內部網址，才開得了設定頁
const profile = path.join(tmp, "ffprofile-" + Date.now());
fs.mkdirSync(profile, { recursive: true });
const prefs = {
  "extensions.webextensions.uuids": JSON.stringify({ "moodbuddy@lilapp.local": EXT_UUID }),
  "browser.shell.checkDefaultBrowser": false, "browser.aboutwelcome.enabled": false,
  "datareporting.policy.dataSubmissionEnabled": false, "toolkit.telemetry.reportingpolicy.firstRun": false,
  "app.update.enabled": false, "extensions.update.enabled": false, "app.normandy.enabled": false,
  "browser.safebrowsing.malware.enabled": false, "browser.safebrowsing.phishing.enabled": false,
  "network.connectivity-service.enabled": false, "network.captive-portal-service.enabled": false,
  "browser.newtabpage.enabled": false, "browser.startup.homepage": "about:blank",
};
fs.writeFileSync(path.join(profile, "user.js"),
  Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join("\n"));

const ffExe = ["C:/Program Files/Mozilla Firefox/firefox.exe", "C:/Program Files (x86)/Mozilla Firefox/firefox.exe"].find(fs.existsSync);
const port = 9300 + Math.floor(Math.random() * 500);
const proc = spawn(ffExe, ["--headless", "--no-remote", "--profile", profile, "--remote-debugging-port", String(port), "--window-size", "1000,700"], { stdio: ["ignore", "ignore", "pipe"] });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("Firefox 沒有開起遠端介面")), 30000);
  proc.stderr.on("data", (d) => { if (/WebDriver BiDi listening/.test(String(d))) { clearTimeout(t); resolve(); } });
});

const ws = new WebSocket(`ws://127.0.0.1:${port}/session`);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let nextId = 1; const pending = new Map(); const events = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.type === "error" ? p.reject(new Error(m.error + ": " + m.message)) : p.resolve(m.result); }
  else if (m.type === "event") events.push(m);
};
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => { if (pending.delete(id)) reject(new Error("逾時 " + method)); }, 15000);
  });
}

const results = [];
function check(name, ok, detail = "") { results.push({ ok }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  — " + detail : "")); }
let ctx;
async function evalIn(expr) {
  const r = await send("script.evaluate", { expression: expr, target: { context: ctx }, awaitPromise: true, resultOwnership: "none" });
  if (r.type === "exception") throw new Error("頁面錯誤：" + JSON.stringify(r.exceptionDetails.text));
  return deser(r.result);
}
function deser(v) {
  if (!v) return v;
  if (v.type === "object") return Object.fromEntries(v.value.map(([k, x]) => [k, deser(x)]));
  if (v.type === "array") return v.value.map(deser);
  return v.value;
}
async function go(url) { await send("browsingContext.navigate", { context: ctx, url, wait: "complete" }); }
async function shot(name) {
  const { data } = await send("browsingContext.captureScreenshot", { context: ctx });
  const f = path.join(tmp, "ff-" + name + ".png"); fs.writeFileSync(f, Buffer.from(data, "base64")); return f;
}
// 閉合的 Shadow DOM 從網頁看不到裡面，所以用「點某個位置拿到的是不是角色」來判斷位置
const hostExists = () => evalIn(`!!document.querySelector("moodbuddy-overlay")`);
const hitAt = (dx, dy) => evalIn(`(() => { const d = document.documentElement; const e = document.elementFromPoint(d.clientWidth - ${dx}, d.clientHeight - ${dy}); return e ? e.tagName : null; })()`);

const shots = [];
try {
  await send("session.new", { capabilities: { alwaysMatch: { acceptInsecureCerts: false } } });
  const inst = await send("webExtension.install", { extensionData: { type: "path", path: extDir } });
  check("Firefox 載入外掛成功（暫用附加元件）", !!inst.extension, JSON.stringify(inst));
  ctx = (await send("browsingContext.getTree", {})).contexts[0].context;
  await send("session.subscribe", { events: ["network.beforeRequestSent"] });

  // 設定頁和工具列小視窗：BiDi 不准直接開 moz-extension:// 頁面，這兩個要手動看一下

  // 有標籤的測試頁 → 角色出現在右下角
  await go(`${origin}/test.html`);
  await sleep(2500);
  check("有標籤的網頁 → 角色出現", await hostExists());
  check("角色在視窗右下角（離邊 24px 附近點得到角色）", (await hitAt(24 + 40, 24 + 40)) === "MOODBUDDY-OVERLAY", await hitAt(64, 64));
  const pageText = await evalIn(`document.body.innerText.includes("{{")`);
  check("網頁文字沒被改動（標籤還在原文裡）", pageText === true);
  shots.push(await shot("1-測試頁"));

  // 新標籤 → 換表情（看截圖）
  await evalIn(`__test.add("<p>好的 {{生氣}}</p>")`);
  await sleep(1500);
  shots.push(await shot("2-生氣"));

  // 英文標籤（看截圖：應該是「開心」）
  await evalIn(`__test.add("<p>Done! {{Happy}}</p>")`);
  await sleep(1500);
  shots.push(await shot("2b-英文Happy"));

  // 沒標籤的網頁 → 不出現；出現第一個標籤才出來
  await go(`${origin}/notag.html`);
  await sleep(2500);
  check("沒出現過標籤的網頁 → 角色不出現", !(await hostExists()));
  await evalIn(`document.getElementById("log").insertAdjacentHTML("beforeend", "<p>回覆 {{驚訝}}</p>")`);
  await sleep(1800);
  check("第一個標籤出現 → 角色出來", await hostExists());
  await send("browsingContext.reload", { context: ctx, wait: "complete" });
  await sleep(2500);
  check("重新整理後（網址已鎖定）角色照樣在", await hostExists());

  // body 有 transform、捲到下面 → 還是在視窗右下角
  await go(`${origin}/transform.html`);
  await sleep(2500);
  await evalIn(`scrollTo(0, 2500)`);
  await sleep(800);
  check("body 有 transform、捲到下面 → 還在視窗右下角", (await hitAt(64, 64)) === "MOODBUDDY-OVERLAY", await hitAt(64, 64));
  shots.push(await shot("3-transform頁"));

  // 拖曳 150px → 放開 → 重新整理還在新位置
  const sx = await evalIn(`document.documentElement.clientWidth - 104`), sy = await evalIn(`document.documentElement.clientHeight - 90`);
  await send("input.performActions", { context: ctx, actions: [{ type: "pointer", id: "m", parameters: { pointerType: "mouse" }, actions: [
    { type: "pointerMove", x: sx, y: sy }, { type: "pointerDown", button: 0 },
    ...[1, 2, 3, 4, 5].map((k) => ({ type: "pointerMove", x: sx - 30 * k, y: sy - 30 * k, duration: 50 })),
    { type: "pointerUp", button: 0 }] }] });
  await send("input.releaseActions", { context: ctx });
  await sleep(600);
  await send("browsingContext.reload", { context: ctx, wait: "complete" });
  await sleep(2500);
  const oldSpot = await hitAt(64, 64), newSpot = await hitAt(64 + 150, 64 + 150);
  check("拖曳後重新整理 → 在新位置（舊位置點不到、新位置點得到）", oldSpot !== "MOODBUDDY-OVERLAY" && newSpot === "MOODBUDDY-OVERLAY", JSON.stringify({ oldSpot, newSpot }));
  shots.push(await shot("4-拖曳後重新整理"));

  // 嚴格 CSP 的網站：角色還是要在右下角、圖要出得來（看截圖）
  await go(`${origin}/csp.html`);
  await sleep(2500);
  check("嚴格 CSP 的網頁 → 角色出現", await hostExists());
  // 前面拖曳過，位置在右下角往左上 150px
  check("嚴格 CSP 的網頁 → 角色在記住的位置（樣式沒被擋）", (await hitAt(64 + 150, 64 + 150)) === "MOODBUDDY-OVERLAY", await hitAt(64 + 150, 64 + 150));
  shots.push(await shot("5-嚴格CSP"));

  // 網路：外掛沒有發出測試頁以外的請求
  const urls = events.filter((e) => e.method === "network.beforeRequestSent" && e.params.context === ctx).map((e) => e.params.request.url);
  const foreign = urls.filter((u) => !u.startsWith(origin) && !u.startsWith("moz-extension://") && !u.startsWith("data:"));
  check("沒有測試頁以外的網路請求", foreign.length === 0, `共 ${urls.length} 個；外部：${JSON.stringify(foreign)}`);

  console.log("\n截圖：\n" + shots.join("\n"));
} catch (e) {
  console.error("ERROR", e);
  results.push({ ok: false });
} finally {
  await send("session.end").catch(() => {});
  ws.close();
  server.close();
  setTimeout(() => { try { proc.kill(); } catch {} process.exit(); }, 1500);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} 通過`);
  process.exitCode = failed ? 1 : 0;
}
