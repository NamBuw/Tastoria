import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { space } from './tokens';

/** From this width the app shows the floating rail and one centred column (iPad mini is 744). */
export const TABLET_MIN = 700;

/** Content column on portrait tablets: one calm column like the iPad design. */
export const COLUMN_MAX = 680;

/** Content column on landscape tablets and wide web windows, where screens split into two columns. */
export const COLUMN_WIDE = 1120;

/** Floating navigation rail on tablet and web (≥TABLET_MIN): position and size in points. */
export const RAIL = { left: 16, top: 42, width: 100, compactWidth: 68, gap: 24 } as const;

/** A phone on its side gets the slim, icon-only rail: the window is too short for labels. */
export function isCompactRail(height: number): boolean {
  return height < 500;
}

/**
 * Size factor for type, icons, controls and spacing, from the screen area (so it does not change when
 * the device turns). Phones are measured against iPhone 16 (393×852): iPhone SE ≈ 0.86, Pro Max ≈ 1.08.
 * Tablets against iPad mini (744×1133): iPad Pro 13" and big Android tablets up to 1.12.
 */
export function uiScale(width: number, height: number): number {
  const phone = Math.min(width, height) < 600;
  const ref = phone ? 393 * 852 : 744 * 1133;
  const raw = Math.sqrt((width * height) / ref);
  const s = phone ? Math.min(1.08, Math.max(0.86, raw)) : Math.min(1.12, Math.max(1, raw));
  return Math.round(s * 100) / 100;
}

export function useUiScale(): number {
  const { width, height } = useWindowDimensions();
  return uiScale(width, height);
}

/** Scale a size in points by the device factor (see {@link uiScale}), rounded to whole points. */
export function useScaled(): (n: number) => number {
  const s = useUiScale();
  return (n: number) => Math.round(n * s);
}

/**
 * The floating vertical rail replaces the bottom tab bar on tablets and web (≥TABLET_MIN) and on any
 * phone turned sideways, where the screen is too short for a bottom bar.
 */
export function showsRail(width: number, height: number): boolean {
  return width >= TABLET_MIN || width > height;
}

/**
 * Landscape tablet (iPad, Android tablet) or wide web window: wider than tall and at least 900 wide.
 * Screens then use {@link COLUMN_WIDE} and lay their sections out side by side.
 */
export function isWideLayout(width: number, height: number): boolean {
  return width >= 900 && width > height;
}

export function containerMaxWidth(width: number, _variant?: 'workspace' | 'focused'): number | undefined {
  return width >= TABLET_MIN ? COLUMN_MAX : undefined;
}

/**
 * Horizontal insets of the content column at a given window width.
 * Below TABLET_MIN the column is the full width minus the phone gutter. From there it is at most
 * {@link COLUMN_MAX} wide ({@link COLUMN_WIDE} when `wide`) and centred, but never under the floating
 * rail when one is shown.
 */
export function contentColumn(width: number, rail: boolean, wide = false, railWidth: number = RAIL.width): { left: number; right: number } {
  if (width < TABLET_MIN) {
    const pad = space.lg;
    // A phone on its side keeps the rail on the left: content starts just past it.
    return { left: rail ? RAIL.left + railWidth + pad : pad, right: pad };
  }
  const minLeft = rail ? RAIL.left + railWidth + RAIL.gap : space.xxl;
  const minRight = space.xxl;
  const col = Math.max(0, Math.min(wide ? COLUMN_WIDE : COLUMN_MAX, width - minLeft - minRight));
  const left = Math.max(minLeft, Math.round((width - col) / 2));
  return { left, right: Math.max(minRight, width - left - col) };
}

/** True inside tab screens while the floating rail is on screen (tablet and web). */
export const NavRailContext = createContext(false);

/**
 * Insets of the content column for the current window, rail and orientation, plus its real width.
 * The side safe areas (notch / rounded corners of a phone on its side) are part of the insets, so a
 * grid laid out to `width` always fits.
 */
export function useContentColumn(): { left: number; right: number; width: number; wide: boolean } {
  const { width, height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const rail = useContext(NavRailContext);
  const wide = isWideLayout(width, height);
  const inner = width - safe.left - safe.right;
  const col = contentColumn(inner, rail, wide, isCompactRail(height) ? RAIL.compactWidth : RAIL.width);
  const left = col.left + safe.left;
  const right = col.right + safe.right;
  return { left, right, width: width - left - right, wide };
}

/**
 * How many tiles of at least `minTile` points fit across `width` with `gap` between them, between
 * `min` and `max`. Grids use it so they fill a phone on its side or a landscape tablet.
 */
export function gridColumns(width: number, minTile: number, gap: number, min = 2, max = 4): number {
  const fit = Math.floor((width + gap) / (minTile + gap));
  return Math.max(min, Math.min(max, fit));
}

/**
 * Centralized responsive breakpoints for Mỹ Vị web + native surfaces.
 * Keeps individual `.tsx` screens free of duplicated inline width checks.
 * `isWide` means a landscape tablet or wide window: put sections side by side.
 * `recipeCols` follows the real content column, not the window.
 */
export function useLayout() {
  const { width } = useWindowDimensions();
  const column = useContentColumn();
  const isCompactPhone = width < 380;
  const isTinyPhone = width < 360;
  const isMobile = width < 768;
  const isTabletUp = width >= 768;
  const isTablet = isTabletUp && width < 1024;
  const isWide = column.wide;
  const isDesktop = width >= 1024;
  const padX = isTabletUp ? space.xl : space.lg;
  const recipeCols = column.width >= 960 ? 3 : column.width >= 600 ? 2 : 1;
  const traySize = Math.min(width - 48, isDesktop ? 340 : 280);

  return {
    width,
    columnWidth: column.width,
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
