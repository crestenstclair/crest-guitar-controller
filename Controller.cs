using System.Diagnostics;
using System.Runtime.InteropServices;

record HudSettings(string Game, bool Show, bool Auto, int Count, int Height, int Spread, int Center,
    string[] Cards, string[] Commands, string Feedback, string Heard, int Beat, int Beats, int Active, string? Result = null, Dictionary<string,string>? Phrases = null, FretGuide? Guide = null);
record Frame(HudSettings Hud, Rectangle Bounds, Rectangle? Zoom, bool Live, nint Handle, TrainState? Battle=null);

partial class Gate
{
    public static string[] Keys => [.. "1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ".Select(x => x.ToString()), .. Special.Keys];
    static readonly HashSet<string> GridActions = ["cell0","cell1","cell2","cell3","cell4","cell5","cell6","cell7","cell8",
        "click","rightClick","back","exit","scrollUp","scrollDown"];
    readonly Stack<Rectangle> grid = new();
    Dictionary<string, string> mapping = new();
    HudSettings? hud, preview;
    static readonly string PreviewFile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "CrestGuitarController", "train-preview.json");
    public void RestorePreview()
    {
        try {
            if (File.Exists(PreviewFile) && new FileInfo(PreviewFile).Length <= 65536 &&
                System.Text.Json.JsonSerializer.Deserialize<HudSettings>(File.ReadAllText(PreviewFile)) is { } h)
                Update(h, previewOnly:true, restore:true);
        } catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Text.Json.JsonException) {
            Console.WriteLine("Could not restore overlay preview: " + e.Message);
        }
    }
    long lastUpdate;
    bool InputFresh => hud != null && Now - lastUpdate <= 5000;
    string tracking = "Off", target = "Waiting for game";
    public Reply Update(HudSettings h, bool previewOnly=false, bool restore=false)
    {
        lock (sync)
        {
            if (h.Game is null || !Games.ContainsKey(h.Game) || h.Cards?.Length != 10 || h.Commands?.Length is not (>= 1 and <= 40) ||
                h.Cards.Concat(h.Commands).Any(c => string.IsNullOrEmpty(c) || c.Length > 100) ||
                h.Feedback is null || h.Heard is null || h.Feedback.Length > 180 || h.Heard.Length > 120 ||
                h.Count is < 1 or > 10 || h.Center is < 25 or > 75 || h.Spread is < 20 or > 90 || h.Height is < 30 or > 95 ||
                h.Phrases?.Count>55||h.Phrases?.Any(p=>p.Key.Length>32||string.IsNullOrEmpty(p.Value)||p.Value.Length>90)==true||
                h.Guide?.Valid()==false || h.Beats is < 2 or > 7) return new(false, "Invalid overlay");
            Check();
            // Preview data never starts or renews the audio/input lease.
            if (previewOnly) {
                preview = h.Show ? h with { Feedback="Ready", Heard="", Active=0, Result="" } : null;
                if (!testHost && !restore) {
                    try {
                        if (preview==null) File.Delete(PreviewFile);
                        else {
                            Directory.CreateDirectory(Path.GetDirectoryName(PreviewFile)!);
                            File.WriteAllText(PreviewFile,System.Text.Json.JsonSerializer.Serialize(preview));
                        }
                    } catch (Exception e) when (e is IOException or UnauthorizedAccessException) {
                        Console.WriteLine("Could not save overlay preview: " + e.Message);
                    }
                }
                return new(true,preview==null?"Preview off":"Preview ready");
            }
            if (armed != "" && h.Game != armed)
            {
                if (InputFresh) return new(false, "Another game is active");
                Stop();
            }
            hud = h; lastUpdate = Now;
            return new(true, "Updated", grid: grid.Count > 0);
        }
    }
    public Reply Hide() { lock (sync) { hud = null; tracking = "Off"; target = "Waiting for game"; return Stop(); } }
    public void Report(string status) { lock (sync) tracking = status; }
    public bool TryHud(string game,out TrainHud? data){
        data=null;
        if(!Monitor.TryEnter(sync))return false;
        try{
            bool fresh=InputFresh;
            data=(fresh?hud:preview) is {Show:true} h&&h.Game==game&&grid.Count==0?
                new(){show=true,live=fresh&&armed==game,cards=h.Cards,heard=h.Heard,feedback=h.Feedback,
                    active=h.Active,beat=h.Beat,beats=h.Beats,result=h.Result??"",phrases=h.Phrases??new()}:new();
            return true;
        }finally{Monitor.Exit(sync);}
    }
    public Frame? Current()
    {
        lock (sync)
        {
            bool fresh=hud!=null && InputFresh;
            var display=fresh?hud:preview?.Guide!=null?preview:null;
            if (display==null) { target = "Waiting for guitar input"; return null; }
            var window = Native.GetForegroundWindow();
            target = "Waiting for " + Games[display.Game] + ".exe";
            if (window == 0) return null;
            try
            {
                Native.GetWindowThreadProcessId(window, out var pid);
                using var process = Process.GetProcessById((int)pid);
                if (!Matches(display.Game, process.ProcessName) || !Native.Bounds(window, out var rect)) return null;
                target = Games[display.Game] + ".exe focused";
                if (grid.Count > 0 && grid.Last() != rect) grid.Clear();
                if (!display.Show && grid.Count == 0) return null;
                var battle=TrainBridge.For(display.Game).Live is { } b&&b.Pid==pid?b.State:null;
                if(!fresh && display.Guide?.Available(battle)!=true)return null;
                return new(display, rect, grid.Count == 0 ? null : grid.Peek(), fresh&&armed == display.Game, window,battle);
            }
            catch (ArgumentException) { return null; }
            catch (InvalidOperationException) { return null; }
            catch (System.ComponentModel.Win32Exception) { return null; }
        }
    }
    static Rectangle Cell(Rectangle r, int i)
    {
        int x = i % 3, y = i / 3;
        return Rectangle.FromLTRB(r.Left + r.Width * x / 3, r.Top + r.Height * y / 3,
            r.Left + r.Width * (x + 1) / 3, r.Top + r.Height * (y + 1) / 3);
    }
    Reply Pointer(nint window, string action)
    {
        if (!Native.Bounds(window, out var bounds) || Native.GetForegroundWindow() != window)
            return new(false, "Game window unavailable", grid: grid.Count > 0);
        if (action == "pointer") { grid.Push(bounds); last = Now; return new(true, "Grid on · pick a region", grid: true); }
        if (grid.Count == 0 || grid.Last() != bounds || action == "exit") { grid.Clear(); return new(true, "Grid closed"); }
        if (action == "back") { grid.Pop(); return new(true, "Zoom out", grid: grid.Count > 0); }
        if (action.StartsWith("cell"))
        {
            if (grid.Peek().Height < 12) return new(false, "At maximum zoom", grid: true);
            grid.Push(Cell(grid.Peek(), action[4] - '0'));
        }
        var box = grid.Peek();
        var point = new Point(box.Left + box.Width / 2, box.Top + box.Height / 2);
        if (!Native.PointInGame(window, point) || !Native.SetCursorPos(point.X, point.Y))
        { grid.Clear(); return new(false, "Pointer blocked · window covered"); }
        last = Now;
        if (action.StartsWith("cell")) return new(true, "Zoom " + (grid.Count - 1), grid: true);
        if (!Native.PointInGame(window, point) || !Native.MouseAt(point) || Native.Down(1) || Native.Down(2) || Native.Down(0x77))
        { grid.Clear(); return new(false, "Pointer changed · cancelled"); }
        bool ok = Native.MouseAction(action);
        if (!ok || action is "click" or "rightClick") grid.Clear();
        return new(ok, ok ? "Sent " + action : "Mouse input blocked", grid: grid.Count > 0);
    }
    void CheckController(Action<bool> assert)
    {
        var r = new Rectangle(-1920, 100, 1920, 1080);
        assert(Cell(r, 0).Location == r.Location && Cell(r, 8).Right == r.Right);
        assert(Cell(Cell(r, 4), 4).Contains(-960, 640));
        assert(Permitted("train", "a", 0, "train", "a", 1, "pointer"));
        assert(!Permitted("train", "a", 0, "train", "a", 1, "click"));
        grid.Push(r);
        assert(Permitted("train", "a", 0, "train", "a", 1, "cell8"));
        assert(!Permitted("train", "a", 0, "train", "a", 1, "end"));
        Stop();
        assert(!Arm("train", new() { { "end", "Alt+F4" } }).ok);
        assert(!Arm("train").ok);
    }
}

