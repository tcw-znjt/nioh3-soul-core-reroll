using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Ps5LoopHelper;

public sealed class HelperException : Exception
{
    public string Code { get; }
    public HelperException(string code, string message) : base(message) { Code = code; }
}

internal static class Args
{
    public static string Str(Dictionary<string, object?> args, string key, string? fallback = null)
    {
        if (!args.TryGetValue(key, out var value) || value is null) return fallback ?? throw new HelperException("bad_argument", $"Missing argument: {key}");
        if (value is string s) return s;
        if (value is bool b) return b ? "true" : "false";
        return Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
    }

    public static string? Optional(Dictionary<string, object?> args, string key)
    {
        return args.TryGetValue(key, out var value) && value is not null ? Str(args, key) : null;
    }

    public static int Int(Dictionary<string, object?> args, string key, int fallback = 0)
    {
        var s = Optional(args, key);
        if (string.IsNullOrWhiteSpace(s)) return fallback;
        if (s.StartsWith("0x", StringComparison.OrdinalIgnoreCase) && long.TryParse(s[2..], NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var hx)) return checked((int)hx);
        if (long.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out var l)) return checked((int)l);
        throw new HelperException("bad_argument", $"Argument {key} must be an integer");
    }

    public static long Long(Dictionary<string, object?> args, string key, long fallback = 0)
    {
        var s = Optional(args, key);
        if (string.IsNullOrWhiteSpace(s)) return fallback;
        if (s.StartsWith("0x", StringComparison.OrdinalIgnoreCase) && long.TryParse(s[2..], NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var hx)) return hx;
        if (long.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out var l)) return l;
        throw new HelperException("bad_argument", $"Argument {key} must be an integer");
    }

    public static double Double(Dictionary<string, object?> args, string key, double fallback = 0)
    {
        var s = Optional(args, key);
        if (string.IsNullOrWhiteSpace(s)) return fallback;
        if (double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var d)) return d;
        throw new HelperException("bad_argument", $"Argument {key} must be a number");
    }

    public static bool Bool(Dictionary<string, object?> args, string key, bool fallback = false)
    {
        var s = Optional(args, key);
        if (string.IsNullOrWhiteSpace(s)) return fallback;
        if (bool.TryParse(s, out var b)) return b;
        if (s == "1" || s.Equals("yes", StringComparison.OrdinalIgnoreCase) || s.Equals("on", StringComparison.OrdinalIgnoreCase)) return true;
        if (s == "0" || s.Equals("no", StringComparison.OrdinalIgnoreCase) || s.Equals("off", StringComparison.OrdinalIgnoreCase)) return false;
        throw new HelperException("bad_argument", $"Argument {key} must be true or false");
    }

    public static IntPtr Hwnd(Dictionary<string, object?> args, string key = "hwnd")
    {
        long value = Long(args, key);
        if (value == 0) throw new HelperException("bad_argument", $"{key} must be non-zero");
        return new IntPtr(value);
    }

    public static double[] Roi(string spec)
    {
        var parts = spec.Split(',', StringSplitOptions.TrimEntries);
        if (parts.Length != 4) throw new HelperException("bad_argument", "roi must be x,y,w,h with normalized values");
        var values = new double[4];
        for (int i = 0; i < 4; i++)
            if (!double.TryParse(parts[i], NumberStyles.Float, CultureInfo.InvariantCulture, out values[i]))
                throw new HelperException("bad_argument", "roi contains a non-number");
        return ClampRoi(values);
    }

    public static double[] ClampRoi(double[] values)
    {
        double x = Math.Clamp(values[0], 0, 1), y = Math.Clamp(values[1], 0, 1);
        double w = Math.Clamp(values[2], 0, 1 - x), h = Math.Clamp(values[3], 0, 1 - y);
        if (w <= 0.0005 || h <= 0.0005) throw new HelperException("bad_argument", "roi is empty or too small");
        return new[] { x, y, w, h };
    }

    public static string Invariant(double value) => value.ToString("0.######", CultureInfo.InvariantCulture);
}

internal static class Commands
{
    public static Dictionary<string, object?> Execute(string command, Dictionary<string, object?> args)
    {
        switch (command)
        {
            case "ping": return new() { ["app"] = "ps5-loop-helper", ["version"] = "1.0.0" };
            case "windows": return ListWindows();
            case "state": return WindowState(Args.Hwnd(args));
            case "activate": return Activate(Args.Hwnd(args));
            case "capture": return Capture(args);
            case "crop": return Crop(args);
            case "pressKey": return PressKey(args);
            case "click": return Click(args);
            case "ocr": return OcrCommands.Recognize(args);
            case "match": return TemplateMatcher.Match(args);
            case "notify": return Notify(args);
            default: throw new HelperException("unknown_command", $"Unknown command: {command}");
        }
    }

