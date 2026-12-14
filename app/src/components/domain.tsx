import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Schemas } from '@/api/client';
import { FONT, radius, space, TOUCH, useTheme, useUiScale } from '@/theme';

import { SVG_HIDDEN } from './a11y';
import { recipePhotoFor } from './Brand';
import { RecipePhoto } from './RecipePhoto';
import { T } from './ui';

// ---- freshness ----------------------------------------------------------------------------------

export type Freshness = 'tuoi' | 'dung_som' | 'dung_ngay' | 'kiem_tra' | 'chua_ro';

export const FRESH_LABEL: Record<Freshness, string> = {
  tuoi: 'tươi',
  dung_som: 'nên dùng sớm',
  dung_ngay: 'dùng ngay',
  kiem_tra: 'kiểm tra trước khi dùng',
  chua_ro: 'chưa rõ độ tươi',
};

/** Short badge text, sentence case, as on the pantry and home cards. */
export const BADGE_LABEL: Record<Freshness, string> = {
  tuoi: 'Tươi',
  dung_som: 'Nên dùng sớm',
  dung_ngay: 'Dùng ngay',
  kiem_tra: 'Cần kiểm tra',
  chua_ro: 'Chưa rõ',
};

/** Freshness pill: tinted ground, coloured text; the words carry the status (WCAG 1.4.1). */
export function FreshBadge({
  value,
  small,
  testID = 'fresh-badge',
}: {
  value: Freshness;
  small?: boolean;
  testID?: string;
}) {
  const { c } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.badge,
        {
          backgroundColor: value === 'kiem_tra' || value === 'chua_ro' ? c.surfaceAlt : c.freshSoft[value],
          paddingHorizontal: small ? 10 : 12,
          paddingVertical: small ? 2 : 4,
        },
      ]}
      accessibilityLabel={`Độ tươi: ${FRESH_LABEL[value]}`}>
      <Text style={{ ...FONT.semibold, fontSize: small ? 13 : 14, lineHeight: small ? 18 : 20, color: c.fresh[value], flexShrink: 1 }}>
        {BADGE_LABEL[value]}
      </Text>
    </View>
  );
}

// ---- grams --------------------------------------------------------------------------------------

export function fmtG(min: number, max: number): string {
  const r = (x: number) => (x >= 100 ? Math.round(x / 10) * 10 : Math.round(x));
  const a = Math.max(0, r(min));
  const b = Math.max(a, r(max));
  if (a === 0 && b === 0) return 'Sắp hết';
  if (a === 0) return `Còn ít (≤ ${b} g)`;
  if (a === b) return `${a} g`;
  return `${a}–${b} g`;
}

export const SLOT_LABEL: Record<'man' | 'rau' | 'canh', string> = { man: 'Mặn', rau: 'Rau', canh: 'Canh' };

// ---- tray ---------------------------------------------------------------------------------------

type TrayItem = Pick<Schemas['MealPlanItem'], 'id' | 'slot' | 'recipe_name_vi'>;

/**
 * Editorial 3-dish meal tray (mâm cơm): interactive tactile slots paired with
 * verified food photography when available and clean slot typography otherwise.
 */
