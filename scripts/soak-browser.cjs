// Real-time browser, audio and capture load using a disposable Mock room.
const assert=require('node:assert/strict');
const {execFile,spawn}=require('node:child_process');
const {promisify}=require('node:util');
const {performance}=require('node:perf_hooks');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {chromium}=require('playwright');

const run=promisify(execFile);
const seconds=Number(process.env.SOAK_SECONDS||1800);
const port=process.env.PORT||'18770';
const out=process.env.DEMO_OUTPUT_DIR||'demo-output';
const origin='http://127.0.0.1:'+port;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const percentile=(list,p)=>list.length?[...list].sort((a,b)=>a-b)[Math.min(list.length-1,Math.floor(list.length*p))]:null;

async function post(route,data,expected=200){
  const response=await fetch(origin+'/api/'+route,{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(5000),
  });
  const body=await response.json();
  assert.equal(response.status,expected,JSON.stringify(body).slice(0,200));
  return body;
}

async function system(browserSession,gatewayPid){
  const {processInfo}=await browserSession.send('SystemInfo.getProcessInfo');
  const ids=[...new Set(processInfo.map(process=>process.id))];
  let browserRssMiB=null,gatewayRssMiB=null,gatewayCpuSeconds=null,gpu=null;
  if(process.platform==='win32'){
    const [ram,nvidia]=await Promise.allSettled([
      run('powershell.exe',['-NoProfile','-NonInteractive','-Command',
        `Get-Process -Id ${[...ids,gatewayPid].join(',')} -ErrorAction SilentlyContinue | Select-Object Id,CPU,WorkingSet64 | ConvertTo-Json -Compress`],{windowsHide:true,timeout:5000}),
      run('nvidia-smi',['--query-gpu=utilization.gpu,memory.used','--format=csv,noheader,nounits'],{windowsHide:true,timeout:5000}),
    ]);
    if(ram.status==='fulfilled'&&ram.value.stdout.trim()){
      const parsed=JSON.parse(ram.value.stdout), rows=Array.isArray(parsed)?parsed:[parsed];
      const gateway=rows.find(row=>row.Id===gatewayPid);
      browserRssMiB=rows.filter(row=>ids.includes(row.Id)).reduce((sum,row)=>sum+row.WorkingSet64,0)/1048576;
      gatewayRssMiB=gateway?gateway.WorkingSet64/1048576:null;
      gatewayCpuSeconds=gateway?.CPU??null;
    }
    if(nvidia.status==='fulfilled')gpu=nvidia.value.stdout.trim().split(/\r?\n/).map(row=>row.split(',').map(part=>Number(part.trim())));
  }
  return {browserCpuSeconds:processInfo.reduce((sum,proc)=>sum+proc.cpuTime,0),gatewayCpuSeconds,browserRssMiB,gatewayRssMiB,gpu,
    systemUsedMiB:(os.totalmem()-os.freemem())/1048576};
}

