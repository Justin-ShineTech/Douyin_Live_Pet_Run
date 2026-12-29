// Automated browser integration with a silent WAV fixture, NOT real speech or real CosyVoice.
const {chromium}=require('playwright');
const {createServer}=require('node:http');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {WebSocket}=require('ws');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const out=process.env.DEMO_OUTPUT_DIR||'demo-output';fs.mkdirSync(out,{recursive:true});
function wav(){const b=Buffer.alloc(44+32000*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);return b}
(async()=>{
 const requests=[];
 const sidecar=createServer(async(req,res)=>{
  let raw='';for await(const c of req)raw+=c;
  const text=JSON.parse(raw).text;requests.push(text);
  if(text.startsWith('五个区域全部完成'))await sleep(4800);
  const b=wav();res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':b.length});res.end(b);
 });
 sidecar.listen(0,'127.0.0.1');await once(sidecar,'listening');
 const port=18766,url='http://127.0.0.1:'+port;
 const server=spawn(process.execPath,['services/live-gateway/server.ts'],{env:{...process.env,PORT:String(port),MOCK_DB_PATH:':memory:',TTS_COSYVOICE_ENABLED:'1',TTS_LOCAL_PORT:String(sidecar.address().port)},stdio:'inherit'});
 let browser,ws; const errors=[],received=[];
 try{
  for(let i=0;i<80;i++){try{if((await fetch(url+'/api/state')).ok)break;}catch{}await sleep(100);}
  browser=await chromium.launch({...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
  const studio=await browser.newPage({viewport:{width:1400,height:960}});studio.on('pageerror',e=>errors.push(e.message));
  await studio.goto(url+'/?renderer=canvas');await studio.locator('canvas').waitFor();
  await studio.getByRole('button',{name:'启用本页语音'}).click();await studio.getByRole('button',{name:'一键静音'}).waitFor();
  const audition=studio.waitForResponse(r=>r.url().endsWith('/api/voice/preview')&&r.ok());
  await studio.getByRole('button',{name:'试听',exact:true}).click();await audition;
  await studio.getByRole('status').filter({hasText:'正在播放'}).waitFor();
  await studio.screenshot({path:out+'/v04-studio.png'});
  const game=await browser.newPage({viewport:{width:540,height:960}});game.on('pageerror',e=>errors.push(e.message));
  const clientMessages=[];
  game.on('websocket',s=>s.on('framesent',({payload})=>clientMessages.push(JSON.parse(payload))));
  await game.goto(url+'/game?renderer=canvas');await game.locator('canvas').waitFor();
  const switcher=game.getByRole('button',{name:'启用直播画面语音'});
  await switcher.waitFor();await game.waitForFunction(()=>document.querySelector('.output-audio')?.disabled===true);
  await studio.bringToFront();await studio.getByRole('button',{name:'一键静音'}).click();
  await game.bringToFront();await game.waitForFunction(()=>document.querySelector('.output-audio')?.disabled===false);
  await switcher.click();await game.getByRole('button',{name:'关闭直播画面语音'}).waitFor();
  ws=new WebSocket('ws://127.0.0.1:'+port+'/ws');ws.on('message',b=>received.push(JSON.parse(b)));await once(ws,'open');
  await sleep(1300);
  const voice=game.waitForResponse(r=>r.url().endsWith('/api/voice/scarf')&&r.ok());
  const res=await fetch(url+'/api/mock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'GIFT',detail:'mock_scarf',userId:'u1',nickname:'虚构昵称勿朗读'})});
  const gift=await res.json();assert(res.ok);
  await voice;assert(received.some(m=>m.type==='ack'&&m.eventId===gift.eventId));
  const matching=received.filter(m=>m.type==='ack'&&m.eventId===gift.eventId);assert.equal(matching.length,1);
  assert(requests.every(t=>!t.includes('虚构昵称勿朗读')));assert.equal(requests.length,2);
  await game.screenshot({path:out+'/v04-game.png'});
  const control=async data=>{
   const res=await fetch(url+'/api/control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   assert.ok(res.ok);return res.json();
  };
  await control({action:'start'});
  const finishAudio=game.waitForResponse(r=>r.url().endsWith('/api/voice/finish')&&r.ok());
  const finished=await control({action:'tick',seconds:300});
  assert.equal(finished.phase,'finished');
  const finishedTime=Date.now();
  await sleep(4200);
  assert.equal((await (await fetch(url+'/api/state')).json()).round,finished.round);
  await finishAudio;
  for(let i=0;i<80&&!received.some(m=>m.type==='snapshot'&&m.state.round===finished.round+1);i++)await sleep(100);
  assert(clientMessages.some(m=>m.type==='voice_finish_settled'&&m.round===finished.round));
  assert(received.some(m=>m.type==='snapshot'&&m.state.round===finished.round+1));
  const finishWindowMs=Date.now()-finishedTime;
  assert(requests.every(t=>!t.includes('虚构昵称勿朗读')));
  await game.getByRole('button',{name:'关闭直播画面语音'}).click();
  await studio.bringToFront();await studio.getByRole('button',{name:'启用本页语音'}).waitFor();
  assert.equal(errors.length,0,JSON.stringify(errors));fs.writeFileSync(out+'/voice-qa.json',JSON.stringify({fixture:'silent PCM WAV; not model/audio quality validation',voiceRequests:requests,confirmedGift:true,singleOwner:true,finishWindowMs,pageErrors:errors},null,2));
  console.log('Voice smoke PASS: AudioContext playback, dual-window ownership, gift ACK gating, fixed text and delayed settlement audio.');
 }finally{ws?.terminate();await browser?.close();server.kill('SIGTERM');sidecar.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
