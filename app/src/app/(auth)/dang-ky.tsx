import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions } from 'react-native';

import { isCode } from '@/api/client';
import { errorText, fieldErrors } from '@/api/errors';
import { useSession } from '@/auth/session';
import { AuthField, AuthLink, AuthShell, authScale, authSubmitLabel, authSubmitStyle, AuthSwitch } from '@/components/AuthShell';
import { FOOD_PHOTOS } from '@/components/Brand';
import { Button, ErrorBox } from '@/components/ui';

const MIN = 10;

export default function Register() {
  const { register } = useSession();
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const scale = authScale(width, height);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const fe = fieldErrors(err);
  const mismatch = again.length > 0 && again !== password;

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await register(email.trim(), password);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      testID="screen-register"
      photo={FOOD_PHOTOS.table}
      photoLabel="Cả nhà cùng gắp món trên mâm cơm Việt"
      heroTitle="TẠO TÀI KHOẢN"
      heroText="Quản lý tủ lạnh, xem gợi ý món nấu nhanh và theo dõi bữa ăn mỗi ngày."
      cardTitle="ĐĂNG KÝ"
      footer={<AuthSwitch prompt="Đã có tài khoản?" action="Đăng nhập" testID="go-login" onPress={() => router.replace('/dang-nhap')} />}>
      <AuthField
        label="Email"
        icon="mail"
        placeholder="ban@example.com"
        testID="register-email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
        error={fe.email ?? (isCode(err, 'invalid_email', 'email_taken') ? errorText(err) : undefined)}
      />
      <AuthField
        label="Mật khẩu"
        icon="lock"
        placeholder={`Ít nhất ${MIN} ký tự`}
        testID="register-password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        error={fe.password ?? (isCode(err, 'weak_password') ? errorText(err) : undefined)}
      />
      <AuthField
        label="Nhập lại mật khẩu"
        icon="lock-check"
        placeholder="Nhập lại mật khẩu"
        testID="register-password2"
        value={again}
        onChangeText={setAgain}
        secureTextEntry
        autoComplete="new-password"
        error={mismatch ? 'Hai mật khẩu chưa khớp.' : undefined}
      />
      {err && !isCode(err, 'invalid_email', 'email_taken', 'weak_password') ? <ErrorBox message={errorText(err)} /> : null}
      {isCode(err, 'email_taken') ? (
        <AuthLink label="Đăng nhập bằng email này" onPress={() => router.replace('/dang-nhap')} />
      ) : null}
      <Button
        style={authSubmitStyle(Boolean(email) && password.length >= MIN && password === again, scale)}
        labelStyle={authSubmitLabel(scale)}
        label="Tạo tài khoản"
        testID="register-submit"
        onPress={submit}
        loading={busy}
        disabled={!email || password.length < MIN || password !== again}
      />
    </AuthShell>
  );
}
