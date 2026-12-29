using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage;

namespace Ps5LoopHelper;

internal static class OcrCommands
{
    // The plugin issues ~15-19 OCR calls per frame against the same screenshot.
    // Decoding the full PNG and copying out each ROI was ~33 ms of every ~40 ms
    // call. Cache the last decoded frame and copy ROI pixels directly for the
    // common scale=1/no-filter path; OCR inputs stay pixel-identical.
    private static readonly object SourceLock = new();
    private static string? _sourcePath;
    private static DateTime _sourceCreated;
    private static DateTime _sourceWrite;
    private static long _sourceLength;
    private static Bitmap? _sourceBitmap;
    private static readonly Dictionary<string, OcrEngine?> EngineCache = new();

    // A Bitmap created directly from a file (or cloned from one) keeps the file
    // locked for as long as it lives. Keeping such a bitmap in the frame cache
    // made the next capture fail with "Access to the path is denied." when it
    // tried to atomically replace the previous screenshot. Copy the pixels into
    // a fully independent bitmap so the cache never holds the source file open.
    private static Bitmap LoadIndependentBitmap(string path)
    {
        byte[] bytes = File.ReadAllBytes(path);
        using var stream = new MemoryStream(bytes, writable: false);
        using var raw = new Bitmap(stream);
        var copy = new Bitmap(raw.Width, raw.Height, PixelFormat.Format24bppRgb);
        var src = raw.LockBits(new Rectangle(0, 0, raw.Width, raw.Height), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
        var dst = copy.LockBits(new Rectangle(0, 0, copy.Width, copy.Height), ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
        try
        {
            int rowBytes = Math.Abs(src.Stride);
            byte[] row = new byte[rowBytes];
            for (int y = 0; y < raw.Height; y++)
            {
                Marshal.Copy(IntPtr.Add(src.Scan0, y * src.Stride), row, 0, rowBytes);
                Marshal.Copy(row, 0, IntPtr.Add(dst.Scan0, y * dst.Stride), rowBytes);
            }
        }
        finally
        {
            raw.UnlockBits(src);
            copy.UnlockBits(dst);
        }
        return copy;
    }

    private static Bitmap GetSourceBitmap(string path)
    {
        var info = new FileInfo(path);
        var created = info.CreationTimeUtc;
        var write = info.LastWriteTimeUtc;
        var length = info.Length;
        lock (SourceLock)
        {
            if (_sourceBitmap != null && _sourcePath == path && _sourceCreated == created && _sourceWrite == write && _sourceLength == length)
                return _sourceBitmap;
            var next = LoadIndependentBitmap(path);
            _sourceBitmap?.Dispose();
            _sourceBitmap = next;
            _sourcePath = path;
            _sourceCreated = created;
            _sourceWrite = write;
            _sourceLength = length;
            return _sourceBitmap;
        }
    }

    private static Bitmap CopyWithPadding(Bitmap source, int rx, int ry, int rw, int rh, int pad)
    {
        int width = rw + pad * 2, height = rh + pad * 2;
        var canvas = new Bitmap(width, height, PixelFormat.Format24bppRgb);
        var dst = canvas.LockBits(new Rectangle(0, 0, width, height), ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
        var src = source.LockBits(new Rectangle(rx, ry, rw, rh), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
        try
        {
            int dstStride = dst.Stride, srcStride = src.Stride;
            int dstRowBytes = Math.Abs(dstStride);
            byte[] zeros = new byte[dstRowBytes];
            for (int y = 0; y < height; y++)
                Marshal.Copy(zeros, 0, IntPtr.Add(dst.Scan0, y * dstStride), dstRowBytes);
            byte[] row = new byte[rw * 3];
            for (int y = 0; y < rh; y++)
            {
                Marshal.Copy(IntPtr.Add(src.Scan0, y * srcStride), row, 0, rw * 3);
                Marshal.Copy(row, 0, IntPtr.Add(dst.Scan0, (y + pad) * dstStride + pad * 3), rw * 3);
            }
        }
        finally
        {
            source.UnlockBits(src);
            canvas.UnlockBits(dst);
        }
        return canvas;
    }

    private static Bitmap BuildCanvas(Bitmap source, int rx, int ry, int rw, int rh, int sw, int sh,
        int pad, double scale, bool grayscale, bool contrast)
    {
        if (Math.Abs(scale - 1) <= 0.001 && !grayscale && !contrast)
            return CopyWithPadding(source, rx, ry, rw, rh, pad);

        using var cropped = source.Clone(new Rectangle(rx, ry, rw, rh), PixelFormat.Format24bppRgb);
        var canvas = new Bitmap(sw + pad * 2, sh + pad * 2, PixelFormat.Format24bppRgb);
        using (var g = Graphics.FromImage(canvas))
        {
            g.Clear(Color.Black);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            if (grayscale)
            {
                using var attrs = new ImageAttributes();
                attrs.SetColorMatrix(new ColorMatrix(new[]
                {
                    new[] { 0.299f, 0.299f, 0.299f, 0f, 0f },
                    new[] { 0.587f, 0.587f, 0.587f, 0f, 0f },
                    new[] { 0.114f, 0.114f, 0.114f, 0f, 0f },
                    new[] { 0f, 0f, 0f, 1f, 0f },
                    new[] { 0f, 0f, 0f, 0f, 1f },
                }));
                g.DrawImage(cropped, new Rectangle(pad, pad, sw, sh), 0, 0, rw, rh, GraphicsUnit.Pixel, attrs);
            }
            else
            {
                g.DrawImage(cropped, new Rectangle(pad, pad, sw, sh), 0, 0, rw, rh, GraphicsUnit.Pixel);
            }
        }
        if (contrast) ApplyAutoContrast(canvas);
        return canvas;
    }

    public static Dictionary<string, object?> Recognize(Dictionary<string, object?> args)
    {
        string path = Path.GetFullPath(Args.Str(args, "image"));
        string lang = NormalizeLanguage(Args.Optional(args, "lang") ?? "zh-Hans-CN");
        var roi = Args.Roi(Args.Optional(args, "roi") ?? "0,0,1,1");
        int pad = Math.Clamp(Args.Int(args, "pad", 0), 0, 240);
        double scale = Math.Clamp(Args.Double(args, "scale", 1), 1, 3);
        bool grayscale = Args.Bool(args, "grayscale", false);
        bool contrast = Args.Bool(args, "contrast", false);
        return RecognizeAsync(path, lang, roi, pad, scale, grayscale, contrast).GetAwaiter().GetResult();
    }

    private static string NormalizeLanguage(string language)
    {
        string l = language.Trim().Replace('_', '-').ToLowerInvariant();
        if (l.StartsWith("zh")) return "zh-Hans-CN";
        if (l.StartsWith("en")) return "en-US";
        return language;
    }

    private static async Task<Dictionary<string, object?>> RecognizeAsync(string path, string languageTag, double[] roi,
        int pad, double scale, bool grayscale, bool contrast)
    {
        if (!File.Exists(path)) throw new HelperException("file_missing", "OCR image is missing");
        string? tempPath = null;
        string inputPath = path;
        int rx, ry, rw, rh, fullWidth, fullHeight;
        var bitmap = GetSourceBitmap(path);
        {
            fullWidth = bitmap.Width;
            fullHeight = bitmap.Height;
            rw = (int)Math.Round(roi[2] * bitmap.Width);
            rh = (int)Math.Round(roi[3] * bitmap.Height);
            rx = Math.Clamp((int)Math.Floor(roi[0] * bitmap.Width), 0, bitmap.Width - 1);
            ry = Math.Clamp((int)Math.Floor(roi[1] * bitmap.Height), 0, bitmap.Height - 1);
            rw = Math.Clamp(rw, 1, bitmap.Width - rx);
            rh = Math.Clamp(rh, 1, bitmap.Height - ry);
            if (rw < 5 || rh < 5) throw new HelperException("bad_argument", "OCR region is too small");
            bool process = rw != bitmap.Width || rh != bitmap.Height || pad > 0 || Math.Abs(scale - 1) > 0.001 || grayscale || contrast;
            if (process)
            {
                // WinRT BitmapDecoder's Bounds+ScaledWidth dropped lines for sub-regions on this
                // machine. Crop/scale/pad with GDI+ first; black padding also keeps the Windows
                // recognizer from ignoring short right-aligned values such as "B-".
                tempPath = Path.Combine(Path.GetTempPath(), $"ps5-loop-helper-ocr-{Guid.NewGuid():N}.png");
                int sw = (int)Math.Round(rw * scale), sh = (int)Math.Round(rh * scale);
                using var canvas = BuildCanvas(bitmap, rx, ry, rw, rh, sw, sh, pad, scale, grayscale, contrast);
                canvas.Save(tempPath, ImageFormat.Png);
                inputPath = tempPath;
            }
        }
        try
        {
            var file = await StorageFile.GetFileFromPathAsync(inputPath);
            using var stream = await file.OpenAsync(FileAccessMode.Read);
            var decoder = await BitmapDecoder.CreateAsync(stream);
            using var software = await decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied);
            var engine = CreateEngine(languageTag);
            if (engine == null) throw new HelperException("ocr_language_unavailable", $"No Windows OCR language pack is installed for {languageTag}");
            var result = await engine.RecognizeAsync(software);
            var lines = new List<Dictionary<string, object?>>();
            var plain = new List<string>();
            foreach (var line in result.Lines)
            {
                var words = line.Words.ToList();
                if (words.Count == 0) continue;
                double x1 = words.Min(w => w.BoundingRect.X), y1 = words.Min(w => w.BoundingRect.Y);
                double x2 = words.Max(w => w.BoundingRect.X + w.BoundingRect.Width);
                double y2 = words.Max(w => w.BoundingRect.Y + w.BoundingRect.Height);
                // Map from the padded/scaled OCR copy back to original image pixels.
                double ox = rx + (x1 - pad) / scale, oy = ry + (y1 - pad) / scale;
                double ow = (x2 - x1) / scale, oh = (y2 - y1) / scale;
                lines.Add(new Dictionary<string, object?>
                {
                    ["text"] = line.Text,
                    ["bounds"] = new[] { Math.Round(ox, 1), Math.Round(oy, 1), Math.Round(ow, 1), Math.Round(oh, 1) },
                });
                plain.Add(line.Text);
            }
            return new Dictionary<string, object?>
            {
                ["text"] = string.Join("\n", plain),
                ["lines"] = lines,
                ["language"] = languageTag,
                ["imageWidth"] = fullWidth,
                ["imageHeight"] = fullHeight,
                ["region"] = new[] { rx, ry, rw, rh },
                ["regionNorm"] = roi,
                ["scale"] = scale, ["pad"] = pad,
                ["textAngle"] = result.TextAngle,
            };
        }
        finally
        {
            if (tempPath != null)
            {
                try { File.Delete(tempPath); } catch { }
            }
        }
    }

    private static void ApplyAutoContrast(Bitmap bitmap)
    {
        var data = bitmap.LockBits(new Rectangle(0, 0, bitmap.Width, bitmap.Height), ImageLockMode.ReadWrite, PixelFormat.Format24bppRgb);
        try
        {
            int stride = data.Stride, width = bitmap.Width, height = bitmap.Height;
            var row = new byte[Math.Abs(stride)];
            int min = 255, max = 0;
            for (int y = 0; y < height; y++)
            {
                Marshal.Copy(IntPtr.Add(data.Scan0, y * stride), row, 0, Math.Abs(stride));
                for (int x = 0; x < width; x++)
                {
                    int v = row[x * 3];
                    if (v > 8 && v < min) min = v;
                    if (v < 247 && v > max) max = v;
                }
            }
            if (max - min < 10) return;
            double gain = 255.0 / (max - min);
            for (int y = 0; y < height; y++)
            {
                Marshal.Copy(IntPtr.Add(data.Scan0, y * stride), row, 0, Math.Abs(stride));
                for (int x = 0; x < width; x++)
                {
                    int v = (int)Math.Clamp((row[x * 3] - min) * gain, 0, 255);
                    row[x * 3] = row[x * 3 + 1] = row[x * 3 + 2] = (byte)v;
                }
                Marshal.Copy(row, 0, IntPtr.Add(data.Scan0, y * stride), Math.Abs(stride));
            }
        }
        finally { bitmap.UnlockBits(data); }
    }

    private static OcrEngine? CreateEngine(string languageTag)
    {
        lock (EngineCache)
        {
            if (EngineCache.TryGetValue(languageTag, out var cached)) return cached;
            var created = CreateEngineCore(languageTag);
            EngineCache[languageTag] = created;
            return created;
        }
    }

    private static OcrEngine? CreateEngineCore(string languageTag)
    {
        try
        {
            var language = new Windows.Globalization.Language(languageTag);
            var engine = OcrEngine.TryCreateFromLanguage(language);
            if (engine != null) return engine;
        }
        catch { }
        foreach (var language in OcrEngine.AvailableRecognizerLanguages)
        {
            if (language.LanguageTag.StartsWith(languageTag.Split('-')[0], StringComparison.OrdinalIgnoreCase))
            {
                var engine = OcrEngine.TryCreateFromLanguage(language);
                if (engine != null) return engine;
            }
        }
        return OcrEngine.TryCreateFromUserProfileLanguages();
    }
}
