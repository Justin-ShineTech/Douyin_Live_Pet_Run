import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const root=dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.PET_RUN_PORT||8765);
if(!Number.isInteger(port)||port<1||port>65535){console.error('Invalid PET_RUN_PORT');process.exit(1);}
const url='http://127.0.0.1:'+port;
const available=await new Promise(resolve=>{
  const check=createServer();check.once('error',()=>resolve(false));check.listen(port,'127.0.0.1',()=>check.close(()=>resolve(true)));
});
if(!available){console.error('Port '+port+' is already in use. Close the previous test server or set PET_RUN_PORT.');process.exit(1);}
let stopped=false;
const child=spawn(process.execPath,[join(root,'services','live-gateway','server.ts')],{
  cwd:root,env:{...process.env,PORT:String(port),MOCK_DB_PATH:join(root,'data','mock.sqlite')},stdio:'inherit',shell:false
});
child.on('exit',code=>{stopped=true;process.exitCode=code||0;});
child.on('error',error=>{console.error(error.message);stopped=true;process.exitCode=1;});
process.on('SIGINT',()=>{if(!stopped)child.kill('SIGINT');});
process.on('SIGTERM',()=>{if(!stopped)child.kill('SIGTERM');});
let ok=false;
for(let i=0;i<80&&!stopped;i++){
  try{const r=await fetch(url+'/api/state',{signal:AbortSignal.timeout(500)});if(r.ok){const data=await r.json();if(data.roomId==='demo'){ok=true;break;}}}catch{}
  await new Promise(r=>setTimeout(r,150));
}
if(!ok){console.error('Failed to start the local mock server.');if(!stopped)child.kill();process.exitCode=1;}
else{
  console.log('\nMorning Grove Pet Run is ready: '+url);
  console.log('Game output: '+url+'/game');
  console.log('Mock only. Keep this window open; press Ctrl+C to stop.\n');
  if(process.platform==='win32'&&!process.env.PET_RUN_NO_BROWSER){
    const open=spawn('explorer.exe',[url],{stdio:'ignore',detached:true});
    open.on('error',()=>console.log('Open the URL above in Chrome or Edge manually.'));
    open.unref();
  }
}
