using System;
using System.IO;
using Newtonsoft.Json;
using System.Text;
using System.Threading;
using System.Reflection;
using System.Collections;
using System.Runtime.InteropServices;
using BepInEx;
using UnityEngine;

[BepInPlugin("local.crest.train", "Crest Guitar Controller", "1.0.0")]
public sealed class CrestTrain : BaseUnityPlugin
{
    // MT2 discards the bootstrap scene (including the loader object) on startup.
    // Keep the connection on the game's UI render event for the lifetime of the app.
    void Awake(){new TrainLink(Logger);}
}
internal sealed partial class TrainLink
{
    readonly BepInEx.Logging.ManualLogSource Logger;
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("kernel32.dll")] static extern uint GetTickCount();
    const BindingFlags Private = BindingFlags.Instance | BindingFlags.NonPublic;
    static readonly MethodInfo CardPos = typeof(HandUI).GetMethod("GetCardPosition", Private);
    static readonly FieldInfo Targets = typeof(CommonSelectionBehavior).GetField("possibleTargets", Private);
    static readonly FieldInfo ErrorField = typeof(CommonSelectionBehavior).GetField("lastSelectionError", Private);
    static readonly MethodInfo FloorMove = typeof(RoomUI).GetMethod("SetSelectedRoomInDir", Private);
    static T Field<T>(HandUI h, string key) where T:class => typeof(HandUI).GetField(key,Private)?.GetValue(h) as T;
    HandUI hand;
    CardManager cards;
    RoomManager rooms;
    CombatManager combat;
    ScreenManager screens;
    PlayerManager player;
    CardStatistics stats;
    MonsterManager monsters;
    RelicManager relics;
    CardSelectionBehaviour picker;
    volatile bool running, connected;
    volatile string latest, request, fault, hudJson;
    TrainHud overlay=new TrainHud();
    readonly ActionOverlay view=new ActionOverlay();
    float next, search, nextWarning;
    bool started;
    int ack;
    bool success;
    uint pid;
    string message="";
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern IntPtr CreateFile(string name,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool ReadFile(IntPtr handle,byte[] data,int count,out int read,IntPtr overlap);
    [DllImport("kernel32.dll", SetLastError=true)] static extern bool WriteFile(IntPtr handle,byte[] data,int count,out int written,IntPtr overlap);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    static string ReadLine(IntPtr pipe){
        var bytes=new byte[4096];
        using(var data=new MemoryStream()){
            do{
                if(!ReadFile(pipe,bytes,bytes.Length,out int count,IntPtr.Zero)||count==0)throw new IOException("Desktop disconnected");
                data.Write(bytes,0,count);
                if(bytes[count-1]==10)return Encoding.UTF8.GetString(data.GetBuffer(),0,(int)data.Length).TrimEnd('\r','\n');
            }while(data.Length<65536);
        }
        throw new IOException("Invalid message");
    }
    public TrainLink(BepInEx.Logging.ManualLogSource logger){
        Logger=logger;
        pid=(uint)System.Diagnostics.Process.GetCurrentProcess().Id;
        running=true;
        Canvas.willRenderCanvases+=Pump;
        Application.quitting+=Shutdown;
        new Thread(Link){IsBackground=true,Name="Crest local bridge"}.Start();
        Logger.LogInfo("Crest ready. Waiting for the desktop controller.");
    }
    void Shutdown(){running=false;Canvas.willRenderCanvases-=Pump;Application.quitting-=Shutdown;}
    void Link(){
        string path=Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA")??Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CrestGuitarController","bridge.key");
        Logger.LogInfo("Bridge started · "+path);
        while(running){
            IntPtr stream=new IntPtr(-1);
            try{
                if(File.Exists(path)){
                    stream=CreateFile(@"\\.\pipe\Crest.Train.v1",0xC0000000,0,IntPtr.Zero,3,0,IntPtr.Zero);
                    if(stream!=new IntPtr(-1)){
                        var key=File.ReadAllText(path);
                        if(key.Length!=64||ReadLine(stream)!=key)throw new IOException("Controller handshake failed");
                        Logger.LogInfo("Connected to Crest");
                        latest="{\"screen\":\"Connecting\"}";request=null;connected=true;
                        string previous=null;
                        while(running){
                            var data=latest;
                            if(data==null||ReferenceEquals(previous,data)){Thread.Sleep(4);continue;}
                            previous=data;
                            var bytes=Encoding.UTF8.GetBytes(data+"\n");
                            if(!WriteFile(stream,bytes,bytes.Length,out int written,IntPtr.Zero)||written!=bytes.Length)break;
                            var line=ReadLine(stream);
                            if(line.StartsWith("@"))hudJson=line.Substring(1);
                            else if(line.Length>0)request=line;
                        }
                    }
                }
            }catch(Exception e){fault=e.GetType().Name+" "+e.Message;}
            finally{connected=false;request=null;hudJson=null;if(stream!=new IntPtr(-1))CloseHandle(stream);}
            Thread.Sleep(750);
        }
    }
    void Resolve(){
        if(Time.unscaledTime<search)return;
        search=Time.unscaledTime+.6f;
        if(!screens)screens=UnityEngine.Object.FindObjectOfType<ScreenManager>();
        if(hand&&hand.isActiveAndEnabled&&picker&&cards&&combat&&rooms)return;
        hand=UnityEngine.Object.FindObjectOfType<HandUI>();
        if(!hand)return;
        picker=hand.GetSelectionBehaviour();
        cards=Field<CardManager>(hand,"cardManager");
        rooms=Field<RoomManager>(hand,"roomManager");
        combat=Field<CombatManager>(hand,"combatManager");
        player=Field<PlayerManager>(hand,"playerManager");
        stats=Field<CardStatistics>(hand,"cardStatistics");
        monsters=Field<MonsterManager>(hand,"monsterManager");
        relics=Field<RelicManager>(hand,"relicManager");
        screens=Field<ScreenManager>(hand,"screenManager")??screens;
    }
    TrainState Read(){
        Resolve();
        var s=new TrainState{screen=screens?screens.GetTopScreen(false).ToString():"Loading"};
        if(s.screen!="Game"||!hand||!hand.isActiveAndEnabled||!picker||!cards||!combat||!rooms){Menu(s);return s;}
        s.phase=combat.GetCombatPhase().ToString();s.turn=combat.GetTurnCount();s.placement=combat.IsPlacementPhase;
        s.hand=hand.CurrentState.ToString();s.floor=rooms.GetSelectedRoom()+1;
        s.ember=player?player.GetEnergy():0;
        s.active=s.screen=="Game"&&s.hand=="Battle";
        if(!s.active){Menu(s);return s;}
        staged=null;
        s.up=s.floor<rooms.GetNumRooms()&&rooms.GetRoomEnabled(s.floor)&&!rooms.GetRoomHasFurnace(s.floor);
        s.down=s.floor>1&&rooms.GetRoomEnabled(s.floor-2)&&!rooms.GetRoomHasFurnace(s.floor-2);
        s.selection=picker.GetState().ToString();
        s.playing=picker.IsPlayingCard()||cards.isAddingCardsToHand;
        s.ready=combat.IsPlayerActionPhase()&&!s.playing&&!hand.IsHandSelectionActive()&&!hand.IsInViewCharactersMode();
        int n=Math.Min(cards.GetNumCardsInHand(),10);
        s.cards=new TrainCard[n];
        var ui=hand.GetCardUIList();
        for(int i=0;i<n;i++){
            var c=cards.GetHandCard(i);
            var item=s.cards[i]=new TrainCard{name=c.GetTitle(),id=c.GetID(),cost=c.GetCostWithoutAnyModifications()};
            if(s.floor>0&&stats!=null&&monsters&&relics)item.cost=c.GetCost(stats,monsters,relics,rooms.GetRoom(s.floor-1));
            if(s.ready&&s.floor>0&&!cards.CanPlayHandCard(i,s.floor-1,out var why)&&why!=CommonSelectionBehavior.SelectionError.InvalidTarget)
                item.reason=why.ToString();
            if(i<ui.Count&&ui[i]&&CardPos!=null){
                var p=(Vector3)CardPos.Invoke(hand,new object[]{ui[i],true});
                item.x=p.x/Screen.width;item.y=1-p.y/Screen.height;
            }
        }
        if(picker.IsCardSelected()){
            s.slot=picker.GetFocusedOrSelectedCardIndex()+1;
            s.targets=(Targets?.GetValue(picker) as ICollection)?.Count??0;
            s.hasTarget=picker.HasKeyboardSelectedTarget();
            if(s.hasTarget){
                s.target=picker.GetKeyboardSelectedTarget()+1;
                var pos=picker.GetKeyboardSelectedTargetScreenPos();
                if(pos.HasValue){s.tx=pos.Value.x/Screen.width;s.ty=1-pos.Value.y/Screen.height;}
            }
            s.canPlay=s.slot>0&&s.slot<=n&&(s.hasTarget||cards.GetHandCard(s.slot-1).GetTargetless())&&s.cards[s.slot-1].reason=="";
            MarkTargets(s);
            s.error=ErrorField?.GetValue(picker)?.ToString()??"";
        }
        if(s.slot==0&&s.ready)BattleButtons(s);
        return s;
    }
    string Act(TrainCommand cmd, TrainState s){
        success=false;
        GetWindowThreadProcessId(GetForegroundWindow(),out uint front);
        if(front!=pid||!Application.isFocused||!connected||(GetAsyncKeyState(0x77)&0x8000)!=0||
           unchecked(GetTickCount()-(uint)cmd.tick)>350)return "Input expired";
        if(s.Guard()!=cmd.guard)return "Screen changed · retry";
        if(!s.active)return MenuAction(cmd.action,s);
        if(!s.ready)return "Battle changed · retry";
        string action=cmd.action;
        if(action.StartsWith("card")&&int.TryParse(action.Substring(4),out int slot)){
            if(s.slot!=0)return "Confirm or cancel first";
            if(slot<1||slot>s.cards.Length)return "No card in that slot";
            if(s.cards[slot-1].reason!="")return "Unavailable · "+s.cards[slot-1].reason;
            picker.SelectCard(slot-1,true,true);
            success=picker.IsCardSelected()&&picker.GetFocusedOrSelectedCardIndex()==slot-1;
            var error=ErrorField?.GetValue(picker)?.ToString();
            return success?"Selected "+s.cards[slot-1].name:"Cannot select · "+error;
        }
        if(action=="higher"||action=="lower"){
            var roomUI=rooms.GetRoomUI();
            if(!roomUI||FloorMove==null)return "Floor unavailable";
            int dir=action=="higher"?1:-1;
            if(dir==1?!s.up:!s.down)return "No floor there";
            FloorMove.Invoke(roomUI,new object[]{dir});
            success=true;return "Floor "+(s.floor+dir);
        }
        if(s.slot<1||s.slot>s.cards.Length)return "Select a card first";
        if(action=="cancel"){
            picker.UnFocusCard(false);success=!picker.IsCardSelected();
            return success?"Selection cancelled":"Cannot cancel yet";
        }
        if(action=="left"||action=="right"){
            picker.MoveTargetWithKeyboard(action=="left"?-1:1);
            success=picker.HasKeyboardSelectedTarget()&&picker.GetKeyboardSelectedTarget()+1!=s.target;
            return success?"Target "+(picker.GetKeyboardSelectedTarget()+1):"No other target";
        }
        if(action=="confirm"){
            if(!s.canPlay)return "Choose a valid target first";
            success=picker.HandleSubmit();
            return success?"Submitted "+s.cards[s.slot-1].name:"Invalid target · try again";
        }
        return "Unknown action";
    }
    void Pump(){
        if(!started){Logger.LogInfo("Crest game loop ready");started=true;}
        if(fault!=null&&Time.unscaledTime>=nextWarning){Logger.LogWarning(fault);fault=null;nextWarning=Time.unscaledTime+10;}
        if(!connected){view.Hide();return;}
        if(request==null&&hudJson==null&&Time.unscaledTime<next)return;
        next=Time.unscaledTime+.038f;
        try{
            var json=Interlocked.Exchange(ref hudJson,null);
            if(json!=null)overlay=JsonConvert.DeserializeObject<TrainHud>(json);
            if(!overlay.live)staged=null;
            var s=Read();
            var raw=request;
            if(raw!=null){
                request=null;
                var cmd=JsonConvert.DeserializeObject<TrainCommand>(raw);
                ack=cmd.seq;success=false;message=Act(cmd,s);s=Read();
            }
            s.ack=ack;s.message=message;s.success=success;
            try{s.rendered=view.Render(s,overlay);}
            catch(Exception ex){fault=ex.ToString();view.Hide();}
            latest=JsonConvert.SerializeObject(s);
        }catch(Exception e){
            fault=e.ToString();request=null;view.Hide();
            latest="{\"screen\":\"Syncing\"}";
        }
    }
}
