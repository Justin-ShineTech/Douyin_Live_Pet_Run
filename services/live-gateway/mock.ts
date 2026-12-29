import { randomUUID } from 'node:crypto';
import type { MockEvent, EventType } from '../../packages/protocol/events.ts';
export function mockEvent(roomId:string,userId:string,nickname:string,type:EventType,detail?:string):MockEvent {
  return {source:'mock',test:true,eventId:randomUUID(),roomId,occurredAt:Date.now(),type,user:{id:userId,nickname},
    ...(type==='GIFT'?{gift:{id:detail??'mock_scarf',quantity:1}}:{}),
    ...(type==='COMMENT'?{comment:{text:detail??'加入'}}:{}),
    ...(type==='LIKE'?{like:{quantity:1}}:{})};
}
