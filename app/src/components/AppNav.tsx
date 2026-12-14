import { type Href, useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/auth/session';
import { Icon, type IconName } from '@/components/domain';
import { PANTRY_HREF } from '@/lib/nav';
import { groupLotsByIngredient } from '@/lib/pantryDisplay';
import { useLots } from '@/lib/queries';
import { FONT, isCompactRail, RAIL, space, TABLET_MIN, uiScale, useScaled, useTheme, useUiScale } from '@/theme';

import { BowlMark, BrandWordmark } from './Brand';
import { TAB_OWNER } from './tabMotion';

/** The five tabs, in order. Quét sits in the middle as a balanced terracotta action button. */
export const NAV_ITEMS: readonly { name: string; label: string; icon: IconName; testID: string; primary?: boolean }[] = [
  { name: 'bep', label: 'Hôm nay', icon: 'home', testID: 'nav-bep' },
  { name: 'mam', label: 'Nấu ăn', icon: 'pot', testID: 'nav-mam' },
  { name: 'quet-tab', label: 'Quét', icon: 'camera', testID: 'nav-quet', primary: true },
  { name: 'tro-ly', label: 'Trợ lý', icon: 'chat', testID: 'nav-tro-ly' },
  { name: 'ho-so', label: 'Nhật ký', icon: 'book', testID: 'nav-ho-so' },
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
 * Airy cream-canvas app bar on every tab screen: BowlMark + "Mỹ Vị." on the left,
 * Search (Khám phá), Fridge reminder bell (Tủ lạnh), and Profile avatar (Hồ sơ & cài đặt) on the right.
 */
export function TopBar() {
  const { c } = useTheme();
  const router = useRouter();
  const { user } = useSession();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const k = useScaled();
  const soon = useSoonCount();
  const bar = topBarHeight(width, height);
  const phone = width < TABLET_MIN;
  const email = user?.email?.trim() ?? '';
  const initial = email ? email[0].toUpperCase() : '';
  const pillSize = k(38);

  return (
    <View
      testID="app-top-bar"
      style={{
        backgroundColor: c.bg,
        paddingTop: insets.top,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: c.hairline,
      }}>
      <View
        style={[
          styles.topRow,
          {
            height: bar,
            paddingLeft: insets.left + k(phone ? 16 : 28),
            paddingRight: insets.right + k(phone ? 16 : 24),
            gap: k(8),
          },
        ]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(7) }} accessible accessibilityLabel="Mỹ Vị">
          <BowlMark size={k(22)} color={c.accent} />
          <BrandWordmark size={k(23)} color={c.text} dotColor={c.accent} />
        </View>
        <View style={{ flex: 1 }} />
        <TopPillIcon icon="search" label="Tìm món" testID="top-search" onPress={() => router.push('/kham-pha' as Href)} size={pillSize} />
        <TopPillIcon
          icon="bell"
          label={soon ? `Nhắc nhở: ${soon} đồ sắp hỏng trong tủ lạnh` : 'Nhắc nhở: tủ lạnh'}
          testID="top-bell"
          badge={soon}
          onPress={() => router.push(PANTRY_HREF)}
          size={pillSize}
        />
        <Pressable
          testID="top-profile"
          accessibilityRole="button"
          accessibilityLabel="Hồ sơ và cài đặt"
          onPress={() => router.push('/cai-dat' as Href)}
          hitSlop={6}
          style={({ pressed }) => ({
            width: pillSize,
            height: pillSize,
            borderRadius: 999,
            backgroundColor: c.espresso,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.78 : 1,
          })}>
          {initial ? (
            <Text maxFontSizeMultiplier={1.15} style={{ ...FONT.bold, fontSize: k(14), lineHeight: k(18), color: c.onEspresso }}>{initial}</Text>
          ) : (
            <Icon name="user" color={c.onEspresso} size={17} />
          )}
        </Pressable>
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
 * Light airy header for pages pushed over the tabs (Khám phá, Công thức, Đi chợ, Cài đặt…).
 * Drawn by the page itself so swipe-back moves it cleanly as one block.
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
    <View
      testID="stack-header"
      style={{
        backgroundColor: c.bg,
        paddingTop: insets.top,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: c.hairline,
      }}>
      <View style={{ height: bar, flexDirection: 'row', alignItems: 'center', paddingLeft: insets.left + k(8), paddingRight: insets.right + k(16) }}>
        {canBack ? (
          <Pressable
            testID="stack-back"
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
            onPress={() => navigation.goBack()}
            hitSlop={8}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 2, height: 44, paddingRight: k(8), opacity: pressed ? 0.6 : 1, zIndex: 1 })}>
            <Icon name="chevron-left" size={24} color={c.text} />
            <Text style={{ ...FONT.semibold, fontSize: k(15), lineHeight: k(20), color: c.text }}>Quay lại</Text>
          </Pressable>
        ) : null}
        {title ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', paddingHorizontal: k(112) }]}>
            <Text numberOfLines={1} accessibilityRole="header" style={{ ...FONT.semibold, fontSize: k(17), lineHeight: k(22), color: c.text }}>
              {title}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Height of the airy app bar (without status bar): 54 on phones, 62 on tablets, 48 in short landscape.
 */
export function topBarHeight(width: number, height: number): number {
  const s = uiScale(width, height);
  if (height < 500) return Math.round(48 * s);
  return Math.round((width < TABLET_MIN ? 54 : 62) * s);
}

function TopPillIcon({
  icon,
  label,
  onPress,
  testID,
  badge,
  size,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  testID: string;
  badge?: number;
  size: number;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: 999,
        backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
        borderWidth: 1,
        borderColor: c.hairline,
        alignItems: 'center',
        justifyContent: 'center',
      })}>
      <Icon name={icon} color={c.text} size={18} />
      {badge ? (
        <View style={[styles.badge, { backgroundColor: c.accent, borderColor: c.bg }]}>
          <Text maxFontSizeMultiplier={1.15} style={[styles.badgeText, { color: c.onAccent }]}>{badge > 9 ? '9+' : badge}</Text>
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
      if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
      navigateToTab(route.key);
    }
  };
}

