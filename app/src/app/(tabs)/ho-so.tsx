import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { SettingsBody } from '@/app/cai-dat';
import { JournalBody } from '@/app/nhat-ky';
import { Icon } from '@/components/domain';
import { Screen, T } from '@/components/ui';
import { FONT, SHADOW, TYPE, useScaled, useTheme } from '@/theme';

type Tab = 'nhat-ky' | 'cai-dat';

/** Nhật ký tab: food journal & weekly stats by default, with a clean pill to Hồ sơ & cài đặt. */
export default function ProfileTab() {
  const router = useRouter();
  const { c, scheme } = useTheme();
  const k = useScaled();
  const params = useLocalSearchParams<{ tab?: string }>();
  const asked: Tab | null = params.tab === 'cai-dat' || params.tab === 'nhat-ky' ? params.tab : null;
  const [tab, setTab] = useState<Tab>(asked ?? 'nhat-ky');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [seen, setSeen] = useState<Tab | null>(asked);
  if (asked !== seen) {
    setSeen(asked);
    if (asked) setTab(asked);
  }

  return (
    <Screen testID="screen-profile" scrollKey={tab}>
      {tab === 'nhat-ky' ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(12) }}>
            <T v="huge" accessibilityRole="header" style={{ flex: 1, minWidth: 0 }}>
              Nhật ký
            </T>
            <Pressable
              testID="profile-tab-settings"
              accessibilityRole="button"
              accessibilityLabel="Hồ sơ và cài đặt"
              onPress={() => router.push('/cai-dat' as Href)}
              hitSlop={6}
              style={({ pressed }) => ({
                flexShrink: 0,
                minHeight: k(40),
                paddingHorizontal: k(12),
                borderRadius: 999,
                backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
                borderWidth: 1,
                borderColor: c.hairline,
                boxShadow: scheme === 'light' ? SHADOW.card : 'none',
                flexDirection: 'row',
                alignItems: 'center',
                gap: k(6),
              })}>
              <Icon name="gear" size={16} color={c.text} />
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.15}
                style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(17), color: c.text }}>
                Hồ sơ &amp; cài đặt
              </Text>
            </Pressable>
          </View>
          <JournalBody embedded />
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: k(12) }}>
            <Pressable
              testID="profile-tab-journal"
              accessibilityRole="button"
              accessibilityLabel="Quay lại Nhật ký"
              onPress={() => {
                setOpenKey(null);
                setTab('nhat-ky');
              }}
              hitSlop={8}
              style={({ pressed }) => ({
                flexShrink: 0,
                minHeight: k(40),
                paddingHorizontal: k(12),
                borderRadius: 999,
                backgroundColor: pressed ? c.surfaceAlt : c.surfaceCard,
                borderWidth: 1,
                borderColor: c.hairline,
                boxShadow: scheme === 'light' ? SHADOW.card : 'none',
                flexDirection: 'row',
                alignItems: 'center',
                gap: k(6),
              })}>
              <Icon name="arrow-left" size={16} color={c.accent} />
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.15}
                style={{ ...FONT.semibold, fontSize: k(TYPE.small.fontSize), lineHeight: k(17), color: c.accent }}>
                Nhật ký
              </Text>
            </Pressable>
            <T v="h2" accessibilityRole="header" style={{ flexShrink: 1, textAlign: 'right' }}>
              Hồ sơ &amp; cài đặt
            </T>
          </View>
          <SettingsBody key={openKey ?? 'all'} embedded openKey={openKey} />
        </>
      )}
    </Screen>
  );
}