export function Tray({
  items,
  bowls,
  size: S = 320,
  onPressItem,
  compact,
}: {
  items: TrayItem[];
  bowls?: number | null;
  size?: number;
  onPressItem?: (it: TrayItem) => void;
  compact?: boolean;
}) {
  const { c } = useTheme();
  const order = { man: 0, rau: 1, canh: 2 } as const;
  const sorted = [...items].sort((a, b) => order[a.slot] - order[b.slot]);

  return (
    <View
      style={{
        width: '100%',
        maxWidth: Math.max(S, 320),
        alignSelf: 'center',
        borderRadius: radius.lg,
        borderWidth: 1.5,
        borderColor: c.border,
        backgroundColor: c.surfaceAlt,
        overflow: 'hidden',
      }}
      accessibilityLabel={`Mâm: ${sorted.map((i) => `${SLOT_LABEL[i.slot]} ${i.recipe_name_vi}`).join(', ')}${bowls ? `, cơm ${fmtBowls(bowls)} bát` : ''}`}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingHorizontal: compact ? space.md : space.lg,
          paddingVertical: space.sm,
          borderBottomWidth: 1,
          borderBottomColor: c.hairline,
          backgroundColor: c.surface,
        }}>
        <T v="label">Mâm cơm {sorted.length} món</T>
        <T v="small" tone="muted" tabular>
          {bowls ? `Cơm ${fmtBowls(bowls)} bát / người` : 'Cơm trắng ăn kèm'}
        </T>
      </View>

      {sorted.map((it, idx) => {
        const hasPhoto = Boolean(recipePhotoFor(it.recipe_name_vi, it.slot));
        const content = (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              paddingHorizontal: compact ? space.md : space.lg,
              paddingVertical: compact ? space.sm : space.md,
              borderTopWidth: idx > 0 ? 1 : 0,
              borderTopColor: c.hairline,
              minHeight: TOUCH,
            }}>
            {hasPhoto ? (
              <RecipePhoto
                name={it.recipe_name_vi}
                slot={it.slot}
                style={{ width: compact ? 44 : 52, height: compact ? 44 : 52, borderRadius: radius.sm, backgroundColor: c.surface }}
                accessibilityLabel={it.recipe_name_vi}
              />
            ) : (
              <View
                style={{
                  width: compact ? 44 : 52,
                  height: compact ? 44 : 52,
                  borderRadius: radius.sm,
                  backgroundColor: c.accentSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <T v="small" tone="accent" style={{ ...FONT.semibold }}>
                  {SLOT_LABEL[it.slot]}
                </T>
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T v="small" tone="accent" style={{ ...FONT.semibold }}>
                Món {SLOT_LABEL[it.slot].toLowerCase()}
              </T>
              <T v={compact ? 'body' : 'title'} numberOfLines={2}>
                {it.recipe_name_vi}
              </T>
            </View>
            {onPressItem ? <Icon name="chevron-right" size={18} color={c.muted} /> : null}
          </View>
        );

        return onPressItem ? (
          <Pressable
            key={it.id}
            testID={`tray-dish-${it.slot}`}
            accessibilityRole="button"
            accessibilityLabel={`${SLOT_LABEL[it.slot]}: ${it.recipe_name_vi}. Chạm để xem, đổi món hoặc xem thiếu gì`}
            onPress={() => onPressItem(it)}
            style={({ pressed }) => ({
              backgroundColor: pressed ? c.surface : 'transparent',
              transform: [{ scale: pressed ? 0.99 : 1 }],
            })}>
            {content}
          </Pressable>
        ) : (
          <View key={it.id}>{content}</View>
        );
      })}
    </View>
  );
}

export function fmtBowls(b: number): string {
  return String(b).replace('.', ',');
}

// ---- kcal range bar -----------------------------------------------------------------------------