/** Bottom tab bar on upright phones: light elevated bar with clean accent pills and balanced center Quét action. */
export function BottomNav(props: BottomTabBarProps) {
  const { c, scheme } = useTheme();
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
          paddingTop: Math.round(6 * s),
          paddingBottom: Math.max(insets.bottom, Math.round(8 * s)),
          boxShadow: scheme === 'light' ? '0px -2px 10px rgba(28, 25, 23, 0.05)' : 'none',
        },
      ]}>
      {NAV_ITEMS.map((item) => (
        <NavButton key={item.name} item={item} active={current === item.name} onPress={() => press(item.name)} m={s} />
      ))}
    </View>
  );
}

const RAIL_SIZES = {
  regular: { width: 92, pill: { width: 78, height: 100 }, icon: 28, label: 14, disc: 64, labels: true, maxGap: 10, margin: space.xl },
  compact: { width: RAIL.compactWidth, pill: { width: 54, height: 60 }, icon: 24, label: 0, disc: 56, labels: false, maxGap: 14, margin: space.lg },
} as const;
type RailSize = (typeof RAIL_SIZES)[keyof typeof RAIL_SIZES];

/** Which rail a window gets: compact on a phone on its side (short window), regular elsewhere. */
export function railSize(height: number): RailSize {
  return isCompactRail(height) ? RAIL_SIZES.compact : RAIL_SIZES.regular;
}

/**
 * Floating vertical menu beside the content column (tablets, web, phones on their side).
 */
