import { Stack } from 'expo-router';

/** Đăng nhập ↔ Đăng ký cross-fade: both are full-bleed photo screens, a slide would tear the photo. */
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' }, animation: 'fade' }} />;
}
