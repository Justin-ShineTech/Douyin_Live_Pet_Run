import type {RoomState} from '../../packages/game-engine/engine.ts';

// World units are logical pixels. Server distance is authoritative; the renderer
// never alters earned distance, rankings, gifts, or game control.
export const VIEW_WIDTH=1080;
export const STAGE_LENGTH=3600;
export const START_X=820;
export const LANE_Y=[1180,1300,1420,1540] as const;
export const ROUTE=[
  {name:'晨光林径',art:'adventure_grove',color:0xc5e0ac,amplitude:36},
  {name:'蘑菇溪谷',art:'adventure_creek',color:0xa6ddd3,amplitude:52},
  {name:'琥珀山野',art:'adventure_ridge',color:0xe5c78f,amplitude:76},
  {name:'萤光水晶洞',art:'adventure_cavern',color:0xb8c9ec,amplitude:64},
  {name:'云端花原',art:'adventure_cloud',color:0xd6d4a3,amplitude:48},
] as const;
export const TOTAL_LENGTH=ROUTE.length*STAGE_LENGTH;
export function clamp(x:number,min:number,max:number){return Math.max(min,Math.min(max,x));}
export function courseDistance(s:Pick<RoomState,'lap'|'lapProgress'|'lapDistance'|'lapTarget'>){
  return clamp((s.lap+s.lapProgress/s.lapDistance)/s.lapTarget,0,1)*TOTAL_LENGTH;
}
export function stageAt(distance:number){
  const i=Math.min(ROUTE.length-1,Math.floor(clamp(distance,0,TOTAL_LENGTH)/STAGE_LENGTH));
  return {index:i,stage:ROUTE[i],local:clamp(distance-i*STAGE_LENGTH,0,STAGE_LENGTH)};
}
export function terrainY(worldX:number){
  const {stage,local}=stageAt(worldX-START_X);
  const t=local/STAGE_LENGTH;
  // Every segment returns to the same height with zero slope at its boundary.
  return -stage.amplitude*Math.sin(Math.PI*t)**2*(.65+.35*Math.cos(4*Math.PI*t));
}
export function laneY(worldX:number,lane:number){return LANE_Y[lane]+terrainY(worldX);}
export const OBSTACLES=ROUTE.flatMap((_,i)=>[1100,2540].map((x,j)=>({
  x:START_X+i*STAGE_LENGTH+x,kind:(i+j)%2===0?'log':'stone' as 'log'|'stone'
})));
export function jumpHeight(worldX:number){
  const half=147;
  for(const obstacle of OBSTACLES){
    const d=Math.abs(worldX-obstacle.x);
    if(d<half)return 111*Math.sin(Math.PI*(d+half)/(2*half));
  }
  return 0;
}
export function followCamera(worldX:number,previous:number,delta:number){
  const target=clamp(worldX-785+Math.sin((worldX-START_X)/420)*62,0,TOTAL_LENGTH+140);
  return previous+(target-previous)*(1-Math.exp(-Math.max(0,delta)/220));
}
export function formationSlot(index:number,distance:number){
  const lane=Math.floor(index/4),column=index%4;
  const offset=-(column*182+lane*18)+Math.sin(distance/235+index*1.7)*10;
  return {lane,offset,scale:.72+lane*.065};
}
// Panning panorama is a distant layer; foreground objects and avatars are
// independently projected from authoritative world positions.
export function sceneryBlend(cameraX:number){
  const d=clamp(cameraX+785-START_X,0,TOTAL_LENGTH);
  const {index,local}=stageAt(d);
  const fade=460;
  if(index<ROUTE.length-1&&local>STAGE_LENGTH-fade){
    return {first:index,second:index+1,mix:(local-STAGE_LENGTH+fade)/fade,distance:d};
  }
  return {first:index,second:index,mix:0,distance:d};
}
