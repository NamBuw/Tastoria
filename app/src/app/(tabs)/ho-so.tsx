import { useLocalSearchParams } from 'expo-router';
import { useContext, useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import { SettingsBody } from '@/app/cai-dat';
import { useSession } from '@/auth/session';
import { Icon } from '@/components/domain';
import { Screen } from '@/components/ui';
import { FONT, isCompactRail, NavRailContext, useContentColumn, useScaled, useTheme } from '@/theme';

import { JournalBody } from '@/app/nhat-ky';

type Tab = 'nhat-ky' | 'cai-dat';

const TAB_OPTIONS: readonly (readonly [Tab, string, string])[] = [
  ['nhat-ky', 'Nhật ký ăn uống', 'profile-tab-journal'],
  ['cai-dat', 'Hồ sơ & cài đặt', 'profile-tab-settings'],
];

/** Hồ sơ: who is cooking (fixed plum band), then the food journal or the profile & settings, one tap apart. */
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

  const choose = (v: Tab) => {
    setOpenKey(null);
    setTab(v);
  };

  return (
    <Screen
      testID="screen-profile"
      scrollKey={tab}
      header={
        <ProfileBand
          tab={tab}
          onTab={choose}
          onEdit={() => {
            setOpenKey('profile');
            setTab('cai-dat');
          }}
        />
      }>
      {tab === 'nhat-ky' ? <JournalBody embedded /> : <SettingsBody key={openKey ?? 'all'} embedded openKey={openKey} />}
    </Screen>
  );
}

/** Name to show for an account: the part of the email before @, since accounts carry no display name. */
function accountName(email: string) {
  const local = email.split('@')[0]?.trim() ?? '';
  return local ? local[0].toUpperCase() + local.slice(1) : 'Tài khoản của bạn';
}

/**
 * Plum band continuing the app bar, like Hôm nay: avatar, name and email, and the edit button.
 * It stays put while the journal or settings scroll under it. Phones run it edge to edge; beside the
 * tablet rail it is a rounded card in the column.
 */
/**
 * Plum band of the Hồ sơ tab, fixed above the page so the journal / settings switch is always in
 * reach. Beside the rail it is one row (avatar, name, switch, edit); on an upright phone the switch
 * gets its own full-width row under the name.
 */
function ProfileBand({ onEdit, tab, onTab }: { onEdit: () => void; tab: Tab; onTab: (v: Tab) => void }) {
  const { c } = useTheme();
  const k = useScaled();
  const col = useContentColumn();
  const rail = useContext(NavRailContext);
  const { height } = useWindowDimensions();
  // A phone on its side: one slim row, so the journal keeps most of the short screen.
  const slim = rail && isCompactRail(height);
  const { user } = useSession();
  const email = user?.email ?? '';
  const initial = (email.trim()[0] ?? 'M').toUpperCase();
  const avatar = k(slim ? 40 : rail ? 54 : 52);

  const avatarEl = (
    <View
      aria-hidden
      style={{
        width: avatar,
        height: avatar,
        borderRadius: 999,
        backgroundColor: c.beige,
        borderWidth: slim ? 2 : 3,
        borderColor: 'rgba(255,255,255,0.35)',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ color: '#FFFFFF', ...FONT.bold, fontSize: Math.round(avatar * 0.44) }}>{initial}</Text>
    </View>
  );
  const nameEl = (
    <View style={{ flex: 1, minWidth: 0, gap: slim ? 0 : k(2) }}>
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={{ ...FONT.display, fontSize: k(slim ? 17 : 22), lineHeight: k(slim ? 22 : 28), color: '#FFFFFF', letterSpacing: -0.3 }}>
        {accountName(email)}
      </Text>
      <Text testID="profile-email" numberOfLines={1} style={{ ...FONT.medium, fontSize: k(slim ? 12 : 14), color: 'rgba(255,255,255,0.78)' }}>
        {email}
      </Text>
    </View>
  );
  const editEl = (
    <Pressable
      testID="profile-edit"
      accessibilityRole="button"
      accessibilityLabel="Sửa hồ sơ"
      onPress={onEdit}
      hitSlop={6}
      style={({ pressed }) => ({
        width: k(slim ? 36 : 42),
        height: k(slim ? 36 : 42),
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.16)',
      })}>
      <Icon name="edit" size={slim ? 18 : 20} color="#FFFFFF" />
    </Pressable>
  );
  const switchEl = <BandSwitch value={tab} onChange={onTab} slim={slim} stretch={!rail} />;

  return (
    <View
      testID="profile-header"
      style={[
        { backgroundColor: c.brand },
        rail
          ? {
              flexDirection: 'row',
              alignItems: 'center',
              gap: k(slim ? 12 : 14),
              borderRadius: k(slim ? 22 : 26),
              paddingHorizontal: k(slim ? 14 : 20),
              paddingVertical: k(slim ? 8 : 16),
              marginLeft: col.left,
              marginRight: col.right,
              marginTop: k(slim ? 12 : 16),
            }
          : {
              gap: k(14),
              paddingTop: k(4),
              paddingBottom: k(16),
              paddingLeft: col.left + k(4),
              paddingRight: col.right + k(4),
              borderBottomLeftRadius: k(26),
              borderBottomRightRadius: k(26),
            },
      ]}>
      {rail ? (
        <>
          {avatarEl}
          {nameEl}
          {switchEl}
          {editEl}
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(14) }}>
            {avatarEl}
            {nameEl}
            {editEl}
          </View>
          {switchEl}
        </>
      )}
    </View>
  );
}

/** Journal / settings switch on the plum band: a light track with the chosen segment in white (`stretch`: full width). */
function BandSwitch({ value, onChange, slim, stretch }: { value: Tab; onChange: (v: Tab) => void; slim: boolean; stretch?: boolean }) {
  const { c } = useTheme();
  const k = useScaled();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel="Hồ sơ"
      style={{ flexDirection: 'row', borderRadius: 999, padding: k(4), backgroundColor: 'rgba(255,255,255,0.14)' }}>
      {TAB_OPTIONS.map(([v, label, testID]) => {
        const on = v === value;
        return (
          <Pressable
            key={v}
            testID={testID}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(v)}
            style={({ pressed }) => ({
              flex: stretch ? 1 : undefined,
              height: k(slim ? 34 : 40),
              paddingHorizontal: k(slim ? 14 : 18),
              borderRadius: 999,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? '#FFFFFF' : pressed ? 'rgba(255,255,255,0.12)' : 'transparent',
            })}>
            <Text numberOfLines={1} style={{ ...(on ? FONT.bold : FONT.semibold), fontSize: k(slim ? 13 : 15), color: on ? c.brand : '#FFFFFF' }}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
