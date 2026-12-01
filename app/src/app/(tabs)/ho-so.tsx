import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { SettingsBody } from '@/app/cai-dat';
import { useSession } from '@/auth/session';
import { maskEmail } from '@/components/AppNav';
import { Icon } from '@/components/domain';
import { PillTabs, Screen } from '@/components/ui';
import { useProfile, useSettings } from '@/lib/queries';
import { font, useScaled, useTheme } from '@/theme';

import { JournalBody } from '@/app/nhat-ky';

type Tab = 'nhat-ky' | 'cai-dat';

/** Hồ sơ: who is cooking, then the food journal or the profile & settings, one tap apart. */
export default function ProfileTab() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const asked: Tab | null = params.tab === 'cai-dat' || params.tab === 'nhat-ky' ? params.tab : null;
  const [tab, setTab] = useState<Tab>(asked ?? 'nhat-ky');
  const [openKey, setOpenKey] = useState<string | null>(null);
  // A link such as "Xem nhật ký ăn uống →" can reopen this tab on a given segment.
  const [seen, setSeen] = useState<Tab | null>(asked);
  if (asked !== seen) {
    setSeen(asked);
    if (asked) setTab(asked);
  }

  return (
    <Screen testID="screen-profile" scrollKey={tab}>
      <ProfileHeader
        onEdit={() => {
          setOpenKey('profile');
          setTab('cai-dat');
        }}
      />
      <PillTabs
        label="Hồ sơ"
        options={[
          ['nhat-ky', 'Nhật ký ăn uống', 'profile-tab-journal'],
          ['cai-dat', 'Hồ sơ & cài đặt', 'profile-tab-settings'],
        ]}
        value={tab}
        onChange={(v) => {
          setOpenKey(null);
          setTab(v);
        }}
      />
      {tab === 'nhat-ky' ? <JournalBody embedded /> : <SettingsBody key={openKey ?? 'all'} embedded openKey={openKey} />}
    </Screen>
  );
}

function ProfileHeader({ onEdit }: { onEdit: () => void }) {
  const { c } = useTheme();
  const k = useScaled();
  const { user } = useSession();
  const profile = useProfile();
  const settings = useSettings();
  const email = user?.email ?? '';
  const initial = (email.trim()[0] ?? 'M').toUpperCase();
  const target = profile.data?.kcal_target;
  const facts = [
    target ? `${Math.round(target).toLocaleString('vi-VN')} kcal/ngày` : 'Chưa đặt mục tiêu',
    settings.data ? `${settings.data.default_persons} người ăn` : null,
    settings.data ? `Bếp ${settings.data.burners} họng` : null,
  ].filter(Boolean);

  return (
    <View testID="profile-header" style={{ borderRadius: k(26), padding: k(18), gap: k(14), backgroundColor: c.brand, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(14) }}>
        <View
          aria-hidden
          style={{
            width: k(64),
            height: k(64),
            borderRadius: 999,
            backgroundColor: c.beige,
            borderWidth: 3,
            borderColor: 'rgba(255,255,255,0.35)',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text style={{ color: '#FFFFFF', fontFamily: font.bold, fontSize: k(28) }}>{initial}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: font.medium, fontSize: k(13), color: 'rgba(255,255,255,0.75)' }}>Bếp của</Text>
          <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: k(18), color: '#FFFFFF' }}>
            {email ? maskEmail(email) : 'Tài khoản của bạn'}
          </Text>
        </View>
        <Pressable
          testID="profile-edit"
          accessibilityRole="button"
          accessibilityLabel="Sửa hồ sơ"
          onPress={onEdit}
          hitSlop={6}
          style={({ pressed }) => ({
            width: k(42),
            height: k(42),
            borderRadius: 999,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.16)',
          })}>
          <Icon name="edit" size={20} color="#FFFFFF" />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: k(8) }}>
        {facts.map((f) => (
          <View key={f} style={{ borderRadius: 999, paddingHorizontal: k(10), paddingVertical: k(5), backgroundColor: 'rgba(255,255,255,0.14)' }}>
            <Text style={{ fontFamily: font.semibold, fontSize: k(12), color: '#FFFFFF' }}>{f}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

