import { useContext, useEffect, useId, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONT, NavRailContext, radius, SHADOW, space, TABLET_MIN, TOUCH, TYPE, useContentColumn, useLayout, useTheme, useUiScale } from '@/theme';

import { Icon } from './domain';
import { TabEnter, TabMotionContext } from './tabMotion';

// ---- text ---------------------------------------------------------------------------------------

type Variant = 'body' | 'small' | 'label' | 'title' | 'h1' | 'h2' | 'huge';
const VARIANTS: Record<Variant, TextStyle> = {
  small: { ...TYPE.small, ...FONT.regular },
  body: { ...TYPE.body, ...FONT.regular },
  label: { fontSize: TYPE.body.fontSize, lineHeight: 21, ...FONT.semibold },
  title: { ...TYPE.title, ...FONT.semibold, letterSpacing: -0.2 },
  h2: { ...TYPE.h2, ...FONT.display, letterSpacing: -0.2 },
  h1: { fontSize: 24, lineHeight: 31, ...FONT.display, letterSpacing: -0.3 },
  huge: { ...TYPE.h1, ...FONT.display, letterSpacing: -0.4 },
};

/**
 * Text style scaled by the device factor (see `uiScale`): whole-pixel font size and line height
 * so Android rendering stays sharp across every phone and tablet size.
 */
function scaleText(style: StyleProp<TextStyle>, s: number): TextStyle {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  if (s === 1) return flat;
  return {
    ...flat,
    ...(typeof flat.fontSize === 'number' ? { fontSize: Math.round(flat.fontSize * s) } : null),
    ...(typeof flat.lineHeight === 'number' ? { lineHeight: Math.round(flat.lineHeight * s) } : null),
  };
}

type Tone =
  | 'text'
  | 'muted'
  | 'accent'
  | 'danger'
  | 'onAccent'
  | 'herb'
  | 'onEditorial'
  | 'onLime'
  | 'onStory'
  | 'onStoryMuted'
  | 'info'
  | 'warn';

export function T({
  v = 'body',
  tone = 'text',
  tabular,
  'aria-level': ariaLevel,
  style,
  ...p
}: TextProps & { v?: Variant; tone?: Tone; tabular?: boolean; 'aria-level'?: 1 | 2 | 3 | 4 | 5 | 6 }) {
  const { c } = useTheme();
  const s = useUiScale();
  const isHeader = p.accessibilityRole === 'header';
  const defaultLevel = isHeader ? (v === 'h1' || v === 'huge' ? 1 : v === 'h2' ? 2 : 3) : undefined;
  const level = ariaLevel ?? defaultLevel;
  const webAria = Platform.OS === 'web' && level ? ({ 'aria-level': level } as object) : undefined;
  return (
    <Text
      {...p}
      {...webAria}
      style={scaleText([VARIANTS[v], { color: c[tone] }, tabular ? { fontVariant: ['tabular-nums'] } : null, style], s)}
    />
  );
}

// ---- layout -------------------------------------------------------------------------------------

