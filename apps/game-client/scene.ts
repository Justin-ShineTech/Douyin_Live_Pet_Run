import Phaser from 'phaser';
import type {Player, RoomState} from '../../packages/game-engine/engine.ts';
import type {EffectMessage, ClientMessage} from '../../packages/protocol/realtime.ts';

const W=1080,H=1920,MAX_VISIBLE=16;
const shortName=(s:string)=>Array.from(s).length>8?Array.from(s).slice(0,8).join('')+'…':s;
export function layoutPlayers(players:Player[],leaderId:string|null,focusId:string|null) {
  const active=players.filter(p=>p.status==='active');
  const priority=[leaderId,focusId].filter((id):id is string=>typeof id==='string');
  return [...new Set([...priority,...active.map(p=>p.userId)])].map(id=>active.find(p=>p.userId===id)).filter((p):p is Player=>!!p).slice(0,MAX_VISIBLE);
}
type Avatar={sprite:Phaser.GameObjects.Sprite;shadow:Phaser.GameObjects.Ellipse;label:Phaser.GameObjects.Text;plate:Phaser.GameObjects.Rectangle;targetX:number;targetY:number;scale:number;phase:number};
export class RunScene extends Phaser.Scene {
  private state:RoomState|null=null; private actors=new Map<string,Avatar>();
  private focus:string|null=null; private focusUntil=0;private ready=false;
  private lastMs=0; private background!:Phaser.GameObjects.Image;
  private toast!:Phaser.GameObjects.Text;private toastPlate!:Phaser.GameObjects.Rectangle;
  private progress!:Phaser.GameObjects.Rectangle;
  private count!:Phaser.GameObjects.Text;private lap!:Phaser.GameObjects.Text;
  private status!:Phaser.GameObjects.Text;private hint!:Phaser.GameObjects.Text;
  private toastUntil=0;private lastRound=0;private lastLap=0;private sendAck:(m:ClientMessage)=>void;
  private pending:EffectMessage[]=[];
  constructor(sendAck:(m:ClientMessage)=>void){super('run');this.sendAck=sendAck;}
  preload(){
    this.load.image('grove','/maps/morning_grove.webp');
    this.load.spritesheet('fox_plain','/characters/fox_plain_run.png',{frameWidth:256,frameHeight:256});
    this.load.spritesheet('fox_scarf','/characters/fox_scarf_run.png',{frameWidth:256,frameHeight:256});
  }
  create(){
    this.background=this.add.image(W/2,H/2,'grove').setDisplaySize(W+24,H+43).setDepth(-100);
    this.add.rectangle(W/2,293,844,160,0xfff4e2,.94).setStrokeStyle(2,0xffffff,.72).setDepth(3000);
    this.add.text(W/2,239,'晨光森林跑团',{fontFamily:'system-ui, Microsoft YaHei, sans-serif',fontSize:'42px',fontStyle:'bold',color:'#254a3b'}).setOrigin(.5).setDepth(3001);
    this.count=this.add.text(208,304,'在跑 0 人',{fontFamily:'system-ui, Microsoft YaHei, sans-serif',fontSize:'34px',color:'#47645b'}).setOrigin(0,.5).setDepth(3001);
    this.lap=this.add.text(873,304,'0 / 5 圈',{fontFamily:'system-ui, Microsoft YaHei, sans-serif',fontSize:'34px',color:'#47645b',fontStyle:'bold'}).setOrigin(1,.5).setDepth(3001);
    this.add.rectangle(540,352,690,12,0xd3dfce).setDepth(3001);
    this.progress=this.add.rectangle(195,352,0,12,0x377d6a).setOrigin(0,.5).setDepth(3002);
    this.status=this.add.text(W/2,401,'等待伙伴加入',{fontFamily:'system-ui, Microsoft YaHei, sans-serif',fontSize:'31px',color:'#fffdf0',backgroundColor:'#2e5949',padding:{x:18,y:9}}).setOrigin(.5).setDepth(3003);
    this.hint=this.add.text(W/2,1470,'弹幕「加入」· 一起出发',{fontFamily:'system-ui, Microsoft YaHei, sans-serif',fontSize:'33px',color:'#254a3b',backgroundColor:'#fff4e2',padding:{x:22,y:12}}).setOrigin(.5).setDepth(3003);
    this.toastPlate=this.add.rectangle(W/2,1385,850,72,0x294d3c,.94).setDepth(3004).setVisible(false);
    this.toast=this.add.text(W/2,1385,'',{fontFamily:'system-ui, Microsoft YaHei, sans-serif',fontSize:'31px',color:'#fff6df',wordWrap:{width:810},align:'center'}).setOrigin(.5).setDepth(3005).setVisible(false);
    this.add.text(32,22,'本地模拟 · MOCK',{fontFamily:'system-ui, sans-serif',fontSize:'23px',color:'#f6f9ef',backgroundColor:'#2e5949',padding:{x:12,y:7}}).setDepth(4000);
    this.ready=true; if(this.state)this.sync(this.state);
  }
  setState(s:RoomState){
    this.state=s;if(this.ready)this.sync(s);
  }
  effect(m:EffectMessage){
    if(this.pending.length<24)this.pending.push(m); // overload never fabricates ACK
  }
  private sync(s:RoomState){
    if(this.lastRound && s.round!==this.lastRound)this.notice('新一轮出发！');
    else if(s.lap!==this.lastLap&&s.lap>0)this.notice(s.phase==='finished'?'本轮跑团完成啦！':'第 '+s.lap+' 圈完成！');
    this.lastLap=s.lap;this.lastRound=s.round;
    this.count.setText('在跑 '+s.players.filter(p=>p.status==='active').length+' 人');
    this.lap.setText(s.lap+' / '+s.lapTarget+' 圈');
    this.progress.width=690*Math.min(1,(s.lap+s.lapProgress/s.lapDistance)/s.lapTarget);
    this.status.setText(({lobby:'等待伙伴加入',running:'一起向前跑！',paused:'休息一下',finished:'本轮完成 · 新旅程即将开始'})[s.phase]);
    this.place(s);
  }
  private place(s:RoomState){
    const visible=layoutPlayers(s.players,s.leaderId,this.focus);
    const ids=new Set(visible.map(p=>p.userId));
    for(const [id,a] of this.actors)if(!ids.has(id)){a.sprite.destroy();a.shadow.destroy();a.label.destroy();a.plate.destroy();this.actors.delete(id);}
    this.hint.setText(s.players.length>MAX_VISIBLE?'展示 '+visible.length+' / '+s.players.length+' 位伙伴 · 最近互动优先':'弹幕「加入」· 一起出发');
    visible.forEach((p,i)=>{
      const row=Math.floor(i/4),col=i%4,count=Math.min(4,visible.length-row*4);
      const step=198-row*9, x=540+(col-(count-1)/2)*step-row*15, y=1300-row*185;
      const scale=.87-row*.092,tex=p.outfitId==='scarf_mint'?'fox_scarf':'fox_plain';
      let a=this.actors.get(p.userId);
      if(!a){
        const shadow=this.add.ellipse(x,y,60,17,0x70533b,.25);
        const sprite=this.add.sprite(x+85,y+100,tex,0).setOrigin(.5,.875);
        const plate=this.add.rectangle(x,y-180,180,39,0xfff4dc,.94).setStrokeStyle(2,0xe4d0a6);
        const label=this.add.text(x,y-180,'',{fontFamily:'system-ui, Microsoft YaHei, sans-serif',fontSize:'26px',color:'#273a36',align:'center'}).setOrigin(.5);
        a={sprite,shadow,plate,label,targetX:x,targetY:y,scale,phase:i*3};this.actors.set(p.userId,a);
      }
      a.targetX=x;a.targetY=y;a.scale=scale;
      if(a.sprite.texture.key!==tex)a.sprite.setTexture(tex);
      a.label.setText((p.userId===s.leaderId?'★ ':'')+shortName(p.nickname));
      a.plate.setFillStyle(p.userId===s.leaderId?0xffdc9a:0xfff4dc,.96);
      a.plate.width=Math.min(192,Math.max(96,a.label.width+18));
      if(a.label.width>178)a.label.setScale(178/a.label.width);else a.label.setScale(1);
    });
  }
  private notice(text:string){this.toast.setText(text).setVisible(true);this.toastPlate.setVisible(true);this.toastUntil=this.lastMs+1700;}
  private renderEffect(m:EffectMessage){
    if(!this.state||m.revision>this.state.revision)return false;
    const player=this.state.players.find(p=>p.userId===m.userId&&p.status==='active');
    if(!player)return true; // target no longer exists, no confirmation
    this.focus=m.userId;this.focusUntil=this.lastMs+1800;this.place(this.state);
    const a=this.actors.get(m.userId);if(!a)return true;
    if(m.effects.includes('equip_scarf')&&(player.outfitId!=='scarf_mint'||a.sprite.texture.key!=='fox_scarf'))return true;
    const verb=m.effects.includes('equip_scarf')?'换上了新围巾！':m.effects.includes('join_leaf')?'加入了跑团！':m.effects.includes('cheer_bloom')?'为大家加油！':'向大家打招呼！';
    this.notice(shortName(m.nickname)+' '+verb);
    const ring=this.add.ellipse(a.sprite.x,a.sprite.y-12,100,44,0xffdf83,.25).setStrokeStyle(5,0xfff6b0,.9).setDepth(2500);
    this.tweens.add({targets:ring,scaleX:2,scaleY:2,alpha:0,duration:850,onComplete:()=>ring.destroy()});
    // Mock ACK only after Phaser completes a real render containing the target and feedback.
    this.game.events.once(Phaser.Core.Events.POST_RENDER,()=>{
      if(document.visibilityState==='visible'&&this.actors.get(m.userId)===a&&a.sprite.visible&&this.toast.visible&&this.state){
        this.sendAck({type:'renderer_ack',eventId:m.eventId,revision:this.state.revision,test:true});
      }
    });
    return true;
  }
  update(time:number,delta:number){
    this.lastMs=time;if(!this.state||!this.ready)return;
    if(this.focus&&time>this.focusUntil){this.focus=null;this.place(this.state);}
    if(this.pending.length&&(!this.toast.visible||time>this.toastUntil-1250)){
      const m=this.pending[0];if(this.renderEffect(m))this.pending.shift();
    }
    if(time>this.toastUntil){this.toast.setVisible(false);this.toastPlate.setVisible(false);}
    const running=this.state.phase==='running',blend=Math.min(1,delta/160);
    const drift=running?Math.sin(time/1300)*5:0;
    this.background.setPosition(W/2+drift,H/2);
    for(const a of this.actors.values()){
      a.sprite.x+=(a.targetX-a.sprite.x)*blend;a.sprite.y+=(a.targetY-a.sprite.y)*blend;
      const frame=running?Math.floor(time/83+a.phase)%8:0;
      a.sprite.setFrame(frame).setScale(a.scale).setDepth(a.sprite.y);
      a.shadow.setPosition(a.sprite.x,a.sprite.y+1).setScale(a.scale).setDepth(a.sprite.y-1);
      const labelY=a.sprite.y-195*a.scale-14;
      a.plate.setPosition(a.sprite.x,labelY).setDepth(2200);
      a.label.setPosition(a.sprite.x,labelY).setDepth(2201);
    }
  }
}
