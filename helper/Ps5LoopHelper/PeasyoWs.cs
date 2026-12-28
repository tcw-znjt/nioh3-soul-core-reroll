using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace Ps5LoopHelper;

/// <summary>
/// Sends PlayStation Cross to a running PeaSyo4Desk stream without stealing
/// focus. PeaSyo exposes a local WebSocket server for its own stream page
/// (ws://127.0.0.1:&lt;session-port&gt;/stream) which accepts
/// {"type":"control_button","button":"cross","pressed":true|false}. The
/// main process applies the button to the active controller state, so no
/// keyboard mapping, Raw Input or foreground window is involved.
/// </summary>
internal static class PeasyoWs
{
    private const string ProcessName = "PeaSyo4Desk";
    private const string StreamPath = "/stream";
    private const uint LoopbackAddr = 0x0100007Fu; // 127.0.0.1 in network order

    private const int AF_INET = 2;
    private const int TCP_TABLE_OWNER_PID_LISTENER = 3;

    [StructLayout(LayoutKind.Sequential)]
    private struct MIB_TCPROW_OWNER_PID
    {
        public uint State;
        public uint LocalAddr;
        public uint LocalPort;
        public uint RemoteAddr;
        public uint RemotePort;
        public uint OwningPid;
    }

    [DllImport("iphlpapi.dll", SetLastError = true)]
    private static extern uint GetExtendedTcpTable(
        IntPtr pTcpTable, ref int dwOutBufLen, bool sort, int ipVersion, int tblClass, uint reserved);

    public sealed record Candidate(int Pid, int Port);

    private static List<Candidate> DiscoverCandidates(int? requestedPort)
    {
        if (requestedPort.HasValue)
        {
            if (requestedPort.Value < 1 || requestedPort.Value > 65535)
                throw new HelperException("bad_argument", "port must be 1..65535");
            return new List<Candidate> { new(0, requestedPort.Value) };
        }

        var processes = Process.GetProcessesByName(ProcessName);
        var pids = new HashSet<int>();
        try
        {
            foreach (var process in processes) pids.Add(process.Id);
        }
        finally
        {
            foreach (var process in processes) process.Dispose();
        }
        if (pids.Count == 0) return new List<Candidate>();

        var result = new List<Candidate>();
        int size = 0;
        uint status = GetExtendedTcpTable(IntPtr.Zero, ref size, false, AF_INET, TCP_TABLE_OWNER_PID_LISTENER, 0);
        if (status != 122 && status != 0)
            throw new HelperException("tcp_table_failed", $"GetExtendedTcpTable failed (win32 error {status})");
        if (size <= 0) return result;

        IntPtr buffer = Marshal.AllocHGlobal(size);
        try
        {
            status = GetExtendedTcpTable(buffer, ref size, false, AF_INET, TCP_TABLE_OWNER_PID_LISTENER, 0);
            if (status != 0)
                throw new HelperException("tcp_table_failed", $"GetExtendedTcpTable failed (win32 error {status})");
            int count = Marshal.ReadInt32(buffer);
            int rowSize = Marshal.SizeOf<MIB_TCPROW_OWNER_PID>();
            IntPtr row = IntPtr.Add(buffer, 4);
            for (int i = 0; i < count; i++)
            {
                var entry = Marshal.PtrToStructure<MIB_TCPROW_OWNER_PID>(row);
                row = IntPtr.Add(row, rowSize);
                if (!pids.Contains((int)entry.OwningPid)) continue;
                // PeaSyo's stream server binds 127.0.0.1. Be tolerant of a wildcard
                // bind as well; connecting to 127.0.0.1 still reaches it.
                if (entry.LocalAddr != LoopbackAddr && entry.LocalAddr != 0) continue;
                int port = (int)(((entry.LocalPort & 0xFF) << 8) | ((entry.LocalPort >> 8) & 0xFF));
                if (port <= 0 || port > 65535) continue;
                result.Add(new Candidate((int)entry.OwningPid, port));
            }
        }
        finally
        {
            Marshal.FreeHGlobal(buffer);
        }

        return result
            .GroupBy(candidate => candidate.Port)
            .Select(group => group.OrderBy(candidate => candidate.Pid).First())
            .OrderBy(candidate => candidate.Port)
            .ToList();
    }

