import type { RoomState } from '../game-engine/engine.ts';
export type EffectMessage = {
  type: 'effect'; eventId: string; userId: string; nickname: string; effects: string[];
  revision: number; test: true;
};
export type ServerMessage =
  | {type:'snapshot';state:RoomState;autoNext:boolean}
  | EffectMessage
  | {type:'ack';eventId:string;revision:number;test:true};
export type ClientMessage = {type:'renderer_ack';eventId:string;revision:number;test:true};
