import { type BottomTabNavigationOptions, SceneStyleInterpolators, Tabs } from 'expo-router/js-tabs';
import { Easing, useWindowDimensions, View } from 'react-native';

import { BottomNav, NavRail, TopBar } from '@/components/AppNav';
import { NavRailContext, showsRail, useTheme } from '@/theme';

type SceneInterpolator = NonNullable<BottomTabNavigationOptions['sceneStyleInterpolator']>;

/** Soft deceleration shared by both tab transitions. */
const TAB_SPEC: BottomTabNavigationOptions['transitionSpec'] = {
  animation: 'timing',
  config: { duration: 220, easing: Easing.out(Easing.cubic) },
};

/**
 * Tablet rail is vertical, so pages move up and down: the tab below the current one rises from
 * underneath, the one above drops in from the top (route order = rail order, top to bottom).
 */
const forVerticalShift: SceneInterpolator = ({ current }) => {
  return {
    sceneStyle: {
      opacity: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }),
      transform: [{ translateY: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-48, 0, 48] }) }],
    },
  };
};

/**
 * Five tabs (Hôm nay · Nấu ăn · Quét · Tủ lạnh · Hồ sơ) under a plum app bar.
 * Phones held upright get a bottom tab bar and pages slide sideways; tablets, web and phones turned
 * sideways get the same items as a floating vertical rail on the left, pages slide up and down, and each screen keeps its content in one
 * column beside the rail (two columns in landscape).
 */
export default function TabsLayout() {
  const { c } = useTheme();
  const { width, height } = useWindowDimensions();
  const rail = showsRail(width, height);
  return (
    <NavRailContext.Provider value={rail}>
      <View style={{ flex: 1 }}>
        <TopBar />
        <View style={{ flex: 1 }}>
          <Tabs
            tabBar={(props) => (rail ? <NavRail {...props} /> : <BottomNav {...props} />)}
            screenOptions={{
              headerShown: false,
              sceneStyle: { backgroundColor: c.bg },
              animation: 'shift',
              transitionSpec: TAB_SPEC,
              sceneStyleInterpolator: rail ? forVerticalShift : SceneStyleInterpolators.forShift,
            }}>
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
