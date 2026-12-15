using System;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Runtime.InteropServices;
using Godot;
using MegaCrit.Sts2.Core.Modding;
namespace Crest.Spire;

[ModInitializer(nameof(Initialize))]
public static class Entry {
    static SpireGame game;
    public static void Initialize() {
        Callable.From(Attach).CallDeferred();
    }
    static void Attach(){
        if(game!=null)return;
        var tree=(SceneTree)Engine.GetMainLoop();
        game=new SpireGame(tree);
        tree.ProcessFrame+=game.Frame;
        tree.Root.TreeExiting+=game.Stop;
        GD.Print("[CrestSpire] In-game overlay ready");
    }
}

internal sealed partial class SpireGame {
    static readonly JsonSerializerOptions Json=new(){IncludeFields=true};
    readonly SceneTree tree;
    readonly Thread link;
    volatile bool running=true,connected;
    volatile string snapshot,request,settings;
    TrainHud hud=new();
    int ack;
    bool ok;
    string message="",lastError="";
    ulong next;
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
    public SpireGame(SceneTree tree){
        this.tree=tree; link=new Thread(Connect){IsBackground=true,Name="Crest Spire controller"};link.Start();
    }
    public void Stop(){running=false;}
    void Connect(){
        var keyFile=Path.Combine(System.Environment.GetFolderPath(System.Environment.SpecialFolder.LocalApplicationData),"CrestGuitarController","spire.key");
        while(running){
            try{
                using var pipe=new NamedPipeClientStream(".","Crest.Spire.v1",PipeDirection.InOut);
                pipe.Connect(800);
                using var read=new StreamReader(pipe,Encoding.UTF8,false,1024,true);
                using var write=new StreamWriter(pipe,new UTF8Encoding(false)){AutoFlush=true};
                if(read.ReadLine()!=File.ReadAllText(keyFile))throw new IOException("Controller changed");
                settings="{}";connected=true;
                string previous=null;
                while(running&&pipe.IsConnected){
                    var data=snapshot;
                    if(data==null||ReferenceEquals(previous,data)){Thread.Sleep(5);continue;}
                    previous=data;write.WriteLine(data);
                    var line=read.ReadLine();if(line==null)break;
                    if(line.StartsWith("@"))settings=line.Substring(1);
                    else if(line.Length>0)request=line;
                }
            }catch(IOException){}catch(TimeoutException){}catch(UnauthorizedAccessException){}
            finally{connected=false;request=null;settings=null;}
            Thread.Sleep(400);
        }
    }
    public void Frame(){
        if(!connected){if(layer!=null)layer.Visible=false; selected=null;staged=0;return;}
        var now=Time.GetTicksMsec();
        if(now<next&&request==null&&settings==null)return;
        next=now+85;
        try{
            var text=Interlocked.Exchange(ref settings,null);
            if(text!=null){hud=JsonSerializer.Deserialize<TrainHud>(text,Json);if(!hud.live){selected=null;staged=0;}}
            var state=Read();
            var raw=Interlocked.Exchange(ref request,null);
            if(raw!=null){
                var cmd=JsonSerializer.Deserialize<TrainCommand>(raw,Json);
                GetWindowThreadProcessId(GetForegroundWindow(),out var pid);
                ok=false;ack=cmd.seq;
                if(!hud.live||pid!=System.Environment.ProcessId||unchecked((uint)(System.Environment.TickCount-cmd.tick))>450)message="Input expired";
                else if(cmd.guard!=state.Guard())message="Screen changed · retry";
                else (ok,message)=Act(state,cmd.action);
                state=Read();
            }
            state.rendered=Draw(state);
            state.ack=ack;state.success=ok;state.message=message;
            snapshot=JsonSerializer.Serialize(state,Json);lastError="";
        }catch(Exception e){
            if(e.Message!=lastError){GD.PrintErr("[CrestSpire] "+e);lastError=e.Message;}
            selected=null;staged=0;if(layer!=null)layer.Visible=false;
            snapshot=JsonSerializer.Serialize(new TrainState{screen="Waiting for game UI",ack=ack,message="Game state unavailable"},Json);
        }
    }
}
