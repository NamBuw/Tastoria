import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api, call } from '@/api/client';
import { errorText } from '@/api/errors';
import { AuthLink } from '@/components/AuthShell';
import { Icon } from '@/components/domain';
import { Button, ErrorBox, Field, Notice, T } from '@/components/ui';
import { space, useContentColumn, useTheme } from '@/theme';

export default function ForgotPassword() {
  const router = useRouter();
  const { c } = useTheme();
  const col = useContentColumn();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      await call(api.POST('/auth/password-reset/request', { body: { email: email.trim() } }));
      setSent(true);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} testID="screen-forgot">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingLeft: col.left + space.sm, paddingRight: col.right + space.sm, paddingTop: space.xxl, paddingBottom: space.xxl }}>
          <View style={{ gap: space.lg }}>
            <View style={{ alignSelf: 'flex-start' }}>
              <AuthLink
                label="Quay lại đăng nhập"
                left={<Icon name="arrow-left" size={18} color={c.accent} />}
                onPress={() => router.replace('/dang-nhap')}
              />
            </View>
            <View style={{ gap: space.md }}>
              <T v="huge" accessibilityRole="header">
                Quên mật khẩu
              </T>
              <T tone="muted" style={{ fontSize: 16, lineHeight: 25 }}>
                Nhập email đã đăng ký. Nếu email có tài khoản, Mỹ Vị gửi một liên kết đặt lại mật khẩu, dùng được trong 30 phút.
              </T>
            </View>
            <Field
              label="Email"
              placeholder="ban@example.com"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              inputMode="email"
              autoComplete="email"
            />
            {sent ? (
              <Notice tone="ok">
                <T>Đã gửi yêu cầu. Kiểm tra hộp thư (cả mục thư rác). Chưa thấy thư sau 1 phút thì gửi lại.</T>
              </Notice>
            ) : null}
            {err ? <ErrorBox message={errorText(err)} /> : null}
            <Button label={sent ? 'Gửi lại' : 'Gửi liên kết'} onPress={submit} loading={busy} disabled={!email} style={{ minHeight: 52 }} />
            <View style={{ alignItems: 'center', marginTop: space.sm }}>
              <AuthLink label="Đã có liên kết? Nhập mã đặt lại" onPress={() => router.push('/dat-lai-mat-khau')} />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
