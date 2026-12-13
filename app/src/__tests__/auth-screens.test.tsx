import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { ApiError } from '@/api/client';
import Register from '@/app/(auth)/dang-ky';
import Login from '@/app/(auth)/dang-nhap';

import { mockRouter, mockSessionState } from '../../jest.setup';
import { renderWithProviders, setWindowWidth } from './test-utils';

describe('Auth screens (Login & Register)', () => {
  beforeEach(() => {
    setWindowWidth(390, 844);
    mockSessionState.status = 'signedOut';
    mockSessionState.user = null;
    mockSessionState.signIn.mockReset().mockResolvedValue(undefined);
    mockSessionState.register.mockReset().mockResolvedValue(undefined);
  });

  describe('Login screen', () => {
    it('renders core layout, switches password visibility, and navigates to register/forgot', async () => {
      const view = await renderWithProviders(<Login />);

      expect(screen.getByTestId('screen-login')).toBeTruthy();
      expect(screen.getByTestId('auth-hero')).toBeTruthy();
      expect(screen.getByTestId('auth-card')).toBeTruthy();
      expect(screen.getByTestId('login-email')).toBeTruthy();
      expect(screen.getByTestId('login-password')).toBeTruthy();
      expect(screen.getByTestId('login-submit')).toBeTruthy();

      expect(screen.getByTestId('login-password').props.secureTextEntry).toBe(true);

      await fireEvent.press(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
      expect(screen.getByTestId('login-password').props.secureTextEntry).toBe(false);

      await fireEvent.press(screen.getByRole('button', { name: 'Ẩn mật khẩu' }));
      expect(screen.getByTestId('login-password').props.secureTextEntry).toBe(true);

      await fireEvent.press(screen.getByTestId('go-register'));
      expect(mockRouter.replace).toHaveBeenCalledWith('/dang-ky');

      await fireEvent.press(screen.getByTestId('go-forgot'));
      expect(mockRouter.push).toHaveBeenCalledWith('/quen-mat-khau');

      await view.unmount();
      view.queryClient.clear();
    });

    it('shows inline validation on empty submit and calls signIn with trimmed email', async () => {
      const view = await renderWithProviders(<Login />);

      await fireEvent.press(screen.getByTestId('login-submit'));
      expect(screen.getByText('Vui lòng nhập email.')).toBeTruthy();
      expect(screen.getByText('Vui lòng nhập mật khẩu.')).toBeTruthy();
      expect(mockSessionState.signIn).not.toHaveBeenCalled();

      await fireEvent.changeText(screen.getByTestId('login-email'), '  ban@example.com  ');
      await fireEvent.changeText(screen.getByTestId('login-password'), 'matkhau-12345');
      await fireEvent.press(screen.getByTestId('login-submit'));

      await waitFor(() => {
        expect(mockSessionState.signIn).toHaveBeenCalledWith('ban@example.com', 'matkhau-12345', undefined);
      });

      await view.unmount();
      view.queryClient.clear();
    });

    it('reveals 2FA input when signIn returns mfa_required', async () => {
      mockSessionState.signIn.mockRejectedValueOnce(new ApiError(403, { code: 'mfa_required' } as never));
      const view = await renderWithProviders(<Login />);

      await fireEvent.changeText(screen.getByTestId('login-email'), 'ban@example.com');
      await fireEvent.changeText(screen.getByTestId('login-password'), 'matkhau-12345');
      await fireEvent.press(screen.getByTestId('login-submit'));

      await waitFor(() => {
        expect(screen.getByTestId('login-totp')).toBeTruthy();
      });

      await view.unmount();
      view.queryClient.clear();
    });
  });

  describe('Register screen', () => {
    it('renders fields, navigates back to login, and updates password length feedback', async () => {
      const view = await renderWithProviders(<Register />);

      expect(screen.getByTestId('screen-register')).toBeTruthy();
      expect(screen.getByTestId('register-email')).toBeTruthy();
      expect(screen.getByTestId('register-password')).toBeTruthy();
      expect(screen.getByTestId('register-password2')).toBeTruthy();
      expect(screen.getByTestId('register-submit')).toBeTruthy();
      expect(screen.getByText('Tối thiểu 10 ký tự để bảo vệ tài khoản của bạn.')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('go-login'));
      expect(mockRouter.replace).toHaveBeenCalledWith('/dang-nhap');

      await fireEvent.changeText(screen.getByTestId('register-password'), 'abc123');
      expect(screen.getByText('Còn thiếu 4 ký tự nữa (6/10).')).toBeTruthy();

      await fireEvent.changeText(screen.getByTestId('register-password'), 'matkhau-12345');
      expect(screen.getByText('Đạt độ dài tối thiểu (13 ký tự).')).toBeTruthy();

      await fireEvent.changeText(screen.getByTestId('register-password2'), 'matkhau-12345');
      expect(screen.getByText('Hai mật khẩu đã khớp.')).toBeTruthy();

      await view.unmount();
      view.queryClient.clear();
    });

    it('blocks submit on mismatched passwords and calls register when valid', async () => {
      const view = await renderWithProviders(<Register />);

      await fireEvent.changeText(screen.getByTestId('register-email'), 'moi@example.com');
      await fireEvent.changeText(screen.getByTestId('register-password'), 'matkhau-12345');
      await fireEvent.changeText(screen.getByTestId('register-password2'), 'khong-khop');

      await fireEvent.press(screen.getByTestId('register-submit'));
      expect(screen.getByText('Hai mật khẩu chưa khớp.')).toBeTruthy();
      expect(mockSessionState.register).not.toHaveBeenCalled();

      await fireEvent.changeText(screen.getByTestId('register-password2'), 'matkhau-12345');
      await fireEvent.press(screen.getByTestId('register-submit'));

      await waitFor(() => {
        expect(mockSessionState.register).toHaveBeenCalledWith('moi@example.com', 'matkhau-12345');
      });

      await view.unmount();
      view.queryClient.clear();
    });
  });
});
