import Phaser from 'phaser';
import type {RoomState} from '../../packages/game-engine/engine.ts';
import type {EffectMessage, ClientMessage} from '../../packages/protocol/realtime.ts';
import {PETS,type PetSkin} from '../../packages/protocol/events.ts';
import {ROUTE,START_X,STAGE_LENGTH,TOTAL_LENGTH,MAX_VISIBLE,courseDistance,stageAt,laneY,motionAt,cameraTarget,followCamera,formationSlot,layoutPlayers,sceneryBlend,clamp} from './adventure.ts';
import {createTrailGrain,drawMiddle,drawTrail} from './world-art.ts';

const W=1080;
const HUD_X=474,PANORAMA_WIDTH=3120,PANORAMA_HEIGHT=1620;
const FONT='system-ui, Microsoft YaHei, sans-serif';
const shortName=(s:string)=>Array.from(s).length>8?Array.from(s).slice(0,8).join('')+'…':s;
const nicknameSegments=new Intl.Segmenter('zh',{granularity:'grapheme'});
const POSE={run:0,idle:4,jump:8,land:12,cheer:16};
const textureKey=(skin:PetSkin,scarf:boolean)=>skin+'_'+(scarf?'scarf':'plain');
export type RunCue='jump'|'land'|'cheer';
type Avatar={sprite:Phaser.GameObjects.Sprite;shadow:Phaser.GameObjects.Ellipse;label:Phaser.GameObjects.Text;plate:Phaser.GameObjects.Rectangle;worldX:number;lane:number;slot:number;scale:number;stride:number;nickname:string;labelWidth:number;airborne:boolean;landing:number;celebrateAt:number};
type Ring={shape:Phaser.GameObjects.Ellipse;actor:Avatar};
export class RunScene extends Phaser.Scene {
  private state:RoomState|null=null; private actors=new Map<string,Avatar>();
  private focus:string|null=null; private focusUntil=0;private ready=false;
  private lastMs=0;private backgrounds:Phaser.GameObjects.Image[]=[];private terrain!:Phaser.GameObjects.Graphics;private middle!:Phaser.GameObjects.Graphics;
  private grain:Phaser.GameObjects.TileSprite|null=null;
  private toast!:Phaser.GameObjects.Text;private toastPlate!:Phaser.GameObjects.Rectangle;
  private progress!:Phaser.GameObjects.Rectangle;private routeLabel!:Phaser.GameObjects.Text;
  private count!:Phaser.GameObjects.Text;private lap!:Phaser.GameObjects.Text;
  private status!:Phaser.GameObjects.Text;private hint!:Phaser.GameObjects.Text;
  private settlement!:Phaser.GameObjects.Container;private settlementSummary!:Phaser.GameObjects.Text;
  private toastUntil=0;private lastRound=0;private lastLap=0;private sendAck:(m:ClientMessage)=>void;
  private pending:EffectMessage[]=[];private rings:Ring[]=[];
  private badge:Phaser.GameObjects.Sprite|Phaser.GameObjects.Text|null=null;
  private pathDistance=0;private targetDistance=0;private cameraX=0;private lastStage=-1;private drawnCameraX=NaN;
  constructor(sendAck:(m:ClientMessage)=>void,private readonly playCue:(cue:RunCue)=>void){super('run');this.sendAck=sendAck;}
  preload(){
    for(const art of new Set(ROUTE.map(s=>s.art)))this.load.image(art,'/maps/'+art+'.webp');
    for(const skin of Object.keys(PETS) as PetSkin[]){
      for(const scarf of [false,true]){
        const key=textureKey(skin,scarf);
        this.load.spritesheet(key,'/characters/'+key+'_poses.png',{frameWidth:256,frameHeight:256});
      }
    }
  }
  create(){
    this.backgrounds=[0,1].map(i=>this.add.image(W/2,PANORAMA_HEIGHT/2,ROUTE[0].art).setOrigin(.5).setDisplaySize(PANORAMA_WIDTH,PANORAMA_HEIGHT).setDepth(-100+i));
    this.middle=this.add.graphics().setDepth(-20);
    this.terrain=this.add.graphics().setDepth(-10);
    this.grain=createTrailGrain(this);
    this.add.rectangle(HUD_X,244,780,212,0xfff4e2,.96).setStrokeStyle(2,0xffffff,.72).setDepth(3000);
    this.add.text(HUD_X,184,'晨光森林跑团',{fontFamily:FONT,fontSize:'45px',fontStyle:'bold',color:'#254a3b'}).setOrigin(.5).setDepth(3001);
    this.count=this.add.text(112,245,'0 位伙伴',{fontFamily:FONT,fontSize:'34px',color:'#47645b'}).setOrigin(0,.5).setDepth(3001);
    this.lap=this.add.text(836,245,'0 / 5 区域',{fontFamily:FONT,fontSize:'34px',color:'#47645b',fontStyle:'bold'}).setOrigin(1,.5).setDepth(3001);
    this.add.rectangle(HUD_X,287,724,12,0xd3dfce).setDepth(3001);
    this.progress=this.add.rectangle(112,287,0,12,0x377d6a).setOrigin(0,.5).setDepth(3002);
    for(let i=1;i<5;i++)this.add.rectangle(112+i*724/5,287,3,12,0xfff4e2).setDepth(3003);
    this.hint=this.add.text(HUD_X,325,'弹幕「加入」· 一起探险',{fontFamily:FONT,fontSize:'30px',color:'#254a3b'}).setOrigin(.5).setDepth(3003);
    this.routeLabel=this.add.text(HUD_X,395,'晨光林径',{fontFamily:FONT,fontSize:'37px',fontStyle:'bold',color:'#fffdf0',backgroundColor:'#2e5949',padding:{x:25,y:10}}).setOrigin(.5).setDepth(3003);
    this.status=this.add.text(HUD_X,461,'等待伙伴加入',{fontFamily:FONT,fontSize:'30px',color:'#284832',backgroundColor:'#fff4e2',padding:{x:16,y:7}}).setOrigin(.5).setDepth(3003);
    this.toastPlate=this.add.rectangle(HUD_X,535,760,72,0x294d3c,.94).setDepth(3004).setVisible(false);
    this.toast=this.add.text(HUD_X,535,'',{fontFamily:FONT,fontSize:'33px',color:'#fff6df',wordWrap:{width:720},align:'center'}).setOrigin(.5).setDepth(3005).setVisible(false);
    const settlementPlate=this.add.rectangle(0,0,760,148,0xfff4e2,.97).setStrokeStyle(3,0xffdf9b);
    const settlementTitle=this.add.text(0,-27,'全队冒险完成！',{fontFamily:FONT,fontSize:'46px',fontStyle:'bold',color:'#254a3b'}).setOrigin(.5);
    this.settlementSummary=this.add.text(0,33,'',{fontFamily:FONT,fontSize:'34px',color:'#47645b'}).setOrigin(.5);
    this.settlement=this.add.container(HUD_X,651,[settlementPlate,settlementTitle,this.settlementSummary]).setDepth(3003).setVisible(false);
    this.add.text(32,22,'本地模拟 · MOCK',{fontFamily:FONT,fontSize:'23px',color:'#f6f9ef',backgroundColor:'#2e5949',padding:{x:12,y:7}}).setDepth(4000);
    this.add.text(HUD_X,103,'围巾仅限本场 · 成员记录本月有效',{fontFamily:FONT,fontSize:'26px',color:'#fff6df',backgroundColor:'#294d3c',padding:{x:14,y:8}}).setOrigin(.5).setDepth(3004);
    this.ready=true;if(this.state)this.sync(this.state);else this.drawWorld();
  }
  setState(s:RoomState){this.state=s;if(this.ready)this.sync(s);}
  effect(m:EffectMessage){
    if(!this.pending.some(event=>event.eventId===m.eventId))this.pending.push(m);
    this.receipt(m,'renderer_received');
  }
  clearEffects(){this.pending=[];}
  private receipt(m:EffectMessage,type:'renderer_received'|'renderer_ack'){
    this.sendAck({type,eventId:m.eventId,revision:m.revision,session:m.session,test:true});
  }
  private sync(s:RoomState){
    const restart=this.lastRound!==s.round;
    this.targetDistance=courseDistance(s);
    if(restart){
      this.pathDistance=this.targetDistance;
      this.cameraX=cameraTarget(START_X+this.pathDistance);
      this.focus=null;this.focusUntil=0;
      const count=this.actors.size;
      for(const a of this.actors.values()){
        a.worldX=START_X+this.pathDistance+formationSlot(a.slot,this.pathDistance,count).offset;
        a.airborne=false;a.landing=0;a.celebrateAt=-Infinity;
      }
      this.pending=this.pending.filter(m=>m.session===s.liveSession);
      this.badge?.destroy();this.badge=null;
      this.lastStage=-1;
      if(this.lastRound)this.notice('新一轮冒险出发！');
    }else if(s.lap!==this.lastLap&&s.lap>0&&s.phase!=='finished'){
      this.notice('抵达 '+stageAt(this.targetDistance).stage.name+'！');
    }
    this.lastLap=s.lap;this.lastRound=s.round;
    const activeCount=s.players.filter(p=>p.status==='active').length;
    this.count.setText(activeCount+' 位伙伴');
    this.lap.setText(s.lap+' / '+s.lapTarget+' 区域');
    this.progress.width=724*this.targetDistance/TOTAL_LENGTH;
    this.status.setText(({lobby:activeCount===0?'等待伙伴加入':'等待主播带队出发',running:'向着下一站前进！',paused:'休息一下',finished:'探险完成 · 等待下一轮'})[s.phase]);
    this.settlementSummary.setText(s.lap+' / '+s.lapTarget+' 区域 · '+activeCount+' 位伙伴');
    this.settlement.setVisible(s.phase==='finished');
    this.place(s);
  }
  private place(s:RoomState){
    const visible=layoutPlayers(s.players,s.leaderId,this.focus);
    const ids=new Set(visible.map(p=>p.userId));
    for(const [id,a] of this.actors)if(!ids.has(id)){a.sprite.destroy();a.shadow.destroy();a.label.destroy();a.plate.destroy();this.actors.delete(id);}
    const activeCount=s.players.filter(p=>p.status==='active').length;
    this.hint.setText(activeCount>MAX_VISIBLE?'当前展示 '+visible.length+' 位 · 弹幕「加入」':'弹幕「加入」· 一起探险');
    visible.forEach((p,i)=>{
      const slot=formationSlot(i,this.pathDistance,visible.length),wx=START_X+this.pathDistance+slot.offset;
      const requested=textureKey(p.skinId,p.outfitId==='scarf_mint');
      const tex=this.textures.exists(requested)?requested:textureKey('fox',false);
      let a=this.actors.get(p.userId);
      if(!a){
        const spawn=wx,y=laneY(spawn,slot.lane);
        const shadow=this.add.ellipse(spawn-this.cameraX,y,60,17,0x70533b,.26);
        const sprite=this.add.sprite(spawn-this.cameraX,y,tex,POSE.idle).setOrigin(.5,.875);
        const plate=this.add.rectangle(spawn-this.cameraX,y+22,154,38,0x253c34,.94);
        const label=this.add.text(spawn-this.cameraX,y+22,'',{fontFamily:FONT,fontSize:'30px',color:'#fff6e3',align:'center'}).setOrigin(.5);
        a={sprite,shadow,plate,label,worldX:spawn,lane:slot.lane,slot:i,scale:slot.scale,stride:i*11,nickname:'',labelWidth:0,airborne:false,landing:0,celebrateAt:-Infinity};this.actors.set(p.userId,a);
      }
      a.slot=i;a.scale=slot.scale;
      if(a.sprite.texture.key!==tex)a.sprite.setTexture(tex,a.sprite.frame.name);
      const labelWidth=visible.length===1?245:140;
      if(a.nickname!==p.nickname||a.labelWidth!==labelWidth){
        a.nickname=p.nickname;
        a.labelWidth=labelWidth;
        const parts=Array.from(nicknameSegments.segment(p.nickname),part=>part.segment);
        a.label.setText(p.nickname);
        while(a.label.width>labelWidth&&parts.length>0){
          parts.pop();
          a.label.setText(parts.join('')+'…');
        }
        a.plate.setSize(Math.max(76,a.label.width+12),38);
      }
      const highlighted=p.userId===this.focus||p.userId===s.leaderId;
      a.plate.setFillStyle(p.userId===this.focus?0xc4ead3:p.userId===s.leaderId?0xffdc9a:0x253c34,.96);
      a.label.setColor(highlighted?'#283a32':'#fff6e3');
    });
  }
  private notice(text:string){this.toast.setText(text).setVisible(true);this.toastPlate.setVisible(true);this.toastUntil=this.lastMs+1700;}
  private renderEffect(m:EffectMessage){
    if(!this.state||m.revision>this.state.revision)return false;
    if(m.session!==this.state.liveSession){this.pending.shift();return true;}
    if(document.visibilityState!=='visible')return false;
    const player=this.state.players.find(p=>p.userId===m.userId&&p.status==='active');
    const effect=m.effects.at(-1);
    const scarf=effect==='equip_scarf'||effect==='guest_scarf';
    const cheer=effect==='cheer_bloom'||effect==='guest_cheer';
    const pet=effect==='choose_pet';
    const appearance=scarf?textureKey(player?.skinId??m.skinId??'fox',true)
      :pet&&m.skinId?textureKey(m.skinId,Boolean(player?.outfitId)):null;
    if(appearance&&!this.textures.exists(appearance))return false;
    if(player){
      this.focus=m.userId;this.focusUntil=this.lastMs+1800;this.place(this.state);
    }
    const verb={
      equip_scarf:'换上了薄荷围巾！',guest_scarf:'点亮了薄荷围巾展示！',
      cheer_bloom:'点亮了团队欢呼！',guest_cheer:'在队外点亮团队欢呼！',
      join_leaf:'加入了探险队！',already_joined:'已经在探险队里',
      room_full:'队伍已满 · 仍可挥手和点赞',greet_wave:'向大家挥了挥手！',guest_wave:'在场边向大家挥手！',
      like_heart:'送来爱心点赞！',follow_welcome:'欢迎关注跑团！',
    }[effect??'']??(pet&&m.skinId?'选择了'+PETS[m.skinId]+'！':'');
    if(!verb)return false;
    const message=shortName(m.nickname)+(m.effects.includes('join_leaf')&&effect!=='join_leaf'?' 入队 · ':' ')+verb;
    this.notice(message);
    this.badge?.destroy();
    const a=this.actors.get(m.userId);
    const symbol=effect==='like_heart'?'♥':cheer?'✦ ✦ ✦':effect==='guest_wave'||effect==='greet_wave'?'👋':'✦';
    const badge=this.badge=appearance
      ?this.add.sprite(HUD_X,688,appearance,POSE.idle).setScale(.86).setDepth(3005)
      :this.add.text(HUD_X,614,symbol,{fontFamily:FONT,fontSize:cheer?'84px':'63px',color:effect==='like_heart'?'#ff8d9e':'#ffde83',stroke:'#365642',strokeThickness:5}).setOrigin(.5).setDepth(3005);
    if(a){
      if(cheer||effect==='greet_wave')a.celebrateAt=this.lastMs;
      const ring=this.add.ellipse(a.sprite.x,a.sprite.y-12,100,44,0xffdf83,.25).setStrokeStyle(5,0xfff6b0,.9).setDepth(2500);
      const item={shape:ring,actor:a};this.rings.push(item);
      this.tweens.add({targets:ring,scaleX:2,scaleY:2,alpha:0,duration:850,onComplete:()=>{this.rings=this.rings.filter(r=>r!==item);ring.destroy();}});
    }
    this.game.events.once(Phaser.Core.Events.POST_RENDER,()=>{
      if(document.visibilityState==='visible'&&this.pending[0]===m&&badge.active&&badge.visible
        &&(!appearance||(badge instanceof Phaser.GameObjects.Sprite&&badge.texture.key===appearance))
        &&this.toast.visible&&this.toast.text===message&&this.state?.liveSession===m.session){
        this.receipt(m,'renderer_ack');
        this.pending.shift();
        if(cheer)this.playCue('cheer');
      }
    });
    return true;
  }
  private drawWorld(){
    const d=this.pathDistance,scene=stageAt(d);
    if(scene.index!==this.lastStage){
      this.routeLabel?.setText((scene.index+1)+' / '+ROUTE.length+'  ·  '+scene.stage.name);
      this.lastStage=scene.index;
    }
    if(Math.abs(this.drawnCameraX-this.cameraX)<.15)return;
    this.drawnCameraX=this.cameraX;
    const blend=sceneryBlend(this.cameraX);
    [blend.first,blend.second].forEach((i,n)=>{
      const bg=this.backgrounds[n];if(!bg)return;
      const p=clamp((blend.distance-i*STAGE_LENGTH)/STAGE_LENGTH,0,1);
      if(bg.texture.key!==ROUTE[i].art)bg.setTexture(ROUTE[i].art);
      // Pan a wide distant panorama at lower speed than the actual world.
      bg.setDisplaySize(PANORAMA_WIDTH,PANORAMA_HEIGHT).setPosition(PANORAMA_WIDTH/2-p*(PANORAMA_WIDTH-W),PANORAMA_HEIGHT/2).setAlpha(n===0?1:blend.mix);
      bg.clearTint();
    });
    drawMiddle(this.middle,this.cameraX);
    drawTrail(this.terrain,this.cameraX);
    if(this.grain)this.grain.tilePositionX=this.cameraX;
  }

