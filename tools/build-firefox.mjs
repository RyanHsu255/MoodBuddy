// 把 extension\（Chrome 版）轉成 firefox\（Firefox 版）。
// 程式和圖完全照抄，只改 manifest.json 裡 Firefox 要的幾個地方。
// 用法：node tools\build-firefox.mjs
// 改完 extension\ 裡的東西後跑一次就好；firefox\ 整個是產生出來的，不要直接改它。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "extension");
const out = path.join(root, "firefox");

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });

const m = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));

// 1. Firefox 要有附加元件 ID，存設定（storage）才穩定；也宣告不收集任何資料
m.browser_specific_settings = {
  gecko: {
    id: "moodbuddy@lilapp.local",
    strict_min_version: "140.0",
    data_collection_permissions: { required: ["none"] }
  },
  // Android 版 Firefox 要 142 起才認得 data_collection_permissions
  gecko_android: { strict_min_version: "142.0" }
};
// 2. use_dynamic_url 是 Chrome 才有的，Firefox 本來就會用隨機的擴充功能網址
for (const w of m.web_accessible_resources || []) delete w.use_dynamic_url;
// 3. 設定頁：Firefox 用 options_ui
if (m.options_page) {
  m.options_ui = { page: m.options_page, open_in_tab: true };
  delete m.options_page;
}

fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(m, null, 2) + "\n");
console.log(`Firefox 版已產生：${out}（版本 ${m.version}）`);

// 加 --zip：另外打包成兩個商店要上傳的 zip（zip 裡的路徑一律用 /，不含放圖說明.txt）
//   dist\moodbuddy-chrome-<版本>.zip   → Chrome 線上應用程式商店
//   dist\moodbuddy-firefox-<版本>.zip  → Firefox 附加元件網站（addons.mozilla.org）
if (process.argv.includes("--zip")) {
  const { execFileSync } = await import("node:child_process");
  const dist = path.join(root, "dist");
  fs.mkdirSync(dist, { recursive: true });
  const ps = `
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $src = $env:MB_SRC; $zip = [System.IO.Compression.ZipFile]::Open($env:MB_ZIP, 'Create')
    Get-ChildItem -LiteralPath $src -Recurse -File | Where-Object { $_.Name -ne '放圖說明.txt' } | ForEach-Object {
      $rel = $_.FullName.Substring($src.Length + 1).Replace('\\', '/')
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel)
    }
    $zip.Dispose()`;
  for (const [name, dir] of [["chrome", src], ["firefox", out]]) {
    const zip = path.join(dist, `moodbuddy-${name}-${m.version}.zip`);
    fs.rmSync(zip, { force: true });
    // 有 PowerShell 7（pwsh）就用，沒有就用 Windows 內建的 powershell（5.1 也跑得動這段）
    const opts = { stdio: "inherit", env: { ...process.env, MB_SRC: dir, MB_ZIP: zip } };
    try { execFileSync("pwsh", ["-NoProfile", "-Command", ps], opts); }
    catch (e) { if (e.code !== "ENOENT") throw e; execFileSync("powershell", ["-NoProfile", "-Command", ps], opts); }
    console.log(`打包好了：${zip}`);
  }
}
