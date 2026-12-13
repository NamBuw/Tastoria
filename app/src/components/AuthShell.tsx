import { Image, type ImageSource } from 'expo-image';
import { createContext, type ReactNode, type RefObject, useContext, useId, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputInstance,
  type TextInputProps,
  type TextStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { font, radius, space, TABLET_MIN, TOUCH, uiScale, useTheme } from '@/theme';

import { SVG_HIDDEN } from './a11y';
import { BowlMark, BrandWordmark, SLOGAN } from './Brand';
import { Icon, type IconName } from './domain';

/**
 * Clean geometric sans-serif for auth controls, inputs, hints, and tabs; Newsreader stays reserved
 * for the wordmark and editorial hero headlines.
 */
export const AUTH_FONT = {
  regular: { fontFamily: 'BeVietnamPro_400Regular' },
  medium: { fontFamily: 'BeVietnamPro_500Medium' },
  semibold: { fontFamily: 'BeVietnamPro_600SemiBold' },
  bold: { fontFamily: 'BeVietnamPro_700Bold' },
} as const;

export type AuthMode = 'login' | 'register';

const AUTH_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns true when a trimmed email string passes basic client-side format validation. */
export function isValidAuthEmail(value: string): boolean {
  return AUTH_EMAIL_RE.test(value.trim());
}

/** Validates an auth email input, returning a concise Vietnamese error or undefined when valid. */
export function validateAuthEmail(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return 'Vui lòng nhập email.';
  if (!AUTH_EMAIL_RE.test(trimmed)) return 'Email chưa đúng định dạng.';
  return undefined;
}

/** Width of the form card on tablet/desktop split layouts. */
const CARD_MAX = 460;
const CARD_TABLET_MAX = 500;
const HERO_TABLET = 280;
const CARD_TALL = 640;

/**
 * Layout of the auth screens for a window size.
 * - Upright phones: full-bleed photo hero + overlapping rising kitchen sheet.
 * - Tablet portrait: photo banner + centered elevated card scaled cleanly.
 * - Landscape / Desktop (split): side-by-side photo hero and centered card.
 */
export function authLayout(width: number, height: number): { split: boolean; scale: number } {
  const split = width > height * 1.1;
  if (width < TABLET_MIN && !split) return { split: false, scale: uiScale(width, height) };
  const raw = split
    ? Math.min((width / 2 - 56) / CARD_MAX, (height - 56) / CARD_TALL)
    : Math.min(width / 744, height / 1000);
  const scale = Math.max(split ? 0.78 : 1, Math.min(1.25, raw));
  return { split, scale: Math.round(scale * 100) / 100 };
}

/** Scale factor of {@link authLayout}. */
export function authScale(width: number, height: number): number {
  return authLayout(width, height).scale;
}

const AuthScaleContext = createContext(1);

/** Scale factor of the surrounding {@link AuthShell}; multiply sizes in custom auth controls by it. */
export function useAuthScale(): number {
  return useContext(AuthScaleContext);
}

function AuthModeTabs({ mode, onSelect }: { mode: AuthMode; onSelect: (target: AuthMode) => void }) {
  const { c } = useTheme();
  const s = useAuthScale();
  const k = (n: number) => Math.round(n * s);
  const items: readonly { id: AuthMode; label: string; testID: string }[] = [
    { id: 'login', label: 'Đăng nhập', testID: mode === 'register' ? 'go-login' : 'tab-login' },
    { id: 'register', label: 'Đăng ký', testID: mode === 'login' ? 'go-register' : 'tab-register' },
  ];

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel="Chế độ tài khoản"
      style={{
        flexDirection: 'row',
        padding: 4,
        gap: 4,
        borderRadius: k(14),
        borderWidth: 1,
        borderColor: c.hairline,
        backgroundColor: c.bg,
      }}>
      {items.map((item) => {
        const active = mode === item.id;
        return (
          <Pressable
            key={item.id}
            testID={item.testID}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) onSelect(item.id);
            }}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: k(44),
              borderRadius: k(11),
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: k(space.md),
              backgroundColor: active ? c.espresso : pressed ? c.surfaceAlt : 'transparent',
            })}>
            <Text
              numberOfLines={1}
              style={{
                ...(active ? AUTH_FONT.semibold : AUTH_FONT.medium),
                fontSize: k(14),
                lineHeight: k(20),
                color: active ? c.onEspresso : c.muted,
              }}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Editorial sign-in and sign-up frame: crisp Vietnamese dish photography with a top brand bar,
 * bottom editorial lockup, and a rising warm-cream kitchen sheet with segmented mode switcher.
 */
