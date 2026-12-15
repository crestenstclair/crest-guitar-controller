using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using Godot;
using MegaCrit.Sts2.Core.Combat;
using MegaCrit.Sts2.Core.Context;
using MegaCrit.Sts2.Core.Map;
using MegaCrit.Sts2.Core.Models;
using MegaCrit.Sts2.Core.Nodes.Cards.Holders;
using MegaCrit.Sts2.Core.Nodes.Combat;
using MegaCrit.Sts2.Core.Nodes.GodotExtensions;
using MegaCrit.Sts2.Core.Nodes.Rooms;
using MegaCrit.Sts2.Core.Nodes.Screens.Map;
using MegaCrit.Sts2.Core.Nodes.Screens.ScreenContext;
using MegaCrit.Sts2.Core.Runs;
namespace Crest.Spire;

internal sealed partial class SpireGame {
    CardModel selected;
    ulong targetId,staged,lastScreen;
    int page;
    List<NHandCardHolder> hand=new();
    List<NCreature> targets=new();
    List<(NClickableControl node,TrainOption opt)> buttons=new();
    List<(NClickableControl node,TrainOption opt)> choices=new();
    Vector2 Size=>tree.Root.GetVisibleRect().Size;
    static string NameOf(string raw)=>Regex.Replace(raw.TrimStart('%'),"([a-z0-9])([A-Z])","$1 $2").Trim();
    Vector2 Point(Control n)=>n.GetGlobalTransformWithCanvas()*(n.Size*.5f)/Size;
    bool Visible(Control n){
        if(n==null||!GodotObject.IsInstanceValid(n)||!n.IsVisibleInTree()||n.IsQueuedForDeletion()||n.Size.X<1||n.Size.Y<1)return false;
        var p=Point(n);
        return p.X>=0&&p.X<=1&&p.Y>=0&&p.Y<=1;
    }
    static IEnumerable<Node> Descendants(Node root){
        var stack=new Stack<Node>();if(root!=null)stack.Push(root);
        while(stack.Count>0){
            var n=stack.Pop();
            if(n is CanvasItem c&&!c.IsVisibleInTree()||n.IsQueuedForDeletion())continue;
            yield return n;
            foreach(var child in n.GetChildren())stack.Push(child);
        }
    }
    static string Title(NClickableControl b){
        if(b is MegaCrit.Sts2.Core.Nodes.Screens.MainMenu.NMainMenuContinueButton)return "Continue";
        if(b is MegaCrit.Sts2.Core.Nodes.CommonUi.NBackButton)return "Back";
        if(b.GetType().Name=="NConfirmButton")return "Confirm";
        if(b.GetParent() is NCardHolder card&&card.CardModel!=null)return card.CardModel.Title;
        if(b is NMapPoint m)return NameOf(m.Point.PointType.ToString());
        foreach(var n in Descendants(b)){
            string t=n is Label l?l.Text:n is RichTextLabel r?r.GetParsedText():null;
            if(!string.IsNullOrWhiteSpace(t))return t.Split('\n')[0].Trim();
        }
        return NameOf(b.Name.ToString().Replace("_button","").Replace("Button",""));
    }
    TrainOption Option(NClickableControl b,string action,string name){
        var p=Point(b);return new(){id=unchecked((int)b.GetInstanceId()),title=name.Length>40?name.Substring(0,39)+"…":name,action=action,x=p.X,y=p.Y};
    }
    static string BattleAction(NClickableControl b)=>b.GetType().Name switch{
        "NEndTurnButton"=>"end","NDrawPileButton"=>"draw","NDiscardPileButton"=>"discard",
        "NExhaustPileButton"=>"exhaust","NTopBarMapButton"=>"map","NTopBarDeckButton"=>"deck",_=>null
    };
    static bool Enabled(NClickableControl b)=>b.IsEnabled&&(b is not NMapPoint m||m.State==MapPointState.Travelable);
    TrainState Read(){
        var s=new TrainState();
        var ctx=ActiveScreenContext.Instance?.GetCurrentScreen();
        var root=ctx as Node;
        var run=RunManager.Instance;
        if(run?.IsInProgress==true&&run.NetService==null){s.screen="Loading";selected=null;staged=0;return s;}
        if(run?.IsInProgress==true&&!run.IsSingleplayerOrFakeMultiplayer){s.screen="Multiplayer · controls off";selected=null;staged=0;return s;}
        if(root==null){s.screen="Loading";selected=null;staged=0;return s;}
        var id=root.GetInstanceId();
        if(id!=lastScreen){selected=null;staged=0;page=0;lastScreen=id;}
        s.screen=NameOf(root.GetType().Name.TrimStart('N'));
        var cm=CombatManager.Instance;var h=NPlayerHand.Instance;
        buttons.Clear();choices.Clear();hand.Clear();targets.Clear();
        if(root is NCombatRoom room&&cm.IsInProgress&&h!=null&&!h.IsInCardSelection){
            var combat=cm.DebugOnlyGetState();var me=combat==null?null:LocalContext.GetMe(combat);
            if(me==null){s.screen="Waiting for combat";return s;}
            s.active=true;s.turn=combat.RoundNumber;s.floor=run.DebugOnlyGetState()?.TotalFloor??0;
            s.ember=me.PlayerCombatState?.Energy??0;s.phase=combat.CurrentSide.ToString();
            s.ready=combat.CurrentSide==CombatSide.Player&&!cm.PlayerActionsDisabled&&!cm.IsPaused&&!cm.IsEnding&&!cm.IsEnemyTurnStarted&&!cm.EndingPlayerTurnPhaseOne&&!cm.EndingPlayerTurnPhaseTwo&&!h.InCardPlay;
            hand.AddRange(h.ActiveHolders.Where(x=>x.CardModel!=null&&x.IsVisibleInTree()).Take(10));
            s.cards=hand.Select(x=>{
                var c=x.CardModel;var p=Point(x);
                var why=c.CanPlay(out var reason,out _)?string.Empty:NameOf(reason.ToString());
                return new TrainCard{name=c.Title,id=x.GetInstanceId().ToString(),cost=c.EnergyCost.GetResolved(),x=p.X,y=p.Y,reason=why};
            }).ToArray();
            if(!s.ready||!hand.Any(c=>c.CardModel==selected))selected=null;
            if(selected!=null){
                s.slot=hand.FindIndex(x=>x.CardModel==selected)+1;
                if(!selected.IsValidTarget(null)){
                    targets.AddRange(room.CreatureNodes.Where(n=>Visible(n.Hitbox)&&selected.IsValidTarget(n.Entity)).OrderBy(n=>Point(n.Hitbox).X));
                    var index=targets.FindIndex(n=>n.GetInstanceId()==targetId);
                    if(index<0&&targets.Count>0)index=0;
                    targetId=index<0?0:targets[index].GetInstanceId();s.target=index+1;s.targets=targets.Count;s.hasTarget=index>=0;
                    s.points=targets.Select((n,i)=>{var p=Point(n.Hitbox);return new TrainOption{id=unchecked((int)n.GetInstanceId()),title=n.Entity.Name,x=p.X,y=p.Y,action=i==index?"confirm":i<index?"left":"right"};}).ToArray();
                }
                s.canPlay=selected.CanPlayTargeting(s.target>0?targets[s.target-1].Entity:null);
            }else if(s.ready){
                // Combat controls and the top bar live in different Godot branches.
                var ui=room.Ui;
                IEnumerable<Node> nodes=Descendants(ui);
                var global=MegaCrit.Sts2.Core.Nodes.NRun.Instance?.GlobalUi;
                if(global!=null)nodes=nodes.Concat(Descendants(global));
                foreach(var b in nodes.OfType<NClickableControl>().Distinct()){
                    var act=BattleAction(b);if(act==null||!Enabled(b)||!Visible(b))continue;
                    var pc=me.PlayerCombatState;
                    int count=act switch{"draw"=>pc.DrawPile.Cards.Count,"discard"=>pc.DiscardPile.Cards.Count,"exhaust"=>pc.ExhaustPile.Cards.Count,_=>-1};
                    if(count==0)continue;
                    var title=act switch{"end"=>"End turn","draw"=>"Draw pile","discard"=>"Discard pile","exhaust"=>"Exhaust pile","deck"=>"Deck",_=>"Map"};
                    buttons.Add((b,Option(b,act,count<0?title:title+" ("+count+")")));
                }
                s.options=buttons.Select(b=>b.opt).ToArray();
            }
            s.hand="Combat/"+s.ember+"/"+string.Join(",",s.points.Select(p=>p.id))+"/"+string.Join(",",s.cards.Select(c=>c.reason));
        }else{
            selected=null;s.hand="Menu/"+id;
            foreach(var b in Descendants(root).OfType<NClickableControl>()){
                if(!Enabled(b)||!Visible(b)||b is NCardHolderHitbox&&b.GetParent() is NHandCardHolder&&h?.IsInCardSelection!=true)continue;
                if(root is NMapScreen map && (b is NMapPoint ? !map.IsTravelEnabled : b is not MegaCrit.Sts2.Core.Nodes.CommonUi.NBackButton && !b.Name.ToString().Contains("Back",StringComparison.OrdinalIgnoreCase)))continue;
                var title=Title(b);if(string.IsNullOrWhiteSpace(title))continue;
                choices.Add((b,Option(b,"choice",title)));
            }
            choices=choices.OrderBy(o=>(int)Math.Round(o.opt.y*32)).ThenBy(o=>o.opt.x).ToList();
            if(!choices.Any(x=>x.node.GetInstanceId()==staged))staged=0;
            page=Math.Clamp(page,0,Math.Max(0,(choices.Count-1)/10));
            buttons.AddRange(choices.Skip(page*10).Take(10));
            s.options=buttons.Select(o=>o.opt).ToArray();
            s.menuSlot=buttons.FindIndex(x=>x.node.GetInstanceId()==staged)+1;s.ready=buttons.Count>0;
        }
        return s;
    }
    (bool,string) Act(TrainState s,string action){
        if(!s.ready)return(false,"No available action");
        if(!s.active){
            if(action=="up"||action=="down"){
                var index=choices.FindIndex(o=>o.node.GetInstanceId()==staged);
                index=index<0?(action=="down"?0:choices.Count-1):(index+(action=="up"?-1:1)+choices.Count)%choices.Count;
                page=index/10;staged=choices[index].node.GetInstanceId();return(true,"Selected "+choices[index].opt.title);
            }
            if(action=="cancel"){staged=0;return(true,"Choice cancelled");}
            if(action.StartsWith("card")&&int.TryParse(action.Substring(4),out var n)&&n>0&&n<=buttons.Count){
                staged=buttons[n-1].node.GetInstanceId();return(true,"Selected "+buttons[n-1].opt.title);
            }
            if(action!="confirm"||s.menuSlot<=0)return(false,"Select a numbered choice");
            var item=buttons[s.menuSlot-1];staged=0;return Activate(item);
        }
        if(s.slot>0){
            if(action=="cancel"){selected=null;targetId=0;return(true,"Card cancelled");}
            if(action=="left"||action=="right"){
                int next=s.target-1+(action=="left"?-1:1);
                if(next<0||next>=targets.Count)return(false,"No further target");
                targetId=targets[next].GetInstanceId();return(true,"Target "+targets[next].Entity.Name);
            }
            if(action!="confirm"||!s.canPlay)return(false,"Confirm or cancel the selected card");
            var card=selected;var target=s.target>0?targets[s.target-1].Entity:null;
            if(!card.TryManualPlay(target))return(false,"Game declined play");
            selected=null;targetId=0;return(true,"Played "+card.Title);
        }
        if(action.StartsWith("card")&&int.TryParse(action.Substring(4),out var i)&&i>=1&&i<=hand.Count){
            if(s.cards[i-1].reason!="")return(false,s.cards[i-1].reason);
            selected=hand[i-1].CardModel;targetId=0;return(true,"Selected "+selected.Title);
        }
        var btn=buttons.Find(o=>o.opt.action==action);return btn.node==null?(false,"Action unavailable"):Activate(btn);
    }
    (bool,string) Activate((NClickableControl node,TrainOption opt) x){
        if(!Visible(x.node)||!Enabled(x.node))return(false,"Choice unavailable");
        x.node.ForceClick();return(true,x.opt.title);
    }
}
