// Mock-only renderer acknowledgement state. Not a platform fulfillment ledger.
import type {EffectMessage, ClientMessage} from '../protocol/realtime.ts';
export class RendererAcks {
  private pending = new Map<string,{effect:EffectMessage;expires:number;ack:boolean}>();
  add(effect:EffectMessage, now=Date.now()) {
    this.prune(now);
    if (!this.pending.has(effect.eventId)) this.pending.set(effect.eventId,{effect,expires:now+30000,ack:false});
    while(this.pending.size>500) this.pending.delete(this.pending.keys().next().value!);
  }
  getEffect(id:string){return this.pending.get(id)?.effect;}
  accept(input:unknown, now=Date.now()) {
    this.prune(now);
    if(!input||typeof input!=='object') return null;
    const msg=input as Partial<Extract<ClientMessage,{type:'renderer_ack'}>>;
    if(msg.type!=='renderer_ack'||msg.test!==true||typeof msg.eventId!=='string'||!Number.isSafeInteger(msg.revision)) return null;
    const p=this.pending.get(msg.eventId);
    if(!p||p.ack||msg.revision!<p.effect.revision) return null;
    p.ack=true;
    return {type:'ack' as const,eventId:msg.eventId,revision:msg.revision!,test:true as const};
  }
  private prune(now:number) { for(const [id,p] of this.pending)if(p.expires<=now)this.pending.delete(id); }
}
