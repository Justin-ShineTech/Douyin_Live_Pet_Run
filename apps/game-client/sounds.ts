import type {RunCue} from './scene.ts';

const clips=['ambience','jump','land','cheer'] as const;
type Clip=typeof clips[number];

export class LocalSounds {
  private context:AudioContext|null=null;
  private gain:GainNode|null=null;
  private buffers=new Map<Clip,AudioBuffer>();
  private loading=new Set<Clip>();
  private playing=new Set<AudioBufferSourceNode>();
  private loop:AudioBufferSourceNode|null=null;
  private enabled=false;
  private owned=false;
  private volume=.35;
  private ducked=false;
  private lastCue=-Infinity;

  attach(context:AudioContext){
    this.context=context;
    this.gain=context.createGain();
    this.gain.gain.value=this.volume;
    this.gain.connect(context.destination);
  }

  configure(enabled:boolean,volume:number){
    this.enabled=enabled;
    this.volume=Math.max(0,Math.min(1,volume));
    this.updateGain();
    this.updateSources();
  }

  setOwned(owned:boolean){
    this.owned=owned;
    this.updateSources();
  }

  duck(ducked:boolean){
    this.ducked=ducked;
    this.updateGain();
  }

  private updateGain(){
    if(this.gain&&this.context)this.gain.gain.setTargetAtTime(this.volume*(this.ducked ? .32 : 1),this.context.currentTime,.065);
  }

  private updateSources(){
    if(!this.enabled||!this.owned){
      this.loop?.stop();this.loop?.disconnect();this.loop=null;
      for(const source of this.playing){source.stop();source.disconnect();}
      this.playing.clear();
      return;
    }
    const context=this.context;
    if(!context)return;
    for(const clip of clips){
      if(this.buffers.has(clip)||this.loading.has(clip))continue;
      this.loading.add(clip);
      void fetch('/audio/'+clip+'.wav').then(async response=>{
        if(!response.ok)throw new Error('Local sound missing');
        this.buffers.set(clip,await context.decodeAudioData(await response.arrayBuffer()));
        if(clip==='ambience')this.startLoop();
      }).catch(()=>{/* Sound effects may be disabled or missing in a local build. */})
        .finally(()=>this.loading.delete(clip));
    }
    this.startLoop();
  }

  private startLoop(){
    if(this.loop||!this.enabled||!this.owned||this.context?.state!=='running'||!this.gain)return;
    const buffer=this.buffers.get('ambience');
    if(!buffer)return;
    this.loop=this.context.createBufferSource();
    this.loop.buffer=buffer;
    this.loop.loop=true;
    this.loop.connect(this.gain);
    this.loop.start();
  }

  play(cue:RunCue){
    if(!this.owned||!this.enabled||this.context?.state!=='running'||!this.gain||this.playing.size>=2)return;
    const buffer=this.buffers.get(cue),now=this.context.currentTime;
    if(!buffer||now-this.lastCue<.12)return;
    this.lastCue=now;
    const source=this.context.createBufferSource();
    source.buffer=buffer;source.connect(this.gain);
    this.playing.add(source);
    source.onended=()=>{source.disconnect();this.playing.delete(source);};
    source.start();
  }
}
