export type EventType = 'JOIN' | 'COMMENT' | 'LIKE' | 'FOLLOW' | 'GIFT';
export const PETS={fox:'狐狸',rabbit:'兔子',cloud:'云朵'} as const;
export type PetSkin=keyof typeof PETS;
export const petCommand=(text:string|undefined)=> (Object.keys(PETS) as PetSkin[]).find(skin=>PETS[skin]===text);
export interface MockEvent {
  eventId: string;
  roomId: string;
  source: 'mock';
  test: true;
  occurredAt: number;
  type: EventType;
  user: {id: string; nickname: string};
  gift?: {id: string; quantity: number};
  comment?: {text: string};
  like?: {quantity: number};
}
export const GIFT_RULES: Record<string, { effectId: string; outfitId?: string }> = {
  mock_scarf: { effectId: 'equip_scarf', outfitId: 'scarf_mint' },
  mock_cheer: { effectId: 'cheer_bloom' }
};
const validId = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_:-]{1,100}$/.test(v);
const validQty = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0 && Number(v) <= 1000;
export function isRoomId(v: unknown): v is string { return validId(v); }
export function safeNickname(input: unknown): string {
  if (typeof input !== 'string') return '新朋友';
  const s = input.normalize('NFKC').replace(/[\p{Cc}\p{Cf}<>]/gu, '').replace(/\s+/g,' ').trim();
  // Test-only conservative filter; production needs platform-authorized moderation.
  if (!s || /https?:\/\/|www\.|\d{7,}|[\u0000-\u001f]/iu.test(s)) return '新朋友';
  return [...s].slice(0,16).join('');
}
export function parseMockEvent(input: unknown): MockEvent {
  if (!input || typeof input !== 'object') throw new Error('无效事件');
  const v = input as Partial<MockEvent>;
  if (v.source !== 'mock' || v.test !== true || !validId(v.eventId) || !validId(v.roomId)) throw new Error('仅接受明确标记的合法 Mock 事件');
  if (!Number.isSafeInteger(v.occurredAt) || Number(v.occurredAt) < 0) throw new Error('无效时间');
  if (!v.user || !validId(v.user.id) || !['JOIN','COMMENT','LIKE','FOLLOW','GIFT'].includes(String(v.type))) throw new Error('无效用户或事件类型');
  const result: MockEvent = {source:'mock',test:true,eventId:v.eventId,roomId:v.roomId,occurredAt:Number(v.occurredAt),type:v.type!,user:{id:v.user.id,nickname:safeNickname(v.user.nickname)}};
  if (v.type === 'GIFT') {
    if (!v.gift || !validId(v.gift.id) || !Object.hasOwn(GIFT_RULES,v.gift.id) || !validQty(v.gift.quantity)) throw new Error('未知模拟礼物或无效数量');
    result.gift={id:v.gift.id,quantity:v.gift.quantity};
  }
  if (v.type === 'COMMENT') {
    if (typeof v.comment?.text !== 'string' || v.comment.text.length>100) throw new Error('无效弹幕');
    result.comment={text:v.comment.text.trim()};
  }
  if (v.type === 'LIKE') {
    if (!validQty(v.like?.quantity)) throw new Error('无效点赞数量');
    result.like={quantity:v.like!.quantity};
  }
  return result;
}