    private static Dictionary<string, object?> ListWindows()
    {
        var result = new List<Dictionary<string, object?>>();
        IntPtr foreground = NativeMethods.GetForegroundWindow();
        NativeMethods.EnumWindows((hWnd, _) =>
        {
            try
            {
                if (!NativeMethods.IsWindowVisible(hWnd)) return true;
                if (NativeMethods.GetWindow(hWnd, NativeMethods.GW_OWNER) != IntPtr.Zero) return true;
                if (NativeMethods.IsCloaked(hWnd)) return true;
                long exStyle = NativeMethods.GetWindowLongPtrW(hWnd, NativeMethods.GWL_EXSTYLE).ToInt64();
                if ((exStyle & NativeMethods.WS_EX_TOOLWINDOW) != 0) return true;
                string title = NativeMethods.WindowTitle(hWnd);
                if (string.IsNullOrWhiteSpace(title)) return true;
                if (!NativeMethods.GetWindowRect(hWnd, out var rect)) return true;
                int width = rect.Right - rect.Left, height = rect.Bottom - rect.Top;
                if (width < 160 || height < 100) return true;
                uint pid;
                NativeMethods.GetWindowThreadProcessId(hWnd, out pid);
                if (pid == 0) return true;
                Process? process = null;
                try { process = Process.GetProcessById((int)pid); } catch { }
                string name = process?.ProcessName ?? $"pid-{pid}";
                string? path = null;
                try { path = process?.MainModule?.FileName; } catch { }
                NativeMethods.GetClientRect(hWnd, out var client);
                var origin = new NativeMethods.POINT();
                NativeMethods.ClientToScreen(hWnd, ref origin);
                result.Add(new Dictionary<string, object?>
                {
                    ["hwnd"] = hWnd.ToInt64().ToString(CultureInfo.InvariantCulture),
                    ["pid"] = pid,
                    ["processName"] = name,
                    ["processPath"] = path,
                    ["title"] = title,
                    ["className"] = NativeMethods.WindowClass(hWnd),
                    ["bounds"] = new[] { rect.Left, rect.Top, width, height },
                    ["clientBounds"] = new[] { origin.X, origin.Y, client.Right - client.Left, client.Bottom - client.Top },
                    ["isForeground"] = hWnd == foreground,
                    ["minimized"] = NativeMethods.IsIconic(hWnd),
                    ["isVeyra"] = name.Equals("veyra_qml_ui", StringComparison.OrdinalIgnoreCase) || name.Equals("Veyra", StringComparison.OrdinalIgnoreCase),
                    ["captureMethod"] = "PrintWindow(PW_RENDERFULLCONTENT)",
                });
            }
            catch { }
            return true;
        }, IntPtr.Zero);
        result.Sort((a, b) => string.CompareOrdinal(Convert.ToString(a["processName"]), Convert.ToString(b["processName"])));
        return new Dictionary<string, object?> { ["windows"] = result };
    }

    private static Dictionary<string, object?> WindowInfo(IntPtr root)
    {
        NativeMethods.GetWindowRect(root, out var rect);
        uint pid;
        NativeMethods.GetWindowThreadProcessId(root, out pid);
        string name = "?";
        try { name = Process.GetProcessById((int)pid).ProcessName; } catch { }
        return new Dictionary<string, object?>
        {
            ["hwnd"] = root.ToInt64().ToString(CultureInfo.InvariantCulture),
            ["pid"] = pid,
            ["processName"] = name,
            ["title"] = NativeMethods.WindowTitle(root),
            ["bounds"] = new[] { rect.Left, rect.Top, rect.Right - rect.Left, rect.Bottom - rect.Top },
            ["isForeground"] = NativeMethods.IsForeground(root),
            ["minimized"] = NativeMethods.IsIconic(root),
            ["exists"] = NativeMethods.IsWindow(root),
        };
    }

    public static Dictionary<string, object?> WindowState(IntPtr hwnd)
    {
        IntPtr root = NativeMethods.RootOf(hwnd);
        if (!NativeMethods.IsWindow(root)) throw new HelperException("window_missing", "Target window no longer exists");
        var info = WindowInfo(root);
        info["foreground"] = info["isForeground"];
        return info;
    }

