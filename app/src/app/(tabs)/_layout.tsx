import { Tabs } from 'expo-router/js-tabs';
import { useWindowDimensions, View } from 'react-native';

import { BottomNav, NavRail, TopBar } from '@/components/AppNav';
import { TabMotionContext, useTabMotionValue } from '@/components/tabMotion';
import { NavRailContext, showsRail, useTheme } from '@/theme';

/**
 * Five tabs (Hôm nay · Nấu ăn · Quét · Tủ lạnh · Hồ sơ) under a plum app bar.
 * Phones held upright get a bottom tab bar and pages slide in sideways; tablets, web and phones turned
 * sideways get the same items as a floating vertical rail on the left, pages slide in up/down, and
 * each screen keeps its content in one column beside the rail (two columns in landscape).
 */
export default function TabsLayout() {
  const { c } = useTheme();
  const { width, height } = useWindowDimensions();
  const rail = showsRail(width, height);
  const motion = useTabMotionValue(rail);
  return (
    <NavRailContext.Provider value={rail}>
      <TabMotionContext.Provider value={motion}>
        <View style={{ flex: 1 }}>
          <TopBar />
          <View style={{ flex: 1 }}>
            <Tabs
              tabBar={(props) => (rail ? <NavRail {...props} /> : <BottomNav {...props} />)}
              screenOptions={{
                headerShown: false,
                sceneStyle: { backgroundColor: c.bg },
                // Pages animate themselves on focus (TabEnter in Screen); the navigator only swaps them.
                animation: 'none',
                // Mount all five tabs up front so the first visit to each is already rendered.
                lazy: false,
              }}>
              <Tabs.Screen name="bep" options={{ title: 'Hôm nay' }} />
              <Tabs.Screen name="mam" options={{ title: 'Nấu ăn' }} />
              <Tabs.Screen name="quet-tab" options={{ title: 'Quét & Ghi' }} />
              <Tabs.Screen name="kho" options={{ title: 'Tủ lạnh' }} />
              <Tabs.Screen name="ho-so" options={{ title: 'Hồ sơ' }} />
              {/* Hidden routes are only reached by links, so they stay lazy. */}
              <Tabs.Screen name="nhat-ky" options={{ href: null, title: 'Nhật ký ăn uống', lazy: true }} />
              <Tabs.Screen name="di-cho" options={{ href: null, title: 'Đi chợ', lazy: true }} />
            </Tabs>
          </View>
        </View>
      </TabMotionContext.Provider>
    </NavRailContext.Provider>
  );
}
