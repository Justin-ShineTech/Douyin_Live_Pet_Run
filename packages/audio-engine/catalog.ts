// Fixed, original Mandarin lines only. Never pass user nicknames or comments to synthesis.
export const VOICE_LINES = {
  preview:'早上好！欢迎来到晨光森林跑团。',
  join:'欢迎新伙伴，跟着队伍一起出发吧！',
  scarf:'谢谢这份心意，薄荷围巾已经换好啦！',
  scarf_display:'谢谢这份心意，展示区的薄荷围巾亮起来啦！',
  cheer:'收到温暖的加油，大家一起向前！',
  start:'森林伙伴们，准备好，我们出发啦！',
  grove:'晨光林径顺利通过，下一站是蘑菇溪谷！',
  creek:'穿过溪谷啦，向着琥珀山野继续前进！',
  ridge:'翻过山野啦，前面是萤光水晶洞！',
  cavern:'走出水晶洞，云端花原就在前面！',
  finish:'五个区域全部完成！辛苦啦，每一位森林伙伴！',
} as const;
export type VoiceClip = keyof typeof VOICE_LINES;
export const isVoiceClip = (v:unknown):v is VoiceClip => typeof v==='string'&&Object.hasOwn(VOICE_LINES,v);
export type VoiceIntent={id:string;clip:VoiceClip;round:number;createdAt:number;priority:number;test:true};
export function effectClip(effects:readonly string[]):VoiceClip|undefined {
  if(effects.includes('equip_scarf'))return 'scarf';
  if(effects.includes('guest_scarf'))return 'scarf_display';
  if(effects.includes('cheer_bloom')||effects.includes('guest_cheer'))return 'cheer';
  if(effects.includes('join_leaf'))return 'join';
}
export function progressClip(lap:number):VoiceClip|undefined {
  return (['grove','creek','ridge','cavern','finish'] as const)[lap-1];
}
export const priorityFor=(clip:VoiceClip)=>clip==='finish'?4:clip==='scarf'||clip==='scarf_display'||clip==='cheer'?3:clip==='join'||clip==='start'?2:1;