static partial class Native
{
    [DllImport("user32.dll")] static extern bool GetClientRect(nint w, out Rectangle rect);
    [DllImport("user32.dll")] static extern bool ClientToScreen(nint w, ref Point pt);
    [DllImport("user32.dll")] static extern nint WindowFromPoint(Point pt);
    [DllImport("user32.dll")] static extern nint GetAncestor(nint w, uint kind);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
    public static bool MouseAt(Point point) => GetCursorPos(out var p) && p == point;
    public static bool PointInGame(nint w, Point p) => GetForegroundWindow() == w && GetAncestor(WindowFromPoint(p), 2) == w;
    public static bool Bounds(nint w, out Rectangle bounds)
    {
        Point p = default;
        if (!GetClientRect(w, out bounds) || !ClientToScreen(w, ref p) || bounds.Width < 480 || bounds.Height < 270) return false;
        bounds.Location = p; return true;
    }
    public static bool MouseAction(string action)
    {
        bool SendMouse(uint flags, int delta = 0) => SendInput(1, [new Input { type = 0, data = new() { mouse = new() { flags = flags, mouseData = unchecked((uint)delta) } } }], Marshal.SizeOf<Input>()) == 1;
        if (action is "scrollUp" or "scrollDown") return SendMouse(0x800, action == "scrollUp" ? 120 : -120);
        if (action is not ("click" or "rightClick")) return false;
        uint down = action == "click" ? 2u : 8u;
        if (!SendMouse(down)) return false;
        Thread.Sleep(48);
        return SendMouse(down * 2) || SendMouse(down * 2);
    }
}
