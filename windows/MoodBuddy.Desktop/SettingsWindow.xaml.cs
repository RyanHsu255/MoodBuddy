using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Windows;
using System.Windows.Threading;

namespace MoodBuddy
{
    public partial class SettingsWindow : Window
    {
        public const string PromptText =
            "每則回覆的最後一行加上一個表情標籤，表示你現在的心情，例如 {{開心}}。" +
            "可用的有：平常、傲嬌哼、得意、生氣、害羞、驚訝、擔心提醒、開心、無奈、工作中、送達收件、等你拍板、出包了、發呆、打瞌睡。\n" +
            "End every reply with one mood tag on its own line, e.g. {{happy}}. " +
            "Available: normal, tsundere, smug, angry, shy, surprised, worried, happy, helpless, working, delivered, your call, oops, daydream, sleepy.\n" +
            "毎回の返信の最後の行に、今の気持ちを表す表情タグを1つ付けてください。例：{{うれしい}}\n" +
            "使えるタグ：ふつう、ツンデレ、ドヤ顔、怒り、照れ、びっくり、心配、うれしい、やれやれ、作業中、完了、判断待ち、やらかし、ぼーっと、うとうと";

        readonly PetWindow pet;
        bool loading;
        readonly DispatcherTimer fgInfo = new() { Interval = TimeSpan.FromSeconds(1) };

        public SettingsWindow(PetWindow pet)
        {
            this.pet = pet;
            InitializeComponent();
            Fill(pet.CurrentSettings);
            RefreshHookStatus();
            fgInfo.Tick += (_, _) =>
            {
                var (p, t) = pet.LastForeground;
                LastFg.Text = p.Length == 0 ? "" : $"剛才的前景視窗：程式名稱「{p}」，標題「{(t.Length > 50 ? t[..50] + "…" : t)}」";
            };
            fgInfo.Start();
            Closed += (_, _) => fgInfo.Stop();
        }

        void Fill(Settings s)
        {
            loading = true;
            SizeSlider.Value = s.Size;
            SizeOut.Text = s.Size + " px";
            PosX.Text = s.X.ToString();
            PosY.Text = s.Y.ToString();
            ShowPosNote(s);
            CalmSec.Text = s.CalmSec.ToString();
            IdleSec.Text = s.IdleSec.ToString();
            SleepSec.Text = s.SleepSec.ToString();
            Talk.IsChecked = s.Talk;
            ActUrl.IsChecked = s.DoubleClickAction == "url";
            ActRun.IsChecked = s.DoubleClickAction == "run";
            ActNone.IsChecked = s.DoubleClickAction == "none";
            Url.Text = s.DoubleClickUrl;
            Browser.Text = s.Browser;
            RunPath.Text = s.DoubleClickRun;
            OnlyInApps.IsChecked = s.OnlyInApps;
            ShowAlways.IsChecked = !s.OnlyInApps;
            UpdateAppRulesEnabled();
            Procs.Text = string.Join(Environment.NewLine, s.AppProcesses);
            Titles.Text = string.Join(Environment.NewLine, s.AppTitleKeywords);
            AutoStart.IsChecked = s.AutoStartFromHook;
            loading = false;
        }

        void ShowPosNote(Settings s) =>
            PosNote.Text = (s.PositionSaved ? "已儲存。" : "還沒拖過，用預設值。") + "基準點是桌寵所在螢幕的右下角：X＝離右邊多遠，Y＝離下面（工作列上緣）多遠。拖動桌寵放開就會存，這裡的數字跟著變。";

        /// <summary>拖動桌寵後，位置欄跟著更新。</summary>
        public void RefreshPosition(Settings s)
        {
            loading = true;
            PosX.Text = s.X.ToString();
            PosY.Text = s.Y.ToString();
            loading = false;
            Fill(s);
        }

        // 任何欄位改了 → 馬上存、馬上套用
        void OnChanged(object sender, RoutedEventArgs e)
        {
            if (loading || !IsInitialized || pet == null) return;
            var s = pet.CurrentSettings.Clone();
            s.Size = Math.Round(SizeSlider.Value);
            SizeOut.Text = s.Size + " px";
            if (double.TryParse(PosX.Text, out var x)) s.X = x;
            if (double.TryParse(PosY.Text, out var y)) s.Y = y;
            var old = pet.CurrentSettings;
            if (s.X != old.X || s.Y != old.Y) s.PositionSaved = true; // 數字真的改了才算存過
            if (int.TryParse(CalmSec.Text, out var c)) s.CalmSec = Math.Clamp(c, 0, 3600);
            if (double.TryParse(IdleSec.Text, out var idl)) s.IdleSec = Math.Clamp(idl, 0, 3600);
            if (double.TryParse(SleepSec.Text, out var slp)) s.SleepSec = Math.Clamp(slp, 0, 7200);
            s.Talk = Talk.IsChecked == true;
            s.DoubleClickAction = ActRun.IsChecked == true ? "run" : ActNone.IsChecked == true ? "none" : "url";
            s.DoubleClickUrl = Url.Text.Trim();
            s.Browser = Browser.Text.Trim();
            s.DoubleClickRun = RunPath.Text.Trim();
            s.OnlyInApps = OnlyInApps.IsChecked == true;
            UpdateAppRulesEnabled();
            s.AppProcesses = Lines(Procs.Text);
            s.AppTitleKeywords = Lines(Titles.Text);
            s.AutoStartFromHook = AutoStart.IsChecked == true;
            if (!s.Save()) HookStatus.Text = "⚠ 設定沒存成功（檔案被占用？），再改一次試試。";
            ShowPosNote(s);
            pet.ApplySettings(s);
        }

