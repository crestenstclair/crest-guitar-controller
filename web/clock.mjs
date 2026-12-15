// One render clock for the click, input timestamps and visible beat counter.
export class ClickClock {
  constructor(cfg,rate) {
    this.cfg=cfg;this.rate=rate;this.period=rate*60/cfg.bpm;this.index=-1;this.start=0;
  }
  render(out,frame,beat) {
    for(let i=0;i<out.length;i++) {
      const s=frame+i;
      if(s>=Math.round((this.index+1)*this.period)) {
        this.index++; this.start=s; beat(this.index);
      }
      const t=(s-this.start)/this.rate;
      const high=this.index%this.cfg.beats===0;
      out[i]=this.cfg.click&&t<.035 ? this.cfg.volume*Math.exp(-t*145)*Math.sin(2*Math.PI*(high?1450:950)*t):0;
    }
  }
}
