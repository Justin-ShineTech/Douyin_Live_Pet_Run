// Real browser rendering of full-room effects and recovery from a persisted SQLite ledger.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {mkdirSync,mkdtempSync,rmSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {chromium}=require('playwright');

const port=process.env.PORT||'18772',origin='http://127.0.0.1:'+port;
const out=process.env.DEMO_OUTPUT_DIR||'demo-output';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const scratch=mkdtempSync(join(tmpdir(),'grove-compliance-'));
let gateway;
async function get(path){return (await fetch(origin+'/api/'+path)).json();}
async function post(path,body){
  const res=await fetch(origin+'/api/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const result=await res.json();
  assert.equal(res.status,200,JSON.stringify(result));
  return result;
}
function mock(userId,type,detail,nickname='测试伙伴'){return post('mock',{userId,nickname,type,detail});}
async function start(){
  gateway=spawn(process.execPath,['services/live-gateway/server.ts'],{
    env:{...process.env,PORT:port,MOCK_DB_PATH:join(scratch,'mock.sqlite')},stdio:['ignore','inherit','inherit'],
  });
  for(let i=0;i<50;i++){
    assert.equal(gateway.exitCode,null);
    try{await get('state');return;}catch{await sleep(100);}
  }
  assert.fail('mock gateway did not start');
}
async function stop(){
  if(!gateway||gateway.exitCode!==null||gateway.signalCode!==null)return;
  const stopped=once(gateway,'exit');
  gateway.kill();
  await stopped;
}
async function run(){
  mkdirSync(out,{recursive:true});
  let browser;
  const sent=[],acks=new Set(),errors=[],scenarios=[];
  try{
    await start();
    for(let i=0;i<100;i++)await mock('member_'+i,'JOIN',undefined,'森林伙伴 '+(i+1));
    await post('control',{action:'newSession'});
    browser=await chromium.launch({
      ...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),headless:true,
    });
    const page=await browser.newPage({viewport:{width:540,height:960}});
    page.on('pageerror',error=>errors.push(error.message));
    page.on('websocket',ws=>{
      ws.on('framesent',frame=>sent.push(JSON.parse(frame.payload)));
      ws.on('framereceived',frame=>{
        const message=JSON.parse(frame.payload);
        if(message.type==='ack')acks.add(message.eventId);
      });
    });
    const open=async()=>{
      await page.goto(origin+'/game?renderer=canvas');
      await page.locator('canvas').waitFor();
    };
    async function confirm(result,expected){
      assert.ok(result.effects.includes(expected));
      for(let i=0;i<80&&!acks.has(result.eventId);i++)await sleep(100);
      assert.ok(acks.has(result.eventId),'No visible effect for '+expected);
      assert.deepEqual(sent.filter(message=>message.eventId===result.eventId).map(message=>message.type),['renderer_received','renderer_ack']);
      scenarios.push(expected);
    }
    await open();
    await confirm(await mock('member_0','COMMENT','加入'),'already_joined');
    await confirm(await mock('member_0','COMMENT','兔子'),'choose_pet');
    await confirm(await mock('member_0','COMMENT','兔子'),'choose_pet');
    await confirm(await mock('visitor','COMMENT','挥手','场边松果'),'guest_wave');
    await confirm(await mock('visitor','COMMENT','加入','场边松果'),'room_full');
    await confirm(await mock('visitor','GIFT','mock_scarf','场边松果'),'guest_scarf');
    await page.screenshot({path:join(out,'full-room-scarf.png')});
    await confirm(await mock('visitor','GIFT','mock_cheer','场边松果'),'guest_cheer');
    await page.screenshot({path:join(out,'full-room-cheer.png')});
    await page.evaluate(()=>{
      Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const hidden=await mock('visitor','LIKE',undefined,'场边松果');
    await sleep(600);
    assert.equal(sent.some(message=>message.eventId===hidden.eventId),false);
    assert.equal(acks.has(hidden.eventId),false);
    await page.evaluate(()=>{
      delete document.visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await confirm(hidden,'like_heart');
    await page.goto('about:blank');
    const delayed=await mock('member_0','GIFT','mock_scarf');
    assert.equal((await get('qa')).effects.waiting,1);
    assert.equal(acks.has(delayed.eventId),false);
    await post('control',{action:'next'});
    await stop();
    await start();
    assert.equal((await get('state')).players[0].outfitId,'scarf_mint');
    await open();
    await confirm(delayed,'equip_scarf');
    const stats=await get('qa');
    assert.equal(stats.members,100);
    assert.equal(stats.effects.accepted,scenarios.length);
    assert.equal(stats.effects.received,scenarios.length);
    assert.equal(stats.effects.confirmed,scenarios.length);
    assert.deepEqual(errors,[]);
    const next=await post('control',{action:'newSession'});
    assert.equal(next.players[0].outfitId,null);
    assert.equal(next.players.length,100);
    const report={scenarios,fullRoomMembers:stats.members,receipts:stats.effects,
      noReceiptFromHiddenPage:true,persistedThroughRoundAndRestart:true,outfitClearedAtSessionEnd:true,pageErrors:errors};
    writeFileSync(join(out,'compliance-qa.json'),JSON.stringify(report,null,2)+'\n');
    console.log(report);
  }finally{
    await browser?.close();
    await stop();
    rmSync(scratch,{recursive:true});
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
