# 商店介紹 · Store listings · ストア掲載文

Chrome 線上應用程式商店和 Firefox 附加元件（AMO）上架用的文字，三種語言各一份：

| 檔案 | 語言 |
|---|---|
| [zh-TW.md](zh-TW.md) | 中文（繁體） |
| [en.md](en.md) | English |
| [ja.md](ja.md) | 日本語 |

每份都有：名稱、短描述（Chrome 上限 132 字元、AMO 上限 250 字元）、詳細說明、截圖上的文字（5 張）。

- **Chrome**：開發人員資訊主頁 →「商店資訊」→ 右上角語言選單逐一加語言，貼對應的檔案。
- **Firefox AMO**：編輯產品頁面 →「描述附加元件」→ 語言下拉選單切換後貼上。
- 截圖：`docs/screenshots/<語言>-<1~5>.png`（1280×800，zh／en／ja 各 5 張），順序跟各檔「截圖文字」一樣。Chrome 和 AMO 用同一組。
- 改截圖：改 `docs/screenshots/scene.html` 後用 Chrome headless 重新截（`?scene=1~5&lang=zh|en|ja`）。
