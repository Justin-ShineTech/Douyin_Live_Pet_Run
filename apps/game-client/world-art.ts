import type Phaser from 'phaser';
import {clamp, featureHeight, laneY, LANE_Y, OBSTACLES, ROUTE, sceneryBlend, stageAt, START_X, STAGE_LENGTH, terrainY, VIEW_WIDTH} from './adventure.ts';

type Graphics = Phaser.GameObjects.Graphics;
type Obstacle = typeof OBSTACLES[number];
const W=VIEW_WIDTH;
const PALETTES=[
  {trail:0xcfa373,light:0xffdc9d,shade:0x946746,edge:0x8c8655,plant:0x476748},
  {trail:0xa3b997,light:0xd9d9af,shade:0x648779,edge:0x668d69,plant:0x416e63},
  {trail:0xc69368,light:0xf5cb87,shade:0x8e625d,edge:0xb07a5d,plant:0x705954},
  {trail:0x6c729b,light:0xa9bbda,shade:0x414866,edge:0x515571,plant:0x65588f},
  {trail:0xe6bcb2,light:0xffe8cc,shade:0xb3869e,edge:0xd9afb1,plant:0xae839f},
] as const;

function mixColor(a:number,b:number,t:number){
  let color=0;
  for(const shift of [16,8,0]){
    const start=(a>>>shift)&255,end=(b>>>shift)&255;
    color|=Math.round(start+(end-start)*t)<<shift;
  }
  return color;
}

export function drawMiddle(g:Graphics,cameraX:number){
  g.clear();
  // A lighter layer crosses the panorama at a fraction of the trail speed.
  const scroll=cameraX*.68;
  for(let i=Math.floor(scroll/190)-1;i*190<scroll+W+120;i++){
    const wx=i*190;
    const x=wx-scroll,y=878+Math.sin(i*2.31)*34;
    const {index,stage}=stageAt(wx/.68-START_X);
    const palette=PALETTES[index];
    g.fillStyle(palette.shade,.23).fillEllipse(x,y+6,184,32);
    if(index===3){
      for(let j=-1;j<=1;j++)facet(g,x+j*26,y,14,48-Math.abs(j)*16,0x6686b7,0xc4e1ff,.78);
    }else if(index===4){
      cloud(g,x,y,1.32,.78);
    }else{
      g.fillStyle(palette.plant,.88).fillEllipse(x-16,y-13,79,36).fillEllipse(x+22,y-11,67,33);
      g.fillStyle(palette.edge,.9).fillEllipse(x-12,y-20,52,27).fillEllipse(x+20,y-16,40,21);
      g.fillStyle(stage.color,.88).fillEllipse(x-25,y-30,19,12).fillEllipse(x+13,y-23,15,10);
    }
  }
}

export function drawTrail(g:Graphics,cameraX:number){
  g.clear();
  const blend=sceneryBlend(cameraX);
  const a=PALETTES[blend.first],b=PALETTES[blend.second];
  const trail=mixColor(a.trail,b.trail,blend.mix),light=mixColor(a.light,b.light,blend.mix);
  const shade=mixColor(a.shade,b.shade,blend.mix),edge=mixColor(a.edge,b.edge,blend.mix);
  const samples=Array.from({length:29},(_,i)=>-40+i*42);
  const contour=(height:number,roughness:number)=>samples.map(x=>{
    const wx=x+cameraX;
    return {x,y:height+terrainY(wx)+Math.sin(wx/108)*roughness+Math.sin(wx/39)*roughness*.3};
  });
  const ribbon=(top:number,bottom:number,color:number,alpha:number,roughness:number)=>{
    g.fillStyle(color,alpha).fillPoints([...contour(top,roughness),...contour(bottom,roughness*.8).reverse()],true);
  };
  ribbon(1425,2050,edge,1,20);
  ribbon(1465,1960,shade,.3,25);
  ribbon(1538,1950,edge,.58,15);
  ribbon(883,956,shade,.20,15);
  ribbon(897,1528,shade,.43,13);
  ribbon(908,1514,trail,.86,9);
  ribbon(918,1330,light,.17,10);
  ribbon(964,1420,light,.17,17);
  ribbon(1440,1512,shade,.24,10);

  for(let i=Math.floor((cameraX-55)/43);i*43<cameraX+W+80;i++){
    const wx=i*43,x=wx-cameraX,y=terrainY(wx);
    const seed=Math.abs(i*13%41);
    const line=962+seed*11+y;
    g.fillStyle(shade,.32).fillEllipse(x,line,6+seed%8*2,3+seed%3);
    g.fillStyle(light,.56).fillEllipse(x+20,line+27,6+seed%5,3);
    if(i%3===0){
      const zone=stageAt(wx-START_X);
      verge(g,x,903+y,zone.index,.68);
      verge(g,x+42,1550+y,zone.index,1);
      g.fillStyle(light,.24).fillEllipse(x-20,1690+y+seed*4,21+seed%12,6);
    }
    if(i%5===0){
      const {index}=stageAt(wx-START_X);
      verge(g,x,1735+y+seed*4,index,1.1+seed/33);
      verge(g,x-37,1750+y+seed*4,index,.88+seed/42);
    }
  }

  for(const obstacle of OBSTACLES){
    const x=obstacle.x-cameraX;
    if(x<-400||x>W+400)continue;
    if(obstacle.kind==='bridge'||obstacle.kind==='stepping')stream(g,x,terrainY(obstacle.x));
    for(let lane=0;lane<LANE_Y.length;lane++){
      drawObstacle(g,obstacle,x,lane);
    }
  }

  for(let i=0;i<=ROUTE.length;i++){
    const wx=START_X+i*STAGE_LENGTH,x=wx-cameraX;
    if(x<-80||x>W+80)continue;
    const y=terrainY(wx)+889;
    g.fillStyle(0x684a40).fillRoundedRect(x-9,y-89,18,95,5);
    g.fillStyle(0xa47756).fillRoundedRect(x-46,y-98,92,44,11);
    g.fillStyle(0xffe6ad).fillTriangle(x-15,y-88,x+24,y-77,x-15,y-65);
  }
}

