// 不碰視窗的核心邏輯：讀標籤、讀 Claude Code 對話紀錄、設定檔、前景 app 規則、安裝 hook。
// 測試專案直接編這個檔，所以這裡不能用 WPF。
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MoodBuddy
{
    public static class Moods
    {
        public static readonly string[] All =
            { "平常", "傲嬌哼", "得意", "生氣", "害羞", "驚訝", "擔心提醒", "開心", "無奈", "工作中", "送達收件", "等你拍板", "出包了", "發呆", "睡覺" };
        public const string Fallback = "平常";
        /// <summary>閒置時用的圖（不是標籤表情；沒有就用平常的圖加動畫）。</summary>
        public const string Idle = "發呆";
        public const string Sleep = "睡覺";
        public const string Working = "工作中";
        public const string Waiting = "等你拍板";

        static readonly Regex Tag = new Regex(@"\{\{\s*([^{}\r\n]{1,16}?)\s*\}\}", RegexOptions.Compiled);

        /// <summary>文字裡最後一個 {{…}} 標籤的名稱；沒有就回 null。</summary>
        public static string? LastTag(string? text)
        {
            if (string.IsNullOrEmpty(text)) return null;
            string? last = null;
            foreach (Match m in Tag.Matches(text)) last = m.Groups[1].Value.Trim();
            return last;
        }

        /// <summary>英文名稱（跟瀏覽器外掛的 moods.js 同一份）。第一個是主要名稱，後面是別名。
        /// 不分大小寫，空白、底線、連字號都忽略：Your Call = your_call = yourcall。</summary>
        public static readonly Dictionary<string, string[]> English = new()
        {
            ["平常"] = new[] { "normal", "neutral", "calm" },
            ["傲嬌哼"] = new[] { "tsundere", "hmph", "pout" },
            ["得意"] = new[] { "smug", "proud" },
            ["生氣"] = new[] { "angry", "mad" },
            ["害羞"] = new[] { "shy", "blush", "embarrassed" },
            ["驚訝"] = new[] { "surprised", "shocked", "wow" },
            ["擔心提醒"] = new[] { "worried", "warning", "reminder", "concerned" },
            ["開心"] = new[] { "happy", "joy", "glad" },
            ["無奈"] = new[] { "helpless", "sigh", "resigned" },
            ["工作中"] = new[] { "working", "busy", "thinking" },
            ["送達收件"] = new[] { "delivered", "done", "finished" },
            ["等你拍板"] = new[] { "your call", "decide", "waiting" },
            ["出包了"] = new[] { "oops", "error", "failed" },
            ["發呆"] = new[] { "daydream", "spacing out", "zoned out" },
            ["睡覺"] = new[] { "sleepy", "sleep", "tired" },
        };

        /// <summary>日文名稱（跟 moods.js 同一份；第一個是主要名稱）。</summary>
        public static readonly Dictionary<string, string[]> Japanese = new()
        {
            ["平常"] = new[] { "ふつう", "普通" },
            ["傲嬌哼"] = new[] { "ツンデレ", "ふん" },
            ["得意"] = new[] { "ドヤ顔", "ドヤ" },
            ["生氣"] = new[] { "怒り", "おこ" },
            ["害羞"] = new[] { "照れ", "てれ" },
            ["驚訝"] = new[] { "びっくり", "驚き" },
            ["擔心提醒"] = new[] { "心配", "注意" },
            ["開心"] = new[] { "うれしい", "嬉しい", "楽しい" },
            ["無奈"] = new[] { "やれやれ", "しょんぼり" },
            ["工作中"] = new[] { "作業中" },
            ["送達收件"] = new[] { "完了", "お届け" },
            ["等你拍板"] = new[] { "判断待ち", "確認待ち" },
            ["出包了"] = new[] { "やらかし", "しまった" },
            ["發呆"] = new[] { "ぼーっと", "ぼんやり" },
            ["睡覺"] = new[] { "うとうと", "眠い" },
        };

        /// <summary>中文別名（檔名以外也認得的中文名稱）。</summary>
        public static readonly Dictionary<string, string[]> ChineseAlias = new()
        {
            ["睡覺"] = new[] { "打瞌睡", "想睡" },
        };

        static string AliasKey(string s) => Regex.Replace(s.ToLowerInvariant(), @"[\s_\-]+", "");

        static readonly Dictionary<string, string> Alias = BuildAlias();
        static Dictionary<string, string> BuildAlias()
        {
            var map = new Dictionary<string, string>();
            foreach (var zh in All)
            {
                map[zh] = zh;
                if (English.TryGetValue(zh, out var ens))
                    foreach (var en in ens) map[AliasKey(en)] = zh;
                if (Japanese.TryGetValue(zh, out var jas))
                    foreach (var ja in jas) map[AliasKey(ja)] = zh;
                if (ChineseAlias.TryGetValue(zh, out var zhs))
                    foreach (var z in zhs) map[AliasKey(z)] = zh;
            }
            return map;
        }

        /// <summary>中文或英文名稱 → 表情；認不得回 null。</summary>
        public static string? Resolve(string? name)
        {
            if (name == null) return null;
            var s = name.Trim();
            return Alias.TryGetValue(s, out var a) ? a : Alias.TryGetValue(AliasKey(s), out var b) ? b : null;
        }

        /// <summary>不認識的名稱一律當「平常」。</summary>
        public static string Normalize(string? name) => Resolve(name) ?? Fallback;
    }

    /// <summary>資料放在 %LOCALAPPDATA%\MoodBuddy（測試時用環境變數 MOODBUDDY_DATA 換地方）。</summary>
    public static class Paths
    {
        public static string DataDir
        {
            get
            {
                var d = Environment.GetEnvironmentVariable("MOODBUDDY_DATA");
                if (string.IsNullOrWhiteSpace(d))
                    d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MoodBuddy");
                Directory.CreateDirectory(d);
                return d;
            }
        }
        public static string SettingsFile => Path.Combine(DataDir, "settings.json");
        /// <summary>hook 寫、桌寵讀：最新的表情。</summary>
        public static string MoodFile => Path.Combine(DataDir, "mood.json");
        /// <summary>桌寵寫：目前狀態（給測試和除錯看）。</summary>
        public static string StateFile => Path.Combine(DataDir, "state.json");
    }

    public class Settings
    {
        // 外觀與位置（基準點：螢幕工作區右下角；X＝離右邊、Y＝離下面）
        public double Size { get; set; } = 160;
        public double X { get; set; } = 24;
        public double Y { get; set; } = 24;
        public bool PositionSaved { get; set; }
        /// <summary>位置是相對哪台螢幕（螢幕的裝置名稱）；空白＝主螢幕。</summary>
        public string Monitor { get; set; } = "";
        public int CalmSec { get; set; } = 30;
        /// <summary>平常表情、沒有新動靜多久開始發呆（秒，0＝不發呆）。</summary>
        public double IdleSec { get; set; } = 60;
        /// <summary>多久開始打瞌睡（秒，0＝不打瞌睡）。</summary>
        public double SleepSec { get; set; } = 300;
        public bool Talk { get; set; } = true;

        // 左鍵點兩下：url＝開網址、run＝執行程式或檔案、none＝不做事
        public string DoubleClickAction { get; set; } = "url";
        public string DoubleClickUrl { get; set; } = "https://claude.ai/messages";
        /// <summary>用哪個瀏覽器開網址；空白＝系統預設瀏覽器。</summary>
        public string Browser { get; set; } = "chrome";
        public string DoubleClickRun { get; set; } = "";

        // 只在特定 app 顯示：前景視窗的程式名稱或標題符合任何一條就顯示
        public bool OnlyInApps { get; set; } = true;
        public List<string> AppProcesses { get; set; } = new() { "claude" };
        public List<string> AppTitleKeywords { get; set; } = new() { "Claude" };

        /// <summary>Claude Code 的 hook 叫起來時，桌寵沒開就順便打開。</summary>
        public bool AutoStartFromHook { get; set; } = true;

        static readonly JsonSerializerOptions Json = new() { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

        public static Settings Load()
        {
            try
            {
                if (File.Exists(Paths.SettingsFile))
                    return JsonSerializer.Deserialize<Settings>(SharedFile.ReadAllText(Paths.SettingsFile)) ?? new Settings();
            }
            catch { /* 壞掉的設定檔就用預設值 */ }
            return new Settings();
        }

        /// <summary>存檔；失敗（檔案被占用、磁碟滿）回 false，不丟例外。</summary>
        public bool Save() =>
            SharedFile.WriteAtomic(Paths.SettingsFile, JsonSerializer.Serialize(this, Json));

        public Settings Clone() => JsonSerializer.Deserialize<Settings>(JsonSerializer.Serialize(this))!;
    }

    /// <summary>桌寵和 hook 會同時讀寫同一個檔：讀的時候不擋別人寫，寫的時候先寫暫存檔再換上去，被占用就重試。</summary>
    public static class SharedFile
    {
        public static string ReadAllText(string path)
        {
            using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var sr = new StreamReader(fs, Encoding.UTF8);
            return sr.ReadToEnd();
        }

        public static bool WriteAtomic(string path, string text)
        {
            var tmp = path + "." + Environment.ProcessId + "." + Guid.NewGuid().ToString("N")[..8] + ".tmp";
            try
            {
                File.WriteAllText(tmp, text, new UTF8Encoding(false));
                for (int i = 0; i < 10; i++)
                {
                    try { File.Move(tmp, path, true); return true; }
                    catch (IOException) { System.Threading.Thread.Sleep(30); }
                    catch (UnauthorizedAccessException) { System.Threading.Thread.Sleep(30); }
                }
                // 一直換不上去（別人開著檔案不放）→ 直接覆寫原檔內容。
                // 讀到寫一半的內容會解析失敗，下一次輪詢就會讀到完整的。
                using (var fs = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete))
                using (var sw = new StreamWriter(fs, new UTF8Encoding(false)))
                    sw.Write(text);
                try { File.Delete(tmp); } catch { }
                return true;
            }
            catch
            {
                try { File.Delete(tmp); } catch { }
                return false;
            }
        }
    }

    /// <summary>前景視窗符不符合「只在特定 app 顯示」的規則。</summary>
    public static class AppFilter
    {
        public static bool Matches(Settings s, string? processName, string? windowTitle)
        {
            if (!s.OnlyInApps) return true;
            var p = (processName ?? "").Trim();
            if (p.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) p = p[..^4];
            foreach (var want in s.AppProcesses)
            {
                var w = want.Trim();
                if (w.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) w = w[..^4];
                if (w.Length > 0 && string.Equals(p, w, StringComparison.OrdinalIgnoreCase)) return true;
            }
            var t = windowTitle ?? "";
            foreach (var k in s.AppTitleKeywords)
                if (k.Trim().Length > 0 && t.IndexOf(k.Trim(), StringComparison.OrdinalIgnoreCase) >= 0) return true;
            return false;
        }
    }

    /// <summary>hook 傳給桌寵的訊息。</summary>
    public class MoodMessage
    {
        public string Mood { get; set; } = Moods.Fallback;
        /// <summary>這則是不是剛回覆完（要做說話動畫、之後回到平常）。</summary>
        public bool Reply { get; set; }
        public string Event { get; set; } = "";
        public long Time { get; set; }

        public static void Write(MoodMessage m)
        {
            m.Time = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            SharedFile.WriteAtomic(Paths.MoodFile, JsonSerializer.Serialize(m));
        }

        public static MoodMessage? Read()
        {
            try { return JsonSerializer.Deserialize<MoodMessage>(SharedFile.ReadAllText(Paths.MoodFile)); }
            catch { return null; }
        }
    }

    /// <summary>Claude Code hook：從 stdin 的 JSON 決定表情。</summary>
    public static class Hook
    {
        /// <summary>回傳要顯示的訊息；不用換表情就回 null。只看事件和最後一則回覆，不存任何對話內容。</summary>
        public static MoodMessage? Decide(string stdinJson)
        {
            JsonNode? j;
            try { j = JsonNode.Parse(stdinJson); } catch { return null; }
            if (j == null) return null;
            var ev = j["hook_event_name"]?.GetValue<string>() ?? "";
            switch (ev)
            {
                case "UserPromptSubmit":
                    return new MoodMessage { Mood = Moods.Working, Event = ev };
                case "Notification":
                    return new MoodMessage { Mood = Moods.Waiting, Event = ev };
                case "Stop":
                    string? text = null;
                    try { text = j["last_assistant_message"]?.GetValue<string>(); } catch { }
                    var tag = Moods.LastTag(text);
                    if (tag == null)
                    {
                        var path = j["transcript_path"]?.GetValue<string>();
                        if (!string.IsNullOrEmpty(path)) tag = Moods.LastTag(Transcript.LastReplyText(path));
                    }
                    // 有讀到標籤才算「開口」；沒標籤的回覆只回到平常、不講話
                    return new MoodMessage { Mood = Moods.Normalize(tag), Event = ev, Reply = Moods.Resolve(tag) != null };
                default:
                    return null;
            }
        }
    }

    /// <summary>讀 Claude Code 的對話紀錄（JSONL）：最後一次使用者發問之後，Claude 回的所有文字。</summary>
    public static class Transcript
    {
        public static string LastReplyText(string path, int tailBytes = 4 * 1024 * 1024)
        {
            if (!File.Exists(path)) return "";
            string tail;
            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            {
                var start = Math.Max(0, fs.Length - tailBytes);
                fs.Seek(start, SeekOrigin.Begin);
                using var sr = new StreamReader(fs, Encoding.UTF8);
                tail = sr.ReadToEnd();
            }
            var lines = tail.Split('\n');
            var parts = new List<string>();
            for (int i = lines.Length - 1; i >= 0; i--)
            {
                var line = lines[i].Trim();
                if (line.Length == 0 || line[0] != '{') continue;
                JsonNode? n;
                try { n = JsonNode.Parse(line); } catch { continue; }
                var type = n?["type"]?.GetValue<string>();
                if (type == "assistant")
                {
                    var content = n!["message"]?["content"];
                    if (content is JsonArray arr)
                    {
                        var texts = arr.Where(c => c?["type"]?.GetValue<string>() == "text")
                                       .Select(c => c!["text"]?.GetValue<string>() ?? "").ToList();
                        for (int k = texts.Count - 1; k >= 0; k--) parts.Add(texts[k]);
                    }
                    else if (content is JsonValue v && v.TryGetValue<string>(out var s)) parts.Add(s);
                }
                else if (type == "user" && IsRealPrompt(n!))
                {
                    break; // 這之前是上一輪的對話
                }
            }
            parts.Reverse();
            return string.Join("\n", parts);
        }

        // 工具結果也是 type=user，要跳過；真正的使用者發問是字串或含 text 的內容
        static bool IsRealPrompt(JsonNode n)
        {
            var c = n["message"]?["content"];
            if (c is JsonValue) return true;
            if (c is JsonArray arr) return arr.Any(x => x?["type"]?.GetValue<string>() == "text");
            return false;
        }
    }

    /// <summary>把桌寵的 hook 加進（或移出）Claude Code 的 settings.json，不動其它設定。</summary>
    public static class HookInstaller
    {
        public static readonly string[] Events = { "UserPromptSubmit", "Stop", "Notification" };
        const string Marker = "--hook";

        public static string DefaultSettingsPath =>
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".claude", "settings.json");

        /// <summary>Claude Code 在 Windows 上用 bash 跑 hook，路徑用斜線並加引號。</summary>
        public static string CommandFor(string exePath) => "\"" + exePath.Replace('\\', '/') + "\" " + Marker;

        public static bool IsOurs(string? command) =>
            command != null && command.Contains(Marker) && command.IndexOf("MoodBuddy", StringComparison.OrdinalIgnoreCase) >= 0;

        public static string Install(string settingsJson, string exePath)
        {
            var root = Parse(settingsJson);
            var hooks = root["hooks"] as JsonObject ?? new JsonObject();
            root["hooks"] = hooks;
            var cmd = CommandFor(exePath);
            foreach (var ev in Events)
            {
                var list = hooks[ev] as JsonArray ?? new JsonArray();
                hooks[ev] = list;
                RemoveOurs(list);
                list.Add(new JsonObject
                {
                    ["hooks"] = new JsonArray(new JsonObject { ["type"] = "command", ["command"] = cmd, ["timeout"] = 10 })
                });
            }
            return root.ToJsonString(new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
        }

        public static string Uninstall(string settingsJson)
        {
            var root = Parse(settingsJson);
            if (root["hooks"] is JsonObject hooks)
            {
                foreach (var ev in Events)
                {
                    if (hooks[ev] is not JsonArray list) continue;
                    RemoveOurs(list);
                    if (list.Count == 0) hooks.Remove(ev);
                }
                if (hooks.Count == 0) root.Remove("hooks");
            }
            return root.ToJsonString(new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
        }

        public static bool IsInstalled(string settingsJson)
        {
            var root = Parse(settingsJson);
            if (root["hooks"] is not JsonObject hooks) return false;
            return Events.All(ev => hooks[ev] is JsonArray list && list.Any(HasOurs));
        }

        static JsonObject Parse(string json) =>
            string.IsNullOrWhiteSpace(json) ? new JsonObject() : (JsonNode.Parse(json) as JsonObject ?? new JsonObject());

        static bool HasOurs(JsonNode? group) =>
            group?["hooks"] is JsonArray hs && hs.Any(h => IsOurs(h?["command"]?.GetValue<string>()));

        // 只拿掉我們自己的那一條；同一組裡別人的 hook 留著
        static void RemoveOurs(JsonArray list)
        {
            for (int i = list.Count - 1; i >= 0; i--)
            {
                if (list[i]?["hooks"] is not JsonArray hs) continue;
                for (int k = hs.Count - 1; k >= 0; k--)
                    if (IsOurs(hs[k]?["command"]?.GetValue<string>())) hs.RemoveAt(k);
                if (hs.Count == 0) list.RemoveAt(i);
            }
        }
    }
}
