using System;
using System.Drawing;
using System.Media;
using System.Threading;
using System.Windows.Forms;

namespace Ps5LoopHelper;

internal static class Notifications
{
    public static void ShowAndWait(string title, string message, string kind)
    {
        title = Truncate(title, 63);
        message = Truncate(message, 255);
        using var icon = new NotifyIcon
        {
            Icon = SystemIcons.Information,
            Visible = true,
            BalloonTipTitle = title,
            BalloonTipText = message,
            BalloonTipIcon = kind == "success" ? ToolTipIcon.Info : kind == "error" ? ToolTipIcon.Error : ToolTipIcon.Info,
        };
        try
        {
            icon.ShowBalloonTip(9000);
            try { Console.Beep(880, 140); Thread.Sleep(90); Console.Beep(1175, 210); } catch { }
            try { SystemSounds.Exclamation.Play(); } catch { }
            var start = Environment.TickCount64;
            while (Environment.TickCount64 - start < 9000)
            {
                Application.DoEvents();
                Thread.Sleep(40);
            }
        }
        finally
        {
            icon.Visible = false;
        }
    }

    private static string Truncate(string value, int max)
    {
        return value.Length <= max ? value : value[..(max - 1)] + "…";
    }
}
