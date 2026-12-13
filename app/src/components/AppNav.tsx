import { type Href, usePathname, useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/domain';
import { PANTRY_HREF } from '@/lib/nav';
import { groupLotsByIngredient } from '@/lib/pantryDisplay';
import { useLots } from '@/lib/queries';
import { BADGE_INK, FONT, isCompactRail, RAIL, space, TABLET_MIN, uiScale, useScaled, useTheme, useUiScale } from '@/theme';

import { BowlMark, BrandWordmark } from './Brand';
import { homeHeaderMode, HomeShortcutRow } from './HomeShortcuts';
import { TAB_OWNER } from './tabMotion';

/** The five tabs, in order. Quét sits in the middle as a round red button. */
export const NAV_ITEMS: readonly { name: string; label: string; icon: IconName; testID: string; primary?: boolean }[] = [
  { name: 'bep', label: 'Hôm nay', icon: 'home', testID: 'nav-bep' },
  { name: 'mam', label: 'Nấu ăn', icon: 'pot', testID: 'nav-mam' },
  { name: 'quet-tab', label: 'Quét', icon: 'camera', testID: 'nav-quet', primary: true },
  { name: 'tro-ly', label: 'Trợ lý', icon: 'chat', testID: 'nav-tro-ly' },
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
  const pathname = usePathname();
  // Phone on its side: Hôm nay has no room for its band, so its shortcuts ride in the bar.
  const homeShortcuts = (pathname === '/bep' || pathname === '/') && homeHeaderMode(width, height) === 'bar';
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
        {homeShortcuts ? <HomeShortcutRow layout="stacked" /> : <View style={{ flex: 1 }} />}
        <TopIcon icon="search" label="Tìm món" testID="top-search" onPress={() => router.push('/kham-pha' as Href)} />
        <TopIcon
          icon="bell"
          label={soon ? `Nhắc nhở: ${soon} đồ sắp hỏng trong tủ lạnh` : 'Nhắc nhở: tủ lạnh'}
          testID="top-bell"
          badge={soon}
          onPress={() => router.push(PANTRY_HREF)}
        />
      </View>
    </View>
  );
}

/** What a stack screen passes to its header (the subset this header reads). */
type StackHeaderProps = {
  navigation: { goBack: () => void; canGoBack: () => boolean };
  options: { title?: string };
  back?: { title?: string };
};

/**
 * Plum header for pages pushed over the tabs (Khám phá, Công thức, Đi chợ…). It is drawn by the page
 * itself rather than by iOS, so during the swipe-back it moves with the page as one block: the back
 * button keeps its inset instead of sliding to the edge and the title does not cross-fade.
 */
export function StackHeader({ navigation, options, back }: StackHeaderProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const k = useScaled();
  const bar = topBarHeight(width, height);
  const canBack = Boolean(back) || navigation.canGoBack();
  const title = options.title ?? '';
  return (
    <View testID="stack-header" style={{ backgroundColor: c.brand, paddingTop: insets.top }}>
      <View style={{ height: bar, flexDirection: 'row', alignItems: 'center', paddingLeft: insets.left + k(8), paddingRight: insets.right + k(16) }}>
        {canBack ? (
          <Pressable
            testID="stack-back"
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
            onPress={() => navigation.goBack()}
            hitSlop={8}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 2, height: 44, paddingRight: k(8), opacity: pressed ? 0.6 : 1, zIndex: 1 })}>
            <Icon name="chevron-left" size={26} color={c.onBrand} />
            <Text style={{ ...FONT.semibold, fontSize: k(17), color: c.onBrand }}>Quay lại</Text>
          </Pressable>
        ) : null}
        {title ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', paddingHorizontal: k(112) }]}>
            <Text numberOfLines={1} accessibilityRole="header" style={{ ...FONT.display, fontSize: k(17), color: c.onBrand }}>
              {title}
            </Text>
          </View>
        ) : null}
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
          <Text style={[styles.badgeText, { color: BADGE_INK }]}>{badge > 9 ? '9+' : badge}</Text>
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

