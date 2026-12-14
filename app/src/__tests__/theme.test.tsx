import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import * as RN from 'react-native';

import { dark, light, THEME_MODE_KEY, ThemeProvider, useTheme, type Palette } from '@/theme';

function ThemeProbe() {
  const { c, scheme, mode, setMode } = useTheme();
  return (
    <View>
      <Text testID="scheme">{scheme}</Text>
      <Text testID="mode">{mode}</Text>
      <Text testID="bg">{c.bg}</Text>
      <Text testID="border">{c.border}</Text>
      <Text testID="borderDashed">{c.borderDashed}</Text>
      <Pressable testID="pick-dark" onPress={() => setMode('dark')} />
      <Pressable testID="pick-system" onPress={() => setMode('system')} />
    </View>
  );
}

/** WCAG 2.x relative luminance and contrast ratio of two #RRGGBB colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const f = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** [foreground, background, minimum]: text pairs need 4.5:1, icons, borders and large marks 3:1. */
function pairs(p: Palette): [string, string, string, number][] {
  const fresh = (['tuoi', 'dung_som', 'dung_ngay', 'kiem_tra'] as const).flatMap((k) => [
    [`fresh.${k}/freshSoft`, p.fresh[k], p.freshSoft[k], 4.5] as [string, string, string, number],
    [`onFresh/fresh.${k}`, p.onFresh, p.fresh[k], 3] as [string, string, string, number],
  ]);
  return [
    ['text/bg', p.text, p.bg, 4.5],
    ['text/surface', p.text, p.surface, 4.5],
    ['text/surfaceAlt', p.text, p.surfaceAlt, 4.5],
    ['muted/bg', p.muted, p.bg, 4.5],
    ['muted/surface', p.muted, p.surface, 4.5],
    ['muted/surfaceAlt', p.muted, p.surfaceAlt, 4.5],
    ['accent/bg', p.accent, p.bg, 4.5],
    ['accent/surface', p.accent, p.surface, 4.5],
    ['accent/accentSoft', p.accent, p.accentSoft, 4.5],
    ['onAccent/accent', p.onAccent, p.accent, 4.5],
    ['onBrand/brand', p.onBrand, p.brand, 4.5],
    ['onEspresso/espresso', p.onEspresso, p.espresso, 4.5],
    ['herb/surface', p.herb, p.surface, 4.5],
    ['herb/herbSoft', p.herb, p.herbSoft, 4.5],
    ['onLime/lime', p.onLime, p.lime, 4.5],
    ['warn/warnSoft', p.warn, p.warnSoft, 4.5],
    ['danger/dangerSoft', p.danger, p.dangerSoft, 4.5],
    ['info/infoSoft', p.info, p.infoSoft, 4.5],
    ['border/surface', p.border, p.surface, 3],
    ['border/bg', p.border, p.bg, 3],
    ['espresso/surface (active tab)', p.espresso, p.surface, 3],
    ...fresh,
  ];
}

