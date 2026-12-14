import { useFocusEffect, useNavigation } from 'expo-router';
import { useCallback } from 'react';
import { Dimensions, Platform } from 'react-native';

function isPhone(): boolean {
  if (Platform.OS === 'ios') return !Platform.isPad;
  const { width, height } = Dimensions.get('screen');
  return Platform.OS === 'android' && Math.min(width, height) < 600;
}

/**
 * Keeps a phone upright while the calling tab is in front. Tablets and web turn freely. The tabs are one screen of
 * the root stack, and it is that native screen which decides how the phone may turn.
 */
export function usePhonePortrait() {
  const stack = useNavigation().getParent();
  useFocusEffect(
    useCallback(() => {
      if (!stack || !isPhone()) return;
      stack.setOptions({ orientation: 'portrait_up' });
      return () => stack.setOptions({ orientation: 'default' });
    }, [stack]),
  );
}