/**
 * Rail sizes at 1×. The highlight is a vertical capsule inset evenly from the rail's sides and, for the
 * first and last item, from its round ends (padding = inset), so its curve runs parallel to the rail's.
 * Tablets show labels; a phone on its side has too little height for them and shows icons only.
 * Quét is a larger camera disc without a label on both.
 */
const RAIL_SIZES = {
  regular: { width: 92, pill: { width: 78, height: 100 }, icon: 31, label: 15, disc: 68, labels: true, maxGap: 10, margin: space.xl },
  compact: { width: RAIL.compactWidth, pill: { width: 54, height: 60 }, icon: 25, label: 0, disc: 58, labels: false, maxGap: 14, margin: space.lg },
} as const;
type RailSize = (typeof RAIL_SIZES)[keyof typeof RAIL_SIZES];
/** Highlight behind the current tab on the rail: the brand plum at 11% over the cream capsule. */
const RAIL_ACTIVE_TINT = 'rgba(122, 30, 43, 0.11)';

/** Which rail a window gets: compact on a phone on its side (short window), regular elsewhere. */
export function railSize(height: number): RailSize {
  return isCompactRail(height) ? RAIL_SIZES.compact : RAIL_SIZES.regular;
}

/**
 * Floating vertical menu beside the content column (tablets, web, phones on their side): a capsule
 * with round ends and a soft shadow, centred in the beige area below the app bar with equal room above
 * and below. Everything in it (width, pills, icons, labels) scales together by `m`, shrinking only when
 * the screen is too short; the gaps stay small so the buttons read as one group.
 */
export function NavRail(props: BottomTabBarProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const s = uiScale(width, height);
  const press = useTabPress(props);
  const current = activeTab(props.state.routes[props.state.index]?.name ?? '');
  const size = railSize(height);
  const inset = (size.width - size.pill.width) / 2;
  const items = size.pill.height * 4 + size.disc + 10;
  const room = height - insets.top - topBarHeight(width, height) - size.margin * 2;
  // Tablets may grow the rail a little past 1× (never wider than its footprint, RAIL.width); phones keep the device factor.
  const maxM = size.labels ? RAIL.width / size.width : s;
  const m = Math.max(0.62, Math.min(maxM, (room - 4 * 4) / (items + inset * 2)));
  const gap = Math.max(4, Math.min(Math.round(size.maxGap * m), Math.floor((room - (items + inset * 2) * m) / 4)));
  const railWidth = Math.round(size.width * m);
  return (
    <View pointerEvents="box-none" style={[styles.railDock, { left: RAIL.left + insets.left, top: size.margin, bottom: size.margin }]}>
      <View
        testID="nav-rail"
        accessibilityRole="tablist"
        style={[styles.rail, { width: railWidth, borderRadius: railWidth / 2, paddingVertical: Math.round(inset * m), gap, backgroundColor: c.surfaceCard }]}>
        {NAV_ITEMS.map((item) => (
          <RailButton key={item.name} item={item} active={current === item.name} onPress={() => press(item.name)} size={size} m={m} />
        ))}
      </View>
    </View>
  );
}