    private static Dictionary<string, object?> Activate(IntPtr hwnd)
    {
        IntPtr root = NativeMethods.RootOf(hwnd);
        if (!NativeMethods.IsWindow(root)) throw new HelperException("window_missing", "Target window no longer exists");
        bool before = NativeMethods.IsForeground(root);
        bool ok = EnsureForeground(root);
        var info = WindowInfo(root);
        info["activated"] = ok;
        info["alreadyForeground"] = before;
        if (!ok) throw new HelperException("foreground_denied", "Windows refused to bring the target window to the foreground");
        return info;
    }

    public static bool EnsureForeground(IntPtr root)
    {
        if (!NativeMethods.IsWindow(root)) return false;
        if (NativeMethods.IsForeground(root)) return true;
        if (NativeMethods.IsIconic(root)) NativeMethods.ShowWindow(root, NativeMethods.SW_RESTORE);
        else NativeMethods.ShowWindow(root, NativeMethods.SW_SHOW);

        for (int attempt = 0; attempt < 5; attempt++)
        {
            IntPtr fg = NativeMethods.GetForegroundWindow();
            uint ignored;
            uint fgThread = NativeMethods.GetWindowThreadProcessId(fg, out ignored);
            uint targetThread = NativeMethods.GetWindowThreadProcessId(root, out ignored);
            uint current = NativeMethods.GetCurrentThreadId();
            bool attachCurrent = NativeMethods.AttachThreadInput(current, targetThread, true);
            bool attachFg = fgThread != current && NativeMethods.AttachThreadInput(fgThread, targetThread, true);
            try
            {
                NativeMethods.BringWindowToTop(root);
                NativeMethods.ShowWindow(root, NativeMethods.SW_SHOW);
                NativeMethods.SetForegroundWindow(root);
                NativeMethods.SetActiveWindow(root);
                NativeMethods.SetFocus(root);
            }
            finally
            {
                if (attachFg) NativeMethods.AttachThreadInput(fgThread, targetThread, false);
                if (attachCurrent) NativeMethods.AttachThreadInput(current, targetThread, false);
            }
            Thread.Sleep(100);
            if (NativeMethods.IsForeground(root)) return true;

            // The documented foreground-lock workaround: a synthetic Alt press makes the
            // calling process the last-input owner for the next SetForegroundWindow call.
            NativeMethods.keybd_event((byte)NativeMethods.VK_MENU, 0, 0, UIntPtr.Zero);
            NativeMethods.keybd_event((byte)NativeMethods.VK_MENU, 0, NativeMethods.KEYEVENTF_KEYUP, UIntPtr.Zero);
            Thread.Sleep(40);
            NativeMethods.SetForegroundWindow(root);
            try { NativeMethods.SwitchToThisWindow(root, true); } catch { }
            Thread.Sleep(120);
            if (NativeMethods.IsForeground(root)) return true;
        }
        return false;
    }

    private static Dictionary<string, object?> Capture(Dictionary<string, object?> args)
    {
        IntPtr hwnd = Args.Hwnd(args);
        IntPtr root = NativeMethods.RootOf(hwnd);
        if (!NativeMethods.IsWindow(root)) throw new HelperException("window_missing", "Target window no longer exists");
        if (NativeMethods.IsIconic(root)) throw new HelperException("window_minimized", "Target window is minimized; restore it before capture");
        string outPath = Path.GetFullPath(Args.Str(args, "out"));
        NativeMethods.GetWindowRect(root, out var rect);
        int width = rect.Right - rect.Left, height = rect.Bottom - rect.Top;
        if (width < 32 || height < 32) throw new HelperException("capture_failed", "Target window has an invalid size");
        Directory.CreateDirectory(Path.GetDirectoryName(outPath)!);
        var sw = Stopwatch.StartNew();
        using (var bitmap = new Bitmap(width, height, PixelFormat.Format32bppArgb))
        {
            bool ok;
            using (var graphics = Graphics.FromImage(bitmap))
            {
                IntPtr dc = graphics.GetHdc();
                try { ok = NativeMethods.PrintWindow(root, dc, 2); }
                finally { graphics.ReleaseHdc(dc); }
                if (!ok)
                {
                    dc = graphics.GetHdc();
                    try { ok = NativeMethods.PrintWindow(root, dc, 0); }
                    finally { graphics.ReleaseHdc(dc); }
                }
            }
            if (!ok) throw new HelperException("capture_failed", "PrintWindow failed for the target window");
            if (IsEffectivelyBlack(bitmap)) throw new HelperException("capture_black", "Window capture returned an empty frame (the window may be minimized or using a protected surface)");

            // Crop a possible invisible DWM shadow border if PrintWindow produced extra pixels
            // on the right/bottom: keep the actual window rectangle dimensions as reported.
            string tmp = outPath + ".tmp-" + Guid.NewGuid().ToString("N");
            try
            {
                bitmap.Save(tmp, ImageFormat.Png);
                File.Move(tmp, outPath, true);
            }
            finally
            {
                try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
            }
        }
        sw.Stop();
        return new Dictionary<string, object?>
        {
            ["width"] = width, ["height"] = height, ["path"] = outPath, ["elapsedMs"] = sw.ElapsedMilliseconds,
        };
    }