export function Screen({
  children,
  scroll = true,
  footer,
  header,
  testID,
  scrollKey,
}: {
  children: ReactNode;
  /** Fixed block above the scrolling content (it never scrolls away). */
  header?: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  testID?: string;
  scrollKey?: string;
  /** Kept for call sites; every screen now uses the same column (max 680 on tablet and web). */
  variant?: 'workspace' | 'focused';
}) {
  const { c } = useTheme();
  const col = useContentColumn();
  const s = useUiScale();
  const motion = useContext(TabMotionContext);
  const rail = useContext(NavRailContext);
  const insets = useSafeAreaInsets();
  // Under the bottom tab bar the bar already clears the home indicator; elsewhere the clearance goes
  // inside the scroll content so it moves with the page instead of standing still as a strip.
  const bottomInset = motion && !rail ? 0 : insets.bottom;
  const gutters = { paddingLeft: col.left, paddingRight: col.right };
  const inner = (
    <View testID="screen-inner" style={[styles.inner, { gap: Math.round(space.lg * s) }, !scroll ? { flex: 1 } : null]}>
      {children}
    </View>
  );
  const page = (
    <>
      {header}
      {scroll ? (
        <ScrollView
          key={scrollKey}
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: Math.round(space.lg * s), paddingBottom: Math.round(space.xxl * s) + (footer ? 0 : bottomInset) },
            gutters,
          ]}
          keyboardShouldPersistTaps="handled">
          {inner}
        </ScrollView>
      ) : (
        // Lists scroll themselves and pad their own end; the frame adds no fixed strip at the bottom.
        <View style={[{ flex: 1, paddingTop: Math.round(space.lg * s), paddingBottom: footer ? 0 : bottomInset }, gutters]}>{inner}</View>
      )}
      {footer ? (
        <View style={[styles.footer, { backgroundColor: c.surface, borderTopColor: c.hairline, paddingBottom: space.md + bottomInset }, gutters]}>
          <View style={styles.footerInner}>{footer}</View>
        </View>
      ) : null}
    </>
  );
  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }} testID={testID}>
      {motion ? <TabEnter>{page}</TabEnter> : page}
    </View>
  );
}

/**
 * Two blocks side by side on landscape tablets and wide windows (see `isWideLayout`), stacked
 * otherwise. `split` is the flex ratio of the two columns.
 */
export function Columns({
  left,
  right,
  split = [1, 1],
  testID,
  wide,
}: {
  left: ReactNode;
  right: ReactNode;
  split?: readonly [number, number];
  testID?: string;
  /** Override the automatic choice (side by side in landscape from tablet width, stacked otherwise). */
  wide?: boolean;
}) {
  const { isWide } = useLayout();
  const win = useWindowDimensions();
  // Any landscape window from tablet width up (a phone on its side too) has room for two columns.
  const landscape = win.width > win.height && win.width >= TABLET_MIN;
  if (!(wide ?? (isWide || landscape))) {
    if (!left && !right) return null;
    return (
      <View testID={testID} style={{ gap: space.lg }}>
        {left}
        {right}
      </View>
    );
  }
  return (
    <View testID={testID} style={{ flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' }}>
      <View style={{ flex: split[0], minWidth: 0, gap: space.xl }}>{left}</View>
      <View style={{ flex: split[1], minWidth: 0, gap: space.xl }}>{right}</View>
    </View>
  );
}

export function Card({
  children,
  style,
  testID,
  variant = 'default',
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  variant?: 'default' | 'ledger';
}) {
  const { c, scheme } = useTheme();
  const s = useUiScale();
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        {
          padding: Math.round(space.lg * s),
          backgroundColor: c.surfaceCard,
          borderColor: variant === 'ledger' ? c.border : c.hairline,
          borderWidth: variant === 'ledger' ? 1.5 : 1,
          boxShadow: scheme === 'light' ? SHADOW.card : 'none',
        },
        style,
      ]}>
      {children}
    </View>
  );
}

/**
 * Clean elevated card container for meal summary or nutrition highlights.
 */
export function BroadsheetLedgerFrame({
  title,
  rightText,
  accentTone = 'herb',
  testID,
  style,
  innerStyle,
  children,
}: {
  title?: string;
  rightText?: string;
  accentTone?: 'herb' | 'accent' | 'border';
  testID?: string;
  style?: StyleProp<ViewStyle>;
  innerStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { c } = useTheme();
  const titleColor = accentTone === 'herb' ? c.herb : accentTone === 'accent' ? c.accent : c.text;
  return (
    <View
      testID={testID}
      style={[
        {
          borderWidth: 1,
          borderColor: c.hairline,
          borderRadius: radius.lg,
          backgroundColor: c.surfaceCard,
          overflow: 'hidden',
        },
        style,
      ]}>
      <View
        style={[
          {
            padding: space.lg,
            gap: space.md,
          },
          innerStyle,
        ]}>
        {title ? (
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              borderBottomWidth: 1,
              borderBottomColor: c.hairline,
              paddingBottom: space.sm,
              gap: space.sm,
            }}>
            <T
              v="h2"
              accessibilityRole="header"
              style={{ color: titleColor, ...FONT.semibold, flexShrink: 1 }}>
              {title}
            </T>
            {rightText ? (
              <T v="small" tone="accent" tabular style={{ flexShrink: 0, ...FONT.semibold }}>
                {rightText}
              </T>
            ) : null}
          </View>
        ) : null}
        {children}
      </View>
    </View>
  );
}

