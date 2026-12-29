import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import Phaser from 'phaser';
import {RunScene} from './scene.ts';
import {stageAt,courseDistance} from './adventure.ts';
import type {RoomState} from '../../packages/game-engine/engine.ts';
import type {ServerMessage,EffectMessage,ClientMessage} from '../../packages/protocol/realtime.ts';
import {VoicePlayer,type VoiceView} from './voice.ts';
import './styles.css';
const phaseLabels={lobby:'等待出发',running:'跑步中',paused:'休息中',finished:'完成'};
const canvasOnly=window.location.pathname==='/game';
type Log={eventId:string;nickname:string;effects:string[];confirmed:boolean};
function App(){
  const [state,setState]=useState<RoomState|null>(null),[connected,setConnected]=useState(false),[autoNext,setAutoNext]=useState(true);
  const [logs,setLogs]=useState<Log[]>([]),[uid,setUid]=useState('viewer_1'),[nickname,setNickname]=useState('小橘子'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const mount=useRef<HTMLDivElement>(null), scene=useRef<RunScene|null>(null),socket=useRef<WebSocket|null>(null);
  const last=useRef<RoomState|null>(null),nextId=useRef(0);
  const [voiceOwner,setVoiceOwner]=useState(false),[voiceOccupied,setVoiceOccupied]=useState(false);
  const [voiceView,setVoiceView]=useState<VoiceView>({state:'off',queued:0,provider:''}),[voiceVolume,setVoiceVolume]=useState(80);
  const voice=useRef<VoicePlayer|null>(null);
  useEffect(()=>{
    const v=new VoicePlayer(setVoiceView,({id,round})=>{
      if(socket.current?.readyState===WebSocket.OPEN){
        socket.current.send(JSON.stringify({type:'voice_finish_settled',id,round,test:true} satisfies ClientMessage));
      }
    });
    voice.current=v;return()=>{v.destroy();voice.current=null;};
  },[]);
  async function toggleVoice(){
    if(voiceOwner){voice.current?.setOwned(false);setVoiceOwner(false);socket.current?.send(JSON.stringify({type:'voice_release'}));return;}
    if(voiceOccupied||socket.current?.readyState!==WebSocket.OPEN)return;
    try{await voice.current?.unlock();if(socket.current?.readyState===WebSocket.OPEN)socket.current.send(JSON.stringify({type:'voice_claim'}));}
    catch{setVoiceView({state:'unavailable',queued:0,provider:''});}
  }
  const voiceLabel=voiceOwner?({off:'语音已静音',ready:'已启用 · 等待互动',loading:'正在合成本地语音',playing:'正在播放',unavailable:'本地语音暂不可用'})[voiceView.state]:voiceOccupied?'另一窗口正在播放语音':'语音默认关闭';
  const voiceProvider=voiceView.provider==='cosyvoice'?'CosyVoice 本地模型':voiceView.provider==='windows-local'?'Windows 本地普通话':'自动选择本地语音';
  useEffect(()=>{
    function sendAck(m:ClientMessage){if(socket.current?.readyState===WebSocket.OPEN)socket.current.send(JSON.stringify(m));}
    const s=new RunScene(sendAck);scene.current=s;
    const game=new Phaser.Game({type:new URLSearchParams(location.search).get('renderer')==='canvas'?Phaser.CANVAS:Phaser.AUTO,parent:mount.current!,width:1080,height:1920,backgroundColor:'#b5d3ad',scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH},scene:s,render:{antialias:true,pixelArt:false}});
    if(last.current)s.setState(last.current);
    return()=>{scene.current=null;game.destroy(true);};
  },[]);
  useEffect(()=>{
    let closed=false,retry:number|undefined;
    function connect(){
      const ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws');socket.current=ws;
      ws.onopen=()=>setConnected(true);
      ws.onmessage=event=>{
        try{
          const m=JSON.parse(event.data) as ServerMessage;
          if(m.type==='snapshot'){voice.current?.setRound(m.state.round);last.current=m.state;setState(m.state);setAutoNext(m.autoNext);scene.current?.setState(m.state);}
          if(m.type==='effect'){scene.current?.effect(m);setLogs(old=>[{eventId:m.eventId,nickname:m.nickname,effects:m.effects,confirmed:false},...old].slice(0,20));}
          if(m.type==='voice_owner'){setVoiceOwner(m.owned);setVoiceOccupied(m.occupied);voice.current?.setOwned(m.owned);}
          if(m.type==='voice_reset')voice.current?.setRound(m.round);
          if(m.type==='voice')voice.current?.enqueue(m.intent);
          if(m.type==='ack')setLogs(old=>old.map(l=>l.eventId===m.eventId?{...l,confirmed:true}:l));
        }catch{/* ignore invalid mock message */}
      };
      ws.onclose=()=>{setConnected(false);setVoiceOwner(false);setVoiceOccupied(false);voice.current?.setOwned(false);if(!closed)retry=window.setTimeout(connect,1100);};ws.onerror=()=>ws.close();
    }
    connect();return()=>{closed=true;window.clearTimeout(retry);socket.current?.close();};
  },[]);
  async function api(path:string,data:unknown){
    const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const j=await response.json();if(!response.ok)throw new Error(j.error??'请求失败');return j;
  }
  async function work(f:()=>Promise<unknown>){if(busy)return;setBusy(true);setError('');try{await f();}catch(e){setError(e instanceof Error?e.message:'请求失败');}finally{setBusy(false);}}
  function mock(type:string,detail?:string){return api('/api/mock',{userId:uid,nickname,type,detail});}
  const control=(action:string,extra:object={})=>api('/api/control',{action,...extra});
  async function batch(n:number){
    const start=nextId.current;
    for(let i=0;i<n;i++){const id=start+i+1;await api('/api/mock',{userId:'batch_'+id,nickname:'森林伙伴 '+id,type:'JOIN'});nextId.current=id;}
  }
  const renderPreview=<div className="preview-shell"><div className="game-mount" ref={mount} aria-label="森林跑团直播画面"/></div>;
  if(canvasOnly)return <main className="output-view">{renderPreview}<button className="output-audio" aria-label={voiceOwner?'关闭直播画面语音':'启用直播画面语音'} title={voiceLabel} disabled={!connected||(!voiceOwner&&voiceOccupied)} onClick={toggleVoice}>{voiceOwner?'语音 · 开':'语音 · 关'}</button>{!connected&&<div className="disconnect">正在连接本地游戏…</div>}</main>;
  return <div className="workspace">
    <header className="topbar"><div className="brand"><div className="brandmark">森</div><div><h1>晨光森林跑团</h1><p>本地直播原型 · v0.5</p></div></div><div className="top-actions"><span className={'connection '+(connected?'online':'')}><i/>{connected?'已连接':'连接中'}</span><a className="ghost-link" href="/game" target="_blank" rel="noreferrer">打开直播画面 ↗</a></div></header>
    <main className="studio">
      <section className="preview-column"><div className="preview-heading"><span>直播预览</span><small>9:16 · 1080 × 1920</small></div>{renderPreview}<p className="preview-foot">本地模拟环境，未连接抖音。原创冒险路线 · 五个区域 · 角色动画为预览素材。</p></section>
      <aside className="controls">
        <section className="card state-card"><div className="card-head"><h2>冒险跑团</h2><span className="pill">{state?phaseLabels[state.phase]:'等待数据'}</span></div>
          <div className="metrics"><div><span>参与成员</span><strong>{state?.players.length??0}<small> 人</small></strong></div><div><span>已完成区域</span><strong>{state?.lap??0}<small> / {state?.lapTarget??5}</small></strong></div><div><span>领跑员</span><strong className="leader">{state?.players.find(p=>p.userId===state.leaderId)?.nickname??'—'}</strong></div></div>
          <div className="row"><button disabled={busy||state?.phase==='running'||state?.phase==='finished'} className="primary" onClick={()=>work(()=>control('start'))}>开始 / 继续</button><button disabled={busy||state?.phase!=='running'} onClick={()=>work(()=>control('pause'))}>暂停</button><button disabled={busy} onClick={()=>work(()=>control('next'))}>下一轮</button></div>
          <p className="preview-foot">当前区域：{state?stageAt(courseDistance(state)).stage.name+' · '+stageAt(courseDistance(state)).stage.feature:'等待出发'}</p><label className="switch"><input type="checkbox" checked={autoNext} disabled={busy} onChange={e=>work(()=>control('autoNext',{enabled:e.target.checked}))}/> 完成后自动开启下一轮</label>
        </section>
        <section className="card"><div className="card-head"><h2>模拟互动</h2><span className="tag">MOCK</span></div>
          <div className="fields"><label>观众 ID<input value={uid} onChange={e=>setUid(e.target.value)} maxLength={100}/></label><label>昵称<input value={nickname} onChange={e=>setNickname(e.target.value)} maxLength={16}/></label></div>
          <div className="grid-buttons"><button className="primary" disabled={busy} onClick={()=>work(()=>mock('COMMENT','加入'))}>＋ 弹幕加入</button><button disabled={busy} onClick={()=>work(()=>mock('GIFT','mock_scarf'))}>礼物 · 薄荷围巾</button><button disabled={busy} onClick={()=>work(()=>mock('GIFT','mock_cheer'))}>礼物 · 团队欢呼</button><button disabled={busy} onClick={()=>work(()=>mock('COMMENT','挥手'))}>弹幕 · 挥手</button><button disabled={busy} onClick={()=>work(()=>mock('LIKE'))}>点赞</button><button disabled={busy} onClick={()=>work(()=>mock('FOLLOW'))}>关注</button><button disabled={busy||!state||state.players.length>90} onClick={()=>work(()=>batch(10))}>＋ 10 位测试成员</button></div>
          {error&&<p className="error" role="alert">{error}</p>}
        </section>
        <section className="card voice-card"><div className="card-head"><h2>本地语音互动</h2><span className="tag">{voiceOwner?'语音输出':'静音'}</span></div>
          <p className="voice-status" role="status">{voiceLabel}<span>{voiceOwner?voiceProvider:''}</span></p>
          <div className="row"><button className="primary" disabled={!connected||(!voiceOwner&&voiceOccupied)} onClick={toggleVoice}>{voiceOwner?'一键静音':'启用本页语音'}</button><button disabled={!voiceOwner} onClick={()=>voice.current?.preview()}>试听</button><button disabled={!voiceOwner} onClick={()=>voice.current?.clear()}>清空语音</button></div>
          <label className="voice-volume">语音音量 <input type="range" min="0" max="100" value={voiceVolume} onChange={e=>{const v=Number(e.target.value);setVoiceVolume(v);voice.current?.setVolume(v/100);}}/><strong>{voiceVolume}%</strong></label>
          <p className="voice-note">仅固定普通话播报，不朗读昵称和弹幕；同时只允许一个窗口播放。礼物感谢在画面确认后触发。{voiceOwner?'待播 '+voiceView.queued+' 条。':''}</p>
        </section>
        <section className="card"><div className="card-head"><h2>成员记录</h2><span className="subtle">{state?.assetPeriod??'本月'}有效 · 月末清零</span></div>
          <div className="table-scroll"><table><thead><tr><th>昵称</th><th>区域数</th><th>里程</th><th>装扮</th></tr></thead><tbody>{[...(state?.players??[])].map(p=><tr key={p.userId}><td>{p.userId===state?.leaderId&&<span className="star">★ </span>}{p.nickname}</td><td>{p.totalLaps}</td><td>{Math.floor(p.totalDistance)} m</td><td>{p.outfitId==='scarf_mint'?'薄荷围巾':'基础'}</td></tr>)}</tbody></table>{!state?.players.length&&<div className="empty">还没有成员，模拟一次加入试试。</div>}</div>
        </section>
        <section className="card"><div className="card-head"><h2>互动日志</h2><span className="subtle">可见反馈确认（模拟）</span></div><div className="event-list">{logs.map(l=><div className="event" key={l.eventId}><div><strong>{l.nickname}</strong><small>{l.effects.map(x=>({join_leaf:'入队',equip_scarf:'围巾换装',cheer_bloom:'欢呼',greet_wave:'挥手',like_heart:'点赞感谢',follow_welcome:'关注欢迎'})[x]??x).join(' · ')}</small></div><span className={l.confirmed?'confirmed':'pending'}>{l.confirmed?'画面已显示':'等待画面'}</span></div>)}{!logs.length&&<div className="empty">新的互动会显示在这里。</div>}</div></section>
      </aside>
    </main>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
