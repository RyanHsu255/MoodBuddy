// 工具列小視窗。只用 storage 權限；問目前分頁的網址是透過 content script 回答，
// 所以不需要 tabs 權限。
(function () {
  const M = MOODBUDDY;
  const $ = (id) => document.getElementById(id);
  let settings = Object.assign({}, M.DEFAULTS);
  let tabId = null, hostKey = null;

  chrome.storage.local.get("position", (l) => {
    const p = l.position;
    $("posLine").textContent = p
      ? `位置：X ${Math.round(p.right)}、Y ${Math.round(p.bottom)} px（從右下角算，已儲存）`
      : "位置：X 24、Y 24 px（從右下角算，還沒拖過）";
  });
  $("size").min = M.SIZE_MIN;
  $("size").max = M.SIZE_MAX;
  $("size").step = 10;

  function render() {
    $("enabled").checked = !!settings.enabled;
    $("size").value = settings.size;
    $("sizeOut").textContent = settings.size + " px";
    if (hostKey) {
      const v = settings.sites[hostKey];
      $("siteOn").checked = typeof v === "boolean" ? v : !!settings.defaultOn;
    }
  }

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

  $("enabled").addEventListener("change", (e) => save({ enabled: e.target.checked }));
  $("size").addEventListener("input", (e) => save({ size: Number(e.target.value) }));
  $("siteOn").addEventListener("change", (e) => {
    const sites = Object.assign({}, settings.sites, { [hostKey]: e.target.checked });
    save({ sites });
    setTimeout(refreshStatus, 200);
  });
  $("showBtn").addEventListener("click", () => {
    chrome.tabs.sendMessage(tabId, { type: "moodbuddy:show" }, () => {
      void chrome.runtime.lastError;
      refreshStatus();
    });
  });

  $("unlockBtn").addEventListener("click", () => {
    chrome.tabs.sendMessage(tabId, { type: "moodbuddy:unlock" }, () => {
      void chrome.runtime.lastError;
      setTimeout(refreshStatus, 100);
    });
  });

  function refreshStatus() {
    if (tabId == null) return;
    chrome.tabs.sendMessage(tabId, { type: "moodbuddy:status" }, (res) => {
      if (chrome.runtime.lastError || !res) {
        $("siteBox").hidden = true;
        $("noScript").hidden = false;
        checkSitePermission();
        return;
      }
      hostKey = res.host;
      $("host").textContent = res.host;
      $("moodLine").textContent = !res.active ? "這個分頁目前沒有在看標籤"
        : res.locked ? "已鎖定這個網址 · 目前表情：" + res.mood
        : "這個網址還沒出現過 {{…}} 標籤（出現後就會鎖定並顯示）";
      $("showBtn").hidden = !(res.active && res.locked && res.hidden);
      $("unlockBtn").hidden = !(res.active && res.locked);
      render();
    });
  }

  // Firefox 的 MV3：「在所有網站執行」是使用者可以不給、之後也能關掉的權限。
  // 沒有這個權限時 content script 根本不會載入，要請使用者按一下重新允許（一定要在點擊裡呼叫）。
  // Chrome 安裝時就給了，不會走到這裡。
  const ALL_SITES = { origins: ["<all_urls>"] };
  function checkSitePermission() {
    if (typeof browser === "undefined" || !chrome.permissions) return; // 只有 Firefox 需要
    chrome.permissions.contains(ALL_SITES, (ok) => {
      void chrome.runtime.lastError;
      if (ok) return;
      $("noScript").hidden = true;
      $("permBox").hidden = false;
    });
  }
  $("permBtn").addEventListener("click", () => {
    chrome.permissions.request(ALL_SITES, (granted) => {
      void chrome.runtime.lastError;
      $("permBox").hidden = !!granted;
      if (granted) { $("noScript").hidden = false; $("noScript").textContent = "已允許。重新整理網頁後角色就會出現。"; }
    });
  });

  chrome.storage.sync.get(M.DEFAULTS, (s) => {
    settings = Object.assign({}, M.DEFAULTS, s);
    chrome.storage.local.get("size", (l) => { if (l.size) { settings.size = l.size; render(); } });
    render();
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      tabId = tabs && tabs[0] ? tabs[0].id : null;
      refreshStatus();
    });
  });
})();
