import { chatGroup, chatTitle, CONTEXT_TURNS, type Chat, type ChatMessage, searchChats, turnsForRequest } from '@/lib/assistantChats';
import { quickBadge, quickHint } from '@/lib/quickCook';

const ing = (name_vi: string, role: 'main' | 'side' | 'seasoning' = 'main') => ({ ingredient_id: name_vi, name_vi, role });
const sub = (a: string, b: string) => ({ original: ing(a), substitute_id: b, substitute_name_vi: b, score: 0.8 });

describe('quick cook labels (module A)', () => {
  it('says Đủ đồ, marks substitutes with ↺, and shows a capped percentage otherwise', () => {
    expect(quickBadge({ fully_covered: true, covered_share: 1, substituted: [] })).toBe('Đủ đồ');
    expect(quickBadge({ fully_covered: true, covered_share: 0.96, substituted: [sub('thịt băm', 'thịt lợn xay tươi')] })).toBe('Đủ đồ ↺');
    expect(quickBadge({ fully_covered: false, covered_share: 0.834, substituted: [] })).toBe('83% đồ');
    expect(quickBadge({ fully_covered: false, covered_share: 0.999, substituted: [] })).toBe('99% đồ');
  });

  it('hints the most important missing items, else the substitutions', () => {
    expect(quickHint({ missing: [ing('bắp cải'), ing('hành tím', 'seasoning'), ing('tỏi', 'seasoning')], substituted: [] })).toBe('Thiếu: bắp cải, hành tím +1');
    expect(quickHint({ missing: [], substituted: [sub('thịt băm', 'thịt lợn xay tươi')] })).toBe('Thay: thịt băm → thịt lợn xay tươi');
    expect(quickHint({ missing: [], substituted: [] })).toBeNull();
  });
});

const msg = (role: 'user' | 'assistant', content: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: content,
  role,
  content,
  at: 0,
  ...extra,
});

describe('assistant chats (module B, stored on the device)', () => {
  it('titles a chat from its first message', () => {
    expect(chatTitle('  Tối nay   nấu gì? ')).toBe('Tối nay nấu gì?');
    expect(chatTitle('a'.repeat(80))).toHaveLength(48);
  });

  it('searches titles and messages ignoring accents, newest first', () => {
    const chats: Chat[] = [
      { id: '1', title: 'Canh chua', createdAt: 1, updatedAt: 1, messages: [msg('user', 'Canh chua cá lóc')] },
      { id: '2', title: 'Tối nay nấu gì', createdAt: 2, updatedAt: 5, messages: [msg('assistant', 'Thử Trứng đúc thịt nhé')] },
    ];
    expect(searchChats(chats, '').map((c) => c.id)).toEqual(['2', '1']);
    expect(searchChats(chats, 'trung duc').map((c) => c.id)).toEqual(['2']);
    expect(searchChats(chats, 'CANH').map((c) => c.id)).toEqual(['1']);
    expect(searchChats(chats, 'pizza')).toEqual([]);
  });

  it('groups by day', () => {
    const now = new Date(2026, 11, 13, 12).getTime();
    expect(chatGroup(now - 60_000, now)).toBe('Hôm nay');
    expect(chatGroup(now - 86_400_000, now)).toBe('Hôm qua');
    expect(chatGroup(now - 3 * 86_400_000, now)).toBe('7 ngày trước');
    expect(chatGroup(now - 30 * 86_400_000, now)).toBe('Cũ hơn');
  });

  it('sends recent successful turns, starting with the user', () => {
    const many = Array.from({ length: 50 }, (_, i) => msg(i % 2 ? 'assistant' : 'user', `m${i}`));
    const turns = turnsForRequest([...many, msg('assistant', 'lỗi mạng', { error: true }), msg('user', 'hỏi lại')]);
    expect(turns[0].role).toBe('user');
    expect(turns.length).toBeLessThanOrEqual(CONTEXT_TURNS);
    expect(turns.some((t) => t.content === 'lỗi mạng')).toBe(false);
    expect(turns[turns.length - 1]).toEqual({ role: 'user', content: 'hỏi lại' });
  });
});
