import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';

import { space } from './tokens';

/**
 * Centralized responsive breakpoints for Mỹ Vị web + native surfaces.
 * Keeps individual `.tsx` screens free of duplicated inline width checks.
 */
export function useLayout() {
  const { width } = useWindowDimensions();
  const isCompactPhone = width < 380;
  const isTinyPhone = width < 360;
  const isMobile = width < 768;
  const isTabletUp = width >= 768;
  const isTablet = isTabletUp && width < 1024;
  const isWide = width >= 960;
  const isDesktop = width >= 1024;
  const padX = isTabletUp ? space.xl : space.lg;
  const recipeCols = isDesktop ? 3 : isTabletUp ? 2 : 1;
  const traySize = Math.min(width - 48, isDesktop ? 340 : 280);

  return {
    width,
    isCompactPhone,
    isTinyPhone,
    isMobile,
    isTablet,
    isTabletUp,
    isWide,
    isDesktop,
    padX,
    recipeCols,
    traySize,
  };
}

/** From this width the app shows the floating rail and one centred column (iPad mini is 744). */
export const TABLET_MIN = 700;

/** Widest content column on tablet and web; every screen reads as one calm column like the iPad design. */
export const COLUMN_MAX = 680;

/** Floating navigation rail on tablet and web (≥TABLET_MIN): position and size in points. */
export const RAIL = { left: 16, top: 42, width: 84, gap: 24 } as const;

export function containerMaxWidth(width: number, _variant?: 'workspace' | 'focused'): number | undefined {
  return width >= TABLET_MIN ? COLUMN_MAX : undefined;
}

/**
 * Horizontal insets of the content column at a given window width.
 * Below TABLET_MIN the column is the full width minus the phone gutter. From there it is at most
 * {@link COLUMN_MAX} wide and centred, but never under the floating rail when one is shown.
 */
export function contentColumn(width: number, rail: boolean): { left: number; right: number } {
  if (width < TABLET_MIN) {
    const pad = space.lg;
    return { left: pad, right: pad };
  }
  const minLeft = rail ? RAIL.left + RAIL.width + RAIL.gap : space.xxl;
  const minRight = space.xxl;
  const col = Math.max(0, Math.min(COLUMN_MAX, width - minLeft - minRight));
  const left = Math.max(minLeft, Math.round((width - col) / 2));
  return { left, right: Math.max(minRight, width - left - col) };
}

/** True inside tab screens while the floating rail is on screen (tablet and web). */
export const NavRailContext = createContext(false);

export function useContentColumn(): { left: number; right: number } {
  const { width } = useWindowDimensions();
  const rail = useContext(NavRailContext);
  return contentColumn(width, rail);
}
