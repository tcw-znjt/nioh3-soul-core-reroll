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
            case "ensureAspect": return EnsureAspect(args);
            case "pressKey": return PressKey(args);
            case "click": return Click(args);
            case "peasyoInfo": return PeasyoWs.Info(args);
            case "peasyoProbe": return PeasyoWs.Probe(args);
            case "peasyoPress": return PeasyoWs.Press(args);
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
                    ["isPeaSyo"] = name.Equals("PeaSyo4Desk", StringComparison.OrdinalIgnoreCase),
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
        bool clientOnly = Args.Bool(args, "client", false);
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

            int resultWidth = width, resultHeight = height;
            Rectangle crop = Rectangle.Empty;
            bool usedClientCrop = false;
            if (clientOnly)
            {
                // PrintWindow renders the whole window (frame + title bar + client area) at the
                // physical window size. Crop to the client rectangle using screen coordinates so
                // the result matches GetClientRect even on DPI-scaled displays (200% here).
                crop = ClientCropRect(root, rect, width, height);
                using var cropped = bitmap.Clone(crop, PixelFormat.Format32bppArgb);
                if (IsEffectivelyBlack(cropped))
                    throw new HelperException("capture_black", "Window capture returned an empty frame (the window may be minimized or using a protected surface)");
                SavePng(cropped, outPath);
                resultWidth = crop.Width;
                resultHeight = crop.Height;
                usedClientCrop = true;
            }
            else
            {
                if (IsEffectivelyBlack(bitmap)) throw new HelperException("capture_black", "Window capture returned an empty frame (the window may be minimized or using a protected surface)");
                // Crop a possible invisible DWM shadow border if PrintWindow produced extra pixels
                // on the right/bottom: keep the actual window rectangle dimensions as reported.
                SavePng(bitmap, outPath);
            }
            sw.Stop();
            var result = new Dictionary<string, object?>
            {
                ["width"] = resultWidth, ["height"] = resultHeight, ["path"] = outPath,
                ["elapsedMs"] = sw.ElapsedMilliseconds, ["client"] = clientOnly,
            };
            if (usedClientCrop)
            {
                result["windowWidth"] = width;
                result["windowHeight"] = height;
                result["crop"] = new[] { crop.X, crop.Y, crop.Width, crop.Height };
            }
            return result;
        }
    }

    private static Rectangle ClientCropRect(IntPtr root, NativeMethods.RECT windowRect, int windowWidth, int windowHeight)
    {
        if (!NativeMethods.GetClientRect(root, out var client)) throw new HelperException("capture_failed", "Cannot read target client rectangle");
        var origin = new NativeMethods.POINT();
        if (!NativeMethods.ClientToScreen(root, ref origin)) throw new HelperException("capture_failed", "Cannot resolve target client origin");
        int x = origin.X - windowRect.Left;
        int y = origin.Y - windowRect.Top;
        int w = client.Right - client.Left;
        int h = client.Bottom - client.Top;
        if (x < 0) { w += x; x = 0; }
        if (y < 0) { h += y; y = 0; }
        w = Math.Min(w, windowWidth - x);
        h = Math.Min(h, windowHeight - y);
        if (w < 32 || h < 32) throw new HelperException("capture_failed", "Target client area has an invalid size");
        return new Rectangle(x, y, w, h);
    }

    private static void SavePng(Bitmap bitmap, string outPath)
    {
        string tmp = outPath + ".tmp-" + Guid.NewGuid().ToString("N");
        try
        {
            bitmap.Save(tmp, ImageFormat.Png);
            // The destination may briefly be held by an image viewer, antivirus
            // scan or an older OCR bitmap. Retry the atomic replace instead of
            // aborting a whole run on a transient lock.
            for (int attempt = 0; ; attempt++)
            {
                try
                {
                    File.Move(tmp, outPath, true);
                    break;
                }
                catch (Exception ex) when ((ex is IOException || ex is UnauthorizedAccessException) && attempt < 9)
                {
                    Thread.Sleep(40);
                }
            }
        }
        catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException)
        {
            throw new HelperException("capture_write_failed", $"无法写入截图文件 {outPath}：{ex.Message}");
        }
        finally
        {
            try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
        }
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

    private sealed class WindowMetrics
    {
        public int Left;
        public int Top;
        public int WindowW;
        public int WindowH;
        public int ClientW;
        public int ClientH;

        public double Aspect => ClientH > 0 ? (double)ClientW / ClientH : 0;

        public bool WithinTolerance(double targetAspect, double tolerance)
        {
            if (ClientW <= 0 || ClientH <= 0 || targetAspect <= 0) return false;
            return Math.Abs(Aspect - targetAspect) / targetAspect <= tolerance;
        }

        public Dictionary<string, object?> ToResult()
        {
            return new Dictionary<string, object?>
            {
                ["windowW"] = WindowW,
                ["windowH"] = WindowH,
                ["clientW"] = ClientW,
                ["clientH"] = ClientH,
                ["aspect"] = Math.Round(Aspect, 6),
            };
        }
    }

    private static double ParseAspect(string spec)
    {
        if (string.IsNullOrWhiteSpace(spec)) throw new HelperException("bad_argument", "ratio must not be empty");
        string s = spec.Trim();
        int idx = s.IndexOfAny(new[] { ':', '/', 'x', 'X' });
        if (idx > 0)
        {
            if (double.TryParse(s[..idx].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out double a) &&
                double.TryParse(s[(idx + 1)..].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out double b) &&
                a > 0 && b > 0)
                return a / b;
            throw new HelperException("bad_argument", $"ratio is not a valid aspect ratio: {spec}");
        }
        if (double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out double value) && value > 0) return value;
        throw new HelperException("bad_argument", $"ratio is not a valid aspect ratio: {spec}");
    }

    private static WindowMetrics MeasureWindow(IntPtr root)
    {
        if (!NativeMethods.GetWindowRect(root, out var rect)) throw new HelperException("resize_failed", "Cannot read target window rectangle");
        if (!NativeMethods.GetClientRect(root, out var client)) throw new HelperException("resize_failed", "Cannot read target client rectangle");
        return new WindowMetrics
        {
            Left = rect.Left,
            Top = rect.Top,
            WindowW = rect.Right - rect.Left,
            WindowH = rect.Bottom - rect.Top,
            ClientW = client.Right - client.Left,
            ClientH = client.Bottom - client.Top,
        };
    }

    private static NativeMethods.RECT GetWorkArea(IntPtr root)
    {
        IntPtr monitor = NativeMethods.MonitorFromWindow(root, NativeMethods.MONITOR_DEFAULTTONEAREST);
        if (monitor != IntPtr.Zero)
        {
            var info = new NativeMethods.MONITORINFO { cbSize = Marshal.SizeOf<NativeMethods.MONITORINFO>() };
            if (NativeMethods.GetMonitorInfoW(monitor, ref info)) return info.rcWork;
        }
        return new NativeMethods.RECT
        {
            Left = 0,
            Top = 0,
            Right = NativeMethods.GetSystemMetrics(0),
            Bottom = NativeMethods.GetSystemMetrics(1),
        };
    }

    private static int? OptionalClientDim(Dictionary<string, object?> args, string key)
    {
        string? s = Args.Optional(args, key);
        if (string.IsNullOrWhiteSpace(s)) return null;
        if (!long.TryParse(s.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out long v))
            throw new HelperException("bad_argument", $"{key} must be an integer in physical pixels");
        if (v < 32 || v > 32768)
            throw new HelperException("bad_argument", $"{key} must be between 32 and 32768 physical pixels");
        return (int)v;
    }

    private static bool MatchesTarget(WindowMetrics m, int wantClientW, int wantClientH, bool explicitDims, double targetAspect, double tolerance)
    {
        // With explicit dimensions the current client must already be the requested size
        // (within ~2 px for non-client/rounding jitter) AND have the right aspect; without
        // explicit dimensions only the aspect has to match (backward-compatible behavior).
        if (explicitDims && (Math.Abs(m.ClientW - wantClientW) > 2 || Math.Abs(m.ClientH - wantClientH) > 2)) return false;
        return m.WithinTolerance(targetAspect, tolerance);
    }

    private static Dictionary<string, object?> BuildAspectResult(bool resized, string ratioSpec, double targetAspect, WindowMetrics before, WindowMetrics after, int wantClientW, int wantClientH, bool clamped, bool restoredFromMaximized)
    {
        return new Dictionary<string, object?>
        {
            ["resized"] = resized,
            ["ratio"] = ratioSpec,
            ["targetAspect"] = Math.Round(targetAspect, 6),
            ["target"] = new Dictionary<string, object?> { ["clientW"] = wantClientW, ["clientH"] = wantClientH },
            ["clamped"] = clamped,
            ["before"] = before.ToResult(),
            ["after"] = after.ToResult(),
            ["restoredFromMaximized"] = restoredFromMaximized,
        };
    }

    /// <summary>
    /// Forces the target window's CLIENT area to the requested 16:9 geometry (same top-left):
    /// - neither clientWidth nor clientHeight: keep the current client width and fix the aspect;
    /// - clientWidth only: height = round(width * 9 / 16);
    /// - clientHeight only: width = round(height * 16 / 9);
    /// - both: trust the width and normalize the height to the ratio (given height is ignored).
    /// Dimensions are physical pixels. The target is clamped to the monitor work area (scaled
    /// down while preserving the ratio, reported via `clamped`/`target`); a window already
    /// matching (dims within 2 px + aspect, or aspect only when no dims were requested) is left
    /// untouched. A maximized window is restored first and never re-maximized. At most two
    /// rounding-correction passes follow the initial MoveWindow.
    /// </summary>
    public static Dictionary<string, object?> EnsureAspect(Dictionary<string, object?> args)
    {
        IntPtr hwnd = Args.Hwnd(args);
        IntPtr root = NativeMethods.RootOf(hwnd);
        if (!NativeMethods.IsWindow(root)) throw new HelperException("window_missing", "Target window no longer exists");
        if (NativeMethods.IsIconic(root)) throw new HelperException("window_minimized", "Target window is minimized; restore it before resizing");
        string ratioSpec = Args.Str(args, "ratio", "16:9").Trim();
        double targetAspect = ParseAspect(ratioSpec);
        const double tolerance = 0.005; // ~0.5% relative aspect error
        int? requestedW = OptionalClientDim(args, "clientWidth");
        int? requestedH = OptionalClientDim(args, "clientHeight");
        bool explicitDims = requestedW.HasValue || requestedH.HasValue;

        // A maximized window ignores MoveWindow's size for its visible geometry; restore it so
        // the resize actually applies. Never maximize.
        bool restoredFromMaximized = false;
        if (NativeMethods.IsZoomed(root))
        {
            NativeMethods.ShowWindow(root, NativeMethods.SW_RESTORE);
            Thread.Sleep(400);
            restoredFromMaximized = true;
        }

        var before = MeasureWindow(root);

        // Desired CLIENT size (physical pixels). The width wins when both dims are given; the
        // height is always derived from the ratio (16:9: height = round(width * 9 / 16)).
        int wantClientW;
        int wantClientH;
        if (requestedW.HasValue)
        {
            wantClientW = requestedW.Value;
            wantClientH = Math.Max(1, (int)Math.Round(wantClientW / targetAspect, MidpointRounding.AwayFromZero));
        }
        else if (requestedH.HasValue)
        {
            wantClientH = requestedH.Value;
            wantClientW = Math.Max(1, (int)Math.Round(wantClientH * targetAspect, MidpointRounding.AwayFromZero));
        }
        else
        {
            wantClientW = before.ClientW;
            wantClientH = Math.Max(1, (int)Math.Round(wantClientW / targetAspect, MidpointRounding.AwayFromZero));
        }

        if (MatchesTarget(before, wantClientW, wantClientH, explicitDims, targetAspect, tolerance))
        {
            return BuildAspectResult(false, ratioSpec, targetAspect, before, before, wantClientW, wantClientH, false, restoredFromMaximized);
        }

        int winLeft = before.Left, winTop = before.Top;
        int frameW = Math.Max(0, before.WindowW - before.ClientW);
        int frameH = Math.Max(0, before.WindowH - before.ClientH);
        int winW = wantClientW + frameW;
        int winH = wantClientH + frameH;

        // Clamp the outer window to the monitor work area at the same top-left. If the target
        // outer size does not fit, scale the client target down while preserving the ratio.
        bool clamped = false;
        var work = GetWorkArea(root);
        int maxWinH = Math.Max(0, work.Bottom - winTop);
        int minWinH = Math.Max(64, frameH + 32);
        int maxWinW = Math.Max(0, work.Right - winLeft);
        int minWinW = Math.Max(64, frameW + 32);
        if ((winW > maxWinW || winH > maxWinH) && maxWinW >= minWinW && maxWinH >= minWinH)
        {
            if (winH > maxWinH)
            {
                wantClientH = Math.Max(1, maxWinH - frameH);
                wantClientW = Math.Max(1, (int)Math.Round(wantClientH * targetAspect, MidpointRounding.AwayFromZero));
            }
            if (wantClientW + frameW > maxWinW)
            {
                wantClientW = Math.Max(1, maxWinW - frameW);
                wantClientH = Math.Max(1, (int)Math.Round(wantClientW / targetAspect, MidpointRounding.AwayFromZero));
            }
            winW = wantClientW + frameW;
            winH = wantClientH + frameH;
            clamped = true;
        }
        winW = Math.Max(32, winW);
        winH = Math.Max(32, winH);

        WindowMetrics after = before;
        bool moved = false;
        // Initial move plus at most two correction passes for non-client rounding.
        for (int pass = 0; pass < 3; pass++)
        {
            if (pass > 0 && after.ClientW > 0 && after.ClientH > 0)
            {
                winW = after.WindowW + (wantClientW - after.ClientW);
                winH = after.WindowH + (wantClientH - after.ClientH);
                if (winW < 32) winW = 32;
                if (winH < 32) winH = 32;
            }
            if (winW < 32 || winH < 32) throw new HelperException("resize_failed", "Computed window size is invalid");
            if (!NativeMethods.MoveWindow(root, winLeft, winTop, winW, winH, true))
                throw new HelperException("resize_failed", $"MoveWindow failed (win32 error {Marshal.GetLastWin32Error()})");
            moved = true;
            Thread.Sleep(pass == 0 ? 450 : 300);
            after = MeasureWindow(root);
            if (MatchesTarget(after, wantClientW, wantClientH, explicitDims, targetAspect, tolerance)) break;
        }

        return BuildAspectResult(moved, ratioSpec, targetAspect, before, after, wantClientW, wantClientH, clamped, restoredFromMaximized);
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
        if (activate)
        {
            if (!EnsureForeground(root))
                throw new HelperException("foreground_denied", "Windows refused to bring the target window to the foreground");
            // Freshly focused Electron renderers (PeaSyo4Desk) can drop the first mapped key;
            // give the target a moment to take keyboard focus before sending the key down.
            Thread.Sleep(250);
        }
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