export function AuthShell({
  children,
  mode,
  onSwitchMode,
  photo,
  photoLabel,
  heroTitle,
  heroText,
  footer,
  testID,
}: {
  children: ReactNode;
  mode: AuthMode;
  onSwitchMode: (target: AuthMode) => void;
  photo: ImageSource | number;
  photoLabel: string;
  heroTitle: string;
  heroText: string;
  footer?: ReactNode;
  testID: string;
}) {
  const { c, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const bgGradId = `authBg-${safeId}`;
  const heroGradId = `authHeroShade-${safeId}`;
  const tablet = width >= TABLET_MIN;
  const { split, scale: s } = authLayout(width, height);
  const k = (n: number) => Math.round(n * s);
  const isPortraitPhone = !tablet && !split;
  const heroHeight = isPortraitPhone ? Math.round(Math.min(Math.max(height * 0.3, 218), 272)) + insets.top : undefined;

  const photoLayer = (
    <>
      <Image source={photo} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityLabel={photoLabel} accessibilityIgnoresInvertColors />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" {...SVG_HIDDEN}>
        <Defs>
          <LinearGradient id={heroGradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#1B120D" stopOpacity="0.52" />
            <Stop offset="0.36" stopColor="#1B120D" stopOpacity="0.12" />
            <Stop offset="0.7" stopColor="#1B120D" stopOpacity="0.66" />
            <Stop offset="1" stopColor="#1B120D" stopOpacity="0.90" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${heroGradId})`} />
      </Svg>
    </>
  );

  const heroContent = (
    <View
      style={[
        styles.heroInner,
        {
          flex: 1,
          justifyContent: 'space-between',
          paddingTop: split ? k(space.xl) : insets.top + k(14),
          paddingBottom: split ? k(space.xxl) : tablet ? k(48) : k(38),
          paddingHorizontal: k(tablet || split ? 28 : 22),
          paddingLeft: (split ? insets.left : 0) + k(tablet || split ? 28 : 22),
        },
      ]}>
      <View style={styles.heroTopBar}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(8) }} accessible accessibilityLabel="Mỹ Vị">
          <BowlMark size={k(24)} color="#FFFFFF" />
          <BrandWordmark size={k(26)} color="#FFFFFF" />
        </View>
        <View
          style={{
            backgroundColor: 'rgba(27, 18, 13, 0.56)',
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.22)',
            borderRadius: radius.pill,
            paddingHorizontal: k(12),
            paddingVertical: k(5),
            flexShrink: 1,
          }}>
          <Text
            numberOfLines={1}
            style={{
              ...AUTH_FONT.medium,
              fontSize: k(12),
              lineHeight: k(16),
              color: '#FFF8F0',
              letterSpacing: 0.2,
            }}>
            {SLOGAN}
          </Text>
        </View>
      </View>

      <View style={{ maxWidth: k(CARD_MAX), gap: k(6) }}>
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: font.displaySemibold,
            fontSize: k(tablet || split ? 28 : 29),
            lineHeight: k(tablet || split ? 34 : 35),
            letterSpacing: -0.4,
            color: '#FFFFFF',
          }}>
          {heroTitle}
        </Text>
        <Text
          style={{
            ...AUTH_FONT.regular,
            fontSize: k(13.5),
            lineHeight: k(20),
            color: 'rgba(255, 248, 240, 0.88)',
          }}>
          {heroText}
        </Text>
      </View>
    </View>
  );

  const webBackLink =
    Platform.OS === 'web' ? (
      <View style={{ alignItems: isPortraitPhone ? 'flex-start' : 'center' }}>
        <AuthLink
          label="Về trang giới thiệu Mỹ Vị"
          left={<Icon name="arrow-left" size={k(16)} color={c.muted} />}
          muted
          compact={isPortraitPhone}
          onPress={() => window.location.assign('/')}
        />
      </View>
    ) : null;

  const cardShadow = scheme === 'light' ? '0px 18px 40px rgba(59, 42, 32, 0.14)' : 'none';
  const sheetShadow = scheme === 'light' ? '0px -8px 28px rgba(59, 42, 32, 0.14)' : 'none';

  const card = (
    <>
      <View
        testID="auth-card"
        style={
          isPortraitPhone
            ? {
                width: '100%',
                flexGrow: 1,
                marginTop: -k(24),
                borderTopLeftRadius: k(28),
                borderTopRightRadius: k(28),
                backgroundColor: c.surfaceCard,
                borderTopWidth: 1,
                borderColor: c.hairline,
                paddingHorizontal: k(22),
                paddingTop: k(22),
                paddingBottom: Math.max(insets.bottom, k(20)) + k(16),
                boxShadow: sheetShadow,
              }
            : {
                width: '100%',
                maxWidth: k(split ? CARD_MAX : CARD_TABLET_MAX),
                borderRadius: k(28),
                backgroundColor: c.surfaceCard,
                borderWidth: 1,
                borderColor: c.hairline,
                padding: k(28),
                boxShadow: cardShadow,
              }
        }>
        <AuthModeTabs mode={mode} onSelect={onSwitchMode} />
        <View style={{ marginTop: k(22), gap: k(16) }}>{children}</View>
        {footer ? <View style={{ marginTop: k(16) }}>{footer}</View> : null}
        <View style={{ marginTop: k(22), paddingTop: k(16), borderTopWidth: 1, borderTopColor: c.hairline, gap: k(14) }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: k(8) }}>
            <View style={{ marginTop: 2 }}>
              <Icon name="shield" size={k(15)} color={c.muted} />
            </View>
            <Text style={{ flex: 1, ...AUTH_FONT.regular, fontSize: k(12.5), lineHeight: k(18), color: c.muted }}>
              Tủ lạnh và thực đơn của bạn được đồng bộ riêng tư theo tài khoản.
            </Text>
          </View>
          {isPortraitPhone ? webBackLink : null}
        </View>
      </View>
      {!isPortraitPhone && webBackLink ? <View style={{ marginTop: k(space.lg) }}>{webBackLink}</View> : null}
    </>
  );

  return (
    <AuthScaleContext.Provider value={s}>
      <View style={{ flex: 1 }} testID={testID}>
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" {...SVG_HIDDEN}>
          <Defs>
            <LinearGradient id={bgGradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={c.authTop} />
              <Stop offset="1" stopColor={c.authBottom} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${bgGradId})`} />
        </Svg>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {split ? (
            <View style={{ flex: 1, flexDirection: 'row' }}>
              <View testID="auth-hero" style={[styles.hero, { flex: 0.94 }]}>
                {photoLayer}
                {heroContent}
              </View>
              <ScrollView
                style={{ flex: 1.06 }}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={[
                  styles.formSide,
                  {
                    justifyContent: 'center',
                    paddingTop: insets.top + k(space.xl),
                    paddingBottom: insets.bottom + k(space.xl),
                    paddingRight: insets.right + k(space.xl),
                    paddingLeft: k(space.xl),
                  },
                ]}>
                {card}
              </ScrollView>
            </View>
          ) : (
            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ flexGrow: 1, backgroundColor: isPortraitPhone ? c.surfaceCard : 'transparent' }}>
              <View
                testID="auth-hero"
                style={[styles.hero, heroHeight ? { height: heroHeight } : { minHeight: k(HERO_TABLET) + insets.top }]}>
                {photoLayer}
                {heroContent}
              </View>
              {isPortraitPhone ? (
                card
              ) : (
                <View
                  style={[
                    styles.formSide,
                    {
                      marginTop: -k(32),
                      justifyContent: 'flex-start',
                      paddingHorizontal: k(space.xl),
                      paddingBottom: Math.max(insets.bottom, 0) + k(space.xxl),
                    },
                  ]}>
                  {card}
                </View>
              )}
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </View>
    </AuthScaleContext.Provider>
  );
}

