import {isVoiceClip,type VoiceIntent} from './catalog.ts';
// Bounded queue; generic repeated lines coalesce without changing business events.
export class VoiceQueue {
  private queue:VoiceIntent[]=[];
  private seen=new Map<string,number>();
  private recent=new Map<string,number>();
  private round=0;
  private max:number;private ttl:number;private mergeMs:number;
  constructor(max=20,ttl=15000,mergeMs=10000){this.max=max;this.ttl=ttl;this.mergeMs=mergeMs;}
  reset(round:number){this.round=round;this.queue=[];this.seen.clear();this.recent.clear();}
  clear(){this.queue=[];}
  size(){return this.queue.length;}
  private prune(now:number){
    this.queue=this.queue.filter(i=>now-i.createdAt<this.ttl&&i.createdAt<=now+1000);
    for(const [id,t] of this.seen)if(now-t>=this.ttl)this.seen.delete(id);
    for(const [id,t] of this.recent)if(now-t>=this.mergeMs)this.recent.delete(id);
  }
  enqueue(i:VoiceIntent,now=Date.now()){
    this.prune(now);
    if(i.test!==true||!isVoiceClip(i.clip)||i.round!==this.round||!Number.isFinite(i.createdAt)||i.createdAt>now+1000||now-i.createdAt>=this.ttl||this.seen.has(i.id))return false;
    this.seen.set(i.id,now);
    while(this.seen.size>512)this.seen.delete(this.seen.keys().next().value!);
    if(this.recent.has(i.clip)||this.queue.some(x=>x.clip===i.clip))return false;
    if(i.clip==='finish'){
      this.queue=this.queue.filter(queued=>!['start','grove','creek','ridge','cavern'].includes(queued.clip));
    }
    this.queue.push(i);
    this.queue.sort((a,b)=>b.priority-a.priority||a.createdAt-b.createdAt);
    if(this.queue.length>this.max)this.queue.pop();
    return this.queue.includes(i);
  }
  take(now=Date.now()){
    this.prune(now);
    const i=this.queue.shift();
    if(i)this.recent.set(i.clip,now);
    return i;
  }
}
