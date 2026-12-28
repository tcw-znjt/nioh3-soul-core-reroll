using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Threading;

namespace Ps5LoopHelper;

internal static class Program
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        WriteIndented = false,
    };

    [STAThread]
    public static int Main(string[] args)
    {
        // Must run before any window is inspected: PeaSyo4Desk is per-monitor DPI aware
        // (200% scaling here), so without this the helper sees virtualized bounds and only
        // the top-left quadrant in PrintWindow captures. Also applies to `serve` mode.
        NativeMethods.EnablePerMonitorDpiAwareness();
        Console.OutputEncoding = new UTF8Encoding(false);
        Console.InputEncoding = new UTF8Encoding(false);
        if (args.Length == 0) return WriteFatal("missing_command", "Use: Ps5LoopHelper serve | <command> [--key value]");
        if (args[0] == "serve") return Serve();
        try
        {
            string command = args[0];
            var parameters = ParseCli(args.Skip(1).ToArray());
            var result = Commands.Execute(command, parameters);
            WriteResponse(new Dictionary<string, object?> { ["ok"] = true, ["command"] = command, ["result"] = result });
            return 0;
        }
        catch (HelperException ex)
        {
            WriteResponse(new Dictionary<string, object?> { ["ok"] = false, ["error"] = new Dictionary<string, object?> { ["code"] = ex.Code, ["message"] = ex.Message } });
            return 2;
        }
        catch (Exception ex)
        {
            WriteResponse(new Dictionary<string, object?> { ["ok"] = false, ["error"] = new Dictionary<string, object?> { ["code"] = "internal_error", ["message"] = ex.Message } });
            return 1;
        }
    }

    private static int Serve()
    {
        string? line;
        while ((line = Console.ReadLine()) != null)
        {
            if (string.IsNullOrWhiteSpace(line)) continue;
            object? id = null;
            try
            {
                using var doc = JsonDocument.Parse(line);
                var root = doc.RootElement;
                if (root.TryGetProperty("id", out var idElement)) id = ToClr(idElement);
                string command = root.TryGetProperty("cmd", out var cmdElement) ? cmdElement.GetString() ?? "" : "";
                var args = new Dictionary<string, object?>(StringComparer.Ordinal);
                if (root.TryGetProperty("args", out var argsElement) && argsElement.ValueKind == JsonValueKind.Object)
                    foreach (var prop in argsElement.EnumerateObject()) args[prop.Name] = ToClr(prop.Value);
                if (command == "shutdown") { WriteResponse(new Dictionary<string, object?> { ["id"] = id, ["ok"] = true, ["result"] = new Dictionary<string, object?> { ["bye"] = true } }); break; }
                if (command == "notify")
                {
                    SpawnNotify(args);
                    WriteResponse(new Dictionary<string, object?> { ["id"] = id, ["ok"] = true, ["result"] = new Dictionary<string, object?> { ["queued"] = true } });
                    continue;
                }
                var result = Commands.Execute(command, args);
                WriteResponse(new Dictionary<string, object?> { ["id"] = id, ["ok"] = true, ["result"] = result });
            }
            catch (HelperException ex)
            {
                WriteResponse(new Dictionary<string, object?> { ["id"] = id, ["ok"] = false, ["error"] = new Dictionary<string, object?> { ["code"] = ex.Code, ["message"] = ex.Message } });
            }
            catch (Exception ex)
            {
                WriteResponse(new Dictionary<string, object?> { ["id"] = id, ["ok"] = false, ["error"] = new Dictionary<string, object?> { ["code"] = "internal_error", ["message"] = ex.Message } });
            }
        }
        return 0;
    }

    private static void SpawnNotify(Dictionary<string, object?> args)
    {
        string exe = Environment.ProcessPath ?? throw new InvalidOperationException("Cannot resolve helper executable path");
        var start = new ProcessStartInfo
        {
            FileName = exe,
            UseShellExecute = false,
            CreateNoWindow = true,
            WorkingDirectory = AppContext.BaseDirectory,
        };
        start.ArgumentList.Add("notify");
        Add(start, "title", Args.Str(args, "title", "PS5 自动检测"));
        Add(start, "message", Args.Str(args, "message", "检测已完成"));
        Add(start, "kind", Args.Optional(args, "kind") ?? "info");
        try { Process.Start(start); } catch { }
    }

    private static void Add(ProcessStartInfo start, string key, string value)
    {
        start.ArgumentList.Add("--" + key);
        start.ArgumentList.Add(value);
    }

    private static Dictionary<string, object?> ParseCli(string[] argv)
    {
        var parameters = new Dictionary<string, object?>(StringComparer.Ordinal);
        for (int i = 0; i < argv.Length; i++)
        {
            string token = argv[i];
            if (!token.StartsWith("--", StringComparison.Ordinal)) throw new HelperException("bad_argument", $"Unexpected argument: {token}");
            string key = token[2..];
            if (key.Length == 0) throw new HelperException("bad_argument", "Empty option name");
            if (i + 1 < argv.Length && !argv[i + 1].StartsWith("--", StringComparison.Ordinal))
            {
                string value = argv[++i];
                if (bool.TryParse(value, out bool b)) parameters[key] = b;
                else if (long.TryParse(value, out long l)) parameters[key] = l;
                else parameters[key] = value;
            }
            else parameters[key] = true;
        }
        return parameters;
    }

    private static object? ToClr(JsonElement value)
    {
        switch (value.ValueKind)
        {
            case JsonValueKind.String: return value.GetString();
            case JsonValueKind.Number: return value.TryGetInt64(out long l) ? l : value.GetDouble();
            case JsonValueKind.True: return true;
            case JsonValueKind.False: return false;
            case JsonValueKind.Null: return null;
            case JsonValueKind.Object:
                var obj = new Dictionary<string, object?>(StringComparer.Ordinal);
                foreach (var p in value.EnumerateObject()) obj[p.Name] = ToClr(p.Value);
                return obj;
            default: return value.GetRawText();
        }
    }

    private static void WriteResponse(Dictionary<string, object?> value)
    {
        Console.Out.WriteLine(JsonSerializer.Serialize(value, JsonOptions));
        Console.Out.Flush();
    }

    private static int WriteFatal(string code, string message)
    {
        WriteResponse(new Dictionary<string, object?> { ["ok"] = false, ["error"] = new Dictionary<string, object?> { ["code"] = code, ["message"] = message } });
        return 2;
    }
}
