// Use an isolated mock room and synthetic names for every capture.
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const port = process.env.PORT || '18767';
const output = process.env.DEMO_OUTPUT_DIR || 'demo-output';
const renderer = process.env.QA_RENDERER || 'canvas';
const url = 'http://127.0.0.1:' + port;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const names = [
  '晨跑的小狐狸','薄荷围巾旅人','好天气的一天','雾里的松果',
  '花田露露','晒太阳的石头','山涧溪溪','CloudRunner',
  '萤火小麦','小橘子','林间微风','甜甜圈',
  '漫游的橡果','泡泡雨点','森林见习生','春天来信',
];

async function post(route,data){
  const response=await fetch(url+'/api/'+route,{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),
  });
  const body=await response.json();
  assert.ok(response.ok,JSON.stringify(body));
  return body;
}
const control=(action,extra)=>post('control',{action,...extra});
const join=i=>post('mock',{userId:'qa'+i,nickname:names[i-1]||'森林伙伴'+i,type:'COMMENT',detail:'加入'});
const state=async()=>await(await fetch(url+'/api/state')).json();

async function capture(){
  fs.mkdirSync(output,{recursive:true});
  const server=spawn(process.execPath,['services/live-gateway/server.ts'],{
    env:{...process.env,PORT:port,MOCK_DB_PATH:':memory:'},stdio:['ignore','pipe','inherit'],
  });
  let browser;
  try{
    // Wait for this child to listen so a port conflict cannot use another room.
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(new Error('Mock gateway did not start')),6000);
      server.once('error',error=>{clearTimeout(timeout);reject(error);});
      server.once('exit',code=>{clearTimeout(timeout);reject(new Error('Mock gateway exited: '+code));});
      server.stdout.on('data',data=>{
        if(data.toString().includes('Mock only:')){clearTimeout(timeout);resolve();}
      });
    });
    assert.equal((await state()).players.length,0);
    await control('autoNext',{enabled:false});
    await join(1);
    browser=await chromium.launch({
      ...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),
      headless:true,
    });
    const page=await browser.newPage({viewport:{width:360,height:640},deviceScaleFactor:1});
    const errors=[],acks=new Set();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
    page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
      const message=JSON.parse(payload);
      if(message.type==='ack')acks.add(message.eventId);
    }));
    const open=async()=>{
      await page.goto(url+'/game'+(renderer==='canvas'?'?renderer=canvas':''));
      await page.locator('canvas').waitFor();
      await delay(1000);
    };
    const shot=name=>page.screenshot({path:path.join(output,name+'.png')});
    await open();
    const outputCanvas=page.locator('canvas');
    assert.equal(await outputCanvas.getAttribute('width'),'1080');
    assert.equal(await outputCanvas.getAttribute('height'),'1920');
    const activeRenderer=await outputCanvas.evaluate(canvas=>canvas.getContext('2d')?'canvas':'webgl');
    if(renderer==='canvas')assert.equal(activeRenderer,'canvas');
    await shot('01-single');

    await page.goto('about:blank');
    for(let i=2;i<=16;i++)await join(i);
    await open();
    await shot('02-sixteen');
    await page.goto('about:blank');
    for(let i=17;i<=100;i++)await join(i);
    await open();
    await shot('03-one-hundred');
    const gift=await post('mock',{userId:'qa100',nickname:'森林伙伴100',type:'GIFT',detail:'mock_scarf'});
    for(let i=0;i<35&&!acks.has(gift.eventId);i++)await delay(60);
    assert.ok(acks.has(gift.eventId),'The focus member must have a visible scarf ACK');
    await shot('04-focus');

    const speed=gift.state.speed,regionTime=gift.state.lapDistance/speed;
    let previous=0;
    const positions=[
      ['05-bridge',1+1100/3600],['06-stepping',1+2540/3600],['07-ridge',2+1100/3600],
      ['08-crystal',3+1100/3600],['09-cloud',4+1100/3600],
    ];
    for(const [name,region] of positions){
      await control('start');
      await control('tick',{seconds:region*regionTime-previous});
      const paused=await control('pause');
      previous=paused.lap*regionTime+paused.lapProgress/speed;
      await delay(1600);
      await shot(name);
    }
    await control('start');
    await control('tick',{seconds:regionTime});
    await delay(1500);
    await shot('10-finished');
    const final=await state();
    assert.equal(final.players.length,100);
    assert.equal(final.phase,'finished');
    assert.equal(final.lap,5);
    assert.deepEqual(errors,[]);
    const summary={
      renderer,activeRenderer,viewport:[360,640],members:[1,16,100],lastMemberScarfAck:true,completedRegions:final.lap,pageErrors:errors,
    };
    fs.writeFileSync(path.join(output,'visual-qa.json'),JSON.stringify(summary,null,2)+'\n');
    console.log(summary);
  }finally{
    await browser?.close();
    server.kill('SIGTERM');
  }
}

capture().catch(error=>{console.error(error);process.exitCode=1;});