// Fine grain softens the large shaded surfaces. The repeat is scrolled with
// the trail, so it does not stick to the broadcast canvas.
export function createTrailGrain(scene:Phaser.Scene){
  const key='trail-grain';
  const size=384;
  if(!scene.textures.exists(key)){
    const texture=scene.textures.createCanvas(key,size,size);
    if(!texture)return null;
    const ctx=texture.getContext();
    const pixels=ctx.createImageData(size,size);
    let seed=137;
    for(let i=0;i<pixels.data.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const tone=(seed>>24)&255,opacity=7+(tone%28);
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=tone;
      pixels.data[i+3]=opacity;
    }
    ctx.putImageData(pixels,0,0);
    texture.refresh();
  }
  return scene.add.tileSprite(W/2,1406,W,1028,key).setDepth(-9);
}

function verge(g:Graphics,x:number,y:number,zone:number,scale:number){
  const {edge,plant}=PALETTES[zone];
  g.fillStyle(plant,.25).fillEllipse(x,y+4,58*scale,16*scale);
  if(zone===3){
    facet(g,x-7*scale,y,8*scale,28*scale,0x6d83b6,0xb0d4ef,.92);
    facet(g,x+7*scale,y,7*scale,19*scale,0x916da8,0xd4afe6,.92);
  }else if(zone===4){
    cloud(g,x,y-3,scale*.54,.83);
    g.fillStyle(0xeeb39f).fillCircle(x-11*scale,y-14*scale,6*scale);
  }else{
    g.fillStyle(plant,.84).fillEllipse(x-9*scale,y-4,28*scale,16*scale).fillEllipse(x+8*scale,y-10,17*scale,29*scale);
    g.fillStyle(edge,.95).fillEllipse(x-10*scale,y-7,24*scale,12*scale);
    g.fillStyle(ROUTE[zone].color).fillCircle(x+8*scale,y-21*scale,5*scale);
  }
}

function stream(g:Graphics,x:number,terrain:number){
  const center=(y:number)=>x+46*Math.sin((y-870)/124)+17*Math.sin(y/58);
  const span=(y:number)=>clamp((y-830)*.6,0,156)+17*Math.sin(y/82);
  const samples=Array.from({length:44},(_,i)=>809+i*29);
  const bank=(mul:number,padding:number)=>samples.map(y=>({x:center(y)+(Math.max(2,span(y))+padding)*mul,y:y+terrain}));
  const water=(padding:number,color:number,alpha:number)=>{
    g.fillStyle(color,alpha).fillPoints([...bank(-1,padding),...bank(1,padding).reverse()],true);
  };
  water(21,0x577d6b,.8);
  water(9,0xafd1ac,.9);
  water(0,0x548d8b,1);
  water(-9,0x6fb7b0,.94);
  for(let i=1;i<14;i++){
    const y=850+i*79,mid=center(y),width=Math.max(8,span(y));
    const rippleX=mid+width*.48*Math.sin(i*2.8);
    g.lineStyle(2,0xdaf3cf,.54).lineBetween(rippleX-width*.27,y+terrain,rippleX+width*.27,y+terrain-4);
    g.fillStyle(0xb2d8c7,.76).fillEllipse(mid-width*.78,y+terrain+16,14+i%4*4,5);
    g.fillStyle(0x628b76,.7).fillEllipse(mid+width+14,y+terrain+20,17+i%3*4,11);
  }
}

function facet(g:Graphics,x:number,y:number,w:number,h:number,color:number,highlight:number,alpha=1){
  g.fillStyle(color,alpha).fillPoints([
    {x:x-w,y:y-2},{x:x-w*1.16,y:y-h*.59},{x:x+w*.13,y:y-h},
    {x:x+w*.98,y:y-h*.69},{x:x+w,y:y-3},{x:x+w*.2,y:y+4},
  ],true);
  g.fillStyle(highlight,alpha*.84).fillTriangle(x+w*.13,y-h,x-w*.35,y-h*.48,x+w*.2,y+4);
  g.fillStyle(0xf9fdff,alpha*.61).fillTriangle(x+w*.13,y-h,x-w*.43,y-h*.58,x+w*.27,y-h*.65);
}

