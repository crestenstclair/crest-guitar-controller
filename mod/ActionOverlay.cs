using System;
using System.Collections.Generic;
using System.Reflection;
using System.Text.RegularExpressions;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using ShinyShoe;
using TMPro;

internal sealed partial class TrainLink
{
    static readonly MethodInfo Project = typeof(CommonSelectionBehavior).GetMethod("TransformWorldPointToScreenPoint",Private);
    void MarkTargets(TrainState s){
        var list=Targets?.GetValue(picker) as List<TargetValidator.TargetWrapper>;
        if(list==null||Project==null)return;
        var points=new List<TrainOption>();
        for(int i=0;i<list.Count;i++){
            var target=list[i];if(target==null)continue;
            var p=(Vector2)Project.Invoke(picker,new object[]{target.GetCurrentTargetWorldPosition()});
            var unit=target.GetParamCharacterState();
            points.Add(new TrainOption {id=i+1,x=p.x/Screen.width,y=1-p.y/Screen.height,
                title=unit?.GetName()??("Position "+(i+1)), action=i+1==s.target?"confirm":i+1<s.target?"left":"right"});
        }
        s.points=points.ToArray();
    }
    static T Ref<T>(object o,string n) where T:class => o?.GetType().GetField(n,Private)?.GetValue(o) as T;
    static bool Locate(Button btn,out Vector2 pos){
        pos=Vector2.zero;
        if(!btn||!btn.isActiveAndEnabled||!btn.IsInteractable()||!btn.gameObject.activeInHierarchy)return false;
        if(btn is GameUISelectableButton g&&!g.CanBeActivated())return false;
        var canvas=btn.GetComponentInParent<Canvas>()?.rootCanvas;
        if(!canvas||!canvas.enabled)return false;
        var rect=btn.transform as RectTransform;
        if(!rect||rect.rect.width<1||rect.rect.height<1||rect.lossyScale.x==0)return false;
        foreach(var cg in btn.GetComponentsInParent<CanvasGroup>()){
            if(!cg.interactable||!cg.blocksRaycasts||cg.alpha<.2f)return false;
            if(cg.ignoreParentGroups)break;
        }
        pos=RectTransformUtility.WorldToScreenPoint(canvas.renderMode==RenderMode.ScreenSpaceOverlay?null:canvas.worldCamera,rect.TransformPoint(rect.rect.center));
        return pos.x>0&&pos.x<Screen.width&&pos.y>0&&pos.y<Screen.height;
    }
    BattleHud bar;
    Hud top;
    void BattleButtons(TrainState s){
        if(!bar)bar=UnityEngine.Object.FindObjectOfType<BattleHud>();
        if(!top)top=UnityEngine.Object.FindObjectOfType<Hud>();
        var buttons=new List<TrainOption>();
        void Add(Button btn,string action,string name){
            if(!Locate(btn,out var p))return;
            buttons.Add(new TrainOption{title=name,action=action,id=btn.GetInstanceID(),x=p.x/Screen.width,y=1-p.y/Screen.height});
        }
        if(bar){
            var end=Ref<EndTurnUI>(bar,"endTurnButton");
            var undo=Ref<UndoTurnUI>(bar,"undoTurnButton");
            if(end&&end.Active)Add(end.Button,"end",s.placement?"End deployment":"End turn");
            if(undo&&undo.Active){
                var save=Ref<SaveManager>(bar,"saveManager");
                if(save&&!save.IsUndoDisabledByMutator()){
                    s.undoMs=Mathf.Clamp(Mathf.CeilToInt(save.GetBalanceData().GetAnimationTimingData().holdToSkipDelay*1000)+100,150,2500);
                    Add(undo.Button,"undo","Undo");
                }
            }
            Add(Ref<CardPileCountUI>(bar,"deckUI")?.Button,"draw","Draw pile");
            Add(Ref<CardPileCountUI>(bar,"discardUI")?.Button,"discard","Discard");
            Add(Ref<CardPileCountUI>(bar,"exhaustedUI")?.Button,"exhaust","Exhaust");
            Add(Ref<CardPileCountUI>(bar,"eatenUI")?.Button,"eaten","Eaten");
        }
        if(top){
            Add(Ref<Button>(top,"deckButtonComponent"),"deck","Deck");
            Add(Ref<Button>(top,"settingsButton"),"cancel","Menu");
            var speed=Ref<GameSpeedUI>(top,"gameSpeedUI");
            if(speed)Add(speed.GetComponentInChildren<Button>(),"speed","Speed");
            Add(Ref<Button>(top,"minimapButton"),"map","Map");
            Add(Ref<Button>(top,"dragonsHoardButton"),"hoard","Hoard");
        }
        s.options=buttons.ToArray();
    }
    Button staged;
    string menuScreen="";
    readonly Dictionary<int,Button> menuButtons=new Dictionary<int,Button>();
    readonly List<RaycastResult> rayHits=new List<RaycastResult>();
    static string Caption(Button btn){
        var card=btn.GetComponentInParent<CardUI>();
        var node=btn.GetComponentInParent<MapNodeUI>();
        string t=card?card.GetCardState()?.GetTitle():node?node.GetMapNodeDataName():null;
        if(string.IsNullOrWhiteSpace(t))
            foreach(var text in btn.GetComponentsInChildren<TMP_Text>()){
                if(!text.enabled||string.IsNullOrWhiteSpace(text.text))continue;
                t=text.text;break;
            }
        if(string.IsNullOrWhiteSpace(t)){
            t=btn.name=="Button"?btn.transform.parent.name:btn.name;
            t=Regex.Replace(t.Replace("(Clone)","").Replace("Button",""),"([a-z])([A-Z])","$1 $2");
        }
        t=Regex.Replace(Regex.Replace(t,"<[^>]*>",""),@"\s+"," ").Trim();
        if(t=="Q"||t=="Esc"||t=="Close"||t=="X")return "Close";
        t=Regex.Replace(t,@"\s+button$","",RegexOptions.IgnoreCase);
        return t.Length>22?t.Substring(0,21)+"…":t;
    }
    bool Hit(Button btn,Vector2 p){
        if(!EventSystem.current)return false;
        rayHits.Clear();
        EventSystem.current.RaycastAll(new PointerEventData(EventSystem.current){position=p},rayHits);
        return rayHits.Count>0&&rayHits[0].gameObject.GetComponentInParent<Button>()==btn;
    }
    void Menu(TrainState s){
        if(s.screen!=menuScreen){staged=null;menuScreen=s.screen;}
        menuButtons.Clear();
        if(s.screen=="Game"||!screens||s.screen=="Loading"||s.screen=="NONE"||!Enum.TryParse(s.screen,out ScreenName screen))return;
        var root=screens.GetScreen(screen) as Component;
        if(!root||!root.gameObject.activeInHierarchy)return;
        var items=new List<TrainOption>();
        foreach(var b in root.GetComponentsInChildren<Button>()){
            if(!Locate(b,out var pos)||!Hit(b,pos))continue;
            var map=b.GetComponentInParent<MapNodeUI>();
            if(map&&!map.CanActivate)continue;
            var corners=new Vector3[4];
            ((RectTransform)b.transform).GetWorldCorners(corners);
            var cv=b.GetComponentInParent<Canvas>().rootCanvas;
            Camera cam=cv.renderMode==RenderMode.ScreenSpaceOverlay?null:cv.worldCamera;
            Vector2 span=RectTransformUtility.WorldToScreenPoint(cam,corners[2])-RectTransformUtility.WorldToScreenPoint(cam,corners[0]);
            int id=b.GetInstanceID();
            menuButtons[id]=b;
            var title=Caption(b);
            if(title==""||title=="Class Icons UI")continue;
            items.Add(new TrainOption{id=id,width=Mathf.Abs(span.x),height=Mathf.Abs(span.y),title=title,action="choice",x=pos.x/Screen.width,y=1-pos.y/Screen.height});
        }
        items.Sort((a,b)=>{
            int row=Mathf.RoundToInt(a.y*25).CompareTo(Mathf.RoundToInt(b.y*25));
            return row!=0?row:a.x.CompareTo(b.x);
        });
        if(items.Count>10)items.RemoveRange(10,items.Count-10);
        s.options=items.ToArray();
        s.menuSlot=staged?items.FindIndex(o=>o.id==staged.GetInstanceID())+1:0;
        if(s.menuSlot==0)staged=null;
    }
    string MenuAction(string action,TrainState s){
        if(action=="cancel"){staged=null;success=true;return "Choice cancelled";}
        if((action=="up"||action=="down")&&s.options.Length>0){
            // The menu list follows the visible numbered choices. Moving never clicks.
            int count=s.options.Length;
            int index=s.menuSlot==0?(action=="up"?count-1:0):
                (s.menuSlot-1+(action=="up"?-1:1)+count)%count;
            var option=s.options[index];
            staged=menuButtons[option.id];success=true;return "Selected "+option.title;
        }
        if(action.StartsWith("card")&&int.TryParse(action.Substring(4),out var n)&&n>=1&&n<=s.options.Length){
            var o=s.options[n-1];
            staged=menuButtons[o.id];success=true;return "Selected "+o.title;
        }
        if(action!="confirm"||!staged||s.menuSlot==0)return "Choose a highlighted option";
        if(!Locate(staged,out var pos)||!Hit(staged,pos))return "Choice no longer available";
        var btn=staged;staged=null;
        var evt=new PointerEventData(EventSystem.current){position=pos,button=PointerEventData.InputButton.Left,clickCount=1};
        ExecuteEvents.Execute(btn.gameObject,evt,ExecuteEvents.pointerClickHandler);
        success=true;return "Activated "+s.options[s.menuSlot-1].title;
    }
}