export function NavRail(props: BottomTabBarProps) {
  const { c, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const s = uiScale(width, height);
  const press = useTabPress(props);
  const current = activeTab(props.state.routes[props.state.index]?.name ?? '');
  const size = railSize(height);
  const inset = (size.width - size.pill.width) / 2;
  const items = size.pill.height * 4 + size.disc + 10;
  const room = height - insets.top - topBarHeight(width, height) - size.margin * 2;
  const maxM = size.labels ? RAIL.width / size.width : s;
  const m = Math.max(0.62, Math.min(maxM, (room - 4 * 4) / (items + inset * 2)));
  const gap = Math.max(4, Math.min(Math.round(size.maxGap * m), Math.floor((room - (items + inset * 2) * m) / 4)));
  const railWidth = Math.round(size.width * m);
  return (
    <View pointerEvents="box-none" style={[styles.railDock, { left: RAIL.left + insets.left, top: size.margin, bottom: size.margin }]}>
      <View
        testID="nav-rail"
        accessibilityRole="tablist"
        style={[
          styles.rail,
          {
            width: railWidth,
            borderRadius: railWidth / 2,
            paddingVertical: Math.round(inset * m),
            gap,
            backgroundColor: c.surfaceCard,
            borderWidth: 1,
            borderColor: c.hairline,
            boxShadow: scheme === 'light' ? '0px 8px 24px rgba(59, 42, 32, 0.14)' : 'none',
          },
        ]}>
        {NAV_ITEMS.map((item) => (
          <RailButton key={item.name} item={item} active={current === item.name} onPress={() => press(item.name)} size={size} m={m} />
        ))}
      </View>
    </View>
  );
}

/** One rail item: a tab with its subtle accent capsule highlight, or the Quét camera disc. */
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
  const { c, scheme } = useTheme();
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
      <Pressable {...common} style={({ pressed }) => [styles.railItem, { opacity: pressed ? 0.85 : 1 }]}>
        <View
          style={{
            width: disc,
            height: disc,
            borderRadius: k(18),
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: c.accent,
            borderWidth: active ? 2 : 0,
            borderColor: active ? c.espresso : 'transparent',
            boxShadow: scheme === 'light' ? '0px 4px 12px rgba(181, 56, 39, 0.28)' : 'none',
          }}>
          <Icon name={item.icon} color={c.onAccent} size={icon(size.disc * 0.44)} />
        </View>
      </Pressable>
    );
  }
  const w = k(size.pill.width);
  const h = k(size.pill.height);
  const tone = active ? c.accent : c.muted;
  return (
    <Pressable {...common} style={({ pressed }) => [styles.railItem, { opacity: pressed ? 0.75 : 1 }]}>
      <View style={[styles.railPill, { width: w, height: h, borderRadius: w / 2, gap: k(4), paddingHorizontal: k(5) }]}>
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: w / 2,
              backgroundColor: c.accentSoft,
              opacity: spring.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
              transform: [{ scale: spring.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
            },
          ]}
        />
        <View>
          <Icon name={item.icon} color={tone} size={icon(size.icon)} />
        </View>
        {size.labels ? (
          <Text
            numberOfLines={1}
            style={[styles.label, { fontSize: k(size.label), lineHeight: k(size.label + 4), color: tone, ...(active ? FONT.semibold : FONT.medium) }]}>
            {item.label}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** 0 → 1 spring that follows `active` smoothly without heavy bounce. */
function useActiveSpring(active: boolean) {
  const [v] = useState(() => new Animated.Value(active ? 1 : 0));
  useEffect(() => {
    Animated.timing(v, { toValue: active ? 1 : 0, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [active, v]);
  return v;
}

/** One bottom-bar tab on portrait phone: slim accent pill around icon + concise BeVietnamPro label. */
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
  const { c, scheme } = useTheme();
  const s = useUiScale();
  const k = (n: number) => Math.round(n * m);
  const icon = (n: number) => Math.round((n * m) / s);
  const labelStyle = { fontSize: k(11), lineHeight: k(14) };

  if (item.primary) {
    return (
      <Pressable
        testID={item.testID}
        accessibilityRole="tab"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: active }}
        onPress={onPress}
        style={({ pressed }) => [styles.barItem, { minHeight: 48, opacity: pressed ? 0.84 : 1 }]}>
        <View
          style={{
            width: k(48),
            height: k(32),
            borderRadius: k(12),
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: active && scheme === 'light' ? c.accentDisplay : c.accent,
            boxShadow: scheme === 'light' ? '0px 4px 10px rgba(181, 56, 39, 0.24)' : 'none',
          }}>
          <Icon name={item.icon} color={c.onAccent} size={icon(19)} />
        </View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
          maxFontSizeMultiplier={1.15}
          style={[styles.label, labelStyle, { marginTop: k(4), color: active ? c.accent : c.text, ...FONT.semibold }]}>
          {item.label}
        </Text>
      </Pressable>
    );
  }

  const tone = active ? c.accent : c.muted;
  return (
    <Pressable
      testID={item.testID}
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [styles.barItem, { minHeight: 48, opacity: pressed ? 0.72 : 1 }]}>
      <View
        style={{
          width: k(48),
          height: k(32),
          borderRadius: k(16),
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: active ? c.accentSoft : 'transparent',
        }}>
        <Icon name={item.icon} color={tone} size={icon(20)} />
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.82}
        maxFontSizeMultiplier={1.15}
        style={[styles.label, labelStyle, { marginTop: k(4), color: tone, ...(active ? FONT.semibold : FONT.medium) }]}>
        {item.label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center' },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { ...FONT.bold, fontSize: 10, lineHeight: 12, fontVariant: ['tabular-nums'] },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.xs,
  },
  barItem: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', paddingVertical: 2 },
  label: { textAlign: 'center' },
  railDock: { position: 'absolute', justifyContent: 'center' },
  rail: { alignItems: 'center' },
  railItem: { alignItems: 'center' },
  railPill: { alignItems: 'center', justifyContent: 'center' },
});
