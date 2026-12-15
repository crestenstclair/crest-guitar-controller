using System.Diagnostics;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Win32.SafeHandles;

sealed record Battle(TrainState State, int Version, uint Pid, long Stamp);

sealed class TrainBridge(string game,string process,string pipe,string keyFile)
{
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool GetNamedPipeClientProcessId(SafePipeHandle pipe, out uint pid);
    [DllImport("kernel32.dll")] static extern uint GetTickCount();
    static readonly JsonSerializerOptions Json = new() {IncludeFields=true};
    public static readonly TrainBridge Train=new("train","MonsterTrain2","Crest.Train.v1","bridge.key");
    public static readonly TrainBridge Spire=new("spire","SlayTheSpire2","Crest.Spire.v1","spire.key");
    public static TrainBridge For(string id)=>id=="spire"?Spire:Train;
    volatile Battle? current;
    int version, ticket;
    sealed class Pending(TrainCommand cmd)
    {
        public TrainCommand Command = cmd;
        public bool Delivered;
        public TaskCompletionSource<Reply> Result = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }
    Pending? waiting;
    public Battle? Live => current is { } b && Environment.TickCount64-b.Stamp<650 ? b : null;
    public bool Seen {get;private set;}
    public async Task Run(Gate gate,CancellationToken cancel)
    {
        string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CrestGuitarController");
        Directory.CreateDirectory(dir);
        string key=Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        File.WriteAllText(Path.Combine(dir,keyFile),key);
        while(!cancel.IsCancellationRequested)
        {
            try{
                using var server=new NamedPipeServerStream(pipe,PipeDirection.InOut,1,PipeTransmissionMode.Byte,
                    PipeOptions.Asynchronous|PipeOptions.CurrentUserOnly);
                await server.WaitForConnectionAsync(cancel);
                if(!GetNamedPipeClientProcessId(server.SafePipeHandle,out var pid))continue;
                using var client=Process.GetProcessById((int)pid);
                if(!client.ProcessName.Equals(process,StringComparison.OrdinalIgnoreCase))continue;
                using var read=new StreamReader(server,new UTF8Encoding(false));
                using var write=new StreamWriter(server,new UTF8Encoding(false)){AutoFlush=true};
                await write.WriteLineAsync(key);
                Console.WriteLine("Connected to "+process+" · "+pid);
                string? guard=null,previousHud=null;
                while(await read.ReadLineAsync(cancel) is string line){
                    if(line.Length>32768)break;
                    var s=JsonSerializer.Deserialize<TrainState>(line,Json);
                    if(s==null||s.cards.Length>10)break;
                    var next=s.Guard();
                    if(next!=guard){guard=next;version++;Console.WriteLine( $"{process} · {s.screen} {s.phase} {s.cards.Length} cards · selected {s.slot} · target {s.target}");}
                    current=new(s,version,pid,Environment.TickCount64);Seen=true;
                    string output="";
                    if(Volatile.Read(ref waiting) is { } p){
                        if(p.Delivered&&p.Command.seq==s.ack)p.Result.TrySetResult(new(s.success,s.message));
                        else if(!p.Delivered){
                            p.Delivered=true;
                            output=JsonSerializer.Serialize(p.Command,Json);
                        }
                    }
                    // The input gate can already be waiting for a command acknowledgement.
                    if(output.Length==0&&Volatile.Read(ref waiting)==null&&gate.TryHud(game,out var hud)){
                        var data=JsonSerializer.Serialize(hud,Json);
                        if(previousHud!=data){output="@"+data;previousHud=data;}
                    }
                    await write.WriteLineAsync(output);
                }
            }catch(OperationCanceledException){return;}
            catch(Exception ex){Console.WriteLine("Train bridge · "+ex.Message);await Task.Delay(400);}
            finally{current=null;Volatile.Read(ref waiting)?.Result.TrySetResult(new(false,"Game disconnected"));}
        }
    }
    public Reply Send(Battle b,string action)
    {
        var p=new Pending(new TrainCommand{seq=Interlocked.Increment(ref ticket),guard=b.State.Guard(),tick=unchecked((int)GetTickCount()),action=action});
        if(Interlocked.CompareExchange(ref waiting,p,null)!=null)return new(false,"Command pending");
        try{return p.Result.Task.Wait(475)?p.Result.Task.Result:new(false,"No game reply · check selection");}
        finally{Interlocked.CompareExchange(ref waiting,null,p);}
    }
    public static object? Summary(Battle? b)
    {
        if(b==null)return null;
        var s=b.State;
        return new {b.Version,s.screen,s.phase,s.active,s.hand,s.ready,s.playing,s.slot,s.turn,s.floor,s.ember,s.target,s.targets,s.hasTarget,s.placement,s.selection,s.error,
            s.tx,s.ty,s.message,s.ack,s.success,s.up,s.down,s.canPlay,s.rendered,s.menuSlot,
            options=s.options.Select(o=>new{o.title,o.action,o.x,o.y}),points=s.points.Select(o=>new{o.title,o.action,o.x,o.y}),
            cards=s.cards.Select(c=>new{c.name,c.id,c.cost,c.x,c.y,c.reason})};
    }
}