describe('tokens & ThemeProvider (light, dark, follow the device)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['light', light],
    ['dark', dark],
  ] as const)('%s palette meets WCAG AA for every text and icon pair', (_name, p) => {
    const failing = pairs(p)
      .map(([name, fg, bg, min]) => [name, Math.round(contrast(fg, bg) * 100) / 100, min] as const)
      .filter(([, ratio, min]) => ratio < min);
    expect(failing).toEqual([]);
  });

  it('dark palette has every token of the light one', () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
    expect(dark.bg).toBe('#17120F');
    expect(dark.brand).toBe('#5C1722');
  });

  it('exposes the clean high-contrast warm-kitchen light palette tokens', () => {
    expect(light.bg).toBe('#EFE5D8');
    expect(light.surface).toBe('#FBF8F1');
    expect(light.surfaceCard).toBe('#FBF8F1');
    expect(light.surfaceAlt).toBe('#EAE0D0');
    expect(light.text).toBe('#1C1917');
    expect(light.muted).toBe('#57534E');
    expect(light.accent).toBe('#B53827');
    expect(light.accentDisplay).toBe('#8F291B');
    expect(light.herb).toBe('#23633A');
    expect(light.border).toBe('#8A8178');
    expect(light.borderDashed).toBe('#9B9289');
    expect(light.hairline).toBe('#E0D4C2');
    expect(light.brand).toBe('#7A1E2B');
    expect(light.espresso).toBe('#3B2A20');
    expect(light.warn).toBe('#92400E');
    expect(light.info).toBe('#1D4ED8');
    expect(light.editorialSurface).toBe('#1C1917');
    expect(light.trayRim).toBe('#D6CFC7');
    expect(Object.keys(light.macroChart).sort()).toEqual(['carb', 'fiber', 'lipid', 'protein']);
    expect(light.macroChart).toEqual({
      carb: '#D97706',
      protein: '#B53827',
      lipid: '#23633A',
      fiber: '#3D6B0B',
    });
  });

  it('uses crisp warm-kitchen canvas when OS preference is light', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('light');
    await render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('scheme').props.children).toBe('light');
    });
    expect(screen.getByTestId('bg').props.children).toBe(light.bg);
    expect(screen.getByTestId('border').props.children).toBe('#8A8178');
    expect(screen.getByTestId('borderDashed').props.children).toBe('#9B9289');
  });

  it('stays light on a dark device when nothing was picked', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    await render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('mode').props.children).toBe('light');
    expect(screen.getByTestId('scheme').props.children).toBe('light');
    expect(screen.getByTestId('bg').props.children).toBe(light.bg);
  });

  it('follows the device when "Theo cài đặt của máy" was picked', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    await AsyncStorage.setItem(THEME_MODE_KEY, 'system');
    await render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('scheme').props.children).toBe('dark');
    });
    expect(screen.getByTestId('mode').props.children).toBe('system');
    expect(screen.getByTestId('bg').props.children).toBe(dark.bg);
  });

  it('a saved choice wins over the device, and a new choice is saved on the device', async () => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue('dark');
    await AsyncStorage.setItem(THEME_MODE_KEY, 'light');
    await render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('mode').props.children).toBe('light');
    });
    expect(screen.getByTestId('bg').props.children).toBe(light.bg);

    await act(async () => {
      fireEvent.press(screen.getByTestId('pick-dark'));
    });
    expect(screen.getByTestId('scheme').props.children).toBe('dark');
    expect(await AsyncStorage.getItem(THEME_MODE_KEY)).toBe('dark');

    await act(async () => {
      fireEvent.press(screen.getByTestId('pick-system'));
    });
    expect(screen.getByTestId('scheme').props.children).toBe('dark'); // the device is dark
    expect(await AsyncStorage.getItem(THEME_MODE_KEY)).toBe('system');
  });

  it.each([
    ['light', light],
    ['dark', dark],
  ] as const)('sets the Fraunces body font and the %s colorScheme on web', async (scheme, p) => {
    jest.spyOn(RN, 'useColorScheme').mockReturnValue(scheme);
    const origPlatform = RN.Platform.OS;
    const origDocument = (globalThis as unknown as { document?: unknown }).document;
    const origStorage = (globalThis as unknown as { localStorage?: unknown }).localStorage;
    const metaEl = { name: '', content: '' };
    const appended: unknown[] = [];
    const fakeDoc = {
      documentElement: { dataset: {} as Record<string, string>, style: { colorScheme: '' } },
      body: { style: { backgroundColor: '', fontFamily: '' } },
      head: { appendChild: (el: unknown) => appended.push(el) },
      querySelector: () => null,
      createElement: () => metaEl,
    };
    Object.defineProperty(RN.Platform, 'OS', { value: 'web', configurable: true });
    Object.defineProperty(globalThis, 'document', { value: fakeDoc, configurable: true });
    // "Theo cài đặt của máy" saved, so the (mocked) browser scheme decides.
    Object.defineProperty(globalThis, 'localStorage', {
      value: { getItem: (k: string) => (k === THEME_MODE_KEY ? 'system' : null) },
      configurable: true,
    });
    try {
      await render(
        <ThemeProvider>
          <ThemeProbe />
        </ThemeProvider>,
      );
      await waitFor(() => {
        expect(fakeDoc.body.style.fontFamily).toBe('Fraunces_400Regular, serif');
      });
      expect(fakeDoc.body.style.backgroundColor).toBe(p.bg);
      expect(fakeDoc.documentElement.style.colorScheme).toBe(scheme);
      expect(fakeDoc.documentElement.dataset.theme).toBe(scheme);
      expect(metaEl.content).toBe(p.brand);
      expect(appended).toHaveLength(1);
    } finally {
      Object.defineProperty(RN.Platform, 'OS', { value: origPlatform, configurable: true });
      Object.defineProperty(globalThis, 'document', { value: origDocument, configurable: true });
      Object.defineProperty(globalThis, 'localStorage', { value: origStorage, configurable: true });
    }
  });
});