    private static bool IsEffectivelyBlack(Bitmap bitmap)
    {
        long nonBlack = 0;
        int stepX = Math.Max(1, bitmap.Width / 64), stepY = Math.Max(1, bitmap.Height / 64);
        long samples = 0;
        for (int y = 0; y < bitmap.Height; y += stepY)
            for (int x = 0; x < bitmap.Width; x += stepX)
            {
                samples++;
                Color c = bitmap.GetPixel(x, y);
                if (c.R + c.G + c.B > 6) nonBlack++;
            }
        return samples > 0 && nonBlack * 200 < samples; // >99.5% black
    }

    private static Dictionary<string, object?> Crop(Dictionary<string, object?> args)
    {
        string srcPath = Path.GetFullPath(Args.Str(args, "src"));
        string outPath = Path.GetFullPath(Args.Str(args, "out"));
        var roi = Args.Roi(Args.Str(args, "roi", "0,0,1,1"));
        if (!File.Exists(srcPath)) throw new HelperException("file_missing", "Source image is missing");
        using var source = new Bitmap(srcPath);
        int x = (int)Math.Floor(roi[0] * source.Width);
        int y = (int)Math.Floor(roi[1] * source.Height);
        int w = (int)Math.Round(roi[2] * source.Width);
        int h = (int)Math.Round(roi[3] * source.Height);
        w = Math.Clamp(w, 1, source.Width - x);
        h = Math.Clamp(h, 1, source.Height - y);
        if (w < 6 || h < 6) throw new HelperException("bad_argument", "Selected crop is too small");
        Directory.CreateDirectory(Path.GetDirectoryName(outPath)!);
        using var crop = source.Clone(new Rectangle(x, y, w, h), PixelFormat.Format24bppRgb);
        string tmp = outPath + ".tmp-" + Guid.NewGuid().ToString("N");
        try { crop.Save(tmp, ImageFormat.Png); File.Move(tmp, outPath, true); }
        finally { try { if (File.Exists(tmp)) File.Delete(tmp); } catch { } }
        return new Dictionary<string, object?>
        {
            ["width"] = w, ["height"] = h, ["path"] = outPath,
            ["roi"] = new[] { roi[0], roi[1], roi[2], roi[3] },
            ["sourceWidth"] = source.Width, ["sourceHeight"] = source.Height,
        };
    }

    public static Dictionary<string, object?> PressKey(Dictionary<string, object?> args)
    {
        IntPtr hwnd = Args.Hwnd(args);
        IntPtr root = NativeMethods.RootOf(hwnd);
        if (!NativeMethods.IsWindow(root)) throw new HelperException("window_missing", "Target window no longer exists");
        int vk = Args.Int(args, "vk");
        if (vk < 1 || vk > 254) throw new HelperException("bad_argument", "vk must be 1..254");
        int modifiers = Args.Int(args, "modifiers");
        int holdMs = Math.Clamp(Args.Int(args, "holdMs", 70), 10, 2000);
        bool activate = Args.Bool(args, "activate", false);
        if (activate && !EnsureForeground(root))
            throw new HelperException("foreground_denied", "Windows refused to bring the target window to the foreground");
        if (!NativeMethods.IsForeground(root))
        {
            var fg = NativeMethods.GetForegroundWindow();
            throw new HelperException("target_not_foreground", $"Target window is not foreground (foreground='{NativeMethods.WindowTitle(fg)}', hwnd={fg.ToInt64()})");
        }
        var keys = new List<int>();
        if ((modifiers & 1) != 0) keys.Add(NativeMethods.VK_LSHIFT);
        if ((modifiers & 2) != 0) keys.Add(NativeMethods.VK_LCONTROL);
        if ((modifiers & 4) != 0) keys.Add(NativeMethods.VK_LMENU);
        keys.Add(vk);
        foreach (int key in keys) SendKey(key, false);
        Thread.Sleep(holdMs);
        for (int i = keys.Count - 1; i >= 0; i--) SendKey(keys[i], true);
        Thread.Sleep(35);
        bool stillForeground = NativeMethods.IsForeground(root);
        return new Dictionary<string, object?>
        {
            ["pressed"] = true, ["vk"] = vk, ["modifiers"] = modifiers, ["holdMs"] = holdMs,
            ["targethwnd"] = root.ToInt64().ToString(CultureInfo.InvariantCulture),
            ["foregroundAfter"] = stillForeground,
            ["elapsed"] = DateTimeOffset.Now.ToUnixTimeMilliseconds(),
        };
    }

