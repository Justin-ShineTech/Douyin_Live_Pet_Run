import type {VoiceIntent} from '../audio-engine/catalog.ts';
import type { RoomState } from '../game-engine/engine.ts';
import type { PetSkin } from './events.ts';
export type EffectMessage = {
  type: 'effect'; eventId: string; userId: string; nickname: string; effects: string[];
  revision: number; round:number; session:number; test: true; skinId?:PetSkin;
};
export type ServerMessage =
  | {type:'snapshot';state:RoomState;autoNext:boolean}
  | {type:'effect_history';entries:{effect:EffectMessage;confirmed:boolean;expired:boolean}[]}
  | {type:'effect_notice';effect:EffectMessage}
  | {type:'renderer_status';active:boolean}
  | EffectMessage
  | {type:'ack';eventId:string;revision:number;test:true}
  | {type:'voice_owner';owned:boolean;occupied:boolean}
  | {type:'voice_reset';round:number}
  | {type:'voice';intent:VoiceIntent};
export type ClientMessage =
  | {type:'renderer_received'|'renderer_ack';eventId:string;revision:number;session:number;test:true}
  | {type:'renderer_ready';visible:boolean;output:boolean}
  | {type:'voice_claim'}|{type:'voice_release'}
  | {type:'voice_finish_settled';id:string;round:number;test:true};