async function soak(){
  assert(Number.isInteger(seconds)&&seconds>=8,'SOAK_SECONDS must be an integer of at least eight');
  fs.mkdirSync(out,{recursive:true});
  const gateway=spawn(process.execPath,['services/live-gateway/server.ts'],{
    env:{...process.env,PORT:port,MOCK_DB_PATH:':memory:'},stdio:['ignore','pipe','inherit'],
  });
  let browser;
  try{
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Isolated gateway did not start')),6000);
      gateway.once('error',e=>{clearTimeout(timer);reject(e);});
      gateway.once('exit',code=>{clearTimeout(timer);reject(Error('Gateway exited: '+code));});
      gateway.stdout.on('data',chunk=>{if(chunk.toString().includes('Mock only:')){clearTimeout(timer);resolve();}});
    });
    const {version}=require('../package.json');
    const errors=[];
    for(let i=1;i<=100;i++){
      await post('mock',{userId:'p'+i,nickname:'森林伙伴 '+i,type:'COMMENT',detail:['狐狸','兔子','云朵'][i%3]});
    }
    // Keep the seeded roster and discard setup feedback before measuring interactions.
    await post('control',{action:'newSession'});
    browser=await chromium.launch({
      ...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),headless:true,
    });
    const browserSession=await browser.newBrowserCDPSession();
    const page=await browser.newPage({viewport:{width:1080,height:1920},deviceScaleFactor:1});
    const acks=new Map(),attempted=new Map();
    const sound=new Set(),voiceFailures=[];
    let voiceClips=0;
    page.on('pageerror',error=>errors.push(error.message));
    page.on('response',async response=>{
      const url=new URL(response.url());
      if(url.pathname.startsWith('/audio/')&&response.ok())sound.add(url.pathname.split('/').pop());
      if(/^\/api\/voice\/(?!status$)/.test(url.pathname)){
        if(response.ok())voiceClips++;
        else voiceFailures.push(response.status());
      }
    });
    page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
      const message=JSON.parse(payload);
      if(message.type==='ack')acks.set(message.eventId,performance.now());
    }));
    await page.goto(origin+'/game');
    await page.getByRole('button',{name:'启用直播画面语音'}).click();
    await page.getByRole('button',{name:'直播画面音效'}).click();
    await page.waitForFunction(()=>document.querySelector('canvas')?.getAttribute('width')==='1080');
    await sleep(800);
    const render=await page.evaluate(()=>{
      const canvas=document.querySelector('canvas');
      const gl=canvas.getContext('webgl')||canvas.getContext('experimental-webgl');
      const extension=gl?.getExtension('WEBGL_debug_renderer_info');
      const metric={last:performance.now(),frames:[],bytes:0};
      let active=true;
      function sample(now){
        if(!active)return;
        metric.frames.push(now-metric.last);metric.last=now;
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
      const stream=canvas.captureStream(24);
      const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:2200000});
      recorder.ondataavailable=event=>{metric.bytes+=event.data.size;};
      recorder.start(3000);
      window.sampleGrove=()=>{
        const frames=metric.frames.splice(0);
        return {frames,bytes:metric.bytes};
      };
      window.stopGrove=()=>new Promise(resolve=>{
        active=false;
        recorder.onstop=()=>{stream.getTracks().forEach(track=>track.stop());resolve(window.sampleGrove());};
        recorder.stop();
      });
      return {mode:gl?'webgl':'canvas',renderer:extension?gl.getParameter(extension.UNMASKED_RENDERER_WEBGL):null};
    });
    const client=await page.context().newCDPSession(page);
    await client.send('Performance.enable');
    const report={version,test:true,requestedSeconds:seconds,viewport:[1080,1920],render,samples:[],pageErrors:errors,voiceFailures};
    const frameTimes=[];
    let lastSample=performance.now(),previousSystem=await system(browserSession,gateway.pid);
    const initial=await post('control',{action:'start'});
    const start=performance.now(),deadline=start+seconds*1000;
    let event=0,nextSample=start+15000;
    while(performance.now()<deadline){
      const time=performance.now(),kind=event%5;
      const guest=kind===3||kind===4;
      const r=await post('mock',{userId:guest?'guest':'p'+(event*13%100+1),nickname:'跑团伙伴',
        type:kind===2?'LIKE':kind===0?'COMMENT':'GIFT',
        detail:kind===4?'mock_cheer':kind===0?'挥手':'mock_scarf'});
      if(guest)assert.deepEqual(r.effects,[kind===4?'guest_cheer':'guest_scarf']);
      if(r.effects.length)attempted.set(r.eventId,time);
      event++;
      if(performance.now()>=nextSample){
        const sampleTime=performance.now();
        const browserStats=await page.evaluate(()=>window.sampleGrove());
        const currentSystem=await system(browserSession,gateway.pid);
        const {metrics}=await client.send('Performance.getMetrics');
        const elapsed=(sampleTime-lastSample)/1000;
        frameTimes.push(...browserStats.frames);
        report.samples.push({
          seconds:(sampleTime-start)/1000,fps:browserStats.frames.length/elapsed,
          frameMsP95:percentile(browserStats.frames,.95),captureBytes:browserStats.bytes,
          chromeHeapMiB:metrics.find(m=>m.name==='JSHeapUsedSize')?.value/1048576,
          browserCpuPctPerCore:100*(currentSystem.browserCpuSeconds-previousSystem.browserCpuSeconds)/elapsed,
          gatewayCpuPctPerCore:currentSystem.gatewayCpuSeconds!==null&&previousSystem.gatewayCpuSeconds!==null?
            100*(currentSystem.gatewayCpuSeconds-previousSystem.gatewayCpuSeconds)/elapsed:null,
          ...currentSystem,
        });
        previousSystem=currentSystem;lastSample=sampleTime;nextSample=sampleTime+15000;
        fs.writeFileSync(path.join(out,'soak-progress.json'),JSON.stringify(report,null,2));
        if(report.samples.length%4===0)console.log('Elapsed',Math.round((sampleTime-start)/1000),'s | events',event,'| ACKs',acks.size);
      }
      await sleep(Math.max(0,900-(performance.now()-time)));
    }
    const elapsedSeconds=(performance.now()-start)/1000;
    await sleep(1800);
    const tail=await page.evaluate(()=>window.stopGrove());
    frameTimes.push(...tail.frames);
    const latencies=[...attempted].flatMap(([id,time])=>acks.has(id)?[acks.get(id)-time]:[]);
    const state=await(await fetch(origin+'/api/state')).json();
    const qa=await(await fetch(origin+'/api/qa')).json();
    Object.assign(report,{elapsedSeconds,roundsAdvanced:state.round-initial.round,qa,voiceClips,soundFiles:[...sound],
      captureBytes:tail.bytes,frameMsP50:percentile(frameTimes,.5),frameMsP95:percentile(frameTimes,.95),
      meanFps:frameTimes.length*1000/frameTimes.reduce((sum,ms)=>sum+ms,0),
      eventsAttempted:attempted.size,visibleAcks:latencies.length,ackP95Ms:percentile(latencies,.95),
    });
    fs.writeFileSync(path.join(out,'soak-results.json'),JSON.stringify(report,null,2)+'\n');
    const {samples,...summary}=report;console.log(summary);
    assert.equal(state.players.length,100);
    assert.ok(tail.bytes>1000,'Browser capture did not produce video');
    assert.equal(sound.size,4);
    assert.deepEqual(errors,[]);
    if(seconds>=60){
      assert.ok(state.round>initial.round,'Automatic rounds did not advance');
      assert.ok(latencies.length/attempted.size>=.95,'Excessive unconfirmed visual effects');
    }
  }finally{
    await browser?.close();
    gateway.kill('SIGTERM');
  }
}
soak().catch(error=>{console.error(error);process.exitCode=1;});
