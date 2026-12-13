import { useIsFocused, useRoute } from 'expo-router';
import { createContext, type ReactNode, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform } from 'react-native';

/** Tab routes in bar / rail order (top to bottom on the rail, left to right on the bar). */
export const TAB_ORDER = ['bep', 'mam', 'quet-tab', 'tro-ly', 'ho-so'] as const;

/** Hidden routes belong to a visible tab: they light it up and move like it. */
export const TAB_OWNER: Record<string, string> = { 'nhat-ky': 'ho-so', 'di-cho': 'mam' };

type TabMotion = { vertical: boolean; swap: (index: number) => number };

/**
 * Present inside the tab navigator only. `vertical` follows the rail (tablets, phones on their side);
 * `swap(index)` records the newly shown tab and returns the one shown before (-1 at start), so the
 * next page knows which side to come from.
 */
export const TabMotionContext = createContext<TabMotion | null>(null);

export function useTabMotionValue(vertical: boolean): TabMotion {
  const last = useRef(-1);
  const swap = useCallback((index: number) => {
    const prev = last.current;
    last.current = index;
    return prev;
  }, []);
  return useMemo(() => ({ vertical, swap }), [vertical, swap]);
}

/**
 * Entrance of a tab page when it gains focus: it slides in from the side of the tab it replaces
 * (sideways under the bottom bar, up/down beside the rail) and brightens from 35% to full.
 *
 * The page itself animates, not the navigator's scene: the navigator's shift interpolation fights
 * react-native-screens detaching inactive scenes on iOS and could leave a page faded out. Here the
 * animation always ends at rest (offset 0, opacity 1) and a page that was never animated is simply shown.
 */
export function TabEnter({ children }: { children: ReactNode }) {
  const motion = useContext(TabMotionContext);
  const route = useRoute();
  const focused = useIsFocused();
  const index = TAB_ORDER.indexOf((TAB_OWNER[route.name] ?? route.name) as (typeof TAB_ORDER)[number]);
  const [v] = useState(() => new Animated.Value(0));

  // Layout effect: the start offset is set before the newly focused page is painted, so it never shows
  // for a frame at rest and then jumps back to slide in.
  useLayoutEffect(() => {
    if (!focused || !motion) return;
    const prev = motion.swap(index);
    if (prev < 0 || index < 0 || prev === index) {
      v.setValue(0);
      return;
    }
    v.setValue(index > prev ? 1 : -1);
    const anim = Animated.timing(v, {
      toValue: 0,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    anim.start(({ finished }) => {
      if (!finished) v.setValue(0);
    });
    return () => anim.stop();
  }, [focused, index, motion, v]);

  const offset = v.interpolate({ inputRange: [-1, 0, 1], outputRange: [-40, 0, 40] });
  return (
    <Animated.View
      style={{
        flex: 1,
        opacity: v.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.35, 1, 0.35] }),
        transform: [motion?.vertical ? { translateY: offset } : { translateX: offset }],
      }}>
      {children}
    </Animated.View>
  );
}
