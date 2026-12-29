import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Player} from '../packages/game-engine/engine.ts';
import {cameraTarget,courseDistance,stageAt,terrainY,laneY,jumpHeight,motionAt,followCamera,formationSlot,layoutPlayers,sceneryBlend,START_X,STAGE_LENGTH,TOTAL_LENGTH,ROUTE,OBSTACLES} from '../apps/game-client/adventure.ts';

test('5 continuous stages map server progress into 18000 world pixels',()=>{
  const state={lap:0,lapProgress:0,lapDistance:100,lapTarget:5};
  assert.equal(courseDistance(state),0);
  assert.equal(courseDistance({...state,lapProgress:50}),1800);
  assert.equal(courseDistance({...state,lap:1}),3600);
  assert.equal(courseDistance({...state,lap:5}),TOTAL_LENGTH);
  assert.equal(stageAt(TOTAL_LENGTH).index,4);
  assert.equal(new Set(ROUTE.map(r=>r.art)).size,5);
});
test('terrain and stage transitions are continuous',()=>{
  for(let i=1;i<5;i++){
    const x=START_X+i*STAGE_LENGTH;
    assert.ok(Math.abs(terrainY(x-1)-terrainY(x+1))<.01);
    assert.ok(Math.abs(terrainY(x))<.01);
    assert.equal(stageAt(i*STAGE_LENGTH).index,i);
  }
  assert.ok(terrainY(START_X+1800)<-20);
  assert.ok(laneY(2000,3)>laneY(2000,0));
});
test('automatic jumps are spatial and return to the trail',()=>{
  for(const o of OBSTACLES){
    assert.equal(jumpHeight(o.x-o.half),0);
    assert.equal(jumpHeight(o.x),o.height);
    assert.equal(jumpHeight(o.x+o.half),0);
    assert.ok(jumpHeight(o.x+o.half/2)>o.height*.6);
  }
});
test('camera follows real progress without teleporting; every formation slot has a lane',()=>{
  const initial=followCamera(START_X,0,16);
  const next=followCamera(START_X+1200,initial,16);
  assert.ok(next>initial&&next<300);
  let camera=0;
  for(let i=0;i<60;i++)camera=followCamera(START_X+1200,camera,16);
  assert.ok(camera>1000&&camera<1350);
  const slots=Array.from({length:16},(_,i)=>formationSlot(i,0));
  assert.equal(new Set(slots.map(s=>s.lane)).size,4);
  assert.ok(slots[0].offset>slots[3].offset);
});
test('panorama changes over an overlap instead of snapping at a boundary',()=>{
  const firstBoundary=cameraTarget(START_X)+STAGE_LENGTH;
  const before=sceneryBlend(firstBoundary-200);
  assert.equal(before.first,0);assert.equal(before.second,1);assert.ok(before.mix>0&&before.mix<1);
  const after=sceneryBlend(firstBoundary);
  assert.equal(after.first,1);assert.equal(after.mix,0);
});

test('five biomes feature distinct spatial motion profiles',()=>{assert.ok(new Set(OBSTACLES.map(o=>o.kind)).size>=8);assert.ok(new Set(OBSTACLES.map(o=>o.half)).size>3);assert.ok(new Set(OBSTACLES.map(o=>o.height)).size>5);});

test('the bridge raises the shared running surface without making the runner airborne',()=>{
  const bridge=OBSTACLES.find(o=>o.kind==='bridge')!;
  assert.deepEqual(motionAt(bridge.x),{kind:'bridge',height:bridge.height,progress:.5,airborne:false});
});

test('a full roster reserves visible positions for the leader and recent interaction',()=>{
  const players=Array.from({length:100},(_,i)=>({userId:String(i),status:i===1?'idle':'active'} as Player));
  const visible=layoutPlayers(players,'70','99');
  assert.equal(visible.length,16);
  assert.deepEqual(visible.slice(0,4).map(p=>p.userId),['70','99','3','4']);
  assert.deepEqual(visible.slice(2),layoutPlayers(players,'70',null).slice(2));
  assert.deepEqual(layoutPlayers(players,'70','3'),layoutPlayers(players,'70',null));
  assert.equal(new Set(layoutPlayers(players,'99','99').map(p=>p.userId)).size,16);
  assert.ok(layoutPlayers(players,'70','1').every(p=>p.userId!=='1'));
});

test('sparse and full formations keep nickname rows inside the design area',()=>{
  assert.ok(formationSlot(0,0,1).scale>formationSlot(0,0,16).scale);
  for(const count of [1,4,5,8,9,12,13,16]){
    for(let d=0;d<=TOTAL_LENGTH;d+=95){
      const world=START_X+d,camera=cameraTarget(world);
      for(let i=0;i<count;i++){
        const slot=formationSlot(i,d,count),x=world+slot.offset-camera;
        const foot=laneY(world+slot.offset,slot.lane);
        assert.ok(x-76>=54&&x+76<=864);
        assert.ok(foot+43<=1510);
        if(i%4>0){
          const previous=formationSlot(i-1,d,count);
          assert.ok(previous.offset-slot.offset>=152);
        }
      }
    }
  }
});
