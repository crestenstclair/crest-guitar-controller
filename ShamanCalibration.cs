using System.Buffers.Binary;
using System.Text.Json;

// Each slot is one playable WAV. Its trailing RIFF chunk labels the performance,
// so an interrupted retake cannot leave audio and labels from different takes.
static class ShamanCalibration
{
    static readonly string[] Modes = ["major","minor","dorian","phrygian","lydian","mixolydian","locrian"];
    static readonly string[] Moves = ["shock","target","heal","shield","auto","left","right","forward"];
    const int MaxBytes = 12 * 1024 * 1024;
    const string Route = "/shaman/calibration/{key:int}/{mode}";
    static bool Profile(int key, string mode) => key is >= 0 and <= 11 && Modes.Contains(mode);
    static bool Slot(string id, int slot) => Moves.Contains(id) && slot is >= 1 and <= 5;
    static string FileFor(string folder, string id, int slot) => Path.Combine(folder, $"{id}-{slot}.wav");
    static int Int(byte[] bytes, int offset) => BinaryPrimitives.ReadInt32LittleEndian(bytes.AsSpan(offset));

    static JsonElement ReadLabel(Stream stream)
    {
        byte[] head = new byte[44];
        stream.ReadExactly(head);
        int data = Int(head,40), rate = Int(head,24);
        if (!head.AsSpan(0,4).SequenceEqual("RIFF"u8) || !head.AsSpan(8,8).SequenceEqual("WAVEfmt "u8)
            || Int(head,4) != stream.Length-8 || Int(head,16)!=16 || Int(head,20)!=0x10001
            || rate is < 8000 or > 192000 || Int(head,28)!=rate*2 || Int(head,32)!=0x100002
            || !head.AsSpan(36,4).SequenceEqual("data"u8) || data < 2 || data%2!=0 || data>rate*2*26
            || data > stream.Length-52) throw new InvalidDataException();
        stream.Position=44L+data;
        byte[] chunk = new byte[8];
        stream.ReadExactly(chunk);
        int size = Int(chunk,4);
        if (!chunk.AsSpan(0,4).SequenceEqual("crst"u8) || size is < 2 or > 8192
            || stream.Position+size+(size%2)!=stream.Length) throw new InvalidDataException();
        byte[] json = new byte[size];
        stream.ReadExactly(json);
        using var doc = JsonDocument.Parse(json);
        return doc.RootElement.Clone();
    }

    public static void Map(WebApplication app, bool test)
    {
        string root = test ? Path.Combine(Path.GetTempPath(),"crest-calibration-test-"+Guid.NewGuid().ToString("N"))
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Crest Guitar Controller","recordings","shaman");
        string Folder(int key,string mode) => Path.Combine(root,$"{key}-{mode}");
        if (test) app.Lifetime.ApplicationStopped.Register(() => { if (Directory.Exists(root)) Directory.Delete(root,true); });
        app.MapGet(Route, (int key,string mode) =>
        {
            if (!Profile(key,mode)) return Results.BadRequest();
            string folder=Folder(key,mode);
            var takes=new List<JsonElement>();
            foreach (string id in Moves)
                for (int slot=1;slot<=5;slot++)
                {
                    string path=FileFor(folder,id,slot);
                    if (!File.Exists(path)) continue;
                    using var file=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete);
                    takes.Add(ReadLabel(file));
                }
            return Results.Ok(new { folder,takes });
        });
        string takeRoute=Route+"/{id}/{slot:int}";
        app.MapGet(takeRoute,(int key,string mode,string id,int slot) =>
        {
            if (!Profile(key,mode)||!Slot(id,slot)) return Results.BadRequest();
            string path=FileFor(Folder(key,mode),id,slot);
            if (!File.Exists(path)) return Results.NotFound();
            return Results.Stream(new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete),"audio/wav",enableRangeProcessing:true);
        });
        app.MapPost(takeRoute,async (HttpRequest req,int key,string mode,string id,int slot) =>
        {
            if (!Profile(key,mode)||!Slot(id,slot)||req.ContentType!="audio/wav"||req.ContentLength is not (> 52 and <= MaxBytes))
                return Results.BadRequest();
            using var data=new MemoryStream((int)req.ContentLength.Value);
            await req.Body.CopyToAsync(data,req.HttpContext.RequestAborted);
            data.Position=0;
            JsonElement label;
            try
            {
                label=ReadLabel(data);
                if (label.GetProperty("key").GetInt32()!=key || label.GetProperty("mode").GetString()!=mode
                    || label.GetProperty("id").GetString()!=id || label.GetProperty("slot").GetInt32()!=slot
                    || !Guid.TryParseExact(label.GetProperty("version").GetString(),"D",out _)) return Results.BadRequest();
            }
            catch (Exception e) when (e is InvalidDataException or IOException or JsonException or KeyNotFoundException or InvalidOperationException or FormatException)
            { return Results.BadRequest(); }
            string folder=Folder(key,mode), path=FileFor(folder,id,slot);
            Directory.CreateDirectory(folder);
            string temp=Path.Combine(folder,Guid.NewGuid()+".tmp");
            try
            {
                await File.WriteAllBytesAsync(temp,data.ToArray(),req.HttpContext.RequestAborted);
                // Both local Crest hosts can serve this page. Serialize the conditional replace across processes.
                using var gate=new Mutex(false,@"Local\CrestShamanCalibrationWrite");
                try { gate.WaitOne(); } catch (AbandonedMutexException) { }
                try
                {
                    string expected=req.Headers["X-Crest-Previous"].ToString(), current="";
                    if (File.Exists(path))
                    {
                        using var existing=File.OpenRead(path);
                        current=ReadLabel(existing).GetProperty("version").GetString()!;
                    }
                    if (current!=expected) return Results.Conflict();
                    File.Move(temp,path,true);
                }
                finally { gate.ReleaseMutex(); }
                return Results.Ok(label);
            }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        });
    }
}
