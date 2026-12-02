import { type Href, useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/domain';
import { groupLotsByIngredient } from '@/lib/pantryDisplay';
import { useLots } from '@/lib/queries';
import { FONT, RAIL, space, TABLET_MIN, uiScale, useScaled, useTheme, useUiScale } from '@/theme';

import { BowlMark, BrandWordmark } from './Brand';
import { TAB_OWNER } from './tabMotion';

/** The five tabs, in order. Quét sits in the middle as a round red button. */
export const NAV_ITEMS: readonly { name: string; label: string; icon: IconName; testID: string; primary?: boolean }[] = [
  { name: 'bep', label: 'Hôm nay', icon: 'home', testID: 'nav-bep' },
  { name: 'mam', label: 'Nấu ăn', icon: 'pot', testID: 'nav-mam' },
  { name: 'quet-tab', label: 'Quét', icon: 'camera', testID: 'nav-quet', primary: true },
  { name: 'kho', label: 'Tủ lạnh', icon: 'box', testID: 'nav-kho' },
  { name: 'ho-so', label: 'Hồ sơ', icon: 'user', testID: 'nav-ho-so' },
];

/** Hidden routes light up the tab they belong to. */
export function activeTab(routeName: string): string {
  return TAB_OWNER[routeName] ?? routeName;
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

/**
 * Plum app bar on every tab screen: a large wordmark tucked into the bar's left corner, search
 * (Khám phá) and the reminder bell (Tủ lạnh) in the right corner. It never scrolls with the content.
 */
export function TopBar() {
  const { c } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const k = useScaled();
  const soon = useSoonCount();
  const bar = topBarHeight(width, height);
  const phone = width < TABLET_MIN;
  return (
    <View testID="app-top-bar" style={{ backgroundColor: c.brand, paddingTop: insets.top }}>
      <View
        style={[
          styles.topRow,
          {
            height: bar,
            paddingLeft: insets.left + k(phone ? 20 : 28),
            paddingRight: insets.right + k(phone ? space.sm : space.lg),
          },
        ]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8) }} accessible accessibilityLabel="Mỹ Vị">
          <BowlMark size={Math.round(bar * 0.48)} />
          <BrandWordmark size={Math.round(bar * 0.56)} />
        </View>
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

/**
 * Height of the plum bar (without the status bar): 64 on phones and 72 on tablets at the reference size,
 * scaled by the device factor, and lower on a phone turned sideways where height is scarce.
 */
export function topBarHeight(width: number, height: number): number {
  const s = uiScale(width, height);
  if (height < 500) return Math.round(52 * s);
  return Math.round((width < TABLET_MIN ? 64 : 72) * s);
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
      <Icon name={icon} color={c.onBrand} size={26} />
      {badge ? (
        <View style={[styles.badge, { backgroundColor: c.brandDot, borderColor: c.brand }]}>
          <Text style={[styles.badgeText, { color: c.espresso }]}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

// ---- tab bar (phone) and floating rail (tablet, web, phone on its side) -------------------------

function useTabPress({ state, emitter, navigateToTab }: BottomTabBarProps) {
  return (name: string) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    const focused = state.routes[state.index]?.name === name;
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (!focused && !event.defaultPrevented) {
      // A light tick like the system tab bars; web has no haptics.
      if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
      navigateToTab(route.key);
    }
  };
}

/** Bottom tab bar on upright phones: five items, Quét as a raised red disc in the middle. */
export function BottomNav(props: BottomTabBarProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const s = useUiScale();
  const press = useTabPress(props);
  const current = activeTab(props.state.routes[props.state.index]?.name ?? '');
  return (
    <View
      testID="mobile-bottom-tabs"
      accessibilityRole="tablist"
      style={[
        styles.bar,
        {
          backgroundColor: c.surfaceCard,
          borderTopColor: c.hairline,
          paddingTop: Math.round(space.sm * s),
          paddingBottom: Math.max(insets.bottom, space.sm),
        },
      ]}>
      {NAV_ITEMS.map((item) => (
        <NavButton key={item.name} item={item} active={current === item.name} onPress={() => press(item.name)} m={s} />
      ))}
    </View>
  );
}

/** Natural height of the rail at 1×: padding, four 62-pt pills, the Quét disc with its label, gaps. */
const RAIL_HEIGHT = 9 * 2 + 62 * 4 + 76 + space.sm * 4;

/**
 * Floating vertical menu beside the content column (tablets, web, phones on their side). It is drawn at
 * the device factor and shrinks further when the screen is too short to show it whole.
 */
export function NavRail(props: BottomTabBarProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const s = uiScale(width, height);
  const press = useTabPress(props);
  const current = activeTab(props.state.routes[props.state.index]?.name ?? '');
  const room = height - insets.top - insets.bottom - topBarHeight(width, height) - space.lg * 2;
  const m = Math.max(0.62, Math.min(s, room / RAIL_HEIGHT));
  const top = height < 500 ? space.md : RAIL.top;
  return (
    <View
      testID="nav-rail"
      accessibilityRole="tablist"
      style={[
        styles.rail,
        {
          left: RAIL.left + insets.left,
          top,
          width: RAIL.width,
          paddingVertical: Math.round(9 * m),
          gap: Math.round(space.sm * m),
          backgroundColor: c.surfaceCard,
          borderColor: c.hairline,
        },
      ]}>
      {NAV_ITEMS.map((item) => (
        <NavButton key={item.name} item={item} active={current === item.name} onPress={() => press(item.name)} rail m={m} />
      ))}
    </View>
  );
}

/** 0 → 1 spring that follows `active`: the espresso pill pops in when its tab becomes current. */
function useActiveSpring(active: boolean) {
  const [v] = useState(() => new Animated.Value(active ? 1 : 0));
  useEffect(() => {
    Animated.spring(v, { toValue: active ? 1 : 0, useNativeDriver: Platform.OS !== 'web', speed: 20, bounciness: 8 }).start();
  }, [active, v]);
  return v;
}

/**
 * One tab. `m` is the size multiplier: the device factor in the bottom bar, the device factor capped by
 * the available height in the rail. Icons are passed at `m / uiScale` because `Icon` applies the factor.
 */
function NavButton({
  item,
  active,
  onPress,
  rail,
  m,
}: {
  item: (typeof NAV_ITEMS)[number];
  active: boolean;
  onPress: () => void;
  rail?: boolean;
  m: number;
}) {
  const { c } = useTheme();
  const s = useUiScale();
  const spring = useActiveSpring(active);
  const k = (n: number) => Math.round(n * m);
  const icon = (n: number) => Math.round((n * m) / s);
  const label = { fontSize: Math.round(13 * m * 2) / 2, lineHeight: k(17) };
  if (item.primary) {
    const disc = k(rail ? 48 : 52);
    return (
      <Pressable
        testID={item.testID}
        accessibilityRole="tab"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: active }}
        onPress={onPress}
        style={rail ? [styles.railScan, { paddingVertical: k(space.xs) }] : styles.barItem}>
        {({ pressed }) => (
          <>
            <View
              style={[
                styles.scanRing,
                { marginTop: rail ? 0 : -k(5), borderColor: active ? c.espresso : 'transparent', transform: [{ scale: pressed ? 0.92 : 1 }] },
              ]}>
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
                <Icon name={item.icon} color={c.onAccent} size={icon(rail ? 22 : 24)} />
              </View>
            </View>
            <Text numberOfLines={1} style={[styles.label, label, { color: c.text, ...FONT.bold }]}>
              {item.label}
            </Text>
          </>
        )}
      </Pressable>
    );
  }
  const pill = rail ? [styles.railPill, { width: 66, height: k(62) }] : [styles.barPill, { maxWidth: k(72), height: k(62) }];
  return (
    <Pressable
      testID={item.testID}
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={rail ? styles.railItem : styles.barItem}>
      {({ pressed }) => (
        <View style={[pill, { gap: Math.max(1, k(3)), transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: k(18),
                backgroundColor: c.espresso,
                boxShadow: '0px 3px 6px rgba(59, 42, 32, 0.18), 0px 10px 22px rgba(59, 42, 32, 0.32)',
                opacity: spring.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
                transform: [{ scale: spring.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
              },
            ]}
          />
          {pressed && !active ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: k(18), backgroundColor: c.surfaceAlt }]} />
          ) : null}
          {/* Wrapped so web stacks the icon above the absolutely positioned pill (bare <svg> is not positioned). */}
          <View>
            <Icon name={item.icon} color={active ? c.onEspresso : c.muted} size={icon(24)} />
          </View>
          <Text
            numberOfLines={1}
            style={[styles.label, label, { color: active ? c.onEspresso : c.muted, ...(active ? FONT.bold : FONT.semibold) }]}>
            {item.label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  topIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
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
  badgeText: { ...FONT.bold, fontSize: 10, lineHeight: 12 },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderTopWidth: 1,
    paddingHorizontal: space.xs,
    boxShadow: '0px -2px 6px rgba(59, 42, 32, 0.06), 0px -10px 28px rgba(59, 42, 32, 0.12)',
  },
  barItem: { flex: 1, minWidth: 0, alignItems: 'center' },
  barPill: { width: '100%', borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  scanRing: { borderWidth: 3, borderRadius: 999, padding: 2 },
  label: { textAlign: 'center' },
  rail: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 22,
    alignItems: 'center',
    // Floats above the page: a tight contact shadow for the edge plus a wide, soft drop below.
    boxShadow: '0px 2px 6px rgba(59, 42, 32, 0.12), 0px 18px 40px rgba(59, 42, 32, 0.26)',
  },
  railItem: { alignItems: 'center' },
  railPill: { borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  railScan: { alignItems: 'center', gap: 2 },
});
