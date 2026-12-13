import type { Schemas } from '@/api/client';

type QuickItem = Schemas['QuickCookItem'];

/** "Đủ đồ", "Đủ đồ ↺" (nhờ đồ thay) or "N% đồ" — the share is IDF-weighted, substitutes count by their score. */
export function quickBadge(it: Pick<QuickItem, 'fully_covered' | 'covered_share' | 'substituted'>): string {
  if (it.fully_covered) return it.substituted.length ? 'Đủ đồ ↺' : 'Đủ đồ';
  return `${Math.max(1, Math.min(99, Math.round(it.covered_share * 100)))}% đồ`;
}

/** One short line under the dish name: what is missing, else what stands in for what. */
export function quickHint(it: Pick<QuickItem, 'missing' | 'substituted'>): string | null {
  if (it.missing.length) {
    const names = it.missing.slice(0, 2).map((m) => m.name_vi);
    return `Thiếu: ${names.join(', ')}${it.missing.length > 2 ? ` +${it.missing.length - 2}` : ''}`;
  }
  if (it.substituted.length) return `Thay: ${it.substituted.map((s) => `${s.original.name_vi} → ${s.substitute_name_vi}`).join(', ')}`;
  return null;
}
