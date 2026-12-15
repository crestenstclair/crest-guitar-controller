using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.FileProviders;

Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
var root = AppContext.BaseDirectory;
var profiles = JsonSerializer.Deserialize<Dictionary<string, Dictionary<string, string>>>(
    File.ReadAllText(Path.Combine(root, "bindings.json")))!;
var testHost = args.Contains("--test-host");
if (args.Contains("--check-viiper"))
{
    if (Process.GetProcessesByName("Wow").Length != 0) throw new InvalidOperationException("Run this offline check after exiting WoW.");
    using var probe = new ViiperPad();
    probe.Open();
    Console.WriteLine($"Windows enumerated neutral VIIPER Xbox controller on XInput slot {probe.Slot + 1}.");
    return;
}
using var shaman = new ShamanPad(testHost);
var gate = new Gate(profiles, testHost);
if (args.Contains("--test")) { gate.SelfTest(); return; }
if (args.Length == 2 && args[0] == "--detect") { HandTracker.CheckFiles(args[1]); return; }
if (args.Contains("--overlay-test")) { Overlay.SelfTest(); return; }
var shamanOnly = !testHost && args.Contains("--shaman");
var dynamicPort = testHost && args.Contains("--dynamic-port");
var address = dynamicPort ? "127.0.0.1:0" : testHost ? "127.0.0.1:49765" : shamanOnly ? "127.0.0.1:49767" : "127.0.0.1:49764";
var url = "http://" + address;
var landing = shamanOnly ? url + "/shaman.html" : url;
var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions
{
    Args = [],
    ContentRootPath = root
});
builder.WebHost.UseUrls(url);
builder.Logging.ClearProviders();
var app = builder.Build();
var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
var web = Path.Combine(root, "web");
app.Use(async (ctx, next) =>
{
    var req = ctx.Request;
    if (req.Host.Value != address ||
        (req.Headers.Origin.Count > 0 && req.Headers.Origin.ToString() != url) ||
        (req.Method != "GET" && (req.Method != "POST" || req.Headers.Origin.ToString() != url ||
                                  req.Headers["X-Crest"].ToString() != token)))
    {
        ctx.Response.StatusCode = 403; return;
    }
    ctx.Response.Headers["Content-Security-Policy"] =
        "default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
    ctx.Response.Headers["Cross-Origin-Resource-Policy"] = "same-origin";
    ctx.Response.Headers["Cache-Control"] = "no-store";
    ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
    await next();
});
var types = new FileExtensionContentTypeProvider();
types.Mappings[".mjs"] = "text/javascript";
app.UseStaticFiles(new StaticFileOptions { FileProvider = new PhysicalFileProvider(web), ContentTypeProvider = types });
app.MapGet("/", () => Results.File(Path.Combine(web, "index.html"), "text/html"));
app.MapGet("/identity", () => Results.Text("CrestGuitarController"));
app.MapGet("/config", () => new { token, profiles, windows = OperatingSystem.IsWindows(), keys = Gate.Keys });
app.MapGet("/state", () => gate.State());
app.MapGet("/shaman/state", () => shaman.State());
ShamanCalibration.Map(app, testHost);
if (testHost) app.MapGet("/shaman/mock-report", () => shaman.MockReport());
app.MapPost("/shaman/arm", () => shaman.Arm());
app.MapPost("/shaman/{key}/beat", (string key) => shaman.Heartbeat(key));
app.MapPost("/shaman/{key}/stop", (string key) => shaman.Stop(key));
app.MapPost("/shaman/{key}/tap/{seq:long}/{action}", (string key, long seq, string action) => shaman.Send(key,seq,action));
app.MapPost("/arm/{game}", (string game, Dictionary<string, string>? bindings) => gate.Arm(game, bindings));
app.MapPost("/overlay", (HudSettings settings) => gate.Update(settings));
app.MapPost("/preview", (HudSettings settings) => gate.Update(settings,previewOnly:true));
app.MapPost("/fretboard", (FretGuide guide) => guide.Valid()?Results.File(Fretboard.Png(guide),"image/png"):Results.BadRequest());
app.MapPost("/hide", () => gate.Hide());
app.MapPost("/stop", () => gate.Stop());
app.MapPost("/tap/{game}/{action}/{session}/{serial}", (string game, string action, string session, long serial, int? board) =>
    gate.Tap(game, action, session, serial, board));
