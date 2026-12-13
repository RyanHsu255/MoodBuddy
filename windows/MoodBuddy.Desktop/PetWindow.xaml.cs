using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using Forms = System.Windows.Forms;

namespace MoodBuddy
{
    public partial class PetWindow : Window
    {
        Settings settings = Settings.Load();
        string mood = Moods.Fallback;
        bool shown;              // 目前是否顯示（動畫目標）
        bool hiddenByUser;       // 右鍵「先隱藏」：下一個表情再出來
        bool appMatches = true;  // 前景 app 符不符合規則
        bool forcedShow;         // 系統匣「顯示」：不管 app 規則，直到按「先隱藏」
        long lastMoodTime;
        bool talkOpen;
        DateTime talkUntil;

        readonly DispatcherTimer fgTimer = new() { Interval = TimeSpan.FromMilliseconds(400) };
        readonly DispatcherTimer moodPoll = new() { Interval = TimeSpan.FromSeconds(1) };
        readonly DispatcherTimer talkTimer = new() { Interval = TimeSpan.FromMilliseconds(170) };
        readonly DispatcherTimer calmTimer = new();
        readonly DispatcherTimer idleTimer = new();
        readonly DispatcherTimer sleepTimer = new();
        string idleState = ""; // ""、"idle"（發呆）、"sleep"（打瞌睡）
        readonly DispatcherTimer idleMouthTimer = new() { Interval = TimeSpan.FromSeconds(2) };
        int idleMouthTick;
        FileSystemWatcher? watcher;
        Forms.NotifyIcon? tray;
        SettingsWindow? settingsWin;
        readonly Dictionary<string, BitmapImage?> cache = new();

        public PetWindow()
        {
            InitializeComponent();
            SourceInitialized += (_, _) => MakeToolWindow();
            SizeChanged += (_, _) => PlaceWindow();
            Root.MouseLeftButtonDown += OnLeftDown;
            Root.ContextMenuOpening += (_, _) => MenuMood.Header = "目前表情：" + mood;

            fgTimer.Tick += (_, _) => CheckForeground();
            moodPoll.Tick += (_, _) => CheckMoodFile();
            talkTimer.Tick += (_, _) => TalkTick();
            calmTimer.Tick += (_, _) => { calmTimer.Stop(); SetMood(Moods.Fallback, false); };
            idleTimer.Tick += (_, _) => { idleTimer.Stop(); EnterIdle("idle"); };
            sleepTimer.Tick += (_, _) => { sleepTimer.Stop(); EnterIdle("sleep"); };
            // 發呆時嘴巴偶爾慢慢張開（有 發呆_open.png 才會）：閉 4 秒、張 2 秒
            idleMouthTimer.Tick += (_, _) =>
            {
                if (idleState != "idle") { idleMouthTimer.Stop(); return; }
                idleMouthTick = (idleMouthTick + 1) % 3;
                ShowImage(Moods.Idle, idleMouthTick == 2 && LoadImage(Moods.Idle + "_open") != null);
            };

            // 開啟時接著上次的表情（太舊的就用平常）
            var last = MoodMessage.Read();
            if (last != null)
            {
                lastMoodTime = last.Time;
                var age = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - last.Time;
                SetMood(age >= 0 && age < 60_000 ? last.Mood : Moods.Fallback, false); // 1 分鐘內的才接著用
            }
            else SetMood(Moods.Fallback, false);

            Loaded += (_, _) =>
            {
                StartWatching();
                SetupTray();
                fgTimer.Start();
                moodPoll.Start();
                CheckForeground();
            };
            Closed += (_, _) => { tray?.Dispose(); watcher?.Dispose(); };
        }

        // ---------- 視窗外觀 ----------

        const int GWL_EXSTYLE = -20, WS_EX_TOOLWINDOW = 0x80, WS_EX_NOACTIVATE = 0x08000000;
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
        [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h, int i, int v);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);

