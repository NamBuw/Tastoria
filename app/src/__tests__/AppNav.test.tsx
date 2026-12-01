import { fireEvent, screen } from '@testing-library/react-native';
import React from 'react';

import { activeTab, BottomNav, maskEmail, NAV_ITEMS, NavRail } from '@/components/AppNav';
import { contentColumn } from '@/theme';

import { renderWithProviders } from './test-utils';

function tabProps(current: string) {
  const names = ['bep', 'mam', 'quet-tab', 'kho', 'ho-so', 'nhat-ky', 'di-cho'];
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
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(['Hôm nay', 'Nấu ăn', 'Quét', 'Tủ lạnh', 'Hồ sơ']);
    expect(NAV_ITEMS[2].primary).toBe(true);
  });

  it('lights up the owning tab for hidden routes', () => {
    expect(activeTab('nhat-ky')).toBe('ho-so');
    expect(activeTab('di-cho')).toBe('kho');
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

    fireEvent.press(screen.getByTestId('nav-kho'));
    expect(emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'kho-key', canPreventDefault: true });
    expect(navigateToTab).toHaveBeenCalledWith('kho-key');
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
    expect(contentColumn(744, true)).toEqual({ left: 124, right: 32 });
  });

  it('centres a 680 column on iPad Pro', () => {
    expect(contentColumn(1024, true)).toEqual({ left: 172, right: 172 });
  });
});
