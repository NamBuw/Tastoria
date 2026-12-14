import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SystemUI from 'expo-system-ui';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { dark, light, type Palette } from './tokens';

export * from './layout';
export * from './tokens';

/** What the person picked in Cài đặt → Giao diện. `system` follows the phone or browser. */
export type ThemeMode = 'system' | 'light' | 'dark';

/** Light until the person picks another mode in Cài đặt, even on a phone or browser set to dark. */
export const DEFAULT_THEME_MODE: ThemeMode = 'light';
export type Scheme = 'light' | 'dark';

type Theme = {
  c: Palette;
  scheme: Scheme;
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
};

/**
 * Device-wide, not per account (a display choice, like font size): kept on this device only, never sent to
 * the server, and left in place on sign-out (purgeUserCaches only clears `tastoria.u.<id>.*`).
 */
export const THEME_MODE_KEY = 'tastoria.theme_mode.v1';

const isMode = (v: unknown): v is ThemeMode => v === 'system' || v === 'light' || v === 'dark';

/** On web AsyncStorage is localStorage, so the saved choice can be read before the first paint (no flash). */
function readModeSync(): ThemeMode | null {
  if (Platform.OS !== 'web') return null;
  try {
    const v = globalThis.localStorage?.getItem(THEME_MODE_KEY);
    return isMode(v) ? v : null;
  } catch {
    return null;
  }
}

const ThemeCtx = createContext<Theme>({
  c: light,
  scheme: 'light',
  mode: DEFAULT_THEME_MODE,
  setMode: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const os = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(() => readModeSync() ?? DEFAULT_THEME_MODE);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    AsyncStorage.getItem(THEME_MODE_KEY)
      .then((v) => {
        if (alive && isMode(v)) setModeState(v);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    AsyncStorage.setItem(THEME_MODE_KEY, m).catch(() => {});
  }, []);

  const scheme: Scheme = mode === 'system' ? (os === 'dark' ? 'dark' : 'light') : mode;
  const c = scheme === 'dark' ? dark : light;

  useEffect(() => {
    if (Platform.OS !== 'web') {
      // Root view behind screens and transitions (Android needs expo-system-ui for this).
      SystemUI.setBackgroundColorAsync(c.bg).catch(() => {});
      return;
    }
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = scheme;
    document.documentElement.style.colorScheme = scheme;
    if (document.body) {
      document.body.style.backgroundColor = c.bg;
      document.body.style.fontFamily = 'Fraunces_400Regular, serif';
    }
    let meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = c.brand;
  }, [c, scheme]);

  const value = useMemo<Theme>(() => ({ c, scheme, mode, setMode }), [c, scheme, mode, setMode]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeCtx);
}
