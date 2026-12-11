import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { isCode } from '@/api/client';
import { errorText, fieldErrors } from '@/api/errors';
import { useSession } from '@/auth/session';
import { AuthField, AuthLink, AuthShell, authScale, authSubmitLabel, authSubmitStyle, AuthSwitch } from '@/components/AuthShell';
import { FOOD_PHOTOS } from '@/components/Brand';
import { Button, ErrorBox } from '@/components/ui';

export default function Login() {
  const { signIn } = useSession();
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const scale = authScale(width, height);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [needMfa, setNeedMfa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const fe = fieldErrors(err);

  const submit = async () => {
    if (busy || !email.trim() || !password) return;
    if (needMfa && totp.trim().length < 6) return;
    setBusy(true);
    setErr(null);
    try {
      await signIn(email.trim(), password, totp.trim() || undefined);
    } catch (e) {
      if (isCode(e, 'mfa_required', 'mfa_invalid')) setNeedMfa(true);
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      testID="screen-login"
      photo={FOOD_PHOTOS.bunDau}
      photoLabel="Mẹt bún đậu với chả cốm, thịt luộc, đậu rán và dưa chuột"
      heroTitle={'CHÀO MỪNG\nBẠN TRỞ LẠI'}
      heroText="Đăng nhập để quản lý tủ lạnh, gợi ý nấu ăn và theo dõi calo mỗi ngày."
      cardTitle="ĐĂNG NHẬP"
      footer={<AuthSwitch prompt="Chưa có tài khoản?" action="Tạo tài khoản" testID="go-register" onPress={() => router.push('/dang-ky')} />}>
      <AuthField
        label="Email"
        icon="mail"
        placeholder="ban@example.com"
        autoCorrect={false}
        testID="login-email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
        error={fe.email}
      />
      <AuthField
        label="Mật khẩu"
        icon="lock"
        placeholder="Nhập mật khẩu của bạn"
        testID="login-password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        returnKeyType={needMfa ? 'next' : 'go'}
        onSubmitEditing={needMfa ? undefined : submit}
        error={fe.password}
      />
      {needMfa ? (
        <AuthField
          label="Mã xác thực hai bước (6 chữ số)"
          placeholder="000000"
          testID="login-totp"
          value={totp}
          onChangeText={(v) => setTotp(v.replace(/[^0-9]/g, '').slice(0, 6))}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={6}
          returnKeyType="go"
          onSubmitEditing={submit}
          error={isCode(err, 'mfa_invalid') ? errorText(err) : undefined}
        />
      ) : null}
      {err && !isCode(err, 'mfa_invalid') ? <ErrorBox message={errorText(err)} /> : null}
      <View style={{ alignItems: 'flex-end', marginTop: -12, marginBottom: -4 }}>
        <AuthLink label="Quên mật khẩu?" strong testID="go-forgot" onPress={() => router.push('/quen-mat-khau')} />
      </View>
      <Button
        label="Đăng nhập"
        accessibilityLabel="Đăng nhập"
        testID="login-submit"
        onPress={submit}
        loading={busy}
        disabled={!email.trim() || !password || (needMfa && totp.trim().length < 6)}
        style={authSubmitStyle(Boolean(email.trim() && password), scale)}
        labelStyle={authSubmitLabel(scale)}
      />
    </AuthShell>
  );
}