export function AuthLink({
  label,
  onPress,
  testID,
  muted = false,
  strong = false,
  compact = false,
  left,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  muted?: boolean;
  /** Dark bold text instead of the accent link colour. */
  strong?: boolean;
  /** Tighter vertical layout (e.g., beside a field label) with expanded hitSlop to keep ≥48dp tap area. */
  compact?: boolean;
  left?: ReactNode;
}) {
  const { c } = useTheme();
  const s = useAuthScale();
  const k = (n: number) => Math.round(n * s);
  const size = compact ? 13.5 : strong ? 14 : 14.5;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      hitSlop={compact ? { top: 14, bottom: 14, left: 10, right: 10 } : undefined}
      style={({ pressed }) => ({
        minHeight: compact ? k(22) : TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        gap: k(space.xs),
        opacity: pressed ? 0.65 : 1,
      })}>
      {left}
      <Text
        style={{
          ...(strong ? AUTH_FONT.bold : AUTH_FONT.semibold),
          fontSize: k(size),
          lineHeight: k(20),
          color: muted ? c.muted : strong ? c.text : c.accent,
        }}>
        {label}
      </Text>
    </Pressable>
  );
}

export type AuthFieldProps = TextInputProps & {
  label: string;
  error?: string;
  hint?: string;
  icon?: IconName;
  inputRef?: RefObject<TextInputInstance | null>;
  labelRight?: ReactNode;
  valid?: boolean;
  successText?: string;
};