    private static int? RequestedPort(Dictionary<string, object?> args)
    {
        string? raw = Args.Optional(args, "port");
        if (string.IsNullOrWhiteSpace(raw)) return null;
        if (!int.TryParse(raw, out int port))
            throw new HelperException("bad_argument", "port must be an integer");
        return port;
    }

    public static Dictionary<string, object?> Info(Dictionary<string, object?> args)
    {
        var candidates = DiscoverCandidates(RequestedPort(args));
        return new Dictionary<string, object?>
        {
            ["available"] = candidates.Count > 0,
            ["process"] = ProcessName,
            ["sessions"] = candidates.Select(candidate => new Dictionary<string, object?>
            {
                ["pid"] = candidate.Pid,
                ["port"] = candidate.Port,
                ["url"] = $"ws://127.0.0.1:{candidate.Port}{StreamPath}",
            }).ToList(),
        };
    }

    public static Dictionary<string, object?> Probe(Dictionary<string, object?> args)
    {
        int? requestedPort = RequestedPort(args);
        var candidates = DiscoverCandidates(requestedPort);
        var failures = new List<Dictionary<string, object?>>();
        foreach (var candidate in candidates)
        {
            try
            {
                ProbeAsync(candidate.Port, 900).GetAwaiter().GetResult();
                return new Dictionary<string, object?>
                {
                    ["ready"] = true,
                    ["pid"] = candidate.Pid,
                    ["port"] = candidate.Port,
                    ["url"] = $"ws://127.0.0.1:{candidate.Port}{StreamPath}",
                };
            }
            catch (Exception ex)
            {
                failures.Add(new Dictionary<string, object?>
                {
                    ["pid"] = candidate.Pid,
                    ["port"] = candidate.Port,
                    ["error"] = ex is OperationCanceledException ? "timeout" : ex.Message,
                });
            }
        }
        return new Dictionary<string, object?>
        {
            ["ready"] = false,
            ["reason"] = candidates.Count == 0 ? "no_session" : "handshake_failed",
            ["sessions"] = candidates.Select(candidate => new Dictionary<string, object?>
            {
                ["pid"] = candidate.Pid,
                ["port"] = candidate.Port,
            }).ToList(),
            ["attempts"] = failures,
        };
    }

    public static Dictionary<string, object?> Press(Dictionary<string, object?> args)
    {
        string button = Args.Str(args, "button", "cross").Trim().ToLowerInvariant();
        if (button != "cross")
            throw new HelperException("bad_argument", "Only the cross button is supported by this helper");
        int holdMs = Math.Clamp(Args.Int(args, "holdMs", 80), 10, 2000);
        int? requestedPort = RequestedPort(args);
        var candidates = DiscoverCandidates(requestedPort);
        if (candidates.Count == 0)
        {
            throw new HelperException(
                "peasyo_session_missing",
                "未找到 PeaSyo 的本地串流控制会话。请先在 PeaSyo4Desk 开始串流，并确认游戏画面已显示。");
        }

        var failures = new List<string>();
        foreach (var candidate in candidates)
        {
            try
            {
                PressAsync(candidate.Port, button, holdMs).GetAwaiter().GetResult();
                return new Dictionary<string, object?>
                {
                    ["pressed"] = true,
                    ["button"] = button,
                    ["holdMs"] = holdMs,
                    ["pid"] = candidate.Pid,
                    ["port"] = candidate.Port,
                    ["url"] = $"ws://127.0.0.1:{candidate.Port}{StreamPath}",
                    ["foregroundRequired"] = false,
                };
            }
            catch (Exception ex)
            {
                failures.Add($"port {candidate.Port}: {ex.Message}");
            }
        }
        throw new HelperException(
            "peasyo_ws_failed",
            $"无法通过 PeaSyo 本地 WebSocket 发送 ×：{string.Join("; ", failures)}。请确认 PeaSyo 仍在串流；若 PeaSyo 版本已更改协议，可关闭后台模式改用前台键盘映射。");
    }

