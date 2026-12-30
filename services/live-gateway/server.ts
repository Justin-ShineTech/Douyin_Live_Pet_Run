import { createServer } from 'node:http';
import { readFileSync, mkdirSync, existsSync, statSync, createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve, extname, sep } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { GameEngine } from '../../packages/game-engine/engine.ts';
import { DeliveryBusy } from '../../packages/game-engine/renderer-ack.ts';
import { mockEvent } from './mock.ts';
import { PETS, type EventType } from '../../packages/protocol/events.ts';
import type { ServerMessage, EffectMessage } from '../../packages/protocol/realtime.ts';
import {LocalVoiceProvider} from '../local-voice/provider.ts';
import {effectClip,progressClip,isVoiceClip,priorityFor,type VoiceClip} from '../../packages/audio-engine/catalog.ts';
import type { IncomingMessage } from 'node:http';

const dataDir=fileURLToPath(new URL('../../data/',import.meta.url));
mkdirSync(dataDir,{recursive:true});
const game = new GameEngine(process.env.MOCK_DB_PATH || join(dataDir,'mock.sqlite'));
const port = Number(process.env.PORT??8765);
const room = 'demo';
const dist=fileURLToPath(new URL('../../dist/',import.meta.url));
if (!existsSync(join(dist,'index.html'))) throw new Error('先运行 npm run build 生成 dist');
const acks=game.renderer;
const wss=new WebSocketServer({noServer:true,maxPayload:4096});
let autoNext=game.autoNext(room), finishedAt:number|null=null, lastTick=performance.now();
const renderers=new Map<WebSocket,{visible:boolean;output:boolean}>();
let renderer:WebSocket|null=null;
const inFlight=new Map<string,{effect:EffectMessage;sentAt:number;received:boolean}>();
const RENDER_WINDOW=4, RENDER_RETRY_MS=10000;
const SETTLEMENT_MS=4000, FINISH_VOICE_LIMIT_MS=18000;
const voice=new LocalVoiceProvider();
let voiceOwner:WebSocket|null=null;
let finishVoice:{owner:WebSocket;id:string;round:number}|null=null;
let lastState=game.snapshot(room);
function voiceSend(clip:VoiceClip,id:string,round:number){
  const owner=voiceOwner;
  if(owner?.readyState!==WebSocket.OPEN||owner.bufferedAmount>=256000)return null;
  owner.send(JSON.stringify({type:'voice',intent:{id,clip,round,createdAt:Date.now(),priority:priorityFor(clip),test:true}} satisfies ServerMessage));
  return owner;
}
function ownerStatus(){
  for(const c of wss.clients)if(c.readyState===WebSocket.OPEN)c.send(JSON.stringify({type:'voice_owner',owned:c===voiceOwner,occupied:voiceOwner!==null} satisfies ServerMessage));
}
function voiceReset(round:number){
  if(voiceOwner?.readyState===WebSocket.OPEN)voiceOwner.send(JSON.stringify({type:'voice_reset',round} satisfies ServerMessage));
}
const validHost=(req:IncomingMessage)=>req.headers.host===`127.0.0.1:${port}`||req.headers.host===`localhost:${port}`;
const validOrigin=(req:IncomingMessage)=>!req.headers.origin||['http://127.0.0.1:'+port,'http://localhost:'+port].includes(req.headers.origin);
function broadcast(m:ServerMessage) {const s=JSON.stringify(m);for(const c of wss.clients)if(c.readyState===WebSocket.OPEN&&c.bufferedAmount<256000)c.send(s);}
function pumpEffects(){
  const eligible=[...renderers].filter(([ws,info])=>info.visible&&ws.readyState===WebSocket.OPEN);
  const next=eligible.find(([,info])=>info.output)?.[0]??eligible[0]?.[0]??null;
  if(next!==renderer){
    if(renderer?.readyState===WebSocket.OPEN)renderer.send(JSON.stringify({type:'renderer_status',active:false} satisfies ServerMessage));
    renderer=next;inFlight.clear();
    renderer?.send(JSON.stringify({type:'renderer_status',active:true} satisfies ServerMessage));
  }
  if(!renderer||renderer.bufferedAmount>=256000)return;
  const now=Date.now();
  for(const [id,pending] of inFlight){
    if(pending.effect.session!==lastState.liveSession||now-pending.sentAt>=RENDER_RETRY_MS)inFlight.delete(id);
  }
  if(inFlight.size>=RENDER_WINDOW)return;
  for(const effect of acks.pending(room,lastState.liveSession,now)){
    if(inFlight.has(effect.eventId))continue;
    inFlight.set(effect.eventId,{effect,sentAt:now,received:false});
    renderer.send(JSON.stringify(effect));
    if(inFlight.size>=RENDER_WINDOW)break;
  }
}
function snapshot(){
  const state=game.snapshot(room),previous=lastState;lastState=state;
  broadcast({type:'snapshot',state,autoNext});
  if(state.liveSession!==previous.liveSession){
    inFlight.clear();
    broadcast({type:'effect_history',entries:[]} satisfies ServerMessage);
  }
  if(state.round!==previous.round){
    voiceReset(state.round);finishedAt=null;finishVoice=null;
    if(state.phase==='running'&&state.players.length)voiceSend('start','start:'+state.round,state.round);
  }else if(state.lap>previous.lap){
    const clip=progressClip(state.lap),id='lap:'+state.round+':'+state.lap;
    const owner=clip?voiceSend(clip,id,state.round):null;
    if(clip==='finish'&&owner)finishVoice={owner,id,round:state.round};
  }else if(state.phase==='running'&&previous.phase==='lobby'&&state.players.length){
    voiceSend('start','start:'+state.round,state.round);
  }
  if(state.phase==='finished')finishedAt??=performance.now();
  else {finishedAt=null;finishVoice=null;}
}
async function body(req:IncomingMessage):Promise<Record<string,unknown>> {
  if(!req.headers['content-type']?.startsWith('application/json')) throw new Error('JSON required');
  let raw='';
  for await(const part of req) { raw+=String(part); if(raw.length>16000) throw new Error('Request too large'); }
  const parsed:unknown=JSON.parse(raw);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)) throw new Error('Invalid JSON object');
  return parsed as Record<string,unknown>;
}
const mime:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.wav':'audio/wav','.json':'application/json; charset=utf-8','.ico':'image/x-icon'};
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  const json=(v:unknown,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(v));};
  try {
    if(!validHost(req)||!validOrigin(req))return json({error:'Local app only'},403);
    const path=new URL(req.url??'/', 'http://127.0.0.1').pathname;
    if(req.method==='GET'&&path==='/api/state') return json(game.snapshot(room));
    if(req.method==='GET'&&path==='/api/qa'){
      const s=game.snapshot(room);
      const pets=Object.fromEntries(Object.keys(PETS).map(skin=>[skin,s.players.filter(player=>player.skinId===skin).length]));
      return json({test:true,round:s.round,phase:s.phase,completedRegions:s.lap,members:s.players.length,pets,
        effects:acks.counts(room,s.liveSession),voiceOutputActive:voiceOwner!==null});
    }
    if(req.method==='GET'&&path==='/api/voice/status')return json(voice.status());
    if(req.method==='GET'&&path.startsWith('/api/voice/')){
      const clip=path.slice('/api/voice/'.length);
      if(!isVoiceClip(clip))return json({error:'Unknown voice clip'},404);
      try{
        const result=await voice.get(clip);
        res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':result.audio.length,'X-Voice-Provider':result.provider});res.end(result.audio);return;
      }catch{return json({error:'本地中文语音当前不可用；请启动 CosyVoice 服务或安装 Windows 中文语音包'},503);}
    }
    if(req.method==='POST'&&path==='/api/mock') {
      const b=await body(req);
      const e=mockEvent(room,String(b.userId??'viewer_1'),String(b.nickname??'测试观众'),String(b.type??'JOIN') as EventType,typeof b.detail==='string'?b.detail:undefined);
      const r=game.apply(e);snapshot();
      const {delivery,...result}=r;
      if(delivery)broadcast({type:'effect_notice',effect:delivery});
      pumpEffects();
      return json(result);
    }
    if(req.method==='POST'&&path==='/api/control') {
      const b=await body(req), a=String(b.action);
      if(a==='autoNext'){const enabled=b.enabled===true;game.setAutoNext(room,enabled);autoNext=enabled;snapshot();return json(game.snapshot(room));}
      if(a==='tick'){const s=game.tick(room,Number(b.seconds??1));snapshot();return json(s);}
      if(!['start','pause','next','leader','newSession'].includes(a)) throw new Error('无效动作');
      const s=game.control(room,a as Parameters<GameEngine['control']>[1],typeof b.userId==='string'?b.userId:undefined);
      lastTick=performance.now();snapshot();return json(s);
    }
    if(req.method!=='GET')return json({error:'Not found'},404);
    const relative=path==='/'||path==='/game'?'index.html':decodeURIComponent(path.slice(1));
    const f=resolve(dist,relative);
    if(f!==resolve(dist,'index.html')&&!f.startsWith(resolve(dist)+sep))return json({error:'Not found'},404);
    if(!mime[extname(f)]||!existsSync(f)||!statSync(f).isFile())return json({error:'Not found'},404);
    if(extname(f)==='.html')res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' ws://127.0.0.1:"+port+" ws://localhost:"+port+"; media-src 'self' blob:; frame-ancestors 'self'");
    res.writeHead(200,{'Content-Type':mime[extname(f)],'Content-Length':statSync(f).size});
    createReadStream(f).pipe(res);
  } catch(error) {
    const message=error instanceof Error?error.message:'Request failed';
    return json({error:message},error instanceof DeliveryBusy?503:400);
  }
});
server.on('upgrade',(req,socket,head)=>{
  if(req.url!=='/ws'||!validHost(req)||!validOrigin(req)){socket.destroy();return;}
  wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
});
wss.on('connection',ws=>{
  const state=game.snapshot(room);
  ws.send(JSON.stringify({type:'snapshot',state,autoNext} satisfies ServerMessage));
  ws.send(JSON.stringify({type:'effect_history',entries:acks.recent(room,state.liveSession)} satisfies ServerMessage));
  ownerStatus();
  ws.on('message',data=>{try{
    const m=JSON.parse(data.toString());
    if(m?.type==='renderer_ready'&&typeof m.visible==='boolean'&&typeof m.output==='boolean'){
      renderers.set(ws,{visible:m.visible,output:m.output});
      pumpEffects();return;
    }
    if(m?.type==='voice_claim'){if(!voiceOwner)voiceOwner=ws;ownerStatus();return;}
    if(m?.type==='voice_release'){releaseVoice(ws);return;}
    if(m?.type==='voice_finish_settled'){
      if(m.test===true&&finishVoice?.owner===ws&&finishVoice.id===m.id&&finishVoice.round===m.round)finishVoice=null;
      return;
    }
    if(ws!==renderer||(m?.type!=='renderer_ack'&&m?.type!=='renderer_received'))return;
    const pending=inFlight.get(m.eventId);
    if(!pending||pending.effect.session!==lastState.liveSession||(m.type==='renderer_ack'&&!pending.received))return;
    if(!acks.accept(room,pending.effect,m))return;
    if(m.type==='renderer_received'){pending.received=true;return;}
    const {effect}=pending;
    inFlight.delete(effect.eventId);
    broadcast({type:'ack',eventId:effect.eventId,revision:effect.revision,test:true});
    const clip=effectClip(effect.effects);
    if(clip)voiceSend(clip,effect.eventId,lastState.round);
    pumpEffects();
  }catch{/* ignore malformed local mock ACK */}});
  ws.on('close',()=>{renderers.delete(ws);releaseVoice(ws);pumpEffects();});
  ws.on('error',()=>{/* browser can reconnect for snapshot */});
});
function releaseVoice(ws:WebSocket){
  if(finishVoice?.owner===ws)finishVoice=null;
  if(voiceOwner===ws){voiceOwner=null;ownerStatus();}
}
const timer=setInterval(()=>{
  const now=performance.now(), delta=Math.min(0.5,(now-lastTick)/1000);lastTick=now;
  try{
    let s=game.snapshot(room);
    if(s.round!==lastState.round)snapshot();
    if(s.phase==='running'&&s.players.length){s=game.tick(room,delta);snapshot();}
    if(s.phase==='finished'){
      finishedAt??=now;
      const elapsed=now-finishedAt;
      if(autoNext&&elapsed>=SETTLEMENT_MS&&(!finishVoice||elapsed>=FINISH_VOICE_LIMIT_MS)){
        game.control(room,'next');snapshot();
      }
    }
    pumpEffects();
  }catch(error){console.error('Mock tick error',error);}
},150);
server.listen(port,'127.0.0.1',()=>console.log('Mock only: http://127.0.0.1:'+port));
function shutdown(){clearInterval(timer);for(const ws of wss.clients)ws.terminate();wss.close();server.close(()=>{game.close();process.exit(0);});}
process.on('SIGINT',shutdown); process.on('SIGTERM',shutdown);
