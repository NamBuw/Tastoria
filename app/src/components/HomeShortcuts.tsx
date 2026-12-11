import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useShoppingItems } from '@/lib/queries';
import { BADGE_INK, FONT, useScaled, useTheme } from '@/theme';

import { Icon, type IconName } from './domain';

type Shortcut = { icon: IconName; label: string; testID: string; onPress: () => void; badge?: number };

/** The four Hôm nay shortcuts: log a meal, quick cook, stock-take, shopping (with its open count). */
export function useHomeShortcuts(): Shortcut[] {
  const router = useRouter();
  const shopping = useShoppingItems();
  const shopCount = (shopping.data?.items ?? []).filter((x) => x.status === 'open').length;
  return [
    { icon: 'note', label: 'Ghi bữa', testID: 'home-scan-calorie', onPress: () => router.push({ pathname: '/quet', params: { tab: 'calorie' } }) },
    { icon: 'pot', label: 'Nấu nhanh', testID: 'home-quick-cook', onPress: () => router.push('/mam') },
    { icon: 'sliders', label: 'Kiểm kê', testID: 'home-scan-fridge', onPress: () => router.push({ pathname: '/quet', params: { mode: 'fridge' } }) },
    { icon: 'cart', label: 'Đi chợ', testID: 'home-shopping', badge: shopCount, onPress: () => router.push('/di-cho') },
  ];
}

/** Phone on its side: too short for a band under the app bar. */
export function isShortLandscape(width: number, height: number): boolean {
  return width > height && height < 500;
}

export type HomeHeaderMode = 'band' | 'bar';

/**
 * Where Hôm nay puts its date and shortcuts. `band`: a plum band under the app bar (phones upright,
 * tablets either way). `bar`: shortcuts in the app bar and the date as a line above the content, for
 * a phone on its side, which has no height to spare.
 */
export function homeHeaderMode(width: number, height: number): HomeHeaderMode {
  return isShortLandscape(width, height) ? 'bar' : 'band';
}

/** `band`: tablet band. `bandCompact`: upright phone band, a size smaller so the band stays short. `stacked`: app bar. */
type Layout = 'band' | 'bandCompact' | 'stacked';

/**
 * The shortcuts in one row. `band` / `bandCompact`: icon over label, spread across the plum band.
 * `stacked`: small icon over a small label, for the app bar.
 */
export function HomeShortcutRow({ layout }: { layout: Layout }) {
  const items = useHomeShortcuts();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', flex: layout === 'stacked' ? 1 : undefined, justifyContent: 'center' }}>
      {items.map((it) => (
        <ShortcutButton key={it.testID} {...it} layout={layout} />
      ))}
    </View>
  );
}

function ShortcutButton({ icon, label, onPress, testID, badge, layout }: Shortcut & { layout: Layout }) {
  const { c } = useTheme();
  const k = useScaled();
  const iconSize = layout === 'band' ? 28 : layout === 'bandCompact' ? 24 : 22;
  const glyph = (
    <View>
      <Icon name={icon} size={iconSize} color="#FFFFFF" />
      {badge ? (
        <View style={[styles.badge, { backgroundColor: c.brandDot, borderColor: c.brand }]}>
          <Text style={{ ...FONT.bold, fontSize: 10, lineHeight: 12, color: BADGE_INK }}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </View>
  );
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}: ${badge}` : label}
      onPress={onPress}
      style={({ pressed }) => [
        layout !== 'stacked'
          ? { flex: 1, minWidth: 0, alignItems: 'center', gap: k(layout === 'band' ? 8 : 6), paddingVertical: k(4) }
          : { alignItems: 'center', gap: 2, paddingHorizontal: k(12), minWidth: k(72) },
        { opacity: pressed ? 0.7 : 1 },
      ]}>
      {glyph}
      <Text numberOfLines={1} style={{ ...FONT.semibold, fontSize: layout === 'band' ? k(14) : layout === 'bandCompact' ? k(13) : Math.round(k(11.5)), color: '#FFFFFF' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', top: -6, right: -10, minWidth: 18, height: 18, borderRadius: 9, borderWidth: 2, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center' },
});
