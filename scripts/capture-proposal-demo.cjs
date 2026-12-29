const {chromium}=require('playwright');
const {WebSocket}=require('ws');
const fs=require('fs');
const assert=require('assert/strict');
const out=process.env.DEMO_OUTPUT_DIR||'demo-output';fs.mkdirSync(out,{recursive:true});
const url='http://127.0.0.1:'+(process.env.PORT||18765), sleep=ms=>new Promise(r=>setTimeout(r,ms));
const mixedPets=process.env.DEMO_PETS==='1';
async function post(path,data){const res=await fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}); const j=await res.json(); assert(res.ok, JSON.stringify(j));return j}
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-timer-throttling']});
 let ws;
 try{
 const page=await browser.newPage({viewport:{width:540,height:960},deviceScaleFactor:1});
 const initial=await (await fetch(url+'/api/state')).json();
 assert.equal(initial.players.length,0,'Use a fresh isolated mock database');
 assert.equal(initial.phase,'lobby','Use a fresh isolated mock room');
 const errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{if(m.type()==='error')console.log('browser error:',m.text())});
 const chunks=[]; await page.exposeFunction('saveVideoChunk',s=>chunks.push(Buffer.from(s,'base64')));
 ws=new WebSocket(url.replace('http:', 'ws:')+'/ws');
 const acks=new Set(); ws.on('message',buf=>{const x=JSON.parse(buf);if(x.type==='ack')acks.add(x.eventId)});
 await new Promise((r,j)=>{ws.once('open',r);ws.once('error',j)});
 await post('/api/control',{action:'autoNext',enabled:false});
 await page.goto(url+'/game?renderer=canvas',{waitUntil:'domcontentloaded'});
 await page.locator('canvas').waitFor({timeout:30000});
 await page.waitForTimeout(2000);
 await page.evaluate(()=>{
   const original=document.querySelector('canvas'), reduced=document.createElement('canvas');
   reduced.width=540; reduced.height=960; const ctx=reduced.getContext('2d');
   let active=true,frames=0;
   const frame=()=>{if(!active)return;ctx.drawImage(original,0,0,540,960);frames++;requestAnimationFrame(frame)};frame();
   const stream=reduced.captureStream(24);
   const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:1800000});
   let p=Promise.resolve();
   recorder.ondataavailable=e=>{if(e.data.size)p=p.then(()=>new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>window.saveVideoChunk(f.result.split(',')[1]).then(resolve,reject);f.onerror=reject;f.readAsDataURL(e.data)}));};
   window.stopRecording=()=>new Promise(resolve=>{recorder.onstop=async()=>{active=false;await p;stream.getTracks().forEach(t=>t.stop());resolve(frames)};recorder.stop()});
   recorder.start(1000);
 });
 const records=[];
 async function mock(id,name,type,detail){
  const r=await post('/api/mock',{userId:id,nickname:name,type,detail});records.push({id:r.eventId,name,type,detail,effects:r.effects});console.log(type,name,r.effects.join(','));
  await sleep(1600);
 }
 await sleep(1300);
 await mock('u1','小橘子','COMMENT','加入');
 await mock('u2','薄荷糖','GIFT','mock_scarf');
 await mock('u3','星星','COMMENT',mixedPets?'兔子':'加入');
 await mock('u4','松果','COMMENT',mixedPets?'云朵':'加入');
 await post('/api/control',{action:'start'});
 const start=Date.now();console.log('START');
 await sleep(2600);await mock('u5','云朵','FOLLOW');
 await sleep(2500);await mock('u5','云朵','LIKE');
 await sleep(2600);await mock('u1','小橘子','COMMENT','挥手');
 await sleep(2500);await mock('u3','星星','GIFT','mock_cheer');
 await sleep(2500);await mock('u5','云朵','COMMENT','加入');
 await sleep(2500);await mock('u1','小橘子','GIFT','mock_scarf');
 let state;do {state=await (await fetch(url+'/api/state')).json();console.log('round',state.phase,'region',state.lap,'time',Math.round((Date.now()-start)/1000));if(state.phase==='finished')break;await sleep(4000)}while(Date.now()-start<85000);
 assert.equal(state.phase,'finished');assert.equal(state.lap,5);
 await sleep(4500);
 const frames=await page.evaluate(()=>window.stopRecording());
 fs.writeFileSync(out+'/capture.webm',Buffer.concat(chunks));
 const checked=records.map(r=>({...r,ack:acks.has(r.id)}));
 fs.writeFileSync(out+'/qa.json',JSON.stringify({frames,errors,events:checked,final:state},null,2));
 console.log(JSON.stringify({frames,errors,events:checked.map(r=>({type:r.type,detail:r.detail,ack:r.ack})),finish:state.phase},null,2));
 assert.deepEqual(errors,[]);assert(checked.every(r=>r.ack),'missing renderer ACK');
 }finally{ws?.terminate();await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