/** Calorie range per person against the target (BR-NUT-06); "đang hiệu chỉnh" when the range is not calibrated. */
export function KcalBar({
  low,
  high,
  target,
}: {
  low: number | null;
  high: number | null;
  target: number | null;
}) {
  const { c } = useTheme();
  if (low == null || high == null) {
    return (
      <View style={{ gap: 4 }}>
        <T v="label">Calo mỗi người</T>
        <T tone="muted">Khoảng calo đang hiệu chỉnh (chưa đủ dữ liệu đối chiếu).</T>
      </View>
    );
  }
  const max = Math.max(high, target ?? 0) * 1.25;
  const pct = (x: number) => `${Math.min(100, (x / max) * 100)}%` as const;
  const status =
    target == null ? null : high < target * 0.9 ? 'thấp hơn mục tiêu' : low > target * 1.1 ? 'cao hơn mục tiêu' : 'trong mục tiêu';
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
        <T v="label">Calo mỗi người (xấp xỉ)</T>
        <T v="label" tabular testID="kcal-value">
          {Math.round(low)} đến {Math.round(high)} kcal
        </T>
      </View>
      <View
        style={{ height: 8, borderRadius: radius.sm, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}
        accessibilityLabel={`Khoảng ${Math.round(low)} đến ${Math.round(high)} kcal mỗi người${
          target ? `, mục tiêu bữa ${Math.round(target)} kcal` : ''
        }`}>
        <View
          style={{
            position: 'absolute',
            left: pct(low),
            width: `${Math.max(2, ((high - low) / max) * 100)}%`,
            top: 0,
            bottom: 0,
            backgroundColor: c.accent,
            borderRadius: radius.sm,
          }}
        />
        {target ? (
          <View style={{ position: 'absolute', left: pct(target), top: -2, bottom: -2, width: 2.5, backgroundColor: c.text }} />
        ) : null}
      </View>
      <T v="small" tone="muted">
        {target
          ? `Vạch dọc: mục tiêu bữa ${Math.round(target)} kcal, ${status}`
          : 'Chưa có mục tiêu năng lượng. Đặt trong Cài đặt › Hồ sơ.'}
      </T>
    </View>
  );
}

// ---- icons (clean monoline stroke paths: 24x24 viewBox, strokeWidth 1.8) -----------------------

export type IconName =
  | 'home'
  | 'box'
  | 'tray'
  | 'cart'
  | 'book'
  | 'gear'
  | 'camera'
  | 'bag'
  | 'clock'
  | 'check'
  | 'close'
  | 'plus'
  | 'minus'
  | 'arrow-right'
  | 'arrow-left'
  | 'arrow-up-right'
  | 'arrow-up'
  | 'chevron-left'
  | 'chevron-right'
  | 'compass'
  | 'shield'
  | 'sliders'
  | 'search'
  | 'trash'
  | 'edit'
  | 'eye'
  | 'eye-off'
  | 'flame'
  | 'menu'
  | 'alert-triangle'
  | 'bell'
  | 'user'
  | 'pot'
  | 'mail'
  | 'lock'
  | 'lock-check'
  | 'chevron-down'
  | 'chevron-up'
  | 'list'
  | 'note'
  | 'leaf'
  | 'fish'
  | 'egg'
  | 'meat'
  | 'carrot'
  | 'refresh'
  | 'chat'
  | 'sidebar'
  | 'send'
  | 'sparkle';

/** Uppercases the first character cleanly for Vietnamese display labels. */
export function capitalizeVi(text: string): string {
  const s = text.trim();
  if (!s) return '';
  return s.charAt(0).toLocaleUpperCase('vi-VN') + s.slice(1);
}

/** Picks a matching culinary monoline icon for a Vietnamese pantry ingredient or food group. */
export function ingredientIcon(name: string, foodGroupCode?: string | null): IconName {
  const cleaned = name
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const hay = cleaned ? ` ${cleaned} ` : '';
  const has = (...terms: string[]) => terms.some((t) => hay.includes(` ${t} `));
  const fg = (foodGroupCode ?? '').trim().toLowerCase();

  if (fg === 'trung') return 'egg';
  if (fg === 'ca' || fg === 'hai_san') return 'fish';
  if (fg === 'thit' || fg === 'gia_cam') return 'meat';
  if (fg === 'dau_do') return has('đậu phụ', 'đậu hũ', 'tàu hũ') ? 'meat' : 'pot';
  if (fg === 'rau_la' || fg === 'rau_thom') return 'leaf';
  if (fg === 'rau_cu_qua' || fg === 'cu_khoai' || fg === 'nam') return 'carrot';
  if (fg === 'trai_cay' || fg === 'sua' || fg === 'ngu_coc' || fg === 'hat' || fg === 'gia_vi' || fg === 'dau_mo' || fg === 'gia_vi_dong_vat' || fg === 'do_an_vat') {
    return 'pot';
  }

  if (has('trứng', 'trứng gà', 'trứng vịt', 'trứng cút') && !has('trứng cá', 'mì trứng', 'đậu trứng')) return 'egg';
  if (has('cá', 'tôm', 'cua', 'mực', 'ngao', 'nghêu', 'sò', 'ốc', 'hàu', 'tép') && !has('mì tôm')) return 'fish';
  if (has('thịt', 'gà', 'vịt', 'bò', 'heo', 'lợn', 'sườn', 'ba chỉ', 'giò', 'chả', 'đậu phụ', 'đậu hũ') && !has('đậu gà')) {
    return 'meat';
  }
  if (has('cà rốt', 'khoai', 'bí', 'su hào', 'cà chua', 'dưa', 'hành tím', 'tỏi', 'gừng', 'nấm', 'ớt', 'củ') && !has('tỏi gà', 'sầu riêng')) {
    return 'carrot';
  }
  if (has('rau', 'cải', 'hành lá', 'hẹ', 'húng', 'ngò', 'xà lách', 'muống', 'ngót', 'mồng tơi', 'dền')) {
    return 'leaf';
  }
  return 'pot';
}

