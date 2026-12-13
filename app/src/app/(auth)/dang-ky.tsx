import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View, type TextInputInstance } from 'react-native';

import { isCode } from '@/api/client';
import { errorText, fieldErrors } from '@/api/errors';
import { useSession } from '@/auth/session';
import {
  AUTH_FONT,
  AuthField,
  AuthLink,
  AuthPrimaryButton,
  AuthShell,
  isValidAuthEmail,
  useAuthScale,
  validateAuthEmail,
} from '@/components/AuthShell';
import { FOOD_PHOTOS } from '@/components/Brand';
import { Icon } from '@/components/domain';
import { ErrorBox } from '@/components/ui';
import { useTheme } from '@/theme';

const MIN = 10;

function PasswordLengthMeter({ length }: { length: number }) {
  const { c } = useTheme();
  const s = useAuthScale();
  const k = (n: number) => Math.round(n * s);
  const lit = length === 0 ? 0 : length < 6 ? 1 : length < MIN ? 2 : 3;
  const barColor = lit === 1 ? c.accent : lit === 2 ? c.warn : c.herb;
  const ready = length >= MIN;

  return (
    <View style={{ gap: k(6) }}>
      <View style={{ flexDirection: 'row', gap: k(6) }} accessibilityElementsHidden importantForAccessibility="no">
        {[0, 1, 2].map((idx) => (
          <View
            key={idx}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 999,
              backgroundColor: idx < lit ? barColor : c.hairline,
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: k(6) }}>
        {ready ? <Icon name="check" size={k(14)} color={c.herb} /> : null}
        <Text
          style={{
            ...(ready ? AUTH_FONT.medium : AUTH_FONT.regular),
            fontSize: k(12.5),
            lineHeight: k(18),
            color: ready ? c.herb : c.muted,
            flex: 1,
          }}>
          {length === 0
            ? `Tối thiểu ${MIN} ký tự để bảo vệ tài khoản của bạn.`
            : length < MIN
              ? `Còn thiếu ${MIN - length} ký tự nữa (${length}/${MIN}).`
              : `Đạt độ dài tối thiểu (${length} ký tự).`}
        </Text>
      </View>
    </View>
  );
}

export default function Register() {
  const { register } = useSession();
  const router = useRouter();
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean; again?: boolean }>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  const fe = fieldErrors(err);
  const emailTrimmed = email.trim();
  const emailLocalErr = touched.email || submitted ? validateAuthEmail(email) : undefined;
  const passwordLocalErr =
    (touched.password || submitted) && password.length < MIN
      ? password.length === 0
        ? 'Vui lòng nhập mật khẩu.'
        : `Mật khẩu cần ít nhất ${MIN} ký tự.`
      : undefined;
  const mismatch = again.length > 0 && again !== password;
  const againLocalErr = mismatch
    ? 'Hai mật khẩu chưa khớp.'
    : (touched.again || submitted) && !again
      ? 'Vui lòng nhập lại mật khẩu.'
      : undefined;

  const emailErr = fe.email ?? (isCode(err, 'invalid_email', 'email_taken') ? errorText(err) : emailLocalErr);
  const passwordErr = fe.password ?? (isCode(err, 'weak_password') ? errorText(err) : passwordLocalErr);
  const confirmMatched = again.length > 0 && again === password && password.length >= MIN;

  const submit = async () => {
    if (busy) return;
    setSubmitted(true);
    const eErr = validateAuthEmail(email);
    const pErr =
      password.length === 0 ? 'Vui lòng nhập mật khẩu.' : password.length < MIN ? `Mật khẩu cần ít nhất ${MIN} ký tự.` : undefined;
    const aErr = !again ? 'Vui lòng nhập lại mật khẩu.' : again !== password ? 'Hai mật khẩu chưa khớp.' : undefined;
    if (eErr || pErr || aErr) {
      if (eErr) emailRef.current?.focus();
      else if (pErr) passwordRef.current?.focus();
      else if (aErr) confirmRef.current?.focus();
      return;
    }

    setBusy(true);
    setErr(null);
    try {
      await register(emailTrimmed, password);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      mode="register"
      onSwitchMode={(target) => {
        if (target === 'login') router.replace('/dang-nhap');
      }}
      testID="screen-register"
      photo={FOOD_PHOTOS.table}
      photoLabel="Cả nhà cùng gắp món trên mâm cơm Việt"
      heroTitle="Bắt đầu sổ bếp của bạn."
      heroText="Lưu nguyên liệu tủ lạnh, ghép mâm cơm Việt và theo dõi dinh dưỡng.">
      <AuthField
        inputRef={emailRef}
        label="Email"
        icon="mail"
        placeholder="ban@example.com"
        autoCorrect={false}
        testID="register-email"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          if (err) setErr(null);
        }}
        onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        keyboardType="email-address"
        inputMode="email"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        valid={!emailErr && isValidAuthEmail(email)}
        error={emailErr}
      />
      <View style={{ gap: 8 }}>
        <AuthField
          inputRef={passwordRef}
          label="Mật khẩu"
          icon="lock"
          placeholder={`Ít nhất ${MIN} ký tự`}
          testID="register-password"
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            if (err) setErr(null);
          }}
          onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          onSubmitEditing={() => confirmRef.current?.focus()}
          error={passwordErr}
        />
        <PasswordLengthMeter length={password.length} />
      </View>
      <AuthField
        inputRef={confirmRef}
        label="Nhập lại mật khẩu"
        icon="lock-check"
        placeholder="Nhập lại mật khẩu"
        testID="register-password2"
        value={again}
        onChangeText={(v) => {
          setAgain(v);
          if (err) setErr(null);
        }}
        onBlur={() => setTouched((prev) => ({ ...prev, again: true }))}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={() => {
          void submit();
        }}
        valid={confirmMatched}
        successText={confirmMatched ? 'Hai mật khẩu đã khớp.' : undefined}
        error={againLocalErr}
      />
      {err && !isCode(err, 'invalid_email', 'email_taken', 'weak_password') ? <ErrorBox message={errorText(err)} /> : null}
      {isCode(err, 'email_taken') ? (
        <AuthLink label="Đăng nhập bằng email này" onPress={() => router.replace('/dang-nhap')} />
      ) : null}
      <AuthPrimaryButton label="Tạo tài khoản" accessibilityLabel="Tạo tài khoản" testID="register-submit" loading={busy} onPress={() => void submit()} />
    </AuthShell>
  );
}