    private static Uri StreamUri(int port) => new($"ws://127.0.0.1:{port}{StreamPath}");

    private static async Task<ClientWebSocket> ConnectAsync(int port, int timeoutMs)
    {
        var socket = new ClientWebSocket();
        socket.Options.KeepAliveInterval = TimeSpan.FromSeconds(20);
        using var timeout = new CancellationTokenSource(timeoutMs);
        try
        {
            await socket.ConnectAsync(StreamUri(port), timeout.Token).ConfigureAwait(false);
            return socket;
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    }

    private static async Task ProbeAsync(int port, int timeoutMs)
    {
        using var socket = await ConnectAsync(port, timeoutMs).ConfigureAwait(false);
        using var timeout = new CancellationTokenSource(timeoutMs + 400);
        try
        {
            await SendJsonAsync(socket, "{\"type\":\"ping\"}", timeout.Token).ConfigureAwait(false);
            await WaitForPongAsync(socket, timeout.Token).ConfigureAwait(false);
            await CloseQuietlyAsync(socket).ConfigureAwait(false);
        }
        catch
        {
            socket.Abort();
            throw;
        }
    }

    private static async Task PressAsync(int port, string button, int holdMs)
    {
        using var socket = await ConnectAsync(port, 1000).ConfigureAwait(false);
        using var timeout = new CancellationTokenSource(2500);
        string down = $"{{\"type\":\"control_button\",\"button\":\"{button}\",\"pressed\":true}}";
        string up = $"{{\"type\":\"control_button\",\"button\":\"{button}\",\"pressed\":false}}";
        try
        {
            await SendJsonAsync(socket, "{\"type\":\"ping\"}", timeout.Token).ConfigureAwait(false);
            await WaitForPongAsync(socket, timeout.Token).ConfigureAwait(false);
            await SendJsonAsync(socket, down, timeout.Token).ConfigureAwait(false);
            await Task.Delay(holdMs, timeout.Token).ConfigureAwait(false);
            await SendJsonAsync(socket, up, timeout.Token).ConfigureAwait(false);
            // Give the main process a moment to consume the release before the
            // normal close. Closing the socket also releases held buttons on its side.
            await Task.Delay(40, timeout.Token).ConfigureAwait(false);
            await CloseQuietlyAsync(socket).ConfigureAwait(false);
        }
        catch
        {
            try
            {
                using var releaseTimeout = new CancellationTokenSource(300);
                await SendJsonAsync(socket, up, releaseTimeout.Token).ConfigureAwait(false);
            }
            catch { }
            try { socket.Abort(); } catch { }
            throw;
        }
    }

    private static async Task SendJsonAsync(ClientWebSocket socket, string json, CancellationToken token)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(json);
        await socket.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, token).ConfigureAwait(false);
    }

    private static async Task WaitForPongAsync(ClientWebSocket socket, CancellationToken token)
    {
        byte[] buffer = new byte[32 * 1024];
        using var text = new MemoryStream();
        while (true)
        {
            var result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), token).ConfigureAwait(false);
            if (result.MessageType == WebSocketMessageType.Close)
                throw new WebSocketException("PeaSyo closed the WebSocket before answering");
            if (result.MessageType == WebSocketMessageType.Text)
            {
                text.Write(buffer, 0, result.Count);
                if (result.EndOfMessage)
                {
                    string message = Encoding.UTF8.GetString(text.ToArray());
                    text.SetLength(0);
                    try
                    {
                        using var doc = JsonDocument.Parse(message);
                        if (doc.RootElement.TryGetProperty("type", out var type) && type.GetString() == "pong")
                            return;
                    }
                    catch (JsonException) { }
                }
            }
            // Binary video frames are ignored; they can be large and numerous,
            // so keep draining until the pong text arrives or the timeout fires.
        }
    }

    private static async Task CloseQuietlyAsync(ClientWebSocket socket)
    {
        try
        {
            if (socket.State == WebSocketState.Open || socket.State == WebSocketState.CloseReceived)
            {
                using var timeout = new CancellationTokenSource(300);
                await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "done", timeout.Token).ConfigureAwait(false);
            }
        }
        catch { }
    }
}