  update(time:number,delta:number){
    this.lastMs=time;if(!this.state||!this.ready)return;
    const dt=Math.min(delta,120),running=this.state.phase==='running';
    if(this.focus&&time>this.focusUntil){this.focus=null;this.place(this.state);}
    if(time>this.toastUntil){this.toast.setVisible(false);this.toastPlate.setVisible(false);this.badge?.destroy();this.badge=null;}
    this.pathDistance+=(this.targetDistance-this.pathDistance)*(1-Math.exp(-dt/90));
    if(Math.abs(this.targetDistance-this.pathDistance)<.05)this.pathDistance=this.targetDistance;
    this.cameraX=followCamera(START_X+this.pathDistance,this.cameraX,dt);
    this.drawWorld();
    const moving=running&&this.state.players.length>0;
    for(const a of this.actors.values()){
      const slot=formationSlot(a.slot,this.pathDistance,this.actors.size),target=START_X+this.pathDistance+slot.offset;
      const blend=1-Math.exp(-dt/145);
      const previousX=a.worldX;
      a.worldX+=(target-a.worldX)*blend;a.lane+=(slot.lane-a.lane)*blend;
      const baseLane=clamp(Math.floor(a.lane),0,3),nextLane=Math.min(3,baseLane+1);
      const ground=laneY(a.worldX,baseLane)+(laneY(a.worldX,nextLane)-laneY(a.worldX,baseLane))*(a.lane-baseLane);
      const motion=motionAt(a.worldX),jump=motion.height;
      const x=a.worldX-this.cameraX,y=ground-jump;
      // Gait is driven by actual world displacement, not wall-clock in-place stepping.
      if(moving)a.stride+=Math.max(0,a.worldX-previousX);
      const airborne=motion.airborne&&jump>16;
      if(airborne!==a.airborne){
        if(moving&&a.slot===0&&document.visibilityState==='visible')this.playCue(airborne?'jump':'land');
        a.landing=airborne?0:320;
        a.airborne=airborne;
      }
      if(moving)a.landing=Math.max(0,a.landing-dt);
      const cheerFrame=Math.floor((time-a.celebrateAt)/110);
      const idleCycle=(Math.floor(time/230)+a.slot*3)%12;
      const idleFrame=idleCycle===8?2:idleCycle===9?3:idleCycle%6>=3?1:0;
      const frame=airborne?POSE.jump+Math.min(3,Math.floor(motion.progress*4))
        :a.landing>0?POSE.land+Math.min(3,Math.floor((320-a.landing)/80))
        :cheerFrame<4?POSE.cheer+cheerFrame
        :moving?POSE.run+Math.floor(a.stride/54)%4
        :POSE.idle+idleFrame;
      a.sprite.setPosition(x,y).setFrame(frame).setScale(a.scale).setDepth(ground);
      a.shadow.setPosition(x,ground+1).setScale(a.scale*(1-jump/230)).setAlpha(.65-jump/250).setDepth(ground-1);
      const labelY=ground+24;
      a.plate.setPosition(x,labelY).setDepth(2200);a.label.setPosition(x,labelY).setDepth(2201);
    }
    for(const r of this.rings)if(r.actor.sprite.active)r.shape.setPosition(r.actor.sprite.x,r.actor.sprite.y-12);
    if(this.pending.length&&(!this.toast.visible||time>this.toastUntil-1250)){
      this.renderEffect(this.pending[0]);
    }
  }
}