        // 不出現在 Alt+Tab、點它也不會搶走焦點
        void MakeToolWindow()
        {
            var h = new WindowInteropHelper(this).Handle;
            SetWindowLong(h, GWL_EXSTYLE, GetWindowLong(h, GWL_EXSTYLE) | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE);
        }

        // 基準點：螢幕工作區（不含工作列）右下角；X＝離右邊、Y＝離下面
        /// <summary>某台螢幕的工作區（不含工作列），換算成 WPF 的座標單位。</summary>
        Rect WorkAreaOf(Forms.Screen scr)
        {
            var m = PresentationSource.FromVisual(this)?.CompositionTarget?.TransformFromDevice ?? System.Windows.Media.Matrix.Identity;
            var r = scr.WorkingArea;
            return new Rect(m.Transform(new Point(r.Left, r.Top)), m.Transform(new Point(r.Right, r.Bottom)));
        }

        // 記住的那台螢幕；拔掉了就用主螢幕
        Forms.Screen SavedScreen() =>
            Array.Find(Forms.Screen.AllScreens, s => s.DeviceName == settings.Monitor) ?? Forms.Screen.PrimaryScreen!;

        void PlaceWindow()
        {
            var wa = WorkAreaOf(SavedScreen());
            double w = ActualWidth > 0 ? ActualWidth : settings.Size, h = ActualHeight > 0 ? ActualHeight : settings.Size;
            var x = Math.Clamp(settings.X, -w + 40, wa.Width - 40);
            var y = Math.Clamp(settings.Y, -h + 40, wa.Height - 40);
            Left = wa.Right - x - w;
            Top = wa.Bottom - y - h;
            WriteState();
        }

        public void ApplySettings(Settings s)
        {
            settings = s;
            cache.Clear();
            ShowImage(mood, talkOpen);
            PlaceWindow();
            if (!settings.Talk) StopTalking();
            CheckForeground();
        }

        public Settings CurrentSettings => settings;
        /// <summary>最近一個不是自己的前景視窗（設定頁顯示，方便加規則）。</summary>
        public (string Process, string Title) LastForeground { get; private set; } = ("", "");

        // ---------- 表情 ----------

        string ImagesDir => Path.Combine(AppContext.BaseDirectory, "images");

        BitmapImage? LoadImage(string name)
        {
            var key = name + "@" + settings.Size;
            if (cache.TryGetValue(key, out var bmp)) return bmp;
            // 先找中文檔名（開心.png），沒有再找英文（happy.png；空白改底線）
            var f = Path.Combine(ImagesDir, name + ".png");
            if (!File.Exists(f))
            {
                var open = name.EndsWith("_open");
                var mood = open ? name[..^5] : name;
                if (Moods.English.TryGetValue(mood, out var ens) && ens.Length > 0)
                    f = Path.Combine(ImagesDir, ens[0].Replace(' ', '_') + (open ? "_open" : "") + ".png");
            }
            bmp = null;
            if (File.Exists(f))
            {
                try
                {
                    bmp = new BitmapImage();
                    bmp.BeginInit();
                    bmp.CacheOption = BitmapCacheOption.OnLoad;
                    bmp.DecodePixelWidth = (int)Math.Max(64, settings.Size * 2); // 高解析螢幕也清楚
                    bmp.UriSource = new Uri(f);
                    bmp.EndInit();
                    bmp.Freeze();
                }
                catch { bmp = null; }
            }
            cache[key] = bmp;
            return bmp;
        }

        void ShowImage(string name, bool open)
        {
            var img = (open ? LoadImage(name + "_open") : null) ?? LoadImage(name) ?? LoadImage(Moods.Fallback);
            if (img != null)
            {
                Img.Source = img;
                Img.Width = settings.Size;
                Img.Visibility = Visibility.Visible;
                Placeholder.Visibility = Visibility.Collapsed;
            }
            else
            {
                Img.Visibility = Visibility.Collapsed;
                Placeholder.Visibility = Visibility.Visible;
                Placeholder.Width = settings.Size;
                PlaceholderText.Text = "{{" + name + "}}";
            }
        }