        static System.Collections.Generic.List<string> Lines(string t) =>
            t.Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0).ToList();

        void UpdateAppRulesEnabled()
        {
            var on = OnlyInApps.IsChecked == true;
            AppRules.IsEnabled = on; OpenApps.IsEnabled = on; AddAppBtn.IsEnabled = on;
        }

        // 「從開著的視窗選」：列出現在有視窗的程式
        public record OpenApp(string Process, string Title) { public string Label => $"{Process}　—　{(Title.Length > 40 ? Title[..40] + "…" : Title)}"; }

        delegate bool EnumProc(IntPtr h, IntPtr l);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);

        void OnAppsDropDown(object? sender, EventArgs e)
        {
            var me = (uint)Environment.ProcessId;
            var list = new System.Collections.Generic.List<OpenApp>();
            var names = new System.Collections.Generic.Dictionary<uint, string>();
            EnumWindows((h, _) =>
            {
                if (!IsWindowVisible(h)) return true;
                var sb = new StringBuilder(256);
                GetWindowText(h, sb, sb.Capacity);
                if (sb.Length == 0) return true;
                GetWindowThreadProcessId(h, out var pid);
                if (pid == me) return true;
                if (!names.TryGetValue(pid, out var name))
                {
                    try { using var p = System.Diagnostics.Process.GetProcessById((int)pid); name = p.ProcessName; } catch { name = ""; }
                    names[pid] = name;
                }
                if (name.Length > 0) list.Add(new OpenApp(name, sb.ToString()));
                return true;
            }, IntPtr.Zero);
            OpenApps.ItemsSource = list.GroupBy(a => a.Process, StringComparer.OrdinalIgnoreCase).Select(g => g.First())
                                       .OrderBy(a => a.Process, StringComparer.OrdinalIgnoreCase).ToList();
        }

        void OnAddApp(object sender, RoutedEventArgs e)
        {
            if (OpenApps.SelectedItem is not OpenApp a) return;
            var procs = Lines(Procs.Text);
            if (!procs.Contains(a.Process, StringComparer.OrdinalIgnoreCase))
                Procs.Text = string.Join(Environment.NewLine, procs.Append(a.Process)); // TextChanged 會自動存
        }

        void OnResetPos(object sender, RoutedEventArgs e) => pet.ResetPosition();

        void OnBrowseRun(object sender, RoutedEventArgs e)
        {
            var dlg = new Microsoft.Win32.OpenFileDialog { Filter = "程式或檔案|*.exe;*.bat;*.cmd;*.lnk;*.url|所有檔案|*.*" };
            if (dlg.ShowDialog(this) == true) { RunPath.Text = dlg.FileName; ActRun.IsChecked = true; }
        }

        // ---------- Claude Code hook ----------

        string ClaudeSettings => HookInstaller.DefaultSettingsPath;
        string ExePath => Environment.ProcessPath ?? "";

        void RefreshHookStatus()
        {
            var json = File.Exists(ClaudeSettings) ? File.ReadAllText(ClaudeSettings) : "";
            bool ok;
            try { ok = HookInstaller.IsInstalled(json); } catch { HookStatus.Text = "讀不懂 " + ClaudeSettings + "（JSON 格式有誤？）"; return; }
            HookStatus.Text = ok
                ? "✔ 已安裝。Claude Code 回覆完，桌寵會換成回覆裡的 {{表情}}。"
                : "尚未安裝。按「安裝到 Claude Code」後，新開的 Claude Code 對話就會連動（已開著的對話要重開）。";
            UninstallBtn.IsEnabled = ok;
        }

        void OnInstallHook(object sender, RoutedEventArgs e)
        {
            if (MessageBox.Show(this, $"要在 {ClaudeSettings} 加入表情小助手的 hook 嗎？\n\n會先備份原檔，其它設定不動。", "安裝到 Claude Code", MessageBoxButton.OKCancel) != MessageBoxResult.OK) return;
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(ClaudeSettings)!);
                var json = File.Exists(ClaudeSettings) ? File.ReadAllText(ClaudeSettings) : "";
                if (json.Length > 0) File.Copy(ClaudeSettings, ClaudeSettings + ".moodbuddy-backup", true);
                File.WriteAllText(ClaudeSettings, HookInstaller.Install(json, ExePath), new UTF8Encoding(false));
            }
            catch (Exception ex) { MessageBox.Show(this, "安裝失敗：" + ex.Message, "表情小助手"); }
            RefreshHookStatus();
        }

        void OnUninstallHook(object sender, RoutedEventArgs e)
        {
            try
            {
                if (!File.Exists(ClaudeSettings)) return;
                var json = File.ReadAllText(ClaudeSettings);
                File.Copy(ClaudeSettings, ClaudeSettings + ".moodbuddy-backup", true);
                File.WriteAllText(ClaudeSettings, HookInstaller.Uninstall(json), new UTF8Encoding(false));
            }
            catch (Exception ex) { MessageBox.Show(this, "移除失敗：" + ex.Message, "表情小助手"); }
            RefreshHookStatus();
        }

        void OnCopyPrompt(object sender, RoutedEventArgs e)
        {
            try { Clipboard.SetText(PromptText); HookStatus.Text = "已複製提示詞，貼到 CLAUDE.md 或 Claude 的個人偏好。"; }
            catch { }
        }

        void OnClose(object sender, RoutedEventArgs e) => Close();
    }
}
