import { createServer } from 'node:http';
import { readFileSync, mkdirSync, existsSync, statSync, createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve, extname, sep } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { GameEngine } from '../../packages/game-engine/engine.ts';
import { RendererAcks } from '../../packages/game-engine/renderer-ack.ts';
import { mockEvent } from './mock.ts';
import { safeNickname, type EventType } from '../../packages/protocol/events.ts';
import type { ServerMessage, EffectMessage } from '../../packages/protocol/realtime.ts';
import type { IncomingMessage } from 'node:http';

const dataDir=fileURLToPath(new URL('../../data/',import.meta.url));
mkdirSync(dataDir,{recursive:true});
const game = new GameEngine(process.env.MOCK_DB_PATH || join(dataDir,'mock.sqlite'));
const port = Number(process.env.PORT??8765);
const room = 'demo';
const dist=fileURLToPath(new URL('../../dist/',import.meta.url));
if (!existsSync(join(dist,'index.html'))) throw new Error('先运行 npm run build 生成 dist');
const acks=new RendererAcks();
const wss=new WebSocketServer({noServer:true,maxPayload:4096});
let autoNext=true, finishedAt:number|null=null, lastTick=performance.now();
const validHost=(req:IncomingMessage)=>req.headers.host===`127.0.0.1:${port}`||req.headers.host===`localhost:${port}`;
const validOrigin=(req:IncomingMessage)=>!req.headers.origin||['http://127.0.0.1:'+port,'http://localhost:'+port].includes(req.headers.origin);
function broadcast(m:ServerMessage) {const s=JSON.stringify(m);for(const c of wss.clients)if(c.readyState===WebSocket.OPEN&&c.bufferedAmount<256000)c.send(s);}
function snapshot(){broadcast({type:'snapshot',state:game.snapshot(room),autoNext});}
function sendEffect(e:EffectMessage){acks.add(e);broadcast(e);}
async function body(req:IncomingMessage):Promise<Record<string,unknown>> {
  if(!req.headers['content-type']?.startsWith('application/json')) throw new Error('JSON required');
  let raw='';
  for await(const part of req) { raw+=String(part); if(raw.length>16000) throw new Error('Request too large'); }
  const parsed:unknown=JSON.parse(raw);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)) throw new Error('Invalid JSON object');
  return parsed as Record<string,unknown>;
}
const mime:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.json':'application/json; charset=utf-8','.ico':'image/x-icon'};
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  const json=(v:unknown,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(v));};
  try {
    if(!validHost(req)||!validOrigin(req))return json({error:'Local app only'},403);
    const path=new URL(req.url??'/', 'http://127.0.0.1').pathname;
    if(req.method==='GET'&&path==='/api/state') return json(game.snapshot(room));
    if(req.method==='POST'&&path==='/api/mock') {
      const b=await body(req);
      const e=mockEvent(room,String(b.userId??'viewer_1'),String(b.nickname??'测试观众'),String(b.type??'JOIN') as EventType,typeof b.detail==='string'?b.detail:undefined);
      const r=game.apply(e);snapshot();
      if(r.effects.length&&!r.duplicate)sendEffect({type:'effect',eventId:r.eventId,userId:e.user.id,nickname:r.state.players.find(p=>p.userId===e.user.id)?.nickname??safeNickname(e.user.nickname),effects:r.effects,revision:r.state.revision,test:true});
      return json(r);
    }
    if(req.method==='POST'&&path==='/api/control') {
      const b=await body(req), a=String(b.action);
      if(a==='autoNext'){autoNext=b.enabled===true;snapshot();return json(game.snapshot(room));}
      if(a==='tick'){const s=game.tick(room,Number(b.seconds??1));snapshot();return json(s);}
      if(!['start','pause','next','leader'].includes(a)) throw new Error('无效动作');
      const s=game.control(room,a as 'start'|'pause'|'next'|'leader',typeof b.userId==='string'?b.userId:undefined);
      lastTick=performance.now();finishedAt=null;snapshot();return json(s);
    }
    if(req.method!=='GET')return json({error:'Not found'},404);
    const relative=path==='/'||path==='/game'?'index.html':decodeURIComponent(path.slice(1));
    const f=resolve(dist,relative);
    if(f!==resolve(dist,'index.html')&&!f.startsWith(resolve(dist)+sep))return json({error:'Not found'},404);
    if(!mime[extname(f)]||!existsSync(f)||!statSync(f).isFile())return json({error:'Not found'},404);
    if(extname(f)==='.html')res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' ws://127.0.0.1:"+port+" ws://localhost:"+port+"; frame-ancestors 'self'");
    res.writeHead(200,{'Content-Type':mime[extname(f)],'Content-Length':statSync(f).size});
    createReadStream(f).pipe(res);
  } catch(error) {return json({error:error instanceof Error?error.message:'Request failed'},400);}
});
server.on('upgrade',(req,socket,head)=>{
  if(req.url!=='/ws'||!validHost(req)||!validOrigin(req)){socket.destroy();return;}
  wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
});
wss.on('connection',ws=>{
  ws.send(JSON.stringify({type:'snapshot',state:game.snapshot(room),autoNext}));
  ws.on('message',data=>{try{const ack=acks.accept(JSON.parse(data.toString()));if(ack)broadcast(ack);}catch{/* ignore malformed local mock ACK */}});
  ws.on('error',()=>{/* browser can reconnect for snapshot */});
});
const timer=setInterval(()=>{
  const now=performance.now(), delta=Math.min(0.5,(now-lastTick)/1000);lastTick=now;
  try{
    let s=game.snapshot(room);
    if(s.phase==='running'&&s.players.length){s=game.tick(room,delta);snapshot();}
    if(s.phase==='finished'){
      finishedAt??=now;
      if(autoNext&&now-finishedAt>=4000){game.control(room,'next');finishedAt=null;snapshot();}
    }else finishedAt=null;
  }catch(error){console.error('Mock tick error',error);}
},150);
server.listen(port,'127.0.0.1',()=>console.log('Mock only: http://127.0.0.1:'+port));
function shutdown(){clearInterval(timer);for(const ws of wss.clients)ws.terminate();wss.close();server.close(()=>{game.close();process.exit(0);});}
process.on('SIGINT',shutdown); process.on('SIGTERM',shutdown);
