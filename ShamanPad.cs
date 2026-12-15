using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;

// Only the Shaman page opens this device. Existing keyboard profiles use Gate.
sealed class ViiperPad : IDisposable
{
    const string Lib = "Crest.libVIIPER";
    static readonly string LibraryPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "CrestGuitarController", "VIIPER", "0.9.0", "libVIIPER.dll");
    public static bool Installed => File.Exists(LibraryPath);
    static ViiperPad() => NativeLibrary.SetDllImportResolver(typeof(ViiperPad).Assembly, Resolve);
    static nint Resolve(string name, Assembly assembly, DllImportSearchPath? path)
    {
        if (name != Lib) return 0;
        using var file = File.OpenRead(LibraryPath);
        if (Convert.ToHexString(SHA256.HashData(file)) != "879B4DD556A8A5374957995406C749CD92CBB865D4E0632BD9C37E88A28C12C9")
            throw new InvalidDataException("libVIIPER checksum failed. Run scripts/setup-viiper.ps1.");
        return NativeLibrary.Load(LibraryPath);
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    struct Config { public string Address; public ulong Timeout, Cleanup; public uint Flush; }
    [StructLayout(LayoutKind.Sequential, Size = 20)]
    public struct Report { public uint Buttons; public byte LT, RT; public short LX, LY, RX, RY; }
    [DllImport(Lib)] static extern byte NewUSBServer(ref Config config, out nuint server, nint log);
    [DllImport(Lib)] static extern byte CreateUSBBus(nuint server, ref uint bus);
    [DllImport(Lib)] static extern byte CreateXbox360Device(nuint server, out nuint device, uint bus, byte attach, ushort vid, ushort pid, byte subtype);
    [DllImport(Lib)] static extern byte SetXbox360DeviceState(nuint device, Report report);
    [DllImport(Lib)] static extern byte RemoveXbox360Device(nuint device);
    [DllImport(Lib)] static extern byte CloseUSBServer(nuint server);
    [StructLayout(LayoutKind.Sequential, Size = 16)] struct XState { public uint Packet; public ushort Buttons; public byte LT, RT; public short LX, LY, RX, RY; }
    [DllImport("xinput1_4.dll")] static extern uint XInputGetState(uint index, out XState state);
    static IEnumerable<uint> Slots() => Enumerable.Range(0,4).Select(i => (uint)i).Where(i => XInputGetState(i, out _) == 0);
    nuint server, device;
    public uint Slot { get; private set; }
    public void Open()
    {
        if (!Installed) throw new IOException("Run scripts/setup-viiper.ps1 to install VIIPER.");
        var existing = Slots().ToHashSet();
        if (existing.Count == 4) throw new IOException("All four Windows XInput slots are occupied.");
        var config = new Config { Address = "127.0.0.1:49766", Timeout = 5000, Cleanup = 5000 };
        uint bus = 0;
        if (NewUSBServer(ref config, out server, 0) == 0 || CreateUSBBus(server, ref bus) == 0)
            throw new IOException("VIIPER could not open its local USB bus on port 49766.");
        if (CreateXbox360Device(server, out device, bus, 1, 0, 0, 0) == 0)
            throw new IOException("Windows could not attach the pad. Check the USBip host controller and restart Windows if setup requested it.");
        for (int i = 0; i < 60; i++)
        {
            foreach (uint slot in Slots().Except(existing)) { Slot = slot; return; }
            Thread.Sleep(100);
        }
        throw new IOException("Windows attached USBip but did not enumerate a new XInput slot.");
    }
    public bool Write(Report report) => device != 0 && SetXbox360DeviceState(device, report) != 0;
    public void Dispose()
    {
        if (device != 0) { Write(default); RemoveXbox360Device(device); device = 0; }
        if (server != 0) { CloseUSBServer(server); server = 0; }
    }
}

sealed class ShamanPad(bool simulated) : IDisposable
{
    static readonly string Forever = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
        "World of Warcraft", "_forever_", "Wow.exe");
    readonly object sync = new();
    ViiperPad? device;
    string session = "", message = "Rehearsal";
    long serial, deadline, release;
    ViiperPad.Report lastReport;
    bool Write(ViiperPad.Report report)
    {
        lastReport = report;
        return simulated || device!.Write(report);
    }
    public object MockReport() { lock(sync) return new { lastReport.Buttons, lastReport.LY, lastReport.RX }; }
    static bool InForever()
    {
        try
        {
            Native.GetWindowThreadProcessId(Native.GetForegroundWindow(), out var pid);
            using var process = Process.GetProcessById((int)pid);
            return process.ProcessName.Equals("Wow", StringComparison.OrdinalIgnoreCase) &&
                string.Equals(process.MainModule?.FileName, Forever, StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception)
        { return false; }
    }
    public object State() { lock (sync) return new { armed = session.Length != 0, message, installed = simulated || ViiperPad.Installed }; }
    public Reply Arm()
    {
        lock (sync)
        {
            if (session.Length != 0) return new(false,"Another Shaman session already has the controller.");
            try
            {
                if (!simulated) { device = new(); device.Open(); }
                serial = 0; deadline = Environment.TickCount64 + 8000;
                session = Guid.NewGuid().ToString("N");
                message = simulated ? "Mock pad ready" : $"VIIPER ready · XInput slot {device!.Slot + 1}";
                return new(true,message,session);
            }
            catch (Exception e) { return Close(e.Message); }
        }
    }
    Reply Close(string reason)
    {
        session = ""; release = 0; lastReport = default; device?.Dispose(); device = null; message = reason;
        return new(false,reason);
    }
    public Reply Stop(string key) { lock (sync) return key == session ? Close("Rehearsal") : new(false,"Session ended"); }
    public Reply Heartbeat(string key)
    {
        lock (sync)
        {
            if (key != session || Environment.TickCount64 >= deadline) return new(false,"Session ended");
            deadline = Environment.TickCount64 + 8000;
            return new(true,message);
        }
    }
    public Reply Send(string key, long seq, string action)
    {
        lock (sync)
        {
            long now = Environment.TickCount64;
            if (key != session || now >= deadline || seq <= serial) return new(false,"Stale gesture");
            serial = seq;
            if (!simulated && (Native.Down(0x77) || !InForever())) return new(false,"Waiting for WoW Forever in the foreground");
            var report = new ViiperPad.Report();
            int hold = 100;
            switch (action)
            {
                case "auto": report.Buttons = 0x40; break;
                case "target": report.Buttons = 0x200; break;
                case "shock": report.Buttons = 0x4000; break;
                case "heal": report.Buttons = 0x8000; break;
                case "shield": report.Buttons = 0x2000; break;
                case "left": report.RX = -21000; hold = 230; break;
                case "right": report.RX = 21000; hold = 230; break;
                case "forward": report.LY = 26000; hold = 230; break;
                default: return new(false,"Unknown pad action");
            }
            if (release > now && report.Buttons != 0) return new(false,"Previous gesture still active");
            if (!Write(report)) return Close("VIIPER disconnected");
            release = now + hold;
            return new(true, simulated ? "Mock pad received gesture" : "Sent to VIIPER");
        }
    }
    public void Tick()
    {
        lock (sync)
        {
            if (session.Length == 0) return;
            long now = Environment.TickCount64;
            if (now >= deadline || (!simulated && Native.Down(0x77))) { Close("Controller disarmed"); return; }
            if (release != 0 && (now >= release || (!simulated && !InForever())))
            {
                release = 0;
                if (!Write(default)) Close("VIIPER disconnected");
            }
        }
    }
    public void Dispose() { lock (sync) Close("Rehearsal"); }
}
