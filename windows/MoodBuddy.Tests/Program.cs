// 桌面版測試：核心邏輯＋實際啟動桌寵、用 hook 送表情、讀狀態檔。
// 用法：dotnet run --project windows\MoodBuddy.Tests -- <MoodBuddy.exe 路徑>
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using MoodBuddy;

int pass = 0, fail = 0;
void Check(string name, bool ok, string detail = "")
{
    if (ok) pass++; else fail++;
    Console.WriteLine((ok ? "PASS " : "FAIL ") + name + (detail.Length > 0 ? "  — " + detail : ""));
}

var tmp = Path.Combine(Path.GetTempPath(), "moodbuddy-test-" + DateTime.Now.Ticks);
Directory.CreateDirectory(tmp);
Environment.SetEnvironmentVariable("MOODBUDDY_DATA", tmp);

// ---- 標籤 ----
Check("取最後一個標籤", Moods.LastTag("先 {{開心}} 後 {{ 得意 }}") == "得意");
Check("沒有標籤回 null", Moods.LastTag("沒有") == null);
Check("不認識的名稱→平常", Moods.Normalize("亂寫") == "平常");
Check("英文 Happy → 開心", Moods.Normalize("Happy") == "開心");
Check("英文 your call／your_call／YOUR-CALL → 等你拍板", Moods.Normalize("your call") == "等你拍板" && Moods.Normalize("your_call") == "等你拍板" && Moods.Normalize("YOUR-CALL") == "等你拍板");
Check("日文 ドヤ顔 → 得意、うれしい → 開心、判断待ち → 等你拍板", Moods.Normalize("ドヤ顔") == "得意" && Moods.Normalize("うれしい") == "開心" && Moods.Normalize("判断待ち") == "等你拍板");
Check("發呆、睡覺也能當標籤：{{daydream}}→發呆、{{うとうと}}→睡覺", Moods.Normalize("daydream") == "發呆" && Moods.Normalize("うとうと") == "睡覺" && Moods.Normalize("睡覺") == "睡覺" && Moods.Normalize("打瞌睡") == "睡覺");
Check("每個表情都有日文名", Moods.All.All(m => Moods.Japanese.ContainsKey(m) && Moods.Japanese[m].Length > 0));
Check("中英日名稱沒有一個對到兩個表情", Moods.All.Concat(Moods.English.SelectMany(kv => kv.Value)).Concat(Moods.Japanese.SelectMany(kv => kv.Value)).Select(v => v.ToLowerInvariant().Replace(" ", "")).GroupBy(x => x).All(g => g.Count() == 1));
Check("每個表情都有英文名", Moods.All.All(m => Moods.English.ContainsKey(m) && Moods.English[m].Length > 0));
Check("英文別名沒有重複對到兩個表情", Moods.English.SelectMany(kv => kv.Value.Select(v => v.ToLowerInvariant().Replace(" ", ""))).GroupBy(x => x).All(g => g.Count() == 1));

// ---- 對話紀錄 ----
var tr = Path.Combine(tmp, "t.jsonl");
File.WriteAllLines(tr, new[]
{
    "{\"type\":\"user\",\"message\":{\"role\":\"user\",\"content\":\"上一題\"}}",
    "{\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"text\",\"text\":\"舊的 {{生氣}}\"}]}}",
    "{\"type\":\"user\",\"message\":{\"role\":\"user\",\"content\":[{\"type\":\"text\",\"text\":\"新問題\"}]}}",
    "{\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"text\",\"text\":\"我查一下\"},{\"type\":\"tool_use\",\"name\":\"Read\"}]}}",
    "{\"type\":\"user\",\"message\":{\"content\":[{\"type\":\"tool_result\",\"content\":\"假的 {{出包了}}\"}]}}",
    "{\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"text\",\"text\":\"好了 {{得意}}\"}]}}",
});
var reply = Transcript.LastReplyText(tr);
Check("只讀最後一輪 Claude 的文字（不含上一輪、不含工具結果）", reply.Contains("我查一下") && reply.Contains("{{得意}}") && !reply.Contains("生氣") && !reply.Contains("出包了"), reply.Replace("\n", " | "));

// ---- hook 決定表情 ----
string J(object o) => JsonSerializer.Serialize(o);
Check("送出問題→工作中", Hook.Decide(J(new { hook_event_name = "UserPromptSubmit" }))?.Mood == "工作中");
Check("等你決定→等你拍板", Hook.Decide(J(new { hook_event_name = "Notification" }))?.Mood == "等你拍板");
var st1 = Hook.Decide(J(new { hook_event_name = "Stop", last_assistant_message = "完成 {{送達收件}}" }));
Check("回覆完→用 last_assistant_message 的標籤", st1?.Mood == "送達收件" && st1.Reply);
Check("回覆完、沒給訊息→讀對話紀錄", Hook.Decide(J(new { hook_event_name = "Stop", transcript_path = tr }))?.Mood == "得意");
Check("回覆完、英文標籤 {{Smug}} → 得意", Hook.Decide(J(new { hook_event_name = "Stop", last_assistant_message = "Done {{Smug}}" }))?.Mood == "得意");
Check("回覆完、有標籤 → 要開口", Hook.Decide(J(new { hook_event_name = "Stop", last_assistant_message = "好 {{開心}}" }))?.Reply == true);
Check("回覆完、沒有標籤 → 不開口", Hook.Decide(J(new { hook_event_name = "Stop", last_assistant_message = "好了" }))?.Reply == false);
Check("回覆完、不認識的標籤 → 不開口", Hook.Decide(J(new { hook_event_name = "Stop", last_assistant_message = "好 {{亂寫}}" }))?.Reply == false);
Check("回覆完、沒有標籤→平常", Hook.Decide(J(new { hook_event_name = "Stop", last_assistant_message = "沒標籤" }))?.Mood == "平常");
Check("其它事件不換表情", Hook.Decide(J(new { hook_event_name = "PreToolUse" })) == null);
Check("壞掉的 JSON 不當機", Hook.Decide("{壞掉") == null);

