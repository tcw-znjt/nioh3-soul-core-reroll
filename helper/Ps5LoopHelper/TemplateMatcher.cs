using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

namespace Ps5LoopHelper;

internal sealed class GrayImage
{
    public readonly int Width, Height;
    public readonly byte[] Pixels;
    public GrayImage(int width, int height, byte[] pixels) { Width = width; Height = height; Pixels = pixels; }
}

internal static class TemplateMatcher
{
    private sealed class MatchResult { public double Score = -1; public int X = -1, Y = -1; }

    public static Dictionary<string, object?> Match(Dictionary<string, object?> args)
    {
        string imagePath = Path.GetFullPath(Args.Str(args, "image"));
        string templatePath = Path.GetFullPath(Args.Str(args, "template"));
        var roi = Args.Roi(Args.Optional(args, "roi") ?? "0,0,1,1");
        double threshold = Math.Clamp(Args.Double(args, "threshold", 0.86), 0.01, 0.9999);
        int refW = Args.Int(args, "refWidth", 0), refH = Args.Int(args, "refHeight", 0);
        if (!File.Exists(imagePath)) throw new HelperException("file_missing", "Match image is missing");
        if (!File.Exists(templatePath)) throw new HelperException("file_missing", "Target template image is missing");

        using var currentBitmap = new Bitmap(imagePath);
        using var templateBitmapOriginal = new Bitmap(templatePath);
        Bitmap templateBitmap = templateBitmapOriginal;
        double templateScale = 1.0;
        try
        {
            if (refW > 0 && refH > 0)
            {
                double sx = currentBitmap.Width / (double)refW;
                double sy = currentBitmap.Height / (double)refH;
                templateScale = Math.Clamp((sx + sy) / 2.0, 0.25, 4.0);
                if (Math.Abs(templateScale - 1.0) > 0.01)
                {
                    int nw = Math.Max(8, (int)Math.Round(templateBitmapOriginal.Width * templateScale));
                    int nh = Math.Max(8, (int)Math.Round(templateBitmapOriginal.Height * templateScale));
                    templateBitmap = new Bitmap(nw, nh, PixelFormat.Format32bppArgb);
                    using var g = Graphics.FromImage(templateBitmap);
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.DrawImage(templateBitmapOriginal, new Rectangle(0, 0, nw, nh));
                }
            }

            var full = ToGray(currentBitmap);
            var template = ToGray(templateBitmap);
            int sxPx = Math.Clamp((int)Math.Floor(roi[0] * full.Width), 0, full.Width - 1);
            int syPx = Math.Clamp((int)Math.Floor(roi[1] * full.Height), 0, full.Height - 1);
            int sw = Math.Clamp((int)Math.Round(roi[2] * full.Width), 1, full.Width - sxPx);
            int sh = Math.Clamp((int)Math.Round(roi[3] * full.Height), 1, full.Height - syPx);
            var result = new Dictionary<string, object?>
            {
                ["matched"] = false, ["score"] = 0.0, ["threshold"] = threshold,
                ["imageWidth"] = full.Width, ["imageHeight"] = full.Height,
                ["templateWidth"] = template.Width, ["templateHeight"] = template.Height,
                ["templateScale"] = Math.Round(templateScale, 4),
                ["searchBoundsNorm"] = new[] { roi[0], roi[1], roi[2], roi[3] },
                ["searchBounds"] = new[] { sxPx, syPx, sw, sh },
            };
            if (template.Width > sw || template.Height > sh)
            {
                result["reason"] = "template_larger_than_search_region";
                result["detail"] = $"目标图片为 {template.Width}×{template.Height}，大于检测区域 {sw}×{sh}；请扩大检测区域或不设置区域。";
                return result;
            }

            int ds = ChooseDownscale(template.Width, template.Height);
            MatchResult best;
            if (ds > 1)
            {
                var coarseFull = Downsample(full, ds);
                var coarseTemplate = Downsample(template, ds);
                var coarse = BestNcc(coarseFull, coarseTemplate,
                    sxPx / ds, syPx / ds, (sxPx + sw) / ds + 1, (syPx + sh) / ds + 1);
                if (coarse.X < 0) { result["reason"] = "no_candidate"; return result; }
                // Refine at native resolution around the coarse peak (downsampling introduces
                // up to one downsampled pixel of positional drift).
                int margin = ds + 2;
                int rx = Math.Max(sxPx, coarse.X * ds - margin);
                int ry = Math.Max(syPx, coarse.Y * ds - margin);
                int rw = Math.Min(sxPx + sw, (coarse.X + coarseTemplate.Width) * ds + margin) - rx;
                int rh = Math.Min(syPx + sh, (coarse.Y + coarseTemplate.Height) * ds + margin) - ry;
                best = BestNcc(full, template, rx, ry, rx + rw, ry + rh);
                result["coarseScore"] = Math.Round(coarse.Score, 5);
                result["downscale"] = ds;
            }
            else
            {
                best = BestNcc(full, template, sxPx, syPx, sxPx + sw, syPx + sh);
                result["downscale"] = 1;
            }
            if (best.X < 0)
            {
                result["reason"] = "no_candidate";
                return result;
            }
            result["score"] = Math.Round(best.Score, 5);
            result["matched"] = best.Score >= threshold;
            result["bounds"] = new[] { best.X, best.Y, template.Width, template.Height };
            result["boundsNorm"] = new[]
            {
                Math.Round(best.X / (double)full.Width, 6),
                Math.Round(best.Y / (double)full.Height, 6),
                Math.Round(template.Width / (double)full.Width, 6),
                Math.Round(template.Height / (double)full.Height, 6),
            };
            return result;
        }
        finally
        {
            if (!ReferenceEquals(templateBitmap, templateBitmapOriginal)) templateBitmap.Dispose();
        }
    }

