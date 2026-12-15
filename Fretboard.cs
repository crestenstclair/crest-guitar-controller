using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;

record FretNote(int String, int Fret, string Note);
record FretGuide(string Action, string Title, FretNote[] Notes, int Next, bool Retry)
{
    public bool Valid() => (Action == "end" || CardSlot() is >= 1 and <= 10) &&
        Title is { Length: > 0 and <= 110 } && Notes is { Length: > 0 and <= 24 } &&
        Next >= (Action == "end" ? -1 : 0) && Next <= Notes.Length &&
        Notes.All(n => n is { String: >= 0 and <= 5, Fret: >= 0 and <= 23, Note.Length: > 0 and <= 8 });
    int CardSlot() => Action?.StartsWith("card",StringComparison.Ordinal)==true && int.TryParse(Action.AsSpan(4),out int slot)?slot:0;
    public bool Available(TrainState? b){
        if(b is not { active:true, ready:true, slot:0 })return false;
        if(Action=="end")return b.options.Any(o=>o.action=="end");
        int slot=CardSlot();
        return slot>=1 && slot<=b.cards.Length && b.cards[slot-1].reason=="";
    }
}

static class Fretboard
{
    public const int Width=400, Height=232;
    static readonly string[] Strings=["low E","A","D","G","B","high E"];
    static readonly Color Paper=Color.FromArgb(19,29,33), Line=Color.FromArgb(82,100,100),
        Text=Color.FromArgb(232,239,231), Gold=Color.FromArgb(255,209,125), Mint=Color.FromArgb(168,237,186);

    public static void Draw(Graphics g,RectangleF bounds,FretGuide guide)
    {
        var state=g.Save();
        try{
            g.TranslateTransform(bounds.X,bounds.Y);
            g.ScaleTransform(bounds.Width/Width,bounds.Height/Height);
            g.SmoothingMode=SmoothingMode.AntiAlias;g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
            using var paper=new SolidBrush(Paper);using var ink=new SolidBrush(Text);
            using var accent=new SolidBrush(guide.Retry?Color.Salmon:Gold);using var completed=new SolidBrush(Mint);
            using var grid=new Pen(Line);using var future=new SolidBrush(Color.FromArgb(49,71,75));
            using var heading=new Font("Segoe UI",16,FontStyle.Bold,GraphicsUnit.Pixel);
            using var font=new Font("Segoe UI",13,FontStyle.Regular,GraphicsUnit.Pixel);
            using var bold=new Font("Segoe UI",13,FontStyle.Bold,GraphicsUnit.Pixel);
            using var centered=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center};
            g.FillRectangle(paper,0,0,Width,Height);g.DrawRectangle(grid,0,0,Width-1,Height-1);
            var title=(guide.Action=="end"?"End turn":"Card "+guide.Action[4..])+"   ·   "+guide.Title;
            g.DrawString(title,heading,ink,new RectangleF(10,5,Width-20,24));
            var notes=guide.Notes;
            int next=Math.Clamp(guide.Next,0,notes.Length-1);
            var n=notes[next];
            string detail=guide.Next<0?(guide.Retry?"Retry on open low E":"Cue: open low E")+"   →   ":
                (guide.Next+1)+" / "+notes.Length+"   ·   ";
            detail+=n.Note+" on "+Strings[n.String]+" string, fret "+n.Fret;
            g.DrawString(guide.Next==notes.Length?"Complete":detail,font,accent,10,31);
            int low=notes.Min(n=>n.Fret),high=notes.Max(n=>n.Fret);
            int count=Math.Max(4,high-low+1);
            const float left=58,right=388,top=82,row=24;
            float cell=(right-left)/count;
            for(int f=0;f<count;f++){
                float x=left+f*cell;
                g.DrawString((low+f).ToString(),bold,ink,new RectangleF(x,55,cell,20),centered);
                g.DrawLine(grid,x,top-5,x,top+5*row+5);
            }
            g.DrawLine(grid,right,top-5,right,top+5*row+5);
            for(int s=0;s<6;s++){
                float y=top+(5-s)*row;
                g.DrawString(Strings[s],font,ink,new RectangleF(4,y-10,50,20),centered);
                g.DrawLine(grid,left,y,right,y);
            }
            for(int i=0;i<notes.Length;i++){
                var pos=notes[i];
                float x=left+(pos.Fret-low+.5f)*cell,y=top+(5-pos.String)*row;
                var rect=new RectangleF(x-11,y-10,22,20);
                bool current=i==next&&guide.Next<notes.Length;
                g.FillEllipse(current?accent:i<next?completed:future,rect);
                g.DrawString((i+1).ToString(),bold,current||i<next?paper:ink,rect,centered);
            }
            g.DrawString("Numbers show picking order",font,ink,10,211);
        }finally{g.Restore(state);}
    }

    public static byte[] Png(FretGuide guide){
        using var img=new Bitmap(Width*2,Height*2);
        using(var g=Graphics.FromImage(img))Draw(g,new(0,0,img.Width,img.Height),guide);
        using var stream=new MemoryStream();img.Save(stream,ImageFormat.Png);return stream.ToArray();
    }
}
