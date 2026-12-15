using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;

sealed class Overlay : Form
{
    static readonly Color ClearKey = Color.FromArgb(255, 0, 254), Ink = Color.FromArgb(14, 23, 28),
        Mint = Color.FromArgb(172, 245, 166), Gold = Color.FromArgb(255, 208, 128);
    readonly System.Windows.Forms.Timer tick = new() { Interval = 42 };
    readonly Gate gate;
    Frame? frame;
    Point[] cards = [];
    int misses, counter;
    string label = "";
    [DllImport("user32.dll")] static extern bool SetWindowDisplayAffinity(nint window, uint affinity);
    protected override bool ShowWithoutActivation => true;
    protected override CreateParams CreateParams
    {
        get { var cp = base.CreateParams; cp.ExStyle |= 0x08000000 | 0x00080000 | 0x00000020 | 0x00000080; return cp; }
    }
    Overlay(Gate gate)
    {
        this.gate = gate;
        Text = "Crest Guitar Controller • HUD"; FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false; TopMost = true; StartPosition = FormStartPosition.Manual;
        BackColor = TransparencyKey = ClearKey; DoubleBuffered = true; AutoScaleMode = AutoScaleMode.None;
        tick.Tick += (_, _) => RefreshFrame();
    }
    public static void Start(Gate gate)
    {
        var thread = new Thread(() =>
        {
            using var overlay = new Overlay(gate);
            overlay.tick.Start();
            Application.Run();
        })
        { IsBackground = true, Name = "Crest hand overlay" };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
    }
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        SetWindowDisplayAffinity(Handle, 0x11);
    }
    void RefreshFrame()
    {
        try
        {
            var next = gate.Current();
            if (next == null)
            {
                if (Visible) Hide();
                frame = null; cards = []; counter = misses = 0; gate.Report("Off"); return;
            }
            if (frame?.Handle != next.Handle || frame.Bounds != next.Bounds || frame.Hud.Auto != next.Hud.Auto || frame.Zoom != next.Zoom)
            { cards = []; counter = misses = 0; }
            frame = next;
            if(next.Zoom==null && next.Battle?.rendered==true && next.Hud.Guide?.Available(next.Battle)==true){
                label="Fretboard · "+next.Hud.Guide.Title;
            }
            else if(next.Zoom==null && next.Hud.Game=="spire"){
                if(Visible)Hide();
                gate.Report(next.Battle?.rendered==true ? "In game · "+next.Battle.screen : "Waiting for CrestSpire");return;
            }
            else if(next.Zoom==null&&next.Battle is {rendered:true} game){
                if(Visible)Hide();
                gate.Report("In game · "+BattleLabel(game));return;
            }
            else if (next.Zoom != null) label = "Pointer grid";
            else if(next.Battle is { } battle){
                cards=battle.active && battle.ready && battle.slot==0
                    ? BattlePoints(battle,next.Bounds.Size):[];
                label=BattleLabel(battle);
            }
            else if (!next.Hud.Auto) { cards = Manual(next); label = "Fixed hand"; }
            else if (counter++ % 4 == 0)
            {
                var found = HandTracker.Scan(next);
                if (found.Length > 0) { cards = found; misses = 0; }
                else if (++misses >= 3) cards = [];
                label = cards.Length > 0 ? $"{cards.Length} cards" : "No hand detected";
            }
            if (Native.GetForegroundWindow() != next.Handle) { Hide(); return; }
            if (Bounds != next.Bounds) Bounds = next.Bounds;
            if (!Visible) Show();
            gate.Report(label); Invalidate();
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or ExternalException or ArgumentException)
        { Hide(); gate.Report("Overlay unavailable"); }
    }
    internal static string BattleLabel(TrainState b) => !b.active ? "MT2 · "+b.screen :
        (b.placement?"Deployment":"Turn "+b.turn)+" · Floor "+b.floor+" · "+b.ember+" ember · "+
        (b.playing?"Resolving":!b.ready?b.phase:b.slot>0?"Targeting":b.cards.Length+" cards");
    internal static Point[] BattlePoints(TrainState b, Size size) => b.cards.Select((c,i)=>{
        float x=c.x is >.03f and <.97f ? c.x : .5f+(i-(b.cards.Length-1)/2f)*Math.Min(.112f,.78f/b.cards.Length);
        float y=c.y is >.65f and <1.25f ? Math.Clamp(c.y-.155f,.61f,.81f):.69f;
        return new Point((int)(x*size.Width),(int)(y*size.Height));
    }).ToArray();
    static Point[] Manual(Frame frame)
    {
        var h = frame.Hud; int w = frame.Bounds.Width, height = frame.Bounds.Height;
        return Enumerable.Range(0, h.Count).Select(i => new Point(
            (int)(w * (h.Center + h.Spread * ((i + .5) / h.Count - .5)) / 100), height * h.Height / 100)).ToArray();
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        if (frame != null) Draw(e.Graphics, frame, cards, label);
    }
    static void Draw(Graphics g, Frame f, Point[] hand, string label)
    {
        var h = f.Hud; int w = f.Bounds.Width, ht = f.Bounds.Height;
        if(f.Zoom==null&&h.Guide?.Available(f.Battle)==true){
            float k=Math.Min(w*.32f/Fretboard.Width,ht*.25f/Fretboard.Height);
            Fretboard.Draw(g,new(10*k,ht*.16f,Fretboard.Width*k,Fretboard.Height*k),h.Guide);
            if(f.Battle?.rendered==true || h.Game=="spire")return;
        }
        float scale = Math.Clamp(ht / 950f, .76f, 2.8f);
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        using var font = new Font("Segoe UI", 14 * scale, FontStyle.Bold, GraphicsUnit.Pixel);
        using var small = new Font("Consolas", 13 * scale, FontStyle.Bold, GraphicsUnit.Pixel);
        using var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap };
        using var dark = new SolidBrush(Ink); using var mint = new SolidBrush(Mint); using var gold = new SolidBrush(Gold);
        using var border = new Pen(Mint, Math.Max(1, scale));
        void Box(string text, float x, float y, float width, float height, Brush bg, Brush fg, Font face)
        {
            var rect = new RectangleF(x, y, width, height);
            g.FillRectangle(bg, rect); g.DrawString(text, face, fg, rect, format);
        }
        float line = 24 * scale;
        if (f.Zoom is Rectangle z)
        {
            z.Offset(-f.Bounds.Left, -f.Bounds.Top);
            string[] names = ["E2", "F2", "G2", "A2", "B2", "C3", "D3", "E3", "F3"];
            for (int i = 0; i < 9; i++)
            {
                int x = z.X + i % 3 * z.Width / 3, y = z.Y + i / 3 * z.Height / 3;
                g.DrawRectangle(border, x, y, z.Width / 3, z.Height / 3);
                if (z.Height > 95 * scale) Box(names[i], x + z.Width / 6 - 20 * scale, y + z.Height / 6 - line / 2, 40 * scale, line, dark, mint, font);
            }
            int cx = z.Left + z.Width / 2, cy = z.Top + z.Height / 2;
            g.DrawEllipse(border, cx - 6, cy - 6, 12, 12);
            Box("E2 F2 G2  /  A2 B2 C3  /  D3 E3 F3    •    G3 click   A3 back   B3 exit   C4 right click   D4 / E4 scroll", 0, 0, w, line, dark, mint, small);
            return;
        }
        using var red = new SolidBrush(Color.FromArgb(255, 119, 114));
        bool missed = h.Result == "miss";
        float strip = Math.Min(w - 16, 900 * scale);
        float top = ht * .065f;
        Box((f.Live ? "LIVE   F8 STOP" : "REHEARSAL") + "    •    " + label + "    •    " + h.Heard + "    •    " + h.Feedback,
            (w - strip) / 2, top, strip, line, dark, missed ? red : f.Live ? gold : mint, font);
        float unit = strip / h.Beats;
        for (int i = 0; i < h.Beats; i++) g.FillRectangle(i == h.Beat ? mint : dark, (w - strip) / 2 + i * unit, top + line, unit - 2, 4 * scale);
        if(f.Battle is {active:true} b){
            if(b.slot>0 && b.slot<=b.cards.Length && b.ready){
                string target=b.hasTarget?$"Target {b.target} / {b.targets}":b.targets==0?"Check placement":"Choose a target";
                string title=$"{b.cards[b.slot-1].name}    •    {target}";
                var left=(w-strip)/2;
                Box(title,left,top+line*1.28f,strip,line*1.22f,dark,gold,font);
                Box(f.Live?"Low E × 2 / A   ← →      Floor ↑ F♯2 → F♯3   ↓ F♯3 → F♯2      B   Cancel      High E × 2   PLAY":
                    "Rehearsal    •    Enable game controls in Crest to play",left,top+line*2.5f,strip,line*1.27f,dark,mint,font);
                if(b.hasTarget && b.tx is >0 and <1 && b.ty is >0 and <1){
                    float x=b.tx*w,y=b.ty*ht,r=19*scale;
                    using var ring=new Pen(Gold,3*scale);
                    g.DrawEllipse(ring,x-r,y-r,2*r,2*r);
                    Box("Target "+b.target,x-46*scale,y-r-line-3,92*scale,line,dark,gold,small);
                }
                return;
            }
            if(!b.ready){
                Box(b.playing?"Resolving card…":"Waiting for your turn", (w-strip)/2,top+line*1.25f,strip,line,dark,mint,font);
                return;
            }
            if(f.Live)Box("1   SELECT   •   Play a card prompt      /      2   TARGET      /      3   CONFIRM", (w-strip)/2,top+line*1.25f,strip,line,dark,mint,small);
        }
        for (int i = 0; i < hand.Length; i++)
        {
            var p = hand[i]; bool active = h.Active == i + 1;
            float limit = Math.Min(190 * scale, w * .17f);
            if (hand.Length > 1) limit = Math.Min(limit, Math.Max(42, (i > 0 ? p.X - hand[i - 1].X : hand[1].X - p.X) - 4));
            string msg = h.Cards[i];
            if(f.Battle is {active:true} live && i<live.cards.Length){
                var name=live.cards[i].name;
                msg=(name.Length>21?name[..20]+"…":name)+"  ·  "+msg;
            }
            float width = Math.Min(limit, Math.Max(68 * scale, g.MeasureString(msg, small).Width + 12 * scale));
            var parts = msg.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var lines = new List<string>(); string row = "";
            foreach (string part in parts)
            {
                if (row != "" && g.MeasureString(row + " " + part, small).Width > width - 3) { lines.Add(row); row = ""; }
                row += (row == "" ? "" : " ") + part;
            }
            lines.Add(row);
            float x = Math.Clamp(p.X - width / 2, 0, w - width), y = p.Y - (lines.Count - 1) * line * .79f;
            foreach (var s in lines) { Box(s, x, y, width, line, active ? (missed ? red : mint) : dark, active ? dark : mint, small); y += line * .79f; }
            g.FillRectangle(active ? (missed ? red : gold) : mint, x, y + line * .21f, width, 2 * scale);
        }
        float legendWidth = Math.Min(w * .25f, 245 * scale), start = ht * .165f;
        for (int i = 0; i < h.Commands.Length && start + (i + 1) * line < ht * .70f; i++)
            Box(h.Commands[i], w - legendWidth - 8, start + i * line, legendWidth, line, dark, i == 0 ? gold : Brushes.White, small);
    }
    public static void SelfTest()
    {
        var h = new HudSettings("spire", true, false, 5, 72, 60, 50, Enumerable.Range(1, 10).Select(i => i + "  C").ToArray(),
            ["Grid  B2 C3 D3", "Confirm  G2 B2 D3"], "Ready", "E2", 1, 4, 1);
        var f = new Frame(h, new(0, 0, 1280, 720), null, false, 0);
        var cards = Manual(f);
        if (cards.Length != 5 || cards[2].X != 640) throw new Exception("Hand geometry");
        using var bitmap = new Bitmap(1280, 720);
        using var g = Graphics.FromImage(bitmap);
        Draw(g, f, cards, "Fixed hand");
        if (bitmap.GetPixel(cards[2].X, cards[2].Y + 3).A == 0) throw new Exception("Missing card");
        Draw(g, f with { Zoom = f.Bounds }, [], "Pointer grid");
        Console.WriteLine("Native hand prompts and pointer grid rendered offscreen.");
    }
}
