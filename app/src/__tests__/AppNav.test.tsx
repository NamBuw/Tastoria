import { fireEvent, screen } from '@testing-library/react-native';
import React from 'react';

import { activeTab, BottomNav, maskEmail, NAV_ITEMS, NavRail, TopBar } from '@/components/AppNav';
import { contentColumn, gridColumns, showsRail, uiScale } from '@/theme';

import { mockRouter } from '../../jest.setup';
import { renderWithProviders } from './test-utils';

function tabProps(current: string) {
  const names = ['bep', 'mam', 'quet-tab', 'tro-ly', 'ho-so', 'nhat-ky', 'di-cho'];
  const routes = names.map((name) => ({ key: `${name}-key`, name, params: undefined }));
  const emit = jest.fn(() => ({ defaultPrevented: false }));
  const navigateToTab = jest.fn();
  const props = {
    state: { index: names.indexOf(current), routes },
    descriptors: {},
    emitter: { emit },
    navigateToTab,
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  } as unknown as Parameters<typeof BottomNav>[0];
  return { props, emit, navigateToTab };
}

describe('AppNav', () => {
  it('has five tabs with Quét in the middle', () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(['Hôm nay', 'Nấu ăn', 'Quét', 'Trợ lý', 'Nhật ký']);
    expect(NAV_ITEMS[2].primary).toBe(true);
  });

  it('TopBar provides quick profile access on the top right', async () => {
    await renderWithProviders(<TopBar />);
    await fireEvent.press(screen.getByTestId('top-profile'));
    expect(mockRouter.push).toHaveBeenCalledWith('/cai-dat');
  });

  it('lights up the owning tab for hidden routes', () => {
    expect(activeTab('nhat-ky')).toBe('ho-so');
    expect(activeTab('di-cho')).toBe('mam'); // Đi chợ opens from the Tủ lạnh tab of Nấu ăn
    expect(activeTab('bep')).toBe('bep');
  });

  it('masks email', () => {
    expect(maskEmail('minhanh@tastoria.vn')).toBe('mi***@tastoria.vn');
    expect(maskEmail('bad')).toBe('***');
  });

  it('bottom bar marks the current tab and navigates on press', async () => {
    const { props, emit, navigateToTab } = tabProps('nhat-ky');
    await renderWithProviders(<BottomNav {...props} />);

    expect(screen.getByTestId('mobile-bottom-tabs')).toBeTruthy();
    expect(screen.getByTestId('nav-ho-so').props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId('nav-bep').props.accessibilityState).toEqual({ selected: false });

    fireEvent.press(screen.getByTestId('nav-tro-ly'));
    expect(emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'tro-ly-key', canPreventDefault: true });
    expect(navigateToTab).toHaveBeenCalledWith('tro-ly-key');
  });

  it('rail does not navigate when the pressed tab is already open', async () => {
    const { props, navigateToTab } = tabProps('bep');
    await renderWithProviders(<NavRail {...props} />);

    expect(screen.getByTestId('nav-rail')).toBeTruthy();
    fireEvent.press(screen.getByTestId('nav-bep'));
    expect(navigateToTab).not.toHaveBeenCalled();
  });
});

describe('contentColumn', () => {
  it('uses the phone gutter below 700px', () => {
    expect(contentColumn(390, false)).toEqual({ left: 16, right: 16 });
  });

  it('keeps the column beside the rail on iPad mini', () => {
    expect(contentColumn(744, true)).toEqual({ left: 140, right: 32 });
  });

  it('centres a 680 column on iPad Pro', () => {
    expect(contentColumn(1024, true)).toEqual({ left: 172, right: 172 });
  });
});

describe('device sizing', () => {
  it('scales phones against iPhone 16 and tablets against iPad mini, the same in both orientations', () => {
    expect(uiScale(393, 852)).toBe(1);
    expect(uiScale(375, 667)).toBe(0.86);
    expect(uiScale(667, 375)).toBe(0.86);
    expect(uiScale(440, 956)).toBe(1.08);
    expect(uiScale(744, 1133)).toBe(1);
    expect(uiScale(1024, 1366)).toBe(1.12);
  });

  it('shows the rail on tablets and on any phone turned sideways', () => {
    expect(showsRail(390, 844)).toBe(false);
    expect(showsRail(667, 375)).toBe(true);
    expect(showsRail(744, 1133)).toBe(true);
  });

  it('starts content past the rail on a sideways phone', () => {
    expect(contentColumn(667, true)).toEqual({ left: 132, right: 16 });
  });
});

describe('gridColumns', () => {
  it('fills the width with tiles of a minimum size, within bounds', () => {
    expect(gridColumns(358, 170, 12)).toBe(2);
    expect(gridColumns(600, 170, 12)).toBe(3);
    expect(gridColumns(1120, 170, 12)).toBe(4);
    expect(gridColumns(300, 170, 12)).toBe(2);
  });
});