export function Row({ children, style, gap = space.sm }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ gap: space.md }}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', minHeight: 32 }}>
        <T v="h2" accessibilityRole="header" style={{ flexShrink: 1, ...FONT.semibold, fontSize: 19, lineHeight: 26, letterSpacing: -0.2 }}>
          {title}
        </T>
        {right}
      </Row>
      {children}
    </View>
  );
}

// ---- buttons ------------------------------------------------------------------------------------

type BtnKind = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  kind = 'primary',
  big,
  compact,
  loading,
  disabled,
  icon,
  iconRight,
  sub,
  testID,
  style,
  labelStyle,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  kind?: BtnKind;
  big?: boolean;
  compact?: boolean;
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
  sub?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
}) {
  const { c, scheme } = useTheme();
  const s = useUiScale();
  const k = (n: number) => Math.round(n * s);
  const off = disabled || loading;
  const bg =
    off && (kind === 'primary' || kind === 'danger')
      ? c.surfaceAlt
      : kind === 'primary'
        ? c.accent
        : kind === 'danger'
          ? c.danger
          : kind === 'secondary'
            ? c.surfaceCard
            : 'transparent';
  const fg =
    off && (kind === 'primary' || kind === 'danger')
      ? c.muted
      : kind === 'primary' || kind === 'danger'
        ? c.onAccent
        : kind === 'secondary'
          ? c.text
          : c.accent;
  const border =
    off && (kind === 'primary' || kind === 'danger')
      ? c.hairline
      : kind === 'secondary'
        ? c.border
        : 'transparent';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      hitSlop={compact ? { top: 5, bottom: 5, left: 4, right: 4 } : undefined}
      style={({ pressed }) => [
        styles.btn,
        { minHeight: k(TOUCH), paddingHorizontal: k(space.lg) },
        big && styles.btnBig,
        big && { minHeight: k(68) },
        compact && { minHeight: k(38), borderRadius: k(12), paddingHorizontal: k(space.md), paddingVertical: 6 },
        {
          backgroundColor:
            pressed && !off && kind === 'primary'
              ? scheme === 'light'
                ? c.accentDisplay
                : c.accent
              : pressed && !off && kind === 'secondary'
                ? c.surfaceAlt
                : bg,
          borderColor: border,
          opacity:
            off && kind === 'secondary'
              ? 0.55
              : pressed && !off && (kind === 'ghost' || kind === 'danger' || (kind === 'primary' && scheme === 'dark'))
                ? 0.78
                : 1,
        },
        style,
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : icon}
      <View style={{ alignItems: big && icon ? 'flex-start' : 'center', flexShrink: 1, minWidth: 0 }}>
        <Text
          maxFontSizeMultiplier={1.25}
          style={[
            scaleText(
              [
                big ? VARIANTS.title : VARIANTS.label,
                {
                  color: fg,
                  textAlign: 'center',
                  flexShrink: 1,
                  ...FONT.semibold,
                  ...(big ? null : { fontSize: compact ? TYPE.small.fontSize : TYPE.body.fontSize, lineHeight: compact ? TYPE.small.lineHeight : 20 }),
                },
              ],
              s,
            ),
            labelStyle,
          ]}>
          {label}
        </Text>
        {sub ? <Text style={scaleText([VARIANTS.small, { color: fg }], s)}>{sub}</Text> : null}
      </View>
      {!loading ? iconRight : null}
    </Pressable>
  );
}

