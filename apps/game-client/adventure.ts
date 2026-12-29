import type {Player, RoomState} from '../../packages/game-engine/engine.ts';

// World units are logical pixels. Server distance is authoritative; the renderer
// never alters earned distance, rankings, gifts, or game control.
export const VIEW_WIDTH=1080;
export const STAGE_LENGTH=3600;
export const START_X=820;
export const LANE_Y=[925,1105,1285,1465] as const;
export const MAX_VISIBLE=16;
const CAMERA_LEAD=690;
export const ROUTE=[
  {name:'晨光林径',art:'adventure_grove',color:0xc5e0ac,amplitude:36,feature:'林间圆木与小石'},
  {name:'蘑菇溪谷',art:'adventure_creek',color:0xa6ddd3,amplitude:52,feature:'木桥·溪流踏石'},
  {name:'琥珀山野',art:'adventure_ridge',color:0xe5c78f,amplitude:76,feature:'山脊岩阶'},
  {name:'萤光水晶洞',art:'adventure_cavern',color:0xb8c9ec,amplitude:64,feature:'晶簇·洞穴石径'},
  {name:'云端花原',art:'adventure_cloud',color:0xd6d4a3,amplitude:48,feature:'浮云台·花原弹跳'},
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
export const FEATURES={
  log:{half:147,height:111},stone:{half:147,height:111},
  bridge:{half:230,height:24},stepping:{half:190,height:96},
  ridge:{half:190,height:145},crystal:{half:180,height:126},
  cloud:{half:220,height:156},spring:{half:188,height:138}
} as const;
export type FeatureKind=keyof typeof FEATURES;
const FEATURES_BY_STAGE:readonly (readonly FeatureKind[])[]=[
  ['log','stone'],['bridge','stepping'],['ridge','log'],['crystal','stone'],['cloud','spring']
];
export const OBSTACLES=FEATURES_BY_STAGE.flatMap((kinds,i)=>kinds.map((kind,j)=>({
  x:START_X+i*STAGE_LENGTH+[1100,2540][j],kind,...FEATURES[kind]
})));
export function motionAt(worldX:number){
  for(const o of OBSTACLES){
    const d=worldX-o.x;
    if(Math.abs(d)<o.half){
      const t=(d+o.half)/(2*o.half);
      return {kind:o.kind,height:featureHeight(o,worldX),progress:t,airborne:o.kind!=='bridge'};
    }
  }
  return {kind:null,height:0,progress:0,airborne:false};
}
export function featureHeight(feature:typeof OBSTACLES[number],worldX:number){
  const t=(worldX-feature.x+feature.half)/(2*feature.half);
  return t>0&&t<1?feature.height*Math.sin(Math.PI*t):0;
}
export function jumpHeight(worldX:number){return motionAt(worldX).height;}
export function cameraTarget(worldX:number){
  return clamp(worldX-CAMERA_LEAD+Math.sin((worldX-START_X)/420)*24,0,TOTAL_LENGTH);
}
export function followCamera(worldX:number,previous:number,delta:number){
  const target=cameraTarget(worldX);
  return previous+(target-previous)*(1-Math.exp(-Math.max(0,delta)/180));
}
export function layoutPlayers(players:Player[],leaderId:string|null,focusId:string|null){
  const active=players.filter(p=>p.status==='active');
  const visible=active.slice(0,MAX_VISIBLE);
  const leader=active.find(p=>p.userId===leaderId);
  if(leader){
    const slot=visible.indexOf(leader);
    if(slot>0)visible[slot]=visible[0];
    visible[0]=leader;
  }
  const focus=active.find(p=>p.userId===focusId);
  if(focus&&!visible.includes(focus))visible[1]=focus;
  return visible;
}
export function formationSlot(index:number,distance:number,count=MAX_VISIBLE){
  const columns=Math.min(count,4),row=Math.floor(index/columns),column=index%columns;
  const lane=(count<=4?2:count<=12?1:0)+row;
  const offset=-(column*166+lane%2*28+(4-columns)*45)+Math.sin(distance/235+index*1.7)*7;
  const scale=count===1?1.48:count<=4?1.13:.88+lane*.055;
  return {lane,offset,scale};
}
// Panning panorama is a distant layer; foreground objects and avatars are
// independently projected from authoritative world positions.
export function sceneryBlend(cameraX:number){
  const d=clamp(cameraX+CAMERA_LEAD-START_X,0,TOTAL_LENGTH);
  const {index,local}=stageAt(d);
  const fade=460;
  if(index<ROUTE.length-1&&local>STAGE_LENGTH-fade){
    return {first:index,second:index+1,mix:(local-STAGE_LENGTH+fade)/fade,distance:d};
  }
  return {first:index,second:index,mix:0,distance:d};
}