export { SVG_HIDDEN };

export function Icon({ name, color, size: base = 24 }: { name: IconName; color: string; size?: number }) {
  const s = Math.round(base * useUiScale());
  const p = { stroke: color, strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={s} height={s} viewBox="0 0 24 24" {...SVG_HIDDEN}>
      {name === 'home' && <Path {...p} d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />}
      {name === 'box' && <Path {...p} d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 10h16M8 6.5v1M8 13v2" />}
      {name === 'tray' && <Path {...p} d="M3 13a9 9 0 0 1 18 0M4 13h16M10 4.5a2 2 0 0 1 4 0M6 17h12" />}
      {name === 'cart' && <Path {...p} d="M4 5h2l2 10h10l2-7H7M10 19.5a.5.5 0 1 0 0 .01M17 19.5a.5.5 0 1 0 0 .01" />}
      {name === 'book' && <Path {...p} d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10M9 8h5" />}
      {name === 'gear' && (
        <Path
          {...p}
          d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        />
      )}
      {name === 'camera' && <Path {...p} d="M4 8h3l2-3h6l2 3h3v11H4zM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />}
      {name === 'bag' && <Path {...p} d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2" />}
      {name === 'clock' && <Path {...p} d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2" />}
      {name === 'check' && <Path {...p} d="M5 12.5l5 5 9-10" />}
      {name === 'close' && <Path {...p} d="M6 6l12 12M18 6l-12 12" />}
      {name === 'plus' && <Path {...p} d="M12 5v14M5 12h14" />}
      {name === 'minus' && <Path {...p} d="M5 12h14" />}
      {name === 'arrow-right' && <Path {...p} d="M5 12h14M13 6l6 6-6 6" />}
      {name === 'arrow-left' && <Path {...p} d="M19 12H5M11 6l-6 6 6 6" />}
      {name === 'arrow-up' && <Path {...p} d="M12 19V5M6 11l6-6 6 6" />}
      {name === 'arrow-up-right' && <Path {...p} d="M7 17L17 7M9 7h8v8" />}
      {name === 'chevron-left' && <Path {...p} d="M15 6l-6 6 6 6" />}
      {name === 'chevron-right' && <Path {...p} d="M9 6l6 6-6 6" />}
      {name === 'chevron-down' && <Path {...p} d="M6 9l6 6 6-6" />}
      {name === 'chevron-up' && <Path {...p} d="M6 15l6-6 6 6" />}
      {name === 'note' && <Path {...p} d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5" />}
      {name === 'chat' && <Path {...p} d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4.5 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" />}
      {name === 'sidebar' && <Path {...p} d="M4.5 4.5h15a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM9.5 4.5v15M6 8h1.5M6 11h1.5" />}
      {name === 'send' && <Path {...p} d="M4 12l16-8-6 16-2.5-6.5zM11.5 13.5L20 4" />}
      {name === 'sparkle' && <Path {...p} d="M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8zM18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />}
      {name === 'list' && <Path {...p} d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />}
      {name === 'compass' && <Path {...p} d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5.5-5.5 2 2-5.5z" />}
      {name === 'shield' && <Path {...p} d="M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V6z" />}
      {name === 'sliders' && <Path {...p} d="M4 7h16M4 17h16M9 4v6M15 14v6" />}
      {name === 'search' && <Path {...p} d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4" />}
      {name === 'trash' && <Path {...p} d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />}
      {name === 'edit' && <Path {...p} d="M4 20h4l10-10-4-4L4 16v4zM13.5 6.5l4 4" />}
      {name === 'eye' && <Path {...p} d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z" />}
      {name === 'eye-off' && (
        <Path
          {...p}
          d="M3 3l18 18M10.6 10.6a2.8 2.8 0 0 0 3.8 3.8M9.9 5.3A9.7 9.7 0 0 1 12 5c6 0 9.5 7 9.5 7a16.4 16.4 0 0 1-3.2 4.2M6.2 7.2A16.7 16.7 0 0 0 2.5 12s3.5 7 9.5 7a9.7 9.7 0 0 0 4.3-1"
        />
      )}
      {name === 'flame' && (
        <Path {...p} d="M12 3s5 4.2 5 9.5a5 5 0 1 1-10 0c0-2.4 1.1-4.3 2.3-5.8.2 1.8 1.2 2.8 2.2 2.8 0-2.7.5-4.8.5-6.5z" />
      )}
      {name === 'menu' && <Path {...p} d="M4 7h16M4 12h16M4 17h16" />}
      {name === 'alert-triangle' && <Path {...p} d="M12 4L3 19h18zM12 10v4M12 16.8h.01" />}
      {name === 'bell' && <Path {...p} d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 1.5h-15zM10 20.5a2.2 2.2 0 0 0 4 0" />}
      {name === 'user' && <Path {...p} d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0" />}
      {name === 'pot' && <Path {...p} d="M4 9.5h16M5.5 9.5v4a5 5 0 0 0 5 5h3a5 5 0 0 0 5-5v-4M3 12h2.5M18.5 12H21M12 5.5V7M10.5 5.5h3" />}
      {name === 'mail' && <Path {...p} d="M4.5 6h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 7l8 6 8-6" />}
      {name === 'lock' && <Path {...p} d="M7 11h10a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />}
      {name === 'lock-check' && (
        <Path {...p} d="M7 11h10a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M9.8 15.4l1.6 1.6 2.9-3" />
      )}
      {name === 'leaf' && <Path {...p} d="M6 20C6 12 11 6 19 4c0 8-5 14-13 16zM6 20l8-9" />}
      {name === 'fish' && <Path {...p} d="M3 12c3.5-4.5 9-5.5 14-2l4-3v10l-4-3c-5 3.5-10.5 2.5-14-2zM14.5 10.5h.01" />}
      {name === 'egg' && <Path {...p} d="M12 3.5c-4 0-6.5 5.2-6.5 9.8a6.5 6.5 0 0 0 13 0c0-4.6-2.5-9.8-6.5-9.8z" />}
      {name === 'meat' && <Path {...p} d="M6.5 17.5a3.5 3.5 0 0 1 0-5L12 7a4.5 4.5 0 1 1 6.4 6.4l-5.5 5.5a3.5 3.5 0 0 1-5 0zM15.2 10.2h.01" />}
      {name === 'carrot' && <Path {...p} d="M16.5 7.5a3.8 3.8 0 0 1 0 5.4L8 20l-4-4 7.1-8.5a3.8 3.8 0 0 1 5.4 0zM15.5 6.5v-3M17.5 8.5h3M17 7l2.5-2.5" />}
      {name === 'refresh' && <Path {...p} d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5" />}
    </Svg>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, alignSelf: 'flex-start', maxWidth: '100%', flexShrink: 1 },
});
