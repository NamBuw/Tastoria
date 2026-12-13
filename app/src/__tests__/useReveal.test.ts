import { closeBold } from '@/lib/useReveal';

describe('closeBold', () => {
  it('closes bold text that is still being written', () => {
    expect(closeBold('Món **Trứng đúc')).toBe('Món **Trứng đúc**');
    expect(closeBold('Món **Trứng đúc thịt*')).toBe('Món **Trứng đúc thịt**');
    expect(closeBold('Món **Trứng đúc thịt**')).toBe('Món **Trứng đúc thịt**');
  });
  it('hides stars that have no text yet', () => {
    expect(closeBold('Món **')).toBe('Món ');
    expect(closeBold('Món *')).toBe('Món ');
  });
});
