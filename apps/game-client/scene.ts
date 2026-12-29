import Phaser from 'phaser';
import type {Player, RoomState} from '../../packages/game-engine/engine.ts';
import type {EffectMessage, ClientMessage} from '../../packages/protocol/realtime.ts';
import {ROUTE,START_X,STAGE_LENGTH,TOTAL_LENGTH,OBSTACLES,LANE_Y,courseDistance,stageAt,terrainY,laneY,motionAt,followCamera,formationSlot,sceneryBlend,clamp} from './adventure.ts';

const W=1080,H=1920,MAX_VISIBLE=16;
const FONT='system-ui, Microsoft YaHei, sans-serif';
const shortName=(s:string)=>Array.from(s).length>8?Array.from(s).slice(0,8).join('')+'…':s;
export function layoutPlayers(players:Player[],leaderId:string|null,focusId:string|null) {
  const active=players.filter(p=>p.status==='active');
  const priority=[leaderId,focusId].filter((id):id is string=>typeof id==='string');
  return [...new Set([...priority,...active.map(p=>p.userId)])].map(id=>active.find(p=>p.userId===id)).filter((p):p is Player=>!!p).slice(0,MAX_VISIBLE);
}
type Avatar={sprite:Phaser.GameObjects.Sprite;shadow:Phaser.GameObjects.Ellipse;label:Phaser.GameObjects.Text;plate:Phaser.GameObjects.Rectangle;worldX:number;lane:number;slot:number;scale:number;phase:number;stride:number};
type Ring={shape:Phaser.GameObjects.Ellipse;actor:Avatar};
export class RunScene extends Phaser.Scene {
  private state:RoomState|null=null; private actors=new Map<string,Avatar>();
  private focus:string|null=null; private focusUntil=0;private ready=false;
  private lastMs=0;private backgrounds:Phaser.GameObjects.Image[]=[];private terrain!:Phaser.GameObjects.Graphics;
  private toast!:Phaser.GameObjects.Text;private toastPlate!:Phaser.GameObjects.Rectangle;
  private progress!:Phaser.GameObjects.Rectangle;private routeLabel!:Phaser.GameObjects.Text;
  private count!:Phaser.GameObjects.Text;private lap!:Phaser.GameObjects.Text;
  private status!:Phaser.GameObjects.Text;private hint!:Phaser.GameObjects.Text;
  private settlement!:Phaser.GameObjects.Container;private settlementSummary!:Phaser.GameObjects.Text;
  private toastUntil=0;private lastRound=0;private lastLap=0;private sendAck:(m:ClientMessage)=>void;
  private pending:EffectMessage[]=[];private rings:Ring[]=[];
  private pathDistance=0;private targetDistance=0;private cameraX=0;private lastStage=-1;
  constructor(sendAck:(m:ClientMessage)=>void){super('run');this.sendAck=sendAck;}
  preload(){
    for(const art of new Set(ROUTE.map(s=>s.art)))this.load.image(art,'/maps/'+art+'.webp');
    this.load.spritesheet('fox_plain','/characters/fox_plain_run.png',{frameWidth:256,frameHeight:256});
    this.load.spritesheet('fox_scarf','/characters/fox_scarf_run.png',{frameWidth:256,frameHeight:256});
  }
  create(){
    this.backgrounds=[0,1].map(i=>this.add.image(W/2,H/2,ROUTE[0].art).setOrigin(.5).setDisplaySize(3600,H).setDepth(-100+i));
    this.terrain=this.add.graphics().setDepth(-10);
    this.add.rectangle(W/2,240,920,174,0xfff4e2,.94).setStrokeStyle(2,0xffffff,.72).setDepth(3000);
    this.add.text(W/2,186,'晨光森林 · 冒险跑团',{fontFamily:FONT,fontSize:'42px',fontStyle:'bold',color:'#254a3b'}).setOrigin(.5).setDepth(3001);
    this.count=this.add.text(120,248,'在跑 0 人',{fontFamily:FONT,fontSize:'33px',color:'#47645b'}).setOrigin(0,.5).setDepth(3001);
    this.lap=this.add.text(960,248,'0 / 5 区域',{fontFamily:FONT,fontSize:'33px',color:'#47645b',fontStyle:'bold'}).setOrigin(1,.5).setDepth(3001);
    this.add.rectangle(540,292,840,12,0xd3dfce).setDepth(3001);
    this.progress=this.add.rectangle(120,292,0,12,0x377d6a).setOrigin(0,.5).setDepth(3002);
    for(let i=1;i<5;i++)this.add.rectangle(120+i*168,292,3,12,0xfff4e2).setDepth(3003);
    this.routeLabel=this.add.text(W/2,357,'晨光林径',{fontFamily:FONT,fontSize:'37px',fontStyle:'bold',color:'#fffdf0',backgroundColor:'#2e5949',padding:{x:25,y:10}}).setOrigin(.5).setDepth(3003);
    this.status=this.add.text(W/2,424,'等待伙伴加入',{fontFamily:FONT,fontSize:'28px',color:'#284832',backgroundColor:'#fff4e2',padding:{x:15,y:6}}).setOrigin(.5).setDepth(3003);
    this.hint=this.add.text(W/2,1680,'弹幕「加入」· 一起探险',{fontFamily:FONT,fontSize:'31px',color:'#254a3b',backgroundColor:'#fff4e2',padding:{x:22,y:12}}).setOrigin(.5).setDepth(3003);
    this.toastPlate=this.add.rectangle(W/2,500,850,72,0x294d3c,.94).setDepth(3004).setVisible(false);
    this.toast=this.add.text(W/2,500,'',{fontFamily:FONT,fontSize:'31px',color:'#fff6df',wordWrap:{width:810},align:'center'}).setOrigin(.5).setDepth(3005).setVisible(false);
    const settlementPlate=this.add.rectangle(0,0,840,252,0xfff4e2,.97).setStrokeStyle(3,0xffdf9b);
    const settlementTitle=this.add.text(0,-66,'全队冒险完成！',{fontFamily:FONT,fontSize:'52px',fontStyle:'bold',color:'#254a3b'}).setOrigin(.5);
    this.settlementSummary=this.add.text(0,2,'',{fontFamily:FONT,fontSize:'35px',color:'#47645b'}).setOrigin(.5);
    const settlementFooter=this.add.text(0,68,'每一位伙伴，都值得掌声',{fontFamily:FONT,fontSize:'30px',color:'#987044'}).setOrigin(.5);
    this.settlement=this.add.container(W/2,740,[settlementPlate,settlementTitle,this.settlementSummary,settlementFooter]).setDepth(3003).setVisible(false);
    this.add.text(32,22,'本地模拟 · MOCK',{fontFamily:FONT,fontSize:'23px',color:'#f6f9ef',backgroundColor:'#2e5949',padding:{x:12,y:7}}).setDepth(4000);
    this.ready=true;if(this.state)this.sync(this.state);else this.drawWorld();
  }
  setState(s:RoomState){this.state=s;if(this.ready)this.sync(s);}
  effect(m:EffectMessage){if(this.pending.length<24)this.pending.push(m);}
  private sync(s:RoomState){
    const restart=this.lastRound!==s.round;
    this.targetDistance=courseDistance(s);
    if(restart){
      this.pathDistance=this.targetDistance;
      this.cameraX=clamp(START_X+this.pathDistance-785,0,TOTAL_LENGTH+140);
      for(const a of this.actors.values())a.worldX=START_X+this.pathDistance+formationSlot(a.slot,this.pathDistance).offset;
      this.pending=this.pending.filter(m=>m.round===s.round);
      this.lastStage=-1;
      if(this.lastRound)this.notice('新一轮冒险出发！');
    }else if(s.lap!==this.lastLap&&s.lap>0){
      this.notice(s.phase==='finished'?'探险完成 · 伙伴们辛苦啦！':'抵达 '+stageAt(this.targetDistance).stage.name+'！');
    }
    this.lastLap=s.lap;this.lastRound=s.round;
    this.count.setText('在跑 '+s.players.filter(p=>p.status==='active').length+' 人');
    this.lap.setText(s.lap+' / '+s.lapTarget+' 区域');
    this.progress.width=840*this.targetDistance/TOTAL_LENGTH;
    this.status.setText(({lobby:'等待伙伴加入',running:'向着下一站前进！',paused:'休息一下',finished:'探险完成 · 等待下一轮'})[s.phase]);
    this.settlementSummary.setText(s.lap+' / '+s.lapTarget+' 区域 · '+s.players.filter(p=>p.status==='active').length+' 位伙伴');
    this.settlement.setVisible(s.phase==='finished');
    this.place(s);
  }
  private place(s:RoomState){
    const visible=layoutPlayers(s.players,s.leaderId,this.focus);
    const ids=new Set(visible.map(p=>p.userId));
    for(const [id,a] of this.actors)if(!ids.has(id)){a.sprite.destroy();a.shadow.destroy();a.label.destroy();a.plate.destroy();this.actors.delete(id);}
    this.hint.setText(s.players.length>MAX_VISIBLE?'展示 '+visible.length+' / '+s.players.length+' 位伙伴 · 本月有效':'弹幕「加入」· 一起探险 · 本月有效');
    visible.forEach((p,i)=>{
      const slot=formationSlot(i,this.pathDistance),wx=START_X+this.pathDistance+slot.offset;
      const tex=p.outfitId==='scarf_mint'?'fox_scarf':'fox_plain';
      let a=this.actors.get(p.userId);
      if(!a){
        const spawn=Math.max(this.cameraX+100,wx-160),y=laneY(spawn,slot.lane);
        const shadow=this.add.ellipse(spawn-this.cameraX,y,60,17,0x70533b,.26);
        const sprite=this.add.sprite(spawn-this.cameraX,y,tex,0).setOrigin(.5,.875);
        const plate=this.add.rectangle(spawn-this.cameraX,y-153,180,37,0xfff4dc,.94).setStrokeStyle(2,0xe4d0a6);
        const label=this.add.text(spawn-this.cameraX,y-153,'',{fontFamily:FONT,fontSize:'25px',color:'#273a36',align:'center'}).setOrigin(.5);
        a={sprite,shadow,plate,label,worldX:spawn,lane:slot.lane,slot:i,scale:slot.scale,phase:i*3,stride:i*11};this.actors.set(p.userId,a);
      }
      a.slot=i;a.scale=slot.scale;
      if(a.sprite.texture.key!==tex)a.sprite.setTexture(tex);
      a.label.setText((p.userId===s.leaderId?'★ ':'')+shortName(p.nickname));
      a.plate.setFillStyle(p.userId===s.leaderId?0xffdc9a:0xfff4dc,.96);
      a.plate.width=Math.min(172,Math.max(92,a.label.width+18));
      a.label.setScale(a.label.width>158?158/a.label.width:1);
    });
  }
  private notice(text:string){this.toast.setText(text).setVisible(true);this.toastPlate.setVisible(true);this.toastUntil=this.lastMs+1700;}
  private renderEffect(m:EffectMessage){
    if(!this.state||m.revision>this.state.revision)return false;
    if(m.round!==this.state.round)return true;
    if(m.effects.includes('like_heart')||m.effects.includes('follow_welcome')){
      const liking=m.effects.includes('like_heart');
      const message=shortName(m.nickname)+(liking?' 送来爱心点赞！':' 欢迎关注跑团！');
      this.notice(message);
      const symbol=this.add.text(W/2,560,liking?'♥':'✦',{fontFamily:FONT,fontSize:'72px',color:liking?'#ff8d9e':'#ffde83',stroke:'#fff4e2',strokeThickness:4}).setOrigin(.5).setDepth(3005);
      this.tweens.add({targets:symbol,y:620,alpha:0,scale:1.6,duration:1200,onComplete:()=>symbol.destroy()});
      this.game.events.once(Phaser.Core.Events.POST_RENDER,()=>{
        if(document.visibilityState==='visible'&&this.toast.visible&&this.toast.text===message&&symbol.visible&&this.state?.round===m.round){
          this.sendAck({type:'renderer_ack',eventId:m.eventId,revision:this.state.revision,test:true});
        }
      });
      return true;
    }
    const player=this.state.players.find(p=>p.userId===m.userId&&p.status==='active');
    if(!player)return true;
    this.focus=m.userId;this.focusUntil=this.lastMs+1800;this.place(this.state);
    const a=this.actors.get(m.userId);if(!a)return true;
    if(a.sprite.x<35||a.sprite.x>W-35)return false;
    if(m.effects.includes('equip_scarf')&&(player.outfitId!=='scarf_mint'||a.sprite.texture.key!=='fox_scarf'))return true;
    const verb=m.effects.includes('equip_scarf')?'换上了新围巾！':m.effects.includes('join_leaf')?'加入了探险队！':m.effects.includes('cheer_bloom')?'为大家加油！':'向大家打招呼！';
    const message=shortName(m.nickname)+' '+verb;
    this.notice(message);
    const ring=this.add.ellipse(a.sprite.x,a.sprite.y-12,100,44,0xffdf83,.25).setStrokeStyle(5,0xfff6b0,.9).setDepth(2500);
    const item={shape:ring,actor:a};this.rings.push(item);
    this.tweens.add({targets:ring,scaleX:2,scaleY:2,alpha:0,duration:850,onComplete:()=>{this.rings=this.rings.filter(r=>r!==item);ring.destroy();}});
    this.game.events.once(Phaser.Core.Events.POST_RENDER,()=>{
      if(document.visibilityState==='visible'&&this.actors.get(m.userId)===a&&a.sprite.visible&&a.sprite.x>=35&&a.sprite.x<=W-35&&this.toast.visible&&this.toast.text===message&&this.state?.round===m.round){
        this.sendAck({type:'renderer_ack',eventId:m.eventId,revision:this.state.revision,test:true});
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
    const blend=sceneryBlend(this.cameraX);
    [blend.first,blend.second].forEach((i,n)=>{
      const bg=this.backgrounds[n];if(!bg)return;
      const p=clamp((blend.distance-i*STAGE_LENGTH)/STAGE_LENGTH,0,1);
      if(bg.texture.key!==ROUTE[i].art)bg.setTexture(ROUTE[i].art);
      // Pan a wide distant panorama at lower speed than the actual world.
      bg.setDisplaySize(3600,H).setPosition(1800-p*(3600-W),H/2).setAlpha(n===0?1:blend.mix);
      bg.clearTint();
    });
    const g=this.terrain;if(!g)return;g.clear();
    // A continuous broad trail, with terrain shape independent of the artwork.
    const samples=Array.from({length:39},(_,i)=>-30+i*30);
    const edge=(offset:number)=>samples.map(x=>({x,y:offset+terrainY(x+this.cameraX)}));
    const ribbon=(top:number,bottom:number,color:number,alpha:number)=>{
      g.fillStyle(color,alpha);g.fillPoints([...edge(top),...edge(bottom).reverse()],true);
    };
    ribbon(1105,1620,0x9d7950,.13);ribbon(1117,1605,0xe6c796,.29);
    ribbon(1132,1590,0xf7e1b4,.16);ribbon(1590,1605,0xc09a67,.18);
    // Trail grains and roadside markers remain anchored to the world.
    const first=Math.floor((this.cameraX-140)/145)*145;
    for(let wx=first;wx<this.cameraX+W+160;wx+=145){
      const x=wx-this.cameraX,y=terrainY(wx),seed=Math.abs(Math.floor(wx/145))%7;
      g.fillStyle(0xb58d60,.38);g.fillEllipse(x,1120+y+seed*54,12+seed*2,5);
      g.fillStyle(0xf9efd4,.62);g.fillEllipse(x+34,1200+y+seed*32,10,4);
      if(seed%2===0){
        g.fillStyle(0x7e9b65,.85);g.fillEllipse(x,1110+y,46,17);g.fillEllipse(x+11,1099+y,22,38);
        g.fillStyle(scene.stage.color,1);g.fillCircle(x+6,1089+y,8);g.fillCircle(x-12,1104+y,6);
        g.fillStyle(0xfff1ad,1);g.fillCircle(x+6,1089+y,3);
      }
      if(seed%3===0){g.fillStyle(0x758e59,.85);g.fillEllipse(x,1610+y,45,17);g.fillCircle(x+3,1597+y,12);g.fillStyle(0xffd885,.94);g.fillCircle(x+3,1593+y,5);}
    }
    for(const o of OBSTACLES){
      const x=o.x-this.cameraX;if(x<-260||x>W+260)continue;
      if(o.kind==='bridge'||o.kind==='stepping'){
        const y=terrainY(o.x);
        g.fillStyle(0x6daab9,.85);g.fillRoundedRect(x-150,1107+y,300,484,25);
        for(let k=0;k<7;k++){g.lineStyle(4,0xc9eaea,.62);g.strokeRoundedRect(x-115+k*13,1128+y+k*60,104,16,8);}
      }
      for(let i=0;i<LANE_Y.length;i++){
        const y=laneY(o.x,i);
        g.fillStyle(0x6a5437,.22);g.fillEllipse(x,y+3,88,25);
        if(o.kind==='log'){
          g.fillStyle(0x97633b,1);g.fillRoundedRect(x-40,y-31,80,31,12);
          g.fillStyle(0xc18b57,1);g.fillRoundedRect(x-36,y-30,72,13,7);
          g.fillStyle(0xe2b77d,1);g.fillEllipse(x+33,y-15,18,28);
          g.lineStyle(2,0xa87348,.85);g.strokeEllipse(x+33,y-15,10,16);
        }else if(o.kind==='bridge'){
          g.fillStyle(0x84694c,1);g.fillRoundedRect(x-172,y-12,344,37,8);
          for(let plank=-160;plank<165;plank+=32){
            g.fillStyle((plank+160)%64===0?0xdab98a:0xc8a579,1);g.fillRoundedRect(x+plank,y-15,28,29,4);
          }
          g.lineStyle(5,0x9f7c52,1);g.lineBetween(x-168,y-22,x+168,y-22);
        }else if(o.kind==='stepping'){
          for(let k=-1;k<=1;k++){g.fillStyle(0x728e88,1);g.fillEllipse(x+k*70,y-5,54,28);g.fillStyle(0xbbd5c6,1);g.fillEllipse(x+k*70,y-13,49,15);}
        }else if(o.kind==='ridge'){
          g.fillStyle(0x92714f,1);g.fillRoundedRect(x-67,y-24,132,25,8);
          g.fillStyle(0xb89a6e,1);g.fillRoundedRect(x-42,y-49,84,28,9);
          g.fillStyle(0xf2d1a1,1);g.fillRoundedRect(x-31,y-51,62,12,4);
        }else if(o.kind==='crystal'){
          for(let k=-1;k<=1;k++){
            const cx=x+k*29,h=k===0?70:42;
            g.fillStyle(k===0?0xa4b9ee:0x83a7cb,1);g.fillPoints([{x:cx-14,y},{x:cx-18,y:y-h*.58},{x:cx,y:y-h},{x:cx+17,y:y-h*.58},{x:cx+14,y}],true);
            g.fillStyle(0xe0e7ff,.77);g.fillTriangle(cx,y-h,cx-8,y-12,cx+7,y-12);
          }
        }else if(o.kind==='cloud'||o.kind==='spring'){
          g.fillStyle(o.kind==='cloud'?0xcce4ed:0xc7ddaa,1);
          for(let k=-2;k<=2;k++){g.fillEllipse(x+k*21,y-13-Math.abs(k)*3,50,33);}
          g.fillStyle(0xfff4db,1);g.fillEllipse(x,y-24,65,30);
          if(o.kind==='spring'){g.fillStyle(0xf3ae91,1);for(let k=0;k<5;k++){const angle=k*Math.PI*2/5;g.fillCircle(x+Math.cos(angle)*17,y-26+Math.sin(angle)*10,12);}g.fillStyle(0xffe48f,1);g.fillCircle(x,y-26,11);}
        }else{
          g.fillStyle(0x858d86,1);g.fillRoundedRect(x-32,y-28,64,29,14);
          g.fillStyle(0xb5c2b3,1);g.fillEllipse(x-6,y-20,46,16);
        }
      }
    }
    // Distance landmarks mark actual segment boundaries rather than a static decoration.
    for(let i=0;i<=ROUTE.length;i++){
      const wx=START_X+i*STAGE_LENGTH,x=wx-this.cameraX;if(x<-90||x>W+90)continue;
      const y=terrainY(wx)+1097;
      g.fillStyle(0x6a5838,1);g.fillRoundedRect(x-10,y-112,20,116,6);
      g.fillStyle(0x9d7247,1);g.fillRoundedRect(x-52,y-116,104,48,12);
      g.fillStyle(0xffe9ab,1);g.fillTriangle(x-18,y-106,x+27,y-92,x-18,y-78);
    }
  }
  update(time:number,delta:number){
    this.lastMs=time;if(!this.state||!this.ready)return;
    const dt=Math.min(delta,120),running=this.state.phase==='running';
    if(this.focus&&time>this.focusUntil){this.focus=null;this.place(this.state);}
    if(time>this.toastUntil){this.toast.setVisible(false);this.toastPlate.setVisible(false);}
    this.pathDistance+=(this.targetDistance-this.pathDistance)*(1-Math.exp(-dt/90));
    if(Math.abs(this.targetDistance-this.pathDistance)<.05)this.pathDistance=this.targetDistance;
    this.cameraX=followCamera(START_X+this.pathDistance,this.cameraX,dt);
    this.drawWorld();
    const moving=running&&this.state.players.length>0;
    for(const a of this.actors.values()){
      const slot=formationSlot(a.slot,this.pathDistance),target=START_X+this.pathDistance+slot.offset;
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
      const frame=airborne?(motion.progress<.48?2:5):moving?Math.floor(a.stride/28)%8:0;
      const breathe=moving?1:1+Math.sin(time/510+a.phase)*.012;
      a.sprite.setPosition(x,y).setFrame(frame).setScale(a.scale,breathe*a.scale).setAngle(airborne?Math.sin(Math.PI*motion.progress*2)*-7:0).setDepth(ground);
      a.shadow.setPosition(x,ground+1).setScale(a.scale*(1-jump/230)).setAlpha(.65-jump/250).setDepth(ground-1);
      const labelY=y-195*a.scale-9;
      a.plate.setPosition(x,labelY).setDepth(2200);a.label.setPosition(x,labelY).setDepth(2201);
    }
    for(const r of this.rings)if(r.actor.sprite.active)r.shape.setPosition(r.actor.sprite.x,r.actor.sprite.y-12);
    if(this.pending.length&&(!this.toast.visible||time>this.toastUntil-1250)){
      const m=this.pending[0];if(this.renderEffect(m))this.pending.shift();
    }
  }
}
