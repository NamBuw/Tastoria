import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Fraunces_400Regular, Fraunces_500Medium, Fraunces_600SemiBold, Fraunces_700Bold } from '@expo-google-fonts/fraunces';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavThemeProvider, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { SessionProvider, useSession } from '@/auth/session';
import { StackHeader } from '@/components/AppNav';
import { PaperBackground } from '@/components/Brand';
import { startOutbox } from '@/lib/outbox';
import { FONT, ThemeProvider, useTheme } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => { });


/** Auth hero photo screens keep light status bar icons; airy cream/sand pages use dark icons in light mode. */
const DARK_HERO_PAGES = new Set(['dang-nhap', 'dang-ky']);

/** Routes reachable without an account. */
const PUBLIC = new Set(['dang-nhap', 'dang-ky', 'quen-mat-khau', 'dat-lai-mat-khau', 'xac-minh-email', 'khao-sat']);

export default function RootLayout() {
  const [loaded] = useFonts({
    Newsreader_500Medium: require('../../assets/fonts/Newsreader_500Medium.ttf'),
    Newsreader_600SemiBold: require('../../assets/fonts/Newsreader_600SemiBold.ttf'),
    Newsreader_700Bold: require('../../assets/fonts/Newsreader_700Bold.ttf'),
    BeVietnamPro_400Regular: require('../../assets/fonts/BeVietnamPro_400Regular.ttf'),
    BeVietnamPro_500Medium: require('../../assets/fonts/BeVietnamPro_500Medium.ttf'),
    BeVietnamPro_600SemiBold: require('../../assets/fonts/BeVietnamPro_600SemiBold.ttf'),
    BeVietnamPro_700Bold: require('../../assets/fonts/BeVietnamPro_700Bold.ttf'),
    // All app text is Fraunces: see FONT in theme/tokens.
    Fraunces_400Regular,
    Fraunces_500Medium,
    Fraunces_600SemiBold,
    Fraunces_700Bold,
  });
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (n, e) => n < 2 && (!(e instanceof ApiError) || e.status === 0 || e.status >= 500),
            staleTime: 15_000,
          },
        },
      }),
  );
  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => { });
  }, [loaded]);
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <QueryClientProvider client={qc}>
          <SessionProvider>
            <Shell />
          </SessionProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Shell() {
  const { c, scheme } = useTheme();
  const { status, isNewAccount, consumeNewAccount } = useSession();
  const segments = useSegments();
  const router = useRouter();
  const first = segments.find((s) => !s.startsWith('(')) ?? '';

  useEffect(() => {
    if (status === 'loading') return;
    const isPublic = PUBLIC.has(first);
    if (status === 'signedOut' && !isPublic) router.replace('/dang-nhap');
    if (status === 'signedIn' && first === 'dang-nhap') router.replace('/bep');
    if (status === 'signedIn' && first === 'dang-ky') {
      if (isNewAccount) {
        consumeNewAccount?.();
        router.replace('/onboarding');
      } else {
        router.replace('/bep');
      }
    }
  }, [status, first, router, isNewAccount, consumeNewAccount]);

  useEffect(() => (status === 'signedIn' ? startOutbox() : undefined), [status]);

  const navTheme = {
    ...(scheme === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
      ...(scheme === 'dark' ? DarkTheme : DefaultTheme).colors,
      background: 'transparent',
      card: c.surface,
      text: c.text,
      border: c.hairline,
      primary: c.accent,
      notification: c.accent,
    },
  };

  return (
    <PaperBackground testID="app-root">
      <StatusBar style={scheme === 'light' && !DARK_HERO_PAGES.has(first) ? 'dark' : 'light'} />
      <NavThemeProvider value={navTheme}>
        <Stack
          screenOptions={{
            // Airy light header drawn by StackHeader on the cream canvas so swipe-back moves the page as one block.
            header: (props) => <StackHeader {...props} />,
            headerStyle: { backgroundColor: c.bg },
            headerTintColor: c.text,
            headerTitleStyle: { ...FONT.semibold, color: c.text },
            headerShadowVisible: false,
            headerTransparent: false,
            headerLargeTitle: false,
            headerBlurEffect: undefined,
            contentStyle: { backgroundColor: c.bg },
            headerBackTitle: 'Quay lại',
            // Native page transitions: iOS push with parallax and swipe-back from anywhere on the screen;
            // Android gets the same right-to-left slide instead of the default fade-up.
            animation: Platform.OS === 'android' ? 'ios_from_right' : 'default',
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
            animationMatchesGesture: true,
          }}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="(auth)" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="onboarding" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="quet/index" options={{ title: '', headerBackTitle: 'Quay lại' }} />
          <Stack.Screen name="quet/[id]" options={{ title: '', headerBackTitle: 'Quay lại' }} />
          <Stack.Screen name="nau/[id]" options={{ title: '', headerBackTitle: 'Quay lại' }} />
          <Stack.Screen name="nau-xong/[id]" options={{ title: 'Nấu xong' }} />
          <Stack.Screen name="mon/[id]" options={{ title: 'Món' }} />
          <Stack.Screen name="kham-pha" options={{ title: '', headerBackTitle: 'Quay lại' }} />
          <Stack.Screen name="quan-tri" options={{ title: 'Quản trị hệ thống' }} />
          <Stack.Screen name="cai-dat" options={{ title: 'Hồ sơ & cài đặt' }} />
          <Stack.Screen name="di-cho" options={{ title: 'Đi chợ' }} />
          <Stack.Screen name="nhat-ky" options={{ title: 'Nhật ký ăn uống' }} />
          <Stack.Screen name="khao-sat" options={{ title: 'Khảo sát gu món ăn' }} />
          <Stack.Screen name="dat-lai-mat-khau" options={{ title: 'Đặt lại mật khẩu' }} />
          <Stack.Screen name="xac-minh-email" options={{ title: 'Xác minh email' }} />
        </Stack>
      </NavThemeProvider>
    </PaperBackground>
  );
}
