import { DatabaseSync } from 'node:sqlite';
import { GIFT_RULES, parseMockEvent, isRoomId, petCommand } from '../protocol/events.ts';
import type { MockEvent, PetSkin } from '../protocol/events.ts';
import type {EffectMessage} from '../protocol/realtime.ts';
import {RendererAcks} from './renderer-ack.ts';

export interface Player {
  userId: string; nickname: string; skinId: PetSkin; outfitId: string|null;
  joinedAt: number; status: 'active'|'idle'; totalLaps: number; totalDistance: number;
}
export interface RoomState {
  roomId: string; round: number; phase: 'lobby'|'running'|'paused'|'finished'; lap: number; lapTarget: number;
  lapDistance: number; lapProgress: number; speed: number; leaderId: string|null;
  players: Player[]; revision: number; assetPeriod: string; liveSession:number; sessionStartedAt:number;
}
interface EventResult {
  duplicate: boolean; effects: string[]; state: RoomState; eventId: string;
  rendererConfirmed: false; test: true; delivery?:EffectMessage;
}
const MAX_PLAYERS = 100;
// Platform operating calendar: Asia/Shanghai (UTC+8), not the host OS timezone.
export const assetPeriod=(now:number)=>new Date(now+8*3600000).toISOString().slice(0,7);
const newRoom = (roomId: string,period:string): RoomState => ({
  roomId,round:1,phase:'lobby',lap:0,lapTarget:5,lapDistance:100,lapProgress:0,speed:10,leaderId:null,players:[],revision:0,assetPeriod:period,
  liveSession:1,sessionStartedAt:0
});
export class GameEngine {
  private db: DatabaseSync;
  readonly renderer:RendererAcks;
  private readonly clock:()=>number;
  constructor(path = ':memory:',clock=Date.now) {
    this.clock=clock;
    this.db = new DatabaseSync(path);
    this.db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS rooms (room_id TEXT PRIMARY KEY, state TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ledger (room_id TEXT NOT NULL, event_id TEXT NOT NULL,
      effects TEXT NOT NULL, PRIMARY KEY(room_id,event_id));
    CREATE TABLE IF NOT EXISTS room_settings (room_id TEXT PRIMARY KEY, auto_next INTEGER NOT NULL);
    `);
    this.renderer=new RendererAcks(this.db);
  }
  close() { this.db.close(); }
  autoNext(roomId:string):boolean {
    if(!isRoomId(roomId))throw new Error('无效房间');
    return this.db.prepare('SELECT auto_next FROM room_settings WHERE room_id=?').get(roomId)?.auto_next!==0;
  }
  setAutoNext(roomId:string,enabled:boolean) {
    if(!isRoomId(roomId))throw new Error('无效房间');
    this.db.prepare('INSERT INTO room_settings(room_id,auto_next) VALUES(?,?) ON CONFLICT(room_id) DO UPDATE SET auto_next=excluded.auto_next').run(roomId,Number(enabled));
  }
  private txn<T>(fn:()=>T):T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result=fn(); this.db.exec('COMMIT'); return result; }
    catch(error) { this.db.exec('ROLLBACK'); throw error; }
  }
  snapshot(roomId: string): RoomState {return this.txn(()=>this.load(roomId));}
  private load(roomId:string):RoomState {
    if (!isRoomId(roomId)) throw new Error('无效房间');
    const row = this.db.prepare('SELECT state FROM rooms WHERE room_id=?').get(roomId);
    const period=assetPeriod(this.clock());
    if(!row)return newRoom(roomId,period);
    const s=JSON.parse(String(row.state)) as RoomState;
    const savedPeriod=s.assetPeriod??(s.players.every(p=>assetPeriod(p.joinedAt)===period)?period:undefined);
    if(savedPeriod!==period){
      const reset=newRoom(roomId,period);
      reset.round=s.round+1;reset.revision=s.revision;
      reset.liveSession=(s.liveSession??1)+1;reset.sessionStartedAt=this.clock();
      this.db.prepare('DELETE FROM ledger WHERE room_id=?').run(roomId);
      this.renderer.clear(roomId);
      this.save(reset);return reset;
    }
    if(!s.assetPeriod||!s.liveSession){
      s.assetPeriod=period;s.liveSession=1;s.sessionStartedAt=0;
      for(const player of s.players)player.outfitId=null;
      this.save(s);
    }
    return s;
  }
  private save(s: RoomState) {
    s.revision++;
    this.db.prepare('INSERT INTO rooms(room_id,state) VALUES(?,?) ON CONFLICT(room_id) DO UPDATE SET state=excluded.state').run(s.roomId,JSON.stringify(s));
  }
  private join(s: RoomState,e: MockEvent): Player|undefined {
    if (s.players.length>=MAX_PLAYERS) return;
    const p: Player={userId:e.user.id,nickname:e.user.nickname,skinId:'fox',outfitId:null,joinedAt:e.occurredAt,status:'active',totalLaps:0,totalDistance:0};
    s.players.push(p);
    if (!s.leaderId) s.leaderId=p.userId;
    return p;
  }
  apply(input: unknown): EventResult {
    const e=parseMockEvent(input);
    return this.txn(()=>{
      const s=this.load(e.roomId);
      if(assetPeriod(e.occurredAt)!==s.assetPeriod)throw new Error('过期或跨月模拟事件');
      const previous=this.db.prepare('SELECT effects FROM ledger WHERE room_id=? AND event_id=?').get(e.roomId,e.eventId);
      if(previous)return {duplicate:true,effects:[],state:s,eventId:e.eventId,rendererConfirmed:false,test:true};
      if(e.occurredAt<s.sessionStartedAt)throw new Error('过期的模拟直播场次事件');
      const effects: string[]=[];
      let player=s.players.find(p=>p.userId===e.user.id);
      const skin=e.type==='COMMENT'?petCommand(e.comment?.text):undefined;
      const join=e.type==='JOIN'||(e.type==='COMMENT'&&e.comment?.text==='加入');
      if(join||e.type==='GIFT'||skin) {
        if(!player){
          player=this.join(s,e);
          if(player)effects.push('join_leaf');
          else if(e.type!=='GIFT')effects.push('room_full');
        }else if(join)effects.push('already_joined');
        if(skin&&player){player.skinId=skin;effects.push('choose_pet');}
        if(e.gift) {
          const rule=GIFT_RULES[e.gift.id];
          if(player&&rule.outfitId)player.outfitId=rule.outfitId;
          effects.push(player?rule.effectId:rule.outfitId?'guest_scarf':'guest_cheer');
        }
      }
      if(e.type==='COMMENT'&&e.comment?.text==='挥手')effects.push(player?'greet_wave':'guest_wave');
      // Social feedback is visible without joining or changing distance, speed, or rank.
      if(e.type==='LIKE') effects.push('like_heart');
      if(e.type==='FOLLOW') effects.push('follow_welcome');
      this.save(s);
      const delivery:EffectMessage|undefined=effects.length?{
        type:'effect',eventId:e.eventId,userId:e.user.id,nickname:player?.nickname??e.user.nickname,
        effects,revision:s.revision,round:s.round,session:s.liveSession,test:true,
        ...(skin||e.gift?{skinId:player?.skinId??'fox'}:{}),
      }:undefined;
      if(delivery)this.renderer.add(e.roomId,delivery,this.clock(),e.type==='GIFT');
      this.db.prepare('INSERT INTO ledger(room_id,event_id,effects) VALUES(?,?,?)').run(e.roomId,e.eventId,JSON.stringify(effects));
      return {duplicate:false,effects,state:s,eventId:e.eventId,rendererConfirmed:false,test:true,delivery};
    });
  }
  control(roomId: string,action:'start'|'pause'|'next'|'leader'|'newSession',userId?:string): RoomState {
    return this.txn(()=>{
      const s=this.load(roomId);
      switch(action) {
        case 'start':
          if(s.phase==='finished') throw new Error('请先开启下一轮');
          s.phase='running'; break;
        case 'pause':
          if(s.phase==='running') s.phase='paused'; break;
        case 'next':
          s.round++; s.lap=0; s.lapProgress=0; s.phase='running'; break;
        case 'newSession':
          s.liveSession++;s.sessionStartedAt=this.clock();s.round++;s.lap=0;s.lapProgress=0;s.phase='lobby';
          for(const player of s.players)player.outfitId=null;
          this.renderer.clear(roomId);
          break;
        case 'leader':
          if(!s.players.some(p=>p.userId===userId&&p.status==='active')) throw new Error('无效领跑员');
          s.leaderId=userId!; break;
        default: throw new Error('未知控制指令');
      }
      this.save(s); return s;
    });
  }
  tick(roomId: string,seconds:number): RoomState {
    if(!Number.isFinite(seconds)||seconds<0||seconds>300) throw new Error('无效模拟步长');
    return this.txn(()=>{
      const s=this.load(roomId);
      if(s.phase!=='running'||seconds===0||s.players.length===0) return s;
      const step=Math.min(seconds*s.speed,(s.lapTarget-s.lap)*s.lapDistance-s.lapProgress);
      s.lapProgress+=step;
      const active=s.players.filter(p=>p.status==='active');
      // A new participant gets only distance travelled after joining.
      for(const p of active) {
        const oldLaps=Math.floor(p.totalDistance/s.lapDistance);
        p.totalDistance+=step; p.totalLaps+=Math.floor(p.totalDistance/s.lapDistance)-oldLaps;
      }
      while(s.lapProgress>=s.lapDistance&&s.lap<s.lapTarget) {
        s.lap++; s.lapProgress-=s.lapDistance;
        if(active.length) {
          const idx=active.findIndex(p=>p.userId===s.leaderId);
          s.leaderId=active[(idx+1)%active.length].userId;
        }
      }
      if(s.lap>=s.lapTarget) s.phase='finished';
      this.save(s); return s;
    });
  }
}