app.MapPost("/quit", () =>
{
    gate.Hide();
    app.Lifetime.StopApplication();
    return Results.NoContent();
});
try { await app.StartAsync(); }
catch (IOException) when (!testHost && !args.Contains("--no-browser"))
{
    using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
    if (await client.GetStringAsync(url + "/identity") != "CrestGuitarController") throw;
    Process.Start(new ProcessStartInfo(landing) { UseShellExecute = true });
    return;
}
if (dynamicPort)
{
    // Use the actual bound port for the same strict Host and Origin checks.
    url = app.Urls.Single();
    address = new Uri(url).Authority;
}
if (!testHost && !shamanOnly) { gate.RestorePreview(); Overlay.Start(gate); _=TrainBridge.Train.Run(gate,app.Lifetime.ApplicationStopping); _=TrainBridge.Spire.Run(gate,app.Lifetime.ApplicationStopping); }
Console.WriteLine($"Crest Guitar Controller  |  {url}\nKeep this window open. Hold F8 to disarm. Ctrl+C to quit.");
if (!testHost && OperatingSystem.IsWindows() && !args.Contains("--no-browser"))
{
    try { Process.Start(new ProcessStartInfo(landing) { UseShellExecute = true }); }
    catch { Console.WriteLine("Open the address above in Edge or Chrome."); }
}
using var timer = new System.Threading.Timer(_ => gate.Check(), null, 0, 50);
using var padTimer = new System.Threading.Timer(_ => shaman.Tick(), null, 0, 25);
await app.WaitForShutdownAsync();

