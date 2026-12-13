// 表情名稱與共用設定（content script、popup、options 都會載入這個檔）
// 新增表情：在 MOODS 加名稱，再把 images/<名稱>.png 放進去即可。
var MOODBUDDY = {
  MOODS: [
    "平常", "傲嬌哼", "得意", "生氣", "害羞", "驚訝", "擔心提醒",
    "開心", "無奈", "工作中", "送達收件", "等你拍板", "出包了", "發呆", "睡覺"
  ],
  // 英文名稱（不分大小寫，空白、底線、連字號都忽略：Your Call = your_call = yourcall）
  // 每個表情第一個英文名是主要的，教學和提示詞用它；後面是也能用的別名。
  EN: {
    "平常": ["normal", "neutral", "calm"],
    "傲嬌哼": ["tsundere", "hmph", "pout"],
    "得意": ["smug", "proud"],
    "生氣": ["angry", "mad"],
    "害羞": ["shy", "blush", "embarrassed"],
    "驚訝": ["surprised", "shocked", "wow"],
    "擔心提醒": ["worried", "warning", "reminder", "concerned"],
    "開心": ["happy", "joy", "glad"],
    "無奈": ["helpless", "sigh", "resigned"],
    "工作中": ["working", "busy", "thinking"],
    "送達收件": ["delivered", "done", "finished"],
    "等你拍板": ["your call", "decide", "waiting"],
    "出包了": ["oops", "error", "failed"],
    "發呆": ["daydream", "spacing out", "zoned out"],
    "睡覺": ["sleepy", "sleep", "tired"]
  },
  // 中文別名（檔名以外也認得的中文名稱）
  ZH: {
    "睡覺": ["打瞌睡", "想睡"]
  },
  // 日文名稱（第一個是主要的）
  JA: {
    "平常": ["ふつう", "普通"],
    "傲嬌哼": ["ツンデレ", "ふん"],
    "得意": ["ドヤ顔", "ドヤ"],
    "生氣": ["怒り", "おこ"],
    "害羞": ["照れ", "てれ"],
    "驚訝": ["びっくり", "驚き"],
    "擔心提醒": ["心配", "注意"],
    "開心": ["うれしい", "嬉しい", "楽しい"],
    "無奈": ["やれやれ", "しょんぼり"],
    "工作中": ["作業中"],
    "送達收件": ["完了", "お届け"],
    "等你拍板": ["判断待ち", "確認待ち"],
    "出包了": ["やらかし", "しまった"],
    "發呆": ["ぼーっと", "ぼんやり"],
    "睡覺": ["うとうと", "眠い"]
  },
  FALLBACK: "平常",
  // 閒置時用的圖（不是標籤表情；沒有這兩張圖就用平常的圖加動畫）
  IDLE: "發呆",
  SLEEP: "睡覺",
  DEFAULTS: {
    enabled: true,      // 總開關
    size: 160,          // 圖片寬度（px）
    calmSec: 30,        // 換表情後，頁面文字停下來幾秒就回到「平常」（0＝不回）
    talk: true,        // 文字還在出來時嘴巴會動（需要 <表情>_open.png）
    idleSec: 60,        // 平常、文字沒在動多久開始發呆（0＝不發呆）
    sleepSec: 300,      // 多久開始打瞌睡（0＝不打瞌睡）
    defaultOn: true,    // 不在清單裡的網站要不要顯示
    sites: {}           // { "claude.ai": true, "example.com": false }
  },
  SIZE_MIN: 60,
  SIZE_MAX: 480
};

// 標籤名稱 → 表情（中文原名或英文名都可以）；認不得回 null
MOODBUDDY.aliasKey = function (s) { return String(s).toLowerCase().replace(/[\s_\-]+/g, ""); };
MOODBUDDY.ALIAS = (function () {
  var map = {};
  MOODBUDDY.MOODS.forEach(function (zh) {
    map[zh] = zh;
    (MOODBUDDY.EN[zh] || []).concat(MOODBUDDY.JA[zh] || [], MOODBUDDY.ZH[zh] || []).forEach(function (en) { map[MOODBUDDY.aliasKey(en)] = zh; });
  });
  return map;
})();
MOODBUDDY.resolve = function (name) {
  if (name == null) return null;
  var s = String(name).trim();
  return MOODBUDDY.ALIAS[s] || MOODBUDDY.ALIAS[MOODBUDDY.aliasKey(s)] || null;
};