export function AuthField({
  label,
  error,
  hint,
  icon,
  inputRef,
  labelRight,
  valid = false,
  successText,
  secureTextEntry,
  onFocus,
  onBlur,
  style,
  ...props
}: AuthFieldProps) {
  const { c, scheme } = useTheme();
  const s = useAuthScale();
  const k = (n: number) => Math.round(n * s);
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const labelId = `lbl-${safeId}`;
  const errorId = `err-${safeId}`;
  const hintId = `hint-${safeId}`;
  const [focus, setFocus] = useState(false);
  const [show, setShow] = useState(false);

  const webInputReset = Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as unknown as TextStyle) : null;
  const webDescribedBy =
    Platform.OS === 'web' && (error || successText || hint)
      ? ({ 'aria-describedby': error ? errorId : hintId } as object)
      : undefined;

  const focusShadow = !focus
    ? 'none'
    : error
      ? scheme === 'light'
        ? '0px 0px 0px 3px rgba(185, 28, 28, 0.14)'
        : '0px 0px 0px 3px rgba(255, 138, 128, 0.18)'
      : scheme === 'light'
        ? '0px 0px 0px 3px rgba(181, 56, 39, 0.14)'
        : '0px 0px 0px 3px rgba(240, 135, 111, 0.18)';

  const iconColor = error ? c.danger : focus ? c.accent : valid ? c.herb : c.muted;

  return (
    <View style={{ gap: k(6) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(8) }}>
        <Text
          nativeID={labelId}
          style={{
            ...AUTH_FONT.semibold,
            fontSize: k(13.5),
            lineHeight: k(20),
            color: c.text,
            flexShrink: 1,
          }}>
          {label}
        </Text>
        {labelRight}
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: k(52),
          borderWidth: 1.5,
          borderRadius: k(14),
          borderColor: error ? c.danger : focus ? c.accent : c.inputLine,
          backgroundColor: focus || error ? c.surfaceCard : c.bg,
          paddingLeft: icon ? k(14) : 0,
          boxShadow: focusShadow,
        }}>
        {icon ? <Icon name={icon} size={k(18)} color={iconColor} /> : null}
        <TextInput
          {...props}
          {...webDescribedBy}
          ref={inputRef}
          accessibilityLabel={label}
          aria-labelledby={labelId}
          secureTextEntry={Boolean(secureTextEntry && !show)}
          onFocus={(e) => {
            setFocus(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            onBlur?.(e);
          }}
          placeholderTextColor={c.muted}
          style={[
            {
              flex: 1,
              minWidth: 0,
              minHeight: k(50),
              paddingLeft: icon ? k(10) : k(space.lg),
              paddingRight: secureTextEntry || valid ? k(8) : k(space.lg),
              fontSize: k(15.5),
              ...AUTH_FONT.regular,
              color: c.text,
              borderRadius: k(14),
            },
            webInputReset,
            style,
          ]}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            onPress={() => setShow((prev) => !prev)}
            style={({ pressed }) => ({
              minWidth: TOUCH,
              minHeight: TOUCH,
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: 2,
              opacity: pressed ? 0.6 : 1,
            })}>
            <Icon name={show ? 'eye-off' : 'eye'} size={k(20)} color={c.muted} />
          </Pressable>
        ) : valid && !error ? (
          <View style={{ paddingRight: k(14) }} accessibilityElementsHidden importantForAccessibility="no">
            <Icon name="check" size={k(18)} color={c.herb} />
          </View>
        ) : null}
      </View>
      {error ? (
        <View nativeID={errorId} accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: k(6) }}>
          <View style={{ marginTop: 2 }}>
            <Icon name="alert-triangle" size={k(14)} color={c.danger} />
          </View>
          <Text style={{ flex: 1, ...AUTH_FONT.medium, fontSize: k(12.5), lineHeight: k(18), color: c.danger }}>{error}</Text>
        </View>
      ) : successText ? (
        <View nativeID={hintId} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: k(6) }}>
          <View style={{ marginTop: 2 }}>
            <Icon name="check" size={k(14)} color={c.herb} />
          </View>
          <Text style={{ flex: 1, ...AUTH_FONT.medium, fontSize: k(12.5), lineHeight: k(18), color: c.herb }}>{successText}</Text>
        </View>
      ) : hint ? (
        <Text nativeID={hintId} style={{ ...AUTH_FONT.regular, fontSize: k(12.5), lineHeight: k(18), color: c.muted }}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** Tactile primary auth CTA with stable press state and trailing arrow. */
export function AuthPrimaryButton({
  label,
  onPress,
  loading = false,
  testID,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const { c, scheme } = useTheme();
  const s = useAuthScale();
  const k = (n: number) => Math.round(n * s);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: loading, busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: k(54),
        borderRadius: k(16),
        paddingHorizontal: k(20),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: k(10),
        backgroundColor: pressed && !loading && scheme === 'light' ? c.accentDisplay : c.accent,
        opacity: loading ? 0.78 : pressed && scheme === 'dark' ? 0.88 : 1,
        boxShadow: scheme === 'light' && !loading ? '0px 8px 20px rgba(181, 56, 39, 0.24)' : 'none',
      })}>
      <Text style={{ ...AUTH_FONT.semibold, fontSize: k(16), lineHeight: k(22), color: c.onAccent }}>{label}</Text>
      {loading ? <ActivityIndicator size="small" color={c.onAccent} /> : <Icon name="arrow-right" size={k(18)} color={c.onAccent} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { width: '100%', overflow: 'hidden', justifyContent: 'space-between' },
  heroInner: { width: '100%' },
  heroTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  formSide: { flexGrow: 1, alignItems: 'center' },
});
