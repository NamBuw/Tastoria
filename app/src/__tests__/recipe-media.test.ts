/* eslint-disable @typescript-eslint/no-require-imports */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, render } from '@testing-library/react-native';
import React from 'react';

import { FOOD_PHOTOS, recipePhotoFor } from '@/components/Brand';
import { RecipePhoto } from '@/components/RecipePhoto';
import {
  __resetRecipeMediaForTests,
  __setRecipeMediaManifestForTests,
  MEDIA_ORIGIN,
  normalizeRecipeKey,
  RECIPE_MEDIA_MANIFEST_URL,
  refreshRecipeMediaManifest,
  resolveRecipePhoto,
} from '@/lib/recipeMedia';

jest.mock('expo-image', () => {
  const ReactLib = require('react');
  const { Text, View } = require('react-native');
  let lastProps: Record<string, unknown> | null = null;
  return {
    Image: (props: Record<string, unknown>) => {
      lastProps = props;
      const src = props.source;
      const label =
        typeof src === 'object' && src && 'uri' in src
          ? String((src as { uri?: string }).uri ?? '')
          : `local:${String(src ?? '')}`;
      return ReactLib.createElement(
        View,
        { accessibilityLabel: props.accessibilityLabel, testID: props.testID, style: props.style },
        ReactLib.createElement(Text, { testID: 'mock-image-src' }, label),
      );
    },
    __getLastProps: () => lastProps,
    __resetLastProps: () => {
      lastProps = null;
    },
  };
});

type MockExpoImage = {
  __getLastProps: () => Record<string, unknown> | null;
  __resetLastProps: () => void;
};
const mockExpoImage = require('expo-image') as MockExpoImage;

describe('recipeMedia & <RecipePhoto>', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    __resetRecipeMediaForTests();
    mockExpoImage.__resetLastProps();
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    __resetRecipeMediaForTests();
  });

  it('normalizes Vietnamese recipe names to NFC lowercase single-spaced keys', () => {
    const nfd = 'Ca\u0301   Kho   To\u0323\u0302';
    expect(normalizeRecipeKey(`  ${nfd} \n`)).toBe('cá kho tộ');
    expect(normalizeRecipeKey('Thịt  Kho\tTrứng')).toBe('thịt kho trứng');
  });

  it('resolves local fallback when no manifest is loaded', () => {
    const local = recipePhotoFor('Thịt kho tàu', 'man', 'kho');
    expect(resolveRecipePhoto('Thịt kho tàu', 'man', 'kho')).toEqual({
      source: local,
      fallback: local,
    });
  });

  it('resolves manifest URI with encoded version when present', () => {
    const local = recipePhotoFor('Cá kho tộ', 'man', 'kho');
    expect(
      resolveRecipePhoto('  Cá  kho tộ ', 'man', 'kho', {
        v: '2026-12 v1',
        by_name: { 'cá kho tộ': 'ca-kho-to.webp' },
      }),
    ).toEqual({
      source: { uri: `${MEDIA_ORIGIN}/media/recipes/ca-kho-to.webp?v=2026-12%20v1` },
      fallback: local,
    });

    expect(
      resolveRecipePhoto('Cá kho tộ', 'man', 'kho', {
        v: '',
        by_name: { 'cá kho tộ': 'ca-kho-to.webp' },
      }),
    ).toEqual({
      source: { uri: `${MEDIA_ORIGIN}/media/recipes/ca-kho-to.webp` },
      fallback: local,
    });
  });

  it('rejects unsafe or non-webp filenames in manifests', () => {
    const local = recipePhotoFor('Phở bò', 'man');
    const badNames = [
      '../sources.json',
      'sub/pho-bo.webp',
      'sources.json',
      'pho-bo.png',
      '-pho-bo.webp',
      'Pho-Bo.webp',
      'pho-bo.webp?raw=1',
      '..webp',
    ];
    for (const bad of badNames) {
      expect(
        resolveRecipePhoto('Phở bò', 'man', undefined, {
          v: '1',
          by_name: { 'phở bò': bad },
        }),
      ).toEqual({
        source: local,
        fallback: local,
      });
    }
  });

  it('refreshes manifest from network, sanitizes entries, and persists to AsyncStorage', async () => {
    const mockFetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        v: 'rev-1',
        by_name: {
          'Cá   Kho Tộ': 'ca-kho-to.webp',
          'Món Xấu': '../etc/passwd',
          'Sai Đuôi': 'image.png',
        },
      }),
    }));
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const manifest = await refreshRecipeMediaManifest(true);
    expect(mockFetch).toHaveBeenCalledWith(RECIPE_MEDIA_MANIFEST_URL);
    expect(manifest).toEqual({
      v: 'rev-1',
      by_name: { 'cá kho tộ': 'ca-kho-to.webp' },
    });

    const saved = await AsyncStorage.getItem('tastoria.recipe_media_manifest.v1');
    expect(saved).not.toBeNull();
    expect(JSON.parse(saved as string)).toEqual({
      v: 'rev-1',
      by_name: { 'cá kho tộ': 'ca-kho-to.webp' },
    });

    const resolved = resolveRecipePhoto('cá kho tộ', 'man', 'kho');
    expect(resolved.source).toEqual({
      uri: `${MEDIA_ORIGIN}/media/recipes/ca-kho-to.webp?v=rev-1`,
    });
  });

  it('silently ignores 404, malformed JSON, and network errors while keeping cached manifest', async () => {
    __setRecipeMediaManifestForTests({
      v: 'cached',
      by_name: { 'phở bò': 'pho-bo.webp' },
    });

    globalThis.fetch = jest.fn(async () => ({ ok: false, status: 404 })) as unknown as typeof fetch;
    await expect(refreshRecipeMediaManifest(true)).resolves.toEqual({
      v: 'cached',
      by_name: { 'phở bò': 'pho-bo.webp' },
    });

    globalThis.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => {
        throw new SyntaxError('Unexpected token');
      },
    })) as unknown as typeof fetch;
    await expect(refreshRecipeMediaManifest(true)).resolves.toEqual({
      v: 'cached',
      by_name: { 'phở bò': 'pho-bo.webp' },
    });

    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    await expect(refreshRecipeMediaManifest(true)).resolves.toEqual({
      v: 'cached',
      by_name: { 'phở bò': 'pho-bo.webp' },
    });
  });

  it('<RecipePhoto> switches from remote URI to local fallback when onError fires', async () => {
    __setRecipeMediaManifestForTests({
      v: 'v2',
      by_name: { 'mắm tép chưng thịt': 'mam-tep-chung-thit.webp' },
    });

    const screen = await render(
      React.createElement(RecipePhoto, {
        name: 'Mắm tép chưng thịt',
        slot: 'man',
        testID: 'dish-photo',
        accessibilityLabel: 'Mắm tép chưng thịt',
      }),
    );

    expect(screen.getByTestId('mock-image-src').props.children).toBe(
      `${MEDIA_ORIGIN}/media/recipes/mam-tep-chung-thit.webp?v=v2`,
    );
    const initialProps = mockExpoImage.__getLastProps();
    expect(initialProps?.cachePolicy).toBe('disk');
    expect(initialProps?.placeholder).toBe(FOOD_PHOTOS.caramelPork);
    expect(typeof initialProps?.onError).toBe('function');

    await act(async () => {
      (initialProps?.onError as () => void)();
    });

    const fallbackProps = mockExpoImage.__getLastProps();
    expect(fallbackProps?.source).toBe(FOOD_PHOTOS.caramelPork);
    expect(fallbackProps?.placeholder).toBeUndefined();
    expect(fallbackProps?.onError).toBeUndefined();
  });
});
