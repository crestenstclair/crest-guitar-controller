using System;
using System.Collections.Generic;
using Godot;
namespace Crest.Spire;
internal sealed partial class SpireGame {
    CanvasLayer layer;Control rootPanel;
    readonly List<(ColorRect bg,ColorRect edge,Label label)> tags=new();
    readonly List<Rect2> used=new();int cursor;
    static readonly Color Green=new("a5f3bc"),Blue=new("9bdfff"),Gold=new("ffd07d"),Red=new("ff9c92");
    string lastFeedback="";ulong feedbackTime;
    void Tag(float x,float y,string title,string detail,Color color,float width=198,bool wrap=false){
        if(cursor>=tags.Count){
            var bg=new ColorRect{Color=new Color(.035f,.047f,.073f,.96f),MouseFilter=Control.MouseFilterEnum.Ignore};
            var edge=new ColorRect{MouseFilter=Control.MouseFilterEnum.Ignore};var label=new Label{MouseFilter=Control.MouseFilterEnum.Ignore,HorizontalAlignment=HorizontalAlignment.Center,VerticalAlignment=VerticalAlignment.Center,ClipText=true};
            rootPanel.AddChild(bg);bg.AddChild(edge);bg.AddChild(label);tags.Add((bg,edge,label));
        }
        var (box,line,l)=tags[cursor++];float k=Mathf.Clamp(Mathf.Min(Size.X/1700f,Size.Y/1000f),.65f,1.65f);
        var font=l.GetThemeFont("font");
        var fontSize=(int)(16*k); float avail=width*k-12*k;
        int rows=1;
        if(wrap&&detail.Length>0){
            var lines=new List<string>();var lineText="";
            foreach(var word in detail.Split(' ',StringSplitOptions.RemoveEmptyEntries)){
                var joined=lineText==""?word:lineText+" "+word;
                if(lineText!=""&&font.GetStringSize(joined,HorizontalAlignment.Left,-1,fontSize).X>avail){lines.Add(lineText);lineText=word;}else lineText=joined;
            }
            if(lineText!="")lines.Add(lineText);
            detail=string.Join("\n",lines);rows=Math.Max(1,lines.Count);
        }
        var size=new Vector2(width*k,(detail==""?29:51+(rows-1)*22)*k);
        var p=new Vector2(Mathf.Clamp(x*Size.X-size.X/2,4,Size.X-size.X-4),Mathf.Clamp(y*Size.Y-size.Y/2,4,Size.Y-size.Y-4));
        for(int j=0;j<used.Count;j++)if(new Rect2(p,size).Intersects(used[j])){
            var yy=used[j].Position.Y-size.Y-3;
            p.Y=yy>=3?yy:Mathf.Min(Size.Y-size.Y-3,used[j].End.Y+3);
        }
        used.Add(new Rect2(p,size));box.Position=p;box.Size=size;box.Visible=true;
        line.Position=Vector2.Zero;line.Size=new Vector2(3*k,size.Y);line.Color=color;
        l.Text=detail==""?title:title+"\n"+detail;l.Position=new Vector2(5*k,0);l.Size=size-new Vector2(9*k,0);
        l.AddThemeFontSizeOverride("font_size",(int)(16*k));l.AddThemeColorOverride("font_color",color);
    }
    bool Draw(TrainState s){
        if(!hud.show||s.screen=="Loading"){if(layer!=null)layer.Visible=false;return false;}
        if(layer==null){
            layer=new CanvasLayer{Name="CrestSpireOverlay",Layer=120};tree.Root.AddChild(layer);
            rootPanel=new Control{Name="GuitarPrompts",MouseFilter=Control.MouseFilterEnum.Ignore};
            layer.AddChild(rootPanel);rootPanel.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect);
        }
        layer.Visible=true;cursor=0;used.Clear();
        var now=Time.GetTicksMsec();
        if(hud.feedback!=lastFeedback){lastFeedback=hud.feedback;feedbackTime=now;}
        var line=s.active?("Turn "+s.turn+"   ·   "+s.ember+" energy   ·   "+(s.ready?s.slot>0?"Choose target":"Choose a card":"Waiting for player turn")):s.screen;
        var hint=!hud.live?"Rehearsal · Enable controls in Crest":s.active?s.slot>0?"High E twice to play   ·   Open B cancels":"Play the exercise above a card":
           s.menuSlot>0?"High E twice to activate   ·   Open B cancels":"Choose the numbered fret on high E";
        if(hud.feedback!=""&&hud.feedback!="Ready"&&now-feedbackTime<2200)hint=hud.feedback;
        else if(hud.live&&hud.heard!="")hint+="   ·   "+hud.heard;
        Tag(.5f,.065f,(hud.live?"CREST LIVE":"CREST REHEARSAL")+"   ·   "+line,hint,hud.result=="miss"?Red:Green,550);
        if(s.active&&s.ready){
            if(s.slot>0){
                Tag(.5f,.76f,s.cards[s.slot-1].name,s.canPlay?"High E ×2 plays   ·   B cancels":"No legal target   ·   B cancels",Gold,315);
                for(int i=0;i<s.points.Length;i++){var p=s.points[i];
                    Tag(p.x,p.y-.105f,p.title,i==s.target-1?"PLAY · High E ×2":i<s.target-1?"Left · Low E ×2":"Right · Open A",i==s.target-1?Gold:Blue,172);
                }
            }else{
                for(int i=0;i<s.cards.Length;i++){
                    var c=s.cards[i];var str=i<hud.cards.Length?hud.cards[i]:"Card "+(i+1);
                    Tag(c.x,Mathf.Clamp(c.y-.155f,.59f,.8f),c.name+"   ·   "+c.cost,(c.reason!=""?c.reason:str),c.reason!=""||hud.active==i+1&&hud.result=="miss"?Red:Green,Math.Clamp(900f/Math.Max(1,s.cards.Length),130,225),true);
                }
                foreach(var o in s.options)if(hud.phrases.TryGetValue(o.action,out var cue))
                    Tag(o.x,o.y+(o.y>.5f?-.075f:.065f),o.title,cue,o.action=="end"?Gold:Blue,o.action=="end"?255:151);
            }
        }else if(!s.active){
            for(int i=0;i<s.options.Length;i++){var o=s.options[i];var sx=o.x>.62f?-.10f:.10f;
                Tag(Mathf.Clamp(o.x+sx,.065f,.935f),o.y,o.title,s.menuSlot==i+1?"High E ×2 · B cancels":"High E fret "+(i+1),s.menuSlot==i+1?Gold:Green,180);
            }
            if(s.options.Length>0)Tag(.5f,.955f,"Up F2 → F3   /   Down F3 → F2",choices.Count>10?"Choice page "+(page+1)+" / "+((choices.Count+9)/10):"",Blue,340);
        }
        for(int i=cursor;i<tags.Count;i++)tags[i].bg.Visible=false;return true;
    }
}
