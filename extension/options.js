(function () {
  const M = MOODBUDDY;
  const $ = (id) => document.getElementById(id);
  let settings = Object.assign({}, M.DEFAULTS);

  $("size").min = M.SIZE_MIN;
  $("size").max = M.SIZE_MAX;
  $("size").step = 10;

  function save(patch) {
    Object.assign(settings, patch);
    // 尺寸存這台電腦本機（storage.local）：拖滑桿每格都寫一次，
    // 雲端同步（storage.sync）每分鐘只准寫 120 次，超過連其它設定都會寫不進去
    const { size, ...rest } = patch;
    if (size !== undefined) chrome.storage.local.set({ size });
    if (Object.keys(rest).length) chrome.storage.sync.set(rest, () => {
      const err = chrome.runtime.lastError;
      $("saveErr").hidden = !err;
      if (err) $("saveErr").textContent = "⚠ 設定沒存進去：" + err.message;
    });
    render();
  }

  function render() {
    $("enabled").checked = !!settings.enabled;
    $("defaultOn").checked = !!settings.defaultOn;
    $("talk").checked = !!settings.talk;
    if (document.activeElement !== $("calmSec")) $("calmSec").value = settings.calmSec;
    if (document.activeElement !== $("idleSec")) $("idleSec").value = settings.idleSec;
    if (document.activeElement !== $("sleepSec")) $("sleepSec").value = settings.sleepSec;
    $("size").value = settings.size;
    $("sizeOut").textContent = settings.size + " px";

    const tbody = $("siteTable").querySelector("tbody");
    tbody.textContent = "";
    const hosts = Object.keys(settings.sites || {}).sort();
    if (!hosts.length) {
      const tr = tbody.insertRow();
      const td = tr.insertCell();
      td.colSpan = 3;
      td.className = "muted";
      td.textContent = "（還沒有網站。也可以在工具列小視窗切換目前網站。）";
    }
    for (const h of hosts) {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = h;
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = !!settings.sites[h];
      cb.addEventListener("change", () =>
        save({ sites: Object.assign({}, settings.sites, { [h]: cb.checked }) }));
      tr.insertCell().appendChild(cb);
      const del = document.createElement("button");
      del.textContent = "移除";
      del.addEventListener("click", () => {
        const sites = Object.assign({}, settings.sites);
        delete sites[h];
        save({ sites });
      });
      tr.insertCell().appendChild(del);
    }
  }

  function toHost(text) {
    text = text.trim();
    if (!text) return "";
    if (text === "(本機檔案)") return text;
    try { return new URL(text.includes("://") ? text : "https://" + text).hostname; }
    catch (e) { return ""; }
  }

  $("enabled").addEventListener("change", (e) => save({ enabled: e.target.checked }));
  $("defaultOn").addEventListener("change", (e) => save({ defaultOn: e.target.checked }));
  $("talk").addEventListener("change", (e) => save({ talk: e.target.checked }));
  $("idleSec").addEventListener("change", (e) => save({ idleSec: Math.min(3600, Math.max(0, Number(e.target.value) || 0)) }));
  $("sleepSec").addEventListener("change", (e) => save({ sleepSec: Math.min(7200, Math.max(0, Number(e.target.value) || 0)) }));
  $("calmSec").addEventListener("change", (e) => save({ calmSec: Math.min(3600, Math.max(0, Number(e.target.value) || 0)) }));
  function showLockCount() {
    chrome.storage.local.get({ lockedUrls: {} }, (l) => {
      $("lockCount").textContent = "目前鎖定 " + Object.keys(l.lockedUrls || {}).length + " 個網址";
    });
  }
  showLockCount();
  $("clearLocks").addEventListener("click", () => {
    if (!confirm("清除所有已鎖定的網址？之後要等網址再出現標籤，角色才會出來。")) return;
    chrome.storage.local.set({ lockedUrls: {} }, showLockCount);
  });
  chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && changes.lockedUrls) showLockCount(); });
  $("size").addEventListener("input", (e) => save({ size: Number(e.target.value) }));
  $("resetPos").addEventListener("click", () => chrome.storage.local.set({ position: { right: 24, bottom: 24 } }));
  // 位置 X／Y：顯示上次存的數值，改了就存
  function showPos() {
    chrome.storage.local.get("position", (l) => {
      const p = l.position;
      $("posX").value = Math.round(p ? p.right : 24);
      $("posY").value = Math.round(p ? p.bottom : 24);
      $("posNote").textContent = p ? "（已儲存）" : "（還沒拖過，用預設值）";
    });
  }
  showPos();
  chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && changes.position) showPos(); });
  const savePos = () => {
    const x = Number($("posX").value), y = Number($("posY").value);
    if (Number.isFinite(x) && Number.isFinite(y)) chrome.storage.local.set({ position: { right: x, bottom: y } });
  };
  $("posX").addEventListener("change", savePos);
  $("posY").addEventListener("change", savePos);
  $("addForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const h = toHost($("newHost").value);
    if (!h) return;
    save({ sites: Object.assign({}, settings.sites, { [h]: true }) });
    $("newHost").value = "";
  });

  for (const m of M.MOODS) {
    const li = document.createElement("li");
    const img = document.createElement("img");
    img.src = "images/" + encodeURIComponent(m) + ".png";
    img.alt = "";
    const enFile = ((M.EN[m] || [])[0] || "").replace(/\s+/g, "_");
    img.addEventListener("error", () => {
      if (enFile && !img.dataset.triedEn) { img.dataset.triedEn = "1"; img.src = "images/" + encodeURIComponent(enFile) + ".png"; return; } // 英文檔名
      img.replaceWith(Object.assign(document.createElement("span"), { className: "missing", textContent: "缺圖" }));
    });
    li.appendChild(img);
    const en = (M.EN[m] || [])[0];
    const label = "{{" + m + "}}" + (en ? " / {{" + en + "}}" : "") + ((M.JA[m] || [])[0] ? " / {{" + M.JA[m][0] + "}}" : "");
    li.appendChild(document.createTextNode(label));
    $("moodList").appendChild(li);
  }

  chrome.storage.sync.get(M.DEFAULTS, (s) => {
    settings = Object.assign({}, M.DEFAULTS, s);
    chrome.storage.local.get("size", (l) => { if (l.size) { settings.size = l.size; render(); } });
    render();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.size) { settings.size = changes.size.newValue; return render(); }
    if (area !== "sync") return;
    for (const k of Object.keys(changes)) if (k !== "size") settings[k] = changes[k].newValue;
    render();
  });
})();

// 複製提示詞
document.querySelectorAll("button[data-copy]").forEach((b) => {
  b.addEventListener("click", () => {
    const text = document.getElementById(b.dataset.copy).textContent;
    const label = b.textContent;
    navigator.clipboard.writeText(text).then(() => { b.textContent = "✓"; setTimeout(() => (b.textContent = label), 1200); },
      () => { const r = document.createRange(); r.selectNodeContents(document.getElementById(b.dataset.copy)); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); });
  });
});