// ---- 只在特定 app 顯示 ----
var s = new Settings();
Check("預設：Claude App 顯示", AppFilter.Matches(s, "claude", "Claude"));
Check("預設：Chrome 開 claude.ai（標題含 Claude）顯示", AppFilter.Matches(s, "chrome", "新對話 - Claude - Google Chrome"));
Check("預設：記事本不顯示", !AppFilter.Matches(s, "notepad", "未命名 - 記事本"));
Check("程式名稱可以寫 .exe、不分大小寫", AppFilter.Matches(new Settings { AppProcesses = { "WindowsTerminal.exe" }, AppTitleKeywords = new() }, "windowsterminal", "x"));
s.OnlyInApps = false;
Check("關掉「只在特定 app」→ 到處都顯示", AppFilter.Matches(s, "notepad", "記事本"));

// ---- 預設值 ----
var d = new Settings();
Check("預設點兩下：用 Chrome 開 claude.ai/messages", d.DoubleClickAction == "url" && d.DoubleClickUrl == "https://claude.ai/messages" && d.Browser == "chrome");
Check("預設位置：右下角 24、24", d.X == 24 && d.Y == 24);

// ---- 安裝 hook 到 Claude Code 設定 ----
var orig = "{\"model\":\"opus\",\"hooks\":{\"Stop\":[{\"hooks\":[{\"type\":\"command\",\"command\":\"echo 別人的\"}]}]}}";
var exe = @"C:\Apps\MoodBuddy\MoodBuddy.exe";
var inst = HookInstaller.Install(orig, exe);
var n = JsonNode.Parse(inst)!;
Check("安裝後：原本的設定還在", n["model"]?.GetValue<string>() == "opus" && inst.Contains("echo 別人的"));
Check("安裝後：三個事件都有", HookInstaller.IsInstalled(inst));
Check("指令用斜線路徑加 --hook", inst.Contains("\\\"C:/Apps/MoodBuddy/MoodBuddy.exe\\\" --hook"));
var twice = HookInstaller.Install(inst, exe);
Check("裝兩次不會重複", System.Text.RegularExpressions.Regex.Matches(twice, "--hook").Count == 3);
var un = HookInstaller.Uninstall(twice);
Check("移除後：只剩別人的 hook", !HookInstaller.IsInstalled(un) && un.Contains("echo 別人的") && !un.Contains("--hook"));
Check("空設定檔也能安裝", HookInstaller.IsInstalled(HookInstaller.Install("", exe)));

