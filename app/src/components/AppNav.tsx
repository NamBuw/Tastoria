import { type Href, useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/domain';
import { groupLotsByIngredient } from '@/lib/pantryDisplay';
import { useLots } from '@/lib/queries';
import { contentColumn, font, RAIL, space, TABLET_MIN, useTheme } from '@/theme';

import { BrandWordmark } from './Brand';

/** The five tabs, in order. Quét sits in the middle as a round red button. */
export const NAV_ITEMS: readonly { name: string; label: string; icon: IconName; testID: string; primary?: boolean }[] = [
  { name: 'bep', label: 'Hôm nay', icon: 'home', testID: 'nav-bep' },
  { name: 'mam', label: 'Nấu ăn', icon: 'pot', testID: 'nav-mam' },
  { name: 'quet-tab', label: 'Quét', icon: 'camera', testID: 'nav-quet', primary: true },
  { name: 'kho', label: 'Tủ lạnh', icon: 'box', testID: 'nav-kho' },
  { name: 'ho-so', label: 'Hồ sơ', icon: 'user', testID: 'nav-ho-so' },
];

/** Hidden routes light up the tab they belong to. */
const OWNER: Record<string, string> = { 'nhat-ky': 'ho-so', 'di-cho': 'kho' };

export function activeTab(routeName: string): string {
  return OWNER[routeName] ?? routeName;
}

export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return '***';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

// ---- top bar ------------------------------------------------------------------------------------

/** Number of grouped pantry items that should be used today or soon. */
function useSoonCount(): number {
  const lots = useLots();
  return useMemo(
    () =>
      groupLotsByIngredient(lots.data?.items ?? []).filter((g) => g.freshness_label === 'dung_ngay' || g.freshness_label === 'dung_som')
        .length,
    [lots.data],
  );
}

/** Plum app bar on every tab screen: wordmark, search (Khám phá) and the reminder bell (Tủ lạnh). */
export function TopBar() {
  const { c } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const soon = useSoonCount();
  const col = contentColumn(width, false);
  const phone = width < TABLET_MIN;
  return (
    <View testID="app-top-bar" style={{ backgroundColor: c.brand, paddingTop: insets.top }}>
      <View
        style={[
          styles.topRow,
          { paddingLeft: phone ? space.xl : col.left, paddingRight: phone ? space.md : col.right - space.sm },
        ]}>
        <BrandWordmark size={phone ? 30 : 28} />
        <View style={{ flex: 1 }} />
        <TopIcon icon="search" label="Tìm món" testID="top-search" onPress={() => router.push('/kham-pha' as Href)} />
        <TopIcon
          icon="bell"
          label={soon ? `Nhắc nhở: ${soon} đồ sắp hỏng trong tủ lạnh` : 'Nhắc nhở: tủ lạnh'}
          testID="top-bell"
          badge={soon}
          onPress={() => router.push('/kho')}
        />
      </View>
    </View>
  );
}

function TopIcon({
  icon,
  label,
  onPress,
  testID,
  badge,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  testID: string;
  badge?: number;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.topIcon, { opacity: pressed ? 0.7 : 1 }]}>
      <Icon name={icon} color={c.onBrand} size={24} />
      {badge ? (
        <View style={[styles.badge, { backgroundColor: c.brandDot, borderColor: c.brand }]}>
          <Text style={[styles.badgeText, { color: c.espresso }]}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

// ---- tab bar (phone) and floating rail (tablet, web) ----------------------------------------------

function useTabPress({ state, emitter, navigateToTab }: BottomTabBarProps) {
  return (name: string) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    const focused = state.routes[state.index]?.name === name;
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (!focused && !event.defaultPrevented) navigateToTab(route.key);
  };
}

/** Bottom tab bar on phones (<TABLET_MIN): five items, Quét as a raised red disc in the middle. */
export function BottomNav(props: BottomTabBarProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const press = useTabPress(props);
  const current = activeTab(props.state.routes[props.state.index]?.name ?? '');
  return (
    <View
      testID="mobile-bottom-tabs"
      accessibilityRole="tablist"
      style={[
        styles.bar,
        { backgroundColor: c.surfaceCard, borderTopColor: c.hairline, paddingBottom: Math.max(insets.bottom, space.sm) },
      ]}>
      {NAV_ITEMS.map((item) => (
        <NavButton key={item.name} item={item} active={current === item.name} onPress={() => press(item.name)} />
      ))}
    </View>
  );
}

/** Floating vertical menu on tablet and web (≥TABLET_MIN), beside the content column. */
export function NavRail(props: BottomTabBarProps) {
  const { c } = useTheme();
  const press = useTabPress(props);
  const current = activeTab(props.state.routes[props.state.index]?.name ?? '');
  return (
    <View
      testID="nav-rail"
      accessibilityRole="tablist"
      style={[
        styles.rail,
        {
          left: RAIL.left,
          top: RAIL.top,
          width: RAIL.width,
          backgroundColor: c.surfaceCard,
          borderColor: c.hairline,
        },
      ]}>
      {NAV_ITEMS.map((item) => (
        <NavButton key={item.name} item={item} active={current === item.name} onPress={() => press(item.name)} rail />
      ))}
    </View>
  );
}

function NavButton({
  item,
  active,
  onPress,
  rail,
}: {
  item: (typeof NAV_ITEMS)[number];
  active: boolean;
  onPress: () => void;
  rail?: boolean;
}) {
  const { c } = useTheme();
  if (item.primary) {
    const disc = rail ? 48 : 52;
    return (
      <Pressable
        testID={item.testID}
        accessibilityRole="tab"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: active }}
        onPress={onPress}
        style={rail ? styles.railScan : styles.barItem}>
        {({ pressed }) => (
          <>
            <View style={[styles.scanRing, { borderColor: active ? c.espresso : 'transparent' }]}>
              <View
                style={{
                  width: disc,
                  height: disc,
                  borderRadius: disc / 2,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: pressed ? c.accentDisplay : c.accent,
                  boxShadow: '0px 6px 14px rgba(181, 56, 39, 0.32)',
                }}>
                <Icon name={item.icon} color={c.onAccent} size={rail ? 22 : 24} />
              </View>
            </View>
            <Text numberOfLines={1} style={[styles.label, { color: c.text, fontFamily: font.bold }]}>
              {item.label}
            </Text>
          </>
        )}
      </Pressable>
    );
  }
  return (
    <Pressable
      testID={item.testID}
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={rail ? styles.railItem : styles.barItem}>
      {({ pressed }) => (
        <View
          style={[
            rail ? styles.railPill : styles.barPill,
            {
              backgroundColor: active ? c.espresso : pressed ? c.surfaceAlt : 'transparent',
              boxShadow: active ? '0px 6px 14px rgba(59, 42, 32, 0.22)' : undefined,
            },
          ]}>
          <Icon name={item.icon} color={active ? c.onEspresso : c.muted} size={24} />
          <Text
            numberOfLines={1}
            style={[styles.label, { color: active ? c.onEspresso : c.muted, fontFamily: active ? font.bold : font.semibold }]}>
            {item.label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topRow: { height: 56, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  topIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 5,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: font.bold, fontSize: 10, lineHeight: 12 },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderTopWidth: 1,
    paddingTop: space.sm,
    paddingHorizontal: space.xs,
  },
  barItem: { flex: 1, minWidth: 0, alignItems: 'center' },
  barPill: {
    width: '100%',
    maxWidth: 72,
    height: 62,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 2,
  },
  scanRing: { borderWidth: 3, borderRadius: 999, padding: 2, marginTop: -5 },
  label: { fontSize: 13, lineHeight: 17, textAlign: 'center' },
  rail: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 22,
    paddingVertical: 9,
    alignItems: 'center',
    gap: space.sm,
    boxShadow: '0px 10px 24px rgba(59, 42, 32, 0.14)',
  },
  railItem: { alignItems: 'center' },
  railPill: {
    width: 66,
    height: 62,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  railScan: { alignItems: 'center', paddingVertical: space.xs, gap: 2 },
});
