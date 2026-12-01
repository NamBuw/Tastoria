import { Image, type ImageSource } from 'expo-image';
import { createContext, type ReactNode, useContext, useId, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { font, space, TABLET_MIN, TOUCH, uiScale, useTheme } from '@/theme';

import { BrandWordmark } from './Brand';
import { SVG_HIDDEN } from './a11y';
import { Icon, type IconName } from './domain';

/** Width of the form card on the reference tablet (iPad mini, 744×1133), and of the hero copy above it. */
const CARD_MAX = 480;
/** Height of the photo band on the reference tablet. */
const HERO_TABLET = 300;

/** Tallest card (sign-up: three fields, button, footer) on the reference tablet, plus its margins. */
const CARD_TALL = 600;

/**
 * Layout of the auth screens for a window size.
 * - Upright phones: photo band on top, card below, at the device factor (see `uiScale`).
 * - Tablet portrait: same stack, scaled from iPad mini (744×1133) so every tablet keeps its proportions
 *   (about 1.37× on iPad Pro 13").
 * - Landscape (any device wider than tall, phones included): photo on the left half, form on the right half, scaled by
 *   the height so the whole card, submit button included, fits on screen.
 */
export function authLayout(width: number, height: number): { split: boolean; scale: number } {
  const split = width > height * 1.1;
  // Upright phones: the stacked layout at the device factor (iPhone SE a little smaller, Pro Max larger).
  if (width < TABLET_MIN && !split) return { split: false, scale: uiScale(width, height) };
  const raw = split
    ? Math.min((width / 2 - 64) / CARD_MAX, (height - 64) / CARD_TALL)
    : Math.min(width / 744, height / 1000);
  const scale = Math.max(split ? 0.72 : 1, Math.min(1.4, raw));
  return { split, scale: Math.round(scale * 100) / 100 };
}

/** Scale factor of {@link authLayout}; pass it to the submit button helpers. */
export function authScale(width: number, height: number): number {
  return authLayout(width, height).scale;
}

const AuthScaleContext = createContext(1);

/** Scale factor of the surrounding {@link AuthShell}; multiply sizes in custom auth controls by it. */
export function useAuthScale(): number {
  return useContext(AuthScaleContext);
}

/**
 * Sign-in and sign-up frame: a food photo band with the greeting, then the form on a cream card.
 * On tablets (≥TABLET_MIN) the card sits in the middle of the space under the photo, and the whole
 * screen is scaled from the iPad mini layout (see {@link authScale}).
 */
export function AuthShell({
  children,
  photo,
  photoLabel,
  heroTitle,
  heroText,
  cardTitle,
  footer,
  testID,
}: {
  children: ReactNode;
  photo: ImageSource | number;
  photoLabel: string;
  heroTitle: string;
  heroText: string;
  cardTitle: string;
  footer?: ReactNode;
  testID: string;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const tablet = width >= TABLET_MIN;
  const { split, scale: s } = authLayout(width, height);
  const k = (n: number) => Math.round(n * s);
  const titleSize = k(tablet ? 26 : 30);

  const photoLayer = (
    <>
      <Image source={photo} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityLabel={photoLabel} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(28, 20, 15, 0.58)' }]} />
    </>
  );

  const heroCopy = (
    <View
      style={[
        styles.heroCopy,
        {
          maxWidth: k(CARD_MAX),
          gap: k(space.md),
          paddingTop: split ? k(space.xxl) : insets.top + k(tablet ? 56 : 36),
          paddingBottom: split ? k(space.xxl) : k(30),
          paddingHorizontal: k(tablet ? 28 : space.xl),
        },
      ]}>
      <BrandWordmark size={k(tablet ? 30 : 34)} />
      <Text accessibilityRole="header" style={[styles.heroTitle, { fontSize: titleSize, lineHeight: Math.round(titleSize * 1.2), marginTop: k(4) }]}>
        {heroTitle}
      </Text>
      <View style={[styles.heroRule, { backgroundColor: c.onBrand, width: k(56), marginTop: k(4) }]} />
      <Text style={[styles.heroText, { color: c.onBrand, fontSize: k(15), lineHeight: k(22), marginTop: k(4) }]}>{heroText}</Text>
    </View>
  );

  const card = (
    <>
      <View
        testID="auth-card"
        style={[
          styles.card,
          {
            maxWidth: k(CARD_MAX),
            borderRadius: k(26),
            backgroundColor: c.surfaceCard,
            borderColor: c.hairline,
            padding: k(tablet ? 28 : space.xl),
          },
        ]}>
        <Text accessibilityRole="header" style={[styles.cardTitle, { color: c.text, fontSize: k(26), lineHeight: k(32), letterSpacing: 1.4 * s }]}>
          {cardTitle}
        </Text>
        <View style={[styles.cardRule, { backgroundColor: c.accent, width: k(56), height: k(3), marginTop: k(12), marginBottom: k(24) }]} />
        <View style={{ gap: k(space.lg) }}>{children}</View>
        {footer ? <View style={{ marginTop: k(space.lg) }}>{footer}</View> : null}
      </View>
      {Platform.OS === 'web' ? (
        <View style={{ marginTop: k(space.lg) }}>
          <AuthLink
            label="Về trang giới thiệu Mỹ Vị"
            left={<Icon name="arrow-left" size={k(16)} color={c.muted} />}
            muted
            onPress={() => window.location.assign('/')}
          />
        </View>
      ) : null}
    </>
  );

  return (
    <AuthScaleContext.Provider value={s}>
      <View style={{ flex: 1 }} testID={testID}>
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" {...SVG_HIDDEN}>
          <Defs>
            <LinearGradient id="authBg" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={c.authTop} />
              <Stop offset="1" stopColor={c.authBottom} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#authBg)" />
        </Svg>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {split ? (
            <View style={{ flex: 1, flexDirection: 'row' }}>
              <View testID="auth-hero" style={[styles.hero, { flex: 1, justifyContent: 'center' }]}>
                {photoLayer}
                {heroCopy}
              </View>
              <ScrollView
                style={{ flex: 1 }}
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
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }}>
              <View testID="auth-hero" style={[styles.hero, { minHeight: (tablet ? k(HERO_TABLET) : 0) + insets.top }]}>
                {photoLayer}
                {heroCopy}
              </View>
              <View
                style={[
                  styles.formSide,
                  {
                    justifyContent: tablet ? 'center' : 'flex-start',
                    paddingTop: k(tablet ? space.xxl : space.xl),
                    paddingBottom: Math.max(insets.bottom, 0) + k(tablet ? space.xxl * 2 : space.xxl),
                  },
                ]}>
                {card}
              </View>
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </View>
    </AuthScaleContext.Provider>
  );
}

/** "Chưa có tài khoản? Tạo tài khoản" between two hairlines, at the foot of the card. */
export function AuthSwitch({ prompt, action, onPress, testID }: { prompt: string; action: string; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  const s = useAuthScale();
  const text = { fontSize: Math.round(15 * s), lineHeight: Math.round(22 * s) };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Math.round(space.md * s) }}>
      <View style={{ flex: 1, height: 1, backgroundColor: c.hairline }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center', flexShrink: 1 }}>
        <Text style={[text, { fontFamily: font.regular, color: c.muted }]}>{prompt} </Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={action}
          testID={testID}
          onPress={onPress}
          hitSlop={8}
          style={({ pressed }) => ({ minHeight: 40, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Text style={[text, { fontFamily: font.bold, color: c.text }]}>{action}</Text>
        </Pressable>
      </View>
      <View style={{ flex: 1, height: 1, backgroundColor: c.hairline }} />
    </View>
  );
}

export function AuthLink({
  label,
  onPress,
  testID,
  muted = false,
  strong = false,
  left,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  muted?: boolean;
  /** Dark bold text (e.g. "Quên mật khẩu?") instead of the accent link colour. */
  strong?: boolean;
  left?: ReactNode;
}) {
  const { c } = useTheme();
  const s = useAuthScale();
  const size = strong ? 14 : 15;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        opacity: pressed ? 0.65 : 1,
      })}>
      {left}
      <Text
        style={{
          fontFamily: strong ? font.bold : font.semibold,
          fontSize: Math.round(size * s),
          lineHeight: Math.round(22 * s),
          color: muted ? c.muted : strong ? c.text : c.accent,
        }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function AuthField({
  label,
  error,
  hint,
  icon,
  secureTextEntry,
  ...props
}: TextInputProps & { label: string; error?: string; hint?: string; icon?: IconName }) {
  const { c } = useTheme();
  const s = useAuthScale();
  const k = (n: number) => Math.round(n * s);
  const labelId = useId();
  const [focus, setFocus] = useState(false);
  const [show, setShow] = useState(false);
  const small = { fontFamily: font.regular, fontSize: k(13), lineHeight: k(19) };
  return (
    <View style={{ gap: k(space.sm) }}>
      <Text nativeID={labelId} style={{ fontFamily: font.semibold, fontSize: k(15), lineHeight: k(22), color: c.text }}>
        {label}
      </Text>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          borderWidth: 1,
          borderRadius: k(14),
          borderColor: error ? c.danger : focus ? c.accent : c.inputLine,
          backgroundColor: c.surfaceCard,
          paddingLeft: icon ? k(14) : 0,
        }}>
        {icon ? <Icon name={icon} size={k(18)} color={c.muted} /> : null}
        <TextInput
          {...props}
          accessibilityLabel={label}
          aria-labelledby={labelId}
          secureTextEntry={secureTextEntry && !show}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          placeholderTextColor={c.muted}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: k(50),
            paddingLeft: icon ? k(space.md) : k(space.lg),
            paddingRight: k(space.lg),
            fontSize: k(16),
            fontFamily: font.regular,
            color: c.text,
            borderRadius: k(14),
          }}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            onPress={() => setShow(!show)}
            style={{ minWidth: TOUCH, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', marginRight: 2 }}>
            <Icon name={show ? 'eye-off' : 'eye'} size={k(20)} color={c.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[small, { color: c.danger }]}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={[small, { color: c.muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

/** Raised red submit button of the auth cards; flat while it cannot be pressed. Pass the shell's scale. */
export function authSubmitStyle(enabled: boolean, scale = 1) {
  return {
    minHeight: Math.round(52 * scale),
    borderRadius: Math.round(16 * scale),
    boxShadow: enabled ? '0px 10px 22px rgba(181, 56, 39, 0.24)' : 'none',
  };
}

/** Label size of the auth submit button at a given scale. */
export function authSubmitLabel(scale = 1) {
  return { fontSize: Math.round(16 * scale), lineHeight: Math.round(24 * scale) };
}

const styles = StyleSheet.create({
  hero: { width: '100%', overflow: 'hidden', justifyContent: 'flex-end' },
  heroCopy: { width: '100%', alignSelf: 'center' },
  heroTitle: { color: '#FFFFFF', fontFamily: font.bold, letterSpacing: 0.6 },
  heroRule: { height: 2, borderRadius: 1 },
  heroText: { fontFamily: font.regular, opacity: 0.95 },
  formSide: { flexGrow: 1, alignItems: 'center', paddingHorizontal: space.lg + space.xs },
  card: { width: '100%', borderWidth: 1, boxShadow: '0px 18px 40px rgba(59, 42, 32, 0.14)' },
  cardTitle: { fontFamily: font.bold },
  cardRule: { borderRadius: 999 },
});