record Reply(bool ok, string message, string session = "", bool grid = false);
partial class Gate(Dictionary<string, Dictionary<string, string>> profiles, bool testHost)
{
    static readonly Dictionary<string, string> Games = new() { ["spire"] = "SlayTheSpire2", ["train"] = "MonsterTrain2" };
    static readonly Dictionary<string, ushort> Special = new()
    {
        ["Left"] = 37,
        ["Right"] = 39,
        ["Up"] = 38,
        ["Down"] = 40,
        ["Enter"] = 13,
        ["Esc"] = 27,
        ["PageUp"] = 33,
        ["PageDown"] = 34,
        ["Space"] = 32,
        ["Tab"] = 9,
        ["Home"] = 36,
        ["End"] = 35,
        ["Backspace"] = 8
    };
    static ushort Key(string name) => name.Length == 1 && (char.IsAsciiDigit(name[0]) || char.IsAsciiLetterUpper(name[0]))
        ? name[0] : Special.GetValueOrDefault(name);
    readonly object sync = new();
    string armed = "", nonce = "";
    long last, serial;
    nint lastInputWindow;
    static long Now => Environment.TickCount64;
    static bool Matches(string game, string foreground) => Games.TryGetValue(game, out var required)
        && string.Equals(required, foreground, StringComparison.OrdinalIgnoreCase);
    public Reply Arm(string game, Dictionary<string, string>? bindings = null)
    {
        lock (sync)
        {
            Stop();
            if (!Games.ContainsKey(game) || !profiles.ContainsKey(game) || !OperatingSystem.IsWindows())
                return new(false, "Rehearsal only");
            if (bindings != null && (bindings.Count != profiles[game].Count ||
                bindings.Any(kv => !profiles[game].ContainsKey(kv.Key) || string.IsNullOrEmpty(kv.Value) || Key(kv.Value) == 0)))
                return new(false, "Check the key bindings");
            if (hud?.Game != game || Now - lastUpdate > 4000) return new(false, "Start the guitar input first");
            mapping = new(bindings ?? profiles[game]);
            armed = game; last = Now - 200; serial = 0;
            nonce = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
            return new(true, "Switch to your game • hold F8 to stop", nonce);
        }
    }
    public Reply Stop()
    {
        lock (sync) { armed = nonce = ""; lastInputWindow = 0; grid.Clear(); return new(true, "Rehearsal"); }
    }
    public void Check()
    {
        lock (sync)
        {
            if (armed != "") CheckWindow(Native.GetForegroundWindow(), Native.Down(0x77));
        }
    }
    void CheckWindow(nint foreground, bool stopPressed)
    {
        if (stopPressed) { Stop(); return; }
        if (lastInputWindow == 0 || foreground == lastInputWindow) return;
        lastInputWindow = 0;
        grid.Clear();
    }
    public object State() { lock (sync) { Check(); return new { armed, focused = armed != "" && (testHost || target == Games[armed] + ".exe focused"), grid = grid.Count > 0, tracking, target, previewEnabled=preview!=null,
        battle=TrainBridge.Summary(TrainBridge.Train.Live), spireBattle=TrainBridge.Summary(TrainBridge.Spire.Live) }; } }
    public Reply Tap(string game, string action, string session, long seq, int? board=null)
    {
        lock (sync)
        {
            Check();
            if (!Permitted(armed, nonce, serial, game, session, seq, action)) return new(false, "Blocked");
            serial = seq;
            if (!InputFresh) return new(false, "Waiting for fresh guitar input");
            if (Now - last < 150) return new(false, "Too soon");
            try
            {
                if (testHost)
                {
                    last = Now;
                    if (action == "pointer") grid.Push(new Rectangle(0, 0, 1920, 1080));
                    else if (action is "exit" or "click" or "rightClick") grid.Clear();
                    return new(true, "Test only · " + mapping.GetValueOrDefault(action, action), grid: grid.Count > 0);
                }
                var window = Native.GetForegroundWindow();
                if (window == 0) return new(false, "Game is not active");
                Native.GetWindowThreadProcessId(window, out var pid);
                using var p = Process.GetProcessById((int)pid);
                if (!Matches(game, p.ProcessName)) return new(false, "Switch to the game first");
                lastInputWindow = window;
                if (new[] { 0x10, 0x11, 0x12, 0x5B, 0x5C, 0x77 }.Any(Native.Down)) return new(false, "Release modifiers");
                if (action == "pointer" || grid.Count > 0) return Pointer(window, action);
                int holdMs=48;
                if(game=="spire"){
                    var bridge=TrainBridge.Spire;
                    var live=bridge.Live;
                    if(live==null||live.Pid!=pid)return new(false,"Waiting for CrestSpire in Slay the Spire 2");
                    if(board!=live.Version)return new(false,"Screen changed · retry");
                    last=Now;
                    return bridge.Send(live,action);
                }
                if(game=="train" && (board!=null || TrainBridge.Train.Seen || action.StartsWith("card"))){
                    var live=TrainBridge.Train.Live;
                    if(live==null||live.Pid!=pid)return new(false,"Waiting for Monster Train 2 mod");
                    var state=live.State;
                    if(board!=live.Version)return new(false,"Battle changed · retry");
                    if(state.active&&!BattleAllows(state,action))return new(false,"Action unavailable in this battle state");
                    if(state.active&&action=="undo"){
                        if(!state.ready||state.undoMs<=0||!state.options.Any(o=>o.action=="undo"))return new(false,"Undo unavailable");
                        holdMs=Math.Clamp(state.undoMs,150,2500);
                    }
                    if(!state.active&&state.options.Length>0&&(action.StartsWith("card")||action is "up" or "down" or "confirm"||action=="cancel"&&state.menuSlot>0)){
                        last=Now;
                        return TrainBridge.Train.Send(live,action);
                    }
                    if(state.active && (state.slot>0 || action.StartsWith("card") || action is "confirm" or "higher" or "lower")){
                        if(!state.ready)return new(false,"Waiting for player turn");
                        last=Now;
                        return TrainBridge.Train.Send(live,action);
                    }
                    if(action.StartsWith("card"))return new(false,"No active battle hand");
                }
                var vk = Key(mapping[action]);
                if (Native.Down(vk) || Native.GetForegroundWindow() != window) return new(false, "Focus or key changed");
                last = Now;
                if (Native.Send(vk,window,holdMs)) return new(true, "Sent " + mapping[action]);
                Stop(); return new(false, "Windows rejected the tap • disarmed");
            }
            catch (ArgumentException) { return new(false, "Game window unavailable"); }
            catch (InvalidOperationException) { return new(false, "Game window unavailable"); }
            catch (System.ComponentModel.Win32Exception) { return new(false, "Game window unavailable"); }
        }
    }
    static bool BattleAllows(TrainState state,string action)
    {
        if(!state.ready)return false;
        if(action=="higher")return state.up;
        if(action=="lower")return state.down;
        if(state.slot>0)return action is "left" or "right" or "confirm" or "cancel";
        if(action.StartsWith("card"))return int.TryParse(action.AsSpan(4),out int n)&&n>0&&n<=state.cards.Length&&state.cards[n-1].reason=="";
        return state.options.Any(o=>o.action==action);
    }
    bool Permitted(string active, string expected, long previous, string game, string session, long seq, string action) =>
        Games.ContainsKey(game) && active == game && expected.Length > 0 && expected == session && seq > previous &&
        (grid.Count > 0 ? GridActions.Contains(action) : action == "pointer" ||
         profiles.TryGetValue(game, out var map) && map.TryGetValue(action, out var name) && Key(name) != 0);
    public void SelfTest()
    {
        static void Assert(bool value) { if (!value) throw new Exception("Gate assertion failed"); }
        Assert(Matches("spire", "slaythespire2") && Matches("train", "MonsterTrain2") && !Matches("train", "MonsterTrain"));
        Assert(!Matches("wow", "WowClassic") && !Matches("train", "notepad") && !Matches("spire", "SlayTheSpire2Helper"));
        Assert(Marshal.SizeOf<Native.Input>() == (IntPtr.Size == 8 ? 40 : 28));
        Assert(profiles.Values.All(m => m.Values.All(k => Key(k) != 0)));
        Assert(Key("Alt+F4") == 0 && Key("F8") == 0);
        Assert(Permitted("train", "x", 0, "train", "x", 1, "higher"));
        Assert(!Permitted("train", "x", 1, "train", "x", 1, "higher"));
        Assert(!Permitted("wow", "x", 0, "wow", "x", 1, "forward"));
        Assert(!Permitted("spire", "x", 0, "train", "x", 1, "higher"));
        Assert(!Permitted("train", "x", 0, "train", "old", 1, "higher"));
        Assert(!Permitted("train", "x", 0, "train", "x", 1, "arbitrary"));
        Assert(!Arm("wow").ok && !Tap("spire", "card1", "", 1).ok);
        CheckController(Assert);
        armed = "spire"; nonce = "focus-test"; lastInputWindow = 42;
        grid.Push(new Rectangle(0,0,800,600));
        CheckWindow(99, false);
        Assert(armed == "spire" && nonce == "focus-test" && grid.Count == 0);
        CheckWindow(42, false);
        Assert(armed == "spire" && nonce == "focus-test");
        CheckWindow(42, true);
        Assert(armed == "" && nonce == "");
        var hand=new TrainState{ready=true,up=true,options=[new TrainOption{action="end"}]};
        Assert(BattleAllows(hand,"end")&&BattleAllows(hand,"higher")&&!BattleAllows(hand,"lower"));
        Assert(!BattleAllows(hand,"left")&&!BattleAllows(hand,"right")&&!BattleAllows(hand,"confirm"));
        hand.slot=1;
        Assert(!BattleAllows(hand,"end")&&BattleAllows(hand,"left")&&BattleAllows(hand,"higher"));
        Console.WriteLine("Host gate and interop layout passed.");
    }
}
static partial class Native
{
    [StructLayout(LayoutKind.Sequential)] public struct Input { public uint type; public Payload data; }
    [StructLayout(LayoutKind.Explicit)]
    public struct Payload
    {
        [FieldOffset(0)] public Keyboard keyboard;
        [FieldOffset(0)] public Mouse mouse;
    }
    [StructLayout(LayoutKind.Sequential)]
    public struct Keyboard
    {
        public ushort vk, scan; public uint flags, time; public nuint extra;
    }
    [StructLayout(LayoutKind.Sequential)]
    public struct Mouse
    {
        public int x, y; public uint mouseData, flags, time; public nuint extra;
    }
    [DllImport("user32.dll")] public static extern nint GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(nint hWnd, out uint pid);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint count, Input[] data, int size);
    public static bool Down(int vk) => (GetAsyncKeyState(vk) & 0x8000) != 0;
    public static bool Send(ushort vk,nint window,int holdMs)
    {
        uint extended = vk is >= 33 and <= 40 ? 1u : 0u;
        Input Make(uint flags) => new() { type = 1, data = new() { keyboard = new() { vk = vk, flags = flags | extended } } };
        int size = Marshal.SizeOf<Input>();
        if (SendInput(1, [Make(0)], size) != 1) return false;
        // Leave the key down across frames for games polling key state.
        long end=Environment.TickCount64+holdMs;
        while(Environment.TickCount64<end && GetForegroundWindow()==window && !Down(0x77))
            Thread.Sleep(8);
        return SendInput(1, [Make(2)], size) == 1 || SendInput(1, [Make(2)], size) == 1;
    }
}
