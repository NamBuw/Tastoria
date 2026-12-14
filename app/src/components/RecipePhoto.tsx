import { Image, type ImageStyle } from 'expo-image';
import { useState } from 'react';
import type { StyleProp } from 'react-native';

import type { FoodPhotoSource } from '@/components/Brand';
import { useRecipePhoto } from '@/lib/recipeMedia';

function extractUri(src: unknown): string | null {
  if (typeof src === 'object' && src !== null && 'uri' in src) {
    const uri = (src as { uri?: unknown }).uri;
    return typeof uri === 'string' && uri.length > 0 ? uri : null;
  }
  return null;
}

export function RecipePhoto({
  name,
  slot,
  methodCode,
  fallbackOverride,
  style,
  transition,
  accessibilityLabel,
  accessibilityIgnoresInvertColors,
  testID,
}: {
  name?: string | null;
  slot?: string | null;
  methodCode?: string | null;
  fallbackOverride?: FoodPhotoSource | null;
  style?: StyleProp<ImageStyle>;
  transition?: number;
  accessibilityLabel?: string;
  accessibilityIgnoresInvertColors?: boolean;
  testID?: string;
}) {
  const { source, fallback } = useRecipePhoto(name, slot, methodCode);
  const [failedUri, setFailedUri] = useState<string | null>(null);

  const remoteUri = extractUri(source);
  const effectiveFallback = fallback ?? fallbackOverride ?? null;
  const effectiveSource = remoteUri && failedUri === remoteUri ? effectiveFallback : (source ?? effectiveFallback);

  if (!effectiveSource) return null;

  const showRemote = Boolean(remoteUri && failedUri !== remoteUri);
  return (
    <Image
      testID={testID}
      source={effectiveSource}
      placeholder={showRemote && effectiveFallback ? effectiveFallback : undefined}
      placeholderContentFit="cover"
      cachePolicy="disk"
      contentFit="cover"
      transition={transition}
      style={style}
      accessibilityLabel={accessibilityLabel}
      accessibilityIgnoresInvertColors={accessibilityIgnoresInvertColors}
      onError={showRemote && remoteUri ? () => setFailedUri(remoteUri) : undefined}
    />
  );
}
