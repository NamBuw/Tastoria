import { Platform } from 'react-native';

/** Hide decorative SVG from assistive tech; the native-only props are not valid DOM attributes on web. */
export const SVG_HIDDEN =
  Platform.OS === 'web' ? ({ 'aria-hidden': true } as object) : { accessibilityElementsHidden: true, importantForAccessibility: 'no' as const };
