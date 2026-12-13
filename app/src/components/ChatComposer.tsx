import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, type TextStyle, View } from 'react-native';

import { FONT, useScaled, useTheme } from '@/theme';

import { Icon } from './domain';

/** A drop shadow lifts the composer off the messages behind; while typing, orange light glows around it. */
const GLOW = {
  light: {
    rest: '0px 16px 30px -10px rgba(59, 42, 32, 0.34)',
    focus: '0px 0px 0px 3px rgba(224, 105, 63, 0.24), 0px 0px 30px rgba(224, 105, 63, 0.44), 0px 18px 34px -10px rgba(59, 42, 32, 0.4)',
  },
  dark: {
    rest: '0px 16px 30px -10px rgba(0, 0, 0, 0.6)',
    focus: '0px 0px 0px 3px rgba(240, 135, 111, 0.26), 0px 0px 30px rgba(240, 135, 111, 0.42), 0px 18px 34px -10px rgba(0, 0, 0, 0.7)',
  },
} as const;

/** Web only: no browser focus ring (the composer glows instead), and the box grows with its text as on native. */
const WEB_BOX = Platform.OS === 'web' ? ({ outlineStyle: 'none', fieldSizing: 'content', resize: 'none' } as unknown as TextStyle) : null;

/**
 * Message box of the assistant. `card` (tablets, web): text on top, tools and a square send button below.
 * `pill` (phones): one row with add, text and send.
 */
export function ChatComposer({
  variant,
  value,
  onChange,
  onSend,
  onFocus,
  busy,
  pantryCount,
  onAdd,
  onPantry,
}: {
  variant: 'card' | 'pill';
  value: string;
  onChange: (t: string) => void;
  onSend: (t: string) => void;
  onFocus?: () => void;
  busy: boolean;
  /** Foods in the fridge, shown on the card's fridge button; null while loading. */
  pantryCount: number | null;
  onAdd: () => void;
  onPantry: () => void;
}) {
  const { c, scheme } = useTheme();
  const k = useScaled();
  const [focused, setFocused] = useState(false);
  const card = variant === 'card';
  const ready = !!value.trim() && !busy;

  const input = (
    <TextInput
      testID="assistant-input"
      accessibilityLabel="Hỏi Trợ lý bếp"
      value={value}
      onChangeText={onChange}
      placeholder={card ? 'Hỏi nấu gì, cách nấu, thiếu đồ thì thay gì…' : 'Hỏi Trợ lý bếp'}
      placeholderTextColor={c.muted}
      multiline
      rows={1}
      maxLength={4000}
      onFocus={() => {
        setFocused(true);
        onFocus?.();
      }}
      onBlur={() => setFocused(false)}
      onSubmitEditing={() => onSend(value)}
      blurOnSubmit={false}
      onKeyPress={(e) => {
        // Web: Enter sends, Shift+Enter breaks the line.
        if (Platform.OS !== 'web') return;
        const ne = e.nativeEvent as unknown as KeyboardEvent;
        if (ne.key !== 'Enter' || ne.shiftKey) return;
        const box = ne.target as HTMLTextAreaElement;
        if (ne.isComposing) {
          // A Vietnamese keyboard still holds the last word: sending now would clear the box and the word
          // would then land in it. Wait until the keyboard has written it, then send the whole text.
          box.addEventListener('compositionend', () => setTimeout(() => onSend(box.value), 0), { once: true });
          return;
        }
        e.preventDefault();
        onSend(box.value);
      }}
      style={[
        card ? { width: '100%' } : { flex: 1, minWidth: 0 },
        {
          maxHeight: k(140),
          paddingVertical: k(card ? 4 : 9),
          ...FONT.regular,
          fontSize: k(card ? 17 : 16),
          lineHeight: k(card ? 25 : 22),
          color: c.text,
        },
        WEB_BOX,
      ]}
    />
  );
  const add = (
    <Pressable
      testID="assistant-add"
      accessibilityRole="button"
      accessibilityLabel="Quét thêm đồ vào tủ lạnh"
      onPress={onAdd}
      hitSlop={4}
      style={({ pressed }) => [styles.center, { width: k(40), height: k(40), borderRadius: k(card ? 10 : 20), backgroundColor: pressed ? c.accentSoft : 'transparent' }]}>
      <Icon name="plus" size={22} color={c.text} />
    </Pressable>
  );
  const send = (
    <Pressable
      testID="assistant-send"
      accessibilityRole="button"
      accessibilityLabel="Gửi"
      accessibilityState={{ disabled: !ready }}
      disabled={!ready}
      onPress={() => onSend(value)}
      hitSlop={4}
      style={({ pressed }) => [styles.center, { width: k(40), height: k(40), borderRadius: k(card ? 10 : 20), backgroundColor: !ready ? c.surfaceAlt : pressed ? c.accentDisplay : c.accent }]}>
      <Icon name="arrow-up" size={21} color={ready ? c.onAccent : c.muted} />
    </Pressable>
  );
  const shell = {
    borderWidth: 1.5,
    borderColor: focused ? c.glow : c.hairline,
    backgroundColor: c.surfaceCard,
    boxShadow: GLOW[scheme][focused ? 'focus' : 'rest'],
  };

  if (!card) {
    return (
      <View testID="assistant-composer" style={[styles.pill, shell, { borderRadius: k(27), padding: k(5), gap: k(4) }]}>
        {add}
        {input}
        {send}
      </View>
    );
  }
  return (
    <View testID="assistant-composer" style={[shell, { borderRadius: k(18) }]}>
      <View style={{ paddingHorizontal: k(18), paddingTop: k(12), paddingBottom: k(8) }}>{input}</View>
      <View style={[styles.tools, { borderTopColor: c.hairline, padding: k(8), gap: k(6) }]}>
        {add}
        <Pressable
          testID="assistant-pantry"
          accessibilityRole="link"
          accessibilityLabel={pantryCount == null ? 'Mở tủ lạnh' : `Mở tủ lạnh, đang có ${pantryCount} nguyên liệu`}
          onPress={onPantry}
          style={({ pressed }) => [styles.tools, styles.chip, { height: k(34), borderRadius: k(10), paddingHorizontal: k(12), gap: k(6), borderColor: c.hairline, backgroundColor: pressed ? c.accentSoft : 'transparent' }]}>
          <Icon name="box" size={16} color={c.herb} />
          <Text style={{ ...FONT.semibold, fontSize: k(14), color: c.text }}>
            {pantryCount == null ? 'Tủ lạnh' : `Tủ lạnh · ${pantryCount} nguyên liệu`}
          </Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        {send}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'flex-end' },
  tools: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1 },
  chip: { borderWidth: 1 },
});
