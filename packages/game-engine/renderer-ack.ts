import type {DatabaseSync} from 'node:sqlite';
import type {EffectMessage} from '../protocol/realtime.ts';

const DELIVERY_MS=5*60*1000;
const MAX_WAITING=2000;
export class DeliveryBusy extends Error {}

// The engine shares its transaction with this Mock-only delivery ledger.
export class RendererAcks {
  private readonly db:DatabaseSync;
  constructor(db:DatabaseSync) {
    this.db=db;
    db.exec(`
      CREATE TABLE IF NOT EXISTS render_effects (
        room_id TEXT NOT NULL, event_id TEXT NOT NULL, session INTEGER NOT NULL,
        effect TEXT NOT NULL, priority INTEGER NOT NULL, expires_at INTEGER NOT NULL,
        received_at INTEGER, rendered_at INTEGER, PRIMARY KEY(room_id,event_id)
      );
      CREATE INDEX IF NOT EXISTS render_effects_pending
        ON render_effects(room_id,session,priority,expires_at) WHERE rendered_at IS NULL;
    `);
  }
  add(room:string,effect:EffectMessage,now:number,gift:boolean){
    const row=this.db.prepare(`SELECT count(*) AS n FROM render_effects
      WHERE room_id=? AND session=? AND rendered_at IS NULL AND expires_at>?`).get(room,effect.session,now);
    if(Number(row?.n)>=MAX_WAITING)throw new DeliveryBusy('画面确认队列已满，请稍后重试');
    this.db.prepare(`INSERT INTO render_effects(room_id,event_id,session,effect,priority,expires_at)
      VALUES(?,?,?,?,?,?)`).run(room,effect.eventId,effect.session,JSON.stringify(effect),gift?1:0,now+DELIVERY_MS);
  }
  clear(room:string){this.db.prepare('DELETE FROM render_effects WHERE room_id=?').run(room);}
  pending(room:string,session:number,now=Date.now()){
    return this.db.prepare(`SELECT effect FROM render_effects
      WHERE room_id=? AND session=? AND rendered_at IS NULL AND expires_at>?
      ORDER BY priority DESC, rowid LIMIT 12`).all(room,session,now)
      .map(row=>JSON.parse(String(row.effect)) as EffectMessage);
  }
  recent(room:string,session:number,now=Date.now()){
    return this.db.prepare(`SELECT effect,rendered_at,expires_at FROM render_effects
      WHERE room_id=? AND session=? ORDER BY rowid DESC LIMIT 20`).all(room,session)
      .map(row=>({effect:JSON.parse(String(row.effect)) as EffectMessage,
        confirmed:row.rendered_at!==null,expired:row.rendered_at===null&&Number(row.expires_at)<=now}));
  }
  counts(room:string,session:number,now=Date.now()){
    const row=this.db.prepare(`SELECT count(*) AS accepted,count(received_at) AS received,
      count(rendered_at) AS confirmed,count(CASE WHEN rendered_at IS NULL AND expires_at>? THEN 1 END) AS waiting
      FROM render_effects WHERE room_id=? AND session=?`).get(now,room,session)!;
    const accepted=Number(row.accepted),confirmed=Number(row.confirmed),waiting=Number(row.waiting);
    return {accepted,received:Number(row.received),confirmed,waiting,expiredOrEvicted:accepted-confirmed-waiting};
  }
  accept(room:string,effect:EffectMessage,input:unknown,now=Date.now()){
    if(!input||typeof input!=='object')return false;
    const m=input as Record<string,unknown>;
    if(m.test!==true||m.eventId!==effect.eventId||m.session!==effect.session||m.revision!==effect.revision)return false;
    if(m.type==='renderer_received'){
      return this.db.prepare(`UPDATE render_effects SET received_at=coalesce(received_at,?)
        WHERE room_id=? AND event_id=? AND expires_at>? AND rendered_at IS NULL`).run(now,room,effect.eventId,now).changes===1;
    }
    if(m.type==='renderer_ack'){
      return this.db.prepare(`UPDATE render_effects SET rendered_at=?
        WHERE room_id=? AND event_id=? AND expires_at>? AND rendered_at IS NULL AND received_at IS NOT NULL`).run(now,room,effect.eventId,now).changes===1;
    }
    return false;
  }
}
