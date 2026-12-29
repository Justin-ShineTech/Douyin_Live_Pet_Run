// Exercises the six sheets and the mixer on a real Canvas renderer.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');

const out=process.env.DEMO_OUTPUT_DIR||'demo-output';
const port=process.env.PORT||'18771',origin='http://127.0.0.1:'+port;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function post(route,data){
  const response=await fetch(origin+'/api/'+route,{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),
  });
  const result=await response.json();
  assert.ok(response.ok,JSON.stringify(result));
  return result;
}
const interaction=(id,type,detail,nickname='森林伙伴')=>post('mock',{userId:id,nickname,type,detail});

async function smoke(){
  fs.mkdirSync(out,{recursive:true});
  let browser;
  const gateway=spawn(process.execPath,['services/live-gateway/server.ts'],{
    env:{...process.env,PORT:port,MOCK_DB_PATH:':memory:'},stdio:['ignore','pipe','inherit'],
  });
  try{
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Gateway startup failed')),6000);
      gateway.once('error',e=>{clearTimeout(timeout);reject(e);});
      gateway.once('exit',code=>{clearTimeout(timeout);reject(Error('Gateway exited: '+code));});
      gateway.stdout.on('data',chunk=>{if(chunk.toString().includes('Mock only:')){clearTimeout(timeout);resolve();}});
    });
    browser=await chromium.launch({
      ...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),headless:true,
    });
    const context=await browser.newContext({viewport:{width:360,height:640}});
    const page=await context.newPage(),errors=[],acked=new Set(), atlases=new Set();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.ok()&&r.url().endsWith('_poses.png'))atlases.add(r.url().split('/').pop());});
    page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
      const m=JSON.parse(payload);
      if(m.type==='ack')acked.add(m.eventId);
    }));
    await page.addInitScript(()=>{
      window.poseRows=new Set();
      window.soundStarts=[];
      const draw=CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
        if(source.width===1024&&source.height===1280&&args.length===8&&args[2]===256&&args[3]===256){
          window.poseRows.add(Math.floor(args[1]/256));
        }
        return draw.call(this,source,...args);
      };
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        if(this.buffer)window.soundStarts.push({duration:this.buffer.duration,loop:this.loop});
        return start.apply(this,args);
      };
    });
    const open=async()=>{
      await page.goto(origin+'/game?renderer=canvas');
      await page.locator('canvas').waitFor();
    };
    async function confirm(effect){
      for(let i=0;i<60&&!acked.has(effect.eventId);i++)await delay(60);
      assert.ok(acked.has(effect.eventId),'No visual ACK for '+effect.effects.join(','));
    }
    await open();
    await page.getByRole('button',{name:'启用直播画面语音'}).click();
    const sfx=page.getByRole('button',{name:'直播画面音效'});
    await sfx.click();
    await page.waitForFunction(()=>window.soundStarts.some(sample=>sample.loop&&sample.duration>=12));
    await confirm(await interaction('fox','COMMENT','加入','枫果'));
    await confirm(await interaction('bun','COMMENT','兔子','莓耳'));
    await confirm(await interaction('cloud','COMMENT','云朵','卷云'));
    for(const id of ['fox','bun','cloud'])await confirm(await interaction(id,'GIFT','mock_scarf'));
    await page.screenshot({path:path.join(out,'three-pets.png')});
    assert.equal(atlases.size,6);
    await confirm(await interaction('bun','GIFT','mock_cheer'));
    await page.waitForFunction(()=>window.poseRows.has(4));

    await post('control',{action:'start'});
    await page.waitForFunction(()=>window.poseRows.has(2));
    await page.screenshot({path:path.join(out,'airborne.png')});
    await page.waitForFunction(()=>window.poseRows.has(3));
    await post('control',{action:'pause'});
    const animation=await page.evaluate(()=>[...window.poseRows].sort());
    assert.deepEqual(animation,[0,1,2,3,4]);
    const played=await page.evaluate(()=>window.soundStarts);
    for(const duration of [.54,.46,1.43]){
      assert.ok(played.some(sample=>!sample.loop&&Math.abs(sample.duration-duration)<.015),'Missing playback for '+duration);
    }
    await sfx.click();
    const loops=played.filter(sample=>sample.loop).length;
    await delay(200);
    assert.equal(await page.evaluate(()=>window.soundStarts.filter(sample=>sample.loop).length),loops);

    await page.goto('about:blank');
    const pending=await interaction('cloud','COMMENT','挥手','卷云');
    assert.equal(acked.has(pending.eventId),false);
    await open();await confirm(pending);
    const stats=await(await fetch(origin+'/api/qa')).json();
    assert.deepEqual(stats.pets,{fox:1,rabbit:1,cloud:1});
    assert(!/枫果|莓耳|卷云|nickname|userId|eventId/.test(JSON.stringify(stats)));
    assert.deepEqual(errors,[]);
    const report={atlases:atlases.size,actionRows:animation.length,soundPlayback:played.filter(sample=>sample.loop||sample.duration<2).length,
      recoveredPending:true,visibleAcks:acked.size,anonymousExport:true,pageErrors:errors};
    fs.writeFileSync(path.join(out,'pets-qa.json'),JSON.stringify(report,null,2)+'\n');
    console.log(report);
  }finally{
    await browser?.close();
    gateway.kill('SIGTERM');
  }
}
smoke().catch(error=>{console.error(error);process.exitCode=1;});
