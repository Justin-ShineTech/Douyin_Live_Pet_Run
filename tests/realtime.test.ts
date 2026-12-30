import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RendererAcks} from '../packages/game-engine/renderer-ack.ts';
import {DatabaseSync} from 'node:sqlite';
import type {EffectMessage} from '../packages/protocol/realtime.ts';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {WebSocket} from 'ws';
const m:EffectMessage={type:'effect',eventId:'id1',userId:'u',nickname:'伙伴',effects:['equip_scarf'],revision:3,round:1,session:1,test:true};
const receipt=(effect:EffectMessage,type:'renderer_received'|'renderer_ack')=>({type,eventId:effect.eventId,revision:effect.revision,session:effect.session,test:true});
test('两段确认、时间窗、礼物优先及直播场次隔离',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    const a=new RendererAcks(db);
    const free={...m,eventId:'free'};
    a.add('r',free,100,false);
    a.add('r',m,100,true);
    assert.deepEqual(a.pending('r',1,100).map(e=>e.eventId),['id1','free']);
    assert.deepEqual(a.pending('r',2,100),[]);
    const ack=receipt(m,'renderer_ack');
    assert.equal(a.accept('r',m,ack,100),false);
    assert.equal(a.accept('r',m,{...receipt(m,'renderer_received'),session:2},101),false);
    assert.equal(a.accept('r',m,receipt(m,'renderer_received'),101),true);
    for(const invalid of [{...ack,eventId:'unknown'},{...ack,revision:2},{...ack,test:false}, {...ack,session:2}]){
      assert.equal(a.accept('r',m,invalid,102),false);
    }
    assert.equal(a.accept('r',m,ack,102),true);
    assert.equal(a.accept('r',m,ack,102),false);
    assert.equal(a.accept('r',free,receipt(free,'renderer_received'),300100),false);
    assert.deepEqual(a.recent('r',1,300100).map(e=>[e.confirmed,e.expired]),[[true,false],[false,true]]);
    assert.deepEqual(a.counts('r',1,300100),{accepted:2,received:1,confirmed:1,waiting:0,expiredOrEvicted:1});
  }finally{db.close();}
});
test('local HTTP + WS: join, gift, auto progress, pause, reconnect and mock ACK', {timeout:12000},async()=>{
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const addr=probe.address();assert(addr&&typeof addr==='object');const port=addr.port;await new Promise<void>(r=>probe.close(()=>r()));
  const process=spawn(globalThis.process.execPath,['services/live-gateway/server.ts'],{env:{...globalThis.process.env,PORT:String(port),MOCK_DB_PATH:':memory:'},stdio:['ignore','pipe','pipe']});
  const endpoint='http://127.0.0.1:'+port;
  const wsList:WebSocket[]=[];
  const seen:any[]=[];
  async function waitFor(p:()=>boolean){for(let i=0;i<100;i++){if(p())return;await new Promise(r=>setTimeout(r,40));}throw Error('Timed out waiting for message');}
  async function post(path:string,data:unknown){const r=await fetch(endpoint+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});assert.equal(r.status,200);return await r.json() as any;}
  try{
    let ready=false;
    for(let i=0;i<80;i++){try{if((await fetch(endpoint+'/api/state')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,50));}
    assert(ready);
    assert((await fetch(endpoint+'/')).ok);assert((await fetch(endpoint+'/characters/fox_plain_run.png')).ok);
    const ws=new WebSocket('ws://127.0.0.1:'+port+'/ws');wsList.push(ws);
    ws.on('message',data=>seen.push(JSON.parse(data.toString())));await once(ws,'open');await waitFor(()=>seen.some(e=>e.type==='snapshot'));
    ws.send(JSON.stringify({type:'renderer_ready',visible:true,output:false}));
    // Two clients cannot both play. Only the owner receives voice intents.
    const listener=new WebSocket('ws://127.0.0.1:'+port+'/ws');wsList.push(listener);
    const second:any[]=[];listener.on('message',b=>second.push(JSON.parse(b.toString())));
    await once(listener,'open');
    ws.send(JSON.stringify({type:'voice_claim'}));
    await waitFor(()=>seen.some(m=>m.type==='voice_owner'&&m.owned));
    listener.send(JSON.stringify({type:'voice_claim'}));
    await waitFor(()=>second.some(m=>m.type==='voice_owner'&&!m.owned&&m.occupied));
    const follow=await post('/api/mock',{userId:'guest',nickname:'路过伙伴',type:'FOLLOW'});
    assert.equal(follow.state.players.length,0);
    await waitFor(()=>seen.some(e=>e.type==='effect'&&e.eventId===follow.eventId&&e.nickname==='路过伙伴'&&e.effects.includes('follow_welcome')));
    const like=await post('/api/mock',{userId:'guest',nickname:'路过伙伴',type:'LIKE'});
    await waitFor(()=>seen.some(e=>e.type==='effect'&&e.eventId===like.eventId&&e.effects.includes('like_heart')));
    const gift=await post('/api/mock',{userId:'u',nickname:'测试',type:'GIFT',detail:'mock_scarf'});
    assert.equal(gift.state.players[0].outfitId,'scarf_mint');assert.equal(gift.rendererConfirmed,false);
    await waitFor(()=>seen.some(e=>e.type==='effect'&&e.eventId===gift.eventId));
    const effect=seen.find(e=>e.type==='effect'&&e.eventId===gift.eventId);
    assert(!seen.some(x=>x.type==='voice'&&x.intent.id===gift.eventId),'must not thank before render ACK');
    ws.send(JSON.stringify(receipt(effect,'renderer_received')));
    ws.send(JSON.stringify(receipt(effect,'renderer_ack')));
    await waitFor(()=>seen.some(e=>e.type==='ack'&&e.eventId===gift.eventId));
    await waitFor(()=>seen.some(x=>x.type==='voice'&&x.intent.id===gift.eventId&&x.intent.clip==='scarf'));
    assert(!second.some(x=>x.type==='voice'));
    ws.send(JSON.stringify(receipt(effect,'renderer_ack')));
    await new Promise(r=>setTimeout(r,100));
    assert.equal(seen.filter(x=>x.type==='voice'&&x.intent.id===gift.eventId).length,1);
    ws.send(JSON.stringify({type:'voice_release'}));await waitFor(()=>second.some(x=>x.type==='voice_owner'&&!x.occupied));
    listener.send(JSON.stringify({type:'voice_claim'}));await waitFor(()=>second.some(x=>x.type==='voice_owner'&&x.owned));
    await post('/api/control',{action:'start'});await waitFor(()=>seen.some(e=>e.type==='snapshot'&&e.state.lapProgress>0));
    await post('/api/control',{action:'pause'});
    await waitFor(()=>second.some(x=>x.type==='voice'&&x.intent.clip==='start'));
    const before:any=await (await fetch(endpoint+'/api/state')).json();
    await new Promise(r=>setTimeout(r,350));
    const after:any=await (await fetch(endpoint+'/api/state')).json();assert.equal(after.lapProgress,before.lapProgress);
    const resumed=new WebSocket('ws://127.0.0.1:'+port+'/ws');wsList.push(resumed);
    const reconnect=new Promise<any>(resolve=>resumed.once('message',b=>resolve(JSON.parse(b.toString()))));
    const snapshot=await reconnect;assert.equal(snapshot.state.phase,'paused');assert.equal(snapshot.state.players[0].outfitId,'scarf_mint');
    const next=await post('/api/control',{action:'next'});
    await waitFor(()=>second.some(x=>x.type==='voice_reset'&&x.round===next.round));
    const finish=await post('/api/control',{action:'tick',seconds:300});
    assert.equal(finish.phase,'finished');
    await waitFor(()=>second.some(x=>x.type==='voice'&&x.intent.clip==='finish'&&x.intent.round===finish.round));
    const intent=second.find(x=>x.type==='voice'&&x.intent.clip==='finish').intent;
    const settled={type:'voice_finish_settled',id:intent.id,round:intent.round,test:true};
    ws.send(JSON.stringify(settled));
    listener.send(JSON.stringify({...settled,round:intent.round-1}));
    await new Promise(r=>setTimeout(r,4250));
    const holding=await (await fetch(endpoint+'/api/state')).json();
    assert.equal(holding.round,finish.round);
    listener.send(JSON.stringify(settled));
    await waitFor(()=>seen.some(x=>x.type==='snapshot'&&x.state.round===finish.round+1));
    assert.equal((await fetch(endpoint+'/api/voice/not_a_clip')).status,404);
    assert.equal((await fetch(endpoint+'/api/voice/status')).status,200);
    const diagnostic=await (await fetch(endpoint+'/api/qa')).json();
    assert.equal(diagnostic.test,true);
    assert.equal(diagnostic.members,1);
    assert.equal(diagnostic.effects.confirmed,1);
    assert(!/测试|userId|nickname|eventId/.test(JSON.stringify(diagnostic)));
  }finally{for(const ws of wsList)ws.terminate();if(process.exitCode===null&&process.signalCode===null){const exited=once(process,'exit');process.kill('SIGTERM');await exited;}}
});
