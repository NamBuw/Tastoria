import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { SettingsBody } from '@/app/cai-dat';
import { useSession } from '@/auth/session';
import { maskEmail } from '@/components/AppNav';
import { Button, Card, PillTabs, Row, Screen, T } from '@/components/ui';
import { useProfile, useSettings } from '@/lib/queries';
import { font, radius, space, useTheme } from '@/theme';

import { JournalBody } from './nhat-ky';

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
  const { user } = useSession();
  const profile = useProfile();
  const settings = useSettings();
  const email = user?.email ?? '';
  const initial = (email.trim()[0] ?? 'M').toUpperCase();
  const target = profile.data?.kcal_target;
  const facts = [
    `Mục tiêu: ${target ? `${Math.round(target).toLocaleString('vi-VN')} kcal/ngày` : 'chưa đặt'}`,
    settings.data ? `${settings.data.default_persons} người ăn` : null,
    settings.data ? `Bếp ${settings.data.burners} họng` : null,
  ].filter(Boolean);

  return (
    <Card testID="profile-header" style={{ padding: space.lg }}>
      <Row gap={space.md} style={{ flexWrap: 'nowrap' }}>
        <View
          aria-hidden
          style={{
            width: 60,
            height: 60,
            borderRadius: radius.pill,
            backgroundColor: c.beige,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <T style={{ color: c.onEspresso, fontFamily: font.bold, fontSize: 26, lineHeight: 32 }}>{initial}</T>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T v="title" numberOfLines={1} style={{ fontFamily: font.bold }}>
            {email ? maskEmail(email) : 'Tài khoản của bạn'}
          </T>
          <T v="small" tone="muted">
            {facts.join(' · ')}
          </T>
        </View>
        <Button label="Sửa" kind="secondary" compact testID="profile-edit" accessibilityLabel="Sửa hồ sơ" onPress={onEdit} />
      </Row>
    </Card>
  );
}

