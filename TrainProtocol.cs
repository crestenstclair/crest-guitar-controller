using System;

[Serializable]
public sealed class TrainCard
{
    public string name = "", id = "", reason = "";
    public float x, y;
    public int cost;
}
[Serializable]
public sealed class TrainOption
{
    public string title="", action="";
    public int id;
    public float x,y,width,height;
}
[Serializable]
public sealed class TrainHud
{
    public bool show,live;
    public string[] cards=Array.Empty<string>();
    public string heard="",feedback="",result="";
    public int active,beat,beats;
    public System.Collections.Generic.Dictionary<string,string> phrases=new System.Collections.Generic.Dictionary<string,string>();
}
[Serializable]
public sealed class TrainState
{
    public string screen = "", phase = "", hand = "", error = "", selection = "";
    public bool active, playing, ready, hasTarget, placement, up, down, canPlay, rendered;
    public TrainOption[] options=Array.Empty<TrainOption>(), points=Array.Empty<TrainOption>();
    public int menuSlot,undoMs;
    public int turn, floor, ember, slot, target, targets;
    public float tx, ty;
    public TrainCard[] cards = Array.Empty<TrainCard>();
    public int ack;
    public bool success;
    public string message = "";

    public string Guard() => screen + "/" + phase + "/" + hand + "/" + turn + "/" + floor + "/" + slot + "/" + target + "/" +
        string.Join(",", Array.ConvertAll(cards, c => c.id))+"/"+menuSlot+"/"+
        string.Join(",", Array.ConvertAll(options, o => o.id))+"/"+ready+"/"+targets;
}
[Serializable]
public sealed class TrainCommand
{
    public string action = "", guard = "";
    public int seq, tick;
}
