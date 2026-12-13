// 表情小助手 content script
// 規則：只讀分頁上已經顯示的文字；不連網、不點擊、不打字、不改頁面內容（只加一個浮動圖層）；
// 不儲存也不傳送頁面文字。表情名稱只放在記憶體；另外記下「出現過標籤的網址」（只存在這台電腦）。
(function () {
  "use strict";
  if (window.__moodBuddyLoaded) return;
  window.__moodBuddyLoaded = true;

  const M = MOODBUDDY;
  const TAG_RE = /\{\{\s*([^{}\r\n]{1,16}?)\s*\}\}/g;
  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "TEMPLATE", "SVG", "CANVAS"]);
  const HOST_KEY = location.hostname || "(本機檔案)";

  let settings = Object.assign({}, M.DEFAULTS);
  let position = { right: 24, bottom: 24 };
  let active = false;
  let hiddenByUser = false;   // 按了 × 之後，這個分頁重新整理前都不顯示
  let currentMood = M.FALLBACK; // 只存在記憶體

  let host = null, shadow = null, imgEl = null, boxEl = null;
  let observer = null, pendingRoots = new Set(), scanTimer = null;

  // ---------- 讀文字 ----------
  function isSkipped(el) {
    for (let e = el; e; e = e.parentElement) {
      if (e === host) return true;
      if (SKIP_TAGS.has(e.tagName && e.tagName.toUpperCase())) return true;
      if (e.isContentEditable) return true; // 使用者自己正在打的字不算
    }
    return false;
  }

  // 把 root 底下的可見文字串起來（標籤被拆在好幾個文字節點時也接得起來）
  function collectText(root) {
    if (!root) return "";
    if (root.nodeType === Node.TEXT_NODE) {
      return isSkipped(root.parentElement) ? "" : root.data;
    }
    if (root.nodeType !== Node.ELEMENT_NODE || isSkipped(root)) return "";
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        return isSkipped(n.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    let out = "";
    for (let n = walker.nextNode(); n; n = walker.nextNode()) out += n.data;
    return out;
  }

  function lastTagIn(text) {
    if (!text || text.indexOf("{{") < 0) return null;
    let last = null, m;
    TAG_RE.lastIndex = 0;
    while ((m = TAG_RE.exec(text))) last = m[1].trim();
    return last;
  }

  // 頁面上（目前網址）一共有幾個標籤：變多了才算「新的」標籤
  function countTags(text) {
    if (!text || text.indexOf("{{") < 0) return 0;
    let n = 0;
    TAG_RE.lastIndex = 0;
    while (TAG_RE.exec(text)) n++;
    return n;
  }
  let tagCount = 0, tagBaselineUntil = 0;
  function isNewTag() {
    const n = countTags(collectText(document.body));
    const fresh = n > tagCount && Date.now() >= tagBaselineUntil;
    tagCount = n;
    return fresh;
  }

  function normalizeMood(name) {
    return M.resolve(name) || M.FALLBACK; // 中文或英文名都可以；不認識的名字 → 平常
  }

  // ---------- 圖層 ----------
  // ---------- 外掛被重新載入／更新後 ----------
  // 已開著的分頁裡，舊的 content script 還在跑，但已經跟外掛斷線（讀不到圖片）。
  // 發現斷線就把角色收掉、停止一切，不顯示「缺少圖片」；重新整理分頁就會載入新版。
  let retired = false;
  function contextAlive() {
    try { return !!(chrome.runtime && chrome.runtime.id); } catch (e) { return false; }
  }
  function retireIfDead() {
    if (retired) return true;
    if (contextAlive()) return false;
    retired = true;
    try { stopWatching(); } catch (e) {}
    try { stopIdleMouth(); } catch (e) {}
    clearInterval(aliveTimer);
    if (host) host.remove();
    host = null; imgEl = null; boxEl = null;
    return true;
  }
  const aliveTimer = setInterval(retireIfDead, 2000);

  function imageUrl(name) {
    try { return chrome.runtime.getURL("images/" + encodeURIComponent(name) + ".png"); }
    catch (e) { return ""; } // 擴充功能被重新載入後，舊的 content script 會失去 chrome.runtime
  }

  function placeholderSvg(name) {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="240" viewBox="0 0 200 240">' +
      '<rect x="4" y="4" width="192" height="232" rx="18" fill="#fff8e7" stroke="#e0a32e" stroke-width="4" stroke-dasharray="10 6"/>' +
      '<text x="100" y="105" font-size="30" text-anchor="middle" fill="#7a4b00" font-family="sans-serif">' + name + '</text>' +
      '<text x="100" y="150" font-size="14" text-anchor="middle" fill="#7a4b00" font-family="sans-serif">缺少圖片</text>' +
      '<text x="100" y="172" font-size="12" text-anchor="middle" fill="#7a4b00" font-family="sans-serif">images/' + name + '.png</text>' +
      "</svg>";
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function setImage(name) {
    if (retireIfDead() || !imgEl) return;
    imgEl.alt = name;
    imgEl.title = name;
    imgEl.dataset.mood = name;
    imgEl.dataset.stage = "main";
    imgEl.dataset.frame = "closed";
    imgEl.dataset.file = fileNames(name)[0];
    imgEl.src = imageUrl(imgEl.dataset.file);
    setFlag(imgEl, "calm", name !== M.SLEEP); // 隨時輕輕晃（打瞌睡改成點頭；發呆的呼吸動畫會蓋過這個）
    // 睡覺（閒置打瞌睡或 {{打瞌睡}} 標籤）：點頭＋頭上飄 Zzz
    setFlag(imgEl, "sleep", name === M.SLEEP);
    if (name === M.SLEEP) addZzz(); else if (boxEl) boxEl.querySelectorAll(".zzz").forEach((z) => z.remove());
    probeOpen(name);
    probeOpen(M.FALLBACK);
  }

  // ---------- 說話動畫：<表情>_open.png（嘴巴張開）----------
  // 頁面文字還在一直出來（串流回覆）時，閉嘴／張嘴輪流換；文字停了就閉嘴。
  // 沒有 _open 圖的表情就不動。
  // 圖檔名：先找中文（開心.png），沒有再找英文（happy.png；空白改底線，例如 your_call.png）
  function fileNames(mood) {
    const en = (M.EN[mood] || [])[0];
    return en ? [mood, en.replace(/\s+/g, "_")] : [mood];
  }

  const openFile = new Map(); // 表情 → 張嘴圖檔名（沒有就 null；只在記憶體）
  let lastTextActivity = 0, talkTimer = null;

  function probeOpen(mood) {
    if (openFile.has(mood)) return;
    openFile.set(mood, null);
    const names = fileNames(mood).map((n) => n + "_open"); // 中文優先
    let i = 0;
    const tryNext = () => {
      if (i >= names.length) return;
      const n = names[i++];
      const probe = new Image();
      probe.onload = () => openFile.set(mood, n); // 載入成功也順便預先快取
      probe.onerror = tryNext;
      probe.src = imageUrl(n);
    };
    tryNext();
  }

  // 目前顯示的是哪個表情的圖（缺圖改用平常時是平常）
  function shownMood() {
    if (!imgEl) return null;
    const st = imgEl.dataset.stage;
    return st === "main" ? imgEl.dataset.mood : st === "fallback" ? M.FALLBACK : null;
  }

  function setFrame(open) {
    if (retireIfDead()) return;
    const mood = shownMood();
    if (!mood) return;
    const openName = openFile.get(mood);
    const want = open && openName ? "open" : "closed";
    if (imgEl.dataset.frame === want) return;
    imgEl.dataset.frame = want;
    imgEl.src = imageUrl(want === "open" ? openName : imgEl.dataset.file);
  }

  // ---------- 發呆／打瞌睡 ----------
  // 角色是「平常」、頁面文字沒在動：idleSec 秒後發呆，sleepSec 秒後打瞌睡。
  // 有 發呆.png／睡覺.png 就換圖，沒有就用平常的圖加動畫（呼吸輕晃／點頭冒 Zzz）。
  // 有新文字、新表情就馬上醒來。
  let idleTimer = null, sleepTimer = null, idleState = "", idleMouth = null;
  function clearIdleTimers() {
    clearTimeout(idleTimer); clearTimeout(sleepTimer);
    idleTimer = sleepTimer = null;
  }
  // 發呆時嘴巴偶爾慢慢張開（有 發呆_open.png 才會）：閉 4 秒、張 2 秒
  function stopIdleMouth() { clearInterval(idleMouth); idleMouth = null; }
  function startIdleMouth() {
    stopIdleMouth();
    let t = 0;
    idleMouth = setInterval(() => {
      if (idleState !== "idle" || !imgEl) { stopIdleMouth(); return; }
      t = (t + 1) % 3;
      setFrame(t === 2);
    }, 2000);
  }
  function scheduleIdle() {
    clearIdleTimers();
    if (idleState) wakeUp();
    if (!active || currentMood !== M.FALLBACK) return;
    const a = Number(settings.idleSec) || 0, b = Number(settings.sleepSec) || 0;
    if (a > 0) idleTimer = setTimeout(() => enterIdle("idle"), a * 1000);
    if (b > 0) sleepTimer = setTimeout(() => enterIdle("sleep"), b * 1000);
  }
  function enterIdle(state) {
    if (!imgEl || currentMood !== M.FALLBACK) return;
    idleState = state;
    stopTalking();
    setFlag(imgEl, "idle", state === "idle");
    setFlag(imgEl, "sleep", state === "sleep");
    boxEl.querySelectorAll(".zzz").forEach((z) => z.remove());
    setImage(state === "sleep" ? M.SLEEP : M.IDLE); // 沒有這張圖會自動改用平常
    if (state === "idle") startIdleMouth(); else stopIdleMouth();
  }
  // 打瞌睡：頭上飄 Zzz
  function addZzz() {
    if (!boxEl || boxEl.querySelector(".zzz")) return;
    {
      for (let i = 0; i < 3; i++) {
        const z = document.createElement("span");
        z.className = "zzz";
        z.setAttribute("part", "zzz");
        z.textContent = "z";
        z.style.animationDelay = (i * 0.9) + "s";
        boxEl.appendChild(z);
      }
    }
  }
  function wakeUp() {
    if (!idleState) return;
    idleState = "";
    stopIdleMouth();
    if (imgEl) {
      setFlag(imgEl, "idle", false);
      setFlag(imgEl, "sleep", false);
      boxEl.querySelectorAll(".zzz").forEach((z) => z.remove());
      setImage(currentMood);
    }
  }

  // 只有讀到「新的」表情標籤才開口：開口至少 TALK_MIN 毫秒，文字還在出來就一直講。
  // 文字在動但沒有新標籤 → 不開口。
  const TALK_MIN = 1800;
  let talkUntil = 0;
  function noteTextActivity() {
    scheduleIdle(); // 有文字在動 → 醒來、重新計時
    lastTextActivity = Date.now();
  }
  function startTalking() {
    if (!settings.talk || !imgEl) return;
    talkUntil = Date.now() + TALK_MIN;
    if (talkTimer) return;
    talkTimer = setInterval(() => {
      if (!imgEl || (Date.now() > talkUntil && Date.now() - lastTextActivity > 600)) {
        clearInterval(talkTimer);
        talkTimer = null;
        setFrame(false);
        return;
      }
      setFrame(imgEl.dataset.frame !== "open");
    }, 170);
  }

  function stopTalking() {
    clearInterval(talkTimer);
    talkTimer = null;
    setFrame(false);
  }

  function onImgError() {
    if (retireIfDead() || !imgEl) return;
    if (imgEl.dataset.frame === "open") {
      // _open 圖讀不到：當作沒有，回到閉嘴
      openFile.set(shownMood(), null);
      imgEl.dataset.frame = "closed";
      imgEl.src = imageUrl(imgEl.dataset.file);
      return;
    }
    // 中文檔名沒有 → 試英文檔名
    const stage = imgEl.dataset.stage;
    const chain = fileNames(shownMood() || M.FALLBACK);
    const next = chain[chain.indexOf(imgEl.dataset.file) + 1];
    if ((stage === "main" || stage === "fallback") && next) {
      imgEl.dataset.file = next;
      imgEl.src = imageUrl(next);
      return;
    }
    // 圖片不存在 → 改用「平常」→ 再沒有就畫一張提示圖
    if (stage === "main" && imgEl.dataset.mood !== M.FALLBACK) {
      imgEl.dataset.stage = "fallback";
      imgEl.dataset.file = fileNames(M.FALLBACK)[0];
      imgEl.src = imageUrl(imgEl.dataset.file);
    } else if (stage !== "placeholder") {
      imgEl.dataset.stage = "placeholder";
      imgEl.src = placeholderSvg(imgEl.dataset.mood || M.FALLBACK);
    }
  }

  // 樣式在 overlay.css（manifest 注入，不受網頁 CSP 限制），用 ::part() 對到下面的 part 名稱。
  // 狀態（tucked、dragging）同時記在 class 和 part 上。
  function setFlag(el, name, on) {
    el.classList.toggle(name, on);
    el.part.toggle(name, on);
  }

  function buildOverlay() {
    host = document.createElement("moodbuddy-overlay");
    shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = `
      <div class="box tucked" part="box tucked">
        <img alt="" part="img">
        <button class="close" part="close" title="隱藏（重新整理或從工具列按鈕可再顯示）" aria-label="隱藏">×</button>
      </div>`;
    boxEl = shadow.querySelector(".box");
    imgEl = shadow.querySelector("img");
    imgEl.addEventListener("error", onImgError);
    shadow.querySelector(".close").addEventListener("click", (e) => {
      e.stopPropagation();
      hiddenByUser = true;
      applyState();
    });
    shadow.querySelector(".close").addEventListener("pointerdown", (e) => e.stopPropagation());
    enableDrag();
    applyLayout();
    setImage(currentMood);
    // 掛在 <html> 底下，不掛 <body>：有些網站的 body 有 transform／filter，
    // position:fixed 會變成貼著 body 跑（捲動後跑出畫面），就不是「視窗右下角」了
    document.documentElement.appendChild(host);
  }

  // 從角落慢慢浮出來。分頁在背景時 requestAnimationFrame 不會跑，
  // 所以會等使用者切回這個分頁才浮出來。
  let leavingHost = null;
  function showOverlay() {
    if (!host) buildOverlay();
    if (leavingHost === host) leavingHost = null;
    const box = boxEl;
    // 等樣式到了再浮出來，動畫才會出現
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (box !== boxEl || leavingHost) return;
      const appearing = box.classList.contains("tucked");
      setFlag(box, "tucked", false);
      if (appearing) sparkle(box); // 只有真的從角落浮出來時才閃
    }));
  }

  function sparkle(box) {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const s = document.createElement("span");
      s.className = "spark";
      s.setAttribute("part", "spark");
      s.textContent = i % 3 === 0 ? "✦" : "✧";
      // 集中在右下角一帶（角色是從那裡浮出來的）
      s.style.left = (50 + Math.random() * 55) + "%";
      s.style.top = (30 + Math.random() * 60) + "%";
      s.style.fontSize = (16 + Math.random() * 16) + "px";
      s.style.animationDelay = (100 + i * 55 + Math.random() * 50) + "ms";
      box.appendChild(s);
    }
    setTimeout(() => box.querySelectorAll(".spark").forEach((s) => s.remove()), 1700);
  }

  // 收回角落再移除
  function hideOverlay() {
    if (!host || leavingHost === host) return;
    const h = host;
    leavingHost = h;
    stopTalking();
    setFlag(boxEl, "tucked", true);
    setTimeout(() => {
      if (leavingHost !== h) return; // 中途又要顯示
      leavingHost = null;
      h.remove();
      if (host === h) host = shadow = imgEl = boxEl = null;
    }, 700);
  }

  function clampPosition(p) {
    // 圖還沒載入時 offsetWidth 是 0，用設定的大小代替，免得右下角 24px 被推成 40px
    const w = (boxEl && boxEl.offsetWidth) || settings.size;
    const h = (boxEl && boxEl.offsetHeight) || settings.size;
    const maxR = Math.max(0, window.innerWidth - Math.min(w, 40));
    const maxB = Math.max(0, window.innerHeight - Math.min(h, 40));
    return {
      right: Math.min(Math.max(p.right, -w + 40), maxR),
      bottom: Math.min(Math.max(p.bottom, -h + 40), maxB)
    };
  }

  function applyLayout() {
    if (!boxEl) return;
    imgEl.style.width = settings.size + "px";
    const p = clampPosition(position);
    boxEl.style.right = p.right + "px";
    boxEl.style.bottom = p.bottom + "px";
  }

  function enableDrag() {
    let start = null;
    boxEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY, right: position.right, bottom: position.bottom };
      boxEl.setPointerCapture(e.pointerId);
      setFlag(boxEl, "dragging", true);
      e.preventDefault();
    });
    boxEl.addEventListener("pointermove", (e) => {
      if (!start) return;
      position = clampPosition({
        right: start.right - (e.clientX - start.x),
        bottom: start.bottom - (e.clientY - start.y)
      });
      boxEl.style.right = position.right + "px";
      boxEl.style.bottom = position.bottom + "px";
    });
    const end = () => {
      if (!start) return;
      start = null;
      setFlag(boxEl, "dragging", false);
      safeStorage(() => chrome.storage.local.set({ position }));
    };
    boxEl.addEventListener("pointerup", end);
    boxEl.addEventListener("pointercancel", end);
  }

  // ---------- 網址鎖定 ----------
  // 某個網址第一次出現 {{…}} 標籤 → 記下這個網址；之後在這個網址角色一直顯示。
  // 只存網址（不含 ? 後面的查詢和 # 後面），存在這台電腦的 chrome.storage.local，不同步、不上傳。
  const LOCK_MAX = 500;
  let lockedUrls = {};

  function urlKey() {
    return location.protocol === "file:" ? location.href.split("#")[0] : location.origin + location.pathname;
  }
  let curKey = urlKey();

  function isLocked() { return !!lockedUrls[curKey]; }

  function lockCurrentUrl() {
    if (isLocked()) return;
    const key = curKey, at = Date.now();
    lockedUrls = Object.assign({}, lockedUrls, { [key]: at });
    // 存的時候重讀一次再合併，不會用這個分頁的舊副本蓋掉別的分頁鎖的網址
    safeStorage(() => chrome.storage.local.get({ lockedUrls: {} }, (l) => {
      const merged = Object.assign({}, l.lockedUrls || {}, { [key]: at });
      const keys = Object.keys(merged);
      if (keys.length > LOCK_MAX) {
        keys.sort((a, b) => merged[a] - merged[b]);
        for (const k of keys.slice(0, keys.length - LOCK_MAX)) delete merged[k];
      }
      chrome.storage.local.set({ lockedUrls: merged });
    }));
  }

  // 單頁應用（例如聊天網站換對話）網址會變但頁面不重新載入，每秒看一次
  let urlTimer = null;
  function checkUrlChange() {
    const k = urlKey();
    if (k === curKey) return;
    curKey = k;
    hiddenByUser = false;
    // 換頁後 1.5 秒內載進來的是舊對話的標籤，只記數量、不開口
    tagCount = 0;
    tagBaselineUntil = Date.now() + 1500;
    // 不沿用上一個網址（上一段對話）的表情；新內容進來時監看會找到新的標籤
    currentMood = M.FALLBACK;
    clearTimeout(calmTimer);
    calmTimer = null;
    stopTalking();
    if (imgEl) setImage(currentMood);
    applyState();
    scheduleIdle();
  }

  // ---------- 監看 ----------
  function scheduleScan(root) {
    pendingRoots.add(root);
    if (scanTimer) return;
    scanTimer = setTimeout(runScan, 150);
  }

  function runScan() {
    scanTimer = null;
    const roots = Array.from(pendingRoots).filter((r) => r && r.isConnected);
    pendingRoots.clear();
    if (!active || !roots.length) return;
    // 依文件順序排，取最後面（最新）的標籤
    roots.sort((a, b) =>
      a === b ? 0 : (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    for (let i = roots.length - 1; i >= 0; i--) {
      const name = lastTagIn(collectText(roots[i]));
      if (name) { foundTag(name); return; }
    }
  }

  // ---------- 過一陣子回到「平常」 ----------
  // 頁面文字停下來 calmSec 秒後回到平常（角色留著）；文字還在出來就一直重新計時。
  let calmTimer = null;
  function scheduleCalm() {
    clearTimeout(calmTimer);
    calmTimer = null;
    const sec = Number(settings.calmSec) || 0;
    if (sec > 0 && currentMood !== M.FALLBACK) calmTimer = setTimeout(calmDown, sec * 1000);
  }
  function calmDown() {
    calmTimer = null;
    if (currentMood === M.FALLBACK) return;
    currentMood = M.FALLBACK;
    setImage(currentMood);
    scheduleIdle();
  }

  function foundTag(rawName) {
    checkUrlChange();
    if (isNewTag()) startTalking();
    const mood = normalizeMood(rawName);
    if (mood !== currentMood || idleState) {
      currentMood = mood;
      idleState = "";
      stopIdleMouth();
      if (imgEl) { setFlag(imgEl, "idle", false); setFlag(imgEl, "sleep", false); boxEl.querySelectorAll(".zzz").forEach((z) => z.remove()); }
      setImage(mood);
    }
    scheduleCalm();
    scheduleIdle();
    if (!isLocked()) {
      lockCurrentUrl();
      applyState(); // 第一次出現標籤 → 浮出來
    }
  }

  function startWatching() {
    if (observer) return;
    // 先看一次頁面上已有的文字
    const pageText = collectText(document.body);
    const name = lastTagIn(pageText);
    tagCount = countTags(pageText); // 已經在頁面上的標籤不算新的
    currentMood = name ? normalizeMood(name) : M.FALLBACK;
    if (name) lockCurrentUrl();
    scheduleCalm();

    observer = new MutationObserver((mutations) => {
      let textMoved = false;
      for (const mu of mutations) {
        if (host && (mu.target === host || host.contains(mu.target))) continue;
        if (mu.type === "characterData") {
          if (mu.target.parentElement) {
            scheduleScan(mu.target.parentElement);
            if (!isSkipped(mu.target.parentElement) && /\S/.test(mu.target.data)) textMoved = true;
          }
        } else {
          for (const n of mu.addedNodes) {
            if (n === host) continue;
            if (n.nodeType === Node.ELEMENT_NODE) scheduleScan(n);
            else if (n.nodeType === Node.TEXT_NODE && n.parentElement) scheduleScan(n.parentElement);
            if (!textMoved && /\S/.test(n.textContent || "") && !isSkipped(n.nodeType === Node.ELEMENT_NODE ? n : n.parentElement)) textMoved = true;
          }
        }
      }
      if (textMoved) { noteTextActivity(); if (calmTimer) scheduleCalm(); }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    urlTimer = setInterval(checkUrlChange, 1000);
    if (imgEl) setImage(currentMood); // 例如快速關掉又打開：圖層還在，要換回頁面上的表情
    scheduleIdle();
  }

  function stopWatching() {
    clearIdleTimers();
    wakeUp();
    if (observer) observer.disconnect();
    observer = null;
    clearInterval(urlTimer);
    urlTimer = null;
    clearTimeout(calmTimer);
    calmTimer = null;
    stopTalking();
    pendingRoots.clear();
    clearTimeout(scanTimer);
    scanTimer = null;
  }

  // ---------- 設定 ----------
  function siteAllowed() {
    const v = settings.sites && settings.sites[HOST_KEY];
    return typeof v === "boolean" ? v : !!settings.defaultOn;
  }

  let loaded = false; // 設定和鎖定清單讀進來了沒
  function applyState() {
    if (!loaded) return;
    const shouldWatch = !!settings.enabled && siteAllowed();
    active = shouldWatch;
    if (!shouldWatch) {
      // 關掉時連文字都不讀
      stopWatching();
      hideOverlay();
      currentMood = M.FALLBACK;
      return;
    }
    startWatching();
    if (!settings.talk) stopTalking();
    // 只有「出現過標籤的網址」才顯示；顯示後不會自己消失（除非按 ×）
    if (isLocked() && !hiddenByUser) { showOverlay(); applyLayout(); }
    else hideOverlay();
  }

  function safeStorage(fn) {
    try { return fn(); } catch (e) { /* 擴充功能已重新載入，忽略 */ }
  }

  safeStorage(() => {
    chrome.storage.sync.get(M.DEFAULTS, (s) => {
      settings = Object.assign({}, M.DEFAULTS, s);
      chrome.storage.local.get({ position, lockedUrls: {}, size: null }, (l) => {
        position = l.position || position;
        if (l.size) settings.size = l.size; // 尺寸存本機；舊版存在同步設定裡的值當預設
        lockedUrls = l.lockedUrls || {};
        loaded = true;
        applyState();
      });
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "sync") {
        for (const k of Object.keys(changes)) if (k !== "size") settings[k] = changes[k].newValue;
        applyState();
        if (changes.calmSec && active) scheduleCalm(); // 改了秒數就重新計時
      } else if (area === "local") {
        if (changes.size && changes.size.newValue) {
          settings.size = changes.size.newValue; // 拖滑桿 → 每一格即時套用
          applyLayout();
        }
        if (changes.position && changes.position.newValue) {
          position = changes.position.newValue;
          applyLayout();
        }
        if (changes.lockedUrls) {
          // 別的分頁鎖了網址，或設定頁清除了鎖定
          lockedUrls = changes.lockedUrls.newValue || {};
          applyState();
        }
      }
    });

    // 只回答工具列小視窗的問題：這是哪個網站、目前什麼表情、有沒有鎖定、有沒有被 × 隱藏
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "moodbuddy:status") {
        checkUrlChange();
        reply({ host: HOST_KEY, mood: active ? currentMood : null, hidden: hiddenByUser, active, locked: isLocked() });
      } else if (msg.type === "moodbuddy:show") {
        hiddenByUser = false;
        applyState();
        reply({ ok: true });
      } else if (msg.type === "moodbuddy:unlock") {
        lockedUrls = Object.assign({}, lockedUrls);
        delete lockedUrls[curKey];
        safeStorage(() => chrome.storage.local.set({ lockedUrls }));
        applyState();
        reply({ ok: true });
      }
    });
  });

  window.addEventListener("resize", applyLayout);
})();