    private static int ChooseDownscale(int width, int height)
    {
        double area = width * (double)height;
        int ds = Math.Max(1, (int)Math.Ceiling(Math.Sqrt(area / 300.0)));
        while (ds > 1 && ((width / ds) < 4 || (height / ds) < 4)) ds--;
        return Math.Min(ds, Math.Max(1, Math.Min(width, height) / 2));
    }

    private static GrayImage Downsample(GrayImage source, int factor)
    {
        if (factor <= 1) return source;
        int w = source.Width / factor, h = source.Height / factor;
        var pixels = new byte[w * h];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                int sum = 0;
                for (int dy = 0; dy < factor; dy++)
                {
                    int row = (y * factor + dy) * source.Width + x * factor;
                    for (int dx = 0; dx < factor; dx++) sum += source.Pixels[row + dx];
                }
                pixels[y * w + x] = (byte)(sum / (factor * factor));
            }
        return new GrayImage(w, h, pixels);
    }

    private static MatchResult BestNcc(GrayImage search, GrayImage template, int regionX0, int regionY0, int regionX1, int regionY1)
    {
        var best = new MatchResult();
        int x0 = Math.Clamp(regionX0, 0, search.Width), y0 = Math.Clamp(regionY0, 0, search.Height);
        int x1 = Math.Clamp(regionX1, 0, search.Width), y1 = Math.Clamp(regionY1, 0, search.Height);
        int lastX = Math.Min(x1 - 1, search.Width - template.Width);
        int lastY = Math.Min(y1 - 1, search.Height - template.Height);
        if (lastX < x0 || lastY < y0) return best;
        int tw = template.Width, th = template.Height, n = tw * th;
        double tSum = 0, tSq = 0;
        for (int i = 0; i < template.Pixels.Length; i++) { double v = template.Pixels[i]; tSum += v; tSq += v * v; }
        double tMean = tSum / n;
        double tVar = tSq - n * tMean * tMean;
        if (tVar <= 1e-9) { best.Score = 0; best.X = x0; best.Y = y0; return best; }

        // Integral images over the search image give window sums and sums of squares O(1).
        int iw = search.Width + 1;
        var integral = new double[iw * (search.Height + 1)];
        var integralSq = new double[iw * (search.Height + 1)];
        for (int y = 0; y < search.Height; y++)
        {
            double row = 0, rowSq = 0;
            for (int x = 0; x < search.Width; x++)
            {
                double v = search.Pixels[y * search.Width + x];
                row += v; rowSq += v * v;
                integral[(y + 1) * iw + x + 1] = integral[y * iw + x + 1] + row;
                integralSq[(y + 1) * iw + x + 1] = integralSq[y * iw + x + 1] + rowSq;
            }
        }
        double tCenteredSq = tSq - tSum * tSum / n;
        for (int y = y0; y <= lastY; y++)
        {
            for (int x = x0; x <= lastX; x++)
            {
                int xb = x + tw, yb = y + th;
                double sI = integral[yb * iw + xb] - integral[y * iw + xb] - integral[yb * iw + x] + integral[y * iw + x];
                double sII = integralSq[yb * iw + xb] - integralSq[y * iw + xb] - integralSq[yb * iw + x] + integralSq[y * iw + x];
                double iCenteredSq = sII - sI * sI / n;
                if (iCenteredSq <= 1e-9) continue;
                double sIT = 0;
                for (int ty = 0; ty < th; ty++)
                {
                    int irow = (y + ty) * search.Width + x;
                    int trow = ty * tw;
                    for (int tx = 0; tx < tw; tx++) sIT += search.Pixels[irow + tx] * (double)template.Pixels[trow + tx];
                }
                double iCenteredT = sIT - sI * tSum / n;
                double score = iCenteredT / Math.Sqrt(iCenteredSq * tCenteredSq);
                if (score > best.Score) { best.Score = score; best.X = x; best.Y = y; }
            }
        }
        return best;
    }

    private static GrayImage ToGray(Bitmap source)
    {
        int w = source.Width, h = source.Height;
        using var rgb = new Bitmap(w, h, PixelFormat.Format24bppRgb);
        using (var g = Graphics.FromImage(rgb)) { g.DrawImageUnscaled(source, 0, 0); }
        var data = rgb.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
        try
        {
            var pixels = new byte[w * h];
            int stride = data.Stride;
            var row = new byte[Math.Abs(stride)];
            for (int y = 0; y < h; y++)
            {
                Marshal.Copy(IntPtr.Add(data.Scan0, y * stride), row, 0, Math.Abs(stride));
                for (int x = 0; x < w; x++)
                {
                    byte b = row[x * 3], g = row[x * 3 + 1], r = row[x * 3 + 2];
                    pixels[y * w + x] = (byte)((r * 77 + g * 150 + b * 29) >> 8);
                }
            }
            return new GrayImage(w, h, pixels);
        }
        finally { rgb.UnlockBits(data); }
    }
}