    private static Dictionary<string, object?> Click(Dictionary<string, object?> args)
    {
        IntPtr hwnd = Args.Hwnd(args);
        IntPtr root = NativeMethods.RootOf(hwnd);
        if (!NativeMethods.IsWindow(root)) throw new HelperException("window_missing", "Target window no longer exists");
        bool activate = Args.Bool(args, "activate", false);
        if (activate && !EnsureForeground(root))
            throw new HelperException("foreground_denied", "Windows refused to bring the target window to the foreground");
        if (!NativeMethods.IsForeground(root))
            throw new HelperException("target_not_foreground", "Target window is not foreground; refusing to click");
        double nx = Math.Clamp(Args.Double(args, "x", 0.5), 0.01, 0.99);
        double ny = Math.Clamp(Args.Double(args, "y", 0.55), 0.01, 0.99);
        if (!NativeMethods.GetClientRect(root, out var client)) throw new HelperException("click_failed", "Cannot read target client rectangle");
        var origin = new NativeMethods.POINT();
        NativeMethods.ClientToScreen(root, ref origin);
        int sx = origin.X + (int)Math.Round(nx * (client.Right - client.Left));
        int sy = origin.Y + (int)Math.Round(ny * (client.Bottom - client.Top));
        NativeMethods.SetCursorPos(sx, sy);
        Thread.Sleep(40);
        SendMouse(NativeMethods.MOUSEEVENTF_LEFTDOWN);
        Thread.Sleep(60);
        SendMouse(NativeMethods.MOUSEEVENTF_LEFTUP);
        Thread.Sleep(80);
        return new Dictionary<string, object?>
        {
            ["clicked"] = true, ["screenX"] = sx, ["screenY"] = sy,
            ["normalizedX"] = nx, ["normalizedY"] = ny,
            ["foregroundAfter"] = NativeMethods.IsForeground(root),
        };
    }

    private static void SendMouse(uint flags)
    {
        var input = new NativeMethods.INPUT
        {
            type = 0, // INPUT_MOUSE
            U = new NativeMethods.INPUTUNION { mi = new NativeMethods.MOUSEINPUT { dwFlags = flags } },
        };
        uint sent = NativeMethods.SendInput(1, new[] { input }, Marshal.SizeOf<NativeMethods.INPUT>());
        if (sent != 1) throw new HelperException("input_failed", "SendInput failed for mouse click");
    }

    private static void SendKey(int vk, bool up)
    {
        uint scan = NativeMethods.MapVirtualKeyW((uint)vk, 0);
        uint flags = up ? NativeMethods.KEYEVENTF_KEYUP : 0;
        if (NativeMethods.IsExtendedKey(vk)) flags |= NativeMethods.KEYEVENTF_EXTENDEDKEY;
        var input = new NativeMethods.INPUT
        {
            type = NativeMethods.INPUT_KEYBOARD,
            U = new NativeMethods.INPUTUNION { ki = new NativeMethods.KEYBDINPUT { wVk = (ushort)vk, wScan = (ushort)scan, dwFlags = flags, time = 0, dwExtraInfo = UIntPtr.Zero } },
        };
        uint sent = NativeMethods.SendInput(1, new[] { input }, Marshal.SizeOf<NativeMethods.INPUT>());
        if (sent != 1) throw new HelperException("input_failed", $"SendInput failed for virtual key {vk}");
    }

    private static Dictionary<string, object?> Notify(Dictionary<string, object?> args)
    {
        string title = Args.Str(args, "title", "PS5 自动检测");
        string message = Args.Str(args, "message", "检测已完成");
        string kind = Args.Optional(args, "kind") ?? "info";
        Notifications.ShowAndWait(title, message, kind);
        return new Dictionary<string, object?> { ["shown"] = true };
    }
}
