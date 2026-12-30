import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {GameEngine} from '../packages/game-engine/engine.ts';
import {mockEvent} from '../services/live-gateway/mock.ts';

test('首次加入、相同事件幂等和同人重复加入',()=>{
 const g=new GameEngine();
 try { const e=mockEvent('r','u','小橘子','JOIN');assert.deepEqual(g.apply(e).effects,['join_leaf']);
 assert.equal(g.apply(e).duplicate,true); assert.deepEqual(g.apply(mockEvent('r','u','小橘子','JOIN')).effects,['already_joined']);
 assert.equal(g.snapshot('r').players.length,1); } finally{g.close();}
});
test('礼物入队并换装、非业务ACK、未知礼物拒绝',()=>{
 const g=new GameEngine(); try{
 const e=mockEvent('r','u','橘子','GIFT','mock_scarf');const r=g.apply(e);
 assert.equal(r.state.players[0].outfitId,'scarf_mint');assert.deepEqual(r.effects,['join_leaf','equip_scarf']);assert.equal(r.rendererConfirmed,false);
 assert.deepEqual(g.apply(e).effects,[]);assert.throws(()=>g.apply(mockEvent('r','u','橘子','GIFT','unknown')));
 assert.equal(g.snapshot('r').players.length,1);
 }finally{g.close();}
});
test('房间隔离与测试事件边界',()=>{
 const g=new GameEngine();try{
 const e=mockEvent('a','u','昵称','JOIN');g.apply(e);g.apply({...e,roomId:'b'});
 assert.equal(g.snapshot('a').players.length,1);assert.equal(g.snapshot('b').players.length,1);
 assert.throws(()=>g.apply({...e,source:'official',test:false}));assert.throws(()=>g.apply({...e,roomId:'../bad'}));
 }finally{g.close();}
});
test('启动暂停、轮换领跑、5圈结算、下一轮保留成员',()=>{
 const g=new GameEngine();try{
 g.apply(mockEvent('r','a','A','JOIN'));g.apply(mockEvent('r','b','B','JOIN'));
 g.control('r','start');assert.equal(g.tick('r',10).leaderId,'b');g.control('r','pause');
 assert.equal(g.tick('r',10).lap,1);g.control('r','start');
 const finish=g.tick('r',40);assert.equal(finish.phase,'finished');assert.equal(finish.lap,5);
 assert.equal(finish.players[0].totalLaps,5);assert.equal(finish.players[0].totalDistance,500);
 const next=g.control('r','next');assert.equal(next.round,2);assert.equal(next.lap,0);assert.equal(next.players[0].totalLaps,5);
 }finally{g.close();}
});
test('满员时免费加入有回应，两种礼物继续展示且不改变竞速状态',()=>{
 const g=new GameEngine();try{
 for(let i=0;i<100;i++)g.apply(mockEvent('r','u'+i,'伙伴'+i,'JOIN'));
 const before=g.snapshot('r');
 assert.deepEqual(g.apply(mockEvent('r','overflow','额外','JOIN')).effects,['room_full']);
 assert.deepEqual(g.apply(mockEvent('r','overflow','额外','COMMENT','兔子')).effects,['room_full']);
 assert.deepEqual(g.apply(mockEvent('r','overflow','额外','COMMENT','挥手')).effects,['guest_wave']);
 const scarf=mockEvent('r','overflow','额外','GIFT','mock_scarf');
 assert.deepEqual(g.apply(scarf).effects,['guest_scarf']);
 assert.deepEqual(g.apply(scarf).effects,[]);
 assert.deepEqual(g.apply(mockEvent('r','overflow','额外','GIFT','mock_cheer')).effects,['guest_cheer']);
 const after=g.snapshot('r');
 assert.deepEqual(after.players,before.players);
 assert.equal(after.leaderId,before.leaderId);assert.equal(after.speed,before.speed);
 assert.equal(after.lapProgress,before.lapProgress);
 g.control('r','start');assert.equal(g.tick('r',50).phase,'finished');
 }finally{g.close();}
});
test('SQLite 重启保存; 已应用礼物不重复创建',()=>{
 const dir=mkdtempSync(join(tmpdir(),'pet-run-'));const path=join(dir,'test.sqlite');let g=new GameEngine(path);
 try {const event=mockEvent('r','u','狐狸','GIFT','mock_scarf');const gift=g.apply(event);
 assert.ok(gift.delivery);
 assert.equal(g.renderer.accept('r',gift.delivery,{type:'renderer_received',eventId:event.eventId,revision:gift.state.revision,session:1,test:true}),true);
 g.apply(mockEvent('r','u','狐狸','COMMENT','兔子'));g.setAutoNext('r',false);g.close();g=new GameEngine(path);
 const recovered=g.renderer.pending('r',1)[0];
 assert.equal(recovered.eventId,event.eventId);
 assert.equal(g.renderer.counts('r',1).received,1);
 assert.equal(g.snapshot('r').players[0].outfitId,'scarf_mint');
 assert.equal(g.snapshot('r').players[0].skinId,'rabbit');
 assert.equal(g.autoNext('r'),false);assert.equal(g.autoNext('other'),true);assert.equal(g.apply(event).duplicate,true);}
 finally{g.close();rmSync(dir,{recursive:true,force:true});}
});
test('免费角色选择可入队，同一成员切换后保留装扮和跑团状态',()=>{
 const g=new GameEngine();try{
  const first=g.apply(mockEvent('r','u','伙伴','COMMENT','云朵'));
  assert.deepEqual(first.effects,['join_leaf','choose_pet']);
  assert.equal(first.state.players[0].skinId,'cloud');
  g.apply(mockEvent('r','u','伙伴','GIFT','mock_scarf'));
  g.control('r','start');
  const before=g.tick('r',12);
  const changed=g.apply(mockEvent('r','u','伙伴','COMMENT','兔子'));
  assert.deepEqual(changed.effects,['choose_pet']);
  assert.deepEqual(changed.state.players,[{...before.players[0],skinId:'rabbit'}]);
  assert.equal(changed.state.speed,before.speed);
  assert.equal(changed.state.leaderId,before.leaderId);
  assert.equal(changed.state.lapProgress,before.lapProgress);
  assert.deepEqual(g.apply(mockEvent('r','u','伙伴','COMMENT','兔子')).effects,['choose_pet']);
 }finally{g.close();}
});

