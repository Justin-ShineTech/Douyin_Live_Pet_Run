import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {VoiceQueue} from '../packages/audio-engine/queue.ts';
import {effectClip,progressClip,VOICE_LINES,priorityFor,type VoiceIntent,type VoiceClip} from '../packages/audio-engine/catalog.ts';
import {LocalVoiceProvider} from '../services/local-voice/provider.ts';
function intent(id:string,clip:VoiceClip,createdAt:number,round=1):VoiceIntent{return {id,clip,createdAt,round,priority:priorityFor(clip),test:true};}
function silence(){
  const b=Buffer.alloc(44+3200);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);return b;
}
test('voice catalog only accepts fixed effects; gift+join yields one truthful gift message',()=>{
  assert.equal(effectClip(['join_leaf','equip_scarf']),'scarf');
  assert.equal(effectClip(['cheer_bloom']),'cheer');
  assert.equal(effectClip(['join_leaf']),'join');
  assert.equal(effectClip(['unknown','raw user comment'] as string[]),undefined);
  assert.equal(progressClip(5),'finish');
  assert.equal(progressClip(6),undefined);
  assert(VOICE_LINES.scarf.includes('围巾'));
});
test('audio queue prioritizes, coalesces, rejects duplicate/expired/new round, and remains bounded',()=>{
 const q=new VoiceQueue(2);q.reset(1);
 assert(q.enqueue(intent('a','join',1000),1000));
 assert(!q.enqueue(intent('b','join',1001),1001));
 assert(q.enqueue(intent('c','grove',1002),1002));
 assert(q.enqueue(intent('d','scarf',1003),1003));
 assert.equal(q.size(),2);
 assert.equal(q.take(1004)?.clip,'scarf');
 assert(!q.enqueue(intent('d','scarf',1003),1005));
 assert(!q.enqueue(intent('e','scarf',1005),1005));
 assert(!q.enqueue(intent('f','finish',1005,2),1005));
 assert.equal(q.take(17000),undefined);
 q.reset(2);assert(q.enqueue(intent('g','join',17000,2),17000));
 assert.equal(q.take(17000)?.clip,'join');
 q.clear();assert.equal(q.size(),0);
});
test('the finish announcement supersedes queued route narration and preserves gift thanks',()=>{
 const q=new VoiceQueue();q.reset(1);
 for(const [index,clip] of (['start','creek','scarf','join','finish'] as const).entries()){
   assert(q.enqueue(intent(String(index),clip,1000+index),1000+index));
 }
 assert.deepEqual([q.take(1100)?.clip,q.take(1100)?.clip,q.take(1100)?.clip],['finish','scarf','join']);
 assert.equal(q.take(1100),undefined);
});
test('local WAV provider: fixed text, one in-flight, cache, fallback, invalid response isolation',async()=>{
 let received='',calls=0;
 const sidecar=createServer(async(req,res)=>{
  let b='';for await(const c of req)b+=c;
  received=JSON.parse(b).text;calls++;await new Promise(r=>setTimeout(r,35));
  if(received===VOICE_LINES.finish){res.writeHead(503);res.end();return;}
  res.writeHead(200,{'Content-Type':'audio/wav'});res.end(silence());
 });
 sidecar.listen(0,'127.0.0.1');await once(sidecar,'listening');
 const a=sidecar.address();assert(a&&typeof a==='object');
 let fallbacks=0;
 const v=new LocalVoiceProvider(a.port,true,async()=>{fallbacks++;return silence();});
 try{
  const p=v.get('join');
  assert.equal(v.get('join'),p);
  await assert.rejects(v.get('cheer'),/busy/);
  assert.equal((await p).provider,'cosyvoice');
  assert.equal(received,VOICE_LINES.join);assert.equal(calls,1);
  assert.equal((await v.get('join')).provider,'cosyvoice');assert.equal(calls,1);
  assert.equal((await v.get('finish')).provider,'windows-local');assert.equal(fallbacks,1);
  const fail=new LocalVoiceProvider(a.port,false,async()=>Buffer.from('invalid'));
  await assert.rejects(fail.get('join'),/Invalid local WAV/);
  assert.equal(fail.status().active,0);
 }finally{sidecar.close();await once(sidecar,'close');}
});
