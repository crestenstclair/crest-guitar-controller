using System.Drawing.Imaging;
using System.Runtime.InteropServices;

// Normalize the bottom of the visible client to 540 px high. Only the small
// cost badges and their spacing are used. No game memory or persisted captures.
static class HandTracker
{
    const int Height = 540, Top = 360;
    [DllImport("gdi32.dll")]
    static extern bool StretchBlt(nint dst, int x, int y, int w, int h, nint src,
        int sx, int sy, int sw, int sh, uint op);
    [DllImport("gdi32.dll")] static extern int SetStretchBltMode(nint dc, int mode);
    public static Point[] Scan(Frame frame)
    {
        var r = frame.Bounds;
        if (frame.Handle != Native.GetForegroundWindow()) return [];
        int w = (int)Math.Round(Height * (double)r.Width / r.Height);
        if (w < 480 || w > 2600) return [];
        using var bmp = new Bitmap(w, Height - Top, PixelFormat.Format32bppRgb);
        using var screen = Graphics.FromHwnd(IntPtr.Zero);
        using var g = Graphics.FromImage(bmp);
        var src = screen.GetHdc(); var dst = g.GetHdc();
        try
        {
            SetStretchBltMode(dst, 4);
            int h = r.Height / 3;
            if (!StretchBlt(dst, 0, 0, w, bmp.Height, src, r.Left, r.Bottom - h, r.Width, h, 0x00CC0020)) return [];
        }
        finally { g.ReleaseHdc(dst); screen.ReleaseHdc(src); }
        if (frame.Handle != Native.GetForegroundWindow()) return [];
        return Locate(bmp, frame.Hud.Game).Select(p => new Point(p.X * r.Width / w, p.Y * r.Height / Height)).ToArray();
    }
    static Point[] Locate(Bitmap image, string game)
    {
        bool train = game == "train";
        int w = image.Width, h = image.Height;
        var pixels = new int[w * h];
        var data = image.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
        try { Marshal.Copy(data.Scan0, pixels, 0, pixels.Length); } finally { image.UnlockBits(data); }
        static int R(int p) => (p >> 16) & 255;
        static int G(int p) => (p >> 8) & 255;
        static int B(int p) => p & 255;
        static int Light(int p) => Math.Min(R(p), Math.Min(G(p), B(p)));
        static int Sat(int p) => Math.Max(R(p), Math.Max(G(p), B(p))) - Light(p);
        var candidates = new List<(int x, int y, double score)>();
        int left = Math.Max(w / 2 - 395, 30), right = Math.Min(w / 2 + 330, w - 30);
        for (int y = train ? 22 : 48; y < (train ? 98 : 152); y++)
            for (int x = left; x < right; x++)
            {
                int i = y * w + x;
                if (Light(pixels[i]) < 182 || Sat(pixels[i]) > 74)
                {
                    if (!train || Light(pixels[i]) > 90 || Math.Max(Light(pixels[i - 4]), Light(pixels[i + 4])) < 175) continue;
                }
                foreach (int radius in new[] { 8, 10, 7, 12 })
                {
                    int matches = 0, sumR = 0, sumG = 0, sumB = 0, edges = 0;
                    int bright = 0, dark = 0;
                    for (int v = -4; v <= 4; v += 2) for (int u = -4; u <= 4; u += 2)
                    {
                        int p = pixels[i + v * w + u];
                        if (Light(p) > 170) bright++;
                        if (Light(p) < (train ? 60 : 85)) dark++;
                    }
                    if (bright < 2 || bright > 17 || dark < 4) continue;
                    foreach (var (cx, cy) in Ring)
                    {
                        int p = pixels[i + (int)Math.Round(cy * radius) * w + (int)Math.Round(cx * radius)];
                        int q = pixels[i + (int)Math.Round(cy * radius * 1.65) * w + (int)Math.Round(cx * radius * 1.65)];
                        if (train ? R(p) > 170 && R(p) - B(p) > 82 && G(p) > 54 && R(p) > G(p) - 8 :
                             Sat(p) > 64 && Math.Max(R(p), Math.Max(G(p), B(p))) > 108)
                        { matches++; sumR += R(p); sumG += G(p); sumB += B(p); }
                        if (Math.Abs(R(p) - R(q)) + Math.Abs(G(p) - G(q)) + Math.Abs(B(p) - B(q)) > 105) edges++;
                    }
                    if (matches < 12 || edges < 6) continue;
                    int variance = 0;
                    foreach (var (cx, cy) in Ring)
                    {
                        int p = pixels[i + (int)Math.Round(cy * radius) * w + (int)Math.Round(cx * radius)];
                        variance += Math.Abs(R(p) - sumR / matches) + Math.Abs(G(p) - sumG / matches) + Math.Abs(B(p) - sumB / matches);
                    }
                    double score = matches + edges * .34 - variance / 230.0;
                    if (score > (train ? 9.2 : 15.9)) candidates.Add((x, y + Top, score));
                }
            }
        var peaks = new List<(int x, int y, double score)>();
        foreach (var p in candidates.OrderByDescending(p => p.score))
            if (peaks.All(q => Math.Abs(q.x - p.x) > 34)) peaks.Add(p);
        if (peaks.Count == 0) return [];
        var sorted = peaks.OrderBy(p => p.x).ToArray();
        if (Environment.GetEnvironmentVariable("CREST_TRACK_DEBUG") == "1")
            Console.Write(string.Join(" ", sorted.Select(p => $"{p.x},{p.y}={p.score:F1}")) + "  ");
        // Cost badges sit on the left edge of each card. Score rows by
        // spacing, center and arc, ignoring isolated bright HUD components.
        int anchor = train ? 48 : 53;
        var best = Array.Empty<Point>(); double bestScore = 0;
        for (int n = 1; n <= 10; n++)
        {
            int maxGap = train ? 118 : 108;
            int minGap = n < 4 ? 65 : 40;
            for (int gap = n == 1 ? maxGap : minGap; gap <= maxGap; gap += 2)
            {
                if ((n - 1) * gap > 710) continue;
                for (int shift = -24; shift <= 24; shift += 4)
                {
                    double center = w / 2.0 - anchor + shift;
                    double score = -Math.Abs(shift) * .13;
                    var hand = new Point[n]; int count = 0; bool ends = true;
                    for (int j = 0; j < n; j++)
                    {
                        double rel = (j - (n - 1) * .5) * gap, expected = center + rel;
                        double y = (train ? 406 : 437) + (train ? .00024 : .00054) * rel * rel;
                        var hit = sorted[0]; double dist = double.MaxValue; foreach (var p in sorted) { double d = Math.Abs(p.x - expected) + .3 * Math.Abs(p.y - y); if (d < dist) { dist = d; hit = p; } }
                        if (hit.score != 0 && Math.Abs(hit.x - expected) < Math.Min(27, gap * .36) && Math.Abs(hit.y - y) < 34)
                        {
                            count++; score += hit.score - Math.Abs(hit.x - expected) * .37 - Math.Abs(hit.y - y) * .21;
                            hand[j] = new(hit.x + anchor, hit.y - 32);
                        }
                        else { if (j == 0 || j == n - 1) ends = false; score -= 6; hand[j] = new((int)expected + anchor, (int)y - 32); }
                    }
                    bool hover = !train && n >= 5 && count == n - 2 && ends && gap >= 72;
                    if ((count == n || n >= 4 && count == n - 1 || hover) && score > bestScore && score > n * (hover ? 4.2 : 6.8) && (n > 1 || score > 12))
                    { bestScore = score; best = hand; }
                }
            }
        }
        return best;
    }
    static readonly (double x, double y)[] Ring = Enumerable.Range(0, 16).Select(i => (Math.Cos(i * Math.PI / 8), Math.Sin(i * Math.PI / 8))).ToArray();
    public static void CheckFiles(string path)
    {
        foreach (string file in Directory.EnumerateFiles(path, "*.jpg").Order())
        {
            using var src = new Bitmap(file);
            int w = src.Width * Height / src.Height;
            using var strip = new Bitmap(w, Height - Top, PixelFormat.Format32bppRgb);
            using (var g = Graphics.FromImage(strip)) g.DrawImage(src, new Rectangle(0, -Top, w, Height));
            var cards = Locate(strip, Path.GetFileName(file).StartsWith("2742830") ? "train" : "spire");
            Console.WriteLine($"{Path.GetFileName(file)} {cards.Length} card(s)  " + string.Join(" ", cards.Select(p => p.X)));
        }
    }
}
