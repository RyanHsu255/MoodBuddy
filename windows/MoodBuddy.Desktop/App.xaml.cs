using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows;

namespace MoodBuddy
{
    public partial class App : Application
    {
        public const string MutexName = "MoodBuddy.DesktopPet.SingleInstance";
        Mutex? single;

        protected override void OnStartup(StartupEventArgs e)
        {
            base.OnStartup(e);

            // Claude Code 的 hook：讀 stdin → 寫 mood.json → 結束（不開視窗）
            if (Array.IndexOf(e.Args, "--hook") >= 0)
            {
                int code = 0;
                try { RunHook(); } catch { code = 0; /* hook 失敗也不要擋住 Claude Code */ }
                Shutdown(code);
                return;
            }

            single = new Mutex(true, MutexName, out bool first);
            if (!first) { Shutdown(0); return; } // 已經開著了

            var pet = new PetWindow();
            pet.Show();
            if (Array.IndexOf(e.Args, "--settings") >= 0) pet.OpenSettings(); // 開啟時直接打開設定頁
        }

        static void RunHook()
        {
            string input;
            using (var stdin = Console.OpenStandardInput())
            using (var sr = new StreamReader(stdin, new UTF8Encoding(false)))
                input = sr.ReadToEnd();

            var msg = Hook.Decide(input);
            if (msg == null) return;
            MoodMessage.Write(msg);

            // 桌寵沒開就順便打開
            if (Settings.Load().AutoStartFromHook && !Mutex.TryOpenExisting(MutexName, out _))
            {
                var exe = Environment.ProcessPath;
                // UseShellExecute=true：新程式不繼承 hook 的 stdout／stderr，Claude Code 才不會一直等它結束
                if (exe != null) Process.Start(new ProcessStartInfo(exe) { UseShellExecute = true });
            }
        }

        protected override void OnExit(ExitEventArgs e)
        {
            single?.Dispose();
            base.OnExit(e);
        }
    }
}