export function LinkButton({ label, onPress, testID }: { label: string; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const s = useUiScale();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      onPress={onPress}
      style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.xs }}>
      <Text style={scaleText([VARIANTS.label, { color: c.accent }], s)}>{label}</Text>
    </Pressable>
  );
}

// ---- chips --------------------------------------------------------------------------------------

export function Chip({
  label,
  selected,
  onPress,
  left,
  testID,
  disabled,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  left?: ReactNode;
  testID?: string;
  disabled?: boolean;
}) {
  const { c } = useTheme();
  const s = useUiScale();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled || !onPress}
      hitSlop={4}
      accessibilityRole={onPress ? (selected === undefined ? 'button' : 'checkbox') : undefined}
      accessibilityState={selected === undefined ? undefined : { checked: selected, disabled }}
      style={({ pressed }) => [
        styles.chip,
        {
          minHeight: Math.round(38 * s),
          paddingHorizontal: Math.round(14 * s),
          backgroundColor: selected ? c.accentSoft : pressed ? c.surfaceAlt : c.surfaceCard,
          borderColor: selected ? c.accent : c.hairline,
          borderWidth: 1,
          opacity: disabled ? 0.5 : pressed ? 0.88 : 1,
        },
      ]}>
      {selected ? <Icon name="check" size={15} color={c.accent} /> : null}
      {left}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
        style={scaleText(
          [
            TYPE.small,
            selected ? FONT.semibold : FONT.medium,
            { color: selected ? c.accent : c.text, flexShrink: 1 },
          ],
          s,
        )}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Segmented<V extends string | number | boolean | null>({
  options,
  value,
  onChange,
  label,
  column,
  children,
}: {
  options: readonly (readonly [V, string])[];
  value: V | undefined;
  onChange: (v: V) => void;
  label?: string;
  column?: number;
  children?: ReactNode;
}) {
  const radios = options.map(([v, l]) => <Radio key={String(v)} label={l} selected={value === v} onPress={() => onChange(v)} />);
  return (
    <View style={{ gap: space.xs }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {label ? <T v="label">{label}</T> : null}
      {column === undefined ? <Row>{radios}</Row> : <View style={{ gap: column }}>{radios}</View>}
      {children}
    </View>
  );
}

export function Radio({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const s = useUiScale();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      style={({ pressed }) => [
        styles.radio,
        { backgroundColor: selected ? c.accentSoft : pressed ? c.surfaceAlt : c.surfaceCard, borderColor: selected ? c.accent : c.hairline },
      ]}>
      <View style={[styles.radioDot, { borderColor: selected ? c.accent : c.border }]}>
        {selected ? <View style={[styles.radioInner, { backgroundColor: c.accent }]} /> : null}
      </View>
      <Text style={scaleText([selected ? VARIANTS.label : VARIANTS.body, { color: c.text, flexShrink: 1 }], s)}>{label}</Text>
    </Pressable>
  );
}

export function UnderlineTabs<V extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly (readonly [V, string, string?])[];
  value: V;
  onChange: (v: V) => void;
  label?: string;
}) {
  const { c } = useTheme();
  const s = useUiScale();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        borderBottomWidth: 1,
        borderBottomColor: c.hairline,
        gap: space.lg,
      }}>
      {options.map(([v, lbl, tid]) => {
        const active = value === v;
        return (
          <Pressable
            key={v}
            testID={tid}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(v)}
            style={({ pressed }) => ({
              minHeight: 44,
              justifyContent: 'center',
              paddingVertical: space.sm,
              paddingHorizontal: 2,
              borderBottomWidth: 2,
              borderBottomColor: active ? c.accent : 'transparent',
              marginBottom: -1,
              opacity: pressed ? 0.75 : 1,
            })}>
            <Text style={scaleText([active ? VARIANTS.label : VARIANTS.body, { color: active ? c.text : c.muted }], s)}>
              {lbl}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Two or three equal pills in a cream track; the chosen one is filled espresso (Hồ sơ, Quét). */
export function PillTabs<V extends string>({
  options,
  value,
  onChange,
  label,
  tone = 'espresso',
}: {
  options: readonly (readonly [V, string, string?])[];
  value: V;
  onChange: (v: V) => void;
  label?: string;
  tone?: 'espresso' | 'accent';
}) {
  const { c } = useTheme();
  const s = useUiScale();
  const fill = tone === 'accent' ? c.accent : c.espresso;
  const activeFg = tone === 'accent' ? c.onAccent : c.onEspresso;
  const [trackW, setTrackW] = useState(0);
  const activeIdx = Math.max(
    0,
    options.findIndex(([v]) => v === value),
  );
  const [slide] = useState(() => new Animated.Value(activeIdx));

  useEffect(() => {
    const anim = Animated.timing(slide, {
      toValue: activeIdx,
      duration: reduceMotion.current ? 0 : 190,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    anim.start();
    return () => anim.stop();
  }, [activeIdx, slide]);

  const useSliding = tone !== 'accent' && trackW > 0 && options.length > 1;
  const segW = useSliding ? (trackW - 8 - (options.length - 1) * 4) / options.length : 0;

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
      style={{
        flexDirection: 'row',
        padding: 4,
        gap: 4,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: c.hairline,
        backgroundColor: c.surfaceAlt,
      }}>
      {useSliding ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 4,
            bottom: 4,
            left: 4,
            width: segW,
            borderRadius: 10,
            backgroundColor: fill,
            transform: [
              {
                translateX: slide.interpolate({
                  inputRange: options.map((_, idx) => idx),
                  outputRange: options.map((_, idx) => idx * (segW + 4)),
                }),
              },
            ],
          }}
        />
      ) : null}
      {options.map(([v, lbl, tid]) => {
        const active = value === v;
        return (
          <Pressable
            key={v}
            testID={tid}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (v !== value && Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
              onChange(v);
            }}
            hitSlop={4}
            style={({ pressed }) => ({
              // Espresso pills split the track evenly; red ones size to their words so none is cut off.
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: tone === 'accent' ? 'auto' : 0,
              minWidth: 0,
              minHeight: Math.round(40 * s),
              paddingHorizontal: tone === 'accent' ? space.md : space.sm,
              borderRadius: 10,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: active ? (useSliding ? 'transparent' : fill) : pressed ? c.surfaceCard : 'transparent',
            })}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
              maxFontSizeMultiplier={1.15}
              style={scaleText(
                [TYPE.small, active ? FONT.semibold : FONT.medium, { color: active ? activeFg : c.muted, textAlign: 'center' }],
                s,
              )}>
              {lbl}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function HairlineSegmented<V extends string | number>({
  options,
  value,
  onChange,
  label,
  testID,
  disabled,
}: {
  options: readonly (readonly [V, string])[];
  value: V;
  onChange: (v: V) => void;
  label?: string;
  testID?: string;
  disabled?: boolean;
}) {
  const { c } = useTheme();
  const s = useUiScale();
  return (
    <View style={{ gap: space.xs, opacity: disabled ? 0.6 : 1 }}>
      {label ? <T v="small" tone="muted">{label}</T> : null}
      <View
        testID={testID}
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={{
          flexDirection: 'row',
          borderWidth: 1,
          borderColor: c.hairline,
          borderRadius: radius.md,
          overflow: 'hidden',
          backgroundColor: c.surfaceCard,
        }}>
        {options.map(([v, lbl], idx) => {
          const active = value === v;
          return (
            <Pressable
              key={String(v)}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityState={{ selected: active, checked: active, disabled }}
              onPress={() => onChange(v)}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 44,
                paddingHorizontal: space.sm,
                alignItems: 'center',
                justifyContent: 'center',
                borderLeftWidth: idx > 0 ? 1 : 0,
                borderLeftColor: c.hairline,
                backgroundColor: active ? c.accentSoft : pressed && !disabled ? c.surfaceAlt : c.surfaceCard,
              })}>
              <Text
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                maxFontSizeMultiplier={1.15}
                style={scaleText(
                  [
                    TYPE.small,
                    active ? FONT.semibold : FONT.medium,
                    { color: active ? c.accent : c.text, textAlign: 'center', fontVariant: ['tabular-nums'] },
                  ],
                  s,
                )}>
                {lbl}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function ReceiptCheckRow({
  label,
  rightText,
  checked,
  onPress,
  testID,
  first,
}: {
  label: string;
  rightText: string;
  checked: boolean;
  onPress: () => void;
  testID?: string;
  first?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: space.sm,
        paddingVertical: space.xs,
        paddingHorizontal: space.xs,
        borderTopWidth: first ? 1 : 0,
        borderBottomWidth: 1,
        borderColor: c.hairline,
        backgroundColor: checked ? c.accentSoft : pressed ? c.surfaceAlt : 'transparent',
      })}>
      <Row gap={space.sm} style={{ flex: 1, minWidth: 0, flexWrap: 'nowrap' }}>
        <View
          style={{
            width: 18,
            height: 18,
            borderRadius: radius.sm,
            borderWidth: 1.5,
            borderColor: checked ? c.accent : c.border,
            backgroundColor: checked ? c.accent : c.surface,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          {checked ? <Icon name="check" size={12} color={c.onAccent} /> : null}
        </View>
        <Text style={[checked ? VARIANTS.label : VARIANTS.body, { color: c.text, flexShrink: 1 }]}>
          {label}
        </Text>
      </Row>
      <Text style={[VARIANTS.label, { color: checked ? c.accent : c.muted, fontVariant: ['tabular-nums'] }]}>
        {rightText}
      </Text>
    </Pressable>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  sub,
  testID,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  sub?: ReactNode;
  testID?: string;
  disabled?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      testID={testID}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      style={{
        flexDirection: 'row',
        gap: space.md,
        minHeight: TOUCH,
        alignItems: 'flex-start',
        paddingVertical: space.sm,
        opacity: disabled ? 0.55 : 1,
      }}>
      <View
        style={[
          styles.box,
          { borderColor: checked ? c.accent : c.border, backgroundColor: checked ? c.accent : c.surface },
        ]}>
        {checked ? <Icon name="check" size={16} color={c.onAccent} /> : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="label">{label}</T>
        {sub}
      </View>
    </Pressable>
  );
}

// ---- inputs -------------------------------------------------------------------------------------

export function Field({
  label,
  error,
  hint,
  style,
  onFocus,
  onBlur,
  ...p
}: TextInputProps & { label: string; error?: string; hint?: string }) {
  const { c } = useTheme();
  const s = useUiScale();
  const labelId = useId();
  const [focused, setFocused] = useState(false);
  const webReset = Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as unknown as TextStyle) : null;
  return (
    <View style={{ gap: space.xs }}>
      <T v="small" nativeID={labelId} style={FONT.semibold}>
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        aria-labelledby={labelId}
        placeholderTextColor={c.muted}
        {...p}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          {
            minHeight: Math.round(48 * s),
            fontSize: Math.round(TYPE.body.fontSize * s),
            lineHeight: Math.round(20 * s),
            borderColor: error ? c.danger : focused ? c.focus : c.inputLine,
            borderWidth: error || focused ? 1.5 : 1,
            color: c.text,
            backgroundColor: c.surfaceCard,
          },
          webReset,
          style,
        ]}
      />
      {hint && !error ? <T v="small" tone="muted">{hint}</T> : null}
      {error ? (
        <T v="small" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </T>
      ) : null}
    </View>
  );
}

export function Stepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
  hideLabel,
  format,
  testID,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  label: string;
  /** Keep the label for screen readers only. */
  hideLabel?: boolean;
  format?: (v: number) => string;
  testID?: string;
}) {
  const { c } = useTheme();
  const s = useUiScale();
  const btnSize = Math.round(42 * s);
  const btn = (kind: 'plus' | 'minus', next: number, a11y: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      disabled={next < min || next > max}
      onPress={() => {
        if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
        onChange(next);
      }}
      hitSlop={5}
      testID={testID ? `${testID}-${kind}` : undefined}
      style={({ pressed }) => [
        styles.stepBtn,
        {
          width: btnSize,
          height: btnSize,
          borderColor: c.hairline,
          backgroundColor: pressed ? c.surfaceCard : c.surfaceAlt,
          opacity: next < min || next > max ? 0.4 : 1,
        },
      ]}>
      <Icon name={kind} size={18} color={c.text} />
    </Pressable>
  );
  return (
    <View style={{ gap: space.xs }}>
      {hideLabel ? null : <T v="label">{label}</T>}
      <Row gap={space.sm} style={{ flexWrap: 'nowrap' }}>
        {btn('minus', value - step, `Giảm ${label.toLowerCase()}`)}
        <T v="title" tabular maxFontSizeMultiplier={1.2} style={{ ...FONT.bold, minWidth: 36, textAlign: 'center' }} accessibilityLiveRegion="polite">
          {format ? format(value) : value}
        </T>
        {btn('plus', value + step, `Tăng ${label.toLowerCase()}`)}
      </Row>
    </View>
  );
}

// ---- states -------------------------------------------------------------------------------------

export function Loading({ label = 'Đang tải…', rows = 2 }: { label?: string; rows?: number }) {
  return (
    <View style={{ gap: space.sm }} accessibilityLiveRegion="polite" accessibilityLabel={label} accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={68} />
      ))}
      <T v="small" tone="muted">
        {label}
      </T>
    </View>
  );
}

export function Skeleton({ height = 16, width = '100%', r = radius.md }: { height?: number; width?: number | `${number}%`; r?: number }) {
  const { c } = useTheme();
  const [o] = useState(() => new Animated.Value(0.55));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(o, { toValue: 0.55, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    if (!reduceMotion.current) loop.start();
    return () => loop.stop();
  }, [o]);
  return <Animated.View style={{ height, width, borderRadius: r, backgroundColor: c.surfaceAlt, opacity: o }} />;
}

const reduceMotion = { current: false as boolean | null };
AccessibilityInfo?.isReduceMotionEnabled?.().then((v) => (reduceMotion.current = v)).catch(() => undefined);

export function Rise({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const [v] = useState(() => new Animated.Value(reduceMotion.current ? 1 : 0));
  useEffect(() => {
    if (reduceMotion.current) return;
    const anim = Animated.timing(v, {
      toValue: 1,
      duration: 300,
      delay,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: Platform.OS !== 'web',
    });
    anim.start();
    return () => anim.stop();
  }, [v, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { c } = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={[styles.card, { backgroundColor: c.dangerSoft, borderColor: c.danger, gap: space.sm }]}>
      <Row gap={space.sm} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <View style={{ paddingTop: 2 }}>
          <Icon name="alert-triangle" size={18} color={c.danger} />
        </View>
        <T style={{ flex: 1 }}>{message}</T>
      </Row>
      {onRetry ? <Button kind="secondary" label="Thử lại" onPress={onRetry} /> : null}
    </View>
  );
}

export function Notice({ children, tone = 'info', testID }: { children: ReactNode; tone?: 'info' | 'ok' | 'warn'; testID?: string }) {
  const { c } = useTheme();
  const bg = tone === 'ok' ? c.okSoft : tone === 'warn' ? c.warnSoft : c.surfaceAlt;
  const accentBar = tone === 'ok' ? c.herb : tone === 'warn' ? c.warn : c.info;
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        {
          backgroundColor: bg,
          borderColor: c.hairline,
          borderLeftWidth: 3,
          borderLeftColor: accentBar,
          borderRadius: 14,
          padding: space.md,
          gap: space.xs,
        },
      ]}>
      {children}
    </View>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  const { c } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: c.surfaceAlt,
          borderColor: c.hairline,
          alignItems: 'center',
          paddingVertical: space.xxl,
          paddingHorizontal: space.xl,
          gap: space.md,
        },
      ]}>
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: radius.md,
          backgroundColor: c.accentSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Icon name="tray" size={22} color={c.accent} />
      </View>
      <View style={{ gap: space.xs, alignItems: 'center' }}>
        <T v="title" style={{ textAlign: 'center' }}>{title}</T>
        {body ? <T tone="muted" style={{ textAlign: 'center', maxWidth: 360 }}>{body}</T> : null}
      </View>
      {action ? <View style={{ marginTop: space.xs }}>{action}</View> : null}
    </View>
  );
}