// Draw on the game's final canvas. Labels have no graphic raycaster and can never
// intercept the underlying game's mouse, controller or keyboard navigation.
internal sealed class ActionOverlay
{
    sealed class Tag { public RectTransform box;public Image panel,accent;public Text text; }
    Canvas canvas;
    Font face;
    readonly List<Tag> pool=new List<Tag>();
    readonly List<Rect> used=new List<Rect>();
    int cursor;
    string lastFeedback="";
    float changed;
    float W,H,S;
    const string Green="A5F3BC",Gold="FFD07D",Blue="9BDFFF",Red="FF9C92";
    static RectTransform Node(string name,Transform parent){
        var go=new GameObject(name,typeof(RectTransform));
        var rt=(RectTransform)go.transform;
        rt.SetParent(parent,false);rt.anchorMin=rt.anchorMax=rt.pivot=new Vector2(0,1);
        return rt;
    }
    void Init(){
        var root=new GameObject("Crest • Actions",typeof(RectTransform),typeof(Canvas),typeof(CanvasGroup));
        UnityEngine.Object.DontDestroyOnLoad(root);
        canvas=root.GetComponent<Canvas>();canvas.renderMode=RenderMode.ScreenSpaceOverlay;
        canvas.sortingOrder=32760;canvas.pixelPerfect=true;
        var group=root.GetComponent<CanvasGroup>();group.interactable=false;group.blocksRaycasts=false;
        face=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        pool.Clear();
    }
    Tag NewTag(){
        var r=Node("Action",canvas.transform);
        var bg=r.gameObject.AddComponent<Image>();bg.raycastTarget=false;bg.color=new Color(.031f,.067f,.09f,.96f);
        var line=Node("Mark",r).gameObject.AddComponent<Image>();line.raycastTarget=false;
        var t=Node("Label",r).gameObject.AddComponent<Text>();
        t.raycastTarget=false;t.font=face;t.fontStyle=FontStyle.Bold;t.alignment=TextAnchor.MiddleCenter;t.supportRichText=true;
        t.horizontalOverflow=HorizontalWrapMode.Wrap;t.verticalOverflow=VerticalWrapMode.Overflow;
        return new Tag{box=r,panel=bg,accent=line,text=t};
    }
    static string Clean(string v)=>(v??"").Replace("<","‹").Replace(">","›").Replace("♯","#").Replace("♭","b");
    void TagAt(float x,float y,string title,string phrase,float width,string color=Green,int font=17,bool below=false){
        if(cursor>=pool.Count)pool.Add(NewTag());
        var a=pool[cursor++];
        if(!a.box.gameObject.activeSelf)a.box.gameObject.SetActive(true);
        int px=Mathf.Max(13,Mathf.RoundToInt(font*S));width=Mathf.Min(width*S,W-16);
        var text=a.text;text.fontSize=px;
        text.rectTransform.sizeDelta=new Vector2(width-12,100);
        text.text=string.IsNullOrEmpty(phrase)?"<color=#"+color+">"+Clean(title)+"</color>":
            "<size="+Mathf.RoundToInt(px*.84f)+">"+Clean(title)+"</size>\n<color=#"+color+">"+Clean(phrase)+"</color>";
        float height=Mathf.Ceil(text.preferredHeight+12*S);
        float left=Mathf.Clamp(x*W-width/2,7,W-width-7);
        float top=Mathf.Clamp(y*H-(below?0:height),7,H-height-7);
        Rect rect=new Rect(left,top,width,height);
        for(int i=0;i<used.Count;i++){
            if(!used[i].Overlaps(rect))continue;
            rect.y=below?used[i].yMax+5*S:used[i].yMin-height-5*S;
            if(rect.y<5||rect.yMax>H-5){rect.y=below?used[i].yMin-height-5*S:used[i].yMax+5*S;}
        }
        rect.y=Mathf.Clamp(rect.y,6,H-height-6);used.Add(rect);
        a.box.anchoredPosition=new Vector2(rect.x,-rect.y);a.box.sizeDelta=rect.size;
        text.rectTransform.sizeDelta=new Vector2(width-12,height);text.rectTransform.anchoredPosition=new Vector2(6,0);
        a.accent.rectTransform.sizeDelta=new Vector2(3*S,height);
        ColorUtility.TryParseHtmlString("#"+color,out var tint);a.accent.color=tint;
    }
    public void Hide(){if(canvas&&canvas.enabled)canvas.enabled=false;}
    public bool Render(TrainState s,TrainHud h){
        if(!h.show){Hide();return false;}
        if(!canvas)Init();
        W=Screen.width;H=Screen.height;S=Mathf.Clamp(Mathf.Min(H/1080f,W/1600f),.73f,2.4f);
        canvas.enabled=true;cursor=0;used.Clear();
        string mode=h.live?"CREST   LIVE":"CREST   REHEARSAL";
        string where=s.active?(s.placement?"Deployment":"Turn "+s.turn)+"    /    Floor "+s.floor+"    /    "+s.ember+" ember":s.screen;
        string phase=s.active?(!s.ready?(s.playing?"Resolving":"Waiting for your turn"):s.slot>0?"Choose target":"Select a card"):
            s.menuSlot>0?"Confirm choice":s.options.Length>0?"Choose an action":"Navigate";
        if(lastFeedback!=h.feedback){lastFeedback=h.feedback;changed=Time.unscaledTime;}
        var fresh=Time.unscaledTime-changed<2.2f&&h.feedback!="Ready";
        var activeMode=s.active?(s.slot>0?"Aim at a highlighted position":"Play the phrase above a card"):
            s.options.Length>0?"Pick a numbered fret on high E":"";
        if(!h.live)activeMode="Enable game controls in Crest to send actions";
        if(s.screen=="NONE"||s.screen=="Loading"||s.screen=="Connecting"){Hide();return false;}
        TagAt(.5f,s.active?.069f:.008f,mode+"     •     "+where+"     •     "+phase,fresh?h.heard+"    "+h.feedback:activeMode,666,fresh&&h.result=="miss"?Red:Green,16,true);
        if(s.active&&s.ready){
            if(s.slot>0&&s.slot<=s.cards.Length){
                TagAt(.5f,.174f,s.cards[s.slot-1].name+"    /    Cancel selection","Open B",235,Gold);
                foreach(var t in s.points){
                    if(t.x<0||t.x>1||t.y<0||t.y>1)continue;
                    int distance=Math.Abs(t.id-s.target);
                    string cue=t.id==s.target?(s.canPlay?"PLAY   High E x2":"Unavailable"):
                        (t.id<s.target?"Low E x2":"Open A")+(distance>1?"  ("+distance+" steps)":"");
                    TagAt(t.x,t.y-.055f,t.title,cue,166,t.id==s.target?Gold:Blue,17);
                }
                if(s.points.Length==0)TagAt(.5f,.27f,s.canPlay?"Play card":"Choose another floor",s.canPlay?"High E x2":"No valid target",260,s.canPlay?Gold:Red);
            }else{
                for(int i=0;i<s.cards.Length&&i<h.cards.Length;i++){
                    var c=s.cards[i];var prompt=Regex.Replace(h.cards[i],@"^\d+\s+","");
                    var why=Regex.Replace(c.reason,"([a-z])([A-Z])","$1 $2");
                    float width=Mathf.Clamp(W/S*.76f/Mathf.Max(1,s.cards.Length),138,218);
                    if(i>0&&s.cards[i-1].x>0)width=Mathf.Min(width,Mathf.Max(136,(c.x-s.cards[i-1].x)*W/S-8));
                    if(i+1<s.cards.Length&&s.cards[i+1].x>0)width=Mathf.Min(width,Mathf.Max(136,(s.cards[i+1].x-c.x)*W/S-8));
                    TagAt(c.x>0?c.x:.5f+(i-(s.cards.Length-1)*.5f)*.095f,Mathf.Clamp(c.y-.196f,.49f,.735f),
                        (i+1)+"   "+c.name,why!=""?why:prompt,width,why!=""||h.active==i+1&&h.result=="miss"?Red:Green,18);
                }
                foreach(var o in s.options){
                    if(!h.phrases.TryGetValue(o.action,out var notes))continue;
                    if(o.action=="undo"){TagAt(o.x,.993f,o.title,notes,114,Blue,15);continue;}
                    bool top=o.y<.35f;
                    TagAt(o.x,o.y+(top?.055f:o.action=="end"?-.107f:-.071f),o.title,notes,
                        o.action=="end"?260:146,o.action=="end"?Gold:Blue,16,top);
                }
            }
            if(s.up)TagAt(.5f,.24f,"Floor "+(s.floor+1)+"   UP",Cue(h,"higher"),158,Blue);
            if(s.down)TagAt(.5f,.67f,"Floor "+(s.floor-1)+"   DOWN",Cue(h,"lower"),158,Blue);
        }else if(!s.active){
            TagAt(.5f,.987f,"Menu navigation","Up   "+Cue(h,"up")+"     /     Down   "+Cue(h,"down"),330,Blue,16);
            for(int i=0;i<s.options.Length;i++){
                var o=s.options[i];bool active=s.menuSlot==i+1;
                float width=active?238:174;
                float edge=(o.width/2+(width/2+10)*S)/W;
                bool side=o.height<.16f*H&&(o.x-edge>width*S*.5f/W||o.x+edge<1-width*S*.5f/W);
                bool left=o.x<=.53f?o.x-edge>width*S*.5f/W:o.x+edge>1-width*S*.5f/W;
                float x=side?o.x+(left?-edge:edge):o.x;
                bool below=!side&&o.y<.3f;
                float y=side?o.y+24*S/H:o.y+(below?1:-1)*(o.height*.5f+7*S)/H;
                TagAt(x,y,o.title,active?"High E x2   •   B cancels":"High E fret "+(i+1),width,active?Gold:Green,16,below);
            }
            if(s.options.Length==0)TagAt(.5f,.88f,"Select   "+Cue(h,"confirm")+"     Back   "+Cue(h,"cancel"),"Left   "+Cue(h,"left")+"     Right   "+Cue(h,"right"),460,Blue);
            else if(s.menuSlot==0)TagAt(.08f,.92f,"Back","Open B",130,Blue);
        }
        for(int i=cursor;i<pool.Count;i++)if(pool[i].box.gameObject.activeSelf)pool[i].box.gameObject.SetActive(false);
        return cursor>0;
    }
    static string Cue(TrainHud h,string id)=>h.phrases.TryGetValue(id,out var notes)?notes:"";
}
