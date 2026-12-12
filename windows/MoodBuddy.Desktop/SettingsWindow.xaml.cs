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
            "可用的有：平常、傲嬌哼、得意、生氣、害羞、驚訝、擔心提醒、開心、無奈、工作中、送達收件、等你拍板、出包了。";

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
            PosNote.Text = (s.PositionSaved ? "已儲存。" : "還沒拖過，用預設值。") + "基準點是螢幕右下角：X＝離右邊多遠，Y＝離下面（工作列上緣）多遠。拖動桌寵放開就會存，這裡的數字跟著變。";
            CalmSec.Text = s.CalmSec.ToString();
            Talk.IsChecked = s.Talk;
            ActUrl.IsChecked = s.DoubleClickAction == "url";
            ActRun.IsChecked = s.DoubleClickAction == "run";
            ActNone.IsChecked = s.DoubleClickAction == "none";
            Url.Text = s.DoubleClickUrl;
            Browser.Text = s.Browser;
            RunPath.Text = s.DoubleClickRun;
            OnlyInApps.IsChecked = s.OnlyInApps;
            Procs.Text = string.Join(Environment.NewLine, s.AppProcesses);
            Titles.Text = string.Join(Environment.NewLine, s.AppTitleKeywords);
            AutoStart.IsChecked = s.AutoStartFromHook;
            loading = false;
        }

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
            if (sender == PosX || sender == PosY) s.PositionSaved = true;
            if (int.TryParse(CalmSec.Text, out var c)) s.CalmSec = Math.Clamp(c, 0, 3600);
            s.Talk = Talk.IsChecked == true;
            s.DoubleClickAction = ActRun.IsChecked == true ? "run" : ActNone.IsChecked == true ? "none" : "url";
            s.DoubleClickUrl = Url.Text.Trim();
            s.Browser = Browser.Text.Trim();
            s.DoubleClickRun = RunPath.Text.Trim();
            s.OnlyInApps = OnlyInApps.IsChecked == true;
            s.AppProcesses = Lines(Procs.Text);
            s.AppTitleKeywords = Lines(Titles.Text);
            s.AutoStartFromHook = AutoStart.IsChecked == true;
            s.Save();
            pet.ApplySettings(s);
        }

        static System.Collections.Generic.List<string> Lines(string t) =>
            t.Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0).ToList();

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