function cloud(g:Graphics,x:number,y:number,s:number,alpha=1){
  g.fillStyle(0xb9a9c7,alpha*.6).fillEllipse(x,y+8*s,140*s,31*s);
  g.fillStyle(0xd2c7df,alpha).fillEllipse(x,y,149*s,37*s);
  g.fillStyle(0xf2dfe8,alpha).fillEllipse(x-39*s,y-8*s,72*s,31*s).fillEllipse(x+34*s,y-8*s,77*s,34*s);
  g.fillStyle(0xfff1e0,alpha).fillEllipse(x-6*s,y-15*s,95*s,36*s);
  g.fillStyle(0xfffbeb,alpha*.82).fillEllipse(x-14*s,y-24*s,45*s,12*s);
}

function drawObstacle(g:Graphics,o:Obstacle,x:number,lane:number){
  const y=laneY(o.x,lane);
  switch(o.kind){
    case 'bridge':
      // The deck and the grounded runner share the same world-space height function.
      for(let dx=-o.half;dx<o.half;dx+=24){
        const width=Math.min(24,o.half-dx),end=dx+width;
        const startY=laneY(o.x+dx,lane)-featureHeight(o,o.x+dx);
        const endY=laneY(o.x+end,lane)-featureHeight(o,o.x+end);
        g.fillStyle(0x725340).fillPoints([
          {x:x+dx,y:startY-10},{x:x+end,y:endY-10},{x:x+end,y:endY+18},{x:x+dx,y:startY+18},
        ],true);
        g.fillStyle((dx+o.half)%48===0?0xc89a66:0xe1b581).fillPoints([
          {x:x+dx+1,y:startY-12},{x:x+end-1,y:endY-12},{x:x+end-1,y:endY+11},{x:x+dx+1,y:startY+11},
        ],true);
        g.lineStyle(1,0x99754f,.7).lineBetween(x+dx+3,startY+4,x+end-3,endY+4);
      }
      break;
    case 'stepping':
      for(let k=-2;k<=2;k++){
        const xx=x+k*61,yy=laneY(o.x+k*61,lane)+k%2*4,w=56-Math.abs(k)*4;
        g.fillStyle(0x466963,.76).fillEllipse(xx,yy+6,w+10,25);
        g.fillStyle(0x799187).fillRoundedRect(xx-w/2,yy-13,w,24,11);
        g.fillStyle(0xb9c9a9).fillEllipse(xx-3,yy-10,w-7,15);
        g.fillStyle(0xe1dcba,.85).fillEllipse(xx-7,yy-13,w*.52,4);
      }
      break;
    case 'crystal':
      g.fillStyle(0x41476e,.72).fillEllipse(x,y+8,139,29);
      facet(g,x-32,y,23,54,0x7973ac,0xb2b5eb);
      facet(g,x+27,y+1,19,62,0x5d93a6,0xa2d6d9);
      facet(g,x-4,y,22,92,0x747fd0,0xcbd3ff);
      facet(g,x+35,y+8,11,36,0x8a72b1,0xd9b8f0);
      break;
    case 'cloud':
      g.fillStyle(0xb784ad,.38).fillEllipse(x,y+5,174,36);
      cloud(g,x-45,y-18,.83);
      cloud(g,x+52,y-26,.88);
      cloud(g,x,y-38,1.06);
      break;
    case 'spring':
      cloud(g,x,y-13,.93);
      g.fillStyle(0xf1ac9c);
      for(let k=0;k<5;k++){
        const angle=k*Math.PI*2/5;
        g.fillCircle(x+Math.cos(angle)*23,y-25+Math.sin(angle)*14,13);
      }
      g.fillStyle(0xffdf9c).fillCircle(x,y-25,11);
      break;
    case 'ridge':
      g.fillStyle(0x8b665b,.54).fillEllipse(x,y+3,163,34);
      g.fillStyle(0x99725b).fillRoundedRect(x-67,y-26,132,29,11);
      g.fillStyle(0xbc8e68).fillRoundedRect(x-42,y-50,84,31,10);
      g.fillStyle(0xe4b782).fillRoundedRect(x-33,y-54,67,15,7);
      break;
    case 'log':
      g.fillStyle(0x704f3d,.53).fillEllipse(x,y+5,103,27);
      g.fillStyle(0x99643f).fillRoundedRect(x-44,y-34,88,34,12);
      g.fillStyle(0xc48b58).fillRoundedRect(x-40,y-34,80,15,7);
      g.fillStyle(0xe3b77c).fillEllipse(x+36,y-16,20,30);
      g.lineStyle(2,0xa87348).strokeEllipse(x+36,y-16,11,17);
      break;
    case 'stone':
      g.fillStyle(0x685e57,.45).fillEllipse(x,y+4,86,21);
      g.fillStyle(0x7d897d).fillRoundedRect(x-36,y-30,72,32,14);
      g.fillStyle(0xa6b396).fillEllipse(x-5,y-21,52,17);
      break;
  }
}
