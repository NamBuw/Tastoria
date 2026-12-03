import { Stack } from 'expo-router';
import { Platform } from 'react-native';

/** Profile steps slide like native pages (Android uses the iOS-style slide) and can be swiped back. */
export default function OnboardingLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: 'transparent' },
        animation: Platform.OS === 'android' ? 'ios_from_right' : 'default',
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
      }}
    />
  );
}
