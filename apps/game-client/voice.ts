import {VoiceQueue} from '../../packages/audio-engine/queue.ts';
import {priorityFor,type VoiceIntent} from '../../packages/audio-engine/catalog.ts';
import {LocalSounds} from './sounds.ts';

export type VoiceView={state:'off'|'ready'|'loading'|'playing'|'unavailable';queued:number;provider:string};
export class VoicePlayer {
  readonly sounds=new LocalSounds();
  private q=new VoiceQueue();
  private context:AudioContext|null=null;
  private gain:GainNode|null=null;
  private source:AudioBufferSourceNode|null=null;
  private request:AbortController|null=null;
  private timer:number|undefined;
  private active=false;
  private generation=0;
  private owned=false;
  private round=0;
  private finishIntent:VoiceIntent|null=null;
  private volume=.8;
  private status:VoiceView={state:'off',queued:0,provider:''};
  constructor(private emit:(s:VoiceView)=>void,private finishSettled:(intent:VoiceIntent)=>void){}
  private report(s:VoiceView['state'],provider=this.status.provider){
    this.status={state:s,queued:this.q.size(),provider};this.emit(this.status);
  }
  async unlock(){
    if(!this.context){
      this.context=new AudioContext();this.gain=this.context.createGain();
      this.gain.gain.value=this.volume;this.gain.connect(this.context.destination);
      this.sounds.attach(this.context);
    }
    await this.context.resume();
  }
  setOwned(owned:boolean){
    if(this.owned===owned)return;
    this.owned=owned;
    this.sounds.setOwned(owned);
    if(!owned){this.cancel();this.report('off');}
    else this.report('ready');
  }
  setRound(round:number){
    if(round===this.round)return;
    this.round=round;this.cancel();this.q.reset(round);
    this.report(this.owned?'ready':'off');
  }
  setVolume(v:number){this.volume=Math.max(0,Math.min(1,v));if(this.gain)this.gain.gain.value=this.volume;}
  enqueue(i:VoiceIntent){
    if(!this.owned||!this.context||!this.q.enqueue(i))return;
    if(i.clip==='finish')this.finishIntent=i;
    this.report(this.status.state);
    this.drain();
  }
  preview(){this.enqueue({id:'preview:'+Date.now(),clip:'preview',round:this.round,createdAt:Date.now(),priority:priorityFor('preview'),test:true});}
  clear(){this.cancel();this.report(this.owned?'ready':'off');}
  private settleFinish(){
    const intent=this.finishIntent;
    this.finishIntent=null;
    if(intent)this.finishSettled(intent);
  }
  private cancel(){
    this.generation++;this.active=false;this.q.clear();window.clearTimeout(this.timer);this.timer=undefined;
    this.request?.abort();this.request=null;
    if(this.source){this.source.onended=null;try{this.source.stop();}catch{}this.source.disconnect();this.source=null;}
    this.sounds.duck(false);
    this.settleFinish();
  }
  private drain(){
    if(!this.owned||this.active||this.timer!==undefined||!this.context||!this.gain)return;
    const i=this.q.take();if(!i){this.settleFinish();return;}
    this.active=true;
    const generation=this.generation,context=this.context,gain=this.gain,abort=new AbortController();
    this.request=abort;
    this.report('loading');
    const timeout=window.setTimeout(()=>abort.abort(),13500);
    const valid=()=>generation===this.generation&&this.owned;
    const finish=(failed=false)=>{
      if(!valid())return;
      this.active=false;this.source=null;this.request=null;
      this.sounds.duck(false);
      if(i.clip==='finish')this.settleFinish();
      this.report(failed?'unavailable':'ready');
      this.timer=window.setTimeout(()=>{this.timer=undefined;this.drain();},2000);
    };
    (async()=>{
      try{
        const r=await fetch('/api/voice/'+encodeURIComponent(i.clip),{signal:abort.signal});
        if(!r.ok)throw Error('Local voice unavailable');
        const b=await context.decodeAudioData(await r.arrayBuffer());
        if(!valid())return;
        if(Date.now()-i.createdAt>=15000||b.duration>15||context.state!=='running'){finish(context.state!=='running');return;}
        const source=context.createBufferSource();source.buffer=b;source.connect(gain);
        this.source=source;
        source.onended=()=>{source.disconnect();finish();};
        this.report('playing',r.headers.get('X-Voice-Provider')||'local');
        this.sounds.duck(true);
        source.start();
      }catch{if(valid())finish(true);}
      finally{window.clearTimeout(timeout);}
    })();
  }
  destroy(){this.owned=false;this.sounds.setOwned(false);this.cancel();void this.context?.close().catch(()=>{});}
}