test('围巾跨游戏轮次，主播结束模拟场次时清空装扮和待展示效果',()=>{
 let now=Date.now();
 const g=new GameEngine(':memory:',()=>now);
 try{
  const paid={...mockEvent('r','u','伙伴','GIFT','mock_scarf'),occurredAt:now};
  g.apply(paid);g.control('r','start');g.tick('r',10);
  const next=g.control('r','next');
  assert.equal(next.players[0].outfitId,'scarf_mint');
  assert.equal(g.renderer.pending('r',next.liveSession,now)[0].eventId,paid.eventId);
  now++;
  const session=g.control('r','newSession');
  assert.equal(session.liveSession,next.liveSession+1);
  assert.equal(session.players[0].outfitId,null);
  assert.equal(session.players[0].totalLaps,1);
  assert.equal(session.phase,'lobby');
  assert.deepEqual(g.renderer.pending('r',next.liveSession,now),[]);
  assert.equal(g.apply(paid).duplicate,true);
  assert.throws(()=>g.apply({...paid,eventId:'stale'}),/过期/);
 }finally{g.close();}
});
test('昵称基础清洗与免费弹幕指令',()=>{
 const g=new GameEngine();try{
 g.apply(mockEvent('r','a','https://www.example.invalid','COMMENT','加入'));
 assert.equal(g.snapshot('r').players[0].nickname,'新朋友');
 assert.deepEqual(g.apply(mockEvent('r','a','正常','COMMENT','挥手')).effects,['greet_wave']);
 }finally{g.close();}
});

test('点赞与关注产生独立可见反馈，不自动加入、不改变竞技状态且幂等',()=>{
 const g=new GameEngine();try{
  const like=mockEvent('r','guest','路过伙伴','LIKE'), follow=mockEvent('r','guest','路过伙伴','FOLLOW');
  assert.deepEqual(g.apply(like).effects,['like_heart']);
  assert.deepEqual(g.apply(follow).effects,['follow_welcome']);
  assert.deepEqual(g.apply(like).effects,[]);
  assert.equal(g.snapshot('r').players.length,0);
  g.apply(mockEvent('r','guest','路过伙伴','COMMENT','加入'));
  const before=g.snapshot('r');
  g.apply(mockEvent('r','guest','路过伙伴','LIKE'));
  g.apply(mockEvent('r','guest','路过伙伴','FOLLOW'));
  const after=g.snapshot('r');
  assert.deepEqual(after.players,before.players);
  assert.equal(after.speed,before.speed);
  assert.equal(after.lapProgress,before.lapProgress);
 }finally{g.close();}
});

test('China-time monthly asset reset, persistent migration and stale event rejection',()=>{
 const monthEnd=Date.parse('2026-12-31T15:59:59Z');let now=monthEnd;
 const g=new GameEngine(':memory:',()=>now);
 try{
  const old={...mockEvent('r','u','小狐狸','GIFT','mock_scarf'),occurredAt:now};
  g.apply(old);g.control('r','start');g.tick('r',10);
  const before=g.snapshot('r');assert.equal(before.assetPeriod,'2026-12');
  assert.equal(before.players[0].outfitId,'scarf_mint');assert.equal(before.players[0].totalLaps,1);
  now+=1000;
  const reset=g.snapshot('r');assert.equal(reset.assetPeriod,'2027-01');
  assert.equal(reset.players.length,0);assert.equal(reset.phase,'lobby');assert.equal(reset.round,before.round+1);
  assert.ok(reset.revision>before.revision);
  assert.throws(()=>g.apply(old),/跨月/);
  const newEvent={...mockEvent('r','u','小狐狸','JOIN'),occurredAt:now};
  assert.equal(g.apply(newEvent).state.players[0].totalLaps,0);
  assert.equal(g.snapshot('r').players[0].outfitId,null);
 }finally{g.close();}
});