        void SetMood(string name, bool reply)
        {
            mood = Moods.Normalize(name);
            StopTalking();
            ShowImage(mood, false);
            StopIdleAnimation();
            // 剛回覆完：說話動畫一下，之後過一陣子回到平常
            if (reply && settings.Talk && LoadImage(mood + "_open") != null)
            {
                talkUntil = DateTime.Now.AddMilliseconds(1800);
                talkTimer.Start();
            }
            calmTimer.Stop();
            if (mood != Moods.Fallback && mood != Moods.Working && settings.CalmSec > 0)
            {
                calmTimer.Interval = TimeSpan.FromSeconds(settings.CalmSec);
                calmTimer.Start();
            }
            ScheduleIdle(); // 會先把閒置狀態叫醒
            if (mood == Moods.Sleep) StartSleepAnimation(); // {{打瞌睡}} 標籤：點頭＋Zzz
            UpdateCalm();
            WriteState();
        }

        // 隨時很輕微的晃動（看起來是活的）；打瞌睡改成點頭，發呆有自己的呼吸動畫
        void UpdateCalm()
        {
            if (mood != Moods.Sleep && idleState.Length == 0)
            {
                IdleRotate.BeginAnimation(System.Windows.Media.RotateTransform.AngleProperty,
                    new DoubleAnimation(-0.8, 0.8, TimeSpan.FromSeconds(3)) { AutoReverse = true, RepeatBehavior = RepeatBehavior.Forever, EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut } });
                IdleShift.BeginAnimation(System.Windows.Media.TranslateTransform.YProperty,
                    new DoubleAnimation(0, -1.5, TimeSpan.FromSeconds(1.9)) { AutoReverse = true, RepeatBehavior = RepeatBehavior.Forever, EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut } });
            }
            else if (idleState.Length == 0 && mood != Moods.Sleep)
            {
                IdleRotate.BeginAnimation(System.Windows.Media.RotateTransform.AngleProperty, null);
                IdleShift.BeginAnimation(System.Windows.Media.TranslateTransform.YProperty, null);
            }
        }

        // ---------- 發呆／打瞌睡 ----------
        // 平常表情、沒有新動靜：IdleSec 秒後發呆，SleepSec 秒後打瞌睡。
        // 有 發呆.png／睡覺.png 就換圖，沒有就用平常的圖加動畫。有新表情就醒來。
        void ScheduleIdle()
        {
            idleTimer.Stop(); sleepTimer.Stop();
            WakeUp();
            if (mood != Moods.Fallback) return;
            if (settings.IdleSec > 0) { idleTimer.Interval = TimeSpan.FromSeconds(settings.IdleSec); idleTimer.Start(); }
            if (settings.SleepSec > 0) { sleepTimer.Interval = TimeSpan.FromSeconds(settings.SleepSec); sleepTimer.Start(); }
        }

        void EnterIdle(string state)
        {
            if (mood != Moods.Fallback) return;
            StopIdleAnimation();
            idleState = state;
            ShowImage(state == "sleep" ? Moods.Sleep : Moods.Idle, false); // 沒圖會用平常
            idleMouthTick = 0;
            if (state == "idle") idleMouthTimer.Start(); else idleMouthTimer.Stop();
            var forever = RepeatBehavior.Forever;
            if (state == "idle")
            {
                // 微微呼吸、輕輕晃
                var breathe = new DoubleAnimation(1, 1.02, TimeSpan.FromSeconds(2.25)) { AutoReverse = true, RepeatBehavior = forever, EasingFunction = new SineEase() };
                IdleScale.BeginAnimation(System.Windows.Media.ScaleTransform.ScaleXProperty, breathe);
                IdleScale.BeginAnimation(System.Windows.Media.ScaleTransform.ScaleYProperty, breathe);
                IdleRotate.BeginAnimation(System.Windows.Media.RotateTransform.AngleProperty,
                    new DoubleAnimation(-1.2, 1.2, TimeSpan.FromSeconds(2.25)) { AutoReverse = true, RepeatBehavior = forever, EasingFunction = new SineEase() });
            }
            else StartSleepAnimation();
            WriteState();
        }

        // 睡覺（閒置打瞌睡或 {{打瞌睡}} 標籤）：頭慢慢點、Zzz 往右上飄
        void StartSleepAnimation()
        {
            var forever = RepeatBehavior.Forever;
            // 頭慢慢點一下
            var nod = new DoubleAnimationUsingKeyFrames { Duration = TimeSpan.FromSeconds(3.2), RepeatBehavior = forever };
            nod.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromPercent(0)));
            nod.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromPercent(0.6)));
            nod.KeyFrames.Add(new EasingDoubleKeyFrame(2.5, KeyTime.FromPercent(0.75)) { EasingFunction = new SineEase() });
            nod.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromPercent(1)) { EasingFunction = new SineEase() });
            IdleRotate.BeginAnimation(System.Windows.Media.RotateTransform.AngleProperty, nod);
            // Zzz 往右上飄
            ZzzLayer.Visibility = Visibility.Visible;
            double w = settings.Size;
            int i = 0;
            foreach (var z in new[] { Z1, Z2, Z3 })
            {
                System.Windows.Controls.Canvas.SetLeft(z, w * 0.62);
                System.Windows.Controls.Canvas.SetTop(z, w * 0.12);
                var begin = TimeSpan.FromSeconds(0.9 * i++);
                z.BeginAnimation(OpacityProperty, new DoubleAnimationUsingKeyFrames
                {
                    Duration = TimeSpan.FromSeconds(2.7), RepeatBehavior = forever, BeginTime = begin,
                    KeyFrames = { new LinearDoubleKeyFrame(0, KeyTime.FromPercent(0)), new LinearDoubleKeyFrame(1, KeyTime.FromPercent(0.2)), new LinearDoubleKeyFrame(0, KeyTime.FromPercent(1)) }
                });
                var tt = (System.Windows.Media.TranslateTransform)z.RenderTransform;
                tt.BeginAnimation(System.Windows.Media.TranslateTransform.XProperty, new DoubleAnimation(0, 18, TimeSpan.FromSeconds(2.7)) { RepeatBehavior = forever, BeginTime = begin });
                tt.BeginAnimation(System.Windows.Media.TranslateTransform.YProperty, new DoubleAnimation(0, -40, TimeSpan.FromSeconds(2.7)) { RepeatBehavior = forever, BeginTime = begin });
            }
        }

        void StopIdleAnimation()
        {
            idleMouthTimer.Stop();
            IdleScale.BeginAnimation(System.Windows.Media.ScaleTransform.ScaleXProperty, null);
            IdleScale.BeginAnimation(System.Windows.Media.ScaleTransform.ScaleYProperty, null);
            IdleRotate.BeginAnimation(System.Windows.Media.RotateTransform.AngleProperty, null);
            IdleShift.BeginAnimation(System.Windows.Media.TranslateTransform.YProperty, null);
            foreach (var z in new[] { Z1, Z2, Z3 })
            {
                z.BeginAnimation(OpacityProperty, null);
                var tt = (System.Windows.Media.TranslateTransform)z.RenderTransform;
                tt.BeginAnimation(System.Windows.Media.TranslateTransform.XProperty, null);
                tt.BeginAnimation(System.Windows.Media.TranslateTransform.YProperty, null);
            }
            ZzzLayer.Visibility = Visibility.Collapsed;
        }

        void WakeUp()
        {
            if (idleState.Length == 0) return;
            idleState = "";
            StopIdleAnimation();
            ShowImage(mood, false);
            UpdateCalm();
        }

        void TalkTick()
        {
            if (DateTime.Now >= talkUntil) { StopTalking(); return; }
            talkOpen = !talkOpen;
            ShowImage(mood, talkOpen);
        }

        void StopTalking()
        {
            talkTimer.Stop();
            if (talkOpen) { talkOpen = false; ShowImage(mood, false); }
        }

        // ---------- 收 hook 傳來的表情 ----------

        void StartWatching()
        {
            try
            {
                watcher = new FileSystemWatcher(Paths.DataDir, "mood.json") { NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.FileName };
                FileSystemEventHandler h = (_, _) => Dispatcher.BeginInvoke(CheckMoodFile);
                watcher.Changed += h; watcher.Created += h;
                watcher.Renamed += (_, _) => Dispatcher.BeginInvoke(CheckMoodFile);
                watcher.EnableRaisingEvents = true;
            }
            catch { /* 沒有 watcher 也有每秒輪詢 */ }
        }

        void CheckMoodFile()
        {
            var m = MoodMessage.Read();
            if (m == null || m.Time <= lastMoodTime) return;
            lastMoodTime = m.Time;
            hiddenByUser = false;
            SetMood(m.Mood, m.Reply);
            UpdateVisibility();
        }

        // ---------- 只在特定 app 顯示 ----------

        void CheckForeground()
        {
            var h = GetForegroundWindow();
            if (h == IntPtr.Zero) { if (!settings.OnlyInApps) { appMatches = true; UpdateVisibility(); } return; }
            GetWindowThreadProcessId(h, out var pid);
            if (pid == Environment.ProcessId) { if (!settings.OnlyInApps) { appMatches = true; UpdateVisibility(); } return; } // 點到桌寵自己或設定視窗：維持原狀
            string name = "";
            try { using var p = Process.GetProcessById((int)pid); name = p.ProcessName; } catch { }
            var sb = new StringBuilder(512);
            GetWindowText(h, sb, sb.Capacity);
            LastForeground = (name, sb.ToString());
            appMatches = !settings.OnlyInApps || AppFilter.Matches(settings, name, sb.ToString());
            UpdateVisibility();
        }

        void UpdateVisibility()
        {
            var want = (appMatches || forcedShow) && !hiddenByUser;
            if (want == shown) return;
            shown = want;
            // 從右下角浮出來／縮回去
            var dur = new Duration(TimeSpan.FromMilliseconds(want ? 600 : 400));
            var ease = new CubicEase { EasingMode = want ? EasingMode.EaseOut : EasingMode.EaseIn };
            BeginAnimation(OpacityProperty, new DoubleAnimation(want ? 1 : 0, dur) { EasingFunction = ease });
            Slide.BeginAnimation(System.Windows.Media.TranslateTransform.YProperty, new DoubleAnimation(want ? 0 : 40, dur) { EasingFunction = ease });
            Root.IsHitTestVisible = want;
            WriteState();
        }

        // ---------- 滑鼠 ----------

        void OnLeftDown(object sender, MouseButtonEventArgs e)
        {
            if (e.ClickCount == 2) { DoDoubleClick(); return; }
            try { DragMove(); } catch { return; }
            // 放開後記住位置（以右下角為基準）
            var scr = Forms.Screen.FromHandle(new WindowInteropHelper(this).Handle);
            var wa = WorkAreaOf(scr);
            var nx = Math.Round(wa.Right - (Left + ActualWidth));
            var ny = Math.Round(wa.Bottom - (Top + ActualHeight));
            if (nx == settings.X && ny == settings.Y && scr.DeviceName == SavedScreen().DeviceName) return; // 只是點一下，沒拖動
            settings.X = nx; settings.Y = ny; settings.Monitor = scr.DeviceName;
            settings.PositionSaved = true;
            settings.Save();
            settingsWin?.RefreshPosition(settings);
            WriteState();
        }

        void DoDoubleClick()
        {
            try
            {
                switch (settings.DoubleClickAction)
                {
                    case "url":
                        if (string.IsNullOrWhiteSpace(settings.DoubleClickUrl)) return;
                        if (!string.IsNullOrWhiteSpace(settings.Browser))
                        {
                            try { Process.Start(new ProcessStartInfo(settings.Browser, settings.DoubleClickUrl) { UseShellExecute = true }); return; }
                            catch { /* 找不到指定的瀏覽器 → 用預設瀏覽器 */ }
                        }
                        Process.Start(new ProcessStartInfo(settings.DoubleClickUrl) { UseShellExecute = true });
                        break;
                    case "run":
                        if (!string.IsNullOrWhiteSpace(settings.DoubleClickRun))
                            Process.Start(new ProcessStartInfo(settings.DoubleClickRun) { UseShellExecute = true });
                        break;
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("點兩下的動作沒辦法執行：\n" + ex.Message, "表情小助手");
            }
        }

        // ---------- 選單 ----------

        void OnSettings(object? sender, RoutedEventArgs? e) => OpenSettings();

        public void OpenSettings()
        {
            if (settingsWin == null)
            {
                settingsWin = new SettingsWindow(this);
                settingsWin.Closed += (_, _) => settingsWin = null;
                settingsWin.Show();
            }
            settingsWin.Activate();
        }

        public void ResetPosition()
        {
            settings.X = 24; settings.Y = 24; settings.Monitor = ""; settings.PositionSaved = false;
            settings.Save();
            PlaceWindow();
            settingsWin?.RefreshPosition(settings);
        }

        void OnResetPos(object sender, RoutedEventArgs e) => ResetPosition();
        void OnHide(object sender, RoutedEventArgs e) { hiddenByUser = true; forcedShow = false; UpdateVisibility(); }
        void OnExit(object sender, RoutedEventArgs e) => Application.Current.Shutdown();

        void SetupTray()
        {
            System.Drawing.Icon? icon = null;
            try
            {
                var s = Application.GetResourceStream(new Uri("pack://application:,,,/app.ico"))?.Stream;
                if (s != null) icon = new System.Drawing.Icon(s);
            }
            catch { }
            tray = new Forms.NotifyIcon { Icon = icon ?? System.Drawing.SystemIcons.Application, Text = "表情小助手", Visible = true };
            var menu = new Forms.ContextMenuStrip();
            menu.Items.Add("顯示", null, (_, _) => Dispatcher.Invoke(() => { hiddenByUser = false; forcedShow = true; UpdateVisibility(); }));
            menu.Items.Add("設定…", null, (_, _) => Dispatcher.Invoke(OpenSettings));
            menu.Items.Add("回到右下角", null, (_, _) => Dispatcher.Invoke(ResetPosition));
            menu.Items.Add(new Forms.ToolStripSeparator());
            menu.Items.Add("結束", null, (_, _) => Dispatcher.Invoke(() => Application.Current.Shutdown()));
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += (_, _) => Dispatcher.Invoke(OpenSettings);
        }

        // 給測試和除錯看的狀態（不含任何對話內容）
        void WriteState()
        {
            try
            {
                var st = new { mood, idle = idleState, calm = mood != Moods.Sleep && idleState.Length == 0, zzz = ZzzLayer.Visibility == Visibility.Visible, shown, hiddenByUser, appMatches, talking = talkTimer.IsEnabled, x = settings.X, y = settings.Y, size = settings.Size, left = Left, top = Top, width = ActualWidth, height = ActualHeight, waWidth = SystemParameters.WorkArea.Width };
                File.WriteAllText(Paths.StateFile, JsonSerializer.Serialize(st), new UTF8Encoding(false));
            }
            catch { }
        }
    }
}
