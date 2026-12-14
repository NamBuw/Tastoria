import { BlurView } from 'expo-blur';
import { Image, type ImageSource } from 'expo-image';
import { type ReactNode, useLayoutEffect, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { FONT, SHADOW, space, useScaled, useTheme } from '@/theme';

import { Icon } from './domain';

/**
 * Details on demand: the page stays short, and tapping a dish, an item or a number opens this card in
 * the middle of the screen over a blurred page. Tap outside, the close button or the system back
 * gesture to dismiss.
 */
export function DetailModal({
  visible,
  onClose,
  title,
  kicker,
  photo,
  fallbackPhoto,
  children,
  actions,
  testID,
  maxWidth = 440,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Small coloured line above the title, e.g. "Món rau · 10 phút". */
  kicker?: string;
  photo?: ImageSource | number | null;
  fallbackPhoto?: ImageSource | number | null;
  children?: ReactNode;
  /** Buttons at the foot of the card. */
  actions?: ReactNode;
  testID?: string;
  /** Widest the card gets (points, scaled); recipes use more room for steps. */
  maxWidth?: number;
}) {
  const { c, scheme } = useTheme();
  const k = useScaled();
  const { width, height } = useWindowDimensions();
  const [v] = useState(() => new Animated.Value(0));
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const remoteUri =
    typeof photo === 'object' && photo !== null && 'uri' in photo && typeof photo.uri === 'string' && photo.uri.length > 0
      ? photo.uri
      : null;
  const showRemote = Boolean(remoteUri && failedUri !== remoteUri);
  const effectivePhoto = showRemote ? photo : remoteUri ? (fallbackPhoto ?? null) : (photo ?? fallbackPhoto ?? null);
  // Start from hidden before the frame is drawn, and park it hidden again on close, so a reopened card
  // never flashes at full size for one frame before its entrance.
  useLayoutEffect(() => {
    if (!visible) {
      v.setValue(0);
      return;
    }
    v.setValue(0);
    const anim = Animated.timing(v, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    anim.start();
    return () => anim.stop();
  }, [visible, v]);

  const cardWidth = Math.min(width - space.xl * 2, k(maxWidth));
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={StyleSheet.absoluteFill}>
        <BlurView intensity={scheme === 'dark' ? 32 : 24} tint={scheme === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Đóng"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: scheme === 'dark' ? 'rgba(10, 7, 5, 0.56)' : 'rgba(28, 20, 15, 0.30)' }]}
        />
        <View style={styles.center} pointerEvents="box-none">
          <Animated.View
            testID={testID}
            accessibilityViewIsModal
            style={[
              styles.card,
              {
                width: cardWidth,
                maxHeight: height * 0.84,
                borderRadius: k(24),
                borderWidth: 1,
                borderColor: c.hairline,
                backgroundColor: c.surfaceCard,
                boxShadow: scheme === 'light' ? SHADOW.modal : 'none',
                opacity: v,
                transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }],
              },
            ]}>
            <ScrollView bounces={false} contentContainerStyle={{ paddingBottom: k(space.xl) }}>
              {effectivePhoto ? (
                <Image
                  source={effectivePhoto}
                  placeholder={showRemote && fallbackPhoto ? fallbackPhoto : undefined}
                  placeholderContentFit="cover"
                  cachePolicy="disk"
                  contentFit="cover"
                  style={{ width: '100%', height: k(180), backgroundColor: c.surfaceAlt }}
                  onError={showRemote && remoteUri ? () => setFailedUri(remoteUri) : undefined}
                />
              ) : null}
              <View style={{ paddingHorizontal: k(space.xl), paddingTop: k(effectivePhoto ? space.lg : space.xl), gap: k(space.md) }}>
                <View style={{ gap: 2, paddingRight: effectivePhoto ? 0 : k(36) }}>
                  {kicker ? (
                    <Text style={{ ...FONT.semibold, fontSize: k(13), lineHeight: k(18), color: c.accent }}>{kicker}</Text>
                  ) : null}
                  <Text accessibilityRole="header" style={{ ...FONT.display, fontSize: k(22), lineHeight: k(28), letterSpacing: -0.3, color: c.text }}>
                    {title}
                  </Text>
                </View>
                {children}
                {actions ? <View style={{ gap: k(space.sm), marginTop: k(space.xs) }}>{actions}</View> : null}
              </View>
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đóng"
              testID="detail-close"
              onPress={onClose}
              hitSlop={8}
              style={({ pressed }) => [
                styles.close,
                { width: k(36), height: k(36), backgroundColor: effectivePhoto ? 'rgba(28, 20, 15, 0.55)' : c.surfaceAlt, opacity: pressed ? 0.7 : 1 },
              ]}>
              <Icon name="close" size={18} color={effectivePhoto ? '#FFFFFF' : c.text} />
            </Pressable>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

/** Big number with a short caption, laid out in a row of 2–4 inside {@link DetailModal}. */
export function StatGrid({ items }: { items: readonly { label: string; value: string; tone?: string }[] }) {
  const { c } = useTheme();
  const k = useScaled();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: k(space.sm) }}>
      {items.map((it) => (
        <View
          key={it.label}
          style={{
            flexGrow: 1,
            flexBasis: '45%',
            minWidth: 0,
            borderRadius: k(14),
            borderWidth: 1,
            borderColor: c.hairline,
            backgroundColor: c.surfaceAlt,
            paddingVertical: k(space.md),
            paddingHorizontal: k(space.md),
            gap: 2,
          }}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            maxFontSizeMultiplier={1.2}
            style={{ ...FONT.bold, fontSize: k(20), lineHeight: k(26), fontVariant: ['tabular-nums'], color: it.tone ?? c.text }}>
            {it.value}
          </Text>
          <Text style={{ ...FONT.medium, fontSize: k(12), lineHeight: k(16), color: c.muted }}>{it.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** One label / value line inside {@link DetailModal}. */
export function DetailRow({ label, value }: { label: string; value: string }) {
  const { c } = useTheme();
  const k = useScaled();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: k(space.md), paddingVertical: k(8), borderBottomWidth: 1, borderBottomColor: c.hairline }}>
      <Text style={{ ...FONT.regular, fontSize: k(13), lineHeight: k(18), color: c.muted }}>{label}</Text>
      <Text style={{ ...FONT.semibold, fontSize: k(14), lineHeight: k(20), fontVariant: ['tabular-nums'], color: c.text, flexShrink: 1, textAlign: 'right' }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { overflow: 'hidden' },
  close: { position: 'absolute', top: space.md, right: space.md, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
