// Server-side contract only. The local Mock gateway does not import this module.
const ENDPOINT='https://webcast.bytedance.com/api/live_data/ack';
type MessageType='live_comment'|'live_like'|'live_gift';
type OfficialReceipt={
  source:'official'; messageId:string; messageType:MessageType;
  receivedAt:number; renderedAt?:number;
};
type RoomCredentials={appId:string;roomId:string;accessToken:string};
type Stage='received'|'rendered';
const timestamp=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0;

export class ReceiptReportError extends Error {
  readonly retryable:boolean;
  constructor(message:string,retryable:boolean){
    super(message);
    this.retryable=retryable;
  }
}

// A future backend must persist API success for 'received' before requesting 'rendered'.
// Timestamps are supplied from the client delivery and visible render milestones.
export async function reportOfficialReceipt(
  room:RoomCredentials,receipt:OfficialReceipt,stage:Stage,send:typeof fetch=fetch,
){
  if(!/^tt[a-z0-9]+$/i.test(room.appId)||!/^\d+$/.test(room.roomId)||!room.accessToken
    ||receipt.source!=='official'||typeof receipt.messageId!=='string'||!receipt.messageId.trim()
    ||!['live_comment','live_like','live_gift'].includes(receipt.messageType)
    ||!timestamp(receipt.receivedAt)||!['received','rendered'].includes(stage)){
    throw new ReceiptReportError('无效的抖音履约请求',false);
  }
  let clientTime=receipt.receivedAt;
  if(stage==='rendered'){
    if(!timestamp(receipt.renderedAt)||receipt.renderedAt<receipt.receivedAt){
      throw new ReceiptReportError('需要实际画面时间才能上报完成',false);
    }
    clientTime=receipt.renderedAt;
  }
  let response:Response;
  try{
    response=await send(ENDPOINT,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
      headers:{'content-type':'application/json','access-token':room.accessToken},
      body:JSON.stringify({
        app_id:room.appId,room_id:room.roomId,ack_type:stage==='received'?1:2,
        data:JSON.stringify([{msg_id:receipt.messageId,msg_type:receipt.messageType,client_time:clientTime}]),
      }),
    });
  }catch{throw new ReceiptReportError('抖音履约网络请求失败',true);}
  if(!response.ok)throw new ReceiptReportError('抖音履约 HTTP '+response.status,response.status===429||response.status>=500);
  let code:unknown;
  try{code=(await response.json())?.err_no;}
  catch{throw new ReceiptReportError('抖音履约返回格式无效',true);}
  if(typeof code!=='number')throw new ReceiptReportError('抖音履约返回缺少错误码',true);
  if(code!==0)throw new ReceiptReportError('抖音履约业务错误 '+code,false);
}