/** One rail item: a tab with its capsule highlight, or the Quét camera disc. */
function RailButton({
  item,
  active,
  onPress,
  size,
  m,
}: {
  item: (typeof NAV_ITEMS)[number];
  active: boolean;
  onPress: () => void;
  size: RailSize;
  m: number;
}) {
  const { c } = useTheme();
  const s = useUiScale();
  const spring = useActiveSpring(active);
  const k = (n: number) => Math.round(n * m);
  const icon = (n: number) => Math.round((n * m) / s);
  const common = {
    testID: item.testID,
    accessibilityRole: 'tab' as const,
    accessibilityLabel: item.label,
    accessibilityState: { selected: active },
    onPress,
  };
  if (item.primary) {
    const disc = k(size.disc);
    return (
      <Pressable {...common} style={styles.railItem}>
        {({ pressed }) => (
          <View style={[styles.scanRing, { borderColor: active ? c.espresso : 'transparent', transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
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
              <Icon name={item.icon} color={c.onAccent} size={icon(size.disc * 0.46)} />
            </View>
          </View>
        )}
      </Pressable>
    );
  }
  const w = k(size.pill.width);
  const h = k(size.pill.height);
  const tone = active ? c.brand : c.muted;
  return (
    <Pressable {...common} style={styles.railItem}>
      {({ pressed }) => (
        <View style={[styles.railPill, { width: w, height: h, borderRadius: w / 2, gap: k(3), paddingHorizontal: k(5), transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: w / 2,
                backgroundColor: RAIL_ACTIVE_TINT,
                opacity: spring.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
                transform: [{ scale: spring.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
              },
            ]}
          />
          {pressed && !active ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: w / 2, backgroundColor: c.surfaceAlt }]} /> : null}
          {/* Wrapped so web stacks the icon above the absolutely positioned highlight (bare <svg> is not positioned). */}
          <View>
            <Icon name={item.icon} color={tone} size={icon(size.icon)} />
          </View>
          {size.labels ? (
            <Text
              numberOfLines={1}
              style={[styles.label, { fontSize: Math.round(size.label * m * 2) / 2, lineHeight: k(size.label + 5), color: tone, ...(active ? FONT.bold : FONT.semibold) }]}>
              {item.label}
            </Text>
          ) : null}
        </View>
      )}
    </Pressable>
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
 * One bottom-bar tab. `m` is the device factor. Icons are passed at `m / uiScale` because `Icon` applies
 * the factor.
 */
function NavButton({
  item,
  active,
  onPress,
  m,
}: {
  item: (typeof NAV_ITEMS)[number];
  active: boolean;
  onPress: () => void;
  m: number;
}) {
  const { c } = useTheme();
  const s = useUiScale();
  const spring = useActiveSpring(active);
  const k = (n: number) => Math.round(n * m);
  const icon = (n: number) => Math.round((n * m) / s);
  const label = { fontSize: Math.round(13 * m * 2) / 2, lineHeight: k(17) };
  if (item.primary) {
    const disc = k(52);
    return (
      <Pressable
        testID={item.testID}
        accessibilityRole="tab"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: active }}
        onPress={onPress}
        style={styles.barItem}>
        {({ pressed }) => (
          <>
            <View
              style={[
                styles.scanRing,
                { marginTop: -k(5), borderColor: active ? c.espresso : 'transparent', transform: [{ scale: pressed ? 0.92 : 1 }] },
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
                <Icon name={item.icon} color={c.onAccent} size={icon(24)} />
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
  const pillRadius = k(18);
  const pill = [styles.barPill, { maxWidth: k(72), height: k(62) }];
  return (
    <Pressable
      testID={item.testID}
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={styles.barItem}>
      {({ pressed }) => (
        <View style={[pill, { gap: Math.max(1, k(3)), transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: pillRadius,
                backgroundColor: c.espresso,
                boxShadow: '0px 3px 6px rgba(59, 42, 32, 0.18), 0px 10px 22px rgba(59, 42, 32, 0.32)',
                opacity: spring.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
                transform: [{ scale: spring.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
              },
            ]}
          />
          {pressed && !active ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: pillRadius, backgroundColor: c.surfaceAlt }]} />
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
  railDock: { position: 'absolute', justifyContent: 'center' },
  rail: {
    alignItems: 'center',
    // Floats above the page: a tight contact shadow for the edge plus a wide, soft drop below.
    boxShadow: '0px 2px 8px rgba(59, 42, 32, 0.14), 0px 20px 44px rgba(59, 42, 32, 0.28)',
  },
  railItem: { alignItems: 'center' },
  railPill: { alignItems: 'center', justifyContent: 'center' },
});
