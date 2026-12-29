import type {VoiceIntent} from '../audio-engine/catalog.ts';
import type { RoomState } from '../game-engine/engine.ts';
export type EffectMessage = {
  type: 'effect'; eventId: string; userId: string; nickname: string; effects: string[];
  revision: number; round:number; test: true;
};
export type ServerMessage =
  | {type:'snapshot';state:RoomState;autoNext:boolean}
  | EffectMessage
  | {type:'ack';eventId:string;revision:number;test:true}
  | {type:'voice_owner';owned:boolean;occupied:boolean}
  | {type:'voice_reset';round:number}
  | {type:'voice';intent:VoiceIntent};
export type ClientMessage =
  | {type:'renderer_ack';eventId:string;revision:number;test:true}
  | {type:'voice_claim'}|{type:'voice_release'}
  | {type:'voice_finish_settled';id:string;round:number;test:true};