// ---- sheet --------------------------------------------------------------------------------------

export function Sheet({
  visible,
  onClose,
  title,
  children,
  testID,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  testID?: string;
}) {
  const { c } = useTheme();
  const { isTabletUp } = useLayout();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.overlay, { backgroundColor: c.overlay, justifyContent: isTabletUp ? 'center' : 'flex-end', padding: isTabletUp ? space.xl : 0 }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Đóng" />
        <View
          testID={testID}
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: c.surface,
              borderColor: c.hairline,
              maxWidth: isTabletUp ? 560 : undefined,
              borderRadius: isTabletUp ? 20 : undefined,
              paddingBottom: isTabletUp ? space.lg : 0,
            },
          ]}>
          {!isTabletUp ? <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: radius.sm, backgroundColor: c.hairline, marginTop: -4 }} /> : null}
          <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <T v="h2" accessibilityRole="header" style={{ flexShrink: 1 }}>
              {title}
            </T>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Đóng"
              style={{ minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" size={20} color={c.muted} />
            </Pressable>
          </Row>
          <ScrollView
            contentContainerStyle={{ gap: space.md, paddingBottom: isTabletUp ? space.xs : Math.max(insets.bottom, space.md) + space.md }}
            keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function ProgressDots({ step, total, label }: { step: number; total: number; label: string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.xs }} accessibilityLabel={`Bước ${step} trên ${total}: ${label}`}>
      <T v="small" tone="muted">
        Bước {step}/{total}: {label}
      </T>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {Array.from({ length: total }, (_, i) => (
          <View
            key={i}
            style={{ flex: 1, height: 6, borderRadius: radius.sm, backgroundColor: i < step ? c.accent : c.surfaceAlt }}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, paddingTop: space.lg, paddingBottom: space.xxl },
  inner: { width: '100%', alignSelf: 'center', gap: space.lg },
  footer: { borderTopWidth: 1, paddingVertical: space.md },
  footerInner: { width: '100%', alignSelf: 'center', gap: space.sm },
  card: { borderRadius: 18, borderWidth: 1, padding: space.lg, gap: space.sm },
  btn: {
    minHeight: TOUCH,
    maxWidth: '100%',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  btnBig: { minHeight: 68, borderRadius: radius.lg, justifyContent: 'flex-start', paddingHorizontal: space.lg, gap: space.md },
  chip: {
    minHeight: 38,
    maxWidth: '100%',
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 6,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 6,
  },
  radio: {
    minHeight: 44,
    maxWidth: '100%',
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: space.sm,
  },
  radioDot: { width: 18, height: 18, borderRadius: radius.pill, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  radioInner: { width: 10, height: 10, borderRadius: radius.pill },
  box: { width: 24, height: 24, borderRadius: radius.sm, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    ...FONT.regular,
    fontSize: TYPE.body.fontSize,
    lineHeight: 20,
  },
  stepBtn: { width: 42, height: 42, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxHeight: '88%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    padding: space.lg,
    gap: space.md,
  },
});
