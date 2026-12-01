import { Tabs } from 'expo-router/js-tabs';
import { useWindowDimensions, View } from 'react-native';

import { BottomNav, NavRail, TopBar } from '@/components/AppNav';
import { NavRailContext, TABLET_MIN, useTheme } from '@/theme';

/**
 * Five tabs (Hôm nay · Nấu ăn · Quét · Tủ lạnh · Hồ sơ) under a plum app bar.
 * Phones get a bottom tab bar; from TABLET_MIN (700px) the same items float as a vertical rail on the left and
 * each screen keeps its content in one column beside it.
 */
export default function TabsLayout() {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const rail = width >= TABLET_MIN;
  return (
    <NavRailContext.Provider value={rail}>
      <View style={{ flex: 1 }}>
        <TopBar />
        <View style={{ flex: 1 }}>
          <Tabs
            tabBar={(props) => (rail ? <NavRail {...props} /> : <BottomNav {...props} />)}
            screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}>
            <Tabs.Screen name="bep" options={{ title: 'Hôm nay' }} />
            <Tabs.Screen name="mam" options={{ title: 'Nấu ăn' }} />
            <Tabs.Screen name="quet-tab" options={{ title: 'Quét & Ghi' }} />
            <Tabs.Screen name="kho" options={{ title: 'Tủ lạnh' }} />
            <Tabs.Screen name="ho-so" options={{ title: 'Hồ sơ' }} />
            <Tabs.Screen name="nhat-ky" options={{ href: null, title: 'Nhật ký ăn uống' }} />
            <Tabs.Screen name="di-cho" options={{ href: null, title: 'Đi chợ' }} />
          </Tabs>
        </View>
      </View>
    </NavRailContext.Provider>
  );
}