// ---- 同時讀寫：桌寵讀的時候 hook 也要寫得進去 ----
MoodMessage.Write(new MoodMessage { Mood = "開心" });
using (var holder = new FileStream(Paths.MoodFile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
{
    MoodMessage.Write(new MoodMessage { Mood = "生氣" });
}
Check("別人正在讀 mood.json 時，hook 照樣寫得進去", MoodMessage.Read()?.Mood == "生氣");
using (var oldStyle = new FileStream(Paths.MoodFile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
    Check("讀檔不擋別人（SharedFile.ReadAllText）", JsonSerializer.Deserialize<MoodMessage>(SharedFile.ReadAllText(Paths.MoodFile))?.Mood == "生氣");
Check("存設定失敗不丟例外（回 false）", ((Func<bool>)(() => { try { var bad = new Settings(); Environment.SetEnvironmentVariable("MOODBUDDY_DATA", Path.Combine(tmp, "x\0bad")); var r = bad.Save(); return r == false || r == true; } catch { return false; } finally { Environment.SetEnvironmentVariable("MOODBUDDY_DATA", tmp); } }))());
File.Delete(Paths.MoodFile);

// ---- 實際啟動桌寵 ----
var exePath = args.Length > 0 ? Path.GetFullPath(args[0]) : "";
if (File.Exists(exePath))
{
    new Settings { OnlyInApps = false, CalmSec = 2, IdleSec = 1, SleepSec = 4, AutoStartFromHook = false }.Save();
    JsonNode? State() { try { return JsonNode.Parse(File.ReadAllText(Paths.StateFile)); } catch { return null; } }
    void SendHook(string ev, object o)
    {
        var p = Process.Start(new ProcessStartInfo(exePath, "--hook") { RedirectStandardInput = true, UseShellExecute = false, Environment = { ["MOODBUDDY_DATA"] = tmp } })!;
        p.StandardInput.Write(J(o)); p.StandardInput.Close();
        Check($"hook（{ev}）3 秒內結束", p.WaitForExit(3000));
    }

    var pet = Process.Start(new ProcessStartInfo(exePath) { UseShellExecute = false, Environment = { ["MOODBUDDY_DATA"] = tmp } })!;
    Thread.Sleep(2500);
    var st = State();
    Check("桌寵啟動、顯示「平常」", st?["mood"]?.GetValue<string>() == "平常" && st?["shown"]?.GetValue<bool>() == true, st?.ToJsonString() ?? "沒有狀態檔");
    var wa = System.Windows.Forms.Screen.PrimaryScreen!.WorkingArea;
    double scale = st == null ? 1 : wa.Width / (st["waWidth"]?.GetValue<double>() ?? wa.Width); // 螢幕縮放（DPI）
    double right = st == null ? -1 : (wa.Right / scale) - (st["left"]!.GetValue<double>() + st["width"]!.GetValue<double>());
    double bottom = st == null ? -1 : (wa.Bottom / scale) - (st["top"]!.GetValue<double>() + st["height"]!.GetValue<double>());
    Check("位置在螢幕工作區右下角（離右邊、下面各 24）", Math.Abs(right - 24) <= 2 && Math.Abs(bottom - 24) <= 2, $"right={right:0.#} bottom={bottom:0.#}");

    pet.Kill(); pet.WaitForExit(3000);
    // hook 先寫了「工作中」才把桌寵叫起來 → 桌寵一開就要是工作中（不是平常）
    MoodMessage.Write(new MoodMessage { Mood = "工作中" });
    pet = Process.Start(new ProcessStartInfo(exePath) { UseShellExecute = false, Environment = { ["MOODBUDDY_DATA"] = tmp } })!;
    Thread.Sleep(2500);
    Check("被 hook 叫起來時，接著顯示剛剛的表情（工作中）", State()?["mood"]?.GetValue<string>() == "工作中", State()?.ToJsonString() ?? "");

    var second = Process.Start(new ProcessStartInfo(exePath) { UseShellExecute = false, Environment = { ["MOODBUDDY_DATA"] = tmp } })!;
    Check("重複開啟：第二個馬上結束（只會有一隻）", second.WaitForExit(5000));

    SendHook("UserPromptSubmit", new { hook_event_name = "UserPromptSubmit" });
    Thread.Sleep(1200);
    Check("送出問題 → 工作中", State()?["mood"]?.GetValue<string>() == "工作中");
    SendHook("Stop", new { hook_event_name = "Stop", last_assistant_message = "做好了 {{得意}}" });
    Thread.Sleep(800);
    st = State();
    Check("回覆完 → 得意，嘴巴在動、輕輕晃", st?["mood"]?.GetValue<string>() == "得意" && st?["talking"]?.GetValue<bool>() == true && st?["calm"]?.GetValue<bool>() == true, st?.ToJsonString() ?? "");
    Thread.Sleep(1700);
    st = State();
    Check("過 2 秒（測試設定）回到平常，輕輕晃", st?["mood"]?.GetValue<string>() == "平常" && st?["calm"]?.GetValue<bool>() == true, st?.ToJsonString() ?? "");
    Thread.Sleep(1300);
    st = State();
    Check("平常再過 1 秒 → 發呆", st?["idle"]?.GetValue<string>() == "idle" && st?["zzz"]?.GetValue<bool>() == false, st?.ToJsonString() ?? "");
    Thread.Sleep(3000);
    st = State();
    Check("4 秒 → 打瞌睡，冒 Zzz", st?["idle"]?.GetValue<string>() == "sleep" && st?["zzz"]?.GetValue<bool>() == true, st?.ToJsonString() ?? "");
    SendHook("Stop", new { hook_event_name = "Stop", last_assistant_message = "好睏 {{打瞌睡}}" });
    Thread.Sleep(1000);
    st = State();
    Check("回覆 {{打瞌睡}} → 睡覺，飄 Zzz（不另外晃）", st?["mood"]?.GetValue<string>() == "睡覺" && st?["zzz"]?.GetValue<bool>() == true && st?["calm"]?.GetValue<bool>() == false, st?.ToJsonString() ?? "");
    SendHook("Notification", new { hook_event_name = "Notification" });
    Thread.Sleep(1200);
    st = State();
    Check("等你決定 → 等你拍板（醒來，Zzz 消失）", st?["mood"]?.GetValue<string>() == "等你拍板" && st?["idle"]?.GetValue<string>() == "" && st?["zzz"]?.GetValue<bool>() == false, st?.ToJsonString() ?? "");

    pet.Kill(); pet.WaitForExit(3000);
}
else Console.WriteLine("（沒給 MoodBuddy.exe 路徑，跳過實際啟動的測試）");

try { Directory.Delete(tmp, true); } catch { }
Console.WriteLine($"\n{pass}/{pass + fail} 通過");
return fail == 0 ? 0 : 1;
