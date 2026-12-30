import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reportOfficialReceipt,ReceiptReportError} from '../services/official-douyin/receipts.ts';

const fixture={appId:'tttest',roomId:'123',accessToken:'synthetic'};
const gift={source:'official',messageId:'99999999999999999999',messageType:'live_gift',receivedAt:100} as const;
test('官方履约模板按实际接收和渲染时刻生成两段请求，保留长消息 ID',async()=>{
  const requests:Record<string,unknown>[]=[];
  const send:typeof fetch=async(url,options)=>{
    assert.equal(url,'https://webcast.bytedance.com/api/live_data/ack');
    assert.equal(options?.redirect,'error');
    assert.equal(new Headers(options?.headers).get('access-token'),fixture.accessToken);
    const request=JSON.parse(String(options?.body));
    requests.push({...request,data:JSON.parse(request.data)});
    return Response.json({err_no:0});
  };
  await reportOfficialReceipt(fixture,gift,'received',send);
  await assert.rejects(reportOfficialReceipt(fixture,gift,'rendered',send),/实际画面时间/);
  await reportOfficialReceipt(fixture,{...gift,renderedAt:130},'rendered',send);
  assert.deepEqual(requests,[100,130].map((time,index)=>({
    app_id:fixture.appId,room_id:fixture.roomId,ack_type:index+1,
    data:[{msg_id:gift.messageId,msg_type:'live_gift',client_time:time}],
  })));
});
test('Mock、平台业务失败和限速不会记为官方上报成功',async()=>{
  const wrong={...gift,source:'mock'} as unknown as typeof gift;
  await assert.rejects(reportOfficialReceipt(fixture,wrong,'received',async()=>{assert.fail('Mock reached external transport');}),/无效/);
  await assert.rejects(reportOfficialReceipt(fixture,gift,'received',async()=>Response.json({err_no:1,err_msg:fixture.accessToken})),
    (error:unknown)=>error instanceof ReceiptReportError&&!error.retryable&&!error.message.includes(fixture.accessToken));
  await assert.rejects(reportOfficialReceipt(fixture,gift,'received',async()=>new Response(null,{status:429})),
    (error:unknown)=>error instanceof ReceiptReportError&&error.retryable);
});
