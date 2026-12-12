// 表情名稱與共用設定（content script、popup、options 都會載入這個檔）
// 新增表情：在 MOODS 加名稱，再把 images/<名稱>.png 放進去即可。
var MOODBUDDY = {
  MOODS: [
    "平常", "傲嬌哼", "得意", "生氣", "害羞", "驚訝", "擔心提醒",
    "開心", "無奈", "工作中", "送達收件", "等你拍板", "出包了"
  ],
  FALLBACK: "平常",
  DEFAULTS: {
    enabled: true,      // 總開關
    size: 160,          // 圖片寬度（px）
    calmSec: 30,        // 換表情後，頁面文字停下來幾秒就回到「平常」（0＝不回）
    talk: true,        // 文字還在出來時嘴巴會動（需要 <表情>_open.png）
    defaultOn: true,    // 不在清單裡的網站要不要顯示
    sites: {}           // { "claude.ai": true, "example.com": false }
  },
  SIZE_MIN: 60,
  SIZE_MAX: 480
};
